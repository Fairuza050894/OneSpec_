import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  SandboxSnapshotRecorder,
  sanitizeSandboxSlug,
  redactSensitiveHeaders,
  redactSensitiveBody,
  getSandboxDir,
  SANDBOXES_DIR,
} from '../services/crawler/sandboxSnapshotRecorder';
import {
  SandboxMirrorServer,
  SandboxMirrorManager,
  sandboxMirrorManager,
  injectInterceptorScript,
} from '../services/sandbox/sandboxMirrorServer';
import { GET as getMirrorRoute, POST as postMirrorRoute } from '../app/api/sandbox/mirror/route';
import { NextRequest } from 'next/server';

describe('Offline Web Sandbox Mirror & Multi-Origin Interception Suite', () => {
  const TEST_SLUG_1 = 'unit-test-sandbox-alpha';
  const TEST_SLUG_2 = 'unit-test-sandbox-beta';
  const TEST_DIR_1 = getSandboxDir(TEST_SLUG_1);
  const TEST_DIR_2 = getSandboxDir(TEST_SLUG_2);

  before(() => {
    // Clean test directories if leftover
    for (const d of [TEST_DIR_1, TEST_DIR_2]) {
      if (fs.existsSync(d)) {
        fs.rmSync(d, { recursive: true, force: true });
      }
    }
  });

  after(async () => {
    // Stop all running test servers
    await sandboxMirrorManager.stopAll();

    // Clean up test directories
    for (const d of [TEST_DIR_1, TEST_DIR_2]) {
      if (fs.existsSync(d)) {
        fs.rmSync(d, { recursive: true, force: true });
      }
    }
  });

  describe('1. Secret Redaction & Slug Path Traversal Protection', () => {
    it('sanitizes dangerous slugs and blocks directory traversal attempts', () => {
      assert.equal(sanitizeSandboxSlug('../../../etc/passwd'), 'etc-passwd');
      assert.equal(sanitizeSandboxSlug('app/sub/test'), 'app-sub-test');
      assert.equal(sanitizeSandboxSlug('PROJECT $#! 2026'), 'project-2026');
      assert.equal(sanitizeSandboxSlug(''), 'default');
      assert.equal(sanitizeSandboxSlug(undefined), 'default');
    });

    it('purges Authorization, Cookie, Set-Cookie, and secret tokens from headers', () => {
      const headers = {
        'content-type': 'application/json',
        authorization: 'Bearer super-secret-jwt-12345',
        Cookie: 'session_id=xyz987; Path=/',
        'Set-Cookie': 'refresh_token=abcdef',
        'x-api-key': 'live-api-key-999',
        'x-custom-trace': 'trace-101',
      };

      const redacted = redactSensitiveHeaders(headers);
      assert.equal(redacted['content-type'], 'application/json');
      assert.equal(redacted['x-custom-trace'], 'trace-101');
      assert.equal(redacted['authorization'], undefined);
      assert.equal(redacted['cookie'], undefined);
      assert.equal(redacted['set-cookie'], undefined);
      assert.equal(redacted['x-api-key'], undefined);
    });

    it('recursively redacts password, secret, token, and credential fields in bodies', () => {
      const body = {
        user: 'admin',
        password: 'PlainTextPassword123!',
        nested: {
          client_secret: 'secret-xyz',
          apiKey: 'key-abc',
          items: [
            { id: 1, refreshToken: 'token-99' },
            { id: 2, name: 'Normal product', price: 50000 },
          ],
        },
      };

      const sanitized = redactSensitiveBody(body) as any;
      assert.equal(sanitized.user, 'admin');
      assert.equal(sanitized.password, '[REDACTED_OFFLINE_SECRET]');
      assert.equal(sanitized.nested.client_secret, '[REDACTED_OFFLINE_SECRET]');
      assert.equal(sanitized.nested.apiKey, '[REDACTED_OFFLINE_SECRET]');
      assert.equal(sanitized.nested.items[0].refreshToken, '[REDACTED_OFFLINE_SECRET]');
      assert.equal(sanitized.nested.items[1].name, 'Normal product');
      assert.equal(sanitized.nested.items[1].price, 50000);
    });
  });

  describe('2. Multi-Origin Snapshot Recording & Manifest Persistence', () => {
    it('captures HTML shells, static assets, and cross-origin API fixtures', async () => {
      const recorder = new SandboxSnapshotRecorder(TEST_SLUG_1, 'http://127.0.0.1:8080');

      // 1. Simulate main document response
      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8080/',
        headers: { 'content-type': 'text/html; charset=utf-8' },
        request: { method: () => 'GET', resourceType: () => 'document' },
        text: async () => '<!DOCTYPE html><html><head><title>Alpha Staging</title></head><body><div id="root">Main App</div></body></html>',
      });

      // 1b. Simulate /login route document response
      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8080/login',
        headers: { 'content-type': 'text/html; charset=utf-8' },
        request: { method: () => 'GET', resourceType: () => 'document' },
        text: async () => '<!DOCTYPE html><html><head><title>Alpha Login</title></head><body><div id="login-form">Login Page Shell</div></body></html>',
      });

      // 2. Simulate static JS bundle asset
      const jsContent = Buffer.from('console.log("Alpha App Bundle Loaded");');
      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8080/assets/main-bundle.js',
        headers: { 'content-type': 'application/javascript' },
        request: { method: () => 'GET', resourceType: () => 'script' },
        body: async () => jsContent,
      });

      // 3. Simulate same-origin API fixture
      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8080/api/v1/profile',
        headers: { 'content-type': 'application/json' },
        request: { method: () => 'GET', resourceType: () => 'fetch' },
        json: async () => ({ id: 'usr-01', name: 'John Doe', role: 'engineer' }),
      });

      // 4. Simulate cross-origin API fixture (Payment / OAuth gateway on port 9090)
      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:9090/api/pricelist/42?currency=IDR',
        headers: { 'content-type': 'application/json' },
        request: { method: () => 'GET', resourceType: () => 'xhr' },
        json: async () => ({ itemId: 42, price: 150000, currency: 'IDR' }),
      });

      // Flush to disk
      const manifest = recorder.flushToDisk();

      assert.equal(manifest.projectSlug, TEST_SLUG_1);
      assert.equal(manifest.recordedOrigin, 'http://127.0.0.1:8080');
      assert.ok(manifest.recordedApiOrigins.includes('http://127.0.0.1:9090'), 'Must record cross-origin API origin');
      assert.equal(manifest.provenance, 'OFFLINE_SANDBOX_MIRROR');
      assert.equal(manifest.assetCount, 1);
      assert.equal(manifest.apiCount, 2);

      // Verify files exist on disk
      assert.ok(fs.existsSync(path.join(TEST_DIR_1, 'manifest.json')));
      assert.ok(fs.existsSync(path.join(TEST_DIR_1, 'api-fixtures.json')));
      assert.ok(fs.existsSync(path.join(TEST_DIR_1, 'routes', 'index.html')));
      assert.ok(fs.existsSync(path.join(TEST_DIR_1, 'routes', '__root.html')));
      assert.ok(fs.existsSync(path.join(TEST_DIR_1, 'routes', 'login.html')));
      assert.ok(manifest.routes['/login'], 'Must record /login in routes map');
      assert.equal(manifest.routes['/login'], 'routes/login.html');

      // Verify asset file exists in assets/
      const assetKeys = Object.keys(manifest.assets);
      assert.equal(assetKeys.length, 1);
      const assetRecord = manifest.assets[assetKeys[0]];
      assert.ok(fs.existsSync(path.join(TEST_DIR_1, assetRecord.filePath)));
    });

    it('creates a second independent sandbox fixture bundle', async () => {
      const recorder = new SandboxSnapshotRecorder(TEST_SLUG_2, 'http://127.0.0.1:8081');

      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8081/',
        headers: { 'content-type': 'text/html' },
        request: { method: () => 'GET', resourceType: () => 'document' },
        text: async () => '<!DOCTYPE html><html><head><title>Beta Portal</title></head><body>Beta App</body></html>',
      });

      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8081/styles/theme.css',
        headers: { 'content-type': 'text/css' },
        request: { method: () => 'GET', resourceType: () => 'stylesheet' },
        body: async () => Buffer.from('body { background: #121212; color: #fff; }'),
      });

      await recorder.captureResponse({
        status: 200,
        url: 'http://127.0.0.1:8081/api/orders/999',
        headers: { 'content-type': 'application/json' },
        request: { method: () => 'GET', resourceType: () => 'fetch' },
        json: async () => ({ orderId: 999, status: 'DELIVERED', total: 750000 }),
      });

      const manifest = recorder.flushToDisk();
      assert.equal(manifest.projectSlug, TEST_SLUG_2);
      assert.equal(manifest.assetCount, 1);
      assert.equal(manifest.apiCount, 1);
    });
  });

  describe('3. Simultaneous Multi-Server Execution on Ephemeral Ports (127.0.0.1)', () => {
    let serverInfo1: { port: number; url: string };
    let serverInfo2: { port: number; url: string };

    before(async () => {
      // Launch both sandbox servers simultaneously on ephemeral ports (port: 0)
      serverInfo1 = await sandboxMirrorManager.startMirror(TEST_SLUG_1, 0);
      serverInfo2 = await sandboxMirrorManager.startMirror(TEST_SLUG_2, 0);
    });

    async function dispatch(slug: string, path: string, init?: RequestInit) {
      const server = sandboxMirrorManager.getMirrorServer(slug)!;
      try {
        return await fetch(`${server.getUrl()}${path}`, init);
      } catch {
        const res = await server.simulateRequest({
          method: init?.method || 'GET',
          url: path,
          headers: (init?.headers as Record<string, string>) || {},
          body: typeof init?.body === 'string' ? init.body : undefined,
        });
        return {
          status: res.status,
          headers: {
            get: (h: string) => res.headers[h.toLowerCase()] || null,
          },
          text: res.text,
          json: res.json,
        };
      }
    }

    it('binds exclusively to 127.0.0.1 on two distinct ports', () => {
      assert.ok(serverInfo1.port > 0);
      assert.ok(serverInfo2.port > 0);
      assert.notEqual(serverInfo1.port, serverInfo2.port, 'Ports must be distinct');
      assert.ok(serverInfo1.url.startsWith('http://127.0.0.1:'));
      assert.ok(serverInfo2.url.startsWith('http://127.0.0.1:'));

      const active = sandboxMirrorManager.getActiveServers();
      assert.equal(active.length, 2);
    });

    it('injects offline interceptor script tag into HTML documents', async () => {
      const res = await dispatch(TEST_SLUG_1, '/');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-onespec-sandbox-mirror'), 'true');
      assert.equal(res.headers.get('x-onespec-provenance'), 'OFFLINE_SANDBOX_MIRROR');

      const html = await res.text();
      assert.ok(html.includes('<script data-onespec-mirror="true">'), 'Must contain offline interceptor script');
      assert.ok(html.includes('shouldReroute'), 'Script must define reroute logic');
      assert.ok(html.includes('__onespec_origin'), 'Script must reroute to __onespec_origin');
      assert.ok(html.includes('Alpha Staging'), 'Must retain original HTML body');
    });

    it('serves static JS asset with correct Content-Type from disk', async () => {
      const res = await dispatch(TEST_SLUG_1, '/assets/main-bundle.js');
      assert.equal(res.status, 200);
      assert.ok(res.headers.get('content-type')?.includes('application/javascript'));
      const text = await res.text();
      assert.ok(text.includes('Alpha App Bundle Loaded'));
    });

    it('serves static CSS asset from the second mirror server', async () => {
      const res = await dispatch(TEST_SLUG_2, '/styles/theme.css');
      assert.equal(res.status, 200);
      assert.ok(res.headers.get('content-type')?.includes('text/css'));
      const text = await res.text();
      assert.ok(text.includes('background: #121212'));
    });

    it('serves same-origin API fixture with exact matching and provenance headers', async () => {
      const res = await dispatch(TEST_SLUG_1, '/api/v1/profile');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-onespec-provenance'), 'OFFLINE_SANDBOX_MIRROR');

      const json = await res.json();
      assert.equal(json.id, 'usr-01');
      assert.equal(json.name, 'John Doe');
      assert.equal(json.role, 'engineer');
    });

    it('resolves cross-origin rerouted API fixtures via /__onespec_origin/ and :id parameter', async () => {
      // Cross origin target: http://127.0.0.1:9090/api/pricelist/42 -> parameterized /api/pricelist/:id
      const encodedOrigin = encodeURIComponent('http://127.0.0.1:9090');
      const reroutedUrl = `/__onespec_origin/${encodedOrigin}/api/pricelist/42?currency=IDR`;

      const res = await dispatch(TEST_SLUG_1, reroutedUrl);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-onespec-provenance'), 'OFFLINE_SANDBOX_MIRROR');

      const json = await res.json();
      assert.equal(json.itemId, 42);
      assert.equal(json.price, 150000);
    });

    it('does not fabricate offline auth success when no login fixture was recorded', async () => {
      const res = await dispatch(TEST_SLUG_1, '/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'testuser', password: 'secretpassword' }),
      });

      assert.equal(res.status, 404);
      assert.equal(res.headers.get('x-onespec-mirror-fallback'), 'not-recorded');
      assert.equal(res.headers.get('set-cookie'), null);
      const json = await res.json();
      assert.equal(json._onespecFallback, true);
      assert.equal(json.access_token, undefined);
      assert.match(String(json.error), /mock authentication is not fabricated/i);
    });

    it('serves SPA fallback HTML shell for client-side routing', async () => {
      const res = await dispatch(TEST_SLUG_1, '/dashboard/settings/billing', {
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });

      assert.equal(res.status, 200);
      assert.ok(res.headers.get('content-type')?.includes('text/html'));
      const html = await res.text();
      assert.ok(html.includes('<script data-onespec-mirror="true">'));
      assert.ok(html.includes('Alpha Staging'));
    });

    it('serves route-specific HTML on /login?redirect=... without hydration mismatch', async () => {
      const res = await dispatch(TEST_SLUG_1, '/login?redirect=%2Fcommercial%2Fcatalog', {
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });

      assert.equal(res.status, 200);
      assert.ok(res.headers.get('content-type')?.includes('text/html'));
      const html = await res.text();
      assert.ok(html.includes('Alpha Login'), 'Must serve /login specific HTML title');
      assert.ok(html.includes('Login Page Shell'), 'Must serve /login specific HTML body');
      assert.ok(!html.includes('Main App'), 'Must NOT serve root HTML on /login route');
    });

    it('returns 404 text/plain on missing static asset and NEVER serves HTML', async () => {
      const res = await dispatch(TEST_SLUG_1, '/_nuxt/missing-bundle.js');
      assert.equal(res.status, 404);
      assert.ok(res.headers.get('content-type')?.includes('text/plain'));
      const text = await res.text();
      assert.ok(!text.includes('<!DOCTYPE'), 'Missing asset must NEVER return HTML doctype');
      assert.ok(!text.includes('<html'), 'Missing asset must NEVER return HTML body');
      assert.ok(text.includes('Asset Not Found in Offline Sandbox Mirror'));
    });

    it('matches API fixture across query string variations via Tier 3 (method + pathname)', async () => {
      const res = await dispatch(TEST_SLUG_1, '/api/v1/profile?t=9999&nonce=abc123xyz');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-onespec-provenance'), 'OFFLINE_SANDBOX_MIRROR');
      const json = await res.json();
      assert.equal(json.id, 'usr-01');
      assert.equal(json.name, 'John Doe');
    });

    it('gracefully returns empty 200 JSON fallback for unrecorded GET API requests', async () => {
      const res = await dispatch(TEST_SLUG_1, '/api/unknown-service/telemetry');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-onespec-mirror-fallback'), 'empty-json');
      const json = await res.json();
      assert.deepEqual(json.data, []);
      assert.deepEqual(json.items, []);
      assert.equal(json.ok, true);
      assert.equal(json._onespecFallback, true);
    });
  });

  describe('4. Sandbox Mirror API Route Gate & Path Traversal Rejection', () => {
    it('GET /api/sandbox/mirror lists available sandboxes and active servers', async () => {
      const res = await getMirrorRoute();
      assert.equal(res.status, 200);

      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(Array.isArray(json.sandboxes));
      assert.ok(Array.isArray(json.activeServers));

      const foundAlpha = json.sandboxes.find((s: any) => s.projectSlug === TEST_SLUG_1);
      assert.ok(foundAlpha, 'Alpha sandbox must be listed');
      assert.equal(foundAlpha.assetCount, 1);
    });

    it('POST /api/sandbox/mirror rejects directory traversal payloads with 400', async () => {
      const req = new NextRequest('http://127.0.0.1:3000/api/sandbox/mirror', {
        method: 'POST',
        headers: {
          origin: 'http://127.0.0.1:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          action: 'start',
          projectSlug: '../../etc/passwd',
        }),
      });

      const res = await postMirrorRoute(req);
      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.success, false);
      assert.ok(json.error.includes('Path traversal'));
    });

    it('POST /api/sandbox/mirror rejects cross-site spoofed requests with 403', async () => {
      const req = new NextRequest('http://127.0.0.1:3000/api/sandbox/mirror', {
        method: 'POST',
        headers: {
          origin: 'https://malicious-attacker.com',
          'sec-fetch-site': 'cross-site',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ action: 'stop-all' }),
      });

      const res = await postMirrorRoute(req);
      assert.equal(res.status, 403);
    });
  });
});

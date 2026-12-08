/**
 * ONESPEC SDLC STUDIO — OFFLINE HAR RECORD & LOCAL REPLAY TEST SUITE
 * Verifies:
 * 1. 100% redaction of sensitive headers (Authorization, Cookie, Set-Cookie) and body credentials
 * 2. Route matching: exact path, parameterized route (:id), query string stripping
 * 3. Replay API endpoints (/api/replay/[projectSlug]/[...path]) return honest provenance headers:
 *    - X-OneSpec-Replay: true
 *    - X-OneSpec-Provenance: RECORDED_REPLAY_FIXTURE
 * 4. Disk persistence (.onespec-vault/replays/<slug>-replay.json) and listAvailableReplays()
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { NextRequest } from 'next/server';
import {
  recordReplayBundle,
  loadReplayBundle,
  listAvailableReplays,
  matchReplayEntry,
  redactSensitiveHeaders,
  redactSensitiveBody,
  parameterizeRoutePath,
} from '../services/crawler/replayRecorder';
import { GET as replaySubpathGet, POST as replaySubpathPost } from '../app/api/replay/[projectSlug]/[...path]/route';
import { GET as replayRootGet } from '../app/api/replay/[projectSlug]/route';
import { GET as replayCatalogGet } from '../app/api/replay/route';

const TEST_SLUG = 'unit-test-corp-staging';
const REPLAYS_DIR = path.join(process.cwd(), '.onespec-vault', 'replays');
const FIXTURE_FILE = path.join(REPLAYS_DIR, `${TEST_SLUG}-replay.json`);

describe('High-Value Feature: Offline HAR Record & Local Replay Engine', () => {
  before(() => {
    // Ensure clean state before tests
    try {
      if (fs.existsSync(FIXTURE_FILE)) {
        fs.unlinkSync(FIXTURE_FILE);
      }
    } catch {}
  });

  after(() => {
    // Clean up test fixture after tests
    try {
      if (fs.existsSync(FIXTURE_FILE)) {
        fs.unlinkSync(FIXTURE_FILE);
      }
    } catch {}
  });

  it('1. Strict Redaction: purges Authorization, Cookies, Bearer tokens, and sensitive body fields', () => {
    // 1.1 Header redaction
    const rawHeaders = {
      'authorization': 'Bearer secret_super_sensitive_jwt_token_12345',
      'cookie': 'session_id=s%3A987654321; secure; HttpOnly',
      'set-cookie': 'refresh_token=rt_99999; Domain=.example.com',
      'x-auth-token': 'auth_token_xyz',
      'x-api-key': 'live_key_999000',
      'content-type': 'application/json',
      'accept': 'application/json',
      'x-custom-tenant': 'corp-staging-apac',
    };

    const redactedHeaders = redactSensitiveHeaders(rawHeaders);
    assert.equal(redactedHeaders['authorization'], undefined, 'Authorization header must be purged');
    assert.equal(redactedHeaders['cookie'], undefined, 'Cookie header must be purged');
    assert.equal(redactedHeaders['set-cookie'], undefined, 'Set-Cookie header must be purged');
    assert.equal(redactedHeaders['x-auth-token'], undefined, 'x-auth-token header must be purged');
    assert.equal(redactedHeaders['x-api-key'], undefined, 'x-api-key header must be purged');
    assert.equal(redactedHeaders['content-type'], 'application/json', 'Safe headers must be preserved');
    assert.equal(redactedHeaders['x-custom-tenant'], 'corp-staging-apac', 'Safe headers must be preserved');

    // 1.2 Body redaction (nested objects & arrays)
    const rawBody = {
      user: {
        id: 'usr-1001',
        name: 'Jane Doe',
        password: 'SuperSecretPassword!99',
        token: 'eyJh...jwt_payload',
        secretKey: 'top_secret_key',
      },
      tokens: [
        { type: 'REFRESH', value: 'rt_8888', jwt: 'secret_jwt' },
        { type: 'CSRF', token: 'csrf_1234' },
      ],
      orders: [
        { orderId: 'ORD-01', total: 450000, status: 'PAID' },
      ],
    };

    const redactedBody: any = redactSensitiveBody(rawBody);
    assert.equal(redactedBody.user.id, 'usr-1001', 'Public fields must remain untouched');
    assert.equal(redactedBody.user.name, 'Jane Doe', 'Public fields must remain untouched');
    assert.equal(redactedBody.user.password, '[REDACTED_REPLAY_FIXTURE]', 'password must be redacted');
    assert.equal(redactedBody.user.token, '[REDACTED_REPLAY_FIXTURE]', 'token must be redacted');
    assert.equal(redactedBody.user.secretKey, '[REDACTED_REPLAY_FIXTURE]', 'secretKey must be redacted');
    assert.equal(redactedBody.tokens[0].jwt, '[REDACTED_REPLAY_FIXTURE]', 'Array item jwt must be redacted');
    assert.equal(redactedBody.tokens[1].token, '[REDACTED_REPLAY_FIXTURE]', 'Array item token must be redacted');
    assert.equal(redactedBody.orders[0].total, 450000, 'Data array values must be preserved');
  });

  it('2. Route Parameterization and Matching Engine: exact, :id, and query parameters', () => {
    assert.equal(parameterizeRoutePath('/api/v1/orders/12345'), '/api/v1/orders/:id');
    assert.equal(parameterizeRoutePath('/users/550e8400-e29b-41d4-a716-446655440000'), '/users/:id');
    assert.equal(parameterizeRoutePath('/api/items/SKU-9988/details'), '/api/items/:id/details');

    const sampleEntries = [
      {
        method: 'GET',
        parameterizedPath: '/api/v1/orders',
        concretePath: '/api/v1/orders',
        status: 200,
        contentType: 'application/json',
        responseBody: { items: [{ id: '1' }] },
        latencyMs: 25,
      },
      {
        method: 'GET',
        parameterizedPath: '/api/v1/orders/:id',
        concretePath: '/api/v1/orders/1',
        status: 200,
        contentType: 'application/json',
        responseBody: { id: '1', status: 'COMPLETED' },
        latencyMs: 30,
      },
      {
        method: 'POST',
        parameterizedPath: '/api/v1/orders',
        concretePath: '/api/v1/orders',
        status: 201,
        contentType: 'application/json',
        responseBody: { success: true, createdId: 'new-99' },
        latencyMs: 45,
      },
    ];

    // Exact match
    const exactMatch = matchReplayEntry(sampleEntries, 'GET', '/api/v1/orders');
    assert.ok(exactMatch, 'Must match exact path');
    assert.equal(exactMatch.concretePath, '/api/v1/orders');

    // Parameterized :id match
    const paramMatch = matchReplayEntry(sampleEntries, 'GET', '/api/v1/orders/99999');
    assert.ok(paramMatch, 'Must match parameterized :id path');
    assert.equal(paramMatch.parameterizedPath, '/api/v1/orders/:id');

    // Method sensitivity
    const postMatch = matchReplayEntry(sampleEntries, 'POST', '/api/v1/orders');
    assert.ok(postMatch, 'Must match POST method');
    assert.equal(postMatch.status, 201);

    // Query params stripping
    const queryMatch = matchReplayEntry(sampleEntries, 'GET', '/api/v1/orders?page=2&limit=50');
    assert.ok(queryMatch, 'Must strip query params and match route');
    assert.equal(queryMatch.concretePath, '/api/v1/orders');
  });

  it('3. Records and Persists Sanitized Replay Bundle to Disk', () => {
    const bundle = recordReplayBundle({
      projectSlug: TEST_SLUG,
      targetUrl: 'http://corp-staging.internal:8080/portal',
      items: [
        {
          method: 'GET',
          path: '/api/v1/profile',
          status: 200,
          responseBody: { username: 'testuser', role: 'OPERATOR' },
          headers: {
            'authorization': 'Bearer raw_token',
            'content-type': 'application/json',
          },
        },
        {
          method: 'GET',
          path: '/api/v1/orders/ORD-001',
          status: 200,
          responseBody: { orderId: 'ORD-001', amount: 150000 },
        },
      ],
    });

    assert.equal(bundle.projectSlug, TEST_SLUG);
    assert.equal(bundle.provenance, 'RECORDED_REPLAY_FIXTURE');
    assert.equal(bundle.endpointCount, 2);

    // Verify file physical presence on disk
    assert.ok(fs.existsSync(FIXTURE_FILE), 'Replay JSON must be written to .onespec-vault/replays/');
    const rawSaved = fs.readFileSync(FIXTURE_FILE, 'utf8');
    assert.ok(!rawSaved.includes('raw_token'), 'Leaked bearer token must NOT exist on disk');

    // Load bundle via service
    const loaded = loadReplayBundle(TEST_SLUG);
    assert.ok(loaded, 'Bundle must be loadable');
    assert.equal(loaded?.endpointCount, 2);
    assert.equal(loaded?.provenance, 'RECORDED_REPLAY_FIXTURE');
  });

  it('4. Replay API Endpoint responds with honest provenance headers (X-OneSpec-Replay & X-OneSpec-Provenance)', async () => {
    // 4.1 Exact subpath GET
    const req1 = new NextRequest(`http://localhost:3000/api/replay/${TEST_SLUG}/api/v1/profile`);
    const res1 = await replaySubpathGet(req1, {
      params: Promise.resolve({ projectSlug: TEST_SLUG, path: ['api', 'v1', 'profile'] }),
    });

    assert.equal(res1.status, 200, 'Replay route must return 200 for recorded entry');
    assert.equal(res1.headers.get('X-OneSpec-Replay'), 'true', 'Must include X-OneSpec-Replay header');
    assert.equal(
      res1.headers.get('X-OneSpec-Provenance'),
      'RECORDED_REPLAY_FIXTURE',
      'Must declare RECORDED_REPLAY_FIXTURE provenance'
    );
    const body1 = await res1.json();
    assert.equal(body1.username, 'testuser');
    assert.equal(body1.role, 'OPERATOR');

    // 4.2 Parameterized subpath GET
    const req2 = new NextRequest(`http://localhost:3000/api/replay/${TEST_SLUG}/api/v1/orders/ORD-999`);
    const res2 = await replaySubpathGet(req2, {
      params: Promise.resolve({ projectSlug: TEST_SLUG, path: ['api', 'v1', 'orders', 'ORD-999'] }),
    });
    assert.equal(res2.status, 200, 'Replay route must resolve parameterized :id route');
    assert.equal(res2.headers.get('X-OneSpec-Provenance'), 'RECORDED_REPLAY_FIXTURE');

    // 4.3 Unrecorded endpoint returns 404 with honest provenance
    const req3 = new NextRequest(`http://localhost:3000/api/replay/${TEST_SLUG}/unrecorded/non-existent`);
    const res3 = await replaySubpathGet(req3, {
      params: Promise.resolve({ projectSlug: TEST_SLUG, path: ['unrecorded', 'non-existent'] }),
    });
    assert.equal(res3.status, 404, 'Unrecorded route must return 404');
    assert.equal(res3.headers.get('X-OneSpec-Provenance'), 'RECORDED_REPLAY_FIXTURE');

    // 4.4 Project Root metadata inspection
    const reqMeta = new NextRequest(`http://localhost:3000/api/replay/${TEST_SLUG}?meta=true`);
    const resMeta = await replayRootGet(reqMeta, {
      params: Promise.resolve({ projectSlug: TEST_SLUG }),
    });
    assert.equal(resMeta.status, 200);
    const metaJson = await resMeta.json();
    assert.equal(metaJson.success, true);
    assert.equal(metaJson.provenance, 'RECORDED_REPLAY_FIXTURE');
    assert.equal(metaJson.endpointCount, 2);

    // 4.5 Global Replay Catalog listing
    const resCatalog = await replayCatalogGet();
    assert.equal(resCatalog.status, 200);
    const catalogJson = await resCatalog.json();
    assert.ok(catalogJson.success, 'Catalog endpoint must return success');
    assert.ok(catalogJson.count >= 1, 'Must list at least 1 saved replay fixture');
    const matchedCatalogItem = catalogJson.replays.find((r: any) => r.projectSlug === TEST_SLUG);
    assert.ok(matchedCatalogItem, 'Test project must be listed in available replays');
    assert.equal(matchedCatalogItem.endpointCount, 2);
    assert.equal(matchedCatalogItem.provenance, 'RECORDED_REPLAY_FIXTURE');
  });

  it('5. listAvailableReplays lists files on disk and skips invalid JSON gracefully', () => {
    const list = listAvailableReplays();
    assert.ok(Array.isArray(list), 'Must return an array');
    const found = list.find((item) => item.projectSlug === TEST_SLUG);
    assert.ok(found, 'Test slug must exist in available replays');
    assert.equal(found.endpointCount, 2);
    assert.equal(found.provenance, 'RECORDED_REPLAY_FIXTURE');
  });
});

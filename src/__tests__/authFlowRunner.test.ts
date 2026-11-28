/**
 * V3-03 Functional Authentication Flow & Strict Playwright Spec Tests
 * Runs against local ephemeral HTTP mock servers (no external network, no stored passwords).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { authFlowRunner } from '../services/testing/authFlowRunner';
import {
  synthesizeVerifiedPlaywrightSpec,
  playwrightRealRunner,
} from '../services/testing/playwrightRealRunner';
import { POST as runnerExecutePost } from '../app/api/runner/execute/route';
import { evaluateReleaseGate } from '../lib/releaseGate';
import type { SystemIR } from '../types/systemIr';

interface MockAuthServerOptions {
  validUser: string;
  validPass: string;
  enumerateErrors?: boolean;
  rateLimitAfter?: number; // e.g., 4 means 5th attempt gets 429; undefined means no limit
  sendRequestOnEmpty?: boolean;
  missingLocatorPage?: boolean;
}

function startMockAuthServer(opts: MockAuthServerOptions): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
  getEmptyLoginRequests: () => number;
}> {
  const attemptsByUser = new Map<string, number>();
  let emptyLoginRequests = 0;

  const loginHtml = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Sign In</title></head>
<body>
  <main>
    <h1>Sign In</h1>
    <form id="login-form">
      <label for="username">Username</label>
      <input id="username" name="username" type="text" placeholder="Username" />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" placeholder="Password" />
      <button id="submit-btn" type="submit">Masuk</button>
    </form>
    <div id="error-box" role="alert" style="display:none;color:red;"></div>
  </main>
  <script>
    const form = document.getElementById('login-form');
    const errBox = document.getElementById('error-box');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.style.display = 'none';
      errBox.textContent = '';
      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;
      if (!username || !password) {
        errBox.textContent = 'Username dan password wajib diisi.';
        errBox.style.display = 'block';
        ${
          opts.sendRequestOnEmpty
            ? `await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });`
            : `return;`
        }
      }
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (res.ok) {
        window.location.href = '/dashboard';
      } else {
        errBox.textContent = data.error || 'Login failed';
        errBox.style.display = 'block';
      }
    });
  </script>
</body>
</html>`;

  const dashboardHtml = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Dashboard</title></head>
<body>
  <main data-testid="dashboard-home">
    <h1>Dashboard Overview</h1>
    <button type="button">Logout</button>
  </main>
</body>
</html>`;

  const server = http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    if (req.method === 'GET' && (reqUrl === '/' || reqUrl === '/login')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        opts.missingLocatorPage
          ? '<!doctype html><html><body><main><h1>Static Page</h1></main></body></html>'
          : loginHtml
      );
      return;
    }

    if (req.method === 'GET' && reqUrl === '/dashboard') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(dashboardHtml);
      return;
    }

    if (req.method === 'GET' && reqUrl === '/api/orders') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ orders: [], total: 0 }));
      return;
    }

    if (req.method === 'POST' && reqUrl === '/api/auth/login') {
      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += chunk;
      });
      req.on('end', () => {
        let parsed: { username?: string; password?: string } = {};
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          parsed = {};
        }
        const username = String(parsed.username || '').trim();
        const password = String(parsed.password || '');

        if (!username || !password) {
          emptyLoginRequests += 1;
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Username dan password wajib diisi.' }));
          return;
        }

        if (username === opts.validUser && password === opts.validPass) {
          attemptsByUser.delete(username);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ authenticated: true }));
          return;
        }

        const prev = attemptsByUser.get(username) || 0;
        const next = prev + 1;
        attemptsByUser.set(username, next);

        if (typeof opts.rateLimitAfter === 'number' && next > opts.rateLimitAfter) {
          res.writeHead(429, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'Too many failed login attempts. Account locked.' }));
          return;
        }

        const msg = opts.enumerateErrors
          ? username === opts.validUser
            ? 'Password salah untuk akun ini.'
            : 'Username tidak ditemukan.'
          : 'Username atau password salah.';
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: msg }));
      });
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((resClose) => {
            server.close(() => resClose());
          }),
        getEmptyLoginRequests: () => emptyLoginRequests,
      });
    });
  });
}

test('V3-03 Auth Flow Suite 1: Compliant login server passes AUTH-01..03, skips AUTH-04 by default, and enforces 429 when opted-in', async () => {
  const secretPass = 'MockValidPass#2026!';
  const mock = await startMockAuthServer({
    validUser: 'qa_operator',
    validPass: secretPass,
    enumerateErrors: false,
    rateLimitAfter: 3,
    sendRequestOnEmpty: false,
  });

  const authStateFile = path.resolve(process.cwd(), '.onespec-auth-state.json');
  const authStateExistedBefore = fs.existsSync(authStateFile);

  try {
    // 1. Default allowLockoutTests (false): AUTH-01..03 PASSED (FUNCTIONAL), AUTH-04 NOT_RUN (NONE)
    const resDefault = await authFlowRunner.runAuthFlowSuite({
      targetUrl: mock.baseUrl,
      loginPath: '/login',
      credentials: {
        username: 'qa_operator',
        password: secretPass,
      },
    });

    assert.equal(resDefault.loginDetected, true);
    assert.equal(resDefault.functionalResults.length, 4);

    const a1 = resDefault.functionalResults.find((r) => r.testId === 'AUTH-01')!;
    const a2 = resDefault.functionalResults.find((r) => r.testId === 'AUTH-02')!;
    const a3 = resDefault.functionalResults.find((r) => r.testId === 'AUTH-03')!;
    const a4 = resDefault.functionalResults.find((r) => r.testId === 'AUTH-04')!;

    assert.equal(a1.verdict, 'PASSED');
    assert.equal(a1.assertionLevel, 'FUNCTIONAL');
    assert.ok(a1.evidence?.screenshotDataUrl?.startsWith('data:image/jpeg;base64,'));
    assert.ok(a1.evidence?.finalUrl?.endsWith('/dashboard'));

    assert.equal(a2.verdict, 'PASSED');
    assert.equal(a2.assertionLevel, 'FUNCTIONAL');
    assert.equal(a2.evidence?.messageExcerpt, 'Username atau password salah.');

    assert.equal(a3.verdict, 'PASSED');
    assert.equal(a3.assertionLevel, 'FUNCTIONAL');
    assert.equal(mock.getEmptyLoginRequests(), 0);
    assert.ok(a3.evidence?.messageExcerpt?.includes('wajib diisi'));

    assert.equal(a4.verdict, 'NOT_RUN');
    assert.equal(a4.assertionLevel, 'NONE');
    assert.equal(a4.durationMs, null);
    assert.equal(a4.httpStatus, null);

    // Ensure raw password is NEVER leaked into results or .onespec-auth-state.json
    assert.equal(JSON.stringify(resDefault).includes(secretPass), false);
    if (!authStateExistedBefore) {
      assert.equal(fs.existsSync(authStateFile), false);
    }

    // 2. With allowLockoutTests=true and dedicated rateLimitUsername: AUTH-04 triggers 429 and PASSES
    const resRateLimit = await authFlowRunner.runAuthFlowSuite({
      targetUrl: mock.baseUrl,
      loginPath: '/login',
      allowLockoutTests: true,
      credentials: {
        username: 'qa_operator',
        password: secretPass,
        rateLimitUsername: 'rate_probe_account',
      },
    });
    const a4Active = resRateLimit.functionalResults.find((r) => r.testId === 'AUTH-04')!;
    assert.equal(a4Active.verdict, 'PASSED');
    assert.equal(a4Active.assertionLevel, 'FUNCTIONAL');
    assert.equal(a4Active.httpStatus, 429);
    assert.equal(a4Active.evidence?.attemptsMade, 4);
    assert.equal(evaluateReleaseGate(resRateLimit.functionalResults), 'PRODUCTION_GO');
  } finally {
    await mock.close();
  }
});

test('V3-03 Auth Flow Suite 2: Vulnerable server detects user enumeration, empty token request, and OBSERVED_NO_LIMIT', async () => {
  const mock = await startMockAuthServer({
    validUser: 'qa_operator',
    validPass: 'MockValidPass#2026!',
    enumerateErrors: true,
    rateLimitAfter: undefined, // no rate limit at all
    sendRequestOnEmpty: true,
  });

  try {
    const res = await authFlowRunner.runAuthFlowSuite({
      targetUrl: mock.baseUrl,
      loginPath: '/login',
      allowLockoutTests: true,
      credentials: {
        username: 'qa_operator',
        password: 'MockValidPass#2026!',
        rateLimitUsername: 'rate_probe_account',
      },
    });

    const a2 = res.functionalResults.find((r) => r.testId === 'AUTH-02')!;
    const a3 = res.functionalResults.find((r) => r.testId === 'AUTH-03')!;
    const a4 = res.functionalResults.find((r) => r.testId === 'AUTH-04')!;

    assert.equal(a2.verdict, 'FAILED', 'AUTH-02 must fail when wrong password message differs from unknown user');
    assert.equal(a2.assertionLevel, 'FUNCTIONAL');

    assert.equal(a3.verdict, 'FAILED', 'AUTH-03 must fail when empty submit dispatches a token request');
    assert.equal(a3.assertionLevel, 'FUNCTIONAL');
    assert.ok(mock.getEmptyLoginRequests() >= 1);

    assert.equal(a4.verdict, 'OBSERVED_NO_LIMIT', 'Mock without rate limit must yield OBSERVED_NO_LIMIT');
    assert.equal(a4.findingSeverity, 'MEDIUM');
    assert.equal(a4.assertionLevel, 'FUNCTIONAL');
    assert.equal(a4.evidence?.attemptsMade, 6);
    assert.ok(res.newlyDiscoveredBugs.some((b) => b.bugId === 'BUG-AUTH-04'));
    assert.equal(evaluateReleaseGate(res.functionalResults), 'NO_GO');
  } finally {
    await mock.close();
  }
});

test('V3-03 Playwright Spec Strictness: Zero .catch(() => {}) or if (res); missing locator fails real Playwright run', async () => {
  const mock = await startMockAuthServer({
    validUser: 'qa_operator',
    validPass: 'MockValidPass#2026!',
    missingLocatorPage: true,
  });

  try {
    const irMissingLocator: SystemIR = {
      version: '1.0.0',
      appName: 'Strict Spec Check',
      targetUrl: mock.baseUrl,
      capturedAt: new Date().toISOString(),
      stats: {
        totalModules: 1,
        totalEndpoints: 1,
        totalPhysicalTables: 0,
        totalApiPayloadModels: 0,
        totalValidationRules: 0,
        totalPrimaryControls: 1,
      },
      modules: [
        {
          moduleId: 'MOD-01',
          name: 'Strict Check Page',
          routePath: '/',
          rawRoutePaths: [`${mock.baseUrl}/`],
          summary: 'Page missing expected locator',
          primaryControls: [
            {
              controlId: 'CTRL-MISSING',
              selector: 'button#does-not-exist-anywhere',
              stableSelector: 'button#does-not-exist-anywhere',
              category: 'BUTTON',
              semanticIntent: 'NAVIGATION',
              label: 'Missing Button',
              isMainContent: true,
              provenance: 'PLAYWRIGHT_DOM_CRAWL',
            },
          ],
          subStates: [],
          endpoints: ['EP-01'],
          entities: [],
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
      ],
      endpoints: [
        {
          endpointId: 'EP-01',
          method: 'GET',
          path: '/api/orders',
          rawUrls: [`${mock.baseUrl}/api/orders`],
          authRequired: false,
          statusCodes: [200],
          responseSchema: {
            type: 'object',
            properties: {
              orders: { type: 'array' },
              total: { type: 'number' },
            },
          },
          provenance: 'EMPIRICAL_API_EXECUTION',
        },
      ],
      entities: [],
      validationRules: [],
    };

    const spec = synthesizeVerifiedPlaywrightSpec(irMissingLocator, mock.baseUrl);
    assert.equal(spec.includes('.catch(() => {})'), false, 'Generated spec must NOT contain .catch(() => {})');
    assert.equal(spec.includes('.catch(() => null)'), false, 'Generated spec must NOT swallow API failures');
    assert.equal(spec.includes('if (res)'), false, 'Generated spec must NOT guard API assertions with if (res)');
    assert.equal(spec.includes('toBeLessThan(500)'), false, 'API assertion must verify contract status, not <500');
    assert.equal(spec.includes('content-type'), true, 'API assertion must verify content-type header');

    const report = await playwrightRealRunner.executePlaywrightSuite({
      targetUrl: mock.baseUrl,
      systemIr: irMissingLocator,
      timeoutMs: 12000,
    });

    assert.ok(report.failedTests >= 1, `Missing locator MUST fail real Playwright run (got ${report.failedTests} failures)`);
    assert.ok(
      report.rtmResults.some((r) => r.testId === 'MOD-01-TC-02' && r.verdict === 'FAILED'),
      'MOD-01-TC-02 missing locator test must report FAILED'
    );
    assert.ok(
      report.rtmResults.some((r) => r.testId === 'MOD-01-API-01' && r.verdict === 'PASSED'),
      'MOD-01-API-01 strict contract check against /api/orders must PASS'
    );
  } finally {
    await mock.close();
  }
});

test('V3-03 Integration: POST /api/runner/execute runs AUTH-01..04 with assertionLevel FUNCTIONAL on detected login surface', async () => {
  const mock = await startMockAuthServer({
    validUser: 'qa_operator',
    validPass: 'MockValidPass#2026!',
    enumerateErrors: false,
    rateLimitAfter: 3,
  });

  try {
    const req = new NextRequest('http://localhost:3000/api/runner/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        targetUrl: mock.baseUrl,
        vus: 5,
        durationSeconds: 5,
        authProfile: {
          loginPath: '/login',
          username: 'qa_operator',
          password: 'MockValidPass#2026!',
          rateLimitUsername: 'rate_probe_account',
          allowLockoutTests: true,
        },
      }),
    });

    const res = await runnerExecutePost(req);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      success: boolean;
      authFlowDetected: boolean;
      functionalResults: Array<{ testId: string; verdict: string; assertionLevel: string }>;
    };

    assert.equal(data.success, true);
    assert.equal(data.authFlowDetected, true);
    for (const authId of ['AUTH-01', 'AUTH-02', 'AUTH-03', 'AUTH-04']) {
      const found = data.functionalResults.find((r) => r.testId === authId);
      assert.ok(found, `Expected ${authId} in /api/runner/execute functionalResults`);
      assert.equal(found.verdict, 'PASSED');
      assert.equal(found.assertionLevel, 'FUNCTIONAL');
    }
  } finally {
    await mock.close();
  }
});

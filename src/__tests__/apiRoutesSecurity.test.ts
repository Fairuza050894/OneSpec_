import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as proxyPost } from '../app/api/discovery/proxy-request/route';
import { POST as vaultPost } from '../app/api/workspace/vault/route';
import { POST as runnerPost } from '../app/api/runner/execute/route';

test('Security API Suite 1: proxy-request route blocks SSRF attacks (metadata, loopback SSH, file URI)', async () => {
  const ssrfVectors = [
    {
      targetUrl: 'http://169.254.169.254/latest/meta-data/',
      expectedPattern: /metadata/i,
    },
    {
      targetUrl: 'http://127.0.0.1:22',
      expectedPattern: /port 22|private or loopback/i,
    },
    {
      targetUrl: 'file:///etc/passwd',
      expectedPattern: /invalid protocol/i,
    },
  ];

  for (const { targetUrl, expectedPattern } of ssrfVectors) {
    const req = new NextRequest('http://localhost:3000/api/discovery/proxy-request', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'origin': 'http://localhost:3000',
        'host': 'localhost:3000',
      },
      body: JSON.stringify({ targetUrl }),
    });

    const res = await proxyPost(req);
    assert.ok(res.status >= 400, `Expected HTTP status >= 400 for ${targetUrl}, received ${res.status}`);
    const data = (await res.json()) as { success: boolean; error?: string; status: number };
    assert.equal(data.success, false);
    assert.ok(data.status >= 400);
    assert.match(data.error || '', expectedPattern);
  }

  // Reject unauthorized origins without valid session token
  const untrustedOriginReq = new NextRequest('http://localhost:3000/api/discovery/proxy-request', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'origin': 'http://evil-attacker.com',
    },
    body: JSON.stringify({ targetUrl: 'https://example.com' }),
  });

  const unauthorizedRes = await proxyPost(untrustedOriginReq);
  assert.equal(unauthorizedRes.status, 403);
  const unauthorizedData = (await unauthorizedRes.json()) as { success: boolean; status: number };
  assert.equal(unauthorizedData.success, false);
  assert.equal(unauthorizedData.status, 403);
});

test('Security API Suite 2: workspace vault route rejects invalid sign-off payloads (missing identity / failing prereqs)', async () => {
  // 1. Missing signature object
  const missingSigReq = new NextRequest('http://localhost:3000/api/workspace/vault', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'APPEND_AUDIT_SIGNATURE',
      projectId: 'proj-audit-test-1',
    }),
  });
  const missingSigRes = await vaultPost(missingSigReq);
  assert.ok(missingSigRes.status >= 400, `Expected status >= 400, received ${missingSigRes.status}`);
  const missingSigData = (await missingSigRes.json()) as { success: boolean; error: string };
  assert.equal(missingSigData.success, false);
  assert.match(missingSigData.error, /signature are required/i);

  // 2. Missing projectId
  const missingProjectReq = new NextRequest('http://localhost:3000/api/workspace/vault', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'APPEND_AUDIT_SIGNATURE',
      signature: {
        signatureId: 'SIG-001',
        approverName: 'QA Lead',
        approverRole: 'QA_LEAD',
      },
    }),
  });
  const missingProjectRes = await vaultPost(missingProjectReq);
  assert.ok(missingProjectRes.status >= 400, `Expected status >= 400, received ${missingProjectRes.status}`);

  // 3. Stale cache / failing gate prerequisites without exception approval
  const stalePrereqReq = new NextRequest('http://localhost:3000/api/workspace/vault', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'APPEND_AUDIT_SIGNATURE',
      projectId: 'proj-audit-test-1',
      signature: {
        signatureId: 'SIG-002',
        approverName: 'Security Auditor',
        approverRole: 'SECURITY_AUDITOR',
        isException: false,
      },
      prerequisites: {
        isStale: true,
        qaReviewed: false,
        gateVerdict: 'NO_GO',
        criticalFindingsCount: 3,
      },
    }),
  });
  const stalePrereqRes = await vaultPost(stalePrereqReq);
  assert.ok(stalePrereqRes.status >= 400, `Expected status >= 400, received ${stalePrereqRes.status}`);
  const stalePrereqData = (await stalePrereqRes.json()) as { success: boolean; error: string };
  assert.equal(stalePrereqData.success, false);
  assert.match(stalePrereqData.error, /stale|kedaluwarsa/i);
});

test('Security API Suite 3: runner execute route returns honest fallback metrics without synthetic multipliers', async () => {
  const req = new NextRequest('http://localhost:3000/api/runner/execute', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      targetUrl: 'http://127.0.0.1:9999', // intentionally unreachable port to trigger fallback probe
      vus: 10,
      durationSeconds: 5,
    }),
  });

  const res = await runnerPost(req);
  assert.equal(res.status, 200);
  const data = (await res.json()) as {
    success: boolean;
    k6Metrics: {
      provenance: string;
      throughputRps: number;
      totalRequests: number;
      vus: number;
      durationSeconds: number;
    };
    functionalResults: Array<{
      testId: string;
      verdict: string;
      assertionLevel: string;
      durationMs: number | null;
      httpStatus: number | null;
    }>;
    e2eSummary: {
      total: number;
      executed: number;
      notRun: number;
      releaseGateStatus: string;
    };
  };

  assert.equal(data.success, true);
  assert.ok(data.k6Metrics, 'k6Metrics must be present');
  assert.equal(data.k6Metrics.provenance, 'MEASURED_HTTP_PROBE');

  // Verify honest measured throughput: must NOT equal synthetic formula (vus * 28 = 280)
  assert.notEqual(data.k6Metrics.throughputRps, 280);
  assert.equal(data.k6Metrics.totalRequests, 10);
  assert.equal(data.k6Metrics.throughputRps, Math.round(10 / 5));

  // V3-02: Unexecuted TCs (no pwCheck on unreachable target) MUST be NOT_RUN with durationMs === null & httpStatus === null
  assert.equal(data.functionalResults.length, 0, 'No supplied test cases means no fabricated execution rows');
  for (const r of data.functionalResults) {
    assert.equal(r.verdict, 'NOT_RUN');
    assert.equal(r.assertionLevel, 'NONE');
    assert.equal(r.durationMs, null);
    assert.equal(r.httpStatus, null);
  }
  assert.equal(data.e2eSummary.executed, 0);
  assert.equal(data.e2eSummary.notRun, 0);
  assert.equal(data.e2eSummary.releaseGateStatus, 'NOT_EXECUTED');
});

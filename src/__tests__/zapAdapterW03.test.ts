/**
 * ONESPEC V5 W-03 — Rich OpenAPI Spec & Hardened OWASP ZAP Adapter Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NextRequest } from 'next/server';
import os from 'node:os';
import path from 'node:path';
import { buildRichOpenApiSpecFromSystemIr } from '../services/crawler/openapiBuilder';
import { runZapOpenApi } from '../services/security/zapAdapter';
import { POST as dastProbePost } from '../app/api/security/dast-probe/route';
import type { SystemIR } from '../types/systemIr';

function makeIr(targetUrl = 'http://127.0.0.1:3000'): SystemIR {
  return {
    appName: 'W03 ZAP Test App',
    targetUrl,
    modules: [],
    endpoints: [
      {
        endpointId: 'EP-01',
        method: 'POST',
        path: '/api/orders/:orderId?includeItems=true',
        summary: 'Update order',
        provenance: 'OBSERVED_TRAFFIC',
        requestBodyKeys: ['customer', 'amount'],
        responseKeys: ['updated', 'orderId'],
      },
    ],
    entities: [],
  } as unknown as SystemIR;
}

test('W-03: ZAP adapter sends rich OpenAPI spec, handles alert exit code 2, labels unauthenticated scans, surfaces stderr, and enforces allowlist', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-w03-'));
  const artifactDir = path.join(tmpDir, 'artifacts');

  try {
    // 1. Rich OpenAPI spec check (no "Observed response")
    const spec = buildRichOpenApiSpecFromSystemIr(makeIr(), { hasAuth: true }) as {
      paths: Record<string, { post: { parameters: Array<{ name: string; in: string }>; requestBody: unknown; responses: Record<string, { description: string }> } }>;
      components?: { securitySchemes?: unknown };
    };
    const specStr = JSON.stringify(spec);
    assert.equal(specStr.includes('Observed response'), false);
    assert.ok(spec.paths['/api/orders/{orderId}']?.post);
    assert.ok(spec.paths['/api/orders/{orderId}'].post.parameters.some((p) => p.name === 'orderId' && p.in === 'path'));
    assert.ok(spec.paths['/api/orders/{orderId}'].post.requestBody);
    assert.ok(spec.components?.securitySchemes);

    // 2. Fake zap-api-scan.py returning exit code 2 (alerts) + JSON report
    const fakeZapOk = path.join(tmpDir, 'fake-zap-ok.sh');
    fs.writeFileSync(
      fakeZapOk,
      `#!/bin/sh
REPORT=""
SPEC=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -J) REPORT="$2"; shift 2 ;;
    -t) SPEC="$2"; shift 2 ;;
    *) shift ;;
  esac
done
grep -q "requestBody" "$SPEC" || exit 4
cat <<'EOF' > "$REPORT"
{
  "site": [{
    "alerts": [{
      "pluginid": "10038",
      "alert": "Content Security Policy (CSP) Header Not Set",
      "riskcode": "2",
      "confidence": "High",
      "cweid": "693",
      "wascid": "15",
      "uri": "http://127.0.0.1:3000/api/orders/1",
      "evidence": "HTTP/1.1 200 OK",
      "solution": "Add CSP header"
    }]
  }]
}
EOF
exit 2
`,
      { mode: 0o755 }
    );

    const resUnauth = await runZapOpenApi(makeIr(), {
      binaryPath: fakeZapOk,
      artifactDir,
      allowedHosts: ['127.0.0.1:3000'],
    });
    assert.equal(resUnauth.status, 'COMPLETED');
    assert.equal(resUnauth.provenance, 'EMPIRICAL_ZAP');
    assert.equal(resUnauth.authenticated, false);
    assert.equal(resUnauth.coverageLabel, 'UNAUTHENTICATED_SCAN');
    assert.equal(resUnauth.findings.length, 1);
    assert.equal(resUnauth.findings[0].owaspCategory, 'A05:2021 Security Misconfiguration');
    assert.ok(resUnauth.rawArtifactPath && fs.existsSync(resUnauth.rawArtifactPath));

    const resAuth = await runZapOpenApi(makeIr(), {
      binaryPath: fakeZapOk,
      bearerToken: 'test-token-123',
      allowedHosts: ['127.0.0.1:3000'],
    });
    assert.equal(resAuth.authenticated, true);
    assert.equal(resAuth.coverageLabel, 'AUTHENTICATED_SCAN');

    // 3. Error exit without report -> ERROR with stderr preserved
    const fakeZapErr = path.join(tmpDir, 'fake-zap-err.sh');
    fs.writeFileSync(fakeZapErr, `#!/bin/sh\necho "ZAP daemon failed to bind" >&2\nexit 3\n`, { mode: 0o755 });
    const resErr = await runZapOpenApi(makeIr(), { binaryPath: fakeZapErr });
    assert.equal(resErr.status, 'ERROR');
    assert.ok(resErr.errorMessage?.includes('ZAP daemon failed to bind'));

    // 4. Disallowed host -> BLOCKED_ALLOWLIST
    const resBlocked = await runZapOpenApi(makeIr('http://evil.example.test'), {
      binaryPath: fakeZapOk,
      allowedHosts: ['127.0.0.1:3000'],
    });
    assert.equal(resBlocked.status, 'BLOCKED_ALLOWLIST');

    // 5. Omitted/empty allowlist defaults to the exact target origin (never a blanket allow)
    const resDefaultAllowlist = await runZapOpenApi(makeIr('http://127.0.0.1:3000'), {
      binaryPath: fakeZapOk,
      allowedHosts: [],
    });
    assert.equal(resDefaultAllowlist.status, 'COMPLETED');

    // 6. /api/security/dast-probe wires allowlist + explicit auth options and never
    //    echoes bearer tokens; missing SystemIR is rejected with 400.
    const missingIrReq = new NextRequest('http://localhost:3000/api/security/dast-probe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ adapter: 'zap' }),
    });
    const missingIrRes = await dastProbePost(missingIrReq);
    assert.equal(missingIrRes.status, 400);

    const blockedRouteReq = new NextRequest('http://localhost:3000/api/security/dast-probe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        adapter: 'zap',
        systemIr: makeIr('http://127.0.0.1:3000'),
        allowedHosts: ['blocked.example.test'],
        bearerToken: 'super-secret-token-value',
      }),
    });
    const blockedRouteRes = await dastProbePost(blockedRouteReq);
    assert.equal(blockedRouteRes.status, 200);
    const blockedRouteJson = await blockedRouteRes.json();
    assert.equal(blockedRouteJson.status, 'BLOCKED_ALLOWLIST');
    assert.equal(JSON.stringify(blockedRouteJson).includes('super-secret-token-value'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

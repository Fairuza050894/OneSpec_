import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  detectSchemathesisAvailability,
  parseSchemathesisJunitXml,
  runSchemathesisFuzz,
  SCHEMATHESIS_INSTALL_HINT,
} from '@/services/testing/schemathesisAdapter';
import { RunnerIntegrationsTab } from '@/components/runner/RunnerIntegrationsTab';
import { getDefaultToolStatuses } from '@/components/runner/runnerDefaults';

test('P2-03 (1): Production URL strictly blocked & absent CLI returns honest NOT_INSTALLED without fabrication', async () => {
  const prodResult = await runSchemathesisFuzz({
    targetUrl: 'https://portal.production-enterprise.com',
    openApiSpec: { openapi: '3.1.0', info: { title: 'Prod', version: '1.0' }, paths: {} },
    availabilityOverride: {
      installed: true,
      mode: 'LOCAL_BINARY',
      version: 'schemathesis 3.30.0',
      installHint: SCHEMATHESIS_INSTALL_HINT,
    },
  });

  assert.equal(prodResult.status, 'BLOCKED_PRODUCTION_GUARD');
  assert.equal(prodResult.provenance, 'NOT_RUN');
  assert.equal(prodResult.environmentMode, 'PRODUCTION_READ_ONLY');
  assert.equal(prodResult.findings.length, 0);

  const missingAvail = detectSchemathesisAvailability((() => {
    throw new Error('ENOENT');
  }) as unknown as typeof import('node:child_process').execFileSync);
  assert.equal(missingAvail.installed, false);
  assert.equal(missingAvail.mode, 'NONE');

  const notInstalledResult = await runSchemathesisFuzz({
    targetUrl: 'http://127.0.0.1:3000',
    openApiSpec: { openapi: '3.1.0', info: { title: 'Local', version: '1.0' }, paths: {} },
    availabilityOverride: missingAvail,
  });

  assert.equal(notInstalledResult.status, 'NOT_INSTALLED');
  assert.equal(notInstalledResult.provenance, 'NOT_RUN');
  assert.ok(notInstalledResult.installHint.includes('pipx install schemathesis'));
  assert.equal(notInstalledResult.summary.totalChecks, 0);
  assert.equal(notInstalledResult.findings.length, 0);
});

test('P2-03 (2): JUnit XML Schemathesis parser & end-to-end execution adapter emit EMPIRICAL_SCHEMATHESIS with redacted secrets', async () => {
  const junitXml = `<?xml version="1.0" encoding="utf-8"?>
<testsuite name="schemathesis" tests="2" failures="1" errors="0" time="0.412">
  <testcase name="GET /api/catalog [not_a_server_error]" time="0.110" />
  <testcase name="POST /api/invoices [status_code_conformance]" time="0.302">
    <failure message="Received HTTP 500 Internal Server Error">
      curl -H "Authorization: Bearer super_secret_token_999" -d '{"amount": -1}'
    </failure>
  </testcase>
</testsuite>`;

  const parsed = parseSchemathesisJunitXml(junitXml);
  assert.equal(parsed.totalChecks, 2);
  assert.equal(parsed.passed, 1);
  assert.equal(parsed.failed, 1);
  assert.equal(parsed.durationMs, 412);
  assert.equal(parsed.findings[0].method, 'GET');
  assert.equal(parsed.findings[0].endpoint, '/api/catalog');
  assert.equal(parsed.findings[0].provenance, 'EMPIRICAL_SCHEMATHESIS');
  assert.equal(parsed.findings[1].status, 'FAIL');
  assert.equal(parsed.findings[1].statusCode, 500);
  assert.ok(!parsed.findings[1].redactedPayloadExample?.includes('super_secret_token_999'));
  assert.ok(parsed.findings[1].redactedPayloadExample?.includes('***REDACTED***'));

  const runRes = await runSchemathesisFuzz({
    targetUrl: 'http://127.0.0.1:3000',
    openApiSpec: { openapi: '3.1.0', info: { title: 'Local', version: '1.0' }, paths: {} },
    availabilityOverride: {
      installed: true,
      mode: 'LOCAL_BINARY',
      version: '3.30.0',
      installHint: SCHEMATHESIS_INSTALL_HINT,
    },
    execRunner: async (_file, args) => {
      const xmlArg = args.find((a) => a.startsWith('--junit-xml='));
      assert.ok(xmlArg);
      const outPath = xmlArg.replace('--junit-xml=', '');
      fs.writeFileSync(outPath, junitXml, 'utf8');
      return { stdout: 'Done', stderr: '' };
    },
  });

  assert.equal(runRes.status, 'FAILED');
  assert.equal(runRes.provenance, 'EMPIRICAL_SCHEMATHESIS');
  assert.equal(runRes.summary.totalChecks, 2);
  assert.equal(runRes.summary.failed, 1);

  // Verify Schemathesis card renders cleanly in EN mode inside RunnerIntegrationsTab
  const tabHtml = renderToStaticMarkup(
    React.createElement(RunnerIntegrationsTab, {
      isId: false,
      slug: 'local-app',
      projectParam: '',
      effectiveProjectName: 'Local App',
      effectiveTargetUrl: 'http://127.0.0.1:3000',
      rtmRows: [],
      k6ScriptCode: '',
      k6Metrics: {
        vus: 0,
        durationSeconds: 0,
        totalRequests: 0,
        throughputRps: 0,
        errorRatePercent: 0,
        latency: { min: 0, avg: 0, med: 0, p90: 0, p95: 0, p99: 0, max: 0 },
        thresholds: { httpReqFailedPass: true, httpReqDurationP95Pass: true, p95ThresholdMs: 500, p95ActualMs: 0 },
      },
      isK6Probe: false,
      toolStatuses: getDefaultToolStatuses(0, 0, 0, 0, {}, false, 50, 0, 'en'),
      isRunningAll: false,
      handleRunAll16Tools: () => {},
      handleRunSingleTool: () => {},
      getToolLiveEvidence: (_k, fb) => fb || '',
      downloadFile: () => {},
    })
  );
  assert.ok(tabHtml.includes('data-testid="schemathesis-fuzzer-card"'));
  assert.ok(tabHtml.includes('Schemathesis OpenAPI Fuzzer'));
  assert.ok(tabHtml.includes('pipx install schemathesis'));
  assert.ok(tabHtml.includes('data-testid="schemathesis-copy-cli-btn"'));
  assert.ok(tabHtml.includes('17 Automation Tools &amp; CI/CD Ecosystem'));
  assert.ok(tabHtml.includes('Run All 17 Tool Probes'));
  assert.ok(tabHtml.includes('>5 Tools<'));

  // P2-POLISH: Playwright NOT_RUN probe uses "synthesized test cases", never "verified test cases"
  const { toolProbeService } = await import('@/services/toolProbeService');
  const synthState = {
    rtmRows: Array.from({ length: 42 }, (_, idx) => ({
      testId: `TC-${String(idx + 1).padStart(3, '0')}`,
      executionVerdict: 'NOT_RUN',
    })),
    executionTraces: [{ traceId: 'TR-1' }, { traceId: 'TR-2' }],
  } as unknown as Parameters<typeof toolProbeService.executeToolProbe>[1];
  const pwProbe = toolProbeService.executeToolProbe('playwright', synthState, 'en');
  assert.equal(pwProbe.status, 'NOT_RUN');
  assert.equal(pwProbe.liveEvidence, '42 synthesized test cases · 2 recorded traces');
  assert.ok(!pwProbe.liveEvidence.toLowerCase().includes('verified'));
});

test('W-02: safe methods by default, bounded examples, mutation requires explicit recoverability gates', async () => {
  const openApiSpec = {
    openapi: '3.1.0', info: { title: 'Fixture', version: '1' },
    paths: { '/items': { get: {}, post: {}, delete: {} } },
  };
  const availability = { installed: true, mode: 'LOCAL_BINARY' as const, installHint: SCHEMATHESIS_INSTALL_HINT };
  let observedArgs: string[] = [];
  const run = async (_file: string, args: string[]) => {
    observedArgs = args;
    const junitArg = args.find((arg) => arg.startsWith('--junit-xml='));
    assert.ok(junitArg);
    fs.writeFileSync(junitArg.slice('--junit-xml='.length), '<testsuite tests="1"><testcase name="GET /items [check]" /></testsuite>');
    return { stdout: '', stderr: '' };
  };

  const safe = await runSchemathesisFuzz({ targetUrl: 'http://127.0.0.1:3000', openApiSpec, availabilityOverride: availability, maxExamples: 500, execRunner: run });
  assert.equal(safe.status, 'PASSED');
  assert.ok(observedArgs.includes('--include-method=GET,HEAD,OPTIONS'));
  assert.ok(observedArgs.includes('--max-examples=25'));
  assert.ok(!observedArgs.some((arg) => /POST|PUT|PATCH|DELETE/.test(arg)));

  const denied = await runSchemathesisFuzz({ targetUrl: 'http://127.0.0.1:3000', openApiSpec, requestedMode: 'SANDBOX_AUTONOMOUS', allowMutating: true, availabilityOverride: availability, execRunner: run });
  assert.equal(denied.status, 'BLOCKED_PRODUCTION_GUARD');
  assert.equal(denied.provenance, 'NOT_RUN');

  const allowed = await runSchemathesisFuzz({
    targetUrl: 'http://127.0.0.1:3000', openApiSpec, requestedMode: 'SANDBOX_AUTONOMOUS', allowMutating: true,
    mutationConfirmed: true, targetRecoverable: true, testHeader: '1', availabilityOverride: availability, execRunner: run,
  });
  assert.equal(allowed.status, 'PASSED');
  assert.ok(observedArgs.includes('--include-method=GET,HEAD,OPTIONS,POST,PUT,PATCH,DELETE'));
  assert.ok(observedArgs.includes('--header=X-OneSpec-Test: 1'));
  assert.ok(observedArgs.includes('--rate-limit=5/s'));

  const os = await import('node:os');
  const path = await import('node:path');
  const artDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-sch-art-'));
  try {
    const failedRun = await runSchemathesisFuzz({
      targetUrl: 'http://127.0.0.1:3000',
      openApiSpec,
      authHeaders: { Authorization: 'Bearer secret-session-tok' },
      cookies: ['sid=abc'],
      rateLimit: '10/s',
      artifactDir: artDir,
      availabilityOverride: availability,
      execRunner: async (_file, args) => {
        observedArgs = args;
        const junitArg = args.find((a) => a.startsWith('--junit-xml='))!;
        const cassetteArg = args.find((a) => a.startsWith('--cassette-path='))!;
        fs.writeFileSync(junitArg.slice('--junit-xml='.length), '<testsuite tests="1" failures="1"><testcase name="GET /items [not_a_server_error]"><failure message="HTTP 500">Server error</failure></testcase></testsuite>');
        fs.writeFileSync(cassetteArg.slice('--cassette-path='.length), 'http_interactions: []\n');
        return { stdout: '', stderr: '' };
      },
    });
    assert.equal(failedRun.status, 'FAILED');
    assert.ok(observedArgs.includes('--rate-limit=10/s'));
    assert.ok(observedArgs.includes('--header=Authorization: Bearer secret-session-tok'));
    assert.ok(observedArgs.includes('--header=Cookie: sid=abc'));
    assert.ok(failedRun.cassetteRef && fs.existsSync(failedRun.cassetteRef));
    assert.match(failedRun.findings[0]?.curlCommand || '', /^curl -i -X GET -H 'Authorization: <REDACTED_SESSION_TOKEN>' 'http:\/\/127\.0\.0\.1:3000\/items'$/);
  } finally {
    fs.rmSync(artDir, { recursive: true, force: true });
  }
});

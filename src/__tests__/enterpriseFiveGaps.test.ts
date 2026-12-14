import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { EnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import {
  runElectronDesktopProbe,
  runMaestroMobileCli,
  runMobileTouchBehaviorSuite,
  synthesizeAndValidateMaestroFlow,
  validateMaestroYaml,
} from '@/services/testing/multiPlatformAppRunner';
import { analyzeRepoIacTopology } from '@/services/ast/iacArchitectureAnalyzer';
import {
  buildIssueTrackerPayloads,
  buildPullRequestQualityComment,
  ingestInboundRequirementTicket,
  verifyGitHubWebhookSignature,
} from '@/services/integrations/sdlcEcosystemSyncService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { BenchmarkResultReport } from '@/services/benchmark/groundTruthBenchmarkService';

test('Gap 1 & 2: Multi-tenant isolation, RBAC enforcement, AES-256-GCM secret roundtrip, atomic job queue, and tamper-evident audit chain', () => {
  const platform = new EnterprisePlatformService(':memory:', 'unit-test-master-secret-key-2026');
  try {
    const orgA = platform.createOrganization({ name: 'Acme Corp', slug: 'acme-corp' });
    const orgB = platform.createOrganization({ name: 'Beta Bank', slug: 'beta-bank' });

    const ownerA = platform.provisionMemberWithApiKey({ orgId: orgA.orgId, email: 'owner@acme.test', role: 'OWNER' });
    const auditorA = platform.provisionMemberWithApiKey({ orgId: orgA.orgId, email: 'auditor@acme.test', role: 'AUDITOR_READONLY' });
    const ownerB = platform.provisionMemberWithApiKey({ orgId: orgB.orgId, email: 'owner@beta.test', role: 'OWNER' });

    // Cross-tenant access must be blocked with 403
    const crossTenant = platform.verifyJwtOrApiKey(ownerB.apiKey, { requiredOrgId: orgA.orgId });
    assert.equal(crossTenant.ok, false);
    if (!crossTenant.ok) {
      assert.equal(crossTenant.status, 403);
      assert.match(crossTenant.error, /FORBIDDEN_CROSS_TENANT/);
    }

    // RBAC must block AUDITOR_READONLY from MANAGE_SECRETS
    const rbacDeny = platform.verifyJwtOrApiKey(auditorA.apiKey, {
      requiredOrgId: orgA.orgId,
      requiredPermission: 'MANAGE_SECRETS',
    });
    assert.equal(rbacDeny.ok, false);
    if (!rbacDeny.ok) {
      assert.equal(rbacDeny.status, 403);
      assert.match(rbacDeny.error, /FORBIDDEN_RBAC/);
    }

    // JWT issuance & verification
    const jwt = platform.issueSignedJwt({
      orgId: orgA.orgId,
      memberId: ownerA.member.memberId,
      email: ownerA.member.email,
      role: ownerA.member.role,
    });
    const jwtOk = platform.verifyJwtOrApiKey(`Bearer ${jwt}`, {
      requiredOrgId: orgA.orgId,
      requiredPermission: 'MANAGE_SECRETS',
    });
    assert.equal(jwtOk.ok, true);

    // AES-256-GCM secret encryption + redacted listing
    const stored = platform.storeSecret({
      orgId: orgA.orgId,
      keyName: 'STAGING_API_TOKEN',
      plaintextValue: 'super-secret-bearer-token-999',
      actor: ownerA.member.email,
      actorRole: ownerA.member.role,
    });
    assert.equal(stored.keyVersion, 1);
    const listed = platform.listSecretsRedacted(orgA.orgId);
    assert.equal(listed.length, 1);
    assert.equal('plaintextValue' in listed[0], false);
    assert.equal(platform.decryptSecret(orgA.orgId, 'STAGING_API_TOKEN'), 'super-secret-bearer-token-999');
    assert.equal(platform.decryptSecret(orgB.orgId, 'STAGING_API_TOKEN'), null);

    // Persistent atomic job queue
    const job = platform.enqueueJob({
      orgId: orgA.orgId,
      jobType: 'PLAYWRIGHT_REGRESSION',
      payload: { targetUrl: 'http://127.0.0.1:3000' },
      actor: ownerA.member.email,
      actorRole: ownerA.member.role,
    });
    const claimed = platform.claimNextJob('worker-node-01');
    assert.equal(claimed?.jobId, job.jobId);
    assert.equal(claimed?.status, 'RUNNING');
    assert.equal(platform.claimNextJob('worker-node-02'), null, 'Second worker must not double-claim running job');
    platform.completeJob(job.jobId, { passed: 10 });

    // Tamper-evident hash-chained audit ledger
    const verifiedBefore = platform.verifyAuditChain(orgA.orgId);
    assert.equal(verifiedBefore.valid, true);
    assert.ok(verifiedBefore.totalEntries >= 4);

    // Tamper with a row directly in SQLite and prove detection
    platform.getDatabaseHandle().prepare("UPDATE immutable_audit_ledger SET action = 'TAMPERED_ACTION' WHERE org_id = ?").run(orgA.orgId);
    const verifiedAfter = platform.verifyAuditChain(orgA.orgId);
    assert.equal(verifiedAfter.valid, false);
    assert.match(verifiedAfter.reason || '', /Tampered ledger entry detected/);
  } finally {
    platform.close();
  }
});

test('Gap 3: Mobile Touch/PWA empirical Playwright runner detects healthy vs broken mobile targets, plus Maestro YAML validation & R15 fake binary CLI', async () => {
  const htmlPath = path.join(process.cwd(), 'benchmarks', 'fixtures', 'mobile-pwa', 'index.html');
  const srv = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(htmlPath, 'utf8'));
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    const healthy = await runMobileTouchBehaviorSuite(`http://127.0.0.1:${port}/`);
    assert.equal(healthy.provenance, 'EMPIRICAL_PLAYWRIGHT');
    assert.equal(healthy.overallVerdict, 'PASSED');
    assert.equal(healthy.failedCount, 0);

    const broken = await runMobileTouchBehaviorSuite(`http://127.0.0.1:${port}/?brokenMobile=1`);
    assert.equal(broken.overallVerdict, 'FAILED');
    assert.ok(broken.failedCount >= 2, 'Broken mobile fixture must fail overflow and tap target checks');
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  // Maestro YAML synthesis & validation
  const synth = synthesizeAndValidateMaestroFlow(
    { moduleName: 'Orders', pageHeading: 'Mobile Ops PWA', toolbarButtons: ['Sync Orders'], hasSearchOrFilter: true },
    'com.acme.mobileops'
  );
  assert.equal(synth.validation, 'SYNTAX_OK');
  assert.ok(synth.stepCount >= 4);

  const badYaml = validateMaestroYaml('appId: com.acme\n---\n- unknownCommand: foo\n');
  assert.equal(badYaml.validation, 'SYNTAX_FAILED');

  // R15 fake-binary execution check (exit 0, exit 1, ENOENT)
  const okExec = await runMaestroMobileCli(synth.yamlContent, {
    execFileFn: async () => ({ stdout: 'Flow passed', stderr: '', code: 0 }),
  });
  assert.equal(okExec.status, 'EXECUTED_OK');

  const failExec = await runMaestroMobileCli(synth.yamlContent, {
    execFileFn: async () => ({ stdout: '', stderr: 'Element not found', code: 1 }),
  });
  assert.equal(failExec.status, 'EXECUTED_FAILED');

  const missingBin = await runMaestroMobileCli(synth.yamlContent, {
    execFileFn: async () => {
      const err = new Error('spawn maestro ENOENT') as NodeJS.ErrnoException;
      err.code = 'ENOENT';
      throw err;
    },
  });
  assert.equal(missingBin.status, 'TOOL_NOT_INSTALLED');

  // Electron probe without binary honestly reports TOOL_NOT_INSTALLED
  const electronProbe = await runElectronDesktopProbe(htmlPath);
  assert.equal(electronProbe.status, 'TOOL_NOT_INSTALLED');
});

test('Gap 4: Cloud IaC Topology Dissector (K8s/Terraform/Compose) and Bi-Directional GitHub/Jira/Linear/TestRail Sync', () => {
  const iacDir = path.join(process.cwd(), 'benchmarks', 'fixtures', 'cloud-iac-stack');
  const iac = analyzeRepoIacTopology(iacDir);
  assert.equal(iac.provenance, 'STATIC_ANALYSIS');
  assert.ok(iac.resources.length >= 6, 'Must discover Compose, K8s Deployment/Service/Ingress, and Terraform resources');
  assert.ok(iac.misconfigurations.some((m) => m.ruleId === 'OPEN_INGRESS_0_0_0_0'));
  assert.ok(iac.misconfigurations.some((m) => m.ruleId === 'UNPINNED_LATEST_IMAGE'));
  assert.ok(iac.misconfigurations.some((m) => m.ruleId === 'HTTP_WITHOUT_TLS_INGRESS'));

  // GitHub webhook HMAC verification
  const rawPayload = JSON.stringify({ action: 'opened', number: 42 });
  const secret = 'gh-whsec-test-123';
  const validSig = `sha256=${crypto.createHmac('sha256', secret).update(rawPayload).digest('hex')}`;
  assert.equal(verifyGitHubWebhookSignature(rawPayload, validSig, secret), true);
  assert.equal(verifyGitHubWebhookSignature(rawPayload, 'sha256=deadbeef', secret), false);

  // PR Quality Gate Markdown comment
  const prMd = buildPullRequestQualityComment({
    projectName: 'Acme Checkout',
    commitSha: 'abcdef1234567890',
    releaseDecision: 'BLOCKED_BY_QUALITY_GATE',
    passRatePercent: 75,
    executedCount: 12,
    totalCases: 16,
    criticalFindings: 1,
    iacTopology: iac,
    auditSealHash: 'a'.repeat(64),
  });
  assert.match(prMd, /BLOCKED_BY_QUALITY_GATE/);
  assert.match(prMd, /Cloud IaC Topology/);

  // Jira, Linear, TestRail dry-run payload synthesis
  const mockState = {
    appName: 'Acme Checkout',
    rtmRows: [
      { testId: 'TC-01', title: 'Checkout submit', moduleName: 'Checkout', executionVerdict: 'FAILED', expectedResult: '200', actualObservedResult: '500' },
      { testId: 'TC-02', title: 'Cart view', moduleName: 'Cart', executionVerdict: 'PASSED', expectedResult: '200', actualObservedResult: '200' },
    ],
    owaspDastSummary: {
      findings: [
        { owaspCategory: 'API1:2023', categoryName: 'BOLA', endpoint: '/api/orders/1', status: 'VULNERABLE', severity: 'HIGH', observedResponse: '200 leaked' },
      ],
    },
  } as unknown as CompiledSdlcState;

  const jira = buildIssueTrackerPayloads(mockState, 'JIRA', { projectKey: 'ACME' });
  assert.equal(jira.status, 'DRY_RUN_PAYLOAD_READY');
  assert.equal(jira.itemCount, 2);

  const linear = buildIssueTrackerPayloads(mockState, 'LINEAR', { teamId: 'ENG' });
  assert.equal(linear.itemCount, 1);

  const testRail = buildIssueTrackerPayloads(mockState, 'TESTRAIL', { runId: 99 });
  assert.equal(testRail.itemCount, 1);

  // Inbound Jira ticket -> BRD row + Gherkin feature
  const ingested = ingestInboundRequirementTicket({
    sourceSystem: 'JIRA',
    ticketKey: 'ACME-404',
    summary: 'Prevent duplicate order submission',
    acceptanceCriteria: ['User submits an order with idempotency key', 'Duplicate submission returns HTTP 409'],
    moduleName: 'Orders',
  });
  assert.equal(ingested.brdRow.ruleId, 'BR-ACME-404');
  assert.equal(ingested.brdRow.provenance, 'SOURCE_DOCUMENT');
  assert.match(ingested.gherkinFeature, /Feature: Prevent duplicate order submission/);
});

test('Gap 5: Empirical 8-archetype benchmark report records mobile touch, polyglot AST, Cloud IaC, and self-healing recovery', () => {
  const latestPath = path.join(process.cwd(), 'benchmarks', 'results', 'latest.json');
  assert.ok(fs.existsSync(latestPath), 'benchmarks/results/latest.json must exist');
  const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8')) as BenchmarkResultReport;
  assert.ok(latest.multiStackCorpus, 'latest.json must include multiStackCorpus');
  assert.equal(latest.multiStackCorpus?.archetypesEvaluated, 8);
  assert.equal(latest.multiStackCorpus?.mobileTouchPassRate, 1);
  assert.equal(latest.multiStackCorpus?.mobileBrokenDetected, true);
  assert.ok((latest.multiStackCorpus?.polyglotRoutesDiscovered ?? 0) >= 3);
  assert.ok((latest.multiStackCorpus?.iacMisconfigurationsDetected ?? 0) >= 3);
  assert.equal(latest.multiStackCorpus?.selfHealingRecoveryRate, 1);
});

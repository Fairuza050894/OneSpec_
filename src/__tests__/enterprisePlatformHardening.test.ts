import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { NextRequest } from 'next/server';

import { issuePlatformJwt, verifyPlatformJwt } from '@/lib/platformJwt';
import { getRequestAuth } from '@/lib/requestAuth';
import { EnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import { ScimProvisioningService } from '@/services/platform/scimService';
import { loadOidcConfigFromEnv, OidcFederationService, verifyOidcIdToken, type OidcFederationConfig, type OidcJwk } from '@/services/platform/authFederationService';
import { ValidationEvidenceService } from '@/services/platform/validationEvidenceService';
import { createBackup, pruneExpiredBackups, restoreBackup, verifyBackupManifest } from '@/services/platform/backupService';
import { sendNotification } from '@/services/platform/notificationService';
import { probeTool } from '@/services/platform/toolCapabilityRegistry';
import { runCrossBrowserSmokeSuite } from '@/services/testing/crossBrowserRunner';
import { auditPdfSourceHtml, taggedPdfOptions } from '@/services/docs/pdfAccessibilityService';
import { buildBenefitsRealizationPlan, evaluateFeasibility, generateAdrMarkdown } from '@/services/governance/decisionGovernanceService';
import { CollaborationService } from '@/services/collaboration/collaborationService';
import { applyQaForceResultsToRtm, exportQaForceYaml, parseQaForceResults } from '@/services/integrations/qaForceIntegrationService';
import { importTestAccinoArtifact } from '@/services/integrations/testaccinoImportService';
import { buildPerformanceTestPresets, parsePerformanceTestSummary } from '@/services/integrations/performanceTestIntegrationService';
import { buildExternalLabPlan, parseExternalLabReport } from '@/services/integrations/externalSecurityLabService';
import { computeEnterpriseReadiness } from '@/services/platform/enterpriseReadinessService';
import { buildModuleDependencyGraph } from '@/services/repo/dependencyGraph';
import { createTraceContext, redactForLog } from '@/lib/observability';
import { ObservableRegistryTestHelper } from './helpers/observabilityTestHelper';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signRs256Token(payload: Record<string, unknown>, privateKey: crypto.KeyObject, kid: string): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = b64url(JSON.stringify(payload));
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey).toString('base64url');
  return `${header}.${body}.${signature}`;
}

test('Platform JWT: issues, verifies, rejects tamper, expiry, and cross-tenant use', () => {
  const secret = 'unit-test-master-secret-at-least-32-bytes';
  const now = Math.floor(Date.now() / 1000);
  const token = issuePlatformJwt({ sub: 'mem_1', org_id: 'org_a', email: 'a@example.com', role: 'QA_LEAD' }, secret, 60, now);
  const verified = verifyPlatformJwt(token, secret, { requiredOrgId: 'org_a', nowSeconds: now + 5 });
  assert.equal(verified.ok, true);
  if (verified.ok) {
    assert.equal(verified.claims.org_id, 'org_a');
    assert.equal(verified.claims.role, 'QA_LEAD');
  }
  assert.equal(verifyPlatformJwt(token, secret, { requiredOrgId: 'org_b', nowSeconds: now + 5 }).ok, false);
  assert.equal(verifyPlatformJwt(`${token.slice(0, -2)}xx`, secret, { nowSeconds: now + 5 }).ok, false);
  assert.equal(verifyPlatformJwt(token, secret, { nowSeconds: now + 120 }).ok, false);
});

test('EnterprisePlatformService: tenant membership, encrypted artifacts, secrets, audit chain, API-key exchange rejection', () => {
  const platform = new EnterprisePlatformService(':memory:', 'unit-test-master-secret');
  const orgA = platform.createOrganization({ name: 'Alpha Org' });
  const orgB = platform.createOrganization({ name: 'Beta Org' });
  const ownerA = platform.provisionMemberWithApiKey({ orgId: orgA.orgId, email: 'owner-a@example.com', role: 'OWNER' });
  const jwts = ownerA.apiKey.startsWith('ospk_');
  assert.equal(jwts, true);

  const apiAuth = platform.verifyJwtOrApiKey(ownerA.apiKey, { requiredPermission: 'MANAGE_MEMBERS' });
  assert.equal(apiAuth.ok, true);
  const jwt = platform.issueSignedJwt({
    orgId: orgA.orgId,
    memberId: ownerA.member.memberId,
    email: ownerA.member.email,
    role: ownerA.member.role,
  });
  const jwtAuth = platform.verifyJwtOrApiKey(jwt, { requiredPermission: 'WRITE_WORKSPACE' });
  assert.equal(jwtAuth.ok, true);
  const cross = platform.verifyJwtOrApiKey(jwt, { requiredOrgId: orgB.orgId });
  assert.equal(cross.ok, false);
  if (!cross.ok) assert.equal(cross.status, 403);

  const stored = platform.storeEncryptedArtifact({
    orgId: orgA.orgId,
    artifactType: 'REPORT',
    content: 'tenant-a-confidential-report',
    actor: ownerA.member.email,
    actorRole: 'OWNER',
  });
  const readA = platform.readEncryptedArtifact(orgA.orgId, stored.artifactId);
  assert.equal(readA?.contentBase64 ? Buffer.from(readA.contentBase64, 'base64').toString('utf8') : '', 'tenant-a-confidential-report');
  assert.equal(platform.readEncryptedArtifact(orgB.orgId, stored.artifactId), null);
  assert.throws(() => platform.storeEncryptedArtifact({
    orgId: orgB.orgId,
    artifactId: stored.artifactId,
    artifactType: 'REPORT',
    content: 'overwrite-attempt',
    actor: 'intruder@example.com',
    actorRole: 'OWNER',
  }), /CROSS_TENANT/);

  const db = platform.getDatabaseHandle();
  db.prepare('UPDATE tenant_artifacts SET ciphertext_b64 = ? WHERE artifact_id = ?').run(Buffer.from('tampered').toString('base64'), stored.artifactId);
  assert.throws(() => platform.readEncryptedArtifact(orgA.orgId, stored.artifactId), /integrity|unable to authenticate|authenticate/i);

  const secretStore = platform.storeSecret({ orgId: orgA.orgId, keyName: 'webhook-signing', plaintextValue: 'super-secret-value', actor: ownerA.member.email, actorRole: 'OWNER' });
  assert.equal(secretStore.orgId, orgA.orgId);
  assert.equal(platform.decryptSecret(orgA.orgId, 'webhook-signing'), 'super-secret-value');
  assert.equal(platform.decryptSecret(orgB.orgId, 'webhook-signing'), null);
  const redacted = platform.listSecretsRedacted(orgA.orgId);
  assert.equal(redacted.length, 1);
  assert.equal(JSON.stringify(redacted).includes('super-secret-value'), false);

  const auditValid = platform.verifyAuditChain(orgA.orgId);
  assert.equal(auditValid.valid, true);
  const firstEntry = db.prepare('SELECT seq FROM immutable_audit_ledger WHERE org_id = ? ORDER BY seq ASC LIMIT 1').get(orgA.orgId) as { seq: number };
  db.prepare('UPDATE immutable_audit_ledger SET entry_hash = ? WHERE org_id = ? AND seq = ?').run('0'.repeat(64), orgA.orgId, firstEntry.seq);
  assert.equal(platform.verifyAuditChain(orgA.orgId).valid, false);

  const deactivated = platform.setMemberActive(orgA.orgId, ownerA.member.memberId, false);
  assert.equal(deactivated?.active, false);
  const afterDeactivate = platform.verifyJwtOrApiKey(jwt, {});
  assert.equal(afterDeactivate.ok, false);
  const apiAfterDeactivate = platform.verifyJwtOrApiKey(ownerA.apiKey, {});
  assert.equal(apiAfterDeactivate.ok, false);
  platform.close();
});

test('Proxy + requestAuth: enforces JWT, rejects API key exchange, cross-tenant header, and path traversal', async () => {
  const { proxy } = await import('@/proxy');
  const prevRequire = process.env.ONESPEC_REQUIRE_PLATFORM_AUTH;
  const prevMaster = process.env.ONESPEC_MASTER_KEY;
  process.env.ONESPEC_REQUIRE_PLATFORM_AUTH = 'true';
  process.env.ONESPEC_MASTER_KEY = 'proxy-test-master-secret';
  try {
    const noToken = proxy(new NextRequest('http://localhost:3000/api/platform/readiness', { method: 'GET' }));
    assert.equal(noToken.status, 401);

    const traversal = proxy(new NextRequest('http://localhost:3000/api/replay/x/..%2fetc', { method: 'GET' }));
    assert.equal(traversal.status, 400);

    const apiKey = proxy(new NextRequest('http://localhost:3000/api/platform/readiness', {
      method: 'GET',
      headers: { authorization: 'Bearer ospk_abcdef' },
    }));
    assert.equal(apiKey.status, 401);

    const jwt = issuePlatformJwt({ sub: 'mem_proxy', org_id: 'org_proxy', email: 'proxy@example.com', role: 'OWNER' }, process.env.ONESPEC_MASTER_KEY, 300);
    const okRes = proxy(new NextRequest('http://localhost:3000/api/platform/readiness', {
      method: 'GET',
      headers: { authorization: `Bearer ${jwt}` },
    }));
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('x-middleware-request-x-onespec-runtime'), 'proxy-node');

    const crossOrg = proxy(new NextRequest('http://localhost:3000/api/platform/readiness', {
      method: 'GET',
      headers: { authorization: `Bearer ${jwt}`, 'x-onespec-org-id': 'org_other' },
    }));
    assert.equal(crossOrg.status, 403);

    const publicHealth = proxy(new NextRequest('http://localhost:3000/api/health', { method: 'GET' }));
    assert.equal(publicHealth.status, 200);

    const reqAuthApiKey = getRequestAuth({ headers: new Headers({ authorization: 'Bearer ospk_abcdef' }) });
    assert.equal(reqAuthApiKey.ok, false);
    if (!reqAuthApiKey.ok) assert.match(reqAuthApiKey.error, /API_KEY_EXCHANGE_REQUIRED/);
  } finally {
    process.env.ONESPEC_REQUIRE_PLATFORM_AUTH = prevRequire;
    if (prevMaster === undefined) delete process.env.ONESPEC_MASTER_KEY;
    else process.env.ONESPEC_MASTER_KEY = prevMaster;
    if (prevRequire === undefined) delete process.env.ONESPEC_REQUIRE_PLATFORM_AUTH;
  }
});

test('OIDC federation: verifies RS256 JWKS token, enforces issuer/audience/expiry, and fetches JWKS over HTTPS only', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicJwk = publicKey.export({ format: 'jwk' }) as unknown as OidcJwk;
  publicJwk.kid = 'kid-1';
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  const config: OidcFederationConfig = {
    issuer: 'https://idp.example.com',
    audience: 'onespec-sdlc',
    jwks: [publicJwk],
    roleMap: { qa: 'QA_LEAD' },
  };
  const now = Math.floor(Date.now() / 1000);
  const token = signRs256Token({
    iss: 'https://idp.example.com',
    aud: 'onespec-sdlc',
    sub: 'subject-1',
    email: 'qa@example.com',
    org_id: 'org_oidc',
    role: 'qa',
    iat: now,
    exp: now + 300,
  }, privateKey, 'kid-1');
  const ok = verifyOidcIdToken(token, config, { nowSeconds: now + 1 });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.identity.orgId, 'org_oidc');
    assert.equal(ok.identity.role, 'QA_LEAD');
  }
  const wrongAud = verifyOidcIdToken(token, { ...config, audience: 'other-client' }, { nowSeconds: now + 1 });
  assert.equal(wrongAud.ok, false);
  const expired = verifyOidcIdToken(token, config, { nowSeconds: now + 400 });
  assert.equal(expired.ok, false);
  const wrongKid = verifyOidcIdToken(signRs256Token({ iss: config.issuer, aud: 'onespec-sdlc', sub: 's', email: 'a@b.com', org_id: 'o', role: 'OWNER', exp: now + 300 }, privateKey, 'other'), config, { nowSeconds: now + 1 });
  assert.equal(wrongKid.ok, false);

  let calledUrl = '';
  const service = new OidcFederationService({
    issuer: 'https://idp.example.com',
    audience: 'onespec-sdlc',
    jwksUri: 'http://idp.example.com/.well-known/jwks.json',
  });
  await assert.rejects(() => service.getJwks(async () => {
    calledUrl = 'fetched';
    return new Response(JSON.stringify({ keys: [] }), { status: 200 });
  }), /HTTPS/);
  assert.equal(calledUrl, '');

  const local = new OidcFederationService({
    issuer: 'https://idp.example.com',
    audience: 'onespec-sdlc',
    jwksUri: 'http://localhost:9999/jwks',
    roleMap: { qa: 'QA_LEAD' },
  });
  const fetchMock = (async (url: string | URL | Request) => {
    assert.match(String(url), /localhost:9999\/jwks/);
    return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const verified = await local.verify(token, fetchMock);
  assert.equal(verified.ok, true);

  const prev = { issuer: process.env.ONESPEC_OIDC_ISSUER, audience: process.env.ONESPEC_OIDC_AUDIENCE, jwks: process.env.ONESPEC_OIDC_JWKS_JSON };
  process.env.ONESPEC_OIDC_ISSUER = 'https://idp.example.com';
  process.env.ONESPEC_OIDC_AUDIENCE = 'onespec-sdlc';
  process.env.ONESPEC_OIDC_JWKS_JSON = JSON.stringify({ keys: [publicJwk] });
  const loaded = loadOidcConfigFromEnv();
  assert.equal(loaded?.issuer, 'https://idp.example.com');
  if (prev.issuer === undefined) delete process.env.ONESPEC_OIDC_ISSUER; else process.env.ONESPEC_OIDC_ISSUER = prev.issuer;
  if (prev.audience === undefined) delete process.env.ONESPEC_OIDC_AUDIENCE; else process.env.ONESPEC_OIDC_AUDIENCE = prev.audience;
  if (prev.jwks === undefined) delete process.env.ONESPEC_OIDC_JWKS_JSON; else process.env.ONESPEC_OIDC_JWKS_JSON = prev.jwks;
});

test('SCIM provisioning service: create, filter, patch deactivate, and service provider config', () => {
  const platform = new EnterprisePlatformService(':memory:', 'scim-test-secret');
  const org = platform.createOrganization({ name: 'SCIM Org' });
  const scim = new ScimProvisioningService(platform);
  assert.equal(scim.serviceProviderConfig().patch !== undefined, true);
  const created = scim.createUser(org.orgId, {
    userName: 'new.user@example.com',
    emails: [{ value: 'new.user@example.com', primary: true }],
    roles: [{ value: 'TECH_WRITER' }],
  });
  assert.equal(created.created, true);
  assert.equal(created.resource.active, true);
  assert.equal(created.resource.roles[0].value, 'TECH_WRITER');
  assert.equal(scim.listUsers(org.orgId, 'userName eq "NEW.USER@example.com"').totalResults, 1);
  assert.equal(scim.listUsers(org.orgId).totalResults, 1);
  const patched = scim.patchUser(org.orgId, created.resource.id, {
    schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
    Operations: [{ op: 'replace', path: 'active', value: false }],
  });
  assert.equal(patched?.active, false);
  assert.equal(scim.deactivateUser(org.orgId, created.resource.id), true);
  const again = scim.createUser(org.orgId, { userName: 'new.user@example.com', roles: [{ value: 'OWNER' }] });
  assert.equal(again.created, false);
  assert.equal(again.resource.active, true);
  assert.equal(again.resource.roles[0].value, 'OWNER');
  assert.throws(() => scim.createUser(org.orgId, { userName: 'not-an-email' }), /valid email/i);
  platform.close();
});

test('ValidationEvidenceService: blocks until real evidence registered; unresolved pentest high blocks review', async () => {
  const dir = makeTempDir('onespec-validation-');
  const service = new ValidationEvidenceService(path.join(dir, 'evidence.json'));
  const projectId = 'proj_validation';
  const blocked = service.evaluate(projectId);
  assert.equal(blocked.status, 'BLOCKED_EXTERNAL_EVIDENCE');
  assert.deepEqual(blocked.missingKinds.sort(), ['PENTEST_REPORT', 'REAL_TARGET_RUN', 'UAT_SIGNOFF']);
  assert.throws(() => service.addEvidence({
    projectId, kind: 'REAL_TARGET_RUN', title: 'Run', owner: 'QA', authorizationRef: 'AUTH-1', artifactSha256: 'a'.repeat(64), artifactRef: 'artifacts/run.json', details: {},
  }), /targetUrl/);
  service.addEvidence({
    projectId, kind: 'REAL_TARGET_RUN', title: 'Real target run', owner: 'QA Lead', authorizationRef: 'AUTH-1', artifactSha256: 'a'.repeat(64), artifactRef: 'artifacts/run.json',
    details: { targetUrl: 'https://staging.example.com', executedAt: new Date().toISOString(), executedCount: 10, passedCount: 9 },
  });
  service.addEvidence({
    projectId, kind: 'UAT_SIGNOFF', title: 'UAT sign-off', owner: 'Business Owner', authorizationRef: 'UAT-1', artifactSha256: 'b'.repeat(64), artifactRef: 'artifacts/uat.pdf',
    details: { signedAt: new Date().toISOString(), signerName: 'Business Owner', signerRole: 'COO', accepted: true },
  });
  service.addEvidence({
    projectId, kind: 'PENTEST_REPORT', title: 'Pentest', owner: 'Security', authorizationRef: 'PENTEST-1', artifactSha256: 'c'.repeat(64), artifactRef: 'artifacts/pentest.pdf',
    details: { completedAt: new Date().toISOString(), assessor: 'External Lab', criticalFindings: 0, highFindings: 0 },
  });
  assert.equal(service.evaluate(projectId).status, 'READY_FOR_PRODUCTION_REVIEW');
  await delay(5);
  service.addEvidence({
    projectId, kind: 'PENTEST_REPORT', title: 'Pentest retest', owner: 'Security', authorizationRef: 'PENTEST-2', artifactSha256: 'd'.repeat(64), artifactRef: 'artifacts/pentest-2.pdf',
    details: { completedAt: new Date().toISOString(), assessor: 'External Lab', criticalFindings: 0, highFindings: 2 },
  });
  const blockedAgain = service.evaluate(projectId);
  assert.equal(blockedAgain.status, 'BLOCKED_EXTERNAL_EVIDENCE');
  assert.ok(blockedAgain.missingKinds.includes('PENTEST_REPORT'));
  const orgScoped = service.addEvidence({
    projectId, orgId: 'org_a', kind: 'REAL_TARGET_RUN', title: 'Org-scoped run', owner: 'QA', authorizationRef: 'AUTH-2', artifactSha256: 'e'.repeat(64), artifactRef: 'artifacts/org-a.json',
    details: { targetUrl: 'https://staging.example.com', executedAt: new Date().toISOString(), executedCount: 2, passedCount: 2 },
  });
  assert.equal(orgScoped.orgId, 'org_a');
  assert.equal(service.listEvidence(projectId, 'org_a').length, 1);
  assert.equal(service.listEvidence(projectId).length, 5);
  assert.equal(service.listEvidence(projectId, 'org_b').length, 0);
  assert.equal(service.evaluate(projectId, 'org_b').status, 'BLOCKED_EXTERNAL_EVIDENCE');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Backup/restore: encrypted archive, integrity check, retention pruning, and safe restore', (t) => {
  const tarCheck = spawnSync('tar', ['--version'], { encoding: 'utf8' });
  if (tarCheck.error) {
    t.skip('tar binary unavailable');
    return;
  }
  const dir = makeTempDir('onespec-backup-');
  const source = path.join(dir, 'vault');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(path.join(source, 'nested'), { recursive: true });
  fs.writeFileSync(path.join(source, 'project.json'), JSON.stringify({ id: 'p1', value: 'alpha' }));
  fs.writeFileSync(path.join(source, 'nested', 'run.txt'), 'execution-run');

  const key = 'backup-encryption-key-for-test';
  const created = createBackup({ sourceDir: source, outputDir: backupDir, retentionDays: 30, encryptionKey: key });
  assert.equal(created.manifest.encrypted, true);
  assert.equal(created.manifest.filesIncluded, 2);
  assert.equal(fs.existsSync(path.join(backupDir, created.manifest.archiveFile)), true);
  assert.equal(verifyBackupManifest(created.manifestPath).valid, true);

  const target = path.join(dir, 'restored');
  assert.throws(() => restoreBackup({ manifestPath: created.manifestPath, targetDir: target }), /Encryption key/);
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, 'occupied.txt'), 'x');
  assert.throws(() => restoreBackup({ manifestPath: created.manifestPath, targetDir: target, encryptionKey: key }), /empty/);
  fs.rmSync(target, { recursive: true, force: true });
  const restored = restoreBackup({ manifestPath: created.manifestPath, targetDir: target, encryptionKey: key });
  assert.equal(restored.restored, true);
  assert.equal(fs.readFileSync(path.join(target, 'nested', 'run.txt'), 'utf8'), 'execution-run');

  const future = new Date(Date.now() + 32 * 24 * 60 * 60 * 1000);
  const pruned = pruneExpiredBackups(backupDir, 30, future);
  assert.deepEqual(pruned, [created.manifest.backupId]);
  assert.equal(fs.existsSync(path.join(backupDir, created.manifest.archiveFile)), false);
  assert.equal(fs.existsSync(created.manifestPath), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Notifications: SSRF policy, signed delivery, and failure reporting without retries fabricating success', async () => {
  const platform = new EnterprisePlatformService(':memory:', 'notify-test-secret');
  const org = platform.createOrganization({ name: 'Notify Org' });
  platform.storeSecret({ orgId: org.orgId, keyName: 'signing', plaintextValue: 'shared-secret', actor: 'owner@example.com', actorRole: 'OWNER' });
  let receivedHeaders: Record<string, string> = {};
  let receivedBody = '';
  const delivered = await sendNotification({
    channel: 'SLACK', endpointUrl: 'https://hooks.example.com/services/T/B/X', orgId: org.orgId,
    title: 'Build failed', body: 'Pipeline #42 failed at test stage', severity: 'CRITICAL', secretName: 'signing',
  }, {
    platform,
    fetchFn: async (_url, init) => {
      receivedHeaders = init.headers;
      receivedBody = init.body;
      return { ok: true, status: 200 };
    },
  });
  assert.equal(delivered.status, 'DELIVERED');
  assert.equal(delivered.signed, true);
  assert.match(receivedHeaders['X-OneSpec-Signature'], /^sha256=[0-9a-f]{64}$/);
  const expected = crypto.createHmac('sha256', 'shared-secret').update(receivedBody).digest('hex');
  assert.equal(receivedHeaders['X-OneSpec-Signature'], `sha256=${expected}`);
  assert.match(receivedBody, /Build failed/);

  await assert.rejects(() => sendNotification({
    channel: 'WEBHOOK', endpointUrl: 'http://169.254.169.254/latest/meta-data', orgId: org.orgId,
    title: 'x', body: 'y', severity: 'INFO',
  }), /SSRF/);
  const failed = await sendNotification({
    channel: 'DISCORD', endpointUrl: 'https://discord.example.com/webhook', orgId: org.orgId,
    title: 'x', body: 'y', severity: 'WARNING',
  }, { platform, fetchFn: async () => ({ ok: false, status: 500 }) });
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.httpStatus, 500);
  platform.close();
});

test('Toolchain probe & cross-browser runner: honest AVAILABLE / NOT_INSTALLED / timeout classification', async () => {
  const profile = { id: 'demo', displayName: 'Demo', binary: 'demo-bin', category: 'SAST' as const, versionArgs: ['--version'], installHint: 'install demo', standards: ['ISO'] };
  assert.equal(probeTool(profile, () => ({ status: 0, stdout: 'demo 1.2.3\n', stderr: '' })).status, 'AVAILABLE');
  assert.equal(probeTool(profile, () => ({ status: null, stdout: '', stderr: '', errorCode: 'ENOENT' })).status, 'TOOL_NOT_INSTALLED');
  assert.equal(probeTool(profile, () => ({ status: null, stdout: '', stderr: '', errorCode: 'ETIMEDOUT' })).status, 'TIMEOUT');
  assert.equal(probeTool(profile, () => ({ status: 1, stdout: '', stderr: 'error' })).status, 'ERROR');

  const fakeDriver = {
    async launch(browser: 'chromium' | 'firefox' | 'webkit') {
      if (browser === 'firefox') throw new Error("Executable doesn't exist at /tmp/firefox");
      if (browser === 'webkit') throw new Error('Navigation crashed');
      return {
        async newPage() { return { async goto() { return null; }, async title() { return 'OneSpec Studio'; } }; },
        async close() { return undefined; },
      };
    },
  };
  const results = await runCrossBrowserSmokeSuite({ url: 'https://example.com/', browsers: ['chromium', 'firefox', 'webkit'], driver: fakeDriver });
  assert.equal(results.find((r) => r.browser === 'chromium')?.status, 'PASSED');
  assert.equal(results.find((r) => r.browser === 'chromium')?.provenance, 'EMPIRICAL_PLAYWRIGHT');
  assert.equal(results.find((r) => r.browser === 'firefox')?.status, 'TOOL_NOT_INSTALLED');
  assert.equal(results.find((r) => r.browser === 'firefox')?.provenance, 'NOT_RUN');
  assert.equal(results.find((r) => r.browser === 'webkit')?.status, 'FAILED');
  await assert.rejects(() => runCrossBrowserSmokeSuite({ url: 'javascript:alert(1)', driver: fakeDriver }), /http/);
});

test('PDF accessibility preflight: catches missing lang/title/alt/caption/scope and exposes NOT_CERTIFIED', () => {
  const good = '<!doctype html><html lang="en"><head><title>Report</title></head><body><h1>Report</h1><h2>Details</h2><table><caption>Cases</caption><tr><th scope="col">ID</th></tr><tr><td>1</td></tr></table><img src="x.png" alt="Diagram"></body></html>';
  const goodAudit = auditPdfSourceHtml(good);
  assert.equal(goodAudit.passed, true);
  assert.equal(goodAudit.findings.length, 0);
  assert.equal(goodAudit.pdfAConformance, 'NOT_CERTIFIED');
  const bad = '<html><body><h1>A</h1><h3>B</h3><table><tr><th>No scope</th></tr></table><img src="a.png"></body></html>';
  const badIds = auditPdfSourceHtml(bad).findings.map((f) => f.ruleId);
  for (const rule of ['HTML_LANG', 'DOCUMENT_TITLE', 'HEADING_SKIP', 'TABLE_TH_SCOPE', 'TABLE_CAPTION', 'IMAGE_ALT']) {
    assert.ok(badIds.includes(rule), `expected ${rule} in ${badIds.join(',')}`);
  }
  assert.deepEqual(taggedPdfOptions(), { tagged: true, outline: true, printBackground: true });
});

test('Decision governance: ADR markdown, weighted feasibility ranking, and NOT_MEASURED benefits', () => {
  const adr = generateAdrMarkdown({
    id: 'ADR-001', title: 'Use platform JWT gate', status: 'ACCEPTED', date: '2026-12-17', deciders: ['CTO', 'Security Lead'],
    context: 'API keys must not be accepted directly by the global proxy.', decision: 'Exchange keys for short-lived HS256 JWTs.',
    consequences: ['Revocation bounded by TTL', 'Session cookie is HttpOnly'], relatedRequirements: ['SEC-01'],
  });
  assert.match(adr, /^# ADR-001: Use platform JWT gate/m);
  assert.match(adr, /## Architecture Governance/);
  assert.throws(() => generateAdrMarkdown({ id: 'ADR-1', title: 'x', status: 'ACCEPTED', date: '2026-12-17', deciders: ['a'], context: 'c', decision: 'd', consequences: ['e'] }), /ADR-001/);

  const feas = evaluateFeasibility({
    weights: { security: 0.6, cost: 0.4 },
    options: [
      { name: 'Option A', scores: { security: 5, cost: 3 }, estimatedCost: 100, estimatedBenefit: 250 },
      { name: 'Option B', scores: { security: 2, cost: 5 }, estimatedCost: 50, estimatedBenefit: null },
    ],
    decision: 'Choose A for stronger security posture.',
  });
  assert.equal(feas.ranking[0].name, 'Option A');
  assert.equal(feas.ranking[0].rank, 1);
  assert.equal(feas.ranking[0].benefitCostRatio, 2.5);
  assert.equal(feas.ranking[1].benefitCostRatio, null);

  const plan = buildBenefitsRealizationPlan({
    items: [
      { kpi: 'Defects escaped', unit: 'count', baseline: 20, target: 5, actual: null, owner: 'QA Lead', reviewDate: '2027-01-31', direction: 'LOWER_IS_BETTER' },
      { kpi: 'Automation coverage', unit: '%', baseline: 40, target: 80, actual: 60, owner: 'QA Lead', reviewDate: '2027-01-31', direction: 'HIGHER_IS_BETTER' },
    ],
    totalEstimatedCost: 1000,
    totalEstimatedBenefit: 1500,
  });
  assert.equal(plan.items[0].status, 'NOT_MEASURED');
  assert.equal(plan.items[0].realizationPercent, null);
  assert.equal(plan.items[1].status, 'MEASURED');
  assert.equal(plan.items[1].realizationPercent, 50);
  assert.equal(plan.roiPercent, 50);
});

test('Collaboration: tenant-scoped comments, defect lifecycle, and translation transitions', () => {
  const collab = new CollaborationService(':memory:');
  const comment = collab.addComment({ orgId: 'org_a', projectId: 'proj', artifactRef: 'rtm:TC-1', authorEmail: 'qa@example.com', authorRole: 'QA_LEAD', body: 'Needs clearer expected result' });
  const reply = collab.addComment({ orgId: 'org_a', projectId: 'proj', artifactRef: 'rtm:TC-1', authorEmail: 'writer@example.com', authorRole: 'TECH_WRITER', body: 'Updated', parentId: comment.commentId });
  assert.equal(collab.listComments('org_a', 'proj', 'rtm:TC-1').length, 2);
  assert.equal(collab.listComments('org_b', 'proj').length, 0);
  assert.ok(collab.resolveComment('org_a', comment.commentId, 'qa@example.com')?.resolvedAt);
  assert.equal(collab.resolveComment('org_b', comment.commentId, 'x@example.com'), null);
  assert.throws(() => collab.addComment({ orgId: 'org_b', projectId: 'proj', artifactRef: 'rtm:TC-1', authorEmail: 'x@example.com', authorRole: 'QA_LEAD', body: 'cross', parentId: reply.commentId }), /Parent comment/);

  const defect = collab.createDefect({ orgId: 'org_a', projectId: 'proj', title: 'Login fails for external partner', description: 'Observed 401 after valid credentials', severity: 'CRITICAL', externalKey: 'JIRA-101', linkedTestId: 'TC-LOGIN-01', createdBy: 'qa@example.com' });
  assert.equal(collab.getDefect('org_b', defect.defectId), null);
  const updated = collab.updateDefectStatus({ orgId: 'org_a', defectId: defect.defectId, status: 'FIXED', assignee: 'dev@example.com', externalKey: 'JIRA-101' });
  assert.equal(updated?.status, 'FIXED');
  assert.equal(collab.updateDefectStatus({ orgId: 'org_b', defectId: defect.defectId, status: 'CLOSED' }), null);

  const translation = collab.upsertTranslation({ orgId: 'org_a', projectId: 'proj', artifactRef: 'manual:sec-1', locale: 'en', content: 'Login steps', updatedBy: 'writer@example.com' });
  assert.equal(translation.status, 'DRAFT');
  assert.throws(() => collab.transitionTranslation({ orgId: 'org_a', translationId: translation.translationId, status: 'APPROVED', actor: 'reviewer@example.com' }), /Invalid translation transition/);
  const review = collab.transitionTranslation({ orgId: 'org_a', translationId: translation.translationId, status: 'IN_REVIEW', actor: 'writer@example.com' });
  assert.equal(review.status, 'IN_REVIEW');
  const approved = collab.transitionTranslation({ orgId: 'org_a', translationId: translation.translationId, status: 'APPROVED', actor: 'reviewer@example.com' });
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.reviewer, 'reviewer@example.com');
  assert.equal(collab.getTranslation('org_b', translation.translationId), null);
  collab.close();
});

test('QA Force integration: deterministic YAML export, JSON/JUnit import, and RTM application', () => {
  const state = {
    appName: 'Demo App',
    targetUrl: 'https://demo.example.com',
    rtmRows: [{
      testId: 'TC-001', testTitle: 'Login succeeds', moduleName: 'Auth', pagePath: '/login', expectedOutcome: 'Dashboard shown',
      executionVerdict: 'NOT_RUN', actualObservedResult: 'Belum dieksekusi', manualSteps: [{ action: 'Open login', expectedResult: 'Form visible' }],
    }],
  } as unknown as Parameters<typeof exportQaForceYaml>[0];
  const yaml = exportQaForceYaml(state);
  assert.match(yaml, /generator: "OneSpec SDLC Studio"/);
  assert.match(yaml, /id: "TC-001"/);
  assert.match(yaml, /action: "Open login"/);
  assert.equal(yaml.includes('...more'), false);

  const report = parseQaForceResults(JSON.stringify({ runId: 'run-1', results: [{ testId: 'TC-001', status: 'passed', durationMs: 123 }] }));
  assert.equal(report.sourceFormat, 'JSON');
  const applied = applyQaForceResultsToRtm(state, report);
  assert.equal(applied.matched, 1);
  assert.equal(applied.rtmRows[0].executionVerdict, 'PASSED');
  assert.equal(applied.rtmRows[0].durationMs, 123);
  const junit = '<testsuite name="QA Force"><testcase name="TC-001 Login succeeds" time="0.5"/></testsuite>';
  const junitReport = parseQaForceResults(junit);
  assert.equal(junitReport.sourceFormat, 'JUNIT_XML');
  assert.equal(junitReport.results[0].testId, 'TC-001');
  assert.equal(junitReport.results[0].status, 'PASSED');
  assert.throws(() => parseQaForceResults(JSON.stringify({ results: [{ testId: 'TC-1', status: 'mystery' }] })), /Unsupported QA Force result status/);
});

test('Testaccino import boundary: parses Playwright/Gherkin/CSV user exports and rejects binaries/overseas archives', () => {
  const spec = importTestAccinoArtifact({
    filename: 'checkout.spec.ts',
    content: `test.describe('Checkout', () => {\n  test('applies coupon', async ({ page }) => {\n    await page.goto('/checkout');\n    await page.getByRole('button', { name: 'Apply' }).click();\n  });\n});\n`,
  });
  assert.equal(spec.kind, 'PLAYWRIGHT_SPEC');
  assert.equal(spec.provenance, 'USER_EXPORTED_ARTIFACT_IMPORT');
  assert.equal(spec.cases[0].status, 'IMPORTED_UNEXECUTED');
  assert.ok(spec.cases[0].selectors.length > 0);

  const feature = importTestAccinoArtifact({
    filename: 'login.feature',
    content: 'Feature: Login\n  Scenario: Valid credentials\n    Given I open login\n    When I submit valid credentials\n    Then I see dashboard\n',
  });
  assert.equal(feature.kind, 'GHERKIN_FEATURE');
  assert.equal(feature.cases[0].module, 'Login');
  assert.equal(feature.cases[0].steps.length, 3);

  const csv = importTestAccinoArtifact({ filename: 'cases.csv', content: 'ID,Title,Section,Priority\nC1,Verify access,Auth,High\n' });
  assert.equal(csv.cases[0].caseId, 'C1');
  assert.equal(csv.cases[0].priority, 'High');

  assert.throws(() => importTestAccinoArtifact({ filename: 'tool.zip', content: 'x' }), /UNSUPPORTED_ACQUISITION/);
  assert.throws(() => importTestAccinoArtifact({ filename: 'bad.exe', content: 'x' }), /UNSUPPORTED_ACQUISITION/);
  assert.throws(() => importTestAccinoArtifact({ filename: '../escape.csv', content: 'Title\na' }), /safe filename/);
  assert.throws(() => importTestAccinoArtifact({ filename: 'big.csv', content: `Title\n${'a'.repeat(2 * 1024 * 1024 + 1)}` }), /2 MiB/);
});

test('PerformanceTest/k6 integration: presets and imported summary thresholds', () => {
  const presets = buildPerformanceTestPresets({ targetUrl: 'https://app.example.com', scenarios: ['smoke', 'baseline'] });
  assert.equal(presets.length, 2);
  assert.equal(presets[0].provenance, 'STATIC_SCENARIO_PRESET');
  assert.throws(() => buildPerformanceTestPresets({ targetUrl: 'ftp://app.example.com' }), /http or https/);
  const summary = parsePerformanceTestSummary({
    scenario: 'smoke',
    metrics: { http_req_duration: { 'p(95)': 210, avg: 120 }, http_reqs: { rate: 42, count: 320 }, http_req_failed: { rate: 0.01 } },
  }, { maxP95Ms: 500, maxErrorRatePercent: 2 });
  assert.equal(summary.thresholdStatus, 'PASSED');
  assert.equal(summary.p95Ms, 210);
  assert.equal(summary.errorRatePercent, 1);
  const failed = parsePerformanceTestSummary('{"p95Ms":900,"throughputRps":5,"errorRatePercent":3}', { maxP95Ms: 500, maxErrorRatePercent: 2 });
  assert.equal(failed.thresholdStatus, 'FAILED');
  assert.throws(() => parsePerformanceTestSummary('{"p95Ms":-1,"throughputRps":1,"errorRatePercent":0}'), /finite number/);
});

test('External security lab: dry-run plan is blocked by default, allowlisted only, and SARIF/JSON imports normalize', () => {
  const blocked = buildExternalLabPlan({ scanner: 'premanterminal-scanner', targetUrl: 'https://app.example.com', authorizationRef: 'AUTH-2026-01', env: { NODE_ENV: 'test' } });
  assert.equal(blocked.status, 'BLOCKED_BY_POLICY');
  assert.equal(blocked.argv, null);
  const enabled = buildExternalLabPlan({
    scanner: 'premanterminal-scanner', targetUrl: 'https://app.example.com/path', authorizationRef: 'AUTH-2026-01', env: { NODE_ENV: 'test', ONESPEC_ENABLE_EXTERNAL_LAB: 'true' },
  });
  assert.equal(enabled.status, 'PLAN_READY');
  assert.equal(enabled.argv?.[0], 'premanterminal-scanner');
  assert.equal(enabled.provenance, 'DRY_RUN_PLAN_NO_EXECUTION');
  const metadata = buildExternalLabPlan({ scanner: 'premanterminal-soc', targetUrl: 'http://169.254.169.254/', authorizationRef: 'AUTH-2026-01', env: { NODE_ENV: 'test', ONESPEC_ENABLE_EXTERNAL_LAB: 'true' } });
  assert.equal(metadata.status, 'BLOCKED_BY_POLICY');
  assert.match(metadata.reason || '', /SSRF/);
  const sarif = parseExternalLabReport({
    format: 'SARIF',
    payload: { runs: [{ results: [{ ruleId: 'XSS-1', level: 'error', message: { text: 'Reflected XSS' }, locations: [{ physicalLocation: { artifactLocation: { uri: 'app/routes.ts' }, region: { startLine: 42 } } }] }] }] },
  });
  assert.equal(sarif.findings[0].severity, 'CRITICAL');
  assert.equal(sarif.findings[0].line, 42);
  const json = parseExternalLabReport({ format: 'JSON', payload: { findings: [{ id: 'F1', severity: 'high', title: 'Weak TLS', target: 'app.example.com' }] } });
  assert.equal(json.sourceFormat, 'JSON');
  assert.equal(json.findings[0].severity, 'HIGH');
});

test('Observability: redacts secrets, propagates trace context, renders Prometheus metrics', () => {
  const registry = new ObservableRegistryTestHelper().registry;
  registry.recordHttpRequest('GET', '/api/health', 200, 12);
  registry.setGauge('onespec_test_queue_depth', 3, { env: 'test' });
  const text = registry.renderPrometheus();
  assert.match(text, /onespec_http_requests_total\{method="GET",route="\/api\/health",status="200"\} 1/);
  assert.match(text, /onespec_http_request_duration_ms_bucket/);
  assert.match(text, /onespec_test_queue_depth\{env="test"\} 3/);
  const snap = registry.snapshot();
  assert.ok(snap.counters.length > 0);
  assert.ok(snap.histograms[0].p95Ms !== undefined);
  const traceId = 'a'.repeat(32);
  const parentSpanId = 'b'.repeat(16);
  const trace = createTraceContext(
    new Headers({ 'x-request-id': 'req-test-1', traceparent: `00-${traceId}-${parentSpanId}-01` }),
    1234
  );
  assert.equal(trace.requestId, 'req-test-1');
  assert.equal(trace.traceId, traceId);
  assert.equal(trace.parentSpanId, parentSpanId);
  assert.match(trace.traceparent, new RegExp(`^00-${traceId}-[0-9a-f]{16}-01$`));
  const redacted = redactForLog({ apiKey: 'super-secret-key', nested: { password: 'pw', safe: 'ok' } });
  assert.deepEqual(redacted, { apiKey: '[REDACTED]', nested: { password: '[REDACTED]', safe: 'ok' } });
  assert.equal(JSON.stringify(redacted).includes('super-secret-key'), false);
});

test('Enterprise readiness: dependency graph acyclic, deployment/SLO/license artifacts present, no fabricated production claim', () => {
  const graph = buildModuleDependencyGraph(process.cwd());
  assert.equal(graph.circularDependencies.length, 0, `Expected zero circular dependencies, got ${JSON.stringify(graph.circularDependencies)}`);
  const readiness = computeEnterpriseReadiness({ repoDir: process.cwd(), env: { NODE_ENV: 'test' }, runToolProbe: false });
  assert.equal(readiness.provenance, 'RUNTIME_SELF_ASSESSMENT');
  assert.ok(readiness.checks.find((c) => c.id === 'deployment-artifacts')?.ready);
  assert.ok(readiness.checks.find((c) => c.id === 'slo-document')?.ready);
  assert.ok(readiness.checks.find((c) => c.id === 'license-register')?.ready);
  assert.equal(readiness.architecture.circularDependencies, 0);
  assert.equal(readiness.licenseRegister.runtimeExceptions.length, 1);
  assert.match(readiness.summary.note, /external evidence/);
  assert.equal(JSON.stringify(readiness).includes('PRODUCTION_GO'), false);
});

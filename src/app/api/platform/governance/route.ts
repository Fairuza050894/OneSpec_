import { NextRequest, NextResponse } from 'next/server';
import {
  getEnterprisePlatformService,
  type TenantRole,
} from '@/services/platform/enterprisePlatformService';

export const dynamic = 'force-dynamic';

export async function GET() {
  const platform = getEnterprisePlatformService();
  return NextResponse.json({
    success: true,
    controlPlane: platform.getPlatformHealthSummary(),
    capabilities: {
      multiTenantIsolation: true,
      rbacRoles: ['OWNER', 'ADMIN', 'QA_LEAD', 'TECH_WRITER', 'AUDITOR_READONLY'],
      secretsEncryption: 'AES-256-GCM + HKDF-SHA256',
      artifactEncryptionAtRest: 'AES-256-GCM + HKDF-SHA256 per-tenant DEK + SHA-256 integrity',
      persistentJobQueue: true,
      immutableAuditChain: 'SHA-256 hash-chained ledger',
      authEnforcementMode: process.env.ONESPEC_REQUIRE_PLATFORM_AUTH === 'true' ? 'GLOBAL_PROXY_ENFORCED' : 'LOCAL_ORIGIN_GUARD_ONLY',
      oidcFederationConfigured: Boolean(process.env.ONESPEC_OIDC_ISSUER && process.env.ONESPEC_OIDC_AUDIENCE),
      scimProvisioningConfigured: (process.env.ONESPEC_SCIM_TOKEN || '').length >= 16,
    },
  });
}

export async function POST(req: NextRequest) {
  const platform = getEnterprisePlatformService();
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const action = String(body.action || '');
  const authHeader = req.headers.get('authorization') || String(body.credential || '');

  try {
    if (action === 'CREATE_ORG') {
      const org = platform.createOrganization({
        name: String(body.name || ''),
        slug: typeof body.slug === 'string' ? body.slug : undefined,
      });
      const ownerEmail = String(body.ownerEmail || 'owner@onespec.local');
      const provisioned = platform.provisionMemberWithApiKey({
        orgId: org.orgId,
        email: ownerEmail,
        role: 'OWNER',
      });
      return NextResponse.json({
        success: true,
        organization: org,
        owner: provisioned.member,
        apiKey: provisioned.apiKey,
      });
    }

    const orgId = String(body.orgId || '');
    if (action === 'PROVISION_MEMBER') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'MANAGE_MEMBERS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      const provisioned = platform.provisionMemberWithApiKey({
        orgId: auth.context.orgId,
        email: String(body.email || ''),
        role: (String(body.role || 'AUDITOR_READONLY') as TenantRole),
      });
      return NextResponse.json({ success: true, ...provisioned });
    }

    if (action === 'STORE_ARTIFACT') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'CURATE_DOCS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      const content = typeof body.contentBase64 === 'string'
        ? Buffer.from(body.contentBase64, 'base64')
        : String(body.content || '');
      const metadata = platform.storeEncryptedArtifact({
        orgId: auth.context.orgId,
        artifactId: typeof body.artifactId === 'string' ? body.artifactId : undefined,
        artifactType: String(body.artifactType || 'DOCUMENT'),
        content,
        actor: auth.context.email,
        actorRole: auth.context.role,
      });
      return NextResponse.json({ success: true, artifact: metadata });
    }

    if (action === 'READ_ARTIFACT') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'READ_ARTIFACTS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      const artifact = platform.readEncryptedArtifact(auth.context.orgId, String(body.artifactId || ''));
      if (!artifact) return NextResponse.json({ success: false, error: 'Artifact not found in tenant scope.' }, { status: 404 });
      return NextResponse.json({ success: true, artifact });
    }

    if (action === 'LIST_ARTIFACTS') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'READ_ARTIFACTS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      return NextResponse.json({ success: true, artifacts: platform.listArtifacts(auth.context.orgId) });
    }

    if (action === 'STORE_SECRET') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'MANAGE_SECRETS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      const metadata = platform.storeSecret({
        orgId: auth.context.orgId,
        keyName: String(body.keyName || ''),
        plaintextValue: String(body.plaintextValue || ''),
        actor: auth.context.email,
        actorRole: auth.context.role,
      });
      return NextResponse.json({ success: true, secret: metadata });
    }

    if (action === 'LIST_SECRETS') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'READ_ARTIFACTS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      return NextResponse.json({
        success: true,
        secrets: platform.listSecretsRedacted(auth.context.orgId),
      });
    }

    if (action === 'ENQUEUE_JOB') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'RUN_TESTS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      const job = platform.enqueueJob({
        orgId: auth.context.orgId,
        jobType: String(body.jobType || 'DISCOVERY_CRAWL'),
        payload: (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>,
        actor: auth.context.email,
        actorRole: auth.context.role,
      });
      return NextResponse.json({ success: true, job });
    }

    if (action === 'VERIFY_AUDIT_CHAIN') {
      const auth = platform.verifyJwtOrApiKey(authHeader, {
        requiredOrgId: orgId || undefined,
        requiredPermission: 'READ_ARTIFACTS',
      });
      if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      return NextResponse.json({
        success: true,
        auditChain: platform.verifyAuditChain(auth.context.orgId),
      });
    }

    return NextResponse.json({ success: false, error: `Unknown governance action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}

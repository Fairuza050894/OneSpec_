import { NextRequest, NextResponse } from 'next/server';
import { getValidationEvidenceService, type ValidationEvidenceKind } from '@/services/platform/validationEvidenceService';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const scopeOrgId = getTenantScopeOrgId(auth);
  const projectId = req.nextUrl.searchParams.get('projectId') || 'default';
  const service = getValidationEvidenceService();
  return NextResponse.json({
    success: true,
    evaluation: service.evaluate(projectId, scopeOrgId),
    items: service.listEvidence(projectId, scopeOrgId),
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'APPROVE_RELEASE' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const scopeOrgId = getTenantScopeOrgId(auth);
    const service = getValidationEvidenceService();
    const record = service.addEvidence({
      projectId: String(body.projectId || 'default'),
      orgId: scopeOrgId,
      kind: String(body.kind || '') as ValidationEvidenceKind,
      title: String(body.title || ''),
      owner: String(body.owner || auth.context.email),
      authorizationRef: String(body.authorizationRef || ''),
      artifactSha256: String(body.artifactSha256 || ''),
      artifactRef: String(body.artifactRef || ''),
      details: (body.details && typeof body.details === 'object' ? body.details : {}) as Record<string, unknown>,
    });
    return NextResponse.json({ success: true, record, evaluation: service.evaluate(record.projectId, scopeOrgId) }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}

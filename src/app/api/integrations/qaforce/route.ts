import { NextRequest, NextResponse } from 'next/server';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { applyQaForceResultsToRtm, exportQaForceYaml, parseQaForceResults } from '@/services/integrations/qaForceIntegrationService';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const scopeOrgId = getTenantScopeOrgId(auth);
  const projectId = req.nextUrl.searchParams.get('projectId') || '';
  const state = workspaceVaultService.getProject(projectId, scopeOrgId)?.latestState;
  if (!state) return NextResponse.json({ success: false, error: 'Project state not found in Vault.' }, { status: 404 });
  const yaml = exportQaForceYaml(state);
  return new NextResponse(yaml, {
    status: 200,
    headers: {
      'Content-Type': 'application/yaml; charset=utf-8',
      'Content-Disposition': 'attachment; filename="qaforce-scenarios.yaml"',
      'X-OneSpec-Provenance': 'STATIC_SYNTHESIS_FROM_COMPILED_STATE',
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'RUN_TESTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  const action = String(body.action || 'IMPORT_RESULTS');
  try {
    if (action === 'EXPORT_YAML') {
      const state = body.state as Parameters<typeof exportQaForceYaml>[0] | undefined;
      if (!state) return NextResponse.json({ success: false, error: 'state is required for EXPORT_YAML.' }, { status: 400 });
      return NextResponse.json({ success: true, provenance: 'STATIC_SYNTHESIS_FROM_COMPILED_STATE', filename: 'qaforce-scenarios.yaml', yaml: exportQaForceYaml(state) });
    }
    if (action === 'IMPORT_RESULTS') {
      const payload = body.payload as string | Record<string, unknown> | undefined;
      if (!payload) return NextResponse.json({ success: false, error: 'payload (JSON object, JSON string, or JUnit XML string) is required.' }, { status: 400 });
      const report = parseQaForceResults(payload);
      let applied: ReturnType<typeof applyQaForceResultsToRtm> | null = null;
      if (body.state && typeof body.state === 'object') {
        applied = applyQaForceResultsToRtm(body.state as Parameters<typeof applyQaForceResultsToRtm>[0], report);
      }
      return NextResponse.json({ success: true, report, applied });
    }
    return NextResponse.json({ success: false, error: `Unknown QA Force action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}

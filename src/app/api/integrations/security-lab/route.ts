import { NextRequest, NextResponse } from 'next/server';
import { buildExternalLabPlan, parseExternalLabReport, type ExternalLabScanner } from '@/services/integrations/externalSecurityLabService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    success: true,
    scanners: ['premanterminal-scanner', 'premanterminal-soc'],
    policy: {
      executionEnabled: process.env.ONESPEC_ENABLE_EXTERNAL_LAB === 'true',
      mode: 'DRY_RUN_PLAN_NO_EXECUTION',
      requiresAuthorizationRef: true,
      requiresAllowlistForPrivateTargets: true,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'RUN_TESTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const action = String(body.action || '');
    if (action === 'PLAN') {
      const plan = buildExternalLabPlan({
        scanner: String(body.scanner || '') as ExternalLabScanner,
        targetUrl: String(body.targetUrl || ''),
        authorizationRef: String(body.authorizationRef || ''),
        allowedHosts: Array.isArray(body.allowedHosts) ? body.allowedHosts.filter((h): h is string => typeof h === 'string') : undefined,
      });
      return NextResponse.json({ success: plan.status === 'PLAN_READY', plan }, { status: plan.status === 'PLAN_READY' ? 200 : 403 });
    }
    if (action === 'IMPORT_REPORT') {
      const format = body.format === 'JSON' ? 'JSON' : 'SARIF';
      const report = parseExternalLabReport({ format, payload: body.payload as string | Record<string, unknown> });
      return NextResponse.json({ success: true, report });
    }
    return NextResponse.json({ success: false, error: `Unknown security lab action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { observability } from '@/lib/observability';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const format = req.nextUrl.searchParams.get('format') || 'json';
  observability.setGauge('onespec_observability_member_active', 1, { orgId: auth.context.orgId });
  if (format === 'prometheus') {
    return new NextResponse(observability.renderPrometheus(), {
      status: 200,
      headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' },
    });
  }
  return NextResponse.json({ success: true, provenance: 'RUNTIME_METRICS_SNAPSHOT', snapshot: observability.snapshot() });
}

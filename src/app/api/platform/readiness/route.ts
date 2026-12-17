import { NextRequest, NextResponse } from 'next/server';
import { computeEnterpriseReadiness } from '@/services/platform/enterpriseReadinessService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  try {
    const readiness = computeEnterpriseReadiness({ repoDir: process.cwd() });
    return NextResponse.json({ success: true, readiness });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { probeToolchain } from '@/services/platform/toolCapabilityRegistry';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const tools = probeToolchain();
  return NextResponse.json({
    success: true,
    provenance: 'LOCAL_SYSTEM_PROBE',
    checkedAt: new Date().toISOString(),
    availableCount: tools.filter((t) => t.status === 'AVAILABLE').length,
    totalCount: tools.length,
    tools,
  });
}

import { NextRequest, NextResponse } from 'next/server';
import { buildPerformanceTestPresets, parsePerformanceTestSummary, type PerformanceScenarioName } from '@/services/integrations/performanceTestIntegrationService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    success: true,
    scenarios: ['smoke', 'baseline', 'spike', 'soak', 'stress'],
    importFormats: ['k6 summary JSON', 'PerformanceTest export JSON { scenario, p95Ms, throughputRps, errorRatePercent }'],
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
    if (action === 'EXPORT_PRESETS') {
      const presets = buildPerformanceTestPresets({
        targetUrl: String(body.targetUrl || ''),
        scenarios: Array.isArray(body.scenarios) ? (body.scenarios as PerformanceScenarioName[]) : undefined,
        vus: typeof body.vus === 'number' ? body.vus : undefined,
      });
      return NextResponse.json({ success: true, presets, provenance: 'STATIC_SCENARIO_PRESET' });
    }
    if (action === 'IMPORT_SUMMARY') {
      const payload = body.payload as string | Record<string, unknown> | undefined;
      if (!payload) return NextResponse.json({ success: false, error: 'payload is required.' }, { status: 400 });
      const thresholds = body.thresholds && typeof body.thresholds === 'object'
        ? body.thresholds as { maxP95Ms?: number; maxErrorRatePercent?: number }
        : undefined;
      return NextResponse.json({ success: true, summary: parsePerformanceTestSummary(payload, thresholds) });
    }
    return NextResponse.json({ success: false, error: `Unknown PerformanceTest action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}

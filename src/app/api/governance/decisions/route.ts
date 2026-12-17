import { NextRequest, NextResponse } from 'next/server';
import { buildBenefitsRealizationPlan, evaluateFeasibility, generateAdrMarkdown, type AdrInput, type BenefitsPlanItem, type FeasibilityOption } from '@/services/governance/decisionGovernanceService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    success: true,
    capabilities: {
      adr: 'MADR/Nygard-compatible Markdown with ISO/IEC/IEEE 42010 rationale',
      feasibility: 'Weighted 0-5 scorecard from supplied inputs; no synthetic scores',
      benefitsRealization: 'KPI baseline/target/actual with explicit NOT_MEASURED state',
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'CURATE_DOCS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const action = String(body.action || '');
    if (action === 'GENERATE_ADR') {
      const markdown = generateAdrMarkdown(body.adr as AdrInput);
      return NextResponse.json({ success: true, format: 'markdown', markdown, provenance: 'AUTHORED_INPUT' });
    }
    if (action === 'EVALUATE_FEASIBILITY') {
      return NextResponse.json({ success: true, result: evaluateFeasibility({ options: body.options as FeasibilityOption[], weights: body.weights as Record<string, number>, decision: String(body.decision || '') }) });
    }
    if (action === 'BUILD_BENEFITS_PLAN') {
      return NextResponse.json({ success: true, plan: buildBenefitsRealizationPlan({ items: body.items as BenefitsPlanItem[], totalEstimatedCost: typeof body.totalEstimatedCost === 'number' ? body.totalEstimatedCost : null, totalEstimatedBenefit: typeof body.totalEstimatedBenefit === 'number' ? body.totalEstimatedBenefit : null }) });
    }
    return NextResponse.json({ success: false, error: `Unknown governance action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}

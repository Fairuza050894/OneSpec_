import { NextResponse } from 'next/server';
import { enterpriseQualityFacade } from '@/services/enterpriseQualityFacade';

export const dynamic = 'force-dynamic';

export async function GET() {
  const summary = enterpriseQualityFacade.readLatestBenchmarkReport();
  return NextResponse.json({
    success: true,
    provenance: summary.provenance,
    checkedAt: summary.checkedAt,
    benchmark: summary.benchmark,
    enterprisePillars: summary.benchmark?.enterprisePillars ?? null,
  });
}

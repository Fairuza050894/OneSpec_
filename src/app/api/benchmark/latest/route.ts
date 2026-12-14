import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import type { BenchmarkResultReport } from '@/services/benchmark/groundTruthBenchmarkService';

export const dynamic = 'force-dynamic';

export async function GET() {
  const latestPath = path.join(process.cwd(), 'benchmarks', 'results', 'latest.json');
  if (!fs.existsSync(latestPath)) {
    return NextResponse.json({
      success: true,
      report: null,
      provenance: 'NOT_RUN',
    });
  }

  try {
    const raw = fs.readFileSync(latestPath, 'utf8');
    const report = JSON.parse(raw) as BenchmarkResultReport;
    return NextResponse.json({
      success: true,
      report,
      provenance: report.provenance || 'EMPIRICAL_PLAYWRIGHT',
    });
  } catch {
    return NextResponse.json({
      success: true,
      report: null,
      provenance: 'NOT_RUN',
    });
  }
}

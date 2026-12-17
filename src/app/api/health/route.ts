import { NextResponse } from 'next/server';
import fs from 'node:fs';
import { getEnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import { loadCoverageSummary } from '@/services/platform/enterpriseReadinessService';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    const platform = getEnterprisePlatformService().getPlatformHealthSummary();
    const coverage = loadCoverageSummary();
    return NextResponse.json({
      status: 'READY',
      service: 'OneSpec SDLC Studio',
      checks: {
        filesystemWritable: true,
        platformDatabase: 'OK',
        platformOrganizations: platform.organizationsCount,
        coverageInstrumented: coverage.status === 'MEASURED',
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'NOT_READY', error: err instanceof Error ? err.message : String(err), timestamp: new Date().toISOString() },
      { status: 503 }
    );
  }
}

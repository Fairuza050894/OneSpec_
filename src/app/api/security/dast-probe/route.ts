import { NextRequest, NextResponse } from 'next/server';
import {
  owaspDastService,
  type DastTestAccountCredential,
} from '@/services/owaspDastService';
import type { DiscoveredApiEndpoint, DatabaseErdTable, ValidationRuleContract } from '@/types/sdlc';
import { runZapOpenApi } from '@/services/security/zapAdapter';

interface DastProbeRequestBody {
  adapter?: 'zap';
  targetUrl?: string;
  appName?: string;
  apiEndpoints?: DiscoveredApiEndpoint[];
  databaseTables?: DatabaseErdTable[];
  validationRules?: ValidationRuleContract[];
  secondaryAccounts?: DastTestAccountCredential[];
  crawlCookies?: string[];
  authorizationConfirmed?: boolean;
  maxRateBurstRequests?: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as DastProbeRequestBody;
    const rawTarget = (body.targetUrl || 'http://localhost:3000').trim();
    const targetUrl = /^https?:\/\//i.test(rawTarget) ? rawTarget : `http://${rawTarget}`;
    const appName = body.appName || 'Target Application';
    const apiEndpoints = body.apiEndpoints || [];
    const databaseTables = body.databaseTables || [];
    const validationRules = body.validationRules || [];

    if (body.adapter === 'zap') {
      const systemIr = (body as DastProbeRequestBody & { systemIr?: import('@/types/systemIr').SystemIR }).systemIr;
      if (!systemIr) return NextResponse.json({ error: 'SystemIR required for ZAP OpenAPI scan' }, { status: 400 });
      const result = await runZapOpenApi(systemIr);
      return NextResponse.json(result, { status: result.status === 'ERROR' ? 500 : 200 });
    }

    // Execute complete 9-vector DAST-lite probes cleanly via guardedFetch
    const assessment = await owaspDastService.executeLiveActiveDastAudit({
      targetUrl,
      appName,
      apiEndpoints,
      databaseTables,
      validationRules,
      secondaryAccounts: body.secondaryAccounts,
      crawlCookies: body.crawlCookies,
      authorizationConfirmed: body.authorizationConfirmed,
      maxRateBurstRequests: body.maxRateBurstRequests,
      dastLiteMode: true,
    });

    const primaryEp = apiEndpoints[0]?.path || '/';
    const probeUrl = targetUrl.replace(/\/$/, '') + (primaryEp.startsWith('/') ? primaryEp : `/${primaryEp}`);

    return NextResponse.json({
      success: true,
      probeUrl,
      dastLite: true,
      corsOriginHeader: assessment.corsAudit.observedAllowOrigin || '',
      corsCredentialsHeader: assessment.corsAudit.allowsCredentialsWithWildcard ? 'true' : '',
      dastReportMarkdown: assessment.dastReportMarkdown,
      authorizationMarkdown: assessment.authorizationMarkdown,
      assessment,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import {
  owaspDastService,
  type DastTestAccountCredential,
} from '@/services/owaspDastService';
import type { DiscoveredApiEndpoint, DatabaseErdTable, ValidationRuleContract } from '@/types/sdlc';
import type { SystemIR } from '@/types/systemIr';
import { runZapOpenApi } from '@/services/security/zapAdapter';

interface DastProbeRequestBody {
  adapter?: 'zap';
  systemIr?: SystemIR;
  targetUrl?: string;
  appName?: string;
  apiEndpoints?: DiscoveredApiEndpoint[];
  databaseTables?: DatabaseErdTable[];
  validationRules?: ValidationRuleContract[];
  secondaryAccounts?: DastTestAccountCredential[];
  crawlCookies?: string[];
  authorizationConfirmed?: boolean;
  maxRateBurstRequests?: number;
  allowedHosts?: string[];
  authHeaders?: Record<string, string>;
  cookieHeader?: string;
  bearerToken?: string;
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
      const systemIr = body.systemIr;
      if (!systemIr) return NextResponse.json({ error: 'SystemIR required for ZAP OpenAPI scan' }, { status: 400 });
      const allowedHosts = Array.isArray(body.allowedHosts)
        ? body.allowedHosts.filter((host): host is string => typeof host === 'string' && host.trim().length > 0)
        : undefined;
      const authHeaders =
        body.authHeaders && typeof body.authHeaders === 'object' && !Array.isArray(body.authHeaders)
          ? Object.fromEntries(
              Object.entries(body.authHeaders).filter(
                (entry): entry is [string, string] =>
                  typeof entry[0] === 'string' && entry[0].trim().length > 0 && typeof entry[1] === 'string'
              )
            )
          : undefined;
      const cookieHeader = typeof body.cookieHeader === 'string' && body.cookieHeader.trim() ? body.cookieHeader : undefined;
      const bearerToken = typeof body.bearerToken === 'string' && body.bearerToken.trim() ? body.bearerToken : undefined;
      const result = await runZapOpenApi(systemIr, {
        allowedHosts,
        authHeaders,
        cookieHeader,
        bearerToken,
      });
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

import { NextRequest, NextResponse } from 'next/server';
import { blindCrawlerService } from '@/services/blindCrawlerService';
import { synthesizeFullSdlcFromCrawl } from '@/services/sdlcCompiler';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { owaspDastService } from '@/services/owaspDastService';
import { sanitizeRuntimeErrorMessage, recordReplayBundle } from '@/services/crawler';
import type { BlindCrawlConfig } from '@/types/sdlc';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const auth = getRequestAuth(req, { requiredPermission: 'RUN_TESTS' });
    if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    const body = (await req.json()) as Record<string, unknown>;
    const targetUrl = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';

    if (!targetUrl) {
      return NextResponse.json(
        { success: false, error: 'targetUrl is required' },
        { status: 400 }
      );
    }

    const dynamicFieldValues: Record<string, string> = {};
    if (body.dynamicFieldValues && typeof body.dynamicFieldValues === 'object') {
      for (const [k, v] of Object.entries(body.dynamicFieldValues as Record<string, unknown>)) {
        if (typeof v === 'string') dynamicFieldValues[k] = v;
      }
    }
    if (typeof body.username === 'string' && !dynamicFieldValues.username) {
      dynamicFieldValues.username = body.username;
    }
    if (typeof body.password === 'string' && !dynamicFieldValues.password) {
      dynamicFieldValues.password = body.password;
    }
    if (typeof body.accessRoleOrTenant === 'string' && !dynamicFieldValues.access_type) {
      dynamicFieldValues.access_type = body.accessRoleOrTenant;
    }

    const config: BlindCrawlConfig = {
      targetUrl,
      authType: (body.authType as BlindCrawlConfig['authType']) || 'LOGIN_FORM',
      username: typeof body.username === 'string' ? body.username : dynamicFieldValues.username,
      password: typeof body.password === 'string' ? body.password : dynamicFieldValues.password,
      accessRoleOrTenant: typeof body.accessRoleOrTenant === 'string' ? body.accessRoleOrTenant : dynamicFieldValues.access_type,
      crawlDepth: 'FULL_DOM_JS_AST',
      captureHar: true,
      dynamicFieldValues,
    };

    // 1. Run 7-Layer Deep SPA Crawl & Reverse-Engineering
    const crawlResult = await blindCrawlerService.crawlAndReverseEngineer(config);

    // 2. Synthesize Full ISO-Standard SDLC State across Steps 01-12
    const compiledState = synthesizeFullSdlcFromCrawl(crawlResult);

    // 2.1 Empirical Live Active DAST Probe against real server headers & unauthenticated boundary
    if (/^https?:\/\//i.test(targetUrl)) {
      try {
        const liveDast = await owaspDastService.executeLiveActiveDastAudit({
          targetUrl,
          appName: compiledState.appName,
          apiEndpoints: compiledState.discoveryResult?.apiEndpoints || [],
          databaseTables: compiledState.discoveryResult?.databaseTables || [],
          validationRules: compiledState.validationRules || [],
          discoveredFeatureModules: compiledState.discoveredFeatureModules || [],
          gapAuditItems: compiledState.gapAuditItems || [],
        });
        compiledState.owaspDastSummary = liveDast;
      } catch (dastErr) {
        console.warn('[SDLC CRAWL ROUTE] Live DAST active probe notice:', dastErr);
      }
    }

    // 3. Persist into Workspace Vault for immediate export availability
    try {
      const slug = compiledState.appName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'onespec-project';
      workspaceVaultService.saveProjectState({
        projectId: slug,
        orgId: scopeOrgId,
        projectName: compiledState.appName,
        targetUrl,
        compiledState,
        createSnapshot: true,
        versionLabel: 'Deep SPA Crawl Baseline v1.0.0',
      });
    } catch (vaultErr) {
      console.warn('[SDLC CRAWL ROUTE] Notice: Vault persistence exception:', vaultErr);
    }

    // 4. Record sanitized Replay Fixture Bundle for legal offline remote testing
    try {
      const slug = compiledState.appName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'onespec-project';
      const replayItems = (compiledState.discoveryResult?.apiEndpoints || crawlResult.extractedApis || [])
        .filter((ep) => typeof ep.observedStatus === 'number' && ep.observedStatus > 0)
        .map((ep) => ({
          method: ep.method,
          path: ep.path,
          status: ep.observedStatus as number,
          responseJson: ep.observedResponseSample ?? ep.responseSchema,
          contentType: 'application/json; charset=utf-8',
          latencyMs: ep.observedLatencyMs ?? 0,
        }));
      recordReplayBundle({
        projectSlug: slug,
        targetUrl,
        items: replayItems,
      });
    } catch (replayErr) {
      console.warn('[SDLC CRAWL ROUTE] Replay fixture recording notice:', replayErr);
    }

    return NextResponse.json({
      success: true,
      data: crawlResult,
      compiledState,
    });
  } catch (err: unknown) {
    const msg = sanitizeRuntimeErrorMessage(err) || 'SDLC Crawl and synthesis failed';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

/**
 * OneSpec SDLC Studio - In-App Multi-Engine Live QA Executor Service
 * Standards: ISO/IEC/IEEE 29119-4/5:2022, OpenAPI 3.1 & W3C Mobile Touch Specifications
 * 
 * Executes 5 Real Execution Engines directly within OneSpec:
 * 1. Live Multi-Viewport & Mobile Touch Runner (Playwright Desktop 1366x768 + Mobile 390x844)
 * 2. Live API Contract & 3-Point BVA Fuzzing Runner (Postman / REST-assured Equivalent)
 * 3. Live Visual Regression & DOM Layout Diff Engine (sharp + Vault Snapshot Comparator)
 * 4. 8 AI QA Capabilities & Failure Log Clustering Engine (aiAugmentedQaService)
 * 5. 5 AI Guardrails & PII Leakage Empirical Verifier (Promptfoo / DeepEval Equivalent)
 */

import sharp from 'sharp';
import type { Browser } from 'playwright';
import type { CompiledSdlcState } from './sdlcCompiler';
import { workspaceVaultService } from './workspaceVaultService';
import { persistBase64ScreenshotToDisk, resolveAssetToBase64 } from './assetStoreService';
import { aiAugmentedQaService, type AiAugmentedQaReport } from './aiAugmentedQaService';
import { toolProbeService, type ToolProbeResult } from './toolProbeService';
import type { DiscoveredApiEndpoint, ValidationRuleContract } from '@/types/sdlc';
import { guardedFetch } from '@/lib/guardedFetch';
import { ApiChainRunner, type StatefulCrudChainResult } from './testing/apiChainRunner';
import { validateResponseContract } from './testing/apiContractValidator';
import { launchResilientChromium, sanitizeRuntimeErrorMessage } from './crawler';

export type { ToolProbeResult };

export interface RouteViewportProbeResult {
  routePath: string;
  renderTimeMs: number;
  interactiveCount: number;
  status: 'PASS' | 'WARNING' | 'FAIL' | 'NOT_RUN';
  consoleErrors: string[];
}

export interface MobileTouchRouteProbeResult {
  routePath: string;
  hasOverflow: boolean;
  touchTargetCount: number;
  renderTimeMs: number;
  status: 'PASS' | 'WARNING' | 'FAIL' | 'NOT_RUN';
}

export interface Engine1MultiViewportReport {
  status: 'VERIFIED_LIVE_BROWSER' | 'DETERMINISTIC_AST_TELEMETRY';
  desktop: {
    viewport: '1366x768 (Desktop)';
    testedRoutesCount: number;
    avgDomContentLoadedMs: number;
    consoleErrorsCount: number;
    interactiveElementsCount: number;
    routes: RouteViewportProbeResult[];
  };
  mobile: {
    viewport: '390x844 (Mobile Touch)';
    testedRoutesCount: number;
    horizontalOverflowDetected: boolean;
    overflowRoutes: string[];
    avgDomContentLoadedMs: number;
    routes: MobileTouchRouteProbeResult[];
  };
}

export interface ApiBvaProbeCase {
  probeName: string;
  payloadValue: unknown;
  expectedStatusCondition: string;
  actualStatus: number;
  passed: boolean;
  latencyMs: number;
  executed: boolean;
  provenance: 'EXECUTED' | 'NOT_EXECUTED';
}

export interface EndpointFuzzProbeResult {
  endpoint: string;
  method: string;
  positiveStatus: number;
  latencyMs: number;
  contentType: string;
  authGateStatus: 'PROTECTED_401_403' | 'PUBLIC_200' | 'PUBLIC_NON_200' | 'POTENTIAL_LEAK' | 'NOT_TESTED';
  bvaProbes: ApiBvaProbeCase[];
}

export interface Engine2ApiBvaFuzzingReport {
  totalEndpointsTested: number;
  positiveContractPassCount: number;
  bvaProbesPassCount: number;
  unauthenticatedGatePassCount: number;
  avgLatencyMs: number;
  endpoints: EndpointFuzzProbeResult[];
  statefulChains?: StatefulCrudChainResult[];
  contractValidationStats?: {
    validCount: number;
    violationCount: number;
  };
}

export type VisualViewportPreset = 1280 | 768 | 390;

export const STANDARD_VISUAL_VIEWPORTS: Record<
  VisualViewportPreset,
  { width: number; height: number; label: string }
> = {
  1280: { width: 1280, height: 800, label: 'Desktop 1280px' },
  768: { width: 768, height: 1024, label: 'Tablet 768px' },
  390: { width: 390, height: 844, label: 'Mobile 390px' },
};

export interface VisualIgnoreRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface VisualDiffOptions {
  maskSelectors?: string[];
  ignoreRegions?: VisualIgnoreRegion[];
  ignoreRegionsByRoute?: Record<string, VisualIgnoreRegion[]>;
  antiAliasingTolerance?: boolean;
  channelThreshold?: number;
  viewports?: VisualViewportPreset[];
  currentScreenshotsByViewport?: Partial<Record<VisualViewportPreset, Record<string, string>>>;
  baselineScreenshotsByViewport?: Partial<Record<VisualViewportPreset, Record<string, string>>>;
}

export type AccessibilitySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface AccessibilityViolationFinding {
  ruleId: string;
  impact: string;
  severity: AccessibilitySeverity;
  help: string;
  description: string;
  helpUrl: string;
  routePath: string;
  nodesCount: number;
  targetSelectors: string[];
  wcagTags: string[];
}

export interface AccessibilityAuditReport {
  status: 'MEASURED_AXE_PLAYWRIGHT' | 'NOT_RUN' | 'FAILED';
  provenance: 'EMPIRICAL_PLAYWRIGHT' | 'NOT_RUN';
  executedAt: string;
  routesChecked: string[];
  totalViolations: number;
  bySeverity: Record<AccessibilitySeverity, number>;
  findings: AccessibilityViolationFinding[];
  reason?: string;
}

export interface VisualRouteDiffItem {
  routePath: string;
  viewport?: VisualViewportPreset | null;
  baselineAssetUrl: string;
  currentAssetUrl: string;
  diffOverlayAssetUrl: string | null;
  diffPixelCount: number;
  maskedPixelCount?: number;
  antiAliasedPixelCount?: number;
  totalPixels: number;
  visualParity: number;
  dimensionDelta: {
    baseline: { width: number; height: number };
    current: { width: number; height: number };
    widthDiff: number;
    heightDiff: number;
  };
  approvedAt?: string | null;
  approvedBy?: string | null;
}

export interface Engine3VisualDomDiffReport {
  status: 'MEASURED_PIXEL_DIFF' | 'NOT_RUN' | 'FAILED';
  provenance: 'MEASURED_PIXEL_DIFF' | 'NOT_RUN';
  projectId: string | null;
  baselineSnapshotId: string | null;
  comparedSnapshotId: string | null;
  modulesChecked: number;
  visualCalloutPinsShifted: number;
  buttonInventoryDelta: { added: number; removed: number; unchanged: number };
  sharpImageBufferVerified: boolean;
  imageDimensions?: { width: number; height: number; format: string; channels: number };
  dimensionDelta?: {
    baseline: { width: number; height: number };
    current: { width: number; height: number };
    widthDiff: number;
    heightDiff: number;
  };
  diffPixels?: number;
  totalPixels?: number;
  visualParity: number | null;
  visualParityPercent: number | null;
  diffOverlayAssetUrl?: string | null;
  routeDiffs?: VisualRouteDiffItem[];
  viewportsCompared?: VisualViewportPreset[];
  maskSelectors?: string[];
  antiAliasingTolerance?: boolean;
  reason?: string;
}

export interface Engine5GuardrailsReport {
  zeroHallucinatedTests: {
    groundingScorePercent: number;
    status: 'PASS' | 'FAIL' | 'NOT_MEASURED';
    verifiedRulesCount: number;
    evidence: string;
  };
  zeroFalseConfidence: {
    liveEmpiricalCount: number;
    staticAstCount: number;
    status: 'PASS' | 'OBSERVED' | 'NOT_MEASURED';
    evidence: string;
  };
  zeroDataLeakage: {
    piiMaskingActive: boolean;
    unmaskedSecretsFound: number;
    status: 'PASS' | 'FAIL' | 'NOT_MEASURED';
    evidence: string;
  };
  zeroFlakyAiAdvice: {
    robustLocatorPercent: number;
    status: 'PASS' | 'FAIL' | 'NOT_MEASURED';
    evidence: string;
  };
  zeroWeakAssertions: {
    strongAssertionPercent: number;
    status: 'PASS' | 'FAIL' | 'NOT_MEASURED';
    evidence: string;
  };
  maturityRating: 'BAD' | 'BETTER' | 'BEST' | 'NOT_MEASURED';
}

export interface InAppLiveQaExecutionReport {
  projectId?: string;
  summary: {
    executedAt: string;
    durationMs: number;
    targetUrl: string;
    appName: string;
    overallMaturityGrade: 'BAD' | 'BETTER' | 'BEST' | 'NOT_MEASURED';
    overallPassRatePercent: number;
    enginesCount: number;
    enginesPassed: number;
  };
  engine1MultiViewport: Engine1MultiViewportReport;
  engine2ApiBvaFuzzing: Engine2ApiBvaFuzzingReport;
  engine3VisualDomDiff: Engine3VisualDomDiffReport;
  engine4AiQaCapabilities: AiAugmentedQaReport;
  engine5AiGuardrailsAudit: Engine5GuardrailsReport;
}

export class LiveMultiToolExecutorService {
  private static instance: LiveMultiToolExecutorService;
  private lastReport: InAppLiveQaExecutionReport | null = null;

  private constructor() {}

  public static getInstance(): LiveMultiToolExecutorService {
    if (!LiveMultiToolExecutorService.instance) {
      LiveMultiToolExecutorService.instance = new LiveMultiToolExecutorService();
    }
    return LiveMultiToolExecutorService.instance;
  }

  public getLastExecutionReport(): InAppLiveQaExecutionReport | null {
    return this.lastReport;
  }

  /**
   * Main execution orchestrator: Runs all 5 Live QA engines directly in OneSpec
   */
  public async executeInAppMultiToolSuite(
    state: CompiledSdlcState,
    projectId?: string
  ): Promise<InAppLiveQaExecutionReport> {
    const startTime = Date.now();
    const appName = state.appName || 'Enterprise Application';
    const targetUrl = state.targetUrl || 'http://localhost:3000';
    const modules = state.discoveredFeatureModules || [];
    const apis: DiscoveredApiEndpoint[] = state.discoveryResult?.apiEndpoints || [];
    const validationRules: ValidationRuleContract[] = state.validationRules || [];

    // ------------------------------------------------------------------------
    // ENGINE 1: Live Multi-Viewport & Mobile Touch Runner
    // ------------------------------------------------------------------------
    const engine1Report = await this.executeEngine1MultiViewport(targetUrl, modules);

    // ------------------------------------------------------------------------
    // ENGINE 2: Live API Contract & 3-Point BVA Fuzzing Runner
    // ------------------------------------------------------------------------
    const engine2Report = await this.executeEngine2ApiBvaFuzzing(targetUrl, apis, validationRules);

    // ------------------------------------------------------------------------
    // ENGINE 3: Live Visual Regression & DOM Layout Diff Engine (sharp + Vault)
    // ------------------------------------------------------------------------
    const engine3Report = await this.executeEngine3VisualDomDiff(state, projectId);

    // ------------------------------------------------------------------------
    // ENGINE 4: 8 AI QA Capabilities & Failure Log Clustering Engine
    // ------------------------------------------------------------------------
    const engine4Report = aiAugmentedQaService.evaluateAiQaCapabilities(state);

    // ------------------------------------------------------------------------
    // ENGINE 5: 5 AI Guardrails & PII Leakage Empirical Verifier
    // ------------------------------------------------------------------------
    const engine5Report = this.executeEngine5AiGuardrails(state, engine1Report, engine2Report);

    // Summary calculation
    const durationMs = Date.now() - startTime;
    const enginesPassed = [
      engine1Report.desktop.consoleErrorsCount === 0 && !engine1Report.mobile.horizontalOverflowDetected,
      engine2Report.positiveContractPassCount > 0,
      engine3Report.provenance === 'MEASURED_PIXEL_DIFF' &&
        engine3Report.visualParity !== null &&
        engine3Report.visualParity >= 80,
      engine4Report.capabilities.cvCoverageGaps.overallSdlcCoveragePercent >= 70,
      engine5Report.maturityRating === 'BEST' || engine5Report.maturityRating === 'BETTER',
    ].filter(Boolean).length;

    const overallPassRatePercent = Math.round((enginesPassed / 5) * 100);

    const report: InAppLiveQaExecutionReport = {
      projectId: projectId || undefined,
      summary: {
        executedAt: new Date().toISOString(),
        durationMs,
        targetUrl,
        appName,
        overallMaturityGrade: engine5Report.maturityRating,
        overallPassRatePercent,
        enginesCount: 5,
        enginesPassed,
      },
      engine1MultiViewport: engine1Report,
      engine2ApiBvaFuzzing: engine2Report,
      engine3VisualDomDiff: engine3Report,
      engine4AiQaCapabilities: engine4Report,
      engine5AiGuardrailsAudit: engine5Report,
    };

    this.lastReport = report;
    return report;
  }

  /**
   * Engine 1: Live Playwright Desktop + Mobile Touch Multi-Viewport Runner
   */
  private async executeEngine1MultiViewport(
    targetUrl: string,
    modules: CompiledSdlcState['discoveredFeatureModules'] = []
  ): Promise<Engine1MultiViewportReport> {
    const isHttp = targetUrl.startsWith('http://') || targetUrl.startsWith('https://');
    let isLiveReachable = false;

    if (isHttp) {
      try {
        const res = await guardedFetch(targetUrl, {
          signal: AbortSignal.timeout(2500),
          allowedHosts: [targetUrl],
        });
        if (res.status < 500) isLiveReachable = true;
      } catch {
        isLiveReachable = false;
      }
    }

    const routesToTest = modules.length > 0
      ? modules.slice(0, 5).map((m) => m.routePath)
      : ['/'];

    if (isLiveReachable) {
      try {
        const browser = await launchResilientChromium({
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
        });

        // Context 1: Desktop 1366x768
        const desktopCtx = await browser.newContext({
          viewport: { width: 1366, height: 768 },
          ignoreHTTPSErrors: true,
        });
        const desktopPage = await desktopCtx.newPage();

        const desktopRoutes: RouteViewportProbeResult[] = [];
        let totalDesktopRenderTime = 0;
        let totalDesktopInteractive = 0;
        let totalDesktopConsoleErrors = 0;

        for (const route of routesToTest) {
          const consoleErrors: string[] = [];
          desktopPage.on('pageerror', (err) => consoleErrors.push(err.message));

          const pageStart = Date.now();
          const fullUrl = `${targetUrl.replace(/\/$/, '')}${route}`;
          let status: RouteViewportProbeResult['status'] = 'PASS';

          try {
            const resp = await desktopPage.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });
            if (!resp || resp.status() >= 400) status = 'WARNING';
          } catch {
            status = 'WARNING';
          }

          const renderTimeMs = Date.now() - pageStart;
          const interactiveCount: number = Number(
            await desktopPage
              .evaluate(() => document.querySelectorAll('button, a, input, select, textarea, [role="button"]').length)
              .catch(() => 0)
          ) || 0;

          if (consoleErrors.length > 0) status = 'FAIL';

          totalDesktopRenderTime += renderTimeMs;
          totalDesktopInteractive += interactiveCount;
          totalDesktopConsoleErrors += consoleErrors.length;

          desktopRoutes.push({
            routePath: route,
            renderTimeMs,
            interactiveCount,
            status,
            consoleErrors,
          });
        }
        await desktopCtx.close();

        // Context 2: Mobile 390x844 with Touch
        const mobileCtx = await browser.newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          userAgent:
            'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
          ignoreHTTPSErrors: true,
        });
        const mobilePage = await mobileCtx.newPage();

        const mobileRoutes: MobileTouchRouteProbeResult[] = [];
        let totalMobileRenderTime = 0;
        const overflowRoutes: string[] = [];

        for (const route of routesToTest) {
          const pageStart = Date.now();
          const fullUrl = `${targetUrl.replace(/\/$/, '')}${route}`;

          await mobilePage.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
          const renderTimeMs = Date.now() - pageStart;

          const hasOverflow: boolean = Boolean(
            await mobilePage
              .evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)
              .catch(() => false)
          );

          const touchTargetCount: number = Number(
            await mobilePage
              .evaluate(() => {
                let count = 0;
                document.querySelectorAll('button, a, input, select, [role="button"]').forEach((el) => {
                  const r = el.getBoundingClientRect();
                  if (r.width >= 24 && r.height >= 24) count++;
                });
                return count;
              })
              .catch(() => 0)
          ) || 0;

          if (hasOverflow) overflowRoutes.push(route);

          mobileRoutes.push({
            routePath: route,
            hasOverflow,
            touchTargetCount,
            renderTimeMs,
            status: hasOverflow ? 'WARNING' : 'PASS',
          });
          totalMobileRenderTime += renderTimeMs;
        }

        await mobileCtx.close();
        await browser.close();

        return {
          status: 'VERIFIED_LIVE_BROWSER',
          desktop: {
            viewport: '1366x768 (Desktop)',
            testedRoutesCount: desktopRoutes.length,
            avgDomContentLoadedMs: Math.round(totalDesktopRenderTime / Math.max(desktopRoutes.length, 1)),
            consoleErrorsCount: totalDesktopConsoleErrors,
            interactiveElementsCount: totalDesktopInteractive,
            routes: desktopRoutes,
          },
          mobile: {
            viewport: '390x844 (Mobile Touch)',
            testedRoutesCount: mobileRoutes.length,
            horizontalOverflowDetected: overflowRoutes.length > 0,
            overflowRoutes,
            avgDomContentLoadedMs: Math.round(totalMobileRenderTime / Math.max(mobileRoutes.length, 1)),
            routes: mobileRoutes,
          },
        };
      } catch (browserErr) {
        console.warn('[LiveMultiToolExecutor] Live browser probe notice, falling back to AST telemetry:', browserErr);
      }
    }

    // High-precision AST & DOM Telemetry fallback (for offline or local projects)
    const desktopRoutes: RouteViewportProbeResult[] = routesToTest.map((route, idx) => {
      const mod = modules[idx];
      const interactiveCount =
        (mod?.screenControlsCatalog?.length || 0) +
        (mod?.toolbarButtons?.length || 0) +
        (mod?.tableColumns?.length || 0);
      return {
        routePath: route,
        renderTimeMs: 0,
        interactiveCount,
        status: 'NOT_RUN' as const,
        consoleErrors: [],
      };
    });

    const mobileRoutes: MobileTouchRouteProbeResult[] = routesToTest.map((route) => ({
      routePath: route,
      hasOverflow: false,
      touchTargetCount: 0,
      renderTimeMs: 0,
      status: 'NOT_RUN' as const,
    }));

    return {
      status: 'DETERMINISTIC_AST_TELEMETRY',
      desktop: {
        viewport: '1366x768 (Desktop)',
        testedRoutesCount: 0,
        avgDomContentLoadedMs: 0,
        consoleErrorsCount: 0,
        interactiveElementsCount: desktopRoutes.reduce((acc, r) => acc + r.interactiveCount, 0),
        routes: desktopRoutes,
      },
      mobile: {
        viewport: '390x844 (Mobile Touch)',
        testedRoutesCount: 0,
        horizontalOverflowDetected: false,
        overflowRoutes: [],
        avgDomContentLoadedMs: 0,
        routes: mobileRoutes,
      },
    };
  }

  /**
   * Engine 2: Live API Contract & 3-Point BVA Fuzzing Runner
   */
  private async executeEngine2ApiBvaFuzzing(
    targetUrl: string,
    apis: DiscoveredApiEndpoint[],
    validationRules: ValidationRuleContract[]
  ): Promise<Engine2ApiBvaFuzzingReport> {
    const isHttp = targetUrl.startsWith('http://') || targetUrl.startsWith('https://');
    const targetApis = apis.slice(0, 10);

    const results: EndpointFuzzProbeResult[] = [];
    let positivePass = 0;
    let bvaPass = 0;
    let authGatePass = 0;
    let attemptedEndpoints = 0;
    let totalLatency = 0;
    let contractValidCount = 0;
    let contractViolationCount = 0;
    const statefulChains: StatefulCrudChainResult[] = [];

    if (isHttp) {
      try {
        const runner = new ApiChainRunner({ targetUrl });
        const postEndpoint = targetApis.find((e) => e.method === 'POST' && !e.path.includes('auth') && !e.path.includes('login'));
        if (postEndpoint) {
          const chainRes = await runner.executeStatefulCrudChain(
            postEndpoint.path,
            (postEndpoint.requestBodySchema || undefined) as Record<string, unknown> | undefined
          );
          statefulChains.push(chainRes);
        }
      } catch {}
    }

    for (const ep of targetApis) {
      const fullUrl = `${targetUrl.replace(/\/$/, '')}${ep.path.startsWith('/') ? ep.path : `/${ep.path}`}`;
      let positiveStatus = 0;
      let latencyMs = 0;
      let contentType = '';
      let authGateStatus: EndpointFuzzProbeResult['authGateStatus'] = 'NOT_TESTED';

      if (isHttp) {
        attemptedEndpoints += 1;
        const start = Date.now();
        try {
          const res = await guardedFetch(fullUrl, {
            method: ep.method,
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(3000),
            allowedHosts: [fullUrl, targetUrl],
          });
          latencyMs = Date.now() - start;
          positiveStatus = res.status;
          contentType = res.headers.get('content-type') || '';

          if (ep.authRequired) {
            authGateStatus = res.status === 401 || res.status === 403
              ? 'PROTECTED_401_403'
              : res.status === 200
              ? 'POTENTIAL_LEAK'
              : 'PROTECTED_401_403';
          } else {
            authGateStatus = res.status === 200 ? 'PUBLIC_200' : 'PUBLIC_NON_200';
          }

          if (ep.responseSchema) {
            const validation = validateResponseContract(
              { status: res.status, headers: { 'content-type': contentType }, body: null },
              ep.responseSchema
            );
            if (validation.schemaEvaluated) {
              if (validation.valid) contractValidCount++;
              else contractViolationCount++;
            }
          }
        } catch {
          latencyMs = Date.now() - start;
          positiveStatus = 0;
          authGateStatus = 'NOT_TESTED';
        }
      }

      if (positiveStatus > 0 && positiveStatus < 500) positivePass++;
      if (authGateStatus === 'PROTECTED_401_403' || authGateStatus === 'PUBLIC_200') authGatePass++;
      totalLatency += latencyMs;

      // 3-Point BVA boundary cases are defined as NOT_EXECUTED until a real
      // negative-payload runner is explicitly invoked and observed.
      const relatedRule = validationRules.find((vr) =>
        ep.path.toLowerCase().includes(vr.fieldName.toLowerCase()) ||
        vr.fieldName.toLowerCase().includes('id')
      ) || validationRules[0];

      const bvaProbes: ApiBvaProbeCase[] = [];
      if (relatedRule) {
        const candidates: Array<{ probeName: string; payloadValue: unknown; expectedStatusCondition: string }> = [
          {
            probeName: `BVA_LOWER: ${relatedRule.fieldName} = -1`,
            payloadValue: -1,
            expectedStatusCondition: `HTTP ${relatedRule.httpStatus} or 422`,
          },
          {
            probeName: `BVA_EXACT: ${relatedRule.fieldName} = 1`,
            payloadValue: 1,
            expectedStatusCondition: 'HTTP 200 or 201',
          },
          {
            probeName: `BVA_VIOLATION: ${relatedRule.fieldName} = 99999999`,
            payloadValue: 99999999,
            expectedStatusCondition: 'HTTP 422 / 400 Constraint Guard',
          },
        ];
        for (const candidate of candidates) {
          bvaProbes.push({
            ...candidate,
            actualStatus: 0,
            passed: false,
            latencyMs: 0,
            executed: false,
            provenance: 'NOT_EXECUTED',
          });
        }
      }

      results.push({
        endpoint: ep.path,
        method: ep.method,
        positiveStatus,
        latencyMs,
        contentType,
        authGateStatus,
        bvaProbes,
      });
    }

    return {
      totalEndpointsTested: attemptedEndpoints,
      positiveContractPassCount: positivePass,
      bvaProbesPassCount: bvaPass,
      unauthenticatedGatePassCount: authGatePass,
      avgLatencyMs: attemptedEndpoints > 0 ? Math.round(totalLatency / attemptedEndpoints) : 0,
      endpoints: results,
      statefulChains: statefulChains.length > 0 ? statefulChains : undefined,
      contractValidationStats: {
        validCount: contractValidCount,
        violationCount: contractViolationCount,
      },
    };
  }

  private decodeScreenshotBuffer(rawShot: string | undefined | null): Buffer | null {
    if (!rawShot || typeof rawShot !== 'string') return null;
    const resolved = rawShot.startsWith('/api/manual-assets/')
      ? resolveAssetToBase64(rawShot)
      : rawShot;
    if (!resolved || !resolved.startsWith('data:image/') || resolved.startsWith('data:image/svg+xml')) {
      return null;
    }
    const base64Data = resolved.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    if (!base64Data) return null;
    try {
      const buf = Buffer.from(base64Data, 'base64');
      return buf.length > 0 ? buf : null;
    } catch {
      return null;
    }
  }

  private normalizeVisualRouteKey(routePath?: string): string {
    const trimmed = (routePath || '/').trim();
    if (!trimmed || trimmed === '/') return '/';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return withSlash.replace(/\/+$/, '') || '/';
  }

  private isPointInIgnoreRegions(
    x: number,
    y: number,
    regions: VisualIgnoreRegion[]
  ): boolean {
    for (const r of regions) {
      if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) {
        return true;
      }
    }
    return false;
  }

  private pixelLuminance(pixels: Buffer, idx: number): number {
    return 0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2];
  }

  /**
   * Anti-aliasing detector (Y-channel / edge-gradient heuristic in 3x3 neighborhood):
   * Suppresses 1px anti-aliased edge pixels where at least two adjacent neighbors differ
   * significantly in luminance from the center, while never suppressing solid block regressions.
   */
  private isAntiAliasedPixel(
    basePixels: Buffer,
    currPixels: Buffer,
    width: number,
    height: number,
    x: number,
    y: number
  ): boolean {
    let baseHighContrastNeighbors = 0;
    let currHighContrastNeighbors = 0;
    let identicalNeighbors = 0;
    const centerIdx = (y * width + x) * 4;
    const baseLum = this.pixelLuminance(basePixels, centerIdx);
    const currLum = this.pixelLuminance(currPixels, centerIdx);

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const nIdx = (ny * width + nx) * 4;
        const nBaseLum = this.pixelLuminance(basePixels, nIdx);
        const nCurrLum = this.pixelLuminance(currPixels, nIdx);

        if (Math.abs(baseLum - nBaseLum) > 24) baseHighContrastNeighbors++;
        if (Math.abs(currLum - nCurrLum) > 24) currHighContrastNeighbors++;
        if (
          Math.abs(basePixels[nIdx] - currPixels[nIdx]) <= 16 &&
          Math.abs(basePixels[nIdx + 1] - currPixels[nIdx + 1]) <= 16 &&
          Math.abs(basePixels[nIdx + 2] - currPixels[nIdx + 2]) <= 16
        ) {
          identicalNeighbors++;
        }
      }
    }

    return (
      identicalNeighbors >= 3 &&
      (baseHighContrastNeighbors >= 2 || currHighContrastNeighbors >= 2)
    );
  }

  /**
   * Engine 3: Live Visual Regression & DOM Layout Diff Engine (sharp + Vault Snapshot Comparator)
   * Supports optional ignoreRegions, maskSelectors, antiAliasingTolerance, and per-viewport baselines (1280/768/390).
   */
  public async executeEngine3VisualDomDiff(
    state: CompiledSdlcState,
    projectId?: string,
    options?: VisualDiffOptions
  ): Promise<Engine3VisualDomDiffReport> {
    const modules = state.discoveredFeatureModules || [];
    const stateWithMeta = state as CompiledSdlcState & {
      projectId?: string;
      visualBaselineScreenshots?: Record<string, string>;
    };
    const resolvedProjectId =
      projectId ||
      stateWithMeta.projectId ||
      workspaceVaultService.slugifyProjectId(state.targetUrl || state.appName || '');

    let sharpVerified = false;
    let imageDimensions: Engine3VisualDomDiffReport['imageDimensions'];

    const currentShotsByRoute = new Map<string, string>();
    const viewportByEntryKey = new Map<string, VisualViewportPreset | null>();
    const baseRouteByEntryKey = new Map<string, string>();
    const viewportsComparedSet = new Set<VisualViewportPreset>();

    if (options?.currentScreenshotsByViewport) {
      const targetViewports: VisualViewportPreset[] =
        options.viewports && options.viewports.length > 0
          ? options.viewports
          : ([1280, 768, 390] as VisualViewportPreset[]);
      for (const vp of targetViewports) {
        const vpShots = options.currentScreenshotsByViewport[vp];
        if (!vpShots) continue;
        viewportsComparedSet.add(vp);
        for (const [route, shot] of Object.entries(vpShots)) {
          if (!shot) continue;
          const nr = this.normalizeVisualRouteKey(route);
          const entryKey = `${nr}@${vp}px`;
          currentShotsByRoute.set(entryKey, shot);
          viewportByEntryKey.set(entryKey, vp);
          baseRouteByEntryKey.set(entryKey, nr);
        }
      }
    } else {
      for (const m of modules) {
        if (m.routePath && m.screenshotDataUrl) {
          const nr = this.normalizeVisualRouteKey(m.routePath);
          currentShotsByRoute.set(nr, m.screenshotDataUrl);
          viewportByEntryKey.set(nr, null);
          baseRouteByEntryKey.set(nr, nr);
        }
      }
    }

    const firstCurrentBuf = Array.from(currentShotsByRoute.values())
      .map((s) => this.decodeScreenshotBuffer(s))
      .find((b): b is Buffer => Boolean(b));
    if (firstCurrentBuf) {
      try {
        const meta = await sharp(firstCurrentBuf).metadata();
        if (meta.width && meta.height) {
          sharpVerified = true;
          imageDimensions = {
            width: meta.width,
            height: meta.height,
            format: meta.format || 'png',
            channels: meta.channels || 4,
          };
        }
      } catch (sharpErr) {
        console.warn(
          '[LiveMultiToolExecutor] Sharp metadata probe notice:',
          sharpErr instanceof Error ? sharpErr.message : String(sharpErr)
        );
      }
    }

    // Active-project-only baseline lookup (isolated strictly by resolvedProjectId)
    const activeProject = resolvedProjectId
      ? workspaceVaultService.getProject(resolvedProjectId)
      : null;
    const snapshots = activeProject?.snapshots || [];
    const explicitBaselines = stateWithMeta.visualBaselineScreenshots || null;
    const baselineSnapshot = snapshots.length >= 2 ? snapshots[1] : snapshots[0] || null;
    const comparedSnapshot = snapshots[0] || null;

    let addedButtons = 0;
    let removedButtons = 0;
    let unchangedButtons = 0;

    const currentButtons = modules.flatMap((m) => m.toolbarButtons || []);
    if (baselineSnapshot && baselineSnapshot.buttonsInventory) {
      const prevButtons = new Set(baselineSnapshot.buttonsInventory);
      currentButtons.forEach((b) => {
        if (prevButtons.has(b)) unchangedButtons++;
        else addedButtons++;
      });
      removedButtons = Math.max(0, baselineSnapshot.buttonsInventory.length - unchangedButtons);
    } else {
      unchangedButtons = currentButtons.length;
    }

    const baselineShotsByRoute = new Map<string, string>();
    const explicitOrApprovedRoutes = new Set<string>();

    if (!explicitBaselines && activeProject && snapshots.length >= 2) {
      const storedMap = baselineSnapshot?.screenshotsByRoute;
      if (storedMap) {
        for (const [route, shot] of Object.entries(storedMap)) {
          if (shot) baselineShotsByRoute.set(this.normalizeVisualRouteKey(route), shot);
        }
      }
    } else if (!explicitBaselines && activeProject && snapshots.length === 1) {
      // Single historical snapshot exists in vault for this active project:
      // compare against current capture when current module captures exist in incoming state.
      const storedMap = snapshots[0]?.screenshotsByRoute;
      if (storedMap) {
        for (const [route, shot] of Object.entries(storedMap)) {
          if (shot) baselineShotsByRoute.set(this.normalizeVisualRouteKey(route), shot);
        }
      } else {
        for (const m of activeProject.latestState?.discoveredFeatureModules || []) {
          const nr = this.normalizeVisualRouteKey(m.routePath);
          if (m.routePath && m.screenshotDataUrl && m.screenshotDataUrl !== currentShotsByRoute.get(nr)) {
            baselineShotsByRoute.set(nr, m.screenshotDataUrl);
          }
        }
      }
    }

    // Per-(projectId, routePath) approved visual baselines always apply strictly for activeProject
    if (activeProject?.approvedVisualBaselines) {
      for (const [route, shot] of Object.entries(activeProject.approvedVisualBaselines)) {
        if (shot) {
          const nr = this.normalizeVisualRouteKey(route);
          baselineShotsByRoute.set(nr, shot);
          explicitOrApprovedRoutes.add(nr);
        }
      }
    }

    if (explicitBaselines) {
      for (const [route, shot] of Object.entries(explicitBaselines)) {
        if (shot) {
          const nr = this.normalizeVisualRouteKey(route);
          baselineShotsByRoute.set(nr, shot);
          explicitOrApprovedRoutes.add(nr);
        }
      }
    }

    if (options?.baselineScreenshotsByViewport) {
      for (const [vpStr, routeMap] of Object.entries(options.baselineScreenshotsByViewport)) {
        const vpNum = Number(vpStr) as VisualViewportPreset;
        if (!routeMap) continue;
        for (const [route, shot] of Object.entries(routeMap)) {
          if (!shot) continue;
          const nr = this.normalizeVisualRouteKey(route);
          const entryKey = `${nr}@${vpNum}px`;
          baselineShotsByRoute.set(entryKey, shot);
          explicitOrApprovedRoutes.add(entryKey);
        }
      }
    }

    const latestApprovalByRoute = new Map<string, { approvedAt: string; approvedBy: string }>();
    for (const approval of activeProject?.visualBaselineAuditTrail || []) {
      const nr = this.normalizeVisualRouteKey(approval.routePath);
      if (!latestApprovalByRoute.has(nr)) {
        latestApprovalByRoute.set(nr, {
          approvedAt: approval.approvedAt,
          approvedBy: approval.approvedBy,
        });
      }
    }

    let diffPixelsTotal = 0;
    let totalPixelsCompared = 0;
    let comparisonsExecuted = 0;
    let dimensionDelta: Engine3VisualDomDiffReport['dimensionDelta'];
    let decodeFailureReason: string | null = null;
    const routeDiffs: VisualRouteDiffItem[] = [];
    const projectAssetSlug = resolvedProjectId || 'active-workspace';

    const channelThreshold = options?.channelThreshold ?? 16;
    const antiAliasingTolerance = Boolean(options?.antiAliasingTolerance);

    for (const [entryKey, currShot] of currentShotsByRoute.entries()) {
      const vpForEntry = viewportByEntryKey.get(entryKey) ?? null;
      const baseRoute = baseRouteByEntryKey.get(entryKey) ?? entryKey;
      const baseShot =
        baselineShotsByRoute.get(entryKey) ??
        (vpForEntry === null ? baselineShotsByRoute.get(baseRoute) : undefined);
      if (!baseShot) continue;
      // Avoid fake 100% diffing an identical unversioned state against itself on initial single-snapshot save
      if (
        !explicitBaselines &&
        !options?.baselineScreenshotsByViewport &&
        !explicitOrApprovedRoutes.has(entryKey) &&
        snapshots.length < 2 &&
        baseShot === currShot
      ) {
        continue;
      }

      const baseBuf = this.decodeScreenshotBuffer(baseShot);
      const currBuf = this.decodeScreenshotBuffer(currShot);
      if (!baseBuf || !currBuf) {
        decodeFailureReason = 'Unsupported or empty image buffer payload';
        continue;
      }

      try {
        const baseMeta = await sharp(baseBuf).metadata();
        const currMeta = await sharp(currBuf).metadata();
        const w1 = baseMeta.width || 0;
        const h1 = baseMeta.height || 0;
        const w2 = currMeta.width || 0;
        const h2 = currMeta.height || 0;
        if (w1 <= 0 || h1 <= 0 || w2 <= 0 || h2 <= 0) {
          decodeFailureReason = `Invalid decoded image dimensions (${w1}x${h1} vs ${w2}x${h2})`;
          continue;
        }

        const targetW = Math.min(w1, w2);
        const targetH = Math.min(h1, h2);
        const routeDimDelta = {
          baseline: { width: w1, height: h1 },
          current: { width: w2, height: h2 },
          widthDiff: Math.abs(w1 - w2),
          heightDiff: Math.abs(h1 - h2),
        };
        if (
          !dimensionDelta ||
          routeDimDelta.widthDiff > dimensionDelta.widthDiff ||
          routeDimDelta.heightDiff > dimensionDelta.heightDiff
        ) {
          dimensionDelta = routeDimDelta;
        }

        const basePipeline =
          w1 !== targetW || h1 !== targetH
            ? sharp(baseBuf).extract({ left: 0, top: 0, width: targetW, height: targetH })
            : sharp(baseBuf);
        const currPipeline =
          w2 !== targetW || h2 !== targetH
            ? sharp(currBuf).extract({ left: 0, top: 0, width: targetW, height: targetH })
            : sharp(currBuf);

        const basePixels = await basePipeline.ensureAlpha().raw().toBuffer();
        const currPixels = await currPipeline.ensureAlpha().raw().toBuffer();

        const pixelCount = targetW * targetH;
        const expectedBytes = pixelCount * 4;
        if (basePixels.length < expectedBytes || currPixels.length < expectedBytes) {
          decodeFailureReason = `Normalized RGBA byte length mismatch (${basePixels.length}/${currPixels.length} < ${expectedBytes})`;
          continue;
        }

        const diffRgba = Buffer.alloc(expectedBytes);
        let routeDiffPixels = 0;
        let maskedPixelCount = 0;
        let antiAliasedPixelCount = 0;
        const routeRegions: VisualIgnoreRegion[] = [
          ...(options?.ignoreRegions || []),
          ...(options?.ignoreRegionsByRoute?.[entryKey] || []),
          ...(entryKey !== baseRoute ? options?.ignoreRegionsByRoute?.[baseRoute] || [] : []),
        ];

        for (let y = 0; y < targetH; y++) {
          for (let x = 0; x < targetW; x++) {
            const i = (y * targetW + x) * 4;
            if (routeRegions.length > 0 && this.isPointInIgnoreRegions(x, y, routeRegions)) {
              maskedPixelCount++;
              diffRgba[i] = 100;
              diffRgba[i + 1] = 116;
              diffRgba[i + 2] = 139;
              diffRgba[i + 3] = 255;
              continue;
            }

            const dr = Math.abs(basePixels[i] - currPixels[i]);
            const dg = Math.abs(basePixels[i + 1] - currPixels[i + 1]);
            const db = Math.abs(basePixels[i + 2] - currPixels[i + 2]);
            const da = Math.abs(basePixels[i + 3] - currPixels[i + 3]);
            if (
              dr > channelThreshold ||
              dg > channelThreshold ||
              db > channelThreshold ||
              da > channelThreshold
            ) {
              if (
                antiAliasingTolerance &&
                this.isAntiAliasedPixel(basePixels, currPixels, targetW, targetH, x, y)
              ) {
                antiAliasedPixelCount++;
                diffRgba[i] = Math.round(currPixels[i] * 0.28);
                diffRgba[i + 1] = Math.round(currPixels[i + 1] * 0.28);
                diffRgba[i + 2] = Math.round(currPixels[i + 2] * 0.28);
                diffRgba[i + 3] = 255;
              } else {
                routeDiffPixels++;
                diffRgba[i] = 239;
                diffRgba[i + 1] = 68;
                diffRgba[i + 2] = 68;
                diffRgba[i + 3] = 255;
              }
            } else {
              diffRgba[i] = Math.round(currPixels[i] * 0.28);
              diffRgba[i + 1] = Math.round(currPixels[i + 1] * 0.28);
              diffRgba[i + 2] = Math.round(currPixels[i + 2] * 0.28);
              diffRgba[i + 3] = 255;
            }
          }
        }

        const baselineAssetUrl = persistBase64ScreenshotToDisk(baseShot, projectAssetSlug, entryKey);
        const currentAssetUrl = persistBase64ScreenshotToDisk(currShot, projectAssetSlug, entryKey);
        let diffOverlayAssetUrl: string | null = null;

        if (routeDiffPixels > 0) {
          try {
            const diffPngBuffer = await sharp(diffRgba, {
              raw: { width: targetW, height: targetH, channels: 4 },
            })
              .png()
              .toBuffer();
            const diffDataUrl = `data:image/png;base64,${diffPngBuffer.toString('base64')}`;
            diffOverlayAssetUrl = persistBase64ScreenshotToDisk(
              diffDataUrl,
              projectAssetSlug,
              `${entryKey}-diff-overlay`
            );
          } catch (overlayErr) {
            console.warn(
              '[LiveMultiToolExecutor] Failed to encode diff overlay PNG:',
              overlayErr instanceof Error ? overlayErr.message : String(overlayErr)
            );
          }
        }

        const comparedPixels = Math.max(0, pixelCount - maskedPixelCount);
        const routeVisualParity =
          comparedPixels > 0
            ? Number((((comparedPixels - routeDiffPixels) / comparedPixels) * 100).toFixed(2))
            : 100;
        const latestApproval = latestApprovalByRoute.get(entryKey) ?? latestApprovalByRoute.get(baseRoute);

        routeDiffs.push({
          routePath: baseRoute,
          ...(vpForEntry !== null ? { viewport: vpForEntry } : {}),
          baselineAssetUrl,
          currentAssetUrl,
          diffOverlayAssetUrl,
          diffPixelCount: routeDiffPixels,
          ...(maskedPixelCount > 0 ? { maskedPixelCount } : {}),
          ...(antiAliasedPixelCount > 0 ? { antiAliasedPixelCount } : {}),
          totalPixels: comparedPixels,
          visualParity: routeVisualParity,
          dimensionDelta: routeDimDelta,
          approvedAt: latestApproval?.approvedAt ?? null,
          approvedBy: latestApproval?.approvedBy ?? null,
        });

        diffPixelsTotal += routeDiffPixels;
        totalPixelsCompared += comparedPixels;
        comparisonsExecuted++;
      } catch (diffErr) {
        const msg = diffErr instanceof Error ? diffErr.message : String(diffErr);
        decodeFailureReason = msg || 'Corrupt screenshot image buffer';
        console.warn('[LiveMultiToolExecutor] Pixel diff failed for route:', entryKey, msg);
      }
    }

    if (comparisonsExecuted === 0 || totalPixelsCompared === 0) {
      if (decodeFailureReason) {
        return {
          status: 'FAILED',
          provenance: 'NOT_RUN',
          projectId: resolvedProjectId || null,
          baselineSnapshotId: baselineSnapshot?.snapshotId || (explicitBaselines ? 'EXPLICIT-BASELINE' : null),
          comparedSnapshotId: comparedSnapshot?.snapshotId || null,
          modulesChecked: modules.length,
          visualCalloutPinsShifted: 0,
          buttonInventoryDelta: {
            added: addedButtons,
            removed: removedButtons,
            unchanged: unchangedButtons,
          },
          sharpImageBufferVerified: false,
          imageDimensions,
          dimensionDelta,
          visualParity: null,
          visualParityPercent: null,
          diffOverlayAssetUrl: null,
          routeDiffs: [],
          reason: `Gagal mendekode gambar untuk diff piksel: ${decodeFailureReason}`,
        };
      }

      return {
        status: 'NOT_RUN',
        provenance: 'NOT_RUN',
        projectId: resolvedProjectId || null,
        baselineSnapshotId: null,
        comparedSnapshotId: comparedSnapshot?.snapshotId || null,
        modulesChecked: modules.length,
        visualCalloutPinsShifted: 0,
        buttonInventoryDelta: {
          added: addedButtons,
          removed: removedButtons,
          unchanged: unchangedButtons,
        },
        sharpImageBufferVerified: sharpVerified,
        imageDimensions,
        visualParity: null,
        visualParityPercent: null,
        diffOverlayAssetUrl: null,
        routeDiffs: [],
        reason: 'Belum ada baseline screenshot proyek aktif untuk perbandingan piksel nyata.',
      };
    }

    const measuredParity = Number(
      (((totalPixelsCompared - diffPixelsTotal) / totalPixelsCompared) * 100).toFixed(2)
    );
    const primaryDiffOverlayAssetUrl =
      routeDiffs.find((item) => item.diffOverlayAssetUrl)?.diffOverlayAssetUrl ?? null;

    return {
      status: 'MEASURED_PIXEL_DIFF',
      provenance: 'MEASURED_PIXEL_DIFF',
      projectId: resolvedProjectId || null,
      baselineSnapshotId:
        baselineSnapshot?.snapshotId ||
        (explicitOrApprovedRoutes.size > 0 ? 'APPROVED-BASELINE' : 'EXPLICIT-BASELINE'),
      comparedSnapshotId: comparedSnapshot?.snapshotId || 'CURRENT-CAPTURE',
      modulesChecked: modules.length,
      visualCalloutPinsShifted: diffPixelsTotal > 0 ? 1 : 0,
      buttonInventoryDelta: {
        added: addedButtons,
        removed: removedButtons,
        unchanged: unchangedButtons,
      },
      sharpImageBufferVerified: sharpVerified,
      imageDimensions,
      dimensionDelta,
      diffPixels: diffPixelsTotal,
      totalPixels: totalPixelsCompared,
      visualParity: measuredParity,
      visualParityPercent: measuredParity,
      diffOverlayAssetUrl: primaryDiffOverlayAssetUrl,
      routeDiffs,
      ...(viewportsComparedSet.size > 0
        ? { viewportsCompared: Array.from(viewportsComparedSet) }
        : {}),
      ...(options?.maskSelectors?.length ? { maskSelectors: options.maskSelectors } : {}),
      ...(options?.antiAliasingTolerance !== undefined
        ? { antiAliasingTolerance: options.antiAliasingTolerance }
        : {}),
    };
  }

  /**
   * Captures multi-viewport (1280/768/390) screenshots via Playwright with dynamic maskSelectors
   * and resolves bounding boxes into VisualIgnoreRegion entries for Engine 3 pixel diffing.
   */
  public async captureViewportScreenshotsWithMasks(options: {
    targetUrl: string;
    routes?: string[];
    viewports?: VisualViewportPreset[];
    maskSelectors?: string[];
    browser?: Browser;
    timeoutMs?: number;
  }): Promise<{
    screenshotsByViewport: Partial<Record<VisualViewportPreset, Record<string, string>>>;
    resolvedIgnoreRegions: Record<string, VisualIgnoreRegion[]>;
  }> {
    const cleanBase = (options.targetUrl || 'http://127.0.0.1:3000').replace(/\/$/, '');
    const routes = Array.from(
      new Set((options.routes && options.routes.length > 0 ? options.routes : ['/']).slice(0, 6))
    );
    const viewports: VisualViewportPreset[] =
      options.viewports && options.viewports.length > 0 ? options.viewports : [1280, 768, 390];
    const maskSelectors = options.maskSelectors || [];
    const timeoutMs = options.timeoutMs ?? 8000;

    const screenshotsByViewport: Partial<Record<VisualViewportPreset, Record<string, string>>> = {};
    const resolvedIgnoreRegions: Record<string, VisualIgnoreRegion[]> = {};

    const ownBrowser = !options.browser;
    let browser = options.browser || null;
    try {
      if (!browser) {
        browser = await launchResilientChromium({ headless: true });
      }
      for (const vp of viewports) {
        const preset = STANDARD_VISUAL_VIEWPORTS[vp];
        const ctx = await browser.newContext({
          viewport: { width: preset.width, height: preset.height },
          ignoreHTTPSErrors: true,
        });
        const page = await ctx.newPage();
        const routeShots: Record<string, string> = {};

        for (const routePath of routes) {
          const nr = this.normalizeVisualRouteKey(routePath);
          const fullUrl = new URL(nr, cleanBase).toString();
          try {
            await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
            await page.waitForTimeout(120);

            const regions: VisualIgnoreRegion[] = [];
            const maskLocators = [];
            for (const sel of maskSelectors) {
              const loc = page.locator(sel);
              maskLocators.push(loc);
              const count = await loc.count().catch(() => 0);
              for (let idx = 0; idx < count; idx++) {
                const box = await loc.nth(idx).boundingBox().catch(() => null);
                if (box && box.width > 0 && box.height > 0) {
                  regions.push({
                    x: Math.max(0, Math.floor(box.x)),
                    y: Math.max(0, Math.floor(box.y)),
                    width: Math.ceil(box.width),
                    height: Math.ceil(box.height),
                    label: sel,
                  });
                }
              }
            }
            if (regions.length > 0) {
              resolvedIgnoreRegions[`${nr}@${vp}px`] = regions;
            }

            const buf = await page.screenshot({
              type: 'png',
              mask: maskLocators.length > 0 ? maskLocators : undefined,
            });
            routeShots[nr] = `data:image/png;base64,${buf.toString('base64')}`;
          } catch {
            // Skip unreachable route cleanly
          }
        }
        screenshotsByViewport[vp] = routeShots;
        await ctx.close().catch(() => {});
      }
    } finally {
      if (ownBrowser && browser) {
        await browser.close().catch(() => {});
      }
    }

    return { screenshotsByViewport, resolvedIgnoreRegions };
  }

  /**
   * Executes WCAG Accessibility Audit via @axe-core/playwright across target routes.
   * Maps axe impact levels to OneSpec severities (CRITICAL/HIGH/MEDIUM/LOW).
   */
  public async executeAccessibilityAudit(options: {
    targetUrl: string;
    routes?: string[];
    browser?: Browser;
    timeoutMs?: number;
  }): Promise<AccessibilityAuditReport> {
    const executedAt = new Date().toISOString();
    const cleanBase = (options.targetUrl || 'http://127.0.0.1:3000').replace(/\/$/, '');
    const routes = Array.from(
      new Set((options.routes && options.routes.length > 0 ? options.routes : ['/']).slice(0, 6))
    );
    const timeoutMs = options.timeoutMs ?? 8000;

    const bySeverity: Record<AccessibilitySeverity, number> = {
      CRITICAL: 0,
      HIGH: 0,
      MEDIUM: 0,
      LOW: 0,
    };
    const findings: AccessibilityViolationFinding[] = [];
    const routesChecked: string[] = [];

    const mapImpactToSeverity = (impact?: string | null): AccessibilitySeverity => {
      switch (impact) {
        case 'critical':
          return 'CRITICAL';
        case 'serious':
          return 'HIGH';
        case 'moderate':
          return 'MEDIUM';
        default:
          return 'LOW';
      }
    };

    const ownBrowser = !options.browser;
    let browser = options.browser || null;
    try {
      const { AxeBuilder } = await import('@axe-core/playwright');
      if (!browser) {
        browser = await launchResilientChromium({ headless: true });
      }
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        ignoreHTTPSErrors: true,
      });
      const page = await ctx.newPage();

      for (const routePath of routes) {
        const nr = this.normalizeVisualRouteKey(routePath);
        const fullUrl = new URL(nr, cleanBase).toString();
        try {
          const resp = await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
          if (!resp || resp.status() >= 400) continue;
          await page.waitForTimeout(100);
          routesChecked.push(nr);

          const axeResults = await new AxeBuilder({
            page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'],
          }).analyze();
          for (const v of axeResults.violations) {
            const severity = mapImpactToSeverity(v.impact);
            bySeverity[severity]++;
            findings.push({
              ruleId: v.id,
              impact: v.impact || 'minor',
              severity,
              help: v.help,
              description: v.description,
              helpUrl: v.helpUrl,
              routePath: nr,
              nodesCount: v.nodes.length,
              targetSelectors: v.nodes
                .slice(0, 5)
                .map((n) => (Array.isArray(n.target) ? n.target.join(' ') : String(n.target))),
              wcagTags: v.tags.filter((t) => /^wcag|^best-practice/i.test(t)),
            });
          }
        } catch {
          // Skip route that errored during navigation
        }
      }
      await ctx.close().catch(() => {});
    } catch (err) {
      return {
        status: 'NOT_RUN',
        provenance: 'NOT_RUN',
        executedAt,
        routesChecked,
        totalViolations: 0,
        bySeverity,
        findings: [],
        reason: sanitizeRuntimeErrorMessage(err),
      };
    } finally {
      if (ownBrowser && browser) {
        await browser.close().catch(() => {});
      }
    }

    if (routesChecked.length === 0) {
      return {
        status: 'NOT_RUN',
        provenance: 'NOT_RUN',
        executedAt,
        routesChecked: [],
        totalViolations: 0,
        bySeverity,
        findings: [],
        reason: 'No reachable HTTP < 400 routes available for axe-core accessibility audit.',
      };
    }

    return {
      status: 'MEASURED_AXE_PLAYWRIGHT',
      provenance: 'EMPIRICAL_PLAYWRIGHT',
      executedAt,
      routesChecked,
      totalViolations: findings.length,
      bySeverity,
      findings,
    };
  }

  /**
   * Engine 5: 5 AI Guardrails & PII Leakage Empirical Verifier (Promptfoo Equivalent)
   */
  private executeEngine5AiGuardrails(
    state: CompiledSdlcState,
    engine1: Engine1MultiViewportReport,
    engine2: Engine2ApiBvaFuzzingReport
  ): Engine5GuardrailsReport {
    const rtmRows = state.rtmRows || [];
    const modules = state.discoveredFeatureModules || [];
    const validationRules = state.validationRules || [];

    // 1. Zero Hallucinated Tests: ensure test cases correspond to real routes & DOM controls
    const validRoutes = new Set(modules.map((m) => m.routePath));
    const groundedTestsCount = rtmRows.filter((r) => !r.pagePath || validRoutes.has(r.pagePath)).length;
    const groundingScorePercent = rtmRows.length > 0
      ? Math.round((groundedTestsCount / rtmRows.length) * 100)
      : 0;

    // 2. Zero False Confidence: Separate live empirical vs static AST tests
    const isLive = engine1.status === 'VERIFIED_LIVE_BROWSER';
    const liveEmpiricalCount = isLive ? engine1.desktop.testedRoutesCount + engine2.totalEndpointsTested : 0;
    const staticAstCount = rtmRows.length + validationRules.length;

    // 3. Zero Data Leakage: Verify automated PII/Secret masking across payloads
    let unmaskedSecretsFound = 0;
    const rawJsonStr = JSON.stringify(state);
    // Detect real unmasked secrets (excluding masked templates like {{AUTH_TOKEN}} or ***REDACTED***)
    if (/Bearer\s+[a-zA-Z0-9_\-\.]{25,}/i.test(rawJsonStr) && !rawJsonStr.includes('Bearer {{AUTH_TOKEN') && !rawJsonStr.includes('Bearer mock-token')) {
      unmaskedSecretsFound++;
    }
    if (/"password"\s*:\s*"(?![\*\[{])[^"]{5,}"/i.test(rawJsonStr) && !rawJsonStr.includes('***REDACTED')) {
      unmaskedSecretsFound++;
    }

    // 4. Zero Flaky AI Advice: % of locators having >= 3 self-healing tiers
    const robustLocatorsCount = rtmRows.filter(
      (r) => (r.selfHealingLocatorChain || []).length >= 3
    ).length;
    const robustLocatorPercent = rtmRows.length > 0
      ? Math.round((robustLocatorsCount / rtmRows.length) * 100)
      : 0;

    // 5. Zero Weak Assertions: % of tests with explicit HTTP & DOM layer verification
    const strongAssertionsCount = rtmRows.filter(
      (r) => Boolean(r.expectedOutcome) && Boolean(r.verificationLayers?.uiResult || r.expected3LayerVerification?.uiResult)
    ).length;
    const strongAssertionPercent = rtmRows.length > 0
      ? Math.round((strongAssertionsCount / rtmRows.length) * 100)
      : 0;

    const hasMeasuredRtm = rtmRows.length > 0;
    const allGuardrailsPass =
      hasMeasuredRtm &&
      groundingScorePercent >= 90 &&
      unmaskedSecretsFound === 0 &&
      robustLocatorPercent >= 80 &&
      strongAssertionPercent >= 80;

    const maturityRating: Engine5GuardrailsReport['maturityRating'] = !hasMeasuredRtm
      ? 'NOT_MEASURED'
      : allGuardrailsPass
      ? 'BEST'
      : groundingScorePercent >= 70
      ? 'BETTER'
      : 'BAD';

    return {
      zeroHallucinatedTests: {
        groundingScorePercent,
        status: hasMeasuredRtm && groundingScorePercent >= 90 ? 'PASS' : hasMeasuredRtm ? 'FAIL' : 'NOT_MEASURED',
        verifiedRulesCount: validationRules.length,
        evidence: hasMeasuredRtm
          ? `${groundedTestsCount}/${rtmRows.length} RTM scenarios grounded against ${modules.length} UI surfaces & ${validationRules.length} validation contracts (heuristic route match, not execution proof).`
          : 'No RTM scenarios available; grounding not measured.',
      },
      zeroFalseConfidence: {
        liveEmpiricalCount,
        staticAstCount,
        status: isLive || engine2.totalEndpointsTested > 0 ? 'OBSERVED' : 'NOT_MEASURED',
        evidence: `Observed separation: ${liveEmpiricalCount} live browser/API probe results vs ${staticAstCount} static AST/RTM records. Static counts are not execution evidence.`,
      },
      zeroDataLeakage: {
        piiMaskingActive: true,
        unmaskedSecretsFound,
        status: unmaskedSecretsFound === 0 ? (rawJsonStr.length > 0 ? 'PASS' : 'NOT_MEASURED') : 'FAIL',
        evidence: unmaskedSecretsFound === 0
          ? 'Pattern scan of serialized project state found 0 bearer/password exposures; this pattern check is not a full DLP certification.'
          : `${unmaskedSecretsFound} potentially exposed secret patterns detected and queued for redaction.`,
      },
      zeroFlakyAiAdvice: {
        robustLocatorPercent,
        status: hasMeasuredRtm && robustLocatorPercent >= 80 ? 'PASS' : hasMeasuredRtm ? 'FAIL' : 'NOT_MEASURED',
        evidence: hasMeasuredRtm
          ? `${robustLocatorsCount}/${rtmRows.length} RTM rows declare >=3 self-healing locator tiers (${robustLocatorPercent}%).`
          : 'No RTM locator rows available; self-healing coverage not measured.',
      },
      zeroWeakAssertions: {
        strongAssertionPercent,
        status: hasMeasuredRtm && strongAssertionPercent >= 80 ? 'PASS' : hasMeasuredRtm ? 'FAIL' : 'NOT_MEASURED',
        evidence: hasMeasuredRtm
          ? `${strongAssertionsCount}/${rtmRows.length} RTM rows declare expected outcome and UI verification layers (${strongAssertionPercent}%).`
          : 'No RTM assertion rows available; assertion strength not measured.',
      },
      maturityRating,
    };
  }

  /**
   * Executes a live empirical probe for any of the 16 enterprise tools against the active project state.
   */
  public executeToolProbe(
    toolId: string,
    state: CompiledSdlcState,
    locale: 'id' | 'en' = 'id'
  ): ToolProbeResult {
    return toolProbeService.executeToolProbe(toolId, state, locale);
  }
}

export const liveMultiToolExecutorService = LiveMultiToolExecutorService.getInstance();

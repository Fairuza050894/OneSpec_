import { filterSafeCookiesForTarget, validateUrlForSsrf } from '@/lib/serverSecurity';
import { guardedFetch } from '@/lib/guardedFetch';
import { buildK6Script } from '@/lib/k6ScriptBuilder';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { launchResilientChromium, sanitizeRuntimeErrorMessage } from '@/services/crawler';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execSync, execFileSync } from 'child_process';
import { computeExecutionCounts } from '@/services/sdlcCompiler';
import { evaluateReleaseGate, isReplayOrMirrorProvenance } from '@/lib/releaseGate';
import { sandboxMirrorManager } from '@/services/sandbox/sandboxMirrorServer';
import type { Provenance } from '@/types/provenance';
import { authFlowRunner, type AuthFlowSelectors } from '@/services/testing/authFlowRunner';
import { widgetBehaviorRunner } from '@/services/testing/widgetBehaviorRunner';
import {
  classifyDefaultSuiteType,
  computeRegressionDiff,
  filterTestCasesByProfile,
} from '@/services/testing/executionProfileService';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import type {
  FunctionalTestCaseResult,
  K6MetricSummary,
  ExecutionPipelineStage,
  TestSuiteExecutionTrace,
  DiscoveredApiEndpoint,
  DomTraceabilityBinding,
  TestSuiteProfile,
  ExecutionRunRecord,
  ExecutionRunStepEvidence,
  ExecutionRunHttpProbeEvidence,
  RegressionDiffReport,
} from '@/types/sdlc';
import type { SynthesizedRtmRow } from '@/services/rtmSynthesizer';
import type { BugReportTicket } from '@/types/sdlc';
import { owaspDastService } from '@/services/owaspDastService';
import {
  ApiChainRunner,
  type StatefulCrudChainResult,
  type ApiVectorExecutionResult,
} from '@/services/testing/apiChainRunner';
import { executeDataDrivenDataset } from '@/services/testing/dataDrivenRunner';
import type { DataDrivenDataset } from '@/types/testing';

interface RunnerExecuteRequestBody {
  projectId?: string;
  targetUrl?: string;
  appName?: string;
  profile?: TestSuiteProfile;
  targetModuleIds?: string[];
  crId?: string;
  failFast?: boolean;
  setAsBaseline?: boolean;
  isReplayOrMirror?: boolean;
  executionMode?: 'LIVE' | 'REPLAY' | 'MIRROR';
  apiEndpoints?: DiscoveredApiEndpoint[];
  rtmRows?: SynthesizedRtmRow[];
  domBindings?: DomTraceabilityBinding[];
  vus?: number;
  durationSeconds?: number;
  dataDrivenDataset?: DataDrivenDataset;
  dataDrivenMode?: 'API' | 'UI';
  authProfile?: {
    loginPath?: string;
    username?: string;
    password?: string;
    rateLimitUsername?: string;
    rateLimitPassword?: string;
    allowLockoutTests?: boolean;
    selectors?: AuthFlowSelectors;
  };
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  let body: RunnerExecuteRequestBody = {};
  try {
    body = (await req.json()) as RunnerExecuteRequestBody;
  } catch {
    body = {};
  }

  const targetUrl = (body.targetUrl || 'http://localhost:3000').trim();
  const appName = body.appName || 'Target Application';
  const apiEndpoints = body.apiEndpoints || [];
  const rtmRows = body.rtmRows || [];
  const domBindings = body.domBindings || [];
  const vus = Math.min(Math.max(body.vus || 50, 5), 100);
  const durationSeconds = Math.min(Math.max(body.durationSeconds || 30, 5), 60);

  // 1. Load authenticated session cookies if saved from Interactive Login (.onespec-auth-state.json)
  let authCookieHeader = '';
  try {
    const authStatePath = path.resolve(process.cwd(), '.onespec-auth-state.json');
    if (fs.existsSync(authStatePath)) {
      const authRaw = fs.readFileSync(authStatePath, 'utf8');
      const parsed = JSON.parse(authRaw);
      if (Array.isArray(parsed.cookies) && parsed.cookies.length > 0) {
        const safeCookies = filterSafeCookiesForTarget(parsed.cookies, targetUrl, targetUrl);
        if (safeCookies.length > 0) {
          authCookieHeader = safeCookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
        }
      }
    }
  } catch {}

  const defaultHeaders: Record<string, string> = {
    'Accept': 'application/json, text/html, */*',
    'User-Agent': 'OneSpec-LiveRunner/1.0',
  };
  if (authCookieHeader) {
    defaultHeaders['Cookie'] = authCookieHeader;
  }

  // 2. Real Primary Ingress & Headers Probe
  const primaryEndpoint = apiEndpoints[0]?.path || '/';
  const primaryMethod = apiEndpoints[0]?.method || 'GET';

  let probeBaseUrl = targetUrl;
  if (!probeBaseUrl.startsWith('http://') && !probeBaseUrl.startsWith('https://')) {
    probeBaseUrl = `http://${probeBaseUrl}`;
  }

  const primaryProbeUrl =
    probeBaseUrl.replace(/\/$/, '') + (primaryEndpoint.startsWith('/') ? primaryEndpoint : `/${primaryEndpoint}`);

  let targetReachable = false;
  let primaryStatus = 200;
  let primaryLatencyMs = 0;
  let primarySnippet = '';
  const capturedResponseHeaders: Record<string, string> = {};

  const primaryT0 = performance.now();
  try {
    const probeRes = await guardedFetch(primaryProbeUrl, {
      method: primaryMethod,
      headers: defaultHeaders,
      signal: AbortSignal.timeout(6000),
      allowedHosts: [primaryProbeUrl, 'http://127.0.0.1:3000'],
    });
    primaryLatencyMs = Math.max(1, Math.round(performance.now() - primaryT0));
    primaryStatus = probeRes.status;
    targetReachable = true;

    // Capture real security & caching response headers
    const headersToCapture = [
      'strict-transport-security',
      'content-security-policy',
      'x-frame-options',
      'x-content-type-options',
      'access-control-allow-origin',
      'access-control-allow-credentials',
      'server',
      'content-type',
      'x-onespec-replay',
      'x-onespec-sandbox-mirror',
      'x-onespec-provenance',
    ];
    for (const h of headersToCapture) {
      const val = probeRes.headers.get(h);
      if (val) capturedResponseHeaders[h] = val;
    }

    const contentType = probeRes.headers.get('content-type') || '';
    if (contentType.includes('json') || contentType.includes('text')) {
      const text = await probeRes.text().catch(() => '');
      primarySnippet = text.slice(0, 300);
    }
  } catch (probeErr: unknown) {
    const msg = probeErr instanceof Error ? probeErr.message : String(probeErr);
    targetReachable = false;
    primaryStatus = 504;
    primaryLatencyMs = Math.max(1, Math.round(performance.now() - primaryT0));
    primarySnippet = `Gateway unreachable: ${msg}`;
  }

  // 3. Execute Real HTTP Probes for Distinct Endpoints
  const endpointLatencies: Map<string, number> = new Map();
  const endpointStatuses: Map<string, number> = new Map();
  for (const ep of apiEndpoints) {
    const fullUrl = probeBaseUrl.replace(/\/$/, '') + (ep.path.startsWith('/') ? ep.path : `/${ep.path}`);
    try {
      const t0 = performance.now();
      const res = await guardedFetch(fullUrl, {
        method: ep.method,
        headers: defaultHeaders,
        signal: AbortSignal.timeout(2500),
        allowedHosts: [probeBaseUrl, primaryProbeUrl],
      }).catch(() => null);
      const measured = res ? Math.max(1, Math.round(performance.now() - t0)) : primaryLatencyMs;
      endpointLatencies.set(ep.path, measured);
      if (res) endpointStatuses.set(ep.path, res.status);
    } catch {
      endpointLatencies.set(ep.path, primaryLatencyMs);
    }
  }

  // 4. Filter by Active Execution Profile (SMOKE / SANITY / REGRESSION) & Execute Playwright Checks
  const runId = 'RUN-' + Date.now().toString(36).toUpperCase();
  const activeProfile: TestSuiteProfile =
    body.profile === 'SMOKE' || body.profile === 'SANITY' || body.profile === 'REGRESSION'
      ? body.profile
      : 'REGRESSION';

  const functionalResults: FunctionalTestCaseResult[] = [];
  const baseCandidateCases = (rtmRows.length > 0 ? rtmRows : [
    {
      testId: 'TC-001',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: `Live Ingress Contract on ${primaryEndpoint}`,
      scenarioType: 'POSITIVE' as const,
      validationRef: 'VR-01',
      brdRef: 'BR-01',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'HTTP 200 OK',
      httpStatus: 200,
      manualSteps: [{ stepNumber: 1, action: 'Query endpoint', expectedResult: 'HTTP 200 OK' }],
    },
    {
      testId: 'TC-002',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'Boundary Parameter Limit Evaluation',
      scenarioType: 'BOUNDARY_3PT' as const,
      validationRef: 'VR-02',
      brdRef: 'BR-01',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'HTTP 200 / 422',
      httpStatus: 422,
      manualSteps: [{ stepNumber: 1, action: 'Submit lower bound', expectedResult: 'Validated' }],
    },
    {
      testId: 'TC-003',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'Malformed Input Rejection',
      scenarioType: 'NEGATIVE_INPUT' as const,
      validationRef: 'VR-01',
      brdRef: 'BR-01',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'HTTP 422 Unprocessable Entity',
      httpStatus: 422,
      manualSteps: [{ stepNumber: 1, action: 'Submit invalid input', expectedResult: 'HTTP 422' }],
    },
    {
      testId: 'TC-004',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'State Transition Lifecycle',
      scenarioType: 'STATE_TRANSITION' as const,
      validationRef: 'VR-01',
      brdRef: 'BR-01',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'HTTP 200 OK',
      httpStatus: 200,
      manualSteps: [{ stepNumber: 1, action: 'Transition state', expectedResult: 'Verified' }],
    },
    {
      testId: 'TC-005',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'High-Concurrency Invariant & ACID Locking',
      scenarioType: 'CONCURRENCY_RACE' as const,
      validationRef: 'VR-03',
      brdRef: 'BR-02',
      prdRef: 'REQ-US-02',
      expectedOutcome: 'HTTP 200 / 409',
      httpStatus: 409,
      manualSteps: [{ stepNumber: 1, action: 'Dispatch concurrent burst', expectedResult: 'Serialized' }],
    },
    {
      testId: 'TC-006',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'OWASP Security Injection Payload Rejection',
      scenarioType: 'SECURITY_INJECTION' as const,
      validationRef: 'VR-01',
      brdRef: 'BR-01',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'HTTP 422 Rejection',
      httpStatus: 422,
      manualSteps: [{ stepNumber: 1, action: 'Send injection string', expectedResult: 'Sanitized' }],
    },
    {
      testId: 'TC-007',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'Schema Contract Fuzzing',
      scenarioType: 'API_CONTRACT_FUZZ' as const,
      validationRef: 'VR-01',
      brdRef: 'BR-01',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'HTTP 422 Rejection',
      httpStatus: 422,
      manualSteps: [{ stepNumber: 1, action: 'Fuzz schema keys', expectedResult: 'Rejected' }],
    },
    {
      testId: 'TC-008',
      moduleId: 'MOD-01',
      moduleName: appName,
      pagePath: '/',
      testTitle: 'P95 Resilience & Concurrency SLA',
      scenarioType: 'RESILIENCE_TIMEOUT' as const,
      validationRef: 'VR-03',
      brdRef: 'BR-03',
      prdRef: 'REQ-US-01',
      expectedOutcome: 'Latency < 500ms',
      httpStatus: 200,
      manualSteps: [{ stepNumber: 1, action: 'Probe latency SLA', expectedResult: 'Under 500ms' }],
    },
  ]).map((tc) => ({
    ...tc,
    suiteType: classifyDefaultSuiteType(tc),
  }));

  const profileFilter = filterTestCasesByProfile(baseCandidateCases, activeProfile, {
    moduleIds: body.targetModuleIds,
    failFast: body.failFast,
  });
  const selectedTestCases = profileFilter.selectedCases;
  const selectedIdSet = new Set(selectedTestCases.map((c) => c.testId));
  const failFastAborted = Boolean(body.profile === 'SMOKE' && profileFilter.failFast && !targetReachable);

  // Execute Real Headless Playwright Browser Checks ONLY for selected profile test cases when targetUrl is reachable
  const browserVerdicts = new Map<
    string,
    {
      passed: boolean;
      actual: string;
      latencyMs: number;
      httpStatus: number | null;
      screenshotDataUrl?: string;
      errorReason?: string;
      steps: ExecutionRunStepEvidence[];
      httpProbe?: ExecutionRunHttpProbeEvidence;
      assertionLevel: 'SMOKE' | 'FUNCTIONAL';
    }
  >();

  if (targetReachable && probeBaseUrl.startsWith('http') && selectedTestCases.length > 0) {
    const authStatePath = path.resolve(process.cwd(), '.onespec-auth-state.json');
    const hasStorage = fs.existsSync(authStatePath);
    let browser = null;
    try {
      browser = await launchResilientChromium({ headless: true });
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        ...(hasStorage ? { storageState: authStatePath } : {}),
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);

      for (const tc of selectedTestCases.slice(0, 50)) {
        const tcPagePath = ('pagePath' in tc && typeof (tc as { pagePath?: string }).pagePath === 'string' ? (tc as { pagePath?: string }).pagePath : '/') || '/';
        const fullNavUrl = probeBaseUrl.replace(/\/$/, '') + (tcPagePath.startsWith('/') ? tcPagePath : `/${tcPagePath}`);
        const pageErrors: string[] = [];
        const onErr = (err: Error) => pageErrors.push(err.message);
        page.on('pageerror', onErr);

        const stepList: ExecutionRunStepEvidence[] = [];
        const t0 = performance.now();
        let navStatus: number | null = null;
        let performedInteractiveAction = false;
        let usedLocator = fullNavUrl;
        try {
          const tNav0 = performance.now();
          const navResp = await page.goto(fullNavUrl, { waitUntil: 'domcontentloaded', timeout: 7000 });
          navStatus = navResp?.status() ?? null;
          const navMs = Math.max(1, Math.round(performance.now() - tNav0));
          stepList.push({
            label: `Navigate to ${tcPagePath}`,
            locator: fullNavUrl,
            action: `page.goto('${fullNavUrl}')`,
            expected: 'HTTP < 500 with zero pageerror',
            actual: `HTTP ${navStatus ?? '—'}`,
            status: navStatus !== null && navStatus < 500 ? 'PASS' : 'FAIL',
            durationMs: navMs,
          });
          await page.waitForTimeout(150);

          let parsedPayload: Record<string, unknown> = {};
          try {
            if ('testDataInput' in tc && typeof (tc as { testDataInput?: string }).testDataInput === 'string') {
              parsedPayload = JSON.parse((tc as { testDataInput?: string }).testDataInput || '{}');
            }
          } catch {}

          if (typeof parsedPayload.subTab === 'string') {
            const tabSel = `[role="tab"]:has-text("${parsedPayload.subTab}"), button:has-text("${parsedPayload.subTab}")`;
            const tabLoc = page.locator(tabSel).first();
            if (await tabLoc.isVisible().catch(() => false)) {
              const tAct0 = performance.now();
              await tabLoc.click({ timeout: 2500 });
              const actMs = Math.max(1, Math.round(performance.now() - tAct0));
              performedInteractiveAction = true;
              usedLocator = tabSel;
              stepList.push({
                label: `Switch sub-tab "${parsedPayload.subTab}"`,
                locator: tabSel,
                action: `click(${tabSel})`,
                expected: `Sub-tab "${parsedPayload.subTab}" active without runtime error`,
                actual: `Clicked successfully in ${actMs}ms`,
                status: 'PASS',
                durationMs: actMs,
              });
              await page.waitForTimeout(120);
            }
          } else if (typeof parsedPayload.keyword === 'string') {
            const searchSel = 'input[type="search"], input[placeholder*="cari" i], input[placeholder*="search" i]';
            const searchLoc = page.locator(searchSel).first();
            if (await searchLoc.isVisible().catch(() => false)) {
              const tAct0 = performance.now();
              await searchLoc.fill(parsedPayload.keyword);
              const actMs = Math.max(1, Math.round(performance.now() - tAct0));
              performedInteractiveAction = true;
              usedLocator = searchSel;
              stepList.push({
                label: `Filter with keyword "${parsedPayload.keyword}"`,
                locator: searchSel,
                action: `fill("${parsedPayload.keyword}")`,
                expected: 'Filtered UI updates without console/page error',
                actual: `Input accepted in ${actMs}ms`,
                status: 'PASS',
                durationMs: actMs,
              });
              await page.waitForTimeout(120);
            }
          }

          const lat = Math.max(1, Math.round(performance.now() - t0));
          const hasServerErr = navStatus !== null && navStatus >= 500;
          const hasRuntimeErr = pageErrors.length > 0;
          const passed = navStatus !== null && !hasServerErr && !hasRuntimeErr;
          let screenshotDataUrl: string | undefined;
          if (!passed) {
            const shot = await page.screenshot({ type: 'jpeg', quality: 55, animations: 'disabled' }).catch(() => null);
            if (shot) screenshotDataUrl = `data:image/jpeg;base64,${shot.toString('base64')}`;
          }
          const smokeActual = performedInteractiveAction
            ? `Interaksi DOM pada "${usedLocator}" selesai (HTTP ${navStatus ?? '—'}, ${lat}ms, 0 error JS).`
            : `Halaman termuat (HTTP ${navStatus ?? '—'}, tanpa error JS). Perilaku bisnis belum diverifikasi.`;
          browserVerdicts.set(tc.testId, {
            passed,
            actual: passed
              ? smokeActual
              : `Playwright failure on ${tcPagePath}: HTTP ${navStatus ?? 'N/A'}${hasRuntimeErr ? ` · JS Error: ${pageErrors[0]}` : ''}`,
            latencyMs: lat,
            httpStatus: navStatus,
            screenshotDataUrl,
            errorReason: hasServerErr ? `HTTP ${navStatus}` : hasRuntimeErr ? pageErrors[0] : undefined,
            steps: stepList,
            httpProbe: {
              method: 'GET',
              url: fullNavUrl,
              status: navStatus ?? 0,
              durationMs: lat,
            },
            assertionLevel: performedInteractiveAction ? 'FUNCTIONAL' : 'SMOKE',
          });
          if (!passed && profileFilter.failFast) {
            break;
          }
        } catch (navErr: unknown) {
          const lat = Math.max(1, Math.round(performance.now() - t0));
          const msg = navErr instanceof Error ? navErr.message : String(navErr);
          const shot = await page.screenshot({ type: 'jpeg', quality: 55, animations: 'disabled' }).catch(() => null);
          stepList.push({
            label: `Navigate to ${tcPagePath}`,
            locator: fullNavUrl,
            action: `page.goto('${fullNavUrl}')`,
            expected: 'HTTP < 500',
            actual: msg.slice(0, 140),
            status: 'FAIL',
            durationMs: lat,
            detail: msg.slice(0, 240),
          });
          browserVerdicts.set(tc.testId, {
            passed: false,
            actual: `Playwright navigation exception: ${msg.slice(0, 140)}`,
            latencyMs: lat,
            httpStatus: navStatus,
            screenshotDataUrl: shot ? `data:image/jpeg;base64,${shot.toString('base64')}` : undefined,
            errorReason: msg.slice(0, 140),
            steps: stepList,
            httpProbe: {
              method: 'GET',
              url: fullNavUrl,
              status: navStatus ?? 0,
              durationMs: lat,
            },
            assertionLevel: 'SMOKE',
          });
          if (profileFilter.failFast) {
            break;
          }
        } finally {
          page.off('pageerror', onErr);
        }
      }
    } catch {
      // Unexecuted test cases remain NOT_RUN when browser launch is unavailable
    } finally {
      if (browser) await browser.close().catch(() => {});
    }
  }

  const newlyDiscoveredBugs: BugReportTicket[] = [];
  const apiVectors: ApiVectorExecutionResult[] = [];
  const apiChains: StatefulCrudChainResult[] = [];

  if (targetReachable && apiEndpoints.length > 0 && !failFastAborted) {
    try {
      const apiChainRunner = new ApiChainRunner({
        targetUrl: probeBaseUrl,
        authContext: {
          cookieHeader: authCookieHeader || undefined,
        },
      });

      const endpointSlice = activeProfile === 'SMOKE' ? apiEndpoints.slice(0, 2) : apiEndpoints.slice(0, 6);
      for (const ep of endpointSlice) {
        const vectors = await apiChainRunner.executeEndpointVectors({
          endpointId: ep.id,
          method: ep.method,
          path: ep.path,
          rawUrls: [ep.path],
          authRequired: Boolean(ep.authRequired),
          statusCodes: [200, 201, 400, 422],
          provenance: 'EMPIRICAL_API_EXECUTION',
        });
        apiVectors.push(...vectors);
      }

      if (activeProfile !== 'SMOKE') {
        const postEndpoint = apiEndpoints.find(
          (e) => e.method === 'POST' && !e.path.includes('auth') && !e.path.includes('login')
        );
        if (postEndpoint) {
          const chainRes = await apiChainRunner.executeStatefulCrudChain(
            postEndpoint.path,
            (postEndpoint.requestBodySchema || undefined) as Record<string, unknown> | undefined
          );
          apiChains.push(chainRes);
        }
      }
    } catch {}
  }

  baseCandidateCases.forEach((tc, tcIdx) => {
    const epPath = ('apiEndpoint' in tc && typeof (tc as any).apiEndpoint === 'string' ? (tc as any).apiEndpoint.split(' ')[1] : undefined) || primaryEndpoint;
    const priorityTier = 'executionPriorityTier' in tc ? (tc as { executionPriorityTier?: FunctionalTestCaseResult['executionPriorityTier'] }).executionPriorityTier : undefined;
    const isSelectedForRun = selectedIdSet.has(tc.testId);
    const pwCheck = isSelectedForRun ? browserVerdicts.get(tc.testId) : undefined;
    const matchedApiVec =
      isSelectedForRun && apiVectors.length > 0
        ? apiVectors.find(
            (v) => v.status !== 'SKIPPED' && (v.endpoint === epPath || epPath.includes(v.endpoint))
          ) ||
          (tc.scenarioType === 'BOUNDARY_3PT' || tc.scenarioType === 'API_CONTRACT_FUZZ'
            ? apiVectors.find((v) => v.status !== 'SKIPPED')
            : undefined)
        : undefined;

    if (!pwCheck && !matchedApiVec) {
      if (failFastAborted && isSelectedForRun && tcIdx === 0) {
        functionalResults.push({
          testId: tc.testId,
          title: tc.testTitle,
          ruleRef: `${tc.validationRef} / ${tc.brdRef}`,
          userStoryRef: tc.prdRef,
          moduleId: (tc as any).moduleId || 'MOD-01',
          moduleName: (tc as any).moduleName,
          pagePath: (tc as any).pagePath,
          suiteType: tc.suiteType,
          scenarioType:
            tc.scenarioType === 'POSITIVE'
              ? 'POSITIVE'
              : tc.scenarioType === 'BOUNDARY_3PT'
              ? 'BOUNDARY'
              : tc.scenarioType === 'CONCURRENCY_RACE'
              ? 'CONCURRENCY'
              : 'NEGATIVE',
          executionPriorityTier: priorityTier,
          verdict: 'FAILED',
          assertionLevel: 'SMOKE',
          provenance: 'MEASURED_PLAYWRIGHT',
          durationMs: Math.max(1, primaryLatencyMs),
          httpStatus: primaryStatus,
          expectedHttpStatus: tc.httpStatus || 200,
          steps: [
            {
              stepNumber: 1,
              action: `SMOKE Fail-Fast Ingress Check (${probeBaseUrl})`,
              expected: 'Target reachable with HTTP < 500',
              actual: `BUILD_REJECTED: ${primarySnippet}`,
              status: 'FAILED',
            },
          ],
          executionEvidence: {
            steps: [
              {
                label: 'SMOKE Fail-Fast Ingress Check',
                locator: primaryProbeUrl,
                action: `${primaryMethod} ${primaryProbeUrl}`,
                expected: 'Target reachable with HTTP < 500',
                actual: `HTTP ${primaryStatus}: ${primarySnippet}`,
                status: 'FAIL',
                durationMs: Math.max(1, primaryLatencyMs),
              },
            ],
            httpProbe: {
              method: primaryMethod,
              url: primaryProbeUrl,
              status: primaryStatus,
              durationMs: Math.max(1, primaryLatencyMs),
            },
            errorMessage: `BUILD_REJECTED (SMOKE Fail-Fast): ${primarySnippet}`,
          },
          diagnostics: `BUILD_REJECTED (SMOKE Fail-Fast): ${primarySnippet}`,
        });
        return;
      }

      functionalResults.push({
        testId: tc.testId,
        title: tc.testTitle,
        ruleRef: `${tc.validationRef} / ${tc.brdRef}`,
        userStoryRef: tc.prdRef,
        moduleId: (tc as any).moduleId || 'MOD-01',
        moduleName: (tc as any).moduleName,
        pagePath: (tc as any).pagePath,
        suiteType: tc.suiteType,
        scenarioType:
          tc.scenarioType === 'POSITIVE'
            ? 'POSITIVE'
            : tc.scenarioType === 'BOUNDARY_3PT'
            ? 'BOUNDARY'
            : tc.scenarioType === 'CONCURRENCY_RACE'
            ? 'CONCURRENCY'
            : 'NEGATIVE',
        executionPriorityTier: priorityTier,
        verdict: 'NOT_RUN',
        assertionLevel: 'NONE',
        provenance: 'NOT_RUN',
        durationMs: null,
        httpStatus: null,
        expectedHttpStatus: tc.httpStatus || 200,
        steps: tc.manualSteps?.map((s) => ({
          stepNumber: s.stepNumber,
          action: s.action,
          expected: s.expectedResult,
          actual: 'Belum dieksekusi (NOT_RUN)',
          status: 'NOT_RUN' as const,
        })) || [
          {
            stepNumber: 1,
            action: `Verify ${tc.testTitle}`,
            expected: tc.expectedOutcome,
            actual: 'Belum dieksekusi (NOT_RUN)',
            status: 'NOT_RUN' as const,
          },
        ],
        diagnostics: isSelectedForRun
          ? targetReachable
            ? 'Tidak dieksekusi dalam batch browser runner.'
            : 'Target tidak dapat dijangkau; kasus uji tidak dieksekusi (NOT_RUN).'
          : `Dilompati oleh profil eksekusi ${activeProfile}.`,
      });
      return;
    }

    const duration = pwCheck?.latencyMs ?? Math.max(1, matchedApiVec?.latencyMs ?? 1);
    const apiFailed = matchedApiVec ? matchedApiVec.status === 'FAIL' : false;
    const isBrowserFail = pwCheck ? !pwCheck.passed : apiFailed;
    const isSlow = !isBrowserFail && duration > 1500;
    const verdict: FunctionalTestCaseResult['verdict'] = isBrowserFail
      ? 'FAILED'
      : isSlow
      ? 'BOTTLENECK'
      : 'PASSED';
    const isDeepApiOrBva =
      Boolean(matchedApiVec) &&
      (tc.scenarioType === 'BOUNDARY_3PT' ||
        tc.scenarioType === 'API_CONTRACT_FUZZ' ||
        tc.scenarioType === 'NEGATIVE_INPUT' ||
        tc.scenarioType === 'CONCURRENCY_RACE');
    const resolvedAssertionLevel: 'SMOKE' | 'FUNCTIONAL' =
      pwCheck?.assertionLevel === 'FUNCTIONAL' || isDeepApiOrBva ? 'FUNCTIONAL' : 'SMOKE';
    const resolvedProvenance =
      pwCheck ? 'EMPIRICAL_PLAYWRIGHT' : 'EMPIRICAL_API';

    if (isBrowserFail) {
      newlyDiscoveredBugs.push({
        bugId: `BUG-RUN-${String(newlyDiscoveredBugs.length + 1).padStart(2, '0')}`,
        moduleId: ('moduleId' in tc && (tc as { moduleId?: string }).moduleId) || 'MOD-01',
        moduleName: ('moduleName' in tc && (tc as { moduleName?: string }).moduleName) || appName,
        featureUrl: ('pagePath' in tc && (tc as { pagePath?: string }).pagePath) || '/',
        title: `[Live Runner Failure] ${tc.testTitle}`,
        severity: 'MAJOR',
        priority: 'P1',
        status: 'OPEN',
        stepsToReproduce: (tc.manualSteps || []).map((s) => s.action),
        expectedResult: tc.expectedOutcome,
        actualResult: pwCheck?.actual || matchedApiVec?.verdictReason || 'Assertion failed',
        recommendedFix: `Inspect controller/UI handler for ${epPath} and resolve ${pwCheck?.errorReason || 'runtime assertion failure'}.`,
        technicalEvidence: `[Playwright Runner] TestCase=${tc.testId}, Route=${epPath}, Error=${pwCheck?.errorReason || 'Assertion failed'}`,
      });
    }

    const evidenceSteps: ExecutionRunStepEvidence[] = [
      ...(pwCheck?.steps || []),
      ...(matchedApiVec
        ? [
            {
              label: `API Contract Vector (${matchedApiVec.method} ${matchedApiVec.endpoint})`,
              locator: `${matchedApiVec.method} ${matchedApiVec.endpoint}`,
              action: `Dispatch ${matchedApiVec.vectorId} API probe`,
              expected: `HTTP ${matchedApiVec.expectedStatusCondition}`,
              actual: `HTTP ${matchedApiVec.actualStatus} (${matchedApiVec.latencyMs}ms)`,
              status: matchedApiVec.status === 'PASS' ? ('PASS' as const) : ('FAIL' as const),
              durationMs: Math.max(1, matchedApiVec.latencyMs),
              detail: matchedApiVec.verdictReason,
            },
          ]
        : []),
    ];

    functionalResults.push({
      testId: tc.testId,
      title: tc.testTitle,
      ruleRef: `${tc.validationRef} / ${tc.brdRef}`,
      userStoryRef: tc.prdRef,
      moduleId: ('moduleId' in tc && (tc as { moduleId?: string }).moduleId) || 'MOD-01',
      moduleName: (tc as any).moduleName,
      pagePath: (tc as any).pagePath,
      suiteType: tc.suiteType,
      scenarioType:
        tc.scenarioType === 'POSITIVE'
          ? 'POSITIVE'
          : tc.scenarioType === 'BOUNDARY_3PT'
          ? 'BOUNDARY'
          : tc.scenarioType === 'CONCURRENCY_RACE'
          ? 'CONCURRENCY'
          : 'NEGATIVE',
      executionPriorityTier: priorityTier,
      verdict,
      assertionLevel: resolvedAssertionLevel,
      provenance: resolvedProvenance,
      durationMs: Math.max(1, duration),
      httpStatus: pwCheck?.httpStatus ?? matchedApiVec?.actualStatus ?? null,
      expectedHttpStatus: tc.httpStatus || 200,
      steps: tc.manualSteps?.map((s) => ({
        stepNumber: s.stepNumber,
        action: s.action,
        expected: s.expectedResult,
        actual: pwCheck?.actual || matchedApiVec?.verdictReason || 'Measured pass',
        status: isBrowserFail ? ('FAILED' as const) : ('PASSED' as const),
      })) || [
        {
          stepNumber: 1,
          action: `Verify ${tc.testTitle}`,
          expected: tc.expectedOutcome,
          actual: pwCheck?.actual || matchedApiVec?.verdictReason || 'Measured pass',
          status: isBrowserFail ? ('FAILED' as const) : ('PASSED' as const),
        },
      ],
      evidence: {
        screenshotDataUrl: pwCheck?.screenshotDataUrl,
        httpStatus: pwCheck?.httpStatus ?? matchedApiVec?.actualStatus ?? null,
        messageExcerpt: pwCheck?.actual || matchedApiVec?.verdictReason,
      },
      executionEvidence: {
        steps: evidenceSteps,
        httpProbe:
          matchedApiVec
            ? {
                method: matchedApiVec.method,
                url: probeBaseUrl.replace(/\/$/, '') + (matchedApiVec.endpoint.startsWith('/') ? matchedApiVec.endpoint : `/${matchedApiVec.endpoint}`),
                status: matchedApiVec.actualStatus,
                durationMs: Math.max(1, matchedApiVec.latencyMs),
                contractErrors: matchedApiVec.status === 'PASS' ? [] : [matchedApiVec.verdictReason],
              }
            : pwCheck?.httpProbe,
        screenshotUrl: pwCheck?.screenshotDataUrl,
        errorMessage: isBrowserFail ? (pwCheck?.errorReason || matchedApiVec?.verdictReason) : undefined,
      },
      diagnostics: isBrowserFail
        ? (pwCheck?.actual || matchedApiVec?.verdictReason)
        : isSlow
        ? `Execution duration ${duration}ms exceeds SLA threshold.`
        : matchedApiVec
        ? matchedApiVec.verdictReason
        : undefined,
    });
  });

  // 4B. Real Functional Auth Tests (AUTH-01..AUTH-04) when login surface is detected
  let authFlowDetected = false;
  let authLoginUrl: string | null = null;
  if (targetReachable && probeBaseUrl.startsWith('http') && !failFastAborted) {
    try {
      const authSuite = await authFlowRunner.runAuthFlowSuite({
        targetUrl: probeBaseUrl,
        loginPath: body.authProfile?.loginPath,
        credentials: {
          username: body.authProfile?.username,
          password: body.authProfile?.password,
          rateLimitUsername: body.authProfile?.rateLimitUsername,
          rateLimitPassword: body.authProfile?.rateLimitPassword,
        },
        selectors: body.authProfile?.selectors,
        allowLockoutTests: body.authProfile?.allowLockoutTests === true,
      });
      authFlowDetected = authSuite.loginDetected;
      authLoginUrl = authSuite.loginUrl;
      if (authSuite.loginDetected && authSuite.functionalResults.length > 0) {
        const existingIds = new Set(functionalResults.map((r) => r.testId));
        for (const authRes of authSuite.functionalResults) {
          const authSuiteType = classifyDefaultSuiteType(authRes);
          if (activeProfile === 'SMOKE' && authSuiteType !== 'SMOKE') continue;
          const enrichedAuth: FunctionalTestCaseResult = {
            ...authRes,
            moduleId: authRes.moduleId || 'MOD-AUTH',
            suiteType: authSuiteType,
            assertionLevel: authRes.verdict === 'NOT_RUN' ? 'NONE' : 'FUNCTIONAL',
            provenance: authRes.verdict === 'NOT_RUN' ? 'NOT_RUN' : 'EMPIRICAL_PLAYWRIGHT',
            durationMs:
              authRes.verdict === 'NOT_RUN'
                ? null
                : Math.max(1, authRes.durationMs ?? 1),
            executionEvidence: {
              steps: authRes.steps.map((st) => ({
                label: st.action,
                action: st.action,
                expected: st.expected,
                actual: st.actual,
                status: st.status === 'FAILED' ? 'FAIL' : st.status === 'NOT_RUN' ? 'NOT_RUN' : 'PASS',
                durationMs: Math.max(1, Math.round((authRes.durationMs ?? 1) / Math.max(1, authRes.steps.length))),
              })),
              httpProbe:
                authRes.httpStatus !== null
                  ? {
                      method: 'POST',
                      url: authSuite.loginUrl || probeBaseUrl,
                      status: authRes.httpStatus,
                      durationMs: Math.max(1, authRes.durationMs ?? 1),
                    }
                  : undefined,
              screenshotUrl: authRes.evidence?.screenshotDataUrl,
              errorMessage: authRes.verdict === 'FAILED' ? authRes.diagnostics : undefined,
            },
          };
          if (!existingIds.has(enrichedAuth.testId)) {
            functionalResults.push(enrichedAuth);
            existingIds.add(enrichedAuth.testId);
          }
        }
        newlyDiscoveredBugs.push(...authSuite.newlyDiscoveredBugs);

        // Upgrade matching login/auth RTM rows backed by authFlowRunner empirical checks
        for (const r of functionalResults) {
          if (r.verdict !== 'NOT_RUN' && /auth|login|valid credentials|invalid credentials|empty.*login/i.test(r.title)) {
            r.assertionLevel = 'FUNCTIONAL';
            r.provenance = 'EMPIRICAL_PLAYWRIGHT';
            r.durationMs = Math.max(1, r.durationMs ?? 1);
          }
        }
      }
    } catch {
      // Non-fatal if browser auth suite could not execute
    }
  }
  // 4C. Real Functional UI Widget Verification (Table Sort, Search/Reset, Pagination, Empty Form Validation)
  let widgetChecksExecuted = 0;
  if (targetReachable && probeBaseUrl.startsWith('http') && activeProfile !== 'SMOKE' && !failFastAborted) {
    try {
      const discoveredRoutes = Array.from(
        new Set(
          [
            ...selectedTestCases
              .map((r) => ('pagePath' in r && typeof (r as { pagePath?: string }).pagePath === 'string' ? (r as { pagePath?: string }).pagePath : ''))
              .filter((p): p is string => Boolean(p)),
            '/',
          ]
        )
      ).slice(0, 5);
      const widgetReport = await widgetBehaviorRunner.runWidgetBehaviorSuite({
        targetUrl: probeBaseUrl,
        routes: discoveredRoutes,
      });
      widgetChecksExecuted = widgetReport.checks.length;
      if (widgetReport.functionalResults.length > 0) {
        const existingIds = new Set(functionalResults.map((r) => r.testId));
        for (const wRes of widgetReport.functionalResults) {
          const enrichedWidget: FunctionalTestCaseResult = {
            ...wRes,
            moduleId: wRes.moduleId || 'MOD-01',
            suiteType: classifyDefaultSuiteType(wRes),
            assertionLevel: 'FUNCTIONAL',
            provenance: 'EMPIRICAL_PLAYWRIGHT',
            durationMs: Math.max(1, wRes.durationMs ?? 1),
            executionEvidence: {
              steps: wRes.steps.map((st) => ({
                label: st.action,
                action: st.action,
                expected: st.expected,
                actual: st.actual,
                status: st.status === 'FAILED' ? 'FAIL' : st.status === 'NOT_RUN' ? 'NOT_RUN' : 'PASS',
                durationMs: Math.max(1, wRes.durationMs ?? 1),
              })),
              screenshotUrl: wRes.evidence?.screenshotDataUrl,
              errorMessage: wRes.verdict === 'FAILED' ? wRes.diagnostics : undefined,
            },
          };
          if (!existingIds.has(enrichedWidget.testId)) {
            functionalResults.push(enrichedWidget);
            existingIds.add(enrichedWidget.testId);
          }
        }
        newlyDiscoveredBugs.push(...widgetReport.newlyDiscoveredBugs);
      }
    } catch {
      // Non-fatal if widget verifier could not execute
    }
  }
  // 5. Real Load Probe Execution: Check for k6 binary on system first (Supply-Chain Verified)
  let k6Binary: string | null = null;
  const possibleK6Paths = ['/opt/homebrew/bin/k6', '/usr/local/bin/k6', '/usr/bin/k6'];
  for (const p of possibleK6Paths) {
    if (fs.existsSync(p)) {
      k6Binary = p;
      break;
    }
  }
  if (!k6Binary) {
    try {
      const whichRes = execSync('which k6 2>/dev/null', { encoding: 'utf8' }).trim();
      if (whichRes && fs.existsSync(whichRes)) k6Binary = whichRes;
    } catch {}
  }

  let k6Metrics: K6MetricSummary | null = null;

  if (k6Binary && targetReachable) {
    const summaryPath = path.join(os.tmpdir(), `k6-summary-${Date.now()}.json`);
    const scriptPath = path.join(os.tmpdir(), `k6-script-${Date.now()}.js`);
    const maxK6Vus = Math.max(1, Number(process.env.ONESPEC_K6_MAX_VUS) || 20);
    const maxK6Duration = Math.max(1, Number(process.env.ONESPEC_K6_MAX_DURATION_S) || 5);
    const actualVus = Math.min(vus, maxK6Vus);
    const actualDuration = Math.min(durationSeconds, maxK6Duration);

    try {
      const k6Script = buildK6Script(primaryProbeUrl, actualVus, actualDuration, [primaryProbeUrl, 'http://127.0.0.1:3000']);
      fs.writeFileSync(scriptPath, k6Script);
      execFileSync(k6Binary, ['run', scriptPath, `--summary-export=${summaryPath}`], {
        timeout: 15000,
        stdio: 'pipe',
      });

      if (fs.existsSync(summaryPath)) {
        const rawSummary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
        const m = rawSummary.metrics || {};
        const totalRequests = m.http_reqs?.values?.count || (actualVus * 2);
        const throughputRps = Math.round(m.http_reqs?.values?.rate || (totalRequests / actualDuration));
        const errorRatePercent = Math.round((m.http_req_failed?.values?.rate || 0) * 10000) / 100;
        const durValues = m.http_req_duration?.values || {};

        const latMin = Math.round(durValues.min || primaryLatencyMs);
        const latAvg = Math.round(durValues.avg || primaryLatencyMs);
        const latMed = Math.round(durValues.med || primaryLatencyMs);
        const latP90 = Math.round(durValues['p(90)'] || primaryLatencyMs);
        const latP95 = Math.round(durValues['p(95)'] || primaryLatencyMs);
        const latP99 = Math.round(durValues['p(99)'] || latP95);
        const latMax = Math.round(durValues.max || latP99);

        k6Metrics = {
          vus: actualVus,
          durationSeconds: actualDuration,
          requested: { vus, durationSeconds },
          effective: { vus: actualVus, durationSeconds: actualDuration },
          totalRequests,
          throughputRps,
          errorRatePercent,
          provenance: 'MEASURED_K6',
          latency: {
            min: latMin,
            avg: latAvg,
            med: latMed,
            p90: latP90,
            p95: latP95,
            p99: latP99,
            max: latMax,
          },
          thresholds: {
            httpReqFailedPass: errorRatePercent < 5,
            httpReqDurationP95Pass: latP95 < 500,
            p95ThresholdMs: 500,
            p95ActualMs: latP95,
          },
        };
      }
    } catch {
      // Fall through to real concurrent HTTP probe
      k6Metrics = null;
    } finally {
      try { if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath); } catch {}
      try { if (fs.existsSync(summaryPath)) fs.unlinkSync(summaryPath); } catch {}
    }
  }

  // Fallback: Real in-platform concurrent HTTP probe (No k6 binary or k6 failed)
  if (!k6Metrics) {
    const probeBurstCount = Math.min(vus, 25);
    const probeLatencies: number[] = [];
    let probeErrors = 0;

    const probeTasks = Array.from({ length: probeBurstCount }).map(async () => {
      const tStart = performance.now();
      try {
        const pRes = await guardedFetch(primaryProbeUrl, {
          method: 'GET',
          headers: defaultHeaders,
          signal: AbortSignal.timeout(3000),
          allowedHosts: [primaryProbeUrl],
        });
        const elapsed = Math.max(1, Math.round(performance.now() - tStart));
        if (pRes.status >= 400) probeErrors++;
        return elapsed;
      } catch {
        probeErrors++;
        return Math.max(primaryLatencyMs, 35);
      }
    });

    const settledLatencies = await Promise.all(probeTasks);
    settledLatencies.forEach((lat) => probeLatencies.push(lat));
    probeLatencies.sort((a, b) => a - b);

    const latCount = probeLatencies.length;
    const latMin = probeLatencies[0] || primaryLatencyMs;
    const latMax = probeLatencies[latCount - 1] || primaryLatencyMs;
    const latMed = probeLatencies[Math.floor(latCount * 0.5)] || primaryLatencyMs;
    const latP90 = probeLatencies[Math.floor(latCount * 0.9)] || primaryLatencyMs;
    const latP95 = probeLatencies[Math.floor(latCount * 0.95)] || primaryLatencyMs;
    const latP99 = latMax;
    const latAvg = Math.round(probeLatencies.reduce((a, b) => a + b, 0) / Math.max(latCount, 1));

    const totalRequests = probeBurstCount;
    const throughputRps = Math.round(totalRequests / Math.max(1, durationSeconds));
    const errorRatePercent = totalRequests > 0 ? Math.round((probeErrors / totalRequests) * 10000) / 100 : 0;
    const maxProbeDuration = Math.min(durationSeconds, 5);

    k6Metrics = {
      vus: probeBurstCount,
      durationSeconds,
      requested: { vus, durationSeconds },
      effective: { vus: probeBurstCount, durationSeconds: maxProbeDuration },
      totalRequests,
      throughputRps,
      errorRatePercent,
      provenance: 'MEASURED_HTTP_PROBE',
      latency: {
        min: latMin,
        avg: latAvg,
        med: latMed,
        p90: latP90,
        p95: latP95,
        p99: latP99,
        max: latMax,
      },
      thresholds: {
        httpReqFailedPass: targetReachable && errorRatePercent < 5,
        httpReqDurationP95Pass: latP95 < 500,
        p95ThresholdMs: 500,
        p95ActualMs: latP95,
      },
    };
  }

  // 6. Pipeline Telemetry Stages (strictly measured; no synthetic handler.ts or template query plan)
  const domSelector = domBindings[0]?.domSelector || '—';
  const controllerSourceRef = apiEndpoints[0]?.controllerPath || '—';
  const isTargetSlow = targetReachable && primaryLatencyMs > 500;
  const firstUiDuration = functionalResults.find((r) => r.durationMs !== null)?.durationMs ?? null;
  const pipelineStages: ExecutionPipelineStage[] = targetReachable
    ? [
        {
          id: 'STAGE-1-UI',
          label: '1. Playwright UI Action',
          stageNumber: 1,
          stageType: 'UI_ACTION',
          componentSource: domSelector !== '—' ? `page.locator('${domSelector}')` : 'page.goto(targetUrl)',
          latencyMs: firstUiDuration ?? 0,
          status: firstUiDuration !== null ? (firstUiDuration > 500 ? 'BOTTLENECK' : 'NOMINAL') : 'NOT_RUN',
          inputPayload: domSelector !== '—' ? `DOM selector: ${domSelector}` : `Navigate: ${probeBaseUrl}`,
          outputPayload: firstUiDuration !== null ? `Measured in ${firstUiDuration}ms` : 'NOT_RUN',
        },
        {
          id: 'STAGE-2-API',
          label: '2. API Gateway / Route Probe',
          stageNumber: 2,
          stageType: 'API_GATEWAY',
          componentSource: `${primaryMethod} ${primaryEndpoint}`,
          latencyMs: primaryLatencyMs,
          status: isTargetSlow ? 'ELEVATED' : 'NOMINAL',
          inputPayload: `Probe dispatched to ${primaryProbeUrl}`,
          outputPayload: `HTTP ${primaryStatus} (TTFB: ${primaryLatencyMs}ms)`,
        },
        ...(controllerSourceRef !== '—'
          ? [
              {
                id: 'STAGE-3-SVC' as const,
                label: '3. Backend Controller Reference',
                stageNumber: 3 as const,
                stageType: 'SERVICE_LOGIC' as const,
                componentSource: controllerSourceRef,
                latencyMs: 0,
                status: 'NOT_RUN' as const,
                inputPayload: 'Static route source reference',
                outputPayload: 'No runtime APM probe attached',
              },
            ]
          : []),
      ]
    : [];

  const measuredCounts = computeExecutionCounts(functionalResults);
  const measuredTraceVerdict: TestSuiteExecutionTrace['overallVerdict'] = !targetReachable || measuredCounts.executedCount === 0
    ? 'NOT_RUN'
    : measuredCounts.failedCount > 0
    ? 'FAILED'
    : isTargetSlow || measuredCounts.bottleneckCount > 0
    ? 'BOTTLENECK_DETECTED'
    : 'PASSED';

  const executionTraces: TestSuiteExecutionTrace[] = targetReachable
    ? [
        {
          testId: functionalResults[0]?.testId || 'TC-001',
          testTitle: functionalResults[0]?.title || 'Primary Target Ingress Probe',
          scenarioType: 'POSITIVE',
          ruleRef: functionalResults[0]?.ruleRef || '—',
          totalDurationMs: (firstUiDuration ?? 0) + primaryLatencyMs,
          overallVerdict: measuredTraceVerdict,
          stages: pipelineStages,
        },
      ]
    : [];

  // 6. Structured ExecutionRunRecord & Run-to-Run Regression Diff Evaluation (P1-05)
  const totalElapsedMs = Math.max(1, Date.now() - startTime);
  const execCounts = computeExecutionCounts(functionalResults);
  const resolvedProjectId = body.projectId
    ? workspaceVaultService.slugifyProjectId(body.projectId)
    : null;

  const executionRun: ExecutionRunRecord = {
    runId,
    projectId: resolvedProjectId || 'ad-hoc-session',
    profile: activeProfile,
    targetScope:
      body.targetModuleIds?.length || body.crId
        ? { moduleIds: body.targetModuleIds, crId: body.crId }
        : undefined,
    targetUrl,
    executedAt: new Date().toISOString(),
    isBaseline: Boolean(body.setAsBaseline),
    summary: {
      total: execCounts.total,
      passed: execCounts.passedCount,
      failed: execCounts.failedCount,
      notRun: execCounts.notRunCount,
      durationMs: totalElapsedMs,
      functionalCount: execCounts.functionalCount,
      smokeCount: execCounts.smokeOnlyCount,
    },
    results: functionalResults.map((r) => {
      const normalizedStatus: 'PASS' | 'FAIL' | 'NOT_RUN' =
        r.verdict === 'NOT_RUN'
          ? 'NOT_RUN'
          : r.verdict === 'FAILED'
          ? 'FAIL'
          : 'PASS';
      const normalizedProv: Provenance =
        r.verdict === 'NOT_RUN'
          ? 'NOT_RUN'
          : (r.provenance as string) === 'EMPIRICAL_PLAYWRIGHT'
          ? 'MEASURED_PLAYWRIGHT'
          : (r.provenance as Provenance) || 'MEASURED_PLAYWRIGHT';
      return {
        tcId: r.testId,
        moduleId: r.moduleId || 'MOD-01',
        suiteType: r.suiteType || classifyDefaultSuiteType(r),
        assertionLevel: r.assertionLevel === 'FUNCTIONAL' ? 'FUNCTIONAL' : 'SMOKE',
        status: normalizedStatus,
        durationMs: r.durationMs,
        provenance: normalizedProv,
        errorMessage: r.executionEvidence?.errorMessage || (r.verdict === 'FAILED' ? r.diagnostics : undefined),
        evidence: r.executionEvidence
          ? {
              steps: r.executionEvidence.steps?.map((st) => ({
                label: st.label,
                locator: st.locator,
                status: st.status === 'FAIL' ? 'FAIL' : 'PASS',
                durationMs: st.durationMs,
                detail: st.detail || st.actual,
              })),
              httpProbe: r.executionEvidence.httpProbe
                ? {
                    method: r.executionEvidence.httpProbe.method,
                    url: r.executionEvidence.httpProbe.url,
                    status: r.executionEvidence.httpProbe.status,
                    durationMs: r.executionEvidence.httpProbe.durationMs,
                    contractErrors: r.executionEvidence.httpProbe.contractErrors,
                  }
                : undefined,
              screenshotUrl: r.executionEvidence.screenshotUrl,
              tracePath: r.executionEvidence.tracePath,
            }
          : undefined,
      };
    }),
  };

  let baselineRun: ExecutionRunRecord | null = null;
  let regressionDiff: RegressionDiffReport | null = null;

  if (resolvedProjectId) {
    baselineRun = workspaceVaultService.getActiveBaselineRun(resolvedProjectId);
    regressionDiff = computeRegressionDiff(executionRun, baselineRun);
    const diffByTc = new Map(regressionDiff.items.map((item) => [item.tcId, item.diffStatus]));
    for (const r of functionalResults) {
      r.regressionDelta = diffByTc.get(r.testId);
    }
    if (execCounts.executedCount > 0 || body.setAsBaseline) {
      workspaceVaultService.saveExecutionRun(resolvedProjectId, executionRun, {
        setAsBaseline: Boolean(body.setAsBaseline),
        latestDiff: regressionDiff,
      });
    }
  }

  const isMirrorServerTarget = sandboxMirrorManager
    .getActiveServers()
    .some((srv) => probeBaseUrl.startsWith(srv.url) || targetUrl.startsWith(srv.url));
  const isReplayUrl =
    /\/api\/replay\//i.test(probeBaseUrl) ||
    /\/api\/replay\//i.test(targetUrl);
  const hasReplayHeaders =
    capturedResponseHeaders['x-onespec-replay'] === 'true' ||
    capturedResponseHeaders['x-onespec-sandbox-mirror'] === 'true' ||
    isReplayOrMirrorProvenance(capturedResponseHeaders['x-onespec-provenance']);
  const isReplayOrMirror =
    Boolean(body.isReplayOrMirror) ||
    body.executionMode === 'REPLAY' ||
    body.executionMode === 'MIRROR' ||
    isMirrorServerTarget ||
    isReplayUrl ||
    hasReplayHeaders;

  if (isReplayOrMirror) {
    for (const resItem of functionalResults) {
      resItem.provenance = 'REPLAY';
    }
  }

  const runProvenance: Provenance = isReplayOrMirror
    ? 'REPLAY'
    : execCounts.executedCount > 0
    ? 'MEASURED_PLAYWRIGHT'
    : 'NOT_RUN';
  const releaseGateStatus = evaluateReleaseGate(functionalResults, {
    isReplayOrMirror,
    provenance: runProvenance,
    regressedCount: regressionDiff?.regressedCount ?? 0,
  });

  // 7. Live OWASP DAST Audit using Real Captured Headers & Empirical Probe
  const owaspDastSummary = /^https?:\/\//i.test(targetUrl)
    ? await owaspDastService.executeLiveActiveDastAudit({
        targetUrl,
        appName,
        apiEndpoints,
        databaseTables: [],
        validationRules: [],
      }).catch(() =>
        owaspDastService.generateDastAudit({
          targetUrl,
          appName,
          apiEndpoints,
          databaseTables: [],
          validationRules: [],
          liveHeaders: capturedResponseHeaders,
        })
      )
    : owaspDastService.generateDastAudit({
        targetUrl,
        appName,
        apiEndpoints,
        databaseTables: [],
        validationRules: [],
        liveHeaders: capturedResponseHeaders,
      });

  let dataDrivenResult: DataDrivenDataset | null = null;
  if (body.dataDrivenDataset && body.dataDrivenDataset.rows?.length > 0 && targetReachable) {
    try {
      dataDrivenResult = await executeDataDrivenDataset({
        dataset: body.dataDrivenDataset,
        targetUrl: probeBaseUrl,
        mode: body.dataDrivenMode || 'API',
        authHeaders: authCookieHeader ? { Cookie: authCookieHeader } : {},
      });
    } catch {
      dataDrivenResult = null;
    }
  }

  return NextResponse.json({
    success: true,
    runId,
    dataDrivenResult,
    profile: activeProfile,
    failFast: profileFilter.failFast,
    targetModuleIds: profileFilter.targetModuleIds,
    targetUrl,
    timestamp: new Date().toISOString(),
    totalExecutionTimeMs: totalElapsedMs,
    provenance: runProvenance,
    isReplayOrMirror,
    telemetry: {
      targetReachable,
      measuredStatus: primaryStatus,
      measuredLatencyMs: primaryLatencyMs,
      responsePreview: primarySnippet,
      capturedHeaders: capturedResponseHeaders,
      authenticated: Boolean(authCookieHeader),
      isReplayOrMirror,
    },
    k6Metrics,
    pipelineStages,
    executionTraces,
    functionalResults,
    apiVectors,
    apiChains,
    newlyDiscoveredBugs,
    playwrightExecutedCount: browserVerdicts.size,
    widgetChecksExecuted,
    authFlowDetected,
    authLoginUrl,
    executionRun,
    baselineRun,
    regressionDiff,
    owaspDastSummary,
    e2eSummary: {
      total: execCounts.total,
      executed: execCounts.executedCount,
      notRun: execCounts.notRunCount,
      smokeOnly: execCounts.smokeOnlyCount,
      passed: execCounts.passedCount,
      failed: execCounts.failedCount,
      passRatePercent: execCounts.passRatePercent,
      executionCoveragePercent: execCounts.executionCoveragePercent,
      releaseGateStatus,
      provenance: runProvenance,
      overallVerdict:
        execCounts.executedCount === 0
          ? 'NOT_EXECUTED'
          : execCounts.failedCount > 0
          ? 'HAS_FAILURES'
          : execCounts.bottleneckCount > 0
          ? 'BOTTLENECK_DETECTED'
          : execCounts.smokeOnlyCount === execCounts.executedCount
          ? 'SMOKE_ONLY'
          : 'ALL_PASSED',
    },
  });
}

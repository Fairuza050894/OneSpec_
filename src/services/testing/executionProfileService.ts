/**
 * OneSpec SDLC Studio — ISO 29119 Test Execution Profiles & Regression Diff Engine (P1-05)
 *
 * Classifies test cases into ISO 29119 execution profiles:
 * - SMOKE: Initial route render, critical happy-path auth, primary GET/health checks (fail-fast P0)
 * - SANITY: Focused module / Change Request core functional verification (form, dropdown, search/filter, CRUD)
 * - REGRESSION: Full suite including BVA, negative edge cases, concurrency, security fuzzing, E2E journeys & pixel diff
 *
 * Also computes deterministic Run-to-Run Regression Diff against an active project baseline.
 */

import type {
  ExecutionRunRecord,
  ExecutionRunResultItem,
  RegressionDiffItem,
  RegressionDiffReport,
  RegressionDiffStatus,
  TestSuiteProfile,
} from '@/types/sdlc';
import type { SynthesizedRtmRow } from '../rtmSynthesizer';

export interface ProfileFilterableCase {
  testId: string;
  moduleId?: string;
  moduleName?: string;
  pagePath?: string;
  suiteType?: TestSuiteProfile;
  scenarioType?: string;
  testTitle?: string;
  title?: string;
  apiEndpoint?: string;
  executionPriorityTier?: string;
  category?: string;
}

export interface FilterProfileOptions {
  moduleIds?: string[];
  includeCriticalSmoke?: boolean;
  failFast?: boolean;
}

export interface ProfileFilterResult<T extends ProfileFilterableCase> {
  profile: TestSuiteProfile;
  failFast: boolean;
  selectedCases: Array<T & { suiteType: TestSuiteProfile }>;
  skippedCount: number;
  targetModuleIds: string[];
}

/**
 * Classifies a test case or scenario deterministically into SMOKE, SANITY, or REGRESSION.
 * Respects any explicit QA override in `tc.suiteType` first.
 */
export function classifyDefaultSuiteType(tc: Partial<ProfileFilterableCase>): TestSuiteProfile {
  if (
    tc.suiteType === 'SMOKE' ||
    tc.suiteType === 'SANITY' ||
    tc.suiteType === 'REGRESSION'
  ) {
    return tc.suiteType;
  }

  const idUpper = (tc.testId || '').toUpperCase();
  const titleLower = `${tc.testTitle || tc.title || ''}`.toLowerCase();
  const scenarioTypeUpper = (tc.scenarioType || '').toUpperCase();
  const categoryUpper = (tc.category || '').toUpperCase();
  const apiUpper = (tc.apiEndpoint || '').toUpperCase();
  const tierUpper = (tc.executionPriorityTier || '').toUpperCase();

  // Explicit Smoke probes: Auth happy-path / invalid guard (AUTH-01, AUTH-02), initial render, health/GET ingress
  if (idUpper === 'AUTH-01' || idUpper === 'AUTH-02') {
    return 'SMOKE';
  }
  if (idUpper === 'AUTH-04') {
    return 'REGRESSION';
  }
  if (idUpper === 'AUTH-03' || idUpper.startsWith('WGT-')) {
    return 'SANITY';
  }

  const isAuthHappy =
    scenarioTypeUpper === 'POSITIVE' &&
    /\b(render|initial load|health|ingress|valid credentials|login form|tampilan|muat halaman)\b/i.test(titleLower);
  if (
    isAuthHappy ||
    (tierUpper === 'P0_CRITICAL_SMOKE' && scenarioTypeUpper === 'POSITIVE') ||
    (categoryUpper === 'POSITIVE_VIEW_TABLE' && scenarioTypeUpper === 'POSITIVE') ||
    /\bhealth\b/i.test(apiUpper)
  ) {
    return 'SMOKE';
  }

  // Deep Regression: BVA, concurrency, security injection, schema fuzz, resilience, multi-journey edge cases
  if (
    scenarioTypeUpper === 'BOUNDARY_3PT' ||
    scenarioTypeUpper === 'BOUNDARY' ||
    scenarioTypeUpper === 'CONCURRENCY_RACE' ||
    scenarioTypeUpper === 'CONCURRENCY' ||
    scenarioTypeUpper === 'SECURITY_INJECTION' ||
    scenarioTypeUpper === 'API_CONTRACT_FUZZ' ||
    scenarioTypeUpper === 'RESILIENCE_TIMEOUT' ||
    categoryUpper === 'BOUNDARY_FORMAT' ||
    categoryUpper === 'BVA_PAGINATION' ||
    /\b(bva|boundary|fuzz|rate.?limit|brute.?force|injection|concurrency|acid|timeout|empty state negative)\b/i.test(titleLower)
  ) {
    return 'REGRESSION';
  }

  // Core module Sanity: form validation, search/filter, dropdowns, state transition, CRUD, negative mandatory fields
  if (
    scenarioTypeUpper === 'POSITIVE' ||
    scenarioTypeUpper === 'NEGATIVE_INPUT' ||
    scenarioTypeUpper === 'NEGATIVE' ||
    scenarioTypeUpper === 'STATE_TRANSITION'
  ) {
    return 'SANITY';
  }

  return 'REGRESSION';
}

/**
 * Filters a test case list according to ISO 29119 execution profiles:
 * - SMOKE: strictly suiteType === 'SMOKE' with failFast enabled by default
 * - SANITY: core functional checks (SMOKE + SANITY) scoped to selected `moduleIds`
 *   (+ optional critical auth/login SMOKE checks so authenticated modules work cleanly)
 * - REGRESSION: all active test cases
 */
export function filterTestCasesByProfile<T extends ProfileFilterableCase>(
  testCases: ReadonlyArray<T>,
  profile: TestSuiteProfile,
  options?: FilterProfileOptions
): ProfileFilterResult<T> {
  const normalizedCases = testCases.map((tc) => ({
    ...tc,
    suiteType: classifyDefaultSuiteType(tc),
  }));

  const targetModuleSet = new Set(
    (options?.moduleIds || [])
      .map((m) => m.trim())
      .filter(Boolean)
  );
  const includeCriticalSmoke = options?.includeCriticalSmoke ?? true;
  const failFast = options?.failFast ?? profile === 'SMOKE';

  let selectedCases: Array<T & { suiteType: TestSuiteProfile }>;

  if (profile === 'SMOKE') {
    selectedCases = normalizedCases.filter((tc) => {
      if (tc.suiteType !== 'SMOKE') return false;
      if (targetModuleSet.size > 0 && tc.moduleId) {
        return targetModuleSet.has(tc.moduleId);
      }
      return true;
    });
  } else if (profile === 'SANITY') {
    selectedCases = normalizedCases.filter((tc) => {
      const modId = tc.moduleId || '';
      const titleLower = `${tc.testTitle || tc.title || ''}`.toLowerCase();
      const isCriticalAuthSmoke =
        includeCriticalSmoke &&
        tc.suiteType === 'SMOKE' &&
        (tc.testId.startsWith('AUTH-') || /auth|login|masuk|session/i.test(titleLower));

      if (targetModuleSet.size > 0) {
        if (targetModuleSet.has(modId)) {
          return tc.suiteType === 'SMOKE' || tc.suiteType === 'SANITY';
        }
        return isCriticalAuthSmoke;
      }

      return tc.suiteType === 'SMOKE' || tc.suiteType === 'SANITY';
    });
  } else {
    if (targetModuleSet.size > 0) {
      selectedCases = normalizedCases.filter(
        (tc) => !tc.moduleId || targetModuleSet.has(tc.moduleId)
      );
    } else {
      selectedCases = normalizedCases;
    }
  }

  return {
    profile,
    failFast,
    selectedCases,
    skippedCount: Math.max(0, normalizedCases.length - selectedCases.length),
    targetModuleIds: Array.from(targetModuleSet),
  };
}

/**
 * Computes Run-to-Run Regression Diff comparing `currentRun` against `baselineRun`.
 * - PASS -> FAIL = REGRESSED (blocks release NO_GO)
 * - FAIL -> PASS = FIXED
 * - FAIL -> FAIL = STILL_FAILING
 * - PASS -> PASS = UNCHANGED_PASS
 * - absent in baseline (executed) = NEW_TEST
 * - current NOT_RUN = NOT_RUN
 */
export function computeRegressionDiff(
  currentRun: ExecutionRunRecord,
  baselineRun: ExecutionRunRecord | null
): RegressionDiffReport {
  const baselineByTc = new Map<string, ExecutionRunResultItem>();
  if (baselineRun) {
    for (const item of baselineRun.results) {
      baselineByTc.set(item.tcId, item);
    }
  }

  let regressedCount = 0;
  let fixedCount = 0;
  let stillFailingCount = 0;
  let unchangedPassCount = 0;
  let newTestCount = 0;
  let notRunCount = 0;

  const items: RegressionDiffItem[] = [];

  for (const cur of currentRun.results) {
    const base = baselineByTc.get(cur.tcId);
    let diffStatus: RegressionDiffStatus;

    if (cur.status === 'NOT_RUN') {
      diffStatus = 'NOT_RUN';
      notRunCount += 1;
    } else if (!base || !baselineRun) {
      diffStatus = 'NEW_TEST';
      newTestCount += 1;
    } else if (base.status === 'PASS' && cur.status === 'FAIL') {
      diffStatus = 'REGRESSED';
      regressedCount += 1;
    } else if (base.status === 'FAIL' && cur.status === 'PASS') {
      diffStatus = 'FIXED';
      fixedCount += 1;
    } else if (base.status === 'FAIL' && cur.status === 'FAIL') {
      diffStatus = 'STILL_FAILING';
      stillFailingCount += 1;
    } else if (base.status === 'PASS' && cur.status === 'PASS') {
      diffStatus = 'UNCHANGED_PASS';
      unchangedPassCount += 1;
    } else {
      // e.g. baseline was NOT_RUN, now executed PASS or FAIL
      diffStatus = 'NEW_TEST';
      newTestCount += 1;
    }

    items.push({
      tcId: cur.tcId,
      moduleId: cur.moduleId,
      suiteType: cur.suiteType,
      baselineStatus: base ? base.status : null,
      currentStatus: cur.status,
      diffStatus,
      baselineDurationMs: base?.durationMs ?? null,
      currentDurationMs: cur.durationMs,
      errorMessage: cur.errorMessage,
    });
  }

  return {
    baselineRunId: baselineRun?.runId ?? null,
    baselineExecutedAt: baselineRun?.executedAt ?? null,
    currentRunId: currentRun.runId,
    regressedCount,
    fixedCount,
    stillFailingCount,
    unchangedPassCount,
    newTestCount,
    notRunCount,
    gateRecommendation: regressedCount > 0 ? 'NO_GO' : 'PASS_CHECK',
    items,
  };
}

/**
 * Enriches synthesized RTM rows with explicit default `suiteType` when missing.
 */
export function ensureRtmRowSuiteTypes(rows: SynthesizedRtmRow[]): SynthesizedRtmRow[] {
  return rows.map((row) => ({
    ...row,
    suiteType: row.suiteType ?? classifyDefaultSuiteType(row),
  }));
}

export interface ScenarioRunAttempt {
  attempt: number;
  status: 'PASSED' | 'FAILED' | 'BLOCKED_UNMAPPED';
  durationMs: number;
  tracePath?: string;
  videoPath?: string;
  screenshotPath?: string;
  error?: string;
}

export interface QuarantinedScenarioResult {
  scenarioId: string;
  title: string;
  attempts: ScenarioRunAttempt[];
  finalStatus: 'PASSED' | 'FAILED' | 'FLAKY' | 'BLOCKED_UNMAPPED';
  quarantined: boolean;
  countedAsPassed: boolean;
  evidenceArtifacts: {
    traces: string[];
    videos: string[];
    screenshots: string[];
  };
}

/**
 * Executes a business E2E/UAT scenario 3x through the execution profile and quarantines flaky runs.
 * Mixed PASSED/FAILED attempts are marked FLAKY (quarantined: true, countedAsPassed: false).
 */
export async function runScenarioWithFlakeQuarantine(
  scenario: { scenarioId: string; title: string },
  executor: (attempt: number) => Promise<Omit<ScenarioRunAttempt, 'attempt'>>,
  options: { runs?: number } = {}
): Promise<QuarantinedScenarioResult> {
  const runs = Math.max(1, options.runs ?? 3);
  const attempts: ScenarioRunAttempt[] = [];
  const traces: string[] = [];
  const videos: string[] = [];
  const screenshots: string[] = [];

  for (let i = 1; i <= runs; i++) {
    const res = await executor(i);
    attempts.push({ attempt: i, ...res });
    if (res.tracePath) traces.push(res.tracePath);
    if (res.videoPath) videos.push(res.videoPath);
    if (res.screenshotPath) screenshots.push(res.screenshotPath);
    if (res.status === 'BLOCKED_UNMAPPED') break;
  }

  const hasBlocked = attempts.some((a) => a.status === 'BLOCKED_UNMAPPED');
  const passCount = attempts.filter((a) => a.status === 'PASSED').length;
  const failCount = attempts.filter((a) => a.status === 'FAILED').length;

  let finalStatus: QuarantinedScenarioResult['finalStatus'];
  if (hasBlocked) {
    finalStatus = 'BLOCKED_UNMAPPED';
  } else if (passCount > 0 && failCount > 0) {
    finalStatus = 'FLAKY';
  } else if (failCount > 0) {
    finalStatus = 'FAILED';
  } else {
    finalStatus = 'PASSED';
  }

  const quarantined = finalStatus === 'FLAKY';
  const countedAsPassed = finalStatus === 'PASSED' && passCount === runs;

  return {
    scenarioId: scenario.scenarioId,
    title: scenario.title,
    attempts,
    finalStatus,
    quarantined,
    countedAsPassed,
    evidenceArtifacts: { traces, videos, screenshots },
  };
}

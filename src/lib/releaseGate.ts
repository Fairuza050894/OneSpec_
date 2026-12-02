/**
 * OneSpec SDLC Studio — Single-Source Release Gate & Execution Coverage Evaluator (V3-02)
 *
 * Rules:
 * - NO_GO: if any test case has verdict === 'FAILED'
 * - NOT_EXECUTED: if total === 0 or executedCount === 0 (all NOT_RUN)
 * - CONDITIONAL_GO: if any NOT_RUN remains, any WARNING/BOTTLENECK, passRate < 95%,
 *   or high-priority (P0) cases are not all FUNCTIONAL + PASSED (e.g. SMOKE only)
 * - PRODUCTION_GO: only when all high-priority (P0, or all cases if no P0 tag)
 *   are assertionLevel === 'FUNCTIONAL' and verdict === 'PASSED', with 0 failures/NOT_RUN/warnings
 */

import type { AssertionLevel } from '@/types/sdlc';
import type { Provenance } from '@/types/provenance';

export type ReleaseGateStatus = 'NOT_EXECUTED' | 'NO_GO' | 'CONDITIONAL_GO' | 'PRODUCTION_GO';

export function isReplayOrMirrorProvenance(provenance?: Provenance | string | null): boolean {
  return (
    provenance === 'REPLAY' ||
    provenance === 'RECORDED_REPLAY_FIXTURE' ||
    provenance === 'OFFLINE_SANDBOX_MIRROR'
  );
}

export interface GateInputRow {
  verdict?: 'PASSED' | 'FAILED' | 'BOTTLENECK' | 'WARNING' | 'NOT_RUN' | 'OBSERVED_NO_LIMIT' | null;
  executionVerdict?: 'PASSED' | 'FAILED' | 'BOTTLENECK' | 'WARNING' | 'NOT_RUN' | 'OBSERVED_NO_LIMIT' | null;
  assertionLevel?: AssertionLevel | null;
  executionPriorityTier?: 'P0_CRITICAL_SMOKE' | 'P1_CORE_REGRESSION' | 'P2_EDGE_AND_BVA' | string | null;
  provenance?: Provenance | string | null;
}

export interface ReleaseGateEvaluationOptions {
  provenance?: Provenance | string | null;
  isReplayOrMirror?: boolean;
  regressedCount?: number;
  baselineDiff?: { regressedCount: number } | null;
}

export interface ExecutionCounts {
  total: number;
  executedCount: number;
  notRunCount: number;
  smokeOnlyCount: number;
  functionalCount: number;
  passedCount: number;
  failedCount: number;
  bottleneckCount: number;
  warningCount: number;
  passRatePercent: number;
  executionCoveragePercent: number;
}

export function computeExecutionCounts(rows: ReadonlyArray<GateInputRow>): ExecutionCounts {
  const total = rows.length;
  let notRunCount = 0;
  let smokeOnlyCount = 0;
  let functionalCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  let bottleneckCount = 0;
  let warningCount = 0;

  for (const r of rows) {
    const verdict = r.verdict ?? r.executionVerdict ?? 'NOT_RUN';
    if (verdict === 'NOT_RUN') {
      notRunCount += 1;
      continue;
    }
    if (r.assertionLevel === 'SMOKE') smokeOnlyCount += 1;
    else if (r.assertionLevel === 'FUNCTIONAL') functionalCount += 1;

    if (verdict === 'PASSED') passedCount += 1;
    else if (verdict === 'FAILED') failedCount += 1;
    else if (verdict === 'BOTTLENECK') bottleneckCount += 1;
    else if (verdict === 'WARNING' || verdict === 'OBSERVED_NO_LIMIT') warningCount += 1;
  }

  const executedCount = total - notRunCount;
  const passRatePercent = executedCount > 0 ? Math.round((passedCount / executedCount) * 100) : 0;
  const executionCoveragePercent = total > 0 ? Math.round((executedCount / total) * 100) : 0;

  return {
    total,
    executedCount,
    notRunCount,
    smokeOnlyCount,
    functionalCount,
    passedCount,
    failedCount,
    bottleneckCount,
    warningCount,
    passRatePercent,
    executionCoveragePercent,
  };
}

export function evaluateReleaseGate(
  rows: ReadonlyArray<GateInputRow>,
  options?: ReleaseGateEvaluationOptions
): ReleaseGateStatus {
  const counts = computeExecutionCounts(rows);
  if (counts.total === 0 || counts.executedCount === 0) {
    return 'NOT_EXECUTED';
  }
  if (counts.failedCount > 0) {
    return 'NO_GO';
  }
  const regressedCount = options?.regressedCount ?? options?.baselineDiff?.regressedCount ?? 0;
  if (regressedCount > 0) {
    return 'NO_GO';
  }
  const hasReplayConstraint =
    Boolean(options?.isReplayOrMirror) ||
    isReplayOrMirrorProvenance(options?.provenance) ||
    rows.some((r) => isReplayOrMirrorProvenance(r.provenance));

  if (
    counts.notRunCount > 0 ||
    counts.warningCount > 0 ||
    counts.bottleneckCount > 0 ||
    counts.passRatePercent < 95 ||
    hasReplayConstraint
  ) {
    return 'CONDITIONAL_GO';
  }

  const p0Rows = rows.filter(
    (r) => r.executionPriorityTier === 'P0_CRITICAL_SMOKE' || r.executionPriorityTier === 'P0'
  );
  const requiredRows = p0Rows.length > 0 ? p0Rows : rows;
  const allRequiredFunctionalAndPassed = requiredRows.every((r) => {
    const verdict = r.verdict ?? r.executionVerdict ?? 'NOT_RUN';
    return verdict === 'PASSED' && r.assertionLevel === 'FUNCTIONAL';
  });

  if (!allRequiredFunctionalAndPassed) {
    return 'CONDITIONAL_GO';
  }

  return 'PRODUCTION_GO';
}

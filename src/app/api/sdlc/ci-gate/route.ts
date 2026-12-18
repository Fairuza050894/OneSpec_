import { NextResponse } from 'next/server';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { productKnowledgeAndMonitoringService } from '@/services/productKnowledgeAndMonitoringService';
import { rbacDifferentialMatrixService } from '@/services/rbacDifferentialMatrixService';
import { iso26514UserManualService } from '@/services/iso26514UserManualService';
import { computeUnifiedQualityMetrics, CompiledSdlcState } from '@/services/sdlcCompiler';

export interface CiGateEvaluationResult {
  timestamp: string;
  pipelineStandard: string;
  projectId: string;
  projectName: string;
  targetUrl: string;
  releaseDecision: 'APPROVED_FOR_PRODUCTION' | 'BLOCKED_BY_QUALITY_GATE';
  exitCode: number;
  overallQualityScore: number;
  sreScore: number;
  gates: {
    iso29148_RequirementsParity: {
      status: 'PASS' | 'FAIL';
      score: number;
      evidence: string;
    };
    iso29119_QaPassRate: {
      status: 'PASS' | 'FAIL';
      score: number;
      evidence: string;
    };
    iso26514_ZeroUndocumentedControls: {
      status: 'PASS' | 'FAIL';
      score: number;
      evidence: string;
    };
    owasp2023_ZeroCriticalVulnerabilities: {
      status: 'PASS' | 'FAIL';
      score: number;
      evidence: string;
    };
    oneSpec_InternalReadinessScore: {
      status: 'PASS' | 'FAIL';
      score: number;
      evidence: string;
    };
  };
  roiValuation: {
    totalEstimatedSavingsIdr: number;
    totalEstimatedSavingsUsd: number;
    totalEngineeringHoursSaved: number;
    breakdownByRole: {
      baAndPmHours: number;
      systemAnalystAndArchHours: number;
      qaAndSdetHours: number;
      techWriterHours: number;
    };
  };
  merkleAuditSealHash: string;
  cicdIntegrationSnippet: {
    githubActions: string;
    gitlabCi: string;
  };
}

function resolveTargetState(requestedProjectId?: string | null, scopeOrgId?: string): { projectId: string; state: CompiledSdlcState } | null {
  if (requestedProjectId) {
    const proj = workspaceVaultService.getProject(requestedProjectId, scopeOrgId);
    if (proj?.latestState) {
      return { projectId: proj.projectId, state: proj.latestState };
    }
  }
  const allProjects = workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined);
  if (allProjects.length > 0) {
    const proj = workspaceVaultService.getProject(allProjects[0].projectId, scopeOrgId);
    if (proj?.latestState) {
      return { projectId: proj.projectId, state: proj.latestState };
    }
  }
  if (scopeOrgId) return null;
  const cacheFile = path.resolve(process.cwd(), '.onespec-workspace-cache.json');
  if (fs.existsSync(cacheFile)) {
    try {
      const raw = fs.readFileSync(cacheFile, 'utf8');
      const state = JSON.parse(raw) as CompiledSdlcState;
      if (state && state.appName) {
        return {
          projectId: workspaceVaultService.slugifyProjectId(state.appName),
          state,
        };
      }
    } catch {}
  }
  return null;
}

function evaluateCiGates(
  projectId: string,
  state: CompiledSdlcState,
  requestUrl: string
): CiGateEvaluationResult {
  const modules = state.discoveredFeatureModules || [];
  const brdRows = state.brdMatrixRows || [];
  const qm = computeUnifiedQualityMetrics(state);
  const sreScorecard = productKnowledgeAndMonitoringService.buildSreAndCtoGovernanceScorecard(state);

  // 1. ISO 29148: Requirements Parity (all discovered modules covered by BRD/SyRS)
  const reqParityPass = modules.length > 0 && brdRows.length >= modules.length;
  const reqScore = modules.length > 0 ? Math.min(100, Math.round((brdRows.length / modules.length) * 100)) : 0;
  const gate1 = {
    status: reqParityPass ? ('PASS' as const) : ('FAIL' as const),
    score: reqScore,
    evidence: reqParityPass
      ? `${modules.length} discovered module(s) covered by ${brdRows.length} BRD/SyRS requirements specification rows.`
      : `Discrepancy: Only ${brdRows.length} BRD requirements found for ${modules.length} discovered module(s).`,
  };

  // 2. ISO 29119: QA Pass Rate (>= 85%, requires empirical execution — NOT_RUN cannot pass)
  const qaExecuted = qm.totalCases > 0 && qm.executedCount > 0;
  const qaPassRate = qaExecuted ? qm.passRatePercent : 0;
  const qaPass =
    qaExecuted &&
    qaPassRate >= 85 &&
    qm.releaseGateStatus !== 'NOT_EXECUTED' &&
    qm.releaseGateStatus !== 'NO_GO';
  const gate2 = {
    status: qaPass ? ('PASS' as const) : ('FAIL' as const),
    score: qaPassRate,
    evidence: !qaExecuted
      ? `QA NOT_RUN: 0/${qm.totalCases} test cases executed empirically. Execute Live Runner before production gate.`
      : `Automated QA Pass Rate: ${qaPassRate}% (Benchmark: >= 85%, Executed: ${qm.executedCount}/${qm.totalCases}, Passed: ${qm.passedCases}, Failed: ${qm.failedCases}).`,
  };

  // 3. ISO 26514: Zero Undocumented Controls (9-Section Manual & Visual Callout Pins)
  const hasManualsWithPins =
    modules.length > 0 &&
    modules.every((m) => {
      if (
        (m.customCalloutPins && m.customCalloutPins.length > 0) ||
        ((m as any).visualCalloutPins && (m as any).visualCalloutPins.length > 0) ||
        (m.screenControlsCatalog && m.screenControlsCatalog.length > 0)
      ) {
        return true;
      }
      try {
        const manual = iso26514UserManualService.generateModuleManual(m, state.appName);
        return Boolean(manual && manual.visualCalloutPins && manual.visualCalloutPins.length > 0);
      } catch {
        return false;
      }
    });
  const manualCoverageScore = hasManualsWithPins ? 100 : 75;
  const gate3 = {
    status: hasManualsWithPins ? ('PASS' as const) : ('FAIL' as const),
    score: manualCoverageScore,
    evidence: hasManualsWithPins
      ? `All ${modules.length} modules equipped with ISO/IEC/IEEE 26514:2022 9-Section documentation and visual callout pins.`
      : 'Incomplete documentation: Some modules lack visual navigation pins or control catalogs.',
  };

  // 4. OWASP 2023: Zero Critical Vulnerabilities & Verified RBAC Differential Matrix
  const criticalBugs = (state.bugReports || []).filter((b) => b.severity === 'CRITICAL').length;
  const criticalDast =
    state.owaspDastSummary?.vulnerabilitiesCount?.critical ??
    (state.owaspDastSummary?.findings || []).filter((f) => f.severity === 'CRITICAL').length;

  let hasVerifiedRbac = false;
  try {
    const rbacMatrix = rbacDifferentialMatrixService.buildDifferentialMatrix(state);
    hasVerifiedRbac = Boolean(rbacMatrix && rbacMatrix.rows && rbacMatrix.rows.length > 0);
  } catch {
    hasVerifiedRbac = false;
  }

  const dastExecuted = Boolean(state.owaspDastSummary);
  const owaspPass = dastExecuted && criticalBugs === 0 && criticalDast === 0 && hasVerifiedRbac;
  const owaspScore = !dastExecuted
    ? 0
    : owaspPass
    ? 100
    : Math.max(0, 100 - (criticalBugs + criticalDast) * 35);
  const gate4 = {
    status: owaspPass ? ('PASS' as const) : ('FAIL' as const),
    score: owaspScore,
    evidence: !dastExecuted
      ? 'DAST NOT_RUN: OWASP DAST scan has not been executed on this snapshot.'
      : owaspPass
      ? `0 Critical OWASP vulnerabilities detected (Bugs: ${criticalBugs}, DAST: ${criticalDast}) and multi-persona RBAC differential matrix verified.`
      : `Security Gate Alert: Critical vulnerabilities found (${criticalBugs} bugs, ${criticalDast} DAST) or RBAC unverified.`,
  };

  // 5. Skor Kesiapan Produksi Internal OneSpec (>= 80%) (F-21: Skor Kesiapan Internal)
  const sreScore = sreScorecard.overallSreScore;
  const srePass = sreScore >= 80;
  const gate5 = {
    status: srePass ? ('PASS' as const) : ('FAIL' as const),
    score: sreScore,
    evidence: `Heuristic internal score (not verified production readiness): ${sreScore}% (internal threshold >= 80%, Bus-Factor Index: ${sreScorecard.busFactorEliminationPercent === null ? 'NOT_MEASURED' : `${sreScorecard.busFactorEliminationPercent}%`}, provenance: ${sreScorecard.overallSreProvenance}). External validation evidence is tracked separately.`,
  };

  const allPassed =
    gate1.status === 'PASS' &&
    gate2.status === 'PASS' &&
    gate3.status === 'PASS' &&
    gate4.status === 'PASS' &&
    gate5.status === 'PASS';

  const releaseDecision: 'APPROVED_FOR_PRODUCTION' | 'BLOCKED_BY_QUALITY_GATE' = allPassed
    ? 'APPROVED_FOR_PRODUCTION'
    : 'BLOCKED_BY_QUALITY_GATE';

  const overallQualityScore = Math.round(
    (gate1.score + gate2.score + gate3.score + gate4.score + gate5.score) / 5
  );

  const roiValuation = {
    totalEstimatedSavingsIdr: sreScorecard.manHoursSavedTotal * 350000,
    totalEstimatedSavingsUsd: Math.round((sreScorecard.manHoursSavedTotal * 350000) / 16000),
    totalEngineeringHoursSaved: sreScorecard.manHoursSavedTotal,
    breakdownByRole: sreScorecard.roleHoursSaved,
  };

  let baseUrl = 'http://localhost:3000';
  try {
    const parsed = new URL(requestUrl);
    baseUrl = parsed.origin;
  } catch {}

  const sealContent = {
    projectId,
    appName: state.appName,
    targetUrl: state.targetUrl,
    releaseDecision,
    sreScore,
    overallQualityScore,
    gate1: gate1.status,
    gate2: gate2.status,
    gate3: gate3.status,
    gate4: gate4.status,
    gate5: gate5.status,
    timestamp: new Date().toISOString(),
  };

  const merkleAuditSealHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(sealContent))
    .digest('hex');

  return {
    timestamp: new Date().toISOString(),
    pipelineStandard: 'ONESPEC-ENTERPRISE-CI-GATE-V2 (Mengacu pada ISO/IEC/IEEE 29148 · ISO/IEC/IEEE 29119 · ISO/IEC/IEEE 26514 · OWASP ASVS · Skor Kesiapan Internal OneSpec)',
    projectId,
    projectName: state.appName,
    targetUrl: state.targetUrl,
    releaseDecision,
    exitCode: allPassed ? 0 : 1,
    overallQualityScore,
    sreScore,
    gates: {
      iso29148_RequirementsParity: gate1,
      iso29119_QaPassRate: gate2,
      iso26514_ZeroUndocumentedControls: gate3,
      owasp2023_ZeroCriticalVulnerabilities: gate4,
      oneSpec_InternalReadinessScore: gate5,
    },
    roiValuation,
    merkleAuditSealHash,
    cicdIntegrationSnippet: {
      githubActions: `curl -f -s -X POST "${baseUrl}/api/sdlc/ci-gate" -H "Content-Type: application/json" -d '{"projectId":"${projectId}"}' | jq -e '.releaseDecision == "APPROVED_FOR_PRODUCTION"'`,
      gitlabCi: `curl -f -s "${baseUrl}/api/sdlc/ci-gate?projectId=${projectId}" | grep '"releaseDecision":"APPROVED_FOR_PRODUCTION"'`,
    },
  };
}

export async function GET(request: Request) {
  const auth = getRequestAuth(request, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const scopeOrgId = getTenantScopeOrgId(auth);
  try {
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId');
    const target = resolveTargetState(projectId, scopeOrgId);

    if (!target) {
      return NextResponse.json(
        {
          error: 'No active project state found in Vault.',
          hint: 'Run discovery or specify a valid projectId parameter.',
        },
        { status: 404 }
      );
    }

    const evaluation = evaluateCiGates(target.projectId, target.state, request.url);
    return NextResponse.json(evaluation, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-OneSpec-Release-Decision': evaluation.releaseDecision,
        'X-OneSpec-Audit-Seal': evaluation.merkleAuditSealHash,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Internal CI Gatekeeper evaluation failure.', details: err?.message || String(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = getRequestAuth(request, { requiredPermission: 'RUN_TESTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const scopeOrgId = getTenantScopeOrgId(auth);
  try {
    let body: any = {};
    try {
      body = await request.json();
    } catch {}

    const projectId = body?.projectId || null;
    const target = body?.compiledState
      ? { projectId: projectId || 'inline-eval', state: body.compiledState as CompiledSdlcState }
      : resolveTargetState(projectId, scopeOrgId);

    if (!target) {
      return NextResponse.json(
        {
          error: 'No active project state found in Vault.',
          hint: 'Run discovery or provide a valid projectId in the request body.',
        },
        { status: 404 }
      );
    }

    const evaluation = evaluateCiGates(target.projectId, target.state, request.url);

    // Support strict enforcement via query param ?enforceStatus=true or body { strict: true }
    const { searchParams } = new URL(request.url);
    const isStrict = searchParams.get('enforceStatus') === 'true' || body?.strict === true;

    return NextResponse.json(evaluation, {
      status: isStrict && evaluation.exitCode !== 0 ? 422 : 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-OneSpec-Release-Decision': evaluation.releaseDecision,
        'X-OneSpec-Audit-Seal': evaluation.merkleAuditSealHash,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Internal CI Gatekeeper evaluation failure.', details: err?.message || String(err) },
      { status: 500 }
    );
  }
}

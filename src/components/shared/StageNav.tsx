'use client';

import React, { useState } from 'react';
import {
  FileText,
  GitBranch,
  Layers,
  FileSpreadsheet,
  Globe,
  GitCompare,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Code2,
  Users,
  Share2,
  CheckCircle2,
  Clock,
  RotateCw,
  AlertOctagon,
  AlertCircle,
  CircleDashed,
  ChevronDown,
  ChevronRight,
  Folder,
} from 'lucide-react';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { StepStatus } from '@/types/sdlc';
import { computeExecutionCounts, evaluateReleaseGate } from '@/lib/releaseGate';

export type { StepStatus };

export interface StageNavStepMeta {
  step: number;
  label: string;
  title: string;
  icon: React.ReactNode;
}

export interface StageNavProps {
  activeStep: number;
  onSelectStep: (step: number) => void;
  isStale?: boolean;
  runningStep?: number | null;
  stepStatusOverrides?: Partial<Record<number, StepStatus>>;
  compiledState?: CompiledSdlcState | null;
  locale?: 'en' | 'id';
  // Artifact Explorer props
  showArtifactExplorer?: boolean;
  onToggleArtifactExplorer?: () => void;
  brdMatrixRows?: any[];
  validationRules?: any[];
  onSelectEntity?: (ruleId: string, type: 'BRD' | 'PRD') => void;
}

function hasLiveDbOrStaticSource(state: CompiledSdlcState): boolean {
  if (
    state.dbProvenance === 'LIVE_INTROSPECTION' ||
    state.discoveryResult?.dbProvenance === 'LIVE_INTROSPECTION'
  ) {
    return true;
  }
  const tables = state.databaseTables || state.discoveryResult?.databaseTables || [];
  if (
    tables.some(
      (t) =>
        t.kind === 'PHYSICAL_DB_TABLE' ||
        t.provenance === 'DB_CATALOG_LIVE' ||
        t.provenance === 'ORM_MIGRATION_AST'
    )
  ) {
    return true;
  }
  const mode = state.discoveryResult?.mode;
  if (mode === 'MODE_A_GIT' || mode === 'MODE_B_LOCAL') {
    return true;
  }
  const endpoints = state.discoveryResult?.apiEndpoints || [];
  if (
    endpoints.some((ep) => {
      const cp = (ep.controllerPath || '').trim();
      if (!cp || /^https?:\/\//i.test(cp)) return false;
      if (
        /black-box|tidak tersedia|not available|^form:|live-network|network-xhr|client-bundle|crawler|browser-inferred/i.test(
          cp
        )
      ) {
        return false;
      }
      if (cp === 'routes.ts') return false;
      // Require a real file path or source extension rather than an inferred label.
      return /[\\/]/.test(cp) && /\.(ts|tsx|js|jsx|mjs|cjs|py|go|java|php|rb|cs|kt)$/i.test(cp);
    })
  ) {
    return true;
  }
  return (state as { architectureProvenance?: string }).architectureProvenance === 'STATIC_ANALYSIS';
}

function evaluateBaseStepStatus(step: number, state: CompiledSdlcState): StepStatus {
  switch (step) {
    case 1: {
      // 1 Ingestion: PARTIAL bila hanya crawl tanpa notulen/PRD; COMPLETED bila ada target & (notulen || tanpa notulen)
      const hasTarget = Boolean(
        state.appName || state.targetUrl || state.discoveryResult || state.rawMoMNotes
      );
      if (!hasTarget) return 'NOT_RUN';
      const hasNotes = Boolean(
        state.hasSourceRequirements ||
          (typeof state.rawStakeholderNotes === 'string' && state.rawStakeholderNotes.trim().length > 0) ||
          (typeof state.importedPrdText === 'string' && state.importedPrdText.trim().length > 0)
      );
      const withoutNotes = Boolean(state.withoutNotesConfirmed);
      return hasNotes || withoutNotes ? 'COMPLETED' : 'PARTIAL';
    }

    case 2: {
      // 2 Architecture: PARTIAL bila tabel/AST hanya INFERRED; COMPLETED bila ada sumber STATIC_ANALYSIS / live DB
      const hasArch = Boolean(
        state.deconstructedArchitecture ||
          (state.bpmnXml && state.bpmnXml.length > 0) ||
          (state.databaseTables && state.databaseTables.length > 0) ||
          (state.discoveryResult?.databaseTables && state.discoveryResult.databaseTables.length > 0)
      );
      if (!hasArch) return 'NOT_RUN';
      return hasLiveDbOrStaticSource(state) ? 'COMPLETED' : 'PARTIAL';
    }

    case 3: {
      // 3 Specs: PARTIAL bila semua aturan AS_BUILT/TEMPLATE; COMPLETED bila >=1 STAKEHOLDER_SOURCE disetujui
      const rules = state.brdMatrixRows || [];
      if (rules.length === 0) return 'NOT_RUN';
      const hasApprovedStakeholder = rules.some(
        (r) =>
          (r.origin === 'STAKEHOLDER_SOURCE' || r.provenance === 'SOURCE_REQUIREMENT') &&
          r.approved !== false
      );
      return hasApprovedStakeholder ? 'COMPLETED' : 'PARTIAL';
    }

    case 4: {
      // 4 RTM: COMPLETED only when rows exist, no trace findings are present,
      // and every RTM row is explicitly LINKED (or has both BRD + validation refs).
      const rtm = state.rtmRows || [];
      if (rtm.length === 0) return 'NOT_RUN';
      const findings = state.traceFindings;
      const hasTraceFindings = Array.isArray(findings) && findings.length > 0;
      const hasUnlinkedRow = rtm.some((r) => {
        const row = r as {
          traceStatus?: string;
          brdRef?: string;
          validationRef?: string;
        };
        if (row.traceStatus === 'LINKED') return false;
        if (row.traceStatus !== undefined) return true;
        return !(row.brdRef && row.validationRef);
      });
      return hasTraceFindings || hasUnlinkedRow ? 'PARTIAL' : 'COMPLETED';
    }

    case 5: {
      // 5 Discovery: PARTIAL bila cakupan < ambang (V3-13); COMPLETED bila cakupan >= ambang
      const disc = state.discoveryResult;
      if (!disc) return 'NOT_RUN';
      const coverage = (state as { coverageSummary?: { overallProvenPercent?: number; provenPercent?: number; thresholdPercent?: number } }).coverageSummary;
      const explicitPercent =
        coverage?.overallProvenPercent ??
        coverage?.provenPercent ??
        (disc as { coveragePercent?: number }).coveragePercent;
      const threshold = coverage?.thresholdPercent ?? 60;
      if (typeof explicitPercent === 'number') {
        return explicitPercent >= threshold ? 'COMPLETED' : 'PARTIAL';
      }
      const hasApis = (disc.apiEndpoints || []).length > 0;
      return hasApis && hasLiveDbOrStaticSource(state) ? 'COMPLETED' : 'PARTIAL';
    }

    case 6: {
      // 6 Gap: PARTIAL bila mode baseline; COMPLETED bila ada baseline requirement
      const summary = state.gapAuditSummary;
      const items = state.gapAuditItems || [];
      if (!summary && items.length === 0) return 'NOT_RUN';
      const hasSource =
        summary?.hasSourceRequirements === true && summary?.isZeroDocMode !== true;
      const fallbackHasSource =
        summary?.hasSourceRequirements === undefined &&
        summary?.isZeroDocMode !== true &&
        Boolean(state.hasSourceRequirements);
      return hasSource || fallbackHasSource ? 'COMPLETED' : 'PARTIAL';
    }

    case 7: {
      // 7 Runner: NOT_RUN bila semua NOT_RUN; BLOCKED bila gate NO_GO; PARTIAL bila ada NOT_RUN/SMOKE/WARNING; COMPLETED bila gate GO
      const rtm = state.rtmRows || [];
      const traces = state.executionTraces || [];
      const stages = state.pipelineStages || [];
      if (rtm.length === 0 && traces.length === 0 && stages.length === 0) {
        return 'NOT_RUN';
      }
      if (rtm.length > 0) {
        const counts = computeExecutionCounts(rtm);
        if (counts.executedCount === 0 && traces.length === 0) {
          return 'NOT_RUN';
        }
        const gate = evaluateReleaseGate(rtm);
        if (gate === 'NO_GO') return 'BLOCKED';
        if (gate === 'PRODUCTION_GO') return 'COMPLETED';
        return 'PARTIAL';
      }
      const explicitGate = (state as { releaseGateStatus?: string }).releaseGateStatus;
      if (
        explicitGate === 'NO_GO' ||
        traces.some(
          (t) =>
            t.overallVerdict === 'FAILED' ||
            (t as { status?: string }).status === 'FAILED'
        )
      ) {
        return 'BLOCKED';
      }
      if (explicitGate === 'PRODUCTION_GO') return 'COMPLETED';
      return 'PARTIAL';
    }

    case 8: {
      // 8 GRC: PARTIAL bila kontrol dinilai < berlaku; COMPLETED bila semua berlaku dinilai
      const comp = state.complianceAssessment;
      const risk = state.isoRiskSummary;
      if (!comp && !risk) return 'NOT_RUN';
      if (!comp) return 'PARTIAL';
      const evalCount = (comp as { evaluatedApplicableCount?: number }).evaluatedApplicableCount;
      const appCount = (comp as { totalApplicableCount?: number }).totalApplicableCount;
      if (
        typeof evalCount === 'number' &&
        typeof appCount === 'number' &&
        appCount > 0 &&
        evalCount < appCount
      ) {
        return 'PARTIAL';
      }
      const controls = comp.controls || [];
      if (controls.length > 0) {
        const statuses = controls.map((c) => c.evidenceStatus as string);
        if (statuses.some((st) => st === 'NON_COMPLIANT' || st === 'ACTION_REQUIRED')) {
          return 'BLOCKED';
        }
        if (statuses.some((st) => st !== 'VERIFIED_COMPLIANT')) return 'PARTIAL';
        return 'COMPLETED';
      }
      const scorecard = comp.scorecard;
      if (!scorecard) return 'PARTIAL';
      if ((scorecard.nonCompliantCount ?? 0) > 0) return 'BLOCKED';
      const total = scorecard.totalControlsAudited ?? 0;
      const compliant = scorecard.compliantCount ?? 0;
      const partial = scorecard.partiallySatisfiedCount ?? 0;
      if (total > 0 && compliant + partial < total) return 'PARTIAL';
      return total > 0 && compliant >= total && partial === 0 ? 'COMPLETED' : 'PARTIAL';
    }

    case 9: {
      // 9 DAST: 0/10 -> NOT_RUN; ada temuan high/critical terbuka -> BLOCKED; diuji >= 8 & 0 high/crit -> COMPLETED; else PARTIAL
      const dast = state.owaspDastSummary;
      if (!dast) return 'NOT_RUN';
      const findings = dast.findings || [];
      const testedCount =
        typeof dast.testedVectorsCount === 'number'
          ? dast.testedVectorsCount
          : findings.filter(
              (f) => f.provenance === 'OBSERVED_PROBE' || (f.status && f.status !== 'NOT_TESTED')
            ).length;
      if (testedCount === 0) return 'NOT_RUN';
      const openHighCritical =
        (dast.vulnerabilitiesCount?.critical ?? 0) +
        (dast.vulnerabilitiesCount?.high ?? 0) +
        findings.filter(
          (f) =>
            (f.severity === 'CRITICAL' || f.severity === 'HIGH') &&
            f.status === 'POTENTIAL_RISK'
        ).length;
      if (openHighCritical > 0) return 'BLOCKED';
      if (testedCount >= 8) return 'COMPLETED';
      return 'PARTIAL';
    }

    case 10: {
      // 10 SMT: invarian violated -> BLOCKED; !z3Installed -> PARTIAL; semua solved -> COMPLETED
      const smt = state.smtVerificationSummary;
      if (!smt) return 'NOT_RUN';
      const invariants = smt.invariants || [];
      const violatedCount =
        typeof smt.violatedCount === 'number'
          ? smt.violatedCount
          : invariants.filter(
              (inv) => inv.solverVerdict === 'INVARIANT_VIOLATED' || inv.solverSatisfiability === 'SAT'
            ).length;
      if (violatedCount > 0) return 'BLOCKED';
      if (!smt.z3Installed) return 'PARTIAL';
      const total =
        typeof smt.totalInvariants === 'number' ? smt.totalInvariants : invariants.length;
      const proven =
        typeof smt.provenCount === 'number'
          ? smt.provenCount
          : invariants.filter(
              (inv) => inv.solverVerdict === 'PROVEN_CORRECT' || inv.solverSatisfiability === 'UNSAT'
            ).length;
      const hasUnsolved = invariants.some(
        (inv) => inv.solverSatisfiability === 'NOT_SOLVED' || inv.solverVerdict === 'SPEC_GENERATED'
      );
      return total > 0 && !hasUnsolved && proven >= total ? 'COMPLETED' : 'PARTIAL';
    }

    case 11: {
      // 11 Review: ada CHALLENGE -> BLOCKED; konsensus -> COMPLETED
      const delphi = state.delphiConsensusSummary;
      if (!delphi) return 'NOT_RUN';
      const rounds = delphi.rounds || [];
      const finalRound = rounds.length > 0 ? rounds[rounds.length - 1] : undefined;
      const hasFinalChallenge = Boolean(
        finalRound?.entries?.some((e) => e.stance === 'CHALLENGE')
      );
      const hasChallengedSeal = (delphi.signOffSeals || []).some(
        (seal) => seal.status === 'CHALLENGED_UNRESOLVED'
      );
      const verdict = delphi.clearanceVerdict;
      if (
        verdict === 'NOT_CONSENSUS' ||
        verdict === 'VETOED' ||
        hasFinalChallenge ||
        hasChallengedSeal
      ) {
        return 'BLOCKED';
      }
      if (
        verdict === 'UNANIMOUS_APPROVE' ||
        verdict === 'UNANIMOUSLY_APPROVED' ||
        verdict === 'CONDITIONAL' ||
        verdict === 'APPROVED_WITH_CONDITIONS' ||
        (delphi as { consensusReached?: boolean }).consensusReached === true
      ) {
        return 'COMPLETED';
      }
      return 'PARTIAL';
    }

    case 12: {
      // 12 Summary: gate NO_GO -> BLOCKED; gate GO & sign-off -> COMPLETED
      const rtm = state.rtmRows || [];
      const gate =
        rtm.length > 0
          ? evaluateReleaseGate(rtm)
          : (state as { releaseGateStatus?: string }).releaseGateStatus;
      if (gate === 'NO_GO') return 'BLOCKED';
      if (!state.releaseSignOff && !state.knowledgeGraphSummary) return 'NOT_RUN';
      if (gate === 'PRODUCTION_GO' && Boolean(state.releaseSignOff)) return 'COMPLETED';
      return 'PARTIAL';
    }

    default:
      return 'NOT_RUN';
  }
}

export function computeStepStatus(
  step: number,
  compiledState?: CompiledSdlcState | null,
  isStale: boolean = false,
  runningStep: number | null = null,
  overrides?: Partial<Record<number, StepStatus>>
): StepStatus {
  if (overrides && overrides[step]) {
    return overrides[step]!;
  }
  if (runningStep === step) {
    return 'RUNNING';
  }
  if (!compiledState) {
    return 'NOT_RUN';
  }

  const baseStatus = evaluateBaseStepStatus(step, compiledState);
  if (baseStatus === 'NOT_RUN') {
    return 'NOT_RUN';
  }
  if (isStale) {
    return 'STALE';
  }
  return baseStatus;
}

export function StageNav({
  activeStep,
  onSelectStep,
  isStale = false,
  runningStep = null,
  stepStatusOverrides,
  compiledState = null,
  locale = 'id',
  showArtifactExplorer = false,
  onToggleArtifactExplorer,
  brdMatrixRows = [],
  validationRules = [],
  onSelectEntity,
}: StageNavProps) {
  const isId = locale === 'id';

  // State to toggle stages collapse
  const [openStages, setOpenStages] = useState<Record<string, boolean>>({
    stage1: true,
    stage2: true,
    stage3: true,
    stage4: true,
    stage5: true,
  });

  const toggleStage = (stageKey: string) => {
    setOpenStages((prev) => ({ ...prev, [stageKey]: !prev[stageKey] }));
  };

  // 5 Stages definition mapping 12 steps (T-23 / U-03)
  const stages = [
    {
      key: 'stage1',
      stageNumber: 1,
      title: isId ? '1. Sumber' : '1. Source',
      steps: [
        {
          step: 1,
          label: '01. Ingestion Hub',
          title: '01. Project Source & Ingestion Hub',
          icon: <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
      ],
    },
    {
      key: 'stage2',
      stageNumber: 2,
      title: isId ? '2. Kebutuhan' : '2. Requirements',
      steps: [
        {
          step: 3,
          label: '03. Normative Specs',
          title: '03. Normative Specifications (ISO 29148)',
          icon: <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
      ],
    },
    {
      key: 'stage3',
      stageNumber: 3,
      title: isId ? '3. Sistem' : '3. System Architecture',
      steps: [
        {
          step: 2,
          label: '02. Architecture & BPMN',
          title: '02. Architecture & BPMN/DFD (IEEE 1016)',
          icon: <GitBranch className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 5,
          label: '05. Auto-Discovery',
          title: '05. Quad-Modal Technical Auto-Discovery',
          icon: <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
      ],
    },
    {
      key: 'stage4',
      stageNumber: 4,
      title: isId ? '4. Verifikasi' : '4. Verification & QA',
      steps: [
        {
          step: 4,
          label: '04. QA Workbook',
          title: '04. QA Workbook & Traceability (ISO 29119)',
          icon: <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 6,
          label: '06. Gap Audit',
          title: '06. Spec-to-Code Gap Audit',
          icon: <GitCompare className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 7,
          label: '07. Live Runner',
          title: '07. Live Runner & Bottlenecks',
          icon: <Activity className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 9,
          label: '09. DAST Prober',
          title: '09. OWASP API Top 10 DAST',
          icon: <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 10,
          label: '10. SMT Z3 Proofs',
          title: '10. SMT Z3 Formal Proofs',
          icon: <Code2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
      ],
    },
    {
      key: 'stage5',
      stageNumber: 5,
      title: isId ? '5. Keputusan' : '5. Decisions & Release',
      steps: [
        {
          step: 8,
          label: '08. GRC & Risk Vault',
          title: '08. Enterprise GRC, ISO 31000 & Merkle Vault',
          icon: <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 11,
          label: '11. Delphi ARB',
          title: '11. Delphi ARB Consensus',
          icon: <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
        {
          step: 12,
          label: '12. Executive Summary',
          title: '12. Executive Summary & Graph',
          icon: <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />,
        },
      ],
    },
  ];

  const renderStatusBadge = (status: StepStatus, step: number) => {
    switch (status) {
      case 'COMPLETED':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="COMPLETED"
            className="flex items-center gap-1 text-emerald-400/90 font-medium text-[10.5px] shrink-0"
            title={isId ? 'Selesai dijalankan' : 'Completed'}
          >
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>{isId ? 'Selesai' : 'Completed'}</span>
          </span>
        );
      case 'PARTIAL':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="PARTIAL"
            className="flex items-center gap-1 text-amber-400/90 font-medium text-[10.5px] shrink-0"
            title={isId ? 'Sebagian selesai / perlu kelengkapan sumber' : 'Partial coverage / missing source or verification'}
          >
            <AlertCircle className="w-3 h-3 text-amber-400 shrink-0" />
            <span>{isId ? 'Parsial' : 'Partial'}</span>
          </span>
        );
      case 'STALE':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="STALE"
            className="flex items-center gap-1 text-amber-300 font-semibold text-[10.5px] shrink-0 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30"
            title={isId ? 'Data basi (stale) dari build mesin lama' : 'Stale cached data from previous build'}
          >
            <Clock className="w-3 h-3 text-amber-400 shrink-0" />
            <span>{isId ? 'Basi' : 'Stale'}</span>
          </span>
        );
      case 'RUNNING':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="RUNNING"
            className="flex items-center gap-1 text-sky-400 font-medium text-[10.5px] shrink-0"
            title={isId ? 'Sedang berjalan...' : 'Running...'}
          >
            <RotateCw className="w-3 h-3 text-sky-400 animate-spin shrink-0" />
            <span>{isId ? 'Berjalan' : 'Running'}</span>
          </span>
        );
      case 'BLOCKED':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="BLOCKED"
            className="flex items-center gap-1 text-rose-300 font-semibold text-[10.5px] shrink-0 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/30"
            title={isId ? 'Terblokir oleh gate rilis / kegagalan pengujian' : 'Blocked by release gate or test failure'}
          >
            <AlertOctagon className="w-3 h-3 text-rose-400 shrink-0" />
            <span>{isId ? 'Terblokir' : 'Blocked'}</span>
          </span>
        );
      case 'NOT_RUN':
      default:
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="NOT_RUN"
            className="flex items-center gap-1 text-zinc-400 text-[10.5px] shrink-0"
            title={isId ? 'Belum dijalankan' : 'Not run'}
          >
            <CircleDashed className="w-3 h-3 text-zinc-400 shrink-0" />
            <span>{isId ? 'Belum' : 'Not Run'}</span>
          </span>
        );
    }
  };

  return (
    <aside
      data-testid="stage-nav-sidebar"
      className="w-[264px] min-w-[264px] max-w-[264px] bg-[#0B0D11] border-r border-white/[0.08] flex flex-col justify-between overflow-y-auto select-none shrink-0"
    >
      {/* Stepper Navigation: 5 Stages (T-23 / U-03, U-06) */}
      <div className="py-3 space-y-3">
        {stages.map((stage) => {
          const isOpen = openStages[stage.key] !== false;
          const stepStatuses = stage.steps.map((s) =>
            computeStepStatus(
              s.step,
              compiledState,
              isStale,
              runningStep,
              stepStatusOverrides
            )
          );
          const completedCount = stepStatuses.filter((st) => st === 'COMPLETED').length;
          const partialCount = stepStatuses.filter((st) => st === 'PARTIAL').length;
          const blockedCount = stepStatuses.filter((st) => st === 'BLOCKED').length;

          return (
            <div key={stage.key} className="space-y-1">
              {/* Stage Header */}
              <button
                type="button"
                onClick={() => toggleStage(stage.key)}
                className="w-full px-2.5 py-1 flex items-center justify-between gap-1.5 text-[10.5px] font-sans font-semibold text-zinc-400 hover:text-zinc-200 uppercase tracking-tight text-left transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                  {isOpen ? (
                    <ChevronDown className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300 transition-transform shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300 transition-transform shrink-0" />
                  )}
                  <span className="truncate">{stage.title}</span>
                </div>
                <span
                  data-testid={`stage-summary-${stage.key}`}
                  className="flex items-center gap-1 text-[10.5px] font-mono tabular-nums shrink-0 whitespace-nowrap"
                  title={
                    isId
                      ? `Selesai: ${completedCount} · Parsial: ${partialCount} · Terblokir: ${blockedCount}`
                      : `Completed: ${completedCount} · Partial: ${partialCount} · Blocked: ${blockedCount}`
                  }
                >
                  <span className={`inline-flex items-center gap-0.5 ${completedCount === 0 ? 'text-zinc-400' : 'text-emerald-400'}`}>
                    <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                    {completedCount}
                  </span>
                  <span className="text-zinc-400">/</span>
                  <span className={`inline-flex items-center gap-0.5 ${partialCount === 0 ? 'text-zinc-400' : 'text-amber-400'}`}>
                    <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                    {partialCount}
                  </span>
                  <span className="text-zinc-400">/</span>
                  <span className={`inline-flex items-center gap-0.5 ${blockedCount === 0 ? 'text-zinc-400' : 'text-rose-400'}`}>
                    <AlertOctagon className="w-2.5 h-2.5 shrink-0" />
                    {blockedCount}
                  </span>
                </span>
              </button>

              {/* Sub-Items (Steps in this stage) */}
              {isOpen && (
                <nav className="space-y-0.5 px-2">
                  {stage.steps.map((item) => {
                    const status = computeStepStatus(
                      item.step,
                      compiledState,
                      isStale,
                      runningStep,
                      stepStatusOverrides
                    );
                    const isActive = activeStep === item.step;

                    return (
                      <button
                        key={item.step}
                        type="button"
                        data-testid={`stage-step-btn-${item.step}`}
                        title={item.title}
                        onClick={() => onSelectStep(item.step)}
                        className={`w-full min-h-[34px] px-2.5 flex items-center justify-between gap-1.5 rounded-md text-xs font-sans transition-colors text-left cursor-pointer ${
                          isActive
                            ? 'bg-blue-500/[0.10] text-white font-medium border-l-2 border-l-blue-500 shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] border-l-2 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate min-w-0">
                          <span
                            className={
                              isActive ? 'text-blue-400' : 'text-zinc-400'
                            }
                          >
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </div>
                        {renderStatusBadge(status, item.step)}
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom: Collapsible Artifact Explorer */}
      <div className="border-t border-white/[0.07] p-2 bg-[#090A0D]/50 shrink-0">
        <button
          type="button"
          onClick={onToggleArtifactExplorer}
          className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-sans text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] rounded-[3px] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <Folder className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} />
            <span>{isId ? 'Penjelajah Artefak' : 'Artifact Explorer'}</span>
          </div>
          {showArtifactExplorer ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>

        {showArtifactExplorer && (
          <div className="max-h-[160px] overflow-y-auto pt-1.5 space-y-1 text-xs font-sans">
            <div className="px-2 py-0.5 text-zinc-400 text-xs uppercase font-bold">
              {isId ? 'Aturan Bisnis:' : 'Business Rules:'}
            </div>
            {brdMatrixRows.slice(0, 10).map((r) => (
              <button
                key={r.ruleId}
                type="button"
                onClick={() => onSelectEntity?.(r.ruleId, 'BRD')}
                className="w-full px-2 py-0.5 text-left truncate text-zinc-400 hover:text-blue-400 hover:bg-[#16191F] rounded-[2px]"
              >
                {r.ruleId} — {r.category}
              </button>
            ))}
            <div className="px-2 pt-1 pb-0.5 text-zinc-400 text-xs uppercase font-bold">
              {isId ? 'Kontrak Validasi:' : 'Validation Rules:'}
            </div>
            {validationRules.slice(0, 10).map((v) => (
              <button
                key={v.ruleId}
                type="button"
                onClick={() => onSelectEntity?.(v.ruleId, 'PRD')}
                className="w-full px-2 py-0.5 text-left truncate text-zinc-400 hover:text-blue-400 hover:bg-[#16191F] rounded-[2px]"
              >
                {v.ruleId} — {v.fieldName}
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

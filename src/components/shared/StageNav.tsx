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
  CircleDashed,
  ChevronDown,
  ChevronRight,
  Folder,
} from 'lucide-react';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';

export type StepStatus = 'NOT_RUN' | 'RUNNING' | 'COMPLETED' | 'STALE' | 'BLOCKED';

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

  // Check if step has data
  let hasData = false;
  let isBlocked = false;

  if (compiledState) {
    switch (step) {
      case 1:
        hasData = Boolean(
          compiledState.appName ||
            compiledState.discoveryResult ||
            (compiledState as any).rawMoMNotes
        );
        break;
      case 2:
        hasData = Boolean(
          compiledState.deconstructedArchitecture ||
            (compiledState.bpmnXml && compiledState.bpmnXml.length > 0)
        );
        break;
      case 3:
        hasData = Boolean(
          compiledState.brdMatrixRows && compiledState.brdMatrixRows.length > 0
        );
        break;
      case 4:
        hasData = Boolean(
          compiledState.rtmRows && compiledState.rtmRows.length > 0
        );
        break;
      case 5:
        hasData = Boolean(compiledState.discoveryResult);
        break;
      case 6:
        hasData = Boolean(
          compiledState.gapAuditSummary ||
            (compiledState.gapAuditItems && compiledState.gapAuditItems.length > 0)
        );
        break;
      case 7:
        hasData = Boolean(
          (compiledState.executionTraces && compiledState.executionTraces.length > 0) ||
            (compiledState.pipelineStages && compiledState.pipelineStages.length > 0)
        );
        break;
      case 8:
        hasData = Boolean(
          compiledState.complianceAssessment || compiledState.isoRiskSummary
        );
        break;
      case 9:
        hasData = Boolean(compiledState.owaspDastSummary);
        break;
      case 10:
        hasData = Boolean(compiledState.smtVerificationSummary);
        break;
      case 11:
        hasData = Boolean(compiledState.delphiConsensusSummary);
        break;
      case 12:
        hasData = Boolean(
          compiledState.releaseSignOff || compiledState.knowledgeGraphSummary
        );
        break;
    }
  }

  if (isBlocked) {
    return 'BLOCKED';
  }
  if (hasData) {
    return isStale ? 'STALE' : 'COMPLETED';
  }
  return 'NOT_RUN';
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
            className="flex items-center gap-1 text-emerald-400 font-medium text-xs shrink-0"
            title={isId ? 'Selesai dijalankan' : 'Completed'}
          >
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="hidden min-[1400px]:inline">{isId ? 'Selesai' : 'Completed'}</span>
          </span>
        );
      case 'STALE':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="STALE"
            className="flex items-center gap-1 text-amber-400 font-semibold text-xs shrink-0 bg-amber-500/10 px-1 py-0.2 rounded border border-amber-500/30"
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
            className="flex items-center gap-1 text-sky-400 font-medium text-xs shrink-0"
            title={isId ? 'Sedang berjalan...' : 'Running...'}
          >
            <RotateCw className="w-3 h-3 text-sky-400 animate-spin shrink-0" />
            <span className="hidden min-[1400px]:inline">{isId ? 'Berjalan' : 'Running'}</span>
          </span>
        );
      case 'BLOCKED':
        return (
          <span
            data-testid={`step-status-${step}`}
            data-status="BLOCKED"
            className="flex items-center gap-1 text-rose-400 font-semibold text-xs shrink-0 bg-rose-500/10 px-1 py-0.2 rounded border border-rose-500/30"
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
            className="flex items-center gap-1 text-zinc-500 text-xs shrink-0"
            title={isId ? 'Belum dijalankan' : 'Not run'}
          >
            <CircleDashed className="w-3 h-3 text-zinc-500 shrink-0" />
            <span className="hidden min-[1400px]:inline">{isId ? 'Belum' : 'Not Run'}</span>
          </span>
        );
    }
  };

  return (
    <aside
      data-testid="stage-nav-sidebar"
      className="w-[252px] min-w-[252px] max-w-[252px] bg-[#101217] border-r border-white/[0.07] flex flex-col justify-between overflow-y-auto select-none shrink-0"
    >
      {/* Stepper Navigation: 5 Stages (T-23 / U-03, U-06) */}
      <div className="py-2 space-y-2">
        {stages.map((stage) => {
          const isOpen = openStages[stage.key] !== false;
          const completedCount = stage.steps.filter((s) => {
            const st = computeStepStatus(
              s.step,
              compiledState,
              isStale,
              runningStep,
              stepStatusOverrides
            );
            return st === 'COMPLETED';
          }).length;

          return (
            <div key={stage.key} className="space-y-0.5">
              {/* Stage Header */}
              <button
                type="button"
                onClick={() => toggleStage(stage.key)}
                className="w-full px-3 py-1 flex items-center justify-between text-xs font-mono font-semibold text-zinc-300 hover:text-white uppercase tracking-wider text-left transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-1.5">
                  {isOpen ? (
                    <ChevronDown className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300 transition-transform" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-zinc-500 group-hover:text-zinc-300 transition-transform" />
                  )}
                  <span>{stage.title}</span>
                </div>
                <span className="text-zinc-500 text-xs font-mono tabular-nums">
                  {completedCount}/{stage.steps.length}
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
                        className={`w-full min-h-[34px] px-2 flex items-center justify-between gap-1.5 rounded-[4px] text-xs font-sans transition-colors text-left cursor-pointer ${
                          isActive
                            ? 'bg-white/[0.08] text-white font-semibold border-l-2 border-l-blue-500 shadow-sm'
                            : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] border-l-2 border-l-transparent'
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
          <div className="max-h-[160px] overflow-y-auto pt-1.5 space-y-1 text-xs font-mono">
            <div className="px-2 py-0.5 text-zinc-500 text-xs uppercase font-bold">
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
            <div className="px-2 pt-1 pb-0.5 text-zinc-500 text-xs uppercase font-bold">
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

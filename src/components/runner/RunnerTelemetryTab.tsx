'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  Node,
  Edge,
  Position,
  Handle,
  NodeProps,
  MarkerType,
  applyNodeChanges,
  applyEdgeChanges,
  NodeChange,
  EdgeChange,
  type ReactFlowInstance,
} from '@xyflow/react';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Search,
  Download,
  AlertTriangle,
  AlertOctagon,
  MousePointer,
  Network,
  FileCode,
  Database,
  Smartphone,
  Cpu,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import type {
  ExecutionPipelineStage,
  TestSuiteExecutionTrace,
  PipelineStageType,
  K6MetricSummary,
  FunctionalTestCaseResult,
} from '@/types/sdlc';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { MetricValue } from '@/components/ui/MetricValue';
import { useStudioLocale, ID_COPY } from '@/lib/i18n';
import { computeExecutionCounts, evaluateReleaseGate, type ReleaseGateStatus } from '@/lib/releaseGate';
import type { Measured, Provenance } from '@/types/provenance';
import type { Engine5GuardrailsReport } from '@/services/liveMultiToolExecutorService';

export interface PipelineStageNodeData {
  stage: ExecutionPipelineStage;
  isActiveRunning: boolean;
  k6P95LatencyMs: number;
  onSelect: (stage: ExecutionPipelineStage) => void;
}

// Custom Node for the 4-Stage Execution Pipeline
export function PipelineStageNode({ data, selected }: NodeProps) {
  const stageData = data as unknown as PipelineStageNodeData;
  const stage = stageData.stage;
  const isActiveRunning = stageData.isActiveRunning;
  const k6Latency = stageData.k6P95LatencyMs;

  if (!stage) return null;

  const isBottleneck = stage.status === 'BOTTLENECK';
  const isElevated = stage.status === 'ELEVATED';

  const getStatusBorder = () => {
    if (selected) return 'border-[#3B82F6] ring-1 ring-[#3B82F6]';
    if (isActiveRunning) return 'border-[#F59E0B] ring-1 ring-[#F59E0B] animate-pulse';
    if (isBottleneck) return 'border-[#EF4444] bg-[#EF4444]/5';
    if (isElevated) return 'border-[#F59E0B] bg-[#F59E0B]/5';
    return 'border-[#22262E] hover:border-[#3B82F6]/60 bg-[#16191F]';
  };

  const getStageIcon = (type: PipelineStageType) => {
    switch (type) {
      case 'UI_ACTION':
        return <MousePointer className="h-3 w-3 text-[#3B82F6]" />;
      case 'API_GATEWAY':
        return <Network className="h-3 w-3 text-[#10B981]" />;
      case 'SERVICE_LOGIC':
        return <FileCode className="h-3 w-3 text-[#60A5FA]" />;
      case 'DATABASE_QUERY':
        return <Database className="h-3 w-3 text-[#F59E0B]" />;
      default:
        return <Activity className="h-3 w-3 text-[#A1A1A1]" />;
    }
  };

  return (
    <div
      onClick={() => stageData.onSelect(stage)}
      className={`min-w-[280px] max-w-[320px] rounded-[3px] border p-2.5 transition-all cursor-pointer font-mono text-xs ${getStatusBorder()}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-[#3B82F6] !w-2 !h-2 !border-none !-left-1"
      />

      <div className="flex flex-col space-y-1.5">
        <div className="flex items-center justify-between gap-1 border-b border-[#22262E] pb-1">
          <div className="flex items-center gap-1.5">
            {getStageIcon(stage.stageType)}
            <span className="font-bold text-[#EDEDED] truncate max-w-[170px]">{stage.label}</span>
          </div>

          <span
            className={`px-1.5 py-0.2 rounded-[2px] text-xs font-bold uppercase tracking-wider ${
              isBottleneck
                ? 'bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/40'
                : isElevated
                ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/40'
                : 'bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/40'
            }`}
          >
            {isBottleneck ? 'Bottleneck' : isElevated ? 'Elevated' : 'Nominal'}
          </span>
        </div>

        <div className="flex items-center justify-between text-[#A1A1A1] text-xs">
          <span>Single TTFB:</span>
          <span className="tabular-nums font-bold text-[#EDEDED]">{stage.latencyMs}ms</span>
          <span className="text-[#52525B]">|</span>
          <span>Load p(95):</span>
          <span
            className={`tabular-nums font-bold ${
              k6Latency > 200 ? 'text-[#EF4444]' : 'text-[#10B981]'
            }`}
          >
            {k6Latency}ms
          </span>
        </div>

        {stage.inputPayload && (
          <div className="pt-1 border-t border-[#22262E]/60 text-xs">
            <div className="text-[#94A3B8] flex items-center justify-between">
              <span>Input:</span>
              <span className="text-[#CBD5E1] truncate max-w-[190px]">{stage.inputPayload}</span>
            </div>
          </div>
        )}

        {isBottleneck && (
          <div className="mt-1 p-1.5 bg-[#EF4444]/15 border border-[#EF4444]/40 rounded-[2px] text-[#EF4444] text-xs flex items-center gap-1.5">
            <AlertOctagon className="h-3 w-3 shrink-0" />
            <div className="truncate">
              <strong>{stage.latencyMs}ms (&gt; 200ms SLA):</strong> {stage.rootCause?.summary || 'Elevated query latency'}
            </div>
          </div>
        )}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!bg-[#3B82F6] !w-2 !h-2 !border-none !-right-1"
      />
    </div>
  );
}

const nodeTypes = {
  pipelineStageNode: PipelineStageNode,
};

export interface RunnerTelemetryTabProps {
  isId: boolean;
  functionalResults: FunctionalTestCaseResult[];
  passedCount: number;
  warningCount: number;
  failedCount: number;
  executedCount?: number;
  notRunCount?: number;
  smokeOnlyCount?: number;
  passRatePercent?: number;
  executionCoveragePercent?: number;
  releaseGateVerdict?: ReleaseGateStatus;
  totalCases: number;
  isK6Probe: boolean;
  k6Metrics?: K6MetricSummary | null;
  selectedVus: number;
  selectedDuration: number;
  e1?: any;
  e2?: any;
  e3?: any;
  g5?: Engine5GuardrailsReport | null;
  epCount: number;
  visualParityPercent: number | null;
  e3ShiftedPins: number | null;
  activeTrace?: TestSuiteExecutionTrace | null;
  pipelineViewMode: 'CARDS' | 'CANVAS';
  setPipelineViewMode: (mode: 'CARDS' | 'CANVAS') => void;
  effectiveTargetUrl: string;
  handleDownloadMigrationSql: () => void;
  isRunningAll: boolean;
  activeRunningStageIndex: number;
  onSelectStage: (stage: ExecutionPipelineStage, trace: TestSuiteExecutionTrace) => void;
  activeProjectId?: string;
  onApproveVisualBaseline?: (routePath: string, currentAssetUrl: string) => Promise<void> | void;
}

export function RunnerTelemetryTab({
  isId,
  functionalResults,
  passedCount,
  warningCount,
  failedCount,
  executedCount,
  notRunCount,
  smokeOnlyCount,
  passRatePercent,
  executionCoveragePercent,
  releaseGateVerdict,
  totalCases,
  isK6Probe,
  k6Metrics,
  selectedVus,
  selectedDuration,
  e1,
  e2,
  e3,
  g5,
  epCount,
  visualParityPercent,
  e3ShiftedPins,
  activeTrace,
  pipelineViewMode,
  setPipelineViewMode,
  effectiveTargetUrl,
  handleDownloadMigrationSql,
  isRunningAll,
  activeRunningStageIndex,
  onSelectStage,
  activeProjectId,
  onApproveVisualBaseline,
}: RunnerTelemetryTabProps) {
  const { locale, copy } = useStudioLocale();
  const activeCopy = locale === 'id' ? copy : isId ? ID_COPY : copy;
  const [approvingRoute, setApprovingRoute] = useState<string | null>(null);
  const computedCounts = useMemo(() => computeExecutionCounts(functionalResults), [functionalResults]);
  const effectiveExecutedCount = executedCount ?? computedCounts.executedCount;
  const effectiveNotRunCount = notRunCount ?? computedCounts.notRunCount;
  const effectiveSmokeOnlyCount = smokeOnlyCount ?? computedCounts.smokeOnlyCount;
  const effectiveBottleneckCount = computedCounts.bottleneckCount;
  const effectivePassRatePercent = passRatePercent ?? computedCounts.passRatePercent;
  const effectiveExecutionCoveragePercent = executionCoveragePercent ?? computedCounts.executionCoveragePercent;
  const effectiveGateVerdict = releaseGateVerdict ?? evaluateReleaseGate(functionalResults);

  const hasMeasuredK6 = k6Metrics?.provenance === 'MEASURED_K6' || isK6Probe;
  const k6Prov: Provenance = hasMeasuredK6
    ? k6Metrics?.provenance === 'MEASURED_K6'
      ? 'MEASURED_K6'
      : 'MEASURED_HTTP_PROBE'
    : 'NOT_RUN';

  const throughputMetric: Measured<number> = {
    value: hasMeasuredK6 && k6Metrics ? k6Metrics.throughputRps : null,
    unit: 'req/s',
    provenance: k6Prov,
  };
  const p95Metric: Measured<number> = {
    value: hasMeasuredK6 && k6Metrics ? k6Metrics.latency.p95 : null,
    unit: 'ms',
    provenance: k6Prov,
  };
  const errorRateMetric: Measured<number> = {
    value: hasMeasuredK6 && k6Metrics ? k6Metrics.errorRatePercent : null,
    unit: '%',
    provenance: k6Prov,
  };

  // Real pipeline stages — Database Query Plan stage only shown when genuine explainPlan exists
  const realStages = useMemo(() => {
    const stages = activeTrace?.stages || [];
    return stages.filter((s) => s.stageType !== 'DATABASE_QUERY' || Boolean(s.rootCause?.explainPlan));
  }, [activeTrace]);

  // Assertions Table Filter & Search State
  const [testFilter, setTestFilter] = useState<'ALL' | 'PASSED' | 'NOT_RUN' | 'BOTTLENECK' | 'FAILED'>('ALL');
  const [testSearch, setTestSearch] = useState<string>('');
  const [expandedTestId, setExpandedTestId] = useState<string | null>('TC-008');

  // ReactFlow Nodes & Edges Setup
  const initialNodes: Node[] = useMemo(() => {
    return realStages.map((stg, index) => ({
      id: stg.id,
      type: 'pipelineStageNode',
      position: { x: index * 315 + 16, y: 24 },
      data: {
        stage: stg,
        isActiveRunning: isRunningAll && activeRunningStageIndex === index,
        k6P95LatencyMs: hasMeasuredK6 && k6Metrics && index === 3 ? k6Metrics.latency.p95 : stg.latencyMs,
        onSelect: (s: ExecutionPipelineStage) => {
          if (activeTrace) onSelectStage(s, activeTrace);
        },
      },
    }));
  }, [realStages, activeTrace, isRunningAll, activeRunningStageIndex, onSelectStage, hasMeasuredK6, k6Metrics]);

  const initialEdges: Edge[] = useMemo(() => {
    const eds: Edge[] = [];
    for (let i = 0; i < realStages.length - 1; i++) {
      const source = realStages[i];
      const target = realStages[i + 1];
      const isBottleneckNext = target.status === 'BOTTLENECK';

      eds.push({
        id: `e-${source.id}-${target.id}`,
        source: source.id,
        target: target.id,
        type: 'smoothstep',
        animated: isRunningAll || isBottleneckNext,
        style: {
          stroke: isBottleneckNext ? '#EF4444' : '#3B82F6',
          strokeWidth: 2,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isBottleneckNext ? '#EF4444' : '#3B82F6',
        },
      });
    }
    return eds;
  }, [realStages, isRunningAll]);

  const [nodes, setNodes] = useState<Node[]>(initialNodes);
  const [edges, setEdges] = useState<Edge[]>(initialEdges);
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const flowWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNodes(initialNodes);
    setEdges(initialEdges);
    const timer = setTimeout(() => {
      rfInstanceRef.current?.fitView({ padding: 0.14, duration: 150 });
    }, 50);
    return () => clearTimeout(timer);
  }, [initialNodes, initialEdges]);

  useEffect(() => {
    const el = flowWrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      rfInstanceRef.current?.fitView({ padding: 0.14 });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pipelineViewMode]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => setNodes((nds) => applyNodeChanges(changes, nds)),
    []
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    []
  );

  // Filtered Test Cases for Assertions Table
  const filteredFunctionalResults = useMemo(() => {
    return functionalResults.filter((t) => {
      if (testFilter === 'PASSED' && t.verdict !== 'PASSED') return false;
      if (testFilter === 'NOT_RUN' && t.verdict !== 'NOT_RUN') return false;
      if (testFilter === 'BOTTLENECK' && t.verdict !== 'BOTTLENECK') return false;
      if (testFilter === 'FAILED' && t.verdict !== 'FAILED') return false;
      if (testSearch.trim()) {
        const q = testSearch.toLowerCase();
        return (
          t.testId.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          (t.moduleName && t.moduleName.toLowerCase().includes(q)) ||
          (t.ruleRef && t.ruleRef.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [functionalResults, testFilter, testSearch]);

  return (
    <div className="flex-1 flex flex-col space-y-2 overflow-hidden min-h-0">
      {/* Executive 5-KPI 1-Row Hairline Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px bg-white/[0.07] border border-white/[0.07] rounded-lg overflow-hidden shrink-0 max-h-[64px]">
        {/* KPI 1: E2E & API ASSERTIONS */}
        <div className="py-2.5 px-3.5 bg-[#101217] flex flex-col justify-center min-h-[56px] max-h-[64px]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>{isId ? 'Asersi Lulus' : 'Assertions Passed'}</span>
            <EvidenceChip provenance={effectiveExecutedCount > 0 ? 'MEASURED_PLAYWRIGHT' : 'NOT_RUN'} />
          </div>
          <div className="text-base font-semibold font-mono tabular-nums text-zinc-100 mt-0.5 flex items-baseline gap-1.5 truncate">
            {effectiveExecutedCount > 0 ? (
              <>
                <span>{passedCount}/{effectiveExecutedCount}</span>
                <span className={`text-xs font-normal ${
                  failedCount > 0
                    ? 'text-rose-400'
                    : effectiveSmokeOnlyCount > 0
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}>
                  ({effectivePassRatePercent}%)
                </span>
                <span className="text-xs text-zinc-400 font-normal truncate">
                  · {activeCopy.step07.executionCoverageLabel}: {effectiveExecutedCount}/{totalCases} ({effectiveExecutionCoveragePercent}%)
                </span>
              </>
            ) : (
              <>
                <span className="text-zinc-500">—</span>
                {totalCases > 0 && (
                  <span className="text-xs text-zinc-400 font-normal truncate">
                    · {activeCopy.step07.executionCoverageLabel}: 0/{totalCases}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* KPI 2: K6 VIRTUAL USERS / CONCURRENCY PROBE (T-07) */}
        <div className="py-2.5 px-3.5 bg-[#101217] flex flex-col justify-center min-h-[56px] max-h-[64px]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span className="truncate pr-1">
              {isK6Probe
                ? 'Probe Konkurensi HTTP (bukan beban k6)'
                : k6Metrics?.provenance === 'MEASURED_K6'
                ? (isId ? 'VU Aktif (k6)' : 'Active VUs (k6)')
                : (isId ? 'VU Aktif' : 'Active VUs')}
            </span>
            <EvidenceChip provenance={k6Prov} />
          </div>
          <div className="text-base font-semibold font-mono tabular-nums text-zinc-100 mt-0.5">
            {hasMeasuredK6 && k6Metrics ? (
              k6Metrics.effective && k6Metrics.effective.vus !== selectedVus ? (
                <>
                  {selectedVus}{' '}
                  <span className="text-xs text-amber-400 font-normal">
                    (eff: {k6Metrics.effective.vus})
                  </span>{' '}
                  <span className="text-xs text-zinc-400 font-normal">
                    ({k6Metrics.effective.durationSeconds ?? selectedDuration}s)
                  </span>
                </>
              ) : (
                <>
                  {k6Metrics.vus ?? selectedVus}{' '}
                  <span className="text-xs text-zinc-400 font-normal">({k6Metrics.durationSeconds ?? selectedDuration}s)</span>
                </>
              )
            ) : (
              <span className="text-zinc-500">—</span>
            )}
          </div>
        </div>

        {/* KPI 3: THROUGHPUT (RPS) */}
        <div className="py-2.5 px-3.5 bg-[#101217] flex flex-col justify-center min-h-[56px] max-h-[64px]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>Throughput</span>
            <EvidenceChip provenance={throughputMetric.provenance} />
          </div>
          <div className="text-base font-semibold font-mono tabular-nums text-zinc-100 mt-0.5">
            <MetricValue metric={throughputMetric} className="[&>*:last-child]:hidden" />
          </div>
        </div>

        {/* KPI 4: LATENCY P(95) (T-07: Probe is informational, no SLO pass) */}
        <div className="py-2.5 px-3.5 bg-[#101217] flex flex-col justify-center min-h-[56px] max-h-[64px]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>{activeCopy.step07.kpiLatency}</span>
            <EvidenceChip provenance={p95Metric.provenance} />
          </div>
          <div className="text-base font-semibold font-mono tabular-nums mt-0.5 text-zinc-100 flex items-baseline gap-1.5">
            {p95Metric.value !== null && k6Metrics ? (
              <>
                <span>{p95Metric.value}ms</span>
                {isK6Probe ? (
                  <span className="text-xs text-zinc-400 font-normal">Probe (bukan SLO)</span>
                ) : (
                  <span
                    className={`text-xs font-normal ${
                      k6Metrics.thresholds.httpReqDurationP95Pass ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {k6Metrics.thresholds.httpReqDurationP95Pass ? activeCopy.step07.sloPass : activeCopy.step07.sloFail}
                  </span>
                )}
              </>
            ) : (
              <span className="text-zinc-500">—</span>
            )}
          </div>
        </div>

        {/* KPI 5: ERROR RATE */}
        <div className="py-2.5 px-3.5 bg-[#101217] flex flex-col justify-center min-h-[56px] max-h-[64px]">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>Error Rate</span>
            <EvidenceChip provenance={errorRateMetric.provenance} />
          </div>
          <div className="text-base font-semibold font-mono tabular-nums mt-0.5 text-zinc-100 flex items-baseline gap-1.5">
            {errorRateMetric.value !== null && k6Metrics ? (
              <>
                <span>{errorRateMetric.value.toFixed(2)}%</span>
                {isK6Probe ? (
                  <span className="text-xs text-zinc-400 font-normal">Info (Probe)</span>
                ) : (
                  <span
                    className={`text-xs font-normal ${
                      k6Metrics.thresholds.httpReqFailedPass ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {k6Metrics.thresholds.httpReqFailedPass ? 'SLO OK' : 'Err Breach'}
                  </span>
                )}
              </>
            ) : (
              <span className="text-zinc-500">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Sequential Multi-Engine Live Telemetry Grid (strictly Measured<T> — zero fake demo numbers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
        {/* Engine 01 */}
        <div className="bg-[#101217] border border-white/[0.07] rounded-lg p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap">
              <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Viewport &amp; Touch</span>
            </span>
            <EvidenceChip provenance={e1?.desktop ? 'MEASURED_PLAYWRIGHT' : 'NOT_RUN'} />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.viewportDesktop}</span>
              <span className="text-zinc-200 font-mono tabular-nums whitespace-nowrap text-right">
                {e1?.desktop ? `${e1.desktop.avgDomContentLoadedMs}ms · ${e1.desktop.consoleErrorsCount} Err` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.viewportTablet}</span>
              <span className={`font-mono tabular-nums whitespace-nowrap text-right ${e1?.status === 'VERIFIED_LIVE_BROWSER' ? 'text-emerald-400' : 'text-zinc-500'}`}>
                {e1?.status === 'VERIFIED_LIVE_BROWSER' ? (isId ? 'Lulus' : 'Pass') : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.viewportMobile}</span>
              <span className={`font-mono tabular-nums whitespace-nowrap text-right ${
                e1?.mobile ? (e1.mobile.horizontalOverflowDetected ? 'text-amber-400' : 'text-emerald-400') : 'text-zinc-500'
              }`}>
                {e1?.mobile
                  ? e1.mobile.horizontalOverflowDetected
                    ? 'Overflow'
                    : isId ? 'Lulus' : 'Pass'
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Engine 02 */}
        <div className="bg-[#101217] border border-white/[0.07] rounded-lg p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap">
              <Cpu className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>API &amp; BVA Probes</span>
            </span>
            <EvidenceChip provenance={e2 ? 'MEASURED_HTTP_PROBE' : 'NOT_RUN'} />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{isId ? 'Endpoint' : 'Endpoints'}</span>
              <span className="text-zinc-200 font-mono tabular-nums whitespace-nowrap text-right">
                {e2
                  ? `${e2.positiveContractPassCount}/${e2.totalEndpointsTested} (${e2.avgLatencyMs}ms)`
                  : epCount > 0
                  ? `${epCount} terdeteksi`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">3-Point BVA</span>
              <span className={`font-mono tabular-nums whitespace-nowrap text-right ${e2 ? 'text-emerald-400' : 'text-zinc-500'}`}>
                {e2 ? `${e2.bvaProbesPassCount} Probes` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">Auth Gate</span>
              <span className={`font-mono tabular-nums whitespace-nowrap text-right ${e2 ? 'text-indigo-400' : 'text-zinc-500'}`}>
                {e2 ? `${e2.unauthenticatedGatePassCount} Routes` : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Engine 03 */}
        <div
          data-testid="runner-engine3-visual-card"
          title={e3?.reason || undefined}
          className="bg-[#101217] border border-white/[0.07] rounded-lg p-2.5 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap">
              <Layers className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span>Visual DOM Diff</span>
            </span>
            {e3?.status === 'FAILED' ? (
              <span
                role="status"
                aria-label={e3?.reason || 'Visual diff failed'}
                className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-sans border tracking-wide font-semibold select-none text-rose-300 bg-rose-950/60 border-rose-800/60"
              >
                FAILED
              </span>
            ) : (
              <EvidenceChip
                provenance={
                  e3?.provenance === 'MEASURED_PIXEL_DIFF' && visualParityPercent !== null
                    ? 'MEASURED_PIXEL_DIFF'
                    : 'NOT_RUN'
                }
              />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.layoutDiffLabel}</span>
              <span className={`font-mono tabular-nums whitespace-nowrap text-right ${e3?.provenance === 'MEASURED_PIXEL_DIFF' && visualParityPercent !== null ? 'text-emerald-400' : 'text-zinc-500'}`}>
                {e3?.provenance === 'MEASURED_PIXEL_DIFF' && visualParityPercent !== null ? `${visualParityPercent}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">Pin Coordinates</span>
              <span className="text-zinc-200 font-mono tabular-nums whitespace-nowrap text-right">
                {e3?.provenance === 'MEASURED_PIXEL_DIFF' && e3ShiftedPins !== null ? `${e3ShiftedPins} Shift` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">Baseline Regression</span>
              <span className="text-zinc-200 font-mono tabular-nums whitespace-nowrap text-right">
                {e3?.provenance === 'MEASURED_PIXEL_DIFF' && visualParityPercent !== null
                  ? e3ShiftedPins === 0
                    ? 'Zero Delta'
                    : `${e3?.diffPixels ?? e3ShiftedPins}px Delta`
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Engine 04 */}
        <div className="bg-[#101217] border border-white/[0.07] rounded-lg p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Governance Gate</span>
            </span>
            <span className={`text-xs px-1.5 py-0.5 rounded font-mono shrink-0 ${
              effectiveGateVerdict === 'NO_GO'
                ? 'bg-rose-950/60 border border-rose-800/50 text-rose-300'
                : effectiveGateVerdict === 'CONDITIONAL_GO'
                ? 'bg-amber-950/60 border border-amber-800/50 text-amber-300'
                : effectiveGateVerdict === 'PRODUCTION_GO'
                ? 'bg-emerald-950/60 border border-emerald-800/50 text-emerald-300'
                : 'bg-zinc-900 border border-zinc-700 text-zinc-300'
            }`}>
              {effectiveGateVerdict === 'NO_GO' ? 'NO GO' : effectiveGateVerdict === 'CONDITIONAL_GO' ? 'CONDITIONAL' : effectiveGateVerdict === 'PRODUCTION_GO' ? (isId ? 'LULUS' : 'PASS') : 'NOT_RUN'}
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.executionCoverageLabel}</span>
              <span className="text-zinc-200 font-mono tabular-nums whitespace-nowrap text-right">
                {totalCases > 0
                  ? `${effectiveExecutedCount}/${totalCases} (${effectiveSmokeOnlyCount} ${activeCopy.step07.levelSmoke}${effectiveNotRunCount > 0 ? `, ${effectiveNotRunCount} NOT_RUN` : ''})`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.ruleGroundingLabel}</span>
              <span className="text-right">
                <MetricValue
                  metric={{
                    value: g5?.zeroHallucinatedTests ? g5.zeroHallucinatedTests.groundingScorePercent : null,
                    unit: '%',
                    provenance: g5 ? 'STATIC_ANALYSIS' : 'NOT_RUN',
                  }}
                />
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs leading-5">
              <span className="text-zinc-400 whitespace-nowrap">{activeCopy.step07.secretScanLabel}</span>
              <span className="text-right">
                <MetricValue
                  metric={{
                    value: g5?.zeroDataLeakage ? g5.zeroDataLeakage.unmaskedSecretsFound : null,
                    provenance: g5 ? 'STATIC_ANALYSIS' : 'NOT_RUN',
                  }}
                />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Engine 03 Measured 3-Column Visual Diff & Baseline Approval (P1-03) */}
      {e3?.provenance === 'MEASURED_PIXEL_DIFF' && Array.isArray(e3?.routeDiffs) && e3.routeDiffs.length > 0 && (
        <div
          data-testid="runner-visual-diff-comparison-panel"
          className="bg-[#101217] border border-white/[0.07] rounded-lg p-3 space-y-3 shrink-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400 shrink-0" />
              <h3 className="text-xs font-semibold text-zinc-100 font-sans">
                {activeCopy.step07.visualDiffPanelTitle}
              </h3>
              <EvidenceChip provenance="MEASURED_PIXEL_DIFF" />
              {activeProjectId && (
                <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-xs text-zinc-300 font-mono">
                  {activeProjectId}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {e3.routeDiffs.map((diffItem: any, idx: number) => {
              const isApprovingThis = approvingRoute === diffItem.routePath;
              return (
                <div
                  key={`${diffItem.routePath}-${idx}`}
                  data-testid={`runner-visual-route-diff-${idx}`}
                  className="bg-[#0B0D12] border border-white/[0.06] rounded-md p-2.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-800/50 text-purple-200 font-mono">
                        {diffItem.routePath}
                      </span>
                      <span className="text-zinc-400 font-sans">
                        {activeCopy.step07.visualParityLabel}:{' '}
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            diffItem.visualParity === 100 ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {diffItem.visualParity}%
                        </span>
                      </span>
                      <span className="text-zinc-400 font-sans">
                        {activeCopy.step07.visualDiffPixelsLabel}:{' '}
                        <span className="font-mono tabular-nums text-zinc-200">
                          {Number(diffItem.diffPixelCount ?? 0).toLocaleString()}
                        </span>
                      </span>
                      <span className="text-zinc-400 font-sans">
                        {activeCopy.step07.visualTotalPixelsLabel}:{' '}
                        <span className="font-mono tabular-nums text-zinc-200">
                          {Number(diffItem.totalPixels ?? 0).toLocaleString()}
                        </span>
                      </span>
                      {diffItem.dimensionDelta && (
                        <span className="text-zinc-400 font-sans">
                          {activeCopy.step07.visualDimensionDeltaLabel}:{' '}
                          <span className="font-mono tabular-nums text-zinc-200">
                            {diffItem.dimensionDelta.widthDiff}x{diffItem.dimensionDelta.heightDiff}
                          </span>
                        </span>
                      )}
                      {diffItem.approvedAt && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 text-xs font-sans">
                          {activeCopy.step07.visualBaselineApprovedLabel}
                          {diffItem.approvedBy ? ` · ${diffItem.approvedBy}` : ''}
                        </span>
                      )}
                    </div>

                    {onApproveVisualBaseline && diffItem.currentAssetUrl && (
                      <button
                        type="button"
                        data-testid={`approve-visual-baseline-btn-${idx}`}
                        disabled={isApprovingThis}
                        onClick={async () => {
                          setApprovingRoute(diffItem.routePath);
                          try {
                            await onApproveVisualBaseline(
                              diffItem.routePath,
                              diffItem.currentAssetUrl
                            );
                          } finally {
                            setApprovingRoute(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-[3px] text-xs font-semibold font-sans bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white transition-colors cursor-pointer shrink-0"
                      >
                        {isApprovingThis
                          ? activeCopy.step07.approvingVisualBaselineBtn
                          : activeCopy.step07.approveVisualBaselineBtn}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="bg-[#12151D] border border-white/[0.06] rounded p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-300 font-sans">
                        <span>{activeCopy.step07.visualDiffBaselineCol}</span>
                        {diffItem.dimensionDelta?.baseline && (
                          <span className="font-mono tabular-nums text-zinc-400">
                            {diffItem.dimensionDelta.baseline.width}x{diffItem.dimensionDelta.baseline.height}
                          </span>
                        )}
                      </div>
                      {diffItem.baselineAssetUrl ? (
                        <img
                          src={diffItem.baselineAssetUrl}
                          alt={`${activeCopy.step07.visualDiffBaselineCol} ${diffItem.routePath}`}
                          className="w-full h-36 object-contain bg-zinc-950 rounded border border-white/[0.05]"
                        />
                      ) : (
                        <div className="w-full h-36 flex items-center justify-center bg-zinc-950 rounded text-xs text-zinc-500 font-mono">
                          —
                        </div>
                      )}
                    </div>

                    <div className="bg-[#12151D] border border-white/[0.06] rounded p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-300 font-sans">
                        <span>{activeCopy.step07.visualDiffCurrentCol}</span>
                        {diffItem.dimensionDelta?.current && (
                          <span className="font-mono tabular-nums text-zinc-400">
                            {diffItem.dimensionDelta.current.width}x{diffItem.dimensionDelta.current.height}
                          </span>
                        )}
                      </div>
                      {diffItem.currentAssetUrl ? (
                        <img
                          src={diffItem.currentAssetUrl}
                          alt={`${activeCopy.step07.visualDiffCurrentCol} ${diffItem.routePath}`}
                          className="w-full h-36 object-contain bg-zinc-950 rounded border border-white/[0.05]"
                        />
                      ) : (
                        <div className="w-full h-36 flex items-center justify-center bg-zinc-950 rounded text-xs text-zinc-500 font-mono">
                          —
                        </div>
                      )}
                    </div>

                    <div className="bg-[#12151D] border border-white/[0.06] rounded p-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-zinc-300 font-sans">
                        <span>{activeCopy.step07.visualDiffOverlayCol}</span>
                        <span className="font-mono tabular-nums text-rose-300">
                          {Number(diffItem.diffPixelCount ?? 0).toLocaleString()} px
                        </span>
                      </div>
                      {diffItem.diffOverlayAssetUrl ? (
                        <img
                          src={diffItem.diffOverlayAssetUrl}
                          alt={`${activeCopy.step07.visualDiffOverlayCol} ${diffItem.routePath}`}
                          className="w-full h-36 object-contain bg-zinc-950 rounded border border-rose-900/40"
                        />
                      ) : (
                        <div className="w-full h-36 flex items-center justify-center bg-zinc-950 rounded text-xs text-emerald-400 font-sans border border-white/[0.05]">
                          {activeCopy.step07.visualNoDiffOverlayLabel}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-vertical Split: Live Pipeline Trace (Left) & Test Execution Table (Right) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[380px] overflow-hidden">
        {/* Left: Live Pipeline Stream View (5 Cols) */}
        <div className="lg:col-span-5 border border-white/[0.07] bg-[#101217] rounded-lg overflow-hidden flex flex-col min-h-[380px]">
          {/* Header with View Mode Switcher */}
          <div className="p-2 bg-[#161922] border-b border-[#22262E] flex items-center justify-between text-xs text-[#8B9BB4] shrink-0">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span className="font-bold text-[#EDEDED]">Pipeline Execution Trace</span>
              <span className="px-1.5 py-0.2 rounded bg-blue-950/80 text-blue-300 font-bold font-mono">
                {activeTrace ? activeTrace.testId : '—'}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-[#0B0C0E] border border-[#22262E] rounded-[2px] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPipelineViewMode('CARDS')}
                className={`px-2 py-0.5 rounded-[2px] font-bold cursor-pointer transition-colors ${
                  pipelineViewMode === 'CARDS' ? 'bg-blue-600 text-white' : 'text-[#8B9BB4] hover:text-[#EDEDED]'
                }`}
              >
                Cards View
              </button>
              <button
                type="button"
                onClick={() => setPipelineViewMode('CANVAS')}
                className={`px-2 py-0.5 rounded-[2px] font-bold cursor-pointer transition-colors ${
                  pipelineViewMode === 'CANVAS' ? 'bg-blue-600 text-white' : 'text-[#8B9BB4] hover:text-[#EDEDED]'
                }`}
              >
                Graph Canvas
              </button>
            </div>
          </div>

          {/* View 1: Strictly Measured Pipeline Cards (No hardcoded 14ms / 38ms / 1,420ms templates) */}
          {pipelineViewMode === 'CARDS' ? (
            <div className="flex-1 p-2.5 overflow-y-auto space-y-2">
              {realStages.length === 0 ? (
                <div className="p-4 bg-[#121620] border border-[#22293C] rounded-[3px] flex flex-col items-center justify-center text-center gap-2 min-h-[200px]">
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-400 font-mono text-sm">—</span>
                    <EvidenceChip provenance="NOT_RUN" />
                  </div>
                  <p className="text-xs text-zinc-400 max-w-xs">{activeCopy.step07.noTraceRecorded}</p>
                </div>
              ) : (
                realStages.map((stg) => {
                  const isBottleneck = stg.status === 'BOTTLENECK';
                  const isElevated = stg.status === 'ELEVATED';
                  const isNotRun = stg.status === 'NOT_RUN';
                  const stageTitle =
                    stg.stageType === 'DATABASE_QUERY' && stg.rootCause?.explainPlan
                      ? 'Database Persistence & Query Plan'
                      : stg.label;
                  const stageIcon =
                    stg.stageType === 'UI_ACTION' ? (
                      <MousePointer className="h-3.5 w-3.5 text-[#38BDF8]" />
                    ) : stg.stageType === 'API_GATEWAY' ? (
                      <Network className="h-3.5 w-3.5 text-[#10B981]" />
                    ) : stg.stageType === 'DATABASE_QUERY' ? (
                      <Database className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <FileCode className="h-3.5 w-3.5 text-[#60A5FA]" />
                    );
                  const badgeColor = isBottleneck
                    ? 'bg-rose-950/80 text-rose-300 border-rose-700/60'
                    : isElevated
                    ? 'bg-amber-950/80 text-amber-300 border-amber-700/60'
                    : isNotRun
                    ? 'bg-zinc-900 text-zinc-400 border-zinc-700'
                    : 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60';
                  const badgeText = isNotRun ? 'NOT_RUN' : `${stg.status} · ${stg.latencyMs}ms`;

                  return (
                    <div
                      key={stg.id}
                      className={`p-2.5 bg-[#121620] border rounded-[3px] transition-all ${
                        isBottleneck ? 'border-amber-700/70 bg-amber-950/20' : 'border-[#22293C] hover:border-blue-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#1D2436]">
                        <div className="flex items-center gap-1.5">
                          {stageIcon}
                          <span className="font-bold text-[#EDEDED] text-xs">{stageTitle}</span>
                        </div>
                        <span className={`px-1.5 py-0.2 rounded border text-xs font-bold ${badgeColor}`}>
                          {badgeText}
                        </span>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-xs">
                        <div className="text-[#8B9BB4] font-mono truncate">
                          Target: <strong className="text-[#E2E8F0]">{stg.componentSource || '—'}</strong>
                        </div>
                        <div className="text-[#94A3B8] font-mono truncate">
                          Live: <span className="text-[#EDEDED]">{stg.outputPayload || '—'}</span>
                        </div>
                      </div>
                      {stg.rootCause?.explainPlan && (
                        <div className="mt-2 pt-1.5 border-t border-amber-900/50 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-amber-300 font-semibold flex items-center gap-1">
                            <AlertTriangle className="h-3 w-3 text-amber-400 shrink-0" />
                            <span>{stg.rootCause.explainPlan}</span>
                          </span>
                          <button
                            type="button"
                            onClick={handleDownloadMigrationSql}
                            className="px-2 py-0.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-100 rounded-[2px] font-bold text-xs cursor-pointer flex items-center gap-1"
                          >
                            <Download className="h-2.5 w-2.5" />
                            <span>{activeCopy.step07.downloadSuggestionMd}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            /* View 2: Canvas View (@xyflow/react) */
            <div ref={flowWrapperRef} className="flex-1 relative min-h-[220px]">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onInit={(inst) => {
                  rfInstanceRef.current = inst;
                  setTimeout(() => inst.fitView({ padding: 0.14 }), 40);
                }}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{ padding: 0.14, includeHiddenNodes: true }}
                minZoom={0.35}
                maxZoom={1.5}
                style={{ width: '100%', height: '100%' }}
                className="bg-[#0B0C0E]"
              >
                <Background color="#22262E" gap={16} size={1} />
                <Controls className="!bg-[#16191F] !border-[#22262E] !fill-[#EDEDED] [&>button]:!bg-[#16191F] [&>button]:!border-[#22262E] [&>button]:!text-[#EDEDED] [&>button:hover]:!bg-[#22262E]" />
              </ReactFlow>
            </div>
          )}
        </div>

        {/* Right: Execution Results Table */}
        <div className="lg:col-span-7 border border-white/[0.07] bg-[#101217] rounded-lg flex flex-col overflow-hidden min-h-[380px]">
          {/* Header Bar with Filter & Search */}
          <div className="p-2 bg-[#161922] border-b border-[#22262E] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-bold text-[#EDEDED] text-xs">
                {activeCopy.step07.executionResultsTitle} ({functionalResults.length > 0 ? filteredFunctionalResults.length : '—'})
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Status Filters */}
              <div className="flex items-center bg-[#0B0C0E] border border-[#22262E] rounded-[2px] p-0.5 text-xs">
                {(['ALL', 'PASSED', ...(effectiveNotRunCount > 0 ? (['NOT_RUN'] as const) : []), ...(effectiveBottleneckCount > 0 ? (['BOTTLENECK'] as const) : []), 'FAILED'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setTestFilter(filter)}
                    className={`px-2 py-0.5 rounded-[2px] font-bold cursor-pointer transition-colors ${
                      testFilter === filter
                        ? 'bg-blue-600 text-white'
                        : 'text-[#8B9BB4] hover:text-[#EDEDED]'
                    }`}
                  >
                    {filter === 'ALL'
                      ? `${activeCopy.step07.filterAll} (${functionalResults.length > 0 ? functionalResults.length : '—'})`
                      : filter === 'PASSED'
                      ? `${activeCopy.step07.filterPassed} (${functionalResults.length > 0 ? passedCount : '—'})`
                      : filter === 'NOT_RUN'
                      ? `${activeCopy.step07.filterNotRun} (${functionalResults.length > 0 ? effectiveNotRunCount : '—'})`
                      : filter === 'BOTTLENECK'
                      ? `${activeCopy.step07.filterBottleneck} (${functionalResults.length > 0 ? effectiveBottleneckCount : '—'})`
                      : `${activeCopy.step07.filterFailed} (${functionalResults.length > 0 ? failedCount : '—'})`}
                  </button>
                ))}
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2 top-2" />
                <input
                  type="text"
                  aria-label="Search test or module"
                  value={testSearch}
                  onChange={(e) => setTestSearch(e.target.value)}
                  placeholder="Search test or module..."
                  className="h-7 min-h-[28px] pl-7 pr-2 bg-[#0B0C0E] border border-[#22262E] rounded-[2px] text-xs text-[#EDEDED] placeholder-[#64748B] focus:border-blue-500 outline-none w-[160px]"
                />
              </div>
            </div>
          </div>

          {/* Column Headers */}
          <div className="px-4 py-1.5 bg-[#0D1016] border-b border-[#22262E] flex items-center justify-between gap-2 text-[11px] font-semibold text-[#8B9BB4] uppercase tracking-wider shrink-0">
            <span>{activeCopy.step07.scenarioColumn}</span>
            <div className="flex items-center gap-3 shrink-0">
              <span className="w-20 text-center">{activeCopy.step07.levelColumn}</span>
              <span className="w-14 text-right">{activeCopy.step07.durationColumn}</span>
              <span className="w-20 text-right">{activeCopy.step07.statusColumn}</span>
            </div>
          </div>

          {/* Accordion Table Rows */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredFunctionalResults.map((t) => {
              const isExpanded = expandedTestId === t.testId;
              const isPassed = t.verdict === 'PASSED';
              const isNotRun = t.verdict === 'NOT_RUN';
              const isObservedNoLimit = t.verdict === 'OBSERVED_NO_LIMIT';
              const isBottleneck = t.verdict === 'BOTTLENECK';
              const levelLabel =
                t.assertionLevel === 'FUNCTIONAL'
                  ? activeCopy.step07.levelFunctional
                  : t.assertionLevel === 'SMOKE'
                  ? activeCopy.step07.levelSmoke
                  : activeCopy.step07.levelNone;
              const cleanTitle = t.title.replace(/^\[[^\]]+\]\s*/, '');
              const getModuleBadge = (modName?: string) => {
                if (!modName) return 'MOD-01';
                const digitMatch = modName.match(/(\d+)/);
                if (digitMatch) return `MOD-${digitMatch[1].padStart(2, '0')}`;
                const lower = modName.toLowerCase();
                if (lower.includes('auth') || lower.includes('login') || lower.includes('access')) return 'MOD-AUTH';
                if (lower.includes('api') || lower.includes('endpoint')) return 'MOD-API';
                if (lower.includes('data') || lower.includes('record') || lower.includes('table')) return 'MOD-DATA';
                if (lower.includes('rbac') || lower.includes('role')) return 'MOD-RBAC';
                return modName.length > 8 ? `${modName.slice(0, 7).toUpperCase()}` : modName.toUpperCase();
              };

              return (
                <div
                  key={t.testId}
                  className={`border rounded-[3px] transition-colors ${
                    isExpanded
                      ? 'border-blue-500 bg-[#0E1015]'
                      : isPassed
                      ? 'border-[#22262E] hover:border-blue-500/50 bg-[#0B0C0E]'
                      : isNotRun
                      ? 'border-zinc-700/60 bg-zinc-900/30'
                      : isBottleneck || isObservedNoLimit
                      ? 'border-amber-500/40 bg-amber-950/10'
                      : 'border-rose-500/60 bg-rose-950/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedTestId(isExpanded ? null : t.testId);
                    }}
                    className="w-full py-1.5 px-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
                      )}
                      <span className="font-bold text-[#EDEDED] font-mono shrink-0">{t.testId}</span>
                      {t.moduleName && (
                        <span
                          className="px-1.5 py-0.5 bg-blue-950/60 text-blue-300 border border-blue-800/40 rounded text-xs font-mono shrink-0"
                          title={t.moduleName}
                        >
                          {getModuleBadge(t.moduleName)}
                        </span>
                      )}
                      <span className="text-[#A1A1A1] truncate text-xs">{cleanTitle}</span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        data-testid={`assertion-level-${t.testId}`}
                        className={`w-20 text-center px-1.5 py-0.5 rounded-[2px] text-[11px] font-mono border ${
                          t.assertionLevel === 'FUNCTIONAL'
                            ? 'bg-emerald-950/50 text-emerald-300 border-emerald-700/50'
                            : t.assertionLevel === 'SMOKE'
                            ? 'bg-sky-950/50 text-sky-300 border-sky-700/50'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700/60'
                        }`}
                      >
                        {levelLabel}
                      </span>
                      <span className="w-14 text-right text-[#8B9BB4] text-xs tabular-nums font-mono">
                        {t.durationMs !== null ? `${t.durationMs}ms` : '—'}
                      </span>
                      <span
                        className={`w-20 text-center px-1.5 py-0.2 rounded-[2px] text-xs font-bold ${
                          isPassed
                            ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/60'
                            : isNotRun
                            ? 'bg-zinc-900 text-zinc-400 border border-zinc-700'
                            : isObservedNoLimit || isBottleneck
                            ? 'bg-amber-950/70 text-amber-300 border border-amber-700/60'
                            : 'bg-rose-950/70 text-rose-300 border border-rose-700/60'
                        }`}
                      >
                        {isPassed
                          ? (isId ? 'LULUS' : 'PASS')
                          : isNotRun
                          ? 'NOT_RUN'
                          : isObservedNoLimit
                          ? 'OBSERVED_NO_LIMIT'
                          : isBottleneck
                          ? 'BOTTLENECK'
                          : (isId ? 'GAGAL' : 'FAIL')}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-3 pb-2.5 pt-1 border-t border-[#22262E] text-xs space-y-2">
                      <div className="flex flex-wrap items-center gap-4 text-[#8B9BB4]">
                        <span>
                          Rule Ref: <strong className="text-[#EDEDED]">{t.ruleRef || 'VR-AST-01'}</strong>
                        </span>
                        <span>
                          HTTP Status: <strong className="text-[#EDEDED]">{t.httpStatus ?? '—'}</strong> (Expected: {t.expectedHttpStatus || 200})
                        </span>
                        <span>
                          {activeCopy.step07.levelColumn}: <strong className="text-[#EDEDED]">{levelLabel}</strong>
                        </span>
                        <span>
                          Scenario: <strong className="text-[#38BDF8]">{t.scenarioType || 'POSITIVE_NOMINAL'}</strong>
                        </span>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[#8B9BB4] font-bold uppercase text-xs">
                          Step Execution Assertions:
                        </span>
                        {t.steps.map((stg) => (
                          <div
                            key={stg.stepNumber}
                            className="flex items-start gap-2 bg-[#111317] p-1.5 rounded-[2px] border border-[#22262E]"
                          >
                            <span
                              className={`px-1 py-0.2 rounded text-xs font-bold shrink-0 ${
                                stg.status === 'PASSED'
                                  ? 'bg-emerald-950/80 text-emerald-300'
                                  : stg.status === 'NOT_RUN'
                                  ? 'bg-zinc-900 text-zinc-400'
                                  : 'bg-rose-950/80 text-rose-300'
                              }`}
                            >
                              STEP {stg.stepNumber}
                            </span>
                            <div className="flex-1 truncate">
                              <div className="text-[#EDEDED]">{stg.action}</div>
                              <div className="text-[#94A3B8] text-xs">
                                Actual: <span className="text-[#EDEDED]">{stg.actual}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {t.errorPayload && (
                        <div className="p-2 bg-rose-950/20 border border-rose-800/40 rounded-[2px] space-y-1">
                          <span className="text-rose-400 font-bold uppercase text-xs">
                            Diagnostics &amp; Response Payload:
                          </span>
                          <pre className="text-xs text-rose-300 overflow-x-auto p-1 bg-[#060709] rounded border border-rose-800/30">
                            {JSON.stringify(t.errorPayload, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

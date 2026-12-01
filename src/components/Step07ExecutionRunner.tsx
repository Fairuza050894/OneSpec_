'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useStudioLocale } from '@/lib/i18n';
import type { LiveRunnerWorkbenchProps } from '@/components/runner/LiveRunnerWorkbench';
import { computeUnifiedQualityMetrics } from '@/services/sdlcCompiler';
import { ShieldCheck, Activity, Gauge, AlertTriangle, AlertOctagon } from 'lucide-react';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { GateBanner } from '@/components/ui/GateBanner';

const LiveRunnerWorkbench = dynamic(
  () => import('@/components/runner/LiveRunnerWorkbench').then((m) => m.LiveRunnerWorkbench),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center font-sans text-xs text-[#94A3B8] bg-[#0E1015]">
        Initializing Playwright Synthesizer &amp; @xyflow/react Live Runner...
      </div>
    ),
  }
);

export interface Step07ExecutionRunnerProps extends LiveRunnerWorkbenchProps {
  displayMode?: 'EXECUTIVE' | 'TECHNICAL';
  title?: string;
  subtitle?: string;
}

export function Step07ExecutionRunner({
  displayMode = 'TECHNICAL',
  title,
  subtitle,
  ...workbenchProps
}: Step07ExecutionRunnerProps) {
  const { copy, locale } = useStudioLocale();
  const isId = locale === 'id';

  const state = workbenchProps.compiledState;
  const effectiveProps: LiveRunnerWorkbenchProps = {
    ...workbenchProps,
    projectName: workbenchProps.projectName || state?.appName || 'OneSpec Application',
    targetUrl: workbenchProps.targetUrl || state?.targetUrl || 'http://127.0.0.1:3000',
    rtmRows: workbenchProps.rtmRows || state?.rtmRows || [],
    discoveryResult: workbenchProps.discoveryResult || state?.discoveryResult,
    customPipelineStages: workbenchProps.customPipelineStages || state?.pipelineStages,
    customExecutionTraces: workbenchProps.customExecutionTraces || state?.executionTraces,
    playwrightCode: workbenchProps.playwrightCode || state?.playwrightSpecCode,
    k6Code: workbenchProps.k6Code || state?.k6ScriptCode,
    postmanCode: workbenchProps.postmanCode || state?.postmanCollectionJson,
    testScenarios: workbenchProps.testScenarios || state?.testScenarios,
    bugReports: workbenchProps.bugReports || state?.bugReports,
    uatFlows: workbenchProps.uatFlows || state?.uatFlows,
    discoveredModules: workbenchProps.discoveredModules || state?.discoveredModules,
  };

  const metrics = state
    ? computeUnifiedQualityMetrics(state)
    : null;

  return (
    <div className="h-full flex flex-col space-y-1.5 min-h-0 overflow-hidden pr-0.5">
      {/* Canvas Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-1 border-b border-[#22262E] shrink-0">
        <div>
          <h1 className="text-lg font-bold text-[#EDEDED] tracking-tight">
            {title || copy.step07.title}
          </h1>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            {subtitle || copy.step07.subtitle}
          </p>
        </div>

        {/* Executive Mode Overview Ribbon */}
        {displayMode === 'EXECUTIVE' && metrics && (
          <div className="flex flex-wrap items-center gap-2 bg-[#16191F] border border-[#22262E] px-3 py-1.5 rounded-[4px] shrink-0">
            <div className="flex items-center gap-1.5 text-xs text-[#CBD5E1]">
              <Gauge className="w-3.5 h-3.5 text-[#3B82F6]" />
              <span className="text-[#94A3B8]">{isId ? 'Tingkat Kelulusan:' : 'Pass Rate:'}</span>
              <span className={`font-mono tabular-nums font-bold ${
                metrics.executedCount === 0
                  ? 'text-zinc-400'
                  : metrics.failedCases > 0
                  ? 'text-rose-400'
                  : 'text-[#10B981]'
              }`}>
                {metrics.executedCount > 0 ? `${metrics.passRatePercent}%` : '—'}
              </span>
              <span className="text-[#94A3B8] text-xs">({metrics.passedCases}/{metrics.executedCount})</span>
              <span className="text-[#64748B] text-xs">
                · {copy.step07.executionCoverageLabel}: {metrics.executedCount}/{metrics.totalCases} ({metrics.executionCoveragePercent}%)
              </span>
              <EvidenceChip provenance={metrics.passRate.provenance} />
            </div>
            <span className="text-[#333A44]">|</span>
            <div className="flex items-center gap-1.5 text-xs text-[#CBD5E1]">
              <Activity className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span className="text-[#94A3B8]">P95:</span>
              <span className="font-mono tabular-nums font-bold text-[#EDEDED]">
                {metrics.p95Latency.value !== null ? `${metrics.p95Latency.value}ms` : '—'}
              </span>
              <EvidenceChip provenance={metrics.p95Latency.provenance} />
            </div>
            <span className="text-[#333A44]">|</span>
            <div className="flex items-center gap-1.5 text-xs">
              <GateBanner
                verdict={metrics.releaseGateStatus}
                compact={true}
                locale={locale}
              />
            </div>
          </div>
        )}
      </div>

      {/* Unified Full-Viewport Workbench (Master Command Bar & 4 Workspace Tabs) */}
      <div className="flex-1 bg-[#101217] border border-white/[0.07] rounded-lg p-2 overflow-hidden flex flex-col min-h-0">
        <LiveRunnerWorkbench {...effectiveProps} />
      </div>
    </div>
  );
}

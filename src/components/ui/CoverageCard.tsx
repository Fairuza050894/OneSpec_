'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, AlertCircle, BarChart3 } from 'lucide-react';
import {
  computeCoverageModel,
  type CoverageStateInput,
  type CoverageSummary,
} from '@/lib/coverageModel';
import { useStudioLocale } from '@/lib/i18n';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import type { BenchmarkResultReport } from '@/services/benchmark/groundTruthBenchmarkService';

export interface CoverageCardProps {
  input?: CoverageStateInput;
  summary?: CoverageSummary;
  benchmarkReport?: BenchmarkResultReport | null;
  compact?: boolean;
  className?: string;
}

export function CoverageCard({
  input,
  summary: providedSummary,
  benchmarkReport: providedBenchmark,
  compact = false,
  className = '',
}: CoverageCardProps) {
  const { locale, copy } = useStudioLocale();
  const [expanded, setExpanded] = useState(!compact);
  const [fetchedBenchmark, setFetchedBenchmark] = useState<BenchmarkResultReport | null>(null);

  useEffect(() => {
    if (providedBenchmark !== undefined) return;
    let active = true;
    void fetch('/api/benchmark/latest')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { report?: BenchmarkResultReport | null } | null) => {
        if (active && data?.report) setFetchedBenchmark(data.report);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [providedBenchmark]);

  const benchmark = providedBenchmark !== undefined ? providedBenchmark : fetchedBenchmark;

  const summary = useMemo(() => {
    if (providedSummary) return providedSummary;
    return computeCoverageModel(input || {});
  }, [providedSummary, input]);

  return (
    <div
      data-testid="self-coverage-card"
      className={`bg-[#101217] border border-white/[0.08] rounded-lg p-3.5 space-y-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <Layers className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white">{copy.coverageModel.title}</div>
            <div className="text-xs text-zinc-400">{copy.coverageModel.subtitle}</div>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <div className="text-xs text-zinc-400">
              {copy.coverageModel.capabilityLabel} · {copy.coverageModel.estimatedSectionLabel}
            </div>
            <div
              data-testid="coverage-capability-pct"
              className="text-lg font-bold font-mono text-sky-400 tabular-nums"
            >
              {summary.overallCapabilityPercent}%
            </div>
          </div>
          <div className="h-7 w-px bg-white/[0.08]" />
          <div className="text-right">
            <div className="text-xs text-zinc-400">{copy.coverageModel.verifiedLabel}</div>
            <div
              data-testid="coverage-verified-pct"
              className="text-lg font-bold font-mono text-emerald-400 tabular-nums"
            >
              {summary.overallVerifiedPercent}%
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/60 text-zinc-300 text-xs font-sans inline-flex items-center gap-1 cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>{copy.coverageModel.collapseLayers}</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>{copy.coverageModel.expandLayers}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          {/* Measured Benchmark Section — explicitly separated from Estimated coverage */}
          <div
            data-testid="coverage-benchmark-section"
            className="px-2.5 py-2 rounded bg-[#0B0D12] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <BarChart3 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-semibold text-zinc-200">{copy.coverageModel.benchmarkSectionLabel}</span>
              <EvidenceChip
                provenance={benchmark ? benchmark.provenance : 'NOT_RUN'}
                hasPlaywrightTrace={Boolean(benchmark)}
                locale={locale}
              />
            </div>
            {benchmark ? (
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300 tabular-nums">
                <span>
                  {copy.coverageModel.benchmarkDetectionLabel}:{' '}
                  <strong className="text-emerald-400">
                    {Math.round(benchmark.defects.detectionRate * 100)}%
                  </strong>{' '}
                  ({benchmark.defects.detectedTotal}/{benchmark.defects.seededTotal})
                </span>
                <span>
                  {copy.coverageModel.benchmarkRecallLabel}:{' '}
                  <strong className="text-sky-400">
                    {Math.round(benchmark.discovery.endpoints.recall * 100)}%
                  </strong>
                </span>
                <span>
                  {copy.coverageModel.benchmarkFalsePositiveLabel}:{' '}
                  <strong className="text-zinc-200">
                    {benchmark.defects.cleanFixtureHighFindings}
                  </strong>
                </span>
                <span>
                  {copy.coverageModel.benchmarkFlakeLabel}:{' '}
                  <strong className="text-zinc-200">
                    {Math.round(benchmark.tests.flakeRate * 100)}%
                  </strong>
                </span>
                <span className="text-zinc-400">{copy.coverageModel.benchmarkScopeNote}</span>
              </div>
            ) : (
              <span className="text-zinc-400">{copy.coverageModel.benchmarkNotRunLabel}</span>
            )}
          </div>

      {benchmark?.enterprisePillars && (
        <div
          data-testid="coverage-enterprise-pillars"
          className="px-2.5 py-2 rounded bg-[#0B0D12] border border-white/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs tabular-nums"
        >
          <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#11141B] border border-white/[0.05]">
            <span className="text-zinc-400">{copy.coverageModel.pillarAutomationLabel}</span>
            <strong className="text-emerald-400 font-mono">
              {benchmark.enterprisePillars.automationTesting.scorePercent}%
            </strong>
          </div>
          <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#11141B] border border-white/[0.05]">
            <span className="text-zinc-400">{copy.coverageModel.pillarDocumentationLabel}</span>
            <strong className="text-sky-400 font-mono">
              {benchmark.enterprisePillars.documentationGeneration.scorePercent}%
            </strong>
          </div>
          <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#11141B] border border-white/[0.05]">
            <span className="text-zinc-400">{copy.coverageModel.pillarDissectionLabel}</span>
            <strong className="text-violet-400 font-mono">
              {benchmark.enterprisePillars.systemDissection.scorePercent}%
            </strong>
          </div>
        </div>
      )}

      {/* Explicit Non-Web Scope Statement (W-13 Option A) */}
      <div
        data-testid="coverage-nonweb-scope"
        className="px-2.5 py-1.5 rounded bg-[#0B0D12] border border-white/[0.06] text-xs text-zinc-400 flex flex-wrap items-center justify-between gap-2"
      >
        <span className="font-medium text-zinc-300">{copy.coverageModel.nonWebScopeLabel}</span>
        <span>{copy.coverageModel.nonWebScopeNote}</span>
      </div>

      {summary.allMissingInputs.length > 0 && (
        <div
          data-testid="coverage-missing-inputs"
          className="px-2.5 py-1.5 rounded bg-amber-950/30 border border-amber-800/40 text-xs text-amber-200 flex flex-wrap items-center gap-x-2 gap-y-1"
        >
          <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{copy.coverageModel.missingInputsTitle}:</span>
          </span>
          <span className="text-amber-100/90">{summary.allMissingInputs.slice(0, 4).join(' · ')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
          {summary.layers.map((layer) => {
            const capPct = Math.round(layer.capability * 100);
            const verPct = Math.round(layer.verified * 100);
            const ceilPct = Math.round(layer.ceilingForInputs * 100);
            return (
              <div
                key={layer.layer}
                data-testid={`coverage-layer-${layer.layer}`}
                className="p-2.5 bg-[#0B0D12] border border-white/[0.06] rounded space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-sans">
                  <span className="font-semibold text-zinc-200">
                    {layer.layer} ({layer.weight}%)
                  </span>
                  <span className="text-xs text-zinc-400 font-mono tabular-nums">
                    {copy.coverageModel.capabilityLabel}: {capPct}% · {copy.coverageModel.verifiedLabel}: {verPct}% · {copy.coverageModel.ceilingLabel}: {ceilPct}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${verPct}%` }}
                  />
                  <div
                    className="h-full bg-sky-500/40 transition-all"
                    style={{ width: `${Math.max(0, capPct - verPct)}%` }}
                  />
                </div>
                <div className="text-xs text-zinc-400 truncate" title={layer.basis.join(' | ')}>
                  {copy.coverageModel.basisTitle}: {layer.basis.join(' · ')}
                </div>
                {layer.missingInputs.length > 0 && (
                  <div className="text-xs text-amber-300/90 truncate" title={layer.missingInputs.join(' | ')}>
                    {layer.missingInputs[0]}
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </>
      )}
    </div>
  );
}

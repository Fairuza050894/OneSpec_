'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, AlertCircle } from 'lucide-react';
import {
  computeCoverageModel,
  type CoverageStateInput,
  type CoverageSummary,
} from '@/lib/coverageModel';
import { useStudioLocale } from '@/lib/i18n';

export interface CoverageCardProps {
  input?: CoverageStateInput;
  summary?: CoverageSummary;
  compact?: boolean;
  className?: string;
}

export function CoverageCard({
  input,
  summary: providedSummary,
  compact = false,
  className = '',
}: CoverageCardProps) {
  const { copy } = useStudioLocale();
  const [expanded, setExpanded] = useState(!compact);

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
            <div className="text-[11px] text-zinc-400">{copy.coverageModel.subtitle}</div>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <div className="text-[11px] text-zinc-400">{copy.coverageModel.capabilityLabel}</div>
            <div
              data-testid="coverage-capability-pct"
              className="text-lg font-bold font-mono text-sky-400 tabular-nums"
            >
              {summary.overallCapabilityPercent}%
            </div>
          </div>
          <div className="h-7 w-px bg-white/[0.08]" />
          <div className="text-right">
            <div className="text-[11px] text-zinc-400">{copy.coverageModel.verifiedLabel}</div>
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
            className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/60 text-zinc-300 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer"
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

      {summary.allMissingInputs.length > 0 && (
        <div
          data-testid="coverage-missing-inputs"
          className="px-2.5 py-1.5 rounded bg-amber-950/30 border border-amber-800/40 text-[11px] text-amber-200 flex flex-wrap items-center gap-x-2 gap-y-1"
        >
          <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{copy.coverageModel.missingInputsTitle}:</span>
          </span>
          <span className="text-amber-100/90">{summary.allMissingInputs.slice(0, 4).join(' · ')}</span>
        </div>
      )}

      {expanded && (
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
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="font-semibold text-zinc-200">
                    {layer.layer} ({layer.weight}%)
                  </span>
                  <span className="text-[11px] text-zinc-400 tabular-nums">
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
                <div className="text-[11px] text-zinc-400 truncate" title={layer.basis.join(' | ')}>
                  {copy.coverageModel.basisTitle}: {layer.basis.join(' · ')}
                </div>
                {layer.missingInputs.length > 0 && (
                  <div className="text-[11px] text-amber-300/90 truncate" title={layer.missingInputs.join(' | ')}>
                    {layer.missingInputs[0]}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

'use client';

import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  AlertOctagon,
  Clock,
  CircleDashed,
} from 'lucide-react';
import type { Provenance } from '@/types/provenance';
import { EvidenceChip } from './EvidenceChip';

export type GateVerdict =
  | 'GO'
  | 'PRODUCTION_GO'
  | 'CONDITIONAL_GO'
  | 'NO_GO'
  | 'STALE'
  | 'NOT_RUN';

export interface GateBannerProps {
  verdict?: GateVerdict | string | null;
  reasons?: string[];
  provenance?: Provenance | string | null;
  isStale?: boolean;
  passRatePercent?: number;
  passedCases?: number;
  totalCases?: number;
  p95LatencyMs?: number;
  className?: string;
  compact?: boolean;
  locale?: 'en' | 'id';
}

export function normalizeGateVerdict(
  verdict?: GateVerdict | string | null,
  isStale: boolean = false
): 'PRODUCTION_GO' | 'CONDITIONAL_GO' | 'NO_GO' | 'STALE' | 'NOT_RUN' {
  if (isStale) return 'STALE';
  if (!verdict) return 'NOT_RUN';

  const v = String(verdict).toUpperCase();
  if (v === 'GO' || v === 'PRODUCTION_GO' || v === 'APPROVED_FOR_PRODUCTION') {
    return 'PRODUCTION_GO';
  }
  if (v === 'CONDITIONAL_GO' || v === 'CONDITIONAL_APPROVAL' || v === 'WARNING') {
    return 'CONDITIONAL_GO';
  }
  if (v === 'NO_GO' || v === 'FAIL' || v === 'FAILED' || v === 'BLOCKED') {
    return 'NO_GO';
  }
  if (v === 'STALE') {
    return 'STALE';
  }
  return 'NOT_RUN';
}

export function GateBanner({
  verdict = 'NOT_RUN',
  reasons = [],
  provenance,
  isStale = false,
  passRatePercent,
  passedCases,
  totalCases,
  p95LatencyMs,
  className = '',
  compact = false,
  locale = 'id',
}: GateBannerProps) {
  const isId = locale === 'id';
  const effectiveVerdict = normalizeGateVerdict(verdict, isStale);

  const config = {
    PRODUCTION_GO: {
      colorClass: 'bg-emerald-950/60 border-emerald-600/70 text-emerald-400',
      icon: <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />,
      label: isId ? 'ISO 29119-3 • SIAP RILIS (GO)' : 'ISO 29119-3 • READY FOR RELEASE (GO)',
      statusText: isId ? 'SIAP RILIS' : 'PRODUCTION READY',
    },
    CONDITIONAL_GO: {
      colorClass: 'bg-amber-950/60 border-amber-600/70 text-amber-400',
      icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
      label: isId ? 'ISO 29119-3 • STAGING BERSYARAT' : 'ISO 29119-3 • CONDITIONAL GO',
      statusText: isId ? 'STAGING BERSYARAT' : 'CONDITIONAL STAGING',
    },
    NO_GO: {
      colorClass: 'bg-rose-950/60 border-rose-600/70 text-rose-400',
      icon: <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0" />,
      label: isId ? 'ISO 29119-3 • RILIS DITAHAN (NO GO)' : 'ISO 29119-3 • RELEASE BLOCKED (NO GO)',
      statusText: isId ? 'RILIS DITAHAN' : 'RELEASE BLOCKED',
    },
    STALE: {
      colorClass: 'bg-amber-950/60 border-amber-600/70 text-amber-300',
      icon: <Clock className="w-4 h-4 text-amber-400 shrink-0" />,
      label: isId ? 'ISO 29119-3 • DATA BASI (STALE)' : 'ISO 29119-3 • STALE CACHE',
      statusText: isId ? 'DATA BASI' : 'STALE CACHE',
    },
    NOT_RUN: {
      colorClass: 'bg-zinc-900 border-zinc-700 text-zinc-400',
      icon: <CircleDashed className="w-4 h-4 text-zinc-500 shrink-0" />,
      label: isId ? 'ISO 29119-3 • BELUM DIEKSEKUSI' : 'ISO 29119-3 • NOT EXECUTED',
      statusText: isId ? 'BELUM DIEKSEKUSI' : 'NOT EXECUTED',
    },
  }[effectiveVerdict];

  // Compact badge rendering (for toolbars)
  if (compact) {
    return (
      <div
        data-testid="runner-gate-badge"
        data-gate-verdict={effectiveVerdict}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border shrink-0 ${config.colorClass} ${className}`}
      >
        {config.icon}
        <span>{config.label}</span>
      </div>
    );
  }

  // Full banner / card rendering
  return (
    <div
      role="region"
      aria-label="Quality Release Gate Banner"
      data-testid="gate-banner"
      data-gate-verdict={effectiveVerdict}
      className={`p-4 bg-[#101217] border border-white/[0.08] rounded-lg flex flex-col justify-between space-y-3 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-sans text-zinc-400 uppercase font-semibold">
            {isId ? 'Status Release Gate (ISO 29119-3)' : 'Release Gate Verdict (ISO 29119-3)'}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <div
              data-testid="runner-gate-badge"
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold border ${config.colorClass}`}
            >
              {config.icon}
              <span>{config.label}</span>
            </div>
            {provenance && <EvidenceChip provenance={provenance} isStale={isStale} />}
          </div>
        </div>

        {effectiveVerdict === 'STALE' && (
          <div className="px-2 py-1 bg-amber-500/15 border border-amber-500/40 text-amber-300 rounded text-xs font-medium">
            {isId ? 'Perlu re-run audit' : 'Re-run required'}
          </div>
        )}
      </div>

      {/* Metrics Row if provided */}
      {(passRatePercent !== undefined || p95LatencyMs !== undefined) && (
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.05] text-xs">
          {passRatePercent !== undefined && (
            <div>
              <div className="text-zinc-500 font-medium">{isId ? 'Tingkat Lulus' : 'Pass Rate'}</div>
              <div className="text-base font-bold text-white font-mono tabular-nums mt-0.5">
                {passRatePercent}%
              </div>
              {passedCases !== undefined && totalCases !== undefined && (
                <div className="text-zinc-500 text-xs">
                  <span className="font-mono tabular-nums">{passedCases}/{totalCases}</span> {isId ? 'kasus' : 'cases'}
                </div>
              )}
            </div>
          )}

          {p95LatencyMs !== undefined && (
            <div>
              <div className="text-zinc-500 font-medium">P95 Latency</div>
              <div className="text-base font-bold text-white font-mono tabular-nums mt-0.5">
                {p95LatencyMs}ms
              </div>
              <div className="text-zinc-500 text-xs">k6 / HTTP Probe</div>
            </div>
          )}

          <div>
            <div className="text-zinc-500 font-medium">{isId ? 'Kesiapan Rilis' : 'Release Posture'}</div>
            <div className={`text-base font-bold font-sans mt-0.5 ${config.colorClass.split(' ')[2]}`}>
              {config.statusText}
            </div>
            <div className="text-zinc-500 text-xs">ISO 29119-3</div>
          </div>
        </div>
      )}

      {/* Reasons list */}
      {reasons && reasons.length > 0 && (
        <div className="pt-2 border-t border-white/[0.05] space-y-1 text-xs">
          <div className="text-zinc-400 font-medium">{isId ? 'Catatan Kepatuhan:' : 'Compliance Notes:'}</div>
          <ul className="space-y-0.5 list-disc list-inside text-zinc-300 font-sans">
            {reasons.map((r, i) => (
              <li key={i} className="truncate">
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

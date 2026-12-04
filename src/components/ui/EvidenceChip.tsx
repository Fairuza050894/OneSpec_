'use client';

import React from 'react';
import { type Provenance, migrateLegacyProvenance } from '@/types/provenance';
import { useStudioLocale } from '@/lib/i18n';

export interface EvidenceChipProps {
  provenance?: Provenance | string | null;
  hasPlaywrightTrace?: boolean;
  isStale?: boolean;
  locale?: 'id' | 'en';
  className?: string;
}

interface ProvenanceConfig {
  label: string;
  labelEn: string;
  colorClass: string;
  ariaLabel: string;
  ariaLabelEn: string;
}

const PROVENANCE_MAP: Record<Provenance, ProvenanceConfig> = {
  MEASURED_K6: {
    label: 'k6',
    labelEn: 'k6',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: k6 pengujian beban',
    ariaLabelEn: 'Measured: k6 load testing tool',
  },
  MEASURED_PLAYWRIGHT: {
    label: 'E2E',
    labelEn: 'Playwright Empirical',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: Playwright pengujian fungsional E2E',
    ariaLabelEn: 'Measured: Playwright E2E empirical runner',
  },
  EMPIRICAL_PLAYWRIGHT: {
    label: 'E2E',
    labelEn: 'Playwright Empirical',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: Playwright pengujian fungsional E2E',
    ariaLabelEn: 'Measured: Playwright E2E empirical runner',
  },
  MEASURED_PIXEL_DIFF: {
    label: 'Pixel Diff',
    labelEn: 'Pixel Diff',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: perbandingan piksel visual screenshot',
    ariaLabelEn: 'Measured: visual screenshot pixel diff comparison',
  },
  MEASURED_HTTP_PROBE: {
    label: 'Probe HTTP',
    labelEn: 'HTTP Probe',
    colorClass: 'text-sky-400 bg-sky-950/60 border-sky-800/60',
    ariaLabel: 'Probe konkurensi HTTP ringan (bukan beban k6)',
    ariaLabelEn: 'Measured lightweight HTTP concurrency probe (not k6 load)',
  },
  EMPIRICAL_JOURNEY_RECORDING: {
    label: 'Rekaman Perjalanan',
    labelEn: 'Journey Recording',
    colorClass: 'text-teal-300 bg-teal-950/60 border-teal-700/60',
    ariaLabel: 'Rekaman alur interaksi pengguna nyata pada sesi browser terpandu',
    ariaLabelEn: 'Recorded user interaction journey from guided browser session',
  },
  EMPIRICAL_API: {
    label: 'API Empiris',
    labelEn: 'API Empirical',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Eksekusi kontrak dan rangkaian API nyata',
    ariaLabelEn: 'Measured empirical API contract & chain execution',
  },
  EMPIRICAL_SCHEMATHESIS: {
    label: 'Fuzz Schemathesis',
    labelEn: 'Schemathesis Fuzz',
    colorClass: 'text-emerald-300 bg-emerald-950/60 border-emerald-700/60',
    ariaLabel: 'Uji properti OpenAPI nyata dengan Schemathesis',
    ariaLabelEn: 'Empirical OpenAPI property-based fuzzing with Schemathesis',
  },
  HUMAN_VERIFIED: {
    label: 'Terverifikasi Manusia',
    labelEn: 'Human Verified',
    colorClass: 'text-teal-200 bg-teal-950/70 border-teal-600/70',
    ariaLabel: 'Dikurasi & dikunci secara eksplisit oleh Technical Writer',
    ariaLabelEn: 'Explicitly curated & locked by Technical Writer',
  },
  STATIC_ANALYSIS: {
    label: 'Statik',
    labelEn: 'Static',
    colorClass: 'text-violet-300 bg-violet-950/60 border-violet-800/60',
    ariaLabel: 'Analisis statik AST, kode, atau skema',
    ariaLabelEn: 'Static AST, source code, or schema analysis',
  },
  OBSERVED_TRAFFIC: {
    label: 'Teramati',
    labelEn: 'Observed',
    colorClass: 'text-indigo-300 bg-indigo-950/60 border-indigo-800/60',
    ariaLabel: 'Teramati langsung dari rekaman trafik HAR atau crawl',
    ariaLabelEn: 'Observed directly from recorded HAR traffic or crawl',
  },
  REPLAY: {
    label: 'Replay',
    labelEn: 'Replay',
    colorClass: 'text-amber-400 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Mode Replay: bukan sistem langsung',
    ariaLabelEn: 'Replay mode: non-live target fixture',
  },
  RECORDED_REPLAY_FIXTURE: {
    label: 'Replay HAR',
    labelEn: 'HAR Replay',
    colorClass: 'text-amber-400 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Fixture Replay Offline Terekam (Recorded HAR Staging Replay)',
    ariaLabelEn: 'Recorded offline HAR staging replay fixture',
  },
  OFFLINE_SANDBOX_MIRROR: {
    label: 'Sandbox Mirror',
    labelEn: 'Sandbox Mirror',
    colorClass: 'text-cyan-400 bg-cyan-950/60 border-cyan-800/60',
    ariaLabel: 'Mirror Web Sandbox Offline Lokal (127.0.0.1)',
    ariaLabelEn: 'Local offline sandbox web mirror (127.0.0.1)',
  },
  TEMPLATE_UNVALIDATED: {
    label: 'Templat Belum Divalidasi',
    labelEn: 'Unvalidated Template',
    colorClass: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Templat skrip statis yang belum divalidasi sintaks maupun dijalankan dengan exit code 0',
    ariaLabelEn: 'Static script template unvalidated and not executed with exit code 0',
  },
  INFERRED: {
    label: 'Inferensi',
    labelEn: 'Inferred',
    colorClass: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Inferensi heuristik sistem',
    ariaLabelEn: 'System heuristic inference',
  },
  ESTIMATED: {
    label: 'Estimasi',
    labelEn: 'Estimated',
    colorClass: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Estimasi rumus atau asumsi',
    ariaLabelEn: 'Formula or heuristic estimation',
  },
  SIMULATED: {
    label: 'Simulasi',
    labelEn: 'Simulated',
    colorClass: 'text-purple-300 bg-purple-950/60 border-purple-800/60',
    ariaLabel: 'Simulasi atau contoh ilustratif',
    ariaLabelEn: 'Simulated or illustrative example',
  },
  NOT_RUN: {
    label: 'Belum dijalankan',
    labelEn: 'Not Run',
    colorClass: 'text-zinc-400 bg-zinc-800/60 border-zinc-700/60',
    ariaLabel: 'Belum dijalankan',
    ariaLabelEn: 'Not Run',
  },
};

export function EvidenceChip({
  provenance,
  hasPlaywrightTrace = false,
  isStale = false,
  locale: localeProp,
  className = '',
}: EvidenceChipProps) {
  const { locale: ctxLocale } = useStudioLocale();
  const locale = localeProp ?? ctxLocale;

  if (isStale) {
    return (
      <span
        role="status"
        aria-label={locale === 'id' ? 'Data basi — dikompilasi dengan engine lama' : 'Stale data — compiled with an older engine'}
        title={locale === 'id' ? 'Data basi — dikompilasi dengan engine lama' : 'Stale data — compiled with an older engine'}
        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono border uppercase tracking-wider font-semibold select-none text-amber-300 bg-amber-950/70 border-amber-800/80 ${className}`}
      >
        {locale === 'id' ? 'Basi' : 'Stale'}
      </span>
    );
  }

  const normProv: Provenance = migrateLegacyProvenance(provenance, hasPlaywrightTrace);
  const cfg = PROVENANCE_MAP[normProv] || PROVENANCE_MAP.NOT_RUN;
  const displayLabel = locale === 'id' ? cfg.label : cfg.labelEn;
  const displayAria = locale === 'id' ? cfg.ariaLabel : cfg.ariaLabelEn;

  return (
    <span
      role="status"
      aria-label={displayAria}
      title={displayAria}
      className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-sans border tracking-wide font-semibold select-none whitespace-nowrap shrink-0 ${cfg.colorClass} ${className}`}
    >
      {displayLabel}
    </span>
  );
}

'use client';

import React from 'react';
import { type Provenance, migrateLegacyProvenance } from '@/types/provenance';
import { useStudioLocale } from '@/lib/i18n';

export interface EvidenceChipProps {
  provenance?: Provenance | string | null;
  hasPlaywrightTrace?: boolean;
  isStale?: boolean;
  className?: string;
}

interface ProvenanceConfig {
  label: string;
  labelEn?: string;
  colorClass: string;
  ariaLabel: string;
}

const PROVENANCE_MAP: Record<Provenance, ProvenanceConfig> = {
  MEASURED_K6: {
    label: 'k6',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: k6 pengujian beban',
  },
  MEASURED_PLAYWRIGHT: {
    label: 'E2E',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: Playwright pengujian fungsional E2E',
  },
  MEASURED_PIXEL_DIFF: {
    label: 'Pixel Diff',
    colorClass: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/60',
    ariaLabel: 'Alat ukur nyata: perbandingan piksel visual screenshot',
  },
  MEASURED_HTTP_PROBE: {
    label: 'Probe HTTP',
    colorClass: 'text-sky-400 bg-sky-950/60 border-sky-800/60',
    ariaLabel: 'Probe konkurensi HTTP ringan (bukan beban k6)',
  },
  EMPIRICAL_JOURNEY_RECORDING: {
    label: 'Rekaman Perjalanan',
    labelEn: 'Journey Recording',
    colorClass: 'text-teal-300 bg-teal-950/60 border-teal-700/60',
    ariaLabel: 'Rekaman alur interaksi pengguna nyata pada sesi browser terpandu',
  },
  STATIC_ANALYSIS: {
    label: 'Statik',
    colorClass: 'text-violet-300 bg-violet-950/60 border-violet-800/60',
    ariaLabel: 'Analisis statik AST, kode, atau skema',
  },
  OBSERVED_TRAFFIC: {
    label: 'Teramati',
    colorClass: 'text-indigo-300 bg-indigo-950/60 border-indigo-800/60',
    ariaLabel: 'Teramati langsung dari rekaman trafik HAR atau crawl',
  },
  REPLAY: {
    label: 'Replay',
    colorClass: 'text-amber-400 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Mode Replay: bukan sistem langsung',
  },
  RECORDED_REPLAY_FIXTURE: {
    label: 'Replay HAR',
    colorClass: 'text-amber-400 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Fixture Replay Offline Terekam (Recorded HAR Staging Replay)',
  },
  OFFLINE_SANDBOX_MIRROR: {
    label: 'Sandbox Mirror',
    colorClass: 'text-cyan-400 bg-cyan-950/60 border-cyan-800/60',
    ariaLabel: 'Mirror Web Sandbox Offline Lokal (127.0.0.1)',
  },
  TEMPLATE_UNVALIDATED: {
    label: 'Templat Belum Divalidasi',
    labelEn: 'Unvalidated Template',
    colorClass: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Templat skrip statis yang belum divalidasi sintaks maupun dijalankan dengan exit code 0',
  },
  INFERRED: {
    label: 'Inferensi',
    colorClass: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Inferensi heuristik sistem',
  },
  ESTIMATED: {
    label: 'Estimasi',
    colorClass: 'text-amber-300 bg-amber-950/60 border-amber-800/60',
    ariaLabel: 'Estimasi rumus atau asumsi',
  },
  SIMULATED: {
    label: 'Simulasi',
    colorClass: 'text-purple-300 bg-purple-950/60 border-purple-800/60',
    ariaLabel: 'Simulasi atau contoh ilustratif',
  },
  NOT_RUN: {
    label: 'Belum dijalankan',
    colorClass: 'text-zinc-400 bg-zinc-800/60 border-zinc-700/60',
    ariaLabel: 'Belum dijalankan',
  },
};

export function EvidenceChip({
  provenance,
  hasPlaywrightTrace = false,
  isStale = false,
  className = '',
}: EvidenceChipProps) {
  const { locale } = useStudioLocale();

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
  const displayLabel = locale === 'id' ? cfg.label : cfg.labelEn || cfg.label;

  return (
    <span
      role="status"
      aria-label={cfg.ariaLabel}
      title={cfg.ariaLabel}
      className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-sans border tracking-wide font-semibold select-none ${cfg.colorClass} ${className}`}
    >
      {displayLabel}
    </span>
  );
}

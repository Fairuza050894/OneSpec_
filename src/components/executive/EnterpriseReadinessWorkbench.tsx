'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock, Download, RefreshCw, ShieldCheck, Upload } from 'lucide-react';

interface ReadinessCheck {
  id: string;
  group: string;
  ready: boolean;
  state: string;
  evidence: string;
}

interface ReadinessPayload {
  provenance: string;
  generatedAt: string;
  checks: ReadinessCheck[];
  summary: { readyCount: number; totalCount: number; checklistCompletionPercent: number; note: string };
  architecture: { modules: number; dependencyEdges: number; circularDependencies: number };
  validationGate: { status: string; missingKinds: string[]; provenance: string };
  coverage: { status?: string; linePercent?: number | null; thresholdLinePercent?: number; thresholdMet?: boolean };
  backup: { status: string; manifestPath: string | null; createdAt: string | null; encrypted: boolean | null };
  toolchain: { available: string[]; unavailable: Array<{ id: string; status: string; installHint: string }> };
  licenseRegister: { present: boolean; runtimeExceptions: string[]; developmentExceptions: string[] };
}

export interface EnterpriseReadinessWorkbenchProps {
  locale: 'en' | 'id';
  appName?: string;
  projectId?: string;
}

function statusTone(ready: boolean): string {
  return ready
    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-400/30'
    : 'bg-amber-500/10 text-amber-200 border-amber-400/30';
}

export function EnterpriseReadinessWorkbench({ locale, appName, projectId }: EnterpriseReadinessWorkbenchProps) {
  const t = useCallback((id: string, en: string) => (locale === 'id' ? id : en), [locale]);
  const [readiness, setReadiness] = useState<ReadinessPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadReadiness = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/platform/readiness', { cache: 'no-store' });
      const json = (await res.json()) as { success?: boolean; readiness?: ReadinessPayload; error?: string };
      if (!res.ok || !json.success || !json.readiness) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setReadiness(json.readiness);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReadiness();
  }, [loadReadiness]);

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    setImportNotice(null);
    if (file.size > 2 * 1024 * 1024) {
      setImportError(t('Berkas melebihi batas 2 MiB.', 'File exceeds the 2 MiB limit.'));
      return;
    }
    try {
      const content = await file.text();
      const res = await fetch('/api/integrations/testaccino', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, content }),
      });
      const json = (await res.json()) as { success?: boolean; summary?: { totalCases: number }; error?: string };
      if (!res.ok || !json.success || !json.summary) throw new Error(json.error || `HTTP ${res.status}`);
      setImportNotice(
        t(
          `Berhasil mengimpor ${json.summary.totalCases} kasus uji sebagai draf belum dieksekusi.`,
          `Imported ${json.summary.totalCases} test cases as unexecuted drafts.`
        )
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  const qaForceHref = `/api/sdlc/automation-bundle?format=qaforce${projectId ? `&projectId=${encodeURIComponent(projectId)}` : ''}`;
  const missingEvidence = readiness?.validationGate.missingKinds || [];

  return (
    <div
      data-testid="enterprise-readiness-workbench"
      className="h-full min-h-0 overflow-y-auto bg-[#0B0D12] border border-white/[0.08] rounded-xl p-4 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white break-words">
              {t('Kesiapan Enterprise & Integrasi QA', 'Enterprise Readiness & QA Integrations')}
            </h2>
          </div>
          <p className="text-sm text-zinc-400 mt-1 break-words">
            {t(
              'Pemeriksaan runtime yang terukur dan gerbang bukti eksternal. Status ini bukan sertifikasi produksi.',
              'Measured runtime checks and external evidence gates. These statuses are not production certification.'
            )}
          </p>
          {appName ? <p className="text-xs text-zinc-400 mt-1 break-words">{appName}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => void loadReadiness()}
          disabled={loading}
          data-testid="enterprise-readiness-refresh"
          className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t('Muat ulang', 'Refresh')}</span>
        </button>
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-200 break-words">
          {error}
        </div>
      ) : null}

      {loading && !readiness ? (
        <div className="flex items-center gap-2 text-sm text-zinc-300">
          <Clock className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <span>{t('Memuat pemeriksaan kesiapan...', 'Loading readiness checks...')}</span>
        </div>
      ) : null}

      {readiness ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-1">
              <div className="text-xs text-zinc-400">{t('Daftar periksa siap', 'Checklist ready')}</div>
              <div className="text-xl font-semibold text-white" data-testid="readiness-summary-count">
                {readiness.summary.readyCount}/{readiness.summary.totalCount}
              </div>
              <div className="text-xs text-zinc-400">{readiness.summary.checklistCompletionPercent}%</div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-1">
              <div className="text-xs text-zinc-400">{t('Siklus dependensi', 'Circular dependencies')}</div>
              <div className="text-xl font-semibold text-white" data-testid="readiness-cycle-count">
                {readiness.architecture.circularDependencies}
              </div>
              <div className="text-xs text-zinc-400">
                {readiness.architecture.modules} {t('modul', 'modules')} · {readiness.architecture.dependencyEdges} {t('tepi', 'edges')}
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-1">
              <div className="text-xs text-zinc-400">{t('Cakupan baris', 'Line coverage')}</div>
              <div className="text-xl font-semibold text-white">
                {readiness.coverage.status === 'MEASURED' && typeof readiness.coverage.linePercent === 'number'
                  ? `${readiness.coverage.linePercent}%`
                  : t('BELUM DIUKUR', 'NOT_RUN')}
              </div>
              <div className="text-xs text-zinc-400">
                {t('Ambang', 'Threshold')}: {readiness.coverage.thresholdLinePercent ?? 70}%
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-1">
              <div className="text-xs text-zinc-400">{t('Gerbang bukti eksternal', 'External evidence gate')}</div>
              <div
                className={`text-sm font-semibold break-words ${
                  readiness.validationGate.status === 'READY_FOR_PRODUCTION_REVIEW' ? 'text-emerald-300' : 'text-amber-200'
                }`}
              >
                {readiness.validationGate.status === 'READY_FOR_PRODUCTION_REVIEW'
                  ? t('SIAP UNTUK TINJAUAN', 'READY FOR REVIEW')
                  : t('TERBLOKIR BUKTI EKSTERNAL', 'BLOCKED: EXTERNAL EVIDENCE')}
              </div>
              <div className="text-xs text-zinc-400 break-words">
                {missingEvidence.length > 0
                  ? `${t('Belum ada', 'Missing')}: ${missingEvidence.join(', ')}`
                  : t('Semua jenis bukti terdaftar', 'All evidence kinds registered')}
              </div>
            </div>
          </div>

          <section className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">
                {t('Integrasi QA & Ekspor', 'QA Integrations & Exports')}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={qaForceHref}
                data-testid="qaforce-export-link"
                className="h-9 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-100 text-sm font-medium inline-flex items-center gap-2"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{t('Unduh QA Force YAML', 'Download QA Force YAML')}</span>
              </a>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                data-testid="testaccino-import-btn"
                className="h-9 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-600 text-zinc-100 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{t('Impor artefak Testaccino', 'Import Testaccino artifact')}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".spec.ts,.feature,.csv"
                data-testid="testaccino-file-input"
                className="hidden"
                aria-label={t('Pilih artefak ekspor Testaccino', 'Choose Testaccino export artifact')}
                onChange={(event) => void handleImportFile(event)}
              />
            </div>
            <p className="text-xs text-zinc-400 break-words">
              {t(
                'Impor hanya menerima .spec.ts, .feature, atau .csv hasil ekspor pengguna; biner dan arsip sumber ditolak.',
                'Import accepts only user-exported .spec.ts, .feature, or .csv artifacts; binaries and source archives are rejected.'
              )}
            </p>
            {importNotice ? (
              <div role="status" className="rounded-md border border-emerald-400/30 bg-emerald-500/10 p-2 text-sm text-emerald-200 break-words">
                {importNotice}
              </div>
            ) : null}
            {importError ? (
              <div role="alert" className="rounded-md border border-red-400/40 bg-red-500/10 p-2 text-sm text-red-200 break-words">
                {importError}
              </div>
            ) : null}
          </section>

          <section className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              {t('Status kapabilitas runtime', 'Runtime capability status')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {readiness.checks.map((check) => (
                <div
                  key={check.id}
                  className="rounded-lg border border-white/[0.08] bg-[#0B0D12] p-3 min-w-0 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-zinc-100 break-all">{check.id}</span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${statusTone(check.ready)}`}>
                      {check.ready ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{check.group}</span>
                    </span>
                  </div>
                  <div className="text-xs text-zinc-300 break-words">{check.state}</div>
                  <div className="text-xs text-zinc-400 break-words">{check.evidence}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-2">
              <h3 className="text-sm font-semibold text-white">{t('Pemulihan & retensi cadangan', 'Backup & retention')}</h3>
              <div className="text-sm text-zinc-200 break-words">
                {readiness.backup.status === 'AVAILABLE'
                  ? `${t('Cadangan tersedia', 'Backup available')}: ${readiness.backup.createdAt || ''}`
                  : t('Belum ada cadangan terverifikasi', 'No verified backup run recorded')}
              </div>
              <p className="text-xs text-zinc-400 break-words">
                {t(
                  'Jalankan pnpm backup:vault secara terjadwal; retensi default 30 hari dan dukungan enkripsi AES-256-GCM.',
                  'Schedule pnpm backup:vault; default retention is 30 days with optional AES-256-GCM encryption.'
                )}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.08] bg-[#101217] p-3 space-y-2">
              <h3 className="text-sm font-semibold text-white">{t('Alat eksternal terdeteksi', 'Detected external tools')}</h3>
              <div className="text-sm text-zinc-200">
                {readiness.toolchain.available.length} {t('tersedia', 'available')} · {readiness.toolchain.unavailable.length} {t('tidak terpasang', 'unavailable')}
              </div>
              {readiness.toolchain.unavailable.length > 0 ? (
                <ul className="space-y-1">
                  {readiness.toolchain.unavailable.slice(0, 5).map((tool) => (
                    <li key={tool.id} className="text-xs text-zinc-300 break-words">
                      {tool.id}: {tool.status} — {tool.installHint}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>

          <p className="text-xs text-zinc-400 break-words">{readiness.summary.note}</p>
        </>
      ) : null}
    </div>
  );
}

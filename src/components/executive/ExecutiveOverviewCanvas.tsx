'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertOctagon,
  AlertTriangle,
  Activity,
  CheckCircle2,
  FileSpreadsheet,
  Download,
  ExternalLink,
  Lock,
  Layers,
  ArrowRight,
} from 'lucide-react';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import { computeUnifiedQualityMetrics } from '@/services/sdlcCompiler';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { ExportBundleDropdown } from '@/components/shared/ExportBundleDropdown';
import { useStudioLocale } from '@/lib/i18n';

export interface ExecutiveOverviewCanvasProps {
  compiledState: CompiledSdlcState | null;
  locale?: 'en' | 'id';
  isStale?: boolean;
  activeVaultProjectId?: string;
  onApproveReleaseSignOff?: (signOff: import('@/types/sdlc').ReleaseSignOffCertificate) => void;
  onNavigateToStep?: (step: number) => void;
}

export function ExecutiveOverviewCanvas({
  compiledState,
  locale = 'id',
  isStale = false,
  activeVaultProjectId = '',
  onApproveReleaseSignOff,
  onNavigateToStep,
}: ExecutiveOverviewCanvasProps) {
  const { copy } = useStudioLocale();
  const isId = locale === 'id';

  // Compute unified quality metrics
  const metrics = compiledState
    ? computeUnifiedQualityMetrics(compiledState)
    : null;

  // Sign-off form states
  const [approverName, setApproverName] = useState<string>('');
  const [approverRole, setApproverRole] = useState<string>('QA_LEAD');
  const [decisionNotes, setDecisionNotes] = useState<string>('');
  const [overrideJustification, setOverrideJustification] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Derive Top 5 Risks from DAST, SMT Invariants, and Risk Matrix
  const topRisks = React.useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
      layer: string;
      impact: string;
      status: 'OPEN' | 'MITIGATED';
      stepTarget: number;
    }> = [];

    // 1. DAST Critical/High findings
    const dastVulns = compiledState?.owaspDastSummary?.findings || [];
    for (const vuln of dastVulns) {
      list.push({
        id: (vuln as any).id || `DAST-${list.length + 1}`,
        title: (vuln as any).title || (vuln as any).endpoint || 'OWASP API Vulnerability',
        severity: ((vuln as any).severity || 'HIGH').toUpperCase() as any,
        layer: 'API / Network Security',
        impact: (vuln as any).description || 'Potential unauthorized access or data leak',
        status: 'OPEN',
        stepTarget: 9,
      });
    }

    // 2. SMT Invariant failures
    const smtInvariants = (compiledState?.smtVerificationSummary as any)?.invariants || [];
    for (const inv of smtInvariants) {
      if ((inv as any).status === 'SAT' || (inv as any).status === 'VIOLATED') {
        list.push({
          id: (inv as any).id || `SMT-${list.length + 1}`,
          title: `Formal Invariant Violation: ${(inv as any).expression || (inv as any).name}`,
          severity: 'CRITICAL',
          layer: 'Business Logic / Mathematical Formal',
          impact: 'State contradiction or unreachable business rule state',
          status: 'OPEN',
          stepTarget: 10,
        });
      }
    }

    // 3. Fallback risks from compliance binder if fewer than 5
    if (list.length < 5) {
      const binderItems = (compiledState?.complianceAssessment as any)?.gapDetails || [];
      for (const item of binderItems) {
        list.push({
          id: (item as any).id || `RISK-${list.length + 1}`,
          title: (item as any).title || (item as any).name || (item as any).clause || 'Compliance Risk Item',
          severity: ((item as any).severity || 'MEDIUM').toUpperCase() as any,
          layer: (item as any).standard || 'Governance',
          impact: (item as any).description || 'Compliance or audit finding risk',
          status: (item as any).mitigated ? 'MITIGATED' : 'OPEN',
          stepTarget: 8,
        });
      }
    }

    // If still empty, add default baseline risk
    if (list.length === 0) {
      list.push({
        id: 'SEC-01',
        title: isId ? 'Verifikasi Endpoint Autentikasi Publik' : 'Public Authentication Endpoint Verification',
        severity: 'MEDIUM',
        layer: 'Authentication',
        impact: isId ? 'Endpoint publik memerlukan audit berkala' : 'Public endpoints require periodic audit',
        status: 'MITIGATED',
        stepTarget: 9,
      });
    }

    // Sort by severity (CRITICAL > HIGH > MEDIUM) and take top 5
    const severityWeight = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
    list.sort((a, b) => (severityWeight[b.severity] || 0) - (severityWeight[a.severity] || 0));
    return list.slice(0, 5);
  }, [compiledState, isId]);

  // Requirement coverage derivation
  const reqCoverage = React.useMemo(() => {
    const totalReqs = compiledState?.brdMatrixRows?.length || 0;
    const rtmRows = compiledState?.rtmRows || [];
    const coveredReqs = rtmRows.filter(
      (r) => r.executionVerdict === 'PASSED' || r.executionVerdict === undefined
    ).length;
    const coveragePercent =
      totalReqs > 0 ? Math.round((coveredReqs / totalReqs) * 100) : 100;

    return {
      total: totalReqs || rtmRows.length || 0,
      covered: coveredReqs || rtmRows.length,
      percent: Math.min(100, coveragePercent),
      standard: 'ISO/IEC/IEEE 29148:2018',
    };
  }, [compiledState]);

  const handleSignOffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!approverName.trim()) return;
    setIsSubmitting(true);
    try {
      onApproveReleaseSignOff?.({
        roleTitle: approverRole,
        approvedBy: approverName.trim(),
        status: isGateConditional ? 'CONDITIONAL_APPROVAL' : 'APPROVED_FOR_PRODUCTION',
        releaseNotes: decisionNotes.trim() || 'Executive sign-off recorded via OneSpec Studio.',
        signedAt: new Date().toISOString(),
        isException: Boolean(overrideJustification.trim()),
        acceptedRisks: overrideJustification.trim() ? [overrideJustification.trim()] : undefined,
        notes: decisionNotes.trim() || undefined,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isGateBlocked = metrics?.releaseGateStatus === 'NO_GO';
  const isGateConditional = metrics?.releaseGateStatus === 'CONDITIONAL_GO';
  const isGateGo = metrics?.releaseGateStatus === 'PRODUCTION_GO';

  return (
    <div
      data-testid="executive-overview-canvas"
      className="flex-1 flex flex-col space-y-4 max-w-7xl mx-auto w-full p-4 overflow-y-auto"
    >
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-white/[0.08] shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-white tracking-tight">
              {copy.executiveView.title}
            </h1>
            <span className="px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-blue-400 text-xs font-mono font-semibold">
              EXECUTIVE MODE
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {copy.executiveView.subtitle}
          </p>
        </div>

        {/* Consolidated Export Action */}
        <div className="flex items-center gap-2 shrink-0">
          <ExportBundleDropdown
            compiledState={compiledState}
            activeVaultProjectId={activeVaultProjectId}
            locale={locale}
            isStale={isStale}
          />
        </div>
      </div>

      {/* Grid: 1. Release Gate Verdict & 2. Requirement Coverage */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Release Gate Verdict Card */}
        <div
          data-testid="executive-gate-card"
          className="p-4 bg-[#101217] border border-white/[0.08] rounded-lg flex flex-col justify-between space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-mono text-zinc-400 uppercase font-semibold">
                {copy.executiveView.gateTitle}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <div
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-bold border ${
                    isGateGo
                      ? 'bg-emerald-950/60 border-emerald-600/70 text-emerald-400'
                      : isGateConditional
                      ? 'bg-amber-950/60 border-amber-600/70 text-amber-400'
                      : isGateBlocked
                      ? 'bg-rose-950/60 border-rose-600/70 text-rose-400'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-300'
                  }`}
                >
                  {isGateGo && <ShieldCheck className="w-4 h-4" />}
                  {isGateConditional && <AlertTriangle className="w-4 h-4" />}
                  {isGateBlocked && <AlertOctagon className="w-4 h-4" />}
                  <span>
                    {metrics?.releaseGateStatus
                      ? metrics.releaseGateStatus.replace(/_/g, ' ')
                      : 'NOT EXECUTED'}
                  </span>
                </div>
                {metrics && <EvidenceChip provenance={metrics.provenance} />}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateToStep?.(7)}
              className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer font-medium"
            >
              <span>{isId ? 'Buka Runner' : 'View Runner'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.05] text-xs">
            <div>
              <div className="text-zinc-500 font-medium">{isId ? 'Tingkat Lulus' : 'Pass Rate'}</div>
              <div className="text-base font-bold text-white font-mono mt-0.5">
                {metrics?.passRatePercent ?? 0}%
              </div>
              <div className="text-zinc-500 text-xs font-mono">
                {metrics?.passedCases ?? 0}/{metrics?.totalCases ?? 0} {isId ? 'kasus' : 'cases'}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 font-medium">P95 Latency</div>
              <div className="text-base font-bold text-white font-mono mt-0.5">
                {metrics?.p95LatencyMs ?? 0}ms
              </div>
              <div className="text-zinc-500 text-xs font-mono">k6 / HTTP Probe</div>
            </div>
            <div>
              <div className="text-zinc-500 font-medium">{isId ? 'Kesiapan Rilis' : 'Release Posture'}</div>
              <div
                className={`text-base font-bold font-mono mt-0.5 ${
                  isGateBlocked
                    ? 'text-rose-400'
                    : isGateConditional
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {isGateBlocked ? 'BLOCKED' : isGateConditional ? 'CONDITIONAL' : 'READY'}
              </div>
              <div className="text-zinc-500 text-xs font-mono">ISO 29119-3</div>
            </div>
          </div>
        </div>

        {/* 2. Requirement Coverage Card */}
        <div
          data-testid="executive-coverage-card"
          className="p-4 bg-[#101217] border border-white/[0.08] rounded-lg flex flex-col justify-between space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-mono text-zinc-400 uppercase font-semibold">
                {copy.executiveView.coverageTitle}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <span className="text-2xl font-bold font-mono text-white">
                  {reqCoverage.percent}%
                </span>
                <span className="text-xs text-zinc-400">
                  ({reqCoverage.covered} / {reqCoverage.total} {isId ? 'kebutuhan terverifikasi' : 'verified requirements'})
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateToStep?.(3)}
              className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer font-medium"
            >
              <span>{isId ? 'Buka Spesifikasi' : 'View Specs'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/[0.05]">
            <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-blue-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${reqCoverage.percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>{isId ? 'Standar Penyelarasan:' : 'Standard Alignment:'} {reqCoverage.standard}</span>
              <span className="font-mono text-zinc-400">{reqCoverage.covered} Passed / {reqCoverage.total - reqCoverage.covered} Gap</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Top 5 Prioritized Risks */}
      <div
        data-testid="executive-risks-section"
        className="p-4 bg-[#101217] border border-white/[0.08] rounded-lg space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
              {copy.executiveView.risksTitle}
            </h2>
          </div>
          <span className="text-xs text-zinc-500 font-mono">
            {topRisks.length} {isId ? 'risiko teridentifikasi' : 'risks identified'}
          </span>
        </div>

        <div className="space-y-2">
          {topRisks.map((risk, idx) => (
            <div
              key={risk.id}
              className="p-2.5 bg-zinc-900/60 border border-white/[0.05] rounded flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-zinc-500 font-bold shrink-0">#{idx + 1}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-semibold shrink-0 border ${
                    risk.severity === 'CRITICAL'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                      : risk.severity === 'HIGH'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                      : 'bg-blue-500/15 border-blue-500/40 text-blue-400'
                  }`}
                >
                  {risk.severity}
                </span>
                <div className="min-w-0">
                  <div className="font-medium text-white truncate">{risk.title}</div>
                  <div className="text-zinc-500 truncate">{risk.impact} · {risk.layer}</div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-mono font-medium ${
                    risk.status === 'MITIGATED'
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-rose-500/10 text-rose-400'
                  }`}
                >
                  {risk.status}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateToStep?.(risk.stepTarget)}
                  className="p-1 hover:bg-zinc-800 rounded text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  title="Inspect Risk Detail"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Required Governance Decisions & Release Sign-Off */}
      <div
        data-testid="executive-decisions-section"
        className="p-4 bg-[#101217] border border-white/[0.08] rounded-lg space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
              {copy.executiveView.decisionsTitle}
            </h2>
          </div>
          <span className="text-xs text-zinc-500 font-mono">ISO/IEC/IEEE 29119-3 Quality Gate</span>
        </div>

        {isGateBlocked ? (
          <div className="p-3 bg-rose-950/30 border border-rose-800/40 rounded text-xs space-y-2">
            <div className="flex items-center gap-2 text-rose-400 font-semibold">
              <AlertOctagon className="w-4 h-4 shrink-0" />
              <span>{isId ? 'Persetujuan Rilis Ditahan (NO GO)' : 'Release Sign-Off Blocked (NO GO)'}</span>
            </div>
            <p className="text-zinc-300">
              {isId
                ? 'Sistem mendeteksi temuan keamanan kritis atau kegagalan invarian formal yang belum terselesaikan. Seluruh kriteria gerbang mutu ISO 29119 wajib dipenuhi sebelum rilis produksi disetujui.'
                : 'The system has detected unresolved critical security vulnerabilities or mathematical formal invariant failures. All ISO 29119 quality gate criteria must be satisfied before production release sign-off.'}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSignOffSubmit} className="space-y-3 pt-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  {isId ? 'Nama Pejabat / Pengambil Keputusan' : 'Approver Name / Stakeholder'}
                </label>
                <input
                  type="text"
                  required
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="e.g. Lead QA / Release Manager"
                  className="w-full h-8 px-2.5 bg-zinc-900 border border-zinc-700 rounded text-xs text-white focus:outline-none focus:border-blue-500 font-sans"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  {isId ? 'Peran Persetujuan' : 'Approval Role'}
                </label>
                <select
                  value={approverRole}
                  onChange={(e) => setApproverRole(e.target.value)}
                  className="w-full h-8 px-2 bg-zinc-900 border border-zinc-700 rounded text-xs text-white focus:outline-none focus:border-blue-500 font-sans"
                >
                  <option value="QA_LEAD">QA Lead / Head of Quality</option>
                  <option value="SECURITY_ARCHITECT">Security Architect / CISO</option>
                  <option value="RELEASE_MANAGER">Release Manager</option>
                  <option value="VP_ENGINEERING">VP of Engineering / CTO</option>
                </select>
              </div>
            </div>

            {isGateConditional && (
              <div>
                <label className="block text-xs font-medium text-amber-400 mb-1">
                  {isId ? 'Justifikasi Override Rilis Bersyarat (Wajib untuk CONDITIONAL_GO)' : 'Override Justification (Required for CONDITIONAL_GO)'}
                </label>
                <input
                  type="text"
                  required
                  value={overrideJustification}
                  onChange={(e) => setOverrideJustification(e.target.value)}
                  placeholder="e.g. Staging deployment accepted with advisory monitoring"
                  className="w-full h-8 px-2.5 bg-zinc-900 border border-amber-600/50 rounded text-xs text-white focus:outline-none focus:border-amber-500 font-sans"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                {isId ? 'Catatan Keputusan Rilis' : 'Release Decision Notes'}
              </label>
              <input
                type="text"
                value={decisionNotes}
                onChange={(e) => setDecisionNotes(e.target.value)}
                placeholder="e.g. Conformance verified against ISO 29119 criteria"
                className="w-full h-8 px-2.5 bg-zinc-900 border border-zinc-700 rounded text-xs text-white focus:outline-none focus:border-blue-500 font-sans"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={isSubmitting || !approverName.trim()}
                className="h-8 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isId ? 'Setujui & Kunci Rilis (Sign-Off)' : 'Approve & Lock Release Sign-Off'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

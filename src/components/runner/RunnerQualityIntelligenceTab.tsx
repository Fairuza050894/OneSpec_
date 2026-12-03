'use client';

import React, { useMemo } from 'react';
import { Activity, ShieldCheck, CheckCircle2, Play } from 'lucide-react';
import type { K6MetricSummary } from '@/types/sdlc';
import type { InAppLiveQaExecutionReport } from '@/services/liveMultiToolExecutorService';
import type { Measured } from '@/types/provenance';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { MetricValue } from '@/components/ui/MetricValue';
import { useStudioLocale } from '@/lib/i18n';

export interface RunnerQualityIntelligenceTabProps {
  totalCases: number;
  posCount: number;
  negCount: number;
  bvaCount: number;
  executedCount?: number;
  failedCount?: number;
  executionRunCount?: number;
  isId?: boolean;
  visualParityPercent: number | null;
  e3ShiftedPins: number | null;
  k6Metrics?: K6MetricSummary | null;
  selectedVus: number;
  liveQaReport?: InAppLiveQaExecutionReport | null;
  pillarStatuses: Record<
    string,
    { status: 'IDLE' | 'RUNNING' | 'VERIFIED' | 'NOT_RUN'; latencyMs: number; liveTrace: string }
  >;
  handleRunSinglePillar: (pillarId: string, pillarName: string) => void;
}

export function RunnerQualityIntelligenceTab({
  totalCases,
  posCount,
  negCount,
  bvaCount,
  executedCount = 0,
  failedCount = 0,
  executionRunCount = 0,
  isId: isIdProp,
  visualParityPercent,
  e3ShiftedPins,
  k6Metrics,
  selectedVus,
  liveQaReport,
  pillarStatuses,
  handleRunSinglePillar,
}: RunnerQualityIntelligenceTabProps) {
  const { locale, copy } = useStudioLocale();
  const isId = isIdProp ?? locale === 'id';
  const effectiveLocale: 'id' | 'en' = isId ? 'id' : 'en';
  const caps = liveQaReport?.engine4AiQaCapabilities?.capabilities;
  const g5 = liveQaReport?.engine5AiGuardrailsAudit;
  const e3 = liveQaReport?.engine3VisualDomDiff;
  const hasK6 = k6Metrics?.provenance === 'MEASURED_K6' || k6Metrics?.provenance === 'MEASURED_HTTP_PROBE';

  const canMeasureFlakiness = executedCount > 0 && executionRunCount >= 2;
  const flakeRiskPercent =
    canMeasureFlakiness &&
    caps?.flFlakyDetect?.suiteFlakinessRiskPercent !== null &&
    caps?.flFlakyDetect?.suiteFlakinessRiskPercent !== undefined
      ? caps.flFlakyDetect.suiteFlakinessRiskPercent
      : null;

  const activeClusters = useMemo(() => {
    if (failedCount === 0) return [];
    return (caps?.lgLogCluster?.clusters || []).filter((c) => c.incidentCount > 0);
  }, [caps?.lgLogCluster?.clusters, failedCount]);

  const securityGroundingScore = useMemo(() => {
    if (!g5) return null;
    const passedChecks = [
      g5.zeroHallucinatedTests.status === 'PASS',
      g5.zeroFalseConfidence.status === 'PASS',
      g5.zeroDataLeakage.status === 'PASS',
      g5.zeroFlakyAiAdvice.status === 'PASS',
      g5.zeroWeakAssertions.status === 'PASS',
    ].filter(Boolean).length;
    const checkScorePercent = Math.round((passedChecks / 5) * 100);
    if (g5.zeroDataLeakage.status === 'FAIL' || g5.zeroDataLeakage.unmaskedSecretsFound > 0) {
      return Math.min(checkScorePercent, g5.zeroHallucinatedTests.groundingScorePercent, 80);
    }
    return Math.min(checkScorePercent, g5.zeroHallucinatedTests.groundingScorePercent);
  }, [g5]);

  const pillars: Array<{
    id: string;
    number: string;
    name: string;
    metric: Measured<number>;
    unit?: string;
    sub: string;
  }> = [
    {
      id: '01-test-gen',
      number: '01',
      name: 'TEST SYNTHESIS',
      metric: {
        value: caps?.tgTestGen ? caps.tgTestGen.totalGeneratedScenarios : totalCases > 0 ? totalCases : null,
        unit: 'Cases',
        provenance: caps?.tgTestGen || totalCases > 0 ? 'STATIC_ANALYSIS' : 'NOT_RUN',
      },
      sub:
        caps?.tgTestGen || totalCases > 0
          ? `${posCount} Pos / ${negCount} Neg / ${bvaCount} BVA`
          : copy.step07.notRunLabel,
    },
    {
      id: '02-self-heal',
      number: '02',
      name: 'LOCATOR RESILIENCE',
      metric: {
        value: caps?.shSelfHeal ? caps.shSelfHeal.overallResilienceScorePercent : null,
        unit: '%',
        provenance: caps?.shSelfHeal ? 'STATIC_ANALYSIS' : 'NOT_RUN',
      },
      sub: caps?.shSelfHeal
        ? `${caps.shSelfHeal.totalLocatorsAnalyzed} Locators`
        : copy.step07.notRunLabel,
    },
    {
      id: '03-risk-predict',
      number: '03',
      name: 'FAILURE RATE',
      metric: {
        value: executedCount > 0 ? Math.round((failedCount / executedCount) * 100) : null,
        unit: '%',
        provenance: executedCount > 0 ? 'MEASURED_PLAYWRIGHT' : 'NOT_RUN',
      },
      sub: executedCount > 0 ? `${failedCount}/${executedCount} Failed` : copy.step07.notRunLabel,
    },
    {
      id: '04-flaky-detect',
      number: '04',
      name: 'DETERMINISM & FLAKE',
      metric: {
        value: flakeRiskPercent,
        unit: '%',
        provenance: flakeRiskPercent !== null ? 'MEASURED_PLAYWRIGHT' : 'NOT_RUN',
      },
      sub:
        flakeRiskPercent !== null && caps?.flFlakyDetect
          ? caps.flFlakyDetect.flakinessRating
          : copy.step07.notRunLabel,
    },
    {
      id: '05-root-cause',
      number: '05',
      name: 'FAILURE CLUSTERS',
      metric: {
        value: liveQaReport ? (failedCount > 0 ? activeClusters.length : 0) : null,
        unit: copy.step07.clustersUnit,
        provenance:
          failedCount > 0 && activeClusters.length > 0
            ? 'INFERRED'
            : executedCount > 0
            ? 'MEASURED_PLAYWRIGHT'
            : 'NOT_RUN',
      },
      sub:
        failedCount > 0 && activeClusters.length > 0
          ? activeClusters.map((c) => c.clusterId).slice(0, 3).join(', ')
          : executedCount > 0
          ? copy.step07.noFailuresLabel
          : copy.step07.notRunLabel,
    },
    {
      id: '06-cv-visual-gap',
      number: '06',
      name: 'VISUAL REGRESSION',
      metric: {
        value:
          e3?.provenance === 'MEASURED_PIXEL_DIFF' && visualParityPercent !== null
            ? visualParityPercent
            : null,
        unit: '%',
        provenance:
          e3?.provenance === 'MEASURED_PIXEL_DIFF' && visualParityPercent !== null
            ? 'MEASURED_PIXEL_DIFF'
            : 'NOT_RUN',
      },
      sub:
        e3?.provenance === 'MEASURED_PIXEL_DIFF' && e3ShiftedPins !== null
          ? `${e3ShiftedPins} Shifted Pins`
          : copy.step07.notRunLabel,
    },
    {
      id: '07-perf-anomaly',
      number: '07',
      name: 'LATENCY BENCHMARK',
      metric: {
        value: hasK6 && k6Metrics ? k6Metrics.latency.p95 : null,
        unit: 'ms',
        provenance: hasK6 ? k6Metrics!.provenance! : 'NOT_RUN',
      },
      sub:
        hasK6 && k6Metrics
          ? `p50: ${k6Metrics.latency.med}ms · ${selectedVus} VUs`
          : copy.step07.notRunLabel,
    },
    {
      id: '08-guardrails',
      number: '08',
      name: 'SECURITY & GROUNDING',
      metric: {
        value: securityGroundingScore,
        unit: '%',
        provenance: g5 ? 'STATIC_ANALYSIS' : 'NOT_RUN',
      },
      sub: g5
        ? `${g5.zeroDataLeakage.unmaskedSecretsFound} ${
            g5.zeroDataLeakage.unmaskedSecretsFound === 1
              ? copy.step07.leakFoundSingular
              : copy.step07.leakFoundPlural
          }`
        : copy.step07.notRunLabel,
    },
  ];

  const liveClusters = activeClusters;
  const guardrailItems = g5
    ? [
        {
          title: copy.step07.ruleGroundingLabel,
          desc: g5.zeroHallucinatedTests.evidence,
          status: `${g5.zeroHallucinatedTests.groundingScorePercent}%`,
          badge: g5.zeroHallucinatedTests.status,
        },
        {
          title: 'Zero False Confidence',
          desc: g5.zeroFalseConfidence.evidence,
          status: `${g5.zeroFalseConfidence.liveEmpiricalCount} Live / ${g5.zeroFalseConfidence.staticAstCount} AST`,
          badge: g5.zeroFalseConfidence.status,
        },
        {
          title: copy.step07.secretScanLabel,
          desc: g5.zeroDataLeakage.evidence,
          status: `${g5.zeroDataLeakage.unmaskedSecretsFound} ${
            g5.zeroDataLeakage.unmaskedSecretsFound === 1
              ? copy.step07.leakFoundSingular
              : copy.step07.leakFoundPlural
          }`,
          badge: g5.zeroDataLeakage.status,
        },
        {
          title: 'Locator Resilience Guard',
          desc: g5.zeroFlakyAiAdvice.evidence,
          status: `${g5.zeroFlakyAiAdvice.robustLocatorPercent}%`,
          badge: g5.zeroFlakyAiAdvice.status,
        },
        {
          title: 'Multi-Layer Assertions',
          desc: g5.zeroWeakAssertions.evidence,
          status: `${g5.zeroWeakAssertions.strongAssertionPercent}%`,
          badge: g5.zeroWeakAssertions.status,
        },
      ]
    : [];

  return (
    <div className="flex-1 flex flex-col space-y-3 overflow-y-auto p-1 min-h-0">
      {/* 8 QA Capabilities Scorecard */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {pillars.map((pillar) => {
          const liveData = pillarStatuses[pillar.id];
          const isRunning = liveData?.status === 'RUNNING';
          const isVerified = pillar.metric.value !== null && liveData?.status === 'VERIFIED';

          return (
            <div
              key={pillar.id}
              className="bg-[#101217] border border-white/[0.07] rounded-lg p-3 flex flex-col justify-between min-h-[96px] transition-colors hover:border-white/[0.12]"
            >
              {/* Header: Title + Provenance Status + Run Pillar Button */}
              <div className="flex items-center justify-between gap-1 border-b border-white/[0.06] pb-2 mb-2">
                <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">
                  {pillar.name}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isRunning ? (
                    <span className="text-xs px-1.5 py-0.5 rounded font-sans font-medium flex items-center gap-1 bg-amber-950/80 text-amber-300 border border-amber-600/60 animate-pulse">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      RUNNING
                    </span>
                  ) : isVerified && liveData.latencyMs > 0 ? (
                    <span className="text-xs px-1.5 py-0.5 rounded font-mono tabular-nums font-medium flex items-center gap-1 bg-emerald-950/60 text-emerald-300 border border-emerald-800/50">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      {liveData.latencyMs}ms
                    </span>
                  ) : (
                    <EvidenceChip provenance={pillar.metric.provenance} locale={effectiveLocale} />
                  )}

                  <button
                    type="button"
                    onClick={() => handleRunSinglePillar(pillar.id, `${pillar.number}. ${pillar.name}`)}
                    disabled={isRunning}
                    className="h-5 px-1.5 rounded bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/40 text-xs font-medium flex items-center gap-0.5 cursor-pointer transition-colors disabled:opacity-50"
                    title={`Re-test ${pillar.name} individually`}
                  >
                    <Play className="h-2 w-2 fill-current" />
                    <span>Run</span>
                  </button>
                </div>
              </div>

              {/* Body: Strictly Measured Value or — */}
              <div>
                <div className="text-lg font-semibold font-mono tabular-nums text-zinc-100">
                  <MetricValue
                    metric={pillar.metric}
                    valueClassName="text-lg"
                    className="[&>*:last-child]:hidden"
                  />
                </div>
                <div className="text-xs text-zinc-400 mt-0.5 truncate">{pillar.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Two Side-by-Side Panels: Root-Cause Clusters & Guardrails Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
        {/* Left Panel: Root-Cause Clusters */}
        <div className="bg-[#0F1218] border border-[#1F2636] rounded-[4px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#1D2230] pb-2">
            <span className="font-bold text-[12px] text-[#E2E8F0] flex items-center gap-2">
              <Activity className="h-4 w-4 text-pink-400" />
              <span>AI Root-Cause Anomaly Clusters (LG_LOG_CLUSTER)</span>
            </span>
            <EvidenceChip provenance={liveClusters.length > 0 ? 'INFERRED' : 'NOT_RUN'} locale={effectiveLocale} />
          </div>

          {liveClusters.length === 0 ? (
            <div className="p-4 bg-[#131720] border border-[#21293B] rounded-[3px] flex flex-col items-center justify-center text-center gap-1.5 min-h-[120px]">
              <span className="font-mono text-sm text-zinc-500">—</span>
              <span className="text-xs text-zinc-400">{copy.step07.noClustersRecorded}</span>
            </div>
          ) : (
            <div className="space-y-2">
              {liveClusters.map((cluster) => (
                <div
                  key={cluster.clusterId}
                  className="p-2.5 bg-[#131720] border border-[#21293B] rounded-[3px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#EDEDED] text-xs truncate">{cluster.clusterTitle}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs px-1.5 py-0.2 rounded bg-[#1A2234] text-[#8B9BB4]">
                        {cluster.severity} · {cluster.incidentCount}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[#8B9BB4]">{cluster.rootCauseHint}</p>
                  <div className="text-xs text-[#38BDF8] pt-1 border-t border-[#1D2538] flex items-center gap-1">
                    <span className="font-bold">Mitigation:</span>
                    <span>{cluster.remediationSop}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Panel: 5 Guardrails Checklist */}
        <div className="bg-[#0F1218] border border-[#1F2636] rounded-[4px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#1D2230] pb-2">
            <span className="font-bold text-[12px] text-[#E2E8F0] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>AI Guardrails Verification Checklist</span>
            </span>
            <EvidenceChip provenance={guardrailItems.length > 0 ? 'STATIC_ANALYSIS' : 'NOT_RUN'} locale={effectiveLocale} />
          </div>

          {guardrailItems.length === 0 ? (
            <div className="p-4 bg-[#131720] border border-[#21293B] rounded-[3px] flex flex-col items-center justify-center text-center gap-1.5 min-h-[120px]">
              <span className="font-mono text-sm text-zinc-500">—</span>
              <span className="text-xs text-zinc-400">{copy.step07.noGuardrailsExecuted}</span>
            </div>
          ) : (
            <div className="space-y-2">
              {guardrailItems.map((guard, idx) => (
                <div
                  key={idx}
                  className="p-2.5 bg-[#131720] border border-[#21293B] rounded-[3px] flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${guard.badge === 'PASS' ? 'text-emerald-400' : 'text-rose-400'}`}
                      />
                      <span className="font-bold text-[#EDEDED] text-xs">{guard.title}</span>
                    </div>
                    <p className="text-xs text-[#8B9BB4] leading-relaxed">{guard.desc}</p>
                    <span className="text-xs font-bold text-zinc-300 block pt-0.5">{guard.status}</span>
                  </div>
                  <span
                    className={`text-xs font-extrabold px-2 py-0.5 rounded border shrink-0 ${
                      guard.badge === 'PASS'
                        ? 'bg-emerald-950/80 border-emerald-700/60 text-emerald-300'
                        : 'bg-rose-950/80 border-rose-700/60 text-rose-300'
                    }`}
                  >
                    {guard.badge}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

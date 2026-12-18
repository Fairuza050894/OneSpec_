'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Layers,
  RotateCw,
  Play,
  Smartphone,
  Code2,
  FileCode,
  Cpu,
  Send,
  ShieldCheck,
  Zap,
  Download,
  Database,
  Sparkles,
} from 'lucide-react';
import type { SynthesizedRtmRow } from '@/services/rtmSynthesizer';
import type { DiscoveredApiEndpoint, K6MetricSummary } from '@/types/sdlc';
import type { SchemathesisAvailability, SchemathesisRunResult } from '@/types/testing';
import { detectEnvironment } from '@/lib/environmentDetector';
import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { useStudioLocale } from '@/lib/i18n';

export interface RunnerIntegrationsTabProps {
  isId: boolean;
  slug: string;
  projectParam: string;
  effectiveProjectName: string;
  effectiveTargetUrl: string;
  rtmRows?: SynthesizedRtmRow[];
  k6ScriptCode: string;
  k6Metrics: K6MetricSummary;
  isK6Probe: boolean;
  toolStatuses: Record<string, { status: 'IDLE' | 'RUNNING' | 'VERIFIED' | 'NOT_RUN' | 'FILE_EXPORT'; latencyMs: number; liveEvidence: string }>;
  isRunningAll: boolean;
  handleRunAll16Tools: () => void;
  handleRunSingleTool: (toolKey: string, toolName: string) => void;
  getToolLiveEvidence: (toolKey: string, fallbackEvidence?: string) => string;
  downloadFile: (filename: string, content: string, mimeType: string) => void;
  apiEndpoints?: DiscoveredApiEndpoint[];
}

export function RunnerIntegrationsTab({
  isId,
  slug,
  projectParam,
  effectiveProjectName,
  effectiveTargetUrl,
  rtmRows,
  k6ScriptCode,
  k6Metrics,
  isK6Probe,
  toolStatuses,
  isRunningAll,
  handleRunAll16Tools,
  handleRunSingleTool,
  getToolLiveEvidence,
  downloadFile,
  apiEndpoints = [],
}: RunnerIntegrationsTabProps) {
  const { locale, copy } = useStudioLocale();
  const effectiveLocale: 'id' | 'en' = isId ? 'id' : locale;
  const [schemathesisAvail, setSchemathesisAvail] = useState<SchemathesisAvailability | null>(null);
  const [schemathesisResult, setSchemathesisResult] = useState<SchemathesisRunResult | null>(null);
  const [isRunningSchemathesis, setIsRunningSchemathesis] = useState<boolean>(false);
  const [copiedCli, setCopiedCli] = useState<boolean>(false);

  const envCheck = detectEnvironment(effectiveTargetUrl || 'http://127.0.0.1:3000');
  const installCmd =
    schemathesisAvail?.installHint ||
    'pipx install schemathesis || docker pull schemathesis/schemathesis';

  const uiTools = [
    { key: 'playwright', name: 'Playwright', ext: '.spec.ts', fmt: 'playwright', icon: <Code2 className="h-3.5 w-3.5 text-amber-400 shrink-0" /> },
    { key: 'cypress', name: 'Cypress', ext: '.cy.ts', fmt: 'cypress', icon: <FileCode className="h-3.5 w-3.5 text-cyan-400 shrink-0" /> },
    { key: 'appium', name: 'Appium Mobile', ext: '.spec.ts', fmt: 'appium', icon: <Smartphone className="h-3.5 w-3.5 text-rose-400 shrink-0" /> },
    { key: 'selenium', name: 'Selenium WebDriver', ext: '.spec.ts', fmt: 'selenium', icon: <Code2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> },
  ];
  const apiTools = [
    { key: 'postman', name: 'Postman v2.1', ext: '.json', fmt: 'postman', icon: <Send className="h-3.5 w-3.5 text-pink-400 shrink-0" /> },
    { key: 'rest-assured', name: 'REST-assured', ext: '.java', fmt: 'rest-assured', icon: <Cpu className="h-3.5 w-3.5 text-yellow-400 shrink-0" /> },
    { key: 'owasp-zap', name: 'OWASP ZAP DAST', ext: '.json', fmt: 'allure', icon: <ShieldCheck className="h-3.5 w-3.5 text-rose-400 shrink-0" /> },
    { key: 'k6', name: 'k6 Load Testing', ext: '.k6.js', fmt: 'k6', icon: <Zap className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> },
  ];
  const defectTools = [
    { key: 'jira', name: 'Jira Xray', ext: '.csv', fmt: 'jira', icon: <Download className="h-3.5 w-3.5 text-sky-400 shrink-0" /> },
    { key: 'zephyr', name: 'Zephyr Scale', ext: '.csv', fmt: 'testrail', icon: <Download className="h-3.5 w-3.5 text-indigo-400 shrink-0" /> },
    { key: 'testrail', name: 'TestRail Cases', ext: '.csv', fmt: 'testrail', icon: <Download className="h-3.5 w-3.5 text-purple-400 shrink-0" /> },
    { key: 'allure', name: 'Allure 2 Report', ext: '.json', fmt: 'allure', icon: <Layers className="h-3.5 w-3.5 text-orange-400 shrink-0" /> },
  ];
  const cicdTools = [
    { key: 'github-actions', name: 'GitHub Actions', ext: '.yml', fmt: 'gha', icon: <Zap className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> },
    { key: 'gitlab', name: 'GitLab CI', ext: '.yml', fmt: 'gitlab', icon: <Zap className="h-3.5 w-3.5 text-amber-400 shrink-0" /> },
    { key: 'promptfoo', name: 'Promptfoo RAG', ext: '.yaml', fmt: 'promptfoo', icon: <Sparkles className="h-3.5 w-3.5 text-indigo-400 shrink-0" /> },
    { key: 'git-patch', name: isId ? 'Contoh Patch (ilustratif)' : 'Sample Patch (illustrative)', ext: '.patch', fmt: 'git-patch', icon: <ShieldCheck className="h-3.5 w-3.5 text-emerald-300 shrink-0" /> },
  ];

  // Category 2 includes Schemathesis card alongside the 4 API/security tools
  const apiCategoryCount = apiTools.length + 1;
  const totalToolCount = uiTools.length + apiCategoryCount + defectTools.length + cicdTools.length;
  const toolUnitLabel = isId ? 'Alat' : 'Tools';

  const handleCopySchemathesisCli = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(installCmd).catch(() => {});
    }
    setCopiedCli(true);
    setTimeout(() => setCopiedCli(false), 1800);
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/runner/schemathesis?targetUrl=${encodeURIComponent(effectiveTargetUrl || 'http://127.0.0.1:3000')}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { availability?: SchemathesisAvailability } | null) => {
        if (active && json?.availability) {
          setSchemathesisAvail(json.availability);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [effectiveTargetUrl]);

  const handleRunSchemathesis = async () => {
    setIsRunningSchemathesis(true);
    try {
      const res = await fetch('/api/runner/schemathesis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: effectiveTargetUrl,
          apiEndpoints,
        }),
      });
      const json = (await res.json()) as { result?: SchemathesisRunResult };
      if (json?.result) {
        setSchemathesisResult(json.result);
      }
    } catch {
    } finally {
      setIsRunningSchemathesis(false);
    }
  };
  return (
    <div className="flex-1 flex flex-col space-y-3 overflow-y-auto p-1 min-h-0">
      {/* Top Live Ecosystem Execution Console Bar */}
      <div className="p-2.5 bg-[#0F1218] border border-[#1F2636] rounded-[4px] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#38BDF8]" />
          <div>
            <span className="font-bold text-xs text-[#EDEDED] block">
              {isId
                ? `${totalToolCount} Alat Otomasi & Ekosistem CI/CD`
                : `${totalToolCount} Automation Tools & CI/CD Ecosystem`}
            </span>
            <span className="text-xs text-[#8B9BB4]">
              {isId
                ? 'Ekspor berkas pengujian, kontrak API teruji, dan integrasi pipeline CI/CD.'
                : 'Testing artifact exports, verified API contracts, and CI/CD pipeline integrations.'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunAll16Tools}
          disabled={isRunningAll}
          className="h-7 px-3 rounded-[3px] bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
        >
          {isRunningAll ? (
            <>
              <RotateCw className="h-3 w-3 animate-spin" />
              <span>{isId ? 'Menguji Semua Alat...' : 'Probing All Tools...'}</span>
            </>
          ) : (
            <>
              <Play className="h-3 w-3 fill-current" />
              <span>
                {isId
                  ? `Jalankan Probe ${totalToolCount} Alat`
                  : `Run All ${totalToolCount} Tool Probes`}
              </span>
            </>
          )}
        </button>
      </div>

      {/* 2x2 Category Grid (Anti-Cutoff on 100% Zoom) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Category 1: UI & Mobile E2E */}
        <div className="bg-[#0F1218] border border-[#1F2636] rounded-[4px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#1D2230] pb-2">
            <span className="font-bold text-[11.5px] text-[#E2E8F0] flex items-center gap-1.5">
              <Smartphone className="h-4 w-4 text-[#38BDF8]" />
              <span>1. UI &amp; Mobile E2E Suite</span>
            </span>
            <span className="text-xs px-2 py-0.2 rounded bg-sky-950/80 text-sky-300 font-bold border border-sky-800/50">
              {uiTools.length} {toolUnitLabel}
            </span>
          </div>

          <div className="space-y-2">
            {uiTools.map((tool) => {
              const stat = toolStatuses[tool.key];
              const isToolRunning = stat?.status === 'RUNNING';
              const isUnvalidatedScript =
                tool.key === 'cypress' || tool.key === 'appium' || tool.key === 'selenium';

              return (
                <div
                  key={tool.key}
                  className="p-2.5 bg-[#131720] border border-[#21293B] hover:border-[#2D374E] rounded-[3px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {tool.icon}
                      <span className="font-bold text-[#EDEDED] text-xs">{tool.name}</span>
                      <span className="text-xs px-1.5 py-0.2 rounded bg-[#1A2234] text-[#8B9BB4]">
                        {tool.ext}
                      </span>
                      {isUnvalidatedScript ? (
                        <EvidenceChip provenance="TEMPLATE_UNVALIDATED" locale={effectiveLocale} />
                      ) : (
                        <span
                          className={`text-xs px-1.5 py-0.2 rounded font-bold ${
                            isToolRunning
                              ? 'bg-amber-950/80 text-amber-300 border border-amber-600 animate-pulse'
                              : stat?.status === 'VERIFIED'
                              ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60'
                              : 'bg-zinc-800/80 text-zinc-400 border border-zinc-700/60'
                          }`}
                        >
                          {isToolRunning
                            ? 'RUNNING...'
                            : stat?.status === 'VERIFIED'
                            ? stat?.latencyMs && stat.latencyMs > 0
                          ? `VERIFIED • ${stat.latencyMs}ms`
                          : 'VERIFIED'
                            : copy.step07.notRunLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#38BDF8] font-sans truncate">
                      {getToolLiveEvidence(tool.key, stat?.liveEvidence)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {isUnvalidatedScript ? (
                      <button
                        type="button"
                        disabled
                        data-testid={`tool-export-only-${tool.key}`}
                        className="h-6 px-2.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/70 text-xs font-semibold cursor-not-allowed opacity-80"
                        title={copy.step07.exportOnlyTooltipTemplate}
                      >
                        {copy.step07.exportOnlyBtn}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRunSingleTool(tool.key, tool.name)}
                        disabled={isToolRunning}
                        className="h-6 px-2.5 rounded bg-blue-600/30 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/50 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title={`Execute live probe for ${tool.name}`}
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        <span>Run</span>
                      </button>
                    )}

                    <a
                      href={`/api/sdlc/automation-bundle?format=${tool.fmt}${projectParam}`}
                      download={`${slug}-${tool.fmt}${tool.ext}`}
                      className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Download className="h-2.5 w-2.5" />
                      <span>Export</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category 2: API Contract & Security */}
        <div className="bg-[#0F1218] border border-[#1F2636] rounded-[4px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#1D2230] pb-2">
            <span className="font-bold text-[11.5px] text-[#E2E8F0] flex items-center gap-1.5">
              <Cpu className="h-4 w-4 text-amber-400" />
              <span>2. API Contract &amp; Security</span>
            </span>
            <span className="text-xs px-2 py-0.2 rounded bg-amber-950/80 text-amber-300 font-bold border border-amber-800/50">
              {apiCategoryCount} {toolUnitLabel}
            </span>
          </div>

          <div className="space-y-2">
            {apiTools.map((tool) => {
              const stat = toolStatuses[tool.key];
              const isToolRunning = stat?.status === 'RUNNING';

              return (
                <div
                  key={tool.key}
                  className="p-2.5 bg-[#131720] border border-[#21293B] hover:border-[#2D374E] rounded-[3px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {tool.icon}
                      <span className="font-bold text-[#EDEDED] text-xs">{tool.name}</span>
                      <span className="text-xs px-1.5 py-0.2 rounded bg-[#1A2234] text-[#8B9BB4]">
                        {tool.ext}
                      </span>
                      {tool.key === 'k6' ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-xs px-1.5 py-0.2 rounded font-bold ${
                              isToolRunning
                                ? 'bg-amber-950/80 text-amber-300 border border-amber-600 animate-pulse'
                                : k6Metrics.provenance === 'MEASURED_K6'
                                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60'
                                : isK6Probe
                                ? 'bg-sky-950/80 text-sky-300 border border-sky-800/60'
                                : 'bg-zinc-800/80 text-zinc-400 border border-zinc-700/60'
                            }`}
                          >
                            {isToolRunning
                              ? 'RUNNING...'
                              : k6Metrics.provenance === 'MEASURED_K6'
                              ? (isId ? 'Terpasang' : 'Installed')
                              : isK6Probe
                              ? (isId ? 'Tidak terpasang (Probe HTTP)' : 'Not installed (HTTP Probe)')
                              : (isId ? 'Tidak terpasang' : 'Not installed')}
                          </span>
                          {isK6Probe ? (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <EvidenceChip provenance="MEASURED_HTTP_PROBE" locale={effectiveLocale} />
                              <EvidenceChip provenance="TEMPLATE_UNVALIDATED" locale={effectiveLocale} />
                            </div>
                          ) : (
                            <EvidenceChip
                              provenance={
                                k6Metrics.provenance === 'MEASURED_K6'
                                  ? 'MEASURED_K6'
                                  : 'TEMPLATE_UNVALIDATED'
                              }
                              locale={effectiveLocale}
                            />
                          )}
                        </div>
                      ) : tool.key === 'rest-assured' ? (
                        <EvidenceChip provenance="TEMPLATE_UNVALIDATED" locale={effectiveLocale} />
                      ) : (
                        <span
                          className={`text-xs px-1.5 py-0.2 rounded font-bold ${
                            isToolRunning
                              ? 'bg-amber-950/80 text-amber-300 border border-amber-600 animate-pulse'
                              : stat?.status === 'VERIFIED'
                              ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60'
                              : 'bg-zinc-800/80 text-zinc-400 border border-zinc-700/60'
                          }`}
                        >
                          {isToolRunning
                            ? 'RUNNING...'
                            : stat?.status === 'VERIFIED'
                            ? stat?.latencyMs && stat.latencyMs > 0
                            ? `VERIFIED • ${stat.latencyMs}ms`
                            : 'VERIFIED'
                            : copy.step07.notRunLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#38BDF8] font-sans truncate">
                      {getToolLiveEvidence(tool.key, stat?.liveEvidence)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {tool.key === 'rest-assured' || (tool.key === 'k6' && k6Metrics.provenance !== 'MEASURED_K6') ? (
                      <button
                        type="button"
                        disabled
                        data-testid={`tool-export-only-${tool.key}`}
                        className="h-6 px-2.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/70 text-xs font-semibold cursor-not-allowed opacity-80"
                        title={copy.step07.exportOnlyTooltipTemplate}
                      >
                        {copy.step07.exportOnlyBtn}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRunSingleTool(tool.key, tool.name)}
                        disabled={isToolRunning}
                        className="h-6 px-2.5 rounded bg-blue-600/30 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/50 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title={`Execute live probe for ${tool.name}`}
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        <span>Run</span>
                      </button>
                    )}

                    {tool.fmt === 'k6' ? (
                      <button
                        type="button"
                        onClick={() => downloadFile(`${slug}-load.k6.js`, k6ScriptCode, 'application/javascript')}
                        className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>Export</span>
                      </button>
                    ) : (
                      <a
                        href={`/api/sdlc/automation-bundle?format=${tool.fmt}${projectParam}`}
                        download={`${slug}-${tool.fmt}${tool.ext}`}
                        className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>Export</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Tool 5 in Category 2: Schemathesis OpenAPI Property-Based Fuzzer (P2-03) */}
            <div
              data-testid="schemathesis-fuzzer-card"
              className="p-2.5 bg-[#121620] border border-[#22293C] rounded-[3px] flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <Zap className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span className="font-bold text-xs text-[#EDEDED] truncate">
                    {copy.schemathesis.cardTitle}
                  </span>
                </div>
                <span
                  className={`text-xs px-1.5 py-0.2 rounded font-bold shrink-0 ${
                    !envCheck.isStagingOrLocal
                      ? 'bg-rose-950/70 text-rose-300 border border-rose-700/60'
                      : schemathesisAvail?.installed
                      ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/60'
                      : 'bg-zinc-900 text-zinc-400 border border-zinc-700'
                  }`}
                >
                  {!envCheck.isStagingOrLocal
                    ? copy.schemathesis.badgeProdBlocked
                    : schemathesisAvail?.installed
                    ? `${copy.schemathesis.badgeReady}${schemathesisAvail.version ? ` (${schemathesisAvail.version})` : ''}`
                    : copy.schemathesis.badgeNotInstalled}
                </span>
              </div>

              <div
                title={schemathesisResult ? undefined : installCmd}
                className="text-xs text-[#94A3B8] bg-[#0B0C0E] p-1.5 rounded border border-[#1E232E] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="whitespace-normal break-words flex-1 min-w-[200px]">
                  {schemathesisResult
                    ? `${schemathesisResult.summary.passed}/${schemathesisResult.summary.totalChecks} ${copy.schemathesis.findingsLabel} · ${schemathesisResult.summary.durationMs}ms`
                    : schemathesisAvail?.installed
                    ? copy.schemathesis.notRunNotice
                    : `${copy.schemathesis.installHintLabel} ${installCmd}`}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="schemathesis-copy-cli-btn"
                    title={installCmd}
                    onClick={handleCopySchemathesisCli}
                    className="h-6 px-2 rounded bg-[#161922] hover:bg-[#1E2330] border border-[#2A303C] text-xs font-sans font-medium text-[#CBD5E1] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCli ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3 text-sky-400" />
                    )}
                    <span>{copiedCli ? copy.schemathesis.copiedCliLabel : copy.schemathesis.copyCliBtn}</span>
                  </button>
                  <EvidenceChip
                    provenance={schemathesisResult?.provenance || 'NOT_RUN'}
                    locale={effectiveLocale}
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="schemathesis-run-btn"
                  onClick={handleRunSchemathesis}
                  disabled={!schemathesisAvail?.installed || !envCheck.isStagingOrLocal || isRunningSchemathesis}
                  className="h-6 px-2.5 rounded bg-emerald-600/30 hover:bg-emerald-600 disabled:bg-zinc-900 disabled:text-zinc-500 disabled:border-zinc-700 disabled:cursor-not-allowed text-emerald-300 hover:text-white border border-emerald-500/50 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Play className="h-2.5 w-2.5 fill-current" />
                  <span>{isRunningSchemathesis ? copy.schemathesis.runningLabel : copy.schemathesis.runFuzzBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Category 3: Agile & Defect Hub */}
        <div className="bg-[#0F1218] border border-[#1F2636] rounded-[4px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#1D2230] pb-2">
            <span className="font-bold text-[11.5px] text-[#E2E8F0] flex items-center gap-1.5">
              <Database className="h-4 w-4 text-purple-400" />
              <span>3. Agile &amp; Defect Hub</span>
            </span>
            <span className="text-xs px-2 py-0.2 rounded bg-purple-950/80 text-purple-300 font-bold border border-purple-800/50">
              {defectTools.length} {toolUnitLabel}
            </span>
          </div>

          <div className="space-y-2">
            {defectTools.map((tool) => {
              const stat = toolStatuses[tool.key];
              const isToolRunning = stat?.status === 'RUNNING';

              return (
                <div
                  key={tool.key}
                  className="p-2.5 bg-[#131720] border border-[#21293B] hover:border-[#2D374E] rounded-[3px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {tool.icon}
                      <span className="font-bold text-[#EDEDED] text-xs">{tool.name}</span>
                      <span className="text-xs px-1.5 py-0.2 rounded bg-[#1A2234] text-[#8B9BB4]">
                        {tool.ext}
                      </span>
                      <span
                        className={`text-xs px-1.5 py-0.2 rounded font-bold ${
                          isToolRunning
                            ? 'bg-amber-950/80 text-amber-300 border border-amber-600 animate-pulse'
                            : 'bg-zinc-800/80 text-zinc-300 border border-zinc-700/60'
                        }`}
                      >
                        {isToolRunning
                          ? 'RUNNING...'
                          : (isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)')}
                      </span>
                    </div>
                    <p className="text-xs text-[#38BDF8] font-sans truncate">
                      {getToolLiveEvidence(tool.key, stat?.liveEvidence)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      disabled
                      data-testid={`tool-export-only-${tool.key}`}
                      className="h-6 px-2.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/70 text-xs font-semibold cursor-not-allowed opacity-80"
                      title={copy.step07.exportOnlyTooltipDisconnected}
                    >
                      {copy.step07.exportOnlyBtn}
                    </button>

                    <a
                      href={`/api/sdlc/automation-bundle?format=${tool.fmt}${projectParam}`}
                      download={`${slug}-${tool.name.toLowerCase().replace(/\s+/g, '-')}${tool.ext}`}
                      className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Download className="h-2.5 w-2.5" />
                      <span>Export</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category 4: AI Eval & DevOps CI/CD Gate */}
        <div className="bg-[#0F1218] border border-[#1F2636] rounded-[4px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#1D2230] pb-2">
            <span className="font-bold text-[11.5px] text-[#E2E8F0] flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>4. AI Eval &amp; CI/CD Gate</span>
            </span>
            <span className="text-xs px-2 py-0.2 rounded bg-emerald-950/80 text-emerald-300 font-bold border border-emerald-800/50">
              {cicdTools.length} {toolUnitLabel}
            </span>
          </div>

          <div className="space-y-2">
            {cicdTools.map((tool) => {
              const stat = toolStatuses[tool.key];
              const isToolRunning = stat?.status === 'RUNNING';

              return (
                <div
                  key={tool.key}
                  className="p-2.5 bg-[#131720] border border-[#21293B] hover:border-[#2D374E] rounded-[3px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {tool.icon}
                      <span className="font-bold text-[#EDEDED] text-xs">{tool.name}</span>
                      <span className="text-xs px-1.5 py-0.2 rounded bg-[#1A2234] text-[#8B9BB4]">
                        {tool.ext}
                      </span>
                      <span
                        className={`text-xs px-1.5 py-0.2 rounded font-bold ${
                          isToolRunning
                            ? 'bg-amber-950/80 text-amber-300 border border-amber-600 animate-pulse'
                            : 'bg-zinc-800/80 text-zinc-300 border border-zinc-700/60'
                        }`}
                      >
                        {isToolRunning
                          ? 'RUNNING...'
                          : (isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)')}
                      </span>
                    </div>
                    <p className="text-xs text-[#38BDF8] font-sans truncate">
                      {getToolLiveEvidence(tool.key, stat?.liveEvidence)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      disabled
                      data-testid={`tool-export-only-${tool.key}`}
                      className="h-6 px-2.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-700/70 text-xs font-semibold cursor-not-allowed opacity-80"
                      title={copy.step07.exportOnlyTooltipDisconnected}
                    >
                      {copy.step07.exportOnlyBtn}
                    </button>

                    {tool.fmt === 'gha' ? (
                      <button
                        type="button"
                        onClick={() => {
                          const yml = automationSynthesizerService.generateGithubActionsWorkflow({
                            appName: effectiveProjectName,
                            targetUrl: effectiveTargetUrl,
                            rtmRows,
                          });
                          downloadFile('onespec-qa.yml', yml, 'text/yaml');
                        }}
                        className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>Export</span>
                      </button>
                    ) : tool.fmt === 'gitlab' ? (
                      <button
                        type="button"
                        onClick={() => {
                          const gitlabYml = automationSynthesizerService.generateGitlabCiPipeline({
                            appName: effectiveProjectName,
                            targetUrl: effectiveTargetUrl,
                            rtmRows,
                          });
                          downloadFile('.gitlab-ci.yml', gitlabYml, 'text/yaml');
                        }}
                        className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>Export</span>
                      </button>
                    ) : (
                      <a
                        href={`/api/sdlc/automation-bundle?format=${tool.fmt}${projectParam}`}
                        download={`${slug}-${tool.name.toLowerCase().replace(/\s+/g, '-')}${tool.ext}`}
                        className="h-6 px-2.5 rounded bg-[#1A202C] hover:bg-[#252E3E] text-[#E2E8F0] border border-[#2D3748] text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>Export</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

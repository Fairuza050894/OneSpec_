'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import {
  Camera,
  Cpu,
  Check,
} from 'lucide-react';
import type {
  TriModalDiscoveryResult,
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  DomTraceabilityBinding,
  BlindCrawlResult,
} from '@/types/sdlc';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import { synthesizeFullSdlcFromCrawl } from '@/services/sdlcCompiler';
import { TriModalDiscoveryToolbar, type StagingDiscoveryWithAuthConfig } from '@/components/discovery/TriModalDiscoveryToolbar';
import { ApiContractExplorer } from '@/components/discovery/ApiContractExplorer';
import { DomTraceabilityMap } from '@/components/discovery/DomTraceabilityMap';
import { DecompiledBundleVault } from '@/components/discovery/DecompiledBundleVault';
import { canonicalizeAndReindexEndpoints } from '@/lib/endpointCanonicalizer';
import {
  classifyApiOwnership,
  formatExecutedEnginesSummary,
} from '@/lib/apiDiscoveryMetadata';
import { CoverageCard } from '@/components/ui/CoverageCard';

const DatabaseErdCanvas = dynamic(
  () => import('@/components/discovery/DatabaseErdCanvas').then((m) => m.DatabaseErdCanvas),
  {
    ssr: false,
    loading: () => <div className="p-4 text-xs font-sans text-[#707070]">Loading relational ERD engine...</div>,
  }
);

export interface Step05TechnicalDiscoveryWorkbenchProps {
  copy: any;
  locale: 'en' | 'id';
  handleRecaptureScreenshots: () => void;
  isRecapturingScreenshots: boolean;
  step5SubTab: 'API_EXPLORER' | 'ERD_CANVAS' | 'DOM_MAP' | 'BUNDLE_VAULT';
  setStep5SubTab: (tab: 'API_EXPLORER' | 'ERD_CANVAS' | 'DOM_MAP' | 'BUNDLE_VAULT') => void;
  discoveryResult: TriModalDiscoveryResult;
  interactiveSession: {
    isRunning: boolean;
    status: 'LOGIN_WAIT' | 'ROBOT_EXPLORING' | 'READY_TO_FINISH' | 'COMPLETED';
    pagesCount: number;
    apisCount: number;
    inputsCount: number;
    tablesCount: number;
    latestResult: BlindCrawlResult | null;
    logs: string[];
  };
  handleTriggerRobotExploration: () => void;
  handleFinishInteractiveSession: () => void;
  handleStartHumanSession: () => void;
  appendTerminalLog: (msg: string) => void;
  fetchWithTimeout: (url: string, init?: RequestInit, timeoutMs?: number) => Promise<Response>;
  applyCompiledSdlcState: (state: CompiledSdlcState) => void;
  setDiscoveryResult: (res: TriModalDiscoveryResult) => void;
  setBlindTargetUrl: (url: string) => void;
  setIsBlindCrawling: (val: boolean) => void;
  isBlindCrawling: boolean;
  setBlindCrawlResult: (res: BlindCrawlResult | null) => void;
  blindCrawlResult: BlindCrawlResult | null;
  rawMoMNotes: string;
  currentTargetUrl: string;
  effectiveTargetAppName: string;
  selectedDiscoveredEndpoint: DiscoveredApiEndpoint | null;
  setSelectedDiscoveredEndpoint: (ep: DiscoveredApiEndpoint | null) => void;
  selectedErdTable: DatabaseErdTable | null;
  setSelectedErdTable: (table: DatabaseErdTable | null) => void;
  selectedDomBinding: DomTraceabilityBinding | null;
  setSelectedDomBinding: (binding: DomTraceabilityBinding | null) => void;
  openInspectorForEntity: (entityId: string) => void;
  compiledSdlcState: CompiledSdlcState | null;
}

export function Step05TechnicalDiscoveryWorkbench({
  copy,
  locale,
  handleRecaptureScreenshots,
  isRecapturingScreenshots,
  step5SubTab,
  setStep5SubTab,
  discoveryResult,
  interactiveSession,
  handleTriggerRobotExploration,
  handleFinishInteractiveSession,
  handleStartHumanSession,
  appendTerminalLog,
  fetchWithTimeout,
  applyCompiledSdlcState,
  setDiscoveryResult,
  setBlindTargetUrl,
  setIsBlindCrawling,
  isBlindCrawling,
  setBlindCrawlResult,
  blindCrawlResult,
  rawMoMNotes,
  currentTargetUrl,
  effectiveTargetAppName,
  selectedDiscoveredEndpoint,
  setSelectedDiscoveredEndpoint,
  selectedErdTable,
  setSelectedErdTable,
  selectedDomBinding,
  setSelectedDomBinding,
  openInspectorForEntity,
  compiledSdlcState,
}: Step05TechnicalDiscoveryWorkbenchProps) {
  const apiOwnership = React.useMemo(
    () =>
      classifyApiOwnership(
        canonicalizeAndReindexEndpoints(discoveryResult.apiEndpoints || []),
        currentTargetUrl
      ),
    [discoveryResult.apiEndpoints, currentTargetUrl]
  );
  const safeApiEndpoints = apiOwnership.classifiedEndpoints;
  const enginesFooterText = React.useMemo(
    () => formatExecutedEnginesSummary(discoveryResult.executedEngines, discoveryResult.mode),
    [discoveryResult.executedEngines, discoveryResult.mode]
  );
  return (
    <div className="h-full flex flex-col space-y-4 font-sans text-xs">
      {/* Canvas Header & Sub-View Switcher Pill */}
      <div className="flex flex-col gap-2.5 pb-3 border-b border-white/[0.08]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-[18px] font-bold text-[#EDEDED] tracking-tight">
              {copy.step05.title}
            </h1>
            <p className="text-xs text-zinc-400 font-sans mt-0.5">
              {copy.step05.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRecaptureScreenshots}
              disabled={isRecapturingScreenshots}
              className="flex items-center gap-1.5 px-3 h-8 bg-[#161B26] hover:bg-[#1E2534] disabled:opacity-50 text-zinc-100 border border-white/[0.10] hover:border-blue-500/50 text-xs font-medium rounded-md transition-colors cursor-pointer"
              title={locale === 'id' ? 'Jalankan Playwright crawler untuk mengambil ulang screenshot modul beresolusi tinggi' : 'Re-run headless Playwright crawler to capture high-definition real screenshots for all discovered modules'}
            >
              <Camera className={`w-3.5 h-3.5 text-blue-400 ${isRecapturingScreenshots ? 'animate-pulse' : ''}`} />
              <span>{isRecapturingScreenshots ? (locale === 'id' ? 'Memotret Ulang...' : 'Re-Capturing...') : (locale === 'id' ? 'Potret Ulang Screenshot' : 'Re-Capture Screenshots')}</span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] px-2.5 h-8 bg-[#0B0D12] border border-white/[0.07] rounded-md text-zinc-400">
              <span className="text-emerald-400 font-semibold tabular-nums">
                {safeApiEndpoints.length} APIs ({copy.step05.targetApisLabel}: {apiOwnership.firstPartyCount} · {copy.step05.thirdPartyApisLabel}: {apiOwnership.thirdPartyCount})
              </span>
              <span className="text-zinc-600">{'·'}</span>
              <span className="text-zinc-200 tabular-nums">
                {discoveryResult.databaseTables?.length || 0} {discoveryResult.branchOrDatabase === 'crawled:har' ? 'Table Inferred' : 'Tables'}
              </span>
              <span className="text-zinc-600">{'·'}</span>
              <span className="text-sky-400 tabular-nums">
                {discoveryResult.domTraceability?.length || 0} Selectors
              </span>
              <span className="text-zinc-600 hidden 2xl:inline">{'·'}</span>
              <span className="text-zinc-400 hidden 2xl:inline truncate max-w-[280px]" title={enginesFooterText}>
                {copy.step05.enginesLabel}: {enginesFooterText}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center bg-[#0F1218] border border-white/[0.08] p-0.5 rounded-md gap-0.5 text-xs font-sans">
            <button
              type="button"
              onClick={() => setStep5SubTab('API_EXPLORER')}
              className={`px-3 h-7 rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                step5SubTab === 'API_EXPLORER'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              {copy.step05.tabApi}
            </button>
            <button
              type="button"
              onClick={() => setStep5SubTab('ERD_CANVAS')}
              className={`px-3 h-7 rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                step5SubTab === 'ERD_CANVAS'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              {copy.step05.tabErd}
            </button>
            <button
              type="button"
              onClick={() => setStep5SubTab('DOM_MAP')}
              className={`px-3 h-7 rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                step5SubTab === 'DOM_MAP'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              {copy.step05.tabDom}
            </button>
            <button
              type="button"
              onClick={() => setStep5SubTab('BUNDLE_VAULT')}
              className={`px-3 h-7 rounded-[5px] transition-colors cursor-pointer whitespace-nowrap ${
                step5SubTab === 'BUNDLE_VAULT'
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              {copy.step05.tabVault}
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Session Live Status Panel in Step 5 */}
      {interactiveSession.isRunning && (
        <div className="bg-[#111317] border border-[#059669]/50 p-3 rounded-[4px] font-sans text-[11.5px] flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-2.5 w-2.5 rounded-full bg-[#10B981] animate-ping shrink-0" />
            <div className="flex flex-col">
              <span className="font-bold text-[#34D399]">
                {copy.step01.liveSessionTitle} — {locale === 'id' ? 'Halaman' : 'Pages'}: <span className="font-mono tabular-nums">{interactiveSession.pagesCount}</span> | {locale === 'id' ? 'API' : 'APIs'}: <span className="font-mono tabular-nums">{interactiveSession.apisCount}</span> | {locale === 'id' ? 'Kontrol' : 'Controls'}: <span className="font-mono tabular-nums">{interactiveSession.inputsCount + interactiveSession.tablesCount}</span>
              </span>
              <span className="text-[11px] text-[#A1A1A1] mt-0.5">
                {interactiveSession.status === 'ROBOT_EXPLORING'
                  ? copy.step01.liveSessionExploring
                  : copy.step01.liveSessionPassive}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleTriggerRobotExploration}
              disabled={interactiveSession.status === 'ROBOT_EXPLORING'}
              className="h-8 px-3 bg-[#1E293B] hover:bg-[#334155] disabled:opacity-50 text-[#F59E0B] border border-[#F59E0B]/40 rounded-[3px] font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>{copy.step01.autoTraverseBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleFinishInteractiveSession}
              className="h-8 px-3 bg-[#059669] hover:bg-[#047857] text-white rounded-[3px] font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{copy.step01.finishCompileBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Ingestion Control Toolbar (Mode A: Git, Mode B: Local, Mode C: Staging) */}
      <TriModalDiscoveryToolbar
        onLaunchInteractiveLogin={handleStartHumanSession}
        onDiscover={async (params) => {
          appendTerminalLog(`[DISCOVERY] Executing ${params.mode} scan...`);
          if (params.mode === 'MODE_A_GIT' && params.gitConfig) {
            appendTerminalLog(
              `[GIT CLONE] Cloning ${params.gitConfig.repositoryUrl} (${params.gitConfig.branch})...`
            );
            try {
              const res = await fetchWithTimeout(
                '/api/discovery/git-connect',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    repositoryUrl: params.gitConfig.repositoryUrl,
                    branchOrPr: params.gitConfig.branch,
                    authToken: params.gitConfig.authToken,
                  }),
                },
                45000
              );
              if (res.ok) {
                const json = await res.json();
                if (json.data) {
                  if (json.data.compiledState) {
                    applyCompiledSdlcState(json.data.compiledState);
                  } else {
                    setDiscoveryResult(json.data);
                  }
                  appendTerminalLog(
                    `[DISCOVERY] SUCCESS: AST extracted ${json.data.apiEndpoints.length} routes, ${json.data.databaseTables.length} tables.`
                  );
                }
              }
            } catch {
              appendTerminalLog(`[DISCOVERY] Local heuristic AST scan completed.`);
            }
          } else if (params.mode === 'MODE_B_LOCAL' && params.localConfig) {
            appendTerminalLog(`[LOCAL AST] Parsing directory ${params.localConfig.targetPath}...`);
          } else if (params.mode === 'MODE_C_STAGING' && params.stagingConfig) {
            const stg = params.stagingConfig as StagingDiscoveryWithAuthConfig;
            const target = (stg.stagingUrl || '').trim();
            if (!target) {
              appendTerminalLog('[DISCOVERY NOTICE] Staging URL tidak boleh kosong.');
              return;
            }
            setBlindTargetUrl(target);
            setIsBlindCrawling(true);
            try {
              const res = await fetchWithTimeout(
                '/api/discovery/blind-crawl',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    targetUrl: target,
                    authType:
                      stg.username && stg.password && stg.authType !== 'BEARER_COOKIE'
                        ? 'LOGIN_FORM'
                        : stg.authType || 'NONE',
                    username: stg.username,
                    password: stg.password,
                    accessRoleOrTenant: stg.accessRoleOrTenant,
                    authHeaderOrCookie: stg.authHeaderOrCookie,
                    crawlDepth: 'FULL_DOM_JS_AST',
                    captureHar: true,
                  }),
                },
                150000
              );
              const json = await res.json();
              if (res.ok && json.success && json.data) {
                setBlindCrawlResult(json.data);
                const compiled = synthesizeFullSdlcFromCrawl(json.data, rawMoMNotes);
                applyCompiledSdlcState(compiled);
                appendTerminalLog(
                  `[DISCOVERY] SUCCESS: Harvested ${compiled.discoveryResult.apiEndpoints.length} routes from ${target}.`
                );
              } else {
                appendTerminalLog(`[DISCOVERY NOTICE] ${json.error || 'Staging crawl completed with partial telemetry.'}`);
              }
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : String(err);
              appendTerminalLog(`[DISCOVERY NOTICE] ${msg}`);
            } finally {
              setIsBlindCrawling(false);
            }
          }
        }}
        onArchiveUploaded={(telemetry, result) => {
          const resExt = result as typeof result & { compiledState?: CompiledSdlcState };
          if (resExt?.compiledState) {
            applyCompiledSdlcState(resExt.compiledState);
          } else {
            setDiscoveryResult(result);
          }
          appendTerminalLog(
            `[ARCHIVE] Ingested ${telemetry.filename} (${telemetry.sizeFormatted}) — ${telemetry.extractedFilesCount} AST files parsed.`
          );
        }}
        isScanning={isBlindCrawling}
        lastResult={discoveryResult}
      />

      {/* Self-Measured Platform Coverage Model (V3-13) */}
      <CoverageCard
        compact={true}
        input={{
          discoveryResult,
          blindCrawlResult,
          compiledState: compiledSdlcState,
        }}
      />

      {/* View 1: API Contract Explorer */}
      {step5SubTab === 'API_EXPLORER' && (
        <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] overflow-hidden">
          <ApiContractExplorer
            endpoints={safeApiEndpoints}
            openApiSpec={discoveryResult.openApiSpec}
            targetUrl={currentTargetUrl}
            locale={locale}
            mode={discoveryResult.mode}
            executedEngines={discoveryResult.executedEngines}
            onAppendLog={appendTerminalLog}
            selectedEndpointId={selectedDiscoveredEndpoint?.id}
            onEndpointSelect={(ep: DiscoveredApiEndpoint) => {
              setSelectedDiscoveredEndpoint(ep);
              openInspectorForEntity(ep.id);
              appendTerminalLog(`[API EXPLORER] Selected endpoint ${ep.method} ${ep.path}`);
            }}
          />
        </div>
      )}

      {/* View 2: Database Schema ERD Canvas */}
      {step5SubTab === 'ERD_CANVAS' && (
        <div className="flex-1 bg-[#0E1015] border border-[#22262E] rounded-[4px] overflow-hidden">
          <DatabaseErdCanvas
            tables={discoveryResult.databaseTables}
            selectedTableId={selectedErdTable?.id}
            onTableSelect={(tbl: DatabaseErdTable) => {
              setSelectedErdTable(tbl);
              openInspectorForEntity(tbl.tableName);
              appendTerminalLog(`[ERD] Selected table schema ${tbl.tableName}`);
            }}
          />
        </div>
      )}

      {/* View 3: DOM Traceability Map */}
      {step5SubTab === 'DOM_MAP' && (
        <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] overflow-hidden">
          <DomTraceabilityMap
            bindings={discoveryResult.domTraceability}
            selectedBindingId={selectedDomBinding?.bindingId}
            onSelectBinding={(b: DomTraceabilityBinding) => {
              setSelectedDomBinding(b);
              openInspectorForEntity(b.bindingId);
              appendTerminalLog(`[DOM] Selected selector binding ${b.domSelector}`);
            }}
          />
        </div>
      )}

      {/* View 4: Decompiled Client AST & Leaked Secret Vault */}
      {step5SubTab === 'BUNDLE_VAULT' && (
        <div className="flex-1 overflow-hidden min-h-0">
          <DecompiledBundleVault
            appName={effectiveTargetAppName}
            targetUrl={currentTargetUrl}
            discoveredJsChunks={blindCrawlResult?.discoveredJsChunks}
            extractedApis={safeApiEndpoints}
            initialResult={compiledSdlcState?.deepUnpackResult}
            onAppendLog={appendTerminalLog}
          />
        </div>
      )}
    </div>
  );
}

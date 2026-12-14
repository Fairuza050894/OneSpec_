'use client';

import React from 'react';
import {
  RotateCw,
  Zap,
  Cpu,
  Check,
  FileText,
  Globe,
  GitBranch,
  Folder,
  Search,
  ShieldCheck,
  CheckCircle2,
  EyeOff,
  Eye,
  MousePointer,
  AlertCircle,
  X,
  Lock,
  Link2,
  Layers,
  Upload,
  Server,
  Play,
  Square,
  ExternalLink,
} from 'lucide-react';
import type {
  LoginSurfaceProbeResult,
  BrdMatrixRow,
  ValidationRuleContract,
} from '@/types/sdlc';
import type { UpstreamLinkedProjectInfo } from '@/services/architectureDeconstructor';
import type { RecordedJourney } from '@/types/journey';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { detectEnvironment } from '@/lib/environmentDetector';
import type { useStudioLocale } from '@/lib/i18n';

export interface ExtractedEntity {
  id: string;
  type: 'ACTOR' | 'BUSINESS_RULE' | 'CONSTRAINT' | 'KPI';
  identifier: string;
  label: string;
  sourceText: string;
  status: 'EXTRACTED' | 'VALIDATED';
}

export interface InteractiveSessionState {
  isRunning: boolean;
  status: 'LOGIN_WAIT' | 'ROBOT_EXPLORING' | 'READY_TO_FINISH' | 'COMPLETED';
  pagesCount: number;
  apisCount: number;
  inputsCount: number;
  tablesCount: number;
  recordedStepsCount?: number;
  recordedJourney?: RecordedJourney | null;
}

export interface Step01IngestionWorkbenchProps {
  displayMode?: 'EXECUTIVE' | 'TECHNICAL';
  copy: ReturnType<typeof useStudioLocale>['copy'];
  locale: 'en' | 'id';
  isAnalyzingSource: boolean;
  isBlindCrawling: boolean;
  handleAnalyzeSourceAndBuildPipeline: () => void;
  interactiveSession: InteractiveSessionState;
  recordedJourney?: RecordedJourney | null;
  handleTriggerRobotExploration: () => void;
  handleFinishInteractiveSession: () => void;
  step1SourceTab: 'WEB_URL' | 'GIT_REPO' | 'ZIP_FOLDER' | 'STAKEHOLDER_MOM';
  setStep1SourceTab: (tab: 'WEB_URL' | 'GIT_REPO' | 'ZIP_FOLDER' | 'STAKEHOLDER_MOM') => void;
  blindTargetUrl: string;
  setBlindTargetUrl: (url: string) => void;
  targetUrlInputRef?: React.RefObject<HTMLInputElement | null>;
  interactiveNotice: { type: 'error' | 'warning' | 'success' | 'info'; text: string } | null;
  setInteractiveNotice: (notice: { type: 'error' | 'warning' | 'success' | 'info'; text: string } | null) => void;
  handleProbeLoginSurface: () => void;
  isProbingSurface: boolean;
  loginSurfaceProbe: LoginSurfaceProbeResult | null;
  dynamicFieldValues: Record<string, string>;
  setDynamicFieldValues: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  loginAccessType: string;
  setLoginAccessType: (type: string) => void;
  loginUsername: string;
  setLoginUsername: (u: string) => void;
  loginPassword: string;
  setLoginPassword: (p: string) => void;
  showLoginPassword: boolean;
  setShowLoginPassword: React.Dispatch<React.SetStateAction<boolean>>;
  isMaskSensitiveData: boolean;
  handleRunAutoRobot: () => void;
  isRunningAutoRobot: boolean;
  handleStartHumanSession: () => void;
  isStartingInteractive: boolean;
  gitProvider: 'github' | 'gitlab' | 'bitbucket' | 'self-hosted';
  setGitProvider: (p: 'github' | 'gitlab' | 'bitbucket' | 'self-hosted') => void;
  gitRepoUrl: string;
  setGitRepoUrl: (u: string) => void;
  gitBranch: string;
  setGitBranch: (b: string) => void;
  gitAuthToken: string;
  setGitAuthToken: (t: string) => void;
  localFolderPath: string;
  setLocalFolderPath: (p: string) => void;
  appendTerminalLog: (msg: string) => void;
  greenfieldProjectName: string;
  setGreenfieldProjectName: (n: string) => void;
  linkedUpstreamProject: UpstreamLinkedProjectInfo | null;
  selectedIntegrationTargetId: string;
  setSelectedIntegrationTargetId: (id: string) => void;
  vaultProjects: Array<{ projectId: string; projectName: string; latestApisCount: number }>;
  activeVaultProjectId: string;
  handleLinkVaultIntegrationProject: () => void;
  isLinkingIntegration: boolean;
  rawMoMNotes: string;
  setRawMoMNotes: (notes: string) => void;
  withoutNotesConfirmed?: boolean;
  setWithoutNotesConfirmed?: (confirmed: boolean) => void;
  extractedEntities: ExtractedEntity[];
  brdMatrixRows: BrdMatrixRow[];
  validationRules: ValidationRuleContract[];
  openInspectorForEntity: (id: string) => void;
  selectedEntityId: string;
  maskSensitiveText: (text: string) => string;
}

export function Step01IngestionWorkbench({
  displayMode = 'TECHNICAL',
  copy,
  locale,
  isAnalyzingSource,
  isBlindCrawling,
  handleAnalyzeSourceAndBuildPipeline,
  interactiveSession,
  recordedJourney,
  handleTriggerRobotExploration,
  handleFinishInteractiveSession,
  step1SourceTab,
  setStep1SourceTab,
  blindTargetUrl,
  setBlindTargetUrl,
  targetUrlInputRef,
  interactiveNotice,
  setInteractiveNotice,
  handleProbeLoginSurface,
  isProbingSurface,
  loginSurfaceProbe,
  dynamicFieldValues,
  setDynamicFieldValues,
  loginAccessType,
  setLoginAccessType,
  loginUsername,
  setLoginUsername,
  loginPassword,
  setLoginPassword,
  showLoginPassword,
  setShowLoginPassword,
  isMaskSensitiveData,
  handleRunAutoRobot,
  isRunningAutoRobot,
  handleStartHumanSession,
  isStartingInteractive,
  gitProvider,
  setGitProvider,
  gitRepoUrl,
  setGitRepoUrl,
  gitBranch,
  setGitBranch,
  gitAuthToken,
  setGitAuthToken,
  localFolderPath,
  setLocalFolderPath,
  appendTerminalLog,
  greenfieldProjectName,
  setGreenfieldProjectName,
  linkedUpstreamProject,
  selectedIntegrationTargetId,
  setSelectedIntegrationTargetId,
  vaultProjects,
  activeVaultProjectId,
  handleLinkVaultIntegrationProject,
  isLinkingIntegration,
  rawMoMNotes,
  setRawMoMNotes,
  withoutNotesConfirmed = false,
  setWithoutNotesConfirmed,
  extractedEntities,
  brdMatrixRows,
  validationRules,
  openInspectorForEntity,
  selectedEntityId,
  maskSensitiveText,
}: Step01IngestionWorkbenchProps) {
  const isAutonomousZeroDoc =
    rawMoMNotes.trim().startsWith('# [AUTONOMOUS ZERO-DOC') ||
    rawMoMNotes.trim().startsWith('[AUTONOMOUS ZERO-DOC');

  const [activeNotesMode, setActiveNotesMode] = React.useState<'HUMAN_MOM' | 'AUTONOMOUS_SUMMARY'>(
    isAutonomousZeroDoc ? 'AUTONOMOUS_SUMMARY' : 'HUMAN_MOM'
  );
  const [journeyPreviewTab, setJourneyPreviewTab] = React.useState<'UAT' | 'POM'>('UAT');
  const [journeyCopyState, setJourneyCopyState] = React.useState<'IDLE' | 'POM' | 'SPEC'>('IDLE');
  const effectiveJourney = recordedJourney || interactiveSession.recordedJourney || null;
  const totalCorrelatedApis = (effectiveJourney?.steps || []).reduce(
    (sum, s) => sum + (s.triggeredApis?.length || 0),
    0
  );
  const [humanNotes, setHumanNotes] = React.useState<string>(
    isAutonomousZeroDoc ? '' : rawMoMNotes
  );
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Offline Replay Integration State
  const [availableReplays, setAvailableReplays] = React.useState<
    Array<{ projectSlug: string; recordedOrigin: string; recordedAt: string; endpointCount: number }>
  >([]);

  React.useEffect(() => {
    let isMounted = true;
    async function loadAvailableReplays() {
      try {
        const res = await fetch('/api/replay');
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data?.success && Array.isArray(data.replays)) {
            setAvailableReplays(data.replays);
          }
        }
      } catch {}
    }
    loadAvailableReplays();
    return () => {
      isMounted = false;
    };
  }, []);

  const [availableSandboxes, setAvailableSandboxes] = React.useState<
    Array<{
      projectSlug: string;
      recordedOrigin: string;
      recordedAt: string;
      assetCount: number;
      apiCount: number;
      routeCount: number;
      isRunning: boolean;
      port?: number;
      url?: string;
    }>
  >([]);
  const [isSandboxActionLoading, setIsSandboxActionLoading] = React.useState<string | null>(null);

  const loadSandboxes = React.useCallback(async () => {
    try {
      const res = await fetch('/api/sandbox/mirror');
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.sandboxes)) {
          setAvailableSandboxes(data.sandboxes);
        }
      }
    } catch {}
  }, []);

  React.useEffect(() => {
    loadSandboxes();
  }, [loadSandboxes]);

  const handleToggleSandbox = async (sandbox: { projectSlug: string; isRunning: boolean }) => {
    setIsSandboxActionLoading(sandbox.projectSlug);
    try {
      const action = sandbox.isRunning ? 'stop' : 'start';
      await fetch('/api/sandbox/mirror', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, projectSlug: sandbox.projectSlug }),
      });
      await loadSandboxes();
    } catch {} finally {
      setIsSandboxActionLoading(null);
    }
  };

  const isCurrentlyReplayUrl = blindTargetUrl.includes('/api/replay/');

  const targetSlug = React.useMemo(() => {
    if (!blindTargetUrl) return '';
    return blindTargetUrl.toLowerCase().replace(/^https?:\/\//, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  }, [blindTargetUrl]);

  const matchingReplay = React.useMemo(() => {
    if (!availableReplays.length) return null;
    const replayMatch = blindTargetUrl.match(/\/api\/replay\/([a-z0-9_-]+)/i);
    if (replayMatch) {
      const found = availableReplays.find((r) => r.projectSlug === replayMatch[1]);
      if (found) return found;
    }
    if (targetSlug) {
      const found = availableReplays.find(
        (r) => r.projectSlug === targetSlug || targetSlug.includes(r.projectSlug) || r.projectSlug.includes(targetSlug)
      );
      if (found) return found;
    }
    return availableReplays[0] || null;
  }, [availableReplays, targetSlug, blindTargetUrl]);

  React.useEffect(() => {
    if (isAutonomousZeroDoc) {
      if (activeNotesMode === 'HUMAN_MOM' && !humanNotes) {
        setActiveNotesMode('AUTONOMOUS_SUMMARY');
      }
    } else if (rawMoMNotes.length > 0 && activeNotesMode === 'HUMAN_MOM') {
      setHumanNotes(rawMoMNotes);
    }
  }, [rawMoMNotes, isAutonomousZeroDoc]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fileName = file.name.toLowerCase();
    if (fileName.endsWith('.docx')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const buffer = event.target?.result as ArrayBuffer;
          const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
          const matches = text.match(/<w:t[^>]*>([^<]+)<\/w:t>/g);
          if (matches && matches.length > 0) {
            const extractedText = matches.map((m) => m.replace(/<[^>]+>/g, '')).join(' ');
            setHumanNotes(extractedText);
            setRawMoMNotes(extractedText);
            setActiveNotesMode('HUMAN_MOM');
          } else {
            const fallback = `[Imported from ${file.name}]\nDocument uploaded. Please paste notes if formatted.`;
            setHumanNotes(fallback);
            setRawMoMNotes(fallback);
            setActiveNotesMode('HUMAN_MOM');
          }
        } catch (err) {
          console.error('Failed to parse docx:', err);
        }
      };
      reader.readAsArrayBuffer(file);
    } else {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = (event.target?.result as string) || '';
        setHumanNotes(text);
        setRawMoMNotes(text);
        setActiveNotesMode('HUMAN_MOM');
      };
      reader.readAsText(file);
    }
  };

  return (
    <div className="min-h-full flex flex-col space-y-3">
      {/* Canvas Header & Primary Action Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pb-2.5 border-b border-[#22262E] shrink-0">
        <div>
          <h1 className="text-[17px] font-bold text-[#EDEDED] tracking-tight">
            {copy.step01.title}
          </h1>
          <p className="text-xs text-[#94A3B8] font-sans mt-0.5">
            {copy.step01.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleAnalyzeSourceAndBuildPipeline}
            disabled={isAnalyzingSource || isBlindCrawling}
            className="h-8 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-sans font-bold rounded-[3px] flex items-center gap-2 transition-colors cursor-pointer shrink-0"
            title={copy.step01.primaryCta}
          >
            {isAnalyzingSource || isBlindCrawling ? (
              <>
                <RotateCw className="h-3.5 w-3.5 animate-spin" />
                <span>{copy.step01.primaryCtaBusy}</span>
              </>
            ) : (
              <>
                <Zap className="h-3.5 w-3.5 fill-current text-[#FBBF24]" />
                <span>{copy.step01.primaryCta}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Human Recording Status Panel in Step 01 */}
      {interactiveSession.isRunning && (
        <div className="bg-[#111317] border border-[#059669]/50 p-3 rounded-[4px] font-sans text-xs flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-2.5 w-2.5 rounded-full bg-[#10B981] animate-ping shrink-0" />
            <div className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#34D399] flex items-center gap-2">
                  <span>
                    {copy.step01.liveSessionTitle} — Pages:{' '}
                    <span className="tabular-nums">{interactiveSession.pagesCount}</span> | APIs:{' '}
                    <span className="tabular-nums">{interactiveSession.apisCount}</span> | Controls:{' '}
                    <span className="tabular-nums">
                      {interactiveSession.inputsCount + interactiveSession.tablesCount}
                    </span>{' '}
                    | {copy.step01.journeyStepsLabel}:{' '}
                    <span className="tabular-nums">
                      {interactiveSession.recordedStepsCount ?? effectiveJourney?.steps?.length ?? 0}
                    </span>
                  </span>
                </span>
              </div>
              <span className="text-xs text-[#A1A1A1] mt-0.5">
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
              className="h-8 px-3 bg-[#1E293B] hover:bg-[#334155] disabled:opacity-50 text-[#F59E0B] border border-[#F59E0B]/40 rounded-[3px] font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>{copy.step01.autoTraverseBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleFinishInteractiveSession}
              className="h-8 px-3 bg-[#059669] hover:bg-[#047857] text-white rounded-[3px] font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{copy.step01.finishCompileBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* 4 Unified Source Selection Tabs (Aligned with SDLC Lifecycle) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-1 bg-[#0F1218] border border-white/[0.08] p-1 rounded-lg font-sans text-xs shrink-0">
        <button
          onClick={() => setStep1SourceTab('STAKEHOLDER_MOM')}
          className={`px-3 py-2 rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 truncate border ${
            step1SourceTab === 'STAKEHOLDER_MOM'
              ? 'bg-[#1B2230] text-white font-semibold border-blue-500/40 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] border-transparent'
          }`}
        >
          <FileText className={`h-3.5 w-3.5 shrink-0 ${step1SourceTab === 'STAKEHOLDER_MOM' ? 'text-blue-400' : ''}`} />
          <span className="truncate">{copy.step01.tabNotes}</span>
        </button>
        <button
          onClick={() => setStep1SourceTab('WEB_URL')}
          className={`px-3 py-2 rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 truncate border ${
            step1SourceTab === 'WEB_URL'
              ? 'bg-[#1B2230] text-white font-semibold border-blue-500/40 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] border-transparent'
          }`}
        >
          <Globe className={`h-3.5 w-3.5 shrink-0 ${step1SourceTab === 'WEB_URL' ? 'text-blue-400' : ''}`} />
          <span className="truncate">{copy.step01.tabWebUrl}</span>
        </button>
        <button
          onClick={() => setStep1SourceTab('GIT_REPO')}
          className={`px-3 py-2 rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 truncate border ${
            step1SourceTab === 'GIT_REPO'
              ? 'bg-[#1B2230] text-white font-semibold border-blue-500/40 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] border-transparent'
          }`}
        >
          <GitBranch className={`h-3.5 w-3.5 shrink-0 ${step1SourceTab === 'GIT_REPO' ? 'text-blue-400' : ''}`} />
          <span className="truncate">{copy.step01.tabGitRepo}</span>
        </button>
        <button
          onClick={() => setStep1SourceTab('ZIP_FOLDER')}
          className={`px-3 py-2 rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 truncate border ${
            step1SourceTab === 'ZIP_FOLDER'
              ? 'bg-[#1B2230] text-white font-semibold border-blue-500/40 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] border-transparent'
          }`}
        >
          <Folder className={`h-3.5 w-3.5 shrink-0 ${step1SourceTab === 'ZIP_FOLDER' ? 'text-blue-400' : ''}`} />
          <span className="truncate">{copy.step01.tabZipFolder}</span>
        </button>
      </div>

      {/* Tab 1: Live Web URL */}
      {step1SourceTab === 'WEB_URL' && (
        <div className="bg-[#0F1218] border border-white/[0.08] p-4 rounded-lg font-sans text-xs space-y-3.5 shrink-0">
          <div className="text-xs text-zinc-400 flex items-center justify-between pb-2 border-b border-white/[0.07] gap-2">
            <span className="font-semibold text-zinc-100">{copy.step01.scannerTitle}</span>
            <span className="text-blue-400/90 truncate text-[11px]">{copy.step01.scannerHint}</span>
          </div>

          {/* STEP 1: Top URL Bar + Scan Button */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <span className="text-zinc-400 text-[11px] font-medium uppercase tracking-wide whitespace-nowrap shrink-0">
                {copy.step01.targetUrlLabel}
              </span>
              <input
                ref={targetUrlInputRef}
                type="text"
                aria-label={copy.step01.targetUrlLabel || 'Target URL'}
                value={blindTargetUrl}
                onChange={(e) => {
                  setBlindTargetUrl(e.target.value);
                  if (interactiveNotice) setInteractiveNotice(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleProbeLoginSurface();
                  }
                }}
                placeholder="http://10.10.15.75:3100/ or https://app.example.com"
                className={`flex-1 min-w-0 h-10 px-3 bg-[#090B10] border text-zinc-100 rounded-md outline-none select-text transition-colors ${
                  interactiveNotice?.type === 'warning'
                    ? 'border-amber-600 focus:border-amber-400'
                    : 'border-white/[0.09] focus:border-blue-500/60'
                }`}
              />
            </div>

            <button
              type="button"
              onClick={() => handleProbeLoginSurface()}
              disabled={isProbingSurface}
              className="h-10 px-4 bg-[#161B26] hover:bg-[#1E2534] border border-blue-500/40 hover:border-blue-400/60 disabled:opacity-50 text-zinc-100 font-semibold text-xs rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              {isProbingSurface ? (
                <>
                  <RotateCw className="h-3.5 w-3.5 animate-spin text-blue-400" />
                  <span>{copy.step01.scanBtnBusy}</span>
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5 text-blue-400" />
                  <span>{copy.step01.scanBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* Offline Replay Mode Banner (When Fixture is Available) */}
          {matchingReplay && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 p-2.5 bg-[#0B0D12] border border-amber-500/30 rounded-md text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                <span className="font-semibold text-amber-300 uppercase tracking-wide text-[11px]">
                  {copy.step01.offlineReplayTitle}
                </span>
                <span className="px-1.5 py-0.5 bg-amber-500/15 text-amber-300 rounded text-[11px] font-mono font-medium">
                  {matchingReplay.endpointCount} {copy.step01.offlineReplayEndpointsReady}
                </span>
                <span className="text-[11px] text-zinc-400 truncate">
                  {copy.step01.offlineReplayDesc} ({copy.step01.offlineReplayRecordedOn} {new Date(matchingReplay.recordedAt).toLocaleDateString()})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (isCurrentlyReplayUrl) {
                    if (matchingReplay.recordedOrigin && matchingReplay.recordedOrigin !== 'unknown') {
                      setBlindTargetUrl(matchingReplay.recordedOrigin);
                    }
                  } else {
                    const replayUrl = typeof window !== 'undefined'
                      ? `${window.location.origin}/api/replay/${matchingReplay.projectSlug}`
                      : `http://localhost:3000/api/replay/${matchingReplay.projectSlug}`;
                    setBlindTargetUrl(replayUrl);
                  }
                }}
                className={`px-3 h-7 rounded-md font-semibold text-xs transition-colors cursor-pointer shrink-0 ${
                  isCurrentlyReplayUrl
                    ? 'bg-amber-500 text-black hover:bg-amber-400'
                    : 'bg-[#161B26] hover:bg-[#1E2534] text-amber-300 border border-amber-500/40'
                }`}
              >
                {isCurrentlyReplayUrl ? copy.step01.offlineReplayActive : copy.step01.offlineReplayToggle}
              </button>
            </div>
          )}

          {/* Offline Web Sandbox Mirror Panel */}
          {availableSandboxes.length > 0 && (
            <div className="p-2.5 bg-[#0B0D12] border border-white/[0.07] rounded-md space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-cyan-400" />
                  <span className="font-semibold text-zinc-200 uppercase tracking-wider text-[11px]">
                    {copy.step01.sandboxMirrorTitle}
                  </span>
                  <span className="px-1.5 py-0.5 bg-cyan-950/60 border border-cyan-800/60 text-cyan-400 rounded text-[11px] font-mono font-medium">
                    {availableSandboxes.length}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  {copy.step01.sandboxMirrorSubtitle}
                </p>
              </div>

              <div className={`grid grid-cols-1 ${availableSandboxes.length > 1 ? 'md:grid-cols-2' : ''} gap-2`}>
                {availableSandboxes.map((sb) => {
                  const isActionLoading = isSandboxActionLoading === sb.projectSlug;
                  const isCurrentTarget = sb.url && blindTargetUrl === sb.url;
                  return (
                    <div
                      key={sb.projectSlug}
                      className="px-3 py-2 bg-[#11141B] border border-white/[0.07] hover:border-white/[0.14] rounded-md flex flex-wrap items-center justify-between gap-2 text-xs transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              sb.isRunning ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
                            }`}
                          />
                          <span className="font-semibold text-zinc-100 font-mono truncate" title={sb.projectSlug}>
                            {sb.projectSlug}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-mono uppercase font-semibold shrink-0 ${
                            sb.isRunning
                              ? 'bg-emerald-950/70 border border-emerald-800/80 text-emerald-300'
                              : 'bg-zinc-900 border border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {sb.isRunning ? copy.step01.sandboxStatusRunning : copy.step01.sandboxStatusStopped}
                        </span>
                        <span className="text-[11px] text-zinc-400 font-mono">
                          {sb.assetCount} {copy.step01.sandboxAssetsCount} {'·'} {sb.apiCount} {copy.step01.sandboxApisCount}
                        </span>
                        {sb.url && (
                          <span className="text-cyan-400 font-mono text-[11px] font-semibold">{sb.url}</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleSandbox(sb)}
                          disabled={isActionLoading}
                          className={`px-2.5 h-7 rounded font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                            sb.isRunning
                              ? 'bg-red-950/40 hover:bg-red-900/50 border border-red-800/60 text-red-300'
                              : 'bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-800/60 text-emerald-300'
                          }`}
                        >
                          {isActionLoading ? (
                            <RotateCw className="h-3 w-3 animate-spin" />
                          ) : sb.isRunning ? (
                            <Square className="h-3 w-3" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                          <span>
                            {sb.isRunning ? copy.step01.sandboxStopBtn : copy.step01.sandboxStartBtn}
                          </span>
                        </button>

                        {sb.isRunning && sb.url && (
                          <>
                            <button
                              type="button"
                              onClick={() => window.open(sb.url, '_blank')}
                              className="px-2.5 h-7 rounded font-semibold text-xs bg-[#16191F] hover:bg-[#1E242E] border border-white/[0.1] text-zinc-300 flex items-center gap-1 transition-colors cursor-pointer"
                              title={sb.url}
                            >
                              <ExternalLink className="h-3 w-3 text-cyan-400" />
                              <span>{copy.step01.sandboxOpenBrowserBtn}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setBlindTargetUrl(sb.url!)}
                              className={`px-2.5 h-7 rounded font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer ${
                                isCurrentTarget
                                  ? 'bg-cyan-600 text-white'
                                  : 'bg-[#16191F] hover:bg-[#1E242E] border border-cyan-800/60 text-cyan-300'
                              }`}
                            >
                              <Check className="h-3 w-3" />
                              <span>{copy.step01.sandboxUseAsTargetBtn}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2: Surface Configuration & Authentication Credential Inputs (Always Visible) */}
          <div className="bg-[#0B0D12] border border-white/[0.07] p-3.5 rounded-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pb-2 border-b border-white/[0.07]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
                <span className="font-semibold text-zinc-100 uppercase tracking-wider text-[11px]">
                  {loginSurfaceProbe
                    ? `${copy.step01.detectedSurface}: ${loginSurfaceProbe.pageTitle}`
                    : 'Surface Configuration & Authentication Credentials'}
                </span>
              </div>
              <span className="text-zinc-400 font-mono text-[11px] truncate max-w-[360px]">
                {maskSensitiveText(loginSurfaceProbe?.targetUrl || blindTargetUrl || 'http://localhost:3000')}
              </span>
            </div>

            {loginSurfaceProbe && !loginSurfaceProbe.requiresLogin && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-[#059669]/15 border border-[#059669]/40 text-[#34D399] rounded-[3px] text-xs font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{copy.step01.publicPageBanner}</span>
              </div>
            )}

            {/* Check if probed tabs already cover Access/Role (Pancaran / External) */}
            {(() => {
              const hasTabAccessControl = Boolean(
                loginSurfaceProbe?.detectedTabs?.some(
                  (t) =>
                    t.options.some((opt) =>
                      /pancaran|eksternal|external|internal|domain|role|tenant/i.test(opt)
                    ) || /access|role|domain|tipe|tenant/i.test(t.label || '')
                )
              );

              return (
                <>
                  {/* Detected Role / Access Switcher Tabs if probed */}
                  {loginSurfaceProbe?.detectedTabs && loginSurfaceProbe.detectedTabs.length > 0 && (
                    <div className="space-y-2">
                      {loginSurfaceProbe.detectedTabs.map((tabGroup) => (
                        <div key={tabGroup.selector} className="space-y-1">
                          <label className="text-xs text-[#94A3B8] uppercase font-bold block">
                            {tabGroup.label}
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5 bg-[#111317] border border-[#22262E] p-1 rounded-[3px]">
                            {tabGroup.options.map((opt) => {
                              const isSelected =
                                dynamicFieldValues[tabGroup.selector] === opt ||
                                loginAccessType.toLowerCase() === opt.toLowerCase();
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => {
                                    setDynamicFieldValues((prev) => ({
                                      ...prev,
                                      [tabGroup.selector]: opt,
                                      access_type: opt,
                                      accessRoleOrTenant: opt,
                                    }));
                                    setLoginAccessType(opt);
                                  }}
                                  className={`px-3 py-1.5 rounded-[2px] text-xs transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-[#2563EB] text-white font-bold'
                                      : 'text-[#A1A1A1] hover:text-[#EDEDED] hover:bg-[#16191F]'
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Guaranteed Inputs: Username, Password, and Access Type */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    {/* 1. Username / User ID */}
                    <div
                      className={`${
                        hasTabAccessControl ? 'md:col-span-6' : 'md:col-span-4'
                      } flex flex-col gap-1 min-w-0`}
                    >
                      <label className="text-xs text-[#A1A1A1] uppercase font-bold truncate flex items-center gap-1">
                        <span>Username / User ID *</span>
                      </label>
                      <input
                        type="text"
                        aria-label="Username / User ID"
                        value={isMaskSensitiveData ? maskSensitiveText(loginUsername) : loginUsername}
                        readOnly={isMaskSensitiveData}
                        onChange={(e) => {
                          if (isMaskSensitiveData) return;
                          const val = e.target.value;
                          setLoginUsername(val);
                          if (loginSurfaceProbe) {
                            const userInp = loginSurfaceProbe.detectedInputs.find((i) =>
                              /user|email|login/i.test(`${i.name} ${i.label}`)
                            );
                            if (userInp) {
                              setDynamicFieldValues((prev) => ({ ...prev, [userInp.selector]: val }));
                            }
                          }
                        }}
                        placeholder="Username / NIP / Email..."
                        className="w-full min-w-0 h-9 px-2.5 bg-[#111317] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none select-text text-xs"
                      />
                    </div>

                    {/* 2. Password / Kata Sandi */}
                    <div
                      className={`${
                        hasTabAccessControl ? 'md:col-span-6' : 'md:col-span-4'
                      } flex flex-col gap-1 min-w-0`}
                    >
                      <label className="text-xs text-[#A1A1A1] uppercase font-bold truncate flex items-center gap-1">
                        <span>Password / Kata Sandi *</span>
                      </label>
                      <div className="relative w-full min-w-0 flex items-center">
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          aria-label="Password / Kata Sandi"
                          value={loginPassword}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLoginPassword(val);
                            if (loginSurfaceProbe) {
                              const passInp = loginSurfaceProbe.detectedInputs.find(
                                (i) => i.type === 'password' || /pass/i.test(i.name)
                              );
                              if (passInp) {
                                setDynamicFieldValues((prev) => ({ ...prev, [passInp.selector]: val }));
                              }
                            }
                          }}
                          placeholder={locale === 'id' ? 'Masukkan kata sandi...' : 'Enter password...'}
                          className="w-full min-w-0 h-9 px-2.5 pr-8 bg-[#111317] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none select-text text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                          className="absolute right-1 top-1 w-7 h-7 flex items-center justify-center text-[#94A3B8] hover:text-[#EDEDED] cursor-pointer"
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                        >
                          {showLoginPassword ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* 3. Tipe Akses / Domain Otorisasi (Pancaran / Eksternal) */}
                    {!hasTabAccessControl && (
                      <div className="md:col-span-4 flex flex-col gap-1 min-w-0">
                        <label htmlFor="login-access-type-select" className="text-xs text-[#A1A1A1] uppercase font-bold truncate flex items-center gap-1">
                          <span>Tipe Akses / Domain *</span>
                        </label>
                        <select
                          id="login-access-type-select"
                          aria-label="Tipe Akses / Domain"
                          value={loginAccessType}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLoginAccessType(val);
                            setDynamicFieldValues((prev) => ({
                              ...prev,
                              access_type: val,
                              accessRoleOrTenant: val,
                            }));
                            if (loginSurfaceProbe) {
                              const sel = loginSurfaceProbe.detectedSelects.find((s) =>
                                /pancaran|eksternal|role|domain|access/i.test(`${s.name} ${s.label}`)
                              );
                              if (sel) {
                                setDynamicFieldValues((prev) => ({ ...prev, [sel.selector]: val }));
                              }
                            }
                          }}
                          className="w-full min-w-0 h-9 px-2.5 bg-[#111317] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none cursor-pointer text-xs"
                        >
                          <option value="Pancaran">Pancaran (Internal Domain)</option>
                          <option value="Eksternal">Eksternal (Partner / Vendor Domain)</option>
                          {loginSurfaceProbe?.detectedSelects
                            ?.flatMap((s) => s.options)
                            ?.filter(
                              (o) =>
                                o.value !== 'Pancaran' &&
                                o.value !== 'Eksternal' &&
                                o.value &&
                                o.value.trim() !== ''
                            )
                            ?.map((o, idx) => (
                              <option key={`${o.value}-${idx}`} value={o.value}>
                                {o.label || o.value}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    {/* Extra detected inputs */}
                    {loginSurfaceProbe?.detectedInputs
                      ?.filter(
                        (inp) =>
                          inp.type !== 'password' &&
                          !/user|email|login|username|nip|nik/i.test(
                            `${inp.name} ${inp.label} ${inp.placeholder}`
                          )
                      )
                      ?.map((inp) => (
                        <div key={inp.selector} className="md:col-span-4 flex flex-col gap-1 min-w-0">
                          <label className="text-xs text-[#94A3B8] uppercase font-bold truncate">
                            {inp.label || inp.placeholder || inp.name}
                            {inp.required ? ' *' : ''}
                          </label>
                          <input
                            type={inp.type}
                            aria-label={inp.label || inp.placeholder || inp.name}
                            value={dynamicFieldValues[inp.selector] || ''}
                            onChange={(e) =>
                              setDynamicFieldValues((prev) => ({
                                ...prev,
                                [inp.selector]: e.target.value,
                              }))
                            }
                            placeholder={inp.placeholder || inp.label || inp.name}
                            className="w-full min-w-0 h-9 px-2.5 bg-[#111317] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none select-text text-xs"
                          />
                        </div>
                      ))}
                  </div>
                </>
              );
            })()}
          </div>

          {/* STEP 3: Dual Execution Modes (Side-by-Side) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* MODE A: Autonomous Discovery */}
            <div className="bg-[#0B0D12] border border-white/[0.08] hover:border-white/[0.14] p-3.5 rounded-md flex flex-col justify-between gap-2.5 transition-colors">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-zinc-100">{copy.step01.modeATitle}</div>
                <p className="text-xs text-zinc-400 font-sans leading-relaxed">
                  {copy.step01.modeADesc}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunAutoRobot}
                disabled={isRunningAutoRobot || isBlindCrawling}
                className="w-full h-9 px-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-xs rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {isRunningAutoRobot || isBlindCrawling ? (
                  <>
                    <RotateCw className="h-3.5 w-3.5 animate-spin" />
                    <span>{copy.step01.modeABtnBusy}</span>
                  </>
                ) : (
                  <>
                    <Cpu className="h-3.5 w-3.5 shrink-0" />
                    <span>{copy.step01.modeABtn}</span>
                  </>
                )}
              </button>
            </div>

            {/* MODE B: Guided Browser Session */}
            <div className="bg-[#0B0D12] border border-white/[0.08] hover:border-white/[0.14] p-3.5 rounded-md flex flex-col justify-between gap-2.5 transition-colors">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-zinc-100">{copy.step01.modeBTitle}</div>
                <p className="text-xs text-zinc-400 font-sans leading-relaxed">
                  {copy.step01.modeBDesc}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStartHumanSession()}
                  disabled={isStartingInteractive}
                  className="flex-1 h-9 px-3 bg-[#161B26] hover:bg-[#1E2534] border border-white/[0.12] hover:border-blue-500/40 disabled:opacity-50 text-zinc-100 font-semibold text-xs rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isStartingInteractive ? (
                    <>
                      <RotateCw className="h-3.5 w-3.5 animate-spin text-blue-400" />
                      <span>{copy.step01.modeBBtnBusy}</span>
                    </>
                  ) : (
                    <>
                      <MousePointer className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                      <span>{copy.step01.modeBBtn}</span>
                    </>
                  )}
                </button>

                {interactiveSession.isRunning && (
                  <button
                    type="button"
                    onClick={handleFinishInteractiveSession}
                    className="h-9 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    title="Complete guided harvest and compile all 12 Steps"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{copy.step01.finishCompileBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Inline Notice / Validation Feedback Banner */}
          {interactiveNotice && (
            <div
              role="alert"
              className={`px-3 py-2 rounded-[3px] border text-xs flex items-center justify-between gap-2 ${
                interactiveNotice.type === 'error'
                  ? 'bg-[#DC2626]/10 border-[#DC2626]/50 text-[#FCA5A5]'
                  : interactiveNotice.type === 'warning'
                  ? 'bg-[#D97706]/10 border-[#D97706]/50 text-[#FBBF24]'
                  : interactiveNotice.type === 'success'
                  ? 'bg-[#059669]/10 border-[#059669]/50 text-[#34D399]'
                  : 'bg-[#2563EB]/10 border-[#2563EB]/50 text-[#93C5FD]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate whitespace-normal">{interactiveNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setInteractiveNotice(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Environment Classification & Mutation Guard */}
          <div className="pt-2.5 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="text-zinc-400 uppercase font-semibold text-[11px]">{copy.step01.safetyGuardLabel}</span>
              {detectEnvironment(blindTargetUrl).mode === 'SANDBOX_AUTONOMOUS' ? (
                <span className="badge-tag px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold text-[11px] flex items-center gap-1.5 rounded">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>{copy.step01.safetySandbox}</span>
                </span>
              ) : (
                <span className="badge-tag px-2 py-0.5 bg-orange-500/15 border border-orange-500/30 text-orange-300 font-semibold text-[11px] flex items-center gap-1.5 rounded">
                  <Lock className="h-3 w-3" />
                  <span>{copy.step01.safetyProduction}</span>
                </span>
              )}
            </div>
            <span
              className="text-[11px] text-zinc-400"
              title={detectEnvironment(blindTargetUrl).reason}
            >
              {detectEnvironment(blindTargetUrl).reason}
            </span>
          </div>
        </div>
      )}

      {/* Tab 2: Git Repository Connect */}
      {step1SourceTab === 'GIT_REPO' && (
        <div className="bg-[#111317] border border-[#22262E] p-4 rounded-[4px] font-sans text-[12px] space-y-4 shrink-0">
          <div className="text-xs text-[#A1A1A1] flex items-center justify-between pb-2 border-b border-[#22262E]">
            <span className="font-bold text-[#EDEDED]">
              Real Git Clone &amp; Multi-Framework Static AST Scanner
            </span>
            <span className="text-[#2563EB]">
              Isolated Temp Sandbox · Next.js / Fastify / Express / Go / Python / Prisma / SQL
            </span>
          </div>
          <div className="grid grid-cols-12 gap-3 items-center">
            <div className="col-span-12 md:col-span-2">
              <select
                value={gitProvider}
                onChange={(e) => setGitProvider(e.target.value as any)}
                aria-label="Git Provider"
                className="w-full h-9 px-2 bg-[#0B0C0E] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none cursor-pointer"
              >
                <option value="github">GitHub</option>
                <option value="gitlab">GitLab</option>
                <option value="bitbucket">Bitbucket</option>
                <option value="self-hosted">Self-Hosted Git</option>
              </select>
            </div>
            <div className="col-span-12 md:col-span-5 flex items-center gap-2">
              <span className="text-[#94A3B8] text-xs whitespace-nowrap">REPO URL:</span>
              <input
                type="text"
                aria-label="Git Repository URL"
                value={gitRepoUrl}
                onChange={(e) => setGitRepoUrl(e.target.value)}
                placeholder="https://github.com/org/repo.git"
                className="flex-1 h-9 px-3 bg-[#0B0C0E] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none"
              />
            </div>
            <div className="col-span-6 md:col-span-2 flex items-center gap-2">
              <span className="text-[#94A3B8] text-xs whitespace-nowrap">BRANCH:</span>
              <input
                type="text"
                aria-label="Git Branch"
                value={gitBranch}
                onChange={(e) => setGitBranch(e.target.value)}
                placeholder="main"
                className="w-full h-9 px-2.5 bg-[#0B0C0E] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none"
              />
            </div>
            <div className="col-span-6 md:col-span-3 flex items-center gap-2">
              <span className="text-[#94A3B8] text-xs whitespace-nowrap">TOKEN:</span>
              <input
                type="password"
                aria-label="Git Authentication Token"
                value={gitAuthToken}
                onChange={(e) => setGitAuthToken(e.target.value)}
                placeholder="Personal Access Token (optional)"
                className="w-full h-9 px-2.5 bg-[#0B0C0E] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Upload .ZIP Archive / Local Folder */}
      {step1SourceTab === 'ZIP_FOLDER' && (
        <div className="bg-[#111317] border border-[#22262E] p-4 rounded-[4px] font-sans text-[12px] space-y-4 shrink-0">
          <div className="text-xs text-[#A1A1A1] flex items-center justify-between pb-2 border-b border-[#22262E]">
            <span className="font-bold text-[#EDEDED]">Device Archive / Local Workspace Ingestion</span>
            <span className="text-[#10B981]">Direct Filesystem AST Inspection &amp; Route DTO Extraction</span>
          </div>
          <div className="grid grid-cols-12 gap-3 items-center">
            <div className="col-span-12 md:col-span-7 flex items-center gap-2">
              <span className="text-[#94A3B8] text-xs whitespace-nowrap">LOCAL PATH:</span>
              <input
                type="text"
                aria-label="Local Project Path"
                value={localFolderPath}
                onChange={(e) => setLocalFolderPath(e.target.value)}
                placeholder="/Users/username/Projects/my-app"
                className="flex-1 h-9 px-3 bg-[#0B0C0E] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] rounded-[3px] outline-none"
              />
            </div>
            <div className="col-span-12 md:col-span-5 flex items-center gap-2">
              <span className="text-[#94A3B8] text-xs whitespace-nowrap">OR UPLOAD:</span>
              <input
                type="file"
                aria-label="Upload Project Archive"
                accept=".zip,.tar.gz"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setLocalFolderPath(file.name);
                    appendTerminalLog(
                      `[UPLOAD] Selected archive: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`
                    );
                  }
                }}
                className="flex-1 text-xs text-[#A1A1A1] file:mr-2 file:py-1 file:px-2.5 file:rounded-[2px] file:border-0 file:text-xs file:bg-[#16191F] file:text-[#EDEDED] file:cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Greenfield Stakeholder MoM / New Project From Zero */}
      {step1SourceTab === 'STAKEHOLDER_MOM' && (
        <div className="bg-[#111317] border border-[#8B5CF6]/40 p-3.5 rounded-[4px] font-sans text-xs space-y-2.5 shrink-0">
          <div className="text-xs text-[#A1A1A1] flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#22262E]">
            <span className="font-bold text-[#EDEDED]">{copy.step01.greenfieldNameLabel}</span>
            <span className="text-[#A78BFA]">{copy.step01.greenfieldHint}</span>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              type="text"
              value={greenfieldProjectName}
              onChange={(e) => setGreenfieldProjectName(e.target.value)}
              placeholder={copy.step01.greenfieldNamePlaceholder}
              className="flex-1 h-9 px-3 bg-[#0B0C0E] border border-[#22262E] focus:border-[#8B5CF6] text-[#EDEDED] rounded-[3px] outline-none select-text"
            />
            <button
              type="button"
              onClick={handleAnalyzeSourceAndBuildPipeline}
              disabled={isAnalyzingSource}
              className="h-9 px-4 bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-50 text-white font-bold text-xs rounded-[3px] flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
            >
              <Zap className="h-3.5 w-3.5 fill-current" />
              <span>{isAnalyzingSource ? copy.step01.primaryCtaBusy : copy.step01.primaryCta}</span>
            </button>
          </div>
        </div>
      )}

      {/* Part 3: Cross-Project Vault Integration Linker Bar in Step 01 */}
      <div className="bg-[#0F1218] border border-white/[0.08] px-3.5 py-2.5 rounded-lg font-sans text-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Link2 className="h-3.5 w-3.5 text-blue-400 shrink-0" />
          <span className="font-semibold text-zinc-200 whitespace-nowrap">
            {locale === 'id'
              ? 'Integrasikan dengan Proyek Lain di Vault (Opsional):'
              : 'Link Integration Target from Vault (Optional):'}
          </span>
          {linkedUpstreamProject && (
            <span className="px-2 py-0.5 bg-blue-500/15 border border-blue-500/30 text-blue-300 rounded text-xs font-semibold truncate">
              {linkedUpstreamProject.projectName} ({linkedUpstreamProject.linkedContracts.length} APIs)
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Link Integration Target from Saved Vault Projects"
            value={selectedIntegrationTargetId}
            onChange={(e) => setSelectedIntegrationTargetId(e.target.value)}
            className="h-8 px-2.5 bg-[#090B10] border border-white/[0.09] focus:border-blue-500/60 text-zinc-100 rounded-md outline-none text-xs cursor-pointer min-w-[210px]"
          >
            <option value="">
              {locale === 'id' ? 'Pilih Proyek dari Vault...' : 'Select Project from Vault...'}
            </option>
            {vaultProjects
              .filter((p) => p.projectId !== activeVaultProjectId)
              .map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectName} ({p.latestApisCount} APIs)
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={() => handleLinkVaultIntegrationProject()}
            disabled={!selectedIntegrationTargetId || isLinkingIntegration}
            className="h-8 px-3 bg-[#161B26] hover:bg-[#1E2534] border border-white/[0.12] hover:border-blue-500/40 disabled:opacity-40 text-zinc-200 font-semibold rounded-md flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Link2 className="h-3.5 w-3.5 text-blue-400" />
            <span>
              {locale === 'id' ? 'Sambungkan Kontrak Integrasi' : 'Link Integration Contracts'}
            </span>
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-12 gap-4 min-h-[280px]">
        {/* Left Column: Raw Stakeholder MoM & Notes / Autonomous Discovery Summary */}
        {displayMode !== 'EXECUTIVE' && (
          <div className="col-span-12 lg:col-span-5 flex flex-col bg-[#111317] border border-[#22262E] rounded-[4px] p-3 space-y-2.5 min-h-[280px]">
            {/* Header with Dual Tabs: Human Notes vs Autonomous Summary */}
            <div className="flex flex-wrap items-center justify-between pb-1.5 border-b border-[#22262E] gap-2 shrink-0">
              <div className="flex items-center gap-1 bg-[#0B0C0E] border border-[#22262E] p-0.5 rounded-[3px]">
                <button
                  type="button"
                  onClick={() => setActiveNotesMode('HUMAN_MOM')}
                  className={`px-2 py-0.5 text-xs font-sans rounded-[2px] transition-colors cursor-pointer ${
                    activeNotesMode === 'HUMAN_MOM'
                      ? 'bg-[#2563EB] text-white font-bold'
                      : 'text-[#A1A1A1] hover:text-[#EDEDED]'
                  }`}
                >
                  {copy.step01.humanNotesTitle}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveNotesMode('AUTONOMOUS_SUMMARY')}
                  className={`px-2 py-0.5 text-xs font-sans rounded-[2px] transition-colors cursor-pointer flex items-center gap-1 ${
                    activeNotesMode === 'AUTONOMOUS_SUMMARY'
                      ? 'bg-[#B45309] text-white font-bold'
                      : 'text-[#A1A1A1] hover:text-[#EDEDED]'
                  }`}
                >
                  <span>{copy.step01.discoverySummaryTitle}</span>
                  {isAutonomousZeroDoc && (
                    <span className="px-1 py-0.2 bg-black/40 text-xs rounded uppercase font-bold text-amber-200">
                      CRAWL
                    </span>
                  )}
                </button>
              </div>

              {activeNotesMode === 'HUMAN_MOM' ? (
                <div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".md,.txt,.docx,.vtt,text/plain,text/markdown"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1 px-2 py-0.5 bg-[#16191F] border border-[#22262E] hover:border-[#3B82F6] text-[#EDEDED] text-xs font-sans rounded-[2px] transition-colors cursor-pointer"
                    title={copy.step01.uploadNotesBtn}
                  >
                    <Upload className="h-3 w-3 text-[#3B82F6]" />
                    <span>{copy.step01.uploadNotesBtn}</span>
                  </button>
                </div>
              ) : (
                <span className="text-xs font-sans text-[#F59E0B] uppercase font-bold">
                  {locale === 'id' ? 'Hasil Discovery Otomatis' : 'Autonomous Discovery'}
                </span>
              )}
            </div>

            {activeNotesMode === 'HUMAN_MOM' ? (
              <textarea
                value={humanNotes}
                onChange={(e) => {
                  setHumanNotes(e.target.value);
                  setRawMoMNotes(e.target.value);
                }}
                placeholder={copy.step01.humanNotesPlaceholder}
                className="flex-1 w-full min-h-[160px] bg-[#0B0C0E] border border-[#22262E] rounded-[3px] p-2.5 text-[12px] font-sans leading-[1.55] text-[#EDEDED] resize-none outline-none focus:border-[#3B82F6]"
              />
            ) : (
              <div className="flex-1 flex flex-col space-y-2 min-h-[160px] overflow-hidden">
                <div className="px-2 py-1 bg-[#1F1608] border border-[#F59E0B]/30 rounded text-xs font-sans text-[#FBBF24]">
                  {locale === 'id'
                    ? 'Ringkasan ini dihasilkan dari penelusuran as-built tanpa dokumen sumber. Unggah atau tempel notulen manusia di tab sebelah untuk menghasilkan BRD normatif.'
                    : 'This summary was compiled from as-built discovery without source documents. Upload or paste human notes in the other tab to generate normative BRD.'}
                </div>
                <textarea
                  readOnly
                  value={rawMoMNotes}
                  className="flex-1 w-full min-h-[130px] bg-[#0B0C0E] border border-[#22262E] rounded-[3px] p-2.5 text-xs font-mono leading-[1.5] text-[#A1A1A1] resize-none outline-none cursor-default"
                />
              </div>
            )}

            <div className="px-2.5 py-1.5 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] text-xs text-[#A1A1A1] font-sans flex items-center justify-between gap-2 shrink-0">
              <span className="whitespace-nowrap">{copy.step01.activeScopeLabel}</span>
              <strong className="text-[#10B981] font-mono tabular-nums truncate">
                {brdMatrixRows.length} {copy.step01.rulesUnit} · {validationRules.length}{' '}
                {copy.step01.contractsUnit}
              </strong>
            </div>

            {setWithoutNotesConfirmed && (
              <label className="px-2.5 py-1.5 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] text-xs font-sans text-[#A1A1A1] flex items-center gap-2 cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  data-testid="without-notes-checkbox"
                  checked={withoutNotesConfirmed}
                  onChange={(e) => setWithoutNotesConfirmed(e.target.checked)}
                  className="accent-[#F59E0B] cursor-pointer"
                />
                <span>{copy.step01.withoutNotesConfirmLabel}</span>
              </label>
            )}
          </div>
        )}

        {/* Right Column: Extracted Entities, Actors & Constraints (Expanded to full width in Executive Mode) */}
        <div className={`col-span-12 ${displayMode === 'EXECUTIVE' ? 'lg:col-span-12' : 'lg:col-span-7'} flex flex-col bg-[#111317] border border-[#22262E] rounded-[4px] p-3 space-y-2.5 min-h-[280px] overflow-hidden`}>
          <div className="flex items-center justify-between pb-1.5 border-b border-[#22262E] shrink-0">
            <div className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-[#10B981]" />
              <span className="text-[12.5px] font-bold text-[#EDEDED]">
                {copy.step01.entitiesCardTitle}
              </span>
            </div>
            <span className="badge-tag px-2 py-0.5 bg-[#059669]/20 text-[#10B981] font-bold tabular-nums text-xs">
              {extractedEntities.length} {copy.step01.extractedBadge}
            </span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label={copy.step01.extractedBadge || 'Extracted Entities Table'}
            className="flex-1 overflow-auto border border-[#22262E] rounded-[3px] min-h-[180px]"
          >
            <table className="w-full table-fixed border-collapse text-left text-[12px]">
              <thead className="bg-[#16191F] text-[#94A3B8] border-b border-[#22262E] sticky top-0 font-sans text-xs uppercase z-10">
                <tr>
                  <th className="py-2.5 px-3 w-[112px] border-r border-white/[0.07]">
                    {copy.step01.colType}
                  </th>
                  <th className="py-2.5 px-3 w-[184px] border-r border-white/[0.07]">
                    {copy.step01.colId}
                  </th>
                  <th className="py-2.5 px-3 border-r border-[#22262E]">
                    {copy.step01.colStatement}
                  </th>
                  <th className="py-2.5 px-3 w-[26%]">{copy.step01.colExcerpt}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22262E] bg-[#111317]">
                {extractedEntities.map((ent) => (
                  <tr
                    key={ent.id}
                    onClick={() => openInspectorForEntity(ent.identifier)}
                    className={`hover:bg-[#16191F] cursor-pointer transition-colors ${
                      selectedEntityId === ent.identifier ? 'bg-[#16191F]' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 border-r border-[#22262E] whitespace-nowrap">
                      <span
                        className={`badge-tag px-1.5 py-0.5 font-bold text-xs ${
                          ent.type === 'ACTOR'
                            ? 'bg-[#2563EB]/20 text-[#60A5FA]'
                            : ent.type === 'BUSINESS_RULE'
                            ? 'bg-[#059669]/20 text-[#10B981]'
                            : ent.type === 'CONSTRAINT'
                            ? 'bg-[#D97706]/20 text-[#F59E0B]'
                            : 'bg-[#8B5CF6]/20 text-[#A78BFA]'
                        }`}
                      >
                        {ent.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-zinc-100 border-r border-white/[0.07] break-words text-xs">
                      {ent.type === 'ACTOR' &&
                      /quotation|invoice|order|product|dashboard|report|catalog|billing|setting|menu|list|form|table/i.test(ent.identifier) &&
                      !/user|admin|operator|officer|manager|customer|partner|client|auditor|super/i.test(ent.identifier)
                        ? 'Authenticated Operator / User'
                        : ent.identifier}
                    </td>
                    <td className="py-2.5 px-3 text-[#EDEDED] leading-relaxed border-r border-[#22262E] break-words">
                      {ent.label}
                    </td>
                    <td className="py-2.5 px-3 text-[#94A3B8] text-xs font-mono italic break-words">
                      &ldquo;{ent.sourceText}&rdquo;
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-xs font-mono text-[#94A3B8]">
            {copy.step01.entitiesTip}
          </div>
        </div>
      </div>

      {/* 3-in-1 Interactive Journey Recorder Summary Panel (P1-01) */}
      {effectiveJourney && effectiveJourney.steps.length > 0 && (
        <div
          data-testid="recorded-journey-summary-panel"
          className="bg-[#111317] border border-[#22262E] rounded-[4px] p-3 space-y-2.5 shrink-0 font-sans"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#22262E]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[#EDEDED]">
                {copy.step01.journeyCardTitle}
              </span>
              <EvidenceChip provenance={effectiveJourney.provenance} />
              <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                {effectiveJourney.steps.length} {copy.step01.journeyStepsCountUnit} · {totalCorrelatedApis} {copy.step01.journeyApisCountUnit}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setJourneyPreviewTab('UAT')}
                className={`px-2 py-1 rounded-[3px] text-xs font-medium cursor-pointer border ${
                  journeyPreviewTab === 'UAT'
                    ? 'bg-[#2563EB] text-white border-[#3B82F6]'
                    : 'bg-[#16191F] text-[#94A3B8] border-[#22262E] hover:text-white'
                }`}
              >
                {copy.step01.journeyTabUat}
              </button>
              <button
                type="button"
                onClick={() => setJourneyPreviewTab('POM')}
                className={`px-2 py-1 rounded-[3px] text-xs font-medium cursor-pointer border ${
                  journeyPreviewTab === 'POM'
                    ? 'bg-[#2563EB] text-white border-[#3B82F6]'
                    : 'bg-[#16191F] text-[#94A3B8] border-[#22262E] hover:text-white'
                }`}
              >
                {copy.step01.journeyTabPom}
              </button>
              {effectiveJourney.generatedPom && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(effectiveJourney.generatedPom!.pageObjectCode);
                      setJourneyCopyState('POM');
                      setTimeout(() => setJourneyCopyState('IDLE'), 1500);
                    }}
                    className="px-2 py-1 rounded-[3px] text-xs bg-[#16191F] border border-[#22262E] text-[#EDEDED] hover:border-[#3B82F6] cursor-pointer"
                  >
                    {journeyCopyState === 'POM' ? copy.step01.journeyCopiedNotice : copy.step01.journeyCopyPomBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(effectiveJourney.generatedPom!.specCode);
                      setJourneyCopyState('SPEC');
                      setTimeout(() => setJourneyCopyState('IDLE'), 1500);
                    }}
                    className="px-2 py-1 rounded-[3px] text-xs bg-[#16191F] border border-[#22262E] text-[#10B981] hover:border-[#10B981] cursor-pointer"
                  >
                    {journeyCopyState === 'SPEC' ? copy.step01.journeyCopiedNotice : copy.step01.journeyCopySpecBtn}
                  </button>
                </>
              )}
            </div>
          </div>

          {journeyPreviewTab === 'UAT' ? (
            <div className="overflow-x-auto border border-[#22262E] rounded-[3px] max-h-[220px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#16191F] text-[#94A3B8] border-b border-[#22262E] sticky top-0">
                  <tr>
                    <th className="py-1.5 px-2.5">{copy.step01.colJourneyStep}</th>
                    <th className="py-1.5 px-2.5">{copy.step01.colJourneyAction}</th>
                    <th className="py-1.5 px-2.5">{copy.step01.colJourneyInput}</th>
                    <th className="py-1.5 px-2.5">{copy.step01.colJourneyExpected}</th>
                    <th className="py-1.5 px-2.5">{copy.step01.colJourneyActual}</th>
                    <th className="py-1.5 px-2.5">{copy.step01.colJourneyVerdict}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#22262E]">
                  {effectiveJourney.uatEvidenceRows.map((row) => (
                    <tr key={row.stepIndex} className="hover:bg-[#16191F]">
                      <td className="py-1.5 px-2.5 font-mono text-[#EDEDED] whitespace-nowrap">{row.step}</td>
                      <td className="py-1.5 px-2.5 text-[#EDEDED]">{row.action}</td>
                      <td className="py-1.5 px-2.5 font-mono text-[#94A3B8]">{row.inputMasked}</td>
                      <td className="py-1.5 px-2.5 text-[#94A3B8]">{row.expectedUiOrApi}</td>
                      <td className="py-1.5 px-2.5 text-[#34D399] font-mono">{row.actual}</td>
                      <td className="py-1.5 px-2.5 font-mono font-bold text-[#10B981]">{row.verdict}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <pre className="p-2.5 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] text-[11px] font-mono text-[#34D399] overflow-x-auto max-h-[220px]">
              {effectiveJourney.generatedPom?.specCode || ''}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

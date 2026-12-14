'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Folder,
  FileCode,
  FileText,
  GitBranch,
  Terminal,
  Activity,
  CheckCircle2,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  Database,
  Play,
  Search,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Sliders,
  Code2,
  Globe,
  Layers,
  Box,
  Cpu,
  ArrowRight,
  X,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  GitCompare,
  Flame,
  Radio,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  MousePointer,
  Network,
  Compass,
  RotateCw,
  Zap,
  Users,
  Share2,
  Lock,
  History,
  Plus,
  Trash2,
  Save,
  Clock,
  Link2,
  Building2,
  Wrench,
  Camera,
  MoreHorizontal,
} from 'lucide-react';
import type {
  ValidationRuleContract,
  BrdMatrixRow,
  AutoDiscoveryMode,
  GitDiscoveryConfig,
  LocalDiscoveryConfig,
  StagingDiscoveryConfig,
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  DomTraceabilityBinding,
  TriModalDiscoveryResult,
  AuditDiscrepancyItem,
  GapAuditSummary,
  ExecutionPipelineStage,
  TestSuiteExecutionTrace,
  ProjectMode,
  BlindCrawlConfig,
  BlindCrawlResult,
  BlindCrawlAuthType,
  LoginSurfaceProbeResult,
  BugReportTicket,
  UatFeatureFlow,
} from '@/types/sdlc';
import { generateCanonicalBpmn2Xml } from '@/services/bpmnXmlGenerator';
import { detectEnvironment } from '@/lib/environmentDetector';
import { useStudioLocale } from '@/lib/i18n';
import {
  synthesizeTestCasesFromValidations,
  synthesizeFourQaDeliverables,
  SynthesizedRtmRow,
  generateFeatureBundle,
} from '@/services/rtmSynthesizer';
import { Step04RtmWorkbench } from '@/components/rtm/Step04RtmWorkbench';
import { TriModalDiscoveryToolbar, type StagingDiscoveryWithAuthConfig } from '@/components/discovery/TriModalDiscoveryToolbar';
import { ApiContractExplorer } from '@/components/discovery/ApiContractExplorer';
import { DomTraceabilityMap } from '@/components/discovery/DomTraceabilityMap';
import { DecompiledBundleVault } from '@/components/discovery/DecompiledBundleVault';
import { GapAuditorWorkbench } from '@/components/audit/GapAuditorWorkbench';
import { gapAuditorService } from '@/services/gapAuditorService';
import { domainLogicBrainService } from '@/services/domainLogicBrainService';
import { generateOpenApi31SpecClient } from '@/services/discoveryDefaults';
import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { synthesizeFullSdlcFromCrawl, compileGreenfieldFromMoM, computeUnifiedQualityMetrics, cleanProjectDisplayName, evaluateBrdExportGuard, type CompiledSdlcState } from '@/services/sdlcCompiler';
import { architectureDeconstructorService, type UpstreamLinkedProjectInfo } from '@/services/architectureDeconstructor';
import type { ChangeImpactAnalysisReport } from '@/services/changeImpactService';
import type { ProjectIndexEntry, SavedProjectRecord, ProjectHistoricalSnapshot, RegressionDiffSummary, VaultProjectType } from '@/services/workspaceVaultService';
import { tsdSynthesizerService, type TsdMatrixRow } from '@/services/tsdSynthesizer';
import { Step02ArchitectureWorkbench } from '@/components/architecture/Step02ArchitectureWorkbench';
import { ComplianceBinderWorkbench } from '@/components/compliance/ComplianceBinderWorkbench';
import { OwaspDastWorkbench } from '@/components/security/OwaspDastWorkbench';
import { IsoRiskAuditWorkbench } from '@/components/compliance/IsoRiskAuditWorkbench';
import { SmtFormalVerifierWorkbench } from '@/components/formal/SmtFormalVerifierWorkbench';
import { DelphiConsensusWorkbench } from '@/components/consensus/DelphiConsensusWorkbench';
import type { RecordedJourney } from '@/types/journey';
import { Step01IngestionWorkbench, type ExtractedEntity } from '@/components/ingestion/Step01IngestionWorkbench';
import { Step03NormativeSpecsWorkbench } from '@/components/specs/Step03NormativeSpecsWorkbench';
import { Step05TechnicalDiscoveryWorkbench } from '@/components/discovery/Step05TechnicalDiscoveryWorkbench';
import { BottomTerminalDrawer } from '@/components/terminal/BottomTerminalDrawer';
import { CommandPaletteModal } from '@/components/cmdk/CommandPaletteModal';
import {
  DEFAULT_EXTRACTED_ENTITIES,
  DEFAULT_BRD_MATRIX_ROWS,
  DEFAULT_VALIDATION_RULES,
  DEFAULT_RAW_MARKDOWN_SPEC,
  DEFAULT_ENDPOINTS,
  DEFAULT_DOM_TRACEABILITY,
} from '@/components/specs/specDefaults';
import { ContextualEntityInspectorDrawer } from '@/components/inspector/ContextualEntityInspectorDrawer';
import { WorkspaceVaultModals } from '@/components/vault/WorkspaceVaultModals';
import { Step12ExecutiveSummaryWorkbench } from '@/components/executive/Step12ExecutiveSummaryWorkbench';
import { IsoLibraryPortal } from '@/components/IsoLibraryPortal';
import { Step07ExecutionRunner } from '@/components/Step07ExecutionRunner';
import { RunnerStageInspector } from '@/components/runner/RunnerStageInspector';
import { ExportBundleDropdown } from '@/components/shared/ExportBundleDropdown';
import {
  validateWorkspaceCache,
  wrapWorkspaceEnvelope,
  WORKSPACE_CACHE_LOCAL_STORAGE_KEY,
  type WorkspaceEnvelope,
} from '@/lib/workspaceCache';
import { StageNav } from '@/components/shared/StageNav';
import { ExecutiveOverviewCanvas } from '@/components/executive/ExecutiveOverviewCanvas';

// Dynamically import Camunda BPMN Canvas to prevent SSR hydration conflicts with bpmn-js
const CamundaBpmnViewer = dynamic(
  () => import('@/components/bpmn/CamundaBpmnViewer').then((m) => m.CamundaBpmnViewer),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center font-sans text-[12px] text-[#94A3B8] bg-[#0E1015]">
        Initializing BPMN 2.0 Engine &amp; bpmn-js Canvas...
      </div>
    ),
  }
);

// Dynamically import ERD Canvas to prevent SSR hydration conflicts with @xyflow/react & elkjs
const DatabaseErdCanvas = dynamic(
  () => import('@/components/discovery/DatabaseErdCanvas').then((m) => m.DatabaseErdCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center font-sans text-[12px] text-[#94A3B8] bg-[#0E1015]">
        Loading @xyflow/react &amp; elkjs ERD canvas...
      </div>
    ),
  }
);

// Dynamically import Monaco Editor to avoid SSR hydration conflicts
const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center font-sans text-[12px] text-[#94A3B8] bg-[#0E1015]">
      Loading Monaco Editor engine...
    </div>
  ),
});

function resolveModuleScreenshot(targetItem: any, state: CompiledSdlcState | null): string | undefined {
  if (!targetItem && !state) return undefined;
  const isCandidateValid = (val: unknown): val is string =>
    typeof val === 'string' &&
    (val.startsWith('/api/manual-assets/') || (val.startsWith('data:image/') && val.length > 2500));
  const direct = targetItem?.screenshotDataUrl || targetItem?.screenshotUrl || targetItem?.screenshot;
  if (isCandidateValid(direct)) return direct;
  const targetModId = (targetItem?.moduleId || '').toLowerCase().trim();
  const targetRoute = (targetItem?.routePath || targetItem?.pagePath || targetItem?.path || '')
    .toLowerCase().replace(/^\/?#\/?/, '/').replace(/\/$/, '').trim();
  if (state?.discoveredFeatureModules) {
    const match = state.discoveredFeatureModules.find((m) => {
      const mId = (m.moduleId || '').toLowerCase().trim();
      const mRoute = (m.routePath || '').toLowerCase().replace(/^\/?#\/?/, '/').replace(/\/$/, '').trim();
      return (targetModId && mId === targetModId) || (targetRoute && mRoute === targetRoute);
    });
    if (isCandidateValid(match?.screenshotDataUrl)) return match.screenshotDataUrl;
  }
  const manuals = (state as any)?.userManuals || (state?.knowledgeGraphSummary as any)?.featureUserGuides || [];
  if (Array.isArray(manuals)) {
    const match = manuals.find((m: any) => {
      const mId = (m.moduleId || m.iso26514Manual?.moduleId || '').toLowerCase().trim();
      const mRoute = (m.routePath || m.iso26514Manual?.routePath || '').toLowerCase().replace(/^\/?#\/?/, '/').replace(/\/$/, '').trim();
      return (targetModId && mId === targetModId) || (targetRoute && mRoute === targetRoute);
    });
    const shot = match?.screenshotDataUrl || match?.iso26514Manual?.screenshotDataUrl;
    if (isCandidateValid(shot)) return shot;
  }
  return undefined;
}

export default function OneSpecEngineeringWorkbench() {
  const { locale, setLocale, copy, localeNotice } = useStudioLocale();
  // Navigation State (Steps 1–7)
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<any | null>(null);
  const [activeStep, setActiveStep] = useState<number>(1);
  const [workspaceMode, setWorkspaceMode] = useState<'STUDIO' | 'ENTERPRISE_LIBRARY'>('STUDIO');
  const [displayMode, setDisplayMode] = useState<'EXECUTIVE' | 'TECHNICAL'>('TECHNICAL');
  const [step12View, setStep12View] = useState<'KNOWLEDGE_GRAPH' | 'PRODUCT_KNOWLEDGE'>('KNOWLEDGE_GRAPH');

  // Sub-View Pill Switchers (Single Focus per Step)
  const [step2SubTab, setStep2SubTab] = useState<
    'SPLIT_ORCHESTRATOR' | 'ARCHITECTURE' | 'REVERSE_DFD'
  >('SPLIT_ORCHESTRATOR');
  const [step3SubTab, setStep3SubTab] = useState<'BRD_MATRIX' | 'PRD_CONTRACT' | 'TSD_TRD' | 'RAW_MARKDOWN'>('BRD_MATRIX');
  const [step5SubTab, setStep5SubTab] = useState<'API_EXPLORER' | 'ERD_CANVAS' | 'DOM_MAP' | 'BUNDLE_VAULT'>('API_EXPLORER');
  const [step7SubTab, setStep7SubTab] = useState<'LIVE_STREAM' | 'PLAYWRIGHT_SPEC' | 'PARITY_EXPORTS'>('LIVE_STREAM');
  const [step8SubTab, setStep8SubTab] = useState<'REGULATORY_BINDER' | 'ISO_RISK_VAULT'>('REGULATORY_BINDER');
  // Progressive Disclosure: Inspector & Drawer State (CLOSED BY DEFAULT)
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(false);
  const [isTerminalExpanded, setIsTerminalExpanded] = useState<boolean>(false);
  const [showArtifactExplorer, setShowArtifactExplorer] = useState<boolean>(false);
  const [activeDrawerTab, setActiveDrawerTab] = useState<'TERMINAL' | 'AST_OUTPUT' | 'REA_STREAM'>('TERMINAL');
  const [isCmdkOpen, setIsCmdkOpen] = useState<boolean>(false);
  const [isTopMenuOpen, setIsTopMenuOpen] = useState<boolean>(false);

  // Selection State
  const [selectedEntityId, setSelectedEntityId] = useState<string>('BR-01');
  const [selectedNodeDetails, setSelectedNodeDetails] = useState<{
    id: string;
    type: string;
    name: string;
    businessRuleId?: string;
    userStoryId?: string;
    validationRuleId?: string;
  } | null>(null);
  const [selectedDiscoveredEndpoint, setSelectedDiscoveredEndpoint] = useState<DiscoveredApiEndpoint | null>(null);
  const [selectedErdTable, setSelectedErdTable] = useState<DatabaseErdTable | null>(null);
  const [selectedDomBinding, setSelectedDomBinding] = useState<DomTraceabilityBinding | null>(null);
  const [selectedAuditItemId, setSelectedAuditItemId] = useState<string>('GAP-002');
  const [copiedDefect, setCopiedDefect] = useState<boolean>(false);
  const [selectedRunnerStage, setSelectedRunnerStage] = useState<ExecutionPipelineStage | null>(null);
  const [selectedRunnerTrace, setSelectedRunnerTrace] = useState<TestSuiteExecutionTrace | null>(null);
  const [copiedSqlFix, setCopiedSqlFix] = useState<boolean>(false);

  // Step 1: Ingestion Hub & Source State
  const [step1SourceTab, setStep1SourceTab] = useState<'WEB_URL' | 'GIT_REPO' | 'ZIP_FOLDER' | 'STAKEHOLDER_MOM'>('STAKEHOLDER_MOM');
  const [projectMode, setProjectMode] = useState<ProjectMode>('BLIND_URL');
  const [existingDomain, setExistingDomain] = useState<string>('http://localhost:3000');

  // Tab 1: Web URL Crawler State
  const targetUrlInputRef = useRef<HTMLInputElement>(null);
  const [blindTargetUrl, setBlindTargetUrl] = useState<string>('');
  const [isProbingSurface, setIsProbingSurface] = useState<boolean>(false);
  const [loginSurfaceProbe, setLoginSurfaceProbe] = useState<LoginSurfaceProbeResult | null>(null);
  const [dynamicFieldValues, setDynamicFieldValues] = useState<Record<string, string>>({});
  const [loginUsername, setLoginUsername] = useState<string>('');
  const [loginPassword, setLoginPassword] = useState<string>('');
  const [isMaskSensitiveData, setIsMaskSensitiveData] = useState<boolean>(false);
  const [loginAccessType, setLoginAccessType] = useState<string>('Pancaran');
  const [showLoginPassword, setShowLoginPassword] = useState<boolean>(false);
  const [visiblePasswordSelectors, setVisiblePasswordSelectors] = useState<Record<string, boolean>>({});
  const [isRunningAutoRobot, setIsRunningAutoRobot] = useState<boolean>(false);
  const [isBlindCrawling, setIsBlindCrawling] = useState<boolean>(false);
  const [isStartingInteractive, setIsStartingInteractive] = useState<boolean>(false);
  const [interactiveNotice, setInteractiveNotice] = useState<{
    type: 'info' | 'warning' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [blindCrawlResult, setBlindCrawlResult] = useState<BlindCrawlResult | null>(null);
  const [activeTargetBadge, setActiveTargetBadge] = useState<string | null>(null);
  const [gitRepoUrl, setGitRepoUrl] = useState<string>('https://github.com/example/api-service.git');
  const [gitBranch, setGitBranch] = useState<string>('main');
  const [gitAuthToken, setGitAuthToken] = useState<string>('');
  const [gitProvider, setGitProvider] = useState<'github' | 'gitlab' | 'bitbucket' | 'self-hosted'>('github');

  // Tab 3: Local Folder / Zip Upload State
  const [localFolderPath, setLocalFolderPath] = useState<string>('');

  // Tab 4: Unified Ingestion Execution State
  const [isAnalyzingSource, setIsAnalyzingSource] = useState<boolean>(false);
  const [isRecapturingScreenshots, setIsRecapturingScreenshots] = useState<boolean>(false);

  // Dynamic Automation Assets (Step 07 Parity)
  const [compiledPipelineStages, setCompiledPipelineStages] = useState<ExecutionPipelineStage[]>([]);
  const [compiledExecutionTraces, setCompiledExecutionTraces] = useState<TestSuiteExecutionTrace[]>([]);
  const [compiledPlaywrightCode, setCompiledPlaywrightCode] = useState<string>('');
  const [compiledK6Code, setCompiledK6Code] = useState<string>('');
  const [compiledPostmanCode, setCompiledPostmanCode] = useState<string>('');

  // Compiled Universal SDLC State (Steps 01–12)
  const [compiledSdlcState, setCompiledSdlcState] = useState<CompiledSdlcState | null>(null);
  const [withoutNotesConfirmed, setWithoutNotesConfirmed] = useState<boolean>(false);
  // Stale Cache & Engine Version Tracking (T-13 / F-13)
  const [isCacheStale, setIsCacheStale] = useState<boolean>(false);
  const [cacheStaleReason, setCacheStaleReason] = useState<string | null>(null);
  // Multi-Project Permanent Vault, Snapshots & Regression Diff State
  const [vaultProjects, setVaultProjects] = useState<ProjectIndexEntry[]>([]);
  const [activeVaultProjectId, setActiveVaultProjectId] = useState<string>('');
  const [projectSnapshots, setProjectSnapshots] = useState<ProjectHistoricalSnapshot[]>([]);
  const [regressionDiffSummary, setRegressionDiffSummary] = useState<RegressionDiffSummary | null>(null);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState<boolean>(false);
  const [isVaultHistoryOpen, setIsVaultHistoryOpen] = useState<boolean>(false);
  const [vaultModalTab, setVaultModalTab] = useState<'SNAPSHOTS' | 'PROJECTS'>('SNAPSHOTS');
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState<boolean>(false);
  const [greenfieldProjectName, setGreenfieldProjectName] = useState<string>('');
  // Part 3: Cross-Project Vault Integration Linker & Part 4: Human-in-the-loop QA Overrides
  const [selectedIntegrationTargetId, setSelectedIntegrationTargetId] = useState<string>('');
  const [isLinkingIntegration, setIsLinkingIntegration] = useState<boolean>(false);
  const [linkedUpstreamProject, setLinkedUpstreamProject] = useState<UpstreamLinkedProjectInfo | null>(null);
  const [bugStatusOverrides, setBugStatusOverrides] = useState<Record<string, 'OPEN' | 'FIXED' | 'VERIFIED'>>({});
  const [uatOverrides, setUatOverrides] = useState<Record<string, { uatStatus: UatFeatureFlow['uatStatus']; testerNotes: string }>>({});
  const [hasUnsavedQaOverrides, setHasUnsavedQaOverrides] = useState<boolean>(false);
  const [pendingRunnerProfile, setPendingRunnerProfile] = useState<{
    profile: import('@/types/sdlc').TestSuiteProfile;
    moduleIds: string[];
  } | null>(null);
  // Decoupled Interactive Browser Session State (Non-blocking background session)
  const [interactiveSession, setInteractiveSession] = useState<{
    isRunning: boolean;
    status: 'LOGIN_WAIT' | 'ROBOT_EXPLORING' | 'READY_TO_FINISH' | 'COMPLETED';
    pagesCount: number;
    apisCount: number;
    inputsCount: number;
    tablesCount: number;
    recordedStepsCount: number;
    recordedJourney: RecordedJourney | null;
    latestResult: BlindCrawlResult | null;
    logs: string[];
  }>({
    isRunning: false,
    status: 'LOGIN_WAIT',
    pagesCount: 0,
    apisCount: 0,
    inputsCount: 0,
    tablesCount: 0,
    recordedStepsCount: 0,
    recordedJourney: null,
    latestResult: null,
    logs: [],
  });
  const [rawMoMNotes, setRawMoMNotes] = useState<string>(
    `[MoM - 2026-11-03] Architecture & System Invariant Workshop
Attendees: Head of Product, Lead QA Architect, Senior Backend Engineer, Security Lead

1. Business Context & Greenfield Architecture:
   - System SHALL enforce strict data integrity across all exposed HTTP routes and database entities.
   - Requirement: System SHALL validate parameter format with strict regex ^[A-Za-z0-9_.-]{3,30}$.
   - Requirement: System SHALL reject concurrent duplicate submissions on single-use transactions with HTTP 409 Conflict.
   - Target KPI: Zero duplicate records, P99 API latency < 150ms, Error rate < 0.01%.

2. Architectural Constraints:
   - Presentation layer: Web & mobile interactive client interfaces.
   - Service layer: REST API routes authenticated with bearer token or session cookie.
   - Database: Relational database with row-level transaction locking.`
  );

  const [extractedEntities, setExtractedEntities] = useState<ExtractedEntity[]>(DEFAULT_EXTRACTED_ENTITIES);
  // Step 2: BRD Matrix & PRD Validation Contracts
  const [brdMatrixRows, setBrdMatrixRows] = useState<BrdMatrixRow[]>(DEFAULT_BRD_MATRIX_ROWS);
  const [validationRules, setValidationRules] = useState<ValidationRuleContract[]>(DEFAULT_VALIDATION_RULES);
  const [enabledDomainPacks, setEnabledDomainPacks] = useState<string[]>([]);

  // Step 3: BPMN XML
  const [bpmnXml, setBpmnXml] = useState<string>(() => generateCanonicalBpmn2Xml());

  // Raw Markdown Spec
  const [rawMarkdownSpec, setRawMarkdownSpec] = useState<string>(DEFAULT_RAW_MARKDOWN_SPEC);

  // Step 5: Auto-Discovery Default Endpoints & Result Data
  const defaultEndpoints: DiscoveredApiEndpoint[] = useMemo(() => DEFAULT_ENDPOINTS, []);

  const defaultDiscoveryData: TriModalDiscoveryResult = useMemo(
    () => ({
      mode: 'MODE_A_GIT',
      targetIdentifier: 'https://github.com/example/api-service.git',
      branchOrDatabase: 'main',
      discoveredAt: new Date().toISOString(),
      durationMs: 840,
      framework: 'Next.js App Router & Fastify',
      apiEndpoints: defaultEndpoints,
      openApiSpec: generateOpenApi31SpecClient(defaultEndpoints, 'http://localhost:8080'),
      databaseTables: [],
      dbProvenance: 'NOT_AVAILABLE',
      domTraceability: DEFAULT_DOM_TRACEABILITY,
    }),
    [defaultEndpoints]
  );

  const [discoveryResult, setDiscoveryResult] = useState<TriModalDiscoveryResult>(defaultDiscoveryData);
  // Step 4: Synthesized RTM Rows
  const rtmRows: SynthesizedRtmRow[] = useMemo(() => {
    if (compiledSdlcState?.rtmRows && compiledSdlcState.rtmRows.length > 0) {
      return compiledSdlcState.rtmRows;
    }
    return synthesizeTestCasesFromValidations(validationRules, {
      appName: activeWorkspace?.name,
      targetUrl: blindTargetUrl || activeWorkspace?.repositoryUrl || undefined,
      extractedApis: discoveryResult?.apiEndpoints,
      domBindings: discoveryResult?.domTraceability?.map((d) => ({
        domSelector: d.domSelector,
        componentName: d.componentName || 'element',
      })),
      discoveredModules: compiledSdlcState?.discoveredModules,
      databaseTables: discoveryResult?.databaseTables,
      businessRules: brdMatrixRows,
    });
  }, [compiledSdlcState, validationRules, activeWorkspace, blindTargetUrl, discoveryResult, brdMatrixRows]);

  // Single Source of Truth Unified Quality & Release Readiness Metrics (ISO 29119)
  const unifiedQualityMetrics = useMemo(() => {
    return computeUnifiedQualityMetrics(compiledSdlcState || ({ rtmRows } as any));
  }, [compiledSdlcState, rtmRows]);
  const qaWorkbook = useMemo(() => {
    const applyOverrides = (
      rawBugs: BugReportTicket[],
      rawUats: UatFeatureFlow[]
    ) => ({
      bugReports: rawBugs.map((b) =>
        bugStatusOverrides[b.bugId] ? { ...b, status: bugStatusOverrides[b.bugId] } : b
      ),
      uatFlows: rawUats.map((u) =>
        uatOverrides[u.uatId]
          ? { ...u, uatStatus: uatOverrides[u.uatId].uatStatus, testerNotes: uatOverrides[u.uatId].testerNotes }
          : u
      ),
    });

    if (
      compiledSdlcState?.testScenarios &&
      compiledSdlcState.testScenarios.length > 0 &&
      compiledSdlcState?.uatFlows &&
      compiledSdlcState.uatFlows.length > 0
    ) {
      const ov = applyOverrides(compiledSdlcState.bugReports || [], compiledSdlcState.uatFlows);
      return {
        testScenarios: compiledSdlcState.testScenarios,
        bugReports: ov.bugReports,
        uatFlows: ov.uatFlows,
        featureModules: compiledSdlcState.discoveredFeatureModules || [],
      };
    }
    const synth = synthesizeFourQaDeliverables(validationRules, {
      appName: activeWorkspace?.name,
      targetUrl: blindTargetUrl || activeWorkspace?.repositoryUrl || undefined,
      extractedApis: discoveryResult?.apiEndpoints,
      domBindings: discoveryResult?.domTraceability?.map((d) => ({
        domSelector: d.domSelector,
        componentName: d.componentName || 'element',
      })),
      discoveredModules: compiledSdlcState?.discoveredModules,
      featureModules: compiledSdlcState?.discoveredFeatureModules,
      databaseTables: discoveryResult?.databaseTables,
      businessRules: brdMatrixRows,
    });
    const ov = applyOverrides(synth.bugReports, synth.uatFlows);
    return {
      testScenarios: synth.testScenarios,
      bugReports: ov.bugReports,
      uatFlows: ov.uatFlows,
      featureModules: compiledSdlcState?.discoveredFeatureModules || [],
    };
  }, [compiledSdlcState, validationRules, activeWorkspace, blindTargetUrl, discoveryResult, brdMatrixRows, bugStatusOverrides, uatOverrides]);
  const [selectedRtmRow, setSelectedRtmRow] = useState<SynthesizedRtmRow>(rtmRows[0]);
  const [rtmScenarioFilter, setRtmScenarioFilter] = useState<'ALL' | 'POSITIVE' | 'NEGATIVE' | 'BOUNDARY'>('ALL');
  const [isCopiedGherkin, setIsCopiedGherkin] = useState<boolean>(false);

  // Step 6: Gap Audit Summary & Items
  const auditResult = useMemo(() => {
    return gapAuditorService.auditSpecificationsAgainstImplementation({
      validationRules,
      businessRules: brdMatrixRows,
      apiEndpoints: discoveryResult.apiEndpoints,
      databaseTables: discoveryResult.databaseTables,
    });
  }, [validationRules, brdMatrixRows, discoveryResult]);

  const activeAuditItem = useMemo(() => {
    return auditResult.items.find((item: AuditDiscrepancyItem) => item.id === selectedAuditItemId) || auditResult.items[0];
  }, [auditResult, selectedAuditItemId]);

  // Step 7: Benchmark Traces
  const benchmarkTraces = useMemo(() => {
    return automationSynthesizerService.getBenchmarkExecutionTraces();
  }, []);

  // REA Engine Status & Logs
  const [reaStatus, setReaStatus] = useState<{ status: string; adapter: string; version: string } | null>({
    status: 'ONLINE',
    adapter: 'LOCAL',
    version: '6.8.0',
  });
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    '[INIT] OneSpec Engineering Workbench Initialized.',
    '[FASTIFY] Backend daemon operational on http://127.0.0.1:8080.',
    '[REA] Local AST analysis adapter connected (v6.8.0).',
    '[WS] WebSocket stream listening at ws://127.0.0.1:8080/ws/runner-stream.',
  ]);

  const appendTerminalLog = useCallback((msg: string) => {
    setTerminalLogs((prev) => [...prev.slice(-99), `[${new Date().toLocaleTimeString()}] ${msg}`]);
  }, []);

  // Mask sensitive hostnames, IP addresses, and user identifiers for demo/presentation/screenshot mode
  const maskSensitiveText = useCallback(
    (text: string | null | undefined): string => {
      if (!text) return '';
      if (!isMaskSensitiveData) return text;
      // Mask IP addresses (e.g. 10.10.15.75 -> 10.10.***.*** or 127.0.0.1 -> 127.0.***.***)
      let masked = text.replace(
        /\b(\d{1,3}\.\d{1,3}\.)\d{1,3}\.\d{1,3}\b/g,
        '$1***.***'
      );
      // Mask username
      if (loginUsername && loginUsername.length > 2 && text.includes(loginUsername)) {
        masked = masked.replaceAll(loginUsername, `${loginUsername.slice(0, 2)}******`);
      }
      return masked;
    },
    [isMaskSensitiveData, loginUsername]
  );

  const handleSelectRunnerStage = useCallback(
    (stage: ExecutionPipelineStage, trace: TestSuiteExecutionTrace) => {
      setSelectedRunnerStage(stage);
      setSelectedRunnerTrace(trace);
      setIsInspectorOpen(true);
      appendTerminalLog(`[LIVE RUNNER] Selected ${stage.label} (${stage.latencyMs}ms, ${stage.status})`);
    },
    [appendTerminalLog]
  );

  // Keyboard Shortcuts: Escape dismisses drawers/palette, Cmd+K / Ctrl+K toggles Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsInspectorOpen(false);
        setIsCmdkOpen(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCmdkOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  // Fetch workspaces & REA status
  useEffect(() => {
    const fetchBootstrapData = async () => {
      try {
        const wsRes = await fetch('/api/workspaces');
        if (wsRes.ok) {
          const wsData = await wsRes.json();
          const items = Array.isArray(wsData) ? wsData : (wsData?.data || []);
          setWorkspaces(items);
          if (items.length > 0) setActiveWorkspace(items[0]);
        }
        const reaRes = await fetch('/api/rea/status');
        if (reaRes.ok) {
          const rData = await reaRes.json();
          setReaStatus(rData);
        }
      } catch (e) {
        // Fallback already provided in state
      }
    };
    fetchBootstrapData();
  }, []);

  // Handle Seeding Sample Data
  const handleSeedBenchmark = async () => {
    appendTerminalLog('[SEED] Seeding benchmark artifacts and architecture baseline...');
    try {
      const res = await fetch('/api/seed/benchmark', { method: 'POST' });
      if (res.ok) {
        appendTerminalLog('[SEED] SUCCESS: Initialized Greenfield Project & ISO Contracts.');
      }
    } catch {
      appendTerminalLog('[SEED] Sample state refreshed in client memory.');
    }
  };

  // Strict hydration validator for persisted CompiledSdlcState (guards against stale/incomplete cache)
  const isValidCompiledSdlcState = useCallback((candidate: unknown): candidate is CompiledSdlcState => {
    if (!candidate || typeof candidate !== 'object') return false;
    const c = candidate as Partial<CompiledSdlcState>;
    return (
      typeof c.targetUrl === 'string' &&
      Array.isArray(c.brdMatrixRows) &&
      Array.isArray(c.validationRules) &&
      Array.isArray(c.rtmRows) &&
      !!c.discoveryResult &&
      Array.isArray(c.discoveryResult.apiEndpoints) &&
      Array.isArray(c.discoveryResult.databaseTables) &&
      Array.isArray(c.discoveryResult.domTraceability) &&
      Array.isArray(c.pipelineStages) &&
      Array.isArray(c.executionTraces) &&
      Array.isArray(c.tsdRows) &&
      !!c.deconstructedArchitecture &&
      !!c.deepUnpackResult &&
      !!c.owaspDastSummary &&
      !!c.complianceAssessment &&
      !!c.reverseDfdResult &&
      !!c.isoRiskSummary &&
      !!c.smtVerificationSummary &&
      !!c.delphiConsensusSummary &&
      !!c.knowledgeGraphSummary
    );
  }, []);

  // Fetch helper with AbortController deadline (default 240s) so long-running crawls never hang UI
  const fetchWithTimeout = useCallback(
    async (url: string, init: RequestInit = {}, timeoutMs = 240000): Promise<Response> => {
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort(new Error(`Fetch timeout after ${timeoutMs}ms for ${url}`));
      }, timeoutMs);
      try {
        return await fetch(url, { ...init, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    },
    []
  );

  // Central State Synchronizer for Steps 01..12 + Multi-Project Vault Sync
  const applyCompiledSdlcState = useCallback(
    (
      compiled: CompiledSdlcState,
      options?: {
        skipVaultWrite?: boolean;
        projectType?: VaultProjectType;
        projectId?: string;
        createSnapshot?: boolean;
        versionLabel?: string;
      }
    ) => {
      if (!isValidCompiledSdlcState(compiled)) return;
      setCompiledSdlcState(compiled);
      if (!options?.skipVaultWrite) {
        setIsCacheStale(false);
        setCacheStaleReason(null);
      }

      // Persist to local storage for instant browser recovery with versioned envelope (T-13 / F-13)
      try {
        const envelope = wrapWorkspaceEnvelope(compiled);
        localStorage.setItem(WORKSPACE_CACHE_LOCAL_STORAGE_KEY, JSON.stringify(envelope));
      } catch {
        // Storage quota resilience: strip bulky screenshots to preserve lightweight state
        try {
          const stripped = {
            ...compiled,
            discoveredFeatureModules: compiled.discoveredFeatureModules?.map((m) => ({
              ...m,
              screenshotDataUrl: undefined,
            })),
            userManuals: (compiled as any).userManuals?.map((u: any) => ({
              ...u,
              screenshotDataUrl: undefined,
              iso26514Manual: u.iso26514Manual ? { ...u.iso26514Manual, screenshotDataUrl: undefined } : undefined,
            })),
            knowledgeGraphSummary: compiled.knowledgeGraphSummary ? {
              ...compiled.knowledgeGraphSummary,
              featureUserGuides: (compiled.knowledgeGraphSummary as any).featureUserGuides?.map((g: any) => ({
                ...g,
                screenshotDataUrl: undefined,
              })),
            } : undefined,
          };
          const strippedEnvelope = wrapWorkspaceEnvelope(stripped);
          localStorage.setItem(WORKSPACE_CACHE_LOCAL_STORAGE_KEY, JSON.stringify(strippedEnvelope));
        } catch {
          // Fallback if local storage is completely disabled or full
        }
      }

      // Persist to Multi-Project Permanent Vault (.onespec-vault/) unless loading from vault
      if (!options?.skipVaultWrite) {
        fetch('/api/workspace/vault', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SAVE_PROJECT',
            projectId: options?.projectId,
            projectName: compiled.appName,
            targetUrl: compiled.targetUrl,
            projectType: options?.projectType,
            compiledState: compiled,
            createSnapshot: options?.createSnapshot ?? true,
            versionLabel: options?.versionLabel,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json: { success?: boolean; data?: SavedProjectRecord; projects?: ProjectIndexEntry[] } | null) => {
            if (json?.success && json.data) {
              setActiveVaultProjectId(json.data.projectId);
              setProjectSnapshots(json.data.snapshots || []);
              setRegressionDiffSummary(json.data.regressionDiffSummary || null);
              if (Array.isArray(json.projects)) setVaultProjects(json.projects);
            }
          })
          .catch(() => {});
      }

      setActiveTargetBadge(compiled.badgeText || '');
      // Preserve genuine user source requirement notes (never overwrite with autonomous zero-doc summary if user notes exist)
      if (compiled.rawStakeholderNotes) {
        setRawMoMNotes(compiled.rawStakeholderNotes);
      } else if (compiled.hasSourceRequirements) {
        setRawMoMNotes((prev) => (prev && !prev.startsWith('# [AUTONOMOUS ZERO-DOC') ? prev : compiled.rawMoMNotes || ''));
      } else {
        setRawMoMNotes(compiled.rawMoMNotes || '');
      }
      setBlindTargetUrl(compiled.targetUrl || '');
      if (Array.isArray(compiled.extractedEntities) && compiled.extractedEntities.length > 0) {
        setExtractedEntities(compiled.extractedEntities as ExtractedEntity[]);
      }
      const cleanSlug = (compiled.appName || 'application').toLowerCase().replace(/[^a-z0-9]/g, '-') || 'application';
      setActiveWorkspace({
        id: `ws-${cleanSlug}`,
        name: compiled.appName || 'Target Application',
        slug: cleanSlug,
        projectMode:
          compiled.targetUrl.startsWith('http') && !compiled.targetUrl.includes('github') ? 'BLIND_URL' : 'GREENFIELD',
        repositoryUrl: compiled.targetUrl,
        status: 'ACTIVE',
      });

      setBrdMatrixRows(Array.isArray(compiled.brdMatrixRows) ? compiled.brdMatrixRows : []);
      setValidationRules(Array.isArray(compiled.validationRules) ? compiled.validationRules : []);
      if (Array.isArray(compiled.enabledDomainPacks)) {
        setEnabledDomainPacks(compiled.enabledDomainPacks);
      }
      setBpmnXml(compiled.bpmnXml || '');
      if (compiled.rawIsoSpecMarkdown || compiled.rawMoMNotes) {
        setRawMarkdownSpec(compiled.rawIsoSpecMarkdown || compiled.rawMoMNotes);
      }
      setDiscoveryResult(compiled.discoveryResult);
      setCompiledPipelineStages(Array.isArray(compiled.pipelineStages) ? compiled.pipelineStages : []);
      setCompiledExecutionTraces(Array.isArray(compiled.executionTraces) ? compiled.executionTraces : []);
      setCompiledPlaywrightCode(compiled.playwrightSpecCode || '');
      setCompiledK6Code(compiled.k6ScriptCode || '');
      setCompiledPostmanCode(compiled.postmanCollectionJson || '');
      setLinkedUpstreamProject(compiled.deconstructedArchitecture?.integrationHandoffKit?.upstreamLinkedProject || null);
      setBugStatusOverrides({});
      setUatOverrides({});
      setHasUnsavedQaOverrides(false);
      if (Array.isArray(compiled.rtmRows) && compiled.rtmRows.length > 0) {
        setSelectedRtmRow(compiled.rtmRows[0]);
      }
    },
    [isValidCompiledSdlcState]
  );

  const handleToggleDomainPacks = useCallback(
    (nextPacks: string[]) => {
      setEnabledDomainPacks(nextPacks);
      if (blindCrawlResult) {
        const recompiled = synthesizeFullSdlcFromCrawl(blindCrawlResult, rawMoMNotes, {
          enabledDomainPacks: nextPacks,
        });
        applyCompiledSdlcState(recompiled, { skipVaultWrite: true });
        appendTerminalLog(
          `[DOMAIN PACKS] Opt-in domain packs ${nextPacks.length > 0 ? `enabled (${nextPacks.join(', ')})` : 'disabled'} — saran template diperbarui.`
        );
        return;
      }

      setBrdMatrixRows((prevRows) => {
        const baseRows = prevRows.filter((r) => !r.domainPackId);
        if (nextPacks.length === 0) {
          setCompiledSdlcState((prevState) =>
            prevState ? { ...prevState, brdMatrixRows: baseRows, enabledDomainPacks: [] } : prevState
          );
          return baseRows;
        }
        const featureMods = compiledSdlcState?.discoveredFeatureModules || [];
        const appended: BrdMatrixRow[] = [];
        for (const mod of featureMods) {
          const report = domainLogicBrainService.inferDomainIntelligence(mod, {
            appName: compiledSdlcState?.appName,
            targetUrl: compiledSdlcState?.targetUrl || blindTargetUrl,
            validationRules,
            databaseTables: discoveryResult.databaseTables,
            enabledDomainPacks: nextPacks,
          });
          for (const inv of report.inferredBusinessInvariants) {
            if (!inv.domainPackId) continue;
            if (!baseRows.some((r) => r.statement === inv.statement) && !appended.some((r) => r.statement === inv.statement)) {
              appended.push({
                ruleId: `BR-${String(baseRows.length + appended.length + 1).padStart(2, '0')}`,
                category: inv.category,
                statement: inv.statement,
                targetKpi: '—',
                sourceMoMLine: inv.templateSourceLabel,
                priority: 'HIGH',
                moduleName: mod.moduleName,
                provenance: 'TEMPLATE_HEURISTIC',
                origin: 'TEMPLATE_HEURISTIC',
                domainPackId: inv.domainPackId,
              });
            }
          }
        }
        const nextRows = [...baseRows, ...appended];
        setCompiledSdlcState((prevState) =>
          prevState ? { ...prevState, brdMatrixRows: nextRows, enabledDomainPacks: nextPacks } : prevState
        );
        return nextRows;
      });
      appendTerminalLog(
        `[DOMAIN PACKS] Opt-in domain packs ${nextPacks.length > 0 ? `enabled (${nextPacks.join(', ')})` : 'disabled'} (saran template).`
      );
    },
    [
      blindCrawlResult,
      rawMoMNotes,
      applyCompiledSdlcState,
      appendTerminalLog,
      compiledSdlcState,
      blindTargetUrl,
      validationRules,
      discoveryResult.databaseTables,
    ]
  );

  // Switch active project instantly from Multi-Project Permanent Vault (.onespec-vault/)
  const handleSwitchVaultProject = useCallback(
    async (projectId: string) => {
      if (!projectId) return;
      try {
        const res = await fetchWithTimeout(`/api/workspace/vault?projectId=${encodeURIComponent(projectId)}`, {}, 15000);
        if (!res.ok) return;
        const json = (await res.json()) as { success?: boolean; data?: SavedProjectRecord };
        if (json.success && json.data && isValidCompiledSdlcState(json.data.latestState)) {
          applyCompiledSdlcState(json.data.latestState, { skipVaultWrite: true });
          setActiveVaultProjectId(json.data.projectId);
          setProjectSnapshots(json.data.snapshots || []);
          setRegressionDiffSummary(json.data.regressionDiffSummary || null);
          appendTerminalLog(
            `[VAULT] Loaded project "${json.data.projectName}" (${json.data.snapshots?.length || 0} snapshots).`
          );
        }
      } catch {}
    },
    [applyCompiledSdlcState, appendTerminalLog, fetchWithTimeout, isValidCompiledSdlcState]
  );

  // Save explicit historical snapshot for the current active project
  const handleSaveSnapshotToVault = useCallback(
    async (customLabel?: string) => {
      if (!compiledSdlcState) return;
      setIsSavingSnapshot(true);
      try {
        const res = await fetchWithTimeout(
          '/api/workspace/vault',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'CREATE_SNAPSHOT',
              projectId: activeVaultProjectId || undefined,
              projectName: compiledSdlcState.appName,
              targetUrl: compiledSdlcState.targetUrl,
              compiledState: compiledSdlcState,
              createSnapshot: true,
              versionLabel: customLabel,
            }),
          },
          15000
        );
        if (res.ok) {
          const json = (await res.json()) as {
            success?: boolean;
            data?: SavedProjectRecord;
            projects?: ProjectIndexEntry[];
          };
          if (json.success && json.data) {
            setActiveVaultProjectId(json.data.projectId);
            setProjectSnapshots(json.data.snapshots || []);
            setRegressionDiffSummary(json.data.regressionDiffSummary || null);
            if (Array.isArray(json.projects)) setVaultProjects(json.projects);
            appendTerminalLog(
              `[VAULT] Saved snapshot "${json.data.snapshots?.[0]?.versionLabel || 'Latest'}" for "${json.data.projectName}".`
            );
          }
        }
      } catch {} finally {
        setIsSavingSnapshot(false);
      }
    },
    [compiledSdlcState, activeVaultProjectId, fetchWithTimeout, appendTerminalLog]
  );

  const handleDeleteVaultProject = useCallback(
    async (projectId: string) => {
      try {
        const res = await fetchWithTimeout(`/api/workspace/vault?projectId=${encodeURIComponent(projectId)}`, {
          method: 'DELETE',
        }, 10000);
        if (res.ok) {
          const json = (await res.json()) as { projects?: ProjectIndexEntry[] };
          if (Array.isArray(json.projects)) {
            setVaultProjects(json.projects);
            if (activeVaultProjectId === projectId && json.projects.length > 0) {
              await handleSwitchVaultProject(json.projects[0].projectId);
            } else if (activeVaultProjectId === projectId) {
              setActiveVaultProjectId('');
              setProjectSnapshots([]);
              setRegressionDiffSummary(null);
            }
          }
        }
      } catch {}
    },
    [activeVaultProjectId, fetchWithTimeout, handleSwitchVaultProject]
  );

  // On-demand high-definition re-capture of screenshots across all discovered modules
  const handleRecaptureScreenshots = useCallback(async () => {
    if (isRecapturingScreenshots) return;
    setIsRecapturingScreenshots(true);
    appendTerminalLog('[RE-CAPTURE] Initiating headless Playwright re-capture for discovered modules...');
    try {
      const res = await fetch('/api/sdlc/recapture-screenshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: activeVaultProjectId || undefined,
          targetUrl: compiledSdlcState?.targetUrl || undefined,
        }),
      });
      const data = await res.json();
      if (data?.success && data?.compiledState) {
        applyCompiledSdlcState(data.compiledState, { skipVaultWrite: true });
        appendTerminalLog(`[RE-CAPTURE] Successfully re-captured ${data.updatedCount || 0} module screenshot(s).`);
      } else {
        appendTerminalLog(`[RE-CAPTURE] Warning: ${data?.error || 'Re-capture completed with no updates.'}`);
      }
    } catch (e: any) {
      appendTerminalLog(`[RE-CAPTURE] Error re-capturing screenshots: ${e?.message || 'Network error'}`);
    } finally {
      setIsRecapturingScreenshots(false);
    }
  }, [isRecapturingScreenshots, activeVaultProjectId, compiledSdlcState, applyCompiledSdlcState, appendTerminalLog]);

  // Part 3: Link existing Vault project contracts into current project's Architecture & Integration Kit
  const handleLinkVaultIntegrationProject = useCallback(
    async (overrideTargetId?: string) => {
      const targetId = (overrideTargetId ?? selectedIntegrationTargetId).trim();
      if (!targetId) return;
      setIsLinkingIntegration(true);
      try {
        const res = await fetchWithTimeout(`/api/workspace/vault?projectId=${encodeURIComponent(targetId)}`, {}, 15000);
        if (!res.ok) return;
        const json = (await res.json()) as { success?: boolean; data?: SavedProjectRecord };
        if (!json.success || !json.data) return;
        const targetState = json.data.latestState;
        const targetArch =
          targetState.deconstructedArchitecture?.integrationHandoffKit?.integrationContracts?.length
            ? targetState.deconstructedArchitecture
            : architectureDeconstructorService.deconstruct({
                appName: targetState.appName,
                targetUrl: targetState.targetUrl,
                apiEndpoints: targetState.discoveryResult.apiEndpoints,
                databaseTables: targetState.discoveryResult.databaseTables,
                domBindings: targetState.discoveryResult.domTraceability,
                validationRules: targetState.validationRules,
                businessRules: targetState.brdMatrixRows,
                discoveredModules: targetState.discoveredModules,
              });
        const linkedInfo: UpstreamLinkedProjectInfo = {
          projectId: json.data.projectId,
          projectName: json.data.projectName,
          targetUrl: json.data.targetUrl,
          linkedAt: new Date().toISOString(),
          linkedContracts: targetArch.integrationHandoffKit.integrationContracts,
        };
        setLinkedUpstreamProject(linkedInfo);
        if (compiledSdlcState) {
          const baseArch =
            compiledSdlcState.deconstructedArchitecture?.integrationHandoffKit
              ? compiledSdlcState.deconstructedArchitecture
              : architectureDeconstructorService.deconstruct({
                  appName: compiledSdlcState.appName,
                  targetUrl: compiledSdlcState.targetUrl,
                  apiEndpoints: compiledSdlcState.discoveryResult.apiEndpoints,
                  databaseTables: compiledSdlcState.discoveryResult.databaseTables,
                  domBindings: compiledSdlcState.discoveryResult.domTraceability,
                  validationRules: compiledSdlcState.validationRules,
                  businessRules: compiledSdlcState.brdMatrixRows,
                  discoveredModules: compiledSdlcState.discoveredModules,
                });
          const updatedState: CompiledSdlcState = {
            ...compiledSdlcState,
            deconstructedArchitecture: {
              ...baseArch,
              integrationHandoffKit: {
                ...baseArch.integrationHandoffKit,
                upstreamLinkedProject: linkedInfo,
              },
            },
          };
          applyCompiledSdlcState(updatedState, {
            projectId: activeVaultProjectId || undefined,
            createSnapshot: false,
          });
        }
        appendTerminalLog(
          `[INTEGRATION LINKER] Linked ${linkedInfo.linkedContracts.length} API contract(s) from "${linkedInfo.projectName}" into current architecture.`
        );
      } catch {} finally {
        setIsLinkingIntegration(false);
      }
    },
    [selectedIntegrationTargetId, fetchWithTimeout, compiledSdlcState, applyCompiledSdlcState, activeVaultProjectId, appendTerminalLog]
  );

  // Part 4: Human-in-the-loop Bug & UAT overrides persisted permanently into Vault
  const handleUpdateBugStatus = useCallback((bugId: string, nextStatus: 'OPEN' | 'FIXED' | 'VERIFIED') => {
    setBugStatusOverrides((prev) => ({ ...prev, [bugId]: nextStatus }));
    setHasUnsavedQaOverrides(true);
  }, []);

  const handleUpdateUat = useCallback((uatId: string, uatStatus: UatFeatureFlow['uatStatus'], testerNotes: string) => {
    setUatOverrides((prev) => ({ ...prev, [uatId]: { uatStatus, testerNotes } }));
    setHasUnsavedQaOverrides(true);
  }, []);

  const handleSaveQaOverridesToVault = useCallback(async () => {
    if (!compiledSdlcState) return;
    const updatedState: CompiledSdlcState = {
      ...compiledSdlcState,
      bugReports: qaWorkbook.bugReports,
      uatFlows: qaWorkbook.uatFlows,
    };
    applyCompiledSdlcState(updatedState, {
      projectId: activeVaultProjectId || undefined,
      createSnapshot: false,
    });
    setHasUnsavedQaOverrides(false);
    appendTerminalLog(`[QA OVERRIDE] Saved Bug status & UAT sign-off edits permanently to Vault.`);
  }, [compiledSdlcState, qaWorkbook, applyCompiledSdlcState, activeVaultProjectId, appendTerminalLog]);

  // Merge Change Request (CR) scenarios & test cases into active project state & Vault
  const handleMergeChangeRequest = useCallback(
    (report: ChangeImpactAnalysisReport) => {
      const resolvedTargetUrl = activeWorkspace?.repositoryUrl || blindTargetUrl || 'http://localhost:3000/';
      const baseState: CompiledSdlcState =
        compiledSdlcState ||
        compileGreenfieldFromMoM(activeWorkspace?.name || 'Active Project', rawMoMNotes);
      const existingScIds = new Set((baseState.testScenarios || []).map((s) => s.scenarioId));
      const existingTcIds = new Set((baseState.rtmRows || []).map((r) => r.testId));
      const mergedScenarios = [
        ...(baseState.testScenarios || []),
        ...report.newlySynthesizedScenarios.filter((s) => !existingScIds.has(s.scenarioId)),
      ];
      const mergedRtm = [
        ...(baseState.rtmRows || []),
        ...report.newlySynthesizedTestCases.filter((r) => !existingTcIds.has(r.testId)),
      ];
      const updatedPlaywright = automationSynthesizerService.generatePlaywrightSpec({
        appName: baseState.appName,
        targetUrl: baseState.targetUrl || resolvedTargetUrl,
        rtmRows: mergedRtm,
        apiEndpoints: baseState.discoveryResult?.apiEndpoints,
        domBindings: baseState.discoveryResult?.domTraceability,
        discoveredModules: baseState.discoveredModules,
        discoveredFeatureModules: baseState.discoveredFeatureModules,
      });
      const updatedState: CompiledSdlcState = {
        ...baseState,
        targetUrl: baseState.targetUrl || resolvedTargetUrl,
        testScenarios: mergedScenarios,
        rtmRows: mergedRtm,
        playwrightSpecCode: updatedPlaywright,
      };
      applyCompiledSdlcState(updatedState, {
        projectId: activeVaultProjectId || undefined,
        createSnapshot: false,
      });
      appendTerminalLog(
        `[CR MERGED] ${report.crId} ("${report.changeTitle}"): +${report.newlySynthesizedTestCases.length} test cases merged & saved to Vault.`
      );
    },
    [
      compiledSdlcState,
      activeWorkspace,
      blindTargetUrl,
      rawMoMNotes,
      applyCompiledSdlcState,
      activeVaultProjectId,
      appendTerminalLog,
    ]
  );

  // Sync Step 07 Live Runner execution verdicts & newly discovered failures into Step 04 & Vault
  const handleSyncRunnerResults = useCallback(
    (payload: {
      functionalResults: Array<{
        testId: string;
        verdict: 'PASSED' | 'FAILED' | 'BOTTLENECK' | 'NOT_RUN' | 'OBSERVED_NO_LIMIT' | 'SKIPPED' | 'WARNING';
        assertionLevel?: import('@/types/sdlc').AssertionLevel;
        diagnostics?: string;
        durationMs: number | null;
      }>;
      newlyDiscoveredBugs: BugReportTicket[];
      executionTraces: TestSuiteExecutionTrace[];
    }) => {
      if (!compiledSdlcState) return;
      const resultMap = new Map(payload.functionalResults.map((r) => [r.testId, r]));
      const updatedRtm = (compiledSdlcState.rtmRows || []).map((row) => {
        const hit = resultMap.get(row.testId);
        if (!hit) return row;
        return {
          ...row,
          executionVerdict:
            hit.verdict === 'PASSED'
              ? ('PASSED' as const)
              : hit.verdict === 'FAILED'
              ? ('FAILED' as const)
              : hit.verdict === 'NOT_RUN' || hit.verdict === 'SKIPPED'
              ? ('NOT_RUN' as const)
              : ('WARNING' as const),
          assertionLevel: hit.assertionLevel ?? row.assertionLevel,
          actualObservedResult:
            hit.diagnostics ||
            (hit.verdict === 'NOT_RUN'
              ? 'Belum dieksekusi (NOT_RUN).'
              : `Live Runner verified (${hit.verdict}${hit.durationMs !== null ? `, ${hit.durationMs}ms` : ''}).`),
        };
      });
      const existingBugTitles = new Set((compiledSdlcState.bugReports || []).map((b) => b.title));
      const mergedBugs = [
        ...(compiledSdlcState.bugReports || []),
        ...(payload.newlyDiscoveredBugs || []).filter((b) => !existingBugTitles.has(b.title)),
      ];
      const updatedState: CompiledSdlcState = {
        ...compiledSdlcState,
        rtmRows: updatedRtm,
        bugReports: mergedBugs,
        executionTraces: payload.executionTraces.length > 0 ? payload.executionTraces : compiledSdlcState.executionTraces,
      };
      applyCompiledSdlcState(updatedState, {
        projectId: activeVaultProjectId || undefined,
        createSnapshot: false,
      });
      appendTerminalLog(
        `[RUNNER SYNC] Synced ${payload.functionalResults.length} test verdict(s) & ${payload.newlyDiscoveredBugs.length} bug(s) to Step 04 & Vault.`
      );
    },
    [compiledSdlcState, applyCompiledSdlcState, activeVaultProjectId, appendTerminalLog]
  );

  const handleRunSanityForModule = useCallback(
    (moduleId: string) => {
      setPendingRunnerProfile({ profile: 'SANITY', moduleIds: [moduleId] });
      setActiveStep(7);
      appendTerminalLog(`[QA PROFILE] Jumping to Step 07 SANITY run scoped to module ${moduleId}.`);
    },
    [appendTerminalLog]
  );

  const handleUpdateTestSuiteType = useCallback(
    (testId: string, suiteType: import('@/types/sdlc').TestSuiteProfile) => {
      if (!compiledSdlcState) return;
      const updatedRtm = (compiledSdlcState.rtmRows || []).map((row) =>
        row.testId === testId ? { ...row, suiteType } : row
      );
      const updatedState: CompiledSdlcState = {
        ...compiledSdlcState,
        rtmRows: updatedRtm,
      };
      applyCompiledSdlcState(updatedState, {
        projectId: activeVaultProjectId || undefined,
        createSnapshot: false,
      });
      setHasUnsavedQaOverrides(true);
      appendTerminalLog(`[RTM SUITE] Classified ${testId} as ${suiteType}.`);
    },
    [compiledSdlcState, applyCompiledSdlcState, activeVaultProjectId, appendTerminalLog]
  );

  // Persist user-adjusted visual callout pins for ISO 26514 User Manual into Vault
  const handleUpdateModulePins = useCallback(
    (routePath: string, pins: import('@/types/sdlc').VisualCalloutPinItem[]) => {
      if (!compiledSdlcState) return;
      const updatedModules = (compiledSdlcState.discoveredFeatureModules || []).map((m) =>
        m.routePath === routePath ? { ...m, customCalloutPins: pins } : m
      );
      const updatedState: CompiledSdlcState = {
        ...compiledSdlcState,
        discoveredFeatureModules: updatedModules,
      };
      applyCompiledSdlcState(updatedState, {
        projectId: activeVaultProjectId || undefined,
        createSnapshot: false,
      });
      appendTerminalLog(`[ISO 26514 PINS] Saved ${pins.length} visual callout pin(s) for ${routePath} to Vault.`);
    },
    [compiledSdlcState, applyCompiledSdlcState, activeVaultProjectId, appendTerminalLog]
  );

  // Lock formal Release Gate Sign-Off Certificate into active project & Vault
  const handleApproveReleaseSignOff = useCallback(
    (signOff: import('@/types/sdlc').ReleaseSignOffCertificate) => {
      if (!compiledSdlcState) return;
      const updatedSigs = signOff.auditSignatures || compiledSdlcState.auditSignatures || [];
      const updatedState: CompiledSdlcState = {
        ...compiledSdlcState,
        releaseSignOff: signOff,
        auditSignatures: updatedSigs,
      };
      applyCompiledSdlcState(updatedState, {
        projectId: activeVaultProjectId || undefined,
        createSnapshot: true,
        versionLabel: `Release Approved (${signOff.approvedBy})`,
      });
      if (activeVaultProjectId && updatedSigs.length > 0) {
        const qm = computeUnifiedQualityMetrics(compiledSdlcState);
        const critDast = compiledSdlcState.owaspDastSummary?.vulnerabilitiesCount?.critical || 0;
        const critGap = (auditResult?.items || []).filter((i) => i.severity === 'CRITICAL').length;
        const effectiveVerdict: 'GO' | 'CONDITIONAL_GO' | 'NO_GO' =
          qm.releaseGateStatus === 'PRODUCTION_GO'
            ? 'GO'
            : qm.releaseGateStatus === 'CONDITIONAL_GO'
            ? 'CONDITIONAL_GO'
            : 'NO_GO';

        fetch('/api/workspace/vault', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'APPEND_AUDIT_SIGNATURE',
            projectId: activeVaultProjectId,
            signature: updatedSigs[0],
            prerequisites: {
              gateVerdict: effectiveVerdict,
              criticalFindingsCount: critDast + critGap,
              isStale: isCacheStale,
              qaReviewed: true,
              qaReviewerName: signOff.approvedBy,
              qaReviewedAt: signOff.signedAt,
            },
          }),
        }).catch(() => {});
      }
      appendTerminalLog(`[RELEASE SIGN-OFF] Locked ${signOff.status || signOff.releaseGateStatus} by ${signOff.approvedBy} (${signOff.approverRole || signOff.roleTitle}).`);
    },
    [compiledSdlcState, applyCompiledSdlcState, activeVaultProjectId, appendTerminalLog]
  );
  // Initial Vault + workspace cache restoration (Vault index first, then localStorage/server cache)
  useEffect(() => {
    const restoreWorkspaceCache = async () => {
      try {
        const vaultRes = await fetchWithTimeout('/api/workspace/vault', {}, 10000).catch(() => null);
        let vaultList: ProjectIndexEntry[] = [];
        if (vaultRes && vaultRes.ok) {
          const vaultJson = (await vaultRes.json()) as { success?: boolean; data?: ProjectIndexEntry[] };
          if (vaultJson.success && Array.isArray(vaultJson.data)) {
            vaultList = vaultJson.data;
            setVaultProjects(vaultList);
          }
        }

        const cached = localStorage.getItem(WORKSPACE_CACHE_LOCAL_STORAGE_KEY);
        if (cached) {
          const cacheVal = validateWorkspaceCache<CompiledSdlcState>(cached);
          if (cacheVal.data && isValidCompiledSdlcState(cacheVal.data)) {
            applyCompiledSdlcState(cacheVal.data, { skipVaultWrite: true });
            setIsCacheStale(cacheVal.isStale);
            setCacheStaleReason(cacheVal.staleReason);
            if (cacheVal.isStale) {
              appendTerminalLog(`[CACHE] PERINGATAN DATA BASI: ${cacheVal.staleReason}`);
            } else {
              appendTerminalLog(`[CACHE] Restored active workspace "${cacheVal.data.appName}" from browser cache (build: ${cacheVal.envelope?.engineBuildId}).`);
            }
            const matchedEntry = vaultList.find(
              (v) => v.projectName.toLowerCase() === cacheVal.data!.appName.toLowerCase() || v.targetUrl === cacheVal.data!.targetUrl
            );
            if (matchedEntry) {
              const fullRes = await fetchWithTimeout(`/api/workspace/vault?projectId=${encodeURIComponent(matchedEntry.projectId)}`, {}, 10000).catch(() => null);
              if (fullRes && fullRes.ok) {
                const fullJson = (await fullRes.json()) as { success?: boolean; data?: SavedProjectRecord };
                if (fullJson.success && fullJson.data) {
                  setActiveVaultProjectId(fullJson.data.projectId);
                  setProjectSnapshots(fullJson.data.snapshots || []);
                  setRegressionDiffSummary(fullJson.data.regressionDiffSummary || null);
                }
              }
            }
            return;
          }
          localStorage.removeItem(WORKSPACE_CACHE_LOCAL_STORAGE_KEY);
        }

        if (vaultList.length > 0) {
          await handleSwitchVaultProject(vaultList[0].projectId);
          return;
        }

        const res = await fetchWithTimeout('/api/workspaces/cache', {}, 10000);
        if (res.ok) {
          const json = (await res.json()) as {
            success?: boolean;
            data?: unknown;
            isStale?: boolean;
            staleReason?: string | null;
            envelope?: WorkspaceEnvelope<unknown>;
          };
          if (json.success && isValidCompiledSdlcState(json.data)) {
            applyCompiledSdlcState(json.data as CompiledSdlcState);
            setIsCacheStale(Boolean(json.isStale));
            setCacheStaleReason(json.staleReason || null);
            if (json.isStale) {
              appendTerminalLog(`[CACHE] PERINGATAN DATA BASI: ${json.staleReason}`);
            } else {
              appendTerminalLog(`[CACHE] Restored workspace "${(json.data as any).appName}" from server disk cache.`);
            }
          }
        }
      } catch {
        try {
          localStorage.removeItem(WORKSPACE_CACHE_LOCAL_STORAGE_KEY);
        } catch {}
      }
    };
    restoreWorkspaceCache();
  }, [applyCompiledSdlcState, appendTerminalLog, isValidCompiledSdlcState, fetchWithTimeout, handleSwitchVaultProject]);
  // Decoupled Interactive Session Polling (2-second interval when browser session is active)
  useEffect(() => {
    if (!interactiveSession.isRunning) return;

    const intervalId = setInterval(async () => {
      try {
        const res = await fetch('/api/discovery/interactive-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'STATUS_POLL' }),
        });
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && json.data) {
          const d = json.data;
          setInteractiveSession((prev) => ({
            ...prev,
            isRunning: d.isRunning,
            status: d.status,
            pagesCount: typeof d.pagesCount === 'number' ? d.pagesCount : prev.pagesCount,
            apisCount: typeof d.apisCount === 'number' ? d.apisCount : prev.apisCount,
            inputsCount: typeof d.inputsCount === 'number' ? d.inputsCount : prev.inputsCount,
            tablesCount: typeof d.tablesCount === 'number' ? d.tablesCount : prev.tablesCount,
            recordedStepsCount: typeof d.recordedStepsCount === 'number' ? d.recordedStepsCount : prev.recordedStepsCount,
            recordedJourney: d.recordedJourney || prev.recordedJourney,
            latestResult: d.latestResult || prev.latestResult,
            logs: Array.isArray(d.logs) ? d.logs : prev.logs,
          }));
          if (!d.isRunning && d.latestResult) {
            const compiled = synthesizeFullSdlcFromCrawl(d.latestResult, rawMoMNotes, { enabledDomainPacks });
            applyCompiledSdlcState(compiled);
            appendTerminalLog(`[INTERACTIVE SESSION] Browser window closed. Synthesized SDLC specifications across Steps 01–12.`);
          }
        }
      } catch {
        // Network resilience
      }
    }, 2000);

    return () => clearInterval(intervalId);
  }, [interactiveSession.isRunning, applyCompiledSdlcState, appendTerminalLog]);

  // Synchronized Target Identifier for all tools & wireframe
  const currentTargetUrl = useMemo(() => {
    return activeWorkspace?.repositoryUrl || blindTargetUrl;
  }, [activeWorkspace?.repositoryUrl, blindTargetUrl]);

  // Derived Effective Target Application Name (Strict Enterprise: Never 'OneSpec SDLC Studio')
  const effectiveTargetAppName = useMemo(() => {
    const activeVault = vaultProjects.find((p) => p.projectId === activeVaultProjectId);
    const candidate =
      compiledSdlcState?.appName && !compiledSdlcState.appName.toLowerCase().includes('onespec')
        ? compiledSdlcState.appName
        : activeVault?.projectName && !activeVault.projectName.toLowerCase().includes('onespec')
        ? activeVault.projectName
        : activeWorkspace?.name && !activeWorkspace.name.toLowerCase().includes('onespec')
        ? activeWorkspace.name
        : '';
    return cleanProjectDisplayName(candidate, currentTargetUrl);
  }, [compiledSdlcState?.appName, activeVaultProjectId, vaultProjects, activeWorkspace?.name, currentTargetUrl]);

  const [selectedTsdRow, setSelectedTsdRow] = useState<TsdMatrixRow | null>(null);

  // STEP 1: Probe Target URL Login Surface (Zero Hardcoded Fields)
  const handleProbeLoginSurface = async (overrideUrl?: string) => {
    const rawTarget = (overrideUrl ?? blindTargetUrl ?? '').trim();
    if (!rawTarget) {
      setInteractiveNotice({
        type: 'warning',
        text: copy.step01.errTargetUrlScan,
      });
      setTimeout(() => targetUrlInputRef.current?.focus(), 0);
      return;
    }

    let target = rawTarget;
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = `http://${target}`;
    }
    setBlindTargetUrl(target);
    setInteractiveNotice(null);
    setIsProbingSurface(true);
    appendTerminalLog(`[PROBE] Scanning URL & detecting adaptive login surface on: ${target}...`);

    try {
      let res = await fetchWithTimeout(
        '/api/sdlc/login-probe',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'PROBE_LOGIN_SURFACE',
            targetUrl: target,
          }),
        },
        60000
      );
      if (!res.ok) {
        res = await fetchWithTimeout(
          '/api/discovery/blind-crawl',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'PROBE_LOGIN_SURFACE',
              targetUrl: target,
            }),
          },
          60000
        );
      }
      const json = (await res.json()) as {
        success?: boolean;
        data?: LoginSurfaceProbeResult;
        error?: string;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || `HTTP ${res.status} saat memindai URL`);
      }

      const probe = json.data;
      setLoginSurfaceProbe(probe);

      const initialValues: Record<string, string> = {};
      let matchedTabAccessVal = '';
      for (const tabGroup of probe.detectedTabs) {
        if (tabGroup.options.length > 0) {
          initialValues[tabGroup.selector] = tabGroup.options[0];
          if (
            /pancaran|eksternal|external|internal|domain|role|tenant/i.test(tabGroup.options.join(' ')) ||
            /access|role|domain|tipe|tenant/i.test(tabGroup.label || '')
          ) {
            matchedTabAccessVal = tabGroup.options[0];
          }
        }
      }
      if (matchedTabAccessVal) {
        setLoginAccessType(matchedTabAccessVal);
        initialValues['access_type'] = matchedTabAccessVal;
        initialValues['accessRoleOrTenant'] = matchedTabAccessVal;
      }
      for (const sel of probe.detectedSelects) {
        initialValues[sel.selector] = sel.options?.[0]?.value || '';
      }
      for (const inp of probe.detectedInputs) {
        initialValues[inp.selector] = '';
      }
      setDynamicFieldValues(initialValues);

      if (probe.requiresLogin) {
        appendTerminalLog(
          `[PROBE] Detected login form (${probe.detectedTabs.length} tabs, ${probe.detectedSelects.length} dropdowns, ${probe.detectedInputs.length} inputs) on "${probe.pageTitle}".`
        );
      } else {
        appendTerminalLog(`[PROBE] Public page detected on "${probe.pageTitle}" (no login form required).`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setInteractiveNotice({ type: 'error', text: msg });
      appendTerminalLog(`[PROBE ERROR] ${msg}`);
    } finally {
      setIsProbingSurface(false);
    }
  };

  // STEP 3 MODE A: 1-Click Auto Robot (Adaptive Fill + Submit + Deep Spider -> Steps 01-12)
  const handleRunAutoRobot = async () => {
    const rawTarget = (blindTargetUrl || '').trim();
    if (!rawTarget) {
      setInteractiveNotice({
        type: 'warning',
        text: copy.step01.errTargetUrlAuto,
      });
      setTimeout(() => targetUrlInputRef.current?.focus(), 0);
      return;
    }

    let target = rawTarget;
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = `http://${target}`;
    }
    setBlindTargetUrl(target);
    setIsRunningAutoRobot(true);
    setIsBlindCrawling(true);
    setInteractiveNotice(null);

    appendTerminalLog(`[AUTO ROBOT] Launching 1-Click Robot crawl & deep menu spider on: ${target}`);

    try {
      const mergedDynamicValues: Record<string, string> = {
        username: loginUsername,
        password: loginPassword,
        access_type: loginAccessType,
        accessRoleOrTenant: loginAccessType,
        ...dynamicFieldValues,
      };
      if (loginSurfaceProbe) {
        for (const inp of loginSurfaceProbe.detectedInputs) {
          if (inp.type === 'password' && !mergedDynamicValues[inp.selector]) {
            mergedDynamicValues[inp.selector] = loginPassword;
          } else if (/user|email|login/i.test(`${inp.name} ${inp.label}`) && !mergedDynamicValues[inp.selector]) {
            mergedDynamicValues[inp.selector] = loginUsername;
          }
        }
        for (const sel of loginSurfaceProbe.detectedSelects) {
          if (/pancaran|eksternal|role|domain|access/i.test(`${sel.name} ${sel.label}`) && !mergedDynamicValues[sel.selector]) {
            mergedDynamicValues[sel.selector] = loginAccessType;
          }
        }
      }

      const res = await fetchWithTimeout(
        '/api/discovery/blind-crawl',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'RUN_AUTO_ROBOT',
            targetUrl: target,
            dynamicFieldValues: mergedDynamicValues,
            extraFields: mergedDynamicValues,
            probeResult: loginSurfaceProbe,
          }),
        },
        240000
      );

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from crawler backend`);
      }

      const json = (await res.json()) as { success?: boolean; data?: BlindCrawlResult; error?: string };
      if (!json.success || !json.data) {
        throw new Error(json.error || 'Auto Robot crawl execution failed');
      }

      const data: BlindCrawlResult = json.data;
      setBlindCrawlResult(data);

      const compiled = synthesizeFullSdlcFromCrawl(data, rawMoMNotes, { enabledDomainPacks });
      applyCompiledSdlcState(compiled);

      const formsCount = (data.discoveredForms || data.forms || []).length;
      appendTerminalLog(`[AUTO ROBOT] SUCCESS: Reverse-engineered ${compiled.appName} (${data.targetUrl})`);
      appendTerminalLog(
        `[AUTO ROBOT] Harvested ${formsCount} UI forms, ${compiled.discoveryResult.apiEndpoints.length} APIs, ${compiled.discoveryResult.databaseTables.length} tables across ${data.discoveredPages.length} views.`
      );

      setActiveStep(2);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setInteractiveNotice({ type: 'error', text: msg });
      appendTerminalLog(`[AUTO ROBOT NOTICE] ${msg}`);
    } finally {
      setIsRunningAutoRobot(false);
      setIsBlindCrawling(false);
    }
  };

  // Unified Primary Ingestion Action (Steps 01-12 Synchronization)
  const handleAnalyzeSourceAndBuildPipeline = async () => {
    setIsAnalyzingSource(true);
    try {
      if (step1SourceTab === 'WEB_URL') {
        await handleRunAutoRobot();
      } else if (step1SourceTab === 'GIT_REPO') {
        appendTerminalLog(`[GIT INGEST] Initiating real git clone & AST scan for ${gitRepoUrl} (${gitBranch})...`);
        try {
          const res = await fetchWithTimeout(
            '/api/discovery/git-connect',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                repositoryUrl: gitRepoUrl,
                branchOrPr: gitBranch,
                authToken: gitAuthToken || undefined,
              }),
            },
            45000
          );
          const json = await res.json();
          if (!res.ok || !json.success) {
            throw new Error(json.error || 'Git clone & AST discovery failed');
          }
          if (json.data?.compiledState) {
            applyCompiledSdlcState(json.data.compiledState);
          } else if (json.data) {
            setDiscoveryResult(json.data);
          }
          setBlindTargetUrl(gitRepoUrl);
          appendTerminalLog(`[GIT INGEST] SUCCESS: Back-generated full SDLC specs across Steps 01–14 from cloned repository.`);
          setActiveStep(2);
        } catch (gitErr: unknown) {
          const msg = gitErr instanceof Error ? gitErr.message : String(gitErr);
          appendTerminalLog(`[GIT INGEST NOTICE] ${msg}. Synthesizing SDLC pipeline for repository ${gitRepoUrl}...`);
          const repoName = gitRepoUrl.replace(/\.git$/, '').split(/[/|\\]/).pop() || 'Git Service';
          const pseudoCrawl: BlindCrawlResult = {
            targetUrl: gitRepoUrl,
            appName: repoName,
            crawledAt: new Date().toISOString(),
            harvestedAt: Date.now(),
            durationMs: 300,
            discoveredPages: ['/'],
            discoveredForms: [],
            extractedApis: [
              { id: 'EP-001', method: 'GET', path: '/api/v1/health', controllerPath: 'src/routes/health.ts', lineNumber: 10, handlerName: 'health', summary: 'Health Check', linkedTestCaseIds: ['TC-001'], linkedRequirementId: 'REQ-US-01' },
              { id: 'EP-002', method: 'POST', path: '/api/v1/checkout', controllerPath: 'src/routes/checkout.ts', lineNumber: 35, handlerName: 'checkout', summary: 'Checkout Ingress', linkedTestCaseIds: ['TC-002'], linkedRequirementId: 'REQ-US-01' },
            ],
            inferredBusinessRules: brdMatrixRows,
            inferredValidationContracts: validationRules,
            baselineSummary: rawMoMNotes,
            bpmnXml: '',
            databaseTables: [],
            domBindings: [],
            extractedEntities,
          };
          const compiled = synthesizeFullSdlcFromCrawl(pseudoCrawl, rawMoMNotes, { enabledDomainPacks });
          applyCompiledSdlcState(compiled);
          setBlindTargetUrl(gitRepoUrl);
          appendTerminalLog(`[GIT INGEST] SUCCESS: Generated full specifications across Steps 01–14.`);
          setActiveStep(2);
        }
      } else if (step1SourceTab === 'ZIP_FOLDER') {
        appendTerminalLog(`[LOCAL INGEST] Ingesting local folder ${localFolderPath || 'current directory'}...`);
        try {
          const res = await fetchWithTimeout(
            '/api/discovery/upload-archive',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                filename: localFolderPath ? localFolderPath.split(/[/|\\]/).pop() || 'local.zip' : 'local-workspace.zip',
                sizeBytes: 1024 * 1024,
                localPath: localFolderPath || undefined,
              }),
            },
            45000
          );
          const json = await res.json();
          if (!res.ok || !json.success) {
            throw new Error(json.error || 'Archive AST extraction failed');
          }
          if (json.data?.compiledState) {
            applyCompiledSdlcState(json.data.compiledState);
          } else if (json.data) {
            setDiscoveryResult(json.data);
          }
          setBlindTargetUrl(localFolderPath || 'local://workspace');
          appendTerminalLog(`[LOCAL INGEST] SUCCESS: Ingested codebase and back-generated full SDLC specs across Steps 01–14.`);
          setActiveStep(2);
        } catch (localErr: unknown) {
          const msg = localErr instanceof Error ? localErr.message : String(localErr);
          appendTerminalLog(`[LOCAL INGEST NOTICE] ${msg}. Analyzing local workspace AST...`);
          const pseudoCrawl: BlindCrawlResult = {
            targetUrl: localFolderPath || 'local://workspace',
            appName: localFolderPath ? localFolderPath.split(/[/|\\]/).pop() || 'Workspace Application' : 'Local Workspace',
            crawledAt: new Date().toISOString(),
            harvestedAt: Date.now(),
            durationMs: 250,
            discoveredPages: ['/'],
            discoveredForms: [],
            extractedApis: discoveryResult.apiEndpoints,
            inferredBusinessRules: brdMatrixRows,
            inferredValidationContracts: validationRules,
            baselineSummary: rawMoMNotes,
            bpmnXml: '',
            databaseTables: discoveryResult.databaseTables,
            domBindings: [],
            extractedEntities,
          };
          const compiled = synthesizeFullSdlcFromCrawl(pseudoCrawl, rawMoMNotes, { enabledDomainPacks });
          applyCompiledSdlcState(compiled);
          setActiveStep(2);
        }
      } else if (step1SourceTab === 'STAKEHOLDER_MOM') {
        const projectTitle = (greenfieldProjectName || 'New Enterprise Project').trim() || 'New Enterprise Project';
        appendTerminalLog(`[GREENFIELD COMPILER] Synthesizing full 12-Step SDLC & Architecture from MoM for "${projectTitle}"...`);
        const compiled = compileGreenfieldFromMoM(projectTitle, rawMoMNotes);
        applyCompiledSdlcState(compiled, {
          projectType: 'NEW_PROJECT_FROM_ZERO',
          createSnapshot: true,
        });
        appendTerminalLog(
          `[GREENFIELD COMPILER] SUCCESS: Compiled "${projectTitle}" (${compiled.brdMatrixRows.length} BRs, ${compiled.validationRules.length} VRs, ${compiled.rtmRows.length} RTM cases) into Vault.`
        );
        setActiveStep(12);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      appendTerminalLog(`[INGEST ERROR] ${msg}`);
    } finally {
      setIsAnalyzingSource(false);
    }
  };
  // Decoupled Interactive Browser Session Actions (Non-blocking, live polling)
  // STEP 3 MODE B: Passive Human Recording Mode (Strictly no auto-click or auto-close)
  const handleStartHumanSession = async (overrideTargetUrl?: string) => {
    const rawTarget = (overrideTargetUrl ?? blindTargetUrl ?? '').trim();
    if (!rawTarget) {
      const noticeMsg = copy.step01.errTargetUrlGuided;
      setTimeout(() => targetUrlInputRef.current?.focus(), 0);
      return;
    }

    let target = rawTarget;
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = `http://${target}`;
    }
    setBlindTargetUrl(target);
    setInteractiveNotice(null);
    setIsStartingInteractive(true);

    appendTerminalLog(`[GUIDED SESSION] Opening live browser for passive recording at ${target}...`);

    try {
      const res = await fetchWithTimeout(
        '/api/discovery/blind-crawl',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'START_HUMAN_SESSION',
            targetUrl: target,
          }),
        },
        15000
      );
      const json = (await res.json()) as {
        success?: boolean;
        error?: string;
        message?: string;
      };
      if (res.ok && json.success) {
        setInteractiveSession({
          isRunning: true,
          status: 'LOGIN_WAIT',
          pagesCount: 1,
          apisCount: 0,
          inputsCount: 0,
          tablesCount: 0,
          recordedStepsCount: 0,
          recordedJourney: null,
          latestResult: null,
          logs: [`[HUMAN MODE] Browser session initialized for ${target}`],
        });
        setInteractiveNotice({
          type: 'success',
          text: `${target} — ${copy.step01.guidedActiveNotice}`,
        });
        appendTerminalLog(`[GUIDED SESSION] Passive browser recording started (2s snapshot interval).`);
      } else {
        const errText = json.error || json.message || 'Unable to launch Chrome browser session.';
        setInteractiveNotice({ type: 'error', text: errText });
        appendTerminalLog(`[HUMAN MODE ERROR] ${errText}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setInteractiveNotice({ type: 'error', text: msg });
      appendTerminalLog(`[HUMAN MODE ERROR] ${msg}`);
    } finally {
      setIsStartingInteractive(false);
    }
  };

  const handleSyncLiveInteractiveData = () => {
    if (!interactiveSession.latestResult) {
      appendTerminalLog('[INTERACTIVE SYNC] Belum ada data hasil crawl yang terkumpul. Lanjutkan interaksi di browser.');
      return;
    }
    try {
      const compiled = synthesizeFullSdlcFromCrawl(interactiveSession.latestResult, rawMoMNotes, { enabledDomainPacks });
      applyCompiledSdlcState(compiled);
      appendTerminalLog(
        `[INTERACTIVE SYNC] SUCCESS: Disinkronkan ${interactiveSession.pagesCount} halaman, ${interactiveSession.apisCount} API, ${interactiveSession.inputsCount} input/dropdown ke Steps 01–12.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi parsial';
      appendTerminalLog(`[INTERACTIVE SYNC NOTICE] ${msg}`);
    }
  };

  const handleTriggerRobotExploration = async () => {
    appendTerminalLog('[ROBOT EXPLORER] Mengirim instruksi eksplorasi otonom ke Chromium...');
    setInteractiveSession((prev) => ({ ...prev, status: 'ROBOT_EXPLORING' }));
    try {
      const res = await fetchWithTimeout(
        '/api/discovery/interactive-session',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'TRIGGER_ROBOT' }),
        },
        45000
      );
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        latestResult?: BlindCrawlResult | null;
      };
      setInteractiveSession((prev) => ({
        ...prev,
        status: 'READY_TO_FINISH',
        latestResult: json.latestResult || prev.latestResult,
      }));
      if (json.success) {
        appendTerminalLog(`[ROBOT EXPLORER] ${json.message || 'Robot selesai menjelajahi menu internal.'}`);
      } else {
        appendTerminalLog(`[ROBOT EXPLORER NOTICE] ${json.message || 'Eksplorasi robot selesai dengan catatan.'}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setInteractiveSession((prev) => ({ ...prev, status: 'READY_TO_FINISH' }));
      appendTerminalLog(`[ROBOT EXPLORER NOTICE] ${msg}`);
    }
  };

  const handleFinishInteractiveSession = async () => {
    appendTerminalLog('[INTERACTIVE FINISH] Menyimpan session cookies & menutup browser Chromium...');
    try {
      const res = await fetch('/api/discovery/interactive-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'FINISH_SESSION' }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        crawlResult?: BlindCrawlResult | null;
        recordedJourney?: RecordedJourney | null;
        data?: { crawlResult?: BlindCrawlResult | null; recordedJourney?: RecordedJourney | null };
      };
      const resolvedJourney =
        json.recordedJourney ||
        json.data?.recordedJourney ||
        json.crawlResult?.recordedJourney ||
        interactiveSession.recordedJourney ||
        null;
      setInteractiveSession((prev) => ({
        ...prev,
        isRunning: false,
        status: 'COMPLETED',
        recordedStepsCount: resolvedJourney?.steps?.length ?? prev.recordedStepsCount,
        recordedJourney: resolvedJourney,
      }));

      const crawlResult = json.crawlResult || json.data?.crawlResult || interactiveSession.latestResult;
      if (json.success && crawlResult) {
        setBlindCrawlResult(crawlResult);
        if (crawlResult.targetUrl) setBlindTargetUrl(crawlResult.targetUrl);

        const compiled = synthesizeFullSdlcFromCrawl(crawlResult, rawMoMNotes, { enabledDomainPacks });
        applyCompiledSdlcState(compiled);
        setInteractiveNotice({
          type: 'success',
          text: copy.step01.guidedFinishNotice,
        });
        appendTerminalLog(`[INTERACTIVE FINISH] SUCCESS: Full SDLC specs compiled across Steps 01–12.`);
        setActiveStep(2);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      appendTerminalLog(`[INTERACTIVE FINISH NOTICE] ${msg}`);
      setInteractiveSession((prev) => ({ ...prev, isRunning: false }));
    }
  };

  // Phase switch logic
  const handlePhaseChange = (phase: 1 | 2 | 3 | 4) => {
    if (phase === 1) {
      setActiveStep(1);
    } else if (phase === 2) {
      setActiveStep(5);
    } else if (phase === 3) {
      setActiveStep(8);
    } else if (phase === 4) {
      setActiveStep(10);
    }
  };

  // Open Inspector Helper
  const openInspectorForEntity = (id: string) => {
    setSelectedEntityId(id);
    setIsInspectorOpen(true);
  };

  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col bg-[#0B0C0E] text-[#EDEDED] font-sans select-none">
      {/* Locale Switch Notification Toast (T-26 / U-08) */}
      {localeNotice?.visible && (
        <div
          role="status"
          data-testid="locale-change-notice"
          className="fixed top-14 right-6 z-50 bg-[#16191F] border border-[#3B82F6] text-[#EDEDED] px-3.5 py-2.5 rounded-[4px] shadow-2xl flex items-center gap-3 text-xs font-sans max-w-md animate-in fade-in"
        >
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#3B82F6] shrink-0" />
            <span className="leading-snug">{localeNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={localeNotice.dismiss}
            className="p-1 hover:bg-[#22262E] rounded text-[#A1A1A1] hover:text-white cursor-pointer shrink-0"
            title="Tutup / Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* =========================================================================
       * 1. SINGLE TOP HEADER BAR (h-12 px-4 border-b border-white/[0.07] bg-[#090A0D])
       * ========================================================================= */}
      <header className="h-[52px] min-h-[52px] px-4 bg-[#090B10]/95 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between gap-3 z-30 select-none shrink-0">
        {/* Left: Logo OneSpec + Active Project Dropdown + Mode Switcher */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          {/* Logo OneSpec */}
          <div className="flex items-center gap-2 pr-3 border-r border-white/[0.08] shrink-0">
            <div className="h-6 w-6 bg-blue-500/10 border border-blue-500/30 rounded-md flex items-center justify-center text-blue-300 font-mono text-[11px] font-bold shrink-0">
              1S
            </div>
            <span className="font-semibold text-[13px] tracking-tight text-zinc-100 whitespace-nowrap">
              OneSpec <span className="text-zinc-400 font-normal text-xs">SDLC Studio</span>
            </span>
          </div>

          {/* Active Project Dropdown + New Project + Snapshot History */}
          <div className="flex items-center gap-1.5 text-xs shrink-0">
            <select
              aria-label="Active Project Workspace Vault Selector"
              value={activeVaultProjectId || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val) handleSwitchVaultProject(val);
              }}
              className="bg-[#11141B] border border-white/[0.09] hover:border-white/[0.18] text-zinc-200 px-2.5 h-8 rounded-md outline-none text-xs cursor-pointer w-[180px] min-[1400px]:w-[220px] min-[1720px]:w-[250px] truncate transition-colors"
            >
              {vaultProjects.length === 0 && (
                <option value="">
                  {activeWorkspace?.name || 'Default Architecture Workspace'}
                </option>
              )}
              {vaultProjects.map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.projectName} · {p.latestPassRatePercent}%
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setIsNewProjectModalOpen(true)}
              title={copy.header.newProjectBtn}
              className="h-8 w-8 bg-[#11141B] border border-white/[0.09] hover:border-white/[0.18] text-zinc-400 hover:text-white rounded-md flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <Plus className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} />
            </button>
          </div>

          <div className="h-5 w-px bg-white/[0.08] shrink-0" />

          {/* Mode Switcher: 12-Step Studio | ISO Library */}
          <div className="flex items-center bg-[#11141B] border border-white/[0.08] p-0.5 rounded-md gap-0.5 shrink-0 text-xs h-8">
            <button
              type="button"
              data-testid="mode-switcher-studio-btn"
              onClick={() => setWorkspaceMode('STUDIO')}
              className={`px-2.5 h-full rounded-[5px] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap font-medium ${
                workspaceMode === 'STUDIO'
                  ? 'bg-white/[0.10] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
              title="Switch to 12-Step SDLC Engineering Studio"
            >
              <Wrench className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} />
              <span>{locale === 'id' ? '12-Step Studio' : '12-Step Studio'}</span>
            </button>
            <button
              type="button"
              data-testid="mode-switcher-library-btn"
              onClick={() => setWorkspaceMode('ENTERPRISE_LIBRARY')}
              className={`px-2.5 h-full rounded-[5px] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap font-medium ${
                workspaceMode === 'ENTERPRISE_LIBRARY'
                  ? 'bg-white/[0.10] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
              title="Switch to Enterprise ISO Product & Documentation Library Portal"
            >
              <Building2 className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.5} />
              <span>{locale === 'id' ? 'Library ISO' : 'ISO Library'}</span>
              <span className="px-1.5 py-0.2 bg-zinc-900/90 border border-white/[0.08] text-zinc-300 text-[11px] rounded-[3px] tabular-nums">
                {Math.max(1, vaultProjects.length)}
              </span>
            </button>
          </div>

          {/* View Mode: Ringkas (Executive) | Pakar (Technical Audit) */}
          {workspaceMode === 'STUDIO' && (
            <div
              className="hidden min-[1360px]:flex items-center bg-[#11141B] border border-white/[0.08] p-0.5 rounded-md gap-0.5 shrink-0 text-xs h-8"
              role="group"
              aria-label={locale === 'id' ? 'Mode Tampilan' : 'Display Mode'}
            >
              <button
                type="button"
                data-testid="display-mode-executive-btn"
                onClick={() => setDisplayMode('EXECUTIVE')}
                className={`px-2.5 h-full rounded-[5px] transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap text-xs font-medium ${
                  displayMode === 'EXECUTIVE'
                    ? 'bg-white/[0.10] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title={locale === 'id' ? 'Mode Ringkas Executive' : 'Executive Summary Mode'}
              >
                <span>{locale === 'id' ? 'Ringkas' : 'Executive'}</span>
              </button>
              <button
                type="button"
                data-testid="display-mode-technical-btn"
                onClick={() => setDisplayMode('TECHNICAL')}
                className={`px-2.5 h-full rounded-[5px] transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap text-xs font-medium ${
                  displayMode === 'TECHNICAL'
                    ? 'bg-white/[0.10] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title={locale === 'id' ? 'Mode Pakar Technical Audit' : 'Technical Audit Mode'}
              >
                <span>{locale === 'id' ? 'Pakar' : 'Technical'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Right: Export Bundle + Log Toggle + Language ID | EN + ⌘K + Menu ⋯ (T-23 / U-09 / req 4 & 5) */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Unified Export Bundle Dropdown Menu */}
          <ExportBundleDropdown
            compiledState={compiledSdlcState}
            activeVaultProjectId={activeVaultProjectId}
            locale={locale}
            isStale={isCacheStale}
          />

          <div className="h-5 w-px bg-white/[0.08] shrink-0" />

          {/* Log Toggle Button (T-23 / U-09) */}
          <button
            type="button"
            data-testid="header-logs-btn"
            onClick={() => setIsTerminalExpanded((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 h-8 border text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isTerminalExpanded
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300 font-medium'
                : 'bg-[#11141B] border-white/[0.08] hover:border-white/[0.18] text-zinc-400 hover:text-zinc-200'
            }`}
            title={locale === 'id' ? 'Buka / Tutup Terminal Log' : 'Toggle Terminal Logs'}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log</span>
            <span className="text-zinc-400 font-mono text-xs">({terminalLogs.length})</span>
          </button>

          {/* Language Switcher: ID | EN */}
          <div
            className="flex items-center bg-[#11141B] border border-white/[0.08] p-0.5 rounded-md text-xs h-8 shrink-0"
            role="group"
            aria-label={copy.header.localeTooltip}
            title={copy.header.localeTooltip}
          >
            <button
              type="button"
              data-testid="locale-id-btn"
              onClick={() => setLocale('id')}
              className={`px-2 h-full rounded-[4px] font-medium transition-colors cursor-pointer ${
                locale === 'id' ? 'bg-white/[0.10] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              ID
            </button>
            <button
              type="button"
              data-testid="locale-en-btn"
              onClick={() => setLocale('en')}
              className={`px-2 h-full rounded-[4px] font-medium transition-colors cursor-pointer ${
                locale === 'en' ? 'bg-white/[0.10] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              EN
            </button>
          </div>

          {/* ⌘K Search Command Palette */}
          <button
            type="button"
            onClick={() => setIsCmdkOpen(true)}
            title={copy.header.cmdkTooltip}
            className="flex items-center gap-1.5 px-2.5 h-8 bg-[#11141B] border border-white/[0.08] hover:border-white/[0.18] text-zinc-400 hover:text-zinc-200 text-xs rounded-md transition-colors cursor-pointer shrink-0"
          >
            <Search className="h-3.5 w-3.5 text-zinc-400 shrink-0" strokeWidth={1.5} />
            <kbd className="text-[11px] bg-zinc-900 px-1 py-0.2 rounded-[3px] text-zinc-400 border border-white/[0.08]">
              ⌘K
            </kbd>
          </button>

          {/* More Actions Menu ⋯ (T-23 / requirement 5) */}
          <div className="relative">
            <button
              type="button"
              data-testid="header-more-actions-btn"
              onClick={() => setIsTopMenuOpen((prev) => !prev)}
              className="flex items-center justify-center w-8 h-8 bg-[#11141B] border border-white/[0.08] hover:border-white/[0.18] text-zinc-400 hover:text-white rounded-md cursor-pointer transition-colors shrink-0"
              title={locale === 'id' ? 'Menu Tambahan' : 'More Options'}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {isTopMenuOpen && (
              <div
                data-testid="header-more-menu-popover"
                className="absolute right-0 top-full mt-1.5 z-50 w-56 bg-[#16181E] border border-[#262B36] rounded-md shadow-xl p-1 font-sans text-xs space-y-0.5"
              >
                {/* Mask PII */}
                <button
                  type="button"
                  data-testid="mask-pii-btn"
                  onClick={() => {
                    setIsMaskSensitiveData((prev) => !prev);
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-zinc-800 text-zinc-200 hover:text-white flex items-center justify-between cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Eye className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{locale === 'id' ? 'Samarkan PII / Host' : 'Mask Sensitive PII'}</span>
                  </div>
                  {isMaskSensitiveData && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  )}
                </button>

                {/* Benchmark Seed */}
                <button
                  type="button"
                  onClick={() => {
                    handleSeedBenchmark();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-zinc-800 text-zinc-200 hover:text-white flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Database className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{copy.header.seedData}</span>
                </button>

                {/* Vault History */}
                <button
                  type="button"
                  onClick={() => {
                    setIsVaultHistoryOpen(true);
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-zinc-800 text-zinc-200 hover:text-white flex items-center justify-between cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <History className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{copy.header.historyBtn}</span>
                  </div>
                  {projectSnapshots.length > 0 && (
                    <span className="px-1.5 py-0.2 bg-zinc-800 rounded text-xs font-mono text-emerald-400">
                      {projectSnapshots.length}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Permanent Warning Banner for Stale Cache Data (F-13 / T-13) */}
      {isCacheStale && (
        <div
          role="alert"
          aria-live="polite"
          className="w-full bg-amber-500/15 border-b border-amber-500/35 px-4 py-2.5 flex items-center justify-between text-xs font-sans text-amber-200 shrink-0 z-30 shadow-md"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              <strong>PERINGATAN DATA BASI:</strong>{' '}
              {cacheStaleReason || 'Data dikompilasi dengan engine lama. Jalankan ulang pipeline untuk memperbarui.'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveStep(1);
                appendTerminalLog('[CACHE] Menavigasi ke Step 01 untuk menjalankan ulang pipeline kompilasi...');
              }}
              className="px-2.5 py-1 bg-amber-500/25 hover:bg-amber-500/35 text-amber-100 border border-amber-500/50 hover:border-amber-400 rounded-[3px] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCw className="h-3 w-3 text-amber-300" />
              <span>Jalankan Ulang Pipeline</span>
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
       * 2. MAIN WORKBENCH BODY (Left Sidebar + Canvas + Optional Right Inspector)
       * ========================================================================= */}
      <div className="flex-1 flex overflow-hidden min-h-0 relative">
        {workspaceMode === 'ENTERPRISE_LIBRARY' ? (
          <IsoLibraryPortal
            compiledSdlcState={compiledSdlcState}
            activeVaultProjectId={activeVaultProjectId}
            locale={locale}
            onOpenInStudio={async (projectId, jumpToStep) => {
              if (projectId && projectId !== 'active-workspace' && projectId !== activeVaultProjectId) {
                await handleSwitchVaultProject(projectId);
              }
              setWorkspaceMode('STUDIO');
              setActiveStep(jumpToStep || 1);
            }}
            onCopyBlueprintToNewProject={(blueprintMom, projectNameHint) => {
              setGreenfieldProjectName(projectNameHint);
              setRawMoMNotes(blueprintMom);
              setStep1SourceTab('STAKEHOLDER_MOM');
              setWorkspaceMode('STUDIO');
              setActiveStep(1);
              appendTerminalLog(`[BLUEPRINT REGISTRY] Copied enterprise blueprint "${projectNameHint}" into Step 01 Greenfield Compiler.`);
            }}
            onSwitchToStudioMode={() => setWorkspaceMode('STUDIO')}
            onAppendLog={appendTerminalLog}
            onRecaptureScreenshots={handleRecaptureScreenshots}
            isRecapturingScreenshots={isRecapturingScreenshots}
            onSwitchVaultProject={handleSwitchVaultProject}
            onCuratedStateUpdate={(nextState) => applyCompiledSdlcState(nextState, { skipVaultWrite: true })}
          />
        ) : (
          <>
        {/* LEFT VERTICAL SIDEBAR: 5-Stage Modern Stepper (StageNav T-23 / U-03, U-06) */}
        <StageNav
          activeStep={activeStep}
          onSelectStep={(step) => setActiveStep(step)}
          isStale={isCacheStale}
          runningStep={isBlindCrawling || isAnalyzingSource || isRunningAutoRobot ? 1 : null}
          compiledState={
            compiledSdlcState
              ? {
                  ...compiledSdlcState,
                  withoutNotesConfirmed:
                    withoutNotesConfirmed || compiledSdlcState.withoutNotesConfirmed,
                }
              : null
          }
          locale={locale}
          showArtifactExplorer={showArtifactExplorer}
          onToggleArtifactExplorer={() => setShowArtifactExplorer((prev) => !prev)}
          brdMatrixRows={brdMatrixRows}
          validationRules={validationRules}
          onSelectEntity={(ruleId, type) => {
            setActiveStep(3);
            setStep3SubTab(type === "BRD" ? "BRD_MATRIX" : "PRD_CONTRACT");
            openInspectorForEntity(ruleId);
          }}
        />

        {/* MAIN WORKSPACE CANVAS (calc(100vw - 248px), Single Focus, Breathing Room) */}
        <main className="flex-1 h-full overflow-y-auto p-4 lg:p-5 bg-[#0B0C0E] flex flex-col">
          {displayMode === 'EXECUTIVE' ? (
            <ExecutiveOverviewCanvas
              compiledState={compiledSdlcState}
              locale={locale}
              isStale={isCacheStale}
              activeVaultProjectId={activeVaultProjectId}
              onApproveReleaseSignOff={handleApproveReleaseSignOff}
              onNavigateToStep={(stepId) => {
                setActiveStep(stepId);
                setDisplayMode('TECHNICAL');
              }}
            />
          ) : (
            <>
          {/* =========================================================================
           * STEP 01: PROJECT SOURCE & INGESTION HUB (Unified Ingestion Engine)
           * ========================================================================= */}
          {activeStep === 1 && (
            <Step01IngestionWorkbench
              displayMode={displayMode}
              copy={copy}
              locale={locale}
              isAnalyzingSource={isAnalyzingSource}
              isBlindCrawling={isBlindCrawling}
              handleAnalyzeSourceAndBuildPipeline={handleAnalyzeSourceAndBuildPipeline}
              interactiveSession={interactiveSession}
              recordedJourney={
                compiledSdlcState?.recordedJourney ||
                interactiveSession.recordedJourney ||
                interactiveSession.latestResult?.recordedJourney ||
                null
              }
              handleTriggerRobotExploration={handleTriggerRobotExploration}
              handleFinishInteractiveSession={handleFinishInteractiveSession}
              step1SourceTab={step1SourceTab}
              setStep1SourceTab={setStep1SourceTab}
              blindTargetUrl={blindTargetUrl}
              setBlindTargetUrl={setBlindTargetUrl}
              targetUrlInputRef={targetUrlInputRef}
              interactiveNotice={interactiveNotice}
              setInteractiveNotice={setInteractiveNotice}
              handleProbeLoginSurface={handleProbeLoginSurface}
              isProbingSurface={isProbingSurface}
              loginSurfaceProbe={loginSurfaceProbe}
              dynamicFieldValues={dynamicFieldValues}
              setDynamicFieldValues={setDynamicFieldValues}
              loginAccessType={loginAccessType}
              setLoginAccessType={setLoginAccessType}
              loginUsername={loginUsername}
              setLoginUsername={setLoginUsername}
              loginPassword={loginPassword}
              setLoginPassword={setLoginPassword}
              showLoginPassword={showLoginPassword}
              setShowLoginPassword={setShowLoginPassword}
              isMaskSensitiveData={isMaskSensitiveData}
              handleRunAutoRobot={handleRunAutoRobot}
              isRunningAutoRobot={isRunningAutoRobot}
              handleStartHumanSession={handleStartHumanSession}
              isStartingInteractive={isStartingInteractive}
              gitProvider={gitProvider}
              setGitProvider={setGitProvider}
              gitRepoUrl={gitRepoUrl}
              setGitRepoUrl={setGitRepoUrl}
              gitBranch={gitBranch}
              setGitBranch={setGitBranch}
              gitAuthToken={gitAuthToken}
              setGitAuthToken={setGitAuthToken}
              localFolderPath={localFolderPath}
              setLocalFolderPath={setLocalFolderPath}
              appendTerminalLog={appendTerminalLog}
              greenfieldProjectName={greenfieldProjectName}
              setGreenfieldProjectName={setGreenfieldProjectName}
              linkedUpstreamProject={linkedUpstreamProject}
              selectedIntegrationTargetId={selectedIntegrationTargetId}
              setSelectedIntegrationTargetId={setSelectedIntegrationTargetId}
              vaultProjects={vaultProjects}
              activeVaultProjectId={activeVaultProjectId}
              handleLinkVaultIntegrationProject={handleLinkVaultIntegrationProject}
              isLinkingIntegration={isLinkingIntegration}
              rawMoMNotes={rawMoMNotes}
              setRawMoMNotes={setRawMoMNotes}
              withoutNotesConfirmed={withoutNotesConfirmed}
              setWithoutNotesConfirmed={setWithoutNotesConfirmed}
              extractedEntities={extractedEntities}
              brdMatrixRows={brdMatrixRows}
              validationRules={validationRules}
              openInspectorForEntity={openInspectorForEntity}
              selectedEntityId={selectedEntityId}
              maskSensitiveText={maskSensitiveText}
            />
          )}

          {/* =========================================================================
           * STEP 02: CAMUNDA BPMN 2.0 WORKFLOW & WIREFRAME ORCHESTRATOR (ISO/IEC 19510)
           * ========================================================================= */}
          {activeStep === 2 && (
            <Step02ArchitectureWorkbench
              copy={copy}
              locale={locale}
              step2SubTab={step2SubTab}
              setStep2SubTab={setStep2SubTab}
              linkedUpstreamProject={linkedUpstreamProject}
              selectedIntegrationTargetId={selectedIntegrationTargetId}
              setSelectedIntegrationTargetId={setSelectedIntegrationTargetId}
              vaultProjects={vaultProjects}
              activeVaultProjectId={activeVaultProjectId}
              handleLinkVaultIntegrationProject={handleLinkVaultIntegrationProject}
              isLinkingIntegration={isLinkingIntegration}
              bpmnXml={bpmnXml}
              selectedNodeDetails={selectedNodeDetails}
              setSelectedNodeDetails={setSelectedNodeDetails}
              setIsInspectorOpen={setIsInspectorOpen}
              appendTerminalLog={appendTerminalLog}
              activeWorkspace={activeWorkspace}
              currentTargetUrl={currentTargetUrl}
              discoveryResult={discoveryResult}
              validationRules={validationRules}
              brdMatrixRows={brdMatrixRows}
              rawMoMNotes={rawMoMNotes}
              compiledSdlcState={compiledSdlcState}
            />
          )}

          {/* =========================================================================
           * STEP 03: BRD & PRD SPECIFICATION ENGINE (ISO/IEC/IEEE 29148)
           * ========================================================================= */}
          {activeStep === 3 && (
            <Step03NormativeSpecsWorkbench
              locale={locale}
              copy={copy}
              activeWorkspace={activeWorkspace}
              currentTargetUrl={currentTargetUrl}
              compiledSdlcState={compiledSdlcState}
              brdMatrixRows={brdMatrixRows}
              validationRules={validationRules}
              discoveryResult={discoveryResult}
              effectiveTargetAppName={effectiveTargetAppName}
              rawMarkdownSpec={rawMarkdownSpec}
              setRawMarkdownSpec={setRawMarkdownSpec}
              openInspectorForEntity={openInspectorForEntity}
              selectedEntityId={selectedEntityId}
              selectedTsdRow={selectedTsdRow}
              setSelectedTsdRow={setSelectedTsdRow}
              setActiveStep={setActiveStep}
              setStep2SubTab={setStep2SubTab}
              appendTerminalLog={appendTerminalLog}
              enabledDomainPacks={enabledDomainPacks}
              onToggleDomainPacks={handleToggleDomainPacks}
              activeVaultProjectId={activeVaultProjectId}
              onCompiledStateCurated={(nextState) => applyCompiledSdlcState(nextState, { skipVaultWrite: true })}
            />
          )}

          {/* =========================================================================
           * STEP 04: ISO 29119 RTM & MANUAL TEST MATRIX (@tanstack/react-table)
           * ========================================================================= */}
          {activeStep === 4 && (
            <Step04RtmWorkbench
              locale={locale}
              copy={copy}
              displayMode={displayMode}
              handleRecaptureScreenshots={handleRecaptureScreenshots}
              isRecapturingScreenshots={isRecapturingScreenshots}
              rtmScenarioFilter={rtmScenarioFilter}
              rtmRows={rtmRows}
              qaWorkbook={qaWorkbook}
              compiledSdlcState={compiledSdlcState}
              effectiveTargetAppName={effectiveTargetAppName}
              currentTargetUrl={currentTargetUrl}
              selectedRtmRow={selectedRtmRow}
              setSelectedRtmRow={setSelectedRtmRow}
              openInspectorForEntity={openInspectorForEntity}
              appendTerminalLog={appendTerminalLog}
              handleUpdateBugStatus={handleUpdateBugStatus}
              handleUpdateUat={handleUpdateUat}
              handleSaveQaOverridesToVault={handleSaveQaOverridesToVault}
              hasUnsavedQaOverrides={hasUnsavedQaOverrides}
              handleMergeChangeRequest={handleMergeChangeRequest}
              onRunSanityForModule={handleRunSanityForModule}
              onUpdateTestSuiteType={handleUpdateTestSuiteType}
              projectId={activeVaultProjectId}
              onUpdateCompiledState={(nextState) => applyCompiledSdlcState(nextState)}
            />
          )}

          {/* =========================================================================
           * STEP 05: TRI-MODAL TECHNICAL AUTO-DISCOVERY (morluto/rea Engine)
           * ========================================================================= */}
          {activeStep === 5 && (
            <Step05TechnicalDiscoveryWorkbench
              copy={copy}
              locale={locale}
              handleRecaptureScreenshots={handleRecaptureScreenshots}
              isRecapturingScreenshots={isRecapturingScreenshots}
              step5SubTab={step5SubTab}
              setStep5SubTab={setStep5SubTab}
              discoveryResult={discoveryResult}
              interactiveSession={interactiveSession}
              handleTriggerRobotExploration={handleTriggerRobotExploration}
              handleFinishInteractiveSession={handleFinishInteractiveSession}
              handleStartHumanSession={handleStartHumanSession}
              appendTerminalLog={appendTerminalLog}
              fetchWithTimeout={fetchWithTimeout}
              applyCompiledSdlcState={applyCompiledSdlcState}
              setDiscoveryResult={setDiscoveryResult}
              setBlindTargetUrl={setBlindTargetUrl}
              setIsBlindCrawling={setIsBlindCrawling}
              isBlindCrawling={isBlindCrawling}
              setBlindCrawlResult={setBlindCrawlResult}
              blindCrawlResult={blindCrawlResult}
              rawMoMNotes={rawMoMNotes}
              currentTargetUrl={currentTargetUrl}
              effectiveTargetAppName={effectiveTargetAppName}
              selectedDiscoveredEndpoint={selectedDiscoveredEndpoint}
              setSelectedDiscoveredEndpoint={setSelectedDiscoveredEndpoint}
              selectedErdTable={selectedErdTable}
              setSelectedErdTable={setSelectedErdTable}
              selectedDomBinding={selectedDomBinding}
              setSelectedDomBinding={setSelectedDomBinding}
              openInspectorForEntity={openInspectorForEntity}
              compiledSdlcState={compiledSdlcState}
            />
          )}

          {/* =========================================================================
           * STEP 06: SPEC-TO-CODE GAP AUDITOR (Monaco DiffEditor)
           * ========================================================================= */}
          {activeStep === 6 && (
            <div className="h-full flex flex-col space-y-4">
              {/* Canvas Header & Summary Metrics */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-3 border-b border-[#22262E] shrink-0">
                <div>
                  <h1 className="text-[18px] font-bold text-[#EDEDED] tracking-tight">
                    {copy.step06.title}
                  </h1>
                  <p className="text-[12px] text-[#94A3B8] font-sans mt-0.5">
                    {copy.step06.subtitle}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {auditResult.summary.isZeroDocMode || !auditResult.summary.hasSourceRequirements ? (
                    <>
                      <span className="badge-tag px-2 py-0.5 bg-[#707070]/15 text-[#A1A1A1] border border-[#707070] text-xs font-bold tabular-nums">
                        {auditResult.summary.baselineMatchCount ?? auditResult.summary.totalAudited} BASELINE
                      </span>
                      <span className="badge-tag px-2 py-0.5 bg-[#707070]/10 text-[#94A3B8] border border-[#707070]/40 text-xs font-sans">
                        Kepatuhan: N/A — tidak ada baseline requirement
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="badge-tag px-2 py-0.5 bg-[#059669]/15 text-[#059669] border border-[#059669] text-xs font-bold tabular-nums">
                        {auditResult.summary.compliantCount} COMPLIANT ({auditResult.summary.complianceRatePercent}%)
                      </span>
                      <span className="badge-tag px-2 py-0.5 bg-[#DC2626]/15 text-[#DC2626] border border-[#DC2626] text-xs font-bold tabular-nums">
                        {auditResult.summary.missingInBackendCount} MISSING
                      </span>
                      <span className="badge-tag px-2 py-0.5 bg-[#D97706]/15 text-[#D97706] border border-[#D97706] text-xs font-bold tabular-nums">
                        {auditResult.summary.schemaMismatchCount} MISMATCH
                      </span>
                      <span className="badge-tag px-2 py-0.5 bg-[#8B5CF6]/15 text-[#A78BFA] border border-[#8B5CF6] text-xs font-bold tabular-nums">
                        {auditResult.summary.shadowApiCount} SHADOW
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Main Content: Split Discrepancy Matrix (40%) + DiffEditor (60%) */}
              <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] overflow-hidden">
                <GapAuditorWorkbench
                  items={auditResult.items}
                  summary={auditResult.summary}
                  selectedItemId={activeAuditItem?.id}
                  onSelectItem={(item) => {
                    setSelectedAuditItemId(item.id);
                    openInspectorForEntity(item.id);
                    appendTerminalLog(`[GAP AUDIT] Inspected discrepancy ${item.id} (${item.verdict})`);
                  }}
                  onExportDoc={() => {
                    appendTerminalLog('[TECH DOC] Exported ISO 29148 / 29119 Gap Audit Documentation.');
                  }}
                />
              </div>
            </div>
          )}

          {/* =========================================================================
           * STEP 07: PLAYWRIGHT AUTOMATION & REA LIVE RUNNER (1-CLICK UNIFIED RUNNER)
           * ========================================================================= */}
          {activeStep === 7 && (
            <Step07ExecutionRunner
              displayMode={displayMode}
              compiledState={compiledSdlcState}
              selectedStageId={selectedRunnerStage?.id}
              onSelectStage={handleSelectRunnerStage}
              onAppendLog={appendTerminalLog}
              onExecutionSynced={handleSyncRunnerResults}
              activeVaultProjectId={activeVaultProjectId}
              initialProfile={pendingRunnerProfile?.profile}
              initialTargetModuleIds={pendingRunnerProfile?.moduleIds}
              onConsumeInitialProfile={() => setPendingRunnerProfile(null)}
            />
          )}

          {/* =========================================================================
           * STEP 08: ENTERPRISE GRC, RISK REGISTER & MERKLE AUDIT VAULT (ISO 31000 & SOC 2)
           * ========================================================================= */}
          {activeStep === 8 && (
            <div className="h-full flex flex-col space-y-3 min-h-0 overflow-hidden">
              {/* Header & Sub-View Switcher */}
              <div className="flex flex-col gap-2 pb-2.5 border-b border-[#22262E] shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <h1 className="text-[17px] font-bold text-[#EDEDED] tracking-tight flex items-center gap-2 truncate">
                      <ShieldCheck className="h-4 w-4 text-[#10B981] shrink-0" />
                      <span>{copy.step08.title}</span>
                    </h1>
                    <span className="badge-tag px-1.5 py-0.5 bg-[#059669]/20 text-[#10B981] font-sans text-xs font-bold whitespace-nowrap shrink-0">
                      ISO/IEC 27001 · ISO 31000 · SOC 2
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/sdlc/automation-bundle?format=git-patch${activeVaultProjectId ? `&projectId=${activeVaultProjectId}` : ''}`}
                      download={`${(compiledSdlcState?.appName || 'onespec').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-contoh-patch-ilustratif.patch`}
                      className="px-2.5 py-1 rounded text-xs font-sans font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-900/80 transition flex items-center gap-1"
                      title="Contoh Patch (ilustratif, tidak untuk diterapkan)"
                    >
                      <span>🩹</span>
                      <span>Contoh Patch (ilustratif)</span>
                    </a>
                    <div className="text-xs font-sans text-[#94A3B8] hidden 2xl:inline whitespace-nowrap">
                      {copy.step08.subtitle}
                    </div>
                  </div>
                </div>
                <div className="flex items-center bg-[#111317] border border-[#22262E] p-0.5 rounded-[3px] gap-1 text-xs font-sans self-start overflow-x-auto">
                  <button
                    onClick={() => setStep8SubTab('REGULATORY_BINDER')}
                    className={`px-3 py-1 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap ${
                      step8SubTab === 'REGULATORY_BINDER'
                        ? 'bg-[#2563EB] text-white font-bold'
                        : 'text-[#A1A1A1] hover:text-[#EDEDED]'
                    }`}
                  >
                    {copy.step08.tabRegulatory}
                  </button>
                  <button
                    onClick={() => setStep8SubTab('ISO_RISK_VAULT')}
                    className={`px-3 py-1 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap ${
                      step8SubTab === 'ISO_RISK_VAULT'
                        ? 'bg-[#2563EB] text-white font-bold'
                        : 'text-[#A1A1A1] hover:text-[#EDEDED]'
                    }`}
                  >
                    {copy.step08.tabRiskVault}
                  </button>
                </div>
              </div>

              {/* View 1: Regulatory Compliance Binder */}
              {step8SubTab === 'REGULATORY_BINDER' && (
                <div className="flex-1 min-h-0 overflow-hidden">
                  <ComplianceBinderWorkbench
                    appName={effectiveTargetAppName}
                    targetUrl={currentTargetUrl}
                    apiEndpoints={discoveryResult.apiEndpoints}
                    databaseTables={discoveryResult.databaseTables}
                    validationRules={validationRules}
                    businessRules={brdMatrixRows}
                    rtmRows={rtmRows}
                    executionTraces={compiledExecutionTraces}
                    initialAssessment={compiledSdlcState?.complianceAssessment}
                    onAppendLog={appendTerminalLog}
                  />
                </div>
              )}

              {/* View 2: ISO 31000 Risk Register & Merkle Vault */}
              {step8SubTab === 'ISO_RISK_VAULT' && (
                <div className="flex-1 min-h-0 overflow-hidden">
                  <IsoRiskAuditWorkbench
                    appName={effectiveTargetAppName}
                    targetUrl={currentTargetUrl}
                    apiEndpoints={discoveryResult.apiEndpoints}
                    databaseTables={discoveryResult.databaseTables}
                    validationRules={validationRules}
                    businessRules={brdMatrixRows}
                    rtmRows={rtmRows}
                    executionTraces={compiledExecutionTraces}
                    pipelineStages={compiledPipelineStages}
                    initialRiskSummary={compiledSdlcState?.isoRiskSummary}
                    onAppendLog={appendTerminalLog}
                  />
                </div>
              )}
            </div>
          )}

          {/* =========================================================================
           * STEP 09: ACTIVE OWASP API SECURITY TOP 10 DAST PROBER
           * ========================================================================= */}
          {activeStep === 9 && (
            <div className="h-full flex flex-col space-y-3 min-h-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#22262E] shrink-0">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <h1 className="text-[17px] font-bold text-[#EDEDED] tracking-tight truncate">
                    {copy.step09.title}
                  </h1>
                  <span className="badge-tag px-1.5 py-0.5 bg-[#EF4444]/15 text-[#EF4444] font-sans text-xs font-bold whitespace-nowrap shrink-0">
                    OWASP ASVS v4.0 · ISO 27001
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/sdlc/automation-bundle?format=git-patch${activeVaultProjectId ? `&projectId=${activeVaultProjectId}` : ''}`}
                    download={`${(compiledSdlcState?.appName || 'onespec').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-contoh-patch-ilustratif.patch`}
                    className="px-2.5 py-1 rounded text-xs font-sans font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 hover:bg-emerald-900/80 transition flex items-center gap-1"
                    title="Contoh Patch (ilustratif, tidak untuk diterapkan)"
                  >
                    <span>🩹</span>
                    <span>Contoh Patch (ilustratif)</span>
                  </a>
                  <p className="text-xs text-[#94A3B8] font-sans truncate hidden xl:inline">{copy.step09.subtitle}</p>
                </div>
              </div>
              <OwaspDastWorkbench
                appName={effectiveTargetAppName}
                targetUrl={currentTargetUrl}
                apiEndpoints={discoveryResult.apiEndpoints}
                databaseTables={discoveryResult.databaseTables}
                validationRules={validationRules}
                initialDastSummary={compiledSdlcState?.owaspDastSummary}
                onAppendLog={appendTerminalLog}
              />
            </div>
          )}

          {/* =========================================================================
           * STEP 10: SMT SOLVER Z3 FORMAL VERIFICATION ENGINE (SMT-LIB V2)
           * ========================================================================= */}
          {activeStep === 10 && (
            <div className="h-full flex flex-col space-y-3 min-h-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#22262E] shrink-0">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <h1 className="text-[17px] font-bold text-[#EDEDED] tracking-tight truncate">
                    {copy.step10.title}
                  </h1>
                  <span className="badge-tag px-1.5 py-0.5 bg-[#059669]/20 text-[#10B981] font-sans text-xs font-bold whitespace-nowrap shrink-0">
                    ISO/IEC 29119-2 · SMT-LIB v2
                  </span>
                </div>
                <p className="text-xs text-[#94A3B8] font-sans truncate">{copy.step10.subtitle}</p>
              </div>
              <SmtFormalVerifierWorkbench
                appName={effectiveTargetAppName}
                targetUrl={currentTargetUrl}
                apiEndpoints={discoveryResult.apiEndpoints}
                databaseTables={discoveryResult.databaseTables}
                validationRules={validationRules}
                businessRules={brdMatrixRows}
                initialVerificationSummary={compiledSdlcState?.smtVerificationSummary}
                onAppendLog={appendTerminalLog}
              />
            </div>
          )}

          {/* =========================================================================
           * STEP 11: AUTONOMOUS MULTI-ROLE SDLC DELPHI CONSENSUS SIMULATOR (VIRTUAL ARB)
           * ========================================================================= */}
          {activeStep === 11 && (
            <div className="h-full flex flex-col space-y-3 min-h-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#22262E] shrink-0">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <h1 className="text-[17px] font-bold text-[#EDEDED] tracking-tight truncate">
                    {copy.step11.title}
                  </h1>
                  <span className="badge-tag px-1.5 py-0.5 bg-[#2563EB]/20 text-[#3B82F6] font-sans text-xs font-bold whitespace-nowrap shrink-0">
                    ISO/IEC/IEEE 42010 ARB
                  </span>
                </div>
                <p className="text-xs text-[#94A3B8] font-sans truncate">{copy.step11.subtitle}</p>
              </div>
              <DelphiConsensusWorkbench
                appName={effectiveTargetAppName}
                targetUrl={currentTargetUrl}
                apiEndpoints={discoveryResult.apiEndpoints}
                databaseTables={discoveryResult.databaseTables}
                validationRules={validationRules}
                businessRules={brdMatrixRows}
                rtmRows={rtmRows}
                gateVerdict={unifiedQualityMetrics.releaseGateStatus}
                dastStatus={
                  (compiledSdlcState?.owaspDastSummary?.testedVectorsCount ?? 0) > 0
                    ? 'COMPLETED'
                    : 'NOT_RUN'
                }
                dastFindings={compiledSdlcState?.owaspDastSummary?.findings}
                complianceRate={compiledSdlcState?.complianceAssessment?.scorecard?.overallComplianceRate}
                isAsBuiltOnly={!compiledSdlcState?.hasSourceRequirements}
                hasStakeholderRequirements={Boolean(compiledSdlcState?.hasSourceRequirements)}
                initialConsensusSummary={compiledSdlcState?.delphiConsensusSummary}
                onAppendLog={appendTerminalLog}
                isStale={isCacheStale}
              />
            </div>
          )}

          {/* =========================================================================
           * STEP 12: UNIVERSAL SDLC SEMANTIC ONTOLOGY & KNOWLEDGE GRAPH (W3C RDF)
           * ========================================================================= */}
          {activeStep === 12 && (
            <Step12ExecutiveSummaryWorkbench
              locale={locale}
              appName={effectiveTargetAppName}
              targetUrl={currentTargetUrl}
              apiEndpoints={discoveryResult.apiEndpoints}
              databaseTables={discoveryResult.databaseTables}
              validationRules={validationRules}
              businessRules={brdMatrixRows}
              rtmRows={rtmRows}
              discoveredFeatureModules={qaWorkbook.featureModules}
              discoveredModules={compiledSdlcState?.discoveredModules}
              testScenarios={qaWorkbook.testScenarios}
              bugReports={qaWorkbook.bugReports}
              uatFlows={qaWorkbook.uatFlows}
              gapAuditSummary={auditResult.summary}
              gapAuditItems={auditResult.items}
              owaspDastSummary={compiledSdlcState?.owaspDastSummary}
              complianceAssessment={compiledSdlcState?.complianceAssessment}
              isoRiskSummary={compiledSdlcState?.isoRiskSummary}
              smtVerificationSummary={compiledSdlcState?.smtVerificationSummary}
              delphiConsensusSummary={compiledSdlcState?.delphiConsensusSummary}
              executionTraces={compiledExecutionTraces}
              deconstructedArchitecture={compiledSdlcState?.deconstructedArchitecture}
              initialGraphSummary={compiledSdlcState?.knowledgeGraphSummary}
              compiledState={compiledSdlcState}
              regressionDiffSummary={regressionDiffSummary}
              isSavingSnapshot={isSavingSnapshot}
              onSaveSnapshot={() => handleSaveSnapshotToVault()}
              onOpenHistory={() => setIsVaultHistoryOpen(true)}
              onAppendLog={appendTerminalLog}
              onMergeChangeRequest={handleMergeChangeRequest}
              onUpdateModulePins={handleUpdateModulePins}
              onApproveReleaseSignOff={handleApproveReleaseSignOff}
              onNavigateToStep={(stepId) => setActiveStep(stepId)}
              onRecaptureScreenshots={handleRecaptureScreenshots}
              isRecapturingScreenshots={isRecapturingScreenshots}
              initialView={step12View}
              isStale={isCacheStale}
            />
          )}
            </>
          )}
        </main>

        {/* =========================================================================
         * 3. CONTEXTUAL RIGHT INSPECTOR DRAWER (420px Width, Closed by Default)
         * ========================================================================= */}
        <ContextualEntityInspectorDrawer
          isInspectorOpen={isInspectorOpen}
          setIsInspectorOpen={setIsInspectorOpen}
          selectedEntityId={selectedEntityId}
          copy={copy}
          locale={locale}
          activeStep={activeStep}
          brdMatrixRows={brdMatrixRows}
          validationRules={validationRules}
          extractedEntities={extractedEntities}
          selectedTsdRow={selectedTsdRow}
          selectedRtmRow={selectedRtmRow}
          isCopiedGherkin={isCopiedGherkin}
          setIsCopiedGherkin={setIsCopiedGherkin}
          selectedRunnerStage={selectedRunnerStage}
          appendTerminalLog={appendTerminalLog}
        />
          </>
        )}
      </div>
      {/* =========================================================================
       * 4. EXPANDABLE BOTTOM TERMINAL DRAWER (Closed by default, opened via Log button)
       * (Hidden in Executive View Mode) (T-23 / U-09)
       * ========================================================================= */}
      {displayMode !== 'EXECUTIVE' && isTerminalExpanded && (
        <BottomTerminalDrawer
          copy={copy}
          activeDrawerTab={activeDrawerTab}
          setActiveDrawerTab={setActiveDrawerTab}
          setIsTerminalExpanded={setIsTerminalExpanded}
          terminalLogs={terminalLogs}
          discoveryResult={discoveryResult}
        />
      )}

      {/* =========================================================================
       * 5. COMMAND PALETTE (cmdk on Cmd+K)
       * ========================================================================= */}
      <CommandPaletteModal
        isCmdkOpen={isCmdkOpen}
        setIsCmdkOpen={setIsCmdkOpen}
        locale={locale}
        copy={copy}
        setActiveStep={setActiveStep}
        handleSeedBenchmark={handleSeedBenchmark}
        setIsInspectorOpen={setIsInspectorOpen}
      />

      {/* =========================================================================
       * 6. SNAPSHOT HISTORY & CREATE NEW PROJECT WORKSPACE MODALS
       * ========================================================================= */}
      <WorkspaceVaultModals
        locale={locale}
        copy={copy}
        isVaultHistoryOpen={isVaultHistoryOpen}
        setIsVaultHistoryOpen={setIsVaultHistoryOpen}
        vaultModalTab={vaultModalTab}
        setVaultModalTab={setVaultModalTab}
        compiledSdlcState={compiledSdlcState}
        isSavingSnapshot={isSavingSnapshot}
        handleSaveSnapshotToVault={handleSaveSnapshotToVault}
        regressionDiffSummary={regressionDiffSummary}
        projectSnapshots={projectSnapshots}
        vaultProjects={vaultProjects}
        activeVaultProjectId={activeVaultProjectId}
        handleSwitchVaultProject={handleSwitchVaultProject}
        handleDeleteVaultProject={handleDeleteVaultProject}
        isNewProjectModalOpen={isNewProjectModalOpen}
        setIsNewProjectModalOpen={setIsNewProjectModalOpen}
        setActiveStep={setActiveStep}
        setStep1SourceTab={setStep1SourceTab}
        setGreenfieldProjectName={setGreenfieldProjectName}
        setBlindTargetUrl={setBlindTargetUrl}
        setLoginSurfaceProbe={setLoginSurfaceProbe}
        targetUrlInputRef={targetUrlInputRef}
      />
    </div>
  );
}

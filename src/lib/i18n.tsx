'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

export type StudioLocale = 'en' | 'id';

export interface StudioCopy {
  header: {
    workspaceLabel: string;
    phase1: string;
    phase2: string;
    phase3: string;
    phase4: string;
    seedData: string;
    cmdkTooltip: string;
    localeTooltip: string;
    newProjectBtn: string;
    historyBtn: string;
  };
  vault: {
    modalTitle: string;
    modalSubtitle: string;
    snapshotsTab: string;
    projectsTab: string;
    saveSnapshotNow: string;
    diffTitle: string;
    passRateDelta: string;
    newModules: string;
    removedModules: string;
    newApis: string;
    newBugs: string;
    bugsResolved: string;
    noPriorSnapshot: string;
    loadProject: string;
    deleteProject: string;
    createNewModalTitle: string;
    createNewDesc: string;
    startFromZeroBtn: string;
    startFromUrlBtn: string;
    startFromGitBtn: string;
    startFromZipBtn: string;
    close: string;
  };
  nav: {
    group1: string;
    group2: string;
    group3: string;
    group4: string;
    stages: {
      s1: string;
      s2: string;
      s3: string;
      s4: string;
      s5: string;
    };
    stepStatus: {
      notRun: string;
      running: string;
      completed: string;
      partial: string;
      stale: string;
      blocked: string;
    };
    artifactExplorer: string;
    businessRulesLabel: string;
    validationRulesLabel: string;
    steps: Array<{ step: number; label: string; title: string }>;
  };
  executiveView: {
    title: string;
    subtitle: string;
    gateTitle: string;
    coverageTitle: string;
    risksTitle: string;
    decisionsTitle: string;
    exportTitle: string;
  };
  inspector: {
    title: string;
    closeTitle: string;
    manualSpecHeader: string;
    objective: string;
    preconditions: string;
    executionSteps: string;
    expected3Layer: string;
    actualLiveResult: string;
    gherkinTitle: string;
    copyGherkin: string;
    copied: string;
  };
  terminal: {
    tabConsole: string;
    tabAst: string;
    tabStream: string;
    expand: string;
    collapse: string;
  };
  step01: {
    title: string;
    subtitle: string;
    primaryCta: string;
    primaryCtaBusy: string;
    tabWebUrl: string;
    tabGitRepo: string;
    tabZipFolder: string;
    tabNotes: string;
    scannerTitle: string;
    scannerHint: string;
    targetUrlLabel: string;
    scanBtn: string;
    scanBtnBusy: string;
    detectedSurface: string;
    publicPageBanner: string;
    selectPrefix: string;
    enterPrefix: string;
    modeATitle: string;
    modeADesc: string;
    modeABtn: string;
    modeABtnBusy: string;
    modeBTitle: string;
    modeBDesc: string;
    modeBBtn: string;
    modeBBtnBusy: string;
    liveSessionTitle: string;
    liveSessionExploring: string;
    liveSessionPassive: string;
    autoTraverseBtn: string;
    finishCompileBtn: string;
    safetyGuardLabel: string;
    safetySandbox: string;
    safetyProduction: string;
    offlineReplayTitle: string;
    offlineReplayDesc: string;
    offlineReplayToggle: string;
    offlineReplayActive: string;
    offlineReplayEndpointsReady: string;
    offlineReplayRecordedOn: string;
    sandboxMirrorTitle: string;
    sandboxMirrorSubtitle: string;
    sandboxMirrorEmpty: string;
    sandboxStartBtn: string;
    sandboxStopBtn: string;
    sandboxOpenBrowserBtn: string;
    sandboxUseAsTargetBtn: string;
    sandboxStatusRunning: string;
    sandboxStatusStopped: string;
    sandboxAssetsCount: string;
    sandboxApisCount: string;
    momCardTitle: string;
    activeScopeLabel: string;
    entitiesCardTitle: string;
    extractedBadge: string;
    colType: string;
    colId: string;
    colStatement: string;
    colExcerpt: string;
    entitiesTip: string;
    errTargetUrlScan: string;
    errTargetUrlAuto: string;
    errTargetUrlGuided: string;
    guidedActiveNotice: string;
    guidedFinishNotice: string;
    charsLabel: string;
    invariantsLabel: string;
    rulesUnit: string;
    contractsUnit: string;
    greenfieldNameLabel: string;
    greenfieldNamePlaceholder: string;
    greenfieldHint: string;
    discoverySummaryTitle: string;
    humanNotesTitle: string;
    uploadNotesBtn: string;
    humanNotesPlaceholder: string;
    withoutNotesConfirmLabel: string;
    journeyStepsLabel: string;
    journeyCardTitle: string;
    journeyStepsCountUnit: string;
    journeyApisCountUnit: string;
    journeyCopyPomBtn: string;
    journeyCopySpecBtn: string;
    journeyCopiedNotice: string;
    journeyTabUat: string;
    journeyTabPom: string;
    colJourneyStep: string;
    colJourneyAction: string;
    colJourneyInput: string;
    colJourneyExpected: string;
    colJourneyActual: string;
    colJourneyVerdict: string;
  };
  step02: {
    title: string;
    subtitle: string;
    tabOrchestrator: string;
    tabArchitecture: string;
    tabDfd: string;
    contractSimulator: string;
    simulateNominal: string;
    simulateRejection: string;
  };
  step03: {
    title: string;
    subtitle: string;
    tabBrd: string;
    tabBrdAsBuilt: string;
    brdExportDisabledNotice: string;
    exportBrdBtn: string;
    originStakeholderChip: string;
    originObservedChip: string;
    originTemplateChip: string;
    headerObservedBadge: string;
    headerTemplateBadge: string;
    domainPackToggleLabel: string;
    domainPackHelpText: string;
    domainPackListLabel: string;
    noObservedRulesNotice: string;
    tabPrd: string;
    tabTsd: string;
    tabRawIso: string;
    backToOrchestrator: string;
    colRuleId: string;
    colCategory: string;
    colStatement: string;
    colKpi: string;
    colSource: string;
    colValId: string;
    colStoryRef: string;
    colField: string;
    colConstraint: string;
    colHttpError: string;
    colUiError: string;
    scanCodebaseBtn: string;
    exportTsdBtn: string;
    exportSpecBtn: string;
  };
  step04: {
    title: string;
    subtitle: string;
    modulesLabel: string;
    allModules: string;
    searchPlaceholder: string;
    tabScenarios: string;
    tabCases: string;
    tabDefects: string;
    tabUat: string;
    exportCsv: string;
    exportFeature: string;
    exportMarkdown: string;
    exportDefectMd: string;
    exportDefectCsv: string;
    colScenarioId: string;
    colFeatureModule: string;
    colCategory: string;
    colScenarioCoverage: string;
    colLinkedTcs: string;
    colBugId: string;
    colSeverity: string;
    colDefectSteps: string;
    colExpectedActual: string;
    colEvidenceFix: string;
    noDefectsTitle: string;
    noDefectsDesc: string;
    noMatchingCases: string;
    uatJourneyHeader: string;
    uatCriteriaHeader: string;
    uatTesterNotes: string;
    footerHint: string;
    modulesStat: string;
    defectsStat: string;
    uatStakeholderSectionTitle: string;
    uatStakeholderSectionSub: string;
    uatAsBuiltSectionTitle: string;
    uatNoGherkinNotice: string;
    uatStatusReady: string;
    uatStatusBlocked: string;
    uatCopySpecBtn: string;
    uatCopiedSpecBtn: string;
    uatEnvSandbox: string;
    uatEnvProdReadOnly: string;
    uatShowSpecBtn: string;
    uatHideSpecBtn: string;
    uatMappedStepsLabel: string;
    uatBlockedReasonLabel: string;
    suiteFilterLabel: string;
    suiteAll: string;
    suiteSmoke: string;
    suiteSanity: string;
    suiteRegression: string;
    levelFilterLabel: string;
    levelAll: string;
    colSuite: string;
    runSanityModuleBtn: string;
    emptyScenariosTitle: string;
    emptyScenariosHint: string;
  };
  step05: {
    title: string;
    subtitle: string;
    tabApi: string;
    tabErd: string;
    tabDom: string;
    tabVault: string;
    modeAGit: string;
    modeBArchive: string;
    modeCStaging: string;
    executeDiscovery: string;
    launchGuided: string;
    authDbConfigBtn: string;
    errStagingUrl: string;
    targetApisLabel: string;
    thirdPartyApisLabel: string;
    blackBoxSourceLabel: string;
    enginesLabel: string;
    filterAllApis: string;
    filterTargetApis: string;
    filterThirdPartyApis: string;
  };
  step06: {
    title: string;
    subtitle: string;
    copyTechDoc: string;
    copied: string;
    exportReport: string;
    searchPlaceholder: string;
    rulesMapped: string;
    colAuditId: string;
    colVerdict: string;
    colRuleRef: string;
    colUserStory: string;
    colTargetEntity: string;
    colSeverity: string;
    colTitle: string;
  };
  step07: {
    title: string;
    subtitle: string;
    tabLiveTrace: string;
    tabScripts: string;
    tabCiCd: string;
    tabLiveStream: string;
    tabAiQa: string;
    tabAutomationScripts: string;
    tabEcosystemHub: string;
    executeFullSuite: string;
    patchReport: string;
    gatePass: string;
    gateFail: string;
    applyFix: string;
    runAll: string;
    runningE2e: string;
    runningLoad: string;
    runningAst: string;
    reportsLabel: string;
    exportHtml: string;
    exportMd: string;
    exportBundle: string;
    kpiFunctional: string;
    kpiVus: string;
    kpiThroughput: string;
    kpiLatency: string;
    kpiErrorRate: string;
    passedLabel: string;
    failedLabel: string;
    activeVusLabel: string;
    sloPass: string;
    sloFail: string;
    executionResultsTitle: string;
    executionCoverageLabel: string;
    levelColumn: string;
    levelSmoke: string;
    levelFunctional: string;
    levelNone: string;
    durationColumn: string;
    statusColumn: string;
    scenarioColumn: string;
    filterAll: string;
    filterPassed: string;
    filterNotRun: string;
    filterFailed: string;
    filterBottleneck: string;
    smokeOnlyNote: string;
    smokeActualDefault: string;
    notRunLabel: string;
    suggestionNotAppliedBadge: string;
    downloadSuggestionMd: string;
    noTraceRecorded: string;
    noQueryPlanRecorded: string;
    noClustersRecorded: string;
    noGuardrailsExecuted: string;
    ruleGroundingLabel: string;
    secretScanLabel: string;
    layoutDiffLabel: string;
    viewportDesktop: string;
    viewportTablet: string;
    viewportMobile: string;
    replayModeBanner: string;
    replayModeDesc: string;
    visualDiffPanelTitle: string;
    visualDiffBaselineCol: string;
    visualDiffCurrentCol: string;
    visualDiffOverlayCol: string;
    visualDiffPixelsLabel: string;
    visualTotalPixelsLabel: string;
    visualDimensionDeltaLabel: string;
    visualParityLabel: string;
    approveVisualBaselineBtn: string;
    approvingVisualBaselineBtn: string;
    visualBaselineApprovedLabel: string;
    visualNoDiffOverlayLabel: string;
    profileSmokeFast: string;
    profileSanityModule: string;
    profileFullRegression: string;
    runSmokeBtn: string;
    runSanityBtn: string;
    runRegressionBtn: string;
    targetModulesLabel: string;
    setAsBaselineBtn: string;
    baselineComparingLabel: string;
    noBaselineLabel: string;
    loadConfigBtn: string;
    empiricalInspectorTitle: string;
    empiricalInspectorEmpty: string;
    regressionDeltaTitle: string;
    deltaRegressed: string;
    deltaFixed: string;
    deltaStillFailing: string;
    deltaUnchanged: string;
    deltaColumn: string;
    suiteColumn: string;
    leaksFoundZero: string;
    leaksFoundCount: string;
    leakFoundSingular: string;
    leakFoundPlural: string;
    noFailuresLabel: string;
    preRunDiscoveryLabel: string;
    exportOnlyBtn: string;
    exportOnlyTooltipTemplate: string;
    exportOnlyTooltipDisconnected: string;
    clustersUnit: string;
    pomTabLabel: string;
    breakdownFunctionalPassed: string;
    breakdownSmokePassed: string;
    validationSyntaxOk: string;
    validationSyntaxFailed: string;
    validationTemplateUnvalidated: string;
    validationExecutedOk: string;
    validationExecutedFailed: string;
    validationNotRun: string;
    validationSyntaxWarning: string;
  };
  step08: {
    title: string;
    subtitle: string;
    tabRegulatory: string;
    tabRiskVault: string;
    complianceSubtitle: string;
    tabScorecard: string;
    tabEvidenceMatrix: string;
    tabSignedBinder: string;
    downloadBinder: string;
    riskTitleSuffix: string;
    tabHeatmap: string;
    tabSoc2: string;
    tabMerkle: string;
    tabAuditReport: string;
    exportBinder: string;
    sealTitle: string;
    sealTooltip: string;
    sealScopeTag: string;
  };
  step09: {
    title: string;
    subtitle: string;
    subtitleSuffix: string;
    tabMatrix: string;
    tabHeadersCors: string;
    tabReport: string;
    runProbe: string;
    probing: string;
    potentialImpactLabel: string;
    scopeNotice: string;
  };
  step10: {
    title: string;
    subtitle: string;
    subtitleSuffix: string;
    tabInvariants: string;
    tabSmtCode: string;
    tabSpecDoc: string;
    runProver: string;
    solving: string;
    exportSpec: string;
  };
  step11: {
    title: string;
    subtitle: string;
    subtitleSuffix: string;
    tabDebates: string;
    tabSeals: string;
    tabPacket: string;
    conveneArb: string;
    convening: string;
    exportPacket: string;
    verdictLabel: string;
  };
  step12: {
    title: string;
    subtitle: string;
    readinessLabel: string;
    exportHtmlPdf: string;
    exportAzPortal: string;
    saveSnapshot: string;
    savingSnapshot: string;
    exportMarkdown: string;
    tabSummary: string;
    tabLibrary: string;
    tabIntegration: string;
    tabGraph: string;
    readinessScoreLabel: string;
    breakdownTitle: string;
    stagesUnit: string;
    scopeLabel: string;
    outcomeLabel: string;
    impactLabel: string;
    openStepPrefix: string;
    guideTitle: string;
    featuresUnit: string;
    controlsLabel: string;
    howToUseLabel: string;
    recommendationsTitle: string;
    itemsUnit: string;
    userImpactLabel: string;
    actionLabel: string;
    previewTab: string;
    markdownTab: string;
    copyReport: string;
    stageCol: string;
    statusCol: string;
    outcomeCol: string;
    impactCol: string;
    exportWhitepaper: string;
    regressionCardTitle: string;
    archPlainTitle: string;
    integrationKitTitle: string;
    dataDictTitle: string;
    searchDictPlaceholder: string;
    copyBookMd: string;
    copyCurl: string;
    copied: string;
    gateCritFindingsTitle: string;
    gateZeroCritFindings: string;
    gateCritFindingsUnit: string;
    gateCacheTitle: string;
    gateCacheFresh: string;
    gateCacheStale: string;
    gateQaReviewTitle: string;
    gateQaReviewedPrefix: string;
    gateQaUnreviewed: string;
    gateQaMarkReviewedBtn: string;
    samplePatchBtn: string;
    samplePatchTitle: string;
    emptyPortfolioTitle: string;
    emptyPortfolioHiddenHint: string;
    emptyPortfolioNoProjectsHint: string;
    showFixturesCtaBtn: string;
  };
  coverageModel: {
    title: string;
    subtitle: string;
    capabilityLabel: string;
    verifiedLabel: string;
    ceilingLabel: string;
    missingInputsTitle: string;
    basisTitle: string;
    expandLayers: string;
    collapseLayers: string;
    estimatedSectionLabel: string;
    benchmarkSectionLabel: string;
    benchmarkDetectionLabel: string;
    benchmarkRecallLabel: string;
    benchmarkFalsePositiveLabel: string;
    benchmarkFlakeLabel: string;
    benchmarkNotRunLabel: string;
    benchmarkScopeNote: string;
    nonWebScopeLabel: string;
    nonWebScopeNote: string;
    pillarAutomationLabel: string;
    pillarDocumentationLabel: string;
    pillarDissectionLabel: string;
  };
  curatorStudio: {
    openBtn: string;
    title: string;
    subtitle: string;
    closeBtn: string;
    corpSectionTitle: string;
    companyNameLabel: string;
    docCodeLabel: string;
    departmentLabel: string;
    authorLabel: string;
    reviewerLabel: string;
    approverLabel: string;
    saveCorpBtn: string;
    moduleSelectLabel: string;
    verifierNameLabel: string;
    moduleTitleLabel: string;
    narrativeLabel: string;
    prerequisitesLabel: string;
    businessRuleLabel: string;
    buttonDescLabel: string;
    saveVerifiedBtn: string;
    revertAutoBtn: string;
    pinEditorTitle: string;
    pinEditorHint: string;
    pinLabelCol: string;
    pinVisibleLabel: string;
    pinHiddenLabel: string;
    addPinBtn: string;
    deletePinBtn: string;
    pinsListTitle: string;
    liveShotMissingNotice: string;
    noModulesNotice: string;
    savePinsBtn: string;
    driftWarning: string;
    savedNotice: string;
    workflowStep1: string;
    workflowStep2: string;
    workflowStep3: string;
    progressLabel: string;
    corpToggleEdit: string;
    corpToggleHide: string;
    corpEmptyHint: string;
    unsavedBadge: string;
    saveAllBtn: string;
    spreadPinsBtn: string;
    spreadPinsTitle: string;
    clickToPlaceHint: string;
    prevModuleBtn: string;
    nextModuleBtn: string;
    openBtnTooltip: string;
  };
  dataDriven: {
    toggleBtn: string;
    tabLabel: string;
    backToRtmBtn: string;
    title: string;
    subtitle: string;
    uploadBtn: string;
    exportCsvBtn: string;
    exportXlsxBtn: string;
    exportMatrixXlsxBtn: string;
    autoSeedBtn: string;
    addRowBtn: string;
    runMatrixBtn: string;
    runningLabel: string;
    modeApi: string;
    modeUi: string;
    endpointLabel: string;
    customPathOption: string;
    endpointPlaceholder: string;
    colRowId: string;
    colType: string;
    colTargetTc: string;
    colInputs: string;
    colExpected: string;
    colActual: string;
    colVerdict: string;
    emptyNotice: string;
  };
  schemathesis: {
    cardTitle: string;
    badgeReady: string;
    badgeNotInstalled: string;
    badgeProdBlocked: string;
    runFuzzBtn: string;
    runningLabel: string;
    installHintLabel: string;
    copyCliBtn: string;
    copiedCliLabel: string;
    findingsLabel: string;
    notRunNotice: string;
  };
}

export const EN_COPY: StudioCopy = {
  header: {
    workspaceLabel: 'WORKSPACE:',
    phase1: 'Phase 1: Pre-Dev',
    phase2: 'Phase 2: Staging & REA',
    phase3: 'Phase 3: GRC & Security',
    phase4: 'Phase 4: Formal Assurance',
    seedData: 'Seed Data',
    cmdkTooltip: 'Open Command Palette (Cmd+K)',
    localeTooltip: 'Switch global workbench language (EN / ID)',
    newProjectBtn: '+ New Project',
    historyBtn: 'History & Diff',
  },
  vault: {
    modalTitle: 'Multi-Project Vault, Snapshot History & Regression Diff',
    modalSubtitle: 'Permanent disk storage (.onespec-vault) across Greenfield, Active Web, and Git projects',
    snapshotsTab: 'Snapshots & Regression Diff',
    projectsTab: 'All Saved Projects',
    saveSnapshotNow: 'Save Current Snapshot',
    diffTitle: 'Automatic Regression Diff vs Prior Snapshot',
    passRateDelta: 'Pass Rate Delta',
    newModules: 'New Modules',
    removedModules: 'Removed Modules',
    newApis: 'New APIs',
    newBugs: 'New Bugs',
    bugsResolved: 'Resolved Bugs',
    noPriorSnapshot: 'Baseline snapshot recorded. Re-scan or save another snapshot to view cross-run regression diffs.',
    loadProject: 'Load Project',
    deleteProject: 'Delete',
    createNewModalTitle: 'Create or Register Project Workspace',
    createNewDesc: 'Choose an ingestion mode: start from zero (Greenfield MoM), scan a live web app, connect Git, or upload .ZIP.',
    startFromZeroBtn: 'New Project From Zero (MoM Notes)',
    startFromUrlBtn: 'Existing Web Application (Live URL)',
    startFromGitBtn: 'Git Repository (Clone & AST)',
    startFromZipBtn: 'Local Folder / .ZIP Archive',
    close: 'Close',
  },
  nav: {
    group1: 'PHASE 1: PRE-DEVELOPMENT',
    group2: 'PHASE 2: STAGING & AUTOMATION',
    group3: 'PHASE 3: GRC & SECURITY',
    group4: 'PHASE 4: FORMAL ASSURANCE',
    stages: {
      s1: '1. Source',
      s2: '2. Requirements',
      s3: '3. System Architecture',
      s4: '4. Verification & QA',
      s5: '5. Decisions & Release',
    },
    stepStatus: {
      notRun: 'Not Run',
      running: 'Running',
      completed: 'Completed',
      partial: 'Partial',
      stale: 'Stale',
      blocked: 'Blocked',
    },
    artifactExplorer: 'Artifact Explorer',
    businessRulesLabel: 'Business Rules:',
    validationRulesLabel: 'Validation Rules:',
    steps: [
      { step: 1, label: '01. Project Ingestion Hub', title: '01. Project Source & Ingestion Hub' },
      { step: 2, label: '02. Architecture & BPMN/DFD', title: '02. Architecture & BPMN/DFD (IEEE 1016)' },
      { step: 3, label: '03. Normative Specs (ISO 29148)', title: '03. Normative Specifications (ISO/IEC/IEEE 29148)' },
      { step: 4, label: '04. QA Workbook & Traceability', title: '04. QA Workbook & Traceability (ISO 29119)' },
      { step: 5, label: '05. Quad-Modal Auto-Discovery', title: '05. Quad-Modal Technical Auto-Discovery' },
      { step: 6, label: '06. Spec-to-Code Gap Audit', title: '06. Spec-to-Code Gap Audit' },
      { step: 7, label: '07. Live Runner & Bottlenecks', title: '07. Live Runner & Bottlenecks (Playwright & k6)' },
      { step: 8, label: '08. GRC, Risk & Merkle Vault', title: '08. Enterprise GRC, ISO 31000 & Merkle Vault' },
      { step: 9, label: '09. Automated Security (DAST-lite)', title: '09. Automated Security Check (DAST-lite)' },
      { step: 10, label: '10. SMT Z3 Formal Proofs', title: '10. SMT Z3 Formal Proofs' },
      { step: 11, label: '11. Delphi ARB Consensus', title: '11. Delphi ARB Consensus' },
      { step: 12, label: '12. Executive Summary & Graph', title: '12. Executive Summary & Graph' },
    ],
  },
  executiveView: {
    title: 'Executive Summary & Release Posture',
    subtitle: 'High-level ISO 29119 gate verdict, requirement coverage, top risks, and required sign-off decisions.',
    gateTitle: 'Release Gate Verdict (ISO 29119-3)',
    coverageTitle: 'Normative Requirement Coverage',
    risksTitle: 'Top 5 Prioritized Risks',
    decisionsTitle: 'Required Governance Decisions & Sign-Off',
    exportTitle: 'Export Executive Audit Bundle',
  },
  inspector: {
    title: 'Contextual Inspector',
    closeTitle: 'Close Inspector (Esc)',
    manualSpecHeader: 'MANUAL TEST SPEC (ISO 29119-4)',
    objective: 'Objective:',
    preconditions: 'Preconditions:',
    executionSteps: 'Numbered Test Execution Steps',
    expected3Layer: 'Expected 3-Layer Verification Contract:',
    actualLiveResult: 'Observed Live Result',
    gherkinTitle: 'Cucumber Gherkin (.feature)',
    copyGherkin: 'Copy .feature',
    copied: 'Copied',
  },
  terminal: {
    tabConsole: 'Execution Console',
    tabAst: 'AST Parser Output',
    tabStream: 'Execution & Telemetry',
    expand: 'Expand Terminal',
    collapse: 'Collapse Terminal',
  },
  step01: {
    title: '01. Project Source & Ingestion Hub',
    subtitle: 'Unified Ingestion Engine: Live Web URL, Git Repository, Archive / Local Folder, & Stakeholder Notes',
    primaryCta: 'Build Full SDLC Pipeline',
    primaryCtaBusy: 'Analyzing Source...',
    tabNotes: '1. Stakeholder Notes & PRD (Pre-Dev)',
    tabWebUrl: '2. Live Web Discovery',
    tabGitRepo: '3. Git Repository (AST)',
    tabZipFolder: '4. Local Archive / .ZIP',
    scannerTitle: 'Login Surface Scanner & Discovery Hub',
    scannerHint: 'Adaptive DOM Detection · Autonomous Crawl or Guided Session',
    targetUrlLabel: 'TARGET URL:',
    scanBtn: 'Scan Target URL',
    scanBtnBusy: 'Scanning Target...',
    detectedSurface: 'Detected Surface',
    publicPageBanner: 'Public page detected (no sign-in form required) — ready for exploration',
    selectPrefix: 'Select',
    enterPrefix: 'Enter',
    modeATitle: 'MODE A · Autonomous Discovery',
    modeADesc: 'Signs in using the fields above, traverses sub-menus, and compiles Steps 01–12 automatically.',
    modeABtn: 'Run Autonomous Crawl',
    modeABtnBusy: 'Running Autonomous Crawl...',
    modeBTitle: 'MODE B · Guided Browser Session',
    modeBDesc: 'Opens a live Chrome window for manual sign-in (MFA, CAPTCHA, SSO) while recording telemetry.',
    modeBBtn: 'Launch Guided Browser',
    modeBBtnBusy: 'Launching Chrome...',
    liveSessionTitle: 'Live Session Recording',
    liveSessionExploring: 'Autonomous crawler is traversing remaining menus...',
    liveSessionPassive: 'Passive capture active — sign in and explore pages inside the Chrome window.',
    autoTraverseBtn: 'Auto-Traverse Remaining Menus',
    finishCompileBtn: 'Finish & Compile Steps 01–12',
    safetyGuardLabel: 'Safety Guard:',
    safetySandbox: 'SANDBOX / STAGING (Autonomous Robot Enabled)',
    safetyProduction: 'PRODUCTION DETECTED (Read-Only Safe Guard)',
    offlineReplayTitle: 'Local Offline Replay Mode',
    offlineReplayDesc: 'Recorded Staging Fixture available for remote offline testing without office Wi-Fi.',
    offlineReplayToggle: 'Use Local Offline Replay',
    offlineReplayActive: 'Offline Replay Mode Active (localhost)',
    offlineReplayEndpointsReady: 'endpoints ready for offline testing',
    offlineReplayRecordedOn: 'Recorded on',
    sandboxMirrorTitle: 'Offline Web Sandbox Mirror',
    sandboxMirrorSubtitle: 'Run full-fidelity local web mirrors on 127.0.0.1 with multi-origin fixture interception for remote offline SDLC testing.',
    sandboxMirrorEmpty: 'No offline sandboxes recorded yet. Use Guided Browser Session or "pnpm run sandbox:record" to snapshot web targets.',
    sandboxStartBtn: 'Start Mirror',
    sandboxStopBtn: 'Stop Mirror',
    sandboxOpenBrowserBtn: 'Open in Browser',
    sandboxUseAsTargetBtn: 'Use as Target URL',
    sandboxStatusRunning: 'Running',
    sandboxStatusStopped: 'Stopped',
    sandboxAssetsCount: 'assets',
    sandboxApisCount: 'APIs',
    momCardTitle: 'Raw Stakeholder MoM & Notes',
    activeScopeLabel: 'Active Scope:',
    entitiesCardTitle: 'Extracted Entities, Actors & Business Constraints',
    extractedBadge: 'EXTRACTED',
    colType: 'Type',
    colId: 'ID',
    colStatement: 'Statement / Constraint',
    colExcerpt: 'Source Excerpt',
    entitiesTip: 'Select any row to open the Contextual Inspector drawer for constraint editing.',
    errTargetUrlScan: 'Enter a target URL first (e.g., http://localhost:3000 or https://app.example.com).',
    errTargetUrlAuto: 'Enter a target URL before running autonomous discovery.',
    errTargetUrlGuided: 'Enter a target URL before launching a guided browser session.',
    guidedActiveNotice: 'Guided session active. Sign in and explore inside Chrome, then select "Finish & Compile Steps 01–12".',
    guidedFinishNotice: 'Guided browser session completed and authentication state compiled into Steps 01–12.',
    charsLabel: 'chars',
    invariantsLabel: 'Invariants',
    rulesUnit: 'Business Rules',
    contractsUnit: 'Validation Contracts',
    greenfieldNameLabel: 'NEW PROJECT NAME:',
    greenfieldNamePlaceholder: 'e.g. Vendor Portal Integration v1',
    greenfieldHint: 'Greenfield Mode · Compiles BA, Architecture, DB, APIs & QA Specs directly from Notes',
    discoverySummaryTitle: 'Autonomous Discovery Summary',
    humanNotesTitle: 'Human Stakeholder Notes (MoM / PRD)',
    uploadNotesBtn: 'Upload Notes (.md, .txt, .docx, .vtt)',
    humanNotesPlaceholder: 'Paste or upload meeting minutes, interview notes, or PRD (.md, .txt, .docx, .vtt)...',
    withoutNotesConfirmLabel: 'Confirm: crawl without stakeholder notes (As-Built only)',
    journeyStepsLabel: 'Steps',
    journeyCardTitle: 'Interactive Journey Recorder (3-in-1 Output)',
    journeyStepsCountUnit: 'recorded steps',
    journeyApisCountUnit: 'correlated APIs',
    journeyCopyPomBtn: 'Copy POM',
    journeyCopySpecBtn: 'Copy Spec',
    journeyCopiedNotice: 'Copied',
    journeyTabUat: 'UAT Evidence',
    journeyTabPom: 'POM + Spec',
    colJourneyStep: 'Step',
    colJourneyAction: 'Action',
    colJourneyInput: 'Input (Masked)',
    colJourneyExpected: 'Expected UI/API',
    colJourneyActual: 'Actual',
    colJourneyVerdict: 'Verdict',
  },
  step02: {
    title: '02. Process Orchestrator & Architecture Engine',
    subtitle: 'Multi-Lane Process Pipeline & Invariant Simulator',
    tabOrchestrator: '1. Process Orchestrator (BPMN & Wireframe)',
    tabArchitecture: '2. C4 Architecture (HLA & LLA)',
    tabDfd: '3. Reverse Data Flow Diagram (DFD 0-2 & UU PDP)',
    contractSimulator: 'Contract Simulator',
    simulateNominal: 'Simulate Nominal Flow',
    simulateRejection: 'Simulate Rejection',
  },
  step03: {
    title: '03. BRD, PRD & TSD/TRD Specification Engine',
    subtitle: 'ISO/IEC/IEEE 29148:2018 (StRS / SyRS / TSD) & IEEE 1016 Software Design Description',
    tabBrd: '1. Business Rules (BRD)',
    tabBrdAsBuilt: '1. As-Built Rules (Discovery Results)',
    brdExportDisabledNotice: 'BRD export disabled: Add stakeholder notes/PRD in Step 01',
    exportBrdBtn: 'Export BRD (.md)',
    originStakeholderChip: 'Stakeholder Source',
    originObservedChip: 'Observed',
    originTemplateChip: 'Template suggestion (unproven)',
    headerObservedBadge: 'OBSERVED (EVIDENCE-BACKED)',
    headerTemplateBadge: 'TEMPLATE HEURISTIC (UNPROVEN)',
    domainPackToggleLabel: 'Enable domain packs',
    domainPackHelpText: 'Domain pack outputs are heuristic template suggestions (unproven until backed by crawl evidence or stakeholder notes).',
    domainPackListLabel: 'Specialized Domain Packs (Opt-in):',
    noObservedRulesNotice: '0 observed rules · all non-MoM items are heuristic template suggestions',
    tabPrd: '2. Validation Contracts (PRD)',
    tabTsd: '3. Technical Specs (TSD / TRD)',
    tabRawIso: '4. Raw ISO Spec',
    backToOrchestrator: 'Camunda Orchestrator',
    colRuleId: 'Rule ID',
    colCategory: 'Category',
    colStatement: 'Business Rule Statement (ISO RFC-2119)',
    colKpi: 'Target KPI',
    colSource: 'Linked Source',
    colValId: 'Validation ID',
    colStoryRef: 'Story Ref',
    colField: 'Field & Type',
    colConstraint: 'Constraint Contract',
    colHttpError: 'HTTP / Error Code',
    colUiError: 'Exact UI Error Copy',
    scanCodebaseBtn: 'Run Codebase Grep',
    exportTsdBtn: 'Export TSD (.md)',
    exportSpecBtn: 'Export ISO Spec (.md)',
  },
  step04: {
    title: '04. Requirement Traceability Matrix (RTM)',
    subtitle: 'ISO/IEC/IEEE 29119-3 Synthesized Test Cases with Bi-Directional VR-xx Binding',
    modulesLabel: 'Modules:',
    allModules: 'All Modules',
    searchPlaceholder: 'Filter scenarios, tests, bugs...',
    tabScenarios: '1. Test Scenarios',
    tabCases: '2. Test Cases & Execution',
    tabDefects: '3. Defect Register',
    tabUat: '4. E2E & UAT Sign-Off',
    exportCsv: 'Export CSV',
    exportFeature: 'Export .feature',
    exportMarkdown: 'Export Markdown',
    exportDefectMd: 'Export Defect Report (.md)',
    exportDefectCsv: 'Export Defect CSV',
    colScenarioId: 'Scenario ID',
    colFeatureModule: 'Feature Module',
    colCategory: 'Category',
    colScenarioCoverage: 'Scenario & Coverage',
    colLinkedTcs: 'Linked TCs',
    colBugId: 'Bug ID',
    colSeverity: 'Severity',
    colDefectSteps: 'Defect & Reproduction Steps',
    colExpectedActual: 'Expected vs Actual',
    colEvidenceFix: 'Evidence & Remediation',
    noDefectsTitle: 'Zero Runtime Defects or Anomalies Detected',
    noDefectsDesc: 'All probed endpoints, tables, validations, and console streams operated cleanly.',
    noMatchingCases: 'No matching test cases found in RTM dataset.',
    uatJourneyHeader: 'End-to-End Business Journey',
    uatCriteriaHeader: 'Acceptance Criteria Verification',
    uatTesterNotes: 'TESTER NOTES:',
    footerHint: 'Select a scenario or test row to inspect full 3-layer verification & Gherkin',
    modulesStat: 'Modules:',
    defectsStat: 'Defects:',
    uatStakeholderSectionTitle: 'Stakeholder Acceptance Tests from Minutes / PRD (Gherkin → Playwright)',
    uatStakeholderSectionSub: 'Parsed from human stakeholder notes and verified strictly against discovered SystemIR routes and locators.',
    uatAsBuiltSectionTitle: 'As-Built End-to-End Business Sign-Off Flows',
    uatNoGherkinNotice: 'No Gherkin Feature/Scenario blocks found in Stakeholder Notes yet. Add Feature/Scenario/Given/When/Then blocks in Step 01 to compile acceptance specs.',
    uatStatusReady: 'READY FOR PLAYWRIGHT',
    uatStatusBlocked: 'BLOCKED — UNMAPPED',
    uatCopySpecBtn: 'Copy Spec',
    uatCopiedSpecBtn: 'Copied',
    uatEnvSandbox: 'Sandbox Autonomous (Cleanup Enabled)',
    uatEnvProdReadOnly: 'Production Read-Only (Mutations Blocked)',
    uatShowSpecBtn: 'View Playwright Spec',
    uatHideSpecBtn: 'Hide Playwright Spec',
    uatMappedStepsLabel: 'Step-to-SystemIR Binding',
    uatBlockedReasonLabel: 'Blocking Reason',
    suiteFilterLabel: 'Suite',
    suiteAll: 'All',
    suiteSmoke: 'Smoke',
    suiteSanity: 'Sanity',
    suiteRegression: 'Regression',
    levelFilterLabel: 'Level',
    levelAll: 'All Levels',
    colSuite: 'Suite',
    runSanityModuleBtn: 'Run Sanity on This Module',
    emptyScenariosTitle: 'No Test Scenarios Synthesized Yet',
    emptyScenariosHint: 'Run Live Web Discovery, Git AST scan, or Build Full SDLC Pipeline in Step 01 to generate ISO 29119 scenarios and test cases.',
  },
  step05: {
    title: '05. Quad-Modal Technical Auto-Discovery',
    subtitle: 'Backend OpenAPI 3.1, Database ERD, DOM Traceability & Decompiled Bundle Secret Vault',
    tabApi: '1. Discovered API Contracts',
    tabErd: '2. Database Schema ERD',
    tabDom: '3. DOM Traceability Map',
    tabVault: '4. Bundle AST & Secret Scan',
    modeAGit: 'Mode A: Git / PR Connect',
    modeBArchive: 'Mode B: Device .ZIP Upload',
    modeCStaging: 'Mode C: Live URL / Blind Crawl',
    executeDiscovery: 'Execute Auto-Discovery',
    launchGuided: 'Launch Guided Browser',
    authDbConfigBtn: 'Auth & DB Config',
    errStagingUrl: 'Enter a staging or target URL before launching the guided browser.',
    targetApisLabel: 'Target-owned',
    thirdPartyApisLabel: 'Third-party',
    blackBoxSourceLabel: 'Not available (black-box)',
    enginesLabel: 'Engine',
    filterAllApis: 'All',
    filterTargetApis: 'Target',
    filterThirdPartyApis: '3rd-Party',
  },
  step06: {
    title: '06. Spec-to-Code Gap Auditor',
    subtitle: 'Automated PRD vs Implementation Discrepancy Matrix & Semantic Diff (Monaco DiffEditor)',
    copyTechDoc: 'Copy Tech Doc',
    copied: 'Copied',
    exportReport: 'Export Report',
    searchPlaceholder: 'Filter discrepancy rules...',
    rulesMapped: 'Rules Mapped',
    colAuditId: 'Audit ID',
    colVerdict: 'Audit Verdict',
    colRuleRef: 'Rule Ref',
    colUserStory: 'User Story',
    colTargetEntity: 'Target Entity',
    colSeverity: 'Severity',
    colTitle: 'Discrepancy Title',
  },
  step07: {
    title: '07. Unified E2E, API & Load Execution Runner',
    subtitle: 'Playwright Functional E2E, OpenAPI Contract Probing, k6 SLA Benchmarking & AST Bottleneck Correlation (ISO 29119-4)',
    tabLiveTrace: '1. Live Execution Stream',
    tabScripts: '2. Scripts & Results (.spec.ts / .k6.js)',
    tabCiCd: '3. CI/CD Bundles',
    tabLiveStream: 'Execution & Telemetry',
    tabAiQa: 'Quality Intelligence (8)',
    tabAutomationScripts: 'Generated Scripts',
    tabEcosystemHub: 'CI/CD & Integrations (17)',
    executeFullSuite: 'Run Test Suite',
    patchReport: 'Git Patch (.patch)',
    gatePass: 'RELEASE GATE: READY FOR RELEASE (SLOs PASS)',
    gateFail: 'RELEASE GATE: NO-GO (Bottleneck / Failure)',
    applyFix: 'Apply DB Fix',
    runAll: 'Run All (E2E + k6)',
    runningE2e: 'Running E2E & API...',
    runningLoad: 'k6 Stress',
    runningAst: 'Correlating AST...',
    reportsLabel: 'REPORTS:',
    exportHtml: 'HTML Report',
    exportMd: 'Markdown (.md)',
    exportBundle: 'JSON / JUnit',
    kpiFunctional: 'E2E & API Functional',
    kpiVus: 'k6 Virtual Users',
    kpiThroughput: 'Throughput (RPS)',
    kpiLatency: 'Latency p(95) SLO',
    kpiErrorRate: 'Error Rate',
    passedLabel: 'Passed',
    failedLabel: 'Failed',
    activeVusLabel: 'Active VUs',
    sloPass: 'SLO PASS',
    sloFail: 'SLO FAIL',
    executionResultsTitle: 'Test Execution Results',
    executionCoverageLabel: 'Execution Coverage',
    levelColumn: 'Level',
    levelSmoke: 'Smoke',
    levelFunctional: 'Functional',
    levelNone: '—',
    durationColumn: 'Duration',
    statusColumn: 'Status',
    scenarioColumn: 'ID & Scenario',
    filterAll: 'All',
    filterPassed: 'Passed',
    filterNotRun: 'Not Run',
    filterFailed: 'Failed',
    filterBottleneck: 'Bottleneck',
    smokeOnlyNote: 'Smoke only',
    smokeActualDefault: 'Page loaded (HTTP 200, no JS error). Business behavior not yet verified.',
    notRunLabel: 'Not executed',
    suggestionNotAppliedBadge: 'Suggestion only (not applied)',
    downloadSuggestionMd: 'Download Suggestion (.md · not applied)',
    noTraceRecorded: 'No live execution trace recorded yet. Run the suite to capture measured telemetry.',
    noQueryPlanRecorded: 'No real database query plan observed.',
    noClustersRecorded: 'No live anomaly clusters recorded yet.',
    noGuardrailsExecuted: 'Guardrail verification has not been executed yet.',
    ruleGroundingLabel: 'Rule Grounding',
    secretScanLabel: 'Secret Redaction Scan',
    layoutDiffLabel: 'Visual DOM Consistency',
    viewportDesktop: 'Desktop',
    viewportTablet: 'Tablet',
    viewportMobile: 'Mobile',
    replayModeBanner: 'Mode Replay: bukan sistem langsung',
    replayModeDesc: 'Tests executed against local replay/mirror fixtures cannot emit PRODUCTION_GO.',
    visualDiffPanelTitle: 'Visual Regression Diff & Baseline Approval',
    visualDiffBaselineCol: 'Baseline',
    visualDiffCurrentCol: 'Current',
    visualDiffOverlayCol: 'Diff Overlay',
    visualDiffPixelsLabel: 'Diff Pixels',
    visualTotalPixelsLabel: 'Total Pixels',
    visualDimensionDeltaLabel: 'Dimension Delta',
    visualParityLabel: 'Visual Parity',
    approveVisualBaselineBtn: 'Approve Visual Baseline',
    approvingVisualBaselineBtn: 'Approving...',
    visualBaselineApprovedLabel: 'Baseline Approved',
    visualNoDiffOverlayLabel: 'Identical pixels (0 diff)',
    profileSmokeFast: 'Smoke (P0 Fast)',
    profileSanityModule: 'Sanity (Module / CR)',
    profileFullRegression: 'Full Regression (vs Baseline)',
    runSmokeBtn: 'Run Smoke Test',
    runSanityBtn: 'Run Sanity Test',
    runRegressionBtn: 'Run Full Regression',
    targetModulesLabel: 'Target Modules / CR',
    setAsBaselineBtn: 'Set Current Run as Baseline',
    baselineComparingLabel: 'Baseline',
    noBaselineLabel: 'No Baseline Set',
    loadConfigBtn: 'Load Config (k6)',
    empiricalInspectorTitle: 'Empirical Execution Evidence Inspector',
    empiricalInspectorEmpty: 'Not executed yet — run Smoke, Sanity, or Regression profile to collect empirical evidence.',
    regressionDeltaTitle: 'Regression Delta',
    deltaRegressed: 'Regressed',
    deltaFixed: 'Fixed',
    deltaStillFailing: 'Still Failing',
    deltaUnchanged: 'Unchanged',
    deltaColumn: 'Delta',
    suiteColumn: 'Suite',
    leaksFoundZero: '0 Leaks Found',
    leaksFoundCount: 'Leaks Found',
    leakFoundSingular: 'Leak Found',
    leakFoundPlural: 'Leaks Found',
    noFailuresLabel: 'No Failures',
    preRunDiscoveryLabel: 'Pre-Run Discovery',
    exportOnlyBtn: 'Export Only',
    exportOnlyTooltipTemplate: 'Static script template cannot run in browser — export and execute via CLI',
    exportOnlyTooltipDisconnected: 'File export only — remote integration is not connected',
    clustersUnit: 'Clusters',
    pomTabLabel: 'Page Object Model (POM)',
    breakdownFunctionalPassed: 'Functional Passed',
    breakdownSmokePassed: 'Smoke Passed',
    validationSyntaxOk: 'Syntax OK',
    validationSyntaxFailed: 'Syntax Failed',
    validationTemplateUnvalidated: 'Unvalidated Template',
    validationExecutedOk: 'Executed OK',
    validationExecutedFailed: 'Execution Failed',
    validationNotRun: 'Not Checked',
    validationSyntaxWarning: 'Syntax errors detected in generated script; review before running.',
  },
  step08: {
    title: '08. Enterprise GRC, Risk Register & Merkle Audit Vault',
    subtitle: 'Multi-Jurisdiction Regulatory Binder · 5x5 Risk Heatmap · Merkle Vault',
    tabRegulatory: '1. Regulatory Compliance (UU PDP, POJK, ISO 27001, PCI-DSS)',
    tabRiskVault: '2. ISO 31000 5x5 Risk Heatmap & SOC 2 Merkle Vault',
    complianceSubtitle: '· Multi-Jurisdiction Compliance',
    tabScorecard: '1. Executive Scorecard',
    tabEvidenceMatrix: '2. Control Evidence Matrix',
    tabSignedBinder: '3. Signed Audit Binder',
    downloadBinder: 'Download Binder',
    riskTitleSuffix: '· ISO 31000 Risk Register & SOC 2 Vault',
    tabHeatmap: '5x5 Heatmap & Register',
    tabSoc2: 'SOC 2 Telemetry',
    tabMerkle: 'Merkle Tree Vault',
    tabAuditReport: 'Audit Report (.md)',
    exportBinder: 'Export Binder',
    sealTitle: 'Integrity seal (self-signed, local key)',
    sealTooltip: 'Local signature proof, not third-party non-repudiation.',
    sealScopeTag: 'Self-signed ECDSA · Local key only',
  },
  step09: {
    title: '09. Automated Security Check (DAST-lite)',
    subtitle: 'Automated Staging Checks via guardedFetch (Headers, CORS, HTTP Methods, Unauth GET, Error Leakage, Rate Limit). Manual Pentest by authorized testers still required.',
    subtitleSuffix: '· Automated Security (DAST-lite)',
    tabMatrix: 'Vulnerability Matrix',
    tabHeadersCors: 'Headers & CORS',
    tabReport: 'DAST Report (.md)',
    runProbe: 'Run DAST-lite Probe',
    probing: 'Probing Target Ingress...',
    potentialImpactLabel: 'Potensi dampak jika terbuka',
    scopeNotice: 'DAST-lite only (excludes injection, business logic, advanced authorization). Manual pentest required.',
  },
  step10: {
    title: '10. Formal Logic & Invariant Prover (Z3 SMT)',
    subtitle: 'First-Order Predicate Verification & Counter-Example Elimination (ISO/IEC 29119-2 · SMT-LIB v2)',
    subtitleSuffix: '· Z3 Formal Verification',
    tabInvariants: 'Invariants & Proofs',
    tabSmtCode: 'SMT-LIB v2 Logic Scripts',
    tabSpecDoc: 'Formal Spec (.md)',
    runProver: 'Run Z3 Prover',
    solving: 'Solving Proofs...',
    exportSpec: 'Export Spec',
  },
  step11: {
    title: '11. Architecture Review Board (Rule-Based Simulation)',
    subtitle: 'Rule-Based Multi-Role Review & Simulated Governance Sign-Off Seals (ISO/IEC/IEEE 42010 ARB)',
    subtitleSuffix: '· Rule-Based Review',
    tabDebates: 'Review Arguments',
    tabSeals: 'Sign-Off Seals',
    tabPacket: 'Review Packet (.md)',
    conveneArb: 'Run Rule-Based Review',
    convening: 'Simulating Review...',
    exportPacket: 'Export Packet',
    verdictLabel: 'Verdict',
  },
  step12: {
    title: '12. Executive Summary & A–Z Documentation Library',
    subtitle: 'Stakeholder readiness across Steps 01–11, 4-Book A–Z Library, Cross-Project Integration Kit & Knowledge Graph.',
    readinessLabel: 'Readiness',
    exportHtmlPdf: 'Export HTML / PDF',
    exportAzPortal: 'Download A–Z Portal (.HTML / PDF)',
    saveSnapshot: 'Save Snapshot to Vault',
    savingSnapshot: 'Saving...',
    exportMarkdown: 'Export Markdown',
    tabSummary: '1. Executive Summary (01–11)',
    tabLibrary: '2. A–Z Library (4 Books)',
    tabIntegration: '3. Integration Kit & Dictionary',
    tabGraph: '4. Knowledge Graph',
    readinessScoreLabel: 'Readiness Score:',
    breakdownTitle: 'Lifecycle Verification Breakdown (Steps 01–11)',
    stagesUnit: 'Stages',
    scopeLabel: 'Scope:',
    outcomeLabel: 'Outcome:',
    impactLabel: 'Business Impact:',
    openStepPrefix: 'Open',
    guideTitle: 'Feature Directory & User Guides',
    featuresUnit: 'Features',
    controlsLabel: 'Available Controls & Columns:',
    howToUseLabel: 'How to Use:',
    recommendationsTitle: 'Actionable Recommendations',
    itemsUnit: 'Items',
    userImpactLabel: 'User Impact:',
    actionLabel: 'Recommended Action:',
    previewTab: 'Structured Reader',
    markdownTab: 'Markdown Source',
    copyReport: 'Copy Report',
    stageCol: 'Stage',
    statusCol: 'Status',
    outcomeCol: 'Outcome',
    impactCol: 'Business Impact',
    exportWhitepaper: 'Export Whitepaper',
    regressionCardTitle: 'Regression Diff vs. Previous Snapshot',
    archPlainTitle: 'As-Is Architecture Overview (4 Layers)',
    integrationKitTitle: 'Cross-Project Integration Handoff Kit',
    dataDictTitle: 'Master Data Dictionary',
    searchDictPlaceholder: 'Filter table, column, or business meaning...',
    copyBookMd: 'Copy Book (.md)',
    copyCurl: 'Copy cURL',
    copied: 'Copied',
    gateCritFindingsTitle: 'Critical Security Findings',
    gateZeroCritFindings: '0 Critical Findings',
    gateCritFindingsUnit: 'Critical Findings',
    gateCacheTitle: 'Workspace Cache State',
    gateCacheFresh: 'Cache Up-to-Date',
    gateCacheStale: 'Stale Cache (Re-Run Required)',
    gateQaReviewTitle: 'QA & Gap Audit Review',
    gateQaReviewedPrefix: 'Reviewed',
    gateQaUnreviewed: 'Unreviewed',
    gateQaMarkReviewedBtn: 'Mark Reviewed',
    samplePatchBtn: 'Sample Patch (illustrative)',
    samplePatchTitle: 'Sample Patch (illustrative, not auto-applied)',
    emptyPortfolioTitle: 'No Production Applications Cataloged Yet',
    emptyPortfolioHiddenHint: 'fixture / test project(s) are currently hidden by filter. Enable "Show test projects" or scan a live application in Step 01.',
    emptyPortfolioNoProjectsHint: 'Run Discovery in Step 01 or Step 05 to catalog your first enterprise application.',
    showFixturesCtaBtn: 'Show Test Projects',
  },
  coverageModel: {
    title: 'Self-Measured Coverage Model (10 Layers · Weight 100)',
    subtitle: 'Separates available capability from evidence-backed verification given current inputs',
    capabilityLabel: 'Capability',
    verifiedLabel: 'Verified (Evidence)',
    ceilingLabel: 'Input Ceiling',
    missingInputsTitle: 'Missing Inputs to Raise Ceiling',
    basisTitle: 'Measured Basis',
    expandLayers: 'Show 10-Layer Breakdown',
    collapseLayers: 'Hide 10-Layer Breakdown',
    estimatedSectionLabel: 'Estimated (Input Model)',
    benchmarkSectionLabel: 'Measured on benchmark',
    benchmarkDetectionLabel: 'Defect Detection',
    benchmarkRecallLabel: 'Discovery Recall',
    benchmarkFalsePositiveLabel: 'Clean FP',
    benchmarkFlakeLabel: 'Flake Rate',
    benchmarkNotRunLabel: 'NOT_RUN — run pnpm benchmark to measure on local synthetic fixtures.',
    benchmarkScopeNote: 'Local synthetic fixtures only (does not establish office target accuracy).',
    nonWebScopeLabel: 'Desktop/mobile apps: not yet supported',
    nonWebScopeNote: 'Excluded from web coverage percentage (not counted as a hidden 0%).',
    pillarAutomationLabel: 'Full Automation',
    pillarDocumentationLabel: 'ISO Documentation',
    pillarDissectionLabel: 'System Dissection',
  },
  curatorStudio: {
    openBtn: 'Technical Writer Studio',
    title: 'Technical Writer Inline Editor & Pin Studio (HUMAN_VERIFIED Lock)',
    subtitle: 'Curate corporate metadata, plain-language narratives, business notes, and interactive callout pins without re-crawl overwrite.',
    closeBtn: 'Close Studio',
    corpSectionTitle: 'Corporate DOCX Header & Sign-Off Metadata',
    companyNameLabel: 'Company Name',
    docCodeLabel: 'Document Code',
    departmentLabel: 'Department',
    authorLabel: 'Author',
    reviewerLabel: 'Reviewer',
    approverLabel: 'Approver',
    saveCorpBtn: 'Save Corporate Profile',
    moduleSelectLabel: 'Target Module / Screen:',
    verifierNameLabel: 'Verified By:',
    moduleTitleLabel: 'Module Display Title',
    narrativeLabel: 'Operational Narrative / Purpose Summary',
    prerequisitesLabel: 'Prerequisites & When to Use',
    businessRuleLabel: 'Primary Business Rule Note',
    buttonDescLabel: 'Primary UI Control / Button Note',
    saveVerifiedBtn: 'Save as HUMAN_VERIFIED',
    revertAutoBtn: 'Revert to Auto-Discovered',
    pinEditorTitle: 'Interactive Screenshot Callout Pin Studio',
    pinEditorHint: 'Drag pins directly on the screenshot or adjust X%/Y% coordinates, rename labels, or toggle visibility before DOCX/HTML export.',
    pinLabelCol: 'Pin Label',
    pinVisibleLabel: 'Show',
    pinHiddenLabel: 'Hidden',
    addPinBtn: '+ Add Pin',
    deletePinBtn: 'Delete',
    pinsListTitle: 'Editable Callout Pins',
    liveShotMissingNotice: 'Live screenshot not yet captured — displaying ISO 26514 UI wireframe blueprint for interactive pin placement.',
    noModulesNotice: 'No discovered modules loaded yet. Run Discovery in Step 01/05 or save Corporate Metadata above.',
    savePinsBtn: 'Lock Pin Layout (HUMAN_VERIFIED)',
    driftWarning: 'Source Drift Detected: Underlying UI controls changed during last crawl — please review locked copy.',
    savedNotice: 'Locked in Vault (.onespec-vault/curations/) as HUMAN_VERIFIED.',
    workflowStep1: '1. Corporate Header',
    workflowStep2: '2. Module Narrative & Rules',
    workflowStep3: '3. Visual Pins & Lock',
    progressLabel: 'Modules Locked',
    corpToggleEdit: 'Edit Profile',
    corpToggleHide: 'Collapse',
    corpEmptyHint: 'Set Company Name & Doc Code for DOCX headers',
    unsavedBadge: 'Unsaved changes',
    saveAllBtn: 'Save & Lock Module (Narrative + Pins)',
    spreadPinsBtn: 'Auto-Spread Pins',
    spreadPinsTitle: 'Automatically spread overlapping pins into a clean grid',
    clickToPlaceHint: 'Click screenshot or drag to move selected pin',
    prevModuleBtn: 'Prev',
    nextModuleBtn: 'Next',
    openBtnTooltip: 'Curate corporate DOCX headers, operational narratives, and screenshot callout pins with HUMAN_VERIFIED anti-overwrite lock',
  },
  dataDriven: {
    toggleBtn: 'Data-Driven Matrix',
    tabLabel: '5. Data-Driven Matrix',
    backToRtmBtn: 'Back to RTM',
    title: 'Data-Driven Test Matrix (CSV / XLSX ↔ Runner)',
    subtitle: 'Import or author test datasets per row, execute empirically against endpoints or UI forms, and write results into Excel QA Workbook.',
    uploadBtn: 'Import CSV / XLSX',
    exportCsvBtn: 'CSV Template',
    exportXlsxBtn: 'XLSX Template',
    exportMatrixXlsxBtn: 'Export Matrix (.xlsx)',
    autoSeedBtn: 'Auto-Seed Sample Rows',
    addRowBtn: 'Add Data Row',
    runMatrixBtn: 'Run Matrix Suite',
    runningLabel: 'Executing...',
    modeApi: 'API Payload Mode',
    modeUi: 'UI Form Mode',
    endpointLabel: 'Target Endpoint / Route',
    customPathOption: 'Custom path...',
    endpointPlaceholder: '/api/... or route path',
    colRowId: 'Row ID',
    colType: 'Dataset Type',
    colTargetTc: 'Target TC',
    colInputs: 'Test Inputs (JSON / Key=Val)',
    colExpected: 'Expected Outcome',
    colActual: 'Empirical Result',
    colVerdict: 'Verdict',
    emptyNotice: 'Import a CSV/XLSX matrix, click Auto-Seed Sample Rows, or add rows manually.',
  },
  schemathesis: {
    cardTitle: 'Schemathesis OpenAPI Fuzzer',
    badgeReady: 'CLI Ready',
    badgeNotInstalled: 'Not Installed',
    badgeProdBlocked: 'Production Blocked',
    runFuzzBtn: 'Run Fuzz',
    runningLabel: 'Fuzzing...',
    installHintLabel: 'Install CLI:',
    copyCliBtn: 'Copy CLI',
    copiedCliLabel: 'Copied!',
    findingsLabel: 'Checks',
    notRunNotice: 'Awaiting local CLI / Docker installation or staging target trigger.',
  },
};

export const ID_COPY: StudioCopy = {
  header: {
    workspaceLabel: 'RUANG KERJA:',
    phase1: 'Fase 1: Pra-Dev',
    phase2: 'Fase 2: Staging & REA',
    phase3: 'Fase 3: GRC & Keamanan',
    phase4: 'Fase 4: Jaminan Formal',
    seedData: 'Muat Sampel',
    cmdkTooltip: 'Buka Palet Perintah (Cmd+K)',
    localeTooltip: 'Ubah bahasa workbench global (EN / ID)',
    newProjectBtn: '+ Project Baru',
    historyBtn: 'Riwayat & Diff',
  },
  vault: {
    modalTitle: 'Vault Multi-Project, Riwayat Snapshot & Regression Diff',
    modalSubtitle: 'Penyimpanan permanen (.onespec-vault) lintas project baru (dari 0), web aktif, dan repositori Git',
    snapshotsTab: 'Riwayat Snapshot & Regression Diff',
    projectsTab: 'Semua Project Tersimpan',
    saveSnapshotNow: 'Simpan Snapshot Sekarang',
    diffTitle: 'Perbandingan Regresi Otomatis vs Snapshot Sebelumnya',
    passRateDelta: 'Delta Kelulusan',
    newModules: 'Modul Baru',
    removedModules: 'Modul Hilang',
    newApis: 'API Baru',
    newBugs: 'Bug Baru',
    bugsResolved: 'Bug Selesai',
    noPriorSnapshot: 'Snapshot dasar tersimpan. Lakukan pemindaian ulang atau simpan snapshot baru untuk melihat diff regresi.',
    loadProject: 'Buka Project',
    deleteProject: 'Hapus',
    createNewModalTitle: 'Buat atau Daftarkan Workspace Project Baru',
    createNewDesc: 'Pilih sumber proyek: mulai dari nol (MoM / Catatan), web yang sudah berjalan, Git repo, atau arsip .ZIP.',
    startFromZeroBtn: 'Project Baru Dari 0 (Catatan MoM)',
    startFromUrlBtn: 'Web Berjalan (URL Langsung)',
    startFromGitBtn: 'Repositori Git (Clone & AST)',
    startFromZipBtn: 'Folder Lokal / Arsip .ZIP',
    close: 'Tutup',
  },
  nav: {
    group1: 'PHASE 1: PRE-DEVELOPMENT',
    group2: 'PHASE 2: STAGING & AUTOMATION',
    group3: 'PHASE 3: GRC & SECURITY',
    group4: 'PHASE 4: FORMAL ASSURANCE',
    stages: {
      s1: '1. Sumber',
      s2: '2. Kebutuhan',
      s3: '3. Sistem',
      s4: '4. Verifikasi',
      s5: '5. Keputusan',
    },
    stepStatus: {
      notRun: 'Belum dijalankan',
      running: 'Berjalan',
      completed: 'Selesai',
      partial: 'Parsial',
      stale: 'Basi',
      blocked: 'Terblokir',
    },
    artifactExplorer: 'Penjelajah Artefak',
    businessRulesLabel: 'Aturan Bisnis:',
    validationRulesLabel: 'Kontrak Validasi:',
    steps: [
      { step: 1, label: '01. Project Ingestion Hub', title: '01. Project Source & Ingestion Hub' },
      { step: 2, label: '02. Architecture & BPMN/DFD', title: '02. Architecture & BPMN/DFD (IEEE 1016)' },
      { step: 3, label: '03. Normative Specs (ISO 29148)', title: '03. Normative Specifications (ISO/IEC/IEEE 29148)' },
      { step: 4, label: '04. QA Workbook & Traceability', title: '04. QA Workbook & Traceability (ISO 29119)' },
      { step: 5, label: '05. Quad-Modal Auto-Discovery', title: '05. Quad-Modal Technical Auto-Discovery' },
      { step: 6, label: '06. Spec-to-Code Gap Audit', title: '06. Spec-to-Code Gap Audit' },
      { step: 7, label: '07. Live Runner & Bottlenecks', title: '07. Live Runner & Bottlenecks (Playwright & k6)' },
      { step: 8, label: '08. GRC, Risk & Merkle Vault', title: '08. Enterprise GRC, ISO 31000 & Merkle Vault' },
      { step: 9, label: '09. Automated Security (DAST-lite)', title: '09. Automated Security Check (DAST-lite)' },
      { step: 10, label: '10. SMT Z3 Formal Proofs', title: '10. SMT Z3 Formal Proofs' },
      { step: 11, label: '11. Delphi ARB Consensus', title: '11. Delphi ARB Consensus' },
      { step: 12, label: '12. Executive Summary & Graph', title: '12. Executive Summary & Graph' },
    ],
  },
  executiveView: {
    title: 'Ringkasan Eksekutif & Postur Rilis',
    subtitle: 'Verdict release gate ISO 29119, cakupan kebutuhan normatif, 5 risiko teratas, dan keputusan sign-off rilis.',
    gateTitle: 'Status Release Gate (ISO 29119-3)',
    coverageTitle: 'Cakupan Kebutuhan Normatif',
    risksTitle: '5 Risiko Teratas Diprioritaskan',
    decisionsTitle: 'Keputusan Tata Kelola & Persetujuan Rilis',
    exportTitle: 'Ekspor Berkas Audit Eksekutif',
  },
  inspector: {
    title: 'Inspektor Kontekstual',
    closeTitle: 'Tutup Inspektor (Esc)',
    manualSpecHeader: 'SPESIFIKASI UJI MANUAL (ISO 29119-4)',
    objective: 'Tujuan Pengujian:',
    preconditions: 'Prasyarat:',
    executionSteps: 'Langkah Eksekusi Terurut',
    expected3Layer: 'Kontrak Verifikasi 3 Lapisan:',
    actualLiveResult: 'Hasil Observasi Aktual',
    gherkinTitle: 'Skenario Gherkin (.feature)',
    copyGherkin: 'Salin .feature',
    copied: 'Tersalin',
  },
  terminal: {
    tabConsole: 'Konsol Eksekusi',
    tabAst: 'Keluaran Parser AST',
    tabStream: 'Aliran Telemetri Eksekusi',
    expand: 'Perluas Terminal',
    collapse: 'Ciutkan Terminal',
  },
  step01: {
    title: '01. Project Source & Ingestion Hub',
    subtitle: 'Mesin Ingesti Terpadu: Live Web URL, Git Repository, Archive / Local Folder, & Stakeholder Notes',
    primaryCta: 'Bangun Pipeline SDLC Lengkap',
    primaryCtaBusy: 'Menganalisis Sumber...',
    tabNotes: '1. Stakeholder Notes & PRD (Pre-Dev)',
    tabWebUrl: '2. Live Web Discovery',
    tabGitRepo: '3. Git Repository (AST)',
    tabZipFolder: '4. Local Archive / .ZIP',
    scannerTitle: 'Login Surface Scanner & Discovery Hub',
    scannerHint: 'Deteksi DOM Adaptif · Autonomous Crawl & Guided Browser Session',
    targetUrlLabel: 'TARGET URL:',
    scanBtn: 'Scan Target URL',
    scanBtnBusy: 'Scanning Target...',
    detectedSurface: 'Permukaan Terdeteksi',
    publicPageBanner: 'Halaman publik terdeteksi (tanpa form masuk) — Kredensial akan diteruskan sebagai parameter sesi',
    selectPrefix: 'Pilih',
    enterPrefix: 'Masukkan',
    modeATitle: 'MODE A · Autonomous Discovery',
    modeADesc: 'Mengisi kredensial di atas, menelusuri rute menu SPA & API backend, dan menyusun Step 01–12 secara otomatis.',
    modeABtn: 'Run Autonomous Crawl',
    modeABtnBusy: 'Menjalankan Autonomous Crawl...',
    modeBTitle: 'MODE B · Guided Browser Session',
    modeBDesc: 'Membuka jendela Chrome untuk login manual (MFA, SSO) sambil merekam telemetri & DOM secara live.',
    modeBBtn: 'Launch Guided Browser',
    modeBBtnBusy: 'Membuka Chrome...',
    liveSessionTitle: 'Perekaman Sesi Aktif',
    liveSessionExploring: 'Crawler otonom sedang menelusuri menu tersisa...',
    liveSessionPassive: 'Perekaman pasif aktif — silakan masuk dan jelajahi halaman di jendela Chrome.',
    autoTraverseBtn: 'Otomasi Jelajah Menu Tersisa',
    finishCompileBtn: 'Selesaikan & Kompilasi Step 01–12',
    safetyGuardLabel: 'Pengaman Lingkungan:',
    safetySandbox: 'SANDBOX / STAGING (Eksplorasi Otonom Diizinkan)',
    safetyProduction: 'PRODUKSI TERDETEKSI (Mode Baca-Saja Aktif)',
    offlineReplayTitle: 'Mode Replay Offline Lokal',
    offlineReplayDesc: 'Fixture Staging terekam tersedia untuk pengujian remote tanpa koneksi Wi-Fi kantor.',
    offlineReplayToggle: 'Gunakan Replay Offline Lokal',
    offlineReplayActive: 'Mode Replay Offline Aktif (localhost)',
    offlineReplayEndpointsReady: 'endpoint siap diuji secara offline',
    offlineReplayRecordedOn: 'Direkam pada',
    sandboxMirrorTitle: 'Mirror Web Sandbox Offline',
    sandboxMirrorSubtitle: 'Jalankan mirror web lokal utuh di 127.0.0.1 dengan intersepsi multi-origin untuk pengujian SDLC offline tanpa jaringan kantor.',
    sandboxMirrorEmpty: 'Belum ada rekaman sandbox offline. Gunakan Guided Browser Session atau "pnpm run sandbox:record" untuk merekam snapshot target.',
    sandboxStartBtn: 'Jalankan Mirror',
    sandboxStopBtn: 'Hentikan Mirror',
    sandboxOpenBrowserBtn: 'Buka di Browser',
    sandboxUseAsTargetBtn: 'Gunakan sebagai Target URL',
    sandboxStatusRunning: 'Berjalan',
    sandboxStatusStopped: 'Berhenti',
    sandboxAssetsCount: 'aset',
    sandboxApisCount: 'API',
    momCardTitle: 'Catatan & Notulen Pemangku Kepentingan',
    activeScopeLabel: 'Cakupan Aktif:',
    entitiesCardTitle: 'Entitas, Aktor & Batasan Bisnis Terekstrak',
    extractedBadge: 'TEREKSTRAK',
    colType: 'Tipe',
    colId: 'ID',
    colStatement: 'Pernyataan / Batasan',
    colExcerpt: 'Kutipan Sumber',
    entitiesTip: 'Pilih baris mana saja untuk membuka Inspektor Kontekstual dan menyunting batasan.',
    errTargetUrlScan: 'Masukkan URL target terlebih dahulu (mis. http://localhost:3000 atau https://app.contoh.id).',
    errTargetUrlAuto: 'Masukkan URL target sebelum menjalankan penjelajahan otonom.',
    errTargetUrlGuided: 'Masukkan URL target sebelum membuka sesi browser terpandu.',
    guidedActiveNotice: 'Sesi browser terpandu aktif. Silakan masuk dan jelajahi fitur di Chrome, lalu pilih "Selesaikan & Kompilasi Step 01–12".',
    guidedFinishNotice: 'Sesi browser terpandu selesai dan state autentikasi telah dikompilasi ke Step 01–12.',
    charsLabel: 'karakter',
    invariantsLabel: 'Invarian',
    rulesUnit: 'Aturan Bisnis',
    contractsUnit: 'Kontrak Validasi',
    greenfieldNameLabel: 'NAMA PROJECT BARU:',
    greenfieldNamePlaceholder: 'mis. Portal Integrasi Vendor v1',
    greenfieldHint: 'Mode Greenfield · Menyusun Spek BA, Arsitektur, DB, API & QA langsung dari Catatan',
    discoverySummaryTitle: 'Ringkasan discovery otomatis',
    humanNotesTitle: 'Notulen Pemangku Kepentingan (Manusia)',
    uploadNotesBtn: 'Unggah Notulen (.md, .txt, .docx, .vtt)',
    humanNotesPlaceholder: 'Tempel atau unggah notulen rapat, wawancara, atau dokumen PRD (.md, .txt, .docx, .vtt)...',
    withoutNotesConfirmLabel: 'Konfirmasi: tanpa notulen (khusus As-Built)',
    journeyStepsLabel: 'Langkah',
    journeyCardTitle: 'Perekam Perjalanan Interaktif (Output 3-in-1)',
    journeyStepsCountUnit: 'langkah terekam',
    journeyApisCountUnit: 'API berkorelasi',
    journeyCopyPomBtn: 'Salin POM',
    journeyCopySpecBtn: 'Salin Spec',
    journeyCopiedNotice: 'Tersalin',
    journeyTabUat: 'Bukti UAT',
    journeyTabPom: 'POM + Spec',
    colJourneyStep: 'Langkah',
    colJourneyAction: 'Aksi',
    colJourneyInput: 'Input (Samaran)',
    colJourneyExpected: 'Hasil Diharapkan UI/API',
    colJourneyActual: 'Aktual',
    colJourneyVerdict: 'Vonis',
  },
  step02: {
    title: '02. Orkestrator Proses & Mesin Arsitektur',
    subtitle: 'Pipeline Proses Multi-Jalur & Simulator Invarian',
    tabOrchestrator: '1. Orkestrator Proses (BPMN & Wireframe)',
    tabArchitecture: '2. Arsitektur C4 (HLA & LLA)',
    tabDfd: '3. Diagram Aliran Data (DFD 0-2 & UU PDP)',
    contractSimulator: 'Simulator Kontrak',
    simulateNominal: 'Simulasi Alur Normal',
    simulateRejection: 'Simulasi Penolakan',
  },
  step03: {
    title: '03. Mesin Spesifikasi BRD, PRD & TSD/TRD',
    subtitle: 'ISO/IEC/IEEE 29148:2018 (StRS / SyRS / TSD) & Deskripsi Desain Perangkat Lunak IEEE 1016',
    tabBrd: '1. Aturan Bisnis (BRD)',
    tabBrdAsBuilt: '1. Aturan As-Built (hasil discovery)',
    brdExportDisabledNotice: 'Ekspor BRD dinonaktifkan: Tambahkan notulen/PRD di Step 01',
    exportBrdBtn: 'Ekspor BRD (.md)',
    originStakeholderChip: 'Sumber Pemangku Kepentingan',
    originObservedChip: 'Teramati',
    originTemplateChip: 'Saran template (belum terbukti)',
    headerObservedBadge: 'TERAMATI (BUKTI EMPIRIS)',
    headerTemplateBadge: 'SARAN TEMPLATE (BELUM TERBUKTI)',
    domainPackToggleLabel: 'Aktifkan paket domain',
    domainPackHelpText: 'Hasil paket domain merupakan saran template (belum terbukti secara empiris maupun disetujui pada notulen pemangku kepentingan).',
    domainPackListLabel: 'Paket Domain Khusus (Opt-in):',
    noObservedRulesNotice: '0 aturan teramati · seluruh aturan non-notulen adalah saran template heuristik',
    tabPrd: '2. Kontrak Validasi (PRD)',
    tabTsd: '3. Spesifikasi Teknis (TSD/TRD)',
    tabRawIso: '4. Dokumen ISO Mentah',
    backToOrchestrator: 'Orkestrator Camunda',
    colRuleId: 'ID Aturan',
    colCategory: 'Kategori',
    colStatement: 'Pernyataan Aturan Bisnis (ISO RFC-2119)',
    colKpi: 'Target KPI',
    colSource: 'Sumber Terkait',
    colValId: 'ID Validasi',
    colStoryRef: 'Ref Story',
    colField: 'Kolom & Tipe',
    colConstraint: 'Kontrak Batasan',
    colHttpError: 'HTTP / Kode Galat',
    colUiError: 'Pesan Galat UI Persis',
    scanCodebaseBtn: 'Pindai Basis Kode',
    exportTsdBtn: 'Ekspor TSD (.md)',
    exportSpecBtn: 'Ekspor Spec ISO (.md)',
  },
  step04: {
    title: '04. Matriks Ketertelusuran Kebutuhan (RTM)',
    subtitle: 'Kasus Uji Tersintesis ISO/IEC/IEEE 29119-3 dengan Pengikatan Dua Arah VR-xx',
    modulesLabel: 'Modul:',
    allModules: 'Semua Modul',
    searchPlaceholder: 'Saring skenario, uji, cacat...',
    tabScenarios: '1. Skenario Uji',
    tabCases: '2. Kasus & Hasil Uji',
    tabDefects: '3. Daftar Cacat (Bug)',
    tabUat: '4. Persetujuan E2E & UAT',
    exportCsv: 'Ekspor CSV',
    exportFeature: 'Ekspor .feature',
    exportMarkdown: 'Ekspor Markdown',
    exportDefectMd: 'Ekspor Laporan Cacat (.md)',
    exportDefectCsv: 'Ekspor Cacat CSV',
    colScenarioId: 'ID Skenario',
    colFeatureModule: 'Modul Fitur',
    colCategory: 'Kategori',
    colScenarioCoverage: 'Skenario & Cakupan',
    colLinkedTcs: 'Uji Terkait',
    colBugId: 'ID Cacat',
    colSeverity: 'Keparahan',
    colDefectSteps: 'Cacat & Langkah Reproduksi',
    colExpectedActual: 'Ekspektasi vs Aktual',
    colEvidenceFix: 'Bukti Teknis & Perbaikan',
    noDefectsTitle: 'Nihil Cacat atau Anomali Terdeteksi',
    noDefectsDesc: 'Seluruh endpoint, tabel, validasi, dan konsol berjalan bersih selama pemeriksaan.',
    noMatchingCases: 'Tidak ada kasus uji yang sesuai dengan filter.',
    uatJourneyHeader: 'Alur Bisnis End-to-End',
    uatCriteriaHeader: 'Verifikasi Kriteria Penerimaan',
    uatTesterNotes: 'CATATAN PENGUJI:',
    footerHint: 'Pilih baris skenario atau pengujian untuk memeriksa verifikasi 3-lapisan & Gherkin',
    modulesStat: 'Modul:',
    defectsStat: 'Cacat:',
    uatStakeholderSectionTitle: 'Uji Penerimaan dari Notulen Pemangku Kepentingan (Gherkin → Playwright)',
    uatStakeholderSectionSub: 'Diekstrak dari catatan/PRD pemangku kepentingan dan dipetakan ketat terhadap route serta locator SystemIR.',
    uatAsBuiltSectionTitle: 'Alur Persetujuan Bisnis End-to-End (As-Built)',
    uatNoGherkinNotice: 'Belum ditemukan blok Gherkin (Fitur/Skenario/Diberikan/Ketika/Maka) pada notulen Step 01.',
    uatStatusReady: 'SIAP DIJALANKAN PLAYWRIGHT',
    uatStatusBlocked: 'TERBLOKIR — BELUM TERPETAKAN',
    uatCopySpecBtn: 'Salin Spec',
    uatCopiedSpecBtn: 'Tersalin',
    uatEnvSandbox: 'Sandbox Otonom (Pembersihan afterEach Aktif)',
    uatEnvProdReadOnly: 'Produksi Baca-Saja (Mutasi Diblokir)',
    uatShowSpecBtn: 'Lihat Spec Playwright',
    uatHideSpecBtn: 'Tutup Spec Playwright',
    uatMappedStepsLabel: 'Pemetaan Langkah ke SystemIR',
    uatBlockedReasonLabel: 'Alasan Terblokir',
    suiteFilterLabel: 'Suite',
    suiteAll: 'Semua',
    suiteSmoke: 'Smoke',
    suiteSanity: 'Sanity',
    suiteRegression: 'Regression',
    levelFilterLabel: 'Level',
    levelAll: 'Semua Level',
    colSuite: 'Suite',
    runSanityModuleBtn: 'Jalankan Sanity pada Modul Ini',
    emptyScenariosTitle: 'Belum Ada Skenario Uji Tersintesis',
    emptyScenariosHint: 'Jalankan Live Web Discovery, pemindaian Git AST, atau Bangun Pipeline SDLC di Step 01 untuk menghasilkan skenario & test case ISO 29119.',
  },
  step05: {
    title: '05. Penemuan Teknis Quad-Modal Otomatis',
    subtitle: 'Kontrak OpenAPI 3.1, ERD Basis Data, Peta Selektor DOM & Brankas Dekompilasi Bundel',
    tabApi: '1. Kontrak API Ditemukan',
    tabErd: '2. Skema Database ERD',
    tabDom: '3. Peta Selektor DOM',
    tabVault: '4. AST Bundel & Audit Rahasia',
    modeAGit: 'Mode A: Koneksi Git / PR',
    modeBArchive: 'Mode B: Unggah Arsip .ZIP',
    modeCStaging: 'Mode C: URL Langsung / Blind Crawl',
    executeDiscovery: 'Jalankan Penemuan Otomatis',
    launchGuided: 'Buka Browser Terpandu',
    authDbConfigBtn: 'Konfigurasi Auth & DB',
    errStagingUrl: 'Masukkan URL staging atau target sebelum membuka browser terpandu.',
    targetApisLabel: 'Milik target',
    thirdPartyApisLabel: 'Pihak ketiga',
    blackBoxSourceLabel: 'Tidak tersedia (black-box)',
    enginesLabel: 'Engine',
    filterAllApis: 'Semua',
    filterTargetApis: 'Target',
    filterThirdPartyApis: 'Pihak ke-3',
  },
  step06: {
    title: '06. Auditor Kesenjangan Spesifikasi vs Kode',
    subtitle: 'Matriks Kesenjangan PRD vs Implementasi & Diff Semantik (Monaco DiffEditor)',
    copyTechDoc: 'Salin Dok Teknis',
    copied: 'Tersalin',
    exportReport: 'Ekspor Laporan',
    searchPlaceholder: 'Saring aturan kesenjangan...',
    rulesMapped: 'Aturan Terpetakan',
    colAuditId: 'ID Audit',
    colVerdict: 'Status Audit',
    colRuleRef: 'Ref Aturan',
    colUserStory: 'User Story',
    colTargetEntity: 'Entitas Target',
    colSeverity: 'Keparahan',
    colTitle: 'Judul Kesenjangan',
  },
  step07: {
    title: '07. Eksekutor Terpadu E2E, API & Beban Sistem',
    subtitle: 'Eksekusi Playwright Fungsional, Probe Kontrak OpenAPI, Uji Beban k6 & Korelasi Bottleneck AST (ISO 29119-4)',
    tabLiveTrace: '1. Aliran Eksekusi Langsung',
    tabScripts: '2. Skrip & Hasil (.spec.ts / .k6.js)',
    tabCiCd: '3. Paket CI/CD',
    tabLiveStream: 'Eksekusi & Telemetri',
    tabAiQa: 'Intelijen Kualitas (8)',
    tabAutomationScripts: 'Skrip Otomasi',
    tabEcosystemHub: 'CI/CD & Integrasi (17)',
    executeFullSuite: 'Jalankan Test Suite',
    patchReport: 'Patch Git (.patch)',
    gatePass: 'GERBANG RILIS: LAYAK PRODUKSI (SLO TERPENUHI)',
    gateFail: 'GERBANG RILIS: DITAHAN (Bottleneck / Kegagalan)',
    applyFix: 'Terapkan Perbaikan DB',
    runAll: 'Jalankan Semua (E2E + k6)',
    runningE2e: 'Menjalankan E2E & API...',
    runningLoad: 'Uji Beban k6',
    runningAst: 'Mengkorelasi AST...',
    reportsLabel: 'LAPORAN:',
    exportHtml: 'Laporan HTML',
    exportMd: 'Markdown (.md)',
    exportBundle: 'JSON / JUnit',
    kpiFunctional: 'Fungsional E2E & API',
    kpiVus: 'Pengguna Virtual k6',
    kpiThroughput: 'Throughput (RPS)',
    kpiLatency: 'Latensi p(95) SLO',
    kpiErrorRate: 'Tingkat Galat',
    passedLabel: 'Lulus',
    failedLabel: 'Gagal',
    activeVusLabel: 'VU Aktif',
    sloPass: 'SLO LULUS',
    sloFail: 'SLO GAGAL',
    executionResultsTitle: 'Hasil Eksekusi Tes',
    executionCoverageLabel: 'Cakupan eksekusi',
    levelColumn: 'Level',
    levelSmoke: 'Smoke',
    levelFunctional: 'Fungsional',
    levelNone: '—',
    durationColumn: 'Durasi',
    statusColumn: 'Status',
    scenarioColumn: 'ID & Skenario',
    filterAll: 'Semua',
    filterPassed: 'Lulus',
    filterNotRun: 'Belum Jalan',
    filterFailed: 'Gagal',
    filterBottleneck: 'Bottleneck',
    smokeOnlyNote: 'Hanya Smoke',
    smokeActualDefault: 'Halaman termuat (HTTP 200, tanpa error JS). Perilaku bisnis belum diverifikasi.',
    notRunLabel: 'Belum dijalankan',
    suggestionNotAppliedBadge: 'Saran, belum diterapkan',
    downloadSuggestionMd: 'Unduh Saran (.md · belum diterapkan)',
    noTraceRecorded: 'Belum ada jejak eksekusi nyata. Jalankan suite untuk merekam telemetri terukur.',
    noQueryPlanRecorded: 'Belum ada query plan database nyata yang teramati.',
    noClustersRecorded: 'Belum ada klaster anomali nyata yang terekam.',
    noGuardrailsExecuted: 'Verifikasi guardrail belum dijalankan.',
    ruleGroundingLabel: 'Keterlacakan Aturan',
    secretScanLabel: 'Pemindaian Kebocoran Rahasia',
    layoutDiffLabel: 'Konsistensi Visual DOM',
    viewportDesktop: 'Desktop',
    viewportTablet: 'Tablet',
    viewportMobile: 'Seluler',
    replayModeBanner: 'Mode Replay: bukan sistem langsung',
    replayModeDesc: 'Pengujian pada fixture replay atau mirror lokal tidak dapat menghasilkan status PRODUCTION_GO.',
    visualDiffPanelTitle: 'Diff Regresi Visual & Persetujuan Baseline',
    visualDiffBaselineCol: 'Baseline',
    visualDiffCurrentCol: 'Saat Ini',
    visualDiffOverlayCol: 'Overlay Diff',
    visualDiffPixelsLabel: 'Piksel Berbeda',
    visualTotalPixelsLabel: 'Total Piksel',
    visualDimensionDeltaLabel: 'Selisih Dimensi',
    visualParityLabel: 'Paritas Visual',
    approveVisualBaselineBtn: 'Setujui Baseline Visual',
    approvingVisualBaselineBtn: 'Menyetujui...',
    visualBaselineApprovedLabel: 'Baseline Disetujui',
    visualNoDiffOverlayLabel: 'Piksel identik (0 perbedaan)',
    profileSmokeFast: 'Smoke (P0 Cepat)',
    profileSanityModule: 'Sanity (Modul / CR)',
    profileFullRegression: 'Full Regression (vs Baseline)',
    runSmokeBtn: 'Jalankan Smoke Test',
    runSanityBtn: 'Jalankan Sanity Test',
    runRegressionBtn: 'Jalankan Full Regression',
    targetModulesLabel: 'Target Modul / CR',
    setAsBaselineBtn: 'Jadikan Run Ini Baseline',
    baselineComparingLabel: 'Baseline',
    noBaselineLabel: 'Belum Ada Baseline',
    loadConfigBtn: 'Konfig Beban (k6)',
    empiricalInspectorTitle: 'Inspektor Bukti Eksekusi Empiris',
    empiricalInspectorEmpty: 'Belum dieksekusi — jalankan profil Smoke, Sanity, atau Regression untuk mengumpulkan bukti empiris.',
    regressionDeltaTitle: 'Delta Regresi',
    deltaRegressed: 'Regressed',
    deltaFixed: 'Diperbaiki',
    deltaStillFailing: 'Masih Gagal',
    deltaUnchanged: 'Stabil',
    deltaColumn: 'Delta',
    suiteColumn: 'Suite',
    leaksFoundZero: '0 Kebocoran',
    leaksFoundCount: 'Kebocoran',
    leakFoundSingular: 'Kebocoran',
    leakFoundPlural: 'Kebocoran',
    noFailuresLabel: 'Tidak Ada Kegagalan',
    preRunDiscoveryLabel: 'Temuan Pra-Run',
    exportOnlyBtn: 'Ekspor Saja',
    exportOnlyTooltipTemplate: 'Templat skrip statis tidak bisa dijalankan di browser — ekspor dan jalankan via CLI',
    exportOnlyTooltipDisconnected: 'Hanya ekspor berkas — integrasi jarak jauh tidak terhubung',
    clustersUnit: 'Klaster',
    pomTabLabel: 'Page Object Model (POM)',
    breakdownFunctionalPassed: 'Lulus Fungsional',
    breakdownSmokePassed: 'Lulus Smoke',
    validationSyntaxOk: 'Sintaks Valid',
    validationSyntaxFailed: 'Sintaks Gagal',
    validationTemplateUnvalidated: 'Templat Belum Divalidasi',
    validationExecutedOk: 'Dieksekusi OK',
    validationExecutedFailed: 'Eksekusi Gagal',
    validationNotRun: 'Belum Diperiksa',
    validationSyntaxWarning: 'Galat sintaks terdeteksi pada skrip yang dihasilkan; periksa sebelum dijalankan.',
  },
  step08: {
    title: '08. Tata Kelola Enterprise, Daftar Risiko & Brankas Merkle',
    subtitle: 'Kepatuhan Multi-Yurisdiksi · Peta Risiko 5x5 · Brankas Audit Merkle',
    tabRegulatory: '1. Kepatuhan Regulasi (UU PDP, POJK, ISO 27001, PCI-DSS)',
    tabRiskVault: '2. Peta Risiko ISO 31000 & Brankas Merkle SOC 2',
    complianceSubtitle: '· Kepatuhan Multi-Yurisdiksi',
    tabScorecard: '1. Kartu Skor Eksekutif',
    tabEvidenceMatrix: '2. Matriks Bukti Kontrol',
    tabSignedBinder: '3. Berkas Audit Tertanda',
    downloadBinder: 'Unduh Berkas',
    riskTitleSuffix: '· Daftar Risiko ISO 31000 & Brankas SOC 2',
    tabHeatmap: 'Peta Risiko 5x5',
    tabSoc2: 'Telemetri SOC 2',
    tabMerkle: 'Brankas Pohon Merkle',
    tabAuditReport: 'Laporan Audit (.md)',
    exportBinder: 'Ekspor Berkas',
    sealTitle: 'Segel integritas (self-signed, kunci lokal)',
    sealTooltip: 'Bukti tanda tangan lokal, bukan non-repudiation pihak ketiga',
    sealScopeTag: 'Self-signed ECDSA · Kunci lokal',
  },
  step09: {
    title: '09. Pemeriksaan Keamanan Otomatis (DAST-lite)',
    subtitle: 'Pemeriksaan Staging Otomatis via guardedFetch (Header, CORS, Metode HTTP, Akses Tanpa Auth, Galat Rinci, Rate Limit). Pentest hanya oleh penguji berwenang.',
    subtitleSuffix: '· Pemeriksaan Keamanan (DAST-lite)',
    tabMatrix: 'Matriks Kerentanan',
    tabHeadersCors: 'Header & CORS',
    tabReport: 'Laporan DAST (.md)',
    runProbe: 'Jalankan DAST-lite',
    probing: 'Menguji Ingress Target...',
    potentialImpactLabel: 'Potensi dampak jika terbuka',
    scopeNotice: 'Tidak mencakup injeksi, logika bisnis, otorisasi lanjutan. Pentest manual tetap diperlukan.',
  },
  step10: {
    title: '10. Pembukti Logika Formal & Invarian (Z3 SMT)',
    subtitle: 'Verifikasi Logika Orde-Pertama & Eliminasi Counter-Example (ISO/IEC 29119-2 · SMT-LIB v2)',
    subtitleSuffix: '· Verifikasi Formal Z3',
    tabInvariants: 'Invarian & Pembuktian',
    tabSmtCode: 'Skrip Logika SMT-LIB v2',
    tabSpecDoc: 'Spesifikasi Formal (.md)',
    runProver: 'Jalankan Pembukti Z3',
    solving: 'Memecahkan Bukti...',
    exportSpec: 'Ekspor Spesifikasi',
  },
  step11: {
    title: '11. Dewan Peninjau Arsitektur (Simulasi Tinjauan Berbasis Aturan)',
    subtitle: 'Simulasi Tinjauan Berbasis Aturan 6 Persona & Evaluasi Segel Tata Kelola (ISO/IEC/IEEE 42010 ARB)',
    subtitleSuffix: '· Simulasi Tinjauan Berbasis Aturan',
    tabDebates: 'Argumen Tinjauan',
    tabSeals: 'Segel Persetujuan',
    tabPacket: 'Paket Tinjauan (.md)',
    conveneArb: 'Jalankan Simulasi Tinjauan',
    convening: 'Mensimulasikan Tinjauan...',
    exportPacket: 'Ekspor Paket',
    verdictLabel: 'Keputusan',
  },
  step12: {
    title: '12. Ringkasan Eksekutif & Library Dokumentasi A–Z',
    subtitle: 'Ringkasan kesiapan Step 01–11 untuk non-teknis, Library 4 Buku A–Z, Kit Integrasi Project Baru & Graf Relasi.',
    readinessLabel: 'Kesiapan',
    exportHtmlPdf: 'Ekspor HTML / PDF',
    exportAzPortal: 'Download Portal Dokumentasi A–Z (.HTML / PDF)',
    saveSnapshot: 'Simpan Snapshot ke Vault',
    savingSnapshot: 'Menyimpan...',
    exportMarkdown: 'Ekspor Markdown',
    tabSummary: '1. Ringkasan Eksekutif (01–11)',
    tabLibrary: '2. Library A–Z (4 Buku)',
    tabIntegration: '3. Kit Integrasi & Kamus Data',
    tabGraph: '4. Graf Teknis & Cypher',
    readinessScoreLabel: 'Skor Kesiapan Rilis:',
    breakdownTitle: 'Ringkasan Verifikasi Siklus Hidup (Step 01–11)',
    stagesUnit: 'Tahapan',
    scopeLabel: 'Cakupan Verifikasi:',
    outcomeLabel: 'Hasil Audit:',
    impactLabel: 'Dampak Bisnis:',
    openStepPrefix: 'Buka',
    guideTitle: 'Direktori & Panduan Pengguna Fitur',
    featuresUnit: 'Fitur',
    controlsLabel: 'Kontrol & Kolom Tersedia:',
    howToUseLabel: 'Panduan Penggunaan:',
    recommendationsTitle: 'Rekomendasi Tindak Lanjut',
    itemsUnit: 'Poin',
    userImpactLabel: 'Dampak Pengguna:',
    actionLabel: 'Saran Tindakan Teknis:',
    previewTab: 'Pembaca Terstruktur',
    markdownTab: 'Sumber Markdown',
    copyReport: 'Salin Laporan',
    stageCol: 'Tahapan',
    statusCol: 'Status',
    outcomeCol: 'Hasil Audit',
    impactCol: 'Dampak Bisnis',
    exportWhitepaper: 'Ekspor Whitepaper',
    regressionCardTitle: 'Perbandingan Regresi vs Snapshot Sebelumnya',
    archPlainTitle: 'Penjelasan Arsitektur As-Is (4 Lapisan)',
    integrationKitTitle: 'Kit Integrasi untuk Project Baru',
    dataDictTitle: 'Master Data Dictionary (Kamus Data)',
    searchDictPlaceholder: 'Saring tabel, kolom, atau arti bisnis...',
    copyBookMd: 'Salin Buku (.md)',
    copyCurl: 'Salin cURL',
    copied: 'Tersalin',
    gateCritFindingsTitle: 'Temuan Keamanan Kritis',
    gateZeroCritFindings: '0 Temuan Kritis',
    gateCritFindingsUnit: 'Temuan Kritis',
    gateCacheTitle: 'Status Cache State',
    gateCacheFresh: 'Cache Mutakhir',
    gateCacheStale: 'Cache Basi (Jalankan Ulang)',
    gateQaReviewTitle: 'Tinjauan QA & Gap Audit',
    gateQaReviewedPrefix: 'Ditinjau',
    gateQaUnreviewed: 'Belum Ditinjau',
    gateQaMarkReviewedBtn: 'Tandai Ditinjau',
    samplePatchBtn: 'Contoh Patch (ilustratif)',
    samplePatchTitle: 'Contoh Patch (ilustratif, tidak untuk diterapkan otomatis)',
    emptyPortfolioTitle: 'Belum Ada Aplikasi Produksi Terkatalog',
    emptyPortfolioHiddenHint: 'proyek uji / fixture saat ini disembunyikan oleh filter. Aktifkan "Tampilkan proyek uji" atau pindai aplikasi di Step 01.',
    emptyPortfolioNoProjectsHint: 'Jalankan Discovery pada Step 01 atau Step 05 untuk mengatalogkan aplikasi enterprise pertama Anda.',
    showFixturesCtaBtn: 'Tampilkan Proyek Uji',
  },
  coverageModel: {
    title: 'Model Cakupan Terukur Mandiri (10 Lapisan · Bobot 100)',
    subtitle: 'Memisahkan kemampuan teoretis vs porsi terbukti berbasis bukti untuk input saat ini',
    capabilityLabel: 'Kemampuan',
    verifiedLabel: 'Terbukti',
    ceilingLabel: 'Batas Atas Input',
    missingInputsTitle: 'Input Kurang untuk Menaikkan Cakupan',
    basisTitle: 'Fakta Dasar Pengukuran',
    expandLayers: 'Lihat Rincian 10 Lapisan',
    collapseLayers: 'Tutup Rincian Lapisan',
    estimatedSectionLabel: 'Estimasi (Model Input)',
    benchmarkSectionLabel: 'Terukur pada benchmark',
    benchmarkDetectionLabel: 'Deteksi Cacat',
    benchmarkRecallLabel: 'Recall Discovery',
    benchmarkFalsePositiveLabel: 'FP Bersih',
    benchmarkFlakeLabel: 'Laju Flake',
    benchmarkNotRunLabel: 'NOT_RUN — jalankan pnpm benchmark untuk mengukur pada fixture sintetis lokal.',
    benchmarkScopeNote: 'Hanya fixture sintetis lokal (bukan bukti akurasi target kantor).',
    nonWebScopeLabel: 'Aplikasi desktop/mobile: belum didukung',
    nonWebScopeNote: 'Di luar cakupan perhitungan persentase web (tidak dihitung sebagai 0% tersembunyi).',
    pillarAutomationLabel: 'Otomasi Pengujian',
    pillarDocumentationLabel: 'Dokumentasi ISO',
    pillarDissectionLabel: 'Bedah Sistem',
  },
  curatorStudio: {
    openBtn: 'Studio Technical Writer',
    title: 'Editor Inline Technical Writer & Pin Studio (Kunci HUMAN_VERIFIED)',
    subtitle: 'Kurasi metadata korporat, narasi operasional, prasyarat, aturan bisnis, dan koordinat pin visual tanpa tertimpa hasil crawl ulang.',
    closeBtn: 'Tutup Studio',
    corpSectionTitle: 'Profil Header & Tata Naskah Dokumen Korporat (DOCX/HTML)',
    companyNameLabel: 'Nama Perusahaan',
    docCodeLabel: 'Kode Dokumen',
    departmentLabel: 'Departemen / Divisi',
    authorLabel: 'Penulis',
    reviewerLabel: 'Peninjau',
    approverLabel: 'Penyetuju',
    saveCorpBtn: 'Simpan Profil Korporat',
    moduleSelectLabel: 'Modul / Layar Target:',
    verifierNameLabel: 'Diverifikasi Oleh:',
    moduleTitleLabel: 'Judul Tampilan Modul',
    narrativeLabel: 'Narasi Operasional & Tujuan Layar',
    prerequisitesLabel: 'Prasyarat & Kapan Digunakan',
    businessRuleLabel: 'Catatan Aturan Bisnis Utama',
    buttonDescLabel: 'Deskripsi Tombol / Kontrol Utama',
    saveVerifiedBtn: 'Simpan sebagai HUMAN_VERIFIED',
    revertAutoBtn: 'Kembalikan ke Hasil Auto-Discovered',
    pinEditorTitle: 'Studio Pin Callout Interaktif pada Screenshot',
    pinEditorHint: 'Geser pin langsung di atas gambar atau ubah koordinat X%/Y%, sunting label, atau sembunyikan pin sebelum ekspor DOCX/HTML.',
    pinLabelCol: 'Label Pin',
    pinVisibleLabel: 'Tampil',
    pinHiddenLabel: 'Sembunyi',
    addPinBtn: '+ Tambah Pin',
    deletePinBtn: 'Hapus',
    pinsListTitle: 'Daftar Pin Callout',
    liveShotMissingNotice: 'Screenshot langsung belum tersedia — menampilkan blueprint wireframe UI ISO 26514 untuk penempatan pin interaktif.',
    noModulesNotice: 'Belum ada modul terpetakan. Jalankan Discovery pada Langkah 01/05 atau simpan Profil Korporat di atas.',
    savePinsBtn: 'Kunci Tata Letak Pin (HUMAN_VERIFIED)',
    driftWarning: 'Perubahan Sumber Terdeteksi: Kontrol UI pada crawl terbaru berubah — harap tinjau ulang naskah terkunci.',
    savedNotice: 'Terkunci aman di Vault (.onespec-vault/curations/) dengan status HUMAN_VERIFIED.',
    workflowStep1: '1. Header Korporat',
    workflowStep2: '2. Narasi & Aturan Modul',
    workflowStep3: '3. Pin Visual & Kunci',
    progressLabel: 'Modul Terkunci',
    corpToggleEdit: 'Edit Profil',
    corpToggleHide: 'Tutup',
    corpEmptyHint: 'Isi Nama Perusahaan & Kode Dokumen untuk header DOCX',
    unsavedBadge: 'Perubahan belum disimpan',
    saveAllBtn: 'Simpan & Kunci Modul (Narasi + Pin)',
    spreadPinsBtn: 'Rapikan Pin',
    spreadPinsTitle: 'Otomatis sebar pin yang menumpuk agar tidak saling tindih',
    clickToPlaceHint: 'Klik pada gambar atau geser untuk memindahkan pin terpilih',
    prevModuleBtn: 'Sebelumnya',
    nextModuleBtn: 'Berikutnya',
    openBtnTooltip: 'Kurasi header DOCX korporat, narasi operasional, dan pin callout screenshot dengan kunci anti-timpa HUMAN_VERIFIED',
  },
  dataDriven: {
    toggleBtn: 'Matriks Data-Driven',
    tabLabel: '5. Matriks Data-Driven',
    backToRtmBtn: 'Kembali ke RTM',
    title: 'Matriks Pengujian Data-Driven (CSV / XLSX ↔ Runner)',
    subtitle: 'Impor atau sunting data uji per baris, eksekusi nyata terhadap API atau form UI, dan tulis hasil kembali ke Workbook Excel QA.',
    uploadBtn: 'Impor CSV / XLSX',
    exportCsvBtn: 'Templat CSV',
    exportXlsxBtn: 'Templat XLSX',
    exportMatrixXlsxBtn: 'Ekspor Matriks (.xlsx)',
    autoSeedBtn: 'Isi Contoh Otomatis',
    addRowBtn: 'Tambah Baris Data',
    runMatrixBtn: 'Jalankan Matriks',
    runningLabel: 'Menjalankan...',
    modeApi: 'Mode Payload API',
    modeUi: 'Mode Form UI',
    endpointLabel: 'Endpoint / Rute Target',
    customPathOption: 'Ketik path kustom...',
    endpointPlaceholder: '/api/... atau path rute',
    colRowId: 'ID Baris',
    colType: 'Tipe Dataset',
    colTargetTc: 'Target TC',
    colInputs: 'Input Data (JSON)',
    colExpected: 'Hasil Harapan',
    colActual: 'Hasil Aktual Empiris',
    colVerdict: 'Vonis',
    emptyNotice: 'Unggah berkas CSV/XLSX, klik Isi Contoh Otomatis, atau tambahkan baris data.',
  },
  schemathesis: {
    cardTitle: 'Schemathesis OpenAPI Fuzzer',
    badgeReady: 'CLI Siap',
    badgeNotInstalled: 'Belum Terpasang',
    badgeProdBlocked: 'Diblokir (Produksi)',
    runFuzzBtn: 'Jalankan Fuzz',
    runningLabel: 'Menguji...',
    installHintLabel: 'Perintah Instalasi:',
    copyCliBtn: 'Salin CLI',
    copiedCliLabel: 'Tersalin!',
    findingsLabel: 'Pemeriksaan',
    notRunNotice: 'Menunggu instalasi binary CLI / Docker lokal serta target non-produksi.',
  },
};

export interface StudioLocaleNotice {
  visible: boolean;
  message: string;
  dismiss: () => void;
}

export interface StudioLocaleContextValue {
  locale: StudioLocale;
  setLocale: (loc: StudioLocale) => void;
  copy: StudioCopy;
  localeNotice: StudioLocaleNotice;
}

const StudioLocaleContext = createContext<StudioLocaleContextValue>({
  locale: 'en',
  setLocale: () => {},
  copy: EN_COPY,
  localeNotice: {
    visible: false,
    message: '',
    dismiss: () => {},
  },
});

export function getTranslation(locale: StudioLocale): StudioCopy {
  return locale === 'id' ? ID_COPY : EN_COPY;
}

export function StudioLocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<StudioLocale>('en');
  const [noticeVisible, setNoticeVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('onespec_studio_locale');
      if (saved === 'en' || saved === 'id') {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      }
    } catch {}
  }, []);

  const setLocale = useCallback((next: StudioLocale) => {
    setLocaleState((prev) => {
      if (prev !== next) {
        try {
          const alreadyNotified = localStorage.getItem('onespec_locale_notice_shown');
          if (!alreadyNotified) {
            setNoticeVisible(true);
          }
        } catch {
          setNoticeVisible(true);
        }
      }
      return next;
    });
    try {
      localStorage.setItem('onespec_studio_locale', next);
      document.documentElement.lang = next;
    } catch {}
  }, []);

  const dismissNotice = useCallback(() => {
    setNoticeVisible(false);
    try {
      localStorage.setItem('onespec_locale_notice_shown', 'true');
    } catch {}
  }, []);

  const noticeMessage = useMemo(() => {
    return locale === 'id'
      ? 'Bahasa antarmuka diubah. Data hasil kompilasi & penjelajahan proyek tetap dipertahankan dalam bahasa sumber asli.'
      : 'Interface language updated. Compiled project artifacts and discovery data remain in their original source language.';
  }, [locale]);

  const localeNotice: StudioLocaleNotice = useMemo(() => ({
    visible: noticeVisible,
    message: noticeMessage,
    dismiss: dismissNotice,
  }), [noticeVisible, noticeMessage, dismissNotice]);

  const copy = useMemo(() => (locale === 'id' ? ID_COPY : EN_COPY), [locale]);

  const value = useMemo(
    () => ({ locale, setLocale, copy, localeNotice }),
    [locale, setLocale, copy, localeNotice]
  );

  return <StudioLocaleContext.Provider value={value}>{children}</StudioLocaleContext.Provider>;
}

export function useStudioLocale(): StudioLocaleContextValue {
  return useContext(StudioLocaleContext);
}

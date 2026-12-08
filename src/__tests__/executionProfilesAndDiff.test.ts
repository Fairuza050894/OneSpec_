import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  classifyDefaultSuiteType,
  filterTestCasesByProfile,
  computeRegressionDiff,
} from '@/services/testing/executionProfileService';
import { evaluateReleaseGate } from '@/lib/releaseGate';
import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { automationBundleExportService } from '@/services/automationBundleExportService';
import {
  normalizeBilingualScenarioText,
  synthesizeFourQaDeliverables,
} from '@/services/rtmSynthesizer';
import { computeUnifiedQualityMetrics } from '@/services/sdlcCompiler';
import { containsLegacyMockStage } from '@/lib/legacyTraceScrubber';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { RunnerTelemetryTab } from '@/components/runner/RunnerTelemetryTab';
import { RunnerQualityIntelligenceTab } from '@/components/runner/RunnerQualityIntelligenceTab';
import { RunnerIntegrationsTab } from '@/components/runner/RunnerIntegrationsTab';
import { DEFAULT_PILLAR_STATUSES, getDefaultToolStatuses } from '@/components/runner/runnerDefaults';
import { toolProbeService } from '@/services/toolProbeService';
import { aiAugmentedQaService } from '@/services/aiAugmentedQaService';
import { generatePomFilesFromCompiledState } from '@/services/testing/pomGenerator';
import type { ExecutionRunRecord } from '@/types/sdlc';

test('P1-05 (1): ISO 29119 suite classification & profile filtering (SMOKE, SANITY, REGRESSION)', () => {
  const cases = [
    { testId: 'AUTH-01', moduleId: 'MOD-01', scenarioType: 'POSITIVE', testTitle: 'Verify Login Form Render' },
    { testId: 'AUTH-02', moduleId: 'MOD-01', scenarioType: 'POSITIVE', testTitle: 'Valid credentials sign-in' },
    { testId: 'TC-003', moduleId: 'MOD-02', scenarioType: 'POSITIVE', testTitle: 'Exercise search input inside listing' },
    { testId: 'TC-004', moduleId: 'MOD-02', scenarioType: 'BOUNDARY_3PT', testTitle: 'BVA length limit validation', category: 'BOUNDARY_FORMAT' },
    { testId: 'TC-005', moduleId: 'MOD-03', scenarioType: 'NEGATIVE_INPUT', testTitle: 'Enforce required field before mutation' },
  ];

  assert.equal(classifyDefaultSuiteType(cases[0]), 'SMOKE');
  assert.equal(classifyDefaultSuiteType(cases[2]), 'SANITY');
  assert.equal(classifyDefaultSuiteType(cases[3]), 'REGRESSION');

  const smokeFilter = filterTestCasesByProfile(cases, 'SMOKE');
  assert.equal(smokeFilter.failFast, true);
  assert.deepEqual(smokeFilter.selectedCases.map((c) => c.testId), ['AUTH-01', 'AUTH-02']);

  const sanityMod2 = filterTestCasesByProfile(cases, 'SANITY', { moduleIds: ['MOD-02'] });
  assert.equal(sanityMod2.failFast, false);
  // Scoped MOD-02 sanity includes critical auth smoke (AUTH-01/02) + MOD-02 SANITY, excludes BVA & MOD-03
  assert.deepEqual(sanityMod2.selectedCases.map((c) => c.testId), ['AUTH-01', 'AUTH-02', 'TC-003']);

  const regressionAll = filterTestCasesByProfile(cases, 'REGRESSION');
  assert.equal(regressionAll.selectedCases.length, 5);
  assert.equal(regressionAll.skippedCount, 0);
});

test('P1-05 (2): Run-to-Run Regression Diff engine classifies REGRESSED/FIXED/STILL_FAILING/UNCHANGED and blocks gate', () => {
  const baseline: ExecutionRunRecord = {
    runId: 'RUN-BASE-001',
    projectId: 'proj-p105-diff',
    profile: 'REGRESSION',
    targetUrl: 'http://127.0.0.1:3000',
    executedAt: '2026-12-01T10:00:00.000Z',
    isBaseline: true,
    results: [
      { tcId: 'TC-001', moduleId: 'MOD-01', suiteType: 'SMOKE', status: 'PASS', assertionLevel: 'FUNCTIONAL', durationMs: 120, provenance: 'MEASURED_PLAYWRIGHT' },
      { tcId: 'TC-002', moduleId: 'MOD-01', suiteType: 'SANITY', status: 'FAIL', assertionLevel: 'FUNCTIONAL', durationMs: 210, provenance: 'MEASURED_PLAYWRIGHT' },
      { tcId: 'TC-003', moduleId: 'MOD-02', suiteType: 'SANITY', status: 'FAIL', assertionLevel: 'FUNCTIONAL', durationMs: 180, provenance: 'MEASURED_PLAYWRIGHT' },
      { tcId: 'TC-004', moduleId: 'MOD-02', suiteType: 'REGRESSION', status: 'PASS', assertionLevel: 'FUNCTIONAL', durationMs: 95, provenance: 'MEASURED_PLAYWRIGHT' },
    ],
    summary: { total: 4, passed: 2, failed: 2, notRun: 0, durationMs: 1200, functionalCount: 4, smokeCount: 0 },
  };

  const current: ExecutionRunRecord = {
    runId: 'RUN-CUR-002',
    projectId: 'proj-p105-diff',
    profile: 'REGRESSION',
    targetUrl: 'http://127.0.0.1:3000',
    executedAt: '2026-12-02T10:00:00.000Z',
    results: [
      { tcId: 'TC-001', moduleId: 'MOD-01', suiteType: 'SMOKE', status: 'FAIL', assertionLevel: 'FUNCTIONAL', durationMs: 130, provenance: 'MEASURED_PLAYWRIGHT', errorMessage: 'HTTP 500' },
      { tcId: 'TC-002', moduleId: 'MOD-01', suiteType: 'SANITY', status: 'PASS', assertionLevel: 'FUNCTIONAL', durationMs: 190, provenance: 'MEASURED_PLAYWRIGHT' },
      { tcId: 'TC-003', moduleId: 'MOD-02', suiteType: 'SANITY', status: 'FAIL', assertionLevel: 'FUNCTIONAL', durationMs: 165, provenance: 'MEASURED_PLAYWRIGHT' },
      { tcId: 'TC-004', moduleId: 'MOD-02', suiteType: 'REGRESSION', status: 'PASS', assertionLevel: 'FUNCTIONAL', durationMs: 88, provenance: 'MEASURED_PLAYWRIGHT' },
      { tcId: 'TC-005', moduleId: 'MOD-02', suiteType: 'REGRESSION', status: 'NOT_RUN', assertionLevel: 'SMOKE', durationMs: null, provenance: 'NOT_RUN' },
    ],
    summary: { total: 5, passed: 2, failed: 2, notRun: 1, durationMs: 1150, functionalCount: 4, smokeCount: 0 },
  };

  const diff = computeRegressionDiff(current, baseline);
  assert.equal(diff.regressedCount, 1);
  assert.equal(diff.fixedCount, 1);
  assert.equal(diff.stillFailingCount, 1);
  assert.equal(diff.unchangedPassCount, 1);
  assert.equal(diff.notRunCount, 1);
  assert.equal(diff.gateRecommendation, 'NO_GO');

  const statusByTc = new Map(diff.items.map((item) => [item.tcId, item.diffStatus]));
  assert.equal(statusByTc.get('TC-001'), 'REGRESSED');
  assert.equal(statusByTc.get('TC-002'), 'FIXED');
  assert.equal(statusByTc.get('TC-003'), 'STILL_FAILING');
  assert.equal(statusByTc.get('TC-004'), 'UNCHANGED_PASS');
  assert.equal(statusByTc.get('TC-005'), 'NOT_RUN');

  // Even if all executed rows passed in the latest Sanity subset, prior regression count > 0 forces NO_GO
  const gate = evaluateReleaseGate(
    [{ verdict: 'PASSED', assertionLevel: 'FUNCTIONAL', provenance: 'MEASURED_PLAYWRIGHT' }],
    { baselineDiff: diff }
  );
  assert.equal(gate, 'NO_GO');
});

test('P1-05 (3): Generated Playwright specs include native @smoke / @sanity / @regression tags', () => {
  const synthSpec = automationSynthesizerService.generatePlaywrightSpec({
    appName: 'EnterpriseApp',
    targetUrl: 'https://staging.example.test',
    rtmRows: [
      {
        testId: 'TC-001',
        moduleId: 'MOD-01',
        moduleName: 'Orders',
        pagePath: '/orders',
        brdRef: 'BR-01',
        prdRef: 'US-01',
        validationRef: 'VR-01',
        scenarioType: 'POSITIVE',
        testTitle: 'Verify initial load of Orders table',
        testObjective: 'Initial render',
        preconditions: 'None',
        testDataInput: '{}',
        expectedOutcome: 'Table visible',
        suiteType: 'SMOKE',
        verificationLayers: { uiResult: 'Visible', apiResponse: '200 OK', databaseOutcome: 'Committed' },
        manualSteps: [],
        automationParityStatus: 'READY_FOR_STAGE_2',
        gherkinSnippet: '',
        executionPriorityTier: 'P0_CRITICAL_SMOKE',
        mlRiskPriorityScore: 90,
        locatorStabilityScore: 90,
        selfHealingLocatorChain: ['main'],
      },
      {
        testId: 'TC-002',
        moduleId: 'MOD-01',
        moduleName: 'Orders',
        pagePath: '/orders',
        brdRef: 'BR-01',
        prdRef: 'US-01',
        validationRef: 'VR-02',
        scenarioType: 'NEGATIVE_INPUT',
        testTitle: 'Reject missing order reference',
        testObjective: 'Validation',
        preconditions: 'None',
        testDataInput: '{}',
        expectedOutcome: '422 Error',
        suiteType: 'SANITY',
        verificationLayers: { uiResult: 'Error shown', apiResponse: '422', databaseOutcome: 'No insert' },
        manualSteps: [],
        automationParityStatus: 'READY_FOR_STAGE_2',
        gherkinSnippet: '',
        executionPriorityTier: 'P1_CORE_REGRESSION',
        mlRiskPriorityScore: 75,
        locatorStabilityScore: 85,
        selfHealingLocatorChain: ['form'],
      },
      {
        testId: 'TC-003',
        moduleId: 'MOD-01',
        moduleName: 'Orders',
        pagePath: '/orders',
        brdRef: 'BR-01',
        prdRef: 'US-01',
        validationRef: 'VR-03',
        scenarioType: 'BOUNDARY_3PT',
        testTitle: 'Enforce 255-char BVA boundary',
        testObjective: 'BVA',
        preconditions: 'None',
        testDataInput: '{}',
        expectedOutcome: 'Rejected at max+1',
        suiteType: 'REGRESSION',
        verificationLayers: { uiResult: 'Rejected', apiResponse: '422', databaseOutcome: 'Rollback' },
        manualSteps: [],
        automationParityStatus: 'READY_FOR_STAGE_2',
        gherkinSnippet: '',
        executionPriorityTier: 'P2_EDGE_AND_BVA',
        mlRiskPriorityScore: 60,
        locatorStabilityScore: 80,
        selfHealingLocatorChain: ['input'],
      },
    ],
  });

  assert.match(synthSpec, /tag:\s*\['@smoke'\]/);
  assert.match(synthSpec, /tag:\s*\['@sanity',\s*'@mod-01'\]/);
  assert.match(synthSpec, /tag:\s*\['@regression'\]/);

  const bundleSpec = automationBundleExportService.generatePlaywrightSpecTs({
    appName: 'EnterpriseApp',
    targetUrl: 'https://staging.example.test',
    discoveredFeatureModules: [
      {
        moduleId: 'MOD-01',
        moduleName: 'Orders',
        routePath: '/orders',
        title: 'Orders',
        interactiveButtons: ['Add'],
        inputFields: [],
        headings: ['Orders'],
      } as any,
    ],
    rtmRows: [
      {
        testId: 'TC-BVA-01',
        moduleId: 'MOD-01',
        moduleName: 'Orders',
        pagePath: '/orders',
        brdRef: 'BR-01',
        prdRef: 'US-01',
        validationRef: 'VR-03',
        scenarioType: 'BOUNDARY_3PT',
        testTitle: 'Enforce 255-char BVA limit on Orders',
        testObjective: 'BVA',
        preconditions: 'None',
        testDataInput: '{}',
        expectedOutcome: 'Rejected at max+1',
        suiteType: 'REGRESSION',
        verificationLayers: { uiResult: 'Rejected', apiResponse: '422', databaseOutcome: 'Rollback' },
        manualSteps: [],
        automationParityStatus: 'READY_FOR_STAGE_2',
        gherkinSnippet: '',
        executionPriorityTier: 'P2_EDGE_AND_BVA',
        mlRiskPriorityScore: 60,
        locatorStabilityScore: 80,
        selfHealingLocatorChain: ['input'],
      },
    ],
  } as any);
  assert.match(bundleSpec, /'@smoke'/);
  assert.match(bundleSpec, /'@sanity'/);
  assert.match(bundleSpec, /'@regression'/);
});

test('P1-05 (4): EvidenceChip localization under locale="en" & bilingual scenario text normalization', () => {
  const checkedProvenances = [
    { provenance: 'MEASURED_PLAYWRIGHT', expected: 'Playwright Empirical' },
    { provenance: 'EMPIRICAL_API', expected: 'API Empirical' },
    { provenance: 'MEASURED_HTTP_PROBE', expected: 'HTTP Probe' },
    { provenance: 'STATIC_ANALYSIS', expected: 'Static' },
    { provenance: 'INFERRED', expected: 'Inferred' },
    { provenance: 'NOT_RUN', expected: 'Not Run' },
  ] as const;

  const indonesianLeakTokens = ['Inferensi', 'Belum dijalankan', 'Probe HTTP', 'Statik'];
  for (const item of checkedProvenances) {
    const html = renderToStaticMarkup(
      React.createElement(EvidenceChip, { provenance: item.provenance, locale: 'en' })
    );
    assert.ok(html.includes(item.expected), `Expected English chip label "${item.expected}" in ${html}`);
    for (const idToken of indonesianLeakTokens) {
      assert.equal(html.includes(idToken), false, `EN EvidenceChip leaked ID token "${idToken}": ${html}`);
    }
  }

  const normalizedEn = normalizeBilingualScenarioText(
    'Memastikan halaman login (/login) merender kolom kredensial (Username, Password), tombol Masuk, dan status HTTP 200 tanpa kebocoran sesi.',
    'en'
  );
  assert.equal(normalizedEn.includes('Memastikan'), false);
  assert.ok(normalizedEn.includes('Ensure login page'));
});

test('P1-05 (5): Zero Inferred PASS enforcement in RTM synthesis & Unified Quality Metrics', () => {
  const synth = synthesizeFourQaDeliverables([], {
    appName: 'ZeroInferredCheck',
    targetUrl: 'https://zero-inferred.test',
    locale: 'en',
  });
  assert.equal(synth.rtmRows.length, 0, 'Empty crawl must not invent a target module or test cases');
  for (const row of synth.rtmRows) {
    assert.equal(row.executionVerdict, 'NOT_RUN', `${row.testId} must initialize as NOT_RUN`);
    assert.equal(row.assertionLevel, 'NONE', `${row.testId} must initialize assertionLevel=NONE`);
    assert.equal(row.provenance, 'NOT_RUN', `${row.testId} must initialize provenance=NOT_RUN`);
    assert.equal(row.durationMs, null, `${row.testId} must not fabricate duration before execution`);
  }
  assert.equal(synth.uatFlows.length, 0, 'Empty crawl must not synthesize UAT for an invented module');

  const emptyModuleSynthesis = synthesizeFourQaDeliverables([], { appName: 'Target', targetUrl: 'https://zero-inferred.test', locale: 'en', featureModules: [{
    moduleId: 'MOD-01', moduleName: 'Orders', routePath: '/orders', fullUrl: 'https://zero-inferred.test/orders',
    pageHeading: 'Orders', hasDataTable: true, tableColumns: ['Order'], sampleRowData: [], searchFilterSelectors: [],
    formsAndModals: [], triggeredApis: [], observedAnomalies: [],
  }] });
  assert.ok(emptyModuleSynthesis.rtmRows.every((row) => row.executionVerdict === 'NOT_RUN' && row.httpStatus === undefined && row.apiEndpoint === 'NOT_OBSERVED'));
  assert.equal(emptyModuleSynthesis.bugReports.length, 0, 'Specification gaps must not appear as observed defects');

  // Even if callers feed static/inferred rows labeled PASSED, computeUnifiedQualityMetrics refuses to count them
  const quality = computeUnifiedQualityMetrics({
    rtmRows: [
      { testId: 'TC-999', executionVerdict: 'PASSED', assertionLevel: 'FUNCTIONAL', provenance: 'INFERRED' } as any,
      { testId: 'TC-998', executionVerdict: 'PASSED', assertionLevel: 'FUNCTIONAL', provenance: 'STATIC_ANALYSIS' } as any,
    ],
  } as any);
  assert.equal(quality.executionCoverage.value, 0);
  assert.equal(quality.assertions.value, null);
  assert.equal(quality.assertions.provenance, 'NOT_RUN');
  assert.equal(quality.releaseGateStatus, 'NOT_EXECUTED');
});

test('P1-05 (6): Vault ExecutionRun isolation across projects & legacy mock trace scrubbing', () => {
  const projA = `p105-unit-proj-a-${Date.now()}`;
  const projB = `p105-unit-proj-b-${Date.now()}`;

  try {
    const runA: ExecutionRunRecord = {
      runId: 'RUN-A-01',
      projectId: projA,
      profile: 'SMOKE',
      targetUrl: 'http://127.0.0.1:3000',
      executedAt: '2026-12-02T12:00:00.000Z',
      results: [
        { tcId: 'AUTH-01', moduleId: 'MOD-01', suiteType: 'SMOKE', status: 'PASS', assertionLevel: 'FUNCTIONAL', durationMs: 210, provenance: 'MEASURED_PLAYWRIGHT' },
      ],
      summary: { total: 1, passed: 1, failed: 0, notRun: 0, durationMs: 420, functionalCount: 1, smokeCount: 0 },
    };

    workspaceVaultService.saveExecutionRun(projA, runA, { setAsBaseline: true });
    const loadedBaselineA = workspaceVaultService.getActiveBaselineRun(projA);
    assert.equal(loadedBaselineA?.runId, 'RUN-A-01');
    assert.equal(workspaceVaultService.getActiveBaselineRun(projB), null);
    assert.equal(workspaceVaultService.listExecutionRuns(projB).length, 0);

    // Scrubber detects pre-V5 mock strings while accepting valid real payloads
    assert.equal(
      containsLegacyMockStage({ componentSource: 'src/services/' + 'handler.ts:88' }),
      true
    );
    assert.equal(
      containsLegacyMockStage({ outputPayload: 'Transaction ' + 'isolation evaluated' }),
      true
    );
    assert.equal(
      containsLegacyMockStage({ componentSource: 'PlaywrightRunner', outputPayload: 'HTTP 200 OK' }),
      false
    );
  } finally {
    // Cleanup temporary vault run directories
    const fs = require('node:fs');
    const path = require('node:path');
    for (const slug of [projA, projB]) {
      const p = path.join(process.cwd(), '.onespec-vault/runs', slug);
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
    }
  }
});

test('P1-05B (7): Empirical inspector emits zero fallback step cards when NOT_RUN and renders real recorded steps when PASSED', () => {
  const scrubberLeakPayload = { outputPayload: 'DOM Event: ' + 'submit dispatched' };
  assert.equal(containsLegacyMockStage(scrubberLeakPayload), true);

  const tcNotRun = {
    testId: 'TC-NOTRUN-01',
    title: 'Verify sign-in route gate',
    ruleRef: 'VR-01',
    userStoryRef: 'US-01',
    moduleId: 'MOD-01',
    moduleName: 'Authentication',
    suiteType: 'SMOKE' as const,
    scenarioType: 'POSITIVE' as const,
    verdict: 'NOT_RUN' as const,
    assertionLevel: 'SMOKE' as const,
    provenance: 'NOT_RUN' as const,
    durationMs: null,
    httpStatus: null,
    expectedHttpStatus: 200,
    steps: [],
  };

  const notRunHtml = renderToStaticMarkup(
    React.createElement(RunnerTelemetryTab, {
      isId: false,
      functionalResults: [tcNotRun],
      passedCount: 0,
      warningCount: 0,
      failedCount: 0,
      executedCount: 0,
      notRunCount: 1,
      smokeOnlyCount: 0,
      totalCases: 1,
      isK6Probe: false,
      k6Metrics: null,
      selectedVus: 50,
      selectedDuration: 30,
      epCount: 0,
      visualParityPercent: null,
      e3ShiftedPins: null,
      activeTrace: {
        testId: 'TC-NOTRUN-01',
        testTitle: 'Verify sign-in route gate',
        scenarioType: 'POSITIVE',
        ruleRef: 'VR-01',
        totalDurationMs: 0,
        overallVerdict: 'NOT_RUN',
        stages: [
          {
            id: 'STAGE-UI',
            label: '1. Playwright ' + 'UI Action',
            stageNumber: 1,
            stageType: 'UI_ACTION' as const,
            componentSource: "page.locator('#username')",
            inputPayload: 'user',
            outputPayload: 'DOM Event: ' + 'submit dispatched',
            latencyMs: 32,
            status: 'NOMINAL' as const,
          },
        ],
      },
      pipelineViewMode: 'CARDS',
      setPipelineViewMode: () => {},
      effectiveTargetUrl: 'https://example.test',
      handleDownloadMigrationSql: () => {},
      isRunningAll: false,
      activeRunningStageIndex: -1,
      onSelectStage: () => {},
      hasCompletedRun: false,
      selectedTestId: 'TC-NOTRUN-01',
    })
  );

  assert.ok(notRunHtml.includes('data-testid="empirical-inspector-not-run"'), 'NOT_RUN case must render empirical not-run box');
  assert.ok(!notRunHtml.includes('Playwright ' + 'UI Action'), 'NOT_RUN case must NEVER render fallback Playwright UI Action card');
  assert.ok(!notRunHtml.includes('DOM Event: ' + 'submit dispatched'), 'NOT_RUN case must NEVER render fallback DOM Event trace');
  assert.ok(!notRunHtml.includes("page.locator('#username')"), 'NOT_RUN case must NEVER render fallback #username locator');

  const tcPassed = {
    ...tcNotRun,
    testId: 'TC-PASS-02',
    verdict: 'PASSED' as const,
    assertionLevel: 'FUNCTIONAL' as const,
    provenance: 'MEASURED_PLAYWRIGHT' as const,
    durationMs: 47,
    httpStatus: 200,
    evidence: {
      steps: [
        {
          label: 'Click authenticated portal submit button',
          locator: '[data-testid="auth-submit-btn"]',
          action: 'click',
          expected: 'HTTP 200',
          actual: 'HTTP 200',
          status: 'PASS' as const,
          durationMs: 47,
        },
      ],
    },
  };

  const passedHtml = renderToStaticMarkup(
    React.createElement(RunnerTelemetryTab, {
      isId: false,
      functionalResults: [tcPassed],
      passedCount: 1,
      warningCount: 0,
      failedCount: 0,
      executedCount: 1,
      notRunCount: 0,
      smokeOnlyCount: 0,
      totalCases: 1,
      isK6Probe: false,
      k6Metrics: null,
      selectedVus: 50,
      selectedDuration: 30,
      epCount: 0,
      visualParityPercent: null,
      e3ShiftedPins: null,
      activeTrace: null,
      pipelineViewMode: 'CARDS',
      setPipelineViewMode: () => {},
      effectiveTargetUrl: 'https://example.test',
      handleDownloadMigrationSql: () => {},
      isRunningAll: false,
      activeRunningStageIndex: -1,
      onSelectStage: () => {},
      hasCompletedRun: true,
      selectedTestId: 'TC-PASS-02',
    })
  );

  assert.ok(passedHtml.includes('Click authenticated portal submit button'), 'Real evidence step label must render for PASSED TC');
  assert.ok(
    passedHtml.includes('[data-testid="auth-submit-btn"]') ||
      passedHtml.includes('[data-testid=&quot;auth-submit-btn&quot;]'),
    'Real evidence step locator must render for PASSED TC'
  );
  assert.ok(passedHtml.includes('47ms'), 'Real evidence step duration must render for PASSED TC');
});

test('P1-05B (8): Security & Grounding penalizes secret leaks (<100%) and uses exact singular 1 Leak Found grammar', () => {
  const baseState = {
    appName: 'Enterprise Billing',
    targetUrl: 'https://billing.example.test',
    rtmRows: [],
    discoveredModules: [],
    discoveredFeatureModules: [],
    apiEndpoints: [],
    domBindings: [],
    testCases: [],
  } as unknown as Parameters<typeof aiAugmentedQaService.evaluateAiQaCapabilities>[0];

  const caps = aiAugmentedQaService.evaluateAiQaCapabilities(baseState);
  const liveQaWithSecretLeak = {
    summary: {
      executedAt: '2026-12-03T10:00:00.000Z',
      durationMs: 120,
      targetUrl: 'https://billing.example.test',
      appName: 'Enterprise Billing',
      overallMaturityGrade: 'BETTER' as const,
      overallPassRatePercent: 80,
      enginesCount: 5,
      enginesPassed: 4,
    },
    engine1MultiViewport: {
      status: 'DETERMINISTIC_AST_TELEMETRY' as const,
      desktop: { viewport: '1366x768 (Desktop)' as const, testedRoutesCount: 0, avgDomContentLoadedMs: 0, consoleErrorsCount: 0, interactiveElementsCount: 0, routes: [] },
      mobile: { viewport: '390x844 (Mobile Touch)' as const, testedRoutesCount: 0, horizontalOverflowDetected: false, overflowRoutes: [], avgDomContentLoadedMs: 0, routes: [] },
    },
    engine2ApiBvaFuzzing: { totalEndpointsTested: 0, positiveContractPassCount: 0, bvaProbesPassCount: 0, unauthenticatedGatePassCount: 0, avgLatencyMs: 0, endpoints: [] },
    engine3VisualDomDiff: { status: 'NOT_RUN' as const, provenance: 'NOT_RUN' as const, projectId: null, baselineSnapshotId: null, comparedSnapshotId: null, modulesChecked: 0, visualCalloutPinsShifted: 0, buttonInventoryDelta: { added: 0, removed: 0, unchanged: 0 }, sharpImageBufferVerified: false, visualParity: null, visualParityPercent: null },
    engine4AiQaCapabilities: caps,
    engine5AiGuardrailsAudit: {
      zeroHallucinatedTests: { groundingScorePercent: 100, status: 'PASS' as const, verifiedRulesCount: 5, evidence: '5 rules verified' },
      zeroFalseConfidence: { liveEmpiricalCount: 1, staticAstCount: 4, status: 'PASS' as const, evidence: 'Strict provenance' },
      zeroDataLeakage: { piiMaskingActive: true, unmaskedSecretsFound: 1, status: 'FAIL' as const, evidence: '1 unmasked bearer header flagged' },
      zeroFlakyAiAdvice: { robustLocatorPercent: 95, status: 'PASS' as const, evidence: '95%' },
      zeroWeakAssertions: { strongAssertionPercent: 90, status: 'PASS' as const, evidence: '90%' },
      maturityRating: 'BETTER' as const,
    },
  };

  const qaHtml = renderToStaticMarkup(
    React.createElement(RunnerQualityIntelligenceTab, {
      totalCases: 5,
      posCount: 3,
      negCount: 2,
      bvaCount: 0,
      executedCount: 0,
      failedCount: 0,
      executionRunCount: 0,
      isId: false,
      visualParityPercent: null,
      e3ShiftedPins: null,
      k6Metrics: null,
      selectedVus: 50,
      liveQaReport: liveQaWithSecretLeak,
      pillarStatuses: DEFAULT_PILLAR_STATUSES,
      handleRunSinglePillar: () => {},
    })
  );

  assert.ok(qaHtml.includes('1 Leak Found'), 'Quality Intelligence must render singular 1 Leak Found');
  assert.ok(!qaHtml.includes('1 Leaks Found'), 'Quality Intelligence must never render ungrammatical 1 Leaks Found');

  const secCardStart = qaHtml.indexOf('SECURITY &amp; GROUNDING');
  const secCardEnd = qaHtml.indexOf('AI Failure Diagnostics', secCardStart);
  const secCardSlice = qaHtml.slice(secCardStart, secCardEnd > secCardStart ? secCardEnd : secCardStart + 2500);
  assert.ok(
    secCardSlice.includes('>80<') || secCardSlice.includes('80%'),
    'Security & Grounding must penalize FAIL secret scan to 80%'
  );
  assert.ok(!secCardSlice.includes('>100<'), 'SECURITY & GROUNDING card must NOT show 100% when Secret Redaction Scan fails');
});

test('P1-05B (9): Quality Intelligence suppresses Determinism score & static cluster cards when executedCount === 0', () => {
  const emptyState = {
    appName: 'Clean App',
    targetUrl: 'https://clean.example.test',
    rtmRows: [],
    discoveredModules: [],
    discoveredFeatureModules: [],
    apiEndpoints: [],
    domBindings: [],
    testCases: [],
    executionRuns: [],
  } as unknown as Parameters<typeof aiAugmentedQaService.evaluateAiQaCapabilities>[0];

  const aiReport = aiAugmentedQaService.evaluateAiQaCapabilities(emptyState);
  assert.equal(aiReport.capabilities.flFlakyDetect.suiteFlakinessRiskPercent, null, 'Flakiness risk must be null before >=2 runs');
  assert.equal(aiReport.capabilities.flFlakyDetect.flakinessRating, 'NOT_RUN', 'Flakiness rating must be NOT_RUN before execution');
  assert.equal(aiReport.capabilities.lgLogCluster.clusters.length, 0, 'Failure log clusters must be empty when failureCount === 0');

  const liveQaNoRun = {
    summary: {
      executedAt: '2026-12-03T10:00:00.000Z',
      durationMs: 40,
      targetUrl: 'https://clean.example.test',
      appName: 'Clean App',
      overallMaturityGrade: 'BAD' as const,
      overallPassRatePercent: 0,
      enginesCount: 0,
      enginesPassed: 0,
    },
    engine1MultiViewport: {
      status: 'DETERMINISTIC_AST_TELEMETRY' as const,
      desktop: { viewport: '1366x768 (Desktop)' as const, testedRoutesCount: 0, avgDomContentLoadedMs: 0, consoleErrorsCount: 0, interactiveElementsCount: 0, routes: [] },
      mobile: { viewport: '390x844 (Mobile Touch)' as const, testedRoutesCount: 0, horizontalOverflowDetected: false, overflowRoutes: [], avgDomContentLoadedMs: 0, routes: [] },
    },
    engine2ApiBvaFuzzing: { totalEndpointsTested: 0, positiveContractPassCount: 0, bvaProbesPassCount: 0, unauthenticatedGatePassCount: 0, avgLatencyMs: 0, endpoints: [] },
    engine3VisualDomDiff: { status: 'NOT_RUN' as const, provenance: 'NOT_RUN' as const, projectId: null, baselineSnapshotId: null, comparedSnapshotId: null, modulesChecked: 0, visualCalloutPinsShifted: 0, buttonInventoryDelta: { added: 0, removed: 0, unchanged: 0 }, sharpImageBufferVerified: false, visualParity: null, visualParityPercent: null },
    engine4AiQaCapabilities: aiReport,
    engine5AiGuardrailsAudit: {
      zeroHallucinatedTests: { groundingScorePercent: 100, status: 'PASS' as const, verifiedRulesCount: 0, evidence: '0' },
      zeroFalseConfidence: { liveEmpiricalCount: 0, staticAstCount: 0, status: 'PASS' as const, evidence: '0' },
      zeroDataLeakage: { piiMaskingActive: true, unmaskedSecretsFound: 0, status: 'PASS' as const, evidence: '0' },
      zeroFlakyAiAdvice: { robustLocatorPercent: 0, status: 'PASS' as const, evidence: '0' },
      zeroWeakAssertions: { strongAssertionPercent: 0, status: 'PASS' as const, evidence: '0' },
      maturityRating: 'BAD' as const,
    },
  };

  const qaHtml = renderToStaticMarkup(
    React.createElement(RunnerQualityIntelligenceTab, {
      totalCases: 6,
      posCount: 4,
      negCount: 2,
      bvaCount: 0,
      executedCount: 0,
      failedCount: 0,
      executionRunCount: 0,
      isId: false,
      visualParityPercent: null,
      e3ShiftedPins: null,
      k6Metrics: null,
      selectedVus: 50,
      liveQaReport: liveQaNoRun,
      pillarStatuses: DEFAULT_PILLAR_STATUSES,
      handleRunSinglePillar: () => {},
    })
  );

  const failureCardStart = qaHtml.indexOf('FAILURE CLUSTERS');
  const failureCardEnd = qaHtml.indexOf('VISUAL REGRESSION', failureCardStart);
  const failureCardSlice = qaHtml.slice(
    failureCardStart,
    failureCardEnd > failureCardStart ? failureCardEnd : failureCardStart + 2500
  );
  assert.ok(!qaHtml.includes('MODERATE_MONITOR'), 'Must never display MODERATE_MONITOR when executedCount === 0');
  assert.ok(!qaHtml.includes('>28<'), 'Must never display static 28% flakiness score before runs');
  assert.ok(!qaHtml.includes('HIGH &middot; 0') && !qaHtml.includes('HIGH · 0'), 'Must never display static HIGH · 0 cluster cards');
  assert.ok(
    (failureCardSlice.includes('>0<') && failureCardSlice.includes('Clusters')) ||
      failureCardSlice.includes('0 Clusters') ||
      failureCardSlice.includes('No Failures'),
    'Must honestly display 0 Clusters / No Failures when failedCount === 0'
  );
});

test('P1-05B (10): Pure EN mode across tool probes, integrations Export Only controls, AUTH DROPDOWN scenarios & all-module Playwright + POM scripts', () => {
  const enPosAuth = normalizeBilingualScenarioText(
    'Memastikan pemilihan nilai valid pada dropdown otorisasi login (Pancaran) menerbitkan token sesi sesuai cakupan role/tenant/cabang.',
    'en'
  );
  const enNegAuth = normalizeBilingualScenarioText(
    'Memastikan sistem menolak autentikasi (HTTP 403/422) apabila pengguna tidak memilih dropdown (Pancaran) atau memilih unit yang tidak terdaftar pada akunnya.',
    'en'
  );
  assert.ok(
    !/\bpemilihan\b|\bMemastikan\b|\bmenerbitkan\b|\bcakupan\b|\btidak terdaftar\b|\bakunnya\b/i.test(enPosAuth),
    `AUTH DROPDOWN POSITIVE leaked Indonesian: ${enPosAuth}`
  );
  assert.ok(
    !/\bsistem menolak\b|\bMemastikan\b|\bapabila\b|\bpengguna\b|\btidak terdaftar\b/i.test(enNegAuth),
    `AUTH DROPDOWN NEGATIVE leaked Indonesian: ${enNegAuth}`
  );

  for (const toolId of ['cypress', 'appium', 'selenium', 'rest-assured', 'jira', 'k6']) {
    const probe = toolProbeService.executeToolProbe(toolId, null, 'en');
    assert.ok(
      !/Belum dijalankan|Templat Belum Divalidasi|Ekspor berkas|Contoh Patch/i.test(probe.liveEvidence),
      `Tool probe (${toolId}) leaked Indonesian in EN locale: ${probe.liveEvidence}`
    );
  }

  const integrationsHtml = renderToStaticMarkup(
    React.createElement(RunnerIntegrationsTab, {
      isId: false,
      slug: 'billing-portal',
      projectParam: 'billing-portal',
      effectiveProjectName: 'Billing Portal',
      effectiveTargetUrl: 'https://billing.example.test',
      rtmRows: [],
      k6ScriptCode: '',
      k6Metrics: {
        vus: 0,
        durationSeconds: 0,
        totalRequests: 0,
        throughputRps: 0,
        errorRatePercent: 0,
        latency: { min: 0, avg: 0, med: 0, p90: 0, p95: 0, p99: 0, max: 0 },
        thresholds: { httpReqFailedPass: true, httpReqDurationP95Pass: true, p95ThresholdMs: 500, p95ActualMs: 0 },
      },
      isK6Probe: false,
      toolStatuses: getDefaultToolStatuses(0, 0, 0, 0, {}, false, 50, 0, 'en'),
      isRunningAll: false,
      handleRunAll16Tools: () => {},
      handleRunSingleTool: () => {},
      getToolLiveEvidence: (_k, fallback) => fallback || '',
      downloadFile: () => {},
    })
  );

  assert.ok(!integrationsHtml.includes('Belum dijalankan'), 'EN Integrations tab must not contain Belum dijalankan');
  assert.ok(!integrationsHtml.includes('Templat Belum Divalidasi'), 'EN Integrations tab must not contain Templat Belum Divalidasi');
  assert.ok(integrationsHtml.includes('data-testid="tool-export-only-cypress"'), 'Cypress card must show disabled Export Only button');
  assert.ok(integrationsHtml.includes('data-testid="tool-export-only-jira"'), 'Jira card must show disabled Export Only button');
  assert.ok(integrationsHtml.includes('data-testid="tool-export-only-k6"'), 'Uninstalled k6 card must show disabled Export Only button');
  assert.ok(integrationsHtml.includes('Execute live probe for Playwright'), 'Playwright card retains real Run trigger');

  // Verify unified multi-module Playwright spec + POM generation
  const compiledModulesState = {
    appName: 'Enterprise Billing',
    targetUrl: 'https://billing.example.test',
    discoveredModules: [
      { moduleName: 'Authentication', pagePath: '/login', headings: [], inputs: [], buttons: ['Sign In'], tabs: [], tables: [], apis: [] },
      { moduleName: 'Invoices', pagePath: '/invoices', headings: [], inputs: [], buttons: ['Create Invoice'], tabs: [], tables: [], apis: [] },
    ],
    discoveredFeatureModules: [
      { moduleId: 'MOD-03', moduleName: 'Payments', routePath: '/payments', apiCalls: [], formControls: [], dataTables: [], status: 'VERIFIED_200', interactiveButtons: 3, interactiveInputs: 2, consoleErrors: 0 },
      { moduleId: 'MOD-04', moduleName: 'Customers', routePath: '/customers', apiCalls: [], formControls: [], dataTables: [], status: 'VERIFIED_200', interactiveButtons: 2, interactiveInputs: 1, consoleErrors: 0 },
    ],
    rtmRows: [
      { testId: 'AUTH-01', moduleId: 'MOD-01', moduleName: 'Authentication', pagePath: '/login', testTitle: 'Verify login', scenarioTitle: 'Verify login', scenarioType: 'POSITIVE', suiteType: 'SMOKE' },
      { testId: 'TC-002', moduleId: 'MOD-02', moduleName: 'Invoices', pagePath: '/invoices', testTitle: 'List invoices', scenarioTitle: 'List invoices', scenarioType: 'POSITIVE', suiteType: 'SANITY' },
      { testId: 'TC-003', moduleId: 'MOD-03', moduleName: 'Payments', pagePath: '/payments', testTitle: 'Submit payment', scenarioTitle: 'Submit payment', scenarioType: 'BOUNDARY', suiteType: 'REGRESSION' },
      { testId: 'TC-004', moduleId: 'MOD-04', moduleName: 'Customers', pagePath: '/customers', testTitle: 'Filter customer', scenarioTitle: 'Filter customer', scenarioType: 'POSITIVE', suiteType: 'SANITY' },
    ],
    apiEndpoints: [],
    domBindings: [],
  };

  const specCode = automationSynthesizerService.generatePlaywrightSpec(compiledModulesState as never);
  assert.ok(specCode.includes('Modules Covered (4)'), `Spec header must report all 4 modules, got: ${specCode.slice(0, 260)}`);
  assert.ok(specCode.includes('@smoke') && specCode.includes('@sanity') && specCode.includes('@regression'), 'Spec must preserve ISO 29119 suite tags');

  const pomFiles = generatePomFilesFromCompiledState(compiledModulesState as never);
  assert.ok(pomFiles.length >= 4, `POM generator must produce files for all 4 modules, got ${pomFiles.length}`);
  assert.ok(pomFiles.every((f) => f.filePath.startsWith('pages/') && f.filePath.endsWith('.page.ts')), 'Every POM entry must use pages/*.page.ts path');
});

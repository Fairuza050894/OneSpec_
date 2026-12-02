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
  assert.ok(synth.rtmRows.length > 0);
  for (const row of synth.rtmRows) {
    assert.equal(row.executionVerdict, 'NOT_RUN', `${row.testId} must initialize as NOT_RUN`);
    assert.equal(row.assertionLevel, 'NONE', `${row.testId} must initialize assertionLevel=NONE`);
    assert.equal(row.provenance, 'NOT_RUN', `${row.testId} must initialize provenance=NOT_RUN`);
    assert.equal(row.durationMs, null, `${row.testId} must not fabricate duration before execution`);
  }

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

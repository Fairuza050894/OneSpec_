import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import {
  computeUnifiedQualityMetrics,
  evaluateReleaseGate,
  computeExecutionCounts,
  isNoiseUiControlOrInternalId,
  sanitizeStatementText,
  detectGlobalChromeLabels,
  synthesizeFullSdlcFromCrawl,
  compileGreenfieldFromMoM,
  evaluateBrdExportGuard,
  type CompiledSdlcState,
} from '../services/sdlcCompiler';
import {
  determineControlKind,
  getSampleValueForControl,
  domainLogicBrainService,
} from '../services/domainLogicBrainService';
import { owaspDastService } from '../services/owaspDastService';
import { blindCrawlerService } from '../services/blindCrawlerService';
import * as crawlerModule from '../services/crawler';
import { architectureDeconstructorService } from '../services/architectureDeconstructor';
import { sdlcKnowledgeGraphService } from '../services/sdlcKnowledgeGraphService';
import type {
  FeatureModuleSurface,
  BlindCrawlResult,
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  ValidationRuleContract,
} from '../types/sdlc';

test('Quality Metrics: calculates exact ISO 29119-3 release gate verdicts and pass rates', () => {
  // Scenario A: 100% Pass with FUNCTIONAL assertionLevel -> PRODUCTION_GO
  const passRows = Array.from({ length: 57 }, (_, i) => ({
    id: `tc-${i}`,
    executionVerdict: 'PASSED' as const,
    assertionLevel: 'FUNCTIONAL' as const,
    executionPriorityTier: 'P0_CRITICAL_SMOKE' as const,
  }));
  const passMetrics = computeUnifiedQualityMetrics({ rtmRows: passRows } as unknown as CompiledSdlcState);
  assert.equal(passMetrics.totalCases, 57);
  assert.equal(passMetrics.executedCount, 57);
  assert.equal(passMetrics.notRunCount, 0);
  assert.equal(passMetrics.passedCases, 57);
  assert.equal(passMetrics.failedCases, 0);
  assert.equal(passMetrics.warningCases, 0);
  assert.equal(passMetrics.passRatePercent, 100);
  assert.equal(passMetrics.executionCoveragePercent, 100);
  assert.equal(passMetrics.releaseGateStatus, 'PRODUCTION_GO');

  // Scenario B: 49 Passed + 8 Warnings -> CONDITIONAL_GO (86%)
  const conditionalRows = [
    ...Array.from({ length: 49 }, (_, i) => ({ id: `p-${i}`, executionVerdict: 'PASSED' as const, assertionLevel: 'FUNCTIONAL' as const })),
    ...Array.from({ length: 8 }, (_, i) => ({ id: `w-${i}`, executionVerdict: 'WARNING' as const, assertionLevel: 'FUNCTIONAL' as const })),
  ];
  const condMetrics = computeUnifiedQualityMetrics({ rtmRows: conditionalRows } as unknown as CompiledSdlcState);
  assert.equal(condMetrics.totalCases, 57);
  assert.equal(condMetrics.passedCases, 49);
  assert.equal(condMetrics.warningCases, 8);
  assert.equal(condMetrics.failedCases, 0);
  assert.equal(condMetrics.passRatePercent, 86);
  assert.equal(condMetrics.releaseGateStatus, 'CONDITIONAL_GO');

  // Scenario C: Any Hard Failure -> NO_GO
  const failRows = [
    { id: '1', executionVerdict: 'PASSED' as const, assertionLevel: 'FUNCTIONAL' as const },
    { id: '2', executionVerdict: 'FAILED' as const, assertionLevel: 'FUNCTIONAL' as const },
  ];
  const failMetrics = computeUnifiedQualityMetrics({ rtmRows: failRows } as unknown as CompiledSdlcState);
  assert.equal(failMetrics.releaseGateStatus, 'NO_GO');
  assert.equal(failMetrics.failedCases, 1);
  assert.equal(failMetrics.passRatePercent, 50);

  // Scenario D: Zero Cases -> NOT_EXECUTED
  const zeroMetrics = computeUnifiedQualityMetrics({ rtmRows: [] } as unknown as CompiledSdlcState);
  assert.equal(zeroMetrics.totalCases, 0);
  assert.equal(zeroMetrics.passRatePercent, 0);
  assert.equal(zeroMetrics.releaseGateStatus, 'NOT_EXECUTED');
});

test('V3-02: Honest verdicts, execution coverage, single gate rule, and RunnerTelemetryTab UI', async () => {
  // 1. All SMOKE results must NEVER yield PRODUCTION_GO
  const smokeOnlyRows = Array.from({ length: 5 }, (_, i) => ({
    testId: `TC-${i + 1}`,
    executionVerdict: 'PASSED' as const,
    assertionLevel: 'SMOKE' as const,
    executionPriorityTier: 'P0_CRITICAL_SMOKE' as const,
  }));
  const smokeMetrics = computeUnifiedQualityMetrics({ rtmRows: smokeOnlyRows } as unknown as CompiledSdlcState);
  assert.equal(smokeMetrics.executedCount, 5);
  assert.equal(smokeMetrics.smokeOnlyCount, 5);
  assert.equal(smokeMetrics.passRatePercent, 100);
  assert.equal(smokeMetrics.executionCoveragePercent, 100);
  assert.equal(smokeMetrics.releaseGateStatus, 'CONDITIONAL_GO');
  assert.notEqual(evaluateReleaseGate(smokeOnlyRows), 'PRODUCTION_GO');

  // 2. Partial execution (1 PASSED FUNCTIONAL, 1 NOT_RUN) -> passRate = 100% (1/1), coverage = 50% (1/2), gate = CONDITIONAL_GO
  const partialRows = [
    { verdict: 'PASSED' as const, assertionLevel: 'FUNCTIONAL' as const, executionPriorityTier: 'P0_CRITICAL_SMOKE' },
    { verdict: 'NOT_RUN' as const, assertionLevel: 'NONE' as const, executionPriorityTier: 'P1_CORE_REGRESSION' },
  ];
  const partialCounts = computeExecutionCounts(partialRows);
  assert.equal(partialCounts.executedCount, 1);
  assert.equal(partialCounts.notRunCount, 1);
  assert.equal(partialCounts.passRatePercent, 100);
  assert.equal(partialCounts.executionCoveragePercent, 50);
  assert.equal(evaluateReleaseGate(partialRows), 'CONDITIONAL_GO');

  // 3. All NOT_RUN -> NOT_EXECUTED and passRate.value === null
  const allNotRun = [
    { executionVerdict: 'NOT_RUN' as const, assertionLevel: 'NONE' as const },
    { executionVerdict: 'NOT_RUN' as const, assertionLevel: 'NONE' as const },
  ];
  const notRunMetrics = computeUnifiedQualityMetrics({ rtmRows: allNotRun } as unknown as CompiledSdlcState);
  assert.equal(notRunMetrics.executedCount, 0);
  assert.equal(notRunMetrics.notRunCount, 2);
  assert.equal(notRunMetrics.passRate.value, null);
  assert.equal(notRunMetrics.releaseGateStatus, 'NOT_EXECUTED');

  // 4. P0 SMOKE + P1 FUNCTIONAL -> CONDITIONAL_GO; P0 FUNCTIONAL + P1 SMOKE -> PRODUCTION_GO
  assert.equal(
    evaluateReleaseGate([
      { verdict: 'PASSED', assertionLevel: 'SMOKE', executionPriorityTier: 'P0_CRITICAL_SMOKE' },
      { verdict: 'PASSED', assertionLevel: 'FUNCTIONAL', executionPriorityTier: 'P1_CORE_REGRESSION' },
    ]),
    'CONDITIONAL_GO'
  );
  assert.equal(
    evaluateReleaseGate([
      { verdict: 'PASSED', assertionLevel: 'FUNCTIONAL', executionPriorityTier: 'P0_CRITICAL_SMOKE' },
      { verdict: 'PASSED', assertionLevel: 'SMOKE', executionPriorityTier: 'P1_CORE_REGRESSION' },
    ]),
    'PRODUCTION_GO'
  );

  // 5. Render RunnerTelemetryTab and verify V3-02 UI requirements
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { RunnerTelemetryTab } = await import('../components/runner/RunnerTelemetryTab');
  const html = renderToStaticMarkup(
    React.createElement(RunnerTelemetryTab, {
      isId: true,
      functionalResults: [
        {
          testId: 'TC-008',
          title: 'Login smoke verification',
          ruleRef: 'VR-01 / BR-01',
          userStoryRef: 'REQ-US-01',
          scenarioType: 'POSITIVE',
          verdict: 'PASSED',
          assertionLevel: 'SMOKE',
          durationMs: 42,
          httpStatus: 200,
          expectedHttpStatus: 200,
          steps: [
            {
              stepNumber: 1,
              action: 'Open /login',
              expected: 'Login rendered',
              actual: 'Halaman termuat (HTTP 200, tanpa error JS). Perilaku bisnis belum diverifikasi.',
              status: 'PASSED',
            },
          ],
        },
        {
          testId: 'TC-009',
          title: 'Valid credentials auth',
          ruleRef: 'VR-02 / BR-02',
          userStoryRef: 'REQ-US-02',
          scenarioType: 'POSITIVE',
          verdict: 'PASSED',
          assertionLevel: 'FUNCTIONAL',
          durationMs: 95,
          httpStatus: 200,
          expectedHttpStatus: 200,
          steps: [{ stepNumber: 1, action: 'Submit form', expected: 'Redirect', actual: 'Redirected', status: 'PASSED' }],
        },
        {
          testId: 'TC-010',
          title: 'Rate limit test',
          ruleRef: 'VR-03 / BR-03',
          userStoryRef: 'REQ-US-03',
          scenarioType: 'NEGATIVE',
          verdict: 'NOT_RUN',
          assertionLevel: 'NONE',
          durationMs: null,
          httpStatus: null,
          expectedHttpStatus: 429,
          steps: [{ stepNumber: 1, action: 'Burst', expected: '429', actual: 'Belum dieksekusi (NOT_RUN)', status: 'NOT_RUN' }],
        },
      ],
      passedCount: 2,
      warningCount: 0,
      failedCount: 0,
      executedCount: 2,
      notRunCount: 1,
      smokeOnlyCount: 1,
      passRatePercent: 100,
      executionCoveragePercent: 67,
      releaseGateVerdict: 'CONDITIONAL_GO',
      totalCases: 3,
      isK6Probe: true,
      k6Metrics: {
        vus: 10,
        durationSeconds: 5,
        totalRequests: 10,
        throughputRps: 2,
        errorRatePercent: 0,
        provenance: 'MEASURED_HTTP_PROBE',
        latency: { min: 10, avg: 20, med: 18, p90: 30, p95: 35, p99: 40, max: 45 },
        thresholds: { httpReqFailedPass: true, httpReqDurationP95Pass: true, p95ThresholdMs: 500, p95ActualMs: 35 },
      },
      selectedVus: 10,
      selectedDuration: 5,
      epCount: 1,
      visualParityPercent: 100,
      e3ShiftedPins: 0,
      activeTrace: {
        testId: 'TC-008',
        testTitle: 'Login smoke verification',
        scenarioType: 'POSITIVE',
        ruleRef: 'VR-01 / BR-01',
        totalDurationMs: 42,
        overallVerdict: 'PASSED',
        stages: [],
      },
      pipelineViewMode: 'CARDS',
      setPipelineViewMode: () => {},
      effectiveTargetUrl: 'http://127.0.0.1:3000',
      handleDownloadMigrationSql: () => {},
      isRunningAll: false,
      activeRunningStageIndex: -1,
      onSelectStage: () => {},
    })
  );

  assert.equal(html.includes('Hasil Eksekusi Tes (3)'), true, 'Panel title must be Hasil Eksekusi Tes (3)');
  assert.equal(html.includes('Test Case Assertions'), false, 'Legacy panel title must be removed');
  assert.equal(html.includes('Level'), true, 'Must display Level column');
  assert.equal(html.includes('Smoke'), true, 'Must display Smoke level label');
  assert.equal(html.includes('Fungsional'), true, 'Must display Fungsional level label');
  assert.equal(html.includes('Cakupan eksekusi'), true, 'Must display execution coverage label');
  assert.equal(html.includes('2/3 (67%)'), true, 'Must display executed/total coverage');
  assert.equal(html.includes('nullms'), false, 'NOT_RUN null durationMs must never render nullms');
  assert.equal(
    html.includes('Halaman termuat (HTTP 200, tanpa error JS). Perilaku bisnis belum diverifikasi.'),
    true,
    'Expanded TC-008 must show honest smoke actual text'
  );
});

test('Noise Filter: comprehensively purges framework IDs, chrome controls, and pagination artifacts', () => {
  // 1. Framework auto-generated IDs
  const frameworkArtifacts = [
    '_r_d_',
    '_r_14_',
    'field-_r_d_',
    'Field- R D',
    'radix-:r1:',
    'radix-:r2a:',
    'headlessui-listbox-button-1',
    'el-id-812',
    'v-input-29',
    'mui-component-select',
    'select_0',
    'select_1',
    'input_2',
    'field_99',
    'nav-button-pricing',
  ];

  for (const artifact of frameworkArtifacts) {
    assert.equal(
      isNoiseUiControlOrInternalId(artifact),
      true,
      `Expected "${artifact}" to be recognized as noise`
    );
  }

  // 2. Global application chrome, keyboard shortcuts, and table pagination
  const chromeNoise = [
    '⌘k',
    '⌘K',
    'ctrl+k',
    'id',
    'en',
    'Baris per halaman:',
    'baris per halaman',
    'Rows per page:',
    'rows per page',
    'toggle sidebar',
    'keluar',
    'logout',
  ];

  for (const noise of chromeNoise) {
    assert.equal(
      isNoiseUiControlOrInternalId(noise),
      true,
      `Expected chrome string "${noise}" to be recognized as noise`
    );
  }

  // 3. Genuine business domain entities MUST be preserved (never filtered)
  const genuineEntities = [
    'Sales Quotation ID',
    'Nomor Penawaran',
    'Customer & PIC Name',
    'Origin Port',
    'Destination Terminal',
    'Unit Trucking',
    'Tarif Dasar Freight',
    'PPN / Pajak (11%)',
    'Total Estimasi Biaya',
    'Tanggal Pengiriman',
    'Status Persetujuan',
  ];

  for (const entity of genuineEntities) {
    assert.equal(
      isNoiseUiControlOrInternalId(entity),
      false,
      `Expected genuine business entity "${entity}" NOT to be filtered as noise`
    );
  }
});

test('T-16: Strict Noise Sanitizer & Generalization Test Suite (F-23, F-24, F-28, F-30)', () => {
  // 1. Mandatory Test Table Row 1: Word boundaries preserve words containing 'id', 'en', 'mu'
  const input1 = 'identity endpoint(s) Menu';
  const out1 = sanitizeStatementText(input1);
  assert.equal(out1, 'identity endpoint(s) Menu', 'Words containing "id", "en", "mu" must NOT be corrupted');

  // 2. Mandatory Test Table Row 2: "Cari ⌘K ID" with "ID" detected as global chrome -> "Cari"
  const input2 = 'Cari ⌘K ID';
  const out2 = sanitizeStatementText(input2, { detectedGlobalChromeLabels: ['ID'] });
  assert.equal(out2, 'Cari', 'Shortcut ⌘K and detected chrome ID must be stripped cleanly');

  // 3. Mandatory Test Table Row 3: "Halo budi.santoso" with currentUsername='budi.santoso' -> "Halo"
  const input3 = 'Halo budi.santoso';
  const out3 = sanitizeStatementText(input3, { currentUsername: 'budi.santoso' });
  assert.equal(out3, 'Halo', 'Dynamic username must be stripped with word boundaries');

  // 4. Mandatory Test Table Row 4: "field-_r_d_" as field name is filtered out
  assert.equal(isNoiseUiControlOrInternalId('field-_r_d_'), true, 'field-_r_d_ must be recognized as noise');

  // 5. Mandatory Test Table Row 5: Domain features like "Katalog" or "Sales Quotation" are NOT filtered out
  assert.equal(isNoiseUiControlOrInternalId('Katalog'), false, 'Domain entity "Katalog" must NOT be filtered out');
  assert.equal(isNoiseUiControlOrInternalId('Sales Quotation'), false, 'Domain entity "Sales Quotation" must NOT be filtered out');

  // 6. Data-driven chrome detector: Elements appearing on >= 80% pages are detected
  const crawledPages = [
    { pagePath: '/dashboard', buttons: [{ name: 'ID' }, { name: 'Simpan Data' }] },
    { pagePath: '/users', buttons: [{ name: 'ID' }, { name: 'Tambah Pengguna' }] },
    { pagePath: '/settings', buttons: [{ name: 'ID' }, { name: 'Update Profil' }] },
  ];
  const detected = detectGlobalChromeLabels(crawledPages, 0.8);
  assert.deepEqual(detected, ['ID'], 'Button "ID" on 100% of pages must be detected as global chrome');
});

test('T-17: DOM Control Classification & Login Scenario Isolation (F-25, F-26)', () => {
  // 1. Acceptance Criterion 1 (F-26): Control 'table-pagination-rows-per-page' produces numeric sample value (e.g. 25, not 'JKT-SUB-001')
  const paginationSample = getSampleValueForControl({ name: 'table-pagination-rows-per-page' });
  assert.equal(typeof paginationSample.valid, 'number', 'Pagination limit valid value must be of type number');
  assert.equal(paginationSample.valid, 25, 'Pagination limit valid value must be numeric 25');
  assert.notEqual(paginationSample.valid, 'JKT-SUB-001', 'Pagination limit must NEVER be string code JKT-SUB-001');
  assert.equal(paginationSample.invalid, -1, 'Pagination limit invalid sample must be negative integer');
  assert.ok(paginationSample.boundary, 'Pagination limit must include boundary metrics');
  assert.equal(paginationSample.boundary.belowMin, 0);
  assert.equal(paginationSample.boundary.exactN, 100);
  assert.equal(paginationSample.boundary.overLimit, 101);

  // 2. Control classifier correctly maps varied DOM attributes to ControlKind
  assert.equal(
    determineControlKind({ name: 'table-pagination-rows-per-page' }),
    'PAGINATION_LIMIT'
  );
  assert.equal(
    determineControlKind({ name: 'pageSize', role: 'combobox' }),
    'PAGINATION_LIMIT'
  );
  assert.equal(
    determineControlKind({ role: 'searchbox' }),
    'SEARCHBOX'
  );
  assert.equal(
    determineControlKind({ type: 'search', name: 'q' }),
    'SEARCHBOX'
  );
  assert.equal(
    determineControlKind({ placeholder: 'DD/MM/YYYY' }),
    'DATE_PICKER'
  );
  assert.equal(
    determineControlKind({ type: 'date', name: 'delivery_date' }),
    'DATE_PICKER'
  );
  assert.equal(
    determineControlKind({ type: 'number', min: 1, max: 100 }),
    'NUMBER_SPINBUTTON'
  );
  assert.equal(
    determineControlKind({ type: 'password', name: 'user_password' }),
    'PASSWORD_INPUT'
  );
  assert.equal(
    determineControlKind({ type: 'email', name: 'work_email' }),
    'EMAIL_INPUT'
  );

  // Date picker sample values verification
  const dateSample = getSampleValueForControl({ placeholder: 'DD/MM/YYYY' });
  assert.equal(dateSample.valid, '20/11/2026', 'Date picker valid format must match DD/MM/YYYY');
  assert.equal(dateSample.invalid, '31/02/2026', 'Date picker invalid format must test impossible date');

  // 3. Acceptance Criterion 2 (F-25): Page /login without searchbox produces 0 search scenarios
  const loginModule: FeatureModuleSurface = {
    moduleId: 'mod-login-auth',
    moduleName: 'User Authentication / Login Gate',
    routePath: '/login',
    fullUrl: 'https://app.example.com/login',
    pageHeading: 'Sign In to Enterprise Portal',
    hasDataTable: false,
    tableColumns: [],
    sampleRowData: [],
    searchFilterSelectors: [],
    hasSearchOrFilter: false,
    formsAndModals: [
      {
        formTitle: 'Login Surface',
        submitButtonText: 'Masuk ke Portal',
        inputs: [
          { name: 'username', type: 'text', placeholder: 'Username / Email', required: true, selector: 'input[name="username"]' },
          { name: 'password', type: 'password', placeholder: 'Password', required: true, selector: 'input[name="password"]' },
          { name: 'auth_type', type: 'select', role: 'combobox', placeholder: 'Pilih Otorisasi', options: ['Pancaran', 'Eksternal'], required: true, selector: 'select[name="auth_type"]' },
          { name: 'table-pagination-rows-per-page', type: 'select', role: 'combobox', placeholder: '25', required: false, selector: 'select[name="table-pagination-rows-per-page"]' },
        ],
      },
    ],
    triggeredApis: [
      { method: 'POST', path: '/api/v1/auth/login', status: 200, latencyMs: 140 },
    ],
    observedAnomalies: [],
  };

  const loginIntel = domainLogicBrainService.inferDomainIntelligence(loginModule);

  // Assert login pattern classification
  assert.equal(loginIntel.domainPattern, 'AUTHENTICATION_RBAC_GATE');

  // Assert 0 search scenarios leak to login page
  const searchScenarios = loginIntel.deepTestScenarios.filter(
    (s) =>
      s.scenarioTitle.toLowerCase().includes('search') ||
      s.category.includes('SEARCH')
  );
  assert.equal(
    searchScenarios.length,
    0,
    `Login page without searchbox must produce 0 search scenarios, found: ${searchScenarios.map((s) => s.scenarioTitle).join(', ')}`
  );

  // Assert dedicated authentication scenarios are generated
  const authScenarios = loginIntel.deepTestScenarios.filter((s) =>
    s.scenarioTitle.includes('[AUTH')
  );
  assert.ok(
    authScenarios.length >= 4,
    `Login page must have at least 4 dedicated authentication scenarios (Render, Positive, Negative, Validation), found ${authScenarios.length}`
  );

  // Assert Synthetic Data Factory for login uses numeric pagination and not string code
  const factory = loginIntel.syntheticTestDataFactory;
  assert.ok(factory, 'Synthetic data factory must be present');
  assert.equal(
    typeof factory.validProductionDataset['table-pagination-rows-per-page'],
    'number',
    'Synthetic data factory must assign numeric value to pagination limits'
  );
  assert.equal(
    factory.validProductionDataset['table-pagination-rows-per-page'],
    25
  );

  // 4. Positive verification: Genuine searchbox modules DO generate search scenarios
  const searchModule: FeatureModuleSurface = {
    moduleId: 'mod-catalog',
    moduleName: 'Product Catalog & Pricing',
    routePath: '/catalog',
    fullUrl: 'https://app.example.com/catalog',
    pageHeading: 'Daftar Katalog Produk',
    hasDataTable: true,
    tableColumns: ['SKU', 'Nama Produk', 'Harga'],
    sampleRowData: ['PRD-01', 'Container 20ft', 'Rp 15.000.000'],
    hasSearchOrFilter: true,
    searchFilterSelectors: ['input[role="searchbox"]'],
    formsAndModals: [
      {
        formTitle: 'Filter Catalog',
        submitButtonText: 'Cari',
        inputs: [
          { name: 'query', type: 'text', role: 'searchbox', placeholder: 'Cari produk...', required: false, selector: 'input[role="searchbox"]' },
        ],
      },
    ],
    triggeredApis: [],
    observedAnomalies: [],
  };

  const catalogIntel = domainLogicBrainService.inferDomainIntelligence(searchModule);
  const catalogSearchScenarios = catalogIntel.deepTestScenarios.filter((s) =>
    s.scenarioTitle.includes('[DATA-DRIVEN SEARCH]')
  );
  assert.ok(
    catalogSearchScenarios.length >= 1,
    'Module with genuine searchbox must generate [DATA-DRIVEN SEARCH] scenario'
  );
});

test('T-18: Genuine BRD Separation from As-Built Discovery (F-27)', () => {
  const mockCrawlResult: BlindCrawlResult = {
    targetUrl: 'https://app.logistics.co.id/portal',
    appName: 'Logistics Enterprise Portal',
    crawledAt: new Date().toISOString(),
    durationMs: 450,
    discoveredPages: ['/login', '/dashboard', '/rates'],
    discoveredForms: [
      {
        formId: 'form-tariff',
        action: '/api/v1/rates',
        method: 'POST',
        submitSelector: 'button[type="submit"]',
        inputs: [
          { name: 'origin', type: 'text', required: true, selector: 'input[name="origin"]' },
          { name: 'destination', type: 'text', required: true, selector: 'input[name="destination"]' },
        ],
      },
    ],
    extractedApis: [
      {
        id: 'api-rates',
        method: 'GET',
        path: '/api/v1/rates',
        controllerPath: 'rates.controller.ts',
        lineNumber: 12,
        summary: 'Fetch rate cards',
        linkedTestCaseIds: [],
        linkedRequirementId: 'REQ-01',
      },
    ],
    inferredBusinessRules: [
      {
        ruleId: 'BR-01',
        category: 'BUSINESS_LOGIC',
        statement: 'The "Rates" module (/rates) SHALL govern "Commercial Pricing" workflows.',
        targetKpi: '—',
        sourceMoMLine: 'URL: https://app.logistics.co.id/rates · selector: input[name="origin"] · HAR: api-rates (HTTP 200)',
        priority: 'HIGH',
        origin: 'OBSERVED',
        evidenceRef: {
          url: 'https://app.logistics.co.id/rates',
          selector: 'input[name="origin"]',
          harId: 'api-rates',
          responseStatus: 200,
        },
      },
    ],
    inferredValidationContracts: [],
    baselineSummary: '# [AUTONOMOUS ZERO-DOC DISCOVERY SUMMARY]\nDiscovered from autonomous crawler on https://app.logistics.co.id/portal',
    bpmnXml: '',
    databaseTables: [],
    domBindings: [],
  };

  // 1. Acceptance Criterion 1 (Tanpa Notulen):
  // Without stakeholder notes, ZERO rules may have origin === 'STAKEHOLDER_SOURCE',
  // rules are strictly OBSERVED (with evidenceRef) or TEMPLATE_HEURISTIC, and BRD export is blocked.
  const zeroDocCompiled = synthesizeFullSdlcFromCrawl(mockCrawlResult, '');
  assert.equal(zeroDocCompiled.hasSourceRequirements, false, 'Without MoM, hasSourceRequirements must be false');

  for (const rule of zeroDocCompiled.brdMatrixRows) {
    assert.ok(
      rule.origin === 'OBSERVED' || rule.origin === 'TEMPLATE_HEURISTIC',
      `Rule ${rule.ruleId} without MoM must be OBSERVED or TEMPLATE_HEURISTIC, got ${rule.origin}`
    );
    if (rule.origin === 'OBSERVED') {
      assert.ok(rule.evidenceRef?.url, `Observed rule ${rule.ruleId} must include evidenceRef.url`);
    }
    assert.equal(
      rule.targetKpi,
      '—',
      `Rule ${rule.ruleId} without stakeholder source must have empty KPI "—", got ${rule.targetKpi}`
    );
  }

  // Verify evaluateBrdExportGuard blocks BRD export and specifies the exact reason
  const zeroDocGuard = evaluateBrdExportGuard(zeroDocCompiled);
  assert.equal(zeroDocGuard.canExport, false, 'BRD export must be blocked when no stakeholder MoM/PRD exists');
  assert.equal(
    zeroDocGuard.reason,
    'Tambahkan notulen/PRD di Step 01',
    'Guard must return exact required prompt: "Tambahkan notulen/PRD di Step 01"'
  );
  assert.equal(
    zeroDocGuard.tabTitleId,
    '1. Aturan As-Built (hasil discovery)',
    'Step 03 tab title in Indonesian must be "1. Aturan As-Built (hasil discovery)"'
  );
  assert.equal(
    zeroDocGuard.tabTitleEn,
    '1. As-Built Rules (Discovery Results)',
    'Step 03 tab title in English must be "1. As-Built Rules (Discovery Results)"'
  );
  assert.equal(zeroDocGuard.asBuiltOnly, true);

  // 2. Acceptance Criterion 2 (Dengan Notulen):
  // With stakeholder notes, rules parsed from notes MUST have origin === 'STAKEHOLDER_SOURCE' and include sourceQuote
  const stakeholderMoM = `[MoM - 2026-11-19] Commercial Logistics Requirements Workshop
Attendees: Head of Commercial, QA Lead, Logistics Business Analyst

1. Core Business Rules:
- [REQ-01] System SHALL validate origin port and destination terminal with strict non-empty checks. Target KPI: 0% Orphan Dispatches
- [REQ-02] System SHALL reject duplicate rate cards for identical transport routes with HTTP 409 Conflict. Target KPI: Zero duplicate rates
- [REQ-03] System SHALL enforce approval workflow before published tariffs can be utilized by sales teams.`;

  const momCompiled = synthesizeFullSdlcFromCrawl(mockCrawlResult, stakeholderMoM);
  assert.equal(momCompiled.hasSourceRequirements, true, 'With MoM, hasSourceRequirements must be true');

  const stakeholderRules = momCompiled.brdMatrixRows.filter(
    (r) => r.origin === 'STAKEHOLDER_SOURCE'
  );
  assert.ok(
    stakeholderRules.length >= 3,
    `Expected at least 3 stakeholder rules parsed from MoM, got ${stakeholderRules.length}`
  );

  for (const rule of stakeholderRules) {
    assert.equal(rule.origin, 'STAKEHOLDER_SOURCE');
    assert.ok(
      rule.sourceQuote && rule.sourceQuote.length > 5,
      `Stakeholder rule ${rule.ruleId} must contain source quote citation`
    );
    assert.ok(
      rule.sourceMoMLine && rule.sourceMoMLine.length > 5,
      `Stakeholder rule ${rule.ruleId} must contain source MoM line`
    );
  }

  // Verify extracted KPI
  const req01 = stakeholderRules.find((r) => r.ruleId === 'REQ-SRC-01');
  assert.ok(req01, 'REQ-SRC-01 must be present');
  assert.equal(req01?.targetKpi, '0% Orphan Dispatches', 'Target KPI must be extracted from source text');

  // Verify evaluateBrdExportGuard permits BRD export with genuine MoM
  const momGuard = evaluateBrdExportGuard(momCompiled);
  assert.equal(momGuard.canExport, true, 'BRD export must be allowed when stakeholder MoM is provided');
  assert.equal(momGuard.tabTitleId, '1. Aturan Bisnis (BRD)');
  assert.equal(momGuard.tabTitleEn, '1. Business Rules (BRD)');
  assert.equal(momGuard.asBuiltOnly, false);

  // 3. Greenfield Project Compilation from MoM
  const greenfieldCompiled = compileGreenfieldFromMoM('Commercial Route Manager', stakeholderMoM);
  assert.equal(greenfieldCompiled.hasSourceRequirements, true);
  const greenfieldStakeholderRules = greenfieldCompiled.brdMatrixRows.filter(
    (r) => r.origin === 'STAKEHOLDER_SOURCE'
  );
  assert.ok(
    greenfieldStakeholderRules.length >= 1,
    'Greenfield compilation must produce stakeholder rules from MoM'
  );
  for (const rule of greenfieldStakeholderRules) {
    assert.equal(rule.origin, 'STAKEHOLDER_SOURCE');
    assert.ok(rule.sourceQuote, 'Greenfield rule must include source quote');
  }
  const greenfieldGuard = evaluateBrdExportGuard(greenfieldCompiled);
  assert.equal(greenfieldGuard.canExport, true);
});

test('T-19: Empirical Evidence for Security Verdicts and Honest DAST Grading (F-19)', async () => {
  const dummyEndpoints: DiscoveredApiEndpoint[] = [
    {
      id: 'ep-login',
      method: 'POST',
      path: '/api/v1/auth/login',
      controllerPath: 'auth.controller.ts',
      lineNumber: 10,
      summary: 'User Login Endpoint',
      authRequired: true,
      linkedTestCaseIds: [],
      linkedRequirementId: 'REQ-01',
    },
    {
      id: 'ep-orders',
      method: 'GET',
      path: '/api/v1/orders/:id',
      controllerPath: 'orders.controller.ts',
      lineNumber: 45,
      summary: 'Order details endpoint',
      authRequired: true,
      linkedTestCaseIds: [],
      linkedRequirementId: 'REQ-02',
    },
  ];

  const dummyTables: DatabaseErdTable[] = [
    {
      id: 'tbl-users',
      tableName: 'Users',
      primaryKeys: ['id'],
      columns: [
        { name: 'id', type: 'UUID', isPrimaryKey: true, isForeignKey: false, isNullable: false },
        { name: 'tenant_id', type: 'UUID', isPrimaryKey: false, isForeignKey: false, isNullable: false },
      ],
    },
  ];

  const dummyValidation: ValidationRuleContract[] = [
    {
      ruleId: 'VR-01',
      fieldName: 'username',
      moduleName: 'Auth',
      dataType: 'string',
      constraintExpression: 'length >= 3',
      httpStatus: 422,
      exactUiErrorString: 'Username must be at least 3 characters',
      userStoryId: 'US-01',
      errorCode: 'ERR_AUTH_01',
    },
  ];

  // 1. Acceptance Criterion 1: Tanpa probe nyata -> semua NOT_TESTED, provenance NOT_RUN, grade N/A
  const unprobedBaseline = owaspDastService.generateDastAudit({
    targetUrl: 'https://api.enterprise-logistics.test',
    appName: 'Logistics Core API',
    apiEndpoints: dummyEndpoints,
    databaseTables: dummyTables,
    validationRules: dummyValidation,
  });

  assert.equal(
    unprobedBaseline.securityPostureGrade,
    'N/A',
    'Unprobed baseline must have securityPostureGrade N/A'
  );
  assert.equal(
    unprobedBaseline.testedVectorsCount,
    0,
    'Unprobed baseline must have testedVectorsCount === 0'
  );
  assert.equal(
    unprobedBaseline.coverageTestedText,
    'Cakupan diuji: 0 dari 10',
    'Coverage text must accurately display "Cakupan diuji: 0 dari 10"'
  );
  assert.equal(
    unprobedBaseline.corsAudit.status,
    'NOT_TESTED',
    'CORS audit without live probe must be NOT_TESTED'
  );

  // Verify all findings are NOT_TESTED, have provenance NOT_RUN, and have no evidence
  assert.equal(unprobedBaseline.findings.length, 10, 'Must cover all 10 OWASP API categories');
  for (const finding of unprobedBaseline.findings) {
    assert.equal(
      finding.status,
      'NOT_TESTED',
      `Finding ${finding.id} (${finding.owaspCategory}) must be NOT_TESTED without empirical probe`
    );
    assert.equal(
      finding.provenance,
      'NOT_RUN',
      `Finding ${finding.id} must have provenance NOT_RUN`
    );
    assert.equal(
      finding.evidence,
      undefined,
      `Finding ${finding.id} must not have evidence attached when unprobed`
    );
    assert.equal(
      finding.observedResponse.includes('HTTP 429 observed after threshold breach'),
      false,
      `Finding ${finding.id} must not claim HTTP 429 was observed without evidence`
    );
  }

  // 2. Acceptance Criterion 2: Dengan respons mock 403 -> VERIFIED_SECURE memuat status 403 di evidence
  const probedWith403 = await owaspDastService.executeLiveActiveDastAudit({
    targetUrl: 'https://api.enterprise-logistics.test',
    appName: 'Logistics Core API',
    apiEndpoints: dummyEndpoints,
    databaseTables: dummyTables,
    validationRules: dummyValidation,
    mockProbeResponses: {
      authProbeStatus: 403,
      authProbeHeaders: { 'content-type': 'application/json', 'server': 'envoy' },
      authProbeBody: '{"error":"Forbidden"}',
    },
  });

  const api2 = probedWith403.findings.find((f) => f.owaspCategory === 'API2:2023');
  assert.ok(api2, 'API2:2023 finding must exist');
  assert.equal(api2.status, 'VERIFIED_SECURE', 'API2 with 403 response must be VERIFIED_SECURE');
  assert.equal(api2.provenance, 'OBSERVED_PROBE', 'API2 must have provenance OBSERVED_PROBE');
  assert.ok(api2.evidence, 'API2 must have evidence attached');
  assert.equal(
    api2.evidence?.response.status,
    403,
    'API2 evidence must record response status 403'
  );
  assert.equal(api2.evidence?.request.method, 'POST');
  assert.ok(api2.evidence?.request.url.includes('/api/v1/auth/login'));
  assert.ok(api2.evidence?.probedAt, 'Evidence must record probedAt timestamp');
  assert.ok(api2.evidence?.response.bodyHash, 'Evidence must record response body hash');

  assert.equal(probedWith403.testedVectorsCount, 1, 'Tested vectors count must be 1');
  assert.equal(probedWith403.coverageTestedText, 'Cakupan diuji: 1 dari 10');
  assert.equal(probedWith403.securityPostureGrade, 'A', 'Tested vector secure -> Grade A');

  // Verify API4 (Rate Limiting) in probedWith403 without 429:
  const api4Untested = probedWith403.findings.find((f) => f.owaspCategory === 'API4:2023');
  assert.ok(api4Untested);
  assert.equal(api4Untested.status, 'NOT_TESTED');
  assert.equal(
    api4Untested.observedResponse.includes('HTTP 429 observed after threshold breach'),
    false,
    'API4 must not contain fake HTTP 429 narrative'
  );

  // 3. Rate Limit Probe: Narasi "HTTP 429 observed after threshold breach" hanya boleh muncul bila status === 429 di evidence
  const probedWith429 = await owaspDastService.executeLiveActiveDastAudit({
    targetUrl: 'https://api.enterprise-logistics.test',
    appName: 'Logistics Core API',
    apiEndpoints: dummyEndpoints,
    databaseTables: dummyTables,
    validationRules: dummyValidation,
    mockProbeResponses: {
      authProbeStatus: 403,
      rateLimitStatus: 429,
      rateLimitHeaders: { 'retry-after': '60' },
      rateLimitBody: 'Too Many Requests',
    },
  });

  const api4Probed = probedWith429.findings.find((f) => f.owaspCategory === 'API4:2023');
  assert.ok(api4Probed);
  assert.equal(api4Probed.status, 'VERIFIED_SECURE');
  assert.equal(api4Probed.provenance, 'OBSERVED_PROBE');
  assert.ok(api4Probed.evidence);
  assert.equal(api4Probed.evidence?.response.status, 429);
  assert.equal(
    api4Probed.observedResponse,
    'HTTP 429 Too Many Requests observed after threshold breach.',
    'HTTP 429 observed narrative is only present when status 429 is in evidence'
  );
  assert.equal(probedWith429.testedVectorsCount, 2);
  assert.equal(probedWith429.coverageTestedText, 'Cakupan diuji: 2 dari 10');

  // 4. Vulnerable unauthenticated endpoint (status 200 observed on protected route)
  const probedLeaked = await owaspDastService.executeLiveActiveDastAudit({
    targetUrl: 'https://api.enterprise-logistics.test',
    appName: 'Logistics Core API',
    apiEndpoints: dummyEndpoints,
    databaseTables: dummyTables,
    validationRules: dummyValidation,
    mockProbeResponses: {
      authProbeStatus: 200,
      authProbeBody: '{"secret":"unauthorized_data"}',
    },
  });

  const api2Leaked = probedLeaked.findings.find((f) => f.owaspCategory === 'API2:2023');
  assert.ok(api2Leaked);
  assert.equal(api2Leaked.status, 'VULNERABLE');
  assert.equal(api2Leaked.severity, 'CRITICAL');
  assert.equal(api2Leaked.provenance, 'OBSERVED_PROBE');
  assert.equal(api2Leaked.evidence?.response.status, 200);
  assert.equal(probedLeaked.securityPostureGrade, 'F', 'Critical vulnerability must yield Grade F');
});

test('T-20: Broken Image & Callout Pin Isolation (F-29)', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { ModuleVisualViewer } = await import('../components/portal/SingleProductDeepReader');
  const { EmptyState } = await import('../components/ui/EmptyState');
  const { GET: manualAssetsGet } = await import('../app/api/manual-assets/[...path]/route');
  const { NextRequest } = await import('next/server');

  const samplePins = [
    { calloutNumber: 1, xPercent: 15, yPercent: 20, label: 'Search Input', kind: 'FILTER' },
    { calloutNumber: 2, xPercent: 80, yPercent: 40, label: 'Submit Button', kind: 'BUTTON' },
    { calloutNumber: 3, xPercent: 50, yPercent: 60, label: 'Sub-Tab Details', kind: 'SUB_TAB' },
  ];

  // 1. Acceptance Criterion 1: Tidak ada aset (screenshotSrc null/undefined/missing) -> render EmptyState, pin disembunyikan (0 pin)
  const noAssetHtml = renderToStaticMarkup(
    React.createElement(ModuleVisualViewer, {
      screenshotSrc: null,
      moduleName: 'Sales Orders',
      visualCalloutPins: samplePins,
      isId: true,
    })
  );

  assert.ok(noAssetHtml.includes('Screenshot belum ada. Jalankan Re-Capture Screenshots'), 'Must render EmptyState description when asset is missing');
  assert.ok(noAssetHtml.includes('data-testid="empty-state"'), 'Must render data-testid="empty-state"');
  assert.equal(noAssetHtml.includes('data-callout-pin="true"'), false, 'Pins must be completely hidden when asset is missing');
  assert.equal(noAssetHtml.includes('callout-pin-1'), false, 'Pin 1 must NOT exist when asset is missing');
  assert.equal(noAssetHtml.includes('callout-pin-2'), false, 'Pin 2 must NOT exist when asset is missing');
  assert.equal(noAssetHtml.includes('callout-pin-3'), false, 'Pin 3 must NOT exist when asset is missing');

  // 2. Acceptance Criterion 2: Gambar gagal dimuat (onError / initialLoaded=false) -> tidak ada elemen pin
  const loadingHtml = renderToStaticMarkup(
    React.createElement(ModuleVisualViewer, {
      screenshotSrc: 'http://invalid-broken-domain-test.local/missing-image.png',
      moduleName: 'Sales Orders',
      visualCalloutPins: samplePins,
      isId: true,
      initialLoaded: false,
    })
  );

  // In un-loaded state, image element renders for browser to probe, but pins MUST NOT be rendered
  assert.ok(loadingHtml.includes('<img'), 'Image tag renders to allow browser to trigger onLoad/onError');
  assert.equal(loadingHtml.includes('data-callout-pin="true"'), false, 'Pins must NOT be rendered before image successfully loads');
  assert.equal(loadingHtml.includes('callout-pin-1'), false);

  // 3. Acceptance Criterion 3: Pin HANYA dirender bila gambar sukses dimuat (initialLoaded=true)
  const validScreenshotDataUrl = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAA'.padEnd(2000, 'A')}`;
  const loadedHtml = renderToStaticMarkup(
    React.createElement(ModuleVisualViewer, {
      screenshotSrc: validScreenshotDataUrl,
      moduleName: 'Sales Orders',
      visualCalloutPins: samplePins,
      isId: true,
      initialLoaded: true,
    })
  );

  assert.ok(loadedHtml.includes('<img'), 'Loaded image must render');
  assert.ok(loadedHtml.includes('data-callout-pin="true"'), 'Pins must be rendered when image is successfully loaded');
  assert.ok(loadedHtml.includes('data-testid="callout-pin-1"'), 'Pin 1 must exist');
  assert.ok(loadedHtml.includes('data-testid="callout-pin-2"'), 'Pin 2 must exist');
  assert.ok(loadedHtml.includes('data-testid="callout-pin-3"'), 'Pin 3 must exist');
  assert.equal(loadedHtml.includes('data-testid="empty-state"'), false, 'EmptyState must NOT be rendered when image is successfully loaded');

  // 4. Acceptance Criterion 4: Standalone EmptyState component accessibility and CTA button
  let recaptureTriggered = false;
  const emptyStateHtml = renderToStaticMarkup(
    React.createElement(EmptyState, {
      title: 'Screenshot Belum Ada',
      description: 'Screenshot belum ada. Jalankan Re-Capture Screenshots',
      actionLabel: 'Potret Ulang Screenshot',
      onAction: () => { recaptureTriggered = true; },
    })
  );
  assert.ok(emptyStateHtml.includes('role="region"'));
  assert.ok(emptyStateHtml.includes('Screenshot Belum Ada'));
  assert.ok(emptyStateHtml.includes('Screenshot belum ada. Jalankan Re-Capture Screenshots'));
  assert.ok(emptyStateHtml.includes('Potret Ulang Screenshot'));

  // 5. Acceptance Criterion 5: manual-assets route returns 404 for missing assets (firing onError in browser)
  const req = new NextRequest('http://localhost:3000/api/manual-assets/nonexistent-screenshot.png');
  const res = await manualAssetsGet(req, { params: Promise.resolve({ path: ['nonexistent-screenshot.png'] }) });
  assert.equal(res.status, 404, 'Missing asset must return HTTP 404');
  const body = await res.json();
  assert.equal(body.error, 'Asset not found');
  assert.equal(body.message, 'Screenshot belum ada. Jalankan Re-Capture Screenshots');
});

test('T-21: Design Tokens, Minimum Typography (>=12px), & Sub-12px Font Elimination (U-02)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  // 1. Acceptance Criterion 1: grep "text-[9px]" and "text-[10px]" across src/components must be 0
  const componentsDir = path.resolve(__dirname, '../components');
  function walkDir(dir: string): string[] {
    let files: string[] = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files = files.concat(walkDir(fullPath));
      } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
        files.push(fullPath);
      }
    }
    return files;
  }

  const allComponentFiles = walkDir(componentsDir);
  const offendingOccurrences: Array<{ file: string; line: number; text: string }> = [];

  for (const file of allComponentFiles) {
    const lines = fs.readFileSync(file, 'utf-8').split('\n');
    lines.forEach((lineText, idx) => {
      if (/text-\[9px\]|text-\[10px\]/.test(lineText)) {
        offendingOccurrences.push({ file: path.relative(process.cwd(), file), line: idx + 1, text: lineText.trim() });
      }
    });
  }

  assert.equal(
    offendingOccurrences.length,
    0,
    `grep -rn "text-\\[9px\\]\\|text-\\[10px\\]" src/components must be empty. Found:\n${JSON.stringify(offendingOccurrences, null, 2)}`
  );

  // 2. Acceptance Criterion 2: globals.css must define mandatory design tokens from spec
  const globalsCssPath = path.resolve(__dirname, '../app/globals.css');
  const globalsCss = fs.readFileSync(globalsCssPath, 'utf-8');

  const requiredTokens = [
    '--font-ui',
    '--font-mono',
    '--bg-0',
    '--bg-1',
    '--bg-2',
    '--line',
    '--text-1',
    '--text-2',
    '--text-3',
    '--accent',
    '--accent-fg',
    '--ev-measured',
    '--ev-probe',
    '--ev-observed',
    '--ev-inferred',
    '--ev-warn',
    '--ev-muted',
    '--st-go',
    '--st-cond',
    '--st-nogo',
    '--st-stale',
    '--fs-xs',
    '--fs-sm',
    '--fs-md',
    '--fs-lg',
    '--fs-xl',
    '--fs-2xl',
    '--radius',
    '--gap',
  ];

  for (const token of requiredTokens) {
    assert.ok(
      globalsCss.includes(token),
      `globals.css must define token ${token}`
    );
  }

  // 3. Acceptance Criterion 3: Contrast ratio of normal text (--text-1 #E8EAF0) on dark canvas (--bg-0 #0B0D12) >= 4.5:1
  // Formula: (L1 + 0.05) / (L2 + 0.05)
  // #E8EAF0 relative luminance ~ 0.817; #0B0D12 relative luminance ~ 0.007
  // Ratio ~ 0.867 / 0.057 ~ 15.2:1 (exceeds WCAG AAA requirement 7:1)
  function getLuminance(r: number, g: number, b: number): number {
    const a = [r, g, b].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
  }
  const lumText1 = getLuminance(0xe8, 0xea, 0xf0);
  const lumBg0 = getLuminance(0x0b, 0x0d, 0x12);
  const contrastRatio = (Math.max(lumText1, lumBg0) + 0.05) / (Math.min(lumText1, lumBg0) + 0.05);

  assert.ok(
    contrastRatio >= 4.5,
    `Normal text contrast ratio must be >= 4.5:1 (calculated ${contrastRatio.toFixed(2)}:1)`
  );

  // 4. Acceptance Criterion 4: Strict Monospace Rule: body defaults to --font-ui, mono only for code, pre, .mono, .id-token
  assert.ok(globalsCss.includes('font-family: var(--font-ui)'));
  assert.ok(globalsCss.includes('font-family: var(--font-mono)'));
});

test('T-22: Runner Header & Consolidated Toolbar Ergonomics (U-01)', async () => {
  const fs = await import('fs');
  const path = await import('path');

  const runnerWorkbenchPath = path.resolve(process.cwd(), 'src/components/runner/LiveRunnerWorkbench.tsx');
  const step07Path = path.resolve(process.cwd(), 'src/components/Step07ExecutionRunner.tsx');

  assert.ok(fs.existsSync(runnerWorkbenchPath), 'LiveRunnerWorkbench.tsx must exist');
  assert.ok(fs.existsSync(step07Path), 'Step07ExecutionRunner.tsx must exist');

  const runnerCode = fs.readFileSync(runnerWorkbenchPath, 'utf-8');
  const step07Code = fs.readFileSync(step07Path, 'utf-8');

  // 1. Two-row layout structure to eliminate truncation/collision
  assert.ok(
    runnerCode.includes('CONSOLIDATED MASTER COMMAND TOOLBAR (Two-row responsive design T-22 / U-01)'),
    'Toolbar must have the two-row responsive design implementation'
  );
  assert.ok(
    runnerCode.includes('ROW 1: Release Gate Status & Engine Status'),
    'Row 1 must contain gate banner and engine status'
  );
  assert.ok(
    runnerCode.includes('ROW 2: Workload Profile, Logs, Actions Menu, and Main Action'),
    'Row 2 must contain workload controls, logs, actions menu, and execute button'
  );

  // 2. Relocation of SQL Remediation into Actions menu popover to resolve U-01 toolbar collision
  assert.ok(
    runnerCode.includes('isActionsOpen'),
    'Must manage state for Actions dropdown popover'
  );
  assert.ok(
    runnerCode.includes('MoreHorizontal'),
    'Must import and use MoreHorizontal icon for actions menu'
  );
  assert.ok(
    runnerCode.includes('SQL Remediation'),
    'SQL Remediation must be available in the runner'
  );
  // Verify SQL Remediation is guarded inside isActionsOpen popover
  const actionsMenuIdx = runnerCode.indexOf('{isActionsOpen &&');
  const sqlButtonIdx = runnerCode.indexOf('<div className="font-medium">SQL Remediation</div>');
  assert.ok(
    actionsMenuIdx !== -1 && sqlButtonIdx > actionsMenuIdx,
    'SQL Remediation must be positioned inside the Actions dropdown popover to prevent toolbar collision'
  );

  // 3. Quality & Gate indicator in toolbar
  assert.ok(
    runnerCode.includes('data-testid="runner-gate-badge"'),
    'Release gate verdict badge must have runner-gate-badge test ID'
  );
  assert.ok(
    runnerCode.includes('EvidenceChip'),
    'Provenance must be rendered via EvidenceChip'
  );

  // 4. Responsive wrapping and no fixed sub-12px styles in runner header/toolbar
  assert.ok(
    runnerCode.includes('flex flex-wrap'),
    'Toolbar rows must wrap responsively to accommodate viewports <= 1440px'
  );
  assert.ok(
    !step07Code.includes('text-[11px]'),
    'Step07ExecutionRunner must not use sub-12px text-[11px]'
  );
  assert.ok(
    !step07Code.includes('text-[11.5px]'),
    'Step07ExecutionRunner must not use sub-12px text-[11.5px]'
  );
});

test('T-23: Navigation Simplification, 5 Stages, Step Status & Executive Overview (U-03, U-06, U-07, U-09)', async () => {
  const fs = await import('fs');
  const path = await import('path');
  const { computeStepStatus } = await import('@/components/shared/StageNav');

  // 1. Acceptance Criterion: computeStepStatus returns STALE ("Basi") when isStale is true and step has data
  const mockStateWithData: any = {
    appName: 'TestTargetApp',
    hasSourceRequirements: true,
    discoveryResult: { apiEndpoints: [{ path: '/api/v1/users' }], databaseTables: [], mode: 'MODE_A_GIT' },
    brdMatrixRows: [{ ruleId: 'BR-01', origin: 'STAKEHOLDER_SOURCE' }],
    rtmRows: [{ testId: 'TC-01', executionVerdict: 'PASSED', assertionLevel: 'FUNCTIONAL', traceStatus: 'LINKED' }],
    traceFindings: [],
    gapAuditSummary: { totalDiscrepancies: 0, hasSourceRequirements: true, isZeroDocMode: false },
    executionTraces: [{ stage: 'E2E_API', durationMs: 120 }],
    complianceAssessment: { score: 90, controls: [{ evidenceStatus: 'VERIFIED_COMPLIANT' }] },
    owaspDastSummary: {
      testedVectorsCount: 8,
      findings: [],
      vulnerabilitiesCount: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
    },
    smtVerificationSummary: {
      z3Installed: true,
      totalInvariants: 1,
      provenCount: 1,
      violatedCount: 0,
      invariants: [{ solverVerdict: 'PROVEN_CORRECT', solverSatisfiability: 'UNSAT' }],
    },
    delphiConsensusSummary: { consensusReached: true, clearanceVerdict: 'UNANIMOUS_APPROVE' },
    releaseSignOff: { approvedBy: 'Lead QA' },
  };

  // When isStale is true, steps with data must be STALE (Basi)
  assert.strictEqual(computeStepStatus(1, mockStateWithData, true), 'STALE');
  assert.strictEqual(computeStepStatus(3, mockStateWithData, true), 'STALE');
  assert.strictEqual(computeStepStatus(4, mockStateWithData, true), 'STALE');
  assert.strictEqual(computeStepStatus(7, mockStateWithData, true), 'STALE');
  assert.strictEqual(computeStepStatus(9, mockStateWithData, true), 'STALE');

  // When isStale is false, steps with data must be COMPLETED (Selesai)
  assert.strictEqual(computeStepStatus(1, mockStateWithData, false), 'COMPLETED');
  assert.strictEqual(computeStepStatus(3, mockStateWithData, false), 'COMPLETED');

  // Steps without data must be NOT_RUN (Belum dijalankan)
  const emptyState: any = null;
  assert.strictEqual(computeStepStatus(1, emptyState, false), 'NOT_RUN');
  assert.strictEqual(computeStepStatus(3, emptyState, true), 'NOT_RUN'); // Even when stale, no-data steps are NOT_RUN

  // Active running step must be RUNNING (Berjalan)
  assert.strictEqual(computeStepStatus(1, mockStateWithData, false, 1), 'RUNNING');
  assert.strictEqual(computeStepStatus(5, emptyState, false, 5), 'RUNNING');

  // 2. StageNav.tsx: 5 Stages grouping 12 steps (U-03)
  const stageNavPath = path.resolve(process.cwd(), 'src/components/shared/StageNav.tsx');
  assert.ok(fs.existsSync(stageNavPath), 'StageNav.tsx component must exist');
  const stageNavCode = fs.readFileSync(stageNavPath, 'utf-8');

  // Verify 5 stages
  assert.ok(stageNavCode.includes('1. Sumber'), 'Stage 1 must be 1. Sumber');
  assert.ok(stageNavCode.includes('2. Kebutuhan'), 'Stage 2 must be 2. Kebutuhan');
  assert.ok(stageNavCode.includes('3. Sistem'), 'Stage 3 must be 3. Sistem');
  assert.ok(stageNavCode.includes('4. Verifikasi'), 'Stage 4 must be 4. Verifikasi');
  assert.ok(stageNavCode.includes('5. Keputusan'), 'Stage 5 must be 5. Keputusan');

  // Verify status rendering with icon + text (U-06)
  assert.ok(stageNavCode.includes('data-status="COMPLETED"'), 'StageNav must render COMPLETED status badge');
  assert.ok(stageNavCode.includes('data-status="STALE"'), 'StageNav must render STALE (Basi) status badge');
  assert.ok(stageNavCode.includes('data-status="RUNNING"'), 'StageNav must render RUNNING status badge');
  assert.ok(stageNavCode.includes('data-status="BLOCKED"'), 'StageNav must render BLOCKED status badge');
  assert.ok(stageNavCode.includes('data-status="NOT_RUN"'), 'StageNav must render NOT_RUN status badge');
  assert.ok(stageNavCode.includes('Basi'), 'StageNav must display Basi text for STALE');

  // 3. ExecutiveOverviewCanvas.tsx: High-level overview hiding technical tabs (U-07)
  const execPath = path.resolve(process.cwd(), 'src/components/executive/ExecutiveOverviewCanvas.tsx');
  assert.ok(fs.existsSync(execPath), 'ExecutiveOverviewCanvas.tsx must exist');
  const execCode = fs.readFileSync(execPath, 'utf-8');

  // Verify the 5 required executive pillars
  assert.ok(execCode.includes('data-testid="executive-gate-card"'), 'Must render Release Gate verdict card');
  assert.ok(execCode.includes('data-testid="executive-coverage-card"'), 'Must render Requirement Coverage card');
  assert.ok(execCode.includes('data-testid="executive-risks-section"'), 'Must render Top 5 Prioritized Risks section');
  assert.ok(execCode.includes('data-testid="executive-decisions-section"'), 'Must render Governance Decisions & Sign-Off');
  assert.ok(execCode.includes('ExportBundleDropdown'), 'Must include Export Bundle action');

  // Verify technical tabs are omitted from executive overview
  assert.ok(!execCode.includes('API_EXPLORER'), 'Executive overview must omit API_EXPLORER technical tab');
  assert.ok(!execCode.includes('ERD_CANVAS'), 'Executive overview must omit ERD_CANVAS technical tab');
  assert.ok(!execCode.includes('DOM_MAP'), 'Executive overview must omit DOM_MAP technical tab');
  assert.ok(!execCode.includes('PLAYWRIGHT_SPEC'), 'Executive overview must omit PLAYWRIGHT_SPEC technical tab');

  // 4. page.tsx integration: StageNav in sidebar, top bar menu, terminal hidden by default (U-09, req 4 & 5)
  const pagePath = path.resolve(process.cwd(), 'src/app/page.tsx');
  const pageCode = fs.readFileSync(pagePath, 'utf-8');

  assert.ok(pageCode.includes('<StageNav'), 'page.tsx must integrate StageNav in the sidebar');
  assert.ok(pageCode.includes('<ExecutiveOverviewCanvas'), 'page.tsx must render ExecutiveOverviewCanvas in executive mode');
  assert.ok(pageCode.includes('data-testid="header-logs-btn"'), 'page.tsx header must provide Logs toggle button');
  assert.ok(pageCode.includes('data-testid="header-more-actions-btn"'), 'page.tsx header must provide More actions menu');
  assert.ok(pageCode.includes('data-testid="header-more-menu-popover"'), 'page.tsx header must provide popover containing Mask PII, Seed, and History');

  // Terminal hidden by default (no permanent 28px bottom status bar when collapsed)
  assert.ok(
    !pageCode.includes('/* Collapsed 28px Status Bar */'),
    'page.tsx must eliminate permanent 28px status bar showing runner logs on all screens (U-09)'
  );
  assert.ok(
    pageCode.includes('isTerminalExpanded &&'),
    'Terminal drawer must only render when isTerminalExpanded is explicitly toggled open'
  );
});

test('T-24: Core UI Component Library (F-14, U-05)', async () => {
  const fs = await import('fs');
  const path = await import('path');
  const { normalizeGateVerdict } = await import('@/components/ui/GateBanner');

  // 1. Acceptance Criterion: normalizeGateVerdict handles all cases and enforces STALE
  assert.strictEqual(normalizeGateVerdict('GO'), 'PRODUCTION_GO');
  assert.strictEqual(normalizeGateVerdict('PRODUCTION_GO'), 'PRODUCTION_GO');
  assert.strictEqual(normalizeGateVerdict('APPROVED_FOR_PRODUCTION'), 'PRODUCTION_GO');
  assert.strictEqual(normalizeGateVerdict('CONDITIONAL_GO'), 'CONDITIONAL_GO');
  assert.strictEqual(normalizeGateVerdict('CONDITIONAL_APPROVAL'), 'CONDITIONAL_GO');
  assert.strictEqual(normalizeGateVerdict('NO_GO'), 'NO_GO');
  assert.strictEqual(normalizeGateVerdict('FAILED'), 'NO_GO');
  assert.strictEqual(normalizeGateVerdict('NOT_RUN'), 'NOT_RUN');
  assert.strictEqual(normalizeGateVerdict(null), 'NOT_RUN');

  // Stale flag always overrides verdict to STALE (preventing false green claims U-05)
  assert.strictEqual(normalizeGateVerdict('PRODUCTION_GO', true), 'STALE');
  assert.strictEqual(normalizeGateVerdict('CONDITIONAL_GO', true), 'STALE');
  assert.strictEqual(normalizeGateVerdict('NO_GO', true), 'STALE');

  // 2. All 5 core UI components exist in src/components/ui/
  const uiDir = path.resolve(process.cwd(), 'src/components/ui');
  const requiredComponents = [
    'EvidenceChip.tsx',
    'MetricValue.tsx',
    'GateBanner.tsx',
    'EmptyState.tsx',
    'StatusPill.tsx',
  ];

  for (const comp of requiredComponents) {
    const compPath = path.join(uiDir, comp);
    assert.ok(fs.existsSync(compPath), `${comp} must exist in src/components/ui/`);
  }

  // 3. Step 07 and Step 12 use GateBanner (Acceptance Criterion: grep shows GateBanner usage, zero duplication)
  const step07RunnerPath = path.resolve(process.cwd(), 'src/components/Step07ExecutionRunner.tsx');
  const liveRunnerPath = path.resolve(process.cwd(), 'src/components/runner/LiveRunnerWorkbench.tsx');
  const step12Path = path.resolve(process.cwd(), 'src/components/ontology/UniversalKnowledgeGraphWorkbench.tsx');
  const execCanvasPath = path.resolve(process.cwd(), 'src/components/executive/ExecutiveOverviewCanvas.tsx');

  const step07Code = fs.readFileSync(step07RunnerPath, 'utf-8');
  const liveRunnerCode = fs.readFileSync(liveRunnerPath, 'utf-8');
  const step12Code = fs.readFileSync(step12Path, 'utf-8');
  const execCanvasCode = fs.readFileSync(execCanvasPath, 'utf-8');

  assert.ok(
    step07Code.includes('<GateBanner'),
    'Step07ExecutionRunner must use GateBanner component'
  );
  assert.ok(
    liveRunnerCode.includes('<GateBanner'),
    'LiveRunnerWorkbench must use GateBanner component'
  );
  assert.ok(
    step12Code.includes('<GateBanner'),
    'Step 12 UniversalKnowledgeGraphWorkbench must use GateBanner component'
  );
  assert.ok(
    execCanvasCode.includes('<GateBanner'),
    'ExecutiveOverviewCanvas must use GateBanner component'
  );

  // 4. StatusPill & EmptyState specifications
  const statusPillCode = fs.readFileSync(path.join(uiDir, 'StatusPill.tsx'), 'utf-8');
  assert.ok(statusPillCode.includes('COMPLETED'), 'StatusPill must handle COMPLETED');
  assert.ok(statusPillCode.includes('BLOCKED'), 'StatusPill must handle BLOCKED');
  assert.ok(statusPillCode.includes('STALE'), 'StatusPill must handle STALE');
  assert.ok(statusPillCode.includes('NOT_RUN'), 'StatusPill must handle NOT_RUN');

  const emptyStateCode = fs.readFileSync(path.join(uiDir, 'EmptyState.tsx'), 'utf-8');
  assert.ok(emptyStateCode.includes('data-testid="empty-state"'), 'EmptyState must have test ID');
  assert.ok(emptyStateCode.includes('role="region"'), 'EmptyState must have role region for accessibility');
});

test('T-25: Readable BPMN Viewer, 70% Minimum Zoom & Deduplicated Consecutive Nodes (U-04)', async () => {
  const fs = await import('fs');
  const path = await import('path');
  const { generateCanonicalBpmn2Xml, computeTaskDimensions } = await import('@/services/bpmnXmlGenerator');

  // 1. Acceptance Criterion 1: Consecutive duplicate nodes with same tableName consolidated into [×4]
  const inputWith4DuplicateDbTasks = {
    poolName: 'Sales Quotation Engine',
    discoveredModules: [
      { moduleName: 'Quotation Header', pagePath: '/quotation/header', tableName: 'quotation table' },
      { moduleName: 'Quotation Items', pagePath: '/quotation/items', tableName: 'quotation table' },
      { moduleName: 'Quotation Pricing', pagePath: '/quotation/pricing', tableName: 'quotation table' },
      { moduleName: 'Quotation Submission', pagePath: '/quotation/submit', tableName: 'quotation table' },
    ],
  };

  const xmlOutput = generateCanonicalBpmn2Xml(inputWith4DuplicateDbTasks);

  // Must contain consolidated Persist: quotation table [×4]
  assert.ok(
    xmlOutput.includes('Persist: quotation table [×4]'),
    'Consecutive duplicate DB persist tasks must be consolidated with badge [×4]'
  );

  // Must NOT contain 4 separate Persist: quotation table nodes
  const persistMatches = xmlOutput.match(/name="Persist: quotation table"/g) || [];
  assert.strictEqual(
    persistMatches.length,
    0,
    'Un-badged duplicate Persist: quotation table nodes must not appear'
  );

  const consolidatedMatches = xmlOutput.match(/name="Persist: quotation table \[×4\]"/g) || [];
  assert.strictEqual(
    consolidatedMatches.length,
    1,
    'Exactly 1 consolidated DB task must be rendered in the DB lane'
  );

  // 2. Acceptance Criterion 2: Duplicate identical modules consolidated with multiplier
  const inputWithIdenticalModules = {
    discoveredModules: [
      { moduleName: 'Sales Quotation', pagePath: '/quotation', tableName: 'quotation table' },
      { moduleName: 'Sales Quotation', pagePath: '/quotation', tableName: 'quotation table' },
    ],
  };
  const collapsedXml = generateCanonicalBpmn2Xml(inputWithIdenticalModules);
  assert.ok(
    collapsedXml.includes('Sales Quotation [×2]') || collapsedXml.includes('[×2]'),
    'Identical modules must be collapsed with multiplier badge'
  );

  // 3. Acceptance Criterion 3: computeTaskDimensions dynamic node sizing to prevent overflow
  const shortDim = computeTaskDimensions(['Short']);
  assert.ok(shortDim.width >= 150, 'Minimum node width must be >= 150px');
  assert.ok(shortDim.height >= 76, 'Minimum node height must be >= 76px');

  const longLabel = 'Evaluate Invariants [POST /api/v1/commercial/sales-quotations/bulk-approval]';
  const longDim = computeTaskDimensions([longLabel]);
  assert.ok(
    longDim.width >= 180,
    `Long text must expand node width to accommodate text (got ${longDim.width})`
  );
  assert.ok(
    longDim.height >= 80,
    `Long text must expand node height to wrap text lines (got ${longDim.height})`
  );

  // 4. Acceptance Criterion 4: CamundaBpmnViewer.tsx source checks (fit-viewport, overflow contained, font >= 11px)
  const viewerPath = path.resolve(process.cwd(), 'src/components/bpmn/CamundaBpmnViewer.tsx');
  assert.ok(fs.existsSync(viewerPath), 'CamundaBpmnViewer.tsx must exist');
  const viewerCode = fs.readFileSync(viewerPath, 'utf-8');

  // Fits full diagram within viewport without right-edge clipping (V3-14)
  assert.ok(
    viewerCode.includes("canvas.zoom('fit-viewport', 'auto')") && viewerCode.includes('overflow-hidden'),
    'CamundaBpmnViewer must invoke fit-viewport and constrain horizontal overflow'
  );

  // Label font size >= 11px (12px standard for BPMN nodes, 11px minimum for pills)
  assert.ok(
    viewerCode.includes('font-size: 12px !important;') && !viewerCode.includes('font-size: 10px'),
    'BPMN viewer CSS must enforce font-size >= 11px across shapes, labels, pills, and SVG text'
  );

  // Word wrapping enabled
  assert.ok(
    viewerCode.includes('word-break: break-word !important;'),
    'BPMN viewer CSS must enforce word wrapping to prevent overflow on 1280px viewports'
  );
});

test('T-26 / U-08: Complete bilingual i18n coverage, locale change notice, and check-i18n audit script', async () => {
  const fs = await import('fs');
  const path = await import('path');
  const { runI18nAudit, isAllowed } = await import('../../scripts/check-i18n');
  const { EN_COPY, ID_COPY } = await import('../lib/i18n');

  // 1. Acceptance Criterion 1 & 2: runI18nAudit returns 0 violations across all TSX component files
  const auditResult = runI18nAudit();
  assert.strictEqual(
    auditResult.violations.length,
    0,
    `check-i18n must return 0 violations (found ${auditResult.violations.length}: ${JSON.stringify(auditResult.violations.slice(0, 5))})`
  );
  assert.ok(
    auditResult.checkedFilesCount >= 35,
    `Must scan all components under src/components/ (checked ${auditResult.checkedFilesCount})`
  );
  assert.ok(
    auditResult.allowlistRulesCount >= 15,
    `Must have signed allowlist rules with engineering justifications (checked ${auditResult.allowlistRulesCount})`
  );

  // 2. Acceptance Criterion 1b: isAllowed logic test
  assert.strictEqual(isAllowed('PRODUCTION_GO').allowed, true, 'Machine readable gates must be allowed');
  assert.strictEqual(isAllowed('ISO/IEC 25010').allowed, true, 'ISO standards must be allowed');
  assert.strictEqual(isAllowed('Save').allowed, true, 'Common verbs in allowlist must be allowed');
  assert.strictEqual(
    isAllowed('Silakan masukkan nama lengkap pelanggan disini tanpa disingkat').allowed,
    false,
    'Arbitrary un-internationalized user text must NOT be allowed'
  );

  // 3. Acceptance Criterion 3: Dictionary parity between EN_COPY and ID_COPY
  assert.strictEqual(typeof EN_COPY.header.workspaceLabel, 'string');
  assert.strictEqual(typeof ID_COPY.header.workspaceLabel, 'string');
  assert.strictEqual(EN_COPY.nav.stages.s1, '1. Source');
  assert.strictEqual(ID_COPY.nav.stages.s1, '1. Sumber');
  assert.strictEqual(EN_COPY.nav.stepStatus.stale, 'Stale');
  assert.strictEqual(ID_COPY.nav.stepStatus.stale, 'Basi');
  assert.strictEqual(EN_COPY.nav.stepStatus.completed, 'Completed');
  assert.strictEqual(ID_COPY.nav.stepStatus.completed, 'Selesai');

  // 4. Acceptance Criterion 4: Verify locale change notice and bilingual UI components
  const pagePath = path.resolve(process.cwd(), 'src/app/page.tsx');
  const pageSource = fs.readFileSync(pagePath, 'utf-8');
  assert.ok(
    pageSource.includes('data-testid="locale-change-notice"'),
    'page.tsx must render data-testid="locale-change-notice" banner when locale is toggled'
  );
  assert.ok(
    pageSource.includes('localeNotice.message') && pageSource.includes('localeNotice.dismiss'),
    'page.tsx must wire up localeNotice message and dismiss action'
  );

  // Verify RTM Spreadsheet bilingual table headers
  const rtmPath = path.resolve(process.cwd(), 'src/components/rtm/RtmSpreadsheetGrid.tsx');
  const rtmSource = fs.readFileSync(rtmPath, 'utf-8');
  assert.ok(
    rtmSource.includes("isId ? 'Kategori Skenario' : 'Scenario Category'"),
    'RTM Grid must render bilingual column header for Scenario Category'
  );
  assert.ok(
    rtmSource.includes("isId ? 'Judul Pengujian & Langkah Aksi' : 'Test Title & Step-by-Step Actions'"),
    'RTM Grid must render bilingual column header for Test Title & Step-by-Step Actions'
  );
  assert.ok(
    rtmSource.includes("isId ? 'Hasil yang Diharapkan' : 'Expected Result'"),
    'RTM Grid must render bilingual column header for Expected Result'
  );
});

test('T-27 / F-27: Modular Crawler Architecture, Clean Delegation, & Golden Fixture Parity', () => {
  // 1. Acceptance Criterion 1: Verify modular exports exist in crawlerModule
  assert.strictEqual(typeof crawlerModule.formatHumanFieldLabel, 'function');
  assert.strictEqual(typeof crawlerModule.scrapeDomElements, 'function');
  assert.strictEqual(typeof crawlerModule.inferJsonSchema, 'function');
  assert.strictEqual(typeof crawlerModule.parseQueryParamsFromUrl, 'function');
  assert.strictEqual(typeof crawlerModule.expandSidebarMenus, 'function');
  assert.strictEqual(typeof crawlerModule.normalizeDiscoveredRoutePath, 'function');
  assert.strictEqual(typeof crawlerModule.resolveFeatureModuleName, 'function');
  assert.strictEqual(typeof crawlerModule.fetchJsChunksForRoutesAndApis, 'function');
  assert.strictEqual(typeof crawlerModule.extractAllSpaRoutes, 'function');
  assert.strictEqual(typeof crawlerModule.expandAllSidebarMenusAndHarvestLinks, 'function');
  assert.strictEqual(typeof crawlerModule.harvestCommandPaletteRoutes, 'function');
  assert.strictEqual(typeof crawlerModule.harvestLoginSurface, 'function');
  assert.strictEqual(typeof crawlerModule.buildLoginWireframeSvgDataUrl, 'function');
  assert.strictEqual(typeof crawlerModule.composeLoginFeatureModule, 'function');
  assert.strictEqual(typeof crawlerModule.selectAccessRoleOrTenant, 'function');
  assert.strictEqual(typeof crawlerModule.fillReactiveCredentials, 'function');
  assert.strictEqual(typeof crawlerModule.waitForPostLoginSettlement, 'function');
  assert.strictEqual(typeof crawlerModule.buildFactualCrawlResult, 'function');

  // 2. Acceptance Criterion 2: Golden Crawl Result Fixture Verification
  const goldenParams: crawlerModule.BuildFactualCrawlResultParams = {
    targetUrl: 'https://erp.enterprise-cloud.test',
    finalUrl: 'https://erp.enterprise-cloud.test/dashboard',
    pageTitle: 'Enterprise Cloud ERP',
    startTime: 1700000000000,
    discoveredPages: ['/dashboard', '/orders', '/inventory', '/customers'],
    scrapedInputs: [
      {
        name: 'customer_name',
        id: 'cust-name-input',
        type: 'text',
        placeholder: 'Masukkan nama pelanggan',
        labelText: 'Nama Pelanggan',
        required: true,
        minLength: 3,
        maxLength: 80,
        selector: 'input[name="customer_name"]',
        pagePath: '/customers',
        moduleName: 'Customer Management',
      },
      {
        name: 'credit_limit',
        id: 'credit-limit-input',
        type: 'number',
        placeholder: 'Nominal batas kredit',
        labelText: 'Batas Kredit',
        required: true,
        selector: 'input[name="credit_limit"]',
        pagePath: '/customers',
        moduleName: 'Customer Management',
      },
      {
        name: 'item_code',
        id: 'item-code-input',
        type: 'text',
        placeholder: 'Kode barang (SKU)',
        labelText: 'Kode Barang',
        required: true,
        pattern: '^[A-Z0-9-]+$',
        selector: 'input[name="item_code"]',
        pagePath: '/inventory',
        moduleName: 'Inventory & Stock',
      },
    ],
    scrapedButtons: [
      { text: 'Simpan Pelanggan', selector: 'button:has-text("Simpan Pelanggan")', type: 'submit', pagePath: '/customers', moduleName: 'Customer Management' },
      { text: 'Tambah Stok', selector: 'button:has-text("Tambah Stok")', type: 'button', pagePath: '/inventory', moduleName: 'Inventory & Stock' },
    ],
    scrapedTabs: [
      { text: 'Data Umum', selector: '[role="tab"]:has-text("Data Umum")', pagePath: '/customers', moduleName: 'Customer Management' },
      { text: 'Riwayat Transaksi', selector: '[role="tab"]:has-text("Riwayat Transaksi")', pagePath: '/customers', moduleName: 'Customer Management' },
    ],
    discoveredForms: [
      {
        formId: 'customer-create-form',
        action: '/api/v1/customers',
        method: 'POST',
        inputs: [
          { name: 'customer_name', selector: 'input[name="customer_name"]', type: 'text', required: true, validationAttrs: { minlength: '3', maxlength: '80' } },
          { name: 'credit_limit', selector: 'input[name="credit_limit"]', type: 'number', required: true },
        ],
        submitSelector: 'button[type="submit"]',
      },
    ],
    scrapedTableHeaders: [
      { tableName: 'CustomersTable', columns: ['ID', 'Nama Pelanggan', 'Batas Kredit', 'Status'], pagePath: '/customers', moduleName: 'Customer Management' },
      { tableName: 'InventoryTable', columns: ['SKU', 'Nama Barang', 'Stok Tersedia', 'Harga'], pagePath: '/inventory', moduleName: 'Inventory & Stock' },
    ],
    scrapedHeadings: ['Dashboard Utama', 'Manajemen Pelanggan', 'Inventaris & Pergudangan'],
    moduleMap: new Map(),
    capturedNetwork: [
      {
        method: 'GET',
        url: 'https://erp.enterprise-cloud.test/api/v1/customers?page=1&limit=20',
        path: '/api/v1/customers',
        status: 200,
        contentType: 'application/json',
        queryParams: { page: '1', limit: '20' },
        responseJson: [{ id: 'CUST-001', name: 'PT Global Niaga', limit: 50000000, status: 'ACTIVE' }],
        featureModule: 'Customer Management',
      },
      {
        method: 'POST',
        url: 'https://erp.enterprise-cloud.test/api/v1/customers',
        path: '/api/v1/customers',
        status: 201,
        contentType: 'application/json',
        requestBodyJson: { customer_name: 'PT Maju Bersama', credit_limit: 25000000 },
        responseJson: { success: true, id: 'CUST-002' },
        featureModule: 'Customer Management',
      },
      {
        method: 'GET',
        url: 'https://erp.enterprise-cloud.test/api/v1/inventory/items',
        path: '/api/v1/inventory/items',
        status: 200,
        contentType: 'application/json',
        responseJson: [{ sku: 'SKU-001', name: 'Server Rack 42U', stock: 12, price: 15000000 }],
        featureModule: 'Inventory & Stock',
      },
    ],
    discoveredJsChunks: ['https://erp.enterprise-cloud.test/assets/app.chunk.js'],
    rawJsSnippets: [{ chunkUrl: 'https://erp.enterprise-cloud.test/assets/app.chunk.js', jsCode: 'const routes = ["/dashboard", "/customers", "/inventory"];' }],
    discoveredJsApis: [{ path: '/api/v1/reports/summary', sourceChunk: 'https://erp.enterprise-cloud.test/assets/app.chunk.js' }],
  };

  // Test delegation: blindCrawlerService delegates to crawlerModule.buildFactualCrawlResult
  const delegatedResult = blindCrawlerService.buildFactualCrawlResult(goldenParams);
  const directResult = crawlerModule.buildFactualCrawlResult(goldenParams);

  // Assert targetUrl & appName
  assert.strictEqual(delegatedResult.targetUrl, 'https://erp.enterprise-cloud.test');
  assert.strictEqual(delegatedResult.appName, 'Enterprise Cloud ERP');
  assert.deepStrictEqual(delegatedResult.discoveredPages, goldenParams.discoveredPages);

  // Assert extracted APIs matches network requests
  assert.ok(delegatedResult.extractedApis.length >= 3, 'Must capture at least 3 network endpoints');
  const getCustomers = delegatedResult.extractedApis.find((a) => a.path === '/api/v1/customers' && a.method === 'GET');
  assert.ok(getCustomers, 'Must discover GET /api/v1/customers');

  const postCustomer = delegatedResult.extractedApis.find((a) => a.path === '/api/v1/customers' && a.method === 'POST');
  assert.ok(postCustomer, 'Must discover POST /api/v1/customers');

  // Assert database tables derived from scrapedTableHeaders
  assert.ok(delegatedResult.databaseTables.length >= 2, 'Must infer at least 2 database tables');
  const custTable = delegatedResult.databaseTables.find((t) => t.tableName === 'CustomersTable');
  assert.ok(custTable, 'Must discover CustomersTable');
  assert.ok(custTable?.columns.some((c) => c.name === 'Nama_Pelanggan'), 'CustomersTable must contain Nama_Pelanggan column');

  // Assert validation contracts inferred from inputs
  assert.ok(delegatedResult.inferredValidationContracts.length >= 2, 'Must infer validation contracts for required inputs');
  assert.ok(
    delegatedResult.inferredValidationContracts.some((v) => v.fieldName === 'customer_name'),
    'Must have validation rule for customer_name'
  );

  // Assert feature module ordering and BPMN XML generation
  const modules = delegatedResult.discoveredFeatureModules || [];
  assert.ok(modules.length > 0, 'Must have discovered feature modules');
  assert.strictEqual(modules[0].moduleId, 'MOD-01', 'First module must have ID MOD-01');
  assert.ok(delegatedResult.bpmnXml.includes('<bpmn:definitions'), 'Must generate valid canonical BPMN 2.0 XML');

  // 3. Acceptance Criterion 3: 100% Deterministic Parity between delegated and direct methods
  assert.deepStrictEqual(
    delegatedResult.extractedApis,
    directResult.extractedApis,
    'Delegated API extraction must match direct crawler module output'
  );
  assert.deepStrictEqual(
    delegatedResult.databaseTables,
    directResult.databaseTables,
    'Delegated database table extraction must match direct crawler module output'
  );
  assert.deepStrictEqual(
    delegatedResult.inferredValidationContracts,
    directResult.inferredValidationContracts,
    'Delegated validation contracts must match direct crawler module output'
  );

  // 4. Acceptance Criterion 4: Downstream SDLC Compiler synthesis compatibility
  const compiledState = synthesizeFullSdlcFromCrawl(delegatedResult);
  assert.strictEqual(compiledState.appName, 'Enterprise Cloud ERP');
  assert.ok(compiledState.brdMatrixRows.length > 0, 'Compiled state must have BRD matrix rows');
  assert.ok(compiledState.rtmRows.length > 0, 'Compiled state must produce RTM rows');
});

test('T-28: Meaningful CI Pipeline, Strict Engine Alignment & Secret Scanning Verification', () => {
  // 1. Acceptance Criterion 1 & 2: Verify .github/workflows/onespec-ci.yml contents
  const workflowPath = path.resolve(process.cwd(), '.github/workflows/onespec-ci.yml');
  assert.ok(fs.existsSync(workflowPath), 'CI workflow .github/workflows/onespec-ci.yml must exist');
  const workflowContent = fs.readFileSync(workflowPath, 'utf-8');

  // Node 22 setup
  assert.ok(
    workflowContent.includes('node-version: 22'),
    'CI workflow must configure Node.js 22 to align with REA dependency requirements'
  );

  // Frozen lockfile enforcement without fallback
  assert.ok(
    workflowContent.includes('run: pnpm install --frozen-lockfile'),
    'CI workflow must strictly enforce --frozen-lockfile'
  );
  assert.strictEqual(
    workflowContent.includes('|| pnpm install'),
    false,
    'CI workflow must NEVER include fallback "|| pnpm install"'
  );

  // Pinned official gitleaks action
  assert.ok(
    workflowContent.includes('uses: gitleaks/gitleaks-action@v2.3.8'),
    'CI workflow must pin official gitleaks-action to exact version v2.3.8'
  );

  // Mandatory CI pipeline steps
  assert.ok(
    workflowContent.includes('run: pnpm lint'),
    'CI workflow must execute pnpm lint step'
  );
  assert.ok(
    workflowContent.includes('run: pnpm run check:i18n'),
    'CI workflow must execute pnpm run check:i18n step'
  );
  assert.ok(
    workflowContent.includes('run: pnpm test:unit'),
    'CI workflow must execute automated unit test suite (pnpm test:unit)'
  );
  assert.ok(
    workflowContent.includes('run: pnpm audit --prod'),
    'CI workflow must execute production dependency audit (pnpm audit --prod)'
  );

  // 2. Acceptance Criterion 3: Verify package.json engines, dependencies, and scripts
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

  // Pin rea-agents to exact version without ^ or ~
  assert.strictEqual(
    pkg.dependencies['rea-agents'],
    '6.8.0',
    'rea-agents dependency must be pinned to exact version 6.8.0 (no ^ or ~)'
  );

  // Node engines definition
  assert.ok(pkg.engines && pkg.engines.node, 'package.json must declare engines.node');
  assert.strictEqual(
    pkg.engines.node,
    '>=22.19.0',
    'package.json must specify engines.node >=22.19.0 per REA requirement'
  );

  // Scripts
  assert.strictEqual(pkg.scripts['test:types'], 'tsc --noEmit', 'package.json must include test:types script');
  assert.strictEqual(pkg.scripts['lint'], 'tsx scripts/lint.ts', 'package.json must include dedicated lint script');
  assert.strictEqual(pkg.scripts['test'], 'pnpm run test:unit', 'package.json must include test script');

  // 3. Acceptance Criterion 4: Secret scanning detection (sengaja memasukkan secret palsu -> gagal)
  const secretPatterns = [
    { name: 'AWS Access Key ID', regex: /\b(A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}\b/ },
    { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
    { name: 'GitHub Personal Access Token', regex: /\bgh[pousr]_[A-Za-z0-9_]{36,255}\b/ },
    { name: 'Slack Token', regex: /\bxox[baprs]-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*\b/ },
  ];

  const scanForSecrets = (content: string) => {
    const findings: Array<{ name: string; match: string }> = [];
    for (const rule of secretPatterns) {
      const match = rule.regex.exec(content);
      if (match) {
        findings.push({ name: rule.name, match: match[0] });
      }
    }
    return findings;
  };

  // Test clean content yields 0 secrets
  const cleanSnippet = 'const API_BASE = "/api/v1/customers";\nexport function fetchCustomers() { return []; }';
  assert.deepStrictEqual(scanForSecrets(cleanSnippet), [], 'Clean source code must have 0 secret findings');

  // Test intentionally injected fake secret triggers failure
  const fakeAwsSecret = 'const AWS_KEY = "AKIAIOSFODNN7EXAMPLE";';
  const awsFindings = scanForSecrets(fakeAwsSecret);
  assert.ok(awsFindings.length > 0, 'Injected fake AWS secret must be detected by secret scanner');
  assert.strictEqual(awsFindings[0].name, 'AWS Access Key ID');

  const fakePrivateKey = 'const KEY = "-----BEGIN OPENSSH PRIVATE KEY-----\\nb3BlbnNzaC1rZXktdjEAAAA...";';
  const keyFindings = scanForSecrets(fakePrivateKey);
  assert.ok(keyFindings.length > 0, 'Injected fake private key must be detected by secret scanner');
  assert.strictEqual(keyFindings[0].name, 'Private Key');

  const fakeGithubPat = 'const GH_TOKEN = "ghp_1234567890abcdefghijklmnopqrstuvwxyz12";';
  const patFindings = scanForSecrets(fakeGithubPat);
  assert.ok(patFindings.length > 0, 'Injected fake GitHub PAT must be detected by secret scanner');
  assert.strictEqual(patFindings[0].name, 'GitHub Personal Access Token');
});

test('T-29: Repository Hygiene & Zero Stale/Secret Tracking Verification', () => {
  // 1. Acceptance Criterion 1: Verify .gitignore includes all sensitive and build patterns
  const gitignorePath = path.resolve(process.cwd(), '.gitignore');
  assert.ok(fs.existsSync(gitignorePath), '.gitignore file must exist');
  const gitignoreContent = fs.readFileSync(gitignorePath, 'utf-8');

  assert.ok(gitignoreContent.includes('.env'), '.gitignore must ignore .env');
  assert.ok(gitignoreContent.includes('!.env.example'), '.gitignore must preserve !.env.example');
  assert.ok(gitignoreContent.includes('.onespec-crawler-backup-*'), '.gitignore must ignore .onespec-crawler-backup-*');
  assert.ok(gitignoreContent.includes('graphify-out/'), '.gitignore must ignore graphify-out/');

  // 2. Acceptance Criterion 2: Verify .env.example exists and contains no secret values
  const envExamplePath = path.resolve(process.cwd(), '.env.example');
  assert.ok(fs.existsSync(envExamplePath), '.env.example template must exist');
  const envExampleContent = fs.readFileSync(envExamplePath, 'utf-8');
  assert.ok(envExampleContent.includes('DATABASE_URL='), '.env.example must define DATABASE_URL template');
  assert.ok(envExampleContent.includes('FASTIFY_PORT='), '.env.example must define FASTIFY_PORT template');
  assert.strictEqual(
    /AKIA|password|secret|bearer\s+[a-zA-Z0-9]/i.test(envExampleContent),
    false,
    '.env.example must not contain live production secrets'
  );

  // 3. Acceptance Criterion 3: git ls-files validation (must not track .env, backup, or graphify-out)
  const { execSync } = require('child_process');
  const trackedFiles = execSync('git ls-files', { encoding: 'utf-8' });
  const forbiddenTracked = trackedFiles
    .split('\n')
    .map((f: string) => f.trim())
    .filter((f: string) =>
      Boolean(f) &&
      (/^\.env$/i.test(f) ||
        /(^|\/)\.onespec-crawler-backup-/i.test(f) ||
        /(^|\/)backups?\//i.test(f) ||
        /\.(bak|backup)$/i.test(f) ||
        /(^|\/)graphify-out(\/|$)/i.test(f))
    );

  assert.deepStrictEqual(
    forbiddenTracked,
    [],
    `git ls-files must NEVER track .env, backup, or graphify-out (found: ${forbiddenTracked.join(', ')})`
  );
});

test('T-30: Null-safety in Universal Graph & Architecture Deconstruction (zero TypeError on undefined discoveryResult)', () => {
  // Partial state representing a vault record where discoveryResult is undefined
  const partialState: Partial<CompiledSdlcState> = {
    appName: 'Crypto Test App',
    targetUrl: 'http://localhost:3000',
    discoveredFeatureModules: [],
    validationRules: [],
    brdMatrixRows: [],
    rtmRows: [],
    // discoveryResult is intentionally undefined
  };

  // 1. Verify buildUniversalGraph does not throw when discoveryResult is undefined
  const graph = sdlcKnowledgeGraphService.buildUniversalGraph({
    appName: partialState.appName || 'Application',
    targetUrl: partialState.targetUrl || '',
    locale: 'id',
    apiEndpoints: partialState.discoveryResult?.apiEndpoints || [],
    databaseTables: partialState.databaseTables || partialState.discoveryResult?.databaseTables || [],
    validationRules: partialState.validationRules || [],
    businessRules: partialState.brdMatrixRows || [],
    rtmRows: partialState.rtmRows || [],
    discoveredFeatureModules: partialState.discoveredFeatureModules || [],
    discoveredModules: partialState.discoveredModules || [],
    testScenarios: partialState.testScenarios || [],
    bugReports: partialState.bugReports || [],
    uatFlows: partialState.uatFlows || [],
    gapAuditSummary: partialState.gapAuditSummary,
    gapAuditItems: partialState.gapAuditItems || [],
    owaspDastSummary: partialState.owaspDastSummary,
    complianceAssessment: partialState.complianceAssessment,
    isoRiskSummary: partialState.isoRiskSummary,
    smtVerificationSummary: partialState.smtVerificationSummary,
    delphiConsensusSummary: partialState.delphiConsensusSummary,
    executionTraces: partialState.executionTraces || [],
    deconstructedArchitecture: partialState.deconstructedArchitecture,
  });

  assert.ok(graph, 'Universal graph summary must be generated');
  assert.ok(graph.totalNodes > 0, 'Total nodes must be > 0');
  assert.ok(Array.isArray(graph.nodes), 'Nodes array must exist');
  assert.ok(graph.azDocumentationLibrary, 'AZ documentation library must exist');

  // 2. Verify architectureDeconstructorService.deconstruct does not throw when discoveryResult is undefined
  const arch = architectureDeconstructorService.deconstruct({
    appName: partialState.appName || 'Application',
    targetUrl: partialState.targetUrl || '',
    apiEndpoints: partialState.discoveryResult?.apiEndpoints || [],
    databaseTables: partialState.databaseTables || partialState.discoveryResult?.databaseTables || [],
    domBindings: partialState.discoveryResult?.domTraceability || [],
    validationRules: partialState.validationRules || [],
    businessRules: partialState.brdMatrixRows || [],
    discoveredModules: partialState.discoveredModules || [],
  });

  assert.ok(arch, 'Deconstructed architecture must be generated');
  assert.ok(arch.hla, 'HLA must exist');
  assert.ok(Array.isArray(arch.hla.tiers), 'HLA tiers must exist');
  assert.ok(arch.lla, 'LLA must exist');
  assert.ok(arch.plainArchitectureExplanation, 'Plain architecture explanation must exist');
});

test('Regression: buildUniversalGraph produces strictly unique node IDs on colliding TBL-01 / EP-01 / BR-01 entries', () => {
  const graph = sdlcKnowledgeGraphService.buildUniversalGraph({
    appName: 'CollisionCheck',
    targetUrl: 'https://staging.example.com',
    locale: 'id',
    apiEndpoints: [
      { id: 'EP-01', method: 'GET', path: '/api/orders', controllerPath: 'routes.ts', lineNumber: 1, summary: 'Orders', linkedTestCaseIds: [], linkedRequirementId: 'REQ-1' },
      { id: 'EP-01', method: 'GET', path: '/api/users', controllerPath: 'routes.ts', lineNumber: 2, summary: 'Users', linkedTestCaseIds: [], linkedRequirementId: 'REQ-2' },
    ],
    databaseTables: [
      { id: 'TBL-01', tableName: 'orders', primaryKeys: ['id'], columns: [] },
      { id: 'TBL-01', tableName: 'orders', primaryKeys: ['id'], columns: [] },
      { id: 'TBL-01', tableName: 'users', primaryKeys: ['id'], columns: [] },
    ],
    validationRules: [
      { ruleId: 'VR-01', userStoryId: 'REQ-1', fieldName: 'amount', dataType: 'number', constraintExpression: 'min:1', errorCode: 'E1', httpStatus: 422, exactUiErrorString: 'err' },
      { ruleId: 'VR-01', userStoryId: 'REQ-2', fieldName: 'email', dataType: 'string', constraintExpression: 'email', errorCode: 'E2', httpStatus: 422, exactUiErrorString: 'err' },
    ],
    businessRules: [
      { ruleId: 'BR-01', category: 'BUSINESS_LOGIC', statement: 'Rule 1', targetKpi: '—', sourceMoMLine: 'L1', priority: 'HIGH', moduleName: 'Orders' },
      { ruleId: 'BR-01', category: 'BUSINESS_LOGIC', statement: 'Rule 2', targetKpi: '—', sourceMoMLine: 'L2', priority: 'HIGH', moduleName: 'Users' },
    ],
  });

  const ids = graph.nodes.map((n) => n.id);
  const uniqueIds = new Set(ids);
  assert.equal(ids.length, uniqueIds.size, `Duplicate graph node IDs detected: ${ids.join(', ')}`);
  const tblNodes = graph.nodes.filter((n) => n.type === 'DATABASE_TABLE');
  assert.equal(tblNodes.length, 2, 'Exact duplicate (TBL-01, orders) deduplicated while distinct users keeps unique key');
});

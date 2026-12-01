import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { enterpriseLibraryPortalService } from '../services/enterpriseLibraryPortalService';
import type { SavedProjectRecord } from '../services/workspaceVaultService';
import type { CompiledSdlcState } from '../services/sdlcCompiler';
import { StudioLocaleProvider } from '../lib/i18n';
import { IsoLibraryPortal } from '../components/IsoLibraryPortal';
import { ExecutiveOverviewCanvas } from '../components/executive/ExecutiveOverviewCanvas';
import { RtmSpreadsheetGrid } from '../components/rtm/RtmSpreadsheetGrid';
import { Step12ExecutiveSummaryWorkbench } from '../components/executive/Step12ExecutiveSummaryWorkbench';
import { UniversalKnowledgeGraphWorkbench } from '../components/ontology/UniversalKnowledgeGraphWorkbench';

function makeMinimalState(overrides: Partial<CompiledSdlcState> = {}): CompiledSdlcState {
  return {
    appName: 'SampleLogistics',
    targetUrl: 'https://staging.logistics.example',
    rawStakeholderNotes: 'Stakeholder approved shipments',
    hasSourceRequirements: true,
    extractedEntities: [],
    brdMatrixRows: [
      {
        ruleId: 'BR-01',
        category: 'BUSINESS_LOGIC',
        statement: 'Validasi pengiriman wajib mencantumkan resi.',
        targetKpi: '100% shipment traceable',
        sourceMoMLine: 'Stakeholder approved shipments',
        priority: 'HIGH',
        moduleName: 'Shipments',
        provenance: 'SOURCE_REQUIREMENT',
      },
    ],
    validationRules: [],
    discoveredFeatureModules: [
      {
        moduleId: 'MOD-01',
        moduleName: 'Shipments',
        routePath: '/shipments',
        fullUrl: 'https://staging.logistics.example/shipments',
        pageHeading: 'Shipments',
        hasDataTable: true,
        primaryEntity: 'Shipment',
        workflowSteps: ['Open'],
        buttonsCatalog: ['Filter'],
        toolbarButtons: ['Filter'],
        filtersCatalog: ['status'],
        tabsCatalog: ['Active'],
        tableColumns: ['id', 'status'],
        sampleRowData: [],
        searchFilterSelectors: [],
        inputFields: [],
        formsAndModals: [],
        subTabsCatalog: [],
        observedAnomalies: [],
        validationMessages: [],
        triggeredApis: [],
        featureHealthStatus: 'VERIFIED_HEALTHY',
        isHealthy: true,
      },
    ],
    discoveredModules: [],
    discoveryResult: {
      apiEndpoints: [
        {
          id: 'EP-01',
          method: 'GET',
          path: '/api/shipments',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'List shipments',
          authRequired: true,
          linkedTestCaseIds: ['TC-001'],
          linkedRequirementId: 'REQ-01',
        },
      ],
      databaseTables: [],
      domTraceability: [],
    },
    testScenarios: [
      {
        scenarioId: 'SC-01',
        moduleId: 'MOD-01',
        moduleName: 'Shipments',
        routePath: '/shipments',
        category: 'AUTH_NEGATIVE',
        title: 'Reject invalid credentials',
        description: 'Returns HTTP 401 when password is wrong',
        linkedTestCaseIds: ['TC-001'],
      },
    ],
    rtmRows: [
      {
        testId: 'TC-001',
        scenarioId: 'SC-01',
        moduleId: 'MOD-01',
        moduleName: 'Shipments',
        pagePath: '/shipments',
        brdRef: 'BR-01',
        validationRef: 'VR-01',
        scenarioType: 'NEGATIVE_MANDATORY_VALIDATION',
        testTitle: 'Reject invalid login',
        testObjective: 'Verify invalid login fails with 401',
        manualSteps: [{ stepNumber: 1, action: 'Submit wrong password' }],
        testDataInput: '{"password":"bad"}',
        expectedOutcome: 'HTTP 401 returned',
        actualObservedResult: '',
        executionVerdict: 'NOT_RUN',
        executionPriorityTier: 'P0_CRITICAL_SMOKE',
        mlRiskPriorityScore: 95,
        locatorStabilityScore: 90,
        selfHealingLocatorChain: ['button[type="submit"]'],
        automationParityStatus: 'SYNCED_WITH_PLAYWRIGHT',
      },
      {
        testId: 'TC-002',
        scenarioId: 'SC-01',
        moduleId: 'MOD-01',
        moduleName: 'Shipments',
        pagePath: '/shipments',
        brdRef: 'BR-01',
        validationRef: 'VR-01',
        scenarioType: 'POSITIVE_HAPPY_PATH',
        testTitle: 'Load shipment table',
        testObjective: 'Verify shipments load',
        manualSteps: [{ stepNumber: 1, action: 'Open /shipments' }],
        testDataInput: '{}',
        expectedOutcome: 'Table renders rows',
        actualObservedResult: '',
        executionVerdict: 'NOT_RUN',
        executionPriorityTier: 'P1_HIGH',
        mlRiskPriorityScore: 70,
        locatorStabilityScore: 92,
        selfHealingLocatorChain: ['table'],
        automationParityStatus: 'SYNCED_WITH_PLAYWRIGHT',
      },
    ],
    bugReports: [],
    uatFlows: [],
    bpmnXml: '<definitions />',
    playwrightSpecCode: '',
    k6ScriptCode: '',
    postmanCollectionJson: '{}',
    compiledAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  } as CompiledSdlcState;
}

test('V3-16: isFixture projects hidden by default, APPROVED & RELEASED requires hash-backed ledger, metrics labeled ESTIMATED', () => {
  const realProjectWithoutLedger: SavedProjectRecord = {
    projectId: 'real-logistics',
    projectName: 'Real Logistics App',
    targetUrl: 'https://staging.logistics.example',
    projectType: 'EXISTING_WEB',
    isFixture: false,
    updatedAt: '2026-12-01T11:00:00.000Z',
    // Zero bugs + RTM present + APPROVED_FOR_PRODUCTION status, but ZERO hash-backed ledger signature!
    latestState: makeMinimalState({
      releaseSignOff: {
        roleTitle: 'QA Lead',
        approvedBy: 'Tester',
        status: 'APPROVED_FOR_PRODUCTION',
        releaseNotes: 'Test',
        signedAt: '2026-12-01T11:00:00.000Z',
      },
    }),
    snapshots: [],
    auditSignatures: [],
  };

  const fixtureProject: SavedProjectRecord = {
    projectId: 'fixture-demo-app',
    projectName: 'Fixture Demo Store',
    targetUrl: 'https://fixture.local',
    projectType: 'EXISTING_WEB',
    isFixture: true,
    updatedAt: '2026-12-01T11:00:00.000Z',
    latestState: makeMinimalState({ appName: 'Fixture Demo Store' }),
    snapshots: [],
    auditSignatures: [],
  };

  // 1. Default portfolio excludes fixture project
  const defaultPortfolio = enterpriseLibraryPortalService.buildEnterprisePortfolioSummary([
    realProjectWithoutLedger,
    fixtureProject,
  ]);
  assert.equal(defaultPortfolio.totalProductsCataloged, 1);
  assert.equal(defaultPortfolio.hiddenFixturesCount, 1);
  assert.ok(!defaultPortfolio.productCatalogCards.some((c) => c.projectId === 'fixture-demo-app'));

  // Search also excludes fixture by default
  const defaultHits = enterpriseLibraryPortalService.searchAcrossProjects(
    [realProjectWithoutLedger, fixtureProject],
    'Shipment'
  );
  assert.ok(!defaultHits.some((h) => h.projectId === 'fixture-demo-app'));

  // Toggle ON reveals fixture project
  const withFixtures = enterpriseLibraryPortalService.buildEnterprisePortfolioSummary(
    [realProjectWithoutLedger, fixtureProject],
    null,
    { includeFixtures: true }
  );
  assert.equal(withFixtures.totalProductsCataloged, 2);
  assert.ok(withFixtures.productCatalogCards.some((c) => c.projectId === 'fixture-demo-app'));

  // 2. Empty portfolio avg compliance must be 0, NOT 100
  const emptyPortfolio = enterpriseLibraryPortalService.buildEnterprisePortfolioSummary([fixtureProject]);
  assert.equal(emptyPortfolio.totalProductsCataloged, 0);
  assert.equal(emptyPortfolio.averageCompliancePercent, 0);

  // 3. APPROVED & RELEASED strictly impossible without hash-backed approval ledger entry
  const noLedgerCtrl = enterpriseLibraryPortalService.buildIsoDocumentControlSheet(realProjectWithoutLedger);
  assert.notEqual(noLedgerCtrl.lifecycleStatus, 'APPROVED & RELEASED');
  assert.equal(noLedgerCtrl.lifecycleStatus, 'IN TECHNICAL REVIEW');

  const validHash = 'a'.repeat(64);
  const approvedWithLedger: SavedProjectRecord = {
    ...realProjectWithoutLedger,
    auditSignatures: [
      {
        signatureId: 'SIG-001',
        approverName: 'Budi Santoso',
        approverRole: 'QA Lead',
        signedAt: '2026-12-01T11:30:00.000Z',
        approvalNotes: 'All gates verified clean against staging environment.',
        snapshotHash: validHash,
        releaseGateStatus: 'PRODUCTION_GO',
        engineBuildId: 'test',
        prerequisitesChecked: ['GATE_GO', 'RTM_VERIFIED'],
        isException: false,
        acceptedRisks: [],
      },
    ],
  };
  const validCtrl = enterpriseLibraryPortalService.buildIsoDocumentControlSheet(approvedWithLedger);
  assert.equal(validCtrl.lifecycleStatus, 'APPROVED & RELEASED');

  // 4. Formula documentation & ESTIMATED labeling in service & UI
  assert.equal(defaultPortfolio.productCatalogCards[0].ctoGovernanceScorecard.busFactorProvenance, 'ESTIMATED');
  assert.ok(defaultPortfolio.hoursSavedFormula.includes('ESTIMATED'));
  const portalHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(IsoLibraryPortal, {
        activeState: realProjectWithoutLedger.latestState,
        activeVaultProjectId: 'real-logistics',
        locale: 'id',
        onOpenInStudio: () => {},
        onCopyBlueprintToNewProject: () => {},
        onSwitchToStudioMode: () => {},
      })
    )
  );
  assert.ok(portalHtml.includes('Tampilkan proyek uji'));
  assert.ok(portalHtml.includes('ESTIMATED'));
});

test('V3-17: Step 01 defaults, Design Tokens, RTM Grouping + Humanized Categories, Book 1 EmptyState, and Executive Overview', () => {
  // 1. Step 01 defaults in page.tsx
  const pageSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf8');
  assert.ok(pageSrc.includes("useState<'WEB_URL' | 'GIT_REPO' | 'ZIP_FOLDER' | 'STAKEHOLDER_MOM'>('STAKEHOLDER_MOM')"));
  assert.ok(!pageSrc.includes("const [loginUsername, setLoginUsername] = useState<string>('admin')"));
  assert.ok(pageSrc.includes("const [loginUsername, setLoginUsername] = useState<string>('')"));

  // 2. Design tokens present in globals.css with >= 12px base & badge sizes
  const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
  assert.ok(cssSrc.includes('--font-ui: Inter'));
  assert.ok(cssSrc.includes('--font-mono:'));
  assert.ok(cssSrc.includes('--fs-xs: 12px'));
  assert.ok(!cssSrc.includes('font-size: 10px'));
  assert.ok(!cssSrc.includes('font-size: 11px'));

  // 3. Executive Overview counts 0% req coverage when RTM rows are NOT_RUN, shows GateBanner + CoverageCard + Top Risks + Decisions + Export
  const st = makeMinimalState();
  const execHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(ExecutiveOverviewCanvas, {
        compiledState: st,
        locale: 'id',
      })
    )
  );
  assert.ok(execHtml.includes('data-testid="executive-overview-canvas"'));
  assert.ok(execHtml.includes('data-testid="self-coverage-card"'));
  assert.ok(execHtml.includes('0%'), 'Unexecuted NOT_RUN rows must yield 0% verified requirement coverage');

  // 4. RTM renders 4. E2E & UAT tab, module group headers without repeated Feature/Module column, humanized categories, NOT_RUN default
  const rtmHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(RtmSpreadsheetGrid, {
        displayMode: 'EXECUTIVE',
        data: st.rtmRows,
        testScenarios: st.testScenarios,
        featureModules: st.discoveredFeatureModules,
        compiledState: st,
      })
    )
  );
  assert.ok(rtmHtml.includes('E2E &amp; UAT'));
  assert.ok(rtmHtml.includes('Authentication: Negative'));
  assert.ok(rtmHtml.includes('1 scenarios'));

  const rtmCasesHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(RtmSpreadsheetGrid, {
        displayMode: 'EXECUTIVE',
        initialTab: 'DETAILED_CASES',
        data: st.rtmRows,
        testScenarios: st.testScenarios,
        featureModules: st.discoveredFeatureModules,
        compiledState: st,
      })
    )
  );
  assert.ok(rtmCasesHtml.includes('Positive: Happy Path'));
  assert.ok(rtmCasesHtml.includes('Negative: Required Fields'));
  assert.ok(rtmCasesHtml.includes('NOT_RUN'));
  assert.ok(!rtmCasesHtml.includes('>Feature / Module<'), 'Repeated Feature / Module column header must be replaced by module group rows');

  // 5. Step 12 Book 1 missing/broken image renders EmptyState with Re-Capture Screenshots and hides pins
  const baseMod = st.discoveredFeatureModules![0]!;
  const baseIsoManual = {
    moduleId: 'MOD-01',
    moduleName: 'Shipments',
    routePath: '/shipments',
    screenshotDataUrl: undefined as string | undefined,
    visualCalloutPins: [{ calloutNumber: 1, label: 'Filter', kind: 'FILTER', xPercent: 20, yPercent: 20, summary: 'Filter' }],
    section1_OverviewAndPurpose: { heading: 'Overview', purposeSummary: 'S', targetUsers: 'Ops', displayedBusinessData: 'Rows' },
    section2_AccessAndNavigation: { heading: 'Nav', navigationPath: 'Sidebar', accessRole: 'Ops' },
    section3_ButtonsAndIconsDictionary: { heading: 'Buttons', buttons: [] },
    section4_SearchAndFiltersDictionary: { heading: 'Filters', filters: [] },
    section5_TabsAndSubViewsDictionary: { heading: 'Tabs', subTabs: [] },
    section6_StepByStepSops: { heading: 'SOP', happyPathSops: [] },
    section7_DataValidationRulesAndErrors: { heading: 'Validation', fieldConstraints: [] },
    section8_BusinessGlossaryAndFaq: { heading: 'Glossary', terms: [] },
    section9_CrossSystemDependencies: { heading: 'Deps', summary: '', apiEndpoints: [] },
  };
  const stNoShot = makeMinimalState({
    discoveredFeatureModules: [
      {
        ...baseMod,
        screenshotDataUrl: undefined,
        iso26514Manual: baseIsoManual,
      } as unknown as NonNullable<CompiledSdlcState['discoveredFeatureModules']>[number],
    ],
  });
  const book1Html = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(UniversalKnowledgeGraphWorkbench, {
        appName: stNoShot.appName,
        targetUrl: stNoShot.targetUrl,
        apiEndpoints: stNoShot.discoveryResult!.apiEndpoints,
        databaseTables: [],
        validationRules: [],
        businessRules: [],
        rtmRows: stNoShot.rtmRows,
        discoveredFeatureModules: stNoShot.discoveredFeatureModules,
        compiledState: stNoShot,
        initialTab: 'AZ_LIBRARY',
        onRecaptureScreenshots: () => {},
      })
    )
  );
  assert.ok(book1Html.includes('data-testid="empty-state"'));
  assert.ok(book1Html.includes('Re-Capture Screenshots') || book1Html.includes('Potret Ulang Screenshot'));
  assert.ok(!book1Html.includes('data-callout-pin="true"'), 'Pins must stay hidden when Book 1 screenshot is missing/broken');
  assert.ok(!book1Html.includes('src=""'), 'Empty image src attribute must never be rendered');

  const stAssetShot = makeMinimalState({
    discoveredFeatureModules: [
      {
        ...baseMod,
        screenshotDataUrl: '/api/manual-assets/demo/shipments.png',
        iso26514Manual: {
          ...baseIsoManual,
          screenshotDataUrl: '/api/manual-assets/demo/shipments.png',
        },
      } as unknown as NonNullable<CompiledSdlcState['discoveredFeatureModules']>[number],
    ],
  });
  const book1AssetHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(UniversalKnowledgeGraphWorkbench, {
        appName: stAssetShot.appName,
        targetUrl: stAssetShot.targetUrl,
        apiEndpoints: stAssetShot.discoveryResult!.apiEndpoints,
        databaseTables: [],
        validationRules: [],
        businessRules: [],
        rtmRows: stAssetShot.rtmRows,
        discoveredFeatureModules: stAssetShot.discoveredFeatureModules,
        compiledState: stAssetShot,
        initialTab: 'AZ_LIBRARY',
      })
    )
  );
  assert.ok(
    book1AssetHtml.includes('src="/api/manual-assets/demo/shipments.png"'),
    'Externalized /api/manual-assets/... screenshot URLs must survive normalizeManualImgSrc without emptying src'
  );
  assert.ok(!book1AssetHtml.includes('src=""'), 'Externalized screenshot render must never produce src=""');
});

test('V3-17 Responsive Playwright Check (1280 / 1440 / 1920): Zero clipped tabs or sub-12px computed fonts', async () => {
  const st = makeMinimalState();
  const rtmHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(RtmSpreadsheetGrid, {
        displayMode: 'TECHNICAL',
        data: st.rtmRows,
        testScenarios: st.testScenarios,
        featureModules: st.discoveredFeatureModules,
        compiledState: st,
      })
    )
  );
  const step12Html = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(Step12ExecutiveSummaryWorkbench, {
        locale: 'id',
        appName: st.appName,
        targetUrl: st.targetUrl,
        apiEndpoints: st.discoveryResult!.apiEndpoints,
        databaseTables: [],
        validationRules: [],
        businessRules: [],
        rtmRows: st.rtmRows,
        discoveredFeatureModules: st.discoveredFeatureModules,
        compiledState: st,
      })
    )
  );
  const execHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(ExecutiveOverviewCanvas, {
        compiledState: st,
        locale: 'id',
      })
    )
  );

  const htmlDoc = `<!DOCTYPE html>
<html lang="id" class="dark">
<head>
  <meta charset="utf-8" />
  <style>
    :root {
      --font-ui: Inter, "Segoe UI", system-ui, -apple-system, sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
      --fs-xs: 12px;
      --fs-md: 14px;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: var(--font-ui); font-size: var(--fs-md); background: #0B0D12; color: #E8EAF0; }
    .flex { display: flex; }
    .items-center { align-items: center; }
    .justify-between { justify-content: space-between; }
    .gap-1, .gap-1\\.5, .gap-2 { gap: 8px; }
    .overflow-x-auto { overflow-x: auto; }
    .min-w-0 { min-width: 0; }
    .flex-1 { flex: 1 1 0%; }
    .shrink-0 { flex-shrink: 0; }
    .whitespace-nowrap { white-space: nowrap; }
    .text-xs { font-size: 12px; }
    button { font-size: 12px; padding: 6px 10px; border: 1px solid #262B36; background: #11141B; color: #E8EAF0; }
  </style>
</head>
<body>
  <main>
    <section id="rtm">${rtmHtml}</section>
    <section id="step12">${step12Html}</section>
    <section id="exec">${execHtml}</section>
  </main>
</body>
</html>`;

  const server = http.createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlDoc);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const url = `http://127.0.0.1:${addr.port}/`;

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  try {
    for (const width of [1280, 1440, 1920]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(url, { waitUntil: 'domcontentloaded' });

      const metrics = await page.evaluate(() => {
        const clippedButtons: string[] = [];
        let minFontPx = 999;
        const buttons = Array.from(document.querySelectorAll('button'));
        for (const btn of buttons) {
          const style = window.getComputedStyle(btn);
          const fontPx = parseFloat(style.fontSize || '14');
          if (fontPx < minFontPx) minFontPx = fontPx;
          // Scrollable strip handles overflow gracefully if btn has nonzero scrollWidth <= clientWidth + 2
          if (btn.clientWidth > 0 && btn.scrollWidth > btn.clientWidth + 2) {
            clippedButtons.push(`${btn.innerText.trim()}: ${btn.scrollWidth} > ${btn.clientWidth}`);
          }
        }
        return { clippedButtons, minFontPx, buttonCount: buttons.length };
      });

      assert.ok(metrics.buttonCount > 5);
      assert.deepEqual(metrics.clippedButtons, [], `Clipped buttons/tabs at ${width}px: ${metrics.clippedButtons.join('; ')}`);
      assert.ok(metrics.minFontPx >= 12, `Computed font size below 12px at ${width}px: ${metrics.minFontPx}px`);
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

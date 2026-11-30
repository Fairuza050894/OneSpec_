import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { buildFactualCrawlResult } from '../services/crawler/openapiBuilder';
import { synthesizeFullSdlcFromCrawl } from '../services/sdlcCompiler';
import {
  classifyApiOwnership,
  formatExecutedEnginesSummary,
  redactSensitiveSample,
} from '../lib/apiDiscoveryMetadata';
import { ApiContractExplorer } from '../components/discovery/ApiContractExplorer';
import { Step05TechnicalDiscoveryWorkbench } from '../components/discovery/Step05TechnicalDiscoveryWorkbench';
import { ComplianceBinderWorkbench } from '../components/compliance/ComplianceBinderWorkbench';
import { complianceBinderService } from '../services/complianceBinderService';
import {
  generateIsoConformanceStatementMarkdown,
  validateClaimWording,
} from '../lib/isoClaims';
import { automationBundleExportService } from '../services/automationBundleExportService';
import { POST as exportAllBundlePost } from '../app/api/sdlc/export-all-bundle/route';
import { getTranslation } from '../lib/i18n';

test('V3-09: Black-box discovery hides morluto/rea, avoids URL in Controller Source, removes OK snippet, and redacts secrets', () => {
  const crawl = buildFactualCrawlResult({
    targetUrl: 'https://target.example.com',
    finalUrl: 'https://target.example.com/orders',
    pageTitle: 'Orders Portal',
    startTime: Date.now() - 50,
    scrapedInputs: [],
    scrapedButtons: [],
    scrapedTabs: [],
    capturedNetwork: [
      {
        method: 'GET',
        url: 'https://target.example.com/api/v1/orders',
        path: '/api/v1/orders',
        status: 200,
        latencyMs: 32,
        responseJson: {
          orderId: 'ORD-100',
          access_token: 'secret-jwt-value',
          authorization: 'Bearer headerToken12345',
        },
      },
      {
        method: 'GET',
        url: 'https://analytics.external.example/collect',
        path: '/collect',
        status: 200,
        responseSnippet: 'OK',
      },
    ],
    discoveredJsChunks: [],
    discoveredJsApis: [],
    discoveredPages: ['/orders'],
    discoveredForms: [],
  });

  // Engine telemetry excludes morluto/rea when REA was not executed
  const enginesText = formatExecutedEnginesSummary(crawl.executedEngines, 'MODE_C_STAGING');
  assert.ok(!enginesText.toLowerCase().includes('morluto/rea'), `Engine summary must not show morluto/rea without AST run: ${enginesText}`);

  // Black-box endpoint controllerPath must not be a URL
  for (const ep of crawl.extractedApis) {
    assert.ok(!/^https?:\/\//i.test(ep.controllerPath), `controllerPath must not be a URL in black-box: ${ep.controllerPath}`);
    assert.equal(ep.controllerPath, 'Tidak tersedia (black-box)');
    assert.equal(ep.handlerName, undefined);
  }

  // Response snippet "HTTP 200 response snippet: OK" must be gone
  const rawCrawlJson = JSON.stringify(crawl);
  assert.ok(!rawCrawlJson.includes('HTTP 200 response snippet: OK'), 'Must remove hardcoded "HTTP 200 response snippet: OK"');
  assert.ok(!rawCrawlJson.includes('secret-jwt-value'), 'Response token sample must be redacted');
  assert.ok(rawCrawlJson.includes('[REDACTED]'), 'Redacted placeholder expected in stored sample');

  // Target vs 3rd-party split
  const ownership = classifyApiOwnership(crawl.extractedApis, 'https://target.example.com');
  assert.equal(ownership.firstPartyCount, 1);
  assert.equal(ownership.thirdPartyCount, 1);

  // Compile and render Step 05 UI components without REA
  const compiled = synthesizeFullSdlcFromCrawl(crawl, '');
  const copy = getTranslation('id');

  const explorerHtml = renderToStaticMarkup(
    React.createElement(ApiContractExplorer, {
      endpoints: compiled.discoveryResult.apiEndpoints,
      openApiSpec: compiled.discoveryResult.openApiSpec,
      targetUrl: 'https://target.example.com',
      locale: 'id',
      mode: compiled.discoveryResult.mode,
      executedEngines: compiled.discoveryResult.executedEngines,
    })
  );

  assert.ok(!explorerHtml.toLowerCase().includes('morluto/rea'), 'Black-box ApiContractExplorer must not render "morluto/rea"');
  assert.ok(explorerHtml.includes('Tidak tersedia (black-box)'), 'Must render Tidak tersedia (black-box) for Controller Source');
  assert.ok(!explorerHtml.includes('anonymousHandler'), 'Must render "—" instead of synthetic anonymousHandler');
  assert.ok(explorerHtml.includes('Milik target: 1'), 'Must render target-owned API count');
  assert.ok(explorerHtml.includes('Pihak ketiga: 1'), 'Must render third-party API count');
  assert.ok(!explorerHtml.includes('https://target.example.com/api/v1/orders:'), 'Controller Source must never display endpoint URL');

  const step05Html = renderToStaticMarkup(
    React.createElement(Step05TechnicalDiscoveryWorkbench, {
      copy,
      locale: 'id',
      handleRecaptureScreenshots: () => {},
      isRecapturingScreenshots: false,
      step5SubTab: 'API_EXPLORER',
      setStep5SubTab: () => {},
      discoveryResult: compiled.discoveryResult,
      interactiveSession: {
        isRunning: false,
        status: 'COMPLETED',
        pagesCount: 1,
        apisCount: 2,
        inputsCount: 0,
        tablesCount: 0,
        latestResult: null,
        logs: [],
      },
      handleTriggerRobotExploration: () => {},
      handleFinishInteractiveSession: () => {},
      handleStartHumanSession: () => {},
      appendTerminalLog: () => {},
      fetchWithTimeout: async () => new Response('{}'),
      applyCompiledSdlcState: () => {},
      setDiscoveryResult: () => {},
      setBlindTargetUrl: () => {},
      setIsBlindCrawling: () => {},
      isBlindCrawling: false,
      setBlindCrawlResult: () => {},
      blindCrawlResult: null,
      rawMoMNotes: '',
      currentTargetUrl: 'https://target.example.com',
      effectiveTargetAppName: 'Orders Portal',
      selectedDiscoveredEndpoint: null,
      setSelectedDiscoveredEndpoint: () => {},
      selectedErdTable: null,
      setSelectedErdTable: () => {},
      selectedDomBinding: null,
      setSelectedDomBinding: () => {},
      openInspectorForEntity: () => {},
      compiledSdlcState: compiled,
    })
  );
  assert.ok(!step05Html.toLowerCase().includes('morluto/rea'), 'Black-box Step05 must not render "morluto/rea"');
});

test('V3-09: Static AST run displays executed REA engine & source file location', () => {
  const html = renderToStaticMarkup(
    React.createElement(ApiContractExplorer, {
      endpoints: [
        {
          id: 'EP-01',
          method: 'POST',
          path: '/api/orders',
          controllerPath: 'src/controllers/OrderController.ts',
          lineNumber: 42,
          handlerName: 'createOrder',
          summary: 'Create order',
          linkedTestCaseIds: ['TC-001'],
          linkedRequirementId: 'REQ-US-01',
        },
      ],
      openApiSpec: { openapi: '3.1.0', servers: [{ url: 'https://repo.example.test' }], paths: {} },
      targetUrl: 'https://repo.example.test',
      locale: 'id',
      mode: 'MODE_A_GIT',
      executedEngines: [{ name: 'morluto/rea', version: '6.8.0', executed: true }],
    })
  );

  assert.ok(html.includes('morluto/rea (6.8.0)'), 'Executed AST engine should render in Engine footer');
  assert.ok(html.includes('src/controllers/OrderController.ts:42'), 'Static AST controllerPath:lineNumber should render');
  assert.ok(html.includes('createOrder'), 'Handler symbol should render when AST ran');
  const redacted = redactSensitiveSample({ password: 'abc', nested: { token: 'xyz', ok: 1 } }) as {
    password: string;
    nested: { token: string; ok: number };
  };
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.nested.token, '[REDACTED]');
  assert.equal(redacted.nested.ok, 1);
});

test('V3-09: Step 08 GRC displays honest self-signed local seal label and tooltip', () => {
  const html = renderToStaticMarkup(
    React.createElement(ComplianceBinderWorkbench, {
      locale: 'id',
      appName: 'Portal Uji',
      targetUrl: 'https://target.example.com',
      apiEndpoints: [],
      databaseTables: [],
      validationRules: [],
      businessRules: [],
      rtmRows: [],
      executionTraces: [],
    })
  );

  assert.ok(html.includes('Segel integritas (self-signed, kunci lokal)'));
  assert.ok(html.includes('Bukti tanda tangan lokal, bukan non-repudiation pihak ketiga'));
  assert.ok(!html.includes('Cryptographic Integrity Seal'));
  assert.ok(!html.includes('Non-Repudiation Proof'));

  const assessment = complianceBinderService.assessCompliance({
    appName: 'Portal Uji',
    targetUrl: 'https://target.example.com',
    apiEndpoints: [],
    databaseTables: [],
    validationRules: [],
    businessRules: [],
    rtmRows: [],
  });
  assert.ok(!assessment.generatedAuditBinderMarkdown.includes('Non-Repudiation'));
  assert.ok(assessment.generatedAuditBinderMarkdown.includes('Self-Signed, Kunci Lokal'));
});

test('V3-15: validateClaimWording forbids unqualified comply/certified/memenuhi and ISO_CONFORMANCE_STATEMENT passes validation & lists human actions', async () => {
  assert.equal(validateClaimWording('Aplikasi ini memenuhi ISO 27001.').isValid, false);
  assert.equal(validateClaimWording('System complies and will comply with ISO 9001.').isValid, false);
  assert.equal(validateClaimWording('This tool is certified under ISO 29119.').isValid, false);
  assert.equal(validateClaimWording('Dokumen ini selaras dengan struktur ISO/IEC/IEEE 29148:2018.').isValid, true);

  const statementMd = generateIsoConformanceStatementMarkdown({
    appName: 'Portal Uji',
    targetUrl: 'https://target.example.com',
    hasStakeholderNotes: false,
    executedTestsCount: 0,
    functionalTestsCount: 0,
    dastTestedCount: 0,
    hasLiveDb: false,
  });

  const validation = validateClaimWording(statementMd);
  assert.equal(
    validation.isValid,
    true,
    `ISO_CONFORMANCE_STATEMENT must contain zero forbidden claims, violations: ${validation.violations.join('; ')}`
  );
  assert.ok(!/\b(?:comply|certified|memenuhi)\b/i.test(statementMd), 'Must never contain forbidden compliance verbs');
  assert.ok(statementMd.includes('selaras dengan') || statementMd.includes('mengacu pada'));
  assert.ok(statementMd.includes('Tindakan manusia yang diperlukan'));

  // Verify every table data row includes human action column content
  const tableRows = statementMd
    .split('\n')
    .filter((l) => l.startsWith('| ISO'));
  assert.ok(tableRows.length >= 5, 'Expected ISO conformance table rows');
  for (const row of tableRows) {
    const cols = row.split('|').map((c) => c.trim()).filter(Boolean);
    assert.equal(cols.length, 5, `Each conformance row must have 5 columns including Tindakan manusia yang diperlukan: ${row}`);
    assert.ok(cols[4].length > 15, `Human actions cell must be substantive: ${row}`);
  }

  // Verify inclusion inside CompiledSdlcState automation bundle & ZIP manifest API
  const compiled = synthesizeFullSdlcFromCrawl(
    buildFactualCrawlResult({
      targetUrl: 'https://target.example.com',
      finalUrl: 'https://target.example.com',
      pageTitle: 'Portal Uji',
      startTime: Date.now() - 10,
      scrapedInputs: [],
      scrapedButtons: [],
      scrapedTabs: [],
      capturedNetwork: [],
      discoveredJsChunks: [],
      discoveredJsApis: [],
      discoveredPages: ['/'],
      discoveredForms: [],
    }),
    ''
  );
  const serviceStatement = automationBundleExportService.generateIsoConformanceStatementMd(compiled, 'id');
  assert.ok(serviceStatement.includes('Tindakan manusia yang diperlukan'));

  const req = new NextRequest('http://localhost:3000/api/sdlc/export-all-bundle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ format: 'json', locale: 'id', compiledState: compiled }),
  });
  const res = await exportAllBundlePost(req);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.ok(
    json.manifest.artifactCatalog.some((a: { filename: string }) => a.filename === 'ISO_CONFORMANCE_STATEMENT.md'),
    'Bundle manifest must include ISO_CONFORMANCE_STATEMENT.md'
  );
  assert.ok(
    typeof json.isoConformanceStatementMarkdown === 'string' &&
      json.isoConformanceStatementMarkdown.includes('Tindakan manusia yang diperlukan'),
    'Bundle JSON payload must return ISO conformance statement markdown'
  );
});

/**
 * ONESPEC SDLC STUDIO — INTERACTIVE JOURNEY RECORDER TEST SUITE (P1-01)
 * Verifies:
 * 1. Ordered Playwright locator candidate prioritization (getByTestId > getByRole > getByLabel > unique CSS)
 * 2. Strict secret masking on sensitive inputs and HTTP header redaction (Zero Secret Leaks)
 * 3. 1500ms post-action API response correlation window
 * 4. Sharp bounding-box SVG highlight compositing + AssetStoreService disk persistence
 * 5. POM + Spec code generation passing TypeScript compiler (tsc) diagnostics
 * 6. 3-in-1 integration into ISO 26514 SOPs, Excel XLSX UAT Evidence sheet, HTML XLS, and DOCX buffer
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import sharp from 'sharp';
import {
  JourneyRecorder,
  buildOrderedLocatorCandidates,
  correlateApisWithinWindow,
  maskInputValue,
  redactSensitiveHeaders,
} from '../services/crawler/journeyRecorder';
import { generatePlaywrightPomFromJourney } from '../services/testing/pomGenerator';
import { getVaultAssetsRootDir, resolveAssetToBase64 } from '../services/assetStoreService';
import { iso26514UserManualService } from '../services/iso26514UserManualService';
import { synthesizeFullSdlcFromCrawl } from '../services/sdlcCompiler';
import { unifiedReportGenerator } from '../services/unifiedReportGenerator';
import { modernDocumentExporter } from '../services/modernDocumentExporter';
import type { BlindCrawlResult, FeatureModuleSurface } from '../types/sdlc';

const TEST_SLUG = 'journey-recorder-test-suite';

async function buildSampleScreenshotDataUrl(): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450">
    <rect width="800" height="450" fill="#0F172A" />
    <rect x="40" y="40" width="720" height="60" rx="6" fill="#1E293B" />
    <rect x="60" y="140" width="320" height="44" rx="4" fill="#334155" />
    <rect x="60" y="210" width="160" height="44" rx="4" fill="#2563EB" />
  </svg>`;
  const pngBuf = await sharp(Buffer.from(svg)).png().toBuffer();
  return `data:image/png;base64,${pngBuf.toString('base64')}`;
}

describe('P1-01: Interactive Journey Recorder (1x Record -> SOP + UAT + POM)', () => {
  after(() => {
    const dir = path.join(getVaultAssetsRootDir(), TEST_SLUG);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('1. Orders locator candidates strictly: getByTestId > getByRole > getByLabel > unique CSS', () => {
    const ordered = buildOrderedLocatorCandidates({
      tagName: 'button',
      uniqueCssSelector: 'div.toolbar > button.primary',
      uniqueCssCount: 1,
      labelText: 'Create Order',
      labelCount: 1,
      ariaRole: 'button',
      accessibleName: 'Create Order',
      roleCount: 1,
      dataTestId: 'create-order-btn',
      dataTestIdCount: 1,
    });

    assert.equal(ordered[0]?.strategy, 'getByTestId');
    assert.equal(ordered[0]?.expression, "page.getByTestId('create-order-btn')");
    assert.equal(ordered[1]?.strategy, 'getByRole');
    assert.equal(ordered[2]?.strategy, 'getByLabel');
    assert.equal(ordered[3]?.strategy, 'css');
  });

  it('2. Masks password/secret fields and redacts sensitive HTTP headers (Zero Secret Leaks)', () => {
    const pwMask = maskInputValue('SuperSecretP@ssw0rd!', {
      type: 'password',
      name: 'kata_sandi',
    });
    assert.equal(pwMask.isSensitive, true);
    assert.equal(pwMask.masked, '••••••');
    assert.ok(!pwMask.masked.includes('SuperSecret'));

    const tokenFieldMask = maskInputValue('sk_live_secret_987654', {
      type: 'text',
      name: 'api_token',
    });
    assert.equal(tokenFieldMask.isSensitive, true);
    assert.equal(tokenFieldMask.masked, '••••••');

    const redacted = redactSensitiveHeaders({
      Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret',
      Cookie: 'session_id=xyz987; HttpOnly',
      'X-API-Key': 'my-private-key',
      'Content-Type': 'application/json',
    });
    assert.equal(redacted.authorization, '[REDACTED]');
    assert.equal(redacted.cookie, '[REDACTED]');
    assert.equal(redacted['x-api-key'], '[REDACTED]');
    assert.equal(redacted['content-type'], 'application/json');
  });

  it('3. Correlates only HTTP responses within 1500ms post-action window', () => {
    const t0 = 1_700_000_000_000;
    const apis = correlateApisWithinWindow(
      [
        { method: 'GET', url: 'http://localhost:3000/api/too-early', status: 200, timestamp: t0 - 10 },
        { method: 'POST', url: 'http://localhost:3000/api/orders', status: 201, timestamp: t0 + 180, headers: { Authorization: 'Bearer secret-jwt' } },
        { method: 'GET', url: 'http://localhost:3000/api/orders', status: 200, timestamp: t0 + 1490 },
        { method: 'GET', url: 'http://localhost:3000/api/too-late', status: 200, timestamp: t0 + 1510 },
      ],
      t0,
      1500
    );

    assert.equal(apis.length, 2);
    assert.equal(apis[0]?.path, '/api/orders');
    assert.equal(apis[0]?.method, 'POST');
    assert.equal(apis[0]?.headersRedacted.authorization, '[REDACTED]');
    assert.equal(apis[1]?.path, '/api/orders');
    assert.equal(apis[1]?.method, 'GET');
  });

  it('4. Records journey with Sharp bounding-box highlight + AssetStore disk persistence + valid tsc POM/Spec', async () => {
    const recorder = new JourneyRecorder({
      journeyId: 'JRN-ORDERS-01',
      projectId: TEST_SLUG,
      projectSlug: TEST_SLUG,
      moduleName: 'Orders',
      startUrl: 'http://127.0.0.1:3000/orders',
    });

    const sampleShot = await buildSampleScreenshotDataUrl();
    const baseTs = 1_700_000_100_000;

    recorder.recordNetworkResponse({
      method: 'POST',
      url: 'http://127.0.0.1:3000/api/auth/login',
      path: '/api/auth/login',
      status: 200,
      latencyMs: 65,
      timestamp: baseTs + 2200,
      headers: { Authorization: 'Bearer top-secret-jwt' },
    });
    recorder.recordNetworkResponse({
      method: 'POST',
      url: 'http://127.0.0.1:3000/api/orders',
      path: '/api/orders',
      status: 201,
      latencyMs: 92,
      timestamp: baseTs + 4350,
      headers: { Cookie: 'sid=secret-cookie' },
    });

    await recorder.recordStep({
      action: 'navigate',
      url: 'http://127.0.0.1:3000/orders',
      moduleName: 'Orders',
      timestamp: baseTs,
      target: { targetLabel: 'Orders Page' },
      screenshotDataUrl: sampleShot,
    });

    await recorder.recordStep({
      action: 'fill',
      url: 'http://127.0.0.1:3000/orders',
      moduleName: 'Orders',
      timestamp: baseTs + 1000,
      target: {
        name: 'password',
        type: 'password',
        labelText: 'Operator Password',
        dataTestId: 'operator-password-input',
        dataTestIdCount: 1,
      },
      rawInputValue: 'TopSecretPassword123!',
      boundingBox: { x: 60, y: 140, width: 320, height: 44, viewportWidth: 800, viewportHeight: 450 },
      screenshotDataUrl: sampleShot,
    });

    await recorder.recordStep({
      action: 'click',
      url: 'http://127.0.0.1:3000/orders',
      moduleName: 'Orders',
      timestamp: baseTs + 2000,
      target: {
        tagName: 'button',
        ariaRole: 'button',
        accessibleName: 'Sign In',
        roleCount: 1,
        targetLabel: 'Sign In',
      },
      boundingBox: { x: 60, y: 210, width: 160, height: 44, viewportWidth: 800, viewportHeight: 450 },
      screenshotDataUrl: sampleShot,
    });

    await recorder.recordStep({
      action: 'submit',
      url: 'http://127.0.0.1:3000/orders',
      moduleName: 'Orders',
      timestamp: baseTs + 4000,
      target: {
        tagName: 'button',
        dataTestId: 'submit-order-btn',
        dataTestIdCount: 1,
        ariaRole: 'button',
        accessibleName: 'Submit Order',
        roleCount: 1,
        targetLabel: 'Submit Order',
      },
      boundingBox: { x: 60, y: 210, width: 160, height: 44, viewportWidth: 800, viewportHeight: 450 },
      screenshotDataUrl: sampleShot,
    });

    const journey = recorder.finalize();
    assert.equal(journey.provenance, 'EMPIRICAL_JOURNEY_RECORDING');
    assert.equal(journey.steps.length, 4);
    assert.equal(journey.steps[1]?.inputValueMasked, '••••••');
    assert.ok(!JSON.stringify(journey).includes('TopSecretPassword123!'), 'Plaintext password must NEVER appear anywhere in RecordedJourney');
    assert.ok(!JSON.stringify(journey).includes('top-secret-jwt'), 'Auth JWT token must NEVER appear in RecordedJourney');
    assert.ok(!JSON.stringify(journey).includes('secret-cookie'), 'Cookie must NEVER appear in RecordedJourney');

    const highlightUrl = journey.steps[1]?.highlightedScreenshotAssetUrl || '';
    assert.ok(highlightUrl.startsWith(`/api/manual-assets/${TEST_SLUG}/`), 'Highlighted screenshot must persist via AssetStoreService');
    const resolvedBase64 = resolveAssetToBase64(highlightUrl);
    assert.ok(resolvedBase64?.startsWith('data:image/png;base64,'), 'Highlighted asset must resolve cleanly from disk');

    // Verify 1500ms API bindings
    assert.equal(journey.steps[2]?.triggeredApis.length, 1);
    assert.equal(journey.steps[2]?.triggeredApis[0]?.path, '/api/auth/login');
    assert.equal(journey.steps[3]?.triggeredApis.length, 1);
    assert.equal(journey.steps[3]?.triggeredApis[0]?.path, '/api/orders');
    assert.equal(journey.steps[3]?.triggeredApis[0]?.status, 201);

    // Verify UAT evidence table rows
    assert.equal(journey.uatEvidenceRows.length, 4);
    assert.equal(journey.uatEvidenceRows[1]?.inputMasked, '••••••');
    assert.equal(journey.uatEvidenceRows[3]?.verdict, 'PASSED');
    assert.ok(journey.uatEvidenceRows[3]?.actual.includes('HTTP 201'));

    // Verify generated POM & Playwright Spec compile cleanly with TypeScript compiler
    const pom = generatePlaywrightPomFromJourney(journey);
    assert.ok(pom.pageObjectPath.startsWith('pages/') && pom.pageObjectPath.endsWith('.page.ts'));
    assert.ok(pom.specPath.startsWith('tests/') && pom.specPath.endsWith('.spec.ts'));
    assert.ok(!pom.pageObjectCode.includes('TopSecretPassword123!'));
    assert.ok(!pom.specCode.includes('TopSecretPassword123!'));
    assert.ok(pom.specCode.includes('/api/orders'));
    assert.ok(pom.specCode.includes('expect(apiRes_'));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-pom-tsc-'));
    try {
      const pageDir = path.join(tmpDir, 'pages');
      const testDir = path.join(tmpDir, 'tests');
      fs.mkdirSync(pageDir, { recursive: true });
      fs.mkdirSync(testDir, { recursive: true });
      const pomFullPath = path.join(tmpDir, pom.pageObjectPath);
      const specFullPath = path.join(tmpDir, pom.specPath);
      const combinedFullPath = path.join(tmpDir, 'tests', 'combined.spec.ts');
      fs.writeFileSync(pomFullPath, pom.pageObjectCode, 'utf8');
      fs.writeFileSync(specFullPath, pom.specCode, 'utf8');
      fs.writeFileSync(combinedFullPath, pom.combinedRunnableSpec, 'utf8');

      // Symlink node_modules so the real tsc binary resolves @playwright/test & @types/node
      fs.symlinkSync(path.join(process.cwd(), 'node_modules'), path.join(tmpDir, 'node_modules'), 'dir');

      const tmpTsConfigPath = path.join(tmpDir, 'tsconfig.json');
      fs.writeFileSync(
        tmpTsConfigPath,
        JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'esnext',
              moduleResolution: 'bundler',
              types: ['node'],
              strict: true,
              noEmit: true,
              skipLibCheck: true,
            },
            include: ['pages/**/*.ts', 'tests/**/*.ts'],
          },
          null,
          2
        ),
        'utf8'
      );

      const tscBin = path.join(process.cwd(), 'node_modules', '.bin', 'tsc');
      execFileSync(tscBin, ['-p', tmpTsConfigPath], {
        cwd: tmpDir,
        encoding: 'utf8',
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // Verify 3-in-1 wiring into ISO 26514 SOP, SDLC compiler, XLSX, HTML XLS, and DOCX
    const featureMod: FeatureModuleSurface = {
      moduleId: 'MOD-01',
      moduleName: 'Orders',
      routePath: '/orders',
      fullUrl: 'http://127.0.0.1:3000/orders',
      pageHeading: 'Orders Management',
      hasDataTable: true,
      tableColumns: ['Order No', 'Customer'],
      sampleRowData: [],
      searchFilterSelectors: [],
      formsAndModals: [],
      triggeredApis: [{ method: 'POST', path: '/api/orders', status: 201, latencyMs: 92 }],
      observedAnomalies: [],
      recordedSteps: journey.steps,
    };

    const manual = iso26514UserManualService.generateModuleManual(
      featureMod,
      'Logistik ERP',
      'en',
      null,
      [],
      [],
      undefined,
      journey
    );
    const recordedSop = manual.section5_TaskOrientedSops.sops[0];
    assert.equal(recordedSop?.sopId, 'SOP-REC-01');
    assert.equal(recordedSop?.provenance, 'EMPIRICAL_JOURNEY_RECORDING');
    assert.ok((recordedSop?.stepScreenshots?.length ?? 0) >= 3);
    assert.ok(recordedSop?.steps.some((st) => st.includes('••••••')));
    assert.equal(manual.contentBasis, 'EMPIRICAL_JOURNEY_RECORDING');
    assert.deepEqual(manual.section7_BusinessLogicAndStateRules.stateTransitionLifecycle, []);
    assert.ok(manual.section8_UiToApiAndErrorRecoveryMatrix.interactions.every((item) => item.triggeredEndpoint === 'POST /api/orders'));
    assert.ok(!JSON.stringify(manual).includes('/api/v1/auth/login'));

    const mockCrawl: BlindCrawlResult = {
      targetUrl: 'http://127.0.0.1:3000/orders',
      appName: 'Logistik ERP',
      crawledAt: new Date().toISOString(),
      durationMs: 4200,
      discoveredPages: ['/orders'],
      discoveredForms: [],
      extractedApis: [
        {
          id: 'EP-01',
          method: 'POST',
          path: '/api/orders',
          controllerPath: 'http://127.0.0.1:3000/api/orders',
          lineNumber: 1,
          summary: 'Create Order',
          description: 'Recorded endpoint',
          linkedTestCaseIds: ['TC-001'],
          linkedRequirementId: 'REQ-US-01',
          authRequired: true,
        },
      ],
      inferredBusinessRules: [],
      inferredValidationContracts: [],
      baselineSummary: '',
      bpmnXml: '',
      databaseTables: [],
      domBindings: [],
      discoveredFeatureModules: [featureMod],
      recordedJourney: journey,
    };

    const compiled = synthesizeFullSdlcFromCrawl(mockCrawl);
    assert.equal(compiled.recordedJourney?.journeyId, 'JRN-ORDERS-01');

    const xlsxBytes = unifiedReportGenerator.generateExcelQaWorkbookXlsx({
      appName: compiled.appName,
      targetUrl: compiled.targetUrl,
      testScenarios: compiled.testScenarios || [],
      rtmRows: compiled.rtmRows,
      bugReports: compiled.bugReports || [],
      uatFlows: compiled.uatFlows || [],
      compiledState: compiled,
      locale: 'en',
    });
    assert.ok(xlsxBytes.length > 500, 'XLSX workbook must serialize cleanly with UAT Evidence sheet');
    const xlsxAscii = Buffer.from(xlsxBytes).toString('utf8');
    assert.ok(xlsxAscii.includes('UAT Evidence'), 'XLSX must include UAT Evidence worksheet');

    const xlsHtml = unifiedReportGenerator.generateExcelQaWorkbookHtml({
      appName: compiled.appName,
      targetUrl: compiled.targetUrl,
      testScenarios: compiled.testScenarios || [],
      rtmRows: compiled.rtmRows,
      bugReports: compiled.bugReports || [],
      uatFlows: compiled.uatFlows || [],
      compiledState: compiled,
      locale: 'en',
    });
    assert.ok(xlsHtml.includes('Recorded UAT Execution Evidence'));
    assert.ok(xlsHtml.includes('••••••'));
    assert.ok(!xlsHtml.includes('TopSecretPassword123!'));

    const docxBuffer = await modernDocumentExporter.generateNativeDocxBuffer(compiled, null, 'en');
    assert.ok(docxBuffer.length > 2000, 'DOCX package must serialize with SOP step highlights & UAT Evidence');
  });
});

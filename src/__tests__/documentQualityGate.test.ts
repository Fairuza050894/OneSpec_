/**
 * ONESPEC SDLC STUDIO — SPRINT 5 TEST SUITE
 * Real Playwright E2E Executor & Clean Enterprise Document Quality Gate
 * Standards: ISO 9001:2015 Clause 7.5, ISO/IEC/IEEE 29148, ISO/IEC/IEEE 29119-3 & 26514
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  prepareCleanDocumentModel,
  relaxCalloutPins,
  detectTextLanguage,
  isCorruptedOrBlankScreenshot,
  MISSING_SCREENSHOT_LABEL,
} from '../services/docs/documentQualityGate';
import {
  synthesizeVerifiedPlaywrightSpec,
  parsePlaywrightJsonOutput,
  playwrightRealRunner,
} from '../services/testing/playwrightRealRunner';
import { ModernDocumentExporterService } from '../services/modernDocumentExporter';
import { UnifiedReportGenerator } from '../services/unifiedReportGenerator';
import { readXlsxSheetRows } from '../lib/xlsxReader';
import type { CompiledSdlcState } from '../services/sdlcCompiler';
import type { SystemIR } from '../types/systemIr';
import type { Iso26514ModuleManual } from '../services/iso26514UserManualService';

// Helper to construct mock compiled state
function createMockCompiledState(): CompiledSdlcState {
  return {
    appName: 'Acme Procurement Portal',
    targetUrl: 'https://procure.acme-corp.internal',
    badgeText: 'Audit Ready',
    rawMoMNotes: 'Kickoff meeting on procurement module.',
    brdMatrixRows: [
      {
        ruleId: 'REQ-01',
        category: 'FINANCIAL_CONTROL',
        statement: 'The system SHALL govern purchase orders exceeding $10,000 with mandatory approval.',
        targetKpi: 'Zero Unapproved Spend',
        sourceMoMLine: 'MoM Section 2.1',
        priority: 'HIGH',
      },
      {
        ruleId: 'REQ-02',
        category: 'SECURITY',
        statement: 'The system SHALL validate supplier tax identification numbers before vendor onboarding.',
        targetKpi: 'Tax Compliance 100%',
        sourceMoMLine: 'MoM Section 2.4',
        priority: 'HIGH',
      },
    ],
    validationRules: [
      {
        ruleId: 'VR-01',
        userStoryId: 'REQ-01',
        fieldName: 'totalAmount',
        dataType: 'number',
        constraintExpression: 'The system SHALL ensure amount > 0 and MUST be numeric',
        errorCode: 'ERR_INVALID_AMOUNT',
        httpStatus: 422,
        exactUiErrorString: 'Total amount SHALL be required and MUST be greater than 0',
      },
    ],
    rtmRows: [
      {
        testId: 'TC-01',
        moduleId: 'MOD-01',
        moduleName: 'Purchase Orders',
        pagePath: '/orders',
        scenarioId: 'TS-01',
        brdRef: 'REQ-01',
        prdRef: 'REQ-US-01',
        validationRef: 'VR-01',
        scenarioType: 'POSITIVE',
        testTitle: 'Verify purchase order creation with valid payload',
        testObjective: 'Ensure approval flow triggers',
        preconditions: 'User authenticated as buyer',
        testDataInput: '{"amount": 15000}',
        expectedOutcome: 'The system SHALL route order to supervisor for approval',
        actualObservedResult: 'Order routed successfully',
        executionVerdict: 'PASSED',
        verificationLayers: { uiResult: 'Success banner visible' },
        manualSteps: [],
        automationParityStatus: 'READY_FOR_STAGE_2',
        gherkinSnippet: 'Scenario: Valid PO',
        executionPriorityTier: 'P0_CRITICAL_SMOKE',
        mlRiskPriorityScore: 85,
        locatorStabilityScore: 92,
        selfHealingLocatorChain: ['button#submit-order', 'button[type="submit"]'],
      },
      {
        testId: 'TC-INVALID-UNLINKED',
        moduleId: 'MOD-NONEXISTENT',
        moduleName: 'Ghost Module',
        pagePath: '/ghost',
        scenarioId: 'TS-02',
        brdRef: 'REQ-99',
        prdRef: 'REQ-US-02',
        validationRef: 'VR-MISSING-REF',
        scenarioType: 'NEGATIVE_INPUT',
        testTitle: 'Verify rejection on negative amount',
        testObjective: 'Ensure 422 validation',
        preconditions: 'User authenticated',
        testDataInput: '{"amount": -50}',
        expectedOutcome: 'The system SHALL reject negative amounts',
        actualObservedResult: 'Rejected with HTTP 422',
        executionVerdict: 'PASSED',
        verificationLayers: { uiResult: 'Error banner visible' },
        manualSteps: [],
        automationParityStatus: 'READY_FOR_STAGE_2',
        gherkinSnippet: 'Scenario: Negative Amount',
        executionPriorityTier: 'P1_CORE_REGRESSION',
        mlRiskPriorityScore: 75,
        locatorStabilityScore: 88,
        selfHealingLocatorChain: ['input#amount'],
      },
    ],
    discoveredFeatureModules: [
      {
        moduleId: 'MOD-01',
        moduleName: 'Purchase Orders Overview',
        routePath: '/orders',
        fullUrl: 'https://procure.acme-corp.internal/orders',
        pageHeading: 'Purchase Orders Management',
        hasDataTable: true,
        tableColumns: ['PO Number', 'Vendor', 'Amount', 'Status'],
        sampleRowData: ['PO-2026-001', 'Acme Logistics', '$12,450', 'PENDING'],
        searchFilterSelectors: ['input[placeholder="Search orders..."]'],
        formsAndModals: [],
        triggeredApis: [{ method: 'GET', path: '/api/v1/orders', status: 200, latencyMs: 45 }],
        observedAnomalies: [],
        screenshotDataUrl: 'data:image/jpeg;base64,AAAA', // Corrupted/tiny dummy raster
      },
    ],
    testScenarios: [
      {
        scenarioId: 'TS-01',
        moduleId: 'MOD-01',
        moduleName: 'Purchase Orders Overview',
        routePath: '/orders',
        category: 'CORE_WORKFLOW',
        title: 'Executive Summary PO Approval Flow',
        description: 'The system SHALL allow approval for valid orders',
        linkedTestCaseIds: ['TC-01'],
      },
    ],
    bugReports: [
      {
        bugId: 'BUG-01',
        moduleName: 'Purchase Orders Overview',
        severity: 'MEDIUM',
        priority: 'MEDIUM',
        status: 'OPEN',
        title: 'Missing confirmation toast on PO save',
        expectedResult: 'The system SHALL display confirmation toast',
        actualResult: 'No toast appeared',
        recommendedFix: 'Attach toast notifier in onSave handler',
      },
    ],
    uatFlows: [
      {
        uatId: 'UAT-01',
        moduleName: 'Purchase Orders Overview',
        userRole: 'Buyer Specialist',
        businessScenarioTitle: 'End-to-end requisition creation',
        endToEndJourneySteps: ['Log in to portal', 'Open /orders', 'Submit requisition'],
        acceptanceCriteria: [{ criterion: 'System SHALL assign PO number', passed: true }],
        uatStatus: 'SIGN_OFF',
        testerNotes: 'Target application performed smoothly.',
      },
    ],
    discoveryResult: {
      appName: 'Acme Procurement Portal',
      targetUrl: 'https://procure.acme-corp.internal',
      discoveredModules: [],
      apiEndpoints: [
        {
          endpointId: 'EP-01',
          method: 'GET',
          path: '/api/v1/orders',
          rawUrls: ['https://procure.acme-corp.internal/api/v1/orders'],
          authRequired: true,
          statusCodes: [200],
        },
      ],
      databaseTables: [],
    },
    gapAuditItems: [],
    gapAuditSummary: {
      totalChecks: 10,
      passedChecks: 9,
      failedChecks: 1,
      complianceRatePercent: 90,
    },
    pipelineStages: [],
    executionTraces: [],
    tsdRows: [],
    tsdMarkdown: '',
    bpmnXml: '',
    playwrightSpecCode: '',
    k6ScriptCode: '',
    postmanCollectionJson: '',
    deconstructedArchitecture: {
      layers: [],
      components: [],
      externalIntegrations: [],
      dataFlows: [],
      adrCatalog: [],
      fitnessFunctions: [],
    },
    architectureBlueprintMarkdown: '',
    deepUnpackResult: {
      technologies: [],
      routes: [],
      stateVariables: [],
    },
    owaspDastSummary: {
      scannedEndpoints: 1,
      vulnerabilitiesCount: 0,
      riskScore: 0,
      findings: [],
    },
    complianceAssessment: {
      score: 100,
      status: 'COMPLIANT',
      frameworksChecked: ['ISO/IEC 25010'],
    },
    reverseDfdResult: {
      processes: [],
      dataStores: [],
      externalEntities: [],
      flows: [],
    },
    isoRiskSummary: {
      overallRiskScore: 10,
      riskLevel: 'LOW',
      risks: [],
    },
    smtVerificationSummary: {
      status: 'VERIFIED',
      solverName: 'Z3-SMT-Emulated',
      verifiedPropertiesCount: 5,
    },
    delphiConsensusSummary: {
      consensusScore: 95,
      expertsConsulted: 3,
    },
    knowledgeGraphSummary: {
      totalNodes: 20,
      totalEdges: 35,
    },
  } as unknown as CompiledSdlcState;
}

test('Sprint 5 & V3-01: Real Playwright E2E Executor & Honest Document Quality Gate Suite', async (t) => {
  await t.test('1. Cross-Reference Linter: Reports Gaps Honestly Without Fabricating Records', () => {
    const rawState = createMockCompiledState();
    rawState.validationRules.push({
      ruleId: 'VR-ORPHAN',
      userStoryId: 'REQ-02',
      fieldName: 'taxId',
      dataType: 'string',
      constraintExpression: '^[0-9]{15}$',
      errorCode: 'ERR_INVALID_TAX_ID',
      httpStatus: 422,
      exactUiErrorString: 'Tax ID invalid',
    });

    const initialBrdCount = rawState.brdMatrixRows.length;
    const initialVrCount = rawState.validationRules.length;
    const initialModuleCount = rawState.discoveredFeatureModules!.length;

    const result = prepareCleanDocumentModel(rawState, 'id');

    // 1. Must NEVER fabricate records to close gaps
    assert.strictEqual(result.cleanState.brdMatrixRows.length, initialBrdCount, 'brdMatrixRows.length must NOT increase');
    assert.strictEqual(result.cleanState.validationRules.length, initialVrCount, 'validationRules.length must NOT increase');
    assert.strictEqual(result.cleanState.discoveredFeatureModules?.length, initialModuleCount, 'discoveredFeatureModules.length must NOT increase');
    assert.deepStrictEqual(
      result.cleanState.brdMatrixRows,
      rawState.brdMatrixRows,
      'Must preserve brdMatrixRows verbatim without synthesizing fallback rows or sourceMoMLine'
    );

    // 2. Orphan RTM row retains original unlinked refs and is flagged UNLINKED
    const orphanTc = result.cleanState.rtmRows.find((r) => r.testId === 'TC-INVALID-UNLINKED');
    assert.ok(orphanTc);
    assert.strictEqual(orphanTc.traceStatus, 'UNLINKED');
    assert.strictEqual(orphanTc.brdRef, 'REQ-99', 'Orphan brdRef must remain unchanged');
    assert.strictEqual(orphanTc.validationRef, 'VR-MISSING-REF', 'Orphan validationRef must remain unchanged');
    assert.strictEqual(orphanTc.moduleId, 'MOD-NONEXISTENT', 'Orphan moduleId must remain unchanged');

    const linkedTc = result.cleanState.rtmRows.find((r) => r.testId === 'TC-01');
    assert.ok(linkedTc);
    assert.strictEqual(linkedTc.traceStatus, 'LINKED');

    // 3. traceFindings captures MISSING_BRD_REF, MISSING_MODULE, ORPHAN_TC, and ORPHAN_VR
    assert.ok(
      result.traceFindings.some((f) => f.type === 'MISSING_BRD_REF' && f.id === 'TC-INVALID-UNLINKED'),
      'Must report MISSING_BRD_REF for TC-INVALID-UNLINKED'
    );
    assert.ok(
      result.traceFindings.some((f) => f.type === 'MISSING_MODULE' && f.id === 'TC-INVALID-UNLINKED'),
      'Must report MISSING_MODULE for TC-INVALID-UNLINKED'
    );
    assert.ok(
      result.traceFindings.some((f) => f.type === 'ORPHAN_TC' && f.id === 'TC-INVALID-UNLINKED'),
      'Must report ORPHAN_TC for TC-INVALID-UNLINKED'
    );
    assert.ok(
      result.traceFindings.some((f) => f.type === 'ORPHAN_VR' && f.id === 'VR-ORPHAN'),
      'Must report ORPHAN_VR for unreferenced VR-ORPHAN'
    );

    // 4. Honest lintReport counts and no false "100% cross-reference" claim
    assert.strictEqual(result.lintReport.valid, false);
    assert.strictEqual(result.lintReport.testCasesWithoutRequirementCount, 1);
    assert.strictEqual(result.lintReport.requirementsWithoutTcCount, 1, 'REQ-02 has no linked TC');
    assert.ok(result.lintReport.orphanModulesCount >= 1);
    assert.ok(
      result.lintReport.crossReferenceRatePercent !== null && result.lintReport.crossReferenceRatePercent < 100,
      'Cross-reference percentage must be < 100 when findings exist'
    );
    assert.strictEqual(result.lintReport.summary.includes('100% cross-reference'), false);

    // 5. Clean state with 0 findings reports 100% cross-reference honestly
    const cleanInput = createMockCompiledState();
    cleanInput.brdMatrixRows = [cleanInput.brdMatrixRows[0]!];
    cleanInput.rtmRows = [cleanInput.rtmRows[0]!];
    const cleanResult = prepareCleanDocumentModel(cleanInput, 'en');
    assert.strictEqual(cleanResult.lintReport.valid, true);
    assert.strictEqual(cleanResult.traceFindings.length, 0);
    assert.strictEqual(cleanResult.lintReport.testCasesWithoutRequirementCount, 0);
    assert.strictEqual(cleanResult.lintReport.requirementsWithoutTcCount, 0);
    assert.strictEqual(cleanResult.lintReport.orphanModulesCount, 0);
    assert.strictEqual(cleanResult.lintReport.crossReferenceRatePercent, 100);
    assert.strictEqual(cleanResult.lintReport.summary.includes('100% cross-reference'), true);
  });

  await t.test('2. Read-Only Language Detection: Mixed ID/EN Text Preserved Verbatim With Warning', () => {
    const rawState = createMockCompiledState();
    const mixedStatement = 'Sistem wajib validate purchase order pengguna sebelum approval.';
    rawState.brdMatrixRows[0]!.statement = mixedStatement;

    const result = prepareCleanDocumentModel(rawState, 'id');

    // Text MUST NOT be mutated
    const req1 = result.cleanState.brdMatrixRows.find((b) => b.ruleId === 'REQ-01');
    assert.ok(req1);
    assert.strictEqual(req1.statement, mixedStatement, 'Mixed-language text must remain byte-for-byte identical to input');

    // Detection & warnings must flag MIXED
    assert.strictEqual(result.detectedLanguage, 'MIXED');
    assert.ok(
      result.languageWarnings.some(
        (w) => w.entityPath === 'brdMatrixRows[REQ-01]' && w.field === 'statement' && w.detectedLanguage === 'MIXED'
      ),
      'Must emit language warning for mixed ID/EN field'
    );

    // Pure Indonesian under locale='id' produces zero warnings for that text
    const idDet = detectTextLanguage('Sistem wajib mengatur transaksi pengguna', 'id');
    assert.strictEqual(idDet.detectedLanguage, 'id');
    assert.strictEqual(idDet.isMixed, false);
    assert.strictEqual(idDet.matchesExpectedLocale, true);
    assert.strictEqual(idDet.warning, undefined);

    const mixedDet = detectTextLanguage(mixedStatement, 'id');
    assert.strictEqual(mixedDet.detectedLanguage, 'MIXED');
    assert.strictEqual(mixedDet.isMixed, true);
    assert.ok(mixedDet.warning);

    const enDet = detectTextLanguage('The system shall govern purchase orders', 'id');
    assert.strictEqual(enDet.detectedLanguage, 'en');
    assert.strictEqual(enDet.matchesExpectedLocale, false);
    assert.ok(enDet.warning);
  });

  await t.test('3. Screenshot Integrity Guard: Discards Corrupted/Blank Images & Injects Explicit SIMULATED Placeholder', () => {
    // 1. isCorruptedOrBlankScreenshot detection
    assert.strictEqual(isCorruptedOrBlankScreenshot(''), true);
    assert.strictEqual(isCorruptedOrBlankScreenshot(null), true);
    assert.strictEqual(isCorruptedOrBlankScreenshot('data:image/jpeg;base64,AAAA'), true);
    assert.strictEqual(isCorruptedOrBlankScreenshot('data:image/svg+xml;utf8,<svg></svg>'), false);

    // 2. State sanitization uses honest placeholder labeled ILUSTRASI: screenshot tidak tersedia
    const rawState = createMockCompiledState();
    rawState.discoveredFeatureModules![0]!.screenshotDataUrl = 'data:image/jpeg;base64,AAAA';

    const result = prepareCleanDocumentModel(rawState, 'id');
    assert.strictEqual(result.blankScreenshotsPurged >= 1, true, 'Must purge at least 1 corrupted screenshot');

    const sanitizedMod = result.cleanState.discoveredFeatureModules![0]!;
    assert.strictEqual(sanitizedMod.screenshotProvenance, 'SIMULATED');
    assert.ok(sanitizedMod.screenshotDataUrl?.startsWith('data:image/svg+xml;base64,'), 'Must replace with SVG placeholder');
    const decodedSvg = Buffer.from(sanitizedMod.screenshotDataUrl!.split(',')[1]!, 'base64').toString('utf8');
    assert.strictEqual(decodedSvg.includes('<svg'), true);
    assert.strictEqual(decodedSvg.includes(MISSING_SCREENSHOT_LABEL), true, 'Placeholder must carry explicit ILUSTRASI label');
    assert.strictEqual(decodedSvg.includes('SIMULATED'), true, 'Placeholder must carry SIMULATED provenance marker');
    assert.strictEqual(decodedSvg.includes('LIVE WORKSPACE SURFACE'), false, 'Must not look like a fake live screenshot');
  });

  await t.test('4. Non-Overlapping Callout Pin Relaxation: Nudges Overlapping Pins (< 3.5%) Without Grid Reset', () => {
    const collidingPins: Array<{ calloutNumber: number; label: string; kind: 'BUTTON'; xPercent: number; yPercent: number; summary: string }> = [
      { calloutNumber: 1, label: 'Button A', kind: 'BUTTON', xPercent: 50.0, yPercent: 50.0, summary: 'A' },
      { calloutNumber: 2, label: 'Button B', kind: 'BUTTON', xPercent: 50.5, yPercent: 50.8, summary: 'B' }, // Distance ≈ 0.94% < 3.5%
      { calloutNumber: 3, label: 'Button C', kind: 'BUTTON', xPercent: 85.0, yPercent: 20.0, summary: 'C' }, // Far away
    ];

    const { nudgedCount, pins } = relaxCalloutPins(collidingPins, 3.5);

    assert.ok(nudgedCount > 0, 'Must nudge overlapping pins');

    // Compute distance between Pin 1 and Pin 2
    const dx = pins[1]!.xPercent - pins[0]!.xPercent;
    const dy = pins[1]!.yPercent - pins[0]!.yPercent;
    const distance = Math.sqrt(dx * dx + dy * dy);

    assert.ok(distance >= 3.5, `Pins must be separated by >= 3.5% (actual: ${distance.toFixed(2)}%)`);

    // Verify Pin 3 (which was far away) was NOT modified unnecessarily
    assert.strictEqual(pins[2]!.xPercent, 85.0);
    assert.strictEqual(pins[2]!.yPercent, 20.0);

    // Verify pins were not reset to an artificial grid (Pin 1 stays around 50%)
    assert.strictEqual(pins[0]!.xPercent, 50.0);
    assert.strictEqual(pins[0]!.yPercent, 50.0);
  });

  await t.test('5. Export Quality Gate: Authentic DOCX & XLSX Magic Bytes (PK\\x03\\x04) Validation', async () => {
    const rawState = createMockCompiledState();
    const { cleanState } = prepareCleanDocumentModel(rawState, 'id');

    // 1. Test DOCX Export
    const docxExporter = ModernDocumentExporterService.getInstance();
    const docxBuffer = await docxExporter.generateNativeDocxBuffer(cleanState, null, 'id');

    assert.ok(docxBuffer.length > 5000, `DOCX buffer must have substantial content (actual: ${docxBuffer.length} bytes)`);
    // Magic bytes for ZIP/OOXML: 0x50, 0x4B, 0x03, 0x04 ("PK\x03\x04")
    assert.strictEqual(docxBuffer[0], 0x50, 'Byte 0 must be 0x50 (P)');
    assert.strictEqual(docxBuffer[1], 0x4b, 'Byte 1 must be 0x4B (K)');
    assert.strictEqual(docxBuffer[2], 0x03, 'Byte 2 must be 0x03');
    assert.strictEqual(docxBuffer[3], 0x04, 'Byte 3 must be 0x04');

    // 2. Test XLSX Export
    const reportGen = UnifiedReportGenerator.getInstance();
    const xlsxBytes = reportGen.generateExcelQaWorkbookXlsx({
      appName: cleanState.appName,
      targetUrl: cleanState.targetUrl,
      testScenarios: cleanState.testScenarios || [],
      rtmRows: cleanState.rtmRows,
      bugReports: cleanState.bugReports || [],
      uatFlows: cleanState.uatFlows || [],
      compiledState: cleanState,
      locale: 'id',
    });

    assert.ok(xlsxBytes.length > 5000, `XLSX bytes must have substantial content (actual: ${xlsxBytes.length} bytes)`);
    assert.strictEqual(xlsxBytes[0], 0x50, 'Byte 0 must be 0x50 (P)');
    assert.strictEqual(xlsxBytes[1], 0x4b, 'Byte 1 must be 0x4B (K)');
    assert.strictEqual(xlsxBytes[2], 0x03, 'Byte 2 must be 0x03');
    assert.strictEqual(xlsxBytes[3], 0x04, 'Byte 3 must be 0x04');
    const testCaseRows = readXlsxSheetRows(xlsxBytes, 'Test Case');
    assert.ok(testCaseRows[0].includes('Manual Steps'));
    assert.ok(testCaseRows[0].includes('Preconditions'));
    assert.ok(testCaseRows[0].includes('Gherkin'));
    assert.equal(testCaseRows[1].length, testCaseRows[0].length);
  });

  await t.test('6. Playwright Real Runner: Verified Spec Synthesis & Dry-Run Mode', async () => {
    const mockSystemIr: SystemIR = {
      version: '1.0.0',
      appName: 'Acme Procurement Portal',
      targetUrl: 'https://procure.acme-corp.internal',
      capturedAt: new Date().toISOString(),
      stats: {
        totalModules: 1,
        totalEndpoints: 1,
        totalPhysicalTables: 0,
        totalApiPayloadModels: 0,
        totalValidationRules: 0,
        totalPrimaryControls: 1,
      },
      modules: [
        {
          moduleId: 'MOD-01',
          name: 'Purchase Orders Overview',
          routePath: '/orders',
          rawRoutePaths: ['https://procure.acme-corp.internal/orders'],
          summary: 'Order management view',
          primaryControls: [
            {
              controlId: 'CTRL-BTN-CREATE',
              selector: 'button#btn-create-order',
              stableSelector: 'button[data-testid="create-order"]',
              category: 'BUTTON',
              semanticIntent: 'NAVIGATION',
              label: 'Create New Order',
              isMainContent: true,
              provenance: 'PLAYWRIGHT_DOM_CRAWL',
            },
          ],
          subStates: [
            {
              subStateId: 'SUB-DRAWER-01',
              type: 'DRAWER',
              name: 'Filter Drawer',
              triggerSelector: 'button#open-filter-drawer',
              associatedControls: [],
              provenance: 'PLAYWRIGHT_DOM_CRAWL',
            },
          ],
          endpoints: ['EP-ORDERS'],
          entities: [],
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
      ],
      endpoints: [
        {
          endpointId: 'EP-ORDERS',
          method: 'GET',
          path: '/orders/summary',
          rawUrls: ['https://procure.acme-corp.internal/orders/summary'],
          authRequired: true,
          statusCodes: [200],
          provenance: 'EMPIRICAL_API_EXECUTION',
        },
      ],
      entities: [],
      validationRules: [],
    };

    // 1. Synthesize Spec
    const spec = synthesizeVerifiedPlaywrightSpec(mockSystemIr, 'https://procure.acme-corp.internal');
    assert.ok(spec.includes("import { test, expect } from 'playwright/test';"));
    assert.ok(spec.includes("test.describe('Module [MOD-01]: Purchase Orders Overview'"));
    assert.ok(spec.includes("button[data-testid=\"create-order\"]"));
    assert.ok(spec.includes("button#open-filter-drawer"));
    assert.ok(spec.includes("GET /orders/summary"));

    // 2. Execute in Dry-Run Mode
    const report = await playwrightRealRunner.executePlaywrightSuite({
      systemIr: mockSystemIr,
      dryRun: true,
    });

    assert.strictEqual(report.status, 'DRY_RUN');
    assert.strictEqual(report.totalTests, 0);
    assert.strictEqual(report.passedTests, 0);
    assert.deepStrictEqual(report.rtmResults, []);
    const emptySpec = synthesizeVerifiedPlaywrightSpec(undefined, 'https://empty.invalid');
    assert.equal(emptySpec.includes('Primary Application Gateway'), false);
    assert.equal(emptySpec.includes("test.describe('Module ["), false);
  });

  await t.test('7. Playwright JSON Reporter Output Parser with Real Attachments', () => {
    const rawPlaywrightJson = {
      config: { rootDir: '/app' },
      suites: [
        {
          title: 'tests/orders.spec.ts',
          specs: [
            {
              title: '[MOD-01-TC-01] Render purchase orders & zero errors',
              tests: [
                {
                  results: [
                    {
                      status: 'passed',
                      duration: 42.5,
                      attachments: [],
                    },
                  ],
                },
              ],
            },
            {
              title: '[MOD-01-TC-02] Verify submit order button locator',
              tests: [
                {
                  results: [
                    {
                      status: 'failed',
                      duration: 1540.2,
                      errors: [{ stack: 'Error: Timed out 5000ms waiting for locator("button#submit")' }],
                      attachments: [
                        { name: 'trace', path: '/test-results/trace.zip' },
                        { name: 'screenshot', path: '/test-results/failure.png', contentType: 'image/png' },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const parsed = parsePlaywrightJsonOutput(rawPlaywrightJson);

    assert.strictEqual(parsed.length, 2);

    // Test 1: Passed
    assert.strictEqual(parsed[0]?.testId, 'MOD-01-TC-01');
    assert.strictEqual(parsed[0]?.verdict, 'PASSED');
    assert.strictEqual(parsed[0]?.durationMs, 43);
    assert.strictEqual(parsed[0]?.provenance, 'EMPIRICAL_PLAYWRIGHT');

    // Test 2: Failed with trace & screenshot
    assert.strictEqual(parsed[1]?.testId, 'MOD-01-TC-02');
    assert.strictEqual(parsed[1]?.verdict, 'FAILED');
    assert.strictEqual(parsed[1]?.durationMs, 1540);
    assert.strictEqual(parsed[1]?.provenance, 'EMPIRICAL_PLAYWRIGHT');
    assert.ok(parsed[1]?.errorStack?.includes('Timed out 5000ms'));
    assert.strictEqual(parsed[1]?.traceZipPath, '/test-results/trace.zip');
    assert.strictEqual(parsed[1]?.failureScreenshotPath, '/test-results/failure.png');

    const retried = parsePlaywrightJsonOutput({
      suites: [{ specs: [{ title: '[MOD-01-TC-03] Retry result', tests: [{ results: [
        { status: 'failed', retry: 0, duration: 25 },
        { status: 'passed', retry: 1, duration: 30 },
      ] }] }] }],
    });
    assert.equal(retried.length, 1, 'Retries represent one logical test result');
    assert.equal(retried[0]?.verdict, 'PASSED');
    assert.equal(retried[0]?.retry, 1);
  });
});

test('Real Playwright integration: local fixture yields browser-observed PASS/FAIL and retained failure artifacts', async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body><main><button data-testid="present">Open</button></main></body></html>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const targetUrl = `http://127.0.0.1:${address.port}`;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-pw-fixture-'));

  try {
    const systemIr: SystemIR = {
      version: '1.0.0', appName: 'Local Fixture', targetUrl, capturedAt: new Date().toISOString(),
      stats: { totalModules: 1, totalEndpoints: 0, totalPhysicalTables: 0, totalApiPayloadModels: 0, totalValidationRules: 0, totalPrimaryControls: 2 },
      modules: [{
        moduleId: 'MOD-FIXTURE', name: 'Fixture Home', routePath: '/', rawRoutePaths: [targetUrl], summary: 'Local test fixture',
        primaryControls: [
          { controlId: 'CTRL-PRESENT', selector: '[data-testid="present"]', stableSelector: '[data-testid="present"]', category: 'BUTTON', semanticIntent: 'NAVIGATION', label: 'Present button', isMainContent: true, provenance: 'PLAYWRIGHT_DOM_CRAWL' },
          { controlId: 'CTRL-MISSING', selector: '[data-testid="missing"]', stableSelector: '[data-testid="missing"]', category: 'BUTTON', semanticIntent: 'NAVIGATION', label: 'Missing button', isMainContent: true, provenance: 'PLAYWRIGHT_DOM_CRAWL' },
        ], subStates: [], endpoints: [], entities: [], provenance: 'PLAYWRIGHT_DOM_CRAWL',
      }], endpoints: [], entities: [], validationRules: [],
    };

    const report = await playwrightRealRunner.executePlaywrightSuite({ systemIr, targetUrl, tempDir, timeoutMs: 20000 });
    assert.equal(report.status, 'FAILED', 'One observed locator failure must fail the suite');
    assert.equal(report.totalTests, 3);
    assert.equal(report.passedTests, 2);
    assert.equal(report.failedTests, 1);
    assert.deepEqual(report.rtmResults.map((row) => row.verdict), ['PASSED', 'PASSED', 'FAILED']);
    assert.ok(report.artifactDir && fs.existsSync(report.artifactDir), 'Playwright run artifacts must be retained');
    assert.ok(report.rtmResults[2]?.errorStack?.length, 'Failed assertion must retain its runtime error');
  } finally {
    server.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

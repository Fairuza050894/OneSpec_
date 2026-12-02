/**
 * ONESPEC SDLC STUDIO — BILINGUAL GHERKIN TO PLAYWRIGHT UAT TEST SUITE (P1-04)
 * Verifies:
 * 1. Bilingual Gherkin parsing (Feature/Fitur, Scenario/Skenario, Given/Diberikan, When/Ketika, Then/Maka, And/Dan)
 * 2. Deterministic SystemIR step matching -> Playwright E2E spec with ONESPEC_TEST_ prefix + afterEach cleanup
 * 3. Generated Gherkin Playwright spec compiles cleanly via real tsc binary
 * 4. Missing route/control -> honest status: 'BLOCKED_UNMAPPED' + explicit reason (never auto-pass)
 * 5. Production target -> detects PRODUCTION_READ_ONLY via environmentDetector and guards mutations
 * 6. SDLC compiler integration & RtmSpreadsheetGrid Tab 4 visual separation of SOURCE_REQUIREMENT vs As-Built flows
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  parseBilingualGherkinFromNotes,
  compileStakeholderGherkinToPlaywright,
} from '../services/testing/gherkinToPlaywright';
import { synthesizeFullSdlcFromCrawl } from '../services/sdlcCompiler';
import { RtmSpreadsheetGrid } from '../components/rtm/RtmSpreadsheetGrid';
import type { BlindCrawlResult } from '../types/sdlc';
import type { SystemIR } from '../types/systemIr';

function createMockSystemIr(targetUrl: string = 'http://127.0.0.1:3000/'): SystemIR {
  return {
    version: '1.0.0',
    appName: 'Logistik Portal',
    targetUrl,
    capturedAt: new Date().toISOString(),
    modules: [
      {
        moduleId: 'MOD-01',
        name: 'Orders Management',
        routePath: '/orders',
        rawRoutePaths: ['/orders'],
        summary: 'Manage shipment orders and dispatch requests',
        primaryControls: [
          {
            controlId: 'CTRL-01',
            selector: 'input[name="customer_name"]',
            stableSelector: '[data-testid="customer-name-input"]',
            category: 'INPUT_FIELD',
            semanticIntent: 'USER_INPUT',
            label: 'Customer Name',
            placeholder: 'Masukkan Customer Name',
            htmlType: 'text',
            required: true,
            isMainContent: true,
            provenance: 'PLAYWRIGHT_DOM_CRAWL',
          },
          {
            controlId: 'CTRL-02',
            selector: 'select[name="service_type"]',
            stableSelector: '[data-testid="service-type-select"]',
            category: 'SELECT',
            semanticIntent: 'USER_INPUT',
            label: 'Service Type',
            isMainContent: true,
            provenance: 'PLAYWRIGHT_DOM_CRAWL',
          },
          {
            controlId: 'CTRL-03',
            selector: 'button[type="submit"]',
            stableSelector: '[data-testid="submit-order-btn"]',
            category: 'SUBMIT',
            semanticIntent: 'DATA_MUTATION',
            label: 'Submit Order',
            isMainContent: true,
            triggerEndpointIds: ['EP-01'],
            provenance: 'PLAYWRIGHT_DOM_CRAWL',
          },
        ],
        subStates: [],
        endpoints: ['EP-01', 'EP-02'],
        entities: [],
        provenance: 'PLAYWRIGHT_DOM_CRAWL',
      },
      {
        moduleId: 'MOD-02',
        name: 'Dashboard Overview',
        routePath: '/dashboard',
        rawRoutePaths: ['/dashboard'],
        summary: 'Operational summary dashboard',
        primaryControls: [],
        subStates: [],
        endpoints: [],
        entities: [],
        provenance: 'PLAYWRIGHT_DOM_CRAWL',
      },
    ],
    endpoints: [
      {
        endpointId: 'EP-01',
        method: 'POST',
        path: '/api/orders',
        rawUrls: [`${targetUrl.replace(/\/$/, '')}/api/orders`],
        triggerControlId: 'CTRL-03',
        authRequired: true,
        moduleId: 'MOD-01',
        statusCodes: [201],
        provenance: 'NETWORK_XHR_INTERCEPT',
      },
      {
        endpointId: 'EP-02',
        method: 'DELETE',
        path: '/api/orders/:id',
        rawUrls: [`${targetUrl.replace(/\/$/, '')}/api/orders/1`],
        authRequired: true,
        moduleId: 'MOD-01',
        statusCodes: [200],
        provenance: 'NETWORK_XHR_INTERCEPT',
      },
    ],
    entities: [],
    validationRules: [],
    stats: {
      totalModules: 2,
      totalEndpoints: 2,
      totalPhysicalTables: 0,
      totalApiPayloadModels: 0,
      totalValidationRules: 0,
      totalPrimaryControls: 3,
    },
  };
}

describe('P1-04: Stakeholder MoM Gherkin -> Playwright E2E UAT Compiler', () => {
  it('1. Parses bilingual EN/ID Gherkin blocks cleanly from stakeholder notes', () => {
    const notes = `
# Stakeholder Meeting Minutes
- Summary: Acceptance Flows
\`\`\`gherkin
Fitur: Pembuatan Order Pengiriman
  Skenario: Operator membuat order valid
    Diberikan pengguna membuka halaman /orders
    Ketika pengguna mengisi "Customer Name" dengan "PT Maju Bersama"
    Dan pengguna menekan tombol "Submit Order"
    Maka pengguna diarahkan ke halaman /dashboard

Feature: Invoice Export Acceptance
  Scenario: User exports missing ledger PDF
    Given user opens /orders
    When user clicks "Export Ledger PDF"
    Then modal "Export Success" displays
\`\`\`
`;
    const parsed = parseBilingualGherkinFromNotes(notes);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0]?.featureName, 'Pembuatan Order Pengiriman');
    assert.equal(parsed[0]?.scenarioTitle, 'Operator membuat order valid');
    assert.equal(parsed[0]?.steps.length, 4);
    assert.equal(parsed[0]?.steps[0]?.keyword, 'GIVEN');
    assert.equal(parsed[0]?.steps[1]?.keyword, 'WHEN');
    assert.equal(parsed[0]?.steps[2]?.keyword, 'WHEN');
    assert.equal(parsed[0]?.steps[3]?.keyword, 'THEN');

    assert.equal(parsed[1]?.featureName, 'Invoice Export Acceptance');
    assert.equal(parsed[1]?.steps.length, 3);
  });

  it('2. Generates Playwright spec with ONESPEC_TEST_ data prefix + afterEach cleanup & valid tsc build when all steps map', () => {
    const notes = `
Fitur: Pemesanan Kontainer
  Skenario: Buat order baru sukses
    Diberikan pengguna membuka halaman /orders
    Ketika pengguna mengisi "Customer Name" dengan "PT Maju Bersama"
    Dan pengguna memilih "Service Type"
    Dan pengguna menekan tombol "Submit Order"
    Maka pengguna diarahkan ke /dashboard
`;
    const ir = createMockSystemIr('http://127.0.0.1:3000/');
    const results = compileStakeholderGherkinToPlaywright({
      humanStakeholderNotes: notes,
      systemIr: ir,
      targetUrl: 'http://127.0.0.1:3000/',
    });

    assert.equal(results.length, 1);
    const scen = results[0]!;
    assert.equal(scen.provenance, 'SOURCE_REQUIREMENT');
    assert.equal(scen.status, 'READY_PLAYWRIGHT');
    assert.equal(scen.environmentMode, 'SANDBOX_AUTONOMOUS');
    assert.equal(scen.unmappedReasons.length, 0);
    assert.ok(scen.playwrightSpecCode, 'Mapped scenario must emit Playwright spec');
    assert.ok(scen.playwrightSpecCode.includes('ONESPEC_TEST_'), 'Test data must use ONESPEC_TEST_ prefix');
    assert.ok(scen.playwrightSpecCode.includes('test.afterEach'), 'Spec must include afterEach cleanup hook');
    assert.ok(scen.playwrightSpecCode.includes('/api/orders'), 'afterEach hook should wire cleanup endpoint when DELETE exists');
    assert.ok(scen.playwrightSpecCode.includes('[data-testid="customer-name-input"]'));

    // Prove emitted Playwright spec compiles with zero TypeScript errors
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-gherkin-tsc-'));
    try {
      const specPath = path.join(tmpDir, 'stakeholder.spec.ts');
      fs.writeFileSync(specPath, scen.playwrightSpecCode, 'utf8');
      fs.symlinkSync(path.join(process.cwd(), 'node_modules'), path.join(tmpDir, 'node_modules'), 'dir');
      const tsconfigPath = path.join(tmpDir, 'tsconfig.json');
      fs.writeFileSync(
        tsconfigPath,
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            module: 'esnext',
            moduleResolution: 'bundler',
            types: ['node'],
            strict: true,
            noEmit: true,
            skipLibCheck: true,
          },
          include: ['*.ts'],
        }),
        'utf8'
      );
      const tscBin = path.join(process.cwd(), 'node_modules', '.bin', 'tsc');
      execFileSync(tscBin, ['-p', tsconfigPath], { cwd: tmpDir, encoding: 'utf8' });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('3. Marks scenario with unmapped route/locator as BLOCKED_UNMAPPED with explicit reason (never auto-pass)', () => {
    const notes = `
Feature: Approval Flow
  Scenario: Approve unmapped billing invoice
    Given user opens /orders
    When user clicks "Approve Director"
    Then browser navigates to /billing-audit-log
`;
    const ir = createMockSystemIr('http://127.0.0.1:3000/');
    const results = compileStakeholderGherkinToPlaywright({
      humanStakeholderNotes: notes,
      systemIr: ir,
      targetUrl: 'http://127.0.0.1:3000/',
    });

    assert.equal(results.length, 1);
    const blocked = results[0]!;
    assert.equal(blocked.provenance, 'SOURCE_REQUIREMENT');
    assert.equal(blocked.status, 'BLOCKED_UNMAPPED');
    assert.equal(blocked.playwrightSpecCode, undefined);
    assert.equal(blocked.unmappedReasons.length, 2);
    assert.ok(blocked.blockedReason?.includes('Approve Director'));
    assert.ok(blocked.blockedReason?.includes('/billing-audit-log'));
  });

  it('4. Respects environmentDetector production read-only mutation guard for live production URLs', () => {
    const notes = `
Feature: Production UAT Guard
  Scenario: Mutating fill & submit blocked on production URL
    Given user opens /orders
    When user fills "Customer Name" with "PT Produksi"
    And user clicks "Submit Order"
    Then browser navigates to /dashboard
`;
    const prodUrl = 'https://portal.production-enterprise.co.id/';
    const ir = createMockSystemIr(prodUrl);
    const results = compileStakeholderGherkinToPlaywright({
      humanStakeholderNotes: notes,
      systemIr: ir,
      targetUrl: prodUrl,
    });

    assert.equal(results[0]?.environmentMode, 'PRODUCTION_READ_ONLY');
    assert.equal(results[0]?.hasMutatingSteps, true);
    assert.ok(results[0]?.playwrightSpecCode?.includes("ENVIRONMENT_MODE === 'PRODUCTION_READ_ONLY' && HAS_MUTATING_STEPS"));
    assert.ok(results[0]?.playwrightSpecCode?.includes('test.skip(true,'));
  });

  it('5. Compiles into CompiledSdlcState and renders separately in RtmSpreadsheetGrid Tab 4 (SOURCE_REQUIREMENT vs As-Built)', () => {
    const momNotes = `
[MoM - Logistics Workshop]
- All shipment orders MUST validate customer name.
Fitur: Pengiriman
  Skenario: Skenario sukses terpetakan
    Diberikan pengguna membuka halaman /orders
    Ketika pengguna menekan tombol "Submit Order"
    Maka pengguna diarahkan ke /dashboard

  Skenario: Skenario belum terpetakan
    Diberikan pengguna membuka halaman /orders
    Ketika pengguna menekan tombol "Cetak Sertifikat Bea Cukai"
    Maka dokumen berhasil terunduh
`;
    const crawlResult: BlindCrawlResult = {
      targetUrl: 'http://127.0.0.1:3000/',
      appName: 'Logistik Portal',
      crawledAt: new Date().toISOString(),
      durationMs: 500,
      discoveredPages: ['/orders', '/dashboard'],
      discoveredForms: [],
      extractedApis: [
        {
          id: 'EP-01',
          method: 'POST',
          path: '/api/orders',
          controllerPath: 'http://127.0.0.1:3000/api/orders',
          lineNumber: 1,
          summary: 'Submit Order',
          description: 'Create order',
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
      systemIr: createMockSystemIr('http://127.0.0.1:3000/'),
    };

    const compiled = synthesizeFullSdlcFromCrawl(crawlResult, momNotes);
    assert.equal(compiled.uatAcceptanceScenarios?.length, 2);
    assert.equal(compiled.uatAcceptanceScenarios?.[0]?.status, 'READY_PLAYWRIGHT');
    assert.equal(compiled.uatAcceptanceScenarios?.[1]?.status, 'BLOCKED_UNMAPPED');

    const html = renderToStaticMarkup(
      React.createElement(RtmSpreadsheetGrid, {
        initialTab: 'UAT_SIGNOFF',
        data: compiled.rtmRows,
        testScenarios: compiled.testScenarios,
        bugReports: compiled.bugReports,
        uatFlows: compiled.uatFlows,
        featureModules: compiled.discoveredFeatureModules,
        compiledState: compiled,
      })
    );

    assert.ok(html.includes('data-testid="uat-stakeholder-gherkin-section"'));
    assert.ok(html.includes('data-testid="uat-asbuilt-flows-section"'));
    assert.ok(html.includes('SOURCE_REQUIREMENT'));
    assert.ok(html.includes('READY_PLAYWRIGHT'));
    assert.ok(html.includes('BLOCKED_UNMAPPED'));
    assert.ok(html.includes('Cetak Sertifikat Bea Cukai'));
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BlindCrawlResult, FeatureModuleSurface } from '../types/sdlc';
import { synthesizeFullSdlcFromCrawl } from '../services/sdlcCompiler';
import { domainLogicBrainService } from '../services/domainLogicBrainService';
import { buildFactualCrawlResult } from '../services/crawler/openapiBuilder';
import { listAvailableDomainPacks } from '../domainPacks/registry';
import { DEFAULT_BRD_MATRIX_ROWS } from '../components/specs/specDefaults';
import { Step03NormativeSpecsWorkbench } from '../components/specs/Step03NormativeSpecsWorkbench';
import { getTranslation } from '../lib/i18n';
import {
  hasValidObservedEvidence,
  resolveEffectiveOrigin,
  sanitizeBusinessRuleKpi,
} from '../lib/businessRuleProvenance';

function buildMinimalCrawlWithoutEvidence(): BlindCrawlResult {
  const emptyMod: FeatureModuleSurface = {
    moduleId: 'MOD-01',
    moduleName: 'Commercial Pricing',
    routePath: '/pricing',
    fullUrl: 'https://portal.example.test/pricing',
    pageHeading: 'Pricing',
    hasDataTable: false,
    tableColumns: [],
    sampleRowData: [],
    searchFilterSelectors: [],
    formsAndModals: [],
    triggeredApis: [],
    observedAnomalies: [],
  };
  return {
    targetUrl: 'https://portal.example.test',
    appName: 'Portal Target',
    crawledAt: '2026-11-29T00:00:00.000Z',
    durationMs: 120,
    discoveredPages: ['/pricing'],
    discoveredForms: [],
    extractedApis: [],
    inferredBusinessRules: [],
    inferredValidationContracts: [],
    baselineSummary: '# [AUTONOMOUS ZERO-DOC DISCOVERY SUMMARY]',
    bpmnXml: '',
    databaseTables: [],
    domBindings: [],
    discoveredFeatureModules: [emptyMod],
  };
}

test('V3-08: without stakeholder notes AND without observed evidence -> 0 OBSERVED rules & all heuristics labeled TEMPLATE_HEURISTIC', () => {
  const crawl = buildMinimalCrawlWithoutEvidence();
  const compiled = synthesizeFullSdlcFromCrawl(crawl, '');

  const observedCount = compiled.brdMatrixRows.filter((r) => r.origin === 'OBSERVED').length;
  const stakeholderCount = compiled.brdMatrixRows.filter((r) => r.origin === 'STAKEHOLDER_SOURCE').length;
  const templateCount = compiled.brdMatrixRows.filter((r) => r.origin === 'TEMPLATE_HEURISTIC').length;

  assert.equal(observedCount, 0, `Expected 0 OBSERVED rules without empirical evidence, got ${observedCount}`);
  assert.equal(stakeholderCount, 0, 'Expected 0 STAKEHOLDER_SOURCE rules without MoM');
  assert.ok(templateCount >= 1, 'Expected heuristic/fallback rules labeled TEMPLATE_HEURISTIC');

  for (const row of compiled.brdMatrixRows) {
    assert.equal(row.origin, 'TEMPLATE_HEURISTIC');
    assert.equal(row.targetKpi, '—', `Template rule ${row.ruleId} must not fabricate a KPI`);
    assert.ok(
      !/^Domain Brain\b/i.test(row.sourceMoMLine),
      `Linked Source must never say Domain Brain, got "${row.sourceMoMLine}"`
    );
  }
});

test('V3-08: un-evidenced OBSERVED claims are downgraded to TEMPLATE_HEURISTIC with KPI cleared', () => {
  const fabricatedClaim: BlindCrawlResult = {
    ...buildMinimalCrawlWithoutEvidence(),
    inferredBusinessRules: [
      {
        ruleId: 'BR-FAKE',
        category: 'BUSINESS_LOGIC',
        statement: 'System SHALL process routes with zero downtime.',
        targetKpi: 'Availability SLA > 99.90%',
        sourceMoMLine: 'Domain Brain (Pricing: /pricing)',
        priority: 'HIGH',
        origin: 'OBSERVED',
      },
    ],
  };

  const compiled = synthesizeFullSdlcFromCrawl(fabricatedClaim, '');
  const fakeRow = compiled.brdMatrixRows.find((r) => r.ruleId === 'BR-FAKE');
  assert.ok(fakeRow, 'Rule row should remain in output list as downgraded heuristic');
  assert.equal(fakeRow?.origin, 'TEMPLATE_HEURISTIC');
  assert.equal(fakeRow?.targetKpi, '—');
  assert.ok(!/^Domain Brain\b/i.test(fakeRow?.sourceMoMLine || ''));
  assert.equal(resolveEffectiveOrigin(fakeRow!), 'TEMPLATE_HEURISTIC');
  assert.equal(sanitizeBusinessRuleKpi('100% Auth Gate Enforcement', 'OBSERVED'), '—');
});

test('V3-08: buildFactualCrawlResult attaches real evidenceRef (URL + selector + HAR id) for OBSERVED rules and never hardcodes KPIs', () => {
  const crawl = buildFactualCrawlResult({
    targetUrl: 'https://portal.example.test',
    finalUrl: 'https://portal.example.test/login',
    pageTitle: 'Portal Target',
    startTime: Date.now() - 100,
    scrapedInputs: [
      {
        name: 'password',
        id: 'password',
        type: 'password',
        placeholder: 'Password',
        required: true,
        selector: 'input[type="password"]',
        pagePath: '/login',
        moduleName: 'Sign In',
      },
    ],
    scrapedButtons: [
      {
        text: 'Masuk',
        selector: 'button[type="submit"]',
        type: 'submit',
        pagePath: '/login',
        moduleName: 'Sign In',
      },
    ],
    scrapedTabs: [],
    capturedNetwork: [
      {
        method: 'POST',
        url: 'https://portal.example.test/api/v1/auth/login',
        path: '/api/v1/auth/login',
        status: 200,
        latencyMs: 42,
        featureModule: 'Sign In',
      },
    ],
    discoveredJsChunks: [],
    discoveredJsApis: [],
    discoveredPages: ['/login'],
    discoveredForms: [
      {
        formId: 'login-form',
        action: '/api/v1/auth/login',
        method: 'POST',
        inputs: [
          { name: 'password', selector: 'input[type="password"]', type: 'password', required: true },
        ],
        submitSelector: 'button[type="submit"]',
      },
    ],
  });

  const observed = crawl.inferredBusinessRules.filter((r) => r.origin === 'OBSERVED');
  assert.ok(observed.length >= 1, 'Expected OBSERVED rules when selector + HAR response exist');
  for (const r of observed) {
    assert.equal(hasValidObservedEvidence(r.evidenceRef), true);
    assert.ok(r.sourceMoMLine.includes('URL: https://portal.example.test'), `Expected URL in Linked Source: ${r.sourceMoMLine}`);
    assert.ok(r.sourceMoMLine.includes('HAR: EP-01'), `Expected HAR id in Linked Source: ${r.sourceMoMLine}`);
    assert.equal(r.targetKpi, '—');
  }
});

test('V3-08: specialized domain packs live in src/domainPacks/*.json disabled by default and stay TEMPLATE_HEURISTIC when opted in', () => {
  const packs = listAvailableDomainPacks();
  assert.ok(packs.length >= 7, 'Expected all specialized domain packs registered');
  for (const pack of packs) {
    assert.equal(pack.enabledByDefault, false, `Pack ${pack.id} must be disabled by default`);
  }

  const routeMod: FeatureModuleSurface = {
    moduleId: 'MOD-LOG',
    moduleName: 'Master Tarif Rute Container 40ft',
    routePath: '/rates/route-pricing',
    fullUrl: 'https://portal.example.test/rates/route-pricing',
    pageHeading: 'Katalog Tarif Rute & Additional Cost',
    hasDataTable: true,
    tableColumns: ['Origin', 'Destination', 'Moda', 'SAT', 'Tarif'],
    sampleRowData: ['Jakarta', 'Surabaya', 'Trucking', 'SPOT', '12000000'],
    searchFilterSelectors: [],
    formsAndModals: [],
    triggeredApis: [],
    observedAnomalies: [],
  };

  // Default behavior (opt-in off): must NOT trigger specialized domain packs
  const defaultPattern = domainLogicBrainService.classifyDomain(routeMod);
  assert.equal(defaultPattern, 'ENTERPRISE_CRUD_WORKFLOW');

  // Opt-in behavior: explicitly enabling LOGISTICS_COMMERCIAL_PRICING triggers template pack
  const optedInPattern = domainLogicBrainService.classifyDomain(routeMod, {
    enabledDomainPacks: ['LOGISTICS_COMMERCIAL_PRICING'],
  });
  assert.equal(optedInPattern, 'LOGISTICS_COMMERCIAL_PRICING');

  const optedInIntel = domainLogicBrainService.inferDomainIntelligence(routeMod, {
    enabledDomainPacks: ['LOGISTICS_COMMERCIAL_PRICING'],
  });
  assert.ok(optedInIntel.inferredBusinessInvariants.length >= 1);
  for (const inv of optedInIntel.inferredBusinessInvariants) {
    assert.equal(inv.origin, 'TEMPLATE_HEURISTIC');
    assert.equal(inv.targetKpi, '—');
    assert.equal(inv.domainPackId, 'LOGISTICS_COMMERCIAL_PRICING');
    assert.ok(!/^Domain Brain\b/i.test(inv.templateSourceLabel));
  }
});

test('V3-08: targeted KPI string moved exclusively under src/domainPacks/ and starter defaults have unproven heuristic origin', () => {
  const srcRoot = path.join(process.cwd(), 'src');
  const needle = ['Duplicate Active', 'Tariff'].join(' ');
  const matchesOutsideDomainPacks: string[] = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx|json|js)$/.test(entry.name)) {
        const rel = path.relative(srcRoot, fullPath).replace(/\\/g, '/');
        if (rel.startsWith('domainPacks/')) continue;
        const content = fs.readFileSync(fullPath, 'utf8');
        if (content.includes(needle)) {
          matchesOutsideDomainPacks.push(rel);
        }
      }
    }
  };
  walk(srcRoot);
  assert.deepEqual(
    matchesOutsideDomainPacks,
    [],
    `Found "${needle}" outside src/domainPacks/: ${matchesOutsideDomainPacks.join(', ')}`
  );

  for (const row of DEFAULT_BRD_MATRIX_ROWS) {
    assert.equal(row.origin, 'TEMPLATE_HEURISTIC');
    assert.equal(row.targetKpi, '—');
  }
});

test('V3-08 UI: Step03NormativeSpecsWorkbench renders heuristic chip, domain pack toggle, and empty KPI', () => {
  const copy = getTranslation('id');
  const html = renderToStaticMarkup(
    React.createElement(Step03NormativeSpecsWorkbench, {
      locale: 'id',
      copy,
      activeWorkspace: { name: 'Portal Target' },
      currentTargetUrl: 'https://portal.example.test',
      compiledSdlcState: null,
      brdMatrixRows: DEFAULT_BRD_MATRIX_ROWS,
      validationRules: [],
      discoveryResult: {
        mode: 'MODE_C_STAGING',
        targetIdentifier: 'https://portal.example.test',
        branchOrDatabase: 'staging',
        discoveredAt: '2026-11-29T00:00:00.000Z',
        durationMs: 10,
        framework: 'Next.js',
        apiEndpoints: [],
        openApiSpec: {},
        databaseTables: [],
        domTraceability: [],
      },
      effectiveTargetAppName: 'Portal Target',
      rawMarkdownSpec: '# Draft',
      setRawMarkdownSpec: () => {},
      openInspectorForEntity: () => {},
      selectedEntityId: '',
      setActiveStep: () => {},
      setStep2SubTab: () => {},
      appendTerminalLog: () => {},
      enabledDomainPacks: [],
      onToggleDomainPacks: () => {},
    })
  );

  assert.ok(html.includes('Saran template (belum terbukti)'), 'Must render Indonesian unproven template chip');
  assert.ok(html.includes('Aktifkan paket domain'), 'Must render domain pack opt-in toggle');
  assert.ok(!html.includes('Domain Brain'), 'Must never render "Domain Brain" in Step 03 table');
});

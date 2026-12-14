import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import {
  curationStoreService,
  InvalidProjectSlugError,
  resolveSafeCurationPath,
} from '@/services/docs/curationStoreService';
import {
  buildAutoSeededPinsForModule,
  buildLocalizedModuleDraftCopy,
  computeModuleSourceFingerprint,
  mergeHumanCurationsIntoState,
} from '@/lib/curationMerge';
import { prepareCleanDocumentModel } from '@/services/docs/documentQualityGate';
import { modernDocumentExporter } from '@/services/modernDocumentExporter';
import { extractZipEntries } from '@/lib/xlsxReader';
import { GET as getCurationsRoute, POST as postCurationsRoute } from '@/app/api/workspace/curations/route';
import { buildFeatureModuleBlueprintSvgDataUrl, buildFeatureModuleWireframeEncodedSvgDataUrl } from '@/lib/featureModuleBlueprint';
import { TechnicalWriterCuratorStudio } from '@/components/docs/TechnicalWriterCuratorStudio';
import { ModuleScreenshot } from '@/components/shared/ModuleScreenshot';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { FeatureModuleSurface } from '@/types/sdlc';

function createBaseState(): CompiledSdlcState {
  const mod: FeatureModuleSurface = {
    moduleId: 'MOD-01',
    moduleName: 'Commercial Catalog',
    routePath: '/catalog',
    fullUrl: 'http://127.0.0.1:3000/catalog',
    pageHeading: 'Commercial Catalog',
    hasDataTable: true,
    tableColumns: ['Code', 'Route'],
    sampleRowData: ['CAT-01', 'Jakarta-Surabaya'],
    hasSearchOrFilter: true,
    searchFilterSelectors: ['#search-box'],
    toolbarButtons: ['Add Tariff'],
    datePickers: [],
    formsAndModals: [],
    subTabsCatalog: [],
    screenControlsCatalog: [
      {
        controlName: 'Add Tariff',
        controlType: 'PRIMARY_ACTION_BUTTON',
        screenLocation: 'Header Atas',
        availableOptionsOrSample: '[data-testid="add-tariff"]',
      },
    ],
    triggeredApis: [],
    observedAnomalies: [],
    customCalloutPins: [
      {
        calloutNumber: 1,
        label: 'Add Tariff',
        kind: 'BUTTON',
        xPercent: 80,
        yPercent: 20,
        summary: 'Creates a new tariff',
      },
      {
        calloutNumber: 2,
        label: 'Filter Bar',
        kind: 'FILTER',
        xPercent: 25,
        yPercent: 40,
        summary: 'Filters rows',
      },
    ],
  };

  return {
    appName: 'Freight Tariff Portal',
    targetUrl: 'http://127.0.0.1:3000',
    badgeText: '1 Module',
    rawMoMNotes: 'Feature: Tariff Portal',
    extractedEntities: [],
    brdMatrixRows: [
      {
        ruleId: 'BR-01',
        category: 'DOMAIN',
        statement: 'Auto-discovered tariff rule',
        targetKpi: '—',
        sourceMoMLine: 'Line 1',
        priority: 'HIGH',
        moduleName: 'Commercial Catalog',
      },
    ],
    validationRules: [],
    bpmnXml: '',
    rtmRows: [],
    discoveryResult: {
      apiEndpoints: [],
      databaseTables: [],
      domTraceabilityBindings: [],
      rawSource: '',
      executionMode: 'BLIND_URL',
    } as unknown as CompiledSdlcState['discoveryResult'],
    discoveredFeatureModules: [mod],
    gapAuditItems: [],
    gapAuditSummary: {
      totalChecked: 0,
      matchedCount: 0,
      discrepancyCount: 0,
      complianceRatePercent: null,
      criticalGaps: 0,
      highGaps: 0,
    } as unknown as CompiledSdlcState['gapAuditSummary'],
    playwrightSpecCode: '',
    k6ScriptCode: '',
    postmanCollectionJson: '',
    pipelineStages: [],
    executionTraces: [],
    tsdRows: [],
    tsdMarkdown: '',
    deconstructedArchitecture: undefined as unknown as CompiledSdlcState['deconstructedArchitecture'],
    architectureBlueprintMarkdown: '',
    deepUnpackResult: undefined as unknown as CompiledSdlcState['deepUnpackResult'],
    owaspDastSummary: undefined as unknown as CompiledSdlcState['owaspDastSummary'],
    complianceAssessment: undefined as unknown as CompiledSdlcState['complianceAssessment'],
    reverseDfdResult: undefined as unknown as CompiledSdlcState['reverseDfdResult'],
    isoRiskSummary: undefined as unknown as CompiledSdlcState['isoRiskSummary'],
    smtVerificationSummary: undefined as unknown as CompiledSdlcState['smtVerificationSummary'],
    delphiConsensusSummary: undefined as unknown as CompiledSdlcState['delphiConsensusSummary'],
    knowledgeGraphSummary: undefined as unknown as CompiledSdlcState['knowledgeGraphSummary'],
  };
}

test('P2-01 (1): HUMAN_VERIFIED curation locks survive re-crawl, detect source drift, hide filtered pins, and revert cleanly', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-curations-'));
  try {
    const baseState = createBaseState();
    const initialFp = computeModuleSourceFingerprint(baseState.discoveredFeatureModules![0]);

    curationStoreService.saveCorporateMetadata(
      'freight-portal',
      {
        companyName: 'PT Pancaran Samudera Logistics',
        documentCode: 'DOC-PSL-STD-009',
        department: 'Commercial Engineering',
        author: 'Siti Rahma',
        reviewer: 'Budi Santoso',
        approver: 'Hendra Wijaya',
      },
      tmpRoot
    );

    curationStoreService.upsertOverride(
      'freight-portal',
      {
        moduleId: 'MOD-01',
        entityKey: 'MOD-01',
        field: 'title',
        value: 'Tariff Master & Commercial Rate Card (Verified)',
        verifiedBy: 'Siti Rahma',
        sourceFingerprint: initialFp,
      },
      tmpRoot
    );
    curationStoreService.upsertOverride(
      'freight-portal',
      {
        moduleId: 'MOD-01',
        entityKey: 'MOD-01',
        field: 'narrative',
        value: 'Official human-verified operational manual narrative for Commercial Tariff desk.',
        verifiedBy: 'Siti Rahma',
        sourceFingerprint: initialFp,
      },
      tmpRoot
    );
    curationStoreService.upsertOverride(
      'freight-portal',
      {
        moduleId: 'MOD-01',
        entityKey: 'BR-01',
        field: 'businessRule',
        value: 'Tariffs SHALL be approved by Commercial Manager before activation.',
        verifiedBy: 'Siti Rahma',
        sourceFingerprint: initialFp,
      },
      tmpRoot
    );
    const savedBundle = curationStoreService.upsertOverride(
      'freight-portal',
      {
        moduleId: 'MOD-01',
        entityKey: 'PIN-MOD-01',
        field: 'calloutPins',
        value: [
          {
            calloutNumber: 1,
            label: 'Create Approved Tariff',
            kind: 'BUTTON',
            xPercent: 64.5,
            yPercent: 31.2,
            summary: 'Moved pin',
            hidden: false,
          },
          {
            calloutNumber: 2,
            label: 'Obsolete Filter',
            kind: 'FILTER',
            xPercent: 25,
            yPercent: 40,
            hidden: true,
          },
        ],
        verifiedBy: 'Siti Rahma',
        sourceFingerprint: initialFp,
      },
      tmpRoot
    );

    // Simulate fresh re-crawl overwriting module copy and adding a new button (triggers drift detection)
    const freshCrawl = createBaseState();
    freshCrawl.discoveredFeatureModules![0].moduleName = 'Overwritten Auto Title';
    freshCrawl.discoveredFeatureModules![0].toolbarButtons = ['Add Tariff', 'New Recrawl Action'];
    freshCrawl.brdMatrixRows[0].statement = 'Overwritten BRD statement';

    const merged = curationStoreService.applySavedCurationsToState('freight-portal', freshCrawl, tmpRoot);

    assert.equal(
      merged.discoveredFeatureModules![0].moduleName,
      'Tariff Master & Commercial Rate Card (Verified)',
      'HUMAN_VERIFIED module title must survive re-crawl'
    );
    assert.equal(
      (merged.discoveredFeatureModules![0] as { humanPlainSummary?: string }).humanPlainSummary,
      'Official human-verified operational manual narrative for Commercial Tariff desk.',
      'HUMAN_VERIFIED narrative must survive re-crawl'
    );
    assert.equal(merged.discoveredFeatureModules![0].curationProvenance, 'HUMAN_VERIFIED');
    assert.equal(merged.discoveredFeatureModules![0].sourceDriftDetected, true, 'Changed toolbar button must flag drift');
    assert.equal(merged.discoveredFeatureModules![0].customCalloutPins?.length, 1, 'Hidden pin must be omitted from exported calloutPins');
    assert.equal(merged.discoveredFeatureModules![0].customCalloutPins?.[0].xPercent, 64.5);
    assert.equal(
      merged.brdMatrixRows[0].statement,
      'Tariffs SHALL be approved by Commercial Manager before activation.',
      'HUMAN_VERIFIED BRD rule must survive re-crawl'
    );
    assert.equal(merged.corporateDocMetadata?.documentCode, 'DOC-PSL-STD-009');
    assert.equal(savedBundle.overrides.length, 4);

    // Document Quality Gate records humanVerifiedCount cleanly
    const cleanRes = prepareCleanDocumentModel(merged, 'en');
    assert.ok(cleanRes.humanVerifiedCount >= 2, 'Quality gate must count HUMAN_VERIFIED modules/rules');

    // Revert override cleans lock
    const afterDelete = curationStoreService.deleteOverride('freight-portal', { moduleId: 'MOD-01' }, tmpRoot);
    assert.equal(afterDelete.overrides.length, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('P2-01 (2): Path traversal rejection on curations store/API and Corporate Metadata + HUMAN_VERIFIED in DOCX export', async () => {
  assert.throws(() => resolveSafeCurationPath('../../etc/passwd'), InvalidProjectSlugError);
  assert.throws(() => resolveSafeCurationPath('proj%2e%2e/secret'), InvalidProjectSlugError);

  const badGetReq = new NextRequest('http://127.0.0.1:3000/api/workspace/curations?projectId=../../etc');
  const badGetRes = await getCurationsRoute(badGetReq);
  assert.equal(badGetRes.status, 400);

  const spoofedPostReq = new NextRequest('http://127.0.0.1:3000/api/workspace/curations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ projectId: 'demo', corporateMetadata: { companyName: 'Evil' } }),
  });
  const spoofedPostRes = await postCurationsRoute(spoofedPostReq);
  assert.equal(spoofedPostRes.status, 403);

  // Verify DOCX contains Corporate Header & HUMAN_VERIFIED badge inside valid ZIP (PK\x03\x04)
  const state = createBaseState();
  const curated = mergeHumanCurationsIntoState(state, {
    projectId: 'freight-portal',
    updatedAt: new Date().toISOString(),
    corporateMetadata: {
      companyName: 'PT Pancaran Samudera Logistics',
      documentCode: 'DOC-PSL-STD-009',
      department: 'Commercial Systems',
      author: 'Siti Rahma',
      reviewer: 'Budi Santoso',
      approver: 'Hendra Wijaya',
    },
    overrides: [
      {
        projectId: 'freight-portal',
        moduleId: 'MOD-01',
        entityKey: 'MOD-01',
        field: 'narrative',
        value: 'Human verified DOCX prose for Commercial Catalog.',
        verifiedBy: 'Siti Rahma',
        verifiedAt: new Date().toISOString(),
        provenance: 'HUMAN_VERIFIED',
      },
    ],
  });

  const docxBuf = await modernDocumentExporter.generateNativeDocxBuffer(curated, null, 'en');
  assert.equal(docxBuf[0], 0x50);
  assert.equal(docxBuf[1], 0x4b);
  assert.equal(docxBuf[2], 0x03);
  assert.equal(docxBuf[3], 0x04);

  const zipFiles = extractZipEntries(docxBuf);
  const docXml = new TextDecoder().decode(zipFiles.get('word/document.xml'));
  const hdrXml = new TextDecoder().decode(zipFiles.get('word/header1.xml') || new Uint8Array());

  assert.ok(docXml.includes('PT Pancaran Samudera Logistics'), 'DOCX body must render Corporate Company Name');
  assert.ok(docXml.includes('DOC-PSL-STD-009'), 'DOCX body must render Corporate Document Code');
  assert.ok(docXml.includes('HUMAN_VERIFIED'), 'DOCX Book 1 must mark curated module as HUMAN_VERIFIED');
  assert.ok(docXml.includes('Human verified DOCX prose for Commercial Catalog.'), 'DOCX must render curated prose');
  assert.ok(hdrXml.includes('DOC-PSL-STD-009'), 'DOCX Word header must render Corporate Document Code');
});

test('P2-POLISH (Step 03): Wireframe SVG fallback escaping, auto-seeded Pin Studio (+Add/Delete), prefilled EN/ID drafts & zero ID leak in EN', () => {
  const emptySurfaceState = createBaseState();
  const baseMod = emptySurfaceState.discoveredFeatureModules![0];

  // 1. XML safety of blueprint SVG when table/cards are absent (no raw & breaking <img>)
  const modWithoutCardsOrTable: FeatureModuleSurface = {
    ...baseMod,
    tableColumns: [],
    sampleRows: [],
    cardItems: [],
    customCalloutPins: [],
  };
  const b64SvgUrl = buildFeatureModuleBlueprintSvgDataUrl(modWithoutCardsOrTable);
  assert.ok(b64SvgUrl.startsWith('data:image/svg+xml;base64,'));
  const decodedXml = Buffer.from(b64SvgUrl.replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');
  assert.ok(!/LIVE WORKSPACE SURFACE & INTERACTIVE/.test(decodedXml), 'Blueprint SVG must XML-escape & as &amp;');
  assert.ok(decodedXml.includes('LIVE WORKSPACE SURFACE &amp; INTERACTIVE CONTROLS READY'));

  const encodedSvgUrl = buildFeatureModuleWireframeEncodedSvgDataUrl(modWithoutCardsOrTable);
  assert.ok(encodedSvgUrl.startsWith('data:image/svg+xml;charset=utf-8,'));

  // 2. ModuleScreenshot falls back to valid blueprint SVG without empty src
  const msHtml = renderToStaticMarkup(
    React.createElement(ModuleScreenshot, {
      src: '',
      blueprintDataUrl: encodedSvgUrl,
      alt: 'Commercial Catalog',
      showSourceBadge: true,
    })
  );
  assert.ok(msHtml.includes('data:image/svg+xml;charset=utf-8,'));
  assert.ok(!msHtml.includes('src=""'));

  // 3. Auto-seed pins when module has screenControlsCatalog but zero customCalloutPins
  const autoPins = buildAutoSeededPinsForModule(modWithoutCardsOrTable, undefined, 'en');
  assert.ok(autoPins.length >= 1, 'Pin Studio must auto-seed pins from harvested controls');
  assert.equal(autoPins[0].label, 'Add Tariff');

  // 4. EN prefill regenerates clean English copy even if underlying Indonesian draft text exists
  const enDraft = buildLocalizedModuleDraftCopy({
    mod: {
      ...modWithoutCardsOrTable,
      curationPrerequisites: 'Gunakan menu ini saat menyusun penawaran harga baru ke klien.',
    },
    manual: {
      moduleId: 'MOD-01',
      moduleName: 'Commercial Catalog',
      routePath: '/catalog',
      locale: 'id',
      section1_OverviewAndPurpose: {
        heading: '1. Tujuan',
        purposeSummary: 'Halaman "Commercial Catalog" berfungsi sebagai pusat tarif.',
        targetUsers: 'Tim Sales',
        displayedBusinessData: 'Tabel data',
        whenToUse: 'Gunakan setiap kali membuat penawaran.',
      },
    } as unknown as Parameters<typeof buildLocalizedModuleDraftCopy>[0]['manual'],
    brdRows: emptySurfaceState.brdMatrixRows,
    locale: 'en',
  });
  assert.ok(enDraft.narrative.length > 20);
  assert.ok(enDraft.prerequisites.length > 20);
  assert.ok(enDraft.buttonDescription.length > 20);
  assert.ok(!/\b(Halaman|Gunakan|berfungsi|Pengguna)\b/.test(enDraft.narrative), `Narrative leaked ID: ${enDraft.narrative}`);
  assert.ok(!/\b(Gunakan|Pengguna|saat menyusun)\b/.test(enDraft.prerequisites), `Prerequisites leaked ID: ${enDraft.prerequisites}`);

  // 5. Render Curator Studio markup and assert proportional canvas + Add Pin + Business Rule rows=3
  const studioHtml = renderToStaticMarkup(
    React.createElement(TechnicalWriterCuratorStudio, {
      isOpen: true,
      onClose: () => {},
      projectId: 'freight-portal',
      compiledState: emptySurfaceState,
      onStateCurated: () => {},
    })
  );
  assert.ok(studioHtml.includes('data-testid="curator-add-pin-btn"'));
  assert.ok(studioHtml.includes('data-testid="curator-spread-pins-btn"'));
  assert.ok(studioHtml.includes('data-testid="curator-progress-badge"'));
  assert.ok(studioHtml.includes('0/1'));
  assert.ok(studioHtml.includes('data-testid="curator-pin-list"'));
  assert.ok(studioHtml.includes('aspect-[16/10] max-h-[280px]'));
  assert.ok(studioHtml.includes('rows="3"'));
  assert.ok(!studioHtml.includes('Tutup Studio'), 'EN studio must not leak Indonesian copy');
  assert.ok(!studioHtml.includes('Rapikan Pin'), 'EN studio must not leak Indonesian copy');
});

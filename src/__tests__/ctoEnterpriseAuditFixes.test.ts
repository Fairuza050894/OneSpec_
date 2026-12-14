import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { POST as postCiGate } from '@/app/api/sdlc/ci-gate/route';
import { POST as postQualityAudit } from '@/app/api/quality/audit/route';
import { WorkspaceVaultService } from '@/services/workspaceVaultService';
import { enterpriseQualityFacade } from '@/services/enterpriseQualityFacade';
import { modernDocumentExporter } from '@/services/modernDocumentExporter';
import { extractZipEntries } from '@/lib/xlsxReader';
import { parseCliArguments, runCliAudit } from '../../scripts/onespec-cli';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';

function buildMinimalState(overrides: Partial<CompiledSdlcState> = {}): CompiledSdlcState {
  return {
    appName: 'CTO Audit Verification App',
    targetUrl: 'http://127.0.0.1:4100',
    badgeText: '2 Modules',
    rawMoMNotes: 'Stakeholder requirement: Order & Invoice modules.',
    extractedEntities: [],
    brdMatrixRows: [
      {
        ruleId: 'BR-01',
        category: 'DOMAIN',
        statement: 'Orders MUST validate customer ID',
        targetKpi: '100%',
        sourceMoMLine: 'Line 1',
        priority: 'HIGH',
        moduleName: 'Orders',
      },
    ],
    validationRules: [],
    bpmnXml: '',
    rtmRows: [
      {
        tcId: 'TC-01',
        reqId: 'BR-01',
        moduleName: 'Orders',
        title: 'Create order',
        testSteps: ['Open /orders', 'Submit order'],
        expectedResult: 'Order created',
        executionVerdict: 'NOT_RUN',
        provenance: 'NOT_RUN',
      },
      {
        tcId: 'TC-02',
        reqId: 'BR-01',
        moduleName: 'Invoices',
        title: 'Export invoice',
        testSteps: ['Open /invoices', 'Click download'],
        expectedResult: 'Invoice downloaded',
        executionVerdict: 'NOT_RUN',
        provenance: 'NOT_RUN',
      },
    ] as unknown as CompiledSdlcState['rtmRows'],
    discoveryResult: {
      apiEndpoints: [{ method: 'GET', path: '/api/orders', status: 200 }],
      databaseTables: [{ tableName: 'orders', primaryKeys: ['id'], columns: [] }],
      domTraceabilityBindings: [],
      rawSource: '',
      executionMode: 'BLIND_URL',
    } as unknown as CompiledSdlcState['discoveryResult'],
    discoveredFeatureModules: [
      {
        moduleId: 'MOD-01',
        moduleName: 'Orders',
        routePath: '/orders',
        fullUrl: 'http://127.0.0.1:4100/orders',
        pageHeading: 'Orders',
        hasDataTable: true,
        tableColumns: ['Order ID'],
        sampleRowData: ['ORD-1'],
        hasSearchOrFilter: false,
        searchFilterSelectors: [],
        toolbarButtons: ['Create'],
        datePickers: [],
        formsAndModals: [],
        subTabsCatalog: [],
        screenControlsCatalog: [
          {
            controlName: 'Create',
            controlType: 'PRIMARY_ACTION_BUTTON',
            screenLocation: 'Toolbar',
            availableOptionsOrSample: '#create-btn',
          },
        ],
        triggeredApis: [],
        observedAnomalies: [],
        curationProvenance: 'HUMAN_VERIFIED',
        curationVerifiedBy: 'Lead Technical Writer',
      },
      {
        moduleId: 'MOD-02',
        moduleName: 'Invoices',
        routePath: '/invoices',
        fullUrl: 'http://127.0.0.1:4100/invoices',
        pageHeading: 'Invoices',
        hasDataTable: true,
        tableColumns: ['Invoice ID'],
        sampleRowData: ['INV-1'],
        hasSearchOrFilter: false,
        searchFilterSelectors: [],
        toolbarButtons: ['Download'],
        datePickers: [],
        formsAndModals: [],
        subTabsCatalog: [],
        screenControlsCatalog: [
          {
            controlName: 'Download',
            controlType: 'PRIMARY_ACTION_BUTTON',
            screenLocation: 'Toolbar',
            availableOptionsOrSample: '#dl-btn',
          },
        ],
        triggeredApis: [],
        observedAnomalies: [],
        curationProvenance: 'HUMAN_VERIFIED',
        curationVerifiedBy: 'Lead Technical Writer',
      },
    ],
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
    ...overrides,
  } as CompiledSdlcState;
}

test('CTO Audit Fix 1: NOT_RUN tests, partial BRD coverage, and unexecuted DAST never produce false-green CI gates or 100% vault passRate', async () => {
  const unexecutedState = buildMinimalState();
  const vaultMetrics = WorkspaceVaultService.getInstance().extractMetricsFromState(unexecutedState);
  assert.equal(vaultMetrics.totalTests, 2);
  assert.equal(vaultMetrics.passedTests, 0, 'NOT_RUN rows must NOT count as PASSED');
  assert.equal(vaultMetrics.passRatePercent, 0, 'NOT_RUN suite must report 0% passRate, never 100%');

  const res = await postCiGate(
    new NextRequest('http://localhost:3000/api/sdlc/ci-gate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ compiledState: unexecutedState }),
    })
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    releaseDecision: string;
    exitCode: number;
    gates: {
      iso29148_RequirementsParity: { status: string; score: number };
      iso29119_QaPassRate: { status: string; score: number; evidence: string };
      owasp2023_ZeroCriticalVulnerabilities: { status: string; score: number; evidence: string };
    };
  };

  assert.equal(body.releaseDecision, 'BLOCKED_BY_QUALITY_GATE');
  assert.equal(body.exitCode, 1);
  assert.equal(body.gates.iso29148_RequirementsParity.status, 'FAIL', '1 BRD row for 2 modules must FAIL parity');
  assert.equal(body.gates.iso29148_RequirementsParity.score, 50);
  assert.equal(body.gates.iso29119_QaPassRate.status, 'FAIL', 'NOT_RUN QA must FAIL');
  assert.equal(body.gates.iso29119_QaPassRate.score, 0);
  assert.match(body.gates.iso29119_QaPassRate.evidence, /NOT_RUN/);
  assert.equal(body.gates.owasp2023_ZeroCriticalVulnerabilities.status, 'FAIL', 'Missing DAST must FAIL');
  assert.equal(body.gates.owasp2023_ZeroCriticalVulnerabilities.score, 0);
  assert.match(body.gates.owasp2023_ZeroCriticalVulnerabilities.evidence, /DAST NOT_RUN/);
});

test('CTO Audit Fix 2: Unified Repo Quality Audit includes tests, dependency graph, security adapters, CycloneDX 1.5 SBOM, and path-confined POST /api/quality/audit', async () => {
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-cto-repo-'));
  try {
    fs.writeFileSync(
      path.join(tmpRepo, 'package.json'),
      JSON.stringify({
        name: 'mini-cto-app',
        version: '1.0.0',
        dependencies: { zod: '^3.23.0', express: '^4.19.0' },
        scripts: { test: 'node -e "process.exit(0)"' },
      }),
      'utf8'
    );
    fs.mkdirSync(path.join(tmpRepo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpRepo, 'src', 'b.ts'), 'export const B = 1;\n', 'utf8');
    fs.writeFileSync(path.join(tmpRepo, 'src', 'a.ts'), "import { B } from './b';\nexport const A = B + 1;\n", 'utf8');

    const report = await enterpriseQualityFacade.runUnifiedRepoQualityAudit(tmpRepo, {
      skipSecurityTools: false,
    });
    assert.equal(report.testRun.provenance, 'MEASURED_REPO_TESTS');
    assert.equal(report.testRun.status, 'COMPLETED');
    assert.equal(report.dependencyGraph.edges.length, 1);
    assert.equal(report.security.sbom?.status, 'COMPLETED');
    assert.equal(report.security.sbom?.format, 'CycloneDX-1.5');
    assert.equal(report.security.sbom?.componentsCount, 2);
    assert.ok(report.security.sast && report.security.secrets && report.security.sca);

    // Path traversal / out-of-workspace rejection on POST /api/quality/audit
    const blockedRes = await postQualityAudit(
      new NextRequest('http://localhost:3000/api/quality/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoDir: tmpRepo, skipProjectTests: true, skipSecurityTools: true }),
      })
    );
    assert.equal(blockedRes.status, 403, 'Out-of-workspace directory must be rejected with HTTP 403');

    // Allowed workspace subdirectory succeeds
    const okRes = await postQualityAudit(
      new NextRequest('http://localhost:3000/api/quality/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoDir: path.join(process.cwd(), 'benchmarks', 'fixtures', 'api-service'),
          skipProjectTests: true,
          skipSecurityTools: true,
        }),
      })
    );
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as { success: boolean; repoQuality: { dependencyGraph: { nodes: string[] } } };
    assert.equal(okJson.success, true);
    assert.ok(okJson.repoQuality.dependencyGraph.nodes.length >= 1);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test('CTO Audit Fix 3: Native DOCX export embeds W-10 ISO Document Review Ledger, SHA-256 section seals, and W-13 out-of-scope declaration', async () => {
  const state = buildMinimalState();
  const docxBuf = await modernDocumentExporter.generateNativeDocxBuffer(state, null, 'en');
  const zipFiles = extractZipEntries(docxBuf);
  const docXml = new TextDecoder().decode(zipFiles.get('word/document.xml'));

  assert.ok(docXml.includes('BOOK-1-MANUAL'), 'DOCX must include BOOK-1-MANUAL in ISO review ledger');
  assert.ok(docXml.includes('BOOK-4-VERIFICATION'), 'DOCX must include BOOK-4-VERIFICATION in ISO review ledger');
  assert.ok(docXml.includes('REVIEWED'), 'Fully HUMAN_VERIFIED Book 1 must transition to REVIEWED');
  assert.ok(docXml.includes('DRAFT'), 'Uncurated books must honestly remain DRAFT');
  assert.ok(docXml.includes('Desktop/Mobile Native Applications: Out of Scope'), 'DOCX must explicitly declare Desktop/Mobile out-of-scope (W-13)');
});

test('CTO Audit Fix 4: Headless CLI supports --repo-quality flag and emits repo-quality.json', async () => {
  const parsed = parseCliArguments(['--repo', '.', '--repo-quality']);
  assert.equal(parsed.repoQuality, true);

  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-cto-cli-'));
  const outDir = path.join(tmpRepo, 'out');
  try {
    fs.writeFileSync(
      path.join(tmpRepo, 'package.json'),
      JSON.stringify({ name: 'cli-mini', version: '1.0.0', dependencies: { zod: '^3.23.0' } }),
      'utf8'
    );
    fs.mkdirSync(path.join(tmpRepo, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRepo, 'src', 'routes.ts'),
      "import express from 'express';\nconst r = express.Router();\nr.get('/health', (_q, s) => s.json({ ok: true }));\nexport default r;\n",
      'utf8'
    );

    const res = await runCliAudit(['--repo', tmpRepo, '--out', outDir, '--repo-quality']);
    assert.ok(res.repoQualityPath && fs.existsSync(res.repoQualityPath), 'repo-quality.json must be written');
    assert.match(res.summaryMarkdown, /Repository Quality, Dependency Graph & SBOM/);
    const written = JSON.parse(fs.readFileSync(res.repoQualityPath!, 'utf8')) as {
      security: { sbom?: { format?: string; componentsCount?: number } };
    };
    assert.equal(written.security.sbom?.format, 'CycloneDX-1.5');
    assert.equal(written.security.sbom?.componentsCount, 1);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

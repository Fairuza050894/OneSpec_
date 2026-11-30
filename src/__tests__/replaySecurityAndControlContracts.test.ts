/**
 * ONESPEC V3-10 & V3-14 — Replay/Mirror Security, Replay Provenance & Control Contract/BPMN Fixes
 *
 * Verifies:
 * V3-10 (F3-16, F3-20, F3-21):
 * 1. Zero unguarded raw `fetch(` in `deepSpaHarvester.ts` and `architectureDeconstructor.ts`;
 *    generated SDK injects `guardedFetch` blocking metadata/cross-origin hosts.
 * 2. Sandbox mirror binds exclusively to `127.0.0.1`, POST actions are origin-protected,
 *    and invalid/traversal slugs (`../`, `%2e`, `%2f`, `\0`) are rejected before filesystem reads.
 * 3. `GET /api/replay/x/..%2f..%2fetc/passwd` returns HTTP 400 (within 400/404), never 200 or escaping REPLAYS_DIR.
 * 4. Replay/mirror provenance: runner tags all results with `provenance: 'REPLAY'`,
 *    EvidenceChip renders `'Replay'`, banner text `'Mode Replay: bukan sistem langsung'` is present,
 *    and Release Gate never emits `'PRODUCTION_GO'` (caps at `'CONDITIONAL_GO'`).
 *
 * V3-14 (F3-12):
 * 5. `Catalog-Search-Input` classifies as `SEARCHBOX` and receives string sample (`'Query Data'`), never `10`.
 *    `PAGINATION_LIMIT` uses real option (e.g. `10`), and boundaries carry explicit `N`/`N+1` tags separate from valid values.
 * 6. `deduplicateControlInvariants`, `domainLogicBrainService`, and `sdlcCompiler` collapse duplicate
 *    `(controlKind, name, constraint)` controls into 1 invariant annotated with `×2` / `×4`.
 * 7. `CamundaBpmnViewer.tsx` applies `fit-viewport` without horizontal clipping override (`overflow-hidden`, `max-w-full`)
 *    and enforces labels/badges `>= 11px` across shapes, labels, SVG text, and flow pills.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { StudioLocaleProvider, EN_COPY, ID_COPY } from '../lib/i18n';
import { EvidenceChip } from '../components/ui/EvidenceChip';
import { GateBanner } from '../components/ui/GateBanner';
import { evaluateReleaseGate } from '../lib/releaseGate';
import { migrateLegacyProvenance } from '../types/provenance';
import {
  determineControlKind,
  getSampleValueForControl,
} from '../lib/controlClassifier';
import {
  domainLogicBrainService,
  deduplicateControlInvariants,
} from '../services/domainLogicBrainService';
import { synthesizeFullSdlcFromCrawl } from '../services/sdlcCompiler';
import { GET as replayCatchAllGet } from '../app/api/replay/[projectSlug]/[...path]/route';
import { GET as replayRootGet } from '../app/api/replay/[projectSlug]/route';
import { POST as sandboxMirrorPost } from '../app/api/sandbox/mirror/route';
import { POST as runnerExecutePost } from '../app/api/runner/execute/route';
import { middleware as apiMiddleware } from '../middleware';
import {
  SandboxMirrorManager,
  SandboxMirrorServer,
} from '../services/sandbox/sandboxMirrorServer';
import { assertSafeSandboxSlug } from '../services/crawler/sandboxSnapshotRecorder';
import {
  assertSafeReplayRequest,
  getReplayFilePath,
  recordReplayBundle,
} from '../services/crawler/replayRecorder';
import { architectureDeconstructorService } from '../services/architectureDeconstructor';

test('V3-10.1: Zero raw fetch( in deepSpaHarvester & architectureDeconstructor + SDK SSRF guard', async () => {
  const harvesterPath = path.resolve(process.cwd(), 'src/services/deepSpaHarvester.ts');
  const deconstructorPath = path.resolve(process.cwd(), 'src/services/architectureDeconstructor.ts');
  const harvesterCode = fs.readFileSync(harvesterPath, 'utf-8');
  const deconstructorCode = fs.readFileSync(deconstructorPath, 'utf-8');

  assert.equal(/\bfetch\(/.test(harvesterCode), false, 'deepSpaHarvester.ts must not contain raw fetch(');
  assert.ok(harvesterCode.includes('guardedFetch('), 'deepSpaHarvester.ts must use guardedFetch(');
  assert.equal(/\bfetch\(/.test(deconstructorCode), false, 'architectureDeconstructor.ts must not contain raw fetch(');
  assert.ok(deconstructorCode.includes('this.guardedFetch('), 'architectureDeconstructor.ts SDK must invoke this.guardedFetch(');

  const arch = architectureDeconstructorService.deconstruct({
    appName: 'Enterprise',
    targetUrl: 'https://api.example.com',
    apiEndpoints: [
      {
        id: 'API-01',
        method: 'GET',
        path: '/api/v1/items',
        controllerPath: 'unknown (black-box)',
        lineNumber: 0,
        summary: 'List items',
        linkedTestCaseIds: [],
        linkedRequirementId: 'REQ-01',
      },
    ],
    databaseTables: [],
    domBindings: [],
    validationRules: [],
    businessRules: [],
  });
  const sdkCode = architectureDeconstructorService.generateTypeScriptIntegrationSdk(arch);
  assert.ok(sdkCode.includes('169.254.169.254'), 'Generated SDK must block cloud metadata SSRF targets');
  assert.ok(sdkCode.includes("redirect: 'manual'"), 'Generated SDK must prevent automatic SSRF redirects');
});

test('V3-10.2: Replay route & sandbox mirror reject path traversal (including %2e/%2f) with 400 and stay confined', async () => {
  const traversalUrl = 'http://localhost:3000/api/replay/x/..%2f..%2fetc/passwd';
  const mwReq = new NextRequest(traversalUrl, { method: 'GET' });
  const mwRes = apiMiddleware(mwReq);
  assert.equal(mwRes.status, 400, 'API middleware must reject traversal before Next.js rewrites');

  const req = new NextRequest(traversalUrl, { method: 'GET' });
  const res = await replayCatchAllGet(req, {
    params: Promise.resolve({
      projectSlug: 'x',
      path: ['..%2f..%2fetc', 'passwd'],
    }),
  });
  assert.ok(res.status === 400 || res.status === 404, `Expected 400 or 404, got ${res.status}`);
  assert.equal(res.status, 400, 'Encoded traversal /api/replay/x/..%2f..%2fetc/passwd must be rejected with HTTP 400');

  const rootTraversalReq = new NextRequest('http://localhost:3000/api/replay/..%2fetc', { method: 'GET' });
  const rootTraversalRes = await replayRootGet(rootTraversalReq, {
    params: Promise.resolve({ projectSlug: '..%2fetc' }),
  });
  assert.equal(rootTraversalRes.status, 400);

  const safeCheck = assertSafeReplayRequest('demo-app', ['api', 'v1', 'items'], 'http://localhost:3000/api/replay/demo-app/api/v1/items');
  assert.equal(safeCheck.valid, true);

  assert.throws(() => getReplayFilePath('../etc'), /traversal rejected/i);
  assert.throws(() => assertSafeSandboxSlug('..%2f..%2fetc'), /traversal|Invalid/i);

  const middlewareCode = fs.readFileSync(path.resolve(process.cwd(), 'src/middleware.ts'), 'utf-8');
  assert.ok(middlewareCode.includes("matcher: ['/api/:path*']"), 'Middleware must protect all mutating /api routes');

  const manager = SandboxMirrorManager.getInstance();
  await assert.rejects(() => manager.startMirror('../escape'), /Invalid|traversal/i);

  const unauthMirrorReq = new NextRequest('http://localhost:3000/api/sandbox/mirror', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'start', projectSlug: 'valid-slug' }),
  });
  const unauthMirrorRes = await sandboxMirrorPost(unauthMirrorReq);
  assert.equal(unauthMirrorRes.status, 403, 'Mirror POST without internal Origin/token must be rejected with 403');

  const badMirrorReq = new NextRequest('http://localhost:3000/api/sandbox/mirror', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost:3000',
    },
    body: JSON.stringify({ action: 'start', projectSlug: '..%2fsecret' }),
  });
  const badMirrorRes = await sandboxMirrorPost(badMirrorReq);
  assert.equal(badMirrorRes.status, 400);

  const tmpSandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-mirror-sec-'));
  try {
    const mirror = new SandboxMirrorServer(
      'sec-test',
      {
        projectSlug: 'sec-test',
        recordedOrigin: 'https://staging.example.com',
        recordedApiOrigins: [],
        recordedAt: new Date().toISOString(),
        assetCount: 0,
        apiCount: 0,
        routeCount: 0,
        provenance: 'OFFLINE_SANDBOX_MIRROR',
        assets: {},
        routes: {},
      },
      [],
      tmpSandboxDir,
      null
    );
    const mirrorTraversalRes = await mirror.simulateRequest({ url: '/..%2f..%2fetc/passwd' });
    assert.equal(mirrorTraversalRes.status, 400);

    const serverSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/sandbox/sandboxMirrorServer.ts'),
      'utf-8'
    );
    assert.ok(
      serverSource.includes("srv.listen(desiredPort, '127.0.0.1'") &&
        !serverSource.includes("'0.0.0.0'"),
      'Sandbox mirror must bind exclusively to 127.0.0.1'
    );
  } finally {
    fs.rmSync(tmpSandboxDir, { recursive: true, force: true });
  }
});

test('V3-10.3: Replay provenance ("REPLAY"), EvidenceChip, banner & PRODUCTION_GO gate ceiling', async () => {
  assert.equal(migrateLegacyProvenance('REPLAY'), 'REPLAY');

  const replayRows = [
    {
      verdict: 'PASSED' as const,
      assertionLevel: 'FUNCTIONAL' as const,
      executionPriorityTier: 'P0_CRITICAL_SMOKE' as const,
      provenance: 'REPLAY' as const,
    },
  ];
  assert.equal(
    evaluateReleaseGate(replayRows),
    'CONDITIONAL_GO',
    'REPLAY test results must never unlock PRODUCTION_GO'
  );
  assert.equal(
    evaluateReleaseGate(
      [{ verdict: 'PASSED', assertionLevel: 'FUNCTIONAL' }],
      { isReplayOrMirror: true }
    ),
    'CONDITIONAL_GO'
  );

  // Chip 'Replay' and banner copy 'Mode Replay: bukan sistem langsung'
  const chipHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(EvidenceChip, { provenance: 'REPLAY' })
    )
  );
  assert.ok(chipHtml.includes('>Replay<'), `EvidenceChip must render 'Replay' label, got: ${chipHtml}`);
  assert.equal(EN_COPY.step07.replayModeBanner, 'Mode Replay: bukan sistem langsung');
  assert.equal(ID_COPY.step07.replayModeBanner, 'Mode Replay: bukan sistem langsung');

  const conditionalBannerHtml = renderToStaticMarkup(
    React.createElement(GateBanner, { verdict: 'CONDITIONAL_GO', locale: 'id' })
  );
  assert.ok(!conditionalBannerHtml.includes('PRODUCTION GO'));

  // Runner API execution tagged with isReplayOrMirror / /api/replay/ stamps provenance: 'REPLAY' and blocks PRODUCTION_GO
  recordReplayBundle({
    projectSlug: 'v3-10-replay-test',
    targetUrl: 'https://staging.example.com',
    items: [
      {
        method: 'GET',
        path: '/api/v1/health',
        status: 200,
        contentType: 'application/json',
        responseBody: { ok: true },
        latencyMs: 12,
      },
    ],
  });

  try {
    const runnerReq = new NextRequest('http://localhost:3000/api/runner/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        targetUrl: 'http://127.0.0.1:4199/api/v1/health',
        isReplayOrMirror: true,
        appName: 'ReplayCheckApp',
        apiEndpoints: [{ id: 'ep-1', method: 'GET', path: '/api/v1/health', purpose: 'health' }],
        rtmRows: [
          {
            testId: 'TC-REPLAY-01',
            testTitle: 'Check health endpoint in replay mode',
            scenarioType: 'POSITIVE',
            validationRef: 'VR-01',
            brdRef: 'BR-01',
            prdRef: 'REQ-US-01',
            expectedOutcome: 'HTTP 200',
            httpStatus: 200,
            manualSteps: [],
          },
        ],
      }),
    });
    const runnerRes = await runnerExecutePost(runnerReq);
    assert.equal(runnerRes.status, 200);
    const runnerBody = await runnerRes.json();
    assert.equal(runnerBody.provenance, 'REPLAY');
    assert.equal(runnerBody.isReplayOrMirror, true);
    assert.equal(runnerBody.e2eSummary.provenance, 'REPLAY');
    assert.notEqual(runnerBody.e2eSummary.releaseGateStatus, 'PRODUCTION_GO');
    assert.ok(
      Array.isArray(runnerBody.functionalResults) &&
        runnerBody.functionalResults.every((r: any) => r.provenance === 'REPLAY'),
      'Every functional test result executed in replay/mirror mode must be tagged provenance: REPLAY'
    );
  } finally {
    fs.rmSync(getReplayFilePath('v3-10-replay-test'), { force: true });
  }
});

test('V3-14.1: Catalog-Search-Input sample is text (never 10), PAGINATION_LIMIT uses options, and boundary tags N/N+1 are separate', () => {
  assert.equal(determineControlKind({ name: 'Catalog-Search-Input' }), 'SEARCHBOX');
  const searchSample = getSampleValueForControl({ name: 'Catalog-Search-Input' });
  assert.equal(typeof searchSample.valid, 'string');
  assert.notEqual(String(searchSample.valid), '10');
  assert.ok(String(searchSample.valid).trim().length > 0);

  // Wireframe fallback source must never default arbitrary inputs like Catalog-Search-Input to '10'
  const wireframeCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/wireframe/ContractWireframePreview.tsx'),
    'utf-8'
  );
  assert.ok(!wireframeCode.endsWith("return '10';\n  };"));
  assert.ok(!/return '10';\s*\};/.test(wireframeCode), 'ContractWireframePreview fallback must never return numeric 10');

  // Pagination picks real option 10 when available and exposes explicit separate N / N+1 boundary tags
  const pageWithOptions = getSampleValueForControl({
    name: 'pageSize',
    options: ['10', '25', '50'],
  });
  assert.equal(pageWithOptions.valid, 10);
  assert.equal(pageWithOptions.boundary?.boundaryTags?.exactLabel, 'N');
  assert.equal(pageWithOptions.boundary?.boundaryTags?.overLimitLabel, 'N+1');
  assert.notEqual(pageWithOptions.valid, pageWithOptions.boundary?.exactN);
  assert.notEqual(pageWithOptions.valid, pageWithOptions.boundary?.overLimit);
});

test('V3-14.2: Control invariants deduplicate by (controlKind, name, constraint) with ×2 and ×4 multipliers', () => {
  const twoPages = deduplicateControlInvariants([
    { controlKind: 'PAGINATION_LIMIT', name: 'page', constraint: 'enum:[10,25,50]', options: ['10', '25', '50'] },
    { controlKind: 'PAGINATION_LIMIT', name: 'page', constraint: 'enum:[10,25,50]', options: ['10', '25', '50'] },
  ]);
  assert.equal(twoPages.length, 1);
  assert.equal(twoPages[0]!.occurrenceCount, 2);
  assert.equal(twoPages[0]!.multiplierLabel, '×2');
  assert.ok(twoPages[0]!.statement.includes('×2'));

  const fourPages = deduplicateControlInvariants([
    { name: 'pageSize', constraint: 'enum:[10,25,50]', options: ['10', '25', '50'] },
    { name: 'pageSize', constraint: 'enum:[10,25,50]', options: ['10', '25', '50'] },
    { name: 'pageSize', constraint: 'enum:[10,25,50]', options: ['10', '25', '50'] },
    { name: 'pageSize', constraint: 'enum:[10,25,50]', options: ['10', '25', '50'] },
  ]);
  assert.equal(fourPages.length, 1);
  assert.equal(fourPages[0]!.occurrenceCount, 4);
  assert.ok(fourPages[0]!.statement.includes('×4'));

  // Compile 4 modules with identical page pagination inputs -> single BRD invariant and single VR rule with ×4
  const compiled = synthesizeFullSdlcFromCrawl({
    targetUrl: 'https://app.example.com',
    appName: 'MultiPageApp',
    crawledAt: new Date().toISOString(),
    pagesDiscovered: ['/a', '/b', '/c', '/d'],
    apiEndpoints: [{ id: 'api-1', method: 'GET', path: '/api/v1/items', purpose: 'List items', status: 200, latencyMs: 12 }],
    forms: ['/a', '/b', '/c', '/d'].map((route, idx) => ({
      formTitle: `Filter ${idx}`,
      triggerButtonText: 'Apply',
      submitButtonText: 'Apply',
      inputs: [
        {
          name: 'page-size',
          selector: 'select[name="page-size"]',
          type: 'select',
          required: true,
        },
      ],
    })),
    tableColumns: [],
    domTraceability: [],
    discoveredFeatureModules: ['/a', '/b', '/c', '/d'].map((route, idx) => ({
      moduleId: `MOD-0${idx + 1}`,
      moduleName: `Catalog View ${idx + 1}`,
      routePath: route,
      pageHeading: `View ${idx + 1}`,
      primaryEntity: 'Catalog',
      tableColumns: ['Code'],
      sampleRowData: ['ROW-1'],
      sampleRows: [['ROW-1']],
      cardItems: [],
      subTabsCatalog: [],
      screenControlsCatalog: [],
      searchFilterSelectors: [],
      filterOptions: [],
      toolbarButtons: [],
      formsAndModals: [
        {
          formTitle: `Filter ${idx}`,
          triggerButtonText: 'Apply',
          submitButtonText: 'Apply',
          inputs: [
            {
              name: 'page-size',
              selector: 'select[name="page-size"]',
              type: 'select',
              placeholder: '10',
              required: true,
            },
          ],
        },
      ],
      triggeredApis: [{ method: 'GET', path: '/api/v1/items', status: 200, latencyMs: 12 }],
      observedAnomalies: [],
      uatTestSteps: [],
    })),
  } as any);

  const pageControlBrds = compiled.brdMatrixRows.filter((b: any) =>
    b.statement.includes('[KONTROL PAGINATION_LIMIT')
  );
  assert.equal(pageControlBrds.length, 1, 'Identical page control across 4 modules must deduplicate to 1 row');
  assert.ok(pageControlBrds[0]!.statement.includes('×4'), `Expected ×4 multiplier in: ${pageControlBrds[0]!.statement}`);

  const pageVrs = compiled.validationRules.filter((v: any) => v.fieldName === 'pagesize');
  assert.equal(pageVrs.length, 1);
  assert.equal(pageVrs[0]!.occurrenceCount, 4);
  assert.ok(pageVrs[0]!.exactUiErrorString.includes('×4'));

  // Domain brain single-module duplicate inputs
  const singleModIntel = domainLogicBrainService.inferDomainIntelligence({
    moduleId: 'MOD-PAG',
    moduleName: 'Catalog',
    routePath: '/catalog',
    fullUrl: 'https://app.example.com/catalog',
    pageHeading: 'Catalog',
    hasDataTable: true,
    tableColumns: ['Name'],
    sampleRowData: ['Item'],
    sampleRows: [['Item']],
    cardItems: [],
    subTabsCatalog: [],
    screenControlsCatalog: [],
    searchFilterSelectors: [],
    toolbarButtons: [],
    formsAndModals: [
      {
        formTitle: 'TopBar',
        triggerButtonText: 'Go',
        submitButtonText: 'Go',
        inputs: [
          { name: 'page', selector: '#p1', type: 'select', placeholder: '', required: false, options: ['10', '25'] },
          { name: 'page', selector: '#p2', type: 'select', placeholder: '', required: false, options: ['10', '25'] },
        ],
      },
    ],
    triggeredApis: [{ method: 'GET', path: '/api/catalog', status: 200, latencyMs: 10 }],
    observedAnomalies: [],
  });
  const modPageInv = singleModIntel.inferredBusinessInvariants.filter((i) =>
    i.statement.includes('[KONTROL PAGINATION_LIMIT')
  );
  assert.equal(modPageInv.length, 1);
  assert.ok(modPageInv[0]!.statement.includes('×2'));
});

test('V3-14.3: CamundaBpmnViewer uses fit-viewport without clipping at 1280px & all labels >= 11px', () => {
  const viewerCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/bpmn/CamundaBpmnViewer.tsx'),
    'utf-8'
  );
  assert.ok(viewerCode.includes("canvas.zoom('fit-viewport', 'auto')"));
  assert.ok(!viewerCode.includes('canvas.zoom(0.70)'), 'Must not force 0.70 zoom past viewport width');
  assert.ok(viewerCode.includes('max-w-full') && viewerCode.includes('overflow-hidden'));
  assert.ok(viewerCode.includes('overflow: hidden !important;'));

  const fontMatches = Array.from(viewerCode.matchAll(/font-size:\s*(\d+)px/g)).map((m) => Number(m[1]));
  assert.ok(fontMatches.length > 0, 'Expected explicit font-size rules in CamundaBpmnViewer');
  for (const px of fontMatches) {
    assert.ok(px >= 11, `BPMN font-size ${px}px must be >= 11px`);
  }
});

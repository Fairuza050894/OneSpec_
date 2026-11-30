/**
 * ONESPEC V3-11, V3-12 & V3-13 — Automated Security Check (DAST-lite), Honest Regex Route Analyzer & Coverage Model
 *
 * Verifies:
 * V3-11:
 * - Real 9-probe DAST-lite execution via `guardedFetch` against vulnerable & secure mock HTTP servers
 * - Vulnerable server (CORS reflect, unauth 200, TRACE, verbose stack trace, OBSERVED_NO_LIMIT) -> `VULNERABLE` with numeric CVSS + HTTP evidence
 * - Secure server (CSP/XCTO/XFO/Referrer-Policy, HttpOnly/SameSite cookie, 401/403 unauth, 429 burst) -> `SECURE_OBSERVED`
 * - Without 2 test accounts -> API1 & API5 stay `NOT_TESTED` with "butuh 2 akun uji"
 * - Untested findings have `cvssScore === null`, `potentialImpactIfExposed`, and zero fake narratives
 * - Grade calculated strictly from tested vectors; displays `Cakupan X/10`
 * - `DAST_REPORT.md` (with limitations & self-attested signature) and `AUTHORIZATION.md` included in exports
 *
 * V3-12:
 * - `treeSitterAnalyzer.ts` renamed to `regexRouteAnalyzer.ts` with honest header
 * - Express + Spring Boot + Django + Flask route/DTO extraction with `fileLine` and `confidence`
 * - `skippedFiles` explicitly captures unsupported/binary/unparseable files instead of silent drop
 *
 * V3-13:
 * - `WEIGHTS` total === 100
 * - Without repo -> `SOURCE_CODE.ceilingForInputs === 0`
 * - Adding DB URI -> `DATABASE.verified` rises
 * - Overall percentage never reports `100%` unless all 10 layers reach `100%`
 * - `CoverageCard` renders Capability, Verified, and missingInputs on Step 05 and Executive Overview
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { owaspDastService } from '../services/owaspDastService';
import { OwaspDastWorkbench } from '../components/security/OwaspDastWorkbench';
import { POST as exportAllBundlePost } from '../app/api/sdlc/export-all-bundle/route';
import { NextRequest } from 'next/server';
import { StudioLocaleProvider } from '../lib/i18n';
import { regexRouteAnalyzer } from '../services/ast/regexRouteAnalyzer';
import {
  WEIGHTS,
  computeCoverageModel,
} from '../lib/coverageModel';
import { CoverageCard } from '../components/ui/CoverageCard';
import { ExecutiveOverviewCanvas } from '../components/executive/ExecutiveOverviewCanvas';

async function withMockHttpServer(
  handler: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const srv = http.createServer(handler);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

test('V3-11.1: Vulnerable HTTP server -> VULNERABLE with evidence, OBSERVED_NO_LIMIT, API1/API5 NOT_TESTED without 2 accounts', async () => {
  await withMockHttpServer((req, res) => {
    const reqUrl = req.url || '/';
    const origin = req.headers.origin;
    if (origin) {
      // Vulnerable CORS reflection
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Set-Cookie', 'session=insecure_sid'); // Missing HttpOnly & SameSite

    if (req.method === 'TRACE') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('TRACE / HTTP/1.1');
      return;
    }
    if (reqUrl.includes('__onespec_err=')) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'SyntaxError: Unexpected token at Object.<anonymous> (/app/node_modules/router.js:12:4)' }));
      return;
    }
    if (reqUrl.startsWith('/api/v1/orders')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ orders: [{ id: 1, secretTotal: 9999 }] }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  }, async (baseUrl) => {
    const summary = await owaspDastService.executeLiveActiveDastAudit({
      targetUrl: baseUrl,
      appName: 'VulnerableMockApp',
      apiEndpoints: [
        {
          id: 'EP-01',
          method: 'GET',
          path: '/api/v1/orders',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'List orders',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-01',
        },
        {
          id: 'EP-02',
          method: 'GET',
          path: '/api/v1/users',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'List users',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-01',
        },
        {
          id: 'EP-03',
          method: 'GET',
          path: '/api/v1/reports',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'List reports',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-01',
        },
      ],
      databaseTables: [],
      validationRules: [],
      maxRateBurstRequests: 8,
    });

    const api2 = summary.findings.find((f) => f.owaspCategory === 'API2:2023');
    const api8 = summary.findings.find((f) => f.owaspCategory === 'API8:2023');
    const api4 = summary.findings.find((f) => f.owaspCategory === 'API4:2023');
    const api1 = summary.findings.find((f) => f.owaspCategory === 'API1:2023');
    const api5 = summary.findings.find((f) => f.owaspCategory === 'API5:2023');
    const api3 = summary.findings.find((f) => f.owaspCategory === 'API3:2023');

    assert.equal(api2?.status, 'VULNERABLE');
    assert.ok(api2?.evidence?.response.status === 200);
    assert.ok(api2?.evidenceRef && api2.evidence?.response.bodyHash);
    assert.equal(typeof api2?.cvssScore, 'number');

    assert.equal(api8?.status, 'VULNERABLE');
    assert.equal(summary.corsAudit.reflectsArbitraryOrigin, true);
    assert.equal(summary.httpMethodsAudit?.traceEnabled, true);
    assert.equal(summary.verboseErrorDetected, true);
    assert.ok(summary.cookiesAudit?.some((c) => !c.httpOnly && !c.sameSite));
    assert.ok((summary.probedEndpointsCount ?? 0) >= 3);

    assert.equal(summary.rateLimitStatus, 'OBSERVED_NO_LIMIT');
    assert.ok(api4?.observedResponse.includes('OBSERVED_NO_LIMIT'));

    assert.equal(api1?.status, 'NOT_TESTED');
    assert.ok(api1?.observedResponse.includes('butuh 2 akun uji'));
    assert.equal(api1?.cvssScore, null);
    assert.equal(api5?.status, 'NOT_TESTED');
    assert.ok(api5?.observedResponse.includes('butuh 2 akun uji'));

    assert.equal(api3?.status, 'NOT_TESTED');
    assert.equal(api3?.cvssScore, null);
    assert.ok(api3?.potentialImpactIfExposed?.includes('Potensi dampak jika terbuka'));

    assert.equal(summary.securityPostureGrade, 'F');
    assert.ok(summary.coverageShortText?.startsWith('Cakupan '));
    assert.ok(summary.coverageShortText?.endsWith('/10'));
    assert.ok(summary.dastReportMarkdown?.includes('tidak mencakup injeksi, logika bisnis, otorisasi lanjutan'));
    assert.ok(summary.dastReportMarkdown?.includes('Self-Attested'));
    assert.ok(summary.authorizationMarkdown?.includes('Izin Tertulis'));
  });
});

test('V3-11.2: Secure HTTP server -> SECURE_OBSERVED & Grade A, plus dual-account BOLA/BFLA testing', async () => {
  let burstCounter = 0;
  await withMockHttpServer((req, res) => {
    const reqUrl = req.url || '/';
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Access-Control-Allow-Origin', 'https://trusted.example.com');
    res.setHeader('Set-Cookie', 'sid=ok; HttpOnly; Secure; SameSite=Strict');

    if (req.method === 'TRACE') {
      res.writeHead(405);
      res.end();
      return;
    }
    if (reqUrl.startsWith('/api/v1/orders') || reqUrl.startsWith('/api/v1/admin')) {
      const auth = req.headers.authorization || '';
      if (!auth) {
        burstCounter++;
        if (burstCounter > 8) {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Too Many Requests' }));
          return;
        }
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
      if (auth.includes('viewer-token')) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Forbidden for role viewer' }));
        return;
      }
    }
    burstCounter++;
    if (burstCounter > 8) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Rate limit enforced' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  }, async (baseUrl) => {
    // 1. Without 2 accounts
    const singleAccountSummary = await owaspDastService.executeLiveActiveDastAudit({
      targetUrl: baseUrl,
      appName: 'SecureMockApp',
      apiEndpoints: [
        {
          id: 'EP-01',
          method: 'GET',
          path: '/api/v1/orders/:id',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'Order detail',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-01',
        },
        {
          id: 'EP-02',
          method: 'GET',
          path: '/api/v1/admin/config',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'Admin config',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-02',
        },
      ],
      databaseTables: [],
      validationRules: [],
      maxRateBurstRequests: 8,
    });

    assert.equal(singleAccountSummary.findings.find((f) => f.owaspCategory === 'API2:2023')?.status, 'SECURE_OBSERVED');
    assert.equal(singleAccountSummary.findings.find((f) => f.owaspCategory === 'API8:2023')?.status, 'SECURE_OBSERVED');
    assert.equal(singleAccountSummary.findings.find((f) => f.owaspCategory === 'API4:2023')?.status, 'SECURE_OBSERVED');
    assert.equal(singleAccountSummary.findings.find((f) => f.owaspCategory === 'API1:2023')?.status, 'NOT_TESTED');
    assert.equal(singleAccountSummary.securityPostureGrade, 'A');
    assert.equal(singleAccountSummary.coverageShortText, 'Cakupan 3/10');

    // 2. With 2 test accounts -> unlocks API1 & API5 checks! (reset window for second run)
    burstCounter = 0;
    const dualAccountSummary = await owaspDastService.executeLiveActiveDastAudit({
      targetUrl: baseUrl,
      appName: 'SecureMockApp',
      apiEndpoints: [
        {
          id: 'EP-01',
          method: 'GET',
          path: '/api/v1/orders/:id',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'Order detail',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-01',
        },
        {
          id: 'EP-02',
          method: 'GET',
          path: '/api/v1/admin/config',
          controllerPath: 'unknown (black-box)',
          lineNumber: 0,
          summary: 'Admin config',
          authRequired: true,
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-02',
        },
      ],
      databaseTables: [],
      validationRules: [],
      maxRateBurstRequests: 8,
      secondaryAccounts: [
        { role: 'admin', bearerToken: 'admin-token' },
        { role: 'viewer', bearerToken: 'viewer-token' },
      ],
    });
    assert.equal(dualAccountSummary.findings.find((f) => f.owaspCategory === 'API1:2023')?.status, 'SECURE_OBSERVED');
    assert.equal(dualAccountSummary.findings.find((f) => f.owaspCategory === 'API5:2023')?.status, 'SECURE_OBSERVED');
    assert.equal(dualAccountSummary.coverageShortText, 'Cakupan 5/10');
  });

  // UI label + export bundle DAST_REPORT.md + AUTHORIZATION.md check
  const dastHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(OwaspDastWorkbench, {
        appName: 'SecureMockApp',
        targetUrl: 'https://staging.example.com',
        apiEndpoints: [],
        databaseTables: [],
        validationRules: [],
      })
    )
  );
  assert.ok(dastHtml.includes('DAST-lite'), 'DAST UI must label module as DAST-lite');
  assert.ok(dastHtml.includes('Potensi dampak jika terbuka'), 'Untested findings must show potential impact');
  assert.ok(dastHtml.includes('Cakupan 0/10'), 'DAST coverage badge must render Cakupan 0/10');

  const exportReq = new NextRequest('http://localhost:3000/api/sdlc/export-all-bundle?format=json', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      format: 'json',
      locale: 'id',
      compiledState: {
        appName: 'DastBundleTest',
        targetUrl: 'https://staging.example.com',
        badgeText: 'DastBundleTest',
        rawMoMNotes: '',
        brdMatrixRows: [],
        validationRules: [],
        apiEndpoints: [],
        rtmRows: [],
        executionTraces: [],
        discoveredFeatureModules: [],
        discoveryResult: {
          mode: 'MODE_C_STAGING',
          targetIdentifier: 'https://staging.example.com',
          branchOrDatabase: 'crawled:har',
          discoveredAt: new Date().toISOString(),
          durationMs: 10,
          framework: 'Playwright',
          apiEndpoints: [],
          openApiSpec: {},
          databaseTables: [],
          domTraceability: [],
        },
      },
    }),
  });
  const exportRes = await exportAllBundlePost(exportReq);
  assert.equal(exportRes.status, 200);
  const exportBody = await exportRes.json();
  assert.ok(exportBody.dastReportMarkdown?.includes('tidak mencakup injeksi, logika bisnis, otorisasi lanjutan'));
  assert.ok(exportBody.authorizationMarkdown?.includes('Izin Tertulis'));
});

test('V3-12: regexRouteAnalyzer supports Express + Spring Boot + Django/Flask with file:line, confidence & skippedFiles reporting', async () => {
  const oldPath = path.resolve(process.cwd(), 'src/services/ast/treeSitterAnalyzer.ts');
  assert.equal(fs.existsSync(oldPath), false, 'Misleading treeSitterAnalyzer.ts must be replaced');

  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-v3-12-'));
  try {
    fs.mkdirSync(path.join(tmpRepo, 'express'), { recursive: true });
    fs.mkdirSync(path.join(tmpRepo, 'spring'), { recursive: true });
    fs.mkdirSync(path.join(tmpRepo, 'python'), { recursive: true });
    fs.mkdirSync(path.join(tmpRepo, 'other'), { recursive: true });

    fs.writeFileSync(
      path.join(tmpRepo, 'express/routes.ts'),
      `import { Router } from 'express';
const router = Router();
router.get('/api/v1/health', (req, res) => res.json({ ok: true }));
export default router;
`
    );

    fs.writeFileSync(
      path.join(tmpRepo, 'spring/ShipmentController.java'),
      `package com.example.logistics;
import org.springframework.web.bind.annotation.*;

public class CreateShipmentDto {
  @NotBlank
  private String trackingCode;
}

@RestController
@RequestMapping("/api/v1/shipments")
public class ShipmentController {
  @GetMapping("/{id}")
  public Shipment findOne(@PathVariable String id) { return null; }

  @PostMapping
  public Shipment create(@RequestBody CreateShipmentDto payload) { return null; }
}
`
    );

    fs.writeFileSync(
      path.join(tmpRepo, 'python/app.py'),
      `from flask import Flask, Blueprint
from django.urls import path
orders_bp = Blueprint('orders', __name__, url_prefix='/api/flask')

@orders_bp.route('/items/<int:id>', methods=['POST'])
def create_item():
    pass

urlpatterns = [
    path('django/orders/<int:id>/', views.detail),
]
`
    );

    // Unsupported/unparseable artifacts MUST appear in skippedFiles
    fs.writeFileSync(path.join(tmpRepo, 'other/legacy_routes.rb'), "get '/rails/ping' => 'ping#index'\n");
    fs.writeFileSync(path.join(tmpRepo, 'express/bundle.min.js'), 'var a=1;');

    const report = await regexRouteAnalyzer.analyzeDirectory(tmpRepo);
    assert.equal(report.analyzerEngine, 'REGEX_ROUTE_ANALYZER');
    assert.ok(report.supportedFrameworks.includes('Spring Boot'));
    assert.ok(report.supportedFrameworks.includes('Django'));
    assert.ok(report.supportedFrameworks.includes('Flask'));

    const expressRoute = report.routes.find((r) => r.path === '/api/v1/health');
    const springGet = report.routes.find((r) => r.method === 'GET' && r.path === '/api/v1/shipments/:id');
    const springPost = report.routes.find((r) => r.method === 'POST' && r.path === '/api/v1/shipments');
    const flaskPost = report.routes.find((r) => r.method === 'POST' && r.path === '/api/flask/items/:id');
    const djangoGet = report.routes.find((r) => r.path === '/django/orders/:id');

    assert.ok(expressRoute && expressRoute.fileLine.includes('express/routes.ts:'));
    assert.ok(springGet && springGet.fileLine.includes('spring/ShipmentController.java:') && springGet.confidence > 0);
    assert.ok(springPost && springPost.boundDtoSchemaName === 'CreateShipmentDto');
    assert.ok(springPost.boundDtoFields?.some((f) => f.name === 'trackingCode' && f.required));
    assert.ok(flaskPost && flaskPost.framework === 'Flask');
    assert.ok(djangoGet && djangoGet.framework === 'Django');

    assert.ok(report.coverage.parsedFilesCount >= 3);
    assert.ok(report.coverage.skippedFilesCount >= 2);
    assert.ok(report.coverage.skippedFiles.some((s) => s.file.endsWith('legacy_routes.rb')));
    assert.ok(report.coverage.skippedFiles.some((s) => s.file.endsWith('bundle.min.js')));
    assert.ok(report.coverage.grepRouteCandidateCount >= report.routes.length);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }
});

test('V3-13: CoverageModel enforces total weight 100, SOURCE_CODE ceiling 0 without repo, DB URI uplift, and <100% cap unless complete', () => {
  const weightSum = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  assert.equal(weightSum, 100, 'Coverage WEIGHTS must sum to exact 100');

  // 1. Black-box without repo or DB URI
  const blackBox = computeCoverageModel({
    discoveryResult: {
      mode: 'MODE_C_STAGING',
      targetIdentifier: 'https://staging.example.com',
      branchOrDatabase: 'crawled:har',
      discoveredAt: new Date().toISOString(),
      durationMs: 25,
      framework: 'Playwright',
      apiEndpoints: [
        {
          id: 'EP-01',
          method: 'GET',
          path: '/api/orders',
          controllerPath: 'Tidak tersedia (black-box)',
          lineNumber: 0,
          summary: 'Orders',
          linkedTestCaseIds: [],
          linkedRequirementId: 'REQ-01',
        },
      ],
      openApiSpec: {},
      databaseTables: [
        { id: 't1', tableName: 'orders', primaryKeys: ['id'], columns: [], kind: 'API_PAYLOAD_MODEL', provenance: 'INFERRED_PAYLOAD_SHAPE' as any },
      ],
      domTraceability: [],
    },
    compiledState: {
      brdMatrixRows: [{ ruleId: 'BR-01', origin: 'TEMPLATE_HEURISTIC' }],
      rtmRows: [{ executionVerdict: 'NOT_RUN', assertionLevel: 'NONE' }],
    },
  });

  const blackBoxSrc = blackBox.layers.find((l) => l.layer === 'SOURCE_CODE')!;
  const blackBoxDb = blackBox.layers.find((l) => l.layer === 'DATABASE')!;
  assert.equal(blackBoxSrc.ceilingForInputs, 0, 'Without repo, SOURCE_CODE.ceilingForInputs must be 0');
  assert.equal(blackBoxSrc.verified, 0);
  assert.equal(blackBoxDb.verified, 0);
  assert.ok(blackBox.overallVerifiedPercent < 100);

  // 2. Adding DB URI / live tables increases DATABASE.verified
  const withDb = computeCoverageModel({
    discoveryResult: {
      mode: 'MODE_C_STAGING',
      targetIdentifier: 'https://staging.example.com',
      branchOrDatabase: 'postgresql://readonly@db.internal:5432/app',
      discoveredAt: new Date().toISOString(),
      durationMs: 25,
      framework: 'Playwright',
      dbProvenance: 'LIVE_INTROSPECTION',
      apiEndpoints: [],
      openApiSpec: {},
      databaseTables: [
        { id: 't1', tableName: 'orders', primaryKeys: ['id'], columns: [], provenance: 'DB_CATALOG_LIVE' as any },
      ],
      domTraceability: [],
    },
    inputs: { hasRepo: false, hasDbUri: true },
  });
  const withDbLayer = withDb.layers.find((l) => l.layer === 'DATABASE')!;
  assert.ok(withDbLayer.verified > blackBoxDb.verified, 'Adding DB URI must raise DATABASE.verified');

  // 3. Even nearly complete inputs never render 100% unless ALL layers are 100%
  const almostAll = computeCoverageModel({
    discoveryResult: {
      mode: 'MODE_A_GIT',
      targetIdentifier: 'https://github.com/org/repo',
      branchOrDatabase: 'postgres://...',
      discoveredAt: new Date().toISOString(),
      durationMs: 10,
      framework: 'Express',
      apiEndpoints: [
        {
          id: 'EP-1',
          method: 'GET',
          path: '/api/items',
          controllerPath: 'src/routes.ts',
          lineNumber: 5,
          summary: 'items',
          responseSchema: { type: 'object', properties: { id: { type: 'string' } } },
          linkedTestCaseIds: ['TC-1'],
          linkedRequirementId: 'REQ-1',
        },
      ],
      openApiSpec: {},
      databaseTables: [{ id: 't1', tableName: 'items', primaryKeys: ['id'], columns: [], provenance: 'DB_CATALOG_LIVE' as any }],
      domTraceability: [
        {
          bindingId: 'DOM-1',
          userStoryId: 'REQ-1',
          businessRuleId: 'BR-1',
          testCaseId: 'TC-1',
          domSelector: '#btn',
          ariaRole: 'button',
          targetElement: '<button/>',
          apiEndpoint: 'GET /api/items',
          dbTarget: 'items.id',
          parityStatus: 'BOUND_AND_VERIFIED',
        },
      ],
      astCoverage: {
        totalFilesScanned: 10,
        parsedFilesCount: 10,
        skippedFilesCount: 0,
        skippedFiles: [],
        detectedRoutesCount: 1,
        grepRouteCandidateCount: 1,
        supportedFrameworks: ['Express'],
        frameworkCounts: { Express: 1 },
      },
    },
    compiledState: {
      rawMoMNotes: 'Stakeholder approved requirement: items query must paginate',
      discoveredFeatureModules: [{ moduleId: 'MOD-1', subTabsCatalog: [{ tabName: 'All' }], formsAndModals: [] }],
      brdMatrixRows: [{ ruleId: 'BR-1', origin: 'STAKEHOLDER_SOURCE' }],
      rtmRows: [{ executionVerdict: 'PASSED', assertionLevel: 'FUNCTIONAL' }],
      k6Summary: { provenance: 'MEASURED_K6' },
      owaspDastSummary: {
        secondaryAccountsUsed: 2,
        findings: Array.from({ length: 10 }, (_, i) => ({ status: 'SECURE_OBSERVED' })) as any,
      } as any,
      smtVerificationSummary: { solverStatus: 'UNSAT' },
    },
    inputs: { hasRepo: true, hasDbUri: true, twoTestAccounts: true, hasMeetingNotes: true, hasK6: true, hasZ3: true },
  });
  assert.ok(almostAll.overallVerifiedPercent < 100, `Cannot show 100% when not all layers = 1.0 (got ${almostAll.overallVerifiedPercent}%)`);
  assert.ok(almostAll.overallCapabilityPercent < 100);

  // 4. CoverageCard UI renders Capability, Verified, and missingInputs in Executive Overview too
  const cardHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(CoverageCard, { summary: blackBox })
    )
  );
  assert.ok(cardHtml.includes('Capability') && cardHtml.includes('Verified (Evidence)'));
  assert.ok(cardHtml.includes('SOURCE_CODE (15%)') && cardHtml.includes('Tambahkan DB URI read-only'));

  const execHtml = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(ExecutiveOverviewCanvas, {
        compiledState: null,
        locale: 'id',
      })
    )
  );
  assert.ok(execHtml.includes('data-testid="self-coverage-card"'), 'ExecutiveOverviewCanvas must render CoverageCard');
});

/**
 * ONESPEC V3-05 (F3-09) — No Synthetic Table Names & Honest DB Provenance Suite
 *
 * Verifies:
 * 1. Repo scan: zero `*Records` template literals or `'Records'`/`'EntityRecords'`/`'SystemRecords'`/`'PrimaryRecords'`
 *    table fallbacks remain anywhere in src/services/.
 * 2. Crawl without DB introspection and without structured API JSON payloads produces:
 *    - databaseTables = []
 *    - dbProvenance = 'NOT_AVAILABLE'
 *    - zero BPMN Persist: nodes and zero ServiceTask_DbCommit nodes
 * 3. Crawl with JSON API payload infers real resource entity with provenance = 'INFERRED',
 *    kind = 'API_PAYLOAD_MODEL', real payload columns, and emits BPMN `Persist: <entity> [INFERRED]`
 *    only for mutating endpoints (POST/PUT/PATCH/DELETE), never for GET-only modules.
 * 4. Step 08 ComplianceBinderWorkbench renders '—' under "Database Storage Tables:" when empty.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildFactualCrawlResult } from '../services/crawler/openapiBuilder';
import { synthesizeFullSdlcFromCrawl } from '../services/sdlcCompiler';
import { ComplianceBinderWorkbench } from '../components/compliance/ComplianceBinderWorkbench';

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      results.push(...collectFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('V3-05 Repo Scan: Zero synthetic Records` template builders or Records fallback table names in src/services', () => {
  const servicesDir = path.resolve(process.cwd(), 'src', 'services');
  const files = collectFiles(servicesDir);
  assert.ok(files.length > 10, 'Must scan src/services TypeScript files');

  const templateViolations: string[] = [];
  const fallbackViolations: string[] = [];

  for (const filePath of files) {
    const rel = path.relative(process.cwd(), filePath);
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/Records`/.test(line)) {
        templateViolations.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
      if (/\|\|\s*'(?:Records|EntityRecords|SystemRecords|PrimaryRecords)'/.test(line)) {
        fallbackViolations.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
    });
  }

  assert.deepEqual(templateViolations, [], 'Must have zero `*Records` template strings in src/services');
  assert.deepEqual(fallbackViolations, [], 'Must have zero synthetic Records fallback table names in src/services');
});

test('V3-05 Empty Crawl: Crawl without DB and without JSON payload produces 0 tables, NOT_AVAILABLE, and no BPMN Persist', () => {
  const crawlResult = buildFactualCrawlResult({
    targetUrl: 'https://static-portal.example.test',
    finalUrl: 'https://static-portal.example.test/',
    pageTitle: 'Static Portal',
    startTime: Date.now() - 50,
    scrapedInputs: [
      {
        name: 'search_q',
        id: 'search_q',
        type: 'text',
        placeholder: 'Search...',
        required: false,
        selector: 'input[name="search_q"]',
        pagePath: '/',
        moduleName: 'Home',
      },
    ],
    scrapedButtons: [
      {
        text: 'Search',
        selector: 'button[type="submit"]',
        type: 'submit',
        pagePath: '/',
        moduleName: 'Home',
      },
    ],
    scrapedTabs: [],
    scrapedTableHeaders: [],
    scrapedHeadings: ['Static Portal'],
    capturedNetwork: [
      {
        method: 'GET',
        url: 'https://static-portal.example.test/',
        path: '/',
        status: 200,
        contentType: 'text/html',
        responseSnippet: '<html>OK</html>',
        featureModule: 'Home',
      },
    ],
    discoveredJsChunks: [],
    discoveredJsApis: [],
    discoveredPages: ['/'],
    discoveredForms: [],
  });

  assert.equal(crawlResult.databaseTables.length, 0, 'Crawl without DB and without payload must have 0 tables');
  assert.equal(crawlResult.dbProvenance, 'NOT_AVAILABLE', 'dbProvenance must be NOT_AVAILABLE');
  assert.equal(/Persist:/.test(crawlResult.bpmnXml), false, 'BPMN must not contain any Persist node');
  assert.equal(/ServiceTask_DbCommit/.test(crawlResult.bpmnXml), false, 'BPMN must not contain fallback ServiceTask_DbCommit');

  const compiled = synthesizeFullSdlcFromCrawl(crawlResult);
  assert.equal(compiled.discoveryResult.databaseTables.length, 0, 'Compiled discoveryResult must have 0 tables');
  assert.equal(compiled.databaseTables?.length ?? 0, 0, 'Compiled top-level databaseTables must be empty');
  assert.equal(compiled.discoveryResult.dbProvenance, 'NOT_AVAILABLE');
  assert.equal(compiled.dbProvenance, 'NOT_AVAILABLE');
  assert.equal(/Persist:/.test(compiled.bpmnXml), false, 'Compiled BPMN must not contain any Persist node');
  assert.equal(/ServiceTask_DbCommit/.test(compiled.bpmnXml), false, 'Compiled BPMN must not contain ServiceTask_DbCommit');
  assert.equal(
    compiled.discoveryResult.domTraceability.some((b) => b.dbTarget === 'Records.id'),
    false,
    'DOM traceability must not emit Records.id'
  );
});

test('V3-05 Payload Inference: Inferred entity comes from real resource payload with INFERRED provenance and mutating-only BPMN Persist', () => {
  const crawlResult = buildFactualCrawlResult({
    targetUrl: 'https://shop.example.test',
    finalUrl: 'https://shop.example.test/orders',
    pageTitle: 'Shop Commerce',
    startTime: Date.now() - 80,
    scrapedInputs: [],
    scrapedButtons: [],
    scrapedTabs: [],
    scrapedTableHeaders: [],
    scrapedHeadings: ['Orders', 'Dashboard'],
    capturedNetwork: [
      {
        method: 'GET',
        url: 'https://shop.example.test/api/v1/dashboard',
        path: '/api/v1/dashboard',
        status: 200,
        contentType: 'text/plain',
        responseSnippet: 'OK',
        featureModule: 'Dashboard',
      },
      {
        method: 'POST',
        url: 'https://shop.example.test/api/v1/orders',
        path: '/api/v1/orders',
        status: 201,
        contentType: 'application/json',
        requestBodyJson: { product_id: 'SKU-10', qty: 2 },
        responseJson: { id: 'ORD-001', status: 'CREATED' },
        featureModule: 'Orders',
      },
    ],
    discoveredJsChunks: [],
    discoveredJsApis: [],
    discoveredPages: ['/dashboard', '/orders'],
    discoveredForms: [],
  });

  assert.equal(crawlResult.databaseTables.length, 1, 'Should infer only the orders payload entity');
  assert.equal(crawlResult.databaseTables[0].tableName, 'orders');
  assert.equal(crawlResult.databaseTables[0].kind, 'API_PAYLOAD_MODEL');
  assert.equal(crawlResult.databaseTables[0].provenance, 'INFERRED');
  assert.equal(crawlResult.dbProvenance, 'INFERRED');
  assert.ok(crawlResult.databaseTables[0].columns.some((c) => c.name === 'product_id'));
  assert.ok(crawlResult.databaseTables[0].columns.some((c) => c.name === 'qty'));
  assert.ok(crawlResult.databaseTables[0].columns.some((c) => c.name === 'status'));
  assert.equal(
    crawlResult.databaseTables.some((t) => /Records$/i.test(t.tableName)),
    false,
    'Must not emit *Records synthetic table names'
  );

  // BPMN should emit Persist: orders [INFERRED] once (for Orders POST), NOT for Dashboard GET
  const persistMatches = Array.from(crawlResult.bpmnXml.matchAll(/<bpmn:serviceTask[^>]*name="(Persist: [^"]+)"/g)).map((m) => m[1]);
  assert.equal(persistMatches.length, 1, `Expected 1 Persist serviceTask, got: ${persistMatches.join(', ')}`);
  assert.equal(persistMatches[0], 'Persist: orders [INFERRED]');

  const compiled = synthesizeFullSdlcFromCrawl({
    ...crawlResult,
    bpmnXml: '',
  });
  assert.equal(compiled.discoveryResult.dbProvenance, 'INFERRED');
  assert.equal(compiled.discoveryResult.databaseTables.length, 1);
  assert.equal(compiled.discoveryResult.databaseTables[0].tableName, 'orders');
  const compiledPersist = Array.from(compiled.bpmnXml.matchAll(/<bpmn:serviceTask[^>]*name="(Persist: [^"]+)"/g)).map((m) => m[1]);
  assert.equal(compiledPersist.length, 1);
  assert.equal(compiledPersist[0], 'Persist: orders [INFERRED]');
});

test('V3-05 Live DB Provenance: Physical catalog table keeps LIVE_INTROSPECTION and omits INFERRED tag', () => {
  const crawlResult = buildFactualCrawlResult({
    targetUrl: 'https://billing.example.test',
    finalUrl: 'https://billing.example.test/invoices',
    pageTitle: 'Billing Portal',
    startTime: Date.now() - 40,
    scrapedInputs: [],
    scrapedButtons: [],
    scrapedTabs: [],
    scrapedTableHeaders: [],
    scrapedHeadings: ['Invoices'],
    capturedNetwork: [
      {
        method: 'POST',
        url: 'https://billing.example.test/api/invoices',
        path: '/api/invoices',
        status: 201,
        contentType: 'application/json',
        requestBodyJson: { total: 1000 },
        responseJson: { id: 'INV-1' },
        featureModule: 'Invoices',
      },
    ],
    discoveredJsChunks: [],
    discoveredJsApis: [],
    discoveredPages: ['/invoices'],
    discoveredForms: [],
  });

  const compiled = synthesizeFullSdlcFromCrawl({
    ...crawlResult,
    bpmnXml: '',
    dbProvenance: 'LIVE_INTROSPECTION',
    databaseTables: [
      {
        id: 'TBL-01',
        tableName: 'invoices',
        kind: 'PHYSICAL_DB_TABLE',
        provenance: 'DB_CATALOG_LIVE',
        primaryKeys: ['id'],
        columns: [
          { name: 'id', type: 'String', isPrimaryKey: true, isForeignKey: false, isNullable: false },
          { name: 'total', type: 'Integer', isPrimaryKey: false, isForeignKey: false, isNullable: false },
        ],
      },
    ],
  });

  assert.equal(compiled.discoveryResult.dbProvenance, 'LIVE_INTROSPECTION');
  const persistMatches = Array.from(compiled.bpmnXml.matchAll(/<bpmn:serviceTask[^>]*name="(Persist: [^"]+)"/g)).map((m) => m[1]);
  assert.deepEqual(persistMatches, ['Persist: invoices']);
});

test('V3-05 Step 08 UI: ComplianceBinderWorkbench shows em-dash when databaseTables is empty', () => {
  const html = renderToStaticMarkup(
    React.createElement(ComplianceBinderWorkbench, {
      appName: 'StaticApp',
      targetUrl: 'https://static.example.test',
      apiEndpoints: [],
      databaseTables: [],
      validationRules: [],
      businessRules: [],
      rtmRows: [],
      executionTraces: [],
    })
  );

  assert.ok(html.includes('Database Storage Tables:'), 'Compliance workbench must render Database Storage Tables section');
  assert.match(html, /Database Storage Tables:<\/span><div[^>]*><span[^>]*>—<\/span>/);
  assert.equal(html.includes('Records'), false, 'Step 08 UI must not display synthetic Records table');
});

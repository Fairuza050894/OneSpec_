/**
 * ONESPEC SDLC STUDIO — HEADLESS CLI RUNNER & ARCHITECTURE QUALITY GATE TEST SUITE
 * 
 * Standards & Compliance:
 * - ISO/IEC/IEEE 29148:2018 (Requirements Engineering & System Decomposition)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & Traceability)
 * - ISO/IEC 25010:2023 (System Quality & Data Integrity)
 * - ISO/IEC 27001:2022 (A.8.8 Management of Technical Vulnerabilities)
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import {
  runCliAudit,
  parseCliArguments,
  generateAuditSummaryMarkdown,
} from '../../scripts/onespec-cli';
import { isSystemIr } from '../types/systemIr';

describe('Sprint Optimization 3: Headless CLI Runner & Quality Gate Suite', () => {
  let fixtureDir: string;
  let sqliteDbPath: string;
  let outputDir: string;
  let emptyFixtureDir: string;

  before(() => {
    // 1. Create temporary directory for fixture repo
    fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-cli-fixture-'));
    outputDir = path.join(fixtureDir, 'audit-output');
    emptyFixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-cli-empty-'));

    // 2. Build multi-file Express + Zod micro-service inside fixture
    const srcDir = path.join(fixtureDir, 'src');
    const routesDir = path.join(srcDir, 'routes');
    const schemasDir = path.join(srcDir, 'schemas');
    fs.mkdirSync(routesDir, { recursive: true });
    fs.mkdirSync(schemasDir, { recursive: true });

    // Zod Schema
    fs.writeFileSync(
      path.join(schemasDir, 'productSchema.ts'),
      `import { z } from 'zod';
export const CreateProductSchema = z.object({
  productName: z.string().min(3).max(120),
  price: z.number().positive(),
  sku: z.string().regex(/^[A-Z0-9-]+$/),
});
`
    );

    // Express Sub-router
    fs.writeFileSync(
      path.join(routesDir, 'productRouter.ts'),
      `import { Router } from 'express';
import { CreateProductSchema } from '../schemas/productSchema';

const router = Router();

// POST endpoint with cross-file Zod validation contract
router.post('/products/:id', validate(CreateProductSchema), (req, res) => {
  res.json({ success: true, id: req.params.id });
});

// GET endpoint
router.get('/products/inventory', (req, res) => {
  res.json({ items: [] });
});

export default router;
`
    );

    // 3. Create SQLite Database fixture
    sqliteDbPath = path.join(fixtureDir, 'test-catalog.sqlite');
    const db = new DatabaseSync(sqliteDbPath);
    db.exec(`
      CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_name TEXT NOT NULL,
        price REAL NOT NULL,
        sku TEXT UNIQUE,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE orders (
        order_id INTEGER PRIMARY KEY,
        product_id INTEGER NOT NULL REFERENCES products(id),
        quantity INTEGER NOT NULL
      );
    `);
    db.close();
  });

  after(() => {
    try {
      fs.rmSync(fixtureDir, { recursive: true, force: true });
      fs.rmSync(emptyFixtureDir, { recursive: true, force: true });
    } catch {}
  });

  it('1. parseCliArguments parses options deterministically with safe defaults', () => {
    const parsedDefault = parseCliArguments(['--repo', './target']);
    assert.equal(parsedDefault.repo, './target');
    assert.equal(parsedDefault.locale, 'en');
    assert.equal(parsedDefault.failOnGate, undefined);
    assert.equal(parsedDefault.help, undefined);

    const parsedFull = parseCliArguments([
      '--repo', './custom',
      '--db', './custom/db.sqlite',
      '--locale', 'id',
      '--out', './dist/report',
      '--fail-on-gate', 'NO_GO',
    ]);
    assert.equal(parsedFull.repo, './custom');
    assert.equal(parsedFull.db, './custom/db.sqlite');
    assert.equal(parsedFull.locale, 'id');
    assert.equal(parsedFull.out, './dist/report');
    assert.equal(parsedFull.failOnGate, 'NO_GO');

    const parsedHelp = parseCliArguments(['-h']);
    assert.equal(parsedHelp.help, true);
  });

  it('2. runCliAudit produces canonical SystemIR and Markdown report with live DB catalog', async () => {
    const result = await runCliAudit([
      '--repo', fixtureDir,
      '--db', sqliteDbPath,
      '--out', outputDir,
      '--fail-on-gate', 'NO_GO',
    ]);

    // 1. Verify gate status and exit code
    assert.equal(result.verdict, 'GO');
    assert.equal(result.gatePassed, true);
    assert.equal(result.exitCode, 0);

    // 2. Verify file presence
    assert.ok(fs.existsSync(result.systemIrPath), 'system-ir.json must be written to disk');
    assert.ok(fs.existsSync(result.summaryPath), 'audit-summary.md must be written to disk');

    // 3. Verify SystemIR schema validity
    const rawIr = JSON.parse(fs.readFileSync(result.systemIrPath, 'utf-8'));
    assert.equal(isSystemIr(rawIr), true, 'Output must pass canonical isSystemIr type guard');
    assert.equal(rawIr.version, '1.0.0');
    assert.ok(rawIr.appName.length > 0);
    assert.ok(rawIr.stats.totalEndpoints >= 2);
    assert.equal(rawIr.stats.totalPhysicalTables, 2); // products and orders

    // 4. Verify endpoints and provenance
    const postEndpoint = rawIr.endpoints.find((ep: any) => ep.path.includes('/products/:id'));
    assert.ok(postEndpoint, 'Should discover parameterized /products/:id');
    assert.equal(postEndpoint.method, 'POST');
    assert.equal(postEndpoint.provenance, 'STATIC_AST');
    assert.ok(postEndpoint.sourceLocation.includes('productRouter.ts'));

    // 5. Verify physical DB tables and DB_CATALOG_LIVE provenance
    const productsTable = rawIr.entities.find((e: any) => e.name === 'products');
    assert.ok(productsTable, 'Should introspect products table');
    assert.equal(productsTable.kind, 'PHYSICAL_DB_TABLE');
    assert.equal(productsTable.provenance, 'DB_CATALOG_LIVE');
    assert.equal(productsTable.primaryKeys[0], 'id');

    // 6. Verify Markdown report content
    const md = fs.readFileSync(result.summaryPath, 'utf-8');
    assert.match(md, /Software Architecture & Quality Gate Audit Report/);
    assert.match(md, /ISO\/IEC\/IEEE 29148:2018/);
    assert.match(md, /GO \(READY FOR RELEASE\)/);
    assert.match(md, /DB_CATALOG_LIVE/);
    assert.match(md, /STATIC_AST/);
  });

  it('3. runCliAudit enforces --fail-on-gate NO_GO and returns exit code 1 on empty target', async () => {
    const emptyOut = path.join(emptyFixtureDir, 'out');
    const result = await runCliAudit([
      '--repo', emptyFixtureDir,
      '--out', emptyOut,
      '--fail-on-gate', 'NO_GO',
    ]);

    assert.equal(result.verdict, 'NO_GO', 'Empty target should result in NO_GO verdict');
    assert.equal(result.gatePassed, false, 'Gate must not pass when threshold is met');
    assert.equal(result.exitCode, 1, 'Process exit code must be 1 to block CI/CD PR merge');

    const md = fs.readFileSync(result.summaryPath, 'utf-8');
    assert.match(md, /NO GO \(BLOCKED/);
    assert.match(md, /BLOCKED/);
  });

  it('4. runCliAudit supports Indonesian reporting via --locale id', async () => {
    const idOut = path.join(fixtureDir, 'out-id');
    const result = await runCliAudit([
      '--repo', fixtureDir,
      '--db', sqliteDbPath,
      '--out', idOut,
      '--locale', 'id',
    ]);

    assert.equal(result.verdict, 'GO');
    assert.equal(result.exitCode, 0);

    const md = fs.readFileSync(result.summaryPath, 'utf-8');
    assert.match(md, /Laporan Audit Arsitektur & Kualitas Perangkat Lunak/);
    assert.match(md, /SIAP UNTUK RILIS/);
    assert.match(md, /Buku Besar Bukti/);
  });

  it('5. Standalone process execution via tsx CLI works with clean exit codes', () => {
    const cliScriptPath = path.resolve('scripts/onespec-cli.ts');

    // Test --help flag
    const helpOutput = execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        cliScriptPath,
        '--help',
      ],
      { encoding: 'utf-8' }
    );
    assert.match(helpOutput, /ONESPEC SDLC STUDIO/);
    assert.match(helpOutput, /--repo <path>/);
    assert.match(helpOutput, /--fail-on-gate <level>/);

    // Test real execution on fixture
    const cliOut = path.join(fixtureDir, 'out-subprocess');
    const runOutput = execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        cliScriptPath,
        '--repo',
        fixtureDir,
        '--db',
        sqliteDbPath,
        '--out',
        cliOut,
      ],
      { encoding: 'utf-8' }
    );

    assert.match(runOutput, /QUALITY GATE EVALUATION/);
    assert.match(runOutput, /Gate Verdict\s+:\s+GO/);
    assert.match(runOutput, /Exit Code\s+:\s+0/);
    assert.ok(fs.existsSync(path.join(cliOut, 'system-ir.json')));
    assert.ok(fs.existsSync(path.join(cliOut, 'audit-summary.md')));
  });
});

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { regexRouteAnalyzer } from '../services/ast/regexRouteAnalyzer';
import {
  introspectDatabase,
  introspectSqliteCatalog,
  validateDbUriSecurity,
  parseOrmMigrationsFallback,
} from '../services/db/liveDbIntrospector';
import { parameterizeRoutePath } from '../services/crawler/navigation';
import { convertToSystemIr } from '../services/crawler/systemIrConverter';
import type { BlindCrawlResult } from '../types/sdlc';
import { isSystemIr } from '../types/systemIr';

describe('Sprint 2: Polyglot AST Engine & Read-Only Live DB Introspector Suite', () => {
  let tempDir: string;
  let sqliteDbPath: string;

  before(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-ast-test-'));

    // 1. Build Multi-file Express + Zod Fixture
    const srcDir = path.join(tempDir, 'src');
    const routesDir = path.join(srcDir, 'routes');
    const schemasDir = path.join(srcDir, 'schemas');
    fs.mkdirSync(routesDir, { recursive: true });
    fs.mkdirSync(schemasDir, { recursive: true });

    // Zod Schema in schemas/orderSchema.ts
    fs.writeFileSync(
      path.join(schemasDir, 'orderSchema.ts'),
      `import { z } from 'zod';
export const CreateOrderSchema = z.object({
  itemTitle: z.string().min(3).max(100),
  quantity: z.number().int().positive(),
  status: z.enum(['PENDING', 'PAID', 'CANCELLED']).optional(),
});
`
    );

    // Express Sub-Router in routes/orderRouter.ts
    fs.writeFileSync(
      path.join(routesDir, 'orderRouter.ts'),
      `import { Router } from 'express';
import { CreateOrderSchema } from '../schemas/orderSchema';

const router = Router();

// Route with cross-file Zod DTO
router.post('/:id', validate(CreateOrderSchema), (req, res) => {
  res.json({ success: true });
});

router.get('/summary', (req, res) => {
  res.json({ total: 10 });
});

export default router;
`
    );

    // Express App in src/app.ts (Mounting orderRouter with prefix)
    fs.writeFileSync(
      path.join(srcDir, 'app.ts'),
      `import express from 'express';
import orderRouter from './routes/orderRouter';

const app = express();
app.use('/api/v1/orders', orderRouter);

export default app;
`
    );

    // 2. Build Laravel multi-file Fixture
    const laravelRoutesDir = path.join(tempDir, 'routes');
    fs.mkdirSync(laravelRoutesDir, { recursive: true });
    fs.writeFileSync(
      path.join(laravelRoutesDir, 'api.php'),
      `<?php
use Illuminate\\Support\\Facades\\Route;

Route::prefix('api/v1/billing')->group(function () {
    Route::post('/invoices', [InvoiceController::class, 'store']);
    Route::get('/invoices/{id}', [InvoiceController::class, 'show']);
});
`
    );

    // 3. Build Prisma Schema Fixture
    const prismaDir = path.join(tempDir, 'prisma');
    fs.mkdirSync(prismaDir, { recursive: true });
    fs.writeFileSync(
      path.join(prismaDir, 'schema.prisma'),
      `datasource db {
  provider = "sqlite"
  url      = "file:./dev.db"
}

model Customer {
  id    Int     @id @default(autoincrement())
  email String  @unique
  name  String?
  orders Order[]
}

model Order {
  id         Int      @id @default(autoincrement())
  total      Float
  customer   Customer @relation(fields: [customerId], references: [id])
  customerId Int
}
`
    );

    // 4. Create SQLite live DB using node:sqlite DatabaseSync
    sqliteDbPath = path.join(tempDir, 'test.db');
    const db = new DatabaseSync(sqliteDbPath);
    db.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        total_amount REAL NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
      );
    `);
    db.close();
  });

  after(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  });

  describe('1. Cross-File Route Mount Prefix & Parameterization', () => {
    it('resolves Express prefix mounts across files (app.use + router.post)', async () => {
      const report = await regexRouteAnalyzer.analyzeDirectory(tempDir);

      // Verify route mount prefix merging: /api/v1/orders + /:id => /api/v1/orders/:id
      const postOrderRoute = report.routes.find(
        (r) => r.method === 'POST' && r.path === '/api/v1/orders/:id'
      );
      assert.ok(postOrderRoute, 'Must resolve merged cross-file route /api/v1/orders/:id');
      assert.equal(postOrderRoute.provenance, 'STATIC_AST');
      assert.ok(postOrderRoute.sourceFile.includes('orderRouter.ts'));
      assert.ok(postOrderRoute.snippet.length > 0);
      assert.ok(postOrderRoute.snippet.split('\n').length <= 3, 'Snippet must be <= 3 lines');

      // Verify GET /api/v1/orders/summary
      const getSummaryRoute = report.routes.find(
        (r) => r.method === 'GET' && r.path === '/api/v1/orders/summary'
      );
      assert.ok(getSummaryRoute, 'Must resolve merged cross-file route /api/v1/orders/summary');
    });

    it('resolves Laravel Route::prefix group routes and parameterizes {id} to :id', async () => {
      const report = await regexRouteAnalyzer.analyzeDirectory(tempDir);

      const postInvoice = report.routes.find(
        (r) => r.method === 'POST' && r.path === '/api/v1/billing/invoices'
      );
      assert.ok(postInvoice, 'Must find POST /api/v1/billing/invoices');
      assert.equal(postInvoice.provenance, 'STATIC_AST');

      const getInvoice = report.routes.find(
        (r) => r.method === 'GET' && r.path === '/api/v1/billing/invoices/:id'
      );
      assert.ok(getInvoice, 'Must parameterize {id} to :id -> /api/v1/billing/invoices/:id');
    });
  });

  describe('2. Cross-File DTO & Zod Schema Resolution', () => {
    it('extracts DTO fields across files and binds them to the route handler', async () => {
      const report = await regexRouteAnalyzer.analyzeDirectory(tempDir);

      const postOrderRoute = report.routes.find(
        (r) => r.method === 'POST' && r.path === '/api/v1/orders/:id'
      );
      assert.ok(postOrderRoute);
      assert.equal(postOrderRoute.boundDtoSchemaName, 'CreateOrderSchema');
      assert.ok(postOrderRoute.boundDtoFields, 'Must have bound DTO fields');

      const itemTitleField = postOrderRoute.boundDtoFields.find((f) => f.name === 'itemTitle');
      assert.ok(itemTitleField);
      assert.equal(itemTitleField.type, 'string');
      assert.equal(itemTitleField.required, true);
      assert.equal(itemTitleField.min, 3);
      assert.equal(itemTitleField.max, 100);

      const quantityField = postOrderRoute.boundDtoFields.find((f) => f.name === 'quantity');
      assert.ok(quantityField);
      assert.equal(quantityField.type, 'number');
      assert.equal(quantityField.required, true);

      const statusField = postOrderRoute.boundDtoFields.find((f) => f.name === 'status');
      assert.ok(statusField);
      assert.equal(statusField.required, false);
      assert.deepEqual(statusField.enumValues, ['PENDING', 'PAID', 'CANCELLED']);
    });
  });

  describe('3. Strict Read-Only Live DB Catalog Introspector', () => {
    it('introspects live SQLite metadata catalog with table_info and foreign_key_list', async () => {
      const tables = await introspectSqliteCatalog(sqliteDbPath);
      assert.equal(tables.length, 2);

      const usersTable = tables.find((t) => t.tableName === 'users');
      assert.ok(usersTable);
      assert.equal(usersTable.provenance, 'DB_CATALOG_LIVE');
      assert.deepEqual(usersTable.primaryKeys, ['id']);

      const ordersTable = tables.find((t) => t.tableName === 'orders');
      assert.ok(ordersTable);
      assert.equal(ordersTable.provenance, 'DB_CATALOG_LIVE');

      const userIdCol = ordersTable.columns.find((c) => c.name === 'user_id');
      assert.ok(userIdCol);
      assert.equal(userIdCol.isForeignKey, true);
      assert.equal(userIdCol.foreignKeyTarget?.table, 'users');
      assert.equal(userIdCol.foreignKeyTarget?.column, 'id');
    });

    it('enforces SSRF protection against cloud metadata database URIs', () => {
      const metadataResult = validateDbUriSecurity('postgresql://user:pass@169.254.169.254:5432/orders_db');
      assert.equal(metadataResult.isValid, false);
      assert.ok(metadataResult.error?.includes('Cloud metadata'));

      const googleInternalResult = validateDbUriSecurity('postgresql://user:pass@metadata.google.internal:5432/orders_db');
      assert.equal(googleInternalResult.isValid, false);

      const systemFileResult = validateDbUriSecurity('sqlite:///etc/passwd');
      assert.equal(systemFileResult.isValid, false);
      assert.ok(systemFileResult.error?.includes('system directory'));

      const validLocalResult = validateDbUriSecurity(sqliteDbPath);
      assert.equal(validLocalResult.isValid, true);
    });

    it('falls back to ORM migration parser when live DB is absent', async () => {
      const ormTables = await parseOrmMigrationsFallback(tempDir);
      assert.ok(ormTables.length >= 2);

      const customerTbl = ormTables.find((t) => t.tableName === 'Customer');
      assert.ok(customerTbl);
      assert.equal(customerTbl.provenance, 'ORM_MIGRATION_AST');
      assert.ok(customerTbl.columns.some((c) => c.name === 'email'));

      const orderTbl = ormTables.find((t) => t.tableName === 'Order');
      assert.ok(orderTbl);
      assert.equal(orderTbl.provenance, 'ORM_MIGRATION_AST');
      assert.ok(orderTbl.columns.some((c) => c.name === 'total'));
    });
  });

  describe('4. Hybrid Fusion into Canonical SystemIR', () => {
    it('fuses AST source code evidence with live crawl endpoints into unified SystemIR', () => {
      const mockCrawlResult: BlindCrawlResult = {
        targetUrl: 'http://localhost:3000',
        crawledAt: new Date().toISOString(),
        durationMs: 250,
        discoveredPages: ['/orders/999'],
        discoveredForms: [],
        inferredBusinessRules: [],
        inferredValidationContracts: [],
        baselineSummary: '',
        bpmnXml: '',
        domBindings: [],
        databaseTables: [
          {
            id: 'tbl-orders',
            tableName: 'orders',
            primaryKeys: ['id'],
            provenance: 'DB_CATALOG_LIVE',
            columns: [
              { name: 'id', type: 'INTEGER', isPrimaryKey: true, isForeignKey: false, isNullable: false },
              { name: 'user_id', type: 'INTEGER', isPrimaryKey: false, isForeignKey: true, isNullable: false },
            ],
          },
        ],
        extractedApis: [
          {
            id: 'api-orders-post',
            method: 'POST',
            path: '/api/v1/orders/999', // Live concrete URL discovered via Playwright
            controllerPath: 'src/routes/orderRouter.ts', // Fused from AST
            lineNumber: 10, // Fused from AST
            summary: 'Create/Update Order',
            linkedTestCaseIds: [],
            linkedRequirementId: 'REQ-01',
            requestBodySchema: {
              type: 'object',
              properties: {
                itemTitle: { type: 'string' },
                quantity: { type: 'number' },
              },
            },
            responseSchema: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
              },
            },
          },
        ],
        discoveredModules: [
          {
            moduleName: 'Order Module',
            pagePath: '/orders/999',
            headings: ['Order #999'],
            inputs: [{ name: 'itemTitle', selector: 'input[name="itemTitle"]', type: 'text', required: true }],
            buttons: ['Submit Order'],
            tabs: [],
            tables: [],
            apis: [{ method: 'POST', path: '/api/v1/orders/999', status: 200 }],
          },
        ],
      };

      const systemIr = convertToSystemIr(mockCrawlResult);
      assert.equal(isSystemIr(systemIr), true);

      // Verify endpoint fusion
      const fusedEndpoint = systemIr.endpoints.find((ep) => ep.path === '/api/v1/orders/:id');
      assert.ok(fusedEndpoint, 'Endpoint path must be parameterized');
      assert.equal(fusedEndpoint.method, 'POST');
      assert.equal(fusedEndpoint.sourceLocation, 'src/routes/orderRouter.ts:10');
      assert.ok(fusedEndpoint.requestSchema);
      assert.ok(fusedEndpoint.responseSchema);

      // Verify physical DB table with DB_CATALOG_LIVE provenance
      const orderEntity = systemIr.entities.find((e) => e.name === 'orders');
      assert.ok(orderEntity);
      assert.equal(orderEntity.kind, 'PHYSICAL_DB_TABLE');
      assert.equal(orderEntity.source, 'DB_CATALOG_LIVE');
      assert.equal(orderEntity.provenance, 'DB_CATALOG_LIVE');
    });
  });

  describe('V3-12: Honest RegexRouteAnalyzer — Spring Boot, Django/Flask & Coverage Matrix', () => {
    it('extracts ASP.NET Core controller attributes and Minimal API mappings', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-csharp-'));
      try {
        fs.writeFileSync(path.join(dir, 'Orders.cs'), '[Route("api/orders")] public class OrdersController { [HttpGet("{id}")] public Task Get(int id) => Task.CompletedTask; [HttpPost] public Task Create() => Task.CompletedTask; } app.MapPut("/api/items/{id}", handler); app.MapDelete("/api/items/{id}", handler);');
        const report = await regexRouteAnalyzer.analyzeDirectory(dir);
        assert.ok(report.routes.some((route) => route.framework === 'ASP.NET Core' && route.method === 'GET' && route.rawPath.includes('api/orders')));
        assert.ok(report.routes.some((route) => route.framework === 'ASP.NET Core' && route.method === 'PUT'));
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    });
    it('extracts Spring Boot @RestController, Django urlpatterns, Flask Blueprints with fileLine, confidence, and skippedFiles', async () => {
      const polyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-v3-12-poly-'));
      try {
        fs.mkdirSync(path.join(polyDir, 'java'), { recursive: true });
        fs.mkdirSync(path.join(polyDir, 'py'), { recursive: true });

        fs.writeFileSync(
          path.join(polyDir, 'java/OrderController.java'),
          `package com.acme.orders;
import org.springframework.web.bind.annotation.*;

public class CreateOrderDto {
  @NotBlank
  private String orderCode;
}

@RestController
@RequestMapping("/api/v2/orders")
public class OrderController {
  @GetMapping("/{id}")
  public Order find(@PathVariable("id") String id) { return null; }

  @PostMapping
  public Order create(@RequestBody CreateOrderDto dto) { return null; }
}
`
        );

        fs.writeFileSync(
          path.join(polyDir, 'py/routes.py'),
          `from flask import Blueprint
from django.urls import path
bp = Blueprint('billing', __name__, url_prefix='/flask')

@bp.route('/invoices/<int:id>', methods=['POST'])
def create_invoice():
    pass

urlpatterns = [
    path('django/invoices/<int:id>/', views.detail),
]
`
        );

        fs.writeFileSync(path.join(polyDir, 'unsupported.rb'), "get '/ruby/ping' => 'ping#index'\n");

        const report = await regexRouteAnalyzer.analyzeDirectory(polyDir);
        assert.equal(report.analyzerEngine, 'REGEX_ROUTE_ANALYZER');
        assert.ok(report.supportedFrameworks.includes('Spring Boot'));
        assert.ok(report.supportedFrameworks.includes('Django'));
        assert.ok(report.supportedFrameworks.includes('Flask'));

        const spGet = report.routes.find((r) => r.method === 'GET' && r.path === '/api/v2/orders/:id');
        const spPost = report.routes.find((r) => r.method === 'POST' && r.path === '/api/v2/orders');
        const flaskPost = report.routes.find((r) => r.method === 'POST' && r.path === '/flask/invoices/:id');
        const djangoGet = report.routes.find((r) => r.path === '/django/invoices/:id');

        assert.ok(spGet && spGet.fileLine.includes('java/OrderController.java:') && spGet.confidence > 0);
        assert.ok(spPost && spPost.boundDtoSchemaName === 'CreateOrderDto');
        assert.ok(spPost.boundDtoFields?.some((f) => f.name === 'orderCode' && f.required));
        assert.ok(flaskPost && flaskPost.framework === 'Flask');
        assert.ok(djangoGet && djangoGet.framework === 'Django');
        assert.ok(report.coverage.skippedFiles.some((s) => s.file.endsWith('unsupported.rb')));
        assert.ok(report.coverage.grepRouteCandidateCount >= report.routes.length);
      } finally {
        fs.rmSync(polyDir, { recursive: true, force: true });
      }
    });
  });
});

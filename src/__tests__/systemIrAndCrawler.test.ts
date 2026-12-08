import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parameterizeRoutePath,
  normalizeDiscoveredRoutePath,
  CausalNetworkCaptureSession,
  inferJsonSchema,
  sanitizeRuntimeErrorMessage,
  PLAYWRIGHT_MISSING_BINARY_MESSAGE,
} from '../services/crawler';
import {
  convertToSystemIr,
  extractSystemIrModules,
  extractSystemIrEndpoints,
  extractSystemIrEntities,
  extractSystemIrValidationRules,
} from '../services/crawler/systemIrConverter';
import { isSystemIr, SystemIR } from '../types/systemIr';
import type { BlindCrawlResult, DatabaseErdTable, DiscoveredApiEndpoint } from '../types/sdlc';
import {
  normalizeEndpointPath,
  getEndpointIdentityKey,
  canonicalizeAndReindexEndpoints,
} from '../lib/endpointCanonicalizer';

describe('Canonical System IR & Unified Live SPA Crawler Suite', () => {
  describe('1. Route Parameterizer (parameterizeRoutePath)', () => {
    it('parameterizes numeric IDs and preserves surrounding segments', () => {
      assert.equal(parameterizeRoutePath('/orders/12345'), '/orders/:id');
      assert.equal(parameterizeRoutePath('/api/v1/users/99/profile'), '/api/v1/users/:id/profile');
      assert.equal(parameterizeRoutePath('/items/1/subitems/2'), '/items/:id/subitems/:id');
    });

    it('parameterizes standard UUID (v4) segments', () => {
      assert.equal(
        parameterizeRoutePath('/users/550e8400-e29b-41d4-a716-446655440000'),
        '/users/:id'
      );
      assert.equal(
        parameterizeRoutePath('/tenants/a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d/settings'),
        '/tenants/:id/settings'
      );
    });

    it('parameterizes 24-character hex MongoDB ObjectIDs', () => {
      assert.equal(parameterizeRoutePath('/products/507f1f77bcf86cd799439011'), '/products/:id');
      assert.equal(
        parameterizeRoutePath('/catalog/64b8a21f7c1d4e0012345678/reviews'),
        '/catalog/:id/reviews'
      );
    });

    it('preserves SPA hash routes and parameterizes the inner path', () => {
      assert.equal(parameterizeRoutePath('#/orders/123'), '#/orders/:id');
      assert.equal(parameterizeRoutePath('/app/#/orders/12345/details'), '/app/#/orders/:id/details');
      assert.equal(
        parameterizeRoutePath('#/users/550e8400-e29b-41d4-a716-446655440000'),
        '#/users/:id'
      );
    });

    it('strictly preserves semantic human words (create, new, settings, edit, list)', () => {
      assert.equal(parameterizeRoutePath('/orders/create'), '/orders/create');
      assert.equal(parameterizeRoutePath('/users/new'), '/users/new');
      assert.equal(parameterizeRoutePath('/admin/settings'), '/admin/settings');
      assert.equal(parameterizeRoutePath('/reports/daily/summary'), '/reports/daily/summary');
    });

    it('strips query strings and trailing slashes correctly', () => {
      assert.equal(parameterizeRoutePath('/orders/12345/?tab=details&sort=asc'), '/orders/:id');
      assert.equal(parameterizeRoutePath('/users/99/'), '/users/:id');
      assert.equal(parameterizeRoutePath(''), '/');
    });
  });

  describe('2. Module Deduplication & Canonical Parameterized Grouping', () => {
    it('deduplicates multiple concrete detail URLs into a single parameterized SystemIrModule', () => {
      const mockResult: BlindCrawlResult = {
        targetUrl: 'http://localhost:3000',
        crawledAt: new Date().toISOString(),
        durationMs: 120,
        discoveredPages: [
          '/orders/1',
          '/orders/2',
          '/orders/3',
          '/orders/create',
        ],
        discoveredForms: [],
        extractedApis: [],
        inferredBusinessRules: [],
        inferredValidationContracts: [],
        baselineSummary: '',
        bpmnXml: '',
        databaseTables: [],
        domBindings: [],
        discoveredModules: [
          {
            moduleName: 'Detail Pesanan',
            pagePath: '/orders/1',
            headings: ['Pesanan #1'],
            inputs: [{ name: 'notes', selector: 'input[name="notes"]', type: 'text', required: false }],
            buttons: ['Simpan'],
            tabs: ['Riwayat'],
            tables: [],
            apis: [],
          },
          {
            moduleName: 'Detail Pesanan',
            pagePath: '/orders/2',
            headings: ['Pesanan #2'],
            inputs: [{ name: 'notes', selector: 'input[name="notes"]', type: 'text', required: false }],
            buttons: ['Simpan'],
            tabs: ['Riwayat'],
            tables: [],
            apis: [],
          },
          {
            moduleName: 'Buat Pesanan',
            pagePath: '/orders/create',
            headings: ['Buat Pesanan Baru'],
            inputs: [{ name: 'customer', selector: 'input[name="customer"]', type: 'text', required: true }],
            buttons: ['Submit Pesanan'],
            tabs: [],
            tables: [],
            apis: [],
          },
        ],
      };

      const { modules } = extractSystemIrModules(mockResult);

      // Should have 2 unique modules: /orders/:id and /orders/create
      const orderDetailMod = modules.find((m) => m.routePath === '/orders/:id');
      const orderCreateMod = modules.find((m) => m.routePath === '/orders/create');

      assert.ok(orderDetailMod, 'Module /orders/:id must be created');
      assert.ok(orderCreateMod, 'Module /orders/create must be created');
      assert.equal(modules.length, 2, 'Should not explode into 4 duplicate modules');

      // The detail module aggregates all concrete paths
      assert.ok(orderDetailMod.rawRoutePaths.includes('/orders/1'));
      assert.ok(orderDetailMod.rawRoutePaths.includes('/orders/2'));
      assert.equal(orderDetailMod.provenance, 'DEEP_SPA_CRAWL');
    });
  });

  describe('3. Strict Data Model Separation (PHYSICAL_DB_TABLE vs API_PAYLOAD_MODEL)', () => {
    it('bifurcates live DB tables from inferred API payload models without conflation', () => {
      const mockResult: BlindCrawlResult = {
        targetUrl: 'http://localhost:3000',
        crawledAt: new Date().toISOString(),
        durationMs: 150,
        discoveredPages: ['/orders'],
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
            rowCountEstimate: 1420,
            columns: [
              { name: 'id', type: 'INTEGER', isPrimaryKey: true, isForeignKey: false, isNullable: false },
              { name: 'user_id', type: 'INTEGER', isPrimaryKey: false, isForeignKey: true, isNullable: false, foreignKeyTarget: { table: 'users', column: 'id' } },
              { name: 'total_amount', type: 'DECIMAL(10,2)', isPrimaryKey: false, isForeignKey: false, isNullable: false },
              { name: 'created_at', type: 'TIMESTAMP', isPrimaryKey: false, isForeignKey: false, isNullable: true },
            ],
          },
        ],
        extractedApis: [
          {
            id: 'api-get-order',
            method: 'GET',
            path: '/api/v1/orders/123',
            controllerPath: 'src/controllers/OrderController.ts',
            lineNumber: 45,
            summary: 'Fetch order payload',
            linkedTestCaseIds: [],
            linkedRequirementId: 'REQ-01',
            responseSchema: {
              type: 'object',
              properties: {
                orderNumber: { type: 'string' },
                status: { type: 'string' },
                items: { type: 'array' },
              },
            },
          },
        ],
      };

      const { modules } = extractSystemIrModules(mockResult);
      const entities = extractSystemIrEntities(mockResult, modules);

      // Verify physical DB table
      const physicalTbl = entities.find((e) => e.name === 'orders');
      assert.ok(physicalTbl, 'Physical table "orders" must exist');
      assert.equal(physicalTbl.kind, 'PHYSICAL_DB_TABLE');
      assert.equal(physicalTbl.source, 'DB_CATALOG_LIVE');
      assert.equal(physicalTbl.provenance, 'DB_CATALOG_LIVE');
      assert.equal(physicalTbl.fields.length, 4);
      assert.equal(physicalTbl.rowCountEstimate, 1420);

      const userIdField = physicalTbl.fields.find((f) => f.name === 'user_id');
      assert.ok(userIdField?.foreignKey);
      assert.equal(userIdField?.references?.entity, 'users');

      // Verify inferred API payload model
      const apiModel = entities.find((e) => e.kind === 'API_PAYLOAD_MODEL');
      assert.ok(apiModel, 'API payload model must exist');
      assert.equal(apiModel.source, 'INFERRED_HAR');
      assert.equal(apiModel.provenance, 'INFERRED_HAR');
      assert.ok(apiModel.name.includes('PayloadModel'));
      assert.ok(apiModel.fields.some((f) => f.name === 'orderNumber'));

      // Ensure zero overlap in kind
      assert.equal(entities.filter((e) => e.kind === 'PHYSICAL_DB_TABLE').length, 1);
      assert.equal(entities.filter((e) => e.kind === 'API_PAYLOAD_MODEL').length, 1);
    });
  });

  describe('4. Causal Window Network Capture & JSON Schema Inference', () => {
    it('manages causal action windows and tags recorded requests', () => {
      const session = new CausalNetworkCaptureSession();

      // Initially default state
      assert.equal(session.getCurrentActionType(), 'INITIAL_LOAD');

      // Start action: TAB_SWITCH
      session.startWindow('TAB_SWITCH', 'TAB_SWITCH: Riwayat Pesanan', 'tab-history-btn');
      assert.equal(session.getCurrentActionType(), 'TAB_SWITCH');
      assert.equal(session.getCurrentTriggerAction(), 'TAB_SWITCH: Riwayat Pesanan');
      assert.equal(session.getCurrentTriggerControlId(), 'tab-history-btn');

      // Record a request inside this window
      session.recordRequest({
        method: 'GET',
        url: 'http://localhost:3000/api/orders/1/history',
        path: '/api/orders/1/history',
        status: 200,
      });

      const captured = session.getAllRequests();
      assert.equal(captured.length, 1);
      assert.equal(captured[0].causalActionType, 'TAB_SWITCH');
      assert.equal(captured[0].triggerControlId, 'tab-history-btn');
      assert.equal(captured[0].triggerAction, 'TAB_SWITCH: Riwayat Pesanan');

      // Start a new action: BUTTON_ACTION (replaces active action)
      session.startWindow('BUTTON_ACTION', 'CLICK: Simpan', 'btn-save');
      assert.equal(session.getCurrentActionType(), 'BUTTON_ACTION');
      assert.equal(session.getCurrentTriggerControlId(), 'btn-save');

      session.endWindow();
      assert.equal(session.getCurrentActionType(), 'INITIAL_LOAD');
      assert.equal(session.getCurrentTriggerControlId(), undefined);
    });

    it('infers recursive JSON schema strictly capped at depth 4', () => {
      const deepNestedObj = {
        level1: {
          level2: {
            level3: {
              level4: {
                level5: {
                  tooDeep: 'should-be-truncated',
                },
              },
            },
          },
        },
      };

      const schema = inferJsonSchema(deepNestedObj);
      assert.equal(schema.type, 'object');

      // Verify depth 4 recursion without stack overflow or exceeding depth limit
      const properties = schema.properties as Record<string, any>;
      assert.ok(properties.level1);
      assert.ok(properties.level1.properties.level2);
      assert.ok(properties.level1.properties.level2.properties.level3);
      // Level 4 reaches max depth (depth >= 4) so it is capped as { type: 'object' } without recursive properties
      assert.equal(properties.level1.properties.level2.properties.level3.properties.level4.type, 'object');
      assert.equal(properties.level1.properties.level2.properties.level3.properties.level4.properties, undefined);
    });
  });

  describe('5. End-to-End SystemIR Conversion & Contract Validation', () => {
    it('converts crawl result to valid Canonical SystemIR passing isSystemIr guard', () => {
      const crawlResult: BlindCrawlResult = {
        targetUrl: 'https://staging.enterprise-app.com',
        appName: 'Enterprise Portal',
        crawledAt: '2026-11-24T12:00:00.000Z',
        durationMs: 450,
        discoveredPages: ['/dashboard', '/orders/101', '/orders/102'],
        discoveredForms: [
          {
            formId: 'form-login',
            action: '/api/v1/auth/login',
            method: 'POST',
            inputs: [
              { name: 'username', selector: 'input[name="username"]', type: 'text', required: true },
              { name: 'password', selector: 'input[name="password"]', type: 'password', required: true },
            ],
            submitSelector: 'button[type="submit"]',
          },
        ],
        extractedApis: [
          {
            id: 'api-orders-id',
            method: 'GET',
            path: '/api/v1/orders/101',
            controllerPath: 'OrderController.ts',
            lineNumber: 12,
            summary: 'Get order by id',
            linkedTestCaseIds: [],
            linkedRequirementId: 'REQ-01',
            authRequired: true,
          },
        ],
        inferredBusinessRules: [],
        inferredValidationContracts: [
          {
            ruleId: 'VR-01',
            userStoryId: 'REQ-01',
            fieldName: 'username',
            dataType: 'string',
            constraintExpression: 'NOT_EMPTY',
            errorCode: 'ERR_EMPTY_USER',
            httpStatus: 400,
            exactUiErrorString: 'Nama pengguna wajib diisi',
          },
          // Framework noise that must be filtered
          {
            ruleId: 'VR-02',
            userStoryId: 'REQ-02',
            fieldName: 'radix-:r1:',
            dataType: 'string',
            constraintExpression: 'radix-internal',
            errorCode: 'ERR_NOISE',
            httpStatus: 400,
            exactUiErrorString: 'noise',
          },
        ],
        baselineSummary: 'System Baseline',
        bpmnXml: '<definitions />',
        databaseTables: [
          {
            id: 'tbl-users',
            tableName: 'users',
            primaryKeys: ['id'],
            columns: [
              { name: 'id', type: 'INTEGER', isPrimaryKey: true, isForeignKey: false, isNullable: false },
              { name: 'email', type: 'VARCHAR', isPrimaryKey: false, isForeignKey: false, isNullable: false },
            ],
          },
        ],
        domBindings: [],
        discoveredModules: [
          {
            moduleName: 'Detail Pesanan',
            pagePath: '/orders/101',
            headings: ['Pesanan #101'],
            inputs: [{ name: 'item_qty', selector: 'input[name="item_qty"]', type: 'number', required: true }],
            buttons: ['Update Qty'],
            tabs: ['Details'],
            tables: [{ tableName: 'Items', columns: ['Item', 'Qty', 'Price'] }],
            apis: [{ method: 'GET', path: '/api/v1/orders/101', status: 200 }],
          },
        ],
      };

      const systemIr = convertToSystemIr(crawlResult, {
        appName: 'Enterprise Portal',
        targetUrl: 'https://staging.enterprise-app.com',
      });

      // Type guard verification
      assert.equal(isSystemIr(systemIr), true, 'Output must pass isSystemIr type guard');

      // Version and metadata
      assert.equal(systemIr.version, '1.0.0');
      assert.equal(systemIr.appName, 'Enterprise Portal');
      assert.equal(systemIr.targetUrl, 'https://staging.enterprise-app.com');

      // Verify modules parameterization
      assert.ok(systemIr.modules.length >= 1);
      const orderModule = systemIr.modules.find((m) => m.routePath === '/orders/:id');
      assert.ok(orderModule, 'Route /orders/:id must be created');
      assert.equal(orderModule.provenance, 'DEEP_SPA_CRAWL');

      // Verify endpoints parameterization
      assert.ok(systemIr.endpoints.length >= 1);
      const orderEp = systemIr.endpoints.find((ep) => ep.path === '/api/v1/orders/:id');
      assert.ok(orderEp, 'Endpoint /api/v1/orders/:id must be parameterized');
      assert.equal(orderEp.authRequired, true);

      // Verify entities
      assert.ok(systemIr.entities.length >= 1);
      const userTable = systemIr.entities.find((e) => e.name === 'users');
      assert.ok(userTable);
      assert.equal(userTable.kind, 'PHYSICAL_DB_TABLE');
      assert.equal(userTable.source, 'DB_CATALOG_LIVE');

      // Verify validation rule noise filtering: VR-01 included, radix noise excluded
      assert.equal(systemIr.validationRules.length, 1);
      assert.equal(systemIr.validationRules[0].field, 'username');
      assert.equal(systemIr.validationRules[0].errorMessage, 'Nama pengguna wajib diisi');

      // Verify stats integrity
      assert.equal(systemIr.stats.totalModules, systemIr.modules.length);
      assert.equal(systemIr.stats.totalEndpoints, systemIr.endpoints.length);
      assert.equal(systemIr.stats.totalPhysicalTables, 1);
      assert.equal(systemIr.stats.totalValidationRules, 1);
    });
  });

  describe('5. Playwright Browser Launcher & Error Sanitizer', () => {
    it('sanitizes missing executable errors into clear actionable message', () => {
      const rawError = `browserType.launch: Executable doesn't exist at /Users/user/Library/Caches/ms-playwright/chromium_headless_shell-1169/chrome-mac/headless_shell
╔═════════════════════════════════════════════════════════════════════════╗
║ Looks like Playwright was just installed or updated.                   ║
║ Please run the following command to download new browsers:             ║
║                                                                         ║
║     npx playwright install                                              ║
║                                                                         ║
║ <3 Playwright Team                                                      ║
╚═════════════════════════════════════════════════════════════════════════╝`;

      const sanitized = sanitizeRuntimeErrorMessage(rawError);
      assert.equal(sanitized, PLAYWRIGHT_MISSING_BINARY_MESSAGE);
    });

    it('strips Unicode box-drawing characters and Playwright footer from arbitrary errors', () => {
      const rawError = `Error: Something went wrong
╔═══════════════════════════════════╗
║ Custom internal failure details   ║
║ <3 Playwright Team                ║
╚═══════════════════════════════════╝`;

      const sanitized = sanitizeRuntimeErrorMessage(rawError);
      assert.ok(!sanitized.includes('╔'));
      assert.ok(!sanitized.includes('╚'));
      assert.ok(!sanitized.includes('Playwright Team'));
      assert.ok(sanitized.includes('Error: Something went wrong'));
    });

    it('handles Error objects and null/undefined values cleanly', () => {
      assert.equal(sanitizeRuntimeErrorMessage(null), '');
      assert.equal(sanitizeRuntimeErrorMessage(undefined), '');
      assert.equal(sanitizeRuntimeErrorMessage(new Error('Connection refused')), 'Connection refused');
    });
  });

  describe('6. Canonical Endpoint Deduplicator & Re-Indexer (canonicalizeAndReindexEndpoints)', () => {
    it('normalizes paths by stripping host, duplicate slashes, and trailing slashes', () => {
      assert.equal(normalizeEndpointPath('http://localhost:3000/api/users//'), '/api/users');
      assert.equal(normalizeEndpointPath('https://staging.company.id/api/v1/orders/'), '/api/v1/orders');
      assert.equal(normalizeEndpointPath('api/v1/products/'), '/api/v1/products');
      assert.equal(normalizeEndpointPath('/'), '/');
    });

    it('generates consistent identity keys for endpoints', () => {
      assert.equal(getEndpointIdentityKey({ method: 'get', path: '/api/users/' }), 'GET /api/users');
      assert.equal(getEndpointIdentityKey({ endpoint: 'POST /api/orders' }), 'POST /api/orders');
    });

    it('merges duplicate endpoints (such as duplicate EP-09) and eliminates key collisions', () => {
      const dirtyEndpoints: any[] = [
        {
          id: 'EP-01',
          method: 'GET',
          path: '/api/v1/profile',
          summary: 'Get user profile',
          controllerPath: 'src/controllers/user.ts',
          lineNumber: 10,
          sourceLocation: 'src/controllers/user.ts:10',
          authRequired: true,
        },
        // Duplicate EP-09 from static AST scan
        {
          id: 'EP-09',
          method: 'POST',
          path: '/api/v1/orders/',
          summary: 'Create order (AST)',
          controllerPath: 'src/controllers/order.ts',
          lineNumber: 45,
          sourceLocation: 'src/controllers/order.ts:45',
          linkedTestCaseIds: ['TC-009'],
          authRequired: true,
        },
        // Duplicate EP-09 from live network capture (different casing, trailing slash, richer schema)
        {
          id: 'EP-09',
          method: 'post',
          path: '/api/v1/orders',
          summary: 'Create order (Crawl)',
          controllerPath: '',
          requestBodySchema: {
            type: 'object',
            properties: { total: { type: 'number' }, items: { type: 'array' } },
            required: ['total'],
          },
          responseSchemas: {
            '201': { description: 'Created', schema: { type: 'object' } },
          },
          linkedTestCaseIds: ['TC-010'],
          authRequired: true,
        },
        // Another duplicate endpoint with different ID
        {
          id: 'EP-15',
          method: 'POST',
          path: 'https://staging.internal/api/v1/orders',
          summary: 'Duplicate orders endpoint with absolute URL',
          authRequired: true,
        },
      ];

      const canonical = canonicalizeAndReindexEndpoints(dirtyEndpoints);

      // Must be deduplicated down to 2 distinct endpoints (/api/v1/profile and /api/v1/orders)
      assert.equal(canonical.length, 2);

      // Verify all IDs are 100% unique and sequential
      const ids = canonical.map((e) => e.id);
      const uniqueIds = new Set(ids);
      assert.equal(uniqueIds.size, canonical.length, 'All endpoint IDs must be strictly unique');
      assert.equal(canonical[0].id, 'EP-01');
      assert.equal(canonical[1].id, 'EP-02');

      // Verify merged metadata on the orders endpoint
      const orderEp = canonical.find((e) => e.path === '/api/v1/orders');
      assert.ok(orderEp, 'Orders endpoint must exist');
      assert.equal(orderEp.method, 'POST');
      // Should preserve AST controllerPath & sourceLocation
      assert.equal(orderEp.controllerPath, 'src/controllers/order.ts');
      assert.equal(orderEp.sourceLocation, 'src/controllers/order.ts:45');
      // Should preserve rich schema from network capture
      assert.ok(orderEp.requestBodySchema);
      assert.deepEqual((orderEp.requestBodySchema as any).required, ['total']);
      // Should combine linkedTestCaseIds without duplicates
      assert.ok(orderEp.linkedTestCaseIds?.includes('TC-009'));
      assert.ok(orderEp.linkedTestCaseIds?.includes('TC-010'));
    });
  });
});

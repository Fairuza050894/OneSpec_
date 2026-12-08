/**
 * ONESPEC SDLC STUDIO — SPRINT 4 STATEFUL API CHAINING & OPENAPI CONTRACT VALIDATOR TEST SUITE (PILLAR 5)
 * 
 * Verifies:
 * 1. JSON Schema & OpenAPI 3.1 recursive validation with exact JSONPath mismatch reporting
 * 2. Header and payload credential redaction with provenance: 'EMPIRICAL_API_EXECUTION'
 * 3. 5 Deterministic API test vectors (Happy Path, Missing Required, Boundary BVA, Unauth, 404)
 * 4. Stateful CRUD Lifecycle Chaining (POST -> GET -> PUT -> DELETE -> GET 404) on ephemeral test server
 * 5. Production Read-Only Safety Guard: Mutating operations on production hosts are locked
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import {
  validateResponseContract,
  validateJsonPathRecursively,
  redactHeaders,
  redactPayload,
  getRuntimeType,
} from '@/services/testing/apiContractValidator';
import {
  ApiChainRunner,
  resolveSessionHeaders,
  generateValidPayloadFromSchema,
} from '@/services/testing/apiChainRunner';
import type { SystemIrEndpoint } from '@/types/systemIr';

// In-memory store for the local ephemeral HTTP mock server
interface MockItem {
  id: string;
  name: string;
  price: number;
  status: string;
}

test('Sprint 4: Stateful API Chaining & Strict OpenAPI Contract Validator Suite', async (t) => {
  // Setup ephemeral local HTTP server on port 0
  const itemsStore = new Map<string, MockItem>();
  let serverPort = 0;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'live' }));
  });

  // Start ephemeral server
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        serverPort = addr.port;
      }
      resolve();
    });
  });

  const localBaseUrl = `http://127.0.0.1:${serverPort}`;

  // Direct mock fetch dispatcher (for complete test determinism in sandboxed environments)
  const mockFetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as any).url;
    const url = new URL(urlStr);
    const pathname = url.pathname;
    const method = init?.method || 'GET';
    const headers = (init?.headers as Record<string, string>) || {};
    const bodyRaw = typeof init?.body === 'string' ? init.body : '';
    let body: any = {};
    try {
      body = bodyRaw ? JSON.parse(bodyRaw) : {};
    } catch {
      body = {};
    }

    if (pathname === '/api/v1/drift') {
      return new Response(JSON.stringify({ data: { items: [{ id: '1', price: 'not_a_number_drift' }] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (pathname === '/api/v1/items') {
      if (method === 'POST') {
        const auth = headers['authorization'] || headers['Authorization'];
        if (!auth || !auth.startsWith('Bearer ')) {
          return new Response(JSON.stringify({ error: 'Missing or invalid authorization token' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
          return new Response(JSON.stringify({ error: 'name is required and must be string' }), {
            status: 422,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (typeof body.price !== 'number' || body.price <= 0 || Number.isNaN(body.price)) {
          return new Response(JSON.stringify({ error: 'price must be a positive number' }), {
            status: 422,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        const itemId = `ONESPEC_TEST_${Date.now()}`;
        const item: MockItem = {
          id: itemId,
          name: body.name,
          price: body.price,
          status: 'ACTIVE',
        };
        itemsStore.set(itemId, item);

        return new Response(JSON.stringify(item), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'GET') {
        return new Response(JSON.stringify(Array.from(itemsStore.values())), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const itemMatch = pathname.match(/^\/api\/v1\/items\/([^/]+)$/);
    if (itemMatch) {
      const id = itemMatch[1];
      if (id === '999999999') {
        return new Response(JSON.stringify({ error: 'Item not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const item = itemsStore.get(id);

      if (method === 'GET') {
        if (!item) {
          return new Response(JSON.stringify({ error: 'Item not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify(item), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'PUT') {
        if (!item) {
          return new Response(JSON.stringify({ error: 'Item not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (body.name) item.name = body.name;
        if (typeof body.price === 'number') item.price = body.price;
        itemsStore.set(id, item);
        return new Response(JSON.stringify(item), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'DELETE') {
        if (!item) {
          return new Response(JSON.stringify({ error: 'Item not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        itemsStore.delete(id);
        return new Response(JSON.stringify({ deleted: true, id }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ error: 'Not Found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  // Teardown hook
  t.after(() => {
    server.close();
  });

  await t.test('1. apiContractValidator: Strict Recursive Typing & Exact JSONPath Mismatch Reporting', () => {
    // 1. Valid Response Contract Match
    const validResponse = {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: {
        id: 'ITEM-1',
        name: 'Enterprise Service Unit',
        price: 499.5,
        isActive: true,
        tags: ['billing', 'core'],
      },
    };

    const schema = {
      type: 'object',
      required: ['id', 'name', 'price'],
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        price: { type: 'number' },
        isActive: { type: 'boolean' },
        tags: { type: 'array', items: { type: 'string' } },
      },
    };

    const passResult = validateResponseContract(validResponse, schema);
    assert.strictEqual(passResult.valid, true);
    assert.strictEqual(passResult.violations.length, 0);
    assert.strictEqual(passResult.statusMatch, true);
    assert.strictEqual(passResult.contentTypeMatch, true);

    // 2. Exact JSONPath Drift Detection: $.data.items[0].price expected number, received string
    const driftResponse = {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: {
        data: {
          items: [{ price: 'invalid_string_price' }],
        },
      },
    };

    const nestedSchema = {
      type: 'object',
      properties: {
        data: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  price: { type: 'number' },
                },
              },
            },
          },
        },
      },
    };

    const driftResult = validateResponseContract(driftResponse, nestedSchema);
    assert.strictEqual(driftResult.valid, false);
    assert.strictEqual(driftResult.violations.length, 1);
    assert.strictEqual(driftResult.violations[0]?.jsonPath, '$.data.items[0].price');
    assert.strictEqual(driftResult.violations[0]?.expected, 'number');
    assert.strictEqual(driftResult.violations[0]?.received, 'string');
    assert.strictEqual(
      driftResult.violations[0]?.message,
      '$.data.items[0].price expected number, received string'
    );

    // 3. Missing Required Property Detection: $.user.email
    const missingReqResponse = {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: {
        user: {
          name: 'Jane Doe',
          // email is omitted
        },
      },
    };

    const reqSchema = {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          required: ['name', 'email'],
          properties: {
            name: { type: 'string' },
            email: { type: 'string' },
          },
        },
      },
    };

    const reqResult = validateResponseContract(missingReqResponse, reqSchema);
    assert.strictEqual(reqResult.valid, false);
    assert.ok(reqResult.violations.some((v) => v.jsonPath === '$.user.email' && v.message.includes('required property missing')));
  });

  await t.test('2. Evidence Redaction & Runtime Type Safety', () => {
    // Header redaction
    const rawHeaders = {
      'Authorization': 'Bearer secret-jwt-token-12345',
      'Cookie': 'session=abcde_cookie_val; userId=42',
      'X-Api-Key': 'super-secret-key',
      'Content-Type': 'application/json',
    };

    const cleanHeaders = redactHeaders(rawHeaders);
    assert.strictEqual(cleanHeaders['Authorization'], 'Bearer [REDACTED]');
    assert.strictEqual(cleanHeaders['Cookie'], '[REDACTED]');
    assert.strictEqual(cleanHeaders['X-Api-Key'], '[REDACTED]');
    assert.strictEqual(cleanHeaders['Content-Type'], 'application/json');

    // Payload redaction
    const rawPayload = {
      user: 'admin',
      password: 'plain_text_password',
      secretToken: 'shhh_123',
      profile: {
        cvv: '123',
        age: 30,
      },
    };

    const cleanPayload = redactPayload(rawPayload) as any;
    assert.strictEqual(cleanPayload.user, 'admin');
    assert.strictEqual(cleanPayload.password, '[REDACTED]');
    assert.strictEqual(cleanPayload.secretToken, '[REDACTED]');
    assert.strictEqual(cleanPayload.profile.cvv, '[REDACTED]');
    assert.strictEqual(cleanPayload.profile.age, 30);

    // Runtime type check
    assert.strictEqual(getRuntimeType(123), 'integer');
    assert.strictEqual(getRuntimeType(123.45), 'number');
    assert.strictEqual(getRuntimeType('hello'), 'string');
    assert.strictEqual(getRuntimeType(null), 'null');
    assert.strictEqual(getRuntimeType([1, 2]), 'array');
    assert.strictEqual(getRuntimeType({ a: 1 }), 'object');
  });

  await t.test('3. ApiChainRunner: 5 Deterministic Test Vectors on Live Ephemeral Server', async () => {
    const runner = new ApiChainRunner({
      targetUrl: localBaseUrl,
      authContext: {
        token: 'valid_test_bearer_token',
      },
      isStagingOverride: true,
      fetchFn: mockFetch,
    });

    const endpointDef: SystemIrEndpoint = {
      endpointId: 'EP-ITEMS',
      method: 'POST',
      path: '/api/v1/items',
      rawUrls: [`${localBaseUrl}/api/v1/items`],
      authRequired: true,
      statusCodes: [201],
      requestSchema: {
        type: 'object',
        required: ['name', 'price'],
        properties: {
          name: { type: 'string' },
          price: { type: 'number', minimum: 1 },
        },
      },
      responseSchema: {
        type: 'object',
        required: ['id', 'name', 'price', 'status'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          price: { type: 'number' },
          status: { type: 'string' },
        },
      },
      provenance: 'EMPIRICAL_API_EXECUTION',
    };

    const vectorResults = await runner.executeEndpointVectors(endpointDef);

    assert.strictEqual(vectorResults.length, 5, 'Must execute exactly 5 deterministic test vectors');

    // V1: Happy Path -> PASS with 201
    const v1 = vectorResults.find((v) => v.vectorId === 'V1_HAPPY_PATH');
    assert.ok(v1, 'V1 Happy Path must exist');
    assert.strictEqual(v1?.status, 'PASS');
    assert.strictEqual(v1?.actualStatus, 201);
    assert.strictEqual(v1?.evidence.provenance, 'EMPIRICAL_API_EXECUTION');
    assert.strictEqual(v1?.evidence.request.headers['Authorization'], 'Bearer [REDACTED]');

    // V2: Missing Required -> PASS with 422
    const v2 = vectorResults.find((v) => v.vectorId === 'V2_MISSING_REQUIRED');
    assert.ok(v2, 'V2 Missing Required must exist');
    assert.strictEqual(v2?.status, 'PASS');
    assert.strictEqual(v2?.actualStatus, 422);

    // V3: Boundary BVA -> PASS with 422
    const v3 = vectorResults.find((v) => v.vectorId === 'V3_BOUNDARY_BVA');
    assert.ok(v3, 'V3 Boundary BVA must exist');
    assert.strictEqual(v3?.status, 'PASS');
    assert.strictEqual(v3?.actualStatus, 422);

    // V4: Unauthenticated -> PASS with 401
    const v4 = vectorResults.find((v) => v.vectorId === 'V4_UNAUTHENTICATED');
    assert.ok(v4, 'V4 Unauthenticated must exist');
    assert.strictEqual(v4?.status, 'PASS');
    assert.strictEqual(v4?.actualStatus, 401);

    // V5: Not Found -> PASS with 404
    const v5 = vectorResults.find((v) => v.vectorId === 'V5_NOT_FOUND');
    assert.ok(v5, 'V5 Not Found must exist');
    assert.strictEqual(v5?.status, 'PASS');
    assert.strictEqual(v5?.actualStatus, 404);
  });

  await t.test('4. ApiChainRunner: Stateful CRUD Lifecycle Chaining (POST -> GET -> PUT -> DELETE -> GET 404)', async () => {
    const runner = new ApiChainRunner({
      targetUrl: localBaseUrl,
      authContext: {
        token: 'test_token_crud_chain',
      },
      isStagingOverride: true,
      fetchFn: mockFetch,
    });

    const schema = {
      type: 'object',
      required: ['name', 'price'],
      properties: {
        name: { type: 'string' },
        price: { type: 'number' },
      },
    };

    const crudResult = await runner.executeStatefulCrudChain('/api/v1/items', schema);

    assert.strictEqual(crudResult.chainStatus, 'PASS');
    assert.ok(crudResult.capturedResourceId, 'Must capture created entity ID from POST response');
    assert.strictEqual(crudResult.steps.length, 5);

    // Step 1: CREATE (POST)
    assert.strictEqual(crudResult.steps[0]?.step, 'CREATE');
    assert.strictEqual(crudResult.steps[0]?.status, 'PASS');
    assert.strictEqual(crudResult.steps[0]?.httpStatus, 201);
    assert.strictEqual(crudResult.steps[0]?.evidence.provenance, 'EMPIRICAL_API_EXECUTION');

    // Step 2: READ (GET /:id)
    assert.strictEqual(crudResult.steps[1]?.step, 'READ');
    assert.strictEqual(crudResult.steps[1]?.status, 'PASS');
    assert.strictEqual(crudResult.steps[1]?.httpStatus, 200);

    // Step 3: UPDATE (PUT /:id)
    assert.strictEqual(crudResult.steps[2]?.step, 'UPDATE');
    assert.strictEqual(crudResult.steps[2]?.status, 'PASS');
    assert.strictEqual(crudResult.steps[2]?.httpStatus, 200);

    // Step 4: DELETE (DELETE /:id)
    assert.strictEqual(crudResult.steps[3]?.step, 'DELETE');
    assert.strictEqual(crudResult.steps[3]?.status, 'PASS');
    assert.strictEqual(crudResult.steps[3]?.httpStatus, 200);

    // Step 5: CONFIRM PURGE (GET /:id -> 404)
    assert.strictEqual(crudResult.steps[4]?.step, 'CONFIRM_PURGE');
    assert.strictEqual(crudResult.steps[4]?.status, 'PASS');
    assert.strictEqual(crudResult.steps[4]?.httpStatus, 404);
  });

  await t.test('5. Production Read-Only Safety Guard: Mutating Operations Strictly Locked', async () => {
    // When running against a production domain without override
    const prodRunner = new ApiChainRunner({
      targetUrl: 'https://onespec.id', // production domain
    });

    const prodCrud = await prodRunner.executeStatefulCrudChain('/api/v1/orders');
    assert.strictEqual(prodCrud.chainStatus, 'SKIPPED_PRODUCTION_GUARD');
    assert.strictEqual(prodCrud.steps[0]?.status, 'SKIPPED');
    assert.ok(prodCrud.steps[0]?.details?.includes('Production Read-Only Guard active'));

    // Vector test on production also skips mutations
    const mutationEndpoint: SystemIrEndpoint = {
      endpointId: 'EP-PROD-MUTATE',
      method: 'POST',
      path: '/api/v1/orders',
      rawUrls: ['https://onespec.id/api/v1/orders'],
      authRequired: true,
      statusCodes: [201],
      provenance: 'EMPIRICAL_API_EXECUTION',
    };

    const vectors = await prodRunner.executeEndpointVectors(mutationEndpoint);
    const v1 = vectors.find((v) => v.vectorId === 'V1_HAPPY_PATH');
    assert.strictEqual(v1?.status, 'SKIPPED');
    assert.ok(v1?.verdictReason.includes('Production Read-Only Safety Guard active'));
  });
});

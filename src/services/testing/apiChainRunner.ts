/**
 * ONESPEC SDLC STUDIO — STATEFUL API CHAIN EXECUTOR (PILLAR 5)
 * 
 * Standards:
 * - ISO/IEC/IEEE 29119-4:2022 (Specification-based Testing: Equivalence Partitioning & BVA)
 * - ISO/IEC/IEEE 29119-5:2022 (Keyword & Lifecycle Chained Testing)
 * - OWASP API Security Top 10:2023 (API1:2023 BOLA, API2:2023 Broken Authentication)
 * 
 * Purpose:
 * Executes 5 deterministic test vectors (Happy Path, Missing Required, Boundary BVA,
 * Unauthenticated, Not Found) and automated stateful CRUD lifecycles (POST -> GET -> PUT -> DELETE -> GET 404).
 * Enforces strict production safety guards to never mutate production domains.
 */

import * as fs from 'fs';
import * as path from 'path';
import { detectEnvironment } from '@/lib/environmentDetector';
import { guardedFetch } from '@/lib/guardedFetch';
import { redactUrlSecrets, redactSensitiveText } from '@/lib/presentationSanitizer';
import type { SystemIrEndpoint, SystemIrValidationRule, EvidenceProvenance } from '@/types/systemIr';
import {
  validateResponseContract,
  redactHeaders,
  redactPayload,
  type ApiContractValidationResult,
} from './apiContractValidator';

export type ApiTestVectorId =
  | 'V1_HAPPY_PATH'
  | 'V2_MISSING_REQUIRED'
  | 'V3_BOUNDARY_BVA'
  | 'V4_UNAUTHENTICATED'
  | 'V5_NOT_FOUND';

export interface EmpiricalApiEvidence {
  request: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: unknown;
  };
  response: {
    status: number;
    headers: Record<string, string>;
    body?: unknown;
    latencyMs: number;
  };
  provenance: EvidenceProvenance;
}

export interface ApiVectorExecutionResult {
  vectorId: ApiTestVectorId;
  endpoint: string;
  method: string;
  status: 'PASS' | 'FAIL' | 'SKIPPED';
  verdictReason: string;
  expectedStatusCondition: string;
  actualStatus: number;
  contractValidation?: ApiContractValidationResult;
  latencyMs: number;
  evidence: EmpiricalApiEvidence;
  executedAt: string;
}

export interface StatefulCrudChainStep {
  step: 'CREATE' | 'READ' | 'UPDATE' | 'DELETE' | 'CONFIRM_PURGE';
  method: string;
  path: string;
  status: 'PASS' | 'FAIL' | 'SKIPPED';
  httpStatus: number;
  latencyMs: number;
  evidence: EmpiricalApiEvidence;
  details?: string;
}

export interface StatefulCrudChainResult {
  resourceName: string;
  chainStatus: 'PASS' | 'FAIL' | 'SKIPPED_PRODUCTION_GUARD';
  capturedResourceId?: string;
  steps: StatefulCrudChainStep[];
  totalLatencyMs: number;
  executedAt: string;
}

export interface ApiChainRunnerOptions {
  targetUrl: string;
  authContext?: {
    token?: string;
    cookieHeader?: string;
    customHeaders?: Record<string, string>;
  };
  timeoutMs?: number;
  isStagingOverride?: boolean;
  fetchFn?: typeof fetch;
}

/**
 * Extracts session authentication headers from context or local workbench auth cache.
 */
export function resolveSessionHeaders(
  authContext?: ApiChainRunnerOptions['authContext']
): Record<string, string> {
  const headers: Record<string, string> = {
    'Accept': 'application/json, text/plain, */*',
    'User-Agent': 'OneSpec-StatefulApiRunner/1.0',
  };

  if (authContext?.token) {
    headers['Authorization'] = authContext.token.startsWith('Bearer ')
      ? authContext.token
      : `Bearer ${authContext.token}`;
  }

  if (authContext?.cookieHeader) {
    headers['Cookie'] = authContext.cookieHeader;
  }

  if (authContext?.customHeaders) {
    Object.assign(headers, authContext.customHeaders);
  }

  // Fallback: check .onespec-auth-state.json
  if (!headers['Cookie'] && !headers['Authorization']) {
    try {
      const authPath = path.resolve(process.cwd(), '.onespec-auth-state.json');
      if (fs.existsSync(authPath)) {
        const raw = fs.readFileSync(authPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.cookies) && parsed.cookies.length > 0) {
          headers['Cookie'] = parsed.cookies.map((c: any) => `${c.name}=${c.value}`).join('; ');
        }
      }
    } catch {}
  }

  return headers;
}

/**
 * Synthesizes a valid default payload from an OpenAPI/JSON Schema.
 */
export function generateValidPayloadFromSchema(schema?: Record<string, unknown>): Record<string, unknown> {
  if (!schema || typeof schema !== 'object') {
    return { testTag: 'ONESPEC_TEST_PAYLOAD' };
  }

  const properties = (schema.properties as Record<string, Record<string, unknown>>) || {};
  const payload: Record<string, unknown> = {};

  for (const [key, propSchema] of Object.entries(properties)) {
    const propType = String(propSchema.type || 'string');
    if (propType === 'string') {
      if (key.toLowerCase().includes('email')) {
        payload[key] = 'onespec_test@company.test';
      } else if (key.toLowerCase().includes('code')) {
        payload[key] = 'ONESPEC_CODE_01';
      } else {
        payload[key] = `ONESPEC_TEST_${key.toUpperCase()}`;
      }
    } else if (propType === 'number' || propType === 'integer') {
      payload[key] = typeof propSchema.minimum === 'number' ? propSchema.minimum + 1 : 100;
    } else if (propType === 'boolean') {
      payload[key] = true;
    } else if (propType === 'array') {
      payload[key] = [];
    } else if (propType === 'object') {
      payload[key] = {};
    } else {
      payload[key] = 'ONESPEC_TEST_VAL';
    }
  }

  if (Object.keys(payload).length === 0) {
    payload['name'] = 'ONESPEC_TEST_RESOURCE';
  }

  return payload;
}

/**
 * Stateful API Chain Executor Engine
 */
export class ApiChainRunner {
  private targetUrl: string;
  private sessionHeaders: Record<string, string>;
  private timeoutMs: number;
  private isProductionReadOnly: boolean;
  private fetchFn?: typeof fetch;

  constructor(options: ApiChainRunnerOptions) {
    this.targetUrl = options.targetUrl.trim();
    this.sessionHeaders = resolveSessionHeaders(options.authContext);
    this.timeoutMs = options.timeoutMs || 4000;
    this.fetchFn = options.fetchFn;

    const envInfo = detectEnvironment(this.targetUrl);
    this.isProductionReadOnly = !options.isStagingOverride && envInfo.mode === 'PRODUCTION_READ_ONLY';
  }

  /**
   * Dispatches a single HTTP request, measures latency, captures raw evidence, and redacts credentials.
   */
  private async dispatchRequest(
    fullUrl: string,
    method: string,
    headers: Record<string, string>,
    body?: unknown
  ): Promise<{ status: number; headers: Record<string, string>; body: unknown; latencyMs: number; evidence: EmpiricalApiEvidence }> {
    const t0 = performance.now();
    const reqHeaders: Record<string, string> = { ...headers };

    let bodyString: string | undefined;
    if (body !== undefined && body !== null && method !== 'GET' && method !== 'HEAD') {
      bodyString = typeof body === 'string' ? body : JSON.stringify(body);
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
    }

    let actualStatus = 504;
    const resHeaders: Record<string, string> = {};
    let resBody: unknown = null;

    try {
      const res = await guardedFetch(fullUrl, {
        method,
        headers: reqHeaders,
        body: bodyString,
        signal: AbortSignal.timeout(this.timeoutMs),
        allowedHosts: [fullUrl, this.targetUrl, 'http://127.0.0.1', 'http://localhost'],
        fetchFn: this.fetchFn,
      });

      actualStatus = res.status;
      res.headers.forEach((val, key) => {
        resHeaders[key] = val;
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        resBody = await res.json().catch(() => null);
      } else {
        resBody = await res.text().catch(() => null);
      }
    } catch (err: unknown) {
      actualStatus = 504;
      resBody = { error: redactSensitiveText(err instanceof Error ? err.message : String(err)) };
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - t0));

    const evidence: EmpiricalApiEvidence = {
      request: {
        url: redactUrlSecrets(fullUrl),
        method,
        headers: redactHeaders(reqHeaders),
        body: redactPayload(body),
      },
      response: {
        status: actualStatus,
        headers: redactHeaders(resHeaders),
        body: typeof resBody === 'object' ? redactPayload(resBody) : resBody,
        latencyMs,
      },
      provenance: 'EMPIRICAL_API_EXECUTION',
    };

    return {
      status: actualStatus,
      headers: resHeaders,
      body: resBody,
      latencyMs,
      evidence,
    };
  }

  /**
   * Executes the 5 deterministic test vectors for a given endpoint.
   */
  public async executeEndpointVectors(
    endpoint: SystemIrEndpoint,
    validationRules: SystemIrValidationRule[] = []
  ): Promise<ApiVectorExecutionResult[]> {
    const results: ApiVectorExecutionResult[] = [];
    const baseUrl = this.targetUrl.replace(/\/$/, '');
    const cleanPath = endpoint.path.startsWith('/') ? endpoint.path : `/${endpoint.path}`;
    const concretePath = cleanPath.replace(/:id|\{id\}|\[id\]/g, '1');
    const fullUrl = `${baseUrl}${concretePath}`;
    const method = endpoint.method;
    const isMutation = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

    // -------------------------------------------------------------------------
    // V1: HAPPY PATH (Valid Request)
    // -------------------------------------------------------------------------
    if (this.isProductionReadOnly && isMutation) {
      results.push({
        vectorId: 'V1_HAPPY_PATH',
        endpoint: cleanPath,
        method,
        status: 'SKIPPED',
        verdictReason: 'Skipped: Production Read-Only Safety Guard active. Mutating operations locked.',
        expectedStatusCondition: 'HTTP 2xx',
        actualStatus: 0,
        latencyMs: 0,
        evidence: {
          request: { url: redactUrlSecrets(fullUrl), method, headers: {} },
          response: { status: 0, headers: {}, latencyMs: 0 },
          provenance: 'EMPIRICAL_API_EXECUTION',
        },
        executedAt: new Date().toISOString(),
      });
    } else {
      const validPayload = isMutation ? generateValidPayloadFromSchema(endpoint.requestSchema) : undefined;
      const res = await this.dispatchRequest(fullUrl, method, this.sessionHeaders, validPayload);

      const contract = validateResponseContract(
        { status: res.status, headers: res.headers, body: res.body },
        endpoint
      );

      const passed = res.status >= 200 && res.status < 300 && contract.valid;

      results.push({
        vectorId: 'V1_HAPPY_PATH',
        endpoint: cleanPath,
        method,
        status: passed ? 'PASS' : 'FAIL',
        verdictReason: passed
          ? `HTTP ${res.status} passed status/content-type checks${contract.schemaEvaluated ? ' and response schema validation' : '; no response body schema was available to validate'}.`
          : `Contract or status failure: ${contract.violations[0]?.message || `HTTP ${res.status} unexpected`}`,
        expectedStatusCondition: 'HTTP 200 / 201 / 204',
        actualStatus: res.status,
        contractValidation: contract,
        latencyMs: res.latencyMs,
        evidence: res.evidence,
        executedAt: new Date().toISOString(),
      });
    }

    // -------------------------------------------------------------------------
    // V2: MISSING REQUIRED FIELDS
    // -------------------------------------------------------------------------
    if (isMutation) {
      if (this.isProductionReadOnly) {
        results.push({
          vectorId: 'V2_MISSING_REQUIRED',
          endpoint: cleanPath,
          method,
          status: 'SKIPPED',
          verdictReason: 'Skipped: Production Read-Only Safety Guard active.',
          expectedStatusCondition: 'HTTP 400 / 422',
          actualStatus: 0,
          latencyMs: 0,
          evidence: {
            request: { url: redactUrlSecrets(fullUrl), method, headers: {} },
            response: { status: 0, headers: {}, latencyMs: 0 },
            provenance: 'EMPIRICAL_API_EXECUTION',
          },
          executedAt: new Date().toISOString(),
        });
      } else {
        // Send payload missing required attributes
        const incompletePayload: Record<string, unknown> = {};
        const res = await this.dispatchRequest(fullUrl, method, this.sessionHeaders, incompletePayload);

        // Expected rejection: 400 Bad Request or 422 Unprocessable Entity
        // Server returning 200 = missing validation; returning 500 = unhandled crash
        const passed = res.status === 400 || res.status === 422;

        results.push({
          vectorId: 'V2_MISSING_REQUIRED',
          endpoint: cleanPath,
          method,
          status: passed ? 'PASS' : 'FAIL',
          verdictReason: passed
            ? `Correctly rejected incomplete payload with HTTP ${res.status}.`
            : res.status === 500
            ? 'FAILED: Server crashed with HTTP 500 on missing required field (unhandled exception).'
            : `FAILED: Server returned HTTP ${res.status} instead of expected 400/422 validation error.`,
          expectedStatusCondition: 'HTTP 400 / 422 (Not 200 or 500)',
          actualStatus: res.status,
          latencyMs: res.latencyMs,
          evidence: res.evidence,
          executedAt: new Date().toISOString(),
        });
      }
    }

    // -------------------------------------------------------------------------
    // V3: BOUNDARY VALUE ANALYSIS (BVA) & WRONG TYPES
    // -------------------------------------------------------------------------
    if (isMutation) {
      if (this.isProductionReadOnly) {
        results.push({
          vectorId: 'V3_BOUNDARY_BVA',
          endpoint: cleanPath,
          method,
          status: 'SKIPPED',
          verdictReason: 'Skipped: Production Read-Only Safety Guard active.',
          expectedStatusCondition: 'HTTP 400 / 422',
          actualStatus: 0,
          latencyMs: 0,
          evidence: {
            request: { url: redactUrlSecrets(fullUrl), method, headers: {} },
            response: { status: 0, headers: {}, latencyMs: 0 },
            provenance: 'EMPIRICAL_API_EXECUTION',
          },
          executedAt: new Date().toISOString(),
        });
      } else {
        // Build boundary fuzzing payload: numbers < 0, strings as numbers, nulls
        const bvaPayload: Record<string, unknown> = {
          price: -9999,
          quantity: 0,
          amount: 'NOT_A_NUMBER',
          status: 'INVALID_ENUM_STATE_OVERFLOW',
        };
        const res = await this.dispatchRequest(fullUrl, method, this.sessionHeaders, bvaPayload);

        const passed = res.status === 400 || res.status === 422;

        results.push({
          vectorId: 'V3_BOUNDARY_BVA',
          endpoint: cleanPath,
          method,
          status: passed ? 'PASS' : 'FAIL',
          verdictReason: passed
            ? `Correctly rejected boundary invalid input with HTTP ${res.status}.`
            : res.status === 500
            ? 'FAILED: Server crashed with HTTP 500 on boundary anomaly.'
            : `FAILED: Server accepted boundary anomaly with HTTP ${res.status}.`,
          expectedStatusCondition: 'HTTP 400 / 422 (Not 500)',
          actualStatus: res.status,
          latencyMs: res.latencyMs,
          evidence: res.evidence,
          executedAt: new Date().toISOString(),
        });
      }
    }

    // -------------------------------------------------------------------------
    // V4: UNAUTHENTICATED ACCESS GATE
    // -------------------------------------------------------------------------
    const unauthHeaders: Record<string, string> = {
      'Accept': 'application/json',
      'User-Agent': 'OneSpec-SecurityProbe/1.0',
    };
    const unauthRes = await this.dispatchRequest(fullUrl, method, unauthHeaders, isMutation ? {} : undefined);

    if (endpoint.authRequired) {
      const isProtected = unauthRes.status === 401 || unauthRes.status === 403;
      results.push({
        vectorId: 'V4_UNAUTHENTICATED',
        endpoint: cleanPath,
        method,
        status: isProtected ? 'PASS' : 'FAIL',
        verdictReason: isProtected
          ? `Correctly blocked unauthenticated request with HTTP ${unauthRes.status}.`
          : `FAILED: Protected endpoint leaked data or accepted unauthenticated request with HTTP ${unauthRes.status}.`,
        expectedStatusCondition: 'HTTP 401 / 403',
        actualStatus: unauthRes.status,
        latencyMs: unauthRes.latencyMs,
        evidence: unauthRes.evidence,
        executedAt: new Date().toISOString(),
      });
    } else {
      const publiclyReachable = unauthRes.status < 500;
      results.push({
        vectorId: 'V4_UNAUTHENTICATED',
        endpoint: cleanPath,
        method,
        status: publiclyReachable ? 'PASS' : 'FAIL',
        verdictReason: publiclyReachable
          ? `Unauthenticated request reached public endpoint (HTTP ${unauthRes.status}); expected auth policy was not inferred as protected.`
          : `Public endpoint probe returned server error HTTP ${unauthRes.status}.`,
        expectedStatusCondition: 'HTTP 200 / Any',
        actualStatus: unauthRes.status,
        latencyMs: unauthRes.latencyMs,
        evidence: unauthRes.evidence,
        executedAt: new Date().toISOString(),
      });
    }

    // -------------------------------------------------------------------------
    // V5: NOT FOUND RESILIENCE (404 instead of 500)
    // -------------------------------------------------------------------------
    const notFoundPath = /:id|\{id\}|\[id\]/.test(cleanPath)
      ? cleanPath.replace(/:id|\{id\}|\[id\]/g, '999999999')
      : `${cleanPath.replace(/\/$/, '')}/999999999`;
    const notFoundUrl = `${baseUrl}${notFoundPath}`;
    const notFoundRes = await this.dispatchRequest(notFoundUrl, 'GET', this.sessionHeaders);

    const isHandled404 = notFoundRes.status === 404 || notFoundRes.status === 400 || notFoundRes.status === 422;
    results.push({
      vectorId: 'V5_NOT_FOUND',
      endpoint: notFoundUrl.replace(baseUrl, ''),
      method: 'GET',
      status: isHandled404 ? 'PASS' : 'FAIL',
      verdictReason: isHandled404
        ? `Correctly returned HTTP ${notFoundRes.status} on non-existent resource.`
        : notFoundRes.status === 500
        ? 'FAILED: Server threw unhandled 500 error when querying non-existent identifier.'
        : `FAILED: Non-existent resource probe returned HTTP ${notFoundRes.status} instead of 404/400/422.`,
      expectedStatusCondition: 'HTTP 404 (Never 500)',
      actualStatus: notFoundRes.status,
      latencyMs: notFoundRes.latencyMs,
      evidence: notFoundRes.evidence,
      executedAt: new Date().toISOString(),
    });

    return results;
  }

  /**
   * Runs an automated stateful CRUD lifecycle chain on a resource path:
   * POST (Create test record) -> GET /:id (Verify) -> PUT /:id (Update) -> DELETE /:id (Clean) -> GET /:id (Verify 404)
   */
  public async executeStatefulCrudChain(
    resourcePath: string,
    schema?: Record<string, unknown>
  ): Promise<StatefulCrudChainResult> {
    const startTime = Date.now();
    const cleanPath = resourcePath.replace(/\/$/, '');
    const baseUrl = this.targetUrl.replace(/\/$/, '');
    const collectionUrl = `${baseUrl}${cleanPath}`;
    const steps: StatefulCrudChainStep[] = [];

    // Guard: Never mutate production
    if (this.isProductionReadOnly) {
      return {
        resourceName: cleanPath,
        chainStatus: 'SKIPPED_PRODUCTION_GUARD',
        steps: [
          {
            step: 'CREATE',
            method: 'POST',
            path: cleanPath,
            status: 'SKIPPED',
            httpStatus: 0,
            latencyMs: 0,
            details: 'Skipped: Production Read-Only Guard active. Stateful mutation chains are restricted to Sandbox/Staging.',
            evidence: {
              request: { url: redactUrlSecrets(collectionUrl), method: 'POST', headers: {} },
              response: { status: 0, headers: {}, latencyMs: 0 },
              provenance: 'EMPIRICAL_API_EXECUTION',
            },
          },
        ],
        totalLatencyMs: 0,
        executedAt: new Date().toISOString(),
      };
    }

    let createdId: string | undefined;

    // STEP 1: CREATE (POST)
    const initialPayload = generateValidPayloadFromSchema(schema);
    initialPayload['name'] = `ONESPEC_TEST_${Date.now()}`;

    const createRes = await this.dispatchRequest(collectionUrl, 'POST', this.sessionHeaders, initialPayload);
    const createPassed = createRes.status === 200 || createRes.status === 201;

    // Extract created ID from response body (e.g. body.id or body.data.id)
    if (createRes.body && typeof createRes.body === 'object') {
      const b = createRes.body as any;
      createdId = b.id || b._id || b.data?.id || b.data?._id || b.itemId;
    }

    steps.push({
      step: 'CREATE',
      method: 'POST',
      path: cleanPath,
      status: createPassed ? 'PASS' : 'FAIL',
      httpStatus: createRes.status,
      latencyMs: createRes.latencyMs,
      evidence: createRes.evidence,
      details: createPassed ? `Created entity with ID: ${createdId || 'n/a'}` : `Failed to create entity: HTTP ${createRes.status}`,
    });

    if (!createPassed || !createdId) {
      return {
        resourceName: cleanPath,
        chainStatus: 'FAIL',
        capturedResourceId: createdId,
        steps,
        totalLatencyMs: Date.now() - startTime,
        executedAt: new Date().toISOString(),
      };
    }

    const itemUrl = `${collectionUrl}/${createdId}`;

    // STEP 2: READ (GET /:id)
    const readRes = await this.dispatchRequest(itemUrl, 'GET', this.sessionHeaders);
    const readPassed = readRes.status === 200;
    steps.push({
      step: 'READ',
      method: 'GET',
      path: `${cleanPath}/${createdId}`,
      status: readPassed ? 'PASS' : 'FAIL',
      httpStatus: readRes.status,
      latencyMs: readRes.latencyMs,
      evidence: readRes.evidence,
      details: readPassed ? 'GET returned HTTP 200 after create; storage internals were not inspected.' : `Read failed with HTTP ${readRes.status}`,
    });

    // STEP 3: UPDATE (PUT /:id)
    const updatePayload = { ...initialPayload, name: `ONESPEC_UPDATED_${Date.now()}` };
    const updateRes = await this.dispatchRequest(itemUrl, 'PUT', this.sessionHeaders, updatePayload);
    const updatePassed = updateRes.status === 200 || updateRes.status === 204;
    steps.push({
      step: 'UPDATE',
      method: 'PUT',
      path: `${cleanPath}/${createdId}`,
      status: updatePassed ? 'PASS' : 'FAIL',
      httpStatus: updateRes.status,
      latencyMs: updateRes.latencyMs,
      evidence: updateRes.evidence,
      details: updatePassed ? 'Update request returned HTTP 200/204; field-level persistence was not asserted.' : `Update returned HTTP ${updateRes.status}`,
    });

    // STEP 4: DELETE (DELETE /:id) - Mandatory Automatic Cleanup
    const deleteRes = await this.dispatchRequest(itemUrl, 'DELETE', this.sessionHeaders);
    const deletePassed = deleteRes.status === 200 || deleteRes.status === 204;
    steps.push({
      step: 'DELETE',
      method: 'DELETE',
      path: `${cleanPath}/${createdId}`,
      status: deletePassed ? 'PASS' : 'FAIL',
      httpStatus: deleteRes.status,
      latencyMs: deleteRes.latencyMs,
      evidence: deleteRes.evidence,
      details: deletePassed ? 'Automated test record purge executed.' : `Cleanup delete returned HTTP ${deleteRes.status}`,
    });

    // STEP 5: CONFIRM PURGE (GET /:id -> 404)
    const confirmRes = await this.dispatchRequest(itemUrl, 'GET', this.sessionHeaders);
    const confirmPassed = confirmRes.status === 404;
    steps.push({
      step: 'CONFIRM_PURGE',
      method: 'GET',
      path: `${cleanPath}/${createdId}`,
      status: confirmPassed ? 'PASS' : 'FAIL',
      httpStatus: confirmRes.status,
      latencyMs: confirmRes.latencyMs,
      evidence: confirmRes.evidence,
      details: confirmPassed ? 'Post-delete GET returned HTTP 404; physical deletion is not independently verified.' : `Post-delete GET returned HTTP ${confirmRes.status}`,
    });

    const chainPassed = steps.every((s) => s.status === 'PASS');

    return {
      resourceName: cleanPath,
      chainStatus: chainPassed ? 'PASS' : 'FAIL',
      capturedResourceId: createdId,
      steps,
      totalLatencyMs: Date.now() - startTime,
      executedAt: new Date().toISOString(),
    };
  }
}

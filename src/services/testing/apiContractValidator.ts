/**
 * ONESPEC SDLC STUDIO — STRICT OPENAPI 3.1 & JSON SCHEMA CONTRACT VALIDATOR
 * 
 * Standards:
 * - OpenAPI Specification v3.1.0 (Section 4.8.14: Schema Object & Media Type)
 * - JSON Schema Draft 2020-12
 * - ISO/IEC/IEEE 29119-4:2022 (Specification-based Testing & Contract Adherence)
 * 
 * Purpose:
 * Recursively validates live HTTP response bodies against OpenAPI 3.1 JSON schemas
 * discovered in Canonical SystemIR or route contracts. Pinpoints exact JSONPath
 * mismatches (e.g. "$.data.items[0].price expected number, received string").
 */

import type { SystemIrEndpoint } from '@/types/systemIr';

export interface ContractValidationViolation {
  jsonPath: string;
  expected: string;
  received: string;
  message: string;
}

export interface ApiContractValidationResult {
  valid: boolean;
  statusMatch: boolean;
  contentTypeMatch: boolean;
  violations: ContractValidationViolation[];
  expectedStatus: number[];
  actualStatus: number;
  actualContentType: string;
  schemaEvaluated: boolean;
  evaluatedAt: string;
}

export interface HttpResponseToValidate {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export interface ContractValidationOptions {
  expectedStatus?: number[];
  expectedContentType?: string;
  allowExtraProperties?: boolean;
}

/**
 * Returns the exact JSON schema type name of any runtime JavaScript value.
 */
export function getRuntimeType(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'nan';
    return Number.isInteger(value) ? 'integer' : 'number';
  }
  return typeof value;
}

/**
 * Compares an actual runtime type against an expected schema type,
 * taking into account integer/number compatibility and nullable variations.
 */
function isTypeCompatible(expectedType: string | string[], actualType: string, isNullable = false): boolean {
  if (isNullable && actualType === 'null') return true;

  if (Array.isArray(expectedType)) {
    return expectedType.some((t) => isTypeCompatible(t, actualType, isNullable));
  }

  if (expectedType === 'number' && (actualType === 'integer' || actualType === 'number')) {
    return true;
  }
  if (expectedType === 'integer' && actualType === 'integer') {
    return true;
  }

  return expectedType === actualType;
}

/**
 * Recursively traverses a JSON value and validates it against an OpenAPI 3.1 Schema Object.
 * Records violations using exact JSONPath notation.
 */
export function validateJsonPathRecursively(
  value: unknown,
  schema: Record<string, unknown> | undefined,
  currentPath = '$',
  violations: ContractValidationViolation[] = []
): void {
  if (!schema || typeof schema !== 'object') {
    return;
  }

  const actualType = getRuntimeType(value);
  const isNullable = Boolean(schema.nullable);

  // If value is null and nullable is allowed, that is valid
  if (actualType === 'null') {
    if (!isNullable && schema.type !== 'null') {
      violations.push({
        jsonPath: currentPath,
        expected: String(schema.type || 'non-null'),
        received: 'null',
        message: `${currentPath} expected ${schema.type || 'non-null'}, received null`,
      });
    }
    return;
  }

  // Check expected type
  if (schema.type) {
    const expectedType = schema.type as string | string[];
    if (!isTypeCompatible(expectedType, actualType, isNullable)) {
      violations.push({
        jsonPath: currentPath,
        expected: Array.isArray(expectedType) ? expectedType.join(' | ') : expectedType,
        received: actualType,
        message: `${currentPath} expected ${Array.isArray(expectedType) ? expectedType.join(' | ') : expectedType}, received ${actualType}`,
      });
      return; // Stop deep checking if root type is fundamentally incompatible
    }
  }

  // Check enum constraints
  if (Array.isArray(schema.enum)) {
    if (!schema.enum.includes(value)) {
      violations.push({
        jsonPath: currentPath,
        expected: `one of [${schema.enum.map((e) => JSON.stringify(e)).join(', ')}]`,
        received: JSON.stringify(value),
        message: `${currentPath} expected one of [${schema.enum.map((e) => JSON.stringify(e)).join(', ')}], received ${JSON.stringify(value)}`,
      });
    }
  }

  // Object validation
  if (actualType === 'object' && value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const properties = (schema.properties as Record<string, Record<string, unknown>>) || {};
    const requiredList = Array.isArray(schema.required) ? (schema.required as string[]) : [];

    // Check required fields
    for (const reqKey of requiredList) {
      if (!(reqKey in obj) || obj[reqKey] === undefined) {
        const fieldPath = currentPath === '$' ? `$.${reqKey}` : `${currentPath}.${reqKey}`;
        violations.push({
          jsonPath: fieldPath,
          expected: 'present',
          received: 'undefined',
          message: `${fieldPath} required property missing`,
        });
      }
    }

    // Check declared properties
    for (const [propKey, propSchema] of Object.entries(properties)) {
      if (propKey in obj && obj[propKey] !== undefined) {
        const childPath = currentPath === '$' ? `$.${propKey}` : `${currentPath}.${propKey}`;
        validateJsonPathRecursively(obj[propKey], propSchema, childPath, violations);
      }
    }
  }

  // Array validation
  if (actualType === 'array' && Array.isArray(value)) {
    const itemSchema = schema.items as Record<string, unknown> | undefined;

    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      violations.push({
        jsonPath: currentPath,
        expected: `>= ${schema.minItems} items`,
        received: `${value.length} items`,
        message: `${currentPath} expected at least ${schema.minItems} items, received ${value.length}`,
      });
    }

    if (itemSchema) {
      value.forEach((elem, idx) => {
        const itemPath = `${currentPath}[${idx}]`;
        validateJsonPathRecursively(elem, itemSchema, itemPath, violations);
      });
    }
  }
}

/**
 * Validates an entire HTTP response (status, headers, body) against an OpenAPI 3.1 contract.
 */
export function validateResponseContract(
  response: HttpResponseToValidate,
  contractOrEndpoint?: Record<string, unknown> | SystemIrEndpoint,
  options: ContractValidationOptions = {}
): ApiContractValidationResult {
  const violations: ContractValidationViolation[] = [];
  const actualStatus = response.status;
  const now = new Date().toISOString();

  // Extract raw Content-Type
  const headers = response.headers;
  let rawContentType = '';
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === 'content-type') {
      rawContentType = Array.isArray(v) ? v[0] : (v || '');
      break;
    }
  }

  // Derive response schema from SystemIrEndpoint or raw OpenAPI contract
  let responseSchema: Record<string, unknown> | undefined;
  let expectedStatuses: number[] = options.expectedStatus || [];

  if (contractOrEndpoint) {
    if ('statusCodes' in contractOrEndpoint && Array.isArray(contractOrEndpoint.statusCodes)) {
      // SystemIrEndpoint
      const ep = contractOrEndpoint as SystemIrEndpoint;
      if (expectedStatuses.length === 0 && ep.statusCodes.length > 0) {
        expectedStatuses = ep.statusCodes;
      }
      responseSchema = ep.responseSchema;
    } else {
      // Direct Schema or OpenAPI Operation
      const rawObj = contractOrEndpoint as Record<string, unknown>;
      if ('responses' in rawObj && typeof rawObj.responses === 'object') {
        const responsesObj = rawObj.responses as Record<string, any>;
        const matchKey = Object.keys(responsesObj).find((k) => k === String(actualStatus) || k === '200' || k === 'default');
        if (matchKey && responsesObj[matchKey]?.content?.['application/json']?.schema) {
          responseSchema = responsesObj[matchKey].content['application/json'].schema;
        }
      } else {
        responseSchema = rawObj;
      }
    }
  }

  // Default expected status fallback: 2xx range
  if (expectedStatuses.length === 0) {
    expectedStatuses = [200, 201, 204];
  }

  // 1. Status Code Validation
  const statusMatch = expectedStatuses.includes(actualStatus) || (actualStatus >= 200 && actualStatus < 300);
  if (!statusMatch) {
    violations.push({
      jsonPath: '$',
      expected: `HTTP [${expectedStatuses.join(', ')}]`,
      received: `HTTP ${actualStatus}`,
      message: `Response status ${actualStatus} did not match expected [${expectedStatuses.join(', ')}]`,
    });
  }

  // 2. Content-Type Validation
  const expectedContentType = options.expectedContentType || 'application/json';
  const contentTypeMatch =
    !response.body ||
    actualStatus === 204 ||
    rawContentType.toLowerCase().includes(expectedContentType.toLowerCase());

  if (!contentTypeMatch) {
    violations.push({
      jsonPath: '$',
      expected: expectedContentType,
      received: rawContentType || 'none',
      message: `Content-Type "${rawContentType}" did not match expected "${expectedContentType}"`,
    });
  }

  // 3. Recursive JSON Schema Validation (if body exists and schema is provided)
  const schemaEvaluated = Boolean(responseSchema && response.body !== undefined && response.body !== null);
  if (schemaEvaluated) {
    validateJsonPathRecursively(response.body, responseSchema, '$', violations);
  }

  return {
    valid: violations.length === 0,
    schemaEvaluated,
    statusMatch,
    contentTypeMatch,
    violations,
    expectedStatus: expectedStatuses,
    actualStatus,
    actualContentType: rawContentType,
    evaluatedAt: now,
  };
}

/**
 * Sanitizes headers by redacting credentials, session cookies, and bearer tokens.
 */
export function redactHeaders(headers: Record<string, string | string[] | undefined>): Record<string, string> {
  const redacted: Record<string, string> = {};
  const sensitivePatterns = /^(?:authorization|cookie|set-cookie|x-api-key|api-key|proxy-authorization|token)$/i;

  for (const [key, val] of Object.entries(headers)) {
    if (!val) continue;
    const strVal = Array.isArray(val) ? val.join(', ') : String(val);

    if (sensitivePatterns.test(key.trim())) {
      if (key.toLowerCase() === 'authorization' && strVal.startsWith('Bearer ')) {
        redacted[key] = 'Bearer [REDACTED]';
      } else {
        redacted[key] = '[REDACTED]';
      }
    } else {
      redacted[key] = strVal;
    }
  }

  return redacted;
}

/**
 * Recursively redacts sensitive credential keys in payload objects.
 */
export function redactPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload;

  if (Array.isArray(payload)) {
    return payload.map(redactPayload);
  }

  const obj = payload as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  const sensitiveFieldRegex = /password|secret|token|credential|private_?key|cvv/i;

  for (const [key, val] of Object.entries(obj)) {
    if (sensitiveFieldRegex.test(key)) {
      result[key] = '[REDACTED]';
    } else if (val && typeof val === 'object') {
      result[key] = redactPayload(val);
    } else {
      result[key] = val;
    }
  }

  return result;
}

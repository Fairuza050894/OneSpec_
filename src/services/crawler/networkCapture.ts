export interface CapturedNetworkRequest {
  method: string;
  url: string;
  path: string;
  status?: number;
  contentType?: string;
  queryParams?: Record<string, string>;
  requestBody?: string;
  requestBodyJson?: unknown;
  responseSnippet?: string;
  responseJson?: unknown;
  latencyMs?: number;
  featureModule?: string;
}

export interface ModuleRuntimeError {
  module: string;
  message: string;
  source: 'pageerror' | 'console';
}

export function inferJsonSchema(value: unknown, depth = 0): Record<string, unknown> {
  if (value === null) return { type: 'string', nullable: true };
  if (Array.isArray(value)) {
    const sampleItem = value[0];
    return {
      type: 'array',
      items: sampleItem !== undefined && depth < 4 ? inferJsonSchema(sampleItem, depth + 1) : { type: 'object' },
      example: value.slice(0, 2),
    };
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (depth < 4) {
        properties[k] = inferJsonSchema(v, depth + 1);
      } else {
        properties[k] = { type: typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'string' };
      }
      if (v !== null && v !== undefined) {
        required.push(k);
      }
    }
    return {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
    };
  }
  if (typeof value === 'number') {
    return { type: Number.isInteger(value) ? 'integer' : 'number', example: value };
  }
  if (typeof value === 'boolean') {
    return { type: 'boolean', example: value };
  }
  const str = String(value);
  const schema: Record<string, unknown> = { type: 'string', example: str.length > 120 ? str.slice(0, 120) : str };
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) schema.format = 'date-time';
  else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)) schema.format = 'uuid';
  else if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str)) schema.format = 'email';
  return schema;
}

export function parseQueryParamsFromUrl(urlStr: string): Record<string, string> {
  try {
    const u = new URL(urlStr);
    const result: Record<string, string> = {};
    u.searchParams.forEach((val, key) => {
      result[key] = val;
    });
    return result;
  } catch {
    return {};
  }
}

import type { Page, Response as PlaywrightResponse } from 'playwright';
import { isSensitiveFieldName, redactSensitiveText, redactUrlSecrets } from '@/lib/presentationSanitizer';

export type CausalActionType =
  | 'INITIAL_LOAD'
  | 'TAB_SWITCH'
  | 'BUTTON_ACTION'
  | 'MODAL_ACTION'
  | 'FORM_SUBMIT'
  | 'NAVIGATION';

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
  triggerAction?: string;
  triggerControlId?: string;
  causalActionType?: CausalActionType;
  requestSchema?: Record<string, unknown>;
  responseSchema?: Record<string, unknown>;
  authRequired?: boolean;
  sourceLocation?: string;
}

export interface ModuleRuntimeError {
  module: string;
  message: string;
  source: 'pageerror' | 'console';
}

/**
 * Recursively infers JSON Schema from arbitrary data structures, strictly capping depth at 4.
 */
export function inferJsonSchema(
  value: unknown,
  depth = 0,
  fieldName = ''
): Record<string, unknown> {
  if (value === null) return { type: 'string', nullable: true };
  if (depth >= 4) {
    if (Array.isArray(value)) return { type: 'array', items: { type: 'object' } };
    if (typeof value === 'object') return { type: 'object' };
    return { type: typeof value };
  }

  if (Array.isArray(value)) {
    const sampleItem = value[1] !== undefined ? value[1] : value[0];
    // Arrays can contain records with PII/secrets; infer shape without copying raw examples.
    return {
      type: 'array',
      items: sampleItem !== undefined ? inferJsonSchema(sampleItem, depth + 1, fieldName) : { type: 'object' },
    };
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      properties[k] = inferJsonSchema(v, depth + 1, k);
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

  const sensitive = isSensitiveFieldName(fieldName);
  if (typeof value === 'number') {
    return { type: Number.isInteger(value) ? 'integer' : 'number', ...(sensitive ? {} : { example: value }) };
  }
  if (typeof value === 'boolean') {
    return { type: 'boolean', ...(sensitive ? {} : { example: value }) };
  }
  const str = String(value);
  const schema: Record<string, unknown> = { type: 'string' };
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) schema.format = 'date-time';
  else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)) schema.format = 'uuid';
  else if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str)) schema.format = 'email';
  const looksSecret =
    /^ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(str) ||
    /^(?:Bearer|Basic)\s+/i.test(str) ||
    /^[A-Za-z0-9_\-]{32,}$/.test(str) ||
    str.includes('@');
  if (!sensitive && !looksSecret && !schema.format) {
    const safeExample = /^https?:\/\//i.test(str) ? redactUrlSecrets(str) : redactSensitiveText(str);
    schema.example = safeExample.length > 120 ? safeExample.slice(0, 120) : safeExample;
  }
  return schema;
}

function maskSensitiveNetworkValues(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => maskSensitiveNetworkValues(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = isSensitiveFieldName(key)
        ? '[REDACTED]'
        : maskSensitiveNetworkValues(item, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string') {
    return /^https?:\/\//i.test(value) ? redactUrlSecrets(value) : redactSensitiveText(value);
  }
  return value;
}

export function parseQueryParamsFromUrl(urlStr: string): Record<string, string> {
  try {
    const u = new URL(urlStr);
    const result: Record<string, string> = {};
    u.searchParams.forEach((val, key) => {
      result[key] = isSensitiveFieldName(key) ? '[REDACTED]' : val;
    });
    return result;
  } catch {
    return {};
  }
}

/**
 * Causal Network Capture Session.
 * Binds network requests (XHR/Fetch/GraphQL) to specific causal interaction windows
 * (Initial Load vs Tab Switch vs Button/Modal Action vs Form Submit).
 */
export class CausalNetworkCaptureSession {
  private currentActionType: CausalActionType = 'INITIAL_LOAD';
  private currentTriggerAction: string = 'INITIAL_LOAD';
  private currentTriggerControlId?: string;
  private currentFeatureModule?: string;
  private capturedRequests: CapturedNetworkRequest[] = [];
  private activeWindowTimeout?: ReturnType<typeof setTimeout>;

  public startWindow(
    actionType: CausalActionType,
    triggerAction: string,
    triggerControlId?: string,
    featureModule?: string,
    autoCloseMs: number = 3000
  ): void {
    this.currentActionType = actionType;
    this.currentTriggerAction = triggerAction;
    this.currentTriggerControlId = triggerControlId;
    if (featureModule) this.currentFeatureModule = featureModule;

    if (this.activeWindowTimeout) clearTimeout(this.activeWindowTimeout);
    if (autoCloseMs > 0) {
      this.activeWindowTimeout = setTimeout(() => {
        this.currentActionType = 'INITIAL_LOAD';
        this.currentTriggerAction = 'IDLE';
        this.currentTriggerControlId = undefined;
      }, autoCloseMs);
    }
  }

  public endWindow(): void {
    if (this.activeWindowTimeout) clearTimeout(this.activeWindowTimeout);
    this.currentActionType = 'INITIAL_LOAD';
    this.currentTriggerAction = 'IDLE';
    this.currentTriggerControlId = undefined;
  }

  public getCurrentActionType(): CausalActionType {
    return this.currentActionType;
  }

  public getCurrentTriggerAction(): string {
    return this.currentTriggerAction;
  }

  public getCurrentTriggerControlId(): string | undefined {
    return this.currentTriggerControlId;
  }

  public setFeatureModule(modName: string): void {
    this.currentFeatureModule = modName;
  }

  public recordRequest(req: CapturedNetworkRequest): CapturedNetworkRequest {
    const enriched: CapturedNetworkRequest = {
      ...req,
      causalActionType: req.causalActionType || this.currentActionType,
      triggerAction: req.triggerAction || this.currentTriggerAction,
      triggerControlId: req.triggerControlId || this.currentTriggerControlId,
      featureModule: req.featureModule || this.currentFeatureModule,
      requestSchema:
        req.requestSchema ||
        (req.requestBodyJson ? inferJsonSchema(req.requestBodyJson) : undefined),
      responseSchema:
        req.responseSchema ||
        (req.responseJson ? inferJsonSchema(req.responseJson) : undefined),
    };
    this.capturedRequests.push(enriched);
    return enriched;
  }

  public getRequestsForAction(actionType?: CausalActionType): CapturedNetworkRequest[] {
    if (!actionType) return [...this.capturedRequests];
    return this.capturedRequests.filter((r) => r.causalActionType === actionType);
  }

  public getAllRequests(): CapturedNetworkRequest[] {
    return [...this.capturedRequests];
  }

  public clear(): void {
    this.capturedRequests = [];
    if (this.activeWindowTimeout) clearTimeout(this.activeWindowTimeout);
  }
}

/**
 * Attaches a causal listener to a Playwright page.
 */
export function setupCausalNetworkCapture(
  page: Page,
  session: CausalNetworkCaptureSession,
  options?: {
    currentOrigin?: string;
    onCapture?: (req: CapturedNetworkRequest) => void;
  }
): void {
  if (page.isClosed()) return;

  page.on('response', async (res: PlaywrightResponse) => {
    try {
      const req = res.request();
      const url = req.url();
      if (!url.startsWith('http://') && !url.startsWith('https://')) return;

      const method = req.method().toUpperCase();
      let pathName = '/';
      try {
        const parsed = new URL(url);
        pathName = parsed.pathname;
        if (options?.currentOrigin && parsed.origin !== options.currentOrigin) {
          // Allow cross-origin API calls if they match API patterns
          if (!pathName.includes('/api/') && !pathName.includes('/v1/') && !pathName.includes('/graphql')) {
            return;
          }
        }
      } catch {
        return;
      }

      // Ignore static asset requests
      if (
        /\.(js|mjs|cjs|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot|map|xml|pdf)$/i.test(pathName) ||
        pathName.startsWith('/_next/static') ||
        pathName.startsWith('/_nuxt')
      ) {
        return;
      }

      const status = res.status();
      const contentType = res.headers()['content-type'] || '';
      const authHeader = req.headers()['authorization'] || req.headers()['cookie'] || '';
      const authRequired = Boolean(authHeader);

      let reqBodyJson: unknown = undefined;
      const rawReqPostData = req.postData();
      if (rawReqPostData) {
        try {
          reqBodyJson = JSON.parse(rawReqPostData);
        } catch {}
      }

      let respJson: unknown = undefined;
      let respSnippet = '';
      if (contentType.includes('application/json') || contentType.includes('+json')) {
        try {
          const bodyBuf = await res.body().catch(() => null);
          if (bodyBuf) {
            const txt = bodyBuf.toString('utf8');
            respSnippet = txt.length > 500 ? txt.slice(0, 500) + '...' : txt;
            respJson = JSON.parse(txt);
          }
        } catch {}
      }

      const safeReqJson = reqBodyJson !== undefined ? maskSensitiveNetworkValues(reqBodyJson) : undefined;
      const safeRespJson = respJson !== undefined ? maskSensitiveNetworkValues(respJson) : undefined;
      const safeUrl = redactUrlSecrets(url);
      const safeSnippet = safeRespJson !== undefined
        ? JSON.stringify(safeRespJson).slice(0, 500)
        : redactSensitiveText(respSnippet).slice(0, 500);
      const captured: CapturedNetworkRequest = {
        method,
        url: safeUrl,
        path: pathName,
        status,
        contentType,
        queryParams: parseQueryParamsFromUrl(safeUrl),
        requestBody: rawReqPostData ? redactSensitiveText(rawReqPostData) : undefined,
        requestBodyJson: safeReqJson,
        responseSnippet: safeSnippet || undefined,
        responseJson: safeRespJson,
        authRequired,
      };

      const enriched = session.recordRequest(captured);
      options?.onCapture?.(enriched);
    } catch {}
  });
}

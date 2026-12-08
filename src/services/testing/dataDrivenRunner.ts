/**
 * OneSpec SDLC Studio — Data-Driven Execution Runner (P2-02)
 * Executes each DataDrivenRow empirically against HTTP endpoints or live Playwright forms
 * while enforcing strict per-URL environmentDetector safety guards, same-origin auth isolation,
 * query/path parameterization, and zero fabrication.
 */

import { detectEnvironment } from '@/lib/environmentDetector';
import { guardedFetch } from '@/lib/guardedFetch';
import { launchResilientChromium } from '@/services/crawler';
import { redactHeaders } from '@/services/testing/apiContractValidator';
import type { DataDrivenDataset, DataDrivenRow } from '@/types/testing';
import type { TargetEnvironmentMode } from '@/types/sdlc';

export interface RunDataDrivenOptions {
  dataset: DataDrivenDataset;
  targetUrl: string;
  mode?: 'API' | 'UI';
  environmentMode?: TargetEnvironmentMode;
  authHeaders?: Record<string, string>;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

const READ_ONLY_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const STATIC_ASSET_RE = /\.(?:png|jpe?g|gif|webp|svg|ico|css|js|mjs|woff2?|ttf|eot|map)(?:\?|$)/i;

function resolveTargetEndpointUrl(baseUrl: string, endpointOrRoute?: string): string {
  const base = baseUrl.replace(/\/$/, '');
  const pathPart = (endpointOrRoute || '/').trim();
  if (/^https?:\/\//i.test(pathPart)) return pathPart;
  return `${base}${pathPart.startsWith('/') ? pathPart : `/${pathPart}`}`;
}

function isSameOrigin(urlA: string, urlB: string): boolean {
  try {
    return new URL(urlA).origin === new URL(urlB).origin;
  } catch {
    return false;
  }
}

function escapeCssAttr(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function applyPathAndQueryParams(
  baseUrl: string,
  endpoint: string,
  inputs: Record<string, string | number | boolean>,
  appendQuery: boolean
): { url: string; remainingInputs: Record<string, string | number | boolean> } {
  const remainingInputs: Record<string, string | number | boolean> = { ...inputs };

  // Interpolate {param} and :param path placeholders from inputs
  const interpolated = endpoint.replace(/\{([^}]+)\}|:([A-Za-z_][A-Za-z0-9_]*)/g, (match, braceKey, colonKey) => {
    const key = (braceKey || colonKey) as string;
    if (key in remainingInputs && remainingInputs[key] !== undefined) {
      const val = encodeURIComponent(String(remainingInputs[key]));
      delete remainingInputs[key];
      return val;
    }
    return match;
  });

  const resolved = resolveTargetEndpointUrl(baseUrl, interpolated);
  if (!appendQuery || Object.keys(remainingInputs).length === 0) {
    return { url: resolved, remainingInputs };
  }

  try {
    const urlObj = new URL(resolved);
    for (const [k, v] of Object.entries(remainingInputs)) {
      if (k.startsWith('_')) continue;
      urlObj.searchParams.set(k, String(v));
    }
    return { url: urlObj.toString(), remainingInputs };
  } catch {
    return { url: resolved, remainingInputs };
  }
}

function buildSafeControlSelector(key: string): string {
  const escaped = escapeCssAttr(key);
  const parts = [
    `input[name="${escaped}"]`,
    `textarea[name="${escaped}"]`,
    `select[name="${escaped}"]`,
    `[name="${escaped}"]`,
    `input[placeholder*="${escaped}" i]`,
    `textarea[placeholder*="${escaped}" i]`,
    `[aria-label*="${escaped}" i]`,
  ];
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key)) {
    parts.splice(4, 0, `#${key}`);
  }
  return parts.join(', ');
}

export async function executeDataDrivenDataset(
  options: RunDataDrivenOptions
): Promise<DataDrivenDataset> {
  const {
    dataset,
    targetUrl,
    mode = 'API',
    environmentMode = 'AUTO_DETECT',
    authHeaders = {},
    timeoutMs = 15000,
    fetchFn,
  } = options;

  const now = new Date().toISOString();

  if (dataset.rows.length === 0) {
    return {
      ...dataset,
      updatedAt: now,
      rows: [],
    };
  }

  if (mode === 'UI') {
    const targetRouteUrl = resolveTargetEndpointUrl(targetUrl, dataset.targetRoutePath);
    const uiEnv = detectEnvironment(targetRouteUrl, environmentMode);

    // Enforce PRODUCTION_READ_ONLY guard before launching Chromium
    if (!uiEnv.isStagingOrLocal) {
      return {
        ...dataset,
        updatedAt: now,
        rows: dataset.rows.map((row) => ({
          ...row,
          executionStatus: 'NOT_RUN',
          provenance: 'NOT_RUN',
          actualResult: 'Skipped UI mutation: PRODUCTION_READ_ONLY guard active.',
        })),
      };
    }

    const updatedRows: DataDrivenRow[] = [];
    const safeExtraHeaders =
      isSameOrigin(targetUrl, targetRouteUrl) && Object.keys(authHeaders).length > 0
        ? authHeaders
        : undefined;

    const browser = await launchResilientChromium({ headless: true });
    try {
      for (const row of dataset.rows) {
        const startMs = Date.now();
        const context = await browser.newContext({
          viewport: { width: 1280, height: 800 },
          ...(safeExtraHeaders ? { extraHTTPHeaders: safeExtraHeaders } : {}),
        });
        try {
          const page = await context.newPage();
          const resp = await page.goto(targetRouteUrl, {
            waitUntil: 'domcontentloaded',
            timeout: timeoutMs,
          });

          const inputEntries = Object.entries(row.inputs || {}).filter(([k]) => !k.startsWith('_'));
          let matchedCount = 0;
          const unmatchedKeys: string[] = [];

          for (const [k, v] of inputEntries) {
            const selector = buildSafeControlSelector(k);
            let loc = page.locator(selector).first();
            if ((await loc.count()) === 0) {
              loc = page.getByLabel(k, { exact: false }).first();
            }
            if ((await loc.count()) === 0) {
              unmatchedKeys.push(k);
              continue;
            }

            matchedCount += 1;
            const meta = await loc
              .evaluate((el) => ({
                tag: el.tagName.toLowerCase(),
                type: (el as HTMLInputElement).type?.toLowerCase() || '',
              }))
              .catch(() => ({ tag: 'input', type: 'text' }));

            if (meta.tag === 'select') {
              await loc.selectOption(String(v)).catch(async () => {
                await loc.selectOption({ label: String(v) });
              });
            } else if (meta.tag === 'input' && (meta.type === 'checkbox' || meta.type === 'radio')) {
              const truthy = v === true || String(v).toLowerCase() === 'true' || String(v) === '1';
              await loc.setChecked(truthy);
            } else {
              await loc.fill(String(v));
            }
          }

          if (inputEntries.length > 0 && matchedCount === 0) {
            updatedRows.push({
              ...row,
              executionStatus: 'FAIL',
              actualStatus: String(resp?.status() ?? 0),
              actualResult: `No matching UI input controls found for keys: ${unmatchedKeys.join(', ')}`,
              durationMs: Math.max(1, Date.now() - startMs),
              provenance: 'MEASURED_PLAYWRIGHT',
            });
            continue;
          }

          const submitBtn = page.locator('button[type="submit"], input[type="submit"]').first();
          let lastStatus = resp?.status() ?? 200;
          if ((await submitBtn.count()) > 0) {
            const waitBudget = Math.min(timeoutMs, 3500);
            const [actionResp] = await Promise.all([
              page
                .waitForResponse(
                  (r) =>
                    !STATIC_ASSET_RE.test(r.url()) &&
                    (r.request().method() !== 'GET' ||
                      r.request().resourceType() === 'xhr' ||
                      r.request().resourceType() === 'fetch' ||
                      r.request().resourceType() === 'document'),
                  { timeout: waitBudget }
                )
                .catch(() => null),
              submitBtn.click(),
            ]);
            if (actionResp) lastStatus = actionResp.status();
          }

          const bodyText = await page.locator('body').innerText().catch(() => '');
          const statusOk =
            row.expectedStatus !== undefined
              ? lastStatus === row.expectedStatus
              : lastStatus >= 200 && lastStatus < 400;
          const textOk =
            !row.expectedUiText ||
            bodyText.toLowerCase().includes(row.expectedUiText.toLowerCase());
          const passed = statusOk && textOk;
          const durationMs = Math.max(1, Date.now() - startMs);
          const partialNote =
            unmatchedKeys.length > 0 ? ` (unmatched inputs: ${unmatchedKeys.join(', ')})` : '';

          updatedRows.push({
            ...row,
            executionStatus: passed ? 'PASS' : 'FAIL',
            actualStatus: String(lastStatus),
            actualResult: passed
              ? `UI assertion passed (HTTP ${lastStatus})${partialNote}`
              : !statusOk
              ? `Expected HTTP ${row.expectedStatus ?? '2xx/3xx'}, got ${lastStatus}${partialNote}`
              : `Expected UI text "${row.expectedUiText}" not rendered${partialNote}`,
            durationMs,
            provenance: 'MEASURED_PLAYWRIGHT',
          });
        } catch (err) {
          updatedRows.push({
            ...row,
            executionStatus: 'FAIL',
            actualResult: err instanceof Error ? err.message : String(err),
            durationMs: Math.max(1, Date.now() - startMs),
            provenance: 'MEASURED_PLAYWRIGHT',
          });
        } finally {
          await context.close().catch(() => {});
        }
      }
    } finally {
      await browser.close().catch(() => {});
    }

    return {
      ...dataset,
      updatedAt: now,
      rows: updatedRows,
    };
  }

  // Empirical API execution mode
  const rowsOut: DataDrivenRow[] = [];
  for (const row of dataset.rows) {
    const rawInputs = { ...(row.inputs || {}) };
    const method = String(rawInputs._method || dataset.httpMethod || 'GET').toUpperCase();
    const endpoint = String(rawInputs._endpoint || dataset.targetEndpoint || '/');
    delete rawInputs._method;
    delete rawInputs._endpoint;

    const isReadOnly = READ_ONLY_HTTP_METHODS.has(method);
    const isMutating = !isReadOnly;

    const { url, remainingInputs } = applyPathAndQueryParams(
      targetUrl,
      endpoint,
      rawInputs,
      isReadOnly
    );

    // Re-evaluate environment guard per resolved row URL to prevent _endpoint bypass
    const rowEnv = detectEnvironment(url, environmentMode);
    if (isMutating && !rowEnv.isStagingOrLocal) {
      rowsOut.push({
        ...row,
        executionStatus: 'NOT_RUN',
        provenance: 'NOT_RUN',
        actualResult: `Blocked ${method} ${endpoint}: PRODUCTION_READ_ONLY guard active.`,
      });
      continue;
    }

    // Only attach authHeaders on same-origin requests to prevent token exfiltration
    const allowAuthHeaders = isSameOrigin(targetUrl, url);
    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      ...(allowAuthHeaders ? authHeaders : {}),
    };

    const shouldSendBody =
      isMutating && (method !== 'DELETE' || Object.keys(remainingInputs).length > 0);
    if (shouldSendBody) {
      headers['Content-Type'] = 'application/json';
    }

    const startMs = Date.now();
    try {
      const init: RequestInit = {
        method,
        headers,
        body: shouldSendBody ? JSON.stringify(remainingInputs) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      };
      const res = fetchFn ? await fetchFn(url, init) : await guardedFetch(url, init);
      const durationMs = Math.max(1, Date.now() - startMs);
      const bodyText = await res.text().catch(() => '');

      const statusMatches =
        row.expectedStatus !== undefined
          ? res.status === row.expectedStatus
          : res.status >= 200 && res.status < 400;
      const textMatches =
        !row.expectedUiText ||
        bodyText.toLowerCase().includes(row.expectedUiText.toLowerCase());
      const passed = statusMatches && textMatches;

      const redactedHdrs = redactHeaders(headers);
      const excerpt = bodyText.replace(/\s+/g, ' ').trim().slice(0, 180);

      rowsOut.push({
        ...row,
        executionStatus: passed ? 'PASS' : 'FAIL',
        actualStatus: String(res.status),
        actualResult: passed
          ? `HTTP ${res.status} (${Object.keys(redactedHdrs).length} hdrs)${excerpt ? `: ${excerpt}` : ''}`
          : !statusMatches
          ? `Status mismatch: expected HTTP ${row.expectedStatus ?? '2xx/3xx'}, received HTTP ${res.status}${excerpt ? ` — ${excerpt}` : ''}`
          : `Response missing expected text "${row.expectedUiText}" (HTTP ${res.status})`,
        durationMs,
        provenance: 'EMPIRICAL_API',
      });
    } catch (err) {
      rowsOut.push({
        ...row,
        executionStatus: 'FAIL',
        actualStatus: 'NETWORK_ERROR',
        actualResult: err instanceof Error ? err.message : String(err),
        durationMs: Math.max(1, Date.now() - startMs),
        provenance: 'EMPIRICAL_API',
      });
    }
  }

  return {
    ...dataset,
    updatedAt: now,
    rows: rowsOut,
  };
}

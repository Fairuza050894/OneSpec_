/**
 * OneSpec SDLC Studio — Data-Driven Execution Runner (P2-02)
 * Executes each DataDrivenRow empirically against HTTP endpoints or live Playwright forms
 * while enforcing strict environmentDetector production safety guards and zero fabrication.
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

function resolveTargetEndpointUrl(baseUrl: string, endpointOrRoute?: string): string {
  const base = baseUrl.replace(/\/$/, '');
  const pathPart = (endpointOrRoute || '/').trim();
  if (/^https?:\/\//i.test(pathPart)) return pathPart;
  return `${base}${pathPart.startsWith('/') ? pathPart : `/${pathPart}`}`;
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

  const env = detectEnvironment(targetUrl, environmentMode);
  const now = new Date().toISOString();

  if (mode === 'UI') {
    const updatedRows: DataDrivenRow[] = [];
    const browser = await launchResilientChromium({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();

      for (const row of dataset.rows) {
        if (!env.isStagingOrLocal) {
          updatedRows.push({
            ...row,
            executionStatus: 'NOT_RUN',
            provenance: 'NOT_RUN',
            actualResult: 'Skipped UI mutation: PRODUCTION_READ_ONLY guard active.',
          });
          continue;
        }

        const startMs = Date.now();
        try {
          const url = resolveTargetEndpointUrl(targetUrl, dataset.targetRoutePath);
          const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
          for (const [k, v] of Object.entries(row.inputs || {})) {
            if (k.startsWith('_')) continue;
            const selector = `[name="${k}"], #${k}, input[placeholder*="${k}" i]`;
            const loc = page.locator(selector).first();
            if ((await loc.count()) > 0) {
              await loc.fill(String(v));
            }
          }
          const submitBtn = page.locator('button[type="submit"], input[type="submit"]').first();
          let lastStatus = resp?.status() ?? 200;
          if ((await submitBtn.count()) > 0) {
            const [postResp] = await Promise.all([
              page
                .waitForResponse((r) => r.request().method() !== 'GET', { timeout: 3500 })
                .catch(() => null),
              submitBtn.click(),
            ]);
            if (postResp) lastStatus = postResp.status();
          }

          const bodyText = await page.locator('body').innerText().catch(() => '');
          const statusOk =
            row.expectedStatus === undefined || lastStatus === row.expectedStatus;
          const textOk =
            !row.expectedUiText ||
            bodyText.toLowerCase().includes(row.expectedUiText.toLowerCase());
          const passed = statusOk && textOk;
          const durationMs = Math.max(1, Date.now() - startMs);

          updatedRows.push({
            ...row,
            executionStatus: passed ? 'PASS' : 'FAIL',
            actualStatus: String(lastStatus),
            actualResult: passed
              ? `UI assertion passed (HTTP ${lastStatus})`
              : !statusOk
              ? `Expected HTTP ${row.expectedStatus}, got ${lastStatus}`
              : `Expected UI text "${row.expectedUiText}" not rendered`,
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
        }
      }
      await context.close().catch(() => {});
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

    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    if (isMutating && !env.isStagingOrLocal) {
      rowsOut.push({
        ...row,
        executionStatus: 'NOT_RUN',
        provenance: 'NOT_RUN',
        actualResult: `Blocked ${method} ${endpoint}: PRODUCTION_READ_ONLY guard active.`,
      });
      continue;
    }

    const url = resolveTargetEndpointUrl(targetUrl, endpoint);
    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      ...authHeaders,
    };
    if (isMutating) {
      headers['Content-Type'] = 'application/json';
    }

    const startMs = Date.now();
    try {
      const init: RequestInit = {
        method,
        headers,
        body: isMutating ? JSON.stringify(rawInputs) : undefined,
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

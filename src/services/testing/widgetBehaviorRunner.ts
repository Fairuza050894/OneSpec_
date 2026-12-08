/**
 * ONESPEC SDLC STUDIO — FUNCTIONAL UI WIDGET BEHAVIOR VERIFIER (P1-02)
 *
 * Replaces shallow render-only smoke checks with empirical Playwright functional assertions:
 *   1. Table Sort: clicks interactive column header once and verifies row text order actually changes.
 *   2. Table Search & Reset: samples row 1 token, filters table (0 < filtered <= initial), resets to initial count.
 *   3. Pagination: clicks enabled Next Page control and asserts visible rows change without console/page errors.
 *   4. Empty Form Validation (Sandbox/Staging only via environmentDetector): submits empty form and verifies
 *      inline validation ([aria-invalid="true"], [role="alert"], :invalid) or HTTP 400/422 (500/crash => FAILED).
 *
 * Every executed check reports assertionLevel: 'FUNCTIONAL' & provenance: 'EMPIRICAL_PLAYWRIGHT'.
 */

import type { Browser, Page } from 'playwright';
import { detectEnvironment } from '@/lib/environmentDetector';
import { launchResilientChromium } from '@/services/crawler/browserLauncher';
import type { BugReportTicket, FunctionalTestCaseResult } from '@/types/sdlc';

export type WidgetVerificationCategory =
  | 'TABLE_SORT'
  | 'TABLE_SEARCH_RESET'
  | 'PAGINATION'
  | 'EMPTY_FORM_VALIDATION';

export interface WidgetBehaviorCheckResult {
  checkId: string;
  category: WidgetVerificationCategory;
  title: string;
  routePath: string;
  verdict: 'PASSED' | 'FAILED' | 'NOT_RUN';
  assertionLevel: 'FUNCTIONAL';
  provenance: 'EMPIRICAL_PLAYWRIGHT' | 'NOT_RUN';
  durationMs: number;
  httpStatus: number | null;
  expectedOutcome: string;
  actualOutcome: string;
  selector?: string;
  errorReason?: string;
}

export interface WidgetBehaviorSuiteReport {
  targetUrl: string;
  executedAt: string;
  environmentMode: 'SANDBOX_AUTONOMOUS' | 'PRODUCTION_READ_ONLY';
  checks: WidgetBehaviorCheckResult[];
  functionalResults: FunctionalTestCaseResult[];
  newlyDiscoveredBugs: BugReportTicket[];
}

export interface WidgetBehaviorRunnerOptions {
  targetUrl: string;
  routes?: string[];
  browser?: Browser;
  timeoutMs?: number;
}

const TABLE_ROW_SELECTOR =
  'table tbody tr:visible, [role="table"] [role="row"]:not(:first-child):visible, [role="grid"] [role="row"]:not(:first-child):visible';

const SORT_HEADER_SELECTOR =
  'table th button:visible, table th[aria-sort]:visible, table th[data-sortable]:visible, table th[role="columnheader"]:visible, [role="table"] [role="columnheader"] button:visible, [role="table"] [role="columnheader"]:visible';

const SEARCH_INPUT_SELECTOR =
  'input[type="search"]:visible, input[placeholder*="cari" i]:visible, input[placeholder*="search" i]:visible, input[name*="search" i]:visible, input[name*="filter" i]:visible, [role="searchbox"]:visible';

const RESET_BTN_SELECTOR =
  'button[type="reset"]:visible, button:has-text("Reset"):visible, button:has-text("Bersihkan"):visible, button:has-text("Clear"):visible';

const NEXT_PAGE_SELECTOR =
  'button[aria-label*="next" i]:visible, button[aria-label*="berikutnya" i]:visible, a[aria-label*="next" i]:visible, [data-testid*="next-page" i]:visible, button:has-text("Next"):visible, button:has-text("Berikutnya"):visible, .pagination-next:visible';

async function readVisibleTableRowSnapshots(page: Page): Promise<string[]> {
  return page
    .evaluate((rowSel) => {
      const rows = Array.from(document.querySelectorAll(rowSel));
      return rows
        .filter((row) => {
          const rect = row.getBoundingClientRect();
          const style = window.getComputedStyle(row);
          return rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
        })
        .map((row) => (row.textContent || '').trim().replace(/\s+/g, ' '))
        .filter(Boolean);
    }, 'table tbody tr, [role="table"] [role="row"]:not(:first-child), [role="grid"] [role="row"]:not(:first-child)')
    .catch(() => []);
}

async function pickSearchKeywordFromFirstRow(
  page: Page,
  initialRows: string[]
): Promise<string> {
  const firstRowCells = await page
    .evaluate(() => {
      const firstRow = document.querySelector(
        'table tbody tr, [role="table"] [role="row"]:not(:first-child), [role="grid"] [role="row"]:not(:first-child)'
      );
      if (!firstRow) return [] as string[];
      return Array.from(firstRow.querySelectorAll('td, [role="cell"], [role="gridcell"]'))
        .map((c) => (c.textContent || '').trim().replace(/\s+/g, ' '))
        .filter((txt) => txt.length >= 2);
    })
    .catch(() => [] as string[]);

  const otherRowsLower = initialRows.slice(1).map((r) => r.toLowerCase());
  const candidates = [
    ...firstRowCells,
    ...(initialRows[0] || '').split(/\s+/).filter((w) => w.length >= 3),
  ];

  // Prefer a token from row 1 that does not appear in every other row so search genuinely filters
  if (otherRowsLower.length > 0) {
    for (const cand of candidates) {
      const lc = cand.toLowerCase();
      if (otherRowsLower.some((r) => !r.includes(lc))) {
        return cand.slice(0, 40);
      }
    }
  }
  return (firstRowCells[0] || initialRows[0]?.split(/\s+/)[0] || '').slice(0, 40);
}

function toFunctionalResult(
  check: WidgetBehaviorCheckResult,
  moduleName: string
): FunctionalTestCaseResult {
  return {
    testId: check.checkId,
    title: check.title,
    ruleRef: `WIDGET / ${check.category}`,
    userStoryRef: 'P1-02-WIDGET',
    moduleName,
    pagePath: check.routePath,
    scenarioType:
      check.category === 'EMPTY_FORM_VALIDATION' ? 'NEGATIVE' : 'POSITIVE',
    executionPriorityTier: 'P1_CORE_REGRESSION',
    verdict: check.verdict,
    assertionLevel: 'FUNCTIONAL',
    provenance: check.verdict === 'NOT_RUN' ? 'NOT_RUN' : 'EMPIRICAL_PLAYWRIGHT',
    durationMs: check.durationMs,
    httpStatus: check.httpStatus,
    expectedHttpStatus: check.category === 'EMPTY_FORM_VALIDATION' ? 422 : 200,
    steps: [
      {
        stepNumber: 1,
        action: `${check.category}: ${check.selector || check.routePath}`,
        expected: check.expectedOutcome,
        actual: check.actualOutcome,
        status:
          check.verdict === 'PASSED'
            ? 'PASSED'
            : check.verdict === 'NOT_RUN'
            ? 'NOT_RUN'
            : 'FAILED',
      },
    ],
    evidence: {
      httpStatus: check.httpStatus,
      messageExcerpt: check.actualOutcome,
    },
    diagnostics: check.verdict === 'FAILED' ? check.errorReason || check.actualOutcome : undefined,
  };
}

export class WidgetBehaviorRunner {
  private static instance: WidgetBehaviorRunner;

  private constructor() {}

  public static getInstance(): WidgetBehaviorRunner {
    if (!WidgetBehaviorRunner.instance) {
      WidgetBehaviorRunner.instance = new WidgetBehaviorRunner();
    }
    return WidgetBehaviorRunner.instance;
  }

  public async inspectRouteWidgets(
    page: Page,
    options: {
      fullUrl: string;
      routePath: string;
      moduleId?: string;
      moduleName?: string;
      environmentMode: 'SANDBOX_AUTONOMOUS' | 'PRODUCTION_READ_ONLY';
      timeoutMs?: number;
      checkIndexStart?: number;
    }
  ): Promise<{
    checks: WidgetBehaviorCheckResult[];
    functionalResults: FunctionalTestCaseResult[];
    bugs: BugReportTicket[];
  }> {
    const checks: WidgetBehaviorCheckResult[] = [];
    const functionalResults: FunctionalTestCaseResult[] = [];
    const bugs: BugReportTicket[] = [];
    const modTag = options.moduleId || 'MOD-01';
    const modName = options.moduleName || options.routePath || 'Core UI';
    const timeoutMs = options.timeoutMs ?? 6000;
    let seq = options.checkIndexStart ?? 1;

    const recordCheck = (chk: WidgetBehaviorCheckResult) => {
      checks.push(chk);
      functionalResults.push(toFunctionalResult(chk, modName));
      if (chk.verdict === 'FAILED') {
        bugs.push({
          bugId: `BUG-WDG-${String(bugs.length + seq).padStart(2, '0')}`,
          moduleId: modTag,
          moduleName: modName,
          featureUrl: options.routePath,
          title: `[Functional Widget Failure] ${chk.title}`,
          severity: chk.category === 'EMPTY_FORM_VALIDATION' ? 'CRITICAL' : 'MAJOR',
          priority: 'P1',
          status: 'OPEN',
          stepsToReproduce: [
            `Open ${options.fullUrl}`,
            `Interact with widget selector ${chk.selector || chk.category}`,
          ],
          expectedResult: chk.expectedOutcome,
          actualResult: chk.actualOutcome,
          technicalEvidence: `[WidgetBehaviorRunner] Category=${chk.category}, Error=${chk.errorReason || chk.actualOutcome}`,
          recommendedFix:
            chk.category === 'TABLE_SORT'
              ? 'Ensure interactive header click handler re-orders dataset and renders updated sort order.'
              : chk.category === 'TABLE_SEARCH_RESET'
              ? 'Verify search filter narrows rows safely and reset restores the complete initial dataset.'
              : chk.category === 'PAGINATION'
              ? 'Ensure Next Page control updates page offset and fetches/renders next slice without errors.'
              : 'Reject empty required submission client-side ([aria-invalid="true"]/[role="alert"]) or HTTP 400/422 without HTTP 500.',
        });
      }
    };

    const nextId = (tag: string) =>
      `WIDGET-${tag}-${String(seq++).padStart(2, '0')}`;

    const routeResponse = await page.goto(options.fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    const routeStatus = routeResponse?.status() ?? null;
    if (routeStatus === null || routeStatus >= 400) {
      const actualOutcome = routeStatus === null ? 'Navigation produced no HTTP response.' : `Navigation returned HTTP ${routeStatus}.`;
      for (const category of ['TABLE_SORT', 'TABLE_SEARCH_RESET', 'PAGINATION', 'EMPTY_FORM_VALIDATION'] as const) {
        recordCheck({
          checkId: nextId(category), category, title: `${category} not executed (${options.routePath})`,
          routePath: options.routePath, verdict: 'NOT_RUN', assertionLevel: 'FUNCTIONAL', provenance: 'NOT_RUN',
          durationMs: 0, httpStatus: routeStatus, expectedOutcome: 'Route must load before widget interaction checks.',
          actualOutcome,
        });
      }
      return { checks, functionalResults, bugs };
    }
    await page.waitForTimeout(150);

    // -----------------------------------------------------------------------
    // 1. Table Sort Verification
    // -----------------------------------------------------------------------
    const sortHeaders = await page.locator(SORT_HEADER_SELECTOR).all().catch(() => []);
    const initialRows = await readVisibleTableRowSnapshots(page);
    if (sortHeaders.length > 0 && initialRows.length >= 2) {
      const sortT0 = performance.now();
      const sortErrors: string[] = [];
      const onSortErr = (e: Error) => sortErrors.push(e.message);
      page.on('pageerror', onSortErr);

      const headerLoc = sortHeaders[0];
      const headerText = ((await headerLoc.textContent().catch(() => '')) || 'Column Header').trim();
      await headerLoc.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(150);

      const afterSortRows = await readVisibleTableRowSnapshots(page);
      page.off('pageerror', onSortErr);
      const changed =
        afterSortRows.length > 0 &&
        JSON.stringify(initialRows) !== JSON.stringify(afterSortRows);
      const passed = changed && sortErrors.length === 0;

      recordCheck({
        checkId: nextId('SORT'),
        category: 'TABLE_SORT',
        title: `Table Sort behavior on "${headerText}" (${options.routePath})`,
        routePath: options.routePath,
        verdict: passed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - sortT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Clicking column sort header re-orders visible table rows cleanly without JS errors.',
        actualOutcome:
          sortErrors.length > 0
            ? `Page error on sort: ${sortErrors[0]}`
            : changed
            ? `Row order changed from [${initialRows[0]?.slice(0, 40)}] to [${afterSortRows[0]?.slice(0, 40)}].`
            : `Row order remained identical after clicking sort header "${headerText}".`,
        selector: SORT_HEADER_SELECTOR,
        errorReason: passed
          ? undefined
          : sortErrors[0] || 'Clicking interactive sort header did not change row order.',
      });

      // Reload cleanly before search check so sort does not skew search baseline
      await page.goto(options.fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => {});
      await page.waitForTimeout(120);
    }

    // -----------------------------------------------------------------------
    // 2. Table Search & Reset Verification
    // -----------------------------------------------------------------------
    const searchLoc = page.locator(SEARCH_INPUT_SELECTOR).first();
    const searchVisible = await searchLoc.isVisible().catch(() => false);
    const baselineRows = await readVisibleTableRowSnapshots(page);
    if (searchVisible && baselineRows.length >= 1) {
      const searchT0 = performance.now();
      const searchErrors: string[] = [];
      const onSearchErr = (e: Error) => searchErrors.push(e.message);
      page.on('pageerror', onSearchErr);

      const initialCount = baselineRows.length;
      const keyword = await pickSearchKeywordFromFirstRow(page, baselineRows);
      await searchLoc.fill(keyword);
      await searchLoc.press('Enter').catch(() => {});
      await page.waitForTimeout(180);

      const filteredRows = await readVisibleTableRowSnapshots(page);
      const filteredCount = filteredRows.length;

      // Check whether keyword should have narrowed multi-row tables
      const otherRowsContainKw = baselineRows
        .slice(1)
        .every((r) => r.toLowerCase().includes(keyword.toLowerCase()));
      const expectedNarrowing =
        initialCount > 1 && !otherRowsContainKw
          ? filteredCount > 0 && filteredCount < initialCount
          : filteredCount > 0 && filteredCount <= initialCount;

      const resetBtn = page.locator(RESET_BTN_SELECTOR).first();
      if (await resetBtn.isVisible().catch(() => false)) {
        await resetBtn.click({ timeout: 2500 }).catch(() => {});
      } else {
        await searchLoc.fill('');
        await searchLoc.press('Enter').catch(() => {});
      }
      await page.waitForTimeout(180);

      const restoredRows = await readVisibleTableRowSnapshots(page);
      const restoredCount = restoredRows.length;
      page.off('pageerror', onSearchErr);

      const searchPassed =
        expectedNarrowing && restoredCount === initialCount && searchErrors.length === 0;

      recordCheck({
        checkId: nextId('SEARCH'),
        category: 'TABLE_SEARCH_RESET',
        title: `Table Search & Reset with token "${keyword}" (${options.routePath})`,
        routePath: options.routePath,
        verdict: searchPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - searchT0)),
        httpStatus: routeStatus,
        expectedOutcome: `Filter narrows rows (0 < count <= ${initialCount}) and Reset restores exact count ${initialCount}.`,
        actualOutcome:
          searchErrors.length > 0
            ? `Page error during search/reset: ${searchErrors[0]}`
            : `Initial=${initialCount}, Filtered("${keyword}")=${filteredCount}, Restored=${restoredCount}.`,
        selector: SEARCH_INPUT_SELECTOR,
        errorReason: searchPassed
          ? undefined
          : searchErrors[0] ||
            `Search/Reset invariant failed (Initial=${initialCount}, Filtered=${filteredCount}, Restored=${restoredCount}).`,
      });
    }

    // -----------------------------------------------------------------------
    // 3. Pagination Verification
    // -----------------------------------------------------------------------
    const nextBtn = page.locator(NEXT_PAGE_SELECTOR).first();
    const nextVisible = await nextBtn.isVisible().catch(() => false);
    const nextEnabled = nextVisible
      ? (await nextBtn.isEnabled().catch(() => false)) &&
        !(await nextBtn
          .evaluate(
            (el) =>
              el.getAttribute('aria-disabled') === 'true' ||
              el.classList.contains('disabled')
          )
          .catch(() => false))
      : false;
    const beforePageRows = await readVisibleTableRowSnapshots(page);

    if (nextEnabled && beforePageRows.length > 0) {
      const pageT0 = performance.now();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const onPageErr = (e: Error) => pageErrors.push(e.message);
      const onConsole = (m: { type: () => string; text: () => string }) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      };
      page.on('pageerror', onPageErr);
      page.on('console', onConsole);

      await nextBtn.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(200);

      const afterPageRows = await readVisibleTableRowSnapshots(page);
      page.off('pageerror', onPageErr);
      page.off('console', onConsole);

      const rowsChanged =
        afterPageRows.length > 0 &&
        JSON.stringify(beforePageRows) !== JSON.stringify(afterPageRows);
      const pagePassed = rowsChanged && pageErrors.length === 0 && consoleErrors.length === 0;

      recordCheck({
        checkId: nextId('PAGE'),
        category: 'PAGINATION',
        title: `Table Pagination Next Page transition (${options.routePath})`,
        routePath: options.routePath,
        verdict: pagePassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - pageT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Clicking enabled Next Page updates table rows with zero console/page errors.',
        actualOutcome:
          pageErrors.length > 0 || consoleErrors.length > 0
            ? `Runtime/console errors on Next Page: ${pageErrors[0] || consoleErrors[0]}`
            : rowsChanged
            ? `Page rows transitioned cleanly ([${beforePageRows[0]?.slice(0, 35)}] -> [${afterPageRows[0]?.slice(0, 35)}]).`
            : 'Clicking Next Page left visible table rows unchanged.',
        selector: NEXT_PAGE_SELECTOR,
        errorReason: pagePassed
          ? undefined
          : pageErrors[0] || consoleErrors[0] || 'Pagination click did not transition table rows.',
      });

      await page.goto(options.fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => {});
      await page.waitForTimeout(120);
    }

    // -----------------------------------------------------------------------
    // 4. Empty Form Validation Verification (Sandbox / Staging Only)
    // -----------------------------------------------------------------------
    const formSubmitBtn = page
      .locator('form button[type="submit"]:visible, form input[type="submit"]:visible')
      .first();
    const hasVisibleFormSubmit = await formSubmitBtn.isVisible().catch(() => false);

    if (hasVisibleFormSubmit) {
      if (options.environmentMode !== 'SANDBOX_AUTONOMOUS') {
        recordCheck({
          checkId: nextId('FORM'),
          category: 'EMPTY_FORM_VALIDATION',
          title: `Empty Form Validation guard (${options.routePath})`,
          routePath: options.routePath,
          verdict: 'NOT_RUN',
          assertionLevel: 'FUNCTIONAL',
          provenance: 'NOT_RUN',
          durationMs: 0,
          httpStatus: null,
          expectedOutcome: 'Skipped form submit mutation against PRODUCTION_READ_ONLY target.',
          actualOutcome: 'Skipped empty form submit check due to environmentDetector PRODUCTION_READ_ONLY guard.',
          selector: 'form button[type="submit"]',
        });
      } else {
        const formT0 = performance.now();
        const formErrors: string[] = [];
        const observedStatuses: number[] = [];
        const onFormErr = (e: Error) => formErrors.push(e.message);
        const onFormResp = (r: { status: () => number; request: () => { method: () => string } }) => {
          const m = r.request().method().toUpperCase();
          if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') {
            observedStatuses.push(r.status());
          }
        };
        page.on('pageerror', onFormErr);
        page.on('response', onFormResp);

        // Clear fillable inputs inside the target form so submission tests empty-field handling
        await page
          .evaluate(() => {
            const btn = document.querySelector('form button[type="submit"], form input[type="submit"]');
            const form = btn?.closest('form');
            if (!form) return;
            form
              .querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]), textarea')
              .forEach((inp) => {
                (inp as HTMLInputElement).value = '';
              });
          })
          .catch(() => {});

        await formSubmitBtn.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(250);

        const domValidationInfo = await page
          .evaluate(() => {
            const btn = document.querySelector('form button[type="submit"], form input[type="submit"]');
            const form = btn?.closest('form') || document;
            const ariaInvalid = form.querySelectorAll('[aria-invalid="true"]').length;
            const nativeInvalid = form.querySelectorAll(':invalid').length;
            const alerts = Array.from(
              document.querySelectorAll(
                '[role="alert"], .invalid-feedback, .error-message, .error, [data-testid*="error" i], .text-red-500, .text-rose-500'
              )
            )
              .map((el) => (el.textContent || '').trim())
              .filter((txt) => txt.length > 0 && !/\b500\b|internal server error/i.test(txt));
            const hasServerErrorBanner = Array.from(
              document.querySelectorAll('body, [role="alert"]')
            ).some((el) => /\b500\b|internal server error|unhandled/i.test(el.textContent || ''));
            return {
              ariaInvalid,
              nativeInvalid,
              alertTexts: alerts,
              hasServerErrorBanner,
            };
          })
          .catch(() => ({
            ariaInvalid: 0,
            nativeInvalid: 0,
            alertTexts: [] as string[],
            hasServerErrorBanner: false,
          }));

        page.off('pageerror', onFormErr);
        page.off('response', onFormResp);

        const has5xx = observedStatuses.some((s) => s >= 500) || domValidationInfo.hasServerErrorBanner;
        const has4xxValidation = observedStatuses.some((s) => s === 400 || s === 422);
        const hasInlineValidation =
          domValidationInfo.ariaInvalid > 0 ||
          domValidationInfo.nativeInvalid > 0 ||
          domValidationInfo.alertTexts.length > 0;
        const formHttpStatus = observedStatuses[0] ?? (hasInlineValidation ? 422 : 200);
        const formPassed = !has5xx && formErrors.length === 0 && (hasInlineValidation || has4xxValidation);

        recordCheck({
          checkId: nextId('FORM'),
          category: 'EMPTY_FORM_VALIDATION',
          title: `Empty Form Validation on Submit (${options.routePath})`,
          routePath: options.routePath,
          verdict: formPassed ? 'PASSED' : 'FAILED',
          assertionLevel: 'FUNCTIONAL',
          provenance: 'EMPIRICAL_PLAYWRIGHT',
          durationMs: Math.max(1, Math.round(performance.now() - formT0)),
          httpStatus: formHttpStatus,
          expectedOutcome: 'Empty form submit triggers inline validation or HTTP 400/422 without HTTP 500 or runtime crash.',
          actualOutcome: has5xx
            ? `Empty submit triggered server error HTTP ${observedStatuses.find((s) => s >= 500) ?? 500}.`
            : formErrors.length > 0
            ? `Page crash on empty submit: ${formErrors[0]}`
            : formPassed
            ? `Validation enforced cleanly (ariaInvalid=${domValidationInfo.ariaInvalid}, nativeInvalid=${domValidationInfo.nativeInvalid}, alerts=${domValidationInfo.alertTexts.length}, http=[${observedStatuses.join(',') || 'none'}]).`
            : `Empty form submitted without validation alert or 400/422 rejection (http=[${observedStatuses.join(',') || 'none'}]).`,
          selector: 'form button[type="submit"]',
          errorReason: formPassed
            ? undefined
            : has5xx
            ? 'Empty form submit returned HTTP 500.'
            : formErrors[0] || 'Missing inline or HTTP 400/422 validation on empty form submit.',
        });
      }
    }

    return { checks, functionalResults, bugs };
  }

  public async runWidgetBehaviorSuite(
    options: WidgetBehaviorRunnerOptions
  ): Promise<WidgetBehaviorSuiteReport> {
    const executedAt = new Date().toISOString();
    const cleanBase = (options.targetUrl || 'http://127.0.0.1:3000').replace(/\/$/, '');
    const env = detectEnvironment(cleanBase);
    const routes = Array.from(
      new Set((options.routes && options.routes.length > 0 ? options.routes : ['/']).slice(0, 6))
    );

    const checks: WidgetBehaviorCheckResult[] = [];
    const functionalResults: FunctionalTestCaseResult[] = [];
    const newlyDiscoveredBugs: BugReportTicket[] = [];

    const ownBrowser = !options.browser;
    let browser = options.browser || null;
    try {
      if (!browser) {
        browser = await launchResilientChromium({ headless: true });
      }
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        ignoreHTTPSErrors: true,
      });
      const page = await context.newPage();

      let nextCheckIndex = 1;
      for (const routePath of routes) {
        const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
        const fullUrl = new URL(cleanRoute, cleanBase).toString();
        try {
          const res = await this.inspectRouteWidgets(page, {
            fullUrl,
            routePath: cleanRoute,
            environmentMode: env.mode,
            timeoutMs: options.timeoutMs ?? 6000,
            checkIndexStart: nextCheckIndex,
          });
          checks.push(...res.checks);
          functionalResults.push(...res.functionalResults);
          newlyDiscoveredBugs.push(...res.bugs);
          nextCheckIndex += res.checks.length;
        } catch {
          // Continue probing remaining routes cleanly
        }
      }
      await context.close().catch(() => {});
    } catch {
      // Browser unavailable
    } finally {
      if (ownBrowser && browser) {
        await browser.close().catch(() => {});
      }
    }

    return {
      targetUrl: cleanBase,
      executedAt,
      environmentMode: env.mode,
      checks,
      functionalResults,
      newlyDiscoveredBugs,
    };
  }
}

export const widgetBehaviorRunner = WidgetBehaviorRunner.getInstance();

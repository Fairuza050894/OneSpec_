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
  | 'EMPTY_FORM_VALIDATION'
  | 'MODAL_DIALOG'
  | 'TABS'
  | 'DROPDOWN_COMBOBOX'
  | 'CHECKBOX_RADIO_TOGGLE'
  | 'DATE_PICKER'
  | 'FILE_UPLOAD'
  | 'ACCORDION';

export const ALL_WIDGET_CATEGORIES: readonly WidgetVerificationCategory[] = [
  'TABLE_SORT',
  'TABLE_SEARCH_RESET',
  'PAGINATION',
  'EMPTY_FORM_VALIDATION',
  'MODAL_DIALOG',
  'TABS',
  'DROPDOWN_COMBOBOX',
  'CHECKBOX_RADIO_TOGGLE',
  'DATE_PICKER',
  'FILE_UPLOAD',
  'ACCORDION',
];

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
      check.category === 'EMPTY_FORM_VALIDATION' || check.category === 'FILE_UPLOAD'
        ? 'NEGATIVE'
        : 'POSITIVE',
    executionPriorityTier: 'P1_CORE_REGRESSION',
    verdict: check.verdict,
    assertionLevel: 'FUNCTIONAL',
    provenance: check.verdict === 'NOT_RUN' ? 'NOT_RUN' : 'EMPIRICAL_PLAYWRIGHT',
    durationMs: check.durationMs,
    httpStatus: check.httpStatus,
    expectedHttpStatus:
      check.category === 'EMPTY_FORM_VALIDATION' || check.category === 'FILE_UPLOAD' ? 422 : 200,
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
              : chk.category === 'EMPTY_FORM_VALIDATION'
              ? 'Reject empty required submission client-side ([aria-invalid="true"]/[role="alert"]) or HTTP 400/422 without HTTP 500.'
              : chk.category === 'MODAL_DIALOG'
              ? 'Ensure modal opens on trigger, traps focus inside dialog, closes on Escape, and returns focus to the trigger.'
              : chk.category === 'TABS'
              ? 'Update aria-selected on tabs and toggle visibility of matching role="tabpanel" elements.'
              : chk.category === 'DROPDOWN_COMBOBOX'
              ? 'Ensure dropdown/combobox opens options, updates value on selection, and displays feedback for empty state.'
              : chk.category === 'CHECKBOX_RADIO_TOGGLE'
              ? 'Ensure checkbox/radio/switch toggles checked and aria-checked state consistently on click.'
              : chk.category === 'DATE_PICKER'
              ? 'Accept valid dates within min/max bounds and mark out-of-range or malformed dates invalid.'
              : chk.category === 'FILE_UPLOAD'
              ? 'Validate file type/size client-side or server-side and reject disallowed uploads with aria-invalid or error alert.'
              : 'Toggle aria-expanded and matching panel visibility when accordion trigger is clicked.',
        });
      }
    };

    const nextId = (tag: string) =>
      `WIDGET-${tag}-${String(seq++).padStart(2, '0')}`;

    const routeResponse = await page.goto(options.fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    const routeStatus = routeResponse?.status() ?? null;
    if (routeStatus === null || routeStatus >= 400) {
      const actualOutcome = routeStatus === null ? 'Navigation produced no HTTP response.' : `Navigation returned HTTP ${routeStatus}.`;
      for (const category of ALL_WIDGET_CATEGORIES) {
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
      await page.goto(options.fullUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => {});
      await page.waitForTimeout(120);
    }

    // -----------------------------------------------------------------------
    // 5. Modal / Dialog Verification (open, focus trap, Esc close, focus return)
    // -----------------------------------------------------------------------
    const modalTriggerIdx = await page
      .evaluate(() => {
        const candidates = Array.from(
          document.querySelectorAll(
            'button[aria-haspopup="dialog"], button[data-modal-target], button[data-testid*="modal" i], button[id*="modal" i], button'
          )
        );
        const destructiveOrClose = /close|tutup|cancel|batal|delete|hapus|remove|destroy|logout/i;
        for (let i = 0; i < candidates.length; i++) {
          const el = candidates[i] as HTMLElement;
          if (el.closest('[role="dialog"], [role="alertdialog"], dialog')) continue;
          const rect = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          if (rect.width <= 0 || rect.height <= 0 || style.display === 'none' || style.visibility === 'hidden') continue;
          const isExplicitModal =
            el.getAttribute('aria-haspopup') === 'dialog' ||
            el.hasAttribute('data-modal-target') ||
            /modal/i.test(el.id || '') ||
            /modal/i.test(el.getAttribute('data-testid') || '') ||
            /\bmodal\b/i.test(el.textContent || '');
          if (!isExplicitModal) continue;
          const label = `${el.textContent || ''} ${el.getAttribute('aria-label') || ''}`.trim();
          if (destructiveOrClose.test(label)) continue;
          el.setAttribute('data-onespec-modal-trigger', '1');
          return i;
        }
        return -1;
      })
      .catch(() => -1);

    if (modalTriggerIdx >= 0) {
      const modalT0 = performance.now();
      const modalErrors: string[] = [];
      const onModalErr = (e: Error) => modalErrors.push(e.message);
      page.on('pageerror', onModalErr);

      const triggerLoc = page.locator('[data-onespec-modal-trigger="1"]').first();
      await triggerLoc.focus().catch(() => {});
      await triggerLoc.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(150);

      const dialogLoc = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible, dialog[open]:visible').first();
      const dialogOpened = await dialogLoc.isVisible().catch(() => false);

      let focusTrappedInside = false;
      if (dialogOpened) {
        const focusableCount = await dialogLoc
          .evaluate((dlg) => {
            return dlg.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])').length;
          })
          .catch(() => 0);

        let insideInitially = await dialogLoc
          .evaluate((dlg) => dlg.contains(document.activeElement))
          .catch(() => false);

        if (!insideInitially) {
          await page.keyboard.press('Tab').catch(() => {});
          await page.waitForTimeout(50);
          insideInitially = await dialogLoc
            .evaluate((dlg) => dlg.contains(document.activeElement))
            .catch(() => false);
        }

        if (insideInitially) {
          focusTrappedInside = true;
          const tabSteps = Math.max(1, Math.min(focusableCount + 1, 6));
          for (let t = 0; t < tabSteps; t++) {
            await page.keyboard.press('Tab').catch(() => {});
            await page.waitForTimeout(30);
            const stillInside = await dialogLoc
              .evaluate((dlg) => dlg.contains(document.activeElement))
              .catch(() => false);
            if (!stillInside) {
              focusTrappedInside = false;
              break;
            }
          }
        }
      }

      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(150);

      const dialogClosedOnEsc = !(await dialogLoc.isVisible().catch(() => false));
      const focusReturnedToTrigger = await page
        .evaluate(() => {
          const trig = document.querySelector('[data-onespec-modal-trigger="1"]');
          return Boolean(trig && document.activeElement === trig);
        })
        .catch(() => false);

      page.off('pageerror', onModalErr);
      const modalPassed =
        dialogOpened &&
        focusTrappedInside &&
        dialogClosedOnEsc &&
        focusReturnedToTrigger &&
        modalErrors.length === 0;

      const failedParts: string[] = [];
      if (!dialogOpened) failedParts.push('dialog did not open');
      if (dialogOpened && !focusTrappedInside) failedParts.push('focus escaped dialog');
      if (dialogOpened && !dialogClosedOnEsc) failedParts.push('Escape did not close dialog');
      if (dialogOpened && !focusReturnedToTrigger) failedParts.push('focus did not return to trigger');

      recordCheck({
        checkId: nextId('MODAL'),
        category: 'MODAL_DIALOG',
        title: `Modal/Dialog open, focus-trap, Escape & focus-return (${options.routePath})`,
        routePath: options.routePath,
        verdict: modalPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - modalT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Modal opens on trigger, traps Tab focus inside, closes on Escape, and returns focus to trigger.',
        actualOutcome:
          modalErrors.length > 0
            ? `Page error during modal interaction: ${modalErrors[0]}`
            : modalPassed
            ? 'Modal opened, trapped focus across Tab steps, closed on Escape, and returned focus to trigger.'
            : `Modal oracle failed: ${failedParts.join('; ')}.`,
        selector: '[role="dialog"], [role="alertdialog"], dialog[open]',
        errorReason: modalPassed ? undefined : modalErrors[0] || failedParts.join('; '),
      });
    }

    // -----------------------------------------------------------------------
    // 6. Tabs Verification (aria-selected switch & panel visibility)
    // -----------------------------------------------------------------------
    const tabsSetup = await page
      .evaluate(() => {
        const tablists = Array.from(document.querySelectorAll('[role="tablist"]'));
        for (const list of tablists) {
          const rect = list.getBoundingClientRect();
          const style = window.getComputedStyle(list);
          if (rect.width <= 0 || rect.height <= 0 || style.display === 'none' || style.visibility === 'hidden') continue;
          const tabs = Array.from(list.querySelectorAll('[role="tab"]')).filter((t) => {
            const r = t.getBoundingClientRect();
            const s = window.getComputedStyle(t);
            return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
          });
          if (tabs.length < 2) continue;
          const activeIdx = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
          const resolvedActiveIdx = activeIdx >= 0 ? activeIdx : 0;
          const targetIdx = resolvedActiveIdx === 0 ? 1 : 0;
          tabs[resolvedActiveIdx].setAttribute('data-onespec-tab-active', '1');
          tabs[targetIdx].setAttribute('data-onespec-tab-target', '1');
          return {
            found: true,
            activeControls: tabs[resolvedActiveIdx].getAttribute('aria-controls') || '',
            targetControls: tabs[targetIdx].getAttribute('aria-controls') || '',
          };
        }
        return { found: false, activeControls: '', targetControls: '' };
      })
      .catch(() => ({ found: false, activeControls: '', targetControls: '' }));

    if (tabsSetup.found) {
      const tabT0 = performance.now();
      const tabErrors: string[] = [];
      const onTabErr = (e: Error) => tabErrors.push(e.message);
      page.on('pageerror', onTabErr);

      await page.locator('[data-onespec-tab-target="1"]').first().click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(150);

      const tabEval = await page
        .evaluate(
          ({ activeControls, targetControls }) => {
            const prevTab = document.querySelector('[data-onespec-tab-active="1"]');
            const nextTab = document.querySelector('[data-onespec-tab-target="1"]');
            const selectionSwitched =
              nextTab?.getAttribute('aria-selected') === 'true' &&
              prevTab?.getAttribute('aria-selected') === 'false';

            let targetPanelVisible = true;
            let otherPanelsHidden = true;
            if (targetControls) {
              const targetEl = document.getElementById(targetControls) as HTMLElement | null;
              targetPanelVisible = Boolean(
                targetEl &&
                  !targetEl.hidden &&
                  window.getComputedStyle(targetEl).display !== 'none' &&
                  window.getComputedStyle(targetEl).visibility !== 'hidden' &&
                  targetEl.getBoundingClientRect().height > 0
              );
              if (activeControls && activeControls !== targetControls) {
                const activeEl = document.getElementById(activeControls) as HTMLElement | null;
                const activeVisible = Boolean(
                  activeEl &&
                    !activeEl.hidden &&
                    window.getComputedStyle(activeEl).display !== 'none' &&
                    window.getComputedStyle(activeEl).visibility !== 'hidden' &&
                    activeEl.getBoundingClientRect().height > 0
                );
                otherPanelsHidden = !activeVisible;
              }
            } else {
              const panels = Array.from(document.querySelectorAll('[role="tabpanel"]'));
              if (panels.length >= 2) {
                const visiblePanels = panels.filter((p) => {
                  const htmlP = p as HTMLElement;
                  const s = window.getComputedStyle(p);
                  return !htmlP.hidden && s.display !== 'none' && s.visibility !== 'hidden' && p.getBoundingClientRect().height > 0;
                });
                targetPanelVisible = visiblePanels.length === 1;
                otherPanelsHidden = visiblePanels.length <= 1;
              }
            }
            return { selectionSwitched, targetPanelVisible, otherPanelsHidden };
          },
          { activeControls: tabsSetup.activeControls, targetControls: tabsSetup.targetControls }
        )
        .catch(() => ({ selectionSwitched: false, targetPanelVisible: false, otherPanelsHidden: false }));

      page.off('pageerror', onTabErr);
      const tabPassed =
        tabEval.selectionSwitched &&
        tabEval.targetPanelVisible &&
        tabEval.otherPanelsHidden &&
        tabErrors.length === 0;

      const tabFailParts: string[] = [];
      if (!tabEval.selectionSwitched) tabFailParts.push('aria-selected did not switch');
      if (!tabEval.targetPanelVisible) tabFailParts.push('target tabpanel not visible');
      if (!tabEval.otherPanelsHidden) tabFailParts.push('inactive tabpanel remained visible');

      recordCheck({
        checkId: nextId('TABS'),
        category: 'TABS',
        title: `Tabs aria-selected & panel visibility switch (${options.routePath})`,
        routePath: options.routePath,
        verdict: tabPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - tabT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Clicking a tab updates aria-selected, shows target panel, and hides other panels.',
        actualOutcome:
          tabErrors.length > 0
            ? `Page error during tab switch: ${tabErrors[0]}`
            : tabPassed
            ? 'Tab aria-selected switched and matching tabpanel visibility updated cleanly.'
            : `Tab oracle failed: ${tabFailParts.join('; ')}.`,
        selector: '[role="tablist"] [role="tab"]',
        errorReason: tabPassed ? undefined : tabErrors[0] || tabFailParts.join('; '),
      });
    }

    // -----------------------------------------------------------------------
    // 7. Dropdown / Combobox Verification
    // -----------------------------------------------------------------------
    const dropdownInfo = await page
      .evaluate(() => {
        const selects = Array.from(document.querySelectorAll('select'));
        for (const sel of selects) {
          if (sel.disabled) continue;
          const r = sel.getBoundingClientRect();
          const s = window.getComputedStyle(sel);
          if (r.width <= 0 || r.height <= 0 || s.display === 'none' || s.visibility === 'hidden') continue;
          const opts = Array.from(sel.options).map((o) => ({ value: o.value, label: (o.textContent || '').trim() }));
          if (opts.length < 2) continue;
          sel.setAttribute('data-onespec-dropdown', 'native');
          return { kind: 'native' as const, currentValue: sel.value, options: opts };
        }
        const combos = Array.from(document.querySelectorAll('[role="combobox"]'));
        for (const cb of combos) {
          if (cb.getAttribute('aria-disabled') === 'true') continue;
          const r = cb.getBoundingClientRect();
          const s = window.getComputedStyle(cb);
          if (r.width <= 0 || r.height <= 0 || s.display === 'none' || s.visibility === 'hidden') continue;
          cb.setAttribute('data-onespec-dropdown', 'aria');
          return { kind: 'aria' as const, currentValue: (cb as HTMLInputElement).value || cb.textContent || '', options: [] };
        }
        return null;
      })
      .catch(() => null);

    if (dropdownInfo) {
      const ddT0 = performance.now();
      const ddErrors: string[] = [];
      const onDdErr = (e: Error) => ddErrors.push(e.message);
      page.on('pageerror', onDdErr);

      let optionsOpened = false;
      let valueChanged = false;
      let emptyStateHandled = true;
      let ddReason = '';

      if (dropdownInfo.kind === 'native') {
        const ddLoc = page.locator('[data-onespec-dropdown="native"]').first();
        optionsOpened = dropdownInfo.options.length >= 2;
        const targetOpt = dropdownInfo.options.find((o) => o.value !== '' && o.value !== dropdownInfo.currentValue)
          || dropdownInfo.options.find((o) => o.value !== dropdownInfo.currentValue);

        if (targetOpt) {
          await ddLoc.selectOption(targetOpt.value).catch(() => {});
          await page.waitForTimeout(120);
          const actualVal = await ddLoc.evaluate((el) => (el as HTMLSelectElement).value).catch(() => '');
          valueChanged = actualVal === targetOpt.value;
          if (!valueChanged) ddReason = `selecting "${targetOpt.value}" did not update value`;
        } else {
          ddReason = 'no selectable non-current option found';
        }

        const emptyOpt = dropdownInfo.options.find((o) => o.value === '');
        if (emptyOpt) {
          await ddLoc.selectOption('').catch(() => {});
          await page.waitForTimeout(120);
          const emptyCheck = await ddLoc
            .evaluate((el) => {
              const sel = el as HTMLSelectElement;
              const describedId = sel.getAttribute('aria-describedby') || '';
              const describedEl = describedId ? document.getElementById(describedId) : null;
              const siblingMsg = sel.parentElement?.querySelector('[data-dropdown-message], [role="status"], [role="alert"]');
              const msgEl = describedEl || siblingMsg;
              const msgText = (msgEl?.textContent || '').trim();
              const expectsMsg = Boolean(msgEl) || sel.required || sel.getAttribute('aria-required') === 'true';
              const hasValidation =
                sel.getAttribute('aria-invalid') === 'true' || !sel.validity.valid || msgText.length > 0;
              return {
                cleared: sel.value === '',
                ok: !expectsMsg || hasValidation,
              };
            })
            .catch(() => ({ cleared: false, ok: false }));
          emptyStateHandled = emptyCheck.cleared && emptyCheck.ok;
          if (!emptyStateHandled) {
            ddReason = ddReason || 'empty selection did not produce required validation or empty-state message';
          }
        }
      } else {
        const cbLoc = page.locator('[data-onespec-dropdown="aria"]').first();
        await cbLoc.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(150);
        const optLoc = page.locator('[role="option"]:visible').first();
        optionsOpened = await optLoc.isVisible().catch(() => false);
        if (optionsOpened) {
          const optText = ((await optLoc.textContent().catch(() => '')) || '').trim();
          await optLoc.click({ timeout: 2500 }).catch(() => {});
          await page.waitForTimeout(120);
          const afterVal = await cbLoc
            .evaluate((el) => ((el as HTMLInputElement).value ?? el.textContent ?? '').trim())
            .catch(() => '');
          valueChanged = afterVal !== dropdownInfo.currentValue || (optText.length > 0 && afterVal.includes(optText));
          if (!valueChanged) ddReason = 'selecting combobox option did not update value';
        } else {
          ddReason = 'combobox options did not open';
        }
      }

      page.off('pageerror', onDdErr);
      const ddPassed = optionsOpened && valueChanged && emptyStateHandled && ddErrors.length === 0;

      recordCheck({
        checkId: nextId('DROPDOWN'),
        category: 'DROPDOWN_COMBOBOX',
        title: `Dropdown/Combobox option selection & empty feedback (${options.routePath})`,
        routePath: options.routePath,
        verdict: ddPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - ddT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Dropdown/combobox opens options, updates value on select, and handles empty selection feedback.',
        actualOutcome:
          ddErrors.length > 0
            ? `Page error during dropdown check: ${ddErrors[0]}`
            : ddPassed
            ? 'Dropdown options opened, selection updated value, and empty state feedback verified.'
            : `Dropdown oracle failed: ${ddReason || 'state check failed'}.`,
        selector: 'select, [role="combobox"]',
        errorReason: ddPassed ? undefined : ddErrors[0] || ddReason || 'Dropdown oracle failed.',
      });
    }

    // -----------------------------------------------------------------------
    // 8. Checkbox / Radio / Toggle Verification
    // -----------------------------------------------------------------------
    const toggleSetup = await page
      .evaluate(() => {
        const candidates = Array.from(
          document.querySelectorAll(
            'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]'
          )
        );
        // Prefer unchecked radio if choosing a radio, or any visible enabled checkbox/switch
        for (const el of candidates) {
          const htmlEl = el as HTMLInputElement;
          if (htmlEl.disabled || el.getAttribute('aria-disabled') === 'true') continue;
          const r = el.getBoundingClientRect();
          const s = window.getComputedStyle(el);
          if (r.width <= 0 || r.height <= 0 || s.display === 'none' || s.visibility === 'hidden') continue;
          const isRadio = htmlEl.type === 'radio' || el.getAttribute('role') === 'radio';
          const isChecked = typeof htmlEl.checked === 'boolean' && htmlEl.tagName === 'INPUT'
            ? htmlEl.checked
            : el.getAttribute('aria-checked') === 'true';
          if (isRadio && isChecked) continue;
          el.setAttribute('data-onespec-toggle', '1');
          return {
            found: true,
            isNative: el.tagName === 'INPUT',
            initialChecked: isChecked,
            initialAriaChecked: el.getAttribute('aria-checked'),
          };
        }
        return { found: false, isNative: false, initialChecked: false, initialAriaChecked: null as string | null };
      })
      .catch(() => ({ found: false, isNative: false, initialChecked: false, initialAriaChecked: null as string | null }));

    if (toggleSetup.found) {
      const togT0 = performance.now();
      const togErrors: string[] = [];
      const onTogErr = (e: Error) => togErrors.push(e.message);
      page.on('pageerror', onTogErr);

      const togLoc = page.locator('[data-onespec-toggle="1"]').first();
      await togLoc.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(120);

      const togAfter = await togLoc
        .evaluate((el) => {
          const inp = el as HTMLInputElement;
          const isNative = el.tagName === 'INPUT';
          return {
            checked: isNative ? inp.checked : el.getAttribute('aria-checked') === 'true',
            ariaChecked: el.getAttribute('aria-checked'),
          };
        })
        .catch(() => ({ checked: toggleSetup.initialChecked, ariaChecked: toggleSetup.initialAriaChecked }));

      page.off('pageerror', onTogErr);
      const stateChanged = togAfter.checked !== toggleSetup.initialChecked;
      const ariaConsistent = toggleSetup.isNative
        ? togAfter.ariaChecked === null || togAfter.ariaChecked === String(togAfter.checked)
        : togAfter.ariaChecked === String(!toggleSetup.initialChecked);
      const togPassed = stateChanged && ariaConsistent && togErrors.length === 0;

      recordCheck({
        checkId: nextId('TOGGLE'),
        category: 'CHECKBOX_RADIO_TOGGLE',
        title: `Checkbox/Radio/Toggle checked & aria-checked sync (${options.routePath})`,
        routePath: options.routePath,
        verdict: togPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - togT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Clicking checkbox/radio/switch toggles state and reflects it in checked/aria-checked.',
        actualOutcome:
          togErrors.length > 0
            ? `Page error during toggle check: ${togErrors[0]}`
            : togPassed
            ? `State toggled (${toggleSetup.initialChecked} -> ${togAfter.checked}, aria-checked=${togAfter.ariaChecked ?? 'n/a'}).`
            : `Toggle state did not update cleanly (checked=${togAfter.checked}, aria-checked=${togAfter.ariaChecked ?? 'n/a'}).`,
        selector: 'input[type="checkbox"], input[type="radio"], [role="switch"], [role="checkbox"]',
        errorReason: togPassed
          ? undefined
          : togErrors[0] || 'Checkbox/radio/toggle did not reflect toggled checked/aria-checked state.',
      });
    }

    // -----------------------------------------------------------------------
    // 9. Date Picker Verification (valid accepted, invalid rejected)
    // -----------------------------------------------------------------------
    const dateSetup = await page
      .evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('input[type="date"], input[data-widget="date-picker"]'));
        for (const el of inputs) {
          const inp = el as HTMLInputElement;
          if (inp.disabled || inp.readOnly) continue;
          const r = inp.getBoundingClientRect();
          const s = window.getComputedStyle(inp);
          if (r.width <= 0 || r.height <= 0 || s.display === 'none' || s.visibility === 'hidden') continue;
          inp.setAttribute('data-onespec-datepicker', '1');
          return {
            found: true,
            min: inp.min || '',
            max: inp.max || '',
            type: inp.type || 'text',
          };
        }
        return { found: false, min: '', max: '', type: 'text' };
      })
      .catch(() => ({ found: false, min: '', max: '', type: 'text' }));

    if (dateSetup.found) {
      const dateT0 = performance.now();
      const dateErrors: string[] = [];
      const onDateErr = (e: Error) => dateErrors.push(e.message);
      page.on('pageerror', onDateErr);

      const dateLoc = page.locator('[data-onespec-datepicker="1"]').first();
      const validDate = '2026-06-15';
      await dateLoc.fill(validDate).catch(() => {});
      await dateLoc.dispatchEvent('change').catch(() => {});
      await page.waitForTimeout(120);

      const validCheck = await dateLoc
        .evaluate((el, expected) => {
          const inp = el as HTMLInputElement;
          return (
            inp.value === expected &&
            inp.validity.valid &&
            inp.getAttribute('aria-invalid') !== 'true'
          );
        }, validDate)
        .catch(() => false);

      const invalidDate = dateSetup.min ? '1900-01-01' : dateSetup.max ? '2099-12-31' : 'invalid-date';
      await dateLoc
        .evaluate((el, badVal) => {
          const inp = el as HTMLInputElement;
          inp.value = badVal;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          inp.dispatchEvent(new Event('blur', { bubbles: true }));
        }, invalidDate)
        .catch(() => {});
      await page.waitForTimeout(120);

      const invalidRejected = await dateLoc
        .evaluate((el) => {
          const inp = el as HTMLInputElement;
          const errId = inp.getAttribute('aria-describedby') || '';
          const describedText = errId ? (document.getElementById(errId)?.textContent || '').trim() : '';
          const siblingAlert = (
            inp.parentElement?.querySelector('[role="alert"], .error, .invalid-feedback')?.textContent || ''
          ).trim();
          return (
            !inp.validity.valid ||
            inp.getAttribute('aria-invalid') === 'true' ||
            describedText.length > 0 ||
            siblingAlert.length > 0 ||
            (inp.type === 'date' && inp.value === '')
          );
        })
        .catch(() => false);

      page.off('pageerror', onDateErr);
      const datePassed = validCheck && invalidRejected && dateErrors.length === 0;

      recordCheck({
        checkId: nextId('DATE'),
        category: 'DATE_PICKER',
        title: `Date Picker valid acceptance & invalid rejection (${options.routePath})`,
        routePath: options.routePath,
        verdict: datePassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - dateT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Date picker accepts valid ISO date and rejects out-of-range or malformed date.',
        actualOutcome:
          dateErrors.length > 0
            ? `Page error during date picker check: ${dateErrors[0]}`
            : datePassed
            ? `Valid date (${validDate}) accepted; invalid date (${invalidDate}) rejected.`
            : `Date picker oracle failed (validAccepted=${validCheck}, invalidRejected=${invalidRejected}).`,
        selector: 'input[type="date"], input[data-widget="date-picker"]',
        errorReason: datePassed
          ? undefined
          : dateErrors[0] || `Date picker failed (validAccepted=${validCheck}, invalidRejected=${invalidRejected}).`,
      });
    }

    // -----------------------------------------------------------------------
    // 10. File Upload Verification (invalid type/size rejected)
    // -----------------------------------------------------------------------
    const fileInputCount = await page.locator('input[type="file"]:not([disabled])').count().catch(() => 0);
    if (fileInputCount > 0) {
      const uploadT0 = performance.now();
      const uploadErrors: string[] = [];
      const onUploadErr = (e: Error) => uploadErrors.push(e.message);
      page.on('pageerror', onUploadErr);

      const fileLoc = page.locator('input[type="file"]:not([disabled])').first();
      await fileLoc
        .setInputFiles({
          name: 'ONESPEC_TEST_invalid.exe',
          mimeType: 'application/x-msdownload',
          buffer: Buffer.from('ONESPEC_TEST_INVALID_UPLOAD_PAYLOAD'),
        })
        .catch(() => {});
      await page.waitForTimeout(150);

      const uploadRejected = await fileLoc
        .evaluate((el) => {
          const inp = el as HTMLInputElement;
          const filesCleared = !inp.files || inp.files.length === 0;
          const ariaInvalid = inp.getAttribute('aria-invalid') === 'true';
          const errEl = inp.parentElement?.querySelector(
            '[role="alert"], [data-upload-error], [data-testid*="upload-error" i], .error, .invalid-feedback'
          );
          const errText = (errEl?.textContent || '').trim();
          return filesCleared || ariaInvalid || errText.length > 0;
        })
        .catch(() => false);

      await fileLoc.setInputFiles([]).catch(() => {});
      page.off('pageerror', onUploadErr);

      const uploadPassed = uploadRejected && uploadErrors.length === 0;
      recordCheck({
        checkId: nextId('UPLOAD'),
        category: 'FILE_UPLOAD',
        title: `File Upload invalid type/size rejection (${options.routePath})`,
        routePath: options.routePath,
        verdict: uploadPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - uploadT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Disallowed file upload (.exe) is rejected with cleared files, aria-invalid, or error alert.',
        actualOutcome:
          uploadErrors.length > 0
            ? `Page error during file upload check: ${uploadErrors[0]}`
            : uploadPassed
            ? 'Invalid test file ONESPEC_TEST_invalid.exe was rejected cleanly.'
            : 'File input accepted invalid .exe payload without rejection or error feedback.',
        selector: 'input[type="file"]',
        errorReason: uploadPassed
          ? undefined
          : uploadErrors[0] || 'File input accepted disallowed file without aria-invalid or error alert.',
      });
    }

    // -----------------------------------------------------------------------
    // 11. Accordion Verification (aria-expanded & panel visibility)
    // -----------------------------------------------------------------------
    const accordionControls = await page
      .evaluate(() => {
        const candidates = Array.from(
          document.querySelectorAll('button[aria-expanded], [role="button"][aria-expanded]')
        );
        for (const el of candidates) {
          if ((el as HTMLButtonElement).disabled) continue;
          if (el.closest('nav, [role="tablist"]')) continue;
          const r = el.getBoundingClientRect();
          const s = window.getComputedStyle(el);
          if (r.width <= 0 || r.height <= 0 || s.display === 'none' || s.visibility === 'hidden') continue;
          const controlsId = el.getAttribute('aria-controls') || '';
          const controlledEl = controlsId ? document.getElementById(controlsId) : null;
          if (controlledEl && controlledEl.getAttribute('role') === 'listbox') continue;
          el.setAttribute('data-onespec-accordion', '1');
          return {
            found: true,
            initialExpanded: el.getAttribute('aria-expanded') || '',
            controlsId,
          };
        }
        return { found: false, initialExpanded: '', controlsId: '' };
      })
      .catch(() => ({ found: false, initialExpanded: '', controlsId: '' }));

    if (accordionControls.found) {
      const accT0 = performance.now();
      const accErrors: string[] = [];
      const onAccErr = (e: Error) => accErrors.push(e.message);
      page.on('pageerror', onAccErr);

      const accLoc = page.locator('[data-onespec-accordion="1"]').first();
      await accLoc.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(120);

      const accEval = await accLoc
        .evaluate((el, info) => {
          const afterExpanded = el.getAttribute('aria-expanded') || '';
          const toggled =
            (afterExpanded === 'true' || afterExpanded === 'false') &&
            afterExpanded !== info.initialExpanded;
          let panelMatches = true;
          if (info.controlsId) {
            const panel = document.getElementById(info.controlsId) as HTMLElement | null;
            if (panel) {
              const s = window.getComputedStyle(panel);
              const visible = !panel.hidden && s.display !== 'none' && s.visibility !== 'hidden';
              panelMatches = visible === (afterExpanded === 'true');
            }
          }
          return { afterExpanded, toggled, panelMatches };
        }, accordionControls)
        .catch(() => ({ afterExpanded: accordionControls.initialExpanded, toggled: false, panelMatches: false }));

      page.off('pageerror', onAccErr);
      const accPassed = accEval.toggled && accEval.panelMatches && accErrors.length === 0;

      recordCheck({
        checkId: nextId('ACCORDION'),
        category: 'ACCORDION',
        title: `Accordion aria-expanded & panel toggle (${options.routePath})`,
        routePath: options.routePath,
        verdict: accPassed ? 'PASSED' : 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        durationMs: Math.max(1, Math.round(performance.now() - accT0)),
        httpStatus: routeStatus,
        expectedOutcome: 'Clicking accordion trigger toggles aria-expanded and matching panel visibility.',
        actualOutcome:
          accErrors.length > 0
            ? `Page error during accordion check: ${accErrors[0]}`
            : accPassed
            ? `Accordion toggled aria-expanded (${accordionControls.initialExpanded} -> ${accEval.afterExpanded}).`
            : `Accordion oracle failed (initial=${accordionControls.initialExpanded}, after=${accEval.afterExpanded}, panelMatches=${accEval.panelMatches}).`,
        selector: 'button[aria-expanded]',
        errorReason: accPassed
          ? undefined
          : accErrors[0] || `Accordion aria-expanded/panel state did not toggle cleanly.`,
      });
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

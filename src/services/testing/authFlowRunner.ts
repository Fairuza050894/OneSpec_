/**
 * ONESPEC SDLC STUDIO — FUNCTIONAL AUTHENTICATION FLOW RUNNER (V3-03)
 *
 * Executes real functional Playwright assertions against detected login surfaces:
 * - AUTH-01: Valid login (form fill, submit, URL leaves /login, zero error alert, post-login UI visible)
 * - AUTH-02: Wrong password vs unknown username (stays on /login, error visible, identical copy / anti-enumeration)
 * - AUTH-03: Empty fields (no network request to auth/token endpoint via page.on('request'), validation copy visible)
 * - AUTH-04: Rate limit probe (max 6 failed attempts; requires allowLockoutTests=true & dedicated test account;
 *            defaults to NOT_RUN; returns OBSERVED_NO_LIMIT medium finding if unthrottled)
 *
 * Security Invariants:
 * - Uses fresh incognito contexts (never loads .onespec-auth-state.json).
 * - Reads credentials solely from config profile or environment variables.
 * - Never writes or echoes raw passwords in logs, evidence, or compiled state.
 */

import type { Browser, Locator, Page } from 'playwright';
import { launchResilientChromium } from '../crawler/browserLauncher';
import type { BugReportTicket, FunctionalTestCaseResult } from '@/types/sdlc';

export interface AuthFlowCredentials {
  username?: string;
  password?: string;
  rateLimitUsername?: string;
  rateLimitPassword?: string;
}

export interface AuthFlowSelectors {
  usernameSelector?: string;
  passwordSelector?: string;
  submitSelector?: string;
  postLoginSelector?: string;
  errorMessageSelector?: string;
}

export interface AuthFlowRunnerConfig {
  targetUrl: string;
  loginPath?: string;
  credentials?: AuthFlowCredentials;
  selectors?: AuthFlowSelectors;
  allowLockoutTests?: boolean;
  timeoutMs?: number;
  maxRateLimitAttempts?: number;
  browser?: Browser;
}

export interface AuthFlowSuiteResult {
  loginDetected: boolean;
  loginUrl: string | null;
  functionalResults: FunctionalTestCaseResult[];
  newlyDiscoveredBugs: BugReportTicket[];
}

const DEFAULT_USERNAME_SELECTOR =
  'input[type="email"], input[name*="user" i], input[name*="email" i], input[name*="login" i], input[id*="user" i], input[id*="email" i], input[type="text"]:not([type="search"])';
const DEFAULT_PASSWORD_SELECTOR = 'input[type="password"]';
const DEFAULT_SUBMIT_SELECTOR =
  'button[type="submit"], input[type="submit"], form button:not([type="button"]), button:has-text("Login"), button:has-text("Sign in"), button:has-text("Masuk")';
const DEFAULT_ERROR_SELECTOR =
  '[role="alert"], [aria-live="assertive"], [aria-live="polite"], [data-testid*="error" i], .error, .error-message, .alert-error, .alert-danger, .invalid-feedback, .text-red-500, .text-rose-500';
const DEFAULT_POST_LOGIN_SELECTOR =
  '[data-testid*="dashboard" i], main, nav, [role="main"], button:has-text("Logout"), button:has-text("Sign out"), button:has-text("Keluar"), h1, h2';

const RATE_LIMIT_MESSAGE_RE =
  /429|too\s*many|rate\s*limit|terlalu\s*banyak|locked|terkunci|blocked|diblokir|retry.?after/i;

function normalizePath(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    return u.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return urlStr;
  }
}

function resolveCandidateLoginUrls(targetUrl: string, loginPath?: string): string[] {
  const candidates: string[] = [];
  const base = targetUrl.trim();
  try {
    const parsed = new URL(base);
    if (loginPath) {
      const explicit = new URL(loginPath.startsWith('/') ? loginPath : `/${loginPath}`, parsed.origin).toString();
      candidates.push(explicit);
    }
    if (!candidates.includes(parsed.toString())) {
      candidates.push(parsed.toString());
    }
    if (normalizePath(parsed.toString()) === '/') {
      const fallbackLogin = new URL('/login', parsed.origin).toString();
      if (!candidates.includes(fallbackLogin)) {
        candidates.push(fallbackLogin);
      }
    }
  } catch {
    candidates.push(base);
  }
  return candidates;
}

async function findFirstVisibleLocator(page: Page, selector: string): Promise<Locator | null> {
  const loc = page.locator(selector);
  const count = await loc.count().catch(() => 0);
  for (let i = 0; i < count; i++) {
    const item = loc.nth(i);
    if (await item.isVisible().catch(() => false)) {
      return item;
    }
  }
  return null;
}

async function hasVisibleLocator(page: Page, selector: string): Promise<boolean> {
  return (await findFirstVisibleLocator(page, selector)) !== null;
}

async function captureJpegScreenshot(page: Page): Promise<string | undefined> {
  const buf = await page.screenshot({ type: 'jpeg', quality: 55, animations: 'disabled' }).catch(() => null);
  return buf ? `data:image/jpeg;base64,${buf.toString('base64')}` : undefined;
}

async function extractVisibleErrorText(page: Page, customSelector?: string): Promise<string> {
  const sel = customSelector ? `${customSelector}, ${DEFAULT_ERROR_SELECTOR}` : DEFAULT_ERROR_SELECTOR;
  return page
    .evaluate((selectorStr) => {
      const els = Array.from(document.querySelectorAll(selectorStr));
      for (const el of els) {
        const htmlEl = el as HTMLElement;
        const style = window.getComputedStyle(htmlEl);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const rect = htmlEl.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const txt = (htmlEl.innerText || htmlEl.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt.length > 0) return txt.slice(0, 300);
      }
      return '';
    }, sel)
    .catch(() => '');
}

async function extractNativeValidationMessage(page: Page, selectors: string[]): Promise<string> {
  return page
    .evaluate((sels) => {
      for (const s of sels) {
        const el = document.querySelector(s) as HTMLInputElement | null;
        if (el && typeof el.validationMessage === 'string' && el.validationMessage.trim().length > 0) {
          return el.validationMessage.trim().slice(0, 300);
        }
      }
      return '';
    }, selectors)
    .catch(() => '');
}

async function resolveVisibleLoginLocators(
  page: Page,
  selectors?: AuthFlowSelectors
): Promise<{ usernameSel: string; passwordSel: string; submitSel: string } | null> {
  const passSel = selectors?.passwordSelector || DEFAULT_PASSWORD_SELECTOR;
  const userSel = selectors?.usernameSelector || DEFAULT_USERNAME_SELECTOR;
  const subSel = selectors?.submitSelector || DEFAULT_SUBMIT_SELECTOR;

  const hasPass = await hasVisibleLocator(page, passSel);
  const hasUser = await hasVisibleLocator(page, userSel);
  const hasSub = await hasVisibleLocator(page, subSel);

  if (!hasPass || !hasUser || !hasSub) {
    return null;
  }

  return { usernameSel: userSel, passwordSel: passSel, submitSel: subSel };
}

function makeNotRunAuthResult(params: {
  testId: string;
  title: string;
  ruleRef: string;
  pagePath: string;
  scenarioType: 'POSITIVE' | 'NEGATIVE';
  expectedHttpStatus: number;
  action: string;
  expected: string;
  reason: string;
}): FunctionalTestCaseResult {
  return {
    testId: params.testId,
    title: params.title,
    ruleRef: params.ruleRef,
    userStoryRef: 'REQ-AUTH-01',
    moduleName: 'Authentication & Access Control',
    pagePath: params.pagePath,
    scenarioType: params.scenarioType,
    executionPriorityTier: 'P0_CRITICAL_SMOKE',
    verdict: 'NOT_RUN',
    assertionLevel: 'NONE',
    durationMs: null,
    httpStatus: null,
    expectedHttpStatus: params.expectedHttpStatus,
    steps: [
      {
        stepNumber: 1,
        action: params.action,
        expected: params.expected,
        actual: params.reason,
        status: 'NOT_RUN',
      },
    ],
    diagnostics: params.reason,
  };
}

function resolveCredentials(credentials?: AuthFlowCredentials): {
  validUsername: string;
  validPassword: string;
  rateLimitUsername: string;
  rateLimitPassword: string;
} {
  return {
    validUsername: (credentials?.username || process.env.ONESPEC_TEST_USERNAME || process.env.ONESPEC_USER || '').trim(),
    validPassword: credentials?.password || process.env.ONESPEC_TEST_PASSWORD || process.env.ONESPEC_PASS || '',
    rateLimitUsername: (
      credentials?.rateLimitUsername ||
      process.env.ONESPEC_RATE_LIMIT_TEST_USERNAME ||
      ''
    ).trim(),
    rateLimitPassword:
      credentials?.rateLimitPassword ||
      process.env.ONESPEC_RATE_LIMIT_TEST_PASSWORD ||
      '__OneSpec_RateLimit_Probe_999!__',
  };
}

export class AuthFlowRunner {
  private static instance: AuthFlowRunner;

  private constructor() {}

  public static getInstance(): AuthFlowRunner {
    if (!AuthFlowRunner.instance) {
      AuthFlowRunner.instance = new AuthFlowRunner();
    }
    return AuthFlowRunner.instance;
  }

  /**
   * Detects login surface and runs functional AUTH-01..AUTH-04 tests in fresh
   * unauthenticated browser contexts without touching .onespec-auth-state.json.
   */
  public async runAuthFlowSuite(config: AuthFlowRunnerConfig): Promise<AuthFlowSuiteResult> {
    const timeoutMs = config.timeoutMs ?? 5000;
    const creds = resolveCredentials(config.credentials);
    const ownsBrowser = !config.browser;
    let browser = config.browser ?? null;

    try {
      if (!browser) {
        browser = await launchResilientChromium({ headless: true });
      }

      // 1. Probe candidate login URLs in an isolated incognito context
      let detectedLoginUrl: string | null = null;
      let detectedLocators: { usernameSel: string; passwordSel: string; submitSel: string } | null = null;

      const probeContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const probePage = await probeContext.newPage();
        probePage.setDefaultTimeout(timeoutMs);

        for (const candidateUrl of resolveCandidateLoginUrls(config.targetUrl, config.loginPath)) {
          try {
            const resp = await probePage.goto(candidateUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
            if (!resp || resp.status() >= 500) continue;
            await probePage.waitForTimeout(150);
            const locs = await resolveVisibleLoginLocators(probePage, config.selectors);
            if (locs) {
              detectedLoginUrl = probePage.url() || candidateUrl;
              detectedLocators = locs;
              break;
            }
          } catch {
            // Try next candidate URL
          }
        }
      } finally {
        await probeContext.close().catch(() => {});
      }

      if (!detectedLoginUrl || !detectedLocators) {
        return {
          loginDetected: false,
          loginUrl: null,
          functionalResults: [],
          newlyDiscoveredBugs: [],
        };
      }

      const loginPathOnly = normalizePath(detectedLoginUrl);
      const functionalResults: FunctionalTestCaseResult[] = [];
      const newlyDiscoveredBugs: BugReportTicket[] = [];

      // -----------------------------------------------------------------------
      // AUTH-01: Valid Credentials Login
      // -----------------------------------------------------------------------
      if (!creds.validUsername || !creds.validPassword) {
        functionalResults.push(
          makeNotRunAuthResult({
            testId: 'AUTH-01',
            title: 'Autentikasi Kredensial Valid (AUTH-01)',
            ruleRef: 'VR-AUTH-01 / BR-AUTH-01',
            pagePath: loginPathOnly,
            scenarioType: 'POSITIVE',
            expectedHttpStatus: 200,
            action: 'Isi form login dengan kredensial valid lalu submit',
            expected: 'URL meninggalkan /login, tanpa pesan galat, elemen pasca-login terlihat',
            reason: 'Kredensial uji valid (profil/ENV) tidak tersedia; AUTH-01 tidak dijalankan.',
          })
        );
      } else {
        const t0 = performance.now();
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        try {
          const page = await ctx.newPage();
          page.setDefaultTimeout(timeoutMs);
          let lastAuthStatus: number | null = null;
          page.on('response', (res) => {
            const req = res.request();
            if (
              req.method() !== 'GET' ||
              /login|signin|auth|token|session/i.test(res.url()) ||
              res.request().isNavigationRequest()
            ) {
              lastAuthStatus = res.status();
            }
          });

          await page.goto(detectedLoginUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
          const userLoc = await findFirstVisibleLocator(page, detectedLocators.usernameSel);
          const passLoc = await findFirstVisibleLocator(page, detectedLocators.passwordSel);
          const subLoc = await findFirstVisibleLocator(page, detectedLocators.submitSel);
          if (!userLoc || !passLoc || !subLoc) {
            throw new Error('Login form controls became unavailable during AUTH-01');
          }
          await userLoc.fill(creds.validUsername);
          await passLoc.fill(creds.validPassword);
          await subLoc.click();

          const deadline = Date.now() + Math.min(timeoutMs, 3500);
          while (Date.now() < deadline) {
            const curPath = normalizePath(page.url());
            const passStillVisible = await hasVisibleLocator(page, detectedLocators.passwordSel);
            if (curPath !== loginPathOnly && !passStillVisible) break;
            await page.waitForTimeout(100);
          }
          await page.waitForTimeout(100);

          const finalUrl = page.url();
          const urlChanged = normalizePath(finalUrl) !== loginPathOnly;
          const errorExcerpt = await extractVisibleErrorText(page, config.selectors?.errorMessageSelector);
          const noErrorMessage = errorExcerpt.length === 0;
          const postLoginSel = config.selectors?.postLoginSelector || DEFAULT_POST_LOGIN_SELECTOR;
          const postLoginVisible =
            (await hasVisibleLocator(page, postLoginSel)) &&
            !(await hasVisibleLocator(page, detectedLocators.passwordSel));
          const screenshotDataUrl = await captureJpegScreenshot(page);
          const durationMs = Math.max(1, Math.round(performance.now() - t0));
          const passed = urlChanged && noErrorMessage && postLoginVisible;

          const actualSummary = passed
            ? `Login berhasil ke ${normalizePath(finalUrl)} (HTTP ${lastAuthStatus ?? '—'}, tanpa galat, elemen pasca-login terlihat).`
            : `Login gagal: urlChanged=${urlChanged} (${normalizePath(finalUrl)}), noError=${noErrorMessage}${errorExcerpt ? ` ["${errorExcerpt}"]` : ''}, postLoginVisible=${postLoginVisible}.`;

          functionalResults.push({
            testId: 'AUTH-01',
            title: 'Autentikasi Kredensial Valid (AUTH-01)',
            ruleRef: 'VR-AUTH-01 / BR-AUTH-01',
            userStoryRef: 'REQ-AUTH-01',
            moduleName: 'Authentication & Access Control',
            pagePath: loginPathOnly,
            scenarioType: 'POSITIVE',
            executionPriorityTier: 'P0_CRITICAL_SMOKE',
            verdict: passed ? 'PASSED' : 'FAILED',
            assertionLevel: 'FUNCTIONAL',
            durationMs,
            httpStatus: lastAuthStatus,
            expectedHttpStatus: 200,
            steps: [
              {
                stepNumber: 1,
                action: 'Isi username & password dari profil/ENV lalu submit form login',
                expected: 'URL berubah dari /login, tanpa pesan galat, elemen pasca-login terlihat',
                actual: actualSummary,
                status: passed ? 'PASSED' : 'FAILED',
              },
            ],
            evidence: {
              screenshotDataUrl,
              httpStatus: lastAuthStatus,
              messageExcerpt: errorExcerpt || `Navigated to ${normalizePath(finalUrl)}`,
              finalUrl,
            },
            diagnostics: passed ? undefined : actualSummary,
          });

          if (!passed) {
            newlyDiscoveredBugs.push({
              bugId: `BUG-AUTH-01`,
              moduleId: 'MOD-AUTH',
              moduleName: 'Authentication & Access Control',
              featureUrl: loginPathOnly,
              title: '[AUTH-01] Valid login failed functional post-login verification',
              severity: 'CRITICAL',
              priority: 'P1',
              status: 'OPEN',
              stepsToReproduce: ['Buka halaman login', 'Masukkan kredensial uji valid', 'Klik tombol submit'],
              expectedResult: 'URL meninggalkan halaman login, tanpa pesan galat, elemen pasca-login tampil',
              actualResult: actualSummary,
              technicalEvidence: `HTTP ${lastAuthStatus ?? 'N/A'} · Final URL: ${finalUrl}`,
              recommendedFix: 'Periksa handler autentikasi dan alur redirect pasca-login.',
            });
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      }

      // -----------------------------------------------------------------------
      // AUTH-02: Wrong Password vs Unknown Username (User Enumeration Check)
      // -----------------------------------------------------------------------
      const enumerationProbeUser = creds.validUsername || creds.rateLimitUsername;
      if (!enumerationProbeUser) {
        functionalResults.push(
          makeNotRunAuthResult({
            testId: 'AUTH-02',
            title: 'Penolakan Password Salah & Uji Enumerasi Akun (AUTH-02)',
            ruleRef: 'VR-AUTH-02 / BR-AUTH-02',
            pagePath: loginPathOnly,
            scenarioType: 'NEGATIVE',
            expectedHttpStatus: 401,
            action: 'Bandingkan pesan galat password salah vs username tidak dikenal',
            expected: 'Tetap di /login dengan pesan galat identik',
            reason: 'Username uji (profil/ENV) tidak tersedia untuk membandingkan password salah vs username tidak dikenal.',
          })
        );
      } else {
        const t0 = performance.now();
        const runNegativeAttempt = async (usernameVal: string) => {
          const ctx = await browser!.newContext({ viewport: { width: 1280, height: 800 } });
          try {
            const page = await ctx.newPage();
            page.setDefaultTimeout(timeoutMs);
            let status: number | null = null;
            page.on('response', (res) => {
              const req = res.request();
              if (req.method() !== 'GET' || /login|signin|auth|token|session/i.test(res.url())) {
                status = res.status();
              }
            });

            await page.goto(detectedLoginUrl!, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
            const userLoc = await findFirstVisibleLocator(page, detectedLocators!.usernameSel);
            const passLoc = await findFirstVisibleLocator(page, detectedLocators!.passwordSel);
            const subLoc = await findFirstVisibleLocator(page, detectedLocators!.submitSel);
            if (!userLoc || !passLoc || !subLoc) {
              throw new Error('Login form controls became unavailable during AUTH-02');
            }
            await userLoc.fill(usernameVal);
            await passLoc.fill('__OneSpec_Invalid_Pass_987!__');
            await subLoc.click();

            let msg = '';
            const deadline = Date.now() + Math.min(timeoutMs, 2500);
            while (Date.now() < deadline) {
              msg = await extractVisibleErrorText(page, config.selectors?.errorMessageSelector);
              if (msg) break;
              await page.waitForTimeout(100);
            }
            const stayedOnLogin = normalizePath(page.url()) === loginPathOnly;
            const screenshotDataUrl = await captureJpegScreenshot(page);
            return {
              stayedOnLogin,
              message: msg.replace(/\s+/g, ' ').trim(),
              status,
              finalUrl: page.url(),
              screenshotDataUrl,
            };
          } finally {
            await ctx.close().catch(() => {});
          }
        };

        const wrongPassAttempt = await runNegativeAttempt(enumerationProbeUser);
        const unknownUserAttempt = await runNegativeAttempt('__onespec_unknown_user_98765__');
        const durationMs = Math.max(1, Math.round(performance.now() - t0));

        const bothStayedOnLogin = wrongPassAttempt.stayedOnLogin && unknownUserAttempt.stayedOnLogin;
        const bothMessagesVisible =
          wrongPassAttempt.message.length > 0 && unknownUserAttempt.message.length > 0;
        const messagesIdentical =
          bothMessagesVisible && wrongPassAttempt.message === unknownUserAttempt.message;
        const passed = bothStayedOnLogin && messagesIdentical;
        const statusObserved = wrongPassAttempt.status ?? unknownUserAttempt.status;

        const actualSummary = passed
          ? `Tetap di ${loginPathOnly}; pesan galat identik untuk password salah & user tak dikenal: "${wrongPassAttempt.message}".`
          : !bothStayedOnLogin
          ? `Redirect tidak diharapkan dari ${loginPathOnly} (wrongPass=${wrongPassAttempt.finalUrl}, unknownUser=${unknownUserAttempt.finalUrl}).`
          : !bothMessagesVisible
          ? `Pesan galat tidak tampil (wrongPass="${wrongPassAttempt.message}", unknownUser="${unknownUserAttempt.message}").`
          : `Potensi user enumeration: pesan password salah ("${wrongPassAttempt.message}") berbeda dengan username tak dikenal ("${unknownUserAttempt.message}").`;

        functionalResults.push({
          testId: 'AUTH-02',
          title: 'Penolakan Password Salah & Uji Enumerasi Akun (AUTH-02)',
          ruleRef: 'VR-AUTH-02 / BR-AUTH-02',
          userStoryRef: 'REQ-AUTH-02',
          moduleName: 'Authentication & Access Control',
          pagePath: loginPathOnly,
          scenarioType: 'NEGATIVE',
          executionPriorityTier: 'P0_CRITICAL_SMOKE',
          verdict: passed ? 'PASSED' : 'FAILED',
          assertionLevel: 'FUNCTIONAL',
          durationMs,
          httpStatus: statusObserved,
          expectedHttpStatus: 401,
          steps: [
            {
              stepNumber: 1,
              action: 'Submit password salah dan bandingkan dengan submit username tak dikenal',
              expected: 'Tetap di /login, pesan galat terlihat dan identik (tanpa user enumeration)',
              actual: actualSummary,
              status: passed ? 'PASSED' : 'FAILED',
            },
          ],
          evidence: {
            screenshotDataUrl: wrongPassAttempt.screenshotDataUrl || unknownUserAttempt.screenshotDataUrl,
            httpStatus: statusObserved,
            messageExcerpt: passed
              ? wrongPassAttempt.message
              : `wrongPass="${wrongPassAttempt.message}" | unknownUser="${unknownUserAttempt.message}"`,
            finalUrl: wrongPassAttempt.finalUrl,
          },
          diagnostics: passed ? undefined : actualSummary,
        });

        if (!passed) {
          newlyDiscoveredBugs.push({
            bugId: `BUG-AUTH-02`,
            moduleId: 'MOD-AUTH',
            moduleName: 'Authentication & Access Control',
            featureUrl: loginPathOnly,
            title: !messagesIdentical && bothMessagesVisible
              ? '[AUTH-02] User enumeration: distinct error message on wrong password vs unknown user'
              : '[AUTH-02] Invalid credential handling failed functional check',
            severity: 'MAJOR',
            priority: 'P1',
            status: 'OPEN',
            stepsToReproduce: [
              'Submit login dengan username valid dan password salah',
              'Submit login dengan username tidak dikenal dan password salah',
              'Bandingkan pesan galat dan status URL',
            ],
            expectedResult: 'Pesan galat generik identik dan tetap pada halaman login',
            actualResult: actualSummary,
            technicalEvidence: `HTTP ${statusObserved ?? 'N/A'} · wrongPass="${wrongPassAttempt.message}" vs unknownUser="${unknownUserAttempt.message}"`,
            recommendedFix: 'Gunakan pesan galat generik yang identik untuk username tidak ditemukan dan password salah.',
          });
        }
      }

      // -----------------------------------------------------------------------
      // AUTH-03: Empty Fields (Zero Token Request & Validation Copy Visible)
      // -----------------------------------------------------------------------
      {
        const t0 = performance.now();
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        try {
          const page = await ctx.newPage();
          page.setDefaultTimeout(timeoutMs);

          await page.goto(detectedLoginUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
          const userLoc = await findFirstVisibleLocator(page, detectedLocators.usernameSel);
          const passLoc = await findFirstVisibleLocator(page, detectedLocators.passwordSel);
          const subLoc = await findFirstVisibleLocator(page, detectedLocators.submitSel);
          if (!userLoc || !passLoc || !subLoc) {
            throw new Error('Login form controls became unavailable during AUTH-03');
          }
          await userLoc.fill('');
          await passLoc.fill('');

          const tokenRequests: Array<{ method: string; url: string }> = [];
          let lastEmptyReqStatus: number | null = null;
          page.on('request', (req) => {
            const url = req.url();
            const method = req.method().toUpperCase();
            if (
              method === 'POST' ||
              method === 'PUT' ||
              method === 'PATCH' ||
              /login|signin|auth|token|session/i.test(url)
            ) {
              tokenRequests.push({ method, url });
            }
          });
          page.on('response', (res) => {
            const req = res.request();
            if (req.method() !== 'GET' || /login|signin|auth|token|session/i.test(res.url())) {
              lastEmptyReqStatus = res.status();
            }
          });

          await subLoc.click();
          await page.waitForTimeout(350);

          const domValidationMsg = await extractVisibleErrorText(page, config.selectors?.errorMessageSelector);
          const nativeValidationMsg = await extractNativeValidationMessage(page, [
            detectedLocators.usernameSel,
            detectedLocators.passwordSel,
          ]);
          const validationMsg = domValidationMsg || nativeValidationMsg;
          const screenshotDataUrl = await captureJpegScreenshot(page);
          const durationMs = Math.max(1, Math.round(performance.now() - t0));

          const noTokenRequest = tokenRequests.length === 0;
          const hasValidationMessage = validationMsg.length > 0;
          const passed = noTokenRequest && hasValidationMessage;

          const actualSummary = passed
            ? `0 request dikirim ke endpoint token/auth; pesan validasi muncul: "${validationMsg}".`
            : `AUTH-03 gagal: tokenRequests=${tokenRequests.length}${
                tokenRequests.length > 0 ? ` (${tokenRequests[0].method} ${tokenRequests[0].url})` : ''
              }, validationMsg="${validationMsg}".`;

          functionalResults.push({
            testId: 'AUTH-03',
            title: 'Validasi Field Kosong Tanpa Request Token (AUTH-03)',
            ruleRef: 'VR-AUTH-03 / BR-AUTH-03',
            userStoryRef: 'REQ-AUTH-03',
            moduleName: 'Authentication & Access Control',
            pagePath: loginPathOnly,
            scenarioType: 'NEGATIVE',
            executionPriorityTier: 'P0_CRITICAL_SMOKE',
            verdict: passed ? 'PASSED' : 'FAILED',
            assertionLevel: 'FUNCTIONAL',
            durationMs,
            httpStatus: lastEmptyReqStatus,
            expectedHttpStatus: 422,
            steps: [
              {
                stepNumber: 1,
                action: 'Klik submit dengan field username & password kosong sambil memantau page.on("request")',
                expected: 'Tidak ada request ke endpoint token/auth dan pesan validasi muncul',
                actual: actualSummary,
                status: passed ? 'PASSED' : 'FAILED',
              },
            ],
            evidence: {
              screenshotDataUrl,
              httpStatus: lastEmptyReqStatus,
              messageExcerpt: validationMsg || `Requests observed: ${tokenRequests.length}`,
              finalUrl: page.url(),
            },
            diagnostics: passed ? undefined : actualSummary,
          });

          if (!passed) {
            newlyDiscoveredBugs.push({
              bugId: `BUG-AUTH-03`,
              moduleId: 'MOD-AUTH',
              moduleName: 'Authentication & Access Control',
              featureUrl: loginPathOnly,
              title: '[AUTH-03] Empty login submit dispatched token request or lacked validation message',
              severity: 'MINOR',
              priority: 'P2',
              status: 'OPEN',
              stepsToReproduce: ['Kosongkan username & password', 'Klik submit form login'],
              expectedResult: 'Validasi sisi klien memblokir request ke endpoint token dan menampilkan pesan wajib isi',
              actualResult: actualSummary,
              technicalEvidence: `Observed requests=${tokenRequests.length}, validation="${validationMsg}"`,
              recommendedFix: 'Tambahkan validasi field wajib sebelum mengirim request autentikasi.',
            });
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      }

      // -----------------------------------------------------------------------
      // AUTH-04: Rate Limit Probe (Max 6 attempts; opt-in only)
      // -----------------------------------------------------------------------
      if (config.allowLockoutTests !== true || !creds.rateLimitUsername) {
        functionalResults.push(
          makeNotRunAuthResult({
            testId: 'AUTH-04',
            title: 'Uji Pembatasan Laju / Rate Limit Login (AUTH-04)',
            ruleRef: 'VR-AUTH-04 / BR-AUTH-04',
            pagePath: loginPathOnly,
            scenarioType: 'NEGATIVE',
            expectedHttpStatus: 429,
            action: 'Kirim maksimum 6 percobaan gagal berurutan pada akun uji khusus',
            expected: 'HTTP 429 atau lockout aktif setelah percobaan gagal beruntun',
            reason:
              'AUTH-04 tidak dijalankan: membutuhkan allowLockoutTests=true dan akun uji khusus rate-limit (default false).',
          })
        );
      } else {
        const t0 = performance.now();
        const maxAttempts = Math.min(Math.max(1, config.maxRateLimitAttempts ?? 6), 6);
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        try {
          const page = await ctx.newPage();
          page.setDefaultTimeout(timeoutMs);

          let rateLimitTriggered = false;
          let triggerAttempt = 0;
          let lastAttemptStatus: number | null = null;
          let lastAttemptMessage = '';

          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            let attemptStatus: number | null = null;
            const onRes = (res: import('playwright').Response) => {
              const req = res.request();
              if (req.method() !== 'GET' || /login|signin|auth|token|session/i.test(res.url())) {
                attemptStatus = res.status();
              }
            };
            page.on('response', onRes);

            try {
              await page.goto(detectedLoginUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
              const userLoc = await findFirstVisibleLocator(page, detectedLocators.usernameSel);
              const passLoc = await findFirstVisibleLocator(page, detectedLocators.passwordSel);
              const subLoc = await findFirstVisibleLocator(page, detectedLocators.submitSel);
              if (!userLoc || !passLoc || !subLoc) {
                throw new Error('Login form controls became unavailable during AUTH-04');
              }
              await userLoc.fill(creds.rateLimitUsername);
              await passLoc.fill(creds.rateLimitPassword);
              await subLoc.click();

              let msg = '';
              const deadline = Date.now() + Math.min(timeoutMs, 1800);
              while (Date.now() < deadline) {
                msg = await extractVisibleErrorText(page, config.selectors?.errorMessageSelector);
                if (attemptStatus !== null && (attemptStatus === 429 || msg.length > 0)) break;
                await page.waitForTimeout(80);
              }

              lastAttemptStatus = attemptStatus;
              lastAttemptMessage = msg || lastAttemptMessage;

              if (attemptStatus === 429 || RATE_LIMIT_MESSAGE_RE.test(msg)) {
                rateLimitTriggered = true;
                triggerAttempt = attempt;
                break;
              }
            } finally {
              page.off('response', onRes);
            }
          }

          const screenshotDataUrl = await captureJpegScreenshot(page);
          const durationMs = Math.max(1, Math.round(performance.now() - t0));

          if (rateLimitTriggered) {
            const actualSummary = `Rate limit / lockout aktif pada percobaan ke-${triggerAttempt} (HTTP ${lastAttemptStatus ?? '—'}${
              lastAttemptMessage ? `, pesan: "${lastAttemptMessage}"` : ''
            }).`;
            functionalResults.push({
              testId: 'AUTH-04',
              title: 'Uji Pembatasan Laju / Rate Limit Login (AUTH-04)',
              ruleRef: 'VR-AUTH-04 / BR-AUTH-04',
              userStoryRef: 'REQ-AUTH-04',
              moduleName: 'Authentication & Access Control',
              pagePath: loginPathOnly,
              scenarioType: 'NEGATIVE',
              executionPriorityTier: 'P1_CORE_REGRESSION',
              verdict: 'PASSED',
              assertionLevel: 'FUNCTIONAL',
              durationMs,
              httpStatus: lastAttemptStatus,
              expectedHttpStatus: 429,
              steps: [
                {
                  stepNumber: 1,
                  action: `Kirim maksimum ${maxAttempts} percobaan login gagal berurutan pada akun uji khusus`,
                  expected: 'Endpoint/UI memicu HTTP 429 atau lockout',
                  actual: actualSummary,
                  status: 'PASSED',
                },
              ],
              evidence: {
                screenshotDataUrl,
                httpStatus: lastAttemptStatus,
                messageExcerpt: lastAttemptMessage,
                finalUrl: page.url(),
                attemptsMade: triggerAttempt,
              },
            });
          } else {
            const actualSummary = `OBSERVED_NO_LIMIT: ${maxAttempts} percobaan gagal berurutan tidak memicu HTTP 429 atau lockout (HTTP terakhir: ${
              lastAttemptStatus ?? '—'
            }${lastAttemptMessage ? `, pesan: "${lastAttemptMessage}"` : ''}).`;
            functionalResults.push({
              testId: 'AUTH-04',
              title: 'Uji Pembatasan Laju / Rate Limit Login (AUTH-04)',
              ruleRef: 'VR-AUTH-04 / BR-AUTH-04',
              userStoryRef: 'REQ-AUTH-04',
              moduleName: 'Authentication & Access Control',
              pagePath: loginPathOnly,
              scenarioType: 'NEGATIVE',
              executionPriorityTier: 'P1_CORE_REGRESSION',
              verdict: 'OBSERVED_NO_LIMIT',
              findingSeverity: 'MEDIUM',
              assertionLevel: 'FUNCTIONAL',
              durationMs,
              httpStatus: lastAttemptStatus,
              expectedHttpStatus: 429,
              steps: [
                {
                  stepNumber: 1,
                  action: `Kirim ${maxAttempts} percobaan login gagal berurutan pada akun uji khusus`,
                  expected: 'HTTP 429 atau lockout akun aktif sebelum batas 6 percobaan',
                  actual: actualSummary,
                  status: 'FAILED',
                },
              ],
              evidence: {
                screenshotDataUrl,
                httpStatus: lastAttemptStatus,
                messageExcerpt: lastAttemptMessage || 'No HTTP 429 or lockout triggered after 6 attempts',
                finalUrl: page.url(),
                attemptsMade: maxAttempts,
              },
              diagnostics: actualSummary,
            });

            newlyDiscoveredBugs.push({
              bugId: 'BUG-AUTH-04',
              moduleId: 'MOD-AUTH',
              moduleName: 'Authentication & Access Control',
              featureUrl: loginPathOnly,
              title: '[AUTH-04] Missing authentication rate limit (OBSERVED_NO_LIMIT)',
              severity: 'MAJOR',
              priority: 'P2',
              status: 'OPEN',
              stepsToReproduce: [
                `Buka halaman login ${loginPathOnly}`,
                `Kirim ${maxAttempts} percobaan login gagal berurutan pada akun uji khusus`,
              ],
              expectedResult: 'HTTP 429 atau penguncian akun sementara aktif',
              actualResult: actualSummary,
              technicalEvidence: `${maxAttempts} consecutive failed attempts returned HTTP ${lastAttemptStatus ?? 'N/A'} without lockout`,
              recommendedFix: 'Terapkan pembatasan laju (rate limiting / exponential backoff / account lockout) pada endpoint login.',
            });
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      }

      return {
        loginDetected: true,
        loginUrl: detectedLoginUrl,
        functionalResults,
        newlyDiscoveredBugs,
      };
    } finally {
      if (ownsBrowser && browser) {
        await browser.close().catch(() => {});
      }
    }
  }
}

export const authFlowRunner = AuthFlowRunner.getInstance();

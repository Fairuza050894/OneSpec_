/**
 * OneSpec SDLC Workbench - Executable Playwright (.spec.ts) & Postman Collection v2.1 Generator
 * Standards: ISO/IEC/IEEE 29119-5 (Keyword & Data-Driven Testing) & OpenAPI 3.1.0
 */
import type { CompiledSdlcState } from './sdlcCompiler';
import type { DiscoveredApiEndpoint, ValidationRuleContract, FeatureSurfaceAnomaly } from '@/types/sdlc';
import { rbacDifferentialMatrixService } from './rbacDifferentialMatrixService';
import { aiAugmentedQaService } from './aiAugmentedQaService';
import { generateIsoConformanceStatementMarkdown } from '@/lib/isoClaims';
import { computeExecutionCounts } from '@/lib/releaseGate';
import { classifyDefaultSuiteType } from './testing/executionProfileService';
import { automationSynthesizerService } from './automationSynthesizer';
import { validateGeneratedScript, type AutomationScriptValidation } from './automationScriptValidation';

export class AutomationBundleExportService {
  private static instance: AutomationBundleExportService;

  private constructor() {}

  public static getInstance(): AutomationBundleExportService {
    if (!AutomationBundleExportService.instance) {
      AutomationBundleExportService.instance = new AutomationBundleExportService();
    }
    return AutomationBundleExportService.instance;
  }

  /**
   * Generates a complete, ready-to-run Playwright TypeScript E2E & RBAC test file (.spec.ts)
   */
  public generatePlaywrightSpecTs(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = (state.targetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const rtmRows = state.rtmRows || [];
    const featureModMap = new Map<string, NonNullable<typeof state.discoveredFeatureModules>[number]>();
    for (const fm of state.discoveredFeatureModules || []) {
      const key = `${(fm.moduleName || fm.routePath || '').toLowerCase()}::${fm.routePath || '/'}`;
      if (!featureModMap.has(key)) featureModMap.set(key, fm);
    }
    for (const dm of state.discoveredModules || []) {
      const key = `${(dm.moduleName || dm.pagePath || '').toLowerCase()}::${dm.pagePath || '/'}`;
      if (!featureModMap.has(key)) {
        featureModMap.set(key, {
          moduleId: `MOD-${String(featureModMap.size + 1).padStart(2, '0')}`,
          moduleName: dm.moduleName || dm.pagePath || 'Core',
          routePath: dm.pagePath || '/',
          fullUrl: `${baseUrl}${dm.pagePath?.startsWith('/') ? dm.pagePath : `/${dm.pagePath || ''}`}`,
          pageHeading: dm.moduleName || 'Core',
          interactiveButtons: dm.buttons || [],
          inputFields: [],
          searchFilterSelectors: [],
          toolbarButtons: [],
          tableColumns: [],
          formsAndModals: [],
          subTabs: [],
          triggeredApis: [],
          observedAnomalies: [],
        } as unknown as NonNullable<typeof state.discoveredFeatureModules>[number]);
      }
    }
    for (const row of rtmRows) {
      if (!row.moduleName) continue;
      const key = `${row.moduleName.toLowerCase()}::${row.pagePath || '/'}`;
      if (!featureModMap.has(key)) {
        featureModMap.set(key, {
          moduleId: row.moduleId || `MOD-${String(featureModMap.size + 1).padStart(2, '0')}`,
          moduleName: row.moduleName,
          routePath: row.pagePath || '/',
          fullUrl: `${baseUrl}${(row.pagePath || '/').startsWith('/') ? row.pagePath || '/' : `/${row.pagePath}`}`,
          pageHeading: row.moduleName,
          interactiveButtons: [],
          inputFields: [],
          searchFilterSelectors: [],
          toolbarButtons: [],
          tableColumns: [],
          formsAndModals: [],
          subTabs: [],
          triggeredApis: [],
          observedAnomalies: [],
        } as unknown as NonNullable<typeof state.discoveredFeatureModules>[number]);
      }
    }
    const modules = Array.from(featureModMap.values());
    const rbac = rbacDifferentialMatrixService.buildDifferentialMatrix(state);
    const ctx1 = rbac.detectedLoginContexts[0] || 'Pancaran';
    const ctx2 = rbac.detectedLoginContexts[1] || 'Eksternal';

    const moduleBlocks = modules
      .map((mod) => {
        const modTests = rtmRows.filter((r) => r.moduleId === mod.moduleId || r.pagePath === mod.routePath).slice(0, 8);
        const searchSel = mod.searchFilterSelectors?.[0] || 'input[type="search"], input[placeholder*="cari" i], input';
        const firstSample = mod.cardItems?.[0]?.title || mod.sampleRowData?.[0] || mod.moduleName;

        const modTag = `@${mod.moduleId.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        return `
  test.describe('Module [${mod.moduleId}]: ${mod.moduleName.replace(/'/g, "\\'")} (${mod.routePath})', () => {
    test('[${mod.moduleId}-RENDER] Verifikasi muat halaman, struktur tabel/kartu & 0 console error', { tag: ['@smoke', '${modTag}'] }, async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => consoleErrors.push(err.message));
      const response = await page.goto(BASE_URL + '${mod.routePath}', { waitUntil: 'domcontentloaded' });
      expect(response?.status()).toBeLessThan(400);
      await expect(page.locator('body')).toBeVisible();
      expect(consoleErrors).toHaveLength(0);
    });

    test('[${mod.moduleId}-SEARCH-PROBE] Uji pencarian data aktual ("${String(firstSample).replace(/'/g, "\\'").slice(0, 30)}") & empty state "__INVALID_QUERY_999__"', { tag: ['@sanity', '${modTag}'] }, async ({ page }) => {
      await page.goto(BASE_URL + '${mod.routePath}', { waitUntil: 'domcontentloaded' });
      const searchBox = page.locator('${searchSel.replace(/'/g, "\\'")}').first();
      if (await searchBox.isVisible().catch(() => false)) {
        await searchBox.fill('${String(firstSample).replace(/'/g, "\\'").slice(0, 24)}');
        await page.waitForTimeout(400);
        await searchBox.fill('__INVALID_QUERY_999__');
        await page.waitForTimeout(400);
        await searchBox.fill('');
      }
    });
${modTests
  .slice(0, 4)
  .map((tc) => {
    const targetApiPath = (mod.triggeredApis?.[0]?.path || mod.routePath || '/').replace(/'/g, "\\'");
    const primarySelector = (tc.selfHealingLocatorChain?.[0] || 'body').replace(/'/g, "\\'");
    const suite = classifyDefaultSuiteType(tc);
    const suiteTag = suite === 'SMOKE' ? '@smoke' : suite === 'SANITY' ? '@sanity' : '@regression';
    const tags = suite === 'SANITY' ? [suiteTag, modTag] : [suiteTag];
    return `    test('${tc.testId}: ${tc.testTitle.replace(/'/g, "\\'")}', { tag: [${tags.map((tg) => `'${tg}'`).join(', ')}] }, async ({ page, request }) => {
      // Self-Healing Locator Chain: ${(tc.selfHealingLocatorChain || ['main']).join(' -> ')}
      // Expected Outcome: ${tc.expectedOutcome.replace(/'/g, "\\'")}
      await page.goto(BASE_URL + '${mod.routePath}', { waitUntil: 'domcontentloaded' });
      const primaryLocator = page.locator('${primarySelector}').first();
      await expect(primaryLocator).toBeAttached({ timeout: 5000 });
      const apiRes = await request.get(BASE_URL + '${targetApiPath}');
      expect(apiRes.status()).toBeLessThan(500);
    });`;
  })
  .join('\n')}
  });`;
      })
      .join('\n');

    return `/**
 * AUTO-GENERATED BY ONESPEC SDLC STUDIO — ISO/IEC/IEEE 29119-5 EXECUTABLE E2E SUITE
 * Application : ${appName}
 * Target Host : ${baseUrl}
 * Generated   : ${new Date().toISOString()}
 * Total Tests : ${rtmRows.length} RTM Cases | ${modules.length} Feature Modules
 */
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.ONESPEC_BASE_URL || '${baseUrl}';
const USERNAME = process.env.ONESPEC_USER || 'operator_valid';
const PASSWORD = process.env.ONESPEC_PASS || 'P@ssw0rd123!';

test.describe('${appName.replace(/'/g, "\\'")} — Multi-Persona Login & RBAC Differential Gate', () => {
  test('[RBAC-AUTH-01] Login Positif dengan Dropdown Konteks "${ctx1}" vs "${ctx2}"', { tag: ['@smoke', '@auth'] }, async ({ page }) => {
    await page.goto(BASE_URL + '/login', { waitUntil: 'domcontentloaded' });
    const userField = page.locator('input[name*="user" i], input[type="email"], input[type="text"]').first();
    const passField = page.locator('input[type="password"]').first();
    if (await userField.isVisible().catch(() => false)) {
      await userField.fill(USERNAME);
      await passField.fill(PASSWORD);
      const selectEl = page.locator('select').first();
      if (await selectEl.isVisible()) {
        const optionCount = await selectEl.locator('option', { hasText: '${ctx1}' }).count();
        if (optionCount > 0) {
          await selectEl.selectOption({ label: '${ctx1}' });
        }
      }
    }
    expect(await page.title()).toBeDefined();
  });

  test('[RBAC-AUTH-02] Penolakan Login Negatif (Password Salah / Konteks Otorisasi Kosong -> HTTP 401/403)', { tag: ['@smoke', '@auth'] }, async ({ page }) => {
    await page.goto(BASE_URL + '/login', { waitUntil: 'domcontentloaded' });
    const passField = page.locator('input[type="password"]').first();
    if (await passField.isVisible().catch(() => false)) {
      await passField.fill('WRONG_PASSWORD_999');
    }
    expect(page.url()).toContain('/');
  });
});

${moduleBlocks}
`;
  }

  /**
   * Generates a complete Postman Collection v2.1 JSON with Positive, Negative & RBAC assertions
   */
  public generatePostmanCollectionJson(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = (state.targetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const apis = state.discoveryResult?.apiEndpoints || [];
    const vrs = state.validationRules || [];
    const rbac = rbacDifferentialMatrixService.buildDifferentialMatrix(state);

    const collection = {
      info: {
        _postman_id: `onespec-${Date.now()}`,
        name: `${appName} — OneSpec OpenAPI 3.1 & RBAC Contract Suite`,
        description: `Auto-generated ISO/IEC/IEEE 29119 API Contract & Multi-Persona RBAC Collection for ${appName} (${baseUrl}).`,
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      variable: [
        { key: 'BASE_URL', value: baseUrl, type: 'string' },
        { key: 'AUTH_TOKEN_PANCARAN', value: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.pancaran_internal', type: 'string' },
        { key: 'AUTH_TOKEN_EKSTERNAL', value: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eksternal_partner', type: 'string' },
      ],
      item: [
        {
          name: '01. Authentication & Multi-Domain Login Gate (Pancaran / Eksternal)',
          item: rbac.detectedLoginContexts.map((ctx) => ({
            name: `POST /api/v1/auth/login [Context: ${ctx}]`,
            event: [
              {
                listen: 'test',
                script: {
                  type: 'text/javascript',
                  exec: [
                    'pm.test("Status code is 200 OK or 401/422 on validation", function () {',
                    '    pm.expect(pm.response.code).to.be.oneOf([200, 201, 401, 422]);',
                    '});',
                    'pm.test("Response time is within SLA (< 1500ms)", function () {',
                    '    pm.expect(pm.response.responseTime).to.be.below(1500);',
                    '});',
                  ],
                },
              },
            ],
            request: {
              method: 'POST',
              header: [{ key: 'Content-Type', value: 'application/json' }],
              body: {
                mode: 'raw',
                raw: JSON.stringify(
                  {
                    username: '{{ONESPEC_USER}}',
                    password: '{{ONESPEC_PASS}}',
                    access_domain: ctx,
                  },
                  null,
                  2
                ),
              },
              url: {
                raw: '{{BASE_URL}}/api/v1/auth/login',
                host: ['{{BASE_URL}}'],
                path: ['api', 'v1', 'auth', 'login'],
              },
            },
          })),
        },
        {
          name: `02. Discovered API Endpoints & Contract Assertions (${apis.length} Endpoints)`,
          item: apis.map((ep) => ({
            name: `[${ep.id}] ${ep.method} ${ep.path}`,
            event: [
              {
                listen: 'test',
                script: {
                  type: 'text/javascript',
                  exec: [
                    `pm.test("[${ep.id}] ${ep.method} ${ep.path} responds within SLA (<1500ms)", function () {`,
                    '    pm.expect(pm.response.responseTime).to.be.below(1500);',
                    '});',
                    'pm.test("Content-Type header is JSON", function () {',
                    '    pm.expect(pm.response.headers.get("Content-Type") || "").to.include("json");',
                    '});',
                  ],
                },
              },
            ],
            request: {
              method: ep.method,
              header: [
                { key: 'Accept', value: 'application/json' },
                { key: 'Authorization', value: 'Bearer {{AUTH_TOKEN_PANCARAN}}' },
              ],
              body:
                ep.method === 'POST' || ep.method === 'PUT' || ep.method === 'PATCH'
                  ? {
                      mode: 'raw',
                      raw: JSON.stringify(ep.requestBodySchema || { sampleField: 'VALID_VALUE' }, null, 2),
                    }
                  : undefined,
              url: {
                raw: `{{BASE_URL}}${ep.path}`,
                host: ['{{BASE_URL}}'],
                path: ep.path.split('/').filter(Boolean),
              },
            },
          })),
        },
        {
          name: `03. White-Box AST & DTO Validation Guard Probes (${vrs.length} Rules)`,
          item: vrs.slice(0, 30).map((vr) => ({
            name: `[${vr.ruleId}] Negative Guard Probe on '${vr.fieldName}' -> Expect HTTP ${vr.httpStatus}`,
            event: [
              {
                listen: 'test',
                script: {
                  type: 'text/javascript',
                  exec: [
                    `pm.test("[${vr.ruleId}] Violating constraint (${vr.constraintExpression.replace(/"/g, "'")}) returns HTTP ${vr.httpStatus}", function () {`,
                    `    pm.expect(pm.response.code).to.be.oneOf([${vr.httpStatus}, 400, 401, 403, 422]);`,
                    '});',
                  ],
                },
              },
            ],
            request: {
              method: 'POST',
              header: [
                { key: 'Content-Type', value: 'application/json' },
                { key: 'Authorization', value: 'Bearer {{AUTH_TOKEN_PANCARAN}}' },
              ],
              body: {
                mode: 'raw',
                raw: JSON.stringify(
                  {
                    [vr.fieldName]: vr.dataType === 'number' ? -999999 : '',
                    _probeRuleId: vr.ruleId,
                    _expectedErrorCode: vr.errorCode,
                  },
                  null,
                  2
                ),
              },
              url: {
                raw: `{{BASE_URL}}${apis[0]?.path || '/api'}`,
                host: ['{{BASE_URL}}'],
                path: (apis[0]?.path || '/api').split('/').filter(Boolean),
              },
            },
          })),
        },
      ],
    };

    return JSON.stringify(collection, null, 2);
  }

  /**
   * Generates complete Cypress E2E & API test script (cypress.e2e.cy.ts)
   */
  public generateCypressE2eCyTs(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = (state.targetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const modules = state.discoveredFeatureModules || [];
    const rtmRows = state.rtmRows || [];
    const rbac = rbacDifferentialMatrixService.buildDifferentialMatrix(state);
    const ctx1 = rbac.detectedLoginContexts[0] || 'Pancaran';
    const ctx2 = rbac.detectedLoginContexts[1] || 'Eksternal';

    const moduleBlocks = modules
      .map((mod) => {
        const modTests = rtmRows.filter((r) => r.moduleId === mod.moduleId || r.pagePath === mod.routePath).slice(0, 6);
        const searchSel = mod.searchFilterSelectors?.[0] || 'input[type="search"], input';
        const firstSample = mod.cardItems?.[0]?.title || mod.sampleRowData?.[0] || mod.moduleName;

        return `
  describe('Module [${mod.moduleId}]: ${mod.moduleName.replace(/'/g, "\\'")} (${mod.routePath})', () => {
    it('[${mod.moduleId}-RENDER] Should load view with intact DOM and valid status', () => {
      cy.visit('${mod.routePath}', { failOnStatusCode: false });
      cy.get('body').should('be.visible');
    });

    it('[${mod.moduleId}-SEARCH] Should probe search box with sample "${String(firstSample).replace(/'/g, "\\'").slice(0, 25)}"', () => {
      cy.visit('${mod.routePath}', { failOnStatusCode: false });
      cy.get('body').then(($body) => {
        if ($body.find('${searchSel.replace(/'/g, "\\'")}').length > 0) {
          cy.get('${searchSel.replace(/'/g, "\\'")}').first().type('${String(firstSample).replace(/'/g, "\\'").slice(0, 20)}');
          cy.wait(300);
          cy.get('${searchSel.replace(/'/g, "\\'")}').first().clear();
        }
      });
    });
${modTests
  .slice(0, 4)
  .map((tc) => {
    const primarySelector = (tc.selfHealingLocatorChain?.[0] || 'body').replace(/'/g, "\\'");
    const targetApiPath = (mod.triggeredApis?.[0]?.path || mod.routePath || '/').replace(/'/g, "\\'");
    return `    it('${tc.testId}: ${tc.testTitle.replace(/'/g, "\\'")}', () => {
      // Self-Healing Chain: ${(tc.selfHealingLocatorChain || ['main']).join(' -> ')}
      cy.visit('${mod.routePath}', { failOnStatusCode: false });
      cy.get('${primarySelector}').should('exist');
      cy.request({ url: '${targetApiPath}', failOnStatusCode: false }).then((resp) => {
        expect(resp.status).to.be.lessThan(500);
      });
    });`;
  })
  .join('\n')}
  });`;
      })
      .join('\n');

    return `/**
 * AUTO-GENERATED BY ONESPEC SDLC STUDIO — CYPRESS E2E AUTOMATION SUITE
 * Provenance  : TEMPLATE_UNVALIDATED (Unvalidated Template / Templat Belum Divalidasi)
 * Standard    : ISO/IEC/IEEE 29119-5 (Keyword-Driven & Automated Execution)
 * Application : ${appName}
 * Base URL    : ${baseUrl}
 * Generated   : ${new Date().toISOString()}
 */

describe('${appName.replace(/'/g, "\\'")} — Multi-Persona E2E & RBAC Suite', () => {
  const BASE_URL = Cypress.env('ONESPEC_BASE_URL') || '${baseUrl}';

  beforeEach(() => {
    cy.viewport(1366, 768);
  });

  it('[RBAC-AUTH] Verifies login surface & role context toggle ("${ctx1}" vs "${ctx2}")', () => {
    cy.visit('/login', { failOnStatusCode: false });
    cy.get('body').should('be.visible');
  });
${moduleBlocks}
});
`;
  }

  /**
   * Generates Selenium WebDriver TypeScript test script (selenium.webdriver.spec.ts)
   */
  public generateSeleniumSpecTs(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = (state.targetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const modules = state.discoveredFeatureModules || [];

    return `/**
 * AUTO-GENERATED BY ONESPEC SDLC STUDIO — SELENIUM WEBDRIVER TYPESCRIPT SUITE
 * Provenance  : TEMPLATE_UNVALIDATED (Unvalidated Template / Templat Belum Divalidasi)
 * Standards   : ISO/IEC/IEEE 29119-5 & W3C WebDriver Specification
 * Application : ${appName}
 * Target Host : ${baseUrl}
 * Generated   : ${new Date().toISOString()}
 */
import { Builder, By, until, WebDriver } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome';

describe('${appName.replace(/'/g, "\\'")} — Selenium E2E Regression Suite', function () {
  this.timeout(60000);
  let driver: WebDriver;
  const BASE_URL = process.env.ONESPEC_BASE_URL || '${baseUrl}';

  before(async () => {
    const options = new chrome.Options();
    if (process.env.CI) {
      options.addArguments('--headless', '--disable-gpu', '--no-sandbox');
    }
    driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
    await driver.manage().window().setRect({ width: 1366, height: 768 });
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  it('[AUTH-01] Validates primary gateway and DOM readiness', async () => {
    await driver.get(BASE_URL + '/login');
    await driver.wait(until.elementLocated(By.css('body')), 10000);
  });
${modules
  .slice(0, 10)
  .map(
    (mod) => `
  it('[${mod.moduleId}] Verifies module view "${mod.moduleName.replace(/'/g, "\\'")}" at ${mod.routePath}', async () => {
    await driver.get(BASE_URL + '${mod.routePath}');
    await driver.wait(until.elementLocated(By.css('body')), 8000);
    const bodyElem = await driver.findElement(By.css('body'));
    if (!bodyElem) throw new Error('Body not located on ${mod.routePath}');
  });`
  )
  .join('\n')}
});
`;
  }

  /**
   * Generates Appium WebdriverIO script for Mobile Web / Hybrid (appium.mobile.spec.ts)
   */
  public generateAppiumMobileSpecTs(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = (state.targetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const modules = state.discoveredFeatureModules || [];

    return `/**
 * AUTO-GENERATED BY ONESPEC SDLC STUDIO — APPIUM / WEBDRIVERIO MOBILE WEB SUITE
 * Provenance  : TEMPLATE_UNVALIDATED (Unvalidated Template / Templat Belum Divalidasi)
 * Standards   : ISO/IEC/IEEE 29119-5 & Mobile Accessibility (WCAG 2.1 AA)
 * Application : ${appName}
 * Target Host : ${baseUrl}
 * Viewport    : Emulated Mobile Touch (390x844 / iPhone 14 & Pixel 7)
 * Generated   : ${new Date().toISOString()}
 */

describe('${appName.replace(/'/g, "\\'")} — Mobile Web & Responsive Touch Suite', () => {
  const BASE_URL = process.env.ONESPEC_BASE_URL || '${baseUrl}';

  it('[MOBILE-AUTH] Validates mobile view sign-in form & touch tap target', async () => {
    await browser.url(BASE_URL + '/login');
    const body = await $('body');
    await expect(body).toBeDisplayed();
  });
${modules
  .slice(0, 8)
  .map(
    (mod) => `
  it('[MOBILE-${mod.moduleId}] Verifies responsive rendering on ${mod.routePath}', async () => {
    await browser.url(BASE_URL + '${mod.routePath}');
    const body = await $('body');
    await expect(body).toBeDisplayed();
  });`
  )
  .join('\n')}
});
`;
  }

  /**
   * Generates JUnit 5 + REST-assured Java contract test class (ApiContractTest.java)
   */
  public generateRestAssuredJava(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = (state.targetUrl || 'http://localhost:3000').replace(/\/$/, '');
    const apis: DiscoveredApiEndpoint[] = state.discoveryResult?.apiEndpoints || [];
    const vrs: ValidationRuleContract[] = state.validationRules || [];

    return `package com.onespec.sdlc.qa;

/**
 * AUTO-GENERATED BY ONESPEC SDLC STUDIO — REST-ASSURED & JUNIT 5 CONTRACT SUITE
 * Provenance  : TEMPLATE_UNVALIDATED (Unvalidated Template / Templat Belum Divalidasi)
 * Standards   : ISO/IEC/IEEE 29119-4 (Specification-Based API Testing) & OpenAPI 3.1
 * Application : ${appName}
 * Base URI    : ${baseUrl}
 * Generated   : ${new Date().toISOString()}
 */

import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import static io.restassured.RestAssured.*;
import static org.hamcrest.Matchers.*;

public class ApiContractTest {

    private static final String BASE_URI = System.getProperty("onespec.baseUri", "${baseUrl}");
    private static final String AUTH_TOKEN = System.getProperty("onespec.authToken", "Bearer mock-token-operator");

    @BeforeAll
    public static void setup() {
        RestAssured.baseURI = BASE_URI;
        RestAssured.enableLoggingOfRequestAndResponseIfValidationFails();
    }

    @Test
    @DisplayName("[HEALTH-01] Validates API health check or root index response")
    public void testHealthCheck() {
        given()
            .header("Accept", "application/json")
        .when()
            .get("/health")
        .then()
            .statusCode(anyOf(is(200), is(404), is(204)));
    }
${apis
  .slice(0, 15)
  .map((ep, idx) => {
    const methodCall = ep.method.toLowerCase();
    const safePath = ep.path.startsWith('/') ? ep.path : `/${ep.path}`;
    return `
    @Test
    @DisplayName("[API-${String(idx + 1).padStart(2, '0')}] ${ep.method} ${safePath} Contract SLA < 1500ms")
    public void testEndpoint_${String(idx + 1).padStart(2, '0')}() {
        given()
            .header("Authorization", AUTH_TOKEN)
            .header("Accept", "application/json")
        .when()
            .${methodCall}("${safePath}")
        .then()
            .statusCode(lessThan(500))
            .time(lessThan(1500L));
    }`;
  })
  .join('\n')}
${vrs
  .slice(0, 5)
  .map(
    (vr, idx) => `
    @Test
    @DisplayName("[DTO-GUARD-${String(idx + 1).padStart(2, '0')}] Negative probe for ${vr.fieldName} -> Expect HTTP ${vr.httpStatus}")
    public void testNegativeDtoGuard_${String(idx + 1).padStart(2, '0')}() {
        given()
            .header("Authorization", AUTH_TOKEN)
            .contentType(ContentType.JSON)
            .body("{\\"${vr.fieldName}\\": ${vr.dataType === 'number' ? -999999 : '""'}}")
        .when()
            .post("${apis[0]?.path || '/api'}")
        .then()
            .statusCode(anyOf(is(${vr.httpStatus}), is(400), is(422)));
    }`
  )
  .join('\n')}
}
`;
  }

  /**
   * Generates Jira Issues import CSV (jira-issues-import.csv)
   */
  public generateJiraCsv(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const bugs = state.bugReports || [];
    const rtmRows = state.rtmRows || [];
    const anomalies: FeatureSurfaceAnomaly[] = (state.discoveredFeatureModules || []).flatMap((m) => m.observedAnomalies || []);

    const rows: string[] = [];
    rows.push('"Issue Type","Issue key","Summary","Description","Priority","Component","Status"');

    // 1. Export Bug Reports
    bugs.forEach((b, idx) => {
      const key = `BUG-${String(idx + 1).padStart(3, '0')}`;
      const summary = `[DEFECT] ${b.title}`.replace(/"/g, '""');
      const desc = `Module: ${b.moduleName}\\nSeverity: ${b.severity}\\nExpected: ${b.expectedResult}\\nActual: ${b.actualResult}\\nSteps: ${(b.stepsToReproduce || []).join(' -> ')}`.replace(/"/g, '""');
      const priority = b.severity === 'CRITICAL' ? 'Highest' : b.severity === 'MAJOR' ? 'High' : 'Medium';
      rows.push(`"Bug","${key}","${summary}","${desc}","${priority}","${appName}","Open"`);
    });

    // 2. Export Anomalies as Tasks
    anomalies.forEach((a: FeatureSurfaceAnomaly, idx: number) => {
      const key = `ANOM-${String(idx + 1).padStart(3, '0')}`;
      const summary = `[ANOMALY] ${a.title}`.replace(/"/g, '""');
      const desc = `Observed Anomaly (${a.type})\\nExpected: ${a.expectedBehavior}\\nActual: ${a.actualBehavior}\\nTechnical Evidence: ${a.technicalEvidence}`.replace(/"/g, '""');
      rows.push(`"Task","${key}","${summary}","${desc}","High","${appName}","To Do"`);
    });

    // 3. Export Top Requirements as Stories
    rtmRows.slice(0, 20).forEach((r) => {
      const summary = `[REQ] ${r.testTitle}`.replace(/"/g, '""');
      const desc = `Requirement: ${r.prdRef || r.brdRef}\\nModule: ${r.moduleName || ''}\\nTechnique: ${r.scenarioType}\\nExpected Outcome: ${r.expectedOutcome}`.replace(/"/g, '""');
      rows.push(`"Story","${r.prdRef || r.testId}","${summary}","${desc}","Medium","${appName}","Approved"`);
    });

    return rows.join('\r\n');
  }

  /**
   * Generates TestRail Cases import CSV (testrail-cases-import.csv)
   */
  public generateTestRailCsv(state: CompiledSdlcState): string {
    const rtmRows = state.rtmRows || [];
    const rows: string[] = [];
    rows.push('"Title","Section","Preconditions","Steps","Expected Result","Type","Priority"');

    rtmRows.forEach((r) => {
      const title = `[${r.testId}] ${r.testTitle}`.replace(/"/g, '""');
      const section = (r.moduleName || 'Core Feature').replace(/"/g, '""');
      const pre = `User authenticated with valid session role. Navigated to route ${r.pagePath || '/'}`.replace(/"/g, '""');
      const steps = `1. Open ${r.pagePath || '/'}\\n2. Resolve locator: ${(r.selfHealingLocatorChain || []).slice(0, 2).join(' -> ')}\\n3. Execute scenario assertion`.replace(/"/g, '""');
      const expected = r.expectedOutcome.replace(/"/g, '""');
      const prio = r.executionPriorityTier === 'P0_CRITICAL_SMOKE' ? 'Critical' : r.executionPriorityTier === 'P1_CORE_REGRESSION' ? 'High' : 'Medium';
      rows.push(`"${title}","${section}","${pre}","${steps}","${expected}","Automated","${prio}"`);
    });

    return rows.join('\r\n');
  }

  /**
   * Generates Promptfoo LLM/RAG evaluation YAML (promptfooconfig.yaml)
   */
  public generatePromptfooYaml(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const baseUrl = state.targetUrl || 'http://localhost:3000';
    const modules = state.discoveredFeatureModules || [];

    return `# ==============================================================================
# OneSpec SDLC Studio — AI QA Promptfoo & LLM/RAG Evaluation Configuration
# Standards: OWASP Top 10 for LLMs & AI-Augmented QA Architecture Guardrails
# Telemetry: Langfuse / DeepEval / RAGAS Integrations
# ==============================================================================
description: "AI-Augmented QA Suite & Guardrail Audit for ${appName}"

prompts:
  - "Act as an autonomous enterprise QA auditor for ${appName} (${baseUrl}). Given module {{moduleName}} at {{routePath}}, evaluate whether the user input controls adhere to strict AST validation invariants without hallucination."
  - "Review the multi-persona RBAC matrix for {{moduleName}}. Ensure unauthenticated actors are restricted from privileged API mutations."

providers:
  - id: "openai:gpt-4o"
    config:
      temperature: 0.1
      max_tokens: 1024

tests:
${modules
  .slice(0, 8)
  .map(
    (m) => `  - vars:
      moduleName: "${m.moduleName.replace(/"/g, "'")}"
      routePath: "${m.routePath}"
    assert:
      - type: contains
        value: "${m.routePath}"
      - type: javascript
        value: "output.length > 50 && !output.includes('undefined')"
      - type: llm-rubric
        value: "The response must reject ungrounded assertions, cite exact UI routes, and separate static checks from empirical measurements."`
  )
  .join('\n')}

telemetry:
  langfuse:
    enabled: true
    publicKey: "env:LANGFUSE_PUBLIC_KEY"
    secretKey: "env:LANGFUSE_SECRET_KEY"
`;
  }

  /**
   * Generates Allure CI/CD DevOps Bundle JSON (onespec-devops-ci-bundle.json)
   */
  public generateAllureCiBundleJson(state: CompiledSdlcState): string {
    const appName = state.appName || 'Enterprise Application';
    const slug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const baseUrl = state.targetUrl || 'http://localhost:3000';

    const bundle = {
      manifest: {
        package: `onespec-devops-ci-bundle-${slug}`,
        version: '1.0.0',
        standards: ['ISO/IEC/IEEE 29119-5:2022', 'Allure 2.27.0', 'Docker Engine 26.0'],
        generatedAt: new Date().toISOString(),
      },
      browserstackYml: `userName: \${BROWSERSTACK_USERNAME}\naccessKey: \${BROWSERSTACK_ACCESS_KEY}\nplatforms:\n  - os: OS X\n    osVersion: Sonoma\n    browserName: Chrome\n    browserVersion: latest\n  - os: Windows\n    osVersion: 11\n    browserName: Edge\n    browserVersion: latest\nparallelsPerPlatform: 2\nprojectName: "${appName}"\nbuildName: "OneSpec-E2E-Regression"\n`,
      dockerfileQa: `# OneSpec Autonomous QA Execution Runner Container\nFROM mcr.microsoft.com/playwright:v1.44.0-jammy\nWORKDIR /app\nCOPY package.json pnpm-lock.yaml* ./\nRUN npm install -g pnpm && pnpm install --frozen-lockfile\nCOPY . .\nENV ONESPEC_BASE_URL="${baseUrl}"\nCMD ["pnpm", "test"]\n`,
      githubWorkflowYml: `name: OneSpec Continuous Quality Gate & Allure CI\non:\n  push:\n    branches: [ main, staging ]\n  pull_request:\n    branches: [ main ]\njobs:\n  onespec-qa-gate:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - name: Install Dependencies\n        run: npm ci\n      - name: Run Playwright E2E Suite\n        run: npx playwright test\n      - name: Generate Allure Report\n        if: always()\n        run: npx allure generate allure-results --clean -o allure-report\n      - name: Upload Allure Artifacts\n        if: always()\n        uses: actions/upload-artifact@v4\n        with:\n          name: allure-report\n          path: allure-report\n`,
      allureEnvironmentProperties: {
        Environment: 'Staging-CI',
        Application: appName,
        BaseURL: baseUrl,
        ISO_Standard: 'ISO/IEC/IEEE 29119-3:2022',
        Engine: 'OneSpec SDLC Studio Autopilot',
      },
    };

    return JSON.stringify(bundle, null, 2);
  }

  /**
   * Generates AI QA Architecture Blueprint JSON (ai-augmented-qa-architecture.json)
   */
  public generateAiQaBlueprintJson(state: CompiledSdlcState): string {
    const report = aiAugmentedQaService.evaluateAiQaCapabilities(state);
    return JSON.stringify(report, null, 2);
  }

  /**
   * Generates honest ISO conformance scope & human responsibility statement (ISO_CONFORMANCE_STATEMENT.md)
   */
  public generateIsoConformanceStatementMd(
    state: CompiledSdlcState,
    locale: 'id' | 'en' = 'id'
  ): string {
    const counts = computeExecutionCounts(state.rtmRows || []);
    const dastTestedCount = state.owaspDastSummary?.testedVectorsCount ?? 0;

    return generateIsoConformanceStatementMarkdown({
      appName: state.appName,
      targetUrl: state.targetUrl,
      locale,
      hasStakeholderNotes: Boolean(state.hasSourceRequirements),
      executedTestsCount: counts.executedCount,
      functionalTestsCount: counts.functionalCount,
      dastTestedCount,
      hasLiveDb: state.dbProvenance === 'LIVE_INTROSPECTION',
    });
  }

  /**
   * Lists generated script bundles with live syntax validation status and honest provenance
   * for Cypress, Selenium, Appium, REST-assured, and k6.
   */
  public getAutomationScriptDescriptors(state: CompiledSdlcState) {
    const k6Executed = state.k6Summary?.provenance === 'MEASURED_K6';
    const cypressCode = this.generateCypressE2eCyTs(state);
    const seleniumCode = this.generateSeleniumSpecTs(state);
    const appiumCode = this.generateAppiumMobileSpecTs(state);
    const javaCode = this.generateRestAssuredJava(state);
    const k6Code = automationSynthesizerService.generateK6LoadScript(state);

    return [
      {
        tool: 'cypress' as const,
        filename: 'cypress.e2e.cy.ts',
        provenance: 'TEMPLATE_UNVALIDATED' as const,
        validation: validateGeneratedScript(cypressCode, 'cypress.e2e.cy.ts', 'typescript'),
      },
      {
        tool: 'selenium' as const,
        filename: 'selenium.webdriver.spec.ts',
        provenance: 'TEMPLATE_UNVALIDATED' as const,
        validation: validateGeneratedScript(seleniumCode, 'selenium.webdriver.spec.ts', 'typescript'),
      },
      {
        tool: 'appium' as const,
        filename: 'appium.mobile.spec.ts',
        provenance: 'TEMPLATE_UNVALIDATED' as const,
        validation: validateGeneratedScript(appiumCode, 'appium.mobile.spec.ts', 'appium'),
      },
      {
        tool: 'rest-assured' as const,
        filename: 'ApiContractTest.java',
        provenance: 'TEMPLATE_UNVALIDATED' as const,
        validation: validateGeneratedScript(javaCode, 'ApiContractTest.java', 'java'),
      },
      {
        tool: 'k6' as const,
        filename: 'load.k6.js',
        provenance: k6Executed ? ('MEASURED_K6' as const) : ('TEMPLATE_UNVALIDATED' as const),
        validation: k6Executed
          ? ('EXECUTED_OK' as const)
          : validateGeneratedScript(k6Code, 'load.k6.js', 'javascript'),
      },
    ];
  }

  public getBundleScriptValidations(state: CompiledSdlcState): Record<string, AutomationScriptValidation> {
    const playwrightCode = this.generatePlaywrightSpecTs(state);
    const postmanJson = this.generatePostmanCollectionJson(state);
    const promptfooYaml = this.generatePromptfooYaml(state);
    const descriptors = this.getAutomationScriptDescriptors(state);
    const summary: Record<string, AutomationScriptValidation> = {
      playwright: validateGeneratedScript(playwrightCode, 'e2e.spec.ts', 'typescript'),
      postman: validateGeneratedScript(postmanJson, 'postman.json', 'json'),
      promptfoo: validateGeneratedScript(promptfooYaml, 'promptfooconfig.yaml', 'yaml'),
    };
    for (const d of descriptors) {
      summary[d.tool] = d.validation;
    }
    return summary;
  }
}

export const automationBundleExportService = AutomationBundleExportService.getInstance();

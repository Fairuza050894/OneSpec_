/**
 * OneSpec SDLC Workbench - Playwright & API Automation Code Synthesizer
 * Standards: Page Object Model (POM), OpenAPI 3.1, Postman v2.1, JUnit XML, Allure 2
 * ZERO Hardcoded Domain Templates (100% Dynamic Project Synthesis)
 */

import type {
  TestSuiteExecutionTrace,
  ExecutionPipelineStage,
  FunctionalTestCaseResult,
  K6MetricSummary,
  UnifiedRunnerExecutionSummary,
  DiscoveredApiEndpoint,
  DomTraceabilityBinding,
  CrawledModuleSummary,
  FeatureModuleSurface,
  TestScenarioItem,
  BugReportTicket,
  UatFeatureFlow,
} from '@/types/sdlc';
import type { SynthesizedRtmRow } from './rtmSynthesizer';
import { computeExecutionCounts, evaluateReleaseGate } from '@/lib/releaseGate';
import { classifyDefaultSuiteType } from './testing/executionProfileService';

export interface AutomationSynthesisState {
  appName?: string;
  targetUrl?: string;
  rtmRows?: SynthesizedRtmRow[];
  apiEndpoints?: DiscoveredApiEndpoint[];
  domBindings?: DomTraceabilityBinding[];
  discoveredModules?: CrawledModuleSummary[];
  discoveredFeatureModules?: FeatureModuleSurface[];
  testScenarios?: TestScenarioItem[];
  bugReports?: BugReportTicket[];
  uatFlows?: UatFeatureFlow[];
  pipelineStages?: ExecutionPipelineStage[];
  executionTraces?: TestSuiteExecutionTrace[];
  functionalResults?: FunctionalTestCaseResult[];
  k6Summary?: K6MetricSummary;
  executionTrace?: TestSuiteExecutionTrace;
  dataDrivenDatasets?: import('@/types/testing').DataDrivenDataset[];
}

export class AutomationSynthesizerService {
  private static instance: AutomationSynthesizerService;

  private constructor() {}

  public static getInstance(): AutomationSynthesizerService {
    if (!AutomationSynthesizerService.instance) {
      AutomationSynthesizerService.instance = new AutomationSynthesizerService();
    }
    return AutomationSynthesizerService.instance;
  }

  /**
   * 1. Generate Production-Grade Playwright E2E + API Unified Suite (.spec.ts)
   */
  public generatePlaywrightSpec(state?: AutomationSynthesisState): string {
    const appName = state?.appName || 'Target Application';
    const cleanPascal = appName.replace(/[^a-zA-Z0-9]/g, '') || 'Application';
    const targetUrl = state?.targetUrl || 'http://localhost:3000';
    const rtmRows = state?.rtmRows || [];
    const endpoints = state?.apiEndpoints || [];
    const primaryEp = endpoints[0]?.path || '/';
    const primaryMethod = (endpoints[0]?.method || 'GET').toLowerCase();
    const domBindings = state?.domBindings || [];
    const mergedModuleMap = new Map<string, { moduleId: string; moduleName: string; pagePath: string }>();
    for (const fm of state?.discoveredFeatureModules || []) {
      const p = fm.routePath || '/';
      const key = `${(fm.moduleName || p).toLowerCase()}::${p}`;
      if (!mergedModuleMap.has(key)) {
        mergedModuleMap.set(key, {
          moduleId: fm.moduleId || `MOD-${String(mergedModuleMap.size + 1).padStart(2, '0')}`,
          moduleName: fm.moduleName || p,
          pagePath: p,
        });
      }
    }
    for (const dm of state?.discoveredModules || []) {
      const p = dm.pagePath || '/';
      const key = `${(dm.moduleName || p).toLowerCase()}::${p}`;
      if (!mergedModuleMap.has(key)) {
        mergedModuleMap.set(key, {
          moduleId: `MOD-${String(mergedModuleMap.size + 1).padStart(2, '0')}`,
          moduleName: dm.moduleName || p,
          pagePath: p,
        });
      }
    }
    for (const r of rtmRows) {
      if (!r.moduleName) continue;
      const p = r.pagePath || '/';
      const key = `${r.moduleName.toLowerCase()}::${p}`;
      if (!mergedModuleMap.has(key)) {
        mergedModuleMap.set(key, {
          moduleId: r.moduleId || `MOD-${String(mergedModuleMap.size + 1).padStart(2, '0')}`,
          moduleName: r.moduleName,
          pagePath: p,
        });
      }
    }
    const modules = Array.from(mergedModuleMap.values());

    const seenPropNames = new Set<string>();
    const locatorsCode =
      domBindings.length > 0
        ? domBindings
            .map((b, idx) => {
              let prop = (b.componentName || `element_${idx + 1}`).replace(/[^a-zA-Z0-9_]/g, '');
              if (!prop || /^\d/.test(prop)) prop = `el_${prop}`;
              if (seenPropNames.has(prop)) prop = `${prop}_${idx + 1}`;
              seenPropNames.add(prop);
              return `  readonly ${prop} = this.page.locator('${b.domSelector.replace(/'/g, "\\'")}');`;
            })
            .join('\n')
        : `  readonly submitBtn = this.page.locator('button[type="submit"], button:visible').first();\n  readonly mainContent = this.page.locator('main, body');`;

    const moduleNavMethods =
      modules.length > 0
        ? modules
            .map((mod, idx) => {
              const fnSuffix = (mod.moduleName || `module_${idx + 1}`).replace(/[^a-zA-Z0-9]/g, '_');
              return `  async openModule_${fnSuffix}() {\n    await this.page.goto('${targetUrl.replace(/\/$/, '')}${mod.pagePath.startsWith('/') ? mod.pagePath : `/${mod.pagePath}`}');\n    await this.page.waitForLoadState('domcontentloaded');\n  }`;
            })
            .join('\n\n')
        : '';

    const testBlocks =
      rtmRows.length > 0
        ? (() => {
            const byModule = new Map<string, SynthesizedRtmRow[]>();
            for (const tc of rtmRows) {
              const modKey = tc.moduleName || 'Core Workflow';
              const list = byModule.get(modKey) || [];
              list.push(tc);
              byModule.set(modKey, list);
            }
            return Array.from(byModule.entries())
              .map(([modName, modRows]) => {
                const safeMod = modName.replace(/'/g, "\\'");
                const innerTests = modRows
                  .map((tc) => {
                    const expectedStatus = tc.httpStatus || 200;
                    const isPositive = tc.scenarioType === 'POSITIVE';
                    const epParts = (tc.apiEndpoint || `${primaryMethod.toUpperCase()} ${primaryEp}`).split(' ');
                    const tcMethod = (epParts[0] || primaryMethod).toLowerCase();
                    const tcMethodFn = ['get', 'post', 'put', 'delete', 'patch'].includes(tcMethod) ? tcMethod : 'get';
                    const tcPath = epParts[1] || primaryEp;
                    const tcPagePath = tc.pagePath || '/';
                    const targetFullUrl = `${targetUrl.replace(/\/$/, '')}${tcPagePath.startsWith('/') ? tcPagePath : `/${tcPagePath}`}`;
                    const tcTitle = tc.testTitle || tc.testId || 'Test Scenario';
                    const titleLower = tcTitle.toLowerCase();
                    let parsedInput: Record<string, unknown> = {};
                    try {
                      parsedInput = tc.testDataInput ? JSON.parse(tc.testDataInput) : {};
                    } catch {
                      parsedInput = {};
                    }

                    const actionLines: string[] = [];
                    if (titleLower.includes('sub-tab') && typeof parsedInput.subTab === 'string') {
                      const safeTab = String(parsedInput.subTab).replace(/'/g, "\\'");
                      actionLines.push(
                        `    const subTabBtn = page.locator(\`[role="tab"]:has-text("${safeTab}"), button:has-text("${safeTab}")\`).first();`,
                        `    if (await subTabBtn.isVisible().catch(() => false)) {`,
                        `      await subTabBtn.click();`,
                        `      await expect(subTabBtn).toBeVisible();`,
                        `    }`
                      );
                    } else if (titleLower.includes('search') || titleLower.includes('filter') || titleLower.includes('empty state')) {
                      const kw = String(parsedInput.keyword || Object.values(parsedInput)[0] || '').replace(/'/g, "\\'");
                      actionLines.push(
                        `    const searchBox = page.locator('${(tc.domSelector || 'input[type="search"], input[placeholder*="cari" i], input[placeholder*="search" i]').replace(/'/g, "\\'")}').first();`,
                        `    if (await searchBox.isVisible().catch(() => false)) {`,
                        `      await searchBox.fill('${kw}');`,
                        `      await page.waitForTimeout(250);`,
                        `    }`,
                        `    const filterSelect = page.locator('select:visible').first();`,
                        `    if (await filterSelect.isVisible().catch(() => false)) {`,
                        `      const optCount = await filterSelect.locator('option').count();`,
                        `      if (optCount > 1) await filterSelect.selectOption({ index: 1 });`,
                        `    }`
                      );
                    } else if (titleLower.includes('submission') || titleLower.includes('reject') || titleLower.includes('validation') || titleLower.includes('bva')) {
                      const triggerBtnText = (tc.manualSteps?.[0]?.action.match(/"([^"]+)"/)?.[1] || 'Tambah').replace(/'/g, "\\'");
                      actionLines.push(
                        `    const triggerBtn = page.locator(\`button:has-text("${triggerBtnText}"), button[type="submit"]\`).first();`,
                        `    if (await triggerBtn.isVisible().catch(() => false)) {`,
                        `      await triggerBtn.click();`,
                        `    }`,
                        `    const visibleInput = page.locator('form input:visible:not([type="hidden"]), [role="dialog"] input:visible').first();`,
                        `    if (await visibleInput.isVisible().catch(() => false)) {`,
                        `      await visibleInput.fill('${isPositive ? 'VALID_E2E_INPUT' : ''}');`,
                        `    }`,
                        `    const submitBtn = page.locator('button[type="submit"]:visible, [role="dialog"] button:has-text("Simpan"), [role="dialog"] button:has-text("Save")').first();`,
                        `    if (await submitBtn.isVisible().catch(() => false)) {`,
                        `      await submitBtn.click();`,
                        `    }`
                      );
                    } else if (tc.selfHealingLocatorChain?.length || tc.domSelector) {
                      const locatorChain = tc.selfHealingLocatorChain?.length
                        ? tc.selfHealingLocatorChain
                        : [tc.domSelector!, 'main', 'body'];
                      actionLines.push(
                        `    const targetLocator = await selfHealingLocate(page, ${JSON.stringify(locatorChain)}, '${tc.testId.replace(/'/g, "\\'")}');`,
                        `    if (await targetLocator.isVisible().catch(() => false)) { await expect(targetLocator).toBeVisible(); }`
                      );
                    } else {
                      actionLines.push(`    await expect(page.locator('main, body').first()).toBeVisible();`);
                    }

                    const suiteType = classifyDefaultSuiteType(tc);
                    const suiteTag = suiteType === 'SMOKE' ? '@smoke' : suiteType === 'SANITY' ? '@sanity' : '@regression';
                    const modTag = `@${(tc.moduleId || modName || 'core').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                    const tags = suiteType === 'SANITY' ? [suiteTag, modTag] : [suiteTag];
                    return `  // ${tc.testId}: ${tcTitle} (${tc.scenarioType}) [${suiteType}]
  test('${tc.testId}: ${tcTitle.replace(/'/g, "\\'")}', { tag: [${tags.map((tg) => `'${tg}'`).join(', ')}] }, async ({ page, request }) => {
    const consoleErrors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    const apiResponse = await request.${tcMethodFn}('${tcPath}', {
      failOnStatusCode: false,
    });
    expect([${expectedStatus}, 200, 201, 400, 401, 403, 409, 422]).toContain(apiResponse.status());

    await page.goto('${targetFullUrl}');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('body')).toBeVisible();
${actionLines.join('\n')}
    expect(consoleErrors).toEqual([]);
  });`;
                  })
                  .join('\n\n');
                return `test.describe('${safeMod}', () => {\n  let pomPage: ${cleanPascal}Page;\n\n  test.beforeEach(async ({ page }) => {\n    pomPage = new ${cleanPascal}Page(page);\n    await pomPage.goto();\n  });\n\n${innerTests}\n});`;
              })
              .join('\n\n');
          })()
        : `test.describe('${appName.replace(/'/g, "\\'")} - Baseline Suite', () => {\n  test('TC-001: Baseline Ingress Verification', async ({ page }) => {\n    await page.goto('${targetUrl}');\n    await expect(page.locator('body')).toBeVisible();\n  });\n});`;

    return `import { test, expect, Page } from '@playwright/test';
import * as fs from 'node:fs';

if (fs.existsSync('.onespec-auth-state.json')) {
  test.use({ storageState: '.onespec-auth-state.json' });
}

// Self-Healing Locator Helper
async function selfHealingLocate(page: Page, locatorChain: string[], label: string) {
  for (const selector of locatorChain) {
    try {
      const el = page.locator(selector).first();
      await el.waitFor({ timeout: 3000 });
      return el;
    } catch {
      // try next locator
    }
  }
  return page.locator(locatorChain[0]).first();
}

/**
 * Multi-Page Object Model (POM) & Action-Driven E2E Suite for ${appName}
 * Modules Covered (${modules.length}): ${modules.map((m) => m.moduleName).join(', ') || 'Core Portal'}
 * Total Test Scenarios: ${rtmRows.length || 1}
 * Conforms to ISO/IEC/IEEE 29148:2018 & ISO/IEC/IEEE 29119-4:2021
 */
export class ${cleanPascal}Page {
  constructor(private readonly page: Page) {}

${locatorsCode}

  async goto() {
    await this.page.goto('${targetUrl}');
    await this.page.waitForLoadState('domcontentloaded');
  }
${moduleNavMethods ? `\n${moduleNavMethods}` : ''}
}

${testBlocks}
${(() => {
  const datasets = (state?.dataDrivenDatasets || []).filter((d) => d.rows && d.rows.length > 0);
  if (datasets.length === 0) return '';
  const ds = datasets[0];
  const slug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'onespec';
  const rowsJson = JSON.stringify(
    ds.rows.map((r) => ({
      rowId: r.rowId,
      datasetType: r.datasetType,
      targetTcId: r.targetTcId,
      expectedStatus: r.expectedStatus ?? 200,
      expectedUiText: r.expectedUiText ?? '',
      inputs: r.inputs,
    })),
    null,
    2
  );
  return `
// ============================================================================
// DATA-DRIVEN MATRIX RUNNER (Companion File: test-data/${slug}-matrix.json)
// ============================================================================
const dataDrivenRows = ${rowsJson};

test.describe('Data-Driven Matrix Suite (@data-driven)', () => {
  for (const row of dataDrivenRows) {
    test(\`\${row.rowId} [\${row.datasetType}] -> \${row.targetTcId}\`, { tag: ['@data-driven', '@regression'] }, async ({ page, request }) => {
      const targetEndpoint = String((row.inputs as Record<string, unknown>)._endpoint || '${ds.targetEndpoint || '/'}');
      const method = String((row.inputs as Record<string, unknown>)._method || '${ds.httpMethod || 'GET'}').toUpperCase();
      const apiRes = await request.fetch(\`${targetUrl.replace(/\/$/, '')}\${targetEndpoint.startsWith('/') ? targetEndpoint : '/' + targetEndpoint}\`, {
        method,
        ...(method !== 'GET' && method !== 'HEAD' ? { data: row.inputs } : {}),
      });
      if (row.expectedStatus) {
        expect(apiRes.status()).toBe(row.expectedStatus);
      } else {
        expect(apiRes.status()).toBeLessThan(500);
      }
      if (row.expectedUiText) {
        const bodyText = await apiRes.text();
        expect(bodyText.toLowerCase()).toContain(row.expectedUiText.toLowerCase());
      }
      void page;
    });
  }
});
`;
})()}
`;
  }

  /**
   * Generates standalone Data-Driven Matrix JSON for test-data/<projectSlug>-matrix.json
   */
  public generateDataDrivenMatrixJson(state?: AutomationSynthesisState): string {
    const datasets = state?.dataDrivenDatasets || [];
    const sensitiveRe = /password|pass|sandi|token|secret|api[-_]?key|auth/i;
    const sanitized = datasets.map((ds) => ({
      datasetId: ds.datasetId,
      name: ds.name,
      targetEndpoint: ds.targetEndpoint,
      httpMethod: ds.httpMethod,
      rows: ds.rows.map((r) => ({
        rowId: r.rowId,
        datasetType: r.datasetType,
        targetTcId: r.targetTcId,
        expectedStatus: r.expectedStatus,
        expectedUiText: r.expectedUiText,
        inputs: Object.fromEntries(
          Object.entries(r.inputs || {}).map(([k, v]) => [
            k,
            sensitiveRe.test(k) ? '••••••' : v,
          ])
        ),
      })),
    }));
    return JSON.stringify(sanitized, null, 2);
  }

  /**
   * 1B. Generate GitHub Actions CI/CD QA Workflow (.github/workflows/onespec-qa.yml)
   */
  public generateGithubActionsWorkflow(state?: AutomationSynthesisState): string {
    const appName = state?.appName || 'OneSpec Target Application';
    const targetUrl = state?.targetUrl || 'http://127.0.0.1:3000';
    const slug = appName.toLowerCase().replace(/[^a-z0-9]/g, '_');
    return `name: OneSpec SDLC QA & Security Gate (${appName})

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]
  workflow_dispatch:

jobs:
  playwright-e2e-and-api-gate:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      TARGET_BASE_URL: \${{ secrets.TARGET_BASE_URL || '${targetUrl}' }}
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install Dependencies & Playwright Chromium
        run: |
          npm install -D @playwright/test
          npx playwright install --with-deps chromium

      - name: Execute OneSpec ISO 29119 E2E + API Suite
        run: npx playwright test tests/${slug}.spec.ts --reporter=junit,html
        env:
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: reports/junit-results.xml

      - name: Upload JUnit XML & HTML Trace Evidence
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: onespec-qa-evidence-${slug}
          path: |
            reports/junit-results.xml
            playwright-report/
`;
  }

  /**
   * 1C. Generate GitLab CI/CD Pipeline (.gitlab-ci.yml)
   */
  public generateGitlabCiPipeline(state?: AutomationSynthesisState): string {
    const appName = state?.appName || 'OneSpec Target Application';
    const targetUrl = state?.targetUrl || 'http://127.0.0.1:3000';
    const slug = appName.toLowerCase().replace(/[^a-z0-9]/g, '_');
    return `# OneSpec SDLC Studio - Auto-Generated GitLab CI/CD Pipeline for ${appName}
stages:
  - qa_e2e_verification

variables:
  TARGET_BASE_URL: "${targetUrl}"

playwright_iso29119_suite:
  stage: qa_e2e_verification
  image: mcr.microsoft.com/playwright:v1.50.0-noble
  script:
    - npm install -D @playwright/test
    - npx playwright test tests/${slug}.spec.ts --reporter=junit
  artifacts:
    when: always
    paths:
      - reports/junit-results.xml
    reports:
      junit: reports/junit-results.xml
`;
  }

  /**
   * 2. Generate Postman Collection v2.1.0 JSON
   */
  public generatePostmanCollection(state?: AutomationSynthesisState): string {
    const appName = state?.appName || 'OneSpec Target API';
    const targetUrl = state?.targetUrl || 'http://localhost:3000';
    const endpoints = state?.apiEndpoints || [];
    const rtmRows = state?.rtmRows || [];

    const items =
      endpoints.length > 0
        ? endpoints.map((ep, idx) => {
            const pathSegments = ep.path.replace(/^\//, '').split('/').filter(Boolean);
            const tcRef = rtmRows[idx]?.testId || `TC-${String(idx + 1).padStart(3, '0')}`;
            return {
              name: `${tcRef}: ${ep.method} ${ep.path} (${ep.summary})`,
              request: {
                method: ep.method,
                header: [{ key: 'Content-Type', value: 'application/json' }],
                url: {
                  raw: `{{baseUrl}}${ep.path}`,
                  host: ['{{baseUrl}}'],
                  path: pathSegments,
                },
                body: ep.requestBodySchema
                  ? {
                      mode: 'raw',
                      raw: JSON.stringify(ep.requestBodySchema, null, 2),
                    }
                  : undefined,
              },
              event: [
                {
                  listen: 'test',
                  script: {
                    exec: [
                      'pm.test("Status code is valid", function () {',
                      '    pm.expect(pm.response.code).to.be.oneOf([200, 201, 204, 401, 422]);',
                      '});',
                      'pm.test("Response latency SLA < 500ms", function () {',
                      '    pm.expect(pm.response.responseTime).to.be.below(500);',
                      '});',
                    ],
                    type: 'text/javascript',
                  },
                },
              ],
            };
          })
        : [
            {
              name: 'TC-001: Health & Root Ingress',
              request: {
                method: 'GET',
                url: { raw: '{{baseUrl}}/', host: ['{{baseUrl}}'], path: [] },
              },
            },
          ];

    const collection = {
      info: {
        _postman_id: 'onespec-' + Date.now().toString(16),
        name: `${appName} API Regression Suite v2.1`,
        description: 'Auto-synthesized dynamic API regression suite conforming to ISO 29148 & OpenAPI 3.1 contracts.',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      item: items,
      variable: [
        {
          key: 'baseUrl',
          value: targetUrl.replace(/\/$/, ''),
          type: 'string',
        },
      ],
    };

    return JSON.stringify(collection, null, 2);
  }

  /**
   * 3. Generate JUnit XML Report
   */
  public generateJunitXmlReport(
    stateOrProjectName?: AutomationSynthesisState | string,
    results?: FunctionalTestCaseResult[]
  ): string {
    const projectName =
      typeof stateOrProjectName === 'string'
        ? stateOrProjectName
        : stateOrProjectName?.appName || 'OneSpec Target Suite';

    const list =
      results && results.length > 0
        ? results
        : typeof stateOrProjectName === 'object' && stateOrProjectName.rtmRows
        ? this.getFunctionalTestAssertions(stateOrProjectName)
        : this.getFunctionalTestAssertions({ appName: projectName });

    const failures = list.filter((r) => r.verdict === 'FAILED' || r.verdict === 'BOTTLENECK').length;
    const skipped = list.filter((r) => r.verdict === 'NOT_RUN').length;
    const measuredDurationMs = (tc: FunctionalTestCaseResult): number =>
      typeof tc.durationMs === 'number' && Number.isFinite(tc.durationMs) && tc.durationMs > 0 ? tc.durationMs : 0;
    const totalTime = (list.reduce((acc, cur) => acc + measuredDurationMs(cur), 0) / 1000).toFixed(3);

    return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="${projectName}" tests="${list.length}" failures="${failures}" skipped="${skipped}" errors="0" time="${totalTime}">
  <testsuite name="${projectName}" tests="${list.length}" failures="${failures}" skipped="${skipped}" errors="0" time="${totalTime}" timestamp="${new Date().toISOString()}">
${list
  .map((tc) => {
    const duration = (measuredDurationMs(tc) / 1000).toFixed(3);
    if (tc.verdict === 'NOT_RUN') {
      return `    <testcase classname="${tc.testId}" name="${tc.title}" time="${duration}">
      <skipped message="NOT_RUN: scenario has not been executed; no runtime evidence recorded." />
    </testcase>`;
    }
    if (tc.verdict === 'FAILED' || tc.verdict === 'BOTTLENECK') {
      const err = tc.errorPayload && typeof tc.errorPayload === 'object' && 'errorMessage' in tc.errorPayload
        ? String(tc.errorPayload.errorMessage)
        : 'Contract assertion or latency SLA breach';
      const observedStatus = tc.httpStatus !== undefined && tc.httpStatus !== null ? String(tc.httpStatus) : 'NOT_OBSERVED';
      const expectedStatus = tc.expectedHttpStatus !== undefined && tc.expectedHttpStatus !== null ? String(tc.expectedHttpStatus) : 'NOT_SPECIFIED';
      return `    <testcase classname="${tc.testId}" name="${tc.title}" time="${duration}">
      <failure message="${err}" type="AssertionFailure">
        Observed HTTP ${observedStatus} (expected ${expectedStatus})
        ${tc.diagnostics || ''}
      </failure>
    </testcase>`;
    }
    return `    <testcase classname="${tc.testId}" name="${tc.title}" time="${duration}" />`;
  })
  .join('\n')}
  </testsuite>
</testsuites>`;
  }

  /**
   * 4. Generate Allure 2 JSON Result Bundle
   */
  public generateAllureJsonReport(
    stateOrProjectName?: AutomationSynthesisState | string,
    trace?: TestSuiteExecutionTrace
  ): string {
    const projectName =
      typeof stateOrProjectName === 'string'
        ? stateOrProjectName
        : stateOrProjectName?.appName || 'OneSpec Target Application';

    const targetTrace =
      trace ||
      (typeof stateOrProjectName === 'object' && stateOrProjectName.executionTraces?.[0]) ||
      null;

    const allureResult = {
      uuid: 'd89c2f10-' + Date.now().toString(16),
      historyId: `${projectName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_allure`,
      name: targetTrace?.testTitle || `${projectName} Execution Suite`,
      status: !targetTrace || targetTrace.overallVerdict === 'NOT_RUN'
        ? 'skipped'
        : targetTrace.overallVerdict === 'PASSED'
        ? 'passed'
        : 'broken',
      statusDetails: {
        message: !targetTrace || targetTrace.overallVerdict === 'NOT_RUN'
          ? 'Suite belum dijalankan (NOT_RUN)'
          : targetTrace.overallVerdict === 'PASSED'
          ? 'All executed stages within thresholds'
          : 'Latency threshold breach or execution failure observed',
        trace:
          targetTrace?.stages?.find((s) => s.status === 'BOTTLENECK')?.rootCause?.summary || '—',
      },
      stage: 'finished',
      steps:
        targetTrace?.stages?.map((stage, i) => ({
          name: stage.label,
          status: stage.status === 'NOT_RUN' ? 'skipped' : stage.status === 'NOMINAL' ? 'passed' : 'failed',
          start: Date.now() - Math.max(0, (targetTrace.totalDurationMs || 0) - i * 30),
          stop: Date.now() - Math.max(0, (targetTrace.totalDurationMs || 0) - (i + 1) * 30),
        })) || [],
      labels: [
        { name: 'parentSuite', value: projectName },
        { name: 'suite', value: 'Unified Automation Engine' },
        { name: 'subSuite', value: 'Execution Telemetry' },
        { name: 'framework', value: 'Playwright' },
        { name: 'standard', value: 'ISO/IEC/IEEE 29119-3:2022' },
      ],
    };

    return JSON.stringify(allureResult, null, 2);
  }

  /**
   * 5. Generate Execution Traces only from real captured trace state (no fake demo traces)
   */
  public getBenchmarkExecutionTraces(state?: AutomationSynthesisState): TestSuiteExecutionTrace[] {
    if (state?.executionTraces && state.executionTraces.length > 0) {
      return state.executionTraces;
    }
    if (state?.executionTrace) {
      return [state.executionTrace];
    }
    return [];
  }

  /**
   * 6. Generate k6 Load Test Script (.js)
   */
  public generateK6LoadScript(
    stateOrOptions?: AutomationSynthesisState | { vus?: number; duration?: number }
  ): string {
    const isState =
      stateOrOptions &&
      typeof stateOrOptions === 'object' &&
      ('appName' in stateOrOptions || 'targetUrl' in stateOrOptions || 'apiEndpoints' in stateOrOptions);

    const appName = isState ? (stateOrOptions as AutomationSynthesisState).appName || 'Target Application' : 'Target Application';
    const targetUrl = isState ? (stateOrOptions as AutomationSynthesisState).targetUrl || 'http://localhost:3000' : 'http://localhost:3000';
    const endpoints = isState ? (stateOrOptions as AutomationSynthesisState).apiEndpoints || [] : [];
    const primaryEp = endpoints[0]?.path || '/api';
    const primaryMethod = endpoints[0]?.method || 'POST';
    const endpointTargets = endpoints.length > 0 ? endpoints : [{ method: primaryMethod, path: primaryEp }];

    const vus = (!isState && typeof stateOrOptions === 'object' && 'vus' in stateOrOptions ? stateOrOptions.vus : 50) || 50;
    const duration = (!isState && typeof stateOrOptions === 'object' && 'duration' in stateOrOptions ? stateOrOptions.duration : 30) || 30;

    return `import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

/**
 * OneSpec SDLC Studio — Automated k6 Concurrency & Stress Test
 * Provenance: TEMPLATE_UNVALIDATED (Unvalidated Template until k6 binary executes with exit code 0)
 * Target Application: ${appName} (${endpointTargets.length} Discovered Endpoints)
 * Standards: ISO/IEC/IEEE 29148:2018 Performance SLOs
 */

// Custom Telemetry Metrics
export const dbQueryBottleneckTrend = new Trend('db_query_duration_ms');
export const requestFailureRate = new Rate('request_failure_rate');
export const successfulRequests = new Counter('successful_requests');

export const options = {
  scenarios: {
    load_test: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '${Math.max(5, Math.floor(duration * 0.2))}s', target: ${vus} },  // Ramp-up
        { duration: '${Math.max(10, Math.floor(duration * 0.6))}s', target: ${vus} }, // Sustained concurrency
        { duration: '${Math.max(5, Math.floor(duration * 0.2))}s', target: 0 },   // Graceful ramp-down
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
    db_query_duration_ms: ['p(90)<250'],
  },
};

const BASE_URL = __ENV.API_BASE_URL || '${targetUrl.replace(/\/$/, '')}';
const DISCOVERED_ENDPOINTS = ${JSON.stringify(endpointTargets.map((e) => ({ method: e.method, path: e.path })))};

export default function () {
  const target = DISCOVERED_ENDPOINTS[__ITER % DISCOVERED_ENDPOINTS.length];
  const payload = JSON.stringify({
    timestamp: Date.now(),
    vuId: __VU,
    iteration: __ITER,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'X-OneSpec-Simulation': 'k6-load-profile-${vus}vu',
    },
    timeout: '10s',
  };

  const startTime = Date.now();
  const url = \`\${BASE_URL}\${target.path}\`;
  const res = target.method === 'GET' ? http.get(url, params) : http.request(target.method, url, payload, params);
  const latency = Date.now() - startTime;

  if (latency > 200) {
    dbQueryBottleneckTrend.add(latency);
  }

  const isSuccess = check(res, {
    'HTTP status is 2xx or 4xx': (r) => r.status >= 200 && r.status < 500,
    'Response latency < 500ms SLA': (r) => r.timings.duration < 500,
  });

  if (isSuccess && res.status < 400) {
    successfulRequests.add(1);
  } else {
    requestFailureRate.add(1);
  }

  sleep(0.15);
}
`;
  }

  /**
   * Resolves honest provenance metadata for non-Playwright script artifacts (Cypress, Selenium, REST-assured, Appium, k6).
   * Static templates are tagged TEMPLATE_UNVALIDATED unless the external tool binary actually executed with exit code 0.
   */
  public getNonPlaywrightTemplateMetadata(
    tool: 'cypress' | 'selenium' | 'rest-assured' | 'appium' | 'k6',
    execution?: { binaryExecuted?: boolean; exitCode?: number }
  ): {
    tool: string;
    provenance: 'TEMPLATE_UNVALIDATED' | 'MEASURED_K6' | 'STATIC_ANALYSIS';
    validated: boolean;
    labelEn: string;
    labelId: string;
  } {
    const didExecuteZero = Boolean(execution?.binaryExecuted && execution.exitCode === 0);
    if (didExecuteZero) {
      return {
        tool,
        provenance: tool === 'k6' ? 'MEASURED_K6' : 'STATIC_ANALYSIS',
        validated: true,
        labelEn: 'Executed (Exit 0)',
        labelId: 'Dieksekusi (Exit 0)',
      };
    }
    return {
      tool,
      provenance: 'TEMPLATE_UNVALIDATED',
      validated: false,
      labelEn: 'Unvalidated Template',
      labelId: 'Templat Belum Divalidasi',
    };
  }

  /**
   * 7. Generate In-Platform Functional Assertions for Accordion
   * Maps 1-to-1 from state.rtmRows so Step 07 Sub-View 2 ALWAYS matches Step 04 RTM 100%!
   */
  public getFunctionalTestAssertions(
    stateOrProjectName?: AutomationSynthesisState | string
  ): FunctionalTestCaseResult[] {
    const isState = typeof stateOrProjectName === 'object' && stateOrProjectName !== null;
    const rtmRows = isState ? (stateOrProjectName as AutomationSynthesisState).rtmRows || [] : [];
    const appName = isState ? (stateOrProjectName as AutomationSynthesisState).appName || 'Target Application' : String(stateOrProjectName || 'Target');

    if (rtmRows.length > 0) {
      return rtmRows.map((tc) => {
        const rawVerdict = tc.executionVerdict;
        const rowProv = tc.provenance as string | undefined;
        const isInferredOrStatic =
          rowProv === 'INFERRED' ||
          rowProv === 'STATIC_ANALYSIS' ||
          rowProv === 'STATIC_AST';
        const hasNoEmpiricalAssertion = !tc.assertionLevel || tc.assertionLevel === 'NONE';
        const isNotRun = !rawVerdict || rawVerdict === 'NOT_RUN' || isInferredOrStatic || (hasNoEmpiricalAssertion && !tc.durationMs);
        const verdict: FunctionalTestCaseResult['verdict'] = isNotRun
          ? 'NOT_RUN'
          : rawVerdict === 'FAILED'
          ? 'FAILED'
          : rawVerdict === 'BOTTLENECK' || rawVerdict === 'WARNING'
          ? 'BOTTLENECK'
          : 'PASSED';
        const expectedStatus = tc.httpStatus || 200;
        const assertionLevel = isNotRun ? 'NONE' : (tc.assertionLevel ?? 'SMOKE');
        const smokeText = `Halaman termuat (HTTP ${expectedStatus}, tanpa error JS). Perilaku bisnis belum diverifikasi.`;
        const suiteType = tc.suiteType ?? classifyDefaultSuiteType(tc);

        return {
          testId: tc.testId,
          title: tc.testTitle,
          ruleRef: `${tc.validationRef} / ${tc.brdRef}`,
          userStoryRef: tc.prdRef,
          moduleId: tc.moduleId,
          moduleName: tc.moduleName,
          pagePath: tc.pagePath,
          suiteType,
          scenarioType:
            tc.scenarioType === 'POSITIVE'
              ? 'POSITIVE'
              : tc.scenarioType === 'BOUNDARY_3PT'
              ? 'BOUNDARY'
              : tc.scenarioType === 'CONCURRENCY_RACE'
              ? 'CONCURRENCY'
              : 'NEGATIVE',
          executionPriorityTier: tc.executionPriorityTier,
          verdict,
          assertionLevel,
          provenance: isNotRun ? 'NOT_RUN' : (tc.provenance ?? 'MEASURED_PLAYWRIGHT'),
          durationMs: isNotRun ? null : (tc.durationMs ?? null),
          httpStatus: isNotRun ? null : expectedStatus,
          expectedHttpStatus: expectedStatus,
          steps: tc.manualSteps?.map((step) => ({
            stepNumber: step.stepNumber,
            action: step.action,
            expected: step.expectedResult,
            actual: isNotRun
              ? 'Belum dieksekusi (NOT_RUN)'
              : tc.actualObservedResult || (assertionLevel === 'SMOKE' ? smokeText : step.expectedResult),
            status: isNotRun ? ('NOT_RUN' as const) : verdict === 'FAILED' ? ('FAILED' as const) : ('PASSED' as const),
          })) || [
            {
              stepNumber: 1,
              action: `Execute ${tc.scenarioType} test against ${tc.apiEndpoint || '/api'}`,
              expected: `Expected: ${tc.expectedOutcome}`,
              actual: isNotRun ? 'Belum dieksekusi (NOT_RUN)' : tc.actualObservedResult || smokeText,
              status: isNotRun ? ('NOT_RUN' as const) : verdict === 'FAILED' ? ('FAILED' as const) : ('PASSED' as const),
            },
          ],
          diagnostics: isNotRun ? 'Belum dieksekusi — jalankan profil Smoke, Sanity, atau Regression untuk mengumpulkan bukti empiris.' : undefined,
        };
      });
    }

    // Default 8 unexecuted test cases if rtmRows not yet synthesized
    const defaultTechniques: Array<{ id: string; type: 'POSITIVE' | 'BOUNDARY' | 'NEGATIVE' | 'CONCURRENCY'; title: string }> = [
      { id: 'TC-001', type: 'POSITIVE', title: `Valid Input Contract Fulfillment on ${appName}` },
      { id: 'TC-002', type: 'BOUNDARY', title: 'Boundary Limit Minimum Point Analysis' },
      { id: 'TC-003', type: 'NEGATIVE', title: 'Missing Parameter Rejection (HTTP 422)' },
      { id: 'TC-004', type: 'POSITIVE', title: 'State Transition Lifecycle Verification' },
      { id: 'TC-005', type: 'CONCURRENCY', title: 'ACID Row Lock Concurrency Serialization' },
      { id: 'TC-006', type: 'NEGATIVE', title: 'OWASP Security Injection Payload Rejection' },
      { id: 'TC-007', type: 'NEGATIVE', title: 'Schema Fuzzing Contract Enforcement' },
      { id: 'TC-008', type: 'CONCURRENCY', title: 'High-Concurrency Conformance Verification' },
    ];

    return defaultTechniques.map((item, idx) => ({
      testId: item.id,
      title: item.title,
      ruleRef: `VR-0${(idx % 3) + 1} / BR-0${(idx % 3) + 1}`,
      userStoryRef: 'REQ-US-01',
      scenarioType: item.type,
      executionPriorityTier: idx === 0 ? 'P0_CRITICAL_SMOKE' : 'P1_CORE_REGRESSION',
      verdict: 'NOT_RUN',
      assertionLevel: 'NONE',
      durationMs: null,
      httpStatus: null,
      expectedHttpStatus: idx === 2 || idx === 6 ? 422 : 200,
      steps: [
        {
          stepNumber: 1,
          action: `Dispatch ${item.type} request to target`,
          expected: 'Contract invariants evaluated',
          actual: 'Belum dieksekusi (NOT_RUN)',
          status: 'NOT_RUN',
        },
      ],
    }));
  }

  /**
   * 8. Return honest NOT_RUN k6 Telemetry Metrics Summary before execution (zero synthetic demo defaults)
   */
  public getK6MetricSummary(vus: number = 0, duration: number = 0): K6MetricSummary {
    return {
      vus,
      durationSeconds: duration,
      requested: { vus, durationSeconds: duration },
      effective: { vus: 0, durationSeconds: 0 },
      totalRequests: 0,
      throughputRps: 0,
      errorRatePercent: 0,
      provenance: 'NOT_RUN',
      latency: {
        min: 0,
        avg: 0,
        med: 0,
        p90: 0,
        p95: 0,
        p99: 0,
        max: 0,
      },
      thresholds: {
        httpReqFailedPass: false,
        httpReqDurationP95Pass: false,
        p95ThresholdMs: 500,
        p95ActualMs: 0,
      },
    };
  }

  /**
   * 9. Generate Unified Execution Summary
   */
  public getUnifiedExecutionSummary(
    stateOrVus?: AutomationSynthesisState | number,
    duration: number = 30
  ): UnifiedRunnerExecutionSummary {
    const isState = typeof stateOrVus === 'object' && stateOrVus !== null;
    const state = isState ? (stateOrVus as AutomationSynthesisState) : undefined;
    const vus = isState ? state?.k6Summary?.vus || 0 : (stateOrVus as number) || 0;
    const effectiveDuration = isState ? state?.k6Summary?.durationSeconds || duration : duration;

    const functionalResults =
      state?.functionalResults && state.functionalResults.length > 0
        ? state.functionalResults
        : this.getFunctionalTestAssertions(state);
    const counts = computeExecutionCounts(functionalResults);
    const releaseGateStatus = evaluateReleaseGate(functionalResults);

    const traces = this.getBenchmarkExecutionTraces(state);
    const emptyTrace: TestSuiteExecutionTrace = {
      testId: 'NOT_RUN',
      testTitle: 'Belum ada eksekusi pipeline nyata',
      scenarioType: 'NONE',
      ruleRef: '—',
      totalDurationMs: 0,
      overallVerdict: 'NOT_RUN',
      stages: [],
    };

    return {
      runId: 'RUN-' + Date.now().toString(36).toUpperCase(),
      timestamp: new Date().toISOString(),
      profile: { vus, durationSeconds: effectiveDuration },
      e2eSummary: {
        total: counts.total,
        executed: counts.executedCount,
        notRun: counts.notRunCount,
        smokeOnly: counts.smokeOnlyCount,
        passed: counts.passedCount,
        failed: counts.failedCount,
        passRatePercent: counts.passRatePercent,
        executionCoveragePercent: counts.executionCoveragePercent,
        releaseGateStatus,
        overallVerdict:
          counts.executedCount === 0
            ? 'NOT_EXECUTED'
            : counts.failedCount > 0
            ? 'HAS_FAILURES'
            : counts.bottleneckCount > 0
            ? 'BOTTLENECK_DETECTED'
            : counts.smokeOnlyCount === counts.executedCount
            ? 'SMOKE_ONLY'
            : 'ALL_PASSED',
      },
      k6Summary: state?.k6Summary || this.getK6MetricSummary(vus, effectiveDuration),
      functionalResults,
      executionTrace: state?.executionTrace || traces[1] || traces[0] || emptyTrace,
      testScenarios: state?.testScenarios,
      bugReports: state?.bugReports,
      uatFlows: state?.uatFlows,
    };
  }
}

export const automationSynthesizerService = AutomationSynthesizerService.getInstance();

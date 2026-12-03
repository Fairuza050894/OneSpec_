/**
 * ONESPEC SDLC STUDIO — PLAYWRIGHT PAGE OBJECT MODEL (POM) & E2E SPEC GENERATOR (P1-01)
 * Converts a RecordedJourney into clean, typed TypeScript Page Objects + E2E specs
 * runnable by PlaywrightRealRunner with real HTTP API assertions and zero hardcoded secrets.
 */

import type {
  GeneratedPomArtifacts,
  JourneyStep,
  LocatorCandidate,
  RecordedJourney,
} from '@/types/journey';

function toSlug(input: string, fallback: string): string {
  const clean = (input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || fallback;
}

function toPascalCase(input: string, fallback: string): string {
  const words = (input || '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  const pascal = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  return /^[A-Z]/.test(pascal) ? pascal : `Module${pascal}`;
}

function toCamelCase(input: string, fallback: string): string {
  const pascal = toPascalCase(input, fallback);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function escapeSingleQuotes(value: string): string {
  return (value || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

const STRATEGY_ORDER: Record<LocatorCandidate['strategy'], number> = {
  getByTestId: 1,
  getByRole: 2,
  getByLabel: 3,
  css: 4,
};

export function selectOrderedLocatorCandidates(
  candidates: LocatorCandidate[]
): LocatorCandidate[] {
  return [...(candidates || [])]
    .filter((c) => c && typeof c.expression === 'string' && c.expression.trim().length > 0)
    .sort((a, b) => {
      const aUnique = a.uniqueCount === 1 ? 0 : 1;
      const bUnique = b.uniqueCount === 1 ? 0 : 1;
      if (aUnique !== bUnique) return aUnique - bUnique;
      return (STRATEGY_ORDER[a.strategy] ?? 9) - (STRATEGY_ORDER[b.strategy] ?? 9);
    });
}

function toMemberLocatorExpression(step: JourneyStep): string {
  const ordered = selectOrderedLocatorCandidates(step.locatorCandidates);
  const top = ordered[0];
  const fallback = ordered[1];
  const normalizeExpr = (raw: string): string => {
    const trimmed = raw.trim();
    if (trimmed.startsWith('this.page.')) return trimmed;
    if (trimmed.startsWith('page.')) return `this.${trimmed}`;
    return `this.page.locator('${escapeSingleQuotes(trimmed)}')`;
  };
  if (!top) {
    return step.primaryLocator
      ? normalizeExpr(step.primaryLocator)
      : "this.page.locator('body')";
  }
  const primaryExpr = normalizeExpr(top.expression);
  if (fallback && fallback.expression !== top.expression && fallback.uniqueCount === 1) {
    return `${primaryExpr}.or(${normalizeExpr(fallback.expression)}).first()`;
  }
  return top.uniqueCount === 1 ? primaryExpr : `${primaryExpr}.first()`;
}

function getSafeEnvVarName(step: JourneyStep): string {
  const base = (step.inputName || step.targetLabel || `STEP_${step.stepIndex}`)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `ONESPEC_TEST_${base || `INPUT_${step.stepIndex}`}`;
}

function buildStepHelperMethodName(step: JourneyStep, idx: number): string {
  const prefix =
    step.action === 'navigate'
      ? 'goto'
      : step.action === 'click'
      ? 'click'
      : step.action === 'fill'
      ? 'fill'
      : step.action === 'select'
      ? 'select'
      : step.action === 'check'
      ? 'check'
      : 'submit';
  const suffix = toPascalCase(step.targetLabel || step.inputName || step.routePath, `Step${idx + 1}`).slice(0, 28);
  return `${prefix}${suffix}Step${step.stepIndex}`;
}

function buildStepGetterName(step: JourneyStep, idx: number): string {
  const suffix = toCamelCase(step.targetLabel || step.inputName || step.routePath, `target${idx + 1}`).slice(0, 28);
  return `${suffix}Step${step.stepIndex}Locator`;
}

function emitPageObjectClass(
  className: string,
  journey: RecordedJourney,
  includeExports: boolean
): string {
  const exportPrefix = includeExports ? 'export ' : '';
  const lines: string[] = [
    `${exportPrefix}class ${className} {`,
    `  readonly page: Page;`,
    ``,
    `  constructor(page: Page) {`,
    `    this.page = page;`,
    `  }`,
    ``,
  ];

  journey.steps.forEach((step, idx) => {
    if (step.action === 'navigate') return;
    const getterName = buildStepGetterName(step, idx);
    const expr = toMemberLocatorExpression(step);
    lines.push(`  get ${getterName}(): Locator {`);
    lines.push(`    return ${expr};`);
    lines.push(`  }`);
    lines.push(``);
  });

  journey.steps.forEach((step, idx) => {
    const methodName = buildStepHelperMethodName(step, idx);
    const getterName = buildStepGetterName(step, idx);

    if (step.action === 'navigate') {
      const targetRoute = escapeSingleQuotes(step.routePath || '/');
      lines.push(`  async ${methodName}(baseUrl: string): Promise<void> {`);
      lines.push(`    const target = new URL('${targetRoute}', baseUrl).toString();`);
      lines.push(`    await this.page.goto(target, { waitUntil: 'domcontentloaded' });`);
      lines.push(`  }`);
      lines.push(``);
      return;
    }

    if (step.action === 'fill') {
      const envKey = getSafeEnvVarName(step);
      const nonSecretDefault = step.isSensitive
        ? ''
        : escapeSingleQuotes((step.inputValueMasked || 'ONESPEC_TEST_VALUE').replace(/•+/g, ''));
      const defaultExpr = step.isSensitive
        ? `process.env.${envKey} || 'ONESPEC_TEST_CREDENTIAL'`
        : `process.env.${envKey} || '${nonSecretDefault || 'ONESPEC_TEST_VALUE'}'`;
      lines.push(`  async ${methodName}(value: string = ${defaultExpr}): Promise<void> {`);
      lines.push(`    await this.${getterName}.waitFor({ state: 'visible', timeout: 8000 });`);
      lines.push(`    await this.${getterName}.fill(value);`);
      lines.push(`  }`);
      lines.push(``);
      return;
    }

    if (step.action === 'select') {
      const optVal = escapeSingleQuotes(step.selectedOptionLabel || step.inputValueMasked || '');
      lines.push(`  async ${methodName}(optionLabel: string = '${optVal}'): Promise<void> {`);
      lines.push(`    await this.${getterName}.waitFor({ state: 'visible', timeout: 8000 });`);
      if (optVal) {
        lines.push(`    await this.${getterName}.selectOption({ label: optionLabel });`);
      } else {
        lines.push(`    await this.${getterName}.selectOption({ index: 0 });`);
      }
      lines.push(`  }`);
      lines.push(``);
      return;
    }

    if (step.action === 'check') {
      lines.push(`  async ${methodName}(): Promise<void> {`);
      lines.push(`    await this.${getterName}.waitFor({ state: 'visible', timeout: 8000 });`);
      lines.push(`    await this.${getterName}.check();`);
      lines.push(`  }`);
      lines.push(``);
      return;
    }

    lines.push(`  async ${methodName}(): Promise<void> {`);
    lines.push(`    await this.${getterName}.waitFor({ state: 'visible', timeout: 8000 });`);
    lines.push(`    await this.${getterName}.click();`);
    lines.push(`  }`);
    lines.push(``);
  });

  lines.push(`  async executeFullJourney(baseUrl: string): Promise<void> {`);
  journey.steps.forEach((step, idx) => {
    const methodName = buildStepHelperMethodName(step, idx);
    if (step.action === 'navigate') {
      lines.push(`    await this.${methodName}(baseUrl);`);
    } else {
      lines.push(`    await this.${methodName}();`);
    }
  });
  lines.push(`  }`);
  lines.push(`}`);

  return lines.join('\n');
}

function emitSpecBody(
  className: string,
  journey: RecordedJourney
): string[] {
  const safeBaseUrl = escapeSingleQuotes(journey.startUrl || 'http://127.0.0.1:3000/');
  const safeTitle = escapeSingleQuotes(journey.title || journey.moduleName || 'Recorded User Journey');
  const lines: string[] = [
    `const BASE_URL = process.env.ONESPEC_TARGET_URL || '${safeBaseUrl}';`,
    ``,
    `test.describe('${safeTitle}', () => {`,
    `  test('[${escapeSingleQuotes(journey.journeyId)}] Replays recorded journey with live API assertions', async ({ page }) => {`,
    `    const uncaughtErrors: string[] = [];`,
    `    page.on('pageerror', (err) => uncaughtErrors.push(err.message));`,
    `    const pom = new ${className}(page);`,
  ];

  if (journey.steps.length === 0) {
    lines.push(`    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });`);
    lines.push(`    await expect(page.locator('body')).toBeVisible();`);
  } else {
    const firstIsNav = journey.steps[0]?.action === 'navigate';
    if (!firstIsNav) {
      lines.push(`    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });`);
    }

    journey.steps.forEach((step, idx) => {
      const methodName = buildStepHelperMethodName(step, idx);
      const stepApis = (step.triggeredApis || []).slice(0, 3);
      stepApis.forEach((api, apiIdx) => {
        const safePath = escapeSingleQuotes(api.path || '/');
        const safeMethod = escapeSingleQuotes((api.method || 'GET').toUpperCase());
        lines.push(
          `    const apiPromise_${step.stepIndex}_${apiIdx} = page.waitForResponse((res) => res.url().includes('${safePath}') && res.request().method() === '${safeMethod}', { timeout: 10000 });`
        );
      });

      if (step.action === 'navigate') {
        lines.push(`    await pom.${methodName}(BASE_URL);`);
        lines.push(`    await expect(page.locator('body')).toBeVisible();`);
      } else {
        const getterName = buildStepGetterName(step, idx);
        lines.push(`    await expect(pom.${getterName}).toBeVisible({ timeout: 8000 });`);
        lines.push(`    await pom.${methodName}();`);
      }

      stepApis.forEach((api, apiIdx) => {
        const varName = `apiRes_${step.stepIndex}_${apiIdx}`;
        lines.push(`    const ${varName} = await apiPromise_${step.stepIndex}_${apiIdx};`);
        if (api.status >= 200 && api.status < 300) {
          lines.push(`    expect(${varName}.status()).toBeGreaterThanOrEqual(200);`);
          lines.push(`    expect(${varName}.status()).toBeLessThan(300);`);
        } else if (api.status >= 400) {
          lines.push(`    expect(${varName}.status()).toBe(${api.status});`);
        } else {
          lines.push(`    expect(${varName}.status()).toBeLessThan(400);`);
        }
      });
    });
  }

  lines.push(`    expect(uncaughtErrors).toHaveLength(0);`);
  lines.push(`  });`);
  lines.push(`});`);
  return lines;
}

export function generatePlaywrightPomFromJourney(
  journey: RecordedJourney
): GeneratedPomArtifacts {
  const moduleSlug = toSlug(journey.moduleName || journey.title, 'recorded-module');
  const journeySlug = toSlug(journey.title || journey.journeyId, 'recorded-journey');
  const className = `${toPascalCase(journey.moduleName || journey.title, 'RecordedModule')}Page`;

  const pageObjectPath = `pages/${moduleSlug}.page.ts`;
  const specPath = `tests/${journeySlug}.spec.ts`;

  const pageObjectHeader = [
    `import type { Page, Locator } from '@playwright/test';`,
    ``,
    `/**`,
    ` * Auto-generated Playwright Page Object Model from RecordedJourney ${journey.journeyId}`,
    ` * Module: ${journey.moduleName} (${journey.startUrl})`,
    ` */`,
  ].join('\n');

  const pageObjectCode = `${pageObjectHeader}\n${emitPageObjectClass(className, journey, true)}\n`;

  const specLines = [
    `import { test, expect } from '@playwright/test';`,
    `import { ${className} } from '../pages/${moduleSlug}.page';`,
    ``,
    ...emitSpecBody(className, journey),
  ];
  const specCode = `${specLines.join('\n')}\n`;

  const combinedLines = [
    `import { test, expect, type Page, type Locator } from '@playwright/test';`,
    ``,
    emitPageObjectClass(className, journey, false),
    ``,
    ...emitSpecBody(className, journey),
  ];
  const combinedRunnableSpec = `${combinedLines.join('\n')}\n`;

  return {
    moduleSlug,
    journeySlug,
    className,
    pageObjectPath,
    pageObjectCode,
    specPath,
    specCode,
    combinedRunnableSpec,
  };
}

export interface GeneratedPomFileEntry {
  fileName: string;
  filePath: string;
  moduleName: string;
  className: string;
  routePath: string;
  source: 'RECORDED_JOURNEY' | 'DISCOVERED_MODULE';
  code: string;
}

/**
 * Generates typed Playwright Page Object Model (.page.ts) files across all discovered
 * modules (plus any recorded interactive journeys) for display & export in Step 07.
 */
export function generatePomFilesFromCompiledState(state?: {
  appName?: string;
  targetUrl?: string;
  recordedJourneys?: RecordedJourney[];
  discoveredFeatureModules?: Array<{
    moduleId?: string;
    moduleName: string;
    routePath: string;
    interactiveButtons?: string[];
    inputFields?: string[];
    searchFilterSelectors?: string[];
    tableColumns?: string[];
    screenControlsCatalog?: Array<{ controlName?: string; cssSelector?: string }>;
  }>;
  discoveredModules?: Array<{ moduleName: string; pagePath: string }>;
  rtmRows?: Array<{
    moduleId?: string;
    moduleName?: string;
    pagePath?: string;
    selfHealingLocatorChain?: string[];
  }>;
}): GeneratedPomFileEntry[] {
  const results: GeneratedPomFileEntry[] = [];
  const seenPaths = new Set<string>();
  const baseUrl = (state?.targetUrl || 'http://127.0.0.1:3000').replace(/\/$/, '');

  // 1. Prioritize recorded journeys first (highest empirical locator fidelity)
  for (const journey of state?.recordedJourneys || []) {
    const pom = generatePlaywrightPomFromJourney(journey);
    if (seenPaths.has(pom.pageObjectPath)) continue;
    seenPaths.add(pom.pageObjectPath);
    results.push({
      fileName: pom.pageObjectPath.replace(/^pages\//, ''),
      filePath: pom.pageObjectPath,
      moduleName: journey.moduleName || journey.title,
      className: pom.className,
      routePath: journey.startUrl || '/',
      source: 'RECORDED_JOURNEY',
      code: pom.pageObjectCode,
    });
  }

  // 2. Merge all discovered feature modules, crawler modules, and RTM module entries
  const mergedModules: Array<{
    moduleName: string;
    routePath: string;
    selectors: Array<{ prop: string; selector: string }>;
  }> = [];
  const seenModKey = new Set<string>();

  for (const mod of state?.discoveredFeatureModules || []) {
    const route = mod.routePath || '/';
    const key = `${mod.moduleName.toLowerCase()}::${route}`;
    if (seenModKey.has(key)) continue;
    seenModKey.add(key);

    const selectors: Array<{ prop: string; selector: string }> = [];
    const usedProps = new Set<string>();
    const addSel = (rawName: string, selector: string) => {
      let prop = toCamelCase(rawName, `element${selectors.length + 1}`);
      if (usedProps.has(prop)) prop = `${prop}_${selectors.length + 1}`;
      usedProps.add(prop);
      selectors.push({ prop, selector });
    };

    (Array.isArray(mod.searchFilterSelectors) ? mod.searchFilterSelectors : []).slice(0, 4).forEach((sel, idx) => {
      if (typeof sel === 'string') addSel(`searchFilter${idx + 1}`, sel);
    });
    (Array.isArray(mod.screenControlsCatalog) ? mod.screenControlsCatalog : []).slice(0, 8).forEach((ctrl, idx) => {
      if (ctrl?.cssSelector) {
        addSel(ctrl.controlName || `control${idx + 1}`, ctrl.cssSelector);
      }
    });
    (Array.isArray(mod.interactiveButtons) ? mod.interactiveButtons : []).slice(0, 6).forEach((btnText) => {
      if (typeof btnText === 'string' && btnText.trim().length > 0 && btnText.length <= 40) {
        addSel(`${btnText}Btn`, `button:has-text("${escapeSingleQuotes(btnText.trim())}")`);
      }
    });

    mergedModules.push({ moduleName: mod.moduleName, routePath: route, selectors });
  }

  for (const cm of state?.discoveredModules || []) {
    const route = cm.pagePath || '/';
    const key = `${cm.moduleName.toLowerCase()}::${route}`;
    if (seenModKey.has(key)) continue;
    seenModKey.add(key);
    mergedModules.push({ moduleName: cm.moduleName, routePath: route, selectors: [] });
  }

  for (const row of state?.rtmRows || []) {
    if (!row.moduleName) continue;
    const route = row.pagePath || '/';
    const key = `${row.moduleName.toLowerCase()}::${route}`;
    if (seenModKey.has(key)) continue;
    seenModKey.add(key);
    const selectors = (Array.isArray(row.selfHealingLocatorChain) ? row.selfHealingLocatorChain : [])
      .slice(0, 3)
      .map((sel, idx) => ({ prop: `locator${idx + 1}`, selector: sel }));
    mergedModules.push({ moduleName: row.moduleName, routePath: route, selectors });
  }

  for (const mod of mergedModules) {
    const slug = toSlug(mod.moduleName || mod.routePath, 'module');
    const filePath = `pages/${slug}.page.ts`;
    if (seenPaths.has(filePath)) continue;
    seenPaths.add(filePath);

    const className = `${toPascalCase(mod.moduleName || mod.routePath, 'Module')}Page`;
    const fullUrl = mod.routePath.startsWith('http')
      ? mod.routePath
      : `${baseUrl}${mod.routePath.startsWith('/') ? mod.routePath : `/${mod.routePath}`}`;

    const locatorGetters =
      mod.selectors.length > 0
        ? mod.selectors.map(
            (s) => `  get ${s.prop}(): Locator {\n    return this.page.locator('${escapeSingleQuotes(s.selector)}').first();\n  }`
          )
        : [
            `  get mainContainer(): Locator {\n    return this.page.locator('main, [role="main"], body').first();\n  }`,
          ];

    const code = [
      `import type { Page, Locator } from '@playwright/test';`,
      ``,
      `/**`,
      ` * Auto-generated Playwright Page Object Model`,
      ` * Module: ${mod.moduleName} (${mod.routePath})`,
      ` */`,
      `export class ${className} {`,
      `  readonly page: Page;`,
      ``,
      `  constructor(page: Page) {`,
      `    this.page = page;`,
      `  }`,
      ``,
      ...locatorGetters,
      ``,
      `  async goto(baseUrl: string = '${escapeSingleQuotes(baseUrl)}'): Promise<void> {`,
      `    await this.page.goto(\`\${baseUrl.replace(/\\/$/, '')}${escapeSingleQuotes(mod.routePath.startsWith('/') ? mod.routePath : `/${mod.routePath}`)}\`, { waitUntil: 'domcontentloaded' });`,
      `  }`,
      ``,
      `  async verifyLoaded(): Promise<boolean> {`,
      `    await this.page.locator('body').waitFor({ state: 'visible', timeout: 8000 });`,
      `    return this.page.url().includes('${escapeSingleQuotes(mod.routePath || fullUrl)}');`,
      `  }`,
      `}`,
      ``,
    ].join('\n');

    results.push({
      fileName: `${slug}.page.ts`,
      filePath,
      moduleName: mod.moduleName,
      className,
      routePath: mod.routePath,
      source: 'DISCOVERED_MODULE',
      code,
    });
  }

  return results;
}

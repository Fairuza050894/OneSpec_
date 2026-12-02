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

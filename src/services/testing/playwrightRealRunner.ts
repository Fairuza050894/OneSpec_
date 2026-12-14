/**
 * ONESPEC SDLC STUDIO — REAL PLAYWRIGHT E2E EXECUTOR
 * 
 * Standards & Guidelines:
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & Traceability)
 * - ISO/IEC/IEEE 29119-5:2016 (Keyword-Driven & Automated Testing)
 * - Single Source of Truth: Canonical System IR
 * 
 * Features:
 * - Generates temporary executable .spec.ts suites leveraging verified locators from SystemIR.
 * - Spawns authentic Playwright test processes: `npx playwright test <spec> --reporter=json --trace=retain-on-failure`.
 * - Parses raw Playwright JSON reports into high-integrity RTM records with real durations, error stacks,
 *   trace.zip paths, failure screenshots, and strict `EMPIRICAL_PLAYWRIGHT` provenance.
 * - Provides dry-run / script-only execution mode for offline local repositories or air-gapped sandboxes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import type { SystemIR } from '@/types/systemIr';
import { sanitizeRuntimeErrorMessage } from '../crawler/browserLauncher';
import { widgetBehaviorRunner, type WidgetBehaviorSuiteReport } from './widgetBehaviorRunner';

export interface PlaywrightParsedRtmResult {
  testId: string;
  testTitle: string;
  verdict: 'PASSED' | 'FAILED' | 'SKIPPED';
  durationMs: number;
  provenance: 'EMPIRICAL_PLAYWRIGHT';
  errorStack?: string;
  traceZipPath?: string;
  failureScreenshotPath?: string;
  retry?: number;
  flaky?: boolean;
  workerIndex?: number;
  moduleId?: string;
  targetPath?: string;
}

export interface LocatorVerificationEntry {
  moduleId: string;
  controlId: string;
  selector: string;
  verified: boolean;
  source: string;
}

export interface PlaywrightExecutionReport {
  status: 'EXECUTED' | 'DRY_RUN' | 'FAILED';
  specFilePath?: string;
  artifactDir?: string;
  specCode: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  totalDurationMs: number;
  rtmResults: PlaywrightParsedRtmResult[];
  locatorVerifications?: LocatorVerificationEntry[];
  widgetBehaviorReport?: WidgetBehaviorSuiteReport;
  rawJsonOutput?: Record<string, unknown>;
  errorMessage?: string;
  executedAt: string;
}

export function extractLocatorVerifications(systemIr?: SystemIR): LocatorVerificationEntry[] {
  const out: LocatorVerificationEntry[] = [];
  for (const mod of systemIr?.modules || []) {
    for (const ctrl of mod.primaryControls || []) {
      const rec = ctrl as unknown as { verified?: boolean; source?: string };
      out.push({
        moduleId: mod.moduleId,
        controlId: ctrl.controlId,
        selector: ctrl.stableSelector || ctrl.selector,
        verified: typeof rec.verified === 'boolean' ? rec.verified : Boolean(ctrl.stableSelector),
        source: rec.source || 'SYSTEM_IR_DISCOVERY',
      });
    }
  }
  return out;
}

export interface PlaywrightRunnerOptions {
  targetUrl?: string;
  systemIr?: SystemIR;
  specCodeOverride?: string;
  dryRun?: boolean;
  verifyWidgets?: boolean;
  timeoutMs?: number;
  tempDir?: string;
  execCommandFn?: (
    command: string,
    args: string[],
    options: { timeout?: number; maxBuffer?: number; cwd?: string }
  ) => Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

/**
 * 1. Synthesize Verified Playwright Test Suite (.spec.ts) from SystemIR
 */
export function synthesizeVerifiedPlaywrightSpec(systemIr?: SystemIR, baseUrl?: string): string {
  const cleanBase = (baseUrl || 'http://localhost:3000').replace(/\/$/, '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const lines: string[] = [
    `/**`,
    ` * OneSpec SDLC Studio — Generated Playwright Empirical E2E Suite`,
    ` * Locators: dipilih dari SystemIR; status verifikasi per locator tercantum di laporan.`,
    ` */`,
    `import { test, expect } from 'playwright/test';`,
    ``,
    `const BASE_URL = process.env.ONESPEC_BASE_URL || '${cleanBase}';`,
    ``,
  ];

  const modules = systemIr?.modules || [];

  for (const mod of modules) {
    const safeTitle = (mod.name || mod.moduleId).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    lines.push(`test.describe('Module [${mod.moduleId}]: ${safeTitle}', () => {`);

    // 1. Navigation & Render
    lines.push(`  test('[${mod.moduleId}-TC-01] Render module canvas & verify zero uncaught exceptions', async ({ page }) => {`);
    lines.push(`    const uncaughtErrors: string[] = [];`);
    lines.push(`    page.on('pageerror', (err) => uncaughtErrors.push(err.message));`);
    lines.push(`    const response = await page.goto(BASE_URL + '${mod.routePath.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}', { waitUntil: 'domcontentloaded' });`);
    lines.push(`    expect(response, 'Navigation response must be received').not.toBeNull();`);
    lines.push(`    expect(response!.status()).toBeGreaterThanOrEqual(200);`);
    lines.push(`    expect(response!.status()).toBeLessThan(400);`);
    lines.push(`    await expect(page.locator('body')).toBeVisible();`);
    lines.push(`    expect(uncaughtErrors).toHaveLength(0);`);
    lines.push(`  });`);
    lines.push(``);

    // 2. Primary Controls (per-locator verification status tracked in report)
    if (mod.primaryControls && mod.primaryControls.length > 0) {
      mod.primaryControls.slice(0, 5).forEach((ctrl, idx) => {
        const safeSel = (ctrl.stableSelector || ctrl.selector).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const safeLabel = (ctrl.label || ctrl.controlId).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const tcId = `${mod.moduleId}-TC-${String(idx + 2).padStart(2, '0')}`;
        lines.push(`  test('[${tcId}] Verify primary control locator: ${safeLabel}', async ({ page }) => {`);
        lines.push(`    await page.goto(BASE_URL + '${mod.routePath.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}', { waitUntil: 'domcontentloaded' });`);
        lines.push(`    const targetLocator = page.locator('${safeSel}').first();`);
        lines.push(`    await expect(targetLocator).toBeAttached({ timeout: 5000 });`);
        lines.push(`  });`);
        lines.push(``);
      });
    }

    // 3. SubStates (Tabs, Drawers, Modals — strict trigger + state assertion)
    if (mod.subStates && mod.subStates.length > 0) {
      mod.subStates.slice(0, 3).forEach((sub, sIdx) => {
        const safeSubSel = sub.triggerSelector.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const tcId = `${mod.moduleId}-SUB-${String(sIdx + 1).padStart(2, '0')}`;
        const associatedCtrl = sub.associatedControls?.[0]
          ? mod.primaryControls?.find((c) => c.controlId === sub.associatedControls[0])
          : undefined;
        const postClickSelector = associatedCtrl
          ? (associatedCtrl.stableSelector || associatedCtrl.selector).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
          : sub.type === 'MODAL'
          ? '[role="dialog"], [aria-modal="true"], .modal'
          : sub.type === 'DRAWER'
          ? '[role="dialog"], aside, .drawer, [data-state="open"]'
          : '[role="tabpanel"], [aria-expanded="true"], [data-state="active"], [data-state="open"]';
        lines.push(`  test('[${tcId}] Verify sub-state surface: ${sub.type}', async ({ page }) => {`);
        lines.push(`    const uncaughtErrors: string[] = [];`);
        lines.push(`    page.on('pageerror', (err) => uncaughtErrors.push(err.message));`);
        lines.push(`    await page.goto(BASE_URL + '${mod.routePath.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}', { waitUntil: 'domcontentloaded' });`);
        lines.push(`    const trigger = page.locator('${safeSubSel}').first();`);
        lines.push(`    await expect(trigger).toBeVisible({ timeout: 5000 });`);
        lines.push(`    await trigger.click();`);
        lines.push(`    await expect(page.locator('${postClickSelector}').first()).toBeVisible({ timeout: 5000 });`);
        lines.push(`    expect(uncaughtErrors).toHaveLength(0);`);
        lines.push(`  });`);
        lines.push(``);
      });
    }

    // 4. Associated Endpoints (strict — throws on request failure, asserts contract status, content-type, schema)
    const endpoints = systemIr?.endpoints?.filter((ep) => ep.path.startsWith(mod.routePath) || ep.triggerControlId) || [];
    if (endpoints.length > 0) {
      endpoints.filter((ep) => ['GET', 'HEAD', 'OPTIONS'].includes(ep.method)).slice(0, 3).forEach((ep, epIdx) => {
        const method = ep.method.toLowerCase();
        const safePath = ep.path.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const tcId = `${mod.moduleId}-API-${String(epIdx + 1).padStart(2, '0')}`;
        const observedCodes = Array.isArray(ep.statusCodes) ? ep.statusCodes.filter((c) => Number.isFinite(c)) : [];
        const expectedCodes = ep.authRequired
          ? Array.from(new Set([...(observedCodes.length > 0 ? observedCodes : [200]), 401, 403]))
          : observedCodes;
        const schemaProps =
          ep.responseSchema &&
          typeof ep.responseSchema === 'object' &&
          'properties' in ep.responseSchema &&
          ep.responseSchema.properties &&
          typeof ep.responseSchema.properties === 'object'
            ? Object.keys(ep.responseSchema.properties as Record<string, unknown>).slice(0, 10)
            : [];

        lines.push(`  test('[${tcId}] Verify triggered API contract (${ep.method} ${ep.path})', async ({ request }) => {`);
        lines.push(`    const res = await request.${method}(BASE_URL + '${safePath}');`);
        if (expectedCodes.length > 0) {
          lines.push(`    expect(${JSON.stringify(expectedCodes)}).toContain(res.status());`);
        } else {
          lines.push(`    expect(res.status()).toBeGreaterThanOrEqual(200);`);
          lines.push(`    expect(res.status()).toBeLessThan(300);`);
        }
        lines.push(`    const contentType = (res.headers()['content-type'] || '').toLowerCase();`);
        lines.push(`    expect(contentType.length).toBeGreaterThan(0);`);
        if (schemaProps.length > 0 || ep.responseSchema) {
          lines.push(`    if (res.status() >= 200 && res.status() < 300) {`);
          lines.push(`      expect(contentType).toContain('application/json');`);
          lines.push(`      const payload = await res.json();`);
          lines.push(`      expect(payload).not.toBeNull();`);
          if (schemaProps.length > 0) {
            lines.push(`      if (typeof payload === 'object' && !Array.isArray(payload)) {`);
            for (const key of schemaProps) {
              lines.push(`        expect(Object.prototype.hasOwnProperty.call(payload, '${key.replace(/'/g, "\\'")}')).toBe(true);`);
            }
            lines.push(`      }`);
          }
          lines.push(`    }`);
        }
        lines.push(`  });`);
        lines.push(``);
      });
    }

    lines.push(`});`);
    lines.push(``);
  }

  return lines.join('\n');
}

/**
 * 2. Parse Raw Playwright JSON Reporter Output
 */
export function parsePlaywrightJsonOutput(rawJson: unknown): PlaywrightParsedRtmResult[] {
  if (!rawJson || typeof rawJson !== 'object') return [];

  const json = rawJson as {
    suites?: Array<{
      title?: string;
      specs?: Array<{
        title?: string;
        tests?: Array<{
          results?: Array<{
            status?: string;
            retry?: number;
            workerIndex?: number;
            duration?: number;
            errors?: Array<{ stack?: string; message?: string }>;
            error?: { stack?: string; message?: string };
            attachments?: Array<{ name?: string; path?: string; contentType?: string }>;
          }>;
        }>;
      }>;
      suites?: Array<unknown>;
    }>;
  };

  const results: PlaywrightParsedRtmResult[] = [];
  let seqId = 1;

  function traverseSuites(suites: Array<any>) {
    for (const suite of suites) {
        if (Array.isArray(suite.suites) && suite.suites.length > 0) {
        traverseSuites(suite.suites);
      }

      if (!Array.isArray(suite.specs)) continue;

      for (const spec of suite.specs) {
        const specTitle = spec.title || `Test Case ${seqId}`;
        const idMatch = specTitle.match(/\[([A-Z0-9_-]+)\]/);
        const testId = idMatch ? idMatch[1] : `TC-PW-${String(seqId).padStart(2, '0')}`;
        const modMatch = specTitle.match(/\[(MOD-[A-Z0-9_-]+)/);
        const moduleId = modMatch ? modMatch[1] : undefined;

        seqId += 1;

        if (!Array.isArray(spec.tests) || spec.tests.length === 0) {
          results.push({
            testId,
            testTitle: specTitle,
            verdict: 'SKIPPED',
            durationMs: 0,
            provenance: 'EMPIRICAL_PLAYWRIGHT',
            moduleId,
          });
          continue;
        }

        for (const test of spec.tests) {
          const testResults = Array.isArray(test.results) && test.results.length > 0
            ? [[...test.results].sort((a, b) => (a.retry ?? -1) - (b.retry ?? -1)).at(-1)!]
            : [{ status: 'skipped', duration: 0 }];

          for (const res of testResults) {
            let verdict: 'PASSED' | 'FAILED' | 'SKIPPED' = 'FAILED';
            if (res.status === 'passed') verdict = 'PASSED';
            else if (res.status === 'skipped') verdict = 'SKIPPED';

            const durationMs = typeof res.duration === 'number' ? Math.round(res.duration) : 0;
            const rawErrorStack = res.errors?.[0]?.stack || res.errors?.[0]?.message || res.error?.stack || res.error?.message;
            const errorStack = rawErrorStack ? sanitizeRuntimeErrorMessage(rawErrorStack) : undefined;

            let traceZipPath: string | undefined;
            let failureScreenshotPath: string | undefined;

            if (Array.isArray(res.attachments)) {
              for (const att of res.attachments) {
                if (att.name === 'trace' && att.path) {
                  traceZipPath = att.path;
                } else if (
                  (att.name === 'screenshot' || att.contentType?.startsWith('image/')) &&
                  att.path
                ) {
                  failureScreenshotPath = att.path;
                }
              }
            }

            results.push({
              testId,
              testTitle: specTitle,
              verdict,
              durationMs,
              provenance: 'EMPIRICAL_PLAYWRIGHT',
              errorStack,
              traceZipPath,
              failureScreenshotPath,
              moduleId,
              retry: res.retry,
              flaky: verdict === 'PASSED' && (res.retry ?? 0) > 0,
              workerIndex: res.workerIndex,
            });
          }
        }
      }
    }
  }

  if (Array.isArray(json.suites)) {
    traverseSuites(json.suites);
  }

  return results;
}

/**
 * Default child_process execution adapter
 */
function defaultExecCommand(
  command: string,
  args: string[],
  options: { timeout?: number; maxBuffer?: number; cwd?: string }
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve) => {
    execFile(command, args, options, (err, stdout, stderr) => {
      const exitCode = err && typeof (err as any).code === 'number' ? (err as any).code : err ? 1 : 0;
      resolve({
        stdout: typeof stdout === 'string' ? stdout : '',
        stderr: typeof stderr === 'string' ? stderr : '',
        exitCode,
      });
    });
  });
}

/**
 * 3. Real Playwright Runner Implementation
 */
export class PlaywrightRealRunner {
  private static instance: PlaywrightRealRunner;

  private constructor() {}

  public static getInstance(): PlaywrightRealRunner {
    if (!PlaywrightRealRunner.instance) {
      PlaywrightRealRunner.instance = new PlaywrightRealRunner();
    }
    return PlaywrightRealRunner.instance;
  }

  /**
   * Execute real Playwright tests against target application
   */
  public async executePlaywrightSuite(options: PlaywrightRunnerOptions): Promise<PlaywrightExecutionReport> {
    const executedAt = new Date().toISOString();
    const specCode = options.specCodeOverride || synthesizeVerifiedPlaywrightSpec(options.systemIr, options.targetUrl);

    // -------------------------------------------------------------------------
    // DRY RUN / OFFLINE SCRIPT-ONLY MODE
    // -------------------------------------------------------------------------
    if (options.dryRun) {
      return {
        status: 'DRY_RUN',
        specCode,
        totalTests: 0,
        passedTests: 0,
        failedTests: 0,
        skippedTests: 0,
        totalDurationMs: 0,
        rtmResults: [],
        executedAt,
      };
    }

    // -------------------------------------------------------------------------
    // REAL PLAYWRIGHT EXECUTION
    // -------------------------------------------------------------------------
    const tempDirectory = options.tempDir || path.join(process.cwd(), '.onespec-temp');
    if (!fs.existsSync(tempDirectory)) {
      fs.mkdirSync(tempDirectory, { recursive: true });
    }

    const tempSpecName = `onespec-e2e-${Date.now()}.spec.ts`;
    const tempSpecPath = path.join(tempDirectory, tempSpecName);
    const tempConfigPath = path.join(tempDirectory, `playwright.temp.${Date.now()}.config.mjs`);
    const artifactDir = path.join(tempDirectory, `results-${path.basename(tempSpecName, '.spec.ts')}`);
    const execFn = options.execCommandFn || defaultExecCommand;
    const localPlaywrightBin = path.join(process.cwd(), 'node_modules', '.bin', 'playwright');
    const useLocalBin = !options.execCommandFn && fs.existsSync(localPlaywrightBin);
    const timeoutMs = options.timeoutMs || 45000;

    try {
      fs.writeFileSync(tempSpecPath, specCode, 'utf8');
      fs.writeFileSync(
        tempConfigPath,
        [
          `export default {`,
          `  testDir: ${JSON.stringify(tempDirectory)},`,
          `  testMatch: [${JSON.stringify(tempSpecName)}],`,
            `  timeout: ${timeoutMs},`,
            `  retries: 0,`,
            `  workers: 1,`,
            `  reporter: 'json',`,
            `  outputDir: ${JSON.stringify(artifactDir)},`,
            `  preserveOutput: 'always',`,
            `  use: { headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure', launchOptions: { args: ['--no-sandbox', '--disable-setuid-sandbox'] } },`,
          `};`,
        ].join('\n'),
        'utf8'
      );

      const args = useLocalBin
        ? [
            'test',
            `--config=${tempConfigPath}`,
          ]
        : [
            'playwright',
            'test',
            tempSpecPath,
            `--config=${tempConfigPath}`,
          ];

      const { stdout, stderr, exitCode } = await execFn(useLocalBin ? localPlaywrightBin : 'npx', args, {
        timeout: timeoutMs,
        maxBuffer: 20 * 1024 * 1024,
        cwd: process.cwd(),
      });

      let parsedJson: Record<string, unknown> | null = null;
      try {
        const jsonStart = stdout.indexOf('{');
        const jsonEnd = stdout.lastIndexOf('}');
        if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
          parsedJson = JSON.parse(stdout.slice(jsonStart, jsonEnd + 1));
        }
      } catch {
        parsedJson = null;
      }

      if (parsedJson) {
        const rtmResults = parsePlaywrightJsonOutput(parsedJson);
        let widgetBehaviorReport: WidgetBehaviorSuiteReport | undefined;
        if (options.verifyWidgets && options.targetUrl) {
          const widgetRoutes = (options.systemIr?.modules || []).map((m) => m.routePath).filter(Boolean);
          widgetBehaviorReport = await widgetBehaviorRunner.runWidgetBehaviorSuite({
            targetUrl: options.targetUrl,
            routes: widgetRoutes.length > 0 ? widgetRoutes : ['/'],
            timeoutMs,
          });
          for (const chk of widgetBehaviorReport.checks) {
            rtmResults.push({
              testId: chk.checkId,
              testTitle: chk.title,
              verdict: chk.verdict === 'NOT_RUN' ? 'SKIPPED' : chk.verdict,
              durationMs: chk.durationMs,
              provenance: 'EMPIRICAL_PLAYWRIGHT',
              errorStack: chk.errorReason,
              targetPath: chk.routePath,
            });
          }
        }
        const passedTests = rtmResults.filter((r) => r.verdict === 'PASSED').length;
        const failedTests = rtmResults.filter((r) => r.verdict === 'FAILED').length;
        const skippedTests = rtmResults.filter((r) => r.verdict === 'SKIPPED').length;
        const totalDurationMs = rtmResults.reduce((acc, r) => acc + r.durationMs, 0);

        fs.mkdirSync(artifactDir, { recursive: true });
        fs.writeFileSync(path.join(artifactDir, 'generated.spec.ts'), specCode, 'utf8');
        fs.writeFileSync(path.join(artifactDir, 'playwright-report.json'), JSON.stringify(parsedJson, null, 2), 'utf8');
        fs.writeFileSync(path.join(artifactDir, 'process.log'), [stdout, stderr].filter(Boolean).join('\n'), 'utf8');
        return {
          status: rtmResults.length > 0 && failedTests === 0 && skippedTests === 0 && exitCode === 0 ? 'EXECUTED' : 'FAILED',
          specFilePath: tempSpecPath,
          artifactDir,
          specCode,
          totalTests: rtmResults.length,
          passedTests,
          failedTests,
          skippedTests,
          totalDurationMs,
          rtmResults,
          widgetBehaviorReport,
          rawJsonOutput: parsedJson,
          errorMessage: rtmResults.length === 0
            ? 'Playwright completed without discovering tests; no execution evidence was produced.'
            : failedTests > 0 ? `Playwright reported ${failedTests} failed test(s).`
            : skippedTests > 0 ? `Playwright skipped ${skippedTests} test(s); run is not a clean pass.`
            : exitCode !== 0 ? `Playwright exited with code ${exitCode}.`
            : undefined,
          executedAt,
        };
      }

      // If JSON output was not captured (e.g. process failure)
      fs.mkdirSync(artifactDir, { recursive: true });
      fs.writeFileSync(path.join(artifactDir, 'generated.spec.ts'), specCode, 'utf8');
      fs.writeFileSync(path.join(artifactDir, 'process.log'), [stdout, stderr].filter(Boolean).join('\n'), 'utf8');
      return {
        status: 'FAILED',
        specFilePath: tempSpecPath,
        artifactDir,
        specCode,
        totalTests: 0,
        passedTests: 0,
        failedTests: 0,
        skippedTests: 0,
        totalDurationMs: 0,
        rtmResults: [],
        errorMessage: sanitizeRuntimeErrorMessage(stderr || stdout || 'Failed to capture Playwright JSON reporter output'),
        executedAt,
      };
    } catch (error) {
      fs.mkdirSync(artifactDir, { recursive: true });
      fs.writeFileSync(path.join(artifactDir, 'generated.spec.ts'), specCode, 'utf8');
      fs.writeFileSync(
        path.join(artifactDir, 'process.log'),
        sanitizeRuntimeErrorMessage(error instanceof Error ? error.stack || error.message : String(error)),
        'utf8'
      );
      return {
        status: 'FAILED',
        specFilePath: tempSpecPath,
        artifactDir,
        specCode,
        totalTests: 0,
        passedTests: 0,
        failedTests: 0,
        skippedTests: 0,
        totalDurationMs: 0,
        rtmResults: [],
        errorMessage: sanitizeRuntimeErrorMessage(error instanceof Error ? error.message : String(error)),
        executedAt,
      };
    } finally {
      // Clean up temporary spec & config files
      try {
        if (fs.existsSync(artifactDir)) {
          fs.writeFileSync(path.join(artifactDir, 'generated.spec.ts'), specCode, 'utf8');
        }
        if (fs.existsSync(tempSpecPath)) {
          fs.unlinkSync(tempSpecPath);
        }
        if (fs.existsSync(tempConfigPath)) {
          fs.unlinkSync(tempConfigPath);
        }
        // Remove tempDirectory if empty
        const remaining = fs.readdirSync(tempDirectory);
        if (remaining.length === 0) {
          fs.rmdirSync(tempDirectory);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export const playwrightRealRunner = PlaywrightRealRunner.getInstance();

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { FeatureModuleSurface } from '@/types/sdlc';
import type { Provenance } from '@/types/provenance';

const execFileAsync = promisify(execFile);

export type MobileOracleCheckId =
  | 'MOBILE_VIEWPORT_META'
  | 'ZERO_HORIZONTAL_OVERFLOW'
  | 'WCAG_TAP_TARGETS'
  | 'TOUCH_INTERACTION';

export interface MobileTouchCheckResult {
  checkId: MobileOracleCheckId;
  verdict: 'PASSED' | 'FAILED' | 'NOT_RUN';
  evidence: string;
}

export interface MobileTouchSuiteReport {
  provenance: Provenance;
  deviceProfile: string;
  viewport: { width: number; height: number };
  targetUrl: string;
  passedCount: number;
  failedCount: number;
  checks: MobileTouchCheckResult[];
  overallVerdict: 'PASSED' | 'FAILED' | 'NOT_RUN';
}

export interface MaestroFlowSynthesisResult {
  appId: string;
  yamlContent: string;
  validation: 'SYNTAX_OK' | 'SYNTAX_FAILED';
  validationErrors: string[];
  stepCount: number;
}

export interface ExternalPlatformExecResult {
  tool: 'maestro' | 'electron';
  status: 'EXECUTED_OK' | 'EXECUTED_FAILED' | 'TOOL_NOT_INSTALLED' | 'NOT_RUN';
  provenance: Provenance;
  exitCode: number | null;
  stdoutExcerpt: string;
  stderrExcerpt: string;
  installHint?: string;
}

const ALLOWED_MAESTRO_COMMANDS = new Set([
  'launchApp',
  'assertVisible',
  'assertNotVisible',
  'tapOn',
  'inputText',
  'scroll',
  'swipe',
  'back',
  'hideKeyboard',
  'waitForAnimationToEnd',
]);

export async function runMobileTouchBehaviorSuite(
  targetUrl: string,
  options: { timeoutMs?: number; deviceProfile?: 'iPhone-14' | 'Pixel-7' } = {}
): Promise<MobileTouchSuiteReport> {
  const deviceProfile = options.deviceProfile || 'iPhone-14';
  const viewport =
    deviceProfile === 'Pixel-7' ? { width: 412, height: 915 } : { width: 390, height: 844 };

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 3,
      userAgent:
        deviceProfile === 'Pixel-7'
          ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
          : 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const page = await context.newPage();
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: options.timeoutMs ?? 15_000 });

    const domAudit = await page.evaluate((targetViewportWidth: number) => {
      const meta = document.querySelector('meta[name="viewport"]');
      const metaContent = meta?.getAttribute('content') || '';
      const hasViewportMeta = /width\s*=\s*device-width/i.test(metaContent);

      const scrollWidth = document.documentElement.scrollWidth;
      const innerWidth = Math.min(window.innerWidth, targetViewportWidth);
      const overflowPx = Math.max(0, scrollWidth - innerWidth);

      const interactiveEls = Array.from(
        document.querySelectorAll('button, a[href], input:not([type="hidden"]), [role="button"]')
      );
      const undersizedTargets: string[] = [];
      let checkedTargets = 0;

      for (const el of interactiveEls) {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) {
          continue;
        }
        checkedTargets++;
        if (rect.width < 24 || rect.height < 24) {
          const label = (el.textContent || el.getAttribute('aria-label') || el.id || el.tagName).trim().slice(0, 32);
          undersizedTargets.push(`${label} (${Math.round(rect.width)}x${Math.round(rect.height)}px)`);
        }
      }

      return {
        hasViewportMeta,
        metaContent,
        scrollWidth,
        innerWidth,
        overflowPx,
        checkedTargets,
        undersizedTargets,
      };
    }, viewport.width);

    const checks: MobileTouchCheckResult[] = [
      {
        checkId: 'MOBILE_VIEWPORT_META',
        verdict: domAudit.hasViewportMeta ? 'PASSED' : 'FAILED',
        evidence: domAudit.hasViewportMeta
          ? `viewport meta verified: "${domAudit.metaContent}"`
          : 'Missing <meta name="viewport" content="width=device-width, initial-scale=1">',
      },
      {
        checkId: 'ZERO_HORIZONTAL_OVERFLOW',
        verdict: domAudit.overflowPx <= 2 ? 'PASSED' : 'FAILED',
        evidence:
          domAudit.overflowPx <= 2
            ? `scrollWidth=${domAudit.scrollWidth}px <= innerWidth=${domAudit.innerWidth}px`
            : `Horizontal overflow detected: scrollWidth=${domAudit.scrollWidth}px > innerWidth=${domAudit.innerWidth}px (+${domAudit.overflowPx}px)`,
      },
      {
        checkId: 'WCAG_TAP_TARGETS',
        verdict: domAudit.checkedTargets > 0 && domAudit.undersizedTargets.length === 0 ? 'PASSED' : 'FAILED',
        evidence:
          domAudit.checkedTargets === 0
            ? 'No visible interactive touch targets found.'
            : domAudit.undersizedTargets.length === 0
            ? `All ${domAudit.checkedTargets} visible interactive target(s) meet WCAG 2.5.8 (>=24x24px).`
            : `Undersized touch targets (<24x24px): ${domAudit.undersizedTargets.slice(0, 5).join(', ')}`,
      },
    ];

    // Touch interaction probe: tap primary mobile menu or first visible button
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const touchTarget = page.locator('[data-mobile-menu], button[aria-expanded], button:visible').first();
    if ((await touchTarget.count()) > 0) {
      await touchTarget.tap({ timeout: 5_000 });
      await page.waitForTimeout(120);
      checks.push({
        checkId: 'TOUCH_INTERACTION',
        verdict: pageErrors.length === 0 ? 'PASSED' : 'FAILED',
        evidence:
          pageErrors.length === 0
            ? 'Mobile tap dispatched cleanly with 0 uncaught runtime errors.'
            : `Uncaught pageerror after tap: ${pageErrors[0]}`,
      });
    } else {
      checks.push({
        checkId: 'TOUCH_INTERACTION',
        verdict: 'NOT_RUN',
        evidence: 'No visible tappable button element found on viewport.',
      });
    }

    const passedCount = checks.filter((c) => c.verdict === 'PASSED').length;
    const failedCount = checks.filter((c) => c.verdict === 'FAILED').length;
    return {
      provenance: 'EMPIRICAL_PLAYWRIGHT',
      deviceProfile,
      viewport,
      targetUrl,
      passedCount,
      failedCount,
      checks,
      overallVerdict: failedCount > 0 ? 'FAILED' : passedCount > 0 ? 'PASSED' : 'NOT_RUN',
    };
  } finally {
    await browser.close();
  }
}

export function validateMaestroYaml(yamlContent: string): {
  validation: 'SYNTAX_OK' | 'SYNTAX_FAILED';
  validationErrors: string[];
  stepCount: number;
} {
  const errors: string[] = [];
  const lines = (yamlContent || '').split(/\r?\n/);
  const sepIdx = lines.findIndex((l) => l.trim() === '---');
  if (sepIdx < 0) {
    errors.push('Missing Maestro document separator "---".');
  }
  const headerLines = sepIdx >= 0 ? lines.slice(0, sepIdx) : lines;
  const appIdLine = headerLines.find((l) => /^\s*appId:\s*\S+/.test(l));
  if (!appIdLine) {
    errors.push('Missing non-empty "appId:" header.');
  }

  const bodyLines = sepIdx >= 0 ? lines.slice(sepIdx + 1) : [];
  let stepCount = 0;
  for (let i = 0; i < bodyLines.length; i++) {
    const trimmed = bodyLines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const stepMatch = trimmed.match(/^-\s+([a-zA-Z]+)(?::\s*(.*))?$/);
    if (stepMatch) {
      stepCount++;
      if (!ALLOWED_MAESTRO_COMMANDS.has(stepMatch[1])) {
        errors.push(`Line ${sepIdx + i + 2}: Unsupported Maestro command "${stepMatch[1]}".`);
      }
    }
  }
  if (stepCount === 0) {
    errors.push('Maestro flow must contain at least one executable step.');
  }

  return {
    validation: errors.length === 0 ? 'SYNTAX_OK' : 'SYNTAX_FAILED',
    validationErrors: errors,
    stepCount,
  };
}

export function synthesizeAndValidateMaestroFlow(
  mod: Pick<FeatureModuleSurface, 'moduleName' | 'pageHeading' | 'toolbarButtons' | 'hasSearchOrFilter'>,
  appId: string
): MaestroFlowSynthesisResult {
  const cleanAppId = (appId || 'com.onespec.app').trim();
  const heading = (mod.pageHeading || mod.moduleName || 'Home').replace(/"/g, "'");
  const lines: string[] = [
    `appId: ${cleanAppId}`,
    '---',
    '- launchApp',
    `- assertVisible: "${heading}"`,
  ];
  if (mod.hasSearchOrFilter) {
    lines.push('- tapOn: "Search"');
    lines.push('- inputText: "ONESPEC_TEST_QUERY"');
  }
  for (const btn of (mod.toolbarButtons || []).slice(0, 2)) {
    lines.push(`- assertVisible: "${btn.replace(/"/g, "'")}"`);
  }
  const yamlContent = `${lines.join('\n')}\n`;
  const check = validateMaestroYaml(yamlContent);
  return {
    appId: cleanAppId,
    yamlContent,
    validation: check.validation,
    validationErrors: check.validationErrors,
    stepCount: check.stepCount,
  };
}

export async function runMaestroMobileCli(
  yamlContent: string,
  options: {
    binaryPath?: string;
    execFileFn?: (cmd: string, args: string[], cwd: string) => Promise<{ stdout: string; stderr: string; code: number }>;
  } = {}
): Promise<ExternalPlatformExecResult> {
  const validation = validateMaestroYaml(yamlContent);
  if (validation.validation !== 'SYNTAX_OK') {
    return {
      tool: 'maestro',
      status: 'EXECUTED_FAILED',
      provenance: 'NOT_RUN',
      exitCode: 1,
      stdoutExcerpt: '',
      stderrExcerpt: validation.validationErrors.join('; '),
    };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-maestro-'));
  const flowFile = path.join(tmpDir, 'flow.yaml');
  fs.writeFileSync(flowFile, yamlContent, 'utf8');

  const runner =
    options.execFileFn ||
    (async (cmd: string, args: string[], cwd: string) => {
      try {
        const res = await execFileAsync(cmd, args, { cwd, timeout: 60_000, maxBuffer: 5 * 1024 * 1024 });
        return { stdout: res.stdout, stderr: res.stderr, code: 0 };
      } catch (err) {
        const e = err as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number | string };
        if (e.code === 'ENOENT') throw e;
        return {
          stdout: e.stdout || '',
          stderr: e.stderr || e.message,
          code: typeof e.code === 'number' ? e.code : 1,
        };
      }
    });

  try {
    const res = await runner(options.binaryPath || 'maestro', ['test', flowFile], tmpDir);
    return {
      tool: 'maestro',
      status: res.code === 0 ? 'EXECUTED_OK' : 'EXECUTED_FAILED',
      provenance: res.code === 0 ? 'EMPIRICAL_PLAYWRIGHT' : 'NOT_RUN',
      exitCode: res.code,
      stdoutExcerpt: res.stdout.slice(0, 1500),
      stderrExcerpt: res.stderr.slice(0, 1500),
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return {
        tool: 'maestro',
        status: 'TOOL_NOT_INSTALLED',
        provenance: 'NOT_RUN',
        exitCode: null,
        stdoutExcerpt: '',
        stderrExcerpt: 'Maestro CLI binary not installed on host.',
        installHint: 'Install Maestro CLI (https://maestro.mobile.dev) and attach an iOS Simulator or Android Emulator.',
      };
    }
    return {
      tool: 'maestro',
      status: 'EXECUTED_FAILED',
      provenance: 'NOT_RUN',
      exitCode: 1,
      stdoutExcerpt: '',
      stderrExcerpt: err instanceof Error ? err.message : String(err),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function runElectronDesktopProbe(
  mainEntryPath: string,
  options: { electronExecutablePath?: string } = {}
): Promise<ExternalPlatformExecResult> {
  if (!mainEntryPath || !fs.existsSync(mainEntryPath)) {
    return {
      tool: 'electron',
      status: 'NOT_RUN',
      provenance: 'NOT_RUN',
      exitCode: null,
      stdoutExcerpt: '',
      stderrExcerpt: 'Electron application entrypoint file not found.',
    };
  }

  const candidateBin =
    options.electronExecutablePath ||
    path.join(process.cwd(), 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
  if (!fs.existsSync(candidateBin)) {
    return {
      tool: 'electron',
      status: 'TOOL_NOT_INSTALLED',
      provenance: 'NOT_RUN',
      exitCode: null,
      stdoutExcerpt: '',
      stderrExcerpt: 'Electron runtime binary is not installed in workspace.',
      installHint: 'Install electron or pass electronExecutablePath to run Playwright _electron desktop verification.',
    };
  }

  try {
    const { _electron } = await import('playwright');
    const app = await _electron.launch({ args: [mainEntryPath], executablePath: candidateBin });
    try {
      const win = await app.firstWindow();
      const title = await win.title();
      return {
        tool: 'electron',
        status: 'EXECUTED_OK',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        exitCode: 0,
        stdoutExcerpt: `Electron window verified: "${title}"`,
        stderrExcerpt: '',
      };
    } finally {
      await app.close();
    }
  } catch (err) {
    return {
      tool: 'electron',
      status: 'EXECUTED_FAILED',
      provenance: 'NOT_RUN',
      exitCode: 1,
      stdoutExcerpt: '',
      stderrExcerpt: err instanceof Error ? err.message : String(err),
    };
  }
}

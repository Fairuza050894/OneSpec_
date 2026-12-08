/**
 * ONESPEC SDLC STUDIO — RESILIENT CHROMIUM BROWSER LAUNCHER
 * 
 * Architecture & Fallback Strategy:
 * 1. Playwright Bundled Chromium (headless, --no-sandbox)
 * 2. System Google Chrome (channel: 'chrome', --no-sandbox)
 * 3. System Microsoft Edge (channel: 'msedge', --no-sandbox)
 * 4. Clean error message without Unicode ASCII box banners if all tiers fail.
 */

import { chromium, type Browser, type LaunchOptions } from 'playwright';

export const PLAYWRIGHT_MISSING_BINARY_MESSAGE =
  "Chromium browser binary is missing. Run 'pnpm exec playwright install chromium' in the project root, or ensure Google Chrome is installed.";

/**
 * Strips Unicode box-drawing characters and raw Playwright banners from runtime errors.
 */
export function sanitizeRuntimeErrorMessage(raw: unknown): string {
  if (!raw) return '';
  const text = typeof raw === 'string' ? raw : (raw as any)?.message ? String((raw as any).message) : String(raw);

  // If error indicates missing browser executable
  if (
    text.includes("Executable doesn't exist") ||
    text.includes('download new browsers') ||
    text.includes('playwright install') ||
    text.includes('chromium_headless_shell')
  ) {
    return PLAYWRIGHT_MISSING_BINARY_MESSAGE;
  }

  // 1. Remove Playwright ASCII box banners
  let sanitized = text.replace(/╔[═\s\S]*?╝/g, ' ');

  // 2. Strip Unicode box-drawing characters
  sanitized = sanitized.replace(/[╔╗╚╝║═─│┌┐└┘├┤┬┴┼━┃┏┓┗┛┣┫┳┻╋]+/g, ' ');

  // 3. Remove Playwright team footer
  sanitized = sanitized.replace(/<3\s*Playwright\s*Team/gi, '');

  // 4. Clean excess whitespace and newlines
  sanitized = sanitized.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

  // 5. Truncate if excessively verbose
  if (sanitized.length > 500) {
    sanitized = sanitized.slice(0, 497) + '...';
  }

  return sanitized;
}

export interface ResilientLaunchOptions extends LaunchOptions {
  headless?: boolean;
}

/**
 * Launches Chromium with multi-tier fallback (Bundled -> System Chrome -> System Edge)
 */
export async function launchResilientChromium(options?: ResilientLaunchOptions): Promise<Browser> {
  const headless = options?.headless !== false;
  const baseArgs = Array.from(new Set(['--no-sandbox', '--disable-setuid-sandbox', ...(options?.args || [])]));

  let lastError: unknown;

  // 1. Attempt Playwright bundled Chromium
  try {
    return await chromium.launch({
      ...options,
      headless,
      args: baseArgs,
    });
  } catch (err: unknown) {
    lastError = err;
    const msg = String((err as any)?.message || err || '');
    const isMissingBinary =
      msg.includes("Executable doesn't exist") ||
      msg.includes('Please run the following command') ||
      msg.includes('chromium_headless_shell') ||
      msg.includes('playwright install');

    if (!isMissingBinary) {
      // Continue to channel fallbacks
    }
  }

  // 2. Fallback to System Google Chrome
  try {
    return await chromium.launch({
      ...options,
      headless,
      channel: 'chrome',
      args: baseArgs,
    });
  } catch (err: unknown) {
    lastError = err;
  }

  // 3. Fallback to System Microsoft Edge
  try {
    return await chromium.launch({
      ...options,
      headless,
      channel: 'msedge',
      args: baseArgs,
    });
  } catch (err: unknown) {
    lastError = err;
  }

  // 4. All failed: throw clean, human-readable error
  const formattedError = new Error(PLAYWRIGHT_MISSING_BINARY_MESSAGE);
  (formattedError as any).rawCause = lastError;
  throw formattedError;
}

#!/usr/bin/env tsx
/**
 * ONESPEC SDLC STUDIO — INTERACTIVE OFFICE RECORDER CLI
 * 
 * Standards & Compliance:
 * - ISO/IEC 25010:2023 (Reliability & Offline Self-Sufficiency)
 * - ISO/IEC 27001:2022 (A.8.8 Security Redaction & Non-Exportable Secrets)
 * - ISO/IEC/IEEE 29119-3:2022 (Traceable Test Fixture Ingestion)
 * 
 * Usage:
 *   pnpm run sandbox:record -- --url <targetUrl> --slug <projectSlug>
 * 
 * Example:
 *   pnpm run sandbox:record -- --url http://127.0.0.1:3000 --slug my-target-app
 */

import * as readline from 'node:readline';
import { parseArgs } from 'node:util';
import { launchResilientChromium } from '../src/services/crawler/browserLauncher';
import { SandboxSnapshotRecorder, sanitizeSandboxSlug } from '../src/services/crawler/sandboxSnapshotRecorder';

async function main() {
  const rawArgs = process.argv.slice(2).filter((arg) => arg !== '--');

  const { values } = parseArgs({
    args: rawArgs,
    options: {
      url: { type: 'string', short: 'u' },
      slug: { type: 'string', short: 's' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: false,
    allowPositionals: true,
  });

  if (values.help) {
    console.log(`
ONESPEC SDLC STUDIO — Interactive Office Web Sandbox Recorder CLI

Options:
  --url, -u   <targetUrl>    Target Web / SPA URL to capture (Required or prompt)
  --slug, -s  <projectSlug>  Unique slug for offline sandbox persistence (Required or prompt)
  --help, -h                 Show help
`);
    process.exit(0);
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const question = (query: string): Promise<string> =>
    new Promise((resolve) => rl.question(query, resolve));

  let targetUrl = values.url as string | undefined;
  if (!targetUrl) {
    targetUrl = await question('[?] Enter Target URL to snapshot (e.g. http://127.0.0.1:3000): ');
  }
  targetUrl = (targetUrl || '').trim();
  if (!targetUrl) {
    console.error('[!] Target URL cannot be empty.');
    rl.close();
    process.exit(1);
  }

  let projectSlug = values.slug as string | undefined;
  if (!projectSlug) {
    try {
      const parsed = new URL(targetUrl);
      projectSlug = parsed.hostname.replace(/[^a-z0-9_-]+/gi, '-');
    } catch {
      projectSlug = 'offline-sandbox';
    }
    const enteredSlug = await question(`[?] Enter Project Slug [${projectSlug}]: `);
    if (enteredSlug && enteredSlug.trim()) {
      projectSlug = enteredSlug.trim();
    }
  }

  projectSlug = sanitizeSandboxSlug(projectSlug);

  console.log(`\n======================================================`);
  console.log(`🚀 ONE-SPEC OFFLINE WEB SANDBOX RECORDER`);
  console.log(`Target URL   : ${targetUrl}`);
  console.log(`Project Slug : ${projectSlug}`);
  console.log(`Vault Storage: .onespec-vault/sandboxes/${projectSlug}/`);
  console.log(`======================================================\n`);

  console.log(`[1/4] Launching non-headless Chrome window...`);
  let browser: any;
  try {
    browser = await launchResilientChromium({
      headless: false,
      args: ['--start-maximized', '--disable-blink-features=AutomationControlled'],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[!] Failed to launch browser: ${msg}`);
    rl.close();
    process.exit(1);
  }

  const context = await browser.newContext({ viewport: null, ignoreHTTPSErrors: true });
  const page = await context.newPage();

  console.log(`[2/4] Attaching SandboxSnapshotRecorder (capturing assets, multi-origin APIs, redacting secrets)...`);
  const recorder = new SandboxSnapshotRecorder(projectSlug, targetUrl);
  recorder.attachToPage(page);

  console.log(`[3/4] Navigating to ${targetUrl}...`);
  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[!] Initial page load notice: ${msg}`);
  }

  console.log(`\n✨ Chrome window is ready!`);
  console.log(`👉 Interact manually in Chrome: sign in, navigate routes, click tabs, modals, and tables.`);
  console.log(`👉 All static assets, multi-origin API responses, and routes are automatically recorded.`);
  console.log(`👉 When finished, press ENTER in this terminal or close the Chrome browser window.\n`);

  let isFinished = false;

  const finishSession = async () => {
    if (isFinished) return;
    isFinished = true;

    console.log(`\n[4/4] Finalizing offline sandbox snapshot...`);
    try {
      if (!page.isClosed()) {
        await recorder.saveClientState(page).catch(() => {});
        const html = await page.content().catch(() => '');
        if (html) recorder.saveHtmlSnapshot(html, page.url());
      }
    } catch {}

    const manifest = recorder.flushToDisk();
    console.log(`\n✅ RECORDING COMPLETED SUCCESSFULLY!`);
    console.log(`- Project Slug       : ${manifest.projectSlug}`);
    console.log(`- Recorded Origin    : ${manifest.recordedOrigin}`);
    console.log(`- Assets Captured    : ${manifest.assetCount}`);
    console.log(`- API Fixtures       : ${manifest.apiCount}`);
    console.log(`- Visited Routes     : ${manifest.routeCount}`);
    console.log(`- Cross-Origin APIs  : ${manifest.recordedApiOrigins.join(', ') || 'None (same-origin only)'}`);
    console.log(`- Manifest Location  : .onespec-vault/sandboxes/${manifest.projectSlug}/manifest.json`);
    console.log(`\n💡 To run your local offline mirror:`);
    console.log(`   Open OneSpec SDLC Studio Step 01 -> Click "Start Mirror" under Offline Web Sandbox Mirror.`);
    console.log(`   Or test directly against http://127.0.0.1:4101\n`);

    try {
      await browser.close().catch(() => {});
    } catch {}

    rl.close();
    process.exit(0);
  };

  browser.on('disconnected', () => {
    finishSession().catch(() => {});
  });

  // Wait for user pressing Enter in terminal
  rl.on('line', () => {
    finishSession().catch(() => {});
  });
}

main().catch((err) => {
  console.error('[FATAL ERROR]', err);
  process.exit(1);
});

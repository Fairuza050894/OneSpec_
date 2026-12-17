export type BrowserName = 'chromium' | 'firefox' | 'webkit';

export interface CrossBrowserSmokeResult {
  browser: BrowserName;
  status: 'PASSED' | 'FAILED' | 'TOOL_NOT_INSTALLED';
  provenance: 'EMPIRICAL_PLAYWRIGHT' | 'NOT_RUN';
  url: string;
  title: string | null;
  durationMs: number;
  error?: string;
}

export interface BrowserSmokeDriver {
  launch(browser: BrowserName): Promise<{
    newPage(): Promise<{ goto(url: string): Promise<unknown>; title(): Promise<string> }>;
    close(): Promise<void>;
  }>;
}

const defaultDriver: BrowserSmokeDriver = {
  async launch(browser) {
    const playwright = await import('playwright');
    const launcher = browser === 'chromium' ? playwright.chromium : browser === 'firefox' ? playwright.firefox : playwright.webkit;
    return launcher.launch({ headless: true });
  },
};

export async function runCrossBrowserSmokeSuite(input: {
  url: string;
  browsers?: BrowserName[];
  timeoutMs?: number;
  driver?: BrowserSmokeDriver;
}): Promise<CrossBrowserSmokeResult[]> {
  const parsed = new URL(input.url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Cross-browser smoke requires an http(s) URL.');
  const browsers = input.browsers && input.browsers.length > 0 ? input.browsers : (['chromium', 'firefox', 'webkit'] as BrowserName[]);
  const timeoutMs = input.timeoutMs ?? 20000;
  const driver = input.driver || defaultDriver;
  const results: CrossBrowserSmokeResult[] = [];

  for (const browser of browsers) {
    const start = Date.now();
    let handle: Awaited<ReturnType<BrowserSmokeDriver['launch']>> | null = null;
    try {
      handle = await Promise.race([
        driver.launch(browser),
        new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('Browser launch timeout')), timeoutMs)),
      ]);
      const page = await handle.newPage();
      await page.goto(input.url);
      const title = await page.title();
      results.push({
        browser,
        status: 'PASSED',
        provenance: 'EMPIRICAL_PLAYWRIGHT',
        url: input.url,
        title,
        durationMs: Date.now() - start,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const missing = /Executable doesn't exist|ENOENT|not installed|browserType\.launch/i.test(message);
      results.push({
        browser,
        status: missing ? 'TOOL_NOT_INSTALLED' : 'FAILED',
        provenance: missing ? 'NOT_RUN' : 'EMPIRICAL_PLAYWRIGHT',
        url: input.url,
        title: null,
        durationMs: Date.now() - start,
        error: missing ? `Browser binary unavailable: ${message.slice(0, 240)}` : message.slice(0, 240),
      });
    } finally {
      if (handle) await handle.close().catch(() => undefined);
    }
  }
  return results;
}

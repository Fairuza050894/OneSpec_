import { defineConfig, devices } from '@playwright/test';

type SupportedBrowser = 'chromium' | 'firefox' | 'webkit';
const browserDeviceMap: Record<SupportedBrowser, string> = {
  chromium: 'Desktop Chrome',
  firefox: 'Desktop Firefox',
  webkit: 'Desktop Safari',
};
const requestedBrowsers = (process.env.PLAYWRIGHT_BROWSERS || 'chromium')
  .split(',')
  .map((b) => b.trim().toLowerCase())
  .filter((b): b is SupportedBrowser => ['chromium', 'firefox', 'webkit'].includes(b));

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 45 * 1000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: 'pnpm run start:server',
      url: 'http://127.0.0.1:8080/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120 * 1000,
    },
    {
      command: 'pnpm run start:next',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120 * 1000,
    },
  ],
  projects: (requestedBrowsers.length > 0 ? requestedBrowsers : ['chromium' as SupportedBrowser]).map((browser) => ({
    name: browser,
    use: {
      ...devices[browserDeviceMap[browser]],
      ...(browser === 'chromium'
        ? { launchOptions: { args: ['--no-sandbox', '--disable-setuid-sandbox'] } }
        : {}),
    },
  })),
});

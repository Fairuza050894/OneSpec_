import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('OneSpec SDLC Studio — E2E Enterprise Quality & Accessibility Gate', () => {
  // Test 1 — Zero Console/Page Errors & Stage Navigation
  test('Test 1 — Zero Console/Page Errors, 5-Stage Stepper & Studio/Library/Executive Toggles', async ({ page }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(`[pageerror] ${err.message}`);
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore benign missing asset or extension warnings if any
        if (!text.includes('favicon.ico') && !text.includes('chrome-extension://')) {
          consoleErrors.push(`[console.error] ${text}`);
        }
      }
    });

    // 1. Open root Studio Workbench
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);

    // 2. Navigate through the 5 Stepper Stages
    const stageStepIds = [1, 3, 2, 7, 12]; // Represents Stage 1 through Stage 5
    for (const stepId of stageStepIds) {
      const stepBtn = page.locator(`[data-testid="stage-step-btn-${stepId}"]`);
      if (await stepBtn.isVisible()) {
        await stepBtn.click();
        await page.waitForTimeout(300);
      }
    }

    // 3. Toggle 12-Step Studio <-> ISO Library
    const libraryBtn = page.locator('[data-testid="mode-switcher-library-btn"]');
    await expect(libraryBtn).toBeVisible();
    await libraryBtn.click();
    await page.waitForTimeout(500);

    const studioBtn = page.locator('[data-testid="mode-switcher-studio-btn"]');
    await expect(studioBtn).toBeVisible();
    await studioBtn.click();
    await page.waitForTimeout(500);

    // 4. Toggle Executive <-> Technical Mode
    const execBtn = page.locator('[data-testid="display-mode-executive-btn"]');
    if (await execBtn.isVisible()) {
      await execBtn.click();
      await page.waitForTimeout(400);

      const techBtn = page.locator('[data-testid="display-mode-technical-btn"]');
      await expect(techBtn).toBeVisible();
      await techBtn.click();
      await page.waitForTimeout(400);
    }

    // Assert zero uncaught runtime or rendering errors
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(', ')}`).toEqual([]);
    expect(consoleErrors, `Uncaught console errors: ${consoleErrors.join(', ')}`).toEqual([]);
  });

  // Test 2 — Bilingual Consistency & PII Masking
  test('Test 2 — Bilingual Consistency (ID/EN), PII Masking & No Horizontal Overflow', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);

    // 1. More Actions -> Toggle Mask PII
    const moreActionsBtn = page.locator('[data-testid="header-more-actions-btn"]');
    await expect(moreActionsBtn).toBeVisible();
    await moreActionsBtn.click();
    await page.waitForTimeout(400);

    const maskPiiBtn = page.locator('[data-testid="mask-pii-btn"]');
    if (!await maskPiiBtn.isVisible()) {
      await moreActionsBtn.click();
      await page.waitForTimeout(400);
    }
    await expect(maskPiiBtn).toBeVisible();
    await maskPiiBtn.click();
    await page.waitForTimeout(300);

    // 2. Language Toggle ID <-> EN
    const enBtn = page.locator('[data-testid="locale-en-btn"]');
    const idBtn = page.locator('[data-testid="locale-id-btn"]');
    await expect(enBtn).toBeVisible();
    await expect(idBtn).toBeVisible();

    await enBtn.click();
    await page.waitForTimeout(300);

    // Dismiss locale notice banner if displayed
    const dismissBtn = page.locator('[data-testid="locale-change-notice"] button');
    if (await dismissBtn.isVisible()) {
      await dismissBtn.click();
      await page.waitForTimeout(200);
    }

    await idBtn.click();
    await page.waitForTimeout(300);

    // 3. Verify No Horizontal Overflow (scrollWidth <= innerWidth)
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });

  // Test 3 — Automated WCAG 2.2 AA Audit (@axe-core/playwright)
  test('Test 3 — Automated WCAG 2.2 AA Accessibility Audit (Step 01, Step 07, Step 12 & ISO Library)', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    const runAxeAudit = async (screenName: string) => {
      const results = await new AxeBuilder({ page: page as any })
        .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
        .analyze();

      const criticalOrSerious = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );

      return { screenName, violations: criticalOrSerious };
    };

    const audits: Array<{ screenName: string; violations: any[] }> = [];

    // Audit 1: Step 01 Ingestion Hub
    audits.push(await runAxeAudit('Step 01: Ingestion Hub'));

    // Audit 2: Step 07 Live Runner
    const step7Btn = page.locator('[data-testid="stage-step-btn-7"]');
    if (await step7Btn.isVisible()) {
      await step7Btn.click();
      await page.waitForTimeout(600);
      audits.push(await runAxeAudit('Step 07: Live Runner'));
    }

    // Audit 3: Step 12 Universal Ontology & Release Sign-Off
    const step12Btn = page.locator('[data-testid="stage-step-btn-12"]');
    if (await step12Btn.isVisible()) {
      await step12Btn.click();
      await page.waitForTimeout(600);
      audits.push(await runAxeAudit('Step 12: Knowledge Graph & Release'));
    }

    // Audit 4: Enterprise ISO Library Portal
    const libraryBtn = page.locator('[data-testid="mode-switcher-library-btn"]');
    if (await libraryBtn.isVisible()) {
      await libraryBtn.click();
      await page.waitForTimeout(600);
      audits.push(await runAxeAudit('Enterprise ISO Library Portal'));
    }

    // Aggregate any critical/serious issues
    const allViolations = audits.flatMap((a) =>
      a.violations.map((v) => ({
        screen: a.screenName,
        id: v.id,
        impact: v.impact,
        description: v.description,
        helpUrl: v.helpUrl,
        nodes: v.nodes.map((n: any) => n.html).slice(0, 3),
      }))
    );

    if (allViolations.length > 0) {
      console.warn('WCAG 2.2 AA Violations Detected:', JSON.stringify(allViolations, null, 2));
    }

    expect(allViolations, `Found ${allViolations.length} critical/serious WCAG violations`).toHaveLength(0);
  });

  // Test 4 — Offline Replay API Smoke & Security
  test('Test 4 — Offline Replay API Smoke (200 OK) & SSRF Proxy Rejection', async ({ request }) => {
    // 1. GET /api/replay should return valid 200 JSON
    const replayRes = await request.get('/api/replay');
    expect(replayRes.status()).toBe(200);

    const replayJson = await replayRes.json();
    expect(replayJson).toBeDefined();
    expect(replayJson).toHaveProperty('success', true);
    expect(Array.isArray(replayJson.replays)).toBe(true);

    // 2. POST /api/discovery/proxy-request with AWS / Cloud Metadata IP (169.254.169.254) must be blocked (>= 400)
    const ssrfRes = await request.post('/api/discovery/proxy-request', {
      data: {
        url: 'http://169.254.169.254/latest/meta-data/',
      },
    });
    expect(ssrfRes.status()).toBeGreaterThanOrEqual(400);
  });

  // Test 5 — Step 05 Auto-Discovery & API Contract Explorer (Zero Duplicate Key Warnings)
  test('Test 5 — Step 05 Auto-Discovery & API Contract Explorer (Zero Duplicate Key Warnings)', async ({ page }) => {
    const consoleErrors: string[] = [];
    const duplicateKeyIssues: string[] = [];

    page.on('console', (msg) => {
      const text = msg.text();
      if (msg.type() === 'error') {
        if (!text.includes('favicon.ico') && !text.includes('chrome-extension://')) {
          consoleErrors.push(text);
        }
      }
      if (text.includes('Encountered two children with the same key') || text.includes('duplicate key')) {
        duplicateKeyIssues.push(text);
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Navigate to Step 05: Auto-Discovery
    const step5Btn = page.locator('[data-testid="stage-step-btn-5"]');
    await expect(step5Btn).toBeVisible();
    await step5Btn.click();
    await page.waitForTimeout(600);

    // Verify subtab switching within Step 05 works cleanly without React key collisions
    const subTabApiExplorer = page.locator('button:has-text("API Contract")');
    if (await subTabApiExplorer.isVisible()) {
      await subTabApiExplorer.click();
      await page.waitForTimeout(400);
    }

    // Assert zero duplicate key errors or warnings
    expect(duplicateKeyIssues, `Duplicate key issues detected: ${duplicateKeyIssues.join('\n')}`).toHaveLength(0);
    expect(consoleErrors, `Console errors detected: ${consoleErrors.join('\n')}`).toEqual([]);
  });

  // Test 6 — P0-C: Step 07 Honest Visual Parity & Non-Playwright TEMPLATE_UNVALIDATED Provenance
  test('Test 6 — Step 07 displays honest Engine 03 NOT_RUN/Pixel Diff status and Unvalidated Template labels', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('favicon.ico') && !text.includes('chrome-extension://')) {
          consoleErrors.push(text);
        }
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);

    const step7Btn = page.locator('[data-testid="stage-step-btn-7"]');
    await expect(step7Btn).toBeVisible({ timeout: 10000 });
    await step7Btn.click();

    // Wait for Step 07 dynamic chunk & LiveRunnerWorkbench mount
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Runner|Eksekusi/i, { timeout: 15000 });

    // 1. Verify Engine 03 Visual DOM Diff card displays honest status (NOT_RUN -> Belum dijalankan, or MEASURED_PIXEL_DIFF -> Pixel Diff)
    const engine3Card = page.locator('[data-testid="runner-engine3-visual-card"]');
    await expect(engine3Card).toBeVisible({ timeout: 15000 });
    await expect(engine3Card).toContainText(/Visual DOM Diff/);
    await expect(engine3Card).toContainText(/(?:Not Run|Belum dijalankan|Pixel Diff|FAILED)/);

    // 2. Switch to Tab 4 (CI/CD & Integrations 16-Tool Hub) and verify non-Playwright script cards show honest template tag
    const tab4Btn = page.locator('[data-testid="runner-tab-tab_4_ecosystem"]');
    await expect(tab4Btn).toBeVisible({ timeout: 10000 });
    await tab4Btn.click();

    const templateChips = page.locator('span[role="status"]', {
      hasText: /(?:Unvalidated Template|Templat Belum Divalidasi)/,
    });
    await expect(templateChips.first()).toBeVisible({ timeout: 10000 });
    expect(await templateChips.count()).toBeGreaterThanOrEqual(4);

    // Ensure Cypress/Selenium/Appium cards never show VERIFIED / PASSED badges
    const cypressCard = page.locator('div', { hasText: 'Cypress' }).filter({ hasText: '.cy.ts' }).first();
    await expect(cypressCard).not.toContainText(/VERIFIED\s*•|\bPASSED\b/);

    expect(consoleErrors, `Console errors detected in Step 07: ${consoleErrors.join('\n')}`).toEqual([]);
  });

  // Test 7 — P1-05: Step 04 Layout/Suite Filter, Step 07 QA Profile Switcher & Zero Mock Traces
  test('Test 7 — Step 04 tabs/Suite filter, Step 07 Profile Switcher, Empirical Evidence Inspector & zero mock traces', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('favicon.ico') && !text.includes('chrome-extension://')) {
          consoleErrors.push(text);
        }
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);

    // 1. Navigate to Step 04: RTM Workbench
    const step4Btn = page.locator('[data-testid="stage-step-btn-4"]');
    await expect(step4Btn).toBeVisible({ timeout: 10000 });
    await step4Btn.click();

    await expect(page.locator('[data-testid="rtm-filter-toolbar-row"]')).toBeVisible({ timeout: 15000 });
    const viewportWidth = page.viewportSize()?.width ?? 1280;
    const uatTabBtn = page.locator('button', { hasText: /4\.\s*(?:E2E & UAT|Penanda Akhir E2E)/i }).first();
    await expect(uatTabBtn).toBeVisible({ timeout: 10000 });
    const uatBox = await uatTabBtn.boundingBox();
    expect(uatBox, 'Tab 4 E2E & UAT must have valid bounding box').not.toBeNull();
    if (uatBox) {
      expect(uatBox.x + uatBox.width).toBeLessThanOrEqual(viewportWidth);
    }

    // Verify Suite Filter toolbar works cleanly (SMOKE / SANITY / ALL)
    await page.locator('[data-testid="rtm-suite-filter-SMOKE"]').click();
    await page.locator('[data-testid="rtm-suite-filter-SANITY"]').click();
    await page.locator('[data-testid="rtm-suite-filter-ALL"]').click();

    // 2. Navigate to Step 07: Unified Execution Runner
    const step7Btn = page.locator('[data-testid="stage-step-btn-7"]');
    await expect(step7Btn).toBeVisible({ timeout: 10000 });
    await step7Btn.click();

    const profileSwitcher = page.locator('[data-testid="runner-profile-switcher"]');
    await expect(profileSwitcher).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="profile-btn-SMOKE"]')).toBeVisible();
    await expect(page.locator('[data-testid="profile-btn-SANITY"]')).toBeVisible();
    await expect(page.locator('[data-testid="profile-btn-REGRESSION"]')).toBeVisible();

    await page.locator('[data-testid="profile-btn-SANITY"]').click();
    await page.locator('[data-testid="profile-btn-REGRESSION"]').click();

    const inspector = page.locator('[data-testid="empirical-evidence-inspector"]');
    await expect(inspector).toBeVisible({ timeout: 10000 });

    // Assert POM tab exists in Generated Scripts and Export Only is shown in Integrations tab
    await page.locator('[data-testid="runner-tab-tab_3_scripts"]').click();
    await expect(page.locator('[data-testid="scripts-tab-pom"]')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="runner-tab-tab_4_ecosystem"]').click();
    await expect(page.locator('[data-testid="tool-export-only-cypress"]')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="runner-tab-tab_1_live_stream"]').click();

    // Assert zero mock trace payloads or static morluto/rea leakage in Step 07 view
    const step7Text = await page.evaluate(() => document.body.innerText);
    expect(step7Text).not.toContain('handler.ts:88');
    expect(step7Text).not.toContain('50 requests in flight');
    expect(step7Text).not.toContain('Transaction isolation evaluated');
    expect(step7Text).not.toContain('DOM Event: submit dispatched');
    expect(step7Text.toLowerCase()).not.toContain('morluto/rea');

    // Check WCAG 2.2 AA accessibility on Step 04/07 flow
    const axeResults = await new AxeBuilder({ page: page as any })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    const blockingViolations = axeResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(blockingViolations, `WCAG violations on Step 07: ${JSON.stringify(blockingViolations)}`).toEqual([]);
    expect(consoleErrors, `Console errors detected in Test 7: ${consoleErrors.join('\n')}`).toEqual([]);
  });

  test('Test 8 — Batch 2: Step 03 Technical Writer Curator Studio, Step 04 Data-Driven Panel & Step 07 Schemathesis card', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('favicon.ico') && !text.includes('chrome-extension://')) {
          consoleErrors.push(text);
        }
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid="stage-step-btn-3"]')).toBeVisible({ timeout: 15000 });

    // 1. Open Step 03 Technical Writer Curator Studio
    await page.locator('[data-testid="stage-step-btn-3"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/03\.|Normative|Curator/i, { timeout: 15000 });
    const openCuratorBtn = page.locator('[data-testid="step03-open-curator-btn"]');
    await expect(openCuratorBtn).toBeVisible({ timeout: 10000 });
    await openCuratorBtn.click();

    const curatorStudio = page.locator('[data-testid="technical-writer-curator-studio"]');
    await expect(curatorStudio).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="save-corporate-metadata-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="curator-add-pin-btn"]')).toBeVisible();
    await page.keyboard.press('Escape').catch(() => {});
    const closeBtn = curatorStudio.locator('button', { hasText: /Close|Tutup/i }).first();
    if (await closeBtn.isVisible()) await closeBtn.click();

    // 2. Open Step 04 integrated 5. Data-Driven Matrix tab, auto-seed & return cleanly via Back to RTM
    await page.locator('[data-testid="stage-step-btn-4"]').click();
    const ddtTab = page.locator('[data-testid="rtm-tab-DATA_DRIVEN"]');
    await expect(ddtTab).toBeVisible({ timeout: 10000 });
    await ddtTab.click();

    const ddtPanel = page.locator('[data-testid="data-driven-matrix-panel"]');
    await expect(ddtPanel).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="ddt-endpoint-picker"]')).toBeVisible();
    await expect(page.locator('[data-testid="ddt-export-matrix-xlsx-btn"]')).toBeVisible();
    await page.locator('[data-testid="ddt-auto-seed-btn"]').click();
    await expect(ddtPanel.locator('text=ROW-001')).toBeVisible({ timeout: 5000 });
    await expect(ddtPanel.locator('text=ROW-003')).toBeVisible({ timeout: 5000 });
    await page.locator('[data-testid="ddt-back-to-rtm-btn"]').click();
    await expect(page.locator('[data-testid="rtm-filter-toolbar-row"]')).toBeVisible({ timeout: 5000 });

    // 3. Check Step 07 Integrations tab renders 17 tools + 5 Tools badge + Schemathesis Copy CLI
    await page.locator('[data-testid="stage-step-btn-7"]').click();
    await page.locator('[data-testid="runner-tab-tab_4_ecosystem"]').click();
    await expect(page.locator('[data-testid="schemathesis-fuzzer-card"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="schemathesis-run-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="schemathesis-copy-cli-btn"]')).toBeVisible();
    await expect(page.locator('text=5 Tools').first()).toBeVisible();
    await expect(page.locator('text=17 Automation Tools').first()).toBeVisible();

    expect(consoleErrors, `Console errors detected in Test 8: ${consoleErrors.join('\n')}`).toEqual([]);
  });

  test('Test 9 — Enterprise Readiness & Integrations tab: live runtime checklist, QA Force export link, Testaccino artifact import, WCAG/overflow', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('favicon.ico') && !text.includes('chrome-extension://')) {
          consoleErrors.push(text);
        }
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid="stage-step-btn-12"]')).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="stage-step-btn-12"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/12\.|Executive|Ringkasan/i, { timeout: 15000 });

    const readinessTab = page.locator('[data-testid="step12-view-readiness-btn"]');
    await expect(readinessTab).toBeVisible({ timeout: 10000 });
    await readinessTab.click();

    const panel = page.locator('[data-testid="enterprise-readiness-workbench"]');
    await expect(panel).toBeVisible({ timeout: 10000 });
    const summaryCount = page.locator('[data-testid="readiness-summary-count"]');
    await expect(summaryCount).toContainText(/\d+\/\d+/, { timeout: 20000 });
    await expect(page.locator('[data-testid="readiness-cycle-count"]')).toHaveText('0');
    await expect(page.locator('[data-testid="qaforce-export-link"]')).toHaveAttribute('href', /format=qaforce/);

    // Import a user-exported Gherkin artifact through the actual API route.
    const feature = 'Feature: Enterprise Smoke\n  Scenario: Sign-off readiness\n    Given the project is loaded\n    When the reviewer checks readiness\n    Then external evidence remains required\n';
    const importResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/integrations/testaccino') && res.request().method() === 'POST'
    );
    await page.locator('[data-testid="testaccino-file-input"]').setInputFiles({
      name: 'enterprise-smoke.feature',
      mimeType: 'text/plain',
      buffer: Buffer.from(feature, 'utf8'),
    });
    const importResponse = await importResponsePromise;
    expect(importResponse.status()).toBe(200);
    await expect(panel).toContainText(/(?:Berhasil mengimpor|Imported) 1 kasus|Imported 1 test cases|Berhasil mengimpor 1 kasus uji/i, { timeout: 10000 });

    // No horizontal page overflow in the readiness workbench.
    const overflow = await page.evaluate(() => ({
      docScrollWidth: document.documentElement.scrollWidth,
      panelScrollWidth: document.querySelector('[data-testid="enterprise-readiness-workbench"]')?.scrollWidth ?? 0,
      panelClientWidth: document.querySelector('[data-testid="enterprise-readiness-workbench"]')?.clientWidth ?? 0,
      viewport: window.innerWidth,
    }));
    expect(overflow.docScrollWidth).toBeLessThanOrEqual(overflow.viewport + 1);
    expect(overflow.panelScrollWidth).toBeLessThanOrEqual(overflow.panelClientWidth + 1);

    const axeResults = await new AxeBuilder({ page: page as any })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    const blockingViolations = axeResults.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(blockingViolations, `WCAG violations on Enterprise Readiness tab: ${JSON.stringify(blockingViolations)}`).toEqual([]);
    expect(consoleErrors, `Console errors detected in Test 9: ${consoleErrors.join('\n')}`).toEqual([]);
  });
});

/**
 * ONESPEC V5 W-07 — Expanded Widget Behavior Oracles, Masked/Multi-Viewport Pixel Diff & Axe A11y Audit Tests
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { launchResilientChromium } from '../services/crawler/browserLauncher';
import { widgetBehaviorRunner, type WidgetVerificationCategory } from '../services/testing/widgetBehaviorRunner';
import { liveMultiToolExecutorService } from '../services/liveMultiToolExecutorService';
import { startSpaCrudFixture } from '../../benchmarks/fixtures/spa-crud/server';
import type { CompiledSdlcState } from '../services/sdlcCompiler';

const NEW_WIDGET_CATEGORIES: WidgetVerificationCategory[] = [
  'MODAL_DIALOG',
  'TABS',
  'DROPDOWN_COMBOBOX',
  'CHECKBOX_RADIO_TOGGLE',
  'DATE_PICKER',
  'FILE_UPLOAD',
  'ACCORDION',
];

async function createPngDataUrl(
  width: number,
  height: number,
  baseRgba: [number, number, number, number],
  drawFn?: (buf: Buffer, width: number, height: number) => void
): Promise<string> {
  const buf = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height * 4; i += 4) {
    buf[i] = baseRgba[0];
    buf[i + 1] = baseRgba[1];
    buf[i + 2] = baseRgba[2];
    buf[i + 3] = baseRgba[3];
  }
  if (drawFn) drawFn(buf, width, height);
  const png = await sharp(buf, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

function makeVisualState(
  appName: string,
  targetUrl: string,
  modules: Array<{ routePath: string; screenshotDataUrl: string }>
): CompiledSdlcState {
  return {
    appName,
    targetUrl,
    discoveredFeatureModules: modules.map((m, idx) => ({
      moduleId: `MOD-0${idx + 1}`,
      moduleName: `Module ${m.routePath}`,
      routePath: m.routePath,
      pageHeading: `Heading ${m.routePath}`,
      screenshotDataUrl: m.screenshotDataUrl,
      toolbarButtons: [],
    })),
    rtmRows: [],
    testCases: [],
    discoveredApis: [],
    erdEntities: [],
  } as unknown as CompiledSdlcState;
}

describe('W-07: Expanded Widget Oracles, Masked/Viewport Pixel Diff & Axe A11y Audit', () => {
  it('1. Passes all 7 new widget oracles on healthy spa-crud benchmark fixture', async () => {
    const srv = await startSpaCrudFixture({ clean: true });
    const browser = await launchResilientChromium({ headless: true });
    try {
      const report = await widgetBehaviorRunner.runWidgetBehaviorSuite({
        targetUrl: srv.baseUrl,
        routes: ['/'],
        browser,
      });

      for (const cat of NEW_WIDGET_CATEGORIES) {
        const chk = report.checks.find((c) => c.category === cat);
        assert.ok(chk, `Missing check for ${cat}`);
        assert.equal(chk.assertionLevel, 'FUNCTIONAL');
        assert.equal(chk.provenance, 'EMPIRICAL_PLAYWRIGHT');
        assert.equal(chk.verdict, 'PASSED', `Expected ${cat} to PASS, got ${chk.verdict}: ${chk.actualOutcome}`);
      }
      assert.equal(report.newlyDiscoveredBugs.length, 0);
    } finally {
      await browser.close().catch(() => {});
      await srv.close();
    }
  });

  it('2. Fails all 7 new widget oracles when widgets are intentionally broken in spa-crud fixture', async () => {
    const srv = await startSpaCrudFixture({
      clean: true,
      brokenWidgets: NEW_WIDGET_CATEGORIES,
    });
    const browser = await launchResilientChromium({ headless: true });
    try {
      const report = await widgetBehaviorRunner.runWidgetBehaviorSuite({
        targetUrl: srv.baseUrl,
        routes: ['/'],
        browser,
      });

      for (const cat of NEW_WIDGET_CATEGORIES) {
        const chk = report.checks.find((c) => c.category === cat);
        assert.ok(chk, `Missing check for broken ${cat}`);
        assert.equal(chk.assertionLevel, 'FUNCTIONAL');
        assert.equal(chk.provenance, 'EMPIRICAL_PLAYWRIGHT');
        assert.equal(chk.verdict, 'FAILED', `Expected broken ${cat} to FAIL, got ${chk.verdict}`);
        assert.ok(chk.errorReason && chk.errorReason.length > 0, `Expected errorReason for broken ${cat}`);
      }
      assert.ok(report.newlyDiscoveredBugs.length >= 7);
    } finally {
      await browser.close().catch(() => {});
      await srv.close();
    }
  });

  it('3. Pixel-diff ignoreRegions masks dynamic area to 100% parity while unmasked diff fails parity', async () => {
    const baseShot = await createPngDataUrl(20, 20, [20, 40, 80, 255]);
    const changedShot = await createPngDataUrl(20, 20, [20, 40, 80, 255], (buf, w) => {
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
          const i = (y * w + x) * 4;
          buf[i] = 240;
          buf[i + 1] = 240;
          buf[i + 2] = 240;
        }
      }
    });

    const projectId = `w07-mask-${Date.now()}`;
    const state = makeVisualState('W07 Mask Test', 'https://w07-mask.test', [
      { routePath: '/orders', screenshotDataUrl: changedShot },
    ]);
    (state as CompiledSdlcState & { visualBaselineScreenshots?: Record<string, string> }).visualBaselineScreenshots = {
      '/orders': baseShot,
    };

    const unmasked = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(state, projectId);
    assert.equal(unmasked.status, 'MEASURED_PIXEL_DIFF');
    assert.equal(unmasked.diffPixels, 100);
    assert.equal(unmasked.visualParity, 75);

    const masked = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(state, projectId, {
      ignoreRegions: [{ x: 0, y: 0, width: 10, height: 10, label: '#live-clock' }],
    });
    assert.equal(masked.status, 'MEASURED_PIXEL_DIFF');
    assert.equal(masked.diffPixels, 0);
    assert.equal(masked.visualParity, 100);
    assert.equal(masked.routeDiffs?.[0]?.maskedPixelCount, 100);
    assert.equal(masked.routeDiffs?.[0]?.totalPixels, 300);
  });

  it('4. Pixel-diff antiAliasingTolerance suppresses 1px edge smoothing but preserves solid block regressions', async () => {
    // 20x20 image with a sharp vertical edge at x=5 (left dark [20,20,20], right bright [230,230,230])
    // Current image shifts 1px anti-aliasing along x=5 to [120,120,120]
    const baseEdge = await createPngDataUrl(20, 20, [230, 230, 230, 255], (buf, w, h) => {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < 5; x++) {
          const i = (y * w + x) * 4;
          buf[i] = 20;
          buf[i + 1] = 20;
          buf[i + 2] = 20;
        }
      }
    });
    const aaEdge = await createPngDataUrl(20, 20, [230, 230, 230, 255], (buf, w, h) => {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < 5; x++) {
          const i = (y * w + x) * 4;
          buf[i] = 20;
          buf[i + 1] = 20;
          buf[i + 2] = 20;
        }
        const edgeIdx = (y * w + 5) * 4;
        buf[edgeIdx] = 120;
        buf[edgeIdx + 1] = 120;
        buf[edgeIdx + 2] = 120;
      }
    });
    const solidBlock = await createPngDataUrl(20, 20, [230, 230, 230, 255], (buf, w) => {
      for (let y = 0; y < 10; y++) {
        for (let x = 10; x < 20; x++) {
          const i = (y * w + x) * 4;
          buf[i] = 20;
          buf[i + 1] = 20;
          buf[i + 2] = 20;
        }
      }
    });

    const projectId = `w07-aa-${Date.now()}`;
    const stateAa = makeVisualState('W07 AA', 'https://w07-aa.test', [
      { routePath: '/aa', screenshotDataUrl: aaEdge },
    ]);
    (stateAa as CompiledSdlcState & { visualBaselineScreenshots?: Record<string, string> }).visualBaselineScreenshots = {
      '/aa': baseEdge,
    };

    const aaReport = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(stateAa, projectId, {
      antiAliasingTolerance: true,
    });
    assert.equal(aaReport.diffPixels, 0);
    assert.equal(aaReport.visualParity, 100);
    assert.ok((aaReport.routeDiffs?.[0]?.antiAliasedPixelCount || 0) > 0);

    const stateBlock = makeVisualState('W07 Block', 'https://w07-block.test', [
      { routePath: '/aa', screenshotDataUrl: solidBlock },
    ]);
    (stateBlock as CompiledSdlcState & { visualBaselineScreenshots?: Record<string, string> }).visualBaselineScreenshots = {
      '/aa': baseEdge,
    };
    const blockReport = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(stateBlock, projectId, {
      antiAliasingTolerance: true,
    });
    assert.ok((blockReport.diffPixels || 0) > 0, 'Solid block regression must NOT be suppressed by AA tolerance');
  });

  it('5. Captures multi-viewport screenshots (1280/768/390) with maskSelectors and compares per-viewport baselines', async () => {
    const srv = await startSpaCrudFixture({ clean: true });
    const browser = await launchResilientChromium({ headless: true });
    try {
      const capture = await liveMultiToolExecutorService.captureViewportScreenshotsWithMasks({
        targetUrl: srv.baseUrl,
        routes: ['/'],
        viewports: [1280, 768, 390],
        maskSelectors: ['#live-clock'],
        browser,
      });

      assert.ok(capture.screenshotsByViewport[1280]?.['/']);
      assert.ok(capture.screenshotsByViewport[768]?.['/']);
      assert.ok(capture.screenshotsByViewport[390]?.['/']);
      assert.ok(capture.resolvedIgnoreRegions['/@1280px']?.length);
      assert.ok(capture.resolvedIgnoreRegions['/@768px']?.length);
      assert.ok(capture.resolvedIgnoreRegions['/@390px']?.length);

      const state = makeVisualState('W07 Viewports', srv.baseUrl, []);
      const report = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(
        state,
        `w07-vp-${Date.now()}`,
        {
          viewports: [1280, 768, 390],
          maskSelectors: ['#live-clock'],
          ignoreRegionsByRoute: capture.resolvedIgnoreRegions,
          currentScreenshotsByViewport: capture.screenshotsByViewport,
          baselineScreenshotsByViewport: capture.screenshotsByViewport,
        }
      );

      assert.equal(report.status, 'MEASURED_PIXEL_DIFF');
      assert.deepEqual(report.viewportsCompared, [1280, 768, 390]);
      assert.equal(report.routeDiffs?.length, 3);
      assert.equal(report.visualParity, 100);
    } finally {
      await browser.close().catch(() => {});
      await srv.close();
    }
  });

  it('6. Executes @axe-core/playwright accessibility audit and maps severity findings on brokenA11y fixture', async () => {
    const srv = await startSpaCrudFixture({ clean: true, brokenA11y: true });
    const browser = await launchResilientChromium({ headless: true });
    try {
      const audit = await liveMultiToolExecutorService.executeAccessibilityAudit({
        targetUrl: srv.baseUrl,
        routes: ['/'],
        browser,
      });

      assert.equal(audit.status, 'MEASURED_AXE_PLAYWRIGHT');
      assert.equal(audit.provenance, 'EMPIRICAL_PLAYWRIGHT');
      assert.deepEqual(audit.routesChecked, ['/']);
      assert.ok(audit.totalViolations >= 2, `Expected >= 2 axe violations, got ${audit.totalViolations}`);
      assert.ok(
        audit.bySeverity.CRITICAL + audit.bySeverity.HIGH + audit.bySeverity.MEDIUM + audit.bySeverity.LOW ===
          audit.totalViolations
      );
      assert.ok(audit.findings.some((f) => ['CRITICAL', 'HIGH'].includes(f.severity)));
    } finally {
      await browser.close().catch(() => {});
      await srv.close();
    }
  });
});

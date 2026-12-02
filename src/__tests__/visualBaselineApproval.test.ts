/**
 * ONESPEC V5 P1-03 — Visual Regression Diff Overlay PNG & Project-Isolated Baseline Approval Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { NextRequest } from 'next/server';
import { POST as vaultPost } from '../app/api/workspace/vault/route';
import { workspaceVaultService } from '../services/workspaceVaultService';
import { liveMultiToolExecutorService } from '../services/liveMultiToolExecutorService';
import { resolveAssetToBase64 } from '../services/assetStoreService';
import { RunnerTelemetryTab } from '../components/runner/RunnerTelemetryTab';
import { StudioLocaleProvider } from '../lib/i18n';
import type { CompiledSdlcState } from '../services/sdlcCompiler';

async function createSolidPngDataUrl(
  width: number,
  height: number,
  rgba: [number, number, number, number],
  patchRedRect?: { left: number; top: number; width: number; height: number }
): Promise<string> {
  const buf = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inPatch =
        patchRedRect &&
        x >= patchRedRect.left &&
        x < patchRedRect.left + patchRedRect.width &&
        y >= patchRedRect.top &&
        y < patchRedRect.top + patchRedRect.height;
      if (inPatch) {
        buf[idx] = 250;
        buf[idx + 1] = 250;
        buf[idx + 2] = 250;
        buf[idx + 3] = 255;
      } else {
        buf[idx] = rgba[0];
        buf[idx + 1] = rgba[1];
        buf[idx + 2] = rgba[2];
        buf[idx + 3] = rgba[3];
      }
    }
  }
  const png = await sharp(buf, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

function makeCompiledState(
  projectName: string,
  targetUrl: string,
  modules: Array<{ routePath: string; screenshotDataUrl: string }>
): CompiledSdlcState {
  return {
    appName: projectName,
    targetUrl,
    discoveredFeatureModules: modules.map((m, idx) => ({
      moduleId: `MOD-0${idx + 1}`,
      moduleName: `Module ${m.routePath}`,
      routePath: m.routePath,
      pageHeading: `Heading ${m.routePath}`,
      screenshotDataUrl: m.screenshotDataUrl,
      toolbarButtons: ['Filter', 'Export'],
    })),
    rtmRows: [],
    testCases: [],
    discoveredApis: [],
    erdEntities: [],
  } as unknown as CompiledSdlcState;
}

test('P1-03: Pixel mismatch generates red diff overlay PNG, isolated approval records audit trail, and re-run produces 100% parity', async () => {
  const uniqueSuffix = Date.now();
  const projectIdA = `p103-proj-a-${uniqueSuffix}`;
  const projectIdB = `p103-proj-b-${uniqueSuffix}`;
  const assetsDirA = path.resolve(process.cwd(), '.onespec-vault', 'assets', projectIdA);
  const assetsDirB = path.resolve(process.cwd(), '.onespec-vault', 'assets', projectIdB);

  try {
    const baselineShotOrders = await createSolidPngDataUrl(20, 20, [20, 40, 80, 255]);
    const baselineShotDrivers = await createSolidPngDataUrl(20, 20, [30, 90, 50, 255]);
    // Mutate a 10x10 rectangle (100 of 400 pixels = 25% diff => 75% parity)
    const modifiedShotOrders = await createSolidPngDataUrl(20, 20, [20, 40, 80, 255], {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    });

    workspaceVaultService.saveProjectState({
      projectId: projectIdA,
      projectName: 'P1-03 Test Project A',
      targetUrl: 'https://project-a.example.test',
      compiledState: makeCompiledState('P1-03 Test Project A', 'https://project-a.example.test', [
        { routePath: '/orders', screenshotDataUrl: baselineShotOrders },
        { routePath: '/drivers', screenshotDataUrl: baselineShotDrivers },
      ]),
      createSnapshot: true,
    });

    workspaceVaultService.saveProjectState({
      projectId: projectIdB,
      projectName: 'P1-03 Test Project B',
      targetUrl: 'https://project-b.example.test',
      compiledState: makeCompiledState('P1-03 Test Project B', 'https://project-b.example.test', [
        { routePath: '/orders', screenshotDataUrl: baselineShotOrders },
      ]),
      createSnapshot: true,
    });

    // 1. Run Engine 3 against modified /orders screenshot for Project A
    const stateWithChangeA = makeCompiledState('P1-03 Test Project A', 'https://project-a.example.test', [
      { routePath: '/orders', screenshotDataUrl: modifiedShotOrders },
      { routePath: '/drivers', screenshotDataUrl: baselineShotDrivers },
    ]);
    const diffReportA = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(
      stateWithChangeA,
      projectIdA
    );

    assert.equal(diffReportA.status, 'MEASURED_PIXEL_DIFF');
    assert.equal(diffReportA.provenance, 'MEASURED_PIXEL_DIFF');
    assert.ok(
      typeof diffReportA.visualParity === 'number' && diffReportA.visualParity < 100,
      `Expected parity < 100 when pixels differ, got ${diffReportA.visualParity}`
    );
    assert.equal(diffReportA.diffPixels, 100);
    assert.ok(diffReportA.diffOverlayAssetUrl?.startsWith(`/api/manual-assets/${projectIdA}/`));

    const ordersDiff = diffReportA.routeDiffs?.find((d) => d.routePath === '/orders');
    assert.ok(ordersDiff, 'Expected /orders route diff entry');
    assert.equal(ordersDiff.diffPixelCount, 100);
    assert.equal(ordersDiff.totalPixels, 400);
    assert.equal(ordersDiff.visualParity, 75);
    assert.deepEqual(ordersDiff.dimensionDelta, {
      baseline: { width: 20, height: 20 },
      current: { width: 20, height: 20 },
      widthDiff: 0,
      heightDiff: 0,
    });

    // Verify generated diff overlay PNG has high-contrast red highlight pixels at (0,0)
    const overlayBase64 = resolveAssetToBase64(ordersDiff.diffOverlayAssetUrl || '');
    assert.ok(overlayBase64, 'Diff overlay PNG asset must resolve from disk');
    const overlayBuf = Buffer.from(overlayBase64.split(',')[1], 'base64');
    const overlayRaw = await sharp(overlayBuf).ensureAlpha().raw().toBuffer();
    assert.ok(overlayRaw[0] >= 220 && overlayRaw[1] < 100 && overlayRaw[2] < 100, 'Changed pixel must be red');

    // 2. Approve visual baseline strictly for (projectIdA, '/orders') via POST /api/workspace/vault
    const req = new NextRequest('http://localhost/api/workspace/vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'approve-visual-baseline',
        projectId: projectIdA,
        routePath: '/orders',
        screenshotDataUrl: ordersDiff.currentAssetUrl,
        approvedBy: 'Rina Kusuma',
        role: 'Lead QA Architect',
      }),
    });
    const res = await vaultPost(req);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      success: boolean;
      approval: {
        projectId: string;
        routePath: string;
        approvedBy: string;
        role: string;
        approvedAt: string;
        previousAssetHash: string | null;
        newAssetHash: string;
      };
    };
    assert.equal(body.success, true);
    assert.equal(body.approval.projectId, projectIdA);
    assert.equal(body.approval.routePath, '/orders');
    assert.equal(body.approval.approvedBy, 'Rina Kusuma');
    assert.equal(body.approval.role, 'Lead QA Architect');
    assert.ok(body.approval.approvedAt);
    assert.match(body.approval.previousAssetHash || '', /^[0-9a-f]{64}$/);
    assert.match(body.approval.newAssetHash, /^[0-9a-f]{64}$/);
    assert.notEqual(body.approval.previousAssetHash, body.approval.newAssetHash);

    // 3. Assert project B & project A other route ('/drivers') were NOT mutated
    const refreshedA = workspaceVaultService.getProject(projectIdA);
    const refreshedB = workspaceVaultService.getProject(projectIdB);
    assert.ok(refreshedA?.approvedVisualBaselines?.['/orders']);
    assert.equal(refreshedA?.approvedVisualBaselines?.['/drivers'], undefined);
    assert.equal(refreshedB?.approvedVisualBaselines, undefined);
    assert.equal(refreshedB?.visualBaselineAuditTrail, undefined);
    assert.equal(refreshedA?.visualBaselineAuditTrail?.length, 1);

    // 4. Re-run Engine 3 on Project A against modifiedShotOrders -> 100% parity!
    const rerunA = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(
      stateWithChangeA,
      projectIdA
    );
    assert.equal(rerunA.status, 'MEASURED_PIXEL_DIFF');
    assert.equal(rerunA.provenance, 'MEASURED_PIXEL_DIFF');
    assert.equal(rerunA.visualParity, 100);
    assert.equal(rerunA.visualParityPercent, 100);
    assert.equal(rerunA.diffPixels, 0);
    assert.equal(rerunA.diffOverlayAssetUrl, null);
    const approvedOrderRoute = rerunA.routeDiffs?.find((d) => d.routePath === '/orders');
    assert.equal(approvedOrderRoute?.approvedBy, 'Rina Kusuma');
    assert.equal(approvedOrderRoute?.visualParity, 100);

    // 5. Re-run Engine 3 on Project B with modifiedShotOrders -> STILL shows diff (75%), zero bleed from Project A!
    const stateWithChangeB = makeCompiledState('P1-03 Test Project B', 'https://project-b.example.test', [
      { routePath: '/orders', screenshotDataUrl: modifiedShotOrders },
    ]);
    const rerunB = await liveMultiToolExecutorService.executeEngine3VisualDomDiff(
      stateWithChangeB,
      projectIdB
    );
    assert.equal(rerunB.visualParity, 75);
    assert.equal(rerunB.diffPixels, 100);

    // 6. Verify RunnerTelemetryTab renders 3-column diff comparison + approval CTA cleanly
    const html = renderToStaticMarkup(
      React.createElement(
        StudioLocaleProvider,
        null,
        React.createElement(RunnerTelemetryTab, {
          isId: false,
          functionalResults: [],
          passedCount: 0,
          warningCount: 0,
          failedCount: 0,
          executedCount: 0,
          notRunCount: 0,
          smokeOnlyCount: 0,
          passRatePercent: undefined,
          executionCoveragePercent: 0,
          releaseGateVerdict: undefined,
          totalCases: 0,
          isK6Probe: false,
          selectedVus: 10,
          selectedDuration: 10,
          e3: diffReportA,
          epCount: 0,
          visualParityPercent: diffReportA.visualParityPercent,
          e3ShiftedPins: diffReportA.visualCalloutPinsShifted,
          pipelineViewMode: 'CARDS',
          setPipelineViewMode: () => {},
          effectiveTargetUrl: 'https://project-a.example.test',
          handleDownloadMigrationSql: () => {},
          isRunningAll: false,
          activeRunningStageIndex: -1,
          onSelectStage: () => {},
          activeProjectId: projectIdA,
          onApproveVisualBaseline: async () => {},
        })
      )
    );

    assert.ok(html.includes('runner-visual-diff-comparison-panel'));
    assert.ok(html.includes('Baseline'));
    assert.ok(html.includes('Current'));
    assert.ok(html.includes('Diff Overlay'));
    assert.ok(html.includes('Approve Visual Baseline'));
    assert.ok(html.includes('approve-visual-baseline-btn-'));
    assert.equal(html.includes('src=""'), false, 'Rendered HTML must never contain empty img src');

    // 7. Unknown project returns 404
    const notFoundRes = await vaultPost(
      new NextRequest('http://localhost/api/workspace/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'approve-visual-baseline',
          projectId: 'non-existent-p103-project',
          routePath: '/orders',
          screenshotDataUrl: baselineShotOrders,
        }),
      })
    );
    assert.equal(notFoundRes.status, 404);
  } finally {
    workspaceVaultService.deleteProject(projectIdA);
    workspaceVaultService.deleteProject(projectIdB);
    fs.rmSync(assetsDirA, { recursive: true, force: true });
    fs.rmSync(assetsDirB, { recursive: true, force: true });
  }
});

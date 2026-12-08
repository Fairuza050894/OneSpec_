/**
 * ONESPEC SDLC STUDIO — ASSET STORE SERVICE & DEDUPLICATION TEST SUITE
 * Verifies P0 Performance Fix:
 * 1. Externalizes inline base64 screenshots to disk (.onespec-vault/assets/<slug>/<hash>.<ext>)
 * 2. Deduplicates identical base64 frames via SHA-256 (16-char fingerprint)
 * 3. Enforces strict anti-path-traversal security
 * 4. Verifies >90% reduction in serialized JSON state size
 * 5. Verifies roundtrip resolution for standalone document export
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  persistBase64ScreenshotToDisk,
  externalizeStateScreenshots,
  resolveAssetToBase64,
  getVaultAssetsRootDir,
} from '../services/assetStoreService';
import { GET as manualAssetsGet } from '../app/api/manual-assets/[...path]/route';
import { NextRequest } from 'next/server';

// 1x1 transparent PNG base64
const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// Simulated realistic 50KB JPEG base64 payload
const SAMPLE_BINARY = Buffer.alloc(50 * 1024, 0xab);
const REALISTIC_JPEG_BASE64 = `data:image/jpeg;base64,${SAMPLE_BINARY.toString('base64')}`;

describe('P0 Performance Fix: Asset Store Service & Screenshot Externalization', () => {
  const testProjectSlug = 'unit-test-perf-project';

  it('1. Persists base64 screenshot to disk and deduplicates via SHA-256 hash', () => {
    const url1 = persistBase64ScreenshotToDisk(TINY_PNG_BASE64, testProjectSlug);
    assert.ok(url1.startsWith(`/api/manual-assets/${testProjectSlug}/`), 'Must return /api/manual-assets/... URL');
    assert.ok(url1.endsWith('.png'), 'Must preserve PNG extension');

    // Extract filename and check physical existence
    const fileName = path.basename(url1);
    const expectedDiskPath = path.join(getVaultAssetsRootDir(), testProjectSlug, fileName);
    assert.ok(fs.existsSync(expectedDiskPath), 'Physical image file must exist in .onespec-vault/assets/');

    const stat1 = fs.statSync(expectedDiskPath);
    assert.ok(stat1.size > 0, 'Saved file must not be empty');

    // Deduplication check: persisting the exact same payload must return the identical URL
    const url2 = persistBase64ScreenshotToDisk(TINY_PNG_BASE64, testProjectSlug);
    assert.equal(url1, url2, 'Identical base64 data must map to the same SHA-256 asset URL');

    // Persisting with whitespace/padding must also yield the exact same file
    const url3 = persistBase64ScreenshotToDisk(`  ${TINY_PNG_BASE64}  `, testProjectSlug);
    assert.equal(url1, url3, 'Trimmed base64 data must yield the same asset URL');
  });

  it('2. Enforces strict anti-path-traversal protection in resolveAssetToBase64', () => {
    // Malicious traversal attempts
    const maliciousPaths = [
      '/api/manual-assets/../../.env',
      '/api/manual-assets/../../../etc/passwd',
      `/api/manual-assets/${testProjectSlug}/../../.env`,
      `/api/manual-assets/${testProjectSlug}/..%2f..%2f.env`,
    ];

    for (const badPath of maliciousPaths) {
      const resolved = resolveAssetToBase64(badPath);
      assert.equal(resolved, undefined, `Path traversal attempt must be blocked: ${badPath}`);
    }
  });

  it('3. Serves disk assets through /api/manual-assets route with immutable caching & blocks traversal', async () => {
    // First persist a valid asset
    const assetUrl = persistBase64ScreenshotToDisk(TINY_PNG_BASE64, testProjectSlug);
    const fileName = path.basename(assetUrl);

    // Call GET route for the valid file
    const req = new NextRequest(`http://localhost:3000${assetUrl}`);
    const res = await manualAssetsGet(req, {
      params: Promise.resolve({ path: [testProjectSlug, fileName] }),
    });

    assert.equal(res.status, 200, 'Valid asset must return HTTP 200');
    assert.equal(res.headers.get('Content-Type'), 'image/png');
    assert.equal(res.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');

    // Call GET route with path traversal
    const badReq = new NextRequest('http://localhost:3000/api/manual-assets/../../.env');
    const badRes = await manualAssetsGet(badReq, {
      params: Promise.resolve({ path: ['..', '..', '.env'] }),
    });
    assert.equal(badRes.status, 403, 'Path traversal must return HTTP 403 Forbidden');
  });

  it('6. Next rewrites keep manual assets local while proxying other API paths', () => {
    const config = fs.readFileSync(path.join(process.cwd(), 'next.config.ts'), 'utf8');
    assert.match(config, /source:\s*'\/api\/:path\(\(\?!manual-assets/);
    assert.match(config, /destination:\s*'\/api\/manual-assets\/:path\*'/);
  });

  it('4. Roundtrip resolution: resolveAssetToBase64 reconstructs valid data URL for offline docs', () => {
    const assetUrl = persistBase64ScreenshotToDisk(TINY_PNG_BASE64, testProjectSlug);
    const resolvedDataUrl = resolveAssetToBase64(assetUrl);

    assert.ok(resolvedDataUrl, 'Resolved data URL must not be undefined');
    assert.ok(resolvedDataUrl.startsWith('data:image/png;base64,'), 'Must return proper MIME base64 URL');

    // If already a data URL, it should return as-is
    assert.equal(resolveAssetToBase64(TINY_PNG_BASE64), TINY_PNG_BASE64);

    // Non-existent asset returns undefined
    assert.equal(resolveAssetToBase64('/api/manual-assets/test-project/non-existent-999.jpg'), undefined);
  });

  it('5. externalizeStateScreenshots shrinks serialized JSON size by >90%', () => {
    // Construct mock state with 15 duplicate 50KB screenshots
    const moduleCount = 15;
    const mockState = {
      appName: 'Heavy Screenshot App',
      targetUrl: 'https://staging.enterprise.com',
      discoveredFeatureModules: Array.from({ length: moduleCount }).map((_, idx) => ({
        moduleId: `MOD-${String(idx + 1).padStart(2, '0')}`,
        moduleName: `Module ${idx + 1}`,
        routePath: `/module-${idx + 1}`,
        screenshotDataUrl: REALISTIC_JPEG_BASE64,
        screenshotUrl: REALISTIC_JPEG_BASE64,
      })),
      userManuals: Array.from({ length: moduleCount }).map((_, idx) => ({
        moduleId: `MOD-${String(idx + 1).padStart(2, '0')}`,
        moduleName: `Manual Module ${idx + 1}`,
        routePath: `/module-${idx + 1}`,
        screenshotDataUrl: REALISTIC_JPEG_BASE64,
      })),
      systemIr: {
        modules: Array.from({ length: moduleCount }).map((_, idx) => ({
          moduleId: `MOD-${String(idx + 1).padStart(2, '0')}`,
          routePath: `/module-${idx + 1}`,
          verifiedScreenshot: REALISTIC_JPEG_BASE64,
        })),
      },
    };

    const initialJson = JSON.stringify(mockState);
    const initialSize = Buffer.byteLength(initialJson, 'utf8');

    // Total base64 data: 15 * 4 = 60 copies of ~68KB base64 string = ~4 MB
    assert.ok(initialSize > 3 * 1024 * 1024, `Initial state size (${initialSize} bytes) must exceed 3MB`);

    // Externalize screenshots
    const externalized = externalizeStateScreenshots(mockState, testProjectSlug);
    const externalizedJson = JSON.stringify(externalized);
    const newSize = Buffer.byteLength(externalizedJson, 'utf8');

    // Verify all screenshot properties are now URLs
    for (const m of externalized.discoveredFeatureModules) {
      assert.ok(m.screenshotDataUrl.startsWith(`/api/manual-assets/${testProjectSlug}/`));
      assert.ok(m.screenshotUrl.startsWith(`/api/manual-assets/${testProjectSlug}/`));
    }
    for (const um of externalized.userManuals) {
      assert.ok(um.screenshotDataUrl.startsWith(`/api/manual-assets/${testProjectSlug}/`));
    }
    for (const mod of externalized.systemIr.modules) {
      assert.ok(mod.verifiedScreenshot.startsWith(`/api/manual-assets/${testProjectSlug}/`));
    }

    // Verify size reduction is > 90%
    const reductionRatio = 1 - newSize / initialSize;
    assert.ok(
      reductionRatio >= 0.90,
      `State size must shrink by at least 90%. Got ${(reductionRatio * 100).toFixed(2)}% (from ${initialSize} to ${newSize} bytes)`
    );
  });

  it('6. Idempotency: running externalizeStateScreenshots multiple times is safe and stable', () => {
    const assetUrl = `/api/manual-assets/${testProjectSlug}/abcd1234efgh5678.jpg`;
    const state = {
      screenshotDataUrl: assetUrl,
      modules: [{ screenshot: assetUrl }],
    };

    const pass1 = externalizeStateScreenshots(state, testProjectSlug);
    const pass2 = externalizeStateScreenshots(pass1, testProjectSlug);

    assert.equal(pass2.screenshotDataUrl, assetUrl);
    assert.equal(pass2.modules[0].screenshot, assetUrl);
  });
});

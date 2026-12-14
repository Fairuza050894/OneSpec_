/**
 * ONESPEC V5 W-13 — Explicit Non-Web Scope Declaration (Option A) Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NON_WEB_SCOPE_STATEMENT } from '../lib/isoClaims';
import { computeCoverageModel } from '../lib/coverageModel';
import { CoverageCard } from '../components/ui/CoverageCard';
import { StudioLocaleProvider, getTranslation } from '../lib/i18n';

test('W-13: Desktop/mobile apps are explicitly declared out-of-scope in CoverageCard and excluded from web coverage denominator', () => {
  assert.equal(NON_WEB_SCOPE_STATEMENT.desktopMobileSupported, false);
  assert.equal(NON_WEB_SCOPE_STATEMENT.status, 'OUT_OF_SCOPE');
  assert.equal(NON_WEB_SCOPE_STATEMENT.excludedFromCoverageDenominator, true);

  const summary = computeCoverageModel({ inputs: { hasRepo: false } });
  assert.equal(summary.totalWeight, 100);
  assert.equal(summary.layers.length, 10);

  const html = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(CoverageCard, { summary, benchmarkReport: null })
    )
  );
  assert.ok(html.includes('data-testid="coverage-nonweb-scope"'));
  assert.ok(html.includes('Desktop/mobile apps: not yet supported'));
  assert.equal(getTranslation('id').coverageModel.nonWebScopeLabel, 'Aplikasi desktop/mobile: belum didukung');
});

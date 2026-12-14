/**
 * ONESPEC V5 W-12 — Honest Locator Verification Wording Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  synthesizeVerifiedPlaywrightSpec,
  extractLocatorVerifications,
} from '../services/testing/playwrightRealRunner';
import { LOCATOR_VERIFICATION_CLAIM } from '../lib/isoClaims';
import type { SystemIR } from '../types/systemIr';

test('W-12: Generated Playwright spec avoids blanket "Verified Locators" claim and reports per-locator verified boolean', () => {
  const systemIr = {
    appName: 'W12 App',
    targetUrl: 'http://127.0.0.1:3000',
    modules: [
      {
        moduleId: 'MOD-01',
        name: 'Orders',
        routePath: '/orders',
        summary: 'Orders',
        primaryControls: [
          {
            controlId: 'C-1',
            label: 'Submit',
            selector: 'button#submit',
            stableSelector: '[data-testid="submit"]',
            verified: true,
          },
          {
            controlId: 'C-2',
            label: 'Missing',
            selector: 'button#does-not-exist-anywhere',
            verified: false,
          },
        ],
      },
    ],
    endpoints: [],
    entities: [],
  } as unknown as SystemIR;

  const spec = synthesizeVerifiedPlaywrightSpec(systemIr, 'http://127.0.0.1:3000');
  assert.equal(spec.includes('Verified Locators'), false);
  assert.ok(spec.includes(LOCATOR_VERIFICATION_CLAIM.allowedWording));

  const verifications = extractLocatorVerifications(systemIr);
  assert.equal(verifications.length, 2);
  assert.equal(verifications[0].verified, true);
  assert.equal(verifications[1].verified, false);
});

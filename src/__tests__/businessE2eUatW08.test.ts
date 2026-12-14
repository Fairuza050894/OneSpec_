/**
 * ONESPEC V5 W-08 — Record -> Edit -> Run Business E2E & UAT Acceptance Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { convertJourneyToGherkinDraft } from '../services/crawler/journeyRecorder';
import { runScenarioWithFlakeQuarantine } from '../services/testing/executionProfileService';
import {
  compileStakeholderGherkinToPlaywright,
  evaluateUatAcceptance,
} from '../services/testing/gherkinToPlaywright';
import type { RecordedJourney } from '../types/journey';
import type { SystemIR } from '../types/systemIr';

function makeSampleJourney(): RecordedJourney {
  return {
    journeyId: 'JRN-W08-01',
    projectId: 'proj-w08',
    projectSlug: 'w08-app',
    title: 'Create Customer Order',
    moduleName: 'Orders',
    startUrl: 'http://127.0.0.1:3000/orders',
    finalUrl: 'http://127.0.0.1:3000/orders',
    startedAt: '2026-12-14T10:00:00.000Z',
    completedAt: '2026-12-14T10:00:05.000Z',
    uatEvidenceRows: [],
    provenance: 'EMPIRICAL_JOURNEY_RECORDING',
    steps: [
      {
        stepIndex: 1,
        action: 'navigate',
        url: 'http://127.0.0.1:3000/orders',
        routePath: '/orders',
        moduleName: 'Orders',
        targetLabel: 'Orders Page',
        timestamp: 1000,
        isoTimestamp: '2026-12-14T10:00:01.000Z',
        locatorCandidates: [
          { strategy: 'css', expression: "page.locator('body')", rawSelector: 'body', uniqueCount: 1 },
        ],
        primaryLocator: "page.locator('body')",
        isSensitive: false,
        triggeredApis: [],
        verdict: 'RECORDED',
      },
      {
        stepIndex: 2,
        action: 'fill',
        url: 'http://127.0.0.1:3000/orders',
        routePath: '/orders',
        moduleName: 'Orders',
        targetLabel: 'Customer Name',
        inputValueMasked: 'Acme Partner',
        timestamp: 2000,
        isoTimestamp: '2026-12-14T10:00:02.000Z',
        locatorCandidates: [
          {
            strategy: 'getByTestId',
            expression: "page.getByTestId('customer-input')",
            rawSelector: '[data-testid="customer-input"]',
            uniqueCount: 1,
          },
        ],
        primaryLocator: "page.getByTestId('customer-input')",
        isSensitive: false,
        triggeredApis: [],
        verdict: 'RECORDED',
      },
      {
        stepIndex: 3,
        action: 'click',
        url: 'http://127.0.0.1:3000/orders',
        routePath: '/orders',
        moduleName: 'Orders',
        targetLabel: 'Create Order',
        timestamp: 3000,
        isoTimestamp: '2026-12-14T10:00:03.000Z',
        locatorCandidates: [
          {
            strategy: 'getByTestId',
            expression: "page.getByTestId('submit-order')",
            rawSelector: '[data-testid="submit-order"]',
            uniqueCount: 1,
          },
        ],
        primaryLocator: "page.getByTestId('submit-order')",
        isSensitive: false,
        triggeredApis: [
          {
            method: 'POST',
            url: 'http://127.0.0.1:3000/api/orders',
            path: '/api/orders',
            status: 201,
            latencyMs: 12,
            timestamp: 3010,
            headersRedacted: {},
          },
        ],
        verdict: 'RECORDED',
      },
    ],
  };
}

function makeSystemIr(): SystemIR {
  return {
    appName: 'W08 Test App',
    targetUrl: 'http://127.0.0.1:3000',
    modules: [
      {
        moduleId: 'MOD-01',
        name: 'Orders',
        routePath: '/orders',
        summary: 'Orders module',
        primaryControls: [
          { controlId: 'C1', label: 'Customer Name', selector: '[data-testid="customer-input"]', stableSelector: '[data-testid="customer-input"]', category: 'INPUT_FIELD' },
          { controlId: 'C2', label: 'Create Order', selector: '[data-testid="submit-order"]', stableSelector: '[data-testid="submit-order"]', category: 'SUBMIT' },
        ],
      },
    ],
    endpoints: [{ endpointId: 'EP-1', method: 'POST', path: '/api/orders', moduleId: 'MOD-01' }],
    entities: [],
  } as unknown as SystemIR;
}

test('W-08: Record -> Edit -> Run quarantines flaky scenarios, enforces ONESPEC_TEST_ prefix, keeps unmapped BLOCKED_UNMAPPED, and requires named approval', async () => {
  const journey = makeSampleJourney();
  const draft = convertJourneyToGherkinDraft(journey, {
    3: 'order confirmation is displayed with status CREATED',
  });

  assert.equal(draft.testDataPrefix, 'ONESPEC_TEST_');
  assert.ok(draft.featureText.includes('ONESPEC_TEST_Acme_Partner'));
  assert.ok(draft.featureText.includes('Then order confirmation is displayed with status CREATED'));
  assert.ok(draft.pageObjectCode.includes('class'));

  // Unmapped Gherkin step must remain BLOCKED_UNMAPPED
  const unmappedSpecs = compileStakeholderGherkinToPlaywright({
    humanStakeholderNotes: `Feature: Unmapped\n  Scenario: Unknown Action\n    When user teleports to Mars\n    Then Mars base opens`,
    systemIr: makeSystemIr(),
    targetUrl: 'http://127.0.0.1:3000',
  });
  assert.equal(unmappedSpecs[0]?.status, 'BLOCKED_UNMAPPED');

  // 3x execution with flaky attempt -> FLAKY, quarantined: true, countedAsPassed: false
  const flakyResult = await runScenarioWithFlakeQuarantine(
    { scenarioId: 'UAT-FLAKY', title: 'Flaky Checkout' },
    async (attempt) => ({
      status: attempt === 2 ? 'FAILED' : 'PASSED',
      durationMs: 25,
      tracePath: `artifacts/trace-${attempt}.zip`,
      videoPath: `artifacts/video-${attempt}.webm`,
      screenshotPath: `artifacts/shot-${attempt}.png`,
    })
  );
  assert.equal(flakyResult.attempts.length, 3);
  assert.equal(flakyResult.finalStatus, 'FLAKY');
  assert.equal(flakyResult.quarantined, true);
  assert.equal(flakyResult.countedAsPassed, false);
  assert.equal(flakyResult.evidenceArtifacts.traces.length, 3);
  assert.equal(flakyResult.evidenceArtifacts.videos.length, 3);

  // Clean 3/3 pass
  const passResult = await runScenarioWithFlakeQuarantine(
    { scenarioId: 'UAT-PASS', title: 'Stable Order Creation' },
    async (attempt) => ({
      status: 'PASSED',
      durationMs: 18,
      tracePath: `artifacts/pass-trace-${attempt}.zip`,
    })
  );
  assert.equal(passResult.finalStatus, 'PASSED');
  assert.equal(passResult.countedAsPassed, true);

  // Named approval gating
  assert.equal(evaluateUatAcceptance([flakyResult, passResult], {
    approverName: 'Budi Santoso',
    approverRole: 'QA Lead',
    approvedAt: '2026-12-14T12:00:00Z',
  }).status, 'REJECTED');

  assert.equal(evaluateUatAcceptance([passResult], null).status, 'PENDING_APPROVAL');

  const accepted = evaluateUatAcceptance([passResult], {
    approverName: 'Budi Santoso',
    approverRole: 'QA Lead',
    approvedAt: '2026-12-14T12:00:00Z',
  });
  assert.equal(accepted.status, 'ACCEPTED');
  assert.equal(accepted.testDataPrefix, 'ONESPEC_TEST_');
  assert.equal(accepted.cleanupRequired, true);
});

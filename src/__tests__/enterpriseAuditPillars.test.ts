/**
 * ONESPEC V5 — Empirical Enterprise Capability Pillars (>80% Automation, >70% Docs, >80% Dissection) & Facade Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runGroundTruthBenchmark } from '../services/benchmark/groundTruthBenchmarkService';
import { enterpriseQualityFacade } from '../services/enterpriseQualityFacade';
import { GET as qualityAuditGet } from '../app/api/quality/audit/route';
import { CoverageCard } from '../components/ui/CoverageCard';
import { computeCoverageModel } from '../lib/coverageModel';
import { StudioLocaleProvider } from '../lib/i18n';

test('Enterprise ISO Pillars: empirical benchmark proves >80% automation, >70% documentation, >80% system dissection', async () => {
  const report = await runGroundTruthBenchmark({ writeLatest: true });
  assert.ok(report.enterprisePillars, 'enterprisePillars must be computed');

  const { automationTesting, documentationGeneration, systemDissection } = report.enterprisePillars;
  assert.ok(automationTesting.scorePercent >= 80, `Expected automation >= 80%, got ${automationTesting.scorePercent}%`);
  assert.equal(automationTesting.passedTarget, true);
  assert.equal(automationTesting.a11yAuditExecuted, true);

  assert.ok(documentationGeneration.scorePercent >= 70, `Expected documentation >= 70%, got ${documentationGeneration.scorePercent}%`);
  assert.equal(documentationGeneration.passedTarget, true);
  assert.equal(documentationGeneration.artifactsGenerated, 7);

  assert.ok(systemDissection.scorePercent >= 80, `Expected dissection >= 80%, got ${systemDissection.scorePercent}%`);
  assert.equal(systemDissection.passedTarget, true);
  assert.ok(systemDissection.repoDependencyGraphEdges > 0);

  // Facade + API route
  const facadeSummary = enterpriseQualityFacade.readLatestBenchmarkReport();
  assert.equal(facadeSummary.provenance, 'EMPIRICAL_PLAYWRIGHT');
  assert.ok(facadeSummary.benchmark?.enterprisePillars);

  const apiRes = await qualityAuditGet(new NextRequest('http://localhost:3000/api/quality/audit'));
  assert.equal(apiRes.status, 200);
  const apiJson = (await apiRes.json()) as { success: boolean; enterprisePillars?: unknown };
  assert.equal(apiJson.success, true);
  assert.ok(apiJson.enterprisePillars);

  // CoverageCard renders 3-pillar telemetry
  const summary = computeCoverageModel({ inputs: { hasRepo: false } });
  const html = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(CoverageCard, { summary, benchmarkReport: report })
    )
  );
  assert.ok(html.includes('data-testid="coverage-enterprise-pillars"'));
});

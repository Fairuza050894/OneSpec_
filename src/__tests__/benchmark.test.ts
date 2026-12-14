import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runGroundTruthBenchmark } from '../services/benchmark/groundTruthBenchmarkService';
import { computeCoverageModel } from '../lib/coverageModel';
import { CoverageCard } from '../components/ui/CoverageCard';
import { StudioLocaleProvider, getTranslation } from '../lib/i18n';

test('W-06 Ground-Truth Benchmark: detects seeded defects, yields 0 clean high findings, reflects defect removal, and renders separately on CoverageCard', async () => {
  const full = await runGroundTruthBenchmark({ writeLatest: true });
  assert.equal(full.passedThreshold, true);
  assert.equal(full.defects.seededTotal, 12);
  assert.equal(full.defects.detectedTotal, 12);
  assert.equal(full.defects.detectionRate, 1);
  assert.equal(full.defects.cleanFixtureHighFindings, 0);
  assert.equal(full.defects.falsePositiveRate, 0);
  assert.equal(full.discovery.pages.recall, 1);
  assert.equal(full.discovery.endpoints.recall, 1);
  assert.equal(full.discovery.endpoints.precision, 1);
  assert.equal(full.discovery.widgets.recall, 1);
  assert.equal(full.tests.runs, 3);
  assert.equal(full.tests.flakeRate, 0);

  const latestPath = path.join(process.cwd(), 'benchmarks', 'results', 'latest.json');
  assert.equal(fs.existsSync(latestPath), true);

  // Removing one seeded defect (DEF-06) must measurably change detection output
  const reduced = await runGroundTruthBenchmark({
    apiOptions: { disabledDefects: ['DEF-06'] },
    writeLatest: false,
  });
  assert.equal(reduced.defects.detectedTotal, full.defects.detectedTotal - 1);
  assert.equal(reduced.defects.perDefect.find((d) => d.id === 'DEF-06')?.detected, false);

  // CoverageCard separates "Terukur pada benchmark" / "Measured on benchmark" from "Estimasi" / "Estimated"
  const summary = computeCoverageModel({ inputs: { hasRepo: false } });
  const htmlEn = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(CoverageCard, { summary, benchmarkReport: full })
    )
  );
  assert.ok(htmlEn.includes('Measured on benchmark'));
  assert.ok(htmlEn.includes('Estimated (Input Model)'));
  assert.ok(htmlEn.includes('100%'));

  const htmlNull = renderToStaticMarkup(
    React.createElement(
      StudioLocaleProvider,
      null,
      React.createElement(CoverageCard, { summary, benchmarkReport: null })
    )
  );
  assert.ok(htmlNull.includes('Measured on benchmark'));
  assert.ok(htmlNull.includes('Estimated (Input Model)'));
  assert.ok(htmlNull.includes('NOT_RUN'));
  assert.equal(getTranslation('id').coverageModel.benchmarkSectionLabel, 'Terukur pada benchmark');
  assert.equal(getTranslation('id').coverageModel.estimatedSectionLabel, 'Estimasi (Model Input)');
});

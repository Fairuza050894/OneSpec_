import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCoverageModel } from '../lib/coverageModel';
import { w06CoverageFixture } from './fixtures/w06CoverageBenchmark';

test('W-06 synthetic coverage fixture matches explicit layer ground truth', () => {
  const measured = computeCoverageModel(w06CoverageFixture.input);
  const errors = Object.entries(w06CoverageFixture.groundTruth).map(([layer, expected]) => {
    const actual = measured.layers.find((item) => item.layer === layer)?.ceilingForInputs;
    assert.notEqual(actual, undefined, `missing measured layer ${layer}`);
    assert.ok(Math.abs(actual! - expected!) <= 0.000001, `${layer}: expected ${expected}, got ${actual}`);
    return Math.abs(actual! - expected!);
  });

  assert.equal(errors.length, 3);
  assert.equal(errors.reduce((sum, error) => sum + error, 0), 0);
  assert.equal(measured.layers.find((item) => item.layer === 'API_SURFACE')?.verified, 0.7);
  assert.equal(measured.layers.find((item) => item.layer === 'DATABASE')?.verified, 0.9);
  assert.equal(measured.overallVerifiedPercent < 100, true);
});

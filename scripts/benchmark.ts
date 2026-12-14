import { runGroundTruthBenchmark } from '../src/services/benchmark/groundTruthBenchmarkService';

async function main() {
  const minArg = process.argv.find((arg) => arg.startsWith('--min-detection-rate='));
  const minThreshold = minArg ? Number(minArg.split('=')[1]) : 0.75;

  const report = await runGroundTruthBenchmark({
    minDetectionRateThreshold: Number.isFinite(minThreshold) ? minThreshold : 0.75,
    writeLatest: true,
  });

  console.log(JSON.stringify(report, null, 2));

  if (!report.passedThreshold) {
    console.error(
      `Benchmark failed threshold: detectionRate=${report.defects.detectionRate} (min=${report.minDetectionRateThreshold}), cleanHighFindings=${report.defects.cleanFixtureHighFindings}`
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Benchmark execution error:', err);
  process.exit(1);
});

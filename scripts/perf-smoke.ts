import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/server/index';
import { buildModuleDependencyGraph } from '../src/services/repo/dependencyGraph';

interface SampleSummary {
  count: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  meanMs: number;
}

function summarize(samples: number[]): SampleSummary {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(3)),
    p50Ms: Number(at(0.5).toFixed(3)),
    p95Ms: Number(at(0.95).toFixed(3)),
    p99Ms: Number(at(0.99).toFixed(3)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(3)),
    meanMs: Number((sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(3)),
  };
}

async function main(): Promise<void> {
  const thresholdMs = Number(process.env.ONESPEC_PERF_P95_MS || 100);
  const app = await createApp();
  await app.ready();
  const healthSamples: number[] = [];
  for (let i = 0; i < 100; i += 1) {
    const start = performance.now();
    const res = await app.inject({ method: 'GET', url: '/health' });
    healthSamples.push(performance.now() - start);
    if (res.statusCode !== 200) throw new Error(`/health returned ${res.statusCode}`);
  }
  const readySamples: number[] = [];
  for (let i = 0; i < 25; i += 1) {
    const start = performance.now();
    const res = await app.inject({ method: 'GET', url: '/health/ready' });
    readySamples.push(performance.now() - start);
    if (res.statusCode !== 200) throw new Error(`/health/ready returned ${res.statusCode}`);
  }
  const graphSamples: number[] = [];
  let graphNodes = 0;
  for (let i = 0; i < 3; i += 1) {
    const start = performance.now();
    const graph = buildModuleDependencyGraph(process.cwd());
    graphSamples.push(performance.now() - start);
    graphNodes = graph.nodes.length;
  }
  await app.close();
  const health = summarize(healthSamples);
  const ready = summarize(readySamples);
  const graph = summarize(graphSamples);
  const passed = health.p95Ms <= thresholdMs && ready.p95Ms <= thresholdMs;
  const report = {
    provenance: 'MEASURED_LOCAL_FASTIFY_INJECT',
    generatedAt: new Date().toISOString(),
    note: 'Local Fastify app.inject smoke benchmark. Not a production load test or SLO certification.',
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    thresholdMs,
    passed,
    measurements: {
      health: { ...health, unit: 'ms' },
      healthReady: { ...ready, unit: 'ms' },
      repositoryDependencyGraph: { ...graph, unit: 'ms', nodes: graphNodes },
    },
  };
  const outPath = path.join(process.cwd(), 'benchmarks', 'results', 'perf-smoke.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report, null, 2));
  if (!passed) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

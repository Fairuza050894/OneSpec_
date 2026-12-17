import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

interface CoverageSummary {
  provenance: 'MEASURED_NODE_TEST_COVERAGE';
  generatedAt: string;
  command: string;
  exitCode: number;
  testsPassed: boolean;
  linePercent: number | null;
  branchPercent: number | null;
  functionPercent: number | null;
  thresholdLinePercent: number;
  thresholdMet: boolean;
  summaryLine: string | null;
  note: string;
}

function parseArgs(): { minLine: number; writeSummary: boolean } {
  const idx = process.argv.indexOf('--min-line');
  const fromArg = idx >= 0 ? Number(process.argv[idx + 1]) : NaN;
  const fromEnv = Number(process.env.ONESPEC_COVERAGE_MIN_LINE || 70);
  return { minLine: Number.isFinite(fromArg) ? fromArg : fromEnv, writeSummary: !process.argv.includes('--no-write') };
}

export function parseNodeCoverageOutput(output: string): { linePercent: number | null; branchPercent: number | null; functionPercent: number | null; summaryLine: string | null } {
  const match = output.match(/^#\s+all files\s+\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|/m);
  if (!match) return { linePercent: null, branchPercent: null, functionPercent: null, summaryLine: null };
  return {
    linePercent: Number(match[1]),
    branchPercent: Number(match[2]),
    functionPercent: Number(match[3]),
    summaryLine: match[0].replace(/^#\s+/, '').trim(),
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('scripts/coverage.ts')) {
  const { minLine, writeSummary } = parseArgs();
  const testFiles = fs.readdirSync(path.join(process.cwd(), 'src', '__tests__'))
    .filter((f) => f.endsWith('.test.ts'))
    .sort()
    .map((f) => path.join('src', '__tests__', f));
  const args = ['--experimental-test-coverage', '--import', 'tsx', '--test', ...testFiles];
  const result = spawnSync(process.execPath, args, { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const parsed = parseNodeCoverageOutput(output);
  const thresholdMet = parsed.linePercent !== null && parsed.linePercent >= minLine;
  const summary: CoverageSummary = {
    provenance: 'MEASURED_NODE_TEST_COVERAGE',
    generatedAt: new Date().toISOString(),
    command: `node ${args.slice(0, 3).join(' ')} --test src/__tests__/*.test.ts`,
    exitCode: typeof result.status === 'number' ? result.status : 1,
    testsPassed: result.status === 0,
    ...parsed,
    thresholdLinePercent: minLine,
    thresholdMet,
    note: 'Line/branch/function coverage measured by Node.js built-in V8 test coverage over the local test suite. Threshold reflects the configured floor, not certification.',
  };
  if (writeSummary) {
    const outPath = path.join(process.cwd(), 'benchmarks', 'results', 'coverage-summary.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  }
  console.log(JSON.stringify(summary, null, 2));
  if (result.status !== 0) {
    console.error(output.slice(-4000));
    process.exit(1);
  }
  if (!thresholdMet) {
    console.error(`Coverage threshold not met: line ${parsed.linePercent ?? 'unknown'}% < ${minLine}%`);
    process.exit(1);
  }
}

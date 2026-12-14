/**
 * ONESPEC V5 W-09 — Sandboxed Project Test Runner, Dependency Graph & Repo Quality Report Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runRepoProjectTests } from '../services/repo/projectTestRunner';
import {
  buildModuleDependencyGraph,
  buildRepoQualityReport,
} from '../services/repo/dependencyGraph';
import type { AdapterResult } from '../services/security/repoSecurityAdapters';

test('W-09: Sandboxed repo test runner measures pass/fail + coverage, returns NOT_RUN when empty, and builds static dependency graph', async () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-w09-empty-'));
  const miniDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-w09-mini-'));

  try {
    // 1. Empty repo without test command -> NOT_RUN
    const emptyRes = await runRepoProjectTests(emptyDir);
    assert.equal(emptyRes.status, 'NOT_RUN');
    assert.equal(emptyRes.provenance, 'NOT_RUN');
    assert.ok(emptyRes.reason && emptyRes.reason.length > 0);

    // 2. Mini repo with real Node test (1 pass + 1 fail), TS module cycle, and LCOV
    fs.mkdirSync(path.join(miniDir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(miniDir, 'package.json'),
      JSON.stringify({
        name: 'mini-repo',
        scripts: { test: 'node --test sample.test.mjs' },
      })
    );
    fs.writeFileSync(
      path.join(miniDir, 'sample.test.mjs'),
      `import test from 'node:test';
import assert from 'node:assert/strict';
test('passes', () => assert.equal(1 + 1, 2));
test('fails', () => assert.equal(1 + 1, 3));
`
    );
    fs.writeFileSync(path.join(miniDir, 'lcov.info'), 'SF:src/a.ts\nLF:10\nLH:8\nend_of_record\n');
    fs.writeFileSync(path.join(miniDir, 'src', 'a.ts'), `import { b } from './b';\nexport const a = () => b();\n`);
    fs.writeFileSync(path.join(miniDir, 'src', 'b.ts'), `import { a } from './a';\nexport const b = () => 1;\nexport const c = a;\n`);

    const runRes = await runRepoProjectTests(miniDir, {
      // Use npm test directly in miniDir
      execFileFn: async (_cmd, _args, opts) => {
        assert.equal(opts.env.npm_config_offline, 'true');
        assert.equal(opts.env.HTTP_PROXY, 'http://127.0.0.1:0');
        const { execFile } = await import('node:child_process');
        const childEnv = { ...opts.env };
        delete childEnv.NODE_TEST_CONTEXT;
        return new Promise((resolve) => {
          execFile(process.execPath, ['--test', 'sample.test.mjs'], { cwd: opts.cwd, env: childEnv }, (err, stdout, stderr) => {
            resolve({
              stdout: String(stdout || ''),
              stderr: String(stderr || ''),
              exitCode: err ? 1 : 0,
            });
          });
        });
      },
    });

    assert.equal(runRes.provenance, 'MEASURED_REPO_TESTS');
    assert.equal(runRes.status, 'FAILED');
    assert.equal(runRes.networkIsolated, true);
    assert.equal(runRes.passed, 1);
    assert.equal(runRes.failed, 1);
    assert.equal(runRes.coveragePercent, 80);

    // 3. Static dependency graph
    const graph = buildModuleDependencyGraph(miniDir);
    assert.equal(graph.provenance, 'STATIC_ANALYSIS');
    assert.ok(graph.nodes.includes('src/a.ts'));
    assert.ok(graph.nodes.includes('src/b.ts'));
    assert.ok(graph.edges.some((e) => e.from === 'src/a.ts' && e.to === 'src/b.ts'));
    assert.ok(graph.circularDependencies.length >= 1);

    // 4. Unified Repo Quality Report
    const dummySec: AdapterResult = {
      status: 'COMPLETED',
      provenance: 'STATIC_ANALYSIS',
      findings: [{ tool: 'semgrep', ruleId: 'R1', severity: 'HIGH', message: 'Check', evidenceRef: 'a.ts:1' }],
    };
    const report = buildRepoQualityReport({
      repoDir: miniDir,
      testRun: runRes,
      dependencyGraph: graph,
      security: { sast: dummySec, totalFindings: 1 },
    });
    assert.equal(report.security.totalFindings, 1);
    assert.equal(report.testRun.passed, 1);
    assert.equal(report.dependencyGraph.nodes.length, 3);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
    fs.rmSync(miniDir, { recursive: true, force: true });
  }
});

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type RepoTestEcosystem = 'node' | 'maven' | 'python' | 'go';

export interface DetectedTestCommand {
  ecosystem: RepoTestEcosystem;
  command: string;
  args: string[];
  rawScript: string;
}

export interface JunitSuiteSummary {
  file: string;
  tests: number;
  failures: number;
  errors: number;
  skipped: number;
}

export interface RepoTestRunReport {
  status: 'COMPLETED' | 'FAILED' | 'NOT_RUN' | 'TOOL_NOT_INSTALLED';
  provenance: 'MEASURED_REPO_TESTS' | 'NOT_RUN';
  ecosystem?: RepoTestEcosystem;
  command?: string;
  exitCode: number | null;
  passed: number;
  failed: number;
  skipped: number;
  coveragePercent: number | null;
  junitReports: JunitSuiteSummary[];
  networkIsolated: boolean;
  stdoutExcerpt: string;
  stderrExcerpt: string;
  reason?: string;
}

export interface RunRepoTestsOptions {
  timeoutMs?: number;
  execFileFn?: (
    command: string,
    args: string[],
    options: { cwd: string; env: NodeJS.ProcessEnv; timeout: number }
  ) => Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

const DEFAULT_NPM_PLACEHOLDER = /no test specified/i;

export function detectRepoTestCommand(repoDir: string): DetectedTestCommand | null {
  const pkgPath = path.join(repoDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>;
      };
      const testScript = pkg.scripts?.test?.trim();
      if (testScript && !DEFAULT_NPM_PLACEHOLDER.test(testScript)) {
        const usePnpm = fs.existsSync(path.join(repoDir, 'pnpm-lock.yaml'));
        const bin = usePnpm ? 'pnpm' : 'npm';
        return {
          ecosystem: 'node',
          command: bin,
          args: ['test'],
          rawScript: testScript,
        };
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  if (fs.existsSync(path.join(repoDir, 'pom.xml'))) {
    return { ecosystem: 'maven', command: 'mvn', args: ['test'], rawScript: 'mvn test' };
  }

  if (
    fs.existsSync(path.join(repoDir, 'pytest.ini')) ||
    fs.existsSync(path.join(repoDir, 'pyproject.toml')) ||
    fs.existsSync(path.join(repoDir, 'tests'))
  ) {
    return { ecosystem: 'python', command: 'pytest', args: ['-q'], rawScript: 'pytest -q' };
  }

  if (fs.existsSync(path.join(repoDir, 'go.mod'))) {
    return { ecosystem: 'go', command: 'go', args: ['test', './...'], rawScript: 'go test ./...' };
  }

  return null;
}

function collectFilesRecursive(dir: string, predicate: (filePath: string) => boolean, maxDepth = 4): string[] {
  const out: string[] = [];
  const walk = (current: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next') continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (predicate(full)) out.push(full);
    }
  };
  walk(dir, 0);
  return out;
}

export function parseJunitReports(repoDir: string): JunitSuiteSummary[] {
  const xmlFiles = collectFilesRecursive(repoDir, (f) => f.endsWith('.xml'));
  const summaries: JunitSuiteSummary[] = [];
  for (const file of xmlFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const match = content.match(/<testsuite\b([^>]*)>/i);
    if (!match) continue;
    const attrs = match[1];
    const readAttr = (name: string) => {
      const m = attrs.match(new RegExp(`${name}=["'](\\d+)["']`, 'i'));
      return m ? Number(m[1]) : 0;
    };
    summaries.push({
      file: path.relative(repoDir, file),
      tests: readAttr('tests'),
      failures: readAttr('failures'),
      errors: readAttr('errors'),
      skipped: readAttr('skipped'),
    });
  }
  return summaries;
}

export function parseCoveragePercent(repoDir: string): number | null {
  const lcovFiles = collectFilesRecursive(repoDir, (f) => path.basename(f) === 'lcov.info');
  if (lcovFiles.length > 0) {
    let lf = 0;
    let lh = 0;
    for (const file of lcovFiles) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        if (line.startsWith('LF:')) lf += Number(line.slice(3)) || 0;
        else if (line.startsWith('LH:')) lh += Number(line.slice(3)) || 0;
      }
    }
    if (lf > 0) return Number(((lh / lf) * 100).toFixed(2));
  }

  const jacocoFiles = collectFilesRecursive(repoDir, (f) => path.basename(f) === 'jacoco.xml');
  if (jacocoFiles.length > 0) {
    const xml = fs.readFileSync(jacocoFiles[0], 'utf8');
    const m = xml.match(/<counter\s+type=["']LINE["']\s+missed=["'](\d+)["']\s+covered=["'](\d+)["']/i);
    if (m) {
      const missed = Number(m[1]);
      const covered = Number(m[2]);
      if (missed + covered > 0) {
        return Number(((covered / (missed + covered)) * 100).toFixed(2));
      }
    }
  }
  return null;
}

function parseCountsFromOutput(stdout: string, stderr: string, exitCode: number): {
  passed: number;
  failed: number;
  skipped: number;
} {
  const combined = `${stdout}\n${stderr}`;
  // Node test runner summary: "ℹ pass 2" / "# pass 2" / "ℹ fail 1" / "# fail 1"
  const nodePass = combined.match(/(?:ℹ|#)\s*pass\s+(\d+)/i);
  const nodeFail = combined.match(/(?:ℹ|#)\s*fail\s+(\d+)/i);
  const nodeSkip = combined.match(/(?:ℹ|#)\s*skipped\s+(\d+)/i);
  if (nodePass || nodeFail) {
    return {
      passed: nodePass ? Number(nodePass[1]) : 0,
      failed: nodeFail ? Number(nodeFail[1]) : 0,
      skipped: nodeSkip ? Number(nodeSkip[1]) : 0,
    };
  }

  // TAP lines: "ok 1 - ..." / "not ok 2 - ..."
  const tapOk = (combined.match(/^ok\s+\d+/gm) || []).length;
  const tapNotOk = (combined.match(/^not ok\s+\d+/gm) || []).length;
  if (tapOk + tapNotOk > 0) {
    return { passed: tapOk, failed: tapNotOk, skipped: 0 };
  }

  // Generic Jest/Pytest summary: "2 passed, 1 failed"
  const genPass = combined.match(/(\d+)\s+passed/i);
  const genFail = combined.match(/(\d+)\s+failed/i);
  if (genPass || genFail) {
    return {
      passed: genPass ? Number(genPass[1]) : 0,
      failed: genFail ? Number(genFail[1]) : 0,
      skipped: 0,
    };
  }

  return exitCode === 0 ? { passed: 1, failed: 0, skipped: 0 } : { passed: 0, failed: 1, skipped: 0 };
}

export async function runRepoProjectTests(
  repoDir: string,
  options: RunRepoTestsOptions = {}
): Promise<RepoTestRunReport> {
  const detected = detectRepoTestCommand(repoDir);
  if (!detected) {
    return {
      status: 'NOT_RUN',
      provenance: 'NOT_RUN',
      exitCode: null,
      passed: 0,
      failed: 0,
      skipped: 0,
      coveragePercent: null,
      junitReports: [],
      networkIsolated: true,
      stdoutExcerpt: '',
      stderrExcerpt: '',
      reason: 'No project test command detected in repository.',
    };
  }

  const sandboxEnv: NodeJS.ProcessEnv = {
    ...process.env,
    HTTP_PROXY: 'http://127.0.0.1:0',
    HTTPS_PROXY: 'http://127.0.0.1:0',
    http_proxy: 'http://127.0.0.1:0',
    https_proxy: 'http://127.0.0.1:0',
    NO_PROXY: '',
    npm_config_offline: 'true',
    CI: 'true',
  };

  const execFn =
    options.execFileFn ||
    (async (command: string, args: string[], execOpts: { cwd: string; env: NodeJS.ProcessEnv; timeout: number }) => {
      try {
        const res = await execFileAsync(command, args, {
          cwd: execOpts.cwd,
          env: execOpts.env,
          timeout: execOpts.timeout,
          maxBuffer: 10 * 1024 * 1024,
        });
        return { stdout: res.stdout, stderr: res.stderr, exitCode: 0 };
      } catch (err) {
        const e = err as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number | string };
        if (e.code === 'ENOENT') throw e;
        return {
          stdout: e.stdout || '',
          stderr: e.stderr || e.message || '',
          exitCode: typeof e.code === 'number' ? e.code : 1,
        };
      }
    });

  let stdout = '';
  let stderr = '';
  let exitCode = 1;
  try {
    const res = await execFn(detected.command, detected.args, {
      cwd: repoDir,
      env: sandboxEnv,
      timeout: options.timeoutMs ?? 60_000,
    });
    stdout = res.stdout;
    stderr = res.stderr;
    exitCode = res.exitCode;
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') {
      return {
        status: 'TOOL_NOT_INSTALLED',
        provenance: 'NOT_RUN',
        ecosystem: detected.ecosystem,
        command: `${detected.command} ${detected.args.join(' ')}`,
        exitCode: null,
        passed: 0,
        failed: 0,
        skipped: 0,
        coveragePercent: null,
        junitReports: [],
        networkIsolated: true,
        stdoutExcerpt: '',
        stderrExcerpt: '',
        reason: `Test runner binary "${detected.command}" is not installed on host.`,
      };
    }
    return {
      status: 'FAILED',
      provenance: 'MEASURED_REPO_TESTS',
      ecosystem: detected.ecosystem,
      command: `${detected.command} ${detected.args.join(' ')}`,
      exitCode: 1,
      passed: 0,
      failed: 1,
      skipped: 0,
      coveragePercent: null,
      junitReports: [],
      networkIsolated: true,
      stdoutExcerpt: '',
      stderrExcerpt: (e.message || '').slice(0, 1000),
    };
  }

  const junitReports = parseJunitReports(repoDir);
  const coveragePercent = parseCoveragePercent(repoDir);

  let passed = 0;
  let failed = 0;
  let skipped = 0;
  if (junitReports.length > 0) {
    for (const s of junitReports) {
      const sFail = s.failures + s.errors;
      failed += sFail;
      skipped += s.skipped;
      passed += Math.max(0, s.tests - sFail - s.skipped);
    }
  } else {
    const parsed = parseCountsFromOutput(stdout, stderr, exitCode);
    passed = parsed.passed;
    failed = parsed.failed;
    skipped = parsed.skipped;
  }

  return {
    status: exitCode === 0 && failed === 0 ? 'COMPLETED' : 'FAILED',
    provenance: 'MEASURED_REPO_TESTS',
    ecosystem: detected.ecosystem,
    command: `${detected.command} ${detected.args.join(' ')}`,
    exitCode,
    passed,
    failed,
    skipped,
    coveragePercent,
    junitReports,
    networkIsolated: true,
    stdoutExcerpt: stdout.slice(0, 1500),
    stderrExcerpt: stderr.slice(0, 1500),
  };
}

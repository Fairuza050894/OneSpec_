import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Provenance } from '@/types/provenance';

const execFileAsync = promisify(execFile);
export type RepoSecurityTool = 'semgrep' | 'gitleaks' | 'osv-scanner';
export type RepoFinding = {
  tool: RepoSecurityTool;
  ruleId: string;
  severity: string;
  file?: string;
  line?: number;
  message: string;
  evidenceRef: string;
};
export type AdapterResult = {
  status: 'COMPLETED' | 'TOOL_NOT_INSTALLED' | 'NOT_RUN' | 'ERROR';
  provenance: Provenance;
  findings: RepoFinding[];
  rawOutput?: string;
  errorMessage?: string;
  installHint?: string;
};
type ExecResult = { stdout: string; stderr?: string; code: number };
type AdapterOptions = { semgrepConfig?: string; artifactDir?: string; binaryPath?: string; execFileFn?: (command: string, args: string[], cwd: string) => Promise<ExecResult> };

const defaultExecFile = async (command: string, args: string[], cwd: string): Promise<ExecResult> => {
  try {
    const result = await execFileAsync(command, args, { cwd, timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
    return { stdout: result.stdout, stderr: result.stderr, code: 0 };
  } catch (error) {
    const e = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number };
    if (e.code === 'ENOENT') throw e;
    return { stdout: e.stdout || '', stderr: e.stderr || e.message, code: typeof e.code === 'number' ? e.code : 1 };
  }
};

const secretSafe = (value: unknown): string => {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return text.replace(/(password|secret|token|authorization|api[_-]?key)(\s*[=:]\s*["']?)[^\s,"'}]+/gi, '$1$2[REDACTED]');
};
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];
function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, /password|secret|token|authorization|api[_-]?key|match/i.test(key) ? '[REDACTED]' : redactSecrets(item)]));
}

function normalizeFindings(tool: RepoSecurityTool, parsed: unknown): RepoFinding[] {
  const root = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  const records = tool === 'gitleaks' ? list(parsed)
    : tool === 'osv-scanner' ? list(root.results).flatMap((r) => list(r.packages).flatMap((p) => list(p.vulnerabilities)))
    : list(root.results);
  return records.map((r, i) => {
    const extra = r.extra && typeof r.extra === 'object' ? r.extra as Record<string, unknown> : {};
    const start = r.start && typeof r.start === 'object' ? r.start as Record<string, unknown> : {};
    const locations = list(r.locations);
    const firstLocation = locations[0]?.physical_location as Record<string, unknown> | undefined;
    const artifact = firstLocation?.artifactLocation as Record<string, unknown> | undefined;
    const region = firstLocation?.region as Record<string, unknown> | undefined;
    return {
      tool,
      ruleId: String(r.RuleID ?? r.rule_id ?? r.check_id ?? r.id ?? r.ruleId ?? 'UNKNOWN'),
      severity: String(r.Severity ?? r.severity ?? extra.severity ?? r.level ?? 'UNKNOWN').toUpperCase(),
      file: String(r.File ?? r.file ?? r.path ?? artifact?.uri ?? '') || undefined,
      line: Number(r.StartLine ?? r.line ?? start.line ?? region?.startLine) || undefined,
      message: secretSafe(r.Description ?? r.message ?? extra.message ?? r.Summary ?? r.summary ?? r.title ?? 'Finding reported by tool'),
      evidenceRef: `${tool}:finding:${i + 1}`,
    };
  });
}

export async function runRepoSecurityTool(tool: RepoSecurityTool, args: string[], cwd: string, options: AdapterOptions = {}): Promise<AdapterResult> {
  if (tool === 'semgrep' && !options.semgrepConfig) {
    return { status: 'NOT_RUN', provenance: 'NOT_RUN', findings: [], errorMessage: 'Semgrep ruleset is not configured.' };
  }
  const commands: Record<RepoSecurityTool, string[]> = {
    semgrep: ['--json', '--config', options.semgrepConfig!, ...args, cwd],
    gitleaks: ['detect', '--report-format', 'json', '--no-git', '--source', cwd, ...args],
    'osv-scanner': ['scan', 'source', '-r', cwd, '--format', 'json', ...args],
  };
  try {
    const { stdout, stderr = '', code } = await (options.execFileFn || defaultExecFile)(options.binaryPath || tool, commands[tool], cwd);
    let parsed: unknown;
    try { parsed = JSON.parse(stdout); } catch {
      return { status: 'ERROR', provenance: 'NOT_RUN', findings: [], rawOutput: stdout, errorMessage: secretSafe(stderr || 'Tool output was not valid JSON.').slice(0, 2000) };
    }
    const safeOutput = JSON.stringify(redactSecrets(parsed), null, 2);
    if (options.artifactDir) {
      fs.mkdirSync(options.artifactDir, { recursive: true });
      fs.writeFileSync(path.join(options.artifactDir, `${tool}-raw.json`), safeOutput, 'utf8');
    }
    const findings = normalizeFindings(tool, parsed);
    const expectedFindingExit =
      code === 1 &&
      findings.length > 0 &&
      (tool === 'gitleaks' || tool === 'osv-scanner' || (tool === 'semgrep' && args.includes('--error')));
    if (code !== 0 && !expectedFindingExit) {
      return { status: 'ERROR', provenance: 'NOT_RUN', findings: [], rawOutput: safeOutput, errorMessage: secretSafe(stderr || `Tool exited with code ${code}.`).slice(0, 2000) };
    }
    return { status: 'COMPLETED', provenance: 'STATIC_ANALYSIS', findings, rawOutput: safeOutput };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { status: 'TOOL_NOT_INSTALLED', provenance: 'NOT_RUN', findings: [], installHint: `Install ${tool} and retry.` };
    return { status: 'ERROR', provenance: 'NOT_RUN', findings: [], errorMessage: secretSafe(error instanceof Error ? error.message : String(error)).slice(0, 2000) };
  }
}

export function generateCycloneDx15(packageJsonText: string, lockText: string): string {
  const pkg = JSON.parse(packageJsonText) as { name?: string; version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const versions = new Map<string, string>();
  for (const match of lockText.matchAll(/^  ['"]?([^\s:'"]+)@([^:'"\s]+)['"]?:\s*$/gm)) versions.set(`${match[1]}@${match[2]}`, match[2]);
  const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };
  const components = Object.keys(dependencies || {}).sort().map((name) => ({ type: 'library', name, version: versions.get(`${name}@${dependencies[name]}`) || dependencies[name].replace(/^[^\d]*/, ''), 'bom-ref': `pkg:npm/${encodeURIComponent(name)}@${encodeURIComponent(versions.get(`${name}@${dependencies[name]}`) || dependencies[name])}` }));
  return `${JSON.stringify({ bomFormat: 'CycloneDX', specVersion: '1.5', version: 1, metadata: { component: { type: 'application', name: pkg.name || 'application', version: pkg.version || '0.0.0' } }, components }, null, 2)}\n`;
}

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export type AdapterResult = { status: 'COMPLETED' | 'TOOL_NOT_INSTALLED' | 'ERROR'; provenance: 'EMPIRICAL_REPO_SCAN' | 'NOT_RUN'; findings: unknown[]; installHint?: string };

export async function runRepoSecurityTool(tool: 'semgrep' | 'gitleaks' | 'osv-scanner', args: string[], cwd: string): Promise<AdapterResult> {
  const commands: Record<typeof tool, string[]> = { semgrep: ['--json', cwd], gitleaks: ['detect', '--report-format', 'json', '--no-git', '--source', cwd], 'osv-scanner': ['scan', 'source', '-r', cwd, '--format', 'json'] };
  try {
    const { stdout } = await execFileAsync(tool, commands[tool], { cwd, timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
    let parsed: unknown;
    try { parsed = JSON.parse(stdout); } catch { parsed = []; }
    const findings = Array.isArray(parsed) ? parsed : ((parsed as { results?: unknown[]; vulnerabilities?: unknown[] } | null)?.results || (parsed as { vulnerabilities?: unknown[] } | null)?.vulnerabilities || []);
    return { status: 'COMPLETED', provenance: 'EMPIRICAL_REPO_SCAN', findings };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { status: 'TOOL_NOT_INSTALLED', provenance: 'NOT_RUN', findings: [], installHint: `Install ${tool} and retry.` };
    return { status: 'ERROR', provenance: 'NOT_RUN', findings: [] };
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

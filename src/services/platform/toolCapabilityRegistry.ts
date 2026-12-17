import { spawnSync } from 'node:child_process';

export type ToolCategory = 'SAST' | 'SECRETS' | 'SCA' | 'DAST' | 'API_FUZZ' | 'LOAD' | 'FORMAL' | 'PDF_ACCESSIBILITY' | 'MOBILE' | 'EXTERNAL_QA' | 'CONTAINER';

export interface ToolProfile {
  id: string;
  displayName: string;
  binary: string;
  category: ToolCategory;
  versionArgs: string[];
  installHint: string;
  standards: string[];
}

export interface ToolProbeResult extends ToolProfile {
  status: 'AVAILABLE' | 'TOOL_NOT_INSTALLED' | 'TIMEOUT' | 'ERROR';
  version: string | null;
  checkedAt: string;
  error?: string;
}

export const TOOL_PROFILES: ToolProfile[] = [
  { id: 'semgrep', displayName: 'Semgrep', binary: 'semgrep', category: 'SAST', versionArgs: ['--version'], installHint: 'pipx install semgrep (or brew install semgrep)', standards: ['OWASP ASVS', 'ISO/IEC 27001 A.8.28'] },
  { id: 'gitleaks', displayName: 'Gitleaks', binary: 'gitleaks', category: 'SECRETS', versionArgs: ['version'], installHint: 'brew install gitleaks / GitHub release binary', standards: ['ISO/IEC 27001 A.8.24'] },
  { id: 'osv-scanner', displayName: 'OSV-Scanner', binary: 'osv-scanner', category: 'SCA', versionArgs: ['--version'], installHint: 'go install github.com/google/osv-scanner/cmd/osv-scanner@latest', standards: ['ISO/IEC 27001 A.8.8'] },
  { id: 'zaproxy', displayName: 'OWASP ZAP', binary: 'zap.sh', category: 'DAST', versionArgs: ['-version'], installHint: 'Install ZAP baseline/CLI and expose zap.sh on PATH', standards: ['OWASP ASVS 4.0', 'ISO/IEC 29119-4'] },
  { id: 'schemathesis', displayName: 'Schemathesis', binary: 'schemathesis', category: 'API_FUZZ', versionArgs: ['--version'], installHint: 'pipx install schemathesis', standards: ['ISO/IEC 29119-4', 'OpenAPI 3.1'] },
  { id: 'k6', displayName: 'Grafana k6', binary: 'k6', category: 'LOAD', versionArgs: ['version'], installHint: 'brew install k6 / official package', standards: ['ISO/IEC 25010 Performance Efficiency'] },
  { id: 'z3', displayName: 'Z3 SMT Solver', binary: 'z3', category: 'FORMAL', versionArgs: ['--version'], installHint: 'pip install z3-solver or brew install z3', standards: ['Formal verification'] },
  { id: 'verapdf', displayName: 'veraPDF', binary: 'verapdf', category: 'PDF_ACCESSIBILITY', versionArgs: ['--version'], installHint: 'Install veraPDF CLI for PDF/A validation', standards: ['ISO 19005 PDF/A', 'PDF/UA'] },
  { id: 'maestro', displayName: 'Maestro Mobile', binary: 'maestro', category: 'MOBILE', versionArgs: ['--version'], installHint: 'curl -Ls "https://get.maestro.mobile.dev" | bash', standards: ['ISO/IEC 29119-4'] },
  { id: 'qaforce', displayName: 'PremanTerminal QA Force', binary: 'qaforce', category: 'EXTERNAL_QA', versionArgs: ['--version'], installHint: 'Optional external adapter: export deterministic YAML from OneSpec and run in a separate lab', standards: ['ISO/IEC/IEEE 29119-3'] },
  { id: 'docker', displayName: 'Docker Engine', binary: 'docker', category: 'CONTAINER', versionArgs: ['--version'], installHint: 'Install Docker for containerized deployment', standards: ['Deployment reproducibility'] },
];

export interface ExecProbeResult {
  status: number | null;
  stdout: string;
  stderr: string;
  errorCode?: string;
}

export type ProbeExecFn = (binary: string, args: string[]) => ExecProbeResult;

const defaultExec: ProbeExecFn = (binary, args) => {
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 3000 });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    errorCode: (result.error as NodeJS.ErrnoException | undefined)?.code,
  };
};

export function probeTool(profile: ToolProfile, execFn: ProbeExecFn = defaultExec): ToolProbeResult {
  const checkedAt = new Date().toISOString();
  try {
    const result = execFn(profile.binary, profile.versionArgs);
    if (result.errorCode === 'ENOENT') {
      return { ...profile, status: 'TOOL_NOT_INSTALLED', version: null, checkedAt, error: `${profile.binary} not found on PATH.` };
    }
    if (result.errorCode === 'ETIMEDOUT') {
      return { ...profile, status: 'TIMEOUT', version: null, checkedAt, error: 'Version probe timed out.' };
    }
    if (result.errorCode) {
      return { ...profile, status: 'ERROR', version: null, checkedAt, error: result.errorCode };
    }
    if (result.status !== 0) {
      return { ...profile, status: 'ERROR', version: null, checkedAt, error: `Exit code ${result.status}` };
    }
    const output = `${result.stdout}\n${result.stderr}`.trim().split('\n')[0]?.trim() || '';
    const version = output.slice(0, 160) || null;
    return { ...profile, status: 'AVAILABLE', version, checkedAt };
  } catch (err) {
    return { ...profile, status: 'ERROR', version: null, checkedAt, error: err instanceof Error ? err.message : String(err) };
  }
}

export function probeToolchain(execFn: ProbeExecFn = defaultExec): ToolProbeResult[] {
  return TOOL_PROFILES.map((profile) => probeTool(profile, execFn));
}

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SystemIR } from '@/types/systemIr';
import { buildRichOpenApiSpecFromSystemIr } from '@/services/crawler/openapiBuilder';

const execFileAsync = promisify(execFile);

export type ZapRiskLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
export type ZapCoverageLabel = 'AUTHENTICATED_SCAN' | 'UNAUTHENTICATED_SCAN';

export interface ZapFinding {
  ruleId: string;
  alert: string;
  risk: ZapRiskLevel;
  riskcode: string;
  confidence: string;
  owaspCategory: string;
  cweid: string;
  cweId: string;
  wascid: string;
  uri: string;
  url: string;
  evidence: string;
  solution: string;
  provenance: 'EMPIRICAL_ZAP';
}

export interface ZapScanOptions {
  allowedHosts?: string[];
  authHeaders?: Record<string, string>;
  cookieHeader?: string;
  bearerToken?: string;
  binaryPath?: string;
  artifactDir?: string;
  timeoutMs?: number;
  execFileFn?: (
    command: string,
    args: string[],
    options: { timeout: number; maxBuffer: number }
  ) => Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

export interface ZapScanResult {
  status:
    | 'COMPLETED'
    | 'TOOL_NOT_INSTALLED'
    | 'BLOCKED_PRODUCTION_GUARD'
    | 'BLOCKED_ALLOWLIST'
    | 'ERROR';
  provenance: 'EMPIRICAL_ZAP' | 'NOT_RUN';
  authenticated: boolean;
  coverageLabel: ZapCoverageLabel;
  findings: ZapFinding[];
  rawArtifactPath?: string;
  errorMessage?: string;
  installHint?: string;
}

function mapRiskCode(riskCode: string, riskDesc?: string): ZapRiskLevel {
  if (riskCode === '3' || /high/i.test(riskDesc || '')) return 'HIGH';
  if (riskCode === '2' || /medium/i.test(riskDesc || '')) return 'MEDIUM';
  if (riskCode === '1' || /low/i.test(riskDesc || '')) return 'LOW';
  return 'INFORMATIONAL';
}

function mapZapAlertToOwasp(alertName: string, cweId: string): string {
  const txt = `${alertName} CWE-${cweId}`.toLowerCase();
  if (/sql|xss|injection|command|cwe-89|cwe-79|cwe-78/.test(txt)) return 'A03:2021 Injection';
  if (/auth|session|cookie|jwt|token|cwe-287|cwe-384|cwe-613/.test(txt)) return 'A07:2021 Identification and Authentication Failures';
  if (/access|idor|cors|csrf|forbidden|cwe-284|cwe-352|cwe-639/.test(txt)) return 'A01:2021 Broken Access Control';
  if (/csp|header|x-frame|x-content|hsts|misconfig|stack|trace|cwe-16|cwe-693/.test(txt)) return 'A05:2021 Security Misconfiguration';
  if (/tls|ssl|crypto|hash|weak|cwe-310|cwe-327/.test(txt)) return 'A02:2021 Cryptographic Failures';
  if (/ssrf|cwe-918/.test(txt)) return 'A10:2021 Server-Side Request Forgery';
  return 'A05:2021 Security Misconfiguration';
}

export function parseZapReport(report: unknown): ZapFinding[] {
  const alerts =
    (report as { site?: Array<{ alerts?: Array<Record<string, unknown>> }> } | null)?.site?.flatMap(
      (site) => site.alerts || []
    ) || [];

  return alerts.map((alert) => {
    const alertName = String(alert.alert || alert.name || '');
    const riskcode = String(alert.riskcode ?? '0');
    const cweid = String(alert.cweid ?? '');
    const wascid = String(alert.wascid ?? '');
    const instances = Array.isArray(alert.instances) ? (alert.instances as Array<Record<string, unknown>>) : [];
    const firstInst = instances[0] || {};
    const uri = String(alert.uri ?? firstInst.uri ?? '');
    const evidence = String(alert.evidence ?? firstInst.evidence ?? '');

    return {
      ruleId: String(alert.pluginid || alert.alertRef || cweid || 'ZAP-RULE'),
      alert: alertName,
      risk: mapRiskCode(riskcode, String(alert.riskdesc || '')),
      riskcode,
      confidence: String(alert.confidence ?? 'Medium'),
      owaspCategory: mapZapAlertToOwasp(alertName, cweid),
      cweid,
      cweId: cweid,
      wascid,
      uri,
      url: uri,
      evidence,
      solution: String(alert.solution ?? ''),
      provenance: 'EMPIRICAL_ZAP',
    };
  });
}

function isHostAllowed(targetUrl: URL, allowedHosts?: string[]): boolean {
  if (!allowedHosts || allowedHosts.length === 0) return true;
  return allowedHosts.some((allowed) => {
    try {
      const a = new URL(allowed.includes('://') ? allowed : `http://${allowed}`);
      return a.host.toLowerCase() === targetUrl.host.toLowerCase();
    } catch {
      return allowed.toLowerCase() === targetUrl.host.toLowerCase() || allowed.toLowerCase() === targetUrl.hostname.toLowerCase();
    }
  });
}

export async function runZapOpenApi(
  ir: SystemIR,
  options: ZapScanOptions = {}
): Promise<ZapScanResult> {
  const authHeaders: Record<string, string> = { ...(options.authHeaders || {}) };
  if (options.bearerToken) authHeaders.Authorization = `Bearer ${options.bearerToken}`;
  if (options.cookieHeader) authHeaders.Cookie = options.cookieHeader;
  const authenticated = Object.keys(authHeaders).length > 0;
  const coverageLabel: ZapCoverageLabel = authenticated ? 'AUTHENTICATED_SCAN' : 'UNAUTHENTICATED_SCAN';

  let url: URL;
  try {
    url = new URL(ir.targetUrl);
  } catch {
    return {
      status: 'ERROR',
      provenance: 'NOT_RUN',
      authenticated,
      coverageLabel,
      findings: [],
      errorMessage: `Invalid targetUrl for ZAP scan: "${ir.targetUrl}"`,
    };
  }

  // Default allowlist is the target's exact origin; explicit allowlists can pin
  // additional or narrower hosts. Empty array falls back to the target origin.
  const allowlist =
    options.allowedHosts && options.allowedHosts.length > 0
      ? options.allowedHosts
      : [url.origin];
  if (!isHostAllowed(url, allowlist)) {
    return {
      status: 'BLOCKED_ALLOWLIST',
      provenance: 'NOT_RUN',
      authenticated,
      coverageLabel,
      findings: [],
      errorMessage: `Target host "${url.host}" is not in project allowlist.`,
    };
  }

  if (
    !['localhost', '127.0.0.1', '::1'].includes(url.hostname) &&
    !/(staging|sandbox|test|dev)/i.test(url.hostname)
  ) {
    return {
      status: 'BLOCKED_PRODUCTION_GUARD',
      provenance: 'NOT_RUN',
      authenticated,
      coverageLabel,
      findings: [],
      errorMessage: `Blocked active ZAP scan against non-sandbox host "${url.hostname}".`,
    };
  }

  const bin = options.binaryPath || 'zap-api-scan.py';
  const execFn =
    options.execFileFn ||
    (async (command: string, args: string[], execOpts: { timeout: number; maxBuffer: number }) => {
      try {
        const res = await execFileAsync(command, args, execOpts);
        return { stdout: res.stdout, stderr: res.stderr, exitCode: 0 };
      } catch (error) {
        const e = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number | string };
        if (e.code === 'ENOENT') throw e;
        return {
          stdout: e.stdout || '',
          stderr: e.stderr || e.message || '',
          exitCode: typeof e.code === 'number' ? e.code : 3,
        };
      }
    });

  if (!options.binaryPath && !options.execFileFn) {
    try {
      await execFn(bin, ['-h'], { timeout: 5000, maxBuffer: 1024 * 1024 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return {
          status: 'TOOL_NOT_INSTALLED',
          provenance: 'NOT_RUN',
          authenticated,
          coverageLabel,
          findings: [],
          installHint: 'Install OWASP ZAP and zap-api-scan.py.',
        };
      }
    }
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-zap-'));
  try {
    const specPath = path.join(dir, 'openapi.json');
    const reportPath = path.join(dir, 'report.json');
    const richSpec = buildRichOpenApiSpecFromSystemIr(ir, { hasAuth: authenticated });
    fs.writeFileSync(specPath, JSON.stringify(richSpec, null, 2), 'utf8');

    const args = ['-t', specPath, '-f', 'openapi', '-J', reportPath, '-S', '-I'];
    if (authenticated) {
      let idx = 0;
      for (const [headerName, headerVal] of Object.entries(authHeaders)) {
        args.push('-z', `-config replacer.full_list(${idx}).description=OneSpecAuth${idx}`);
        args.push('-z', `-config replacer.full_list(${idx}).enabled=true`);
        args.push('-z', `-config replacer.full_list(${idx}).matchtype=REQ_HEADER`);
        args.push('-z', `-config replacer.full_list(${idx}).matchstr=${headerName}`);
        args.push('-z', `-config replacer.full_list(${idx}).replacement=${headerVal}`);
        idx++;
      }
    }

    const res = await execFn(bin, args, {
      timeout: options.timeoutMs ?? 120_000,
      maxBuffer: 10 * 1024 * 1024,
    });

    // ZAP exit codes: 0 = pass, 1 = fail alerts, 2 = warn alerts
    if ([0, 1, 2].includes(res.exitCode) && fs.existsSync(reportPath)) {
      const rawJson = fs.readFileSync(reportPath, 'utf8');
      let rawArtifactPath: string | undefined;
      if (options.artifactDir) {
        fs.mkdirSync(options.artifactDir, { recursive: true });
        rawArtifactPath = path.join(options.artifactDir, `zap-report-${Date.now()}.json`);
        fs.writeFileSync(rawArtifactPath, rawJson, 'utf8');
      }
      return {
        status: 'COMPLETED',
        provenance: 'EMPIRICAL_ZAP',
        authenticated,
        coverageLabel,
        findings: parseZapReport(JSON.parse(rawJson)),
        rawArtifactPath,
      };
    }

    const combinedErr = `${res.stderr}\n${res.stdout}`.trim();
    return {
      status: 'ERROR',
      provenance: 'NOT_RUN',
      authenticated,
      coverageLabel,
      findings: [],
      errorMessage: (combinedErr || `ZAP exited with code ${res.exitCode} without report.json`).slice(0, 1000),
    };
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') {
      return {
        status: 'TOOL_NOT_INSTALLED',
        provenance: 'NOT_RUN',
        authenticated,
        coverageLabel,
        findings: [],
        installHint: 'Install OWASP ZAP and zap-api-scan.py.',
      };
    }
    return {
      status: 'ERROR',
      provenance: 'NOT_RUN',
      authenticated,
      coverageLabel,
      findings: [],
      errorMessage: (e.message || String(err)).slice(0, 1000),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

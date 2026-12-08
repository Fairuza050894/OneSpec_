import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SystemIR } from '@/types/systemIr';

const execFileAsync = promisify(execFile);
export interface ZapFinding { alert: string; riskcode: string; cweid: string; wascid: string; uri: string; solution: string; provenance: 'EMPIRICAL_ZAP' }
export function parseZapReport(report: unknown): ZapFinding[] {
  const alerts = (report as { site?: Array<{ alerts?: Array<Record<string, unknown>> }> } | null)?.site?.flatMap((site) => site.alerts || []) || [];
  return alerts.map((alert) => ({ alert: String(alert.alert || alert.name || ''), riskcode: String(alert.riskcode ?? ''), cweid: String(alert.cweid ?? ''), wascid: String(alert.wascid ?? ''), uri: String(alert.uri ?? ''), solution: String(alert.solution ?? ''), provenance: 'EMPIRICAL_ZAP' }));
}
export async function runZapOpenApi(ir: SystemIR): Promise<{ status: 'COMPLETED' | 'TOOL_NOT_INSTALLED' | 'BLOCKED_PRODUCTION_GUARD' | 'ERROR'; provenance: 'EMPIRICAL_ZAP' | 'NOT_RUN'; findings: ZapFinding[]; installHint?: string }> {
  let url: URL;
  try { url = new URL(ir.targetUrl); } catch { return { status: 'ERROR', provenance: 'NOT_RUN', findings: [] }; }
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname) && !/(staging|sandbox|test|dev)/i.test(url.hostname)) return { status: 'BLOCKED_PRODUCTION_GUARD', provenance: 'NOT_RUN', findings: [] };
  try { await execFileAsync('zap-api-scan.py', ['-h'], { timeout: 5000 }); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { status: 'TOOL_NOT_INSTALLED', provenance: 'NOT_RUN', findings: [], installHint: 'Install OWASP ZAP and zap-api-scan.py.' };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-zap-'));
  try {
    const spec = path.join(dir, 'openapi.json'); const report = path.join(dir, 'report.json');
    fs.writeFileSync(spec, JSON.stringify({ openapi: '3.1.0', info: { title: ir.appName, version: '1.0.0' }, servers: [{ url: ir.targetUrl }], paths: Object.fromEntries(ir.endpoints.map((ep) => [ep.path, { [ep.method.toLowerCase()]: { responses: { '200': { description: 'Observed response' } } } }])) }));
    await execFileAsync('zap-api-scan.py', ['-t', spec, '-f', 'openapi', '-J', report, '-S', '-I'], { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
    return { status: 'COMPLETED', provenance: 'EMPIRICAL_ZAP', findings: parseZapReport(JSON.parse(fs.readFileSync(report, 'utf8'))) };
  } catch { return { status: 'ERROR', provenance: 'NOT_RUN', findings: [] }; }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

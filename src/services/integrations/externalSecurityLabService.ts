import { validateUrlForSsrf } from '@/lib/serverSecurity';

export type ExternalLabScanner = 'premanterminal-scanner' | 'premanterminal-soc';

export interface ExternalLabPlan {
  provenance: 'DRY_RUN_PLAN_NO_EXECUTION';
  status: 'PLAN_READY' | 'BLOCKED_BY_POLICY';
  scanner: ExternalLabScanner;
  targetUrl: string;
  authorizationRef: string;
  reason?: string;
  argv: string[] | null;
  executionMode: 'EXTERNAL_LAB_ONLY';
}

export interface NormalizedLabFinding {
  ruleId: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  title: string;
  target: string;
  line: number | null;
  evidenceRef: string;
}

export interface ImportedLabReport {
  provenance: 'IMPORTED_EXTERNAL_SECURITY_REPORT';
  sourceFormat: 'SARIF' | 'JSON';
  findings: NormalizedLabFinding[];
  totalFindings: number;
}

export function buildExternalLabPlan(input: {
  scanner: ExternalLabScanner;
  targetUrl: string;
  authorizationRef: string;
  allowedHosts?: string[];
  env?: NodeJS.ProcessEnv;
}): ExternalLabPlan {
  const env = input.env || process.env;
  const base: ExternalLabPlan = {
    provenance: 'DRY_RUN_PLAN_NO_EXECUTION',
    status: 'BLOCKED_BY_POLICY',
    scanner: input.scanner,
    targetUrl: input.targetUrl,
    authorizationRef: input.authorizationRef,
    argv: null,
    executionMode: 'EXTERNAL_LAB_ONLY',
  };
  if (!['premanterminal-scanner', 'premanterminal-soc'].includes(input.scanner)) {
    return { ...base, reason: 'Unsupported external lab scanner adapter.' };
  }
  if (!/^[A-Za-z0-9._:/-]{4,128}$/.test(input.authorizationRef || '')) {
    return { ...base, reason: 'A valid written authorizationRef is required before generating a lab plan.' };
  }
  if (env.ONESPEC_ENABLE_EXTERNAL_LAB !== 'true') {
    return { ...base, reason: 'BLOCKED_BY_DEFAULT: Set ONESPEC_ENABLE_EXTERNAL_LAB=true only after lab approval is recorded.' };
  }
  const envAllowed = (env.ONESPEC_ALLOWED_TARGET_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean);
  const ssrf = validateUrlForSsrf(input.targetUrl, [...envAllowed, ...(input.allowedHosts || [])]);
  if (!ssrf.isValid) return { ...base, reason: ssrf.error || 'Target failed SSRF/allowlist validation.' };
  return {
    ...base,
    status: 'PLAN_READY',
    argv: [input.scanner, '--target', ssrf.parsedUrl!.toString(), '--authorization-ref', input.authorizationRef],
  };
}

function normalizeSeverity(raw: unknown): NormalizedLabFinding['severity'] {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'error' || value === 'critical') return 'CRITICAL';
  if (value === 'high') return 'HIGH';
  if (value === 'warning' || value === 'medium' || value === 'moderate') return 'MEDIUM';
  if (value === 'note' || value === 'low') return 'LOW';
  return 'INFO';
}

export function parseExternalLabReport(input: { format: 'SARIF' | 'JSON'; payload: string | Record<string, unknown> }): ImportedLabReport {
  let raw: Record<string, unknown>;
  if (typeof input.payload === 'string') {
    try { raw = JSON.parse(input.payload) as Record<string, unknown>; } catch { throw new Error('External lab report must be valid JSON.'); }
  } else {
    raw = input.payload;
  }
  if (input.format === 'SARIF') {
    const runs = Array.isArray(raw.runs) ? raw.runs : [];
    if (runs.length === 0) throw new Error('SARIF report must contain at least one run.');
    const findings: NormalizedLabFinding[] = [];
    runs.forEach((run, runIdx) => {
      if (!run || typeof run !== 'object') return;
      const results = Array.isArray((run as Record<string, unknown>).results) ? (run as Record<string, unknown>).results as unknown[] : [];
      results.forEach((result, idx) => {
        if (!result || typeof result !== 'object') return;
        const r = result as Record<string, unknown>;
        const locations = Array.isArray(r.locations) ? r.locations : [];
        const physical = locations[0] && typeof locations[0] === 'object' ? (locations[0] as Record<string, unknown>).physicalLocation as Record<string, unknown> | undefined : undefined;
        const artifact = physical?.artifactLocation as Record<string, unknown> | undefined;
        const region = physical?.region as Record<string, unknown> | undefined;
        const messageObj = r.message && typeof r.message === 'object' ? r.message as Record<string, unknown> : null;
        findings.push({
          ruleId: String(r.ruleId || 'UNKNOWN'),
          severity: normalizeSeverity(r.level ?? (r.properties as Record<string, unknown> | undefined)?.severity),
          title: String(messageObj?.text || r.message || 'SARIF finding').slice(0, 300),
          target: String(artifact?.uri || ''),
          line: typeof region?.startLine === 'number' ? region.startLine : null,
          evidenceRef: `sarif:run${runIdx}:result${idx + 1}`,
        });
      });
    });
    return { provenance: 'IMPORTED_EXTERNAL_SECURITY_REPORT', sourceFormat: 'SARIF', findings, totalFindings: findings.length };
  }
  const items = Array.isArray(raw.findings) ? raw.findings : Array.isArray(raw) ? raw : null;
  if (!items) throw new Error('JSON lab report must be an array or have a findings array.');
  const findings = items.map((item, idx) => {
    if (!item || typeof item !== 'object') throw new Error(`Invalid lab finding at index ${idx}.`);
    const record = item as Record<string, unknown>;
    return {
      ruleId: String(record.ruleId || record.id || `LAB-${idx + 1}`),
      severity: normalizeSeverity(record.severity),
      title: String(record.title || record.message || 'External lab finding').slice(0, 300),
      target: String(record.target || record.host || record.url || ''),
      line: typeof record.line === 'number' ? record.line : null,
      evidenceRef: `lab:${idx + 1}`,
    };
  });
  return { provenance: 'IMPORTED_EXTERNAL_SECURITY_REPORT', sourceFormat: 'JSON', findings, totalFindings: findings.length };
}

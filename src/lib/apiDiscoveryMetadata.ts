import type { DiscoveredApiEndpoint, ExecutedEngineRecord } from '@/types/sdlc';
import { redactSensitiveText } from '@/lib/presentationSanitizer';

export interface ApiOwnershipSummary {
  firstPartyCount: number;
  thirdPartyCount: number;
  targetOrigin: string;
  thirdPartyOrigins: string[];
  classifiedEndpoints: DiscoveredApiEndpoint[];
}

const SENSITIVE_KEY_PATTERN =
  /^(?:password|passwd|passcode|pwd|token|access_?token|refresh_?token|id_?token|secret|client_?secret|api_?key|authorization|cookie|set-cookie|jwt|session_?id|nik|ktp|pin|otp|ssn)$/i;
const SENSITIVE_KEY_SUBSTRING = /password|passcode|secret|token|authorization|private_?key/i;

/**
 * Redacts credentials, tokens, secrets, and personal identifiers from response samples.
 * Never returns fabricated placeholders; returns `'—'` when no sample exists.
 */
export function redactSensitiveSample(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') {
    let sanitized = redactSensitiveText(value)
      .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, '[REDACTED_JWT]');
    if (sanitized.length > 600) {
      sanitized = `${sanitized.slice(0, 600)}…`;
    }
    return sanitized;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => redactSensitiveSample(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k) || SENSITIVE_KEY_SUBSTRING.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveSample(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Extracts normalized HTTP origin (protocol + host + port) when URL is absolute.
 */
export function extractUrlOrigin(rawUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Splits discovered endpoints into target-owned (`milik target`) vs external (`pihak ketiga`)
 * strictly by comparing endpoint origin against `targetUrl` origin.
 */
export function classifyApiOwnership(
  endpoints: DiscoveredApiEndpoint[],
  targetUrl?: string
): ApiOwnershipSummary {
  const targetOrigin = extractUrlOrigin(targetUrl) || '';
  const thirdPartyOriginSet = new Set<string>();
  let firstPartyCount = 0;
  let thirdPartyCount = 0;

  const classifiedEndpoints = (endpoints || []).map((ep) => {
    const rawUrls = (ep as DiscoveredApiEndpoint & { rawUrls?: string[] }).rawUrls;
    const candidateOrigin =
      extractUrlOrigin(ep.hostOrigin) ||
      extractUrlOrigin(ep.observedUrl) ||
      (Array.isArray(rawUrls)
        ? rawUrls.map((u) => extractUrlOrigin(u)).find(Boolean) || null
        : null) ||
      extractUrlOrigin(ep.controllerPath) ||
      extractUrlOrigin(ep.path);

    const isThirdParty =
      Boolean(ep.isThirdParty) ||
      Boolean(targetOrigin && candidateOrigin && candidateOrigin !== targetOrigin);

    if (isThirdParty) {
      thirdPartyCount += 1;
      if (candidateOrigin) thirdPartyOriginSet.add(candidateOrigin);
    } else {
      firstPartyCount += 1;
    }

    return {
      ...ep,
      hostOrigin: candidateOrigin || (targetOrigin || undefined),
      isThirdParty,
    };
  });

  return {
    firstPartyCount,
    thirdPartyCount,
    targetOrigin,
    thirdPartyOrigins: Array.from(thirdPartyOriginSet),
    classifiedEndpoints,
  };
}

/**
 * Determines whether an endpoint record originates from black-box crawling
 * (no static source AST file location available).
 */
export function isBlackBoxApiEndpoint(
  ep?: Pick<DiscoveredApiEndpoint, 'controllerPath'> | null,
  mode?: string
): boolean {
  if (mode === 'MODE_C_STAGING') return true;
  const ctrl = (ep?.controllerPath || '').trim();
  if (!ctrl) return true;
  if (/^https?:\/\//i.test(ctrl)) return true;
  if (/black-box|tidak tersedia|not available|client-bundle-ast|live-network-xhr|routes\.ts|^form:/i.test(ctrl)) {
    return true;
  }
  return false;
}

/**
 * Returns default executed engine descriptors when an artifact state predates explicit telemetry.
 * Never includes "morluto/rea" unless AST scanning actually executed.
 */
export function resolveExecutedEngines(
  executedEngines?: ExecutedEngineRecord[],
  mode?: string
): ExecutedEngineRecord[] {
  if (executedEngines && executedEngines.length > 0) {
    return executedEngines;
  }
  if (mode === 'MODE_A_GIT' || mode === 'MODE_B_LOCAL') {
    return [
      {
        name: 'Static AST Route Analyzer',
        version: 'builtin',
        executed: true,
        role: 'Repository Static Scan',
      },
    ];
  }
  return [
    {
      name: 'Playwright HAR & DOM Crawler',
      version: 'playwright',
      executed: true,
      role: 'Browser Telemetry & Network Capture',
    },
    {
      name: 'Repository AST Analyzer',
      version: 'N/A',
      executed: false,
      role: 'Source Code Analysis (requires repository)',
    },
  ];
}

/**
 * Formats footer `Engine:` text strictly from engines that were actually executed.
 * Non-executed engines (including REA in black-box mode) are excluded or marked NOT RUN
 * without emitting `"morluto/rea"`.
 */
export function formatExecutedEnginesSummary(
  executedEngines?: ExecutedEngineRecord[],
  mode?: string
): string {
  const engines = resolveExecutedEngines(executedEngines, mode);
  const active = engines.filter((e) => e.executed);
  if (active.length === 0) {
    return 'No discovery engine executed';
  }
  return active
    .map((e) => (e.version && e.version !== 'N/A' ? `${e.name} (${e.version})` : e.name))
    .join(' + ');
}

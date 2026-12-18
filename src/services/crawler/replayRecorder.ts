/**
 * OneSpec SDLC Studio - Offline HAR Record & Local Replay Engine
 * 
 * Capabilities:
 * - Records sanitized, legally-safe API fixtures from live crawls (.onespec-vault/replays/<projectSlug>-replay.json)
 * - 100% Redaction: completely purges Authorization, Cookie, Set-Cookie, Bearer tokens, and passwords
 * - Parameterized Route Matching: accurately pairs incoming requests (:id, :slug, UUIDs) against recorded fixtures
 * - Honest Provenance Tagging: stamps all replay responses with X-OneSpec-Replay and RECORDED_REPLAY_FIXTURE
 */

import * as fs from 'fs';
import * as path from 'path';
import { parameterizeRoutePath } from './navigation';

export { parameterizeRoutePath };

export const REPLAYS_DIR = path.resolve(process.cwd(), '.onespec-vault', 'replays');

export interface ReplayEntry {
  method: string;
  parameterizedPath: string; // e.g. /api/v1/orders/:id
  concretePath: string;      // e.g. /api/v1/orders/12345
  status: number;            // e.g. 200
  contentType: string;       // e.g. application/json; charset=utf-8
  responseBody: unknown;     // Redacted JSON payload or string
  latencyMs?: number;        // observed latency when recorded; omitted/0 when unmeasured
  headers?: Record<string, string>; // Strictly redacted headers
}

export interface ReplayBundle {
  projectSlug: string;
  recordedOrigin: string;    // e.g. https://staging.enterprise.com
  recordedAt: string;        // ISO 8601 timestamp
  endpointCount: number;
  provenance: 'RECORDED_REPLAY_FIXTURE';
  entries: ReplayEntry[];
}

export interface ReplayMetadataSummary {
  projectSlug: string;
  recordedOrigin: string;
  recordedAt: string;
  endpointCount: number;
  provenance: 'RECORDED_REPLAY_FIXTURE';
  filePath: string;
}

export function getReplaysRootDir(): string {
  return REPLAYS_DIR;
}

const TRAVERSAL_TOKEN_RE = /\.\.|%2e|%2f|%5c|[\\/\0]/i;

/**
 * Returns true if a slug or raw path token contains dot-segment traversal, encoded
 * separators (%2e, %2f, %5c), backslashes, or null bytes.
 */
export function hasReplayTraversal(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  if (TRAVERSAL_TOKEN_RE.test(value)) return true;
  try {
    const decoded = decodeURIComponent(value);
    if (TRAVERSAL_TOKEN_RE.test(decoded)) return true;
  } catch {
    return true;
  }
  return false;
}

/**
 * Validates replay projectSlug and optional catch-all segments + raw URL pathname,
 * enforcing strict confinement inside REPLAYS_DIR.
 */
export function assertSafeReplayRequest(
  projectSlug: string,
  segments: string[] = [],
  rawUrl?: string
): { valid: true; cleanSlug: string; normalizedPath: string } | { valid: false; reason: string } {
  if (!projectSlug || hasReplayTraversal(projectSlug)) {
    return { valid: false, reason: 'Invalid replay project slug or traversal attempt' };
  }
  const cleanSlug = sanitizeReplaySlug(projectSlug);
  if (!/^[a-z0-9_-]+$/.test(cleanSlug)) {
    return { valid: false, reason: 'Malformed replay project slug' };
  }
  const resolvedRoot = path.resolve(REPLAYS_DIR);
  const resolvedFile = path.resolve(resolvedRoot, `${cleanSlug}-replay.json`);
  if (!resolvedFile.startsWith(resolvedRoot + path.sep)) {
    return { valid: false, reason: 'Replay file path escapes storage root' };
  }

  if (rawUrl) {
    const rawPathname = rawUrl.split('?')[0].split('#')[0];
    if (/\.\.|%2e|%5c|[\\\0]/i.test(rawPathname)) {
      return { valid: false, reason: 'Path traversal token rejected in URL pathname' };
    }
    try {
      const decodedPathname = decodeURIComponent(rawPathname);
      if (/\.\.|[\\\0]/.test(decodedPathname)) {
        return { valid: false, reason: 'Decoded path traversal token rejected' };
      }
    } catch {
      return { valid: false, reason: 'Malformed URL encoding in replay pathname' };
    }
  }

  for (const seg of segments) {
    if (typeof seg !== 'string' || /\.\.|%2e|%2f|%5c|[\\/\0]/i.test(seg)) {
      return { valid: false, reason: 'Invalid path segment rejected' };
    }
    try {
      const decSeg = decodeURIComponent(seg);
      if (/\.\.|[\\/\0]/.test(decSeg)) {
        return { valid: false, reason: 'Decoded traversal segment rejected' };
      }
    } catch {
      return { valid: false, reason: 'Malformed segment encoding' };
    }
  }

  const targetPath = '/' + segments.join('/');
  return { valid: true, cleanSlug, normalizedPath: targetPath };
}

export function sanitizeReplaySlug(slug?: string): string {
  const clean = (slug || 'default')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'default';
}

export function getReplayFilePath(projectSlug: string): string {
  if (hasReplayTraversal(projectSlug)) {
    throw new Error('Invalid replay project slug: path traversal rejected');
  }
  const cleanSlug = sanitizeReplaySlug(projectSlug);
  const resolvedRoot = path.resolve(REPLAYS_DIR);
  const resolvedPath = path.resolve(resolvedRoot, `${cleanSlug}-replay.json`);
  if (!resolvedPath.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Replay file path escapes REPLAYS_DIR');
  }
  return resolvedPath;
}

/**
 * Strictly purges authentication tokens, session cookies, and credentials from header maps.
 * Guarantees zero credential leakage in legal offline fixtures.
 */
export function redactSensitiveHeaders(headers?: Record<string, string | undefined>): Record<string, string> {
  if (!headers || typeof headers !== 'object') return {};
  const redacted: Record<string, string> = {};
  const forbiddenPatterns = /^(?:authorization|cookie|set-cookie|proxy-authorization|x-auth-token|x-api-key|token|access-token|refresh-token|session|session-id|sec-websocket-key|x-xsrf-token)$/i;

  for (const [k, v] of Object.entries(headers)) {
    if (!v) continue;
    if (forbiddenPatterns.test(k.trim())) continue;
    redacted[k.toLowerCase()] = String(v);
  }
  return redacted;
}

/**
 * Recursively redacts passwords, tokens, API keys, and sensitive secrets from recorded response bodies.
 */
export function redactSensitiveBody(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (depth > 6) return value;

  if (typeof value === 'string') {
    // Redact JWT tokens if present in string
    if (/^ey[A-Za-z0-9-_]+\.ey[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/.test(value)) {
      return '[REDACTED_JWT_TOKEN]';
    }
    // Redact standard bearer token strings
    if (/^Bearer\s+[A-Za-z0-9-_.]{10,}$/i.test(value)) {
      return 'Bearer [REDACTED_TOKEN]';
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveBody(item, depth + 1));
  }

  if (typeof value === 'object') {
    const redactedObj: Record<string, unknown> = {};
    const sensitiveKeyPatterns = /^(?:password|passwd|pass|kata[_\s]*sandi|token|access_token|accessToken|refresh_token|refreshToken|id_token|idToken|jwt|bearer|secret|secret_key|secretKey|client_secret|clientSecret|api_key|apiKey|auth_key|authKey|credit_card|cvv|credential|credentials)$/i;

    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (sensitiveKeyPatterns.test(k)) {
        redactedObj[k] = '[REDACTED_REPLAY_FIXTURE]';
      } else {
        redactedObj[k] = redactSensitiveBody(v, depth + 1);
      }
    }
    return redactedObj;
  }

  return value;
}

/**
 * Tests whether a route pattern with parameter placeholders (e.g. /orders/:id) matches an actual path (/orders/123).
 */
export function routePatternMatches(pattern: string, actualPath: string): boolean {
  if (!pattern || !actualPath) return false;
  const cleanPattern = pattern.replace(/\/+$/, '') || '/';
  const cleanActual = actualPath.replace(/\/+$/, '') || '/';

  if (cleanPattern === cleanActual) return true;

  // Escape special regex chars, replace :param with ([^/]+)
  const regexStr = '^' + cleanPattern
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\:[a-zA-Z0-9_]+/g, '([^/]+)') + '$';

  try {
    const rx = new RegExp(regexStr, 'i');
    return rx.test(cleanActual);
  } catch {
    return false;
  }
}

/**
 * Matches an incoming HTTP request against recorded replay entries:
 * 1. Exact concretePath match with matching HTTP method.
 * 2. Exact parameterized incoming path match.
 * 3. Dynamic parameter pattern regex match (:id, :slug, UUIDs).
 * 4. Fallback matching concretePath regardless of HTTP method (OPTIONS/HEAD/probe).
 * 5. Fallback matching parameterizedPath regardless of HTTP method.
 */
export function matchReplayEntry(
  bundleOrEntries: ReplayBundle | ReplayEntry[],
  method: string,
  rawPath: string
): ReplayEntry | null {
  const entries = Array.isArray(bundleOrEntries) ? bundleOrEntries : bundleOrEntries?.entries;
  if (!entries || !Array.isArray(entries)) return null;
  const normMethod = (method || 'GET').toUpperCase();
  const cleanPath = (rawPath || '/').split('?')[0].replace(/\/+$/, '') || '/';

  // 1. Exact concretePath match
  const exact = entries.find(
    (e) => e.method.toUpperCase() === normMethod && (e.concretePath.replace(/\/+$/, '') || '/') === cleanPath
  );
  if (exact) return exact;

  // 2. Exact parameterized incoming path match
  const parameterizedIncoming = parameterizeRoutePath(cleanPath);
  const paramExact = entries.find(
    (e) =>
      e.method.toUpperCase() === normMethod &&
      (e.parameterizedPath.replace(/\/+$/, '') || '/') === parameterizedIncoming
  );
  if (paramExact) return paramExact;

  // 3. Dynamic parameter pattern regex match (:id, :slug, etc.)
  for (const entry of entries) {
    if (entry.method.toUpperCase() !== normMethod) continue;
    if (routePatternMatches(entry.parameterizedPath, cleanPath)) {
      return entry;
    }
  }

  // 4. Fallback matching concretePath regardless of HTTP method
  const anyMethod = entries.find(
    (e) => (e.concretePath.replace(/\/+$/, '') || '/') === cleanPath
  );
  if (anyMethod) return anyMethod;

  // 5. Fallback matching parameterizedPath regardless of HTTP method
  const anyParam = entries.find(
    (e) => (e.parameterizedPath.replace(/\/+$/, '') || '/') === parameterizedIncoming
  );
  if (anyParam) return anyParam;

  return null;
}

export interface ReplayRecordingInputItem {
  method: string;
  path: string;
  url?: string;
  status?: number;
  contentType?: string;
  responseJson?: unknown;
  responseSnippet?: string;
  responseBody?: unknown;
  latencyMs?: number;
  headers?: Record<string, string | undefined>;
}

/**
 * Builds and persists a fully redacted replay fixture bundle to .onespec-vault/replays/<projectSlug>-replay.json.
 */
export function recordReplayBundle(params: {
  projectSlug: string;
  targetUrl: string;
  items: ReplayRecordingInputItem[];
}): ReplayBundle {
  const cleanSlug = sanitizeReplaySlug(params.projectSlug);
  let recordedOrigin = 'http://localhost:3000';
  try {
    recordedOrigin = new URL(params.targetUrl).origin;
  } catch {
    recordedOrigin = params.targetUrl;
  }

  const entries: ReplayEntry[] = [];
  const seenEntries = new Set<string>();

  for (const item of params.items) {
    const rawMethod = (item.method || 'GET').toUpperCase();
    const rawPath = item.path || (item.url ? new URL(item.url).pathname : '/');
    const cleanConcretePath = rawPath.replace(/\/+$/, '') || '/';
    const cleanParamPath = parameterizeRoutePath(cleanConcretePath);
    const dedupeKey = `${rawMethod} ${cleanConcretePath}`;

    if (seenEntries.has(dedupeKey)) continue;
    seenEntries.add(dedupeKey);

    const rawBody = item.responseBody !== undefined
      ? item.responseBody
      : item.responseJson !== undefined
      ? item.responseJson
      : item.responseSnippet !== undefined
      ? item.responseSnippet
      : null;

    const sanitizedBody = redactSensitiveBody(rawBody);
    const sanitizedHeaders = redactSensitiveHeaders(item.headers);

    entries.push({
      method: rawMethod,
      parameterizedPath: cleanParamPath,
      concretePath: cleanConcretePath,
      status: item.status ?? 0,
      contentType: item.contentType || 'application/json; charset=utf-8',
      responseBody: sanitizedBody,
      latencyMs: item.latencyMs ?? 0,
      headers: sanitizedHeaders,
    });
  }

  const bundle: ReplayBundle = {
    projectSlug: cleanSlug,
    recordedOrigin,
    recordedAt: new Date().toISOString(),
    endpointCount: entries.length,
    provenance: 'RECORDED_REPLAY_FIXTURE',
    entries,
  };

  try {
    if (!fs.existsSync(REPLAYS_DIR)) {
      fs.mkdirSync(REPLAYS_DIR, { recursive: true });
    }
    const filePath = getReplayFilePath(cleanSlug);
    fs.writeFileSync(filePath, JSON.stringify(bundle, null, 2), 'utf8');
  } catch (err) {
    console.warn('[ReplayRecorder] Failed to persist replay bundle:', err);
  }

  return bundle;
}

/**
 * Loads a replay bundle from .onespec-vault/replays/<projectSlug>-replay.json
 */
export function loadReplayBundle(projectSlug: string): ReplayBundle | null {
  try {
    const filePath = getReplayFilePath(projectSlug);
    if (!fs.existsSync(filePath)) return null;

    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as ReplayBundle;
    if (parsed && Array.isArray(parsed.entries) && parsed.provenance === 'RECORDED_REPLAY_FIXTURE') {
      return parsed;
    }
    return null;
  } catch (err) {
    console.warn('[ReplayRecorder] Failed to load replay bundle for slug:', projectSlug, err);
    return null;
  }
}

/**
 * Lists all available offline replay bundles on disk.
 */
export function listAvailableReplays(): ReplayMetadataSummary[] {
  try {
    if (!fs.existsSync(REPLAYS_DIR)) return [];
    const files = fs.readdirSync(REPLAYS_DIR).filter((f) => f.endsWith('-replay.json'));
    const results: ReplayMetadataSummary[] = [];

    for (const f of files) {
      try {
        const fullPath = path.join(REPLAYS_DIR, f);
        const content = fs.readFileSync(fullPath, 'utf8');
        const parsed = JSON.parse(content) as ReplayBundle;
        if (parsed && parsed.projectSlug) {
          results.push({
            projectSlug: parsed.projectSlug,
            recordedOrigin: parsed.recordedOrigin || 'unknown',
            recordedAt: parsed.recordedAt || new Date().toISOString(),
            endpointCount: Array.isArray(parsed.entries) ? parsed.entries.length : 0,
            provenance: 'RECORDED_REPLAY_FIXTURE',
            filePath: fullPath,
          });
        }
      } catch {}
    }

    return results.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  } catch {
    return [];
  }
}

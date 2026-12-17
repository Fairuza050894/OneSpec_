import crypto from 'node:crypto';
import type { TenantRole } from '@/services/platform/enterprisePlatformService';

export interface PlatformJwtClaims {
  sub: string;
  org_id: string;
  email: string;
  role: TenantRole;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function derivePlatformSigningKey(rawMasterSecret: string): Buffer {
  return crypto.createHash('sha256').update(rawMasterSecret, 'utf8').digest();
}

export function issuePlatformJwt(
  claims: Omit<PlatformJwtClaims, 'iat' | 'exp'>,
  rawMasterSecret: string,
  ttlSeconds = 3600,
  nowSeconds = Math.floor(Date.now() / 1000)
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({ ...claims, iat: nowSeconds, exp: nowSeconds + ttlSeconds })
  );
  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createHmac('sha256', derivePlatformSigningKey(rawMasterSecret))
    .update(signingInput)
    .digest();
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export function verifyPlatformJwt(
  token: string,
  rawMasterSecret: string,
  options?: { nowSeconds?: number; requiredOrgId?: string }
): { ok: true; claims: PlatformJwtClaims } | { ok: false; error: string } {
  const trimmed = (token || '').trim().replace(/^Bearer\s+/i, '');
  const parts = trimmed.split('.');
  if (parts.length !== 3) return { ok: false, error: 'Malformed JWT.' };
  const [headerPart, payloadPart, signaturePart] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(headerPart).toString('utf8')) as { alg?: string };
    if (header.alg !== 'HS256') return { ok: false, error: 'Unsupported JWT algorithm.' };
    const expected = crypto
      .createHmac('sha256', derivePlatformSigningKey(rawMasterSecret))
      .update(`${headerPart}.${payloadPart}`)
      .digest();
    const actual = base64UrlDecode(signaturePart);
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      return { ok: false, error: 'Invalid JWT signature.' };
    }
    const claims = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as PlatformJwtClaims;
    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!claims.exp || claims.exp <= now) return { ok: false, error: 'JWT token has expired.' };
    if (claims.iat && claims.iat > now + 60) return { ok: false, error: 'JWT issued in the future.' };
    if (!claims.sub || !claims.org_id || !claims.email || !claims.role) {
      return { ok: false, error: 'Malformed JWT claims.' };
    }
    if (options?.requiredOrgId && claims.org_id !== options.requiredOrgId) {
      return { ok: false, error: 'FORBIDDEN_CROSS_TENANT: Tenant boundary violation.' };
    }
    return { ok: true, claims };
  } catch {
    return { ok: false, error: 'Unable to parse JWT.' };
  }
}

export function extractCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const segment of cookieHeader.split(';')) {
    const idx = segment.indexOf('=');
    if (idx < 0) continue;
    if (segment.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(segment.slice(idx + 1).trim());
      } catch {
        return segment.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

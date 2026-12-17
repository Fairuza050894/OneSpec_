import crypto from 'node:crypto';
import type { TenantRole } from './enterprisePlatformService';

export interface OidcJwk {
  kty: string;
  kid?: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
}

export interface OidcFederationConfig {
  issuer: string;
  audience: string | string[];
  jwks?: OidcJwk[];
  jwksUri?: string;
  roleClaim?: string;
  orgClaim?: string;
  emailClaim?: string;
  roleMap?: Record<string, TenantRole>;
  clockToleranceSeconds?: number;
}

export interface OidcIdentity {
  issuer: string;
  subject: string;
  orgId: string;
  email: string;
  role: TenantRole;
  expiresAt: number;
}

export type OidcVerificationResult =
  | { ok: true; identity: OidcIdentity }
  | { ok: false; error: string };

const TENANT_ROLES: readonly TenantRole[] = ['OWNER', 'ADMIN', 'QA_LEAD', 'TECH_WRITER', 'AUDITOR_READONLY'];

function b64urlDecode(part: string): Buffer {
  const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function toTenantRole(value: unknown, roleMap?: Record<string, TenantRole>): TenantRole | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const raw = value.trim();
  if (roleMap && roleMap[raw]) return roleMap[raw];
  const upper = raw.toUpperCase();
  return (TENANT_ROLES as readonly string[]).includes(upper) ? (upper as TenantRole) : null;
}

export function verifyOidcIdToken(
  idToken: string,
  config: OidcFederationConfig,
  options?: { jwks?: OidcJwk[]; nowSeconds?: number }
): OidcVerificationResult {
  const parts = (idToken || '').trim().split('.');
  if (parts.length !== 3) return { ok: false, error: 'Malformed OIDC ID token.' };
  const [headerPart, payloadPart, signaturePart] = parts;
  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(b64urlDecode(headerPart).toString('utf8')) as { alg?: string; kid?: string };
    payload = JSON.parse(b64urlDecode(payloadPart).toString('utf8')) as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'Unable to decode OIDC ID token JSON.' };
  }
  if (header.alg !== 'RS256' && header.alg !== 'ES256') {
    return { ok: false, error: `Unsupported OIDC signing algorithm: ${header.alg || 'missing'}.` };
  }
  const jwks = options?.jwks ?? config.jwks;
  if (!jwks || jwks.length === 0) {
    return { ok: false, error: 'OIDC JWKS is not configured.' };
  }
  const candidates = jwks.filter((key) => (!header.kid || key.kid === header.kid) && (!key.alg || key.alg === header.alg));
  if (candidates.length === 0) return { ok: false, error: 'No matching OIDC signing key for token kid.' };
  const signingInput = `${headerPart}.${payloadPart}`;
  const signature = b64urlDecode(signaturePart);
  let signatureValid = false;
  for (const jwk of candidates) {
    try {
      const publicKey = crypto.createPublicKey({ key: jwk as unknown as JsonWebKey, format: 'jwk' });
      if (header.alg === 'RS256') {
        signatureValid = crypto.verify('RSA-SHA256', Buffer.from(signingInput), publicKey, signature);
      } else {
        signatureValid = crypto.verify('sha256', Buffer.from(signingInput), { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature);
      }
      if (signatureValid) break;
    } catch {
      continue;
    }
  }
  if (!signatureValid) return { ok: false, error: 'Invalid OIDC ID token signature.' };

  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = config.clockToleranceSeconds ?? 30;
  if (payload.iss !== config.issuer) return { ok: false, error: 'OIDC issuer mismatch.' };
  const audiences = Array.isArray(config.audience) ? config.audience : [config.audience];
  const tokenAudience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!tokenAudience.some((aud) => typeof aud === 'string' && audiences.includes(aud))) {
    return { ok: false, error: 'OIDC audience mismatch.' };
  }
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const nbf = typeof payload.nbf === 'number' ? payload.nbf : 0;
  if (!exp || exp + tolerance <= now) return { ok: false, error: 'OIDC ID token has expired.' };
  if (nbf && nbf - tolerance > now) return { ok: false, error: 'OIDC ID token is not yet valid.' };
  if (payload.nonce !== undefined && typeof payload.nonce !== 'string') {
    return { ok: false, error: 'Invalid OIDC nonce claim.' };
  }
  const orgClaim = config.orgClaim || 'org_id';
  const emailClaim = config.emailClaim || 'email';
  const roleClaim = config.roleClaim || 'role';
  const orgId = typeof payload[orgClaim] === 'string' ? (payload[orgClaim] as string).trim() : '';
  const email = typeof payload[emailClaim] === 'string' ? (payload[emailClaim] as string).trim().toLowerCase() : '';
  const subject = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  const role = toTenantRole(payload[roleClaim], config.roleMap);
  if (!orgId || !email.includes('@') || !subject) return { ok: false, error: 'OIDC token is missing required org, email, or subject claims.' };
  if (!role) return { ok: false, error: 'OIDC role claim did not map to a supported OneSpec role.' };
  return { ok: true, identity: { issuer: config.issuer, subject, orgId, email, role, expiresAt: exp } };
}

export class OidcFederationService {
  private cachedJwks: OidcJwk[] | null;

  constructor(private readonly config: OidcFederationConfig) {
    this.cachedJwks = config.jwks || null;
  }

  public async getJwks(fetchFn: typeof fetch = fetch): Promise<OidcJwk[]> {
    if (this.cachedJwks) return this.cachedJwks;
    if (!this.config.jwksUri) throw new Error('OIDC jwksUri is not configured.');
    const parsed = new URL(this.config.jwksUri);
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
      throw new Error('OIDC jwksUri must use HTTPS (HTTP is allowed only for localhost testing).');
    }
    const res = await fetchFn(parsed.toString(), { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`OIDC JWKS fetch failed with HTTP ${res.status}.`);
    const body = (await res.json()) as { keys?: OidcJwk[] };
    if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error('OIDC JWKS response has no keys.');
    this.cachedJwks = body.keys;
    return body.keys;
  }

  public async verify(idToken: string, fetchFn: typeof fetch = fetch): Promise<OidcVerificationResult> {
    const jwks = await this.getJwks(fetchFn);
    return verifyOidcIdToken(idToken, this.config, { jwks });
  }
}

export function loadOidcConfigFromEnv(env: NodeJS.ProcessEnv = process.env): OidcFederationConfig | null {
  const issuer = env.ONESPEC_OIDC_ISSUER?.trim();
  const audience = env.ONESPEC_OIDC_AUDIENCE?.trim();
  if (!issuer || !audience) return null;
  let jwks: OidcJwk[] | undefined;
  if (env.ONESPEC_OIDC_JWKS_JSON) {
    try {
      const parsed = JSON.parse(env.ONESPEC_OIDC_JWKS_JSON) as { keys?: OidcJwk[] } | OidcJwk[];
      jwks = Array.isArray(parsed) ? parsed : parsed.keys;
    } catch {
      throw new Error('ONESPEC_OIDC_JWKS_JSON is not valid JSON.');
    }
  }
  let roleMap: Record<string, TenantRole> | undefined;
  if (env.ONESPEC_OIDC_ROLE_MAP_JSON) {
    roleMap = JSON.parse(env.ONESPEC_OIDC_ROLE_MAP_JSON) as Record<string, TenantRole>;
  }
  return {
    issuer,
    audience,
    jwks,
    jwksUri: env.ONESPEC_OIDC_JWKS_URI?.trim() || undefined,
    roleClaim: env.ONESPEC_OIDC_ROLE_CLAIM?.trim() || 'role',
    orgClaim: env.ONESPEC_OIDC_ORG_CLAIM?.trim() || 'org_id',
    roleMap,
  };
}

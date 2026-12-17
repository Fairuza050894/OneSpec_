import { getEnterprisePlatformService, type AuthContext, type PlatformPermission } from '@/services/platform/enterprisePlatformService';
import { extractCookieValue, verifyPlatformJwt } from '@/lib/platformJwt';

export type RequestAuthResult =
  | { ok: true; context: AuthContext; enforced: boolean }
  | { ok: false; status: 401 | 403; error: string };

interface AuthRequestLike {
  headers: Headers;
}

export function getRequestAuth(
  req: AuthRequestLike,
  options?: { requiredPermission?: PlatformPermission; requiredOrgId?: string }
): RequestAuthResult {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  const cookieToken = extractCookieValue(req.headers.get('cookie'), 'onespec_session');
  const credential = bearer || cookieToken || '';
  const enforced = process.env.ONESPEC_REQUIRE_PLATFORM_AUTH === 'true';

  if (!credential) {
    if (enforced) return { ok: false, status: 401, error: 'AUTH_REQUIRED: Missing platform credential.' };
    const orgId = options?.requiredOrgId || req.headers.get('x-onespec-org-id') || 'org_local';
    return {
      ok: true,
      enforced: false,
      context: {
        orgId,
        memberId: 'mem_local',
        email: 'local.operator@onespec.local',
        role: 'OWNER',
        authMethod: 'JWT',
      },
    };
  }

  if (credential.startsWith('ospk_')) {
    return {
      ok: false,
      status: 401,
      error: 'API_KEY_EXCHANGE_REQUIRED: Exchange API key via POST /api/platform/auth/session for a short-lived JWT.',
    };
  }

  const claimsResult = verifyPlatformJwt(credential, process.env.ONESPEC_MASTER_KEY || 'onespec-local-dev-kms-master-key-change-in-production', {
    requiredOrgId: options?.requiredOrgId,
  });
  if (!claimsResult.ok) return { ok: false, status: 401, error: claimsResult.error };
  const claims = claimsResult.claims;
  const platform = getEnterprisePlatformService();
  const dbCheck = platform.verifyJwtOrApiKey(credential, {
    requiredOrgId: options?.requiredOrgId,
    requiredPermission: options?.requiredPermission,
  });
  if (!dbCheck.ok) return dbCheck;
  return {
    ok: true,
    context: {
      orgId: claims.org_id,
      memberId: claims.sub,
      email: claims.email,
      role: claims.role,
      authMethod: 'JWT',
    },
    enforced,
  };
}

export function getTenantScopeOrgId(auth: { ok: true; context: AuthContext; enforced: boolean }): string | undefined {
  return auth.enforced ? auth.context.orgId : undefined;
}

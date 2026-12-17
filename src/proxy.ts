import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyInternalOriginOrToken } from '@/lib/serverSecurity';
import { extractCookieValue, verifyPlatformJwt } from '@/lib/platformJwt';
import crypto from 'node:crypto';

const PUBLIC_ENTERPRISE_PATHS = [
  '/api/platform/auth/session',
  '/api/platform/auth/oidc',
  '/api/platform/scim/v2',
  '/api/health',
];

function isPublicEnterprisePath(pathname: string): boolean {
  return PUBLIC_ENTERPRISE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Next.js 16 Proxy (Node.js runtime) enforcing path traversal defense,
 * CSRF/origin checks for mutating requests, and opt-in global enterprise auth.
 */
export function proxy(request: NextRequest) {
  const method = request.method.toUpperCase();
  const rawPathname = request.url.split('?')[0].split('#')[0];
  const pathname = request.nextUrl.pathname || '';

  const hasDotTraversal =
    /\.\.|%2e|%5c|[\\\0]/i.test(rawPathname) ||
    /\.\.|[\\\0]/.test(pathname) ||
    (/\/api\/replay\//i.test(pathname) && /%2f/i.test(rawPathname));
  if (hasDotTraversal) {
    return NextResponse.json({ success: false, error: 'Path traversal attempt rejected' }, { status: 400 });
  }

  const isScim = pathname.startsWith('/api/platform/scim/v2');
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && !isScim) {
    const authCheck = verifyInternalOriginOrToken(request);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { success: false, error: authCheck.reason || 'Forbidden: Unauthorized request origin or missing session token' },
        { status: 403 }
      );
    }
  }

  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
  const response = NextResponse.next({
    request: {
      headers: new Headers({
        ...Object.fromEntries(request.headers.entries()),
        'x-request-id': requestId,
        'x-onespec-runtime': 'proxy-node',
      }),
    },
  });
  response.headers.set('x-request-id', requestId);
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');

  if (process.env.ONESPEC_REQUIRE_PLATFORM_AUTH !== 'true' || isPublicEnterprisePath(pathname) || isScim) {
    return response;
  }

  const rawSecret = process.env.ONESPEC_MASTER_KEY || 'onespec-local-dev-kms-master-key-change-in-production';
  const authHeader = request.headers.get('authorization') || '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  const cookieToken = extractCookieValue(request.headers.get('cookie'), 'onespec_session');
  const token = bearer || cookieToken || '';
  if (!token) {
    return NextResponse.json(
      { success: false, error: 'AUTH_REQUIRED: Platform session JWT or API-key exchange token required.' },
      { status: 401 }
    );
  }
  if (token.startsWith('ospk_')) {
    return NextResponse.json(
      { success: false, error: 'API_KEY_EXCHANGE_REQUIRED: Exchange API key via POST /api/platform/auth/session for a short-lived JWT.' },
      { status: 401 }
    );
  }
  const verified = verifyPlatformJwt(token, rawSecret);
  if (!verified.ok) {
    return NextResponse.json({ success: false, error: verified.error }, { status: 401 });
  }
  const claimedOrg = request.headers.get('x-onespec-org-id');
  if (claimedOrg && claimedOrg !== verified.claims.org_id) {
    return NextResponse.json({ success: false, error: 'FORBIDDEN_CROSS_TENANT: Tenant boundary violation.' }, { status: 403 });
  }
  return response;
}

export const middleware = proxy;

export const config = {
  matcher: ['/api/:path*'],
};

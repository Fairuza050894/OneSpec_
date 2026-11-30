import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyInternalOriginOrToken } from '@/lib/serverSecurity';

export function middleware(request: NextRequest) {
  const method = request.method.toUpperCase();
  const rawPathname = request.url.split('?')[0].split('#')[0];
  const nextPathname = request.nextUrl.pathname || '';

  // Reject path traversal sequences (raw '..' or encoded %2e/%5c or null byte) before route matching / rewrites
  const hasDotTraversal =
    /\.\.|%2e|%5c|[\\\0]/i.test(rawPathname) ||
    /\.\.|[\\\0]/.test(nextPathname) ||
    (/\/api\/replay\//i.test(nextPathname) && /%2f/i.test(rawPathname));
  if (hasDotTraversal) {
    return NextResponse.json(
      {
        success: false,
        error: 'Path traversal attempt rejected',
      },
      { status: 400 }
    );
  }

  // Enforce origin and session verification on all mutating requests
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const authCheck = verifyInternalOriginOrToken(request);
    if (!authCheck.authorized) {
      return NextResponse.json(
        {
          success: false,
          error: authCheck.reason || 'Forbidden: Unauthorized request origin or missing session token',
        },
        { status: 403 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};

import { NextRequest, NextResponse } from 'next/server';
import { getEnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import { issuePlatformJwt } from '@/lib/platformJwt';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

function setSessionCookie(response: NextResponse, token: string, maxAge: number): void {
  response.cookies.set('onespec_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  });
}

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req);
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    success: true,
    authenticated: true,
    enforced: auth.enforced,
    context: {
      orgId: auth.context.orgId,
      memberId: auth.context.memberId,
      email: auth.context.email,
      role: auth.context.role,
    },
  });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  const credential = String(body.apiKey || body.credential || req.headers.get('authorization') || '').trim();
  if (!credential) {
    return NextResponse.json({ success: false, error: 'apiKey or authorization credential is required.' }, { status: 400 });
  }
  const platform = getEnterprisePlatformService();
  const verified = platform.verifyJwtOrApiKey(credential, {
    requiredOrgId: typeof body.orgId === 'string' && body.orgId ? body.orgId : undefined,
  });
  if (!verified.ok) {
    return NextResponse.json({ success: false, error: verified.error }, { status: verified.status });
  }
  const ttlSeconds = Math.max(300, Math.min(3600, Number(process.env.ONESPEC_SESSION_TTL_SECONDS || 3600)));
  const rawSecret = process.env.ONESPEC_MASTER_KEY || 'onespec-local-dev-kms-master-key-change-in-production';
  const token = issuePlatformJwt(
    {
      sub: verified.context.memberId,
      org_id: verified.context.orgId,
      email: verified.context.email,
      role: verified.context.role,
    },
    rawSecret,
    ttlSeconds
  );
  const response = NextResponse.json({
    success: true,
    token,
    tokenType: 'Bearer',
    expiresIn: ttlSeconds,
    member: {
      orgId: verified.context.orgId,
      memberId: verified.context.memberId,
      email: verified.context.email,
      role: verified.context.role,
    },
  });
  setSessionCookie(response, token, ttlSeconds);
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ success: true, signedOut: true });
  response.cookies.set('onespec_session', '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}

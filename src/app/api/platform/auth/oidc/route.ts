import { NextRequest, NextResponse } from 'next/server';
import { getEnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import { loadOidcConfigFromEnv, OidcFederationService } from '@/services/platform/authFederationService';
import { issuePlatformJwt } from '@/lib/platformJwt';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
  if (!idToken) return NextResponse.json({ success: false, error: 'idToken is required.' }, { status: 400 });

  let config;
  try {
    config = loadOidcConfigFromEnv();
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 503 });
  }
  if (!config) {
    return NextResponse.json(
      { success: false, error: 'OIDC_NOT_CONFIGURED: Set ONESPEC_OIDC_ISSUER, ONESPEC_OIDC_AUDIENCE, and ONESPEC_OIDC_JWKS_JSON or ONESPEC_OIDC_JWKS_URI.' },
      { status: 503 }
    );
  }
  try {
    const service = new OidcFederationService(config);
    const verified = await service.verify(idToken);
    if (!verified.ok) return NextResponse.json({ success: false, error: verified.error }, { status: 401 });
    const platform = getEnterprisePlatformService();
    const member = platform.findMemberByEmail(verified.identity.orgId, verified.identity.email);
    if (!member) {
      return NextResponse.json(
        { success: false, error: 'MEMBER_NOT_PROVISIONED: Provision the user via SCIM before OIDC sign-in.' },
        { status: 403 }
      );
    }
    if (!member.active) {
      return NextResponse.json({ success: false, error: 'MEMBER_INACTIVE: User is deactivated.' }, { status: 403 });
    }
    const ttlSeconds = Math.max(300, Math.min(3600, Number(process.env.ONESPEC_SESSION_TTL_SECONDS || 3600)));
    const rawSecret = process.env.ONESPEC_MASTER_KEY || 'onespec-local-dev-kms-master-key-change-in-production';
    const token = issuePlatformJwt(
      { sub: member.memberId, org_id: member.orgId, email: member.email, role: member.role },
      rawSecret,
      ttlSeconds
    );
    const response = NextResponse.json({
      success: true,
      token,
      tokenType: 'Bearer',
      expiresIn: ttlSeconds,
      member: { orgId: member.orgId, memberId: member.memberId, email: member.email, role: member.role },
    });
    response.cookies.set('onespec_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: ttlSeconds,
    });
    return response;
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 401 });
  }
}

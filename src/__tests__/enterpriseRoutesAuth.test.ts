import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { getRequestAuth } from '@/lib/requestAuth';
import { issuePlatformJwt } from '@/lib/platformJwt';

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signOidcToken(payload: Record<string, unknown>, privateKey: crypto.KeyObject, kid: string): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = b64url(JSON.stringify(payload));
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey).toString('base64url');
  return `${header}.${body}.${signature}`;
}

test('Session exchange, SCIM route, OIDC route, and active-member enforcement', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-auth-routes-'));
  const keys = [
    'ONESPEC_PLATFORM_DB_PATH', 'ONESPEC_MASTER_KEY', 'ONESPEC_SCIM_TOKEN',
    'ONESPEC_REQUIRE_PLATFORM_AUTH', 'ONESPEC_OIDC_ISSUER', 'ONESPEC_OIDC_AUDIENCE', 'ONESPEC_OIDC_JWKS_JSON',
    'ONESPEC_SESSION_TTL_SECONDS',
  ] as const;
  const prev: Record<string, string | undefined> = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  process.env.ONESPEC_PLATFORM_DB_PATH = path.join(tempDir, 'platform.sqlite');
  process.env.ONESPEC_MASTER_KEY = 'route-test-master-secret-32-bytes';
  process.env.ONESPEC_SCIM_TOKEN = 'scim-test-token-0123456789';
  process.env.ONESPEC_REQUIRE_PLATFORM_AUTH = 'true';
  process.env.ONESPEC_SESSION_TTL_SECONDS = '300';

  try {
    const { getEnterprisePlatformService } = await import('@/services/platform/enterprisePlatformService');
    const platform = getEnterprisePlatformService();
    const org = platform.createOrganization({ name: 'Route Test Org' });
    const owner = platform.provisionMemberWithApiKey({ orgId: org.orgId, email: 'owner-route@example.com', role: 'OWNER' });

    const sessionRoute = await import('@/app/api/platform/auth/session/route');
    const sessionRes = await sessionRoute.POST(new NextRequest('http://localhost:3000/api/platform/auth/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey: owner.apiKey, orgId: org.orgId }),
    }));
    assert.equal(sessionRes.status, 200);
    const sessionJson = (await sessionRes.json()) as { token: string; expiresIn: number; member: { memberId: string } };
    assert.equal(sessionJson.member.memberId, owner.member.memberId);
    assert.equal(sessionJson.expiresIn, 300);
    assert.match(sessionRes.headers.get('set-cookie') || '', /onespec_session=/);
    assert.match(sessionRes.headers.get('set-cookie') || '', /HttpOnly/i);

    const sessionGet = await sessionRoute.GET(new NextRequest('http://localhost:3000/api/platform/auth/session', {
      method: 'GET',
      headers: { authorization: `Bearer ${sessionJson.token}` },
    }));
    assert.equal(sessionGet.status, 200);
    const sessionGetJson = (await sessionGet.json()) as { authenticated: boolean; context: { role: string; orgId: string } };
    assert.equal(sessionGetJson.authenticated, true);
    assert.equal(sessionGetJson.context.role, 'OWNER');
    assert.equal(sessionGetJson.context.orgId, org.orgId);

    const scimRoute = await import('@/app/api/platform/scim/v2/[...path]/route');
    const scimUnauthorized = await scimRoute.GET(
      new NextRequest(`http://localhost:3000/api/platform/scim/v2/${org.orgId}/Users`, { method: 'GET' }),
      { params: Promise.resolve({ path: [org.orgId, 'Users'] }) }
    );
    assert.equal(scimUnauthorized.status, 401);

    const scimCreateRes = await scimRoute.POST(new NextRequest(`http://localhost:3000/api/platform/scim/v2/${org.orgId}/Users`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.ONESPEC_SCIM_TOKEN}`, 'content-type': 'application/scim+json' },
      body: JSON.stringify({
        userName: 'writer-route@example.com',
        emails: [{ value: 'writer-route@example.com', primary: true }],
        roles: [{ value: 'TECH_WRITER' }],
      }),
    }), { params: Promise.resolve({ path: [org.orgId, 'Users'] }) });
    assert.equal(scimCreateRes.status, 201);
    const created = (await scimCreateRes.json()) as { id: string; active: boolean; roles: Array<{ value: string }> };
    assert.equal(created.active, true);
    assert.equal(created.roles[0].value, 'TECH_WRITER');

    const issuedForWriter = issuePlatformJwt(
      { sub: created.id, org_id: org.orgId, email: 'writer-route@example.com', role: 'TECH_WRITER' },
      process.env.ONESPEC_MASTER_KEY!,
      300
    );
    assert.equal(getRequestAuth({ headers: new Headers({ authorization: `Bearer ${issuedForWriter}` }) }).ok, true);

    const scimPatchRes = await scimRoute.PATCH(new NextRequest(`http://localhost:3000/api/platform/scim/v2/${org.orgId}/Users/${created.id}`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${process.env.ONESPEC_SCIM_TOKEN}`, 'content-type': 'application/scim+json' },
      body: JSON.stringify({
        schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
        Operations: [{ op: 'replace', path: 'active', value: false }],
      }),
    }), { params: Promise.resolve({ path: [org.orgId, 'Users', created.id] }) });
    assert.equal(scimPatchRes.status, 200);
    assert.equal(((await scimPatchRes.json()) as { active: boolean }).active, false);

    const afterDeactivate = getRequestAuth({ headers: new Headers({ authorization: `Bearer ${issuedForWriter}` }) });
    assert.equal(afterDeactivate.ok, false);

    // OIDC route: requires pre-provisioned active member, then issues session JWT.
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    jwk.kid = 'oidc-kid';
    jwk.alg = 'RS256';
    jwk.use = 'sig';
    process.env.ONESPEC_OIDC_ISSUER = 'https://idp.example.com';
    process.env.ONESPEC_OIDC_AUDIENCE = 'onespec-sdlc';
    process.env.ONESPEC_OIDC_JWKS_JSON = JSON.stringify({ keys: [jwk] });
    const scimProvisioned = await scimRoute.POST(new NextRequest(`http://localhost:3000/api/platform/scim/v2/${org.orgId}/Users`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.ONESPEC_SCIM_TOKEN}`, 'content-type': 'application/scim+json' },
      body: JSON.stringify({ userName: 'oidc-user@example.com', roles: [{ value: 'QA_LEAD' }] }),
    }), { params: Promise.resolve({ path: [org.orgId, 'Users'] }) });
    assert.equal(scimProvisioned.status, 201);

    const oidcRoute = await import('@/app/api/platform/auth/oidc/route');
    const now = Math.floor(Date.now() / 1000);
    const baseClaims = {
      iss: 'https://idp.example.com', aud: 'onespec-sdlc', org_id: org.orgId, role: 'QA_LEAD', iat: now, exp: now + 300,
    };
    const goodToken = signOidcToken({ ...baseClaims, sub: 'oidc-sub', email: 'oidc-user@example.com' }, privateKey, 'oidc-kid');
    const oidcRes = await oidcRoute.POST(new NextRequest('http://localhost:3000/api/platform/auth/oidc', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: goodToken }),
    }));
    assert.equal(oidcRes.status, 200);
    const oidcJson = (await oidcRes.json()) as { token: string; member: { role: string; email: string } };
    assert.equal(oidcJson.member.role, 'QA_LEAD');
    assert.equal(getRequestAuth({ headers: new Headers({ authorization: `Bearer ${oidcJson.token}` }) }).ok, true);

    const unknownToken = signOidcToken({ ...baseClaims, sub: 'unknown', email: 'unknown@example.com' }, privateKey, 'oidc-kid');
    const unknownRes = await oidcRoute.POST(new NextRequest('http://localhost:3000/api/platform/auth/oidc', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: unknownToken }),
    }));
    assert.equal(unknownRes.status, 403);
    assert.match(((await unknownRes.json()) as { error: string }).error, /MEMBER_NOT_PROVISIONED/);

    platform.close();
  } finally {
    for (const key of keys) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

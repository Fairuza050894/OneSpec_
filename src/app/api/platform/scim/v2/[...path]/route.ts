import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getEnterprisePlatformService } from '@/services/platform/enterprisePlatformService';
import { ScimProvisioningService } from '@/services/platform/scimService';

export const dynamic = 'force-dynamic';

const SCIM_CONTENT_TYPE = 'application/scim+json';

function scimError(status: number, detail: string, scimType?: string) {
  return NextResponse.json(
    {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
      status: String(status),
      ...(scimType ? { scimType } : {}),
      detail,
    },
    { status, headers: { 'Content-Type': SCIM_CONTENT_TYPE } }
  );
}

function scimResponse(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Content-Type': SCIM_CONTENT_TYPE } });
}

function authorizeScim(req: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
  const expected = process.env.ONESPEC_SCIM_TOKEN || '';
  if (expected.length < 16) {
    return { ok: false, response: scimError(503, 'SCIM_NOT_CONFIGURED: ONESPEC_SCIM_TOKEN must be at least 16 characters.') };
  }
  const provided = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { ok: false, response: scimError(401, 'Unauthorized SCIM bearer token.') };
  }
  return { ok: true };
}

async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function handle(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const denied = authorizeScim(req);
  if (!denied.ok) return denied.response;
  const { path } = await context.params;
  const segments = Array.isArray(path) ? path : [];
  if (segments.length === 0) return scimError(404, 'SCIM resource not found.');
  let orgId = req.headers.get('x-onespec-org-id') || '';
  let resourcePath = [...segments];
  if (resourcePath[0]?.startsWith('org_')) {
    orgId = resourcePath[0];
    resourcePath = resourcePath.slice(1);
  }
  const service = new ScimProvisioningService(getEnterprisePlatformService());
  if (resourcePath.length === 1 && resourcePath[0] === 'ServiceProviderConfig' && req.method === 'GET') {
    return scimResponse(service.serviceProviderConfig());
  }
  if (!orgId) return scimError(400, 'Organization context required: use /v2/{orgId}/Users or x-onespec-org-id header.');
  if (resourcePath[0] !== 'Users') return scimError(404, `Unsupported SCIM resource: ${resourcePath.join('/')}`);

  const memberId = resourcePath[1];
  const method = req.method.toUpperCase();
  try {
    if (!memberId && method === 'GET') {
      return scimResponse(service.listUsers(orgId, req.nextUrl.searchParams.get('filter')));
    }
    if (!memberId && method === 'POST') {
      const body = await readBody(req);
      const result = service.createUser(orgId, body);
      return scimResponse(result.resource, result.created ? 201 : 200);
    }
    if (memberId && method === 'GET') {
      const user = service.getUser(orgId, memberId);
      return user ? scimResponse(user) : scimError(404, 'SCIM user not found.');
    }
    if (memberId && method === 'PATCH') {
      const body = await readBody(req);
      const user = service.patchUser(orgId, memberId, body);
      return user ? scimResponse(user) : scimError(404, 'SCIM user not found.');
    }
    if (memberId && method === 'PUT') {
      const body = await readBody(req);
      const patch = service.patchUser(orgId, memberId, {
        schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
        Operations: [
          { op: 'replace', path: 'active', value: body.active !== false },
          { op: 'replace', path: 'roles', value: body.roles },
        ],
      });
      return patch ? scimResponse(patch) : scimError(404, 'SCIM user not found.');
    }
    if (memberId && method === 'DELETE') {
      const ok = service.deactivateUser(orgId, memberId);
      return ok ? new NextResponse(null, { status: 204 }) : scimError(404, 'SCIM user not found.');
    }
    return scimError(405, `Method ${method} not allowed for SCIM resource.`);
  } catch (err) {
    return scimError(400, err instanceof Error ? err.message : String(err), 'invalidValue');
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;

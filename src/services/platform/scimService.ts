import {
  type EnterprisePlatformService,
  type TenantMemberSummary,
  type TenantRole,
} from './enterprisePlatformService';

const SCIM_USER_SCHEMA = 'urn:ietf:params:scim:schemas:core:2.0:User';
const SCIM_LIST_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:ListResponse';
const SCIM_PATCH_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:PatchOp';
const ONESPEC_EXTENSION_SCHEMA = 'urn:onespec:params:scim:schemas:extension:enterprise:1.0';
const TENANT_ROLES: readonly TenantRole[] = ['OWNER', 'ADMIN', 'QA_LEAD', 'TECH_WRITER', 'AUDITOR_READONLY'];

export interface ScimUserResource {
  schemas: string[];
  id: string;
  externalId?: string;
  userName: string;
  displayName: string;
  active: boolean;
  emails: Array<{ value: string; primary: boolean; type: string }>;
  roles: Array<{ value: string; primary: boolean }>;
}

function parseRole(input: unknown, fallback: TenantRole = 'AUDITOR_READONLY'): TenantRole {
  const raw = typeof input === 'string' ? input.trim().toUpperCase() : '';
  if (raw && (TENANT_ROLES as readonly string[]).includes(raw)) return raw as TenantRole;
  return fallback;
}

function parseCreateRole(body: Record<string, unknown>): TenantRole {
  const extension = body[ONESPEC_EXTENSION_SCHEMA] as Record<string, unknown> | undefined;
  if (extension?.role) return parseRole(extension.role);
  const roles = Array.isArray(body.roles) ? body.roles : [];
  const first = roles.find((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object');
  if (first && typeof first.value === 'string') return parseRole(first.value);
  return 'AUDITOR_READONLY';
}

function parseEmail(body: Record<string, unknown>): string {
  const emails = Array.isArray(body.emails) ? body.emails : [];
  const primary = emails.find((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object' && (e.primary === true || !emails.some((x) => (x as { primary?: boolean })?.primary)));
  const email = primary?.value ?? body.userName;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function toScimUser(member: TenantMemberSummary): ScimUserResource {
  return {
    schemas: [SCIM_USER_SCHEMA, ONESPEC_EXTENSION_SCHEMA],
    id: member.memberId,
    externalId: member.email,
    userName: member.email,
    displayName: member.email.split('@')[0],
    active: member.active,
    emails: [{ value: member.email, primary: true, type: 'work' }],
    roles: [{ value: member.role, primary: true }],
  };
}

export class ScimProvisioningService {
  constructor(private readonly platform: EnterprisePlatformService) {}

  public serviceProviderConfig(): Record<string, unknown> {
    return {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
      patch: { supported: true },
      bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
      filter: { supported: true, maxResults: 100 },
      changePassword: { supported: false },
      sort: { supported: false },
      etag: { supported: false },
      authenticationSchemes: [{ type: 'oauthbearer', name: 'SCIM Bearer Token', description: 'Static bearer token configured via ONESPEC_SCIM_TOKEN.' }],
    };
  }

  public listUsers(orgId: string, filter?: string | null): { schemas: string[]; totalResults: number; startIndex: number; itemsPerPage: number; Resources: ScimUserResource[] } {
    let members = this.platform.listMembers(orgId);
    if (filter) {
      const match = filter.match(/^\s*(userName|externalId)\s+eq\s+"([^"]+)"\s*$/i);
      if (match) {
        const target = match[2].trim().toLowerCase();
        members = members.filter((m) => m.email.toLowerCase() === target || m.memberId === target);
      }
    }
    const resources = members.map(toScimUser);
    return {
      schemas: [SCIM_LIST_SCHEMA],
      totalResults: resources.length,
      startIndex: 1,
      itemsPerPage: resources.length,
      Resources: resources,
    };
  }

  public getUser(orgId: string, memberId: string): ScimUserResource | null {
    const member = this.platform.listMembers(orgId).find((m) => m.memberId === memberId);
    return member ? toScimUser(member) : null;
  }

  public createUser(orgId: string, body: Record<string, unknown>): { created: boolean; resource: ScimUserResource } {
    const email = parseEmail(body);
    if (!email.includes('@')) throw new Error('SCIM userName/emails[0].value must be a valid email.');
    const existing = this.platform.findMemberByEmail(orgId, email);
    const role = parseCreateRole(body);
    const result = this.platform.upsertFederatedMember({ orgId, email, role });
    return { created: !existing && result.created, resource: toScimUser(result.member) };
  }

  public patchUser(orgId: string, memberId: string, body: Record<string, unknown>): ScimUserResource | null {
    if (body.schemas && !Array.isArray(body.schemas)) throw new Error('Invalid SCIM schemas.');
    if (Array.isArray(body.schemas) && !body.schemas.includes(SCIM_PATCH_SCHEMA)) {
      // Accept PATCH payloads without schema for compatibility but reject unknown schema lists.
      const schemas = body.schemas.filter((s): s is string => typeof s === 'string');
      if (!schemas.includes(SCIM_PATCH_SCHEMA)) throw new Error('SCIM PATCH requires PatchOp schema.');
    }
    const operations = Array.isArray(body.Operations) ? body.Operations : [];
    if (operations.length === 0) throw new Error('SCIM PATCH requires at least one operation.');
    let current = this.platform.listMembers(orgId).find((m) => m.memberId === memberId);
    if (!current) return null;
    for (const op of operations) {
      if (!op || typeof op !== 'object') throw new Error('Invalid SCIM operation.');
      const record = op as Record<string, unknown>;
      const action = String(record.op || '').toLowerCase();
      if (action !== 'replace' && action !== 'add') throw new Error(`Unsupported SCIM operation: ${String(record.op)}`);
      const path = typeof record.path === 'string' ? record.path.toLowerCase() : '';
      const value = record.value;
      if (path === 'active' || (!path && value && typeof value === 'object' && 'active' in (value as Record<string, unknown>))) {
        const nextActive = path === 'active' ? Boolean(value) : Boolean((value as Record<string, unknown>).active);
        const updated = this.platform.setMemberActive(orgId, memberId, nextActive);
        if (!updated) return null;
        current = updated;
        continue;
      }
      if (path === 'roles' || path.startsWith('roles[') || path === `${ONESPEC_EXTENSION_SCHEMA.toLowerCase()}:role`) {
        let roleValue: unknown = value;
        if (Array.isArray(value) && value[0] && typeof value[0] === 'object') {
          roleValue = (value[0] as Record<string, unknown>).value;
        } else if (value && typeof value === 'object') {
          roleValue = (value as Record<string, unknown>).value ?? (value as Record<string, unknown>).role;
        }
        const nextRole = parseRole(roleValue, current.role);
        const upserted = this.platform.upsertFederatedMember({ orgId, email: current.email, role: nextRole });
        current = upserted.member;
        continue;
      }
      throw new Error(`Unsupported SCIM PATCH path: ${String(record.path)}`);
    }
    return toScimUser(current);
  }

  public deactivateUser(orgId: string, memberId: string): boolean {
    const updated = this.platform.setMemberActive(orgId, memberId, false);
    return Boolean(updated);
  }
}

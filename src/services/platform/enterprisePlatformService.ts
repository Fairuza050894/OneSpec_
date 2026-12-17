import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export type TenantRole = 'OWNER' | 'ADMIN' | 'QA_LEAD' | 'TECH_WRITER' | 'AUDITOR_READONLY';

export type PlatformPermission =
  | 'READ_ARTIFACTS'
  | 'WRITE_WORKSPACE'
  | 'CURATE_DOCS'
  | 'RUN_TESTS'
  | 'MANAGE_SECRETS'
  | 'APPROVE_RELEASE'
  | 'MANAGE_MEMBERS';

export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface OrganizationRecord {
  orgId: string;
  slug: string;
  name: string;
  planTier: 'FREE' | 'TEAM' | 'ENTERPRISE';
  createdAt: string;
}

export interface TenantMemberRecord {
  memberId: string;
  orgId: string;
  email: string;
  role: TenantRole;
  createdAt: string;
}

export interface AuthContext {
  orgId: string;
  memberId: string;
  email: string;
  role: TenantRole;
  authMethod: 'API_KEY' | 'JWT';
}

export interface SecretMetadata {
  secretId: string;
  orgId: string;
  keyName: string;
  keyVersion: number;
  updatedAt: string;
}

export interface TenantMemberSummary extends TenantMemberRecord {
  active: boolean;
}

export interface EncryptedArtifactMetadata {
  artifactId: string;
  orgId: string;
  artifactType: string;
  sha256: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface DecryptedArtifact extends EncryptedArtifactMetadata {
  contentBase64: string;
}

export interface ExecutionJobRecord {
  jobId: string;
  orgId: string;
  jobType: string;
  status: JobStatus;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  errorMessage: string | null;
  workerId: string | null;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditChainVerification {
  orgId: string;
  valid: boolean;
  totalEntries: number;
  brokenAtSeq?: number;
  reason?: string;
}

const ROLE_PERMISSIONS: Record<TenantRole, Set<PlatformPermission>> = {
  OWNER: new Set(['READ_ARTIFACTS', 'WRITE_WORKSPACE', 'CURATE_DOCS', 'RUN_TESTS', 'MANAGE_SECRETS', 'APPROVE_RELEASE', 'MANAGE_MEMBERS']),
  ADMIN: new Set(['READ_ARTIFACTS', 'WRITE_WORKSPACE', 'CURATE_DOCS', 'RUN_TESTS', 'MANAGE_SECRETS', 'APPROVE_RELEASE', 'MANAGE_MEMBERS']),
  QA_LEAD: new Set(['READ_ARTIFACTS', 'WRITE_WORKSPACE', 'RUN_TESTS', 'APPROVE_RELEASE']),
  TECH_WRITER: new Set(['READ_ARTIFACTS', 'WRITE_WORKSPACE', 'CURATE_DOCS']),
  AUDITOR_READONLY: new Set(['READ_ARTIFACTS']),
};

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export class EnterprisePlatformService {
  private readonly db: DatabaseSync;
  private readonly masterSecret: Buffer;
  private readonly dbPath: string;

  constructor(dbPath?: string, masterSecret?: string) {
    this.dbPath =
      dbPath ||
      process.env.ONESPEC_PLATFORM_DB_PATH ||
      path.join(process.cwd(), '.onespec-vault', 'platform-control-plane.sqlite');

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    const rawSecret =
      masterSecret ||
      process.env.ONESPEC_MASTER_KEY ||
      'onespec-local-dev-kms-master-key-change-in-production';
    this.masterSecret = crypto.createHash('sha256').update(rawSecret, 'utf8').digest();

    this.db = new DatabaseSync(this.dbPath);
    this.initializeSchema();
  }

  private initializeSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS organizations (
        org_id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        plan_tier TEXT NOT NULL DEFAULT 'ENTERPRISE',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tenant_members (
        member_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        role TEXT NOT NULL,
        api_key_hash TEXT UNIQUE NOT NULL,
        created_at TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        UNIQUE(org_id, email)
      );

      CREATE TABLE IF NOT EXISTS tenant_artifacts (
        artifact_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
        artifact_type TEXT NOT NULL,
        ciphertext_b64 TEXT NOT NULL,
        iv_b64 TEXT NOT NULL,
        auth_tag_b64 TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS encrypted_secrets (
        secret_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
        key_name TEXT NOT NULL,
        ciphertext_b64 TEXT NOT NULL,
        iv_b64 TEXT NOT NULL,
        auth_tag_b64 TEXT NOT NULL,
        key_version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        UNIQUE(org_id, key_name)
      );

      CREATE TABLE IF NOT EXISTS execution_jobs (
        job_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
        job_type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'QUEUED',
        payload_json TEXT NOT NULL,
        result_json TEXT,
        error_message TEXT,
        worker_id TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS immutable_audit_ledger (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        org_id TEXT NOT NULL REFERENCES organizations(org_id) ON DELETE CASCADE,
        actor TEXT NOT NULL,
        role TEXT NOT NULL,
        action TEXT NOT NULL,
        resource TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const memberColumns = this.db.prepare('PRAGMA table_info(tenant_members)').all() as Array<{ name?: string }>;
    if (!memberColumns.some((c) => c.name === 'active')) {
      this.db.exec('ALTER TABLE tenant_members ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
    }
  }

  public getDatabaseHandle(): DatabaseSync {
    return this.db;
  }

  public close(): void {
    this.db.close();
  }

  private deriveTenantDataKey(orgId: string): Buffer {
    const derived = crypto.hkdfSync('sha256', this.masterSecret, Buffer.from(orgId, 'utf8'), Buffer.from('onespec-kms-v1', 'utf8'), 32);
    return Buffer.from(derived);
  }

  public createOrganization(input: {
    name: string;
    slug?: string;
    planTier?: 'FREE' | 'TEAM' | 'ENTERPRISE';
  }): OrganizationRecord {
    const name = input.name.trim();
    if (!name) throw new Error('Organization name is required.');
    const slug = (input.slug || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `org-${Date.now()}`;
    const orgId = `org_${crypto.randomBytes(6).toString('hex')}`;
    const planTier = input.planTier || 'ENTERPRISE';
    const createdAt = new Date().toISOString();

    this.db
      .prepare('INSERT INTO organizations (org_id, slug, name, plan_tier, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(orgId, slug, name, planTier, createdAt);

    this.appendAuditEvent({
      orgId,
      actor: 'system',
      role: 'OWNER',
      action: 'ORG_CREATED',
      resource: `organization:${orgId}`,
    });

    return { orgId, slug, name, planTier, createdAt };
  }

  public provisionMemberWithApiKey(input: {
    orgId: string;
    email: string;
    role: TenantRole;
  }): { member: TenantMemberRecord; apiKey: string } {
    const email = input.email.trim().toLowerCase();
    if (!email.includes('@')) throw new Error('Valid email is required.');
    const memberId = `mem_${crypto.randomBytes(6).toString('hex')}`;
    const apiKey = `ospk_${crypto.randomBytes(24).toString('hex')}`;
    const apiKeyHash = sha256Hex(apiKey);
    const createdAt = new Date().toISOString();

    this.db
      .prepare('INSERT INTO tenant_members (member_id, org_id, email, role, api_key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(memberId, input.orgId, email, input.role, apiKeyHash, createdAt);

    this.appendAuditEvent({
      orgId: input.orgId,
      actor: email,
      role: input.role,
      action: 'MEMBER_PROVISIONED',
      resource: `member:${memberId}`,
    });

    return {
      member: { memberId, orgId: input.orgId, email, role: input.role, createdAt },
      apiKey,
    };
  }

  public issueSignedJwt(ctx: Pick<AuthContext, 'orgId' | 'memberId' | 'email' | 'role'>, ttlSeconds = 3600): string {
    const now = Math.floor(Date.now() / 1000);
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        sub: ctx.memberId,
        org_id: ctx.orgId,
        email: ctx.email,
        role: ctx.role,
        iat: now,
        exp: now + ttlSeconds,
      })
    );
    const signingInput = `${header}.${payload}`;
    const sig = crypto.createHmac('sha256', this.masterSecret).update(signingInput).digest();
    return `${signingInput}.${base64UrlEncode(sig)}`;
  }

  public verifyJwtOrApiKey(
    credential: string,
    options?: { requiredOrgId?: string; requiredPermission?: PlatformPermission }
  ): { ok: true; context: AuthContext } | { ok: false; status: 401 | 403; error: string } {
    const trimmed = (credential || '').trim().replace(/^Bearer\s+/i, '');
    if (!trimmed) {
      return { ok: false, status: 401, error: 'Missing authentication credential.' };
    }

    let context: AuthContext | null = null;

    if (trimmed.startsWith('ospk_')) {
      const keyHash = sha256Hex(trimmed);
      const row = this.db
        .prepare('SELECT member_id, org_id, email, role FROM tenant_members WHERE api_key_hash = ? AND active = 1')
        .get(keyHash) as { member_id: string; org_id: string; email: string; role: TenantRole } | undefined;
      if (!row) {
        return { ok: false, status: 401, error: 'Invalid API key.' };
      }
      context = {
        orgId: row.org_id,
        memberId: row.member_id,
        email: row.email,
        role: row.role,
        authMethod: 'API_KEY',
      };
    } else if (trimmed.split('.').length === 3) {
      const [h, p, s] = trimmed.split('.');
      const expected = crypto.createHmac('sha256', this.masterSecret).update(`${h}.${p}`).digest();
      const actual = base64UrlDecode(s);
      if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
        return { ok: false, status: 401, error: 'Invalid JWT signature.' };
      }
      try {
        const claims = JSON.parse(base64UrlDecode(p).toString('utf8')) as {
          sub?: string;
          org_id?: string;
          email?: string;
          role?: TenantRole;
          exp?: number;
        };
        if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) {
          return { ok: false, status: 401, error: 'JWT token has expired.' };
        }
        if (!claims.org_id || !claims.sub || !claims.email || !claims.role) {
          return { ok: false, status: 401, error: 'Malformed JWT claims.' };
        }
        const activeMember = this.db
          .prepare('SELECT member_id FROM tenant_members WHERE member_id = ? AND org_id = ? AND active = 1')
          .get(claims.sub, claims.org_id) as { member_id: string } | undefined;
        if (!activeMember) {
          return { ok: false, status: 401, error: 'Member is not active in the organization.' };
        }
        context = {
          orgId: claims.org_id,
          memberId: claims.sub,
          email: claims.email,
          role: claims.role,
          authMethod: 'JWT',
        };
      } catch {
        return { ok: false, status: 401, error: 'Unable to parse JWT payload.' };
      }
    } else {
      return { ok: false, status: 401, error: 'Unsupported credential format.' };
    }

    if (options?.requiredOrgId && context.orgId !== options.requiredOrgId) {
      return { ok: false, status: 403, error: 'FORBIDDEN_CROSS_TENANT: Tenant boundary violation.' };
    }

    if (options?.requiredPermission && !ROLE_PERMISSIONS[context.role]?.has(options.requiredPermission)) {
      return {
        ok: false,
        status: 403,
        error: `FORBIDDEN_RBAC: Role "${context.role}" lacks permission "${options.requiredPermission}".`,
      };
    }

    return { ok: true, context };
  }

  public listMembers(orgId: string): TenantMemberSummary[] {
    const rows = this.db
      .prepare('SELECT member_id, org_id, email, role, active, created_at FROM tenant_members WHERE org_id = ? ORDER BY created_at ASC')
      .all(orgId) as Array<{ member_id: string; org_id: string; email: string; role: TenantRole; active: number; created_at: string }>;
    return rows.map((row) => ({
      memberId: row.member_id,
      orgId: row.org_id,
      email: row.email,
      role: row.role,
      active: Boolean(row.active),
      createdAt: row.created_at,
    }));
  }

  public findMemberByEmail(orgId: string, email: string): TenantMemberSummary | null {
    const row = this.db
      .prepare('SELECT member_id, org_id, email, role, active, created_at FROM tenant_members WHERE org_id = ? AND email = ?')
      .get(orgId, email.trim().toLowerCase()) as { member_id: string; org_id: string; email: string; role: TenantRole; active: number; created_at: string } | undefined;
    if (!row) return null;
    return {
      memberId: row.member_id,
      orgId: row.org_id,
      email: row.email,
      role: row.role,
      active: Boolean(row.active),
      createdAt: row.created_at,
    };
  }

  public upsertFederatedMember(input: { orgId: string; email: string; role: TenantRole }): { member: TenantMemberSummary; created: boolean } {
    const email = input.email.trim().toLowerCase();
    if (!email.includes('@')) throw new Error('Valid email is required.');
    const existing = this.findMemberByEmail(input.orgId, email);
    const now = new Date().toISOString();
    if (existing) {
      this.db
        .prepare('UPDATE tenant_members SET role = ?, active = 1 WHERE org_id = ? AND member_id = ?')
        .run(input.role, input.orgId, existing.memberId);
      this.appendAuditEvent({ orgId: input.orgId, actor: 'scim', role: 'ADMIN', action: 'MEMBER_UPDATED', resource: `member:${existing.memberId}` });
      return {
        member: { ...existing, role: input.role, active: true },
        created: false,
      };
    }
    const memberId = `mem_${crypto.randomBytes(6).toString('hex')}`;
    const unusableApiKeyHash = sha256Hex(`scim_${crypto.randomBytes(24).toString('hex')}`);
    this.db
      .prepare('INSERT INTO tenant_members (member_id, org_id, email, role, api_key_hash, created_at, active) VALUES (?, ?, ?, ?, ?, ?, 1)')
      .run(memberId, input.orgId, email, input.role, unusableApiKeyHash, now);
    this.appendAuditEvent({ orgId: input.orgId, actor: 'scim', role: 'ADMIN', action: 'MEMBER_PROVISIONED', resource: `member:${memberId}` });
    return {
      member: { memberId, orgId: input.orgId, email, role: input.role, active: true, createdAt: now },
      created: true,
    };
  }

  public setMemberActive(orgId: string, memberId: string, active: boolean): TenantMemberSummary | null {
    const row = this.db
      .prepare('SELECT member_id, org_id, email, role, active, created_at FROM tenant_members WHERE org_id = ? AND member_id = ?')
      .get(orgId, memberId) as { member_id: string; org_id: string; email: string; role: TenantRole; active: number; created_at: string } | undefined;
    if (!row) return null;
    this.db
      .prepare('UPDATE tenant_members SET active = ? WHERE org_id = ? AND member_id = ?')
      .run(active ? 1 : 0, orgId, memberId);
    this.appendAuditEvent({
      orgId,
      actor: 'scim',
      role: 'ADMIN',
      action: active ? 'MEMBER_ACTIVATED' : 'MEMBER_DEACTIVATED',
      resource: `member:${memberId}`,
    });
    return {
      memberId: row.member_id,
      orgId: row.org_id,
      email: row.email,
      role: row.role,
      active,
      createdAt: row.created_at,
    };
  }

  public storeEncryptedArtifact(input: {
    orgId: string;
    artifactId?: string;
    artifactType: string;
    content: Buffer | string;
    actor: string;
    actorRole: TenantRole;
  }): EncryptedArtifactMetadata {
    const artifactType = input.artifactType.trim();
    if (!artifactType) throw new Error('artifactType is required.');
    const contentBuffer = typeof input.content === 'string' ? Buffer.from(input.content, 'utf8') : input.content;
    if (!Buffer.isBuffer(contentBuffer) || contentBuffer.length === 0) throw new Error('Artifact content is required.');
    const artifactId = input.artifactId?.trim() || `art_${crypto.randomBytes(8).toString('hex')}`;
    const existing = this.db
      .prepare('SELECT org_id, created_at FROM tenant_artifacts WHERE artifact_id = ?')
      .get(artifactId) as { org_id: string; created_at: string } | undefined;
    if (existing && existing.org_id !== input.orgId) {
      throw new Error('FORBIDDEN_CROSS_TENANT: Artifact belongs to another organization.');
    }
    const dek = this.deriveTenantDataKey(input.orgId);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    cipher.setAAD(Buffer.from(`artifact:${input.orgId}:${artifactId}`, 'utf8'));
    const encrypted = Buffer.concat([cipher.update(contentBuffer), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const sha256 = crypto.createHash('sha256').update(contentBuffer).digest('hex');
    const now = new Date().toISOString();
    if (existing) {
      this.db
        .prepare('UPDATE tenant_artifacts SET artifact_type = ?, ciphertext_b64 = ?, iv_b64 = ?, auth_tag_b64 = ?, sha256 = ?, size_bytes = ?, updated_at = ? WHERE artifact_id = ? AND org_id = ?')
        .run(artifactType, encrypted.toString('base64'), iv.toString('base64'), authTag.toString('base64'), sha256, contentBuffer.length, now, artifactId, input.orgId);
    } else {
      this.db
        .prepare('INSERT INTO tenant_artifacts (artifact_id, org_id, artifact_type, ciphertext_b64, iv_b64, auth_tag_b64, sha256, size_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(artifactId, input.orgId, artifactType, encrypted.toString('base64'), iv.toString('base64'), authTag.toString('base64'), sha256, contentBuffer.length, now, now);
    }
    this.appendAuditEvent({
      orgId: input.orgId,
      actor: input.actor,
      role: input.actorRole,
      action: existing ? 'ARTIFACT_UPDATED' : 'ARTIFACT_STORED',
      resource: `artifact:${artifactId}:${artifactType}`,
    });
    return {
      artifactId,
      orgId: input.orgId,
      artifactType,
      sha256,
      sizeBytes: contentBuffer.length,
      createdAt: existing?.created_at || now,
      updatedAt: now,
    };
  }

  public readEncryptedArtifact(orgId: string, artifactId: string): DecryptedArtifact | null {
    const row = this.db
      .prepare('SELECT artifact_id, org_id, artifact_type, ciphertext_b64, iv_b64, auth_tag_b64, sha256, size_bytes, created_at, updated_at FROM tenant_artifacts WHERE artifact_id = ? AND org_id = ?')
      .get(artifactId, orgId) as { artifact_id: string; org_id: string; artifact_type: string; ciphertext_b64: string; iv_b64: string; auth_tag_b64: string; sha256: string; size_bytes: number; created_at: string; updated_at: string } | undefined;
    if (!row) return null;
    const dek = this.deriveTenantDataKey(orgId);
    const decipher = crypto.createDecipheriv('aes-256-gcm', dek, Buffer.from(row.iv_b64, 'base64'));
    decipher.setAAD(Buffer.from(`artifact:${orgId}:${row.artifact_id}`, 'utf8'));
    decipher.setAuthTag(Buffer.from(row.auth_tag_b64, 'base64'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(row.ciphertext_b64, 'base64')), decipher.final()]);
    const sha256 = crypto.createHash('sha256').update(decrypted).digest('hex');
    if (sha256 !== row.sha256) throw new Error('Artifact integrity check failed.');
    return {
      artifactId: row.artifact_id,
      orgId: row.org_id,
      artifactType: row.artifact_type,
      sha256: row.sha256,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      contentBase64: decrypted.toString('base64'),
    };
  }

  public listArtifacts(orgId: string): EncryptedArtifactMetadata[] {
    const rows = this.db
      .prepare('SELECT artifact_id, org_id, artifact_type, sha256, size_bytes, created_at, updated_at FROM tenant_artifacts WHERE org_id = ? ORDER BY updated_at DESC')
      .all(orgId) as Array<{ artifact_id: string; org_id: string; artifact_type: string; sha256: string; size_bytes: number; created_at: string; updated_at: string }>;
    return rows.map((row) => ({
      artifactId: row.artifact_id,
      orgId: row.org_id,
      artifactType: row.artifact_type,
      sha256: row.sha256,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  public storeSecret(input: {
    orgId: string;
    keyName: string;
    plaintextValue: string;
    actor: string;
    actorRole: TenantRole;
  }): SecretMetadata {
    const keyName = input.keyName.trim();
    if (!keyName || !input.plaintextValue) {
      throw new Error('Secret keyName and value are required.');
    }
    const dek = this.deriveTenantDataKey(input.orgId);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', dek, iv);
    const encrypted = Buffer.concat([cipher.update(input.plaintextValue, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const updatedAt = new Date().toISOString();

    const existing = this.db
      .prepare('SELECT secret_id, key_version FROM encrypted_secrets WHERE org_id = ? AND key_name = ?')
      .get(input.orgId, keyName) as { secret_id: string; key_version: number } | undefined;

    const secretId = existing?.secret_id || `sec_${crypto.randomBytes(6).toString('hex')}`;
    const keyVersion = existing ? existing.key_version + 1 : 1;

    if (existing) {
      this.db
        .prepare(
          'UPDATE encrypted_secrets SET ciphertext_b64 = ?, iv_b64 = ?, auth_tag_b64 = ?, key_version = ?, updated_at = ? WHERE secret_id = ?'
        )
        .run(
          encrypted.toString('base64'),
          iv.toString('base64'),
          authTag.toString('base64'),
          keyVersion,
          updatedAt,
          secretId
        );
    } else {
      this.db
        .prepare(
          'INSERT INTO encrypted_secrets (secret_id, org_id, key_name, ciphertext_b64, iv_b64, auth_tag_b64, key_version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          secretId,
          input.orgId,
          keyName,
          encrypted.toString('base64'),
          iv.toString('base64'),
          authTag.toString('base64'),
          keyVersion,
          updatedAt
        );
    }

    this.appendAuditEvent({
      orgId: input.orgId,
      actor: input.actor,
      role: input.actorRole,
      action: 'SECRET_STORED',
      resource: `secret:${keyName}:v${keyVersion}`,
    });

    return { secretId, orgId: input.orgId, keyName, keyVersion, updatedAt };
  }

  public decryptSecret(orgId: string, keyName: string): string | null {
    const row = this.db
      .prepare('SELECT ciphertext_b64, iv_b64, auth_tag_b64 FROM encrypted_secrets WHERE org_id = ? AND key_name = ?')
      .get(orgId, keyName) as { ciphertext_b64: string; iv_b64: string; auth_tag_b64: string } | undefined;
    if (!row) return null;

    const dek = this.deriveTenantDataKey(orgId);
    const decipher = crypto.createDecipheriv('aes-256-gcm', dek, Buffer.from(row.iv_b64, 'base64'));
    decipher.setAuthTag(Buffer.from(row.auth_tag_b64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(row.ciphertext_b64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  public listSecretsRedacted(orgId: string): SecretMetadata[] {
    const rows = this.db
      .prepare('SELECT secret_id, org_id, key_name, key_version, updated_at FROM encrypted_secrets WHERE org_id = ? ORDER BY key_name ASC')
      .all(orgId) as Array<{
      secret_id: string;
      org_id: string;
      key_name: string;
      key_version: number;
      updated_at: string;
    }>;

    return rows.map((r) => ({
      secretId: r.secret_id,
      orgId: r.org_id,
      keyName: r.key_name,
      keyVersion: r.key_version,
      updatedAt: r.updated_at,
    }));
  }

  public enqueueJob(input: {
    orgId: string;
    jobType: string;
    payload: Record<string, unknown>;
    actor: string;
    actorRole: TenantRole;
    maxAttempts?: number;
  }): ExecutionJobRecord {
    const jobId = `job_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const maxAttempts = input.maxAttempts ?? 3;

    this.db
      .prepare(
        'INSERT INTO execution_jobs (job_id, org_id, job_type, status, payload_json, attempts, max_attempts, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(jobId, input.orgId, input.jobType, 'QUEUED', JSON.stringify(input.payload), 0, maxAttempts, now, now);

    this.appendAuditEvent({
      orgId: input.orgId,
      actor: input.actor,
      role: input.actorRole,
      action: 'JOB_ENQUEUED',
      resource: `job:${jobId}:${input.jobType}`,
    });

    return {
      jobId,
      orgId: input.orgId,
      jobType: input.jobType,
      status: 'QUEUED',
      payload: input.payload,
      result: null,
      errorMessage: null,
      workerId: null,
      attempts: 0,
      maxAttempts,
      createdAt: now,
      updatedAt: now,
    };
  }

  public claimNextJob(workerId: string): ExecutionJobRecord | null {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db
        .prepare("SELECT * FROM execution_jobs WHERE status = 'QUEUED' ORDER BY created_at ASC LIMIT 1")
        .get() as Record<string, unknown> | undefined;

      if (!row) {
        this.db.exec('COMMIT');
        return null;
      }

      const now = new Date().toISOString();
      const nextAttempts = Number(row.attempts || 0) + 1;
      this.db
        .prepare("UPDATE execution_jobs SET status = 'RUNNING', worker_id = ?, attempts = ?, updated_at = ? WHERE job_id = ?")
        .run(workerId, nextAttempts, now, String(row.job_id));
      this.db.exec('COMMIT');

      return {
        jobId: String(row.job_id),
        orgId: String(row.org_id),
        jobType: String(row.job_type),
        status: 'RUNNING',
        payload: JSON.parse(String(row.payload_json || '{}')),
        result: null,
        errorMessage: null,
        workerId,
        attempts: nextAttempts,
        maxAttempts: Number(row.max_attempts || 3),
        createdAt: String(row.created_at),
        updatedAt: now,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public completeJob(jobId: string, result: Record<string, unknown>): void {
    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE execution_jobs SET status = 'COMPLETED', result_json = ?, updated_at = ? WHERE job_id = ?")
      .run(JSON.stringify(result), now, jobId);
  }

  public failJob(jobId: string, errorMessage: string): void {
    const now = new Date().toISOString();
    const row = this.db
      .prepare('SELECT attempts, max_attempts FROM execution_jobs WHERE job_id = ?')
      .get(jobId) as { attempts: number; max_attempts: number } | undefined;
    const nextStatus: JobStatus = row && row.attempts < row.max_attempts ? 'QUEUED' : 'FAILED';
    this.db
      .prepare('UPDATE execution_jobs SET status = ?, error_message = ?, updated_at = ? WHERE job_id = ?')
      .run(nextStatus, errorMessage, now, jobId);
  }

  public appendAuditEvent(input: {
    orgId: string;
    actor: string;
    role: TenantRole;
    action: string;
    resource: string;
  }): { seq: number; entryHash: string } {
    const prev = this.db
      .prepare('SELECT entry_hash FROM immutable_audit_ledger WHERE org_id = ? ORDER BY seq DESC LIMIT 1')
      .get(input.orgId) as { entry_hash: string } | undefined;
    const prevHash = prev?.entry_hash || 'GENESIS';
    const createdAt = new Date().toISOString();
    const entryHash = sha256Hex(
      `${prevHash}|${input.orgId}|${input.actor}|${input.role}|${input.action}|${input.resource}|${createdAt}`
    );

    const res = this.db
      .prepare(
        'INSERT INTO immutable_audit_ledger (org_id, actor, role, action, resource, prev_hash, entry_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(input.orgId, input.actor, input.role, input.action, input.resource, prevHash, entryHash, createdAt);

    return { seq: Number(res.lastInsertRowid), entryHash };
  }

  public verifyAuditChain(orgId: string): AuditChainVerification {
    const rows = this.db
      .prepare('SELECT seq, org_id, actor, role, action, resource, prev_hash, entry_hash, created_at FROM immutable_audit_ledger WHERE org_id = ? ORDER BY seq ASC')
      .all(orgId) as Array<{
      seq: number;
      org_id: string;
      actor: string;
      role: string;
      action: string;
      resource: string;
      prev_hash: string;
      entry_hash: string;
      created_at: string;
    }>;

    let expectedPrev = 'GENESIS';
    for (const row of rows) {
      if (row.prev_hash !== expectedPrev) {
        return {
          orgId,
          valid: false,
          totalEntries: rows.length,
          brokenAtSeq: row.seq,
          reason: `Chain break at seq ${row.seq}: prev_hash mismatch.`,
        };
      }
      const recomputed = sha256Hex(
        `${row.prev_hash}|${row.org_id}|${row.actor}|${row.role}|${row.action}|${row.resource}|${row.created_at}`
      );
      if (recomputed !== row.entry_hash) {
        return {
          orgId,
          valid: false,
          totalEntries: rows.length,
          brokenAtSeq: row.seq,
          reason: `Tampered ledger entry detected at seq ${row.seq}: SHA-256 mismatch.`,
        };
      }
      expectedPrev = row.entry_hash;
    }

    return { orgId, valid: true, totalEntries: rows.length };
  }

  public getPlatformHealthSummary(): {
    storageEngine: 'SQLITE_WAL_CONTROL_PLANE';
    organizationsCount: number;
    queuedJobs: number;
    runningJobs: number;
    completedJobs: number;
    failedJobs: number;
  } {
    const orgRow = this.db.prepare('SELECT COUNT(*) as cnt FROM organizations').get() as { cnt: number };
    const counts = this.db
      .prepare('SELECT status, COUNT(*) as cnt FROM execution_jobs GROUP BY status')
      .all() as Array<{ status: JobStatus; cnt: number }>;
    const map = new Map(counts.map((c) => [c.status, c.cnt]));
    return {
      storageEngine: 'SQLITE_WAL_CONTROL_PLANE',
      organizationsCount: Number(orgRow?.cnt || 0),
      queuedJobs: Number(map.get('QUEUED') || 0),
      runningJobs: Number(map.get('RUNNING') || 0),
      completedJobs: Number(map.get('COMPLETED') || 0),
      failedJobs: Number(map.get('FAILED') || 0),
    };
  }
}

let singletonInstance: EnterprisePlatformService | null = null;
export function getEnterprisePlatformService(): EnterprisePlatformService {
  if (!singletonInstance) {
    singletonInstance = new EnterprisePlatformService();
  }
  return singletonInstance;
}

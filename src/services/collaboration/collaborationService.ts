import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { TenantRole } from '@/services/platform/enterprisePlatformService';

export type DefectSeverity = 'BLOCKER' | 'CRITICAL' | 'MAJOR' | 'MINOR' | 'TRIVIAL';
export type DefectStatus = 'OPEN' | 'TRIAGED' | 'IN_PROGRESS' | 'FIXED' | 'VERIFIED' | 'CLOSED' | 'WONTFIX';
export type TranslationStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'CHANGES_REQUESTED';
export type TranslationLocale = 'id' | 'en';

export interface CommentRecord {
  commentId: string;
  orgId: string;
  projectId: string;
  artifactRef: string;
  locale: TranslationLocale;
  authorEmail: string;
  authorRole: TenantRole;
  body: string;
  parentId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface DefectRecord {
  defectId: string;
  orgId: string;
  projectId: string;
  title: string;
  description: string;
  severity: DefectSeverity;
  status: DefectStatus;
  assignee: string | null;
  externalKey: string | null;
  linkedTestId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TranslationRecord {
  translationId: string;
  orgId: string;
  projectId: string;
  artifactRef: string;
  locale: TranslationLocale;
  content: string;
  status: TranslationStatus;
  updatedBy: string;
  reviewer: string | null;
  updatedAt: string;
}

const DEFECT_SEVERITIES: DefectSeverity[] = ['BLOCKER', 'CRITICAL', 'MAJOR', 'MINOR', 'TRIVIAL'];
const DEFECT_STATUSES: DefectStatus[] = ['OPEN', 'TRIAGED', 'IN_PROGRESS', 'FIXED', 'VERIFIED', 'CLOSED', 'WONTFIX'];
const TRANSLATION_STATUSES: TranslationStatus[] = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'CHANGES_REQUESTED'];
const ALLOWED_TRANSITIONS: Record<TranslationStatus, TranslationStatus[]> = {
  DRAFT: ['IN_REVIEW'],
  IN_REVIEW: ['APPROVED', 'CHANGES_REQUESTED'],
  CHANGES_REQUESTED: ['IN_REVIEW'],
  APPROVED: ['IN_REVIEW'],
};

export class CollaborationService {
  private readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolved = dbPath || process.env.ONESPEC_COLLABORATION_DB_PATH || path.join(process.cwd(), '.onespec-vault', 'collaboration.sqlite');
    if (resolved !== ':memory:') fs.mkdirSync(path.dirname(resolved), { recursive: true });
    this.db = new DatabaseSync(resolved);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS comments (
        comment_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        artifact_ref TEXT NOT NULL,
        locale TEXT NOT NULL,
        author_email TEXT NOT NULL,
        author_role TEXT NOT NULL,
        body TEXT NOT NULL,
        parent_id TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT,
        resolved_by TEXT
      );
      CREATE TABLE IF NOT EXISTS defects (
        defect_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        severity TEXT NOT NULL,
        status TEXT NOT NULL,
        assignee TEXT,
        external_key TEXT,
        linked_test_id TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS translations (
        translation_id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        artifact_ref TEXT NOT NULL,
        locale TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_by TEXT NOT NULL,
        reviewer TEXT,
        updated_at TEXT NOT NULL,
        UNIQUE(org_id, project_id, artifact_ref, locale)
      );
    `);
  }

  public close(): void {
    this.db.close();
  }

  public addComment(input: {
    orgId: string;
    projectId: string;
    artifactRef: string;
    locale?: TranslationLocale;
    authorEmail: string;
    authorRole: TenantRole;
    body: string;
    parentId?: string | null;
  }): CommentRecord {
    const body = input.body.trim();
    if (!input.projectId.trim() || !input.artifactRef.trim()) throw new Error('projectId and artifactRef are required.');
    if (!body || body.length > 5000) throw new Error('Comment body must be 1-5000 characters.');
    const locale = input.locale === 'en' ? 'en' : 'id';
    if (input.parentId) {
      const parent = this.db
        .prepare('SELECT comment_id FROM comments WHERE comment_id = ? AND org_id = ? AND project_id = ?')
        .get(input.parentId, input.orgId, input.projectId);
      if (!parent) throw new Error('Parent comment not found in this tenant/project.');
    }
    const commentId = `cmt_${crypto.randomBytes(6).toString('hex')}`;
    const createdAt = new Date().toISOString();
    this.db
      .prepare('INSERT INTO comments (comment_id, org_id, project_id, artifact_ref, locale, author_email, author_role, body, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(commentId, input.orgId, input.projectId, input.artifactRef.trim(), locale, input.authorEmail, input.authorRole, body, input.parentId || null, createdAt);
    return {
      commentId,
      orgId: input.orgId,
      projectId: input.projectId,
      artifactRef: input.artifactRef.trim(),
      locale,
      authorEmail: input.authorEmail,
      authorRole: input.authorRole,
      body,
      parentId: input.parentId || null,
      createdAt,
      resolvedAt: null,
      resolvedBy: null,
    };
  }

  public listComments(orgId: string, projectId: string, artifactRef?: string): CommentRecord[] {
    const rows = artifactRef
      ? this.db.prepare('SELECT * FROM comments WHERE org_id = ? AND project_id = ? AND artifact_ref = ? ORDER BY created_at ASC').all(orgId, projectId, artifactRef)
      : this.db.prepare('SELECT * FROM comments WHERE org_id = ? AND project_id = ? ORDER BY created_at ASC').all(orgId, projectId);
    return (rows as Array<Record<string, unknown>>).map((r) => ({
      commentId: String(r.comment_id),
      orgId: String(r.org_id),
      projectId: String(r.project_id),
      artifactRef: String(r.artifact_ref),
      locale: r.locale === 'en' ? 'en' : 'id',
      authorEmail: String(r.author_email),
      authorRole: String(r.author_role) as TenantRole,
      body: String(r.body),
      parentId: r.parent_id ? String(r.parent_id) : null,
      createdAt: String(r.created_at),
      resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
      resolvedBy: r.resolved_by ? String(r.resolved_by) : null,
    }));
  }

  public resolveComment(orgId: string, commentId: string, resolvedBy: string): CommentRecord | null {
    const now = new Date().toISOString();
    const result = this.db
      .prepare('UPDATE comments SET resolved_at = ?, resolved_by = ? WHERE comment_id = ? AND org_id = ? AND resolved_at IS NULL')
      .run(now, resolvedBy, commentId, orgId);
    if (Number(result.changes) === 0) return null;
    const row = this.db
      .prepare('SELECT * FROM comments WHERE comment_id = ? AND org_id = ?')
      .get(commentId, orgId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      commentId: String(row.comment_id),
      orgId: String(row.org_id),
      projectId: String(row.project_id),
      artifactRef: String(row.artifact_ref),
      locale: row.locale === 'en' ? 'en' : 'id',
      authorEmail: String(row.author_email),
      authorRole: String(row.author_role) as TenantRole,
      body: String(row.body),
      parentId: row.parent_id ? String(row.parent_id) : null,
      createdAt: String(row.created_at),
      resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
      resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
    };
  }

  public createDefect(input: {
    orgId: string;
    projectId: string;
    title: string;
    description: string;
    severity: DefectSeverity;
    assignee?: string | null;
    externalKey?: string | null;
    linkedTestId?: string | null;
    createdBy: string;
  }): DefectRecord {
    if (!input.title.trim() || !input.description.trim()) throw new Error('Defect title and description are required.');
    if (!DEFECT_SEVERITIES.includes(input.severity)) throw new Error(`Unsupported defect severity: ${String(input.severity)}`);
    const defectId = `def_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT INTO defects (defect_id, org_id, project_id, title, description, severity, status, assignee, external_key, linked_test_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(defectId, input.orgId, input.projectId, input.title.trim(), input.description.trim(), input.severity, 'OPEN', input.assignee || null, input.externalKey || null, input.linkedTestId || null, input.createdBy, now, now);
    return this.getDefect(input.orgId, defectId)!;
  }

  public getDefect(orgId: string, defectId: string): DefectRecord | null {
    const row = this.db.prepare('SELECT * FROM defects WHERE defect_id = ? AND org_id = ?').get(defectId, orgId) as Record<string, unknown> | undefined;
    return row ? this.mapDefect(row) : null;
  }

  public listDefects(orgId: string, projectId: string): DefectRecord[] {
    const rows = this.db.prepare('SELECT * FROM defects WHERE org_id = ? AND project_id = ? ORDER BY created_at DESC').all(orgId, projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapDefect(r));
  }

  private mapDefect(r: Record<string, unknown>): DefectRecord {
    return {
      defectId: String(r.defect_id), orgId: String(r.org_id), projectId: String(r.project_id), title: String(r.title),
      description: String(r.description), severity: String(r.severity) as DefectSeverity, status: String(r.status) as DefectStatus,
      assignee: r.assignee ? String(r.assignee) : null, externalKey: r.external_key ? String(r.external_key) : null,
      linkedTestId: r.linked_test_id ? String(r.linked_test_id) : null, createdBy: String(r.created_by),
      createdAt: String(r.created_at), updatedAt: String(r.updated_at),
    };
  }

  public updateDefectStatus(input: { orgId: string; defectId: string; status: DefectStatus; assignee?: string | null; externalKey?: string | null }): DefectRecord | null {
    if (!DEFECT_STATUSES.includes(input.status)) throw new Error(`Unsupported defect status: ${String(input.status)}`);
    const existing = this.getDefect(input.orgId, input.defectId);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE defects SET status = ?, assignee = ?, external_key = ?, updated_at = ? WHERE defect_id = ? AND org_id = ?')
      .run(input.status, input.assignee === undefined ? existing.assignee : input.assignee, input.externalKey === undefined ? existing.externalKey : input.externalKey, now, input.defectId, input.orgId);
    return this.getDefect(input.orgId, input.defectId);
  }

  public upsertTranslation(input: {
    orgId: string;
    projectId: string;
    artifactRef: string;
    locale: TranslationLocale;
    content: string;
    updatedBy: string;
  }): TranslationRecord {
    if (!input.artifactRef.trim() || !input.content.trim()) throw new Error('artifactRef and content are required.');
    if (input.locale !== 'id' && input.locale !== 'en') throw new Error('locale must be id or en.');
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT translation_id FROM translations WHERE org_id = ? AND project_id = ? AND artifact_ref = ? AND locale = ?')
      .get(input.orgId, input.projectId, input.artifactRef.trim(), input.locale) as { translation_id: string } | undefined;
    if (existing) {
      this.db
        .prepare("UPDATE translations SET content = ?, status = 'DRAFT', reviewer = NULL, updated_by = ?, updated_at = ? WHERE translation_id = ?")
        .run(input.content.trim(), input.updatedBy, now, existing.translation_id);
      return this.getTranslation(input.orgId, existing.translation_id)!;
    }
    const translationId = `trn_${crypto.randomBytes(6).toString('hex')}`;
    this.db
      .prepare('INSERT INTO translations (translation_id, org_id, project_id, artifact_ref, locale, content, status, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(translationId, input.orgId, input.projectId, input.artifactRef.trim(), input.locale, input.content.trim(), 'DRAFT', input.updatedBy, now);
    return this.getTranslation(input.orgId, translationId)!;
  }

  public getTranslation(orgId: string, translationId: string): TranslationRecord | null {
    const row = this.db.prepare('SELECT * FROM translations WHERE translation_id = ? AND org_id = ?').get(translationId, orgId) as Record<string, unknown> | undefined;
    return row ? this.mapTranslation(row) : null;
  }

  public listTranslations(orgId: string, projectId: string): TranslationRecord[] {
    const rows = this.db.prepare('SELECT * FROM translations WHERE org_id = ? AND project_id = ? ORDER BY artifact_ref ASC, locale ASC').all(orgId, projectId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapTranslation(r));
  }

  private mapTranslation(r: Record<string, unknown>): TranslationRecord {
    return {
      translationId: String(r.translation_id), orgId: String(r.org_id), projectId: String(r.project_id), artifactRef: String(r.artifact_ref),
      locale: r.locale === 'en' ? 'en' : 'id', content: String(r.content), status: String(r.status) as TranslationStatus,
      updatedBy: String(r.updated_by), reviewer: r.reviewer ? String(r.reviewer) : null, updatedAt: String(r.updated_at),
    };
  }

  public transitionTranslation(input: { orgId: string; translationId: string; status: TranslationStatus; actor: string }): TranslationRecord {
    if (!TRANSLATION_STATUSES.includes(input.status)) throw new Error(`Unsupported translation status: ${String(input.status)}`);
    const existing = this.getTranslation(input.orgId, input.translationId);
    if (!existing) throw new Error('Translation not found in tenant scope.');
    if (!ALLOWED_TRANSITIONS[existing.status].includes(input.status)) {
      throw new Error(`Invalid translation transition ${existing.status} -> ${input.status}.`);
    }
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE translations SET status = ?, reviewer = ?, updated_at = ? WHERE translation_id = ? AND org_id = ?')
      .run(input.status, input.status === 'APPROVED' || input.status === 'CHANGES_REQUESTED' ? input.actor : existing.reviewer, now, input.translationId, input.orgId);
    return this.getTranslation(input.orgId, input.translationId)!;
  }
}

let singleton: CollaborationService | null = null;
export function getCollaborationService(): CollaborationService {
  if (!singleton) singleton = new CollaborationService();
  return singleton;
}

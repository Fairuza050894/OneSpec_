import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type ValidationEvidenceKind = 'REAL_TARGET_RUN' | 'UAT_SIGNOFF' | 'PENTEST_REPORT';

export interface ValidationEvidenceRecord {
  evidenceId: string;
  projectId: string;
  orgId?: string;
  kind: ValidationEvidenceKind;
  title: string;
  owner: string;
  authorizationRef: string;
  artifactSha256: string;
  artifactRef: string;
  recordedAt: string;
  details: Record<string, string | number | boolean>;
}

export interface ValidationGateEvaluation {
  projectId: string;
  status: 'READY_FOR_PRODUCTION_REVIEW' | 'BLOCKED_EXTERNAL_EVIDENCE';
  provenance: 'EVIDENCE_REGISTER_ONLY_NO_EXECUTION';
  requiredKinds: ValidationEvidenceKind[];
  presentKinds: ValidationEvidenceKind[];
  missingKinds: ValidationEvidenceKind[];
  items: ValidationEvidenceRecord[];
  evaluatedAt: string;
  note: string;
}

const REQUIRED_KINDS: ValidationEvidenceKind[] = ['REAL_TARGET_RUN', 'UAT_SIGNOFF', 'PENTEST_REPORT'];
const SHA256_RE = /^[a-f0-9]{64}$/i;

function isValidIsoDate(value: string): boolean {
  if (!value) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

function validateKindDetails(kind: ValidationEvidenceKind, details: Record<string, unknown>, record: Pick<ValidationEvidenceRecord, 'authorizationRef'>): Record<string, string | number | boolean> {
  if (!record.authorizationRef.trim()) throw new Error('authorizationRef is required (written target access/UAT/pentest authorization).');
  const normalized: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(details)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') normalized[key] = value;
  }
  if (kind === 'REAL_TARGET_RUN') {
    const targetUrl = String(normalized.targetUrl || '');
    let parsed: URL | null = null;
    try { parsed = new URL(targetUrl); } catch { parsed = null; }
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) throw new Error('REAL_TARGET_RUN requires a valid http(s) targetUrl in details.');
    if (!isValidIsoDate(String(normalized.executedAt || ''))) throw new Error('REAL_TARGET_RUN requires details.executedAt ISO timestamp.');
    if (typeof normalized.executedCount !== 'number' || normalized.executedCount <= 0) throw new Error('REAL_TARGET_RUN requires details.executedCount > 0 from an actual run.');
    if (typeof normalized.passedCount !== 'number' || normalized.passedCount < 0 || normalized.passedCount > normalized.executedCount) {
      throw new Error('REAL_TARGET_RUN requires valid details.passedCount <= executedCount.');
    }
    return normalized;
  }
  if (kind === 'UAT_SIGNOFF') {
    if (!isValidIsoDate(String(normalized.signedAt || ''))) throw new Error('UAT_SIGNOFF requires details.signedAt ISO timestamp.');
    if (!String(normalized.signerName || '').trim() || !String(normalized.signerRole || '').trim()) {
      throw new Error('UAT_SIGNOFF requires details.signerName and details.signerRole.');
    }
    if (normalized.accepted !== true) throw new Error('UAT_SIGNOFF requires details.accepted === true from the business sign-off record.');
    return normalized;
  }
  if (!isValidIsoDate(String(normalized.completedAt || ''))) throw new Error('PENTEST_REPORT requires details.completedAt ISO timestamp.');
  if (!String(normalized.assessor || '').trim()) throw new Error('PENTEST_REPORT requires details.assessor.');
  for (const key of ['criticalFindings', 'highFindings']) {
    if (typeof normalized[key] !== 'number' || normalized[key] < 0) throw new Error(`PENTEST_REPORT requires non-negative numeric details.${key}.`);
  }
  return normalized;
}

export class ValidationEvidenceService {
  private readonly filePath: string;
  private records: ValidationEvidenceRecord[] = [];

  constructor(filePath?: string) {
    this.filePath = filePath || process.env.ONESPEC_VALIDATION_EVIDENCE_PATH || path.join(process.cwd(), '.onespec-vault', 'validation-evidence.json');
    if (this.filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      if (fs.existsSync(this.filePath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as ValidationEvidenceRecord[];
          this.records = Array.isArray(parsed) ? parsed : [];
        } catch {
          this.records = [];
        }
      }
    }
  }

  private persist(): void {
    if (this.filePath === ':memory:') return;
    const temp = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.records, null, 2), 'utf8');
    fs.renameSync(temp, this.filePath);
  }

  public addEvidence(input: {
    projectId: string;
    orgId?: string;
    kind: ValidationEvidenceKind;
    title: string;
    owner: string;
    authorizationRef: string;
    artifactSha256: string;
    artifactRef: string;
    details?: Record<string, unknown>;
  }): ValidationEvidenceRecord {
    const projectId = input.projectId.trim();
    if (!projectId) throw new Error('projectId is required.');
    if (!REQUIRED_KINDS.includes(input.kind)) throw new Error(`Unsupported evidence kind: ${String(input.kind)}`);
    if (!input.title.trim() || !input.owner.trim() || !input.artifactRef.trim()) {
      throw new Error('title, owner, and artifactRef are required.');
    }
    if (!SHA256_RE.test(input.artifactSha256 || '')) throw new Error('artifactSha256 must be a 64-character SHA-256 hex digest.');
    const details = validateKindDetails(input.kind, input.details || {}, input);
    const record: ValidationEvidenceRecord = {
      evidenceId: `ev_${crypto.randomBytes(6).toString('hex')}`,
      projectId,
      ...(input.orgId ? { orgId: input.orgId } : {}),
      kind: input.kind,
      title: input.title.trim(),
      owner: input.owner.trim(),
      authorizationRef: input.authorizationRef.trim(),
      artifactSha256: input.artifactSha256.toLowerCase(),
      artifactRef: input.artifactRef.trim(),
      recordedAt: new Date().toISOString(),
      details,
    };
    this.records.push(record);
    this.persist();
    return record;
  }

  public listEvidence(projectId: string, orgId?: string): ValidationEvidenceRecord[] {
    return this.records
      .filter((r) => r.projectId === projectId && (!orgId || r.orgId === orgId))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  }

  public evaluate(projectId: string, orgId?: string): ValidationGateEvaluation {
    const items = this.listEvidence(projectId, orgId);
    const presentKinds = [...new Set(items.map((i) => i.kind))];
    const missingKinds = REQUIRED_KINDS.filter((kind) => !presentKinds.includes(kind));
    const latestByKind = new Map<ValidationEvidenceKind, ValidationEvidenceRecord>();
    for (const item of items) {
      if (!latestByKind.has(item.kind)) latestByKind.set(item.kind, item);
    }
    const latestPentest = latestByKind.get('PENTEST_REPORT');
    const pentestBlocking = latestPentest
      ? Number(latestPentest.details.criticalFindings || 0) > 0 || Number(latestPentest.details.highFindings || 0) > 0
      : false;
    const status: ValidationGateEvaluation['status'] =
      missingKinds.length === 0 && !pentestBlocking ? 'READY_FOR_PRODUCTION_REVIEW' : 'BLOCKED_EXTERNAL_EVIDENCE';
    return {
      projectId,
      status,
      provenance: 'EVIDENCE_REGISTER_ONLY_NO_EXECUTION',
      requiredKinds: REQUIRED_KINDS,
      presentKinds,
      missingKinds: pentestBlocking && !missingKinds.includes('PENTEST_REPORT') ? ['PENTEST_REPORT'] : missingKinds,
      items,
      evaluatedAt: new Date().toISOString(),
      note: pentestBlocking
        ? 'Latest pentest report contains unresolved critical/high findings; production review remains blocked.'
        : 'Gate reflects registered verifiable evidence only; it does not execute tests or replace human approval.',
    };
  }
}

export function getValidationEvidenceService(): ValidationEvidenceService {
  return new ValidationEvidenceService();
}

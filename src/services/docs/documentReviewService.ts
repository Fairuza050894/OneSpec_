import crypto from 'node:crypto';
import type { BenchmarkResultReport } from '../benchmark/groundTruthBenchmarkService';

export type DocumentReviewStatus = 'DRAFT' | 'REVIEWED' | 'APPROVED';

export interface ReviewActor {
  name: string;
  role: string;
  note?: string;
}

export interface ReviewHistoryEntry {
  sectionId: string;
  fromStatus: DocumentReviewStatus;
  toStatus: DocumentReviewStatus;
  actorName: string;
  actorRole: string;
  timestamp: string;
  contentHash: string;
  note?: string;
}

export interface DocumentSectionReview {
  sectionId: string;
  title: string;
  status: DocumentReviewStatus;
  contentHash: string;
  lastReviewedBy?: string;
  lastReviewedRole?: string;
  lastReviewedAt?: string;
  history: ReviewHistoryEntry[];
}

export interface DocumentReviewLedger {
  documentId: string;
  title: string;
  sections: DocumentSectionReview[];
  updatedAt: string;
}

export interface TestReportGovernanceMeta {
  scope: string;
  toolVersions: Record<string, string>;
  limitations: string[];
  benchmarkReport?: BenchmarkResultReport | null;
}

export function computeSectionHash(content: string): string {
  return crypto.createHash('sha256').update(content || '', 'utf8').digest('hex');
}

export function createDocumentReviewLedger(
  documentId: string,
  title: string,
  sections: Array<{ sectionId: string; title: string; content: string }>
): DocumentReviewLedger {
  const now = new Date().toISOString();
  return {
    documentId,
    title,
    updatedAt: now,
    sections: sections.map((sec) => ({
      sectionId: sec.sectionId,
      title: sec.title,
      status: 'DRAFT',
      contentHash: computeSectionHash(sec.content),
      history: [],
    })),
  };
}

export function transitionSectionReview(
  ledger: DocumentReviewLedger,
  sectionId: string,
  toStatus: 'REVIEWED' | 'APPROVED',
  actor: ReviewActor
): DocumentReviewLedger {
  const actorName = (actor.name || '').trim();
  const actorRole = (actor.role || '').trim();
  if (!actorName || !actorRole) {
    throw new Error('Reviewer name and role are required for ISO document sign-off.');
  }

  const now = new Date().toISOString();
  const sections = ledger.sections.map((sec) => {
    if (sec.sectionId !== sectionId) return sec;
    if (toStatus === 'APPROVED' && sec.status === 'DRAFT') {
      throw new Error(`Section "${sectionId}" must be REVIEWED before it can be APPROVED.`);
    }
    const entry: ReviewHistoryEntry = {
      sectionId,
      fromStatus: sec.status,
      toStatus,
      actorName,
      actorRole,
      timestamp: now,
      contentHash: sec.contentHash,
      note: actor.note,
    };
    return {
      ...sec,
      status: toStatus,
      lastReviewedBy: actorName,
      lastReviewedRole: actorRole,
      lastReviewedAt: now,
      history: [...sec.history, entry],
    };
  });

  return {
    ...ledger,
    sections,
    updatedAt: now,
  };
}

export function syncSectionContent(
  ledger: DocumentReviewLedger,
  sectionId: string,
  newContent: string
): DocumentReviewLedger {
  const newHash = computeSectionHash(newContent);
  const now = new Date().toISOString();
  let changed = false;

  const sections = ledger.sections.map((sec) => {
    if (sec.sectionId !== sectionId || sec.contentHash === newHash) return sec;
    changed = true;
    if (sec.status === 'REVIEWED' || sec.status === 'APPROVED') {
      const entry: ReviewHistoryEntry = {
        sectionId,
        fromStatus: sec.status,
        toStatus: 'DRAFT',
        actorName: 'SYSTEM_HASH_GUARD',
        actorRole: 'Integrity Verifier',
        timestamp: now,
        contentHash: newHash,
        note: 'Content modified after review/approval; reverted to DRAFT.',
      };
      return {
        ...sec,
        status: 'DRAFT' as DocumentReviewStatus,
        contentHash: newHash,
        history: [...sec.history, entry],
      };
    }
    return {
      ...sec,
      contentHash: newHash,
    };
  });

  return changed ? { ...ledger, sections, updatedAt: now } : ledger;
}

export function renderReviewGovernanceMarkdown(
  ledger: DocumentReviewLedger,
  testReportMeta?: TestReportGovernanceMeta
): string {
  const lines: string[] = [
    `## Document Review & Governance Ledger (${ledger.documentId})`,
    ``,
    `| Section | Title | Status | Last Reviewer | Role | Timestamp | SHA-256 (prefix) |`,
    `|---------|-------|--------|---------------|------|-----------|------------------|`,
  ];

  for (const sec of ledger.sections) {
    lines.push(
      `| ${sec.sectionId} | ${sec.title} | ${sec.status} | ${sec.lastReviewedBy || '—'} | ${sec.lastReviewedRole || '—'} | ${sec.lastReviewedAt || '—'} | ${sec.contentHash.slice(0, 12)} |`
    );
  }

  const unreviewed = ledger.sections.filter((s) => s.status === 'DRAFT');
  lines.push(``, `### Unreviewed / Draft Sections (${unreviewed.length})`);
  if (unreviewed.length === 0) {
    lines.push(`- None (all sections reviewed or approved).`);
  } else {
    for (const s of unreviewed) {
      lines.push(`- ${s.sectionId}: ${s.title} (Status: ${s.status})`);
    }
  }

  const allHistory = ledger.sections.flatMap((s) => s.history);
  lines.push(``, `### Review History Log (${allHistory.length} transitions)`);
  for (const h of allHistory) {
    lines.push(
      `- [${h.timestamp}] ${h.sectionId}: ${h.fromStatus} -> ${h.toStatus} by ${h.actorName} (${h.actorRole}) [hash:${h.contentHash.slice(0, 12)}]${h.note ? ` — ${h.note}` : ''}`
    );
  }

  if (testReportMeta) {
    lines.push(``, `### Test Report Scope, Tool Versions & Limitations`);
    lines.push(`- **Scope:** ${testReportMeta.scope}`);
    const versions = Object.entries(testReportMeta.toolVersions)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    lines.push(`- **Tool Versions:** ${versions || '—'}`);
    if (testReportMeta.benchmarkReport) {
      const b = testReportMeta.benchmarkReport;
      lines.push(
        `- **Ground-Truth Benchmark (W-06):** detectionRate=${Math.round(b.defects.detectionRate * 100)}% (${b.defects.detectedTotal}/${b.defects.seededTotal}), cleanHighFP=${b.defects.cleanFixtureHighFindings}, flakeRate=${Math.round(b.tests.flakeRate * 100)}%`
      );
    } else {
      lines.push(`- **Ground-Truth Benchmark (W-06):** NOT_RUN`);
    }
    lines.push(`- **Limitations:**`);
    for (const lim of testReportMeta.limitations) {
      lines.push(`  - ${lim}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

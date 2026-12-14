/**
 * ONESPEC V5 W-10 — ISO Document Review Workflow Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDocumentReviewLedger,
  transitionSectionReview,
  syncSectionContent,
  renderReviewGovernanceMarkdown,
} from '../services/docs/documentReviewService';

test('W-10: DRAFT -> REVIEWED -> APPROVED transitions, content edit invalidates back to DRAFT, and export includes history + benchmark appendix', () => {
  let ledger = createDocumentReviewLedger('DOC-BRD-01', 'Enterprise BRD', [
    { sectionId: 'SEC-01', title: 'Executive Scope', content: 'Initial scope v1' },
    { sectionId: 'SEC-02', title: 'Security Controls', content: 'Initial controls v1' },
  ]);

  assert.equal(ledger.sections[0].status, 'DRAFT');

  // Cannot jump directly from DRAFT to APPROVED
  assert.throws(() =>
    transitionSectionReview(ledger, 'SEC-01', 'APPROVED', {
      name: 'Siti Aminah',
      role: 'Lead Reviewer',
    })
  );

  // DRAFT -> REVIEWED -> APPROVED
  ledger = transitionSectionReview(ledger, 'SEC-01', 'REVIEWED', {
    name: 'Siti Aminah',
    role: 'Technical Writer',
  });
  assert.equal(ledger.sections[0].status, 'REVIEWED');

  ledger = transitionSectionReview(ledger, 'SEC-01', 'APPROVED', {
    name: 'Rudi Hartono',
    role: 'Solution Architect',
  });
  assert.equal(ledger.sections[0].status, 'APPROVED');
  assert.equal(ledger.sections[0].lastReviewedBy, 'Rudi Hartono');
  assert.equal(ledger.sections[0].history.length, 2);

  // Modifying content after APPROVED automatically reverts section to DRAFT
  ledger = syncSectionContent(ledger, 'SEC-01', 'Modified scope v2');
  assert.equal(ledger.sections[0].status, 'DRAFT');
  assert.equal(ledger.sections[0].history.length, 3);
  assert.equal(ledger.sections[0].history[2].toStatus, 'DRAFT');

  const md = renderReviewGovernanceMarkdown(ledger, {
    scope: 'Web Portal Staging (Read-Only)',
    toolVersions: { playwright: '1.64.1', axeCore: '4.14.1' },
    limitations: ['Desktop/mobile native apps out of scope'],
  });
  assert.ok(md.includes('Document Review & Governance Ledger'));
  assert.ok(md.includes('Unreviewed / Draft Sections (2)'));
  assert.ok(md.includes('Rudi Hartono'));
  assert.ok(md.includes('playwright=1.64.1'));
  assert.ok(md.includes('Desktop/mobile native apps out of scope'));
});

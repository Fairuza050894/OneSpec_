/**
 * ONESPEC V3-06 (F3-06) — Meaningful 6-State Step Status & Temuan Baru Regression Suite
 *
 * Verifies:
 * 1. StepStatus includes NOT_RUN | RUNNING | COMPLETED | PARTIAL | BLOCKED | STALE.
 * 2. Acceptance criteria:
 *    - DAST 0/10 -> NOT_RUN
 *    - Z3 not installed -> PARTIAL
 *    - release gate NO_GO -> step 7 and step 12 BLOCKED
 * 3. Every one of Steps 1..12 implements exact PARTIAL / BLOCKED / COMPLETED / NOT_RUN rules:
 *    - Step 1: crawl without notes & !withoutNotesConfirmed -> PARTIAL; with notes or confirmed without notes -> COMPLETED
 *    - Step 2: INFERRED/black-box -> PARTIAL; STATIC_ANALYSIS / live DB -> COMPLETED
 *    - Step 3: all AS_BUILT -> PARTIAL; >=1 STAKEHOLDER_SOURCE approved -> COMPLETED
 *    - Step 4: traceFindings present -> PARTIAL; 0 traceFindings -> COMPLETED
 *    - Step 5: below threshold / black-box -> PARTIAL; >= threshold / source+live DB -> COMPLETED
 *    - Step 6: baseline mode -> PARTIAL; with source requirement baseline -> COMPLETED
 *    - Step 7: NOT_RUN/SMOKE -> PARTIAL; NO_GO -> BLOCKED; PRODUCTION_GO -> COMPLETED; all NOT_RUN -> NOT_RUN
 *    - Step 8: partially evaluated controls -> PARTIAL; all applicable evaluated -> COMPLETED
 *    - Step 9: 0/10 -> NOT_RUN; 1..7 -> PARTIAL; >=8 & 0 high/crit -> COMPLETED; high/crit open -> BLOCKED
 *    - Step 10: !z3Installed -> PARTIAL; violated -> BLOCKED; all solved -> COMPLETED
 *    - Step 11: CHALLENGE -> BLOCKED; consensus -> COMPLETED
 *    - Step 12: NO_GO -> BLOCKED; GO + signOff -> COMPLETED; missing signOff/CONDITIONAL -> PARTIAL
 * 4. StageNav UI renders icon + visible text for all 6 states and COMPLETED/PARTIAL/BLOCKED stage summary.
 * 5. V3-05 newly flagged items: zero 'EnterpriseRecord' in selfHealingPatchService; initial page.tsx discoveryResult has empty tables.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StageNav, computeStepStatus } from '../components/shared/StageNav';
import { selfHealingPatchService } from '../services/selfHealingPatchService';

test('V3-06 Acceptance: DAST 0/10 -> NOT_RUN, Z3 not installed -> PARTIAL, NO_GO -> Step 7 & 12 BLOCKED', () => {
  const baseState: any = {
    appName: 'TargetApp',
    rtmRows: [
      {
        testId: 'TC-001',
        executionVerdict: 'FAILED',
        assertionLevel: 'FUNCTIONAL',
        executionPriorityTier: 'P0_CRITICAL_SMOKE',
      },
    ],
    owaspDastSummary: {
      testedVectorsCount: 0,
      totalVectorsCount: 10,
      vulnerabilitiesCount: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      findings: [
        { id: 'VULN-API1-001', severity: 'HIGH', status: 'NOT_TESTED', provenance: 'NOT_RUN' },
      ],
    },
    smtVerificationSummary: {
      z3Installed: false,
      totalInvariants: 2,
      provenCount: 0,
      violatedCount: 0,
      invariants: [{ solverVerdict: 'SPEC_GENERATED', solverSatisfiability: 'NOT_SOLVED' }],
    },
    knowledgeGraphSummary: { totalNodes: 5 },
    releaseSignOff: { approvedBy: 'Release Mgr' },
  };

  assert.equal(computeStepStatus(9, baseState, false), 'NOT_RUN', 'DAST 0/10 must be NOT_RUN even when placeholder findings exist');
  assert.equal(computeStepStatus(10, baseState, false), 'PARTIAL', 'SMT without Z3 installed must be PARTIAL');
  assert.equal(computeStepStatus(7, baseState, false), 'BLOCKED', 'Runner with NO_GO gate must be BLOCKED');
  assert.equal(computeStepStatus(12, baseState, false), 'BLOCKED', 'Summary when gate is NO_GO must be BLOCKED even if signOff object exists');
});

test('V3-06 Steps 1..6: Strict semantic status transitions across Ingestion, Architecture, Specs, RTM, Discovery, Gap', () => {
  const crawlOnlyState: any = {
    appName: 'Portal',
    targetUrl: 'https://portal.example.test',
    hasSourceRequirements: false,
    withoutNotesConfirmed: false,
    bpmnXml: '<bpmn:definitions/>',
    deconstructedArchitecture: { appName: 'Portal' },
    databaseTables: [{ id: 'TBL-1', tableName: 'orders', provenance: 'INFERRED', kind: 'API_PAYLOAD_MODEL', primaryKeys: ['id'], columns: [] }],
    dbProvenance: 'INFERRED',
    brdMatrixRows: [{ ruleId: 'BR-01', origin: 'AS_BUILT_DISCOVERED' }],
    rtmRows: [{ testId: 'TC-01', moduleId: 'MOD-01', brdRef: 'BR-01', validationRef: 'VR-01', traceStatus: 'UNLINKED' }],
    traceFindings: [{ type: 'MISSING_MODULE', id: 'TC-01', detail: 'Missing module' }],
    discoveryResult: { mode: 'MODE_C_STAGING', apiEndpoints: [{ path: '/api/orders' }], databaseTables: [], dbProvenance: 'INFERRED' },
    gapAuditSummary: { totalAudited: 3, isZeroDocMode: true, hasSourceRequirements: false, complianceRatePercent: null },
  };

  assert.equal(computeStepStatus(1, crawlOnlyState, false), 'PARTIAL');
  assert.equal(computeStepStatus(2, crawlOnlyState, false), 'PARTIAL');
  assert.equal(computeStepStatus(3, crawlOnlyState, false), 'PARTIAL');
  assert.equal(computeStepStatus(4, crawlOnlyState, false), 'PARTIAL');
  assert.equal(computeStepStatus(5, crawlOnlyState, false), 'PARTIAL');
  assert.equal(computeStepStatus(6, crawlOnlyState, false), 'PARTIAL');

  const withoutNotesMarked = { ...crawlOnlyState, withoutNotesConfirmed: true };
  assert.equal(computeStepStatus(1, withoutNotesMarked, false), 'COMPLETED', 'Step 1 becomes COMPLETED when withoutNotesConfirmed is true');

  const verifiedSourceState: any = {
    appName: 'Portal',
    targetUrl: 'https://portal.example.test',
    hasSourceRequirements: true,
    rawStakeholderNotes: 'MoM notes verified',
    deconstructedArchitecture: { appName: 'Portal' },
    dbProvenance: 'LIVE_INTROSPECTION',
    brdMatrixRows: [{ ruleId: 'REQ-SRC-01', origin: 'STAKEHOLDER_SOURCE', approved: true }],
    rtmRows: [{ testId: 'TC-01', traceStatus: 'LINKED' }],
    traceFindings: [],
    discoveryResult: {
      mode: 'MODE_A_GIT',
      apiEndpoints: [{ path: '/api/orders', controllerPath: 'src/routes/orders.ts' }],
      databaseTables: [{ id: 'TBL-1', tableName: 'orders', kind: 'PHYSICAL_DB_TABLE', provenance: 'DB_CATALOG_LIVE', primaryKeys: ['id'], columns: [] }],
      dbProvenance: 'LIVE_INTROSPECTION',
    },
    gapAuditSummary: { totalAudited: 3, isZeroDocMode: false, hasSourceRequirements: true, complianceRatePercent: 100 },
  };

  assert.equal(computeStepStatus(1, verifiedSourceState, false), 'COMPLETED');
  assert.equal(computeStepStatus(2, verifiedSourceState, false), 'COMPLETED');
  assert.equal(computeStepStatus(3, verifiedSourceState, false), 'COMPLETED');
  assert.equal(computeStepStatus(4, verifiedSourceState, false), 'COMPLETED');
  assert.equal(computeStepStatus(5, verifiedSourceState, false), 'COMPLETED');
  assert.equal(computeStepStatus(6, verifiedSourceState, false), 'COMPLETED');
});

test('V3-06 Steps 7..12: Execution, GRC, DAST, SMT, Delphi Review, Summary strict rules', () => {
  const partialExecutionState: any = {
    rtmRows: [
      { testId: 'TC-1', executionVerdict: 'PASSED', assertionLevel: 'SMOKE', executionPriorityTier: 'P0_CRITICAL_SMOKE' },
      { testId: 'TC-2', executionVerdict: 'NOT_RUN', assertionLevel: 'NOT_EXECUTED', executionPriorityTier: 'P1_CORE_REGRESSION' },
    ],
    complianceAssessment: {
      scorecard: { totalControlsAudited: 2, compliantCount: 1, partiallySatisfiedCount: 1, nonCompliantCount: 0 },
      controls: [{ evidenceStatus: 'VERIFIED_COMPLIANT' }, { evidenceStatus: 'PARTIALLY_SATISFIED' }],
    },
    owaspDastSummary: {
      testedVectorsCount: 4,
      vulnerabilitiesCount: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      findings: [{ id: 'F-1', severity: 'LOW', status: 'VERIFIED_SECURE', provenance: 'OBSERVED_PROBE' }],
    },
    smtVerificationSummary: {
      z3Installed: true,
      totalInvariants: 2,
      provenCount: 1,
      violatedCount: 0,
      invariants: [
        { solverVerdict: 'PROVEN_CORRECT', solverSatisfiability: 'UNSAT' },
        { solverVerdict: 'SPEC_GENERATED', solverSatisfiability: 'NOT_SOLVED' },
      ],
    },
    delphiConsensusSummary: {
      clearanceVerdict: 'NOT_CONSENSUS',
      rounds: [{ roundNumber: 3, entries: [{ persona: 'QA_LEAD', stance: 'CHALLENGE' }] }],
      signOffSeals: [{ persona: 'QA_LEAD', status: 'CHALLENGED_UNRESOLVED' }],
    },
    knowledgeGraphSummary: { totalNodes: 4 },
  };

  assert.equal(computeStepStatus(7, partialExecutionState, false), 'PARTIAL');
  assert.equal(computeStepStatus(8, partialExecutionState, false), 'PARTIAL');
  assert.equal(computeStepStatus(9, partialExecutionState, false), 'PARTIAL');
  assert.equal(computeStepStatus(10, partialExecutionState, false), 'PARTIAL');
  assert.equal(computeStepStatus(11, partialExecutionState, false), 'BLOCKED');
  assert.equal(computeStepStatus(12, partialExecutionState, false), 'PARTIAL');

  const blockedSecurityAndSmt: any = {
    rtmRows: [{ testId: 'TC-1', executionVerdict: 'NOT_RUN' }],
    owaspDastSummary: {
      testedVectorsCount: 8,
      vulnerabilitiesCount: { critical: 0, high: 1, medium: 0, low: 0, info: 0 },
      findings: [{ id: 'F-1', severity: 'HIGH', status: 'VULNERABLE', provenance: 'OBSERVED_PROBE' }],
    },
    smtVerificationSummary: {
      z3Installed: true,
      totalInvariants: 1,
      provenCount: 0,
      violatedCount: 1,
      invariants: [{ solverVerdict: 'INVARIANT_VIOLATED', solverSatisfiability: 'SAT' }],
    },
  };
  assert.equal(computeStepStatus(7, blockedSecurityAndSmt, false), 'NOT_RUN', 'All NOT_RUN without traces must be NOT_RUN');
  assert.equal(computeStepStatus(9, blockedSecurityAndSmt, false), 'BLOCKED', 'Open high/critical DAST finding must block Step 9');
  assert.equal(computeStepStatus(10, blockedSecurityAndSmt, false), 'BLOCKED', 'Violated SMT invariant must block Step 10');

  const fullGreenState: any = {
    rtmRows: [{ testId: 'TC-1', executionVerdict: 'PASSED', assertionLevel: 'FUNCTIONAL', executionPriorityTier: 'P0_CRITICAL_SMOKE' }],
    complianceAssessment: {
      scorecard: { totalControlsAudited: 2, compliantCount: 2, partiallySatisfiedCount: 0, nonCompliantCount: 0 },
      controls: [{ evidenceStatus: 'VERIFIED_COMPLIANT' }, { evidenceStatus: 'VERIFIED_COMPLIANT' }],
    },
    owaspDastSummary: {
      testedVectorsCount: 8,
      vulnerabilitiesCount: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
      findings: [],
    },
    smtVerificationSummary: {
      z3Installed: true,
      totalInvariants: 2,
      provenCount: 2,
      violatedCount: 0,
      invariants: [
        { solverVerdict: 'PROVEN_CORRECT', solverSatisfiability: 'UNSAT' },
        { solverVerdict: 'PROVEN_CORRECT', solverSatisfiability: 'UNSAT' },
      ],
    },
    delphiConsensusSummary: {
      clearanceVerdict: 'CONDITIONAL',
      rounds: [{ roundNumber: 3, entries: [{ persona: 'QA_LEAD', stance: 'APPROVE' }] }],
      signOffSeals: [{ persona: 'QA_LEAD', status: 'SIGNED_APPROVED' }],
    },
    knowledgeGraphSummary: { totalNodes: 4 },
    releaseSignOff: { approvedBy: 'Release Mgr', releaseGateStatus: 'PRODUCTION_GO' },
  };

  assert.equal(computeStepStatus(7, fullGreenState, false), 'COMPLETED');
  assert.equal(computeStepStatus(8, fullGreenState, false), 'COMPLETED');
  assert.equal(computeStepStatus(9, fullGreenState, false), 'COMPLETED');
  assert.equal(computeStepStatus(10, fullGreenState, false), 'COMPLETED');
  assert.equal(computeStepStatus(11, fullGreenState, false), 'COMPLETED');
  assert.equal(computeStepStatus(12, fullGreenState, false), 'COMPLETED');
});

test('V3-06 UI StageNav renders PARTIAL status badge (icon + text) and stage COMPLETED/PARTIAL/BLOCKED summary', () => {
  const state: any = {
    appName: 'Portal',
    targetUrl: 'https://portal.example.test',
    hasSourceRequirements: false,
    withoutNotesConfirmed: false,
    brdMatrixRows: [{ ruleId: 'BR-01', origin: 'AS_BUILT_DISCOVERED' }],
    rtmRows: [
      { testId: 'TC-1', executionVerdict: 'FAILED', assertionLevel: 'FUNCTIONAL', executionPriorityTier: 'P0_CRITICAL_SMOKE', traceStatus: 'LINKED' },
    ],
    traceFindings: [],
    owaspDastSummary: {
      testedVectorsCount: 0,
      findings: [{ id: 'API1', severity: 'HIGH', status: 'NOT_TESTED', provenance: 'NOT_RUN' }],
    },
    smtVerificationSummary: { z3Installed: false, totalInvariants: 1, provenCount: 0, violatedCount: 0, invariants: [] },
    delphiConsensusSummary: { clearanceVerdict: 'NOT_CONSENSUS', rounds: [] },
    releaseSignOff: { approvedBy: 'QA' },
  };

  const html = renderToStaticMarkup(
    React.createElement(StageNav, {
      activeStep: 7,
      onSelectStep: () => {},
      compiledState: state,
      locale: 'id',
    })
  );

  assert.ok(html.includes('data-status="PARTIAL"'), 'StageNav must render PARTIAL badge');
  assert.ok(html.includes('Parsial'), 'Indonesian locale must render visible Parsial text');
  assert.ok(html.includes('data-status="BLOCKED"'), 'StageNav must render BLOCKED badge');
  assert.ok(html.includes('Terblokir'), 'Indonesian locale must render visible Terblokir text');
  assert.ok(html.includes('data-status="NOT_RUN"'), 'DAST 0/10 must render NOT_RUN badge');
  assert.ok(html.includes('data-testid="stage-summary-stage4"'), 'Stage 4 header must render COMPLETED/PARTIAL/BLOCKED summary');
  assert.ok(!html.includes('hidden min-[1400px]:inline'), 'Status text must not be hidden at standard desktop width');
});

test('V3-05 Temuan Baru Fixes: selfHealingPatchService omits EnterpriseRecord & page.tsx does not seed getDefaultErdTables', () => {
  const emptyCompileState: any = {
    appName: 'StaticPortal',
    targetUrl: 'https://static.example.test',
    databaseTables: [],
    validationRules: [],
    pipelineStages: [],
    gapAuditItems: [],
  };
  const patchText = selfHealingPatchService.generateUnifiedGitPatch(emptyCompileState);
  assert.equal(patchText.includes('EnterpriseRecord'), false, 'Patch generator must not emit EnterpriseRecord table');
  assert.ok(patchText.includes('NOT_AVAILABLE'), 'Patch SQL must honestly report NOT_AVAILABLE when tables are empty');

  const pageCode = fs.readFileSync(path.resolve(process.cwd(), 'src/app/page.tsx'), 'utf8');
  assert.equal(pageCode.includes('getDefaultErdTables'), false, 'page.tsx must not pre-seed synthetic ERD tables via getDefaultErdTables');
});

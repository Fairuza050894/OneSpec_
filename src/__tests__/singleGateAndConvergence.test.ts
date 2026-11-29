/**
 * ONESPEC V3-07 (F3-07) — Single Release Gate Source & Unified Convergence Formula Suite
 *
 * Verifies:
 * 1. delphiConsensusService strictly accepts gateVerdict (defaults to NO_GO when omitted,
 *    never infers GO from smoke executionTraces), sets QA_LEAD to CHALLENGE when runner is NO_GO,
 *    and omits "Release Gate: GO" across rounds and clearance packet.
 * 2. One unified convergence/consensus formula everywhere (consensusScorePercent === convergenceScorePercent).
 * 3. Step 12 UniversalKnowledgeGraphWorkbench uses GateBanner; when gate is NO_GO:
 *    - Displays "BELUM SIAP"
 *    - Shows readiness score in gray (text-zinc-400) with "tidak berlaku selama gate NO GO"
 *    - Never shows "READY WITH ADVISORIES"
 * 4. Fact-grounded headlines replace banned marketing phrasing across src/ (0 grep hits).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { delphiConsensusService } from '../services/delphiConsensusService';
import { computeUnifiedQualityMetrics } from '../services/sdlcCompiler';
import { sdlcKnowledgeGraphService } from '../services/sdlcKnowledgeGraphService';
import { DelphiConsensusWorkbench } from '../components/consensus/DelphiConsensusWorkbench';
import { UniversalKnowledgeGraphWorkbench } from '../components/ontology/UniversalKnowledgeGraphWorkbench';

const BANNED_SUMMARY_PHRASE = ['operates', 'reliably'].join(' ');

function collectSrcFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      results.push(...collectSrcFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('V3-07 Repo Scan: Zero banned generic reliability phrasing remains anywhere in src/', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const files = collectSrcFiles(srcRoot);
  const hits: string[] = [];
  const regex = new RegExp(BANNED_SUMMARY_PHRASE, 'i');
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    if (regex.test(text)) {
      hits.push(path.relative(process.cwd(), f));
    }
  }
  assert.deepEqual(hits, [], `"${BANNED_SUMMARY_PHRASE}" must not appear anywhere in src/`);
});

test('V3-07 Single Gate & Unified Convergence: NO_GO forces QA_LEAD CHALLENGE without "Release Gate: GO", omitted gate defaults NO_GO, and convergence === consensus', () => {
  const rtmWithFailure: any[] = [
    { testId: 'TC-001', executionVerdict: 'PASSED', assertionLevel: 'FUNCTIONAL', executionPriorityTier: 'P0_CRITICAL_SMOKE' },
    { testId: 'TC-002', executionVerdict: 'FAILED', assertionLevel: 'FUNCTIONAL', executionPriorityTier: 'P0_CRITICAL_SMOKE' },
  ];
  const unified = computeUnifiedQualityMetrics({ rtmRows: rtmWithFailure } as any);
  assert.equal(unified.releaseGateStatus, 'NO_GO');

  const delphiFromNoGo = delphiConsensusService.simulateConsensus({
    appName: 'EnterprisePortal',
    targetUrl: 'https://portal.example.test',
    apiEndpoints: [{ id: 'EP-01', method: 'POST', path: '/api/orders' } as any],
    databaseTables: [],
    validationRules: [],
    businessRules: [],
    rtmRows: rtmWithFailure,
    gateVerdict: unified.releaseGateStatus,
  });

  const qaRound3 = delphiFromNoGo.rounds[2]?.entries.find((e) => e.persona === 'QA_LEAD');
  assert.equal(qaRound3?.stance, 'CHALLENGE', 'QA_LEAD must CHALLENGE when runner is NO_GO');
  assert.equal(delphiFromNoGo.clearanceVerdict, 'NOT_CONSENSUS');
  assert.equal(
    delphiFromNoGo.rounds.flatMap((r) => r.entries).some((e) => e.statement.includes('Release Gate: GO')),
    false,
    'Delphi rounds must NOT claim Release Gate: GO when runner is NO_GO'
  );
  assert.equal(
    delphiFromNoGo.clearancePacketMarkdown.includes('Release Gate: GO'),
    false,
    'Clearance packet must NOT contain Release Gate: GO when runner is NO_GO'
  );
  assert.equal(
    delphiFromNoGo.consensusScorePercent,
    delphiFromNoGo.convergenceScorePercent,
    'Unified convergence formula must match across consensusScorePercent and convergenceScorePercent'
  );

  // Even if smoke executionTraces look PASSED, omitting gateVerdict MUST default to NO_GO (no secondary gate derivation)
  const delphiOmittedGate = delphiConsensusService.simulateConsensus({
    appName: 'EnterprisePortal',
    targetUrl: 'https://portal.example.test',
    apiEndpoints: [],
    databaseTables: [],
    validationRules: [],
    businessRules: [],
    executionTraces: [{ overallVerdict: 'PASSED', totalDurationMs: 40 }],
  });
  const qaOmitted = delphiOmittedGate.rounds[2]?.entries.find((e) => e.persona === 'QA_LEAD');
  assert.equal(qaOmitted?.stance, 'CHALLENGE', 'Omitted gateVerdict must default to NO_GO even with PASSED traces');
  assert.equal(delphiOmittedGate.consensusScorePercent, delphiOmittedGate.convergenceScorePercent);

  // Mixed stances (CONDITIONAL_GO) must also yield identical consensus & convergence % (eliminates 58% vs 50% drift)
  const conditionalDelphi = delphiConsensusService.simulateConsensus({
    appName: 'EnterprisePortal',
    targetUrl: 'https://portal.example.test',
    apiEndpoints: [{ id: 'EP-01', method: 'GET', path: '/api/health' } as any],
    databaseTables: [],
    validationRules: [],
    businessRules: [],
    gateVerdict: 'CONDITIONAL_GO',
    dastStatus: 'NOT_RUN',
    complianceRate: 80,
    isAsBuiltOnly: true,
    hasStakeholderRequirements: false,
    dbSchemaInferred: true,
  });
  assert.equal(conditionalDelphi.consensusScorePercent, conditionalDelphi.convergenceScorePercent);

  const delphiHtml = renderToStaticMarkup(
    React.createElement(DelphiConsensusWorkbench, {
      appName: 'EnterprisePortal',
      targetUrl: 'https://portal.example.test',
      apiEndpoints: [{ id: 'EP-01', method: 'GET', path: '/api/health' } as any],
      databaseTables: [],
      validationRules: [],
      businessRules: [],
      rtmRows: rtmWithFailure,
      gateVerdict: 'NO_GO',
    })
  );
  assert.ok(delphiHtml.includes(`CONVERGENCE: ${delphiFromNoGo.convergenceScorePercent}%`));
  assert.ok(!delphiHtml.includes('Release Gate: GO'));
});

test('V3-07 Step 12 UI & Digest: NO_GO shows GateBanner, "BELUM SIAP", muted gray score with "tidak berlaku selama gate NO GO", and factual summary', () => {
  const noGoRtm: any[] = [
    {
      testId: 'TC-001',
      moduleName: 'Auth',
      executionVerdict: 'FAILED',
      assertionLevel: 'FUNCTIONAL',
      executionPriorityTier: 'P0_CRITICAL_SMOKE',
    },
    {
      testId: 'TC-002',
      moduleName: 'Orders',
      executionVerdict: 'NOT_RUN',
      assertionLevel: 'NOT_EXECUTED',
      executionPriorityTier: 'P1_CORE_REGRESSION',
    },
  ];

  const graphSummary = sdlcKnowledgeGraphService.buildUniversalGraph({
    appName: 'LogisticsHub',
    targetUrl: 'https://hub.example.test',
    locale: 'en',
    apiEndpoints: [{ id: 'EP-01', method: 'POST', path: '/api/login' } as any],
    databaseTables: [],
    validationRules: [],
    businessRules: [],
    rtmRows: noGoRtm,
    bugReports: [{ bugId: 'BUG-01', severity: 'MINOR', title: 'Validation copy mismatch' } as any],
  });

  const banner = graphSummary.laypersonExecutiveDigest.overallHealthBanner;
  assert.equal(banner.verdictTone, 'BLOCKED');
  assert.equal(banner.verdictStatus, 'BELUM SIAP');
  assert.equal(banner.plainHeadline.includes(BANNED_SUMMARY_PHRASE), false);
  assert.ok(banner.plainHeadline.includes('1 failed test(s)'), `Expected failed count in headline: ${banner.plainHeadline}`);
  assert.ok(banner.plainHeadline.includes('1 NOT_RUN'), `Expected NOT_RUN count in headline: ${banner.plainHeadline}`);

  const compiledState: any = {
    appName: 'LogisticsHub',
    targetUrl: 'https://hub.example.test',
    rtmRows: noGoRtm,
    databaseTables: [],
    validationRules: [],
    brdMatrixRows: [],
    apiEndpoints: [{ id: 'EP-01', method: 'POST', path: '/api/login' }],
  };

  const step12Html = renderToStaticMarkup(
    React.createElement(UniversalKnowledgeGraphWorkbench, {
      appName: 'LogisticsHub',
      targetUrl: 'https://hub.example.test',
      apiEndpoints: [{ id: 'EP-01', method: 'POST', path: '/api/login' } as any],
      databaseTables: [],
      validationRules: [],
      businessRules: [],
      rtmRows: noGoRtm,
      compiledState,
    })
  );

  assert.ok(step12Html.includes('data-testid="gate-banner"'), 'Step 12 must render GateBanner');
  assert.ok(step12Html.includes('data-gate-verdict="NO_GO"'), 'Step 12 GateBanner must reflect NO_GO verdict');
  assert.ok(step12Html.includes('BELUM SIAP'), 'Step 12 readiness card must display BELUM SIAP');
  assert.ok(step12Html.includes('tidak berlaku selama gate NO GO'), 'Step 12 must explain score is inapplicable while NO GO');
  assert.ok(step12Html.includes('text-zinc-400'), 'Readiness score must be rendered in muted gray on NO GO');
  assert.equal(step12Html.includes('READY WITH ADVISORIES'), false, 'Step 12 must never display READY WITH ADVISORIES on NO_GO');
});

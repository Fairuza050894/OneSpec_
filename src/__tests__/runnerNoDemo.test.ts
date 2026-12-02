/**
 * ONESPEC V3-04 — Repo-wide Demo Value Scanner & Honest Empty-State Rendering Suite
 *
 * Verifies:
 * 1. Zero hardcoded demo strings across src/ outside tests/domainPacks:
 *    - 'INDEX ADVISABLE · 1,420'
 *    - 'Zero Hallucination'
 *    - '0 Exposed Secrets'
 *    - 'idx_records_lookup'
 *    - 'handler.ts:88'
 *    - 'handler.controller.ts:42'
 * 2. runnerDefaults.ts & automationSynthesizerService expose NOT_RUN empty defaults
 *    with zero fabricated 86ms / 3 req/s / 86 selectors / 1,420ms values.
 * 3. RunnerTelemetryTab & RunnerQualityIntelligenceTab rendered with empty state show
 *    only '—' + 'Belum dijalankan' for all metric slots, zero demo numbers, and
 *    hide "Database Persistence & Query Plan" unless a real explainPlan exists.
 * 4. RunnerStageInspector replaces fake SQL migration execution with unapplied .md suggestion.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { automationSynthesizerService } from '../services/automationSynthesizer';
import {
  DEFAULT_STREAM_LOGS,
  DEFAULT_PILLAR_STATUSES,
  getDefaultToolStatuses,
} from '../components/runner/runnerDefaults';
import { RunnerTelemetryTab } from '../components/runner/RunnerTelemetryTab';
import { RunnerQualityIntelligenceTab } from '../components/runner/RunnerQualityIntelligenceTab';
import { RunnerStageInspector } from '../components/runner/RunnerStageInspector';

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'domainPacks' || entry.name === 'node_modules') continue;
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('V3-04 Repo Scanner: Zero hardcoded demo literals remain anywhere in src/ outside tests', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const files = collectSourceFiles(srcRoot);
  assert.ok(files.length > 20, 'Must scan repository TS/TSX files');

  const forbiddenLiterals = [
    'INDEX ADVISABLE · 1,420',
    'Zero Hallucination',
    '0 Exposed Secrets',
    'idx_records_lookup',
    'handler.ts:88',
    'handler.ts:42',
    'handler.controller.ts:42',
    'Probed 86 selectors',
    'Measured 3 req/s',
    '1,420ms to 6ms',
  ];

  const violations: string[] = [];
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(process.cwd(), filePath);
    for (const literal of forbiddenLiterals) {
      if (content.includes(literal)) {
        violations.push(`${rel} contains "${literal}"`);
      }
    }
  }

  assert.deepEqual(violations, [], `Forbidden demo literals found:\n${violations.join('\n')}`);
});

test('V3-04 Empty Defaults: runnerDefaults & automationSynthesizerService emit NOT_RUN without 86ms / 3 req/s / handler.ts', () => {
  assert.equal(DEFAULT_STREAM_LOGS.length, 0, 'DEFAULT_STREAM_LOGS must start empty');

  for (const [id, pillar] of Object.entries(DEFAULT_PILLAR_STATUSES)) {
    assert.equal(pillar.status, 'NOT_RUN', `Pillar ${id} must initialize as NOT_RUN`);
    assert.equal(pillar.latencyMs, 0, `Pillar ${id} latency must initialize as 0`);
  }

  const k6Empty = automationSynthesizerService.getK6MetricSummary(50, 30);
  assert.equal(k6Empty.provenance, 'NOT_RUN');
  assert.equal(k6Empty.throughputRps, 0);
  assert.equal(k6Empty.latency.p95, 0);
  assert.equal(k6Empty.thresholds.httpReqDurationP95Pass, false);
  assert.equal(k6Empty.thresholds.httpReqFailedPass, false);

  const tracesEmpty = automationSynthesizerService.getBenchmarkExecutionTraces();
  assert.equal(tracesEmpty.length, 0, 'Unexecuted benchmark traces must be empty');

  const toolDefaults = getDefaultToolStatuses(0, 0, 0, 0, k6Empty, false, 50, 0);
  assert.equal(toolDefaults.playwright.status, 'NOT_RUN');
  assert.equal(toolDefaults.playwright.latencyMs, 0);
  assert.equal(toolDefaults.postman.status, 'NOT_RUN');
  assert.equal(toolDefaults.k6.status, 'NOT_RUN');
});

test('V3-04 Empty State Render: RunnerTelemetryTab & RunnerQualityIntelligenceTab render — + Belum dijalankan with zero fake numbers', () => {
  const k6Empty = automationSynthesizerService.getK6MetricSummary(0, 0);

  const telemetryHtml = renderToStaticMarkup(
    React.createElement(RunnerTelemetryTab, {
      isId: true,
      functionalResults: [],
      passedCount: 0,
      warningCount: 0,
      failedCount: 0,
      executedCount: 0,
      notRunCount: 0,
      smokeOnlyCount: 0,
      passRatePercent: 0,
      executionCoveragePercent: 0,
      releaseGateVerdict: 'NOT_EXECUTED',
      totalCases: 0,
      isK6Probe: false,
      k6Metrics: k6Empty,
      selectedVus: 50,
      selectedDuration: 30,
      e1: undefined,
      e2: undefined,
      e3: undefined,
      g5: undefined,
      epCount: 0,
      visualParityPercent: null,
      e3ShiftedPins: null,
      activeTrace: null,
      pipelineViewMode: 'CARDS',
      setPipelineViewMode: () => {},
      effectiveTargetUrl: 'https://example.internal',
      handleDownloadMigrationSql: () => {},
      isRunningAll: false,
      activeRunningStageIndex: -1,
      onSelectStage: () => {},
    })
  );

  // Must show '—' and 'Belum dijalankan', never hardcoded demo telemetry
  assert.ok(telemetryHtml.includes('—'), 'Empty RunnerTelemetryTab must display —');
  assert.ok(telemetryHtml.includes('Belum dijalankan'), 'Empty RunnerTelemetryTab must display Belum dijalankan chips');
  assert.equal(telemetryHtml.includes('86ms'), false);
  assert.equal(telemetryHtml.includes('3 req/s'), false);
  assert.equal(telemetryHtml.includes('1,420ms'), false);
  assert.equal(telemetryHtml.includes('12ms'), false);
  assert.equal(telemetryHtml.includes('38ms'), false);
  assert.equal(telemetryHtml.includes('36 Probes'), false);
  assert.equal(telemetryHtml.includes('100% Parity'), false);
  assert.equal(telemetryHtml.includes('100% Grounded'), false);
  assert.equal(telemetryHtml.includes('Database Persistence &amp; Query Plan'), false, 'Template DB query plan must NOT appear without real explainPlan');
  assert.equal(telemetryHtml.includes('Database Persistence & Query Plan'), false);

  const stripHtmlTags = (html: string) =>
    html
      .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();

  const telemetryPlainTextWithoutKnownLabels = stripHtmlTags(telemetryHtml)
    .replace(/\bp\(95\)/g, 'p-pct')
    .replace(/\b3-Point BVA\b/g, 'Three-Point BVA');
  const telemetryMetricDigits = telemetryPlainTextWithoutKnownLabels.match(/\d+/g) || [];
  assert.deepEqual(
    telemetryMetricDigits,
    [],
    `Empty RunnerTelemetryTab must display zero metric numbers outside label tokens, found: ${telemetryMetricDigits.join(', ')}`
  );

  // Quality Intelligence Tab empty render
  const qaHtml = renderToStaticMarkup(
    React.createElement(RunnerQualityIntelligenceTab, {
      totalCases: 0,
      posCount: 0,
      negCount: 0,
      bvaCount: 0,
      executedCount: 0,
      failedCount: 0,
      visualParityPercent: null,
      e3ShiftedPins: null,
      k6Metrics: k6Empty,
      selectedVus: 50,
      liveQaReport: null,
      pillarStatuses: DEFAULT_PILLAR_STATUSES,
      handleRunSinglePillar: () => {},
    })
  );

  assert.ok(qaHtml.includes('—'), 'Empty RunnerQualityIntelligenceTab must display —');
  assert.ok(
    qaHtml.includes('Not Run') || qaHtml.includes('Belum dijalankan'),
    'Empty RunnerQualityIntelligenceTab must display Not Run / Belum dijalankan chips'
  );
  const qaMetricDigits = stripHtmlTags(qaHtml).match(/\d+/g) || [];
  assert.deepEqual(
    qaMetricDigits,
    [],
    `Empty RunnerQualityIntelligenceTab must display zero numbers anywhere, found: ${qaMetricDigits.join(', ')}`
  );
  assert.equal(qaHtml.includes('100% Self-Healing'), false);
  assert.equal(qaHtml.includes('0.00 / KLOC'), false);
  assert.equal(qaHtml.includes('0 Flaky'), false);
  assert.equal(qaHtml.includes('4 Clusters'), false);
  assert.equal(qaHtml.includes('5/5 Passed'), false);
  assert.equal(qaHtml.includes('98.4%'), false);
  assert.equal(qaHtml.includes('Verified • 24ms'), false);
});

test('V3-04 Query Plan Gating & Suggestion-Only Inspector: DB Query Plan only shows with real explainPlan; no fake migration log', () => {
  const baseProps = {
    isId: true,
    functionalResults: [],
    passedCount: 0,
    warningCount: 0,
    failedCount: 0,
    totalCases: 0,
    isK6Probe: false,
    k6Metrics: null,
    selectedVus: 50,
    selectedDuration: 30,
    epCount: 1,
    visualParityPercent: null,
    e3ShiftedPins: null,
    pipelineViewMode: 'CARDS' as const,
    setPipelineViewMode: () => {},
    effectiveTargetUrl: 'https://example.internal',
    handleDownloadMigrationSql: () => {},
    isRunningAll: false,
    activeRunningStageIndex: -1,
    onSelectStage: () => {},
  };

  // Trace with DB stage WITHOUT real explainPlan -> must hide Database Persistence & Query Plan
  const htmlWithoutPlan = renderToStaticMarkup(
    React.createElement(RunnerTelemetryTab, {
      ...baseProps,
      activeTrace: {
        testId: 'TC-1',
        testTitle: 'Probe',
        scenarioType: 'POSITIVE',
        ruleRef: 'VR-01',
        totalDurationMs: 25,
        overallVerdict: 'PASSED',
        stages: [
          {
            id: 'STAGE-4-DB',
            label: '4. DB Query',
            stageNumber: 4,
            stageType: 'DATABASE_QUERY',
            componentSource: 'db.query',
            latencyMs: 25,
            status: 'NOMINAL',
          },
        ],
      },
    })
  );
  assert.equal(htmlWithoutPlan.includes('Database Persistence'), false);

  // Trace WITH real explainPlan -> Database Persistence & Query Plan appears with unapplied suggestion button
  const htmlWithRealPlan = renderToStaticMarkup(
    React.createElement(RunnerTelemetryTab, {
      ...baseProps,
      activeTrace: {
        testId: 'TC-2',
        testTitle: 'Slow Lookup',
        scenarioType: 'CONCURRENCY_RACE',
        ruleRef: 'VR-02',
        totalDurationMs: 650,
        overallVerdict: 'BOTTLENECK_DETECTED',
        stages: [
          {
            id: 'STAGE-4-DB',
            label: '4. DB Query',
            stageNumber: 4,
            stageType: 'DATABASE_QUERY',
            componentSource: 'orders.findMany()',
            latencyMs: 650,
            status: 'BOTTLENECK',
            outputPayload: 'Seq Scan observed',
            rootCause: {
              summary: 'Slow sequential scan on orders',
              sourceFile: 'src/orders.repo.ts',
              lineNumber: 33,
              functionSymbol: 'listOrders',
              explainPlan: 'Seq Scan on orders (cost=0.00..1250.00 rows=48000 width=64)',
              recommendedFix: 'Add index on tenant_id',
              sqlRemediationQuery: 'CREATE INDEX idx_orders_tenant ON orders(tenant_id);',
            },
          },
        ],
      },
    })
  );
  assert.ok(htmlWithRealPlan.includes('Database Persistence &amp; Query Plan') || htmlWithRealPlan.includes('Database Persistence & Query Plan'));
  assert.ok(htmlWithRealPlan.includes('Seq Scan on orders'));
  assert.ok(htmlWithRealPlan.includes('Saran (.md · belum diterapkan)'));
  assert.equal(htmlWithRealPlan.includes('Download Migration SQL'), false);

  // RunnerStageInspector must NOT render "Apply Index Migration to Database" or fake idx_records_lookup
  const inspectorHtml = renderToStaticMarkup(
    React.createElement(RunnerStageInspector, {
      selectedEntityId: 'STAGE-4-DB',
      onAppendLog: () => {},
      selectedRunnerStage: {
        id: 'STAGE-4-DB',
        label: '4. DB Query',
        stageNumber: 4,
        stageType: 'DATABASE_QUERY',
        componentSource: 'orders.findMany()',
        latencyMs: 650,
        status: 'BOTTLENECK',
        rootCause: {
          summary: 'Slow sequential scan',
          sourceFile: 'src/orders.repo.ts',
          lineNumber: 33,
          functionSymbol: 'listOrders',
          explainPlan: 'Seq Scan on orders',
          recommendedFix: 'Index tenant_id',
          sqlRemediationQuery: 'CREATE INDEX idx_orders_tenant ON orders(tenant_id);',
        },
      },
    })
  );

  assert.equal(inspectorHtml.includes('Apply Index Migration to Database'), false);
  assert.equal(inspectorHtml.includes('idx_records_lookup'), false);
  assert.match(inspectorHtml, /belum diterapkan|not applied/i);
});

import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { SynthesizedRtmRow } from '@/types/rtm';

export interface QaForceScenarioStep {
  action: string;
  expectedResult: string;
  testData?: string;
}

export interface QaForceScenario {
  id: string;
  title: string;
  module: string;
  suiteType: string;
  steps: QaForceScenarioStep[];
  assertion: string;
  apiEndpoint?: string;
  domSelector?: string;
}

export interface QaForceExportDocument {
  version: 1;
  metadata: {
    generator: 'OneSpec SDLC Studio';
    provenance: 'STATIC_SYNTHESIS_FROM_COMPILED_STATE';
    appName: string;
    exportedAt: string;
  };
  targetUrl: string;
  scenarios: QaForceScenario[];
}

export interface QaForceResultItem {
  testId: string;
  name?: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  durationMs: number | null;
  message: string | null;
}

export interface QaForceResultsReport {
  provenance: 'IMPORTED_EXTERNAL_RESULTS';
  sourceFormat: 'JSON' | 'JUNIT_XML';
  runId: string | null;
  results: QaForceResultItem[];
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

function toScenario(row: SynthesizedRtmRow, index: number): QaForceScenario {
  const steps: QaForceScenarioStep[] = (row.manualSteps || []).map((step) => ({
    action: step.action,
    expectedResult: step.expectedResult,
    ...(step.testData ? { testData: step.testData } : {}),
  }));
  if (steps.length === 0) {
    steps.push({
      action: `Execute scenario ${row.testTitle}`,
      expectedResult: row.expectedOutcome,
      ...(row.testDataInput ? { testData: row.testDataInput } : {}),
    });
  }
  return {
    id: row.testId || `TC-${String(index + 1).padStart(3, '0')}`,
    title: row.testTitle,
    module: row.moduleName || row.pagePath || 'unassigned',
    suiteType: row.suiteType || 'REGRESSION',
    steps,
    assertion: row.expectedOutcome,
    ...(row.apiEndpoint ? { apiEndpoint: row.apiEndpoint } : {}),
    ...(row.domSelector ? { domSelector: row.domSelector } : {}),
  };
}

export function buildQaForceScenarios(state: Pick<CompiledSdlcState, 'rtmRows'>): QaForceScenario[] {
  return (state.rtmRows || []).map((row, idx) => toScenario(row, idx));
}

export function exportQaForceYaml(state: Pick<CompiledSdlcState, 'appName' | 'targetUrl' | 'rtmRows'>): string {
  const scenarios = buildQaForceScenarios(state);
  const lines: string[] = [
    'version: 1',
    'metadata:',
    `  generator: ${yamlString('OneSpec SDLC Studio')}`,
    `  provenance: ${yamlString('STATIC_SYNTHESIS_FROM_COMPILED_STATE')}`,
    `  appName: ${yamlString(state.appName || 'Unnamed Project')}`,
    `  exportedAt: ${yamlString(new Date().toISOString())}`,
    `targetUrl: ${yamlString(state.targetUrl || '')}`,
    'scenarios:',
  ];
  if (scenarios.length === 0) {
    lines[lines.length - 1] = 'scenarios: []';
    return `${lines.join('\n')}\n`;
  }
  for (const scenario of scenarios) {
    lines.push(`  - id: ${yamlString(scenario.id)}`);
    lines.push(`    title: ${yamlString(scenario.title)}`);
    lines.push(`    module: ${yamlString(scenario.module)}`);
    lines.push(`    suiteType: ${yamlString(scenario.suiteType)}`);
    lines.push(`    assertion: ${yamlString(scenario.assertion)}`);
    if (scenario.apiEndpoint) lines.push(`    apiEndpoint: ${yamlString(scenario.apiEndpoint)}`);
    if (scenario.domSelector) lines.push(`    domSelector: ${yamlString(scenario.domSelector)}`);
    lines.push('    steps:');
    for (const step of scenario.steps) {
      lines.push(`      - action: ${yamlString(step.action)}`);
      lines.push(`        expectedResult: ${yamlString(step.expectedResult)}`);
      if (step.testData) lines.push(`        testData: ${yamlString(step.testData)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

function normalizeStatus(raw: unknown): 'PASSED' | 'FAILED' | 'SKIPPED' {
  const value = String(raw || '').trim().toLowerCase();
  if (['passed', 'pass', 'success', 'ok'].includes(value)) return 'PASSED';
  if (['failed', 'fail', 'failure', 'error', 'errored'].includes(value)) return 'FAILED';
  if (['skipped', 'skip', 'pending', 'disabled'].includes(value)) return 'SKIPPED';
  throw new Error(`Unsupported QA Force result status: ${String(raw)}`);
}

function parseXmlAttributes(attrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of attrs.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) {
    out[match[1]] = match[2]
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }
  return out;
}

function parseJunit(xml: string): QaForceResultsReport {
  const results: QaForceResultItem[] = [];
  const testCaseRe = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  let match: RegExpExecArray | null;
  while ((match = testCaseRe.exec(xml)) !== null) {
    const attrs = parseXmlAttributes(match[1]);
    const body = match[2] || '';
    const name = attrs.name || attrs.id || '';
    if (!name) throw new Error('JUnit testcase is missing a name/id attribute.');
    const testIdMatch = name.match(/\b(TC-[A-Za-z0-9-]+)\b/);
    const testId = attrs.id || (testIdMatch ? testIdMatch[1] : name);
    const status = /<failure\b|<error\b/i.test(body) ? 'FAILED' : /<skipped\b/i.test(body) ? 'SKIPPED' : 'PASSED';
    const failureMessage = body.match(/<failure\b[^>]*message="([^"]*)"/i) || body.match(/<error\b[^>]*message="([^"]*)"/i);
    const timeSeconds = attrs.time ? Number(attrs.time) : NaN;
    results.push({
      testId,
      name,
      status,
      durationMs: Number.isFinite(timeSeconds) ? Math.round(timeSeconds * 1000) : null,
      message: failureMessage ? failureMessage[1].slice(0, 500) : null,
    });
  }
  const suiteRun = xml.match(/<testsuite\b[^>]*\bname="([^"]+)"/i);
  if (results.length === 0) throw new Error('JUnit XML did not contain any testcase elements.');
  return { provenance: 'IMPORTED_EXTERNAL_RESULTS', sourceFormat: 'JUNIT_XML', runId: suiteRun ? suiteRun[1] : null, results };
}

export function parseQaForceResults(input: string | Record<string, unknown>): QaForceResultsReport {
  let raw: Record<string, unknown>;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('<')) return parseJunit(trimmed);
    try {
      raw = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      throw new Error('QA Force results must be valid JSON or JUnit XML.');
    }
  } else {
    raw = input;
  }
  const items = Array.isArray(raw.results) ? raw.results : Array.isArray(raw.tests) ? raw.tests : null;
  if (!items || items.length === 0) throw new Error('QA Force JSON results must contain a non-empty "results" array.');
  const results = items.map((item, idx) => {
    if (!item || typeof item !== 'object') throw new Error(`Invalid QA Force result at index ${idx}.`);
    const record = item as Record<string, unknown>;
    const testId = String(record.testId ?? record.id ?? record.name ?? '').trim();
    if (!testId) throw new Error(`QA Force result at index ${idx} is missing testId/id/name.`);
    const durationValue = record.durationMs ?? (typeof record.duration === 'number' ? record.duration * 1000 : null);
    return {
      testId,
      ...(record.name ? { name: String(record.name) } : {}),
      status: normalizeStatus(record.status ?? record.result ?? record.outcome),
      durationMs: typeof durationValue === 'number' && Number.isFinite(durationValue) ? Math.round(durationValue) : null,
      message: record.error || record.message ? String(record.error ?? record.message).slice(0, 500) : null,
    };
  });
  return {
    provenance: 'IMPORTED_EXTERNAL_RESULTS',
    sourceFormat: 'JSON',
    runId: typeof raw.runId === 'string' ? raw.runId : null,
    results,
  };
}

export function applyQaForceResultsToRtm(
  state: Pick<CompiledSdlcState, 'rtmRows'>,
  report: QaForceResultsReport
): { rtmRows: SynthesizedRtmRow[]; matched: number; unmatched: string[]; provenance: 'IMPORTED_EXTERNAL_RESULTS' } {
  const byId = new Map(report.results.map((r) => [r.testId, r]));
  const unmatched: string[] = [];
  let matched = 0;
  const rtmRows = (state.rtmRows || []).map((row) => {
    const result = byId.get(row.testId);
    if (!result) return row;
    matched += 1;
    const observed = result.message || `Imported ${result.status} from QA Force (${report.runId || 'run-id-missing'})`;
    const executionVerdict: SynthesizedRtmRow['executionVerdict'] = result.status === 'SKIPPED' ? 'NOT_RUN' : result.status;
    return {
      ...row,
      executionVerdict,
      actualObservedResult: observed,
      ...(result.durationMs !== null ? { durationMs: result.durationMs } : {}),
    };
  });
  const known = new Set((state.rtmRows || []).map((r) => r.testId));
  for (const result of report.results) {
    if (!known.has(result.testId)) unmatched.push(result.testId);
  }
  return { rtmRows, matched, unmatched, provenance: 'IMPORTED_EXTERNAL_RESULTS' };
}

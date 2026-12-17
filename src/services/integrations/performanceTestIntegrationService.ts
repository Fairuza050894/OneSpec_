export type PerformanceScenarioName = 'smoke' | 'baseline' | 'spike' | 'soak' | 'stress';

export interface K6Stage {
  duration: string;
  target: number;
}

export interface PerformanceScenarioPreset {
  name: PerformanceScenarioName;
  displayName: string;
  description: string;
  targetUrl: string;
  executor: 'constant-vus' | 'ramping-vus';
  vus: number;
  stages: K6Stage[];
  thresholds: { p95Ms: number; errorRatePercent: number };
  provenance: 'STATIC_SCENARIO_PRESET';
}

export const PERFORMANCE_SCENARIO_PRESETS: Record<PerformanceScenarioName, {
  displayName: string;
  description: string;
  executor: 'constant-vus' | 'ramping-vus';
  vus: number;
  stages: K6Stage[];
  thresholds: { p95Ms: number; errorRatePercent: number };
}> = {
  smoke: { displayName: 'Smoke', description: 'Minimal liveness load for staging readiness.', executor: 'constant-vus', vus: 1, stages: [{ duration: '30s', target: 1 }], thresholds: { p95Ms: 500, errorRatePercent: 1 } },
  baseline: { displayName: 'Baseline', description: 'Low gradual load to establish a reference latency curve.', executor: 'ramping-vus', vus: 10, stages: [{ duration: '1m', target: 10 }, { duration: '5m', target: 10 }, { duration: '30s', target: 0 }], thresholds: { p95Ms: 800, errorRatePercent: 1 } },
  spike: { displayName: 'Spike', description: 'Sudden short burst to observe recovery and throttling.', executor: 'ramping-vus', vus: 50, stages: [{ duration: '30s', target: 50 }, { duration: '1m', target: 50 }, { duration: '30s', target: 0 }], thresholds: { p95Ms: 1500, errorRatePercent: 2 } },
  soak: { displayName: 'Soak', description: 'Sustained load for memory/connection leak detection.', executor: 'constant-vus', vus: 10, stages: [{ duration: '30m', target: 10 }], thresholds: { p95Ms: 1000, errorRatePercent: 1 } },
  stress: { displayName: 'Stress', description: 'Progressive ramp beyond expected capacity.', executor: 'ramping-vus', vus: 100, stages: [{ duration: '5m', target: 50 }, { duration: '5m', target: 100 }, { duration: '5m', target: 100 }, { duration: '1m', target: 0 }], thresholds: { p95Ms: 2500, errorRatePercent: 5 } },
};

export function buildPerformanceTestPresets(input: { targetUrl: string; scenarios?: PerformanceScenarioName[]; vus?: number }): PerformanceScenarioPreset[] {
  let parsed: URL;
  try { parsed = new URL(input.targetUrl); } catch { throw new Error('A valid targetUrl is required.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('targetUrl must use http or https.');
  const names = input.scenarios && input.scenarios.length > 0 ? input.scenarios : (Object.keys(PERFORMANCE_SCENARIO_PRESETS) as PerformanceScenarioName[]);
  return names.map((name) => {
    const preset = PERFORMANCE_SCENARIO_PRESETS[name];
    if (!preset) throw new Error(`Unsupported performance scenario: ${String(name)}`);
    const vus = typeof input.vus === 'number' && input.vus > 0 ? Math.floor(input.vus) : preset.vus;
    return {
      name,
      displayName: preset.displayName,
      description: preset.description,
      targetUrl: parsed.toString(),
      executor: preset.executor,
      vus,
      stages: preset.stages,
      thresholds: preset.thresholds,
      provenance: 'STATIC_SCENARIO_PRESET',
    };
  });
}

export interface PerformanceSummary {
  provenance: 'IMPORTED_EXTERNAL_RESULTS';
  scenario: string | null;
  p95Ms: number;
  avgMs: number | null;
  throughputRps: number;
  errorRatePercent: number;
  totalRequests: number | null;
  durationSeconds: number | null;
  thresholdStatus: 'PASSED' | 'FAILED' | 'NOT_EVALUATED';
}

function finiteNonNegative(value: unknown, field: string): number {
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || num < 0) throw new Error(`Performance summary field "${field}" must be a finite number >= 0.`);
  return num;
}

export function parsePerformanceTestSummary(
  rawInput: string | Record<string, unknown>,
  thresholds?: { maxP95Ms?: number; maxErrorRatePercent?: number }
): PerformanceSummary {
  let raw: Record<string, unknown>;
  if (typeof rawInput === 'string') {
    try { raw = JSON.parse(rawInput) as Record<string, unknown>; } catch { throw new Error('PerformanceTest/k6 summary must be valid JSON.'); }
  } else {
    raw = rawInput;
  }
  const metrics = raw.metrics && typeof raw.metrics === 'object' ? (raw.metrics as Record<string, unknown>) : null;
  const durationMetric = metrics?.http_req_duration && typeof metrics.http_req_duration === 'object' ? (metrics.http_req_duration as Record<string, unknown>) : null;
  const reqsMetric = metrics?.http_reqs && typeof metrics.http_reqs === 'object' ? (metrics.http_reqs as Record<string, unknown>) : null;
  const failedMetric = metrics?.http_req_failed && typeof metrics.http_req_failed === 'object' ? (metrics.http_req_failed as Record<string, unknown>) : null;
  const p95Raw = Array.isArray(raw.steps) && raw.steps[0] && typeof raw.steps[0] === 'object'
    ? (raw.steps[0] as Record<string, unknown>).p95Ms
    : raw.p95Ms ?? raw.p95_ms ?? durationMetric?.['p(95)'] ?? durationMetric?.p95;
  const p95Ms = finiteNonNegative(p95Raw, 'p95Ms');
  const throughputRps = finiteNonNegative(raw.throughputRps ?? raw.rps ?? reqsMetric?.rate, 'throughputRps');
  const errorRateRaw = raw.errorRatePercent ?? raw.errorRate ?? failedMetric?.rate;
  const errorRateValue = finiteNonNegative(errorRateRaw, 'errorRatePercent');
  const errorRatePercent = errorRateValue <= 1 && failedMetric?.rate !== undefined ? errorRateValue * 100 : errorRateValue;
  let thresholdStatus: PerformanceSummary['thresholdStatus'] = 'NOT_EVALUATED';
  if (thresholds?.maxP95Ms !== undefined || thresholds?.maxErrorRatePercent !== undefined) {
    const p95Ok = thresholds.maxP95Ms === undefined || p95Ms <= thresholds.maxP95Ms;
    const errorOk = thresholds.maxErrorRatePercent === undefined || errorRatePercent <= thresholds.maxErrorRatePercent;
    thresholdStatus = p95Ok && errorOk ? 'PASSED' : 'FAILED';
  }
  return {
    provenance: 'IMPORTED_EXTERNAL_RESULTS',
    scenario: typeof raw.scenario === 'string' ? raw.scenario : typeof raw.name === 'string' ? raw.name : null,
    p95Ms,
    avgMs: raw.avgMs !== undefined ? finiteNonNegative(raw.avgMs, 'avgMs') : durationMetric?.avg !== undefined ? finiteNonNegative(durationMetric.avg, 'avgMs') : null,
    throughputRps,
    errorRatePercent,
    totalRequests: raw.totalRequests !== undefined ? finiteNonNegative(raw.totalRequests, 'totalRequests') : reqsMetric?.count !== undefined ? finiteNonNegative(reqsMetric.count, 'totalRequests') : null,
    durationSeconds: raw.durationSeconds !== undefined ? finiteNonNegative(raw.durationSeconds, 'durationSeconds') : null,
    thresholdStatus,
  };
}

import crypto from 'node:crypto';

type Labels = Record<string, string>;

export interface HistogramSnapshot {
  count: number;
  sum: number;
  buckets: Array<{ le: number; count: number }>;
}

export interface ObservabilitySnapshot {
  generatedAt: string;
  counters: Array<{ name: string; labels: string; value: number }>;
  gauges: Array<{ name: string; labels: string; value: number }>;
  histograms: Array<{ name: string; labels: string; count: number; sum: number; p50Ms?: number; p95Ms?: number }>;
}

const DEFAULT_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
const SENSITIVE_KEY = /password|passwd|secret|token|authorization|cookie|api[_-]?key|credential/i;

function labelKey(labels: Labels = {}): string {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}="${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`)
    .join(',');
}

function metricKey(name: string, labels?: Labels): string {
  return `${name}|${labelKey(labels)}`;
}

function sanitizeMetricName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_:]/g, '_');
}

export class ObservabilityRegistry {
  private counters = new Map<string, number>();
  private gauges = new Map<string, { value: number; labels: Labels }>();
  private histograms = new Map<string, { labels: Labels; buckets: number[]; bucketCounts: number[]; sum: number; count: number }>();

  public increment(name: string, labels?: Labels, delta = 1): void {
    const key = metricKey(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + delta);
  }

  public setGauge(name: string, value: number, labels?: Labels): void {
    const key = metricKey(name, labels);
    this.gauges.set(key, { value, labels: labels || {} });
  }

  public observeHistogram(name: string, value: number, labels?: Labels, buckets: number[] = DEFAULT_BUCKETS_MS): void {
    const key = metricKey(name, labels);
    let histogram = this.histograms.get(key);
    if (!histogram) {
      histogram = { labels: labels || {}, buckets, bucketCounts: buckets.map(() => 0), sum: 0, count: 0 };
      this.histograms.set(key, histogram);
    }
    histogram.count += 1;
    histogram.sum += value;
    histogram.buckets.forEach((bucket, idx) => {
      if (value <= bucket) histogram!.bucketCounts[idx] += 1;
    });
  }

  public recordHttpRequest(method: string, route: string, status: number, durationMs: number): void {
    const labels = { method: method.toUpperCase(), route, status: String(status) };
    this.increment('onespec_http_requests_total', labels);
    this.observeHistogram('onespec_http_request_duration_ms', durationMs, { method: labels.method, route });
  }

  public snapshot(): ObservabilitySnapshot {
    const counters = [...this.counters.entries()].map(([key, value]) => {
      const [name, labels] = key.split('|');
      return { name, labels: labels || '', value };
    });
    const gauges = [...this.gauges.entries()].map(([key, entry]) => {
      const [name, labels] = key.split('|');
      return { name, labels: labels || '', value: entry.value };
    });
    const histograms = [...this.histograms.entries()].map(([key, h]) => {
      const [name, labels] = key.split('|');
      const p50Index = Math.ceil(h.count * 0.5) - 1;
      const p95Index = Math.ceil(h.count * 0.95) - 1;
      const bucketValue = (idx: number): number | undefined => {
        if (idx < 0 || h.count === 0) return undefined;
        return h.buckets.find((b, i) => h.bucketCounts[i] > idx);
      };
      return {
        name,
        labels: labels || '',
        count: h.count,
        sum: h.sum,
        p50Ms: bucketValue(p50Index),
        p95Ms: bucketValue(p95Index),
      };
    });
    return { generatedAt: new Date().toISOString(), counters, gauges, histograms };
  }

  public renderPrometheus(): string {
    const lines: string[] = [];
    for (const [key, value] of this.counters.entries()) {
      const [name, labels] = key.split('|');
      lines.push(`${sanitizeMetricName(name)}${labels ? `{${labels}}` : ''} ${value}`);
    }
    for (const [key, entry] of this.gauges.entries()) {
      const [name] = key.split('|');
      const labels = labelKey(entry.labels);
      lines.push(`${sanitizeMetricName(name)}${labels ? `{${labels}}` : ''} ${entry.value}`);
    }
    for (const [key, h] of this.histograms.entries()) {
      const [name] = key.split('|');
      const baseLabels = h.labels;
      const metricName = sanitizeMetricName(name);
      h.buckets.forEach((bucket, idx) => {
        lines.push(`${metricName}_bucket{${labelKey({ ...baseLabels, le: String(bucket) })}} ${h.bucketCounts[idx]}`);
      });
      lines.push(`${metricName}_bucket{${labelKey({ ...baseLabels, le: '+Inf' })}} ${h.count}`);
      lines.push(`${metricName}_sum${labelKey(baseLabels) ? `{${labelKey(baseLabels)}}` : ''} ${h.sum}`);
      lines.push(`${metricName}_count${labelKey(baseLabels) ? `{${labelKey(baseLabels)}}` : ''} ${h.count}`);
    }
    return `${lines.join('\n')}\n`;
  }

  public reset(): void {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
  }
}

export const observability = new ObservabilityRegistry();

export interface TraceContext {
  requestId: string;
  traceId: string;
  spanId: string;
  traceparent: string;
  parentSpanId: string;
}

export function createTraceContext(headers: Headers, nowMs: number = Date.now()): TraceContext {
  const incomingRequestId = headers.get('x-request-id')?.trim();
  const requestId = incomingRequestId && incomingRequestId.length <= 128 ? incomingRequestId : crypto.randomUUID();
  const incomingTraceparent = headers.get('traceparent')?.trim() || '';
  const traceparentMatch = incomingTraceparent.match(/^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i);
  const traceId = traceparentMatch ? traceparentMatch[1].toLowerCase() : crypto.createHash('sha256').update(`${requestId}:${nowMs}`).digest('hex').slice(0, 32);
  const parentSpanId = traceparentMatch ? traceparentMatch[2].toLowerCase() : crypto.randomBytes(8).toString('hex');
  const spanId = crypto.randomBytes(8).toString('hex');
  return { requestId, traceId, spanId, traceparent: `00-${traceId}-${spanId}-01`, parentSpanId };
}

export function redactForLog(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}...[TRUNCATED]` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactForLog(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactForLog(item, depth + 1);
  }
  return out;
}

export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown> = {}
): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(redactForLog(fields) as Record<string, unknown>),
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export function applyTraceHeaders(headers: Headers, trace: TraceContext): void {
  headers.set('x-request-id', trace.requestId);
  headers.set('traceparent', trace.traceparent);
}

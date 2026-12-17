# OneSpec SDLC Studio — SLO & Observability Baseline

> Status: baseline engineering definitions. These are **not** measured production SLOs until deployed telemetry is collected.

## 1. Telemetry Surface

- Fastify backend exposes Prometheus text metrics at `GET /metrics` and readiness at `GET /health/ready`.
- Next.js API observability endpoint: `GET /api/platform/observability` (JSON) and `?format=prometheus`.
- Structured JSON logs include `requestId`, `traceId`, `spanId`, sanitized `traceparent`; sensitive keys are redacted.
- Fastify injects `x-request-id` and `traceparent` response headers; incoming trace context is respected when valid W3C format.
- Optional OTLP export: set `OTEL_EXPORTER_OTLP_ENDPOINT` with an OpenTelemetry collector sidecar; without it, local Prometheus/logs remain the source.

## 2. Proposed SLIs and Initial Targets

| SLI | Definition | Initial internal target | Evidence source |
|---|---|---|---|
| API availability | Non-5xx responses / total responses on core API routes | 99.5% monthly (internal pilot) | `onespec_http_requests_total` |
| API latency | p95 of `onespec_http_request_duration_ms` for interactive API routes | <= 500 ms excluding external scans/exports | histogram |
| Readiness accuracy | `/health/ready` returns 200 only when DB/filesystem writable | 100% checked by probes | probe + logs |
| Queue health | Queued/running/failed job gauges | Alert on failed jobs > 0 or queue age > threshold | platform summary gauges |
| External validation freshness | UAT/pentest/real-target evidence age | Review at each release | validation evidence register |

## 3. Alerting Hooks (to configure in deployment)

- Burn-rate alerts on 5xx ratio and p95 latency.
- Readiness probe failure for 2 consecutive intervals -> page on-call.
- Backup manifest missing or older than retention window -> open operations ticket.
- `ONESPEC_REQUIRE_PLATFORM_AUTH=true` without `ONESPEC_MASTER_KEY` configured -> startup review required (documented deployment gate).

## 4. Honest Boundaries

- Metrics are in-process counters/histograms; multi-replica aggregation requires an external Prometheus/OTel collector.
- No synthetic probes or load tests are reported as production SLO measurements; local smoke benchmark is stored separately in `benchmarks/results/perf-smoke.json`.

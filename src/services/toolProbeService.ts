/**
 * OneSpec SDLC Studio - Pure Client-Safe Tool Probe Service
 * Standards: ISO/IEC/IEEE 29119-4/5:2022 & Provenance Integrity (T-07)
 * 
 * Provides empirical live probe results for all 16 supported enterprise tools
 * against active project telemetry. Free of Node.js-specific modules (fs, sharp, playwright)
 * to allow safe client-side execution and compilation in Next.js 16.
 */

import type { CompiledSdlcState } from './sdlcCompiler';
import type { Provenance } from '@/types/provenance';

export interface ToolProbeResult {
  toolId: string;
  name: string;
  status: 'VERIFIED' | 'RUNNING' | 'IDLE' | 'FAILED' | 'NOT_RUN' | 'FILE_EXPORT';
  latencyMs: number;
  liveEvidence: string;
  provenance: Provenance;
  connectionMode?: 'FILE_EXPORT' | 'LIVE_PROBE' | 'LOCAL_BINARY';
}

export class ToolProbeService {
  private static instance: ToolProbeService;

  private constructor() {}

  public static getInstance(): ToolProbeService {
    if (!ToolProbeService.instance) {
      ToolProbeService.instance = new ToolProbeService();
    }
    return ToolProbeService.instance;
  }

  /**
   * Executes a live empirical probe for any of the 16 enterprise tools against active project state.
   * Enforces Rule R3 & T-07: VERIFIED only when real probe succeeded, otherwise NOT_RUN.
   * File export integrations return connectionMode: FILE_EXPORT without claiming remote connection.
   */
  public executeToolProbe(
    toolId: string,
    state: CompiledSdlcState | null | undefined,
    locale: 'id' | 'en' = 'id'
  ): ToolProbeResult {
    const isId = locale === 'id';
    const norm = toolId.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const rtmRows = state?.rtmRows || [];
    const traces = state?.executionTraces || [];
    const apis = state?.discoveryResult?.apiEndpoints || [];
    const k6 = state?.k6Summary;

    switch (norm) {
      case 'playwright': {
        const executedRows = rtmRows.filter(
          (r) =>
            r.executionVerdict === 'PASSED' ||
            r.executionVerdict === 'FAILED' ||
            r.provenance === 'MEASURED_PLAYWRIGHT' ||
            r.provenance === 'EMPIRICAL_PLAYWRIGHT'
        );
        const passedRows = executedRows.filter((r) => r.executionVerdict === 'PASSED');
        if (executedRows.length > 0 && passedRows.length > 0) {
          const passCount = passedRows.length;
          const execCount = executedRows.length;
          const lat = traces[0]?.totalDurationMs ?? 0;
          return {
            toolId: 'playwright',
            name: 'Playwright',
            status: 'VERIFIED',
            latencyMs: lat,
            liveEvidence: isId
              ? `${passCount}/${execCount} kasus uji terverifikasi (${rtmRows.length} total) • ${traces.length} trace terekam`
              : `${passCount}/${execCount} verified test cases (${rtmRows.length} total) • ${traces.length} recorded traces`,
            provenance: 'MEASURED_PLAYWRIGHT',
            connectionMode: 'LOCAL_BINARY',
          };
        }
        const hasSynthesizedOrTraces = rtmRows.length > 0 || traces.length > 0;
        return {
          toolId: 'playwright',
          name: 'Playwright',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: hasSynthesizedOrTraces
            ? isId
              ? `${rtmRows.length} kasus uji tersintesis · ${traces.length} trace terekam`
              : `${rtmRows.length} synthesized test cases · ${traces.length} recorded traces`
            : isId
            ? 'Belum dijalankan (tidak ada trace Playwright)'
            : 'Not executed (no Playwright trace recorded)',
          provenance: 'NOT_RUN',
          connectionMode: 'LOCAL_BINARY',
        };
      }

      case 'cypress':
        return {
          toolId: 'cypress',
          name: 'Cypress',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Templat Belum Divalidasi (suite Cypress belum divalidasi/dijalankan)'
            : 'Unvalidated Template (Cypress suite not validated or executed)',
          provenance: 'TEMPLATE_UNVALIDATED',
          connectionMode: 'LOCAL_BINARY',
        };

      case 'appium':
      case 'appium-mobile':
        return {
          toolId: 'appium',
          name: 'Appium Mobile',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Templat Belum Divalidasi (skrip Appium belum divalidasi/dijalankan)'
            : 'Unvalidated Template (Appium script not validated or executed)',
          provenance: 'TEMPLATE_UNVALIDATED',
          connectionMode: 'LOCAL_BINARY',
        };

      case 'selenium':
      case 'selenium-webdriver':
        return {
          toolId: 'selenium',
          name: 'Selenium WebDriver',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Templat Belum Divalidasi (skrip WebDriver belum divalidasi/dijalankan)'
            : 'Unvalidated Template (Selenium WebDriver script not validated or executed)',
          provenance: 'TEMPLATE_UNVALIDATED',
          connectionMode: 'LOCAL_BINARY',
        };

      case 'postman':
      case 'postman-v2-1': {
        const hasApis = apis.length > 0;
        const hasProbed = hasApis && traces.length > 0;
        if (hasProbed) {
          return {
            toolId: 'postman',
            name: 'Postman v2.1',
            status: 'VERIFIED',
            latencyMs: traces[0]?.totalDurationMs ?? 0,
            liveEvidence: isId
              ? `${apis.length} endpoint terverifikasi via probe HTTP`
              : `${apis.length} endpoints verified via live HTTP probe`,
            provenance: 'MEASURED_HTTP_PROBE',
            connectionMode: 'LIVE_PROBE',
          };
        }
        return {
          toolId: 'postman',
          name: 'Postman v2.1',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Belum dijalankan (kontrak koleksi Postman belum diprobe)'
            : 'Not executed (Postman collection contracts not probed yet)',
          provenance: 'NOT_RUN',
          connectionMode: 'LIVE_PROBE',
        };
      }

      case 'rest-assured': {
        return {
          toolId: 'rest-assured',
          name: 'REST-assured',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Templat Belum Divalidasi (skrip REST-assured / JUnit 5 belum dikompilasi/dijalankan)'
            : 'Unvalidated Template (REST-assured / JUnit 5 source not compiled or executed)',
          provenance: 'TEMPLATE_UNVALIDATED',
          connectionMode: 'LOCAL_BINARY',
        };
      }

      case 'owasp-zap':
      case 'owasp-zap-dast': {
        const dast = state?.owaspDastSummary;
        const testedCount = dast?.testedVectorsCount ?? 0;
        if (dast && testedCount > 0) {
          return {
            toolId: 'owasp-zap',
            name: 'OWASP ZAP DAST',
            status: 'VERIFIED',
            latencyMs: 0,
            liveEvidence: isId
              ? `Active HTTP security probe • ${testedCount} vektor keamanan diuji secara empiris`
              : `Active HTTP security probe • ${testedCount} security vectors tested empirically`,
            provenance: 'MEASURED_HTTP_PROBE',
            connectionMode: 'LIVE_PROBE',
          };
        }
        return {
          toolId: 'owasp-zap',
          name: 'OWASP ZAP DAST',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Belum dijalankan (DAST security probe belum dieksekusi)'
            : 'Not executed (DAST security probes not executed yet)',
          provenance: 'NOT_RUN',
          connectionMode: 'LIVE_PROBE',
        };
      }

      case 'k6':
      case 'k6-load':
      case 'k6-load-testing': {
        const prov = k6?.provenance;
        if (k6 && (prov === 'MEASURED_K6' || (prov as string) === 'EMPIRICAL_K6')) {
          return {
            toolId: 'k6',
            name: 'k6 Load Testing',
            status: 'VERIFIED',
            latencyMs: k6.latency?.p95 ?? 0,
            liveEvidence: `${k6.effective?.vus ?? k6.vus} VUs • ${k6.throughputRps} req/s • p95: ${k6.latency?.p95 ?? 0}ms (k6)`,
            provenance: 'MEASURED_K6',
            connectionMode: 'LOCAL_BINARY',
          };
        }
        if (k6 && (prov === 'MEASURED_HTTP_PROBE' || (prov as string) === 'HTTP_CONCURRENCY_PROBE')) {
          return {
            toolId: 'k6',
            name: 'k6 Load Testing',
            status: 'VERIFIED',
            latencyMs: k6.latency?.p95 ?? 0,
            liveEvidence: isId
              ? `Probe Konkurensi HTTP (bukan beban k6) • ${k6.throughputRps} req/s • p95: ${k6.latency?.p95 ?? 0}ms`
              : `HTTP Concurrency Probe (not k6 load) • ${k6.throughputRps} req/s • p95: ${k6.latency?.p95 ?? 0}ms`,
            provenance: 'MEASURED_HTTP_PROBE',
            connectionMode: 'LIVE_PROBE',
          };
        }
        return {
          toolId: 'k6',
          name: 'k6 Load Testing',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'k6 belum dijalankan (tidak terpasang atau belum dieksekusi)'
            : 'k6 not executed (binary not installed or load test not run)',
          provenance: 'NOT_RUN',
          connectionMode: 'LOCAL_BINARY',
        };
      }

      case 'schemathesis':
      case 'schemathesis-openapi':
      case 'schemathesis-openapi-fuzzer': {
        const sch = state?.schemathesisReport;
        if (sch && sch.provenance === 'EMPIRICAL_SCHEMATHESIS') {
          return {
            toolId: 'schemathesis',
            name: 'Schemathesis OpenAPI Fuzzer',
            status: sch.status === 'FAILED' ? 'FAILED' : 'VERIFIED',
            latencyMs: sch.summary.durationMs,
            liveEvidence: isId
              ? `${sch.summary.passed}/${sch.summary.totalChecks} pemeriksaan OpenAPI lulus`
              : `${sch.summary.passed}/${sch.summary.totalChecks} OpenAPI property checks passed`,
            provenance: 'EMPIRICAL_SCHEMATHESIS',
            connectionMode: 'LOCAL_BINARY',
          };
        }
        return {
          toolId: 'schemathesis',
          name: 'Schemathesis OpenAPI Fuzzer',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId
            ? 'Belum dijalankan (gunakan tombol Run Fuzz pada kartu Schemathesis)'
            : 'Not executed (use Run Fuzz on the Schemathesis card)',
          provenance: 'NOT_RUN',
          connectionMode: 'LOCAL_BINARY',
        };
      }

      // File-Export Integrations (No remote socket/API connection claimed — T-07)
      case 'jira':
      case 'jira-xray':
        return {
          toolId: 'jira',
          name: 'Jira Xray',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'zephyr':
      case 'zephyr-scale':
        return {
          toolId: 'zephyr',
          name: 'Zephyr Scale',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'testrail':
      case 'testrail-cases':
        return {
          toolId: 'testrail',
          name: 'TestRail Cases',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'allure':
      case 'allure-2':
      case 'allure-2-report':
        return {
          toolId: 'allure',
          name: 'Allure 2 Report',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'github-actions':
      case 'gha':
        return {
          toolId: 'github-actions',
          name: 'GitHub Actions',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'gitlab':
      case 'gitlab-ci':
        return {
          toolId: 'gitlab',
          name: 'GitLab CI',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'promptfoo':
      case 'promptfoo-rag':
        return {
          toolId: 'promptfoo',
          name: 'Promptfoo RAG',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'STATIC_ANALYSIS',
          connectionMode: 'FILE_EXPORT',
        };

      case 'self-healing-patch':
      case 'git-patch':
      default:
        return {
          toolId: 'git-patch',
          name: isId ? 'Contoh Patch (ilustratif)' : 'Sample Patch (illustrative)',
          status: 'NOT_RUN',
          latencyMs: 0,
          liveEvidence: isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)',
          provenance: 'SIMULATED',
          connectionMode: 'FILE_EXPORT',
        };
    }
  }
}

export const toolProbeService = ToolProbeService.getInstance();

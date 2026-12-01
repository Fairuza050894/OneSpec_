import type { LiveStreamLogEntry } from './LiveRunnerWorkbench';

export const DEFAULT_STREAM_LOGS: LiveStreamLogEntry[] = [];

export function getDefaultToolStatuses(
  functionalResultsCount: number,
  passedCount: number,
  totalCases: number,
  epCount: number,
  k6Metrics: { provenance?: string; latency?: { p95: number }; effective?: { vus?: number }; throughputRps?: number },
  isK6Probe: boolean,
  selectedVus: number,
  executedCount: number = 0
): Record<string, { status: 'IDLE' | 'RUNNING' | 'VERIFIED' | 'NOT_RUN' | 'FILE_EXPORT'; latencyMs: number; liveEvidence: string }> {
  const hasExecutedPlaywright = executedCount > 0 && functionalResultsCount > 0;
  return {
    playwright: {
      status: hasExecutedPlaywright ? 'VERIFIED' : 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: hasExecutedPlaywright
        ? `${passedCount}/${executedCount} asersi tereksekusi lulus (total ${totalCases})`
        : 'Belum dijalankan (tidak ada trace Playwright)',
    },
    cypress: { status: 'NOT_RUN', latencyMs: 0, liveEvidence: 'Templat Belum Divalidasi (suite Cypress belum divalidasi/dijalankan)' },
    appium: { status: 'NOT_RUN', latencyMs: 0, liveEvidence: 'Templat Belum Divalidasi (skrip Appium belum divalidasi/dijalankan)' },
    selenium: { status: 'NOT_RUN', latencyMs: 0, liveEvidence: 'Templat Belum Divalidasi (skrip WebDriver belum divalidasi/dijalankan)' },
    postman: {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: epCount > 0
        ? `Belum dijalankan (${epCount} endpoint terdaftar di OpenAPI)`
        : 'Belum dijalankan (tidak ada endpoint terdaftar)',
    },
    'rest-assured': {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: epCount > 0
        ? `Templat Belum Divalidasi (${epCount} endpoint di skrip JUnit 5, belum dikompilasi/dijalankan)`
        : 'Templat Belum Divalidasi',
    },
    'owasp-zap': { status: 'NOT_RUN', latencyMs: 0, liveEvidence: 'Belum dijalankan (DAST security probe belum dieksekusi)' },
    k6: {
      status: k6Metrics.provenance === 'MEASURED_K6' ? 'VERIFIED' : 'NOT_RUN',
      latencyMs: k6Metrics.provenance === 'MEASURED_K6' || isK6Probe ? (k6Metrics.latency?.p95 ?? 0) : 0,
      liveEvidence: k6Metrics.provenance === 'MEASURED_K6'
        ? `${k6Metrics.effective?.vus ?? selectedVus} VUs • ${k6Metrics.throughputRps} req/s • p95: ${k6Metrics.latency?.p95}ms (k6)`
        : isK6Probe
        ? `Probe Konkurensi HTTP (skrip .k6.js Templat Belum Divalidasi) • ${k6Metrics.throughputRps} req/s • p95: ${k6Metrics.latency?.p95}ms`
        : 'Templat Belum Divalidasi (binary k6 belum dieksekusi)',
    },
    jira: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    zephyr: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    testrail: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    allure: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    'github-actions': { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    gitlab: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    promptfoo: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
    'git-patch': { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: 'Ekspor berkas (tidak terhubung)' },
  };
}

export const DEFAULT_PILLAR_STATUSES: Record<
  string,
  { status: 'IDLE' | 'RUNNING' | 'VERIFIED' | 'NOT_RUN'; latencyMs: number; liveTrace: string }
> = {
  '01-test-gen': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '02-self-heal': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '03-risk-predict': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '04-flaky-detect': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '05-root-cause': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '06-cv-visual-gap': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '07-perf-anomaly': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
  '08-guardrails': {
    status: 'NOT_RUN',
    latencyMs: 0,
    liveTrace: 'Belum dijalankan',
  },
};

export const RUNNER_16_TOOL_KEYS: Array<[string, string]> = [
  ['playwright', 'Playwright'],
  ['cypress', 'Cypress'],
  ['appium', 'Appium Mobile'],
  ['selenium', 'Selenium WebDriver'],
  ['postman', 'Postman v2.1'],
  ['rest-assured', 'REST-assured'],
  ['owasp-zap', 'OWASP ZAP DAST'],
  ['k6', 'k6 Load Testing'],
  ['jira', 'Jira Xray'],
  ['zephyr', 'Zephyr Scale'],
  ['testrail', 'TestRail Cases'],
  ['allure', 'Allure 2 Report'],
  ['github-actions', 'GitHub Actions'],
  ['gitlab', 'GitLab CI'],
  ['promptfoo', 'Promptfoo RAG'],
  ['git-patch', 'Contoh Patch (ilustratif)'],
];

export const RUNNER_8_PILLAR_SPECS = (totalCases: number): Array<[string, string, string]> => [
  ['01-test-gen', 'PILLAR 01: TEST GEN', `Mengumpulkan skenario (${totalCases} kasus uji terdaftar)...`],
  ['02-self-heal', 'PILLAR 02: SELF-HEAL', 'Memeriksa rantai locator pada state proyek...'],
  ['03-risk-predict', 'PILLAR 03: RISK PREDICT', 'Menganalisis tingkat kegagalan dan temuan terukur...'],
  ['04-flaky-detect', 'PILLAR 04: FLAKY DETECT', 'Memeriksa kestabilan eksekusi berulang...'],
  ['05-root-cause', 'PILLAR 05: ROOT CAUSE', 'Mengumpulkan klaster anomali dari log nyata...'],
  ['06-cv-visual-gap', 'PILLAR 06: CV VISUAL GAP', 'Membandingkan snapshot visual nyata bila tersedia...'],
  ['07-perf-anomaly', 'PILLAR 07: PERF ANOMALY', 'Membaca distribusi latensi k6 atau HTTP probe...'],
  ['08-guardrails', 'PILLAR 08: GUARDRAILS', 'Memverifikasi pemeriksaan grounding & redaksi rahasia...'],
];

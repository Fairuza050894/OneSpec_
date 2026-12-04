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
  executedCount: number = 0,
  locale: 'id' | 'en' = 'en',
  tracesCount: number = 0
): Record<string, { status: 'IDLE' | 'RUNNING' | 'VERIFIED' | 'NOT_RUN' | 'FILE_EXPORT'; latencyMs: number; liveEvidence: string }> {
  const isId = locale === 'id';
  const hasExecutedPlaywright = executedCount > 0 && functionalResultsCount > 0;
  const exportLabel = isId ? 'Ekspor berkas (tidak terhubung)' : 'File export (disconnected)';
  const hasSynthesizedOrTraces = totalCases > 0 || tracesCount > 0;
  return {
    playwright: {
      status: hasExecutedPlaywright ? 'VERIFIED' : 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: hasExecutedPlaywright
        ? isId
          ? `${passedCount}/${executedCount} asersi tereksekusi lulus (total ${totalCases})`
          : `${passedCount}/${executedCount} executed assertions passed (${totalCases} total)`
        : hasSynthesizedOrTraces
        ? isId
          ? `${totalCases} kasus uji tersintesis · ${tracesCount} trace terekam`
          : `${totalCases} synthesized test cases · ${tracesCount} recorded traces`
        : isId
        ? 'Belum dijalankan (tidak ada trace Playwright)'
        : 'Not executed (no Playwright trace recorded)',
    },
    cypress: {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: isId
        ? 'Templat Belum Divalidasi (suite Cypress belum divalidasi/dijalankan)'
        : 'Unvalidated Template (Cypress suite not validated or executed)',
    },
    appium: {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: isId
        ? 'Templat Belum Divalidasi (skrip Appium belum divalidasi/dijalankan)'
        : 'Unvalidated Template (Appium script not validated or executed)',
    },
    selenium: {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: isId
        ? 'Templat Belum Divalidasi (skrip WebDriver belum divalidasi/dijalankan)'
        : 'Unvalidated Template (Selenium WebDriver script not validated or executed)',
    },
    postman: {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: epCount > 0
        ? isId
          ? `Belum dijalankan (${epCount} endpoint terdaftar di OpenAPI)`
          : `Not executed (${epCount} OpenAPI endpoints registered)`
        : isId
        ? 'Belum dijalankan (tidak ada endpoint terdaftar)'
        : 'Not executed (no endpoints registered)',
    },
    'rest-assured': {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: epCount > 0
        ? isId
          ? `Templat Belum Divalidasi (${epCount} endpoint di skrip JUnit 5, belum dikompilasi/dijalankan)`
          : `Unvalidated Template (${epCount} endpoints in JUnit 5 source, not compiled/executed)`
        : isId
        ? 'Templat Belum Divalidasi'
        : 'Unvalidated Template',
    },
    'owasp-zap': {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: isId
        ? 'Belum dijalankan (DAST security probe belum dieksekusi)'
        : 'Not executed (DAST security probe not run)',
    },
    k6: {
      status: k6Metrics.provenance === 'MEASURED_K6' ? 'VERIFIED' : 'NOT_RUN',
      latencyMs: k6Metrics.provenance === 'MEASURED_K6' || isK6Probe ? (k6Metrics.latency?.p95 ?? 0) : 0,
      liveEvidence: k6Metrics.provenance === 'MEASURED_K6'
        ? `${k6Metrics.effective?.vus ?? selectedVus} VUs • ${k6Metrics.throughputRps} req/s • p95: ${k6Metrics.latency?.p95}ms (k6)`
        : isK6Probe
        ? isId
          ? `Probe Konkurensi HTTP (skrip .k6.js Templat Belum Divalidasi) • ${k6Metrics.throughputRps} req/s • p95: ${k6Metrics.latency?.p95}ms`
          : `HTTP Concurrency Probe (.k6.js Unvalidated Template) • ${k6Metrics.throughputRps} req/s • p95: ${k6Metrics.latency?.p95}ms`
        : isId
        ? 'Templat Belum Divalidasi (binary k6 belum dieksekusi)'
        : 'Unvalidated Template (k6 binary not executed)',
    },
    schemathesis: {
      status: 'NOT_RUN',
      latencyMs: 0,
      liveEvidence: isId
        ? 'Belum dijalankan (gunakan tombol Run Fuzz pada kartu Schemathesis)'
        : 'Not executed (use Run Fuzz on the Schemathesis card)',
    },
    jira: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    zephyr: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    testrail: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    allure: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    'github-actions': { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    gitlab: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    promptfoo: { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
    'git-patch': { status: 'FILE_EXPORT', latencyMs: 0, liveEvidence: exportLabel },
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

export const getDefaultPillarStatuses = (
  locale: 'id' | 'en' = 'en'
): Record<string, { status: 'IDLE' | 'RUNNING' | 'VERIFIED' | 'NOT_RUN'; latencyMs: number; liveTrace: string }> => {
  const notRunLabel = locale === 'id' ? 'Belum dijalankan' : 'Not run';
  return {
    '01-test-gen': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '02-self-heal': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '03-risk-predict': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '04-flaky-detect': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '05-root-cause': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '06-cv-visual-gap': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '07-perf-anomaly': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
    '08-guardrails': { status: 'NOT_RUN', latencyMs: 0, liveTrace: notRunLabel },
  };
};

export const getRunnerToolCatalog = (locale: 'id' | 'en' = 'en'): Array<[string, string]> => [
  ['playwright', 'Playwright'],
  ['cypress', 'Cypress'],
  ['appium', 'Appium Mobile'],
  ['selenium', 'Selenium WebDriver'],
  ['postman', 'Postman v2.1'],
  ['rest-assured', 'REST-assured'],
  ['owasp-zap', 'OWASP ZAP DAST'],
  ['k6', 'k6 Load Testing'],
  ['schemathesis', 'Schemathesis OpenAPI Fuzzer'],
  ['jira', 'Jira Xray'],
  ['zephyr', 'Zephyr Scale'],
  ['testrail', 'TestRail Cases'],
  ['allure', 'Allure 2 Report'],
  ['github-actions', 'GitHub Actions'],
  ['gitlab', 'GitLab CI'],
  ['promptfoo', 'Promptfoo RAG'],
  ['git-patch', locale === 'id' ? 'Contoh Patch (ilustratif)' : 'Sample Patch (illustrative)'],
];

export const getRunner16ToolKeys = getRunnerToolCatalog;
export const RUNNER_TOOL_CATALOG: Array<[string, string]> = getRunnerToolCatalog('en');
export const RUNNER_16_TOOL_KEYS: Array<[string, string]> = RUNNER_TOOL_CATALOG;

export const RUNNER_8_PILLAR_SPECS = (
  totalCases: number,
  locale: 'id' | 'en' = 'en'
): Array<[string, string, string]> =>
  locale === 'id'
    ? [
        ['01-test-gen', 'PILLAR 01: TEST GEN', `Mengumpulkan skenario (${totalCases} kasus uji terdaftar)...`],
        ['02-self-heal', 'PILLAR 02: SELF-HEAL', 'Memeriksa rantai locator pada state proyek...'],
        ['03-risk-predict', 'PILLAR 03: RISK PREDICT', 'Menganalisis tingkat kegagalan dan temuan terukur...'],
        ['04-flaky-detect', 'PILLAR 04: FLAKY DETECT', 'Memeriksa kestabilan eksekusi berulang...'],
        ['05-root-cause', 'PILLAR 05: ROOT CAUSE', 'Mengumpulkan klaster anomali dari log nyata...'],
        ['06-cv-visual-gap', 'PILLAR 06: CV VISUAL GAP', 'Membandingkan snapshot visual nyata bila tersedia...'],
        ['07-perf-anomaly', 'PILLAR 07: PERF ANOMALY', 'Membaca distribusi latensi k6 atau HTTP probe...'],
        ['08-guardrails', 'PILLAR 08: GUARDRAILS', 'Memverifikasi pemeriksaan grounding & redaksi rahasia...'],
      ]
    : [
        ['01-test-gen', 'PILLAR 01: TEST GEN', `Collecting test scenarios (${totalCases} registered test cases)...`],
        ['02-self-heal', 'PILLAR 02: SELF-HEAL', 'Inspecting selector locator chains in compiled project state...'],
        ['03-risk-predict', 'PILLAR 03: RISK PREDICT', 'Analyzing observed failure rates and runtime findings...'],
        ['04-flaky-detect', 'PILLAR 04: FLAKY DETECT', 'Evaluating multi-run determinism history in Vault...'],
        ['05-root-cause', 'PILLAR 05: ROOT CAUSE', 'Clustering empirical failure logs across modules...'],
        ['06-cv-visual-gap', 'PILLAR 06: CV VISUAL GAP', 'Comparing captured baseline visual snapshots when present...'],
        ['07-perf-anomaly', 'PILLAR 07: PERF ANOMALY', 'Inspecting k6 or live HTTP probe latency distributions...'],
        ['08-guardrails', 'PILLAR 08: GUARDRAILS', 'Verifying test grounding and secret redaction checks...'],
      ];

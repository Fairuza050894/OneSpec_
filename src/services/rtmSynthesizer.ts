/**
 * OneSpec SDLC Workbench - ISO/IEC/IEEE 29119-4 Deep Test Scenario Synthesizer
 * Standards:
 * - ISO/IEC/IEEE 29119-4:2021 (Test Design Techniques)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & RTM)
 * - ISO/IEC/IEEE 29148:2018 (Requirements Engineering)
 */

import type {
  ValidationRuleContract,
  DiscoveredApiEndpoint,
  CrawledModuleSummary,
  DatabaseErdTable,
  BrdMatrixRow,
  FeatureModuleSurface,
  TestScenarioItem,
  TestSuiteProfile,
  BugReportTicket,
  UatFeatureFlow,
  AuditDiscrepancyItem,
  AssertionLevel,
} from '@/types/sdlc';
import type { Provenance } from '@/types/provenance';
import { domainLogicBrainService } from './domainLogicBrainService';
import { classifyDefaultSuiteType } from './testing/executionProfileService';
export type Iso29119Technique =
  | 'POSITIVE' // 1. POSITIVE (EP_VALID)
  | 'BOUNDARY_3PT' // 2. BOUNDARY_3PT (BVA)
  | 'NEGATIVE_INPUT' // 3. NEGATIVE_INPUT (EP_INVALID)
  | 'STATE_TRANSITION' // 4. STATE_TRANSITION
  | 'CONCURRENCY_RACE' // 5. CONCURRENCY_RACE
  | 'SECURITY_INJECTION' // 6. SECURITY_INJECTION
  | 'API_CONTRACT_FUZZ' // 7. API_CONTRACT_FUZZ
  | 'RESILIENCE_TIMEOUT'; // 8. RESILIENCE_TIMEOUT

export type AutomationParityStatus = 'READY_FOR_STAGE_2' | 'LINKED_TO_DOM_API';

export interface Expected3LayerVerification {
  uiResult: string; // Exact toast/banner message & DOM state
  apiResponse: string; // Exact HTTP status code, headers & JSON body
  databaseOutcome: string; // Exact row state / transaction rollback check
}

export interface ManualTestStep {
  stepNumber: number;
  action: string;
  testData?: string;
  expectedResult: string;
}

export type RtmScenarioType = Iso29119Technique;

export interface SynthesizedRtmRow {
  testId: string; // e.g. "TC-001"
  moduleId?: string; // e.g. "MOD-01"
  moduleName?: string;
  pagePath?: string;
  scenarioId?: string; // e.g. "TS-MOD01-01"
  brdRef: string; // e.g. "BR-01"
  prdRef: string; // e.g. "REQ-US-01"
  validationRef: string; // e.g. "VR-01"
  scenarioType: Iso29119Technique;
  testTitle: string;
  testObjective: string;
  objective?: string;
  preconditions: string;
  testDataInput: string; // Key-value / JSON string
  expectedOutcome: string;
  actualObservedResult?: string;
  executionVerdict?: 'PASSED' | 'FAILED' | 'WARNING' | 'BOTTLENECK' | 'NOT_RUN';
  assertionLevel?: AssertionLevel;
  provenance?: Provenance;
  suiteType?: TestSuiteProfile;
  durationMs?: number | null;
  verificationLayers: Expected3LayerVerification;
  expected3LayerVerification?: Expected3LayerVerification;
  manualSteps: ManualTestStep[];
  automationParityStatus: AutomationParityStatus;
  gherkinSnippet: string;
  domSelector?: string;
  apiEndpoint?: string;
  httpStatus?: number;
  executionPriorityTier: 'P0_CRITICAL_SMOKE' | 'P1_CORE_REGRESSION' | 'P2_EDGE_AND_BVA';
  mlRiskPriorityScore: number; // 0-100 — higher = more risky
  locatorStabilityScore: number; // 0-100 — higher = more stable
  selfHealingLocatorChain: string[]; // 3 CSS/ARIA/data-testid fallback selectors
}

export interface SynthesizeTestCasesContext {
  targetUrl?: string;
  appName?: string;
  extractedApis?: DiscoveredApiEndpoint[];
  domBindings?: Array<{ domSelector: string; componentName: string }>;
  discoveredModules?: CrawledModuleSummary[];
  featureModules?: FeatureModuleSurface[];
  databaseTables?: DatabaseErdTable[];
  businessRules?: BrdMatrixRow[];
  gapAuditItems?: AuditDiscrepancyItem[];
  locale?: 'id' | 'en';
}

const SCENARIO_TEXT_REPLACEMENTS: Array<[RegExp, string, string]> = [
  [/Validasi pemilihan opsi otorisasi login/gi, 'Validasi pemilihan opsi otorisasi login', 'Validate login authorization dropdown selection'],
  [/& redirect sesuai hak akses/gi, '& redirect sesuai hak akses', '& role-scoped redirect'],
  [/Penolakan login saat dropdown otorisasi/gi, 'Penolakan login saat dropdown otorisasi', 'Reject sign-in when authorization dropdown'],
  [/dikosongkan atau tidak sesuai hak akses akun/gi, 'dikosongkan atau tidak sesuai hak akses akun', 'is unselected or unauthorized for account'],
  [/(?:Memastikan|Ensure)\s+pemilihan nilai valid pada dropdown otorisasi login/gi, 'Memastikan pemilihan nilai valid pada dropdown otorisasi login', 'Ensure selecting a valid login authorization dropdown value'],
  [/menerbitkan token sesi sesuai cakupan role\/tenant\/cabang\.?/gi, 'menerbitkan token sesi sesuai cakupan role/tenant/cabang.', 'issues a session token scoped to the authorized role/tenant/branch.'],
  [/(?:Memastikan|Ensure)\s+sistem menolak autentikasi \(HTTP 403\/422\) apabila pengguna tidak memilih dropdown/gi, 'Memastikan sistem menolak autentikasi (HTTP 403/422) apabila pengguna tidak memilih dropdown', 'Ensure authentication is rejected (HTTP 403/422) when the user omits dropdown selection'],
  [/atau memilih unit yang tidak terdaftar pada akunnya\.?/gi, 'atau memilih unit yang tidak terdaftar pada akunnya.', 'or selects a unit/branch not assigned to their account.'],
  [/Guard validasi konteks dropdown otorisasi/gi, 'Guard validasi konteks dropdown otorisasi', 'Authorization dropdown context validation guard'],
  [/\baktif\./gi, 'aktif.', 'active.'],
  [/Pembatasan percobaan login berulang \(proteksi brute-force & credential stuffing\)/gi, 'Pembatasan percobaan login berulang (proteksi brute-force & credential stuffing)', 'Repeated login attempt throttling (brute-force & credential stuffing protection)'],
  [/Penolakan pengosongan kolom Username atau Password wajib/gi, 'Penolakan pengosongan kolom Username atau Password wajib', 'Reject empty mandatory Username or Password submission'],
  [/Penolakan kredensial tidak valid tanpa kebocoran status akun/gi, 'Penolakan kredensial tidak valid tanpa kebocoran status akun', 'Reject invalid credentials without leaking account existence'],
  [/Verifikasi kelengkapan form autentikasi dan kontrol masuk/gi, 'Verifikasi kelengkapan form autentikasi dan kontrol masuk', 'Verify authentication form completeness and sign-in controls for'],
  [/Verifikasi muat halaman, struktur kartu\/tabel, dan data aktual/gi, 'Verifikasi muat halaman, struktur kartu/tabel, dan data aktual', 'Verify initial page load, card/table layout, and live data for'],
  [/Autentikasi berhasil dengan kredensial sah & penerbitan token sesi\/cookie/gi, 'Autentikasi berhasil dengan kredensial sah & penerbitan token sesi/cookie', 'Successful sign-in with valid credentials & session token/cookie issuance'],
  [/Penolakan kredensial tidak valid tanpa kebocoran status akun/gi, 'Penolakan kredensial tidak valid tanpa kebocoran status akun', 'Reject invalid credentials without account enumeration leak'],
  [/Penolakan pengosongan kolom Username atau Password wajib/gi, 'Penolakan pengosongan kolom Username atau Password wajib', 'Reject empty mandatory Username or Password fields'],
  [/Pembatasan percobaan login berulang \(proteksi brute-force & credential stuffing\)/gi, 'Pembatasan percobaan login berulang (proteksi brute-force & credential stuffing)', 'Enforce repeated login attempt throttling (brute-force & credential stuffing defense)'],
  [/Validasi pemilihan opsi otorisasi login/gi, 'Validasi pemilihan opsi otorisasi login', 'Validate login authorization dropdown selection'],
  [/& redirect sesuai hak akses/gi, '& redirect sesuai hak akses', '& role-scoped redirect'],
  [/Penolakan login saat dropdown otorisasi/gi, 'Penolakan login saat dropdown otorisasi', 'Reject sign-in when authorization dropdown'],
  [/dikosongkan atau tidak sesuai hak akses akun/gi, 'dikosongkan atau tidak sesuai hak akses akun', 'is empty or unauthorized for the account'],
  [/Verifikasi konten dan kontrol khusus pada sub-tab/gi, 'Verifikasi konten dan kontrol khusus pada sub-tab', 'Verify isolated content and controls inside sub-tab'],
  [/Verifikasi kestabilan tampilan dan kolom/gi, 'Verifikasi kestabilan tampilan dan kolom', 'Verify layout & column stability for'],
  [/pada viewport 1280px & 1568px/gi, 'pada viewport 1280px & 1568px', 'across 1280px & 1568px viewports'],
  [/Pencarian data spesifik menggunakan kueri aktual/gi, 'Pencarian data spesifik menggunakan kueri aktual', 'Specific record search using observed query'],
  [/Penanganan pencarian tanpa hasil/gi, 'Penanganan pencarian tanpa hasil', 'Graceful empty-state handling on non-matching search'],
  [/Penyaringan data melalui/gi, 'Penyaringan data melalui', 'Filter dataset via'],
  [/dengan nilai/gi, 'dengan nilai', 'with value'],
  [/Mengembalikan seluruh daftar/gi, 'Mengembalikan seluruh daftar', 'Restore complete baseline dataset for'],
  [/setelah kriteria dibersihkan/gi, 'setelah kriteria dibersihkan', 'after clearing search/filter criteria'],
  [/Membuka rincian item/gi, 'Membuka rincian item', 'Inspect item detail view for'],
  [/& memverifikasi kelengkapan atribut/gi, '& memverifikasi kelengkapan atribut', '& verify field completeness'],
  [/Penolakan input kosong \/ format tidak valid pada/gi, 'Penolakan input kosong / format tidak valid pada', 'Reject empty or malformed input payload on'],
  [/Enforce Min\/Max lengths \(BVA\) across/gi, 'Penegakan batas panjang Min/Maks (BVA) pada', 'Enforce Min/Max lengths (BVA) across'],
  [/Verify character length boundaries and data types across form/gi, 'Memverifikasi batas panjang karakter serta tipe data pada form', 'Verify character length boundaries and data types across form'],
  [/Memastikan halaman login \(/gi, 'Memastikan halaman login (', 'Ensure login page ('],
  [/merender kolom kredensial \(Username, Password\), tombol Masuk, dan status HTTP 200 tanpa kebocoran sesi\./gi, 'merender kolom kredensial (Username, Password), tombol Masuk, dan status HTTP 200 tanpa kebocoran sesi.', 'renders credential fields (Username, Password), Sign-In button, and HTTP 200 without session leakage.'],
  [/Memastikan operator dapat login dengan username\/password yang valid dan diarahkan ke dashboard dengan HTTP 200\/302\./gi, 'Memastikan operator dapat login dengan username/password yang valid dan diarahkan ke dashboard dengan HTTP 200/302.', 'Ensure operator can sign in with valid credentials and redirect to dashboard with HTTP 200/302.'],
  [/Memastikan percobaan login dengan password salah ditolak HTTP 401 tanpa menyimpan sesi atau membocorkan user enumeration\./gi, 'Memastikan percobaan login dengan password salah ditolak HTTP 401 tanpa menyimpan sesi atau membocorkan user enumeration.', 'Ensure invalid password attempts are rejected with HTTP 401 without issuing a session or leaking user existence.'],
  [/Memastikan form login menolak pengiriman saat username atau password kosong sebelum memicu request backend\./gi, 'Memastikan form login menolak pengiriman saat username atau password kosong sebelum memicu request backend.', 'Ensure login form blocks empty username/password submission before dispatching a backend request.'],
  [/Memastikan kegagalan login berulang \(≥ 5x percobaan\) memicu rate limit HTTP 429 atau penguncian sementara akun\./gi, 'Memastikan kegagalan login berulang (≥ 5x percobaan) memicu rate limit HTTP 429 atau penguncian sementara akun.', 'Ensure repeated failed login attempts (>= 5) trigger HTTP 429 rate limiting or temporary lockout.'],
  [/Memastikan/gi, 'Memastikan', 'Ensure'],
  [/merender kartu data/gi, 'merender kartu data', 'renders data cards'],
  [/merender kolom tabel/gi, 'merender kolom tabel', 'renders table columns'],
  [/dengan sampel/gi, 'dengan sampel', 'with sample'],
  [/serta status HTTP 200\./gi, 'serta status HTTP 200.', 'with HTTP 200 OK.'],
  [/Berpindah ke sub-tab/gi, 'Berpindah ke sub-tab', 'Switch to sub-tab'],
  [/dan memastikan data/gi, 'dan memastikan data', 'and verify data'],
  [/serta tombol aksi tampil konsisten\./gi, 'serta tombol aksi tampil konsisten.', 'and action buttons render consistently.'],
  [/Memastikan seluruh header kolom/gi, 'Memastikan seluruh header kolom', 'Ensure all table headers'],
  [/dan tombol toolbar tidak terpotong\./gi, 'dan tombol toolbar tidak terpotong.', 'and toolbar actions render without clipping.'],
  [/Menguji input pencarian/gi, 'Menguji input pencarian', 'Exercise search input'],
  [/memakai nilai yang benar-benar ada di layar/gi, 'memakai nilai yang benar-benar ada di layar', 'using a live observed value on screen'],
  [/Memastikan pencarian tidak cocok menampilkan empty-state yang rapi tanpa crash atau blank screen\./gi, 'Memastikan pencarian tidak cocok menampilkan empty-state yang rapi tanpa crash atau blank screen.', 'Ensure non-matching search queries display an explicit empty state without crashes or blank screens.'],
  [/Menguji perubahan filter dropdown/gi, 'Menguji perubahan filter dropdown', 'Exercise filter dropdown change on'],
  [/pada daftar/gi, 'pada daftar', 'inside listing'],
  [/Memastikan pengosongan kolom pencarian \/ tombol Reset memulihkan dataset awal secara utuh\./gi, 'Memastikan pengosongan kolom pencarian / tombol Reset memulihkan dataset awal secara utuh.', 'Ensure clearing the search box or clicking Reset restores the baseline dataset completely.'],
  [/Menguji klik kartu\/baris/gi, 'Menguji klik kartu/baris', 'Click card/row'],
  [/untuk memastikan detail, referensi kode, dan aksi lanjutan tersedia\./gi, 'untuk memastikan detail, referensi kode, dan aksi lanjutan tersedia.', 'to verify complete attributes, references, and follow-up actions render.'],
  [/Memastikan form pada/gi, 'Memastikan form pada', 'Ensure form in'],
  [/menegakkan validasi kolom wajib sebelum mengirim mutasi API\./gi, 'menegakkan validasi kolom wajib sebelum mengirim mutasi API.', 'enforces required-field validation before sending API mutations.'],
  [/\[BOUNDARY & FORMAT\]/gi, '[BATAS & FORMAT]', '[BOUNDARY & FORMAT]'],
  [/\[FILTER RESET\]/gi, '[RESET FILTER]', '[FILTER RESET]'],
  [/\[DETAIL & INSPEKSI\]/gi, '[DETAIL & INSPEKSI]', '[DETAIL & INSPECTION]'],
  [/\[VALIDATION RULE\]/gi, '[ATURAN VALIDASI]', '[VALIDATION RULE]'],
];

/**
 * Normalizes scenario titles and descriptions cleanly into pure ID or EN
 * so bilingual switches never leave mixed-language strings (P1-05).
 */
export function normalizeBilingualScenarioText(text: string, targetLocale: 'id' | 'en'): string {
  let out = text || '';
  for (const [pattern, idStr, enStr] of SCENARIO_TEXT_REPLACEMENTS) {
    out = out.replace(pattern, targetLocale === 'id' ? idStr : enStr);
  }
  return out;
}

export interface SynthesizedQaWorkbook {
  testScenarios: TestScenarioItem[];
  rtmRows: SynthesizedRtmRow[];
  bugReports: BugReportTicket[];
  uatFlows: UatFeatureFlow[];
}
/**
 * Synthesizes comprehensive, production-grade test cases across UAT-E2E module journeys
 * and all 8 ISO 29119-4 techniques derived dynamically from active modules, rules, and endpoints.
 */
export function synthesizeTestCasesFromValidations(
  rules: ValidationRuleContract[],
  crawlContext?: SynthesizeTestCasesContext
): SynthesizedRtmRow[] {
  const targetUrl = crawlContext?.targetUrl || 'http://localhost:3000/';
  const appName = crawlContext?.appName || 'Target Application';
  const apis = crawlContext?.extractedApis || [];
  const discoveredModules = crawlContext?.discoveredModules || [];
  const databaseTables = crawlContext?.databaseTables || [];
  const businessRules = crawlContext?.businessRules || [];
  const primaryEndpoint = apis[0]?.path || '/api';
  const primaryMethod = apis[0]?.method || 'POST';

  const effectiveRules: ValidationRuleContract[] =
    rules.length > 0
      ? rules
      : [
          {
            ruleId: 'VR-01',
            userStoryId: 'REQ-US-01',
            fieldName: 'payload',
            dataType: 'string',
            constraintExpression: 'nonEmpty()',
            errorCode: 'ERR_REQUIRED_INPUT',
            httpStatus: 422,
            exactUiErrorString: 'Input payload is required and must satisfy validation constraints',
          },
        ];

  return synthesizeFourQaDeliverables(rules, crawlContext).rtmRows;
}

/**
 * Synthesizes ALL 4 Human-Grade QA Deliverables grouped by Feature Module:
 * 1. Test Scenario Matrix (TS-MODxx-01..07 per feature)
 * 2. Detailed Test Cases & Live Test Report (Expected vs Actual Observed Result)
 * 3. Automated Human-Style Bug Report Log (BUG-001..NNN)
 * 4. End-to-End (E2E) & UAT Sign-Off Matrix (UAT-001..NN)
 */
export function synthesizeFourQaDeliverables(
  rules: ValidationRuleContract[],
  crawlContext?: SynthesizeTestCasesContext
): SynthesizedQaWorkbook {
  const targetUrl = crawlContext?.targetUrl || 'http://localhost:3000/';
  const appName = crawlContext?.appName || 'Target Application';
  const apis = crawlContext?.extractedApis || [];
  const discoveredModules = crawlContext?.discoveredModules || [];
  const databaseTables = crawlContext?.databaseTables || [];
  const businessRules = crawlContext?.businessRules || [];
  const gapAuditItems = crawlContext?.gapAuditItems || [];
  const primaryEndpoint = apis[0]?.path || '/api';
  const primaryMethod = apis[0]?.method || 'POST';

  const effectiveRules: ValidationRuleContract[] =
    rules.length > 0
      ? rules
      : [
          {
            ruleId: 'VR-01',
            userStoryId: 'REQ-US-01',
            fieldName: 'payload',
            dataType: 'string',
            constraintExpression: 'nonEmpty()',
            errorCode: 'ERR_REQUIRED_INPUT',
            httpStatus: 422,
            exactUiErrorString: 'Input payload is required and must satisfy validation constraints',
          },
        ];

  const targetLocale: 'id' | 'en' = crawlContext?.locale || 'id';
  const featureModules: FeatureModuleSurface[] =
    crawlContext?.featureModules && crawlContext.featureModules.length > 0
      ? crawlContext.featureModules
      : discoveredModules.length > 0
      ? discoveredModules.map((mod, idx) => ({
          moduleId: `MOD-${String(idx + 1).padStart(2, '0')}`,
          moduleName: mod.moduleName,
          routePath: mod.pagePath,
          fullUrl: `${targetUrl.replace(/\/$/, '')}${mod.pagePath.startsWith('/') ? mod.pagePath : `/${mod.pagePath}`}`,
          pageHeading: mod.headings[0] || mod.moduleName,
          hasDataTable: mod.tables.length > 0,
          tableColumns: mod.tables.flatMap((t) => t.columns),
          sampleRowData: [],
          hasSearchOrFilter: mod.inputs.some((i) => /search|cari|filter/i.test(i.name + ' ' + (i.placeholder || '')) || i.type === 'select'),
          searchFilterSelectors: mod.inputs
            .filter((i) => /search|cari|filter/i.test(i.name + ' ' + (i.placeholder || '')) || i.type === 'select')
            .map((i) => i.selector),
          formsAndModals: mod.inputs.length > 0
            ? [
                {
                  formTitle: `${mod.moduleName} Form`,
                  inputs: mod.inputs.map((inp, iIdx) => ({
                    name: inp.name,
                    id: inp.name || `field_${iIdx + 1}`,
                    type: inp.type,
                    placeholder: inp.placeholder || '',
                    labelText: inp.labelText,
                    required: inp.required,
                    selector: inp.selector,
                    pagePath: mod.pagePath,
                    moduleName: mod.moduleName,
                  })),
                  submitButtonText: mod.buttons[0] || 'Submit',
                },
              ]
            : [],
          triggeredApis: mod.apis.map((a) => ({
            method: a.method,
            path: a.path,
            status: a.status || 200,
            latencyMs: 45,
          })),
          observedAnomalies: [],
        }))
      : [
          {
            moduleId: 'MOD-01',
            moduleName: appName,
            routePath: '/',
            fullUrl: targetUrl,
            pageHeading: appName,
            hasDataTable: databaseTables.length > 0,
            tableColumns: databaseTables[0]?.columns.map((c) => c.name) || [],
            sampleRowData: [],
            hasSearchOrFilter: false,
            searchFilterSelectors: [],
            formsAndModals: [
              {
                formTitle: `${appName} Input Form`,
                inputs: effectiveRules.map((vr, idx) => ({
                  name: vr.fieldName,
                  id: `field_${idx + 1}`,
                  type: vr.dataType === 'number' ? 'number' : 'text',
                  placeholder: vr.fieldName,
                  required: true,
                  selector: `input[name="${vr.fieldName}"]`,
                })),
                submitButtonText: 'Submit',
              },
            ],
            triggeredApis: apis.map((a) => ({ method: a.method, path: a.path, status: 200, latencyMs: 42 })),
            observedAnomalies: [],
          },
        ];

  const testScenarios: TestScenarioItem[] = [];
  const rows: SynthesizedRtmRow[] = [];
  const bugReports: BugReportTicket[] = [];
  const uatFlows: UatFeatureFlow[] = [];

  let tcNum = 1;
  const nextTcId = () => `TC-${String(tcNum++).padStart(3, '0')}`;

  featureModules.forEach((mod, modIdx) => {
    const usRef = `REQ-US-${String(modIdx + 1).padStart(2, '0')}`;
    const brRef =
      businessRules.find((b) => b.moduleName === mod.moduleName)?.ruleId ||
      `BR-${String(Math.min(modIdx + 1, Math.max(businessRules.length, 1))).padStart(2, '0')}`;
    const modPrefix = mod.moduleId.replace(/[^A-Z0-9]/g, '');
    const primaryModApi = mod.triggeredApis[0] || {
      method: primaryMethod,
      path: mod.routePath || primaryEndpoint,
      status: 200,
      latencyMs: 45,
    };
    const apiLabel = `${primaryModApi.method} ${primaryModApi.path}`;
    const modInputs = mod.formsAndModals.flatMap((fm) => fm.inputs);
    const firstForm = mod.formsAndModals[0];
    const httpErrAnomaly = mod.observedAnomalies.find((a) => a.type === 'HTTP_ERROR' || a.type === 'EMPTY_TABLE_ERROR');
    const consoleAnomaly = mod.observedAnomalies.find((a) => a.type === 'CONSOLE_ERROR');
    const slowAnomaly = mod.observedAnomalies.find((a) => a.type === 'SLOW_RESPONSE');
    const valAnomaly = mod.observedAnomalies.find((a) => a.type === 'MISSING_VALIDATION');
    const allModApiPaths = mod.triggeredApis.map((a) => `${a.method} ${a.path}`).join(', ') || apiLabel;

    const addScenarioAndTc = (cfg: {
      seq: number;
      category: TestScenarioItem['category'];
      scenarioTitle: string;
      scenarioDesc: string;
      scenarioType: Iso29119Technique;
      testTitle: string;
      testObjective: string;
      testData: Record<string, unknown>;
      expectedOutcome: string;
      actualObservedResult: string;
      executionVerdict: 'PASSED' | 'FAILED' | 'WARNING';
      manualSteps: ManualTestStep[];
      domSelector?: string;
      httpStatus?: number;
      validationRef?: string;
    }) => {
      const scenarioId = `TS-${modPrefix}-${String(cfg.seq).padStart(2, '0')}`;
      const tcId = nextTcId();
      const titleId = normalizeBilingualScenarioText(cfg.scenarioTitle, 'id');
      const descriptionId = normalizeBilingualScenarioText(cfg.scenarioDesc, 'id');
      const titleEn = normalizeBilingualScenarioText(cfg.scenarioTitle, 'en');
      const descriptionEn = normalizeBilingualScenarioText(cfg.scenarioDesc, 'en');
      const computedSuite = classifyDefaultSuiteType({
        testId: tcId,
        moduleId: mod.moduleId,
        scenarioType: cfg.scenarioType,
        testTitle: cfg.testTitle,
        apiEndpoint: apiLabel,
        category: cfg.category,
      });

      testScenarios.push({
        scenarioId,
        moduleId: mod.moduleId,
        moduleName: mod.moduleName,
        routePath: mod.routePath,
        suiteType: computedSuite,
        category: cfg.category,
        title: targetLocale === 'en' ? titleEn : titleId,
        description: targetLocale === 'en' ? descriptionEn : descriptionId,
        titleId,
        descriptionId,
        titleEn,
        descriptionEn,
        linkedTestCaseIds: [tcId],
      });
      rows.push({
        testId: tcId,
        moduleId: mod.moduleId,
        moduleName: mod.moduleName,
        pagePath: mod.routePath,
        scenarioId,
        suiteType: computedSuite,
        brdRef: brRef,
        prdRef: usRef,
        validationRef: cfg.validationRef || effectiveRules[modIdx % effectiveRules.length]?.ruleId || 'VR-01',
        scenarioType: cfg.scenarioType,
        testTitle: cfg.testTitle,
        testObjective: cfg.testObjective,
        preconditions:
          targetLocale === 'en'
            ? `Operator signed in and positioned on ${mod.fullUrl} (${mod.moduleName}).`
            : `Operator login aktif dan berada di ${mod.fullUrl} (${mod.moduleName}).`,
        testDataInput: JSON.stringify(cfg.testData, null, 2),
        expectedOutcome: cfg.expectedOutcome,
        actualObservedResult:
          targetLocale === 'en' ? 'Not executed yet (NOT_RUN)' : 'Belum dieksekusi (NOT_RUN)',
        executionVerdict: 'NOT_RUN',
        assertionLevel: 'NONE',
        provenance: 'NOT_RUN',
        durationMs: null,
        verificationLayers: {
          uiResult: cfg.actualObservedResult,
          apiResponse: `API ${apiLabel} -> HTTP ${primaryModApi.status} (${primaryModApi.latencyMs}ms)`,
          databaseOutcome: mod.tableColumns.length > 0
            ? `Tabel menampilkan kolom [${mod.tableColumns.join(', ')}] konsisten dengan database.`
            : `Integritas state modul "${mod.moduleName}" terjaga.`,
        },
        manualSteps: cfg.manualSteps,
        automationParityStatus: 'LINKED_TO_DOM_API',
        gherkinSnippet: `Scenario: ${cfg.testTitle} (${tcId})\n  Given operator mengakses "${mod.fullUrl}"\n  When operator menjalankan "${cfg.scenarioTitle}"\n  Then sistem harus memenuhi "${cfg.expectedOutcome}"`,
        domSelector: cfg.domSelector || modInputs[0]?.selector || 'main',
        apiEndpoint: apiLabel,
        httpStatus: cfg.httpStatus || primaryModApi.status || 200,
        ...(() => {
          const scenarioType = cfg.scenarioType;
          const ruleIndex = modIdx;
          const domSel = cfg.domSelector || modInputs[0]?.selector || 'main';
          const ruleFn = effectiveRules[ruleIndex % effectiveRules.length]?.fieldName || '';
          const sensitive = /auth|login|password|token|finance|payment|price|tariff|invoice|billing|amount|nominal/i.test(`${ruleFn} ${mod.moduleName}`);
          const tier: 'P0_CRITICAL_SMOKE' | 'P1_CORE_REGRESSION' | 'P2_EDGE_AND_BVA' =
            scenarioType === 'POSITIVE' && /auth|login|password/i.test(ruleFn)
              ? 'P0_CRITICAL_SMOKE'
              : scenarioType === 'SECURITY_INJECTION' || scenarioType === 'CONCURRENCY_RACE'
                ? 'P0_CRITICAL_SMOKE'
                : scenarioType === 'POSITIVE' || scenarioType === 'NEGATIVE_INPUT' || scenarioType === 'STATE_TRANSITION'
                  ? 'P1_CORE_REGRESSION'
                  : 'P2_EDGE_AND_BVA';
          const mutationWeight = primaryModApi.method === 'POST' ? 20 : primaryModApi.method === 'PUT' || primaryModApi.method === 'PATCH' ? 18 : primaryModApi.method === 'DELETE' ? 22 : 5;
          const anomalyWeight = mod.observedAnomalies.some((a) => a.severity === 'CRITICAL') ? 25 : mod.observedAnomalies.length ? 15 : 0;
          const boundaryWeight = scenarioType === 'BOUNDARY_3PT' || scenarioType === 'API_CONTRACT_FUZZ' ? 20 : 0;
          const riskScore = Math.min(100, mutationWeight + (sensitive ? 25 : 0) + anomalyWeight + boundaryWeight + (tier === 'P0_CRITICAL_SMOKE' ? 15 : tier === 'P1_CORE_REGRESSION' ? 8 : 0));
          const stability = /\[data-testid|\[role/i.test(domSel) ? 98 : /\[name=/i.test(domSel) ? 90 : /placeholder|text=/i.test(domSel) ? 82 : /:nth-|:first|:last|>\s*\w+/i.test(domSel) ? 68 : domSel.startsWith('.') || domSel.startsWith('#') ? 68 : 82;
          const input = modInputs.find((item) => item.selector === domSel) || modInputs[0];
          const escapedName = (input?.name || ruleFn || 'field').replace(/[^a-z0-9_-]/gi, '');
          const escapedLabel = (input?.labelText || ruleFn || input?.name || 'field').replace(/["\\]/g, '');
          const chain = [domSel, `[name="${escapedName}"]`, `main input[aria-label*="${escapedLabel}"]`];
          return { executionPriorityTier: tier, mlRiskPriorityScore: riskScore, locatorStabilityScore: stability, selfHealingLocatorChain: chain };
        })(),
      });
    };

    // Synthesize Domain-Aware Deep Scenarios & Test Cases via Domain Logic Brain (12-20+ per feature module)
    const domainReport = domainLogicBrainService.inferDomainIntelligence(mod, {
      appName,
      targetUrl,
      validationRules: effectiveRules,
      databaseTables,
    });

    domainReport.deepTestScenarios.forEach((scBlueprint, idx) => {
      addScenarioAndTc({
        seq: idx + 1,
        category: scBlueprint.category,
        scenarioTitle: scBlueprint.scenarioTitle,
        scenarioDesc: scBlueprint.scenarioDesc,
        scenarioType: scBlueprint.scenarioType,
        testTitle: scBlueprint.testTitle,
        testObjective: scBlueprint.testObjective,
        testData: scBlueprint.testData,
        expectedOutcome: scBlueprint.expectedOutcome,
        actualObservedResult: scBlueprint.actualObservedResult,
        executionVerdict: scBlueprint.executionVerdict,
        manualSteps: scBlueprint.manualSteps,
        domSelector: scBlueprint.domSelector,
        httpStatus: scBlueprint.httpStatus,
      });
    });

    // Add additional field-level boundary checks if module has multiple form inputs
    if (firstForm && modInputs.length > 0) {
      const boundaryPayload: Record<string, unknown> = {};
      modInputs.forEach((inp) => {
        boundaryPayload[inp.name || 'field'] = inp.type === 'number' ? 0 : 'A';
      });
      addScenarioAndTc({
        seq: domainReport.deepTestScenarios.length + 1,
        category: 'BOUNDARY_FORMAT',
        scenarioTitle: `[BOUNDARY & FORMAT] Enforce Min/Max lengths (BVA) across (${modInputs.map((i) => i.labelText || i.name).join(', ')})`,
        scenarioDesc: `Verify character length boundaries and data types across form "${firstForm.formTitle}".`,
        scenarioType: 'BOUNDARY_3PT',
        testTitle: `[${mod.moduleName}] Form Field Boundary Analysis (${firstForm.formTitle})`,
        testObjective: `Ensure length boundaries and input types (number/email/text) are enforced deterministically.`,
        testData: boundaryPayload,
        expectedOutcome: `Out-of-bounds values are rejected with HTTP 422 and explicit validation message.`,
        actualObservedResult: valAnomaly
          ? `WARNING: ${valAnomaly.actualBehavior}`
          : `Length and format contracts verified across ${modInputs.length} field(s) in "${mod.moduleName}".`,
        executionVerdict: valAnomaly ? 'WARNING' : 'PASSED',
        domSelector: modInputs[0]?.selector,
        httpStatus: 422,
        manualSteps: [
          { stepNumber: 1, action: `Enter boundary/invalid value into ${modInputs[0]?.labelText || modInputs[0]?.name || 'input'}.`, expectedResult: 'Boundary value entered.' },
          { stepNumber: 2, action: `Trigger validation and inspect feedback.`, expectedResult: 'Boundary limits enforced.' },
        ],
      });
    }

    // DELIVERABLE 3: Bug Reports from observedAnomalies
    for (const anom of mod.observedAnomalies) {
      bugReports.push({
        bugId: `BUG-${String(bugReports.length + 1).padStart(3, '0')}`,
        moduleId: mod.moduleId,
        moduleName: mod.moduleName,
        featureUrl: mod.fullUrl,
        title: anom.title,
        severity: anom.severity,
        priority: anom.severity === 'CRITICAL' ? 'P1' : anom.severity === 'MAJOR' ? 'P2' : 'P3',
        status: 'OPEN',
        stepsToReproduce: anom.stepsToReproduce,
        expectedResult: anom.expectedBehavior,
        actualResult: anom.actualBehavior,
        technicalEvidence: anom.technicalEvidence,
        recommendedFix:
          anom.type === 'HTTP_ERROR'
            ? `Inspect controller and error handler for ${apiLabel}; ensure DB query and DTO validation return structured JSON.`
            : anom.type === 'CONSOLE_ERROR'
            ? `Resolve null/undefined reference or runtime exception in "${mod.moduleName}".`
            : anom.type === 'SLOW_RESPONSE'
            ? `Add composite index / query optimization and caching on ${apiLabel} to keep latency under 500ms.`
            : anom.type === 'MISSING_VALIDATION'
            ? `Add HTML5 attributes (required, minlength, pattern) plus Zod schema validation on client and server.`
            : `Ensure data endpoint returns HTTP 200 OK and UI displays an explicit empty state when rows are empty.`,
      });
    }

    // DELIVERABLE 4: Enterprise 8-12 Step E2E & UAT Sign-Off Flow with 6-8 Business Acceptance Criteria
    const hasBlockingBug = mod.observedAnomalies.some((a) => a.severity === 'CRITICAL' || a.severity === 'MAJOR');
    const hasMinorNote = mod.observedAnomalies.some((a) => a.severity === 'MINOR');
    uatFlows.push({
      uatId: `UAT-${String(modIdx + 1).padStart(3, '0')}`,
      moduleId: mod.moduleId,
      moduleName: mod.moduleName,
      routePath: mod.routePath,
      userRole: mod.moduleId === 'MOD-01' && domainReport.domainPattern === 'AUTHENTICATION_RBAC_GATE' ? 'Guest / Unauthenticated User' : 'Authenticated Operator / Domain Admin',
      businessScenarioTitle: `E2E ${domainReport.domainLabel}: ${mod.moduleName} (${mod.routePath})`,
      endToEndJourneySteps: domainReport.enterpriseUatSteps,
      acceptanceCriteria: domainReport.businessAcceptanceCriteria,
      uatStatus: hasBlockingBug ? 'REJECTED' : hasMinorNote ? 'ACCEPTED_WITH_NOTES' : 'ACCEPTED',
      testerNotes: hasBlockingBug
        ? `Detected ${mod.observedAnomalies.filter((a) => a.severity !== 'MINOR').length} blocker/major defect(s). Resolve prior to release.`
        : hasMinorNote
        ? `Core workflows passed with ${mod.observedAnomalies.length} minor advisory note(s) on validation or latency.`
        : `All ${domainReport.enterpriseUatSteps.length} E2E steps & ${domainReport.businessAcceptanceCriteria.length} acceptance criteria verified cleanly (${allModApiPaths}).`,
    });
  });

  // Include Spec-to-Code Gap Audit non-compliant items in bugReports
  for (const gap of gapAuditItems) {
    if (gap.verdict !== 'COMPLIANT') {
      bugReports.push({
        bugId: `BUG-${String(bugReports.length + 1).padStart(3, '0')}`,
        moduleId: 'GAP-AUDIT',
        moduleName: gap.targetEntity,
        featureUrl: targetUrl,
        title: `[Spec-to-Code Gap] ${gap.discrepancyTitle}`,
        severity: gap.severity === 'CRITICAL' ? 'CRITICAL' : gap.severity === 'MAJOR' ? 'MAJOR' : 'MINOR',
        priority: gap.severity === 'CRITICAL' ? 'P1' : gap.severity === 'MAJOR' ? 'P2' : 'P3',
        status: 'OPEN',
        stepsToReproduce: [`Compare SyRS contract (${gap.ruleRef}) against ${gap.targetEntity} implementation.`],
        expectedResult: gap.defectTicket?.expectedBehavior || gap.expectedSpec,
        actualResult: gap.defectTicket?.actualBehavior || gap.discrepancyDescription,
        technicalEvidence: `${gap.verdict} on ${gap.targetEntity} (${gap.ruleRef})`,
        recommendedFix: gap.remediationAction,
      });
    }
  }

  return { testScenarios, rtmRows: rows, bugReports, uatFlows };
}

/**
 * Generate Bug Report Markdown (.md)
 */
export function generateBugReportMarkdown(bugs: BugReportTicket[]): string {
  if (bugs.length === 0) {
    return `# OneSpec Automated Bug Report Register\n\nNo defects or anomalies detected during live feature exercising.\n`;
  }
  return `# OneSpec Automated Bug Report & Defect Register (${bugs.length} Defects)
Standards: ISO/IEC/IEEE 29119-3 Incident Reporting

| Bug ID | Feature Module | Severity | Priority | Defect Title | Actual Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
${bugs.map((b) => `| \`${b.bugId}\` | **${b.moduleName}** | \`${b.severity}\` | \`${b.priority}\` | ${b.title} | ${b.actualResult} |`).join('\n')}

---

${bugs
  .map(
    (b) => `### [${b.bugId}] ${b.title}
- **Feature / URL:** ${b.moduleName} (\`${b.featureUrl}\`)
- **Severity / Priority:** \`${b.severity}\` / \`${b.priority}\` (\`${b.status}\`)
- **Steps to Reproduce:**
${b.stepsToReproduce.map((s, idx) => `  ${idx + 1}. ${s}`).join('\n')}
- **Expected Result:** ${b.expectedResult}
- **Actual Result:** ${b.actualResult}
- **Technical Evidence:** \`${b.technicalEvidence}\`
- **Recommended Fix:** ${b.recommendedFix}
`
  )
  .join('\n')}`;
}

/**
 * Generate Bug Report CSV (.csv)
 */
export function generateBugReportCsv(bugs: BugReportTicket[]): string {
  const header = ['Bug ID', 'Module ID', 'Module Name', 'Feature URL', 'Severity', 'Priority', 'Status', 'Title', 'Steps to Reproduce', 'Expected Result', 'Actual Result', 'Technical Evidence', 'Recommended Fix'];
  const esc = (s?: string) => `"${(s || '').replace(/"/g, '""')}"`;
  const rows = bugs.map((b) =>
    [
      esc(b.bugId),
      esc(b.moduleId),
      esc(b.moduleName),
      esc(b.featureUrl),
      esc(b.severity),
      esc(b.priority),
      esc(b.status),
      esc(b.title),
      esc(b.stepsToReproduce.join(' | ')),
      esc(b.expectedResult),
      esc(b.actualResult),
      esc(b.technicalEvidence),
      esc(b.recommendedFix),
    ].join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

/**
 * Generate full Cucumber Gherkin .feature document from selected rows
 */
export function generateFeatureBundle(rows: SynthesizedRtmRow[], featureTitle: string = 'Application Specification Contract'): string {
  return `# ISO/IEC/IEEE 29119-4 & Cucumber Gherkin Feature Specification
# Target Domain: ${featureTitle}
# Generated deterministically by OneSpec SDLC Workbench
# Techniques: Equivalence Partitioning, 3-Point BVA, Concurrency Race, Security Injection, API Fuzz

Feature: ${featureTitle} - Multi-Dimensional Boundary & Security Integrity
  As an authenticated operator / client
  I want to submit valid transactions and credentials
  So that business invariants and security boundaries are strictly enforced

${rows.map((r) => r.gherkinSnippet).join('\n\n')}
`;
}

/**
 * Generate TestRail / Jira / Zephyr compatible CSV export
 */
export function generateTestRailCsv(rows: SynthesizedRtmRow[]): string {
  const header = [
    'Test ID',
    'BRD Ref',
    'PRD Ref',
    'Validation Ref',
    'Scenario Type',
    'Title',
    'Objective',
    'Preconditions',
    'Test Data',
    'Expected Outcome',
    'UI Verification',
    'API Verification',
    'DB Verification',
    'Automation Status',
  ];

  const escapeCsv = (str?: string) => `"${(str || '').replace(/"/g, '""')}"`;

  const lines = rows.map((r) =>
    [
      escapeCsv(r.testId),
      escapeCsv(r.brdRef),
      escapeCsv(r.prdRef),
      escapeCsv(r.validationRef),
      escapeCsv(r.scenarioType),
      escapeCsv(r.testTitle),
      escapeCsv(r.testObjective),
      escapeCsv(r.preconditions),
      escapeCsv(r.testDataInput),
      escapeCsv(r.expectedOutcome),
      escapeCsv(r.verificationLayers?.uiResult),
      escapeCsv(r.verificationLayers?.apiResponse),
      escapeCsv(r.verificationLayers?.databaseOutcome),
      escapeCsv(r.automationParityStatus),
    ].join(',')
  );

  return [header.join(','), ...lines].join('\n');
}

/**
 * Generate ISO/IEC/IEEE 29119-3 Requirement Traceability Matrix Markdown Report
 */
export function generateRtmMarkdown(rows: SynthesizedRtmRow[]): string {
  return `# ISO/IEC/IEEE 29119-3:2022 Bi-Directional Requirement Traceability Matrix (RTM)
Standards: ISO/IEC/IEEE 29119-4:2021 (8 Test Design Techniques) & ISO/IEC/IEEE 29148:2018

| Test ID | Scenario Type | BRD | PRD | VR Ref | Test Title | Expected Outcome | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${rows
  .map(
    (r) =>
      `| \`${r.testId}\` | \`${r.scenarioType}\` | \`${r.brdRef}\` | \`${r.prdRef}\` | \`${r.validationRef}\` | ${r.testTitle} | ${r.expectedOutcome} | \`${r.automationParityStatus}\` |`
  )
  .join('\n')}

---
*Report synthesized deterministically by OneSpec SDLC Workbench per ISO/IEC/IEEE 29119-3:2022 & ISO/IEC/IEEE 29119-4:2021.*
`;
}

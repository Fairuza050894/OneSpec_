/**
 * OneSpec SDLC Workbench - Enterprise Business Domain Logic Brain
 * Classifies active feature modules into 8 specialized enterprise business domains + universal fallback,
 * synthesizing 100% data-driven combinatorial E2E scenarios, domain invariants, and 8-12 step UAT scripts.
 */

import type {
  FeatureModuleSurface,
  TestScenarioItem,
  BrdMatrixRow,
  ValidationRuleContract,
  UatAcceptanceCriterion,
  DatabaseErdTable,
} from '@/types/sdlc';
import type { Iso29119Technique, ManualTestStep } from '@/types/rtm';
import {
  determineControlKind,
  getSampleValueForControl,
  type ControlKind,
} from '@/lib/controlClassifier';
import {
  getDomainPackById,
  interpolatePackTemplate,
  matchEnabledDomainPack,
  type DomainPackDefinition,
} from '@/domainPacks/registry';

export { determineControlKind, getSampleValueForControl, type ControlKind };

export interface DomainInferredInvariantItem {
  category: BrdMatrixRow['category'];
  statement: string;
  targetKpi: string;
  origin: 'TEMPLATE_HEURISTIC';
  domainPackId?: string;
  templateSourceLabel: string;
  controlKey?: string;
  occurrenceCount?: number;
}

export interface ControlInvariantCandidate {
  controlKind?: ControlKind | string;
  name: string;
  constraint: string;
  type?: string;
  role?: string;
  placeholder?: string;
  options?: string[];
  moduleName?: string;
}

export interface DeduplicatedControlInvariant {
  controlKey: string;
  controlKind: ControlKind;
  name: string;
  constraint: string;
  occurrenceCount: number;
  multiplierLabel: string;
  statement: string;
  sampleValid: string | number;
  sampleBoundary?: {
    belowMin: number | string;
    exactN: number | string;
    overLimit: number | string;
  };
}

/**
 * Deduplicates control invariants strictly by (controlKind, normalizedName, normalizedConstraint)
 * and annotates repeated invariants with an explicit ×N multiplier (e.g. ×2, ×4).
 */
export function deduplicateControlInvariants(
  controls: ReadonlyArray<ControlInvariantCandidate>
): DeduplicatedControlInvariant[] {
  const buckets = new Map<
    string,
    {
      controlKind: ControlKind;
      displayName: string;
      constraint: string;
      count: number;
      firstSpec: ControlInvariantCandidate;
    }
  >();

  for (const item of controls) {
    const resolvedKind =
      item.controlKind &&
      [
        'PAGINATION_LIMIT',
        'SEARCHBOX',
        'DATE_PICKER',
        'NUMBER_SPINBUTTON',
        'SELECT_COMBOBOX',
        'PASSWORD_INPUT',
        'EMAIL_INPUT',
        'CHECKBOX_RADIO',
        'TEXT_INPUT',
      ].includes(String(item.controlKind))
        ? (item.controlKind as ControlKind)
        : determineControlKind({
            name: item.name,
            type: item.type,
            role: item.role,
            placeholder: item.placeholder,
            options: item.options,
          });

    const normName = (item.name || 'control').trim().toLowerCase().replace(/\s+/g, '_');
    const normConstraint = (item.constraint || 'default').trim();
    const key = `${resolvedKind}::${normName}::${normConstraint.toLowerCase()}`;

    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, {
        controlKind: resolvedKind,
        displayName: (item.name || 'control').trim(),
        constraint: normConstraint,
        count: 1,
        firstSpec: item,
      });
    }
  }

  return Array.from(buckets.entries()).map(([controlKey, b]) => {
    const multiplierLabel = b.count > 1 ? `×${b.count}` : '';
    const sample = getSampleValueForControl({
      name: b.displayName,
      type: b.firstSpec.type,
      role: b.firstSpec.role,
      placeholder: b.firstSpec.placeholder,
      options: b.firstSpec.options,
    });
    const badge = multiplierLabel ? ` ${multiplierLabel}` : '';
    const statement = `[KONTROL ${b.controlKind}${badge}] "${b.displayName}" wajib memenuhi kendala (${b.constraint}); nilai sampel sah: ${JSON.stringify(sample.valid)}.`;

    return {
      controlKey,
      controlKind: b.controlKind,
      name: b.displayName,
      constraint: b.constraint,
      occurrenceCount: b.count,
      multiplierLabel,
      statement,
      sampleValid: sample.valid,
      sampleBoundary: sample.boundary
        ? {
            belowMin: sample.boundary.belowMin,
            exactN: sample.boundary.exactN,
            overLimit: sample.boundary.overLimit,
          }
        : undefined,
    };
  });
}

export type BusinessDomainPattern =
  | 'LOGISTICS_COMMERCIAL_PRICING'
  | 'FINANCE_INVOICING_BILLING'
  | 'WAREHOUSE_INVENTORY_WMS'
  | 'PROCUREMENT_VENDOR_PO'
  | 'HRIS_ATTENDANCE_PAYROLL'
  | 'APPROVAL_WORKFLOW_TICKETING'
  | 'OPERATIONAL_FLEET_TRACKING'
  | 'AUTHENTICATION_RBAC_GATE'
  | 'ENTERPRISE_CRUD_WORKFLOW';

export interface DomainScenarioBlueprint {
  category: TestScenarioItem['category'];
  scenarioTitle: string;
  scenarioDesc: string;
  scenarioType: Iso29119Technique;
  testTitle: string;
  testObjective: string;
  testData: Record<string, unknown>;
  expectedOutcome: string;
  actualObservedResult: string;
  executionVerdict: 'PASSED' | 'FAILED' | 'WARNING' | 'NOT_RUN';
  manualSteps: ManualTestStep[];
  domSelector?: string;
  httpStatus?: number;
}

export interface SyntheticDataFactoryBundle {
  moduleId: string;
  moduleName: string;
  validProductionDataset: Record<string, string | number | boolean>;
  boundary3PointDataset: {
    belowMinOrNMinus1: Record<string, string | number>;
    exactBoundaryN: Record<string, string | number>;
    overLimitNPlus1: Record<string, string | number>;
  };
  negativeAndInjectionDataset: Record<string, string | number | null>;
  csvReadyRows: string;
}

export interface DomainIntelligenceReport {
  syntheticTestDataFactory?: SyntheticDataFactoryBundle;
  domainPattern: BusinessDomainPattern;
  domainLabel: string;
  domainSummaryId: string;
  domainSummaryEn: string;
  inferredBusinessInvariants: DomainInferredInvariantItem[];
  deepTestScenarios: DomainScenarioBlueprint[];
  enterpriseUatSteps: string[];
  businessAcceptanceCriteria: UatAcceptanceCriterion[];
}

export class DomainLogicBrainService {
  private static instance: DomainLogicBrainService;

  private constructor() {}

  public static getInstance(): DomainLogicBrainService {
    if (!DomainLogicBrainService.instance) {
      DomainLogicBrainService.instance = new DomainLogicBrainService();
    }
    return DomainLogicBrainService.instance;
  }

  /**
   * Classifies a module surface into a generic workflow pattern or an explicitly opted-in
   * specialized domain pack from `src/domainPacks/*.json` (disabled by default).
   */
  public classifyDomain(
    mod: FeatureModuleSurface,
    options?: { enabledDomainPacks?: string[] }
  ): BusinessDomainPattern {
    const corpus = [
      mod.moduleName,
      mod.routePath,
      mod.pageHeading,
      ...(mod.tableColumns || []),
      ...(mod.toolbarButtons || []),
      ...(mod.subTabsCatalog || []).map((t) => `${t.tabName} ${t.columnsOrCards.join(' ')}`),
      ...(mod.cardItems || []).map((c) => `${c.title} ${c.badges.join(' ')} ${c.metadata.join(' ')}`),
      ...(mod.screenControlsCatalog || []).map((sc) => `${sc.controlName} ${sc.availableOptionsOrSample}`),
      ...(mod.triggeredApis || []).map((a) => a.path),
    ]
      .join(' ')
      .toLowerCase();

    // *** PRIORITY LOGIN GATE DETECTION ***
    const hasPasswordInput = (mod.formsAndModals || []).some((fm) =>
      (fm.inputs || []).some((inp) => inp.type === 'password' || /sandi|password|passcode/i.test(`${inp.name} ${inp.labelText || ''} ${inp.placeholder || ''}`))
    );
    if (
      (hasPasswordInput || /\/login|signin|sign-in|authentication|autentikasi|masuk/i.test(`${mod.routePath} ${mod.moduleName} ${mod.pageHeading}`)) &&
      !mod.hasDataTable
    ) {
      return 'AUTHENTICATION_RBAC_GATE';
    }

    // Opt-in specialized domain packs (disabled by default unless listed in enabledDomainPacks)
    const matchedPack = matchEnabledDomainPack(corpus, options?.enabledDomainPacks);
    if (matchedPack) {
      return matchedPack.id;
    }

    if (
      /login|masuk|sandi|password|oauth2|token|auth|session|signin|sign-in/.test(corpus) &&
      !mod.hasDataTable
    ) {
      return 'AUTHENTICATION_RBAC_GATE';
    }

    return 'ENTERPRISE_CRUD_WORKFLOW';
  }

  private getDomainMetadata(pattern: BusinessDomainPattern): {
    label: string;
    summaryId: string;
    summaryEn: string;
  } {
    if (pattern === 'AUTHENTICATION_RBAC_GATE') {
      return {
        label: 'Authentication, Session & RBAC Security Gate',
        summaryId: 'Gerbang autentikasi pengguna, validasi kredensial/token sesi, dan isolasi otorisasi berbasis peran.',
        summaryEn: 'User authentication gateway, credential validation, session token issuance, and RBAC boundary enforcement.',
      };
    }
    const specializedPack = getDomainPackById(pattern);
    if (specializedPack) {
      return {
        label: specializedPack.label,
        summaryId: specializedPack.summaryId,
        summaryEn: specializedPack.summaryEn,
      };
    }
    return {
      label: 'Enterprise Data & Transaction Workflow',
      summaryId: 'Pengelolaan master data dan transaksi operasional terstruktur dengan pencarian, filter, dan validasi bisnis.',
      summaryEn: 'Structured enterprise data management with search, filtering, and transaction integrity rules.',
    };
  }

  private extractDataDrivenFilterPairs(mod: FeatureModuleSurface): Array<{ name: string; options: string[] }> {
    const pairs: Array<{ name: string; options: string[] }> = [];
    for (const ctrl of mod.screenControlsCatalog || []) {
      if (ctrl.controlType === 'FILTER_CONTROL' && !ctrl.availableOptionsOrSample.startsWith('Membuka/menerapkan')) {
        const rawOpts = (ctrl.availableOptionsOrSample || '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && !/^(semua|all|select|pilih|filter|membuka|-)/i.test(s));
        if (rawOpts.length > 0) {
          pairs.push({ name: ctrl.controlName, options: rawOpts.slice(0, 25) });
        } else {
          pairs.push({ name: ctrl.controlName, options: [] });
        }
      }
    }
    return pairs;
  }

  public inferDomainIntelligence(
    mod: FeatureModuleSurface,
    context?: {
      appName?: string;
      targetUrl?: string;
      validationRules?: ValidationRuleContract[];
      databaseTables?: DatabaseErdTable[];
      enabledDomainPacks?: string[];
    }
  ): DomainIntelligenceReport {
    const pattern = this.classifyDomain(mod, { enabledDomainPacks: context?.enabledDomainPacks });
    const meta = this.getDomainMetadata(pattern);
    const appName = context?.appName || 'Enterprise Application';
    const targetUrl = context?.targetUrl || mod.fullUrl || 'http://localhost:3000/';
    const primaryApi = (mod.triggeredApis || [])[0] || {
      method: 'GET',
      path: mod.routePath || '/',
      status: 0,
      latencyMs: 0,
    };
    const apiLabel = `${primaryApi.method} ${primaryApi.path}`;
    const anomalies = mod.observedAnomalies || [];
    const httpErr = anomalies.find((a) => a.type === 'HTTP_ERROR' || a.type === 'EMPTY_TABLE_ERROR');
    const consoleErr = anomalies.find((a) => a.type === 'CONSOLE_ERROR');
    const slowAnomaly = anomalies.find((a) => a.type === 'SLOW_RESPONSE');
    const valAnomaly = anomalies.find((a) => a.type === 'MISSING_VALIDATION');

    // 100% Data-Driven Sub-Tabs, Cards & Scraped Table Samples
    const subTabs = mod.subTabsCatalog && mod.subTabsCatalog.length > 0 ? mod.subTabsCatalog : [];
    const cardSamples = mod.cardItems && mod.cardItems.length > 0 ? mod.cardItems : [];
    const scrapedRows = mod.sampleRows && mod.sampleRows.length > 0 ? mod.sampleRows : [];

    // Find best primary data-driven item label (never leak BOGOR -> TANJUNG PRIOK to Finance/WMS/etc.)
    const routeCardFromData =
      subTabs.flatMap((t) => t.columnsOrCards).find((c) => /->|→/.test(c)) ||
      cardSamples.find((c) => /->|→/.test(c.title))?.title;

    const firstScrapedCell = scrapedRows[0]?.find((cell) => cell.trim().length > 1) || mod.sampleRowData?.find((s) => s.trim().length > 1);
    const secondScrapedCell = scrapedRows[1]?.find((cell) => cell.trim().length > 1) || mod.sampleRowData?.[1];

    const firstItemTitle =
      (pattern === 'LOGISTICS_COMMERCIAL_PRICING' ? routeCardFromData : undefined) ||
      cardSamples[0]?.title ||
      firstScrapedCell ||
      mod.pageHeading ||
      mod.moduleName;
    const secondItemTitle =
      cardSamples.find((c) => c.title !== firstItemTitle)?.title ||
      secondScrapedCell ||
      mod.tableColumns[0] ||
      firstItemTitle;

    const searchQueryToken =
      pattern === 'LOGISTICS_COMMERCIAL_PRICING' && /->|→/.test(firstItemTitle)
        ? firstItemTitle.split(/->|→/)[0]?.trim() || firstItemTitle
        : firstItemTitle.split(/\s+/).slice(0, 2).join(' ') || firstItemTitle;

    const firstItemBadges = cardSamples[0]?.badges || [];
    const primaryActionBtn =
      mod.toolbarButtons?.find((b) => /tambah|create|add|baru|new|buat|submit|\+/i.test(b)) ||
      mod.formsAndModals[0]?.triggerButtonText ||
      mod.toolbarButtons?.[0] ||
      'Create / Action';

    const controlsList = mod.screenControlsCatalog || [];
    const filterPairs = this.extractDataDrivenFilterPairs(mod);
    const filterNames = controlsList
      .filter((c) => c.controlType === 'FILTER_CONTROL' || c.controlType === 'SEARCH_INPUT')
      .map((c) => c.controlName);
    const modInputs = mod.formsAndModals.flatMap((f) => f.inputs);
    const firstForm = mod.formsAndModals[0];

    const scenarios: DomainScenarioBlueprint[] = [];
    const pushSc = (s: DomainScenarioBlueprint) => scenarios.push(s);
    const viewFailed = Boolean(httpErr || consoleErr);
    const isLoginModule = pattern === 'AUTHENTICATION_RBAC_GATE';

    if (isLoginModule) {
      // *** T-17 / F-25: Dedicated Authentication RBAC Gate Scenarios (ZERO search/filter leakage) ***
      // 1. Initial Render & Form Integrity
      pushSc({
        category: 'DOMAIN_MUTATION_RULES',
        scenarioTitle: `[AUTH - RENDER] Verifikasi kelengkapan form autentikasi dan kontrol masuk "${mod.moduleName}"`,
        scenarioDesc: `Memastikan halaman login (${mod.routePath}) merender kolom kredensial (Username, Password), tombol Masuk, dan status HTTP 200 tanpa kebocoran sesi.`,
        scenarioType: 'POSITIVE',
        testTitle: `[${mod.moduleName}] Login Form Initial Render & Control Integrity`,
        testObjective: `Verify login view displays username, password inputs and action button cleanly with HTTP 200.`,
        testData: { route: mod.routePath },
        expectedOutcome: `Halaman login tampil utuh dengan kolom username dan password siap menerima input.`,
        actualObservedResult: viewFailed ? `ANOMALY: ${httpErr?.actualBehavior || consoleErr?.actualBehavior}` : `NOT_RUN: form login terdeteksi (${mod.moduleName}); belum ada bukti eksekusi render/login.`,
        executionVerdict: viewFailed ? 'FAILED' : 'NOT_RUN',
        manualSteps: [
          { stepNumber: 1, action: `Buka ${targetUrl} (${mod.routePath}) dalam kondisi belum terautentikasi.`, expectedResult: `Form login tampil lengkap.` },
          { stepNumber: 2, action: `Pastikan field Username dan Password dapat menerima input.`, expectedResult: `Input responsif.` },
        ],
      });

      // 2. Valid Login (Positive)
      pushSc({
        category: 'DOMAIN_MUTATION_RULES',
        scenarioTitle: `[AUTH - POSITIVE] Autentikasi berhasil dengan kredensial sah & penerbitan token sesi/cookie`,
        scenarioDesc: `Memastikan operator dapat login dengan username/password yang valid dan diarahkan ke dashboard dengan HTTP 200/302.`,
        scenarioType: 'POSITIVE',
        testTitle: `[${mod.moduleName}] Valid Credentials Authentication & Session Establishment`,
        testObjective: `Verify authenticating with valid credentials returns HTTP 200/302 and sets secure session token.`,
        testData: { username: 'valid_operator', password: '***REDACTED_VALID_CRED***' },
        expectedOutcome: `Login berhasil (HTTP 200/302), token sesi diterbitkan, dan pengguna diarahkan ke workspace.`,
        actualObservedResult: `NOT_RUN: kredensial sah belum diuji; tidak ada bukti sesi/token runtime.`,
        executionVerdict: 'NOT_RUN',
        httpStatus: 200,
        manualSteps: [
          { stepNumber: 1, action: `Buka halaman masuk "${mod.moduleName}" (${mod.routePath}).`, expectedResult: `Form kredensial tampil.` },
          { stepNumber: 2, action: `Masukkan username dan password sah, lalu klik Masuk.`, expectedResult: `Login berhasil dan dialihkan ke dashboard.` },
        ],
      });

      // 3. Invalid Credentials (Negative)
      pushSc({
        category: 'DOMAIN_MUTATION_RULES',
        scenarioTitle: `[AUTH - NEGATIVE] Penolakan kredensial tidak valid tanpa kebocoran status akun`,
        scenarioDesc: `Memastikan percobaan login dengan password salah ditolak HTTP 401 tanpa menyimpan sesi atau membocorkan user enumeration.`,
        scenarioType: 'NEGATIVE_INPUT',
        testTitle: `[${mod.moduleName}] Reject Invalid Credentials`,
        testObjective: `Verify authentication gate rejects invalid credentials with HTTP 401 and zero session token.`,
        testData: { username: 'operator', password: '***REDACTED_INVALID_CRED***' },
        expectedOutcome: `Sistem menampilkan pesan galat kredensial umum dan menolak akses (HTTP 401).`,
        actualObservedResult: `NOT_RUN: penolakan kredensial salah belum diuji; tidak ada bukti respons HTTP 401.`,
        executionVerdict: 'NOT_RUN',
        httpStatus: 401,
        manualSteps: [
          { stepNumber: 1, action: `Buka halaman masuk "${mod.moduleName}".`, expectedResult: `Form login tampil.` },
          { stepNumber: 2, action: `Masukkan username sah dengan password salah, lalu klik Masuk.`, expectedResult: `Pesan error kredensial muncul (HTTP 401).` },
        ],
      });

      // 4. Empty Mandatory Fields (Negative)
      pushSc({
        category: 'DOMAIN_MUTATION_RULES',
        scenarioTitle: `[AUTH - VALIDATION] Penolakan pengosongan kolom Username atau Password wajib`,
        scenarioDesc: `Memastikan form login menolak pengiriman saat username atau password kosong sebelum memicu request backend.`,
        scenarioType: 'NEGATIVE_INPUT',
        testTitle: `[${mod.moduleName}] Reject Empty Mandatory Login Fields`,
        testObjective: `Verify submitting empty username or password triggers client/server validation error.`,
        testData: { username: '', password: '' },
        expectedOutcome: `Sistem menampilkan peringatan kolom wajib diisi dan mencegah pengiriman request kosong.`,
        actualObservedResult: `NOT_RUN: validasi field wajib login belum diuji; atribut form bukan bukti eksekusi.`,
        executionVerdict: 'NOT_RUN',
        httpStatus: 422,
        manualSteps: [
          { stepNumber: 1, action: `Buka halaman masuk "${mod.moduleName}".`, expectedResult: `Form login tampil.` },
          { stepNumber: 2, action: `Kosongkan username dan password lalu klik tombol Masuk.`, expectedResult: `Peringatan validasi field wajib tampil.` },
        ],
      });

      // 5. Rate Limiting & Brute-Force Lockout (Security)
      pushSc({
        category: 'DOMAIN_MUTATION_RULES',
        scenarioTitle: `[AUTH - RATE LIMIT] Pembatasan percobaan login berulang (proteksi brute-force & credential stuffing)`,
        scenarioDesc: `Memastikan kegagalan login berulang (≥ 5x percobaan) memicu rate limit HTTP 429 atau penguncian sementara akun.`,
        scenarioType: 'SECURITY_INJECTION',
        testTitle: `[${mod.moduleName}] Rate Limiting & Brute-Force Lockout Defense`,
        testObjective: `Verify consecutive failed sign-in attempts trigger rate limit (HTTP 429) or temporary lockout.`,
        testData: { username: 'test_user', repeatedAttempts: 5, password: '***REDACTED_RETRY_CRED***' },
        expectedOutcome: `Sistem merespons HTTP 429 Too Many Requests atau mengunci sementara percobaan login.`,
        actualObservedResult: `NOT_RUN: proteksi rate limit/brute-force belum diuji; tidak ada bukti respons HTTP 429.`,
        executionVerdict: 'NOT_RUN',
        httpStatus: 429,
        manualSteps: [
          { stepNumber: 1, action: `Kirim percobaan login gagal berulang kali dalam jendela waktu singkat.`, expectedResult: `Sistem membatasi percobaan (HTTP 429).` },
          { stepNumber: 2, action: `Verifikasi pesan proteksi brute-force tampil.`, expectedResult: `Akses dibatasi sementara.` },
        ],
      });

      // 6. Optional Authorization Dropdown Context (if present on login surface)
      const loginSelects = modInputs.filter(
        (i) => i.type === 'select' || /role|peran|akses|access|tenant|perusahaan|cabang|branch|unit|organisasi|domain|tipe|user_type/i.test(`${i.labelText || ''} ${i.name} ${i.placeholder || ''}`)
      );
      if (loginSelects.length > 0) {
        const selectNames = loginSelects.map((s) => s.labelText || s.name).join(', ');
        pushSc({
          category: 'DOMAIN_MUTATION_RULES',
          scenarioTitle: `[AUTH DROPDOWN - POSITIVE] Validasi pemilihan opsi otorisasi login (${selectNames}) & redirect sesuai hak akses`,
          scenarioDesc: `Memastikan pemilihan nilai valid pada dropdown otorisasi login (${selectNames}) menerbitkan token sesi sesuai cakupan role/tenant/cabang.`,
          scenarioType: 'POSITIVE',
          testTitle: `[${mod.moduleName}] Valid Login Authorization Dropdown Selection (${selectNames})`,
          testObjective: `Verify selecting a valid authorization context in (${selectNames}) routes operator to authorized workspace.`,
          testData: { username: 'valid_operator', password: '***', authorizationContext: loginSelects[0]?.placeholder || 'AUTHORIZED_UNIT' },
          expectedOutcome: `Login berhasil (HTTP 200) dan sesi terikat pada konteks otorisasi (${selectNames}) yang dipilih.`,
          actualObservedResult: `NOT_RUN: dropdown otorisasi (${selectNames}) terdeteksi di DOM; pemilihan opsi dan login belum diuji.`,
          executionVerdict: 'NOT_RUN',
          httpStatus: 200,
          manualSteps: [
            { stepNumber: 1, action: `Buka halaman login "${mod.moduleName}" dan isi User ID serta Password valid.`, expectedResult: `Kredensial terisi.` },
            { stepNumber: 2, action: `Pilih opsi yang sesuai pada dropdown "${selectNames}" lalu klik Masuk.`, expectedResult: `Berhasil masuk ke modul sesuai role/tenant.` },
          ],
        });
        pushSc({
          category: 'DOMAIN_MUTATION_RULES',
          scenarioTitle: `[AUTH DROPDOWN - NEGATIVE] Penolakan login saat dropdown otorisasi (${selectNames}) dikosongkan atau tidak sesuai hak akses akun`,
          scenarioDesc: `Memastikan sistem menolak autentikasi (HTTP 403/422) apabila pengguna tidak memilih dropdown (${selectNames}) atau memilih unit yang tidak terdaftar pada akunnya.`,
          scenarioType: 'NEGATIVE_INPUT',
          testTitle: `[${mod.moduleName}] Reject Missing or Unauthorized Login Dropdown Context (${selectNames})`,
          testObjective: `Verify sign-in is rejected with HTTP 403/422 when login dropdown (${selectNames}) is unselected or mismatched.`,
          testData: { username: 'valid_operator', password: '***', authorizationContext: 'UNAUTHORIZED_TENANT_OR_EMPTY' },
          expectedOutcome: `Sistem menolak login dengan pesan validasi otorisasi eksplisit (HTTP 403/422) tanpa menerbitkan token.`,
          actualObservedResult: `NOT_RUN: guard dropdown otorisasi (${selectNames}) belum diuji; tidak ada bukti respons HTTP 403/422.`,
          executionVerdict: 'NOT_RUN',
          httpStatus: 403,
          manualSteps: [
            { stepNumber: 1, action: `Masukkan User ID & Password namun kosongkan dropdown "${selectNames}".`, expectedResult: `Form siap diuji.` },
            { stepNumber: 2, action: `Klik tombol Masuk.`, expectedResult: `Akses ditolak aman (HTTP 403/422).` },
          ],
        });
      }
    } else {
      // *** NON-LOGIN MODULE SCENARIOS ***
      pushSc({
        category: 'MULTI_TAB_INTEGRITY',
        scenarioTitle: `[${meta.label.split(' ')[0].replace(/[^A-Z0-9]/gi, '').toUpperCase()} INTEGRITY] Verifikasi muat halaman, struktur kartu/tabel, dan data aktual "${mod.moduleName}"`,
        scenarioDesc: `Memastikan ${mod.routePath} merender ${
          cardSamples.length > 0
            ? `kartu data (${firstItemTitle}${firstItemBadges.length ? ` [${firstItemBadges.join(', ')}]` : ''})`
            : `kolom tabel [${mod.tableColumns.join(', ') || mod.moduleName}] dengan sampel "${firstItemTitle}"`
        } serta status HTTP 200.`,
        scenarioType: 'POSITIVE',
        testTitle: `[${mod.moduleName}] Initial Render & Scraped Record Integrity ("${firstItemTitle}")`,
        testObjective: `Verify "${mod.moduleName}" renders scraped records/columns cleanly without JS or HTTP errors.`,
        testData: { route: mod.routePath, firstItem: firstItemTitle, secondItem: secondItemTitle, columns: mod.tableColumns, badges: firstItemBadges },
        expectedOutcome: `Halaman "${mod.pageHeading}" menampilkan "${firstItemTitle}" beserta struktur kolom/kartu lengkap dengan HTTP 200.`,
        actualObservedResult: viewFailed
          ? `ANOMALY: ${httpErr?.actualBehavior || consoleErr?.actualBehavior}`
          : `NOT_RUN: struktur "${mod.pageHeading}" terdeteksi (${cardSamples.length > 0 ? `${cardSamples.length} kartu: ${firstItemTitle}` : `${mod.tableColumns.length} kolom, sampel: ${firstItemTitle}`}); ${apiLabel} ${primaryApi.status > 0 ? `HTTP ${primaryApi.status} (${primaryApi.latencyMs}ms)` : 'status NOT_OBSERVED'}. Interaksi belum dieksekusi.`,
        executionVerdict: viewFailed ? 'FAILED' : slowAnomaly ? 'WARNING' : 'NOT_RUN',
        manualSteps: [
          { stepNumber: 1, action: `Login ke ${appName} dan buka menu "${mod.moduleName}" (${mod.routePath}).`, expectedResult: `Halaman "${mod.pageHeading}" tampil penuh.` },
          { stepNumber: 2, action: `Verifikasi data utama ("${firstItemTitle}") dan atribut/kolom [${mod.tableColumns.slice(0, 4).join(', ') || firstItemBadges.join(', ') || 'utama'}].`, expectedResult: `Data tampil utuh dan akurat.` },
          { stepNumber: 3, action: `Pantau respons jaringan ${apiLabel}.`, expectedResult: `HTTP 200 OK (< 1500ms) tanpa console error.` },
        ],
      });

      if (subTabs.length > 0) {
        subTabs.forEach((tab, tIdx) => {
          const tabSample = tab.columnsOrCards.slice(0, 3).join(', ') || firstItemTitle;
          pushSc({
            category: 'MULTI_TAB_INTEGRITY',
            scenarioTitle: `[SUB-TAB #${tIdx + 1}] Verifikasi konten dan kontrol khusus pada sub-tab "${tab.tabName}"`,
            scenarioDesc: `Berpindah ke sub-tab "${tab.tabName}" dan memastikan data (${tabSample}) serta tombol aksi tampil konsisten.`,
            scenarioType: 'STATE_TRANSITION',
            testTitle: `[${mod.moduleName}] Sub-Tab "${tab.tabName}" Switch & Data Consistency`,
            testObjective: `Verify switching to sub-tab "${tab.tabName}" renders isolated records cleanly.`,
            testData: { subTab: tab.tabName, items: tab.columnsOrCards.slice(0, 5), actions: tab.actionButtons },
            expectedOutcome: `Sub-tab "${tab.tabName}" aktif dan menampilkan ${tabSample} tanpa error.`,
            actualObservedResult: consoleErr
              ? `Error saat transisi tab: ${consoleErr.actualBehavior}`
              : `NOT_RUN: sub-tab "${tab.tabName}" terdeteksi (${tab.columnsOrCards.length} elemen data); perpindahan tab belum diuji.`,
            executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
            domSelector: `[role="tab"]:has-text("${tab.tabName}")`,
            manualSteps: [
              { stepNumber: 1, action: `Buka "${mod.moduleName}" lalu klik tab "${tab.tabName}".`, expectedResult: `Tab "${tab.tabName}" menjadi aktif.` },
              { stepNumber: 2, action: `Periksa daftar/kolom pada tab "${tab.tabName}" (${tabSample}).`, expectedResult: `Data tampil akurat.` },
              { stepNumber: 3, action: `Verifikasi kontrol aksi [${tab.actionButtons.slice(0, 2).join(', ') || primaryActionBtn}].`, expectedResult: `Kontrol responsif.` },
            ],
          });
        });
      } else {
        pushSc({
          category: 'MULTI_TAB_INTEGRITY',
          scenarioTitle: `[LAYOUT & RESPONSIVE] Verifikasi kestabilan tampilan dan kolom "${mod.moduleName}" pada viewport 1280px & 1568px`,
          scenarioDesc: `Memastikan seluruh header kolom [${mod.tableColumns.slice(0, 5).join(', ') || mod.moduleName}] dan tombol toolbar tidak terpotong.`,
          scenarioType: 'STATE_TRANSITION',
          testTitle: `[${mod.moduleName}] Viewport & Table/Card Structural Integrity`,
          testObjective: `Verify layout columns and toolbar controls render without horizontal clipping.`,
          testData: { route: mod.routePath, columns: mod.tableColumns },
          expectedOutcome: `Seluruh kolom dan kontrol tetap terbaca utuh tanpa overlap.`,
          actualObservedResult: `NOT_RUN: struktur "${mod.moduleName}" terdeteksi (${mod.tableColumns.length || cardSamples.length || 1} elemen); stabilitas viewport belum diukur.`,
          executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
          manualSteps: [
            { stepNumber: 1, action: `Buka "${mod.moduleName}" pada resolusi desktop standar.`, expectedResult: `Semua kolom/kartu tampil rapi.` },
            { stepNumber: 2, action: `Periksa tidak ada teks terpotong atau overflow horizontal.`, expectedResult: `Layout bersih.` },
          ],
        });
      }

      // =====================================================================
      // CATEGORY 2: SEARCH & FILTER (T-17: ONLY IF ROLE=SEARCHBOX OR TYPE=SEARCH OR FILTER DETECTED)
      // =====================================================================
      const hasSearchBox =
        (mod.searchFilterSelectors && mod.searchFilterSelectors.length > 0 &&
         mod.searchFilterSelectors.some((s) => /search|cari/i.test(s))) ||
        modInputs.some((i) =>
          i.type === 'search' ||
          i.role === 'searchbox' ||
          /searchbox/i.test(i.role || '') ||
          i.controlKind === 'SEARCHBOX' ||
          /^(search|cari|keyword|q)$/i.test(i.name) ||
          /cari\s+fitur|cari\s+data|search/i.test(i.placeholder || '')
        ) ||
        (mod.screenControlsCatalog || []).some((c) => c.controlType === 'SEARCH_INPUT');

      if (hasSearchBox) {
        pushSc({
          category: 'FILTER_COMBINATION_MATRIX',
          scenarioTitle: `[DATA-DRIVEN SEARCH] Pencarian data spesifik menggunakan kueri aktual "${searchQueryToken}"`,
          scenarioDesc: `Menguji input pencarian (${filterNames[0] || 'Search Bar'}) memakai nilai yang benar-benar ada di layar ("${searchQueryToken}").`,
          scenarioType: 'POSITIVE',
          testTitle: `[${mod.moduleName}] Exact Data-Driven Search ("${searchQueryToken}")`,
          testObjective: `Verify search box narrows visible rows/cards accurately to "${searchQueryToken}".`,
          testData: { keyword: searchQueryToken, searchField: filterNames[0] || 'Search' },
          expectedOutcome: `Layar menyaring data sehingga item "${firstItemTitle}" tampil sesuai kueri.`,
          actualObservedResult: `NOT_RUN: kontrol pencarian terdeteksi; probe pencarian "${searchQueryToken}" belum dijalankan.`,
          executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
          domSelector: mod.searchFilterSelectors[0] || 'input[type="search"], input[placeholder*="cari" i], input[placeholder*="search" i]',
          manualSteps: [
            { stepNumber: 1, action: `Ketik "${searchQueryToken}" pada kolom pencarian "${filterNames[0] || 'Pencarian'}".`, expectedResult: `Daftar tersaring otomatis.` },
            { stepNumber: 2, action: `Pastikan item "${firstItemTitle}" muncul pada hasil.`, expectedResult: `Data cocok dengan kueri.` },
          ],
        });

        pushSc({
          category: 'NEGATIVE_EMPTY_SEARCH',
          scenarioTitle: `[NEGATIVE - EMPTY SEARCH] Penanganan pencarian tanpa hasil ("__INVALID_QUERY_999__")`,
          scenarioDesc: `Memastikan pencarian tidak cocok menampilkan empty-state yang rapi tanpa crash atau blank screen.`,
          scenarioType: 'NEGATIVE_INPUT',
          testTitle: `[${mod.moduleName}] Non-Matching Search Empty State`,
          testObjective: `Verify non-matching query renders graceful empty state without JS errors.`,
          testData: { keyword: '__INVALID_QUERY_999__' },
          expectedOutcome: `Menampilkan pesan "Data tidak ditemukan" / 0 baris tanpa error console.`,
          actualObservedResult: `NOT_RUN: skenario empty-state belum dijalankan; tidak ada bukti runtime 0 exception.`,
          executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
          domSelector: mod.searchFilterSelectors[0] || 'input[type="search"]',
          manualSteps: [
            { stepNumber: 1, action: `Masukkan string acak "__INVALID_QUERY_999__" ke kolom pencarian.`, expectedResult: `0 item tampil dengan empty-state yang jelas.` },
          ],
        });
      }

      if (filterPairs.length >= 2) {
        const f1 = filterPairs[0];
        const f2 = filterPairs[1];
        const v1 = f1.options[0] || firstItemBadges[0] || 'Opsi #1';
        const v2 = f2.options[0] || firstItemBadges[1] || 'Opsi #2';
        pushSc({
          category: 'FILTER_COMBINATION_MATRIX',
          scenarioTitle: `[PAIRWISE FILTER #1] Kombinasi "${f1.name}" ("${v1}") + "${f2.name}" ("${v2}")`,
          scenarioDesc: `Menguji irisan logika AND antara dua filter utama yang terdeteksi di DOM dengan nilai aktual ("${v1}" & "${v2}").`,
          scenarioType: 'POSITIVE',
          testTitle: `[${mod.moduleName}] Pairwise Filter ("${f1.name}=${v1}" + "${f2.name}=${v2}")`,
          testObjective: `Verify pairwise filter intersection returns only records matching both predicates.`,
          testData: { [f1.name]: v1, [f2.name]: v2 },
          expectedOutcome: `Hanya data yang memenuhi "${v1}" sekaligus "${v2}" tampil di daftar.`,
          actualObservedResult: `NOT_RUN: opsi filter "${f1.name}" & "${f2.name}" terdeteksi di DOM (${f1.options.length + f2.options.length} opsi); kombinasi belum dijalankan.`,
          executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
          domSelector: mod.searchFilterSelectors[1] || 'select',
          manualSteps: [
            { stepNumber: 1, action: `Pilih "${v1}" pada "${f1.name}".`, expectedResult: `Filter pertama aktif.` },
            { stepNumber: 2, action: `Pilih "${v2}" pada "${f2.name}".`, expectedResult: `Hasil tersaring berdasarkan irisan kedua kriteria.` },
          ],
        });
      } else if (filterPairs.length === 1) {
        const f1 = filterPairs[0];
        const v1 = f1.options[0] || firstItemBadges[0] || 'Opsi Aktif';
        pushSc({
          category: 'FILTER_COMBINATION_MATRIX',
          scenarioTitle: `[FILTER DROPDOWN] Penyaringan data melalui "${f1.name}" dengan nilai "${v1}"`,
          scenarioDesc: `Menguji perubahan filter dropdown "${f1.name}" pada daftar "${mod.moduleName}".`,
          scenarioType: 'POSITIVE',
          testTitle: `[${mod.moduleName}] Single Filter Validation ("${f1.name}=${v1}")`,
          testObjective: `Verify selecting "${v1}" in "${f1.name}" filters records cleanly.`,
          testData: { [f1.name]: v1 },
          expectedOutcome: `Daftar menampilkan item dengan atribut "${v1}".`,
          actualObservedResult: `NOT_RUN: opsi filter "${f1.name}" terdeteksi di DOM; interaksi filter belum dijalankan.`,
          executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
          domSelector: mod.searchFilterSelectors[1] || 'select',
          manualSteps: [
            { stepNumber: 1, action: `Buka dropdown "${f1.name}" dan pilih "${v1}".`, expectedResult: `Data tersaring.` },
          ],
        });
      }

      if (filterPairs.length > 0) {
        pushSc({
          category: 'FILTER_COMBINATION_MATRIX',
          scenarioTitle: `[FILTER RESET] Mengembalikan seluruh daftar "${mod.moduleName}" setelah kriteria dibersihkan`,
          scenarioDesc: `Memastikan pengosongan kolom pencarian / tombol Reset memulihkan dataset awal secara utuh.`,
          scenarioType: 'STATE_TRANSITION',
          testTitle: `[${mod.moduleName}] Filter Reset State Restoration`,
          testObjective: `Verify clearing search/filters restores complete baseline dataset.`,
          testData: { action: 'RESET_FILTERS' },
          expectedOutcome: `Seluruh data awal tampil kembali lengkap.`,
          actualObservedResult: `NOT_RUN: tombol reset filter belum diuji; pemulihan dataset belum diverifikasi.`,
          executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
          manualSteps: [
            { stepNumber: 1, action: `Terapkan kriteria filter sehingga jumlah item berkurang.`, expectedResult: `Item tersaring.` },
            { stepNumber: 2, action: `Klik Reset Filter atau hapus teks pencarian.`, expectedResult: `Jumlah item kembali penuh.` },
          ],
        });
      }

      // =====================================================================
      // CATEGORY 3: DETAIL WORKFLOW & DOMAIN-SPECIFIC INVARIANTS (8 DOMAINS)
      // =====================================================================
      pushSc({
        category: 'CARD_DETAIL_WORKFLOW',
        scenarioTitle: `[DETAIL & INSPEKSI] Membuka rincian item "${firstItemTitle}" & memverifikasi kelengkapan atribut`,
        scenarioDesc: `Menguji klik kartu/baris "${firstItemTitle}" untuk memastikan detail, referensi kode, dan aksi lanjutan tersedia.`,
        scenarioType: 'POSITIVE',
        testTitle: `[${mod.moduleName}] Item Detail Inspection ("${firstItemTitle}")`,
        testObjective: `Verify clicking "${firstItemTitle}" displays full record details accurately.`,
        testData: { item: firstItemTitle, badges: firstItemBadges },
        expectedOutcome: `Detail item "${firstItemTitle}" tampil lengkap beserta seluruh parameter bisnisnya.`,
        actualObservedResult: `NOT_RUN: struktur detail "${firstItemTitle}" terdeteksi (${firstItemBadges.length || mod.tableColumns.length} atribut); klik dan inspeksi detail belum dijalankan.`,
        executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
        manualSteps: [
          { stepNumber: 1, action: `Klik kartu/baris "${firstItemTitle}" pada daftar utama.`, expectedResult: `Halaman/drawer detail terbuka.` },
          { stepNumber: 2, action: `Periksa kesesuaian nilai dan atribut pada detail.`, expectedResult: `Konsisten dengan daftar utama.` },
        ],
      });
    }

    // Domain-Specific Business Invariants & Custom Scenarios
    // Specialized packs load from `src/domainPacks/*.json` ONLY when explicitly opted in via `enabledDomainPacks`.
    let domainInvariants: DomainIntelligenceReport['inferredBusinessInvariants'] = [];
    let domainSpecificScenarios: DomainScenarioBlueprint[] = [];
    let uatSteps: string[] = [];

    const activeDomainPack: DomainPackDefinition | undefined = getDomainPackById(pattern);
    const templateVars: Record<string, string> = {
      moduleName: mod.moduleName,
      routePath: mod.routePath,
      targetUrl,
      firstItemTitle,
      searchQueryToken,
      primaryActionBtn,
      filterSummary: filterNames.slice(0, 3).join(', ') || 'Filter Utama',
      subTabSummary: subTabs.map((t) => t.tabName).join(', ') || 'tab utama',
      tableColumnsSummary: mod.tableColumns.join(', ') || 'utama',
    };

    const substituteDeep = (val: unknown): unknown => {
      if (typeof val === 'string') return interpolatePackTemplate(val, templateVars);
      if (Array.isArray(val)) return val.map(substituteDeep);
      if (val && typeof val === 'object') {
        return Object.fromEntries(
          Object.entries(val as Record<string, unknown>).map(([k, v]) => [k, substituteDeep(v)])
        );
      }
      return val;
    };

    if (activeDomainPack) {
      domainInvariants = activeDomainPack.invariants.map((inv) => ({
        category: inv.category,
        statement: interpolatePackTemplate(inv.statementTemplate, templateVars),
        targetKpi: '—',
        origin: 'TEMPLATE_HEURISTIC',
        domainPackId: activeDomainPack.id,
        templateSourceLabel: `Saran template paket domain (${activeDomainPack.id}: ${mod.moduleName} ${mod.routePath}; belum terbukti)`,
      }));

      domainSpecificScenarios = activeDomainPack.scenarios.map((sc) => ({
        category: sc.category,
        scenarioTitle: sc.scenarioTitle,
        scenarioDesc: sc.scenarioDesc,
        scenarioType: sc.scenarioType,
        testTitle: interpolatePackTemplate(sc.testTitleTemplate, templateVars),
        testObjective: sc.testObjective,
        testData: substituteDeep(sc.testDataTemplate) as Record<string, unknown>,
        expectedOutcome: sc.expectedOutcome,
        actualObservedResult: valAnomaly
          ? `ANOMALY: ${valAnomaly.actualBehavior}`
          : `NOT_RUN: skenario template paket domain ${activeDomainPack.id}; interaksi belum dieksekusi.`,
        executionVerdict: valAnomaly ? 'WARNING' : 'NOT_RUN',
        httpStatus: sc.httpStatus,
        manualSteps: sc.manualStepsTemplate.map((ms) => ({
          stepNumber: ms.stepNumber,
          action: interpolatePackTemplate(ms.actionTemplate, templateVars),
          expectedResult: ms.expectedResult,
        })),
      }));

      uatSteps = activeDomainPack.uatStepsTemplate.map((step) =>
        interpolatePackTemplate(step, templateVars)
      );
    } else if (pattern === 'AUTHENTICATION_RBAC_GATE') {
      domainInvariants = [
        {
          category: 'SECURITY',
          statement: `Kerahasiaan Kredensial & Sesi: Halaman "${mod.moduleName}" WAJIB memvalidasi kredensial tanpa membocorkan status akun pada pesan galat.`,
          targetKpi: '—',
          origin: 'TEMPLATE_HEURISTIC',
          templateSourceLabel: `Saran template autentikasi (${mod.moduleName}: ${mod.routePath}; belum terbukti)`,
        },
        {
          category: 'BUSINESS_LOGIC',
          statement: `Token Session & Redirect: Login berhasil menerbitkan session cookie / token sah dan mengarahkan operator sesuai hak akses.`,
          targetKpi: '—',
          origin: 'TEMPLATE_HEURISTIC',
          templateSourceLabel: `Saran template autentikasi (${mod.moduleName}: ${mod.routePath}; belum terbukti)`,
        },
      ];
      domainSpecificScenarios = []; // Scenarios already pushed above with zero search/filter leakage
      uatSteps = [
        `Buka ${targetUrl} (${mod.routePath}) dalam kondisi belum login (unauthenticated).`,
        `Verifikasi seluruh kontrol masuk (${modInputs.map((i) => i.labelText || i.placeholder || i.name).join(', ') || 'Username, Password'}) tampil lengkap beserta opsi dropdown otorisasi (jika ada).`,
        `Uji submit dalam keadaan field/dropdown wajib kosong dan pastikan peringatan validasi muncul.`,
        `Uji login dengan password salah atau pilihan dropdown otorisasi tidak sesuai dan pastikan akses ditolak aman (HTTP 401/403).`,
        `Masukkan kredensial operator yang sah lalu klik tombol Masuk.`,
        `Pastikan sistem menerbitkan cookie sesi / Bearer token dan mengarahkan ke halaman utama.`,
        `Uji refresh halaman dan pastikan sesi tetap bertahan sebelum logout.`,
        `Verifikasi 0 console error dan password tidak muncul di URL maupun log.`,
      ];
    } else {
      domainInvariants = [
        {
          category: 'BUSINESS_LOGIC',
          statement: `Integritas Data "${mod.moduleName}": Seluruh kolom wajib (*) dan aturan unik entitas harus divalidasi sebelum perubahan disimpan.`,
          targetKpi: '—',
          origin: 'TEMPLATE_HEURISTIC',
          templateSourceLabel: `Saran template heuristik (${mod.moduleName}: ${mod.routePath}; belum terbukti)`,
        },
        {
          category: 'DATA_INTEGRITY',
          statement: `Validasi Permintaan Endpoint: Seluruh mutasi data pada ${apiLabel} WAJIB memvalidasi skema payload sebelum penyimpanan.`,
          targetKpi: '—',
          origin: 'TEMPLATE_HEURISTIC',
          templateSourceLabel: `Saran template heuristik (${mod.moduleName}: ${mod.routePath}; belum terbukti)`,
        },
      ];
      domainSpecificScenarios = [
        {
          category: 'DOMAIN_MUTATION_RULES',
          scenarioTitle: `[VALIDATION RULE] Penolakan input kosong / format tidak valid pada "${primaryActionBtn}"`,
          scenarioDesc: `Memastikan form pada "${mod.moduleName}" menegakkan validasi kolom wajib sebelum mengirim mutasi API.`,
          scenarioType: 'NEGATIVE_INPUT',
          testTitle: `[${mod.moduleName}] Reject Empty Mandatory Fields on Submit`,
          testObjective: `Verify mandatory inputs reject empty submission cleanly.`,
          testData: { emptyPayload: true },
          expectedOutcome: `Form menampilkan pesan error validasi dan tidak menyimpan data kosong.`,
          actualObservedResult: valAnomaly ? `ANOMALY: ${valAnomaly.actualBehavior}` : `NOT_RUN: form terdeteksi; validasi input wajib belum diuji.`,
          executionVerdict: valAnomaly ? 'WARNING' : 'NOT_RUN',
          httpStatus: 422,
          manualSteps: [
            { stepNumber: 1, action: `Buka form melalui tombol "${primaryActionBtn}".`, expectedResult: `Form tampil.` },
            { stepNumber: 2, action: `Kosongkan field wajib lalu klik Submit.`, expectedResult: `Pesan error validasi muncul.` },
          ],
        },
      ];
      uatSteps = [
        `Buka ${targetUrl} dan login dengan akun operator terautentikasi.`,
        `Navigasi ke "${mod.moduleName}" (${mod.routePath}).`,
        `Verifikasi daftar data utama memuat "${firstItemTitle}" beserta kolom [${mod.tableColumns.slice(0, 4).join(', ') || 'utama'}].`,
        `Uji pencarian "${searchQueryToken}" pada kotak pencarian.`,
        `Uji filter dropdown/kontrol yang tersedia (${filterNames.slice(0, 2).join(', ') || 'Filter'}).`,
        `Klik "${primaryActionBtn}" dan verifikasi form & validasi field wajib bekerja.`,
        `Buka detail "${firstItemTitle}" dan pastikan data konsisten.`,
        `Konfirmasi nol console error serta latensi < 1500ms.`,
      ];
    }

    domainSpecificScenarios.forEach((sc) => pushSc(sc));

    if (!isLoginModule) {
      // =====================================================================
      // CATEGORY 3B: WHITE-BOX BACKEND LOGIC, DTO BOUNDARY & DB FOREIGN-KEY TEST CASES
      // =====================================================================
    const extractExactBounds = (vr: ValidationRuleContract) => {
      const expr = vr.constraintExpression || '';
      const isNum = vr.dataType === 'number' || /number|float|int|tarif|amount|price|qty|total/i.test(vr.fieldName) || /z\.number\(\)/.test(expr);

      if (isNum) {
        const minMatch = /\.min\(\s*(-?\d+(?:\.\d+)?)\s*\)|>=\s*(-?\d+(?:\.\d+)?)|>\s*(-?\d+(?:\.\d+)?)/.exec(expr);
        const maxMatch = /\.max\(\s*(-?\d+(?:\.\d+)?)\s*\)|<=\s*(-?\d+(?:\.\d+)?)|<\s*(-?\d+(?:\.\d+)?)/.exec(expr);
        const n = minMatch ? Number(minMatch[1] || minMatch[2] || minMatch[3]) : 0;
        const m = maxMatch ? Number(maxMatch[1] || maxMatch[2] || maxMatch[3]) : 1000000;
        return {
          testedField: vr.fieldName,
          lowerViolationNMinus1: n - 1,
          exactLowerBoundN: n,
          validMidValue: Math.round((n + m) / 2),
          exactUpperBoundM: m,
          upperViolationMPlus1: m + 1,
          dataType: 'numeric_bva',
        };
      } else {
        const minMatch = /\.min\(\s*(\d+)\s*\)|len(?:gth)?\s*>=\s*(\d+)/.exec(expr);
        const maxMatch = /\.max\(\s*(\d+)\s*\)|len(?:gth)?\s*<=\s*(\d+)/.exec(expr);
        const lenMatch = /\.length\(\s*(\d+)\s*\)/.exec(expr);
        const n = lenMatch ? Number(lenMatch[1]) : minMatch ? Number(minMatch[1] || minMatch[2]) : 1;
        const m = lenMatch ? Number(lenMatch[1]) : maxMatch ? Number(maxMatch[1] || maxMatch[2]) : 255;
        return {
          testedField: vr.fieldName,
          lowerViolationNMinus1: 'A'.repeat(Math.max(0, n - 1)),
          exactLowerBoundN: 'A'.repeat(n),
          validMidValue: 'VALID_VALUE_OK',
          exactUpperBoundM: 'A'.repeat(m),
          upperViolationMPlus1: 'A'.repeat(m + 1),
          dataType: 'string_length_bva',
        };
      }
    };

    // 1. Consume context?.validationRules for White-Box Backend Logic & DTO Guard Scenarios
    const allRules = context?.validationRules || [];
    const moduleAstRules = allRules.filter(
      (r) =>
        r.ruleId.startsWith('VR-AST-') &&
        (!r.moduleName || r.moduleName === mod.moduleName || mod.routePath.includes(r.fieldName) || mod.formsAndModals.some((f) => f.inputs.some((i) => i.name === r.fieldName)))
    );
    const chosenAstRules = (moduleAstRules.length > 0 ? moduleAstRules : allRules.filter((r) => r.ruleId.startsWith('VR-AST-'))).slice(0, 30);

    chosenAstRules.forEach((vr) => {
      const boundsData = extractExactBounds(vr);
      pushSc({
        category: 'BUSINESS_LOGIC',
        scenarioTitle: `[WHITE-BOX BACKEND LOGIC — ${vr.ruleId}] Uji cabang validasi kode backend pada '${vr.fieldName}' (${vr.constraintExpression})`,
        scenarioDesc: `Menguji secara langsung aturan internal mesin backend (${vr.exactUiErrorString}) agar pelanggaran kontrak mengembalikan HTTP ${vr.httpStatus} (${vr.errorCode}).`,
        scenarioType: 'NEGATIVE_INPUT',
        testTitle: `[${mod.moduleName}] AST Backend Logic Guard Verification: ${vr.fieldName}`,
        testObjective: `Verify backend logic guard and DTO constraint '${vr.fieldName}' strictly rejects violation with HTTP ${vr.httpStatus}.`,
        testData: boundsData,
        expectedOutcome: `Backend melempar error validasi eksplisit HTTP ${vr.httpStatus} (${vr.errorCode}): ${vr.exactUiErrorString}`,
        actualObservedResult: `NOT_RUN: aturan AST ${vr.ruleId} ditemukan di kode sumber; eksekusi guard backend belum dijalankan.`,
        executionVerdict: 'NOT_RUN',
        httpStatus: vr.httpStatus,
        manualSteps: [
          { stepNumber: 1, action: `Kirim payload dengan nilai '${vr.fieldName}' yang melanggar batas (${vr.constraintExpression}): ${JSON.stringify(boundsData.lowerViolationNMinus1 || boundsData.upperViolationMPlus1)}.`, expectedResult: `Server menolak request dengan HTTP ${vr.httpStatus} (${vr.errorCode}).` },
          { stepNumber: 2, action: `Verifikasi pesan kesalahan backend memuat "${vr.exactUiErrorString}".`, expectedResult: `Pesan error sesuai kontrak DTO.` },
          { stepNumber: 3, action: `Kirim payload dengan nilai sah yang memenuhi batas (${JSON.stringify(boundsData.exactLowerBoundN)}): ${boundsData.validMidValue}.`, expectedResult: `Request diterima dengan status HTTP 200/201.` },
        ],
      });

      domainInvariants.push({
        category: 'BUSINESS_LOGIC',
        statement: `[AST CODE RULE ${vr.ruleId}] ${vr.fieldName}: ${vr.constraintExpression} — ${vr.exactUiErrorString}`,
        targetKpi: '—',
        origin: 'TEMPLATE_HEURISTIC',
        templateSourceLabel: `Saran template dari AST rule ${vr.ruleId} (${mod.moduleName}: ${mod.routePath})`,
      });
    });

    // 2. Generate Database Foreign-Key & Referential Integrity Test Scenarios
    const dbTables = context?.databaseTables || [];
    const fkRelations: Array<{
      sourceTable: string;
      sourceCol: string;
      targetTable: string;
      targetCol: string;
    }> = [];

    for (const table of dbTables) {
      for (const col of table.columns) {
        if (col.isForeignKey && col.foreignKeyTarget) {
          fkRelations.push({
            sourceTable: table.tableName,
            sourceCol: col.name,
            targetTable: col.foreignKeyTarget.table,
            targetCol: col.foreignKeyTarget.column,
          });
        }
      }
    }

    if (fkRelations.length > 0) {
      const relevantFks = fkRelations.filter(
        (r) =>
          mod.moduleName.toLowerCase().includes(r.sourceTable.toLowerCase()) ||
          r.sourceTable.toLowerCase().includes(mod.moduleName.toLowerCase()) ||
          mod.routePath.toLowerCase().includes(r.sourceTable.toLowerCase())
      );
      const chosenFks = (relevantFks.length > 0 ? relevantFks : fkRelations);

      chosenFks.forEach((fk) => {
        pushSc({
          category: 'DATA_INTEGRITY',
          scenarioTitle: `[DB FOREIGN KEY INTEGRITY] Verifikasi integritas referensial relasi ${fk.sourceTable}.${fk.sourceCol} ➔ ${fk.targetTable}.${fk.targetCol}`,
          scenarioDesc: `Menguji validitas relasi database: memastikan foreign key '${fk.sourceCol}' merujuk pada record '${fk.targetTable}' yang valid, dan menolak orphan ID yang tidak terdaftar.`,
          scenarioType: 'NEGATIVE_INPUT',
          testTitle: `[${mod.moduleName}] Database Referential Integrity: ${fk.sourceTable}.${fk.sourceCol} -> ${fk.targetTable}.${fk.targetCol}`,
          testObjective: `Verify database enforces referential integrity constraint between ${fk.sourceTable}.${fk.sourceCol} and ${fk.targetTable}.${fk.targetCol}.`,
          testData: {
            validForeignKey: { [fk.sourceCol]: 'EXISTING_PARENT_ID', referencesTable: fk.targetTable },
            orphanForeignKeyViolation: { [fk.sourceCol]: 'ORPHAN_NON_EXISTENT_ID_999999', expectedError: 'HTTP 409 / 422 Foreign Key Constraint Violation' },
          },
          expectedOutcome: `Relasi sah berhasil disimpan (HTTP 200/201); ID relasi non-existent ditolak dengan pelanggaran constraint integritas referensial (HTTP 409/422).`,
          actualObservedResult: `NOT_RUN: relasi FK ${fk.sourceTable}.${fk.sourceCol} ➔ ${fk.targetTable}.${fk.targetCol} terdeteksi pada skema AST database; uji constraint belum dijalankan.`,
          executionVerdict: 'NOT_RUN',
          httpStatus: 422,
          manualSteps: [
            { stepNumber: 1, action: `Coba simpan data pada "${fk.sourceTable}" dengan ID induk non-existent pada kolom '${fk.sourceCol}'.`, expectedResult: `Database menolak operasi dengan Foreign Key Constraint Violation (HTTP 409/422).` },
            { stepNumber: 2, action: `Kirim data dengan '${fk.sourceCol}' yang merujuk pada baris sah di "${fk.targetTable}".`, expectedResult: `Data berhasil disimpan dan relasi terikat sempurna (HTTP 200/201).` },
          ],
        });

        domainInvariants.push({
          category: 'DATA_INTEGRITY',
          statement: `[DB-FK] Integritas Referensial ${fk.sourceTable}.${fk.sourceCol} merujuk ke ${fk.targetTable}.${fk.targetCol}.`,
          targetKpi: '—',
          origin: 'TEMPLATE_HEURISTIC',
          templateSourceLabel: `Saran template relasi skema DB ${fk.sourceTable}.${fk.sourceCol} (${mod.moduleName}: ${mod.routePath})`,
        });
      });
    }

    // =====================================================================
    // CATEGORY 4: FORM / MODAL SUBMISSION, BVA, PAGINATION, SECURITY
    // =====================================================================
    if (firstForm && modInputs.length > 0) {
      const requiredFields = modInputs.filter((i) => i.required).map((i) => i.name);
      const validPayload: Record<string, string> = {};
      modInputs.forEach((inp) => {
        validPayload[inp.name] =
          inp.type === 'number' ? '150000' : inp.type === 'email' ? 'qa.operator@enterprise.local' : `${inp.name}_valid_01`;
      });

      pushSc({
        category: 'POSITIVE_FORM_SUBMISSION',
        scenarioTitle: `[POSITIVE CREATE/UPDATE] Pengisian lengkap form "${firstForm.formTitle}" melalui tombol "${firstForm.triggerButtonText || primaryActionBtn}"`,
        scenarioDesc: `Mengisi seluruh ${modInputs.length} field valid (${modInputs.slice(0, 4).map((i) => i.name).join(', ')}) dan mengirimkan payload.`,
        scenarioType: 'POSITIVE',
        testTitle: `[${mod.moduleName}] Valid Form Submission (${firstForm.formTitle})`,
        testObjective: `Verify complete valid form submission succeeds and persists record.`,
        testData: validPayload,
        expectedOutcome: `Data tersimpan sukses (HTTP 200/201) dan tampil di daftar "${mod.moduleName}".`,
        actualObservedResult: `NOT_RUN: struktur form "${firstForm.formTitle}" terdeteksi (${modInputs.length} field); submit belum dijalankan.`,
        executionVerdict: viewFailed ? 'FAILED' : 'NOT_RUN',
        domSelector: modInputs[0]?.selector,
        httpStatus: 201,
        manualSteps: [
          { stepNumber: 1, action: `Klik tombol "${firstForm.triggerButtonText || primaryActionBtn}".`, expectedResult: `Modal/form terbuka.` },
          { stepNumber: 2, action: `Isi field valid: ${Object.entries(validPayload).slice(0, 3).map(([k, v]) => `${k}=${v}`).join(', ')}.`, expectedResult: `Seluruh input terisi.` },
          { stepNumber: 3, action: `Klik tombol "${firstForm.submitButtonText}".`, expectedResult: `Data tersimpan bersih.` },
        ],
      });

      pushSc({
        category: 'NEGATIVE_MANDATORY_VALIDATION',
        scenarioTitle: `[NEGATIVE VALIDATION] Penolakan submit saat kolom wajib (${requiredFields.join(', ') || modInputs[0].name}) dikosongkan`,
        scenarioDesc: `Menguji validasi wajib client-side dan server-side ketika input mandatory dibiarkan kosong.`,
        scenarioType: 'NEGATIVE_INPUT',
        testTitle: `[${mod.moduleName}] Empty Mandatory Field Rejection`,
        testObjective: `Verify submitting without mandatory inputs triggers explicit error message.`,
        testData: { omittedFields: requiredFields.length > 0 ? requiredFields : [modInputs[0].name] },
        expectedOutcome: `Submit diblokir dengan pesan error spesifik serta HTTP 400/422.`,
        actualObservedResult: valAnomaly ? `ANOMALY: ${valAnomaly.actualBehavior}` : `NOT_RUN: atribut validasi field mandatory terdeteksi; penolakan submit belum diuji.`,
        executionVerdict: valAnomaly ? 'WARNING' : 'NOT_RUN',
        domSelector: modInputs[0]?.selector,
        httpStatus: 422,
        manualSteps: [
          { stepNumber: 1, action: `Buka "${firstForm.formTitle}".`, expectedResult: `Form terbuka.` },
          { stepNumber: 2, action: `Kosongkan ${requiredFields[0] || modInputs[0].name} lalu tekan "${firstForm.submitButtonText}".`, expectedResult: `Pesan error wajib isi tampil.` },
        ],
      });
    }

    pushSc({
      category: 'BVA_PAGINATION',
      scenarioTitle: `[BOUNDARY & PAGINATION] Pengujian batas karakter teks (0, 1, 255) & kontrol paginasi pada "${mod.moduleName}"`,
      scenarioDesc: `Menguji ketahanan UI & API terhadap input panjang ekstrem serta perpindahan halaman/limit baris.`,
      scenarioType: 'BOUNDARY_3PT',
      testTitle: `[${mod.moduleName}] BVA Text/Numeric Limits & Pagination Boundary`,
      testObjective: `Verify boundary lengths and pagination size/page switching handle edge limits gracefully.`,
      testData: { minLen: 1, maxLen: 255, pageSizes: [10, 25, 50] },
      expectedOutcome: `Batas minimum/maksimum divalidasi rapi dan perpindahan halaman tidak menyebabkan error/duplikasi.`,
      actualObservedResult: `NOT_RUN: batas input dan paginasi "${mod.moduleName}" belum diuji.`,
      executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
      manualSteps: [
        { stepNumber: 1, action: `Masukkan teks 1 karakter dan 255+ karakter pada kolom teks/pencarian.`, expectedResult: `UI tetap stabil tanpa layout overflow.` },
        { stepNumber: 2, action: `Ubah ukuran halaman atau berpindah ke halaman berikutnya jika tersedia.`, expectedResult: `Data berpindah akurat.` },
      ],
    });

    pushSc({
      category: 'SECURITY_API_CONTRACT',
      scenarioTitle: `[SECURITY RBAC & SANITASI] Proteksi token & sanitasi SQLi/XSS pada ${apiLabel}`,
      scenarioDesc: `Mengirimkan muatan injeksi ("' OR 1=1 --", "<script>alert(1)</script>") dan request tanpa sesi untuk memverifikasi keamanan.`,
      scenarioType: 'SECURITY_INJECTION',
      testTitle: `[${mod.moduleName}] Unauthenticated Guard & SQLi/XSS Sanitization`,
      testObjective: `Verify unauthorized requests and injection payloads are blocked cleanly.`,
      testData: { sqli: "' OR 1=1 --", xss: '<script>alert(1)</script>', unauthenticated: true },
      expectedOutcome: `Payload disanitasi/ditolak (HTTP 400/401/422) tanpa kebocoran stack trace atau eksekusi script.`,
      actualObservedResult: consoleErr ? `ANOMALY: ${consoleErr.actualBehavior}` : `NOT_RUN: probe injeksi dan akses tanpa sesi pada ${apiLabel} belum dijalankan.`,
      executionVerdict: consoleErr ? 'FAILED' : 'NOT_RUN',
      httpStatus: 401,
      manualSteps: [
        { stepNumber: 1, action: `Masukkan payload "' OR 1=1 --" dan "<script>alert(1)</script>" ke input pencarian/form.`, expectedResult: `Teks di-escape aman, tidak ada popup script.` },
        { stepNumber: 2, action: `Uji akses ${primaryApi.path} tanpa cookie/token.`, expectedResult: `Server menolak akses ilegal.` },
      ],
    });
  }

    const businessAcceptanceCriteria: UatAcceptanceCriterion[] = isLoginModule
      ? [
          {
            criterion: `Halaman masuk "${mod.moduleName}" (${mod.routePath}) merender form kredensial lengkap`,
            expected: `Input Username, Password, dan tombol Masuk tampil bersih dengan HTTP 200`,
            actual: viewFailed ? `Observed render error` : `Observed page response HTTP ${primaryApi.status}; interactive criteria not executed`,
            passed: null,
          },
          {
            criterion: `Kredensial sah menerbitkan token sesi dan mengarahkan operator ke workspace`,
            expected: `Login sukses menerbitkan token/cookie aman dan redirect ke halaman utama`,
            actual: 'Not executed; requires authorized test credentials and session observation',
            passed: null,
          },
          {
            criterion: `Kredensial salah atau field kosong ditolak aman (HTTP 401/422)`,
            expected: `Pesan galat kredensial umum tampil tanpa pembocoran status akun`,
            actual: 'Not executed; invalid credential behavior not verified',
            passed: null,
          },
          {
            criterion: `Proteksi brute-force membatasi kegagalan login berulang (HTTP 429)`,
            expected: `Sistem membatasi percobaan login berulang atau mengunci akun sementara`,
            actual: 'Not executed; rate-limit behavior not verified',
            passed: null,
          },
        ]
      : [
          {
            criterion: `Halaman "${mod.moduleName}" (${mod.routePath}) dan data utama "${firstItemTitle}" tampil lengkap`,
            expected: `Heading "${mod.pageHeading}" & data "${firstItemTitle}" tampil dengan HTTP 200`,
            actual: viewFailed ? 'Observed page/render error' : `Observed response HTTP ${primaryApi.status}; acceptance behavior not executed`,
            passed: null,
          },
          {
            criterion: `Kontrol navigasi & data interaktif menyaring akurat`,
            expected: `Filter dan navigasi menyaring data tepat tanpa error`,
            actual: consoleErr ? 'Observed console error' : 'Not executed; interaction behavior not verified',
            passed: null,
          },
          {
            criterion: `Transisi sub-tab & inspeksi detail "${firstItemTitle}" berjalan konsisten`,
            expected: `Semua sub-tab (${subTabs.length || 1}) dan detail item memuat data bersih`,
            actual: consoleErr ? 'Observed console error during crawl' : 'Not executed; tab/detail behavior not verified',
            passed: null,
          },
          {
            criterion: `Aturan bisnis (${meta.label}) & validasi input ditegakkan`,
            expected: `Input kosong / pelanggaran invarian domain ditolak eksplisit`,
            actual: valAnomaly ? `Observed validation concern: ${valAnomaly.title}` : 'Not executed; business rule not verified',
            passed: null,
          },
          {
            criterion: `Kontrol aksi utama ("${primaryActionBtn}") dan form interaksi berfungsi normal`,
            expected: `Modal/form terbuka bersih dan menyimpan data saat payload valid`,
            actual: 'Not executed; action and persistence behavior not verified',
            passed: null,
          },
          {
            criterion: `Keamanan akses, sanitasi injeksi & performa respon memenuhi SLA (< 1500ms)`,
            expected: `0 event console.error/pageerror dan latensi API < 1500ms`,
            actual: `Observed latency ${primaryApi.latencyMs}ms${consoleErr ? '; console error observed' : ''}; security/SLA criteria not executed`,
            passed: null,
          },
        ];

    // Build ISO/IEC 29119-5 & ISO/IEC 20889 PII-Safe Synthetic Test Data Factory
    const validProductionDataset: Record<string, string | number | boolean> = {};
    const negativeAndInjectionDataset: Record<string, string | number | null> = {};

    if (modInputs.length > 0) {
      modInputs.forEach((inp, idx) => {
        const key = inp.name || `field_${idx + 1}`;
        const ctrlSample = getSampleValueForControl({
          name: key,
          id: inp.id,
          type: inp.type,
          role: inp.role,
          placeholder: inp.placeholder,
          labelText: inp.labelText,
          ariaLabel: inp.ariaLabel,
          min: inp.min,
          max: inp.max,
          optionsCount: inp.optionsCount,
          options: inp.options,
        });
        validProductionDataset[key] = ctrlSample.valid;
        negativeAndInjectionDataset[key] = ctrlSample.invalid;
      });
    } else if (isLoginModule) {
      validProductionDataset['username'] = 'valid_operator';
      validProductionDataset['password'] = 'P@ssw0rd_Valid2026!';
      negativeAndInjectionDataset['username'] = "' OR 1=1 --";
      negativeAndInjectionDataset['password'] = '';
    } else {
      validProductionDataset['primaryRecord'] = firstItemTitle;
      if (filterPairs[0]) validProductionDataset[filterPairs[0].name] = filterPairs[0].options[0] || 'ACTIVE';
      negativeAndInjectionDataset['injectionProbe'] = "' OR 1=1 --";
    }

    const boundary3PointDataset = {
      belowMinOrNMinus1: { textLength: 0, numericAmount: 0, pageSize: 0, note: 'N-1 / Below Minimum Floor' },
      exactBoundaryN: { textLength: 255, numericAmount: 100000000, pageSize: 100, note: 'Exact Upper Contract Boundary (N)' },
      overLimitNPlus1: { textLength: 256, numericAmount: 100000001, pageSize: 101, note: 'N+1 / Exceeds Contract Limit (HTTP 422)' },
    };

    const csvKeys = Object.keys(validProductionDataset);
    const csvHeader = ['dataset_type', ...csvKeys].join(',');
    const csvValidRow = ['VALID_PRODUCTION', ...csvKeys.map((k) => `"${String(validProductionDataset[k]).replace(/"/g, '""')}"`)].join(',');
    const csvNegRow = ['NEGATIVE_INJECTION', ...csvKeys.map((k) => `"${String(negativeAndInjectionDataset[k] ?? '').replace(/"/g, '""')}"`)].join(',');
    const csvReadyRows = [csvHeader, csvValidRow, csvNegRow].join('\n');
    const syntheticTestDataFactory: SyntheticDataFactoryBundle = {
      moduleId: mod.moduleId,
      moduleName: mod.moduleName,
      validProductionDataset,
      boundary3PointDataset,
      negativeAndInjectionDataset,
      csvReadyRows,
    };

    // Deduplicate UI control invariants by (controlKind, name, constraint) with ×N multiplier
    const controlCandidates: ControlInvariantCandidate[] = [];
    for (const inp of modInputs) {
      const resolvedKind =
        inp.controlKind ||
        determineControlKind({
          name: inp.name || inp.id || '',
          id: inp.id,
          type: inp.type,
          role: inp.role,
          placeholder: inp.placeholder,
          labelText: inp.labelText,
          ariaLabel: inp.ariaLabel,
          optionsCount: inp.optionsCount,
          options: inp.options,
        });
      const constraint =
        inp.options && inp.options.length > 0
          ? `enum:[${inp.options.slice(0, 6).join(',')}]`
          : inp.min !== undefined || inp.max !== undefined
          ? `range:[${inp.min ?? '-inf'}..${inp.max ?? 'inf'}]`
          : inp.required
          ? 'required'
          : inp.type || 'string';
      controlCandidates.push({
        controlKind: resolvedKind,
        name: inp.name || inp.labelText || inp.placeholder || 'control',
        constraint,
        type: inp.type,
        role: inp.role,
        placeholder: inp.placeholder,
        options: inp.options,
        moduleName: mod.moduleName,
      });
    }
    if (controlCandidates.length === 0 && controlsList.length > 0) {
      for (const sc of controlsList) {
        const mappedKind = determineControlKind({
          name: sc.controlName,
          type: sc.controlType === 'SEARCH_INPUT' ? 'search' : undefined,
        });
        controlCandidates.push({
          controlKind: mappedKind,
          name: sc.controlName,
          constraint: sc.availableOptionsOrSample || sc.controlType,
          moduleName: mod.moduleName,
        });
      }
    }
    for (const dedupInv of deduplicateControlInvariants(controlCandidates)) {
      domainInvariants.push({
        category: 'DATA_INTEGRITY',
        statement: dedupInv.statement,
        targetKpi: '—',
        origin: 'TEMPLATE_HEURISTIC',
        templateSourceLabel: `Saran kontrak kontrol ${dedupInv.controlKind} (${mod.moduleName}: ${mod.routePath})`,
        controlKey: dedupInv.controlKey,
        occurrenceCount: dedupInv.occurrenceCount,
      });
    }

    return {
      syntheticTestDataFactory,
      domainPattern: pattern,
      domainLabel: meta.label,
      domainSummaryId: meta.summaryId,
      domainSummaryEn: meta.summaryEn,
      inferredBusinessInvariants: domainInvariants,
      deepTestScenarios: scenarios,
      enterpriseUatSteps: uatSteps,
      businessAcceptanceCriteria,
    };
  }
}

export const domainLogicBrainService = DomainLogicBrainService.getInstance();

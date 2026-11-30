/**
 * ONESPEC V3-13 — Self-Measured 10-Layer Capability & Evidence Coverage Model
 *
 * Computes real platform Capability vs Verified percentages strictly from
 * measured discovery/test/security/documentation artifacts without inflation.
 */

import type {
  TriModalDiscoveryResult,
  BlindCrawlResult,
  DatabaseErdTable,
  DiscoveredApiEndpoint,
} from '@/types/sdlc';
import type { OwaspDastAssessmentSummary } from '@/services/owaspDastService';

export type Layer =
  | 'UI_SURFACE'
  | 'API_SURFACE'
  | 'DATABASE'
  | 'SOURCE_CODE'
  | 'LINEAGE'
  | 'BUSINESS_RULES'
  | 'FUNCTIONAL_TESTS'
  | 'SECURITY'
  | 'PERFORMANCE'
  | 'DOCUMENTATION';

export interface LayerCoverage {
  layer: Layer;
  weight: number;                 // Total across all 10 layers = 100
  capability: number;             // 0..1 reachable with current inputs
  verified: number;               // 0..1 evidence-backed fraction
  ceilingForInputs: number;       // 0..1 theoretical upper bound with available inputs
  basis: string[];                // Facts used to compute ratios
  missingInputs: string[];        // e.g. ["DB URI read-only", "2 akun uji"]
}

export const WEIGHTS: Record<Layer, number> = {
  UI_SURFACE: 12,
  API_SURFACE: 13,
  DATABASE: 8,
  SOURCE_CODE: 15,
  LINEAGE: 8,
  BUSINESS_RULES: 10,
  FUNCTIONAL_TESTS: 10,
  SECURITY: 10,
  PERFORMANCE: 4,
  DOCUMENTATION: 10,
};

export interface CoverageModelInputs {
  hasRepo?: boolean;
  hasDbUri?: boolean;
  twoTestAccounts?: boolean;
  hasMeetingNotes?: boolean;
  hasK6?: boolean;
  hasZ3?: boolean;
}

export interface CoverageStateInput {
  discoveryResult?: TriModalDiscoveryResult | null;
  blindCrawlResult?: BlindCrawlResult | null;
  compiledState?: {
    targetUrl?: string;
    rawMoMNotes?: string;
    discoveredFeatureModules?: any[];
    discoveryResult?: TriModalDiscoveryResult | null;
    brdMatrixRows?: any[];
    validationRules?: any[];
    rtmRows?: any[];
    executionTraces?: any[];
    k6Summary?: { provenance?: string } | null;
    owaspDastSummary?: OwaspDastAssessmentSummary | null;
    smtVerificationSummary?: { solverStatus?: string; invariants?: any[] } | null;
    traceFindings?: any[];
  } | null;
  inputs?: CoverageModelInputs;
}

export interface CoverageSummary {
  layers: LayerCoverage[];
  totalWeight: number;
  overallCapabilityPercent: number;
  overallVerifiedPercent: number;
  overallCeilingPercent: number;
  allMissingInputs: string[];
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function hasRealResponseSample(ep: DiscoveredApiEndpoint): boolean {
  const rec = ep as unknown as {
    responseSample?: unknown;
    responseExample?: unknown;
    responseSchema?: unknown;
  };
  const serialized = JSON.stringify(rec.responseSample ?? rec.responseExample ?? rec.responseSchema ?? '');
  if (!serialized || serialized === '""' || serialized === '{}' || serialized === 'null') return false;
  if (serialized.includes('HTTP 200 response snippet: OK')) return false;
  return true;
}

export function computeCoverageModel(input: CoverageStateInput): CoverageSummary {
  const compiled = input.compiledState || null;
  const discovery = input.discoveryResult ?? compiled?.discoveryResult ?? null;
  const crawl = input.blindCrawlResult ?? null;

  const mode = discovery?.mode || 'MODE_C_STAGING';
  const hasAstEngine = Boolean(
    discovery?.executedEngines?.some((e) => e.executed && /rea|ast|regex/i.test(e.name + ' ' + e.role))
  );
  const astCov = discovery?.astCoverage;

  const hasRepo =
    input.inputs?.hasRepo !== undefined
      ? input.inputs.hasRepo
      : mode === 'MODE_A_GIT' || mode === 'MODE_B_LOCAL' || (hasAstEngine && (astCov?.parsedFilesCount ?? 0) > 0);

  const tables: DatabaseErdTable[] = discovery?.databaseTables || crawl?.databaseTables || [];
  const liveDbTables = tables.filter((t) => (t.provenance as string) === 'DB_CATALOG_LIVE');
  const ormDbTables = tables.filter((t) => (t.provenance as string) === 'ORM_MIGRATION_AST');
  const inferredDbTables = tables.filter(
    (t) =>
      (t.provenance as string) !== 'DB_CATALOG_LIVE' &&
      (t.provenance as string) !== 'ORM_MIGRATION_AST'
  );

  const hasDbUri =
    input.inputs?.hasDbUri !== undefined
      ? input.inputs.hasDbUri
      : Boolean(
          liveDbTables.length > 0 ||
            discovery?.dbProvenance === 'LIVE_INTROSPECTION' ||
            (discovery?.branchOrDatabase &&
              /postgres|mysql|sqlite|mariadb/i.test(discovery.branchOrDatabase))
        );

  const dast = compiled?.owaspDastSummary || null;
  const twoTestAccounts =
    input.inputs?.twoTestAccounts !== undefined
      ? input.inputs.twoTestAccounts
      : (dast?.secondaryAccountsUsed ?? 0) >= 2;

  const brdRows = compiled?.brdMatrixRows || [];
  const stakeholderBrdCount = brdRows.filter(
    (r: any) => r?.origin === 'STAKEHOLDER_SOURCE' || r?.provenance === 'SOURCE_REQUIREMENT'
  ).length;
  const hasMeetingNotes =
    input.inputs?.hasMeetingNotes !== undefined
      ? input.inputs.hasMeetingNotes
      : Boolean((compiled?.rawMoMNotes || '').trim().length > 20 || stakeholderBrdCount > 0);

  const k6Prov = compiled?.k6Summary?.provenance;
  const hasK6 =
    input.inputs?.hasK6 !== undefined
      ? input.inputs.hasK6
      : k6Prov === 'MEASURED_K6';

  const smtStatus = compiled?.smtVerificationSummary?.solverStatus;
  const hasZ3 =
    input.inputs?.hasZ3 !== undefined
      ? input.inputs.hasZ3
      : smtStatus === 'UNSAT' || smtStatus === 'SAT';

  // 1. UI_SURFACE (Weight 12)
  const modules = compiled?.discoveredFeatureModules || crawl?.discoveredModules || [];
  const discoveredPagesCount = Math.max(
    modules.length,
    crawl?.discoveredPages?.length || 0
  );
  const visitedPagesCount = modules.length > 0 ? modules.length : crawl?.discoveredPages?.length || 0;
  const pageVisitRatio = discoveredPagesCount > 0 ? clamp01(visitedPagesCount / discoveredPagesCount) : 0;
  const allControls = discovery?.domTraceability || crawl?.domBindings || [];
  const interactedControlsCount = modules.reduce((acc: number, m: any) => {
    const subs = Array.isArray(m?.subTabsCatalog) ? m.subTabsCatalog.length : 0;
    const forms = Array.isArray(m?.formsAndModals) ? m.formsAndModals.length : 0;
    return acc + subs + forms + (Array.isArray(m?.inputs) ? m.inputs.length : 0);
  }, 0);
  const controlDenom = Math.max(allControls.length, interactedControlsCount, 1);
  const controlRatio = allControls.length > 0 || interactedControlsCount > 0 ? clamp01(interactedControlsCount / controlDenom || (visitedPagesCount > 0 ? 0.5 : 0)) : 0;
  const uiCeiling = hasRepo ? 0.95 : 0.75;
  const uiVerified = clamp01(Math.min(uiCeiling, pageVisitRatio * (allControls.length > 0 ? Math.max(0.4, controlRatio) : 0.7)));
  const uiCapability = clamp01(Math.min(uiCeiling, discoveredPagesCount > 0 ? 0.7 : 0));

  // 2. API_SURFACE (Weight 13)
  const rawApis = discovery?.apiEndpoints || crawl?.extractedApis || [];
  const firstPartyApis = rawApis.filter((e) => !e.isThirdParty);
  const apiDenom = firstPartyApis.length > 0 ? firstPartyApis.length : rawApis.length;
  const apisWithSample = (firstPartyApis.length > 0 ? firstPartyApis : rawApis).filter(hasRealResponseSample).length;
  const apiCeiling = hasRepo ? 0.95 : 0.7;
  const apiVerified = apiDenom > 0 ? clamp01(Math.min(apiCeiling, apisWithSample / apiDenom)) : 0;
  const apiCapability = apiDenom > 0 ? apiCeiling : 0;

  // 3. DATABASE (Weight 8)
  const dbMissing: string[] = [];
  if (!hasDbUri) dbMissing.push('Tambahkan DB URI read-only untuk menaikkan DATABASE ke ~90%');
  const dbCeiling = hasDbUri ? 0.9 : hasRepo && ormDbTables.length > 0 ? 0.55 : tables.length > 0 ? 0.25 : 0.2;
  const dbDenom = liveDbTables.length + ormDbTables.length + inferredDbTables.length;
  const dbVerified =
    dbDenom > 0
      ? clamp01(
          Math.min(
            dbCeiling,
            (liveDbTables.length + ormDbTables.length * 0.55) / dbDenom
          )
        )
      : hasDbUri
      ? 0.4
      : 0;
  const dbCapability = dbCeiling;

  // 4. SOURCE_CODE (Weight 15) — strictly 0 without repository input
  const srcMissing: string[] = [];
  if (!hasRepo) srcMissing.push('Hubungkan URL Git atau folder/arsip kode sumber');
  const parsedFiles = astCov?.parsedFilesCount ?? (hasRepo ? (discovery?.apiEndpoints?.filter((e) => e.controllerPath && !e.controllerPath.includes('black-box')).length || 1) : 0);
  const totalSourceFiles = astCov?.totalFilesScanned ?? Math.max(parsedFiles + (astCov?.skippedFilesCount ?? 0), parsedFiles);
  const srcCeiling = hasRepo ? 0.85 : 0;
  const srcCapability = hasRepo ? srcCeiling : 0;
  const srcVerified =
    hasRepo && totalSourceFiles > 0
      ? clamp01(Math.min(srcCeiling, parsedFiles / totalSourceFiles))
      : 0;

  // 5. LINEAGE (Weight 8)
  const bindings = discovery?.domTraceability || [];
  const fullLineageCount = bindings.filter(
    (b) =>
      b.domSelector &&
      b.apiEndpoint &&
      b.dbTarget &&
      b.dbTarget !== '—' &&
      b.parityStatus === 'BOUND_AND_VERIFIED'
  ).length;
  const lineageCeiling = hasRepo && hasDbUri ? 0.95 : hasRepo || hasDbUri ? 0.65 : 0.45;
  const lineageVerified =
    bindings.length > 0 ? clamp01(Math.min(lineageCeiling, fullLineageCount / bindings.length)) : 0;
  const lineageCapability = bindings.length > 0 ? lineageCeiling : 0.3;

  // 6. BUSINESS_RULES (Weight 10)
  const observedBrdCount = brdRows.filter((r: any) => r?.origin === 'OBSERVED').length;
  const groundedBrdCount = stakeholderBrdCount + observedBrdCount;
  const brCeiling = hasMeetingNotes ? (hasRepo ? 0.9 : 0.75) : 0.35;
  const brVerified = brdRows.length > 0 ? clamp01(Math.min(brCeiling, groundedBrdCount / brdRows.length)) : 0;
  const brCapability = hasMeetingNotes ? brCeiling : 0.3;
  const brMissing: string[] = [];
  if (!hasMeetingNotes) brMissing.push('Notulen / PRD pemangku kepentingan untuk requirement non-template');

  // 7. FUNCTIONAL_TESTS (Weight 10)
  const rtmRows = compiled?.rtmRows || [];
  const functionalExecuted = rtmRows.filter(
    (r: any) =>
      (r?.assertionLevel === 'FUNCTIONAL') &&
      r?.executionVerdict &&
      r.executionVerdict !== 'NOT_RUN'
  ).length;
  const smokeExecuted = rtmRows.filter(
    (r: any) =>
      r?.assertionLevel === 'SMOKE' &&
      r?.executionVerdict &&
      r.executionVerdict !== 'NOT_RUN'
  ).length;
  const ftCeiling = twoTestAccounts ? 0.9 : 0.7;
  const ftVerified =
    rtmRows.length > 0
      ? clamp01(Math.min(ftCeiling, (functionalExecuted + smokeExecuted * 0.25) / rtmRows.length))
      : 0;
  const ftCapability = rtmRows.length > 0 ? ftCeiling : 0.45;
  const ftMissing: string[] = [];
  if (functionalExecuted === 0) ftMissing.push('Eksekusi Runner suite Playwright fungsional penuh');

  // 8. SECURITY (Weight 10)
  const dastFindings = dast?.findings || [];
  const testedSecCount = dastFindings.filter(
    (f) => f.status === 'VULNERABLE' || f.status === 'SECURE_OBSERVED' || f.status === 'VERIFIED_SECURE' || f.status === 'POTENTIAL_RISK'
  ).length;
  const secCeiling = twoTestAccounts ? 0.7 : 0.5;
  const secVerified = clamp01(Math.min(secCeiling, testedSecCount / 10));
  const secCapability = secCeiling;
  const secMissing: string[] = [];
  if (!twoTestAccounts) secMissing.push('2 akun uji berbeda role (untuk BOLA/BFLA API1 & API5)');
  if (testedSecCount === 0) secMissing.push('Jalankan Pemeriksaan Keamanan Otomatis (DAST-lite)');

  // 9. PERFORMANCE (Weight 4)
  const perfCeiling = hasK6 ? 1.0 : 0.5;
  const perfVerified =
    k6Prov === 'MEASURED_K6'
      ? 1.0
      : k6Prov === 'MEASURED_HTTP_PROBE' || k6Prov === 'HTTP_CONCURRENCY_PROBE'
      ? 0.45
      : 0;
  const perfCapability = perfCeiling;
  const perfMissing: string[] = [];
  if (!hasK6) perfMissing.push('Binary k6 terpasang untuk load test nyata (p95/throughput terukur)');

  // 10. DOCUMENTATION (Weight 10)
  const traceFindingErrors = (compiled?.traceFindings || []).filter((t: any) => t?.severity === 'ERROR').length;
  const hasCoreDocs = brdRows.length > 0 || (compiled?.validationRules?.length || 0) > 0 || rtmRows.length > 0;
  const docCeiling = hasMeetingNotes && hasRepo ? 0.9 : 0.7;
  const docVerified = hasCoreDocs
    ? clamp01(Math.min(docCeiling, Math.max(0.25, 0.7 - traceFindingErrors * 0.1)))
    : 0;
  const docCapability = docCeiling;
  const docMissing: string[] = [];
  if (!hasZ3) docMissing.push('Solver Z3 terpasang untuk pembuktian invarian formal');

  const layers: LayerCoverage[] = [
    {
      layer: 'UI_SURFACE',
      weight: WEIGHTS.UI_SURFACE,
      capability: uiCapability,
      verified: uiVerified,
      ceilingForInputs: uiCeiling,
      basis: [`${visitedPagesCount} dari ${discoveredPagesCount || 0} halaman dikunjungi`, `${allControls.length} binding kontrol teramati`],
      missingInputs: hasRepo ? [] : ['Akses kode sumber untuk komponen UI tersembunyi'],
    },
    {
      layer: 'API_SURFACE',
      weight: WEIGHTS.API_SURFACE,
      capability: apiCapability,
      verified: apiVerified,
      ceilingForInputs: apiCeiling,
      basis: [`${apisWithSample} dari ${apiDenom} endpoint target memiliki sampel respons nyata`],
      missingInputs: apisWithSample < apiDenom ? ['Rekaman trafik/respons endpoint terautentikasi penuh'] : [],
    },
    {
      layer: 'DATABASE',
      weight: WEIGHTS.DATABASE,
      capability: dbCapability,
      verified: dbVerified,
      ceilingForInputs: dbCeiling,
      basis: [`${liveDbTables.length} tabel introspeksi live, ${ormDbTables.length} tabel skema ORM, ${inferredDbTables.length} tabel inferensi`],
      missingInputs: dbMissing,
    },
    {
      layer: 'SOURCE_CODE',
      weight: WEIGHTS.SOURCE_CODE,
      capability: srcCapability,
      verified: srcVerified,
      ceilingForInputs: srcCeiling,
      basis: hasRepo
        ? [`${parsedFiles} dari ${totalSourceFiles} file sumber dianalisis (${astCov?.skippedFilesCount ?? 0} dilewati)`]
        : ['Mode black-box: tidak ada repositori kode sumber dihubungkan'],
      missingInputs: srcMissing,
    },
    {
      layer: 'LINEAGE',
      weight: WEIGHTS.LINEAGE,
      capability: lineageCapability,
      verified: lineageVerified,
      ceilingForInputs: lineageCeiling,
      basis: [`${fullLineageCount} dari ${bindings.length} alur memiliki keterlacakan penuh UI→API→DB`],
      missingInputs: hasRepo && hasDbUri ? [] : ['Repo kode sumber dan DB URI read-only untuk lineage end-to-end'],
    },
    {
      layer: 'BUSINESS_RULES',
      weight: WEIGHTS.BUSINESS_RULES,
      capability: brCapability,
      verified: brVerified,
      ceilingForInputs: brCeiling,
      basis: [`${stakeholderBrdCount} aturan sumber pemangku kepentingan, ${observedBrdCount} teramati dari sistem`],
      missingInputs: brMissing,
    },
    {
      layer: 'FUNCTIONAL_TESTS',
      weight: WEIGHTS.FUNCTIONAL_TESTS,
      capability: ftCapability,
      verified: ftVerified,
      ceilingForInputs: ftCeiling,
      basis: [`${functionalExecuted} skenario FUNCTIONAL & ${smokeExecuted} skenario SMOKE dieksekusi dari ${rtmRows.length} total RTM`],
      missingInputs: ftMissing,
    },
    {
      layer: 'SECURITY',
      weight: WEIGHTS.SECURITY,
      capability: secCapability,
      verified: secVerified,
      ceilingForInputs: secCeiling,
      basis: [`${testedSecCount} dari 10 kategori DAST-lite teruji secara empiris`],
      missingInputs: secMissing,
    },
    {
      layer: 'PERFORMANCE',
      weight: WEIGHTS.PERFORMANCE,
      capability: perfCapability,
      verified: perfVerified,
      ceilingForInputs: perfCeiling,
      basis: [k6Prov ? `Telemetri performa bertipe ${k6Prov}` : 'Belum ada eksekusi uji beban terukur'],
      missingInputs: perfMissing,
    },
    {
      layer: 'DOCUMENTATION',
      weight: WEIGHTS.DOCUMENTATION,
      capability: docCapability,
      verified: docVerified,
      ceilingForInputs: docCeiling,
      basis: [`Draft selaras ISO (${brdRows.length} BRD, ${rtmRows.length} RTM, ${traceFindingErrors} galat traceability)`],
      missingInputs: docMissing,
    },
  ];

  const totalWeight = layers.reduce((s, l) => s + l.weight, 0);
  const rawCap = layers.reduce((s, l) => s + l.weight * l.capability, 0) / Math.max(1, totalWeight);
  const rawVer = layers.reduce((s, l) => s + l.weight * l.verified, 0) / Math.max(1, totalWeight);
  const rawCeil = layers.reduce((s, l) => s + l.weight * l.ceilingForInputs, 0) / Math.max(1, totalWeight);

  const everyCapFull = layers.every((l) => l.capability >= 1);
  const everyVerFull = layers.every((l) => l.verified >= 1);
  const everyCeilFull = layers.every((l) => l.ceilingForInputs >= 1);

  const overallCapabilityPercent = everyCapFull ? 100 : Math.min(99, Math.round(rawCap * 100));
  const overallVerifiedPercent = everyVerFull ? 100 : Math.min(99, Math.round(rawVer * 100));
  const overallCeilingPercent = everyCeilFull ? 100 : Math.min(99, Math.round(rawCeil * 100));

  const allMissingInputs = Array.from(new Set(layers.flatMap((l) => l.missingInputs)));

  return {
    layers,
    totalWeight,
    overallCapabilityPercent,
    overallVerifiedPercent,
    overallCeilingPercent,
    allMissingInputs,
  };
}

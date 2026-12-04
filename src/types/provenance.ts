/**
 * ONESPEC SDLC STUDIO — PROVENANCE MODEL & EVIDENCE INTEGRITY
 * Standards: ISO/IEC/IEEE 29119-3:2022 & ISO/IEC 25010 Quality Model
 */

export type Provenance =
  | 'MEASURED_K6'          // k6 nyata dijalankan, summary-export dibaca
  | 'MEASURED_PLAYWRIGHT'  // Playwright nyata dijalankan
  | 'EMPIRICAL_PLAYWRIGHT' // eksekusi widget/browser Playwright empiris
  | 'MEASURED_PIXEL_DIFF'  // perbandingan piksel screenshot nyata terhadap baseline proyek aktif
  | 'MEASURED_HTTP_PROBE'  // probe HTTP ringan (BUKAN beban k6)
  | 'EMPIRICAL_JOURNEY_RECORDING' // rekaman alur interaksi pengguna nyata di browser terpandu
  | 'EMPIRICAL_API'        // kontrak API / chaining nyata dieksekusi & diukur
  | 'EMPIRICAL_SCHEMATHESIS' // OpenAPI property-based fuzzing nyata via Schemathesis
  | 'HUMAN_VERIFIED'       // diverifikasi dan dikunci secara eksplisit oleh Technical Writer / Reviewer
  | 'STATIC_ANALYSIS'      // dari kode/AST/skema yang benar-benar dibaca
  | 'OBSERVED_TRAFFIC'     // dari HAR/crawl
  | 'REPLAY'               // eksekusi terhadap offline replay atau local mirror
  | 'RECORDED_REPLAY_FIXTURE' // replay offline lokal terekam
  | 'OFFLINE_SANDBOX_MIRROR'  // sandbox web mirror offline lokal (127.0.0.1)
  | 'TEMPLATE_UNVALIDATED' // templat skrip statis belum divalidasi sintaks maupun dieksekusi dengan exit code 0
  | 'INFERRED'             // kesimpulan heuristik
  | 'ESTIMATED'            // rumus/asumsi
  | 'SIMULATED'            // contoh/ilustrasi, bukan hasil sistem
  | 'NOT_RUN';             // belum dijalankan

export interface Measured<T = number> {
  value: T | null;          // null bila NOT_RUN
  unit?: string;
  provenance: Provenance;
  measuredAt?: string;      // ISO timestamp
  evidenceRef?: string;     // id artefak: run id, file path, HAR id
  note?: string;            // mis. "dibatasi 20 VU / 5 dtk oleh keamanan"
}

export const isEmpiricalProvenance = (p?: Provenance | string | null): boolean =>
  p === 'MEASURED_K6' ||
  p === 'MEASURED_PLAYWRIGHT' ||
  p === 'EMPIRICAL_PLAYWRIGHT' ||
  p === 'MEASURED_PIXEL_DIFF' ||
  p === 'MEASURED_HTTP_PROBE' ||
  p === 'EMPIRICAL_JOURNEY_RECORDING' ||
  p === 'EMPIRICAL_API' ||
  p === 'EMPIRICAL_SCHEMATHESIS' ||
  p === 'REPLAY' ||
  p === 'RECORDED_REPLAY_FIXTURE' ||
  p === 'OFFLINE_SANDBOX_MIRROR';

export const isMeasured = (p: Provenance): boolean =>
  p === 'MEASURED_K6' ||
  p === 'MEASURED_PLAYWRIGHT' ||
  p === 'EMPIRICAL_PLAYWRIGHT' ||
  p === 'MEASURED_PIXEL_DIFF' ||
  p === 'MEASURED_HTTP_PROBE' ||
  p === 'EMPIRICAL_JOURNEY_RECORDING' ||
  p === 'EMPIRICAL_API' ||
  p === 'EMPIRICAL_SCHEMATHESIS';

/**
 * Migration helper from legacy provenance string literals
 * 'EMPIRICAL' -> 'MEASURED_PLAYWRIGHT' only if Playwright traces exist; otherwise 'INFERRED'.
 */
export function migrateLegacyProvenance(
  legacyValue: string | null | undefined,
  hasPlaywrightTrace: boolean = false
): Provenance {
  if (!legacyValue || legacyValue === 'NOT_RUN') return 'NOT_RUN';
  if (legacyValue === 'MEASURED_PLAYWRIGHT') return 'MEASURED_PLAYWRIGHT';
  if (legacyValue === 'EMPIRICAL' || legacyValue === 'EMPIRICAL_PLAYWRIGHT') {
    return hasPlaywrightTrace ? 'MEASURED_PLAYWRIGHT' : 'INFERRED';
  }
  if (legacyValue === 'EMPIRICAL_API' || legacyValue === 'EMPIRICAL_API_EXECUTION') {
    return 'EMPIRICAL_API';
  }
  if (legacyValue === 'EMPIRICAL_SCHEMATHESIS') return 'EMPIRICAL_SCHEMATHESIS';
  if (legacyValue === 'HUMAN_VERIFIED') return 'HUMAN_VERIFIED';
  if (legacyValue === 'EMPIRICAL_K6' || legacyValue === 'MEASURED_K6') return 'MEASURED_K6';
  if (legacyValue === 'MEASURED_PIXEL_DIFF') return 'MEASURED_PIXEL_DIFF';
  if (legacyValue === 'EMPIRICAL_JOURNEY_RECORDING') return 'EMPIRICAL_JOURNEY_RECORDING';
  if (legacyValue === 'TEMPLATE_UNVALIDATED') return 'TEMPLATE_UNVALIDATED';
  if (legacyValue === 'HTTP_CONCURRENCY_PROBE' || legacyValue === 'PROBE' || legacyValue === 'MEASURED_HTTP_PROBE') {
    return 'MEASURED_HTTP_PROBE';
  }
  if (legacyValue === 'STATIC_AST' || legacyValue === 'STATIC_ANALYSIS') return 'STATIC_ANALYSIS';
  if (legacyValue === 'OBSERVED_TRAFFIC') return 'OBSERVED_TRAFFIC';
  if (legacyValue === 'REPLAY') return 'REPLAY';
  if (legacyValue === 'RECORDED_REPLAY_FIXTURE') return 'RECORDED_REPLAY_FIXTURE';
  if (legacyValue === 'OFFLINE_SANDBOX_MIRROR') return 'OFFLINE_SANDBOX_MIRROR';
  if (legacyValue === 'INFERRED' || legacyValue === 'RULE_BASED') return 'INFERRED';
  if (legacyValue === 'ESTIMATED') return 'ESTIMATED';
  if (legacyValue === 'SIMULATED') return 'SIMULATED';
  return 'INFERRED';
}

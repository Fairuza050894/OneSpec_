/**
 * ONESPEC SDLC STUDIO — PRE-EXPORT DOCUMENT QUALITY GATE & CROSS-REFERENCE LINTER
 *
 * Standards & Guidelines:
 * - ISO 9001:2015 Clause 7.5 (Documented Information & Integrity)
 * - ISO/IEC/IEEE 29148:2018 (Requirements Engineering & Cross-Traceability)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & RTM Matching)
 * - ISO/IEC/IEEE 26514:2022 (User Documentation Quality & Ergonomics)
 *
 * Responsibilities (Evidence-Honest Gate):
 * 1. Language Detection & Mixing Warnings: Detects 'id' / 'en' / 'MIXED' without altering source text.
 * 2. Traceability Gap Reporting: Reports unlinked RTM rows (traceStatus: 'UNLINKED') and emits
 *    traceFindings without synthesizing fallback BRD, VR, or module records.
 * 3. Honest Screenshot Placeholder: Replaces missing/corrupted screenshots with an explicit
 *    "ILUSTRASI: screenshot tidak tersedia" placeholder marked with provenance 'SIMULATED'.
 * 4. Micro-Nudge Callout Pin Relaxation: Only nudges pins colliding with distance < 3.5%, preserving empirical UI coordinates.
 */

import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { Provenance, TraceFinding, TraceStatus } from '@/types/sdlc';
import type { SynthesizedRtmRow } from '@/services/rtmSynthesizer';
import type { Iso26514ModuleManual } from '@/services/iso26514UserManualService';

export const MISSING_SCREENSHOT_LABEL = 'ILUSTRASI: screenshot tidak tersedia';

export type DetectedLanguage = 'id' | 'en' | 'MIXED' | 'UNKNOWN';

export interface LanguageDetectionResult {
  detectedLanguage: DetectedLanguage;
  isMixed: boolean;
  matchesExpectedLocale: boolean;
  warning?: string;
}

export interface LanguageWarning {
  entityPath: string;
  field: string;
  detectedLanguage: DetectedLanguage;
  expectedLocale: 'id' | 'en';
  detail: string;
}

export interface CleanRtmRow extends SynthesizedRtmRow {
  traceStatus?: TraceStatus;
}

export interface CleanUserManual extends Iso26514ModuleManual {
  screenshotProvenance?: Provenance;
}

export interface CleanDocumentState extends Omit<CompiledSdlcState, 'rtmRows' | 'userManuals'> {
  rtmRows: CleanRtmRow[];
  userManuals?: CleanUserManual[];
  schemaVersion?: string;
  stateHash?: string;
}

export interface CrossReferenceLintReport {
  valid: boolean;
  totalEntities: number;
  matchedCount: number;
  orphanCount: number;
  traceFindings: TraceFinding[];
  testCasesWithoutRequirementCount: number;
  requirementsWithoutTcCount: number;
  orphanModulesCount: number;
  crossReferenceRatePercent: number | null;
  summary: string;
  mismatches: string[];
  idCoverage: {
    modulesCount: number;
    requirementsCount: number;
    validationRulesCount: number;
    endpointsCount: number;
    testCasesCount: number;
  };
  humanVerifiedCount?: number;
}

export interface CleanDocumentModelResult {
  cleanState: CleanDocumentState;
  lintReport: CrossReferenceLintReport;
  traceFindings: TraceFinding[];
  detectedLanguage: DetectedLanguage;
  languageWarnings: LanguageWarning[];
  blankScreenshotsPurged: number;
  calloutPinsNudged: number;
  humanVerifiedCount: number;
}

// -----------------------------------------------------------------------------
// 1. READ-ONLY LANGUAGE DETECTION (ZERO CONTENT MUTATION)
// -----------------------------------------------------------------------------
const INDONESIAN_MARKERS_RE =
  /\b(sistem|wajib|harus|tidak|yang|dengan|untuk|pada|dari|dalam|atau|dan|bila|jika|ketika|sesuai|pengguna|aplikasi|sasaran|kasus|uji|laporan|aturan|mengatur|memvalidasi|memastikan|mencegah|mengembalikan|menolak|mengizinkan|diisi|berupa|halaman|layar|tombol|gagal|berhasil|transaksi|sebelum|setelah|seluruh|dapat|telah|belum|tersedia|menampilkan|menggunakan|memilih|menyimpan|menghapus|diperlukan|kesalahan|peringatan|ringkasan|eksekutif|panduan|kebutuhan|bisnis|nilai|kolom|baris|masukan|keluaran|pembelian|pesanan|pembuatan|verifikasi)\b/gi;

const ENGLISH_MARKERS_RE =
  /\b(the|shall|must|should|system|will|with|for|from|into|and|when|where|which|that|this|these|those|user|users|application|target|ensure|prevent|validate|return|reject|allow|govern|required|exceeding|before|after|performed|smoothly|display|confirmation|missing|invalid|negative|amount|purchase|order|orders|approval|summary|executive|reserved|rights|verify|creation|cannot|please|enter|select|toast|saved|created)\b/gi;

/**
 * Detects whether text is Indonesian ('id'), English ('en'), 'MIXED', or 'UNKNOWN'
 * without modifying the input string.
 */
export function detectTextLanguage(
  text: string | undefined | null,
  expectedLocale?: 'id' | 'en'
): LanguageDetectionResult {
  if (!text || typeof text !== 'string' || !text.trim()) {
    return {
      detectedLanguage: 'UNKNOWN',
      isMixed: false,
      matchesExpectedLocale: true,
    };
  }

  const idMatches = text.match(INDONESIAN_MARKERS_RE) || [];
  const enMatches = text.match(ENGLISH_MARKERS_RE) || [];
  const hasId = idMatches.length > 0;
  const hasEn = enMatches.length > 0;

  if (hasId && hasEn) {
    return {
      detectedLanguage: 'MIXED',
      isMixed: true,
      matchesExpectedLocale: false,
      warning: 'Teks mencampur Bahasa Indonesia dan Bahasa Inggris (mixed language detected).',
    };
  }

  if (hasId) {
    const matchesExpectedLocale = expectedLocale ? expectedLocale === 'id' : true;
    return {
      detectedLanguage: 'id',
      isMixed: false,
      matchesExpectedLocale,
      warning: matchesExpectedLocale
        ? undefined
        : `Teks terdeteksi berbahasa Indonesia ('id'), sedangkan locale dokumen yang diminta '${expectedLocale}'.`,
    };
  }

  if (hasEn) {
    const matchesExpectedLocale = expectedLocale ? expectedLocale === 'en' : true;
    return {
      detectedLanguage: 'en',
      isMixed: false,
      matchesExpectedLocale,
      warning: matchesExpectedLocale
        ? undefined
        : `Text detected as English ('en'), while requested document locale is '${expectedLocale}'.`,
    };
  }

  return {
    detectedLanguage: 'UNKNOWN',
    isMixed: false,
    matchesExpectedLocale: true,
  };
}

// -----------------------------------------------------------------------------
// 2. NON-OVERLAPPING CALLOUT PIN RELAXATION (< 3.5% NUDGE ONLY)
// -----------------------------------------------------------------------------
export function relaxCalloutPins<T extends { xPercent?: number; yPercent?: number; calloutNumber?: number }>(
  pins: T[],
  minDistance: number = 3.5
): { nudgedCount: number; pins: T[] } {
  let nudgedCount = 0;
  const relaxed = pins.map((p) => ({ ...p }));
  const maxIterations = 5;

  for (let iter = 0; iter < maxIterations; iter++) {
    let movedThisPass = false;
    for (let i = 0; i < relaxed.length; i++) {
      const p1 = relaxed[i];
      if (typeof p1.xPercent !== 'number' || typeof p1.yPercent !== 'number') continue;

      for (let j = i + 1; j < relaxed.length; j++) {
        const p2 = relaxed[j];
        if (typeof p2.xPercent !== 'number' || typeof p2.yPercent !== 'number') continue;

        const dx = p2.xPercent - p1.xPercent;
        const dy = p2.yPercent - p1.yPercent;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Only shift when collision occurs (< minDistance); never reset to an artificial grid!
        if (dist < minDistance) {
          const overlap = minDistance - dist;
          const angle = dist > 0.001 ? Math.atan2(dy, dx) : ((j % 4) * Math.PI) / 2;
          const shiftX = Math.cos(angle) * (overlap + 0.1);
          const shiftY = Math.sin(angle) * (overlap + 0.1);

          p2.xPercent = Math.min(97, Math.max(3, Math.round((p2.xPercent + shiftX) * 10) / 10));
          p2.yPercent = Math.min(97, Math.max(3, Math.round((p2.yPercent + shiftY) * 10) / 10));

          nudgedCount += 1;
          movedThisPass = true;
        }
      }
    }
    if (!movedThisPass) break;
  }

  return { nudgedCount, pins: relaxed };
}

// -----------------------------------------------------------------------------
// 3. SCREENSHOT INTEGRITY & EXPLICIT ILLUSTRATION PLACEHOLDER (SIMULATED)
// -----------------------------------------------------------------------------
const escapeXml = (value: string | undefined | null): string =>
  (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/**
 * Builds an explicit, non-deceptive SVG placeholder labeled
 * "ILUSTRASI: screenshot tidak tersedia" (provenance: SIMULATED).
 */
export function buildMissingScreenshotPlaceholderDataUrl(input: {
  moduleId?: string;
  moduleName?: string;
  routePath?: string;
}): string {
  const width = 1280;
  const height = 720;
  const moduleMeta = [input.moduleId, input.moduleName, input.routePath].filter(Boolean).join(' · ');

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(
      MISSING_SCREENSHOT_LABEL
    )}">` +
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#0B0D12" />` +
    `<rect x="48" y="48" width="${width - 96}" height="${height - 96}" rx="12" fill="#11141B" stroke="#334155" stroke-width="2" stroke-dasharray="10 8" />` +
    `<rect x="${width / 2 - 110}" y="200" width="220" height="32" rx="6" fill="#2A1F0D" stroke="#F59E0B" stroke-width="1.5" />` +
    `<text x="${width / 2}" y="221" text-anchor="middle" fill="#FBBF24" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="13" font-weight="700">PROVENANCE: SIMULATED</text>` +
    `<circle cx="${width / 2}" cy="306" r="36" fill="#171B24" stroke="#475569" stroke-width="2" />` +
    `<line x1="${width / 2 - 18}" y1="288" x2="${width / 2 + 18}" y2="324" stroke="#94A3B8" stroke-width="3" stroke-linecap="round" />` +
    `<line x1="${width / 2 + 18}" y1="288" x2="${width / 2 - 18}" y2="324" stroke="#94A3B8" stroke-width="3" stroke-linecap="round" />` +
    `<text x="${width / 2}" y="392" text-anchor="middle" fill="#E8EAF0" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="26" font-weight="700">${escapeXml(
      MISSING_SCREENSHOT_LABEL
    )}</text>` +
    `<text x="${width / 2}" y="428" text-anchor="middle" fill="#8D94A5" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="15">Placeholder ilustrasi — tangkapan layar asli belum tersedia pada proses crawl.</text>` +
    (moduleMeta
      ? `<text x="${width / 2}" y="472" text-anchor="middle" fill="#64748B" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="14">${escapeXml(
          moduleMeta
        )}</text>`
      : '') +
    `</svg>`;

  const base64 =
    typeof globalThis.Buffer !== 'undefined'
      ? globalThis.Buffer.from(svg, 'utf8').toString('base64')
      : btoa(unescape(encodeURIComponent(svg)));

  return `data:image/svg+xml;base64,${base64}`;
}

export function isCorruptedOrBlankScreenshot(dataUrl: string | undefined | null): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return true;
  if (dataUrl.startsWith('/api/manual-assets/')) return false;
  if (dataUrl.startsWith('data:image/svg+xml')) return false;

  const base64Match = dataUrl.match(/^data:image\/[a-z0-9.+-]+;base64,(.+)$/i);
  if (!base64Match || !base64Match[1]) return true;

  const rawBytes = Buffer.from(base64Match[1], 'base64');
  if (rawBytes.length < 64) return true;

  // Check tiny frame or incomplete capture
  if (rawBytes.length < 500 && rawBytes.length > 0) return true;

  return false;
}

export function collectTraceabilityFindings(input: {
  discoveredFeatureModules?: Array<{ moduleId?: string; moduleName?: string }>;
  brdMatrixRows?: Array<{ ruleId?: string }>;
  validationRules?: Array<{ ruleId?: string }>;
  rtmRows?: SynthesizedRtmRow[];
  userManuals?: Array<{ moduleId?: string; moduleName?: string }>;
}): {
  traceFindings: TraceFinding[];
  annotatedRtmRows: CleanRtmRow[];
  mismatches: string[];
  referencedModuleIds: Set<string>;
  referencedBrdIds: Set<string>;
  referencedVrIds: Set<string>;
  testCasesWithoutRequirementCount: number;
  requirementsWithoutTcCount: number;
  orphanModulesCount: number;
} {
  const discoveredFeatureModules = Array.isArray(input.discoveredFeatureModules) ? input.discoveredFeatureModules : [];
  const brdMatrixRows = Array.isArray(input.brdMatrixRows) ? input.brdMatrixRows : [];
  const validationRules = Array.isArray(input.validationRules) ? input.validationRules : [];
  const rawRtmRows = Array.isArray(input.rtmRows) ? input.rtmRows : [];

  const mismatches: string[] = [];
  const traceFindings: TraceFinding[] = [];
  const moduleIds = new Set(discoveredFeatureModules.map((m) => m.moduleId).filter(Boolean));
  const brdIds = new Set(brdMatrixRows.map((b) => b.ruleId).filter(Boolean));
  const vrIds = new Set(validationRules.map((v) => v.ruleId).filter(Boolean));

  const referencedModuleIds = new Set<string>();
  const referencedBrdIds = new Set<string>();
  const referencedVrIds = new Set<string>();
  const missingModuleTargets = new Set<string>();
  let testCasesWithoutRequirementCount = 0;

  const annotatedRtmRows: CleanRtmRow[] = rawRtmRows.map((r, idx) => {
    const tcIdentifier = r.testId || `RTM_ROW_${idx + 1}`;
    let isUnlinked = false;

    if (!r.moduleId || !moduleIds.has(r.moduleId)) {
      const detail = `RTM [${tcIdentifier}] referenced invalid or missing moduleId "${r.moduleId || ''}".`;
      mismatches.push(detail);
      traceFindings.push({ type: 'MISSING_MODULE', id: tcIdentifier, detail });
      missingModuleTargets.add(r.moduleId || tcIdentifier);
      isUnlinked = true;
    } else {
      referencedModuleIds.add(r.moduleId);
    }

    if (!r.brdRef || !brdIds.has(r.brdRef)) {
      const detail = `RTM [${tcIdentifier}] referenced unlinked or missing brdRef "${r.brdRef || ''}".`;
      mismatches.push(detail);
      traceFindings.push({ type: 'MISSING_BRD_REF', id: tcIdentifier, detail });
      testCasesWithoutRequirementCount += 1;
      isUnlinked = true;
    } else {
      referencedBrdIds.add(r.brdRef);
    }

    if (!r.validationRef || !vrIds.has(r.validationRef)) {
      const detail = `RTM [${tcIdentifier}] referenced unlinked or missing validationRef "${r.validationRef || ''}".`;
      mismatches.push(detail);
      traceFindings.push({ type: 'ORPHAN_TC', id: tcIdentifier, detail });
      isUnlinked = true;
    } else {
      referencedVrIds.add(r.validationRef);
    }

    return {
      ...r,
      traceStatus: isUnlinked ? 'UNLINKED' : 'LINKED',
    };
  });

  for (const vr of validationRules) {
    if (!vr.ruleId || !referencedVrIds.has(vr.ruleId)) {
      const vrIdentifier = vr.ruleId || '(unnamed-vr)';
      const detail = `Validation rule [${vrIdentifier}] is not linked to any RTM test case.`;
      mismatches.push(detail);
      traceFindings.push({ type: 'ORPHAN_VR', id: vrIdentifier, detail });
    }
  }

  if (Array.isArray(input.userManuals)) {
    for (const m of input.userManuals) {
      if (!m.moduleId || !moduleIds.has(m.moduleId)) {
        const manualId = m.moduleId || m.moduleName || '(manual)';
        const detail = `User Manual [${m.moduleName}] lacked valid moduleId "${m.moduleId || ''}".`;
        mismatches.push(detail);
        traceFindings.push({ type: 'MISSING_MODULE', id: manualId, detail });
        missingModuleTargets.add(manualId);
      }
    }
  }

  const unlinkedRequirements = brdMatrixRows.filter((b) => !b.ruleId || !referencedBrdIds.has(b.ruleId));
  for (const req of unlinkedRequirements) {
    mismatches.push(`Requirement [${req.ruleId || '(unnamed-req)'}] has no linked RTM test case.`);
  }
  const requirementsWithoutTcCount = unlinkedRequirements.length;

  const unlinkedModules = discoveredFeatureModules.filter((m) => !m.moduleId || !referencedModuleIds.has(m.moduleId));
  for (const mod of unlinkedModules) {
    mismatches.push(`Module [${mod.moduleId || '(unnamed-mod)'}] (${mod.moduleName}) has no linked RTM test case.`);
  }
  const orphanModulesCount = unlinkedModules.length + missingModuleTargets.size;

  return {
    traceFindings,
    annotatedRtmRows,
    mismatches,
    referencedModuleIds,
    referencedBrdIds,
    referencedVrIds,
    testCasesWithoutRequirementCount,
    requirementsWithoutTcCount,
    orphanModulesCount,
  };
}

// -----------------------------------------------------------------------------
// 4. PREPARE CLEAN DOCUMENT MODEL (MASTER PRE-EXPORT GATE)
// -----------------------------------------------------------------------------
export function prepareCleanDocumentModel(
  rawState: CompiledSdlcState,
  locale: 'id' | 'en' = 'id'
): CleanDocumentModelResult {
  const languageWarnings: LanguageWarning[] = [];
  let blankScreenshotsPurged = 0;
  let calloutPinsNudged = 0;

  let sawId = false;
  let sawEn = false;
  let sawMixed = false;

  const inspectField = (entityPath: string, field: string, value: string | undefined | null): void => {
    if (!value || typeof value !== 'string') return;
    const det = detectTextLanguage(value, locale);
    if (det.detectedLanguage === 'id') sawId = true;
    else if (det.detectedLanguage === 'en') sawEn = true;
    else if (det.detectedLanguage === 'MIXED') sawMixed = true;

    if (det.isMixed || (!det.matchesExpectedLocale && det.detectedLanguage !== 'UNKNOWN')) {
      languageWarnings.push({
        entityPath,
        field,
        detectedLanguage: det.detectedLanguage,
        expectedLocale: locale,
        detail: det.warning || `Detected ${det.detectedLanguage} on ${entityPath}.${field}`,
      });
    }
  };

  // Deep clone state without mutating any textual content or creating synthetic records
  const state = JSON.parse(JSON.stringify(rawState)) as CleanDocumentState;

  // ---------------------------------------------------------------------------
  // A. READ-ONLY LANGUAGE INSPECTION (TEXT PRESERVED VERBATIM)
  // ---------------------------------------------------------------------------
  if (Array.isArray(state.brdMatrixRows)) {
    state.brdMatrixRows.forEach((b, idx) => {
      const path = `brdMatrixRows[${b.ruleId || idx}]`;
      inspectField(path, 'statement', b.statement);
      inspectField(path, 'targetKpi', b.targetKpi);
      inspectField(path, 'sourceMoMLine', b.sourceMoMLine);
    });
  }

  if (Array.isArray(state.validationRules)) {
    state.validationRules.forEach((vr, idx) => {
      const path = `validationRules[${vr.ruleId || idx}]`;
      inspectField(path, 'constraintExpression', vr.constraintExpression);
      inspectField(path, 'exactUiErrorString', vr.exactUiErrorString);
    });
  }

  if (Array.isArray(state.rtmRows)) {
    state.rtmRows.forEach((r, idx) => {
      const path = `rtmRows[${r.testId || idx}]`;
      inspectField(path, 'testTitle', r.testTitle);
      inspectField(path, 'expectedOutcome', r.expectedOutcome);
      inspectField(path, 'actualObservedResult', r.actualObservedResult);
    });
  }

  if (Array.isArray(state.testScenarios)) {
    state.testScenarios.forEach((s, idx) => {
      const path = `testScenarios[${s.scenarioId || idx}]`;
      inspectField(path, 'title', s.title);
      inspectField(path, 'description', s.description);
    });
  }

  if (Array.isArray(state.bugReports)) {
    state.bugReports.forEach((b, idx) => {
      const path = `bugReports[${b.bugId || idx}]`;
      inspectField(path, 'title', b.title);
      inspectField(path, 'expectedResult', b.expectedResult);
      inspectField(path, 'actualResult', b.actualResult);
      inspectField(path, 'recommendedFix', b.recommendedFix);
    });
  }

  if (Array.isArray(state.uatFlows)) {
    state.uatFlows.forEach((u, idx) => {
      const path = `uatFlows[${u.uatId || idx}]`;
      inspectField(path, 'businessScenarioTitle', u.businessScenarioTitle);
      inspectField(path, 'testerNotes', u.testerNotes);
      (u.endToEndJourneySteps || []).forEach((step, sIdx) => {
        inspectField(path, `endToEndJourneySteps[${sIdx}]`, step);
      });
    });
  }

  if (Array.isArray(state.userManuals)) {
    state.userManuals.forEach((m, idx) => {
      const path = `userManuals[${m.moduleId || idx}]`;
      inspectField(path, 'section1_OverviewAndPurpose.purposeSummary', m.section1_OverviewAndPurpose?.purposeSummary);
      (m.section3_ButtonsAndIconsDictionary?.buttons || []).forEach((btn, bIdx) => {
        inspectField(path, `buttons[${bIdx}].primaryPurpose`, btn.primaryPurpose);
        inspectField(path, `buttons[${bIdx}].howToUseAndImpact`, btn.howToUseAndImpact);
      });
      (m.section4_SearchAndFiltersDictionary?.filters || []).forEach((flt, fIdx) => {
        inspectField(path, `filters[${fIdx}].businessPurpose`, flt.businessPurpose);
      });
      (m.section5_TaskOrientedSops?.sops || []).forEach((sop, sIdx) => {
        inspectField(path, `sops[${sIdx}].sopTitle`, sop.sopTitle);
        inspectField(path, `sops[${sIdx}].expectedResult`, sop.expectedResult);
        (sop.steps || []).forEach((st, stIdx) => inspectField(path, `sops[${sIdx}].steps[${stIdx}]`, st));
      });
      (m.section6_TroubleshootingAndFaq?.faqs || []).forEach((faq, qIdx) => {
        inspectField(path, `faqs[${qIdx}].question`, faq.question);
        inspectField(path, `faqs[${qIdx}].answer`, faq.answer);
      });
    });
  }

  const detectedLanguage: DetectedLanguage =
    sawMixed || (sawId && sawEn)
      ? 'MIXED'
      : sawId
      ? 'id'
      : sawEn
      ? 'en'
      : 'UNKNOWN';

  // ---------------------------------------------------------------------------
  // B. CROSS-REFERENCE LINTER (REPORT GAPS HONESTLY; NEVER CREATE RECORDS)
  // ---------------------------------------------------------------------------
  const endpoints = state.discoveryResult?.apiEndpoints || (state as { discoveredApiEndpoints?: unknown[] }).discoveredApiEndpoints || [];

  if (!Array.isArray(state.discoveredFeatureModules)) state.discoveredFeatureModules = [];
  if (!Array.isArray(state.brdMatrixRows)) state.brdMatrixRows = [];
  if (!Array.isArray(state.validationRules)) state.validationRules = [];
  if (!Array.isArray(state.rtmRows)) state.rtmRows = [];

  const traceSummary = collectTraceabilityFindings({
    discoveredFeatureModules: state.discoveredFeatureModules,
    brdMatrixRows: state.brdMatrixRows,
    validationRules: state.validationRules,
    rtmRows: state.rtmRows,
    userManuals: state.userManuals,
  });
  state.rtmRows = traceSummary.annotatedRtmRows;
  const {
    traceFindings,
    mismatches,
    testCasesWithoutRequirementCount,
    requirementsWithoutTcCount,
    orphanModulesCount,
  } = traceSummary;
  const unlinkedModules = state.discoveredFeatureModules.filter(
    (m) => !m.moduleId || !traceSummary.referencedModuleIds.has(m.moduleId)
  );

  // ---------------------------------------------------------------------------
  // C. SCREENSHOT INTEGRITY GUARD -> EXPLICIT SIMULATED PLACEHOLDER
  // ---------------------------------------------------------------------------
  state.discoveredFeatureModules = state.discoveredFeatureModules.map((fm) => {
    if (isCorruptedOrBlankScreenshot(fm.screenshotDataUrl)) {
      blankScreenshotsPurged += 1;
      return {
        ...fm,
        screenshotDataUrl: buildMissingScreenshotPlaceholderDataUrl({
          moduleId: fm.moduleId,
          moduleName: fm.moduleName,
          routePath: fm.routePath,
        }),
        screenshotProvenance: 'SIMULATED',
      };
    }
    return fm;
  });

  if (Array.isArray(state.userManuals)) {
    state.userManuals = state.userManuals.map((um) => {
      if (isCorruptedOrBlankScreenshot(um.screenshotDataUrl)) {
        blankScreenshotsPurged += 1;
        return {
          ...um,
          screenshotDataUrl: buildMissingScreenshotPlaceholderDataUrl({
            moduleId: um.moduleId,
            moduleName: um.moduleName,
            routePath: um.routePath,
          }),
          screenshotProvenance: 'SIMULATED',
        };
      }
      return um;
    });
  }

  // ---------------------------------------------------------------------------
  // D. NON-OVERLAPPING CALLOUT PIN RELAXATION (< 3.5% NUDGE ONLY)
  // ---------------------------------------------------------------------------
  if (Array.isArray(state.userManuals)) {
    state.userManuals = state.userManuals.map((um) => {
      if (Array.isArray(um.visualCalloutPins) && um.visualCalloutPins.length > 1) {
        const { nudgedCount, pins } = relaxCalloutPins(um.visualCalloutPins, 3.5);
        calloutPinsNudged += nudgedCount;
        return { ...um, visualCalloutPins: pins };
      }
      return um;
    });
  }

  if (Array.isArray(state.discoveredFeatureModules)) {
    state.discoveredFeatureModules = state.discoveredFeatureModules.map((fm) => {
      if (Array.isArray(fm.customCalloutPins) && fm.customCalloutPins.length > 1) {
        const { nudgedCount, pins } = relaxCalloutPins(fm.customCalloutPins, 3.5);
        calloutPinsNudged += nudgedCount;
        return { ...fm, customCalloutPins: pins };
      }
      return fm;
    });
  }

  // ---------------------------------------------------------------------------
  // E. HONEST QUALITY GATE LINT REPORT
  // ---------------------------------------------------------------------------
  const totalEntities =
    state.discoveredFeatureModules.length +
    state.brdMatrixRows.length +
    state.validationRules.length +
    state.rtmRows.length;

  const totalFindingsCount =
    traceFindings.length + requirementsWithoutTcCount + unlinkedModules.length;
  const isZeroFindings = totalFindingsCount === 0 && mismatches.length === 0;
  const orphanCount = traceFindings.length;
  const matchedCount = Math.max(0, totalEntities - Math.min(totalEntities, totalFindingsCount));

  let crossReferenceRatePercent: number | null = null;
  if (totalEntities > 0) {
    if (isZeroFindings) {
      crossReferenceRatePercent = 100;
    } else {
      const computed = Math.round((matchedCount / totalEntities) * 100);
      crossReferenceRatePercent = Math.min(99, Math.max(0, computed));
    }
  }

  const summary =
    totalEntities === 0
      ? 'Belum ada entitas traceability untuk diverifikasi.'
      : isZeroFindings
      ? '100% cross-reference (0 temuan: 0 TC tanpa requirement, 0 requirement tanpa TC, 0 modul yatim).'
      : `Ditemukan ${totalFindingsCount} gap traceability: ${testCasesWithoutRequirementCount} TC tanpa requirement, ${requirementsWithoutTcCount} requirement tanpa TC, ${orphanModulesCount} modul yatim (${traceFindings.length} trace findings).`;

  const humanVerifiedCount =
    state.discoveredFeatureModules.filter((m) => m.curationProvenance === 'HUMAN_VERIFIED').length +
    state.brdMatrixRows.filter((b) => b.curationProvenance === 'HUMAN_VERIFIED').length +
    (state.userManuals || []).filter((u) => u.curationProvenance === 'HUMAN_VERIFIED').length;

  const lintReport: CrossReferenceLintReport = {
    valid: isZeroFindings,
    totalEntities,
    matchedCount,
    orphanCount,
    traceFindings,
    testCasesWithoutRequirementCount,
    requirementsWithoutTcCount,
    orphanModulesCount,
    crossReferenceRatePercent,
    summary,
    mismatches,
    idCoverage: {
      modulesCount: state.discoveredFeatureModules.length,
      requirementsCount: state.brdMatrixRows.length,
      validationRulesCount: state.validationRules.length,
      endpointsCount: endpoints.length,
      testCasesCount: state.rtmRows.length,
    },
    humanVerifiedCount,
  };

  return {
    cleanState: state,
    lintReport,
    traceFindings,
    detectedLanguage,
    languageWarnings,
    blankScreenshotsPurged,
    calloutPinsNudged,
    humanVerifiedCount,
  };
}

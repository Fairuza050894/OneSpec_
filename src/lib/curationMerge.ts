/**
 * Isomorphic anti-overwrite merge guard for Technical Writer HUMAN_VERIFIED overrides.
 * Safely merges saved overrides, hidden/moved callout pins, and Corporate DOCX metadata
 * into freshly crawled or recompiled CompiledSdlcState without importing Node filesystem modules.
 */

import type {
  CorporateDocMetadata,
  CuratedPinAdjustment,
  HumanCuratedOverride,
  ProjectCurationBundle,
} from '@/types/curation';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type {
  BrdMatrixRow,
  FeatureModuleSurface,
  ValidationRuleContract,
  VisualCalloutPinItem,
} from '@/types/sdlc';
import type { Iso26514ModuleManual } from '@/services/iso26514UserManualService';

export function computeModuleSourceFingerprint(mod: {
  moduleName?: string;
  routePath?: string;
  toolbarButtons?: string[];
  interactiveButtons?: string[] | number;
  searchFilterSelectors?: string[];
  tableColumns?: string[];
}): string {
  const btns = Array.isArray(mod.toolbarButtons)
    ? mod.toolbarButtons.join(',')
    : Array.isArray(mod.interactiveButtons)
    ? mod.interactiveButtons.join(',')
    : '';
  const flts = Array.isArray(mod.searchFilterSelectors) ? mod.searchFilterSelectors.join(',') : '';
  const cols = Array.isArray(mod.tableColumns) ? mod.tableColumns.join(',') : '';
  return `${mod.routePath || '/'}|${btns}|${flts}|${cols}`;
}

function toVisualCalloutPins(pins: CuratedPinAdjustment[]): VisualCalloutPinItem[] {
  return pins
    .filter((p) => !p.hidden)
    .map((p) => ({
      calloutNumber: p.calloutNumber,
      label: p.label,
      kind: p.kind,
      xPercent: Math.max(0, Math.min(100, Number(p.xPercent) || 0)),
      yPercent: Math.max(0, Math.min(100, Number(p.yPercent) || 0)),
      summary: p.summary || p.label,
    }));
}

export function mergeHumanCurationsIntoState(
  state: CompiledSdlcState,
  bundle?: ProjectCurationBundle | null
): CompiledSdlcState {
  if (!bundle) return state;

  const overrides = Array.isArray(bundle.overrides) ? bundle.overrides : [];
  const nextCorpMeta: CorporateDocMetadata | undefined = bundle.corporateMetadata
    ? { ...state.corporateDocMetadata, ...bundle.corporateMetadata }
    : state.corporateDocMetadata;

  if (overrides.length === 0 && !nextCorpMeta) {
    return state;
  }

  const annotatedOverrides: HumanCuratedOverride[] = overrides.map((ov) => ({ ...ov }));
  const byModule = new Map<string, HumanCuratedOverride[]>();
  const brdOverrides = new Map<string, HumanCuratedOverride>();

  for (const ov of annotatedOverrides) {
    const modKey = ov.moduleId || ov.entityKey;
    const list = byModule.get(modKey) || [];
    list.push(ov);
    byModule.set(modKey, list);

    if (ov.field === 'businessRule' && ov.entityKey) {
      brdOverrides.set(ov.entityKey, ov);
    }
  }

  const nextFeatureModules = (state.discoveredFeatureModules || []).map((fm) => {
    const modOverrides = [
      ...(byModule.get(fm.moduleId) || []),
      ...(byModule.get(fm.routePath) || []),
    ];
    if (modOverrides.length === 0) return fm;

    const currentFp = computeModuleSourceFingerprint(fm);
    let drifted = false;
    let updated = { ...fm };
    let latestVerifier = modOverrides[modOverrides.length - 1];

    for (const ov of modOverrides) {
      if (ov.sourceFingerprint && ov.sourceFingerprint !== currentFp) {
        ov.sourceDriftDetected = true;
        drifted = true;
      }
      latestVerifier = ov;

      if (ov.field === 'title' && typeof ov.value === 'string' && ov.value.trim()) {
        updated.moduleName = ov.value;
        updated.pageHeading = ov.value;
      } else if (ov.field === 'narrative' && typeof ov.value === 'string') {
        (updated as Record<string, unknown>).humanPlainSummary = ov.value;
      } else if (ov.field === 'prerequisites' && typeof ov.value === 'string') {
        updated.curationPrerequisites = ov.value;
      } else if (ov.field === 'calloutPins' && Array.isArray(ov.value)) {
        const rawPins = ov.value as CuratedPinAdjustment[];
        updated.allCuratedPins = rawPins;
        updated.customCalloutPins = toVisualCalloutPins(rawPins);
      }
    }

    updated.curationProvenance = 'HUMAN_VERIFIED';
    updated.curationVerifiedBy = latestVerifier.verifiedBy;
    updated.curationVerifiedAt = latestVerifier.verifiedAt;
    if (drifted) updated.sourceDriftDetected = true;
    return updated;
  });

  const nextBrdRows = (state.brdMatrixRows || []).map((row) => {
    const ov = brdOverrides.get(row.ruleId) || (row.moduleName ? brdOverrides.get(row.moduleName) : undefined);
    if (!ov || typeof ov.value !== 'string') return row;
    return {
      ...row,
      statement: ov.value,
      curationProvenance: 'HUMAN_VERIFIED' as const,
      verifiedBy: ov.verifiedBy,
      verifiedAt: ov.verifiedAt,
    };
  });

  const applyManualOverrides = (um: Iso26514ModuleManual): Iso26514ModuleManual => {
    const modOverrides = [
      ...(byModule.get(um.moduleId) || []),
      ...(byModule.get(um.routePath) || []),
    ];
    if (modOverrides.length === 0) return um;

    const matchingFm = nextFeatureModules.find(
      (fm) => fm.moduleId === um.moduleId || fm.routePath === um.routePath
    );
    let nextManual: Iso26514ModuleManual = {
      ...um,
      section1_OverviewAndPurpose: { ...um.section1_OverviewAndPurpose },
      section3_ButtonsAndIconsDictionary: {
        ...um.section3_ButtonsAndIconsDictionary,
        buttons: [...(um.section3_ButtonsAndIconsDictionary?.buttons || [])],
      },
      section5_TaskOrientedSops: {
        ...um.section5_TaskOrientedSops,
        sops: [...(um.section5_TaskOrientedSops?.sops || [])],
      },
      section7_BusinessLogicAndStateRules: {
        ...um.section7_BusinessLogicAndStateRules,
        coreBusinessRules: [...(um.section7_BusinessLogicAndStateRules?.coreBusinessRules || [])],
      },
    };
    let latestVerifier = modOverrides[modOverrides.length - 1];

    for (const ov of modOverrides) {
      latestVerifier = ov;
      if (ov.field === 'title' && typeof ov.value === 'string' && ov.value.trim()) {
        nextManual.moduleName = ov.value;
      } else if (ov.field === 'narrative' && typeof ov.value === 'string') {
        nextManual.section1_OverviewAndPurpose.purposeSummary = ov.value;
      } else if (ov.field === 'prerequisites' && typeof ov.value === 'string') {
        nextManual.section1_OverviewAndPurpose.whenToUse = ov.value;
      } else if (ov.field === 'sopSteps' && Array.isArray(ov.value)) {
        const steps = (ov.value as unknown[]).filter((step): step is string => typeof step === 'string');
        nextManual.section5_TaskOrientedSops.sops = nextManual.section5_TaskOrientedSops.sops.map((sop, index) => index === 0 ? { ...sop, steps } : sop);
      } else if (ov.field === 'prerequisites' && Array.isArray(ov.value)) {
        nextManual.section1_OverviewAndPurpose.whenToUse = ov.value.join('\n');
      } else if (ov.field === 'narrative' && typeof ov.value === 'string' && ov.entityKey === `${um.moduleId}:businessNotes`) {
        nextManual.section1_OverviewAndPurpose.purposeSummary = ov.value;
      } else if (ov.field === 'buttonDescription') {
        if (typeof ov.value === 'object' && !Array.isArray(ov.value)) {
          const btnMap = ov.value as Record<string, string>;
          nextManual.section3_ButtonsAndIconsDictionary.buttons =
            nextManual.section3_ButtonsAndIconsDictionary.buttons.map((b) =>
              btnMap[b.buttonName]
                ? { ...b, primaryPurpose: btnMap[b.buttonName] }
                : b
            );
        } else if (typeof ov.value === 'string' && ov.entityKey.startsWith('BTN:')) {
          const targetBtn = ov.entityKey.slice(4);
          nextManual.section3_ButtonsAndIconsDictionary.buttons =
            nextManual.section3_ButtonsAndIconsDictionary.buttons.map((b) =>
              b.buttonName === targetBtn ? { ...b, primaryPurpose: ov.value as string } : b
            );
        }
      } else if (ov.field === 'businessRule' && typeof ov.value === 'string') {
        const rules = nextManual.section7_BusinessLogicAndStateRules.coreBusinessRules;
        if (rules.length > 0) {
          nextManual.section7_BusinessLogicAndStateRules.coreBusinessRules = rules.map((r, idx) =>
            r.ruleCode === ov.entityKey || (ov.entityKey === um.moduleId && idx === 0)
              ? { ...r, plainHumanCondition: ov.value as string, logicExplanation: ov.value as string }
              : r
          );
        }
      } else if (ov.field === 'calloutPins' && Array.isArray(ov.value)) {
        nextManual.visualCalloutPins = toVisualCalloutPins(ov.value as CuratedPinAdjustment[]);
      }
    }

    nextManual.curationProvenance = 'HUMAN_VERIFIED';
    nextManual.verifiedBy = latestVerifier.verifiedBy;
    nextManual.verifiedAt = latestVerifier.verifiedAt;
    if (matchingFm?.sourceDriftDetected) {
      nextManual.sourceDriftDetected = true;
    }
    return nextManual;
  };

  const nextUserManuals = Array.isArray(state.userManuals)
    ? state.userManuals.map(applyManualOverrides)
    : undefined;

  const nextKgSummary = state.knowledgeGraphSummary
    ? {
        ...state.knowledgeGraphSummary,
        azDocumentationLibrary: state.knowledgeGraphSummary.azDocumentationLibrary
          ? {
              ...state.knowledgeGraphSummary.azDocumentationLibrary,
              book1NonTechnical: state.knowledgeGraphSummary.azDocumentationLibrary.book1NonTechnical
                ? {
                    ...state.knowledgeGraphSummary.azDocumentationLibrary.book1NonTechnical,
                    featureManuals: (
                      state.knowledgeGraphSummary.azDocumentationLibrary.book1NonTechnical.featureManuals || []
                    ).map((entry) => ({
                      ...entry,
                      moduleName:
                        nextFeatureModules.find((f) => f.routePath === entry.routePath)?.moduleName ||
                        entry.moduleName,
                      iso26514Manual: entry.iso26514Manual
                        ? applyManualOverrides(entry.iso26514Manual)
                        : entry.iso26514Manual,
                    })),
                  }
                : state.knowledgeGraphSummary.azDocumentationLibrary.book1NonTechnical,
            }
          : state.knowledgeGraphSummary.azDocumentationLibrary,
      }
    : state.knowledgeGraphSummary;

  return {
    ...state,
    corporateDocMetadata: nextCorpMeta,
    humanCurations: annotatedOverrides,
    discoveredFeatureModules: nextFeatureModules,
    brdMatrixRows: nextBrdRows,
    userManuals: nextUserManuals,
    knowledgeGraphSummary: nextKgSummary,
  };
}

function looksIndonesianSentence(text: string | undefined | null): boolean {
  if (!text) return false;
  return /\b(Halaman\s+"|Halaman ini|Gunakan\s+(?:menu|setiap|halaman|fitur)|Pengguna\s+(?:terautentikasi|wajib)|layar\s+operasional|menampilkan\s+(?:data|tabel|kartu|ringkasan)|memastikan\s+bahwa|tidak\s+tersedia|tidak\s+diizinkan|wajib\s+diisi|pada\s+modul|pada\s+aplikasi|berfungsi\s+sebagai|tombol\s+ini|klik\s+tombol)\b/i.test(
    text
  );
}

/**
 * Deterministically builds editable callout pins for Pin Studio whenever a module
 * has saved overrides, visual callout pins, or harvested UI controls.
 */
export function buildAutoSeededPinsForModule(
  mod: FeatureModuleSurface,
  manualPins?: VisualCalloutPinItem[],
  locale: 'id' | 'en' = 'en'
): CuratedPinAdjustment[] {
  if (Array.isArray(mod.allCuratedPins) && mod.allCuratedPins.length > 0) {
    return mod.allCuratedPins.map((p) => ({ ...p }));
  }

  const basePins =
    Array.isArray(mod.customCalloutPins) && mod.customCalloutPins.length > 0
      ? mod.customCalloutPins
      : Array.isArray(manualPins) && manualPins.length > 0
      ? manualPins
      : [];

  if (basePins.length > 0) {
    return basePins.map((p) => ({
      calloutNumber: p.calloutNumber,
      label: p.label,
      kind: p.kind,
      xPercent: Math.max(2, Math.min(98, Number(p.xPercent) || 50)),
      yPercent: Math.max(2, Math.min(98, Number(p.yPercent) || 35)),
      summary: p.summary || p.label,
      hidden: false,
    }));
  }

  const seeded: CuratedPinAdjustment[] = [];
  const pushPin = (
    label: string,
    kind: CuratedPinAdjustment['kind'],
    xPct?: number,
    yPct?: number,
    summary?: string
  ) => {
    const cleanLabel = (label || '').trim();
    if (!cleanLabel) return;
    if (seeded.some((s) => s.label.toLowerCase() === cleanLabel.toLowerCase())) return;
    const idx = seeded.length;
    seeded.push({
      calloutNumber: idx + 1,
      label: cleanLabel,
      kind,
      xPercent:
        typeof xPct === 'number' && Number.isFinite(xPct)
          ? Math.max(4, Math.min(96, Math.round(xPct * 10) / 10))
          : 18 + (idx % 4) * 20,
      yPercent:
        typeof yPct === 'number' && Number.isFinite(yPct)
          ? Math.max(6, Math.min(94, Math.round(yPct * 10) / 10))
          : 22 + Math.floor(idx / 4) * 22,
      summary: summary || cleanLabel,
      hidden: false,
    });
  };

  for (const ctrl of mod.screenControlsCatalog || []) {
    const kind: CuratedPinAdjustment['kind'] =
      ctrl.controlType === 'FILTER_CONTROL' || ctrl.controlType === 'SEARCH_INPUT'
        ? 'FILTER'
        : ctrl.controlType === 'SUB_TAB'
        ? 'SUB_TAB'
        : 'BUTTON';
    pushPin(ctrl.controlName, kind, ctrl.xPercent, ctrl.yPercent, ctrl.availableOptionsOrSample);
    if (seeded.length >= 6) break;
  }

  for (const btn of mod.toolbarButtons || []) {
    if (seeded.length >= 6) break;
    pushPin(btn, 'BUTTON', 78 - seeded.length * 10, 20);
  }

  for (const tab of mod.subTabsCatalog || []) {
    if (seeded.length >= 6) break;
    pushPin(tab.tabName, 'SUB_TAB', 26 + seeded.length * 14, 14);
  }

  for (const inp of mod.formsAndModals?.[0]?.inputs || []) {
    if (seeded.length >= 6) break;
    pushPin(inp.labelText || inp.name, 'FILTER', 32 + seeded.length * 12, 46);
  }

  if (seeded.length === 0) {
    pushPin(
      mod.pageHeading || mod.moduleName || (locale === 'id' ? 'Aksi Utama' : 'Primary Action'),
      'BUTTON',
      50,
      32,
      locale === 'id'
        ? `Titik aksi utama pada ${mod.moduleName}`
        : `Primary action target on ${mod.moduleName}`
    );
  }

  return seeded;
}

export interface ModuleDraftCopyResult {
  title: string;
  narrative: string;
  prerequisites: string;
  businessRule: string;
  buttonTargetName: string;
  buttonDescription: string;
}

/**
 * Generates clean, prefilled EN/ID documentation drafts for Step 03 Technical Writer Studio
 * without leaking Indonesian copy when locale === 'en', while honoring HUMAN_VERIFIED locks.
 */
export function buildLocalizedModuleDraftCopy(params: {
  mod: FeatureModuleSurface;
  manual?: Iso26514ModuleManual | null;
  brdRows?: BrdMatrixRow[];
  validationRules?: ValidationRuleContract[];
  locale: 'id' | 'en';
}): ModuleDraftCopyResult {
  const { mod, manual, brdRows = [], validationRules = [], locale } = params;
  const isId = locale === 'id';
  const isVerified = mod.curationProvenance === 'HUMAN_VERIFIED';

  const pick = (candidate: string | undefined | null, fallback: string): string => {
    const clean = (candidate || '').trim();
    if (!clean) return fallback;
    if (isVerified) return clean;
    if (!isId && (manual?.locale === 'id' || looksIndonesianSentence(clean))) {
      return fallback;
    }
    if (isId && manual?.locale === 'en' && !looksIndonesianSentence(clean)) {
      return fallback;
    }
    return clean;
  };

  const title = (manual?.moduleName || mod.moduleName || '').trim() || mod.moduleId;
  const colsPreview = (mod.tableColumns || []).slice(0, 4).join(', ');
  const primaryBtn =
    manual?.section3_ButtonsAndIconsDictionary?.buttons?.[0]?.buttonName ||
    mod.toolbarButtons?.[0] ||
    mod.screenControlsCatalog?.[0]?.controlName ||
    (isId ? 'Aksi Utama' : 'Primary Action');

  const fallbackNarrative = isId
    ? `Halaman "${title}" (${mod.routePath}) merupakan layar operasional untuk mengelola data${
        colsPreview ? ` (${colsPreview})` : ''
      }, menerapkan filter pencarian, dan menjalankan aksi "${primaryBtn}".`
    : `The "${title}" screen (${mod.routePath}) is an operational workspace used to review records${
        colsPreview ? ` (${colsPreview})` : ''
      }, apply filters, and trigger "${primaryBtn}".`;

  const narrative = pick(
    manual?.section1_OverviewAndPurpose?.purposeSummary ||
      (mod as { humanPlainSummary?: string }).humanPlainSummary,
    fallbackNarrative
  );

  const fallbackPrereq = isId
    ? `Pengguna harus sudah terautentikasi dengan hak akses ke rute ${mod.routePath}. Buka layar ini sebelum membuat perubahan atau validasi data "${title}".`
    : `User must hold an authenticated session with permission to access ${mod.routePath}. Open this screen when reviewing, filtering, or updating "${title}" records.`;

  const prerequisites = pick(
    mod.curationPrerequisites || manual?.section1_OverviewAndPurpose?.whenToUse,
    fallbackPrereq
  );

  const rawRuleCandidate =
    manual?.section7_BusinessLogicAndStateRules?.coreBusinessRules?.[0]?.plainHumanCondition ||
    brdRows.find((r) => r.moduleName === mod.moduleName)?.statement ||
    validationRules
      .map((v) => v.constraintExpression || v.exactUiErrorString)
      .find((s) => Boolean(s)) ||
    '';

  const fallbackRule = isId
    ? `Setiap perubahan pada modul "${title}" (${mod.routePath}) wajib lolos validasi input dan otorisasi peran sebelum disimpan.`
    : `All state changes submitted from "${title}" (${mod.routePath}) must pass field validation and role authorization checks prior to persistence.`;

  const businessRule = pick(rawRuleCandidate, fallbackRule);

  const fallbackButtonDesc = isId
    ? `Menjalankan aksi "${primaryBtn}" pada modul "${title}" sesuai hak akses pengguna aktif.`
    : `Executes "${primaryBtn}" on "${title}" (${mod.routePath}) according to active session permissions.`;

  const buttonDescription = pick(
    manual?.section3_ButtonsAndIconsDictionary?.buttons?.[0]?.primaryPurpose,
    fallbackButtonDesc
  );

  return {
    title,
    narrative,
    prerequisites,
    businessRule,
    buttonTargetName: primaryBtn,
    buttonDescription,
  };
}

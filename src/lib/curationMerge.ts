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
import type { VisualCalloutPinItem } from '@/types/sdlc';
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

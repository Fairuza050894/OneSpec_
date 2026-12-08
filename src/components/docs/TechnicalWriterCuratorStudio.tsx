'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileSignature,
  Info,
  Lock,
  Move,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type {
  CorporateDocMetadata,
  CuratedPinAdjustment,
  HumanCuratedOverride,
  ProjectCurationBundle,
} from '@/types/curation';
import { useStudioLocale } from '@/lib/i18n';
import {
  buildAutoSeededPinsForModule,
  buildLocalizedModuleDraftCopy,
  computeModuleSourceFingerprint,
  mergeHumanCurationsIntoState,
} from '@/lib/curationMerge';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { ModuleScreenshot } from '@/components/shared/ModuleScreenshot';
import {
  buildFeatureModuleWireframeEncodedSvgDataUrl,
  isBlankOrMissingScreenshot,
} from '@/lib/featureModuleBlueprint';

export interface TechnicalWriterCuratorStudioProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  compiledState: CompiledSdlcState | null;
  onStateCurated: (nextState: CompiledSdlcState, bundle: ProjectCurationBundle) => void;
}

const DEFAULT_CORP_META: CorporateDocMetadata = {
  companyName: '',
  documentCode: 'DOC-ONESPEC-2026',
  department: 'Product & QA Engineering',
  author: 'Technical Writer',
  reviewer: 'Lead QA Engineer',
  approver: 'VP of Engineering',
};

function clampPercent(raw: string): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.max(0, Math.min(100, num)) * 10) / 10;
}

export function TechnicalWriterCuratorStudio({
  isOpen,
  onClose,
  projectId,
  compiledState,
  onStateCurated,
}: TechnicalWriterCuratorStudioProps) {
  const { locale, copy } = useStudioLocale();
  const c = copy.curatorStudio;

  const modules = useMemo(
    () => compiledState?.discoveredFeatureModules ?? [],
    [compiledState?.discoveredFeatureModules]
  );
  const manuals = useMemo(
    () => compiledState?.userManuals ?? [],
    [compiledState?.userManuals]
  );

  const [selectedModId, setSelectedModId] = useState<string>(modules[0]?.moduleId || 'MOD-01');
  const [verifierName, setVerifierName] = useState<string>('Technical Writer Lead');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [shotLoadError, setShotLoadError] = useState<boolean>(false);
  const [hydrationVersion, setHydrationVersion] = useState<number>(0);

  const [corpMeta, setCorpMeta] = useState<CorporateDocMetadata>({
    ...DEFAULT_CORP_META,
    ...compiledState?.corporateDocMetadata,
  });

  const activeMod = useMemo(
    () => modules.find((m) => m.moduleId === selectedModId) || modules[0] || null,
    [modules, selectedModId]
  );
  const activeManual = useMemo(
    () =>
      manuals.find((u) => u.moduleId === activeMod?.moduleId || u.routePath === activeMod?.routePath) ||
      null,
    [manuals, activeMod]
  );

  const [titleDraft, setTitleDraft] = useState<string>('');
  const [narrativeDraft, setNarrativeDraft] = useState<string>('');
  const [prereqDraft, setPrereqDraft] = useState<string>('');
  const [ruleDraft, setRuleDraft] = useState<string>('');
  const [buttonDraft, setButtonDraft] = useState<string>('');
  const [buttonTargetName, setButtonTargetName] = useState<string>('');
  const [pinsDraft, setPinsDraft] = useState<CuratedPinAdjustment[]>([]);
  const [draggingPin, setDraggingPin] = useState<number | null>(null);
  const imageStageRef = useRef<HTMLDivElement | null>(null);
  const ruleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastHydratedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      lastHydratedKeyRef.current = null;
      setStatusMessage(null);
      setErrorMessage(null);
      setDraggingPin(null);
      return;
    }
    if (modules.length > 0 && !modules.some((m) => m.moduleId === selectedModId)) {
      setSelectedModId(modules[0].moduleId);
    }
  }, [isOpen, modules, selectedModId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  useEffect(() => {
    setCorpMeta({
      ...DEFAULT_CORP_META,
      ...(compiledState?.corporateDocMetadata || {}),
    });
  }, [compiledState?.corporateDocMetadata, projectId]);

  useEffect(() => {
    setShotLoadError(false);
  }, [activeMod?.moduleId, activeMod?.screenshotDataUrl]);

  // Only re-hydrate form & pin drafts when opening, switching module/locale, or explicitly reverting.
  // This prevents saving corporate metadata or pins from wiping unsaved edits in other fields.
  useEffect(() => {
    if (!isOpen || !activeMod) return;
    const hydrationKey = `${activeMod.moduleId}::${locale}::${hydrationVersion}`;
    if (lastHydratedKeyRef.current === hydrationKey) return;
    lastHydratedKeyRef.current = hydrationKey;

    const prefilled = buildLocalizedModuleDraftCopy({
      mod: activeMod,
      manual: activeManual,
      brdRows: compiledState?.brdMatrixRows,
      validationRules: compiledState?.validationRules,
      locale,
    });
    setTitleDraft(prefilled.title);
    setNarrativeDraft(prefilled.narrative);
    setPrereqDraft(prefilled.prerequisites);
    setRuleDraft(prefilled.businessRule);
    setButtonTargetName(prefilled.buttonTargetName);
    setButtonDraft(prefilled.buttonDescription);

    setPinsDraft(
      buildAutoSeededPinsForModule(activeMod, activeManual?.visualCalloutPins, locale)
    );

    if (ruleTextareaRef.current) {
      ruleTextareaRef.current.scrollTop = 0;
    }
  }, [
    isOpen,
    activeMod,
    activeManual,
    compiledState?.brdMatrixRows,
    compiledState?.validationRules,
    locale,
    hydrationVersion,
  ]);

  if (!isOpen) return null;

  const safeProjectId = projectId || compiledState?.appName || 'active-project';
  const effectiveVerifier = verifierName.trim() || 'Technical Writer Lead';

  const applyAndNotify = (bundle: ProjectCurationBundle, notice?: string) => {
    if (compiledState) {
      const next = mergeHumanCurationsIntoState(compiledState, bundle);
      onStateCurated(next, bundle);
    }
    setErrorMessage(null);
    if (notice) setStatusMessage(notice);
  };

  const submitCurationRequest = async (
    method: 'POST' | 'DELETE',
    payload: Record<string, unknown>,
    successNotice: string,
    onSuccessExtra?: () => void
  ) => {
    setIsSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/workspace/curations', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        bundle?: ProjectCurationBundle;
        error?: string;
        message?: string;
      } | null;

      if (!res.ok || !json?.success || !json.bundle) {
        const reason =
          json?.error ||
          json?.message ||
          (locale === 'id'
            ? `Gagal menyimpan perubahan (HTTP ${res.status}).`
            : `Failed to save curation changes (HTTP ${res.status}).`);
        setErrorMessage(reason);
        return;
      }

      onSuccessExtra?.();
      applyAndNotify(json.bundle, successNotice);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : locale === 'id'
          ? 'Terjadi kesalahan jaringan saat menyimpan kurasi.'
          : 'Network error while saving curation changes.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveCorporateProfile = async () => {
    await submitCurationRequest(
      'POST',
      {
        projectId: safeProjectId,
        action: 'SAVE_CORPORATE_METADATA',
        corporateMetadata: { ...corpMeta, verifiedBy: effectiveVerifier },
      },
      c.savedNotice
    );
  };

  const handleSaveModuleOverrides = async () => {
    if (!activeMod) return;
    const fp = computeModuleSourceFingerprint(activeMod);
    const overrides: Array<Omit<HumanCuratedOverride, 'projectId' | 'verifiedAt' | 'provenance'>> = [
      { moduleId: activeMod.moduleId, entityKey: activeMod.moduleId, field: 'title', value: titleDraft, verifiedBy: effectiveVerifier, sourceFingerprint: fp },
      { moduleId: activeMod.moduleId, entityKey: activeMod.moduleId, field: 'narrative', value: narrativeDraft, verifiedBy: effectiveVerifier, sourceFingerprint: fp },
      { moduleId: activeMod.moduleId, entityKey: activeMod.moduleId, field: 'prerequisites', value: prereqDraft, verifiedBy: effectiveVerifier, sourceFingerprint: fp },
      { moduleId: activeMod.moduleId, entityKey: activeMod.moduleId, field: 'businessRule', value: ruleDraft, verifiedBy: effectiveVerifier, sourceFingerprint: fp },
      ...(buttonTargetName
        ? [{ moduleId: activeMod.moduleId, entityKey: `BTN:${buttonTargetName}`, field: 'buttonDescription' as const, value: buttonDraft, verifiedBy: effectiveVerifier, sourceFingerprint: fp }]
        : []),
    ];

    await submitCurationRequest(
      'POST',
      {
        projectId: safeProjectId,
        action: 'SAVE_BATCH',
        overrides,
      },
      c.savedNotice
    );
  };

  const handleSavePinLayout = async () => {
    if (!activeMod) return;
    const fp = computeModuleSourceFingerprint(activeMod);
    await submitCurationRequest(
      'POST',
      {
        projectId: safeProjectId,
        action: 'UPSERT_OVERRIDE',
        override: {
          moduleId: activeMod.moduleId,
          entityKey: `PIN-${activeMod.moduleId}`,
          field: 'calloutPins',
          value: pinsDraft,
          verifiedBy: effectiveVerifier,
          sourceFingerprint: fp,
        },
      },
      c.savedNotice
    );
  };

  const handleRevertModule = async () => {
    if (!activeMod) return;
    await submitCurationRequest(
      'DELETE',
      {
        projectId: safeProjectId,
        moduleId: activeMod.moduleId,
      },
      c.revertAutoBtn,
      () => {
        setHydrationVersion((v) => v + 1);
      }
    );
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPin === null || !imageStageRef.current) return;
    const rect = imageStageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.round(Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const yPct = Math.round(Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    setPinsDraft((prev) =>
      prev.map((p) => (p.calloutNumber === draggingPin ? { ...p, xPercent: xPct, yPercent: yPct } : p))
    );
  };

  const stopDragging = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e && imageStageRef.current?.hasPointerCapture?.(e.pointerId)) {
      imageStageRef.current.releasePointerCapture(e.pointerId);
    }
    setDraggingPin(null);
  };

  const handleAddPin = () => {
    const nextNum =
      pinsDraft.reduce((max, p) => Math.max(max, p.calloutNumber || 0), 0) + 1;
    setPinsDraft((prev) => [
      ...prev,
      {
        calloutNumber: nextNum,
        label: locale === 'id' ? `Pin Baru #${nextNum}` : `New Callout #${nextNum}`,
        kind: 'BUTTON',
        xPercent: Math.min(88, 22 + ((nextNum - 1) % 4) * 18),
        yPercent: Math.min(86, 26 + Math.floor((nextNum - 1) / 4) * 18),
        summary: locale === 'id' ? 'Kontrol UI beranotasi' : 'Annotated UI control',
        hidden: false,
      },
    ]);
  };

  const handleDeletePin = (calloutNumber: number) => {
    setDraggingPin((curr) => (curr === calloutNumber ? null : curr));
    setPinsDraft((prev) => prev.filter((p) => p.calloutNumber !== calloutNumber));
  };

  const blueprintUrl = activeMod
    ? buildFeatureModuleWireframeEncodedSvgDataUrl(activeMod)
    : '';
  const liveScreenshotMissing =
    !activeMod || shotLoadError || isBlankOrMissingScreenshot(activeMod.screenshotDataUrl);

  return (
    <div
      data-testid="technical-writer-curator-studio"
      role="dialog"
      aria-modal="true"
      aria-labelledby="curator-studio-title"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-6xl max-h-[92vh] bg-[#0B0C0E] border border-[#2A303C] rounded-md flex flex-col overflow-hidden shadow-2xl">
        {/* Top Modal Header */}
        <div className="px-4 py-3 bg-[#111317] border-b border-[#22262E] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSignature className="h-4 w-4 text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h2 id="curator-studio-title" className="text-sm font-bold text-[#EDEDED] truncate">
                {c.title}
              </h2>
              <p className="text-xs text-[#94A3B8] truncate">{c.subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeMod?.curationProvenance === 'HUMAN_VERIFIED' && (
              <EvidenceChip provenance="HUMAN_VERIFIED" />
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-xs font-medium text-[#EDEDED] flex items-center gap-1 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>{c.closeBtn}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {statusMessage && (
            <div className="px-3 py-2 bg-teal-950/50 border border-teal-700/60 rounded text-xs text-teal-200 flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-400 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="px-3 py-2 bg-rose-950/60 border border-rose-700/60 rounded text-xs text-rose-200 flex items-center gap-2"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeMod?.sourceDriftDetected && (
            <div className="px-3 py-2 bg-amber-950/50 border border-amber-700/60 rounded text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>{c.driftWarning}</span>
            </div>
          )}

          {/* Section 1: Corporate Metadata Profile */}
          <div className="p-3 bg-[#111317] border border-[#22262E] rounded space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#EDEDED] uppercase tracking-wider">
                {c.corpSectionTitle}
              </span>
              <button
                type="button"
                data-testid="save-corporate-metadata-btn"
                disabled={isSaving}
                onClick={handleSaveCorporateProfile}
                className="px-3 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{c.saveCorpBtn}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
              {(
                [
                  ['companyName', c.companyNameLabel],
                  ['documentCode', c.docCodeLabel],
                  ['department', c.departmentLabel],
                  ['author', c.authorLabel],
                  ['reviewer', c.reviewerLabel],
                  ['approver', c.approverLabel],
                ] as const
              ).map(([fieldKey, labelText]) => (
                <label key={fieldKey} className="space-y-1">
                  <span className="text-xs text-[#94A3B8] block">{labelText}</span>
                  <input
                    type="text"
                    value={corpMeta[fieldKey] || ''}
                    onChange={(e) => setCorpMeta((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                    className="w-full px-2 py-1 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED] focus:border-blue-500 outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Section 2: Split Inline Editor + Interactive Pin Canvas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Inline Text & Human Lock Controls */}
            <div className="lg:col-span-5 p-3 bg-[#111317] border border-[#22262E] rounded space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-xs text-[#94A3B8] block">{c.moduleSelectLabel}</span>
                  <select
                    value={activeMod?.moduleId || ''}
                    onChange={(e) => {
                      setStatusMessage(null);
                      setErrorMessage(null);
                      setSelectedModId(e.target.value);
                    }}
                    className="w-full px-2 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                  >
                    {modules.map((m) => (
                      <option key={m.moduleId} value={m.moduleId}>
                        {m.moduleId} · {m.moduleName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-[#94A3B8] block">{c.verifierNameLabel}</span>
                  <input
                    type="text"
                    value={verifierName}
                    onChange={(e) => setVerifierName(e.target.value)}
                    className="w-full px-2 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#CBD5E1]">{c.moduleTitleLabel}</span>
                <input
                  type="text"
                  data-testid="curator-input-title"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#CBD5E1]">{c.narrativeLabel}</span>
                <textarea
                  rows={3}
                  data-testid="curator-input-narrative"
                  value={narrativeDraft}
                  onChange={(e) => setNarrativeDraft(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#CBD5E1]">{c.prerequisitesLabel}</span>
                <textarea
                  rows={2}
                  value={prereqDraft}
                  onChange={(e) => setPrereqDraft(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#CBD5E1]">{c.businessRuleLabel}</span>
                <textarea
                  ref={ruleTextareaRef}
                  rows={3}
                  data-testid="curator-input-business-rule"
                  value={ruleDraft}
                  onChange={(e) => setRuleDraft(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED] leading-relaxed"
                />
              </label>

              {buttonTargetName && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#CBD5E1]">
                    {c.buttonDescLabel} ({buttonTargetName})
                  </span>
                  <input
                    type="text"
                    value={buttonDraft}
                    onChange={(e) => setButtonDraft(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                  />
                </label>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="save-human-verified-btn"
                  disabled={isSaving || !activeMod}
                  onClick={handleSaveModuleOverrides}
                  className="px-3 py-1.5 bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{c.saveVerifiedBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving || !activeMod}
                  onClick={handleRevertModule}
                  className="px-2.5 py-1.5 bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-[#CBD5E1] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{c.revertAutoBtn}</span>
                </button>
              </div>
            </div>

            {/* Right: Interactive Callout Pin Studio */}
            <div className="lg:col-span-7 p-3 bg-[#111317] border border-[#22262E] rounded space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-[#EDEDED] uppercase tracking-wider block">
                    {c.pinEditorTitle}
                  </span>
                  <span className="text-xs text-[#94A3B8]">{c.pinEditorHint}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="curator-add-pin-btn"
                    disabled={!activeMod}
                    onClick={handleAddPin}
                    className="px-2.5 py-1.5 bg-[#1A1D24] hover:bg-[#232833] disabled:opacity-50 border border-[#2E3440] text-xs font-semibold text-[#EDEDED] rounded flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{c.addPinBtn.replace(/^\+\s*/, '')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="save-pin-layout-btn"
                    disabled={isSaving || !activeMod}
                    onClick={handleSavePinLayout}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
                  >
                    <Move className="h-3.5 w-3.5" />
                    <span>{c.savePinsBtn}</span>
                  </button>
                </div>
              </div>

              {!activeMod ? (
                <div className="aspect-[16/10] max-h-[280px] w-full rounded border border-dashed border-[#2A303C] bg-[#0B0C0E] flex flex-col items-center justify-center p-4 text-center text-xs text-[#94A3B8]">
                  <Info className="h-5 w-5 text-sky-400 mb-2" />
                  <p className="max-w-md">{c.noModulesNotice}</p>
                </div>
              ) : (
                <>
                  {liveScreenshotMissing && (
                    <div
                      data-testid="curator-wireframe-notice"
                      className="px-2.5 py-1.5 bg-sky-950/40 border border-sky-800/50 rounded text-xs text-sky-200 flex items-center gap-2"
                    >
                      <Info className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                      <span>{c.liveShotMissingNotice}</span>
                    </div>
                  )}
                  <div
                    ref={imageStageRef}
                    onPointerMove={handleStagePointerMove}
                    onPointerUp={stopDragging}
                    onPointerCancel={stopDragging}
                    className="relative w-full aspect-[16/10] max-h-[280px] rounded border border-[#22262E] overflow-hidden bg-slate-950 select-none touch-none flex items-center justify-center"
                  >
                    <ModuleScreenshot
                      src={activeMod.screenshotDataUrl}
                      blueprintDataUrl={blueprintUrl}
                      alt={activeMod.moduleName}
                      containerClassName="relative w-full h-full bg-slate-950 flex items-center justify-center"
                      className="w-full h-full bg-slate-950 object-contain block"
                      showSourceBadge={true}
                      onError={() => setShotLoadError(true)}
                    />
                    {pinsDraft.map((pin) => (
                      <button
                        key={`stage-pin-${pin.calloutNumber}`}
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          imageStageRef.current?.setPointerCapture?.(e.pointerId);
                          setDraggingPin(pin.calloutNumber);
                        }}
                        style={{
                          left: `${pin.xPercent}%`,
                          top: `${pin.yPercent}%`,
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-white text-xs font-bold flex items-center justify-center cursor-move touch-none shadow-lg ${
                          pin.hidden
                            ? 'bg-zinc-700/80 text-zinc-300 opacity-50'
                            : pin.kind === 'FILTER'
                            ? 'bg-amber-600 text-white'
                            : pin.kind === 'SUB_TAB'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 text-white'
                        }`}
                        title={`#${pin.calloutNumber}: ${pin.label} (${pin.xPercent}%, ${pin.yPercent}%)`}
                      >
                        {pin.calloutNumber}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Numeric Coordinate, Label, Visibility & Delete Table directly below proportional canvas */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#94A3B8] font-semibold">
                  <span>{c.pinsListTitle} ({pinsDraft.length})</span>
                </div>
                <div
                  data-testid="curator-pin-list"
                  className="max-h-52 overflow-y-auto space-y-1.5 pr-1"
                >
                  {pinsDraft.map((pin) => (
                    <div
                      key={`row-pin-${pin.calloutNumber}`}
                      className="flex flex-wrap items-center gap-2 p-2 bg-[#0B0C0E] border border-[#22262E] rounded text-xs"
                    >
                      <span className="font-mono font-bold text-blue-400 w-7">#{pin.calloutNumber}</span>
                      <input
                        type="text"
                        value={pin.label}
                        aria-label={c.pinLabelCol}
                        onChange={(e) =>
                          setPinsDraft((prev) =>
                            prev.map((p) =>
                              p.calloutNumber === pin.calloutNumber ? { ...p, label: e.target.value } : p
                            )
                          )
                        }
                        className="flex-1 min-w-[130px] px-2 py-1 bg-[#111317] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                      />
                      <label className="flex items-center gap-1 text-xs text-[#94A3B8]">
                        <span>{'X (%)'}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={pin.xPercent}
                          onChange={(e) =>
                            setPinsDraft((prev) =>
                              prev.map((p) =>
                                p.calloutNumber === pin.calloutNumber
                                  ? { ...p, xPercent: clampPercent(e.target.value) }
                                  : p
                              )
                            )
                          }
                          className="w-14 px-1.5 py-1 bg-[#111317] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                        />
                      </label>
                      <label className="flex items-center gap-1 text-xs text-[#94A3B8]">
                        <span>{'Y (%)'}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          value={pin.yPercent}
                          onChange={(e) =>
                            setPinsDraft((prev) =>
                              prev.map((p) =>
                                p.calloutNumber === pin.calloutNumber
                                  ? { ...p, yPercent: clampPercent(e.target.value) }
                                  : p
                              )
                            )
                          }
                          className="w-14 px-1.5 py-1 bg-[#111317] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setPinsDraft((prev) =>
                            prev.map((p) =>
                              p.calloutNumber === pin.calloutNumber ? { ...p, hidden: !p.hidden } : p
                            )
                          )
                        }
                        className={`px-2 py-1 rounded border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                          pin.hidden
                            ? 'bg-zinc-900 border-zinc-700 text-zinc-400'
                            : 'bg-teal-950/60 border-teal-700/60 text-teal-300'
                        }`}
                      >
                        {pin.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{pin.hidden ? c.pinHiddenLabel : c.pinVisibleLabel}</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`curator-delete-pin-${pin.calloutNumber}`}
                        onClick={() => handleDeletePin(pin.calloutNumber)}
                        title={c.deletePinBtn}
                        aria-label={`${c.deletePinBtn} #${pin.calloutNumber}`}
                        className="px-2 py-1 rounded border border-rose-800/50 bg-rose-950/30 hover:bg-rose-950/60 text-rose-300 text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{c.deletePinBtn}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

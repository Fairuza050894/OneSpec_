'use client';

import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  Download,
  AlertCircle,
  Search,
  RotateCw,
  FileSignature,
} from 'lucide-react';
import { TechnicalWriterCuratorStudio } from '@/components/docs/TechnicalWriterCuratorStudio';
import { useStudioLocale } from '@/lib/i18n';
import type {
  BrdMatrixRow,
  ValidationRuleContract,
  TriModalDiscoveryResult,
} from '@/types/sdlc';
import {
  cleanProjectDisplayName,
  evaluateBrdExportGuard,
  type CompiledSdlcState,
} from '@/services/sdlcCompiler';
import { tsdSynthesizerService, type TsdMatrixRow } from '@/services/tsdSynthesizer';
import {
  formatEvidenceSourceLine,
  resolveEffectiveOrigin,
  sanitizeBusinessRuleKpi,
} from '@/lib/businessRuleProvenance';
import {
  listAllSpecializedDomainPackIds,
  listAvailableDomainPacks,
} from '@/domainPacks/registry';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <div className="p-4 text-xs text-[#707070]">Loading Monaco editor...</div>,
});

export interface Step03NormativeSpecsWorkbenchProps {
  locale: 'en' | 'id';
  copy: any;
  activeWorkspace: any;
  currentTargetUrl: string;
  compiledSdlcState: CompiledSdlcState | null;
  brdMatrixRows: BrdMatrixRow[];
  validationRules: ValidationRuleContract[];
  discoveryResult: TriModalDiscoveryResult;
  effectiveTargetAppName: string;
  rawMarkdownSpec: string;
  setRawMarkdownSpec: (spec: string) => void;
  openInspectorForEntity: (entityId: string) => void;
  selectedEntityId: string;
  selectedTsdRow?: TsdMatrixRow | null;
  setSelectedTsdRow?: (row: TsdMatrixRow | null) => void;
  setActiveStep: (step: number) => void;
  setStep2SubTab: (subTab: 'SPLIT_ORCHESTRATOR' | 'ARCHITECTURE' | 'REVERSE_DFD') => void;
  appendTerminalLog: (msg: string) => void;
  enabledDomainPacks?: string[];
  onToggleDomainPacks?: (nextPacks: string[]) => void;
  activeVaultProjectId?: string;
  onCompiledStateCurated?: (nextState: CompiledSdlcState) => void;
}

export function Step03NormativeSpecsWorkbench({
  locale,
  copy,
  activeWorkspace,
  currentTargetUrl,
  compiledSdlcState,
  brdMatrixRows,
  validationRules,
  discoveryResult,
  effectiveTargetAppName,
  rawMarkdownSpec,
  setRawMarkdownSpec,
  openInspectorForEntity,
  selectedEntityId,
  selectedTsdRow,
  setSelectedTsdRow,
  setActiveStep,
  setStep2SubTab,
  appendTerminalLog,
  enabledDomainPacks = [],
  onToggleDomainPacks,
  activeVaultProjectId,
  onCompiledStateCurated,
}: Step03NormativeSpecsWorkbenchProps) {
  const { copy: localeCopy } = useStudioLocale();
  const [isCuratorOpen, setIsCuratorOpen] = useState<boolean>(false);
  const curatorModules = compiledSdlcState?.discoveredFeatureModules ?? [];
  const totalModCount = curatorModules.length;
  const verifiedModCount = curatorModules.filter((m) => m.curationProvenance === 'HUMAN_VERIFIED').length;
  const [step3SubTab, setStep3SubTab] = useState<
    'BRD_MATRIX' | 'PRD_CONTRACT' | 'TSD_TRD' | 'RAW_MARKDOWN'
  >('BRD_MATRIX');

  const initialTsdRows = useMemo(() => {
    return tsdSynthesizerService.synthesizeTsdRows({
      appName: effectiveTargetAppName,
      targetUrl: currentTargetUrl,
      apiEndpoints: discoveryResult.apiEndpoints,
      databaseTables: discoveryResult.databaseTables,
      validationRules,
      businessRules: brdMatrixRows,
    });
  }, [effectiveTargetAppName, currentTargetUrl, discoveryResult, validationRules, brdMatrixRows]);

  const [liveTsdRows, setLiveTsdRows] = useState<TsdMatrixRow[]>(initialTsdRows);
  const [isGreppingCodebase, setIsGreppingCodebase] = useState<boolean>(false);

  useEffect(() => {
    setLiveTsdRows(initialTsdRows);
  }, [initialTsdRows]);

  const handleRunCodebaseGrep = async () => {
    setIsGreppingCodebase(true);
    appendTerminalLog('[TSD/TRD GREP] Executing live codebase regex search for technical specifications...');
    try {
      const res = await fetch('/api/discovery/grep-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dirPath: '.',
          tsdRows: liveTsdRows,
        }),
      });
      const json = await res.json();
      if (json.success && json.updatedRows) {
        setLiveTsdRows(json.updatedRows);
        appendTerminalLog(
          `[TSD/TRD GREP] SUCCESS: Verified ${json.matchedCount} technical contracts across ${json.totalScannedFiles} source files.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      appendTerminalLog(`[TSD/TRD NOTICE] ${msg}`);
    } finally {
      setIsGreppingCodebase(false);
    }
  };

  const handleDownloadTsdMarkdown = () => {
    const md = tsdSynthesizerService.generateTsdMarkdown({
      appName: activeWorkspace?.name || 'Target Application',
      targetUrl: currentTargetUrl,
      rows: liveTsdRows,
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `TSD_TRD_${(activeWorkspace?.name || 'Project').replace(/[^a-zA-Z0-9]/g, '_')}.md`;
    link.click();
    URL.revokeObjectURL(url);
    appendTerminalLog('[TSD/TRD] Exported ISO/IEC/IEEE 29148 Section 8 & IEEE 1016 Technical Design Document.');
  };

  const brdGuard = evaluateBrdExportGuard({
    hasSourceRequirements: compiledSdlcState?.hasSourceRequirements,
    brdMatrixRows,
  });

  const availableDomainPacks = useMemo(() => listAvailableDomainPacks(), []);
  const allPackIds = useMemo(() => listAllSpecializedDomainPackIds(), []);
  const areAnyDomainPacksEnabled = enabledDomainPacks.length > 0;

  const originSummary = useMemo(() => {
    let stakeholder = 0;
    let observed = 0;
    let template = 0;
    for (const r of brdMatrixRows) {
      const origin = resolveEffectiveOrigin(r);
      if (origin === 'STAKEHOLDER_SOURCE') stakeholder += 1;
      else if (origin === 'OBSERVED') observed += 1;
      else template += 1;
    }
    return { stakeholder, observed, template };
  }, [brdMatrixRows]);

  const handleToggleAllDomainPacks = () => {
    if (!onToggleDomainPacks) return;
    if (areAnyDomainPacksEnabled) {
      onToggleDomainPacks([]);
    } else {
      onToggleDomainPacks([...allPackIds]);
    }
  };

  const handleToggleSinglePack = (packId: string) => {
    if (!onToggleDomainPacks) return;
    if (enabledDomainPacks.includes(packId)) {
      onToggleDomainPacks(enabledDomainPacks.filter((id) => id !== packId));
    } else {
      onToggleDomainPacks([...enabledDomainPacks, packId]);
    }
  };

  const handleDownloadBrdMarkdown = () => {
    if (!brdGuard.canExport) return;
    const brdMd = `# ISO/IEC/IEEE 29148:2018 Business Requirements Document (BRD)
## Project: ${cleanProjectDisplayName(activeWorkspace?.name, currentTargetUrl)}
Generated at: ${new Date().toISOString()}

### Normative Stakeholder Business Rules & Crawl Observations
| Rule ID | Origin | Category | Business Rule Statement | Target KPI | Source Reference |
|---------|--------|----------|-------------------------|------------|------------------|
${brdMatrixRows
  .map((r) => {
    const origin = resolveEffectiveOrigin(r);
    const kpi = sanitizeBusinessRuleKpi(r.targetKpi, origin);
    const src =
      origin === 'STAKEHOLDER_SOURCE'
        ? r.sourceQuote || r.sourceMoMLine
        : formatEvidenceSourceLine(r.evidenceRef, r.sourceMoMLine);
    return `| ${r.ruleId} | ${origin} | ${r.category} | ${r.statement.replace(/\|/g, '\\|')} | ${kpi} | ${src.replace(/\|/g, '\\|')} |`;
  })
  .join('\n')}
`;
    const blob = new Blob([brdMd], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ISO29148_BRD_${(activeWorkspace?.name || 'Project').replace(/[^a-zA-Z0-9]/g, '_')}.md`;
    link.click();
    URL.revokeObjectURL(url);
    appendTerminalLog('[BRD] Exported ISO/IEC/IEEE 29148 Business Requirements Document.');
  };

  return (
    <div className="h-full flex flex-col space-y-3 min-h-0 overflow-hidden font-sans text-xs">
      {/* Canvas Header & Sub-View Switcher Pill */}
      <div className="flex flex-col gap-2.5 pb-3 border-b border-[#22262E] shrink-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-[18px] font-bold text-[#EDEDED] tracking-tight">
            {copy.step03.title}
          </h1>
          <p className="text-xs text-[#8D94A5] font-sans">
            {copy.step03.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center bg-[#111317] border border-[#22262E] p-0.5 rounded-[4px] gap-1 text-xs font-sans self-start max-w-full">
          <button
            type="button"
            onClick={() => setStep3SubTab('BRD_MATRIX')}
            className={`px-3 py-1 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
              step3SubTab === 'BRD_MATRIX'
                ? 'bg-[#2563EB] text-white font-semibold'
                : 'text-[#A1A1A1] hover:text-[#EDEDED]'
            }`}
          >
            {locale === 'id' ? brdGuard.tabTitleId : brdGuard.tabTitleEn}
          </button>
          <button
            type="button"
            onClick={() => setStep3SubTab('PRD_CONTRACT')}
            className={`px-3 py-1 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
              step3SubTab === 'PRD_CONTRACT'
                ? 'bg-[#2563EB] text-white font-semibold'
                : 'text-[#A1A1A1] hover:text-[#EDEDED]'
            }`}
          >
            {copy.step03.tabPrd}
          </button>
          <button
            type="button"
            onClick={() => setStep3SubTab('TSD_TRD')}
            className={`px-3 py-1 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
              step3SubTab === 'TSD_TRD'
                ? 'bg-[#2563EB] text-white font-semibold'
                : 'text-[#A1A1A1] hover:text-[#EDEDED]'
            }`}
          >
            {copy.step03.tabTsd}
          </button>
          <button
            type="button"
            onClick={() => setStep3SubTab('RAW_MARKDOWN')}
            className={`px-3 py-1 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
              step3SubTab === 'RAW_MARKDOWN'
                ? 'bg-[#2563EB] text-white font-semibold'
                : 'text-[#A1A1A1] hover:text-[#EDEDED]'
            }`}
          >
            {copy.step03.tabRawIso}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveStep(2);
              setStep2SubTab('SPLIT_ORCHESTRATOR');
            }}
            className="px-3 py-1 rounded-[3px] text-[#3B82F6] hover:bg-[#16191F] transition-colors cursor-pointer flex items-center gap-1 font-bold whitespace-nowrap"
          >
            <span>➔ {copy.step03.backToOrchestrator}</span>
          </button>
          <button
            type="button"
            data-testid="step03-open-curator-btn"
            title={localeCopy.curatorStudio.openBtnTooltip}
            onClick={() => setIsCuratorOpen(true)}
            className="px-3 py-1 rounded-[3px] bg-teal-600/20 hover:bg-teal-600/30 text-teal-300 border border-teal-600/50 transition-colors cursor-pointer flex items-center gap-1.5 font-semibold whitespace-nowrap"
          >
            <FileSignature className="h-3.5 w-3.5" />
            <span>{localeCopy.curatorStudio.openBtn}</span>
            {totalModCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#0B0C0E]/70 border border-teal-500/40 text-[11px] font-bold text-teal-200">
                {verifiedModCount}/{totalModCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* View 1: BRD Matrix Table & As-Built Separation (T-18 / F-27) */}
      {step3SubTab === 'BRD_MATRIX' && (
        <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] flex flex-col overflow-hidden min-h-0">
          {/* BRD / As-Built Rules Control Bar */}
          <div className="min-h-[38px] py-1.5 bg-[#16191F] border-b border-[#22262E] px-4 flex flex-wrap items-center justify-between gap-2 font-sans text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-[#EDEDED] font-bold truncate">
                {brdGuard.canExport
                  ? (locale === 'id' ? 'Aturan Bisnis Pemangku Kepentingan (BRD / StRS)' : 'Stakeholder Business Rules (BRD / StRS)')
                  : originSummary.observed > 0
                  ? (locale === 'id' ? 'Aturan As-Built (Bukti Crawl & Saran Template)' : 'As-Built Rules (Crawl Observations & Template Suggestions)')
                  : (locale === 'id' ? 'Aturan As-Built (Saran Template Heuristik)' : 'As-Built Rules (Heuristic Template Suggestions)')}
              </span>
              <span className={`badge-tag px-2 py-0.5 font-bold text-xs shrink-0 tabular-nums ${
                brdGuard.canExport
                  ? 'bg-[#059669]/20 text-[#10B981]'
                  : originSummary.observed > 0
                  ? 'bg-[#2563EB]/20 text-[#60A5FA]'
                  : 'bg-[#D97706]/20 text-[#F59E0B]'
              }`}>
                {brdGuard.canExport
                  ? 'STAKEHOLDER SOURCE'
                  : originSummary.observed > 0
                  ? copy.step03.headerObservedBadge
                  : copy.step03.headerTemplateBadge}
              </span>
              <span className="text-[11px] text-[#8E96A3] tabular-nums">
                {originSummary.observed === 0 && !brdGuard.canExport
                  ? copy.step03.noObservedRulesNotice
                  : `SRC:${originSummary.stakeholder} · OBS:${originSummary.observed} · TMPL:${originSummary.template}`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!brdGuard.canExport ? (
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1 bg-[#1F1608] border border-[#F59E0B]/30 text-[#FBBF24] rounded-[2px] text-xs"
                  title={locale === 'id' ? 'Tambahkan notulen/PRD di Step 01' : 'Add stakeholder notes/PRD in Step 01'}
                >
                  <AlertCircle className="h-3 w-3 text-[#F59E0B]" />
                  <span>{copy.step03.brdExportDisabledNotice}</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleDownloadBrdMarkdown}
                  className="flex items-center gap-1 px-2.5 py-1 bg-[#0B0C0E] border border-[#22262E] hover:border-[#3B82F6] text-[#EDEDED] rounded-[2px] transition-colors cursor-pointer"
                  title="Download ISO 29148 BRD Specification Markdown"
                >
                  <Download className="h-3 w-3 text-[#3B82F6]" />
                  <span>{copy.step03.exportBrdBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Opt-In Specialized Domain Packs Control Bar (Disabled by Default) */}
          <div className="bg-[#0E1116] border-b border-[#22262E] px-4 py-2 flex flex-col gap-1.5 font-sans text-xs shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[#EDEDED]">
                <input
                  type="checkbox"
                  checked={areAnyDomainPacksEnabled}
                  onChange={handleToggleAllDomainPacks}
                  disabled={!onToggleDomainPacks}
                  className="accent-[#F59E0B] cursor-pointer"
                />
                <span className="font-semibold">{copy.step03.domainPackToggleLabel}</span>
                <span className="badge-tag px-1.5 py-0.5 bg-[#D97706]/15 text-[#F59E0B] border border-[#F59E0B]/30 text-[11px]">
                  {copy.step03.originTemplateChip}
                </span>
              </label>
              <span className="text-[#A1A1A1]">{copy.step03.domainPackHelpText}</span>
            </div>
            {areAnyDomainPacksEnabled && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[#707070] mr-1">{copy.step03.domainPackListLabel}</span>
                {availableDomainPacks.map((pack) => {
                  const isActive = enabledDomainPacks.includes(pack.id);
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => handleToggleSinglePack(pack.id)}
                      className={`px-2 py-0.5 rounded-[2px] border text-[11px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#D97706]/20 border-[#F59E0B]/50 text-[#FBBF24]'
                          : 'bg-[#111317] border-[#22262E] text-[#707070] hover:text-[#EDEDED]'
                      }`}
                    >
                      {locale === 'id' ? pack.labelId : pack.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[12.5px]">
              <thead className="bg-[#16191F] text-[#8D94A5] border-b border-[#22262E] sticky top-0 font-sans text-xs uppercase z-10">
                <tr>
                  <th className="py-2.5 px-3 w-[190px] border-r border-[#22262E]">{copy.step03.colRuleId}</th>
                  <th className="py-2.5 px-3 w-[195px] border-r border-[#22262E]">{copy.step03.colCategory}</th>
                  <th className="py-2.5 px-3 border-r border-[#22262E]">
                    {copy.step03.colStatement}
                  </th>
                  <th className="py-2.5 px-3 w-[16%] border-r border-[#22262E]">{copy.step03.colKpi}</th>
                  <th className="py-2.5 px-3 w-[22%]">{copy.step03.colSource}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22262E] bg-[#111317]">
                {brdMatrixRows.map((r) => {
                  const rowOrigin = resolveEffectiveOrigin(r);
                  const rowKpi = sanitizeBusinessRuleKpi(r.targetKpi, rowOrigin);
                  const rowLinkedSource =
                    rowOrigin === 'STAKEHOLDER_SOURCE'
                      ? r.sourceMoMLine
                      : formatEvidenceSourceLine(r.evidenceRef, r.sourceMoMLine);
                  return (
                    <tr
                      key={r.ruleId}
                      onClick={() => openInspectorForEntity(r.ruleId)}
                      className="hover:bg-[#16191F] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-3 font-bold text-[#3B82F6] border-r border-[#22262E]">
                        <div className="flex flex-col items-start gap-1">
                          <span>{r.ruleId}</span>
                          {rowOrigin === 'STAKEHOLDER_SOURCE' ? (
                            <span className="badge-tag px-1.5 py-0.5 bg-[#059669]/20 text-[#10B981] font-sans text-xs">
                              {copy.step03.originStakeholderChip}
                            </span>
                          ) : rowOrigin === 'OBSERVED' ? (
                            <span className="badge-tag px-1.5 py-0.5 bg-[#2563EB]/20 text-[#60A5FA] border border-[#3B82F6]/30 font-sans text-xs">
                              {copy.step03.originObservedChip}
                            </span>
                          ) : (
                            <span className="badge-tag px-1.5 py-0.5 bg-[#D97706]/15 text-[#F59E0B] border border-[#F59E0B]/30 font-sans text-xs">
                              {copy.step03.originTemplateChip}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-sans text-xs text-[#A1A1A1] border-r border-[#22262E] whitespace-nowrap">
                        <span className="badge-tag px-1.5 py-0.5 bg-[#16191F] border border-[#22262E] text-[#EDEDED]">
                          {r.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#EDEDED] leading-relaxed border-r border-[#22262E] break-words">
                        {r.statement}
                      </td>
                      <td
                        className={`py-3 px-3 font-medium border-r border-[#22262E] break-words text-[12px] ${
                          rowKpi === '—' ? 'text-[#707070]' : 'text-[#059669]'
                        }`}
                      >
                        {rowKpi}
                      </td>
                      <td className="py-3 px-3 text-[#707070] text-[11.5px] break-all">
                        {r.sourceQuote ? (
                          <div title={`Source Quote: ${r.sourceQuote}`}>
                            <span className="text-[#93C5FD]">{rowLinkedSource}</span>
                          </div>
                        ) : (
                          rowLinkedSource
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View 2: PRD Validation Contract Table */}
      {step3SubTab === 'PRD_CONTRACT' && (
        <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] flex flex-col overflow-hidden min-h-0">
          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[12.5px]">
              <thead className="bg-[#16191F] text-[#8D94A5] border-b border-[#22262E] sticky top-0 font-sans text-xs uppercase z-10">
                <tr>
                  <th className="py-2.5 px-3 w-[100px] border-r border-[#22262E]">{copy.step03.colValId}</th>
                  <th className="py-2.5 px-3 w-[105px] border-r border-[#22262E]">{copy.step03.colStoryRef}</th>
                  <th className="py-2.5 px-3 w-[16%] border-r border-[#22262E]">{copy.step03.colField}</th>
                  <th className="py-2.5 px-3 w-[22%] border-r border-[#22262E]">{copy.step03.colConstraint}</th>
                  <th className="py-2.5 px-3 w-[88px] border-r border-[#22262E]">{copy.step03.colHttpError}</th>
                  <th className="py-2.5 px-3">{copy.step03.colUiError}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22262E] bg-[#111317]">
                {validationRules.map((v) => (
                  <tr
                    key={v.ruleId}
                    onClick={() => openInspectorForEntity(v.ruleId)}
                    className="hover:bg-[#16191F] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-3 font-bold text-[#D97706] border-r border-[#22262E] whitespace-nowrap">
                      {v.ruleId}
                    </td>
                    <td className="py-3 px-3 font-bold text-[#3B82F6] border-r border-[#22262E] whitespace-nowrap">
                      {v.userStoryId}
                    </td>
                    <td className="py-3 px-3 text-[#EDEDED] border-r border-[#22262E] break-all text-[12px]">
                      {v.fieldName}
                    </td>
                    <td className="py-3 px-3 text-[#A1A1A1] text-[11.5px] border-r border-[#22262E] break-all">
                      <code className="text-[#3B82F6]">{v.dataType}</code> · {v.constraintExpression}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-[#DC2626] border-r border-[#22262E] whitespace-nowrap tabular-nums">
                      {v.httpStatus}
                    </td>
                    <td className="py-3 px-3 text-[#EDEDED] font-sans text-xs break-words">
                      {v.exactUiErrorString}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View 3: TSD / TRD Matrix Table & Code Grep Inspector */}
      {step3SubTab === 'TSD_TRD' && (
        <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] flex flex-col overflow-hidden min-h-0">
          {/* TSD / TRD Control Bar */}
          <div className="min-h-[38px] py-1.5 bg-[#16191F] border-b border-[#22262E] px-4 flex flex-wrap items-center justify-between gap-2 font-sans text-xs shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[#EDEDED] font-bold truncate">
                ISO 29148 Section 8 &amp; IEEE 1016 Technical Specifications (TSD / TRD)
              </span>
              <span className="badge-tag px-2 py-0.5 bg-[#2563EB]/20 text-[#3B82F6] font-bold text-xs shrink-0 tabular-nums">
                {liveTsdRows.length} CONTRACTS
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRunCodebaseGrep}
                disabled={isGreppingCodebase}
                className="px-2.5 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-[2px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isGreppingCodebase ? (
                  <>
                    <RotateCw className="h-3 w-3 animate-spin" />
                    <span>{locale === 'id' ? 'Memindai Basis Kode...' : 'Grepping Codebase...'}</span>
                  </>
                ) : (
                  <>
                    <Search className="h-3 w-3" />
                    <span>{copy.step03.scanCodebaseBtn}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadTsdMarkdown}
                className="flex items-center gap-1 px-2.5 py-1 bg-[#0B0C0E] border border-[#22262E] hover:border-[#3B82F6] text-[#EDEDED] rounded-[2px] transition-colors cursor-pointer"
                title="Download ISO 29148 Section 8 TSD/TRD Specification Markdown"
              >
                <Download className="h-3 w-3 text-[#3B82F6]" />
                <span>{copy.step03.exportTsdBtn}</span>
              </button>
            </div>
          </div>

          {/* TSD Matrix Table */}
          <div className="flex-1 overflow-auto min-h-0">
            <table className="w-full table-fixed border-collapse text-left text-[12.5px]">
              <thead className="bg-[#16191F] text-[#8D94A5] border-b border-[#22262E] sticky top-0 font-sans text-xs uppercase z-10">
                <tr>
                  <th className="py-2.5 px-3 w-[88px] border-r border-[#22262E]">{locale === 'id' ? 'ID Spesifikasi' : 'Spec ID'}</th>
                  <th className="py-2.5 px-2.5 w-[180px] border-r border-[#22262E]">{locale === 'id' ? 'Lapisan Arsitektur' : 'Architecture Layer'}</th>
                  <th className="py-2.5 px-3 border-r border-[#22262E]">
                    {locale === 'id' ? 'Pernyataan Kebutuhan Teknis (RFC-2119)' : 'Technical Requirement Statement (RFC-2119)'}
                  </th>
                  <th className="py-2.5 px-3 w-[22%] border-r border-[#22262E]">{locale === 'id' ? 'Pola Grep Basis Kode' : 'Codebase Grep Pattern'}</th>
                  <th className="py-2.5 px-3 w-[18%] border-r border-[#22262E]">{locale === 'id' ? 'Lokasi Berkas Cocok' : 'Matched File Location'}</th>
                  <th className="py-2.5 px-3 w-[108px]">{locale === 'id' ? 'Status' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22262E] bg-[#111317]">
                {liveTsdRows.map((t) => (
                  <tr
                    key={t.specId}
                    onClick={() => {
                      if (setSelectedTsdRow) setSelectedTsdRow(t);
                      openInspectorForEntity(t.specId);
                    }}
                    className={`hover:bg-[#16191F] cursor-pointer transition-colors ${
                      selectedEntityId === t.specId ? 'bg-[#16191F]' : ''
                    }`}
                  >
                    <td className="py-3 px-3 font-bold text-[#3B82F6] border-r border-[#22262E] whitespace-nowrap align-top">
                      {t.specId}
                    </td>
                    <td className="py-3 px-2.5 font-sans text-xs text-[#A1A1A1] border-r border-[#22262E] whitespace-nowrap align-top">
                      <span className="badge-tag px-1.5 py-0.5 bg-[#16191F] border border-[#22262E] text-[#EDEDED]">
                        {t.layer}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#EDEDED] leading-relaxed border-r border-[#22262E] break-words align-top">
                      {t.statement}
                    </td>
                    <td className="py-3 px-3 text-[11px] text-[#38BDF8] border-r border-[#22262E] align-top">
                      <code className="bg-[#0B0C0E] px-1.5 py-0.5 rounded-[2px] block break-all whitespace-pre-wrap leading-snug">
                        {t.grepPattern}
                      </code>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#10B981] border-r border-[#22262E] break-all align-top">
                      {t.matchedFile || 'NOT_VERIFIED'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap align-top">
                      <span
                        className={`badge-tag px-1.5 py-0.5 font-bold text-[11px] ${
                          t.verificationStatus === 'VERIFIED_IN_CODEBASE'
                            ? 'bg-[#059669]/20 text-[#10B981]'
                            : 'bg-[#2563EB]/20 text-[#3B82F6]'
                        }`}
                      >
                        {t.verificationStatus === 'VERIFIED_IN_CODEBASE'
                          ? 'VERIFIED'
                          : t.verificationStatus === 'AST_MATCHED'
                          ? 'AST MATCHED'
                          : 'CANDIDATE'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View 4: Raw ISO Spec Monaco Editor */}
      {step3SubTab === 'RAW_MARKDOWN' && (
        <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] flex flex-col overflow-hidden">
          <div className="h-[36px] bg-[#16191F] border-b border-[#22262E] px-4 flex items-center justify-between text-xs font-sans text-[#8D94A5]">
            <span className="font-bold text-[#EDEDED]">ISO29148_Specification.md</span>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([rawMarkdownSpec], { type: 'text/markdown;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'ISO29148_Specification.md';
                link.click();
                URL.revokeObjectURL(url);
                appendTerminalLog('[EXPORT] Downloaded ISO 29148 specification document.');
              }}
              className="flex items-center gap-1 px-2.5 py-1 bg-[#0B0C0E] border border-[#22262E] hover:border-[#3B82F6] text-[#EDEDED] rounded-[2px]"
            >
              <Download className="h-3 w-3 text-[#3B82F6]" />
              <span>Download .md</span>
            </button>
          </div>
          <div className="flex-1">
            <MonacoEditor
              height="100%"
              language="markdown"
              theme="vs-dark"
              value={rawMarkdownSpec}
              onChange={(val) => setRawMarkdownSpec(val || '')}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                fontFamily: 'JetBrains Mono, Menlo, monospace',
                lineHeight: 22,
                wordWrap: 'on',
                scrollBeyondLastLine: false,
              }}
            />
          </div>
        </div>
      )}

      <TechnicalWriterCuratorStudio
        isOpen={isCuratorOpen}
        onClose={() => setIsCuratorOpen(false)}
        projectId={activeVaultProjectId || activeWorkspace?.id || compiledSdlcState?.appName || 'active-project'}
        compiledState={compiledSdlcState}
        onStateCurated={(nextState) => {
          onCompiledStateCurated?.(nextState);
          appendTerminalLog('[P2-01 CURATOR] Applied HUMAN_VERIFIED documentation overrides & pin layout.');
        }}
      />
    </div>
  );
}

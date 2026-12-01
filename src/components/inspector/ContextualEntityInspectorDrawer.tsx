'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import {
  Sliders,
  X,
  Copy,
  Check,
} from 'lucide-react';
import type {
  BrdMatrixRow,
  ValidationRuleContract,
  ExecutionPipelineStage,
} from '@/types/sdlc';
import type { TsdMatrixRow } from '@/services/tsdSynthesizer';
import type { SynthesizedRtmRow } from '@/services/rtmSynthesizer';
import type { ExtractedEntity } from '@/components/ingestion/Step01IngestionWorkbench';
import { RunnerStageInspector } from '@/components/runner/RunnerStageInspector';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <div className="p-4 text-xs font-mono text-[#94A3B8]">Loading Monaco editor...</div>,
});

export interface ContextualEntityInspectorDrawerProps {
  isInspectorOpen: boolean;
  setIsInspectorOpen: (open: boolean) => void;
  selectedEntityId: string;
  copy: any;
  locale?: 'en' | 'id';
  activeStep: number;
  brdMatrixRows: BrdMatrixRow[];
  validationRules: ValidationRuleContract[];
  extractedEntities: ExtractedEntity[];
  selectedTsdRow?: TsdMatrixRow | null;
  selectedRtmRow?: SynthesizedRtmRow | null;
  isCopiedGherkin: boolean;
  setIsCopiedGherkin: (copied: boolean) => void;
  selectedRunnerStage?: ExecutionPipelineStage | null;
  appendTerminalLog: (msg: string) => void;
}

export function ContextualEntityInspectorDrawer({
  isInspectorOpen,
  setIsInspectorOpen,
  selectedEntityId,
  copy,
  locale = 'id',
  activeStep,
  brdMatrixRows,
  validationRules,
  extractedEntities,
  selectedTsdRow,
  selectedRtmRow,
  isCopiedGherkin,
  setIsCopiedGherkin,
  selectedRunnerStage,
  appendTerminalLog,
}: ContextualEntityInspectorDrawerProps) {
  if (!isInspectorOpen) return null;

  const isId = locale === 'id';

  return (
    <aside className="w-[420px] min-w-[420px] max-w-[420px] h-full bg-[#111317] border-l border-[#22262E] flex flex-col z-20 select-none shrink-0 shadow-2xl font-sans text-xs">
      {/* Inspector Top Bar with Prominent [X] Close Button */}
      <div className="h-[44px] min-h-[44px] px-4 bg-[#16191F] border-b border-[#22262E] flex items-center justify-between font-sans text-[12px]">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-[#60A5FA]" />
          <span className="font-bold text-[#EDEDED]">{copy.inspector.title}</span>
          <span className="badge-tag px-1.5 py-0.5 bg-[#2563EB]/20 text-[#60A5FA] font-mono font-bold text-xs">
            {selectedEntityId}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsInspectorOpen(false)}
          className="p-1 hover:bg-[#22262E] rounded text-[#A1A1A1] hover:text-white transition-colors cursor-pointer"
          title={copy.inspector.closeTitle}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Inspector Body Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 font-sans text-[12px]">
        {/* Context 1: Steps 01–03 (Requirement Metadata & Validation Constraints ONLY) */}
        {activeStep <= 3 && (
          <div className="space-y-4">
            <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2">
              <div className="text-xs text-[#94A3B8] uppercase font-bold">{isId ? 'Identitas Persyaratan:' : 'Requirement Identity:'}</div>
              <div className="text-[13px] font-bold font-mono text-[#EDEDED]">{selectedEntityId}</div>
              <div className="text-[11.5px] text-[#A1A1A1] leading-relaxed">
                {brdMatrixRows.find((r) => r.ruleId === selectedEntityId)?.statement ||
                  validationRules.find((v) => v.ruleId === selectedEntityId)?.exactUiErrorString ||
                  extractedEntities.find((e) => e.identifier === selectedEntityId)?.label ||
                  'System normative requirement definition'}
              </div>
            </div>

            {/* Validation Constraints (VR-xx) */}
            <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2">
              <div className="text-xs text-[#F59E0B] uppercase font-bold">{isId ? 'Kontrak Validasi (VR):' : 'Validation Contract (VR):'}</div>
              <div className="space-y-1.5 text-[11.5px]">
                <div>
                  <span className="text-[#94A3B8]">{isId ? 'Batasan:' : 'Constraint:'} </span>
                  <code className="text-[#60A5FA]">
                    {validationRules.find((v) => v.ruleId === selectedEntityId)?.constraintExpression ||
                      'value >= 50.00'}
                  </code>
                </div>
                <div>
                  <span className="text-[#94A3B8]">{isId ? 'Status HTTP:' : 'HTTP Status:'} </span>
                  <span className="text-[#DC2626] font-bold">
                    {validationRules.find((v) => v.ruleId === selectedEntityId)?.httpStatus || 422} Unprocessable
                  </span>
                </div>
                <div>
                  <span className="text-[#94A3B8]">{isId ? 'Teks UI Persis:' : 'Exact UI Copy:'} </span>
                  <span className="text-[#EDEDED] italic">
                    &ldquo;
                    {validationRules.find((v) => v.ruleId === selectedEntityId)?.exactUiErrorString ||
                      'Cart minimum spend of $50.00 required.'}
                    &rdquo;
                  </span>
                </div>
              </div>
            </div>

            {/* Bi-Directional Traceability Links */}
            <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-1.5 text-xs">
              <div className="text-xs text-[#10B981] uppercase font-bold">Traceability Chain:</div>
              <div className="text-[#EDEDED]">
                <span className="text-[#60A5FA]">BR-01</span> ➔{' '}
                <span className="text-[#10B981]">US-01</span> ➔{' '}
                <span className="text-[#F59E0B]">VR-01</span> ➔{' '}
                <span className="text-[#8B5CF6]">TC-001</span>
              </div>
            </div>

            {/* TSD / TRD Code Grep Verification Inspector */}
            {selectedTsdRow && (
              <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#60A5FA] uppercase font-bold">TSD / TRD Code Grep Spec:</span>
                  <span className="badge-tag px-1.5 py-0.2 bg-[#2563EB]/20 text-[#60A5FA] font-bold text-[11px]">
                    {selectedTsdRow.specId}
                  </span>
                </div>
                <div className="text-[11px] text-[#EDEDED] font-sans font-bold leading-snug">
                  {selectedTsdRow.title}
                </div>
                <div className="text-[11px] text-[#A1A1A1] font-sans">
                  {selectedTsdRow.statement}
                </div>
                <div className="pt-1 border-t border-[#22262E] space-y-1 text-[11px]">
                  <span className="text-[#94A3B8] text-xs uppercase font-bold block">AST Grep Pattern:</span>
                  <code className="text-[#38BDF8] bg-[#16191F] px-1.5 py-0.5 rounded-[2px] block break-all">
                    {selectedTsdRow.grepPattern}
                  </code>
                  <span className="text-[#94A3B8] text-xs uppercase font-bold block pt-1">Matched Location:</span>
                  <span className="text-[#10B981] font-bold block">
                    {selectedTsdRow.matchedFile || 'Pending Codebase Grep Scan'}
                  </span>
                  {selectedTsdRow.matchedSnippet && (
                    <pre className="text-[11px] text-[#EDEDED] bg-[#16191F] p-1.5 rounded-[2px] overflow-x-auto whitespace-pre-wrap">
                      {selectedTsdRow.matchedSnippet}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Context 2: Step 04 (ISO/IEC/IEEE 29119-4 Deep Manual Spec & Gherkin Inspector) */}
        {activeStep === 4 && selectedRtmRow && (
          <div className="space-y-4 flex flex-col font-sans text-[11.5px]">
            {/* SECTION A: ISO 29119-4 Manual Test Specification Card */}
            <div className="space-y-3">
              <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#94A3B8] uppercase font-bold">{copy.inspector.manualSpecHeader}</span>
                  <span className="badge-tag px-1.5 py-0.5 bg-[#2563EB]/20 text-[#60A5FA] font-mono font-bold text-xs">
                    {selectedRtmRow.testId}
                  </span>
                </div>
                <div className="text-[12.5px] font-sans font-bold text-[#EDEDED] leading-snug">
                  {selectedRtmRow.testTitle}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[#94A3B8]">{isId ? 'Skenario:' : 'Scenario:'}</span>
                  <span className="px-1.5 py-0.2 bg-[#16191F] border border-[#22262E] text-[#EDEDED] rounded-[2px] font-bold">
                    {selectedRtmRow.scenarioType}
                  </span>
                  <span className="text-[#94A3B8]">{isId ? 'Referensi:' : 'Refs:'}</span>
                  <span className="text-[#60A5FA] font-mono font-bold">{selectedRtmRow.brdRef}</span>
                  <span className="text-[#94A3B8]">/</span>
                  <span className="text-[#F59E0B] font-mono font-bold">{selectedRtmRow.validationRef}</span>
                </div>
              </div>

              {/* Objective & Preconditions */}
              <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2 text-xs">
                <div>
                  <span className="text-xs text-[#94A3B8] uppercase font-bold block">{copy.inspector.objective}</span>
                  <p className="text-[#EDEDED] font-sans text-[11.5px] mt-0.5 leading-relaxed">
                    {selectedRtmRow.objective || selectedRtmRow.testTitle}
                  </p>
                </div>
                <div className="pt-1 border-t border-[#22262E]">
                  <span className="text-xs text-[#94A3B8] uppercase font-bold block">{copy.inspector.preconditions}</span>
                  <p className="text-[#A1A1A1] font-sans text-xs mt-0.5">
                    {selectedRtmRow.preconditions}
                  </p>
                </div>
              </div>

              {/* Step-by-Step Numbered Execution Table */}
              {selectedRtmRow.manualSteps && selectedRtmRow.manualSteps.length > 0 && (
                <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2">
                  <div className="text-xs text-[#60A5FA] uppercase font-bold">
                    {copy.inspector.executionSteps} ({selectedRtmRow.manualSteps.length}):
                  </div>
                  <div className="space-y-1.5">
                    {selectedRtmRow.manualSteps.map((st) => (
                      <div
                        key={st.stepNumber}
                        className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px] text-[11px] space-y-1 font-sans"
                      >
                        <div className="flex items-center gap-1.5 font-sans text-xs">
                          <span className="h-4 w-4 bg-[#2563EB] text-white rounded-full flex items-center justify-center font-mono font-bold">
                            {st.stepNumber}
                          </span>
                          <strong className="text-[#EDEDED]">{st.action}</strong>
                        </div>
                        <div className="font-mono text-xs text-[#38BDF8] break-all">
                          Input: {st.testData}
                        </div>
                        <div className="text-[#A1A1A1] text-[11px]">
                          Expected: {st.expectedResult}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Expected 3-Layer Verification (UI, API, DB) */}
              <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-2">
                <div className="text-xs text-[#10B981] uppercase font-bold">
                  {copy.inspector.expected3Layer}
                </div>
                <div className="space-y-1.5 text-[11px]">
                  <div className="p-1.5 bg-[#111317] border border-[#22262E] rounded-[2px]">
                    <span className="text-[#60A5FA] font-bold block">{isId ? '1. Hasil Klien UI:' : '1. UI Client Result:'}</span>
                    <span className="text-[#EDEDED] font-sans">
                      {selectedRtmRow.expected3LayerVerification?.uiResult || selectedRtmRow.expectedOutcome}
                    </span>
                  </div>
                  <div className="p-1.5 bg-[#111317] border border-[#22262E] rounded-[2px]">
                    <span className="text-[#F59E0B] font-bold block">2. HTTP API Contract:</span>
                    <span className="text-[#EDEDED] font-sans">
                      {selectedRtmRow.expected3LayerVerification?.apiResponse || 'Endpoint returns validated HTTP schema'}
                    </span>
                  </div>
                  <div className="p-1.5 bg-[#111317] border border-[#22262E] rounded-[2px]">
                    <span className="text-[#10B981] font-bold block">3. Database &amp; Concurrency:</span>
                    <span className="text-[#EDEDED] font-sans">
                      {selectedRtmRow.expected3LayerVerification?.databaseOutcome || 'Zero orphan locks, row-level transaction isolated'}
                    </span>
                  </div>
                </div>
              </div>

              {selectedRtmRow.actualObservedResult && (
                <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#60A5FA] uppercase font-bold">
                      {copy.inspector.actualLiveResult} ({selectedRtmRow.moduleName || 'Core'}):
                    </span>
                    {selectedRtmRow.executionVerdict && (
                      <span
                        className={`px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold ${
                          selectedRtmRow.executionVerdict === 'FAILED'
                            ? 'bg-[#DC2626]/20 text-[#EF4444]'
                            : selectedRtmRow.executionVerdict === 'WARNING'
                            ? 'bg-[#D97706]/20 text-[#F59E0B]'
                            : 'bg-[#059669]/20 text-[#10B981]'
                        }`}
                      >
                        {selectedRtmRow.executionVerdict}
                      </span>
                    )}
                  </div>
                  <p className="text-[#EDEDED] font-sans text-xs leading-relaxed">
                    {selectedRtmRow.actualObservedResult}
                  </p>
                </div>
              )}
            </div>

            {/* SECTION B: Cucumber Gherkin (.feature) Monaco Editor */}
            <div className="flex flex-col bg-[#0B0C0E] border border-[#22262E] rounded-[3px] overflow-hidden min-h-[220px]">
              <div className="h-[28px] bg-[#16191F] border-b border-[#22262E] px-3 flex items-center justify-between text-xs text-[#94A3B8]">
                <span className="font-bold text-[#EDEDED]">{copy.inspector.gherkinTitle}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(selectedRtmRow.gherkinSnippet);
                    setIsCopiedGherkin(true);
                    setTimeout(() => setIsCopiedGherkin(false), 2000);
                  }}
                  className="flex items-center gap-1 text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                >
                  {isCopiedGherkin ? <Check className="h-3 w-3 text-[#10B981]" /> : <Copy className="h-3 w-3" />}
                  <span>{isCopiedGherkin ? copy.inspector.copied : copy.inspector.copyGherkin}</span>
                </button>
              </div>
              <div className="h-[180px]">
                <MonacoEditor
                  height="100%"
                  language="ini"
                  theme="vs-dark"
                  value={selectedRtmRow.gherkinSnippet}
                  options={{
                    readOnly: true,
                    minimap: { enabled: false },
                    fontSize: 11,
                    fontFamily: 'JetBrains Mono, Menlo, monospace',
                    lineNumbers: 'off',
                    scrollBeyondLastLine: false,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Context 3: Steps 05–07 (AST Source, Root-Cause Bottleneck & Query Suggestion) */}
        {activeStep >= 5 && (
          <RunnerStageInspector
            selectedRunnerStage={selectedRunnerStage ?? null}
            selectedEntityId={selectedEntityId}
            onAppendLog={appendTerminalLog}
          />
        )}
      </div>
    </aside>
  );
}

'use client';

import React from 'react';
import { Camera } from 'lucide-react';
import { RtmSpreadsheetGrid } from '@/components/rtm/RtmSpreadsheetGrid';
import type { BugReportTicket, TestSuiteProfile, UatFeatureFlow } from '@/types/sdlc';
import type { SynthesizedRtmRow } from '@/services/rtmSynthesizer';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { ChangeImpactAnalysisReport } from '@/services/changeImpactService';

interface Step04RtmWorkbenchProps {
  locale: 'id' | 'en';
  copy: any;
  displayMode?: 'EXECUTIVE' | 'TECHNICAL';
  handleRecaptureScreenshots: () => void;
  isRecapturingScreenshots: boolean;
  rtmScenarioFilter: string;
  rtmRows: SynthesizedRtmRow[];
  qaWorkbook: {
    testScenarios: any[];
    bugReports: BugReportTicket[];
    uatFlows: UatFeatureFlow[];
    featureModules: any[];
  };
  compiledSdlcState: CompiledSdlcState | null;
  effectiveTargetAppName: string;
  currentTargetUrl: string;
  selectedRtmRow: SynthesizedRtmRow | null;
  setSelectedRtmRow: (row: SynthesizedRtmRow) => void;
  openInspectorForEntity: (id: string) => void;
  appendTerminalLog: (msg: string) => void;
  handleUpdateBugStatus: (bugId: string, status: any) => void;
  handleUpdateUat: (uatId: string, status: UatFeatureFlow['uatStatus'], testerNotes: string) => void;
  handleSaveQaOverridesToVault: () => void;
  hasUnsavedQaOverrides: boolean;
  handleMergeChangeRequest?: (report: ChangeImpactAnalysisReport) => void;
  onRunSanityForModule?: (moduleId: string) => void;
  onUpdateTestSuiteType?: (testId: string, suiteType: TestSuiteProfile) => void;
}

export const Step04RtmWorkbench: React.FC<Step04RtmWorkbenchProps> = ({
  locale,
  copy,
  displayMode = 'TECHNICAL',
  handleRecaptureScreenshots,
  isRecapturingScreenshots,
  rtmScenarioFilter,
  rtmRows,
  qaWorkbook,
  compiledSdlcState,
  effectiveTargetAppName,
  currentTargetUrl,
  selectedRtmRow,
  setSelectedRtmRow,
  openInspectorForEntity,
  appendTerminalLog,
  handleUpdateBugStatus,
  handleUpdateUat,
  handleSaveQaOverridesToVault,
  hasUnsavedQaOverrides,
  handleMergeChangeRequest,
  onRunSanityForModule,
  onUpdateTestSuiteType,
}) => {
  return (
    <div className="h-full flex flex-col space-y-4">
      {/* Canvas Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#22262E] shrink-0">
        <div>
          <h1 className="text-[18px] font-bold text-[#EDEDED] tracking-tight">
            {copy.step04.title}
          </h1>
          <p className="text-xs text-[#8D94A5] font-sans mt-0.5">
            {copy.step04.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRecaptureScreenshots}
            disabled={isRecapturingScreenshots}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#171A21] hover:bg-[#1E232B] disabled:opacity-50 text-[#EDEDED] border border-[#2E3440] hover:border-[#388BFD] text-xs font-sans font-medium rounded transition-colors shadow-sm cursor-pointer whitespace-nowrap"
            title={
              locale === 'id'
                ? 'Jalankan Playwright crawler untuk mengambil ulang screenshot modul beresolusi tinggi'
                : 'Re-run headless Playwright crawler to capture high-definition real screenshots for all discovered modules'
            }
          >
            <Camera
              className={`w-3.5 h-3.5 text-[#388BFD] ${isRecapturingScreenshots ? 'animate-pulse' : ''}`}
            />
            <span>
              {isRecapturingScreenshots
                ? locale === 'id'
                  ? 'Memotret Ulang...'
                  : 'Re-Capturing...'
                : locale === 'id'
                  ? 'Potret Ulang Screenshot'
                  : 'Re-Capture Screenshots'}
            </span>
          </button>
        </div>
      </div>

      {/* 100% Full-Width Spreadsheet Grid */}
      <div className="flex-1 bg-[#111317] border border-[#22262E] rounded-[4px] overflow-hidden">
        <RtmSpreadsheetGrid
          displayMode={displayMode}
          data={
            rtmScenarioFilter === 'ALL'
              ? rtmRows
              : rtmRows.filter((r) => r.scenarioType === rtmScenarioFilter)
          }
          testScenarios={qaWorkbook.testScenarios}
          bugReports={qaWorkbook.bugReports}
          uatFlows={qaWorkbook.uatFlows}
          featureModules={qaWorkbook.featureModules}
          dataDictionary={
            compiledSdlcState?.knowledgeGraphSummary?.azDocumentationLibrary?.book2BusinessAnalyst
              ?.masterDataDictionary || []
          }
          appName={effectiveTargetAppName}
          targetUrl={currentTargetUrl}
          selectedRowId={selectedRtmRow?.testId}
          onRowSelect={(row) => {
            setSelectedRtmRow(row);
            openInspectorForEntity(row.testId);
            appendTerminalLog(`[RTM] Selected Test Case ${row.testId} [${row.scenarioType}]`);
          }}
          onUpdateBugStatus={handleUpdateBugStatus}
          onUpdateUat={handleUpdateUat}
          onSaveOverridesToVault={handleSaveQaOverridesToVault}
          hasUnsavedOverrides={hasUnsavedQaOverrides}
          compiledState={compiledSdlcState}
          onMergeChangeRequest={handleMergeChangeRequest}
          onRunSanityForModule={onRunSanityForModule}
          onUpdateTestSuiteType={onUpdateTestSuiteType}
        />
      </div>
    </div>
  );
};

'use client';

import React from 'react';
import { Link2 } from 'lucide-react';
import { CamundaBpmnViewer, type BpmnNodeClickEvent } from '@/components/bpmn/CamundaBpmnViewer';
import { ContractWireframePreview, type WireframeState } from '@/components/wireframe/ContractWireframePreview';
import { ArchitectureDeconstructorWorkbench } from '@/components/architecture/ArchitectureDeconstructorWorkbench';
import { ReverseDfdWorkbench } from '@/components/architecture/ReverseDfdWorkbench';
import type {
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  DomTraceabilityBinding,
  ValidationRuleContract,
  BrdMatrixRow,
} from '@/types/sdlc';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';

interface Step02ArchitectureWorkbenchProps {
  copy: any;
  locale: 'id' | 'en';
  step2SubTab: 'SPLIT_ORCHESTRATOR' | 'ARCHITECTURE' | 'REVERSE_DFD';
  setStep2SubTab: (tab: 'SPLIT_ORCHESTRATOR' | 'ARCHITECTURE' | 'REVERSE_DFD') => void;
  linkedUpstreamProject: any;
  selectedIntegrationTargetId: string;
  setSelectedIntegrationTargetId: (id: string) => void;
  vaultProjects: any[];
  activeVaultProjectId: string | null;
  handleLinkVaultIntegrationProject: () => void;
  isLinkingIntegration: boolean;
  bpmnXml: string;
  selectedNodeDetails: any;
  setSelectedNodeDetails: (details: any) => void;
  setIsInspectorOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  appendTerminalLog: (msg: string) => void;
  activeWorkspace: any;
  currentTargetUrl: string;
  discoveryResult: {
    apiEndpoints: DiscoveredApiEndpoint[];
    databaseTables: DatabaseErdTable[];
    domTraceability?: DomTraceabilityBinding[];
  };
  validationRules: ValidationRuleContract[];
  brdMatrixRows: BrdMatrixRow[];
  rawMoMNotes: string;
  compiledSdlcState: CompiledSdlcState | null;
}

export const Step02ArchitectureWorkbench: React.FC<Step02ArchitectureWorkbenchProps> = ({
  copy,
  locale,
  step2SubTab,
  setStep2SubTab,
  linkedUpstreamProject,
  selectedIntegrationTargetId,
  setSelectedIntegrationTargetId,
  vaultProjects,
  activeVaultProjectId,
  handleLinkVaultIntegrationProject,
  isLinkingIntegration,
  bpmnXml,
  selectedNodeDetails,
  setSelectedNodeDetails,
  setIsInspectorOpen,
  appendTerminalLog,
  activeWorkspace,
  currentTargetUrl,
  discoveryResult,
  validationRules,
  brdMatrixRows,
  rawMoMNotes,
  compiledSdlcState,
}) => {
  return (
    <div className="h-full flex flex-col space-y-3 min-h-0 overflow-hidden">
      {/* Canvas Header & Sub-View Switcher Pill */}
      <div className="flex flex-col gap-2 pb-2.5 border-b border-[#22262E] shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[17px] font-bold text-[#EDEDED] tracking-tight truncate">
              {copy.step02.title}
            </h1>
            <span className="badge-tag px-1.5 py-0.5 bg-[#2563EB]/20 text-[#3B82F6] font-sans text-xs font-bold whitespace-nowrap shrink-0">
              ISO/IEC 19510 · ISO 42010
            </span>
          </div>
          <div className="text-[11px] font-sans text-[#707070] hidden md:inline truncate">
            {copy.step02.subtitle}
          </div>
        </div>
        {/* Sub-View Switcher Pill & Step 02 Vault Integration Linker */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center bg-[#111317] border border-[#22262E] p-0.5 rounded-[3px] gap-1 text-[11px] font-sans overflow-x-auto">
            <button
              onClick={() => setStep2SubTab('SPLIT_ORCHESTRATOR')}
              className={`px-3 py-1 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap ${
                step2SubTab === 'SPLIT_ORCHESTRATOR'
                  ? 'bg-[#2563EB] text-white font-bold'
                  : 'text-[#A1A1A1] hover:text-[#EDEDED]'
              }`}
            >
              {copy.step02.tabOrchestrator}
            </button>
            <button
              onClick={() => setStep2SubTab('ARCHITECTURE')}
              className={`px-3 py-1 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap ${
                step2SubTab === 'ARCHITECTURE'
                  ? 'bg-[#2563EB] text-white font-bold'
                  : 'text-[#A1A1A1] hover:text-[#EDEDED]'
              }`}
            >
              {copy.step02.tabArchitecture}
            </button>
            <button
              onClick={() => setStep2SubTab('REVERSE_DFD')}
              className={`px-3 py-1 rounded-[2px] transition-colors cursor-pointer whitespace-nowrap ${
                step2SubTab === 'REVERSE_DFD'
                  ? 'bg-[#2563EB] text-white font-bold'
                  : 'text-[#A1A1A1] hover:text-[#EDEDED]'
              }`}
            >
              {copy.step02.tabDfd}
            </button>
          </div>

          <div className="flex items-center gap-1.5 font-sans text-xs">
            {linkedUpstreamProject && (
              <span className="px-2 py-1 bg-[#8B5CF6]/15 border border-[#8B5CF6]/40 text-[#A78BFA] rounded-[2px] font-bold whitespace-nowrap flex items-center gap-1">
                <Link2 className="h-3 w-3" />
                <span>Bridge: {linkedUpstreamProject.projectName}</span>
              </span>
            )}
            <select
              aria-label="Step 02 Link Integration Target from Vault"
              value={selectedIntegrationTargetId}
              onChange={(e) => setSelectedIntegrationTargetId(e.target.value)}
              className="h-7 px-2 bg-[#111317] border border-[#22262E] focus:border-[#8B5CF6] text-[#EDEDED] rounded-[2px] outline-none text-xs cursor-pointer max-w-[180px]"
            >
              <option value="">{locale === 'id' ? 'Integrasi Vault...' : 'Link Vault Target...'}</option>
              {vaultProjects
                .filter((p) => p.projectId !== activeVaultProjectId)
                .map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.projectName}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => handleLinkVaultIntegrationProject()}
              disabled={!selectedIntegrationTargetId || isLinkingIntegration}
              className="h-7 px-2.5 bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-40 text-white font-bold rounded-[2px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Link2 className="h-3 w-3" />
              <span>{locale === 'id' ? 'Sambungkan' : 'Link'}</span>
            </button>
          </div>
        </div>
      </div>
      {/* View 1: Split Orchestrator View (BPMN Left 56% + Wireframe Right 44%) */}
      {step2SubTab === 'SPLIT_ORCHESTRATOR' && (
        <div className="flex-1 grid grid-cols-12 gap-3 min-h-0 overflow-hidden">
          <div className="col-span-12 lg:col-span-7 flex flex-col min-h-0 bg-[#0E1015] border border-[#22262E] rounded-[4px] overflow-hidden">
            <CamundaBpmnViewer
              xml={bpmnXml}
              selectedNodeId={selectedNodeDetails?.id}
              onNodeSelect={(evt: BpmnNodeClickEvent) => {
                setSelectedNodeDetails({
                  id: evt.id,
                  type: evt.type,
                  name: evt.name,
                  businessRuleId: evt.businessRuleId,
                  userStoryId: evt.userStoryId,
                  validationRuleId: evt.validationRuleId,
                });
                setIsInspectorOpen(true);
                appendTerminalLog(`[BPMN ORCHESTRATOR] Selected Node: ${evt.name} (${evt.id})`);
              }}
              onSimulationStep={(stepName, nodeId) => {
                appendTerminalLog(`[WORKFLOW SIMULATION] Stage: ${stepName} (${nodeId})`);
              }}
            />
          </div>
          <div className="col-span-12 lg:col-span-5 flex flex-col min-h-0 overflow-y-auto">
            <ContractWireframePreview
              projectName={activeWorkspace?.name || 'Target Application'}
              targetUrl={currentTargetUrl}
              apiEndpoint={discoveryResult?.apiEndpoints?.[0]?.path || '/api'}
              validationRules={validationRules}
              onStateChange={(state: WireframeState) => {
                appendTerminalLog(`[WIREFRAME SIMULATOR] State transitioned to ${state}`);
              }}
              onDispatchSuccess={(latency, status) => {
                appendTerminalLog(`[ORCHESTRATOR DISPATCH] Invariants verified · HTTP ${status} in ${latency}ms`);
              }}
            />
          </div>
        </div>
      )}

      {/* View 2: System Architecture Deconstructor (HLA, LLA, and Blueprint) */}
      {step2SubTab === 'ARCHITECTURE' && (
        <div className="flex-1 overflow-hidden flex flex-col min-h-0">
          <ArchitectureDeconstructorWorkbench
            input={{
              appName: activeWorkspace?.name || 'Target Application',
              targetUrl: currentTargetUrl,
              apiEndpoints: discoveryResult?.apiEndpoints || [],
              databaseTables: discoveryResult?.databaseTables || [],
              domBindings: discoveryResult?.domTraceability || [],
              validationRules,
              businessRules: brdMatrixRows,
              rawMoMNotes,
            }}
            initialMode="HLA"
            upstreamLinkedProject={linkedUpstreamProject}
          />
        </div>
      )}
      {/* View 3: Reverse Data Flow Diagram (IEEE 1016 / Gane-Sarson & UU PDP) */}
      {step2SubTab === 'REVERSE_DFD' && (
        <div className="flex-1 overflow-hidden flex flex-col min-h-0">
          <ReverseDfdWorkbench
            appName={activeWorkspace?.name || 'Target Application'}
            targetUrl={currentTargetUrl}
            apiEndpoints={discoveryResult?.apiEndpoints || []}
            databaseTables={discoveryResult?.databaseTables || []}
            validationRules={validationRules}
            businessRules={brdMatrixRows}
            initialResult={compiledSdlcState?.reverseDfdResult}
            onAppendLog={appendTerminalLog}
          />
        </div>
      )}
    </div>
  );
};

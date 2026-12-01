'use client';

import React from 'react';
import {
  History,
  X,
  Save,
  Clock,
  Trash2,
  Plus,
  FileText,
  Globe,
  GitBranch,
  Folder,
} from 'lucide-react';
import type {
  ProjectIndexEntry,
  ProjectHistoricalSnapshot,
  RegressionDiffSummary,
} from '@/services/workspaceVaultService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';

export interface WorkspaceVaultModalsProps {
  locale: 'en' | 'id';
  copy: any;
  isVaultHistoryOpen: boolean;
  setIsVaultHistoryOpen: (open: boolean) => void;
  vaultModalTab: 'SNAPSHOTS' | 'PROJECTS';
  setVaultModalTab: (tab: 'SNAPSHOTS' | 'PROJECTS') => void;
  compiledSdlcState: CompiledSdlcState | null;
  isSavingSnapshot: boolean;
  handleSaveSnapshotToVault: () => void;
  regressionDiffSummary: RegressionDiffSummary | null;
  projectSnapshots: ProjectHistoricalSnapshot[];
  vaultProjects: ProjectIndexEntry[];
  activeVaultProjectId: string;
  handleSwitchVaultProject: (projectId: string) => void;
  handleDeleteVaultProject: (projectId: string) => void;
  isNewProjectModalOpen: boolean;
  setIsNewProjectModalOpen: (open: boolean) => void;
  setActiveStep: (step: number) => void;
  setStep1SourceTab: (tab: 'WEB_URL' | 'GIT_REPO' | 'ZIP_FOLDER' | 'STAKEHOLDER_MOM') => void;
  setGreenfieldProjectName: (name: string) => void;
  setBlindTargetUrl: (url: string) => void;
  setLoginSurfaceProbe: (probe: any) => void;
  targetUrlInputRef?: React.RefObject<HTMLInputElement | null>;
}

export function WorkspaceVaultModals({
  locale,
  copy,
  isVaultHistoryOpen,
  setIsVaultHistoryOpen,
  vaultModalTab,
  setVaultModalTab,
  compiledSdlcState,
  isSavingSnapshot,
  handleSaveSnapshotToVault,
  regressionDiffSummary,
  projectSnapshots,
  vaultProjects,
  activeVaultProjectId,
  handleSwitchVaultProject,
  handleDeleteVaultProject,
  isNewProjectModalOpen,
  setIsNewProjectModalOpen,
  setActiveStep,
  setStep1SourceTab,
  setGreenfieldProjectName,
  setBlindTargetUrl,
  setLoginSurfaceProbe,
  targetUrlInputRef,
}: WorkspaceVaultModalsProps) {
  const isId = locale === 'id';

  return (
    <>
      {/* 6. PERMANENT WORKSPACE VAULT & SNAPSHOT HISTORY MODAL */}
      {isVaultHistoryOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 pointer-events-auto"
          onClick={() => setIsVaultHistoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[85vh] bg-[#111317] border border-[#22262E] rounded-[4px] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 bg-[#16191F] border-b border-[#22262E] flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#10B981]" />
                  <h2 className="text-[14px] font-bold text-[#EDEDED] font-sans">{copy.vault.modalTitle}</h2>
                </div>
                <p className="text-xs text-[#707070] font-sans mt-0.5">{copy.vault.modalSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsVaultHistoryOpen(false)}
                className="p-1 text-[#A1A1A1] hover:text-white hover:bg-[#22262E] rounded cursor-pointer"
                aria-label={copy.vault.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 py-2 bg-[#0B0C0E] border-b border-[#22262E] flex flex-wrap items-center justify-between gap-2 font-sans text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setVaultModalTab('SNAPSHOTS')}
                  className={`px-3 py-1 rounded-[2px] cursor-pointer ${
                    vaultModalTab === 'SNAPSHOTS' ? 'bg-[#2563EB] text-white font-bold' : 'text-[#A1A1A1] hover:text-[#EDEDED]'
                  }`}
                >
                  {copy.vault.snapshotsTab} ({projectSnapshots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVaultModalTab('PROJECTS')}
                  className={`px-3 py-1 rounded-[2px] cursor-pointer ${
                    vaultModalTab === 'PROJECTS' ? 'bg-[#2563EB] text-white font-bold' : 'text-[#A1A1A1] hover:text-[#EDEDED]'
                  }`}
                >
                  {copy.vault.projectsTab} ({vaultProjects.length})
                </button>
              </div>

              {compiledSdlcState && (
                <button
                  type="button"
                  onClick={() => handleSaveSnapshotToVault()}
                  disabled={isSavingSnapshot}
                  className="px-3 py-1 bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white font-bold rounded-[2px] flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{isSavingSnapshot ? copy.step12.savingSnapshot : copy.vault.saveSnapshotNow}</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 font-sans text-[11.5px]">
              {vaultModalTab === 'SNAPSHOTS' && (
                <>
                  {regressionDiffSummary ? (
                    <div className="p-3.5 bg-[#0B0C0E] border border-[#3B82F6]/50 rounded-[3px] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#3B82F6]">{copy.vault.diffTitle}</span>
                        <span className="text-[11px] text-[#A1A1A1]">{regressionDiffSummary.comparedAgainstLabel}</span>
                      </div>
                      <p className="text-[12px] text-[#EDEDED] font-sans leading-relaxed">
                        {locale === 'id' ? regressionDiffSummary.plainDiffSummary : regressionDiffSummary.plainDiffSummaryEn}
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1 text-[11px]">
                        <div className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px]">
                          <span className="text-[#707070] block text-[11px]">{copy.vault.passRateDelta}</span>
                          <strong className={regressionDiffSummary.passRateDelta >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                            {regressionDiffSummary.passRateDelta >= 0 ? `+${regressionDiffSummary.passRateDelta}%` : `${regressionDiffSummary.passRateDelta}%`}
                          </strong>
                        </div>
                        <div className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px]">
                          <span className="text-[#707070] block text-[11px]">{copy.vault.newModules}</span>
                          <strong className="text-[#3B82F6]">+{regressionDiffSummary.newModulesAdded.length}</strong>
                        </div>
                        <div className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px]">
                          <span className="text-[#707070] block text-[11px]">{copy.vault.removedModules}</span>
                          <strong className="text-[#F59E0B]">-{regressionDiffSummary.removedModules.length}</strong>
                        </div>
                        <div className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px]">
                          <span className="text-[#707070] block text-[11px]">{copy.vault.newApis}</span>
                          <strong className="text-[#8B5CF6]">+{regressionDiffSummary.newApisAdded.length}</strong>
                        </div>
                        <div className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px]">
                          <span className="text-[#707070] block text-[11px]">{copy.vault.bugsResolved}</span>
                          <strong className="text-[#10B981]">{regressionDiffSummary.bugsResolved.length}</strong>
                        </div>
                        <div className="p-2 bg-[#111317] border border-[#22262E] rounded-[2px]">
                          <span className="text-[#707070] block text-[11px]">{copy.vault.newBugs}</span>
                          <strong className="text-[#EF4444]">{regressionDiffSummary.newBugsIntroduced.length}</strong>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-[#0B0C0E] border border-[#22262E] rounded-[3px] text-[#A1A1A1] text-xs">
                      {copy.vault.noPriorSnapshot}
                    </div>
                  )}

                  <div className="border border-[#22262E] rounded-[3px] overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#16191F] text-[#707070] uppercase text-xs border-b border-[#22262E]">
                        <tr>
                          <th className="p-2.5 border-r border-[#22262E]">{isId ? 'Versi / Snapshot' : 'Version / Snapshot'}</th>
                          <th className="p-2.5 border-r border-[#22262E]">{isId ? 'Modul' : 'Modules'}</th>
                          <th className="p-2.5 border-r border-[#22262E]">{isId ? 'API' : 'APIs'}</th>
                          <th className="p-2.5 border-r border-[#22262E]">{isId ? 'Tingkat Lulus QA' : 'QA Pass Rate'}</th>
                          <th className="p-2.5 border-r border-[#22262E]">{isId ? 'Bug Terbuka' : 'Open Bugs'}</th>
                          <th className="p-2.5">{isId ? 'UAT' : 'UAT'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#22262E]">
                        {projectSnapshots.map((snap) => (
                          <tr key={snap.snapshotId} className="hover:bg-[#16191F]/50">
                            <td className="p-2.5 border-r border-[#22262E] font-bold text-[#EDEDED]">
                              <div className="flex items-center gap-1.5">
                                <Clock className="h-3 w-3 text-[#3B82F6]" />
                                <span>{snap.versionLabel}</span>
                              </div>
                            </td>
                            <td className="p-2.5 border-r border-[#22262E] tabular-nums">{snap.modulesCount}</td>
                            <td className="p-2.5 border-r border-[#22262E] tabular-nums">{snap.apisCount}</td>
                            <td className="p-2.5 border-r border-[#22262E] tabular-nums text-[#10B981] font-bold">
                              {snap.passedTests}/{snap.totalTests} ({snap.passRatePercent}%)
                            </td>
                            <td className="p-2.5 border-r border-[#22262E] tabular-nums text-[#EF4444]">{snap.openBugsCount}</td>
                            <td className="p-2.5 tabular-nums text-[#3B82F6]">{snap.uatAcceptedCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {vaultModalTab === 'PROJECTS' && (
                <div className="space-y-2">
                  {vaultProjects.map((proj) => (
                    <div
                      key={proj.projectId}
                      className={`p-3 bg-[#0B0C0E] border rounded-[3px] flex flex-wrap items-center justify-between gap-2 ${
                        proj.projectId === activeVaultProjectId ? 'border-[#2563EB]' : 'border-[#22262E]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#EDEDED] text-[12.5px]">{proj.projectName}</span>
                          <span className="px-1.5 py-0.2 bg-[#16191F] border border-[#22262E] text-[11px] text-[#3B82F6] rounded-[2px]">
                            {proj.projectType}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#707070] truncate mt-0.5">
                          {proj.targetUrl} · {proj.latestPassRatePercent}% Pass · {proj.snapshotCount} snapshots
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            handleSwitchVaultProject(proj.projectId);
                            setIsVaultHistoryOpen(false);
                          }}
                          className="px-2.5 py-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-[11px] rounded-[2px] cursor-pointer"
                        >
                          {copy.vault.loadProject}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteVaultProject(proj.projectId)}
                          className="p-1.5 bg-[#16191F] border border-[#22262E] hover:border-[#EF4444] text-[#EF4444] rounded-[2px] cursor-pointer"
                          title={copy.vault.deleteProject}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. CREATE NEW PROJECT WORKSPACE MODAL (Greenfield / Web / Git / ZIP) */}
      {isNewProjectModalOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 pointer-events-auto"
          onClick={() => setIsNewProjectModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-[#111317] border border-[#22262E] rounded-[4px] overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 bg-[#16191F] border-b border-[#22262E] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#3B82F6]" />
                <h2 className="text-[13.5px] font-bold text-[#EDEDED] font-sans">{copy.vault.createNewModalTitle}</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsNewProjectModalOpen(false)}
                className="p-1 text-[#A1A1A1] hover:text-white rounded cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 font-sans text-[11.5px]">
              <p className="text-[#A1A1A1] font-sans text-[12px]">{copy.vault.createNewDesc}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveStep(1);
                    setStep1SourceTab('STAKEHOLDER_MOM');
                    setGreenfieldProjectName('');
                    setIsNewProjectModalOpen(false);
                  }}
                  className="p-3 bg-[#0B0C0E] border border-[#8B5CF6]/50 hover:border-[#8B5CF6] text-left rounded-[3px] space-y-1 cursor-pointer"
                >
                  <FileText className="h-4 w-4 text-[#A78BFA]" />
                  <div className="font-bold text-[#EDEDED]">{copy.vault.startFromZeroBtn}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStep(1);
                    setStep1SourceTab('WEB_URL');
                    setBlindTargetUrl('');
                    setLoginSurfaceProbe(null);
                    setIsNewProjectModalOpen(false);
                    setTimeout(() => targetUrlInputRef?.current?.focus(), 50);
                  }}
                  className="p-3 bg-[#0B0C0E] border border-[#D97706]/50 hover:border-[#D97706] text-left rounded-[3px] space-y-1 cursor-pointer"
                >
                  <Globe className="h-4 w-4 text-[#F59E0B]" />
                  <div className="font-bold text-[#EDEDED]">{copy.vault.startFromUrlBtn}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStep(1);
                    setStep1SourceTab('GIT_REPO');
                    setIsNewProjectModalOpen(false);
                  }}
                  className="p-3 bg-[#0B0C0E] border border-[#2563EB]/50 hover:border-[#2563EB] text-left rounded-[3px] space-y-1 cursor-pointer"
                >
                  <GitBranch className="h-4 w-4 text-[#3B82F6]" />
                  <div className="font-bold text-[#EDEDED]">{copy.vault.startFromGitBtn}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveStep(1);
                    setStep1SourceTab('ZIP_FOLDER');
                    setIsNewProjectModalOpen(false);
                  }}
                  className="p-3 bg-[#0B0C0E] border border-[#059669]/50 hover:border-[#059669] text-left rounded-[3px] space-y-1 cursor-pointer"
                >
                  <Folder className="h-4 w-4 text-[#10B981]" />
                  <div className="font-bold text-[#EDEDED]">{copy.vault.startFromZipBtn}</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

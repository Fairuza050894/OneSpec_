'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Code2,
  Send,
  ShieldCheck,
  Archive,
  RotateCw,
} from 'lucide-react';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import { unifiedReportGenerator } from '@/services/unifiedReportGenerator';
import { exportErdDdl, exportErdMetadataJson, exportErdMermaid, exportStructurizrDsl } from '@/services/architecture/structurizrExporterClient';
import { isSystemIr } from '@/types/systemIr';

export interface ExportBundleDropdownProps {
  compiledState: CompiledSdlcState | null;
  activeVaultProjectId?: string;
  locale?: 'en' | 'id';
  className?: string;
  isStale?: boolean;
}

export function ExportBundleDropdown({
  compiledState,
  activeVaultProjectId,
  locale = 'id',
  className = '',
  isStale = false,
}: ExportBundleDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isExportingXlsx, setIsExportingXlsx] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const appName = compiledState?.appName || 'OneSpec_Project';
  const slug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'onespec';
  const targetUrl = compiledState?.targetUrl || 'http://localhost:3000/';
  const downloadText = (content: string, fileName: string, type: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a'); link.href = url; link.download = fileName; link.click(); URL.revokeObjectURL(url);
  };

  // 1. Download Excel QA Workbook (.xlsx)
  const handleDownloadXlsx = async () => {
    if (!compiledState) return;
    setIsExportingXlsx(true);
    try {
      const xlsxBuffer = unifiedReportGenerator.generateExcelQaWorkbookXlsx({
        appName,
        targetUrl,
        testScenarios: compiledState.testScenarios || [],
        rtmRows: compiledState.rtmRows || [],
        bugReports: compiledState.bugReports || [],
        uatFlows: compiledState.uatFlows || [],
        dataDictionary:
          compiledState.knowledgeGraphSummary?.azDocumentationLibrary?.book2BusinessAnalyst
            ?.masterDataDictionary || [],
        compiledState,
        locale,
      });

      const blob = new Blob([xlsxBuffer as unknown as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `OneSpec_QA_Workbook_${slug}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export Excel QA Workbook:', err);
    } finally {
      setIsExportingXlsx(false);
    }
  };

  // 2. Download Word User Manual (.docx)
  const handleDownloadDocx = async () => {
    if (!compiledState) return;
    setIsExportingDocx(true);
    try {
      const res = await fetch('/api/export/document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format: 'docx',
          compiledState,
          locale,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from document exporter`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `OneSpec_User_Manual_${slug}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export Word manual:', err);
    } finally {
      setIsExportingDocx(false);
    }
  };

  const projectParam = activeVaultProjectId ? `&projectId=${encodeURIComponent(activeVaultProjectId)}` : '';

  return (
    <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-1.5 px-2.5 h-7 bg-[#101217] border border-white/[0.08] hover:border-zinc-500 text-zinc-300 hover:text-white rounded-[4px] text-[11px] font-medium transition-colors cursor-pointer select-none"
        title={locale === 'id' ? 'Ekspor Bundle Laporan & Otomasi SDLC' : 'Export Reports & SDLC Automation Bundle'}
      >
        <Download className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
        <span>{locale === 'id' ? 'Export Bundle' : 'Export Bundle'}</span>
        <ChevronDown
          className={`w-3 h-3 text-zinc-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          strokeWidth={1.5}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-64 bg-[#101217] border border-white/[0.1] rounded-[6px] shadow-2xl p-1.5 z-50 flex flex-col gap-0.5 text-[11.5px] select-none">
          <div className="px-2 py-1 text-xs font-sans font-semibold text-zinc-400 uppercase tracking-wider">
            {locale === 'id' ? 'Semua Artefak (1-Click)' : 'All Artifacts (1-Click)'}
          </div>
          {isStale ? (
            <div
              className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] text-zinc-500 opacity-60 cursor-not-allowed select-none"
              title={locale === 'id' ? 'Nonaktif: Data dikompilasi dengan engine lama (basi). Jalankan ulang pipeline.' : 'Disabled: Data compiled with older engine (stale). Re-run pipeline.'}
            >
              <div className="flex items-center gap-2">
                <Archive className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
                <span>Unified Bundle (.zip)</span>
              </div>
              <span className="text-xs text-amber-500 font-sans">{locale === 'id' ? 'Basi (Nonaktif)' : 'Stale (Disabled)'}</span>
            </div>
          ) : (
            <a
              href={`/api/sdlc/export-all-bundle?format=zip${projectParam}`}
              download={`${slug}_enterprise_sdlc_bundle.zip`}
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Archive className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
                <span>Unified Bundle (.zip)</span>
              </div>
              <span className="text-xs text-zinc-400 font-mono">10 Files</span>
            </a>
          )}

          <div className="h-px bg-white/[0.06] my-1" />

          <div className="px-2 py-1 text-xs font-sans font-semibold text-zinc-400 uppercase tracking-wider">
            {locale === 'id' ? 'Dokumen & Spreadsheet' : 'Documents & Reports'}
          </div>
          <button
            type="button"
            onClick={() => {
              handleDownloadXlsx();
              setIsOpen(false);
            }}
            disabled={isExportingXlsx || !compiledState}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer text-left w-full group disabled:opacity-40"
          >
            <div className="flex items-center gap-2">
              {isExportingXlsx ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin text-zinc-400" strokeWidth={1.5} />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
              )}
              <span>QA Workbook (.xlsx)</span>
            </div>
            <span className="text-xs text-zinc-400 font-mono">16 Sheets</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleDownloadDocx();
              setIsOpen(false);
            }}
            disabled={isExportingDocx || !compiledState}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer text-left w-full group disabled:opacity-40"
          >
            <div className="flex items-center gap-2">
              {isExportingDocx ? (
                <RotateCw className="w-3.5 h-3.5 animate-spin text-zinc-400" strokeWidth={1.5} />
              ) : (
                <FileText className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
              )}
              <span>User Manual (.docx)</span>
            </div>
            <span className="text-xs text-zinc-400 font-sans">ISO 26514</span>
          </button>

          <a
            href={`/api/sdlc/automation-bundle?format=iso-conformance${projectParam}`}
            download="ISO_CONFORMANCE_STATEMENT.md"
            onClick={() => setIsOpen(false)}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer group"
            title={locale === 'id' ? 'Pernyataan Ruang Lingkup Kesesuaian Standar ISO & Tindakan Manusia' : 'ISO Conformance Scope & Required Human Actions Statement'}
          >
            <div className="flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
              <span>{locale === 'id' ? 'Pernyataan ISO (.md)' : 'ISO Statement (.md)'}</span>
            </div>
            <span className="text-xs text-zinc-400 font-sans">{locale === 'id' ? 'Ruang Lingkup ISO' : 'ISO Scope'}</span>
          </a>

          <div className="h-px bg-white/[0.06] my-1" />

          <div className="px-2 py-1 text-xs font-sans font-semibold text-zinc-400 uppercase tracking-wider">
            {locale === 'id' ? 'Otomasi & Kode' : 'Automation & Code'}
          </div>
          {compiledState?.discoveryResult?.systemIr && isSystemIr(compiledState.discoveryResult.systemIr) && <>
            <a href="#" onClick={async (event) => { event.preventDefault(); const res = await fetch('/api/export/document', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'structurizr', compiledState, locale }) }); if (res.ok) downloadText(await res.text(), `${slug}.dsl`, 'text/plain'); setIsOpen(false); }} className="px-2.5 py-1.5 text-zinc-200 hover:bg-white/[0.06] rounded-[4px]">{locale === 'id' ? 'Arsitektur Structurizr (.dsl)' : 'Structurizr Architecture (.dsl)'}</a>
            <button type="button" onClick={() => { downloadText(exportErdMetadataJson(compiledState.discoveryResult.systemIr!), `${slug}-erd-metadata.json`, 'application/json'); setIsOpen(false); }} className="px-2.5 py-1.5 text-left text-zinc-200 hover:bg-white/[0.06] rounded-[4px]">{locale === 'id' ? 'Metadata ERD (.json)' : 'ERD Metadata (.json)'}</button>
            <button type="button" onClick={() => { downloadText(exportErdMermaid(compiledState.discoveryResult.systemIr!), `${slug}-erd.mmd`, 'text/plain'); setIsOpen(false); }} className="px-2.5 py-1.5 text-left text-zinc-200 hover:bg-white/[0.06] rounded-[4px]">{locale === 'id' ? 'Diagram ERD Mermaid (.mmd)' : 'Mermaid ERD Diagram (.mmd)'}</button>
            <button type="button" onClick={() => { downloadText(exportErdDdl(compiledState.discoveryResult.systemIr!), `${slug}-erd.sql`, 'text/sql'); setIsOpen(false); }} className="px-2.5 py-1.5 text-left text-zinc-200 hover:bg-white/[0.06] rounded-[4px]">{locale === 'id' ? 'Skema ERD SQL DDL (.sql)' : 'ERD SQL DDL (.sql)'}</button>
          </>}
          <a
            href={`/api/sdlc/automation-bundle?format=playwright${projectParam}`}
            download={`${slug}.spec.ts`}
            onClick={() => setIsOpen(false)}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <Code2 className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
              <span>Playwright (.spec.ts)</span>
            </div>
            <span className="text-xs text-zinc-400 font-mono">E2E</span>
          </a>

          <a
            href={`/api/sdlc/automation-bundle?format=postman${projectParam}`}
            download={`${slug}.postman_collection.json`}
            onClick={() => setIsOpen(false)}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <Send className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
              <span>Postman Collection</span>
            </div>
            <span className="text-xs text-zinc-400 font-mono">v2.1</span>
          </a>

          <a
            href={`/api/sdlc/automation-bundle?format=git-patch${projectParam}`}
            download={`${slug}-contoh-patch-ilustratif.patch`}
            onClick={() => setIsOpen(false)}
            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] hover:bg-white/[0.06] text-zinc-200 transition-colors cursor-pointer group"
            title="Contoh Patch (ilustratif, tidak untuk diterapkan)"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-200" strokeWidth={1.5} />
              <span>Contoh Patch (ilustratif, tidak untuk diterapkan)</span>
            </div>
            <span className="text-xs text-zinc-400 font-mono">.patch</span>
          </a>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DataDrivenDataset,
  DataDrivenDatasetType,
  DataDrivenRow,
} from '@/types/testing';
import type { DiscoveredApiEndpoint, FeatureModuleSurface } from '@/types/sdlc';
import { useStudioLocale } from '@/lib/i18n';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import {
  buildAutoSeedRowsForTarget,
  exportDataDrivenExecutionWorkbookXlsx,
} from '@/services/testing/dataDrivenMatrixService';

export interface DataDrivenMatrixPanelProps {
  projectId: string;
  targetUrl: string;
  datasets: DataDrivenDataset[];
  onDatasetsChange: (nextDatasets: DataDrivenDataset[]) => void;
  defaultTcId?: string;
  apiEndpoints?: DiscoveredApiEndpoint[];
  featureModules?: FeatureModuleSurface[];
  onBackToRtm?: () => void;
}

export function DataDrivenMatrixPanel({
  projectId,
  targetUrl,
  datasets,
  onDatasetsChange,
  defaultTcId = 'TC-001',
  apiEndpoints = [],
  featureModules = [],
  onBackToRtm,
}: DataDrivenMatrixPanelProps) {
  const { locale, copy } = useStudioLocale();
  const d = copy.dataDriven;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const uniqueApis = React.useMemo(() => {
    const seen = new Set<string>();
    const list: DiscoveredApiEndpoint[] = [];
    for (const ep of apiEndpoints) {
      const k = `${(ep.method || 'GET').toUpperCase()}::${ep.path}`;
      if (!ep.path || seen.has(k)) continue;
      seen.add(k);
      list.push(ep);
    }
    return list;
  }, [apiEndpoints]);

  const uniqueRoutes = React.useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ moduleId: string; moduleName: string; routePath: string }> = [];
    for (const fm of featureModules) {
      const route = (fm.routePath || '/').trim() || '/';
      if (seen.has(route)) continue;
      seen.add(route);
      list.push({
        moduleId: fm.moduleId,
        moduleName: fm.moduleName,
        routePath: route,
      });
    }
    return list;
  }, [featureModules]);

  const defaultApiEp = uniqueApis[0];
  const defaultUiRoute = uniqueRoutes[0]?.routePath || '/';

  const activeDataset: DataDrivenDataset = datasets[0] || {
    datasetId: 'DDT-001',
    projectId: projectId || 'active-project',
    name: 'Primary Test Data Matrix',
    targetEndpoint: defaultApiEp?.path || '',
    httpMethod: defaultApiEp?.method || 'GET',
    targetRoutePath: defaultUiRoute,
    updatedAt: new Date(0).toISOString(),
    rows: [],
  };

  const [runMode, setRunMode] = useState<'API' | 'UI'>('API');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const commitDataset = (nextDs: DataDrivenDataset) => {
    const rest = datasets.slice(1);
    onDatasetsChange([nextDs, ...rest]);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorBanner(null);

    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let b64 = '';
      for (let i = 0; i < bytes.length; i += 1) {
        b64 += String.fromCharCode(bytes[i]);
      }
      const contentBase64 = btoa(b64);

      const res = await fetch('/api/testing/data-driven', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'parse-upload',
          fileName: file.name,
          contentBase64,
          projectId: activeDataset.projectId,
          targetEndpoint: activeDataset.targetEndpoint,
          httpMethod: activeDataset.httpMethod,
          targetRoutePath: activeDataset.targetRoutePath,
        }),
      });
      const json = (await res.json()) as { success?: boolean; dataset?: DataDrivenDataset; error?: string };
      if (json.success && json.dataset) {
        commitDataset(json.dataset);
      } else {
        setErrorBanner(json.error || 'Import failed');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Import failed');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportTemplate = async (format: 'csv' | 'xlsx') => {
    setErrorBanner(null);
    const seedDs: DataDrivenDataset =
      activeDataset.rows.length > 0
        ? activeDataset
        : {
            ...activeDataset,
            rows: [
              {
                rowId: 'ROW-001',
                datasetType: 'POSITIVE',
                targetTcId: defaultTcId,
                inputs: { query: 'nominal' },
                expectedStatus: 200,
                executionStatus: 'NOT_RUN',
                provenance: 'NOT_RUN',
              },
            ],
          };

    const res = await fetch('/api/testing/data-driven', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'export-template',
        dataset: seedDs,
      }),
    });
    const json = (await res.json()) as {
      success?: boolean;
      csv?: string;
      xlsxBase64?: string;
      error?: string;
    };
    if (!json.success) {
      setErrorBanner(json.error || 'Template export failed');
      return;
    }

    if (format === 'csv' && json.csv) {
      const blob = new Blob([json.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDataset.datasetId.toLowerCase()}-template.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (format === 'xlsx' && json.xlsxBase64) {
      const raw = atob(json.xlsxBase64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      const blob = new Blob([bytes.buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDataset.datasetId.toLowerCase()}-template.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleAutoSeedRows = () => {
    setErrorBanner(null);
    const seeded = buildAutoSeedRowsForTarget({
      mode: runMode,
      targetEndpoint: activeDataset.targetEndpoint,
      httpMethod: activeDataset.httpMethod,
      targetRoutePath: activeDataset.targetRoutePath,
      apiEndpoints: uniqueApis,
      featureModules,
      defaultTcId,
      existingRowCount: activeDataset.rows.length,
    });
    commitDataset({
      ...activeDataset,
      updatedAt: new Date().toISOString(),
      rows: [...activeDataset.rows, ...seeded],
    });
  };

  const handleExportExecutionMatrixXlsx = () => {
    setErrorBanner(null);
    const bytes = exportDataDrivenExecutionWorkbookXlsx([activeDataset], locale);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDataset.datasetId.toLowerCase()}-execution-matrix.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddRow = () => {
    const nextNum = activeDataset.rows.length + 1;
    const newRow: DataDrivenRow = {
      rowId: `ROW-${String(nextNum).padStart(3, '0')}`,
      datasetType: 'POSITIVE',
      targetTcId: defaultTcId,
      inputs: {},
      expectedStatus: 200,
      executionStatus: 'NOT_RUN',
      provenance: 'NOT_RUN',
    };
    commitDataset({
      ...activeDataset,
      updatedAt: new Date().toISOString(),
      rows: [...activeDataset.rows, newRow],
    });
  };

  const handleExecuteMatrix = async () => {
    if (activeDataset.rows.length === 0) return;
    setIsRunning(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/testing/data-driven', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          dataset: activeDataset,
          targetUrl,
          mode: runMode,
        }),
      });
      const json = (await res.json()) as { success?: boolean; dataset?: DataDrivenDataset; error?: string };
      if (json.success && json.dataset) {
        commitDataset(json.dataset);
      } else {
        setErrorBanner(json.error || 'Execution failed');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div
      data-testid="data-driven-matrix-panel"
      className="flex flex-col h-full bg-[#0B0C0E] p-3 space-y-3 overflow-y-auto"
    >
      {/* Header & Controls */}
      <div className="p-3 bg-[#111317] border border-[#22262E] rounded space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBackToRtm && (
              <button
                type="button"
                data-testid="ddt-back-to-rtm-btn"
                onClick={onBackToRtm}
                className="px-2.5 py-1 bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-xs font-semibold text-[#EDEDED] rounded flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5 text-sky-400" />
                <span>{d.backToRtmBtn}</span>
              </button>
            )}
            <FileSpreadsheet className="h-4 w-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#EDEDED]">{d.title}</h3>
              <p className="text-xs text-[#94A3B8]">{d.subtitle}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,.xlsx"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-xs font-medium text-[#EDEDED] rounded flex items-center gap-1 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              <span>{d.uploadBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportTemplate('csv')}
              className="px-2.5 py-1 bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-xs font-medium text-[#CBD5E1] rounded flex items-center gap-1 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{d.exportCsvBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportTemplate('xlsx')}
              className="px-2.5 py-1 bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-xs font-medium text-[#CBD5E1] rounded flex items-center gap-1 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{d.exportXlsxBtn}</span>
            </button>
            <button
              type="button"
              data-testid="ddt-export-matrix-xlsx-btn"
              onClick={handleExportExecutionMatrixXlsx}
              className="px-2.5 py-1 bg-indigo-950/60 hover:bg-indigo-900/70 border border-indigo-700/60 text-xs font-semibold text-indigo-200 rounded flex items-center gap-1 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-indigo-300" />
              <span>{d.exportMatrixXlsxBtn}</span>
            </button>
            <button
              type="button"
              data-testid="ddt-auto-seed-btn"
              onClick={handleAutoSeedRows}
              className="px-2.5 py-1 bg-amber-950/50 hover:bg-amber-900/60 border border-amber-700/60 text-xs font-semibold text-amber-200 rounded flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>{d.autoSeedBtn}</span>
            </button>
            <button
              type="button"
              data-testid="ddt-add-row-btn"
              onClick={handleAddRow}
              className="px-2.5 py-1 bg-[#1A1D24] hover:bg-[#232833] border border-[#2E3440] text-xs font-medium text-[#EDEDED] rounded flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-400" />
              <span>{d.addRowBtn}</span>
            </button>
            <button
              type="button"
              data-testid="ddt-run-matrix-btn"
              disabled={isRunning || activeDataset.rows.length === 0}
              onClick={handleExecuteMatrix}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{isRunning ? d.runningLabel : d.runMatrixBtn}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs pt-1.5 border-t border-[#1E232E]">
          <div className="flex items-center gap-1.5">
            <select
              value={runMode}
              aria-label={d.modeApi}
              onChange={(e) => setRunMode(e.target.value as 'API' | 'UI')}
              className="px-2 py-1 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
            >
              <option value="API">{d.modeApi}</option>
              <option value="UI">{d.modeUi}</option>
            </select>
            {runMode === 'API' && (
              <select
                value={activeDataset.httpMethod || 'GET'}
                aria-label="HTTP Method"
                onChange={(e) => commitDataset({ ...activeDataset, httpMethod: e.target.value })}
                className="px-2 py-1 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
            )}
          </div>
          <label className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[260px]">
            <span className="text-xs text-[#94A3B8] whitespace-nowrap">{d.endpointLabel}:</span>
            <select
              data-testid="ddt-endpoint-picker"
              aria-label={d.endpointLabel}
              value={
                runMode === 'UI'
                  ? uniqueRoutes.some((r) => r.routePath === activeDataset.targetRoutePath)
                    ? activeDataset.targetRoutePath
                    : '__custom__'
                  : uniqueApis.some(
                      (ep) =>
                        ep.path === activeDataset.targetEndpoint &&
                        ep.method.toUpperCase() === (activeDataset.httpMethod || 'GET').toUpperCase()
                    )
                  ? `${(activeDataset.httpMethod || 'GET').toUpperCase()}::${activeDataset.targetEndpoint}`
                  : '__custom__'
              }
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__custom__') return;
                if (runMode === 'UI') {
                  commitDataset({ ...activeDataset, targetRoutePath: val });
                } else {
                  const sep = val.indexOf('::');
                  if (sep > 0) {
                    const method = val.slice(0, sep);
                    const path = val.slice(sep + 2);
                    commitDataset({ ...activeDataset, httpMethod: method, targetEndpoint: path });
                  }
                }
              }}
              className="px-2 py-1 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED] max-w-[280px]"
            >
              {runMode === 'UI'
                ? uniqueRoutes.map((r) => (
                    <option key={r.routePath} value={r.routePath}>
                      {r.moduleId} · {r.moduleName} ({r.routePath})
                    </option>
                  ))
                : uniqueApis.map((ep) => (
                    <option
                      key={`${ep.method}::${ep.path}`}
                      value={`${ep.method.toUpperCase()}::${ep.path}`}
                    >
                      {ep.method.toUpperCase()} {ep.path}
                    </option>
                  ))}
              <option value="__custom__">{d.customPathOption}</option>
            </select>
            <input
              type="text"
              data-testid="ddt-endpoint-input"
              placeholder={d.endpointPlaceholder}
              value={runMode === 'UI' ? activeDataset.targetRoutePath || '' : activeDataset.targetEndpoint || ''}
              onChange={(e) =>
                commitDataset(
                  runMode === 'UI'
                    ? { ...activeDataset, targetRoutePath: e.target.value }
                    : { ...activeDataset, targetEndpoint: e.target.value }
                )
              }
              className="flex-1 min-w-[160px] px-2 py-1 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED] font-mono"
            />
          </label>
        </div>

        {errorBanner && (
          <div className="px-2.5 py-1.5 bg-rose-950/60 border border-rose-700/60 rounded text-xs text-rose-200">
            {errorBanner}
          </div>
        )}
      </div>

      {/* Dataset Grid */}
      {activeDataset.rows.length === 0 ? (
        <div className="p-6 bg-[#111317] border border-[#22262E] rounded text-center text-xs text-[#94A3B8]">
          {d.emptyNotice}
        </div>
      ) : (
        <div className="border border-[#22262E] rounded bg-[#111317] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#161922] border-b border-[#22262E] text-[#94A3B8]">
                <th className="p-2">{d.colRowId}</th>
                <th className="p-2">{d.colType}</th>
                <th className="p-2">{d.colTargetTc}</th>
                <th className="p-2">{d.colInputs}</th>
                <th className="p-2">{d.colExpected}</th>
                <th className="p-2">{d.colActual}</th>
                <th className="p-2">{d.colVerdict}</th>
                <th className="p-2 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E232E]">
              {activeDataset.rows.map((row, idx) => (
                <tr key={row.rowId || idx} className="hover:bg-[#141820]">
                  <td className="p-2 font-mono text-[#EDEDED] whitespace-nowrap">{row.rowId}</td>
                  <td className="p-2">
                    <select
                      value={row.datasetType}
                      onChange={(e) =>
                        commitDataset({
                          ...activeDataset,
                          rows: activeDataset.rows.map((r, rIdx) =>
                            rIdx === idx
                              ? { ...r, datasetType: e.target.value as DataDrivenDatasetType }
                              : r
                          ),
                        })
                      }
                      className="px-1.5 py-0.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                    >
                      <option value="POSITIVE">POSITIVE</option>
                      <option value="NEGATIVE">NEGATIVE</option>
                      <option value="BOUNDARY">BOUNDARY</option>
                      <option value="ROLE_MATRIX">ROLE_MATRIX</option>
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={row.targetTcId}
                      onChange={(e) =>
                        commitDataset({
                          ...activeDataset,
                          rows: activeDataset.rows.map((r, rIdx) =>
                            rIdx === idx ? { ...r, targetTcId: e.target.value } : r
                          ),
                        })
                      }
                      className="w-24 px-1.5 py-0.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs font-mono text-[#EDEDED]"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      defaultValue={JSON.stringify(row.inputs || {})}
                      onBlur={(e) => {
                        try {
                          const parsed = JSON.parse(e.target.value);
                          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            commitDataset({
                              ...activeDataset,
                              rows: activeDataset.rows.map((r, rIdx) =>
                                rIdx === idx ? { ...r, inputs: parsed } : r
                              ),
                            });
                          }
                        } catch {}
                      }}
                      className="w-56 px-1.5 py-0.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs font-mono text-sky-300"
                    />
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={row.expectedStatus ?? ''}
                        onChange={(e) =>
                          commitDataset({
                            ...activeDataset,
                            rows: activeDataset.rows.map((r, rIdx) =>
                              rIdx === idx
                                ? { ...r, expectedStatus: e.target.value ? Number(e.target.value) : undefined }
                                : r
                            ),
                          })
                        }
                        className="w-16 px-1.5 py-0.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs font-mono text-[#EDEDED]"
                      />
                      <input
                        type="text"
                        value={row.expectedUiText ?? ''}
                        onChange={(e) =>
                          commitDataset({
                            ...activeDataset,
                            rows: activeDataset.rows.map((r, rIdx) =>
                              rIdx === idx ? { ...r, expectedUiText: e.target.value } : r
                            ),
                          })
                        }
                        className="w-28 px-1.5 py-0.5 bg-[#0B0C0E] border border-[#2A303C] rounded text-xs text-[#EDEDED]"
                      />
                    </div>
                  </td>
                  <td className="p-2 text-xs text-[#CBD5E1] max-w-[220px] truncate">
                    {row.actualResult || '—'}
                    {typeof row.durationMs === 'number' ? ` (${row.durationMs}ms)` : ''}
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-xs font-bold border ${
                          row.executionStatus === 'PASS'
                            ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                            : row.executionStatus === 'FAIL'
                            ? 'bg-rose-950/70 text-rose-300 border-rose-700/60'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                        }`}
                      >
                        {row.executionStatus || 'NOT_RUN'}
                      </span>
                      <EvidenceChip provenance={row.provenance || 'NOT_RUN'} />
                    </div>
                  </td>
                  <td className="p-2 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        commitDataset({
                          ...activeDataset,
                          rows: activeDataset.rows.filter((_, rIdx) => rIdx !== idx),
                        })
                      }
                      className="p-1 text-zinc-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

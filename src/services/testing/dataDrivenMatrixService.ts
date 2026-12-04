/**
 * OneSpec SDLC Studio — Data-Driven Test Matrix Parser, Sanitizer & Excel Write-Back Service (P2-02)
 * Supports CSV + XLSX import/export with CSV formula injection defense, secret masking,
 * and Data-Driven Execution workbook sheets for Unified Report Generator.
 */

import type {
  DataDrivenDataset,
  DataDrivenDatasetType,
  DataDrivenRow,
} from '@/types/testing';
import type { DiscoveredApiEndpoint, FeatureModuleSurface } from '@/types/sdlc';
import type { Provenance } from '@/types/provenance';
import { buildXlsxWorkbook, type XlsxSheet } from '@/lib/xlsxWriter';

const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;
const SENSITIVE_KEY_RE = /password|pass|sandi|token|secret|api[-_]?key|auth|pin|cvv/i;

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const needsFormulaGuard =
    FORMULA_INJECTION_RE.test(str) && !/^-\d+(\.\d+)?$/.test(str.trim());
  const guarded = needsFormulaGuard ? `'${str}` : str;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

export function maskSensitiveInputs(
  inputs: Record<string, string | number | boolean>
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(inputs || {})) {
    out[k] = SENSITIVE_KEY_RE.test(k) && String(v).length > 0 ? '••••••' : v;
  }
  return out;
}

function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = (csvText || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function normalizeDatasetType(raw?: string): DataDrivenDatasetType {
  const upper = (raw || '').trim().toUpperCase();
  if (upper === 'NEGATIVE') return 'NEGATIVE';
  if (upper === 'BOUNDARY' || upper === 'BOUNDARY_3PT') return 'BOUNDARY';
  if (upper === 'ROLE_MATRIX' || upper === 'RBAC') return 'ROLE_MATRIX';
  return 'POSITIVE';
}

function coercePrimitive(raw: string): string | number | boolean {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return raw;
}

export function normalizeMatrixRows(
  rawTable: string[][],
  meta?: Partial<Omit<DataDrivenDataset, 'rows'>>
): DataDrivenDataset {
  const now = new Date().toISOString();
  const projectId = meta?.projectId || 'default-project';
  const datasetId =
    meta?.datasetId || `DDT-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  if (rawTable.length < 2) {
    return {
      datasetId,
      projectId,
      name: meta?.name || 'Data-Driven Matrix',
      targetEndpoint: meta?.targetEndpoint,
      httpMethod: meta?.httpMethod,
      targetRoutePath: meta?.targetRoutePath,
      updatedAt: now,
      rows: [],
    };
  }

  const headers = rawTable[0].map((h) => h.trim());
  const lowerHeaders = headers.map((h) => h.toLowerCase());

  const findCol = (candidates: string[]) =>
    lowerHeaders.findIndex((h) => candidates.includes(h));

  const rowIdIdx = findCol(['rowid', 'row_id', 'id', 'scenarioid', 'scenario_id']);
  const typeIdx = findCol(['datasettype', 'dataset_type', 'casetype', 'case_type', 'type']);
  const tcIdx = findCol(['targettcid', 'target_tc_id', 'tcid', 'tc_id', 'scenarioid']);
  const expStatusIdx = findCol(['expectedstatus', 'expected_status', 'status']);
  const expUiIdx = findCol(['expecteduitext', 'expected_ui_text', 'expectedtext', 'expected_text', 'expected']);
  const inputsJsonIdx = findCol(['inputsjson', 'inputs_json', 'payloadjson', 'payload_json', 'inputs']);

  const reservedIndices = new Set(
    [rowIdIdx, typeIdx, tcIdx, expStatusIdx, expUiIdx, inputsJsonIdx].filter((idx) => idx >= 0)
  );
  // Ignore read-only write-back status columns if re-importing exported spreadsheet
  const ignoredExportCols = new Set([
    'actualstatus',
    'actual_status',
    'actualresult',
    'actual_result',
    'executionstatus',
    'execution_status',
    'verdict',
    'durationms',
    'duration_ms',
    'screenshoturl',
    'screenshot_url',
    'provenance',
  ]);

  const rows: DataDrivenRow[] = [];
  for (let rIdx = 1; rIdx < rawTable.length; rIdx += 1) {
    const line = rawTable[rIdx];
    const inputs: Record<string, string | number | boolean> = {};

    if (inputsJsonIdx >= 0 && line[inputsJsonIdx]?.trim()) {
      try {
        const parsed = JSON.parse(line[inputsJsonIdx]);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              inputs[k] = v;
            } else if (v !== null && v !== undefined) {
              inputs[k] = JSON.stringify(v);
            }
          }
        }
      } catch {
        inputs.rawPayload = line[inputsJsonIdx];
      }
    }

    for (let cIdx = 0; cIdx < headers.length; cIdx += 1) {
      if (reservedIndices.has(cIdx)) continue;
      const header = headers[cIdx];
      if (!header || ignoredExportCols.has(header.toLowerCase())) continue;
      const cleanKey = header.startsWith('input.') ? header.slice(6) : header;
      const val = line[cIdx];
      if (val !== undefined && val !== '') {
        inputs[cleanKey] = coercePrimitive(val);
      }
    }

    const expectedRaw = expStatusIdx >= 0 ? line[expStatusIdx]?.trim() : '';
    const expectedStatus =
      expectedRaw && /^\d{3}$/.test(expectedRaw) ? Number(expectedRaw) : undefined;

    rows.push({
      rowId: (rowIdIdx >= 0 ? line[rowIdIdx]?.trim() : '') || `ROW-${String(rIdx).padStart(3, '0')}`,
      datasetType: normalizeDatasetType(typeIdx >= 0 ? line[typeIdx] : undefined),
      targetTcId: (tcIdx >= 0 ? line[tcIdx]?.trim() : '') || 'TC-001',
      inputs,
      expectedStatus,
      expectedUiText: expUiIdx >= 0 && line[expUiIdx] !== undefined ? line[expUiIdx] : undefined,
      executionStatus: 'NOT_RUN',
      provenance: 'NOT_RUN',
    });
  }

  return {
    datasetId,
    projectId,
    name: meta?.name || 'Data-Driven Matrix',
    targetEndpoint: meta?.targetEndpoint,
    httpMethod: meta?.httpMethod,
    targetRoutePath: meta?.targetRoutePath,
    updatedAt: now,
    rows,
  };
}

export function parseDataDrivenCsv(
  csvText: string,
  meta?: Partial<Omit<DataDrivenDataset, 'rows'>>
): DataDrivenDataset {
  return normalizeMatrixRows(parseCsvLines(csvText), meta);
}

function collectInputKeys(rows: DataDrivenRow[]): string[] {
  const keys = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r.inputs || {})) {
      keys.add(k);
    }
  }
  return Array.from(keys);
}

export function serializeDataDrivenCsv(
  dataset: DataDrivenDataset,
  options?: { maskSecrets?: boolean }
): string {
  const inputKeys = collectInputKeys(dataset.rows);
  const headers = [
    'rowId',
    'datasetType',
    'targetTcId',
    'expectedStatus',
    'expectedUiText',
    'inputsJson',
    ...inputKeys.map((k) => `input.${k}`),
  ];

  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of dataset.rows) {
    const safeInputs = options?.maskSecrets ? maskSensitiveInputs(row.inputs) : row.inputs;
    const cells: unknown[] = [
      row.rowId,
      row.datasetType,
      row.targetTcId,
      row.expectedStatus ?? '',
      row.expectedUiText ?? '',
      JSON.stringify(safeInputs),
      ...inputKeys.map((k) => safeInputs[k] ?? ''),
    ];
    lines.push(cells.map(sanitizeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function exportDataDrivenTemplateXlsx(dataset: DataDrivenDataset): Uint8Array {
  const inputKeys = collectInputKeys(dataset.rows);
  const sheet: XlsxSheet = {
    name: 'Data-Driven Template',
    rows: [
      [
        'rowId',
        'datasetType',
        'targetTcId',
        'expectedStatus',
        'expectedUiText',
        'inputsJson',
        ...inputKeys.map((k) => `input.${k}`),
      ],
      ...dataset.rows.map((row) => [
        row.rowId,
        row.datasetType,
        row.targetTcId,
        row.expectedStatus ?? '',
        row.expectedUiText ?? '',
        JSON.stringify(maskSensitiveInputs(row.inputs)),
        ...inputKeys.map((k) => maskSensitiveInputs(row.inputs)[k] ?? ''),
      ]),
    ],
    columnWidths: [14, 16, 16, 16, 28, 38, ...inputKeys.map(() => 20)],
  };
  return buildXlsxWorkbook([sheet]);
}

export function buildDataDrivenExecutionSheet(
  datasets: DataDrivenDataset[],
  locale: 'id' | 'en' = 'en'
): XlsxSheet {
  const isId = locale === 'id';
  const rows: Array<Array<string | number>> = [
    [
      isId ? 'ID Dataset' : 'Dataset ID',
      isId ? 'ID Baris' : 'Row ID',
      isId ? 'Tipe Data' : 'Dataset Type',
      isId ? 'Target TC' : 'Target TC',
      isId ? 'Input (Ter-masking)' : 'Inputs (Masked)',
      isId ? 'Status Harapan' : 'Expected Status',
      isId ? 'Teks UI Harapan' : 'Expected UI Text',
      isId ? 'Status Aktual' : 'Actual Status',
      isId ? 'Hasil Aktual' : 'Actual Result',
      isId ? 'Verdict' : 'Execution Status',
      isId ? 'Durasi (ms)' : 'Duration (ms)',
      'Provenance',
      'Screenshot Ref',
    ],
  ];

  for (const ds of datasets) {
    for (const r of ds.rows) {
      rows.push([
        ds.datasetId,
        r.rowId,
        r.datasetType,
        r.targetTcId,
        JSON.stringify(maskSensitiveInputs(r.inputs)),
        r.expectedStatus ?? '-',
        r.expectedUiText ?? '-',
        r.actualStatus ?? '-',
        r.actualResult ?? (isId ? 'Belum dijalankan' : 'Not executed'),
        r.executionStatus || 'NOT_RUN',
        typeof r.durationMs === 'number' ? r.durationMs : '-',
        r.provenance || 'NOT_RUN',
        r.screenshotUrl || '-',
      ]);
    }
  }

  return {
    name: 'Data-Driven Execution',
    rows,
    columnWidths: [16, 14, 15, 15, 36, 15, 24, 14, 34, 16, 14, 22, 26],
  };
}

/**
 * Generates an executable OOXML (.xlsx) workbook directly from active Data-Driven Execution rows.
 */
export function exportDataDrivenExecutionWorkbookXlsx(
  datasets: DataDrivenDataset[],
  locale: 'id' | 'en' = 'en'
): Uint8Array {
  return buildXlsxWorkbook([buildDataDrivenExecutionSheet(datasets, locale)]);
}

function samplePositiveValueForField(key: string, fieldType?: string): string | number | boolean {
  const k = key.toLowerCase();
  const t = (fieldType || '').toLowerCase();
  if (t === 'boolean') return true;
  if (k.includes('password') || k.includes('sandi')) return 'ValidPass#2026';
  if (k.includes('email')) return 'qa.lead@onespec.local';
  if (k.includes('date') || k.includes('tgl')) return '2026-12-01';
  if (k.includes('limit') || k.includes('size')) return 20;
  if (k.includes('page')) return 1;
  if (
    t === 'number' ||
    t === 'integer' ||
    /amount|qty|quantity|count|price|total|rate|num|id$/.test(k)
  ) {
    return 100;
  }
  return `sample_${key.replace(/[^a-z0-9]/gi, '_').slice(0, 16) || 'value'}`;
}

/**
 * Deterministically generates 3 starter rows (POSITIVE, NEGATIVE, BOUNDARY) grounded in the
 * selected OpenAPI endpoint schema or discovered UI module form/filter controls.
 */
export function buildAutoSeedRowsForTarget(params: {
  mode: 'API' | 'UI';
  targetEndpoint?: string;
  httpMethod?: string;
  targetRoutePath?: string;
  apiEndpoints?: DiscoveredApiEndpoint[];
  featureModules?: FeatureModuleSurface[];
  defaultTcId?: string;
  existingRowCount?: number;
}): DataDrivenRow[] {
  const {
    mode,
    targetEndpoint,
    httpMethod = 'GET',
    targetRoutePath,
    apiEndpoints = [],
    featureModules = [],
    defaultTcId = 'TC-001',
    existingRowCount = 0,
  } = params;

  const baseIdx = existingRowCount;
  const fmtRowId = (offset: number) => `ROW-${String(baseIdx + offset).padStart(3, '0')}`;

  if (mode === 'UI') {
    const matchedMod =
      featureModules.find((m) => m.routePath === targetRoutePath) || featureModules[0];
    const modTc = defaultTcId;
    const formInputs = (matchedMod?.formsAndModals?.[0]?.inputs || []).filter(
      (i) => (i.name || i.labelText || '').trim().length > 0
    );
    const filterCtrls = (matchedMod?.screenControlsCatalog || []).filter(
      (c) =>
        (c.controlType === 'FILTER_CONTROL' || c.controlType === 'SEARCH_INPUT') &&
        (c.controlName || '').trim().length > 0
    );

    const posInputs: Record<string, string | number | boolean> = {};
    for (const inp of formInputs.slice(0, 4)) {
      const k = (inp.name || inp.labelText || '').trim();
      if (!k) continue;
      posInputs[k] = samplePositiveValueForField(k, inp.type);
    }
    if (Object.keys(posInputs).length === 0) {
      for (const flt of filterCtrls.slice(0, 2)) {
        const k = flt.controlName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
        posInputs[k || 'search'] =
          flt.availableOptionsOrSample?.split(',')[0]?.trim() || 'nominal';
      }
    }
    if (Object.keys(posInputs).length === 0 && (matchedMod?.searchFilterSelectors?.length || 0) > 0) {
      posInputs.filter = 'nominal';
    }
    if (Object.keys(posInputs).length === 0) {
      posInputs.search = 'nominal';
    }

    const keys = Object.keys(posInputs);
    const primaryKey = keys[0];
    const negInputs: Record<string, string | number | boolean> = {
      ...posInputs,
      [primaryKey]: '',
    };
    const bvaInputs: Record<string, string | number | boolean> = {
      ...posInputs,
      [primaryKey]: typeof posInputs[primaryKey] === 'number' ? 0 : 'B'.repeat(128),
    };

    const expLabel = matchedMod?.moduleName || '';
    return [
      {
        rowId: fmtRowId(1),
        datasetType: 'POSITIVE',
        targetTcId: modTc,
        inputs: posInputs,
        expectedStatus: 200,
        expectedUiText: expLabel || undefined,
        executionStatus: 'NOT_RUN',
        provenance: 'NOT_RUN',
      },
      {
        rowId: fmtRowId(2),
        datasetType: 'NEGATIVE',
        targetTcId: modTc,
        inputs: negInputs,
        expectedStatus: 422,
        executionStatus: 'NOT_RUN',
        provenance: 'NOT_RUN',
      },
      {
        rowId: fmtRowId(3),
        datasetType: 'BOUNDARY',
        targetTcId: modTc,
        inputs: bvaInputs,
        expectedStatus: 400,
        executionStatus: 'NOT_RUN',
        provenance: 'NOT_RUN',
      },
    ];
  }

  // API mode: derive inputs from OpenAPI requestBodySchema or queryParameters
  const matchedEp =
    apiEndpoints.find(
      (ep) =>
        ep.path === targetEndpoint &&
        (!httpMethod || ep.method.toUpperCase() === httpMethod.toUpperCase())
    ) || apiEndpoints.find((ep) => ep.path === targetEndpoint);

  const effectiveMethod = (matchedEp?.method || httpMethod || 'GET').toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH'].includes(effectiveMethod);
  const tcId = matchedEp?.linkedTestCaseIds?.[0] || defaultTcId;

  const posInputs: Record<string, string | number | boolean> = {};
  const schemaObj = (matchedEp?.requestBodySchema || {}) as Record<string, unknown>;
  const propsObj =
    schemaObj.properties && typeof schemaObj.properties === 'object'
      ? (schemaObj.properties as Record<string, { type?: string }>)
      : null;

  if (propsObj) {
    for (const [k, def] of Object.entries(propsObj).slice(0, 5)) {
      posInputs[k] = samplePositiveValueForField(k, def?.type);
    }
  } else if (schemaObj && Object.keys(schemaObj).length > 0) {
    for (const [k, v] of Object.entries(schemaObj).slice(0, 5)) {
      if (k === 'type' || k === 'required') continue;
      posInputs[k] =
        typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
          ? v
          : samplePositiveValueForField(k);
    }
  }

  if (matchedEp?.queryParameters) {
    for (const [k, meta] of Object.entries(matchedEp.queryParameters).slice(0, 4)) {
      if (!(k in posInputs)) {
        posInputs[k] = meta?.example ?? samplePositiveValueForField(k, meta?.type);
      }
    }
  }

  if (Object.keys(posInputs).length === 0) {
    if (isMutating) {
      posInputs.name = 'nominal_record';
      posInputs.amount = 100;
    } else {
      posInputs.page = 1;
      posInputs.limit = 20;
    }
  }

  const firstKey = Object.keys(posInputs)[0];
  const firstVal = posInputs[firstKey];

  const negInputs: Record<string, string | number | boolean> = {
    ...posInputs,
    [firstKey]: typeof firstVal === 'number' ? -1 : '',
  };

  const bvaInputs: Record<string, string | number | boolean> = {
    ...posInputs,
    [firstKey]: typeof firstVal === 'number' ? 0 : 'X'.repeat(256),
  };

  return [
    {
      rowId: fmtRowId(1),
      datasetType: 'POSITIVE',
      targetTcId: tcId,
      inputs: posInputs,
      expectedStatus: 200,
      executionStatus: 'NOT_RUN',
      provenance: 'NOT_RUN',
    },
    {
      rowId: fmtRowId(2),
      datasetType: 'NEGATIVE',
      targetTcId: tcId,
      inputs: negInputs,
      expectedStatus: matchedEp?.authRequired ? 401 : 422,
      executionStatus: 'NOT_RUN',
      provenance: 'NOT_RUN',
    },
    {
      rowId: fmtRowId(3),
      datasetType: 'BOUNDARY',
      targetTcId: tcId,
      inputs: bvaInputs,
      expectedStatus: 400,
      executionStatus: 'NOT_RUN',
      provenance: 'NOT_RUN',
    },
  ];
}

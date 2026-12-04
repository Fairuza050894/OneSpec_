/**
 * OneSpec SDLC Studio — Server-Side Data-Driven XLSX Importer (P2-02)
 * Kept separate from dataDrivenMatrixService.ts so browser/client exporters can share
 * CSV/XLSX writing and matrix normalization without bundling Node zlib.
 */

import { readXlsxSheetRows } from '@/lib/xlsxReader';
import { normalizeMatrixRows } from '@/services/testing/dataDrivenMatrixService';
import type { DataDrivenDataset } from '@/types/testing';

export function parseDataDrivenXlsx(
  xlsxBytes: Uint8Array | Buffer,
  meta?: Partial<Omit<DataDrivenDataset, 'rows'>>
): DataDrivenDataset {
  const rows = readXlsxSheetRows(xlsxBytes);
  return normalizeMatrixRows(rows, meta);
}

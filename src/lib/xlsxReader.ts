/**
 * Minimal dependency-free OOXML (.xlsx) sheet reader built on Node zlib.
 * Supports both STORE (method 0) and DEFLATE (method 8) ZIP entries,
 * sharedStrings.xml lookups, inline strings, numbers, and booleans.
 */

import * as zlib from 'node:zlib';

const UTF8_DECODER = new TextDecoder('utf-8');

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function colRefToIndex(ref: string): number {
  const letters = (ref.match(/^[A-Z]+/i)?.[0] || 'A').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

/**
 * Extracts files from a standard ZIP archive buffer safely.
 */
export function extractZipEntries(zipBytes: Uint8Array): Map<string, Uint8Array> {
  const buf = Buffer.isBuffer(zipBytes) ? zipBytes : Buffer.from(zipBytes);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = new Map<string, Uint8Array>();

  if (buf.length < 22) {
    throw new Error('Invalid XLSX/ZIP archive: file too small');
  }

  // Locate End of Central Directory (0x06054b50) from tail
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65558);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid XLSX/ZIP archive: missing EOCD header');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  let cursor = cdOffset;

  for (let idx = 0; idx < totalEntries && cursor + 46 <= buf.length; idx += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const fileNameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const fileName = UTF8_DECODER.decode(buf.subarray(cursor + 46, cursor + 46 + fileNameLength));
    cursor += 46 + fileNameLength + extraLength + commentLength;

    if (
      localHeaderOffset + 30 > buf.length ||
      view.getUint32(localHeaderOffset, true) !== 0x04034b50
    ) {
      continue;
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = buf.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      out.set(fileName, rawSlice);
    } else if (compressionMethod === 8) {
      out.set(fileName, zlib.inflateRawSync(rawSlice));
    }
  }

  return out;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siMatches = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
  for (const si of siMatches) {
    const tParts = Array.from(si.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
      decodeXmlEntities(m[1] || '')
    );
    strings.push(tParts.join(''));
  }
  return strings;
}

/**
 * Reads all stringified rows from the first worksheet (or sheet matching nameHint) in an .xlsx buffer.
 */
export function readXlsxSheetRows(
  xlsxBytes: Uint8Array,
  sheetNameHint?: string
): string[][] {
  const files = extractZipEntries(xlsxBytes);
  const sharedStringsXml = files.get('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsXml
    ? parseSharedStrings(UTF8_DECODER.decode(sharedStringsXml))
    : [];

  let targetPath = 'xl/worksheets/sheet1.xml';
  if (sheetNameHint && files.has('xl/workbook.xml')) {
    const wbXml = UTF8_DECODER.decode(files.get('xl/workbook.xml')!);
    const sheetMatches = Array.from(
      wbXml.matchAll(/<sheet\b[^>]*name="([^"]+)"[^>]*sheetId="(\d+)"[^>]*>/g)
    );
    const hit = sheetMatches.findIndex((m) =>
      m[1].toLowerCase().includes(sheetNameHint.toLowerCase())
    );
    if (hit >= 0) {
      const candidate = `xl/worksheets/sheet${hit + 1}.xml`;
      if (files.has(candidate)) targetPath = candidate;
    }
  }

  if (!files.has(targetPath)) {
    const firstSheet = Array.from(files.keys()).find((k) =>
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(k)
    );
    if (!firstSheet) {
      throw new Error('Invalid XLSX workbook: no worksheet XML found');
    }
    targetPath = firstSheet;
  }

  const sheetXml = UTF8_DECODER.decode(files.get(targetPath)!);
  const rows: string[][] = [];
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];

  for (const rowXml of rowMatches) {
    const rowArr: string[] = [];
    const cellMatches = rowXml.match(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g) || [];
    for (const rawCell of cellMatches) {
      const attrMatch = rawCell.match(/^<c\b([^>]*)>/);
      const attrs = attrMatch?.[1] || '';
      const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
      const typeMatch = attrs.match(/\bt="([^"]+)"/i);
      const cellType = (typeMatch?.[1] || '').toLowerCase();
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowArr.length;

      let value = '';
      if (cellType === 'inlinestr') {
        const tParts = Array.from(rawCell.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
          decodeXmlEntities(m[1] || '')
        );
        value = tParts.join('');
      } else {
        const vMatch = rawCell.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawV = decodeXmlEntities(vMatch?.[1] || '');
        if (cellType === 's') {
          const idx = Number(rawV);
          value = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : rawV;
        } else if (cellType === 'b') {
          value = rawV === '1' ? 'true' : 'false';
        } else {
          value = rawV;
        }
      }

      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = value;
    }
    if (rowArr.some((cell) => cell !== '')) {
      rows.push(rowArr);
    }
  }

  return rows;
}

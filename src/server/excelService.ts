import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { sanitizeExcelCell } from '../shared/security';
import {
  extractProceduresFromSheetRows,
  REMP_AGE_RANGES,
  REMP_EQUITY_COLS,
  RempMatrixResult,
  RempProcedureRecord,
} from '../shared/rempEngine';
import { detectTarjeteroHeaders, realignTarjeteroSheetRows } from '../shared/tarjeteroParser';

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMPORT_ROWS = 10000;
export const MAX_ZIP_ENTRIES = 200;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_ZIP_COMPRESSION_RATIO = 100;
const ZIP_RATIO_CHECK_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Inspects PKZIP End of Central Directory + Central Directory entries before
 * invoking ExcelJS decompression, blocking ZIP bombs (excessive entries,
 * uncompressed size > 50 MB, or extreme compression ratios > 100:1).
 */
export function validateZipArchiveLimits(buffer: Buffer): void {
  if (buffer.byteLength < 22 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('El archivo no corresponde a un libro .xlsx válido.');
  }

  const minSearch = Math.max(0, buffer.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = buffer.byteLength - 22; i >= minSearch; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Estructura ZIP de archivo .xlsx inválida o corrupta.');
  }

  const totalEntriesHeader = buffer.readUInt16LE(eocdOffset + 10);
  if (totalEntriesHeader > MAX_ZIP_ENTRIES) {
    throw new Error(
      `El archivo .xlsx supera el máximo permitido de ${MAX_ZIP_ENTRIES} entradas internas (protección anti-ZIP bomb).`
    );
  }

  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || totalEntriesHeader === 0xffff) {
    throw new Error('Archivo .xlsx con cabecera ZIP64 excede los límites seguros permitidos.');
  }
  if (cdOffset + cdSize > buffer.byteLength) {
    throw new Error('Directorio central del archivo .xlsx truncado o inválido.');
  }

  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;
  let entryCount = 0;
  let totalUncompressed = 0;
  let totalCompressed = 0;

  while (pos + 46 <= cdEnd) {
    const sig = buffer.readUInt32LE(pos);
    if (sig !== 0x02014b50) break;

    entryCount++;
    if (entryCount > MAX_ZIP_ENTRIES) {
      throw new Error(
        `El archivo .xlsx supera el máximo permitido de ${MAX_ZIP_ENTRIES} entradas internas (protección anti-ZIP bomb).`
      );
    }

    const compressedSize = buffer.readUInt32LE(pos + 20);
    const uncompressedSize = buffer.readUInt32LE(pos + 24);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);

    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new Error('Entrada ZIP64 excede los límites seguros permitidos en .xlsx.');
    }

    totalUncompressed += uncompressedSize;
    totalCompressed += compressedSize;

    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error(
        'El contenido descomprimido del archivo .xlsx supera el límite de 50 MB (protección anti-ZIP bomb).'
      );
    }

    if (
      uncompressedSize > ZIP_RATIO_CHECK_THRESHOLD_BYTES &&
      uncompressedSize / Math.max(1, compressedSize) > MAX_ZIP_COMPRESSION_RATIO
    ) {
      throw new Error(
        'Relación de compresión anómala detectada en entrada .xlsx (protección anti-ZIP bomb).'
      );
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }

  if (entryCount === 0) {
    throw new Error('El archivo .xlsx no contiene entradas de libro legibles.');
  }

  if (
    totalUncompressed > ZIP_RATIO_CHECK_THRESHOLD_BYTES &&
    totalUncompressed / Math.max(1, totalCompressed) > MAX_ZIP_COMPRESSION_RATIO
  ) {
    throw new Error(
      'Relación de compresión global anómala en archivo .xlsx (protección anti-ZIP bomb).'
    );
  }
}

export interface WatermarkedExportParams {
  sheetName: string;
  rows: Record<string, unknown>[];
  exportedBy: string;
  userRole: string;
  institutionName: string;
  moduleName: string;
  exportType: string;
  operationId: string;
  isTemplate?: boolean;
}

/**
 * Generates an XLSX buffer server-side using ExcelJS with:
 * - Formula injection sanitization on every cell
 * - Institutional security watermark sheet (Ley 21.719 / Ley 20.584 / audit operation ID)
 */
export async function buildWatermarkedXlsxBuffer(params: WatermarkedExportParams): Promise<{
  buffer: Buffer;
  contentSha256: string;
}> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PSCV Intelligence PRO';
  wb.lastModifiedBy = params.exportedBy;
  wb.created = new Date();
  wb.modified = new Date();

  const safeSheetName = (params.sheetName || 'Datos_PSCV')
    .replace(/[\\/?*[\]:]/g, '_')
    .slice(0, 31) || 'Datos_PSCV';

  const ws = wb.addWorksheet(safeSheetName);

  const columnsSet = new Set<string>();
  for (const row of params.rows) {
    if (row && typeof row === 'object') {
      Object.keys(row).forEach((k) => columnsSet.add(k));
    }
  }
  const headers = Array.from(columnsSet);

  if (headers.length > 0) {
    ws.columns = headers.map((h) => ({
      header: String(sanitizeExcelCell(h)),
      key: h,
      width: Math.min(40, Math.max(14, h.length + 4)),
    }));

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FF0F172A' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    };

    for (const row of params.rows) {
      const sanitizedRow: Record<string, string | number | boolean | null> = {};
      for (const h of headers) {
        sanitizedRow[h] = sanitizeExcelCell(row[h]);
      }
      ws.addRow(sanitizedRow);
    }
  }

  // Mandatory institutional security watermark sheet
  const exportedAtIso = new Date().toISOString();
  const payloadFingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        operationId: params.operationId,
        exportedBy: params.exportedBy,
        rowCount: params.rows.length,
        exportedAtIso,
      })
    )
    .digest('hex');

  const metaSheet = wb.addWorksheet('Metadatos_Seguridad');
  metaSheet.columns = [
    { header: 'Campo de Trazabilidad', key: 'field', width: 34 },
    { header: 'Valor Certificado por Servidor', key: 'value', width: 68 },
  ];
  metaSheet.getRow(1).font = { bold: true };
  metaSheet.addRows([
    { field: 'Plataforma', value: 'PSCV Intelligence PRO — Control de Exportación en Servidor' },
    { field: 'Clasificación', value: params.isTemplate ? 'Plantilla de Carga (Sin Nómina Nominal)' : 'DOCUMENTO CONFIDENCIAL — DATOS SENSIBLES DE SALUD' },
    { field: 'Marco Normativo Chile', value: 'Ley N° 19.628, Ley N° 21.719 (Datos Personales), Ley N° 20.584 (Ficha Clínica) y Ley N° 21.663' },
    { field: 'Establecimiento', value: params.institutionName },
    { field: 'Módulo de Origen', value: params.moduleName },
    { field: 'Tipo de Exportación', value: params.exportType },
    { field: 'Emitido Por', value: `${params.exportedBy} (${params.userRole})` },
    { field: 'Fecha / Hora Emisión (UTC)', value: exportedAtIso },
    { field: 'Total de Registros', value: params.rows.length },
    { field: 'ID de Operación Auditoría', value: params.operationId },
    { field: 'Huella de Integridad (SHA-256)', value: payloadFingerprint },
    {
      field: 'Protección Aplicada',
      value: 'Neutralización de fórmulas Excel (=, +, -, @) + registro previo obligatorio en bitácora inmutable',
    },
  ]);

  const rawBuffer = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuffer);
  const contentSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { buffer, contentSha256 };
}

function cellValueToPrimitive(value: ExcelJS.CellValue): string | number | boolean | null {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    if (value.getUTCFullYear() <= 1900) {
      return value.toISOString().slice(11, 19);
    }
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    if ('result' in value && value.result !== undefined) {
      return cellValueToPrimitive(value.result as ExcelJS.CellValue);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((rt) => rt.text).join('');
    }
  }
  return String(value);
}

export const MAX_IMPORT_COLUMNS = 120;
const FORBIDDEN_HEADER_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function sanitizeImportHeaderKey(rawHeader: string, index: number): string {
  const trimmed = rawHeader.trim().slice(0, 120);
  if (!trimmed || FORBIDDEN_HEADER_KEYS.has(trimmed.toLowerCase())) {
    return `Col_${index + 1}`;
  }
  return trimmed;
}

function buildUniqueImportHeaders(
  rawCells: Array<string | number | boolean | null>,
  targetLength: number
): string[] {
  const used = new Set<string>();
  const out: string[] = [];
  for (let idx = 0; idx < targetLength; idx++) {
    const raw = idx < rawCells.length ? String(rawCells[idx] ?? '') : '';
    let key = sanitizeImportHeaderKey(raw, idx);
    if (used.has(key)) {
      key = `${key} (Col ${idx + 1})`;
    }
    used.add(key);
    out.push(key);
  }
  return out;
}

function getTrimmedRowWidth(cells: Array<string | number | boolean | null>): number {
  let width = 0;
  for (let i = Math.min(cells.length, MAX_IMPORT_COLUMNS) - 1; i >= 0; i--) {
    const v = cells[i];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      width = i + 1;
      break;
    }
  }
  return width;
}

/**
 * Simple RFC-4180 compliant CSV parser (handles semicolon or comma delimiters used in Chilean Excel exports).
 */
function parseCsvText(csvText: string): Record<string, string | number | boolean | null>[] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/)[0] || '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length < 2) return [];

  const limit = Math.min(nonEmptyRows.length, MAX_IMPORT_ROWS + 1);
  let maxCols = 0;
  for (let r = 0; r < limit; r++) {
    maxCols = Math.max(maxCols, getTrimmedRowWidth(nonEmptyRows[r]));
  }
  maxCols = Math.min(MAX_IMPORT_COLUMNS, maxCols);
  if (maxCols === 0) return [];

  const headers = buildUniqueImportHeaders(nonEmptyRows[0], maxCols);
  const result: Record<string, string | number | boolean | null>[] = [];
  for (let r = 1; r < limit; r++) {
    const obj: Record<string, string | number | boolean | null> = Object.create(null);
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = nonEmptyRows[r][c] ?? '';
    }
    result.push({ ...obj });
  }
  return detectTarjeteroHeaders(headers) ? realignTarjeteroSheetRows(result) : result;
}

export async function parseUploadedSpreadsheet(
  filename: string,
  base64Content: string
): Promise<{
  sheetNames: string[];
  sheetsData: Record<string, Record<string, string | number | boolean | null>[]>;
  truncated: boolean;
}> {
  const buffer = Buffer.from(base64Content, 'base64');
  if (buffer.byteLength === 0) {
    throw new Error('El archivo subido está vacío.');
  }
  if (buffer.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('El archivo excede el tamaño máximo permitido de 10 MB.');
  }

  const ext = filename.toLowerCase().split('.').pop() || '';
  if (ext === 'csv') {
    const text = buffer.toString('utf-8');
    const rows = parseCsvText(text);
    return {
      sheetNames: ['CSV'],
      sheetsData: { CSV: rows },
      truncated: rows.length >= MAX_IMPORT_ROWS,
    };
  }

  if (ext === 'xls') {
    throw new Error(
      'El formato binario legado .xls no está habilitado por políticas de ciberseguridad. Guarde la planilla como .xlsx o .csv en Excel e inténtelo nuevamente.'
    );
  }

  if (ext !== 'xlsx') {
    throw new Error('Formato de archivo no permitido. Utilice únicamente archivos .xlsx o .csv.');
  }

  // Verify ZIP magic bytes + PKZIP Central Directory limits before invoking parser
  validateZipArchiveLimits(buffer);

  const wb = new ExcelJS.Workbook();
  // ExcelJS expects an ArrayBuffer or Uint8Array compatible buffer
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);

  const sheetNames: string[] = [];
  const sheetsData: Record<string, Record<string, string | number | boolean | null>[]> = {};
  let truncated = false;

  wb.eachSheet((ws) => {
    const name = ws.name;
    sheetNames.push(name);
    let headerCells: Array<string | number | boolean | null> | null = null;
    const rawDataRows: Array<Array<string | number | boolean | null>> = [];

    ws.eachRow({ includeEmpty: false }, (row) => {
      if (rawDataRows.length >= MAX_IMPORT_ROWS) {
        truncated = true;
        return;
      }
      const values = row.values as ExcelJS.CellValue[];
      // ExcelJS row.values is 1-indexed (index 0 is empty)
      const cells: Array<string | number | boolean | null> = [];
      const rowLimit = Math.min(values.length, MAX_IMPORT_COLUMNS + 1);
      for (let colIdx = 1; colIdx < rowLimit; colIdx++) {
        cells.push(cellValueToPrimitive(values[colIdx]));
      }
      if (getTrimmedRowWidth(cells) === 0) return;

      if (headerCells === null) {
        headerCells = cells;
        return;
      }
      rawDataRows.push(cells);
    });

    if (!headerCells || rawDataRows.length === 0) {
      sheetsData[name] = [];
      return;
    }

    let maxCols = getTrimmedRowWidth(headerCells);
    for (const cells of rawDataRows) {
      maxCols = Math.max(maxCols, getTrimmedRowWidth(cells));
    }
    maxCols = Math.min(MAX_IMPORT_COLUMNS, maxCols);

    const headers = buildUniqueImportHeaders(headerCells, maxCols);
    const rowsOut: Record<string, string | number | boolean | null>[] = [];
    for (const cells of rawDataRows) {
      const record: Record<string, string | number | boolean | null> = Object.create(null);
      let hasValue = false;
      for (let i = 0; i < headers.length; i++) {
        const val = cells[i] ?? '';
        if (String(val).trim() !== '') hasValue = true;
        record[headers[i]] = val;
      }
      if (hasValue) {
        rowsOut.push({ ...record });
      }
    }

    sheetsData[name] = detectTarjeteroHeaders(headers)
      ? realignTarjeteroSheetRows(rowsOut)
      : rowsOut;
  });

  if (sheetNames.length === 0) {
    throw new Error('El archivo .xlsx no contiene hojas legibles.');
  }

  return { sheetNames, sheetsData, truncated };
}

export interface RempCoordinateExportParams {
  matrixResult: RempMatrixResult;
  exportedBy: string;
  userRole: string;
  institutionName: string;
  operationId: string;
  templateBase64?: string;
  templateFilename?: string;
  targetSheetName?: string;
}

/**
 * If the user uploads an official .xlsx workbook containing a PROCEDIMIENTOS sheet,
 * extracts those rows automatically to populate REMP rows 65 and 66.
 */
export async function extractProceduresFromXlsxBase64(
  base64Content: string
): Promise<RempProcedureRecord[]> {
  const buffer = Buffer.from(base64Content, 'base64');
  if (buffer.byteLength < 4 || buffer.byteLength > MAX_IMPORT_FILE_BYTES) return [];
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) return [];
  validateZipArchiveLimits(buffer);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const procSheet = wb.worksheets.find((w) => w.name.trim().toUpperCase() === 'PROCEDIMIENTOS');
  if (!procSheet) return [];

  const rowsOut: Record<string, string | number | boolean | null>[] = [];
  let headers: string[] = [];
  procSheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowsOut.length >= MAX_IMPORT_ROWS) return;
    const values = row.values as ExcelJS.CellValue[];
    const cells = values.slice(1).map(cellValueToPrimitive);
    if (rowNumber === 1 || headers.length === 0) {
      headers = cells.map((c, idx) => String(c ?? '').trim() || `Col_${idx + 1}`);
      return;
    }
    const record: Record<string, string | number | boolean | null> = {};
    let hasValue = false;
    for (let i = 0; i < headers.length; i++) {
      const val = cells[i] ?? '';
      if (String(val).trim() !== '') hasValue = true;
      record[headers[i]] = val;
    }
    if (hasValue) rowsOut.push(record);
  });

  return extractProceduresFromSheetRows(rowsOut);
}

/**
 * Generates an official coordinate-accurate REM-P .xlsx workbook (rows 12..96, cols C..AG),
 * either standalone or injected directly into the user's official REMP.xlsx template preserving
 * all existing DEIS headers, formulas, and styling.
 */
export async function buildRempCoordinateXlsxBuffer(
  params: RempCoordinateExportParams
): Promise<{
  buffer: Buffer;
  contentSha256: string;
  mode: 'standalone' | 'template_injected';
  injectedSheetName: string;
  rowsWritten: number;
}> {
  const { matrixResult } = params;
  const wb = new ExcelJS.Workbook();
  let mode: 'standalone' | 'template_injected' = 'standalone';
  let ws: ExcelJS.Worksheet;

  if (params.templateBase64 && params.templateBase64.trim().length > 0) {
    const tplBuf = Buffer.from(params.templateBase64, 'base64');
    if (tplBuf.byteLength === 0) {
      throw new Error('La plantilla REMP subida está vacía.');
    }
    if (tplBuf.byteLength > MAX_IMPORT_FILE_BYTES) {
      throw new Error('La plantilla REMP excede el tamaño máximo permitido de 10 MB.');
    }
    if (tplBuf.byteLength < 4 || tplBuf[0] !== 0x50 || tplBuf[1] !== 0x4b) {
      throw new Error('La plantilla REMP debe corresponder a un archivo .xlsx válido.');
    }
    validateZipArchiveLimits(tplBuf);

    await wb.xlsx.load(tplBuf as unknown as ArrayBuffer);
    const wanted = (params.targetSheetName || 'REMP').trim().toUpperCase();
    const existing = wb.worksheets.find((w) => w.name.trim().toUpperCase() === wanted);
    if (!existing) {
      const names = wb.worksheets.map((w) => w.name).join(', ');
      throw new Error(
        `La plantilla .xlsx no contiene una hoja llamada "${params.targetSheetName || 'REMP'}". Hojas encontradas: ${names || 'ninguna'}.`
      );
    }
    ws = existing;
    mode = 'template_injected';
  } else {
    wb.creator = 'PSCV Intelligence PRO';
    wb.lastModifiedBy = params.exportedBy;
    wb.created = new Date();
    wb.modified = new Date();

    ws = wb.addWorksheet('REMP');

    // Exact DEIS REM P4 header structure so data sits at exact Excel rows 12..97
    ws.getCell('A7').value = 'REM P4: POBLACIÓN EN CONTROL PROGRAMA SALUD CARDIOVASCULAR (PSCV)';
    ws.getCell('A7').font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
    ws.getCell('A8').value = `Establecimiento: ${params.institutionName} · Corte: ${matrixResult.cutDate} · Población activa: ${matrixResult.activePatientsEvaluated}`;
    ws.getCell('A8').font = { size: 9, color: { argb: 'FF475569' } };

    // Row 10: SECCIÓN A header + TOTAL + Age bands
    const styleBanner = (rowNum: number, title: string) => {
      ws.getCell(rowNum, 1).value = title;
      ws.mergeCells(rowNum, 1, rowNum, 2);
      const r = ws.getRow(rowNum);
      r.font = { bold: true, size: 9.5, color: { argb: 'FF0F172A' } };
      r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    };

    const writeColHeaders = (topRow: number, subRow: number, leftLabel: string, includeDmHtaSubCol = false) => {
      ws.getCell(topRow, 1).value = leftLabel;
      ws.mergeCells(topRow, 1, subRow, 2);
      ws.getCell(topRow, 1).alignment = { horizontal: 'center', vertical: 'middle' };

      ws.getCell(topRow, 3).value = 'TOTAL';
      ws.mergeCells(topRow, 3, topRow, 5);
      ws.getCell(subRow, 3).value = 'Ambos sexos';
      ws.getCell(subRow, 4).value = 'Hombres';
      ws.getCell(subRow, 5).value = 'Mujeres';

      REMP_AGE_RANGES.forEach((band) => {
        ws.getCell(topRow, band.colM).value = band.label;
        ws.mergeCells(topRow, band.colM, topRow, band.colF);
        ws.getCell(subRow, band.colM).value = 'H';
        ws.getCell(subRow, band.colF).value = 'M';
      });

      // Obligatorias Manual REM-P 2026 v1.1: Pueblos Originarios y Migrantes por sexo
      ws.getCell(topRow, REMP_EQUITY_COLS.indigenousM).value = 'Pueblos Originarios';
      ws.mergeCells(topRow, REMP_EQUITY_COLS.indigenousM, topRow, REMP_EQUITY_COLS.indigenousF);
      ws.getCell(subRow, REMP_EQUITY_COLS.indigenousM).value = 'H';
      ws.getCell(subRow, REMP_EQUITY_COLS.indigenousF).value = 'M';

      ws.getCell(topRow, REMP_EQUITY_COLS.migrantsM).value = 'Migrantes';
      ws.mergeCells(topRow, REMP_EQUITY_COLS.migrantsM, topRow, REMP_EQUITY_COLS.migrantsF);
      ws.getCell(subRow, REMP_EQUITY_COLS.migrantsM).value = 'H';
      ws.getCell(subRow, REMP_EQUITY_COLS.migrantsF).value = 'M';

      if (includeDmHtaSubCol) {
        ws.getCell(topRow, REMP_EQUITY_COLS.dmHtaPautaErc).value = 'DM2+HTA Pauta ERC';
        ws.mergeCells(topRow, REMP_EQUITY_COLS.dmHtaPautaErc, subRow, REMP_EQUITY_COLS.dmHtaPautaErc);
      }

      for (const rn of [topRow, subRow]) {
        const rr = ws.getRow(rn);
        rr.font = { bold: true, size: 8.5, color: { argb: 'FF0F172A' } };
        rr.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        rr.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: rn === topRow ? 'FFF1F5F9' : 'FFF8FAFC' },
        };
      }
    };

    // Sección A headers: Row 9 title already above, Row 10-11 headers
    ws.getCell(9, 1).value = 'SECCIÓN A: PROGRAMA SALUD CARDIOVASCULAR (PSCV)';
    ws.getCell(9, 1).font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    writeColHeaders(10, 11, 'CONCEPTO', true);

    // Sección B headers: Row 25 title, Rows 26-27 headers (so data starts at exact Row 28)
    styleBanner(25, 'SECCIÓN B: METAS DE COMPENSACIÓN');
    writeColHeaders(26, 27, 'CONCEPTO');

    // Variables / Diabetes headers: Rows 45-46 headers, Row 47 subbanner (so data starts at exact Row 48)
    writeColHeaders(45, 46, 'VARIABLES');
    styleBanner(47, 'PERSONAS CON DIABETES EN PSCV');

    // Hipertensión subbanner: Row 74 (data starts at Row 75)
    styleBanner(74, 'PERSONAS CON HIPERTENSIÓN EN PSCV');

    // Todas las personas subbanner: Row 81 (data starts at Row 82)
    styleBanner(81, 'TODAS LAS PERSONAS EN PSCV');

    // Row 97 official footnote
    ws.getCell(97, 1).value = matrixResult.footnoteRow97;
    ws.mergeCells(97, 1, 97, 5);
    ws.getCell(97, 1).font = { italic: true, size: 8.5, color: { argb: 'FF334155' } };

    // Column widths matching official REM P4 2026 (C–AG + AH–AL)
    ws.getColumn(1).width = 44;
    ws.getColumn(2).width = 48;
    ws.getColumn(3).width = 11;
    ws.getColumn(4).width = 10;
    ws.getColumn(5).width = 10;
    for (let c = 6; c <= 37; c++) {
      ws.getColumn(c).width = 6;
    }
    ws.getColumn(REMP_EQUITY_COLS.dmHtaPautaErc).width = 14;
  }

  // In template_injected mode, detect optional equity columns (>=34) and 2026 DM2+IC row safely
  let tplIndMCol = 0;
  let tplIndFCol = 0;
  let tplMigMCol = 0;
  let tplMigFCol = 0;
  let tplDmIcRow = 0;
  if (mode === 'template_injected') {
    const normCell = (val: ExcelJS.CellValue) =>
      String(cellValueToPrimitive(val) ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    for (const hdrRowNum of [10, 26, 45]) {
      const topRow = ws.getRow(hdrRowNum);
      for (let c = 34; c <= 46; c++) {
        const txt = normCell(topRow.getCell(c).value);
        if (!tplIndMCol && (txt.includes('pueblo') || txt.includes('originario'))) {
          tplIndMCol = c;
          tplIndFCol = c + 1;
        }
        if (!tplMigMCol && txt.includes('migrante')) {
          tplMigMCol = c;
          tplMigFCol = c + 1;
        }
      }
    }
    for (let rn = 48; rn <= 80; rn++) {
      const rowTxt = `${normCell(ws.getRow(rn).getCell(1).value)} ${normCell(ws.getRow(rn).getCell(2).value)}`;
      if (rowTxt.includes('insuficiencia cardiaca')) {
        tplDmIcRow = rn;
        break;
      }
    }
  }

  // Write exact row/column coordinates (C=3, D=4, E=5, F..AG=6..33, plus AH..AL)
  let rowsWritten = 0;
  for (const r of matrixResult.rows) {
    let targetRowNum = r.excelRow;
    if (r.isSupplemental2026Row && mode === 'template_injected') {
      if (!tplDmIcRow) continue; // Do not overwrite arbitrary rows on pre-2026 templates
      targetRowNum = tplDmIcRow;
    }

    const excelRow = ws.getRow(targetRowNum);
    if (mode === 'standalone') {
      if (r.groupLabel) {
        excelRow.getCell(1).value = String(sanitizeExcelCell(r.groupLabel));
        excelRow.getCell(2).value = String(sanitizeExcelCell(r.label));
      } else {
        excelRow.getCell(1).value = String(sanitizeExcelCell(r.label));
        try {
          ws.mergeCells(targetRowNum, 1, targetRowNum, 2);
        } catch {
          // Ignore if already merged
        }
      }
      excelRow.font = {
        size: 9,
        bold: r.excelRow === 12 || r.excelRow === 96,
        color: { argb: 'FF0F172A' },
      };
      if (r.isAuditHighlighted) {
        for (let c = 2; c <= 5; c++) {
          excelRow.getCell(c).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF3DCE4' },
          };
        }
      }
    }
    excelRow.getCell(3).value = r.totals[0];
    excelRow.getCell(4).value = r.totals[1];
    excelRow.getCell(5).value = r.totals[2];
    for (let j = 0; j < r.matrix.length; j++) {
      excelRow.getCell(6 + j).value = r.matrix[j];
    }

    // Write mandatory 2026 equity columns (always explicit 0 when empty per DEIS R.2/R.3/R.4)
    if (mode === 'standalone') {
      excelRow.getCell(REMP_EQUITY_COLS.indigenousM).value = r.indigenous[0];
      excelRow.getCell(REMP_EQUITY_COLS.indigenousF).value = r.indigenous[1];
      excelRow.getCell(REMP_EQUITY_COLS.migrantsM).value = r.migrants[0];
      excelRow.getCell(REMP_EQUITY_COLS.migrantsF).value = r.migrants[1];
      if (r.section === 'SECCION_A') {
        excelRow.getCell(REMP_EQUITY_COLS.dmHtaPautaErc).value = r.dmHtaPautaErcCount ?? 0;
      }
    } else {
      if (tplIndMCol && tplIndFCol) {
        excelRow.getCell(tplIndMCol).value = r.indigenous[0];
        excelRow.getCell(tplIndFCol).value = r.indigenous[1];
      }
      if (tplMigMCol && tplMigFCol) {
        excelRow.getCell(tplMigMCol).value = r.migrants[0];
        excelRow.getCell(tplMigFCol).value = r.migrants[1];
      }
    }
    rowsWritten++;
  }

  // Merge official parent group cells vertically in Col A on standalone workbook
  if (mode === 'standalone') {
    const verticalMerges: [number, number][] = [
      [13, 15],
      [16, 23],
      [28, 29],
      [30, 32],
      [34, 36],
      [37, 39],
      [40, 42],
      [61, 64],
      [65, 67],
      [88, 96],
    ];
    for (const [startR, endR] of verticalMerges) {
      try {
        ws.mergeCells(startR, 1, endR, 1);
        ws.getCell(startR, 1).alignment = {
          vertical: 'middle',
          horizontal: 'center',
          wrapText: true,
        };
      } catch {
        // Ignore overlap
      }
    }

    // Light grid borders across data region (Cols A..AK + AL for Sección A)
    const thinBorder: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFCBD5E1' } };
    for (const r of matrixResult.rows) {
      const rowObj = ws.getRow(r.excelRow);
      const maxCol = r.section === 'SECCION_A' ? REMP_EQUITY_COLS.dmHtaPautaErc : REMP_EQUITY_COLS.migrantsF;
      for (let c = 1; c <= maxCol; c++) {
        rowObj.getCell(c).border = {
          top: thinBorder,
          bottom: thinBorder,
          left: thinBorder,
          right: thinBorder,
        };
      }
    }
  }

  // Refresh / add mandatory institutional Metadatos_Seguridad sheet
  const prevMeta = wb.worksheets.find((w) => w.name === 'Metadatos_Seguridad');
  if (prevMeta) {
    wb.removeWorksheet(prevMeta.id);
  }
  const exportedAtIso = new Date().toISOString();
  const payloadFingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        operationId: params.operationId,
        cutDate: matrixResult.cutDate,
        activePatientsEvaluated: matrixResult.activePatientsEvaluated,
        rowsWritten,
        mode,
        exportedAtIso,
      })
    )
    .digest('hex');

  const metaSheet = wb.addWorksheet('Metadatos_Seguridad');
  metaSheet.columns = [
    { header: 'Campo de Trazabilidad', key: 'field', width: 34 },
    { header: 'Valor Certificado por Servidor', key: 'value', width: 68 },
  ];
  metaSheet.getRow(1).font = { bold: true };
  metaSheet.addRows([
    { field: 'Plataforma', value: 'PSCV Intelligence PRO — Motor REM-P Coordenadas Exactas' },
    { field: 'Clasificación', value: 'REPORTE ESTADÍSTICO AGREGADO REM-P (SIN NÓMINA NOMINAL)' },
    { field: 'Modo de Generación', value: mode === 'template_injected' ? `Inyección exacta sobre plantilla (${params.templateFilename || 'REMP.xlsx'})` : 'Libro REMP generado con coordenadas filas 12–96 y cols C–AG' },
    { field: 'Hoja Escrita', value: ws.name },
    { field: 'Fecha de Corte Estadístico', value: matrixResult.cutDate },
    { field: 'Establecimiento', value: params.institutionName },
    { field: 'Población Activa Evaluada', value: matrixResult.activePatientsEvaluated },
    { field: 'Filas PROCEDIMIENTOS Evaluadas', value: matrixResult.proceduresRowsEvaluated },
    { field: 'Filas REM-P Escritas', value: rowsWritten },
    { field: 'Emitido Por', value: `${params.exportedBy} (${params.userRole})` },
    { field: 'Fecha / Hora Emisión (UTC)', value: exportedAtIso },
    { field: 'ID de Operación Auditoría', value: params.operationId },
    { field: 'Huella de Integridad (SHA-256)', value: payloadFingerprint },
    { field: 'Normativa Aplicada', value: 'Manual REM-P 2026 Versión 1.1 (DEIS MINSAL, págs. 76–90)' },
    { field: 'Resumen Fila 33 (RCV Alto + LDL<70 únicos)', value: matrixResult.auditHighlights.row33UniqueHighRiskLdlUnder70 },
    { field: 'Resumen Fila 34 (Antiagregante Otras ECV sin IAM/ACV)', value: matrixResult.auditHighlights.row34UniqueAasNoIamAcvNephroOrPad },
    { field: 'Resumen Fila 35 (Estatina Otras ECV sin IAM/ACV)', value: matrixResult.auditHighlights.row35UniqueStatinNoIamAcvNephroOrPad },
    { field: 'Resumen Fila 78 (HTA PA >= 160/100)', value: matrixResult.auditHighlights.row78HtaSevereBp160_100 },
    { field: 'Excluidos por abandono (>11m 29d)', value: matrixResult.auditHighlights.abandonedOver11m29dCount },
    { field: 'Excluidos DM1 (E10) de filas DM2', value: matrixResult.auditHighlights.dm1ExcludedFromDm2Count },
    {
      field: 'Consistencia DEIS (R.1–R.4)',
      value: matrixResult.consistencyChecks.map((c) => `${c.ruleCode}: ${c.passed ? 'OK' : 'OBSERVACIÓN'} (${c.detail})`).join(' | '),
    },
  ]);

  const rawBuffer = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuffer);
  const contentSha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    buffer,
    contentSha256,
    mode,
    injectedSheetName: ws.name,
    rowsWritten,
  };
}


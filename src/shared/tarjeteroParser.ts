import {
  AnalyteType,
  DiagnosisCategory,
  ECICEPStratum,
  RetinalStatus,
  RiskCategory,
} from './types';
import { deriveBirthDateFromAgeDays } from './birthDate';

export interface TarjeteroParsedLab {
  analyte: AnalyteType;
  valueNumeric: number;
  unit: string;
  sampledAt: string;
}

export interface TarjeteroParsedMed {
  drugName: string;
  activeIngredient: string;
  dose: string;
  heartsStep?: string;
}

export interface ParsedTarjeteroRecord {
  rowIndex: number;
  valid: boolean;
  validationReason?: string;
  rutBody: string;
  rutMasked: string;
  fullName: string;
  age: number | null;
  ageDays?: number | null;
  derivedBirthDate?: string | null;
  sex: 'Femenino' | 'Masculino';
  sectorName: string;
  prevision: string;
  fonasaClass: string;
  establecimiento: string;
  prestacion: string;
  attentionType: 'Ingreso' | 'Control';
  attentionDate: string;
  attentionTime?: string | null;
  folioAor?: string | null;
  controlDate: string;
  ecgDate: string | null;
  racDate: string | null;
  holterDate: string | null;
  professionalName: string;
  professionalRole: string;
  ecicepStratum: ECICEPStratum | null;
  cvRisk: RiskCategory | null;
  heartsProtocol: boolean | null;
  retinalValidityRaw: string;
  retinalStatus: RetinalStatus | null;
  renalDetectionNote: string;
  nutritionalStatus: string;
  hypoglycemiaWarning: string;
  diagnoses: DiagnosisCategory[];
  isType1Diabetes: boolean;
  cie10Codes: string[];
  vitals: {
    pas: number | null;
    pad: number | null;
    weightKg: number | null;
    heightCm: number | null;
    bmi: number | null;
    waistCm: number | null;
    measuredAt: string;
  } | null;
  labs: TarjeteroParsedLab[];
  medications: TarjeteroParsedMed[];
  footFlags: {
    activeUlcer: boolean;
    amputation: boolean;
    amputationType: string;
    neuropathy: boolean;
    padPulses: boolean;
    venousUlcer: boolean;
  };
  complications: {
    retinopathy: boolean;
    iam: boolean;
    acv: boolean;
    icc: boolean;
    nephropathy: boolean;
    atherosclerotic: boolean;
    aortic: boolean;
    carotid: boolean;
    noComplications: boolean;
  };
  riskFactors: {
    tabaquismo: boolean;
    sedentarismo: boolean;
  };
  dqNotes: string[];
  rawFields: Record<string, string | number | null>;
}

export function normalizeHeader(h: string): string {
  return String(h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function extractRutBody(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/\./g, '')
    .replace(/\s+/g, '')
    .toUpperCase();
  const dashMatch = cleaned.match(/^(\d{6,9})-[0-9KX*]$/);
  if (dashMatch) return dashMatch[1];
  const leadingDigits = cleaned.match(/^(\d{6,9})/);
  return leadingDigits ? leadingDigits[1] : '';
}

export function formatRutDisplay(rutBody: string, rawFull?: string): string {
  if (!rutBody) return rawFull ? String(rawFull).trim() : '';
  const bodyFormatted = rutBody.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${bodyFormatted}-*`;
}

export function parseChileanPatientField(
  rawPaciente: unknown,
  rawRut?: unknown,
  rawNombre?: unknown
): { rutBody: string; rutMasked: string; fullName: string } {
  const pacStr = String(rawPaciente ?? '').trim();
  const rutStr = String(rawRut ?? '').trim();
  const nombreStr = String(rawNombre ?? '').trim();

  if (rutStr && nombreStr) {
    const body = extractRutBody(rutStr);
    return {
      rutBody: body,
      rutMasked: body ? formatRutDisplay(body, rutStr) : rutStr,
      fullName: nombreStr,
    };
  }

  const match = pacStr.match(/^(\d[\d.]*(?:-[0-9KkXx*])?)\s+(.+)$/);
  if (match) {
    const body = extractRutBody(match[1]);
    return {
      rutBody: body,
      rutMasked: formatRutDisplay(body, match[1]),
      fullName: match[2].trim(),
    };
  }

  return {
    rutBody: extractRutBody(rutStr || pacStr),
    rutMasked: rutStr || '',
    fullName: nombreStr || pacStr,
  };
}

export function parseProfessionalField(rawFunc: unknown): string {
  const s = String(rawFunc ?? '').trim();
  if (!s) return 'Profesional PSCV';
  const match = s.match(/^\d[\d.]*(?:-[0-9KkXx*])?\s+(.+)$/);
  return match ? match[1].trim() : s;
}

export function parseNumericCell(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = String(val).trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(y: number, m: number, d: number): boolean {
  return y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

export function parseFlexibleClinicalDate(raw: unknown, fallback: string | null = null): string | null {
  if (raw === null || raw === undefined || raw === '') return fallback;

  if (typeof raw === 'number' && raw > 20000 && raw < 65000) {
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }

  const s = String(raw).trim();
  if (!s) return fallback;

  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const mySlash = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (mySlash) {
    const m = Number(mySlash[1]);
    const y = Number(mySlash[2]);
    if (isValidYmd(y, m, 1)) return `${y}-${pad2(m)}-01`;
  }

  if (/^\d{5,8}$/.test(s)) {
    const y = Number(s.slice(-4));
    const head = s.slice(0, -4);
    if (y >= 1990 && y <= 2050) {
      if (head.length === 1 || head.length === 2) {
        const m = Number(head);
        if (isValidYmd(y, m, 1)) return `${y}-${pad2(m)}-01`;
      } else if (head.length === 3) {
        const d1 = Number(head.slice(0, 1));
        const m1 = Number(head.slice(1));
        if (isValidYmd(y, m1, d1)) return `${y}-${pad2(m1)}-${pad2(d1)}`;
        const d2 = Number(head.slice(0, 2));
        const m2 = Number(head.slice(2));
        if (isValidYmd(y, m2, d2)) return `${y}-${pad2(m2)}-${pad2(d2)}`;
      } else if (head.length === 4) {
        const d = Number(head.slice(0, 2));
        const m = Number(head.slice(2));
        if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
      }
    }
  }

  return fallback;
}

const TARJETERO_SIGNATURE_HEADERS = [
  'resultado hemoglobina glicosilada',
  'presion arterial sistolica',
  'velocidad de filtracion glomerular vfg',
  'razon albumina creatinina rac',
  'vigencia fondo de ojo',
  'usando protocolo hearts',
  'prestacion',
  'enalapril losartan',
  'hipoglicemiantes orales',
  'hora del registro',
  'folio aor',
];

export function detectTarjeteroHeaders(headers: string[]): boolean {
  const normSet = new Set(headers.map(normalizeHeader));
  const hasPaciente = normSet.has('paciente') || normSet.has('nombre');
  let hits = 0;
  for (const sig of TARJETERO_SIGNATURE_HEADERS) {
    if (normSet.has(sig)) hits++;
  }
  return hasPaciente && hits >= 3;
}

export const TARJETERO_TAIL_CANONICAL_HEADERS = [
  'Hipoglicemiantes Orales',
  'Enalapril, Losartán',
  'Insulina',
  'Estatina',
  'Ácido Acetilsalicílico',
  'Otros Antihipertensivos',
  'Sedentarismo',
  'Tabaquismo',
  'Dislipidemia',
  'Obesidad',
  'Hipertensión',
  'Diabetes',
  'Retinopatía Diabética',
  'Antecedentes de Infarto (IAM)',
  'Ulcera Activa Pie Diabético',
  'Nefropatía',
  'Enfermedad Arterial Periférica (pulsos)',
  'Paciente Amputado Pie Diabético',
  'Neuropatía Diabética Sensitiva',
  'Insuficiencia Cardíaca',
  'Antec. Enf. CardioVascular Aterosclerótica',
  'Sin Complicaciones',
  'Ulcera Venosa Activa',
  'Accidente Cerebro Vascular Isquémico',
  'Accidente Cerebro Vascular Hemorragico',
  'Enfermedad aórtica aterosclerótica',
  'Enfermedad carotídea',
] as const;

export const TARJETERO_CANONICAL_HEADERS = [
  'Nº',
  'F.Atención',
  'Hora del Registro',
  'Rem',
  'Prestacion',
  'Estable.',
  'Folio AOR',
  'Funcionario',
  'Tipo-Funcionario',
  'Paciente',
  'Benef.',
  'Previsión',
  'Clasificación Beneficiario Fonasa',
  'Sexo',
  'Edad Expresada en Años',
  'Edad Expresada en Meses',
  'Edad Expresada en Días',
  'Familia',
  'Sector',
  'Diagnostico 1 (CIE10)',
  'Diagnostico 2 (CIE10)',
  'Diagnostico 3 (CIE10)',
  'Estratificación Riesgo Actual',
  'Resultado-Hemoglobina-Glicosilada',
  'Colesterol-Total',
  'Peso (kg)',
  'Talla (cm)',
  'Presión Arterial Sistólica',
  'Presión Arterial Diastólica',
  'IMC',
  'Colesterol HDL (mg/dl)',
  'Colesterol LDL (mg/dl)',
  'Circunferencia de Cintura (cms)',
  'Triglicéridos mg/dL',
  'Glicemia mg/dL',
  'Fecha Control',
  'Glicemia Postprandial',
  'Creatinina',
  'Albúmina',
  'Velocidad de Filtración Glomerular (VFG)',
  'Razón Albúmina Creatinina (RAC)',
  'Fecha Último Electrocardiograma',
  'Fecha Último RAC',
  'Fecha Último Holter',
  'Estado Nutricional',
  'El usuario se considera Perteneciente a algún Pueblo Indígena u originario',
  'Tipo de Amputación en Pié Diabético',
  'Riesgo Cardiovascular',
  'ENFERMEDAD RENAL CRÓNICA - Pauta de detección',
  'Población Migrante',
  'Tipo de Atención',
  'Usando Protocolo Hearts.',
  'Hipoglicemia (3 Episodios en 1 año)',
  'Vigencia Fondo de Ojo',
  ...TARJETERO_TAIL_CANONICAL_HEADERS,
];

const TAIL_MARKER_BY_NORM = new Map<string, { header: string; index: number }>(
  TARJETERO_TAIL_CANONICAL_HEADERS.map((header, index) => [normalizeHeader(header), { header, index }])
);

function isRelocatableSourceHeader(headerKey: string): boolean {
  const normKey = normalizeHeader(headerKey);
  if (TAIL_MARKER_BY_NORM.has(normKey)) return true;
  if (/^col[\s_]*\d+$/i.test(headerKey.trim())) return true;
  if (normKey === 'vigencia fondo de ojo' || normKey === 'hipoglicemia 3 episodios en 1 ano') return true;
  return false;
}

export function detectTarjeteroTailShift(
  headers: string[],
  rows: Record<string, unknown>[]
): { anchorOffset: number; shiftedHits: number; alignedHits: number } | null {
  if (!headers || headers.length === 0 || !rows || rows.length === 0) return null;

  let firstMarkerOrVigencia = -1;
  for (let i = 0; i < headers.length; i++) {
    const nh = normalizeHeader(headers[i]);
    if (nh === 'vigencia fondo de ojo' || TAIL_MARKER_BY_NORM.has(nh)) {
      firstMarkerOrVigencia = i;
      break;
    }
  }
  if (firstMarkerOrVigencia === -1) return null;

  const startScanIdx = Math.max(0, firstMarkerOrVigencia - 2);
  let alignedHits = 0;
  const anchorCounts = new Map<number, number>();

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (let colIdx = startScanIdx; colIdx < headers.length; colIdx++) {
      const h = headers[colIdx];
      const rawVal = row[h];
      if (rawVal === undefined || rawVal === null || rawVal === '') continue;
      const normVal = normalizeHeader(String(rawVal));
      if (!normVal) continue;
      const match = TAIL_MARKER_BY_NORM.get(normVal);
      if (!match) continue;
      const normH = normalizeHeader(h);
      if (normH === normVal) {
        alignedHits++;
      } else if (isRelocatableSourceHeader(h)) {
        const candidateAnchor = colIdx - match.index;
        if (candidateAnchor >= startScanIdx && candidateAnchor < headers.length) {
          anchorCounts.set(candidateAnchor, (anchorCounts.get(candidateAnchor) ?? 0) + 1);
        }
      }
    }
  }

  if (anchorCounts.size === 0) return null;

  let bestAnchor = -1;
  let bestCount = 0;
  for (const [anchor, count] of anchorCounts.entries()) {
    if (count > bestCount) {
      bestAnchor = anchor;
      bestCount = count;
    }
  }

  if (bestAnchor < 0 || bestCount === 0) return null;
  // Require strict dominance over aligned hits (prevents shifting when only 1 column like Hipoglicemiantes was misplaced)
  if (!(alignedHits === 0 || bestCount > alignedHits * 2)) {
    return null;
  }

  // Ensure the target range actually represents a contiguous Tarjetero tail section
  const tailHeaderMatches = headers
    .slice(bestAnchor, bestAnchor + TARJETERO_TAIL_CANONICAL_HEADERS.length)
    .filter((h) => TAIL_MARKER_BY_NORM.has(normalizeHeader(h))).length;
  if (tailHeaderMatches < 5) {
    return null;
  }

  // Safety: never overwrite 'Vigencia Fondo de Ojo' if it holds real retinal validity strings
  const anchorNorm = normalizeHeader(headers[bestAnchor]);
  if (anchorNorm === 'vigencia fondo de ojo') {
    const hasRetinalStrings = rows.some((r) => {
      const nv = normalizeHeader(String(r?.[headers[bestAnchor]] ?? ''));
      return nv.includes('vigente') || nv.includes('no aplica');
    });
    if (hasRetinalStrings) return null;
  }

  return { anchorOffset: bestAnchor, shiftedHits: bestCount, alignedHits };
}

function realignRowWithTailAnchor(
  row: Record<string, unknown>,
  headers: string[],
  anchorOffset: number
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < anchorOffset; i++) {
    out[headers[i]] = row[headers[i]];
  }
  for (let k = 0; k < TARJETERO_TAIL_CANONICAL_HEADERS.length; k++) {
    const canonHeader = TARJETERO_TAIL_CANONICAL_HEADERS[k];
    const srcIdx = anchorOffset + k;
    out[canonHeader] = srcIdx < headers.length ? (row[headers[srcIdx]] ?? '') : '';
  }
  const tailEnd = anchorOffset + TARJETERO_TAIL_CANONICAL_HEADERS.length;
  for (let j = tailEnd; j < headers.length; j++) {
    const extraKey = headers[j];
    if (!(extraKey in out)) {
      out[extraKey] = row[extraKey];
    }
  }
  return out;
}

function relocateDisplacedTailMarkers(rawRow: Record<string, unknown>): Record<string, unknown> {
  const moves: Array<{ fromKey: string; toKey: string; value: unknown; toNorm: string }> = [];
  for (const [key, val] of Object.entries(rawRow)) {
    if (typeof val !== 'string' || !val.trim()) continue;
    if (!isRelocatableSourceHeader(key)) continue;
    const normVal = normalizeHeader(val);
    const match = TAIL_MARKER_BY_NORM.get(normVal);
    if (!match) continue;
    if (normalizeHeader(key) !== normVal) {
      moves.push({ fromKey: key, toKey: match.header, value: val.trim(), toNorm: normVal });
    }
  }
  if (moves.length === 0) return rawRow;

  const clearedKeys = new Set(moves.map((m) => m.fromKey));
  const draft: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawRow)) {
    draft[k] = clearedKeys.has(k) ? '' : v;
  }

  const existingNormToKey = new Map<string, string>();
  for (const k of Object.keys(draft)) {
    existingNormToKey.set(normalizeHeader(k), k);
  }

  const missingCanonicalInserts: Array<{ key: string; value: unknown; tailIdx: number }> = [];
  for (const m of moves) {
    const existingKey = existingNormToKey.get(m.toNorm);
    if (existingKey) {
      draft[existingKey] = m.value;
    } else {
      const tailMeta = TAIL_MARKER_BY_NORM.get(m.toNorm)!;
      missingCanonicalInserts.push({ key: m.toKey, value: m.value, tailIdx: tailMeta.index });
    }
  }

  if (missingCanonicalInserts.length === 0) return draft;

  // Insert newly materialized tail keys in canonical position (e.g., Hipoglicemiantes Orales before Enalapril, Losartán)
  missingCanonicalInserts.sort((a, b) => a.tailIdx - b.tailIdx);
  const out: Record<string, unknown> = {};
  let insertCursor = 0;

  for (const [k, v] of Object.entries(draft)) {
    const tailMeta = TAIL_MARKER_BY_NORM.get(normalizeHeader(k));
    while (
      insertCursor < missingCanonicalInserts.length &&
      tailMeta &&
      missingCanonicalInserts[insertCursor].tailIdx < tailMeta.index
    ) {
      const ins = missingCanonicalInserts[insertCursor++];
      out[ins.key] = ins.value;
    }
    out[k] = v;
  }
  while (insertCursor < missingCanonicalInserts.length) {
    const ins = missingCanonicalInserts[insertCursor++];
    out[ins.key] = ins.value;
  }
  return out;
}

export function realignTarjeteroRow(rawRow: Record<string, unknown>): Record<string, unknown> {
  if (!rawRow || typeof rawRow !== 'object') return rawRow;
  const headers = Object.keys(rawRow);
  if (headers.length === 0) return rawRow;
  const shift = detectTarjeteroTailShift(headers, [rawRow]);
  if (shift) {
    return relocateDisplacedTailMarkers(realignRowWithTailAnchor(rawRow, headers, shift.anchorOffset));
  }
  return relocateDisplacedTailMarkers(rawRow);
}

export function realignTarjeteroSheetRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  const headers = Object.keys(rows[0] || {});
  if (!detectTarjeteroHeaders(headers)) return rows;
  const shift = detectTarjeteroTailShift(headers, rows);
  return rows.map((row) => {
    const base = shift ? realignRowWithTailAnchor(row, headers, shift.anchorOffset) : row;
    return relocateDisplacedTailMarkers(base) as T;
  });
}

export function hasDisplacedTarjeteroMarkers(rawRow: Record<string, unknown> | undefined | null): boolean {
  if (!rawRow || typeof rawRow !== 'object') return false;
  const headers = Object.keys(rawRow);
  if (headers.length === 0) return false;
  if (detectTarjeteroTailShift(headers, [rawRow]) !== null) return true;
  for (const [key, val] of Object.entries(rawRow)) {
    if (typeof val !== 'string' || !val.trim()) continue;
    if (!isRelocatableSourceHeader(key)) continue;
    const normVal = normalizeHeader(val);
    const match = TAIL_MARKER_BY_NORM.get(normVal);
    if (match && normalizeHeader(key) !== normVal) {
      return true;
    }
  }
  return false;
}

export function extractAllRawFields(rawRow: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [key, val] of Object.entries(rawRow)) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) continue;
    if (val === undefined || val === null || val === '') {
      out[cleanKey] = null;
    } else if (typeof val === 'number' || typeof val === 'string') {
      out[cleanKey] = typeof val === 'string' ? val.trim() : val;
    } else {
      out[cleanKey] = String(val);
    }
  }
  return out;
}

function buildNormalizedLookup(row: Record<string, unknown>): Map<string, unknown> {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    map.set(normalizeHeader(k), v);
  }
  return map;
}

function pickCell(
  row: Record<string, unknown>,
  normMap: Map<string, unknown>,
  colMap: Record<string, string> | undefined,
  colKey: string,
  aliases: string[]
): unknown {
  if (colMap && colMap[colKey] && row[colMap[colKey]] !== undefined) {
    return row[colMap[colKey]];
  }
  for (const alias of aliases) {
    const val = normMap.get(normalizeHeader(alias));
    if (val !== undefined && val !== '') return val;
  }
  return '';
}

function isTruthyFlag(val: unknown): boolean {
  const s = String(val ?? '').trim();
  if (!s) return false;
  const low = normalizeHeader(s);
  const stripped = low.replace(/^\d{1,2}\s+/, '').trim();
  if (
    ['0', '00', 'no', 'false', 'sin', 'ninguna', 'ninguno', 'no aplica', 'no pertenece'].includes(low) ||
    ['0', '00', 'no', 'false', 'sin', 'ninguna', 'ninguno', 'no aplica', 'no pertenece'].includes(stripped)
  ) {
    return false;
  }
  return true;
}

function mapCie10Code(rawCode: string): DiagnosisCategory | null {
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;
  if (code.startsWith('I10') || code.startsWith('I11') || code.startsWith('I15')) return 'HTA';
  if (code.startsWith('E11') || code.startsWith('E10') || code.startsWith('E14')) return 'DM2';
  if (code.startsWith('E78')) return 'Dislipidemia';
  if (code.startsWith('E66')) return 'Obesidad';
  if (code.startsWith('N18')) return 'ERC';
  if (code.startsWith('I21') || code.startsWith('I25')) return 'IAM';
  if (code.startsWith('I50')) return 'IC';
  if (code.startsWith('I63') || code.startsWith('I64') || code.startsWith('I69')) return 'ACV';
  if (code.startsWith('I70') || code.startsWith('I73') || code.startsWith('I65') || code.startsWith('I71')) return 'EAP';
  return null;
}

function mapCvrisk(raw: unknown): RiskCategory | null {
  const low = normalizeHeader(String(raw ?? ''));
  if (!low) return null;
  if (low.includes('muy alto')) return 'Muy Alto';
  if (low.includes('alto')) return 'Alto';
  if (low.includes('moderado')) return 'Moderado';
  if (low.includes('bajo')) return 'Bajo';
  if (low.includes('no evaluable')) return 'No evaluable';
  return null;
}

function mapEcicep(raw: unknown): ECICEPStratum | null {
  const up = String(raw ?? '').trim().toUpperCase();
  if (up === 'G0' || up === 'G1' || up === 'G2' || up === 'G3') return up;
  return null;
}

function mapRetinalStatus(raw: unknown): RetinalStatus | null {
  const low = normalizeHeader(String(raw ?? ''));
  if (!low || low.includes('no aplica')) return null;
  if (low.includes('no vigente')) return 'Pendiente de indicación';
  if (low.includes('vigente')) return 'Resultado informado';
  return null;
}

function mapProfessionalRole(rawTipo: unknown): string {
  const low = normalizeHeader(String(rawTipo ?? ''));
  if (low.includes('enfermer')) return 'Enfermería';
  if (low.includes('nutri')) return 'Nutrición';
  if (low.includes('medic')) return 'Médico';
  if (low.includes('podolog')) return 'Podología';
  return 'Enfermería';
}

export function parseTarjeteroRow(
  rawRow: Record<string, unknown>,
  fallbackCutDate: string,
  rowIndex = 0,
  colMap?: Record<string, string>
): ParsedTarjeteroRecord {
  const alignedRow = realignTarjeteroRow(rawRow);
  const norm = buildNormalizedLookup(alignedRow);
  const dqNotes: string[] = [];
  const rawFields = extractAllRawFields(alignedRow);

  const rawPac = pickCell(alignedRow, norm, colMap, 'paciente', ['Paciente']);
  const rawRut = pickCell(alignedRow, norm, colMap, 'rut', ['RUT', 'RUN']);
  const rawNombre = pickCell(alignedRow, norm, colMap, 'nombre', ['Nombre', 'Nombre Completo']);
  const identity = parseChileanPatientField(rawPac, rawRut, rawNombre);

  const attentionDate =
    parseFlexibleClinicalDate(
      pickCell(rawRow, norm, colMap, 'fechaAtencion', ['F.Atención', 'F. Atención', 'Fecha Atención']),
      fallbackCutDate
    ) || fallbackCutDate;

  const rawAttentionTime = pickCell(rawRow, norm, colMap, 'horaRegistro', [
    'Hora del Registro',
    'Hora Registro',
    'Hora Atención',
    'Hora Atencion',
  ]);
  const attentionTime = String(rawAttentionTime ?? '').trim() || null;

  const rawFolioAor = pickCell(rawRow, norm, colMap, 'folioAor', [
    'Folio AOR',
    'Folio',
    'N° Folio',
    'Nº Folio',
  ]);
  const folioAor = String(rawFolioAor ?? '').trim() || null;

  const controlDate =
    parseFlexibleClinicalDate(
      pickCell(rawRow, norm, colMap, 'fechaControl', ['Fecha Control', 'F.Control']),
      attentionDate
    ) || attentionDate;

  const ecgDate = parseFlexibleClinicalDate(
    pickCell(rawRow, norm, colMap, 'fechaEcg', ['Fecha Último Electrocardiograma', 'Fecha ECG']),
    null
  );

  const racDate =
    parseFlexibleClinicalDate(
      pickCell(rawRow, norm, colMap, 'fechaRac', ['Fecha Último RAC', 'Fecha RAC']),
      controlDate
    ) || controlDate;

  const holterDate = parseFlexibleClinicalDate(
    pickCell(rawRow, norm, colMap, 'fechaHolter', [
      'Fecha Último Holter',
      'Fecha Holter',
      'Fecha Ultimo Holter',
    ]),
    null
  );

  const rawSex = normalizeHeader(String(pickCell(rawRow, norm, colMap, 'sexo', ['Sexo']) ?? ''));
  const sex: 'Femenino' | 'Masculino' =
    rawSex === 'm' || rawSex.startsWith('masc') ? 'Masculino' : 'Femenino';

  const age = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edad', ['Edad Expresada en Años', 'Edad'])
  );
  const ageDays = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edadDias', ['Edad Expresada en Días', 'Edad Expresada en Dias', 'Edad en Días'])
  );
  const derivedBirthDate = deriveBirthDateFromAgeDays(attentionDate, ageDays, age);

  const rawSector = String(
    pickCell(rawRow, norm, colMap, 'sector', ['Sector', 'Sector Territorial']) ?? ''
  ).trim();
  const sectorName = rawSector || 'Sin sector';
  if (!rawSector) {
    dqNotes.push('Registro Tarjetero sin sector territorial asignado.');
  }

  const establecimiento = String(
    pickCell(rawRow, norm, colMap, 'establecimiento', ['Estable.', 'Establecimiento']) ?? ''
  ).trim();
  const prestacion = String(
    pickCell(rawRow, norm, colMap, 'prestacion', ['Prestacion', 'Prestación']) ??
      'Prestaciones Tarjeta Control Cardiovascular'
  ).trim();
  const prevision = String(
    pickCell(rawRow, norm, colMap, 'prevision', ['Previsión']) ?? 'FONASA'
  ).trim();
  const fonasaClass = String(
    pickCell(rawRow, norm, colMap, 'fonasa', ['Clasificación Beneficiario Fonasa']) ?? ''
  ).trim();

  const professionalName = parseProfessionalField(
    pickCell(rawRow, norm, colMap, 'funcionario', ['Funcionario'])
  );
  const professionalRole = mapProfessionalRole(
    pickCell(rawRow, norm, colMap, 'tipoFuncionario', ['Tipo-Funcionario'])
  );

  const rawTipoAtencion = normalizeHeader(
    String(pickCell(rawRow, norm, colMap, 'tipoAtencion', ['Tipo de Atención']) ?? '')
  );
  const attentionType: 'Ingreso' | 'Control' = rawTipoAtencion.includes('ingreso') ? 'Ingreso' : 'Control';

  const ecicepStratum = mapEcicep(
    pickCell(rawRow, norm, colMap, 'ecicep', ['Estratificación Riesgo Actual'])
  );
  const cvRisk = mapCvrisk(
    pickCell(rawRow, norm, colMap, 'riesgoCv', ['Riesgo Cardiovascular'])
  );
  if (!cvRisk) {
    dqNotes.push('Riesgo Cardiovascular no informado en Tarjetero.');
  }

  const rawHearts = normalizeHeader(
    String(pickCell(rawRow, norm, colMap, 'hearts', ['Usando Protocolo Hearts.', 'Protocolo Hearts']) ?? '')
  );
  const heartsProtocol = rawHearts === 'si' ? true : rawHearts === 'no' ? false : null;

  const hypoglycemiaWarning = String(
    pickCell(rawRow, norm, colMap, 'hipoglicemia', ['Hipoglicemia (3 Episodios en 1 año)']) ?? ''
  ).trim();

  const retinalValidityRaw = String(
    pickCell(rawRow, norm, colMap, 'fondoOjo', ['Vigencia Fondo de Ojo']) ?? ''
  ).trim();
  const retinalStatus = mapRetinalStatus(retinalValidityRaw);

  const renalDetectionNote = String(
    pickCell(rawRow, norm, colMap, 'pautaErc', ['ENFERMEDAD RENAL CRÓNICA - Pauta de detección']) ?? ''
  ).trim();

  const nutritionalStatus = String(
    pickCell(rawRow, norm, colMap, 'estadoNutricional', ['Estado Nutricional']) ?? ''
  ).trim();

  // CIE-10 & Diagnosis Boolean Columns
  const cie10Codes = [
    String(pickCell(rawRow, norm, colMap, 'cie1', ['Diagnostico 1 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie2', ['Diagnostico 2 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie3', ['Diagnostico 3 (CIE10)']) ?? '').trim(),
  ].filter(Boolean);

  const diagSet = new Set<DiagnosisCategory>();
  const isType1Diabetes = cie10Codes.some((c) => c.trim().toUpperCase().startsWith('E10'));
  cie10Codes.forEach((c) => {
    const mapped = mapCie10Code(c);
    if (mapped) diagSet.add(mapped);
  });

  const colDiagPairs: Array<[string[], DiagnosisCategory]> = [
    [['Hipertensión', 'Hipertension'], 'HTA'],
    [['Diabetes'], 'DM2'],
    [['Dislipidemia'], 'Dislipidemia'],
    [['Obesidad'], 'Obesidad'],
    [['Nefropatía', 'Nefropatia'], 'ERC'],
    [['Insuficiencia Cardíaca', 'Insuficiencia Cardiaca'], 'IC'],
    [['Antecedentes de Infarto (IAM)'], 'IAM'],
    [['Accidente Cerebro Vascular Isquémico', 'Accidente Cerebro Vascular Hemorragico'], 'ACV'],
    [
      [
        'Enfermedad Arterial Periférica (pulsos)',
        'Antec. Enf. CardioVascular Aterosclerótica',
        'Enfermedad aórtica aterosclerótica',
        'Enfermedad carotídea',
      ],
      'EAP',
    ],
  ];
  for (const [aliases, cat] of colDiagPairs) {
    const matched = aliases.some((alias) => isTruthyFlag(norm.get(normalizeHeader(alias))));
    if (matched) {
      diagSet.add(cat);
    }
  }

  // Vitals
  const pas = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'pas', ['Presión Arterial Sistólica', 'PAS'])
  );
  const pad = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'pad', ['Presión Arterial Diastólica', 'PAD'])
  );
  const weightKg = parseNumericCell(pickCell(rawRow, norm, colMap, 'peso', ['Peso (kg)', 'Peso']));
  const heightCm = parseNumericCell(pickCell(rawRow, norm, colMap, 'talla', ['Talla (cm)', 'Talla']));
  const bmi = parseNumericCell(pickCell(rawRow, norm, colMap, 'imc', ['IMC']));
  const waistCm = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'cintura', ['Circunferencia de Cintura (cms)', 'Cintura'])
  );

  const vitals =
    pas !== null || pad !== null || weightKg !== null || heightCm !== null || bmi !== null
      ? { pas, pad, weightKg, heightCm, bmi, waistCm, measuredAt: controlDate }
      : null;

  // Labs (including Albúmina & Glicemia Postprandial)
  const labs: TarjeteroParsedLab[] = [];
  const pushLab = (
    analyte: AnalyteType,
    val: number | null,
    unit: string,
    sampledAt: string
  ) => {
    if (val !== null) {
      labs.push({ analyte, valueNumeric: val, unit, sampledAt });
    }
  };

  pushLab(
    'HbA1c',
    parseNumericCell(
      pickCell(rawRow, norm, colMap, 'hba1c', ['Resultado-Hemoglobina-Glicosilada', 'HbA1c'])
    ),
    '%',
    controlDate
  );
  pushLab(
    'ColesterolTotal',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'colTotal', ['Colesterol-Total', 'Colesterol Total'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'HDL',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'hdl', ['Colesterol HDL (mg/dl)', 'HDL'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'LDL',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'ldl', ['Colesterol LDL (mg/dl)', 'LDL'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'Trigliceridos',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'tg', ['Triglicéridos mg/dL', 'Trigliceridos'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'Glicemia',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'glicemia', ['Glicemia mg/dL', 'Glicemia'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'GlicemiaPostprandial',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'glicemiaPost', ['Glicemia Postprandial'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'Creatinina',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'creatinina', ['Creatinina'])),
    'mg/dL',
    controlDate
  );
  pushLab(
    'Albumina',
    parseNumericCell(pickCell(rawRow, norm, colMap, 'albumina', ['Albúmina', 'Albumina'])),
    'g/dL',
    controlDate
  );
  pushLab(
    'VFGe',
    parseNumericCell(
      pickCell(rawRow, norm, colMap, 'vfge', ['Velocidad de Filtración Glomerular (VFG)', 'VFGe'])
    ),
    'mL/min/1.73m²',
    controlDate
  );
  pushLab(
    'RAC',
    parseNumericCell(
      pickCell(rawRow, norm, colMap, 'rac', ['Razón Albúmina Creatinina (RAC)', 'RAC'])
    ),
    'mg/g',
    racDate
  );

  // Medications (soporta formato clásico y formato SISMAULE actualizado donde "Hipoglicemiantes Orales" puede venir dentro de "Enalapril, Losartán")
  const medications: TarjeteroParsedMed[] = [];
  const pushParsedMed = (med: TarjeteroParsedMed) => {
    const key = `${normalizeHeader(med.drugName)}|${normalizeHeader(med.activeIngredient)}`;
    if (!medications.some((m) => `${normalizeHeader(m.drugName)}|${normalizeHeader(m.activeIngredient)}` === key)) {
      medications.push(med);
    }
  };
  const classifyMedicationText = (
    textVal: string,
    defaultSpec: { defaultName: string; dose: string; heartsStep?: string }
  ): TarjeteroParsedMed[] => {
    const normVal = normalizeHeader(textVal);
    if (!normVal) return [];
    const matches: TarjeteroParsedMed[] = [];

    const hasOralHypo =
      /\b(hipoglicemiant\w*|metformina|glibenclamida|glimepirida|sitagliptina|empagliflozina|dapagliflozina|linagliptina|vildagliptina)\b/.test(
        normVal
      );
    const hasIecaAra = /\b(enalapril|losartan|valsartan|captopril|ramipril|telmisartan|candesartan|irbesartan|ieca|ara)\b/.test(
      normVal
    );
    const hasInsulin = /\b(insulina|nph|glargina|cristalina|detemir|aspart|lispro)\b/.test(normVal);
    const hasStatin = /\b(estatina|atorvastatina|simvastatina|rosuvastatina|pravastatina|lovastatina)\b/.test(normVal);
    const hasAas = /\b(acetilsalicilico|aspirina|aas|cardioaspirina|clopidogrel)\b/.test(normVal);

    if (hasOralHypo) {
      matches.push({
        drugName: hasIecaAra || hasInsulin || hasStatin || hasAas ? 'Hipoglicemiantes Orales' : textVal,
        activeIngredient: 'Hipoglicemiantes Orales (Metformina / Otros)',
        dose: 'Esquema vigente',
      });
    }
    if (hasIecaAra) {
      matches.push({
        drugName: hasOralHypo || hasInsulin || hasStatin || hasAas ? 'Enalapril, Losartán' : textVal,
        activeIngredient: 'Enalapril / Losartán',
        dose: 'Esquema vigente',
        heartsStep: 'Paso 1-2 HEARTS (IECA/ARA-II)',
      });
    }
    if (hasInsulin) {
      matches.push({
        drugName: hasOralHypo || hasIecaAra || hasStatin || hasAas ? 'Insulina' : textVal,
        activeIngredient: 'Insulina',
        dose: 'Esquema vigente',
      });
    }
    if (hasStatin) {
      matches.push({
        drugName: hasOralHypo || hasIecaAra || hasInsulin || hasAas ? 'Estatina' : textVal,
        activeIngredient: 'Estatina (Atorvastatina / Simvastatina)',
        dose: 'Esquema vigente',
      });
    }
    if (hasAas) {
      matches.push({
        drugName: hasOralHypo || hasIecaAra || hasInsulin || hasStatin ? 'Ácido Acetilsalicílico' : textVal,
        activeIngredient: 'Ácido Acetilsalicílico (AAS)',
        dose: '100 mg/día',
      });
    }

    if (matches.length > 0) return matches;

    return [
      {
        drugName: textVal.length > 2 && normVal !== 'si' ? textVal : defaultSpec.defaultName,
        activeIngredient: defaultSpec.defaultName,
        dose: defaultSpec.dose,
        heartsStep: defaultSpec.heartsStep,
      },
    ];
  };

  const medDefs: Array<{ colKey: string; aliases: string[]; defaultName: string; dose: string; heartsStep?: string }> = [
    {
      colKey: 'hipoglicemiantes',
      aliases: ['Hipoglicemiantes Orales', 'Hipoglicemiantes'],
      defaultName: 'Hipoglicemiantes Orales (Metformina / Otros)',
      dose: 'Esquema vigente',
    },
    {
      colKey: 'enalaprilLosartan',
      aliases: ['Enalapril, Losartán', 'Enalapril, Losartan'],
      defaultName: 'Enalapril / Losartán',
      dose: 'Esquema vigente',
      heartsStep: 'Paso 1-2 HEARTS (IECA/ARA-II)',
    },
    { colKey: 'insulina', aliases: ['Insulina'], defaultName: 'Insulina', dose: 'Esquema vigente' },
    {
      colKey: 'estatina',
      aliases: ['Estatina'],
      defaultName: 'Estatina (Atorvastatina / Simvastatina)',
      dose: 'Esquema vigente',
    },
    {
      colKey: 'aas',
      aliases: ['Ácido Acetilsalicílico', 'Acido Acetilsalicilico'],
      defaultName: 'Ácido Acetilsalicílico (AAS)',
      dose: '100 mg/día',
    },
    {
      colKey: 'otrosAntihipertensivos',
      aliases: ['Otros Antihipertensivos'],
      defaultName: 'Otros Antihipertensivos',
      dose: 'Esquema vigente',
      heartsStep: 'Terapia combinada HEARTS',
    },
  ];
  for (const md of medDefs) {
    let rawVal = pickCell(rawRow, norm, colMap, md.colKey, md.aliases);
    if ((rawVal === undefined || rawVal === '') && colMap?.[md.defaultName]) {
      rawVal = rawRow[colMap[md.defaultName]];
    }
    if (isTruthyFlag(rawVal)) {
      const textVal = String(rawVal).trim();
      for (const classified of classifyMedicationText(textVal, md)) {
        pushParsedMed(classified);
      }
    }
  }

  const vfgeParsed = labs.find((l) => l.analyte === 'VFGe')?.valueNumeric ?? null;
  const racParsed = labs.find((l) => l.analyte === 'RAC')?.valueNumeric ?? null;

  // MINSAL age-adjusted nutritional discrepancy check (<65 vs >=65)
  if (bmi !== null && nutritionalStatus && age !== null) {
    const nutNorm = normalizeHeader(nutritionalStatus);
    const expectedNut =
      age >= 65
        ? bmi <= 23.0
          ? 'bajo peso'
          : bmi < 28.0
          ? 'normal'
          : bmi < 32.0
          ? 'sobrepeso'
          : 'obesidad'
        : bmi < 18.5
        ? 'bajo peso'
        : bmi < 25.0
        ? 'normal'
        : bmi < 30.0
        ? 'sobrepeso'
        : 'obesidad';
    const matchesExpected =
      (expectedNut === 'bajo peso' && (nutNorm.includes('bajo') || nutNorm.includes('enflaq'))) ||
      (expectedNut === 'normal' && nutNorm.includes('normal')) ||
      (expectedNut === 'sobrepeso' && nutNorm.includes('sobrepeso')) ||
      (expectedNut === 'obesidad' && nutNorm.includes('obes'));
    if (!matchesExpected) {
      dqNotes.push(
        `Discrepancia nutricional MINSAL (${age >= 65 ? 'Adulto Mayor >=65a' : 'Adulto <65a'}): Tarjetero consigna "${nutritionalStatus}" pero IMC ${bmi.toFixed(1)} corresponde a "${expectedNut}".`
      );
    }
  }

  // MINSAL Renal pauta vs VFGe / RAC discrepancy check
  if (renalDetectionNote && (vfgeParsed !== null || racParsed !== null)) {
    const ercNorm = normalizeHeader(renalDetectionNote);
    const markedSinErc = ercNorm.includes('sin enfermedad renal') || ercNorm.includes('s erc');
    const labAltered = (vfgeParsed !== null && vfgeParsed < 60) || (racParsed !== null && racParsed >= 30);
    if (markedSinErc && labAltered) {
      dqNotes.push(
        `Discrepancia ERC MINSAL: Pauta consigna "${renalDetectionNote}" pero VFG=${vfgeParsed ?? '--'} / RAC=${racParsed ?? '--'} mg/g muestran alteración renal.`
      );
    }
  }

  const amputationType = String(
    pickCell(rawRow, norm, colMap, 'amputacionTipo', ['Tipo de Amputación en Pié Diabético']) ?? ''
  ).trim();
  const amputationFlag =
    Boolean(amputationType) ||
    isTruthyFlag(pickCell(rawRow, norm, colMap, 'amputado', ['Paciente Amputado Pie Diabético']));

  const complications = {
    retinopathy: isTruthyFlag(pickCell(rawRow, norm, colMap, 'retinopatia', ['Retinopatía Diabética'])),
    iam: isTruthyFlag(pickCell(rawRow, norm, colMap, 'iam', ['Antecedentes de Infarto (IAM)'])),
    acv:
      isTruthyFlag(pickCell(rawRow, norm, colMap, 'acvIsq', ['Accidente Cerebro Vascular Isquémico'])) ||
      isTruthyFlag(pickCell(rawRow, norm, colMap, 'acvHem', ['Accidente Cerebro Vascular Hemorragico'])),
    icc: isTruthyFlag(pickCell(rawRow, norm, colMap, 'icc', ['Insuficiencia Cardíaca'])),
    nephropathy: isTruthyFlag(pickCell(rawRow, norm, colMap, 'nefropatia', ['Nefropatía'])),
    atherosclerotic: isTruthyFlag(
      pickCell(rawRow, norm, colMap, 'atero', ['Antec. Enf. CardioVascular Aterosclerótica'])
    ),
    aortic: isTruthyFlag(pickCell(rawRow, norm, colMap, 'aortica', ['Enfermedad aórtica aterosclerótica'])),
    carotid: isTruthyFlag(pickCell(rawRow, norm, colMap, 'carotidea', ['Enfermedad carotídea'])),
    noComplications: isTruthyFlag(pickCell(rawRow, norm, colMap, 'sinComp', ['Sin Complicaciones'])),
  };

  const footFlags = {
    activeUlcer: isTruthyFlag(pickCell(rawRow, norm, colMap, 'ulceraPie', ['Ulcera Activa Pie Diabético'])),
    amputation: amputationFlag,
    amputationType,
    neuropathy: isTruthyFlag(pickCell(rawRow, norm, colMap, 'neuropatia', ['Neuropatía Diabética Sensitiva'])),
    padPulses: isTruthyFlag(pickCell(rawRow, norm, colMap, 'eap', ['Enfermedad Arterial Periférica (pulsos)'])),
    venousUlcer: isTruthyFlag(pickCell(rawRow, norm, colMap, 'ulceraVenosa', ['Ulcera Venosa Activa'])),
  };

  if (
    complications.noComplications &&
    (complications.retinopathy ||
      complications.iam ||
      complications.acv ||
      complications.icc ||
      complications.nephropathy ||
      complications.atherosclerotic ||
      complications.aortic ||
      complications.carotid ||
      footFlags.activeUlcer ||
      footFlags.amputation ||
      footFlags.neuropathy ||
      footFlags.padPulses)
  ) {
    dqNotes.push(
      'Contradicción en Tarjetero: columna "Sin Complicaciones" marcada simultáneamente con complicaciones cardiovasculares/microvasculares activas.'
    );
  }

  const valid = Boolean(identity.fullName);
  return {
    rowIndex,
    valid,
    validationReason: valid ? undefined : 'Falta nombre/identificador del paciente',
    rutBody: identity.rutBody,
    rutMasked: identity.rutMasked || (identity.rutBody ? formatRutDisplay(identity.rutBody) : 'Sin RUT'),
    fullName: identity.fullName,
    age,
    ageDays,
    derivedBirthDate,
    sex,
    sectorName,
    prevision,
    fonasaClass,
    establecimiento,
    prestacion,
    attentionType,
    attentionDate,
    attentionTime,
    folioAor,
    controlDate,
    ecgDate,
    racDate,
    holterDate,
    professionalName,
    professionalRole,
    ecicepStratum,
    cvRisk,
    heartsProtocol,
    retinalValidityRaw,
    retinalStatus,
    renalDetectionNote,
    nutritionalStatus,
    hypoglycemiaWarning,
    diagnoses: Array.from(diagSet),
    isType1Diabetes,
    cie10Codes,
    vitals,
    labs,
    medications,
    footFlags,
    complications,
    riskFactors: {
      tabaquismo: isTruthyFlag(pickCell(rawRow, norm, colMap, 'tabaquismo', ['Tabaquismo'])),
      sedentarismo: isTruthyFlag(pickCell(rawRow, norm, colMap, 'sedentarismo', ['Sedentarismo'])),
    },
    dqNotes,
    rawFields,
  };
}

// ============================================================================
// Evaluación Pie Diabético (SISMAULE — Prestación 37504 / REM 283)
// ============================================================================

export interface ParsedPieDiabeticoRecord {
  rowIndex: number;
  valid: boolean;
  validationReason?: string;
  rutBody: string;
  rutMasked: string;
  fullName: string;
  age: number | null;
  ageDays?: number | null;
  derivedBirthDate?: string | null;
  sex: 'Femenino' | 'Masculino';
  sectorName: string;
  familyCode: string;
  prevision: string;
  fonasaClass: string;
  establecimiento: string;
  prestacion: string;
  remCode: string;
  attentionDate: string;
  professionalName: string;
  professionalRole: string;
  ecicepStratum: ECICEPStratum | null;
  diagnoses: DiagnosisCategory[];
  cie10Codes: string[];
  riskLabelRaw: string;
  riskCategory: 'Bajo' | 'Moderado' | 'Alto' | 'Máximo / Pie ulcerado' | 'No evaluado';
  ulcerHistory: boolean;
  amputationHistory: boolean;
  protectiveSensitivityRaw: string;
  monofilamentStatus: 'Normal' | 'Disminuido' | 'Ausente' | 'No evaluado';
  deformity: boolean;
  deformityRaw: string;
  absentPulses: boolean;
  pulsesStatus: 'Presentes bilaterales' | 'Disminuidos' | 'Ausentes' | 'No evaluado';
  nextDueAt: string;
  dqNotes: string[];
  rawFields: Record<string, string | number | null>;
}

export const PIE_DIABETICO_CANONICAL_HEADERS = [
  'Nº',
  'F.Atención',
  'Rem',
  'Prestacion',
  'Estable.',
  'Funcionario',
  'Tipo-Funcionario',
  'Paciente',
  'Benef.',
  'Previsión',
  'Clasificación Beneficiario Fonasa',
  'Sexo',
  'Edad Expresada en Años',
  'Edad Expresada en Meses',
  'Edad Expresada en Días',
  'Familia',
  'Sector',
  'Diagnostico 1 (CIE10)',
  'Diagnostico 2 (CIE10)',
  'Diagnostico 3 (CIE10)',
  'Estratificación Riesgo Actual',
  'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes',
  '¿Historia de Úlcera o Amputación?',
  'Sensibilidad Protectora',
  'Deformidad',
  'Ausencia de Pulsos',
];

const PIE_DIABETICO_SIGNATURE_HEADERS = [
  'estimacion del riesgo de ulceracion del pie en personas con diabetes',
  'historia de ulcera o amputacion',
  'sensibilidad protectora',
  'deformidad',
  'ausencia de pulsos',
];

export function detectPieDiabeticoHeaders(headers: string[]): boolean {
  const normSet = new Set(headers.map(normalizeHeader));
  const hasPaciente = normSet.has('paciente') || normSet.has('nombre');
  let hits = 0;
  for (const sig of PIE_DIABETICO_SIGNATURE_HEADERS) {
    if (normSet.has(sig)) hits++;
  }
  return hasPaciente && hits >= 2;
}

function addDaysIsoLocal(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function mapFootRiskCategory(
  rawRisk: string,
  ulcerHistory: boolean,
  sensitivity: 'Normal' | 'Disminuido' | 'Ausente' | 'No evaluado',
  deformity: boolean,
  absentPulses: boolean
): 'Bajo' | 'Moderado' | 'Alto' | 'Máximo / Pie ulcerado' | 'No evaluado' {
  const low = normalizeHeader(rawRisk);
  if (low.includes('maximo') || low.includes('ulcerado') || low.startsWith('3')) {
    return 'Máximo / Pie ulcerado';
  }
  if (low.includes('alto') || low.startsWith('2')) return 'Alto';
  if (low.includes('moderado') || low.startsWith('1')) return 'Moderado';
  if (low.includes('bajo') || low.startsWith('0')) return 'Bajo';

  // Fallback MINSAL inference when explicit risk column is blank
  if (ulcerHistory) return 'Máximo / Pie ulcerado';
  const alteredCount =
    (sensitivity === 'Disminuido' || sensitivity === 'Ausente' ? 1 : 0) +
    (deformity ? 1 : 0) +
    (absentPulses ? 1 : 0);
  if (alteredCount >= 2) return 'Alto';
  if (alteredCount === 1) return 'Moderado';
  return rawRisk ? 'No evaluado' : 'Bajo';
}

export function parsePieDiabeticoRow(
  rawRow: Record<string, unknown>,
  fallbackCutDate: string,
  rowIndex = 0,
  colMap?: Record<string, string>
): ParsedPieDiabeticoRecord {
  const norm = buildNormalizedLookup(rawRow);
  const dqNotes: string[] = [];
  const rawFields = extractAllRawFields(rawRow);

  const rawPac = pickCell(rawRow, norm, colMap, 'paciente', ['Paciente']);
  const rawRut = pickCell(rawRow, norm, colMap, 'rut', ['RUT', 'RUN']);
  const rawNombre = pickCell(rawRow, norm, colMap, 'nombre', ['Nombre', 'Nombre Completo']);
  const identity = parseChileanPatientField(rawPac, rawRut, rawNombre);

  const attentionDate =
    parseFlexibleClinicalDate(
      pickCell(rawRow, norm, colMap, 'fechaAtencion', ['F.Atención', 'F. Atención', 'Fecha Atención']),
      fallbackCutDate
    ) || fallbackCutDate;

  const rawSex = normalizeHeader(String(pickCell(rawRow, norm, colMap, 'sexo', ['Sexo']) ?? ''));
  const sex: 'Femenino' | 'Masculino' =
    rawSex === 'm' || rawSex.startsWith('masc') ? 'Masculino' : 'Femenino';

  const age = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edad', ['Edad Expresada en Años', 'Edad'])
  );
  const ageDays = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edadDias', ['Edad Expresada en Días', 'Edad Expresada en Dias', 'Edad en Días'])
  );
  const derivedBirthDate = deriveBirthDateFromAgeDays(attentionDate, ageDays, age);

  const rawSector = String(
    pickCell(rawRow, norm, colMap, 'sector', ['Sector', 'Sector Territorial']) ?? ''
  ).trim();
  const sectorName = rawSector || 'Sin sector';
  if (!rawSector) {
    dqNotes.push('Registro de Pie Diabético sin sector territorial asignado.');
  }

  const familyCode = String(pickCell(rawRow, norm, colMap, 'familia', ['Familia']) ?? '').trim();
  const establecimiento = String(
    pickCell(rawRow, norm, colMap, 'establecimiento', ['Estable.', 'Establecimiento']) ?? ''
  ).trim();
  const prestacion = String(
    pickCell(rawRow, norm, colMap, 'prestacion', ['Prestacion', 'Prestación']) ??
      '37504 Evaluaciones 2.. Riesgo de Ulceración del Pie en Diabéticos'
  ).trim();
  const remCode = String(pickCell(rawRow, norm, colMap, 'rem', ['Rem']) ?? '283').trim();
  const prevision = String(
    pickCell(rawRow, norm, colMap, 'prevision', ['Previsión']) ?? 'FONASA'
  ).trim();
  const fonasaClass = String(
    pickCell(rawRow, norm, colMap, 'fonasa', ['Clasificación Beneficiario Fonasa']) ?? ''
  ).trim();

  const professionalName = parseProfessionalField(
    pickCell(rawRow, norm, colMap, 'funcionario', ['Funcionario'])
  );
  const professionalRole = mapProfessionalRole(
    pickCell(rawRow, norm, colMap, 'tipoFuncionario', ['Tipo-Funcionario'])
  );
  const ecicepStratum = mapEcicep(
    pickCell(rawRow, norm, colMap, 'ecicep', ['Estratificación Riesgo Actual'])
  );

  const cie10Codes = [
    String(pickCell(rawRow, norm, colMap, 'cie1', ['Diagnostico 1 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie2', ['Diagnostico 2 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie3', ['Diagnostico 3 (CIE10)']) ?? '').trim(),
  ].filter(Boolean);

  const diagSet = new Set<DiagnosisCategory>();
  cie10Codes.forEach((c) => {
    const mapped = mapCie10Code(c);
    if (mapped) diagSet.add(mapped);
  });
  if (normalizeHeader(prestacion).includes('diabet') && !diagSet.has('DM2')) {
    diagSet.add('DM2');
  }

  const riskLabelRaw = String(
    pickCell(rawRow, norm, colMap, 'estimacionRiesgo', [
      'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes',
      'Riesgo de Ulceración',
      'Riesgo Pie Diabético',
    ]) ?? ''
  ).trim();

  const ulcerHistoryRaw = String(
    pickCell(rawRow, norm, colMap, 'historiaUlcera', [
      '¿Historia de Úlcera o Amputación?',
      'Historia de Úlcera o Amputación',
    ]) ?? ''
  ).trim();
  const ulcerHistory = isTruthyFlag(ulcerHistoryRaw);
  const amputationHistory = normalizeHeader(ulcerHistoryRaw).includes('amput');

  const protectiveSensitivityRaw = String(
    pickCell(rawRow, norm, colMap, 'sensibilidad', ['Sensibilidad Protectora', 'Monofilamento']) ?? ''
  ).trim();
  const sensNorm = normalizeHeader(protectiveSensitivityRaw);
  const monofilamentStatus: 'Normal' | 'Disminuido' | 'Ausente' | 'No evaluado' = !sensNorm
    ? 'No evaluado'
    : sensNorm.includes('ausent')
    ? 'Ausente'
    : sensNorm.includes('alterad') || sensNorm.includes('dismin')
    ? 'Disminuido'
    : 'Normal';

  const deformityRaw = String(
    pickCell(rawRow, norm, colMap, 'deformidad', ['Deformidad']) ?? ''
  ).trim();
  const deformity = isTruthyFlag(deformityRaw);

  const pulsesRaw = String(
    pickCell(rawRow, norm, colMap, 'ausenciaPulsos', ['Ausencia de Pulsos']) ?? ''
  ).trim();
  const pulsesNorm = normalizeHeader(pulsesRaw);
  const absentPulses = isTruthyFlag(pulsesRaw);
  const pulsesStatus: 'Presentes bilaterales' | 'Disminuidos' | 'Ausentes' | 'No evaluado' = !pulsesNorm
    ? 'No evaluado'
    : pulsesNorm.includes('dismin')
    ? 'Disminuidos'
    : absentPulses
    ? 'Ausentes'
    : 'Presentes bilaterales';

  const riskCategory = mapFootRiskCategory(
    riskLabelRaw,
    ulcerHistory,
    monofilamentStatus,
    deformity,
    absentPulses
  );

  // Flag clinical discrepancies without silently overwriting source classification
  const alteredFindings: string[] = [];
  if (ulcerHistory) alteredFindings.push('Historia de úlcera/amputación');
  if (monofilamentStatus === 'Disminuido' || monofilamentStatus === 'Ausente') {
    alteredFindings.push(`Sensibilidad ${protectiveSensitivityRaw}`);
  }
  if (deformity) alteredFindings.push('Deformidad podálica');
  if (absentPulses) alteredFindings.push('Ausencia de pulsos');

  if (riskCategory === 'Bajo' && alteredFindings.length > 0) {
    dqNotes.push(
      `Discrepancia en pauta Pie Diabético: registrado "${riskLabelRaw || 'Riesgo Bajo'}" con hallazgo alterado (${alteredFindings.join(', ')}). Validar recategorización según OT Pie Diabético MINSAL.`
    );
  }

  const nextDueDays =
    riskCategory === 'Máximo / Pie ulcerado'
      ? 30
      : riskCategory === 'Alto'
      ? 90
      : riskCategory === 'Moderado'
      ? 180
      : 365;
  const nextDueAt = addDaysIsoLocal(attentionDate, nextDueDays);

  const valid = Boolean(identity.fullName);
  return {
    rowIndex,
    valid,
    validationReason: valid ? undefined : 'Falta nombre/identificador del paciente',
    rutBody: identity.rutBody,
    rutMasked: identity.rutMasked || (identity.rutBody ? formatRutDisplay(identity.rutBody) : 'Sin RUT'),
    fullName: identity.fullName,
    age,
    ageDays,
    derivedBirthDate,
    sex,
    sectorName,
    familyCode,
    prevision,
    fonasaClass,
    establecimiento,
    prestacion,
    remCode,
    attentionDate,
    professionalName,
    professionalRole,
    ecicepStratum,
    diagnoses: Array.from(diagSet),
    cie10Codes,
    riskLabelRaw,
    riskCategory,
    ulcerHistory,
    amputationHistory,
    protectiveSensitivityRaw,
    monofilamentStatus,
    deformity,
    deformityRaw,
    absentPulses,
    pulsesStatus,
    nextDueAt,
    dqNotes,
    rawFields,
  };
}

// ============================================================================
// Procedimientos de Podología (SISMAULE — Prestación 39028 / REM 315)
// ============================================================================

export interface ParsedPodologiaRecord {
  rowIndex: number;
  valid: boolean;
  validationReason?: string;
  rutBody: string;
  rutMasked: string;
  fullName: string;
  age: number | null;
  ageDays?: number | null;
  derivedBirthDate?: string | null;
  sex: 'Femenino' | 'Masculino';
  sectorName: string;
  familyCode: string;
  prevision: string;
  fonasaClass: string;
  establecimiento: string;
  prestacion: string;
  remCode: string;
  attentionDate: string;
  professionalName: string;
  professionalRole: string;
  ecicepStratum: ECICEPStratum | null;
  diagnoses: DiagnosisCategory[];
  cie10Codes: string[];
  workShift: string;
  servicePurchase: boolean;
  onicectomia: boolean;
  hasInvasiveProcedure: boolean;
  settingRaw: string;
  modality: 'Presencial' | 'Domiciliaria' | 'Posta Rural';
  isDiabeticPatient: boolean;
  procedures: string[];
  dqNotes: string[];
  rawFields: Record<string, string | number | null>;
}

export const PODOLOGIA_CANONICAL_HEADERS = [
  'Nº',
  'F.Atención',
  'Rem',
  'Prestacion',
  'Estable.',
  'Funcionario',
  'Tipo-Funcionario',
  'Paciente',
  'Benef.',
  'Previsión',
  'Clasificación Beneficiario Fonasa',
  'Sexo',
  'Edad Expresada en Años',
  'Edad Expresada en Meses',
  'Edad Expresada en Días',
  'Familia',
  'Sector',
  'Diagnostico 1 (CIE10)',
  'Diagnostico 2 (CIE10)',
  'Diagnostico 3 (CIE10)',
  'Estratificación Riesgo Actual',
  'Jornada Laboral',
  'Compra Servicios',
  'Onicectomía Total o Parcial Simple',
  'Atención Realizada en',
  'Paciente Diabético',
  'Asepsia Inicial',
  'Fomentación',
  'Desbastado ungueal',
  'Resecado de Helomas',
  'Resecado Querotósico',
  'Despiculización',
  'Helotomía',
  'Hemisectomía',
  'Pulido',
  'Masaje Hídrico',
  'Onicotomía',
];

const PODOLOGIA_SIGNATURE_HEADERS = [
  'asepsia inicial',
  'desbastado ungueal',
  'resecado de helomas',
  'resecado querotosico',
  'resecado queratosico',
  'despiculizacion',
  'helotomia',
  'hemisectomia',
  'masaje hidrico',
  'onicotomia',
  'onicectomia total o parcial simple',
];

export function detectPodologiaHeaders(headers: string[]): boolean {
  const normSet = new Set(headers.map(normalizeHeader));
  const hasPaciente = normSet.has('paciente') || normSet.has('nombre');
  let hits = 0;
  for (const sig of PODOLOGIA_SIGNATURE_HEADERS) {
    if (normSet.has(sig)) hits++;
  }
  return hasPaciente && hits >= 2;
}

function isPerformedProcedure(rawVal: unknown): boolean {
  if (rawVal === null || rawVal === undefined) return false;
  const s = String(rawVal).trim();
  if (!s) return false;
  const low = normalizeHeader(s);
  return low !== 'no' && low !== '0' && low !== 'false' && low !== 'ninguno' && low !== 'na';
}

export function parsePodologiaRow(
  rawRow: Record<string, unknown>,
  fallbackCutDate: string,
  rowIndex = 0,
  colMap?: Record<string, string>
): ParsedPodologiaRecord {
  const norm = buildNormalizedLookup(rawRow);
  const dqNotes: string[] = [];
  const rawFields = extractAllRawFields(rawRow);

  const rawPac = pickCell(rawRow, norm, colMap, 'paciente', ['Paciente']);
  const rawRut = pickCell(rawRow, norm, colMap, 'rut', ['RUT', 'RUN']);
  const rawNombre = pickCell(rawRow, norm, colMap, 'nombre', ['Nombre', 'Nombre Completo']);
  const identity = parseChileanPatientField(rawPac, rawRut, rawNombre);

  const attentionDate =
    parseFlexibleClinicalDate(
      pickCell(rawRow, norm, colMap, 'fechaAtencion', ['F.Atención', 'F. Atención', 'Fecha Atención']),
      fallbackCutDate
    ) || fallbackCutDate;

  const rawSex = normalizeHeader(String(pickCell(rawRow, norm, colMap, 'sexo', ['Sexo']) ?? ''));
  const sex: 'Femenino' | 'Masculino' =
    rawSex === 'm' || rawSex.startsWith('masc') ? 'Masculino' : 'Femenino';

  const age = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edad', ['Edad Expresada en Años', 'Edad'])
  );
  const ageDays = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edadDias', ['Edad Expresada en Días', 'Edad Expresada en Dias', 'Edad en Días'])
  );
  const derivedBirthDate = deriveBirthDateFromAgeDays(attentionDate, ageDays, age);

  const rawSector = String(
    pickCell(rawRow, norm, colMap, 'sector', ['Sector', 'Sector Territorial']) ?? ''
  ).trim();
  const sectorName = rawSector || 'Sin sector';

  const familyCode = String(pickCell(rawRow, norm, colMap, 'familia', ['Familia']) ?? '').trim();
  const establecimiento = String(
    pickCell(rawRow, norm, colMap, 'establecimiento', ['Estable.', 'Establecimiento']) ?? ''
  ).trim();
  const prestacion = String(
    pickCell(rawRow, norm, colMap, 'prestacion', ['Prestacion', 'Prestación']) ??
      '39028 Procedimiento Procedimientos de Podologia'
  ).trim();
  const remCode = String(pickCell(rawRow, norm, colMap, 'rem', ['Rem']) ?? '315').trim();
  const prevision = String(
    pickCell(rawRow, norm, colMap, 'prevision', ['Previsión']) ?? 'FONASA'
  ).trim();
  const fonasaClass = String(
    pickCell(rawRow, norm, colMap, 'fonasa', ['Clasificación Beneficiario Fonasa']) ?? ''
  ).trim();

  const professionalName = parseProfessionalField(
    pickCell(rawRow, norm, colMap, 'funcionario', ['Funcionario'])
  );
  const rawRole = String(pickCell(rawRow, norm, colMap, 'tipoFuncionario', ['Tipo-Funcionario']) ?? 'PODOLOGO');
  const professionalRole = mapProfessionalRole(rawRole);
  const ecicepStratum = mapEcicep(
    pickCell(rawRow, norm, colMap, 'ecicep', ['Estratificación Riesgo Actual'])
  );

  const cie10Codes = [
    String(pickCell(rawRow, norm, colMap, 'cie1', ['Diagnostico 1 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie2', ['Diagnostico 2 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie3', ['Diagnostico 3 (CIE10)']) ?? '').trim(),
  ].filter(Boolean);

  const diagSet = new Set<DiagnosisCategory>();
  cie10Codes.forEach((c) => {
    const mapped = mapCie10Code(c);
    if (mapped) diagSet.add(mapped);
  });

  const workShift = String(
    pickCell(rawRow, norm, colMap, 'jornada', ['Jornada Laboral']) ?? ''
  ).trim();
  const servicePurchase = isTruthyFlag(
    pickCell(rawRow, norm, colMap, 'compraServicios', ['Compra Servicios'])
  );
  const onicectomia = isTruthyFlag(
    pickCell(rawRow, norm, colMap, 'onicectomia', ['Onicectomía Total o Parcial Simple'])
  );

  const settingRaw = String(
    pickCell(rawRow, norm, colMap, 'lugarAtencion', ['Atención Realizada en', 'Lugar de Atención']) ?? ''
  ).trim();
  const settingNorm = normalizeHeader(settingRaw);
  const modality: 'Presencial' | 'Domiciliaria' | 'Posta Rural' = settingNorm.includes('domicil')
    ? 'Domiciliaria'
    : settingNorm.includes('posta')
    ? 'Posta Rural'
    : 'Presencial';

  const isDiabeticPatient = isTruthyFlag(
    pickCell(rawRow, norm, colMap, 'pacienteDiabetico', ['Paciente Diabético'])
  );

  const procedureDefs: Array<{ key: string; label: string; aliases: string[] }> = [
    { key: 'asepsia', label: 'Asepsia inicial', aliases: ['Asepsia Inicial'] },
    { key: 'fomentacion', label: 'Fomentación', aliases: ['Fomentación'] },
    { key: 'desbastado', label: 'Desbastado ungueal', aliases: ['Desbastado ungueal'] },
    { key: 'helomas', label: 'Resecado de Helomas', aliases: ['Resecado de Helomas'] },
    {
      key: 'queratosico',
      label: 'Resecado Queratósico',
      aliases: ['Resecado Querotósico', 'Resecado Queratósico', 'Resecado Queratosico'],
    },
    { key: 'despiculizacion', label: 'Despiculización', aliases: ['Despiculización'] },
    { key: 'helotomia', label: 'Helotomía', aliases: ['Helotomía'] },
    { key: 'hemisectomia', label: 'Hemisectomía', aliases: ['Hemisectomía'] },
    { key: 'pulido', label: 'Pulido', aliases: ['Pulido'] },
    { key: 'masajeHidrico', label: 'Masaje Hídrico', aliases: ['Masaje Hídrico'] },
    { key: 'onicotomia', label: 'Onicotomía', aliases: ['Onicotomía'] },
  ];

  const procedures: string[] = [];
  if (onicectomia) {
    procedures.push('Onicectomía Total o Parcial Simple');
  }
  for (const def of procedureDefs) {
    const val = pickCell(rawRow, norm, colMap, def.key, def.aliases);
    if (isPerformedProcedure(val)) {
      procedures.push(def.label);
    }
  }

  const hasInvasiveProcedure =
    onicectomia ||
    procedures.some((p) => {
      const n = normalizeHeader(p);
      return n.includes('despicul') || n.includes('helotom') || n.includes('hemisect') || n.includes('onicectom');
    });

  const valid = Boolean(identity.fullName);
  return {
    rowIndex,
    valid,
    validationReason: valid ? undefined : 'Falta nombre/identificador del paciente',
    rutBody: identity.rutBody,
    rutMasked: identity.rutMasked || (identity.rutBody ? formatRutDisplay(identity.rutBody) : 'Sin RUT'),
    fullName: identity.fullName,
    age,
    ageDays,
    derivedBirthDate,
    sex,
    sectorName,
    familyCode,
    prevision,
    fonasaClass,
    establecimiento,
    prestacion,
    remCode,
    attentionDate,
    professionalName,
    professionalRole: professionalRole || 'Podología',
    ecicepStratum,
    diagnoses: Array.from(diagSet),
    cie10Codes,
    workShift,
    servicePurchase,
    onicectomia,
    hasInvasiveProcedure,
    settingRaw: settingRaw || 'Establecimiento',
    modality,
    isDiabeticPatient,
    procedures,
    dqNotes,
    rawFields,
  };
}

// ============================================================================
// Procedimientos de Enfermería / Generales (SISMAULE — Prestación 38320 / REM 315)
// ============================================================================

export interface ParsedEnfermeriaRecord {
  rowIndex: number;
  valid: boolean;
  validationReason?: string;
  rutBody: string;
  rutMasked: string;
  fullName: string;
  age: number | null;
  ageDays?: number | null;
  derivedBirthDate?: string | null;
  sex: 'Femenino' | 'Masculino';
  sectorName: string;
  familyCode: string;
  prevision: string;
  fonasaClass: string;
  establecimiento: string;
  prestacion: string;
  remCode: string;
  attentionDate: string;
  professionalName: string;
  professionalRole: string;
  professionalTitleRaw: string;
  ecicepStratum: ECICEPStratum | null;
  diagnoses: DiagnosisCategory[];
  cie10Codes: string[];
  workShift: string;
  providerType: string;
  settingRaw: string;
  modality: 'Presencial' | 'Domiciliaria' | 'Posta Rural';
  complexWoundType: string;
  hasDiabeticFootUlcer: boolean;
  hasVenousUlcerWound: boolean;
  isDiabeticPatient: boolean;
  isPalliativeCare: boolean;
  performedEcg: boolean;
  ecgDate: string | null;
  performedHolter: boolean;
  holterDate: string | null;
  performedDiabeticEducation: boolean;
  performedVisualTest: boolean;
  procedures: string[];
  dqNotes: string[];
  rawFields: Record<string, string | number | null>;
}

export const ENFERMERIA_CANONICAL_HEADERS = [
  'Nº',
  'F.Atención',
  'Rem',
  'Prestacion',
  'Estable.',
  'Funcionario',
  'Tipo-Funcionario',
  'Paciente',
  'Benef.',
  'Previsión',
  'Clasificación Beneficiario Fonasa',
  'Sexo',
  'Edad Expresada en Años',
  'Edad Expresada en Meses',
  'Edad Expresada en Días',
  'Familia',
  'Sector',
  'Diagnostico 1 (CIE10)',
  'Diagnostico 2 (CIE10)',
  'Diagnostico 3 (CIE10)',
  'Estratificación Riesgo Actual',
  'Jornada Laboral',
  'Compra Servicios',
  'Proveedor',
  'Atención Realizada en',
  'Administración Tratamiento para TBC',
  'Tipo de curación compleja',
  'Toma de muestra hisopado nasofaríngeo',
  'Paciente pertenece a Programa de Cuidados Paliativos',
  'Paciente Diabético',
  'Administración Fleboclisis',
  'Administración de Oxígeno',
  'Aseo Ocular',
  'Aspiraciones Secreciones',
  'Autocuidado Paciente Did',
  'Colocación Inyecciones',
  'Colocación Sonda',
  'Curación Compleja',
  'Curación Simple Ambulatoria',
  'Extracción Cuerpo Extraño Ojo',
  'Test Visual',
  'Toma de Muestras',
  'Lavado de oídos',
  'Retiro de Sutura',
  'Extracción Cuerpo Extraño Otro Lugar',
  'Lavado Gástrico',
  'Oxigenoterapia a Domicilio',
  'Electrocardiograma',
  'Otro',
  'Espirometría Basal',
  'Espirometría Basal y con broncodilatador',
  'Test de Provocación con Ejercicio',
  'Administración de Medicamentos',
  'Toma de Holter',
  'Instalación / Retiro de sonda nasogástrica',
  'Instalación / Retiro de sonda urinaria',
];

const ENFERMERIA_SIGNATURE_HEADERS = [
  'tipo de curacion compleja',
  'curacion compleja',
  'curacion simple ambulatoria',
  'electrocardiograma',
  'administracion de medicamentos',
  'administracion fleboclisis',
  'administracion de oxigeno',
  'retiro de sutura',
  'toma de muestras',
  'lavado de oidos',
  'toma de holter',
  'espirometria basal',
  'instalacion retiro de sonda urinaria',
  'instalacion retiro de sonda nasogastrica',
  'toma de muestra hisopado nasofaringeo',
];

export function detectEnfermeriaHeaders(headers: string[]): boolean {
  const normSet = new Set(headers.map(normalizeHeader));
  const hasPaciente = normSet.has('paciente') || normSet.has('nombre');
  let hits = 0;
  for (const sig of ENFERMERIA_SIGNATURE_HEADERS) {
    if (normSet.has(sig)) hits++;
  }
  return hasPaciente && hits >= 2;
}

export function parseEnfermeriaRow(
  rawRow: Record<string, unknown>,
  fallbackCutDate: string,
  rowIndex = 0,
  colMap?: Record<string, string>
): ParsedEnfermeriaRecord {
  const norm = buildNormalizedLookup(rawRow);
  const dqNotes: string[] = [];
  const rawFields = extractAllRawFields(rawRow);

  const rawPac = pickCell(rawRow, norm, colMap, 'paciente', ['Paciente']);
  const rawRut = pickCell(rawRow, norm, colMap, 'rut', ['RUT', 'RUN']);
  const rawNombre = pickCell(rawRow, norm, colMap, 'nombre', ['Nombre', 'Nombre Completo']);
  const identity = parseChileanPatientField(rawPac, rawRut, rawNombre);

  const attentionDate =
    parseFlexibleClinicalDate(
      pickCell(rawRow, norm, colMap, 'fechaAtencion', ['F.Atención', 'F. Atención', 'Fecha Atención']),
      fallbackCutDate
    ) || fallbackCutDate;

  const rawSex = normalizeHeader(String(pickCell(rawRow, norm, colMap, 'sexo', ['Sexo']) ?? ''));
  const sex: 'Femenino' | 'Masculino' =
    rawSex === 'm' || rawSex.startsWith('masc') ? 'Masculino' : 'Femenino';

  const age = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edad', ['Edad Expresada en Años', 'Edad'])
  );
  const ageDays = parseNumericCell(
    pickCell(rawRow, norm, colMap, 'edadDias', ['Edad Expresada en Días', 'Edad Expresada en Dias', 'Edad en Días'])
  );
  const derivedBirthDate = deriveBirthDateFromAgeDays(attentionDate, ageDays, age);

  const rawSector = String(
    pickCell(rawRow, norm, colMap, 'sector', ['Sector', 'Sector Territorial']) ?? ''
  ).trim();
  const sectorName = rawSector || 'Sin sector';

  const familyCode = String(pickCell(rawRow, norm, colMap, 'familia', ['Familia']) ?? '').trim();
  const establecimiento = String(
    pickCell(rawRow, norm, colMap, 'establecimiento', ['Estable.', 'Establecimiento']) ?? ''
  ).trim();
  const prestacion = String(
    pickCell(rawRow, norm, colMap, 'prestacion', ['Prestacion', 'Prestación']) ??
      '38320 Procedimiento Procedimientos Generales'
  ).trim();
  const remCode = String(pickCell(rawRow, norm, colMap, 'rem', ['Rem']) ?? '315').trim();
  const prevision = String(
    pickCell(rawRow, norm, colMap, 'prevision', ['Previsión']) ?? 'FONASA'
  ).trim();
  const fonasaClass = String(
    pickCell(rawRow, norm, colMap, 'fonasa', ['Clasificación Beneficiario Fonasa']) ?? ''
  ).trim();

  const professionalName = parseProfessionalField(
    pickCell(rawRow, norm, colMap, 'funcionario', ['Funcionario'])
  );
  const professionalTitleRaw = String(
    pickCell(rawRow, norm, colMap, 'tipoFuncionario', ['Tipo-Funcionario']) ?? 'ENFERMERA (O)'
  ).trim();
  const professionalRole = mapProfessionalRole(professionalTitleRaw);
  const ecicepStratum = mapEcicep(
    pickCell(rawRow, norm, colMap, 'ecicep', ['Estratificación Riesgo Actual'])
  );

  const cie10Codes = [
    String(pickCell(rawRow, norm, colMap, 'cie1', ['Diagnostico 1 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie2', ['Diagnostico 2 (CIE10)']) ?? '').trim(),
    String(pickCell(rawRow, norm, colMap, 'cie3', ['Diagnostico 3 (CIE10)']) ?? '').trim(),
  ].filter(Boolean);

  const diagSet = new Set<DiagnosisCategory>();
  cie10Codes.forEach((c) => {
    const mapped = mapCie10Code(c);
    if (mapped) diagSet.add(mapped);
  });

  const workShift = String(
    pickCell(rawRow, norm, colMap, 'jornada', ['Jornada Laboral']) ?? ''
  ).trim();
  const providerType = String(
    pickCell(rawRow, norm, colMap, 'proveedor', ['Proveedor']) ?? ''
  ).trim();

  const settingRaw = String(
    pickCell(rawRow, norm, colMap, 'lugarAtencion', ['Atención Realizada en', 'Lugar de Atención']) ?? ''
  ).trim();
  const settingNorm = normalizeHeader(settingRaw);

  const complexWoundType = String(
    pickCell(rawRow, norm, colMap, 'tipoCuracionCompleja', ['Tipo de curación compleja']) ?? ''
  ).trim();
  const woundNorm = normalizeHeader(complexWoundType);
  const hasDiabeticFootUlcer = woundNorm.includes('pie diabetico');
  const hasVenousUlcerWound = woundNorm.includes('venos');

  const isDiabeticPatient = isTruthyFlag(
    pickCell(rawRow, norm, colMap, 'pacienteDiabetico', ['Paciente Diabético'])
  );
  const isPalliativeCare = isTruthyFlag(
    pickCell(rawRow, norm, colMap, 'cuidadosPaliativos', ['Paciente pertenece a Programa de Cuidados Paliativos'])
  );

  const procedureDefs: Array<{ key: string; label: string; aliases: string[] }> = [
    { key: 'tbc', label: 'Administración Tratamiento TBC', aliases: ['Administración Tratamiento para TBC'] },
    { key: 'hisopado', label: 'Toma de muestra hisopado nasofaríngeo', aliases: ['Toma de muestra hisopado nasofaríngeo'] },
    { key: 'fleboclisis', label: 'Administración Fleboclisis', aliases: ['Administración Fleboclisis'] },
    { key: 'oxigeno', label: 'Administración de Oxígeno', aliases: ['Administración de Oxígeno'] },
    { key: 'aseoOcular', label: 'Aseo Ocular', aliases: ['Aseo Ocular'] },
    { key: 'aspiraciones', label: 'Aspiraciones Secreciones', aliases: ['Aspiraciones Secreciones'] },
    {
      key: 'autocuidado',
      label: 'Autocuidado Paciente Diabético',
      aliases: ['Autocuidado Paciente Did', 'Autocuidado Paciente Diabético'],
    },
    { key: 'inyecciones', label: 'Colocación Inyecciones', aliases: ['Colocación Inyecciones'] },
    { key: 'sonda', label: 'Colocación Sonda', aliases: ['Colocación Sonda'] },
    { key: 'curacionCompleja', label: 'Curación Compleja', aliases: ['Curación Compleja'] },
    { key: 'curacionSimple', label: 'Curación Simple Ambulatoria', aliases: ['Curación Simple Ambulatoria'] },
    { key: 'cuerpoExtranoOjo', label: 'Extracción Cuerpo Extraño Ojo', aliases: ['Extracción Cuerpo Extraño Ojo'] },
    { key: 'testVisual', label: 'Test Visual', aliases: ['Test Visual'] },
    { key: 'tomaMuestras', label: 'Toma de Muestras', aliases: ['Toma de Muestras'] },
    { key: 'lavadoOidos', label: 'Lavado de oídos', aliases: ['Lavado de oídos'] },
    { key: 'retiroSutura', label: 'Retiro de Sutura', aliases: ['Retiro de Sutura'] },
    { key: 'cuerpoExtranoOtro', label: 'Extracción Cuerpo Extraño Otro Lugar', aliases: ['Extracción Cuerpo Extraño Otro Lugar'] },
    { key: 'lavadoGastrico', label: 'Lavado Gástrico', aliases: ['Lavado Gástrico'] },
    { key: 'oxigenoterapiaDomicilio', label: 'Oxigenoterapia a Domicilio', aliases: ['Oxigenoterapia a Domicilio'] },
    { key: 'electrocardiograma', label: 'Electrocardiograma', aliases: ['Electrocardiograma'] },
    { key: 'otro', label: 'Otro procedimiento', aliases: ['Otro'] },
    { key: 'espirometriaBasal', label: 'Espirometría Basal', aliases: ['Espirometría Basal'] },
    {
      key: 'espirometriaBronco',
      label: 'Espirometría Basal y con broncodilatador',
      aliases: ['Espirometría Basal y con broncodilatador'],
    },
    { key: 'testEjercicio', label: 'Test de Provocación con Ejercicio', aliases: ['Test de Provocación con Ejercicio'] },
    { key: 'adminMedicamentos', label: 'Administración de Medicamentos', aliases: ['Administración de Medicamentos'] },
    { key: 'holter', label: 'Toma de Holter', aliases: ['Toma de Holter'] },
    {
      key: 'sondaNasogastrica',
      label: 'Instalación / Retiro de sonda nasogástrica',
      aliases: ['Instalación / Retiro de sonda nasogástrica'],
    },
    {
      key: 'sondaUrinaria',
      label: 'Instalación / Retiro de sonda urinaria',
      aliases: ['Instalación / Retiro de sonda urinaria'],
    },
  ];

  const procedures: string[] = [];
  let performedEcg = false;
  let ecgDate: string | null = null;
  let performedHolter = false;
  let holterDate: string | null = null;
  let performedDiabeticEducation = false;
  let performedVisualTest = false;
  let hasHomeOxygen = false;
  for (const def of procedureDefs) {
    const val = pickCell(rawRow, norm, colMap, def.key, def.aliases);
    if (isPerformedProcedure(val)) {
      if (def.key === 'curacionCompleja' && complexWoundType && normalizeHeader(complexWoundType) !== 'no aplica') {
        procedures.push(`${def.label} (${complexWoundType})`);
      } else if (def.key === 'otro') {
        const rawText = String(val).trim();
        procedures.push(rawText && normalizeHeader(rawText) !== 'si' ? `Otro (${rawText})` : def.label);
      } else {
        procedures.push(def.label);
      }
      if (def.key === 'electrocardiograma') {
        performedEcg = true;
        ecgDate = parseFlexibleClinicalDate(val, null) || attentionDate;
      }
      if (def.key === 'holter') {
        performedHolter = true;
        holterDate = parseFlexibleClinicalDate(val, null) || attentionDate;
      }
      if (def.key === 'autocuidado') performedDiabeticEducation = true;
      if (def.key === 'testVisual') performedVisualTest = true;
      if (def.key === 'oxigenoterapiaDomicilio') hasHomeOxygen = true;
    }
  }

  const modality: 'Presencial' | 'Domiciliaria' | 'Posta Rural' =
    settingNorm.includes('domicil') || hasHomeOxygen
      ? 'Domiciliaria'
      : settingNorm.includes('posta')
      ? 'Posta Rural'
      : 'Presencial';

  const valid = Boolean(identity.fullName);
  return {
    rowIndex,
    valid,
    validationReason: valid ? undefined : 'Falta nombre/identificador del paciente',
    rutBody: identity.rutBody,
    rutMasked: identity.rutMasked || (identity.rutBody ? formatRutDisplay(identity.rutBody) : 'Sin RUT'),
    fullName: identity.fullName,
    age,
    ageDays,
    derivedBirthDate,
    sex,
    sectorName,
    familyCode,
    prevision,
    fonasaClass,
    establecimiento,
    prestacion,
    remCode,
    attentionDate,
    professionalName,
    professionalRole: professionalRole || 'Enfermería',
    professionalTitleRaw,
    ecicepStratum,
    diagnoses: Array.from(diagSet),
    cie10Codes,
    workShift,
    providerType,
    settingRaw: settingRaw || (modality === 'Domiciliaria' ? 'Domicilio' : 'Establecimiento'),
    modality,
    complexWoundType,
    hasDiabeticFootUlcer,
    hasVenousUlcerWound,
    isDiabeticPatient,
    isPalliativeCare,
    performedEcg,
    ecgDate,
    performedHolter,
    holterDate,
    performedDiabeticEducation,
    performedVisualTest,
    procedures,
    dqNotes,
    rawFields,
  };
}



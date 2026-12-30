import { Patient } from './types';
import { resolveEffectiveAgeAtDate } from './birthDate';
import { parseFlexibleClinicalDate, parseNumericCell } from './tarjeteroParser';

/**
 * Exact 14 quinquennial age bands matching the official DEIS REM P4 2026 sheet
 * (Columns F through AG = 28 columns, 2 per band: Hombres / Mujeres).
 * Followed by official 2026 equity columns:
 *   AH (34): Pueblos Originarios H, AI (35): Pueblos Originarios M,
 *   AJ (36): Migrantes H, AK (37): Migrantes M,
 *   AL (38): Subgrupo DM2+HTA con Pauta ERC (Sección A).
 */
export interface RempAgeRange {
  key: string;
  label: string;
  min: number;
  max: number;
  colM: number; // 1-based Excel column index (F=6, H=8, ...)
  colF: number; // 1-based Excel column index (G=7, I=9, ...)
}

export const REMP_AGE_RANGES: RempAgeRange[] = [
  { key: '15_19', label: '15-19', min: 15, max: 19, colM: 6, colF: 7 },
  { key: '20_24', label: '20-24', min: 20, max: 24, colM: 8, colF: 9 },
  { key: '25_29', label: '25-29', min: 25, max: 29, colM: 10, colF: 11 },
  { key: '30_34', label: '30-34', min: 30, max: 34, colM: 12, colF: 13 },
  { key: '35_39', label: '35-39', min: 35, max: 39, colM: 14, colF: 15 },
  { key: '40_44', label: '40-44', min: 40, max: 44, colM: 16, colF: 17 },
  { key: '45_49', label: '45-49', min: 45, max: 49, colM: 18, colF: 19 },
  { key: '50_54', label: '50-54', min: 50, max: 54, colM: 20, colF: 21 },
  { key: '55_59', label: '55-59', min: 55, max: 59, colM: 22, colF: 23 },
  { key: '60_64', label: '60-64', min: 60, max: 64, colM: 24, colF: 25 },
  { key: '65_69', label: '65-69', min: 65, max: 69, colM: 26, colF: 27 },
  { key: '70_74', label: '70-74', min: 70, max: 74, colM: 28, colF: 29 },
  { key: '75_79', label: '75-79', min: 75, max: 79, colM: 30, colF: 31 },
  { key: '80_plus', label: '80 y más', min: 80, max: 999, colM: 32, colF: 33 },
];

export const REMP_MATRIX_COLS = REMP_AGE_RANGES.length * 2; // 28 columns (F..AG)

export const REMP_EQUITY_COLS = {
  indigenousM: 34, // AH
  indigenousF: 35, // AI
  migrantsM: 36, // AJ
  migrantsF: 37, // AK
  dmHtaPautaErc: 38, // AL (Sección A subgrupo)
} as const;

export type RempSectionId =
  | 'SECCION_A'
  | 'SECCION_B'
  | 'DIABETES'
  | 'HIPERTENSION'
  | 'TODAS_PSCV';

export interface RempProcedureRecord {
  tipoCuracionCompleja?: string;
  pacienteDiabetico?: string;
  curacionSimpleAmbulatoria?: string;
  curacionCompleja?: string;
  ayudaTecnicaDescarga?: string;
  ulceraVenosa?: string;
  sexo?: string;
  edad?: number | string | null;
  patientName?: string;
}

export interface RempConsistencyCheck {
  id: string;
  ruleCode: string; // e.g. 'R.1', 'R.2/R.3', 'R.4'
  label: string;
  passed: boolean;
  detail: string;
}

export interface RempMatrixRow {
  excelRow: number; // Exact row number in official REM P4 sheet (12..96, or 98 for 2026 supplemental row)
  section: RempSectionId;
  sectionTitle: string; // Official DEIS section header
  groupLabel: string; // Official DEIS Col A parent concept (empty when spanning single column)
  code: string;
  label: string; // Official DEIS Col B sub-concept / variable label
  ruleSummary: string;
  deduplicatedByPerson?: boolean;
  isAuditHighlighted?: boolean; // Rows 33, 34, 35 highlighted in official sheet
  isSupplemental2026Row?: boolean; // New row defined in Manual REM-P 2026 v1.1 (DM2 + IC)
  sourceKind: 'PACIENTE' | 'PROCEDIMIENTOS' | 'COMPUESTA';
  totals: [number, number, number]; // [Ambos sexos (Col C), Hombres (Col D), Mujeres (Col E)]
  matrix: number[]; // Length 28: [15-19 H, 15-19 M, ..., 80+ H, 80+ M] (Cols F..AG)
  indigenous: [number, number]; // [Hombres, Mujeres] — Pueblos Originarios (excluye migrantes per pág. 81)
  migrants: [number, number]; // [Hombres, Mujeres] — Población Migrante
  dmHtaPautaErcCount?: number; // Subgrupo última columna Sección A (pág. 78)
  totalPatients: Patient[];
  malePatients: Patient[];
  femalePatients: Patient[];
  matrixPatients: Patient[][]; // Parallel 28-slot patient drilldown lists
  indigenousPatients: [Patient[], Patient[]];
  migrantsPatients: [Patient[], Patient[]];
  dmHtaPautaErcPatients?: Patient[];
  note?: string;
}

export interface RempMatrixResult {
  cutDate: string;
  activePatientsEvaluated: number;
  proceduresRowsEvaluated: number;
  autoProceduresFromEnfermeriaCount: number;
  rows: RempMatrixRow[];
  footnoteRow97: string;
  consistencyChecks: RempConsistencyCheck[];
  auditHighlights: {
    row33UniqueHighRiskLdlUnder70: number;
    row34UniqueAasNoIamAcvNephroOrPad: number;
    row35UniqueStatinNoIamAcvNephroOrPad: number;
    row78HtaSevereBp160_100: number;
    row96TotalErcClassification: number;
    expiredControlOver365Count: number;
    abandonedOver11m29dCount: number;
    dm1ExcludedFromDm2Count: number;
    unclassifiedRcvCount: number;
    migrantIndigenousOverlapCount: number;
  };
  warnings: string[];
}

export const REMP_FOOTNOTE_ROW_97 =
  'NOTA (*): La vigencia de la evaluación del pie diabético es de 12 meses. Normativa: Manual REM-P 2026 v1.1 DEIS MINSAL.';

function normalizeText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeUniqueId(patient: Patient): string {
  const raw =
    getCapturedRaw(patient, ['Paciente']) ||
    patient.externalEhrId ||
    patient.rutMasked ||
    patient.id;
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/\./g, '')
    .replace(/-/g, '')
    .replace(/\s+/g, ' ');
}

interface NormalizedCapturedIndex {
  exact: Map<string, string | number | null>;
  entries: Array<[string, string | number | null]>;
}

const capturedIndexCache = new WeakMap<object, NormalizedCapturedIndex>();
const normalizedHeaderCache = new Map<string, string>();

function normalizeHeaderFast(header: string): string {
  const cached = normalizedHeaderCache.get(header);
  if (cached !== undefined) return cached;
  const norm = normalizeText(header);
  normalizedHeaderCache.set(header, norm);
  return norm;
}

function getNormalizedCapturedIndex(captured: NonNullable<Patient['capturedColumns']>): NormalizedCapturedIndex {
  let idx = capturedIndexCache.get(captured);
  if (idx) return idx;
  const exact = new Map<string, string | number | null>();
  const entries: Array<[string, string | number | null]> = [];
  for (const [key, meta] of Object.entries(captured)) {
    const nk = normalizeHeaderFast(key);
    const val = meta?.value ?? null;
    if (!exact.has(nk)) {
      exact.set(nk, val);
    }
    entries.push([nk, val]);
  }
  idx = { exact, entries };
  capturedIndexCache.set(captured, idx);
  return idx;
}

function getCapturedRaw(patient: Patient, candidateHeaders: string[]): string | number | null {
  const captured = patient.capturedColumns;
  if (!captured) return null;
  const idx = getNormalizedCapturedIndex(captured);
  if (idx.entries.length === 0) return null;

  for (let i = 0; i < candidateHeaders.length; i++) {
    const target = normalizeHeaderFast(candidateHeaders[i]);
    const hit = idx.exact.get(target);
    if (hit !== undefined) {
      return hit;
    }
  }
  for (let i = 0; i < candidateHeaders.length; i++) {
    const target = normalizeHeaderFast(candidateHeaders[i]);
    for (let j = 0; j < idx.entries.length; j++) {
      if (idx.entries[j][0].includes(target)) {
        return idx.entries[j][1];
      }
    }
  }
  return null;
}

function isCapturedTruthy(value: string | number | null): boolean {
  if (value === null || value === undefined || value === '') return false;
  const norm = normalizeText(value);
  if (!norm) return false;
  const stripped = norm.replace(/^\d{1,2}\s*[:.\-]\s*/, '').trim();
  if (!stripped) return false;
  const negatives = ['0', '00', 'no', 'false', 'sin', 'ninguna', 'ninguno', 'no aplica', 'na', 'n/a', 'no pertenece', 'chilena', 'chile'];
  return !negatives.includes(norm) && !negatives.includes(stripped);
}

function daysUntilRef(dateStr: string | null | undefined, refDateMs: number): number | null {
  if (!dateStr) return null;
  const parsed = parseFlexibleClinicalDate(dateStr, null);
  if (!parsed) return null;
  const dt = new Date(`${parsed}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  return (refDateMs - dt.getTime()) / 864e5;
}

function isWithinDays(dateStr: string | null | undefined, refDateMs: number, maxDays: number): boolean {
  const diffDays = daysUntilRef(dateStr, refDateMs);
  if (diffDays === null) return false;
  return diffDays >= -30 && diffDays <= maxDays;
}

function isWithin365Days(dateStr: string | null | undefined, refDateMs: number): boolean {
  return isWithinDays(dateStr, refDateMs, 365);
}

function latestLab(patient: Patient, analyte: Patient['labs'][number]['analyte']) {
  return [...patient.labs]
    .filter((l) => l.analyte === analyte && l.valueNumeric !== null)
    .sort((a, b) => (b.sampledAt || '').localeCompare(a.sampledAt || ''))[0];
}

function latestVital(patient: Patient) {
  return [...patient.vitals].sort((a, b) => (b.measuredAt || '').localeCompare(a.measuredAt || ''))[0];
}

function hasDiagnosis(patient: Patient, cat: Patient['diagnoses'][number]['category']): boolean {
  return patient.diagnoses.some((d) => d.category === cat && d.isActive);
}

function hasMedMatching(patient: Patient, keywords: string[]): boolean {
  return patient.medications.some((m) => {
    if (m.endedAt) return false;
    const text = normalizeText(`${m.drugName} ${m.activeIngredient}`);
    return keywords.some((kw) => text.includes(kw));
  });
}

function collectDiagnosticCodesAndLabels(patient: Patient): { codes: string[]; labels: string[] } {
  const codes: string[] = [];
  const labels: string[] = [];
  for (const d of patient.diagnoses || []) {
    if (!d.isActive) continue;
    if (d.conditionCode) codes.push(d.conditionCode.trim().toUpperCase());
    if (d.conditionLabel) labels.push(normalizeText(d.conditionLabel));
  }
  for (const col of ['Diagnostico 1 (CIE10)', 'Diagnostico 2 (CIE10)', 'Diagnostico 3 (CIE10)']) {
    const raw = getCapturedRaw(patient, [col]);
    if (raw !== null && String(raw).trim() !== '') {
      const s = String(raw).trim();
      codes.push(s.toUpperCase());
      labels.push(normalizeText(s));
    }
  }
  return { codes, labels };
}

interface ExtractedRempSignals {
  idUsuario: string;
  edad: number;
  sexo: 'M' | 'F';
  ageBandIndex: number;
  isMigrant: boolean;
  isIndigenousEffective: boolean; // Excluye migrantes según Manual 2026 pág. 81
  hadMigrantIndigenousOverlap: boolean;
  isAbandoned11m29d: boolean; // > 11 meses 29 días (364d) desde última citación (pág. 77)
  isPureDm1: boolean; // E10 sin E11 (REM-P4 reporta DM2)
  rcv: 'bajo' | 'moderado' | 'alto' | '';
  ercStage: 'sin_erc' | 'g1' | 'g2' | 'g3a' | 'g3b' | 'g4' | 'g5' | 'no_evaluado';
  pas: number | null;
  pad: number | null;
  paVigente: boolean;
  hba1c: number | null;
  hba1cVigente: boolean;
  ldl: number | null;
  ldlVigente: boolean;
  controlVigente365: boolean;
  imc: number | null;
  imcVigente: boolean;
  diab: boolean;
  hip: boolean;
  disli: boolean;
  taba: boolean;
  actividadFisicaTaller12m: boolean;
  iam: boolean;
  acvIsq: boolean;
  acvHem: boolean;
  eap: boolean;
  ic: boolean;
  fa: boolean;
  otraEcvVascular: boolean;
  otrasEcv: boolean; // EAP | IC | FA | aórtica | carotídea | renovascular (excluye IAM y ACV)
  nefro: boolean;
  retin: boolean;
  amputadoPieDiab: boolean;
  ayudaTecnicaDescarga: boolean;
  hipoglicemia3Ep: boolean;
  estatina: boolean;
  insulina: boolean;
  antiagregante: boolean; // AAS u otro antiagregante plaquetario (clopidogrel, ticagrelor, prasugrel)
  iecaAra2: boolean;
  protocoloHearts: boolean;
  racVigente: boolean;
  vfgVigente: boolean;
  fondoOjoVigente: boolean;
  ecgVigente: boolean;
  podologiaVigente: boolean;
  riesgoPieVigente: 'bajo' | 'moderado' | 'alto' | 'maximo' | '';
  dmHtaPautaErc: boolean;
}

function extractPatientRempSignals(patient: Patient, refDateMs: number): ExtractedRempSignals {
  const sexo: 'M' | 'F' = patient.sex === 'Masculino' ? 'M' : 'F';
  const cutDateIso = new Date(refDateMs).toISOString().slice(0, 10);
  const edad = resolveEffectiveAgeAtDate(patient, cutDateIso);
  const ageBandIndex = REMP_AGE_RANGES.findIndex((g) => edad >= g.min && edad <= g.max);

  // Equidad: Migrantes y Pueblos Originarios (Manual REM-P 2026 págs. 78, 81)
  // Regla pág. 81: Cuando se llena "Población migrantes", excluye la celda de "Pueblos originarios".
  const isMigrant = isCapturedTruthy(getCapturedRaw(patient, ['Población Migrante', 'Migrante']));
  const isIndigenousRaw = isCapturedTruthy(
    getCapturedRaw(patient, [
      'El usuario se considera Perteneciente a algún Pueblo Indígena u originario',
      'Pueblo Indígena',
      'Pueblos Originarios',
    ])
  );
  const hadMigrantIndigenousOverlap = isMigrant && isIndigenousRaw;
  const isIndigenousEffective = isIndigenousRaw && !isMigrant;

  // Vigencia de control y criterio de Abandono (Manual REM-P 2026 pág. 77: 11 meses 29 días = 364 días desde última citación)
  const rawFechaCtrl = getCapturedRaw(patient, ['Fecha Control']);
  const controlDateFallback = rawFechaCtrl ? String(rawFechaCtrl) : patient.lastContactAt;
  const controlVigente365 =
    isWithin365Days(controlDateFallback, refDateMs) || isWithin365Days(patient.lastContactAt, refDateMs);

  const daysPastNextControl = daysUntilRef(patient.nextControlAt, refDateMs);
  const daysSinceControl = daysUntilRef(controlDateFallback, refDateMs);
  const isAbandoned11m29d =
    (daysPastNextControl !== null && daysPastNextControl > 364) ||
    (!patient.nextControlAt && daysSinceControl !== null && daysSinceControl > 364);

  // RCV (DEIS REM P4: Bajo, Moderado, Alto — Muy Alto consolida en Alto)
  const rawRcv = normalizeText(getCapturedRaw(patient, ['Riesgo Cardiovascular']));
  let rcv: ExtractedRempSignals['rcv'] = '';
  if (rawRcv === 'bajo') rcv = 'bajo';
  else if (rawRcv === 'moderado') rcv = 'moderado';
  else if (rawRcv.includes('alto')) rcv = 'alto';
  else {
    const rec = patient.cvRisk?.recordedRisk;
    if (rec === 'Bajo') rcv = 'bajo';
    else if (rec === 'Moderado') rcv = 'moderado';
    else if (rec === 'Alto' || rec === 'Muy Alto') rcv = 'alto';
  }

  // ERC Pauta / Stage
  const rawPauta = normalizeText(
    getCapturedRaw(patient, [
      'Pauta de detección de Enfermedad Renal Crónica',
      'ENFERMEDAD RENAL CRÓNICA - Pauta de detección',
      'Pauta de deteccion',
    ])
  );
  let ercStage: ExtractedRempSignals['ercStage'] = 'no_evaluado';
  if (rawPauta) {
    if (rawPauta.includes('sin enfermedad renal') || rawPauta.includes('s/erc')) ercStage = 'sin_erc';
    else if (rawPauta.includes('etapa g1')) ercStage = 'g1';
    else if (rawPauta.includes('etapa g2')) ercStage = 'g2';
    else if (rawPauta.includes('etapa g3a')) ercStage = 'g3a';
    else if (rawPauta.includes('etapa g3b')) ercStage = 'g3b';
    else if (rawPauta.includes('etapa g4')) ercStage = 'g4';
    else if (rawPauta.includes('etapa g5')) ercStage = 'g5';
    else ercStage = 'no_evaluado';
  } else if (patient.renal && patient.renal.gStage !== 'Sin dato') {
    if (
      patient.renal.confirmationStatus === 'Enfermedad renal confirmada' ||
      patient.renal.confirmationStatus === 'Sospecha de enfermedad renal' ||
      hasDiagnosis(patient, 'ERC') ||
      ['G3a', 'G3b', 'G4', 'G5'].includes(patient.renal.gStage)
    ) {
      const mapStage: Record<string, ExtractedRempSignals['ercStage']> = {
        G1: 'g1',
        G2: 'g2',
        G3a: 'g3a',
        G3b: 'g3b',
        G4: 'g4',
        G5: 'g5',
      };
      ercStage = mapStage[patient.renal.gStage] ?? 'no_evaluado';
    } else if (patient.renal.gStage === 'G1' || patient.renal.gStage === 'G2') {
      ercStage =
        patient.renal.aStage === 'A2' || patient.renal.aStage === 'A3'
          ? (patient.renal.gStage.toLowerCase() as 'g1' | 'g2')
          : 'sin_erc';
    }
  }

  // Vitals & Labs (con validación normativa estricta de vigencia <= 365 días para REM P4)
  const vital = latestVital(patient);
  const rawPas = parseNumericCell(getCapturedRaw(patient, ['Presión Arterial Sistólica']));
  const rawPad = parseNumericCell(getCapturedRaw(patient, ['Presión Arterial Diastólica']));
  const pas = vital?.pas ?? rawPas;
  const pad = vital?.pad ?? rawPad;
  const paVigente =
    pas !== null &&
    pad !== null &&
    (vital?.measuredAt
      ? isWithin365Days(vital.measuredAt, refDateMs)
      : isWithin365Days(controlDateFallback, refDateMs));

  // IMC vigente (Manual 2026 pág. 85: última medición dentro de los últimos 12 meses)
  const rawImc = parseNumericCell(getCapturedRaw(patient, ['IMC']));
  const imc = vital?.bmi ?? rawImc;
  const imcVigente =
    imc !== null &&
    (vital?.measuredAt
      ? isWithin365Days(vital.measuredAt, refDateMs)
      : isWithin365Days(controlDateFallback, refDateMs));

  const hbaLab = latestLab(patient, 'HbA1c');
  const rawHba = parseNumericCell(getCapturedRaw(patient, ['Resultado-Hemoglobina-Glicosilada', 'HbA1c']));
  const hba1c = hbaLab?.valueNumeric ?? rawHba;
  const hba1cVigente =
    hba1c !== null &&
    (hbaLab?.sampledAt
      ? isWithin365Days(hbaLab.sampledAt, refDateMs)
      : isWithin365Days(controlDateFallback, refDateMs));

  const ldlLab = latestLab(patient, 'LDL');
  const rawLdl = parseNumericCell(getCapturedRaw(patient, ['Colesterol LDL (mg/dl)', 'LDL']));
  const ldl = ldlLab?.valueNumeric ?? rawLdl;
  const ldlVigente =
    ldl !== null &&
    (ldlLab?.sampledAt
      ? isWithin365Days(ldlLab.sampledAt, refDateMs)
      : isWithin365Days(controlDateFallback, refDateMs));

  const vfgLab = latestLab(patient, 'VFGe');
  const rawVfg = getCapturedRaw(patient, ['Velocidad de Filtración Glomerular (VFG)', 'VFG']);
  const vfgTieneValor =
    (vfgLab !== undefined && vfgLab.valueNumeric !== null) ||
    (rawVfg !== null && String(rawVfg).trim() !== '');

  const racLab = latestLab(patient, 'RAC');
  const rawFechaRac = getCapturedRaw(patient, ['Fecha Último RAC']);
  const racVigente =
    isWithin365Days(rawFechaRac ? String(rawFechaRac) : null, refDateMs) ||
    (racLab !== undefined && isWithin365Days(racLab.sampledAt, refDateMs));

  const vfgVigente =
    vfgTieneValor &&
    (vfgLab?.sampledAt
      ? isWithin365Days(vfgLab.sampledAt, refDateMs)
      : isWithin365Days(controlDateFallback, refDateMs));

  // Diagnoses & Complications (con separación DM1 E10 vs DM2 E11 y captura completa de Otras ECV 2026)
  const { codes: diagCodes, labels: diagLabels } = collectDiagnosticCodesAndLabels(patient);
  const hasE10 =
    Boolean(patient.isType1Diabetes) ||
    diagCodes.some((c) => c.startsWith('E10')) ||
    diagLabels.some((l) => l.includes('diabetes mellitus tipo 1') || l.includes('dm1'));
  const hasE11 =
    diagCodes.some((c) => c.startsWith('E11')) ||
    diagLabels.some((l) => l.includes('diabetes mellitus tipo 2') || l.includes('dm2'));
  const isPureDm1 = hasE10 && !hasE11;

  const rawDiab = normalizeText(getCapturedRaw(patient, ['Diabetes']));
  const hasAnyDiab = rawDiab === 'diabetes' || rawDiab === 'si' || hasDiagnosis(patient, 'DM2');
  // Manual REM-P 2026 especifica Diabetes Mellitus tipo 2 (DM2) en todas las filas de diabetes
  const diab = hasAnyDiab && !isPureDm1;

  const rawHip = normalizeText(getCapturedRaw(patient, ['Hipertensión']));
  const hip = rawHip === 'hipertension' || rawHip === 'si' || hasDiagnosis(patient, 'HTA');

  const rawDisli = normalizeText(getCapturedRaw(patient, ['Dislipidemia']));
  const disli = rawDisli === 'dislipidemia' || rawDisli === 'si' || hasDiagnosis(patient, 'Dislipidemia');

  const rawTab = normalizeText(getCapturedRaw(patient, ['Tabaquismo']));
  const taba =
    Boolean(patient.smoking) ||
    rawTab === 'tabaquismo' ||
    rawTab === 'si' ||
    (patient.cvRisk?.factorsConsidered || []).some((f) => normalizeText(f).includes('tabaquismo'));

  // Actividad física Salud Cardiovascular (Manual REM-P 2026 págs. 85 y 89):
  // SOLO personas que asisten a talleres de actividad física del centro de salud en últimos 12 meses.
  // NUNCA inferir desde columna Sedentarismo vacía.
  const rawActFisica = getCapturedRaw(patient, [
    'Personas en actividad física salud cardiovascular',
    'Actividad Física Salud Cardiovascular',
    'Taller de Actividad Física',
    'Taller Actividad Física',
    'Asiste a taller de actividad física',
  ]);
  const hasActFisicaEncounter12m = (patient.encounters || []).some((enc) => {
    if (!isWithin365Days(enc.encounterDate, refDateMs)) return false;
    const txt = normalizeText(`${enc.encounterType} ${enc.summary}`);
    return (
      txt.includes('taller de actividad fisica') ||
      txt.includes('taller actividad fisica') ||
      txt.includes('actividad fisica salud cardiovascular') ||
      txt.includes('prescripcion de ejercicio')
    );
  });
  const actividadFisicaTaller12m =
    (isCapturedTruthy(rawActFisica) && controlVigente365) || hasActFisicaEncounter12m;

  const rawIam = normalizeText(getCapturedRaw(patient, ['Antecedentes de Infarto (IAM)']));
  const iam =
    rawIam === 'antecedentes de infarto (iam)' ||
    rawIam === 'si' ||
    hasDiagnosis(patient, 'IAM') ||
    diagCodes.some((c) => c.startsWith('I21') || c.startsWith('I22') || c.startsWith('I25.2'));

  const rawAcvIsq = normalizeText(getCapturedRaw(patient, ['Accidente Cerebro Vascular Isquémico']));
  const rawAcvHem = normalizeText(getCapturedRaw(patient, ['Accidente Cerebro Vascular Hemorragico']));
  const hasAcvDiag =
    hasDiagnosis(patient, 'ACV') ||
    diagCodes.some((c) => c.startsWith('I61') || c.startsWith('I63') || c.startsWith('I64') || c.startsWith('I69'));
  const acvIsq =
    rawAcvIsq === 'accidente cerebro vascular isquemico' ||
    rawAcvIsq === 'si' ||
    diagCodes.some((c) => c.startsWith('I63')) ||
    (hasAcvDiag && rawAcvHem === '' && !diagCodes.some((c) => c.startsWith('I61')));
  const acvHem =
    rawAcvHem === 'accidente cerebro vascular hemorragico' ||
    rawAcvHem === 'si' ||
    diagCodes.some((c) => c.startsWith('I61'));

  const rawEap = normalizeText(getCapturedRaw(patient, ['Enfermedad Arterial Periférica (pulsos)']));
  const eap =
    rawEap === 'enfermedad arterial periferica (pulsos)' ||
    rawEap === 'si' ||
    hasDiagnosis(patient, 'EAP') ||
    patient.foot?.pulsesStatus === 'Ausentes' ||
    diagCodes.some((c) => c.startsWith('I70.2') || c.startsWith('I73.9'));

  const rawIc = normalizeText(getCapturedRaw(patient, ['Insuficiencia Cardíaca']));
  const ic =
    rawIc === 'insuficiencia cardiaca' ||
    rawIc === 'si' ||
    hasDiagnosis(patient, 'IC') ||
    diagCodes.some((c) => c.startsWith('I50')) ||
    diagLabels.some((l) => l.includes('insuficiencia cardiaca'));

  // Fibrilación Auricular (I48) y otras ECV vasculares (aórtica I70.0/I71, carotídea I65.2, renovascular I70.1/I15.0) — pág. 77–78
  const fa =
    diagCodes.some((c) => c.startsWith('I48')) ||
    diagLabels.some((l) => l.includes('fibrilacion auricular'));

  const otraEcvVascular =
    diagCodes.some(
      (c) =>
        c.startsWith('I70.0') ||
        c.startsWith('I70.1') ||
        c.startsWith('I71') ||
        c.startsWith('I65.2') ||
        c.startsWith('I15.0')
    ) ||
    diagLabels.some(
      (l) =>
        l.includes('aterosclerosis aort') ||
        l.includes('enfermedad aortica') ||
        l.includes('enfermedad carotidea') ||
        l.includes('estenosis carotidea') ||
        l.includes('renovascular')
    );

  const otrasEcv = eap || ic || fa || otraEcvVascular;

  const rawNefro = normalizeText(getCapturedRaw(patient, ['Nefropatía']));
  const nefro =
    rawNefro === 'nefropatia' ||
    rawNefro === 'si' ||
    hasDiagnosis(patient, 'ERC') ||
    patient.renal?.confirmationStatus === 'Enfermedad renal confirmada';

  const rawRetin = normalizeText(getCapturedRaw(patient, ['Retinopatía Diabética']));
  const retin =
    rawRetin === 'retinopatia diabetica' ||
    rawRetin === 'si' ||
    Boolean(
      patient.retinal?.retinopathyGrade &&
        !normalizeText(patient.retinal.retinopathyGrade).includes('sin retinopatia') &&
        !normalizeText(patient.retinal.retinopathyGrade).includes('normal') &&
        !normalizeText(patient.retinal.retinopathyGrade).includes('pendiente') &&
        !normalizeText(patient.retinal.retinopathyGrade).includes('no aplica')
    );

  const rawAmp = normalizeText(getCapturedRaw(patient, ['Paciente Amputado Pie Diabético']));
  const amputadoPieDiab =
    rawAmp === 'paciente amputado pie diabetico' ||
    rawAmp === 'si' ||
    Boolean(patient.foot?.amputationHistory);

  const rawDescarga = normalizeText(
    getCapturedRaw(patient, ['Ayuda técnica de descarga', 'Con ayuda técnica de descarga', 'Descarga'])
  );
  const ayudaTecnicaDescarga =
    rawDescarga === 'si' ||
    rawDescarga.includes('descarga') ||
    rawDescarga.includes('bota') ||
    rawDescarga.includes('plantilla') ||
    Boolean(
      patient.foot?.lesions.some((l) => normalizeText(l.notes).includes('descarga'))
    );

  const rawHipog = normalizeText(getCapturedRaw(patient, ['Hipoglicemia (3 Episodios en 1 año)']));
  const hipoglicemia3Ep = rawHipog === 'si';

  // Medications & HEARTS
  const rawEstat = normalizeText(getCapturedRaw(patient, ['Estatina']));
  const estatina =
    rawEstat === 'estatina' ||
    rawEstat === 'si' ||
    hasMedMatching(patient, ['atorvastatina', 'rosuvastatina', 'simvastatina', 'pravastatina', 'lovastatina', 'estatina']);

  const rawInsu = normalizeText(getCapturedRaw(patient, ['Insulina']));
  const insulina =
    rawInsu === 'insulina' ||
    rawInsu === 'si' ||
    hasMedMatching(patient, ['insulina', 'nph', 'glargina', 'cristalina', 'detemir', 'aspart', 'lispro']);

  // Antiagregantes plaquetarios (AAS u otro antiagregante: clopidogrel, ticagrelor, prasugrel — pág. 80)
  const rawAas = normalizeText(getCapturedRaw(patient, ['Ácido Acetilsalicílico']));
  const antiagregante =
    rawAas === 'acido acetilsalicilico' ||
    rawAas === 'si' ||
    hasMedMatching(patient, [
      'acido acetilsalicilico',
      'aspirina',
      'aas',
      'cardioaspirina',
      'clopidogrel',
      'ticagrelor',
      'prasugrel',
    ]);

  const rawEnal = normalizeText(getCapturedRaw(patient, ['Enalapril, Losartán']));
  const iecaAra2 =
    rawEnal.includes('enalapril') ||
    rawEnal.includes('losartan') ||
    rawEnal === 'si' ||
    hasMedMatching(patient, ['enalapril', 'losartan', 'valsartan', 'telmisartan', 'ramipril', 'captopril', 'olmesartan', 'candesartan', 'irbesartan']);

  const rawHearts = normalizeText(getCapturedRaw(patient, ['Usando Protocolo Hearts.', 'Usando Protocolo Hearts']));
  const protocoloHearts =
    rawHearts === 'si' ||
    patient.medications.some((m) => !m.endedAt && Boolean(m.heartsStep));

  // Screenings: Fondo de Ojo (12m general, o 24m si tamizaje negativo per pág. 82), ECG, Podología, Pie Diabético
  const rawFondo = normalizeText(getCapturedRaw(patient, ['Vigencia Fondo de Ojo']));
  const retinalText = normalizeText(`${patient.retinal?.retinopathyGrade || ''} ${patient.retinal?.result || ''}`);
  const retinalNegative =
    Boolean(retinalText) &&
    (retinalText.includes('sin retinopatia') || retinalText.includes('normal')) &&
    !retin;
  const fondoOjoVigente =
    rawFondo === '1. vigente' ||
    rawFondo === 'vigente' ||
    (patient.retinal !== null &&
      (patient.retinal.gesStatus === 'Vigente' ||
        isWithin365Days(patient.retinal.examDate, refDateMs) ||
        (retinalNegative && isWithinDays(patient.retinal.examDate, refDateMs, 730))));

  const rawEcgEstado = normalizeText(getCapturedRaw(patient, ['ECGESTADO']));
  const rawEcgFecha = getCapturedRaw(patient, ['Fecha Último Electrocardiograma']);
  const ecgVigente =
    rawEcgEstado === 'vigente' ||
    isWithin365Days(rawEcgFecha ? String(rawEcgFecha) : null, refDateMs) ||
    isWithin365Days(patient.ecgLastAt, refDateMs);

  const rawPod = normalizeText(getCapturedRaw(patient, ['PODOLOGA']));
  const podologiaVigente =
    rawPod === 'vigente' ||
    isWithin365Days(patient.foot?.podologyDate, refDateMs);

  const rawRp = normalizeText(
    getCapturedRaw(patient, ['Estimación del Riesgo de Ulceración del Pie en personas con Diabetes'])
  );
  let riesgoPieVigente: ExtractedRempSignals['riesgoPieVigente'] = '';
  if (rawRp.includes('0. riesgo bajo') || rawRp === 'bajo') riesgoPieVigente = 'bajo';
  else if (rawRp.includes('1. riesgo moderado') || rawRp === 'moderado') riesgoPieVigente = 'moderado';
  else if (rawRp.includes('2. riesgo alto') || rawRp === 'alto') riesgoPieVigente = 'alto';
  else if (rawRp.includes('3. riesgo maximo') || rawRp.includes('maximo')) riesgoPieVigente = 'maximo';
  else if (patient.foot && (!patient.foot.assessedAt || isWithin365Days(patient.foot.assessedAt, refDateMs))) {
    if (patient.foot.riskCategory === 'Bajo') riesgoPieVigente = 'bajo';
    else if (patient.foot.riskCategory === 'Moderado') riesgoPieVigente = 'moderado';
    else if (patient.foot.riskCategory === 'Alto') riesgoPieVigente = 'alto';
    else if (patient.foot.riskCategory === 'Máximo / Pie ulcerado') riesgoPieVigente = 'maximo';
  }

  // Subgrupo última columna Sección A (pág. 78): DM2 + HTA con Pauta de detección de ERC aplicada
  const dmHtaPautaErc = diab && hip && ercStage !== 'no_evaluado';

  return {
    idUsuario: normalizeUniqueId(patient),
    edad,
    sexo,
    ageBandIndex,
    isMigrant,
    isIndigenousEffective,
    hadMigrantIndigenousOverlap,
    isAbandoned11m29d,
    isPureDm1,
    rcv,
    ercStage,
    pas,
    pad,
    paVigente,
    hba1c,
    hba1cVigente,
    ldl,
    ldlVigente,
    controlVigente365,
    imc,
    imcVigente,
    diab,
    hip,
    disli,
    taba,
    actividadFisicaTaller12m,
    iam,
    acvIsq,
    acvHem,
    eap,
    ic,
    fa,
    otraEcvVascular,
    otrasEcv,
    nefro,
    retin,
    amputadoPieDiab,
    ayudaTecnicaDescarga,
    hipoglicemia3Ep,
    estatina,
    insulina,
    antiagregante,
    iecaAra2,
    protocoloHearts,
    racVigente,
    vfgVigente,
    fondoOjoVigente,
    ecgVigente,
    podologiaVigente,
    riesgoPieVigente,
    dmHtaPautaErc,
  };
}

interface RowAccumulator {
  excelRow: number;
  section: RempSectionId;
  sectionTitle: string;
  groupLabel: string;
  code: string;
  label: string;
  ruleSummary: string;
  deduplicatedByPerson?: boolean;
  isAuditHighlighted?: boolean;
  isSupplemental2026Row?: boolean;
  sourceKind: 'PACIENTE' | 'PROCEDIMIENTOS' | 'COMPUESTA';
  note?: string;
  totals: [number, number, number];
  matrix: number[];
  indigenous: [number, number];
  migrants: [number, number];
  dmHtaPautaErcCount: number;
  totalPatients: Patient[];
  malePatients: Patient[];
  femalePatients: Patient[];
  matrixPatients: Patient[][];
  indigenousPatients: [Patient[], Patient[]];
  migrantsPatients: [Patient[], Patient[]];
  dmHtaPautaErcPatients: Patient[];
  seenIds?: Set<string>;
}

function createAccumulator(
  meta: Pick<
    RowAccumulator,
    | 'excelRow'
    | 'section'
    | 'sectionTitle'
    | 'groupLabel'
    | 'code'
    | 'label'
    | 'ruleSummary'
    | 'deduplicatedByPerson'
    | 'isAuditHighlighted'
    | 'isSupplemental2026Row'
    | 'sourceKind'
    | 'note'
  >
): RowAccumulator {
  return {
    ...meta,
    totals: [0, 0, 0],
    matrix: Array(REMP_MATRIX_COLS).fill(0),
    indigenous: [0, 0],
    migrants: [0, 0],
    dmHtaPautaErcCount: 0,
    totalPatients: [],
    malePatients: [],
    femalePatients: [],
    matrixPatients: Array.from({ length: REMP_MATRIX_COLS }, () => []),
    indigenousPatients: [[], []],
    migrantsPatients: [[], []],
    dmHtaPautaErcPatients: [],
    seenIds: meta.deduplicatedByPerson ? new Set<string>() : undefined,
  };
}

function addPatientToRow(acc: RowAccumulator, patient: Patient, sig: ExtractedRempSignals) {
  if (acc.seenIds) {
    if (!sig.idUsuario || acc.seenIds.has(sig.idUsuario)) return;
    acc.seenIds.add(sig.idUsuario);
  }
  acc.totals[0]++;
  acc.totalPatients.push(patient);
  const sexIdx = sig.sexo === 'M' ? 0 : 1;
  if (sig.sexo === 'M') {
    acc.totals[1]++;
    acc.malePatients.push(patient);
  } else {
    acc.totals[2]++;
    acc.femalePatients.push(patient);
  }
  if (sig.ageBandIndex >= 0) {
    const colIdx = sig.sexo === 'M' ? sig.ageBandIndex * 2 : sig.ageBandIndex * 2 + 1;
    acc.matrix[colIdx]++;
    acc.matrixPatients[colIdx].push(patient);
  }
  if (sig.isIndigenousEffective) {
    acc.indigenous[sexIdx]++;
    acc.indigenousPatients[sexIdx].push(patient);
  }
  if (sig.isMigrant) {
    acc.migrants[sexIdx]++;
    acc.migrantsPatients[sexIdx].push(patient);
  }
  if (acc.section === 'SECCION_A' && sig.dmHtaPautaErc) {
    acc.dmHtaPautaErcCount++;
    acc.dmHtaPautaErcPatients.push(patient);
  }
}

function addSyntheticProcedureCount(
  acc: RowAccumulator,
  sexo: 'M' | 'F' | '',
  edad: number,
  dedupKey?: string
) {
  if (acc.seenIds && dedupKey) {
    if (acc.seenIds.has(dedupKey)) return;
    acc.seenIds.add(dedupKey);
  }
  acc.totals[0]++;
  if (sexo === 'M') acc.totals[1]++;
  else if (sexo === 'F') acc.totals[2]++;
  const fi = REMP_AGE_RANGES.findIndex((g) => edad >= g.min && edad <= g.max);
  if (fi >= 0) {
    const colIdx = sexo === 'M' ? fi * 2 : fi * 2 + 1;
    acc.matrix[colIdx]++;
  }
}

/**
 * Computes the official DEIS REM P4 2026 coordinate matrix (rows 12..96 + supplemental 2026 row 73b,
 * cols C..AG + equity cols AH..AL), strictly aligned with Manual REM-P 2026 Versión 1.1 (págs. 76–90).
 */
export function computeRempOfficialMatrix(
  patients: Patient[],
  cutDateIso?: string,
  proceduresRows: RempProcedureRecord[] = []
): RempMatrixResult {
  const cutDate =
    cutDateIso && /^\d{4}-\d{2}-\d{2}$/.test(cutDateIso)
      ? cutDateIso
      : new Date().toISOString().slice(0, 10);
  const refDateMs = new Date(`${cutDate}T23:59:59Z`).getTime();

  const activeCandidates = patients.filter((p) => p.programStatus === 'Activo');

  const rowMap = new Map<number, RowAccumulator>();
  const reg = (
    excelRow: number,
    section: RempSectionId,
    sectionTitle: string,
    groupLabel: string,
    label: string,
    ruleSummary: string,
    opts?: {
      code?: string;
      deduplicatedByPerson?: boolean;
      isAuditHighlighted?: boolean;
      isSupplemental2026Row?: boolean;
      sourceKind?: 'PACIENTE' | 'PROCEDIMIENTOS' | 'COMPUESTA';
      note?: string;
    }
  ): RowAccumulator => {
    const acc = createAccumulator({
      excelRow,
      section,
      sectionTitle,
      groupLabel,
      code: opts?.code ?? `F${excelRow}`,
      label,
      ruleSummary,
      deduplicatedByPerson: opts?.deduplicatedByPerson,
      isAuditHighlighted: opts?.isAuditHighlighted,
      isSupplemental2026Row: opts?.isSupplemental2026Row,
      sourceKind: opts?.sourceKind ?? 'PACIENTE',
      note: opts?.note,
    });
    rowMap.set(excelRow, acc);
    return acc;
  };

  const SEC_A = 'SECCIÓN A: PROGRAMA SALUD CARDIOVASCULAR (PSCV)';
  const SEC_B = 'SECCIÓN B: METAS DE COMPENSACIÓN';
  const SEC_DM = 'PERSONAS CON DIABETES EN PSCV';
  const SEC_HTA = 'PERSONAS CON HIPERTENSIÓN EN PSCV';
  const SEC_ALL = 'TODAS LAS PERSONAS EN PSCV';

  // --- SECCIÓN A (Filas 12–23) ---
  const r12 = reg(12, 'SECCION_A', SEC_A, '', 'NÚMERO DE PERSONAS EN PSCV', 'Población bajo control activa (excluye abandono > 11m 29d desde última citación)');
  const G_RCV = 'Clasificación del Riesgo Cardiovascular';
  const r13 = reg(13, 'SECCION_A', SEC_A, G_RCV, 'Bajo', 'Riesgo Cardiovascular = Bajo');
  const r14 = reg(14, 'SECCION_A', SEC_A, G_RCV, 'Moderado', 'Riesgo Cardiovascular = Moderado');
  const r15 = reg(15, 'SECCION_A', SEC_A, G_RCV, 'Alto', 'Riesgo Cardiovascular = Alto (incluye Muy Alto)');

  const G_PAT = 'Personas bajo control según patología y factores de riesgo (existencia)';
  const r16 = reg(16, 'SECCION_A', SEC_A, G_PAT, 'Hipertensión Arterial', 'Diagnóstico activo Hipertensión Arterial');
  const r17 = reg(17, 'SECCION_A', SEC_A, G_PAT, 'Diabetes Mellitus tipo 2', 'Diagnóstico activo DM2 (excluye DM1 E10 pura según Manual 2026)');
  const r18 = reg(18, 'SECCION_A', SEC_A, G_PAT, 'Dislipidemia', 'Diagnóstico activo Dislipidemia');
  const r19 = reg(19, 'SECCION_A', SEC_A, G_PAT, 'Tabaquismo ≥ 55 años', 'Edad ≥ 55 años y Tabaquismo activo');
  const r20 = reg(20, 'SECCION_A', SEC_A, G_PAT, 'Antecedentes de Infarto Agudo al Miocardio (IAM)', 'Antecedentes de Infarto (IAM)');
  const r21 = reg(21, 'SECCION_A', SEC_A, G_PAT, 'Antecedentes de Ataque Cerebro Vascular (ACV)', 'ACV Isquémico o ACV Hemorrágico');
  const r22 = reg(
    22,
    'SECCION_A',
    SEC_A,
    G_PAT,
    'Antecedentes de otras Enfermedades Cardiovasculares ECV (excepto IAM y ACV)',
    'EAP, Insuficiencia Cardíaca, Fibrilación Auricular (I48), enfermedad aórtica, carotídea o renovascular'
  );
  const r23 = reg(23, 'SECCION_A', SEC_A, G_PAT, 'Enfermedad renal crónica (etapas 1 a 5)', 'Pauta ERC en Etapas G1 a G5');

  // --- SECCIÓN B: METAS DE COMPENSACIÓN (Filas 28–42) ---
  const G_HTA_B = 'Personas Bajo Control por Hipertensión';
  const r28 = reg(28, 'SECCION_B', SEC_B, G_HTA_B, 'PA < 140/90 mmHg', 'HTA + PA vigente ≤ 12m (<140/90) + Edad < 80');
  const r29 = reg(29, 'SECCION_B', SEC_B, G_HTA_B, 'PA < 150/90 mmHg', 'HTA + PA vigente ≤ 12m (<150/90) + Edad ≥ 80');

  const G_DM_B = 'Personas Bajo Control por Diabetes Mellitus';
  const r30 = reg(30, 'SECCION_B', SEC_B, G_DM_B, 'HbA1C < 7%', 'DM2 + HbA1c vigente ≤ 12m (< 7.0%) + Edad < 80');
  const r31 = reg(31, 'SECCION_B', SEC_B, G_DM_B, 'HbA1C < 8%', 'DM2 + HbA1c vigente ≤ 12m (< 8.0%) + Edad ≥ 80');
  const r32 = reg(32, 'SECCION_B', SEC_B, G_DM_B, 'HbA1C < 7% - PA < 140/90mmHg y Colesterol LDL < 70 mg/dl', 'DM2 + HbA1c < 7 + PA < 140/90 + LDL < 70 (todos ≤ 12m)');

  const r33 = reg(33, 'SECCION_B', SEC_B, 'Personas con RCV alto', 'Colesterol LDL < 70 mg/dL', 'RCV Alto + LDL vigente ≤ 12m (< 70 mg/dL, personas únicas)', {
    deduplicatedByPerson: true,
    isAuditHighlighted: true,
  });

  const G_ECV = 'Personas bajo control con antecedentes enfermedad cardiovascular (ECV), excepto IAM y ACV';
  const r34 = reg(
    34,
    'SECCION_B',
    SEC_B,
    G_ECV,
    'En tratamiento con Antiagregantes plaquetarios',
    'Otras ECV (EAP/IC/FA/carotídea/aórtica) sin IAM ni ACV + AAS/antiagregante, personas únicas',
    { deduplicatedByPerson: true, isAuditHighlighted: true }
  );
  const r35 = reg(
    35,
    'SECCION_B',
    SEC_B,
    G_ECV,
    'En tratamiento con Estatina',
    'Otras ECV (EAP/IC/FA/carotídea/aórtica) sin IAM ni ACV + Estatina, personas únicas',
    { deduplicatedByPerson: true, isAuditHighlighted: true }
  );
  const r36 = reg(
    36,
    'SECCION_B',
    SEC_B,
    G_ECV,
    'Fumador actual',
    'Otras ECV (EAP/IC/FA/carotídea/aórtica) sin IAM ni ACV + Tabaquismo actual, personas únicas',
    { deduplicatedByPerson: true }
  );

  const G_IAM = 'Personas bajo control con antecedentes de Infarto agudo al miocardio (IAM)';
  const r37 = reg(37, 'SECCION_B', SEC_B, G_IAM, 'En tratamiento con Antiagregantes plaquetarios', 'IAM + AAS u otro antiagregante (incluye comorbilidad con ACV)');
  const r38 = reg(38, 'SECCION_B', SEC_B, G_IAM, 'En tratamiento con Estatina', 'IAM + Estatina (incluye comorbilidad con ACV)');
  const r39 = reg(39, 'SECCION_B', SEC_B, G_IAM, 'Fumador actual', 'IAM + Tabaquismo actual (incluye comorbilidad con ACV)');

  const G_ACV = 'Personas bajo control con antecedentes de Ataque Cerebrovascular (ACV)';
  const r40 = reg(40, 'SECCION_B', SEC_B, G_ACV, 'En tratamiento con Antiagregantes plaquetarios', 'ACV Isq/Hem + AAS u otro antiagregante (incluye comorbilidad con IAM)');
  const r41 = reg(41, 'SECCION_B', SEC_B, G_ACV, 'En tratamiento con Estatina', 'ACV Isq/Hem + Estatina (incluye comorbilidad con IAM)');
  const r42 = reg(42, 'SECCION_B', SEC_B, G_ACV, 'Fumador actual', 'ACV Isq/Hem + Tabaquismo actual (incluye comorbilidad con IAM)');

  // --- SECCIÓN C: PERSONAS CON DIABETES EN PSCV (Row 47 header, data Filas 48–73 + 73b) ---
  const r48 = reg(48, 'DIABETES', SEC_DM, '', 'Con razón albúmina creatinina (RAC), vigente', 'DM2 + RAC ≤ 12 meses (prevalece Diabetes si coexiste HTA, pág. 88)');
  const r49 = reg(49, 'DIABETES', SEC_DM, '', 'Con velocidad de filtración glomerular estimada (VFG), vigente', 'DM2 + VFGe vigente ≤ 12 meses');
  const r50 = reg(50, 'DIABETES', SEC_DM, '', 'Con velocidad de filtración glomerular estimada (VFGE) y con razón albúmina creatinina (RAC) vigente', 'DM2 + RAC vigente y VFGe vigente ≤ 12 meses');
  const r51 = reg(51, 'DIABETES', SEC_DM, '', 'Con fondo de ojo / tamizaje retinopatía vigente', 'DM2 + Fondo de Ojo ≤ 12m (o tamizaje negativo ≤ 24m según Manual 2026 pág. 82)');
  const r52 = reg(52, 'DIABETES', SEC_DM, '', 'Con atención podológica vigente', 'DM2 + Atención podológica ≤ 12 meses');
  const r53 = reg(53, 'DIABETES', SEC_DM, '', 'Con ECG vigente', 'DM2 + Electrocardiograma ≤ 12 meses');
  const r54 = reg(54, 'DIABETES', SEC_DM, '', 'En tratamiento con insulina', 'DM2 + Uso de Insulina');
  const r55 = reg(55, 'DIABETES', SEC_DM, '', 'En tratamiento con insulina que logra meta con HBA1C según edad', 'DM2 + Insulina + HbA1c vigente (<7% <80a o <8% ≥80a)');
  const r56 = reg(56, 'DIABETES', SEC_DM, '', 'Con HBA1C >= 9 %', 'DM2 + HbA1c vigente ≤ 12 meses ≥ 9.0%');
  const r57 = reg(57, 'DIABETES', SEC_DM, '', 'Fumador actual', 'DM2 + Tabaquismo diario u ocasional');
  const r58 = reg(58, 'DIABETES', SEC_DM, '', 'Con ERC (todas las etapas) y en tratamiento con IECA o ARA II', 'DM2 + ERC G1–G5 + IECA o ARA-II');
  const r59 = reg(59, 'DIABETES', SEC_DM, '', 'Con un examen de colesterol LDL vigente', 'DM2 + Colesterol LDL numérico vigente ≤ 12 meses');
  const r60 = reg(60, 'DIABETES', SEC_DM, '', 'Con hipoglicemias recurrentes', 'DM2 + Hipoglicemia severa/recurrente (Nivel 3 o ≥2 Nivel 2 / columna Tarjetero)');

  const G_PIE = 'Con *evaluación vigente del pie según pauta de estimación del riesgo de ulceración en personas con diabetes';
  const r61 = reg(61, 'DIABETES', SEC_DM, G_PIE, 'Riesgo bajo', 'DM2 + Evaluación pie vigente ≤ 12m: Riesgo Bajo');
  const r62 = reg(62, 'DIABETES', SEC_DM, G_PIE, 'Riesgo moderado', 'DM2 + Evaluación pie vigente ≤ 12m: Riesgo Moderado');
  const r63 = reg(63, 'DIABETES', SEC_DM, G_PIE, 'Riesgo alto', 'DM2 + Evaluación pie vigente ≤ 12m: Riesgo Alto');
  const r64 = reg(64, 'DIABETES', SEC_DM, G_PIE, 'Riesgo máximo', 'DM2 + Evaluación pie vigente ≤ 12m: Riesgo Máximo');

  const G_ULC = 'Con úlceras activas de pie diabético tratadas con curación';
  const r65 = reg(
    65,
    'DIABETES',
    SEC_DM,
    G_ULC,
    'Curación Convencional',
    'Personas únicas DM2 con curación simple de úlcera pie diabético ≤ 12m (Enfermería / PROCEDIMIENTOS)',
    { sourceKind: 'PROCEDIMIENTOS', deduplicatedByPerson: true }
  );
  const r66 = reg(
    66,
    'DIABETES',
    SEC_DM,
    G_ULC,
    'Curación Avanzada',
    'Personas únicas DM2 con curación compleja/avanzada de úlcera pie diabético ≤ 12m (Enfermería / PROCEDIMIENTOS)',
    { sourceKind: 'PROCEDIMIENTOS', deduplicatedByPerson: true }
  );
  const r67 = reg(
    67,
    'DIABETES',
    SEC_DM,
    G_ULC,
    'Con ayuda técnica de descarga',
    'Personas únicas DM2 con úlcera activa + ayuda técnica de descarga ≤ 12m',
    { deduplicatedByPerson: true }
  );

  const r68 = reg(68, 'DIABETES', SEC_DM, '', 'Con amputación por pie diabético', 'DM2 + Antecedente de amputación no traumática por pie diabético');
  const r69 = reg(69, 'DIABETES', SEC_DM, '', 'Con diagnóstico asociado de hipertensión arterial', 'DM2 + Hipertensión Arterial');
  const r70 = reg(70, 'DIABETES', SEC_DM, '', 'Con diagnóstico de enfermedad renal crónica', 'DM2 + Enfermedad Renal Crónica (Etapas G1 a G5, pág. 84)');
  const r71 = reg(71, 'DIABETES', SEC_DM, '', 'Antecedente de ataque cerebro vascular', 'DM2 + (ACV Isquémico o ACV Hemorrágico)');
  const r72 = reg(72, 'DIABETES', SEC_DM, '', 'Antecedentes de infarto agudo al miocardio', 'DM2 + Antecedente de Infarto (IAM)');
  const r73 = reg(73, 'DIABETES', SEC_DM, '', 'Retinopatía diabética', 'DM2 + Retinopatía Diabética');
  // Nueva variable oficial Manual REM-P 2026 v1.1 (pág. 84): DM2 + Insuficiencia Cardíaca
  // Usa fila suplementaria 98 en Excel standalone para no desplazar coordenadas 74–96 de plantillas previas.
  const r73b = reg(
    98,
    'DIABETES',
    SEC_DM,
    '',
    'Personas con Insuficiencia Cardíaca (Manual 2026)',
    'DM2 + Diagnóstico concomitante de Insuficiencia Cardíaca (Manual REM-P 2026 v1.1 pág. 84)',
    { code: 'F73b', isSupplemental2026Row: true }
  );

  // --- SECCIÓN C: PERSONAS CON HIPERTENSIÓN EN PSCV (Row 74 header, data Filas 75–80) ---
  const r75 = reg(
    75,
    'HIPERTENSION',
    SEC_HTA,
    '',
    'Con razón albúmina creatinina (RAC), vigente',
    'HTA (sin DM2, prevalece Diabetes según pág. 88) + RAC vigente ≤ 12 meses'
  );
  const r76 = reg(76, 'HIPERTENSION', SEC_HTA, '', 'Con velocidad de filtración glomerular estimada (VFGE) vigente', 'HTA + VFGe vigente ≤ 12 meses');
  const r77 = reg(
    77,
    'HIPERTENSION',
    SEC_HTA,
    '',
    'Con velocidad de filtración glomerular estimada (VFGE) y con razón albúmina creatinina (RAC) vigente',
    'HTA (sin DM2 en RAC según pág. 88) + RAC vigente y VFGe vigente ≤ 12 meses'
  );
  const r78 = reg(78, 'HIPERTENSION', SEC_HTA, '', 'Con presión arterial igual o mayor 160/100 MMHG', 'HTA + PA vigente ≤ 12m (PAS ≥ 160 o PAD ≥ 100)');
  const r79 = reg(79, 'HIPERTENSION', SEC_HTA, '', 'Con diagnóstico de enfermedad renal crónica', 'HTA + ERC Etapas G1 a G5');
  const r80 = reg(80, 'HIPERTENSION', SEC_HTA, '', 'Protocolo Hearts', 'HTA + Usando Protocolo HEARTS = Sí');

  // --- SECCIÓN C: TODAS LAS PERSONAS EN PSCV (Row 81 header, data Filas 82–96) ---
  const r82 = reg(82, 'TODAS_PSCV', SEC_ALL, '', 'Sobrepeso: IMC entre 25 y 29.9 <65 años', 'IMC vigente ≤ 12m (25.0 a <30.0) + Edad < 65');
  const r83 = reg(83, 'TODAS_PSCV', SEC_ALL, '', 'Sobrepeso: IMC entre 28 y 31.9 >65 años', 'IMC vigente ≤ 12m (28.0 a <32.0) + Edad ≥ 65');
  const r84 = reg(84, 'TODAS_PSCV', SEC_ALL, '', 'Obesidad: IMC igual o Mayor a 30KG/M2 <65 años', 'IMC vigente ≤ 12m (≥ 30.0) + Edad < 65');
  const r85 = reg(85, 'TODAS_PSCV', SEC_ALL, '', 'Obesidad: IMC igual o Mayor a 32KG/M2 >65 años', 'IMC vigente ≤ 12m (≥ 32.0) + Edad ≥ 65');
  const r86 = reg(
    86,
    'TODAS_PSCV',
    SEC_ALL,
    '',
    'Personas en actividad física salud cardiovascular',
    'Asistencia documentada a talleres de actividad física del centro de salud ≤ 12m (pág. 85/89)'
  );
  const r87 = reg(87, 'TODAS_PSCV', SEC_ALL, '', 'Fumador actual', 'Tabaquismo activo (total cohorte PSCV)');

  const G_ERC = 'Enfermedad Renal Crónica (ERC)';
  const r88 = reg(88, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Sin enfermedad renal (S/ERC)', 'Pauta ERC = Sin Enfermedad Renal (S/ERC)');
  const r89 = reg(89, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G1', 'Pauta ERC Etapa G1');
  const r90 = reg(90, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G2', 'Pauta ERC Etapa G2');
  const r91 = reg(91, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G3a', 'Pauta ERC Etapa G3a');
  const r92 = reg(92, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G3b', 'Pauta ERC Etapa G3b');
  const r93 = reg(93, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G4', 'Pauta ERC Etapa G4');
  const r94 = reg(94, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G5', 'Pauta ERC Etapa G5');
  const r95 = reg(95, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Desconoce si tiene ERC', 'Pauta ERC vacía o sin exámenes vigentes');
  const r96 = reg(96, 'TODAS_PSCV', SEC_ALL, G_ERC, 'TOTAL', 'Suma de clasificación ERC (Filas 88 a 95) — debe igualar F12 (R.3)', {
    sourceKind: 'COMPUESTA',
  });

  // Evaluate active patients (excluding abandoned > 11m 29d from last scheduled citation per pág. 77)
  let activeEvaluatedCount = 0;
  let expiredControlOver365Count = 0;
  let abandonedOver11m29dCount = 0;
  let dm1ExcludedFromDm2Count = 0;
  let unclassifiedRcvCount = 0;
  let migrantIndigenousOverlapCount = 0;
  let htaUnder20Count = 0;
  let autoProceduresFromEnfermeriaCount = 0;

  for (const patient of activeCandidates) {
    const s = extractPatientRempSignals(patient, refDateMs);

    if (s.isAbandoned11m29d) {
      abandonedOver11m29dCount++;
      expiredControlOver365Count++;
      continue; // Manual REM-P 2026 pág. 77: > 11 meses 29 días desde última citación deja condición de "población en control"
    }

    activeEvaluatedCount++;
    if (!s.controlVigente365) expiredControlOver365Count++;
    if (s.isPureDm1) dm1ExcludedFromDm2Count++;
    if (!s.rcv) unclassifiedRcvCount++;
    if (s.hadMigrantIndigenousOverlap) migrantIndigenousOverlapCount++;
    if (s.hip && s.edad < 20) htaUnder20Count++;

    const pa140 = s.paVigente && s.pas !== null && s.pad !== null && s.pas < 140 && s.pad < 90;
    const pa150 = s.paVigente && s.pas !== null && s.pad !== null && s.pas < 150 && s.pad < 90;
    const hba7 = s.hba1cVigente && s.hba1c !== null && s.hba1c < 7;
    const hba8 = s.hba1cVigente && s.hba1c !== null && s.hba1c < 8;
    const hbaMetaPorEdad = (s.edad < 80 && hba7) || (s.edad >= 80 && hba8);
    const ldlUnder70 = s.ldlVigente && s.ldl !== null && s.ldl < 70;
    const tieneErcG1G5 = ['g1', 'g2', 'g3a', 'g3b', 'g4', 'g5'].includes(s.ercStage);

    // Sección A
    addPatientToRow(r12, patient, s);
    if (s.rcv === 'bajo') addPatientToRow(r13, patient, s);
    if (s.rcv === 'moderado') addPatientToRow(r14, patient, s);
    if (s.rcv === 'alto') addPatientToRow(r15, patient, s);
    if (s.hip) addPatientToRow(r16, patient, s);
    if (s.diab) addPatientToRow(r17, patient, s);
    if (s.disli) addPatientToRow(r18, patient, s);
    if (s.edad >= 55 && s.taba) addPatientToRow(r19, patient, s);
    if (s.iam) addPatientToRow(r20, patient, s);
    if (s.acvIsq || s.acvHem) addPatientToRow(r21, patient, s);
    if (s.otrasEcv) addPatientToRow(r22, patient, s);
    if (tieneErcG1G5) addPatientToRow(r23, patient, s);

    // Sección B
    if (s.hip && pa140 && s.edad < 80) addPatientToRow(r28, patient, s);
    if (s.hip && pa150 && s.edad >= 80) addPatientToRow(r29, patient, s);
    if (s.diab && hba7 && s.edad < 80) addPatientToRow(r30, patient, s);
    if (s.diab && hba8 && s.edad >= 80) addPatientToRow(r31, patient, s);
    if (s.diab && hba7 && pa140 && ldlUnder70) addPatientToRow(r32, patient, s);
    if (s.rcv === 'alto' && ldlUnder70) addPatientToRow(r33, patient, s);

    // Filas 34–36: ECV excepto IAM y ACV (consistente con F22: otrasEcv && !iam && !acv)
    const sinIamNiAcv = !s.iam && !s.acvIsq && !s.acvHem;
    if (s.otrasEcv && sinIamNiAcv) {
      if (s.antiagregante) addPatientToRow(r34, patient, s);
      if (s.estatina) addPatientToRow(r35, patient, s);
      if (s.taba) addPatientToRow(r36, patient, s);
    }

    // Filas 37–39: IAM (sin excluir comorbilidad con ACV, consistente con F20)
    if (s.iam) {
      if (s.antiagregante) addPatientToRow(r37, patient, s);
      if (s.estatina) addPatientToRow(r38, patient, s);
      if (s.taba) addPatientToRow(r39, patient, s);
    }

    // Filas 40–42: ACV (sin excluir comorbilidad con IAM, consistente con F21)
    if (s.acvIsq || s.acvHem) {
      if (s.antiagregante) addPatientToRow(r40, patient, s);
      if (s.estatina) addPatientToRow(r41, patient, s);
      if (s.taba) addPatientToRow(r42, patient, s);
    }

    // Sección C: Personas con Diabetes (DM2)
    if (s.diab) {
      if (s.racVigente) addPatientToRow(r48, patient, s);
      if (s.vfgVigente) addPatientToRow(r49, patient, s);
      if (s.racVigente && s.vfgVigente) addPatientToRow(r50, patient, s);
      if (s.fondoOjoVigente) addPatientToRow(r51, patient, s);
      if (s.podologiaVigente) addPatientToRow(r52, patient, s);
      if (s.ecgVigente) addPatientToRow(r53, patient, s);
      if (s.insulina) {
        addPatientToRow(r54, patient, s);
        if (hbaMetaPorEdad) addPatientToRow(r55, patient, s);
      }
      if (s.hba1cVigente && s.hba1c !== null && s.hba1c >= 9) addPatientToRow(r56, patient, s);
      if (s.taba) addPatientToRow(r57, patient, s);
      if (tieneErcG1G5 && s.iecaAra2) addPatientToRow(r58, patient, s);
      if (s.ldlVigente && s.ldl !== null) addPatientToRow(r59, patient, s);
      if (s.hipoglicemia3Ep) addPatientToRow(r60, patient, s);
      if (s.riesgoPieVigente === 'bajo') addPatientToRow(r61, patient, s);
      if (s.riesgoPieVigente === 'moderado') addPatientToRow(r62, patient, s);
      if (s.riesgoPieVigente === 'alto') addPatientToRow(r63, patient, s);
      if (s.riesgoPieVigente === 'maximo') addPatientToRow(r64, patient, s);
      if (s.ayudaTecnicaDescarga) addPatientToRow(r67, patient, s);
      if (s.amputadoPieDiab) addPatientToRow(r68, patient, s);
      if (s.hip) addPatientToRow(r69, patient, s);
      if (tieneErcG1G5) addPatientToRow(r70, patient, s);
      if (s.acvIsq || s.acvHem) addPatientToRow(r71, patient, s);
      if (s.iam) addPatientToRow(r72, patient, s);
      if (s.retin) addPatientToRow(r73, patient, s);
      if (s.ic) addPatientToRow(r73b, patient, s);
    }

    // Sección C: Personas con Hipertensión
    if (s.hip) {
      // Manual REM-P 2026 pág. 88: si coexiste DM2 + HTA, prevalece Diabetes para RAC vigente
      if (!s.diab && s.racVigente) addPatientToRow(r75, patient, s);
      if (s.vfgVigente) addPatientToRow(r76, patient, s);
      if (!s.diab && s.racVigente && s.vfgVigente) addPatientToRow(r77, patient, s);
      if (s.paVigente && ((s.pas !== null && s.pas >= 160) || (s.pad !== null && s.pad >= 100))) {
        addPatientToRow(r78, patient, s);
      }
      if (tieneErcG1G5) addPatientToRow(r79, patient, s);
      if (s.protocoloHearts) addPatientToRow(r80, patient, s);
    }

    // Sección C: Todas las personas en PSCV (IMC vigente ≤ 12 meses y sin huecos decimales, pág. 85)
    if (s.imcVigente && s.imc !== null) {
      if (s.imc >= 25 && s.imc < 30 && s.edad < 65) addPatientToRow(r82, patient, s);
      if (s.imc >= 28 && s.imc < 32 && s.edad >= 65) addPatientToRow(r83, patient, s);
      if (s.imc >= 30 && s.edad < 65) addPatientToRow(r84, patient, s);
      if (s.imc >= 32 && s.edad >= 65) addPatientToRow(r85, patient, s);
    }
    if (s.actividadFisicaTaller12m) addPatientToRow(r86, patient, s);
    if (s.taba) addPatientToRow(r87, patient, s);

    // ERC Etapas (88–95)
    if (s.ercStage === 'sin_erc') addPatientToRow(r88, patient, s);
    else if (s.ercStage === 'g1') addPatientToRow(r89, patient, s);
    else if (s.ercStage === 'g2') addPatientToRow(r90, patient, s);
    else if (s.ercStage === 'g3a') addPatientToRow(r91, patient, s);
    else if (s.ercStage === 'g3b') addPatientToRow(r92, patient, s);
    else if (s.ercStage === 'g4') addPatientToRow(r93, patient, s);
    else if (s.ercStage === 'g5') addPatientToRow(r94, patient, s);
    else addPatientToRow(r95, patient, s);

    // Auto-alimentación deduplicada por persona de Filas 65, 66 y 67 desde Procedimientos de Enfermería (≤ 12 meses)
    if (proceduresRows.length === 0 && s.diab) {
      for (const enc of patient.encounters || []) {
        if (!isWithin365Days(enc.encounterDate, refDateMs)) continue;
        const srcNorm = normalizeText(enc.sourceSystem);
        const roleNorm = normalizeText(enc.professionalRole);
        const typeNorm = normalizeText(enc.encounterType);
        const sumNorm = normalizeText(enc.summary);
        const combinedNorm = `${typeNorm} ${sumNorm}`;
        const isEnfProc =
          srcNorm.includes('enfermeria') ||
          roleNorm.includes('enfermeria') ||
          sumNorm.startsWith('enfermeria (');
        if (!isEnfProc) continue;

        const payload = enc.rawPayload || {};
        const findPayload = (keys: string[]) => {
          for (const k of keys) {
            const nk = normalizeText(k);
            const hit = Object.entries(payload).find(
              ([pk]) => normalizeText(pk) === nk || normalizeText(pk).includes(nk)
            );
            if (hit && hit[1] !== null && hit[1] !== undefined) return normalizeText(hit[1]);
          }
          return '';
        };

        const tipoCur = findPayload(['Tipo de curación compleja', 'Tipo de curacion compleja']);
        const pacDiabRaw = findPayload(['Paciente Diabético', 'Paciente Diabetico']);
        const curSimpleRaw = findPayload(['Curación Simple Ambulatoria', 'Curacion Simple Ambulatoria']);
        const curComplejaRaw = findPayload(['Curación Compleja', 'Curacion Compleja']);
        const descargaRaw = findPayload(['Ayuda técnica de descarga', 'Con ayuda técnica de descarga']);

        const isDiabeticProc = pacDiabRaw === 'si' || s.diab || combinedNorm.includes('diabetico: si');
        const isDiabeticFootUlcer =
          tipoCur.includes('ulcera de pie diabetico') ||
          tipoCur.includes('pie diabetico') ||
          combinedNorm.includes('ulcera de pie diabetico') ||
          (isDiabeticProc && combinedNorm.includes('pie diabetico'));

        if (!isDiabeticProc || !isDiabeticFootUlcer) continue;

        const isSimple =
          curSimpleRaw.includes('curacion simple') ||
          curSimpleRaw === 'si' ||
          combinedNorm.includes('curacion simple');
        const isComplex =
          curComplejaRaw.includes('curacion compleja') ||
          curComplejaRaw === 'si' ||
          combinedNorm.includes('curacion compleja') ||
          combinedNorm.includes('curacion avanzada');
        const hasDescarga =
          descargaRaw === 'si' || descargaRaw.includes('descarga') || combinedNorm.includes('descarga');

        if (isSimple) {
          const prevCount = r65.totals[0];
          addPatientToRow(r65, patient, s);
          if (r65.totals[0] > prevCount) autoProceduresFromEnfermeriaCount++;
        }
        if (isComplex) {
          const prevCount = r66.totals[0];
          addPatientToRow(r66, patient, s);
          if (r66.totals[0] > prevCount) autoProceduresFromEnfermeriaCount++;
        }
        if (hasDescarga) {
          const prevCount = r67.totals[0];
          addPatientToRow(r67, patient, s);
          if (r67.totals[0] > prevCount) autoProceduresFromEnfermeriaCount++;
        }
      }
    }
  }

  // Optional external PROCEDIMIENTOS rows (Filas 65, 66 y 67, deduplicados por persona cuando viene nombre/ID)
  for (const proc of proceduresRows) {
    const tipo = normalizeText(proc.tipoCuracionCompleja);
    const db = normalizeText(proc.pacienteDiabetico) === 'si';
    const sim = normalizeText(proc.curacionSimpleAmbulatoria);
    const cc = normalizeText(proc.curacionCompleja);
    const desc = normalizeText(proc.ayudaTecnicaDescarga);
    const sxRaw = String(proc.sexo ?? '').toUpperCase().trim();
    const sx: 'M' | 'F' | '' = sxRaw.startsWith('M') ? 'M' : sxRaw.startsWith('F') ? 'F' : '';
    const ed = Number(proc.edad);
    if (!Number.isFinite(ed)) continue;
    const dedupKey = proc.patientName
      ? `${normalizeText(proc.patientName)}::${sx}::${ed}`
      : undefined;

    if (tipo === 'ulcera de pie diabetico' && db && sim === 'curacion simple ambulatoria') {
      addSyntheticProcedureCount(r65, sx, ed, dedupKey);
    }
    if (tipo === 'ulcera de pie diabetico' && db && cc === 'curacion compleja') {
      addSyntheticProcedureCount(r66, sx, ed, dedupKey);
    }
    if (tipo === 'ulcera de pie diabetico' && db && (desc === 'si' || desc.includes('descarga'))) {
      addSyntheticProcedureCount(r67, sx, ed, dedupKey);
    }
  }

  // Composite Row 96: SUM of Rows 88..95 (including equity columns)
  const ercRows = [r88, r89, r90, r91, r92, r93, r94, r95];
  for (const er of ercRows) {
    r96.totals[0] += er.totals[0];
    r96.totals[1] += er.totals[1];
    r96.totals[2] += er.totals[2];
    r96.indigenous[0] += er.indigenous[0];
    r96.indigenous[1] += er.indigenous[1];
    r96.migrants[0] += er.migrants[0];
    r96.migrants[1] += er.migrants[1];
    r96.totalPatients.push(...er.totalPatients);
    r96.malePatients.push(...er.malePatients);
    r96.femalePatients.push(...er.femalePatients);
    r96.indigenousPatients[0].push(...er.indigenousPatients[0]);
    r96.indigenousPatients[1].push(...er.indigenousPatients[1]);
    r96.migrantsPatients[0].push(...er.migrantsPatients[0]);
    r96.migrantsPatients[1].push(...er.migrantsPatients[1]);
    for (let c = 0; c < REMP_MATRIX_COLS; c++) {
      r96.matrix[c] += er.matrix[c];
      r96.matrixPatients[c].push(...er.matrixPatients[c]);
    }
  }

  // Build DEIS Consistency Checks (R.1, R.2/R.3, R.4 — Manual REM-P 2026 págs. 78, 81, 90)
  const consistencyChecks: RempConsistencyCheck[] = [];

  // Check R.3: F12 === F96 and F12 === F13+F14+F15
  const rcvSum = r13.totals[0] + r14.totals[0] + r15.totals[0];
  consistencyChecks.push({
    id: 'chk-r3-erc',
    ruleCode: 'R.3 (Sección A / C)',
    label: 'Consistencia Total PSCV (F12) vs Total ERC (F96)',
    passed: r12.totals[0] === r96.totals[0],
    detail: `F12=${r12.totals[0]} vs F96=${r96.totals[0]}`,
  });
  consistencyChecks.push({
    id: 'chk-r3-rcv',
    ruleCode: 'R.3 (Sección A)',
    label: 'Suma RCV (F13+F14+F15) igual a Total PSCV (F12)',
    passed: rcvSum === r12.totals[0],
    detail:
      rcvSum === r12.totals[0]
        ? `F13+F14+F15 = ${rcvSum} = F12`
        : `F13+F14+F15 = ${rcvSum} ≠ F12 (${r12.totals[0]}): ${unclassifiedRcvCount} paciente(s) sin RCV clasificado.`,
  });

  // Check R.1: Subsets <= Denominators across every age/sex cell
  const subsetPairs: { child: RowAccumulator; parent: RowAccumulator }[] = [
    { child: r28, parent: r16 },
    { child: r29, parent: r16 },
    { child: r30, parent: r17 },
    { child: r31, parent: r17 },
    { child: r32, parent: r17 },
    { child: r33, parent: r15 },
    { child: r34, parent: r22 },
    { child: r35, parent: r22 },
    { child: r36, parent: r22 },
    { child: r37, parent: r20 },
    { child: r38, parent: r20 },
    { child: r39, parent: r20 },
    { child: r40, parent: r21 },
    { child: r41, parent: r21 },
    { child: r42, parent: r21 },
    { child: r48, parent: r17 },
    { child: r49, parent: r17 },
    { child: r50, parent: r17 },
    { child: r51, parent: r17 },
    { child: r52, parent: r17 },
    { child: r53, parent: r17 },
    { child: r54, parent: r17 },
    { child: r55, parent: r54 },
    { child: r56, parent: r17 },
    { child: r57, parent: r17 },
    { child: r58, parent: r17 },
    { child: r59, parent: r17 },
    { child: r60, parent: r17 },
    { child: r65, parent: r17 },
    { child: r66, parent: r17 },
    { child: r67, parent: r17 },
    { child: r68, parent: r17 },
    { child: r69, parent: r17 },
    { child: r70, parent: r17 },
    { child: r71, parent: r17 },
    { child: r72, parent: r17 },
    { child: r73, parent: r17 },
    { child: r73b, parent: r17 },
    { child: r75, parent: r16 },
    { child: r76, parent: r16 },
    { child: r77, parent: r16 },
    { child: r78, parent: r16 },
    { child: r79, parent: r16 },
    { child: r80, parent: r16 },
    { child: r82, parent: r12 },
    { child: r83, parent: r12 },
    { child: r84, parent: r12 },
    { child: r85, parent: r12 },
    { child: r86, parent: r12 },
    { child: r87, parent: r12 },
  ];

  const r1Violations: string[] = [];
  for (const { child, parent } of subsetPairs) {
    if (child.totals[0] > parent.totals[0]) {
      r1Violations.push(`${child.code} (${child.totals[0]}) > ${parent.code} (${parent.totals[0]})`);
      continue;
    }
    for (let c = 0; c < REMP_MATRIX_COLS; c++) {
      if (child.matrix[c] > parent.matrix[c]) {
        r1Violations.push(`${child.code} tramo #${c + 1} (${child.matrix[c]}) > ${parent.code} (${parent.matrix[c]})`);
        break;
      }
    }
  }
  consistencyChecks.push({
    id: 'chk-r1-subsets',
    ruleCode: 'R.1 (Secciones B y C)',
    label: 'Subconjuntos por tramo etario y sexo ≤ denominadores Sección A',
    passed: r1Violations.length === 0,
    detail:
      r1Violations.length === 0
        ? 'Todas las filas de Sección B y C respetan su denominador por edad y sexo.'
        : `Descuadres detectados: ${r1Violations.slice(0, 4).join('; ')}`,
  });

  // Check R.4: Equity columns <= total & mutually exclusive
  const equityPassed =
    r12.indigenous[0] + r12.indigenous[1] + r12.migrants[0] + r12.migrants[1] <= r12.totals[0];
  consistencyChecks.push({
    id: 'chk-r4-equity',
    ruleCode: 'R.2/R.4 (Equidad)',
    label: 'Pueblos Originarios y Migrantes contenidos en Total y mutuamente excluyentes',
    passed: equityPassed,
    detail: `Pueblos Originarios: ${r12.indigenous[0] + r12.indigenous[1]} · Migrantes: ${r12.migrants[0] + r12.migrants[1]} (exclusión Migrante > Pueblo Originario aplicada).`,
  });

  // Warnings
  const warnings: string[] = [];
  if (proceduresRows.length === 0 && autoProceduresFromEnfermeriaCount === 0) {
    warnings.push(
      'Filas 65–66 (Curaciones de Úlcera Pie Diabético) sin eventos vigentes: cargue Procedimientos de Enfermería o la hoja PROCEDIMIENTOS.'
    );
  } else if (proceduresRows.length === 0 && autoProceduresFromEnfermeriaCount > 0) {
    warnings.push(
      `Filas 65–67 alimentadas automáticamente con ${autoProceduresFromEnfermeriaCount} persona(s) única(s) desde Procedimientos de Enfermería (≤ 365 días).`
    );
  }
  if (abandonedOver11m29dCount > 0) {
    warnings.push(
      `Criterio de abandono DEIS (pág. 77): ${abandonedOver11m29dCount} paciente(s) superaron 11 meses 29 días sin control desde su última citación y fueron excluidos de población bajo control (F12).`
    );
  }
  if (expiredControlOver365Count > abandonedOver11m29dCount) {
    const remainingExpired = expiredControlOver365Count - abandonedOver11m29dCount;
    warnings.push(
      `Alerta de vigencia REM P4: ${remainingExpired} paciente(s) activo(s) con citación futura registran último control hace > 365 días al corte (${cutDate}).`
    );
  }
  if (dm1ExcludedFromDm2Count > 0) {
    warnings.push(
      `Separación DM1 vs DM2 (Manual 2026): ${dm1ExcludedFromDm2Count} paciente(s) con CIE-10 E10 (DM1 pura) fueron excluidos de las filas exclusivas de Diabetes Mellitus tipo 2 (F17, F30–32, F48–73b).`
    );
  }
  if (unclassifiedRcvCount > 0) {
    warnings.push(
      `Consistencia R.3: ${unclassifiedRcvCount} paciente(s) en F12 no tienen RCV clasificado (F13+F14+F15 < F12).`
    );
  }
  if (migrantIndigenousOverlapCount > 0) {
    warnings.push(
      `Regla de exclusividad (pág. 81): ${migrantIndigenousOverlapCount} paciente(s) registran simultáneamente Migrante y Pueblo Originario; se asignaron a Migrantes excluyendo Pueblo Originario.`
    );
  }
  if (htaUnder20Count > 0) {
    warnings.push(
      `Atención HTA < 20 años (pág. 79): ${htaUnder20Count} paciente(s) hipertenso(s) de 15–19 años deben validarse contra tablas percentilares pediátricas/adolescentes.`
    );
  }

  // Ordered rows: keep F73b visually right after F73 inside DIABETES section
  const orderedRows: RempMatrixRow[] = [];
  const rowOrder = [
    12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
    28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42,
    48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 98,
    75, 76, 77, 78, 79, 80,
    82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96,
  ];
  for (const rowNum of rowOrder) {
    const acc = rowMap.get(rowNum);
    if (!acc) continue;
    orderedRows.push({
      excelRow: acc.excelRow,
      section: acc.section,
      sectionTitle: acc.sectionTitle,
      groupLabel: acc.groupLabel,
      code: acc.code,
      label: acc.label,
      ruleSummary: acc.ruleSummary,
      deduplicatedByPerson: acc.deduplicatedByPerson,
      isAuditHighlighted: acc.isAuditHighlighted,
      isSupplemental2026Row: acc.isSupplemental2026Row,
      sourceKind: acc.sourceKind,
      totals: acc.totals,
      matrix: acc.matrix,
      indigenous: acc.indigenous,
      migrants: acc.migrants,
      dmHtaPautaErcCount: acc.section === 'SECCION_A' ? acc.dmHtaPautaErcCount : undefined,
      totalPatients: acc.totalPatients,
      malePatients: acc.malePatients,
      femalePatients: acc.femalePatients,
      matrixPatients: acc.matrixPatients,
      indigenousPatients: acc.indigenousPatients,
      migrantsPatients: acc.migrantsPatients,
      dmHtaPautaErcPatients: acc.section === 'SECCION_A' ? acc.dmHtaPautaErcPatients : undefined,
      note: acc.note,
    });
  }

  return {
    cutDate,
    activePatientsEvaluated: activeEvaluatedCount,
    proceduresRowsEvaluated: proceduresRows.length + autoProceduresFromEnfermeriaCount,
    autoProceduresFromEnfermeriaCount,
    rows: orderedRows,
    footnoteRow97: REMP_FOOTNOTE_ROW_97,
    consistencyChecks,
    auditHighlights: {
      row33UniqueHighRiskLdlUnder70: r33.totals[0],
      row34UniqueAasNoIamAcvNephroOrPad: r34.totals[0],
      row35UniqueStatinNoIamAcvNephroOrPad: r35.totals[0],
      row78HtaSevereBp160_100: r78.totals[0],
      row96TotalErcClassification: r96.totals[0],
      expiredControlOver365Count,
      abandonedOver11m29dCount,
      dm1ExcludedFromDm2Count,
      unclassifiedRcvCount,
      migrantIndigenousOverlapCount,
    },
    warnings,
  };
}

/**
 * Normalizes an arbitrary parsed worksheet (hoja PROCEDIMIENTOS) into RempProcedureRecord[].
 */
export function extractProceduresFromSheetRows(
  rows: Record<string, unknown>[]
): RempProcedureRecord[] {
  const out: RempProcedureRecord[] = [];
  for (const row of rows) {
    const entries = Object.entries(row);
    const find = (candidates: string[]): unknown => {
      for (const c of candidates) {
        const nc = normalizeText(c);
        const exact = entries.find(([k]) => normalizeText(k) === nc);
        if (exact && exact[1] !== undefined && exact[1] !== null && String(exact[1]).trim() !== '') {
          return exact[1];
        }
      }
      for (const c of candidates) {
        const nc = normalizeText(c);
        const partial = entries.find(([k]) => normalizeText(k).includes(nc));
        if (partial && partial[1] !== undefined && partial[1] !== null && String(partial[1]).trim() !== '') {
          return partial[1];
        }
      }
      return '';
    };

    const tipo = String(find(['Tipo de curación compleja', 'Tipo curación']) ?? '');
    const diab = String(find(['Paciente Diabético', 'Diabetico']) ?? '');
    const sim = String(find(['Curación Simple Ambulatoria', 'Curacion Simple']) ?? '');
    const cc = String(find(['Curación Compleja', 'Curacion Compleja']) ?? '');
    const desc = String(find(['Ayuda técnica de descarga', 'Con ayuda técnica de descarga', 'Descarga']) ?? '');
    const sx = String(find(['Sexo']) ?? '');
    const edadRaw = find(['Edad Expresada en Años', 'Edad']);
    const edad = parseNumericCell(edadRaw);
    const patientName = String(find(['Paciente', 'Nombre']) ?? '');

    if (!tipo && !sim && !cc) continue;
    out.push({
      tipoCuracionCompleja: tipo,
      pacienteDiabetico: diab,
      curacionSimpleAmbulatoria: sim,
      curacionCompleja: cc,
      ayudaTecnicaDescarga: desc,
      sexo: sx,
      edad,
      patientName,
    });
  }
  return out;
}

import { Patient } from './types';
import { parseFlexibleClinicalDate, parseNumericCell } from './tarjeteroParser';

/**
 * Exact 14 quinquennial age bands matching the official DEIS REM P4 sheet
 * (Columns F through AG = 28 columns, 2 per band: Hombres / Mujeres).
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

export interface RempMatrixRow {
  excelRow: number; // Exact row number in official REM P4 sheet (12..96)
  section: RempSectionId;
  sectionTitle: string; // Official DEIS section header
  groupLabel: string; // Official DEIS Col A parent concept (empty when spanning single column)
  code: string;
  label: string; // Official DEIS Col B sub-concept / variable label
  ruleSummary: string;
  deduplicatedByPerson?: boolean;
  isAuditHighlighted?: boolean; // Rows 33, 34, 35 highlighted in official sheet
  sourceKind: 'PACIENTE' | 'PROCEDIMIENTOS' | 'COMPUESTA';
  totals: [number, number, number]; // [Ambos sexos (Col C), Hombres (Col D), Mujeres (Col E)]
  matrix: number[]; // Length 28: [15-19 H, 15-19 M, ..., 80+ H, 80+ M] (Cols F..AG)
  totalPatients: Patient[];
  malePatients: Patient[];
  femalePatients: Patient[];
  matrixPatients: Patient[][]; // Parallel 28-slot patient drilldown lists
  note?: string;
}

export interface RempMatrixResult {
  cutDate: string;
  activePatientsEvaluated: number;
  proceduresRowsEvaluated: number;
  rows: RempMatrixRow[];
  footnoteRow97: string;
  auditHighlights: {
    row33UniqueHighRiskLdlUnder70: number;
    row34UniqueAasNoIamAcvNephroOrPad: number;
    row35UniqueStatinNoIamAcvNephroOrPad: number;
    row78HtaSevereBp160_100: number;
    row96TotalErcClassification: number;
  };
  warnings: string[];
}

export const REMP_FOOTNOTE_ROW_97 =
  'NOTA (*): La vigencia de la evaluación del pie diabético es de 12 meses.';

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

function getCapturedRaw(patient: Patient, candidateHeaders: string[]): string | number | null {
  const captured = patient.capturedColumns;
  if (!captured) return null;
  const entries = Object.entries(captured);
  if (entries.length === 0) return null;

  const targets = candidateHeaders.map(normalizeText);
  for (const target of targets) {
    for (const [key, meta] of entries) {
      if (normalizeText(key) === target) {
        return meta?.value ?? null;
      }
    }
  }
  for (const target of targets) {
    for (const [key, meta] of entries) {
      const nk = normalizeText(key);
      if (nk.includes(target)) {
        return meta?.value ?? null;
      }
    }
  }
  return null;
}

function isWithin365Days(dateStr: string | null | undefined, refDateMs: number): boolean {
  if (!dateStr) return false;
  const parsed = parseFlexibleClinicalDate(dateStr, null);
  if (!parsed) return false;
  const dt = new Date(`${parsed}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  const diffDays = (refDateMs - dt.getTime()) / 864e5;
  return diffDays >= -30 && diffDays <= 365;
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

interface ExtractedRempSignals {
  idUsuario: string;
  edad: number;
  sexo: 'M' | 'F';
  ageBandIndex: number;
  rcv: 'bajo' | 'moderado' | 'alto' | '';
  ercStage: 'sin_erc' | 'g1' | 'g2' | 'g3a' | 'g3b' | 'g4' | 'g5' | 'no_evaluado';
  pas: number | null;
  pad: number | null;
  hba1c: number | null;
  ldl: number | null;
  imc: number | null;
  diab: boolean;
  hip: boolean;
  disli: boolean;
  taba: boolean;
  sedentarioVacio: boolean;
  iam: boolean;
  acvIsq: boolean;
  acvHem: boolean;
  eap: boolean;
  ic: boolean;
  nefro: boolean;
  retin: boolean;
  amputadoPieDiab: boolean;
  ayudaTecnicaDescarga: boolean;
  hipoglicemia3Ep: boolean;
  estatina: boolean;
  insulina: boolean;
  acidoAcetilsalicilico: boolean;
  iecaAra2: boolean;
  protocoloHearts: boolean;
  racVigente: boolean;
  vfgVigente: boolean;
  fondoOjoVigente: boolean;
  ecgVigente: boolean;
  podologiaVigente: boolean;
  riesgoPieVigente: 'bajo' | 'moderado' | 'alto' | 'maximo' | '';
}

function extractPatientRempSignals(patient: Patient, refDateMs: number): ExtractedRempSignals {
  const sexo: 'M' | 'F' = patient.sex === 'Masculino' ? 'M' : 'F';
  const edad = Number.isFinite(patient.age) ? patient.age : 0;
  const ageBandIndex = REMP_AGE_RANGES.findIndex((g) => edad >= g.min && edad <= g.max);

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

  // Vitals & Labs
  const vital = latestVital(patient);
  const rawPas = parseNumericCell(getCapturedRaw(patient, ['Presión Arterial Sistólica']));
  const rawPad = parseNumericCell(getCapturedRaw(patient, ['Presión Arterial Diastólica']));
  const pas = vital?.pas ?? rawPas;
  const pad = vital?.pad ?? rawPad;

  const rawImc = parseNumericCell(getCapturedRaw(patient, ['IMC']));
  const imc = vital?.bmi ?? rawImc;

  const hbaLab = latestLab(patient, 'HbA1c');
  const rawHba = parseNumericCell(getCapturedRaw(patient, ['Resultado-Hemoglobina-Glicosilada', 'HbA1c']));
  const hba1c = hbaLab?.valueNumeric ?? rawHba;

  const ldlLab = latestLab(patient, 'LDL');
  const rawLdl = parseNumericCell(getCapturedRaw(patient, ['Colesterol LDL (mg/dl)', 'LDL']));
  const ldl = ldlLab?.valueNumeric ?? rawLdl;

  const vfgLab = latestLab(patient, 'VFGe');
  const rawVfg = getCapturedRaw(patient, ['Velocidad de Filtración Glomerular (VFG)', 'VFG']);
  const vfgTieneValor =
    (vfgLab !== undefined && vfgLab.valueNumeric !== null) ||
    (rawVfg !== null && String(rawVfg).trim() !== '');

  const racLab = latestLab(patient, 'RAC');
  const rawFechaRac = getCapturedRaw(patient, ['Fecha Último RAC']);
  const racVigente =
    isWithin365Days(rawFechaRac ? String(rawFechaRac) : null, refDateMs) ||
    (racLab !== undefined &&
      (racLab.validityStatus === 'Vigente' ||
        racLab.validityStatus === 'Próximo a vencer' ||
        isWithin365Days(racLab.sampledAt, refDateMs)));

  const rawFechaCtrl = getCapturedRaw(patient, ['Fecha Control']);
  const vfgVigente =
    vfgTieneValor &&
    (isWithin365Days(rawFechaCtrl ? String(rawFechaCtrl) : null, refDateMs) ||
      (vfgLab !== undefined &&
        (vfgLab.validityStatus === 'Vigente' ||
          vfgLab.validityStatus === 'Próximo a vencer' ||
          isWithin365Days(vfgLab.sampledAt, refDateMs))) ||
      isWithin365Days(patient.lastContactAt, refDateMs));

  // Diagnoses & Complications
  const rawDiab = normalizeText(getCapturedRaw(patient, ['Diabetes']));
  const diab = rawDiab === 'diabetes' || rawDiab === 'si' || hasDiagnosis(patient, 'DM2');

  const rawHip = normalizeText(getCapturedRaw(patient, ['Hipertensión']));
  const hip = rawHip === 'hipertension' || rawHip === 'si' || hasDiagnosis(patient, 'HTA');

  const rawDisli = normalizeText(getCapturedRaw(patient, ['Dislipidemia']));
  const disli = rawDisli === 'dislipidemia' || rawDisli === 'si' || hasDiagnosis(patient, 'Dislipidemia');

  const rawTab = normalizeText(getCapturedRaw(patient, ['Tabaquismo']));
  const taba =
    rawTab === 'tabaquismo' ||
    rawTab === 'si' ||
    (patient.cvRisk?.factorsConsidered || []).some((f) => normalizeText(f).includes('tabaquismo'));

  const rawSed = getCapturedRaw(patient, ['Sedentarismo']);
  const sedentarioVacio =
    rawSed !== null
      ? String(rawSed).trim() === ''
      : !(patient.cvRisk?.factorsConsidered || []).some((f) => normalizeText(f).includes('sedentar'));

  const rawIam = normalizeText(getCapturedRaw(patient, ['Antecedentes de Infarto (IAM)']));
  const iam =
    rawIam === 'antecedentes de infarto (iam)' ||
    rawIam === 'si' ||
    hasDiagnosis(patient, 'IAM');

  const rawAcvIsq = normalizeText(getCapturedRaw(patient, ['Accidente Cerebro Vascular Isquémico']));
  const rawAcvHem = normalizeText(getCapturedRaw(patient, ['Accidente Cerebro Vascular Hemorragico']));
  const hasAcvDiag = hasDiagnosis(patient, 'ACV');
  const acvIsq =
    rawAcvIsq === 'accidente cerebro vascular isquemico' ||
    rawAcvIsq === 'si' ||
    (hasAcvDiag && rawAcvHem === '');
  const acvHem =
    rawAcvHem === 'accidente cerebro vascular hemorragico' ||
    rawAcvHem === 'si';

  const rawEap = normalizeText(getCapturedRaw(patient, ['Enfermedad Arterial Periférica (pulsos)']));
  const eap =
    rawEap === 'enfermedad arterial periferica (pulsos)' ||
    rawEap === 'si' ||
    hasDiagnosis(patient, 'EAP') ||
    patient.foot?.pulsesStatus === 'Ausentes';

  const rawIc = normalizeText(getCapturedRaw(patient, ['Insuficiencia Cardíaca']));
  const ic =
    rawIc === 'insuficiencia cardiaca' ||
    rawIc === 'si' ||
    patient.diagnoses.some(
      (d) =>
        d.isActive &&
        (normalizeText(d.conditionLabel).includes('insuficiencia cardiaca') ||
          d.conditionCode.toUpperCase().startsWith('I50'))
    );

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
    hasMedMatching(patient, ['atorvastatina', 'rosuvastatina', 'simvastatina', 'pravastatina', 'estatina']);

  const rawInsu = normalizeText(getCapturedRaw(patient, ['Insulina']));
  const insulina =
    rawInsu === 'insulina' ||
    rawInsu === 'si' ||
    hasMedMatching(patient, ['insulina', 'nph', 'glargina', 'cristalina', 'detemir', 'aspart', 'lispro']);

  const rawAas = normalizeText(getCapturedRaw(patient, ['Ácido Acetilsalicílico']));
  const acidoAcetilsalicilico =
    rawAas === 'acido acetilsalicilico' ||
    rawAas === 'si' ||
    hasMedMatching(patient, ['acido acetilsalicilico', 'aspirina', 'aas', 'cardioaspirina']);

  const rawEnal = normalizeText(getCapturedRaw(patient, ['Enalapril, Losartán']));
  const iecaAra2 =
    rawEnal.includes('enalapril') ||
    rawEnal.includes('losartan') ||
    rawEnal === 'si' ||
    hasMedMatching(patient, ['enalapril', 'losartan', 'valsartan', 'telmisartan', 'ramipril', 'captopril', 'olmesartan']);

  const rawHearts = normalizeText(getCapturedRaw(patient, ['Usando Protocolo Hearts.', 'Usando Protocolo Hearts']));
  const protocoloHearts =
    rawHearts === 'si' ||
    patient.medications.some((m) => !m.endedAt && Boolean(m.heartsStep));

  // Screenings: Fondo de Ojo, ECG, Podología, Riesgo Pie Diabético (12 meses según NOTA *)
  const rawFondo = normalizeText(getCapturedRaw(patient, ['Vigencia Fondo de Ojo']));
  const fondoOjoVigente =
    rawFondo === '1. vigente' ||
    rawFondo === 'vigente' ||
    (patient.retinal !== null &&
      (patient.retinal.gesStatus === 'Vigente' ||
        isWithin365Days(patient.retinal.examDate, refDateMs)));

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

  return {
    idUsuario: normalizeUniqueId(patient),
    edad,
    sexo,
    ageBandIndex,
    rcv,
    ercStage,
    pas,
    pad,
    hba1c,
    ldl,
    imc,
    diab,
    hip,
    disli,
    taba,
    sedentarioVacio,
    iam,
    acvIsq,
    acvHem,
    eap,
    ic,
    nefro,
    retin,
    amputadoPieDiab,
    ayudaTecnicaDescarga,
    hipoglicemia3Ep,
    estatina,
    insulina,
    acidoAcetilsalicilico,
    iecaAra2,
    protocoloHearts,
    racVigente,
    vfgVigente,
    fondoOjoVigente,
    ecgVigente,
    podologiaVigente,
    riesgoPieVigente,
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
  sourceKind: 'PACIENTE' | 'PROCEDIMIENTOS' | 'COMPUESTA';
  note?: string;
  totals: [number, number, number];
  matrix: number[];
  totalPatients: Patient[];
  malePatients: Patient[];
  femalePatients: Patient[];
  matrixPatients: Patient[][];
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
    | 'sourceKind'
    | 'note'
  >
): RowAccumulator {
  return {
    ...meta,
    totals: [0, 0, 0],
    matrix: Array(REMP_MATRIX_COLS).fill(0),
    totalPatients: [],
    malePatients: [],
    femalePatients: [],
    matrixPatients: Array.from({ length: REMP_MATRIX_COLS }, () => []),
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
}

function addSyntheticProcedureCount(acc: RowAccumulator, sexo: 'M' | 'F' | '', edad: number) {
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
 * Computes the official DEIS REM P4 coordinate matrix (rows 12..96, cols C..AG),
 * aligned 1:1 with the user's REM P4 workbook screenshots and actualizarREMPBatch23 logic.
 * Note: Row 46 ("VARIABLES") is intentionally NOT overwritten (fixes the legacy script bug
 * that wrote DM+Insulina onto Row 46 header in addition to Row 54).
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

  const activePatients = patients.filter((p) => p.programStatus === 'Activo');

  const rowMap = new Map<number, RowAccumulator>();
  const reg = (
    excelRow: number,
    section: RempSectionId,
    sectionTitle: string,
    groupLabel: string,
    label: string,
    ruleSummary: string,
    opts?: {
      deduplicatedByPerson?: boolean;
      isAuditHighlighted?: boolean;
      sourceKind?: 'PACIENTE' | 'PROCEDIMIENTOS' | 'COMPUESTA';
      note?: string;
    }
  ): RowAccumulator => {
    const acc = createAccumulator({
      excelRow,
      section,
      sectionTitle,
      groupLabel,
      code: `F${excelRow}`,
      label,
      ruleSummary,
      deduplicatedByPerson: opts?.deduplicatedByPerson,
      isAuditHighlighted: opts?.isAuditHighlighted,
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
  const r12 = reg(12, 'SECCION_A', SEC_A, '', 'NÚMERO DE PERSONAS EN PSCV', 'Total población bajo control activa PSCV');
  const G_RCV = 'Clasificación del Riesgo Cardiovascular';
  const r13 = reg(13, 'SECCION_A', SEC_A, G_RCV, 'Bajo', 'Riesgo Cardiovascular = Bajo');
  const r14 = reg(14, 'SECCION_A', SEC_A, G_RCV, 'Moderado', 'Riesgo Cardiovascular = Moderado');
  const r15 = reg(15, 'SECCION_A', SEC_A, G_RCV, 'Alto', 'Riesgo Cardiovascular = Alto (incluye Muy Alto)');

  const G_PAT = 'Personas bajo control según patología y factores de riesgo (existencia)';
  const r16 = reg(16, 'SECCION_A', SEC_A, G_PAT, 'Hipertensión Arterial', 'Diagnóstico activo Hipertensión Arterial');
  const r17 = reg(17, 'SECCION_A', SEC_A, G_PAT, 'Diabetes Mellitus tipo 2', 'Diagnóstico activo Diabetes Mellitus');
  const r18 = reg(18, 'SECCION_A', SEC_A, G_PAT, 'Dislipidemia', 'Diagnóstico activo Dislipidemia');
  const r19 = reg(19, 'SECCION_A', SEC_A, G_PAT, 'Tabaquismo ≥ 55 años', 'Edad ≥ 55 años y Tabaquismo activo');
  const r20 = reg(20, 'SECCION_A', SEC_A, G_PAT, 'Antecedentes de Infarto Agudo al Miocardio (IAM)', 'Antecedentes de Infarto (IAM)');
  const r21 = reg(21, 'SECCION_A', SEC_A, G_PAT, 'Antecedentes de Ataque Cerebro Vascular (ACV)', 'ACV Isquémico o ACV Hemorrágico');
  const r22 = reg(22, 'SECCION_A', SEC_A, G_PAT, 'Antecedentes de otras Enfermedades Cardiovasculares ECV (excepto IAM y ACV)', 'Enfermedad Arterial Periférica (pulsos) o Insuficiencia Cardíaca');
  const r23 = reg(23, 'SECCION_A', SEC_A, G_PAT, 'Enfermedad renal crónica (etapas 1 a 5)', 'Pauta ERC en Etapas G1 a G5');

  // --- SECCIÓN B: METAS DE COMPENSACIÓN (Filas 28–42) ---
  const G_HTA_B = 'Personas Bajo Control por Hipertensión';
  const r28 = reg(28, 'SECCION_B', SEC_B, G_HTA_B, 'PA < 140/90 mmHg', 'HTA + PAS < 140 + PAD < 90 + Edad < 80');
  const r29 = reg(29, 'SECCION_B', SEC_B, G_HTA_B, 'PA < 150/90 mmHg', 'HTA + PAS < 150 + PAD < 90 + Edad ≥ 80');

  const G_DM_B = 'Personas Bajo Control por Diabetes Mellitus';
  const r30 = reg(30, 'SECCION_B', SEC_B, G_DM_B, 'HbA1C < 7%', 'DM + HbA1c < 7.0% + Edad < 80');
  const r31 = reg(31, 'SECCION_B', SEC_B, G_DM_B, 'HbA1C < 8%', 'DM + HbA1c < 8.0% + Edad ≥ 80');
  const r32 = reg(32, 'SECCION_B', SEC_B, G_DM_B, 'HbA1C < 7% - PA < 140/90mmHg y Colesterol LDL < 70 mg/dl', 'DM + HbA1c < 7 + PA < 140/90 + LDL < 70');

  const r33 = reg(33, 'SECCION_B', SEC_B, 'Personas con RCV alto', 'Colesterol LDL < 70 mg/dL', 'RCV Alto + LDL numérico válido < 70 (deduplicado por persona)', {
    deduplicatedByPerson: true,
    isAuditHighlighted: true,
  });

  const G_ECV = 'Personas bajo control con antecedentes enfermedad cardiovascular (ECV), excepto IAM y ACV';
  const r34 = reg(34, 'SECCION_B', SEC_B, G_ECV, 'En tratamiento con Antiagregantes plaquetarios', 'AAS + al menos un IAM/ACV vacío + (Nefropatía o EAP), personas únicas', {
    deduplicatedByPerson: true,
    isAuditHighlighted: true,
  });
  const r35 = reg(35, 'SECCION_B', SEC_B, G_ECV, 'En tratamiento con Estatina', 'Estatina + sin IAM ni ACV + (Nefropatía o EAP), personas únicas', {
    deduplicatedByPerson: true,
    isAuditHighlighted: true,
  });
  const r36 = reg(36, 'SECCION_B', SEC_B, G_ECV, 'Fumador actual', 'Tabaquismo + sin IAM + sin ACV Isquémico/Hemorrágico');

  const G_IAM = 'Personas bajo control con antecedentes de Infarto agudo al miocardio (IAM)';
  const r37 = reg(37, 'SECCION_B', SEC_B, G_IAM, 'En tratamiento con Antiagregantes plaquetarios', 'IAM + sin ACV + Ácido Acetilsalicílico');
  const r38 = reg(38, 'SECCION_B', SEC_B, G_IAM, 'En tratamiento con Estatina', 'IAM + sin ACV + Estatina');
  const r39 = reg(39, 'SECCION_B', SEC_B, G_IAM, 'Fumador actual', 'IAM + sin ACV + Tabaquismo');

  const G_ACV = 'Personas bajo control con antecedentes de Ataque Cerebrovascular (ACV)';
  const r40 = reg(40, 'SECCION_B', SEC_B, G_ACV, 'En tratamiento con Antiagregantes plaquetarios', 'ACV Isq/Hem + sin IAM + Ácido Acetilsalicílico');
  const r41 = reg(41, 'SECCION_B', SEC_B, G_ACV, 'En tratamiento con Estatina', 'ACV Isq/Hem + sin IAM + Estatina');
  const r42 = reg(42, 'SECCION_B', SEC_B, G_ACV, 'Fumador actual', 'ACV Isq/Hem + sin IAM + Tabaquismo');

  // --- PERSONAS CON DIABETES EN PSCV (Row 47 header, data Filas 48–73) ---
  // Note: Row 46 is the sheet's "VARIABLES" header row and is intentionally NOT written.
  const r48 = reg(48, 'DIABETES', SEC_DM, '', 'Con razón albúmina creatinina (RAC), vigente', 'Diabetes + Fecha RAC ≤ 365 días');
  const r49 = reg(49, 'DIABETES', SEC_DM, '', 'Con velocidad de filtración glomerular estimada (VFG), vigente', 'Diabetes + VFG informado con control ≤ 365 días');
  const r50 = reg(50, 'DIABETES', SEC_DM, '', 'Con velocidad de filtración glomerular estimada (VFGE) y con razón albúmina creatinina (RAC) vigente', 'Diabetes + RAC vigente + VFG vigente');
  const r51 = reg(51, 'DIABETES', SEC_DM, '', 'Con fondo de ojo, vigente', 'Diabetes + Vigencia Fondo de Ojo = 1. Vigente (≤ 365 días)');
  const r52 = reg(52, 'DIABETES', SEC_DM, '', 'Con atención podológica vigente', 'Diabetes + PODOLOGA = VIGENTE (o atención ≤ 365 días)');
  const r53 = reg(53, 'DIABETES', SEC_DM, '', 'Con ECG vigente', 'Diabetes + ECGESTADO = VIGENTE (o ECG ≤ 365 días)');
  const r54 = reg(54, 'DIABETES', SEC_DM, '', 'En tratamiento con insulina', 'Diabetes + Insulina');
  const r55 = reg(55, 'DIABETES', SEC_DM, '', 'En tratamiento con insulina que logra meta con HBA1C según edad', 'Diabetes + Insulina + (HbA1c < 7% en <80a o < 8% en ≥80a)');
  const r56 = reg(56, 'DIABETES', SEC_DM, '', 'Con HBA1C >= 9 %', 'Diabetes + HbA1c ≥ 9.0%');
  const r57 = reg(57, 'DIABETES', SEC_DM, '', 'Fumador actual', 'Diabetes + Tabaquismo');
  const r58 = reg(58, 'DIABETES', SEC_DM, '', 'Con ERC (todas las etapas) y en tratamiento con IECA o ARA II', 'Diabetes + ERC G1–G5 + Enalapril / Losartán');
  const r59 = reg(59, 'DIABETES', SEC_DM, '', 'Con un examen de colesterol LDL vigente', 'Diabetes + Colesterol LDL numérico registrado');
  const r60 = reg(60, 'DIABETES', SEC_DM, '', 'Con hipoglicemias recurrentes', 'Diabetes + Hipoglicemia (3 Episodios en 1 año) = Sí');

  const G_PIE = 'Con *evaluación vigente del pie según pauta de estimación del riesgo de ulceración en personas con diabetes';
  const r61 = reg(61, 'DIABETES', SEC_DM, G_PIE, 'Riesgo bajo', 'Diabetes + Riesgo ulceración = 0. Riesgo Bajo (vigencia 12 meses)');
  const r62 = reg(62, 'DIABETES', SEC_DM, G_PIE, 'Riesgo moderado', 'Diabetes + Riesgo ulceración = 1. Riesgo Moderado (vigencia 12 meses)');
  const r63 = reg(63, 'DIABETES', SEC_DM, G_PIE, 'Riesgo alto', 'Diabetes + Riesgo ulceración = 2. Riesgo Alto (vigencia 12 meses)');
  const r64 = reg(64, 'DIABETES', SEC_DM, G_PIE, 'Riesgo máximo', 'Diabetes + Riesgo ulceración = 3. Riesgo Máximo (vigencia 12 meses)');

  const G_ULC = 'Con úlceras activas de pie diabético tratadas con curación';
  const r65 = reg(65, 'DIABETES', SEC_DM, G_ULC, 'Curación Convencional', 'Hoja PROCEDIMIENTOS: Úlcera Pie Diabético + DM + Curación Simple Ambulatoria', {
    sourceKind: 'PROCEDIMIENTOS',
    note: proceduresRows.length === 0 ? 'Adjunte hoja PROCEDIMIENTOS para poblar Curación Convencional' : undefined,
  });
  const r66 = reg(66, 'DIABETES', SEC_DM, G_ULC, 'Curación Avanzada', 'Hoja PROCEDIMIENTOS: Úlcera Pie Diabético + DM + Curación Compleja', {
    sourceKind: 'PROCEDIMIENTOS',
    note: proceduresRows.length === 0 ? 'Adjunte hoja PROCEDIMIENTOS para poblar Curación Avanzada' : undefined,
  });
  const r67 = reg(67, 'DIABETES', SEC_DM, G_ULC, 'Con ayuda técnica de descarga', 'DM con úlcera activa + ayuda técnica de descarga registrada (ficha o PROCEDIMIENTOS)');

  const r68 = reg(68, 'DIABETES', SEC_DM, '', 'Con amputación por pie diabético', 'Diabetes + Paciente Amputado Pie Diabético');
  const r69 = reg(69, 'DIABETES', SEC_DM, '', 'Con diagnóstico asociado de hipertensión arterial', 'Diabetes + Hipertensión Arterial');
  const r70 = reg(70, 'DIABETES', SEC_DM, '', 'Con diagnóstico de enfermedad renal crónica', 'Diabetes + Nefropatía / ERC');
  const r71 = reg(71, 'DIABETES', SEC_DM, '', 'Antecedente de ataque cerebro vascular', 'Diabetes + (ACV Isquémico o ACV Hemorrágico)');
  const r72 = reg(72, 'DIABETES', SEC_DM, '', 'Antecedentes de infarto agudo al miocardio', 'Diabetes + Antecedente de Infarto (IAM)');
  const r73 = reg(73, 'DIABETES', SEC_DM, '', 'Retinopatía diabética', 'Diabetes + Retinopatía Diabética');

  // --- PERSONAS CON HIPERTENSIÓN EN PSCV (Row 74 header, data Filas 75–80) ---
  const r75 = reg(75, 'HIPERTENSION', SEC_HTA, '', 'Con razón albúmina creatinina (RAC), vigente', 'HTA + Fecha RAC ≤ 365 días');
  const r76 = reg(76, 'HIPERTENSION', SEC_HTA, '', 'Con velocidad de filtración glomerular estimada (VFGE) vigente', 'HTA + VFG informado con control ≤ 365 días');
  const r77 = reg(77, 'HIPERTENSION', SEC_HTA, '', 'Con velocidad de filtración glomerular estimada (VFGE) y con razón albúmina creatinina (RAC) vigente', 'HTA + RAC vigente + VFG vigente');
  const r78 = reg(78, 'HIPERTENSION', SEC_HTA, '', 'Con presión arterial igual o mayor 160/100 MMHG', 'HTA + (PAS ≥ 160 o PAD ≥ 100)');
  const r79 = reg(79, 'HIPERTENSION', SEC_HTA, '', 'Con diagnóstico de enfermedad renal crónica', 'HTA + Pauta ERC en Etapas G1 a G5');
  const r80 = reg(80, 'HIPERTENSION', SEC_HTA, '', 'Protocolo Hearts', 'HTA + Usando Protocolo HEARTS = Sí');

  // --- TODAS LAS PERSONAS EN PSCV (Row 81 header, data Filas 82–96) ---
  const r82 = reg(82, 'TODAS_PSCV', SEC_ALL, '', 'Sobrepeso: IMC entre 25 y 29.9 <65 años', 'IMC 25.0–29.9 + Edad < 65');
  const r83 = reg(83, 'TODAS_PSCV', SEC_ALL, '', 'Sobrepeso: IMC entre 28 y 31.9 >65 años', 'IMC 28.0–31.9 + Edad ≥ 65');
  const r84 = reg(84, 'TODAS_PSCV', SEC_ALL, '', 'Obesidad: IMC igual o Mayor a 30KG/M2 <65 años', 'IMC ≥ 30.0 + Edad < 65');
  const r85 = reg(85, 'TODAS_PSCV', SEC_ALL, '', 'Obesidad: IMC igual o Mayor a 32KG/M2 >65 años', 'IMC ≥ 32.0 + Edad ≥ 65');
  const r86 = reg(86, 'TODAS_PSCV', SEC_ALL, '', 'Personas en actividad física salud cardiovascular', 'Columna Sedentarismo vacía / sin registro de sedentarismo');
  const r87 = reg(87, 'TODAS_PSCV', SEC_ALL, '', 'Fumador actual', 'Tabaquismo activo (total cohorte PSCV)');

  const G_ERC = 'Enfermedad Renal Crónica (ERC)';
  const r88 = reg(88, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Sin enfermedad renal (S/ERC)', 'Pauta ERC = Sin Enfermedad Renal (S/ERC)');
  const r89 = reg(89, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G1', 'Pauta ERC incluye Etapa G1');
  const r90 = reg(90, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G2', 'Pauta ERC incluye Etapa G2');
  const r91 = reg(91, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G3a', 'Pauta ERC incluye Etapa G3a');
  const r92 = reg(92, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G3b', 'Pauta ERC incluye Etapa G3b');
  const r93 = reg(93, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G4', 'Pauta ERC incluye Etapa G4');
  const r94 = reg(94, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Etapa G5', 'Pauta ERC incluye Etapa G5');
  const r95 = reg(95, 'TODAS_PSCV', SEC_ALL, G_ERC, 'Desconoce si tiene ERC', 'Pauta ERC vacía o No Evaluado');
  const r96 = reg(96, 'TODAS_PSCV', SEC_ALL, G_ERC, 'TOTAL', 'Suma de clasificación ERC (Filas 88 a 95)', {
    sourceKind: 'COMPUESTA',
  });

  // Evaluate active patients
  for (const patient of activePatients) {
    const s = extractPatientRempSignals(patient, refDateMs);

    const pa140 = s.pas !== null && s.pad !== null && s.pas < 140 && s.pad < 90;
    const pa150 = s.pas !== null && s.pad !== null && s.pas < 150 && s.pad < 90;
    const hba7 = s.hba1c !== null && s.hba1c < 7;
    const hba8 = s.hba1c !== null && s.hba1c < 8;
    const hbaMetaPorEdad = (s.edad < 80 && hba7) || (s.edad >= 80 && hba8);
    const ldlUnder70 = s.ldl !== null && s.ldl < 70;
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
    if (s.eap || s.ic) addPatientToRow(r22, patient, s);
    if (tieneErcG1G5) addPatientToRow(r23, patient, s);

    // Sección B
    if (s.hip && pa140 && s.edad < 80) addPatientToRow(r28, patient, s);
    if (s.hip && pa150 && s.edad >= 80) addPatientToRow(r29, patient, s);
    if (s.diab && hba7 && s.edad < 80) addPatientToRow(r30, patient, s);
    if (s.diab && hba8 && s.edad >= 80) addPatientToRow(r31, patient, s);
    if (s.diab && hba7 && pa140 && ldlUnder70) addPatientToRow(r32, patient, s);
    if (s.rcv === 'alto' && ldlUnder70) addPatientToRow(r33, patient, s);

    const iamEmpty = !s.iam;
    const isqEmpty = !s.acvIsq;
    const hemEmpty = !s.acvHem;
    if (s.acidoAcetilsalicilico && (iamEmpty || isqEmpty || hemEmpty) && (s.nefro || s.eap)) {
      addPatientToRow(r34, patient, s);
    }
    if (s.estatina && iamEmpty && isqEmpty && hemEmpty && (s.nefro || s.eap)) {
      addPatientToRow(r35, patient, s);
    }
    if (s.taba && iamEmpty && isqEmpty && hemEmpty) addPatientToRow(r36, patient, s);
    if (s.acidoAcetilsalicilico && s.iam && isqEmpty && hemEmpty) addPatientToRow(r37, patient, s);
    if (s.estatina && s.iam && isqEmpty && hemEmpty) addPatientToRow(r38, patient, s);
    if (s.taba && s.iam && isqEmpty && hemEmpty) addPatientToRow(r39, patient, s);
    if (s.acidoAcetilsalicilico && iamEmpty && (s.acvIsq || s.acvHem)) addPatientToRow(r40, patient, s);
    if (s.estatina && iamEmpty && (s.acvIsq || s.acvHem)) addPatientToRow(r41, patient, s);
    if (s.taba && iamEmpty && (s.acvIsq || s.acvHem)) addPatientToRow(r42, patient, s);

    // Personas con Diabetes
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
      if (s.hba1c !== null && s.hba1c >= 9) addPatientToRow(r56, patient, s);
      if (s.taba) addPatientToRow(r57, patient, s);
      if (tieneErcG1G5 && s.iecaAra2) addPatientToRow(r58, patient, s);
      if (s.ldl !== null) addPatientToRow(r59, patient, s);
      if (s.hipoglicemia3Ep) addPatientToRow(r60, patient, s);
      if (s.riesgoPieVigente === 'bajo') addPatientToRow(r61, patient, s);
      if (s.riesgoPieVigente === 'moderado') addPatientToRow(r62, patient, s);
      if (s.riesgoPieVigente === 'alto') addPatientToRow(r63, patient, s);
      if (s.riesgoPieVigente === 'maximo') addPatientToRow(r64, patient, s);
      if (s.ayudaTecnicaDescarga) addPatientToRow(r67, patient, s);
      if (s.amputadoPieDiab) addPatientToRow(r68, patient, s);
      if (s.hip) addPatientToRow(r69, patient, s);
      if (s.nefro) addPatientToRow(r70, patient, s);
      if (s.acvIsq || s.acvHem) addPatientToRow(r71, patient, s);
      if (s.iam) addPatientToRow(r72, patient, s);
      if (s.retin) addPatientToRow(r73, patient, s);
    }

    // Personas con Hipertensión
    if (s.hip) {
      if (s.racVigente) addPatientToRow(r75, patient, s);
      if (s.vfgVigente) addPatientToRow(r76, patient, s);
      if (s.racVigente && s.vfgVigente) addPatientToRow(r77, patient, s);
      if ((s.pas !== null && s.pas >= 160) || (s.pad !== null && s.pad >= 100)) {
        addPatientToRow(r78, patient, s);
      }
      if (tieneErcG1G5) addPatientToRow(r79, patient, s);
      if (s.protocoloHearts) addPatientToRow(r80, patient, s);
    }

    // Todas las personas en PSCV
    if (s.imc !== null) {
      if (s.imc >= 25 && s.imc <= 29.9 && s.edad < 65) addPatientToRow(r82, patient, s);
      if (s.imc >= 28 && s.imc <= 31.9 && s.edad >= 65) addPatientToRow(r83, patient, s);
      if (s.imc >= 30 && s.edad < 65) addPatientToRow(r84, patient, s);
      if (s.imc >= 32 && s.edad >= 65) addPatientToRow(r85, patient, s);
    }
    if (s.sedentarioVacio) addPatientToRow(r86, patient, s);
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
  }

  // Optional PROCEDIMIENTOS rows (Filas 65, 66 y opcionalmente 67)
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

    if (tipo === 'ulcera de pie diabetico' && db && sim === 'curacion simple ambulatoria') {
      addSyntheticProcedureCount(r65, sx, ed);
    }
    if (tipo === 'ulcera de pie diabetico' && db && cc === 'curacion compleja') {
      addSyntheticProcedureCount(r66, sx, ed);
    }
    if (tipo === 'ulcera de pie diabetico' && db && (desc === 'si' || desc.includes('descarga'))) {
      addSyntheticProcedureCount(r67, sx, ed);
    }
  }

  // Row 96: Composite TOTAL of rows 88..95
  const ercRows = [r88, r89, r90, r91, r92, r93, r94, r95];
  for (const src of ercRows) {
    r96.totals[0] += src.totals[0];
    r96.totals[1] += src.totals[1];
    r96.totals[2] += src.totals[2];
    r96.totalPatients.push(...src.totalPatients);
    r96.malePatients.push(...src.malePatients);
    r96.femalePatients.push(...src.femalePatients);
    for (let j = 0; j < REMP_MATRIX_COLS; j++) {
      r96.matrix[j] += src.matrix[j];
      r96.matrixPatients[j].push(...src.matrixPatients[j]);
    }
  }

  const orderedRows: RempMatrixRow[] = Array.from(rowMap.values())
    .sort((a, b) => a.excelRow - b.excelRow)
    .map(({ seenIds: _seen, ...rest }) => rest);

  const warnings: string[] = [
    'Corrección aplicada respecto al script legado: la Fila 46 ("VARIABLES") ya no se sobrescribe con DM + Insulina (ese conteo corresponde exclusivamente a la Fila 54).',
    'Fila 55 alineada a la glosa oficial DEIS: "En tratamiento con insulina que logra meta con HBA1C según edad" (<7% en <80 años y <8% en ≥80 años).',
    'Fila 67 ("Con ayuda técnica de descarga") incorporada en la estructura oficial REM P4.',
  ];
  if (proceduresRows.length === 0) {
    warnings.push(
      'Filas 65 (Curación Convencional) y 66 (Curación Avanzada) se alimentan de la hoja PROCEDIMIENTOS; puede adjuntarla arriba o incluirla dentro de su plantilla REMP.xlsx.'
    );
  }

  return {
    cutDate,
    activePatientsEvaluated: activePatients.length,
    proceduresRowsEvaluated: proceduresRows.length,
    rows: orderedRows,
    footnoteRow97: REMP_FOOTNOTE_ROW_97,
    auditHighlights: {
      row33UniqueHighRiskLdlUnder70: r33.totals[0],
      row34UniqueAasNoIamAcvNephroOrPad: r34.totals[0],
      row35UniqueStatinNoIamAcvNephroOrPad: r35.totals[0],
      row78HtaSevereBp160_100: r78.totals[0],
      row96TotalErcClassification: r96.totals[0],
    },
    warnings,
  };
}

/**
 * Extracts RempProcedureRecord[] from raw parsed rows of a PROCEDIMIENTOS sheet.
 */
export function extractProceduresFromSheetRows(
  rawRows: Record<string, string | number | boolean | null>[]
): RempProcedureRecord[] {
  const findVal = (row: Record<string, unknown>, candidates: string[]): unknown => {
    const entries = Object.entries(row);
    for (const c of candidates) {
      const nc = normalizeText(c);
      const hit = entries.find(([k]) => normalizeText(k) === nc);
      if (hit) return hit[1];
    }
    for (const c of candidates) {
      const nc = normalizeText(c);
      const hit = entries.find(([k]) => normalizeText(k).includes(nc));
      if (hit) return hit[1];
    }
    return '';
  };

  return rawRows.map((row) => ({
    tipoCuracionCompleja: String(findVal(row, ['Tipo de curación compleja']) ?? ''),
    pacienteDiabetico: String(findVal(row, ['Paciente Diabético']) ?? ''),
    curacionSimpleAmbulatoria: String(findVal(row, ['Curación Simple Ambulatoria']) ?? ''),
    curacionCompleja: String(findVal(row, ['Curación Compleja']) ?? ''),
    ayudaTecnicaDescarga: String(findVal(row, ['Ayuda técnica de descarga', 'Con ayuda técnica de descarga']) ?? ''),
    ulceraVenosa: String(findVal(row, ['Ulcera venosa']) ?? ''),
    sexo: String(findVal(row, ['Sexo']) ?? ''),
    edad: parseNumericCell(findVal(row, ['Edad Expresada en Años', 'Edad'])),
  }));
}

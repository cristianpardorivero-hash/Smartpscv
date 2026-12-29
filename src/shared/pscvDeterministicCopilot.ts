/**
 * Evaluador determinístico local (cero tokens / sin LLM) para PSCV Intelligence PRO.
 * Compatible con: pscv_hearts_ges_motor_reglas.json (v3.0.0 — MINSAL / HEARTS 2.0 / CRM / GES 2026).
 *
 * Privacidad: opera 100% en memoria local sin llamadas de red ni registro de PII.
 */

import motorReglasJsonRaw from './pscv_hearts_ges_motor_reglas.json';
import {
  evaluateFootScreeningSummary,
  evaluateRetinalScreeningSummary,
  getLatestLab,
  isCapturedColumnTruthy,
} from './rulesEngine';
import {
  Patient,
  PatientCopilotClinicalOverrides,
  PatientCopilotStructuredResponse,
} from './types';

export type OperadorRegla =
  | '=='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'in'
  | 'not_in'
  | 'contains'
  | 'is_missing'
  | 'months_since_gt'
  | 'all_true'
  | 'any_true';

export type SeveridadAlerta = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA';

export interface CondicionSimple {
  campo: string;
  op: OperadorRegla;
  valor?: unknown;
}

export interface CondicionGrupo {
  operador_grupo: 'AND' | 'OR';
  reglas: Condicion[];
}

export type Condicion = CondicionSimple | CondicionGrupo;

export interface ReglaClinica {
  id: string;
  prioridad: number;
  categoria: string;
  severidad: SeveridadAlerta;
  condiciones: Condicion[];
  mensaje_clinico: string;
  accion_sugerida: string;
  referencia_guia: string;
  garantia_ges_asociada: string | null;
}

export interface CampoSchema {
  key: string;
  columna_app?: string;
  tipo?: string;
  unidad?: string;
  valores?: string[];
  descripcion?: string;
}

export interface MotorReglasJson {
  metadata: {
    nombre: string;
    version: string;
    fecha_generacion: string;
    aviso_clinico?: string;
    [k: string]: unknown;
  };
  schema_entrada_paciente: {
    campos: CampoSchema[];
    campos_recomendados_2026?: CampoSchema[];
  };
  reglas_motor_decision: ReglaClinica[];
}

export type PacienteNormalizado = Record<string, unknown>;

export interface AlertaEvaluada {
  id: string;
  prioridad: number;
  categoria: string;
  severidad: SeveridadAlerta;
  mensaje_clinico: string;
  accion_sugerida: string;
  referencia_guia: string;
  garantia_ges_asociada: string | null;
}

export interface ResultadoEvaluacionPaciente {
  versionMotor: string;
  fechaEvaluacion: string;
  alertas: AlertaEvaluada[];
  conteoPorSeveridad: Record<SeveridadAlerta, number>;
  garantiasGesSugeridas: string[];
  requiereEvaluacionUrgente: boolean;
}

export const PSCV_HEARTS_GES_MOTOR_V3 = motorReglasJsonRaw as unknown as MotorReglasJson;

const ORDEN_SEVERIDAD: Record<SeveridadAlerta, number> = {
  CRITICA: 0,
  ALTA: 1,
  MEDIA: 2,
  BAJA: 3,
};

const VALORES_VERDADEROS = new Set(['true', 'si', 'sí', '1', 'x', 'yes', 'v', 'verdadero']);
const VALORES_FALSOS = new Set(['false', 'no', '0', 'f', 'falso']);

/**
 * Convierte strings numéricos chilenos (ej. "6,8" o "1.234,5") a number.
 */
function parsearNumero(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val !== 'string') return null;
  const limpio = val.trim();
  if (!limpio) return null;
  // Si trae coma y punto, asume punto de miles y coma decimal; si solo coma, coma decimal.
  const normalizado =
    limpio.includes(',') && limpio.includes('.')
      ? limpio.replace(/\./g, '').replace(',', '.')
      : limpio.replace(',', '.');
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : null;
}

function parsearBooleano(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1 ? true : val === 0 ? false : null;
  if (typeof val !== 'string') return null;
  const s = val.trim().toLowerCase();
  if (!s) return null;
  if (VALORES_VERDADEROS.has(s)) return true;
  if (VALORES_FALSOS.has(s)) return false;
  return null;
}

function parsearFecha(val: unknown): Date | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (!s) return null;

  // Formato DD/MM/YYYY o DD-MM-YYYY habitual en planillas APS Chile
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Formato YYYY-MM-DD interpretado en horario local para evitar desfase UTC
  const isoDateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const d = new Date(Number(isoDateOnly[1]), Number(isoDateOnly[2]) - 1, Number(isoDateOnly[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const iso = new Date(s);
  return Number.isNaN(iso.getTime()) ? null : iso;
}

function mesesTranscurridos(fecha: Date, referencia: Date): number {
  const anios = referencia.getFullYear() - fecha.getFullYear();
  const meses = referencia.getMonth() - fecha.getMonth();
  let total = anios * 12 + meses;
  if (referencia.getDate() < fecha.getDate()) {
    total -= 1;
  }
  return total;
}

function estaAusente(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string' && val.trim() === '') return true;
  return false;
}

/**
 * Mapea una fila cruda (CSV/Excel/objeto de PSCV Intelligence PRO) a las keys internas
 * definidas en `schema_entrada_paciente` del JSON.
 */
export function normalizarFilaPaciente(
  fila: Record<string, unknown>,
  motor: MotorReglasJson
): PacienteNormalizado {
  const out: PacienteNormalizado = {};

  // Permite que la fila ya venga con keys internas o con nombres de columna de la app.
  const todosCampos: CampoSchema[] = [
    ...motor.schema_entrada_paciente.campos,
    ...(motor.schema_entrada_paciente.campos_recomendados_2026 ?? []),
  ];

  for (const campo of todosCampos) {
    let raw: unknown = undefined;
    if (campo.columna_app && campo.columna_app in fila) {
      raw = fila[campo.columna_app];
    } else if (campo.key in fila) {
      raw = fila[campo.key];
    }

    if (estaAusente(raw)) {
      out[campo.key] = null;
      continue;
    }

    switch (campo.tipo) {
      case 'number': {
        const n = parsearNumero(raw);
        out[campo.key] = n;
        break;
      }
      case 'boolean': {
        const b = parsearBooleano(raw);
        out[campo.key] = b;
        break;
      }
      case 'boolean_or_string': {
        const b = parsearBooleano(raw);
        out[campo.key] = b !== null ? b : String(raw).trim();
        break;
      }
      case 'date_or_boolean': {
        const b = parsearBooleano(raw);
        if (b !== null) {
          out[campo.key] = b;
        } else {
          const f = parsearFecha(raw);
          out[campo.key] = f ?? String(raw).trim();
        }
        break;
      }
      case 'enum': {
        out[campo.key] = String(raw).trim().toUpperCase().replace(/\s+/g, '_');
        break;
      }
      default: {
        out[campo.key] = raw;
      }
    }
  }

  return out;
}

function esCondicionGrupo(cond: Condicion): cond is CondicionGrupo {
  return 'operador_grupo' in cond && Array.isArray((cond as CondicionGrupo).reglas);
}

function evaluarCondicionSimple(
  cond: CondicionSimple,
  paciente: PacienteNormalizado,
  fechaReferencia: Date
): boolean {
  const actual = paciente[cond.campo];
  const esperado = cond.valor;

  if (cond.op === 'is_missing') {
    return esperado === false ? !estaAusente(actual) : estaAusente(actual);
  }

  if (estaAusente(actual) && cond.op !== '!=') {
    return false;
  }

  switch (cond.op) {
    case '==': {
      if (typeof esperado === 'boolean') {
        const b = parsearBooleano(actual);
        return b === esperado;
      }
      if (typeof esperado === 'number') {
        const n = parsearNumero(actual);
        return n === esperado;
      }
      return String(actual).trim().toLowerCase() === String(esperado).trim().toLowerCase();
    }

    case '!=': {
      if (estaAusente(actual)) return true;
      if (typeof esperado === 'boolean') {
        const b = parsearBooleano(actual);
        return b !== esperado;
      }
      if (typeof esperado === 'number') {
        const n = parsearNumero(actual);
        return n !== esperado;
      }
      return String(actual).trim().toLowerCase() !== String(esperado).trim().toLowerCase();
    }

    case '>': {
      const a = parsearNumero(actual);
      const b = parsearNumero(esperado);
      return a !== null && b !== null && a > b;
    }

    case '>=': {
      const a = parsearNumero(actual);
      const b = parsearNumero(esperado);
      return a !== null && b !== null && a >= b;
    }

    case '<': {
      const a = parsearNumero(actual);
      const b = parsearNumero(esperado);
      return a !== null && b !== null && a < b;
    }

    case '<=': {
      const a = parsearNumero(actual);
      const b = parsearNumero(esperado);
      return a !== null && b !== null && a <= b;
    }

    case 'in': {
      if (!Array.isArray(esperado)) return false;
      const a = String(actual).trim().toUpperCase().replace(/\s+/g, '_');
      return esperado.some((x) => String(x).trim().toUpperCase().replace(/\s+/g, '_') === a);
    }

    case 'not_in': {
      if (!Array.isArray(esperado)) return false;
      const a = String(actual).trim().toUpperCase().replace(/\s+/g, '_');
      return !esperado.some((x) => String(x).trim().toUpperCase().replace(/\s+/g, '_') === a);
    }

    case 'contains': {
      if (estaAusente(actual) || estaAusente(esperado)) return false;
      return String(actual)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(
          String(esperado)
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
        );
    }

    case 'months_since_gt': {
      const fecha = parsearFecha(actual);
      const umbral = parsearNumero(esperado);
      if (!fecha || umbral === null) return false;
      return mesesTranscurridos(fecha, fechaReferencia) > umbral;
    }

    case 'all_true': {
      if (!Array.isArray(actual)) return false;
      return actual.every((x) => parsearBooleano(x) === true);
    }

    case 'any_true': {
      if (!Array.isArray(actual)) return false;
      return actual.some((x) => parsearBooleano(x) === true);
    }

    default:
      return false;
  }
}

function evaluarCondicion(
  cond: Condicion,
  paciente: PacienteNormalizado,
  fechaReferencia: Date
): boolean {
  if (esCondicionGrupo(cond)) {
    return cond.operador_grupo === 'OR'
      ? cond.reglas.some((r) => evaluarCondicion(r, paciente, fechaReferencia))
      : cond.reglas.every((r) => evaluarCondicion(r, paciente, fechaReferencia));
  }
  return evaluarCondicionSimple(cond, paciente, fechaReferencia);
}

/**
 * Evalúa un paciente (fila cruda o ya normalizada) contra todas las reglas del JSON.
 */
export function evaluarPacientePSCV(
  filaOPaciente: Record<string, unknown>,
  motor: MotorReglasJson = PSCV_HEARTS_GES_MOTOR_V3,
  options?: {
    yaNormalizado?: boolean;
    fechaReferencia?: Date;
  }
): ResultadoEvaluacionPaciente {
  const fechaReferencia = options?.fechaReferencia ?? new Date();
  const paciente = options?.yaNormalizado
    ? filaOPaciente
    : normalizarFilaPaciente(filaOPaciente, motor);

  const alertas: AlertaEvaluada[] = [];

  for (const regla of motor.reglas_motor_decision) {
    const cumple = regla.condiciones.every((c) =>
      evaluarCondicion(c, paciente, fechaReferencia)
    );

    if (cumple) {
      alertas.push({
        id: regla.id,
        prioridad: regla.prioridad,
        categoria: regla.categoria,
        severidad: regla.severidad,
        mensaje_clinico: regla.mensaje_clinico,
        accion_sugerida: regla.accion_sugerida,
        referencia_guia: regla.referencia_guia,
        garantia_ges_asociada: regla.garantia_ges_asociada,
      });
    }
  }

  alertas.sort((a, b) => {
    if (a.prioridad !== b.prioridad) return a.prioridad - b.prioridad;
    return ORDEN_SEVERIDAD[a.severidad] - ORDEN_SEVERIDAD[b.severidad];
  });

  const conteoPorSeveridad: Record<SeveridadAlerta, number> = {
    CRITICA: 0,
    ALTA: 0,
    MEDIA: 0,
    BAJA: 0,
  };
  const setGes = new Set<string>();

  for (const a of alertas) {
    conteoPorSeveridad[a.severidad] += 1;
    if (a.garantia_ges_asociada) {
      for (const g of a.garantia_ges_asociada.split('/')) {
        const limpio = g.trim();
        if (limpio) setGes.add(limpio);
      }
    }
  }

  return {
    versionMotor: motor.metadata.version,
    fechaEvaluacion: fechaReferencia.toISOString(),
    alertas,
    conteoPorSeveridad,
    garantiasGesSugeridas: Array.from(setGes),
    requiereEvaluacionUrgente: alertas.some(
      (a) => a.severidad === 'CRITICA' && a.categoria.includes('Bandera Roja')
    ),
  };
}

// ---------------------------------------------------------------------------
// Adaptador Patient (PSCV Intelligence PRO) -> Schema Motor v3.0.0
// ---------------------------------------------------------------------------

function normText(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function getCapturedString(patient: Patient, keys: string[]): string {
  if (!patient.capturedColumns) return '';
  for (const k of keys) {
    const val = patient.capturedColumns[k]?.value;
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function mapRiskEnum(raw: string | undefined): 'BAJO' | 'MODERADO' | 'ALTO' | 'MUY_ALTO' | null {
  const n = normText(raw);
  if (!n || n.includes('no evaluable')) return null;
  if (n.includes('muy alto')) return 'MUY_ALTO';
  if (n.includes('alto')) return 'ALTO';
  if (n.includes('moderad')) return 'MODERADO';
  if (n.includes('bajo')) return 'BAJO';
  return null;
}

export function mapPatientToDeterministicRow(
  patient: Patient,
  cutDate?: string,
  overrides?: PatientCopilotClinicalOverrides
): Record<string, unknown> {
  const activeDiagnoses = (patient.diagnoses || []).filter((d) => d.isActive);
  const hasDiag = (cat: string) => activeDiagnoses.some((d) => d.category === cat);
  const activeMeds = (patient.medications || []).filter((m) => !m.endedAt);

  const medNamesJoined = activeMeds
    .map((m) => `${m.drugName} ${m.activeIngredient || ''}`.trim())
    .join(' | ');
  const medNormList = activeMeds.map((m) => normText(`${m.drugName} ${m.activeIngredient || ''}`));
  const hasMedToken = (tokens: string[]) =>
    medNormList.some((m) => tokens.some((t) => m.includes(t)));

  const scopedVitals = (patient.vitals || []).filter(
    (v) => !cutDate || !v.measuredAt || v.measuredAt.slice(0, 10) <= cutDate
  );
  const latestVital = (scopedVitals.length > 0 ? scopedVitals : patient.vitals || [])
    .slice()
    .sort((a, b) => (b.measuredAt || '').localeCompare(a.measuredAt || ''))[0];

  const scopedPatientForLabs: Patient = cutDate
    ? {
        ...patient,
        labs: (patient.labs || []).filter((l) => !l.sampledAt || l.sampledAt.slice(0, 10) <= cutDate),
      }
    : patient;

  const latestHbA1c = getLatestLab(scopedPatientForLabs, 'HbA1c');
  const latestColTotal = getLatestLab(scopedPatientForLabs, 'ColesterolTotal');
  const latestHdl = getLatestLab(scopedPatientForLabs, 'HDL');
  const latestLdl = getLatestLab(scopedPatientForLabs, 'LDL');
  const latestTrig = getLatestLab(scopedPatientForLabs, 'Trigliceridos');
  const latestGlicemia = getLatestLab(scopedPatientForLabs, 'Glicemia');
  const latestCreat = getLatestLab(scopedPatientForLabs, 'Creatinina');
  const latestAlb = getLatestLab(scopedPatientForLabs, 'Albumina');
  const latestVfge = getLatestLab(scopedPatientForLabs, 'VFGe');
  const latestRac = getLatestLab(scopedPatientForLabs, 'RAC');
  const latestPotasio = getLatestLab(scopedPatientForLabs, 'Potasio');

  // Fármacos por grupo (combina ficha estructurada + columnas capturadas del Tarjetero sin doble conteo de desplazamientos)
  const capHipo = getCapturedString(patient, ['Hipoglicemiantes Orales']);
  const capIecaRaw = getCapturedString(patient, ['Enalapril, Losartán', 'Enalapril, Losartan']);
  const capIecaIsShiftedHipo = normText(capIecaRaw).includes('hipoglicemiante');
  const capIeca = capIecaIsShiftedHipo ? '' : capIecaRaw;

  const oralHypoMeds = activeMeds
    .filter((m) =>
      [
        'metformina',
        'glibenclamida',
        'glimepirida',
        'gliclazida',
        'vildagliptina',
        'sitagliptina',
        'linagliptina',
        'saxagliptina',
        'empagliflozina',
        'dapagliflozina',
        'canagliflozina',
        'hipoglicemiante',
      ].some((tok) => normText(`${m.drugName} ${m.activeIngredient || ''}`).includes(tok))
    )
    .map((m) => m.drugName);
  if (capHipo) oralHypoMeds.push(capHipo);
  if (capIecaIsShiftedHipo && capIecaRaw) oralHypoMeds.push(capIecaRaw);

  const iecaAraMeds = activeMeds
    .filter((m) =>
      [
        'enalapril',
        'losartan',
        'valsartan',
        'telmisartan',
        'captopril',
        'ramipril',
        'candesartan',
        'olmesartan',
        'irbesartan',
      ].some((tok) => normText(`${m.drugName} ${m.activeIngredient || ''}`).includes(tok))
    )
    .map((m) => m.drugName);
  if (capIeca) iecaAraMeds.push(capIeca);

  const otherBpMeds = activeMeds
    .filter((m) =>
      [
        'amlodipino',
        'nifedipino',
        'hidroclorotiazida',
        'clortalidona',
        'indapamida',
        'espironolactona',
        'carvedilol',
        'bisoprolol',
        'atenolol',
        'propranolol',
        'furosemida',
        'doxazosina',
        'metildopa',
      ].some((tok) => normText(`${m.drugName} ${m.activeIngredient || ''}`).includes(tok))
    )
    .map((m) => m.drugName);
  const capOtherBp = getCapturedString(patient, ['Otros Antihipertensivos']);
  if (capOtherBp) otherBpMeds.push(capOtherBp);

  const hasStatin =
    hasMedToken(['atorvastatina', 'rosuvastatina', 'simvastatina', 'lovastatina', 'pravastatina', 'estatina']) ||
    isCapturedColumnTruthy(patient, ['Estatina']);
  const hasAas =
    hasMedToken(['acetilsalicil', 'aspirina', 'aas']) ||
    isCapturedColumnTruthy(patient, ['Ácido Acetilsalicílico', 'Acido Acetilsalicilico']);
  const hasInsulin =
    hasMedToken(['insulina', 'nph', 'glargina', 'detemir', 'degludec', 'cristalina']) ||
    isCapturedColumnTruthy(patient, ['Insulina']);
  const hasIsglt2 = hasMedToken(['empagliflozina', 'dapagliflozina', 'canagliflozina', 'sglt2', 'isglt2']);
  const hasIdpp4 = hasMedToken(['vildagliptina', 'sitagliptina', 'linagliptina', 'saxagliptina', 'dpp4', 'idpp4']);
  const hasSpironolactone = hasMedToken(['espironolactona']);

  const iamPrevio =
    hasDiag('IAM') || isCapturedColumnTruthy(patient, ['Antecedentes de Infarto (IAM)']);
  const acvIsquemico =
    hasDiag('ACV') ||
    isCapturedColumnTruthy(patient, ['Accidente Cerebro Vascular Isquémico', 'Accidente Cerebro Vascular Isquemico']);
  const acvHemorragico = isCapturedColumnTruthy(patient, [
    'Accidente Cerebro Vascular Hemorragico',
    'Accidente Cerebro Vascular Hemorrágico',
  ]);
  const ecvAterosclerotica =
    iamPrevio ||
    acvIsquemico ||
    hasDiag('EAP') ||
    isCapturedColumnTruthy(patient, [
      'Antec. Enf. CardioVascular Aterosclerótica',
      'Antec. Enf. CardioVascular Aterosclerotica',
      'Enfermedad aórtica aterosclerótica',
      'Enfermedad carotídea',
    ]);

  // Riesgo CV: respeta MUY_ALTO si existe en ficha o si tiene ECV aterosclerótica establecida (HEARTS 2.0)
  const riskBase =
    mapRiskEnum(patient.cvRisk?.recordedRisk) ??
    mapRiskEnum(patient.cvRisk?.recalculatedRisk) ??
    mapRiskEnum(getCapturedString(patient, ['Riesgo Cardiovascular', 'Estratificación Riesgo Actual']));
  const effectiveRisk = ecvAterosclerotica && riskBase !== 'MUY_ALTO' ? 'MUY_ALTO' : riskBase;

  const retinalSummary = cutDate ? evaluateRetinalScreeningSummary(patient, cutDate) : null;
  const footSummary = cutDate ? evaluateFootScreeningSummary(patient, cutDate) : null;

  const activeUlcer =
    patient.foot?.skinStatus === 'Lesión activa' ||
    isCapturedColumnTruthy(patient, ['Ulcera Activa Pie Diabético', 'Úlcera Activa Pie Diabético']);
  const amputatedFoot =
    Boolean(patient.foot?.amputationHistory) ||
    isCapturedColumnTruthy(patient, ['Paciente Amputado Pie Diabético', 'Paciente Amputado Pie Diabetico']);
  const neuropathy =
    patient.foot?.monofilamentLeft === 'Ausente' ||
    patient.foot?.monofilamentLeft === 'Disminuido' ||
    patient.foot?.monofilamentRight === 'Ausente' ||
    patient.foot?.monofilamentRight === 'Disminuido' ||
    isCapturedColumnTruthy(patient, ['Neuropatía Diabética Sensitiva', 'Neuropatia Diabetica Sensitiva']);
  const absentPulses =
    patient.foot?.pulsesStatus === 'Ausentes' ||
    isCapturedColumnTruthy(patient, ['Ausencia de Pulsos']);

  const heartSteps = activeMeds
    .map((m) => {
      if (!m.heartsStep) return null;
      const match = String(m.heartsStep).match(/\d+/);
      return match ? Number(match[0]) : null;
    })
    .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));
  const pasoHeartsActual = heartSteps.length > 0 ? Math.max(...heartSteps) : null;

  const effectiveCutDate = cutDate || new Date().toISOString().slice(0, 10);

  return {
    sexo: patient.sex,
    edad: patient.age,
    cie10_1: activeDiagnoses[0]?.conditionCode || getCapturedString(patient, ['Diagnostico 1 (CIE10)']) || null,
    cie10_2: activeDiagnoses[1]?.conditionCode || getCapturedString(patient, ['Diagnostico 2 (CIE10)']) || null,
    cie10_3: activeDiagnoses[2]?.conditionCode || getCapturedString(patient, ['Diagnostico 3 (CIE10)']) || null,
    rcv_actual: effectiveRisk,
    riesgo_cv: effectiveRisk,
    hba1c: latestHbA1c?.valueNumeric ?? null,
    col_total: latestColTotal?.valueNumeric ?? null,
    peso_kg: latestVital?.weightKg ?? null,
    talla_cm: latestVital?.heightCm ?? null,
    pas: latestVital?.pas ?? null,
    pad: latestVital?.pad ?? null,
    imc: latestVital?.bmi ?? null,
    hdl: latestHdl?.valueNumeric ?? null,
    ldl: latestLdl?.valueNumeric ?? null,
    cc_cm: latestVital?.waistCm ?? null,
    trigliceridos: latestTrig?.valueNumeric ?? null,
    glicemia: latestGlicemia?.valueNumeric ?? null,
    creatinina: latestCreat?.valueNumeric ?? null,
    albumina: latestAlb?.valueNumeric ?? null,
    vfg: latestVfge?.valueNumeric ?? null,
    rac: latestRac?.valueNumeric ?? null,
    fecha_ultimo_ecg: patient.ecgLastAt ? patient.ecgLastAt.slice(0, 10) : null,
    fecha_ultimo_rac: latestRac?.sampledAt ? latestRac.sampledAt.slice(0, 10) : null,
    pauta_erc:
      patient.renal?.gStage && patient.renal.gStage !== 'Sin dato'
        ? `${patient.renal.gStage}/${patient.renal.aStage}`
        : getCapturedString(patient, [
            'Pauta de detección de Enfermedad Renal Crónica',
            'ENFERMEDAD RENAL CRÓNICA - Pauta de detección',
          ]) || null,
    protocolo_hearts:
      pasoHeartsActual !== null ||
      isCapturedColumnTruthy(patient, ['Usando Protocolo Hearts.', 'Usando Protocolo Hearts']),
    hipoglicemias_3_anio: isCapturedColumnTruthy(patient, ['Hipoglicemia (3 Episodios en 1 año)']),
    hipoglicemias_2_anio: isCapturedColumnTruthy(patient, [
      'Hipoglicemia (2 Episodios en 1 año)',
      'Hipoglicemia (3 Episodios en 1 año)',
    ]),
    vigencia_fondo_ojo:
      retinalSummary?.state === 'Vigente'
        ? retinalSummary.examDate || true
        : retinalSummary?.state === 'Vencida'
        ? false
        : patient.retinal?.examDate || null,
    hipoglicemiantes_orales: oralHypoMeds.length > 0 ? oralHypoMeds.join(', ') : null,
    ieca_ara2: iecaAraMeds.length > 0 ? iecaAraMeds.join(', ') : null,
    insulina: hasInsulin,
    estatina: hasStatin,
    aas: hasAas,
    otros_antihipertensivos: otherBpMeds.length > 0 ? otherBpMeds.join(', ') : null,
    sedentarismo: isCapturedColumnTruthy(patient, ['Sedentarismo']),
    tabaquismo:
      Boolean(patient.smoking) || isCapturedColumnTruthy(patient, ['Tabaquismo']),
    dislipidemia:
      hasDiag('Dislipidemia') || isCapturedColumnTruthy(patient, ['Dislipidemia']),
    obesidad:
      hasDiag('Obesidad') ||
      (typeof latestVital?.bmi === 'number' && latestVital.bmi >= 30) ||
      isCapturedColumnTruthy(patient, ['Obesidad']),
    hta: hasDiag('HTA') || isCapturedColumnTruthy(patient, ['Hipertensión', 'Hipertension']),
    dm: hasDiag('DM2') || isCapturedColumnTruthy(patient, ['Diabetes']),
    retinopatia:
      activeDiagnoses.some((d) => normText(d.conditionLabel).includes('retinopat')) ||
      isCapturedColumnTruthy(patient, ['Retinopatía Diabética', 'Retinopatia Diabetica']),
    iam_previo: iamPrevio,
    ulcera_activa_pie: activeUlcer,
    nefropatia:
      hasDiag('ERC') ||
      isCapturedColumnTruthy(patient, ['Nefropatía', 'Nefropatia']),
    eap_pulsos:
      hasDiag('EAP') ||
      absentPulses ||
      patient.foot?.pulsesStatus === 'Disminuidos' ||
      isCapturedColumnTruthy(patient, ['Enfermedad Arterial Periférica (pulsos)']),
    amputado_pie: amputatedFoot,
    neuropatia_sensitiva: neuropathy,
    insuficiencia_cardiaca:
      hasDiag('IC') || isCapturedColumnTruthy(patient, ['Insuficiencia Cardíaca', 'Insuficiencia Cardiaca']),
    ecv_aterosclerotica: ecvAterosclerotica,
    acv_isquemico: acvIsquemico,
    acv_hemorragico: acvHemorragico,
    historia_ulcera_o_amputacion:
      Boolean(patient.foot?.ulcerHistory || patient.foot?.amputationHistory) || activeUlcer || amputatedFoot,
    sensibilidad_protectora_alterada: neuropathy,
    deformidad_pie:
      Boolean(
        patient.foot?.deformities &&
          !normText(patient.foot.deformities).includes('sin deformidad') &&
          !normText(patient.foot.deformities).includes('sin registro')
      ) || isCapturedColumnTruthy(patient, ['Deformidad']),
    ausencia_pulsos: absentPulses,
    // Campos recomendados 2026
    potasio_meq_l:
      overrides?.potasio_meq_l !== undefined && overrides?.potasio_meq_l !== null
        ? overrides.potasio_meq_l
        : latestPotasio?.valueNumeric ?? null,
    deshidratacion_aguda: Boolean(overrides?.deshidratacion_aguda),
    sintomas_dano_organo_blanco: Boolean(overrides?.sintomas_dano_organo_blanco),
    sintomas_catabolicos_dm: Boolean(overrides?.sintomas_catabolicos_dm),
    isglt2: hasIsglt2,
    idpp4: hasIdpp4,
    espironolactona: hasSpironolactone,
    paso_hearts_actual: pasoHeartsActual,
    escala_fragilidad_cfs: overrides?.escala_fragilidad_cfs ?? null,
    num_farmacos: activeMeds.length,
    num_patologias_cronicas: Math.max(activeDiagnoses.length, patient.ecicep?.chronicConditionsCount ?? 0),
    en_dialisis: Boolean(overrides?.en_dialisis),
    embarazo_o_deseo: Boolean(overrides?.embarazo_o_deseo),
    fecha_ultimo_control: patient.lastContactAt ? patient.lastContactAt.slice(0, 10) : null,
    rac_confirmada_3_meses: Boolean(patient.renal?.persistencyChecked),
    // Metadatos auxiliares no destructivos para diagnóstico interno
    _medsSummary: medNamesJoined,
    _footState: footSummary?.state ?? null,
    _cutDate: effectiveCutDate,
  };
}

export function buildDeterministicPatientCopilotResponse(
  patient: Patient,
  cutDate: string,
  overrides?: PatientCopilotClinicalOverrides
): PatientCopilotStructuredResponse {
  const refDate = parsearFecha(cutDate) ?? new Date();
  const row = mapPatientToDeterministicRow(patient, cutDate, overrides);
  const evalResult = evaluarPacientePSCV(row, PSCV_HEARTS_GES_MOTOR_V3, {
    yaNormalizado: false,
    fechaReferencia: refDate,
  });

  const pas = parsearNumero(row.pas);
  const pad = parsearNumero(row.pad);
  const hba1c = parsearNumero(row.hba1c);
  const ldl = parsearNumero(row.ldl);
  const vfg = parsearNumero(row.vfg);
  const rac = parsearNumero(row.rac);
  const potasio = parsearNumero(row.potasio_meq_l);
  const risk = String(row.riesgo_cv || 'No evaluable');
  const hasHta = row.hta === true;
  const hasDm = row.dm === true;
  const isHighOrVeryHigh = risk === 'ALTO' || risk === 'MUY_ALTO' || hasDm || (rac !== null && rac >= 30);

  // Metas y brechas CRM 2026 (Oficio 23429 / HEARTS 2.0 / Vía DM2 Chile 2026)
  const metasYBrechas: PatientCopilotStructuredResponse['metasYBrechas'] = [];

  // 1. Presión Arterial
  const bpMetaLabel =
    patient.age >= 80
      ? 'Individualizada (<150/90 mmHg evitando hipotensión ortostática)'
      : isHighOrVeryHigh
      ? '<130/80 mmHg (HEARTS 2.0 · RCV Alto/Muy Alto/CRM)'
      : '<140/90 mmHg (HEARTS 2.0 · RCV Bajo/Moderado)';
  if (pas !== null && pad !== null) {
    const bpOk =
      patient.age >= 80
        ? pas < 150 && pad < 90
        : isHighOrVeryHigh
        ? pas < 130 && pad < 80
        : pas < 140 && pad < 90;
    metasYBrechas.push({
      parametro: 'Presión Arterial (PA)',
      valorActual: `${pas}/${pad} mmHg`,
      metaMinsal: bpMetaLabel,
      estado: bpOk ? 'Compensado' : 'Descompensado',
    });
  } else if (hasHta) {
    metasYBrechas.push({
      parametro: 'Presión Arterial (PA)',
      valorActual: 'Sin registro vigente',
      metaMinsal: bpMetaLabel,
      estado: 'Sin dato',
    });
  }

  // 2. HbA1c (si tiene DM2 o dato disponible)
  if (hasDm || hba1c !== null) {
    const hba1cMax = patient.age >= 80 ? 8.0 : 6.99;
    const hba1cMetaLabel =
      patient.age >= 80
        ? '7,0% – 8,0% (≥80 años / individualizar según fragilidad)'
        : patient.age < 45
        ? '6,0% – 7,0% (<45 años · Oficio 23429/2026)'
        : '<7,0% (45–79 años · Oficio 23429/2026)';
    metasYBrechas.push({
      parametro: 'Hemoglobina Glicosilada (HbA1c)',
      valorActual: hba1c !== null ? `${hba1c}%` : 'Sin registro',
      metaMinsal: hba1cMetaLabel,
      estado: hba1c === null ? 'Sin dato' : hba1c <= hba1cMax ? 'Compensado' : 'Descompensado',
    });
  }

  // 3. Colesterol LDL (HEARTS 2.0 nov 2026)
  const ldlLimit = risk === 'MUY_ALTO' ? 55 : risk === 'ALTO' ? 70 : 100;
  const ldlMetaLabel =
    risk === 'MUY_ALTO'
      ? '<55 mg/dL (RCV Muy Alto · HEARTS 2.0)'
      : risk === 'ALTO'
      ? '<70 mg/dL (RCV Alto · HEARTS 2.0)'
      : '<100 mg/dL (RCV Bajo/Moderado · HEARTS 2.0)';
  metasYBrechas.push({
    parametro: 'Colesterol LDL',
    valorActual: ldl !== null ? `${ldl} mg/dL` : 'Sin registro',
    metaMinsal: ldlMetaLabel,
    estado: ldl === null ? 'Sin dato' : ldl < ldlLimit ? 'Compensado' : 'Descompensado',
  });

  // 4. Función Renal (VFGe y RAC)
  metasYBrechas.push({
    parametro: 'Función Renal (VFGe / RAC)',
    valorActual: `${vfg !== null ? `VFGe ${vfg} mL/min` : 'VFGe s/dato'} · ${
      rac !== null ? `RAC ${rac} mg/g` : 'RAC s/dato'
    }`,
    metaMinsal: 'VFGe ≥60 mL/min/1,73m² y RAC <30 mg/g',
    estado:
      vfg === null && rac === null
        ? 'Sin dato'
        : (vfg !== null && vfg < 60) || (rac !== null && rac >= 30)
        ? 'Descompensado'
        : 'Compensado',
  });

  // 5. Potasio si existe
  if (potasio !== null) {
    metasYBrechas.push({
      parametro: 'Potasio Plasmático (K+)',
      valorActual: `${potasio} mEq/L`,
      metaMinsal: '3,5 – 5,0 mEq/L (≥6,0 mEq/L urgencia UEH)',
      estado: potasio >= 3.5 && potasio <= 5.0 ? 'Compensado' : 'Descompensado',
    });
  }

  // 6. Tamizajes DM2 (Pie Diabético y Fondo de Ojo)
  if (hasDm) {
    const footSum = evaluateFootScreeningSummary(patient, cutDate);
    const retSum = evaluateRetinalScreeningSummary(patient, cutDate);
    metasYBrechas.push({
      parametro: 'Evaluación Pie Diabético',
      valorActual:
        footSum.state === 'Sin registro'
          ? 'Sin registro'
          : `${footSum.state} (${footSum.riskLabel}${footSum.assessedAt ? ` · ${footSum.assessedAt.slice(0, 10)}` : ''})`,
      metaMinsal: 'Evaluación vigente según categoría de riesgo IWGDF/MINSAL',
      estado:
        footSum.state === 'Vigente'
          ? 'Compensado'
          : footSum.state === 'Sin registro'
          ? 'Sin dato'
          : 'Descompensado',
    });
    metasYBrechas.push({
      parametro: 'Fondo de Ojo / Retinografía',
      valorActual:
        retSum.state === 'Sin registro'
          ? 'Sin registro'
          : `${retSum.statusLabel}${retSum.examDate ? ` · ${retSum.examDate.slice(0, 10)}` : ''}`,
      metaMinsal: 'Tamizaje vigente (anual o ≤24m si negativo · GES 7)',
      estado:
        retSum.state === 'Vigente'
          ? 'Compensado'
          : retSum.state === 'Sin registro'
          ? 'Sin dato'
          : 'Descompensado',
    });
  }

  // Resumen clínico determinístico
  const diagNames = (patient.diagnoses || [])
    .filter((d) => d.isActive)
    .map((d) => d.category)
    .join(', ');
  const totalAlerts = evalResult.alertas.length;
  const { CRITICA, ALTA, MEDIA, BAJA } = evalResult.conteoPorSeveridad;

  const resumenClinico =
    totalAlerts === 0
      ? `Evaluación determinística v${evalResult.versionMotor} al corte ${cutDate}: usuario de ${patient.age} años (${patient.sex}) con diagnósticos [${diagNames || 'sin diagnósticos activos'}] y RCV ${risk.replace('_', ' ')}. No se activaron alertas críticas ni brechas activas en las 26 reglas del motor MINSAL / HEARTS 2.0 / CRM / GES 2026.`
      : `${evalResult.requiereEvaluacionUrgente ? 'ATENCIÓN PRIORITARIA — BANDERA ROJA ACTIVA: ' : ''}Evaluación determinística v${evalResult.versionMotor} al corte ${cutDate} para usuario de ${patient.age} años (${patient.sex}) con [${diagNames || 'PSCV'}] y RCV ${risk.replace('_', ' ')}. Se activaron ${totalAlerts} regla(s) clínica(s): ${CRITICA} crítica(s), ${ALTA} alta(s), ${MEDIA} media(s) y ${BAJA} preventiva(s).${
          evalResult.garantiasGesSugeridas.length > 0
            ? ` Garantías GES relacionadas: ${evalResult.garantiasGesSugeridas.join(', ')}.`
            : ''
        }`;

  // Alertas de inercia / seguridad farmacológica
  const safetyAndInertiaAlerts = evalResult.alertas.filter(
    (a) =>
      a.categoria.includes('Seguridad') ||
      a.categoria.includes('Ajuste Renal') ||
      a.categoria.includes('HEARTS') ||
      a.categoria.includes('Prevención Secundaria') ||
      a.categoria.includes('Bandera Roja')
  );
  const alertasInercia =
    safetyAndInertiaAlerts.length > 0
      ? safetyAndInertiaAlerts
          .map((a) => `[${a.id} · ${a.severidad}] ${a.mensaje_clinico} ${a.accion_sugerida}`)
          .join(' ')
      : 'Sin alertas activas de seguridad farmacológica, doble bloqueo SRAA, retiro de Glibenclamida ni inercia terapéutica crítica según las reglas evaluadas.';

  // Plan de cuidados sugerido
  const planCuidadosSugerido =
    evalResult.alertas.length > 0
      ? evalResult.alertas.map((a) => `[${a.severidad} · ${a.id}] ${a.accion_sugerida}`)
      : [
          risk === 'ALTO' || risk === 'MUY_ALTO'
            ? 'Mantener control cardiovascular cada 3 meses y laboratorios/ECG semestrales según Vía Clínica HEARTS 2.0.'
            : risk === 'MODERADO'
            ? 'Mantener control cardiovascular cada 4 a 6 meses con laboratorios anuales y refuerzo de adherencia.'
            : 'Mantener control cardiovascular cada 6 a 12 meses y consejería de estilos de vida saludables.',
          'Considerar dispensación farmacológica hasta por 3 meses en usuarios compensados y adherentes.',
        ];

  // Consejería personalizada determinística
  const counselingParts: string[] = [];
  if (evalResult.requiereEvaluacionUrgente) {
    counselingParts.push(
      'Consulte de inmediato ante dolor torácico, falta de aire, déficit neurológico, debilidad muscular marcada o signos de infección en pie.'
    );
  }
  if (vfg !== null && vfg < 30) {
    counselingParts.push(
      'Por su función renal (ERC etapa 4–5), evite estrictamente la sal rica en potasio y reduzca alimentos altos en sodio; consulte antes de tomar antiinflamatorios.'
    );
  } else if (hasHta) {
    counselingParts.push(
      'Reduzca el consumo de sal (puede considerar sal baja en sodio / rica en potasio si su función renal lo permite), mantenga su toma diaria de medicamentos sin suspenderlos al normalizar la presión y realice actividad física regular.'
    );
  }
  if (row.isglt2 === true || (typeof row.ieca_ara2 === 'string' && normText(row.ieca_ara2).includes('losart'))) {
    counselingParts.push(
      'Regla de días de enfermedad: frente a vómitos, diarrea intensa o deshidratación aguda, consulte para pausar temporalmente Losartán y/o empagliflozina/dapagliflozina hasta recuperarse.'
    );
  }
  if (hasDm) {
    counselingParts.push(
      'Revise diariamente sus pies (planta y espacios entre dedos), use calzado cómodo sin costuras internas y mantenga al día su examen anual de Fondo de Ojo.'
    );
  }
  if (row.tabaquismo === true && patient.age >= 25) {
    counselingParts.push(
      'Usted cuenta con acceso garantizado al programa GES N°90 de cesación del consumo de tabaco en su establecimiento de Atención Primaria.'
    );
  }
  if (counselingParts.length === 0) {
    counselingParts.push(
      'Mantenga adherencia diaria a sus medicamentos crónicos, alimentación cardioprotectora, actividad física adaptada y asistencia a sus controles programados del PSCV.'
    );
  }

  const uniqueRefs = Array.from(new Set(evalResult.alertas.map((a) => a.referencia_guia)));
  const fuenteNormativa =
    uniqueRefs.length > 0
      ? `Motor Determinístico v${evalResult.versionMotor} (${uniqueRefs.join(' · ')})`
      : `Motor Determinístico v${evalResult.versionMotor} · MINSAL / HEARTS 2.0 (Ord. 30851) / Oficio 23429 CRM / Vía DM2 Chile 2026 / GES 2026`;

  return {
    resumenClinico,
    metasYBrechas,
    alertasInercia,
    planCuidadosSugerido,
    consegeriaPaciente: counselingParts.join(' '),
    fuenteNormativa,
    modoMotor: 'deterministico_local',
    avisoClinico: PSCV_HEARTS_GES_MOTOR_V3.metadata.aviso_clinico,
    evaluacionDeterministica: evalResult,
  };
}

export interface DeterministicCohortRuleSummary {
  versionMotor: string;
  cutDate: string;
  evaluatedPatients: number;
  urgentRedFlagPatients: number;
  severityTotals: Record<SeveridadAlerta, number>;
  ruleCounts: Array<{
    id: string;
    categoria: string;
    severidad: SeveridadAlerta;
    count: number;
    referencia_guia: string;
    garantia_ges_asociada: string | null;
    mensaje_clinico: string;
    accion_sugerida: string;
  }>;
  gesCounts: Record<string, number>;
}

/**
 * Ejecuta el motor determinístico v3.0.0 sobre toda una cohorte activa (agregado 100% anónimo, sin PII).
 */
export function evaluateCohortWithDeterministicEngine(
  patients: Patient[],
  cutDate: string
): DeterministicCohortRuleSummary {
  const refDate = parsearFecha(cutDate) ?? new Date();
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const severityTotals: Record<SeveridadAlerta, number> = {
    CRITICA: 0,
    ALTA: 0,
    MEDIA: 0,
    BAJA: 0,
  };
  let urgentRedFlagPatients = 0;
  const gesCounts: Record<string, number> = {};
  const ruleMap = new Map<
    string,
    {
      id: string;
      categoria: string;
      severidad: SeveridadAlerta;
      count: number;
      referencia_guia: string;
      garantia_ges_asociada: string | null;
      mensaje_clinico: string;
      accion_sugerida: string;
    }
  >();

  for (const p of active) {
    const row = mapPatientToDeterministicRow(p, cutDate);
    const res = evaluarPacientePSCV(row, PSCV_HEARTS_GES_MOTOR_V3, {
      yaNormalizado: false,
      fechaReferencia: refDate,
    });
    if (res.requiereEvaluacionUrgente) urgentRedFlagPatients += 1;
    severityTotals.CRITICA += res.conteoPorSeveridad.CRITICA;
    severityTotals.ALTA += res.conteoPorSeveridad.ALTA;
    severityTotals.MEDIA += res.conteoPorSeveridad.MEDIA;
    severityTotals.BAJA += res.conteoPorSeveridad.BAJA;

    for (const g of res.garantiasGesSugeridas) {
      gesCounts[g] = (gesCounts[g] ?? 0) + 1;
    }
    for (const a of res.alertas) {
      const prev = ruleMap.get(a.id);
      if (prev) {
        prev.count += 1;
      } else {
        ruleMap.set(a.id, {
          id: a.id,
          categoria: a.categoria,
          severidad: a.severidad,
          count: 1,
          referencia_guia: a.referencia_guia,
          garantia_ges_asociada: a.garantia_ges_asociada,
          mensaje_clinico: a.mensaje_clinico,
          accion_sugerida: a.accion_sugerida,
        });
      }
    }
  }

  const ruleCounts = Array.from(ruleMap.values()).sort((a, b) => {
    if (ORDEN_SEVERIDAD[a.severidad] !== ORDEN_SEVERIDAD[b.severidad]) {
      return ORDEN_SEVERIDAD[a.severidad] - ORDEN_SEVERIDAD[b.severidad];
    }
    return b.count - a.count;
  });

  return {
    versionMotor: PSCV_HEARTS_GES_MOTOR_V3.metadata.version,
    cutDate,
    evaluatedPatients: active.length,
    urgentRedFlagPatients,
    severityTotals,
    ruleCounts,
    gesCounts,
  };
}

export interface PatientRedFlagSummary {
  patient: Patient;
  requiereEvaluacionUrgente: boolean;
  redFlagAlerts: AlertaEvaluada[];
  criticalAlerts: AlertaEvaluada[];
  highAlertsCount: number;
  garantiasGesSugeridas: string[];
}

/**
 * Identifica localmente (sin red ni PII externa) los pacientes activos con Banderas Rojas urgentes (R01–R03)
 * o alertas de severidad CRITICA según el Motor Determinístico v3.0.0.
 */
export function evaluatePatientsRedFlags(
  patients: Patient[],
  cutDate: string
): PatientRedFlagSummary[] {
  const refDate = parsearFecha(cutDate) ?? new Date();
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const results: PatientRedFlagSummary[] = [];

  for (const patient of active) {
    const row = mapPatientToDeterministicRow(patient, cutDate);
    const evalRes = evaluarPacientePSCV(row, PSCV_HEARTS_GES_MOTOR_V3, {
      yaNormalizado: false,
      fechaReferencia: refDate,
    });
    const redFlagAlerts = evalRes.alertas.filter(
      (a) => a.severidad === 'CRITICA' && a.categoria.includes('Bandera Roja')
    );
    const criticalAlerts = evalRes.alertas.filter((a) => a.severidad === 'CRITICA');
    if (criticalAlerts.length === 0) continue;

    results.push({
      patient,
      requiereEvaluacionUrgente: evalRes.requiereEvaluacionUrgente,
      redFlagAlerts,
      criticalAlerts,
      highAlertsCount: evalRes.conteoPorSeveridad.ALTA,
      garantiasGesSugeridas: evalRes.garantiasGesSugeridas,
    });
  }

  results.sort((a, b) => {
    if (a.requiereEvaluacionUrgente !== b.requiereEvaluacionUrgente) {
      return a.requiereEvaluacionUrgente ? -1 : 1;
    }
    if (a.redFlagAlerts.length !== b.redFlagAlerts.length) {
      return b.redFlagAlerts.length - a.redFlagAlerts.length;
    }
    if (a.criticalAlerts.length !== b.criticalAlerts.length) {
      return b.criticalAlerts.length - a.criticalAlerts.length;
    }
    return a.patient.fullName.localeCompare(b.patient.fullName, 'es');
  });

  return results;
}


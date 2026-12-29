import crypto from 'crypto';
import {
  addChileanBusinessDaysIso,
  buildDefaultDpiaAssessments,
  buildDefaultRatRecords,
  computeCsirtDeadlines,
} from '../shared/chileanGovernance';
import {
  addDaysIso,
  CLINICAL_RULES_SEED,
  computeExamValidity,
  daysBetween,
  evaluateDM2Compensation,
  evaluateHTACompensation,
  evaluateLDLCompensation,
  evaluateRenalStatus,
  generatePatientNeeds,
  getLatestLab,
  NORMATIVE_DOCUMENTS_SEED,
  recalculateCVRisk,
} from '../shared/rulesEngine';
import { LockoutRecord } from './auth';
import { UserMfaRecord } from './totp';
import { RoleOverrideRecord } from '../shared/roleAccess';
import {
  Appointment,
  AppointmentStage,
  ArcopRequest,
  AuditLogEntry,
  ClinicalEncounter,
  ClinicalNeed,
  ClinicalRule,
  Cohort,
  DataQualityIssue,
  Diagnosis,
  DpiaAssessment,
  FootAssessment,
  GESTracking,
  ImportJob,
  Institution,
  InstitutionalTarget,
  LaboratoryResult,
  Medication,
  NormativeDocument,
  NotificationItem,
  Patient,
  PrivacyGovernanceConfig,
  ProcessingActivityRecord,
  Referral,
  REMSnapshot,
  RescueProcess,
  RetinalScreening,
  RiskCategory,
  RoleCode,
  Sector,
  SecurityIncident,
  UserAccount,
  VitalSign,
} from '../shared/types';

export interface DatabaseState {
  demoMode: boolean;
  lastUpdatedAt: string;
  defaultCutDate: string;
  institutions: Institution[];
  sectors: Sector[];
  users: UserAccount[];
  patients: Patient[];
  clinicalNeeds: ClinicalNeed[];
  appointments: Appointment[];
  rescues: RescueProcess[];
  cohorts: Cohort[];
  clinicalRules: ClinicalRule[];
  normativeDocuments: NormativeDocument[];
  dataQualityIssues: DataQualityIssue[];
  importJobs: ImportJob[];
  remSnapshots: REMSnapshot[];
  institutionalTargets: InstitutionalTarget[];
  notifications: NotificationItem[];
  auditLogs: AuditLogEntry[];
  privacyPolicy: PrivacyGovernanceConfig;
  arcopRequests: ArcopRequest[];
  securityIncidents: SecurityIncident[];
  ratRecords?: ProcessingActivityRecord[];
  dpiaAssessments?: DpiaAssessment[];
  authCredentials?: Record<string, string>;
  mfaSecrets?: Record<string, UserMfaRecord>;
  authLockouts?: Record<string, LockoutRecord>;
  roleOverrides?: Partial<Record<RoleCode, RoleOverrideRecord>>;
  pseudonymSalt?: string;
}

export function buildDefaultPrivacyPolicy(cutDate = '2026-12-02'): PrivacyGovernanceConfig {
  return {
    allowExternalAi: true,
    dlpMode: 'BLOQUEAR',
    minimizeSensitiveExcelColumns: true,
    retentionYears: 15,
    legalBasisSummary:
      'Prestación de salud y gestión sanitaria institucional (Ley N° 20.584 Art. 12-13, DS N° 41 MINSAL y Ley N° 21.719 Art. 16 ter).',
    dpoContact: 'seguridad.informacion@hospitalcurepto.ssmaule.cl',
    internationalTransferNotice:
      'PSCV Copilot solo transfiere estadísticas agregadas anonimizadas con filtro DLP activo en servidor; prohibido ingresar RUT, nombres o teléfonos.',
    updatedAt: `${cutDate}T08:00:00Z`,
    updatedBy: 'Ing. Marcos Villalobos',
  };
}

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const FIRST_NAMES_F = [
  'María', 'Carmen', 'Rosa', 'Patricia', 'Elena', 'Juana', 'Margarita', 'Claudia',
  'Verónica', 'Gloria', 'Teresa', 'Lucía', 'Beatriz', 'Soledad', 'Marcela', 'Adriana',
  'Ximena', 'Lorena', 'Raquel', 'Silvia', 'Angélica', 'Isabel', 'Marta', 'Paola',
];

const FIRST_NAMES_M = [
  'José', 'Juan', 'Luis', 'Carlos', 'Manuel', 'Pedro', 'Jorge', 'Héctor',
  'Sergio', 'Roberto', 'Raúl', 'Mario', 'Fernando', 'Patricio', 'Eduardo', 'Arturo',
  'Claudio', 'Rodrigo', 'Hernán', 'Víctor', 'Miguel', 'Óscar', 'Francisco', 'Mauricio',
];

const LAST_NAMES = [
  'Rojas', 'González', 'Muñoz', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Silva',
  'Martínez', 'Sepúlveda', 'Morales', 'Rodríguez', 'López', 'Fuentes', 'Hernández',
  'Torres', 'Araya', 'Flores', 'Espinoza', 'Valenzuela', 'Castillo', 'Tapia',
  'Reyes', 'Gutiérrez', 'Castro', 'Vargas', 'Álvarez', 'Vásquez', 'Salazar', 'Bravo',
];

const PROFESSIONALS = [
  { name: 'Dra. Valentina Núñez', role: 'Médico' },
  { name: 'Dr. Matías Quezada', role: 'Médico' },
  { name: 'EU Camila Berríos', role: 'Enfermería' },
  { name: 'EU Sebastián Orellana', role: 'Enfermería' },
  { name: 'Nut. Daniela Lagos', role: 'Nutricionista' },
  { name: 'Pod. Carolina Méndez', role: 'Podología' },
  { name: 'TS Francisca Poblete', role: 'Profesional ECICEP' },
];

export function buildCureptoSeedState(): DatabaseState {
  const rng = createRng(20261202);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const randInt = (min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;
  const cutDate = '2026-12-02';

  const institutions: Institution[] = [
    {
      id: 'inst-curepto',
      deisCode: '116102',
      name: 'Hospital de Curepto',
      type: 'Hospital Comunitario',
      healthService: 'Servicio de Salud Maule',
      commune: 'Curepto',
      isActive: true,
    },
    {
      id: 'inst-licanten',
      deisCode: '116304',
      name: 'CESFAM Licantén (Red Costera)',
      type: 'CESFAM',
      healthService: 'Servicio de Salud Maule',
      commune: 'Licantén',
      isActive: true,
    },
  ];

  const sectors: Sector[] = [
    { id: 'sec-cur-urb', institutionId: 'inst-curepto', code: 'CUR-U1', name: 'Urbano Curepto', rurality: 'Urbano' },
    { id: 'sec-cur-gua', institutionId: 'inst-curepto', code: 'CUR-R1', name: 'Gualleco', rurality: 'Rural' },
    { id: 'sec-cur-hua', institutionId: 'inst-curepto', code: 'CUR-R2', name: 'Huaquén', rurality: 'Rural' },
    { id: 'sec-cur-rap', institutionId: 'inst-curepto', code: 'CUR-R3', name: 'Rapilermo', rurality: 'Rural' },
    { id: 'sec-cur-doc', institutionId: 'inst-curepto', code: 'CUR-R4', name: 'Docamávida', rurality: 'Rural' },
    { id: 'sec-lic-1', institutionId: 'inst-licanten', code: 'LIC-U1', name: 'Sector Urbano Licantén', rurality: 'Urbano' },
    { id: 'sec-lic-2', institutionId: 'inst-licanten', code: 'LIC-R1', name: 'Sector Iloca / Lora', rurality: 'Rural' },
  ];

  const users: UserAccount[] = [
    {
      id: 'usr-ref',
      institutionId: 'inst-curepto',
      roleCode: 'REFERENTE_PSCV',
      sectorId: null,
      fullName: 'Dra. Valentina Núñez',
      email: 'vnunez@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: true,
      lastLoginAt: '2026-12-02T08:15:00Z',
    },
    {
      id: 'usr-adm',
      institutionId: 'inst-curepto',
      roleCode: 'ADMIN_INSTITUCIONAL',
      sectorId: null,
      fullName: 'Ing. Cristian Pardo',
      email: 'admin.tic@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: true,
      lastLoginAt: '2026-12-02T08:00:00Z',
    },
    {
      id: 'usr-enf',
      institutionId: 'inst-curepto',
      roleCode: 'ENFERMERIA',
      sectorId: 'sec-cur-gua',
      fullName: 'EU Camila Berríos',
      email: 'cberrios@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: false,
      lastLoginAt: '2026-12-01T17:30:00Z',
    },
    {
      id: 'usr-ecicep',
      institutionId: 'inst-curepto',
      roleCode: 'PROFESIONAL_ECICEP',
      sectorId: null,
      fullName: 'TS Francisca Poblete',
      email: 'fpoblete@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: false,
      lastLoginAt: '2026-12-01T15:10:00Z',
    },
    {
      id: 'usr-some',
      institutionId: 'inst-curepto',
      roleCode: 'SOME',
      sectorId: null,
      fullName: 'Sra. Paulina Garrido',
      email: 'some@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: false,
      lastLoginAt: '2026-12-02T07:50:00Z',
    },
    {
      id: 'usr-est',
      institutionId: 'inst-curepto',
      roleCode: 'ESTADISTICA',
      sectorId: null,
      fullName: 'Téc. Rodrigo Alarcón',
      email: 'estadistica@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: true,
      lastLoginAt: '2026-12-01T16:40:00Z',
    },
    {
      id: 'usr-aud',
      institutionId: 'inst-curepto',
      roleCode: 'AUDITOR',
      sectorId: null,
      fullName: 'Abg. Sofía Verdugo',
      email: 'auditoria@ssmaule.demo',
      isActive: true,
      mfaEnabled: true,
      lastLoginAt: '2026-11-30T11:20:00Z',
    },
    {
      id: 'usr-qf',
      institutionId: 'inst-curepto',
      roleCode: 'QUIMICO_FARMACEUTICO',
      sectorId: null,
      fullName: 'QF Sebastián Contreras',
      email: 'qf.fofar@hospitalcurepto.demo',
      isActive: true,
      mfaEnabled: true,
      lastLoginAt: '2026-12-02T08:10:00Z',
    },
  ];

  const patients: Patient[] = [];
  const appointments: Appointment[] = [];
  const rescues: RescueProcess[] = [];
  const dqIssues: DataQualityIssue[] = [];

  const totalPatients = 74; // 60 Hospital de Curepto + 14 CESFAM Licantén

  for (let i = 0; i < totalPatients; i++) {
    const isCurepto = i < 60;
    const institutionId = isCurepto ? 'inst-curepto' : 'inst-licanten';
    const instSectors = sectors.filter((s) => s.institutionId === institutionId);
    const hasMissingSector = i === 19; // realistic data quality issue
    const sector = hasMissingSector ? null : instSectors[i % instSectors.length];

    const sex: 'Femenino' | 'Masculino' = rng() > 0.45 ? 'Femenino' : 'Masculino';
    const firstName = sex === 'Femenino' ? pick(FIRST_NAMES_F) : pick(FIRST_NAMES_M);
    const lastName1 = pick(LAST_NAMES);
    const lastName2 = pick(LAST_NAMES);
    const fullName = `${firstName} ${lastName1} ${lastName2}`;

    const age = i < 12 ? randInt(34, 52) : i < 48 ? randInt(53, 74) : randInt(75, 88);
    const birthYear = 2026 - age;
    const birthDate = `${birthYear}-${String(randInt(1, 12)).padStart(2, '0')}-${String(randInt(1, 28)).padStart(2, '0')}`;
    const rutNum = 99000 + i * 17;
    const rutMasked = `${String(rutNum).slice(0, 2)}.${String(rutNum).slice(2, 5)}.xxx-${(i % 9) + 1}`;
    const id = `pat-${String(i + 1).padStart(3, '0')}`;

    const programStatus: Patient['programStatus'] = i >= 57 && i < 60 ? 'Pasivo' : i === 73 ? 'Trasladado' : 'Activo';

    const hasHTA = rng() > 0.14;
    const hasDM2 = rng() > 0.42;
    const hasDyslip = rng() > 0.35;
    const hasSecondary = rng() > 0.84;
    const hasERC = rng() > 0.82;

    const diagnoses: Diagnosis[] = [];
    if (hasHTA || (!hasDM2 && !hasDyslip)) {
      diagnoses.push({
        id: `dx-${id}-hta`,
        conditionCode: 'I10',
        conditionLabel: 'Hipertensión esencial (primaria)',
        category: 'HTA',
        diagnosedAt: `${randInt(2014, 2023)}-04-10`,
        isActive: true,
        source: 'SIDRA / Ficha APS',
      });
    }
    if (hasDM2) {
      diagnoses.push({
        id: `dx-${id}-dm2`,
        conditionCode: 'E11',
        conditionLabel: 'Diabetes Mellitus tipo 2',
        category: 'DM2',
        diagnosedAt: `${randInt(2015, 2024)}-06-18`,
        isActive: true,
        source: 'SIDRA / Ficha APS',
      });
    }
    if (hasDyslip) {
      diagnoses.push({
        id: `dx-${id}-dlp`,
        conditionCode: 'E78.5',
        conditionLabel: 'Dislipidemia mixta / Hipercolesterolemia',
        category: 'Dislipidemia',
        diagnosedAt: `${randInt(2016, 2024)}-08-05`,
        isActive: true,
        source: 'PSCV',
      });
    }
    if (hasSecondary) {
      const secCat = rng() > 0.5 ? 'IAM' : 'ACV';
      diagnoses.push({
        id: `dx-${id}-sec`,
        conditionCode: secCat === 'IAM' ? 'I25.2' : 'I63.9',
        conditionLabel: secCat === 'IAM' ? 'Cardiopatía isquémica / Antecedente IAM' : 'Antecedente ACV isquémico',
        category: secCat,
        diagnosedAt: `${randInt(2018, 2024)}-03-22`,
        isActive: true,
        source: 'Epicrisis Hospital Talca / Curicó',
      });
    }
    if (hasERC) {
      diagnoses.push({
        id: `dx-${id}-erc`,
        conditionCode: 'N18.3',
        conditionLabel: 'Enfermedad Renal Crónica confirmada',
        category: 'ERC',
        diagnosedAt: `${randInt(2021, 2025)}-02-14`,
        isActive: true,
        source: 'Vía Clínica ERC',
      });
    }

    const isMissed = i % 6 === 0 && programStatus === 'Activo';
    const daysAgoLast = isMissed ? randInt(195, 310) : randInt(12, 130);
    const lastContactDate = addDaysIso(cutDate, -daysAgoLast);

    // Build longitudinal vitals (4 timepoints over ~12 months)
    const vitals: VitalSign[] = [];
    const basePas = i === 3 ? 184 : rng() > 0.34 ? randInt(118, 136) : randInt(142, 166);
    const basePad = i === 3 ? 106 : basePas >= 140 ? randInt(86, 98) : randInt(70, 84);
    const heightCm = sex === 'Femenino' ? randInt(152, 166) : randInt(164, 178);
    const weightKg = randInt(62, 98);

    [270, 180, 90, 0].forEach((offsetDays, idx) => {
      const mDate = addDaysIso(lastContactDate, -offsetDays);
      if (i === 23 && idx === 3) return; // missing recent vital for non-evaluable test case
      const delta = idx === 3 ? 0 : randInt(-8, 10);
      const pas = Math.max(100, basePas + delta);
      const pad = Math.max(60, basePad + Math.round(delta / 2));
      const w = weightKg + (idx === 3 ? 0 : randInt(-2, 2));
      const bmi = Math.round((w / ((heightCm / 100) ** 2)) * 10) / 10;
      vitals.push({
        id: `vit-${id}-${idx}`,
        measuredAt: `${mDate}T10:30:00Z`,
        pas,
        pad,
        method: idx === 3 && pas >= 145 ? 'Seriada' : 'Estándar consulta',
        weightKg: w,
        heightCm,
        bmi,
        waistCm: sex === 'Femenino' ? randInt(84, 106) : randInt(90, 114),
        source: 'Control Enfermería / Médico',
      });
    });

    // Build longitudinal labs
    const labs: LaboratoryResult[] = [];
    const labExpired = i % 5 === 0;
    const labDateRecent = labExpired ? addDaysIso(cutDate, -randInt(380, 460)) : addDaysIso(cutDate, -randInt(18, 190));
    const labDatePrev = addDaysIso(labDateRecent, -140);

    const makeLab = (
      analyte: LaboratoryResult['analyte'],
      val: number | null,
      unit: string,
      sampledAt: string,
      targetMax: number,
      targetMin = 0
    ): LaboratoryResult => {
      const validity = computeExamValidity(sampledAt, cutDate, 12);
      let clinicalStatus: LaboratoryResult['clinicalStatus'] = 'Dentro de meta';
      if (val === null) clinicalStatus = 'No evaluable';
      else if (val > targetMax || val < targetMin) clinicalStatus = 'Fuera de meta';
      return {
        id: `lab-${id}-${analyte}-${sampledAt}`,
        analyte,
        valueNumeric: val,
        unit,
        sampledAt,
        operationalStatus: val === null ? 'Solicitado' : 'Resultado disponible',
        validityStatus: val === null ? 'Sin registro' : validity,
        clinicalStatus,
        sourceLab: 'Laboratorio Hospital de Curepto',
      };
    };

    if (hasDM2) {
      const hbVal = rng() > 0.38 ? Number((5.9 + rng() * 1.0).toFixed(1)) : Number((7.2 + rng() * 2.8).toFixed(1));
      const hbPrev = Number((hbVal + 0.4).toFixed(1));
      labs.push(makeLab('HbA1c', hbPrev, '%', labDatePrev, age >= 80 ? 8.0 : 7.0));
      labs.push(makeLab('HbA1c', hbVal, '%', labDateRecent, age >= 80 ? 8.0 : 7.0));
      labs.push(makeLab('Glicemia', Math.round(hbVal * 22), 'mg/dL', labDateRecent, 130));
    } else {
      labs.push(makeLab('Glicemia', randInt(84, 108), 'mg/dL', labDateRecent, 110));
    }

    const ldlVal = hasSecondary ? randInt(52, 115) : randInt(68, 154);
    const ldlTarget = hasSecondary ? 70 : 100;
    labs.push(makeLab('LDL', ldlVal + 14, 'mg/dL', labDatePrev, ldlTarget));
    labs.push(makeLab('LDL', ldlVal, 'mg/dL', labDateRecent, ldlTarget));
    labs.push(makeLab('ColesterolTotal', ldlVal + 78, 'mg/dL', labDateRecent, 200));
    labs.push(makeLab('HDL', randInt(36, 62), 'mg/dL', labDateRecent, 999, 40));
    labs.push(makeLab('Trigliceridos', randInt(105, 240), 'mg/dL', labDateRecent, 150));

    // Renal labs (create realistic mix: complete, incomplete RAC missing, suspicious single altered, confirmed ERC)
    const vfgeVal = hasERC ? randInt(32, 54) : rng() > 0.78 ? randInt(48, 59) : randInt(64, 98);
    const creatVal = Number((80 / Math.max(25, vfgeVal)).toFixed(2));
    const omitRac = i % 7 === 0;
    const racVal = hasERC ? randInt(45, 360) : rng() > 0.75 ? randInt(32, 140) : randInt(6, 26);

    if (hasERC || vfgeVal < 60) {
      labs.push(makeLab('VFGe', vfgeVal + 2, 'mL/min/1.73m²', labDatePrev, 999, 60));
    }
    labs.push(makeLab('VFGe', vfgeVal, 'mL/min/1.73m²', labDateRecent, 999, 60));
    labs.push(makeLab('Creatinina', creatVal, 'mg/dL', labDateRecent, 1.3));
    labs.push(makeLab('Potasio', Number((3.9 + rng() * 1.1).toFixed(1)), 'mEq/L', labDateRecent, 5.2, 3.5));
    if (!omitRac) {
      if (hasERC) {
        labs.push(makeLab('RAC', racVal + 15, 'mg/g', labDatePrev, 30));
      }
      labs.push(makeLab('RAC', racVal, 'mg/g', labDateRecent, 30));
    }

    // Encounters
    const prof = PROFESSIONALS[i % PROFESSIONALS.length];
    const encounters: ClinicalEncounter[] = [
      {
        id: `enc-${id}-1`,
        encounterDate: `${lastContactDate}T10:30:00Z`,
        encounterType: prof.role.includes('Enfermería') ? 'Enfermería' : prof.role.includes('Nutri') ? 'Nutrición' : 'Médico',
        professionalName: prof.name,
        professionalRole: prof.role,
        modality: sector?.rurality === 'Rural' && rng() > 0.55 ? 'Posta Rural' : 'Presencial',
        summary: `Control PSCV integral. Revisión de adherencia farmacológica, exámenes vigentes y educación en estilos de vida.`,
        sourceSystem: 'Ficha Clínica Electrónica Local',
      },
      {
        id: `enc-${id}-2`,
        encounterDate: `${addDaysIso(lastContactDate, -105)}T15:00:00Z`,
        encounterType: 'Enfermería',
        professionalName: 'EU Camila Berríos',
        professionalRole: 'Enfermería',
        modality: 'Presencial',
        summary: 'Control cardiovascular de seguimiento, toma de presión arterial estandarizada y solicitud de panel metabólico.',
        sourceSystem: 'Ficha Clínica Electrónica Local',
      },
    ];

    // Foot & Retinal for DM2
    const footDue = addDaysIso(cutDate, i % 4 === 0 ? -45 : 140);
    const foot: FootAssessment | null = hasDM2
      ? {
          id: `foot-${id}`,
          assessedAt: addDaysIso(footDue, -365),
          ulcerHistory: i === 4 || i === 18,
          amputationHistory: false,
          monofilamentLeft: i === 4 ? 'Ausente' : i % 8 === 0 ? 'Disminuido' : 'Normal',
          monofilamentRight: i === 4 ? 'Disminuido' : 'Normal',
          pulsesStatus: i === 4 ? 'Disminuidos' : 'Presentes bilaterales',
          deformities: i === 4 ? 'Hallux valgus derecho, dedos en garra' : 'Sin deformidades relevantes',
          skinStatus: i === 4 ? 'Lesión activa' : i % 3 === 0 ? 'Xerosis/Fisuras' : 'Íntegra',
          riskCategory: i === 4 ? 'Máximo / Pie ulcerado' : i % 8 === 0 ? 'Alto' : i % 3 === 0 ? 'Moderado' : 'Bajo',
          lesions:
            i === 4
              ? [
                  {
                    id: 'les-1',
                    foot: 'left',
                    x: 46,
                    y: 26,
                    zone: 'Cabeza 1er metatarsiano plantar',
                    findingType: 'Úlcera activa',
                    notes: 'Úlcera superficial 1.2 cm sin signos de infección profunda. En curación avanzada.',
                  },
                ]
              : i % 8 === 0
              ? [
                  {
                    id: 'les-2',
                    foot: 'right',
                    x: 52,
                    y: 78,
                    zone: 'Talón plantar',
                    findingType: 'Hiperqueratosis',
                    notes: 'Hiperqueratosis plantar, derivada a podología.',
                  },
                ]
              : [],
          podologyDate: addDaysIso(cutDate, -50),
          nextDueAt: footDue,
        }
      : null;

    const retinalStates: RetinalScreening['status'][] = [
      'Pendiente de indicación',
      'Solicitado',
      'Programado',
      'Resultado informado',
      'Seguimiento completado',
      'Derivado',
    ];
    const retStatus = retinalStates[i % retinalStates.length];
    const retinal: RetinalScreening | null = hasDM2
      ? {
          id: `ret-${id}`,
          status: retStatus,
          examType: retStatus === 'Pendiente de indicación' ? 'Pendiente' : 'Retinografía digital',
          examDate: retStatus === 'Resultado informado' || retStatus === 'Seguimiento completado' ? addDaysIso(cutDate, -110) : null,
          result:
            retStatus === 'Derivado'
              ? 'Retinopatía diabética no proliferativa moderada'
              : retStatus === 'Resultado informado' || retStatus === 'Seguimiento completado'
              ? 'Sin retinopatía diabética'
              : 'Pendiente',
          retinopathyGrade: retStatus === 'Derivado' ? 'RDNP Moderada' : 'Sin RD / Pendiente',
          provider: 'UAPO Servicio de Salud Maule',
          nextDueAt: retStatus === 'Pendiente de indicación' ? addDaysIso(cutDate, -15) : addDaysIso(cutDate, 220),
          gesStatus: retStatus === 'Pendiente de indicación' ? 'Próxima a vencer' : 'En plazo',
        }
      : null;

    // Medications
    const medications: Medication[] = [];
    if (hasHTA) {
      medications.push({
        id: `med-${id}-1`,
        drugName: 'Losartán 50 mg',
        activeIngredient: 'Losartán potásico',
        dose: '50 mg',
        frequency: 'Cada 12 horas',
        route: 'Oral',
        startedAt: '2022-03-10',
        endedAt: null,
        adherence: isMissed ? 'Parcial' : 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Dra. Valentina Núñez',
        heartsStep: 'Paso 1-2 HEARTS (ARA II)',
      });
      if (basePas >= 140) {
        medications.push({
          id: `med-${id}-2`,
          drugName: 'Amlodipino 5 mg',
          activeIngredient: 'Amlodipino besilato',
          dose: '5 mg',
          frequency: 'Cada 24 horas',
          route: 'Oral',
          startedAt: '2024-06-15',
          endedAt: null,
          adherence: 'Alta',
          intolerances: null,
          contraindications: null,
          responsibleName: 'Dra. Valentina Núñez',
          heartsStep: 'Paso 2 HEARTS (BCC)',
        });
      }
    }
    if (hasDM2) {
      medications.push({
        id: `med-${id}-3`,
        drugName: 'Metformina 850 mg',
        activeIngredient: 'Metformina clorhidrato',
        dose: '850 mg',
        frequency: 'Cada 12 horas',
        route: 'Oral',
        startedAt: '2021-05-01',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: vfgeVal < 30 ? 'VFGe < 30 mL/min — Requiere revisión médica' : null,
        responsibleName: 'Dr. Matías Quezada',
      });
    }
    if (hasDyslip || hasSecondary) {
      medications.push({
        id: `med-${id}-4`,
        drugName: hasSecondary ? 'Atorvastatina 40 mg' : 'Atorvastatina 20 mg',
        activeIngredient: 'Atorvastatina cálcica',
        dose: hasSecondary ? '40 mg' : '20 mg',
        frequency: '1 vez al día (noche)',
        route: 'Oral',
        startedAt: '2023-02-12',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Dra. Valentina Núñez',
      });
    }

    // Enrich medications with deterministic FOFAR dispensation & prescription validity dates
    const isPickupOverdue = i % 9 === 2 || isMissed;
    const isRxExpired = i % 13 === 4;
    const dispensedDaysAgo = isRxExpired ? 195 : isPickupOverdue ? 48 : randInt(4, 24);
    const dispensedIso = addDaysIso(cutDate, -dispensedDaysAgo);
    const nextPickupIso = addDaysIso(dispensedIso, 30);
    const rxExpiresIso = isRxExpired ? addDaysIso(cutDate, -12) : addDaysIso(dispensedIso, 180);

    medications.forEach((m) => {
      m.fofarProgram = true;
      m.lastDispensedAt = dispensedIso;
      m.coverageDays = 30;
      m.nextPickupDueAt = nextPickupIso;
      m.prescriptionExpiresAt = rxExpiresIso;
      m.moriskyScore = isPickupOverdue || m.adherence === 'Parcial' ? 'No adherente' : 'Adherente';
      if (isPickupOverdue) {
        m.adherence = 'Parcial';
      }
    });

    const pharmacyReviews =
      i % 6 === 0 && medications.length > 0
        ? [
            {
              id: `pharmrev-${id}-1`,
              patientId: id,
              reviewedAt: addDaysIso(cutDate, -randInt(5, 25)),
              reviewerName: 'QF Sebastián Contreras',
              reviewType: isPickupOverdue
                ? ('Consejería FOFAR' as const)
                : ('Seguimiento Farmacoterapéutico (SFT)' as const),
              moriskyResult: isPickupOverdue ? ('No adherente' as const) : ('Adherente' as const),
              prmDetected: isPickupOverdue
                ? 'Olvido de retiro mensual por distancia rural'
                : vfgeVal < 30 && hasDM2
                ? 'Evaluar ajuste/suspensión de Metformina por VFGe < 30'
                : 'Sin PRM clínico significativo',
              interventionSummary: isPickupOverdue
                ? 'Educación telefónica, entrega de pastillero FOFAR y coordinación de despacho en posta rural.'
                : 'Conciliación completa y verificación de adherencia al esquema HEARTS.',
              therapeuticInertiaFlag: !isPickupOverdue && basePas >= 145,
              pickupStatusAtReview: isRxExpired
                ? ('Receta vencida' as const)
                : isPickupOverdue
                ? ('Atraso en retiro' as const)
                : ('Al día' as const),
            },
          ]
        : [];

    const chronicCount = diagnoses.length;
    const ecicepStratum = chronicCount >= 4 ? 'G3' : chronicCount === 3 ? 'G2' : chronicCount === 2 ? 'G1' : 'G0';

    const recordedRisk: RiskCategory =
      i === 23
        ? 'No evaluable'
        : hasSecondary || hasERC
        ? 'Muy Alto'
        : hasDM2
        ? 'Alto'
        : hasHTA
        ? 'Moderado'
        : 'Bajo';

    const nextControlAt = isMissed ? null : addDaysIso(cutDate, randInt(10, 75));

    const referrals: Referral[] =
      retStatus === 'Derivado' || hasERC
        ? [
            {
              id: `ref-${id}`,
              patientId: id,
              specialty: hasERC ? 'Nefrología' : 'Oftalmología',
              destination: 'Hospital Regional de Talca (CDT)',
              reason: hasERC ? 'ERC etapa G3b/A2-A3 para evaluación especializada' : 'RDNP moderada en retinografía UAPO',
              priority: 'Prioritaria',
              status: 'En lista de espera',
              requestedAt: addDaysIso(cutDate, -42),
              resolvedAt: null,
            },
          ]
        : [];

    const ges: GESTracking[] = [];
    if (hasDM2) {
      ges.push({
        id: `ges-${id}-dm2`,
        patientId: id,
        problemName: 'Problema de Salud N° 7 — Diabetes Mellitus Tipo 2',
        guaranteeType: 'Seguimiento',
        status: retStatus === 'Pendiente de indicación' ? 'Próxima a vencer' : 'En plazo',
        notifiedAt: '2024-01-15',
        deadlineAt: addDaysIso(cutDate, 45),
      });
    }
    if (hasHTA) {
      ges.push({
        id: `ges-${id}-hta`,
        patientId: id,
        problemName: 'Problema de Salud N° 21 — Hipertensión Arterial Primaria',
        guaranteeType: 'Tratamiento',
        status: 'Cumplida',
        notifiedAt: '2023-06-10',
        deadlineAt: addDaysIso(cutDate, 90),
      });
    }

    const basePatient: Patient = {
      id,
      institutionId,
      sectorId: sector?.id ?? '',
      sectorName: sector?.name ?? 'Sin sector',
      externalEhrId: `SIDRA-${10400 + i}`,
      rutMasked,
      fullName,
      birthDate,
      age,
      sex,
      rurality: sector?.rurality === 'Rural' ? 'Rural' : 'Urbano',
      addressLocality:
        sector?.rurality === 'Rural' ? `Camino Rural ${sector.name} km ${randInt(2, 14)}` : `Curepto Centro Calle ${randInt(1, 9)}`,
      phoneMasked: `+56 9 9${randInt(100, 999)} xxxx`,
      program: ecicepStratum === 'G2' || ecicepStratum === 'G3' ? 'Integrado' : 'PSCV',
      programStatus,
      enrolledAt: `${randInt(2017, 2025)}-03-01`,
      responsibleUserId: 'usr-ref',
      responsibleName: prof.name,
      lastContactAt: `${lastContactDate}T10:30:00Z`,
      nextControlAt,
      isSynthetic: true,
      diagnoses,
      vitals,
      labs,
      encounters,
      cvRisk: {
        id: `rcv-${id}`,
        assessedAt: lastContactDate,
        recordedRisk,
        recalculatedRisk: recordedRisk,
        preventionType: hasSecondary ? 'Secundaria' : 'Primaria',
        ruleVersion: 'OT-PSCV-2017-v1.0',
        normativeSource: 'Orientación Técnica PSCV MINSAL',
        factorsConsidered: [],
        missingData: [],
        validationStatus: 'Validado',
        validatedBy: prof.name,
      },
      cvRiskHistory: [],
      renal: {
        id: `ren-${id}`,
        assessedAt: labDateRecent,
        gStage: 'Sin dato',
        aStage: 'Sin dato',
        confirmationStatus: 'Evaluación incompleta',
        egfrMethod: 'CKD-EPI 2021',
        normativeSource: 'Vía Clínica ERC MINSAL',
        persistencyChecked: false,
      },
      foot,
      retinal,
      medications,
      pharmacyReviews,
      ecicep: {
        id: `ec-${id}`,
        stratum: ecicepStratum,
        chronicConditionsCount: chronicCount,
        dependencyLevel: age >= 78 && ecicepStratum === 'G3' ? 'Dependencia leve' : 'Autovalente',
        ruralAccessBarriers:
          sector?.rurality === 'Rural' ? 'Locomoción rural 2 veces/día hacia Hospital de Curepto' : 'Sin barreras críticas de transporte',
        supportNetwork: 'Red familiar primaria activa',
        caseManagerName: ecicepStratum === 'G2' || ecicepStratum === 'G3' ? 'TS Francisca Poblete' : 'EU Camila Berríos',
        assessedAt: lastContactDate,
        integratedCareActive: ecicepStratum === 'G2' || ecicepStratum === 'G3',
        carePlan:
          ecicepStratum === 'G2' || ecicepStratum === 'G3'
            ? {
                id: `cp-${id}`,
                status: 'Activo',
                identifiedNeeds: 'Control cardiorrenal integrado, adherencia terapéutica y coordinación con posta rural.',
                patientPreferences: 'Prefiere controles integrados en un solo día por traslado desde sector rural.',
                startedAt: addDaysIso(cutDate, -90),
                evaluationDate: addDaysIso(cutDate, 90),
                objectives: [
                  {
                    id: `obj-${id}-1`,
                    objectiveText: 'Consolidar adherencia a terapia antihipertensiva y metabólica',
                    intervention: 'Control integrado médico-enfermería + revisión farmacológica',
                    responsibleName: prof.name,
                    targetDate: addDaysIso(cutDate, 45),
                    complianceStatus: 'En curso',
                  },
                  {
                    id: `obj-${id}-2`,
                    objectiveText: 'Completar tamizaje cardiorrenal y pie diabético',
                    intervention: 'Toma de muestra en posta rural / laboratorio local',
                    responsibleName: 'EU Camila Berríos',
                    targetDate: addDaysIso(cutDate, 30),
                    complianceStatus: hasDM2 ? 'Pendiente' : 'Logrado',
                  },
                ],
              }
            : null,
      },
      referrals,
      ges,
      htaCompensated: 'No aplica',
      dm2Compensated: 'No aplica',
      ldlCompensated: 'No aplica',
      multifactorialControlled: false,
      ecgLastAt: rng() > 0.35 ? addDaysIso(cutDate, -randInt(30, 320)) : null,
      isMissedFollowUp: isMissed,
      daysSinceLastControl: daysAgoLast,
    };

    // Deterministically compute derived clinical state using the central rules engine
    basePatient.renal = evaluateRenalStatus(basePatient);
    basePatient.cvRisk = recalculateCVRisk(basePatient, recordedRisk);
    basePatient.cvRiskHistory = [basePatient.cvRisk];
    basePatient.htaCompensated = evaluateHTACompensation(basePatient, cutDate);
    basePatient.dm2Compensated = evaluateDM2Compensation(basePatient, cutDate);
    basePatient.ldlCompensated = evaluateLDLCompensation(basePatient, cutDate);
    basePatient.multifactorialControlled =
      (basePatient.htaCompensated === 'Compensado' || basePatient.htaCompensated === 'No aplica') &&
      (basePatient.dm2Compensated === 'Compensado' || basePatient.dm2Compensated === 'No aplica') &&
      (basePatient.ldlCompensated === 'Compensado' || basePatient.ldlCompensated === 'No aplica') &&
      basePatient.diagnoses.length > 0;

    patients.push(basePatient);

    // Appointments & Rescues
    if (i % 3 === 0 || isMissed) {
      const stages: AppointmentStage[] = [
        'Necesidad detectada',
        'Pendiente de validación',
        'Solicitud de citación',
        'Programada',
        'Confirmada',
        'Atención realizada',
        'Seguimiento pendiente',
      ];
      const stage = isMissed ? 'Seguimiento pendiente' : stages[i % stages.length];
      appointments.push({
        id: `apt-${id}`,
        patientId: id,
        institutionId,
        stage,
        lifecycleState:
          stage === 'Programada'
            ? 'Cita programada'
            : stage === 'Confirmada'
            ? 'Cita confirmada'
            : stage === 'Atención realizada'
            ? 'Atención realizada'
            : isMissed
            ? 'Inasistencia'
            : 'Solicitud de citación',
        scheduledAt:
          stage === 'Programada' || stage === 'Confirmada'
            ? `${addDaysIso(cutDate, randInt(1, 14))}T${9 + (i % 6)}:00:00Z`
            : null,
        suggestedAt: addDaysIso(cutDate, 10),
        professionalName: prof.name,
        appointmentType: ecicepStratum === 'G2' || ecicepStratum === 'G3' ? 'Control Integrado ECICEP' : 'Control PSCV',
        sectorName: basePatient.sectorName,
        notes: isMissed ? 'Inasistencia a citación previa; requiere coordinación de rescate.' : 'Control programado según riesgo CV.',
      });
    }

    if (isMissed) {
      const rescueReasons = [
        'Dificultad de transporte desde sector rural',
        'Desconocimiento de fecha de citación',
        'Motivos laborales / cosecha agrícola',
        'Cambio de número telefónico',
      ];
      const isRecovered = i === 0;
      rescues.push({
        id: `res-${id}`,
        patientId: id,
        missedDate: addDaysIso(cutDate, -randInt(18, 55)),
        expectedDate: addDaysIso(cutDate, -randInt(25, 70)),
        daysOverdue: daysAgoLast - 180,
        status: isRecovered ? 'Rescate efectivo' : i % 12 === 0 ? 'En proceso de rescate' : 'Pendiente de rescate',
        reasonCategory: rescueReasons[i % rescueReasons.length],
        accessBarriers: basePatient.ecicep.ruralAccessBarriers,
        responsibleName: 'EU Camila Berríos',
        recoveredAt: isRecovered ? addDaysIso(cutDate, -4) : null,
        attempts:
          isRecovered || i % 12 === 0
            ? [
                {
                  id: `att-${id}-1`,
                  attemptedAt: `${addDaysIso(cutDate, -6)}T11:15:00Z`,
                  modality: basePatient.rurality === 'Rural' ? 'Coordinación con posta rural' : 'Llamada telefónica',
                  outcome: isRecovered ? 'Contactado - Reagendado' : 'No contesta',
                  notes: isRecovered
                    ? 'Contactado a través de TENS de Posta Rural, reagendado con apoyo de traslado municipal.'
                    : 'Primer intento sin respuesta; se programa segundo contacto.',
                  performedBy: 'EU Camila Berríos',
                },
              ]
            : [],
      });
    }
  }

  // Generate Clinical Needs via Rules Engine (strictly validated active rules only)
  const clinicalRules = CLINICAL_RULES_SEED.map((r) => ({ ...r }));
  const clinicalNeeds: ClinicalNeed[] = patients.flatMap((p) => generatePatientNeeds(p, clinicalRules, cutDate));

  // Data quality issues derived realistically
  dqIssues.push(
    {
      id: 'dq-001',
      patientId: 'pat-020',
      patientName: patients[19].fullName,
      issueType: 'Sin sector asignado',
      severity: 'Media',
      description: 'Paciente activo sin sector territorial asignado en registro maestro.',
      status: 'Abierto',
      observation: 'Verificar domicilio en ficha SOME para asignar sector Urbano o Rural.',
      detectedAt: `${cutDate}T08:00:00Z`,
    },
    {
      id: 'dq-002',
      patientId: 'pat-024',
      patientName: patients[23].fullName,
      issueType: 'Evaluación pendiente de validación',
      severity: 'Alta',
      description: 'Riesgo cardiovascular en estado "No evaluable" por falta de presión arterial reciente.',
      status: 'En revisión',
      observation: 'Requiere medición de PA estandarizada en próximo control.',
      detectedAt: `${cutDate}T08:05:00Z`,
    },
    {
      id: 'dq-003',
      patientId: 'pat-008',
      patientName: patients[7].fullName,
      issueType: 'Examen sin unidad',
      severity: 'Baja',
      description: 'Resultado importado de laboratorio externo requiere confirmación de unidad mg/g en RAC.',
      status: 'Abierto',
      observation: 'Validar informe original de laboratorio antes de incorporar a cálculo renal.',
      detectedAt: `${addDaysIso(cutDate, -2)}T14:20:00Z`,
    }
  );

  const cohorts: Cohort[] = [
    {
      id: 'coh-hta-descomp',
      institutionId: 'inst-curepto',
      name: 'HTA fuera de meta terapéutica',
      description: 'Pacientes activos con Hipertensión Arterial y última PA sobre meta normativa.',
      mode: 'Dinámica',
      logicOperator: 'AND',
      criteria: [
        { id: 'c1', field: 'diagnosis', operator: 'EQUALS', value: 'HTA' },
        { id: 'c2', field: 'htaCompensated', operator: 'EQUALS', value: 'No compensado' },
      ],
      createdBy: 'Dra. Valentina Núñez',
      createdAt: '2026-11-15',
      sharedWithTeam: true,
    },
    {
      id: 'coh-rural-inasist',
      institutionId: 'inst-curepto',
      name: 'Pacientes rurales inasistentes con riesgo Alto/Muy Alto',
      description: 'Población de sectores rurales con atraso en controles y riesgo cardiovascular elevado.',
      mode: 'Dinámica',
      logicOperator: 'AND',
      criteria: [
        { id: 'c3', field: 'rurality', operator: 'EQUALS', value: 'Rural' },
        { id: 'c4', field: 'isMissedFollowUp', operator: 'EQUALS', value: 'true' },
      ],
      createdBy: 'TS Francisca Poblete',
      createdAt: '2026-11-20',
      sharedWithTeam: true,
    },
    {
      id: 'coh-dm2-hba1c-venc',
      institutionId: 'inst-curepto',
      name: 'DM2 con HbA1c vencida o sin registro',
      description: 'Pacientes con DM2 que requieren actualización de hemoglobina glicosilada.',
      mode: 'Dinámica',
      logicOperator: 'AND',
      criteria: [
        { id: 'c5', field: 'diagnosis', operator: 'EQUALS', value: 'DM2' },
        { id: 'c6', field: 'hba1cValidity', operator: 'EXPIRED', value: 'Vencido' },
      ],
      createdBy: 'EU Camila Berríos',
      createdAt: '2026-11-24',
      sharedWithTeam: true,
    },
  ];

  const institutionalTargets: InstitutionalTarget[] = [
    {
      id: 'tgt-hta',
      institutionId: 'inst-curepto',
      indicatorCode: 'COMP_HTA',
      indicatorName: 'Compensación Hipertensión Arterial',
      targetPercent: 72,
      periodYear: 2026,
      normativeSource: 'Metas Sanitarias APS / IAAPS Servicio de Salud Maule',
    },
    {
      id: 'tgt-dm2',
      institutionId: 'inst-curepto',
      indicatorCode: 'COMP_DM2',
      indicatorName: 'Compensación Diabetes Mellitus Tipo 2',
      targetPercent: 65,
      periodYear: 2026,
      normativeSource: 'Metas Sanitarias APS / IAAPS Servicio de Salud Maule',
    },
    {
      id: 'tgt-renal',
      institutionId: 'inst-curepto',
      indicatorCode: 'TAM_RENAL',
      indicatorName: 'Evaluación Renal Anual Completa (VFGe + RAC)',
      targetPercent: 80,
      periodYear: 2026,
      normativeSource: 'Vía Clínica ERC MINSAL / Compromiso Local Curepto',
    },
    {
      id: 'tgt-pie',
      institutionId: 'inst-curepto',
      indicatorCode: 'EVAL_PIE',
      indicatorName: 'Evaluación Vigente de Pie Diabético',
      targetPercent: 85,
      periodYear: 2026,
      normativeSource: 'Orientación Técnica PSCV MINSAL',
    },
    {
      id: 'tgt-retino',
      institutionId: 'inst-curepto',
      indicatorCode: 'TAM_RETINO',
      indicatorName: 'Tamizaje Retinopatía Diabética (Fondo de Ojo)',
      targetPercent: 80,
      periodYear: 2026,
      normativeSource: 'Orientación Técnica PSCV / GES DM2 MINSAL',
    },
    {
      id: 'tgt-ldl',
      institutionId: 'inst-curepto',
      indicatorCode: 'COMP_LDL',
      indicatorName: 'Compensación Colesterol LDL según Riesgo CV',
      targetPercent: 60,
      periodYear: 2026,
      normativeSource: 'Orientación Técnica PSCV / Protocolo HEARTS MINSAL',
    },
  ];

  const importJobs: ImportJob[] = [
    {
      id: 'imp-001',
      institutionId: 'inst-curepto',
      filename: 'carga_sintetica_laboratorio_curepto_nov2026.xlsx',
      importType: 'Laboratorio',
      totalRows: 148,
      insertedCount: 142,
      updatedCount: 5,
      errorCount: 1,
      status: 'Completado con observaciones',
      executedBy: 'Téc. Rodrigo Alarcón',
      executedAt: '2026-11-28T16:10:00Z',
      templateName: 'Plantilla Lab Hospital Curepto',
    },
  ];

  const remSnapshots: REMSnapshot[] = [
    {
      id: 'rem-2026-11',
      institutionId: 'inst-curepto',
      year: 2026,
      cutDate: '2026-11-30',
      version: 'DEIS-2026-Preliminar',
      series: 'REM-P',
      status: 'Validado',
      validatedBy: 'Téc. Rodrigo Alarcón',
      createdAt: '2026-12-01T09:30:00Z',
      notes: 'Corte mensual noviembre 2026 — datos sintéticos demostrativos.',
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'not-1',
      title: 'Crisis / PA severa detectada en cohorte activa',
      message: '1 paciente con registro reciente de PA >= 180/110 mmHg requiere evaluación inmediata conforme a protocolo.',
      severity: 'critical',
      createdAt: `${cutDate}T08:10:00Z`,
      isRead: false,
      targetModule: 'prioridades',
    },
    {
      id: 'not-2',
      title: 'Regla Consenso 2026 pendiente de validación normativa',
      message: 'CONS-2026-LDL permanece en revisión y no genera alertas clínicas activas hasta validación oficial.',
      severity: 'warning',
      createdAt: `${cutDate}T08:00:00Z`,
      isRead: false,
      targetModule: 'reglas',
    },
    {
      id: 'not-3',
      title: 'Rescates rurales pendientes en Gualleco y Huaquén',
      message: `${rescues.filter((r) => r.status !== 'Rescate efectivo').length} pacientes inasistentes requieren coordinación con posta rural.`,
      severity: 'info',
      createdAt: `${addDaysIso(cutDate, -1)}T17:00:00Z`,
      isRead: false,
      targetModule: 'continuidad',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      userId: 'usr-ref',
      userName: 'Dra. Valentina Núñez',
      userRole: 'REFERENTE_PSCV',
      actionType: 'INICIO_SESION',
      entityType: 'Session',
      entityId: 'sess-demo-01',
      reason: 'Acceso institucional en modo demostrativo sintético',
      operationId: 'op-0001',
      createdAt: '2026-12-02T08:15:00Z',
    },
    {
      id: 'aud-2',
      userId: 'usr-est',
      userName: 'Téc. Rodrigo Alarcón',
      userRole: 'ESTADISTICA',
      actionType: 'VALIDACION_REM',
      entityType: 'REMSnapshot',
      entityId: 'rem-2026-11',
      previousState: 'Preliminar',
      newState: 'Validado',
      reason: 'Cierre preliminar corte 2026-11-30',
      operationId: 'op-0002',
      createdAt: '2026-12-01T09:30:00Z',
    },
  ];

  const privacyPolicy = buildDefaultPrivacyPolicy(cutDate);

  const arcopSubmitted = addDaysIso(cutDate, -4);
  const arcopRequests: ArcopRequest[] = [
    {
      id: 'arcop-001',
      institutionId: 'inst-curepto',
      patientId: patients[0]?.id ?? null,
      requesterName: patients[0]?.fullName ?? 'Titular Demostrativo',
      requesterRutMasked: patients[0]?.rutMasked ?? '12.345.XXX-0',
      rightType: 'Portabilidad',
      description:
        'Solicitud de entrega de resumen clínico cardiovascular estructurado y trazabilidad de controles PSCV (ejemplo demostrativo Ley 21.719).',
      status: 'En evaluación',
      submittedAt: arcopSubmitted,
      dueDate: addChileanBusinessDaysIso(arcopSubmitted, 30),
      extendedDueDate: null,
      extensionReason: null,
      technicalBlockApplied: false,
      resolvedAt: null,
      resolutionNotes: 'Verificación de identidad del titular y preparación de paquete portable HL7 FHIR.',
      handledBy: 'Dra. Valentina Núñez',
    },
  ];

  const incDetected = `${addDaysIso(cutDate, -2)}T11:00:00Z`;
  const incDeadlines = computeCsirtDeadlines(incDetected);
  const securityIncidents: SecurityIncident[] = [
    {
      id: 'inc-001',
      institutionId: 'inst-curepto',
      title: 'Simulacro preventivo de control DLP y verificación de auditoría',
      category: 'Transferencia indebida a terceros / IA',
      severity: 'Baja',
      status: 'Cerrado',
      detectedAt: incDetected,
      ...incDeadlines,
      affectedRecordsEstimate: 0,
      notifiedCsirtAt: null,
      notifiedDataAgencyAt: null,
      notifiedSubjectsAt: null,
      finalReportSubmittedAt: null,
      containmentActions:
        'Ejercicio interno de verificación de bloqueo DLP en PSCV Copilot y validación de cadena SHA-256 sin exposición real de datos.',
      reportedBy: 'Ing. Marcos Villalobos',
    },
  ];

  return {
    demoMode: true,
    lastUpdatedAt: new Date().toISOString(),
    defaultCutDate: cutDate,
    institutions,
    sectors,
    users,
    patients,
    clinicalNeeds,
    appointments,
    rescues,
    cohorts,
    clinicalRules,
    normativeDocuments: NORMATIVE_DOCUMENTS_SEED.map((d) => ({ ...d })),
    dataQualityIssues: dqIssues,
    importJobs,
    remSnapshots,
    institutionalTargets,
    notifications,
    auditLogs,
    privacyPolicy,
    arcopRequests,
    securityIncidents,
    ratRecords: buildDefaultRatRecords(cutDate),
    dpiaAssessments: buildDefaultDpiaAssessments(cutDate),
    authCredentials: {},
    mfaSecrets: {},
    pseudonymSalt: crypto.randomBytes(32).toString('hex'),
  };
}

export type RoleCode =
  | 'ADMIN_INSTITUCIONAL'
  | 'DIRECCION'
  | 'REFERENTE_PSCV'
  | 'MEDICO'
  | 'ENFERMERIA'
  | 'NUTRICIONISTA'
  | 'PODOLOGIA'
  | 'QUIMICO_FARMACEUTICO'
  | 'PROFESIONAL_ECICEP'
  | 'SOME'
  | 'ESTADISTICA'
  | 'AUDITOR'
  | 'CONSULTA_AUTORIZADA';

export type AllowedModuleKey =
  | 'dashboard'
  | 'prioridades'
  | 'pacientes'
  | 'agenda'
  | 'continuidad'
  | 'examenes'
  | 'farmacia'
  | 'derivaciones'
  | 'programacion'
  | 'ges'
  | 'poblacional'
  | 'cohortes'
  | 'copilot'
  | 'simulador'
  | 'rem'
  | 'importaciones'
  | 'calidad'
  | 'biblioteca'
  | 'reglas'
  | 'usuarios'
  | 'auditoria'
  | 'privacidad'
  | 'configuracion';

export interface RoleDefinition {
  code: RoleCode;
  name: string;
  description: string;
  canEditClinical: boolean;
  canManageAppointments: boolean;
  canExportNominal: boolean;
  canManageRules: boolean;
  canImportData: boolean;
  canViewAudit: boolean;
  canManageUsers: boolean;
  canCloseREM: boolean;
  canViewClinicalDetail: boolean;
  allowedModules?: AllowedModuleKey[];
  isCustomized?: boolean;
}

export interface UserAccount {
  id: string;
  institutionId: string;
  roleCode: RoleCode;
  sectorId: string | null;
  fullName: string;
  email: string;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string;
  sessionVersion?: number;
}

export interface Institution {
  id: string;
  deisCode: string;
  name: string;
  type: 'Hospital Comunitario' | 'CESFAM' | 'CECOSF' | 'Posta Rural';
  healthService: string;
  commune: string;
  isActive: boolean;
}

export interface Sector {
  id: string;
  institutionId: string;
  code: string;
  name: string;
  rurality: 'Urbano' | 'Rural' | 'Mixto';
}

export type DiagnosisCategory =
  | 'HTA'
  | 'DM2'
  | 'Dislipidemia'
  | 'ERC'
  | 'IAM'
  | 'ACV'
  | 'EAP'
  | 'IC'
  | 'Obesidad';

export interface Diagnosis {
  id: string;
  conditionCode: string;
  conditionLabel: string;
  category: DiagnosisCategory;
  diagnosedAt: string;
  isActive: boolean;
  source: string;
}

export type RiskCategory = 'Bajo' | 'Moderado' | 'Alto' | 'Muy Alto' | 'No evaluable';

export interface CardiovascularRiskAssessment {
  id: string;
  assessedAt: string;
  recordedRisk: RiskCategory;
  recalculatedRisk: RiskCategory;
  preventionType: 'Primaria' | 'Secundaria';
  ruleVersion: string;
  normativeSource: string;
  factorsConsidered: string[];
  missingData: string[];
  validationStatus: 'Validado' | 'Pendiente de validación';
  validatedBy: string | null;
}

export type CompensationStatus = 'Compensado' | 'No compensado' | 'No evaluable' | 'No aplica';

export type AnalyteType =
  | 'HbA1c'
  | 'Glicemia'
  | 'GlicemiaPostprandial'
  | 'LDL'
  | 'ColesterolTotal'
  | 'HDL'
  | 'Trigliceridos'
  | 'Creatinina'
  | 'Albumina'
  | 'VFGe'
  | 'RAC'
  | 'Potasio'
  | 'NoHDL';

export type ExamOperationalStatus =
  | 'No solicitado'
  | 'Solicitado'
  | 'Programado'
  | 'Realizado'
  | 'Resultado pendiente'
  | 'Resultado disponible';

export type ExamValidityStatus = 'Vigente' | 'Próximo a vencer' | 'Vencido' | 'Sin registro' | 'No aplica';

export type ExamClinicalStatus =
  | 'Dentro de meta'
  | 'Fuera de meta'
  | 'Hallazgo que requiere evaluación'
  | 'No evaluable'
  | 'Pendiente de validación';

export interface LaboratoryResult {
  id: string;
  analyte: AnalyteType;
  valueNumeric: number | null;
  unit: string;
  sampledAt: string;
  operationalStatus: ExamOperationalStatus;
  validityStatus: ExamValidityStatus;
  clinicalStatus: ExamClinicalStatus;
  sourceLab: string;
  importJobId?: string;
}

export interface VitalSign {
  id: string;
  measuredAt: string;
  pas: number | null;
  pad: number | null;
  method: 'Estándar consulta' | 'Seriada' | 'Domiciliaria' | 'MAPA';
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
  waistCm: number | null;
  source: string;
}

export interface ClinicalEncounter {
  id: string;
  encounterDate: string;
  encounterType:
    | 'Médico'
    | 'Enfermería'
    | 'Nutrición'
    | 'Podología'
    | 'Químico Farmacéutico / FOFAR'
    | 'ECICEP'
    | 'Integral'
    | 'Rescate'
    | 'Hospitalización';
  professionalName: string;
  professionalRole: string;
  modality: 'Presencial' | 'Domiciliaria' | 'Telecuidado' | 'Posta Rural';
  summary: string;
  sourceSystem: string;
  importJobId?: string;
  rawPayload?: Record<string, string | number | null>;
}

export type RenalGStage = 'G1' | 'G2' | 'G3a' | 'G3b' | 'G4' | 'G5' | 'Sin dato';
export type RenalAStage = 'A1' | 'A2' | 'A3' | 'Sin dato';
export type RenalConfirmationStatus =
  | 'Hallazgo renal'
  | 'Sospecha de enfermedad renal'
  | 'Enfermedad renal confirmada'
  | 'Evaluación incompleta';

export interface RenalAssessment {
  id: string;
  assessedAt: string;
  gStage: RenalGStage;
  aStage: RenalAStage;
  confirmationStatus: RenalConfirmationStatus;
  egfrMethod: 'CKD-EPI 2021' | 'CKD-EPI 2009' | 'Pendiente validación';
  normativeSource: string;
  persistencyChecked: boolean;
}

export interface FootLesionMarker {
  id: string;
  foot: 'left' | 'right';
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  zone: string;
  findingType: 'Úlcera activa' | 'Hiperqueratosis' | 'Deformidad' | 'Alteración sensibilidad' | 'Cicatriz';
  notes: string;
}

export interface FootAssessment {
  id: string;
  assessedAt: string;
  ulcerHistory: boolean;
  amputationHistory: boolean;
  monofilamentLeft: 'Normal' | 'Disminuido' | 'Ausente' | 'No evaluado';
  monofilamentRight: 'Normal' | 'Disminuido' | 'Ausente' | 'No evaluado';
  pulsesStatus: 'Presentes bilaterales' | 'Disminuidos' | 'Ausentes' | 'No evaluado';
  deformities: string;
  skinStatus: 'Íntegra' | 'Xerosis/Fisuras' | 'Micosis' | 'Lesión activa';
  riskCategory: 'Bajo' | 'Moderado' | 'Alto' | 'Máximo / Pie ulcerado' | 'No evaluado';
  lesions: FootLesionMarker[];
  podologyDate: string | null;
  nextDueAt: string | null;
}

export type RetinalStatus =
  | 'Pendiente de indicación'
  | 'Solicitado'
  | 'Programado'
  | 'Realizado'
  | 'Resultado pendiente'
  | 'Resultado informado'
  | 'No evaluable'
  | 'Derivado'
  | 'Seguimiento completado';

export interface RetinalScreening {
  id: string;
  status: RetinalStatus;
  examType: 'Retinografía digital' | 'Fondo de ojo oftalmológico' | 'Pendiente';
  examDate: string | null;
  result: string;
  retinopathyGrade: string;
  provider: string;
  nextDueAt: string | null;
  gesStatus: 'Vigente' | 'En plazo' | 'Próxima a vencer' | 'Vencida' | 'No aplica';
}

export interface Medication {
  id: string;
  drugName: string;
  activeIngredient: string;
  dose: string;
  frequency: string;
  route: 'Oral' | 'Subcutánea' | 'Tópica';
  startedAt: string;
  endedAt: string | null;
  adherence: 'Alta' | 'Parcial' | 'Baja' | 'No evaluada';
  intolerances: string | null;
  contraindications: string | null;
  responsibleName: string;
  heartsStep?: string;
  lastDispensedAt?: string | null;
  coverageDays?: number | null;
  nextPickupDueAt?: string | null;
  prescriptionExpiresAt?: string | null;
  fofarProgram?: boolean;
  moriskyScore?: 'Adherente' | 'No adherente' | 'No evaluado';
  pharmaceuticalNote?: string | null;
}

export interface PharmaceuticalReview {
  id: string;
  patientId: string;
  reviewedAt: string;
  reviewerName: string;
  reviewType:
    | 'Seguimiento Farmacoterapéutico (SFT)'
    | 'Conciliación / Revisión ECICEP'
    | 'Consejería FOFAR'
    | 'Alerta PRM / Seguridad';
  moriskyResult: 'Adherente' | 'No adherente' | 'No evaluado';
  prmDetected: string;
  interventionSummary: string;
  therapeuticInertiaFlag: boolean;
  pickupStatusAtReview: 'Al día' | 'Atraso en retiro' | 'Receta vencida';
}

export type ECICEPStratum = 'G0' | 'G1' | 'G2' | 'G3';

export interface CarePlanObjective {
  id: string;
  objectiveText: string;
  intervention: string;
  responsibleName: string;
  targetDate: string;
  complianceStatus: 'Pendiente' | 'En curso' | 'Logrado' | 'Reformulable';
}

export interface CarePlan {
  id: string;
  status: 'Borrador' | 'Validado' | 'Activo' | 'En revisión' | 'Completado' | 'Suspendido con justificación';
  identifiedNeeds: string;
  patientPreferences: string;
  startedAt: string;
  evaluationDate: string;
  objectives: CarePlanObjective[];
}

export interface ECICEPAssessment {
  id: string;
  stratum: ECICEPStratum;
  chronicConditionsCount: number;
  dependencyLevel: 'Autovalente' | 'Riesgo de dependencia' | 'Dependencia leve' | 'Dependencia moderada/severa';
  ruralAccessBarriers: string;
  supportNetwork: string;
  caseManagerName: string;
  assessedAt: string;
  integratedCareActive: boolean;
  carePlan: CarePlan | null;
}

export type NeedPriority =
  | 'Evaluación inmediata conforme a protocolo'
  | 'Alta prioridad'
  | 'Preferente'
  | 'Programable'
  | 'Preventiva';

export type NeedStatus =
  | 'Abierta'
  | 'En gestión'
  | 'Citada'
  | 'Pospuesta'
  | 'Derivada'
  | 'Resuelta'
  | 'Descartada';

export interface ClinicalNeed {
  id: string;
  patientId: string;
  dedupKey: string;
  needType: string;
  reason: string;
  priority: NeedPriority;
  ruleCode: string;
  ruleVersion: string;
  detectedAt: string;
  recommendedEvalAt: string;
  responsibleName: string;
  sectorName: string;
  status: NeedStatus;
  actionsTaken: { date: string; user: string; note: string }[];
  outcome: string | null;
  justification?: string;
  validatedBy?: string | null;
  validatedAt?: string | null;
  linkedAppointmentId?: string | null;
}

export type AppointmentStage =
  | 'Necesidad detectada'
  | 'Pendiente de validación'
  | 'Solicitud de citación'
  | 'Programada'
  | 'Confirmada'
  | 'Atención realizada'
  | 'Seguimiento pendiente';

export interface Appointment {
  id: string;
  patientId: string;
  institutionId: string;
  stage: AppointmentStage;
  lifecycleState:
    | 'Necesidad asistencial detectada'
    | 'Sugerencia de control'
    | 'Solicitud de citación'
    | 'Cita programada'
    | 'Cita confirmada'
    | 'Atención realizada'
    | 'Inasistencia'
    | 'Reagendamiento'
    | 'Cancelación'
    | 'Cierre de necesidad';
  scheduledAt: string | null;
  suggestedAt: string | null;
  professionalName: string;
  appointmentType: string;
  sectorName: string;
  notes: string;
  linkedNeedId?: string | null;
  confirmedAt?: string | null;
  completedAt?: string | null;
}

export interface ContactAttempt {
  id: string;
  attemptedAt: string;
  modality:
    | 'Llamada telefónica'
    | 'Contacto autorizado por mensajería'
    | 'Visita domiciliaria'
    | 'Coordinación con posta rural'
    | 'Contacto mediante red de apoyo autorizada';
  outcome: 'Contactado - Reagendado' | 'No contesta' | 'Teléfono erróneo' | 'Rechaza atención temporalmente' | 'Requiere visita domiciliaria';
  notes: string;
  performedBy: string;
}

export interface RescueProcess {
  id: string;
  patientId: string;
  missedDate: string;
  expectedDate: string;
  daysOverdue: number;
  status: 'Pendiente de rescate' | 'En proceso de rescate' | 'Rescate efectivo' | 'Barrera de acceso identificada';
  reasonCategory: string;
  accessBarriers: string;
  responsibleName: string;
  recoveredAt: string | null;
  attempts: ContactAttempt[];
}

export interface Referral {
  id: string;
  patientId: string;
  specialty: string;
  destination: string;
  reason: string;
  priority: 'Urgente' | 'Prioritaria' | 'Ordinaria';
  status: 'Solicitada' | 'En lista de espera' | 'Agendada' | 'Atendida' | 'Contrarreferida';
  requestedAt: string;
  resolvedAt: string | null;
}

export interface GESTracking {
  id: string;
  patientId: string;
  problemName: string;
  guaranteeType: 'Diagnóstico' | 'Tratamiento' | 'Seguimiento';
  status: 'Cumplida' | 'En plazo' | 'Próxima a vencer' | 'Vencida';
  notifiedAt: string;
  deadlineAt: string;
}

export type PatientProgramStatus =
  | 'Activo'
  | 'Pasivo'
  | 'Egresado'
  | 'Trasladado'
  | 'Fallecido'
  | 'Abandono'
  | 'Alta clínica'
  | 'Derivado nivel secundario'
  | 'Rechazo voluntario';

export type BirthDateSource = 'exact_days' | 'manual' | 'estimated';

export interface Patient {
  id: string;
  institutionId: string;
  sectorId: string;
  sectorName: string;
  externalEhrId: string;
  rutMasked: string;
  fullName: string;
  birthDate: string;
  birthDateSource?: BirthDateSource;
  age: number;
  sex: 'Femenino' | 'Masculino';
  rurality: 'Urbano' | 'Rural';
  addressLocality: string;
  phoneMasked: string;
  program: 'PSCV' | 'ECICEP' | 'Integrado';
  programStatus: PatientProgramStatus;
  programStatusUpdatedAt?: string | null;
  programStatusReason?: string | null;
  deceasedAt?: string | null;
  enrolledAt: string;
  responsibleUserId: string;
  responsibleName: string;
  lastContactAt: string;
  nextControlAt: string | null;
  isSynthetic: boolean;
  diagnoses: Diagnosis[];
  vitals: VitalSign[];
  labs: LaboratoryResult[];
  encounters: ClinicalEncounter[];
  cvRisk: CardiovascularRiskAssessment;
  cvRiskHistory: CardiovascularRiskAssessment[];
  renal: RenalAssessment;
  foot: FootAssessment | null;
  retinal: RetinalScreening | null;
  medications: Medication[];
  pharmacyReviews?: PharmaceuticalReview[];
  ecicep: ECICEPAssessment;
  referrals: Referral[];
  ges: GESTracking[];
  // Computed clinical indicators (derived by deterministic engine, never hardcoded)
  htaCompensated: CompensationStatus;
  dm2Compensated: CompensationStatus;
  ldlCompensated: CompensationStatus;
  multifactorialControlled: boolean;
  ecgLastAt: string | null;
  holterLastAt?: string | null;
  diabeticEducationLastAt?: string | null;
  visualTestLastAt?: string | null;
  isMissedFollowUp: boolean;
  daysSinceLastControl: number;
  smoking?: boolean;
  sedentary?: boolean;
  palliativeCare?: boolean;
  homeboundCare?: boolean;
  venousUlcerActive?: boolean;
  isType1Diabetes?: boolean;
  amputationType?: string | null;
  lastAttentionType?: 'Ingreso' | 'Control';
  capturedColumns?: Record<
    string,
    {
      value: string | number | null;
      sourceFile: string;
      updatedAt: string;
    }
  >;
  // P3: Ley 21.719 ARCOP technical processing block during Oposición / Rectificación review
  processingBlocked?: boolean;
  processingBlockReason?: string;
  processingBlockArcopId?: string | null;
}

export type RuleStatus = 'Borrador' | 'En revisión' | 'Validada' | 'Activa' | 'Suspendida' | 'Histórica';
export type RuleCategory = 'Clínica' | 'Estadística' | 'Institucional';
export type RuleScope = 'Meta clínica individual' | 'Criterio estadístico REM' | 'Meta institucional';

export interface RuleTestCaseInput {
  age: number;
  pas?: number;
  pad?: number;
  hba1c?: number;
  ldl?: number;
  vfge?: number;
  rac?: number;
  daysOverdue?: number;
  hasSecondaryEvent?: boolean;
  hasHta?: boolean;
  hasDm2?: boolean;
  daysSinceLastControl?: number;
  ecgDaysSince?: number;
  bmi?: number;
  waistCm?: number;
  sex?: 'Femenino' | 'Masculino';
  smoking?: boolean;
  sedentary?: boolean;
  hasMissingCardioprotection?: boolean;
  nonHdl?: number;
  tg?: number;
  glicemia?: number;
  albumina?: number;
  hasInsulin?: boolean;
  recurrentHypoglycemia?: boolean;
  isAdmissionIncomplete?: boolean;
  holterPendingReview?: boolean;
}

export interface RuleTestCase {
  id: string;
  label: string;
  input: RuleTestCaseInput;
  expectedTriggered: boolean;
  expectedNote?: string;
}

export interface RuleVersionEntry {
  version: string;
  updatedAt: string;
  updatedBy: string;
  changeNote: string;
}

export interface ClinicalRule {
  id: string;
  code: string;
  name: string;
  description: string;
  ruleType: RuleCategory;
  scope: RuleScope;
  documentId: string;
  documentTitle: string;
  sectionRef: string;
  version: string;
  effectiveFrom: string;
  validUntil?: string | null;
  targetPopulation: string;
  inputVariables: string[];
  conditionExpression: string;
  exclusions: string;
  expectedOutcome: string;
  priority: NeedPriority;
  actionSuggested: string;
  status: RuleStatus;
  validatorName: string;
  validationDate?: string | null;
  isNormativelyValidated: boolean;
  testCases?: RuleTestCase[];
  versionHistory?: RuleVersionEntry[];
}

export interface NormativeDocument {
  id: string;
  title: string;
  issuer: string;
  docType: 'Orientación Técnica' | 'Vía Clínica' | 'Consenso' | 'Manual REM' | 'Marco Operativo' | 'Ley';
  year: number;
  version: string;
  publishedAt: string;
  effectiveFrom: string;
  officialUrl: string;
  relatedModules: string[];
  reviewStatus: 'Vigente validado' | 'Pendiente de validación' | 'En revisión' | 'Histórico';
  validatorName: string;
  pdfFilename?: string;
}

export interface CohortCriterion {
  id: string;
  field:
    | 'age'
    | 'sex'
    | 'sectorName'
    | 'rurality'
    | 'diagnosis'
    | 'cvRisk'
    | 'ecicepStratum'
    | 'htaCompensated'
    | 'dm2Compensated'
    | 'ldlCompensated'
    | 'renalGStage'
    | 'renalAStage'
    | 'hba1cValidity'
    | 'isMissedFollowUp'
    | 'footPending'
    | 'retinalPending'
    | 'medication'
    | 'heartsProtocol'
    | 'severeBp160_100'
    | 'hba1cGe9'
    | 'ecgValidity'
    | 'hasHolter'
    | 'footRiskCategory'
    | 'podologyValidity'
    | 'smoking'
    | 'sedentary'
    | 'nutritionalCategory'
    | 'waistRisk'
    | 'recurrentHypoglycemia'
    | 'palliativeCare'
    | 'homeboundCare'
    | 'indigenous'
    | 'migrant'
    | 'fonasaClass'
    | 'attentionType'
    | 'dm1Flag'
    | 'remExpiryRisk';
  operator: 'EQUALS' | 'NOT_EQUALS' | 'GT' | 'LT' | 'BETWEEN' | 'CONTAINS' | 'MISSING' | 'VALID' | 'EXPIRED';
  value: string;
  valueMax?: string;
}

export interface Cohort {
  id: string;
  institutionId: string;
  name: string;
  description: string;
  mode: 'Dinámica' | 'Histórica';
  logicOperator: 'AND' | 'OR';
  criteria: CohortCriterion[];
  createdBy: string;
  createdAt: string;
  sharedWithTeam: boolean;
  snapshotPatientIds?: string[];
}

export interface DataQualityIssue {
  id: string;
  patientId: string | null;
  patientName: string;
  issueType:
    | 'Identificador inválido'
    | 'Posible duplicado'
    | 'Sin sector asignado'
    | 'Examen sin unidad'
    | 'Valor fuera de rango'
    | 'Evaluación pendiente de validación'
    | 'Fecha inconsistente'
    | 'Registro sin procedencia';
  severity: 'Alta' | 'Media' | 'Baja';
  description: string;
  status: 'Abierto' | 'En revisión' | 'Justificado' | 'Resuelto';
  observation: string;
  detectedAt: string;
  resolvedBy?: string;
}

export interface ImportJob {
  id: string;
  institutionId: string;
  filename: string;
  importType:
    | 'Tarjetero Cardiovascular'
    | 'Evaluación Pie Diabético'
    | 'Procedimientos de Podología'
    | 'Procedimientos de Enfermería'
    | 'Pacientes'
    | 'Laboratorio'
    | 'Atenciones longitudinales'
    | 'Farmacia / FOFAR'
    | 'Diagnósticos'
    | 'Agenda'
    | 'Prestaciones';
  totalRows: number;
  insertedCount: number;
  updatedCount: number;
  errorCount: number;
  omittedNotInTarjeteroCount?: number;
  omittedNotInTarjeteroSamples?: string[];
  ruleNote?: string;
  status: 'Completado' | 'Completado con observaciones' | 'Revertido';
  executedBy: string;
  executedAt: string;
  templateName?: string;
}

export interface REMSnapshot {
  id: string;
  institutionId: string;
  year: number;
  cutDate: string;
  version: string;
  series: 'REM-A' | 'REM-P';
  status: 'Preliminar' | 'En revisión' | 'Validado' | 'Cerrado';
  validatedBy: string | null;
  createdAt: string;
  notes?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt: string;
  isRead: boolean;
  targetModule?: string;
}

export interface AuditLogEntry {
  id: string;
  sequenceNumber?: number;
  prevHash?: string;
  entryHash?: string;
  hmacSignature?: string;
  userId: string;
  userName: string;
  userRole: RoleCode;
  actionType: string;
  entityType: string;
  entityId: string;
  previousState?: string;
  newState?: string;
  reason?: string;
  ipAddress?: string;
  userAgent?: string;
  retentionUntil?: string;
  operationId: string;
  createdAt: string;
}

export interface AuditChainVerification {
  valid: boolean;
  totalEntries: number;
  verifiedEntries: number;
  brokenAtSequence: number | null;
  latestHash: string | null;
  checkedAt: string;
  storageMode: 'append-only-ndjson';
  retentionYears: number;
  hmacProtected?: boolean;
}

export type DatabaseSslMode = 'disable' | 'require-verify' | 'require-no-verify';

export interface SanitizedDatabaseConfig {
  connectBy: 'host' | 'url';
  host: string;
  port: number;
  database: string;
  username: string;
  sslMode: DatabaseSslMode;
  hasPasswordConfigured: boolean;
}

export interface DatabaseConnectionStatus {
  storageMode: 'postgres' | 'json';
  connected: boolean;
  source: 'env' | 'runtime' | 'none';
  activeLabel: string | null;
  lastError: string | null;
  patientCount: number;
  auditCount: number;
  config: SanitizedDatabaseConfig;
}

export interface DatabaseTestResult {
  ok: boolean;
  label: string;
  latencyMs: number;
  serverVersion: string;
  currentDatabase: string;
  currentUser: string;
  databases: string[];
  tables: string[];
  hasPscvSchema: boolean;
}

export interface SecurityPostureSummary {
  deploymentProfile: 'internet' | 'intranet';
  offlineIntranetMode: boolean;
  bindHost: string;
  trustProxyEnabled: boolean;
  hstsActive: boolean;
  encryptionAtRestActive: boolean;
  sessionSecretConfigured: boolean;
  auditHmacActive: boolean;
  strictProductionSecrets: boolean;
  sessionIdleMinutes: number;
  storageMode?: 'postgres' | 'json';
  databaseLabel?: string | null;
}

export type DlpPolicyMode = 'BLOQUEAR' | 'REDACTAR';

export interface PrivacyGovernanceConfig {
  allowExternalAi: boolean;
  dlpMode: DlpPolicyMode;
  minimizeSensitiveExcelColumns: boolean;
  retentionYears: number;
  legalBasisSummary: string;
  dpoContact: string;
  internationalTransferNotice: string;
  updatedAt: string;
  updatedBy: string;
}

export type ArcopRightType =
  | 'Acceso'
  | 'Rectificación'
  | 'Cancelación / Supresión'
  | 'Oposición'
  | 'Portabilidad';

export type ArcopStatus =
  | 'Recibida'
  | 'En evaluación'
  | 'Resuelta'
  | 'Rechazada por obligación clínica (DS 41)';

export interface ArcopRequest {
  id: string;
  institutionId?: string;
  patientId: string | null;
  requesterName: string;
  requesterRutMasked: string;
  rightType: ArcopRightType;
  description: string;
  status: ArcopStatus;
  submittedAt: string;
  dueDate: string;
  extendedDueDate?: string | null;
  extensionReason?: string | null;
  technicalBlockApplied?: boolean;
  resolvedAt: string | null;
  resolutionNotes: string;
  handledBy: string;
}

export type IncidentSeverity = 'Baja' | 'Media' | 'Alta' | 'Crítica';
export type IncidentStatus =
  | 'Detectado'
  | 'En contención'
  | 'Notificado CSIRT / Agencia'
  | 'Mitigado'
  | 'Cerrado';

export interface SecurityIncident {
  id: string;
  institutionId?: string;
  title: string;
  category:
    | 'Acceso no autorizado'
    | 'Fuga o exposición de datos sensibles'
    | 'Integridad de ficha clínica'
    | 'Disponibilidad / Servicio'
    | 'Transferencia indebida a terceros / IA';
  severity: IncidentSeverity;
  status: IncidentStatus;
  detectedAt: string;
  csirtEarlyAlertDeadline: string;
  csirtReportDeadline: string;
  csirtFinalReportDeadline?: string;
  affectedRecordsEstimate: number;
  notifiedCsirtAt: string | null;
  notifiedDataAgencyAt: string | null;
  notifiedSubjectsAt: string | null;
  finalReportSubmittedAt?: string | null;
  containmentActions: string;
  reportedBy: string;
}

export interface ProcessingActivityRecord {
  id: string;
  institutionId: string;
  activityName: string;
  purpose: string;
  legalBasis: string;
  dataCategories: string;
  recipients: string;
  internationalTransfer: boolean;
  retentionPeriod: string;
  securityMeasures: string;
  lastReviewedAt: string;
  ownerRole: string;
}

export interface DpiaAssessment {
  id: string;
  institutionId: string;
  title: string;
  scope: string;
  riskLevel: string;
  status: 'En evaluación' | 'Aprobada con seguimiento' | 'Requiere remediación';
  mitigationSummary: string;
  residualRisk: 'Bajo' | 'Bajo-Medio' | 'Medio' | 'Alto';
  reviewedBy: string;
  nextReviewDate: string;
  updatedAt: string;
}

export interface InstitutionalTarget {
  id: string;
  institutionId: string;
  indicatorCode: string;
  indicatorName: string;
  targetPercent: number;
  periodYear: number;
  normativeSource: string;
}

export interface GlobalFilters {
  institutionId: string;
  sectorId: string; // 'ALL' or sector id
  period: string; // e.g. '2026-12'
  cutDate: string; // ISO date
}

export interface CopilotStructuredResponse {
  resumen: string;
  datosUtilizados: string[];
  fechaCorte: string;
  criterioAplicado: string;
  limitaciones: string;
  fuenteNormativa: string;
  accionesSugeridas: string[];
  modoMotor?: 'deterministico_local' | 'ia_externa';
  versionMotor?: string;
}

export type DeterministicAlertSeverity = 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA';

export interface DeterministicAlertEvaluated {
  id: string;
  prioridad: number;
  categoria: string;
  severidad: DeterministicAlertSeverity;
  mensaje_clinico: string;
  accion_sugerida: string;
  referencia_guia: string;
  garantia_ges_asociada: string | null;
}

export interface DeterministicPatientEvaluation {
  versionMotor: string;
  fechaEvaluacion: string;
  alertas: DeterministicAlertEvaluated[];
  conteoPorSeveridad: Record<DeterministicAlertSeverity, number>;
  garantiasGesSugeridas: string[];
  requiereEvaluacionUrgente: boolean;
}

export interface PatientCopilotClinicalOverrides {
  deshidratacion_aguda?: boolean;
  sintomas_dano_organo_blanco?: boolean;
  sintomas_catabolicos_dm?: boolean;
  escala_fragilidad_cfs?: number | null;
  en_dialisis?: boolean;
  embarazo_o_deseo?: boolean;
  potasio_meq_l?: number | null;
}

export interface PatientCopilotStructuredResponse {
  resumenClinico: string;
  metasYBrechas: Array<{
    parametro: string;
    valorActual: string;
    metaMinsal: string;
    estado: 'Compensado' | 'Descompensado' | 'Sin dato';
  }>;
  alertasInercia: string;
  planCuidadosSugerido: string[];
  consegeriaPaciente: string;
  fuenteNormativa: string;
  modoMotor?: 'deterministico_local' | 'hibrido_ia';
  avisoClinico?: string;
  evaluacionDeterministica?: DeterministicPatientEvaluation;
}

export interface IndividualClinicalTargets {
  pasTarget: number;
  padTarget: number;
  bpRationale: string;
  hba1cTarget: number;
  hba1cRationale: string;
  ldlTarget: number;
  ldlRationale: string;
  normativeSources: string[];
}

export interface TargetEvaluationResult {
  targetPercent: number | null;
  status: 'En meta' | 'Brecha moderada' | 'Brecha crítica' | 'Sin meta definida';
  gapPercent: number | null;
  normativeSource: string;
}

export interface RuleSimulationResult {
  ruleCode: string;
  ruleName: string;
  scope: RuleScope;
  triggered: boolean;
  isNormativelyActive: boolean;
  evaluationNote: string;
  suggestedAction: string;
  testResults: {
    id: string;
    label: string;
    passed: boolean;
    actualTriggered: boolean;
    expectedTriggered: boolean;
    detail: string;
  }[];
}

export interface CareProgrammingParams {
  medYieldPerHour: number;
  enfYieldPerHour: number;
  nutYieldPerHour: number;
  podYieldPerHour: number;
  workingWeeksYear: number;
  medHoursPerWeek: number;
  enfHoursPerWeek: number;
  nutHoursPerWeek: number;
  podHoursPerWeek: number;
}

export interface CareProgrammingRow {
  estamento: string;
  annualDemand: number;
  yieldPerHour: number;
  hoursNeededYear: number;
  weeklyHoursAvailable: number;
  annualHoursAvailable: number;
  gapHoursYear: number;
}

export interface CareProgrammingSummary {
  activeCount: number;
  ecicepG2G3Count: number;
  dm2Count: number;
  footHighRiskCount: number;
  rows: CareProgrammingRow[];
  totalAnnualDemand: number;
  totalHoursNeededYear: number;
}

export interface TargetScenarioResult {
  targetPercent: number;
  hta: { actual: number; gapPct: number; patientsNeeded: number };
  dm2: { actual: number; gapPct: number; patientsNeeded: number };
  ldl: { actual: number; gapPct: number; patientsNeeded: number };
}

export interface PriorityResolutionMetrics {
  totalNeeds: number;
  openCount: number;
  inProgressCount: number;
  scheduledCount: number;
  resolvedCount: number;
  postponedOrDiscardedCount: number;
  validatedCount: number;
  resolutionRatePct: number;
  scheduledAppointmentsCount: number;
  confirmedAppointmentsCount: number;
  completedAppointmentsCount: number;
  noShowCount: number;
}


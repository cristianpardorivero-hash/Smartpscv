import {
  AnalyteType,
  Appointment,
  CardiovascularRiskAssessment,
  CareProgrammingParams,
  CareProgrammingSummary,
  ClinicalNeed,
  ClinicalRule,
  Cohort,
  CohortCriterion,
  CompensationStatus,
  DataQualityIssue,
  ExamClinicalStatus,
  ExamValidityStatus,
  IndividualClinicalTargets,
  InstitutionalTarget,
  LaboratoryResult,
  NormativeDocument,
  Patient,
  PriorityResolutionMetrics,
  RenalAStage,
  RenalAssessment,
  RenalConfirmationStatus,
  RenalGStage,
  RescueProcess,
  RiskCategory,
  RuleSimulationResult,
  RuleTestCaseInput,
  TargetEvaluationResult,
  TargetScenarioResult,
} from './types';

export const NORMATIVE_DOCUMENTS_SEED: NormativeDocument[] = [
  {
    id: 'doc-pscv-ot',
    title: 'Orientación Técnica Programa de Salud Cardiovascular',
    issuer: 'MINSAL — Departamento de Enfermedades No Transmisibles',
    docType: 'Orientación Técnica',
    year: 2017,
    version: 'v1.0 Vigente',
    publishedAt: '2017-07-01',
    effectiveFrom: '2017-08-01',
    officialUrl: 'https://redcronicas.minsal.cl/',
    relatedModules: ['Riesgo Cardiovascular', 'HTA', 'DM2', 'Dislipidemia'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Referente PSCV Hospital de Curepto',
  },
  {
    id: 'doc-consenso-2026',
    title: 'Consenso de Expertos sobre Prevención de Enfermedades Cardiovasculares y Cerebrovasculares 2026',
    issuer: 'MINSAL / Sociedades Científicas',
    docType: 'Consenso',
    year: 2026,
    version: '2026-Borrador Técnico',
    publishedAt: '2026-03-15',
    effectiveFrom: '2026-06-01',
    officialUrl: 'https://redcronicas.minsal.cl/',
    relatedModules: ['Riesgo Cardiovascular', 'Dislipidemia'],
    reviewStatus: 'Pendiente de validación',
    validatorName: 'Comité Técnico SSM (Pendiente)',
  },
  {
    id: 'doc-hearts',
    title: 'Estrategia HEARTS en las Américas — Vía Clínica HTA Chile',
    issuer: 'MINSAL / OPS',
    docType: 'Orientación Técnica',
    year: 2023,
    version: 'v2.1',
    publishedAt: '2023-05-10',
    effectiveFrom: '2023-06-01',
    officialUrl: 'https://redcronicas.minsal.cl/',
    relatedModules: ['Hipertensión', 'Farmacología'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Dirección Médica Hospital de Curepto',
  },
  {
    id: 'doc-dm2-via',
    title: 'Vía Clínica Diabetes Mellitus Tipo 2',
    issuer: 'MINSAL',
    docType: 'Vía Clínica',
    year: 2022,
    version: 'v1.2',
    publishedAt: '2022-11-01',
    effectiveFrom: '2023-01-01',
    officialUrl: 'https://redcronicas.minsal.cl/',
    relatedModules: ['Diabetes', 'Pie Diabético', 'Retinopatía'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Referente PSCV Hospital de Curepto',
  },
  {
    id: 'doc-erc-via',
    title: 'Vía Clínica Enfermedad Renal Crónica en Atención Primaria',
    issuer: 'MINSAL',
    docType: 'Vía Clínica',
    year: 2021,
    version: 'v1.0',
    publishedAt: '2021-09-15',
    effectiveFrom: '2021-10-01',
    officialUrl: 'https://redcronicas.minsal.cl/',
    relatedModules: ['Salud Renal', 'Exámenes'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Comité Clínico Curepto',
  },
  {
    id: 'doc-ecicep',
    title: 'Marco Operativo Estrategia de Cuidado Integral Centrado en las Personas (ECICEP)',
    issuer: 'MINSAL — DIVAP',
    docType: 'Marco Operativo',
    year: 2021,
    version: 'v2.0',
    publishedAt: '2021-04-01',
    effectiveFrom: '2021-05-01',
    officialUrl: 'https://www.minsal.cl/',
    relatedModules: ['ECICEP', 'Agenda', 'Continuidad'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Coordinación ECICEP Curepto',
  },
  {
    id: 'doc-rem-2026',
    title: 'Manuales REM Serie A y Serie P — Sección P4 PSCV y ECICEP',
    issuer: 'DEIS — MINSAL',
    docType: 'Manual REM',
    year: 2026,
    version: 'DEIS 2026 (Estructura Base)',
    publishedAt: '2026-01-15',
    effectiveFrom: '2026-01-01',
    officialUrl: 'https://deis.minsal.cl/',
    relatedModules: ['Reportes REM', 'Estadística'],
    reviewStatus: 'En revisión',
    validatorName: 'Unidad de Estadística Curepto',
  },
  {
    id: 'doc-ley-datos',
    title: 'Leyes 19.628, 21.719 (Protección de Datos Personales) y 20.584 (Derechos y Deberes del Paciente)',
    issuer: 'Biblioteca del Congreso Nacional de Chile',
    docType: 'Ley',
    year: 2024,
    version: 'Vigente',
    publishedAt: '2024-12-13',
    effectiveFrom: '2024-12-13',
    officialUrl: 'https://www.bcn.cl/leychile/',
    relatedModules: ['Seguridad', 'Auditoría', 'Exportaciones'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Asesoría Jurídica SSM',
  },
  {
    id: 'doc-fofar',
    title: 'Programa Fondo de Farmacia (FOFAR) y Servicios Farmacéuticos en APS',
    issuer: 'MINSAL — DIVAP',
    docType: 'Marco Operativo',
    year: 2023,
    version: 'v2.0 Vigente',
    publishedAt: '2023-03-01',
    effectiveFrom: '2023-04-01',
    officialUrl: 'https://www.minsal.cl/',
    relatedModules: ['Farmacia y FOFAR', 'Continuidad', 'ECICEP'],
    reviewStatus: 'Vigente validado',
    validatorName: 'Dirección Técnica Farmacia APS Curepto',
  },
];

export const CLINICAL_RULES_SEED: ClinicalRule[] = [
  {
    id: 'rule-hta-comp',
    code: 'PSCV-HTA-01',
    name: 'Evaluación de compensación de Hipertensión Arterial (<140/90 mmHg)',
    description: 'Evalúa compensación de PA según criterio PSCV vigente: PAS < 140 y PAD < 90 mmHg en personas de 15 a 79 años; en >=80 años se considera < 150/90 mmHg.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-pscv-ot',
    documentTitle: 'Orientación Técnica Programa de Salud Cardiovascular',
    sectionRef: 'Cap. IV — Metas terapéuticas HTA',
    version: '2017.1',
    effectiveFrom: '2017-08-01',
    validUntil: null,
    targetPopulation: 'Pacientes activos con diagnóstico HTA',
    inputVariables: ['PAS', 'PAD', 'Edad', 'Fecha medición PA'],
    conditionExpression: 'Edad < 80 ? (PAS < 140 && PAD < 90) : (PAS < 150 && PAD < 90)',
    exclusions: 'Mediciones sin fecha válida o antigüedad > 12 meses para estadística REM',
    expectedOutcome: 'Detectar descompensación de PA para revisión HEARTS',
    priority: 'Alta prioridad',
    actionSuggested: 'Programar control de PA seriada / evaluación médica protocolo HEARTS',
    status: 'Activa',
    validatorName: 'Dr. Referente PSCV Curepto',
    validationDate: '2026-01-10',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-hta-1', label: 'Adulto 65a con PA 146/88 (fuera de meta)', input: { age: 65, pas: 146, pad: 88, hasHta: true }, expectedTriggered: true },
      { id: 'tc-hta-2', label: 'Adulto 82a con PA 146/84 (compensado <150/90)', input: { age: 82, pas: 146, pad: 84, hasHta: true }, expectedTriggered: false },
      { id: 'tc-hta-3', label: 'Adulto 82a con PA 154/86 (fuera de meta >=150)', input: { age: 82, pas: 154, pad: 86, hasHta: true }, expectedTriggered: true },
    ],
    versionHistory: [
      { version: '2017.1', updatedAt: '2026-01-10', updatedBy: 'Dr. Referente PSCV Curepto', changeNote: 'Validación inicial según OT PSCV MINSAL 2017 y Vía Clínica HEARTS.' },
    ],
  },
  {
    id: 'rule-dm2-hba1c',
    code: 'PSCV-DM2-01',
    name: 'Compensación metabólica DM2 por HbA1c y vigencia semestral/anual',
    description: 'Verifica meta de HbA1c < 7.0% en menores de 80 años y < 8.0% en personas de 80 años o más, además de vigencia <= 6 meses en no compensados o <= 12 meses en compensados.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-dm2-via',
    documentTitle: 'Vía Clínica Diabetes Mellitus Tipo 2',
    sectionRef: 'Sección 3 — Seguimiento glicémico',
    version: '2022.1',
    effectiveFrom: '2023-01-01',
    validUntil: null,
    targetPopulation: 'Pacientes activos con diagnóstico DM2',
    inputVariables: ['HbA1c', 'Edad', 'Fecha HbA1c'],
    conditionExpression: '(Edad < 80 ? HbA1c < 7.0 : HbA1c < 8.0) && Vigencia <= 12m',
    exclusions: 'DM gestacional',
    expectedOutcome: 'Identificar HbA1c fuera de meta o examen vencido',
    priority: 'Alta prioridad',
    actionSuggested: 'Solicitar HbA1c de control y evaluación médica Vía Clínica DM2',
    status: 'Activa',
    validatorName: 'Referente PSCV Hospital de Curepto',
    validationDate: '2026-01-10',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-dm-1', label: 'Adulto 60a con HbA1c 7.4% (fuera de meta <7.0)', input: { age: 60, hba1c: 7.4, hasDm2: true }, expectedTriggered: true },
      { id: 'tc-dm-2', label: 'Adulto 83a con HbA1c 7.6% (en meta <8.0)', input: { age: 83, hba1c: 7.6, hasDm2: true }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2022.1', updatedAt: '2026-01-10', updatedBy: 'Referente PSCV Hospital de Curepto', changeNote: 'Alineación a Vía Clínica DM2 MINSAL 2022.' },
    ],
  },
  {
    id: 'rule-erc-screening',
    code: 'PSCV-ERC-01',
    name: 'Tamizaje anual cardiorrenal (Creatinina/VFGe + RAC)',
    description: 'Todo paciente con DM2 o HTA requiere evaluación anual conjunta de VFGe y Razón Albúmina/Creatinina (RAC). Un resultado alterado aislado no confirma ERC sin persistencia >= 3 meses.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-erc-via',
    documentTitle: 'Vía Clínica Enfermedad Renal Crónica en Atención Primaria',
    sectionRef: 'Algoritmo diagnóstico APS',
    version: '2021.1',
    effectiveFrom: '2021-10-01',
    validUntil: null,
    targetPopulation: 'Pacientes con HTA y/o DM2',
    inputVariables: ['VFGe', 'RAC', 'Fecha VFGe', 'Fecha RAC'],
    conditionExpression: 'VFGe vigente <= 12m && RAC vigente <= 12m (alteración si VFGe < 60 o RAC >= 30)',
    exclusions: 'ERC etapa 5 en diálisis crónica bajo control terciario exclusivo',
    expectedOutcome: 'Detectar evaluación renal incompleta o alteración persistente G3a+/A2+',
    priority: 'Preferente',
    actionSuggested: 'Solicitar creatinina con cálculo VFGe y RAC en orina aislada',
    status: 'Activa',
    validatorName: 'Comité Clínico Curepto',
    validationDate: '2026-01-12',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-erc-1', label: 'VFGe 52 mL/min y RAC 45 mg/g (alterado)', input: { age: 68, vfge: 52, rac: 45 }, expectedTriggered: true },
      { id: 'tc-erc-2', label: 'VFGe 82 mL/min y RAC 12 mg/g (conservado)', input: { age: 58, vfge: 82, rac: 12 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2021.1', updatedAt: '2026-01-12', updatedBy: 'Comité Clínico Curepto', changeNote: 'Incorpora regla de confirmación a 90 días según Vía Clínica ERC MINSAL.' },
    ],
  },
  {
    id: 'rule-pie-dm2',
    code: 'PSCV-PIE-01',
    name: 'Evaluación periódica de Pie Diabético según riesgo de ulceración',
    description: 'Requiere evaluación estructurada con monofilamento y pulsos al menos anual en bajo riesgo, semestral en riesgo moderado y trimestral/mensual en riesgo alto o máximo.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-dm2-via',
    documentTitle: 'Vía Clínica Diabetes Mellitus Tipo 2',
    sectionRef: 'Anexo Pie Diabético',
    version: '2022.1',
    effectiveFrom: '2023-01-01',
    validUntil: null,
    targetPopulation: 'Pacientes con DM2',
    inputVariables: ['Fecha última evaluación pie', 'Categoría riesgo ulceración'],
    conditionExpression: 'Evaluación de pie vencida o presencia de lesión activa',
    exclusions: 'Sin diagnóstico DM2',
    expectedOutcome: 'Derivación oportuna a enfermería/podología o curación avanzada',
    priority: 'Preferente',
    actionSuggested: 'Agendar evaluación de pie diabético y control podológico según riesgo',
    status: 'Activa',
    validatorName: 'Enfermería PSCV Curepto',
    validationDate: '2026-01-10',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-pie-1', label: 'Evaluación pie vencida > 0 días en DM2', input: { age: 64, hasDm2: true, daysOverdue: 45 }, expectedTriggered: true },
      { id: 'tc-pie-2', label: 'Evaluación pie al día', input: { age: 64, hasDm2: true, daysOverdue: 0 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2022.1', updatedAt: '2026-01-10', updatedBy: 'Enfermería PSCV Curepto', changeNote: 'Criterio de frecuencia por riesgo de ulceración.' },
    ],
  },
  {
    id: 'rule-retinal-dm2',
    code: 'PSCV-RET-01',
    name: 'Tamizaje de Retinopatía Diabética vigente',
    description: 'Seguimiento de tamizaje mediante retinografía o fondo de ojo según periodicidad configurada y seguimiento de garantía GES.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-dm2-via',
    documentTitle: 'Vía Clínica Diabetes Mellitus Tipo 2',
    sectionRef: 'Tamizaje Retinal y GES',
    version: '2022.1',
    effectiveFrom: '2023-01-01',
    validUntil: null,
    targetPopulation: 'Pacientes con DM2',
    inputVariables: ['Estado retinografía', 'Fecha último examen', 'Resultado'],
    conditionExpression: 'Estado === "Pendiente de indicación" || Vigencia vencida (>12m/24m)',
    exclusions: 'Ceguera bilateral documentada bajo control oftalmológico definitivo',
    expectedOutcome: 'Asegurar oportunidad de tamizaje retinal',
    priority: 'Programable',
    actionSuggested: 'Indicar retinografía digital o seguimiento de interconsulta oftalmología',
    status: 'Activa',
    validatorName: 'Referente PSCV Hospital de Curepto',
    validationDate: '2026-01-10',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-ret-1', label: 'Sin tamizaje retinal vigente (>0 días vencido)', input: { age: 67, hasDm2: true, daysOverdue: 30 }, expectedTriggered: true },
      { id: 'tc-ret-2', label: 'Tamizaje retinal vigente', input: { age: 67, hasDm2: true, daysOverdue: 0 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2022.1', updatedAt: '2026-01-10', updatedBy: 'Referente PSCV Hospital de Curepto', changeNote: 'Integrado con seguimiento GES Retinopatía.' },
    ],
  },
  {
    id: 'rule-rescate-inasistencia',
    code: 'PSCV-CONT-01',
    name: 'Alerta de inasistencia y pérdida de seguimiento en controles PSCV/ECICEP',
    description: 'Detecta pacientes con control vencido > 30 días respecto a fecha esperada o inasistencia registrada sin reagendamiento.',
    ruleType: 'Institucional',
    scope: 'Meta institucional',
    documentId: 'doc-ecicep',
    documentTitle: 'Marco Operativo ECICEP',
    sectionRef: 'Continuidad del cuidado y rescate',
    version: '2024.1',
    effectiveFrom: '2024-01-01',
    validUntil: null,
    targetPopulation: 'Población bajo control activa',
    inputVariables: ['Días desde último control', 'Próximo control programado', 'Riesgo CV'],
    conditionExpression: 'Atraso > 30 días sin cita programada futura',
    exclusions: 'Pacientes egresados o trasladados validados',
    expectedOutcome: 'Activar proceso de rescate priorizado por riesgo CV y ruralidad',
    priority: 'Alta prioridad',
    actionSuggested: 'Iniciar rescate telefónico, coordinación posta rural o visita domiciliaria',
    status: 'Activa',
    validatorName: 'Coordinación ECICEP Curepto',
    validationDate: '2026-01-15',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-cont-1', label: 'Atraso de 45 días respecto a fecha esperada', input: { age: 71, daysOverdue: 45 }, expectedTriggered: true },
      { id: 'tc-cont-2', label: 'Atraso de 15 días (dentro de margen)', input: { age: 71, daysOverdue: 15 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2024.1', updatedAt: '2026-01-15', updatedBy: 'Coordinación ECICEP Curepto', changeNote: 'Priorización territorial Curepto Urbano/Rural.' },
    ],
  },
  {
    id: 'rule-rem-vigencia',
    code: 'REM-P4-2026',
    name: 'Vigencia estadística de población bajo control REM-P4',
    description: 'Define vigencia estadística de controles (<= 12 meses desde fecha de corte) y criterios REM de compensación HTA/DM2. Pendiente validación plantilla DEIS definitiva 2026.',
    ruleType: 'Estadística',
    scope: 'Criterio estadístico REM',
    documentId: 'doc-rem-2026',
    documentTitle: 'Manuales REM Serie A y Serie P — Sección P4 PSCV y ECICEP',
    sectionRef: 'REM P4 Sección A y B',
    version: '2026.0-preliminar',
    effectiveFrom: '2026-01-01',
    validUntil: '2026-12-31',
    targetPopulation: 'Población PSCV >= 15 años',
    inputVariables: ['Último contacto clínico', 'Fecha de corte', 'Estado programa'],
    conditionExpression: 'Diferencia(FechaCorte, UltimoContacto) <= 365 días',
    exclusions: 'Pasivos/Egresados a la fecha de corte',
    expectedOutcome: 'Cálculo de denominador bajo control válido para reporte REM',
    priority: 'Preventiva',
    actionSuggested: 'Revisar consistencia estadística con Unidad de Estadística',
    status: 'En revisión',
    validatorName: 'Pendiente validación DEIS/Estadística',
    validationDate: null,
    isNormativelyValidated: false,
    testCases: [
      { id: 'tc-rem-1', label: 'Último contacto hace 400 días (>365 días)', input: { age: 65, daysSinceLastControl: 400 }, expectedTriggered: true },
      { id: 'tc-rem-2', label: 'Último contacto hace 90 días (<=365 días)', input: { age: 65, daysSinceLastControl: 90 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2026.0-preliminar', updatedAt: '2026-01-15', updatedBy: 'Unidad de Estadística Curepto', changeNote: 'Cargada como inactiva hasta validar plantilla DEIS 2026.' },
    ],
  },
  {
    id: 'rule-consenso-ldl-2026',
    code: 'CONS-2026-LDL',
    name: 'Metas intensivas de LDL según Consenso Prevención CV 2026',
    description: 'Propone umbral LDL < 55 mg/dL en riesgo muy alto extremo / prevención secundaria recurrente. NO ACTIVA hasta validación técnica oficial del Servicio de Salud Maule.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-consenso-2026',
    documentTitle: 'Consenso de Expertos sobre Prevención de Enfermedades Cardiovasculares y Cerebrovasculares 2026',
    sectionRef: 'Cap. Dislipidemias — Borrador',
    version: '2026.0-draft',
    effectiveFrom: '2026-06-01',
    validUntil: null,
    targetPopulation: 'Prevención secundaria CV',
    inputVariables: ['LDL', 'Antecedente IAM/ACV', 'Riesgo CV'],
    conditionExpression: 'Prevención secundaria && LDL >= 55 mg/dL',
    exclusions: 'Pendiente definición de exclusiones normativas',
    expectedOutcome: 'Pendiente de validación normativa',
    priority: 'Programable',
    actionSuggested: 'Pendiente de validación normativa antes de generar alertas activas',
    status: 'En revisión',
    validatorName: 'Pendiente de validación normativa',
    validationDate: null,
    isNormativelyValidated: false,
    testCases: [
      { id: 'tc-ldl-1', label: 'Prevención secundaria con LDL 62 mg/dL (>=55 mg/dL)', input: { age: 68, ldl: 62, hasSecondaryEvent: true }, expectedTriggered: true },
      { id: 'tc-ldl-2', label: 'Prevención secundaria con LDL 48 mg/dL (<55 mg/dL)', input: { age: 68, ldl: 48, hasSecondaryEvent: true }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2026.0-draft', updatedAt: '2026-03-15', updatedBy: 'Referente PSCV Hospital de Curepto', changeNote: 'Borrador técnico en espera de aprobación oficial SSM/MINSAL.' },
    ],
  },
  {
    id: 'rule-fofar-pickup',
    code: 'PSCV-FOFAR-01',
    name: 'Continuidad de retiro FOFAR, vigencia de receta crónica y adherencia',
    description: 'Detecta pacientes bajo control con fármacos PSCV/FOFAR que presentan atraso > 10 días en su retiro mensual, receta crónica vencida o adherencia baja, para activar rescate farmacéutico o renovación.',
    ruleType: 'Institucional',
    scope: 'Meta institucional',
    documentId: 'doc-fofar',
    documentTitle: 'Programa Fondo de Farmacia (FOFAR) y Servicios Farmacéuticos en APS',
    sectionRef: 'Continuidad terapéutica y rescate FOFAR',
    version: '2023.1',
    effectiveFrom: '2023-04-01',
    validUntil: null,
    targetPopulation: 'Pacientes activos con terapia farmacológica crónica PSCV/FOFAR',
    inputVariables: ['Fecha último retiro', 'Próximo retiro esperado', 'Vigencia receta', 'Adherencia'],
    conditionExpression: 'Atraso retiro > 10 días || Receta vencida || Adherencia === "Baja"',
    exclusions: 'Pacientes egresados, trasladados o sin esquema farmacológico activo',
    expectedOutcome: 'Rescate farmacéutico temprano o renovación oportuna de receta crónica',
    priority: 'Alta prioridad',
    actionSuggested: 'Activar seguimiento farmacéutico FOFAR y coordinar renovación de receta o rescate',
    status: 'Activa',
    validatorName: 'QF Dirección Técnica & Referente PSCV',
    validationDate: '2026-01-18',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-fof-1', label: 'Atraso retiro FOFAR 18 días (>10 días)', input: { age: 66, daysOverdue: 18 }, expectedTriggered: true },
      { id: 'tc-fof-2', label: 'Retiro al día (0 días de atraso)', input: { age: 66, daysOverdue: 0 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2023.1', updatedAt: '2026-01-18', updatedBy: 'QF Dirección Técnica & Referente PSCV', changeNote: 'Integración FOFAR MINSAL con rescate y renovación de recetas.' },
    ],
  },
  {
    id: 'rule-farm-safety-inertia',
    code: 'PSCV-FARM-02',
    name: 'Seguridad farmacológica renal/hipoglicemia y posible inercia terapéutica (HEARTS 4 sem)',
    description: 'Detecta señales de seguridad (Metformina con VFGe < 30, hipoglicemia reiterada con hipoglicemiantes/insulina, IECA/ARA-II sin control anual de creatinina) o descompensación HTA/DM2 persistente con retiro FOFAR al día.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-hearts',
    documentTitle: 'Estrategia HEARTS en las Américas — Vía Clínica HTA Chile',
    sectionRef: 'Titulación cada 4 semanas y seguridad farmacoterapéutica',
    version: '2023.2',
    effectiveFrom: '2023-06-01',
    validUntil: null,
    targetPopulation: 'Pacientes activos con farmacoterapia cardiovascular o hipoglicemiante',
    inputVariables: ['Fármacos activos', 'VFGe', 'Hipoglicemia 3+ ep.', 'Estado HTA/DM2', 'Adherencia retiro'],
    conditionExpression: '(Metformina && VFGe < 30) || Hipoglicemia3Ep || (Descompensado && RetiroAlDia)',
    exclusions: 'Pacientes > 80 años con metas individualizadas en rango',
    expectedOutcome: 'Revisión médica/QF para ajuste terapéutico seguro o intensificación HEARTS',
    priority: 'Alta prioridad',
    actionSuggested: 'Revisar esquema en comité médico/QF (ajuste renal o escalamiento HEARTS 4 semanas)',
    status: 'Activa',
    validatorName: 'Dirección Médica & QF Hospital de Curepto',
    validationDate: '2026-01-18',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-farm-1', label: 'Paciente con VFGe 26 mL/min en tratamiento', input: { age: 70, vfge: 26 }, expectedTriggered: true },
      { id: 'tc-farm-2', label: 'Paciente con PA 150/92 y adherencia al día', input: { age: 62, pas: 150, pad: 92, hasHta: true }, expectedTriggered: true },
      { id: 'tc-farm-3', label: 'Paciente compensado con VFGe 74 mL/min', input: { age: 62, pas: 124, pad: 76, vfge: 74, hasHta: true }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2023.2', updatedAt: '2026-01-18', updatedBy: 'Dirección Médica & QF Hospital de Curepto', changeNote: 'Cruce clínico HEARTS + seguridad renal/hipoglicemia.' },
    ],
  },
  {
    id: 'rule-ecg-vigencia',
    code: 'PSCV-ECG-01',
    name: 'Vigencia anual de Electrocardiograma en pacientes PSCV de riesgo',
    description: 'Verifica realización de ECG basal/anual (<= 12 meses) en pacientes activos con HTA, DM2, ECV establecida, IC o RCV Alto/Muy Alto.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-pscv-ot',
    documentTitle: 'Orientación Técnica Programa de Salud Cardiovascular',
    sectionRef: 'Cap. III — Evaluación inicial y seguimiento PSCV',
    version: '2023.1',
    effectiveFrom: '2023-01-01',
    validUntil: null,
    targetPopulation: 'Pacientes activos con HTA, DM2, IC, ECV o RCV Alto/Muy Alto',
    inputVariables: ['Fecha Último Electrocardiograma', 'ECG Procedimientos Enfermería'],
    conditionExpression: 'Sin ECG registrado || Antigüedad ECG > 365 días',
    exclusions: 'Cuidados paliativos exclusivos',
    expectedOutcome: 'Detectar brecha de ECG anual para solicitud o rescate en Enfermería',
    priority: 'Preferente',
    actionSuggested: 'Solicitar Electrocardiograma en sala de procedimientos de Enfermería',
    status: 'Activa',
    validatorName: 'Referente PSCV Hospital de Curepto',
    validationDate: '2026-02-01',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-ecg-1', label: 'ECG vencido hace 400 días (> 365 días)', input: { age: 67, ecgDaysSince: 400 }, expectedTriggered: true },
      { id: 'tc-ecg-2', label: 'ECG vigente hace 120 días (<= 365 días)', input: { age: 67, ecgDaysSince: 120 }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2023.1', updatedAt: '2026-02-01', updatedBy: 'Referente PSCV Hospital de Curepto', changeNote: 'Cruce bidireccional Tarjetero + Procedimientos de Enfermería (38320).' },
    ],
  },
  {
    id: 'rule-nut-minsal',
    code: 'PSCV-NUT-01',
    name: 'Evaluación nutricional MINSAL por edad (<65 vs >=65 años) y riesgo cardiometabólico',
    description: 'Clasifica IMC con puntos de corte diferenciados para adulto (<65 años: obesidad >=30) y adulto mayor (>=65 años: bajo peso <=23.0, obesidad >=32.0), cintura de riesgo (>=88 M / >=102 H) y triglicéridos >= 500 mg/dL.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-pscv-ot',
    documentTitle: 'Orientación Técnica Programa de Salud Cardiovascular',
    sectionRef: 'Valoración antropométrica y nutricional por ciclo vital',
    version: '2023.1',
    effectiveFrom: '2023-01-01',
    validUntil: null,
    targetPopulation: 'Población bajo control PSCV >= 15 años',
    inputVariables: ['IMC', 'Edad', 'Sexo', 'Circunferencia de Cintura', 'Triglicéridos'],
    conditionExpression: '(Edad < 65 ? IMC >= 30 : (IMC <= 23.0 || IMC >= 32.0)) || CinturaRiesgo',
    exclusions: 'Edema severo o embarazo',
    expectedOutcome: 'Derivar a intervención nutricional y verificar consistencia de Tarjetero',
    priority: 'Programable',
    actionSuggested: 'Programar control con Nutricionista e intervención de estilos de vida',
    status: 'Activa',
    validatorName: 'Nutrición & Referente PSCV Curepto',
    validationDate: '2026-02-01',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-nut-1', label: 'Adulto mayor 68a con IMC 26.8 (Normal AM)', input: { age: 68, bmi: 26.8 }, expectedTriggered: false },
      { id: 'tc-nut-2', label: 'Adulto 58a con IMC 31.2 (Obesidad <65)', input: { age: 58, bmi: 31.2 }, expectedTriggered: true },
      { id: 'tc-nut-3', label: 'Adulto mayor 72a con IMC 22.1 (Bajo peso AM <=23)', input: { age: 72, bmi: 22.1 }, expectedTriggered: true },
    ],
    versionHistory: [
      { version: '2023.1', updatedAt: '2026-02-01', updatedBy: 'Nutrición & Referente PSCV Curepto', changeNote: 'Criterios nutricionales diferenciados Adulto vs Adulto Mayor MINSAL.' },
    ],
  },
  {
    id: 'rule-habitos-pscv',
    code: 'PSCV-HAB-01',
    name: 'Consejería antitabáquica (5A) y abordaje de sedentarismo en PSCV',
    description: 'Detecta pacientes activos con registro de Tabaquismo o Sedentarismo en Tarjetero Cardiovascular para activar consejería breve 5A y prescripción de actividad física.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-pscv-ot',
    documentTitle: 'Orientación Técnica Programa de Salud Cardiovascular',
    sectionRef: 'Cap. II — Intervención en factores conductuales modificables',
    version: '2023.1',
    effectiveFrom: '2023-01-01',
    validUntil: null,
    targetPopulation: 'Pacientes activos con Tabaquismo o Sedentarismo consignado',
    inputVariables: ['Tabaquismo', 'Sedentarismo'],
    conditionExpression: 'Tabaquismo === true || Sedentarismo === true',
    exclusions: 'Pacientes en cuidados paliativos exclusivos',
    expectedOutcome: 'Ejecutar consejería breve 5A y plan de actividad física adaptado',
    priority: 'Preferente',
    actionSuggested: 'Realizar consejería breve 5A para cesación tabáquica / actividad física',
    status: 'Activa',
    validatorName: 'Referente PSCV Hospital de Curepto',
    validationDate: '2026-02-01',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-hab-1', label: 'Paciente con tabaquismo activo', input: { age: 55, smoking: true }, expectedTriggered: true },
      { id: 'tc-hab-2', label: 'Paciente sin tabaquismo ni sedentarismo', input: { age: 55, smoking: false, sedentary: false }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2023.1', updatedAt: '2026-02-01', updatedBy: 'Referente PSCV Hospital de Curepto', changeNote: 'Seguimiento conductual desde columnas Tabaquismo y Sedentarismo.' },
    ],
  },
  {
    id: 'rule-cardioproteccion-hearts',
    code: 'PSCV-CARD-01',
    name: 'Brechas de cardioprotección (Estatina/AAS), nefroprotección (IECA/ARA-II) y Protocolo HEARTS',
    description: 'Verifica Estatina en Prevención Secundaria o DM2 >=40/RCV Alto+, AAS en Prevención Secundaria, IECA/ARA-II en DM2 con albuminuria/ERC, y adherencia al Protocolo HEARTS en HTA.',
    ruleType: 'Clínica',
    scope: 'Meta clínica individual',
    documentId: 'doc-hearts',
    documentTitle: 'Estrategia HEARTS en las Américas — Vía Clínica HTA Chile',
    sectionRef: 'Terapia cardioprotectora y nefroprotectora basada en evidencia',
    version: '2023.1',
    effectiveFrom: '2023-06-01',
    validUntil: null,
    targetPopulation: 'Prevención Secundaria, DM2 >=40a, RCV Alto/Muy Alto, DM2+ERC y HTA',
    inputVariables: ['Estatina', 'Ácido Acetilsalicílico', 'Enalapril/Losartán', 'Usando Protocolo Hearts.', 'RAC', 'VFGe'],
    conditionExpression: 'Brecha de fármaco cardioprotector/nefroprotector según indicación clínica o Protocolo HEARTS = No',
    exclusions: 'Contraindicación documentada o cuidados paliativos exclusivos',
    expectedOutcome: 'Revisión médica para inicio o conciliación de terapia protectora y HEARTS',
    priority: 'Alta prioridad',
    actionSuggested: 'Evaluar indicación de Estatina / AAS / IECA-ARA-II y adhesión a Protocolo HEARTS',
    status: 'Activa',
    validatorName: 'Dirección Médica & Referente PSCV',
    validationDate: '2026-02-01',
    isNormativelyValidated: true,
    testCases: [
      { id: 'tc-card-1', label: 'Brecha cardioprotectora detectada', input: { age: 66, hasMissingCardioprotection: true }, expectedTriggered: true },
      { id: 'tc-card-2', label: 'Esquema cardioprotector completo', input: { age: 66, hasMissingCardioprotection: false }, expectedTriggered: false },
    ],
    versionHistory: [
      { version: '2023.1', updatedAt: '2026-02-01', updatedBy: 'Dirección Médica & Referente PSCV', changeNote: 'Cruce normativo OT PSCV + Vía Clínica DM2 + HEARTS.' },
    ],
  },
];

export function daysBetween(dateIsoA: string, dateIsoB: string): number {
  const a = new Date(dateIsoA).getTime();
  const b = new Date(dateIsoB).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function getLatestLab(patient: Patient, analyte: AnalyteType): LaboratoryResult | undefined {
  return [...patient.labs]
    .filter((l) => l.analyte === analyte && l.valueNumeric !== null)
    .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt))[0];
}

export function computeExamValidity(sampledAt: string | undefined, cutDate: string, maxMonths: number): ExamValidityStatus {
  if (!sampledAt) return 'Sin registro';
  const days = daysBetween(sampledAt, cutDate);
  const maxDays = maxMonths * 30.4;
  if (days > maxDays) return 'Vencido';
  if (days > maxDays - 45) return 'Próximo a vencer';
  return 'Vigente';
}

export function evaluateHTACompensation(patient: Patient, cutDate: string): CompensationStatus {
  const hasHTA = patient.diagnoses.some((d) => d.category === 'HTA' && d.isActive);
  if (!hasHTA) return 'No aplica';
  const latestVital = [...patient.vitals]
    .filter((v) => v.pas !== null && v.pad !== null)
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  if (!latestVital || latestVital.pas === null || latestVital.pad === null) return 'No evaluable';
  if (daysBetween(latestVital.measuredAt.slice(0, 10), cutDate) > 365) return 'No evaluable';
  const targetPas = patient.age >= 80 ? 150 : 140;
  const targetPad = 90;
  return latestVital.pas < targetPas && latestVital.pad < targetPad ? 'Compensado' : 'No compensado';
}

export function evaluateDM2Compensation(patient: Patient, cutDate: string): CompensationStatus {
  const hasDM2 = patient.diagnoses.some((d) => d.category === 'DM2' && d.isActive);
  if (!hasDM2) return 'No aplica';
  const latestHbA1c = getLatestLab(patient, 'HbA1c');
  if (!latestHbA1c || latestHbA1c.valueNumeric === null) return 'No evaluable';
  if (daysBetween(latestHbA1c.sampledAt, cutDate) > 365) return 'No evaluable';
  const target = patient.age >= 80 ? 8.0 : 7.0;
  return latestHbA1c.valueNumeric < target ? 'Compensado' : 'No compensado';
}

export function getLDLTarget(risk: RiskCategory, preventionType: 'Primaria' | 'Secundaria'): number {
  if (preventionType === 'Secundaria' || risk === 'Muy Alto') return 70;
  if (risk === 'Alto') return 100;
  return 130;
}

export function evaluateLDLCompensation(patient: Patient, cutDate: string): CompensationStatus {
  const hasDyslip = patient.diagnoses.some((d) => d.category === 'Dislipidemia' && d.isActive) ||
    patient.cvRisk.recordedRisk === 'Alto' ||
    patient.cvRisk.recordedRisk === 'Muy Alto';
  if (!hasDyslip) return 'No aplica';
  const latestLDL = getLatestLab(patient, 'LDL');
  if (!latestLDL || latestLDL.valueNumeric === null) return 'No evaluable';
  if (daysBetween(latestLDL.sampledAt, cutDate) > 365) return 'No evaluable';
  const target = getLDLTarget(patient.cvRisk.recordedRisk, patient.cvRisk.preventionType);
  return latestLDL.valueNumeric < target ? 'Compensado' : 'No compensado';
}

export function classifyRenalGStage(vfge: number | null): RenalGStage {
  if (vfge === null) return 'Sin dato';
  if (vfge >= 90) return 'G1';
  if (vfge >= 60) return 'G2';
  if (vfge >= 45) return 'G3a';
  if (vfge >= 30) return 'G3b';
  if (vfge >= 15) return 'G4';
  return 'G5';
}

export function classifyRenalAStage(rac: number | null): RenalAStage {
  if (rac === null) return 'Sin dato';
  if (rac < 30) return 'A1';
  if (rac <= 300) return 'A2';
  return 'A3';
}

export function computeCkdEpi2021(
  creatininaMgDl: number | null | undefined,
  age: number | null | undefined,
  sex: 'Femenino' | 'Masculino' | string
): number | null {
  if (creatininaMgDl === null || creatininaMgDl === undefined || !Number.isFinite(creatininaMgDl) || creatininaMgDl <= 0) {
    return null;
  }
  if (age === null || age === undefined || !Number.isFinite(age) || age < 15) {
    return null;
  }
  const isFemale = String(sex || '').toLowerCase().startsWith('f');
  const kappa = isFemale ? 0.7 : 0.9;
  const alpha = isFemale ? -0.241 : -0.302;
  const sexFactor = isFemale ? 1.012 : 1.0;
  const ratio = creatininaMgDl / kappa;
  const egfr =
    142 *
    Math.pow(Math.min(ratio, 1), alpha) *
    Math.pow(Math.max(ratio, 1), -1.2) *
    Math.pow(0.9938, age) *
    sexFactor;
  return Math.round(egfr * 10) / 10;
}

export function getEffectiveVfgeLab(patient: Patient): {
  valueNumeric: number | null;
  sampledAt: string | undefined;
  isDerivedCkdEpi: boolean;
} {
  const vfgeResults = patient.labs
    .filter((l) => l.analyte === 'VFGe' && l.valueNumeric !== null)
    .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt));
  const creatResults = patient.labs
    .filter((l) => l.analyte === 'Creatinina' && l.valueNumeric !== null)
    .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt));

  const latestVfge = vfgeResults[0];
  const latestCreat = creatResults[0];

  if (latestCreat && (!latestVfge || latestCreat.sampledAt > latestVfge.sampledAt)) {
    const computed = computeCkdEpi2021(latestCreat.valueNumeric, patient.age, patient.sex);
    if (computed !== null) {
      return { valueNumeric: computed, sampledAt: latestCreat.sampledAt, isDerivedCkdEpi: true };
    }
  }
  return {
    valueNumeric: latestVfge?.valueNumeric ?? null,
    sampledAt: latestVfge?.sampledAt,
    isDerivedCkdEpi: false,
  };
}

export function evaluateRenalStatus(patient: Patient): RenalAssessment {
  const vfgeResults = patient.labs
    .filter((l) => l.analyte === 'VFGe' && l.valueNumeric !== null)
    .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt));
  const creatResults = patient.labs
    .filter((l) => l.analyte === 'Creatinina' && l.valueNumeric !== null)
    .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt));
  const racResults = patient.labs
    .filter((l) => l.analyte === 'RAC' && l.valueNumeric !== null)
    .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt));

  const effectiveVfge = getEffectiveVfgeLab(patient);
  const effectiveSeries =
    vfgeResults.length >= 2
      ? vfgeResults.map((l) => ({ sampledAt: l.sampledAt, value: l.valueNumeric }))
      : creatResults.length >= 2
      ? creatResults
          .map((l) => ({
            sampledAt: l.sampledAt,
            value: computeCkdEpi2021(l.valueNumeric, patient.age, patient.sex),
          }))
          .filter((x): x is { sampledAt: string; value: number } => x.value !== null)
      : vfgeResults.map((l) => ({ sampledAt: l.sampledAt, value: l.valueNumeric }));

  const latestRac = racResults[0];
  const gStage = classifyRenalGStage(effectiveVfge.valueNumeric);
  const aStage = classifyRenalAStage(latestRac?.valueNumeric ?? null);

  let confirmationStatus: RenalConfirmationStatus = 'Evaluación incompleta';
  let persistencyChecked = false;

  if (gStage === 'Sin dato' || aStage === 'Sin dato') {
    confirmationStatus = 'Evaluación incompleta';
  } else {
    const isAltered = ['G3a', 'G3b', 'G4', 'G5'].includes(gStage) || ['A2', 'A3'].includes(aStage);
    const hasErcDx = patient.diagnoses.some((d) => d.category === 'ERC' && d.isActive);
    const firstVfge = effectiveSeries[0];
    const prevVfge = effectiveSeries[1];
    const prevRac = racResults[1];
    const hasTwoVfgeOver90Days =
      firstVfge &&
      prevVfge &&
      daysBetween(prevVfge.sampledAt, firstVfge.sampledAt) >= 90 &&
      (firstVfge.value ?? 99) < 60 &&
      (prevVfge.value ?? 99) < 60;
    const hasTwoRacOver90Days =
      latestRac &&
      prevRac &&
      daysBetween(prevRac.sampledAt, latestRac.sampledAt) >= 90 &&
      (latestRac.valueNumeric ?? 0) >= 30 &&
      (prevRac.valueNumeric ?? 0) >= 30;

    persistencyChecked = Boolean(hasTwoVfgeOver90Days || hasTwoRacOver90Days);

    if (!isAltered && !hasErcDx) {
      confirmationStatus = 'Hallazgo renal';
    } else if (hasErcDx || persistencyChecked) {
      confirmationStatus = 'Enfermedad renal confirmada';
    } else {
      confirmationStatus = 'Sospecha de enfermedad renal';
    }
  }

  return {
    id: `ren-${patient.id}`,
    assessedAt: effectiveVfge.sampledAt || latestRac?.sampledAt || patient.lastContactAt.slice(0, 10),
    gStage,
    aStage,
    confirmationStatus,
    egfrMethod: 'CKD-EPI 2021',
    normativeSource: 'Vía Clínica Enfermedad Renal Crónica MINSAL',
    persistencyChecked,
  };
}

export interface NutritionalEvaluation {
  category: 'Bajo peso' | 'Normal' | 'Sobrepeso' | 'Obesidad' | 'Sin dato';
  ageGroupRule: '<65 años' | '>=65 años (Adulto Mayor)';
  bmi: number | null;
  waistCm: number | null;
  waistRisk: boolean;
  tarjeteroRecorded: string | null;
  discrepancyNote: string | null;
}

function normalizeSimpleText(val: unknown): string {
  return String(val ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isCapturedColumnTruthy(patient: Patient, keys: string[]): boolean {
  if (!patient.capturedColumns) return false;
  for (const key of keys) {
    const raw = patient.capturedColumns[key]?.value;
    if (raw === null || raw === undefined || raw === '') continue;
    const norm = normalizeSimpleText(raw);
    if (!norm || ['0', 'no', 'false', 'sin', 'ninguna', 'ninguno', 'no aplica'].includes(norm)) continue;
    return true;
  }
  return false;
}

export function isCapturedColumnExplicitFalse(patient: Patient, keys: string[]): boolean {
  if (!patient.capturedColumns) return false;
  for (const key of keys) {
    const raw = patient.capturedColumns[key]?.value;
    if (raw === null || raw === undefined || raw === '') continue;
    const norm = normalizeSimpleText(raw);
    if (['0', 'no', 'false'].includes(norm)) return true;
  }
  return false;
}

export function evaluateNutritionalStatus(patient: Patient): NutritionalEvaluation {
  const latestVital = [...(patient.vitals || [])].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  let bmi = latestVital?.bmi ?? null;
  if ((bmi === null || !Number.isFinite(bmi)) && latestVital?.weightKg && latestVital?.heightCm && latestVital.heightCm > 50) {
    const hM = latestVital.heightCm / 100;
    bmi = Math.round((latestVital.weightKg / (hM * hM)) * 100) / 100;
  }
  const waistCm = latestVital?.waistCm ?? null;
  const isOlderAdult = patient.age >= 65;
  const ageGroupRule: NutritionalEvaluation['ageGroupRule'] = isOlderAdult
    ? '>=65 años (Adulto Mayor)'
    : '<65 años';

  let category: NutritionalEvaluation['category'] = 'Sin dato';
  if (bmi !== null && Number.isFinite(bmi) && bmi > 0) {
    if (isOlderAdult) {
      if (bmi <= 23.0) category = 'Bajo peso';
      else if (bmi <= 27.9) category = 'Normal';
      else if (bmi <= 31.9) category = 'Sobrepeso';
      else category = 'Obesidad';
    } else {
      if (bmi < 18.5) category = 'Bajo peso';
      else if (bmi < 25.0) category = 'Normal';
      else if (bmi < 30.0) category = 'Sobrepeso';
      else category = 'Obesidad';
    }
  }

  const waistRisk =
    waistCm !== null &&
    Number.isFinite(waistCm) &&
    ((patient.sex === 'Femenino' && waistCm >= 88) || (patient.sex === 'Masculino' && waistCm >= 102));

  const tarjeteroRecordedRaw = patient.capturedColumns?.['Estado Nutricional']?.value;
  const tarjeteroRecorded =
    tarjeteroRecordedRaw !== null && tarjeteroRecordedRaw !== undefined && String(tarjeteroRecordedRaw).trim()
      ? String(tarjeteroRecordedRaw).trim()
      : null;

  let discrepancyNote: string | null = null;
  if (category !== 'Sin dato' && tarjeteroRecorded) {
    const recNorm = normalizeSimpleText(tarjeteroRecorded);
    const catNorm = normalizeSimpleText(category);
    const expectedMatch =
      (catNorm === 'bajo peso' && (recNorm.includes('bajo') || recNorm.includes('enflaquec'))) ||
      (catNorm === 'normal' && recNorm.includes('normal')) ||
      (catNorm === 'sobrepeso' && recNorm.includes('sobrepeso')) ||
      (catNorm === 'obesidad' && recNorm.includes('obes'));
    if (!expectedMatch && (recNorm.includes('bajo') || recNorm.includes('normal') || recNorm.includes('sobrepeso') || recNorm.includes('obes'))) {
      discrepancyNote = `Tarjetero consigna "${tarjeteroRecorded}", pero IMC ${bmi} en ${ageGroupRule} corresponde a "${category}".`;
    }
  }

  return {
    category,
    ageGroupRule,
    bmi,
    waistCm,
    waistRisk,
    tarjeteroRecorded,
    discrepancyNote,
  };
}

function estimateChileanFramingham10YrPct(params: {
  age: number;
  sex: 'Femenino' | 'Masculino';
  pas: number;
  cholTotal: number;
  hdl: number | null;
  smoker: boolean;
  dm2: boolean;
}): number {
  const { age, sex, pas, cholTotal, hdl, smoker, dm2 } = params;
  const isF = sex === 'Femenino';
  let pts = 0;

  // Puntos calibrados según tablas Framingham adaptadas Chile (MINSAL OT PSCV)
  if (isF) {
    if (age < 35) pts -= 7;
    else if (age < 40) pts -= 3;
    else if (age < 45) pts += 0;
    else if (age < 50) pts += 3;
    else if (age < 55) pts += 6;
    else if (age < 60) pts += 8;
    else if (age < 65) pts += 10;
    else if (age < 70) pts += 12;
    else if (age < 75) pts += 14;
    else pts += 16;

    if (cholTotal < 160) pts += 0;
    else if (cholTotal < 200) pts += age < 50 ? 3 : 2;
    else if (cholTotal < 240) pts += age < 50 ? 6 : 4;
    else if (cholTotal < 280) pts += age < 50 ? 8 : 5;
    else pts += age < 50 ? 10 : 7;

    if (hdl !== null) {
      if (hdl >= 60) pts -= 1;
      else if (hdl >= 50) pts += 0;
      else if (hdl >= 40) pts += 1;
      else pts += 2;
    }

    if (pas < 120) pts += 0;
    else if (pas < 130) pts += 2;
    else if (pas < 140) pts += 3;
    else if (pas < 160) pts += 5;
    else pts += 6;

    if (smoker) pts += age < 50 ? 7 : 3;
    if (dm2) pts += 4;
  } else {
    if (age < 35) pts -= 9;
    else if (age < 40) pts -= 4;
    else if (age < 45) pts += 0;
    else if (age < 50) pts += 3;
    else if (age < 55) pts += 6;
    else if (age < 60) pts += 8;
    else if (age < 65) pts += 10;
    else if (age < 70) pts += 11;
    else if (age < 75) pts += 12;
    else pts += 13;

    if (cholTotal < 160) pts += 0;
    else if (cholTotal < 200) pts += age < 50 ? 4 : 3;
    else if (cholTotal < 240) pts += age < 50 ? 7 : 5;
    else if (cholTotal < 280) pts += age < 50 ? 9 : 6;
    else pts += age < 50 ? 11 : 8;

    if (hdl !== null) {
      if (hdl >= 60) pts -= 1;
      else if (hdl >= 50) pts += 0;
      else if (hdl >= 40) pts += 1;
      else pts += 2;
    }

    if (pas < 120) pts += 0;
    else if (pas < 130) pts += 1;
    else if (pas < 140) pts += 2;
    else if (pas < 160) pts += 3;
    else pts += 4;

    if (smoker) pts += age < 50 ? 6 : 3;
    if (dm2) pts += 3;
  }

  // Mapeo aproximado puntos -> riesgo coronario/CV a 10 años (%)
  if (isF) {
    if (pts <= 12) return 2;
    if (pts <= 15) return 4;
    if (pts <= 18) return 6;
    if (pts <= 20) return 9;
    if (pts <= 22) return 12;
    return 18;
  }
  if (pts <= 8) return 2;
  if (pts <= 11) return 4;
  if (pts <= 14) return 7;
  if (pts <= 16) return 9;
  if (pts <= 18) return 13;
  return 20;
}

export function recalculateCVRisk(patient: Patient, recordedRisk: RiskCategory): CardiovascularRiskAssessment {
  const hasSecondaryEvent =
    patient.diagnoses.some((d) => ['IAM', 'ACV', 'EAP', 'IC'].includes(d.category) && d.isActive) ||
    isCapturedColumnTruthy(patient, [
      'Antecedentes de Infarto (IAM)',
      'Accidente Cerebro Vascular Isquémico',
      'Accidente Cerebro Vascular Hemorragico',
      'Enfermedad Arterial Periférica (pulsos)',
      'Antec. Enf. CardioVascular Aterosclerótica',
      'Enfermedad aórtica aterosclerótica',
      'Enfermedad carotídea',
    ]);
  const hasDM2 = patient.diagnoses.some((d) => d.category === 'DM2' && d.isActive);
  const hasHTA = patient.diagnoses.some((d) => d.category === 'HTA' && d.isActive);
  const renal = evaluateRenalStatus(patient);
  const latestVital = [...patient.vitals].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  const latestChol = getLatestLab(patient, 'ColesterolTotal');
  const latestHdl = getLatestLab(patient, 'HDL');
  const latestLdl = getLatestLab(patient, 'LDL');
  const latestTg = getLatestLab(patient, 'Trigliceridos');
  const nut = evaluateNutritionalStatus(patient);

  const isSmoker = Boolean(
    patient.smoking ||
      isCapturedColumnTruthy(patient, ['Tabaquismo']) ||
      patient.cvRisk?.factorsConsidered?.some((f) => f.toLowerCase().includes('tabaquismo'))
  );
  const isSedentary = Boolean(
    patient.sedentary ||
      isCapturedColumnTruthy(patient, ['Sedentarismo']) ||
      patient.cvRisk?.factorsConsidered?.some((f) => f.toLowerCase().includes('sedentarismo'))
  );

  const factors: string[] = [];
  const missing: string[] = [];

  if (hasSecondaryEvent) factors.push('Antecedente de evento CV mayor / IC / EAP (prevención secundaria)');
  if (hasDM2) factors.push('Diabetes Mellitus Tipo 2 activa (criterio directo Alto)');
  if (hasHTA) factors.push('Hipertensión Arterial activa');
  if (isSmoker) factors.push('Tabaquismo activo');
  if (isSedentary) factors.push('Sedentarismo consignado');
  if (nut.waistRisk) factors.push(`Circunferencia de cintura de riesgo (${nut.waistCm} cm)`);
  if (['G3a', 'G3b', 'G4', 'G5'].includes(renal.gStage) || ['A2', 'A3'].includes(renal.aStage)) {
    factors.push(`Compromiso renal (${renal.gStage}/${renal.aStage})`);
  }
  if (latestChol?.valueNumeric) factors.push(`Colesterol Total ${latestChol.valueNumeric} mg/dL`);
  if (latestHdl?.valueNumeric) factors.push(`Colesterol HDL ${latestHdl.valueNumeric} mg/dL`);

  if (!latestVital?.pas) missing.push('Presión arterial reciente');
  if (!latestChol?.valueNumeric && !hasSecondaryEvent && !hasDM2) missing.push('Colesterol total para tabla chilena');

  let recalculated: RiskCategory = 'Moderado';
  let preventionType: 'Primaria' | 'Secundaria' = 'Primaria';

  if (hasSecondaryEvent) {
    recalculated = 'Muy Alto';
    preventionType = 'Secundaria';
  } else if (['G4', 'G5'].includes(renal.gStage) || (hasDM2 && renal.aStage === 'A3')) {
    recalculated = 'Muy Alto';
  } else if (
    hasDM2 ||
    renal.gStage === 'G3a' ||
    renal.gStage === 'G3b' ||
    renal.aStage === 'A3' ||
    (latestVital?.pas ?? 0) >= 160 ||
    (latestVital?.pad ?? 0) >= 100 ||
    (latestChol?.valueNumeric ?? 0) >= 280 ||
    (latestLdl?.valueNumeric ?? 0) >= 190
  ) {
    recalculated = 'Alto';
  } else if (missing.length > 0) {
    recalculated = 'No evaluable';
  } else {
    const scorePct = estimateChileanFramingham10YrPct({
      age: patient.age,
      sex: patient.sex,
      pas: latestVital!.pas!,
      cholTotal: latestChol!.valueNumeric!,
      hdl: latestHdl?.valueNumeric ?? null,
      smoker: isSmoker,
      dm2: hasDM2,
    });
    factors.push(`Tabla Framingham Chile estimada: ~${scorePct}% a 10 años`);

    const lowHdl =
      latestHdl?.valueNumeric !== undefined &&
      latestHdl?.valueNumeric !== null &&
      ((patient.sex === 'Femenino' && latestHdl.valueNumeric < 50) ||
        (patient.sex === 'Masculino' && latestHdl.valueNumeric < 40));
    const hasMetabolicModifier =
      (nut.waistRisk && ((latestTg?.valueNumeric ?? 0) >= 150 || lowHdl)) ||
      (nut.category === 'Obesidad' && isSedentary);

    if (scorePct >= 10) {
      recalculated = 'Alto';
    } else if (scorePct >= 5) {
      recalculated = hasMetabolicModifier && scorePct >= 8 ? 'Alto' : 'Moderado';
      if (hasMetabolicModifier) factors.push('Modificador metabólico (cintura de riesgo / dislipidemia aterogénica)');
    } else {
      recalculated = hasMetabolicModifier ? 'Moderado' : 'Bajo';
      if (hasMetabolicModifier) factors.push('Ajuste +1 categoría por síndrome metabólico / cintura abdominal');
    }
  }

  return {
    id: `rcv-calc-${patient.id}`,
    assessedAt: new Date().toISOString().slice(0, 10),
    recordedRisk,
    recalculatedRisk: recalculated,
    preventionType,
    ruleVersion: 'OT-PSCV-2017-v2.0-Chile',
    normativeSource: 'Orientación Técnica PSCV MINSAL (Tablas Framingham adaptadas Chile / Criterios directos)',
    factorsConsidered: factors.length > 0 ? factors : ['Edad, sexo y perfil de factores de riesgo estándar'],
    missingData: missing,
    validationStatus: recordedRisk === recalculated ? 'Validado' : 'Pendiente de validación',
    validatedBy: recordedRisk === recalculated ? patient.responsibleName : null,
  };
}

export function generatePatientNeeds(
  patient: Patient,
  rules: ClinicalRule[],
  cutDate: string
): ClinicalNeed[] {
  if (patient.programStatus !== 'Activo') return [];

  // CRITICAL INVARIANT: Only rules that are BOTH Active AND Normatively Validated may generate clinical alerts
  const activeValidatedRules = new Map(
    rules.filter((r) => r.status === 'Activa' && r.isNormativelyValidated).map((r) => [r.code, r])
  );

  const needs: ClinicalNeed[] = [];
  const addNeed = (
    ruleCode: string,
    needType: string,
    reason: string,
    recommendedEvalAt: string,
    overridePriority?: ClinicalNeed['priority']
  ) => {
    const rule = activeValidatedRules.get(ruleCode);
    if (!rule) return;
    const dedupKey = `${patient.id}::${rule.code}`;
    if (needs.some((n) => n.dedupKey === dedupKey)) return;
    needs.push({
      id: `need-${patient.id}-${rule.code}`,
      patientId: patient.id,
      dedupKey,
      needType,
      reason,
      priority: overridePriority ?? rule.priority,
      ruleCode: rule.code,
      ruleVersion: rule.version,
      detectedAt: cutDate,
      recommendedEvalAt,
      responsibleName: patient.responsibleName,
      sectorName: patient.sectorName,
      status: 'Abierta',
      actionsTaken: [],
      outcome: null,
    });
  };

  const isPalliative = Boolean(
    patient.palliativeCare ||
      isCapturedColumnTruthy(patient, ['Paciente pertenece a Programa de Cuidados Paliativos'])
  );

  // 1. HTA Check (including immediate protocol check for severe BP >= 180/110)
  const latestVital = [...patient.vitals].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  if (latestVital?.pas && latestVital?.pad && (latestVital.pas >= 180 || latestVital.pad >= 110)) {
    addNeed(
      'PSCV-HTA-01',
      'Evaluación HTA Crisis/Severa',
      `Presión arterial registrada ${latestVital.pas}/${latestVital.pad} mmHg supera umbral de seguridad.`,
      cutDate,
      'Evaluación inmediata conforme a protocolo'
    );
  } else if (!isPalliative && patient.htaCompensated === 'No compensado') {
    addNeed(
      'PSCV-HTA-01',
      'Revisión HTA descompensada',
      `Última PA ${latestVital?.pas ?? '--'}/${latestVital?.pad ?? '--'} mmHg fuera de meta terapéutica.`,
      addDaysIso(cutDate, 14)
    );
  }

  // 2. DM2 Check (ECICEP palliative adaptation avoids intensive glycemic targets >= 8.5%)
  const hasDM2 = patient.diagnoses.some((d) => d.category === 'DM2' && d.isActive);
  if (hasDM2) {
    const hba1c = getLatestLab(patient, 'HbA1c');
    const validity = computeExamValidity(hba1c?.sampledAt, cutDate, patient.dm2Compensated === 'No compensado' ? 6 : 12);
    if (isPalliative) {
      if ((hba1c?.valueNumeric ?? 0) >= 8.5) {
        addNeed(
          'PSCV-DM2-01',
          'Control glicémico sintomático (Cuidados Paliativos)',
          `HbA1c ${hba1c?.valueNumeric ?? '--'}% supera umbral de confort paliativo (>= 8.5%).`,
          addDaysIso(cutDate, 21),
          'Preferente'
        );
      }
    } else if (patient.dm2Compensated === 'No compensado') {
      addNeed(
        'PSCV-DM2-01',
        'Control DM2 fuera de meta',
        `HbA1c ${hba1c?.valueNumeric ?? '--'}% supera meta individualizada.`,
        addDaysIso(cutDate, 15),
        (hba1c?.valueNumeric ?? 0) >= 9.0 ? 'Alta prioridad' : 'Preferente'
      );
    } else if (validity === 'Vencido' || validity === 'Sin registro') {
      addNeed(
        'PSCV-DM2-01',
        'HbA1c vencida o sin registro',
        `HbA1c en estado "${validity}" a la fecha de corte ${cutDate}.`,
        addDaysIso(cutDate, 21),
        'Preferente'
      );
    }
  }

  // 3. Renal Screening & Nephrology Referral Check
  if (['G4', 'G5'].includes(patient.renal.gStage) || patient.renal.aStage === 'A3') {
    addNeed(
      'PSCV-ERC-01',
      'Derivación prioritaria a Nefrología (ERC avanzada / A3)',
      `Compromiso renal ${patient.renal.gStage}/${patient.renal.aStage} cumple criterio de derivación a especialidad según Vía Clínica ERC MINSAL.`,
      addDaysIso(cutDate, 15),
      'Alta prioridad'
    );
  } else if (!isPalliative && patient.renal.confirmationStatus === 'Evaluación incompleta') {
    addNeed(
      'PSCV-ERC-01',
      'Tamizaje renal incompleto (VFGe/RAC)',
      `Falta completar evaluación renal anual (${patient.renal.gStage} / ${patient.renal.aStage}).`,
      addDaysIso(cutDate, 30)
    );
  } else if (patient.renal.confirmationStatus === 'Sospecha de enfermedad renal') {
    addNeed(
      'PSCV-ERC-01',
      'Confirmar cronicidad renal (>=3 meses)',
      `Alteración renal ${patient.renal.gStage}/${patient.renal.aStage} sin segunda medición confirmatoria.`,
      addDaysIso(cutDate, 30),
      'Alta prioridad'
    );
  }

  // 4. Pie diabético, vascular, podología y úlceras venosas
  const recentInvasivePod = (patient.encounters || []).find((e) => {
    if (e.encounterType !== 'Podología') return false;
    const days = daysBetween(e.encounterDate.slice(0, 10), cutDate);
    if (days < 0 || days > 14) return false;
    return /onicectom|despiculiz|helotom|hemisectom/i.test(e.summary || '');
  });

  if (hasDM2 && patient.foot) {
    const hasActiveFootUlcer =
      patient.foot.lesions.some((l) => l.findingType === 'Úlcera activa') ||
      patient.foot.skinStatus === 'Lesión activa';
    const footDaysSincePod = patient.foot.podologyDate ? daysBetween(patient.foot.podologyDate, cutDate) : 9999;

    if (hasActiveFootUlcer) {
      addNeed(
        'PSCV-PIE-01',
        'Curación y manejo Pie Diabético ulcerado',
        'Lesión ulcerosa activa registrada en evaluación de pie diabético o curación compleja de enfermería.',
        cutDate,
        'Evaluación inmediata conforme a protocolo'
      );
    } else if (patient.foot.pulsesStatus === 'Ausentes') {
      addNeed(
        'PSCV-PIE-01',
        'Evaluación vascular prioritaria por pulsos ausentes',
        'Ausencia de pulsos pedios/tibiales registrada en pauta de Pie Diabético: descartar isquemia crítica y evaluar derivación vascular.',
        addDaysIso(cutDate, 7),
        'Alta prioridad'
      );
    } else if (
      recentInvasivePod &&
      (patient.foot.pulsesStatus === 'Disminuidos' ||
        patient.foot.monofilamentLeft === 'Ausente' ||
        patient.foot.monofilamentRight === 'Ausente')
    ) {
      addNeed(
        'PSCV-PIE-01',
        'Vigilancia post-procedimiento podológico invasivo',
        `Procedimiento invasivo reciente (${recentInvasivePod.encounterDate.slice(0, 10)}) en pie con neuropatía o alteración vascular: controlar evolución antes de 14 días.`,
        addDaysIso(recentInvasivePod.encounterDate.slice(0, 10), 14),
        'Alta prioridad'
      );
    } else if (!isPalliative && (!patient.foot.nextDueAt || patient.foot.nextDueAt < cutDate)) {
      addNeed(
        'PSCV-PIE-01',
        'Evaluación de Pie Diabético vencida',
        `Evaluación de pie vencida (riesgo ${patient.foot.riskCategory}).`,
        addDaysIso(cutDate, 20)
      );
    } else if (
      !isPalliative &&
      (((patient.foot.riskCategory === 'Alto' || patient.foot.riskCategory === 'Máximo / Pie ulcerado') &&
        footDaysSincePod > 90) ||
        (patient.foot.riskCategory === 'Moderado' && footDaysSincePod > 180))
    ) {
      addNeed(
        'PSCV-PIE-01',
        'Control podológico pendiente según riesgo',
        `Riesgo ${patient.foot.riskCategory} sin control podológico vigente (${patient.foot.podologyDate ? `último ${patient.foot.podologyDate}` : 'sin registro'}).`,
        addDaysIso(cutDate, 15),
        'Preferente'
      );
    }
  } else if (patient.venousUlcerActive || isCapturedColumnTruthy(patient, ['Ulcera Venosa Activa'])) {
    addNeed(
      'PSCV-PIE-01',
      'Curación compleja y seguimiento de úlcera venosa',
      'Úlcera venosa activa consignada: mantener curación avanzada en sala de Enfermería cada 14 días.',
      addDaysIso(cutDate, 14),
      'Preferente'
    );
  }

  // 5. Retinopatía
  if (!isPalliative && hasDM2 && patient.retinal) {
    if (
      patient.retinal.status === 'Pendiente de indicación' ||
      (patient.retinal.nextDueAt && patient.retinal.nextDueAt < cutDate)
    ) {
      addNeed(
        'PSCV-RET-01',
        'Tamizaje Retinopatía Diabética pendiente',
        `Estado actual: ${patient.retinal.status}. Requiere gestión de retinografía / oftalmología.`,
        addDaysIso(cutDate, 30)
      );
    }
  }

  // 6. Electrocardiograma basal/anual (Tarjetero + Enfermería 38320)
  const hasEcgEligibleCondition =
    patient.diagnoses.some(
      (d) => d.isActive && ['HTA', 'DM2', 'IAM', 'ACV', 'EAP', 'IC'].includes(d.category)
    ) ||
    patient.cvRisk.recordedRisk === 'Alto' ||
    patient.cvRisk.recordedRisk === 'Muy Alto';

  if (!isPalliative && hasEcgEligibleCondition) {
    const ecgExpired = !patient.ecgLastAt || daysBetween(patient.ecgLastAt, cutDate) > 365;
    if (ecgExpired) {
      const highPriorityEcg =
        patient.cvRisk.recordedRisk === 'Muy Alto' ||
        patient.diagnoses.some((d) => d.isActive && ['IAM', 'ACV', 'IC'].includes(d.category));
      addNeed(
        'PSCV-ECG-01',
        'Electrocardiograma basal/anual pendiente',
        patient.ecgLastAt
          ? `Último ECG registrado el ${patient.ecgLastAt} (> 12 meses al corte ${cutDate}).`
          : 'Sin registro de Electrocardiograma en Tarjetero ni en Procedimientos de Enfermería.',
        addDaysIso(cutDate, 30),
        highPriorityEcg ? 'Preferente' : 'Programable'
      );
    }
  }

  // 7. Valoración Nutricional MINSAL (<65 vs >=65) & Dislipidemia severa
  const nutEval = evaluateNutritionalStatus(patient);
  const latestTg = getLatestLab(patient, 'Trigliceridos');
  if ((latestTg?.valueNumeric ?? 0) >= 500) {
    addNeed(
      'PSCV-NUT-01',
      'Hipertrigliceridemia severa (TG >= 500 mg/dL)',
      `Triglicéridos en ${latestTg!.valueNumeric} mg/dL: riesgo de pancreatitis; requiere intervención nutricional y farmacológica.`,
      addDaysIso(cutDate, 7),
      'Alta prioridad'
    );
  } else if (patient.age >= 65 && nutEval.category === 'Bajo peso') {
    addNeed(
      'PSCV-NUT-01',
      'Bajo peso en Adulto Mayor (IMC <= 23.0)',
      `IMC ${nutEval.bmi} en ${patient.age} años (punto de corte MINSAL Adulto Mayor <= 23.0). Evaluar riesgo de desnutrición y fragilidad.`,
      addDaysIso(cutDate, 15),
      'Preferente'
    );
  } else if (!isPalliative && (nutEval.category === 'Obesidad' || nutEval.waistRisk)) {
    addNeed(
      'PSCV-NUT-01',
      nutEval.category === 'Obesidad'
        ? 'Intervención nutricional por Obesidad (criterio MINSAL por edad)'
        : 'Riesgo cardiometabólico por Circunferencia de Cintura',
      nutEval.category === 'Obesidad'
        ? `IMC ${nutEval.bmi} corresponde a Obesidad según rango ${nutEval.ageGroupRule}.`
        : `Circunferencia de cintura ${nutEval.waistCm} cm supera umbral de riesgo (${patient.sex === 'Femenino' ? '>=88 cm' : '>=102 cm'}).`,
      addDaysIso(cutDate, 30),
      'Programable'
    );
  }

  // 8. Factores conductuales: Tabaquismo (5A) y Sedentarismo
  if (!isPalliative) {
    const isSmoker = Boolean(patient.smoking || isCapturedColumnTruthy(patient, ['Tabaquismo']));
    const isSedentary = Boolean(patient.sedentary || isCapturedColumnTruthy(patient, ['Sedentarismo']));
    if (isSmoker) {
      addNeed(
        'PSCV-HAB-01',
        'Consejería breve antitabáquica (Estrategia 5A)',
        'Tabaquismo activo consignado en Tarjetero Cardiovascular: indicar consejería 5A y seguimiento de cesación.',
        addDaysIso(cutDate, 21),
        'Preferente'
      );
    } else if (isSedentary) {
      addNeed(
        'PSCV-HAB-01',
        'Prescripción de actividad física por sedentarismo',
        'Sedentarismo consignado: incorporar metas progresivas de ejercicio aeróbico y fuerza en plan integral.',
        addDaysIso(cutDate, 30),
        'Programable'
      );
    }
  }

  // 9. Cardioprotección, Nefroprotección y Adherencia HEARTS
  if (!isPalliative) {
    const hasSecondary =
      patient.cvRisk.preventionType === 'Secundaria' ||
      patient.diagnoses.some((d) => d.isActive && ['IAM', 'ACV', 'EAP', 'IC'].includes(d.category));
    const hasHTA = patient.diagnoses.some((d) => d.isActive && d.category === 'HTA');
    const hasErcOrAlb =
      ['G3a', 'G3b', 'G4', 'G5'].includes(patient.renal.gStage) || ['A2', 'A3'].includes(patient.renal.aStage);
    const activeMeds = patient.medications.filter((m) => !m.endedAt);
    const hasAnyMedContext =
      activeMeds.length > 0 || Boolean(patient.capturedColumns) || hasSecondary || (hasDM2 && hasErcOrAlb);

    if (hasAnyMedContext) {
      const hasStatin =
        activeMeds.some((m) => /estatina|atorvast|simvast|rosuvast|pravast/i.test(`${m.drugName} ${m.activeIngredient}`)) ||
        isCapturedColumnTruthy(patient, ['Estatina']);
      const hasAas =
        activeMeds.some((m) => /acetilsalicil|aas|aspirina|clopidogrel/i.test(`${m.drugName} ${m.activeIngredient}`)) ||
        isCapturedColumnTruthy(patient, ['Ácido Acetilsalicílico']);
      const hasIecaAra =
        activeMeds.some((m) => /enalapril|losart|valsart|captopril|ramipril|ieca|ara/i.test(`${m.drugName} ${m.activeIngredient}`)) ||
        isCapturedColumnTruthy(patient, ['Enalapril, Losartán']);
      const heartsExplicitNo = isCapturedColumnExplicitFalse(patient, ['Usando Protocolo Hearts.']);

      const gaps: string[] = [];
      if (hasSecondary && !hasAas && patient.diagnoses.some((d) => d.isActive && ['IAM', 'ACV', 'EAP'].includes(d.category))) {
        gaps.push('sin antiagregación plaquetaria (AAS) en prevención secundaria');
      }
      if (
        (hasSecondary || (hasDM2 && patient.age >= 40) || patient.cvRisk.recordedRisk === 'Alto' || patient.cvRisk.recordedRisk === 'Muy Alto') &&
        !hasStatin
      ) {
        gaps.push('sin Estatina indicada por RCV Alto/Muy Alto o DM2 >=40 años');
      }
      if (hasDM2 && hasErcOrAlb && !hasIecaAra) {
        gaps.push('sin nefroprotección IECA/ARA-II ante albuminuria/ERC');
      }
      if (hasHTA && heartsExplicitNo) {
        gaps.push('HTA con Protocolo HEARTS marcado "No" en Tarjetero');
      }

      if (gaps.length > 0) {
        addNeed(
          'PSCV-CARD-01',
          'Brecha de cardioprotección / Protocolo HEARTS',
          `Revisión terapéutica recomendada: ${gaps.join('; ')}.`,
          addDaysIso(cutDate, 14),
          hasSecondary || (hasDM2 && hasErcOrAlb) ? 'Alta prioridad' : 'Preferente'
        );
      }
    }
  }

  // 10. Inasistencia / Continuidad
  if (patient.isMissedFollowUp) {
    addNeed(
      'PSCV-CONT-01',
      'Rescate de paciente inasistente',
      `Atraso de ${patient.daysSinceLastControl} días desde último control sin próxima cita vigente.`,
      addDaysIso(cutDate, 7),
      patient.cvRisk.recordedRisk === 'Muy Alto' || patient.cvRisk.recordedRisk === 'Alto'
        ? 'Alta prioridad'
        : 'Preferente'
    );
  }

  // 11. Farmacia FOFAR & Seguridad Farmacoterapéutica / Inercia HEARTS
  const pharm = evaluatePatientPharmacy(patient, cutDate);
  if (pharm.pickupStatus === 'Atraso en retiro FOFAR' || pharm.pickupStatus === 'Receta vencida' || pharm.hasLowAdherence) {
    addNeed(
      'PSCV-FOFAR-01',
      pharm.pickupStatus === 'Receta vencida'
        ? 'Renovación de receta crónica FOFAR'
        : 'Rescate y consejería de adherencia FOFAR',
      pharm.pickupSummary,
      addDaysIso(cutDate, 7),
      pharm.maxPickupOverdueDays > 30 ? 'Alta prioridad' : 'Preferente'
    );
  }

  if (pharm.safetyAlerts.length > 0) {
    addNeed(
      'PSCV-FARM-02',
      'Alerta de seguridad farmacoterapéutica (PRM)',
      pharm.safetyAlerts.join(' · '),
      addDaysIso(cutDate, 5),
      'Alta prioridad'
    );
  } else if (!isPalliative && pharm.possibleTherapeuticInertia) {
    addNeed(
      'PSCV-FARM-02',
      'Revisión por posible inercia terapéutica (HEARTS / DM2)',
      pharm.inertiaReason || 'Descompensación persistente pese a retiro FOFAR al día.',
      addDaysIso(cutDate, 14),
      'Preferente'
    );
  }

  return needs;
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function evaluateCohort(patients: Patient[], cohort: Cohort, cutDate: string): Patient[] {
  if (cohort.mode === 'Histórica' && cohort.snapshotPatientIds) {
    const idSet = new Set(cohort.snapshotPatientIds);
    return patients.filter((p) => idSet.has(p.id));
  }
  if (cohort.criteria.length === 0) return patients;

  return patients.filter((p) => {
    const results = cohort.criteria.map((c) => matchCriterion(p, c, cutDate));
    return cohort.logicOperator === 'AND' ? results.every(Boolean) : results.some(Boolean);
  });
}

const MEDICATION_FAMILY_ALIASES: Record<string, string[]> = {
  estatina: ['estatina', 'atorvastatina', 'simvastatina', 'rosuvastatina', 'pravastatina'],
  'estatina (atorvastatina / simvastatina)': [
    'estatina',
    'atorvastatina',
    'simvastatina',
    'rosuvastatina',
    'pravastatina',
  ],
  'ieca / ara-ii': [
    'ieca',
    'ara-ii',
    'ara ii',
    'enalapril',
    'losartan',
    'valsartan',
    'captopril',
    'ramipril',
    'telmisartan',
    'irbesartan',
  ],
  'enalapril / losartan': ['enalapril / losartan', 'enalapril', 'losartan', 'ieca', 'ara-ii', 'ara ii'],
  ieca: ['ieca', 'enalapril', 'captopril', 'ramipril'],
  'ara-ii': ['ara-ii', 'ara ii', 'losartan', 'valsartan', 'telmisartan', 'irbesartan'],
  'hipoglicemiantes orales': [
    'hipoglicemiante',
    'metformina',
    'glibenclamida',
    'glimepirida',
    'sitagliptina',
    'linagliptina',
    'empagliflozina',
    'dapagliflozina',
  ],
  'hipoglicemiantes orales (metformina / otros)': [
    'hipoglicemiante',
    'metformina',
    'glibenclamida',
    'glimepirida',
    'sitagliptina',
    'linagliptina',
    'empagliflozina',
    'dapagliflozina',
  ],
  'acido acetilsalicilico (aas)': ['acetilsalicilico', 'aas', 'aspirina'],
  aas: ['acetilsalicilico', 'aas', 'aspirina'],
  aspirina: ['acetilsalicilico', 'aas', 'aspirina'],
  'otros antihipertensivos': [
    'antihipertensivo',
    'amlodipino',
    'hidroclorotiazida',
    'carvedilol',
    'furosemida',
    'espironolactona',
    'nifedipino',
    'atenolol',
  ],
};

function normalizeMedQuery(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesActiveMedication(p: Patient, query: string): boolean {
  const q = normalizeMedQuery(query);
  if (!q) return true;
  const activeMeds = p.medications.filter((m) => !m.endedAt);
  if (activeMeds.length === 0) return false;
  const keywords = MEDICATION_FAMILY_ALIASES[q] ?? [q];
  return activeMeds.some((m) => {
    const haystack = normalizeMedQuery(`${m.drugName} ${m.activeIngredient} ${m.heartsStep ?? ''}`);
    return keywords.some((kw) => haystack.includes(kw));
  });
}

function matchCriterion(p: Patient, c: CohortCriterion, cutDate: string): boolean {
  switch (c.field) {
    case 'age': {
      const val = Number(c.value);
      const max = Number(c.valueMax ?? val);
      if (c.operator === 'GT') return p.age > val;
      if (c.operator === 'LT') return p.age < val;
      if (c.operator === 'BETWEEN') return p.age >= val && p.age <= max;
      return p.age === val;
    }
    case 'sex':
      return c.operator === 'NOT_EQUALS' ? p.sex !== c.value : p.sex === c.value;
    case 'sectorName':
      return c.operator === 'NOT_EQUALS' ? p.sectorName !== c.value : p.sectorName === c.value;
    case 'rurality':
      return c.operator === 'NOT_EQUALS' ? p.rurality !== c.value : p.rurality === c.value;
    case 'diagnosis': {
      const hasDx = p.diagnoses.some((d) => d.isActive && d.category === c.value);
      return c.operator === 'NOT_EQUALS' ? !hasDx : hasDx;
    }
    case 'cvRisk':
      return c.operator === 'NOT_EQUALS' ? p.cvRisk.recordedRisk !== c.value : p.cvRisk.recordedRisk === c.value;
    case 'ecicepStratum':
      return c.operator === 'NOT_EQUALS' ? p.ecicep.stratum !== c.value : p.ecicep.stratum === c.value;
    case 'htaCompensated':
      return c.operator === 'NOT_EQUALS' ? p.htaCompensated !== c.value : p.htaCompensated === c.value;
    case 'dm2Compensated':
      return c.operator === 'NOT_EQUALS' ? p.dm2Compensated !== c.value : p.dm2Compensated === c.value;
    case 'ldlCompensated':
      return c.operator === 'NOT_EQUALS' ? p.ldlCompensated !== c.value : p.ldlCompensated === c.value;
    case 'renalGStage':
      return c.operator === 'NOT_EQUALS' ? p.renal.gStage !== c.value : p.renal.gStage === c.value;
    case 'renalAStage':
      return c.operator === 'NOT_EQUALS' ? p.renal.aStage !== c.value : p.renal.aStage === c.value;
    case 'hba1cValidity': {
      const hb = getLatestLab(p, 'HbA1c');
      const v = computeExamValidity(hb?.sampledAt, cutDate, 12);
      if (c.operator === 'MISSING') return v === 'Sin registro';
      if (c.operator === 'EXPIRED') return v === 'Vencido';
      if (c.operator === 'VALID') return v === 'Vigente';
      return v === c.value;
    }
    case 'isMissedFollowUp':
      return String(p.isMissedFollowUp) === c.value;
    case 'footPending':
      return Boolean(p.foot && (!p.foot.nextDueAt || p.foot.nextDueAt < cutDate));
    case 'retinalPending':
      return Boolean(
        p.retinal &&
          (p.retinal.status === 'Pendiente de indicación' ||
            (p.retinal.nextDueAt && p.retinal.nextDueAt < cutDate))
      );
    case 'medication': {
      if (!c.value.trim()) return true;
      const usesMed = matchesActiveMedication(p, c.value);
      return c.operator === 'NOT_EQUALS' ? !usesMed : usesMed;
    }
    default:
      return true;
  }
}

export interface DashboardSnapshot {
  totalHistorical: number;
  activeUnderControl: number;
  hta: { num: number; den: number; pct: number };
  dm2: { num: number; den: number; pct: number };
  ldl: { num: number; den: number; pct: number };
  multifactorial: { num: number; den: number; pct: number };
  renalCoverage: { num: number; den: number; pct: number };
  hba1cValidity: { num: number; den: number; pct: number };
  lipidValidity: { num: number; den: number; pct: number };
  footCoverage: { num: number; den: number; pct: number };
  retinalCoverage: { num: number; den: number; pct: number };
  ecgCoverage: { num: number; den: number; pct: number };
  secondaryPrevention: { num: number; den: number; pct: number };
  riskDistribution: { name: string; count: number }[];
  sectorComparison: {
    sector: string;
    total: number;
    htaPct: number;
    dm2Pct: number;
    renalPct: number;
    missed: number;
  }[];
  continuity: {
    overdueControls: number;
    missedPatients: number;
    inRescue: number;
    effectiveRescues: number;
    withoutNextAppointment: number;
    avgRecoveryDays: number;
    reasons: { reason: string; count: number }[];
  };
  careDemand: {
    pendingNeedsPatients: number;
    totalOpenNeeds: number;
    scheduledAppointments: number;
    completedAppointments: number;
    pendingAppointments: number;
    dqOpenIssues: number;
    nonEvaluableRisk: number;
    withoutSector: number;
  };
  monthlyTrend: {
    month: string;
    htaPct: number;
    dm2Pct: number;
    activeCount: number;
  }[];
}

export function computeDashboardMetrics(
  patients: Patient[],
  needs: ClinicalNeed[],
  appointments: Appointment[],
  rescues: RescueProcess[],
  dqIssues: DataQualityIssue[],
  targets: InstitutionalTarget[],
  cutDate: string
): DashboardSnapshot {
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const htaPatients = active.filter((p) => p.diagnoses.some((d) => d.category === 'HTA' && d.isActive));
  const htaComp = htaPatients.filter((p) => p.htaCompensated === 'Compensado');

  const dm2Patients = active.filter((p) => p.diagnoses.some((d) => d.category === 'DM2' && d.isActive));
  const dm2Comp = dm2Patients.filter((p) => p.dm2Compensated === 'Compensado');

  const ldlEligible = active.filter((p) => p.ldlCompensated !== 'No aplica');
  const ldlComp = ldlEligible.filter((p) => p.ldlCompensated === 'Compensado');

  const multiComp = active.filter((p) => p.multifactorialControlled);

  const renalComplete = active.filter((p) => p.renal.confirmationStatus !== 'Evaluación incompleta');
  const hba1cValid = dm2Patients.filter((p) => {
    const hb = getLatestLab(p, 'HbA1c');
    return computeExamValidity(hb?.sampledAt, cutDate, 12) === 'Vigente';
  });
  const lipidValid = active.filter((p) => {
    const ldl = getLatestLab(p, 'LDL');
    return computeExamValidity(ldl?.sampledAt, cutDate, 12) === 'Vigente';
  });
  const footDone = dm2Patients.filter((p) => p.foot && p.foot.nextDueAt && p.foot.nextDueAt >= cutDate);
  const retinalDone = dm2Patients.filter(
    (p) => p.retinal && p.retinal.status !== 'Pendiente de indicación' && (!p.retinal.nextDueAt || p.retinal.nextDueAt >= cutDate)
  );
  const ecgDone = active.filter((p) => p.ecgLastAt && daysBetween(p.ecgLastAt, cutDate) <= 365);
  const secPrev = active.filter((p) => p.cvRisk.preventionType === 'Secundaria');
  const secPrevComp = secPrev.filter((p) => p.htaCompensated !== 'No compensado' && p.ldlCompensated === 'Compensado');

  const pct = (num: number, den: number) => (den === 0 ? 0 : Math.round((num / den) * 1000) / 10);

  const riskNames: RiskCategory[] = ['Bajo', 'Moderado', 'Alto', 'Muy Alto', 'No evaluable'];
  const riskDistribution = riskNames.map((name) => ({
    name,
    count: active.filter((p) => p.cvRisk.recordedRisk === name).length,
  }));

  const sectorNames = Array.from(new Set(active.map((p) => p.sectorName)));
  const sectorComparison = sectorNames.map((sector) => {
    const secP = active.filter((p) => p.sectorName === sector);
    const secHta = secP.filter((p) => p.diagnoses.some((d) => d.category === 'HTA' && d.isActive));
    const secDm2 = secP.filter((p) => p.diagnoses.some((d) => d.category === 'DM2' && d.isActive));
    const secRen = secP.filter((p) => p.renal.confirmationStatus !== 'Evaluación incompleta');
    return {
      sector,
      total: secP.length,
      htaPct: pct(secHta.filter((p) => p.htaCompensated === 'Compensado').length, secHta.length),
      dm2Pct: pct(secDm2.filter((p) => p.dm2Compensated === 'Compensado').length, secDm2.length),
      renalPct: pct(secRen.length, secP.length),
      missed: secP.filter((p) => p.isMissedFollowUp).length,
    };
  });

  const openNeeds = needs.filter((n) => n.status === 'Abierta' || n.status === 'En gestión');
  const uniquePatientsWithNeeds = new Set(openNeeds.map((n) => n.patientId)).size;

  const reasonMap = new Map<string, number>();
  rescues.forEach((r) => {
    reasonMap.set(r.reasonCategory, (reasonMap.get(r.reasonCategory) ?? 0) + 1);
  });

  const recovered = rescues.filter((r) => r.status === 'Rescate efectivo' && r.recoveredAt);
  const avgRecoveryDays =
    recovered.length === 0
      ? 0
      : Math.round(
          recovered.reduce((acc, r) => acc + Math.max(1, daysBetween(r.missedDate, r.recoveredAt!)), 0) /
            recovered.length
        );

  // Derive 6-month trajectory from actual encounter/vital/lab dates up to cutDate
  const months = [-5, -4, -3, -2, -1, 0].map((offset) => {
    const d = new Date(cutDate);
    d.setUTCMonth(d.getUTCMonth() + offset);
    return d.toISOString().slice(0, 7);
  });

  const monthlyTrend = months.map((ym) => {
    const monthCut = `${ym}-28`;
    const htaOk = htaPatients.filter((p) => {
      const v = [...p.vitals]
        .filter((vt) => vt.measuredAt.slice(0, 10) <= monthCut && vt.pas !== null)
        .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
      return v && (v.pas ?? 999) < (p.age >= 80 ? 150 : 140) && (v.pad ?? 999) < 90;
    }).length;
    const dm2Ok = dm2Patients.filter((p) => {
      const hb = [...p.labs]
        .filter((l) => l.analyte === 'HbA1c' && l.sampledAt <= monthCut && l.valueNumeric !== null)
        .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt))[0];
      return hb && (hb.valueNumeric ?? 99) < (p.age >= 80 ? 8.0 : 7.0);
    }).length;
    return {
      month: ym,
      htaPct: pct(htaOk, htaPatients.length),
      dm2Pct: pct(dm2Ok, dm2Patients.length),
      activeCount: active.filter((p) => p.enrolledAt <= monthCut).length,
    };
  });

  void targets;

  return {
    totalHistorical: patients.length,
    activeUnderControl: active.length,
    hta: { num: htaComp.length, den: htaPatients.length, pct: pct(htaComp.length, htaPatients.length) },
    dm2: { num: dm2Comp.length, den: dm2Patients.length, pct: pct(dm2Comp.length, dm2Patients.length) },
    ldl: { num: ldlComp.length, den: ldlEligible.length, pct: pct(ldlComp.length, ldlEligible.length) },
    multifactorial: { num: multiComp.length, den: active.length, pct: pct(multiComp.length, active.length) },
    renalCoverage: { num: renalComplete.length, den: active.length, pct: pct(renalComplete.length, active.length) },
    hba1cValidity: { num: hba1cValid.length, den: dm2Patients.length, pct: pct(hba1cValid.length, dm2Patients.length) },
    lipidValidity: { num: lipidValid.length, den: active.length, pct: pct(lipidValid.length, active.length) },
    footCoverage: { num: footDone.length, den: dm2Patients.length, pct: pct(footDone.length, dm2Patients.length) },
    retinalCoverage: { num: retinalDone.length, den: dm2Patients.length, pct: pct(retinalDone.length, dm2Patients.length) },
    ecgCoverage: { num: ecgDone.length, den: active.length, pct: pct(ecgDone.length, active.length) },
    secondaryPrevention: { num: secPrevComp.length, den: secPrev.length, pct: pct(secPrevComp.length, secPrev.length) },
    riskDistribution,
    sectorComparison,
    continuity: {
      overdueControls: active.filter((p) => p.daysSinceLastControl > 180).length,
      missedPatients: active.filter((p) => p.isMissedFollowUp).length,
      inRescue: rescues.filter((r) => r.status === 'En proceso de rescate' || r.status === 'Pendiente de rescate').length,
      effectiveRescues: recovered.length,
      withoutNextAppointment: active.filter((p) => !p.nextControlAt).length,
      avgRecoveryDays,
      reasons: Array.from(reasonMap.entries()).map(([reason, count]) => ({ reason, count })),
    },
    careDemand: {
      pendingNeedsPatients: uniquePatientsWithNeeds,
      totalOpenNeeds: openNeeds.length,
      scheduledAppointments: appointments.filter((a) => a.stage === 'Programada' || a.stage === 'Confirmada').length,
      completedAppointments: appointments.filter((a) => a.stage === 'Atención realizada').length,
      pendingAppointments: appointments.filter((a) =>
        ['Necesidad detectada', 'Pendiente de validación', 'Solicitud de citación'].includes(a.stage)
      ).length,
      dqOpenIssues: dqIssues.filter((i) => i.status === 'Abierto' || i.status === 'En revisión').length,
      nonEvaluableRisk: active.filter((p) => p.cvRisk.recordedRisk === 'No evaluable').length,
      withoutSector: active.filter((p) => !p.sectorId || p.sectorName === 'Sin sector').length,
    },
    monthlyTrend,
  };
}

export interface HistoricalCompensationPoint {
  month: string;
  monthLabel: string;
  htaPct: number;
  htaCount: number;
  htaDen: number;
  dm2Pct: number;
  dm2Count: number;
  dm2Den: number;
  activeCount: number;
}

const SHORT_MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function computeHistoricalCompensationSeries(
  patients: Patient[],
  cutDate: string,
  monthsCount: 6 | 12 | 24 = 12
): HistoricalCompensationPoint[] {
  const safeCut = /^\d{4}-\d{2}-\d{2}$/.test(cutDate) ? cutDate : '2026-12-02';
  const baseDate = new Date(`${safeCut}T00:00:00Z`);
  const validBase = Number.isNaN(baseDate.getTime()) ? new Date('2026-12-02T00:00:00Z') : baseDate;

  const active = patients.filter((p) => p.programStatus === 'Activo');
  const htaPatients = active.filter((p) => p.diagnoses.some((d) => d.category === 'HTA' && d.isActive));
  const dm2Patients = active.filter((p) => p.diagnoses.some((d) => d.category === 'DM2' && d.isActive));
  const pct = (num: number, den: number) => (den === 0 ? 0 : Math.round((num / den) * 1000) / 10);

  const offsets = Array.from({ length: monthsCount }, (_, i) => i - (monthsCount - 1));
  return offsets.map((offset) => {
    const year = validBase.getUTCFullYear();
    const monthIdx = validBase.getUTCMonth() + offset;
    const targetMonthStart = new Date(Date.UTC(year, monthIdx, 1));
    const ym = targetMonthStart.toISOString().slice(0, 7);
    const monthEnd = new Date(Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth() + 1, 0))
      .toISOString()
      .slice(0, 10);
    const monthCut = offset === 0 ? safeCut : monthEnd;
    const monthLabel = `${SHORT_MONTHS_ES[targetMonthStart.getUTCMonth()]} ${String(
      targetMonthStart.getUTCFullYear()
    ).slice(2)}`;

    const htaCount = htaPatients.filter((p) => {
      const v = [...(p.vitals || [])]
        .filter((vt) => {
          const d = (vt.measuredAt || '').slice(0, 10);
          return d && d <= monthCut && daysBetween(d, monthCut) <= 365 && vt.pas !== null && vt.pad !== null;
        })
        .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
      return v && (v.pas ?? 999) < (p.age >= 80 ? 150 : 140) && (v.pad ?? 999) < 90;
    }).length;

    const dm2Count = dm2Patients.filter((p) => {
      const hb = [...(p.labs || [])]
        .filter((l) => {
          const d = (l.sampledAt || '').slice(0, 10);
          return l.analyte === 'HbA1c' && d && d <= monthCut && daysBetween(d, monthCut) <= 365 && l.valueNumeric !== null;
        })
        .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt))[0];
      return hb && (hb.valueNumeric ?? 99) < (p.age >= 80 ? 8.0 : 7.0);
    }).length;

    return {
      month: ym,
      monthLabel,
      htaPct: pct(htaCount, htaPatients.length),
      htaCount,
      htaDen: htaPatients.length,
      dm2Pct: pct(dm2Count, dm2Patients.length),
      dm2Count,
      dm2Den: dm2Patients.length,
      activeCount: active.filter((p) => !p.enrolledAt || p.enrolledAt.slice(0, 10) <= monthCut).length,
    };
  });
}

export interface REMRow {
  code: string;
  label: string;
  age15_64_M: Patient[];
  age15_64_F: Patient[];
  age65Plus_M: Patient[];
  age65Plus_F: Patient[];
  total: Patient[];
  validationNote: string;
}

export function computeREMP4Breakdown(patients: Patient[]): REMRow[] {
  const active = patients.filter((p) => p.programStatus === 'Activo');

  const bucket = (code: string, label: string, list: Patient[], validationNote: string): REMRow => ({
    code,
    label,
    age15_64_M: list.filter((p) => p.age >= 15 && p.age < 65 && p.sex === 'Masculino'),
    age15_64_F: list.filter((p) => p.age >= 15 && p.age < 65 && p.sex === 'Femenino'),
    age65Plus_M: list.filter((p) => p.age >= 65 && p.sex === 'Masculino'),
    age65Plus_F: list.filter((p) => p.age >= 65 && p.sex === 'Femenino'),
    total: list,
    validationNote,
  });

  const hta = active.filter((p) => p.diagnoses.some((d) => d.category === 'HTA' && d.isActive));
  const htaComp = hta.filter((p) => p.htaCompensated === 'Compensado');
  const dm2 = active.filter((p) => p.diagnoses.some((d) => d.category === 'DM2' && d.isActive));
  const dm2Comp = dm2.filter((p) => p.dm2Compensated === 'Compensado');
  const riskHighVeryHigh = active.filter((p) => p.cvRisk.recordedRisk === 'Alto' || p.cvRisk.recordedRisk === 'Muy Alto');
  const ecicepG2G3 = active.filter((p) => p.ecicep.stratum === 'G2' || p.ecicep.stratum === 'G3');
  const footEvaluated = dm2.filter((p) => p.foot && p.foot.riskCategory !== 'No evaluado');

  return [
    bucket('REM-P4-A01', 'Población bajo control PSCV activa', active, 'Regla estadística base validada'),
    bucket('REM-P4-A02', 'Pacientes con Riesgo CV Alto o Muy Alto', riskHighVeryHigh, 'Regla estadística base validada'),
    bucket('REM-P4-B01', 'Pacientes bajo control con HTA', hta, 'Regla estadística base validada'),
    bucket('REM-P4-B02', 'Pacientes con HTA compensada (<140/90 o <150/90 >=80a)', htaComp, 'Pendiente verificación código celda DEIS 2026'),
    bucket('REM-P4-C01', 'Pacientes bajo control con DM2', dm2, 'Regla estadística base validada'),
    bucket('REM-P4-C02', 'Pacientes con DM2 compensada (HbA1c según edad)', dm2Comp, 'Pendiente verificación código celda DEIS 2026'),
    bucket('REM-P4-C05', 'DM2 con evaluación vigente de Pie Diabético', footEvaluated, 'Pendiente verificación código celda DEIS 2026'),
    bucket('REM-P4-E01', 'Población estratificada ECICEP G2 y G3', ecicepG2G3, 'Marco Operativo ECICEP — Pendiente validación cruce REM P'),
  ];
}

// ============================================================================
// Pure Clinical, Statistical & Operational Extensions (Single Source of Truth)
// ============================================================================

export function normalizeClinicalRules(rules: ClinicalRule[]): ClinicalRule[] {
  const seedByCode = new Map(CLINICAL_RULES_SEED.map((r) => [r.code, r]));
  const normalized: ClinicalRule[] = rules.map((r) => {
    const seed = seedByCode.get(r.code);
    const inferredScope: ClinicalRule['scope'] =
      r.scope ??
      seed?.scope ??
      (r.ruleType === 'Estadística'
        ? 'Criterio estadístico REM'
        : r.ruleType === 'Institucional'
        ? 'Meta institucional'
        : 'Meta clínica individual');
    return {
      ...r,
      scope: inferredScope,
      validUntil: (r.validUntil !== undefined ? r.validUntil : seed?.validUntil) ?? null,
      validationDate:
        r.validationDate !== undefined
          ? r.validationDate
          : seed?.validationDate ?? (r.isNormativelyValidated ? r.effectiveFrom : null),
      testCases: r.testCases ?? seed?.testCases ?? [],
      versionHistory: r.versionHistory ?? seed?.versionHistory ?? [
        {
          version: r.version,
          updatedAt: r.effectiveFrom,
          updatedBy: r.validatorName,
          changeNote: 'Registro base del motor de reglas.',
        },
      ],
    };
  });
  const presentCodes = new Set(normalized.map((r) => r.code));
  for (const seedRule of CLINICAL_RULES_SEED) {
    if (!presentCodes.has(seedRule.code)) {
      normalized.push(seedRule);
    }
  }
  return normalized;
}

export function getIndividualClinicalTargets(patient: Patient): IndividualClinicalTargets {
  const pasTarget = patient.age >= 80 ? 150 : 140;
  const padTarget = 90;
  const bpRationale =
    patient.age >= 80
      ? 'Persona >= 80 años: meta PSCV/HEARTS < 150/90 mmHg.'
      : 'Persona 15–79 años: meta PSCV/HEARTS < 140/90 mmHg.';

  const hba1cTarget = patient.age >= 80 ? 8.0 : 7.0;
  const hba1cRationale =
    patient.age >= 80
      ? 'Persona >= 80 años: meta individualizada HbA1c < 8.0% (Vía Clínica DM2 MINSAL).'
      : 'Persona < 80 años: meta estándar HbA1c < 7.0% (Vía Clínica DM2 MINSAL).';

  const ldlTarget = getLDLTarget(patient.cvRisk.recordedRisk, patient.cvRisk.preventionType);
  const ldlRationale =
    patient.cvRisk.preventionType === 'Secundaria' || patient.cvRisk.recordedRisk === 'Muy Alto'
      ? 'Riesgo Muy Alto o Prevención Secundaria: meta LDL < 70 mg/dL (OT PSCV vigente).'
      : patient.cvRisk.recordedRisk === 'Alto'
      ? 'Riesgo CV Alto: meta LDL < 100 mg/dL (OT PSCV vigente).'
      : 'Riesgo CV Bajo/Moderado: meta LDL < 130 mg/dL (OT PSCV vigente).';

  return {
    pasTarget,
    padTarget,
    bpRationale,
    hba1cTarget,
    hba1cRationale,
    ldlTarget,
    ldlRationale,
    normativeSources: [
      'Orientación Técnica PSCV MINSAL 2017',
      'Vía Clínica HEARTS HTA Chile 2023',
      'Vía Clínica DM2 MINSAL 2022',
    ],
  };
}

export function evaluateLabClinicalStatus(
  analyte: AnalyteType,
  valueNumeric: number | null,
  patient: Patient
): ExamClinicalStatus {
  if (valueNumeric === null || Number.isNaN(valueNumeric)) return 'No evaluable';
  const targets = getIndividualClinicalTargets(patient);

  switch (analyte) {
    case 'HbA1c':
      return valueNumeric < targets.hba1cTarget ? 'Dentro de meta' : 'Fuera de meta';
    case 'Glicemia':
      return valueNumeric <= 130 && valueNumeric >= 70 ? 'Dentro de meta' : 'Fuera de meta';
    case 'GlicemiaPostprandial': {
      const hasDm2 = patient.diagnoses.some((d) => d.category === 'DM2' && d.isActive);
      return valueNumeric < (hasDm2 ? 180 : 140) ? 'Dentro de meta' : 'Fuera de meta';
    }
    case 'LDL':
      return valueNumeric < targets.ldlTarget ? 'Dentro de meta' : 'Fuera de meta';
    case 'ColesterolTotal':
      return valueNumeric < 200 ? 'Dentro de meta' : 'Fuera de meta';
    case 'HDL': {
      const targetHdl = patient.sex === 'Femenino' ? 50 : 40;
      return valueNumeric >= targetHdl ? 'Dentro de meta' : 'Hallazgo que requiere evaluación';
    }
    case 'Trigliceridos':
      if (valueNumeric < 150) return 'Dentro de meta';
      if (valueNumeric >= 500) return 'Hallazgo que requiere evaluación';
      return 'Fuera de meta';
    case 'Creatinina': {
      const maxCreat = patient.sex === 'Femenino' ? 1.1 : 1.3;
      return valueNumeric <= maxCreat ? 'Dentro de meta' : 'Hallazgo que requiere evaluación';
    }
    case 'RAC':
      return valueNumeric < 30 ? 'Dentro de meta' : 'Hallazgo que requiere evaluación';
    case 'VFGe':
      return valueNumeric >= 60 ? 'Dentro de meta' : 'Hallazgo que requiere evaluación';
    case 'Potasio':
      return valueNumeric >= 3.5 && valueNumeric <= 5.2 ? 'Dentro de meta' : 'Hallazgo que requiere evaluación';
    case 'Albumina':
      return valueNumeric >= 3.5 && valueNumeric <= 5.0 ? 'Dentro de meta' : 'Hallazgo que requiere evaluación';
    default:
      return 'Pendiente de validación';
  }
}

export function recomputePatientClinicalState(patient: Patient, cutDate: string): Patient {
  const vitals = patient.vitals || [];
  const labs = patient.labs || [];
  const encounters = patient.encounters || [];
  const diagnoses = patient.diagnoses || [];

  // Filter measurements up to cutDate so changing cutDate actually reflects historical snapshot
  const scopedVitals = vitals.filter((v) => v && v.measuredAt && v.measuredAt.slice(0, 10) <= cutDate);
  const scopedLabs = labs.filter((l) => l && l.sampledAt && l.sampledAt <= cutDate);
  const scopedEncounters = encounters.filter((e) => e && e.encounterDate && e.encounterDate <= cutDate);

  const temporalView: Patient = {
    ...patient,
    diagnoses,
    vitals: scopedVitals.length > 0 ? scopedVitals : vitals,
    labs: scopedLabs.length > 0 ? scopedLabs : labs,
    encounters: scopedEncounters,
  };

  const renal = evaluateRenalStatus(temporalView);
  const cvRisk = recalculateCVRisk({ ...temporalView, renal }, patient.cvRisk.recordedRisk);
  const htaCompensated = evaluateHTACompensation(temporalView, cutDate);
  const dm2Compensated = evaluateDM2Compensation(temporalView, cutDate);
  const ldlCompensated = evaluateLDLCompensation({ ...temporalView, cvRisk }, cutDate);
  const multifactorialControlled =
    (htaCompensated === 'Compensado' || htaCompensated === 'No aplica') &&
    (dm2Compensated === 'Compensado' || dm2Compensated === 'No aplica') &&
    (ldlCompensated === 'Compensado' || ldlCompensated === 'No aplica') &&
    patient.diagnoses.length > 0;

  const lastContact = patient.lastContactAt.slice(0, 10);
  const daysSinceLastControl = Math.max(0, daysBetween(lastContact, cutDate));
  const isMissedFollowUp =
    patient.programStatus === 'Activo' &&
    Boolean(
      patient.isMissedFollowUp ||
        (patient.nextControlAt && daysBetween(patient.nextControlAt, cutDate) > 30) ||
        daysSinceLastControl > 210
    );

  return {
    ...patient,
    renal,
    cvRisk,
    htaCompensated,
    dm2Compensated,
    ldlCompensated,
    multifactorialControlled,
    daysSinceLastControl,
    isMissedFollowUp,
  };
}

export function computeKdigoMatrix(patients: Patient[]): Record<string, number> {
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const grid: Record<string, number> = {};
  const gOrder: RenalGStage[] = ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'];
  const aOrder: RenalAStage[] = ['A1', 'A2', 'A3'];

  for (const g of gOrder) {
    for (const a of aOrder) {
      grid[`${g}-${a}`] = 0;
    }
  }
  active.forEach((p) => {
    const key = `${p.renal.gStage}-${p.renal.aStage}`;
    if (key in grid) grid[key] += 1;
  });
  return grid;
}

export function evaluateTargetStatus(
  actualPct: number,
  indicatorCode: string,
  targets: InstitutionalTarget[]
): TargetEvaluationResult {
  const matched = targets.find((t) => t.indicatorCode === indicatorCode);
  if (!matched) {
    return {
      targetPercent: null,
      status: 'Sin meta definida',
      gapPercent: null,
      normativeSource: 'Sin meta institucional configurada',
    };
  }
  const gap = Math.round((actualPct - matched.targetPercent) * 10) / 10;
  let status: TargetEvaluationResult['status'] = 'En meta';
  if (actualPct < matched.targetPercent - 12) status = 'Brecha crítica';
  else if (actualPct < matched.targetPercent) status = 'Brecha moderada';

  return {
    targetPercent: matched.targetPercent,
    status,
    gapPercent: gap,
    normativeSource: matched.normativeSource,
  };
}

export function evaluateRuleConditionInput(
  rule: ClinicalRule,
  input: RuleTestCaseInput
): { triggered: boolean; reason: string } {
  const age = Number(input.age ?? 65);
  const pas = input.pas ?? 128;
  const pad = input.pad ?? 78;
  const hba1c = input.hba1c ?? 6.5;
  const ldl = input.ldl ?? 85;
  const vfge = input.vfge ?? 75;
  const rac = input.rac ?? 15;
  const daysOverdue = input.daysOverdue ?? 0;
  const daysSinceLastControl = input.daysSinceLastControl ?? 90;

  switch (rule.code) {
    case 'PSCV-HTA-01': {
      const targetPas = age >= 80 ? 150 : 140;
      const triggered = pas >= targetPas || pad >= 90;
      return {
        triggered,
        reason: triggered
          ? `PA ${pas}/${pad} mmHg supera meta <${targetPas}/90 mmHg (edad ${age} años).`
          : `PA ${pas}/${pad} mmHg dentro de meta <${targetPas}/90 mmHg.`,
      };
    }
    case 'PSCV-DM2-01': {
      const targetHb = age >= 80 ? 8.0 : 7.0;
      const triggered = hba1c >= targetHb;
      return {
        triggered,
        reason: triggered
          ? `HbA1c ${hba1c}% >= umbral ${targetHb}% (edad ${age} años).`
          : `HbA1c ${hba1c}% dentro de meta <${targetHb}%.`,
      };
    }
    case 'PSCV-ERC-01': {
      const triggered = vfge < 60 || rac >= 30;
      return {
        triggered,
        reason: triggered
          ? `Parámetro renal alterado (VFGe ${vfge} / RAC ${rac}); evaluar confirmación >= 90 días.`
          : `Parámetros renales conservados (VFGe ${vfge} / RAC ${rac}).`,
      };
    }
    case 'PSCV-PIE-01':
    case 'PSCV-RET-01':
    case 'PSCV-CONT-01': {
      const threshold = rule.code === 'PSCV-CONT-01' ? 30 : 0;
      const triggered = daysOverdue > threshold;
      return {
        triggered,
        reason: triggered
          ? `Atraso registrado de ${daysOverdue} días (> ${threshold} días).`
          : `Seguimiento al día (atraso ${daysOverdue} días).`,
      };
    }
    case 'PSCV-FOFAR-01': {
      const triggered = daysOverdue > 10;
      return {
        triggered,
        reason: triggered
          ? `Atraso de retiro FOFAR de ${daysOverdue} días (> 10 días).`
          : `Retiro FOFAR vigente (atraso ${daysOverdue} días).`,
      };
    }
    case 'PSCV-FARM-02': {
      const targetPas = age >= 80 ? 150 : 140;
      const unsafeRenal = vfge < 30;
      const bpOut = Boolean(input.hasHta) && (pas >= targetPas || pad >= 90);
      const triggered = unsafeRenal || bpOut;
      return {
        triggered,
        reason: unsafeRenal
          ? `Alerta renal farmacológica: VFGe ${vfge} mL/min (< 30 mL/min).`
          : bpOut
          ? `PA ${pas}/${pad} mmHg fuera de meta bajo terapia activa: evaluar intensificación HEARTS a 4 semanas.`
          : `Farmacoterapia segura y parámetros dentro de meta evaluados.`,
      };
    }
    case 'REM-P4-2026': {
      const triggered = daysSinceLastControl > 365;
      return {
        triggered,
        reason: triggered
          ? `Último contacto hace ${daysSinceLastControl} días (> 365 días para vigencia REM).`
          : `Contacto dentro de ventana anual REM (${daysSinceLastControl} días).`,
      };
    }
    case 'CONS-2026-LDL': {
      const secondary = input.hasSecondaryEvent ?? true;
      const triggered = secondary && ldl >= 55;
      return {
        triggered,
        reason: triggered
          ? `LDL ${ldl} mg/dL >= 55 mg/dL en prevención secundaria (regla borrador inactiva).`
          : `LDL ${ldl} mg/dL bajo umbral propuesto o sin prevención secundaria.`,
      };
    }
    case 'PSCV-ECG-01': {
      const ecgDays = input.ecgDaysSince ?? 400;
      const triggered = ecgDays > 365;
      return {
        triggered,
        reason: triggered
          ? `Electrocardiograma vencido o sin registro (${ecgDays} días > 365 días).`
          : `Electrocardiograma vigente (${ecgDays} días <= 365 días).`,
      };
    }
    case 'PSCV-NUT-01': {
      const bmi = input.bmi ?? 26;
      const waist = input.waistCm ?? 86;
      const sex = input.sex ?? 'Femenino';
      const waistRisk = (sex === 'Femenino' && waist >= 88) || (sex === 'Masculino' && waist >= 102);
      const isObesityOrRisk = age >= 65 ? bmi <= 23.0 || bmi >= 32.0 : bmi >= 30.0;
      const triggered = isObesityOrRisk || waistRisk;
      return {
        triggered,
        reason: triggered
          ? `Alerta nutricional MINSAL (${age >= 65 ? '>=65a AM' : '<65a'}): IMC ${bmi}, CC ${waist} cm.`
          : `Estado nutricional dentro de rango (${age >= 65 ? 'Normal AM 23.1–27.9' : 'Adulto <30'}): IMC ${bmi}.`,
      };
    }
    case 'PSCV-HAB-01': {
      const triggered = Boolean(input.smoking || input.sedentary);
      return {
        triggered,
        reason: triggered
          ? `Factor conductual activo (${input.smoking ? 'Tabaquismo — Consejería 5A' : 'Sedentarismo'}).`
          : 'Sin tabaquismo ni sedentarismo activo reportado.',
      };
    }
    case 'PSCV-CARD-01': {
      const triggered = Boolean(input.hasMissingCardioprotection);
      return {
        triggered,
        reason: triggered
          ? 'Brecha terapéutica cardioprotectora / nefroprotectora o HEARTS detectada.'
          : 'Esquema cardioprotector y adhesión a Protocolo HEARTS al día.',
      };
    }
    default: {
      const targetPas = age >= 80 ? 150 : 140;
      const targetHb = age >= 80 ? 8.0 : 7.0;
      const triggered = pas >= targetPas || pad >= 90 || hba1c >= targetHb;
      return {
        triggered,
        reason: triggered
          ? `Condición activa por parámetros ingresados (PA ${pas}/${pad}, HbA1c ${hba1c}%).`
          : `Parámetros dentro de rangos estándar evaluados.`,
      };
    }
  }
}

export function simulateRuleEvaluation(
  rule: ClinicalRule,
  input: RuleTestCaseInput
): RuleSimulationResult {
  const evaluation = evaluateRuleConditionInput(rule, input);
  const isNormativelyActive = rule.status === 'Activa' && rule.isNormativelyValidated;

  const testResults = (rule.testCases ?? []).map((tc) => {
    const res = evaluateRuleConditionInput(rule, tc.input);
    return {
      id: tc.id,
      label: tc.label,
      passed: res.triggered === tc.expectedTriggered,
      actualTriggered: res.triggered,
      expectedTriggered: tc.expectedTriggered,
      detail: res.reason,
    };
  });

  return {
    ruleCode: rule.code,
    ruleName: rule.name,
    scope: rule.scope,
    triggered: evaluation.triggered,
    isNormativelyActive,
    evaluationNote: !isNormativelyActive
      ? `${evaluation.reason} (INACTIVA: pendiente validación normativa antes de emitir alertas reales).`
      : evaluation.reason,
    suggestedAction: isNormativelyActive
      ? rule.actionSuggested
      : 'Sin acción operativa: regla en estado Borrador/En revisión.',
    testResults,
  };
}

export function computeCareProgramming(
  patients: Patient[],
  params: CareProgrammingParams
): CareProgrammingSummary {
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const ecicepG2G3Count = active.filter((p) => p.ecicep.stratum === 'G2' || p.ecicep.stratum === 'G3').length;
  const dm2Count = active.filter((p) => p.diagnoses.some((d) => d.category === 'DM2' && d.isActive)).length;
  const footHighRiskCount = active.filter(
    (p) => p.foot && (p.foot.riskCategory === 'Alto' || p.foot.riskCategory === 'Máximo / Pie ulcerado')
  ).length;

  const medAnnualControls = active.length * 2 + ecicepG2G3Count * 1;
  const enfAnnualControls = active.length * 2 + dm2Count * 1;
  const nutAnnualControls = dm2Count * 1.5;
  const podAnnualControls = dm2Count * 1 + footHighRiskCount * 2;

  const safeDiv = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 10) / 10 : 0);

  const medHoursNeeded = safeDiv(medAnnualControls, params.medYieldPerHour);
  const enfHoursNeeded = safeDiv(enfAnnualControls, params.enfYieldPerHour);
  const nutHoursNeeded = safeDiv(nutAnnualControls, params.nutYieldPerHour);
  const podHoursNeeded = safeDiv(podAnnualControls, params.podYieldPerHour);

  const buildRow = (
    estamento: string,
    annualDemand: number,
    yieldPerHour: number,
    hoursNeededYear: number,
    weeklyHoursAvailable: number
  ) => {
    const annualHoursAvailable = Math.round(weeklyHoursAvailable * params.workingWeeksYear);
    return {
      estamento,
      annualDemand: Math.round(annualDemand),
      yieldPerHour,
      hoursNeededYear,
      weeklyHoursAvailable,
      annualHoursAvailable,
      gapHoursYear: Math.round((annualHoursAvailable - hoursNeededYear) * 10) / 10,
    };
  };

  const rows = [
    buildRow('Médico PSCV / ECICEP', medAnnualControls, params.medYieldPerHour, medHoursNeeded, params.medHoursPerWeek),
    buildRow('Enfermería PSCV', enfAnnualControls, params.enfYieldPerHour, enfHoursNeeded, params.enfHoursPerWeek),
    buildRow('Nutricionista', nutAnnualControls, params.nutYieldPerHour, nutHoursNeeded, params.nutHoursPerWeek),
    buildRow('Podología', podAnnualControls, params.podYieldPerHour, podHoursNeeded, params.podHoursPerWeek),
  ];

  return {
    activeCount: active.length,
    ecicepG2G3Count,
    dm2Count,
    footHighRiskCount,
    rows,
    totalAnnualDemand: rows.reduce((a, b) => a + b.annualDemand, 0),
    totalHoursNeededYear: Math.round(rows.reduce((a, b) => a + b.hoursNeededYear, 0) * 10) / 10,
  };
}

export function simulateTargetScenario(
  patients: Patient[],
  targetPercent: number
): TargetScenarioResult {
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const hta = active.filter((p) => p.diagnoses.some((d) => d.category === 'HTA' && d.isActive));
  const htaComp = hta.filter((p) => p.htaCompensated === 'Compensado').length;
  const dm2 = active.filter((p) => p.diagnoses.some((d) => d.category === 'DM2' && d.isActive));
  const dm2Comp = dm2.filter((p) => p.dm2Compensated === 'Compensado').length;
  const ldl = active.filter((p) => p.ldlCompensated !== 'No aplica');
  const ldlComp = ldl.filter((p) => p.ldlCompensated === 'Compensado').length;

  const calc = (comp: number, den: number) => {
    const actual = den === 0 ? 0 : Math.round((comp / den) * 1000) / 10;
    const neededTotal = Math.ceil((den * targetPercent) / 100);
    return {
      actual,
      gapPct: Math.max(0, Math.round((targetPercent - actual) * 10) / 10),
      patientsNeeded: Math.max(0, neededTotal - comp),
    };
  };

  return {
    targetPercent,
    hta: calc(htaComp, hta.length),
    dm2: calc(dm2Comp, dm2.length),
    ldl: calc(ldlComp, ldl.length),
  };
}

export function computePriorityResolutionMetrics(
  needs: ClinicalNeed[],
  appointments: Appointment[]
): PriorityResolutionMetrics {
  const totalNeeds = needs.length;
  const openCount = needs.filter((n) => n.status === 'Abierta').length;
  const inProgressCount = needs.filter((n) => n.status === 'En gestión').length;
  const scheduledCount = needs.filter((n) => n.status === 'Citada').length;
  const resolvedCount = needs.filter((n) => n.status === 'Resuelta').length;
  const postponedOrDiscardedCount = needs.filter(
    (n) => n.status === 'Pospuesta' || n.status === 'Descartada' || n.status === 'Derivada'
  ).length;
  const validatedCount = needs.filter((n) => Boolean(n.validatedBy)).length;
  const closedCount = resolvedCount + postponedOrDiscardedCount;
  const resolutionRatePct = totalNeeds === 0 ? 0 : Math.round((closedCount / totalNeeds) * 1000) / 10;

  return {
    totalNeeds,
    openCount,
    inProgressCount,
    scheduledCount,
    resolvedCount,
    postponedOrDiscardedCount,
    validatedCount,
    resolutionRatePct,
    scheduledAppointmentsCount: appointments.filter((a) => a.stage === 'Programada').length,
    confirmedAppointmentsCount: appointments.filter((a) => a.stage === 'Confirmada').length,
    completedAppointmentsCount: appointments.filter((a) => a.stage === 'Atención realizada').length,
    noShowCount: appointments.filter((a) => a.lifecycleState === 'Inasistencia').length,
  };
}

export type PharmacyPickupStatus =
  | 'Al día'
  | 'Por vencer'
  | 'Atraso en retiro FOFAR'
  | 'Receta vencida'
  | 'Sin fármacos';

export interface PatientPharmacyEvaluation {
  patientId: string;
  activeMedCount: number;
  fofarMedCount: number;
  pickupStatus: PharmacyPickupStatus;
  maxPickupOverdueDays: number;
  nearestPickupDueAt: string | null;
  nearestPrescriptionExpiryAt: string | null;
  lastDispensedAt: string | null;
  hasLowAdherence: boolean;
  hasHighAdherence: boolean;
  safetyAlerts: string[];
  possibleTherapeuticInertia: boolean;
  inertiaReason: string | null;
  decompensationCause:
    | 'Compensado'
    | 'Baja adherencia / Atraso retiro FOFAR'
    | 'Posible inercia terapéutica (Retiro al día)'
    | 'Requiere evaluación / Sin esquema';
  pickupSummary: string;
}

export function evaluatePatientPharmacy(
  patient: Patient,
  cutDate: string
): PatientPharmacyEvaluation {
  const activeMeds = patient.medications.filter((m) => !m.endedAt);
  if (activeMeds.length === 0) {
    return {
      patientId: patient.id,
      activeMedCount: 0,
      fofarMedCount: 0,
      pickupStatus: 'Sin fármacos',
      maxPickupOverdueDays: 0,
      nearestPickupDueAt: null,
      nearestPrescriptionExpiryAt: null,
      lastDispensedAt: null,
      hasLowAdherence: false,
      hasHighAdherence: false,
      safetyAlerts: [],
      possibleTherapeuticInertia: false,
      inertiaReason: null,
      decompensationCause:
        patient.htaCompensated === 'Compensado' || patient.dm2Compensated === 'Compensado'
          ? 'Compensado'
          : 'Requiere evaluación / Sin esquema',
      pickupSummary: 'Sin terapia farmacológica activa registrada.',
    };
  }

  const fofarMeds = activeMeds.filter((m) => m.fofarProgram !== false);
  let maxPickupOverdueDays = 0;
  let hasExpiredRx = false;
  let hasExpiringRx = false;
  let nearestPickupDueAt: string | null = null;
  let nearestPrescriptionExpiryAt: string | null = null;
  let lastDispensedAt: string | null = null;

  for (const m of activeMeds) {
    if (m.lastDispensedAt && (!lastDispensedAt || m.lastDispensedAt > lastDispensedAt)) {
      lastDispensedAt = m.lastDispensedAt;
    }
    if (m.nextPickupDueAt) {
      if (!nearestPickupDueAt || m.nextPickupDueAt < nearestPickupDueAt) {
        nearestPickupDueAt = m.nextPickupDueAt;
      }
      const overdue = daysBetween(m.nextPickupDueAt, cutDate);
      if (overdue > maxPickupOverdueDays) maxPickupOverdueDays = overdue;
    }
    if (m.prescriptionExpiresAt) {
      if (!nearestPrescriptionExpiryAt || m.prescriptionExpiresAt < nearestPrescriptionExpiryAt) {
        nearestPrescriptionExpiryAt = m.prescriptionExpiresAt;
      }
      const daysToExpiry = daysBetween(cutDate, m.prescriptionExpiresAt);
      if (daysToExpiry < 0) hasExpiredRx = true;
      else if (daysToExpiry <= 15) hasExpiringRx = true;
    }
  }

  const hasLowAdherence = activeMeds.some((m) => m.adherence === 'Baja' || m.adherence === 'Parcial' || m.moriskyScore === 'No adherente');
  const hasHighAdherence = activeMeds.every((m) => m.adherence === 'Alta' || m.adherence === 'No evaluada') && !hasLowAdherence && maxPickupOverdueDays <= 10;

  let pickupStatus: PharmacyPickupStatus = 'Al día';
  if (hasExpiredRx) pickupStatus = 'Receta vencida';
  else if (maxPickupOverdueDays > 10) pickupStatus = 'Atraso en retiro FOFAR';
  else if (hasExpiringRx || maxPickupOverdueDays > 0) pickupStatus = 'Por vencer';

  // Safety checks (MINSAL Vía Clínica DM2 / ERC / HEARTS)
  const safetyAlerts: string[] = [];
  const latestVfge = getLatestLab(patient, 'VFGe');
  const latestCreat = getLatestLab(patient, 'Creatinina');
  const hasMetformina = activeMeds.some((m) =>
    `${m.drugName} ${m.activeIngredient}`.toLowerCase().includes('metformina')
  );
  if (hasMetformina && latestVfge?.valueNumeric !== undefined && latestVfge?.valueNumeric !== null) {
    if (latestVfge.valueNumeric < 30) {
      safetyAlerts.push(`Metformina activa con VFGe ${latestVfge.valueNumeric} mL/min (< 30: contraindicada, suspender/ajustar)`);
    } else if (latestVfge.valueNumeric < 45) {
      safetyAlerts.push(`Metformina activa con VFGe ${latestVfge.valueNumeric} mL/min (< 45: revisar ajuste de dosis máx. 1000 mg/d)`);
    }
  }

  const hasIecaAra = activeMeds.some((m) => {
    const txt = `${m.drugName} ${m.activeIngredient}`.toLowerCase();
    return txt.includes('enalapril') || txt.includes('losart') || txt.includes('valsart') || txt.includes('ramipril');
  });
  if (hasIecaAra && (!latestCreat || computeExamValidity(latestCreat.sampledAt, cutDate, 12) === 'Vencido')) {
    safetyAlerts.push('Uso de IECA/ARA-II sin Creatinina vigente (<=12m) para control de seguridad renal');
  }

  const hasHypoglycemicDrug = activeMeds.some((m) => {
    const txt = `${m.drugName} ${m.activeIngredient}`.toLowerCase();
    return txt.includes('insulina') || txt.includes('glibenclamida') || txt.includes('glimepirida') || txt.includes('hipoglicemiant');
  });
  const hypoColVal = String(patient.capturedColumns?.['Hipoglicemia (3 Episodios en 1 año)']?.value ?? '').trim().toLowerCase();
  if (hasHypoglycemicDrug && hypoColVal && !['no', '0', 'false', 'sin'].includes(hypoColVal)) {
    safetyAlerts.push('Antecedente de hipoglicemias reiteradas (3+ episodios/año) bajo terapia hipoglicemiante/insulina');
  }

  // Compensation vs Adherence (HEARTS 4-week titration / Therapeutic Inertia)
  const isUncompensated =
    patient.htaCompensated === 'No compensado' ||
    patient.dm2Compensated === 'No compensado' ||
    patient.ldlCompensated === 'No compensado';

  const antihypertensiveCount = activeMeds.filter((m) => {
    const txt = `${m.drugName} ${m.activeIngredient} ${m.heartsStep ?? ''}`.toLowerCase();
    return (
      txt.includes('losart') ||
      txt.includes('enalapril') ||
      txt.includes('amlodipino') ||
      txt.includes('hidroclorotiazida') ||
      txt.includes('antihipertens') ||
      txt.includes('hearts')
    );
  }).length;

  const isPickupUpToDate = pickupStatus === 'Al día' || pickupStatus === 'Por vencer';
  let possibleTherapeuticInertia = false;
  let inertiaReason: string | null = null;

  if (isUncompensated && isPickupUpToDate && !hasLowAdherence) {
    possibleTherapeuticInertia = true;
    const parts: string[] = [];
    if (patient.htaCompensated === 'No compensado') {
      parts.push(
        antihypertensiveCount <= 1
          ? 'HTA fuera de meta en monoterapia con retiro al día (evaluar combinación HEARTS / control 4 semanas)'
          : 'HTA fuera de meta pese a retiro FOFAR al día (evaluar escalamiento HEARTS)'
      );
    }
    if (patient.dm2Compensated === 'No compensado') {
      parts.push('DM2 fuera de meta con retiro FOFAR al día (evaluar intensificación terapéutica)');
    }
    if (patient.ldlCompensated === 'No compensado') {
      parts.push('LDL fuera de meta con retiro al día (revisar potencia de estatina)');
    }
    inertiaReason = parts.join(' · ');
  }

  let decompensationCause: PatientPharmacyEvaluation['decompensationCause'] = 'Compensado';
  if (isUncompensated) {
    decompensationCause =
      !isPickupUpToDate || hasLowAdherence
        ? 'Baja adherencia / Atraso retiro FOFAR'
        : 'Posible inercia terapéutica (Retiro al día)';
  }

  const summaryParts: string[] = [];
  if (hasExpiredRx) summaryParts.push(`Receta crónica vencida (${nearestPrescriptionExpiryAt})`);
  if (maxPickupOverdueDays > 10) summaryParts.push(`Atraso de ${maxPickupOverdueDays} días en retiro FOFAR`);
  if (hasLowAdherence) summaryParts.push('Adherencia parcial/baja registrada');
  const pickupSummary =
    summaryParts.length > 0
      ? summaryParts.join(' · ')
      : nearestPickupDueAt
      ? `Retiro al día · Próximo retiro ${nearestPickupDueAt}`
      : 'Esquema activo sin fecha de próximo retiro informada';

  return {
    patientId: patient.id,
    activeMedCount: activeMeds.length,
    fofarMedCount: fofarMeds.length,
    pickupStatus,
    maxPickupOverdueDays,
    nearestPickupDueAt,
    nearestPrescriptionExpiryAt,
    lastDispensedAt,
    hasLowAdherence,
    hasHighAdherence,
    safetyAlerts,
    possibleTherapeuticInertia,
    inertiaReason,
    decompensationCause,
    pickupSummary,
  };
}

export interface PharmacyCohortSummary {
  totalWithMeds: number;
  upToDateCount: number;
  overduePickupCount: number;
  expiredOrExpiringRxCount: number;
  highAdherenceCount: number;
  safetyAlertPatientsCount: number;
  possibleInertiaCount: number;
  uncompensatedLowAdherenceCount: number;
  uncompensatedUpToDateCount: number;
  adherenceRatePct: number;
  evaluations: Record<string, PatientPharmacyEvaluation>;
}

export function computePharmacyCohortSummary(
  patients: Patient[],
  cutDate: string
): PharmacyCohortSummary {
  const active = patients.filter((p) => p.programStatus === 'Activo');
  const evaluations: Record<string, PatientPharmacyEvaluation> = {};
  let totalWithMeds = 0;
  let upToDateCount = 0;
  let overduePickupCount = 0;
  let expiredOrExpiringRxCount = 0;
  let highAdherenceCount = 0;
  let safetyAlertPatientsCount = 0;
  let possibleInertiaCount = 0;
  let uncompensatedLowAdherenceCount = 0;
  let uncompensatedUpToDateCount = 0;

  for (const p of active) {
    const ev = evaluatePatientPharmacy(p, cutDate);
    evaluations[p.id] = ev;
    if (ev.activeMedCount === 0) continue;
    totalWithMeds++;
    if (ev.pickupStatus === 'Al día') upToDateCount++;
    if (ev.pickupStatus === 'Atraso en retiro FOFAR') overduePickupCount++;
    if (ev.pickupStatus === 'Receta vencida' || ev.pickupStatus === 'Por vencer') expiredOrExpiringRxCount++;
    if (ev.hasHighAdherence) highAdherenceCount++;
    if (ev.safetyAlerts.length > 0) safetyAlertPatientsCount++;
    if (ev.possibleTherapeuticInertia) possibleInertiaCount++;
    if (ev.decompensationCause === 'Baja adherencia / Atraso retiro FOFAR') uncompensatedLowAdherenceCount++;
    if (ev.decompensationCause === 'Posible inercia terapéutica (Retiro al día)') uncompensatedUpToDateCount++;
  }

  return {
    totalWithMeds,
    upToDateCount,
    overduePickupCount,
    expiredOrExpiringRxCount,
    highAdherenceCount,
    safetyAlertPatientsCount,
    possibleInertiaCount,
    uncompensatedLowAdherenceCount,
    uncompensatedUpToDateCount,
    adherenceRatePct: totalWithMeds === 0 ? 0 : Math.round((highAdherenceCount / totalWithMeds) * 1000) / 10,
    evaluations,
  };
}

export type RemASectionId =
  | 'TARJETERO'
  | 'PIE_DIABETICO'
  | 'PODOLOGIA'
  | 'ENFERMERIA'
  | 'EQUIDAD';

export interface RemARow {
  id: string;
  section: RemASectionId;
  sectionLabel: string;
  remCode: string;
  label: string;
  totalCount: number;
  uniquePatients: Patient[];
  maleCount: number;
  femaleCount: number;
  ageUnder65Count: number;
  age65PlusCount: number;
  ruralCount: number;
  domiciliaryCount: number;
  detailNote: string;
}

export function computeRemASummary(patients: Patient[], cutDate: string): RemARow[] {
  const safeCut = /^\d{4}-\d{2}-\d{2}$/.test(cutDate) ? cutDate : '2026-12-02';
  const active = patients.filter((p) => p.programStatus === 'Activo');

  interface EventItem {
    patient: Patient;
    isDomiciliary?: boolean;
  }

  const inWindow = (dateStr: string | undefined | null) => {
    if (!dateStr) return false;
    const d = dateStr.slice(0, 10);
    if (d > safeCut) return false;
    const diff = daysBetween(d, safeCut);
    return diff >= 0 && diff <= 365;
  };

  const buildRow = (
    id: string,
    section: RemASectionId,
    sectionLabel: string,
    remCode: string,
    label: string,
    events: EventItem[],
    detailNote: string
  ): RemARow => {
    const uniqueMap = new Map<string, Patient>();
    let maleCount = 0;
    let femaleCount = 0;
    let ageUnder65Count = 0;
    let age65PlusCount = 0;
    let ruralCount = 0;
    let domiciliaryCount = 0;

    for (const ev of events) {
      const p = ev.patient;
      uniqueMap.set(p.id, p);
      if (p.sex === 'Masculino') maleCount++;
      else femaleCount++;
      if (p.age >= 65) age65PlusCount++;
      else ageUnder65Count++;
      if (p.rurality === 'Rural') ruralCount++;
      if (ev.isDomiciliary) domiciliaryCount++;
    }

    return {
      id,
      section,
      sectionLabel,
      remCode,
      label,
      totalCount: events.length,
      uniquePatients: Array.from(uniqueMap.values()),
      maleCount,
      femaleCount,
      ageUnder65Count,
      age65PlusCount,
      ruralCount,
      domiciliaryCount,
      detailNote,
    };
  };

  const getEncountersMatching = (
    predicate: (p: Patient, enc: Patient['encounters'][number]) => boolean
  ): EventItem[] => {
    const out: EventItem[] = [];
    for (const p of patients) {
      for (const enc of p.encounters || []) {
        if (!inWindow(enc.encounterDate)) continue;
        if (predicate(p, enc)) {
          out.push({
            patient: p,
            isDomiciliary: enc.modality === 'Domiciliaria',
          });
        }
      }
    }
    return out;
  };

  // 1. Tarjetero Cardiovascular (REM A01 / A03)
  const tarjEncounters = (pred: (p: Patient, enc: Patient['encounters'][number]) => boolean) =>
    getEncountersMatching((p, enc) => {
      const src = normalizeSimpleText(enc.sourceSystem);
      const sum = normalizeSimpleText(enc.summary);
      const isTarj = src.includes('tarjetero') || sum.includes('tarjetero cardiovascular');
      return isTarj && pred(p, enc);
    });

  const tarjIngresos = tarjEncounters((_, e) => normalizeSimpleText(e.summary).startsWith('ingreso'));
  const tarjControlesMed = tarjEncounters(
    (_, e) =>
      normalizeSimpleText(e.professionalRole).includes('medic') ||
      e.encounterType === 'Médico'
  );
  const tarjControlesEnf = tarjEncounters(
    (_, e) =>
      normalizeSimpleText(e.professionalRole).includes('enferm') ||
      e.encounterType === 'Enfermería'
  );
  const tarjControlesNut = tarjEncounters(
    (_, e) =>
      normalizeSimpleText(e.professionalRole).includes('nutric') ||
      e.encounterType === 'Nutrición'
  );
  const tarjHearts = tarjEncounters((_, e) => normalizeSimpleText(e.summary).includes('protocolo hearts: si'));

  // 2. Evaluación Pie Diabético (REM A05 / 283)
  const pieEncounters = getEncountersMatching(
    (_, e) =>
      normalizeSimpleText(e.sourceSystem).includes('pie diabetico') ||
      normalizeSimpleText(e.summary).includes('evaluacion pie diabetico')
  );
  const pieByRisk = (token: string) => {
    const encMatches = pieEncounters.filter((ev) =>
      ev.patient.foot?.riskCategory ? normalizeSimpleText(ev.patient.foot.riskCategory).includes(token) : false
    );
    if (encMatches.length > 0) return encMatches;
    return active
      .filter((p) => p.foot && inWindow(p.foot.assessedAt) && normalizeSimpleText(p.foot.riskCategory).includes(token))
      .map((p) => ({ patient: p }));
  };

  // 3. Procedimientos de Podología (REM A21 / 39028)
  const podEncounters = getEncountersMatching(
    (_, e) =>
      e.encounterType === 'Podología' ||
      normalizeSimpleText(e.sourceSystem).includes('podologia')
  );
  const podDiabetic = podEncounters.filter((ev) => {
    const raw = ev.patient.encounters?.find((e) => e.encounterType === 'Podología')?.summary || '';
    return raw.includes('Diabético: Sí') || ev.patient.diagnoses.some((d) => d.category === 'DM2' && d.isActive);
  });
  const podDom = getEncountersMatching(
    (_, e) =>
      (e.encounterType === 'Podología' || normalizeSimpleText(e.sourceSystem).includes('podologia')) &&
      (e.modality === 'Domiciliaria' || normalizeSimpleText(e.summary).includes('posta'))
  );
  const podDesbastado = getEncountersMatching(
    (_, e) =>
      (e.encounterType === 'Podología' || normalizeSimpleText(e.sourceSystem).includes('podologia')) &&
      (normalizeSimpleText(e.summary).includes('desbastado') || normalizeSimpleText(e.summary).includes('onicotomia'))
  );
  const podInvasivo = getEncountersMatching(
    (_, e) =>
      (e.encounterType === 'Podología' || normalizeSimpleText(e.sourceSystem).includes('podologia')) &&
      /onicectom|despiculiz|helotom|resecado|hemisectom/i.test(e.summary)
  );

  // 4. Procedimientos de Enfermería (REM A04 / A26 / 38320)
  const enfEncounters = getEncountersMatching(
    (_, e) =>
      (e.encounterType === 'Enfermería' && normalizeSimpleText(e.sourceSystem).includes('enfermeria')) ||
      normalizeSimpleText(e.summary).startsWith('enfermeria (')
  );
  const ecgEventsFromEnc = enfEncounters.filter((ev) =>
    ev.patient.encounters.some(
      (e) =>
        inWindow(e.encounterDate) &&
        normalizeSimpleText(e.summary).includes('electrocardiograma') &&
        normalizeSimpleText(e.sourceSystem).includes('enfermeria')
    )
  );
  const ecgEvents =
    ecgEventsFromEnc.length > 0
      ? ecgEventsFromEnc
      : active.filter((p) => inWindow(p.ecgLastAt)).map((p) => ({ patient: p }));

  const enfCurCompleja = getEncountersMatching(
    (_, e) =>
      normalizeSimpleText(e.sourceSystem).includes('enfermeria') &&
      normalizeSimpleText(e.summary).includes('curacion compleja')
  );
  const enfCurSimple = getEncountersMatching(
    (_, e) =>
      normalizeSimpleText(e.sourceSystem).includes('enfermeria') &&
      normalizeSimpleText(e.summary).includes('curacion simple')
  );
  const enfAutocuidado = getEncountersMatching(
    (_, e) =>
      normalizeSimpleText(e.sourceSystem).includes('enfermeria') &&
      normalizeSimpleText(e.summary).includes('autocuidado')
  );
  const enfMuestrasHolter = getEncountersMatching(
    (_, e) =>
      normalizeSimpleText(e.sourceSystem).includes('enfermeria') &&
      (normalizeSimpleText(e.summary).includes('muestras') || normalizeSimpleText(e.summary).includes('holter'))
  );
  const enfPaliativoOxigeno = getEncountersMatching(
    (p, e) =>
      normalizeSimpleText(e.sourceSystem).includes('enfermeria') &&
      (Boolean(p.palliativeCare) ||
        normalizeSimpleText(e.summary).includes('paliativo') ||
        normalizeSimpleText(e.summary).includes('oxigeno'))
  );
  const enfByTens = getEncountersMatching(
    (_, e) =>
      normalizeSimpleText(e.sourceSystem).includes('enfermeria') &&
      (normalizeSimpleText(e.professionalRole).includes('tecnico') || normalizeSimpleText(e.professionalRole).includes('tens'))
  );

  // 5. Equidad y Previsión (desde Tarjetero activo)
  const indigenas = active
    .filter((p) => isCapturedColumnTruthy(p, ['El usuario se considera Perteneciente a algún Pueblo Indígena u originario']))
    .map((patient) => ({ patient }));
  const migrantes = active
    .filter((p) => isCapturedColumnTruthy(p, ['Población Migrante']))
    .map((patient) => ({ patient }));
  const fonasaAB = active
    .filter((p) => {
      const val = normalizeSimpleText(p.capturedColumns?.['Clasificación Beneficiario Fonasa']?.value);
      return val === 'a' || val === 'b' || val.includes('tramo a') || val.includes('tramo b');
    })
    .map((patient) => ({ patient }));
  const fonasaCD = active
    .filter((p) => {
      const val = normalizeSimpleText(p.capturedColumns?.['Clasificación Beneficiario Fonasa']?.value);
      return val === 'c' || val === 'd' || val.includes('tramo c') || val.includes('tramo d');
    })
    .map((patient) => ({ patient }));

  return [
    buildRow('rem-a-tarj-ing', 'TARJETERO', 'Sección A01/A03 — Tarjetero PSCV', 'A03-ING', 'Ingresos al Programa Salud Cardiovascular', tarjIngresos, 'Tipo de Atención = Ingreso (ventana <= 365d)'),
    buildRow('rem-a-tarj-med', 'TARJETERO', 'Sección A01/A03 — Tarjetero PSCV', 'A03-MED', 'Controles PSCV realizados por Médico', tarjControlesMed, 'Estamento Médico en Tarjetero'),
    buildRow('rem-a-tarj-enf', 'TARJETERO', 'Sección A01/A03 — Tarjetero PSCV', 'A03-ENF', 'Controles PSCV realizados por Enfermera(o)', tarjControlesEnf, 'Estamento Enfermería en Tarjetero'),
    buildRow('rem-a-tarj-nut', 'TARJETERO', 'Sección A01/A03 — Tarjetero PSCV', 'A03-NUT', 'Controles PSCV realizados por Nutricionista', tarjControlesNut, 'Estamento Nutrición en Tarjetero'),
    buildRow('rem-a-tarj-hearts', 'TARJETERO', 'Sección A01/A03 — Tarjetero PSCV', 'A03-HRT', 'Atenciones con Protocolo HEARTS activo', tarjHearts, 'Usando Protocolo Hearts. = Sí'),

    buildRow('rem-a-pie-tot', 'PIE_DIABETICO', 'Sección A05 — Evaluación Pie Diabético (REM 283)', 'A05-283', 'Evaluaciones estructuradas de Pie Diabético (Total)', pieEncounters, 'Prestación 283 / Tarjetero'),
    buildRow('rem-a-pie-bajo', 'PIE_DIABETICO', 'Sección A05 — Evaluación Pie Diabético (REM 283)', 'A05-R0', 'Pie Diabético — Riesgo Bajo', pieByRisk('bajo'), 'Sin neuropatía ni deformidad'),
    buildRow('rem-a-pie-mod', 'PIE_DIABETICO', 'Sección A05 — Evaluación Pie Diabético (REM 283)', 'A05-R1', 'Pie Diabético — Riesgo Moderado', pieByRisk('moderado'), 'Control cada 6 meses'),
    buildRow('rem-a-pie-alt', 'PIE_DIABETICO', 'Sección A05 — Evaluación Pie Diabético (REM 283)', 'A05-R2', 'Pie Diabético — Riesgo Alto', pieByRisk('alto'), 'Control trimestral + podología'),
    buildRow('rem-a-pie-max', 'PIE_DIABETICO', 'Sección A05 — Evaluación Pie Diabético (REM 283)', 'A05-R3', 'Pie Diabético — Riesgo Máximo / Pie Ulcerado', pieByRisk('maximo'), 'Úlcera activa / Amputación / Control mensual'),

    buildRow('rem-a-pod-tot', 'PODOLOGIA', 'Sección A21 — Procedimientos de Podología (REM 315 / 39028)', 'A21-39028', 'Atenciones Podológicas Totales', podEncounters, 'Prestación 39028 SISMAULE'),
    buildRow('rem-a-pod-dm2', 'PODOLOGIA', 'Sección A21 — Procedimientos de Podología (REM 315 / 39028)', 'A21-DM2', 'Podología en Pacientes Diabéticos', podDiabetic, 'Paciente Diabético = Sí'),
    buildRow('rem-a-pod-dom', 'PODOLOGIA', 'Sección A21 — Procedimientos de Podología (REM 315 / 39028)', 'A21-DOM', 'Podología en Domicilio o Posta Rural', podDom, 'Atención fuera de establecimiento base'),
    buildRow('rem-a-pod-des', 'PODOLOGIA', 'Sección A21 — Procedimientos de Podología (REM 315 / 39028)', 'A21-UNQ', 'Desbastado Ungueal y Onicotomía', podDesbastado, 'Procedimiento podológico estándar'),
    buildRow('rem-a-pod-inv', 'PODOLOGIA', 'Sección A21 — Procedimientos de Podología (REM 315 / 39028)', 'A21-INV', 'Procedimientos Invasivos (Onicectomía / Despiculización / Helomas)', podInvasivo, 'Requiere vigilancia 14d si neuropatía/EAP'),

    buildRow('rem-a-enf-ecg', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A04-ECG', 'Electrocardiograma realizado / vigente (<= 12 meses)', ecgEvents, 'Enfermería 38320 + Tarjetero'),
    buildRow('rem-a-enf-cc', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A04-CC', 'Curación Compleja (Pie Diabético / Úlcera Venosa / Otra)', enfCurCompleja, 'Seguimiento c/14 días'),
    buildRow('rem-a-enf-cs', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A04-CS', 'Curación Simple Ambulatoria', enfCurSimple, 'Procedimiento ambulatorio'),
    buildRow('rem-a-enf-auto', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A04-AUT', 'Educación / Autocuidado del Paciente Diabético', enfAutocuidado, 'Prevención de pie diabético'),
    buildRow('rem-a-enf-mues', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A04-LAB', 'Toma de Muestras y Holter de Presión', enfMuestrasHolter, 'Apoyo diagnóstico APS'),
    buildRow('rem-a-enf-pal', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A26-PAL', 'Atención en Cuidados Paliativos / Oxigenoterapia Domicilio', enfPaliativoOxigeno, 'Adaptación ECICEP domiciliaria'),
    buildRow('rem-a-enf-tens', 'ENFERMERIA', 'Sección A04/A26 — Procedimientos de Enfermería (REM 315 / 38320)', 'A04-TENS', 'Procedimientos ejecutados por Técnico Paramédico', enfByTens, 'Tipo-Funcionario = TECNICO PARAMEDICO'),

    buildRow('rem-a-eq-ind', 'EQUIDAD', 'Equidad, Interculturalidad y Previsión (Población Activa)', 'EQ-IND', 'Perteneciente a Pueblo Indígena u Originario', indigenas, 'Columna Pueblo Indígena Tarjetero'),
    buildRow('rem-a-eq-mig', 'EQUIDAD', 'Equidad, Interculturalidad y Previsión (Población Activa)', 'EQ-MIG', 'Población Migrante bajo control PSCV', migrantes, 'Columna Población Migrante Tarjetero'),
    buildRow('rem-a-eq-fab', 'EQUIDAD', 'Equidad, Interculturalidad y Previsión (Población Activa)', 'EQ-FON-AB', 'Beneficiarios FONASA Tramos A y B', fonasaAB, 'Clasificación Beneficiario FONASA'),
    buildRow('rem-a-eq-fcd', 'EQUIDAD', 'Equidad, Interculturalidad y Previsión (Población Activa)', 'EQ-FON-CD', 'Beneficiarios FONASA Tramos C y D', fonasaCD, 'Clasificación Beneficiario FONASA'),
  ];
}



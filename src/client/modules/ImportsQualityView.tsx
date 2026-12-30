import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Layers,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  UploadCloud,
  User,
} from 'lucide-react';
import { hasReliableBirthDate } from '../../shared/birthDate';
import {
  DEMO_DATASET_META,
  isSismauleDemoKind,
  SISMAULE_DEMO_SEQUENCE,
  SismauleDemoImportKind,
} from '../../shared/demoImportDatasets';
import { ImportRowsInspector } from '../components/ImportRowsInspector';
import {
  canImportCreatePatients,
  canImportReplaceCohort,
  createNominalPatientIndex,
} from '../../shared/importPolicy';
import {
  detectEnfermeriaHeaders,
  detectPieDiabeticoHeaders,
  detectPodologiaHeaders,
  detectTarjeteroHeaders,
  ENFERMERIA_CANONICAL_HEADERS,
  extractAllRawFields,
  extractRutBody,
  normalizeHeader,
  ParsedEnfermeriaRecord,
  ParsedPieDiabeticoRecord,
  ParsedPodologiaRecord,
  ParsedTarjeteroRecord,
  parseEnfermeriaRow,
  parseFlexibleClinicalDate,
  parsePieDiabeticoRow,
  parsePodologiaRow,
  parseTarjeteroRow,
  PIE_DIABETICO_CANONICAL_HEADERS,
  PODOLOGIA_CANONICAL_HEADERS,
  realignTarjeteroSheetRows,
  TARJETERO_CANONICAL_HEADERS,
} from '../../shared/tarjeteroParser';
import { DataQualityIssue, ImportJob, Patient, RoleDefinition } from '../../shared/types';
import { pscvApi } from '../api';
import {
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

type ImportKind =
  | 'Tarjetero Cardiovascular'
  | 'Evaluación Pie Diabético'
  | 'Procedimientos de Podología'
  | 'Procedimientos de Enfermería'
  | 'Laboratorio'
  | 'Farmacia / FOFAR'
  | 'Atenciones longitudinales'
  | 'Pacientes';

const TARJETERO_CORE_OVERRIDES: Array<{ key: string; label: string; aliases: string[] }> = [
  { key: 'paciente', label: 'Paciente (RUT + Nombre)', aliases: ['Paciente'] },
  { key: 'fechaAtencion', label: 'F. Atención', aliases: ['F.Atención', 'F. Atención', 'Fecha Atención'] },
  { key: 'horaRegistro', label: 'Hora del Registro', aliases: ['Hora del Registro', 'Hora Registro'] },
  { key: 'folioAor', label: 'Folio AOR', aliases: ['Folio AOR', 'Folio'] },
  { key: 'fechaControl', label: 'Fecha Control', aliases: ['Fecha Control', 'F.Control'] },
  { key: 'sector', label: 'Sector Territorial', aliases: ['Sector', 'Sector Territorial'] },
  { key: 'edad', label: 'Edad (Años)', aliases: ['Edad Expresada en Años', 'Edad'] },
  { key: 'sexo', label: 'Sexo', aliases: ['Sexo'] },
  { key: 'pas', label: 'PA Sistólica (PAS)', aliases: ['Presión Arterial Sistólica', 'PAS'] },
  { key: 'pad', label: 'PA Diastólica (PAD)', aliases: ['Presión Arterial Diastólica', 'PAD'] },
  { key: 'hba1c', label: 'HbA1c (%)', aliases: ['Resultado-Hemoglobina-Glicosilada', 'HbA1c'] },
  { key: 'ldl', label: 'Colesterol LDL', aliases: ['Colesterol LDL (mg/dl)', 'LDL'] },
  { key: 'vfge', label: 'VFGe', aliases: ['Velocidad de Filtración Glomerular (VFG)', 'VFGe'] },
  { key: 'rac', label: 'RAC (mg/g)', aliases: ['Razón Albúmina Creatinina (RAC)', 'RAC'] },
  { key: 'fechaEcg', label: 'Fecha Último ECG', aliases: ['Fecha Último Electrocardiograma', 'Fecha ECG'] },
  { key: 'fechaHolter', label: 'Fecha Último Holter', aliases: ['Fecha Último Holter', 'Fecha Holter', 'Fecha Ultimo Holter'] },
  { key: 'riesgoCv', label: 'Riesgo Cardiovascular', aliases: ['Riesgo Cardiovascular'] },
  { key: 'ecicep', label: 'Estrato ECICEP', aliases: ['Estratificación Riesgo Actual'] },
  { key: 'hipoglicemiantes', label: 'Hipoglicemiantes Orales', aliases: ['Hipoglicemiantes Orales', 'Hipoglicemiantes'] },
  { key: 'enalaprilLosartan', label: 'Enalapril, Losartán', aliases: ['Enalapril, Losartán', 'Enalapril, Losartan'] },
];

const PIE_DIABETICO_CORE_OVERRIDES: Array<{ key: string; label: string; aliases: string[] }> = [
  { key: 'paciente', label: 'Paciente (RUT + Nombre)', aliases: ['Paciente'] },
  { key: 'fechaAtencion', label: 'F. Atención', aliases: ['F.Atención', 'F. Atención', 'Fecha Atención'] },
  {
    key: 'estimacionRiesgo',
    label: 'Estimación Riesgo Ulceración',
    aliases: ['Estimación del Riesgo de Ulceración del Pie en personas con Diabetes', 'Riesgo de Ulceración'],
  },
  {
    key: 'historiaUlcera',
    label: '¿Historia Úlcera/Amputación?',
    aliases: ['¿Historia de Úlcera o Amputación?', 'Historia de Úlcera o Amputación'],
  },
  { key: 'sensibilidad', label: 'Sensibilidad Protectora', aliases: ['Sensibilidad Protectora'] },
  { key: 'deformidad', label: 'Deformidad', aliases: ['Deformidad'] },
  { key: 'ausenciaPulsos', label: 'Ausencia de Pulsos', aliases: ['Ausencia de Pulsos'] },
  { key: 'ecicep', label: 'Estrato ECICEP', aliases: ['Estratificación Riesgo Actual'] },
  { key: 'sector', label: 'Sector Territorial', aliases: ['Sector', 'Sector Territorial'] },
  { key: 'familia', label: 'Familia / Ficha', aliases: ['Familia'] },
  { key: 'cie1', label: 'Diagnóstico 1 (CIE-10)', aliases: ['Diagnostico 1 (CIE10)'] },
];

const PODOLOGIA_CORE_OVERRIDES: Array<{ key: string; label: string; aliases: string[] }> = [
  { key: 'paciente', label: 'Paciente (RUT + Nombre)', aliases: ['Paciente'] },
  { key: 'fechaAtencion', label: 'F. Atención', aliases: ['F.Atención', 'F. Atención', 'Fecha Atención'] },
  { key: 'lugarAtencion', label: 'Atención Realizada en', aliases: ['Atención Realizada en', 'Lugar de Atención'] },
  { key: 'pacienteDiabetico', label: 'Paciente Diabético', aliases: ['Paciente Diabético'] },
  { key: 'ecicep', label: 'Estrato ECICEP', aliases: ['Estratificación Riesgo Actual'] },
  { key: 'sector', label: 'Sector Territorial', aliases: ['Sector', 'Sector Territorial'] },
  { key: 'cie1', label: 'Diagnóstico 1 (CIE-10)', aliases: ['Diagnostico 1 (CIE10)'] },
  { key: 'asepsia', label: 'Asepsia Inicial', aliases: ['Asepsia Inicial'] },
  { key: 'desbastado', label: 'Desbastado ungueal', aliases: ['Desbastado ungueal'] },
  { key: 'helomas', label: 'Resecado de Helomas', aliases: ['Resecado de Helomas'] },
  {
    key: 'queratosico',
    label: 'Resecado Querotósico',
    aliases: ['Resecado Querotósico', 'Resecado Queratósico', 'Resecado Queratosico'],
  },
  { key: 'masajeHidrico', label: 'Masaje Hídrico', aliases: ['Masaje Hídrico'] },
  { key: 'onicotomia', label: 'Onicotomía', aliases: ['Onicotomía'] },
  {
    key: 'onicectomia',
    label: 'Onicectomía Total/Parcial',
    aliases: ['Onicectomía Total o Parcial Simple'],
  },
];

const ENFERMERIA_CORE_OVERRIDES: Array<{ key: string; label: string; aliases: string[] }> = [
  { key: 'paciente', label: 'Paciente (RUT + Nombre)', aliases: ['Paciente'] },
  { key: 'fechaAtencion', label: 'F. Atención', aliases: ['F.Atención', 'F. Atención', 'Fecha Atención'] },
  { key: 'tipoFuncionario', label: 'Tipo-Funcionario', aliases: ['Tipo-Funcionario'] },
  { key: 'lugarAtencion', label: 'Atención Realizada en', aliases: ['Atención Realizada en', 'Lugar de Atención'] },
  { key: 'pacienteDiabetico', label: 'Paciente Diabético', aliases: ['Paciente Diabético'] },
  { key: 'tipoCuracionCompleja', label: 'Tipo de curación compleja', aliases: ['Tipo de curación compleja'] },
  { key: 'curacionCompleja', label: 'Curación Compleja', aliases: ['Curación Compleja'] },
  { key: 'curacionSimple', label: 'Curación Simple Ambulatoria', aliases: ['Curación Simple Ambulatoria'] },
  { key: 'electrocardiograma', label: 'Electrocardiograma', aliases: ['Electrocardiograma'] },
  { key: 'adminMedicamentos', label: 'Administración de Medicamentos', aliases: ['Administración de Medicamentos'] },
  { key: 'tomaMuestras', label: 'Toma de Muestras', aliases: ['Toma de Muestras'] },
  { key: 'ecicep', label: 'Estrato ECICEP', aliases: ['Estratificación Riesgo Actual'] },
  { key: 'sector', label: 'Sector Territorial', aliases: ['Sector', 'Sector Territorial'] },
  { key: 'cie1', label: 'Diagnóstico 1 (CIE-10)', aliases: ['Diagnostico 1 (CIE10)'] },
];

const PACIENTES_FIELD_DEFS: Array<{ key: string; label: string; aliases: string[] }> = [
  { key: 'patientId', label: 'ID Paciente', aliases: ['ID Paciente', 'patientId', 'id'] },
  { key: 'rutMasked', label: 'RUT', aliases: ['RUT', 'RUN', 'rutMasked', 'Identificador', 'Paciente'] },
  { key: 'fullName', label: 'Nombre Completo', aliases: ['Nombre Completo', 'Nombre', 'fullName', 'Paciente'] },
  { key: 'birthDate', label: 'Fecha de Nacimiento', aliases: ['Fecha de Nacimiento', 'Fecha Nacimiento', 'F. Nacimiento', 'birthDate'] },
  { key: 'sectorName', label: 'Sector Territorial', aliases: ['Sector', 'Sector Territorial', 'sectorName'] },
  { key: 'rurality', label: 'Ruralidad', aliases: ['Ruralidad', 'rurality'] },
  { key: 'addressLocality', label: 'Dirección / Localidad', aliases: ['Dirección / Localidad', 'Dirección', 'Direccion', 'Localidad', 'Domicilio', 'addressLocality'] },
  { key: 'phoneMasked', label: 'Teléfono', aliases: ['Teléfono', 'Telefono', 'Teléfono Contacto', 'Celular', 'Fono', 'phoneMasked', 'phone'] },
  { key: 'sex', label: 'Sexo', aliases: ['Sexo', 'sex'] },
];

const PACIENTES_FIELD_LABEL_MAP: Record<string, string> = Object.fromEntries(
  PACIENTES_FIELD_DEFS.map((d) => [d.key, d.label])
);

function detectPacientesSheetHeaders(headers: string[]): boolean {
  const normSet = new Set(headers.map((h) => normalizeHeader(h)));
  const hasIdOrRut = normSet.has('id paciente') || normSet.has('rut') || normSet.has('rutmasked');
  const hasEnrichCol =
    normSet.has('fecha de nacimiento') ||
    normSet.has('fecha nacimiento') ||
    normSet.has('telefono') ||
    normSet.has('sector') ||
    normSet.has('sectorname') ||
    normSet.has('datos pendientes');
  return hasIdOrRut && hasEnrichCol;
}

export function ImportsQualityView({
  mode,
  institutionId,
  patients,
  importJobs,
  dqIssues,
  roleDef,
  onImportExecuted,
  onDqUpdated,
  onOpenQuickPatient,
}: {
  mode: 'importaciones' | 'calidad';
  institutionId: string;
  patients: Patient[];
  importJobs: ImportJob[];
  dqIssues: DataQualityIssue[];
  roleDef: RoleDefinition;
  onImportExecuted: (job: ImportJob) => void;
  onDqUpdated: (issue: DataQualityIssue) => void;
  onOpenQuickPatient: (patientId: string) => void;
}) {
  const [step, setStep] = useState(1);
  const [filename, setFilename] = useState('');
  const [sheets, setSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [sheetsDataMap, setSheetsDataMap] = useState<Record<string, Record<string, any>[]>>({});
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [importType, setImportType] = useState<ImportKind>('Tarjetero Cardiovascular');
  const [autoDetectedTarjetero, setAutoDetectedTarjetero] = useState(false);
  const [autoDetectedPie, setAutoDetectedPie] = useState(false);
  const [autoDetectedPodologia, setAutoDetectedPodologia] = useState(false);
  const [autoDetectedEnfermeria, setAutoDetectedEnfermeria] = useState(false);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [strategy, setStrategy] = useState<
    'Conservar histórico y consolidar por paciente (Multi-Excel)' | 'Reemplazar población demostrativa actual'
  >('Conservar histórico y consolidar por paciente (Multi-Excel)');
  const [lastResult, setLastResult] = useState<ImportJob | null>(null);
  const [demoSuiteResults, setDemoSuiteResults] = useState<ImportJob[]>([]);
  const [isRunningDemoSuite, setIsRunningDemoSuite] = useState(false);
  const [demoSuiteReplaceCohort, setDemoSuiteReplaceCohort] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [activeDemoExplorerKind, setActiveDemoExplorerKind] =
    useState<SismauleDemoImportKind>('Tarjetero Cardiovascular');
  const [showDemoExplorer, setShowDemoExplorer] = useState(true);
  const [downloadingDemoKind, setDownloadingDemoKind] = useState<string | null>(null);
  const [patientsExportScope, setPatientsExportScope] = useState<'missing' | 'active' | 'all'>('missing');
  const [downloadingPatientsSheet, setDownloadingPatientsSheet] = useState(false);
  const [genericPreviewPage, setGenericPreviewPage] = useState(1);
  const [genericPreviewPageSize, setGenericPreviewPageSize] = useState(25);

  const [dqEdits, setDqEdits] = useState<Record<string, string>>({});
  const [dqError, setDqError] = useState<string | null>(null);
  const [dqFilter, setDqFilter] = useState<'todas' | 'abiertas' | 'alta' | 'resueltas'>('abiertas');
  const [dqSearch, setDqSearch] = useState('');
  const [dqPage, setDqPage] = useState(1);
  const [dqPageSize, setDqPageSize] = useState(10);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsPageSize, setJobsPageSize] = useState(8);

  const targetFields = useMemo(() => {
    if (importType === 'Tarjetero Cardiovascular') {
      return TARJETERO_CORE_OVERRIDES.map((c) => c.key);
    }
    if (importType === 'Evaluación Pie Diabético') {
      return PIE_DIABETICO_CORE_OVERRIDES.map((c) => c.key);
    }
    if (importType === 'Procedimientos de Podología') {
      return PODOLOGIA_CORE_OVERRIDES.map((c) => c.key);
    }
    if (importType === 'Procedimientos de Enfermería') {
      return ENFERMERIA_CORE_OVERRIDES.map((c) => c.key);
    }
    if (importType === 'Laboratorio') {
      return ['patientId', 'rutMasked', 'fullName', 'analyte', 'valueNumeric', 'unit', 'sampledAt'];
    }
    if (importType === 'Farmacia / FOFAR') {
      return [
        'patientId',
        'rutMasked',
        'fullName',
        'drugName',
        'dose',
        'lastDispensedAt',
        'coverageDays',
        'prescriptionExpiresAt',
        'adherence',
      ];
    }
    if (importType === 'Atenciones longitudinales') {
      return ['patientId', 'rutMasked', 'fullName', 'encounterDate', 'encounterType', 'professionalName', 'summary'];
    }
    return PACIENTES_FIELD_DEFS.map((d) => d.key);
  }, [importType]);

  const applyAutoMapping = (headers: string[], kind: ImportKind) => {
    const normMap = new Map(headers.map((h) => [normalizeHeader(h), h]));
    const pickFirst = (aliases: string[]) => {
      for (const a of aliases) {
        const hit = normMap.get(normalizeHeader(a));
        if (hit) return hit;
      }
      return '';
    };
    const autoMap: Record<string, string> = {};

    if (kind === 'Tarjetero Cardiovascular') {
      TARJETERO_CORE_OVERRIDES.forEach((def) => {
        const hit = pickFirst(def.aliases);
        if (hit) autoMap[def.key] = hit;
      });
    } else if (kind === 'Evaluación Pie Diabético') {
      PIE_DIABETICO_CORE_OVERRIDES.forEach((def) => {
        const hit = pickFirst(def.aliases);
        if (hit) autoMap[def.key] = hit;
      });
    } else if (kind === 'Procedimientos de Podología') {
      PODOLOGIA_CORE_OVERRIDES.forEach((def) => {
        const hit = pickFirst(def.aliases);
        if (hit) autoMap[def.key] = hit;
      });
    } else if (kind === 'Procedimientos de Enfermería') {
      ENFERMERIA_CORE_OVERRIDES.forEach((def) => {
        const hit = pickFirst(def.aliases);
        if (hit) autoMap[def.key] = hit;
      });
    } else if (kind === 'Farmacia / FOFAR') {
      const fofarAliases: Record<string, string[]> = {
        patientId: ['patientId', 'id paciente'],
        rutMasked: ['rutMasked', 'rut', 'run', 'identificador', 'paciente'],
        fullName: ['fullName', 'nombre', 'nombre completo', 'paciente'],
        drugName: ['drugName', 'fármaco', 'farmaco', 'medicamento', 'principio activo'],
        dose: ['dose', 'dosis', 'posología', 'posologia'],
        lastDispensedAt: ['lastDispensedAt', 'fecha retiro', 'fecha despacho', 'último retiro', 'fecha entrega'],
        coverageDays: ['coverageDays', 'días cobertura', 'dias cobertura', 'cobertura', 'días'],
        prescriptionExpiresAt: ['prescriptionExpiresAt', 'vencimiento receta', 'vigencia receta', 'fin receta'],
        adherence: ['adherence', 'adherencia', 'morisky'],
      };
      Object.entries(fofarAliases).forEach(([field, aliases]) => {
        const hit = pickFirst(aliases);
        if (hit) autoMap[field] = hit;
      });
    } else if (kind === 'Pacientes') {
      PACIENTES_FIELD_DEFS.forEach((def) => {
        const hit = pickFirst(def.aliases);
        if (hit) autoMap[def.key] = hit;
      });
    } else {
      const fields =
        kind === 'Laboratorio'
          ? ['patientId', 'rutMasked', 'fullName', 'analyte', 'valueNumeric', 'unit', 'sampledAt']
          : ['patientId', 'rutMasked', 'fullName', 'encounterDate', 'encounterType', 'professionalName', 'summary'];
      fields.forEach((tf) => {
        const hit = normMap.get(normalizeHeader(tf));
        if (hit) autoMap[tf] = hit;
      });
      if (!autoMap.rutMasked) {
        const altRut = normMap.get('rut') || normMap.get('run') || normMap.get('paciente');
        if (altRut) autoMap.rutMasked = altRut;
      }
      if (!autoMap.fullName) {
        const altName = normMap.get('nombre') || normMap.get('nombre completo') || normMap.get('paciente');
        if (altName) autoMap.fullName = altName;
      }
    }
    setColMap(autoMap);
  };

  const selectImportType = (nextKind: ImportKind) => {
    setImportType(nextKind);
    if (!canImportReplaceCohort(nextKind)) {
      setStrategy('Conservar histórico y consolidar por paciente (Multi-Excel)');
    }
  };

  const loadSheet = (
    dataBySheet: Record<string, Record<string, any>[]>,
    sheetName: string,
    explicitKind?: ImportKind
  ) => {
    const rawJson = dataBySheet[sheetName] || [];
    const initialHeaders = rawJson.length > 0 ? Object.keys(rawJson[0]) : [];
    const isTarjetero = detectTarjeteroHeaders(initialHeaders);
    const json = isTarjetero ? realignTarjeteroSheetRows(rawJson) : rawJson;
    setRawRows(json);
    const headers = json.length > 0 ? Object.keys(json[0]) : [];
    setRawHeaders(headers);

    const isPie = !isTarjetero && detectPieDiabeticoHeaders(headers);
    const isPodologia = !isTarjetero && !isPie && detectPodologiaHeaders(headers);
    const isEnfermeria = !isTarjetero && !isPie && !isPodologia && detectEnfermeriaHeaders(headers);
    const isPacientesSheet =
      !isTarjetero && !isPie && !isPodologia && !isEnfermeria && detectPacientesSheetHeaders(headers);
    setAutoDetectedTarjetero(isTarjetero);
    setAutoDetectedPie(isPie);
    setAutoDetectedPodologia(isPodologia);
    setAutoDetectedEnfermeria(isEnfermeria);
    const resolvedKind =
      explicitKind ??
      (isTarjetero
        ? 'Tarjetero Cardiovascular'
        : isPie
        ? 'Evaluación Pie Diabético'
        : isPodologia
        ? 'Procedimientos de Podología'
        : isEnfermeria
        ? 'Procedimientos de Enfermería'
        : isPacientesSheet
        ? 'Pacientes'
        : importType);
    if (!explicitKind) {
      if (isTarjetero) selectImportType('Tarjetero Cardiovascular');
      else if (isPie) selectImportType('Evaluación Pie Diabético');
      else if (isPodologia) selectImportType('Procedimientos de Podología');
      else if (isEnfermeria) selectImportType('Procedimientos de Enfermería');
      else if (isPacientesSheet) selectImportType('Pacientes');
    }
    applyAutoMapping(headers, resolvedKind);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setFilename(file.name);
    try {
      const parsed = await pscvApi.parseImportFile(file);
      setSheetsDataMap(parsed.sheetsData);
      setSheets(parsed.sheetNames);
      const first = parsed.sheetNames[0];
      setSelectedSheet(first);
      loadSheet(parsed.sheetsData, first);
      setStep(2);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'No fue posible procesar la planilla Excel/CSV.');
    }
  };

  const demoTarjeteroRutBodies = useMemo(() => {
    const set = new Set<string>();
    const fallbackCut = new Date().toISOString().slice(0, 10);
    for (const row of DEMO_DATASET_META['Tarjetero Cardiovascular'].rows) {
      const parsed = parseTarjeteroRow(row, fallbackCut, 0);
      if (parsed.rutBody) set.add(parsed.rutBody);
    }
    return set;
  }, []);

  const totalDemoSismauleRows = useMemo(
    () => SISMAULE_DEMO_SEQUENCE.reduce((acc, k) => acc + DEMO_DATASET_META[k].rows.length, 0),
    []
  );

  const getSampleRowsForKind = (kind: ImportKind): Record<string, unknown>[] => {
    if (isSismauleDemoKind(kind)) {
      return DEMO_DATASET_META[kind].rows as Record<string, unknown>[];
    }
    if (kind === 'Laboratorio') {
      return [
        {
          rutMasked: '7.867.396-*',
          fullName: 'SOTO REYES MARÍA MIREYA',
          analyte: 'HbA1c',
          valueNumeric: 6.7,
          unit: '%',
          sampledAt: '2026-11-28',
        },
        {
          rutMasked: '6.444.472-*',
          fullName: 'ESTAY GONZÁLEZ VÍCTOR MANUEL',
          analyte: 'LDL',
          valueNumeric: 138,
          unit: 'mg/dL',
          sampledAt: '2026-11-29',
        },
        {
          rutMasked: '8.923.411-*',
          fullName: 'VALENZUELA MUÑOZ PEDRO ANTONIO',
          analyte: 'RAC',
          valueNumeric: 310,
          unit: 'mg/g',
          sampledAt: '2026-11-30',
        },
        {
          rutMasked: '12.345.678-*',
          fullName: 'PEREZ DIAZ JUAN (NO EN TARJETERO)',
          analyte: 'HbA1c',
          valueNumeric: 7.4,
          unit: '%',
          sampledAt: '2026-11-30',
        },
      ];
    }
    if (kind === 'Farmacia / FOFAR') {
      return [
        {
          rutMasked: '7.867.396-*',
          fullName: 'SOTO REYES MARÍA MIREYA',
          drugName: 'Losartán 50 mg',
          dose: '50 mg',
          lastDispensedAt: '2026-11-20',
          coverageDays: 30,
          prescriptionExpiresAt: '2027-04-30',
          adherence: 'Alta',
        },
        {
          rutMasked: '6.444.472-*',
          fullName: 'ESTAY GONZÁLEZ VÍCTOR MANUEL',
          drugName: 'Metformina 850 mg',
          dose: '850 mg c/12h',
          lastDispensedAt: '2026-10-15',
          coverageDays: 30,
          prescriptionExpiresAt: '2026-12-10',
          adherence: 'Media',
        },
        {
          rutMasked: '8.923.411-*',
          fullName: 'VALENZUELA MUÑOZ PEDRO ANTONIO',
          drugName: 'Atorvastatina 40 mg',
          dose: '40 mg',
          lastDispensedAt: '2026-11-26',
          coverageDays: 30,
          prescriptionExpiresAt: '2027-05-15',
          adherence: 'Alta',
        },
        {
          rutMasked: '15.998.412-*',
          fullName: 'CARRASCO MOLINA ELENA (NO EN TARJETERO)',
          drugName: 'Enalapril 10 mg',
          dose: '10 mg',
          lastDispensedAt: '2026-11-22',
          coverageDays: 30,
          prescriptionExpiresAt: '2027-03-22',
          adherence: 'Alta',
        },
      ];
    }
    if (kind === 'Atenciones longitudinales') {
      return [
        {
          rutMasked: '7.867.396-*',
          fullName: 'SOTO REYES MARÍA MIREYA',
          encounterDate: '2026-11-28',
          encounterType: 'Enfermería',
          professionalName: 'EU Denisse Avendaño',
          summary: 'Control cardiovascular y adherencia terapéutica',
        },
        {
          rutMasked: '6.114.317-*',
          fullName: 'CONCHA TORRES CLORINDA DEL CARMEN',
          encounterDate: '2026-11-29',
          encounterType: 'Médico',
          professionalName: 'Dra. Cecilia Fuentes',
          summary: 'Ajuste de insulina basal y control pie ulcerado',
        },
        {
          rutMasked: '12.345.678-*',
          fullName: 'PEREZ DIAZ JUAN (NO EN TARJETERO)',
          encounterDate: '2026-11-30',
          encounterType: 'Nutrición',
          professionalName: 'Nut. A. Torres',
          summary: 'Consejería nutricional (omitir por no estar en Tarjetero)',
        },
      ];
    }
    return [
      {
        'ID Paciente': '',
        RUT: '7.867.396-*',
        'Nombre Completo': 'SOTO REYES MARÍA MIREYA',
        'Estado Programa': 'Activo',
        Sexo: 'Femenino',
        'Fecha de Nacimiento': '1961-01-10',
        'Edad Actual': 65,
        Sector: 'Urbano Curepto',
        Ruralidad: 'Urbano',
        'Dirección / Localidad': 'Curepto Centro',
        Teléfono: '+56 9 8412 3301',
        'Datos Pendientes': 'Completo',
      },
      {
        'ID Paciente': '',
        RUT: '5.910.248-*',
        'Nombre Completo': 'MORALES DÍAZ JUANA ELENA',
        'Estado Programa': 'Activo',
        Sexo: 'Femenino',
        'Fecha de Nacimiento': '1948-07-22',
        'Edad Actual': 78,
        Sector: 'Gualleco',
        Ruralidad: 'Rural',
        'Dirección / Localidad': 'Gualleco',
        Teléfono: '+56 9 7120 4419',
        'Datos Pendientes': 'Completo',
      },
      {
        'ID Paciente': '',
        RUT: '12.345.678-*',
        'Nombre Completo': 'PEREZ DIAZ JUAN (NO EN TARJETERO)',
        'Estado Programa': 'Activo',
        Sexo: 'Masculino',
        'Fecha de Nacimiento': '1968-03-14',
        'Edad Actual': 58,
        Sector: 'Urbano Curepto',
        Ruralidad: 'Urbano',
        'Dirección / Localidad': 'Curepto',
        Teléfono: '+56 9 6550 1122',
        'Datos Pendientes': 'Omitido si no está en Tarjetero',
      },
    ];
  };

  const downloadDemoTemplate = async (targetKind: ImportKind = importType) => {
    setImportError(null);
    setDownloadingDemoKind(targetKind);
    const sample = getSampleRowsForKind(targetKind);
    const sheetName = isSismauleDemoKind(targetKind)
      ? DEMO_DATASET_META[targetKind].sheetName
      : targetKind.slice(0, 20);
    const exportFilename = isSismauleDemoKind(targetKind)
      ? DEMO_DATASET_META[targetKind].filename
      : `plantilla_${targetKind.toLowerCase().replace(/[^a-z0-9]+/gi, '_')}_pscv.xlsx`;

    try {
      await pscvApi.downloadServerXlsx({
        filename: exportFilename,
        sheetName,
        moduleName: 'Importaciones',
        exportType: 'PLANTILLA_CARGA',
        rows: sample,
        isTemplate: true,
      });
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'No fue posible descargar la plantilla segura.');
    } finally {
      setDownloadingDemoKind(null);
    }
  };

  const patientMissingStats = useMemo(() => {
    const active = patients.filter((p) => p.programStatus === 'Activo');
    const isMissingSector = (p: Patient) =>
      !p.sectorName || normalizeHeader(p.sectorName) === 'sin sector';
    const isMissingBirth = (p: Patient) => !hasReliableBirthDate(p);
    const isMissingPhone = (p: Patient) =>
      !p.phoneMasked ||
      normalizeHeader(p.phoneMasked) === 'sin telefono registrado' ||
      normalizeHeader(p.phoneMasked) === 'sin telefono';

    const getMissingLabels = (p: Patient): string[] => {
      const missing: string[] = [];
      if (isMissingSector(p)) missing.push('Sector');
      if (isMissingBirth(p)) missing.push('Fecha Nac.');
      if (isMissingPhone(p)) missing.push('Teléfono');
      return missing;
    };

    const missingActive = active.filter((p) => getMissingLabels(p).length > 0);
    return {
      activeCount: active.length,
      allCount: patients.length,
      missingActiveCount: missingActive.length,
      missingSectorCount: active.filter(isMissingSector).length,
      missingBirthCount: active.filter(isMissingBirth).length,
      missingPhoneCount: active.filter(isMissingPhone).length,
      isMissingSector,
      isMissingBirth,
      isMissingPhone,
      getMissingLabels,
    };
  }, [patients]);

  const handleDownloadPatientsSheet = async (scope: 'missing' | 'active' | 'all' = patientsExportScope) => {
    setImportError(null);
    if (!roleDef.canExportNominal) {
      setImportError('Su perfil actual no cuenta con permiso de exportación nominal para descargar la planilla de pacientes.');
      return;
    }
    const baseList =
      scope === 'all'
        ? patients
        : scope === 'active'
        ? patients.filter((p) => p.programStatus === 'Activo')
        : patients.filter(
            (p) => p.programStatus === 'Activo' && patientMissingStats.getMissingLabels(p).length > 0
          );

    if (baseList.length === 0) {
      setImportError(
        scope === 'missing'
          ? 'No hay pacientes activos con datos faltantes (Sector, Fecha de Nacimiento exacta o Teléfono).'
          : 'No hay pacientes disponibles para descargar en el establecimiento seleccionado.'
      );
      return;
    }

    setDownloadingPatientsSheet(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const exportRows = baseList.map((p) => {
        const missing = patientMissingStats.getMissingLabels(p);
        return {
          'ID Paciente': p.id,
          RUT: p.rutMasked,
          'Nombre Completo': p.fullName,
          'Estado Programa': p.programStatus,
          Sexo: p.sex,
          'Fecha de Nacimiento': patientMissingStats.isMissingBirth(p) ? '' : p.birthDate,
          'Edad Actual': p.age,
          Sector: patientMissingStats.isMissingSector(p) ? '' : p.sectorName,
          Ruralidad: p.rurality,
          'Dirección / Localidad': p.addressLocality || '',
          Teléfono: patientMissingStats.isMissingPhone(p) ? '' : p.phoneMasked,
          'Datos Pendientes': missing.length > 0 ? missing.join(', ') : 'Completo',
        };
      });
      const suffix =
        scope === 'missing' ? 'faltantes' : scope === 'active' ? 'activos' : 'todos';
      await pscvApi.downloadServerXlsx({
        filename: `planilla_pacientes_${suffix}_${todayIso}.xlsx`,
        sheetName: 'Planilla Pacientes',
        moduleName: 'Importaciones',
        exportType: 'PLANILLA_PACIENTES_COMPLETAR',
        rows: exportRows,
        isTemplate: false,
      });
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'No fue posible descargar la planilla de pacientes.');
    } finally {
      setDownloadingPatientsSheet(false);
    }
  };

  const handleDownloadAll4Demos = async () => {
    setImportError(null);
    setDownloadingDemoKind('ALL_4');
    try {
      for (const kind of SISMAULE_DEMO_SEQUENCE) {
        const meta = DEMO_DATASET_META[kind];
        await pscvApi.downloadServerXlsx({
          filename: meta.filename,
          sheetName: meta.sheetName,
          moduleName: 'Importaciones',
          exportType: 'PLANTILLA_CARGA',
          rows: meta.rows as Record<string, unknown>[],
          isTemplate: true,
        });
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'No fue posible descargar las 4 planillas demo.');
    } finally {
      setDownloadingDemoKind(null);
    }
  };

  const handleLoadDemoIntoWizard = (targetKind: ImportKind = importType) => {
    setImportError(null);
    setDemoSuiteResults([]);
    const rows = getSampleRowsForKind(targetKind);
    const meta = isSismauleDemoKind(targetKind) ? DEMO_DATASET_META[targetKind] : null;
    const sheetName = meta?.sheetName || targetKind.slice(0, 20);
    const demoFilename =
      meta?.filename || `demo_${targetKind.toLowerCase().replace(/[^a-z0-9]+/gi, '_')}.xlsx`;
    const sheetMap = { [sheetName]: rows };

    setFilename(demoFilename);
    setSheets([sheetName]);
    setSelectedSheet(sheetName);
    setSheetsDataMap(sheetMap);
    selectImportType(targetKind);
    loadSheet(sheetMap, sheetName, targetKind);
    setStep(2);
  };

  const handleRunFullSismauleDemoSuite = async () => {
    setImportError(null);
    setIsRunningDemoSuite(true);
    setDemoSuiteResults([]);
    const fallbackCut = new Date().toISOString().slice(0, 10);
    const completedJobs: ImportJob[] = [];

    try {
      for (const kind of SISMAULE_DEMO_SEQUENCE) {
        const meta = DEMO_DATASET_META[kind];
        const parsedRows =
          kind === 'Tarjetero Cardiovascular'
            ? meta.rows.map((r, idx) => parseTarjeteroRow(r, fallbackCut, idx))
            : kind === 'Evaluación Pie Diabético'
            ? meta.rows.map((r, idx) => parsePieDiabeticoRow(r, fallbackCut, idx))
            : kind === 'Procedimientos de Podología'
            ? meta.rows.map((r, idx) => parsePodologiaRow(r, fallbackCut, idx))
            : meta.rows.map((r, idx) => parseEnfermeriaRow(r, fallbackCut, idx));

        const res = await pscvApi.executeImport({
          filename: meta.filename,
          importType: kind,
          rows: parsedRows,
          institutionId,
          templateName: `Demo Integral SISMAULE (${kind})`,
          replaceSynthetic: kind === 'Tarjetero Cardiovascular' && demoSuiteReplaceCohort,
        });
        completedJobs.push(res.job);
        onImportExecuted(res.job);
      }

      setDemoSuiteResults(completedJobs);
      if (completedJobs.length > 0) {
        setLastResult(completedJobs[completedJobs.length - 1]);
      }
      setStep(11);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Error ejecutando la secuencia Demo SISMAULE.');
    } finally {
      setIsRunningDemoSuite(false);
    }
  };

  const parsedTarjeteroRows: ParsedTarjeteroRecord[] = useMemo(() => {
    if (importType !== 'Tarjetero Cardiovascular') return [];
    const fallbackCut = new Date().toISOString().slice(0, 10);
    return rawRows.map((r, idx) => parseTarjeteroRow(r, fallbackCut, idx, colMap));
  }, [importType, rawRows, colMap]);

  const parsedPieRows: ParsedPieDiabeticoRecord[] = useMemo(() => {
    if (importType !== 'Evaluación Pie Diabético') return [];
    const fallbackCut = new Date().toISOString().slice(0, 10);
    return rawRows.map((r, idx) => parsePieDiabeticoRow(r, fallbackCut, idx, colMap));
  }, [importType, rawRows, colMap]);

  const parsedPodologiaRows: ParsedPodologiaRecord[] = useMemo(() => {
    if (importType !== 'Procedimientos de Podología') return [];
    const fallbackCut = new Date().toISOString().slice(0, 10);
    return rawRows.map((r, idx) => parsePodologiaRow(r, fallbackCut, idx, colMap));
  }, [importType, rawRows, colMap]);

  const parsedEnfermeriaRows: ParsedEnfermeriaRecord[] = useMemo(() => {
    if (importType !== 'Procedimientos de Enfermería') return [];
    const fallbackCut = new Date().toISOString().slice(0, 10);
    return rawRows.map((r, idx) => parseEnfermeriaRow(r, fallbackCut, idx, colMap));
  }, [importType, rawRows, colMap]);

  const mappedGenericRows = useMemo(() => {
    if (
      importType === 'Tarjetero Cardiovascular' ||
      importType === 'Evaluación Pie Diabético' ||
      importType === 'Procedimientos de Podología' ||
      importType === 'Procedimientos de Enfermería'
    ) {
      return [];
    }
    return rawRows.map((r) => {
      const out: Record<string, any> = {};
      targetFields.forEach((tf) => {
        const srcCol = colMap[tf];
        let val = srcCol ? r[srcCol] : '';
        if (
          tf === 'sampledAt' ||
          tf === 'encounterDate' ||
          tf === 'lastDispensedAt' ||
          tf === 'prescriptionExpiresAt' ||
          tf === 'birthDate'
        ) {
          val = String(val ?? '').trim() ? parseFlexibleClinicalDate(val, '') || '' : '';
        }
        out[tf] = val;
      });
      out.__rawFields = extractAllRawFields(r);
      return out;
    });
  }, [importType, rawRows, targetFields, colMap]);

  const isGenericRowValid = (r: Record<string, any>) => {
    const hasIdentity = Boolean(
      String(r.patientId || '').trim() ||
        String(r.rutMasked || '').trim() ||
        String(r.fullName || '').trim()
    );
    if (importType === 'Laboratorio') {
      return Boolean(
        hasIdentity &&
          String(r.analyte || '').trim() &&
          !Number.isNaN(Number(r.valueNumeric)) &&
          String(r.unit || '').trim() &&
          String(r.sampledAt || '').trim()
      );
    }
    if (importType === 'Farmacia / FOFAR') {
      return Boolean(
        hasIdentity &&
          String(r.drugName || '').trim() &&
          String(r.lastDispensedAt || '').trim()
      );
    }
    if (importType === 'Atenciones longitudinales') {
      return Boolean(hasIdentity && String(r.encounterDate || '').trim() && String(r.summary || '').trim());
    }
    return hasIdentity;
  };

  const validationStats = useMemo(() => {
    if (importType === 'Tarjetero Cardiovascular') {
      const validCount = parsedTarjeteroRows.filter((r) => r.valid).length;
      const seenKeys = new Set<string>();
      let dupCount = 0;
      parsedTarjeteroRows.forEach((r) => {
        const k = r.rutBody || normalizeHeader(r.fullName);
        if (k && seenKeys.has(k)) dupCount++;
        if (k) seenKeys.add(k);
      });
      return {
        total: parsedTarjeteroRows.length,
        valid: validCount,
        duplicates: dupCount,
      };
    }
    if (importType === 'Evaluación Pie Diabético') {
      const validCount = parsedPieRows.filter((r) => r.valid).length;
      const seenKeys = new Set<string>();
      let dupCount = 0;
      parsedPieRows.forEach((r) => {
        const k = r.rutBody || normalizeHeader(r.fullName);
        if (k && seenKeys.has(k)) dupCount++;
        if (k) seenKeys.add(k);
      });
      return {
        total: parsedPieRows.length,
        valid: validCount,
        duplicates: dupCount,
      };
    }
    if (importType === 'Procedimientos de Podología') {
      const validCount = parsedPodologiaRows.filter((r) => r.valid).length;
      const seenKeys = new Set<string>();
      let dupCount = 0;
      parsedPodologiaRows.forEach((r) => {
        const k = r.rutBody || normalizeHeader(r.fullName);
        if (k && seenKeys.has(k)) dupCount++;
        if (k) seenKeys.add(k);
      });
      return {
        total: parsedPodologiaRows.length,
        valid: validCount,
        duplicates: dupCount,
      };
    }
    if (importType === 'Procedimientos de Enfermería') {
      const validCount = parsedEnfermeriaRows.filter((r) => r.valid).length;
      const seenKeys = new Set<string>();
      let dupCount = 0;
      parsedEnfermeriaRows.forEach((r) => {
        const k = r.rutBody || normalizeHeader(r.fullName);
        if (k && seenKeys.has(k)) dupCount++;
        if (k) seenKeys.add(k);
      });
      return {
        total: parsedEnfermeriaRows.length,
        valid: validCount,
        duplicates: dupCount,
      };
    }
    const seenGeneric = new Set<string>();
    let genericDupCount = 0;
    let genericValidCount = 0;
    for (const r of mappedGenericRows) {
      if (isGenericRowValid(r)) genericValidCount++;
      const key = JSON.stringify(r);
      if (seenGeneric.has(key)) genericDupCount++;
      else seenGeneric.add(key);
    }
    return {
      total: mappedGenericRows.length,
      valid: genericValidCount,
      duplicates: genericDupCount,
    };
  }, [importType, parsedTarjeteroRows, parsedPieRows, parsedPodologiaRows, parsedEnfermeriaRows, mappedGenericRows]);

  const detectedTarjeteroColumnCount = useMemo(() => {
    const normHeaders = new Set(rawHeaders.map(normalizeHeader));
    return TARJETERO_CANONICAL_HEADERS.filter((h) => normHeaders.has(normalizeHeader(h))).length;
  }, [rawHeaders]);

  const detectedPieColumnCount = useMemo(() => {
    const normHeaders = new Set(rawHeaders.map(normalizeHeader));
    return PIE_DIABETICO_CANONICAL_HEADERS.filter((h) => normHeaders.has(normalizeHeader(h))).length;
  }, [rawHeaders]);

  const detectedPodologiaColumnCount = useMemo(() => {
    const normHeaders = new Set(rawHeaders.map(normalizeHeader));
    return PODOLOGIA_CANONICAL_HEADERS.filter((h) => normHeaders.has(normalizeHeader(h))).length;
  }, [rawHeaders]);

  const detectedEnfermeriaColumnCount = useMemo(() => {
    const normHeaders = new Set(rawHeaders.map(normalizeHeader));
    return ENFERMERIA_CANONICAL_HEADERS.filter((h) => normHeaders.has(normalizeHeader(h))).length;
  }, [rawHeaders]);

  const nominalPatientIndex = useMemo(() => createNominalPatientIndex(patients), [patients]);

  const nominalMatchPreview = useMemo(() => {
    const canCreate = canImportCreatePatients(importType);
    let matchedCount = 0;
    let unmatchedCount = 0;
    const unmatchedSamples: string[] = [];

    const recordMatch = (matched: boolean, rutLabel?: string, nameLabel?: string) => {
      if (matched) {
        matchedCount++;
      } else {
        unmatchedCount++;
        if (unmatchedSamples.length < 8) {
          const label = `${String(rutLabel || '').trim() || 'Sin RUT'} · ${String(nameLabel || '').trim() || 'Sin nombre'}`;
          if (!unmatchedSamples.includes(label)) unmatchedSamples.push(label);
        }
      }
    };

    if (importType === 'Tarjetero Cardiovascular') {
      for (const r of parsedTarjeteroRows) {
        if (!r.valid) continue;
        const hit = nominalPatientIndex.find({ rutBody: r.rutBody, fullName: r.fullName });
        recordMatch(Boolean(hit), r.rutMasked, r.fullName);
      }
    } else if (importType === 'Evaluación Pie Diabético') {
      for (const r of parsedPieRows) {
        if (!r.valid) continue;
        const hit = nominalPatientIndex.find({ rutBody: r.rutBody, fullName: r.fullName });
        recordMatch(Boolean(hit), r.rutMasked, r.fullName);
      }
    } else if (importType === 'Procedimientos de Podología') {
      for (const r of parsedPodologiaRows) {
        if (!r.valid) continue;
        const hit = nominalPatientIndex.find({ rutBody: r.rutBody, fullName: r.fullName });
        recordMatch(Boolean(hit), r.rutMasked, r.fullName);
      }
    } else if (importType === 'Procedimientos de Enfermería') {
      for (const r of parsedEnfermeriaRows) {
        if (!r.valid) continue;
        const hit = nominalPatientIndex.find({ rutBody: r.rutBody, fullName: r.fullName });
        recordMatch(Boolean(hit), r.rutMasked, r.fullName);
      }
    } else {
      for (const r of mappedGenericRows) {
        const targetId = String(r.patientId || '').trim();
        const targetRutRaw = String(r.rutMasked || r.rut || targetId || '').trim();
        const targetRutBody = extractRutBody(targetRutRaw);
        const targetName = String(r.fullName || '').trim();
        if (!targetId && !targetRutBody && !targetName) continue;
        const hit = nominalPatientIndex.find({
          id: targetId,
          rutBody: targetRutBody,
          fullName: targetName,
        });
        recordMatch(Boolean(hit), targetRutRaw, targetName);
      }
    }

    return {
      canCreate,
      matchedCount,
      unmatchedCount,
      unmatchedSamples,
    };
  }, [
    importType,
    parsedTarjeteroRows,
    parsedPieRows,
    parsedPodologiaRows,
    parsedEnfermeriaRows,
    mappedGenericRows,
    nominalPatientIndex,
  ]);

  const handleExecuteImport = async () => {
    setImportError(null);
    setIsExecuting(true);
    try {
      const payloadRows =
        importType === 'Tarjetero Cardiovascular'
          ? parsedTarjeteroRows
          : importType === 'Evaluación Pie Diabético'
          ? parsedPieRows
          : importType === 'Procedimientos de Podología'
          ? parsedPodologiaRows
          : importType === 'Procedimientos de Enfermería'
          ? parsedEnfermeriaRows
          : mappedGenericRows;
      const res = await pscvApi.executeImport({
        filename,
        importType,
        rows: payloadRows,
        institutionId,
        templateName: `Mapeo ${importType} (${strategy})`,
        replaceSynthetic:
          canImportReplaceCohort(importType) && strategy === 'Reemplazar población demostrativa actual',
      });
      setLastResult(res.job);
      onImportExecuted(res.job);
      setStep(11);
    } catch (err: any) {
      setImportError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  if (mode === 'calidad') {
    const dqCounts = {
      todas: dqIssues.length,
      abiertas: dqIssues.filter((d) => d.status !== 'Resuelto').length,
      alta: dqIssues.filter((d) => d.status !== 'Resuelto' && d.severity === 'Alta').length,
      resueltas: dqIssues.filter((d) => d.status === 'Resuelto').length,
    };
    const dqQ = dqSearch.trim().toLowerCase();
    const filteredDq = dqIssues.filter((dq) => {
      if (dqFilter === 'abiertas' && dq.status === 'Resuelto') return false;
      if (dqFilter === 'alta' && (dq.status === 'Resuelto' || dq.severity !== 'Alta')) return false;
      if (dqFilter === 'resueltas' && dq.status !== 'Resuelto') return false;
      if (!dqQ) return true;
      return (
        dq.patientName.toLowerCase().includes(dqQ) ||
        dq.issueType.toLowerCase().includes(dqQ) ||
        dq.description.toLowerCase().includes(dqQ)
      );
    });
    const totalDqPages = Math.max(1, Math.ceil(filteredDq.length / dqPageSize));
    const safeDqPage = Math.min(dqPage, totalDqPages);
    const pagedDq = filteredDq.slice((safeDqPage - 1) * dqPageSize, safeDqPage * dqPageSize);

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<ClipboardCheck className="w-5 h-5" />}
          title="Centro de Calidad de Información"
          description="Validación de identificadores, duplicados, unidades faltantes, rangos y sectores · Sin corrección automática sin validación"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Abiertas / Pendientes"
            value={dqCounts.abiertas}
            tone="amber"
            icon={<AlertTriangle className="w-4 h-4" />}
            active={dqFilter === 'abiertas'}
            onClick={() => {
              setDqFilter('abiertas');
              setDqPage(1);
            }}
          />
          <SummaryStatCard
            label="Severidad Alta"
            value={dqCounts.alta}
            tone="rose"
            icon={<ShieldAlert className="w-4 h-4" />}
            active={dqFilter === 'alta'}
            onClick={() => {
              setDqFilter('alta');
              setDqPage(1);
            }}
          />
          <SummaryStatCard
            label="Resueltas / Validadas"
            value={dqCounts.resueltas}
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
            active={dqFilter === 'resueltas'}
            onClick={() => {
              setDqFilter('resueltas');
              setDqPage(1);
            }}
          />
          <SummaryStatCard
            label="Total Incidencias"
            value={dqCounts.todas}
            tone="indigo"
            icon={<Database className="w-4 h-4" />}
            active={dqFilter === 'todas'}
            onClick={() => {
              setDqFilter('todas');
              setDqPage(1);
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            value={dqFilter}
            onChange={(v) => {
              setDqFilter(v as typeof dqFilter);
              setDqPage(1);
            }}
            items={[
              { id: 'abiertas', label: 'Abiertas', count: dqCounts.abiertas, dotColorClass: 'bg-amber-500' },
              { id: 'alta', label: 'Severidad Alta', count: dqCounts.alta, dotColorClass: 'bg-rose-500' },
              { id: 'resueltas', label: 'Resueltas', count: dqCounts.resueltas, dotColorClass: 'bg-emerald-500' },
              { id: 'todas', label: 'Todas', count: dqCounts.todas },
            ]}
          />
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={dqSearch}
              onChange={(e) => {
                setDqSearch(e.target.value);
                setDqPage(1);
              }}
              placeholder="Buscar incidencia o paciente..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        {dqError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {dqError}
          </div>
        )}

        <Surface className="overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pagedDq.map((dq) => {
              const isResolved = dq.status === 'Resuelto';
              const isHigh = dq.severity === 'Alta' && !isResolved;
              return (
                <div
                  key={dq.id}
                  className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs border-l-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                    isResolved
                      ? 'border-l-emerald-500'
                      : isHigh
                      ? 'border-l-rose-500'
                      : 'border-l-amber-500'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{dq.issueType}</span>
                        <StatusIndicator
                          tone={isResolved ? 'success' : dq.severity === 'Alta' ? 'danger' : 'warning'}
                          label={`${dq.severity} · ${dq.status}`}
                        />
                      </div>
                      <div className="text-slate-700 dark:text-slate-300">
                        Paciente:{' '}
                        {dq.patientId ? (
                          <button
                            type="button"
                            onClick={() => onOpenQuickPatient(dq.patientId!)}
                            className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                          >
                            {dq.patientName}
                          </button>
                        ) : (
                          <span className="font-medium">{dq.patientName}</span>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-slate-400">{dq.description}</p>
                      <div className="text-[11px] text-slate-500">Obs: {dq.observation}</div>
                    </div>
                  </div>

                  {(roleDef.canEditClinical || roleDef.canImportData) && (
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="text"
                        placeholder="Observación / justificación..."
                        value={dqEdits[dq.id] ?? ''}
                        onChange={(e) => setDqEdits({ ...dqEdits, [dq.id]: e.target.value })}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 w-52 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          setDqError(null);
                          try {
                            const res = await pscvApi.updateDataQuality(dq.id, {
                              status: 'Resuelto',
                              observation: dqEdits[dq.id] || dq.observation,
                            });
                            onDqUpdated(res.issue);
                          } catch (err: any) {
                            setDqError(err.message);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors"
                      >
                        Validar / Resolver
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {pagedDq.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-400">
                No hay incidencias de calidad para el filtro seleccionado.
              </div>
            )}
          </div>
          {filteredDq.length > 0 && (
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <PaginationBar
                page={safeDqPage}
                totalPages={totalDqPages}
                pageSize={dqPageSize}
                totalItems={filteredDq.length}
                itemLabel="incidencias"
                onPageChange={setDqPage}
                onPageSizeChange={(n) => {
                  setDqPageSize(n);
                  setDqPage(1);
                }}
              />
            </div>
          )}
        </Surface>
      </div>
    );
  }

  const totalInserted = importJobs.reduce((acc, j) => acc + j.insertedCount, 0);
  const totalUpdated = importJobs.reduce((acc, j) => acc + j.updatedCount, 0);
  const totalIssuesJobs = importJobs.reduce((acc, j) => acc + j.errorCount + (j.omittedNotInTarjeteroCount ?? 0), 0);
  const totalJobsPages = Math.max(1, Math.ceil(importJobs.length / jobsPageSize));
  const safeJobsPage = Math.min(jobsPage, totalJobsPages);
  const pagedImportJobs = importJobs.slice((safeJobsPage - 1) * jobsPageSize, safeJobsPage * jobsPageSize);

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<UploadCloud className="w-5 h-5" />}
        title="Asistente de Importación Multi-Excel y Tarjetero"
        description="Consolida múltiples planillas por paciente (RUT/Nombre) preservando trazabilidad histórica, signos vitales, exámenes, CIE-10 y fármacos"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {roleDef.canExportNominal && (
              <button
                type="button"
                disabled={downloadingPatientsSheet || patients.length === 0}
                onClick={() => handleDownloadPatientsSheet(patientsExportScope)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 shadow-xs disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingPatientsSheet ? 'Generando planilla...' : 'Descargar Planilla Pacientes (.xlsx)'}
              </button>
            )}
            <button
              type="button"
              disabled={downloadingDemoKind !== null}
              onClick={handleDownloadAll4Demos}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/70 shadow-xs disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingDemoKind === 'ALL_4' ? 'Descargando 4 Excel...' : 'Descargar 4 Demos (.xlsx)'}
            </button>
            <button
              type="button"
              disabled={downloadingDemoKind !== null}
              onClick={() => downloadDemoTemplate(importType)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> Plantilla ({importType})
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SummaryStatCard
          label="Cargas Ejecutadas"
          value={importJobs.length}
          tone="indigo"
          icon={<FileSpreadsheet className="w-4 h-4" />}
        />
        <SummaryStatCard
          label="Registros Ingresados"
          value={totalInserted}
          tone="emerald"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <SummaryStatCard
          label="Consolidados"
          value={totalUpdated}
          tone="sky"
          icon={<Layers className="w-4 h-4" />}
        />
        <SummaryStatCard
          label="Omitidos / Errores"
          value={totalIssuesJobs}
          tone={totalIssuesJobs > 0 ? 'amber' : 'slate'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
      </div>

      {!roleDef.canImportData ? (
        <Surface className="p-6 text-xs text-amber-700 dark:text-amber-400">
          Su rol actual ({roleDef.name}) no tiene permisos para ejecutar importaciones masivas.
        </Surface>
      ) : (
        <Surface className="p-5 space-y-4 text-xs">
          {/* Progress Steps Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-slate-200 dark:border-slate-800">
            {[
              '1. Archivo',
              '2. Hoja',
              '3. Encabezados',
              '4. Mapeo',
              '5. Vista previa',
              '6. Validación',
              '7. Duplicados',
              '8. Errores',
              '9. Estrategia',
              '10. Ejecutar',
              '11. Informe',
            ].map((lbl, idx) => {
              const sNum = idx + 1;
              return (
                <button
                  key={lbl}
                  type="button"
                  disabled={sNum > step && step < 11}
                  onClick={() => sNum <= step && setStep(sNum)}
                  className={`px-2.5 py-1 rounded-lg whitespace-nowrap text-[11px] font-medium transition-colors ${
                    step === sNum
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : sNum < step
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          {importError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
              {importError}
            </div>
          )}

          {step === 1 && (
            <div className="py-7 px-4 flex flex-col items-center justify-center border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-slate-50/60 dark:bg-slate-950/40 text-center">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                Paso 1: Subir Excel Tarjetero Cardiovascular u otra planilla (.xlsx / .xls / .csv)
              </div>
              <p className="text-slate-500 mt-1 mb-4 max-w-xl">
                El sistema detecta automáticamente el formato <strong>Tarjetero Cardiovascular (SISMAULE)</strong> (RUT + Nombre, fechas compactas como <code className="font-mono">1122026</code> / <code className="font-mono">32026</code>, PA, HbA1c, LDL, VFGe, RAC, ECICEP, HEARTS, Fondo de Ojo, CIE-10 y fármacos) y consolida pacientes entre múltiples archivos.
              </p>
              <div className="flex items-center gap-2 mb-4 flex-wrap justify-center">
                {(
                  [
                    'Tarjetero Cardiovascular',
                    'Evaluación Pie Diabético',
                    'Procedimientos de Podología',
                    'Procedimientos de Enfermería',
                    'Farmacia / FOFAR',
                    'Laboratorio',
                    'Atenciones longitudinales',
                    'Pacientes',
                  ] as const
                ).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => selectImportType(t)}
                    className={`px-3.5 py-1.5 rounded-xl border font-medium transition-colors ${
                      importType === t
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div
                className={`mb-4 max-w-2xl px-3.5 py-2.5 rounded-xl border text-left text-[11px] flex items-start gap-2 ${
                  canImportCreatePatients(importType)
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {canImportCreatePatients(importType) ? (
                    <>
                      <strong>Única fuente autorizada de ingreso bajo control:</strong>{' '}
                      <strong>Tarjetero Cardiovascular</strong> es el único archivo que puede crear pacientes nuevos
                      bajo control en el sistema.
                    </>
                  ) : (
                    <>
                      <strong>Regla nominal estricta ({importType}):</strong> esta importación{' '}
                      <strong>NO crea pacientes nuevos</strong> ni considera bajo control a personas que no hayan sido
                      subidas previamente en <strong>Tarjetero Cardiovascular</strong>. Los registros sin coincidencia en
                      el Tarjetero serán omitidos automáticamente.
                    </>
                  )}
                </span>
              </div>
              <input
                type="file"
                accept=".xlsx,.csv"
                onChange={handleFileChange}
                className="text-xs file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:bg-indigo-600 file:text-white file:text-xs file:font-medium hover:file:bg-indigo-700 cursor-pointer"
              />

              {/* Planilla de Pacientes para Completar Datos (Sector, Fecha Nacimiento, Teléfono, Dirección) */}
              <div className="mt-5 w-full rounded-2xl border border-emerald-200/90 dark:border-emerald-900/70 bg-white dark:bg-slate-900 p-4 text-left space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Planilla de Pacientes para Completar Datos (Sector, Fecha de Nacimiento, Teléfono)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Descarga la nómina actual con las columnas listas para solicitar a SOME o equipos de sector que completen los campos vacíos. Al volver a subir el mismo archivo en <strong>Pacientes</strong>, solo se actualizan los campos completados sin borrar información existente.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label="Alcance de la planilla de pacientes a descargar"
                      value={patientsExportScope}
                      onChange={(e) => setPatientsExportScope(e.target.value as 'missing' | 'active' | 'all')}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
                    >
                      <option value="missing">
                        Solo con datos faltantes ({patientMissingStats.missingActiveCount})
                      </option>
                      <option value="active">
                        Todos los activos bajo control ({patientMissingStats.activeCount})
                      </option>
                      <option value="all">
                        Todos los registros ({patientMissingStats.allCount})
                      </option>
                    </select>
                    <button
                      type="button"
                      disabled={
                        downloadingPatientsSheet ||
                        !roleDef.canExportNominal ||
                        (patientsExportScope === 'missing'
                          ? patientMissingStats.missingActiveCount === 0
                          : patientsExportScope === 'active'
                          ? patientMissingStats.activeCount === 0
                          : patientMissingStats.allCount === 0)
                      }
                      onClick={() => handleDownloadPatientsSheet(patientsExportScope)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium disabled:opacity-50 shadow-xs whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {downloadingPatientsSheet ? 'Generando Excel...' : 'Descargar Planilla Pacientes (.xlsx)'}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
                    <span>
                      Sin sector: <strong className="text-slate-900 dark:text-slate-100">{patientMissingStats.missingSectorCount}</strong>
                    </span>
                    <span>
                      Sin fecha nac. exacta: <strong className="text-slate-900 dark:text-slate-100">{patientMissingStats.missingBirthCount}</strong>
                    </span>
                    <span>
                      Sin teléfono: <strong className="text-slate-900 dark:text-slate-100">{patientMissingStats.missingPhoneCount}</strong>
                    </span>
                  </div>
                  {!roleDef.canExportNominal && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Requiere permiso de exportación nominal para descargar la nómina.
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-5 w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      Centro de Datos Demo — 4 Planillas Oficiales SISMAULE ({totalDemoSismauleRows} filas totales)
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Revisa todas las filas y columnas de cada planilla antes de importar, descarga los Excel reales (.xlsx) para probar la carga manual o ejecuta la secuencia completa de 4 importaciones en un clic.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDemoExplorer((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium text-slate-800 dark:text-slate-100"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-600" />
                      {showDemoExplorer ? 'Ocultar explorador de filas' : 'Ver todas las filas demo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadDemoIntoWizard(importType)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-800 dark:text-slate-100"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
                      Probar en Asistente ({importType})
                    </button>
                    <button
                      type="button"
                      disabled={isRunningDemoSuite}
                      onClick={handleRunFullSismauleDemoSuite}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50 shadow-xs"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {isRunningDemoSuite
                        ? 'Ejecutando secuencia SISMAULE...'
                        : `Ejecutar Demo Completa (4 planillas · ${totalDemoSismauleRows} filas)`}
                    </button>
                  </div>
                </div>

                {/* 4 SISMAULE Demo Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                  {SISMAULE_DEMO_SEQUENCE.map((kind, idx) => {
                    const meta = DEMO_DATASET_META[kind];
                    const isFocused = activeDemoExplorerKind === kind && showDemoExplorer;
                    return (
                      <div
                        key={kind}
                        className={`p-3 rounded-2xl border flex flex-col justify-between gap-2.5 transition-all ${
                          isFocused
                            ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 ring-1 ring-indigo-500/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-indigo-700 dark:text-indigo-300">
                              {meta.remCode} · Cód. {meta.prestacionCode}
                            </span>
                            <span className="text-[10px] font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                              {meta.rows.length} filas
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {kind}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                            {meta.summary}
                          </p>
                          <ul className="space-y-0.5 pt-0.5">
                            {meta.highlights.map((h) => (
                              <li key={h} className="text-[10px] text-slate-500 dark:text-slate-400 flex items-start gap-1">
                                <span className="text-indigo-500 font-bold">•</span>
                                <span>{h}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDemoExplorerKind(kind);
                              setShowDemoExplorer(true);
                              selectImportType(kind);
                            }}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                              isFocused
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            Ver {meta.rows.length} filas
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadDemoIntoWizard(kind)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium"
                            title="Abrir en pasos 2–11 del Asistente"
                          >
                            <Play className="w-3 h-3 text-indigo-600" />
                            Asistente
                          </button>
                          <button
                            type="button"
                            disabled={downloadingDemoKind !== null}
                            onClick={() => downloadDemoTemplate(kind)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium disabled:opacity-50"
                            title={`Descargar ${meta.filename}`}
                          >
                            <Download className="w-3 h-3 text-emerald-600" />
                            .xlsx
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={demoSuiteReplaceCohort}
                    onChange={(e) => setDemoSuiteReplaceCohort(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Al ejecutar la Demo Completa (4 planillas), reemplazar la población demostrativa actual para ver exclusivamente estos{' '}
                    <strong>{DEMO_DATASET_META['Tarjetero Cardiovascular'].expectedUniquePatients} pacientes</strong> del Tarjetero Demo y sus cruces con Pie Diabético, Podología y Enfermería.
                  </span>
                </label>

                {/* Full-row Interactive Explorer for the 4 SISMAULE Demo Datasets */}
                {showDemoExplorer && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <SegmentedTabs
                        value={activeDemoExplorerKind}
                        onChange={(v) => {
                          setActiveDemoExplorerKind(v);
                          selectImportType(v);
                        }}
                        items={SISMAULE_DEMO_SEQUENCE.map((kind, idx) => ({
                          id: kind,
                          label: `${idx + 1}. ${kind
                            .replace('Tarjetero Cardiovascular', 'Tarjetero')
                            .replace('Evaluación Pie Diabético', 'Pie Diabético')
                            .replace('Procedimientos de Podología', 'Podología')
                            .replace('Procedimientos de Enfermería', 'Enfermería')}`,
                          count: DEMO_DATASET_META[kind].rows.length,
                          dotColorClass:
                            kind === 'Tarjetero Cardiovascular'
                              ? 'bg-indigo-500'
                              : kind === 'Evaluación Pie Diabético'
                              ? 'bg-amber-500'
                              : kind === 'Procedimientos de Podología'
                              ? 'bg-sky-500'
                              : 'bg-emerald-500',
                        }))}
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={downloadingDemoKind !== null}
                          onClick={() => downloadDemoTemplate(activeDemoExplorerKind)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-600" />
                          Descargar {DEMO_DATASET_META[activeDemoExplorerKind].filename}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadDemoIntoWizard(activeDemoExplorerKind)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium shadow-xs"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Cargar en Asistente paso a paso
                        </button>
                      </div>
                    </div>

                    <ImportRowsInspector
                      key={activeDemoExplorerKind}
                      importType={activeDemoExplorerKind}
                      rawRows={DEMO_DATASET_META[activeDemoExplorerKind].rows}
                      patients={patients}
                      demoTarjeteroRutBodies={demoTarjeteroRutBodies}
                      contextLabel={`Explorando las ${DEMO_DATASET_META[activeDemoExplorerKind].rows.length} filas completas de "${activeDemoExplorerKind}" (${DEMO_DATASET_META[activeDemoExplorerKind].remCode}).`}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {step >= 2 && step <= 3 && (
            <div className="space-y-3">
              {autoDetectedTarjetero && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-rose-900 dark:text-rose-200">
                  <Sparkles className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    <strong>Formato Tarjetero Cardiovascular detectado automáticamente</strong> ({detectedTarjeteroColumnCount} columnas clínicas reconocidas de SISMAULE/MINSAL).
                  </span>
                </div>
              )}
              {autoDetectedPie && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-rose-900 dark:text-rose-200">
                  <Sparkles className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    <strong>Formato Evaluación Pie Diabético (SISMAULE / Prestación 37504) detectado automáticamente</strong> ({detectedPieColumnCount} columnas clínicas reconocidas). Solo consolidará pacientes previamente cargados en Tarjetero Cardiovascular.
                  </span>
                </div>
              )}
              {autoDetectedPodologia && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-rose-900 dark:text-rose-200">
                  <Sparkles className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    <strong>Formato Procedimientos de Podología (SISMAULE / Prestación 39028 · REM 315) detectado automáticamente</strong> ({detectedPodologiaColumnCount} columnas clínicas reconocidas). Solo actualizará atenciones podológicas de pacientes ya cargados en Tarjetero Cardiovascular.
                  </span>
                </div>
              )}
              {autoDetectedEnfermeria && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-rose-900 dark:text-rose-200">
                  <Sparkles className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    <strong>Formato Procedimientos de Enfermería / Generales (SISMAULE / Prestación 38320 · REM 315) detectado automáticamente</strong> ({detectedEnfermeriaColumnCount} columnas clínicas reconocidas). Solo actualizará procedimientos, ECG y curaciones de pacientes ya cargados en Tarjetero Cardiovascular.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>Archivo:</strong> {filename} · <span className="font-mono tabular-nums">{rawRows.length}</span> filas · Tipo activo:{' '}
                  <strong>{importType}</strong>
                </div>
                <select
                  aria-label="Cambiar tipo de planilla"
                  value={importType}
                  onChange={(e) => {
                    const nextKind = e.target.value as ImportKind;
                    selectImportType(nextKind);
                    applyAutoMapping(rawHeaders, nextKind);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Tarjetero Cardiovascular">Tarjetero Cardiovascular</option>
                  <option value="Evaluación Pie Diabético">Evaluación Pie Diabético</option>
                  <option value="Procedimientos de Podología">Procedimientos de Podología</option>
                  <option value="Procedimientos de Enfermería">Procedimientos de Enfermería</option>
                  <option value="Farmacia / FOFAR">Farmacia / FOFAR</option>
                  <option value="Laboratorio">Laboratorio</option>
                  <option value="Atenciones longitudinales">Atenciones longitudinales</option>
                  <option value="Pacientes">Pacientes</option>
                </select>
              </div>

              <label className="block space-y-1 max-w-xs">
                <span>Paso 2 — Hoja detectada</span>
                <select
                  value={selectedSheet}
                  onChange={(e) => {
                    setSelectedSheet(e.target.value);
                    loadSheet(sheetsDataMap, e.target.value);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-28 overflow-y-auto">
                <strong>Paso 3 — Encabezados detectados ({rawHeaders.length}):</strong>{' '}
                <span className="text-slate-600 dark:text-slate-400">{rawHeaders.join(' · ')}</span>
              </div>

              {(autoDetectedTarjetero || autoDetectedPie || autoDetectedPodologia || autoDetectedEnfermeria) &&
                validationStats.valid > 0 && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-emerald-950 dark:text-emerald-200">
                          Modo Rápido — Planilla SISMAULE lista para importar directamente
                        </div>
                        <div className="text-[11px] text-emerald-900/80 dark:text-emerald-300 mt-0.5 font-mono tabular-nums">
                          {validationStats.valid} filas válidas · {nominalMatchPreview.matchedCount} coincidentes
                          {nominalMatchPreview.canCreate
                            ? ` · ${nominalMatchPreview.unmatchedCount} nuevos pacientes`
                            : ` · ${nominalMatchPreview.unmatchedCount} omitidos (no en Tarjetero)`}
                          {validationStats.duplicates > 0 ? ` · ${validationStats.duplicates} repetidos` : ''}
                        </div>
                      </div>
                      {canImportReplaceCohort(importType) && (
                        <select
                          aria-label="Estrategia de carga rápida"
                          value={strategy}
                          onChange={(e) =>
                            setStrategy(
                              e.target.value as
                                | 'Conservar histórico y consolidar por paciente (Multi-Excel)'
                                | 'Reemplazar población demostrativa actual'
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-950 text-[11px]"
                        >
                          <option value="Conservar histórico y consolidar por paciente (Multi-Excel)">
                            Conservar histórico y consolidar por paciente (Multi-Excel)
                          </option>
                          <option value="Reemplazar población demostrativa actual">
                            Reemplazar población demostrativa actual
                          </option>
                        </select>
                      )}
                    </div>

                    {importError && (
                      <div className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">{importError}</div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isExecuting}
                        onClick={handleExecuteImport}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium shadow-xs transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {isExecuting ? 'Importando planilla...' : 'Ejecutar Importación Directa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(4)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        Revisar paso a paso (Avanzado)
                      </button>
                    </div>
                  </div>
                )}

              {!(autoDetectedTarjetero || autoDetectedPie || autoDetectedPodologia || autoDetectedEnfermeria) && (
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-xs transition-colors"
                >
                  Continuar a Mapeo de Columnas
                </button>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold">
                  Paso 4:{' '}
                  {importType === 'Tarjetero Cardiovascular'
                    ? 'Verificación de Auto-Mapeo Tarjetero Cardiovascular'
                    : importType === 'Evaluación Pie Diabético'
                    ? 'Verificación de Auto-Mapeo Evaluación Pie Diabético'
                    : importType === 'Procedimientos de Podología'
                    ? 'Verificación de Auto-Mapeo Procedimientos de Podología'
                    : importType === 'Procedimientos de Enfermería'
                    ? 'Verificación de Auto-Mapeo Procedimientos de Enfermería'
                    : 'Mapear columnas del archivo a campos del modelo'}
                </div>
                {(importType === 'Tarjetero Cardiovascular' ||
                  importType === 'Evaluación Pie Diabético' ||
                  importType === 'Procedimientos de Podología' ||
                  importType === 'Procedimientos de Enfermería') && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                    <Layers className="w-3.5 h-3.5" />
                    {importType === 'Evaluación Pie Diabético'
                      ? 'Riesgo de ulceración, sensibilidad, deformidad, pulsos, ECICEP y periodicidad se extraen automáticamente'
                      : importType === 'Procedimientos de Podología'
                      ? 'Modalidad (Domicilio/Establecimiento), paciente diabético y procedimientos podológicos se extraen automáticamente'
                      : importType === 'Procedimientos de Enfermería'
                      ? 'Curaciones complejas, ECG, administración de medicamentos, muestras, rol funcionario y modalidad se extraen automáticamente'
                      : 'Diagnósticos, fármacos y fechas adicionales se extraen automáticamente'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {importType === 'Tarjetero Cardiovascular' ||
                importType === 'Evaluación Pie Diabético' ||
                importType === 'Procedimientos de Podología' ||
                importType === 'Procedimientos de Enfermería'
                  ? (importType === 'Tarjetero Cardiovascular'
                      ? TARJETERO_CORE_OVERRIDES
                      : importType === 'Evaluación Pie Diabético'
                      ? PIE_DIABETICO_CORE_OVERRIDES
                      : importType === 'Procedimientos de Podología'
                      ? PODOLOGIA_CORE_OVERRIDES
                      : ENFERMERIA_CORE_OVERRIDES
                    ).map((def) => (
                      <label
                        key={def.key}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50"
                      >
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{def.label}</span>
                        <select
                          value={colMap[def.key] || ''}
                          onChange={(e) => setColMap({ ...colMap, [def.key]: e.target.value })}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-w-[160px]"
                        >
                          <option value="">-- Auto / Vacío --</option>
                          {rawHeaders.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))
                  : targetFields.map((tf) => (
                      <label
                        key={tf}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800"
                      >
                        <span className={importType === 'Pacientes' ? 'font-medium text-slate-700 dark:text-slate-300 truncate' : 'font-mono'}>
                          {importType === 'Pacientes' ? PACIENTES_FIELD_LABEL_MAP[tf] ?? tf : tf}
                        </span>
                        <select
                          value={colMap[tf] || ''}
                          onChange={(e) => setColMap({ ...colMap, [tf]: e.target.value })}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-w-[160px]"
                        >
                          <option value="">-- Sin asignar --</option>
                          {rawHeaders.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
              </div>

              <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-rose-900 dark:text-rose-200">
                    Captura Integral de Columnas del Excel ({rawHeaders.length} / {rawHeaders.length} columnas preservadas)
                  </span>
                  <span className="text-[11px] text-rose-700 dark:text-rose-300">
                    Ninguna columna se descarta: todas se guardan en la ficha integral del paciente y en el respaldo del control.
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pt-1">
                  {rawHeaders.map((hdr) => {
                    const isCanonical =
                      importType === 'Tarjetero Cardiovascular'
                        ? TARJETERO_CANONICAL_HEADERS.some((c) => normalizeHeader(c) === normalizeHeader(hdr))
                        : importType === 'Evaluación Pie Diabético'
                        ? PIE_DIABETICO_CANONICAL_HEADERS.some((c) => normalizeHeader(c) === normalizeHeader(hdr))
                        : importType === 'Procedimientos de Podología'
                        ? PODOLOGIA_CANONICAL_HEADERS.some((c) => normalizeHeader(c) === normalizeHeader(hdr))
                        : importType === 'Procedimientos de Enfermería'
                        ? ENFERMERIA_CANONICAL_HEADERS.some((c) => normalizeHeader(c) === normalizeHeader(hdr))
                        : Object.values(colMap).includes(hdr);
                    return (
                      <span
                        key={hdr}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] border ${
                          isCanonical
                            ? 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                            : 'bg-slate-50 dark:bg-slate-900/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="font-semibold">{isCanonical ? '✓' : '+'}</span>
                        <span>{hdr}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setStep(5)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-xs transition-colors"
              >
                Previsualizar y Validar Todas las Filas (Pasos 5–8)
              </button>
            </div>
          )}

          {step >= 5 && step <= 9 && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Filas detectadas</div>
                  <div className="text-lg font-mono font-semibold tabular-nums">{validationStats.total}</div>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                  <div className="text-indigo-700 dark:text-indigo-300">Válidas ({importType})</div>
                  <div className="text-lg font-mono font-semibold tabular-nums">{validationStats.valid}</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                  <div className="text-rose-700 dark:text-rose-300">Sin identificador válido</div>
                  <div className="text-lg font-mono font-semibold tabular-nums">
                    {validationStats.total - validationStats.valid}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <div className="text-amber-700 dark:text-amber-300">Mismo paciente en archivo</div>
                  <div className="text-lg font-mono font-semibold tabular-nums">{validationStats.duplicates}</div>
                </div>
              </div>

              {!nominalMatchPreview.canCreate && (
                <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>
                      Control nominal: solo se actualizarán pacientes ya ingresados en Tarjetero Cardiovascular
                    </span>
                  </div>
                  <div className="text-[11px]">
                    En la cohorte visible actual: <strong className="font-mono">{nominalMatchPreview.matchedCount}</strong>{' '}
                    fila(s) coinciden con pacientes del Tarjetero y{' '}
                    <strong className="font-mono">{nominalMatchPreview.unmatchedCount}</strong> no figuran en esta vista
                    (al ejecutar en servidor, todo paciente que no exista previamente en el Tarjetero Cardiovascular será{' '}
                    <strong>omitido y nunca ingresado bajo control</strong>).
                  </div>
                  {nominalMatchPreview.unmatchedSamples.length > 0 && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300">
                      Muestra sin coincidencia actual: {nominalMatchPreview.unmatchedSamples.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              {isSismauleDemoKind(importType) ? (
                <ImportRowsInspector
                  importType={importType}
                  rawRows={rawRows}
                  parsedTarjetero={parsedTarjeteroRows}
                  parsedPie={parsedPieRows}
                  parsedPodologia={parsedPodologiaRows}
                  parsedEnfermeria={parsedEnfermeriaRows}
                  patients={patients}
                  contextLabel={`Mostrando todas las ${rawRows.length} filas del archivo "${filename}".`}
                />
              ) : (
                <div className="overflow-hidden border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
                  <div className="overflow-x-auto max-h-[420px]">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[10px] uppercase tracking-wider text-slate-500">
                          <th className="py-2 px-2.5 font-semibold">#</th>
                          <th className="py-2 px-2.5 font-semibold">Estado</th>
                          {targetFields.map((tf) => (
                            <th key={tf} className="py-2 px-2.5 font-mono font-semibold whitespace-nowrap">
                              {tf}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {mappedGenericRows
                          .slice(
                            (Math.min(
                              genericPreviewPage,
                              Math.max(1, Math.ceil(mappedGenericRows.length / genericPreviewPageSize))
                            ) -
                              1) *
                              genericPreviewPageSize,
                            Math.min(
                              genericPreviewPage,
                              Math.max(1, Math.ceil(mappedGenericRows.length / genericPreviewPageSize))
                            ) * genericPreviewPageSize
                          )
                          .map((r, i) => {
                            const absIdx =
                              (Math.min(
                                genericPreviewPage,
                                Math.max(1, Math.ceil(mappedGenericRows.length / genericPreviewPageSize))
                              ) -
                                1) *
                                genericPreviewPageSize +
                              i;
                            const validRow = isGenericRowValid(r);
                            const targetId = String(r.patientId || '').trim();
                            const targetRutRaw = String(r.rutMasked || r.rut || targetId || '').trim();
                            const targetRutBody = extractRutBody(targetRutRaw);
                            const targetName = String(r.fullName || '').trim();
                            const matched = Boolean(
                              nominalPatientIndex.find({
                                id: targetId,
                                rutBody: targetRutBody,
                                fullName: targetName,
                              })
                            );
                            return (
                              <tr
                                key={absIdx}
                                className={`border-l-4 ${
                                  !validRow
                                    ? 'border-l-rose-500 bg-rose-50/30 dark:bg-rose-950/15'
                                    : matched
                                    ? 'border-l-emerald-500'
                                    : 'border-l-amber-400 bg-amber-50/20 dark:bg-amber-950/10'
                                }`}
                              >
                                <td className="py-2 px-2.5 font-mono text-slate-500">#{absIdx + 1}</td>
                                <td className="py-2 px-2.5 whitespace-nowrap">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                                      !validRow
                                        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                                        : matched
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                        : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                    }`}
                                  >
                                    {!validRow
                                      ? 'Inválida'
                                      : matched
                                      ? 'En Tarjetero'
                                      : 'Omitida (no en Tarjetero)'}
                                  </span>
                                </td>
                                {targetFields.map((tf) => (
                                  <td key={tf} className="py-2 px-2.5 whitespace-nowrap">
                                    {String(r[tf] ?? '') || '—'}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  {mappedGenericRows.length > 0 && (
                    <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                      <PaginationBar
                        page={Math.min(
                          genericPreviewPage,
                          Math.max(1, Math.ceil(mappedGenericRows.length / genericPreviewPageSize))
                        )}
                        totalPages={Math.max(1, Math.ceil(mappedGenericRows.length / genericPreviewPageSize))}
                        pageSize={genericPreviewPageSize}
                        totalItems={mappedGenericRows.length}
                        itemLabel="filas"
                        pageSizeOptions={[10, 25, 50, 100]}
                        onPageChange={setGenericPreviewPage}
                        onPageSizeChange={(n) => {
                          setGenericPreviewPageSize(n);
                          setGenericPreviewPage(1);
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              <label className="block space-y-1 max-w-lg">
                <span className="font-semibold">Paso 9: Estrategia de consolidación Multi-Excel</span>
                <select
                  value={
                    canImportReplaceCohort(importType)
                      ? strategy
                      : 'Conservar histórico y consolidar por paciente (Multi-Excel)'
                  }
                  onChange={(e) => setStrategy(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Conservar histórico y consolidar por paciente (Multi-Excel)">
                    Conservar histórico y consolidar por paciente (Multi-Excel)
                  </option>
                  {canImportReplaceCohort(importType) && (
                    <option value="Reemplazar población demostrativa actual">
                      Reemplazar población demostrativa actual con este Tarjetero
                    </option>
                  )}
                </select>
              </label>

              <button
                type="button"
                disabled={validationStats.total === 0 || isExecuting}
                onClick={handleExecuteImport}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors"
              >
                {isExecuting ? 'Procesando e recalculando reglas...' : 'Paso 10: Ejecutar Importación Autorizada'}
              </button>
            </div>
          )}

          {step === 11 && lastResult && (
            <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-indigo-800 dark:text-indigo-300">
                <CheckCircle2 className="w-4 h-4" />
                {demoSuiteResults.length > 1
                  ? `Paso 11: Demo Integral Completada (${demoSuiteResults.length} planillas SISMAULE consolidadas)`
                  : `Paso 11: Informe de Consolidación (${lastResult.status})`}
              </div>

              {demoSuiteResults.length > 1 ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {demoSuiteResults.map((job, idx) => (
                      <div
                        key={job.id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/70 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {idx + 1}. {job.importType}
                          </span>
                          <StatusIndicator
                            tone={(job.omittedNotInTarjeteroCount ?? 0) > 0 || job.errorCount > 0 ? 'warning' : 'success'}
                            label={job.status}
                          />
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          Nuevos: <strong className="font-mono">{job.insertedCount}</strong> · Consolidados:{' '}
                          <strong className="font-mono">{job.updatedCount}</strong> · Omitidos (no en Tarjetero):{' '}
                          <strong className="font-mono">{job.omittedNotInTarjeteroCount ?? 0}</strong>
                        </div>
                        {job.omittedNotInTarjeteroSamples && job.omittedNotInTarjeteroSamples.length > 0 && (
                          <div className="text-[10px] text-amber-800 dark:text-amber-300">
                            Omitido: {job.omittedNotInTarjeteroSamples.join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    Archivo: <strong>{lastResult.filename}</strong> · Pacientes/registros nuevos:{' '}
                    <strong className="font-mono">{lastResult.insertedCount}</strong> · Consolidados/actualizados:{' '}
                    <strong className="font-mono">{lastResult.updatedCount}</strong> · Omitidos (no en Tarjetero):{' '}
                    <strong className="font-mono">{lastResult.omittedNotInTarjeteroCount ?? 0}</strong> · Errores de fila:{' '}
                    <strong className="font-mono">{lastResult.errorCount}</strong>
                  </div>
                  {lastResult.ruleNote && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
                      <div className="font-medium">{lastResult.ruleNote}</div>
                      {lastResult.omittedNotInTarjeteroSamples && lastResult.omittedNotInTarjeteroSamples.length > 0 && (
                        <div>
                          Muestra omitida: {lastResult.omittedNotInTarjeteroSamples.join(' · ')}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                Los indicadores del Dashboard, matriz renal KDIGO, necesidades prioritarias y nómina de pacientes ya fueron recalculados con estos registros. Puedes subir un segundo Excel ahora para seguir enriqueciendo a los mismos pacientes.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDemoSuiteResults([]);
                  setStep(1);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-medium"
              >
                Volver a Importaciones (Multi-Excel / Demo)
              </button>
            </div>
          )}
        </Surface>
      )}

      <Surface className="overflow-hidden text-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <FileSpreadsheet className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            Historial de Cargas e Importaciones
          </h3>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">{importJobs.length} cargas</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50/70 dark:bg-slate-950/60">
                <th className="py-2.5 px-4 font-semibold">Archivo / Tipo</th>
                <th className="py-2.5 px-3 font-semibold">Fecha</th>
                <th className="py-2.5 px-3 font-semibold">Ejecutado por</th>
                <th className="py-2.5 px-3 font-semibold">Resultado</th>
                <th className="py-2.5 px-4 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pagedImportJobs.map((j) => {
                const hasWarnings = j.errorCount > 0 || (j.omittedNotInTarjeteroCount ?? 0) > 0;
                return (
                  <tr
                    key={j.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors border-l-4 ${
                      hasWarnings ? 'border-l-amber-500' : 'border-l-emerald-500'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{j.filename}</div>
                      <div className="text-[11px] text-slate-500">{j.importType}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                      {j.executedAt.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{j.executedBy}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-400">+{j.insertedCount}</span> ·{' '}
                      <span className="text-sky-700 dark:text-sky-400">{j.updatedCount} act.</span>
                      {(j.omittedNotInTarjeteroCount ?? 0) > 0 && (
                        <span className="text-amber-700 dark:text-amber-400">
                          {' '}· {j.omittedNotInTarjeteroCount} omit.
                        </span>
                      )}
                      {j.errorCount > 0 && <span className="text-rose-600"> · {j.errorCount} err.</span>}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusIndicator tone={hasWarnings ? 'warning' : 'success'} label={j.status} />
                    </td>
                  </tr>
                );
              })}
              {pagedImportJobs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No existen cargas registradas aún.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {importJobs.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
            <PaginationBar
              page={safeJobsPage}
              totalPages={totalJobsPages}
              pageSize={jobsPageSize}
              totalItems={importJobs.length}
              itemLabel="cargas"
              onPageChange={setJobsPage}
              onPageSizeChange={(n) => {
                setJobsPageSize(n);
                setJobsPage(1);
              }}
            />
          </div>
        )}
      </Surface>
    </div>
  );
}

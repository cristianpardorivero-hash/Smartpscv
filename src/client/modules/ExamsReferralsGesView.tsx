import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FlaskConical,
  Footprints,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import {
  computeExamValidity,
  computeNonHdlCholesterol,
  evaluateLabClinicalStatus,
  getLatestLab,
} from '../../shared/rulesEngine';
import { AnalyteType, Patient, Referral, RoleDefinition } from '../../shared/types';
import { matchesRutSearch } from '../../shared/rut';
import { pscvApi } from '../api';
import {
  EmptyState,
  ModuleHeader,
  PaginationBar,
  SectionHeader,
  SegmentedTabs,
  SideDrawer,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

const REFERRAL_STATUSES: Referral['status'][] = [
  'Solicitada',
  'En lista de espera',
  'Agendada',
  'Atendida',
  'Contrarreferida',
];

type ExamValidityTab = 'ALL' | 'Vencido' | 'Sin registro' | 'Próximo a vencer' | 'Vigente';
type ExamSortKey = 'priority' | 'dateAsc' | 'valueDesc' | 'name';

const ANALYTE_META: Record<AnalyteType, { label: string; defaultUnit: string }> = {
  HbA1c: { label: 'HbA1c (6m DM2 desc. / 12m)', defaultUnit: '%' },
  LDL: { label: 'Colesterol LDL', defaultUnit: 'mg/dL' },
  NoHDL: { label: 'Colesterol No-HDL (ColTotal − HDL)', defaultUnit: 'mg/dL' },
  ColesterolTotal: { label: 'Colesterol Total', defaultUnit: 'mg/dL' },
  HDL: { label: 'Colesterol HDL', defaultUnit: 'mg/dL' },
  Trigliceridos: { label: 'Triglicéridos', defaultUnit: 'mg/dL' },
  VFGe: { label: 'VFGe (Función Renal)', defaultUnit: 'mL/min/1.73m²' },
  RAC: { label: 'RAC (Albuminuria)', defaultUnit: 'mg/g' },
  Creatinina: { label: 'Creatinina', defaultUnit: 'mg/dL' },
  Glicemia: { label: 'Glicemia Ayunas', defaultUnit: 'mg/dL' },
  GlicemiaPostprandial: { label: 'Glicemia Postprandial', defaultUnit: 'mg/dL' },
  Albumina: { label: 'Albúmina Sérica', defaultUnit: 'g/dL' },
  Potasio: { label: 'Potasio', defaultUnit: 'mEq/L' },
};

const CORE_PANEL_ANALYTES: AnalyteType[] = [
  'HbA1c',
  'LDL',
  'ColesterolTotal',
  'HDL',
  'Trigliceridos',
  'VFGe',
  'RAC',
  'Creatinina',
  'Glicemia',
  'GlicemiaPostprandial',
  'Albumina',
];
const ENTRY_ANALYTES: AnalyteType[] = CORE_PANEL_ANALYTES.concat(['Potasio']);
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatShortDateEs(isoDate: string | null | undefined): string {
  if (!isoDate) return '--';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return clean;
  return `${parts[2]}-${MONTHS_ES[monthIdx]}-${parts[0]}`;
}

function formatAgeFromCutDate(sampledAt: string | undefined, cutDate: string): string {
  if (!sampledAt) return 'Sin toma registrada';
  const t = new Date(`${sampledAt.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${cutDate.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(t) || Number.isNaN(ref)) return sampledAt;
  const days = Math.max(0, Math.round((ref - t) / 86_400_000));
  if (days < 30) return `hace ${days} d`;
  const months = Math.round(days / 30);
  return `hace ${months} ${months === 1 ? 'mes' : 'meses'}`;
}

function parseDecimalFilter(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

const ANALYTE_RANGE_HINTS: Partial<Record<AnalyteType, { min: string; max: string }>> = {
  HbA1c: { min: 'Ej: 7', max: 'Ej: 7,5' },
  LDL: { min: 'Ej: 70', max: 'Ej: 130' },
  NoHDL: { min: 'Ej: 100', max: 'Ej: 160' },
  ColesterolTotal: { min: 'Ej: 150', max: 'Ej: 240' },
  HDL: { min: 'Ej: 35', max: 'Ej: 60' },
  Trigliceridos: { min: 'Ej: 150', max: 'Ej: 300' },
  VFGe: { min: 'Ej: 30', max: 'Ej: 59' },
  RAC: { min: 'Ej: 30', max: 'Ej: 300' },
  Creatinina: { min: 'Ej: 0,8', max: 'Ej: 1,5' },
  Glicemia: { min: 'Ej: 100', max: 'Ej: 125' },
  GlicemiaPostprandial: { min: 'Ej: 140', max: 'Ej: 200' },
};

export function ExamsReferralsGesView({
  mode,
  patients,
  cutDate,
  roleDef,
  onUpdated,
  onOpenQuickPatient,
}: {
  mode: 'examenes' | 'derivaciones' | 'ges';
  patients: Patient[];
  cutDate: string;
  roleDef: RoleDefinition;
  onUpdated: () => void;
  onOpenQuickPatient: (patientId: string) => void;
}) {
  const [selectedAnalyte, setSelectedAnalyte] = useState<AnalyteType>('HbA1c');
  const [validityTab, setValidityTab] = useState<ExamValidityTab>('ALL');
  const [clinicalFilter, setClinicalFilter] = useState<'ALL' | 'Fuera de meta' | 'Dentro de meta' | 'Sin registro'>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [diagnosisFilter, setDiagnosisFilter] = useState<
    'ALL' | 'DM2' | 'HTA' | 'DM2_AND_HTA' | 'DM2_ONLY' | 'HTA_ONLY'
  >('ALL');
  const [ageGroupFilter, setAgeGroupFilter] = useState<
    'ALL' | '15-64' | '65+' | '65-79' | '80+' | 'UNDER_80' | 'CUSTOM'
  >('ALL');
  const [ageMin, setAgeMin] = useState<string>('');
  const [ageMax, setAgeMax] = useState<string>('');
  const [valueMin, setValueMin] = useState<string>('');
  const [valueMax, setValueMax] = useState<string>('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [sortBy, setSortBy] = useState<ExamSortKey>('priority');
  const [patientSearch, setPatientSearch] = useState('');
  const [expandedPatientIds, setExpandedPatientIds] = useState<Record<string, boolean>>({});
  const [examPage, setExamPage] = useState(1);
  const [examPageSize, setExamPageSize] = useState(10);

  const [labDrawerPatient, setLabDrawerPatient] = useState<Patient | null>(null);
  const [labForm, setLabForm] = useState<{
    analyte: AnalyteType;
    valueNumeric: string;
    unit: string;
    sampledAt: string;
    sourceLab: string;
  }>({
    analyte: 'HbA1c',
    valueNumeric: '',
    unit: '%',
    sampledAt: cutDate,
    sourceLab: 'Laboratorio Hospital de Curepto',
  });
  const [savingLab, setSavingLab] = useState(false);

  const [referralStatusFilter, setReferralStatusFilter] = useState<string>('ALL');
  const [referralSpecialtyFilter, setReferralSpecialtyFilter] = useState<string>('ALL');
  const [referralSortBy, setReferralSortBy] = useState<'priority' | 'dateDesc' | 'name'>('priority');
  const [referralPage, setReferralPage] = useState(1);
  const [referralPageSize, setReferralPageSize] = useState(10);

  const [gesStatusFilter, setGesStatusFilter] = useState<string>('ALL');
  const [gesSortBy, setGesSortBy] = useState<'urgency' | 'deadlineAsc' | 'name'>('urgency');
  const [gesPage, setGesPage] = useState(1);
  const [gesPageSize, setGesPageSize] = useState(10);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const sectors = useMemo(
    () => Array.from(new Set(patients.map((p) => p.sectorName).filter(Boolean))).sort(),
    [patients]
  );

  const getValidityWindowMonths = (p: Patient, analyte: AnalyteType): number => {
    if (analyte === 'HbA1c' && p.dm2Compensated === 'No compensado') return 6;
    return 12;
  };

  const parsedAgeMin = useMemo(() => {
    const clean = ageMin.trim();
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }, [ageMin]);

  const parsedAgeMax = useMemo(() => {
    const clean = ageMax.trim();
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }, [ageMax]);

  const isAgeRangeInverted =
    ageGroupFilter === 'CUSTOM' &&
    parsedAgeMin !== null &&
    parsedAgeMax !== null &&
    parsedAgeMin > parsedAgeMax;

  const hasAgeFilter =
    ageGroupFilter !== 'ALL' &&
    (ageGroupFilter !== 'CUSTOM' || parsedAgeMin !== null || parsedAgeMax !== null);

  const baseExamRows = useMemo(() => {
    return patients
      .filter((p) => p.programStatus === 'Activo')
      .filter((p) => sectorFilter === 'ALL' || p.sectorName === sectorFilter)
      .filter((p) => {
        if (diagnosisFilter === 'ALL') return true;
        const hasDm2 = p.diagnoses.some((d) => d.isActive && d.category === 'DM2');
        const hasHta = p.diagnoses.some((d) => d.isActive && d.category === 'HTA');
        if (diagnosisFilter === 'DM2') return hasDm2;
        if (diagnosisFilter === 'HTA') return hasHta;
        if (diagnosisFilter === 'DM2_AND_HTA') return hasDm2 && hasHta;
        if (diagnosisFilter === 'DM2_ONLY') return hasDm2 && !hasHta;
        if (diagnosisFilter === 'HTA_ONLY') return hasHta && !hasDm2;
        return true;
      })
      .filter((p) => {
        if (ageGroupFilter === 'ALL') return true;
        if (ageGroupFilter === '15-64') return p.age >= 15 && p.age <= 64;
        if (ageGroupFilter === '65+') return p.age >= 65;
        if (ageGroupFilter === '65-79') return p.age >= 65 && p.age <= 79;
        if (ageGroupFilter === '80+') return p.age >= 80;
        if (ageGroupFilter === 'UNDER_80') return p.age < 80;
        if (parsedAgeMin !== null && p.age < parsedAgeMin) return false;
        if (parsedAgeMax !== null && p.age > parsedAgeMax) return false;
        return true;
      })
      .map((p) => {
        const computedNoHdl = selectedAnalyte === 'NoHDL' ? computeNonHdlCholesterol(p) : null;
        const lab =
          selectedAnalyte === 'NoHDL'
            ? computedNoHdl
              ? {
                  id: `nohdl-${p.id}`,
                  analyte: 'NoHDL' as AnalyteType,
                  valueNumeric: computedNoHdl.value,
                  unit: 'mg/dL',
                  sampledAt: computedNoHdl.sampledAt,
                  operationalStatus: 'Resultado disponible' as const,
                  validityStatus: computeExamValidity(computedNoHdl.sampledAt, cutDate, 12),
                  clinicalStatus: evaluateLabClinicalStatus('NoHDL', computedNoHdl.value, p),
                  sourceLab: 'Derivado automático (ColTotal − HDL)',
                }
              : undefined
            : getLatestLab(p, selectedAnalyte);
        const validityMonths = getValidityWindowMonths(p, selectedAnalyte);
        const validity = computeExamValidity(lab?.sampledAt, cutDate, validityMonths);
        const operational = lab?.operationalStatus ?? 'No solicitado';
        const clinical = lab?.clinicalStatus ?? 'Sin registro';
        const panelSummary = (['HbA1c', 'LDL', 'VFGe', 'RAC'] as AnalyteType[]).map((an) => {
          const item = getLatestLab(p, an);
          const v = computeExamValidity(item?.sampledAt, cutDate, getValidityWindowMonths(p, an));
          return { analyte: an, validity: v, clinical: item?.clinicalStatus ?? 'Sin registro', lab: item };
        });

        const validityUrgency =
          validity === 'Vencido' ? 4 : validity === 'Sin registro' ? 3 : validity === 'Próximo a vencer' ? 2 : 1;
        const clinicalUrgency = clinical === 'Fuera de meta' ? 2 : 0;

        return {
          patient: p,
          lab,
          validity,
          validityMonths,
          operational,
          clinical,
          panelSummary,
          urgencyScore: validityUrgency * 10 + clinicalUrgency,
        };
      });
  }, [
    patients,
    selectedAnalyte,
    sectorFilter,
    diagnosisFilter,
    ageGroupFilter,
    parsedAgeMin,
    parsedAgeMax,
    cutDate,
  ]);

  const examKpis = useMemo(() => {
    let overdue = 0;
    let missing = 0;
    let expiring = 0;
    let valid = 0;
    let outOfTarget = 0;
    baseExamRows.forEach((r) => {
      if (r.validity === 'Vencido') overdue++;
      else if (r.validity === 'Sin registro') missing++;
      else if (r.validity === 'Próximo a vencer') expiring++;
      else valid++;
      if (r.clinical === 'Fuera de meta') outOfTarget++;
    });
    return {
      all: baseExamRows.length,
      overdue,
      missing,
      expiring,
      valid,
      outOfTarget,
    };
  }, [baseExamRows]);

  const parsedValueMin = useMemo(() => parseDecimalFilter(valueMin), [valueMin]);
  const parsedValueMax = useMemo(() => parseDecimalFilter(valueMax), [valueMax]);
  const hasRangeFilter = parsedValueMin !== null || parsedValueMax !== null;
  const isRangeInverted =
    parsedValueMin !== null && parsedValueMax !== null && parsedValueMin > parsedValueMax;

  const examRows = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    const filtered = baseExamRows.filter((row) => {
      if (validityTab !== 'ALL' && row.validity !== validityTab) return false;
      if (clinicalFilter !== 'ALL' && row.clinical !== clinicalFilter) return false;
      if (hasRangeFilter) {
        const val = row.lab?.valueNumeric;
        if (val === null || val === undefined || !Number.isFinite(val)) return false;
        if (parsedValueMin !== null && val < parsedValueMin) return false;
        if (parsedValueMax !== null && val > parsedValueMax) return false;
      }
      if (
        q &&
        !row.patient.fullName.toLowerCase().includes(q) &&
        !matchesRutSearch(row.patient.rutMasked, q) &&
        !row.patient.sectorName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'priority') {
        if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
        return a.patient.fullName.localeCompare(b.patient.fullName, 'es');
      }
      if (sortBy === 'dateAsc') {
        const da = a.lab?.sampledAt || '0000-00-00';
        const db = b.lab?.sampledAt || '0000-00-00';
        return da.localeCompare(db);
      }
      if (sortBy === 'valueDesc') {
        return (b.lab?.valueNumeric ?? -1) - (a.lab?.valueNumeric ?? -1);
      }
      return a.patient.fullName.localeCompare(b.patient.fullName, 'es');
    });

    return filtered;
  }, [baseExamRows, validityTab, clinicalFilter, hasRangeFilter, parsedValueMin, parsedValueMax, patientSearch, sortBy]);

  useEffect(() => {
    setExamPage(1);
  }, [
    selectedAnalyte,
    validityTab,
    clinicalFilter,
    sectorFilter,
    diagnosisFilter,
    ageGroupFilter,
    ageMin,
    ageMax,
    valueMin,
    valueMax,
    patientSearch,
    sortBy,
    examPageSize,
  ]);

  const totalExamPages = Math.max(1, Math.ceil(examRows.length / examPageSize));
  const safeExamPage = Math.min(examPage, totalExamPages);
  const paginatedExamRows = useMemo(() => {
    const start = (safeExamPage - 1) * examPageSize;
    return examRows.slice(start, start + examPageSize);
  }, [examRows, safeExamPage, examPageSize]);

  const visibleExamPageNumbers = useMemo(() => {
    if (totalExamPages <= 7) {
      return Array.from({ length: totalExamPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [1];
    if (safeExamPage > 3) pages.push('ellipsis');
    const start = Math.max(2, safeExamPage - 1);
    const end = Math.min(totalExamPages - 1, safeExamPage + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (safeExamPage < totalExamPages - 2) pages.push('ellipsis');
    pages.push(totalExamPages);
    return pages;
  }, [totalExamPages, safeExamPage]);

  const allReferrals = useMemo(
    () =>
      patients.flatMap((p) =>
        p.referrals.map((r) => ({
          ...r,
          patientName: p.fullName,
          rutMasked: p.rutMasked,
          age: p.age,
          sector: p.sectorName,
        }))
      ),
    [patients]
  );

  const referralKpis = useMemo(() => {
    let solicited = 0;
    let waiting = 0;
    let scheduled = 0;
    let resolved = 0;
    allReferrals.forEach((r) => {
      if (r.status === 'Solicitada') solicited++;
      else if (r.status === 'En lista de espera') waiting++;
      else if (r.status === 'Agendada') scheduled++;
      else resolved++;
    });
    return {
      total: allReferrals.length,
      solicited,
      waiting,
      scheduled,
      resolved,
    };
  }, [allReferrals]);

  const filteredReferrals = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    const list = allReferrals.filter((r) => {
      if (
        q &&
        !r.patientName.toLowerCase().includes(q) &&
        !r.specialty.toLowerCase().includes(q) &&
        !matchesRutSearch(r.rutMasked, q) &&
        !r.destination.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (sectorFilter !== 'ALL' && r.sector !== sectorFilter) return false;
      if (referralStatusFilter === 'RESOLVED') {
        if (r.status !== 'Atendida' && r.status !== 'Contrarreferida') return false;
      } else if (referralStatusFilter !== 'ALL' && r.status !== referralStatusFilter) {
        return false;
      }
      if (referralSpecialtyFilter !== 'ALL' && r.specialty !== referralSpecialtyFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      if (referralSortBy === 'priority') {
        const pScore = (s: string) => (s === 'Alta' ? 3 : s === 'Preferente' ? 2 : 1);
        const sScore = (st: Referral['status']) =>
          st === 'Solicitada' ? 4 : st === 'En lista de espera' ? 3 : st === 'Agendada' ? 2 : 1;
        const diff = pScore(b.priority) * 10 + sScore(b.status) - (pScore(a.priority) * 10 + sScore(a.status));
        if (diff !== 0) return diff;
        return b.requestedAt.localeCompare(a.requestedAt);
      }
      if (referralSortBy === 'dateDesc') {
        return b.requestedAt.localeCompare(a.requestedAt);
      }
      return a.patientName.localeCompare(b.patientName, 'es');
    });

    return list;
  }, [allReferrals, patientSearch, sectorFilter, referralStatusFilter, referralSpecialtyFilter, referralSortBy]);

  useEffect(() => {
    setReferralPage(1);
  }, [patientSearch, sectorFilter, referralStatusFilter, referralSpecialtyFilter, referralSortBy, referralPageSize]);

  const totalReferralPages = Math.max(1, Math.ceil(filteredReferrals.length / referralPageSize));
  const safeReferralPage = Math.min(referralPage, totalReferralPages);
  const paginatedReferrals = useMemo(() => {
    const start = (safeReferralPage - 1) * referralPageSize;
    return filteredReferrals.slice(start, start + referralPageSize);
  }, [filteredReferrals, safeReferralPage, referralPageSize]);

  const referralSpecialties = useMemo(
    () => Array.from(new Set(allReferrals.map((r) => r.specialty))).sort(),
    [allReferrals]
  );

  const allGes = useMemo(
    () =>
      patients.flatMap((p) =>
        p.ges.map((g) => ({
          ...g,
          patientName: p.fullName,
          rutMasked: p.rutMasked,
          age: p.age,
          sector: p.sectorName,
        }))
      ),
    [patients]
  );

  const gesKpis = useMemo(() => {
    let expired = 0;
    let expiring = 0;
    let inTime = 0;
    let fulfilled = 0;
    allGes.forEach((g) => {
      if (g.status === 'Vencida') expired++;
      else if (g.status === 'Próxima a vencer') expiring++;
      else if (g.status === 'En plazo') inTime++;
      else fulfilled++;
    });
    return {
      total: allGes.length,
      expired,
      expiring,
      inTime,
      fulfilled,
    };
  }, [allGes]);

  const filteredGes = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    const list = allGes.filter((g) => {
      if (
        q &&
        !g.patientName.toLowerCase().includes(q) &&
        !g.problemName.toLowerCase().includes(q) &&
        !matchesRutSearch(g.rutMasked, q)
      ) {
        return false;
      }
      if (sectorFilter !== 'ALL' && g.sector !== sectorFilter) return false;
      if (gesStatusFilter !== 'ALL' && g.status !== gesStatusFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      if (gesSortBy === 'urgency') {
        const rank = (s: string) =>
          s === 'Vencida' ? 4 : s === 'Próxima a vencer' ? 3 : s === 'En plazo' ? 2 : 1;
        const diff = rank(b.status) - rank(a.status);
        if (diff !== 0) return diff;
        return a.deadlineAt.localeCompare(b.deadlineAt);
      }
      if (gesSortBy === 'deadlineAsc') {
        return a.deadlineAt.localeCompare(b.deadlineAt);
      }
      return a.patientName.localeCompare(b.patientName, 'es');
    });

    return list;
  }, [allGes, patientSearch, sectorFilter, gesStatusFilter, gesSortBy]);

  useEffect(() => {
    setGesPage(1);
  }, [patientSearch, sectorFilter, gesStatusFilter, gesSortBy, gesPageSize]);

  const totalGesPages = Math.max(1, Math.ceil(filteredGes.length / gesPageSize));
  const safeGesPage = Math.min(gesPage, totalGesPages);
  const paginatedGes = useMemo(() => {
    const start = (safeGesPage - 1) * gesPageSize;
    return filteredGes.slice(start, start + gesPageSize);
  }, [filteredGes, safeGesPage, gesPageSize]);

  if (!roleDef.canViewClinicalDetail) {
    return (
      <div className="space-y-4">
        <SectionHeader
          title="Acceso Clínico Restringido por Perfil"
          description="Control de mínimo privilegio conforme a Leyes 19.628, 21.719 y 20.584"
        />
        <Surface className="p-6 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Perfil administrativo ({roleDef.name})</div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              Por seguridad clínica, el detalle nominal de exámenes de laboratorio, interconsultas médicas y garantías GES no está habilitado para este rol. Utilice Centro de Prioridades o Citas y Agenda para gestiones de citación.
            </p>
          </div>
        </Surface>
      </div>
    );
  }

  if (mode === 'derivaciones') {
    const exportReferrals = async () => {
      try {
        await pscvApi.downloadServerXlsx({
          filename: `nomina_derivaciones_${cutDate}.xlsx`,
          sheetName: 'Derivaciones_PSCV',
          moduleName: 'Derivaciones',
          exportType: 'XLSX_DERIVACIONES',
          rows: filteredReferrals.map((r) => ({
            Paciente: r.patientName,
            Sector: r.sector,
            Especialidad: r.specialty,
            Destino: r.destination,
            Motivo: r.reason,
            Prioridad: r.priority,
            Fecha_Solicitud: r.requestedAt,
            Estado: r.status,
            Fecha_Resolucion: r.resolvedAt ?? '',
          })),
        });
      } catch (err: unknown) {
        setFeedback(err instanceof Error ? err.message : 'Error al exportar derivaciones.');
      }
    };

    const handleStatusChange = async (patientId: string, refId: string, status: Referral['status']) => {
      setSavingId(refId);
      setFeedback(null);
      try {
        await pscvApi.updateReferral(patientId, refId, { status });
        onUpdated();
        setFeedback(`Estado de derivación actualizado a "${status}".`);
        setTimeout(() => setFeedback(null), 3500);
      } catch (err: any) {
        setFeedback(err.message);
      } finally {
        setSavingId(null);
      }
    };

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<ArrowRightLeft className="w-5 h-5" />}
          title="Gestión de Derivaciones y Contrarreferencia"
          description="Seguimiento operativo de interconsultas a nivel secundario (Hospital Regional de Talca / CDT / UAPO)."
          actions={
            roleDef.canExportNominal && (
              <button
                type="button"
                onClick={exportReferrals}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 shadow-xs"
              >
                <Download className="w-3.5 h-3.5" /> Exportar Nómina
              </button>
            )
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <SummaryStatCard
              label="Solicitadas"
              value={referralKpis.solicited}
              tone="rose"
              icon={<Send className="w-4 h-4" />}
              active={referralStatusFilter === 'Solicitada'}
              onClick={() =>
                setReferralStatusFilter((prev) => (prev === 'Solicitada' ? 'ALL' : 'Solicitada'))
              }
            />
            <SummaryStatCard
              label="En lista de espera"
              value={referralKpis.waiting}
              tone="amber"
              icon={<Clock className="w-4 h-4" />}
              active={referralStatusFilter === 'En lista de espera'}
              onClick={() =>
                setReferralStatusFilter((prev) =>
                  prev === 'En lista de espera' ? 'ALL' : 'En lista de espera'
                )
              }
            />
            <SummaryStatCard
              label="Agendadas"
              value={referralKpis.scheduled}
              tone="sky"
              icon={<Calendar className="w-4 h-4" />}
              active={referralStatusFilter === 'Agendada'}
              onClick={() =>
                setReferralStatusFilter((prev) => (prev === 'Agendada' ? 'ALL' : 'Agendada'))
              }
            />
            <SummaryStatCard
              label="Atendidas / Contrarref."
              value={referralKpis.resolved}
              tone="emerald"
              icon={<CheckCircle2 className="w-4 h-4" />}
              active={referralStatusFilter === 'RESOLVED'}
              onClick={() =>
                setReferralStatusFilter((prev) => (prev === 'RESOLVED' ? 'ALL' : 'RESOLVED'))
              }
            />
            <SummaryStatCard
              label="Total interconsultas"
              value={referralKpis.total}
              tone="slate"
              icon={<ArrowRightLeft className="w-4 h-4" />}
              active={referralStatusFilter === 'ALL'}
              onClick={() => setReferralStatusFilter('ALL')}
            />
          </div>
        </ModuleHeader>

        {feedback && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200">
            {feedback}
          </div>
        )}

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <SegmentedTabs
            value={referralStatusFilter}
            onChange={setReferralStatusFilter}
            items={[
              { id: 'ALL', label: 'Todas', count: referralKpis.total },
              {
                id: 'Solicitada',
                label: 'Solicitadas',
                count: referralKpis.solicited,
                dotColorClass: 'bg-rose-500',
              },
              {
                id: 'En lista de espera',
                label: 'Lista de espera',
                count: referralKpis.waiting,
                dotColorClass: 'bg-amber-500',
              },
              {
                id: 'Agendada',
                label: 'Agendadas',
                count: referralKpis.scheduled,
                dotColorClass: 'bg-sky-500',
              },
              {
                id: 'RESOLVED',
                label: 'Resueltas',
                count: referralKpis.resolved,
                dotColorClass: 'bg-emerald-500',
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Buscar paciente, RUT o especialidad..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <select
              aria-label="Filtrar por especialidad"
              value={referralSpecialtyFilter}
              onChange={(e) => setReferralSpecialtyFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Especialidad: Todas</option>
              {referralSpecialties.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 hidden sm:inline">Ordenar:</span>
              <select
                aria-label="Ordenar derivaciones"
                value={referralSortBy}
                onChange={(e) => setReferralSortBy(e.target.value as 'priority' | 'dateDesc' | 'name')}
                className="bg-transparent font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
              >
                <option value="priority">Prioridad y estado</option>
                <option value="dateDesc">Más recientes</option>
                <option value="name">Nombre A–Z</option>
              </select>
            </div>
          </div>
        </div>

        {filteredReferrals.length === 0 ? (
          <EmptyState
            title="Sin derivaciones en el filtro actual"
            description="Ajuste la especialidad, estado o texto de búsqueda."
            actionLabel="Restablecer filtros"
            onAction={() => {
              setPatientSearch('');
              setReferralSpecialtyFilter('ALL');
              setReferralStatusFilter('ALL');
              setSectorFilter('ALL');
            }}
          />
        ) : (
          <Surface className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                    <th className="py-3 px-4 font-semibold">Paciente</th>
                    <th className="py-3 px-3 font-semibold">Especialidad y Destino</th>
                    <th className="py-3 px-3 font-semibold">Motivo clínico</th>
                    <th className="py-3 px-3 font-semibold">Prioridad</th>
                    <th className="py-3 px-3 font-semibold">Fecha Solicitud</th>
                    <th className="py-3 px-3 font-semibold">Estado</th>
                    {(roleDef.canEditClinical || roleDef.canManageAppointments) && (
                      <th className="py-3 px-4 font-semibold text-right">Gestión</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {paginatedReferrals.map((r) => {
                    const rowTint =
                      r.status === 'Solicitada' && r.priority === 'Urgente'
                        ? 'bg-rose-50/35 dark:bg-rose-950/15 border-l-4 border-l-rose-500'
                        : r.status === 'En lista de espera'
                        ? 'border-l-4 border-l-amber-400'
                        : r.status === 'Agendada'
                        ? 'border-l-4 border-l-sky-400'
                        : 'border-l-4 border-l-emerald-500';
                    const isResolved = r.status === 'Contrarreferida' || r.status === 'Atendida';

                    return (
                      <tr
                        key={r.id}
                        className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${rowTint}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenQuickPatient(r.patientId)}
                                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left block truncate"
                              >
                                {r.patientName}
                              </button>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                {r.rutMasked} · {r.age} a · {r.sector}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {r.specialty}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {r.destination}
                          </div>
                        </td>
                        <td className="py-3 px-3 max-w-xs text-slate-600 dark:text-slate-300">
                          <div className="line-clamp-2">{r.reason}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                              r.priority === 'Urgente'
                                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                : r.priority === 'Prioritaria'
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {r.priority}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatShortDateEs(r.requestedAt)}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                              isResolved
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : r.status === 'Agendada'
                                ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                                : r.status === 'En lista de espera'
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        {(roleDef.canEditClinical || roleDef.canManageAppointments) && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <select
                              aria-label={`Estado derivación ${r.patientName}`}
                              disabled={savingId === r.id}
                              value={r.status}
                              onChange={(e) =>
                                handleStatusChange(
                                  r.patientId,
                                  r.id,
                                  e.target.value as Referral['status']
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                              {REFERRAL_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={safeReferralPage}
              totalPages={totalReferralPages}
              pageSize={referralPageSize}
              totalItems={filteredReferrals.length}
              itemLabel="derivaciones"
              onPageChange={setReferralPage}
              onPageSizeChange={(n) => {
                setReferralPageSize(n);
                setReferralPage(1);
              }}
            />
          </Surface>
        )}
      </div>
    );
  }

  if (mode === 'ges') {
    const exportGes = async () => {
      try {
        await pscvApi.downloadServerXlsx({
          filename: `nomina_ges_${cutDate}.xlsx`,
          sheetName: 'GES_PSCV',
          moduleName: 'Garantías GES',
          exportType: 'XLSX_GES',
          rows: filteredGes.map((g) => ({
            Paciente: g.patientName,
            Sector: g.sector,
            Problema_Salud: g.problemName,
            Garantia: g.guaranteeType,
            Fecha_Limite: g.deadlineAt,
            Estado: g.status,
          })),
        });
      } catch (err: unknown) {
        setFeedback(err instanceof Error ? err.message : 'Error al exportar nómina GES.');
      }
    };

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<ShieldCheck className="w-5 h-5" />}
          title="Seguimiento de Garantías Explícitas en Salud (GES)"
          description="Monitoreo de garantías de oportunidad en DM2 (PS N°7) e HTA (PS N°21) · Conexión SIGGES: Integración pendiente."
          actions={
            roleDef.canExportNominal && (
              <button
                type="button"
                onClick={exportGes}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 shadow-xs"
              >
                <Download className="w-3.5 h-3.5" /> Exportar Nómina
              </button>
            )
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <SummaryStatCard
              label="Vencidas"
              value={gesKpis.expired}
              tone="rose"
              icon={<AlertCircle className="w-4 h-4" />}
              active={gesStatusFilter === 'Vencida'}
              onClick={() => setGesStatusFilter((prev) => (prev === 'Vencida' ? 'ALL' : 'Vencida'))}
            />
            <SummaryStatCard
              label="Próximas a vencer"
              value={gesKpis.expiring}
              tone="amber"
              icon={<AlertTriangle className="w-4 h-4" />}
              active={gesStatusFilter === 'Próxima a vencer'}
              onClick={() =>
                setGesStatusFilter((prev) =>
                  prev === 'Próxima a vencer' ? 'ALL' : 'Próxima a vencer'
                )
              }
            />
            <SummaryStatCard
              label="En plazo"
              value={gesKpis.inTime}
              tone="sky"
              icon={<Clock className="w-4 h-4" />}
              active={gesStatusFilter === 'En plazo'}
              onClick={() =>
                setGesStatusFilter((prev) => (prev === 'En plazo' ? 'ALL' : 'En plazo'))
              }
            />
            <SummaryStatCard
              label="Cumplidas"
              value={gesKpis.fulfilled}
              tone="emerald"
              icon={<CheckCircle2 className="w-4 h-4" />}
              active={gesStatusFilter === 'Cumplida'}
              onClick={() =>
                setGesStatusFilter((prev) => (prev === 'Cumplida' ? 'ALL' : 'Cumplida'))
              }
            />
            <SummaryStatCard
              label="Total garantías"
              value={gesKpis.total}
              tone="slate"
              icon={<ShieldCheck className="w-4 h-4" />}
              active={gesStatusFilter === 'ALL'}
              onClick={() => setGesStatusFilter('ALL')}
            />
          </div>
        </ModuleHeader>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <SegmentedTabs
            value={gesStatusFilter}
            onChange={setGesStatusFilter}
            items={[
              { id: 'ALL', label: 'Todas', count: gesKpis.total },
              {
                id: 'Vencida',
                label: 'Vencidas',
                count: gesKpis.expired,
                dotColorClass: 'bg-rose-500',
              },
              {
                id: 'Próxima a vencer',
                label: 'Próximas',
                count: gesKpis.expiring,
                dotColorClass: 'bg-amber-500',
              },
              {
                id: 'En plazo',
                label: 'En plazo',
                count: gesKpis.inTime,
                dotColorClass: 'bg-sky-500',
              },
              {
                id: 'Cumplida',
                label: 'Cumplidas',
                count: gesKpis.fulfilled,
                dotColorClass: 'bg-emerald-500',
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Buscar paciente, RUT o problema GES..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 hidden sm:inline">Ordenar:</span>
              <select
                aria-label="Ordenar garantías GES"
                value={gesSortBy}
                onChange={(e) => setGesSortBy(e.target.value as 'urgency' | 'deadlineAsc' | 'name')}
                className="bg-transparent font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
              >
                <option value="urgency">Urgencia GES</option>
                <option value="deadlineAsc">Fecha límite</option>
                <option value="name">Nombre A–Z</option>
              </select>
            </div>
          </div>
        </div>

        {filteredGes.length === 0 ? (
          <EmptyState
            title="Sin garantías GES en el filtro actual"
            description="Modifique el estado o texto de búsqueda para ver garantías."
            actionLabel="Restablecer filtros"
            onAction={() => {
              setGesStatusFilter('ALL');
              setPatientSearch('');
              setSectorFilter('ALL');
            }}
          />
        ) : (
          <Surface className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                    <th className="py-3 px-4 font-semibold">Paciente</th>
                    <th className="py-3 px-3 font-semibold">Problema de Salud</th>
                    <th className="py-3 px-3 font-semibold">Garantía de Oportunidad</th>
                    <th className="py-3 px-3 font-semibold">Fecha Límite</th>
                    <th className="py-3 px-4 font-semibold">Estado GES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {paginatedGes.map((g) => {
                    const rowTint =
                      g.status === 'Vencida'
                        ? 'bg-rose-50/40 dark:bg-rose-950/20 border-l-4 border-l-rose-500'
                        : g.status === 'Próxima a vencer'
                        ? 'bg-amber-50/25 dark:bg-amber-950/10 border-l-4 border-l-amber-400'
                        : g.status === 'En plazo'
                        ? 'border-l-4 border-l-sky-400'
                        : 'border-l-4 border-l-emerald-500';

                    return (
                      <tr
                        key={g.id}
                        className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${rowTint}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenQuickPatient(g.patientId)}
                                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left block truncate"
                              >
                                {g.patientName}
                              </button>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                {g.rutMasked} · {g.age} a · {g.sector}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-200">
                          {g.problemName}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {g.guaranteeType}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {formatShortDateEs(g.deadlineAt)}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusIndicator
                            tone={
                              g.status === 'Cumplida'
                                ? 'success'
                                : g.status === 'En plazo'
                                ? 'info'
                                : g.status === 'Vencida'
                                ? 'danger'
                                : 'warning'
                            }
                            label={g.status}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={safeGesPage}
              totalPages={totalGesPages}
              pageSize={gesPageSize}
              totalItems={filteredGes.length}
              itemLabel="garantías"
              onPageChange={setGesPage}
              onPageSizeChange={(n) => {
                setGesPageSize(n);
                setGesPage(1);
              }}
            />
          </Surface>
        )}
      </div>
    );
  }

  const exportExams = async () => {
    try {
      await pscvApi.downloadServerXlsx({
        filename: `nomina_examen_${selectedAnalyte}_${cutDate}.xlsx`,
        sheetName: 'Examenes_PSCV',
        moduleName: 'Exámenes',
        exportType: `XLSX_EXAMENES_${selectedAnalyte}`,
        rows: examRows.map((r) => ({
          Paciente: r.patient.fullName,
          RUT: r.patient.rutMasked,
          Edad: r.patient.age,
          Sector: r.patient.sectorName,
          Examen: selectedAnalyte,
          Valor: r.lab?.valueNumeric ?? 'Sin registro',
          Unidad: r.lab?.unit ?? '',
          Fecha: r.lab?.sampledAt ?? '',
          Estado_Operativo: r.operational,
          Vigencia: r.validity,
          Estado_Clinico: r.clinical,
        })),
      });
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Error al exportar exámenes.');
    }
  };

  const openAddLabDrawer = (patient: Patient, analyte: AnalyteType = selectedAnalyte) => {
    const safeAnalyte: AnalyteType = analyte === 'NoHDL' ? 'ColesterolTotal' : analyte;
    setLabDrawerPatient(patient);
    setLabForm({
      analyte: safeAnalyte,
      valueNumeric: '',
      unit: ANALYTE_META[safeAnalyte].defaultUnit,
      sampledAt: cutDate,
      sourceLab: 'Laboratorio Hospital de Curepto',
    });
  };

  const handleSubmitLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labDrawerPatient) return;
    const numeric = Number(labForm.valueNumeric);
    if (Number.isNaN(numeric) || numeric < 0) {
      setFeedback('Ingrese un valor numérico válido para el examen.');
      return;
    }
    setSavingLab(true);
    setFeedback(null);
    try {
      await pscvApi.addLab(labDrawerPatient.id, {
        analyte: labForm.analyte,
        valueNumeric: numeric,
        unit: labForm.unit,
        sampledAt: labForm.sampledAt,
        sourceLab: labForm.sourceLab,
      });
      onUpdated();
      setFeedback(`Resultado de ${labForm.analyte} registrado para ${labDrawerPatient.fullName}.`);
      setLabDrawerPatient(null);
      setTimeout(() => setFeedback(null), 4000);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'No fue posible registrar el resultado de laboratorio.');
    } finally {
      setSavingLab(false);
    }
  };

  const startExamEntry = examRows.length === 0 ? 0 : (safeExamPage - 1) * examPageSize + 1;
  const endExamEntry = Math.min(examRows.length, safeExamPage * examPageSize);

  return (
    <div className="space-y-4">
      {/* Top Header + 5 Summary KPI Cards */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display">
              Exámenes y Prestaciones PSCV
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Control nominal de vigencia REM, estado operativo y meta clínica para{' '}
              <strong className="text-slate-700 dark:text-slate-200">{ANALYTE_META[selectedAnalyte].label}</strong>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setValidityTab(validityTab === 'Vencido' ? 'ALL' : 'Vencido');
              setClinicalFilter('ALL');
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              validityTab === 'Vencido'
                ? 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 ring-2 ring-rose-500/20'
                : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/60 hover:border-rose-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {examKpis.overdue}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Vencidos REM
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setValidityTab(validityTab === 'Sin registro' ? 'ALL' : 'Sin registro');
              setClinicalFilter('ALL');
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              validityTab === 'Sin registro'
                ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 ring-2 ring-amber-500/20'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/60 hover:border-amber-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {examKpis.missing}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Sin registro
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setValidityTab(validityTab === 'Próximo a vencer' ? 'ALL' : 'Próximo a vencer');
              setClinicalFilter('ALL');
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              validityTab === 'Próximo a vencer'
                ? 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 ring-2 ring-sky-500/20'
                : 'bg-sky-50/80 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-900/60 hover:border-sky-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {examKpis.expiring}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Por vencer
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setValidityTab(validityTab === 'Vigente' ? 'ALL' : 'Vigente');
              setClinicalFilter('ALL');
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              validityTab === 'Vigente'
                ? 'bg-emerald-100/90 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 ring-2 ring-emerald-500/20'
                : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {examKpis.valid}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Vigentes REM
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setValidityTab('ALL');
              setClinicalFilter((prev) => (prev === 'Fuera de meta' ? 'ALL' : 'Fuera de meta'));
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              clinicalFilter === 'Fuera de meta'
                ? 'bg-slate-100 dark:bg-slate-800 border-rose-400 dark:border-rose-700 ring-2 ring-rose-500/20'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {examKpis.outOfTarget}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Fuera de meta
              </div>
            </div>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
          {feedback}
        </div>
      )}

      {/* Segmented Tabs + Analyte Selector + Search + Filters + Sort + Export */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <button
            type="button"
            onClick={() => setValidityTab('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              validityTab === 'ALL'
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-500/60'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            Todos <span className="tabular-nums">({examKpis.all})</span>
          </button>

          <button
            type="button"
            onClick={() => setValidityTab('Vencido')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              validityTab === 'Vencido'
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Vencidos <span className="tabular-nums">({examKpis.overdue})</span>
          </button>

          <button
            type="button"
            onClick={() => setValidityTab('Sin registro')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              validityTab === 'Sin registro'
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Sin registro <span className="tabular-nums">({examKpis.missing})</span>
          </button>

          <button
            type="button"
            onClick={() => setValidityTab('Próximo a vencer')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              validityTab === 'Próximo a vencer'
                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Por vencer <span className="tabular-nums">({examKpis.expiring})</span>
          </button>

          <button
            type="button"
            onClick={() => setValidityTab('Vigente')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              validityTab === 'Vigente'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Vigentes <span className="tabular-nums">({examKpis.valid})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Seleccionar examen"
            value={selectedAnalyte}
            onChange={(e) => {
              setSelectedAnalyte(e.target.value as AnalyteType);
              setValueMin('');
              setValueMax('');
            }}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {(Object.keys(ANALYTE_META) as AnalyteType[]).map((an) => (
              <option key={an} value={an}>
                {ANALYTE_META[an].label}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:w-52 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
              placeholder="Buscar paciente (Nombre o RUT)..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAdvancedFilters ||
              sectorFilter !== 'ALL' ||
              diagnosisFilter !== 'ALL' ||
              clinicalFilter !== 'ALL' ||
              hasRangeFilter ||
              hasAgeFilter
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filtros
            {(sectorFilter !== 'ALL' ||
              diagnosisFilter !== 'ALL' ||
              clinicalFilter !== 'ALL' ||
              hasRangeFilter ||
              hasAgeFilter) && (
              <span className="font-mono text-[11px] font-semibold">
                ({Number(sectorFilter !== 'ALL') +
                  Number(diagnosisFilter !== 'ALL') +
                  Number(clinicalFilter !== 'ALL') +
                  Number(hasRangeFilter) +
                  Number(hasAgeFilter)})
              </span>
            )}
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">Ordenar:</span>
            <select
              aria-label="Ordenar exámenes por"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ExamSortKey)}
              className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="priority">Urgencia / Vigencia</option>
              <option value="dateAsc">Más antiguos primero</option>
              <option value="valueDesc">Mayor valor</option>
              <option value="name">Nombre (A-Z)</option>
            </select>
          </div>

          {roleDef.canExportNominal && (
            <button
              type="button"
              onClick={exportExams}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Exportar Nómina
            </button>
          )}
        </div>
      </div>

      {/* Expandable Advanced Filters Bar */}
      {showAdvancedFilters && (
        <Surface className="p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filtrar por sector"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">Todos los sectores</option>
              {sectors.map((s) => (
                <option key={s} value={s}>
                  Sector {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por diabetes o hipertensión"
              value={diagnosisFilter}
              onChange={(e) => setDiagnosisFilter(e.target.value as typeof diagnosisFilter)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                diagnosisFilter !== 'ALL'
                  ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 font-medium'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
              }`}
            >
              <option value="ALL">Diabetes / HTA: Todos</option>
              <option value="DM2">Diabetes (DM2)</option>
              <option value="HTA">Hipertensión (HTA)</option>
              <option value="DM2_AND_HTA">DM2 + HTA (Ambas)</option>
              <option value="DM2_ONLY">Solo DM2 (sin HTA)</option>
              <option value="HTA_ONLY">Solo HTA (sin DM2)</option>
            </select>

            <select
              aria-label="Filtrar por estado clínico"
              value={clinicalFilter}
              onChange={(e) => setClinicalFilter(e.target.value as typeof clinicalFilter)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">Estado clínico: Todos</option>
              <option value="Fuera de meta">Fuera de meta</option>
              <option value="Dentro de meta">Dentro de meta</option>
              <option value="Sin registro">Sin registro</option>
            </select>

            <select
              aria-label="Filtrar por edad"
              value={ageGroupFilter}
              onChange={(e) => setAgeGroupFilter(e.target.value as typeof ageGroupFilter)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">Edad: Todas</option>
              <option value="15-64">15–64 años</option>
              <option value="65+">65 y más años</option>
              <option value="65-79">65–79 años</option>
              <option value="80+">80 y más años</option>
              <option value="UNDER_80">Menores de 80 (&lt;80a)</option>
              <option value="CUSTOM">Rango personalizado</option>
            </select>

            {ageGroupFilter === 'CUSTOM' && (
              <div className="inline-flex flex-wrap items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                <span className="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                  Edad (años):
                </span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  aria-label="Edad mínima"
                  value={ageMin}
                  onChange={(e) => setAgeMin(e.target.value)}
                  placeholder="Ej: 45"
                  className="w-16 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="text-slate-400">a</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  aria-label="Edad máxima"
                  value={ageMax}
                  onChange={(e) => setAgeMax(e.target.value)}
                  placeholder="Ej: 64"
                  className="w-16 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}

            <div className="inline-flex flex-wrap items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
              <span className="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                Rango {selectedAnalyte} ({ANALYTE_META[selectedAnalyte].defaultUnit}):
              </span>
              <input
                type="text"
                inputMode="decimal"
                aria-label="Valor mínimo"
                value={valueMin}
                onChange={(e) => setValueMin(e.target.value)}
                placeholder={ANALYTE_RANGE_HINTS[selectedAnalyte]?.min ?? 'Mín'}
                className="w-20 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <span className="text-slate-400">a</span>
              <input
                type="text"
                inputMode="decimal"
                aria-label="Valor máximo"
                value={valueMax}
                onChange={(e) => setValueMax(e.target.value)}
                placeholder={ANALYTE_RANGE_HINTS[selectedAnalyte]?.max ?? 'Máx'}
                className="w-20 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {isAgeRangeInverted && (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                La edad mínima es mayor que la máxima.
              </span>
            )}
            {isRangeInverted && (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                El valor mínimo es mayor que el máximo.
              </span>
            )}
            {(hasRangeFilter || hasAgeFilter) && !isRangeInverted && !isAgeRangeInverted && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {examRows.length} coinciden
              </span>
            )}
          </div>

          {(sectorFilter !== 'ALL' ||
            diagnosisFilter !== 'ALL' ||
            clinicalFilter !== 'ALL' ||
            validityTab !== 'ALL' ||
            ageGroupFilter !== 'ALL' ||
            ageMin !== '' ||
            ageMax !== '' ||
            hasRangeFilter ||
            valueMin !== '' ||
            valueMax !== '') && (
            <button
              type="button"
              onClick={() => {
                setSectorFilter('ALL');
                setDiagnosisFilter('ALL');
                setClinicalFilter('ALL');
                setValidityTab('ALL');
                setAgeGroupFilter('ALL');
                setAgeMin('');
                setAgeMax('');
                setValueMin('');
                setValueMax('');
              }}
              className="px-2.5 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:underline font-medium cursor-pointer"
            >
              Limpiar filtros
            </button>
          )}
        </Surface>
      )}

      {/* Main Exams Table */}
      {examRows.length === 0 ? (
        <EmptyState
          title="Sin pacientes en el filtro actual"
          description="Ajuste la vigencia REM, diagnóstico (DM2/HTA), estado clínico, rango de edad, valores o búsqueda para consultar otros registros."
          actionLabel="Restablecer filtros"
          onAction={() => {
            setValidityTab('ALL');
            setDiagnosisFilter('ALL');
            setClinicalFilter('ALL');
            setSectorFilter('ALL');
            setAgeGroupFilter('ALL');
            setAgeMin('');
            setAgeMax('');
            setValueMin('');
            setValueMax('');
            setPatientSearch('');
          }}
        />
      ) : (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 tracking-wide">
                  <th className="py-3 pl-5 pr-3">PACIENTE</th>
                  <th className="py-3 px-3">VIGENCIA REM</th>
                  <th className="py-3 px-3">ÚLTIMO VALOR ({selectedAnalyte})</th>
                  <th className="py-3 px-3">FECHA DE TOMA</th>
                  <th className="py-3 px-3">PANEL PSCV</th>
                  <th className="py-3 px-3">ESTADO OPERATIVO</th>
                  <th className="py-3 px-3">ESTADO CLÍNICO</th>
                  <th className="py-3 pl-2 pr-4 text-right w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedExamRows.map((r) => {
                  const isExpanded = Boolean(expandedPatientIds[r.patient.id]);
                  const isHighAlert = r.validity === 'Vencido' || r.clinical === 'Fuera de meta';
                  const rowTint = isHighAlert
                    ? 'bg-rose-50/35 dark:bg-rose-950/15 hover:bg-rose-50/70 dark:hover:bg-rose-950/25'
                    : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40';
                  const markerColor =
                    r.validity === 'Vencido' || r.clinical === 'Fuera de meta'
                      ? 'bg-rose-500'
                      : r.validity === 'Sin registro'
                      ? 'bg-amber-500'
                      : r.validity === 'Próximo a vencer'
                      ? 'bg-sky-500'
                      : 'bg-emerald-500';

                  return (
                    <React.Fragment key={r.patient.id}>
                      <tr className={`transition-colors ${rowTint}`}>
                        {/* PACIENTE */}
                        <td className="py-3.5 pl-4 pr-3 relative">
                          <span
                            aria-hidden="true"
                            className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full ${markerColor}`}
                          />
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onOpenQuickPatient(r.patient.id)}
                              title="Abrir resumen rápido de ficha"
                              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 hover:border-indigo-400 cursor-pointer"
                            >
                              <User className="w-4 h-4" />
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenQuickPatient(r.patient.id)}
                                className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left truncate block max-w-[205px] cursor-pointer"
                              >
                                {r.patient.fullName}
                              </button>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                                {r.patient.rutMasked} · {r.patient.age}a · {r.patient.sectorName}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* VIGENCIA REM */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {r.validity === 'Vencido' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600 text-white font-semibold text-[11px] shadow-xs">
                              <AlertTriangle className="w-3 h-3" />
                              Vencido
                            </span>
                          )}
                          {r.validity === 'Sin registro' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold text-[11px]">
                              <Clock className="w-3 h-3" />
                              Sin registro
                            </span>
                          )}
                          {r.validity === 'Próximo a vencer' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-semibold text-[11px]">
                              <Calendar className="w-3 h-3" />
                              Por vencer
                            </span>
                          )}
                          {r.validity === 'Vigente' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              Vigente
                            </span>
                          )}
                          {r.validityMonths === 6 && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5 font-medium">
                              Regla 6m (DM2 desc.)
                            </div>
                          )}
                        </td>

                        {/* ÚLTIMO VALOR */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {r.lab?.valueNumeric !== undefined && r.lab?.valueNumeric !== null ? (
                            <div className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                              {r.lab.valueNumeric}{' '}
                              <span className="text-[11px] font-normal text-slate-500">{r.lab.unit}</span>
                            </div>
                          ) : (
                            <span className="font-mono text-slate-400">--</span>
                          )}
                        </td>

                        {/* FECHA DE TOMA */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-start gap-2">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                                {formatShortDateEs(r.lab?.sampledAt)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatAgeFromCutDate(r.lab?.sampledAt, cutDate)}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* PANEL PSCV MINI */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            {r.panelSummary.map((item) => {
                              const pillStyle =
                                item.validity === 'Vigente' && item.clinical !== 'Fuera de meta'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : item.clinical === 'Fuera de meta' || item.validity === 'Vencido'
                                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                  : item.validity === 'Próximo a vencer'
                                  ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700';
                              return (
                                <button
                                  key={item.analyte}
                                  type="button"
                                  onClick={() => setSelectedAnalyte(item.analyte)}
                                  title={`${item.analyte}: ${
                                    item.lab ? `${item.lab.valueNumeric} ${item.lab.unit} (${item.validity})` : item.validity
                                  }`}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold cursor-pointer ${pillStyle} ${
                                    selectedAnalyte === item.analyte ? 'ring-1 ring-indigo-500' : ''
                                  }`}
                                >
                                  {item.analyte}
                                </button>
                              );
                            })}
                          </div>
                        </td>

                        {/* ESTADO OPERATIVO */}
                        <td className="py-3.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {r.operational}
                        </td>

                        {/* ESTADO CLÍNICO */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <StatusIndicator
                            tone={
                              r.clinical === 'Dentro de meta'
                                ? 'success'
                                : r.clinical === 'Fuera de meta'
                                ? 'danger'
                                : 'neutral'
                            }
                            label={r.clinical}
                          />
                        </td>

                        {/* EXPANDIR PANEL COMPLETO */}
                        <td className="py-3.5 pl-2 pr-4 text-right">
                          <button
                            type="button"
                            aria-label={isExpanded ? 'Contraer panel de exámenes' : 'Expandir panel de exámenes'}
                            onClick={() =>
                              setExpandedPatientIds((prev) => ({
                                ...prev,
                                [r.patient.id]: !prev[r.patient.id],
                              }))
                            }
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/75 dark:bg-slate-950/60">
                          <td colSpan={8} className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-200/80 dark:border-slate-800">
                              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                <strong>Panel Integral de Exámenes y Tamizajes</strong> · RCV {r.patient.cvRisk.recordedRisk} · ERC {r.patient.renal.gStage}/{r.patient.renal.aStage}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenQuickPatient(r.patient.id)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Ver ficha rápida
                                </button>
                                {roleDef.canEditClinical && (
                                  <button
                                    type="button"
                                    onClick={() => openAddLabDrawer(r.patient, selectedAnalyte)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-medium hover:bg-indigo-700 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Registrar {selectedAnalyte}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {CORE_PANEL_ANALYTES.map((an) => {
                                const item = getLatestLab(r.patient, an);
                                const val = computeExamValidity(item?.sampledAt, cutDate, getValidityWindowMonths(r.patient, an));
                                return (
                                  <div
                                    key={an}
                                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-semibold text-slate-800 dark:text-slate-100">{ANALYTE_META[an].label.split(' (')[0]}</span>
                                      <StatusIndicator
                                        tone={
                                          val === 'Vigente'
                                            ? 'success'
                                            : val === 'Próximo a vencer'
                                            ? 'warning'
                                            : 'danger'
                                        }
                                        label={val}
                                      />
                                    </div>
                                    <div className="flex items-baseline justify-between">
                                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                        {item ? `${item.valueNumeric} ${item.unit}` : 'Sin registro'}
                                      </span>
                                      <span className="text-[10px] text-slate-500 font-mono">
                                        {item ? formatShortDateEs(item.sampledAt) : '--'}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                                      <span>{item?.clinicalStatus ?? 'Sin evaluación'}</span>
                                      {roleDef.canEditClinical && (
                                        <button
                                          type="button"
                                          onClick={() => openAddLabDrawer(r.patient, an)}
                                          className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                                        >
                                          + Ingresar
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {(() => {
                                const noHdl = computeNonHdlCholesterol(r.patient);
                                const noHdlVal = computeExamValidity(noHdl?.sampledAt, cutDate, 12);
                                const noHdlStatus = noHdl ? evaluateLabClinicalStatus('NoHDL', noHdl.value, r.patient) : 'Sin registro';
                                return (
                                  <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-semibold text-slate-800 dark:text-slate-100">Colesterol No-HDL</span>
                                      <StatusIndicator
                                        tone={noHdlVal === 'Vigente' ? (noHdlStatus === 'Dentro de meta' ? 'success' : 'warning') : 'neutral'}
                                        label={noHdl ? noHdlVal : 'No calculable'}
                                      />
                                    </div>
                                    <div className="flex items-baseline justify-between">
                                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                                        {noHdl ? `${noHdl.value} mg/dL` : 'Sin ColTotal/HDL'}
                                      </span>
                                      <span className="text-[10px] text-slate-500 font-mono">
                                        {noHdl ? formatShortDateEs(noHdl.sampledAt) : '--'}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-500">{noHdlStatus}</div>
                                  </div>
                                );
                              })()}

                              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                                    <Activity className="w-3.5 h-3.5 text-slate-400" />
                                    Electrocardiograma
                                  </span>
                                  <StatusIndicator
                                    tone={
                                      computeExamValidity(r.patient.ecgLastAt ?? undefined, cutDate, 12) === 'Vigente'
                                        ? 'success'
                                        : 'danger'
                                    }
                                    label={computeExamValidity(r.patient.ecgLastAt ?? undefined, cutDate, 12)}
                                  />
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                                  {r.patient.ecgLastAt ? `Último ECG: ${formatShortDateEs(r.patient.ecgLastAt)}` : 'Sin ECG registrado'}
                                </div>
                              </div>

                              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                                    <Activity className="w-3.5 h-3.5 text-indigo-400" />
                                    Holter de PA (MAPA)
                                  </span>
                                  <StatusIndicator
                                    tone={r.patient.holterLastAt ? 'info' : 'neutral'}
                                    label={r.patient.holterLastAt ? 'Registrado' : 'Sin registro'}
                                  />
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                                  {r.patient.holterLastAt ? `Último Holter: ${formatShortDateEs(r.patient.holterLastAt)}` : 'Sin Holter de PA'}
                                </div>
                              </div>

                              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                                    <Footprints className="w-3.5 h-3.5 text-slate-400" />
                                    Pie Diabético
                                  </span>
                                  <StatusIndicator
                                    tone={
                                      r.patient.foot?.riskCategory === 'Alto' || r.patient.foot?.riskCategory === 'Máximo / Pie ulcerado'
                                        ? 'danger'
                                        : r.patient.foot
                                        ? 'info'
                                        : 'neutral'
                                    }
                                    label={r.patient.foot ? r.patient.foot.riskCategory : 'No eval.'}
                                  />
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                  {r.patient.foot
                                    ? `Evaluado: ${formatShortDateEs(r.patient.foot.assessedAt)}`
                                    : 'Sin evaluación registrada'}
                                </div>
                              </div>

                              <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                                    Fondo de Ojo
                                  </span>
                                  <StatusIndicator
                                    tone={
                                      r.patient.retinal?.gesStatus === 'Vigente' || r.patient.retinal?.gesStatus === 'En plazo'
                                        ? 'success'
                                        : r.patient.retinal?.gesStatus === 'Vencida'
                                        ? 'danger'
                                        : r.patient.retinal
                                        ? 'warning'
                                        : 'neutral'
                                    }
                                    label={r.patient.retinal?.gesStatus ?? 'Sin registro'}
                                  />
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                  {r.patient.retinal
                                    ? `${r.patient.retinal.result} (${formatShortDateEs(r.patient.retinal.examDate)})`
                                    : 'Sin tamizaje retinal'}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="text-slate-600 dark:text-slate-400 tabular-nums">
              Mostrando <strong className="text-slate-900 dark:text-slate-100">{startExamEntry} – {endExamEntry}</strong> de{' '}
              <strong className="text-slate-900 dark:text-slate-100">{examRows.length}</strong> pacientes
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeExamPage <= 1}
                  onClick={() => setExamPage((p) => Math.max(1, p - 1))}
                  aria-label="Página anterior"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {visibleExamPageNumbers.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setExamPage(item)}
                      className={`w-8 h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        safeExamPage === item
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={safeExamPage >= totalExamPages}
                  onClick={() => setExamPage((p) => Math.min(totalExamPages, p + 1))}
                  aria-label="Página siguiente"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <select
                aria-label="Pacientes por página"
                value={examPageSize}
                onChange={(e) => setExamPageSize(Number(e.target.value))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-medium cursor-pointer"
              >
                <option value={6}>6 por página</option>
                <option value={10}>10 por página</option>
                <option value={20}>20 por página</option>
                <option value={50}>50 por página</option>
              </select>
            </div>
          </div>
        </Surface>
      )}

      {/* Quick Lab Entry Drawer */}
      <SideDrawer
        open={Boolean(labDrawerPatient)}
        onClose={() => setLabDrawerPatient(null)}
        title={labDrawerPatient ? `Registrar Examen — ${labDrawerPatient.fullName}` : 'Registrar Examen'}
        subtitle={labDrawerPatient ? `${labDrawerPatient.rutMasked} · Sector ${labDrawerPatient.sectorName}` : ''}
      >
        {labDrawerPatient && (
          <form onSubmit={handleSubmitLab} className="space-y-4 text-xs">
            <label className="block space-y-1">
              <span className="font-medium">Examen / Analito</span>
              <select
                value={labForm.analyte}
                onChange={(e) => {
                  const next = e.target.value as AnalyteType;
                  setLabForm({
                    ...labForm,
                    analyte: next,
                    unit: ANALYTE_META[next].defaultUnit,
                  });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {ENTRY_ANALYTES.map((an) => (
                  <option key={an} value={an}>
                    {ANALYTE_META[an].label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">Resultado numérico</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={labForm.valueNumeric}
                  onChange={(e) => setLabForm({ ...labForm, valueNumeric: e.target.value })}
                  placeholder="Ej. 6.8"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium">Unidad</span>
                <input
                  type="text"
                  required
                  value={labForm.unit}
                  onChange={(e) => setLabForm({ ...labForm, unit: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Fecha de toma de muestra</span>
              <input
                type="date"
                required
                value={labForm.sampledAt}
                onChange={(e) => setLabForm({ ...labForm, sampledAt: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Laboratorio de origen</span>
              <input
                type="text"
                required
                value={labForm.sourceLab}
                onChange={(e) => setLabForm({ ...labForm, sourceLab: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setLabDrawerPatient(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingLab}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingLab ? 'Guardando...' : 'Guardar Resultado'}
              </button>
            </div>
          </form>
        )}
      </SideDrawer>
    </div>
  );
}

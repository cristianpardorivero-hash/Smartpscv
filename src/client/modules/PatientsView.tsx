import React, { useEffect, useMemo, useState } from 'react';
import { flexRender } from '@tanstack/react-table';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  legacyCreateColumnHelper,
  LegacyColumnDef,
  useLegacyTable,
} from '@tanstack/react-table/legacy';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  CalendarPlus,
  CheckCircle2,
  Columns3,
  Download,
  FolderPlus,
  HeartPulse,
  RotateCcw,
  Search,
  SlidersHorizontal,
  User,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { ClinicalNeed, Patient, RoleDefinition } from '../../shared/types';
import { formatBirthDateDisplay } from '../../shared/birthDate';
import { matchesRutSearch } from '../../shared/rut';
import {
  classifyPatientCvStatus,
  CvCompensationQuickFilter,
  evaluateFootScreeningSummary,
  evaluateRetinalScreeningSummary,
} from '../../shared/rulesEngine';
import { pscvApi } from '../api';
import { PatientDrilldownFilter } from './DashboardView';
import {
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

const columnHelper = legacyCreateColumnHelper<Patient>();

const COLUMN_LABELS: Record<string, string> = {
  rutMasked: 'Identificador',
  age: 'Edad',
  sex: 'Sexo',
  programStatus: 'Estado programa',
  sectorName: 'Sector',
  diagnoses: 'Diagnósticos',
  cvRisk: 'Riesgo CV',
  ecicep: 'Estrato ECICEP',
  htaCompensated: 'Compensación HTA',
  dm2Compensated: 'Compensación DM2',
  ldlCompensated: 'Compensación LDL',
  renal: 'Etapa Renal KDIGO',
  footScreening: 'Pie Diabético',
  retinalScreening: 'Fondo de Ojo',
  lastContactAt: 'Último control',
  nextControlAt: 'Próximo control',
  openNeeds: 'Necesidades abiertas',
  responsibleName: 'Responsable',
};

export function PatientsView({
  patients,
  needs,
  cutDate,
  roleDef,
  demoMode,
  initialDrilldown,
  onClearDrilldown,
  onOpenRecord,
  onOpenQuickPatient,
  onBulkCreateCohort,
  onBulkRequestAppointment,
}: {
  patients: Patient[];
  needs: ClinicalNeed[];
  cutDate?: string;
  roleDef: RoleDefinition;
  demoMode?: boolean;
  initialDrilldown: PatientDrilldownFilter | null;
  onClearDrilldown: () => void;
  onOpenRecord: (patientId: string) => void;
  onOpenQuickPatient: (patientId: string) => void;
  onBulkCreateCohort: (name: string, patientIds: string[]) => Promise<void>;
  onBulkRequestAppointment: (patientIds: string[]) => Promise<void>;
}) {
  const effectiveCutDate = cutDate || new Date().toISOString().slice(0, 10);
  const [search, setSearch] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(Boolean(initialDrilldown));
  const [showColumnMenu, setShowColumnMenu] = useState(false);

  // Operational filters
  const [filterSex, setFilterSex] = useState('ALL');
  const [filterRurality, setFilterRurality] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('Activo');
  const [filterDiagnosis, setFilterDiagnosis] = useState(initialDrilldown?.diagnosis || 'ALL');
  const [filterRisk, setFilterRisk] = useState(initialDrilldown?.cvRisk || 'ALL');
  const [filterCvQuickStatus, setFilterCvQuickStatus] = useState<CvCompensationQuickFilter>(
    initialDrilldown?.cvQuickStatus || 'ALL'
  );
  const [filterEcicep, setFilterEcicep] = useState('ALL');
  const [filterHta, setFilterHta] = useState(initialDrilldown?.htaCompensated || 'ALL');
  const [filterDm2, setFilterDm2] = useState(initialDrilldown?.dm2Compensated || 'ALL');
  const [filterLdl, setFilterLdl] = useState(initialDrilldown?.ldlCompensated || 'ALL');
  const [filterRenalG, setFilterRenalG] = useState('ALL');
  const [filterMissedOnly, setFilterMissedOnly] = useState(Boolean(initialDrilldown?.isMissedFollowUp));
  const [filterRenalIncomplete, setFilterRenalIncomplete] = useState(Boolean(initialDrilldown?.renalIncomplete));
  const [filterWithoutSector, setFilterWithoutSector] = useState(Boolean(initialDrilldown?.withoutSector));
  const [filterSector, setFilterSector] = useState(initialDrilldown?.sectorName || 'ALL');
  const [filterOpenNeedOnly, setFilterOpenNeedOnly] = useState(Boolean(initialDrilldown?.hasOpenNeed));
  const [filterAgeGroup, setFilterAgeGroup] = useState('ALL');
  const [filterFoot, setFilterFoot] = useState<
    'ALL' | 'HAS' | 'VIGENTE' | 'VENCIDA' | 'MISSING_ALL' | 'MISSING_DM2' | 'SIN_REGISTRO'
  >('ALL');
  const [filterRetinal, setFilterRetinal] = useState<
    'ALL' | 'HAS' | 'VIGENTE' | 'VENCIDA' | 'PENDIENTE' | 'MISSING_ALL' | 'MISSING_DM2' | 'SIN_REGISTRO'
  >('ALL');

  useEffect(() => {
    if (!initialDrilldown) return;
    setShowAdvancedFilters(true);
    setFilterStatus('Activo');
    setFilterDiagnosis(initialDrilldown.diagnosis || 'ALL');
    setFilterRisk(initialDrilldown.cvRisk || 'ALL');
    setFilterCvQuickStatus(initialDrilldown.cvQuickStatus || 'ALL');
    setFilterHta(initialDrilldown.htaCompensated || 'ALL');
    setFilterDm2(initialDrilldown.dm2Compensated || 'ALL');
    setFilterLdl(initialDrilldown.ldlCompensated || 'ALL');
    setFilterMissedOnly(Boolean(initialDrilldown.isMissedFollowUp));
    setFilterRenalIncomplete(Boolean(initialDrilldown.renalIncomplete));
    setFilterWithoutSector(Boolean(initialDrilldown.withoutSector));
    setFilterSector(initialDrilldown.sectorName || 'ALL');
    setFilterOpenNeedOnly(Boolean(initialDrilldown.hasOpenNeed));
  }, [initialDrilldown]);

  const [sorting, setSorting] = useState<{ id: string; desc: boolean }[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [confirmAction, setConfirmAction] = useState<'cohort' | 'appointment' | 'export' | null>(null);
  const [cohortNameInput, setCohortNameInput] = useState('Cohorte personalizada PSCV');

  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({
    rutMasked: true,
    age: true,
    sex: false,
    programStatus: true,
    sectorName: true,
    diagnoses: true,
    cvRisk: true,
    ecicep: true,
    htaCompensated: true,
    dm2Compensated: true,
    ldlCompensated: false,
    renal: true,
    footScreening: true,
    retinalScreening: true,
    lastContactAt: true,
    nextControlAt: false,
    openNeeds: true,
    responsibleName: true,
  });

  const screeningByPatient = useMemo(() => {
    const map = new Map<
      string,
      {
        foot: ReturnType<typeof evaluateFootScreeningSummary>;
        retinal: ReturnType<typeof evaluateRetinalScreeningSummary>;
      }
    >();
    patients.forEach((p) => {
      map.set(p.id, {
        foot: evaluateFootScreeningSummary(p, effectiveCutDate),
        retinal: evaluateRetinalScreeningSummary(p, effectiveCutDate),
      });
    });
    return map;
  }, [patients, effectiveCutDate]);

  const screeningCounts = useMemo(() => {
    let footHas = 0;
    let footValid = 0;
    let footMissingAll = 0;
    let footMissingDm2 = 0;
    let retinalHas = 0;
    let retinalValid = 0;
    let retinalMissingAll = 0;
    let retinalMissingDm2 = 0;

    patients.forEach((p) => {
      if (p.programStatus !== 'Activo') return;
      const entry = screeningByPatient.get(p.id);
      if (!entry) return;
      if (entry.foot.hasAnyAssessment) footHas++;
      if (entry.foot.state === 'Vigente') footValid++;
      if (entry.foot.isMissing) {
        footMissingAll++;
        if (entry.foot.isDm2) footMissingDm2++;
      }
      if (entry.retinal.hasPerformedExam) retinalHas++;
      if (entry.retinal.state === 'Vigente') retinalValid++;
      if (entry.retinal.isMissing) {
        retinalMissingAll++;
        if (entry.retinal.isDm2) retinalMissingDm2++;
      }
    });

    return {
      footHas,
      footValid,
      footMissingAll,
      footMissingDm2,
      retinalHas,
      retinalValid,
      retinalMissingAll,
      retinalMissingDm2,
    };
  }, [patients, screeningByPatient]);

  const openNeedsByPatient = useMemo(() => {
    const map = new Map<string, ClinicalNeed[]>();
    needs
      .filter((n) => n.status === 'Abierta' || n.status === 'En gestión')
      .forEach((n) => {
        const list = map.get(n.patientId);
        if (list) list.push(n);
        else map.set(n.patientId, [n]);
      });
    return map;
  }, [needs]);

  const openNeedCounts = useMemo(() => {
    const map = new Map<string, number>();
    openNeedsByPatient.forEach((list, patientId) => map.set(patientId, list.length));
    return map;
  }, [openNeedsByPatient]);

  const patientSummary = useMemo(() => {
    let activeCount = 0;
    let htaUncomp = 0;
    let dm2Uncomp = 0;
    let highRisk = 0;
    let missedCount = 0;
    let withNeeds = 0;
    let inactiveCount = 0;

    patients.forEach((p) => {
      if (p.programStatus === 'Activo') activeCount++;
      else inactiveCount++;
      if (p.htaCompensated === 'No compensado') htaUncomp++;
      if (p.dm2Compensated === 'No compensado') dm2Uncomp++;
      if (p.cvRisk.recordedRisk === 'Alto' || p.cvRisk.recordedRisk === 'Muy Alto') highRisk++;
      if (p.isMissedFollowUp) missedCount++;
      if ((openNeedCounts.get(p.id) ?? 0) > 0) withNeeds++;
    });

    return {
      total: patients.length,
      activeCount,
      htaUncomp,
      dm2Uncomp,
      highRisk,
      missedCount,
      withNeeds,
      inactiveCount,
    };
  }, [patients, openNeedCounts]);

  const activeSegTab = useMemo(() => {
    if (filterStatus === 'INACTIVE_GROUP' || (filterStatus !== 'ALL' && filterStatus !== 'Activo')) {
      return 'inactive';
    }
    if (filterMissedOnly) return 'missed';
    if (filterOpenNeedOnly) return 'needs';
    if (filterStatus === 'Activo') return 'Activo';
    return 'ALL';
  }, [filterStatus, filterMissedOnly, filterOpenNeedOnly]);

  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (filterStatus !== 'Activo') count++;
    if (filterDiagnosis !== 'ALL') count++;
    if (filterRisk !== 'ALL') count++;
    if (filterCvQuickStatus !== 'ALL') count++;
    if (filterEcicep !== 'ALL') count++;
    if (filterHta !== 'ALL') count++;
    if (filterDm2 !== 'ALL') count++;
    if (filterLdl !== 'ALL') count++;
    if (filterRenalG !== 'ALL' || filterRenalIncomplete) count++;
    if (filterRurality !== 'ALL') count++;
    if (filterSex !== 'ALL') count++;
    if (filterAgeGroup !== 'ALL') count++;
    if (filterSector !== 'ALL' || filterWithoutSector) count++;
    return count;
  }, [
    filterStatus,
    filterDiagnosis,
    filterRisk,
    filterCvQuickStatus,
    filterEcicep,
    filterHta,
    filterDm2,
    filterLdl,
    filterRenalG,
    filterRenalIncomplete,
    filterRurality,
    filterSex,
    filterAgeGroup,
    filterSector,
    filterWithoutSector,
  ]);

  const hasAnyFilter =
    activeAdvancedFilterCount > 0 ||
    filterMissedOnly ||
    filterOpenNeedOnly ||
    filterFoot !== 'ALL' ||
    filterRetinal !== 'ALL' ||
    search.trim() !== '';

  const handleSegmentChange = (seg: string) => {
    setFilterMissedOnly(false);
    setFilterOpenNeedOnly(false);
    setFilterCvQuickStatus('ALL');
    if (seg === 'ALL') {
      setFilterStatus('ALL');
      setFilterHta('ALL');
      setFilterDm2('ALL');
      setFilterRisk('ALL');
    } else if (seg === 'Activo') {
      setFilterStatus('Activo');
      setFilterHta('ALL');
      setFilterDm2('ALL');
      setFilterRisk('ALL');
    } else if (seg === 'needs') {
      setFilterStatus('Activo');
      setFilterOpenNeedOnly(true);
    } else if (seg === 'missed') {
      setFilterStatus('ALL');
      setFilterMissedOnly(true);
    } else if (seg === 'inactive') {
      setFilterStatus('INACTIVE_GROUP');
    }
  };

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      if (
        q &&
        !p.fullName.toLowerCase().includes(q) &&
        !matchesRutSearch(p.rutMasked, q) &&
        !matchesRutSearch(p.externalEhrId, q)
      ) {
        return false;
      }
      if (filterStatus === 'INACTIVE_GROUP') {
        if (p.programStatus === 'Activo') return false;
      } else if (filterStatus !== 'ALL' && p.programStatus !== filterStatus) {
        return false;
      }
      if (filterSex !== 'ALL' && p.sex !== filterSex) return false;
      if (filterRurality !== 'ALL' && p.rurality !== filterRurality) return false;
      if (filterDiagnosis !== 'ALL' && !p.diagnoses.some((d) => d.isActive && d.category === filterDiagnosis))
        return false;
      if (filterRisk === 'HIGH_GROUP') {
        if (p.cvRisk.recordedRisk !== 'Alto' && p.cvRisk.recordedRisk !== 'Muy Alto') return false;
      } else if (filterRisk !== 'ALL' && p.cvRisk.recordedRisk !== filterRisk) {
        return false;
      }
      if (
        filterCvQuickStatus !== 'ALL' &&
        classifyPatientCvStatus(p, openNeedsByPatient.get(p.id) ?? [], effectiveCutDate) !== filterCvQuickStatus
      ) {
        return false;
      }
      if (filterEcicep !== 'ALL' && p.ecicep.stratum !== filterEcicep) return false;
      if (filterHta !== 'ALL' && p.htaCompensated !== filterHta) return false;
      if (filterDm2 !== 'ALL' && p.dm2Compensated !== filterDm2) return false;
      if (filterLdl !== 'ALL' && p.ldlCompensated !== filterLdl) return false;
      if (filterRenalG !== 'ALL' && p.renal.gStage !== filterRenalG) return false;
      if (filterMissedOnly && !p.isMissedFollowUp) return false;
      if (filterRenalIncomplete && p.renal.confirmationStatus !== 'Evaluación incompleta') return false;
      if (filterWithoutSector && p.sectorName !== 'Sin sector') return false;
      if (filterSector !== 'ALL' && p.sectorName !== filterSector) return false;
      if (filterOpenNeedOnly && (openNeedCounts.get(p.id) ?? 0) === 0) return false;
      if (filterAgeGroup === '15-64' && (p.age < 15 || p.age >= 65)) return false;
      if (filterAgeGroup === '65-79' && (p.age < 65 || p.age >= 80)) return false;
      if (filterAgeGroup === '80+' && p.age < 80) return false;

      if (filterFoot !== 'ALL' || filterRetinal !== 'ALL') {
        const scr = screeningByPatient.get(p.id);
        if (!scr) return false;
        if (filterFoot === 'HAS' && !scr.foot.hasAnyAssessment) return false;
        if (filterFoot === 'VIGENTE' && scr.foot.state !== 'Vigente') return false;
        if (filterFoot === 'VENCIDA' && scr.foot.state !== 'Vencida') return false;
        if (filterFoot === 'MISSING_ALL' && !scr.foot.isMissing) return false;
        if (filterFoot === 'MISSING_DM2' && (!scr.foot.isDm2 || !scr.foot.isMissing)) return false;
        if (filterFoot === 'SIN_REGISTRO' && scr.foot.state !== 'Sin registro') return false;

        if (filterRetinal === 'HAS' && !scr.retinal.hasPerformedExam) return false;
        if (filterRetinal === 'VIGENTE' && scr.retinal.state !== 'Vigente') return false;
        if (filterRetinal === 'VENCIDA' && scr.retinal.state !== 'Vencida') return false;
        if (filterRetinal === 'PENDIENTE' && scr.retinal.state !== 'Pendiente') return false;
        if (filterRetinal === 'MISSING_ALL' && !scr.retinal.isMissing) return false;
        if (filterRetinal === 'MISSING_DM2' && (!scr.retinal.isDm2 || !scr.retinal.isMissing)) return false;
        if (filterRetinal === 'SIN_REGISTRO' && scr.retinal.state !== 'Sin registro') return false;
      }

      return true;
    });
  }, [
    patients,
    search,
    filterStatus,
    filterSex,
    filterRurality,
    filterDiagnosis,
    filterRisk,
    filterCvQuickStatus,
    filterEcicep,
    filterHta,
    filterDm2,
    filterLdl,
    filterRenalG,
    filterMissedOnly,
    filterRenalIncomplete,
    filterWithoutSector,
    filterSector,
    filterOpenNeedOnly,
    filterAgeGroup,
    filterFoot,
    filterRetinal,
    screeningByPatient,
    openNeedCounts,
    openNeedsByPatient,
    effectiveCutDate,
  ]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectedList = useMemo(
    () => filteredPatients.filter((p) => selectedIds[p.id]).map((p) => p.id),
    [filteredPatients, selectedIds]
  );

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: 'select',
        header: ({ table: tbl }) => {
          const pageRows = tbl.getRowModel().rows.map((r) => r.original);
          const allPageSelected = pageRows.length > 0 && pageRows.every((p) => selectedIds[p.id]);
          return (
            <input
              type="checkbox"
              aria-label="Seleccionar página actual"
              checked={allPageSelected}
              onChange={(e) => {
                const next = { ...selectedIds };
                pageRows.forEach((p) => {
                  next[p.id] = e.target.checked;
                });
                setSelectedIds(next);
              }}
              className="rounded border-slate-300 dark:border-slate-700"
            />
          );
        },
        cell: (info) => (
          <input
            type="checkbox"
            aria-label={`Seleccionar a ${info.row.original.fullName}`}
            checked={Boolean(selectedIds[info.row.original.id])}
            onChange={() => toggleSelect(info.row.original.id)}
            className="rounded border-slate-300 dark:border-slate-700"
          />
        ),
      }),
      columnHelper.accessor('fullName', {
        header: 'Paciente',
        cell: (info) => (
          <div className="flex items-center gap-2.5 min-w-[205px]">
            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpenRecord(info.row.original.id)}
                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left block truncate"
              >
                {info.getValue()}
              </button>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenQuickPatient(info.row.original.id)}
                  className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                >
                  Vista rápida
                </button>
                <span>·</span>
                <span className="font-mono">{info.row.original.externalEhrId}</span>
                {info.row.original.processingBlocked && (
                  <span
                    title={info.row.original.processingBlockReason || 'Bloqueo temporal Ley N° 21.719'}
                    className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-medium text-[10px]"
                  >
                    Bloqueo ARCOP
                  </span>
                )}
              </div>
            </div>
          </div>
        ),
      }),
      columnHelper.accessor('rutMasked', {
        header: 'Identificador',
        cell: (info) => <span className="font-mono text-xs tabular-nums">{info.getValue()}</span>,
      }),
      columnHelper.accessor('age', {
        header: 'Edad / F. Nac.',
        cell: (info) => (
          <div className="font-mono text-xs tabular-nums">
            <div>{info.getValue()} a</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {formatBirthDateDisplay(info.row.original.birthDate)}
            </div>
          </div>
        ),
      }),
      columnHelper.accessor('sex', {
        header: 'Sexo',
        cell: (info) => <span className="text-xs">{info.getValue()}</span>,
      }),
      columnHelper.accessor('programStatus', {
        header: 'Estado',
        cell: (info) => {
          const val = info.getValue();
          return (
            <StatusIndicator
              tone={val === 'Activo' ? 'success' : val === 'Fallecido' ? 'danger' : 'neutral'}
              label={val}
            />
          );
        },
      }),
      columnHelper.accessor('sectorName', {
        header: 'Sector',
        cell: (info) => (
          <div className="text-xs">
            <div>{info.getValue()}</div>
            <div className="text-[11px] text-slate-500">{info.row.original.rurality}</div>
          </div>
        ),
      }),
      columnHelper.accessor((row) => row.diagnoses.map((d) => d.category).join(', '), {
        id: 'diagnoses',
        header: 'Diagnósticos',
        cell: (info) => <span className="text-xs text-slate-700 dark:text-slate-300">{info.getValue()}</span>,
      }),
      columnHelper.accessor((row) => row.cvRisk.recordedRisk, {
        id: 'cvRisk',
        header: 'Riesgo CV',
        cell: (info) => {
          const val = info.getValue();
          const tone =
            val === 'Muy Alto' || val === 'Alto'
              ? 'danger'
              : val === 'Moderado'
              ? 'warning'
              : val === 'Bajo'
              ? 'success'
              : 'neutral';
          return <StatusIndicator tone={tone} label={val} />;
        },
      }),
      columnHelper.accessor((row) => row.ecicep.stratum, {
        id: 'ecicep',
        header: 'ECICEP',
        cell: (info) => <span className="font-mono text-xs font-medium">{info.getValue()}</span>,
      }),
      columnHelper.accessor('htaCompensated', {
        header: 'HTA',
        cell: (info) => {
          const v = info.getValue();
          return (
            <StatusIndicator
              tone={v === 'Compensado' ? 'success' : v === 'No compensado' ? 'danger' : 'neutral'}
              label={v}
            />
          );
        },
      }),
      columnHelper.accessor('dm2Compensated', {
        header: 'DM2',
        cell: (info) => {
          const v = info.getValue();
          return (
            <StatusIndicator
              tone={v === 'Compensado' ? 'success' : v === 'No compensado' ? 'danger' : 'neutral'}
              label={v}
            />
          );
        },
      }),
      columnHelper.accessor('ldlCompensated', {
        header: 'LDL',
        cell: (info) => {
          const v = info.getValue();
          return (
            <StatusIndicator
              tone={v === 'Compensado' ? 'success' : v === 'No compensado' ? 'warning' : 'neutral'}
              label={v}
            />
          );
        },
      }),
      columnHelper.accessor((row) => `${row.renal.gStage}/${row.renal.aStage}`, {
        id: 'renal',
        header: 'Renal',
        cell: (info) => <span className="font-mono text-xs">{info.getValue()}</span>,
      }),
      columnHelper.accessor(
        (row) => {
          const foot = screeningByPatient.get(row.id)?.foot;
          if (!foot) return 'Sin registro';
          return foot.state === 'Vigente'
            ? `Vigente (${foot.riskLabel})`
            : foot.state === 'Vencida'
            ? `Vencida (${foot.riskLabel})`
            : foot.isDm2
            ? 'Falta (DM2)'
            : 'Sin registro';
        },
        {
          id: 'footScreening',
          header: 'Pie Diabético',
          cell: (info) => {
            const foot = screeningByPatient.get(info.row.original.id)?.foot;
            if (!foot) return <StatusIndicator tone="neutral" label="Sin registro" />;
            const tone =
              foot.state === 'Vigente'
                ? 'success'
                : foot.state === 'Vencida'
                ? 'danger'
                : foot.isDm2
                ? 'warning'
                : 'neutral';
            const label =
              foot.state === 'Vigente'
                ? foot.riskLabel
                : foot.state === 'Vencida'
                ? `Vencida · ${foot.riskLabel}`
                : foot.isDm2
                ? 'Falta (DM2)'
                : 'Sin registro';
            return (
              <div className="space-y-0.5">
                <StatusIndicator tone={tone} label={label} />
                {foot.assessedAt && (
                  <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {foot.assessedAt.slice(0, 10)}
                  </div>
                )}
              </div>
            );
          },
        }
      ),
      columnHelper.accessor(
        (row) => {
          const ret = screeningByPatient.get(row.id)?.retinal;
          if (!ret) return 'Sin registro';
          return ret.state === 'Sin registro' && ret.isDm2 ? 'Falta (DM2)' : ret.statusLabel;
        },
        {
          id: 'retinalScreening',
          header: 'Fondo de Ojo',
          cell: (info) => {
            const ret = screeningByPatient.get(info.row.original.id)?.retinal;
            if (!ret) return <StatusIndicator tone="neutral" label="Sin registro" />;
            const tone =
              ret.state === 'Vigente'
                ? 'success'
                : ret.state === 'Vencida'
                ? 'danger'
                : ret.state === 'Pendiente' || ret.isDm2
                ? 'warning'
                : 'neutral';
            const label = ret.state === 'Sin registro' && ret.isDm2 ? 'Falta (DM2)' : ret.statusLabel;
            return (
              <div className="space-y-0.5">
                <StatusIndicator tone={tone} label={label} />
                {ret.examDate && (
                  <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {ret.examDate.slice(0, 10)}
                  </div>
                )}
              </div>
            );
          },
        }
      ),
      columnHelper.accessor('lastContactAt', {
        header: 'Último control',
        cell: (info) => <span className="font-mono text-xs tabular-nums">{info.getValue().slice(0, 10)}</span>,
      }),
      columnHelper.accessor('nextControlAt', {
        header: 'Próximo control',
        cell: (info) => (
          <span className="font-mono text-xs tabular-nums">{info.getValue() || 'Sin cita'}</span>
        ),
      }),
      columnHelper.accessor((row) => openNeedCounts.get(row.id) ?? 0, {
        id: 'openNeeds',
        header: 'Necesidades',
        cell: (info) => {
          const cnt = info.getValue();
          return (
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                cnt > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400'
              }`}
            >
              {cnt}
            </span>
          );
        },
      }),
      columnHelper.accessor('responsibleName', {
        header: 'Responsable',
        cell: (info) => <span className="text-xs text-slate-600 dark:text-slate-400">{info.getValue()}</span>,
      }),
    ],
    [selectedIds, openNeedCounts, screeningByPatient, onOpenRecord, onOpenQuickPatient]
  );

  const table = useLegacyTable({
    data: filteredPatients,
    columns: columns as LegacyColumnDef<Patient, any>[],
    state: {
      sorting,
      columnVisibility,
    },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: { pageIndex: 0, pageSize: 12 },
    },
  });

  const handleExportExcel = async () => {
    const list = selectedList.length > 0 ? filteredPatients.filter((p) => selectedIds[p.id]) : filteredPatients;
    try {
      await pscvApi.downloadServerPatientsXlsx({
        cutDate: effectiveCutDate,
        filename: `nomina_pscv_filtrada_${effectiveCutDate}.xlsx`,
        patientIds: list.map((p) => p.id),
      });
    } finally {
      setConfirmAction(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setFilterSex('ALL');
    setFilterRurality('ALL');
    setFilterStatus('Activo');
    setFilterDiagnosis('ALL');
    setFilterRisk('ALL');
    setFilterCvQuickStatus('ALL');
    setFilterEcicep('ALL');
    setFilterHta('ALL');
    setFilterDm2('ALL');
    setFilterLdl('ALL');
    setFilterRenalG('ALL');
    setFilterMissedOnly(false);
    setFilterRenalIncomplete(false);
    setFilterWithoutSector(false);
    setFilterSector('ALL');
    setFilterOpenNeedOnly(false);
    setFilterAgeGroup('ALL');
    setFilterFoot('ALL');
    setFilterRetinal('ALL');
    onClearDrilldown();
  };

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<Users className="w-5 h-5" />}
        title="Gestión Avanzada de Pacientes"
        description={`Mostrando ${filteredPatients.length} de ${patients.length} ${demoMode ? 'pacientes sintéticos' : 'pacientes'} · Sin eliminación física desde vista operativa.`}
        actions={
          roleDef.canExportNominal && (
            <button
              type="button"
              onClick={() => setConfirmAction('export')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 shadow-xs whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar Nómina
            </button>
          )
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <SummaryStatCard
            label="Activos bajo control"
            value={patientSummary.activeCount}
            tone="emerald"
            icon={<UserCheck className="w-4 h-4" />}
            active={filterStatus === 'Activo' && !filterOpenNeedOnly && !filterMissedOnly}
            onClick={() => handleSegmentChange('Activo')}
          />
          <SummaryStatCard
            label="HTA No compensada"
            value={patientSummary.htaUncomp}
            tone="rose"
            icon={<HeartPulse className="w-4 h-4" />}
            active={filterHta === 'No compensado'}
            onClick={() =>
              setFilterHta((prev) => (prev === 'No compensado' ? 'ALL' : 'No compensado'))
            }
          />
          <SummaryStatCard
            label="DM2 No compensada"
            value={patientSummary.dm2Uncomp}
            tone="amber"
            icon={<Activity className="w-4 h-4" />}
            active={filterDm2 === 'No compensado'}
            onClick={() =>
              setFilterDm2((prev) => (prev === 'No compensado' ? 'ALL' : 'No compensado'))
            }
          />
          <SummaryStatCard
            label="Riesgo Alto / Muy Alto"
            value={patientSummary.highRisk}
            tone="sky"
            icon={<AlertTriangle className="w-4 h-4" />}
            active={filterRisk === 'HIGH_GROUP'}
            onClick={() =>
              setFilterRisk((prev) => (prev === 'HIGH_GROUP' ? 'ALL' : 'HIGH_GROUP'))
            }
          />
          <SummaryStatCard
            label="Inasistentes activos"
            value={patientSummary.missedCount}
            tone="rose"
            icon={<UserX className="w-4 h-4" />}
            active={filterMissedOnly}
            onClick={() => setFilterMissedOnly((prev) => !prev)}
          />
        </div>
      </ModuleHeader>

      {initialDrilldown && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs">
          <span className="text-rose-900 dark:text-rose-200">
            Nómina filtrada desde Dashboard: <strong>{initialDrilldown.label}</strong>
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-rose-800 dark:text-rose-300 font-medium hover:underline"
          >
            <X className="w-3.5 h-3.5" /> Limpiar filtro
          </button>
        </div>
      )}

      {/* Segmented Tabs + Search + Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          value={activeSegTab}
          onChange={handleSegmentChange}
          items={[
            { id: 'ALL', label: 'Todos', count: patientSummary.total },
            {
              id: 'Activo',
              label: 'Activos',
              count: patientSummary.activeCount,
              dotColorClass: 'bg-emerald-500',
            },
            {
              id: 'needs',
              label: 'Con necesidades',
              count: patientSummary.withNeeds,
              dotColorClass: 'bg-amber-500',
            },
            {
              id: 'missed',
              label: 'Inasistentes',
              count: patientSummary.missedCount,
              dotColorClass: 'bg-rose-500',
            },
            {
              id: 'inactive',
              label: 'Inactivos / Egr.',
              count: patientSummary.inactiveCount,
              dotColorClass: 'bg-slate-400',
            },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nombre, RUT o ID SIDRA..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap tabular-nums ${
              showAdvancedFilters || activeAdvancedFilterCount > 0
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filtros{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColumnMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Columns3 className="w-3.5 h-3.5" />
              Columnas
            </button>
            {showColumnMenu && (
              <div className="absolute right-0 mt-1.5 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 z-30 space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-slate-100 pb-1 border-b border-slate-100 dark:border-slate-800">
                  <span>Columnas visibles</span>
                  <button
                    type="button"
                    onClick={() => setShowColumnMenu(false)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {Object.keys(columnVisibility).map((colKey) => (
                  <label key={colKey} className="flex items-center gap-2 cursor-pointer py-0.5">
                    <input
                      type="checkbox"
                      checked={Boolean(columnVisibility[colKey])}
                      onChange={(e) =>
                        setColumnVisibility((prev) => ({ ...prev, [colKey]: e.target.checked }))
                      }
                    />
                    <span>{COLUMN_LABELS[colKey] || colKey}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Screening & Priority Toggles Strip */}
      <Surface className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            Tamizajes DM2:
          </span>
          <select
            aria-label="Filtrar por evaluación de Pie Diabético"
            value={filterFoot}
            onChange={(e) => setFilterFoot(e.target.value as typeof filterFoot)}
            className={`h-8 px-2.5 rounded-lg border text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
              filterFoot !== 'ALL'
                ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 font-medium'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
            }`}
          >
            <option value="ALL">Pie Diabético: Todos</option>
            <option value="HAS">Tuvieron eval. Pie ({screeningCounts.footHas})</option>
            <option value="VIGENTE">Eval. Pie vigente ({screeningCounts.footValid})</option>
            <option value="VENCIDA">Eval. Pie vencida</option>
            <option value="MISSING_DM2">DM2 sin eval. Pie vigente ({screeningCounts.footMissingDm2})</option>
            <option value="MISSING_ALL">Les falta eval. Pie — todos ({screeningCounts.footMissingAll})</option>
            <option value="SIN_REGISTRO">Sin registro eval. Pie</option>
          </select>

          <select
            aria-label="Filtrar por Fondo de Ojo"
            value={filterRetinal}
            onChange={(e) => setFilterRetinal(e.target.value as typeof filterRetinal)}
            className={`h-8 px-2.5 rounded-lg border text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
              filterRetinal !== 'ALL'
                ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 font-medium'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200'
            }`}
          >
            <option value="ALL">Fondo de Ojo: Todos</option>
            <option value="HAS">Tienen Fondo de Ojo ({screeningCounts.retinalHas})</option>
            <option value="VIGENTE">Fondo de Ojo vigente ({screeningCounts.retinalValid})</option>
            <option value="VENCIDA">Fondo de Ojo vencido / no vigente</option>
            <option value="PENDIENTE">Fondo de Ojo solicitado / pendiente</option>
            <option value="MISSING_DM2">DM2 sin Fondo de Ojo vigente ({screeningCounts.retinalMissingDm2})</option>
            <option value="MISSING_ALL">Les falta Fondo de Ojo — todos ({screeningCounts.retinalMissingAll})</option>
            <option value="SIN_REGISTRO">Sin registro Fondo de Ojo</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={filterMissedOnly}
            onClick={() => setFilterMissedOnly((v) => !v)}
            className={`h-8 px-3 rounded-lg border text-xs font-medium transition-colors tabular-nums ${
              filterMissedOnly
                ? 'border-rose-400 dark:border-rose-600 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Solo inasistentes ({patientSummary.missedCount})
          </button>

          <button
            type="button"
            aria-pressed={filterOpenNeedOnly}
            onClick={() => setFilterOpenNeedOnly((v) => !v)}
            className={`h-8 px-3 rounded-lg border text-xs font-medium transition-colors tabular-nums ${
              filterOpenNeedOnly
                ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Con necesidades abiertas ({patientSummary.withNeeds})
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-rose-700 dark:text-rose-300 font-medium hover:bg-rose-50/70 dark:hover:bg-rose-950/30 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar
            </button>
          )}
        </div>
      </Surface>

      {selectedList.length > 0 && (
        <Surface className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900 dark:text-indigo-200 tabular-nums">
            <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>{selectedList.length} paciente(s) seleccionado(s) para gestión masiva</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setConfirmAction('cohort')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Crear Cohorte
            </button>
            {roleDef.canManageAppointments && (
              <button
                type="button"
                onClick={() => setConfirmAction('appointment')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-700 text-white hover:bg-rose-800"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                Solicitar Citación Masiva
              </button>
            )}
          </div>
        </Surface>
      )}

      {showAdvancedFilters && (
        <Surface className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Filtros clínicos y territoriales
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {activeAdvancedFilterCount === 0
                  ? 'Vista estándar (Activos)'
                  : `${activeAdvancedFilterCount} filtro(s) aplicado(s)`}
              </span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                {filteredPatients.length} resultado(s)
              </span>
            </div>

            <button
              type="button"
              disabled={!hasAnyFilter}
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restablecer filtros
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Estado en programa
              </label>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterStatus !== 'Activo'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos los estados</option>
                <option value="Activo">Activo (Vigente)</option>
                <option value="Fallecido">Fallecido</option>
                <option value="Trasladado">Trasladado</option>
                <option value="Abandono">Abandono</option>
                <option value="Pasivo">Pasivo</option>
                <option value="Alta clínica">Alta clínica</option>
                <option value="Derivado nivel secundario">Derivado nivel sec.</option>
                <option value="Rechazo voluntario">Rechazo voluntario</option>
                <option value="Egresado">Egresado (Otro)</option>
                <option value="INACTIVE_GROUP">Inactivos / Egresados (Todos)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Diagnóstico
              </label>
              <select
                value={filterDiagnosis}
                onChange={(e) => setFilterDiagnosis(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterDiagnosis !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="HTA">HTA</option>
                <option value="DM2">DM2</option>
                <option value="Dislipidemia">Dislipidemia</option>
                <option value="ERC">ERC</option>
                <option value="IAM">IAM (Prev. Sec.)</option>
                <option value="ACV">ACV (Prev. Sec.)</option>
                <option value="IC">IC (Insuf. Cardíaca)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Riesgo Cardiovascular
              </label>
              <select
                value={filterRisk}
                onChange={(e) => setFilterRisk(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterRisk !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="HIGH_GROUP">Alto y Muy Alto</option>
                <option value="Bajo">Bajo</option>
                <option value="Moderado">Moderado</option>
                <option value="Alto">Alto</option>
                <option value="Muy Alto">Muy Alto</option>
                <option value="No evaluable">No evaluable</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Estado RCV
              </label>
              <select
                value={filterCvQuickStatus}
                onChange={(e) => setFilterCvQuickStatus(e.target.value as CvCompensationQuickFilter)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterCvQuickStatus !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="COMPENSADO">Riesgo CV compensado</option>
                <option value="EN_SEGUIMIENTO">En seguimiento</option>
                <option value="ALTA_SOSPECHA">Alta sospecha descomp.</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Compensación HTA
              </label>
              <select
                value={filterHta}
                onChange={(e) => setFilterHta(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterHta !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="Compensado">Compensado</option>
                <option value="No compensado">No compensado</option>
                <option value="No evaluable">No evaluable</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Compensación DM2
              </label>
              <select
                value={filterDm2}
                onChange={(e) => setFilterDm2(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterDm2 !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="Compensado">Compensado</option>
                <option value="No compensado">No compensado</option>
                <option value="No evaluable">No evaluable</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Compensación LDL
              </label>
              <select
                value={filterLdl}
                onChange={(e) => setFilterLdl(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterLdl !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="Compensado">Compensado</option>
                <option value="No compensado">No compensado</option>
                <option value="No evaluable">No evaluable</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Etapa Renal KDIGO
              </label>
              <select
                value={filterRenalIncomplete ? 'INCOMPLETE' : filterRenalG}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'INCOMPLETE') {
                    setFilterRenalIncomplete(true);
                    setFilterRenalG('ALL');
                  } else {
                    setFilterRenalIncomplete(false);
                    setFilterRenalG(val);
                  }
                }}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterRenalG !== 'ALL' || filterRenalIncomplete
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todas</option>
                <option value="INCOMPLETE">Evaluación incompleta</option>
                <option value="G1">G1</option>
                <option value="G2">G2</option>
                <option value="G3a">G3a</option>
                <option value="G3b">G3b</option>
                <option value="G4">G4</option>
                <option value="G5">G5</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Estrato ECICEP
              </label>
              <select
                value={filterEcicep}
                onChange={(e) => setFilterEcicep(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterEcicep !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="G0">G0</option>
                <option value="G1">G1</option>
                <option value="G2">G2</option>
                <option value="G3">G3</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Grupo etario
              </label>
              <select
                value={filterAgeGroup}
                onChange={(e) => setFilterAgeGroup(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterAgeGroup !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todas las edades</option>
                <option value="15-64">15–64 años</option>
                <option value="65-79">65–79 años</option>
                <option value="80+">80 y más años</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Sexo
              </label>
              <select
                value={filterSex}
                onChange={(e) => setFilterSex(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterSex !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todos</option>
                <option value="Femenino">Femenino</option>
                <option value="Masculino">Masculino</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Ruralidad
              </label>
              <select
                value={filterRurality}
                onChange={(e) => setFilterRurality(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                  filterRurality !== 'ALL'
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                }`}
              >
                <option value="ALL">Todas</option>
                <option value="Urbano">Urbano</option>
                <option value="Rural">Rural</option>
              </select>
            </div>
          </div>
        </Surface>
      )}

      {/* Data Table */}
      <Surface className="overflow-hidden">
        {filteredPatients.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No existen pacientes que coincidan con los filtros"
              description="Ajuste los criterios clínicos, territoriales o de búsqueda rápida para visualizar registros."
              actionLabel="Restablecer filtros"
              onAction={resetFilters}
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr
                      key={hg.id}
                      className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400"
                    >
                      {hg.headers.map((header) => (
                        <th key={header.id} className="py-3 px-3 whitespace-nowrap">
                          {header.isPlaceholder ? null : header.column.getCanSort() ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 uppercase"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="w-3 h-3 opacity-50" />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="py-3 px-3 whitespace-nowrap">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={table.getState().pagination.pageIndex + 1}
              totalPages={table.getPageCount()}
              pageSize={table.getState().pagination.pageSize}
              totalItems={filteredPatients.length}
              itemLabel="pacientes"
              pageSizeOptions={[10, 12, 20, 50]}
              onPageChange={(nextPage) => table.setPageIndex(nextPage - 1)}
              onPageSizeChange={(size) => {
                table.setPageSize(size);
                table.setPageIndex(0);
              }}
            />
          </>
        )}
      </Surface>

      {/* Confirm dialogs for bulk & export actions */}
      <ConfirmDialog
        open={confirmAction === 'export'}
        title="Exportar Nómina Autorizada"
        message={`Se exportará una nómina en formato Excel con ${
          selectedList.length > 0 ? selectedList.length : filteredPatients.length
        } ${demoMode ? 'pacientes sintéticos' : 'pacientes'} conforme a los filtros activos. Esta acción quedará registrada en auditoría.`}
        confirmLabel="Exportar Excel"
        onConfirm={handleExportExcel}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === 'appointment'}
        title="Solicitar Citación Masiva"
        message={`Se generarán solicitudes de citación deduplicadas para ${selectedList.length} pacientes en el flujo de Agenda y Citas (no se agendan automáticamente sin confirmación de SOME).`}
        confirmLabel="Generar Solicitudes"
        onConfirm={async () => {
          await onBulkRequestAppointment(selectedList);
          setSelectedIds({});
          setConfirmAction(null);
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ModalDialog
        open={confirmAction === 'cohort'}
        onClose={() => setConfirmAction(null)}
        title={`Crear Cohorte Histórica (${selectedList.length} pacientes)`}
        subtitle="La instantánea conservará exactamente los pacientes seleccionados"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <input
            type="text"
            value={cohortNameInput}
            onChange={(e) => setCohortNameInput(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            placeholder="Nombre de la cohorte"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                await onBulkCreateCohort(cohortNameInput, selectedList);
                setSelectedIds({});
                setConfirmAction(null);
              }}
              className="px-3.5 py-2 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Guardar Cohorte
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

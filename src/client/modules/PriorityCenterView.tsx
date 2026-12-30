import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Droplets,
  Eye,
  FlaskConical,
  Footprints,
  HeartPulse,
  Layers,
  ListTodo,
  Pill,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import {
  Appointment,
  ClinicalNeed,
  NeedPriority,
  NeedStatus,
  Patient,
  RoleDefinition,
  UserAccount,
} from '../../shared/types';
import { pscvApi } from '../api';
import { matchesRutSearch } from '../../shared/rut';
import {
  EmptyState,
  SideDrawer,
  StatusIndicator,
  Surface,
} from '../components/ui';

type PatientSegmentTab = 'ALL' | 'HIGH' | 'PENDING' | 'NO_PENDING';
type SortKey = 'priority' | 'dueDate' | 'needsCount' | 'progress' | 'name';

const PRIORITY_WEIGHT: Record<NeedPriority, number> = {
  'Evaluación inmediata conforme a protocolo': 5,
  'Alta prioridad': 4,
  Preferente: 3,
  Programable: 2,
  Preventiva: 1,
};

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatShortDateEs(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Sin fecha';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return clean;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = parts[2];
  if (monthIdx < 0 || monthIdx > 11) return clean;
  return `${day}-${MONTHS_ES[monthIdx]}-${year}`;
}

function computeRelativeDaysLabel(
  targetIso: string | null | undefined,
  referenceIso: string
): { label: string; isOverdue: boolean; diffDays: number } {
  if (!targetIso) return { label: 'Sin plazo', isOverdue: false, diffDays: 9999 };
  const t = new Date(`${targetIso.slice(0, 10)}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(t) || Number.isNaN(ref)) {
    return { label: '', isOverdue: false, diffDays: 9999 };
  }
  const diffDays = Math.round((t - ref) / 86_400_000);
  if (diffDays === 0) return { label: '(hoy)', isOverdue: false, diffDays: 0 };
  if (diffDays > 0) return { label: `(en ${diffDays} ${diffDays === 1 ? 'día' : 'días'})`, isOverdue: false, diffDays };
  const abs = Math.abs(diffDays);
  return { label: `(atraso ${abs} d)`, isOverdue: true, diffDays };
}

function getNeedVisualIcon(needType: string) {
  const lower = needType.toLowerCase();
  if (lower.includes('pa') || lower.includes('hta') || lower.includes('presión') || lower.includes('cardio')) {
    return <HeartPulse className="w-3.5 h-3.5 shrink-0" />;
  }
  if (lower.includes('hba1c') || lower.includes('glic') || lower.includes('dm2') || lower.includes('diabetes')) {
    return <Droplets className="w-3.5 h-3.5 shrink-0" />;
  }
  if (lower.includes('renal') || lower.includes('vfg') || lower.includes('rac') || lower.includes('nefrop')) {
    return <Activity className="w-3.5 h-3.5 shrink-0" />;
  }
  if (lower.includes('ojo') || lower.includes('retino') || lower.includes('oftalm')) {
    return <Eye className="w-3.5 h-3.5 shrink-0" />;
  }
  if (lower.includes('pie') || lower.includes('ulcer') || lower.includes('podolog')) {
    return <Footprints className="w-3.5 h-3.5 shrink-0" />;
  }
  if (lower.includes('ldl') || lower.includes('lip') || lower.includes('lab') || lower.includes('examen')) {
    return <FlaskConical className="w-3.5 h-3.5 shrink-0" />;
  }
  if (lower.includes('fofar') || lower.includes('farmac') || lower.includes('receta') || lower.includes('adher')) {
    return <Pill className="w-3.5 h-3.5 shrink-0" />;
  }
  return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
}

interface PatientPriorityRow {
  patient: Patient;
  allNeeds: ClinicalNeed[];
  activeNeeds: ClinicalNeed[];
  totalNeedsCount: number;
  highCount: number;
  preferenteCount: number;
  programableCount: number;
  completedCount: number;
  rowLevel: 'Alta' | 'Preferente' | 'Programable' | 'En seguimiento';
  priorityRank: number;
  topAlerts: ClinicalNeed[];
  extraAlertsCount: number;
  nextDueDate: string | null;
  relativeDue: { label: string; isOverdue: boolean; diffDays: number };
  responsibleName: string;
  planProgressPct: number;
}

export function PriorityCenterView({
  patients,
  needs,
  appointments = [],
  users = [],
  cutDate = new Date().toISOString().slice(0, 10),
  roleDef,
  onNeedUpdated,
  onOpenQuickPatient,
  onRequestAppointment,
}: {
  patients: Patient[];
  needs: ClinicalNeed[];
  appointments?: Appointment[];
  users?: UserAccount[];
  cutDate?: string;
  roleDef: RoleDefinition;
  onNeedUpdated: (need?: ClinicalNeed) => void;
  onOpenQuickPatient: (patientId: string) => void;
  onRequestAppointment: (patient: Patient, need: ClinicalNeed) => void;
}) {
  const [segmentTab, setSegmentTab] = useState<PatientSegmentTab>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [validationFilter, setValidationFilter] = useState<'ALL' | 'VALIDATED' | 'UNVALIDATED'>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('priority');
  const [viewMode, setViewMode] = useState<'consolidated' | 'individual'>('consolidated');
  const [expandedPatientIds, setExpandedPatientIds] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const [editingNeed, setEditingNeed] = useState<ClinicalNeed | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [justification, setJustification] = useState('');
  const [nextStatus, setNextStatus] = useState<NeedStatus>('En gestión');
  const [nextResponsible, setNextResponsible] = useState('');
  const [busyNeedId, setBusyNeedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const sectors = useMemo(
    () => Array.from(new Set(patients.map((p) => p.sectorName).filter(Boolean))).sort(),
    [patients]
  );

  const professionalOptions = useMemo(() => {
    const names = new Set<string>(users.map((u) => u.fullName));
    needs.forEach((n) => names.add(n.responsibleName));
    return Array.from(names).sort();
  }, [users, needs]);

  const isNeedAlreadyScheduled = (n: ClinicalNeed) => {
    if (n.status === 'Citada') return true;
    return appointments.some(
      (a) =>
        (a.id === n.linkedAppointmentId ||
          (a.patientId === n.patientId && a.appointmentType === n.needType)) &&
        a.lifecycleState !== 'Cancelación' &&
        a.lifecycleState !== 'Atención realizada'
    );
  };

  // Top 5 Summary KPI metrics across workspace clinical needs & patients
  const kpiSummary = useMemo(() => {
    let highPriorityCount = 0;
    let pendingCount = 0;
    let programmableCount = 0;
    let completedCount = 0;

    needs.forEach((n) => {
      if (n.status === 'Resuelta' || n.status === 'Descartada' || n.status === 'Derivada') {
        completedCount++;
        return;
      }
      if (n.priority === 'Evaluación inmediata conforme a protocolo' || n.priority === 'Alta prioridad') {
        highPriorityCount++;
      } else if (n.priority === 'Preferente') {
        pendingCount++;
      } else {
        programmableCount++;
      }
    });

    return {
      highPriorityCount,
      pendingCount,
      programmableCount,
      completedCount,
      patientsCount: patients.length,
    };
  }, [needs, patients.length]);

  // Group needs by patient and compute consolidated row metrics
  const allPatientRows = useMemo<PatientPriorityRow[]>(() => {
    const needsByPatient = new Map<string, ClinicalNeed[]>();
    needs.forEach((n) => {
      if (statusFilter !== 'ALL' && n.status !== statusFilter) return;
      if (validationFilter === 'VALIDATED' && !n.validatedBy) return;
      if (validationFilter === 'UNVALIDATED' && Boolean(n.validatedBy)) return;
      const arr = needsByPatient.get(n.patientId) ?? [];
      arr.push(n);
      needsByPatient.set(n.patientId, arr);
    });

    return patients
      .filter((p) => sectorFilter === 'ALL' || p.sectorName === sectorFilter)
      .map((patient) => {
        const pNeeds = [...(needsByPatient.get(patient.id) ?? [])].sort(
          (a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
        );
        const activeNeeds = pNeeds.filter(
          (n) => n.status === 'Abierta' || n.status === 'En gestión' || n.status === 'Citada'
        );

        let highCount = 0;
        let preferenteCount = 0;
        let programableCount = 0;
        let completedCount = 0;

        pNeeds.forEach((n) => {
          const isClosed = n.status === 'Resuelta' || n.status === 'Descartada' || n.status === 'Derivada';
          if (isClosed) {
            completedCount++;
          } else if (
            n.priority === 'Evaluación inmediata conforme a protocolo' ||
            n.priority === 'Alta prioridad'
          ) {
            highCount++;
          } else if (n.priority === 'Preferente') {
            preferenteCount++;
          } else {
            programableCount++;
          }
        });

        let rowLevel: PatientPriorityRow['rowLevel'] = 'En seguimiento';
        let priorityRank = 1;
        if (highCount > 0) {
          rowLevel = 'Alta';
          priorityRank = 4;
        } else if (preferenteCount > 0) {
          rowLevel = 'Preferente';
          priorityRank = 3;
        } else if (programableCount > 0) {
          rowLevel = 'Programable';
          priorityRank = 2;
        }

        const alertSource = activeNeeds.length > 0 ? activeNeeds : pNeeds;
        const topAlerts = alertSource.slice(0, 2);
        const extraAlertsCount = Math.max(0, alertSource.length - 2);

        const dueDates = alertSource
          .map((n) => n.recommendedEvalAt)
          .filter(Boolean)
          .sort();
        const nextDueDate = dueDates[0] ?? patient.nextControlAt ?? null;
        const relativeDue = computeRelativeDaysLabel(nextDueDate, cutDate);

        const responsibleName =
          alertSource[0]?.responsibleName || patient.ecicep?.caseManagerName || 'Equipo PSCV';

        let planProgressPct = 100;
        if (pNeeds.length > 0) {
          const scoreSum = pNeeds.reduce((acc, n) => {
            if (n.status === 'Resuelta' || n.status === 'Derivada' || n.status === 'Descartada') return acc + 1;
            if (n.status === 'Citada') return acc + 0.75;
            if (n.status === 'En gestión' || n.validatedBy) return acc + 0.5;
            return acc + 0.15;
          }, 0);
          planProgressPct = Math.min(100, Math.max(5, Math.round((scoreSum / pNeeds.length) * 100)));
        }

        return {
          patient,
          allNeeds: pNeeds,
          activeNeeds,
          totalNeedsCount: pNeeds.length,
          highCount,
          preferenteCount,
          programableCount,
          completedCount,
          rowLevel,
          priorityRank,
          topAlerts,
          extraAlertsCount,
          nextDueDate,
          relativeDue,
          responsibleName,
          planProgressPct,
        };
      });
  }, [patients, needs, sectorFilter, statusFilter, validationFilter, cutDate]);

  // Segment pill counts
  const segmentCounts = useMemo(() => {
    let high = 0;
    let pending = 0;
    let noPending = 0;
    allPatientRows.forEach((r) => {
      if (r.rowLevel === 'Alta') high++;
      else if (r.rowLevel === 'Preferente' || r.rowLevel === 'Programable') pending++;
      else noPending++;
    });
    return {
      all: allPatientRows.length,
      high,
      pending,
      noPending,
    };
  }, [allPatientRows]);

  // Filter & sort consolidated rows
  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = allPatientRows.filter((row) => {
      if (segmentTab === 'HIGH' && row.rowLevel !== 'Alta') return false;
      if (segmentTab === 'PENDING' && row.rowLevel !== 'Preferente' && row.rowLevel !== 'Programable') {
        return false;
      }
      if (segmentTab === 'NO_PENDING' && row.rowLevel !== 'En seguimiento') return false;

      if (q) {
        const matchPatient =
          row.patient.fullName.toLowerCase().includes(q) ||
          matchesRutSearch(row.patient.rutMasked, q) ||
          row.responsibleName.toLowerCase().includes(q);
        const matchNeed = row.allNeeds.some(
          (n) => n.needType.toLowerCase().includes(q) || n.ruleCode.toLowerCase().includes(q)
        );
        if (!matchPatient && !matchNeed) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'priority') {
        if (b.priorityRank !== a.priorityRank) return b.priorityRank - a.priorityRank;
        if (b.highCount !== a.highCount) return b.highCount - a.highCount;
        if (b.totalNeedsCount !== a.totalNeedsCount) return b.totalNeedsCount - a.totalNeedsCount;
        return a.relativeDue.diffDays - b.relativeDue.diffDays;
      }
      if (sortBy === 'dueDate') {
        return a.relativeDue.diffDays - b.relativeDue.diffDays;
      }
      if (sortBy === 'needsCount') {
        return b.totalNeedsCount - a.totalNeedsCount;
      }
      if (sortBy === 'progress') {
        return a.planProgressPct - b.planProgressPct;
      }
      return a.patient.fullName.localeCompare(b.patient.fullName, 'es');
    });

    return list;
  }, [allPatientRows, segmentTab, searchTerm, sortBy]);

  // Flat needs list when switched to individual mode
  const filteredFlatNeeds = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return needs
      .filter((n) => {
        const pat = patientMap.get(n.patientId);
        if (sectorFilter !== 'ALL' && n.sectorName !== sectorFilter) return false;
        if (statusFilter !== 'ALL' && n.status !== statusFilter) return false;
        if (validationFilter === 'VALIDATED' && !n.validatedBy) return false;
        if (validationFilter === 'UNVALIDATED' && Boolean(n.validatedBy)) return false;
        if (segmentTab === 'HIGH') {
          if (
            n.priority !== 'Evaluación inmediata conforme a protocolo' &&
            n.priority !== 'Alta prioridad'
          ) {
            return false;
          }
        } else if (segmentTab === 'PENDING') {
          if (n.status === 'Resuelta' || n.status === 'Descartada' || n.status === 'Derivada') return false;
          if (
            n.priority === 'Evaluación inmediata conforme a protocolo' ||
            n.priority === 'Alta prioridad'
          ) {
            return false;
          }
        } else if (segmentTab === 'NO_PENDING') {
          if (n.status !== 'Resuelta' && n.status !== 'Citada') return false;
        }
        if (q) {
          const match =
            n.needType.toLowerCase().includes(q) ||
            n.ruleCode.toLowerCase().includes(q) ||
            (pat?.fullName.toLowerCase().includes(q) ?? false) ||
            matchesRutSearch(pat?.rutMasked, q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
  }, [needs, patientMap, sectorFilter, statusFilter, validationFilter, segmentTab, searchTerm]);

  const totalItems = viewMode === 'consolidated' ? filteredRows.length : filteredFlatNeeds.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [segmentTab, searchTerm, sectorFilter, statusFilter, validationFilter, sortBy, viewMode, pageSize]);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  const paginatedFlatNeeds = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredFlatNeeds.slice(start, start + pageSize);
  }, [filteredFlatNeeds, safePage, pageSize]);

  const visiblePageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: (number | 'ellipsis')[] = [1];
    if (safePage > 3) pages.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (safePage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleValidate = async (n: ClinicalNeed) => {
    setBusyNeedId(n.id);
    try {
      const res = await pscvApi.validateNeed(n.id);
      onNeedUpdated(res.need);
      notify(`Necesidad "${n.needType}" validada profesionalmente.`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'No fue posible validar la necesidad.');
    } finally {
      setBusyNeedId(null);
    }
  };

  const handleAssignResponsible = async (n: ClinicalNeed, responsibleName: string) => {
    setBusyNeedId(n.id);
    try {
      const res = await pscvApi.updateNeed(n.id, {
        responsibleName,
        actionNote: `Responsable asignado: ${responsibleName}`,
      });
      onNeedUpdated(res.need);
      notify(`Responsable actualizado a ${responsibleName}.`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'No fue posible actualizar responsable.');
    } finally {
      setBusyNeedId(null);
    }
  };

  const openManageDrawer = (n: ClinicalNeed) => {
    setEditingNeed(n);
    setNextStatus(n.status);
    setNextResponsible(n.responsibleName);
    setActionNote('');
    setJustification(n.justification || '');
  };

  const handleSaveManagement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNeed) return;
    if ((nextStatus === 'Pospuesta' || nextStatus === 'Descartada') && justification.trim().length < 4) {
      return;
    }
    setBusyNeedId(editingNeed.id);
    try {
      const res = await pscvApi.updateNeed(editingNeed.id, {
        status: nextStatus,
        responsibleName: nextResponsible,
        actionNote: actionNote || `Estado actualizado a ${nextStatus}`,
        justification: justification || undefined,
        outcome: nextStatus === 'Resuelta' ? actionNote || 'Resuelta en gestión clínica' : undefined,
      });
      onNeedUpdated(res.need);
      setEditingNeed(null);
      notify('Gestión registrada en historial auditable.');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'No fue posible guardar la gestión.');
    } finally {
      setBusyNeedId(null);
    }
  };

  const toggleExpandRow = (patientId: string) => {
    setExpandedPatientIds((prev) => ({ ...prev, [patientId]: !prev[patientId] }));
  };

  const startEntry = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endEntry = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="space-y-4">
      {/* Top Header + 5 Summary KPI Cards */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display">
              Tareas y Prioridades PSCV
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Gestión consolidada de necesidades y alertas clínicas por paciente.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSegmentTab(segmentTab === 'HIGH' ? 'ALL' : 'HIGH');
              setStatusFilter('ALL');
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              segmentTab === 'HIGH'
                ? 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 ring-2 ring-rose-500/20'
                : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/60 hover:border-rose-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {kpiSummary.highPriorityCount}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Alta prioridad
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSegmentTab(segmentTab === 'PENDING' ? 'ALL' : 'PENDING');
              setStatusFilter('ALL');
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              segmentTab === 'PENDING'
                ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 ring-2 ring-amber-500/20'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/60 hover:border-amber-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {kpiSummary.pendingCount}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Pendientes
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSegmentTab('PENDING');
              setStatusFilter('ALL');
            }}
            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer bg-sky-50/80 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-900/60 hover:border-sky-300"
          >
            <div className="w-8 h-8 rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {kpiSummary.programmableCount}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Programables
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSegmentTab('ALL');
              setStatusFilter((prev) => (prev === 'Resuelta' ? 'ALL' : 'Resuelta'));
            }}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              statusFilter === 'Resuelta'
                ? 'bg-emerald-100/90 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 ring-2 ring-emerald-500/20'
                : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-300'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {kpiSummary.completedCount}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Completadas
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setSegmentTab('ALL');
              setStatusFilter('ALL');
              setSectorFilter('ALL');
            }}
            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300"
          >
            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
              <ListTodo className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-slate-900 dark:text-slate-100 tabular-nums">
                {kpiSummary.patientsCount}
              </div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1 whitespace-nowrap">
                Pacientes en seguimiento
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

      {/* Segmented Tabs + Search + Filters + Sort Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <button
            type="button"
            onClick={() => setSegmentTab('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              segmentTab === 'ALL'
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-500/60'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            Todos <span className="tabular-nums">({segmentCounts.all})</span>
          </button>

          <button
            type="button"
            onClick={() => setSegmentTab('HIGH')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              segmentTab === 'HIGH'
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Con alta prioridad <span className="tabular-nums">({segmentCounts.high})</span>
          </button>

          <button
            type="button"
            onClick={() => setSegmentTab('PENDING')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              segmentTab === 'PENDING'
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Con pendientes <span className="tabular-nums">({segmentCounts.pending})</span>
          </button>

          <button
            type="button"
            onClick={() => setSegmentTab('NO_PENDING')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              segmentTab === 'NO_PENDING'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-400/70'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Sin pendientes <span className="tabular-nums">({segmentCounts.noPending})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64 min-w-[210px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar paciente (Nombre o RUT)..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAdvancedFilters || sectorFilter !== 'ALL' || statusFilter !== 'ALL' || validationFilter !== 'ALL'
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filtros
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">Ordenar por:</span>
            <select
              aria-label="Ordenar por"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="bg-transparent font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="priority">Prioridad</option>
              <option value="dueDate">Próximo vencimiento</option>
              <option value="needsCount">Total necesidades</option>
              <option value="progress">Avance plan</option>
              <option value="name">Nombre (A-Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Expandable Secondary Filters Drawer Strip */}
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
              aria-label="Filtrar por estado de necesidad"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">Estado necesidad: Todos</option>
              <option value="Abierta">Abierta</option>
              <option value="En gestión">En gestión</option>
              <option value="Citada">Citada</option>
              <option value="Pospuesta">Pospuesta</option>
              <option value="Derivada">Derivada</option>
              <option value="Resuelta">Resuelta</option>
              <option value="Descartada">Descartada</option>
            </select>

            <select
              aria-label="Filtrar por validación"
              value={validationFilter}
              onChange={(e) => setValidationFilter(e.target.value as 'ALL' | 'VALIDATED' | 'UNVALIDATED')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">Validación: Todas</option>
              <option value="VALIDATED">Validadas profesionalmente</option>
              <option value="UNVALIDATED">Sin validar</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'consolidated' ? 'individual' : 'consolidated'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              <Layers className="w-3.5 h-3.5" />
              {viewMode === 'consolidated' ? 'Cambiar a lista por necesidad' : 'Volver a vista consolidada'}
            </button>
            {(sectorFilter !== 'ALL' || statusFilter !== 'ALL' || validationFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSectorFilter('ALL');
                  setStatusFilter('ALL');
                  setValidationFilter('ALL');
                }}
                className="px-2.5 py-1.5 rounded-lg text-rose-700 dark:text-rose-400 hover:underline font-medium"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </Surface>
      )}

      {/* Main Consolidated Patient Table */}
      {totalItems === 0 ? (
        <EmptyState
          title="Sin pacientes o necesidades en este filtro"
          description="Ajuste la búsqueda o los filtros seleccionados para revisar otros registros del programa."
          actionLabel="Restablecer filtros"
          onAction={() => {
            setSegmentTab('ALL');
            setSearchTerm('');
            setSectorFilter('ALL');
            setStatusFilter('ALL');
            setValidationFilter('ALL');
          }}
        />
      ) : viewMode === 'consolidated' ? (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 tracking-wide">
                  <th className="py-3 pl-5 pr-3">PACIENTE</th>
                  <th className="py-3 px-3">PRIORIDAD</th>
                  <th className="py-3 px-3">NECESIDADES (TOTAL)</th>
                  <th className="py-3 px-3">ALERTAS PRINCIPALES</th>
                  <th className="py-3 px-3">PRÓXIMO VENCIMIENTO</th>
                  <th className="py-3 px-3">PROFESIONAL RESPONSABLE</th>
                  <th className="py-3 px-3">AVANCE PLAN</th>
                  <th className="py-3 pl-2 pr-4 text-right w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedRows.map((row) => {
                  const isExpanded = Boolean(expandedPatientIds[row.patient.id]);
                  const firstUncitedNeed = row.activeNeeds.find((n) => !isNeedAlreadyScheduled(n));
                  const rowTint =
                    row.rowLevel === 'Alta'
                      ? 'bg-rose-50/45 dark:bg-rose-950/15 hover:bg-rose-50/75 dark:hover:bg-rose-950/25'
                      : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40';
                  const markerColor =
                    row.rowLevel === 'Alta'
                      ? 'bg-rose-500'
                      : row.rowLevel === 'Preferente'
                      ? 'bg-amber-500'
                      : row.rowLevel === 'Programable'
                      ? 'bg-blue-500'
                      : 'bg-emerald-500';

                  return (
                    <React.Fragment key={row.patient.id}>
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
                              onClick={() => onOpenQuickPatient(row.patient.id)}
                              title="Abrir resumen rápido de ficha"
                              className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 hover:border-indigo-400 cursor-pointer"
                            >
                              <User className="w-4 h-4" />
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenQuickPatient(row.patient.id)}
                                className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left truncate block max-w-[200px] cursor-pointer"
                              >
                                {row.patient.fullName}
                              </button>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                                {row.patient.rutMasked} · {row.patient.age} años
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* PRIORIDAD */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {row.rowLevel === 'Alta' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600 text-white font-semibold text-[11px] shadow-xs">
                              <AlertTriangle className="w-3 h-3" />
                              Alta
                            </span>
                          )}
                          {row.rowLevel === 'Preferente' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold text-[11px]">
                              <Clock className="w-3 h-3" />
                              Preferente
                            </span>
                          )}
                          {row.rowLevel === 'Programable' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-semibold text-[11px]">
                              <Calendar className="w-3 h-3" />
                              Programable
                            </span>
                          )}
                          {row.rowLevel === 'En seguimiento' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              En seguimiento
                            </span>
                          )}
                        </td>

                        {/* NECESIDADES (TOTAL) */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums w-5 text-right">
                              {row.totalNeedsCount}
                            </span>
                            <div className="flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums">
                              <span
                                title="Necesidades de alta prioridad o evaluación inmediata"
                                className="min-w-[24px] px-1.5 py-0.5 rounded-md text-center bg-rose-100/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                              >
                                {row.highCount}
                              </span>
                              <span
                                title="Necesidades preferentes pendientes"
                                className="min-w-[24px] px-1.5 py-0.5 rounded-md text-center bg-amber-100/90 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                              >
                                {row.preferenteCount}
                              </span>
                              <span
                                title="Necesidades programables, preventivas o en seguimiento"
                                className="min-w-[24px] px-1.5 py-0.5 rounded-md text-center bg-sky-100/90 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                              >
                                {row.programableCount + row.completedCount}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* ALERTAS PRINCIPALES */}
                        <td className="py-3.5 px-3">
                          {row.topAlerts.length === 0 ? (
                            <span className="text-slate-400 text-[11px]">Sin alertas pendientes</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {row.topAlerts.map((alert) => {
                                const isUrgent =
                                  alert.priority === 'Evaluación inmediata conforme a protocolo' ||
                                  alert.priority === 'Alta prioridad';
                                return (
                                  <button
                                    key={alert.id}
                                    type="button"
                                    onClick={() => openManageDrawer(alert)}
                                    title={alert.reason}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer max-w-[175px] truncate ${
                                      isUrgent
                                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                                        : 'bg-slate-100/90 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70'
                                    }`}
                                  >
                                    {getNeedVisualIcon(alert.needType)}
                                    <span className="truncate">{alert.needType}</span>
                                  </button>
                                );
                              })}
                              {row.extraAlertsCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandRow(row.patient.id)}
                                  className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 tabular-nums cursor-pointer"
                                >
                                  +{row.extraAlertsCount}
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* PRÓXIMO VENCIMIENTO */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-start gap-2">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                                {formatShortDateEs(row.nextDueDate)}
                              </div>
                              {row.relativeDue.label && (
                                <div
                                  className={`text-[11px] tabular-nums ${
                                    row.relativeDue.isOverdue
                                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {row.relativeDue.label}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* PROFESIONAL RESPONSABLE */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[155px]">{row.responsibleName}</span>
                          </div>
                        </td>

                        {/* AVANCE PLAN */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-20 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all"
                                style={{ width: `${row.planProgressPct}%` }}
                              />
                            </div>
                            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums w-9 text-right">
                              {row.planProgressPct}%
                            </span>
                          </div>
                        </td>

                        {/* EXPANDIR DETALLE */}
                        <td className="py-3.5 pl-2 pr-4 text-right">
                          <button
                            type="button"
                            aria-label={isExpanded ? 'Contraer necesidades' : 'Expandir necesidades'}
                            onClick={() => toggleExpandRow(row.patient.id)}
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Clinical Needs Sub-Panel */}
                      {isExpanded && (
                        <tr className="bg-slate-50/70 dark:bg-slate-950/60">
                          <td colSpan={8} className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                <strong>Sector {row.patient.sectorName}</strong> · RCV {row.patient.cvRisk.recordedRisk} · ECICEP {row.patient.ecicep.stratum} · {row.allNeeds.length}{' '}
                                {row.allNeeds.length === 1 ? 'necesidad registrada' : 'necesidades registradas'}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenQuickPatient(row.patient.id)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Ver ficha rápida
                                </button>
                                {roleDef.canManageAppointments && (
                                  <button
                                    type="button"
                                    disabled={!firstUncitedNeed}
                                    onClick={() => firstUncitedNeed && onRequestAppointment(row.patient, firstUncitedNeed)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 text-white text-[11px] font-medium hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                                  >
                                    <CalendarPlus className="w-3.5 h-3.5" />
                                    {firstUncitedNeed ? 'Citar prioridad' : 'Sin pendientes por citar'}
                                  </button>
                                )}
                              </div>
                            </div>

                            {row.allNeeds.length === 0 ? (
                              <div className="text-xs text-slate-500 py-2">
                                Este paciente no registra necesidades asistenciales activas bajo los filtros actuales.
                              </div>
                            ) : (
                              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                                {row.allNeeds.map((n) => {
                                  const alreadyScheduled = isNeedAlreadyScheduled(n);
                                  const canAssign = roleDef.canEditClinical || roleDef.canManageAppointments;
                                  const priorityTone =
                                    n.priority === 'Evaluación inmediata conforme a protocolo' ||
                                    n.priority === 'Alta prioridad'
                                      ? 'danger'
                                      : n.priority === 'Preferente'
                                      ? 'warning'
                                      : n.priority === 'Programable'
                                      ? 'info'
                                      : 'neutral';

                                  return (
                                    <div
                                      key={n.id}
                                      className="py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5"
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                                            {n.needType}
                                          </span>
                                          <StatusIndicator tone={priorityTone} label={n.priority} />
                                          <span className="font-mono text-[11px] text-slate-400">
                                            Regla {n.ruleCode}
                                          </span>
                                          {n.validatedBy && (
                                            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-400 font-medium">
                                              <ShieldCheck className="w-3.5 h-3.5" />
                                              Validada ({n.validatedBy})
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-600 dark:text-slate-400">{n.reason}</div>
                                        <div className="text-[11px] text-slate-500 tabular-nums">
                                          Detectada: {n.detectedAt} · Eval. recomendada: {n.recommendedEvalAt}
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        {canAssign ? (
                                          <select
                                            aria-label={`Responsable para ${n.needType}`}
                                            disabled={busyNeedId === n.id}
                                            value={n.responsibleName}
                                            onChange={(e) => handleAssignResponsible(n, e.target.value)}
                                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] max-w-[170px]"
                                          >
                                            {professionalOptions.map((prof) => (
                                              <option key={prof} value={prof}>
                                                {prof}
                                              </option>
                                            ))}
                                          </select>
                                        ) : (
                                          <span className="text-[11px] text-slate-500">{n.responsibleName}</span>
                                        )}

                                        <StatusIndicator
                                          tone={
                                            n.status === 'Resuelta'
                                              ? 'success'
                                              : n.status === 'Abierta'
                                              ? 'warning'
                                              : 'info'
                                          }
                                          label={n.status}
                                        />

                                        {roleDef.canEditClinical && !n.validatedBy && (
                                          <button
                                            type="button"
                                            disabled={busyNeedId === n.id}
                                            onClick={() => handleValidate(n)}
                                            className="px-2.5 py-1 rounded-lg border border-indigo-600/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 font-medium cursor-pointer"
                                          >
                                            Validar
                                          </button>
                                        )}

                                        {roleDef.canManageAppointments && (
                                          <button
                                            type="button"
                                            disabled={alreadyScheduled}
                                            onClick={() => onRequestAppointment(row.patient, n)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                                          >
                                            {alreadyScheduled ? (
                                              <>
                                                <CalendarCheck2 className="w-3.5 h-3.5 text-rose-600" />
                                                Citada
                                              </>
                                            ) : (
                                              <>
                                                <CalendarPlus className="w-3.5 h-3.5" />
                                                Citar
                                              </>
                                            )}
                                          </button>
                                        )}

                                        {canAssign && (
                                          <button
                                            type="button"
                                            onClick={() => openManageDrawer(n)}
                                            className="px-2.5 py-1 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium hover:opacity-90 cursor-pointer"
                                          >
                                            Gestionar
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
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
              Mostrando <strong className="text-slate-900 dark:text-slate-100">{startEntry} – {endEntry}</strong> de{' '}
              <strong className="text-slate-900 dark:text-slate-100">{totalItems}</strong> pacientes
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Página anterior"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                {visiblePageNumbers.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPage(item)}
                      className={`w-8 h-8 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        safePage === item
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
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Página siguiente"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <select
                aria-label="Pacientes por página"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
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
      ) : (
        /* Individual Needs View (Secondary Toggle) */
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-950">
                  <th className="py-2.5 px-3">Paciente</th>
                  <th className="py-2.5 px-3">Necesidad</th>
                  <th className="py-2.5 px-3">Prioridad</th>
                  <th className="py-2.5 px-3">Regla</th>
                  <th className="py-2.5 px-3">Validación</th>
                  <th className="py-2.5 px-3">Responsable</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedFlatNeeds.map((n) => {
                  const pat = patientMap.get(n.patientId);
                  const alreadyScheduled = isNeedAlreadyScheduled(n);
                  const priorityTone =
                    n.priority === 'Evaluación inmediata conforme a protocolo' || n.priority === 'Alta prioridad'
                      ? 'danger'
                      : n.priority === 'Preferente'
                      ? 'warning'
                      : n.priority === 'Programable'
                      ? 'info'
                      : 'neutral';
                  return (
                    <tr key={n.id}>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onOpenQuickPatient(n.patientId)}
                          className="font-medium text-rose-800 dark:text-rose-300 hover:underline text-left"
                        >
                          {pat?.fullName ?? n.patientId}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">{n.needType}</td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator tone={priorityTone} label={n.priority} />
                      </td>
                      <td className="py-2.5 px-3 font-mono">{n.ruleCode}</td>
                      <td className="py-2.5 px-3">
                        {n.validatedBy ? (
                          <StatusIndicator tone="success" label="Validada" />
                        ) : (
                          <StatusIndicator tone="neutral" label="Pendiente" />
                        )}
                      </td>
                      <td className="py-2.5 px-3">{n.responsibleName}</td>
                      <td className="py-2.5 px-3">{n.status}</td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          {roleDef.canEditClinical && !n.validatedBy && (
                            <button
                              type="button"
                              onClick={() => handleValidate(n)}
                              className="text-indigo-700 dark:text-indigo-400 hover:underline"
                            >
                              Validar
                            </button>
                          )}
                          {roleDef.canManageAppointments && pat && !alreadyScheduled && (
                            <button
                              type="button"
                              onClick={() => onRequestAppointment(pat, n)}
                              className="text-rose-700 dark:text-rose-400 hover:underline"
                            >
                              Citar
                            </button>
                          )}
                          {(roleDef.canEditClinical || roleDef.canManageAppointments) && (
                            <button
                              type="button"
                              onClick={() => openManageDrawer(n)}
                              className="text-indigo-600 hover:underline"
                            >
                              Gestionar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <div className="text-slate-500 tabular-nums">
              Mostrando {startEntry} – {endEntry} de {totalItems} necesidades
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        </Surface>
      )}

      {/* Need Management SideDrawer */}
      <SideDrawer
        open={Boolean(editingNeed)}
        onClose={() => setEditingNeed(null)}
        title={editingNeed?.needType || 'Gestionar Necesidad'}
        subtitle={editingNeed ? `Regla ${editingNeed.ruleCode} · Detectada ${editingNeed.detectedAt}` : ''}
      >
        {editingNeed && (
          <form onSubmit={handleSaveManagement} className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-semibold">Motivo clínico/operativo</div>
              <p className="text-slate-600 dark:text-slate-400">{editingNeed.reason}</p>
              {editingNeed.validatedBy && (
                <div className="text-[11px] text-indigo-700 dark:text-indigo-400 pt-1">
                  Validada por {editingNeed.validatedBy} ({editingNeed.validatedAt?.slice(0, 10)})
                </div>
              )}
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Estado de gestión</span>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as NeedStatus)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Abierta">Abierta (Reabrir)</option>
                <option value="En gestión">En gestión</option>
                <option value="Citada">Citada</option>
                <option value="Pospuesta">Posponer justificadamente</option>
                <option value="Derivada">Derivar a Rescate / Especialidad</option>
                <option value="Resuelta">Resolver y cerrar</option>
                <option value="Descartada">Descartar con justificación</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Profesional responsable</span>
              <select
                value={nextResponsible}
                onChange={(e) => setNextResponsible(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {professionalOptions.map((prof) => (
                  <option key={prof} value={prof}>
                    {prof}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Registro de gestión / Resultado</span>
              <textarea
                rows={3}
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder="Detalle de llamada, coordinación, citación o resultado clínico..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            {(nextStatus === 'Pospuesta' || nextStatus === 'Descartada') && (
              <label className="block space-y-1">
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  Justificación obligatoria
                </span>
                <input
                  type="text"
                  required
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Indique motivo clínico o administrativo..."
                  className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950"
                />
              </label>
            )}

            {editingNeed.actionsTaken.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="font-semibold">Historial de gestiones</div>
                {editingNeed.actionsTaken.map((a, i) => (
                  <div key={i} className="text-[11px] text-slate-500">
                    {a.date} · <strong>{a.user}</strong>: {a.note}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingNeed(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 text-white hover:bg-rose-800"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Guardar Gestión
              </button>
            </div>
          </form>
        )}
      </SideDrawer>
    </div>
  );
}

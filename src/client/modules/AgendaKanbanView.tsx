import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Search,
  User,
} from 'lucide-react';
import { computePriorityResolutionMetrics } from '../../shared/rulesEngine';
import { matchesRutSearch } from '../../shared/rut';
import {
  Appointment,
  AppointmentStage,
  ClinicalNeed,
  Patient,
  RoleDefinition,
  UserAccount,
} from '../../shared/types';
import { pscvApi } from '../api';
import {
  ModalDialog,
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

const KANBAN_STAGES: AppointmentStage[] = [
  'Necesidad detectada',
  'Pendiente de validación',
  'Solicitud de citación',
  'Programada',
  'Confirmada',
  'Atención realizada',
  'Seguimiento pendiente',
];

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function AgendaKanbanView({
  appointments,
  patients,
  needs = [],
  users = [],
  cutDate = new Date().toISOString().slice(0, 10),
  roleDef,
  onAppointmentUpdated,
  onOpenQuickPatient,
  onNavigateModule,
}: {
  appointments: Appointment[];
  patients: Patient[];
  needs?: ClinicalNeed[];
  users?: UserAccount[];
  cutDate?: string;
  roleDef: RoleDefinition;
  onAppointmentUpdated: (apt?: Appointment) => void;
  onOpenQuickPatient: (patientId: string) => void;
  onNavigateModule?: (module: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'calendario' | 'kanban' | 'lista' | 'profesional' | 'sector'>('calendario');
  const [calendarMonth, setCalendarMonth] = useState(cutDate.slice(0, 7));
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; showRescueLink?: boolean } | null>(null);

  // Create Appointment Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    patientId: patients[0]?.id ?? '',
    linkedNeedId: '',
    appointmentType: 'Control PSCV Integral',
    professionalName: users[0]?.fullName ?? patients[0]?.responsibleName ?? '',
    scheduledAt: `${cutDate}T10:00`,
    suggestedAt: cutDate,
    isSuggestionOnly: false,
    notes: '',
  });

  // Edit Appointment Modal State
  const [editingApt, setEditingApt] = useState<Appointment | null>(null);
  const [editForm, setEditForm] = useState<{
    stage: AppointmentStage;
    lifecycleState: Appointment['lifecycleState'];
    scheduledAt: string;
    professionalName: string;
    notes: string;
  }>({
    stage: 'Programada',
    lifecycleState: 'Cita programada',
    scheduledAt: '',
    professionalName: '',
    notes: '',
  });

  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState(10);

  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
  const resolution = useMemo(
    () => computePriorityResolutionMetrics(needs, appointments),
    [needs, appointments]
  );

  const filteredAppointments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return appointments.filter((a) => {
      if (stageFilter !== 'ALL' && a.stage !== stageFilter) return false;
      if (q) {
        const pat = patientMap.get(a.patientId);
        const match =
          (pat?.fullName.toLowerCase().includes(q) ?? false) ||
          matchesRutSearch(pat?.rutMasked, q) ||
          a.appointmentType.toLowerCase().includes(q) ||
          a.professionalName.toLowerCase().includes(q) ||
          a.sectorName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [appointments, stageFilter, searchTerm, patientMap]);

  useEffect(() => {
    setListPage(1);
  }, [stageFilter, searchTerm, listPageSize]);

  const totalListPages = Math.max(1, Math.ceil(filteredAppointments.length / listPageSize));
  const safeListPage = Math.min(listPage, totalListPages);
  const paginatedAppointments = useMemo(() => {
    const start = (safeListPage - 1) * listPageSize;
    return filteredAppointments.slice(start, start + listPageSize);
  }, [filteredAppointments, safeListPage, listPageSize]);

  const professionalOptions = useMemo(() => {
    const set = new Set<string>(users.map((u) => u.fullName));
    appointments.forEach((a) => set.add(a.professionalName));
    return Array.from(set).sort();
  }, [users, appointments]);

  const calendarCells = useMemo(() => {
    const [yearStr, monthStr] = calendarMonth.split('-');
    const year = Number(yearStr);
    const monthIdx = Number(monthStr) - 1;
    const firstDay = new Date(Date.UTC(year, monthIdx, 1));
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    const startWeekday = (firstDay.getUTCDay() + 6) % 7; // Monday=0 ... Sunday=6

    const cells: { day: number | null; isoDate: string | null }[] = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push({ day: null, isoDate: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${calendarMonth}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, isoDate: iso });
    }
    return cells;
  }, [calendarMonth]);

  const shiftMonth = (delta: number) => {
    const [y, m] = calendarMonth.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setCalendarMonth(d.toISOString().slice(0, 7));
  };

  const isActualScheduled = (a: Appointment) =>
    Boolean(a.scheduledAt) &&
    a.lifecycleState !== 'Sugerencia de control' &&
    a.lifecycleState !== 'Necesidad asistencial detectada';

  const openEditModal = (a: Appointment) => {
    setEditingApt(a);
    setEditForm({
      stage: a.stage,
      lifecycleState: a.lifecycleState,
      scheduledAt: a.scheduledAt ? a.scheduledAt.slice(0, 16) : `${cutDate}T10:00`,
      professionalName: a.professionalName,
      notes: a.notes,
    });
  };

  const moveStage = async (
    apt: Appointment,
    nextStage: AppointmentStage,
    overrideLifecycle?: Appointment['lifecycleState']
  ) => {
    if (!roleDef.canManageAppointments) {
      setErrorMsg('Su rol actual no tiene permisos para mover citas en el flujo asistencial.');
      setTimeout(() => setErrorMsg(null), 4000);
      return;
    }
    const nextLifecycle: Appointment['lifecycleState'] =
      overrideLifecycle ??
      (nextStage === 'Programada'
        ? 'Cita programada'
        : nextStage === 'Confirmada'
        ? 'Cita confirmada'
        : nextStage === 'Atención realizada'
        ? 'Atención realizada'
        : nextStage === 'Seguimiento pendiente'
        ? 'Reagendamiento'
        : 'Solicitud de citación');
    try {
      const res = await pscvApi.updateAppointment(apt.id, {
        stage: nextStage,
        lifecycleState: nextLifecycle,
        scheduledAt:
          (nextStage === 'Programada' || nextStage === 'Confirmada') && !apt.scheduledAt
            ? `${cutDate}T10:00:00Z`
            : apt.scheduledAt,
      });
      onAppointmentUpdated(res.appointment);
      if (res.createdRescue) {
        setFeedback({
          text: `Inasistencia registrada. Se activó automáticamente el proceso de rescate para ${patientMap.get(apt.patientId)?.fullName ?? apt.patientId}.`,
          showRescueLink: true,
        });
      } else if (nextStage === 'Atención realizada' && apt.linkedNeedId) {
        setFeedback({
          text: 'Atención realizada registrada y necesidad clínica vinculada cerrada automáticamente.',
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApt) return;
    try {
      const res = await pscvApi.updateAppointment(editingApt.id, {
        stage: editForm.stage,
        lifecycleState: editForm.lifecycleState,
        scheduledAt:
          editForm.lifecycleState === 'Sugerencia de control'
            ? null
            : editForm.scheduledAt
            ? `${editForm.scheduledAt}:00Z`
            : null,
        professionalName: editForm.professionalName,
        notes: editForm.notes,
      });
      onAppointmentUpdated(res.appointment);
      setEditingApt(null);
      if (res.createdRescue) {
        setFeedback({
          text: 'Inasistencia registrada y proceso de rescate creado en Continuidad del Cuidado.',
          showRescueLink: true,
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.patientId) return;
    try {
      const res = await pscvApi.createAppointment({
        patientId: createForm.patientId,
        linkedNeedId: createForm.linkedNeedId || undefined,
        stage: createForm.isSuggestionOnly ? 'Solicitud de citación' : 'Programada',
        lifecycleState: createForm.isSuggestionOnly ? 'Sugerencia de control' : 'Cita programada',
        scheduledAt: createForm.isSuggestionOnly ? null : `${createForm.scheduledAt}:00Z`,
        suggestedAt: createForm.suggestedAt || cutDate,
        professionalName: createForm.professionalName,
        appointmentType: createForm.appointmentType,
        notes: createForm.notes || 'Agendamiento directo desde Citas y Agenda',
      });
      onAppointmentUpdated(res.appointment);
      setShowCreateModal(false);
      setFeedback({
        text: res.deduplicated
          ? 'Ya existía una cita abierta equivalente para este paciente; se evitó duplicado.'
          : 'Registro guardado en la agenda asistencial.',
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const selectedPatientOpenNeeds = useMemo(
    () =>
      needs.filter(
        (n) =>
          n.patientId === createForm.patientId &&
          (n.status === 'Abierta' || n.status === 'En gestión')
      ),
    [needs, createForm.patientId]
  );

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<Calendar className="w-5 h-5" />}
        title="Gestión de Citas, Calendario y Tablero Kanban"
        description="Diferencia explícitamente sugerencias algorítmicas de control vs citas efectivamente programadas o confirmadas."
        actions={
          roleDef.canManageAppointments && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-rose-700 text-white hover:bg-rose-800 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva cita / sugerencia
            </button>
          )
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <SummaryStatCard
            label="Sugerencias / Solicitudes"
            value={appointments.filter((a) => !isActualScheduled(a)).length}
            tone="amber"
            icon={<Clock className="w-4 h-4" />}
            active={stageFilter === 'Solicitud de citación'}
            onClick={() =>
              setStageFilter((prev) =>
                prev === 'Solicitud de citación' ? 'ALL' : 'Solicitud de citación'
              )
            }
          />
          <SummaryStatCard
            label="Citas Programadas"
            value={resolution.scheduledAppointmentsCount}
            tone="sky"
            icon={<Calendar className="w-4 h-4" />}
            active={stageFilter === 'Programada'}
            onClick={() =>
              setStageFilter((prev) => (prev === 'Programada' ? 'ALL' : 'Programada'))
            }
          />
          <SummaryStatCard
            label="Citas Confirmadas"
            value={resolution.confirmedAppointmentsCount}
            tone="emerald"
            icon={<CalendarCheck className="w-4 h-4" />}
            active={stageFilter === 'Confirmada'}
            onClick={() =>
              setStageFilter((prev) => (prev === 'Confirmada' ? 'ALL' : 'Confirmada'))
            }
          />
          <SummaryStatCard
            label="Atenciones / Inasistencias"
            value={`${resolution.completedAppointmentsCount} / ${resolution.noShowCount}`}
            tone={resolution.noShowCount > 0 ? 'rose' : 'emerald'}
            icon={<CheckCircle2 className="w-4 h-4" />}
            active={stageFilter === 'Atención realizada'}
            onClick={() =>
              setStageFilter((prev) =>
                prev === 'Atención realizada' ? 'ALL' : 'Atención realizada'
              )
            }
          />
        </div>
      </ModuleHeader>

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2 flex-wrap">
          <span>{feedback.text}</span>
          {feedback.showRescueLink && onNavigateModule && (
            <button
              type="button"
              onClick={() => onNavigateModule('continuidad')}
              className="font-semibold underline"
            >
              Ir a Continuidad / Rescate
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          value={viewMode}
          onChange={setViewMode}
          items={[
            { id: 'calendario', label: 'Calendario' },
            { id: 'kanban', label: 'Kanban' },
            { id: 'lista', label: 'Lista', count: filteredAppointments.length },
            { id: 'profesional', label: 'Profesional' },
            { id: 'sector', label: 'Sector' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar paciente, profesional..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            aria-label="Filtrar por etapa"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">Etapa: Todas ({appointments.length})</option>
            {KANBAN_STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <div className="hidden 2xl:flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pl-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded border border-rose-600 bg-rose-50 dark:bg-rose-950/60" />
              Cita real
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded border border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/40" />
              Sugerencia
            </span>
          </div>
        </div>
      </div>

      {/* VIEW 1: CALENDARIO */}
      {viewMode === 'calendario' && (
        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold font-mono">{calendarMonth}</h3>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mes anterior"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(cutDate.slice(0, 7))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Mes de corte
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Mes siguiente"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.isoDate) {
                return <div key={`empty-${idx}`} className="min-h-[92px] rounded-lg bg-slate-50/40 dark:bg-slate-950/30" />;
              }
              const dayItems = filteredAppointments.filter((a) => {
                const targetDate = a.scheduledAt ? a.scheduledAt.slice(0, 10) : a.suggestedAt?.slice(0, 10);
                return targetDate === cell.isoDate;
              });
              const isCut = cell.isoDate === cutDate;
              return (
                <div
                  key={cell.isoDate}
                  className={`min-h-[92px] p-1.5 rounded-lg border text-[11px] flex flex-col gap-1 ${
                    isCut
                      ? 'border-rose-600 bg-rose-50/30 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className={isCut ? 'font-bold text-rose-700 dark:text-rose-300' : 'text-slate-500'}>
                      {cell.day}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[10px] text-slate-400">{dayItems.length}</span>
                    )}
                  </div>
                  <div className="space-y-1 overflow-y-auto max-h-24">
                    {dayItems.map((a) => {
                      const pat = patientMap.get(a.patientId);
                      const scheduled = isActualScheduled(a);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => (roleDef.canManageAppointments ? openEditModal(a) : onOpenQuickPatient(a.patientId))}
                          className={`w-full text-left px-1.5 py-1 rounded text-[10px] truncate transition-colors ${
                            scheduled
                              ? 'border border-rose-500/60 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                              : 'border border-dashed border-amber-500/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                          }`}
                          title={`${pat?.fullName ?? a.patientId} · ${a.appointmentType} (${a.stage})`}
                        >
                          {scheduled ? 'Cita: ' : 'Sug: '}
                          {pat?.fullName.split(' ')[0] ?? a.patientId}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </Surface>
      )}

      {/* VIEW 2: KANBAN */}
      {viewMode === 'kanban' && (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {KANBAN_STAGES.map((stage) => {
            const items = filteredAppointments.filter((a) => a.stage === stage);
            return (
              <div
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  const target = appointments.find((a) => a.id === draggedId);
                  if (target && target.stage !== stage) {
                    moveStage(target, stage);
                  }
                  setDraggedId(null);
                }}
                className="w-72 shrink-0 bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 flex flex-col max-h-[68vh]"
              >
                <div className="flex items-center justify-between px-1.5 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                  <span className="truncate">{stage}</span>
                  <span className="font-mono text-slate-500">{items.length}</span>
                </div>
                <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
                  {items.map((a) => {
                    const pat = patientMap.get(a.patientId);
                    const scheduled = isActualScheduled(a);
                    return (
                      <div
                        key={a.id}
                        draggable={roleDef.canManageAppointments}
                        onDragStart={() => setDraggedId(a.id)}
                        className={`p-2.5 rounded-lg bg-white dark:bg-slate-950 text-xs cursor-grab active:cursor-grabbing ${
                          scheduled
                            ? 'border border-slate-200 dark:border-slate-800'
                            : 'border border-dashed border-amber-400 dark:border-amber-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenQuickPatient(a.patientId)}
                            className="font-semibold text-rose-800 dark:text-rose-300 hover:underline text-left"
                          >
                            {pat?.fullName || a.patientId}
                          </button>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {scheduled ? 'Cita real' : 'Sugerencia'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {a.appointmentType} · {a.sectorName}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 font-mono">
                          {a.scheduledAt
                            ? `Agendada: ${a.scheduledAt.slice(0, 10)}`
                            : `Sugerida: ${a.suggestedAt || 'Pendiente'}`}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">{a.professionalName}</div>

                        {roleDef.canManageAppointments && (
                          <div className="mt-2 space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-1 flex-wrap">
                              {a.stage !== 'Confirmada' && a.stage !== 'Atención realizada' && (
                                <button
                                  type="button"
                                  onClick={() => moveStage(a, 'Confirmada')}
                                  className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 text-[10px] font-medium hover:bg-rose-100"
                                >
                                  Confirmar
                                </button>
                              )}
                              {a.stage !== 'Atención realizada' && (
                                <button
                                  type="button"
                                  onClick={() => moveStage(a, 'Atención realizada')}
                                  className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-300 text-[10px] font-medium hover:bg-indigo-100"
                                >
                                  Atendida
                                </button>
                              )}
                              {a.lifecycleState !== 'Inasistencia' && a.stage !== 'Atención realizada' && (
                                <button
                                  type="button"
                                  onClick={() => moveStage(a, 'Seguimiento pendiente', 'Inasistencia')}
                                  className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-medium hover:bg-amber-100"
                                >
                                  Inasistencia
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditModal(a)}
                                className="ml-auto px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                Editar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 3: LISTA */}
      {viewMode === 'lista' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                  <th className="py-3 px-4 font-semibold">Paciente</th>
                  <th className="py-3 px-3 font-semibold">Prestación</th>
                  <th className="py-3 px-3 font-semibold">Profesional</th>
                  <th className="py-3 px-3 font-semibold">Sugerida Algoritmo</th>
                  <th className="py-3 px-3 font-semibold">Cita Programada</th>
                  <th className="py-3 px-3 font-semibold">Estado / Etapa</th>
                  <th className="py-3 px-4 font-semibold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedAppointments.map((a) => {
                  const pat = patientMap.get(a.patientId);
                  return (
                    <tr
                      key={a.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                            <User className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenQuickPatient(a.patientId)}
                              className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left block truncate"
                            >
                              {pat?.fullName || a.patientId}
                            </button>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                              {pat?.rutMasked ?? '--'} · {a.sectorName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-200">
                        {a.appointmentType}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        {a.professionalName}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-500">
                        {a.suggestedAt || '--'}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {a.scheduledAt ? a.scheduledAt.slice(0, 10) : 'Sin fecha asignada'}
                      </td>
                      <td className="py-3 px-3">
                        <StatusIndicator
                          tone={
                            a.stage === 'Atención realizada'
                              ? 'success'
                              : a.lifecycleState === 'Inasistencia'
                              ? 'danger'
                              : isActualScheduled(a)
                              ? 'info'
                              : 'warning'
                          }
                          label={`${a.stage} (${a.lifecycleState})`}
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {roleDef.canManageAppointments && (
                          <button
                            type="button"
                            onClick={() => openEditModal(a)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 font-medium"
                          >
                            Gestionar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={safeListPage}
            totalPages={totalListPages}
            pageSize={listPageSize}
            totalItems={filteredAppointments.length}
            itemLabel="citas y sugerencias"
            onPageChange={setListPage}
            onPageSizeChange={(n) => {
              setListPageSize(n);
              setListPage(1);
            }}
          />
        </Surface>
      )}

      {/* VIEW 4 & 5: PROFESIONAL / SECTOR */}
      {(viewMode === 'profesional' || viewMode === 'sector') && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from(
            new Set(filteredAppointments.map((a) => (viewMode === 'profesional' ? a.professionalName : a.sectorName)))
          ).map((groupKey) => {
            const list = filteredAppointments.filter(
              (a) => (viewMode === 'profesional' ? a.professionalName : a.sectorName) === groupKey
            );
            const scheduledCount = list.filter((a) => isActualScheduled(a)).length;
            return (
              <Surface key={groupKey} className="p-4 text-xs">
                <div className="flex items-center justify-between font-semibold pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                  <span>{groupKey}</span>
                  <span className="font-mono text-slate-500">
                    {scheduledCount} citas / {list.length} total
                  </span>
                </div>
                <div className="space-y-1.5">
                  {list.slice(0, 8).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenQuickPatient(a.patientId)}
                        className="truncate text-rose-800 dark:text-rose-300 hover:underline"
                      >
                        {patientMap.get(a.patientId)?.fullName}
                      </button>
                      <span className="text-[11px] text-slate-500 shrink-0">{a.stage}</span>
                    </div>
                  ))}
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Create Appointment / Control Suggestion Modal */}
      <ModalDialog
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Nueva Cita o Sugerencia de Control"
        subtitle="Vincula opcionalmente a una necesidad abierta para trazabilidad y cierre automático"
      >
        <form onSubmit={handleCreateAppointment} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-medium">Paciente</span>
            <select
              required
              value={createForm.patientId}
              onChange={(e) => {
                const pat = patientMap.get(e.target.value);
                setCreateForm({
                  ...createForm,
                  patientId: e.target.value,
                  linkedNeedId: '',
                  professionalName: pat?.responsibleName || createForm.professionalName,
                });
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.rutMasked})
                </option>
              ))}
            </select>
          </label>

          {selectedPatientOpenNeeds.length > 0 && (
            <label className="block space-y-1">
              <span className="font-medium">Vincular a necesidad asistencial abierta (opcional)</span>
              <select
                value={createForm.linkedNeedId}
                onChange={(e) => {
                  const need = selectedPatientOpenNeeds.find((n) => n.id === e.target.value);
                  setCreateForm({
                    ...createForm,
                    linkedNeedId: e.target.value,
                    appointmentType: need ? need.needType : createForm.appointmentType,
                  });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Sin vinculación específica</option>
                {selectedPatientOpenNeeds.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.needType} ({n.ruleCode})
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="font-medium">Prestación / Motivo</span>
              <input
                type="text"
                required
                value={createForm.appointmentType}
                onChange={(e) => setCreateForm({ ...createForm, appointmentType: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Profesional</span>
              <select
                value={createForm.professionalName}
                onChange={(e) => setCreateForm({ ...createForm, professionalName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {professionalOptions.map((prof) => (
                  <option key={prof} value={prof}>
                    {prof}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="inline-flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={createForm.isSuggestionOnly}
              onChange={(e) => setCreateForm({ ...createForm, isSuggestionOnly: e.target.checked })}
            />
            <span>Registrar solo como sugerencia de control (sin hora agendada aún)</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!createForm.isSuggestionOnly && (
              <label className="block space-y-1">
                <span className="font-medium">Fecha y hora programada</span>
                <input
                  type="datetime-local"
                  value={createForm.scheduledAt}
                  onChange={(e) => setCreateForm({ ...createForm, scheduledAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
            )}
            <label className="block space-y-1">
              <span className="font-medium">Fecha sugerida algoritmo</span>
              <input
                type="date"
                value={createForm.suggestedAt}
                onChange={(e) => setCreateForm({ ...createForm, suggestedAt: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium">Observaciones</span>
            <input
              type="text"
              value={createForm.notes}
              onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
              placeholder="Indicaciones de citación o preparación..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 text-white hover:bg-rose-800"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Guardar en Agenda
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit / Manage Appointment Modal */}
      <ModalDialog
        open={Boolean(editingApt)}
        onClose={() => setEditingApt(null)}
        title="Gestionar Cita / Seguimiento"
        subtitle={editingApt ? `${patientMap.get(editingApt.patientId)?.fullName ?? editingApt.patientId} · ${editingApt.appointmentType}` : ''}
      >
        {editingApt && (
          <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">Etapa Kanban</span>
                <select
                  value={editForm.stage}
                  onChange={(e) => setEditForm({ ...editForm, stage: e.target.value as AppointmentStage })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {KANBAN_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium">Estado de ciclo de vida</span>
                <select
                  value={editForm.lifecycleState}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      lifecycleState: e.target.value as Appointment['lifecycleState'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Sugerencia de control">Sugerencia de control</option>
                  <option value="Solicitud de citación">Solicitud de citación</option>
                  <option value="Cita programada">Cita programada</option>
                  <option value="Cita confirmada">Cita confirmada</option>
                  <option value="Atención realizada">Atención realizada</option>
                  <option value="Inasistencia">Inasistencia (activa Rescate)</option>
                  <option value="Reagendamiento">Reagendamiento</option>
                  <option value="Cancelación">Cancelación</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium">Fecha y hora programada</span>
                <input
                  type="datetime-local"
                  value={editForm.scheduledAt}
                  onChange={(e) => setEditForm({ ...editForm, scheduledAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Profesional</span>
                <select
                  value={editForm.professionalName}
                  onChange={(e) => setEditForm({ ...editForm, professionalName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {professionalOptions.map((prof) => (
                    <option key={prof} value={prof}>
                      {prof}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Notas</span>
              <textarea
                rows={2}
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingApt(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-rose-700 text-white hover:bg-rose-800"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}

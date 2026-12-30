import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  PhoneCall,
  Search,
  User,
} from 'lucide-react';
import { ContactAttempt, Patient, RescueProcess, RoleDefinition } from '../../shared/types';
import { matchesRutSearch } from '../../shared/rut';
import { pscvApi } from '../api';
import {
  EmptyState,
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  SideDrawer,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

export function ContinuityRescueView({
  rescues,
  patients,
  roleDef,
  onRescueUpdated,
  onOpenQuickPatient,
}: {
  rescues: RescueProcess[];
  patients: Patient[];
  roleDef: RoleDefinition;
  onRescueUpdated: (rescue: RescueProcess) => void;
  onOpenQuickPatient: (patientId: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [ruralityFilter, setRuralityFilter] = useState('ALL');
  const [criticalDelayOnly, setCriticalDelayOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'delayDesc' | 'ruralFirst' | 'name'>('delayDesc');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [activeRescue, setActiveRescue] = useState<RescueProcess | null>(null);
  const [modality, setModality] = useState<ContactAttempt['modality']>('Llamada telefónica');
  const [outcome, setOutcome] = useState<ContactAttempt['outcome']>('Contactado - Reagendado');
  const [notes, setNotes] = useState('');

  const patientMap = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);

  const metrics = useMemo(() => {
    const pending = rescues.filter((r) => r.status === 'Pendiente de rescate').length;
    const inProcess = rescues.filter((r) => r.status === 'En proceso de rescate').length;
    const active = rescues.filter(
      (r) => r.status !== 'Rescate efectivo' && patientMap.get(r.patientId)?.programStatus === 'Activo'
    );
    const ruralActive = active.filter((r) => patientMap.get(r.patientId)?.rurality === 'Rural').length;
    const criticalDelay = active.filter((r) => r.daysOverdue > 45).length;
    const effective = rescues.filter((r) => r.status === 'Rescate efectivo').length;
    return {
      total: rescues.length,
      pending,
      inProcess,
      ruralActive,
      criticalDelay,
      effective,
    };
  }, [rescues, patientMap]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = rescues.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      const pat = patientMap.get(r.patientId);
      if (ruralityFilter !== 'ALL' && pat?.rurality !== ruralityFilter) return false;
      if (criticalDelayOnly && (r.status === 'Rescate efectivo' || r.daysOverdue <= 45)) return false;
      if (q) {
        const match =
          (pat?.fullName.toLowerCase().includes(q) ?? false) ||
          matchesRutSearch(pat?.rutMasked, q) ||
          (pat?.sectorName.toLowerCase().includes(q) ?? false) ||
          r.reasonCategory.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'delayDesc') {
        const aDone = a.status === 'Rescate efectivo' ? 1 : 0;
        const bDone = b.status === 'Rescate efectivo' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return b.daysOverdue - a.daysOverdue;
      }
      if (sortBy === 'ruralFirst') {
        const aRural = patientMap.get(a.patientId)?.rurality === 'Rural' ? 0 : 1;
        const bRural = patientMap.get(b.patientId)?.rurality === 'Rural' ? 0 : 1;
        if (aRural !== bRural) return aRural - bRural;
        return b.daysOverdue - a.daysOverdue;
      }
      const na = patientMap.get(a.patientId)?.fullName || a.patientId;
      const nb = patientMap.get(b.patientId)?.fullName || b.patientId;
      return na.localeCompare(nb, 'es');
    });

    return list;
  }, [rescues, statusFilter, ruralityFilter, criticalDelayOnly, searchTerm, sortBy, patientMap]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, ruralityFilter, criticalDelayOnly, searchTerm, sortBy, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRescues = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const handleLogAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRescue) return;
    const res = await pscvApi.logRescueAttempt(activeRescue.id, {
      modality,
      outcome,
      notes,
    });
    onRescueUpdated(res.rescue);
    setActiveRescue(null);
    setNotes('');
  };

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<PhoneCall className="w-5 h-5" />}
        title="Continuidad del Cuidado y Rescate de Pacientes Inasistentes"
        description="Seguimiento determinístico sin egresos automáticos · Priorizado por riesgo cardiovascular, días de atraso y ruralidad."
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <SummaryStatCard
            label="Pendiente de rescate"
            value={metrics.pending}
            tone="rose"
            icon={<AlertCircle className="w-4 h-4" />}
            active={statusFilter === 'Pendiente de rescate'}
            onClick={() =>
              setStatusFilter((prev) =>
                prev === 'Pendiente de rescate' ? 'ALL' : 'Pendiente de rescate'
              )
            }
          />
          <SummaryStatCard
            label="En proceso de rescate"
            value={metrics.inProcess}
            tone="amber"
            icon={<Clock className="w-4 h-4" />}
            active={statusFilter === 'En proceso de rescate'}
            onClick={() =>
              setStatusFilter((prev) =>
                prev === 'En proceso de rescate' ? 'ALL' : 'En proceso de rescate'
              )
            }
          />
          <SummaryStatCard
            label="Sector Rural activo"
            value={metrics.ruralActive}
            tone="sky"
            icon={<MapPin className="w-4 h-4" />}
            active={ruralityFilter === 'Rural'}
            onClick={() => setRuralityFilter((prev) => (prev === 'Rural' ? 'ALL' : 'Rural'))}
          />
          <SummaryStatCard
            label="Atraso crítico (>45 d)"
            value={metrics.criticalDelay}
            tone="rose"
            icon={<PhoneCall className="w-4 h-4" />}
            active={criticalDelayOnly}
            onClick={() => setCriticalDelayOnly((prev) => !prev)}
          />
          <SummaryStatCard
            label="Rescates efectivos"
            value={metrics.effective}
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
            active={statusFilter === 'Rescate efectivo'}
            onClick={() =>
              setStatusFilter((prev) =>
                prev === 'Rescate efectivo' ? 'ALL' : 'Rescate efectivo'
              )
            }
          />
        </div>
      </ModuleHeader>

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          value={statusFilter}
          onChange={setStatusFilter}
          items={[
            { id: 'ALL', label: 'Todos', count: metrics.total },
            {
              id: 'Pendiente de rescate',
              label: 'Pendientes',
              count: metrics.pending,
              dotColorClass: 'bg-rose-500',
            },
            {
              id: 'En proceso de rescate',
              label: 'En proceso',
              count: metrics.inProcess,
              dotColorClass: 'bg-amber-500',
            },
            {
              id: 'Rescate efectivo',
              label: 'Rescatados',
              count: metrics.effective,
              dotColorClass: 'bg-emerald-500',
            },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar paciente, RUT o barrera..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            aria-label="Filtrar por ruralidad"
            value={ruralityFilter}
            onChange={(e) => setRuralityFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">Toda ruralidad</option>
            <option value="Urbano">Urbano</option>
            <option value="Rural">Rural</option>
          </select>

          <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 hidden sm:inline">Ordenar:</span>
            <select
              aria-label="Ordenar rescates"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'delayDesc' | 'ruralFirst' | 'name')}
              className="bg-transparent font-medium text-slate-800 dark:text-slate-100 focus:outline-none"
            >
              <option value="delayDesc">Mayor atraso</option>
              <option value="ruralFirst">Ruralidad prioritaria</option>
              <option value="name">Nombre A–Z</option>
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Sin casos de rescate para este filtro"
          description="Ajuste la ruralidad, estado o búsqueda para visualizar los registros de continuidad."
          actionLabel="Ver todos"
          onAction={() => {
            setStatusFilter('ALL');
            setRuralityFilter('ALL');
            setCriticalDelayOnly(false);
            setSearchTerm('');
          }}
        />
      ) : (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/60">
                  <th className="py-3 px-4 font-semibold">Paciente</th>
                  <th className="py-3 px-3 font-semibold">Riesgo CV</th>
                  <th className="py-3 px-3 font-semibold">Inasistencia</th>
                  <th className="py-3 px-3 font-semibold">Atraso</th>
                  <th className="py-3 px-3 font-semibold">Motivo / Último Intento</th>
                  <th className="py-3 px-3 font-semibold">Intentos</th>
                  <th className="py-3 px-3 font-semibold">Estado</th>
                  <th className="py-3 px-4 font-semibold text-right">Gestión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedRescues.map((r) => {
                  const pat = patientMap.get(r.patientId);
                  const lastAttempt = r.attempts[r.attempts.length - 1];
                  const rowTint =
                    r.status === 'Pendiente de rescate'
                      ? 'bg-rose-50/35 dark:bg-rose-950/15 border-l-4 border-l-rose-500'
                      : r.status === 'En proceso de rescate'
                      ? 'border-l-4 border-l-amber-400'
                      : 'border-l-4 border-l-emerald-500';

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
                              {pat?.fullName || r.patientId}
                            </button>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                              {pat?.rutMasked} · {pat?.sectorName} ({pat?.rurality})
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            pat?.cvRisk.recordedRisk === 'Muy Alto' || pat?.cvRisk.recordedRisk === 'Alto'
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {pat?.cvRisk.recordedRisk ?? '--'}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {r.missedDate}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold tabular-nums border ${
                            r.daysOverdue > 45
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          }`}
                        >
                          {r.daysOverdue} d
                        </span>
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {r.reasonCategory}
                        </div>
                        {lastAttempt && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            Último: {lastAttempt.attemptedAt.slice(0, 10)} · {lastAttempt.outcome}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {r.attempts.length}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusIndicator
                          tone={
                            r.status === 'Rescate efectivo'
                              ? 'success'
                              : r.status === 'Pendiente de rescate'
                              ? 'danger'
                              : 'warning'
                          }
                          label={r.status}
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {(roleDef.canEditClinical || roleDef.canManageAppointments) && (
                          <button
                            type="button"
                            onClick={() => setActiveRescue(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-700 text-white hover:bg-rose-800 font-medium shadow-2xs"
                          >
                            <PhoneCall className="w-3 h-3" /> Registrar contacto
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
            page={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={filtered.length}
            itemLabel="procesos de rescate"
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
          />
        </Surface>
      )}

      <SideDrawer
        open={Boolean(activeRescue)}
        onClose={() => setActiveRescue(null)}
        title="Registrar Intento de Rescate"
        subtitle={activeRescue ? patientMap.get(activeRescue.patientId)?.fullName : ''}
      >
        {activeRescue && (
          <form onSubmit={handleLogAttempt} className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div><strong>Barreras de acceso:</strong> {activeRescue.accessBarriers}</div>
              <div className="mt-1"><strong>Motivo previo:</strong> {activeRescue.reasonCategory}</div>
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Modalidad de contacto</span>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option>Llamada telefónica</option>
                <option>Contacto autorizado por mensajería</option>
                <option>Visita domiciliaria</option>
                <option>Coordinación con posta rural</option>
                <option>Contacto mediante red de apoyo autorizada</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Resultado del contacto</span>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option>Contactado - Reagendado</option>
                <option>No contesta</option>
                <option>Teléfono erróneo</option>
                <option>Rechaza atención temporalmente</option>
                <option>Requiere visita domiciliaria</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Observaciones de gestión</span>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Acuerdos de reagendamiento o coordinación con posta rural..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                required
              />
            </label>

            {activeRescue.attempts.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="font-semibold">Historial de intentos previos</div>
                {activeRescue.attempts.map((a) => (
                  <div key={a.id} className="text-[11px] text-slate-500">
                    {a.attemptedAt.slice(0, 10)} · {a.modality} → <strong>{a.outcome}</strong> ({a.notes})
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setActiveRescue(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-rose-700 text-white hover:bg-rose-800">
                Guardar Gestión de Rescate
              </button>
            </div>
          </form>
        )}
      </SideDrawer>
    </div>
  );
}

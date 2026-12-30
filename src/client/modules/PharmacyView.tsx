import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  Pill,
  Search,
  ShieldAlert,
  TrendingUp,
  User,
} from 'lucide-react';
import {
  computePharmacyCohortSummary,
  evaluatePatientPharmacy,
  PharmacyPickupStatus,
} from '../../shared/rulesEngine';
import { ClinicalNeed, Medication, Patient, RoleDefinition } from '../../shared/types';
import { matchesRutSearch } from '../../shared/rut';
import { pscvApi } from '../api';
import {
  EmptyState,
  KpiCard,
  ModalDialog,
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  StatusIndicator,
  Surface,
} from '../components/ui';

type PharmacySubTab = 'bandeja' | 'cruce' | 'bitacora';
type PickupFilter = 'ALL' | PharmacyPickupStatus | 'SEGURIDAD' | 'INERCIA';
type CompFilter = 'ALL' | 'NO_COMP' | 'COMP';

export function PharmacyView({
  patients,
  needs,
  cutDate,
  roleDef,
  onPharmacyUpdated,
  onOpenQuickPatient,
  onOpenFullRecord,
  onRequestAppointment,
  onNavigateImports,
}: {
  patients: Patient[];
  needs: ClinicalNeed[];
  cutDate: string;
  roleDef: RoleDefinition;
  onPharmacyUpdated: () => void;
  onOpenQuickPatient: (patientId: string) => void;
  onOpenFullRecord: (patientId: string) => void;
  onRequestAppointment: (patient: Patient, need?: ClinicalNeed) => void;
  onNavigateImports: () => void;
}) {
  const [subTab, setSubTab] = useState<PharmacySubTab>('bandeja');
  const [search, setSearch] = useState('');
  const [pickupFilter, setPickupFilter] = useState<PickupFilter>('ALL');
  const [compFilter, setCompFilter] = useState<CompFilter>('ALL');
  const [bandejaPage, setBandejaPage] = useState(1);
  const [bandejaPageSize, setBandejaPageSize] = useState(10);
  const [bitacoraPage, setBitacoraPage] = useState(1);
  const [bitacoraPageSize, setBitacoraPageSize] = useState(10);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Modal: Register FOFAR Dispensation
  const [dispModalPatient, setDispModalPatient] = useState<Patient | null>(null);
  const [dispForm, setDispForm] = useState({
    medicationId: '',
    drugName: '',
    dose: '',
    dispensedAt: cutDate,
    coverageDays: 30,
    prescriptionExpiresAt: '',
    adherence: 'Alta' as Medication['adherence'],
    pharmaceuticalNote: '',
  });
  const [savingDisp, setSavingDisp] = useState(false);

  // Modal: Register SFT / Morisky Review
  const [reviewModalPatient, setReviewModalPatient] = useState<Patient | null>(null);
  const [reviewForm, setReviewForm] = useState({
    reviewedAt: cutDate,
    reviewType: 'Seguimiento Farmacoterapéutico (SFT)' as
      | 'Seguimiento Farmacoterapéutico (SFT)'
      | 'Conciliación / Revisión ECICEP'
      | 'Consejería FOFAR'
      | 'Alerta PRM / Seguridad',
    moriskyResult: 'Adherente' as 'Adherente' | 'No adherente' | 'No evaluado',
    prmDetected: '',
    interventionSummary: '',
    therapeuticInertiaFlag: false,
    pickupStatusAtReview: 'Al día' as 'Al día' | 'Atraso en retiro' | 'Receta vencida',
  });
  const [savingReview, setSavingReview] = useState(false);

  const summary = useMemo(() => computePharmacyCohortSummary(patients, cutDate), [patients, cutDate]);

  const activePatientsWithMeds = useMemo(() => {
    return patients.filter((p) => p.programStatus === 'Activo' && p.medications.some((m) => !m.endedAt));
  }, [patients]);

  const needsByPatient = useMemo(() => {
    const map = new Map<string, ClinicalNeed[]>();
    for (const n of needs) {
      if (n.status === 'Resuelta' || n.status === 'Descartada') continue;
      if (n.ruleCode !== 'PSCV-FOFAR-01' && n.ruleCode !== 'PSCV-FARM-02') continue;
      const list = map.get(n.patientId) || [];
      list.push(n);
      map.set(n.patientId, list);
    }
    return map;
  }, [needs]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activePatientsWithMeds
      .map((p) => ({
        patient: p,
        evalPh: summary.evaluations[p.id] ?? evaluatePatientPharmacy(p, cutDate),
        phNeeds: needsByPatient.get(p.id) ?? [],
      }))
      .filter(({ patient, evalPh }) => {
        if (q) {
          const hit =
            patient.fullName.toLowerCase().includes(q) ||
            matchesRutSearch(patient.rutMasked, q) ||
            patient.medications.some((m) => m.drugName.toLowerCase().includes(q));
          if (!hit) return false;
        }
        if (pickupFilter === 'SEGURIDAD') {
          if (evalPh.safetyAlerts.length === 0) return false;
        } else if (pickupFilter === 'INERCIA') {
          if (!evalPh.possibleTherapeuticInertia) return false;
        } else if (pickupFilter !== 'ALL') {
          if (evalPh.pickupStatus !== pickupFilter) return false;
        }

        const isUncomp =
          patient.htaCompensated === 'No compensado' ||
          patient.dm2Compensated === 'No compensado' ||
          patient.ldlCompensated === 'No compensado';
        if (compFilter === 'NO_COMP' && !isUncomp) return false;
        if (compFilter === 'COMP' && isUncomp) return false;
        return true;
      })
      .sort((a, b) => {
        // Prioritize safety alerts, overdue pickups, and therapeutic inertia
        const scoreA =
          a.evalPh.safetyAlerts.length * 100 +
          (a.evalPh.pickupStatus === 'Receta vencida' ? 50 : 0) +
          a.evalPh.maxPickupOverdueDays +
          (a.evalPh.possibleTherapeuticInertia ? 25 : 0);
        const scoreB =
          b.evalPh.safetyAlerts.length * 100 +
          (b.evalPh.pickupStatus === 'Receta vencida' ? 50 : 0) +
          b.evalPh.maxPickupOverdueDays +
          (b.evalPh.possibleTherapeuticInertia ? 25 : 0);
        return scoreB - scoreA;
      });
  }, [activePatientsWithMeds, summary.evaluations, cutDate, needsByPatient, search, pickupFilter, compFilter]);

  useEffect(() => {
    setBandejaPage(1);
  }, [search, pickupFilter, compFilter, bandejaPageSize]);

  const totalBandejaPages = Math.max(1, Math.ceil(filteredRows.length / bandejaPageSize));
  const safeBandejaPage = Math.min(bandejaPage, totalBandejaPages);
  const paginatedRows = useMemo(() => {
    const start = (safeBandejaPage - 1) * bandejaPageSize;
    return filteredRows.slice(start, start + bandejaPageSize);
  }, [filteredRows, safeBandejaPage, bandejaPageSize]);

  const allReviews = useMemo(() => {
    const items: Array<{
      patient: Patient;
      review: NonNullable<Patient['pharmacyReviews']>[number];
    }> = [];
    for (const p of patients) {
      for (const r of p.pharmacyReviews || []) {
        items.push({ patient: p, review: r });
      }
    }
    return items.sort((a, b) => b.review.reviewedAt.localeCompare(a.review.reviewedAt));
  }, [patients]);

  const totalBitacoraPages = Math.max(1, Math.ceil(allReviews.length / bitacoraPageSize));
  const safeBitacoraPage = Math.min(bitacoraPage, totalBitacoraPages);
  const paginatedReviews = useMemo(() => {
    const start = (safeBitacoraPage - 1) * bitacoraPageSize;
    return allReviews.slice(start, start + bitacoraPageSize);
  }, [allReviews, safeBitacoraPage, bitacoraPageSize]);

  const openDispensationModal = (p: Patient) => {
    const firstActive = p.medications.find((m) => !m.endedAt);
    setActionError(null);
    setDispModalPatient(p);
    setDispForm({
      medicationId: firstActive?.id || '',
      drugName: firstActive?.drugName || 'Losartán 50 mg',
      dose: firstActive?.dose || '50 mg',
      dispensedAt: cutDate,
      coverageDays: firstActive?.coverageDays ?? 30,
      prescriptionExpiresAt: firstActive?.prescriptionExpiresAt || '',
      adherence: firstActive?.adherence || 'Alta',
      pharmaceuticalNote: '',
    });
  };

  const openReviewModal = (p: Patient) => {
    const ev = summary.evaluations[p.id] ?? evaluatePatientPharmacy(p, cutDate);
    setActionError(null);
    setReviewModalPatient(p);
    setReviewForm({
      reviewedAt: cutDate,
      reviewType:
        ev.safetyAlerts.length > 0
          ? 'Alerta PRM / Seguridad'
          : ev.pickupStatus === 'Atraso en retiro FOFAR'
          ? 'Consejería FOFAR'
          : 'Seguimiento Farmacoterapéutico (SFT)',
      moriskyResult: ev.hasLowAdherence ? 'No adherente' : 'Adherente',
      prmDetected:
        ev.safetyAlerts[0] ||
        ev.inertiaReason ||
        (ev.pickupStatus !== 'Al día' ? ev.pickupSummary : 'Sin PRM crítico; refuerzo de adherencia'),
      interventionSummary: '',
      therapeuticInertiaFlag: ev.possibleTherapeuticInertia,
      pickupStatusAtReview:
        ev.pickupStatus === 'Receta vencida'
          ? 'Receta vencida'
          : ev.pickupStatus === 'Atraso en retiro FOFAR'
          ? 'Atraso en retiro'
          : 'Al día',
    });
  };

  const handleSaveDispensation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispModalPatient) return;
    setSavingDisp(true);
    setActionError(null);
    try {
      await pscvApi.recordPharmacyDispensation({
        patientId: dispModalPatient.id,
        medicationId: dispForm.medicationId || undefined,
        drugName: dispForm.drugName,
        dose: dispForm.dose || undefined,
        dispensedAt: dispForm.dispensedAt,
        coverageDays: Number(dispForm.coverageDays) || 30,
        prescriptionExpiresAt: dispForm.prescriptionExpiresAt || undefined,
        adherence: dispForm.adherence,
        pharmaceuticalNote: dispForm.pharmaceuticalNote || undefined,
      });
      setActionSuccess(`Retiro FOFAR registrado para ${dispModalPatient.fullName}.`);
      setDispModalPatient(null);
      onPharmacyUpdated();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setSavingDisp(false);
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModalPatient) return;
    setSavingReview(true);
    setActionError(null);
    try {
      await pscvApi.recordPharmacyReview({
        patientId: reviewModalPatient.id,
        reviewedAt: reviewForm.reviewedAt,
        reviewType: reviewForm.reviewType,
        moriskyResult: reviewForm.moriskyResult,
        prmDetected: reviewForm.prmDetected,
        interventionSummary: reviewForm.interventionSummary,
        therapeuticInertiaFlag: reviewForm.therapeuticInertiaFlag,
        pickupStatusAtReview: reviewForm.pickupStatusAtReview,
      });
      setActionSuccess(`Seguimiento farmacoterapéutico registrado para ${reviewModalPatient.fullName}.`);
      setReviewModalPatient(null);
      onPharmacyUpdated();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setSavingReview(false);
    }
  };

  if (!roleDef.canViewClinicalDetail) {
    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<Pill className="w-5 h-5" />}
          title="Gestión Farmacéutica APS (FOFAR), Adherencia y Seguridad"
          description="Seguimiento de continuidad de retiros FOFAR, vigencia de recetas crónicas, alertas de seguridad renal y titulación HEARTS"
        />
        <Surface className="p-6 text-xs text-slate-600 dark:text-slate-300 space-y-2">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            Acceso clínico nominal restringido para el perfil {roleDef.name}
          </div>
          <p>
            Conforme a la Ley 20.584 y Ley 21.719 de protección de datos sensibles, el detalle farmacoterapéutico nominal y las alertas PRM solo están disponibles para Químico Farmacéutico FOFAR y equipo clínico autorizado.
          </p>
        </Surface>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<Pill className="w-5 h-5" />}
        title="Gestión Farmacéutica APS (FOFAR), Adherencia y Seguridad"
        description="Seguimiento de retiros FOFAR, vigencia de recetas crónicas, seguridad renal/hipoglicemia y cruce compensación vs. inercia terapéutica HEARTS."
        actions={
          roleDef.canImportData ? (
            <button
              type="button"
              onClick={onNavigateImports}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium shadow-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
              Importar Excel FOFAR
            </button>
          ) : undefined
        }
      />

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300 flex items-center justify-between gap-2">
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            className="text-[11px] font-medium underline"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* 5-KPI Executive Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <KpiCard
          title="Adherencia / Retiro al día"
          value={`${summary.adherenceRatePct}%`}
          subValue={`${summary.highAdherenceCount}/${summary.totalWithMeds}`}
          tone={summary.adherenceRatePct >= 80 ? 'success' : 'warning'}
          statusLabel={summary.adherenceRatePct >= 80 ? 'Meta FOFAR >=80%' : 'Brecha adherencia'}
          progressPct={summary.adherenceRatePct}
          icon={<Pill className="w-3.5 h-3.5" />}
          onClick={() => {
            setSubTab('bandeja');
            setPickupFilter('ALL');
          }}
        />
        <KpiCard
          title="Atraso retiro FOFAR (>10d)"
          value={String(summary.overduePickupCount)}
          subValue="pacientes"
          tone={summary.overduePickupCount === 0 ? 'success' : 'danger'}
          statusLabel={summary.overduePickupCount === 0 ? 'Sin rezago crítico' : 'Requiere rescate FOFAR'}
          icon={<Clock className="w-3.5 h-3.5" />}
          onClick={() => {
            setSubTab('bandeja');
            setPickupFilter('Atraso en retiro FOFAR');
          }}
        />
        <KpiCard
          title="Recetas vencidas / por vencer"
          value={String(summary.expiredOrExpiringRxCount)}
          subValue="crónicas"
          tone={summary.expiredOrExpiringRxCount === 0 ? 'success' : 'warning'}
          statusLabel={summary.expiredOrExpiringRxCount === 0 ? 'Recetas vigentes' : 'Coordinar renovación'}
          icon={<ClipboardCheck className="w-3.5 h-3.5" />}
          onClick={() => {
            setSubTab('bandeja');
            setPickupFilter('Receta vencida');
          }}
        />
        <KpiCard
          title="Alertas seguridad (PRM)"
          value={String(summary.safetyAlertPatientsCount)}
          subValue="VFGe / Creat / Hipoglic."
          tone={summary.safetyAlertPatientsCount === 0 ? 'success' : 'danger'}
          statusLabel={summary.safetyAlertPatientsCount === 0 ? 'Sin alertas activas' : 'Revisión QF prioritaria'}
          icon={<ShieldAlert className="w-3.5 h-3.5" />}
          onClick={() => {
            setSubTab('bandeja');
            setPickupFilter('SEGURIDAD');
          }}
        />
        <KpiCard
          title="Posible inercia HEARTS"
          value={String(summary.possibleInertiaCount)}
          subValue="retiro al día + no comp."
          tone={summary.possibleInertiaCount === 0 ? 'success' : 'info'}
          statusLabel="Evaluar titulación 4 sem."
          icon={<TrendingUp className="w-3.5 h-3.5" />}
          onClick={() => {
            setSubTab('cruce');
          }}
        />
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          items={[
            { id: 'bandeja', label: 'Bandeja FOFAR', count: filteredRows.length },
            { id: 'cruce', label: 'Cruce Adherencia e Inercia' },
            { id: 'bitacora', label: 'Bitácora SFT / Morisky', count: allReviews.length },
          ]}
        />

        {subTab === 'bandeja' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar paciente, RUT o fármaco..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <select
              aria-label="Filtrar estado FOFAR y seguridad"
              value={pickupFilter}
              onChange={(e) => setPickupFilter(e.target.value as PickupFilter)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Estado FOFAR: Todos</option>
              <option value="Atraso en retiro FOFAR">Atraso retiro (&gt;10 días)</option>
              <option value="Receta vencida">Receta vencida</option>
              <option value="Por vencer">Por vencer (&lt;=15 días)</option>
              <option value="Al día">Retiro al día</option>
              <option value="SEGURIDAD">Solo con alertas PRM</option>
              <option value="INERCIA">Posible inercia HEARTS</option>
            </select>

            <select
              aria-label="Filtrar compensación clínica"
              value={compFilter}
              onChange={(e) => setCompFilter(e.target.value as CompFilter)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Toda compensación</option>
              <option value="NO_COMP">Solo descompensados</option>
              <option value="COMP">Compensados</option>
            </select>
          </div>
        ) : (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Reglas normativas activas: <span className="font-mono">PSCV-FOFAR-01</span> ·{' '}
            <span className="font-mono">PSCV-FARM-02</span>
          </span>
        )}
      </div>

      {/* SUB-TAB 1: BANDEJA FARMACOTERAPÉUTICA */}
      {subTab === 'bandeja' && (
        <div className="space-y-4">
          {filteredRows.length === 0 ? (
            <EmptyState
              title="Sin pacientes para el filtro seleccionado"
              description="Ajusta el buscador o los filtros FOFAR/compensación para visualizar otros esquemas farmacológicos activos."
              actionLabel="Restablecer filtros"
              onAction={() => {
                setSearch('');
                setPickupFilter('ALL');
                setCompFilter('ALL');
              }}
            />
          ) : (
            <Surface className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">Paciente / ECICEP</th>
                      <th className="py-3 px-3 font-semibold">Esquema Activo</th>
                      <th className="py-3 px-3 font-semibold">Estado Retiro FOFAR</th>
                      <th className="py-3 px-3 font-semibold">Vigencia Receta</th>
                      <th className="py-3 px-3 font-semibold">Seguridad / Inercia HEARTS</th>
                      <th className="py-3 px-4 font-semibold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {paginatedRows.map(({ patient, evalPh, phNeeds }) => {
                      const activeMeds = patient.medications.filter((m) => !m.endedAt);
                      const tone =
                        evalPh.pickupStatus === 'Al día'
                          ? 'success'
                          : evalPh.pickupStatus === 'Por vencer'
                          ? 'warning'
                          : 'danger';
                      const rowTint =
                        evalPh.safetyAlerts.length > 0 || evalPh.pickupStatus === 'Receta vencida'
                          ? 'bg-rose-50/35 dark:bg-rose-950/15 border-l-4 border-l-rose-500'
                          : evalPh.pickupStatus === 'Atraso en retiro FOFAR' || evalPh.pickupStatus === 'Por vencer'
                          ? 'border-l-4 border-l-amber-400'
                          : 'border-l-4 border-l-emerald-500';

                      return (
                        <tr
                          key={patient.id}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-top ${rowTint}`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-start gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0 mt-0.5">
                                <User className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onOpenQuickPatient(patient.id)}
                                  className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 text-left block truncate"
                                >
                                  {patient.fullName}
                                </button>
                                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                                  {patient.rutMasked} · {patient.age} a · ECICEP {patient.ecicep.stratum}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  HTA: {patient.htaCompensated} · DM2: {patient.dm2Compensated}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 max-w-[240px]">
                            <div className="space-y-1">
                              {activeMeds.slice(0, 3).map((m) => (
                                <div key={m.id} className="text-[11px] text-slate-700 dark:text-slate-300">
                                  <span className="font-medium">{m.drugName}</span>{' '}
                                  <span className="text-slate-500">({m.dose})</span>
                                </div>
                              ))}
                              {activeMeds.length > 3 && (
                                <div className="text-[11px] text-slate-500">
                                  +{activeMeds.length - 3} fármaco(s) adicional(es)
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <StatusIndicator tone={tone} label={evalPh.pickupStatus} />
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                              Últ: {evalPh.lastDispensedAt ?? 'S/D'}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              Próx: {evalPh.nearestPickupDueAt ?? 'S/D'}
                              {evalPh.maxPickupOverdueDays > 0 ? ` (+${evalPh.maxPickupOverdueDays}d)` : ''}
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-[11px]">
                            <div>{evalPh.nearestPrescriptionExpiryAt ?? 'Sin fecha'}</div>
                            <div className="text-slate-500 font-sans mt-0.5">
                              {evalPh.hasLowAdherence ? 'Adherencia Baja/Parcial' : 'Morisky / Adh. Al día'}
                            </div>
                          </td>

                          <td className="py-3 px-3 max-w-[280px]">
                            {evalPh.safetyAlerts.length > 0 ? (
                              <div className="space-y-1">
                                {evalPh.safetyAlerts.map((al, i) => (
                                  <div key={i} className="text-[11px] text-rose-700 dark:text-rose-400 font-medium">
                                    • {al}
                                  </div>
                                ))}
                              </div>
                            ) : evalPh.possibleTherapeuticInertia ? (
                              <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                                {evalPh.inertiaReason}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                Sin PRM activo · {evalPh.decompensationCause}
                              </span>
                            )}
                            {phNeeds.length > 0 && (
                              <div className="text-[10px] font-mono text-slate-500 mt-1">
                                {phNeeds.length} necesidad(es) abierta(s)
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                              {roleDef.canEditClinical && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openDispensationModal(patient)}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-700 text-white hover:bg-rose-800 font-medium text-[11px]"
                                  >
                                    Registrar retiro
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openReviewModal(patient)}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium"
                                  >
                                    SFT / Morisky
                                  </button>
                                </>
                              )}
                              {roleDef.canManageAppointments && (
                                <button
                                  type="button"
                                  title="Solicitar cita médica de renovación o ajuste terapéutico"
                                  onClick={() => onRequestAppointment(patient, phNeeds[0])}
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenFullRecord(patient.id)}
                                className="px-2 py-1.5 rounded-lg text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
                              >
                                Ficha
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={safeBandejaPage}
                totalPages={totalBandejaPages}
                pageSize={bandejaPageSize}
                totalItems={filteredRows.length}
                itemLabel="pacientes con esquema activo"
                onPageChange={setBandejaPage}
                onPageSizeChange={(n) => {
                  setBandejaPageSize(n);
                  setBandejaPage(1);
                }}
              />
            </Surface>
          )}
        </div>
      )}

      {/* SUB-TAB 2: CRUCE COMPENSACIÓN VS ADHERENCIA & INERCIA TERAPÉUTICA */}
      {subTab === 'cruce' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Surface className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Descompensados con Baja Adherencia / Atraso FOFAR ({summary.uncompensatedLowAdherenceCount})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Prioridad de rescate farmacéutico, consejería Morisky y renovación FOFAR antes de escalar dosis
                  </p>
                </div>
                <StatusIndicator tone="warning" label="Rescate FOFAR" />
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activePatientsWithMeds
                  .map((p) => ({ p, ev: summary.evaluations[p.id] ?? evaluatePatientPharmacy(p, cutDate) }))
                  .filter(({ ev }) => ev.decompensationCause === 'Baja adherencia / Atraso retiro FOFAR')
                  .map(({ p, ev }) => (
                    <div key={p.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenQuickPatient(p.id)}
                          className="font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                        >
                          {p.fullName}
                        </button>
                        <div className="text-[11px] text-slate-500 mt-0.5">{ev.pickupSummary}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {roleDef.canEditClinical && (
                          <button
                            type="button"
                            onClick={() => openReviewModal(p)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            Consejería
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                {summary.uncompensatedLowAdherenceCount === 0 && (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Sin pacientes descompensados por atraso de retiro o baja adherencia al corte {cutDate}.
                  </div>
                )}
              </div>
            </Surface>

            <Surface className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Descompensados con Retiro al Día — Posible Inercia HEARTS ({summary.uncompensatedUpToDateCount})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Retiro FOFAR al día sin lograr meta PA/HbA1c/LDL: candidatos a intensificación cada 4 semanas (Vía HEARTS/DM2)
                  </p>
                </div>
                <StatusIndicator tone="info" label="Titulación 4 sem." />
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activePatientsWithMeds
                  .map((p) => ({ p, ev: summary.evaluations[p.id] ?? evaluatePatientPharmacy(p, cutDate) }))
                  .filter(({ ev }) => ev.decompensationCause === 'Posible inercia terapéutica (Retiro al día)')
                  .map(({ p, ev }) => (
                    <div key={p.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenQuickPatient(p.id)}
                          className="font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                        >
                          {p.fullName}
                        </button>
                        <div className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5">
                          {ev.inertiaReason}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {roleDef.canManageAppointments && (
                          <button
                            type="button"
                            onClick={() => onRequestAppointment(p, needsByPatient.get(p.id)?.[0])}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-rose-700 text-white text-[11px]"
                          >
                            Citar ajuste médico
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                {summary.uncompensatedUpToDateCount === 0 && (
                  <div className="py-6 text-center text-xs text-slate-500">
                    Sin casos sugerentes de inercia terapéutica al corte {cutDate}.
                  </div>
                )}
              </div>
            </Surface>
          </div>

          <Surface className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Vigilancia de Seguridad Farmacoterapéutica ({summary.safetyAlertPatientsCount} pacientes)
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activePatientsWithMeds
                .map((p) => ({ p, ev: summary.evaluations[p.id] ?? evaluatePatientPharmacy(p, cutDate) }))
                .filter(({ ev }) => ev.safetyAlerts.length > 0)
                .map(({ p, ev }) => (
                  <div key={p.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenFullRecord(p.id)}
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                      >
                        {p.fullName} ({p.rutMasked})
                      </button>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-rose-700 dark:text-rose-400">
                        {ev.safetyAlerts.map((al, i) => (
                          <li key={i}>• {al}</li>
                        ))}
                      </ul>
                    </div>
                    {roleDef.canEditClinical && (
                      <button
                        type="button"
                        onClick={() => openReviewModal(p)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                      >
                        Registrar intervención PRM
                      </button>
                    )}
                  </div>
                ))}
              {summary.safetyAlertPatientsCount === 0 && (
                <div className="py-5 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  Sin alertas activas de seguridad renal (Metformina/VFGe, IECA/ARA-II sin Creatinina) ni hipoglicemias reiteradas.
                </div>
              )}
            </div>
          </Surface>
        </div>
      )}

      {/* SUB-TAB 3: BITÁCORA SFT / MORISKY */}
      {subTab === 'bitacora' && (
        <Surface className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Bitácora de Seguimiento Farmacoterapéutico (SFT), Adherencia Morisky e Intervenciones FOFAR
            </h3>
          </div>
          {allReviews.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Aún no hay intervenciones SFT registradas"
                description="Utiliza el botón SFT / Morisky en la Bandeja FOFAR para documentar entrevistas farmacéuticas y problemas relacionados con medicamentos."
              />
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 px-4 text-xs">
                {paginatedReviews.map(({ patient, review }) => (
                  <div key={review.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {review.reviewedAt}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenFullRecord(patient.id)}
                          className="font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                        >
                          {patient.fullName}
                        </button>
                        <span className="text-[11px] px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                          {review.reviewType}
                        </span>
                        <StatusIndicator
                          tone={review.moriskyResult === 'Adherente' ? 'success' : 'warning'}
                          label={`Morisky: ${review.moriskyResult}`}
                        />
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">
                        <strong>PRM / Hallazgo:</strong> {review.prmDetected}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">
                        <strong>Intervención QF:</strong> {review.interventionSummary}
                      </p>
                    </div>
                    <div className="text-[11px] text-slate-500 text-right shrink-0">
                      <div>{review.reviewerName}</div>
                      <div>Retiro: {review.pickupStatusAtReview}</div>
                      {review.therapeuticInertiaFlag && (
                        <div className="text-indigo-700 dark:text-indigo-300 font-medium">
                          Inercia terapéutica marcada
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <PaginationBar
                page={safeBitacoraPage}
                totalPages={totalBitacoraPages}
                pageSize={bitacoraPageSize}
                totalItems={allReviews.length}
                itemLabel="intervenciones SFT"
                onPageChange={setBitacoraPage}
                onPageSizeChange={(n) => {
                  setBitacoraPageSize(n);
                  setBitacoraPage(1);
                }}
              />
            </>
          )}
        </Surface>
      )}

      {/* MODAL: REGISTRAR RETIRO FOFAR */}
      <ModalDialog
        open={Boolean(dispModalPatient)}
        onClose={() => setDispModalPatient(null)}
        title={`Registrar Retiro / Dispensación FOFAR`}
        subtitle={dispModalPatient ? `${dispModalPatient.fullName} · ${dispModalPatient.rutMasked}` : ''}
      >
        {dispModalPatient && (
          <form onSubmit={handleSaveDispensation} className="space-y-3 text-xs">
            {dispModalPatient.medications.filter((m) => !m.endedAt).length > 0 && (
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Seleccionar fármaco activo del esquema
                </span>
                <select
                  value={dispForm.medicationId}
                  onChange={(e) => {
                    const med = dispModalPatient.medications.find((m) => m.id === e.target.value);
                    setDispForm({
                      ...dispForm,
                      medicationId: e.target.value,
                      drugName: med ? med.drugName : dispForm.drugName,
                      dose: med ? med.dose : dispForm.dose,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {dispModalPatient.medications
                    .filter((m) => !m.endedAt)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.drugName} ({m.dose})
                      </option>
                    ))}
                  <option value="">-- Otro fármaco FOFAR --</option>
                </select>
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-medium">Fármaco</span>
                <input
                  type="text"
                  required
                  value={dispForm.drugName}
                  onChange={(e) => setDispForm({ ...dispForm, drugName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Dosis</span>
                <input
                  type="text"
                  value={dispForm.dose}
                  onChange={(e) => setDispForm({ ...dispForm, dose: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Fecha retiro en farmacia</span>
                <input
                  type="date"
                  required
                  value={dispForm.dispensedAt}
                  onChange={(e) => setDispForm({ ...dispForm, dispensedAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Días de cobertura</span>
                <input
                  type="number"
                  min={7}
                  max={180}
                  required
                  value={dispForm.coverageDays}
                  onChange={(e) => setDispForm({ ...dispForm, coverageDays: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Vencimiento receta crónica</span>
                <input
                  type="date"
                  value={dispForm.prescriptionExpiresAt}
                  onChange={(e) => setDispForm({ ...dispForm, prescriptionExpiresAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">Adherencia observada</span>
                <select
                  value={dispForm.adherence}
                  onChange={(e) => setDispForm({ ...dispForm, adherence: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Alta">Alta</option>
                  <option value="Parcial">Parcial</option>
                  <option value="Baja">Baja</option>
                  <option value="No evaluada">No evaluada</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium">Nota FOFAR / observación de entrega</span>
              <input
                type="text"
                placeholder="Ej. Retiro efectuado por familiar, refuerzo horario AM..."
                value={dispForm.pharmaceuticalNote}
                onChange={(e) => setDispForm({ ...dispForm, pharmaceuticalNote: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDispModalPatient(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingDisp}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 font-medium"
              >
                {savingDisp ? 'Guardando...' : 'Guardar Retiro FOFAR'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* MODAL: REGISTRAR SFT / MORISKY */}
      <ModalDialog
        open={Boolean(reviewModalPatient)}
        onClose={() => setReviewModalPatient(null)}
        title="Registrar Seguimiento Farmacoterapéutico (SFT / Morisky)"
        subtitle={reviewModalPatient ? `${reviewModalPatient.fullName} · ${reviewModalPatient.rutMasked}` : ''}
      >
        {reviewModalPatient && (
          <form onSubmit={handleSaveReview} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-medium">Tipo de atención QF</span>
                <select
                  value={reviewForm.reviewType}
                  onChange={(e) => setReviewForm({ ...reviewForm, reviewType: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Seguimiento Farmacoterapéutico (SFT)">Seguimiento Farmacoterapéutico (SFT)</option>
                  <option value="Conciliación / Revisión ECICEP">Conciliación / Revisión ECICEP</option>
                  <option value="Consejería FOFAR">Consejería FOFAR</option>
                  <option value="Alerta PRM / Seguridad">Alerta PRM / Seguridad</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium">Test Morisky-Green</span>
                <select
                  value={reviewForm.moriskyResult}
                  onChange={(e) => setReviewForm({ ...reviewForm, moriskyResult: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Adherente">Adherente</option>
                  <option value="No adherente">No adherente</option>
                  <option value="No evaluado">No evaluado</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium">Fecha evaluación</span>
                <input
                  type="date"
                  required
                  value={reviewForm.reviewedAt}
                  onChange={(e) => setReviewForm({ ...reviewForm, reviewedAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium">Estado retiro al evaluar</span>
                <select
                  value={reviewForm.pickupStatusAtReview}
                  onChange={(e) => setReviewForm({ ...reviewForm, pickupStatusAtReview: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Al día">Al día</option>
                  <option value="Atraso en retiro">Atraso en retiro</option>
                  <option value="Receta vencida">Receta vencida</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium">PRM / Hallazgo farmacoterapéutico</span>
              <input
                type="text"
                required
                value={reviewForm.prmDetected}
                onChange={(e) => setReviewForm({ ...reviewForm, prmDetected: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium">Intervención / Plan acordado</span>
              <textarea
                rows={3}
                required
                placeholder="Ej. Educación en toma nocturna, coordinación médica para ajuste de dosis según VFGe o paso HEARTS..."
                value={reviewForm.interventionSummary}
                onChange={(e) => setReviewForm({ ...reviewForm, interventionSummary: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>

            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={reviewForm.therapeuticInertiaFlag}
                onChange={(e) => setReviewForm({ ...reviewForm, therapeuticInertiaFlag: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>Marcar para revisión médica por posible inercia terapéutica (HEARTS 4 sem.)</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewModalPatient(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="px-4 py-2 rounded-xl bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 font-medium"
              >
                {savingReview ? 'Guardando...' : 'Guardar SFT / Morisky'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  Droplets,
  Filter,
  HeartPulse,
  Layers,
  MapPin,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  classifyPatientCvStatus,
  computeDashboardMetrics,
  computeHistoricalCompensationSeries,
  computeKdigoMatrix,
  CvCompensationBucket,
  CvCompensationQuickFilter,
  evaluateTargetStatus,
} from '../../shared/rulesEngine';
import { computeRempOfficialMatrix } from '../../shared/rempEngine';
import {
  canManageInstitutionalTargets,
  resolveScopedTargets,
} from '../../shared/targets';
import {
  Appointment,
  ClinicalNeed,
  DataQualityIssue,
  Institution,
  InstitutionalTarget,
  Patient,
  RenalAStage,
  RenalGStage,
  RescueProcess,
  RoleDefinition,
} from '../../shared/types';
import { TargetsConfigModal } from '../components/TargetsConfigModal';
import { ChartTooltip, KpiCard, SemanticTone, StatusIndicator, Surface } from '../components/ui';

export interface PatientDrilldownFilter {
  label: string;
  diagnosis?: string;
  htaCompensated?: string;
  dm2Compensated?: string;
  ldlCompensated?: string;
  cvRisk?: string;
  cvQuickStatus?: CvCompensationBucket;
  sectorName?: string;
  isMissedFollowUp?: boolean;
  renalIncomplete?: boolean;
  withoutSector?: boolean;
  hasOpenNeed?: boolean;
}

const CV_QUICK_FILTER_OPTIONS: {
  id: CvCompensationQuickFilter;
  label: string;
  shortLabel: string;
  description: string;
  dotClass: string;
  activeBtnClass: string;
  activeBadgeClass: string;
}[] = [
  {
    id: 'ALL',
    label: 'Todos',
    shortLabel: 'Todos',
    description: 'Población completa del establecimiento bajo control PSCV/ECICEP.',
    dotClass: 'bg-slate-400',
    activeBtnClass: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs',
    activeBadgeClass: 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900',
  },
  {
    id: 'COMPENSADO',
    label: 'Riesgo CV compensado',
    shortLabel: 'Compensado',
    description: 'Control multifactorial vigente (PA, HbA1c y LDL en meta aplicable) sin inasistencia activa.',
    dotClass: 'bg-emerald-500',
    activeBtnClass: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950 shadow-xs',
    activeBadgeClass: 'bg-white/20 text-white dark:bg-slate-950/15 dark:text-slate-950',
  },
  {
    id: 'EN_SEGUIMIENTO',
    label: 'En seguimiento',
    shortLabel: 'En seguimiento',
    description: 'Compensación parcial sin banderas rojas de alto riesgo, exámenes pendientes o control programado.',
    dotClass: 'bg-amber-500',
    activeBtnClass: 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs',
    activeBadgeClass: 'bg-white/20 text-white dark:bg-slate-950/15 dark:text-slate-950',
  },
  {
    id: 'ALTA_SOSPECHA',
    label: 'Alta sospecha de descompensación',
    shortLabel: 'Alta sospecha',
    description: 'PA ≥160/100 o HbA1c ≥9%, ≥2 dominios fuera de meta, RCV Alto/Muy Alto descompensado o inasistente, o alerta prioritaria abierta.',
    dotClass: 'bg-rose-500',
    activeBtnClass: 'bg-rose-600 text-white dark:bg-rose-500 dark:text-white shadow-xs',
    activeBadgeClass: 'bg-white/20 text-white dark:bg-white/20 dark:text-white',
  },
];

type DashboardTab =
  | 'resumen'
  | 'clinica'
  | 'preventiva'
  | 'continuidad'
  | 'asistencial'
  | 'calidad';

type MapLayerKey = 'htaPct' | 'dm2Pct' | 'renalPct' | 'missed';

const RISK_COLORS: Record<string, string> = {
  Bajo: '#10b981',
  Moderado: '#f59e0b',
  Alto: '#ea580c',
  'Muy Alto': '#f43f5e',
  'No evaluable': '#64748b',
};

const G_STAGES: Exclude<RenalGStage, 'Sin dato'>[] = ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'];
const A_STAGES: Exclude<RenalAStage, 'Sin dato'>[] = ['A1', 'A2', 'A3'];

const MAP_POLYGON_SLOTS = [
  { points: '18,22 145,14 162,92 84,122 16,96', lx: 84, ly: 66 },
  { points: '149,14 278,24 268,108 166,92', lx: 214, ly: 62 },
  { points: '16,100 84,126 154,110 144,194 24,186', lx: 86, ly: 152 },
  { points: '158,96 270,112 292,196 148,194', lx: 220, ly: 154 },
  { points: '24,190 146,198 162,258 36,252', lx: 92, ly: 226 },
  { points: '150,198 292,200 282,258 166,258', lx: 224, ly: 230 },
];

const MAP_LAYER_META: Record<MapLayerKey, { label: string; short: string }> = {
  htaPct: { label: 'Compensación HTA', short: 'HTA' },
  dm2Pct: { label: 'Compensación DM2', short: 'DM2' },
  renalPct: { label: 'Tamizaje Renal', short: 'Renal' },
  missed: { label: 'Inasistencias', short: 'Inasist.' },
};

function toneForTargetEval(status: ReturnType<typeof evaluateTargetStatus>['status']): SemanticTone {
  if (status === 'En meta') return 'success';
  if (status === 'Brecha moderada') return 'warning';
  if (status === 'Brecha crítica') return 'danger';
  return 'info';
}

function getPolygonFill(layer: MapLayerKey, val: number, selected: boolean): string {
  if (layer === 'missed') {
    if (val >= 3) return selected ? '#FB7185' : '#FCA5A5';
    if (val >= 1) return selected ? '#FBBF24' : '#FDE68A';
    return selected ? '#34D399' : '#86EFAC';
  }
  if (val < 45) return selected ? '#FB7185' : '#FCA5A5';
  if (val < 65) return selected ? '#FBBF24' : '#FCD34D';
  if (val < 78) return selected ? '#38BDF8' : '#7DD3FC';
  return selected ? '#34D399' : '#86EFAC';
}

function getCoverageBarClass(pct: number, status?: string): string {
  if (status === 'En meta') return 'bg-gradient-to-r from-emerald-500 to-teal-500';
  if (status === 'Brecha moderada') return 'bg-gradient-to-r from-amber-400 to-orange-500';
  if (status === 'Brecha crítica') return 'bg-gradient-to-r from-rose-400 to-rose-600';
  if (pct >= 75) return 'bg-gradient-to-r from-cyan-500 to-rose-500';
  if (pct >= 55) return 'bg-gradient-to-r from-amber-400 to-orange-500';
  return 'bg-gradient-to-r from-rose-400 to-rose-600';
}

export function DashboardView({
  patients,
  needs,
  appointments,
  rescues,
  dqIssues,
  targets,
  cutDate,
  roleDef,
  institutions = [],
  institutionId,
  userInstitutionId,
  onTargetsUpdated,
  onDrilldownPatients,
  onNavigateModule,
  onOpenQuickPatient,
}: {
  patients: Patient[];
  needs: ClinicalNeed[];
  appointments: Appointment[];
  rescues: RescueProcess[];
  dqIssues: DataQualityIssue[];
  targets: InstitutionalTarget[];
  cutDate: string;
  roleDef?: RoleDefinition;
  institutions?: Institution[];
  institutionId?: string;
  userInstitutionId?: string;
  onTargetsUpdated?: () => void;
  onDrilldownPatients: (filter: PatientDrilldownFilter) => void;
  onNavigateModule: (mod: string) => void;
  onOpenQuickPatient: (patientId: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('resumen');
  const [cvQuickFilter, setCvQuickFilter] = useState<CvCompensationQuickFilter>('ALL');
  const [metricBasis, setMetricBasis] = useState<'REMP' | 'ACTIVA'>('REMP');
  const [mapLayer, setMapLayer] = useState<MapLayerKey>('htaPct');
  const [selectedSector, setSelectedSector] = useState<string>('');
  const [trendHorizon, setTrendHorizon] = useState<6 | 12 | 24>(12);
  const [trendMetricMode, setTrendMetricMode] = useState<'pct' | 'count'>('pct');
  const [showTargetsModal, setShowTargetsModal] = useState(false);

  const canManageTargets = canManageInstitutionalTargets(roleDef);
  const defaultPeriodYear = useMemo(() => {
    const y = Number(cutDate.slice(0, 4));
    return Number.isFinite(y) && y >= 2020 ? y : 2026;
  }, [cutDate]);

  const scopedTargets = useMemo(
    () => resolveScopedTargets(targets, institutionId, defaultPeriodYear),
    [targets, institutionId, defaultPeriodYear]
  );

  const openNeedsByPatient = useMemo(() => {
    const map = new Map<string, ClinicalNeed[]>();
    for (const n of needs) {
      if (n.status !== 'Abierta' && n.status !== 'En gestión') continue;
      const list = map.get(n.patientId);
      if (list) list.push(n);
      else map.set(n.patientId, [n]);
    }
    return map;
  }, [needs]);

  const quickFilterCounts = useMemo(() => {
    const active = patients.filter((p) => p.programStatus === 'Activo');
    const counts: Record<CvCompensationQuickFilter, number> = {
      ALL: active.length,
      COMPENSADO: 0,
      EN_SEGUIMIENTO: 0,
      ALTA_SOSPECHA: 0,
    };
    for (const p of active) {
      const bucket = classifyPatientCvStatus(p, openNeedsByPatient.get(p.id) ?? [], cutDate);
      counts[bucket] += 1;
    }
    return counts;
  }, [patients, openNeedsByPatient, cutDate]);

  const {
    scopedPatients,
    scopedNeeds,
    scopedAppointments,
    scopedRescues,
    scopedDqIssues,
  } = useMemo(() => {
    if (cvQuickFilter === 'ALL') {
      return {
        scopedPatients: patients,
        scopedNeeds: needs,
        scopedAppointments: appointments,
        scopedRescues: rescues,
        scopedDqIssues: dqIssues,
      };
    }
    const filtered = patients.filter(
      (p) =>
        p.programStatus === 'Activo' &&
        classifyPatientCvStatus(p, openNeedsByPatient.get(p.id) ?? [], cutDate) === cvQuickFilter
    );
    const idSet = new Set(filtered.map((p) => p.id));
    return {
      scopedPatients: filtered,
      scopedNeeds: needs.filter((n) => idSet.has(n.patientId)),
      scopedAppointments: appointments.filter((a) => idSet.has(a.patientId)),
      scopedRescues: rescues.filter((r) => idSet.has(r.patientId)),
      scopedDqIssues: dqIssues.filter((d) => !d.patientId || idSet.has(d.patientId)),
    };
  }, [patients, needs, appointments, rescues, dqIssues, cvQuickFilter, openNeedsByPatient, cutDate]);

  const activeQuickMeta = useMemo(
    () => CV_QUICK_FILTER_OPTIONS.find((opt) => opt.id === cvQuickFilter) ?? CV_QUICK_FILTER_OPTIONS[0],
    [cvQuickFilter]
  );

  const handleDrilldown = (filter: PatientDrilldownFilter) => {
    if (cvQuickFilter !== 'ALL' && !filter.cvQuickStatus) {
      onDrilldownPatients({
        ...filter,
        cvQuickStatus: cvQuickFilter,
        label: `${filter.label} · ${activeQuickMeta.label}`,
      });
      return;
    }
    onDrilldownPatients(filter);
  };

  const metrics = useMemo(
    () =>
      computeDashboardMetrics(
        scopedPatients,
        scopedNeeds,
        scopedAppointments,
        scopedRescues,
        scopedDqIssues,
        targets,
        cutDate
      ),
    [scopedPatients, scopedNeeds, scopedAppointments, scopedRescues, scopedDqIssues, targets, cutDate]
  );

  const populationTrends = useMemo(
    () => computeHistoricalCompensationSeries(scopedPatients, cutDate, trendHorizon),
    [scopedPatients, cutDate, trendHorizon]
  );

  const trendSummary = useMemo(() => {
    if (populationTrends.length === 0) {
      return {
        htaDeltaPct: 0,
        dm2DeltaPct: 0,
        htaDeltaCount: 0,
        dm2DeltaCount: 0,
        latest: null,
      };
    }
    const first = populationTrends[0];
    const latest = populationTrends[populationTrends.length - 1];
    return {
      htaDeltaPct: Math.round((latest.htaPct - first.htaPct) * 10) / 10,
      dm2DeltaPct: Math.round((latest.dm2Pct - first.dm2Pct) * 10) / 10,
      htaDeltaCount: latest.htaCount - first.htaCount,
      dm2DeltaCount: latest.dm2Count - first.dm2Count,
      latest,
    };
  }, [populationTrends]);

  const kdigoGrid = useMemo(() => computeKdigoMatrix(scopedPatients), [scopedPatients]);

  const rempMatrix = useMemo(
    () => computeRempOfficialMatrix(scopedPatients, cutDate),
    [scopedPatients, cutDate]
  );

  const rempStats = useMemo(() => {
    const byRow = new Map<number, (typeof rempMatrix.rows)[number]>();
    for (const r of rempMatrix.rows) byRow.set(r.excelRow, r);
    const uniqueCount = (...excelRows: number[]) => {
      const seen = new Set<string>();
      for (const num of excelRows) {
        for (const p of byRow.get(num)?.totalPatients ?? []) seen.add(p.id);
      }
      return seen.size;
    };
    const roundPct = (num: number, den: number) =>
      den <= 0 ? 0 : Math.round((num / den) * 1000) / 10;

    const r12 = byRow.get(12);
    const r16 = byRow.get(16);
    const r17 = byRow.get(17);

    const totalPscv = r12?.totals[0] ?? 0;
    const male = r12?.totals[1] ?? 0;
    const female = r12?.totals[2] ?? 0;

    const htaDen = r16?.totals[0] ?? 0;
    const htaNum = uniqueCount(28, 29);
    const dm2Den = r17?.totals[0] ?? 0;
    const dm2Num = uniqueCount(30, 31);

    return {
      totalPscv,
      male,
      female,
      abandonedCount: rempMatrix.auditHighlights.abandonedOver11m29dCount,
      dm1ExcludedCount: rempMatrix.auditHighlights.dm1ExcludedFromDm2Count,
      hta: { num: htaNum, den: htaDen, pct: roundPct(htaNum, htaDen) },
      dm2: { num: dm2Num, den: dm2Den, pct: roundPct(dm2Num, dm2Den) },
      htaExcluded: Math.max(0, metrics.hta.den - htaDen),
      dm2Excluded: Math.max(0, metrics.dm2.den - dm2Den),
    };
  }, [rempMatrix, metrics.hta.den, metrics.dm2.den]);

  const displayHta = metricBasis === 'REMP' ? rempStats.hta : metrics.hta;
  const displayDm2 = metricBasis === 'REMP' ? rempStats.dm2 : metrics.dm2;

  const htaEval = useMemo(
    () => evaluateTargetStatus(displayHta.pct, 'COMP_HTA', scopedTargets),
    [displayHta.pct, scopedTargets]
  );
  const dm2Eval = useMemo(
    () => evaluateTargetStatus(displayDm2.pct, 'COMP_DM2', scopedTargets),
    [displayDm2.pct, scopedTargets]
  );
  const renalEval = useMemo(
    () => evaluateTargetStatus(metrics.renalCoverage.pct, 'TAM_RENAL', scopedTargets),
    [metrics.renalCoverage.pct, scopedTargets]
  );
  const footEval = useMemo(
    () => evaluateTargetStatus(metrics.footCoverage.pct, 'EVAL_PIE', scopedTargets),
    [metrics.footCoverage.pct, scopedTargets]
  );
  const retinalEval = useMemo(
    () => evaluateTargetStatus(metrics.retinalCoverage.pct, 'TAM_RETINO', scopedTargets),
    [metrics.retinalCoverage.pct, scopedTargets]
  );
  const ldlEval = useMemo(
    () => evaluateTargetStatus(metrics.ldl.pct, 'COMP_LDL', scopedTargets),
    [metrics.ldl.pct, scopedTargets]
  );

  useEffect(() => {
    if (metrics.sectorComparison.length === 0) {
      setSelectedSector('');
      return;
    }
    if (!metrics.sectorComparison.some((s) => s.sector === selectedSector)) {
      const lowest = [...metrics.sectorComparison].sort((a, b) => a.htaPct - b.htaPct)[0];
      setSelectedSector(lowest.sector);
    }
  }, [metrics.sectorComparison, selectedSector]);

  const activeSectorInfo = useMemo(
    () =>
      metrics.sectorComparison.find((s) => s.sector === selectedSector) ??
      metrics.sectorComparison[0] ??
      null,
    [metrics.sectorComparison, selectedSector]
  );

  const kdigoSummary = useMemo(() => {
    const low =
      (kdigoGrid['G1-A1'] ?? 0) + (kdigoGrid['G2-A1'] ?? 0);
    const moderate =
      (kdigoGrid['G1-A2'] ?? 0) + (kdigoGrid['G2-A2'] ?? 0) + (kdigoGrid['G3a-A1'] ?? 0);
    const high =
      (kdigoGrid['G1-A3'] ?? 0) +
      (kdigoGrid['G2-A3'] ?? 0) +
      (kdigoGrid['G3a-A2'] ?? 0) +
      (kdigoGrid['G3b-A1'] ?? 0);
    const veryHigh =
      (kdigoGrid['G3a-A3'] ?? 0) +
      (kdigoGrid['G3b-A2'] ?? 0) +
      (kdigoGrid['G3b-A3'] ?? 0) +
      (kdigoGrid['G4-A1'] ?? 0) +
      (kdigoGrid['G4-A2'] ?? 0) +
      (kdigoGrid['G4-A3'] ?? 0) +
      (kdigoGrid['G5-A1'] ?? 0) +
      (kdigoGrid['G5-A2'] ?? 0) +
      (kdigoGrid['G5-A3'] ?? 0);
    const totalClassified = low + moderate + high + veryHigh;
    return { low, moderate, high, veryHigh, totalClassified };
  }, [kdigoGrid]);

  const topOpenNeeds = useMemo(() => {
    const patientMap = new Map(scopedPatients.map((p) => [p.id, p]));
    const priorityRank: Record<string, number> = {
      'Evaluación inmediata conforme a protocolo': 0,
      'Alta prioridad': 1,
      Preferente: 2,
      Programable: 3,
      Preventiva: 4,
    };
    return scopedNeeds
      .filter((n) => n.status === 'Abierta' || n.status === 'En gestión')
      .sort((a, b) => (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9))
      .slice(0, 4)
      .map((n) => ({
        need: n,
        patient: patientMap.get(n.patientId),
      }));
  }, [scopedNeeds, scopedPatients]);

  const activeUnderControlPct =
    cvQuickFilter === 'ALL'
      ? Math.round((metrics.activeUnderControl / Math.max(1, metrics.totalHistorical)) * 1000) / 10
      : Math.round((metrics.activeUnderControl / Math.max(1, quickFilterCounts.ALL)) * 1000) / 10;
  const openNeedsPatientsPct =
    Math.round((metrics.careDemand.pendingNeedsPatients / Math.max(1, metrics.activeUnderControl)) * 1000) / 10;

  const htaDeltaMonth = useMemo(() => {
    if (metrics.monthlyTrend.length < 2) return 0;
    const first = metrics.monthlyTrend[0].htaPct;
    const last = metrics.monthlyTrend[metrics.monthlyTrend.length - 1].htaPct;
    return Math.round((last - first) * 10) / 10;
  }, [metrics.monthlyTrend]);

  const criticalSector = useMemo(() => {
    if (metrics.sectorComparison.length === 0) return null;
    return [...metrics.sectorComparison].sort((a, b) => a.htaPct - b.htaPct)[0];
  }, [metrics.sectorComparison]);

  const coverageBars = [
    {
      label: metricBasis === 'REMP' ? 'Compensación HTA (REM-P F16)' : 'Compensación HTA (Activa)',
      pct: displayHta.pct,
      evalResult: htaEval,
    },
    { label: 'Tamizaje Renal (VFGe+RAC)', pct: metrics.renalCoverage.pct, evalResult: renalEval },
    {
      label: metricBasis === 'REMP' ? 'Compensación DM2 (REM-P F17)' : 'Compensación DM2 (Activa)',
      pct: displayDm2.pct,
      evalResult: dm2Eval,
    },
    { label: 'Evaluación Pie Diabético', pct: metrics.footCoverage.pct, evalResult: footEval },
    { label: 'Tamizaje Retinopatía', pct: metrics.retinalCoverage.pct, evalResult: retinalEval },
  ];

  const tabs: { id: DashboardTab; label: string }[] = [
    { id: 'resumen', label: 'Resumen ejecutivo' },
    { id: 'clinica', label: 'Gestión clínica' },
    { id: 'preventiva', label: 'Gestión preventiva' },
    { id: 'continuidad', label: 'Continuidad del cuidado' },
    { id: 'asistencial', label: 'Gestión asistencial' },
    { id: 'calidad', label: 'Calidad de información' },
  ];

  return (
    <div className="space-y-4">
      {/* Segmented Dashboard Tabs + Targets & Copilot Quick Triggers */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex items-center gap-1 p-1 bg-white/80 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-x-auto shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          role="tablist"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-slate-900 text-white dark:bg-rose-600 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManageTargets && (
            <button
              type="button"
              onClick={() => setShowTargetsModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:border-rose-300 dark:hover:border-rose-700 hover:text-rose-700 dark:hover:text-rose-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors whitespace-nowrap shrink-0"
            >
              <Target className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              Programar metas
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateModule('copilot')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-indigo-700 dark:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Consultar a PSCV Copilot
          </button>
        </div>
      </div>

      {/* Quick Filter Selector: CV Risk Compensation State */}
      <div className="bg-white/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
              <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              Estado clínico RCV:
            </span>
            <div
              className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100/90 dark:bg-slate-950/80 border border-slate-200/70 dark:border-slate-800 overflow-x-auto max-w-full"
              role="group"
              aria-label="Filtro rápido de estado de riesgo cardiovascular"
            >
              {CV_QUICK_FILTER_OPTIONS.map((opt) => {
                const isSelected = cvQuickFilter === opt.id;
                const count = quickFilterCounts[opt.id];
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setCvQuickFilter(opt.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? opt.activeBtnClass
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {!isSelected && opt.id !== 'ALL' && (
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${opt.dotClass}`} />
                    )}
                    <span>{opt.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold tabular-nums leading-none ${
                        isSelected
                          ? opt.activeBadgeClass
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Base metas:
              </span>
              <div
                className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100/90 dark:bg-slate-950/80 border border-slate-200/70 dark:border-slate-800"
                role="group"
                aria-label="Base de cálculo para indicadores y metas"
              >
                <button
                  type="button"
                  aria-pressed={metricBasis === 'REMP'}
                  onClick={() => setMetricBasis('REMP')}
                  title="Usa denominador oficial REM-P4 (F12, F16, F17; excluye abandono >11m 29d y DM1 pura en DM2)"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    metricBasis === 'REMP'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Base REM-P
                </button>
                <button
                  type="button"
                  aria-pressed={metricBasis === 'ACTIVA'}
                  onClick={() => setMetricBasis('ACTIVA')}
                  title="Incluye a toda la población marcada como Activa (incluyendo controles vencidos >11m 29d)"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    metricBasis === 'ACTIVA'
                      ? 'bg-slate-900 dark:bg-rose-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Cohorte activa
                </button>
              </div>
            </div>

            {cvQuickFilter !== 'ALL' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onDrilldownPatients({
                      label: activeQuickMeta.label,
                      cvQuickStatus: cvQuickFilter,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-rose-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Ver nómina ({quickFilterCounts[cvQuickFilter]})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCvQuickFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpiar</span>
                </button>
              </>
            )}
          </div>
        </div>

        {cvQuickFilter !== 'ALL' && (
          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              <strong className="text-slate-700 dark:text-slate-200">{activeQuickMeta.label}:</strong>{' '}
              {activeQuickMeta.description}
            </span>
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
              Mostrando {scopedPatients.length} de {quickFilterCounts.ALL} activos ({activeUnderControlPct}%)
            </span>
          </div>
        )}
      </div>

      {cvQuickFilter !== 'ALL' && scopedPatients.length === 0 && (
        <Surface className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sin pacientes en la categoría «{activeQuickMeta.label}»
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              No hay pacientes activos bajo control en este establecimiento que cumplan este criterio al corte {cutDate}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCvQuickFilter('ALL')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-rose-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-rose-700 whitespace-nowrap shrink-0"
          >
            Ver toda la población activa
          </button>
        </Surface>
      )}

      {/* TAB 1: RESUMEN EJECUTIVO — BENTO LAYOUT */}
      {activeTab === 'resumen' && (
        <div className="space-y-4">
          {/* ROW 1: 2x2 KPI Matrix (5 cols) + Dual-Series Clinical Surveillance Chart (7 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <KpiCard
                title={
                  cvQuickFilter !== 'ALL'
                    ? `Cohorte: ${activeQuickMeta.shortLabel}`
                    : metricBasis === 'REMP'
                    ? 'Población Bajo Control · REM-P'
                    : 'Población Bajo Control · Activa'
                }
                value={
                  cvQuickFilter !== 'ALL'
                    ? `${activeUnderControlPct}%`
                    : metricBasis === 'REMP'
                    ? `${rempStats.totalPscv.toLocaleString('es-CL')}`
                    : `${metrics.activeUnderControl.toLocaleString('es-CL')}`
                }
                subValue={
                  cvQuickFilter !== 'ALL'
                    ? `${metrics.activeUnderControl}/${quickFilterCounts.ALL}`
                    : metricBasis === 'REMP'
                    ? 'F12 oficial'
                    : `de ${metrics.totalHistorical} reg.`
                }
                rightMeta={
                  cvQuickFilter === 'ALL' && metricBasis === 'REMP'
                    ? `${metrics.totalHistorical} reg.`
                    : `Corte ${cutDate}`
                }
                deltaLabel={
                  cvQuickFilter !== 'ALL'
                    ? `De ${quickFilterCounts.ALL} activos`
                    : metricBasis === 'REMP'
                    ? rempStats.abandonedCount > 0
                      ? `${rempStats.abandonedCount} excl. >11m29d`
                      : `H ${rempStats.male} · M ${rempStats.female}`
                    : rempStats.abandonedCount > 0
                    ? `${rempStats.abandonedCount} >11m29d incl.`
                    : 'Activos PSCV'
                }
                positiveDelta={
                  cvQuickFilter === 'ALTA_SOSPECHA'
                    ? false
                    : metricBasis === 'REMP'
                    ? rempStats.abandonedCount === 0
                    : true
                }
                progressPct={
                  cvQuickFilter !== 'ALL'
                    ? activeUnderControlPct
                    : metricBasis === 'REMP'
                    ? Math.round((rempStats.totalPscv / Math.max(1, metrics.activeUnderControl)) * 1000) / 10
                    : activeUnderControlPct
                }
                tone={
                  cvQuickFilter === 'ALTA_SOSPECHA'
                    ? 'danger'
                    : cvQuickFilter === 'EN_SEGUIMIENTO'
                    ? 'warning'
                    : metricBasis === 'REMP'
                    ? 'info'
                    : 'success'
                }
                statusLabel={cvQuickFilter === 'ALL' ? 'Activos bajo control' : activeQuickMeta.label}
                icon={<Users className="w-3.5 h-3.5" />}
                onClick={() =>
                  handleDrilldown({
                    label:
                      cvQuickFilter === 'ALL' ? 'Población bajo control activa' : activeQuickMeta.label,
                    cvQuickStatus: cvQuickFilter === 'ALL' ? undefined : cvQuickFilter,
                  })
                }
              />
              <KpiCard
                title={metricBasis === 'REMP' ? 'Compensación HTA · REM-P' : 'Compensación HTA · Activa'}
                value={`${displayHta.pct}%`}
                subValue={
                  metricBasis === 'REMP'
                    ? `${displayHta.num}/${displayHta.den} · F16`
                    : `${displayHta.num}/${displayHta.den}`
                }
                rightMeta={htaEval.targetPercent ? `Meta ${htaEval.targetPercent}%` : undefined}
                deltaLabel={
                  htaEval.gapPercent !== null
                    ? metricBasis === 'REMP' && rempStats.htaExcluded > 0
                      ? `${htaEval.gapPercent >= 0 ? '+' : ''}${htaEval.gapPercent}% · ${rempStats.htaExcluded} excl.`
                      : `${htaEval.gapPercent >= 0 ? '+' : ''}${htaEval.gapPercent}% vs meta`
                    : 'Criterio PSCV vigente'
                }
                positiveDelta={(htaEval.gapPercent ?? 0) >= 0}
                progressPct={displayHta.pct}
                tone={toneForTargetEval(htaEval.status)}
                statusLabel={htaEval.status}
                icon={<HeartPulse className="w-3.5 h-3.5" />}
                onClick={() =>
                  handleDrilldown({
                    label: 'HTA no compensada',
                    diagnosis: 'HTA',
                    htaCompensated: 'No compensado',
                  })
                }
              />
              <KpiCard
                title="Necesidades Prioritarias"
                value={`${metrics.careDemand.pendingNeedsPatients}`}
                subValue={`${openNeedsPatientsPct}% act.`}
                rightMeta={`${metrics.careDemand.totalOpenNeeds} abiertas`}
                deltaLabel={`${metrics.careDemand.scheduledAppointments} citas prog.`}
                positiveDelta={metrics.careDemand.totalOpenNeeds === 0}
                progressPct={Math.min(100, openNeedsPatientsPct)}
                tone={metrics.careDemand.totalOpenNeeds > 0 ? 'warning' : 'success'}
                statusLabel="Gestión prioritaria"
                icon={<ShieldAlert className="w-3.5 h-3.5" />}
                onClick={() => onNavigateModule('prioridades')}
              />
              <KpiCard
                title={metricBasis === 'REMP' ? 'Compensación DM2 · REM-P' : 'Compensación DM2 · Activa'}
                value={`${displayDm2.pct}%`}
                subValue={
                  metricBasis === 'REMP'
                    ? `${displayDm2.num}/${displayDm2.den} · F17`
                    : `${displayDm2.num}/${displayDm2.den}`
                }
                rightMeta={dm2Eval.targetPercent ? `Meta ${dm2Eval.targetPercent}%` : undefined}
                deltaLabel={
                  dm2Eval.gapPercent !== null
                    ? metricBasis === 'REMP' && rempStats.dm2Excluded > 0
                      ? `${dm2Eval.gapPercent >= 0 ? '+' : ''}${dm2Eval.gapPercent}% · ${rempStats.dm2Excluded} excl.`
                      : `${dm2Eval.gapPercent >= 0 ? '+' : ''}${dm2Eval.gapPercent}% vs meta`
                    : 'HbA1c según edad'
                }
                positiveDelta={(dm2Eval.gapPercent ?? 0) >= 0}
                progressPct={displayDm2.pct}
                tone={toneForTargetEval(dm2Eval.status)}
                statusLabel={dm2Eval.status}
                icon={<Droplets className="w-3.5 h-3.5" />}
                onClick={() =>
                  handleDrilldown({
                    label: 'DM2 no compensada',
                    diagnosis: 'DM2',
                    dm2Compensated: 'No compensado',
                  })
                }
              />
            </div>

            <Surface className="xl:col-span-7 p-5 flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Vigilancia de Compensación Clínica
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Evolución mensual de compensación HTA y DM2 sobre registros hasta el corte {cutDate}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                    HTA Compensada
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" />
                    DM2 Compensada
                  </span>
                </div>
              </div>

              <div className="h-[228px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={metrics.monthlyTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="htaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="dm2Grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} vertical={false} />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      unit="%"
                    />
                    <Tooltip content={<ChartTooltip unit="%" />} />
                    <Area
                      type="monotone"
                      dataKey="htaPct"
                      name="Compensación HTA"
                      stroke="#f43f5e"
                      strokeWidth={2.2}
                      fill="url(#htaGrad)"
                      dot={{ r: 3.5, fill: '#ffffff', stroke: '#f43f5e', strokeWidth: 2 }}
                      activeDot={{ r: 5, fill: '#f43f5e', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="dm2Pct"
                      name="Compensación DM2"
                      stroke="#0ea5e9"
                      strokeWidth={2.2}
                      fill="url(#dm2Grad)"
                      dot={{ r: 3.5, fill: '#ffffff', stroke: '#0ea5e9', strokeWidth: 2 }}
                      activeDot={{ r: 5, fill: '#0ea5e9', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Surface>
          </div>

          {/* ROW 2: Territorial Risk Map (4 cols) + Micro Insights & Tables (8 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* LEFT 4 COLS: INTERACTIVE TERRITORIAL MAP */}
            <Surface className="xl:col-span-4 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Mapa Territorial de Riesgo
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Brecha por sector · {MAP_LAYER_META[mapLayer].label}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs">
                  <Layers className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    aria-label="Capa territorial"
                    value={mapLayer}
                    onChange={(e) => setMapLayer(e.target.value as MapLayerKey)}
                    className="bg-transparent font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="htaPct">Capas: HTA</option>
                    <option value="dm2Pct">Capas: DM2</option>
                    <option value="renalPct">Capas: Renal</option>
                    <option value="missed">Capas: Inasistencias</option>
                  </select>
                </div>
              </div>

              {/* Interactive SVG District Map + Floating Sector Card */}
              <div className="relative rounded-2xl bg-[#F4F7FA] dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 p-3 flex-1 flex flex-col justify-between min-h-[340px]">
                {/* Map Legend Scale */}
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  <div className="inline-flex items-center gap-2 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1 rounded-lg border border-slate-200/70 dark:border-slate-800">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-rose-400" /> Crítico
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-amber-300" /> Mod.
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-sky-300" /> Medio
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-indigo-300" /> Óptimo
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400">
                    {metrics.sectorComparison.length} sectores
                  </span>
                </div>

                {/* SVG Polygons */}
                <div className="w-full flex items-center justify-center my-1">
                  {metrics.sectorComparison.length === 0 ? (
                    <div className="py-12 text-xs text-slate-500">Sin sectores registrados</div>
                  ) : (
                    <svg
                      viewBox="0 0 310 272"
                      className="w-full max-h-[210px] select-none"
                      role="img"
                      aria-label="Mapa territorial de sectores sanitarios"
                    >
                      {metrics.sectorComparison.slice(0, MAP_POLYGON_SLOTS.length).map((sec, idx) => {
                        const slot = MAP_POLYGON_SLOTS[idx];
                        const isSelected = activeSectorInfo?.sector === sec.sector;
                        const val = sec[mapLayer];
                        const fill = getPolygonFill(mapLayer, val, isSelected);
                        return (
                          <g
                            key={sec.sector}
                            onClick={() => setSelectedSector(sec.sector)}
                            className="cursor-pointer transition-opacity hover:opacity-90"
                          >
                            <polygon
                              points={slot.points}
                              fill={fill}
                              stroke={isSelected ? '#0f172a' : '#ffffff'}
                              strokeWidth={isSelected ? 2.5 : 2}
                              strokeLinejoin="round"
                            />
                            <text
                              x={slot.lx}
                              y={slot.ly - 4}
                              textAnchor="middle"
                              className="fill-slate-900 text-[9px] font-semibold pointer-events-none"
                            >
                              {sec.sector.length > 14 ? `${sec.sector.slice(0, 13)}…` : sec.sector}
                            </text>
                            <text
                              x={slot.lx}
                              y={slot.ly + 9}
                              textAnchor="middle"
                              className="fill-slate-800 font-mono text-[9px] font-bold pointer-events-none"
                            >
                              {mapLayer === 'missed' ? `${val} inas.` : `${val}%`}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>

                {/* Anchored Floating Sector Inspection Card */}
                {activeSectorInfo && (
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-700 shadow-md p-3.5 mt-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span>{activeSectorInfo.sector}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {activeSectorInfo.total} pacientes activos · {activeSectorInfo.missed} inasistentes
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {MAP_LAYER_META[mapLayer].short}:{' '}
                        {mapLayer === 'missed'
                          ? activeSectorInfo.missed
                          : `${activeSectorInfo[mapLayer]}%`}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 my-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                      <div>
                        <div className="text-slate-400">HTA</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {activeSectorInfo.htaPct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">DM2</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {activeSectorInfo.dm2Pct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-400">Renal</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {activeSectorInfo.renalPct}%
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleDrilldown({
                          label: `Sector ${activeSectorInfo.sector}`,
                          sectorName: activeSectorInfo.sector,
                        })
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-rose-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-rose-700 transition-colors"
                    >
                      <span>Inspeccionar sector</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </Surface>

            {/* RIGHT 8 COLS: 3 MICRO-INSIGHT CARDS + TABLE & COVERAGE BARS */}
            <div className="xl:col-span-8 flex flex-col gap-4">
              {/* Top 3 Micro-Insight Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Insight 1: Tendencia HTA Mensual */}
                <Surface className="p-4 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Tendencia HTA Mensual
                      </h4>
                      <div className="text-lg font-semibold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {displayHta.pct}%
                        <span
                          className={`ml-1.5 text-[11px] font-medium ${
                            htaDeltaMonth >= 0 ? 'text-indigo-600' : 'text-rose-600'
                          }`}
                        >
                          {htaDeltaMonth >= 0 ? '+' : ''}
                          {htaDeltaMonth}% 6m
                        </span>
                      </div>
                    </div>
                    <Activity className="w-4 h-4 text-indigo-500 shrink-0" />
                  </div>

                  <div className="h-20 w-full my-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={metrics.monthlyTrend} margin={{ top: 4, right: 2, left: 2, bottom: 0 }}>
                        <defs>
                          <linearGradient id="htaMiniGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#4f46e5" stopOpacity={0.28} />
                            <stop offset="100%" stopColor="#4f46e5" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <Tooltip content={<ChartTooltip unit="%" />} />
                        <Area
                          type="monotone"
                          dataKey="htaPct"
                          name="HTA"
                          stroke="#4f46e5"
                          strokeWidth={2}
                          fill="url(#htaMiniGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-1 text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Sector mayor brecha</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[120px]">
                        {criticalSector ? `${criticalSector.sector} (${criticalSector.htaPct}%)` : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Meta institucional</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {htaEval.targetPercent ? `${htaEval.targetPercent}%` : 'Sin meta'}
                      </span>
                    </div>
                  </div>
                </Surface>

                {/* Insight 2: Distribución Renal KDIGO */}
                <Surface className="p-4 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Distribución Renal KDIGO
                      </h4>
                      <div className="text-lg font-semibold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {metrics.renalCoverage.pct}%
                        <span className="ml-1.5 text-[11px] font-normal text-slate-500">tamizados</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('clinica')}
                      className="text-[11px] font-medium text-rose-700 dark:text-rose-400 hover:underline"
                    >
                      Matriz
                    </button>
                  </div>

                  {/* Segmented Equalizer Block Chart computed from real KDIGO grid */}
                  <div className="my-2.5 space-y-2">
                    <div className="flex items-center gap-1 h-7">
                      {[
                        { label: 'Bajo', count: kdigoSummary.low, color: 'bg-sky-400 dark:bg-sky-500' },
                        { label: 'Mod', count: kdigoSummary.moderate, color: 'bg-indigo-400 dark:bg-indigo-500' },
                        { label: 'Alto', count: kdigoSummary.high, color: 'bg-amber-400 dark:bg-amber-500' },
                        { label: 'Muy Alto', count: kdigoSummary.veryHigh, color: 'bg-rose-500 dark:bg-rose-500' },
                      ].map((bucket) => {
                        const pct = Math.max(
                          8,
                          Math.round((bucket.count / Math.max(1, kdigoSummary.totalClassified)) * 100)
                        );
                        return (
                          <div
                            key={bucket.label}
                            title={`${bucket.label}: ${bucket.count} pac.`}
                            style={{ width: `${pct}%` }}
                            className={`h-full rounded-md ${bucket.color} flex items-center justify-center text-[10px] font-mono font-bold text-slate-950/90 tabular-nums`}
                          >
                            {bucket.count > 0 ? bucket.count : ''}
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>Bajo ({kdigoSummary.low})</span>
                      <span>Mod ({kdigoSummary.moderate})</span>
                      <span>Alto ({kdigoSummary.high})</span>
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        M.Alto ({kdigoSummary.veryHigh})
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Con VFGe + RAC</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {metrics.renalCoverage.num} / {metrics.renalCoverage.den}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Riesgo alto/muy alto</span>
                      <span className="font-mono font-medium text-rose-600 dark:text-rose-400 tabular-nums">
                        {kdigoSummary.high + kdigoSummary.veryHigh} pac.
                      </span>
                    </div>
                  </div>
                </Surface>

                {/* Insight 3: Vigilancia Lipídica y CV */}
                <Surface className="p-4 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Vigilancia Lipídica y RCV
                      </h4>
                      <div className="text-lg font-semibold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                        {metrics.ldl.pct}%
                        <span className="ml-1.5 text-[11px] font-normal text-slate-500">LDL en meta</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleDrilldown({ label: 'LDL fuera de meta', ldlCompensated: 'No compensado' })
                      }
                      className="text-[11px] font-medium text-rose-700 dark:text-rose-400 hover:underline"
                    >
                      Nómina
                    </button>
                  </div>

                  <div className="h-20 w-full my-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={metrics.riskDistribution}
                        margin={{ top: 4, right: 2, left: 2, bottom: 0 }}
                      >
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 9, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v: string) => (v === 'Muy Alto' ? 'M.Alto' : v === 'No evaluable' ? 'S/E' : v.slice(0, 4))}
                        />
                        <Tooltip content={<ChartTooltip unit=" pac." />} />
                        <Bar
                          dataKey="count"
                          name="Pacientes"
                          radius={[4, 4, 0, 0]}
                          onClick={(entry) =>
                            entry?.name &&
                            handleDrilldown({ label: `Riesgo CV ${entry.name}`, cvRisk: String(entry.name) })
                          }
                          className="cursor-pointer"
                        >
                          {metrics.riskDistribution.map((entry) => (
                            <Cell key={entry.name} fill={RISK_COLORS[entry.name] || '#f59e0b'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-1 text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Prevención secundaria</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {metrics.secondaryPrevention.pct}% ({metrics.secondaryPrevention.num}/{metrics.secondaryPrevention.den})
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Control multifactorial</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {metrics.multifactorial.pct}%
                      </span>
                    </div>
                  </div>
                </Surface>
              </div>

              {/* Bottom 2-Column Strip: Interventions Table + Preventive Coverage Bars */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <Surface className="lg:col-span-7 p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Tablero de Intervenciones y Prioridades
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Necesidades clínicas abiertas prioritarias en la población activa
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateModule('prioridades')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline whitespace-nowrap"
                    >
                      <span>Ver centro</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {topOpenNeeds.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No hay necesidades asistenciales abiertas para el corte seleccionado.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 font-medium">
                            <th className="pb-2 text-left font-medium">Paciente</th>
                            <th className="pb-2 text-left font-medium">Necesidad / Regla</th>
                            <th className="pb-2 text-left font-medium">Sector</th>
                            <th className="pb-2 text-right font-medium">Prioridad</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {topOpenNeeds.map(({ need, patient }) => {
                            const tagStyle =
                              need.priority === 'Evaluación inmediata conforme a protocolo'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                : need.priority === 'Alta prioridad'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300';
                            const priorityLabel =
                              need.priority === 'Evaluación inmediata conforme a protocolo'
                                ? 'Inmediata'
                                : need.priority;
                            return (
                              <tr
                                key={need.id}
                                onClick={() => onOpenQuickPatient(need.patientId)}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                              >
                                <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  {patient?.fullName ?? need.patientId}
                                </td>
                                <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 max-w-[200px] truncate">
                                  {need.needType}
                                </td>
                                <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {patient?.sectorName ?? '—'}
                                </td>
                                <td className="py-2.5 text-right whitespace-nowrap">
                                  <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ${tagStyle}`}>
                                    {priorityLabel}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Surface>

                <Surface className="lg:col-span-5 p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Brecha de Cobertura Preventiva
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Avance vigente frente a meta programada
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {canManageTargets && (
                        <button
                          type="button"
                          onClick={() => setShowTargetsModal(true)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 whitespace-nowrap"
                        >
                          <Target className="w-3.5 h-3.5" />
                          Programar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab('preventiva')}
                        className="text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline whitespace-nowrap"
                      >
                        Detalle
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {coverageBars.map((item) => {
                      const targetPct = item.evalResult.targetPercent;
                      const gap = item.evalResult.gapPercent;
                      const gapColor =
                        gap === null
                          ? 'text-slate-400'
                          : gap >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : gap < -12
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400';

                      return (
                        <div key={item.label}>
                          <div className="flex items-center justify-between gap-2 text-xs mb-1">
                            <span className="text-slate-700 dark:text-slate-300 truncate">
                              {item.label}
                            </span>
                            <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {item.pct}%
                              </span>
                              {targetPct !== null && (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                  / Meta {targetPct}%
                                </span>
                              )}
                              {gap !== null && (
                                <span className={`text-[10px] font-semibold ${gapColor}`}>
                                  ({gap >= 0 ? `+${gap}` : gap})
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="relative h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-visible">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${getCoverageBarClass(
                                item.pct,
                                item.evalResult.status
                              )}`}
                              style={{ width: `${Math.max(3, Math.min(100, item.pct))}%` }}
                            />
                            {targetPct !== null && (
                              <span
                                title={`Meta programada: ${targetPct}%`}
                                className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 rounded-full bg-slate-700/80 dark:bg-slate-200/85 pointer-events-none"
                                style={{ left: `${Math.max(1, Math.min(99, targetPct))}%` }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Surface>
              </div>
            </div>
          </div>

          {/* ROW 3: TENDENCIAS DE SALUD POBLACIONAL (EVOLUCIÓN HISTÓRICA HTA Y DM2) */}
          <Surface className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Tendencias de Salud Poblacional
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Evolución histórica de pacientes compensados en HTA y DM2 sobre registros válidos al cierre de cada mes (corte {cutDate})
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs">
                  {(['pct', 'count'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTrendMetricMode(m)}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        trendMetricMode === m
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {m === 'pct' ? 'Porcentaje (%)' : 'Pacientes (N°)'}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-mono">
                  {([6, 12, 24] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setTrendHorizon(h)}
                      className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        trendHorizon === h
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {h}M
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              <div className="p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/40">
                <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                  HTA Compensados (Actual)
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="text-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {trendMetricMode === 'pct'
                      ? `${trendSummary.latest?.htaPct ?? 0}%`
                      : `${trendSummary.latest?.htaCount ?? 0} pac.`}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {trendSummary.latest ? `${trendSummary.latest.htaCount}/${trendSummary.latest.htaDen}` : '—'}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-900/40">
                <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                  DM2 Compensados (Actual)
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="text-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {trendMetricMode === 'pct'
                      ? `${trendSummary.latest?.dm2Pct ?? 0}%`
                      : `${trendSummary.latest?.dm2Count ?? 0} pac.`}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {trendSummary.latest ? `${trendSummary.latest.dm2Count}/${trendSummary.latest.dm2Den}` : '—'}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Variación HTA ({trendHorizon} meses)
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span
                    className={`text-lg font-mono font-bold tabular-nums ${
                      trendSummary.htaDeltaPct >= 0
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {trendMetricMode === 'pct'
                      ? `${trendSummary.htaDeltaPct >= 0 ? '+' : ''}${trendSummary.htaDeltaPct} pp`
                      : `${trendSummary.htaDeltaCount >= 0 ? '+' : ''}${trendSummary.htaDeltaCount} pac.`}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {htaEval.targetPercent ? `Meta ${htaEval.targetPercent}%` : 'PSCV'}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Variación DM2 ({trendHorizon} meses)
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span
                    className={`text-lg font-mono font-bold tabular-nums ${
                      trendSummary.dm2DeltaPct >= 0
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {trendMetricMode === 'pct'
                      ? `${trendSummary.dm2DeltaPct >= 0 ? '+' : ''}${trendSummary.dm2DeltaPct} pp`
                      : `${trendSummary.dm2DeltaCount >= 0 ? '+' : ''}${trendSummary.dm2DeltaCount} pac.`}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {dm2Eval.targetPercent ? `Meta ${dm2Eval.targetPercent}%` : 'PSCV'}
                  </span>
                </div>
              </div>
            </div>

            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={populationTrends} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="popHtaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#e11d48" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#e11d48" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="popDm2Grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4f46e5" stopOpacity={0.20} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={trendMetricMode === 'pct' ? [0, 100] : [0, 'auto']}
                    allowDecimals={trendMetricMode === 'pct'}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    unit={trendMetricMode === 'pct' ? '%' : ''}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const pt = payload[0]?.payload as (typeof populationTrends)[number] | undefined;
                      if (!pt) return null;
                      return (
                        <div className="rounded-xl bg-slate-950/95 text-slate-100 border border-slate-800 px-3 py-2.5 text-xs shadow-xl space-y-1">
                          <div className="font-semibold text-white">
                            {pt.monthLabel} <span className="font-mono text-slate-400">({pt.month})</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="inline-flex items-center gap-1.5 text-rose-300">
                              <span className="w-2 h-2 rounded-full bg-rose-500" />
                              HTA Compensados:
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {pt.htaPct}% ({pt.htaCount}/{pt.htaDen} pac.)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="inline-flex items-center gap-1.5 text-indigo-300">
                              <span className="w-2 h-2 rounded-full bg-indigo-500" />
                              DM2 Compensados:
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              {pt.dm2Pct}% ({pt.dm2Count}/{pt.dm2Den} pac.)
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {trendMetricMode === 'pct' && htaEval.targetPercent && (
                    <ReferenceLine
                      y={htaEval.targetPercent}
                      stroke="#e11d48"
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                    />
                  )}
                  {trendMetricMode === 'pct' && dm2Eval.targetPercent && (
                    <ReferenceLine
                      y={dm2Eval.targetPercent}
                      stroke="#4f46e5"
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey={trendMetricMode === 'pct' ? 'htaPct' : 'htaCount'}
                    name={trendMetricMode === 'pct' ? 'HTA Compensados (%)' : 'HTA Compensados (N°)'}
                    stroke="#e11d48"
                    strokeWidth={2.4}
                    fill="url(#popHtaGrad)"
                    dot={{ r: 3.5, fill: '#ffffff', stroke: '#e11d48', strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: '#e11d48', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey={trendMetricMode === 'pct' ? 'dm2Pct' : 'dm2Count'}
                    name={trendMetricMode === 'pct' ? 'DM2 Compensados (%)' : 'DM2 Compensados (N°)'}
                    stroke="#4f46e5"
                    strokeWidth={2.4}
                    fill="url(#popDm2Grad)"
                    dot={{ r: 3.5, fill: '#ffffff', stroke: '#4f46e5', strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                Criterio clínico: PA &lt; 140/90 mmHg (&lt;150/90 en ≥80a) y HbA1c &lt; 7.0% (&lt;8.0% en ≥80a) con vigencia ≤ 12 meses al cierre mensual.
              </span>
              {trendMetricMode === 'pct' && (htaEval.targetPercent || dm2Eval.targetPercent) && (
                <span className="font-mono">
                  Líneas punteadas: Meta HTA ({htaEval.targetPercent ?? '—'}%) · Meta DM2 ({dm2Eval.targetPercent ?? '—'}%)
                </span>
              )}
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 2: GESTIÓN CLÍNICA */}
      {activeTab === 'clinica' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Seguimiento Lipídico (LDL en meta)"
              value={`${metrics.ldl.pct}%`}
              subValue={`${metrics.ldl.num} / ${metrics.ldl.den}`}
              rightMeta={ldlEval.targetPercent ? `Meta ${ldlEval.targetPercent}%` : undefined}
              progressPct={metrics.ldl.pct}
              tone={ldlEval.status === 'Sin meta definida' ? 'info' : toneForTargetEval(ldlEval.status)}
              statusLabel="Meta según riesgo CV validado"
              onClick={() =>
                handleDrilldown({ label: 'LDL fuera de meta', ldlCompensated: 'No compensado' })
              }
            />
            <KpiCard
              title="Control Multifactorial Simultáneo"
              value={`${metrics.multifactorial.pct}%`}
              subValue={`${metrics.multifactorial.num} / ${metrics.multifactorial.den}`}
              progressPct={metrics.multifactorial.pct}
              tone="info"
              statusLabel="PA + HbA1c + LDL en meta"
              onClick={() => handleDrilldown({ label: 'Todos los pacientes activos' })}
            />
            <KpiCard
              title="Prevención Secundaria Compensada"
              value={`${metrics.secondaryPrevention.pct}%`}
              subValue={`${metrics.secondaryPrevention.num} / ${metrics.secondaryPrevention.den}`}
              progressPct={metrics.secondaryPrevention.pct}
              tone={metrics.secondaryPrevention.num === metrics.secondaryPrevention.den ? 'success' : 'warning'}
              statusLabel="IAM / ACV / EAP en meta LDL y PA"
              onClick={() => handleDrilldown({ label: 'Riesgo Muy Alto', cvRisk: 'Muy Alto' })}
            />
            <KpiCard
              title="Cobertura Evaluación Renal (<=12m)"
              value={`${metrics.renalCoverage.pct}%`}
              subValue={`${metrics.renalCoverage.num} / ${metrics.renalCoverage.den}`}
              rightMeta={renalEval.targetPercent ? `Meta ${renalEval.targetPercent}%` : undefined}
              progressPct={metrics.renalCoverage.pct}
              tone={toneForTargetEval(renalEval.status)}
              statusLabel="VFGe + RAC vigentes <=12m"
              onClick={() =>
                handleDrilldown({ label: 'Evaluación renal incompleta', renalIncomplete: true })
              }
            />
          </div>

          {/* Panel Normativo MINSAL / IAAPS / HEARTS / Metas Sanitarias */}
          <Surface className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Indicadores Normativos MINSAL — IAAPS, HEARTS y Cardioprotección
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Desagregación etaria REM P4, descompensación severa, Meta Triple DM2 y adherencia farmacológica
                </p>
              </div>
              {metrics.minsalIndicators.dm1Count > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 tabular-nums">
                  DM1 (CIE-10 E10) detectados: {metrics.minsalIndicators.dm1Count}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 text-xs">
              {[
                {
                  label: 'HTA <80 años (<140/90)',
                  m: metrics.minsalIndicators.htaUnder80,
                  tone: 'text-slate-900 dark:text-slate-100',
                  sub: 'Meta REM P4 F28',
                },
                {
                  label: 'HTA ≥80 años (<150/90)',
                  m: metrics.minsalIndicators.hta80Plus,
                  tone: 'text-slate-900 dark:text-slate-100',
                  sub: 'Meta REM P4 F29',
                },
                {
                  label: 'HTA Severa (PA ≥160/100)',
                  m: metrics.minsalIndicators.htaSevere160_100,
                  tone: metrics.minsalIndicators.htaSevere160_100.num > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600',
                  sub: 'REM P4 F78 · Ajuste 14d',
                },
                {
                  label: 'DM2 <80 años (HbA1c <7%)',
                  m: metrics.minsalIndicators.dm2Under80,
                  tone: 'text-slate-900 dark:text-slate-100',
                  sub: 'Meta REM P4 F30',
                },
                {
                  label: 'DM2 ≥80 años (HbA1c <8%)',
                  m: metrics.minsalIndicators.dm280Plus,
                  tone: 'text-slate-900 dark:text-slate-100',
                  sub: 'Meta REM P4 F31',
                },
                {
                  label: 'DM2 Severa (HbA1c ≥9%)',
                  m: metrics.minsalIndicators.dm2SevereHba1c9,
                  tone: metrics.minsalIndicators.dm2SevereHba1c9.num > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600',
                  sub: 'REM P4 F56 · Insulinización',
                },
                {
                  label: 'Meta Triple DM2 (F32)',
                  m: metrics.minsalIndicators.dm2TripleTarget,
                  tone: 'text-indigo-700 dark:text-indigo-300',
                  sub: 'HbA1c<7 + PA<140/90 + LDL<70',
                },
                {
                  label: 'DM2 Insulinizados en Meta',
                  m: metrics.minsalIndicators.dm2InsulinControlled,
                  tone: 'text-slate-900 dark:text-slate-100',
                  sub: 'REM P4 F55 según edad',
                },
                {
                  label: 'Cobertura Protocolo HEARTS',
                  m: metrics.minsalIndicators.heartsCoverage,
                  tone: 'text-sky-700 dark:text-sky-300',
                  sub: 'Sobre HTA bajo control',
                },
                {
                  label: 'Prev. Sec. con AAS / Estatina',
                  m: metrics.minsalIndicators.secPrevAas,
                  tone: 'text-slate-900 dark:text-slate-100',
                  sub: `Estatina: ${metrics.minsalIndicators.secPrevStatin.pct}% (${metrics.minsalIndicators.secPrevStatin.num}/${metrics.minsalIndicators.secPrevStatin.den})`,
                },
                {
                  label: 'DM2 + ERC con IECA/ARA-II',
                  m: metrics.minsalIndicators.dm2ErcIecaAra,
                  tone: 'text-emerald-700 dark:text-emerald-300',
                  sub: 'Nefroprotección MINSAL',
                },
                {
                  label: 'No-HDL fuera de meta',
                  m: metrics.minsalIndicators.nonHdlOutOfTarget,
                  tone: metrics.minsalIndicators.nonHdlOutOfTarget.num > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700',
                  sub: 'ColTotal − HDL (<=12m)',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex flex-col justify-between gap-1"
                >
                  <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-snug">
                    {card.label}
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <span className={`text-base font-mono font-bold tabular-nums ${card.tone}`}>
                      {card.m.pct}%
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {card.m.num}/{card.m.den}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{card.sub}</div>
                </div>
              ))}
            </div>
          </Surface>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Surface className="p-5 lg:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Mapa de Calor Cardiorrenal Poblacional (Matriz KDIGO G1–G5 × A1–A3)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
                Distribución de pacientes activos calculada desde el motor central · Fuente: Vía Clínica ERC MINSAL
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3 text-left font-medium">Categoría VFGe</th>
                      <th className="py-2 px-3 text-center font-medium">A1 (&lt; 30 mg/g)</th>
                      <th className="py-2 px-3 text-center font-medium">A2 (30–300 mg/g)</th>
                      <th className="py-2 px-3 text-center font-medium">A3 (&gt; 300 mg/g)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {G_STAGES.map((g) => (
                      <tr key={g} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 px-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {g}
                        </td>
                        {A_STAGES.map((a) => {
                          const count = kdigoGrid[`${g}-${a}`] ?? 0;
                          const isHigh =
                            ['G3b', 'G4', 'G5'].includes(g) || a === 'A3' || (g === 'G3a' && a === 'A2');
                          const isMod = !isHigh && (g === 'G3a' || a === 'A2');
                          const bg = isHigh
                            ? 'bg-rose-50 dark:bg-rose-950/35 text-rose-800 dark:text-rose-300'
                            : isMod
                            ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                            : 'bg-indigo-50/70 dark:bg-indigo-950/25 text-indigo-800 dark:text-indigo-300';
                          return (
                            <td key={a} className="p-1.5 text-center">
                              <div className={`py-2 px-3 rounded-lg font-mono font-semibold tabular-nums ${bg}`}>
                                {count} pac.
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>

            <Surface className="p-5 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Distribución de Riesgo Cardiovascular
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                  Población activa según clasificación registrada
                </p>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={metrics.riskDistribution}
                        dataKey="count"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={76}
                        paddingAngle={2}
                        onClick={(entry) =>
                          handleDrilldown({ label: `Riesgo CV ${entry.name}`, cvRisk: entry.name })
                        }
                        className="cursor-pointer"
                      >
                        {metrics.riskDistribution.map((entry) => (
                          <Cell key={entry.name} fill={RISK_COLORS[entry.name] || '#64748b'} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip unit=" pac." />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs mt-2">
                {metrics.riskDistribution.map((r) => (
                  <button
                    key={r.name}
                    type="button"
                    onClick={() => handleDrilldown({ label: `Riesgo CV ${r.name}`, cvRisk: r.name })}
                    className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/70"
                  >
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: RISK_COLORS[r.name] }}
                      />
                      {r.name}
                    </span>
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {r.count}
                    </span>
                  </button>
                ))}
              </div>
            </Surface>
          </div>

          {/* Brechas de Equidad en Compensación Clínica */}
          <Surface className="p-5">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Equidad en Compensación HTA y DM2 (Enfoque Territorial, Previsional e Intercultural)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Comparación de compensación clínica por determinantes capturados en el Tarjetero Cardiovascular
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-3 text-left font-medium">Grupo poblacional</th>
                    <th className="py-2 px-3 text-right font-medium">Activos PSCV</th>
                    <th className="py-2 px-3 text-right font-medium">Compensación HTA</th>
                    <th className="py-2 px-3 text-right font-medium">Compensación DM2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {metrics.minsalIndicators.equityBreakdown.map((row) => (
                    <tr key={row.group} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-200">{row.group}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.activeCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.htaDen === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span className={row.htaPct >= 65 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                            {row.htaPct}% <span className="text-slate-400 font-normal">({row.htaNum}/{row.htaDen})</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {row.dm2Den === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span className={row.dm2Pct >= 50 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                            {row.dm2Pct}% <span className="text-slate-400 font-normal">({row.dm2Num}/{row.dm2Den})</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 3: GESTIÓN PREVENTIVA */}
      {activeTab === 'preventiva' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <KpiCard
              title="Vigencia de HbA1c (<=12m)"
              value={`${metrics.hba1cValidity.pct}%`}
              subValue={`${metrics.hba1cValidity.num} / ${metrics.hba1cValidity.den}`}
              progressPct={metrics.hba1cValidity.pct}
              tone={metrics.hba1cValidity.pct >= 75 ? 'success' : 'warning'}
              statusLabel="Población con DM2"
              onClick={() => onNavigateModule('examenes')}
            />
            <KpiCard
              title="Vigencia Perfil Lipídico (LDL)"
              value={`${metrics.lipidValidity.pct}%`}
              subValue={`${metrics.lipidValidity.num} / ${metrics.lipidValidity.den}`}
              progressPct={metrics.lipidValidity.pct}
              tone={metrics.lipidValidity.pct >= 75 ? 'success' : 'warning'}
              statusLabel="Población activa PSCV"
              onClick={() => onNavigateModule('examenes')}
            />
            <KpiCard
              title="Tamizaje Renal VFGe+RAC (<=12m)"
              value={`${metrics.renalCoverage.pct}%`}
              subValue={`${metrics.renalCoverage.num} / ${metrics.renalCoverage.den}`}
              rightMeta={renalEval.targetPercent ? `Meta ${renalEval.targetPercent}%` : undefined}
              progressPct={metrics.renalCoverage.pct}
              tone={toneForTargetEval(renalEval.status)}
              statusLabel={`DM2: ${metrics.minsalIndicators.renalDm2.pct}% · HTA: ${metrics.minsalIndicators.renalHta.pct}%`}
              onClick={() =>
                handleDrilldown({ label: 'Sin evaluación renal completa', renalIncomplete: true })
              }
            />
            <KpiCard
              title="Evaluación Pie Diabético Vigente"
              value={`${metrics.footCoverage.pct}%`}
              subValue={`${metrics.footCoverage.num} / ${metrics.footCoverage.den}`}
              rightMeta={footEval.targetPercent ? `Meta ${footEval.targetPercent}%` : undefined}
              progressPct={metrics.footCoverage.pct}
              tone={toneForTargetEval(footEval.status)}
              statusLabel="Tamizaje ulceración DM2"
              onClick={() => handleDrilldown({ label: 'Pacientes con DM2', diagnosis: 'DM2' })}
            />
            <KpiCard
              title="Tamizaje Retinopatía Diabética"
              value={`${metrics.retinalCoverage.pct}%`}
              subValue={`${metrics.retinalCoverage.num} / ${metrics.retinalCoverage.den}`}
              rightMeta={retinalEval.targetPercent ? `Meta ${retinalEval.targetPercent}%` : undefined}
              progressPct={metrics.retinalCoverage.pct}
              tone={toneForTargetEval(retinalEval.status)}
              statusLabel="Retinografía / Oftalmología"
              onClick={() => handleDrilldown({ label: 'Pacientes con DM2', diagnosis: 'DM2' })}
            />
            <KpiCard
              title="Electrocardiogramas Vigentes (<=12m)"
              value={`${metrics.ecgCoverage.pct}%`}
              subValue={`${metrics.ecgCoverage.num} / ${metrics.ecgCoverage.den}`}
              progressPct={metrics.ecgCoverage.pct}
              tone="info"
              statusLabel="Tarjetero + Enfermería 38320"
              onClick={() => onNavigateModule('examenes')}
            />
          </div>

          {/* Cobertura Podológica, Autocuidado, Multidisciplinario y Amputaciones */}
          <Surface className="p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Cobertura Preventiva Avanzada, Pie Diabético y Equipo Multidisciplinario
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Calculado con vigencia ≤ 12 meses (≤ 6 meses en control médico de descompensados) desde los 4 documentos de importación
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Podología DM2 (≤12m)</div>
                <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {metrics.minsalIndicators.podologyDm2.pct}%
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                    ({metrics.minsalIndicators.podologyDm2.num}/{metrics.minsalIndicators.podologyDm2.den})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  Pie Alto/Máximo: {metrics.minsalIndicators.podologyHighRiskDm2.pct}% ({metrics.minsalIndicators.podologyHighRiskDm2.num}/{metrics.minsalIndicators.podologyHighRiskDm2.den})
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Autocuidado DM2 (≤12m)</div>
                <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {metrics.minsalIndicators.diabeticEducationDm2.pct}%
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                    ({metrics.minsalIndicators.diabeticEducationDm2.num}/{metrics.minsalIndicators.diabeticEducationDm2.den})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">Enfermería · Educación paciente diabético</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Control Nutricionista (≤12m)</div>
                <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {metrics.minsalIndicators.multidisciplinaryNutDm2Obes.pct}%
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                    ({metrics.minsalIndicators.multidisciplinaryNutDm2Obes.num}/{metrics.minsalIndicators.multidisciplinaryNutDm2Obes.den})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">Sobre pacientes con DM2 u Obesidad</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Control Médico Descomp. (≤6m)</div>
                <div className="text-lg font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {metrics.minsalIndicators.multidisciplinaryMedUncomp.pct}%
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                    ({metrics.minsalIndicators.multidisciplinaryMedUncomp.num}/{metrics.minsalIndicators.multidisciplinaryMedUncomp.den})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">Sobre HTA o DM2 fuera de meta</div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Amputaciones Pie Diabético</div>
                <div className="text-lg font-mono font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-1">
                  {metrics.minsalIndicators.amputationsMinor + metrics.minsalIndicators.amputationsMajor + metrics.minsalIndicators.amputationsUnspecified}
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">casos</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  Menor: {metrics.minsalIndicators.amputationsMinor} · Mayor: {metrics.minsalIndicators.amputationsMajor}
                  {metrics.minsalIndicators.amputationsUnspecified > 0 ? ` · S/E: ${metrics.minsalIndicators.amputationsUnspecified}` : ''}
                </div>
              </div>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 4: CONTINUIDAD DEL CUIDADO */}
      {activeTab === 'continuidad' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Pacientes Inasistentes"
              value={`${Math.round((metrics.continuity.missedPatients / Math.max(1, metrics.activeUnderControl)) * 1000) / 10}%`}
              subValue={`${metrics.continuity.missedPatients} / ${metrics.activeUnderControl}`}
              tone="danger"
              statusLabel="Requieren gestión de rescate"
              onClick={() => handleDrilldown({ label: 'Pacientes inasistentes', isMissedFollowUp: true })}
            />
            <KpiCard
              title="Controles Atrasados (>180 días)"
              value={`${Math.round((metrics.continuity.overdueControls / Math.max(1, metrics.activeUnderControl)) * 1000) / 10}%`}
              subValue={`${metrics.continuity.overdueControls} / ${metrics.activeUnderControl}`}
              tone="warning"
              statusLabel="Atraso de seguimiento"
              onClick={() => onNavigateModule('continuidad')}
            />
            <KpiCard
              title="En Proceso de Rescate"
              value={`${Math.round((metrics.continuity.inRescue / Math.max(1, metrics.continuity.missedPatients)) * 1000) / 10}%`}
              subValue={`${metrics.continuity.inRescue} / ${Math.max(1, metrics.continuity.missedPatients)}`}
              tone="info"
              statusLabel={`Rescates efectivos: ${metrics.continuity.effectiveRescues}`}
              onClick={() => onNavigateModule('continuidad')}
            />
            <KpiCard
              title="Sin Próxima Atención Programada"
              value={`${Math.round((metrics.continuity.withoutNextAppointment / Math.max(1, metrics.activeUnderControl)) * 1000) / 10}%`}
              subValue={`${metrics.continuity.withoutNextAppointment} / ${metrics.activeUnderControl}`}
              tone="warning"
              statusLabel={`Recup. prom: ${metrics.continuity.avgRecoveryDays} días`}
              onClick={() => onNavigateModule('agenda')}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Surface className="p-4 flex items-center justify-between gap-3 border-l-4 border-l-amber-500">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  En riesgo de pérdida de vigencia REM P4 (301–365 días sin control)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Priorizar rescate telefónico o control antes de cumplir 12 meses sin atención
                </p>
              </div>
              <span className="text-2xl font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                {metrics.minsalIndicators.remValidityRisk300}
              </span>
            </Surface>

            <Surface className="p-4 flex items-center justify-between gap-3 border-l-4 border-l-rose-600">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Fuera de vigencia anual REM P4 (&gt; 365 días sin control)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Requieren rescate urgente o verificación administrativa de traslado / egreso
                </p>
              </div>
              <span className="text-2xl font-mono font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {metrics.minsalIndicators.remValidityExpired365}
              </span>
            </Surface>
          </div>

          <Surface className="p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Motivos de Inasistencia Registrados
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.continuity.reasons} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="reason" width={230} tick={{ fontSize: 11 }} />
                  <Tooltip content={<ChartTooltip unit=" pac." />} />
                  <Bar dataKey="count" name="Pacientes" fill="#e11d48" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 5: GESTIÓN ASISTENCIAL */}
      {activeTab === 'asistencial' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Citas Programadas / Confirmadas"
              value={`${Math.round((metrics.careDemand.scheduledAppointments / Math.max(1, scopedAppointments.length)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.scheduledAppointments} / ${Math.max(1, scopedAppointments.length)}`}
              tone="success"
              statusLabel="Agenda activa asignada"
              onClick={() => onNavigateModule('agenda')}
            />
            <KpiCard
              title="Solicitudes Pendientes de Citación"
              value={`${Math.round((metrics.careDemand.pendingAppointments / Math.max(1, scopedAppointments.length)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.pendingAppointments} / ${Math.max(1, scopedAppointments.length)}`}
              tone="warning"
              statusLabel="En cola SOME / Validación"
              onClick={() => onNavigateModule('agenda')}
            />
            <KpiCard
              title="Atenciones Ejecutadas del Ciclo"
              value={`${Math.round((metrics.careDemand.completedAppointments / Math.max(1, scopedAppointments.length)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.completedAppointments} / ${Math.max(1, scopedAppointments.length)}`}
              tone="info"
              statusLabel="Registradas en flujo"
              onClick={() => onNavigateModule('programacion')}
            />
            <KpiCard
              title="Necesidades Asistenciales Abiertas"
              value={`${Math.round((metrics.careDemand.pendingNeedsPatients / Math.max(1, metrics.activeUnderControl)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.totalOpenNeeds} / ${metrics.activeUnderControl}`}
              tone={metrics.careDemand.totalOpenNeeds > 0 ? 'danger' : 'success'}
              statusLabel={`${metrics.careDemand.pendingNeedsPatients} pacientes únicos`}
              onClick={() => onNavigateModule('prioridades')}
            />
          </div>

          <Surface className="p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Comparación Territorial por Sector (Urbano / Rural)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Compensación HTA, DM2 y cobertura de evaluación renal por sector asignado
            </p>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.sectorComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="sector" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} stroke="#64748b" />
                  <Tooltip content={<ChartTooltip unit="%" />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="htaPct" name="HTA Compensada (%)" fill="#e11d48" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="dm2Pct" name="DM2 Compensada (%)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="renalPct" name="Tamizaje Renal (%)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 6: CALIDAD DE INFORMACIÓN */}
      {activeTab === 'calidad' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard
              title="Incidencias de Calidad Abiertas"
              value={`${Math.round((metrics.careDemand.dqOpenIssues / Math.max(1, scopedDqIssues.length)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.dqOpenIssues} / ${Math.max(1, scopedDqIssues.length)}`}
              tone="warning"
              statusLabel="Requieren validación humana"
              onClick={() => onNavigateModule('calidad')}
            />
            <KpiCard
              title="Riesgo CV No Evaluable"
              value={`${Math.round((metrics.careDemand.nonEvaluableRisk / Math.max(1, metrics.activeUnderControl)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.nonEvaluableRisk} / ${metrics.activeUnderControl}`}
              tone={metrics.careDemand.nonEvaluableRisk > 0 ? 'danger' : 'success'}
              statusLabel="Faltan variables críticas"
              onClick={() => handleDrilldown({ label: 'Riesgo CV No evaluable', cvRisk: 'No evaluable' })}
            />
            <KpiCard
              title="Pacientes Sin Sector Territorial"
              value={`${Math.round((metrics.careDemand.withoutSector / Math.max(1, metrics.activeUnderControl)) * 1000) / 10}%`}
              subValue={`${metrics.careDemand.withoutSector} / ${metrics.activeUnderControl}`}
              tone={metrics.careDemand.withoutSector > 0 ? 'warning' : 'success'}
              statusLabel="Completar sectorización"
              onClick={() => handleDrilldown({ label: 'Pacientes sin sector', withoutSector: true })}
            />
          </div>

          <Surface className="p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Últimas Incidencias Detectadas
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {scopedDqIssues.map((dq) => (
                <div key={dq.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {dq.issueType} ·{' '}
                      {dq.patientId ? (
                        <button
                          type="button"
                          onClick={() => onOpenQuickPatient(dq.patientId!)}
                          className="text-rose-700 dark:text-rose-400 hover:underline"
                        >
                          {dq.patientName}
                        </button>
                      ) : (
                        dq.patientName
                      )}
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 truncate mt-0.5">{dq.description}</p>
                  </div>
                  <StatusIndicator
                    tone={dq.status === 'Resuelto' ? 'success' : dq.severity === 'Alta' ? 'danger' : 'warning'}
                    label={dq.status}
                  />
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      <TargetsConfigModal
        open={showTargetsModal}
        onClose={() => setShowTargetsModal(false)}
        targets={targets}
        institutions={institutions}
        selectedInstitutionId={institutionId}
        userInstitutionId={userInstitutionId}
        roleDef={roleDef}
        defaultPeriodYear={defaultPeriodYear}
        currentActuals={{
          COMP_HTA: displayHta.pct,
          COMP_DM2: displayDm2.pct,
          TAM_RENAL: metrics.renalCoverage.pct,
          EVAL_PIE: metrics.footCoverage.pct,
          TAM_RETINO: metrics.retinalCoverage.pct,
          COMP_LDL: metrics.ldl.pct,
        }}
        onSaved={() => {
          onTargetsUpdated?.();
        }}
      />
    </div>
  );
}

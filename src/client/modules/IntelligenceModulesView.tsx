import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Layers,
  LayoutDashboard,
  Plus,
  Search,
  Sliders,
  Table2,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Users,
} from 'lucide-react';
import {
  computeRemASummary,
  computeREMP4Breakdown,
  evaluateCohort,
  RemARow,
  RemASectionId,
  REMRow,
  simulateTargetScenario,
} from '../../shared/rulesEngine';
import {
  computeRempOfficialMatrix,
  extractProceduresFromSheetRows,
  REMP_AGE_RANGES,
  RempMatrixRow,
  RempProcedureRecord,
  RempSectionId,
} from '../../shared/rempEngine';
import {
  canManageInstitutionalTargets,
  resolveScopedTargets,
} from '../../shared/targets';
import { matchesRutSearch } from '../../shared/rut';
import {
  Cohort,
  CohortCriterion,
  Institution,
  InstitutionalTarget,
  Patient,
  REMSnapshot,
  RoleDefinition,
} from '../../shared/types';
import { pscvApi } from '../api';
import { TargetsConfigModal } from '../components/TargetsConfigModal';
import { generateRempMethodologyPdf } from '../utils/rempMethodologyPdf';
import { RempDashboardView } from './RempDashboardView';
import {
  ChartTooltip,
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  SideDrawer,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

const CRITERION_VALUE_OPTIONS: Record<string, string[]> = {
  diagnosis: ['HTA', 'DM2', 'Dislipidemia', 'ERC', 'IAM', 'ACV', 'EAP', 'IC', 'Obesidad'],
  htaCompensated: ['Compensado', 'No compensado', 'No evaluable', 'No aplica'],
  dm2Compensated: ['Compensado', 'No compensado', 'No evaluable', 'No aplica'],
  ldlCompensated: ['Compensado', 'No compensado', 'No evaluable', 'No aplica'],
  cvRisk: ['Bajo', 'Moderado', 'Alto', 'Muy Alto', 'No evaluable'],
  ecicepStratum: ['G0', 'G1', 'G2', 'G3'],
  rurality: ['Urbano', 'Rural'],
  sex: ['Femenino', 'Masculino'],
  isMissedFollowUp: ['true', 'false'],
  renalGStage: ['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'],
  renalAStage: ['A1', 'A2', 'A3'],
  heartsProtocol: ['true', 'false'],
  severeBp160_100: ['true', 'false'],
  hba1cGe9: ['true', 'false'],
  ecgValidity: ['Vigente', 'Próximo a vencer', 'Vencido', 'Sin registro'],
  hasHolter: ['true', 'false'],
  footRiskCategory: ['Bajo', 'Moderado', 'Alto', 'Máximo', 'No evaluado'],
  podologyValidity: ['Vigente', 'Próximo a vencer', 'Vencido', 'Sin registro'],
  smoking: ['true', 'false'],
  sedentary: ['true', 'false'],
  nutritionalCategory: ['Bajo peso', 'Normal', 'Sobrepeso', 'Obesidad', 'Sin dato'],
  waistRisk: ['true', 'false'],
  recurrentHypoglycemia: ['true', 'false'],
  palliativeCare: ['true', 'false'],
  homeboundCare: ['true', 'false'],
  indigenous: ['true', 'false'],
  migrant: ['true', 'false'],
  fonasaClass: ['A-B', 'C-D', 'A', 'B', 'C', 'D'],
  attentionType: ['Ingreso', 'Control'],
  dm1Flag: ['true', 'false'],
  remExpiryRisk: ['true', 'false'],
};

const CANONICAL_MEDICATION_OPTIONS = [
  'Metformina',
  'Losartán',
  'Enalapril',
  'Amlodipino',
  'Atorvastatina',
  'Insulina',
  'Ácido Acetilsalicílico (AAS)',
  'Hidroclorotiazida',
  'Estatina',
  'IECA / ARA-II',
  'Hipoglicemiantes Orales',
];

export function IntelligenceModulesView({
  mode,
  patients,
  cohorts,
  targets,
  institutions = [],
  remSnapshots,
  institutionId,
  userInstitutionId,
  cutDate,
  roleDef,
  onCohortCreated,
  onCohortDeleted,
  onRemSnapshotCreated,
  onTargetsUpdated,
  onOpenQuickPatient,
}: {
  mode: 'poblacional' | 'cohortes' | 'simulador' | 'rem';
  patients: Patient[];
  cohorts: Cohort[];
  targets: InstitutionalTarget[];
  institutions?: Institution[];
  remSnapshots: REMSnapshot[];
  institutionId: string;
  userInstitutionId?: string;
  cutDate: string;
  roleDef: RoleDefinition;
  onCohortCreated: (c: Cohort) => void;
  onCohortDeleted?: () => void;
  onRemSnapshotCreated: (s: REMSnapshot) => void;
  onTargetsUpdated?: () => void;
  onOpenQuickPatient: (patientId: string) => void;
}) {
  // COHORTS STATE
  const [selectedCohortId, setSelectedCohortId] = useState(cohorts[0]?.id || '');
  const [cohortSearch, setCohortSearch] = useState('');
  const [cohortPage, setCohortPage] = useState(1);
  const [cohortPageSize, setCohortPageSize] = useState(10);
  const [newCohortName, setNewCohortName] = useState('');
  const [newCohortOp, setNewCohortOp] = useState<'AND' | 'OR'>('AND');
  const [newCriteria, setNewCriteria] = useState<CohortCriterion[]>([
    { id: 'nc-1', field: 'diagnosis', operator: 'EQUALS', value: 'DM2' },
  ]);
  const [customMedRows, setCustomMedRows] = useState<Record<string, boolean>>({});

  // SIMULATOR STATE
  const [simIndicator, setSimIndicator] = useState<'HTA' | 'DM2' | 'LDL'>('HTA');
  const [simScenario, setSimScenario] = useState<'conservador' | 'esperado' | 'intensivo'>('esperado');
  const [simTargetPct, setSimTargetPct] = useState(72);
  const [showTargetsModal, setShowTargetsModal] = useState(false);

  const canManageTargets = canManageInstitutionalTargets(roleDef);
  const scopedTargets = useMemo(() => {
    const parsedYear = Number(cutDate.slice(0, 4));
    return resolveScopedTargets(
      targets,
      institutionId,
      Number.isFinite(parsedYear) && parsedYear >= 2020 ? parsedYear : 2026
    );
  }, [targets, institutionId, cutDate]);

  // REM STATE
  const [remSeries, setRemSeries] = useState<
    'REM-P-DASHBOARD' | 'REM-P-OFICIAL' | 'REM-P-RESUMEN' | 'REM-A'
  >('REM-P-OFICIAL');
  const [remYear, setRemYear] = useState(2026);
  const [remCutDate, setRemCutDate] = useState(cutDate);
  const [remSection, setRemSection] = useState<'ALL' | RempSectionId>('ALL');
  const [remASection, setRemASection] = useState<'ALL' | RemASectionId>('ALL');
  const [remSearch, setRemSearch] = useState('');
  const [remMatrixExpanded, setRemMatrixExpanded] = useState(true);
  const [remProcedures, setRemProcedures] = useState<RempProcedureRecord[]>([]);
  const [remProceduresFile, setRemProceduresFile] = useState<string | null>(null);
  const [remBusy, setRemBusy] = useState(false);
  const [remStatusMsg, setRemStatusMsg] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [remDrilldown, setRemDrilldown] = useState<{ title: string; list: Patient[] } | null>(null);
  const [remDrilldownBusy, setRemDrilldownBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const [remDrilldownFeedback, setRemDrilldownFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setRemDrilldownFeedback(null);
    setRemDrilldownBusy(null);
  }, [remDrilldown]);

  useEffect(() => {
    setRemCutDate(cutDate);
    const parsedYear = Number(cutDate.slice(0, 4));
    if (Number.isFinite(parsedYear) && parsedYear >= 2020) {
      setRemYear(parsedYear);
    }
  }, [cutDate]);

  const activePatients = useMemo(() => patients.filter((p) => p.programStatus === 'Activo'), [patients]);

  const availableMedicationOptions = useMemo(() => {
    if (mode !== 'cohortes') return CANONICAL_MEDICATION_OPTIONS;
    const seen = new Set<string>();
    const options: string[] = [];
    const pushOption = (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      const key = clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        options.push(clean);
      }
    };
    CANONICAL_MEDICATION_OPTIONS.forEach(pushOption);
    const detected: string[] = [];
    for (const p of activePatients) {
      for (const m of p.medications) {
        if (!m.endedAt && m.drugName) {
          detected.push(m.drugName);
        }
      }
    }
    detected.sort((a, b) => a.localeCompare(b, 'es')).forEach(pushOption);
    return options;
  }, [mode, activePatients]);

  // 1. POBLACIONAL
  const populationStats = useMemo(() => {
    if (mode !== 'poblacional') {
      return { ageBuckets: [], ruralCount: 0, multi2: 0, multi3: 0 };
    }
    const ageBuckets = [
      { group: '15–44', count: activePatients.filter((p) => p.age >= 15 && p.age < 45).length },
      { group: '45–64', count: activePatients.filter((p) => p.age >= 45 && p.age < 65).length },
      { group: '65–79', count: activePatients.filter((p) => p.age >= 65 && p.age < 80).length },
      { group: '80+', count: activePatients.filter((p) => p.age >= 80).length },
    ];
    const ruralCount = activePatients.filter((p) => p.rurality === 'Rural').length;
    const multi2 = activePatients.filter((p) => p.diagnoses.length >= 2).length;
    const multi3 = activePatients.filter((p) => p.diagnoses.length >= 3).length;
    return { ageBuckets, ruralCount, multi2, multi3 };
  }, [mode, activePatients]);

  // 4. REPORTES REM (cálculo perezoso: solo ejecuta la serie activa visible)
  const remRows = useMemo(
    () => (mode === 'rem' && remSeries === 'REM-P-RESUMEN' ? computeREMP4Breakdown(patients) : []),
    [mode, remSeries, patients]
  );
  const rempMatrix = useMemo(
    () =>
      mode === 'rem' && (remSeries === 'REM-P-OFICIAL' || remSeries === 'REM-P-DASHBOARD')
        ? computeRempOfficialMatrix(patients, remCutDate, remProcedures)
        : null,
    [mode, remSeries, patients, remCutDate, remProcedures]
  );

  const remARows = useMemo(
    () => (mode === 'rem' && remSeries === 'REM-A' ? computeRemASummary(patients, remCutDate) : []),
    [mode, remSeries, patients, remCutDate]
  );

  const filteredRemARows = useMemo(() => {
    const q = remSearch.trim().toLowerCase();
    return remARows.filter((r) => {
      if (remASection !== 'ALL' && r.section !== remASection) return false;
      if (!q) return true;
      return (
        r.remCode.toLowerCase().includes(q) ||
        r.label.toLowerCase().includes(q) ||
        r.sectionLabel.toLowerCase().includes(q) ||
        r.detailNote.toLowerCase().includes(q)
      );
    });
  }, [remARows, remASection, remSearch]);

  const filteredRempRows = useMemo(() => {
    if (!rempMatrix) return [];
    const q = remSearch.trim().toLowerCase();
    return rempMatrix.rows.filter((r) => {
      if (remSection !== 'ALL' && r.section !== remSection) return false;
      if (!q) return true;
      return (
        String(r.excelRow).includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.label.toLowerCase().includes(q) ||
        r.ruleSummary.toLowerCase().includes(q)
      );
    });
  }, [rempMatrix, remSection, remSearch]);

  if (mode === 'poblacional') {
    const ecicepG2G3Count = activePatients.filter(
      (p) => p.ecicep.stratum === 'G2' || p.ecicep.stratum === 'G3'
    ).length;
    const ruralPct = Math.round((populationStats.ruralCount / Math.max(1, activePatients.length)) * 100);
    const highRiskCount = activePatients.filter(
      (p) => p.cvRisk.recordedRisk === 'Alto' || p.cvRisk.recordedRisk === 'Muy Alto'
    ).length;

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<BarChart3 className="w-5 h-5" />}
          title="Análisis Poblacional y Estratificación Territorial"
          description="Perfil epidemiológico cardiovascular, multimorbilidad y ruralidad de la población bajo control"
        />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Población Rural"
            value={populationStats.ruralCount}
            subtext={`${ruralPct}% de activos`}
            tone="sky"
            icon={<Users className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Multimorbilidad (2+)"
            value={populationStats.multi2}
            subtext="2 o más crónicas"
            tone="indigo"
            icon={<Layers className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Alta Complejidad (3+)"
            value={populationStats.multi3}
            subtext="3 o más crónicas"
            tone="amber"
            icon={<Activity className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="ECICEP G2 / G3"
            value={ecicepG2G3Count}
            subtext={`${highRiskCount} RCV Alto / Muy Alto`}
            tone="rose"
            icon={<HeartPulse className="w-4 h-4" />}
          />
        </div>

        <Surface className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Distribución por Grupo Etario
              </h3>
              <p className="text-xs text-slate-500">
                {activePatients.length} pacientes activos estratificados por tramo de edad
              </p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={populationStats.ageBuckets}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="group" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip content={<ChartTooltip unit=" pac." />} />
                <Bar dataKey="count" name="Pacientes activos" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>
    );
  }

  // 2. COHORTES CLÍNICAS
  if (mode === 'cohortes') {
    const selectedCohort = cohorts.find((c) => c.id === selectedCohortId) || cohorts[0];
    const matchedPatients = selectedCohort ? evaluateCohort(activePatients, selectedCohort, cutDate) : [];
    const cohortQ = cohortSearch.trim().toLowerCase();
    const filteredMatched = cohortQ
      ? matchedPatients.filter(
          (p) =>
            p.fullName.toLowerCase().includes(cohortQ) ||
            matchesRutSearch(p.rutMasked, cohortQ) ||
            p.sectorName.toLowerCase().includes(cohortQ) ||
            p.medications.some((m) => !m.endedAt && m.drugName.toLowerCase().includes(cohortQ))
        )
      : matchedPatients;
    const totalCohortPages = Math.max(1, Math.ceil(filteredMatched.length / cohortPageSize));
    const safeCohortPage = Math.min(cohortPage, totalCohortPages);
    const pagedCohortPatients = filteredMatched.slice(
      (safeCohortPage - 1) * cohortPageSize,
      safeCohortPage * cohortPageSize
    );
    const matchedHighRisk = matchedPatients.filter(
      (p) => p.cvRisk.recordedRisk === 'Alto' || p.cvRisk.recordedRisk === 'Muy Alto'
    ).length;

    const previewDraftMatched = evaluateCohort(
      activePatients,
      {
        id: 'preview',
        institutionId,
        name: newCohortName,
        description: '',
        mode: 'Dinámica',
        logicOperator: newCohortOp,
        criteria: newCriteria,
        createdBy: 'Actual',
        createdAt: cutDate,
        sharedWithTeam: true,
      },
      cutDate
    );

    const handleSaveCohort = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newCohortName.trim()) return;
      const res = await pscvApi.createCohort({
        institutionId,
        name: newCohortName.trim(),
        description: `Cohorte lógica ${newCohortOp} con ${newCriteria.length} criterios`,
        mode: 'Dinámica',
        logicOperator: newCohortOp,
        criteria: newCriteria,
        sharedWithTeam: true,
      });
      onCohortCreated(res.cohort);
      setSelectedCohortId(res.cohort.id);
      setCohortPage(1);
      setNewCohortName('');
    };

    const handleDeleteCohort = async (cohortId: string) => {
      await pscvApi.deleteCohort(cohortId);
      onCohortDeleted?.();
      if (selectedCohortId === cohortId) {
        setSelectedCohortId('');
      }
    };

    const handleExportCohort = async () => {
      await pscvApi.downloadServerXlsx({
        filename: `cohorte_${selectedCohort?.id || 'pscv'}.xlsx`,
        sheetName: 'Cohorte',
        moduleName: 'Cohortes',
        exportType: 'XLSX_COHORTE',
        rows: matchedPatients.map((p) => ({
          Nombre: p.fullName,
          RUT_Sintetico: p.rutMasked,
          Sector: p.sectorName,
          Riesgo_CV: p.cvRisk.recordedRisk,
          HTA: p.htaCompensated,
          DM2: p.dm2Compensated,
          Farmacos_Activos:
            p.medications
              .filter((m) => !m.endedAt)
              .map((m) => `${m.drugName}${m.dose ? ` ${m.dose}` : ''}`.trim())
              .join('; ') || 'Sin registro',
        })),
      });
    };

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<Layers className="w-5 h-5" />}
          title="Constructor de Cohortes Clínicas"
          description="Construya grupos poblacionales dinámicos o históricos con operadores lógicos Y / O"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Cohortes Guardadas"
            value={cohorts.length}
            tone="indigo"
            icon={<Layers className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Pacientes en Cohorte"
            value={matchedPatients.length}
            subtext={selectedCohort?.name || 'Seleccionada'}
            tone="sky"
            icon={<Users className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="RCV Alto / Muy Alto"
            value={matchedHighRisk}
            tone="rose"
            icon={<HeartPulse className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Vista Previa Borrador"
            value={previewDraftMatched.length}
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Surface className="p-4 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Cohortes Guardadas</h3>
            <div className="space-y-1.5">
              {cohorts.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-start justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                    selectedCohort?.id === c.id
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCohortId(c.id);
                      setCohortPage(1);
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="font-semibold truncate text-slate-900 dark:text-slate-100">{c.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {c.mode} · {c.logicOperator} · {c.createdBy}
                    </div>
                  </button>
                  {(roleDef.canEditClinical || roleDef.canExportNominal) && (
                    <button
                      type="button"
                      title="Eliminar cohorte"
                      onClick={() => handleDeleteCohort(c.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveCohort} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">Nueva Cohorte Dinámica</div>
              <input
                type="text"
                value={newCohortName}
                onChange={(e) => setNewCohortName(e.target.value)}
                placeholder="Nombre de nueva cohorte..."
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                required
              />
              <select
                value={newCohortOp}
                onChange={(e) => setNewCohortOp(e.target.value as 'AND' | 'OR')}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="AND">Operador lógico: Y (todas las condiciones)</option>
                <option value="OR">Operador lógico: O (cualquier condición)</option>
              </select>

              {newCriteria.map((cr, idx) => {
                const options = CRITERION_VALUE_OPTIONS[cr.field];
                const isMedication = cr.field === 'medication';
                const isCustomMed =
                  isMedication &&
                  (Boolean(customMedRows[cr.id]) ||
                    (cr.value.trim().length > 0 && !availableMedicationOptions.includes(cr.value)));

                return (
                  <div
                    key={cr.id}
                    className={
                      isMedication
                        ? 'p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-1.5'
                        : 'flex items-center gap-1.5'
                    }
                  >
                    <div className={isMedication ? 'flex items-center gap-1.5' : 'contents'}>
                      <select
                        value={cr.field}
                        onChange={(e) => {
                          const field = e.target.value as CohortCriterion['field'];
                          const next = [...newCriteria];
                          if (field === 'medication') {
                            next[idx] = {
                              ...cr,
                              field,
                              operator: 'CONTAINS',
                              value: availableMedicationOptions[0] || 'Metformina',
                            };
                          } else {
                            const defaultVal = CRITERION_VALUE_OPTIONS[field]?.[0] ?? '';
                            next[idx] = { ...cr, field, operator: 'EQUALS', value: defaultVal };
                            setCustomMedRows((prev) => {
                              const copy = { ...prev };
                              delete copy[cr.id];
                              return copy;
                            });
                          }
                          setNewCriteria(next);
                        }}
                        className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <optgroup label="Clínica y Terapia">
                          <option value="diagnosis">Diagnóstico</option>
                          <option value="medication">Fármaco activo</option>
                          <option value="heartsProtocol">Protocolo HEARTS</option>
                          <option value="htaCompensated">HTA</option>
                          <option value="severeBp160_100">PA severa ≥160/100</option>
                          <option value="dm2Compensated">DM2</option>
                          <option value="hba1cGe9">HbA1c ≥9%</option>
                          <option value="recurrentHypoglycemia">Hipoglicemia recurrente</option>
                          <option value="dm1Flag">Diabetes Tipo 1 (E10)</option>
                          <option value="ldlCompensated">LDL</option>
                          <option value="cvRisk">Riesgo CV</option>
                          <option value="ecicepStratum">Estrato ECICEP</option>
                          <option value="renalGStage">Etapa Renal G</option>
                          <option value="renalAStage">Etapa Renal A</option>
                        </optgroup>
                        <optgroup label="Tamizajes y Hábitos">
                          <option value="ecgValidity">Vigencia ECG</option>
                          <option value="hasHolter">Registro Holter PA</option>
                          <option value="footRiskCategory">Riesgo Pie Diabético</option>
                          <option value="podologyValidity">Vigencia Podología</option>
                          <option value="smoking">Tabaquismo</option>
                          <option value="sedentary">Sedentarismo</option>
                          <option value="nutritionalCategory">Estado Nutricional</option>
                          <option value="waistRisk">Cintura de Riesgo</option>
                        </optgroup>
                        <optgroup label="Equidad y Continuidad">
                          <option value="rurality">Ruralidad</option>
                          <option value="sex">Sexo</option>
                          <option value="indigenous">Pueblo Indígena</option>
                          <option value="migrant">Población Migrante</option>
                          <option value="fonasaClass">Tramo FONASA</option>
                          <option value="palliativeCare">Cuidados Paliativos</option>
                          <option value="homeboundCare">Atención Domiciliaria</option>
                          <option value="attentionType">Tipo de Atención</option>
                          <option value="isMissedFollowUp">Inasistente</option>
                          <option value="remExpiryRisk">Riesgo vencimiento REM (&gt;300d)</option>
                        </optgroup>
                      </select>

                      {isMedication && newCriteria.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setNewCriteria(newCriteria.filter((_, i) => i !== idx))}
                          className="p-1 text-rose-600 shrink-0"
                          title="Quitar condición"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {isMedication ? (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={cr.operator === 'NOT_EQUALS' ? 'NOT_EQUALS' : 'CONTAINS'}
                          onChange={(e) => {
                            const next = [...newCriteria];
                            next[idx] = {
                              ...cr,
                              operator: e.target.value as CohortCriterion['operator'],
                            };
                            setNewCriteria(next);
                          }}
                          className="w-24 shrink-0 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="CONTAINS">Usa</option>
                          <option value="NOT_EQUALS">No usa</option>
                        </select>

                        {isCustomMed ? (
                          <div className="flex-1 min-w-0 flex items-center gap-1">
                            <input
                              type="text"
                              value={cr.value}
                              onChange={(e) => {
                                const next = [...newCriteria];
                                next[idx] = { ...cr, value: e.target.value };
                                setNewCriteria(next);
                              }}
                              placeholder="Ej: Furosemida, Enalapril..."
                              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setCustomMedRows((prev) => ({ ...prev, [cr.id]: false }));
                                const next = [...newCriteria];
                                next[idx] = { ...cr, value: availableMedicationOptions[0] || 'Metformina' };
                                setNewCriteria(next);
                              }}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                              title="Volver a lista de fármacos"
                            >
                              Lista
                            </button>
                          </div>
                        ) : (
                          <select
                            value={availableMedicationOptions.includes(cr.value) ? cr.value : '__CUSTOM__'}
                            onChange={(e) => {
                              if (e.target.value === '__CUSTOM__') {
                                setCustomMedRows((prev) => ({ ...prev, [cr.id]: true }));
                                const next = [...newCriteria];
                                next[idx] = { ...cr, value: '' };
                                setNewCriteria(next);
                                return;
                              }
                              const next = [...newCriteria];
                              next[idx] = { ...cr, value: e.target.value };
                              setNewCriteria(next);
                            }}
                            className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            {availableMedicationOptions.map((medOpt) => (
                              <option key={medOpt} value={medOpt}>
                                {medOpt}
                              </option>
                            ))}
                            <option value="__CUSTOM__">Escribir otro fármaco...</option>
                          </select>
                        )}
                      </div>
                    ) : options ? (
                      <select
                        value={cr.value}
                        onChange={(e) => {
                          const next = [...newCriteria];
                          next[idx] = { ...cr, value: e.target.value };
                          setNewCriteria(next);
                        }}
                        className="w-32 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'true' ? 'Sí' : opt === 'false' ? 'No' : opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={cr.value}
                        onChange={(e) => {
                          const next = [...newCriteria];
                          next[idx] = { ...cr, value: e.target.value };
                          setNewCriteria(next);
                        }}
                        className="w-32 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    )}

                    {!isMedication && newCriteria.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setNewCriteria(newCriteria.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setNewCriteria([
                      ...newCriteria,
                      { id: `nc-${Date.now()}`, field: 'rurality', operator: 'EQUALS', value: 'Rural' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar condición
                </button>
                <span className="font-mono text-slate-500 tabular-nums">
                  Vista previa: {previewDraftMatched.length} pac.
                </span>
              </div>

              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors"
              >
                Guardar Cohorte
              </button>
            </form>
          </Surface>

          <Surface className="lg:col-span-2 overflow-hidden flex flex-col text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selectedCohort?.name || 'Detalle Cohorte'}
                </h3>
                <p className="text-slate-500">
                  {matchedPatients.length} pacientes cumplen los criterios al {cutDate}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cohortSearch}
                    onChange={(e) => {
                      setCohortSearch(e.target.value);
                      setCohortPage(1);
                    }}
                    placeholder="Filtrar paciente o sector..."
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs w-48 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
                {roleDef.canExportNominal && (
                  <button
                    type="button"
                    onClick={handleExportCohort}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                  >
                    <Download className="w-3.5 h-3.5" /> Exportar Nómina
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50/70 dark:bg-slate-950/60">
                    <th className="py-2.5 px-4 font-semibold">Paciente</th>
                    <th className="py-2.5 px-3 font-semibold">Sector</th>
                    <th className="py-2.5 px-3 font-semibold">Riesgo CV</th>
                    <th className="py-2.5 px-3 font-semibold">HTA</th>
                    <th className="py-2.5 px-3 font-semibold">DM2</th>
                    <th className="py-2.5 px-3 font-semibold">Fármacos Activos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedCohortPatients.map((p) => {
                    const isHigh = p.cvRisk.recordedRisk === 'Alto' || p.cvRisk.recordedRisk === 'Muy Alto';
                    const activeMeds = p.medications.filter((m) => !m.endedAt);
                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors border-l-4 ${
                          isHigh ? 'border-l-rose-500' : 'border-l-indigo-400'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenQuickPatient(p.id)}
                                className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline text-left block truncate"
                              >
                                {p.fullName}
                              </button>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {p.rutMasked} · {p.age} años
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{p.sectorName}</td>
                        <td className="py-2.5 px-3">
                          <StatusIndicator
                            tone={isHigh ? 'danger' : p.cvRisk.recordedRisk === 'Moderado' ? 'warning' : 'success'}
                            label={p.cvRisk.recordedRisk}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusIndicator
                            tone={
                              p.htaCompensated === 'Compensado'
                                ? 'success'
                                : p.htaCompensated === 'No compensado'
                                ? 'danger'
                                : 'neutral'
                            }
                            label={p.htaCompensated}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusIndicator
                            tone={
                              p.dm2Compensated === 'Compensado'
                                ? 'success'
                                : p.dm2Compensated === 'No compensado'
                                ? 'danger'
                                : 'neutral'
                            }
                            label={p.dm2Compensated}
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          {activeMeds.length === 0 ? (
                            <span className="text-[11px] text-slate-400">Sin registro</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1 max-w-[220px]">
                              {activeMeds.slice(0, 2).map((m) => (
                                <span
                                  key={m.id}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-medium truncate max-w-[140px]"
                                  title={`${m.drugName}${m.dose ? ` (${m.dose})` : ''}`}
                                >
                                  {m.drugName}
                                </span>
                              ))}
                              {activeMeds.length > 2 && (
                                <span
                                  className="text-[11px] font-mono text-slate-500"
                                  title={activeMeds
                                    .slice(2)
                                    .map((m) => m.drugName)
                                    .join(', ')}
                                >
                                  +{activeMeds.length - 2}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {pagedCohortPatients.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Sin pacientes que coincidan con los criterios actuales.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {filteredMatched.length > 0 && (
              <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <PaginationBar
                  page={safeCohortPage}
                  totalPages={totalCohortPages}
                  pageSize={cohortPageSize}
                  totalItems={filteredMatched.length}
                  itemLabel="pacientes"
                  onPageChange={setCohortPage}
                  onPageSizeChange={(n) => {
                    setCohortPageSize(n);
                    setCohortPage(1);
                  }}
                />
              </div>
            )}
          </Surface>
        </div>
      </div>
    );
  }

  // 3. SIMULADOR DE METAS
  if (mode === 'simulador') {
    const scenario = simulateTargetScenario(patients, simTargetPct);
    const activeStat =
      simIndicator === 'HTA' ? scenario.hta : simIndicator === 'DM2' ? scenario.dm2 : scenario.ldl;
    const scenarioCapacityPerMonth =
      simScenario === 'conservador' ? 3 : simScenario === 'esperado' ? 5 : 8;
    const estimatedMonths = Math.max(
      activeStat.patientsNeeded === 0 ? 0 : 1,
      Math.ceil(activeStat.patientsNeeded / scenarioCapacityPerMonth)
    );
    const matchedTarget = scopedTargets.find(
      (t) =>
        t.indicatorCode ===
        (simIndicator === 'HTA' ? 'COMP_HTA' : simIndicator === 'DM2' ? 'COMP_DM2' : 'COMP_LDL')
    );

    const chartData = [
      { indicador: 'HTA', actual: scenario.hta.actual, meta: scenario.targetPercent },
      { indicador: 'DM2', actual: scenario.dm2.actual, meta: scenario.targetPercent },
      { indicador: 'LDL', actual: scenario.ldl.actual, meta: scenario.targetPercent },
    ];

    const parsedYear = Number(cutDate.slice(0, 4));
    const defaultPeriodYear = Number.isFinite(parsedYear) && parsedYear >= 2020 ? parsedYear : 2026;

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<Sliders className="w-5 h-5" />}
          title="Simulador de Metas Institucionales"
          description="Cálculo determinístico desde motor central · Las proyecciones simuladas orientan la capacidad clínica"
          actions={
            canManageTargets ? (
              <button
                type="button"
                onClick={() => setShowTargetsModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-rose-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-rose-700 shadow-xs transition-colors"
              >
                <Target className="w-3.5 h-3.5" />
                Programar metas oficiales
              </button>
            ) : undefined
          }
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label={`Resultado Real (${simIndicator})`}
            value={`${activeStat.actual}%`}
            subtext={`Corte ${cutDate}`}
            tone="indigo"
            icon={<TrendingUp className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Brecha Porcentual"
            value={`${activeStat.gapPct} pp`}
            subtext={`Meta: ${simTargetPct}%`}
            tone={activeStat.gapPct > 0 ? 'rose' : 'emerald'}
            icon={<Activity className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Pacientes Necesarios"
            value={`+${activeStat.patientsNeeded}`}
            subtext="Para alcanzar meta"
            tone="amber"
            icon={<Users className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Horizonte Estimado"
            value={`${estimatedMonths} m`}
            subtext={`Escenario ${simScenario}`}
            tone="sky"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <Surface className="p-5 space-y-3.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Parámetros del Escenario
            </h3>
            <label className="block space-y-1.5">
              <span className="text-slate-500 font-medium">Indicador principal</span>
              <select
                value={simIndicator}
                onChange={(e) => {
                  const nextInd = e.target.value as 'HTA' | 'DM2' | 'LDL';
                  setSimIndicator(nextInd);
                  const nextCode =
                    nextInd === 'HTA' ? 'COMP_HTA' : nextInd === 'DM2' ? 'COMP_DM2' : 'COMP_LDL';
                  const nextTarget = scopedTargets.find((t) => t.indicatorCode === nextCode);
                  if (nextTarget) {
                    setSimTargetPct(Math.round(nextTarget.targetPercent * 10) / 10);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="HTA">Compensación HTA</option>
                <option value="DM2">Compensación DM2</option>
                <option value="LDL">Compensación Lipídica (LDL)</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-slate-500 font-medium">Escenario operacional</span>
              <select
                value={simScenario}
                onChange={(e) => setSimScenario(e.target.value as 'conservador' | 'esperado' | 'intensivo')}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="conservador">Conservador (~3 compensaciones/mes)</option>
                <option value="esperado">Esperado (~5 compensaciones/mes)</option>
                <option value="intensivo">Intensivo HEARTS + rescate (~8/mes)</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-slate-500 font-medium">
                Meta objetivo (<strong className="font-mono text-indigo-600 dark:text-indigo-400">{simTargetPct}%</strong>)
                {matchedTarget ? ` · Institucional: ${matchedTarget.targetPercent}%` : ''}
              </span>
              <input
                type="range"
                min={1}
                max={100}
                step={0.1}
                value={simTargetPct}
                onChange={(e) => setSimTargetPct(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </label>
          </Surface>

          <Surface className="p-5 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Resultado Real vs Escenario Simulado
              </h3>
              <StatusIndicator tone="info" label="SIMULACIÓN DETERMINÍSTICA" />
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="indicador" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip content={<ChartTooltip unit="%" />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="actual" name="Resultado actual (%)" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="meta" name="Meta simulada (%)" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Surface>
        </div>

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
            COMP_HTA: scenario.hta.actual,
            COMP_DM2: scenario.dm2.actual,
            COMP_LDL: scenario.ldl.actual,
          }}
          onSaved={() => {
            onTargetsUpdated?.();
          }}
        />
      </div>
    );
  }

  // 4. REPORTES REM
  if ((remSeries === 'REM-P-OFICIAL' || remSeries === 'REM-P-DASHBOARD') && !rempMatrix) return null;

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error('No fue posible leer el archivo seleccionado.'));
      reader.readAsDataURL(file);
    });

  const handleUploadProceduresSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRemBusy(true);
    setRemStatusMsg(null);
    try {
      const parsed = await pscvApi.parseImportFile(file);
      const targetSheet =
        parsed.sheetNames.find((s) => s.trim().toUpperCase() === 'PROCEDIMIENTOS') || parsed.sheetNames[0];
      const rawRows = parsed.sheetsData[targetSheet] || [];
      const extracted = extractProceduresFromSheetRows(rawRows);
      setRemProcedures(extracted);
      setRemProceduresFile(`${file.name} (hoja ${targetSheet}: ${extracted.length} filas)`);
      setRemStatusMsg({
        tone: 'success',
        text: `Hoja PROCEDIMIENTOS cargada (${extracted.length} filas). Filas 65 y 66 actualizadas automáticamente.`,
      });
    } catch (err: unknown) {
      setRemStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Error al leer hoja PROCEDIMIENTOS.',
      });
    } finally {
      setRemBusy(false);
    }
  };

  const handleExportRempStandalone = async () => {
    setRemBusy(true);
    setRemStatusMsg(null);
    try {
      const res = await pscvApi.downloadRempMatrixXlsx({
        institutionId,
        cutDate: remCutDate,
        filename: `REMP_Coordenadas_${remCutDate}.xlsx`,
        proceduresRows: remProcedures as unknown as Record<string, unknown>[],
      });
      setRemStatusMsg({
        tone: 'success',
        text: `Matriz REM-P descargada con filas exactas 12–96 y columnas C–AG (auditoría ${res.operationId?.slice(0, 10) || 'OK'}).`,
      });
    } catch (err: unknown) {
      setRemStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'No fue posible exportar la matriz REM-P.',
      });
    } finally {
      setRemBusy(false);
    }
  };

  const handleInjectRempTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRemBusy(true);
    setRemStatusMsg(null);
    try {
      const base64 = await fileToBase64(file);
      const baseName = file.name.replace(/\.xlsx$/i, '');
      const res = await pscvApi.downloadRempMatrixXlsx({
        institutionId,
        cutDate: remCutDate,
        filename: `${baseName}_ACTUALIZADO_${remCutDate}.xlsx`,
        targetSheetName: 'REMP',
        templateBase64: base64,
        templateFilename: file.name,
        proceduresRows: remProcedures as unknown as Record<string, unknown>[],
      });
      setRemStatusMsg({
        tone: 'success',
        text: `Plantilla "${file.name}" rellenada en sus coordenadas exactas (hoja REMP, filas 12–96, cols C–AG) preservando encabezados y formato (op. ${res.operationId?.slice(0, 10) || 'OK'}).`,
      });
    } catch (err: unknown) {
      setRemStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'No fue posible inyectar datos en la plantilla REMP.',
      });
    } finally {
      setRemBusy(false);
    }
  };

  const exportRemExcelSummary = async () => {
    const isRemA = remSeries === 'REM-A';
    await pscvApi.downloadServerXlsx({
      filename: `reporte_${remSeries}_${remCutDate}.xlsx`,
      sheetName: isRemA ? 'REM_Serie_A' : 'REM_Resumen',
      moduleName: 'Reportes REM',
      exportType: `XLSX_${remSeries}`,
      rows: isRemA
        ? filteredRemARows.map((r) => ({
            Seccion: r.sectionLabel,
            Codigo: r.remCode,
            Prestacion_Glosa: r.label,
            Total_Atenciones: r.totalCount,
            Pacientes_Unicos: r.uniquePatients.length,
            Hombres: r.maleCount,
            Mujeres: r.femaleCount,
            Menor_65: r.ageUnder65Count,
            Mayor_Igual_65: r.age65PlusCount,
            Rural: r.ruralCount,
            Domicilio: r.domiciliaryCount,
            Origen_Detalle: r.detailNote,
          }))
        : remRows.map((r) => ({
            Codigo: r.code,
            Glosa: r.label,
            '15-64_H': r.age15_64_M.length,
            '15-64_M': r.age15_64_F.length,
            '65+_H': r.age65Plus_M.length,
            '65+_M': r.age65Plus_F.length,
            Total: r.total.length,
            Estado_Validacion: r.validationNote,
          })),
    });
  };

  const exportRemPdf = async () => {
    const isRempMatrixSeries = remSeries === 'REM-P-OFICIAL' || remSeries === 'REM-P-DASHBOARD';
    const recordCount = isRempMatrixSeries
      ? rempMatrix?.rows.length ?? 0
      : remSeries === 'REM-A'
      ? filteredRemARows.length
      : remRows.length;
    try {
      await pscvApi.logExport({
        exportType: `PDF_${remSeries}`,
        recordCount,
        moduleName: 'Reportes REM',
      });
    } catch (err: unknown) {
      setRemStatusMsg({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Exportación PDF bloqueada: no se pudo registrar la auditoría en servidor.',
      });
      return;
    }

    const doc = new jsPDF({ orientation: isRempMatrixSeries || remSeries === 'REM-A' ? 'landscape' : 'portrait' });
    doc.setFontSize(12);
    doc.text(`PSCV Intelligence PRO — Reporte ${remSeries} (Corte ${remCutDate})`, 14, 15);
    doc.setFontSize(8.5);
    doc.text(
      remSeries === 'REM-A'
        ? `Prestaciones y atenciones consolidadas de las 4 importaciones SISMAULE (ventana <= 365d al ${remCutDate})`
        : `Población activa evaluada: ${rempMatrix?.activePatientsEvaluated ?? activePatients.length} · Motor compatible con actualizarREMPBatch23 (filas 12–96 / cols C–AG)`,
      14,
      21
    );
    if (isRempMatrixSeries && rempMatrix) {
      autoTable(doc, {
        startY: 26,
        head: [['Fila', 'Glosa REM-P', 'Total (C)', 'H (D)', 'M (E)', 'Criterio aplicado']],
        body: rempMatrix.rows.map((r) => [
          `Fila ${r.excelRow}`,
          r.label,
          r.totals[0],
          r.totals[1],
          r.totals[2],
          r.ruleSummary,
        ]),
        styles: { fontSize: 6.5 },
      });
    } else if (remSeries === 'REM-A') {
      autoTable(doc, {
        startY: 26,
        head: [['Sección', 'Cód.', 'Prestación / Actividad', 'Total', 'Únicos', 'H', 'M', '<65', '65+', 'Rural', 'Domic.']],
        body: filteredRemARows.map((r) => [
          r.sectionLabel,
          r.remCode,
          r.label,
          r.totalCount,
          r.uniquePatients.length,
          r.maleCount,
          r.femaleCount,
          r.ageUnder65Count,
          r.age65PlusCount,
          r.ruralCount,
          r.domiciliaryCount,
        ]),
        styles: { fontSize: 7 },
      });
    } else {
      autoTable(doc, {
        startY: 26,
        head: [['Código', 'Glosa', '15-64 H', '15-64 M', '65+ H', '65+ M', 'Total', 'Validación']],
        body: remRows.map((r) => [
          r.code,
          r.label,
          r.age15_64_M.length,
          r.age15_64_F.length,
          r.age65Plus_M.length,
          r.age65Plus_F.length,
          r.total.length,
          r.validationNote,
        ]),
        styles: { fontSize: 7 },
      });
    }
    doc.save(`reporte_${remSeries}_${remCutDate}.pdf`);
  };

  const exportRemMethodologyPdf = async () => {
    const matrixForDoc =
      rempMatrix ?? computeRempOfficialMatrix(patients, remCutDate, remProcedures);
    if (roleDef.canExportNominal) {
      try {
        await pscvApi.logExport({
          exportType: 'PDF_REMP_BASES_CALCULO',
          recordCount: matrixForDoc.rows.length,
          moduleName: 'Reportes REM',
        });
      } catch {
        // Documento metodológico sin datos nominales: no bloquear si el rol no audita exportación nominal
      }
    }
    generateRempMethodologyPdf({
      matrix: matrixForDoc,
      cutDate: remCutDate,
      remYear,
    });
    setRemStatusMsg({
      tone: 'success',
      text: `PDF metodológico de Bases de Cálculo REM-P4 (Manual 2026 v1.1 · corte ${remCutDate}) descargado correctamente.`,
    });
  };

  const renderSummaryCellButton = (row: REMRow, label: string, list: Patient[]) => (
    <button
      type="button"
      onClick={() => setRemDrilldown({ title: `${row.code} · ${label} (${list.length} pacientes)`, list })}
      className="w-full py-1.5 px-2 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 font-mono font-semibold text-rose-800 dark:text-rose-300 tabular-nums"
    >
      {list.length}
    </button>
  );

  const renderMatrixCell = (row: RempMatrixRow, label: string, count: number, list: Patient[], highlight = false) => {
    const canDrill = list.length > 0;
    return (
      <button
        type="button"
        disabled={!canDrill}
        onClick={() => {
          if (canDrill) {
            setRemDrilldown({
              title: `Fila ${row.excelRow} · ${row.label} — ${label} (${list.length} pacientes)`,
              list,
            });
          }
        }}
        className={`w-full py-1 px-1.5 rounded font-mono tabular-nums text-[11px] transition-colors ${
          count === 0
            ? 'text-slate-300 dark:text-slate-700 cursor-default'
            : highlight
            ? 'font-bold text-rose-800 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50'
            : canDrill
            ? 'font-semibold text-slate-800 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            : 'font-semibold text-amber-700 dark:text-amber-300 cursor-default'
        }`}
        title={canDrill ? `Ver nómina de respaldo (${list.length})` : row.sourceKind === 'PROCEDIMIENTOS' ? 'Conteo proveniente de hoja PROCEDIMIENTOS' : undefined}
      >
        {count}
      </button>
    );
  };

  const canGenerateRemp = roleDef.canExportNominal || roleDef.canCloseREM;

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<FileSpreadsheet className="w-5 h-5" />}
        title="Motor de Reportes Estadísticos REM-P"
        description="Coordenadas oficiales Filas 12–96 · Cols C–AG · Haga clic en cualquier celda para ver su nómina de respaldo o inyecte en su plantilla REMP.xlsx"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setRemSeries((prev) => (prev === 'REM-P-DASHBOARD' ? 'REM-P-OFICIAL' : 'REM-P-DASHBOARD'))
              }
              className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                remSeries === 'REM-P-DASHBOARD'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 hover:opacity-90'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
              {remSeries === 'REM-P-DASHBOARD' ? (
                <>
                  <Table2 className="w-3.5 h-3.5" /> Ver Matriz REM-P (12–96)
                </>
              ) : (
                <>
                  <LayoutDashboard className="w-3.5 h-3.5" /> Dashboard REM-P
                </>
              )}
            </button>
            {canGenerateRemp && (remSeries === 'REM-P-OFICIAL' || remSeries === 'REM-P-DASHBOARD') && (
              <>
                <button
                  type="button"
                  disabled={remBusy}
                  onClick={handleExportRempStandalone}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> Descargar REMP (.xlsx)
                </button>
                <label className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Rellenar Plantilla REMP.xlsx</span>
                  <input
                    type="file"
                    accept=".xlsx"
                    disabled={remBusy}
                    onChange={handleInjectRempTemplate}
                    className="hidden"
                  />
                </label>
              </>
            )}
            {roleDef.canExportNominal && remSeries !== 'REM-P-OFICIAL' && remSeries !== 'REM-P-DASHBOARD' && (
              <button
                type="button"
                onClick={exportRemExcelSummary}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel Resumen
              </button>
            )}
            <button
              type="button"
              onClick={exportRemMethodologyPdf}
              title="Descargar documento técnico PDF con las bases de cálculo fila por fila del REM-P4 según los documentos SISMAULE importados"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" /> Bases de Cálculo (PDF)
            </button>
            {roleDef.canExportNominal && (
              <button
                type="button"
                onClick={exportRemPdf}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" /> PDF
              </button>
            )}
            {roleDef.canCloseREM && (
              <button
                type="button"
                onClick={async () => {
                  const res = await pscvApi.createRemSnapshot({
                    institutionId,
                    year: remYear,
                    cutDate: remCutDate,
                    series: remSeries === 'REM-A' ? 'REM-A' : 'REM-P',
                    status: 'Validado',
                    notes: rempMatrix
                      ? `Corte REM-P validado (${rempMatrix.activePatientsEvaluated} activos · F33=${rempMatrix.auditHighlights.row33UniqueHighRiskLdlUnder70}, F78=${rempMatrix.auditHighlights.row78HtaSevereBp160_100})`
                      : `Corte ${remSeries} validado (${activePatients.length} activos al ${remCutDate})`,
                  });
                  onRemSnapshotCreated(res.snapshot);
                  setRemStatusMsg({
                    tone: 'success',
                    text: `Corte ${res.snapshot.series} al ${remCutDate} guardado en historial.`,
                  });
                }}
                className="h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Guardar Corte Validado
              </button>
            )}
          </div>
        }
      />

      {remSeries === 'REM-P-OFICIAL' && rempMatrix && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <SummaryStatCard
            label="F12 · Personas PSCV"
            value={rempMatrix.activePatientsEvaluated}
            subtext="Base activa evaluada"
            tone="indigo"
            icon={<Users className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="F33 · RCV Alto LDL <70"
            value={rempMatrix.auditHighlights.row33UniqueHighRiskLdlUnder70}
            subtext="Únicos deduplicados"
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="F34 · Antiagregantes"
            value={rempMatrix.auditHighlights.row34UniqueAasNoIamAcvNephroOrPad}
            subtext="Otras ECV sin IAM/ACV"
            tone="sky"
            icon={<Activity className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="F35 · ECV Estatina"
            value={rempMatrix.auditHighlights.row35UniqueStatinNoIamAcvNephroOrPad}
            subtext="Otras ECV sin IAM/ACV"
            tone="amber"
            icon={<HeartPulse className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="F78 · HTA ≥ 160/100"
            value={rempMatrix.auditHighlights.row78HtaSevereBp160_100}
            subtext="Descomp. severa HTA"
            tone="rose"
            icon={<Activity className="w-4 h-4" />}
          />
        </div>
      )}

      {remStatusMsg && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
            remStatusMsg.tone === 'success'
              ? 'bg-indigo-50 border-indigo-200 text-indigo-900 dark:bg-indigo-950/30 dark:border-indigo-900 dark:text-indigo-200'
              : remStatusMsg.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-200'
              : 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-950/30 dark:border-sky-900 dark:text-sky-200'
          }`}
        >
          <span>{remStatusMsg.text}</span>
          <button type="button" onClick={() => setRemStatusMsg(null)} className="text-[11px] underline ml-3">
            Cerrar
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          value={remSeries}
          onChange={(v) =>
            setRemSeries(v as 'REM-P-DASHBOARD' | 'REM-P-OFICIAL' | 'REM-P-RESUMEN' | 'REM-A')
          }
          items={[
            {
              id: 'REM-P-OFICIAL',
              label: 'REM-P Matriz Oficial (12–96)',
              count: remSeries === 'REM-P-OFICIAL' ? rempMatrix?.rows.length : undefined,
            },
            {
              id: 'REM-P-DASHBOARD',
              label: 'Dashboard REM-P',
            },
            {
              id: 'REM-P-RESUMEN',
              label: 'REM-P4 Resumen 15–64 / 65+',
              count: remSeries === 'REM-P-RESUMEN' ? remRows.length : undefined,
            },
            {
              id: 'REM-A',
              label: 'REM Serie A (Prestaciones)',
              count: remSeries === 'REM-A' ? remARows.length : undefined,
            },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="number"
            value={remYear}
            onChange={(e) => setRemYear(Number(e.target.value))}
            className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
            aria-label="Año REM"
          />
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <span className="text-slate-500 text-[11px]">Corte (≤365d):</span>
            <input
              type="date"
              value={remCutDate}
              onChange={(e) => setRemCutDate(e.target.value)}
              className="bg-transparent font-mono focus:outline-none"
            />
          </div>
          {remSeries === 'REM-P-OFICIAL' && rempMatrix && (
            <>
              <select
                value={remSection}
                onChange={(e) => setRemSection(e.target.value as 'ALL' | RempSectionId)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="ALL">Todo REM P4 ({rempMatrix.rows.length} filas)</option>
                <option value="SECCION_A">SECCIÓN A: PSCV (Filas 12–23)</option>
                <option value="SECCION_B">SECCIÓN B: Compensación (Filas 28–42)</option>
                <option value="DIABETES">Diabetes en PSCV (Filas 48–73)</option>
                <option value="HIPERTENSION">Hipertensión en PSCV (Filas 75–80)</option>
                <option value="TODAS_PSCV">Todas PSCV y ERC (Filas 82–96)</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={remSearch}
                  onChange={(e) => setRemSearch(e.target.value)}
                  placeholder="Filtrar fila (ej: 33, 67, LDL)..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-52 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>

              <button
                type="button"
                onClick={() => setRemMatrixExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
              >
                <Table2 className="w-3.5 h-3.5" />
                {remMatrixExpanded ? 'Solo Totales (C–E)' : 'Expandir F–AG'}
              </button>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer text-slate-700 dark:text-slate-300">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {remProceduresFile
                    ? `PROCEDIMIENTOS: ${remProcedures.length}`
                    : rempMatrix.autoProceduresFromEnfermeriaCount > 0
                    ? `Enfermería F65–67: ${rempMatrix.autoProceduresFromEnfermeriaCount} auto`
                    : 'PROCEDIMIENTOS (F65–67)'}
                </span>
                <input type="file" accept=".xlsx,.csv" onChange={handleUploadProceduresSheet} className="hidden" />
              </label>
            </>
          )}
          {remSeries === 'REM-A' && (
            <>
              <select
                value={remASection}
                onChange={(e) => setRemASection(e.target.value as 'ALL' | RemASectionId)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="ALL">Todas las secciones ({remARows.length})</option>
                <option value="TARJETERO">Tarjetero Cardiovascular (A01/A03)</option>
                <option value="PIE_DIABETICO">Pie Diabético (A05 / 283)</option>
                <option value="PODOLOGIA">Podología (A21 / 39028)</option>
                <option value="ENFERMERIA">Enfermería y ECG (A04/A26 / 38320)</option>
                <option value="EQUIDAD">Equidad y Previsión</option>
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={remSearch}
                  onChange={(e) => setRemSearch(e.target.value)}
                  placeholder="Filtrar prestación (ECG, Podología)..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 w-52 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
            </>
          )}
        </div>
      </div>

      {remSeries === 'REM-P-DASHBOARD' && rempMatrix ? (
        <RempDashboardView
          matrix={rempMatrix}
          cutDate={remCutDate}
          remYear={remYear}
          targets={targets}
          institutionId={institutionId}
          canExportXlsx={canGenerateRemp}
          busy={remBusy}
          onOpenDrilldown={(title, list) => setRemDrilldown({ title, list })}
          onOpenMatrixSection={(sec, query) => {
            setRemSection(sec);
            setRemSearch(query ?? '');
            setRemSeries('REM-P-OFICIAL');
          }}
          onExportXlsx={handleExportRempStandalone}
          onExportMethodologyPdf={exportRemMethodologyPdf}
        />
      ) : remSeries === 'REM-P-OFICIAL' && rempMatrix ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs">
            <Surface className="p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Reglas de Consistencia DEIS (Manual REM-P 2026 v1.1)
                </span>
                <span
                  className={`font-mono text-[10px] px-2 py-0.5 rounded font-semibold ${
                    rempMatrix.consistencyChecks.every((c) => c.passed)
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {rempMatrix.consistencyChecks.filter((c) => c.passed).length}/{rempMatrix.consistencyChecks.length} OK
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {rempMatrix.consistencyChecks.map((chk) => (
                  <div
                    key={chk.id}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] ${
                      chk.passed
                        ? 'border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
                        : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                    }`}
                    title={chk.detail}
                  >
                    <div className="font-semibold flex items-center justify-between gap-1">
                      <span>{chk.ruleCode}</span>
                      <span className="font-mono text-[10px]">{chk.passed ? 'OK' : 'REVISAR'}</span>
                    </div>
                    <div className="text-[10px] opacity-85 truncate">{chk.detail}</div>
                  </div>
                ))}
              </div>
            </Surface>

            <Surface className="p-3 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Auditoría Normativa 2026 ({rempMatrix.warnings.length} aviso{rempMatrix.warnings.length === 1 ? '' : 's'})
              </div>
              {rempMatrix.warnings.length === 0 ? (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Sin observaciones normativas ni exclusiones de abandono o DM1 al corte {remCutDate}.
                </div>
              ) : (
                <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300 max-h-24 overflow-y-auto pr-1">
                  {rempMatrix.warnings.map((w, idx) => (
                    <li key={idx} className="leading-snug">
                      • {w}
                    </li>
                  ))}
                </ul>
              )}
            </Surface>
          </div>

          <Surface className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wide text-slate-500 bg-slate-100/90 dark:bg-slate-950">
                  <th rowSpan={2} className="py-2 px-2 sticky left-0 z-20 bg-slate-100 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 w-14 text-center">
                    Fila
                  </th>
                  <th rowSpan={2} className="py-2 px-2.5 sticky left-14 z-20 bg-slate-100 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 min-w-[210px] max-w-[240px]">
                    Concepto / Agrupación (Col A)
                  </th>
                  <th rowSpan={2} className="py-2 px-2.5 border-r border-slate-200 dark:border-slate-800 min-w-[260px]">
                    Variable / Subconcepto REM P4 (Col B)
                  </th>
                  <th colSpan={3} className="py-1.5 px-2 text-center border-r border-slate-200 dark:border-slate-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200">
                    TOTAL (Cols C–E)
                  </th>
                  <th colSpan={2} className="py-1.5 px-1.5 text-center border-r border-slate-200 dark:border-slate-800 bg-sky-50/70 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200 whitespace-nowrap">
                    P. Originarios
                  </th>
                  <th colSpan={2} className="py-1.5 px-1.5 text-center border-r border-slate-200 dark:border-slate-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200 whitespace-nowrap">
                    Migrantes
                  </th>
                  {remMatrixExpanded &&
                    REMP_AGE_RANGES.map((band) => (
                      <th
                        key={band.key}
                        colSpan={2}
                        className="py-1.5 px-1 text-center border-r border-slate-200 dark:border-slate-800 whitespace-nowrap"
                      >
                        {band.label}
                      </th>
                    ))}
                </tr>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 bg-slate-50 dark:bg-slate-900">
                  <th className="py-1 px-1.5 text-center font-mono bg-rose-50/40 dark:bg-rose-950/20 whitespace-nowrap">Ambos (C)</th>
                  <th className="py-1 px-1.5 text-center font-mono whitespace-nowrap">H (D)</th>
                  <th className="py-1 px-1.5 text-center font-mono border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">M (E)</th>
                  <th className="py-1 px-1 text-center font-mono text-[10px] bg-sky-50/30 dark:bg-sky-950/15">H</th>
                  <th className="py-1 px-1 text-center font-mono text-[10px] bg-sky-50/30 dark:bg-sky-950/15 border-r border-slate-200 dark:border-slate-800">M</th>
                  <th className="py-1 px-1 text-center font-mono text-[10px] bg-indigo-50/30 dark:bg-indigo-950/15">H</th>
                  <th className="py-1 px-1 text-center font-mono text-[10px] bg-indigo-50/30 dark:bg-indigo-950/15 border-r border-slate-200 dark:border-slate-800">M</th>
                  {remMatrixExpanded &&
                    REMP_AGE_RANGES.map((band) => (
                      <React.Fragment key={`${band.key}-sex`}>
                        <th className="py-1 px-1 text-center font-mono text-[10px]">H</th>
                        <th className="py-1 px-1 text-center font-mono text-[10px] border-r border-slate-200 dark:border-slate-800">M</th>
                      </React.Fragment>
                    ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(() => {
                  const totalColSpan = 10 + (remMatrixExpanded ? REMP_AGE_RANGES.length * 2 : 0);
                  const elements: React.ReactNode[] = [];
                  let prevSection: string | null = null;

                  for (let i = 0; i < filteredRempRows.length; i++) {
                    const r = filteredRempRows[i];
                    if (r.sectionTitle !== prevSection) {
                      prevSection = r.sectionTitle;
                      elements.push(
                        <tr
                          key={`sec-${r.section}-${r.excelRow}`}
                          className="bg-slate-200/80 dark:bg-slate-800/90 border-y border-slate-300 dark:border-slate-700"
                        >
                          <td
                            colSpan={totalColSpan}
                            className="py-1.5 px-3 text-[11px] font-bold tracking-wide text-slate-900 dark:text-slate-100 sticky left-0"
                          >
                            {r.sectionTitle}
                          </td>
                        </tr>
                      );
                    }

                    // Calculate vertical grouping for Col A (exact DEIS rowSpan look)
                    const prevRow = i > 0 ? filteredRempRows[i - 1] : null;
                    const sameGroupAsPrev =
                      Boolean(r.groupLabel) &&
                      prevRow !== null &&
                      prevRow.section === r.section &&
                      prevRow.groupLabel === r.groupLabel;

                    let groupRowSpan = 1;
                    if (r.groupLabel && !sameGroupAsPrev) {
                      for (let j = i + 1; j < filteredRempRows.length; j++) {
                        if (
                          filteredRempRows[j].section === r.section &&
                          filteredRempRows[j].groupLabel === r.groupLabel
                        ) {
                          groupRowSpan++;
                        } else {
                          break;
                        }
                      }
                    }

                    const isTotalRow = r.excelRow === 12 || r.excelRow === 96;
                    const isPinkAudit = Boolean(r.isAuditHighlighted);

                    elements.push(
                      <tr
                        key={r.code}
                        className={
                          isTotalRow
                            ? 'bg-rose-50/50 dark:bg-rose-950/20 font-semibold'
                            : isPinkAudit
                            ? 'bg-rose-50/60 dark:bg-rose-950/20'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                        }
                      >
                        <td className="py-1.5 px-2 font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center sticky left-0 z-10 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                          {r.isSupplemental2026Row ? '73b' : r.excelRow}
                        </td>
                        {r.groupLabel ? (
                          !sameGroupAsPrev ? (
                            <td
                              rowSpan={groupRowSpan}
                              className="py-1.5 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 sticky left-14 z-10 bg-slate-50/90 dark:bg-slate-900/90 border-r border-slate-200 dark:border-slate-800 align-middle leading-snug"
                            >
                              {r.groupLabel}
                            </td>
                          ) : null
                        ) : (
                          <td className="py-1.5 px-2.5 text-[11px] text-slate-400 dark:text-slate-500 sticky left-14 z-10 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 italic">
                            —
                          </td>
                        )}
                        <td className="py-1.5 px-2.5 border-r border-slate-200 dark:border-slate-800">
                          <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                            <span>{r.label}</span>
                            {r.deduplicatedByPerson && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-200 font-mono">
                                ÚNICOS
                              </span>
                            )}
                            {r.sourceKind === 'PROCEDIMIENTOS' && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-mono">
                                PROC
                              </span>
                            )}
                            {r.isSupplemental2026Row && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-mono">
                                2026
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">{r.ruleSummary}</div>
                        </td>
                        <td className="py-1 px-1 text-center">
                          {renderMatrixCell(r, 'Ambos sexos (Col C)', r.totals[0], r.totalPatients, true)}
                        </td>
                        <td className="py-1 px-1 text-center">
                          {renderMatrixCell(r, 'Hombres (Col D)', r.totals[1], r.malePatients)}
                        </td>
                        <td className="py-1 px-1 text-center border-r border-slate-200 dark:border-slate-800">
                          {renderMatrixCell(r, 'Mujeres (Col E)', r.totals[2], r.femalePatients)}
                        </td>
                        <td className="py-1 px-0.5 text-center bg-sky-50/20 dark:bg-sky-950/10">
                          {renderMatrixCell(r, 'Pueblos Originarios Hombres', r.indigenous[0], r.indigenousPatients[0])}
                        </td>
                        <td className="py-1 px-0.5 text-center bg-sky-50/20 dark:bg-sky-950/10 border-r border-slate-200 dark:border-slate-800">
                          {renderMatrixCell(r, 'Pueblos Originarios Mujeres', r.indigenous[1], r.indigenousPatients[1])}
                        </td>
                        <td className="py-1 px-0.5 text-center bg-indigo-50/20 dark:bg-indigo-950/10">
                          {renderMatrixCell(r, 'Migrantes Hombres', r.migrants[0], r.migrantsPatients[0])}
                        </td>
                        <td className="py-1 px-0.5 text-center bg-indigo-50/20 dark:bg-indigo-950/10 border-r border-slate-200 dark:border-slate-800">
                          {renderMatrixCell(r, 'Migrantes Mujeres', r.migrants[1], r.migrantsPatients[1])}
                        </td>
                        {remMatrixExpanded &&
                          REMP_AGE_RANGES.map((band, bandIdx) => {
                            const idxM = bandIdx * 2;
                            const idxF = bandIdx * 2 + 1;
                            return (
                              <React.Fragment key={`${r.code}-${band.key}`}>
                                <td className="py-1 px-0.5 text-center">
                                  {renderMatrixCell(
                                    r,
                                    `${band.label} Hombres`,
                                    r.matrix[idxM],
                                    r.matrixPatients[idxM]
                                  )}
                                </td>
                                <td className="py-1 px-0.5 text-center border-r border-slate-100 dark:border-slate-800/80">
                                  {renderMatrixCell(
                                    r,
                                    `${band.label} Mujeres`,
                                    r.matrix[idxF],
                                    r.matrixPatients[idxF]
                                  )}
                                </td>
                              </React.Fragment>
                            );
                          })}
                      </tr>
                    );
                  }
                  return elements;
                })()}
              </tbody>
            </table>
            <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span className="font-mono text-slate-400 mr-2">Fila 97</span>
              {rempMatrix.footnoteRow97}
            </div>
          </Surface>

          <Surface className="p-3.5 text-xs space-y-1.5 bg-slate-50/70 dark:bg-slate-900/40">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Notas de trazabilidad y compatibilidad exacta con plantilla REM P4 DEIS
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
              <li>
                <strong>Inyección directa en tu archivo oficial:</strong> al usar <em>"Rellenar mi Plantilla REMP.xlsx"</em>, el servidor escribe únicamente los números en las filas oficiales <code>12–23</code>, <code>28–42</code>, <code>48–73</code>, <code>75–80</code> y <code>82–96</code> (columnas <code>C:AG</code>) sin tocar encabezados, fila 46 (<code>VARIABLES</code>) ni celdas combinadas. Si tu libro incluye la hoja <code>PROCEDIMIENTOS</code>, el servidor la lee automáticamente para las filas 65–67.
              </li>
              <li>
                <strong>Doble fuente de datos:</strong> cada fila lee tanto los registros clínicos estructurados de PSCV Intelligence PRO como todas las columnas originales importadas desde tu Tarjetero Cardiovascular y evaluaciones de Pie Diabético.
              </li>
              {rempMatrix.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </Surface>
        </>
      ) : remSeries === 'REM-A' ? (
        <Surface className="overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/70 dark:bg-slate-950/60">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                REM Serie A — Producción Asistencial Consolidada de las 4 Importaciones SISMAULE
              </div>
              <div className="text-[11px] text-slate-500">
                Conteo real de atenciones/prestaciones en ventana móvil &le; 365 días al {remCutDate}. Haga clic en cualquier total para ver la nómina nominal de respaldo.
              </div>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {filteredRemARows.length} prestaciones
            </span>
          </div>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 dark:bg-slate-950">
                <th className="py-2.5 px-3 font-semibold">Código</th>
                <th className="py-2.5 px-3 font-semibold">Prestación / Actividad REM Serie A</th>
                <th className="py-2.5 px-2 text-center font-semibold">Atenciones</th>
                <th className="py-2.5 px-2 text-center font-semibold">Únicos</th>
                <th className="py-2.5 px-2 text-center font-semibold">H</th>
                <th className="py-2.5 px-2 text-center font-semibold">M</th>
                <th className="py-2.5 px-2 text-center font-semibold">&lt;65a</th>
                <th className="py-2.5 px-2 text-center font-semibold">65+a</th>
                <th className="py-2.5 px-2 text-center font-semibold">Rural</th>
                <th className="py-2.5 px-2 text-center font-semibold">Domic.</th>
                <th className="py-2.5 px-3 font-semibold">Fuente / Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(() => {
                const els: React.ReactNode[] = [];
                let lastSection: string | null = null;
                for (const r of filteredRemARows as RemARow[]) {
                  if (r.sectionLabel !== lastSection) {
                    lastSection = r.sectionLabel;
                    els.push(
                      <tr key={`rema-sec-${r.section}`} className="bg-slate-100/90 dark:bg-slate-900/80 border-y border-slate-200 dark:border-slate-800">
                        <td colSpan={11} className="py-1.5 px-3 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                          {r.sectionLabel}
                        </td>
                      </tr>
                    );
                  }
                  const canDrill = r.uniquePatients.length > 0;
                  els.push(
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{r.remCode}</td>
                      <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">{r.label}</td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          disabled={!canDrill}
                          onClick={() =>
                            canDrill &&
                            setRemDrilldown({
                              title: `${r.remCode} · ${r.label} (${r.totalCount} eventos / ${r.uniquePatients.length} pacientes)`,
                              list: r.uniquePatients,
                            })
                          }
                          className={`px-2 py-1 rounded font-mono font-bold tabular-nums ${
                            r.totalCount > 0
                              ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
                              : 'text-slate-300 dark:text-slate-700 cursor-default'
                          }`}
                        >
                          {r.totalCount}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {r.uniquePatients.length}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {r.maleCount}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {r.femaleCount}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {r.ageUnder65Count}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {r.age65PlusCount}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {r.ruralCount}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {r.domiciliaryCount}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-500">{r.detailNote}</td>
                    </tr>
                  );
                }
                return els;
              })()}
            </tbody>
          </table>
        </Surface>
      ) : (
        <Surface className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-950">
                <th className="py-2.5 px-3">Código</th>
                <th className="py-2.5 px-3">Sección / Glosa REM</th>
                <th className="py-2.5 px-2 text-center">15–64 H</th>
                <th className="py-2.5 px-2 text-center">15–64 M</th>
                <th className="py-2.5 px-2 text-center">65+ H</th>
                <th className="py-2.5 px-2 text-center">65+ M</th>
                <th className="py-2.5 px-2 text-center">Total</th>
                <th className="py-2.5 px-3">Estado Validación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {remRows.map((r) => (
                <tr key={r.code}>
                  <td className="py-2 px-3 font-mono text-slate-500">{r.code}</td>
                  <td className="py-2 px-3 font-medium">{r.label}</td>
                  <td className="py-1 px-1 text-center">{renderSummaryCellButton(r, '15–64 Hombres', r.age15_64_M)}</td>
                  <td className="py-1 px-1 text-center">{renderSummaryCellButton(r, '15–64 Mujeres', r.age15_64_F)}</td>
                  <td className="py-1 px-1 text-center">{renderSummaryCellButton(r, '65+ Hombres', r.age65Plus_M)}</td>
                  <td className="py-1 px-1 text-center">{renderSummaryCellButton(r, '65+ Mujeres', r.age65Plus_F)}</td>
                  <td className="py-1 px-1 text-center">{renderSummaryCellButton(r, 'Total', r.total)}</td>
                  <td className="py-2 px-3 text-[11px] text-slate-500">{r.validationNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      )}

      <Surface className="p-4 text-xs">
        <h3 className="text-sm font-semibold mb-2">Historial de Cortes REM</h3>
        <div className="space-y-1.5">
          {remSnapshots.map((s) => (
            <div key={s.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span>
                <strong>{s.series}</strong> · Corte {s.cutDate} · {s.version} ({s.validatedBy || 'Sin validador'})
                {s.notes ? <span className="text-slate-500 ml-1">— {s.notes}</span> : null}
              </span>
              <StatusIndicator tone={s.status === 'Validado' || s.status === 'Cerrado' ? 'success' : 'warning'} label={s.status} />
            </div>
          ))}
        </div>
      </Surface>

      <SideDrawer
        open={Boolean(remDrilldown)}
        onClose={() => setRemDrilldown(null)}
        title="Nómina de Respaldo Celda REM"
        subtitle={remDrilldown?.title}
      >
        {remDrilldown && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {remDrilldown.list.length} paciente{remDrilldown.list.length === 1 ? '' : 's'} · Corte {remCutDate}
              </div>
              {roleDef.canExportNominal && roleDef.canViewClinicalDetail ? (
                remDrilldown.list.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={remDrilldownBusy !== null}
                      onClick={async () => {
                        setRemDrilldownBusy('xlsx');
                        setRemDrilldownFeedback(null);
                        try {
                          const slug = remDrilldown.title
                            .replace(/\(\d+(?:\s+pacientes?)?\)\s*$/i, '')
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '')
                            .replace(/[^a-zA-Z0-9]+/g, '_')
                            .replace(/^_+|_+$/g, '')
                            .slice(0, 64);
                          const res = await pscvApi.downloadServerPatientsXlsx({
                            institutionId,
                            cutDate: remCutDate,
                            filename: `nomina_rem_${slug || 'respaldo'}_${remCutDate}.xlsx`,
                            patientIds: remDrilldown.list.map((p) => p.id),
                          });
                          setRemDrilldownFeedback({
                            tone: 'success',
                            text: `Nómina Excel descargada (${remDrilldown.list.length} pacientes · op. ${res.operationId?.slice(0, 10) || 'OK'}).`,
                          });
                        } catch (err: unknown) {
                          setRemDrilldownFeedback({
                            tone: 'error',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'No fue posible descargar la nómina Excel.',
                          });
                        } finally {
                          setRemDrilldownBusy(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 font-medium transition-colors whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      {remDrilldownBusy === 'xlsx' ? 'Generando...' : 'Excel (.xlsx)'}
                    </button>
                    <button
                      type="button"
                      disabled={remDrilldownBusy !== null}
                      onClick={async () => {
                        setRemDrilldownBusy('pdf');
                        setRemDrilldownFeedback(null);
                        try {
                          await pscvApi.logExport({
                            exportType: 'PDF_NOMINA_REM',
                            recordCount: remDrilldown.list.length,
                            moduleName: 'Reportes REM',
                          });
                          const slug = remDrilldown.title
                            .replace(/\(\d+(?:\s+pacientes?)?\)\s*$/i, '')
                            .normalize('NFD')
                            .replace(/[\u0300-\u036f]/g, '')
                            .replace(/[^a-zA-Z0-9]+/g, '_')
                            .replace(/^_+|_+$/g, '')
                            .slice(0, 64);
                          const doc = new jsPDF({ orientation: 'landscape' });
                          doc.setFontSize(12);
                          doc.text('PSCV Intelligence PRO — Nómina de Respaldo REM', 14, 15);
                          doc.setFontSize(8.5);
                          doc.text(`${remDrilldown.title} · Corte ${remCutDate}`, 14, 21);
                          autoTable(doc, {
                            startY: 26,
                            head: [
                              [
                                '#',
                                'Paciente',
                                'RUT',
                                'Edad',
                                'Sexo',
                                'Sector',
                                'Riesgo CV',
                                'HTA',
                                'DM2',
                                'LDL',
                                'ERC',
                                'Últ. Control',
                              ],
                            ],
                            body: remDrilldown.list.map((p, idx) => [
                              idx + 1,
                              p.fullName,
                              p.rutMasked,
                              `${p.age}a`,
                              p.sex === 'Femenino' ? 'F' : 'M',
                              p.sectorName,
                              p.cvRisk.recordedRisk,
                              p.htaCompensated,
                              p.dm2Compensated,
                              p.ldlCompensated,
                              `${p.renal.gStage}/${p.renal.aStage}`,
                              p.lastContactAt ? p.lastContactAt.slice(0, 10) : 'Sin control',
                            ]),
                            styles: { fontSize: 7 },
                          });
                          doc.save(`nomina_rem_${slug || 'respaldo'}_${remCutDate}.pdf`);
                          setRemDrilldownFeedback({
                            tone: 'success',
                            text: `Nómina PDF descargada (${remDrilldown.list.length} pacientes).`,
                          });
                        } catch (err: unknown) {
                          setRemDrilldownFeedback({
                            tone: 'error',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'No fue posible descargar la nómina PDF.',
                          });
                        } finally {
                          setRemDrilldownBusy(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 font-medium transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {remDrilldownBusy === 'pdf' ? 'Generando...' : 'PDF'}
                    </button>
                  </div>
                )
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Descarga nominal restringida para este perfil.
                </span>
              )}
            </div>

            {remDrilldownFeedback && (
              <div
                className={`px-3 py-2 rounded-lg border text-[11px] ${
                  remDrilldownFeedback.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-200'
                    : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-200'
                }`}
              >
                {remDrilldownFeedback.text}
              </div>
            )}

            <div className="space-y-2">
              {remDrilldown.list.map((p) => (
                <div
                  key={p.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setRemDrilldown(null);
                        onOpenQuickPatient(p.id);
                      }}
                      className="font-medium text-rose-800 dark:text-rose-300 hover:underline text-left"
                    >
                      {p.fullName}
                    </button>
                    <div className="text-[11px] text-slate-500">
                      {p.rutMasked} · {p.age}a · {p.sectorName}
                    </div>
                  </div>
                  <span className="font-mono text-[11px]">{p.cvRisk.recordedRisk}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </SideDrawer>
    </div>
  );
}

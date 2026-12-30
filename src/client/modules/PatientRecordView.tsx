import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  FileCode2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  User,
  UserX,
} from 'lucide-react';
import { formatBirthDateDisplay, hasReliableBirthDate } from '../../shared/birthDate';
import {
  computeExamValidity,
  computeNonHdlCholesterol,
  evaluateNutritionalStatus,
  getIndividualClinicalTargets,
  getLatestLab,
  isPatientType1Diabetes,
} from '../../shared/rulesEngine';
import {
  AnalyteType,
  Appointment,
  CarePlan,
  CarePlanObjective,
  ClinicalNeed,
  FootAssessment,
  FootLesionMarker,
  Patient,
  RescueProcess,
  RetinalScreening,
  RoleDefinition,
} from '../../shared/types';
import { pscvApi } from '../api';
import { FootAnatomicalDiagram } from '../components/FootAnatomicalDiagram';
import { PatientCopilotTab } from '../components/PatientCopilotTab';
import { ProgramStatusModal } from '../components/ProgramStatusModal';
import { ChartTooltip, ModalDialog, StatusIndicator, Surface } from '../components/ui';

type PatientTabId =
  | 'resumen'
  | 'antecedentes'
  | 'evolucion'
  | 'registro'
  | 'tendencias'
  | 'rcv'
  | 'hta'
  | 'dm2'
  | 'dislipidemia'
  | 'renal'
  | 'examenes'
  | 'pie'
  | 'retinopatia'
  | 'tratamientos'
  | 'ecicep'
  | 'agenda'
  | 'derivaciones'
  | 'gestiones'
  | 'copilot';

type TabGroupId = 'general' | 'clinica' | 'cuidados';

const ANALYTE_DEFAULT_UNITS: Record<string, string> = {
  HbA1c: '%',
  Glicemia: 'mg/dL',
  LDL: 'mg/dL',
  NoHDL: 'mg/dL',
  ColesterolTotal: 'mg/dL',
  HDL: 'mg/dL',
  Trigliceridos: 'mg/dL',
  VFGe: 'mL/min/1.73m²',
  RAC: 'mg/g',
  Creatinina: 'mg/dL',
  Potasio: 'mEq/L',
  Albumina: 'g/dL',
  GlicemiaPostprandial: 'mg/dL',
};

export function PatientRecordView({
  patient,
  needs,
  appointments,
  rescues,
  roleDef,
  cutDate,
  onBack,
  onPatientUpdated,
  onRequestAppointment,
}: {
  patient: Patient;
  needs: ClinicalNeed[];
  appointments: Appointment[];
  rescues: RescueProcess[];
  roleDef: RoleDefinition;
  cutDate: string;
  onBack: () => void;
  onPatientUpdated: (updated?: Patient) => void;
  onRequestAppointment: (patient: Patient, need?: ClinicalNeed) => void;
}) {
  const [activeGroup, setActiveGroup] = useState<TabGroupId>('general');
  const [activeTab, setActiveTab] = useState<PatientTabId>('resumen');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [fhirJson, setFhirJson] = useState<string | null>(null);
  const [rawFilter, setRawFilter] = useState('');
  const [showEmptyCaptured, setShowEmptyCaptured] = useState(false);
  const [expandedEncounterId, setExpandedEncounterId] = useState<string | null>(null);
  const [showStatusModal, setShowStatusModal] = useState(false);

  const canViewClinical = roleDef.canViewClinicalDetail;
  const canManageProgramStatus = roleDef.canEditClinical || roleDef.canManageAppointments;
  const targets = useMemo(() => getIndividualClinicalTargets(patient), [patient]);

  // Quick clinical forms state
  const [vitalForm, setVitalForm] = useState({
    pas: 132,
    pad: 82,
    method: 'Estándar consulta',
    weightKg: patient.vitals[patient.vitals.length - 1]?.weightKg ?? 74,
    heightCm: patient.vitals[patient.vitals.length - 1]?.heightCm ?? 165,
    waistCm: patient.vitals[patient.vitals.length - 1]?.waistCm ?? 92,
    measuredAt: cutDate,
  });

  const [labForm, setLabForm] = useState({
    analyte: 'HbA1c' as AnalyteType,
    valueNumeric: 6.8,
    unit: '%',
    sampledAt: cutDate,
  });

  const [medForm, setMedForm] = useState({
    drugName: '',
    dose: '',
    frequency: 'Cada 24 horas',
    adherence: 'Alta',
    heartsStep: '',
  });

  const [selectedFindingType, setSelectedFindingType] =
    useState<FootLesionMarker['findingType']>('Hiperqueratosis');
  const [lesionNoteDraft, setLesionNoteDraft] = useState('');
  const [lesionDrafts, setLesionDrafts] = useState<FootLesionMarker[]>(patient.foot?.lesions ?? []);
  const [footForm, setFootForm] = useState<{
    riskCategory: FootAssessment['riskCategory'];
    monofilamentLeft: FootAssessment['monofilamentLeft'];
    monofilamentRight: FootAssessment['monofilamentRight'];
    pulsesStatus: FootAssessment['pulsesStatus'];
    skinStatus: FootAssessment['skinStatus'];
    deformities: string;
    ulcerHistory: boolean;
    amputationHistory: boolean;
    nextDueAt: string;
  }>({
    riskCategory: patient.foot?.riskCategory ?? 'Bajo',
    monofilamentLeft: patient.foot?.monofilamentLeft ?? 'Normal',
    monofilamentRight: patient.foot?.monofilamentRight ?? 'Normal',
    pulsesStatus: patient.foot?.pulsesStatus ?? 'Presentes bilaterales',
    skinStatus: patient.foot?.skinStatus ?? 'Íntegra',
    deformities: patient.foot?.deformities ?? 'Ninguna',
    ulcerHistory: patient.foot?.ulcerHistory ?? false,
    amputationHistory: patient.foot?.amputationHistory ?? false,
    nextDueAt: patient.foot?.nextDueAt ?? '',
  });

  const [retinalForm, setRetinalForm] = useState<{
    status: RetinalScreening['status'];
    examType: RetinalScreening['examType'];
    examDate: string;
    result: string;
    retinopathyGrade: string;
    provider: string;
    gesStatus: RetinalScreening['gesStatus'];
    nextDueAt: string;
  }>({
    status: patient.retinal?.status ?? 'Pendiente de indicación',
    examType: patient.retinal?.examType ?? 'Retinografía digital',
    examDate: patient.retinal?.examDate ?? '',
    result: patient.retinal?.result ?? 'Sin resultado informado',
    retinopathyGrade: patient.retinal?.retinopathyGrade ?? 'Sin retinopatía aparente',
    provider: patient.retinal?.provider ?? 'Unidad Atención Primaria Oftalmológica (UAPO)',
    gesStatus: patient.retinal?.gesStatus ?? 'En plazo',
    nextDueAt: patient.retinal?.nextDueAt ?? '',
  });

  const [ecicepStratumDraft, setEcicepStratumDraft] = useState(patient.ecicep.stratum);
  const [carePlanDraft, setCarePlanDraft] = useState<CarePlan | null>(patient.ecicep.carePlan);
  const [newObjective, setNewObjective] = useState({
    objectiveText: '',
    intervention: '',
    responsibleName: patient.ecicep.caseManagerName || patient.responsibleName,
    targetDate: cutDate,
  });

  const hasHTA = patient.diagnoses.some((d) => d.category === 'HTA' && d.isActive);
  const hasDM2 = patient.diagnoses.some((d) => d.category === 'DM2' && d.isActive);
  const hasDyslip =
    patient.diagnoses.some((d) => d.category === 'Dislipidemia' && d.isActive) ||
    patient.cvRisk.recordedRisk === 'Alto' ||
    patient.cvRisk.recordedRisk === 'Muy Alto';

  // Reset all draft states when switching patient or cutDate
  useEffect(() => {
    const lastV = patient.vitals[patient.vitals.length - 1];
    setVitalForm({
      pas: lastV?.pas ?? 132,
      pad: lastV?.pad ?? 82,
      method: 'Estándar consulta',
      weightKg: lastV?.weightKg ?? 74,
      heightCm: lastV?.heightCm ?? 165,
      waistCm: lastV?.waistCm ?? 92,
      measuredAt: cutDate,
    });
    setLabForm({
      analyte: 'HbA1c',
      valueNumeric: 6.8,
      unit: '%',
      sampledAt: cutDate,
    });
    setMedForm({
      drugName: '',
      dose: '',
      frequency: 'Cada 24 horas',
      adherence: 'Alta',
      heartsStep: '',
    });
    setLesionDrafts(patient.foot?.lesions ?? []);
    setFootForm({
      riskCategory: patient.foot?.riskCategory ?? 'Bajo',
      monofilamentLeft: patient.foot?.monofilamentLeft ?? 'Normal',
      monofilamentRight: patient.foot?.monofilamentRight ?? 'Normal',
      pulsesStatus: patient.foot?.pulsesStatus ?? 'Presentes bilaterales',
      skinStatus: patient.foot?.skinStatus ?? 'Íntegra',
      deformities: patient.foot?.deformities ?? 'Ninguna',
      ulcerHistory: patient.foot?.ulcerHistory ?? false,
      amputationHistory: patient.foot?.amputationHistory ?? false,
      nextDueAt: patient.foot?.nextDueAt ?? '',
    });
    setRetinalForm({
      status: patient.retinal?.status ?? 'Pendiente de indicación',
      examType: patient.retinal?.examType ?? 'Retinografía digital',
      examDate: patient.retinal?.examDate ?? '',
      result: patient.retinal?.result ?? 'Sin resultado informado',
      retinopathyGrade: patient.retinal?.retinopathyGrade ?? 'Sin retinopatía aparente',
      provider: patient.retinal?.provider ?? 'Unidad Atención Primaria Oftalmológica (UAPO)',
      gesStatus: patient.retinal?.gesStatus ?? 'En plazo',
      nextDueAt: patient.retinal?.nextDueAt ?? '',
    });
    setEcicepStratumDraft(patient.ecicep.stratum);
    setCarePlanDraft(patient.ecicep.carePlan);
    setNewObjective({
      objectiveText: '',
      intervention: '',
      responsibleName: patient.ecicep.caseManagerName || patient.responsibleName,
      targetDate: cutDate,
    });
    setFhirJson(null);
    setRawFilter('');
    setExpandedEncounterId(null);
  }, [patient.id, cutDate, patient.foot, patient.retinal, patient.ecicep, patient.vitals, patient.responsibleName]);

  const tabGroups: {
    id: TabGroupId;
    label: string;
    tabs: { id: PatientTabId; label: string; visible: boolean }[];
  }[] = useMemo(
    () => [
      {
        id: 'general',
        label: 'Resumen y Continuidad',
        tabs: [
          { id: 'resumen', label: 'Resumen inteligente', visible: true },
          { id: 'copilot', label: 'Asistente IA (Copilot)', visible: true },
          { id: 'antecedentes', label: 'Antecedentes', visible: true },
          { id: 'evolucion', label: 'Evolución clínica', visible: true },
          { id: 'registro', label: 'Registro tradicional', visible: true },
          { id: 'tendencias', label: 'Tendencias visuales', visible: true },
          { id: 'agenda', label: 'Agenda y continuidad', visible: true },
          { id: 'gestiones', label: 'Historial de gestiones', visible: true },
        ],
      },
      {
        id: 'clinica',
        label: 'Evaluación Clínica y Órgano Blanco',
        tabs: [
          { id: 'rcv', label: 'Riesgo cardiovascular', visible: true },
          { id: 'hta', label: 'Hipertensión / HEARTS', visible: hasHTA },
          { id: 'dm2', label: 'Diabetes DM2', visible: hasDM2 },
          { id: 'dislipidemia', label: 'Dislipidemia', visible: hasDyslip },
          { id: 'renal', label: 'Salud renal', visible: true },
          { id: 'examenes', label: 'Exámenes', visible: true },
          { id: 'pie', label: 'Pie diabético', visible: hasDM2 },
          { id: 'retinopatia', label: 'Retinopatía', visible: hasDM2 },
        ],
      },
      {
        id: 'cuidados',
        label: 'Cuidados, Tratamiento e Interoperabilidad',
        tabs: [
          { id: 'tratamientos', label: 'Tratamientos', visible: true },
          { id: 'ecicep', label: 'Plan ECICEP', visible: true },
          { id: 'derivaciones', label: 'Derivaciones y GES', visible: true },
        ],
      },
    ],
    [hasHTA, hasDM2, hasDyslip]
  );

  // Ensure activeTab stays valid when switching patient with different conditions
  useEffect(() => {
    const currentGroup = tabGroups.find((g) => g.tabs.some((t) => t.id === activeTab && t.visible));
    if (!currentGroup) {
      setActiveGroup('general');
      setActiveTab('resumen');
    } else if (currentGroup.id !== activeGroup) {
      setActiveGroup(currentGroup.id);
    }
  }, [patient.id, tabGroups, activeTab, activeGroup]);

  const latestVital = [...patient.vitals].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  const latestHbA1c = getLatestLab(patient, 'HbA1c');
  const latestGlic = getLatestLab(patient, 'Glicemia');
  const latestLDL = getLatestLab(patient, 'LDL');
  const latestVfge = getLatestLab(patient, 'VFGe');
  const latestRac = getLatestLab(patient, 'RAC');

  const patientNeeds = needs.filter((n) => n.patientId === patient.id);
  const openNeeds = patientNeeds.filter(
    (n) => n.status === 'Abierta' || n.status === 'En gestión' || n.status === 'Citada'
  );
  const patientAppointments = appointments.filter((a) => a.patientId === patient.id);
  const patientRescues = rescues.filter((r) => r.patientId === patient.id);

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await pscvApi.addVitals(patient.id, vitalForm);
      onPatientUpdated(res.patient);
      notify('Medición de signos vitales registrada y evaluada por el motor de reglas.');
    } catch (err: any) {
      notify(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLab = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await pscvApi.addLab(patient.id, labForm);
      onPatientUpdated(res.patient);
      notify('Resultado de examen ingresado longitudinalmente.');
    } catch (err: any) {
      notify(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddMed = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await pscvApi.addMedication(patient.id, medForm);
      onPatientUpdated(res.patient);
      setMedForm({ drugName: '', dose: '', frequency: 'Cada 24 horas', adherence: 'Alta', heartsStep: '' });
      notify('Conciliación farmacológica actualizada (registro profesional).');
    } catch (err: any) {
      notify(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleValidateRisk = async () => {
    setSaving(true);
    try {
      const res = await pscvApi.validateCvRisk(patient.id, {
        recordedRisk:
          patient.cvRisk.recalculatedRisk === 'No evaluable'
            ? patient.cvRisk.recordedRisk
            : patient.cvRisk.recalculatedRisk,
        reason: 'Validación profesional desde ficha cardiovascular',
      });
      onPatientUpdated(res.patient);
      notify('Clasificación cardiovascular validada y registrada en historial.');
    } catch (err: any) {
      notify(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleValidateNeed = async (needId: string) => {
    setSaving(true);
    try {
      await pscvApi.validateNeed(needId);
      onPatientUpdated();
      notify('Necesidad asistencial validada profesionalmente.');
    } catch (err: any) {
      notify(err.message);
    } finally {
      setSaving(false);
    }
  };

  const bpTrendData = useMemo(
    () =>
      [...patient.vitals]
        .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
        .map((v) => ({
          date: v.measuredAt.slice(0, 10),
          pas: v.pas,
          pad: v.pad,
          imc: v.bmi,
        })),
    [patient.vitals]
  );

  const labTrendData = useMemo(() => {
    const dates = Array.from(new Set(patient.labs.map((l) => l.sampledAt))).sort();
    return dates.map((d) => {
      const findVal = (a: string) =>
        patient.labs.find((l) => l.sampledAt === d && l.analyte === a)?.valueNumeric ?? null;
      return {
        date: d,
        hba1c: findVal('HbA1c'),
        ldl: findVal('LDL'),
        vfge: findVal('VFGe'),
        rac: findVal('RAC'),
      };
    });
  }, [patient.labs]);

  const longitudinalTimeline = useMemo(() => {
    const events: { id: string; date: string; category: string; title: string; detail: string; status: string; tone: 'success' | 'warning' | 'info' | 'neutral' }[] = [];

    patientNeeds.forEach((n) => {
      events.push({
        id: `need-det-${n.id}`,
        date: n.detectedAt,
        category: 'Motor de Reglas',
        title: `${n.needType} (${n.ruleCode})`,
        detail: `${n.reason}${n.validatedBy ? ` · Validada por ${n.validatedBy}` : ''}`,
        status: n.status,
        tone: n.status === 'Resuelta' ? 'success' : 'warning',
      });
      n.actionsTaken.forEach((act, idx) => {
        events.push({
          id: `need-act-${n.id}-${idx}`,
          date: act.date.slice(0, 10),
          category: 'Gestión Necesidad',
          title: `${n.needType} — ${act.user}`,
          detail: act.note,
          status: n.status,
          tone: 'info',
        });
      });
    });

    patientAppointments.forEach((a) => {
      events.push({
        id: `apt-${a.id}`,
        date: (a.completedAt || a.confirmedAt || a.scheduledAt || a.suggestedAt || cutDate).slice(0, 10),
        category: 'Agenda y Citas',
        title: `${a.appointmentType} (${a.professionalName})`,
        detail: `${a.lifecycleState} · ${a.notes}`,
        status: a.stage,
        tone: a.stage === 'Atención realizada' ? 'success' : a.lifecycleState === 'Inasistencia' ? 'warning' : 'info',
      });
    });

    patientRescues.forEach((r) => {
      events.push({
        id: `res-${r.id}`,
        date: r.missedDate,
        category: 'Continuidad / Rescate',
        title: `Proceso de rescate (${r.daysOverdue} días de atraso)`,
        detail: `${r.reasonCategory} · ${r.attempts.length} intento(s) registrados`,
        status: r.status,
        tone: r.status === 'Rescate efectivo' ? 'success' : 'warning',
      });
      r.attempts.forEach((att) => {
        events.push({
          id: `att-${att.id}`,
          date: att.attemptedAt.slice(0, 10),
          category: 'Intento de Rescate',
          title: `${att.modality} → ${att.outcome}`,
          detail: `${att.performedBy}: ${att.notes}`,
          status: r.status,
          tone: att.outcome.includes('Reagendado') ? 'success' : 'neutral',
        });
      });
    });

    return events.sort((a, b) => b.date.localeCompare(a.date));
  }, [patientNeeds, patientAppointments, patientRescues]);

  const loadFhirPreview = async () => {
    try {
      const bundle = await pscvApi.getFhirBundle(patient.id);
      setFhirJson(JSON.stringify(bundle, null, 2));
    } catch (err: any) {
      notify(err.message);
    }
  };

  const renderVariableCard = (
    label: string,
    value: string,
    date: string | undefined,
    source: string | undefined,
    target: string,
    rationale: string | undefined,
    statusLabel: string,
    tone: 'success' | 'warning' | 'danger' | 'neutral'
  ) => (
    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{label}</span>
        <StatusIndicator tone={tone} label={statusLabel} />
      </div>
      <div className="text-lg font-mono font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
        {value}
      </div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center justify-between gap-2">
        <span title={rationale}>Meta: {target}</span>
        <span className="font-mono">{date || 'Sin fecha'}</span>
      </div>
      {source && <div className="text-[11px] text-slate-400 truncate mt-0.5">{source}</div>}
    </div>
  );

  const visibleGroupTabs =
    tabGroups.find((g) => g.id === activeGroup)?.tabs.filter((t) => t.visible) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a nómina de pacientes
        </button>

        <div className="flex items-center gap-2 flex-wrap">
          {canViewClinical && (
            <button
              type="button"
              onClick={loadFhirPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileCode2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              HL7 FHIR R4 (Preparación)
            </button>
          )}
          {canManageProgramStatus && (
            <button
              type="button"
              onClick={() => setShowStatusModal(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors ${
                patient.programStatus === 'Activo'
                  ? 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-950/50'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <UserX className="w-3.5 h-3.5" />
              {patient.programStatus === 'Activo' ? 'Egreso / Fallecido' : 'Cambiar Estado'}
            </button>
          )}
          {roleDef.canManageAppointments && patient.programStatus === 'Activo' && (
            <button
              type="button"
              onClick={() => onRequestAppointment(patient)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Solicitar Citación
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
          {feedback}
        </div>
      )}

      {/* Persistent Patient Header */}
      <Surface className="p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {patient.fullName}
                </h2>
                <StatusIndicator
                  tone={
                    patient.programStatus === 'Activo'
                      ? 'success'
                      : patient.programStatus === 'Fallecido'
                      ? 'danger'
                      : 'neutral'
                  }
                  label={`Programa ${patient.program} · ${patient.programStatus}${
                    patient.programStatus === 'Fallecido' && patient.deceasedAt
                      ? ` (${patient.deceasedAt})`
                      : ''
                  }`}
                />
                {canViewClinical && isPatientType1Diabetes(patient) && (
                  <StatusIndicator tone="info" label="DM1 (CIE-10 E10)" />
                )}
                {canViewClinical && patient.palliativeCare && (
                  <StatusIndicator tone="info" label="Cuidados Paliativos (ECICEP adaptado)" />
                )}
                {canViewClinical && patient.homeboundCare && (
                  <StatusIndicator tone="neutral" label="Atención Domiciliaria" />
                )}
                {canViewClinical && patient.venousUlcerActive && (
                  <StatusIndicator tone="warning" label="Úlcera Venosa Activa" />
                )}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono">{patient.rutMasked}</span>
                <span>·</span>
                <span>{patient.age} años ({patient.sex})</span>
                <span>·</span>
                <span>
                  F. Nac:{' '}
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatBirthDateDisplay(patient.birthDate)}
                  </span>
                  {!hasReliableBirthDate(patient) && !patient.isSynthetic && (
                    <span className="ml-1 text-[11px] text-amber-600 dark:text-amber-400">
                      (estimada)
                    </span>
                  )}
                </span>
                <span>·</span>
                <span>Sector {patient.sectorName} ({patient.rurality})</span>
                <span>·</span>
                <span>Resp: {patient.responsibleName}</span>
                {patient.programStatus !== 'Activo' && patient.programStatusReason && (
                  <>
                    <span>·</span>
                    <span className="text-rose-700 dark:text-rose-300 font-medium">
                      Egreso: {patient.programStatusReason}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t lg:border-t-0 pt-3 lg:pt-0 border-slate-100 dark:border-slate-800">
            <div className="px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">RCV Registrado</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {canViewClinical ? patient.cvRisk.recordedRisk : 'Restringido'}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">RCV Recalculado</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {canViewClinical ? patient.cvRisk.recalculatedRisk : 'Restringido'}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">ECICEP / Renal</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {patient.ecicep.stratum} · {canViewClinical ? `${patient.renal.gStage}/${patient.renal.aStage}` : 'Admisión'}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Último / Próximo</div>
              <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {patient.lastContactAt.slice(0, 10)} → {patient.nextControlAt || 'Sin cita'}
              </div>
            </div>
          </div>
        </div>

        {canViewClinical && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-500 dark:text-slate-400">Diagnósticos:</span>
            {patient.diagnoses.map((d) => (
              <span
                key={d.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-[11px]"
              >
                <span className="font-mono text-slate-500 dark:text-slate-400">{d.conditionCode}</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">{d.category}</span>
              </span>
            ))}
          </div>
        )}
      </Surface>

      {/* SOME / Non-Clinical RBAC Guard */}
      {!canViewClinical ? (
        <Surface className="p-6 space-y-4">
          <div className="flex items-start gap-3 text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-xs">
            <Lock className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-sm">
                Acceso clínico restringido para perfil {roleDef.name}
              </div>
              <p>
                En cumplimiento de la Ley 20.584 (Derechos del Paciente) y Ley 21.719 (Protección de Datos), el rol de admisión/agenda visualiza datos de identificación territorial, estado de citación y necesidades administrativas sin acceder a resultados de laboratorio, signos vitales, fármacos ni Bundle FHIR.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="font-semibold text-sm">Datos Administrativos y Territoriales</h3>
              <div><strong>Sector:</strong> {patient.sectorName} ({patient.rurality})</div>
              <div><strong>Localidad:</strong> {patient.addressLocality}</div>
              <div><strong>Teléfono enmascarado:</strong> {patient.phoneMasked}</div>
              <div><strong>Próximo control programado:</strong> {patient.nextControlAt || 'Pendiente de asignación'}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="font-semibold text-sm">Citas y Solicitudes ({patientAppointments.length})</h3>
              {patientAppointments.length === 0 ? (
                <p className="text-slate-500">Sin solicitudes o citas registradas.</p>
              ) : (
                patientAppointments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span>{a.appointmentType} · {a.professionalName}</span>
                    <StatusIndicator tone="info" label={a.stage} />
                  </div>
                ))
              )}
            </div>
          </div>
        </Surface>
      ) : (
        <>
          {/* Compact 3-Group Clinical Navigation */}
          <Surface className="p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              {tabGroups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setActiveGroup(g.id);
                    const firstVisible = g.tabs.find((t) => t.visible);
                    if (firstVisible && !g.tabs.some((t) => t.id === activeTab && t.visible)) {
                      setActiveTab(firstVisible.id);
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    activeGroup === g.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleGroupTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap transition-colors ${
                    activeTab === t.id
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-semibold shadow-xs'
                      : 'bg-slate-50/70 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </Surface>

          {/* TAB COPILOT */}
          {activeTab === 'copilot' && <PatientCopilotTab patient={patient} cutDate={cutDate} />}

          {/* TAB 1: RESUMEN INTELIGENTE */}
          {activeTab === 'resumen' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {renderVariableCard(
                  'Presión Arterial',
                  latestVital?.pas ? `${latestVital.pas}/${latestVital.pad} mmHg` : 'Sin registro',
                  latestVital?.measuredAt.slice(0, 10),
                  latestVital?.source,
                  `<${targets.pasTarget}/${targets.padTarget} mmHg`,
                  targets.bpRationale,
                  patient.htaCompensated,
                  patient.htaCompensated === 'Compensado'
                    ? 'success'
                    : patient.htaCompensated === 'No compensado'
                    ? 'danger'
                    : 'neutral'
                )}
                {renderVariableCard(
                  'Hemoglobina Glicosilada (HbA1c)',
                  latestHbA1c?.valueNumeric !== undefined && latestHbA1c?.valueNumeric !== null
                    ? `${latestHbA1c.valueNumeric} %`
                    : 'No aplica / Sin dato',
                  latestHbA1c?.sampledAt,
                  latestHbA1c?.sourceLab,
                  `<${targets.hba1cTarget.toFixed(1)} %`,
                  targets.hba1cRationale,
                  latestHbA1c
                    ? `${patient.dm2Compensated} · ${computeExamValidity(latestHbA1c.sampledAt, cutDate, 12)}`
                    : patient.dm2Compensated,
                  patient.dm2Compensated === 'Compensado'
                    ? 'success'
                    : patient.dm2Compensated === 'No compensado'
                    ? 'danger'
                    : 'neutral'
                )}
                {renderVariableCard(
                  'Glicemia en Ayunas',
                  latestGlic?.valueNumeric ? `${latestGlic.valueNumeric} mg/dL` : 'Sin dato',
                  latestGlic?.sampledAt,
                  latestGlic?.sourceLab,
                  '70–130 mg/dL',
                  'Criterio estándar metabólico APS',
                  latestGlic?.clinicalStatus || 'Sin registro',
                  latestGlic?.clinicalStatus === 'Dentro de meta' ? 'success' : 'warning'
                )}
                {renderVariableCard(
                  'Colesterol LDL',
                  latestLDL?.valueNumeric ? `${latestLDL.valueNumeric} mg/dL` : 'Sin dato',
                  latestLDL?.sampledAt,
                  latestLDL?.sourceLab,
                  `<${targets.ldlTarget} mg/dL`,
                  targets.ldlRationale,
                  patient.ldlCompensated,
                  patient.ldlCompensated === 'Compensado'
                    ? 'success'
                    : patient.ldlCompensated === 'No compensado'
                    ? 'warning'
                    : 'neutral'
                )}
                {(() => {
                  const nonHdl = computeNonHdlCholesterol(patient);
                  if (nonHdl.value === null) return null;
                  return renderVariableCard(
                    'Colesterol No-HDL (CT − HDL)',
                    `${nonHdl.value} mg/dL`,
                    nonHdl.sampledAt,
                    'Cálculo automático CT − HDL',
                    `<${nonHdl.target} mg/dL`,
                    'Meta lipídica secundaria OT PSCV (LDL + 30 mg/dL)',
                    nonHdl.status,
                    nonHdl.status === 'Dentro de meta' ? 'success' : 'warning'
                  );
                })()}
                {renderVariableCard(
                  'VFGe (CKD-EPI 2021)',
                  latestVfge?.valueNumeric ? `${latestVfge.valueNumeric} mL/min/1.73m²` : 'Sin dato',
                  latestVfge?.sampledAt,
                  latestVfge?.sourceLab,
                  '>=60 mL/min',
                  'Vía Clínica ERC MINSAL',
                  `${patient.renal.gStage} · ${patient.renal.confirmationStatus}`,
                  ['G1', 'G2'].includes(patient.renal.gStage) ? 'success' : 'warning'
                )}
                {renderVariableCard(
                  'RAC (Albuminuria)',
                  latestRac?.valueNumeric !== undefined && latestRac?.valueNumeric !== null
                    ? `${latestRac.valueNumeric} mg/g`
                    : 'Sin dato',
                  latestRac?.sampledAt,
                  latestRac?.sourceLab,
                  '<30 mg/g',
                  'Vía Clínica ERC MINSAL',
                  patient.renal.aStage,
                  patient.renal.aStage === 'A1' ? 'success' : patient.renal.aStage === 'Sin dato' ? 'neutral' : 'warning'
                )}
                {(() => {
                  const nut = evaluateNutritionalStatus(patient);
                  const nutTone =
                    nut.category === 'Obesidad' || nut.category === 'Bajo peso' || nut.waistRisk
                      ? 'warning'
                      : nut.category === 'Normal'
                      ? 'success'
                      : 'neutral';
                  const nutBadge =
                    nut.category === 'Sin dato'
                      ? 'Sin dato'
                      : `${nut.category}${nut.waistRisk ? ' · CC riesgo' : ''}`;
                  return renderVariableCard(
                    'Antropometría MINSAL (Peso / IMC / Cintura)',
                    latestVital?.weightKg
                      ? `${latestVital.weightKg} kg · IMC ${nut.bmi ?? '--'} · CC ${nut.waistCm ?? '--'} cm`
                      : nut.bmi
                      ? `IMC ${nut.bmi} · CC ${nut.waistCm ?? '--'} cm`
                      : 'Sin dato',
                    latestVital?.measuredAt.slice(0, 10),
                    nut.discrepancyNote || latestVital?.source,
                    patient.age >= 65 ? 'IMC AM 23.1–27.9' : 'IMC <25',
                    `Criterio ${nut.ageGroupRule}`,
                    nutBadge,
                    nutTone
                  );
                })()}
                {(() => {
                  const ecgValidity = computeExamValidity(patient.ecgLastAt ?? undefined, cutDate, 12);
                  const ecgTone =
                    ecgValidity === 'Vigente'
                      ? 'success'
                      : ecgValidity === 'Próximo a vencer'
                      ? 'warning'
                      : ecgValidity === 'Vencido'
                      ? 'danger'
                      : 'neutral';
                  const habitsList = [
                    patient.smoking ? 'Tabaquismo' : null,
                    patient.sedentary ? 'Sedentarismo' : null,
                    patient.diabeticEducationLastAt ? `Autocuidado DM ${patient.diabeticEducationLastAt}` : null,
                    patient.visualTestLastAt ? `Test Visual ${patient.visualTestLastAt}` : null,
                  ].filter(Boolean);
                  const ecgLabel = patient.ecgLastAt ? `ECG ${patient.ecgLastAt}` : 'Sin ECG registrado';
                  const holterLabel = patient.holterLastAt ? `Holter ${patient.holterLastAt}` : null;
                  return renderVariableCard(
                    'Electrocardiograma (ECG) / Holter',
                    holterLabel ? `${ecgLabel} · ${holterLabel}` : ecgLabel,
                    patient.ecgLastAt || patient.holterLastAt || undefined,
                    habitsList.length > 0
                      ? habitsList.join(' · ')
                      : holterLabel
                      ? 'Tarjetero + Enfermería 38320 (ECG y Holter)'
                      : 'Tarjetero + Enfermería 38320',
                    'ECG anual (<=12m)',
                    'Cruce Tarjetero y Procedimientos de Enfermería',
                    ecgValidity,
                    ecgTone
                  );
                })()}
              </div>

              <Surface className="p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2 mb-3">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  Necesidades Prioritarias y Seguimientos Pendientes ({openNeeds.length})
                </h3>
                {openNeeds.length === 0 ? (
                  <div className="text-xs text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Paciente al día con sus controles, exámenes y tamizajes vigentes a la fecha de corte.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {openNeeds.map((n) => (
                      <div
                        key={n.id}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{n.needType}</span>
                            <span className="font-mono text-[11px] text-slate-500">{n.ruleCode}</span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-400 mt-1">{n.reason}</p>
                          <div className="mt-1.5 text-[11px] text-indigo-700 dark:text-indigo-400">
                            {n.priority} · Evaluar antes de: {n.recommendedEvalAt} · Resp: {n.responsibleName}
                          </div>
                          {n.validatedBy && (
                            <div className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-400 flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Validada por {n.validatedBy} ({n.validatedAt?.slice(0, 10)})
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <StatusIndicator
                            tone={n.status === 'Citada' ? 'info' : 'warning'}
                            label={n.status}
                          />
                          <div className="flex items-center gap-1.5">
                            {roleDef.canEditClinical && !n.validatedBy && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleValidateNeed(n.id)}
                                className="px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                              >
                                Validar
                              </button>
                            )}
                            {roleDef.canManageAppointments && (
                              <button
                                type="button"
                                disabled={n.status === 'Citada' || Boolean(n.linkedAppointmentId)}
                                onClick={() => onRequestAppointment(patient, n)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                {n.status === 'Citada' || n.linkedAppointmentId ? 'Ya citada' : 'Citar'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            </div>
          )}

          {/* TAB 2: ANTECEDENTES */}
          {activeTab === 'antecedentes' && (() => {
            const capturedEntries = Object.entries(patient.capturedColumns ?? {});
            const q = rawFilter.trim().toLowerCase();
            const filteredEntries = capturedEntries.filter(([col, meta]) => {
              const hasValue = meta.value !== null && meta.value !== undefined && String(meta.value).trim() !== '';
              if (!showEmptyCaptured && !hasValue) return false;
              if (!q) return true;
              return (
                col.toLowerCase().includes(q) ||
                String(meta.value ?? '').toLowerCase().includes(q) ||
                meta.sourceFile.toLowerCase().includes(q)
              );
            });
            return (
              <div className="space-y-4">
                <Surface className="p-4 space-y-4 text-xs">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Antecedentes Demográficos, Territoriales y Clínicos
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div><strong>Nombre Completo:</strong> {patient.fullName}</div>
                      <div><strong>Identificador Enmascarado:</strong> <span className="font-mono">{patient.rutMasked}</span></div>
                      <div>
                        <strong>Fecha Nacimiento / Edad:</strong>{' '}
                        <span className="font-mono tabular-nums">{formatBirthDateDisplay(patient.birthDate)}</span> ({patient.age} años)
                        {!hasReliableBirthDate(patient) && !patient.isSynthetic && (
                          <span className="ml-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                            (estimada)
                          </span>
                        )}
                      </div>
                      <div><strong>Dirección / Localidad:</strong> {patient.addressLocality} ({patient.rurality})</div>
                      <div><strong>Teléfono Contacto:</strong> {patient.phoneMasked}</div>
                    </div>
                    <div className="space-y-2">
                      <div><strong>ID Ficha Electrónica Origen:</strong> <span className="font-mono">{patient.externalEhrId}</span></div>
                      <div><strong>Fecha Ingreso PSCV:</strong> {patient.enrolledAt}</div>
                      <div><strong>Tipo Prevención CV:</strong> {patient.cvRisk.preventionType}</div>
                      <div><strong>Barreras de Acceso:</strong> {patient.ecicep.ruralAccessBarriers}</div>
                      <div><strong>Red de Apoyo:</strong> {patient.ecicep.supportNetwork}</div>
                    </div>
                  </div>
                </Surface>

                <Surface className="p-4 space-y-3 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Campos Integrales Capturados desde Excel / Tarjetero ({capturedEntries.length})
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Registro completo de todas las columnas importadas desde Tarjetero Cardiovascular y planillas complementarias.
                      </p>
                    </div>
                    {capturedEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={rawFilter}
                          onChange={(e) => setRawFilter(e.target.value)}
                          placeholder="Buscar columna o valor..."
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 w-48"
                        />
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showEmptyCaptured}
                            onChange={(e) => setShowEmptyCaptured(e.target.checked)}
                          />
                          <span>Mostrar vacíos</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {capturedEntries.length === 0 ? (
                    <p className="text-slate-500">
                      Este paciente aún no tiene columnas adicionales importadas desde Excel. Sube un archivo en Importaciones para consolidar todas sus columnas aquí.
                    </p>
                  ) : (
                    <div className="overflow-x-auto max-h-96 border border-slate-200 dark:border-slate-800 rounded-xl">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500 sticky top-0">
                            <th className="py-2 px-3 font-semibold">Columna original del Excel</th>
                            <th className="py-2 px-3 font-semibold">Valor capturado</th>
                            <th className="py-2 px-3 font-semibold">Archivo origen / Fecha</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredEntries.map(([col, meta]) => (
                            <tr key={col}>
                              <td className="py-1.5 px-2.5 font-medium text-slate-700 dark:text-slate-300">{col}</td>
                              <td className="py-1.5 px-2.5 font-mono text-slate-900 dark:text-slate-100">
                                {meta.value === null || meta.value === '' ? (
                                  <span className="text-slate-400">—</span>
                                ) : (
                                  String(meta.value)
                                )}
                              </td>
                              <td className="py-1.5 px-2.5 text-[11px] text-slate-500">
                                {meta.sourceFile} · <span className="font-mono">{meta.updatedAt.slice(0, 10)}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Surface>
              </div>
            );
          })()}

          {/* TAB 3: EVOLUCIÓN CLÍNICA */}
          {activeTab === 'evolucion' && (
            <Surface className="p-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Línea de Tiempo Cronológica de Atención e Hitos ({patient.encounters.length})
              </h3>
              <div className="space-y-3">
                {[...patient.encounters]
                  .sort((a, b) => b.encounterDate.localeCompare(a.encounterDate))
                  .map((enc) => (
                    <div
                      key={enc.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {enc.encounterType} · {enc.professionalName}
                        </span>
                        <span className="font-mono text-slate-500">{enc.encounterDate.slice(0, 10)} · {enc.modality}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">{enc.summary}</p>
                      <div className="text-[11px] text-slate-400 mt-1">Procedencia: {enc.sourceSystem}</div>
                    </div>
                  ))}
              </div>
            </Surface>
          )}

          {/* TAB 4: REGISTRO TRADICIONAL */}
          {activeTab === 'registro' && (
            <Surface className="p-4 overflow-x-auto">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Registros Estructurados Originales (Inmutables)
              </h3>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3 font-semibold">Fecha</th>
                    <th className="py-2.5 px-3 font-semibold">Tipo</th>
                    <th className="py-2.5 px-3 font-semibold">Profesional</th>
                    <th className="py-2.5 px-3 font-semibold">Sistema Origen</th>
                    <th className="py-2.5 px-3 font-semibold">Detalle</th>
                    <th className="py-2.5 px-3 text-right font-semibold">Columnas Excel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {patient.encounters.map((enc) => {
                    const rawEntries = Object.entries(enc.rawPayload ?? {});
                    const isExpanded = expandedEncounterId === enc.id;
                    return (
                      <React.Fragment key={enc.id}>
                        <tr>
                          <td className="py-2 px-2 font-mono">{enc.encounterDate.slice(0, 10)}</td>
                          <td className="py-2 px-2">{enc.encounterType}</td>
                          <td className="py-2 px-2">{enc.professionalName}</td>
                          <td className="py-2 px-2 text-slate-500">{enc.sourceSystem}</td>
                          <td className="py-2 px-2">{enc.summary}</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            {rawEntries.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setExpandedEncounterId(isExpanded ? null : enc.id)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium"
                              >
                                {isExpanded ? 'Ocultar' : `Ver ${rawEntries.length} columnas`}
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                        {isExpanded && rawEntries.length > 0 && (
                          <tr className="bg-slate-50/70 dark:bg-slate-950/60">
                            <td colSpan={6} className="p-3">
                              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-2">
                                Respaldo íntegro de fila Excel ({rawEntries.length} columnas)
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-64 overflow-y-auto">
                                {rawEntries.map(([col, val]) => (
                                  <div
                                    key={col}
                                    className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px]"
                                  >
                                    <span className="text-slate-500 truncate" title={col}>{col}</span>
                                    <span className="font-mono text-slate-900 dark:text-slate-100 truncate max-w-[150px]" title={String(val ?? '')}>
                                      {val === null || val === '' ? '—' : String(val)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </Surface>
          )}

          {/* TAB 5: TENDENCIAS VISUALES */}
          {activeTab === 'tendencias' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Surface className="p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                  Presión Arterial Longitudinal (mmHg)
                </h3>
                <p className="text-[11px] text-slate-500 mb-3">
                  Sin interpolación de datos faltantes · Meta individualizada PAS &lt; {targets.pasTarget} mmHg ({targets.bpRationale})
                </p>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={bpTrendData}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis domain={[50, 200]} tick={{ fontSize: 11 }} />
                      <Tooltip content={<ChartTooltip unit=" mmHg" />} />
                      <ReferenceLine
                        y={targets.pasTarget}
                        stroke="#dc2626"
                        strokeDasharray="4 4"
                        label={`Meta PAS ${targets.pasTarget}`}
                      />
                      <Line type="monotone" dataKey="pas" name="PAS" stroke="#0f766e" strokeWidth={2} connectNulls={false} />
                      <Line type="monotone" dataKey="pad" name="PAD" stroke="#4f46e5" strokeWidth={2} connectNulls={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Surface>

              <Surface className="p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
                  Evolución Metabólica y Renal (HbA1c / LDL / VFGe)
                </h3>
                <p className="text-[11px] text-slate-500 mb-3">
                  Valores de laboratorio reales ordenados por fecha de muestra
                </p>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={labTrendData}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip content={<ChartTooltip />} />
                      <Line type="monotone" dataKey="hba1c" name="HbA1c (%)" stroke="#dc2626" strokeWidth={2} connectNulls={false} />
                      <Line type="monotone" dataKey="ldl" name="LDL (mg/dL)" stroke="#d97706" strokeWidth={2} connectNulls={false} />
                      <Line type="monotone" dataKey="vfge" name="VFGe" stroke="#0284c7" strokeWidth={2} connectNulls={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Surface>
            </div>
          )}

          {/* TAB 6: RIESGO CARDIOVASCULAR */}
          {activeTab === 'rcv' && (
            <Surface className="p-4 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Motor de Estratificación Cardiovascular Versionado
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    Fuente normativa: {patient.cvRisk.normativeSource} ({patient.cvRisk.ruleVersion})
                  </p>
                </div>
                {roleDef.canEditClinical && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleValidateRisk}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors"
                  >
                    Validar clasificación recalculada
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Clasificación Registrada</div>
                  <div className="text-base font-semibold mt-1">{patient.cvRisk.recordedRisk}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Clasificación Recalculada</div>
                  <div className="text-base font-semibold mt-1">{patient.cvRisk.recalculatedRisk}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Estado de Validación</div>
                  <div className="mt-1">
                    <StatusIndicator
                      tone={patient.cvRisk.validationStatus === 'Validado' ? 'success' : 'warning'}
                      label={patient.cvRisk.validationStatus}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="font-semibold mb-1.5">Factores considerados por el algoritmo:</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {patient.cvRisk.factorsConsidered.map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold mb-1.5">Datos faltantes detectados:</div>
                  {patient.cvRisk.missingData.length === 0 ? (
                    <span className="text-indigo-700 dark:text-indigo-400">Sin datos críticos faltantes.</span>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-amber-700 dark:text-amber-400">
                      {patient.cvRisk.missingData.map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Surface>
          )}

          {/* TAB 7: HIPERTENSIÓN / HEARTS */}
          {activeTab === 'hta' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <Surface className="p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Seguimiento Hipertensión Arterial y Estrategia HEARTS
                </h3>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span>Meta individualizada ({targets.bpRationale}):</span>
                  <span className="font-mono font-semibold">&lt;{targets.pasTarget}/{targets.padTarget} mmHg</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span>Estado de compensación REM / Clínico:</span>
                  <StatusIndicator
                    tone={patient.htaCompensated === 'Compensado' ? 'success' : 'danger'}
                    label={patient.htaCompensated}
                  />
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold mb-1">Esquema HEARTS registrado (solo lectura / sin autoprescripción)</div>
                  {patient.medications.filter((m) => m.heartsStep).length === 0 ? (
                    <span className="text-slate-500">Sin fármaco HEARTS registrado.</span>
                  ) : (
                    patient.medications
                      .filter((m) => m.heartsStep)
                      .map((m) => (
                        <div key={m.id} className="py-1">
                          {m.drugName} ({m.dose} {m.frequency}) ·{' '}
                          <span className="text-rose-700 dark:text-rose-400">{m.heartsStep}</span>
                        </div>
                      ))
                  )}
                </div>
              </Surface>

              {roleDef.canEditClinical && (
                <Surface className="p-4">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Registrar Nueva Medición de Presión Arterial / Antropometría
                  </h3>
                  <form onSubmit={handleSaveVitals} className="grid grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="text-slate-500">PAS (mmHg)</span>
                      <input
                        type="number"
                        value={vitalForm.pas}
                        onChange={(e) => setVitalForm({ ...vitalForm, pas: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        required
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">PAD (mmHg)</span>
                      <input
                        type="number"
                        value={vitalForm.pad}
                        onChange={(e) => setVitalForm({ ...vitalForm, pad: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        required
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Peso (kg)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={vitalForm.weightKg ?? 70}
                        onChange={(e) => setVitalForm({ ...vitalForm, weightKg: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Cintura (cm)</span>
                      <input
                        type="number"
                        value={vitalForm.waistCm ?? 90}
                        onChange={(e) => setVitalForm({ ...vitalForm, waistCm: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Técnica</span>
                      <select
                        value={vitalForm.method}
                        onChange={(e) => setVitalForm({ ...vitalForm, method: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option>Estándar consulta</option>
                        <option>Seriada</option>
                        <option>Domiciliaria</option>
                        <option>MAPA</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Fecha medición</span>
                      <input
                        type="date"
                        value={vitalForm.measuredAt}
                        onChange={(e) => setVitalForm({ ...vitalForm, measuredAt: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </label>
                    <div className="col-span-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors"
                      >
                        Guardar Signos Vitales
                      </button>
                    </div>
                  </form>
                </Surface>
              )}
            </div>
          )}

          {/* TAB 8: DM2 */}
          {activeTab === 'dm2' && (
            <Surface className="p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Gestión Integral Diabetes Mellitus Tipo 2 (Vía Clínica DM2 MINSAL)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Última HbA1c</div>
                  <div className="text-lg font-mono font-semibold mt-0.5">
                    {latestHbA1c?.valueNumeric ? `${latestHbA1c.valueNumeric}%` : 'Sin dato'}
                  </div>
                  <div className="text-[11px] text-slate-400">Meta: &lt;{targets.hba1cTarget.toFixed(1)}%</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Pie Diabético</div>
                  <div className="text-sm font-semibold mt-0.5">{patient.foot?.riskCategory ?? 'No evaluado'}</div>
                  <div className="text-[11px] text-slate-400">Próx: {patient.foot?.nextDueAt ?? 'Pendiente'}</div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500">Tamizaje Retinal</div>
                  <div className="text-sm font-semibold mt-0.5">{patient.retinal?.status ?? 'Pendiente'}</div>
                  <div className="text-[11px] text-slate-400">GES: {patient.retinal?.gesStatus ?? 'N/A'}</div>
                </div>
              </div>
              <p className="text-slate-500">
                Nota clínica: {targets.hba1cRationale} Cualquier ajuste terapéutico (ej. inhibidores SGLT2 en riesgo cardiorrenal o inicio de insulinoterapia) se presenta como necesidad de evaluación médica y no se prescribe automáticamente.
              </p>
            </Surface>
          )}

          {/* TAB 9: DISLIPIDEMIA */}
          {activeTab === 'dislipidemia' && (
            <Surface className="p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Perfil Lipídico y Meta LDL según Riesgo Cardiovascular
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(['ColesterolTotal', 'LDL', 'HDL', 'Trigliceridos'] as const).map((a) => {
                  const lab = getLatestLab(patient, a);
                  return (
                    <div key={a} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500">{a}</div>
                      <div className="text-base font-mono font-semibold mt-0.5">
                        {lab?.valueNumeric ? `${lab.valueNumeric} ${lab.unit}` : 'Sin dato'}
                      </div>
                      <div className="text-[11px] text-slate-400">{lab?.sampledAt ?? '--'}</div>
                    </div>
                  );
                })}
              </div>
              <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-300">
                Meta LDL vigente aplicada: &lt;{targets.ldlTarget} mg/dL ({targets.ldlRationale}). Meta intensiva &lt;55 mg/dL del Consenso 2026 permanece inactiva como «Pendiente de validación normativa».
              </div>
            </Surface>
          )}

          {/* TAB 10: SALUD RENAL */}
          {activeTab === 'renal' && (
            <Surface className="p-4 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Evaluación Cardiorrenal y Matriz Pronóstica KDIGO
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    {patient.renal.normativeSource} · Método: {patient.renal.egfrMethod} · Posición actual:{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">
                      {patient.renal.gStage} / {patient.renal.aStage}
                    </strong>{' '}
                    ({patient.renal.confirmationStatus})
                  </p>
                </div>
                <StatusIndicator
                  tone={
                    patient.renal.confirmationStatus === 'Enfermedad renal confirmada'
                      ? 'danger'
                      : patient.renal.confirmationStatus === 'Hallazgo renal'
                      ? 'success'
                      : 'warning'
                  }
                  label={patient.renal.confirmationStatus}
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-center">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-3 text-left font-semibold">VFGe / Albuminuria</th>
                      <th className="py-2.5 px-3 font-semibold">A1 (&lt;30 mg/g)</th>
                      <th className="py-2.5 px-3 font-semibold">A2 (30–300 mg/g)</th>
                      <th className="py-2.5 px-3 font-semibold">A3 (&gt;300 mg/g)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(['G1', 'G2', 'G3a', 'G3b', 'G4', 'G5'] as const).map((g) => (
                      <tr key={g} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 px-3 text-left font-mono font-semibold">{g}</td>
                        {(['A1', 'A2', 'A3'] as const).map((a) => {
                          const isCurrent = patient.renal.gStage === g && patient.renal.aStage === a;
                          return (
                            <td key={a} className="p-1.5">
                              <div
                                className={`py-2 px-2 rounded-xl border ${
                                  isCurrent
                                    ? 'bg-indigo-600 text-white border-indigo-700 font-semibold shadow-xs'
                                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
                                }`}
                              >
                                {isCurrent ? `PACIENTE (${g}/${a})` : `${g}/${a}`}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Nota metodológica: No se confirma ERC por un único resultado alterado; requiere persistencia &ge; 3 meses ({patient.renal.persistencyChecked ? 'Persistencia verificada' : 'Sin segunda medición confirmatoria'}).
              </p>
            </Surface>
          )}

          {/* TAB 11: EXÁMENES */}
          {activeTab === 'examenes' && (
            <div className="space-y-4">
              {roleDef.canEditClinical && (
                <Surface className="p-4 text-xs">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Ingresar Nuevo Resultado de Laboratorio
                  </h3>
                  <form onSubmit={handleSaveLab} className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end">
                    <label className="space-y-1">
                      <span className="text-slate-500">Examen</span>
                      <select
                        value={labForm.analyte}
                        onChange={(e) => {
                          const analyte = e.target.value as AnalyteType;
                          setLabForm({
                            ...labForm,
                            analyte,
                            unit: ANALYTE_DEFAULT_UNITS[analyte] || 'mg/dL',
                          });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="HbA1c">HbA1c</option>
                        <option value="Glicemia">Glicemia</option>
                        <option value="GlicemiaPostprandial">Glicemia Postprandial</option>
                        <option value="LDL">LDL</option>
                        <option value="ColesterolTotal">ColesterolTotal</option>
                        <option value="HDL">HDL</option>
                        <option value="Trigliceridos">Triglicéridos</option>
                        <option value="VFGe">VFGe</option>
                        <option value="RAC">RAC</option>
                        <option value="Creatinina">Creatinina</option>
                        <option value="Albumina">Albúmina</option>
                        <option value="Potasio">Potasio</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Valor</span>
                      <input
                        type="number"
                        step="0.1"
                        value={labForm.valueNumeric}
                        onChange={(e) => setLabForm({ ...labForm, valueNumeric: Number(e.target.value) })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        required
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Unidad</span>
                      <input
                        type="text"
                        value={labForm.unit}
                        onChange={(e) => setLabForm({ ...labForm, unit: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        required
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Fecha muestra</span>
                      <input
                        type="date"
                        value={labForm.sampledAt}
                        onChange={(e) => setLabForm({ ...labForm, sampledAt: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 h-[34px] shadow-xs transition-colors"
                    >
                      Registrar
                    </button>
                  </form>
                </Surface>
              )}

              <Surface className="overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Historial de Exámenes (Operativo · Vigencia · Clínico)
                  </h3>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4 font-semibold">Fecha</th>
                      <th className="py-2.5 px-3 font-semibold">Analito</th>
                      <th className="py-2.5 px-3 font-semibold">Valor</th>
                      <th className="py-2.5 px-3 font-semibold">Operativo</th>
                      <th className="py-2.5 px-3 font-semibold">Vigencia REM</th>
                      <th className="py-2.5 px-4 font-semibold">Estado Clínico</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...patient.labs]
                      .sort((a, b) => b.sampledAt.localeCompare(a.sampledAt))
                      .map((l) => (
                        <tr key={l.id}>
                          <td className="py-2 px-2 font-mono">{l.sampledAt}</td>
                          <td className="py-2 px-2 font-medium">{l.analyte}</td>
                          <td className="py-2 px-2 font-mono">
                            {l.valueNumeric ?? '--'} {l.unit}
                          </td>
                          <td className="py-2 px-2">{l.operationalStatus}</td>
                          <td className="py-2 px-2">{l.validityStatus}</td>
                          <td className="py-2 px-2">
                            <StatusIndicator
                              tone={
                                l.clinicalStatus === 'Dentro de meta'
                                  ? 'success'
                                  : l.clinicalStatus === 'Fuera de meta' || l.clinicalStatus === 'Hallazgo que requiere evaluación'
                                  ? 'warning'
                                  : 'neutral'
                              }
                              label={l.clinicalStatus}
                            />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                </div>
              </Surface>
            </div>
          )}

          {/* TAB 12: PIE DIABÉTICO */}
          {activeTab === 'pie' && (
            <Surface className="p-4 space-y-4 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Evaluación Estructurada de Pie Diabético y Localización Anatómica
                  </h3>
                  <p className="text-slate-500">
                    Última evaluación: {patient.foot?.assessedAt ?? 'Sin fecha'} · Podología: {patient.foot?.podologyDate ?? 'No registrada'}
                  </p>
                </div>
                {roleDef.canEditClinical && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        const res = await pscvApi.saveFoot(patient.id, {
                          assessedAt: cutDate,
                          ulcerHistory: footForm.ulcerHistory,
                          amputationHistory: footForm.amputationHistory,
                          monofilamentLeft: footForm.monofilamentLeft,
                          monofilamentRight: footForm.monofilamentRight,
                          pulsesStatus: footForm.pulsesStatus,
                          skinStatus: footForm.skinStatus,
                          deformities: footForm.deformities,
                          riskCategory: footForm.riskCategory,
                          lesions: lesionDrafts,
                          podologyDate: patient.foot?.podologyDate ?? null,
                          nextDueAt: footForm.nextDueAt || null,
                        });
                        onPatientUpdated(res.patient);
                        notify('Evaluación anatómica y clínica de pie diabético guardada.');
                      } catch (err: any) {
                        notify(err.message);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors"
                  >
                    Guardar Evaluación Pie
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-slate-500">Categoría Riesgo</span>
                      <select
                        disabled={!roleDef.canEditClinical}
                        value={footForm.riskCategory}
                        onChange={(e) => setFootForm({ ...footForm, riskCategory: e.target.value as any })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="Bajo">Bajo</option>
                        <option value="Moderado">Moderado</option>
                        <option value="Alto">Alto</option>
                        <option value="Máximo / Pie ulcerado">Máximo / Pie ulcerado</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Próximo control pie</span>
                      <input
                        type="date"
                        disabled={!roleDef.canEditClinical}
                        value={footForm.nextDueAt}
                        onChange={(e) => setFootForm({ ...footForm, nextDueAt: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Monofilamento Izquierdo</span>
                      <select
                        disabled={!roleDef.canEditClinical}
                        value={footForm.monofilamentLeft}
                        onChange={(e) => setFootForm({ ...footForm, monofilamentLeft: e.target.value as any })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option>Normal</option>
                        <option>Disminuido</option>
                        <option>Ausente</option>
                        <option>No evaluado</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Monofilamento Derecho</span>
                      <select
                        disabled={!roleDef.canEditClinical}
                        value={footForm.monofilamentRight}
                        onChange={(e) => setFootForm({ ...footForm, monofilamentRight: e.target.value as any })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option>Normal</option>
                        <option>Disminuido</option>
                        <option>Ausente</option>
                        <option>No evaluado</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Pulsos Pedios / Tibiales</span>
                      <select
                        disabled={!roleDef.canEditClinical}
                        value={footForm.pulsesStatus}
                        onChange={(e) => setFootForm({ ...footForm, pulsesStatus: e.target.value as any })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option>Presentes bilaterales</option>
                        <option>Disminuidos</option>
                        <option>Ausentes</option>
                        <option>No evaluado</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Estado de Piel</span>
                      <select
                        disabled={!roleDef.canEditClinical}
                        value={footForm.skinStatus}
                        onChange={(e) => setFootForm({ ...footForm, skinStatus: e.target.value as any })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option>Íntegra</option>
                        <option>Xerosis/Fisuras</option>
                        <option>Micosis</option>
                        <option>Lesión activa</option>
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-slate-500">Deformidades biomecánicas observadas</span>
                    <input
                      type="text"
                      disabled={!roleDef.canEditClinical}
                      value={footForm.deformities}
                      onChange={(e) => setFootForm({ ...footForm, deformities: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </label>

                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!roleDef.canEditClinical}
                        checked={footForm.ulcerHistory}
                        onChange={(e) => setFootForm({ ...footForm, ulcerHistory: e.target.checked })}
                      />
                      <span>Antecedente úlcera previa</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!roleDef.canEditClinical}
                        checked={footForm.amputationHistory}
                        onChange={(e) => setFootForm({ ...footForm, amputationHistory: e.target.checked })}
                      />
                      <span>Antecedente amputación previa</span>
                    </label>
                  </div>

                  {roleDef.canEditClinical && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="font-semibold">Herramienta de Marcaje Anatómico</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={selectedFindingType}
                          onChange={(e) => setSelectedFindingType(e.target.value as FootLesionMarker['findingType'])}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="Hiperqueratosis">Hiperqueratosis</option>
                          <option value="Úlcera activa">Úlcera activa</option>
                          <option value="Alteración sensibilidad">Alteración sensibilidad</option>
                          <option value="Deformidad">Deformidad</option>
                          <option value="Cicatriz">Cicatriz</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Nota del hallazgo al hacer clic..."
                          value={lesionNoteDraft}
                          onChange={(e) => setLesionNoteDraft(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <FootAnatomicalDiagram
                  lesions={lesionDrafts}
                  interactive={roleDef.canEditClinical}
                  selectedFindingType={selectedFindingType}
                  onAddMarker={(foot, x, y) => {
                    setLesionDrafts((prev) => [
                      ...prev,
                      {
                        id: `les-${Date.now()}`,
                        foot,
                        x,
                        y,
                        zone: y < 35 ? `Zona antepié/ortejos (${x}%, ${y}%)` : y > 72 ? `Talón (${x}%, ${y}%)` : `Mediopié (${x}%, ${y}%)`,
                        findingType: selectedFindingType,
                        notes: lesionNoteDraft.trim() || `${selectedFindingType} marcada en esquema clínico durante control.`,
                      },
                    ]);
                  }}
                  onRemoveMarker={(markerId) => {
                    setLesionDrafts((prev) => prev.filter((m) => m.id !== markerId));
                  }}
                />
              </div>
            </Surface>
          )}

          {/* TAB 13: RETINOPATÍA */}
          {activeTab === 'retinopatia' && (
            <Surface className="p-4 space-y-4 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Flujo de Tamizaje y Seguimiento de Retinopatía Diabética
                </h3>
                <StatusIndicator
                  tone={retinalForm.gesStatus === 'Vencida' ? 'danger' : retinalForm.gesStatus === 'Próxima a vencer' ? 'warning' : 'success'}
                  label={`GES ${retinalForm.gesStatus}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-500">Estado flujo retinal</span>
                  <select
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.status}
                    onChange={(e) => setRetinalForm({ ...retinalForm, status: e.target.value as any })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {[
                      'Pendiente de indicación',
                      'Solicitado',
                      'Programado',
                      'Realizado',
                      'Resultado pendiente',
                      'Resultado informado',
                      'No evaluable',
                      'Derivado',
                      'Seguimiento completado',
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500">Tipo de examen</span>
                  <select
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.examType}
                    onChange={(e) => setRetinalForm({ ...retinalForm, examType: e.target.value as any })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option>Retinografía digital</option>
                    <option>Fondo de ojo oftalmológico</option>
                    <option>Pendiente</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500">Prestador / Red</span>
                  <input
                    type="text"
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.provider}
                    onChange={(e) => setRetinalForm({ ...retinalForm, provider: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500">Fecha examen</span>
                  <input
                    type="date"
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.examDate}
                    onChange={(e) => setRetinalForm({ ...retinalForm, examDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500">Grado / Hallazgo</span>
                  <input
                    type="text"
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.retinopathyGrade}
                    onChange={(e) => setRetinalForm({ ...retinalForm, retinopathyGrade: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500">Garantía GES</span>
                  <select
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.gesStatus}
                    onChange={(e) => setRetinalForm({ ...retinalForm, gesStatus: e.target.value as any })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option>Vigente</option>
                    <option>En plazo</option>
                    <option>Próxima a vencer</option>
                    <option>Vencida</option>
                    <option>No aplica</option>
                  </select>
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-slate-500">Resultado informado</span>
                  <input
                    type="text"
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.result}
                    onChange={(e) => setRetinalForm({ ...retinalForm, result: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500">Próximo tamizaje</span>
                  <input
                    type="date"
                    disabled={!roleDef.canEditClinical}
                    value={retinalForm.nextDueAt}
                    onChange={(e) => setRetinalForm({ ...retinalForm, nextDueAt: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
              </div>

              {roleDef.canEditClinical && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      const res = await pscvApi.saveRetinal(patient.id, {
                        ...retinalForm,
                        examDate: retinalForm.examDate || null,
                        nextDueAt: retinalForm.nextDueAt || null,
                      });
                      onPatientUpdated(res.patient);
                      notify('Tamizaje de retinopatía diabética guardado correctamente.');
                    } catch (err: any) {
                      notify(err.message);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 font-medium shadow-xs"
                >
                  Guardar Seguimiento Retinal
                </button>
              )}
            </Surface>
          )}

          {/* TAB 14: TRATAMIENTOS */}
          {activeTab === 'tratamientos' && (
            <div className="space-y-4 text-xs">
              <Surface className="overflow-hidden">
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Conciliación Farmacológica Activa & Continuidad FOFAR (Sin emisión legal de recetas)
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Seguimiento FOFAR, vigencia crónica y adherencia Morisky-Green
                  </span>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-3">Medicamento</th>
                      <th className="py-2.5 px-3">Dosis / Frecuencia</th>
                      <th className="py-2.5 px-3">Últ. / Próx. Retiro FOFAR</th>
                      <th className="py-2.5 px-3">Vigencia Receta</th>
                      <th className="py-2.5 px-3">Adherencia / Morisky</th>
                      <th className="py-2.5 px-3">Protocolo / Seguridad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {patient.medications.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-medium">{m.drugName}</td>
                        <td className="py-2.5 px-3">
                          {m.dose} · {m.frequency}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                          <div>{m.lastDispensedAt ?? 'Sin registro'}</div>
                          <div className="text-slate-500">Próx: {m.nextPickupDueAt ?? '—'}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[11px]">
                          {m.prescriptionExpiresAt ?? '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div>{m.adherence}</div>
                          {m.moriskyScore && (
                            <div className="text-[11px] text-slate-500">Morisky: {m.moriskyScore}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">
                          {m.contraindications || m.pharmaceuticalNote || m.heartsStep || 'Estándar'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </Surface>

              {(patient.pharmacyReviews?.length ?? 0) > 0 && (
                <Surface className="p-4 space-y-2.5">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Historial de Seguimiento Farmacoterapéutico (SFT / FOFAR)
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {patient.pharmacyReviews!.map((rev) => (
                      <div key={rev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-500">{rev.reviewedAt}</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{rev.reviewType}</span>
                            <span className="text-[11px] text-rose-700 dark:text-rose-300">
                              Morisky: {rev.moriskyResult}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-300">
                            <strong>PRM:</strong> {rev.prmDetected}
                          </div>
                          <div className="text-slate-500">
                            <strong>Intervención:</strong> {rev.interventionSummary}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 shrink-0 sm:text-right">
                          <div>{rev.reviewerName}</div>
                          <div>Retiro: {rev.pickupStatusAtReview}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Surface>
              )}

              {roleDef.canEditClinical && (
                <Surface className="p-4">
                  <h4 className="text-sm font-semibold mb-2">Registrar Conciliación Farmacológica</h4>
                  <form onSubmit={handleAddMed} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      placeholder="Medicamento (ej. Enalapril 10 mg)"
                      value={medForm.drugName}
                      onChange={(e) => setMedForm({ ...medForm, drugName: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      required
                    />
                    <input
                      type="text"
                      placeholder="Dosis (ej. 10 mg)"
                      value={medForm.dose}
                      onChange={(e) => setMedForm({ ...medForm, dose: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      required
                    />
                    <input
                      type="text"
                      placeholder="Frecuencia"
                      value={medForm.frequency}
                      onChange={(e) => setMedForm({ ...medForm, frequency: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Registrar
                    </button>
                  </form>
                </Surface>
              )}
            </div>
          )}

          {/* TAB 15: ECICEP */}
          {activeTab === 'ecicep' && (
            <Surface className="p-4 space-y-4 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Integración ECICEP y Plan de Cuidados Integrales
                  </h3>
                  <p className="text-slate-500">
                    Estrato: <strong>{patient.ecicep.stratum}</strong> · Condiciones crónicas: {patient.ecicep.chronicConditionsCount} · Gestor de caso: {patient.ecicep.caseManagerName}
                  </p>
                </div>
                {roleDef.canEditClinical && (
                  <div className="flex items-center gap-2">
                    <select
                      value={ecicepStratumDraft}
                      onChange={(e) => setEcicepStratumDraft(e.target.value as any)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="G0">G0</option>
                      <option value="G1">G1</option>
                      <option value="G2">G2</option>
                      <option value="G3">G3</option>
                    </select>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        const res = await pscvApi.saveEcicep(patient.id, {
                          stratum: ecicepStratumDraft,
                          carePlan: carePlanDraft,
                        });
                        onPatientUpdated(res.patient);
                        notify('Estratificación y Plan ECICEP guardados.');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors"
                    >
                      Guardar ECICEP
                    </button>
                  </div>
                )}
              </div>

              {(patient.palliativeCare || patient.homeboundCare) && (
                <div className="px-3.5 py-2.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200">
                  <strong>Adaptación ECICEP activa:</strong>{' '}
                  {patient.palliativeCare
                    ? 'Paciente en Programa de Cuidados Paliativos (se prioriza confort sintomático, curaciones y continuidad terapéutica evitando metas intensivas de HbA1c/LDL). '
                    : ''}
                  {patient.homeboundCare
                    ? 'Registra atención en modalidad domiciliaria / dependencia.'
                    : ''}
                </div>
              )}

              {carePlanDraft ? (
                <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="font-semibold">Plan de Cuidados ({carePlanDraft.status})</span>
                    <span className="text-slate-500 font-mono">Evaluación: {carePlanDraft.evaluationDate}</span>
                  </div>
                  <p><strong>Necesidades identificadas:</strong> {carePlanDraft.identifiedNeeds}</p>
                  <p><strong>Preferencias del paciente:</strong> {carePlanDraft.patientPreferences}</p>

                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="font-semibold">Objetivos e Intervenciones ({carePlanDraft.objectives.length})</div>
                    {carePlanDraft.objectives.map((o) => (
                      <div key={o.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div>
                          <div className="font-medium">{o.objectiveText}</div>
                          <div className="text-[11px] text-slate-500">
                            {o.intervention} · Resp: {o.responsibleName} · Plazo: {o.targetDate}
                          </div>
                        </div>
                        {roleDef.canEditClinical ? (
                          <select
                            value={o.complianceStatus}
                            onChange={(e) => {
                              const nextStatus = e.target.value as CarePlanObjective['complianceStatus'];
                              setCarePlanDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      objectives: prev.objectives.map((item) =>
                                        item.id === o.id ? { ...item, complianceStatus: nextStatus } : item
                                      ),
                                    }
                                  : null
                              );
                            }}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
                          >
                            <option value="Pendiente">Pendiente</option>
                            <option value="En curso">En curso</option>
                            <option value="Logrado">Logrado</option>
                            <option value="Reformulable">Reformulable</option>
                          </select>
                        ) : (
                          <StatusIndicator
                            tone={o.complianceStatus === 'Logrado' ? 'success' : 'info'}
                            label={o.complianceStatus}
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  {roleDef.canEditClinical && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        placeholder="Nuevo objetivo integral..."
                        value={newObjective.objectiveText}
                        onChange={(e) => setNewObjective({ ...newObjective, objectiveText: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 sm:col-span-2"
                      />
                      <input
                        type="text"
                        placeholder="Intervención..."
                        value={newObjective.intervention}
                        onChange={(e) => setNewObjective({ ...newObjective, intervention: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newObjective.objectiveText.trim()) return;
                          const obj: CarePlanObjective = {
                            id: `obj-${Date.now()}`,
                            objectiveText: newObjective.objectiveText.trim(),
                            intervention: newObjective.intervention.trim() || 'Consejería integral ECICEP',
                            responsibleName: newObjective.responsibleName,
                            targetDate: newObjective.targetDate,
                            complianceStatus: 'Pendiente',
                          };
                          setCarePlanDraft((prev) =>
                            prev ? { ...prev, objectives: [...prev.objectives, obj] } : null
                          );
                          setNewObjective({ ...newObjective, objectiveText: '', intervention: '' });
                        }}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl border border-indigo-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-medium"
                      >
                        <Plus className="w-3.5 h-3.5" /> Agregar objetivo
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <p className="text-slate-500">
                    Paciente en estrato {patient.ecicep.stratum} sin Plan de Cuidados Integrales activo.
                  </p>
                  {roleDef.canEditClinical && (
                    <button
                      type="button"
                      onClick={() =>
                        setCarePlanDraft({
                          id: `cp-${patient.id}-${Date.now()}`,
                          status: 'Activo',
                          identifiedNeeds: 'Seguimiento integral cardiovascular y educación de autocuidado.',
                          patientPreferences: 'Acordar controles coordinados con sector territorial.',
                          startedAt: cutDate,
                          evaluationDate: cutDate,
                          objectives: [],
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Iniciar Plan ECICEP
                    </button>
                  )}
                </div>
              )}
            </Surface>
          )}

          {/* TAB 16: AGENDA Y CONTINUIDAD */}
          {activeTab === 'agenda' && (
            <Surface className="p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Citas, Solicitudes y Procesos de Rescate ({patientAppointments.length} citas · {patientRescues.length} rescates)
              </h3>
              {patientAppointments.map((a) => (
                <div key={a.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">
                      {a.appointmentType} · {a.professionalName}
                    </div>
                    <div className="text-slate-500">
                      {a.scheduledAt ? `Agendada: ${a.scheduledAt.slice(0, 10)}` : `Sugerencia: ${a.suggestedAt || 'Pendiente'}`} · {a.notes}
                    </div>
                  </div>
                  <StatusIndicator tone={a.stage === 'Atención realizada' ? 'success' : 'info'} label={a.stage} />
                </div>
              ))}
              {patientRescues.map((r) => (
                <div key={r.id} className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20">
                  <div className="font-semibold">
                    Proceso de Rescate: {r.status} ({r.daysOverdue} días de atraso)
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Motivo: {r.reasonCategory} · Intentos: {r.attempts.length}
                  </div>
                </div>
              ))}
            </Surface>
          )}

          {/* TAB 17: DERIVACIONES Y GES */}
          {activeTab === 'derivaciones' && (
            <Surface className="p-4 space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  Derivaciones a Especialidad
                </h3>
                {patient.referrals.length === 0 ? (
                  <p className="text-slate-500">Sin derivaciones activas registradas.</p>
                ) : (
                  patient.referrals.map((r) => (
                    <div key={r.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 mb-1.5">
                      <strong>{r.specialty}</strong> → {r.destination} · {r.status} ({r.priority})
                      <div className="text-slate-500 mt-0.5">{r.reason}</div>
                    </div>
                  ))
                )}
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  Garantías Explícitas en Salud (GES)
                </h3>
                {patient.ges.map((g) => (
                  <div key={g.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between mb-1.5">
                    <span>
                      {g.problemName} ({g.guaranteeType})
                    </span>
                    <StatusIndicator
                      tone={g.status === 'Cumplida' || g.status === 'En plazo' ? 'success' : 'warning'}
                      label={g.status}
                    />
                  </div>
                ))}
              </div>
            </Surface>
          )}

          {/* TAB 18: HISTORIAL DE GESTIONES (LONGITUDINAL) */}
          {activeTab === 'gestiones' && (
            <Surface className="p-4 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Historial Longitudinal de Necesidades, Citas, Rescates y Gestiones ({longitudinalTimeline.length})
              </h3>
              {longitudinalTimeline.length === 0 ? (
                <p className="text-slate-500">Sin gestiones operativas registradas para este paciente.</p>
              ) : (
                <div className="space-y-2">
                  {longitudinalTimeline.map((ev) => (
                    <div key={ev.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] text-slate-500">{ev.date}</span>
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{ev.category}</span>
                          <span className="font-medium text-slate-900 dark:text-slate-100">{ev.title}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">{ev.detail}</p>
                      </div>
                      <StatusIndicator tone={ev.tone} label={ev.status} />
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          )}
        </>
      )}

      <ModalDialog
        open={Boolean(fhirJson)}
        onClose={() => setFhirJson(null)}
        title="Bundle HL7 FHIR R4 / CL Core (Integración pendiente)"
        subtitle="Preparación estructural interoperable — sin envío externo en ambiente demostrativo"
        maxWidthClass="max-w-2xl"
      >
        <pre className="overflow-auto p-3 rounded-lg bg-slate-950 text-indigo-300 text-[11px] font-mono max-h-[60vh]">
          {fhirJson}
        </pre>
      </ModalDialog>

      <ProgramStatusModal
        open={showStatusModal}
        patient={patient}
        defaultDate={cutDate}
        onClose={() => setShowStatusModal(false)}
        onUpdated={(res) => {
          onPatientUpdated(res.patient);
          const extras: string[] = [];
          if (res.cancelledAppointments > 0) extras.push(`${res.cancelledAppointments} cita(s) cerrada(s)`);
          if (res.closedRescues > 0) extras.push(`${res.closedRescues} rescate(s) cerrado(s)`);
          notify(
            `Estado actualizado a ${res.patient.programStatus}${
              extras.length > 0 ? ` (${extras.join(', ')})` : ''
            }.`
          );
        }}
      />
    </div>
  );
}

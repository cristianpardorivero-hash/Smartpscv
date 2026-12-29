import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Info,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DeterministicAlertEvaluated,
  DeterministicAlertSeverity,
  Patient,
  PatientCopilotClinicalOverrides,
  PatientCopilotStructuredResponse,
} from '../../shared/types';
import { pscvApi } from '../api';
import { SegmentedTabs, SkeletonRows, StatusIndicator, Surface } from '../components/ui';

interface PatientCopilotTabProps {
  patient: Patient;
  cutDate: string;
}

type SeverityFilter = 'TODAS' | DeterministicAlertSeverity;

const SEVERITY_META: Record<
  DeterministicAlertSeverity,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    subtleBg: string;
    icon: React.ReactNode;
  }
> = {
  CRITICA: {
    label: 'Crítica',
    shortLabel: 'Críticas',
    textClass: 'text-rose-700 dark:text-rose-400',
    subtleBg: 'bg-rose-50/70 dark:bg-rose-950/30',
    icon: <AlertOctagon className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />,
  },
  ALTA: {
    label: 'Alta',
    shortLabel: 'Altas',
    textClass: 'text-amber-700 dark:text-amber-400',
    subtleBg: 'bg-amber-50/60 dark:bg-amber-950/25',
    icon: <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />,
  },
  MEDIA: {
    label: 'Media',
    shortLabel: 'Medias',
    textClass: 'text-sky-700 dark:text-sky-400',
    subtleBg: 'bg-sky-50/50 dark:bg-sky-950/20',
    icon: <AlertCircle className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />,
  },
  BAJA: {
    label: 'Preventiva',
    shortLabel: 'Preventivas',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    subtleBg: 'bg-emerald-50/40 dark:bg-emerald-950/20',
    icon: <Info className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />,
  },
};

function formatRuleShortCode(ruleId: string): string {
  const match = ruleId.match(/^R\d+/i);
  return match ? match[0].toUpperCase() : ruleId;
}

function formatNormativeRef(ref: string): string {
  return ref
    .split('/')
    .map((part) =>
      part
        .trim()
        .replace(/_/g, ' ')
        .replace(/\bVIA\b/g, 'Vía')
        .replace(/\bOFICIO\b/g, 'Oficio')
        .replace(/\bMEMO\b/g, 'Memo')
        .replace(/\bDECRETO\b/g, 'Decreto')
        .replace(/\bALERTA\b/g, 'Alerta')
    )
    .join(' · ');
}

function buildEvolutionClipboardText(
  patient: Patient,
  cutDate: string,
  result: PatientCopilotStructuredResponse
): string {
  const evalDet = result.evaluacionDeterministica;
  const lines: string[] = [
    `EVALUACIÓN CLÍNICA PSCV (Corte ${cutDate})`,
    `Resumen: ${result.resumenClinico}`,
  ];

  if (evalDet && evalDet.alertas.length > 0) {
    lines.push('', 'Alertas y recomendaciones activas:');
    evalDet.alertas.forEach((a) => {
      const code = formatRuleShortCode(a.id);
      lines.push(`- [${code} · ${SEVERITY_META[a.severidad].label}] ${a.mensaje_clinico}`);
      lines.push(`  Conducta sugerida: ${a.accion_sugerida}`);
    });
  }

  if (result.metasYBrechas.length > 0) {
    lines.push('', 'Estado frente a metas MINSAL / CRM:');
    result.metasYBrechas.forEach((m) => {
      lines.push(`- ${m.parametro}: ${m.valorActual} (Meta: ${m.metaMinsal}) -> ${m.estado}`);
    });
  }

  if (evalDet && evalDet.garantiasGesSugeridas.length > 0) {
    lines.push('', `Garantías GES relacionadas: ${evalDet.garantiasGesSugeridas.join(', ')}`);
  }

  lines.push('', `Consejería entregada: ${result.consegeriaPaciente}`);
  return lines.join('\n');
}

export function PatientCopilotTab({ patient, cutDate }: PatientCopilotTabProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PatientCopilotStructuredResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAcuteContext, setShowAcuteContext] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('TODAS');
  const [checkedActions, setCheckedActions] = useState<Record<number, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<'evolucion' | 'consejeria' | null>(null);
  const [expandedRefs, setExpandedRefs] = useState<Record<string, boolean>>({});

  // Campos opcionales de consulta aguda / 2026 (re-evaluación automática)
  const [deshidratacionAguda, setDeshidratacionAguda] = useState(false);
  const [sintomasDob, setSintomasDob] = useState(false);
  const [sintomasCatabolicos, setSintomasCatabolicos] = useState(false);
  const [enDialisis, setEnDialisis] = useState(false);
  const [embarazoODeseo, setEmbarazoODeseo] = useState(false);
  const [cfsInput, setCfsInput] = useState('');
  const [potasioInput, setPotasioInput] = useState('');

  const requestSeqRef = useRef(0);

  const computedOverrides = useMemo<PatientCopilotClinicalOverrides | undefined>(() => {
    const parsedCfs = cfsInput.trim() ? Number(cfsInput.replace(',', '.')) : null;
    const parsedK = potasioInput.trim() ? Number(potasioInput.replace(',', '.')) : null;
    const overrides: PatientCopilotClinicalOverrides = {};
    let hasAny = false;

    if (deshidratacionAguda) {
      overrides.deshidratacion_aguda = true;
      hasAny = true;
    }
    if (sintomasDob) {
      overrides.sintomas_dano_organo_blanco = true;
      hasAny = true;
    }
    if (sintomasCatabolicos) {
      overrides.sintomas_catabolicos_dm = true;
      hasAny = true;
    }
    if (enDialisis) {
      overrides.en_dialisis = true;
      hasAny = true;
    }
    if (embarazoODeseo) {
      overrides.embarazo_o_deseo = true;
      hasAny = true;
    }
    if (parsedCfs !== null && Number.isFinite(parsedCfs) && parsedCfs >= 1 && parsedCfs <= 9) {
      overrides.escala_fragilidad_cfs = parsedCfs;
      hasAny = true;
    }
    if (parsedK !== null && Number.isFinite(parsedK) && parsedK >= 1.5 && parsedK <= 10) {
      overrides.potasio_meq_l = parsedK;
      hasAny = true;
    }

    return hasAny ? overrides : undefined;
  }, [
    cfsInput,
    deshidratacionAguda,
    enDialisis,
    embarazoODeseo,
    potasioInput,
    sintomasCatabolicos,
    sintomasDob,
  ]);

  const activeOverridesCount =
    (deshidratacionAguda ? 1 : 0) +
    (sintomasDob ? 1 : 0) +
    (sintomasCatabolicos ? 1 : 0) +
    (enDialisis ? 1 : 0) +
    (embarazoODeseo ? 1 : 0) +
    (cfsInput.trim() ? 1 : 0) +
    (potasioInput.trim() ? 1 : 0);

  const runEvaluation = useCallback(
    async (overridesToSend?: PatientCopilotClinicalOverrides) => {
      const seq = ++requestSeqRef.current;
      setErrorMsg(null);
      setLoading(true);
      try {
        const res = await pscvApi.queryPatientCopilot(patient.id, {
          cutDate,
          overrides: overridesToSend,
        });
        if (seq === requestSeqRef.current) {
          setResult(res.result);
        }
      } catch (err: unknown) {
        if (seq === requestSeqRef.current) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'No fue posible ejecutar la evaluación clínica determinística para este paciente.'
          );
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [patient.id, cutDate]
  );

  // Reinicia overrides y checklist al cambiar de paciente
  useEffect(() => {
    setDeshidratacionAguda(false);
    setSintomasDob(false);
    setSintomasCatabolicos(false);
    setEnDialisis(false);
    setEmbarazoODeseo(false);
    setCfsInput('');
    setPotasioInput('');
    setSeverityFilter('TODAS');
    setCheckedActions({});
    setExpandedRefs({});
  }, [patient.id]);

  // Re-evalúa automáticamente al cambiar paciente, corte o contexto agudo (con breve debounce para escritura)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      runEvaluation(computedOverrides);
    }, activeOverridesCount > 0 ? 180 : 0);
    return () => window.clearTimeout(timer);
  }, [patient.id, cutDate, computedOverrides, activeOverridesCount, runEvaluation]);

  const handleResetAcuteContext = () => {
    setDeshidratacionAguda(false);
    setSintomasDob(false);
    setSintomasCatabolicos(false);
    setEnDialisis(false);
    setEmbarazoODeseo(false);
    setCfsInput('');
    setPotasioInput('');
  };

  const handleCopy = async (kind: 'evolucion' | 'consejeria') => {
    if (!result) return;
    const text =
      kind === 'evolucion'
        ? buildEvolutionClipboardText(patient, cutDate, result)
        : result.consegeriaPaciente;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Fallback silencioso si el navegador restringe portapapeles en iframe
      setCopiedKey(null);
    }
  };

  const evalDet = result?.evaluacionDeterministica;
  const allAlerts: DeterministicAlertEvaluated[] = evalDet?.alertas ?? [];
  const filteredAlerts = useMemo(
    () =>
      severityFilter === 'TODAS'
        ? allAlerts
        : allAlerts.filter((a) => a.severidad === severityFilter),
    [allAlerts, severityFilter]
  );

  const reviewedActionsCount = useMemo(
    () => Object.values(checkedActions).filter(Boolean).length,
    [checkedActions]
  );

  const totalActions = result?.planCuidadosSugerido.length ?? 0;

  return (
    <div className="space-y-5 text-xs">
      {/* Compact Clinical Action Bar — clean neutral surface, single focal CTA */}
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display">
              Asistente Clínico Determinístico · {patient.fullName}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Corte <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">{cutDate}</strong></span>
              <span aria-hidden="true">·</span>
              <span>26 reglas MINSAL / HEARTS 2.0 / CRM / GES 2026</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Ejecución local sin conexión externa
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAcuteContext((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showAcuteContext || activeOverridesCount > 0
                  ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>
                Contexto de consulta{activeOverridesCount > 0 ? ` (${activeOverridesCount})` : ''}
              </span>
              {showAcuteContext ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => runEvaluation(computedOverrides)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>

            <button
              type="button"
              disabled={!result}
              onClick={() => handleCopy('evolucion')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedKey === 'evolucion' ? (
                <>
                  <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Copiar para ficha</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Live Acute Context Panel — instant auto-recalculation, no nested cards */}
        {showAcuteContext && (
          <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Active hallazgos del box o valores del día para simular reglas en tiempo real sin modificar el historial.
              </p>
              {activeOverridesCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetAcuteContext}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restablecer campos</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2.5">
              <label className="flex items-center gap-2.5 py-1.5 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deshidratacionAguda}
                  onChange={(e) => setDeshidratacionAguda(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Deshidratación, vómitos o diarrea aguda</span>
              </label>

              <label className="flex items-center gap-2.5 py-1.5 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sintomasDob}
                  onChange={(e) => setSintomasDob(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Síntomas de daño a órgano blanco</span>
              </label>

              <label className="flex items-center gap-2.5 py-1.5 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sintomasCatabolicos}
                  onChange={(e) => setSintomasCatabolicos(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Síntomas catabólicos de diabetes</span>
              </label>

              <label className="flex items-center gap-2.5 py-1.5 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enDialisis}
                  onChange={(e) => setEnDialisis(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Paciente en diálisis (HD / PD)</span>
              </label>

              <label className="flex items-center gap-2.5 py-1.5 text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={embarazoODeseo}
                  onChange={(e) => setEmbarazoODeseo(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Embarazo o deseo gestacional</span>
              </label>

              <div className="flex items-center gap-2.5">
                <label className="flex-1 min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Potasio (mEq/L)
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ej. 5,8"
                    value={potasioInput}
                    onChange={(e) => setPotasioInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <label className="flex-1 min-w-0">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Fragilidad CFS (1–9)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Ej. 6"
                    value={cfsInput}
                    onChange={(e) => setCfsInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </Surface>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => runEvaluation(computedOverrides)}
            className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-medium whitespace-nowrap cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading && !result && (
        <Surface>
          <SkeletonRows rows={6} />
        </Surface>
      )}

      {result && (
        <div className="space-y-5">
          {/* Urgent Red Flag Banner — only displayed when R01–R03 triggers */}
          {evalDet?.requiereEvaluacionUrgente && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-700 dark:bg-rose-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertOctagon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <div className="font-bold text-sm">
                    Bandera roja activa: requiere evaluación médica prioritaria o derivación a Urgencias
                  </div>
                  <p className="text-rose-100 text-xs leading-relaxed">
                    Revise inmediatamente las alertas críticas destacadas al inicio del listado.
                  </p>
                </div>
              </div>
              {severityFilter !== 'CRITICA' && (
                <button
                  type="button"
                  onClick={() => setSeverityFilter('CRITICA')}
                  className="px-3.5 py-2 rounded-xl bg-white text-rose-800 hover:bg-rose-50 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver solo críticas ({evalDet.conteoPorSeveridad.CRITICA})
                </button>
              )}
            </div>
          )}

          {/* Main 2-Column Clinical Consultation Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Primary Column (7 cols): Filtered Clinical Alerts + MINSAL Goals Table */}
            <div className="lg:col-span-7 space-y-5">
              <Surface className="overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                      Alertas clínicas activadas
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Ordenadas por prioridad clínica · Seleccione una severidad para filtrar
                    </p>
                  </div>

                  {evalDet && (
                    <SegmentedTabs<SeverityFilter>
                      value={severityFilter}
                      onChange={setSeverityFilter}
                      items={[
                        { id: 'TODAS', label: 'Todas', count: allAlerts.length },
                        { id: 'CRITICA', label: 'Críticas', count: evalDet.conteoPorSeveridad.CRITICA },
                        { id: 'ALTA', label: 'Altas', count: evalDet.conteoPorSeveridad.ALTA },
                        { id: 'MEDIA', label: 'Medias', count: evalDet.conteoPorSeveridad.MEDIA },
                        { id: 'BAJA', label: 'Preventivas', count: evalDet.conteoPorSeveridad.BAJA },
                      ]}
                    />
                  )}
                </div>

                {filteredAlerts.length === 0 ? (
                  <div className="px-5 py-8 text-center space-y-2">
                    <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      {allAlerts.length === 0
                        ? 'Sin alertas clínicas activas al corte actual'
                        : 'Sin alertas en la severidad seleccionada'}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      {allAlerts.length === 0
                        ? 'Ninguna de las 26 reglas MINSAL / HEARTS 2.0 / CRM / GES 2026 se activó con los registros vigentes.'
                        : 'Puede volver a la vista completa para revisar las demás alertas detectadas.'}
                    </p>
                    {severityFilter !== 'TODAS' && (
                      <button
                        type="button"
                        onClick={() => setSeverityFilter('TODAS')}
                        className="mt-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
                      >
                        Mostrar todas ({allAlerts.length})
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAlerts.map((alerta) => {
                      const sev = SEVERITY_META[alerta.severidad];
                      const shortCode = formatRuleShortCode(alerta.id);
                      const isRefExpanded = Boolean(expandedRefs[alerta.id]);
                      return (
                        <li
                          key={alerta.id}
                          className={`px-5 py-4 transition-colors ${
                            alerta.severidad === 'CRITICA' ? sev.subtleBg : ''
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5">{sev.icon}</div>
                            <div className="flex-1 min-w-0 space-y-1.5">
                              {/* Clean unboxed metadata kicker with typographic separators */}
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                <span className={`font-semibold ${sev.textClass}`}>
                                  {sev.label}
                                </span>
                                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300">
                                  {shortCode}
                                </span>
                                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-slate-600 dark:text-slate-400 font-medium">
                                  {alerta.categoria}
                                </span>
                                {alerta.garantia_ges_asociada && (
                                  <>
                                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                                      {alerta.garantia_ges_asociada}
                                    </span>
                                  </>
                                )}
                              </div>

                              <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                                {alerta.mensaje_clinico}
                              </p>

                              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  Conducta sugerida:{' '}
                                </span>
                                {alerta.accion_sugerida}
                              </p>

                              <div className="pt-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRefs((prev) => ({
                                      ...prev,
                                      [alerta.id]: !prev[alerta.id],
                                    }))
                                  }
                                  className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                                >
                                  {isRefExpanded ? 'Ocultar respaldo normativo' : 'Ver respaldo normativo'}
                                </button>
                                {isRefExpanded && (
                                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    {formatNormativeRef(alerta.referencia_guia)}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Surface>

              {/* Goals & Gaps Table — clean high-density clinical grid */}
              <Surface className="overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                      Metas y brechas MINSAL / CRM 2026
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Comparación de valores vigentes frente a objetivos individualizados
                    </p>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {result.metasYBrechas.length} parámetros
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-[11px] text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4 font-semibold">Parámetro</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Valor actual</th>
                        <th className="py-2.5 px-4 font-semibold">Meta MINSAL / 2026</th>
                        <th className="py-2.5 px-4 font-semibold">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.metasYBrechas.map((item, idx) => {
                        const tone =
                          item.estado === 'Compensado'
                            ? 'success'
                            : item.estado === 'Descompensado'
                            ? 'danger'
                            : 'warning';
                        return (
                          <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                              {item.parametro}
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200">
                              {item.valorActual}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                              {item.metaMinsal}
                            </td>
                            <td className="py-2.5 px-4">
                              <StatusIndicator tone={tone} label={item.estado} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Surface>
            </div>

            {/* Secondary Column (5 cols): Executive Summary, Interactive Care Plan Checklist & Patient Counseling */}
            <div className="lg:col-span-5 space-y-5">
              {/* Executive Synthesis & GES Guarantees */}
              <Surface className="p-5 space-y-3">
                <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                  Síntesis clínica del caso
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {result.resumenClinico}
                </p>

                {evalDet && evalDet.garantiasGesSugeridas.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Garantías GES 2026 aplicables
                    </div>
                    <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                      {evalDet.garantiasGesSugeridas.join(' · ')}
                    </div>
                  </div>
                )}
              </Surface>

              {/* Interactive Consultation Checklist */}
              <Surface className="overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                      Plan de acciones en consulta
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Marque cada conducta revisada durante la atención
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {reviewedActionsCount}/{totalActions}
                  </span>
                </div>

                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.planCuidadosSugerido.map((action, idx) => {
                    const isChecked = Boolean(checkedActions[idx]);
                    const cleanedAction = action.replace(/^\[[^\]]+\]\s*/, '');
                    return (
                      <li key={idx}>
                        <label className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors">
                          <span
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setCheckedActions((prev) => ({ ...prev, [idx]: !prev[idx] }))
                              }
                              className="sr-only"
                            />
                            {isChecked && <Check className="w-3 h-3" strokeWidth={3} />}
                          </span>
                          <span
                            className={`text-xs leading-relaxed ${
                              isChecked
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {cleanedAction}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </Surface>

              {/* Patient Counseling with 1-Click Copy */}
              <Surface className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                    Consejería para el paciente
                  </h4>
                  <button
                    type="button"
                    onClick={() => handleCopy('consejeria')}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'consejeria' ? (
                      <>
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Copiada</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar texto</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {result.consegeriaPaciente}
                </p>
              </Surface>
            </div>
          </div>

          {/* Quiet Normative Disclaimer Footer */}
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            {result.avisoClinico && <p className="leading-relaxed">{result.avisoClinico}</p>}
            <p>
              Respaldo normativo: {formatNormativeRef(result.fuenteNormativa)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

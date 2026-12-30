import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  Info,
  RefreshCw,
  Send,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { pscvApi } from '../api';
import { evaluatePatientsRedFlags } from '../../shared/pscvDeterministicCopilot';
import { CopilotStructuredResponse, Patient, PrivacyGovernanceConfig, RoleDefinition } from '../../shared/types';
import { ModuleHeader, SkeletonRows, Surface } from '../components/ui';
import {
  cleanDisplayRuleIds,
  CopilotSeverity,
  parseCopilotReport,
} from './copilotReportParser';

interface QuickTopic {
  id: string;
  label: string;
  query: string;
}

const QUICK_TOPICS: QuickTopic[] = [
  {
    id: 'prioridad',
    label: 'Resumen prioritario',
    query: '¿Qué grupos, brechas de compensación y prioridades requieren seguimiento integral actualmente?',
  },
  {
    id: 'banderas_rojas',
    label: 'Banderas rojas',
    query: '¿Qué pacientes presentan banderas rojas urgentes (R01–R03) y alertas críticas activas?',
  },
  {
    id: 'seguridad',
    label: 'Seguridad farmacológica',
    query: '¿Qué alertas de seguridad farmacológica existen (Glibenclamida, doble bloqueo SRAA, Vildagliptina)?',
  },
  {
    id: 'renal',
    label: 'Evaluación renal (ERC)',
    query: '¿Cuántos pacientes requieren completar evaluación renal o presentan ERC avanzada?',
  },
  {
    id: 'metas',
    label: 'Metas HTA / DM2 / LDL',
    query: '¿Cómo está la compensación de HTA, DM2 y LDL en la cohorte activa?',
  },
  {
    id: 'tamizajes',
    label: 'Pie y Fondo de Ojo',
    query: '¿Cuántos usuarios tienen pendiente pie diabético o fondo de ojo?',
  },
  {
    id: 'sectores',
    label: 'Sectores y brechas',
    query: '¿Qué sector concentra mayores necesidades asistenciales y brechas?',
  },
  {
    id: 'tabaco',
    label: 'Tabaco GES 90',
    query: '¿Cuántos fumadores ≥25 años son elegibles para cesación tabáquica GES 90?',
  },
  {
    id: 'normativa',
    label: 'Reglas y GES 2026',
    query: '¿Qué reglas normativas y garantías GES 2026 están activas en el motor?',
  },
];

function buildCohortClipboardText(question: string, response: CopilotStructuredResponse): string {
  const lines = [
    `INFORME PSCV COPILOT (Corte ${response.fechaCorte})`,
    `Consulta: ${question}`,
    '',
    'Síntesis:',
    cleanDisplayRuleIds(response.resumen),
    '',
    'Indicadores y datos utilizados:',
    ...response.datosUtilizados.map((d) => `- ${cleanDisplayRuleIds(d)}`),
    '',
    'Acciones sugeridas para el equipo:',
    ...response.accionesSugeridas.map((a) => `- ${cleanDisplayRuleIds(a)}`),
    '',
    `Fuente normativa: ${response.fuenteNormativa}`,
  ];
  return lines.join('\n');
}

function getMetricBarClass(pct: number): string {
  if (pct >= 70) return 'bg-emerald-600 dark:bg-emerald-400';
  if (pct >= 45) return 'bg-amber-500 dark:bg-amber-400';
  return 'bg-rose-600 dark:bg-rose-500';
}

function getMetricTextClass(pct: number): string {
  if (pct >= 70) return 'text-emerald-700 dark:text-emerald-400';
  if (pct >= 45) return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

function getSeverityTextClass(sev: CopilotSeverity): string {
  if (sev === 'CRITICA') return 'text-rose-700 dark:text-rose-400';
  if (sev === 'ALTA') return 'text-amber-700 dark:text-amber-400';
  if (sev === 'MEDIA') return 'text-indigo-700 dark:text-indigo-400';
  if (sev === 'BAJA') return 'text-emerald-700 dark:text-emerald-400';
  return 'text-slate-600 dark:text-slate-400';
}

function renderActionIcon(sev: CopilotSeverity, isGesReview: boolean) {
  if (sev === 'CRITICA') {
    return <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />;
  }
  if (sev === 'ALTA') {
    return <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />;
  }
  if (isGesReview || sev === 'INFO') {
    return <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />;
  }
  return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />;
}

function formatActionBody(text: string): React.ReactNode {
  if (!text.includes('→')) return text;
  const segments = text.split('→').map((s) => s.trim()).filter(Boolean);
  if (segments.length <= 2) return text;
  return (
    <span className="inline">
      {segments.map((seg, idx) => (
        <React.Fragment key={idx}>
          <span>{seg}</span>
          {idx < segments.length - 1 && (
            <span className="mx-1.5 text-slate-400 dark:text-slate-500 font-mono" aria-hidden="true">
              →
            </span>
          )}
        </React.Fragment>
      ))}
    </span>
  );
}

export function CopilotView({
  institutionId,
  sectorId,
  cutDate,
  patients = [],
  roleDef,
  privacyPolicy,
  offlineIntranetMode = false,
  onOpenQuickPatient,
}: {
  institutionId: string;
  sectorId: string;
  cutDate: string;
  patients?: Patient[];
  roleDef?: RoleDefinition;
  privacyPolicy?: PrivacyGovernanceConfig;
  offlineIntranetMode?: boolean;
  onOpenQuickPatient?: (patientId: string) => void;
}) {
  const [question, setQuestion] = useState('');
  const [activeTopicId, setActiveTopicId] = useState<string>('prioridad');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dlpBanner, setDlpBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [redFlagRuleFilter, setRedFlagRuleFilter] = useState<string>('ALL');
  const [exportingRedFlags, setExportingRedFlags] = useState(false);
  const [redFlagExportNotice, setRedFlagExportNotice] = useState<string | null>(null);
  const [reportViewMode, setReportViewMode] = useState<'estructurada' | 'texto'>('estructurada');
  const [findingSevFilter, setFindingSevFilter] = useState<'ALL' | CopilotSeverity>('ALL');
  const [history, setHistory] = useState<
    { id: string; topicLabel: string; question: string; timestamp: string; response: CopilotStructuredResponse }[]
  >([]);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  const reqSeqRef = useRef(0);
  const canUseCopilot = roleDef ? roleDef.canViewClinicalDetail : true;
  const canShowNominalList = canUseCopilot && roleDef?.code !== 'SOME' && patients.length > 0;
  const canExportNominal = roleDef ? roleDef.canExportNominal : true;
  const dlpMode = privacyPolicy?.dlpMode ?? 'BLOQUEAR';

  const redFlagSummaries = useMemo(
    () => (canShowNominalList ? evaluatePatientsRedFlags(patients, cutDate) : []),
    [canShowNominalList, patients, cutDate]
  );
  const urgentRedFlagCount = useMemo(
    () => redFlagSummaries.filter((r) => r.requiereEvaluacionUrgente).length,
    [redFlagSummaries]
  );
  const redFlagRuleOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of redFlagSummaries) {
      for (const a of entry.criticalAlerts) {
        const code = a.id.slice(0, 3);
        counts.set(code, (counts.get(code) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [redFlagSummaries]);

  const filteredRedFlagSummaries = useMemo(() => {
    if (redFlagRuleFilter === 'ALL') return redFlagSummaries;
    if (redFlagRuleFilter === 'URGENT') {
      return redFlagSummaries.filter((r) => r.requiereEvaluacionUrgente);
    }
    return redFlagSummaries.filter((r) =>
      r.criticalAlerts.some((a) => a.id.startsWith(redFlagRuleFilter))
    );
  }, [redFlagSummaries, redFlagRuleFilter]);

  const runQuery = useCallback(
    async (qText: string, topicId: string, topicLabel: string, clearInput = false) => {
      const trimmed = qText.trim();
      if (!trimmed || !canUseCopilot) return;
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setError(null);
      setDlpBanner(null);
      setActiveTopicId(topicId);
      try {
        const res = await pscvApi.queryCopilot({
          question: trimmed,
          institutionId,
          sectorId,
          cutDate,
        });
        if (seq !== reqSeqRef.current) return;

        if (res.dlpNotice) {
          setDlpBanner(
            `Filtro de privacidad (${res.dlpNotice.mode}): se redactaron ${res.dlpNotice.redactedCount} dato(s) identificatorio(s) (${res.dlpNotice.detectedTypes.join(
              ', '
            )}).`
          );
        }

        const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const timestamp = new Date().toLocaleTimeString('es-CL', {
          hour: '2-digit',
          minute: '2-digit',
        });

        setHistory((prev) => [
          { id: entryId, topicLabel, question: trimmed, timestamp, response: res.result },
          ...prev.slice(0, 11),
        ]);
        setSelectedHistoryId(entryId);
        if (clearInput) setQuestion('');
      } catch (err: unknown) {
        if (seq === reqSeqRef.current) {
          setError(
            err instanceof Error ? err.message : 'No fue posible obtener respuesta de PSCV Copilot.'
          );
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [canUseCopilot, cutDate, institutionId, sectorId]
  );

  // Carga inmediata del resumen prioritario al abrir el módulo o cambiar ámbito/fecha de corte
  useEffect(() => {
    if (!canUseCopilot) return;
    const initialTopic = QUICK_TOPICS[0];
    runQuery(initialTopic.query, initialTopic.id, initialTopic.label, false);
  }, [canUseCopilot, institutionId, sectorId, cutDate, runQuery]);

  const activeItem =
    history.find((h) => h.id === selectedHistoryId) ?? history[0] ?? null;

  useEffect(() => {
    setFindingSevFilter('ALL');
  }, [activeItem?.id]);

  const parsedReport = useMemo(
    () => (activeItem ? parseCopilotReport(activeItem.response) : null),
    [activeItem]
  );

  const visibleFindings = useMemo(() => {
    if (!parsedReport) return [];
    if (findingSevFilter === 'ALL') return parsedReport.ruleFindings;
    return parsedReport.ruleFindings.filter((r) => r.severity === findingSevFilter);
  }, [parsedReport, findingSevFilter]);

  const visibleActions = useMemo(() => {
    if (!parsedReport) return [];
    if (findingSevFilter === 'ALL') return parsedReport.actions;
    return parsedReport.actions.filter((a) => a.severity === findingSevFilter);
  }, [parsedReport, findingSevFilter]);

  const hasMultipleSeverities = useMemo(() => {
    if (!parsedReport) return false;
    return new Set(parsedReport.ruleFindings.map((r) => r.severity)).size > 1;
  }, [parsedReport]);

  const showRedFlagsPanel =
    canShowNominalList &&
    (activeTopicId === 'banderas_rojas' ||
      (activeItem !== null &&
        /bandera.*roja|alerta.*critica|\br01\b|\br02\b|\br03\b/i.test(activeItem.question)));

  const handleCopyReport = async () => {
    if (!activeItem) return;
    try {
      await navigator.clipboard.writeText(
        buildCohortClipboardText(activeItem.question, activeItem.response)
      );
      setCopiedId(activeItem.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  };

  const handleDownloadReport = () => {
    if (!activeItem) return;
    const text = buildCohortClipboardText(activeItem.question, activeItem.response);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `informe_pscv_copilot_${activeItem.response.fechaCorte}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={<Stethoscope className="w-5 h-5" />}
        title="PSCV Copilot"
        description={`Análisis determinístico local al corte ${cutDate} · 26 reglas MINSAL / HEARTS 2.0 / CRM / GES 2026 · Sin transferencia externa`}
        actions={
          activeItem && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar .txt</span>
              </button>
              <button
                type="button"
                onClick={handleCopyReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === activeItem.id ? (
                  <>
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>Informe copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar informe</span>
                  </>
                )}
              </button>
            </div>
          )
        }
      />

      {!canUseCopilot && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2.5"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            Su perfil ({roleDef?.name}) no tiene autorización para consultar PSCV Copilot conforme al principio de
            mínimo privilegio.
          </span>
        </div>
      )}

      {/* Search & Quick Clinical Topic Selector */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Temas de análisis rápido">
          {QUICK_TOPICS.map((topic) => {
            const isActive = activeTopicId === topic.id;
            const isRedFlagTab = topic.id === 'banderas_rojas';
            return (
              <button
                key={topic.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                disabled={loading || !canUseCopilot}
                onClick={() => runQuery(topic.query, topic.id, topic.label, false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                  isActive
                    ? isRedFlagTab
                      ? 'bg-rose-700 text-white dark:bg-rose-600'
                      : 'bg-slate-900 text-white dark:bg-indigo-600'
                    : isRedFlagTab
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/70 hover:bg-rose-100/80 dark:hover:bg-rose-950/70'
                    : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700/80'
                }`}
              >
                {isRedFlagTab && (
                  <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{topic.label}</span>
                {isRedFlagTab && canShowNominalList && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold tabular-nums leading-none ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-rose-200/80 dark:bg-rose-900/80 text-rose-900 dark:text-rose-100'
                    }`}
                  >
                    {redFlagSummaries.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runQuery(question, 'personalizada', 'Consulta personalizada', true);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={question}
            disabled={!canUseCopilot}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Escriba una consulta agregada sobre cohorte, brechas renales, HTA, DM2, seguridad farmacológica o GES 2026..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || !canUseCopilot || question.trim().length < 3}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white font-semibold text-xs hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{loading ? 'Analizando...' : 'Consultar'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
            Ejecución 100% local {offlineIntranetMode ? '(Intranet aislada)' : '(sin red externa)'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Solo estadísticas agregadas sin datos personales</span>
          <span aria-hidden="true">·</span>
          <span>Protección DLP activa ({dlpMode})</span>
        </div>
      </Surface>

      {dlpBanner && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>{dlpBanner}</div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      {loading && !activeItem && (
        <Surface>
          <SkeletonRows rows={6} />
        </Surface>
      )}

      {/* Main Workspace: Active Report + Recent Query History Sidebar */}
      {activeItem && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={history.length > 1 ? 'lg:col-span-9 space-y-5' : 'lg:col-span-12 space-y-5'}>
            <Surface className="overflow-hidden">
              {/* Report Header */}
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                      {activeItem.topicLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Corte {activeItem.response.fechaCorte}</span>
                    {parsedReport?.scope?.establishment && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{parsedReport.scope.establishment}</span>
                      </>
                    )}
                    {parsedReport?.scope?.sector && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{parsedReport.scope.sector}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{activeItem.timestamp}</span>
                  </div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 tracking-tight text-balance">
                    {activeItem.question}
                  </h3>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {loading && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Actualizando</span>
                    </span>
                  )}
                  <div
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px]"
                    role="group"
                    aria-label="Modo de visualización del informe"
                  >
                    <button
                      type="button"
                      onClick={() => setReportViewMode('estructurada')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                        reportViewMode === 'estructurada'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Estructurada
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportViewMode('texto')}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                        reportViewMode === 'texto'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Compacta
                    </button>
                  </div>
                </div>
              </div>

              {reportViewMode === 'texto' || !parsedReport ? (
                <div className="p-5 space-y-5 text-xs">
                  <p className="text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 max-w-4xl">
                    {cleanDisplayRuleIds(activeItem.response.resumen)}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <div className="space-y-2.5">
                      <h4 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                        Indicadores y hallazgos evaluados
                      </h4>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {activeItem.response.datosUtilizados.map((d, i) => (
                          <li
                            key={i}
                            className="py-2 first:pt-0 text-xs text-slate-700 dark:text-slate-300 leading-relaxed tabular-nums"
                          >
                            {cleanDisplayRuleIds(d)}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2.5">
                      <h4 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                        Acciones sugeridas para evaluación del equipo
                      </h4>
                      <ul className="space-y-2.5">
                        {activeItem.response.accionesSugeridas.map((a, i) => (
                          <li
                            key={i}
                            className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                          >
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{cleanDisplayRuleIds(a)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <div>
                      <strong className="text-slate-700 dark:text-slate-300">Fuente normativa: </strong>
                      {activeItem.response.fuenteNormativa}
                    </div>
                    <div>
                      <strong className="text-slate-700 dark:text-slate-300">Alcance: </strong>
                      {activeItem.response.limitaciones}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {/* Synthesis Prose + Compact Severity Strip */}
                  <div className="px-5 py-4 space-y-4">
                    <p className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200 max-w-5xl">
                      {cleanDisplayRuleIds(activeItem.response.resumen)}
                    </p>

                    {(parsedReport.scope || parsedReport.severity) && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                        {parsedReport.scope?.evaluatedUsers !== undefined && (
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Cohorte evaluada
                            </div>
                            <div className="mt-0.5 flex items-baseline gap-1.5">
                              <span className="font-display font-bold text-lg text-slate-900 dark:text-slate-50 tabular-nums">
                                {parsedReport.scope.evaluatedUsers}
                              </span>
                              {parsedReport.scope.historicalUsers !== undefined && (
                                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                  / {parsedReport.scope.historicalUsers}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                        {parsedReport.severity && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setFindingSevFilter((prev) => (prev === 'CRITICA' ? 'ALL' : 'CRITICA'))
                              }
                              className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-md"
                            >
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-rose-700 dark:group-hover:text-rose-400 transition-colors">
                                Banderas rojas
                              </div>
                              <div className="mt-0.5 font-display font-bold text-lg text-rose-700 dark:text-rose-400 tabular-nums">
                                {parsedReport.severity.urgentRedFlags}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFindingSevFilter((prev) => (prev === 'CRITICA' ? 'ALL' : 'CRITICA'))
                              }
                              className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-md"
                            >
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-rose-700 dark:group-hover:text-rose-400 transition-colors">
                                Alertas críticas
                              </div>
                              <div className="mt-0.5 font-display font-bold text-lg text-rose-700 dark:text-rose-400 tabular-nums">
                                {parsedReport.severity.critica}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFindingSevFilter((prev) => (prev === 'ALTA' ? 'ALL' : 'ALTA'))
                              }
                              className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
                            >
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors">
                                Alertas altas
                              </div>
                              <div className="mt-0.5 font-display font-bold text-lg text-amber-700 dark:text-amber-400 tabular-nums">
                                {parsedReport.severity.alta}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFindingSevFilter((prev) => (prev === 'MEDIA' ? 'ALL' : 'MEDIA'))
                              }
                              className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
                            >
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-400 transition-colors">
                                Alertas medias
                              </div>
                              <div className="mt-0.5 font-display font-bold text-lg text-indigo-700 dark:text-indigo-400 tabular-nums">
                                {parsedReport.severity.media}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFindingSevFilter((prev) => (prev === 'BAJA' ? 'ALL' : 'BAJA'))
                              }
                              className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md"
                            >
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                                Preventivas
                              </div>
                              <div className="mt-0.5 font-display font-bold text-lg text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {parsedReport.severity.baja}
                              </div>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clinical KPI Progress Strip */}
                  {(parsedReport.metrics.length > 0 || parsedReport.continuity) && (
                    <div className="px-5 py-4 bg-slate-50/45 dark:bg-slate-950/30 space-y-3">
                      {parsedReport.metrics.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
                          {parsedReport.metrics.map((m) => (
                            <div key={m.label} className="space-y-1.5 min-w-0">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                                  {m.label}
                                </span>
                                <div className="flex items-baseline gap-1.5 shrink-0 font-mono tabular-nums">
                                  <span className={`font-bold text-sm ${getMetricTextClass(m.pct)}`}>
                                    {m.pct}%
                                  </span>
                                  {m.fraction && (
                                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                      {m.fraction}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${getMetricBarClass(m.pct)}`}
                                  style={{ width: `${Math.max(m.pct > 0 ? 3 : 0, Math.min(100, m.pct))}%` }}
                                />
                              </div>
                              {m.note && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {m.note}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {parsedReport.continuity && (
                        <div
                          className={`flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-400 ${
                            parsedReport.metrics.length > 0
                              ? 'pt-3 border-t border-slate-200/70 dark:border-slate-800'
                              : ''
                          }`}
                        >
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            Continuidad del cuidado:
                          </span>
                          <span className="tabular-nums">
                            <strong className="font-mono text-rose-700 dark:text-rose-400">
                              {parsedReport.continuity.missedPatients}
                            </strong>{' '}
                            inasistentes ({parsedReport.continuity.missedPct}%)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            <strong className="font-mono text-amber-700 dark:text-amber-400">
                              {parsedReport.continuity.inRescue}
                            </strong>{' '}
                            en rescate
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            <strong className="font-mono text-slate-900 dark:text-slate-100">
                              {parsedReport.continuity.openNeeds}
                            </strong>{' '}
                            necesidades abiertas
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Structured Sector Table (Sectores y brechas) */}
                  {parsedReport.sectorRows.length > 0 && (
                    <div className="px-5 py-4 space-y-2.5">
                      <h4 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                        Comparación territorial por sector
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                              <th className="py-2 pr-3 font-medium">Sector</th>
                              <th className="py-2 px-3 text-right font-medium">Activos</th>
                              <th className="py-2 px-3 text-right font-medium">HTA</th>
                              <th className="py-2 px-3 text-right font-medium">DM2</th>
                              <th className="py-2 px-3 text-right font-medium">Renal</th>
                              <th className="py-2 pl-3 text-right font-medium">Inasistentes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {parsedReport.sectorRows.map((row) => (
                              <tr key={row.sector} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                                  {row.sector}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {row.active}
                                </td>
                                <td className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${getMetricTextClass(row.htaPct)}`}>
                                  {row.htaPct}%
                                </td>
                                <td className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${getMetricTextClass(row.dm2Pct)}`}>
                                  {row.dm2Pct}%
                                </td>
                                <td className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${getMetricTextClass(row.renalPct)}`}>
                                  {row.renalPct}%
                                </td>
                                <td className={`py-2 pl-3 text-right font-mono font-semibold tabular-nums ${row.missed > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                                  {row.missed}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Structured Trend Table (Evolución mensual) */}
                  {parsedReport.trendRows.length > 0 && (
                    <div className="px-5 py-4 space-y-2.5">
                      <h4 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                        Evolución histórica mensual
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                              <th className="py-2 pr-3 font-medium">Mes</th>
                              <th className="py-2 px-3 text-right font-medium">Activos</th>
                              <th className="py-2 px-3 text-right font-medium">HTA compensada</th>
                              <th className="py-2 pl-3 text-right font-medium">DM2 compensada</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                            {parsedReport.trendRows.map((row) => (
                              <tr key={row.month} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                                  {row.month}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {row.activeCount}
                                </td>
                                <td className={`py-2 px-3 text-right font-mono font-semibold tabular-nums ${getMetricTextClass(row.htaPct)}`}>
                                  {row.htaPct}%
                                </td>
                                <td className={`py-2 pl-3 text-right font-mono font-semibold tabular-nums ${getMetricTextClass(row.dm2Pct)}`}>
                                  {row.dm2Pct}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Two-Column Actionable Findings & Prioritized Actions */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800">
                    {/* Left: Rule Findings */}
                    <div className="lg:col-span-5 px-5 py-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                          Hallazgos por regla
                          {parsedReport.ruleFindings.length > 0 && (
                            <span className="ml-1.5 font-mono font-normal text-slate-400 tabular-nums">
                              ({visibleFindings.length})
                            </span>
                          )}
                        </h4>
                        {hasMultipleSeverities && (
                          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
                            {(['ALL', 'CRITICA', 'ALTA', 'MEDIA'] as const).map((sev) => (
                              <button
                                key={sev}
                                type="button"
                                onClick={() => setFindingSevFilter(sev)}
                                className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                                  findingSevFilter === sev
                                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                              >
                                {sev === 'ALL'
                                  ? 'Todas'
                                  : sev === 'CRITICA'
                                  ? 'Críticas'
                                  : sev === 'ALTA'
                                  ? 'Altas'
                                  : 'Medias'}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {visibleFindings.length > 0 ? (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {visibleFindings.map((rf, idx) => (
                            <li key={`${rf.code}-${idx}`} className="py-2.5 first:pt-0 space-y-0.5">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
                                    <span className={`font-mono font-semibold ${getSeverityTextClass(rf.severity)}`}>
                                      {rf.code}
                                    </span>
                                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                    <span className={`font-medium ${getSeverityTextClass(rf.severity)}`}>
                                      {rf.severityLabel}
                                    </span>
                                  </div>
                                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 mt-0.5 leading-snug">
                                    {rf.category}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums leading-tight">
                                    {rf.count}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {rf.count === 1 ? 'usuario' : 'usuarios'}
                                  </div>
                                </div>
                              </div>
                              {rf.reference && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                  {rf.reference}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : parsedReport.otherNotes.length === 0 && parsedReport.gesSummary.length === 0 ? (
                        <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                          {findingSevFilter === 'ALL'
                            ? 'Sin activaciones de reglas individuales para esta consulta.'
                            : 'Sin hallazgos en esta severidad.'}
                        </div>
                      ) : null}

                      {parsedReport.gesSummary.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            Garantías GES 2026 detectadas
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed tabular-nums">
                            {parsedReport.gesSummary.join(' · ')}
                          </div>
                        </div>
                      )}

                      {parsedReport.otherNotes.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                          {parsedReport.otherNotes.map((note, idx) => (
                            <p key={idx} className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {note}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Right: Prioritized Actions */}
                    <div className="lg:col-span-7 px-5 py-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                          Acciones sugeridas para evaluación del equipo
                        </h4>
                        {findingSevFilter !== 'ALL' && (
                          <button
                            type="button"
                            onClick={() => setFindingSevFilter('ALL')}
                            className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Ver todas
                          </button>
                        )}
                      </div>

                      {visibleActions.length > 0 ? (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {visibleActions.map((act, i) => (
                            <li key={i} className="py-3 first:pt-0 flex items-start gap-3">
                              {renderActionIcon(act.severity, act.isGesReview)}
                              <div className="min-w-0 space-y-0.5 flex-1">
                                {(act.ruleCode || act.caseLabel) && (
                                  <div className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
                                    {act.ruleCode && (
                                      <span className={`font-mono font-semibold ${getSeverityTextClass(act.severity)}`}>
                                        {act.ruleCode}
                                      </span>
                                    )}
                                    {act.ruleCode && act.caseLabel && (
                                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                    )}
                                    {act.caseLabel && (
                                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                        {act.caseLabel}
                                      </span>
                                    )}
                                  </div>
                                )}
                                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {formatActionBody(act.body)}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                          Sin acciones filtradas para esta severidad.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quiet Normative Footer */}
                  <div className="px-5 py-3.5 bg-slate-50/40 dark:bg-slate-950/25 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <div>
                      <strong className="text-slate-700 dark:text-slate-300">Fuente normativa: </strong>
                      {activeItem.response.fuenteNormativa}
                    </div>
                    <div>
                      <strong className="text-slate-700 dark:text-slate-300">Alcance: </strong>
                      {activeItem.response.limitaciones}
                    </div>
                  </div>
                </div>
              )}
            </Surface>
          </div>

          {/* Recent Consultations Sidebar — clean, scannable switcher */}
          {history.length > 1 && (
            <Surface className="lg:col-span-3 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                  Consultas recientes
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  {history.length}
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item) => {
                  const isSelected = item.id === activeItem.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedHistoryId(item.id)}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold truncate">{item.topicLabel}</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                            <Clock className="w-3 h-3" aria-hidden="true" />
                            {item.timestamp}
                          </span>
                        </div>
                        <p className="text-xs font-medium line-clamp-2 mt-1 leading-snug">
                          {item.question}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          )}
        </div>
      )}

      {showRedFlagsPanel && (
        <Surface className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                  Nómina de Banderas Rojas y Alertas Críticas (Evaluación local)
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Urgentes R01–R03: <strong className="text-rose-700 dark:text-rose-300 tabular-nums">{urgentRedFlagCount}</strong> · Total con severidad crítica:{' '}
                <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{redFlagSummaries.length}</strong> · Cálculo en navegador sin transferencia externa
              </p>
            </div>
            {canExportNominal && filteredRedFlagSummaries.length > 0 && (
              <button
                type="button"
                disabled={exportingRedFlags}
                onClick={async () => {
                  setExportingRedFlags(true);
                  setRedFlagExportNotice(null);
                  try {
                    const res = await pscvApi.downloadServerPatientsXlsx({
                      institutionId,
                      cutDate,
                      filename: `nomina_banderas_rojas_${cutDate}.xlsx`,
                      patientIds: filteredRedFlagSummaries.map((item) => item.patient.id),
                    });
                    setRedFlagExportNotice(
                      `Nómina descargada (${filteredRedFlagSummaries.length} pacientes · op. ${res.operationId?.slice(0, 10) || 'OK'}).`
                    );
                  } catch (err: unknown) {
                    setRedFlagExportNotice(
                      err instanceof Error ? err.message : 'No fue posible descargar la nómina Excel.'
                    );
                  } finally {
                    setExportingRedFlags(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingRedFlags ? 'Generando...' : `Exportar XLSX (${filteredRedFlagSummaries.length})`}</span>
              </button>
            )}
          </div>

          <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRedFlagRuleFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                redFlagRuleFilter === 'ALL'
                  ? 'bg-slate-900 text-white dark:bg-rose-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              Todas las críticas ({redFlagSummaries.length})
            </button>
            <button
              type="button"
              onClick={() => setRedFlagRuleFilter('URGENT')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                redFlagRuleFilter === 'URGENT'
                  ? 'bg-rose-700 text-white'
                  : 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60'
              }`}
            >
              Banderas rojas R01–R03 ({urgentRedFlagCount})
            </button>
            {redFlagRuleOptions.map(([code, count]) => (
              <button
                key={code}
                type="button"
                onClick={() => setRedFlagRuleFilter(code)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                  redFlagRuleFilter === code
                    ? 'bg-slate-900 text-white dark:bg-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                }`}
              >
                {code} ({count})
              </button>
            ))}
          </div>

          {redFlagExportNotice && (
            <div className="px-5 py-2.5 text-xs bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 border-b border-emerald-100 dark:border-emerald-900">
              {redFlagExportNotice}
            </div>
          )}

          {filteredRedFlagSummaries.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No se detectan pacientes activos con banderas rojas o alertas críticas para este filtro al corte {cutDate}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-950/30">
                    <th className="py-2.5 px-4">Paciente</th>
                    <th className="py-2.5 px-3">Edad / Sector</th>
                    <th className="py-2.5 px-3">Banderas rojas / Alertas críticas</th>
                    <th className="py-2.5 px-3">GES</th>
                    {onOpenQuickPatient && <th className="py-2.5 px-4 text-right">Ficha</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredRedFlagSummaries.slice(0, 80).map((item) => (
                    <tr
                      key={item.patient.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.patient.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {item.patient.rutMasked}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap text-slate-700 dark:text-slate-300 tabular-nums">
                        <div>{item.patient.age} años</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.patient.sectorName}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top space-y-1.5 min-w-[260px]">
                        {item.criticalAlerts.map((a) => {
                          const isBanderaRoja = a.categoria.includes('Bandera Roja');
                          return (
                            <div key={a.id} className="flex items-start gap-2">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${
                                  isBanderaRoja
                                    ? 'bg-rose-700 text-white'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                                }`}
                              >
                                {a.id.slice(0, 3)}
                              </span>
                              <span className="text-slate-700 dark:text-slate-300 leading-snug">
                                <strong className="text-slate-900 dark:text-slate-100">{a.mensaje_clinico}</strong>{' '}
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  ({a.accion_sugerida})
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                        {item.garantiasGesSugeridas.length > 0
                          ? item.garantiasGesSugeridas.join(', ')
                          : '—'}
                      </td>
                      {onOpenQuickPatient && (
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenQuickPatient(item.patient.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Ver ficha</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredRedFlagSummaries.length > 80 && (
                <div className="px-5 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                  Mostrando los primeros 80 casos prioritarios de {filteredRedFlagSummaries.length}. Use Exportar XLSX para descargar la nómina completa.
                </div>
              )}
            </div>
          )}
        </Surface>
      )}
    </div>
  );
}

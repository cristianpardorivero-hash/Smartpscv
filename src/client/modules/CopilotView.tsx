import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertOctagon,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  Send,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { pscvApi } from '../api';
import { evaluatePatientsRedFlags } from '../../shared/pscvDeterministicCopilot';
import { CopilotStructuredResponse, Patient, PrivacyGovernanceConfig, RoleDefinition } from '../../shared/types';
import { ModuleHeader, SkeletonRows, Surface } from '../components/ui';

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

function cleanDisplayRuleIds(text: string): string {
  return text.replace(/\b(R\d{2})_[A-Z0-9_]+\b/g, '$1');
}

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

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={<Stethoscope className="w-5 h-5" />}
        title="PSCV Copilot"
        description={`Análisis determinístico local al corte ${cutDate} · 26 reglas MINSAL / HEARTS 2.0 / CRM / GES 2026 · Sin transferencia externa`}
        actions={
          activeItem && (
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
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                      {activeItem.topicLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Corte {activeItem.response.fechaCorte}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{activeItem.timestamp}</span>
                  </div>
                  <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeItem.question}
                  </h3>
                </div>
                {loading && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 shrink-0">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Actualizando</span>
                  </span>
                )}
              </div>

              <div className="p-5 space-y-5 text-xs">
                {/* Executive Summary Prose */}
                <p className="text-[13px] leading-relaxed text-slate-800 dark:text-slate-200">
                  {cleanDisplayRuleIds(activeItem.response.resumen)}
                </p>

                {/* Two-Column Structured Breakdown */}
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

                {/* Quiet Normative Footer */}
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

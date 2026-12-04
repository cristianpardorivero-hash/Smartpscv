import React, { useState } from 'react';
import { AlertCircle, ShieldAlert, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { pscvApi } from '../api';
import { CopilotStructuredResponse, PrivacyGovernanceConfig, RoleDefinition } from '../../shared/types';
import { ModuleHeader, Surface } from '../components/ui';

const SUGGESTED_QUERIES = [
  '¿Qué pacientes o grupos requieren seguimiento prioritario actualmente?',
  '¿Qué sector concentra mayores necesidades asistenciales y brechas?',
  '¿Cuántos pacientes requieren completar evaluación renal?',
  '¿Cómo ha evolucionado la compensación de HTA y DM2 durante los últimos 6 meses?',
  '¿Qué reglas normativas se utilizaron y cuáles están pendientes de validación?',
];

export function CopilotView({
  institutionId,
  sectorId,
  cutDate,
  roleDef,
  privacyPolicy,
  offlineIntranetMode = false,
}: {
  institutionId: string;
  sectorId: string;
  cutDate: string;
  roleDef?: RoleDefinition;
  privacyPolicy?: PrivacyGovernanceConfig;
  offlineIntranetMode?: boolean;
}) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dlpBanner, setDlpBanner] = useState<string | null>(null);
  const [history, setHistory] = useState<
    { question: string; response: CopilotStructuredResponse }[]
  >([]);

  const canUseCopilot = roleDef ? roleDef.canViewClinicalDetail : true;
  const externalAiEnabled = !offlineIntranetMode && (privacyPolicy ? privacyPolicy.allowExternalAi : true);
  const dlpMode = privacyPolicy?.dlpMode ?? 'BLOQUEAR';

  const submitQuery = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setDlpBanner(null);
    try {
      const res = await pscvApi.queryCopilot({
        question: trimmed,
        institutionId,
        sectorId,
        cutDate,
      });
      if (res.dlpNotice) {
        setDlpBanner(
          `Filtro DLP activo (${res.dlpNotice.mode}): se redactaron ${res.dlpNotice.redactedCount} dato(s) identificatorio(s) (${res.dlpNotice.detectedTypes.join(
            ', '
          )}) antes de enviar la consulta agregada.`
        );
      }
      setHistory((prev) => [{ question: trimmed, response: res.result }, ...prev]);
      setQuestion('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No fue posible obtener respuesta de PSCV Copilot.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<Sparkles className="w-5 h-5" />}
        title="PSCV Copilot — Inteligencia Sanitaria Asistida"
        description="Opera exclusivamente sobre datos agregados y anonimizados con filtro DLP en servidor · No sustituye al motor determinístico."
      />

      <Surface className="p-4 space-y-3 text-xs">
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div>
              <strong>Protección DLP y Transferencia Internacional (Leyes 19.628 / 21.719 / 20.584):</strong> El servidor
              verifica automáticamente su consulta para{' '}
              <strong>{dlpMode === 'BLOQUEAR' ? 'bloquear' : 'redactar'}</strong> cualquier RUT, nombre de paciente,
              correo o teléfono antes de contactar el servicio externo de IA (corte <strong>{cutDate}</strong>).
            </div>
            <div className="text-[11px] opacity-85">
              Política actual: IA Externa {externalAiEnabled ? 'Habilitada (solo métricas agregadas)' : 'Deshabilitada por Gobernanza'} ·
              Modo DLP: <strong>{dlpMode}</strong> · Límite operativo: 15 consultas/minuto.
            </div>
          </div>
        </div>

        {!canUseCopilot && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Su perfil ({roleDef?.name}) no tiene autorización para consultar PSCV Copilot conforme al principio de
              mínimo privilegio.
            </span>
          </div>
        )}

        {offlineIntranetMode && (
          <div className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              <strong>Modo Intranet Sin Conexión activo:</strong> el servidor bloquea toda conexión hacia servicios de IA externos para garantizar operación 100% aislada (air-gapped). El motor determinístico clínico, tarjeteros y reportes REM operan localmente sin conexión.
            </span>
          </div>
        )}

        {!offlineIntranetMode && !externalAiEnabled && (
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              PSCV Copilot está deshabilitado por política de privacidad institucional (Ley 21.719). Puede ajustarse en
              Administración &gt; Privacidad, ARCOP y Brechas.
            </span>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(question);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={question}
            disabled={!canUseCopilot || !externalAiEnabled}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Formule una consulta estadística agregada (sin RUT, nombres ni teléfonos)..."
            className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || !canUseCopilot || !externalAiEnabled || question.trim().length < 3}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? 'Analizando...' : 'Consultar'}
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_QUERIES.map((sq) => (
            <button
              key={sq}
              type="button"
              disabled={loading || !canUseCopilot || !externalAiEnabled}
              onClick={() => submitQuery(sq)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-left disabled:opacity-50"
            >
              {sq}
            </button>
          ))}
        </div>
      </Surface>

      {dlpBanner && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>{dlpBanner}</div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      {history.map((item, idx) => (
        <Surface key={idx} className="p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-sm text-indigo-700 dark:text-indigo-400">
            <Sparkles className="w-4 h-4" />
            <span>{item.question}</span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 leading-relaxed text-slate-800 dark:text-slate-200">
            {item.response.resumen}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Datos utilizados</div>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                {item.response.datosUtilizados.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                Acciones sugeridas para evaluación profesional
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                {item.response.accionesSugeridas.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-500">
            <div><strong>Fecha de corte:</strong> {item.response.fechaCorte}</div>
            <div><strong>Criterio aplicado:</strong> {item.response.criterioAplicado}</div>
            <div><strong>Fuente normativa:</strong> {item.response.fuenteNormativa}</div>
          </div>
          <div className="text-[11px] text-amber-700 dark:text-amber-400">
            <strong>Limitaciones:</strong> {item.response.limitaciones}
          </div>
        </Surface>
      ))}
    </div>
  );
}

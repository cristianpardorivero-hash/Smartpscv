import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  HeartPulse,
  RefreshCw,
  Sparkles,
  Stethoscope,
  TrendingUp,
} from 'lucide-react';
import { Patient, PatientCopilotStructuredResponse } from '../../shared/types';
import { pscvApi } from '../api';
import { StatusIndicator, Surface } from '../components/ui';

interface PatientCopilotTabProps {
  patient: Patient;
  cutDate: string;
}

export function PatientCopilotTab({ patient }: PatientCopilotTabProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PatientCopilotStructuredResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRunCopilot = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await pscvApi.queryPatientCopilot(patient.id);
      setResult(res.result);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible consultar al Copilot clínico para este paciente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Top Banner */}
      <Surface className="p-5 bg-gradient-to-r from-indigo-900 via-indigo-950 to-slate-900 text-slate-100 border border-indigo-800/80 shadow-lg relative overflow-hidden">
        <div className="absolute right-3 -bottom-6 opacity-10 pointer-events-none">
          <Sparkles className="w-48 h-48 text-indigo-300" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 text-[11px] font-semibold tracking-wide uppercase border border-indigo-500/30">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Copilot Clínico APS · Guías MINSAL y HEARTS</span>
            </div>
            <h3 className="text-lg font-bold text-white font-display">
              Asistente Inteligente para Ficha Longitudinal
            </h3>
            <p className="text-slate-300 text-xs leading-relaxed">
              Analiza en tiempo real los signos vitales, laboratorios, medicamentos y antecedentes de <strong>{patient.fullName}</strong> frente a las orientaciones técnicas del Ministerio de Salud (PSCV, ECICEP y función renal).
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleRunCopilot}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-xs transition-colors shadow-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Analizando perfil clínico...' : result ? 'Actualizar análisis IA' : 'Generar análisis con IA'}</span>
          </button>
        </div>
      </Surface>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium">
          {errorMsg}
        </div>
      )}

      {!result && !loading && !errorMsg && (
        <Surface className="p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <Stethoscope className="w-6 h-6" />
          </div>
          <h4 className="font-bold text-sm text-slate-900 dark:text-white font-display">
            Listo para analizar el caso clínico
          </h4>
          <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto text-xs leading-relaxed">
            Haz clic en <strong>"Generar análisis con IA"</strong> para evaluar el cumplimiento de metas MINSAL, detectar brechas de exámenes, identificar inercia terapéutica y obtener una propuesta de plan de cuidados.
          </p>
          <button
            type="button"
            onClick={handleRunCopilot}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer mt-1"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generar análisis con IA</span>
          </button>
        </Surface>
      )}

      {loading && (
        <Surface className="p-12 text-center space-y-3">
          <div className="w-8 h-8 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin mx-auto" />
          <div className="font-semibold text-slate-700 dark:text-slate-300">
            Consultando guías MINSAL y evaluando perfil longitudinal de {patient.fullName}...
          </div>
          <p className="text-[11px] text-slate-400">
            Verificando presiones, HbA1c, LDL, función renal y cumplimiento de metas cardiovasculares.
          </p>
        </Surface>
      )}

      {result && !loading && (
        <div className="space-y-4">
          {/* Executive Clinical Summary */}
          <Surface className="p-4 space-y-2 border-l-4 border-l-indigo-500">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white font-display">
              <Stethoscope className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Resumen Clínico y Evaluación de Riesgo</span>
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              {result.resumenClinico}
            </p>
          </Surface>

          {/* Goals & Gaps Table */}
          <Surface className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-sm text-slate-900 dark:text-white font-display flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Estado frente a Metas y Brechas MINSAL</span>
              </h4>
              <span className="text-[11px] text-slate-500">
                {result.metasYBrechas.length} parámetros evaluados
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3 font-semibold">Parámetro Clínico</th>
                    <th className="py-2.5 px-3 font-semibold">Valor Actual</th>
                    <th className="py-2.5 px-3 font-semibold">Meta MINSAL</th>
                    <th className="py-2.5 px-3 font-semibold">Estado Evaluado</th>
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
                      <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {item.parametro}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                          {item.valorActual}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                          {item.metaMinsal}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusIndicator tone={tone} label={item.estado} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Surface>

          {/* Therapeutic Inertia / PRM Alert */}
          {result.alertasInercia && (
            <Surface className="p-4 space-y-1.5 border-l-4 border-l-amber-500 bg-amber-50/40 dark:bg-amber-950/20">
              <div className="flex items-center gap-2 font-semibold text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Alertas de Inercia Terapéutica / Seguridad Farmacológica</span>
              </div>
              <p className="text-amber-800 dark:text-amber-300 text-xs leading-relaxed">
                {result.alertasInercia}
              </p>
            </Surface>
          )}

          {/* Suggested Care Plan */}
          <Surface className="p-4 space-y-3">
            <h4 className="font-semibold text-sm text-slate-900 dark:text-white font-display flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Acciones Sugeridas para el Plan de Cuidados</span>
            </h4>
            <ul className="space-y-2">
              {result.planCuidadosSugerido.map((action, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{action}</span>
                </li>
              ))}
            </ul>
          </Surface>

          {/* Patient Counseling Summary */}
          <Surface className="p-4 space-y-2 bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-900/50">
            <div className="flex items-center gap-2 font-semibold text-xs text-indigo-900 dark:text-indigo-200">
              <HeartPulse className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Nota de Consejería y Empoderamiento para el Paciente</span>
            </div>
            <p className="text-indigo-950 dark:text-indigo-300 text-xs leading-relaxed">
              {result.consegeriaPaciente}
            </p>
          </Surface>

          {/* Normative Reference Footer */}
          <div className="text-[11px] text-slate-500 dark:text-slate-400 px-1 flex items-center justify-between">
            <span><strong>Respaldo normativo:</strong> {result.fuenteNormativa}</span>
            <span className="font-mono">PSCV Intelligence PRO · IA Asistida</span>
          </div>
        </div>
      )}
    </div>
  );
}

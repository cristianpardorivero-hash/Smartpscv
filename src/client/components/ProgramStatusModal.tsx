import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Patient, PatientProgramStatus } from '../../shared/types';
import { pscvApi } from '../api';
import { ModalDialog } from './ui';

const DISCHARGE_OPTIONS: Array<{
  value: PatientProgramStatus;
  label: string;
  description: string;
  quickReasons: string[];
}> = [
  {
    value: 'Fallecido',
    label: 'Fallecido',
    description: 'Defunción pesquisada en Registro Civil, DEIS o informada por familia.',
    quickReasons: [
      'Pesquisado en Registro Civil / DEIS',
      'Informado por familia / visita domiciliaria',
      'Fallecimiento hospitalario informado',
    ],
  },
  {
    value: 'Trasladado',
    label: 'Trasladado',
    description: 'Traslado a otro establecimiento APS, cambio de comuna o previsión.',
    quickReasons: [
      'Traslado a otro CESFAM / Posta Rural',
      'Cambio de domicilio fuera de la comuna',
      'Cambio a sistema privado / ISAPRE / FF.AA.',
    ],
  },
  {
    value: 'Abandono',
    label: 'Abandono',
    description: 'Inasistencia prolongada (>11 meses y 29 días) sin respuesta tras rescates.',
    quickReasons: [
      'Inasistente >12 meses sin rescate efectivo',
      'No ubicado en domicilio ni contacto telefónico',
      'Sin control vigente al corte DEIS',
    ],
  },
  {
    value: 'Pasivo',
    label: 'Pasivo',
    description: 'Paso a condición pasiva en tarjetero APS / inactivo temporal.',
    quickReasons: [
      'Pasivación administrativa de tarjetero',
      'Ausencia temporal prolongada de la comuna',
    ],
  },
  {
    value: 'Alta clínica',
    label: 'Alta clínica',
    description: 'Diagnóstico descartado o término clínico de seguimiento PSCV.',
    quickReasons: [
      'Diagnóstico HTA/DM2 descartado en evaluación',
      'Error de ingreso o registro duplicado',
      'Resolución de cuadro secundario sin criterio PSCV',
    ],
  },
  {
    value: 'Derivado nivel secundario',
    label: 'Derivado nivel secundario',
    description: 'Control exclusivo en especialidad hospitalaria o programa de diálisis.',
    quickReasons: [
      'ERC Etapa 5 / ingreso a diálisis crónica',
      'Seguimiento exclusivo en cardiología / nivel secundario',
      'Manejo hospitalario exclusivo por complejidad',
    ],
  },
  {
    value: 'Rechazo voluntario',
    label: 'Rechazo voluntario',
    description: 'Usuario desiste o rechaza controles bajo consentimiento informado.',
    quickReasons: [
      'Rechaza controles PSCV de forma voluntaria',
      'Firma rechazo informado en atención / visita',
    ],
  },
  {
    value: 'Egresado',
    label: 'Egresado (Otro)',
    description: 'Otro motivo administrativo de egreso del programa PSCV / ECICEP.',
    quickReasons: [
      'Egreso administrativo por depuración de nómina',
      'Cierre de caso por otra causal normativa',
    ],
  },
];

const REACTIVATION_OPTION: {
  value: PatientProgramStatus;
  label: string;
  description: string;
  quickReasons: string[];
} = {
  value: 'Activo',
  label: 'Activo (Reingreso / Vigente)',
  description: 'Reincorpora al paciente al seguimiento activo, cálculo de metas y REM-P4.',
  quickReasons: ['Reingreso al programa PSCV', 'Corrección de estado administrativo'],
};

export function ProgramStatusModal({
  open,
  patient,
  defaultDate,
  onClose,
  onUpdated,
}: {
  open: boolean;
  patient: Patient | null;
  defaultDate: string;
  onClose: () => void;
  onUpdated: (result: { patient: Patient; cancelledAppointments: number; closedRescues: number }) => void;
}) {
  const [selectedStatus, setSelectedStatus] = useState<PatientProgramStatus>('Fallecido');
  const [effectiveDate, setEffectiveDate] = useState(defaultDate);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !patient) return;
    setSelectedStatus(patient.programStatus === 'Activo' ? 'Fallecido' : 'Activo');
    setEffectiveDate(patient.deceasedAt || defaultDate);
    setReason(patient.programStatusReason || '');
    setError(null);
  }, [open, patient, defaultDate]);

  if (!patient) return null;

  const isInactivating = selectedStatus !== 'Activo';
  const activeOption =
    [...DISCHARGE_OPTIONS, REACTIVATION_OPTION].find((o) => o.value === selectedStatus) ??
    DISCHARGE_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await pscvApi.updatePatientProgramStatus(patient.id, {
        programStatus: selectedStatus,
        effectiveDate,
        reason: reason.trim() || undefined,
      });
      onUpdated(res);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No fue posible actualizar el estado del paciente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Egreso / Estado en Programa · ${patient.fullName}`}
      subtitle={`RUT ${patient.rutMasked} · Estado actual: ${patient.programStatus}`}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="space-y-2">
          <label className="block font-semibold text-slate-800 dark:text-slate-200">
            Causal de egreso o cambio de estado
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {DISCHARGE_OPTIONS.map((opt) => {
              const checked = selectedStatus === opt.value;
              return (
                <label
                  key={opt.value}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    checked
                      ? opt.value === 'Fallecido'
                        ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/30 dark:border-rose-700'
                        : 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/30 dark:border-indigo-700'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="programStatus"
                    value={opt.value}
                    checked={checked}
                    onChange={() => setSelectedStatus(opt.value)}
                    className="mt-0.5 accent-rose-600 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{opt.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {opt.description}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <label
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
              selectedStatus === REACTIVATION_OPTION.value
                ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-700'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <input
              type="radio"
              name="programStatus"
              value={REACTIVATION_OPTION.value}
              checked={selectedStatus === REACTIVATION_OPTION.value}
              onChange={() => setSelectedStatus(REACTIVATION_OPTION.value)}
              className="mt-0.5 accent-emerald-600 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {REACTIVATION_OPTION.label}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {REACTIVATION_OPTION.description}
              </div>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              {selectedStatus === 'Fallecido'
                ? 'Fecha de defunción / pesquisa'
                : isInactivating
                ? 'Fecha de egreso'
                : 'Fecha de reingreso'}
            </label>
            <input
              type="date"
              required
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Detalle / Respaldo (opcional)
            </label>
            <input
              type="text"
              maxLength={280}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={`Ej: ${activeOption.quickReasons[0]}`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        {activeOption.quickReasons.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
              Motivos rápidos:
            </span>
            {activeOption.quickReasons.map((quickText) => (
              <button
                key={quickText}
                type="button"
                onClick={() => setReason(quickText)}
                className={`px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                  reason === quickText
                    ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-medium'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {quickText}
              </button>
            ))}
          </div>
        )}

        {isInactivating && (
          <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              Al confirmar el egreso como <strong>{selectedStatus}</strong>, el paciente sale de las metas activas, REM-P4 y banderas rojas, y se cierran sus citas pendientes y rescates activos manteniendo su historial clínico íntegro para auditoría.
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`px-4 py-2 rounded-xl text-white font-medium disabled:opacity-50 ${
              selectedStatus === 'Fallecido'
                ? 'bg-rose-700 hover:bg-rose-800'
                : selectedStatus === 'Activo'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {saving ? 'Guardando...' : `Confirmar: ${selectedStatus}`}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

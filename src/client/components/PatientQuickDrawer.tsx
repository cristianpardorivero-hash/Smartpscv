import React, { useState } from 'react';
import { CalendarPlus, ExternalLink, Lock, ShieldAlert, User, UserX } from 'lucide-react';
import { formatBirthDateDisplay } from '../../shared/birthDate';
import { computeExamValidity, getLatestLab } from '../../shared/rulesEngine';
import { ClinicalNeed, Patient, RoleDefinition } from '../../shared/types';
import { ProgramStatusModal } from './ProgramStatusModal';
import { SideDrawer, StatusIndicator } from './ui';

export function PatientQuickDrawer({
  patient,
  needs,
  cutDate,
  roleDef,
  onClose,
  onOpenFullRecord,
  onRequestAppointment,
  onPatientStatusUpdated,
}: {
  patient: Patient | null;
  needs: ClinicalNeed[];
  cutDate: string;
  roleDef?: RoleDefinition;
  onClose: () => void;
  onOpenFullRecord: (patientId: string) => void;
  onRequestAppointment: (patient: Patient) => void;
  onPatientStatusUpdated?: (result: {
    patient: Patient;
    cancelledAppointments: number;
    closedRescues: number;
  }) => void;
}) {
  const [showStatusModal, setShowStatusModal] = useState(false);

  if (!patient) return null;

  const canViewClinical = roleDef?.canViewClinicalDetail ?? true;
  const canManageAppointments = roleDef?.canManageAppointments ?? true;
  const canManageProgramStatus = (roleDef?.canEditClinical ?? true) || canManageAppointments;
  const latestVital = [...patient.vitals].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  const hba1c = getLatestLab(patient, 'HbA1c');
  const ldl = getLatestLab(patient, 'LDL');
  const vfge = getLatestLab(patient, 'VFGe');
  const rac = getLatestLab(patient, 'RAC');
  const patientNeeds = needs.filter(
    (n) => n.patientId === patient.id && (n.status === 'Abierta' || n.status === 'En gestión')
  );

  return (
    <SideDrawer
      open={Boolean(patient)}
      onClose={onClose}
      title={patient.fullName}
      subtitle={`${patient.rutMasked} · ${patient.age} años · F. Nac: ${formatBirthDateDisplay(patient.birthDate)} · ${patient.sex} · Sector ${patient.sectorName} (${patient.rurality})`}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 min-w-0">
              <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                Programa {patient.program} · ECICEP {patient.ecicep.stratum}
              </div>
              <div className="text-[11px] truncate">
                Responsable: <strong className="text-slate-900 dark:text-slate-100">{patient.responsibleName}</strong>
              </div>
            </div>
          </div>
          <StatusIndicator
            tone={
              patient.programStatus === 'Activo'
                ? 'success'
                : patient.programStatus === 'Fallecido'
                ? 'danger'
                : 'neutral'
            }
            label={
              patient.programStatus === 'Fallecido' && patient.deceasedAt
                ? `Fallecido (${patient.deceasedAt})`
                : patient.programStatus
            }
          />
        </div>

        {patient.programStatus !== 'Activo' && (
          <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-200">
            <strong>Paciente inactivo ({patient.programStatus}):</strong> Excluido de metas activas, REM-P4, alertas y rescates.
            {patient.programStatusReason ? ` Motivo: ${patient.programStatusReason}.` : ''}
          </div>
        )}

        {!canViewClinical ? (
          <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Detalle clínico restringido ({roleDef?.name}):</strong> Su perfil de admisión y agenda accede a identificación territorial, citación y estado de seguimiento sin exposición de exámenes ni diagnósticos sensibles (Leyes 20.584 / 21.719).
              <div className="mt-2 font-mono text-[11px]">
                Último contacto: {patient.lastContactAt.slice(0, 10)} · Próximo control: {patient.nextControlAt || 'Sin cita asignada'}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">Última Presión Arterial</div>
                <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {latestVital?.pas ? `${latestVital.pas}/${latestVital.pad} mmHg` : 'Sin registro'}
                </div>
                <div className="mt-1">
                  <StatusIndicator
                    tone={
                      patient.htaCompensated === 'Compensado'
                        ? 'success'
                        : patient.htaCompensated === 'No compensado'
                        ? 'danger'
                        : 'neutral'
                    }
                    label={patient.htaCompensated}
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">HbA1c / Glicemia</div>
                <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {hba1c?.valueNumeric !== undefined && hba1c?.valueNumeric !== null ? `${hba1c.valueNumeric}%` : 'N/A'}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {hba1c
                    ? `${computeExamValidity(hba1c.sampledAt, cutDate, 12)} · ${hba1c.sampledAt}`
                    : 'Sin HbA1c registrada'}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">Colesterol LDL</div>
                <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {ldl?.valueNumeric !== undefined && ldl?.valueNumeric !== null ? `${ldl.valueNumeric} mg/dL` : 'Sin dato'}
                </div>
                <div className="mt-1">
                  <StatusIndicator
                    tone={
                      patient.ldlCompensated === 'Compensado'
                        ? 'success'
                        : patient.ldlCompensated === 'No compensado'
                        ? 'warning'
                        : 'neutral'
                    }
                    label={patient.ldlCompensated}
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">Función Renal (VFGe / RAC)</div>
                <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {vfge?.valueNumeric ?? '--'} · RAC {rac?.valueNumeric ?? '--'}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  KDIGO {patient.renal.gStage}/{patient.renal.aStage} · {patient.renal.confirmationStatus}
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Diagnósticos Activos
              </h4>
              <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                {patient.diagnoses.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800/70"
                  >
                    <span>
                      <span className="font-mono text-slate-500 mr-2">{d.conditionCode}</span>
                      {d.conditionLabel}
                    </span>
                    <span className="text-[11px] text-slate-500">{d.diagnosedAt}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
            Necesidades Asistenciales Pendientes ({patientNeeds.length})
          </h4>
          {patientNeeds.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sin alertas prioritarias abiertas a la fecha de corte.
            </p>
          ) : (
            <div className="space-y-2">
              {patientNeeds.map((n) => (
                <div key={n.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{n.needType}</div>
                  {canViewClinical && (
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">{n.reason}</div>
                  )}
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-400 mt-1">
                    {n.priority} · Regla {n.ruleCode} · Eval. rec: {n.recommendedEvalAt}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenFullRecord(patient.id)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {canViewClinical ? 'Abrir Ficha Completa' : 'Abrir Vista Administrativa'}
          </button>
          {canManageProgramStatus && (
            <button
              type="button"
              onClick={() => setShowStatusModal(true)}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
                patient.programStatus === 'Activo'
                  ? 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100/80 dark:hover:bg-rose-950/50'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <UserX className="w-3.5 h-3.5" />
              {patient.programStatus === 'Activo' ? 'Egreso / Fallecido' : 'Cambiar Estado'}
            </button>
          )}
          {canManageAppointments && patient.programStatus === 'Activo' && (
            <button
              type="button"
              onClick={() => onRequestAppointment(patient)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Solicitar Cita
            </button>
          )}
        </div>
      </div>

      <ProgramStatusModal
        open={showStatusModal}
        patient={patient}
        defaultDate={cutDate}
        onClose={() => setShowStatusModal(false)}
        onUpdated={(res) => onPatientStatusUpdated?.(res)}
      />
    </SideDrawer>
  );
}

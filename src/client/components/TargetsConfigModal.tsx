import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  RotateCcw,
  Save,
  Target,
} from 'lucide-react';
import {
  canManageInstitutionalTargets,
  resolveScopedTargets,
  STANDARD_INSTITUTIONAL_TARGETS,
  StandardTargetIndicatorCode,
} from '../../shared/targets';
import {
  Institution,
  InstitutionalTarget,
  RoleDefinition,
} from '../../shared/types';
import { pscvApi } from '../api';
import { ModalDialog } from './ui';

export type TargetActualsMap = Partial<Record<StandardTargetIndicatorCode, number>>;

interface TargetDraftRow {
  indicatorCode: StandardTargetIndicatorCode;
  indicatorName: string;
  shortLabel: string;
  description: string;
  targetPercent: string;
  normativeSource: string;
}

export function InstitutionalTargetsEditor({
  targets,
  institutions,
  selectedInstitutionId,
  userInstitutionId,
  roleDef,
  currentActuals,
  defaultPeriodYear = 2026,
  compact = false,
  onSaved,
  onCancel,
}: {
  targets: InstitutionalTarget[];
  institutions: Institution[];
  selectedInstitutionId?: string;
  userInstitutionId?: string;
  roleDef?: RoleDefinition;
  currentActuals?: TargetActualsMap;
  defaultPeriodYear?: number;
  compact?: boolean;
  onSaved: (updated: InstitutionalTarget[], institutionId: string) => void;
  onCancel?: () => void;
}) {
  const canEdit = canManageInstitutionalTargets(roleDef);
  const canSwitchInstitution =
    institutions.length > 1 && (!userInstitutionId || userInstitutionId === 'ALL');

  const initialInstId = useMemo(() => {
    if (selectedInstitutionId && selectedInstitutionId !== 'ALL') {
      if (institutions.some((i) => i.id === selectedInstitutionId)) return selectedInstitutionId;
    }
    if (userInstitutionId && userInstitutionId !== 'ALL') {
      if (institutions.some((i) => i.id === userInstitutionId)) return userInstitutionId;
    }
    return institutions[0]?.id || 'inst-curepto';
  }, [institutions, selectedInstitutionId, userInstitutionId]);

  const [activeInstitutionId, setActiveInstitutionId] = useState<string>(initialInstId);
  const [periodYear, setPeriodYear] = useState<number>(defaultPeriodYear);
  const [reason, setReason] = useState<string>('');
  const [rows, setRows] = useState<TargetDraftRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveInstitutionId(initialInstId);
  }, [initialInstId]);

  useEffect(() => {
    const scoped = resolveScopedTargets(targets, activeInstitutionId, defaultPeriodYear);
    const firstYear =
      scoped.find((t) => t.institutionId === activeInstitutionId)?.periodYear ??
      scoped[0]?.periodYear ??
      defaultPeriodYear;
    setPeriodYear(firstYear);
    setRows(
      STANDARD_INSTITUTIONAL_TARGETS.map((tpl) => {
        const match = scoped.find((t) => t.indicatorCode === tpl.indicatorCode);
        return {
          indicatorCode: tpl.indicatorCode,
          indicatorName: match?.indicatorName || tpl.indicatorName,
          shortLabel: tpl.shortLabel,
          description: tpl.description,
          targetPercent: String(match?.targetPercent ?? tpl.defaultTargetPercent),
          normativeSource: match?.normativeSource || tpl.defaultNormativeSource,
        };
      })
    );
    setErrorMsg(null);
  }, [targets, activeInstitutionId, defaultPeriodYear]);

  const activeInstitutionName =
    institutions.find((i) => i.id === activeInstitutionId)?.name || 'Establecimiento principal';

  const handleRowChange = (
    code: StandardTargetIndicatorCode,
    field: 'targetPercent' | 'normativeSource',
    value: string
  ) => {
    setSuccessMsg(null);
    setErrorMsg(null);
    const nextValue =
      field === 'targetPercent'
        ? value.replace(/[^\d.,]/g, '').replace(/([.,].*)[.,]/g, '$1')
        : value;
    setRows((prev) =>
      prev.map((r) => (r.indicatorCode === code ? { ...r, [field]: nextValue } : r))
    );
  };

  const handleRestoreDefaults = () => {
    setSuccessMsg(null);
    setErrorMsg(null);
    setRows(
      STANDARD_INSTITUTIONAL_TARGETS.map((tpl) => ({
        indicatorCode: tpl.indicatorCode,
        indicatorName: tpl.indicatorName,
        shortLabel: tpl.shortLabel,
        description: tpl.description,
        targetPercent: String(tpl.defaultTargetPercent),
        normativeSource: tpl.defaultNormativeSource,
      }))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!Number.isInteger(periodYear) || periodYear < 2020 || periodYear > 2035) {
      setErrorMsg('Ingrese un año de programación válido (entre 2020 y 2035).');
      return;
    }

    const payloadTargets: {
      indicatorCode: StandardTargetIndicatorCode;
      indicatorName: string;
      targetPercent: number;
      normativeSource: string;
    }[] = [];

    for (const row of rows) {
      const normalizedNum = Number(String(row.targetPercent).replace(',', '.'));
      if (!Number.isFinite(normalizedNum) || normalizedNum < 1 || normalizedNum > 100) {
        setErrorMsg(`La meta de "${row.shortLabel}" debe ser un porcentaje entre 1% y 100%.`);
        return;
      }
      const source = row.normativeSource.trim();
      if (source.length < 2) {
        setErrorMsg(`Indique la fuente normativa o compromiso para "${row.shortLabel}".`);
        return;
      }
      payloadTargets.push({
        indicatorCode: row.indicatorCode,
        indicatorName: row.indicatorName,
        targetPercent: Math.round(normalizedNum * 10) / 10,
        normativeSource: source,
      });
    }

    setSaving(true);
    try {
      const res = await pscvApi.saveInstitutionalTargets({
        institutionId: activeInstitutionId,
        periodYear,
        reason: reason.trim() || undefined,
        targets: payloadTargets,
      });
      setReason('');
      setSuccessMsg(
        `Metas institucionales ${periodYear} guardadas correctamente para ${activeInstitutionName}.`
      );
      onSaved(res.institutionalTargets, res.institutionId);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No fue posible guardar las metas institucionales.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
      {/* Header controls: Establishment + Period Year + Restore preset */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
        <div className="sm:col-span-5 space-y-1">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Establecimiento
          </label>
          {canSwitchInstitution ? (
            <select
              value={activeInstitutionId}
              onChange={(e) => {
                setActiveInstitutionId(e.target.value);
                setSuccessMsg(null);
              }}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            >
              {institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-medium">
              {activeInstitutionName}
            </div>
          )}
        </div>

        <div className="sm:col-span-3 space-y-1">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Año de programación
          </label>
          <input
            type="number"
            min={2020}
            max={2035}
            step={1}
            disabled={!canEdit}
            value={periodYear}
            onChange={(e) => {
              setPeriodYear(Number(e.target.value));
              setSuccessMsg(null);
            }}
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-semibold tabular-nums disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
          />
        </div>

        <div className="sm:col-span-4 flex items-end justify-start sm:justify-end">
          {canEdit && (
            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              Estándar MINSAL / IAAPS
            </button>
          )}
        </div>
      </div>

      {!canEdit && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Solo los perfiles <strong>Dirección</strong>, <strong>Referente PSCV</strong> o{' '}
            <strong>Administrador Institucional</strong> pueden modificar las metas programadas.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Indicators Grid */}
      <div className={`space-y-2.5 ${compact ? 'max-h-[48vh] overflow-y-auto pr-1' : ''}`}>
        {rows.map((row) => {
          const parsedTarget = Number(String(row.targetPercent).replace(',', '.'));
          const validTarget = Number.isFinite(parsedTarget)
            ? Math.max(1, Math.min(100, parsedTarget))
            : null;
          const actualPct = currentActuals?.[row.indicatorCode];
          const projectedGap =
            typeof actualPct === 'number' && validTarget !== null
              ? Math.round((actualPct - validTarget) * 10) / 10
              : null;

          const gapClass =
            projectedGap === null
              ? ''
              : projectedGap >= 0
              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/70 dark:border-emerald-900/60'
              : projectedGap < -12
              ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200/70 dark:border-rose-900/60'
              : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200/70 dark:border-amber-900/60';

          return (
            <div
              key={row.indicatorCode}
              className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 text-[13px]">
                      {row.shortLabel}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                      {row.indicatorCode}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {row.description}
                  </p>
                </div>

                {typeof actualPct === 'number' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">Avance actual</div>
                      <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {actualPct}%
                      </div>
                    </div>
                    {projectedGap !== null && (
                      <div
                        className={`px-2 py-1 rounded-lg border text-[11px] font-mono font-semibold tabular-nums ${gapClass}`}
                      >
                        {projectedGap >= 0 ? `+${projectedGap}` : projectedGap} pp
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-1">
                <div className="sm:col-span-5 space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Meta programada (%)
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        disabled={!canEdit}
                        aria-label={`Meta porcentual para ${row.shortLabel}`}
                        placeholder="Ej. 52,9"
                        value={row.targetPercent}
                        onChange={(e) =>
                          handleRowChange(row.indicatorCode, 'targetPercent', e.target.value)
                        }
                        className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                      />
                      <span className="font-mono text-slate-500">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    step={0.1}
                    disabled={!canEdit}
                    aria-label={`Deslizador meta para ${row.shortLabel}`}
                    value={validTarget ?? 70}
                    onChange={(e) =>
                      handleRowChange(row.indicatorCode, 'targetPercent', e.target.value)
                    }
                    className="w-full accent-rose-600 disabled:opacity-50 cursor-pointer"
                  />
                </div>

                <div className="sm:col-span-7 space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Fuente normativa / compromiso
                  </label>
                  <input
                    type="text"
                    maxLength={220}
                    disabled={!canEdit}
                    value={row.normativeSource}
                    onChange={(e) =>
                      handleRowChange(row.indicatorCode, 'normativeSource', e.target.value)
                    }
                    placeholder="Ej. Metas Sanitarias APS / IAAPS Servicio de Salud"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Audit note + Action buttons */}
      {canEdit && (
        <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Nota de programación / resolución (opcional, registrada en bitácora)
            </label>
            <input
              type="text"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Ajuste anual según convenio IAAPS / programación local PSCV"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {onCancel && (
              <button
                type="button"
                disabled={saving}
                onClick={onCancel}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium transition-colors"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-rose-600 text-white hover:bg-slate-800 dark:hover:bg-rose-700 font-medium shadow-xs disabled:opacity-60 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Guardando metas...' : 'Guardar metas institucionales'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

export function TargetsConfigModal({
  open,
  onClose,
  targets,
  institutions,
  selectedInstitutionId,
  userInstitutionId,
  roleDef,
  currentActuals,
  defaultPeriodYear = 2026,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  targets: InstitutionalTarget[];
  institutions: Institution[];
  selectedInstitutionId?: string;
  userInstitutionId?: string;
  roleDef?: RoleDefinition;
  currentActuals?: TargetActualsMap;
  defaultPeriodYear?: number;
  onSaved: (updated: InstitutionalTarget[], institutionId: string) => void;
}) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      title="Programación de Metas Institucionales"
      subtitle="Defina los porcentajes objetivo por indicador para evaluar brechas en el Dashboard y Simulador"
    >
      <div className="mb-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <Target className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
        <span>
          Los cambios se aplican de inmediato a las tarjetas KPI, líneas de meta, Brecha de Cobertura Preventiva y Simulador.
        </span>
      </div>
      <InstitutionalTargetsEditor
        targets={targets}
        institutions={institutions}
        selectedInstitutionId={selectedInstitutionId}
        userInstitutionId={userInstitutionId}
        roleDef={roleDef}
        currentActuals={currentActuals}
        defaultPeriodYear={defaultPeriodYear}
        compact
        onCancel={onClose}
        onSaved={(updated, instId) => {
          onSaved(updated, instId);
          onClose();
        }}
      />
    </ModalDialog>
  );
}

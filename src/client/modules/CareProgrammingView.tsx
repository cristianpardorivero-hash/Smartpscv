import React, { useMemo, useState } from 'react';
import { Activity, CalendarClock, CheckCircle2, Clock, AlertTriangle, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { computeCareProgramming } from '../../shared/rulesEngine';
import { Patient } from '../../shared/types';
import { ChartTooltip, ModuleHeader, StatusIndicator, SummaryStatCard, Surface } from '../components/ui';

export function CareProgrammingView({ patients }: { patients: Patient[] }) {
  const [medHoursWeek, setMedHoursWeek] = useState(44);
  const [enfHoursWeek, setEnfHoursWeek] = useState(44);
  const [nutHoursWeek, setNutHoursWeek] = useState(22);
  const [podHoursWeek, setPodHoursWeek] = useState(11);
  const [medYieldPerHour, setMedYieldPerHour] = useState(3);
  const [enfYieldPerHour, setEnfYieldPerHour] = useState(3);
  const [nutYieldPerHour, setNutYieldPerHour] = useState(2.5);
  const [podYieldPerHour, setPodYieldPerHour] = useState(2);
  const [workingWeeksYear, setWorkingWeeksYear] = useState(46);

  const summary = useMemo(
    () =>
      computeCareProgramming(patients, {
        medYieldPerHour,
        enfYieldPerHour,
        nutYieldPerHour,
        podYieldPerHour,
        workingWeeksYear,
        medHoursPerWeek: medHoursWeek,
        enfHoursPerWeek: enfHoursWeek,
        nutHoursPerWeek: nutHoursWeek,
        podHoursPerWeek: podHoursWeek,
      }),
    [
      patients,
      medYieldPerHour,
      enfYieldPerHour,
      nutYieldPerHour,
      podYieldPerHour,
      workingWeeksYear,
      medHoursWeek,
      enfHoursWeek,
      nutHoursWeek,
      podHoursWeek,
    ]
  );

  const totalGapHours = useMemo(
    () => Math.round(summary.rows.reduce((acc, r) => acc + r.gapHoursYear, 0) * 10) / 10,
    [summary]
  );

  const chartData = useMemo(
    () =>
      summary.rows.map((r) => ({
        role: r.estamento,
        requeridas: r.hoursNeededYear,
        disponibles: r.annualHoursAvailable,
      })),
    [summary]
  );

  const totalNeededHours = useMemo(
    () => Math.round(summary.rows.reduce((acc, r) => acc + r.hoursNeededYear, 0) * 10) / 10,
    [summary]
  );
  const totalAvailableHours = useMemo(
    () => Math.round(summary.rows.reduce((acc, r) => acc + r.annualHoursAvailable, 0) * 10) / 10,
    [summary]
  );

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<CalendarClock className="w-5 h-5" />}
        title="Programación Asistencial y Brechas de Recursos"
        description="Cálculo determinístico de demanda anual/mensual por estamento desde motor central · Parámetros institucionales configurables."
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <SummaryStatCard
            label="Demanda anual (controles)"
            value={summary.totalAnnualDemand}
            subtext={`${Math.round(summary.totalAnnualDemand / 12)}/mes · ${summary.activeCount} activos`}
            tone="indigo"
            icon={<Users className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Horas requeridas / año"
            value={`${totalNeededHours} h`}
            subtext={`${summary.ecicepG2G3Count} G2/G3 · ${summary.footHighRiskCount} pie alto`}
            tone="sky"
            icon={<Clock className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Horas disponibles / año"
            value={`${totalAvailableHours} h`}
            subtext={`${workingWeeksYear} semanas hábiles`}
            tone="slate"
            icon={<Activity className="w-4 h-4" />}
          />
          <SummaryStatCard
            label={totalGapHours >= 0 ? 'Superávit horario anual' : 'Brecha horaria anual'}
            value={`${totalGapHours >= 0 ? `+${totalGapHours}` : totalGapHours} h`}
            tone={totalGapHours >= 0 ? 'emerald' : 'rose'}
            icon={totalGapHours >= 0 ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          />
        </div>
      </ModuleHeader>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Surface className="p-4 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Parámetros de Dotación y Rendimiento
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-slate-500">Hrs/sem Médico</span>
              <input
                type="number"
                min={0}
                value={medHoursWeek}
                onChange={(e) => setMedHoursWeek(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Rend. Médico (ctrl/hr)</span>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={medYieldPerHour}
                onChange={(e) => setMedYieldPerHour(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-500">Hrs/sem Enfermería</span>
              <input
                type="number"
                min={0}
                value={enfHoursWeek}
                onChange={(e) => setEnfHoursWeek(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Rend. Enfermería</span>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={enfYieldPerHour}
                onChange={(e) => setEnfYieldPerHour(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-500">Hrs/sem Nutrición</span>
              <input
                type="number"
                min={0}
                value={nutHoursWeek}
                onChange={(e) => setNutHoursWeek(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Rend. Nutrición</span>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={nutYieldPerHour}
                onChange={(e) => setNutYieldPerHour(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-slate-500">Hrs/sem Podología</span>
              <input
                type="number"
                min={0}
                value={podHoursWeek}
                onChange={(e) => setPodHoursWeek(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Rend. Podología</span>
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={podYieldPerHour}
                onChange={(e) => setPodYieldPerHour(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-500">Semanas hábiles anuales ({workingWeeksYear} sem.)</span>
            <input
              type="range"
              min={36}
              max={52}
              value={workingWeeksYear}
              onChange={(e) => setWorkingWeeksYear(Number(e.target.value))}
              className="w-full"
            />
          </label>
        </Surface>

        <Surface className="p-4 lg:col-span-2 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Demanda Anual Total</div>
              <div className="text-xl font-mono font-semibold mt-0.5 tabular-nums">
                {summary.totalAnnualDemand} controles
              </div>
              <div className="text-[11px] text-slate-400">
                {Math.round(summary.totalAnnualDemand / 12)} controles/mes · {summary.activeCount} activos
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Casos Complejos ECICEP / Pie Alto</div>
              <div className="text-xl font-mono font-semibold mt-0.5 tabular-nums">
                {summary.ecicepG2G3Count} G2/G3 · {summary.footHighRiskCount} pie
              </div>
              <div className="text-[11px] text-slate-400">{summary.dm2Count} pacientes con DM2 activa</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">Balance Horas Anuales</div>
              <div className="text-xl font-mono font-semibold mt-0.5 tabular-nums">
                {totalGapHours >= 0 ? `+${totalGapHours}` : totalGapHours} hrs
              </div>
              <div className="mt-1">
                <StatusIndicator
                  tone={totalGapHours >= 0 ? 'success' : 'danger'}
                  label={totalGapHours >= 0 ? 'Capacidad suficiente' : 'Brecha horaria global'}
                />
              </div>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="role" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit=" h" />
                <Tooltip content={<ChartTooltip unit=" hrs" />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="requeridas" name="Horas requeridas" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="disponibles" name="Horas disponibles" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 font-semibold">Estamento</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Controles/Año</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Rend.</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Hrs Req.</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Hrs Disp.</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Brecha Anual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.rows.map((r) => (
                  <tr key={r.estamento} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">{r.estamento}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.annualDemand}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.yieldPerHour}/h</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.hoursNeededYear}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.annualHoursAvailable}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          r.gapHoursYear >= 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        }`}
                      >
                        {r.gapHoursYear >= 0 ? `+${r.gapHoursYear}` : r.gapHoursYear} h
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      </div>
    </div>
  );
}

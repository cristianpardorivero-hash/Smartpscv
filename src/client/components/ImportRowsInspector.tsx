import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  Info,
  Search,
  Table2,
  User,
} from 'lucide-react';
import { SismauleDemoImportKind } from '../../shared/demoImportDatasets';
import { canImportCreatePatients, findPatientByNominalIdentity } from '../../shared/importPolicy';
import { matchesRutSearch } from '../../shared/rut';
import {
  normalizeHeader,
  ParsedEnfermeriaRecord,
  ParsedPieDiabeticoRecord,
  ParsedPodologiaRecord,
  ParsedTarjeteroRecord,
  parseEnfermeriaRow,
  parsePieDiabeticoRow,
  parsePodologiaRow,
  parseTarjeteroRow,
} from '../../shared/tarjeteroParser';
import { Patient } from '../../shared/types';
import { PaginationBar, SegmentedTabs } from './ui';

type ViewMode = 'clinica' | 'excel';
type RowFilter = 'todas' | 'en_tarjetero' | 'omitidas' | 'alertas';

export interface ImportRowsInspectorProps {
  importType: SismauleDemoImportKind;
  rawRows: Record<string, any>[];
  /** Pre-parsed rows (optional — when omitted, parses rawRows automatically using canonical rules) */
  parsedTarjetero?: ParsedTarjeteroRecord[];
  parsedPie?: ParsedPieDiabeticoRecord[];
  parsedPodologia?: ParsedPodologiaRecord[];
  parsedEnfermeria?: ParsedEnfermeriaRecord[];
  /** Existing patients in the app for nominal matching */
  patients: Patient[];
  /** Optional reference Tarjetero RUT set (e.g., when previewing the 4 demos together before importing Tarjetero) */
  demoTarjeteroRutBodies?: Set<string>;
  /** Compact header note */
  contextLabel?: string;
}

interface UnifiedRowMeta {
  rowIndex: number;
  excelRowNumber: number;
  valid: boolean;
  validationReason?: string;
  rutBody: string;
  rutMasked: string;
  fullName: string;
  sectorName: string;
  dateLabel: string;
  inCurrentCohort: boolean;
  inDemoTarjetero: boolean;
  isDuplicateInFile: boolean;
  dqNotes: string[];
  rawFields: Record<string, string | number | null>;
  engineOutcome: {
    badge: string;
    tone: 'emerald' | 'sky' | 'amber' | 'rose';
    explanation: string;
  };
  tarjetero?: ParsedTarjeteroRecord;
  pie?: ParsedPieDiabeticoRecord;
  podologia?: ParsedPodologiaRecord;
  enfermeria?: ParsedEnfermeriaRecord;
}

export function ImportRowsInspector({
  importType,
  rawRows,
  parsedTarjetero,
  parsedPie,
  parsedPodologia,
  parsedEnfermeria,
  patients,
  demoTarjeteroRutBodies,
  contextLabel,
}: ImportRowsInspectorProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('clinica');
  const [rowFilter, setRowFilter] = useState<RowFilter>('todas');
  const [search, setSearch] = useState('');
  const [showEmptyExcelCols, setShowEmptyExcelCols] = useState(false);
  const [showEmptyInDrawer, setShowEmptyInDrawer] = useState(false);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const fallbackCut = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const canCreate = canImportCreatePatients(importType);

  const unifiedRows = useMemo<UnifiedRowMeta[]>(() => {
    const tRows =
      importType === 'Tarjetero Cardiovascular'
        ? parsedTarjetero ?? rawRows.map((r, idx) => parseTarjeteroRow(r, fallbackCut, idx))
        : [];
    const pRows =
      importType === 'Evaluación Pie Diabético'
        ? parsedPie ?? rawRows.map((r, idx) => parsePieDiabeticoRow(r, fallbackCut, idx))
        : [];
    const poRows =
      importType === 'Procedimientos de Podología'
        ? parsedPodologia ?? rawRows.map((r, idx) => parsePodologiaRow(r, fallbackCut, idx))
        : [];
    const eRows =
      importType === 'Procedimientos de Enfermería'
        ? parsedEnfermeria ?? rawRows.map((r, idx) => parseEnfermeriaRow(r, fallbackCut, idx))
        : [];

    const seenKeys = new Set<string>();

    const checkInCohort = (rutBody: string, fullName: string) =>
      Boolean(findPatientByNominalIdentity(patients, { rutBody, fullName }));

    const buildCommon = (
      base: {
        rowIndex: number;
        valid: boolean;
        validationReason?: string;
        rutBody: string;
        rutMasked: string;
        fullName: string;
        sectorName: string;
        dqNotes: string[];
        rawFields: Record<string, string | number | null>;
      },
      dateLabel: string
    ) => {
      const key = base.rutBody || normalizeHeader(base.fullName);
      const isDuplicateInFile = Boolean(key && seenKeys.has(key));
      if (key) seenKeys.add(key);

      const inCurrentCohort = checkInCohort(base.rutBody, base.fullName);
      const inDemoTarjetero = Boolean(
        inCurrentCohort || (demoTarjeteroRutBodies && base.rutBody && demoTarjeteroRutBodies.has(base.rutBody))
      );

      let engineOutcome: UnifiedRowMeta['engineOutcome'];
      if (!base.valid) {
        engineOutcome = {
          badge: 'Error de fila',
          tone: 'rose',
          explanation: base.validationReason || 'Fila sin identificador válido; se contabiliza como error.',
        };
      } else if (canCreate) {
        if (inCurrentCohort || isDuplicateInFile) {
          engineOutcome = {
            badge: isDuplicateInFile ? 'Consolida (multi-fecha)' : 'Actualiza existente',
            tone: 'sky',
            explanation: isDuplicateInFile
              ? 'Mismo paciente aparece antes en esta planilla: consolida signos vitales, exámenes, fármacos y atención sin duplicar paciente.'
              : 'Paciente ya existe en el sistema: actualiza controles, laboratorios, diagnósticos y columnas capturadas sin sobrescribir historial.',
          };
        } else {
          engineOutcome = {
            badge: 'Crea paciente PSCV',
            tone: 'emerald',
            explanation:
              'Tarjetero Cardiovascular es la única fuente autorizada: crea el paciente bajo control, recalcula RCV, KDIGO, metas y necesidades.',
          };
        }
      } else if (inCurrentCohort) {
        engineOutcome = {
          badge: 'En Tarjetero · Consolida',
          tone: 'emerald',
          explanation: `Coincide con paciente activo del Tarjetero: enriquece su ficha clínica con este registro de ${importType}.`,
        };
      } else if (demoTarjeteroRutBodies && inDemoTarjetero) {
        engineOutcome = {
          badge: 'En Tarjetero Demo',
          tone: 'sky',
          explanation: `Coincide con un paciente de la Planilla 1 (Tarjetero Demo): al importar primero el Tarjetero, esta fila consolidará automáticamente.`,
        };
      } else {
        engineOutcome = {
          badge: 'Omitido (no en Tarjetero)',
          tone: 'amber',
          explanation: `Regla nominal estricta: no existe en Tarjetero Cardiovascular. El motor lo omitirá y nunca lo ingresará bajo control.`,
        };
      }

      const rawNum = base.rawFields['Nº'] ?? base.rawFields['N°'];
      const parsedNum = Number(rawNum);
      const excelRowNumber =
        rawNum !== null && rawNum !== undefined && rawNum !== '' && Number.isFinite(parsedNum)
          ? parsedNum
          : base.rowIndex + 1;

      return {
        rowIndex: base.rowIndex,
        excelRowNumber,
        valid: base.valid,
        validationReason: base.validationReason,
        rutBody: base.rutBody,
        rutMasked: base.rutMasked,
        fullName: base.fullName,
        sectorName: base.sectorName,
        dateLabel,
        inCurrentCohort,
        inDemoTarjetero,
        isDuplicateInFile,
        dqNotes: base.dqNotes,
        rawFields: base.rawFields,
        engineOutcome,
      };
    };

    if (importType === 'Tarjetero Cardiovascular') {
      return tRows.map((r) => ({
        ...buildCommon(r, r.controlDate || r.attentionDate),
        tarjetero: r,
      }));
    }
    if (importType === 'Evaluación Pie Diabético') {
      return pRows.map((r) => ({
        ...buildCommon(r, r.attentionDate),
        pie: r,
      }));
    }
    if (importType === 'Procedimientos de Podología') {
      return poRows.map((r) => ({
        ...buildCommon(r, r.attentionDate),
        podologia: r,
      }));
    }
    return eRows.map((r) => ({
      ...buildCommon(r, r.attentionDate),
      enfermeria: r,
    }));
  }, [
    importType,
    rawRows,
    parsedTarjetero,
    parsedPie,
    parsedPodologia,
    parsedEnfermeria,
    patients,
    demoTarjeteroRutBodies,
    fallbackCut,
    canCreate,
  ]);

  const counts = useMemo(() => {
    const enTarjetero = unifiedRows.filter((r) =>
      canCreate ? r.valid : r.valid && (r.inCurrentCohort || r.inDemoTarjetero)
    ).length;
    const omitidas = unifiedRows.filter((r) =>
      canCreate ? !r.valid : !r.valid || (!r.inCurrentCohort && !r.inDemoTarjetero)
    ).length;
    const alertas = unifiedRows.filter((r) => r.dqNotes.length > 0 || r.isDuplicateInFile).length;
    return { todas: unifiedRows.length, enTarjetero, omitidas, alertas };
  }, [unifiedRows, canCreate]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter((r) => {
      if (rowFilter === 'en_tarjetero') {
        const match = canCreate ? r.valid : r.valid && (r.inCurrentCohort || r.inDemoTarjetero);
        if (!match) return false;
      } else if (rowFilter === 'omitidas') {
        const isOmitted = canCreate ? !r.valid : !r.valid || (!r.inCurrentCohort && !r.inDemoTarjetero);
        if (!isOmitted) return false;
      } else if (rowFilter === 'alertas') {
        if (r.dqNotes.length === 0 && !r.isDuplicateInFile) return false;
      }
      if (!q) return true;
      const haystack = [
        r.fullName,
        r.rutMasked,
        r.rutBody,
        r.sectorName,
        r.dateLabel,
        r.engineOutcome.badge,
        ...r.dqNotes,
        ...(r.tarjetero?.diagnoses ?? []),
        ...(r.podologia?.procedures ?? []),
        ...(r.enfermeria?.procedures ?? []),
        r.pie?.riskLabelRaw ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q) || matchesRutSearch(r.rutMasked, q) || matchesRutSearch(r.rutBody, q);
    });
  }, [unifiedRows, rowFilter, search, canCreate]);

  // All Excel headers across the dataset
  const excelColumns = useMemo(() => {
    const allCols = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];
    if (showEmptyExcelCols) return allCols;
    return allCols.filter((col) =>
      unifiedRows.some((r) => {
        const v = r.rawFields[col];
        return v !== null && v !== undefined && String(v).trim() !== '';
      })
    );
  }, [rawRows, unifiedRows, showEmptyExcelCols]);

  const totalExcelCols = rawRows.length > 0 ? Object.keys(rawRows[0]).length : 0;

  const effectivePageSize = pageSize <= 0 ? Math.max(1, filteredRows.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * effectivePageSize, safePage * effectivePageSize);

  const selectedRow = useMemo(
    () => unifiedRows.find((r) => r.rowIndex === selectedRowIndex) ?? null,
    [unifiedRows, selectedRowIndex]
  );

  const badgeToneClass = (tone: UnifiedRowMeta['engineOutcome']['tone']) => {
    if (tone === 'emerald') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    }
    if (tone === 'sky') {
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800';
    }
    if (tone === 'amber') {
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
    }
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
  };

  const borderToneClass = (r: UnifiedRowMeta) => {
    if (!r.valid) return 'border-l-rose-500 bg-rose-50/30 dark:bg-rose-950/15';
    if (r.dqNotes.length > 0) return 'border-l-amber-500 bg-amber-50/25 dark:bg-amber-950/15';
    if (r.engineOutcome.tone === 'amber') return 'border-l-amber-400 bg-amber-50/20 dark:bg-amber-950/10';
    if (r.engineOutcome.tone === 'sky') return 'border-l-sky-500';
    return 'border-l-emerald-500';
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Toolbar: filters + view mode + search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <SegmentedTabs
          value={rowFilter}
          onChange={(v) => {
            setRowFilter(v as RowFilter);
            setPage(1);
          }}
          items={[
            { id: 'todas', label: 'Todas las filas', count: counts.todas },
            {
              id: 'en_tarjetero',
              label: canCreate ? 'Válidas' : 'En Tarjetero',
              count: counts.enTarjetero,
              dotColorClass: 'bg-emerald-500',
            },
            {
              id: 'omitidas',
              label: canCreate ? 'Con error' : 'Omitidas',
              count: counts.omitidas,
              dotColorClass: 'bg-amber-500',
            },
            {
              id: 'alertas',
              label: 'Alertas / Duplicados',
              count: counts.alertas,
              dotColorClass: 'bg-rose-500',
            },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shadow-xs">
            <button
              type="button"
              onClick={() => setViewMode('clinica')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                viewMode === 'clinica'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Vista Clínica
            </button>
            <button
              type="button"
              onClick={() => setViewMode('excel')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                viewMode === 'excel'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Excel Completo ({excelColumns.length}/{totalExcelCols} cols)
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar paciente, RUT, sector..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-56 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>
      </div>

      {viewMode === 'excel' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px]">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>
              Mostrando <strong className="font-mono">{excelColumns.length}</strong> de{' '}
              <strong className="font-mono">{totalExcelCols}</strong> columnas canónicas SISMAULE (desplaza horizontalmente para revisar todas las columnas).
            </span>
          </div>
          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
            <input
              type="checkbox"
              checked={showEmptyExcelCols}
              onChange={(e) => setShowEmptyExcelCols(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
            />
            Mostrar también columnas vacías ({totalExcelCols - excelColumns.length})
          </label>
        </div>
      )}

      {contextLabel && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span>{contextLabel} Haz clic en cualquier fila para inspeccionar todas sus columnas capturadas y el comportamiento del motor.</span>
        </div>
      )}

      {/* Main Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="overflow-x-auto max-h-[460px]">
          {viewMode === 'excel' ? (
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap sticky left-0 bg-slate-50 dark:bg-slate-950 z-20 border-r border-slate-200 dark:border-slate-800">
                    Acción Motor
                  </th>
                  {excelColumns.map((col) => (
                    <th key={col} className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRows.map((r) => {
                  const isSelected = selectedRowIndex === r.rowIndex;
                  return (
                    <tr
                      key={r.rowIndex}
                      onClick={() => setSelectedRowIndex(isSelected ? null : r.rowIndex)}
                      className={`cursor-pointer border-l-4 transition-colors hover:bg-indigo-50/40 dark:hover:bg-indigo-950/25 ${borderToneClass(
                        r
                      )} ${isSelected ? 'bg-indigo-50/70 dark:bg-indigo-950/40' : ''}`}
                    >
                      <td className="py-2 px-2.5 whitespace-nowrap sticky left-0 bg-white/95 dark:bg-slate-900/95 border-r border-slate-100 dark:border-slate-800">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${badgeToneClass(
                            r.engineOutcome.tone
                          )}`}
                        >
                          {r.engineOutcome.badge}
                        </span>
                      </td>
                      {excelColumns.map((col) => {
                        const v = r.rawFields[col];
                        const display = v === null || v === undefined || v === '' ? '—' : String(v);
                        return (
                          <td
                            key={col}
                            className={`py-2 px-2.5 whitespace-nowrap max-w-[220px] truncate ${
                              display === '—' ? 'text-slate-300 dark:text-slate-700' : 'text-slate-800 dark:text-slate-200'
                            }`}
                            title={display}
                          >
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Fila</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Paciente / RUT</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Resultado Motor</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Fecha</th>
                  {importType === 'Tarjetero Cardiovascular' && (
                    <>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Tipo / Sector</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Diagnósticos</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">PA / IMC</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Labs Clave</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">RCV / ECICEP</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Fármacos</th>
                    </>
                  )}
                  {importType === 'Evaluación Pie Diabético' && (
                    <>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Riesgo Ulceración</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Úlcera / Amp.</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Sensibilidad</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Deformidad</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Pulsos Aus.</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Próx. Control</th>
                    </>
                  )}
                  {importType === 'Procedimientos de Podología' && (
                    <>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Lugar / Modalidad</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Diabético</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Compra Serv.</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Procedimientos Realizados</th>
                    </>
                  )}
                  {importType === 'Procedimientos de Enfermería' && (
                    <>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Funcionario / Modalidad</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Diabético</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Señales Clínicas</th>
                      <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">Procedimientos Realizados</th>
                    </>
                  )}
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-right">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRows.map((r) => {
                  const isSelected = selectedRowIndex === r.rowIndex;
                  const nonEmptyCount = Object.values(r.rawFields).filter(
                    (v) => v !== null && v !== undefined && String(v).trim() !== ''
                  ).length;

                  return (
                    <tr
                      key={r.rowIndex}
                      onClick={() => setSelectedRowIndex(isSelected ? null : r.rowIndex)}
                      className={`cursor-pointer border-l-4 transition-colors hover:bg-indigo-50/40 dark:hover:bg-indigo-950/25 ${borderToneClass(
                        r
                      )} ${isSelected ? 'bg-indigo-50/70 dark:bg-indigo-950/40' : ''}`}
                    >
                      <td className="py-2.5 px-2.5 font-mono text-slate-500 whitespace-nowrap">
                        #{r.excelRowNumber}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                            <User className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {r.fullName || 'Sin nombre'}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono whitespace-nowrap">
                              {r.rutMasked}
                              {r.tarjetero?.age != null
                                ? ` · ${r.tarjetero.age}a · ${r.tarjetero.sex === 'Masculino' ? 'M' : 'F'}`
                                : r.pie?.age != null
                                ? ` · ${r.pie.age}a`
                                : r.podologia?.age != null
                                ? ` · ${r.podologia.age}a`
                                : r.enfermeria?.age != null
                                ? ` · ${r.enfermeria.age}a`
                                : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${badgeToneClass(
                              r.engineOutcome.tone
                            )}`}
                          >
                            {r.engineOutcome.badge}
                          </span>
                          {r.dqNotes.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {r.dqNotes.length} alerta calidad
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {r.dateLabel}
                      </td>

                      {/* TARJETERO */}
                      {r.tarjetero && (
                        <>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {r.tarjetero.attentionType}
                            </div>
                            <div
                              className={`text-[10px] ${
                                r.tarjetero.sectorName === 'Sin sector'
                                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              {r.tarjetero.sectorName}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 max-w-[170px]">
                            <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {r.tarjetero.diagnoses.join(', ') || 'Sin dx'}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono truncate">
                              {r.tarjetero.cie10Codes.join(' · ') || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                            <div>
                              {r.tarjetero.vitals?.pas && r.tarjetero.vitals?.pad
                                ? `${r.tarjetero.vitals.pas}/${r.tarjetero.vitals.pad}`
                                : '—'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              IMC {r.tarjetero.vitals?.bmi ?? '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 max-w-[200px]">
                            <div className="truncate text-slate-700 dark:text-slate-300">
                              {r.tarjetero.labs
                                .filter((l) => ['HbA1c', 'LDL', 'VFGe', 'RAC'].includes(l.analyte))
                                .map((l) => `${l.analyte}:${l.valueNumeric}`)
                                .join(' · ') || '—'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r.tarjetero.labs.length} exámenes extraídos
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {r.tarjetero.cvRisk ?? 'S/D'}
                            </span>{' '}
                            <span className="text-slate-400">·</span>{' '}
                            <span className="font-mono text-indigo-700 dark:text-indigo-300 font-semibold">
                              {r.tarjetero.ecicepStratum ?? 'G?'}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <span className="font-mono font-medium">{r.tarjetero.medications.length}</span> activos
                          </td>
                        </>
                      )}

                      {/* PIE DIABÉTICO */}
                      {r.pie && (
                        <>
                          <td className="py-2.5 px-2.5 whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                            {r.pie.riskLabelRaw || r.pie.riskCategory}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {r.pie.ulcerHistory ? (
                              <span className="text-rose-700 dark:text-rose-300 font-semibold">
                                Sí{r.pie.amputationHistory ? ' (Amp.)' : ''}
                              </span>
                            ) : (
                              'No'
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <span
                              className={
                                r.pie.monofilamentStatus !== 'Normal'
                                  ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                  : 'text-slate-700 dark:text-slate-300'
                              }
                            >
                              {r.pie.protectiveSensitivityRaw || r.pie.monofilamentStatus}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">{r.pie.deformity ? 'Sí' : 'No'}</td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {r.pie.absentPulses ? (
                              <span className="text-rose-700 dark:text-rose-300 font-semibold">Sí</span>
                            ) : (
                              'No'
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                            {r.pie.nextDueAt}
                          </td>
                        </>
                      )}

                      {/* PODOLOGÍA */}
                      {r.podologia && (
                        <>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {r.podologia.settingRaw}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r.podologia.modality} · {r.podologia.workShift || 'Jornada N/I'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {r.podologia.isDiabeticPatient ? 'Sí' : 'No'}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {r.podologia.servicePurchase ? (
                              <span className="text-indigo-700 dark:text-indigo-300 font-semibold">SÍ</span>
                            ) : (
                              'NO'
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 max-w-[260px]">
                            <div className="flex flex-wrap gap-1">
                              {r.podologia.procedures.map((p) => (
                                <span
                                  key={p}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px]"
                                >
                                  {p}
                                </span>
                              ))}
                              {r.podologia.procedures.length === 0 && (
                                <span className="text-slate-400">Sin procedimiento marcado</span>
                              )}
                            </div>
                          </td>
                        </>
                      )}

                      {/* ENFERMERÍA */}
                      {r.enfermeria && (
                        <>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {r.enfermeria.professionalTitleRaw || r.enfermeria.professionalRole}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r.enfermeria.settingRaw} ({r.enfermeria.modality})
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {r.enfermeria.isDiabeticPatient ? 'Sí' : 'No'}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <div className="flex flex-wrap gap-1">
                              {r.enfermeria.hasDiabeticFootUlcer && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-medium">
                                  Úlcera Pie Diab.
                                </span>
                              )}
                              {r.enfermeria.performedEcg && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-medium">
                                  Actualiza ECG
                                </span>
                              )}
                              {r.enfermeria.isPalliativeCare && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[10px] font-medium">
                                  Cuid. Paliativos
                                </span>
                              )}
                              {!r.enfermeria.hasDiabeticFootUlcer &&
                                !r.enfermeria.performedEcg &&
                                !r.enfermeria.isPalliativeCare && <span className="text-slate-400">Estándar</span>}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 max-w-[260px]">
                            <div className="flex flex-wrap gap-1">
                              {r.enfermeria.procedures.map((p) => (
                                <span
                                  key={p}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px]"
                                >
                                  {p}
                                </span>
                              ))}
                              {r.enfermeria.procedures.length === 0 && (
                                <span className="text-slate-400">Sin procedimiento marcado</span>
                              )}
                            </div>
                          </td>
                        </>
                      )}

                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                          {nonEmptyCount}/{totalExcelCols} cols
                          {isSelected ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {pagedRows.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-8 text-center text-slate-400">
                      No hay filas que coincidan con el filtro o búsqueda actual.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {filteredRows.length > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
            <PaginationBar
              page={safePage}
              totalPages={totalPages}
              pageSize={effectivePageSize}
              totalItems={filteredRows.length}
              itemLabel="filas"
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>

      {/* Selected Row Full Column-by-Column Audit Panel */}
      {selectedRow && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/25 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Auditoría Fila #{selectedRow.excelRowNumber} — {selectedRow.fullName || 'Sin nombre'} (
                  {selectedRow.rutMasked})
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${badgeToneClass(
                    selectedRow.engineOutcome.tone
                  )}`}
                >
                  {selectedRow.engineOutcome.badge}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                <strong>Qué hará el motor al importar:</strong> {selectedRow.engineOutcome.explanation}
              </p>
              {selectedRow.dqNotes.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 space-y-0.5">
                  {selectedRow.dqNotes.map((note, idx) => (
                    <div key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <span>{note}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEmptyInDrawer}
                  onChange={(e) => setShowEmptyInDrawer(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                />
                Incluir celdas vacías
              </label>
              <button
                type="button"
                onClick={() => setSelectedRowIndex(null)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cerrar ficha
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-[11px]">
            {Object.entries(selectedRow.rawFields)
              .filter(([, v]) => showEmptyInDrawer || (v !== null && v !== undefined && String(v).trim() !== ''))
              .map(([k, v]) => {
                const isEmpty = v === null || v === undefined || String(v).trim() === '';
                return (
                  <div
                    key={k}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                      isEmpty
                        ? 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800/60'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="text-slate-500 truncate" title={k}>
                      {k}
                    </span>
                    <span
                      className={`font-mono truncate max-w-[160px] ${
                        isEmpty ? 'text-slate-300 dark:text-slate-700' : 'text-slate-900 dark:text-slate-100 font-medium'
                      }`}
                      title={String(v ?? '')}
                    >
                      {isEmpty ? '—' : String(v)}
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}

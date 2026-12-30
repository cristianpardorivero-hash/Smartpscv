import { BirthDateSource, Patient } from './types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(raw: string | null | undefined): raw is string {
  if (!raw || !ISO_DATE_RE.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Calcula la fecha de nacimiento exacta (YYYY-MM-DD) restando `ageDays`
 * ("Edad Expresada en Días") desde la fecha de referencia (`F.Atención`) en UTC.
 * Valida consistencia con `ageYears` si está presente para evitar interpretar
 * columnas con días residuales (0–30) como días totales de vida.
 */
export function deriveBirthDateFromAgeDays(
  referenceDateIso: string | null | undefined,
  ageDays: number | null | undefined,
  ageYears?: number | null
): string | null {
  if (!isValidIsoDate(referenceDateIso)) return null;
  if (ageDays === null || ageDays === undefined || !Number.isFinite(ageDays)) return null;
  const daysInt = Math.round(ageDays);
  if (daysInt < 1 || daysInt > 45000) return null;

  if (ageYears !== null && ageYears !== undefined && Number.isFinite(ageYears) && ageYears >= 0) {
    const impliedYears = daysInt / 365.2425;
    if (Math.abs(impliedYears - ageYears) > 1.25) {
      return null;
    }
  }

  const [y, m, d] = referenceDateIso.split('-').map(Number);
  const birthDt = new Date(Date.UTC(y, m - 1, d - daysInt));
  const by = birthDt.getUTCFullYear();
  if (by < 1900 || by > y) return null;

  const bm = String(birthDt.getUTCMonth() + 1).padStart(2, '0');
  const bd = String(birthDt.getUTCDate()).padStart(2, '0');
  return `${by}-${bm}-${bd}`;
}

/**
 * Calcula años cumplidos exactos a una fecha de referencia (`cutDate` o fecha de consulta).
 */
export function computeAgeAtDate(
  birthDateIso: string | null | undefined,
  referenceDateIso: string | null | undefined,
  fallbackAge = 0
): number {
  if (!isValidIsoDate(birthDateIso) || !isValidIsoDate(referenceDateIso)) {
    return Number.isFinite(fallbackAge) ? fallbackAge : 0;
  }
  const [by, bm, bd] = birthDateIso.split('-').map(Number);
  const [ry, rm, rd] = referenceDateIso.split('-').map(Number);
  let age = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) {
    age -= 1;
  }
  return Math.max(0, age);
}

/**
 * Determina si el paciente ya cuenta con una fecha de nacimiento confiable
 * (calculada una sola vez desde `Edad Expresada en Días` o registrada manualmente/por planilla).
 * Fechas estimadas (`estimated`) o registros legados/sintéticos sin fuente explícita
 * retornan `false` para permitir relleno único y evitar sobreescribir `age` en datos sin fecha exacta.
 */
export function hasReliableBirthDate(
  patient: Pick<Patient, 'birthDate' | 'birthDateSource' | 'isSynthetic'>
): boolean {
  if (!isValidIsoDate(patient.birthDate)) return false;
  return patient.birthDateSource === 'manual' || patient.birthDateSource === 'exact_days';
}

/**
 * Resuelve la edad efectiva al día de consulta / corte (`cutDateIso`).
 * Usa la fecha de nacimiento cuando es confiable; en caso contrario mantiene
 * la edad registrada para evitar saltos artificiales por fechas estimadas `AAAA-06-15`.
 */
export function resolveEffectiveAgeAtDate(
  patient: Pick<Patient, 'age' | 'birthDate' | 'birthDateSource' | 'isSynthetic'>,
  cutDateIso: string | null | undefined
): number {
  if (hasReliableBirthDate(patient) && isValidIsoDate(cutDateIso)) {
    return computeAgeAtDate(patient.birthDate, cutDateIso, patient.age);
  }
  return Number.isFinite(patient.age) ? patient.age : 0;
}

function normalizeLookupKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
}

function parseLooseNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).trim().replace(/\./g, '').replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Intenta rellenar una única vez `birthDate` desde columnas ya capturadas en el paciente
 * (`Edad Expresada en Días` + `F.Atención`) o desde `encounters[].rawPayload`.
 * Nunca sobreescribe una fecha ya confiable (`exact_days` o `manual`).
 */
export function tryBackfillBirthDateFromCapturedColumns(
  patient: Patient,
  parseDateFn: (raw: unknown, fallback: string | null) => string | null
): boolean {
  if (hasReliableBirthDate(patient)) return false;

  const tryExtractFromRecord = (
    entries: Array<[string, unknown]>,
    fallbackDate: string | null
  ): string | null => {
    let ageDays: number | null = null;
    let ageYears: number | null = null;
    let refDate: string | null = null;

    for (const [key, val] of entries) {
      if (val === null || val === undefined || String(val).trim() === '') continue;
      const nk = normalizeLookupKey(key);
      if (nk === 'edad expresada en dias' || nk === 'edad en dias') {
        ageDays = parseLooseNumber(val);
      } else if (nk === 'edad expresada en anos' || nk === 'edad') {
        ageYears = parseLooseNumber(val);
      } else if (nk === 'f atencion' || nk === 'fecha atencion' || nk === 'fecha de atencion') {
        const parsed = parseDateFn(val, null);
        if (parsed) refDate = parsed;
      }
    }

    const effectiveRef = refDate || fallbackDate;
    return deriveBirthDateFromAgeDays(effectiveRef, ageDays, ageYears ?? patient.age);
  };

  // 1. Prefer encounters rawPayload where F.Atención and Edad en Días belong to the exact same row
  for (const enc of patient.encounters || []) {
    if (!enc.rawPayload) continue;
    const derived = tryExtractFromRecord(
      Object.entries(enc.rawPayload),
      isValidIsoDate(enc.encounterDate) ? enc.encounterDate : null
    );
    if (derived) {
      patient.birthDate = derived;
      patient.birthDateSource = 'exact_days';
      return true;
    }
  }

  // 2. Fallback to consolidated capturedColumns
  if (patient.capturedColumns) {
    const entries: Array<[string, unknown]> = [];
    let daysUpdatedAt: string | null = null;
    for (const [k, meta] of Object.entries(patient.capturedColumns)) {
      if (!meta) continue;
      entries.push([k, meta.value]);
      const nk = normalizeLookupKey(k);
      if ((nk === 'edad expresada en dias' || nk === 'edad en dias') && isValidIsoDate(meta.updatedAt)) {
        daysUpdatedAt = meta.updatedAt;
      }
    }
    const derived = tryExtractFromRecord(entries, daysUpdatedAt);
    if (derived) {
      patient.birthDate = derived;
      patient.birthDateSource = 'exact_days';
      return true;
    }
  }

  return false;
}

export function getBirthDateSourceLabel(source?: BirthDateSource): string {
  if (source === 'manual') return 'Registrada';
  if (source === 'exact_days') return 'Calculada por edad en días';
  return 'Estimada';
}

export function formatBirthDateDisplay(birthDateIso: string | null | undefined): string {
  if (!isValidIsoDate(birthDateIso)) return 'Sin registro';
  const [y, m, d] = birthDateIso.split('-');
  return `${d}-${m}-${y}`;
}

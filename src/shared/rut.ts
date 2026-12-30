/**
 * Normaliza un RUT para búsqueda eliminando puntos, guiones y espacios.
 * Ej: "12.345.678-9" -> "123456789", "7.867.396-*" -> "7867396*"
 */
export function normalizeRutForSearch(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .toLowerCase()
    .replace(/[.\-\s]/g, '');
}

/**
 * Elimina únicamente los puntos y espacios de un RUT (conservando guion/DV si existe).
 * Ej: "12.345.678-9" -> "12345678-9"
 */
export function stripRutDots(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/\./g, '')
    .trim();
}

/**
 * Verifica si un RUT coincide con un término de búsqueda con o sin puntos,
 * guiones o espacios (ej. buscar "7867396" o "7867396-*" encuentra "7.867.396-*",
 * y buscar "123456789" o "12.345.678-9" encuentra ambos formatos).
 */
export function matchesRutSearch(
  rutValue: string | undefined | null,
  query: string | undefined | null
): boolean {
  const qRaw = String(query ?? '').trim().toLowerCase();
  if (!qRaw || !rutValue) return false;

  const qClean = normalizeRutForSearch(qRaw);
  if (!qClean) return false;

  const targetRaw = String(rutValue).toLowerCase();
  if (targetRaw.includes(qRaw)) return true;

  const qNoDots = qRaw.replace(/[.\s]/g, '');
  const targetNoDots = targetRaw.replace(/[.\s]/g, '');
  if (qNoDots && targetNoDots.includes(qNoDots)) return true;

  const targetClean = normalizeRutForSearch(targetRaw);
  if (qClean.length >= 2 && targetClean.includes(qClean)) return true;

  return false;
}

/**
 * Shared security, DLP, Excel formula neutralization, URL validation,
 * and Ley 21.719 data minimization utilities.
 */

export function isSafeHttpsUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return isSafeHttpsUrl(raw) ? raw.trim() : null;
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel Injection)
 * while preserving numeric values and standard clinical text.
 */
export function sanitizeExcelCell(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  if (typeof value === 'boolean') return value;
  const str = String(value);
  if (str.length === 0) return '';
  // Guard against leading formula triggers (=, +, -, @, tab, CR) unless it's a pure negative/positive number
  if (/^[\t\r=+\-@]/.test(str) && !/^[+-]?\d+([.,]\d+)?$/.test(str.trim())) {
    return `'${str}`;
  }
  return str;
}

export interface DlpFinding {
  type: 'RUT_CHILENO' | 'TELEFONO' | 'CORREO_ELECTRONICO' | 'NOMBRE_PACIENTE';
  label: string;
  matchPreview: string;
}

export interface DlpScanResult {
  hasFindings: boolean;
  findings: DlpFinding[];
  redactedText: string;
}

function normalizeForMatch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Scans free-text user input (e.g. PSCV Copilot prompts) for personally identifiable
 * Chilean health data (RUT, phone numbers, emails, and active cohort patient names).
 */
export function scanAndSanitizeForDlp(
  text: string,
  knownPatientNames: string[] = []
): DlpScanResult {
  const findings: DlpFinding[] = [];
  let redacted = text;

  // 1. Chilean RUT patterns (e.g., 12.345.678-9, 12345678-K, 7.867.396-*)
  const rutRegex = /\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK*]\b/g;
  redacted = redacted.replace(rutRegex, (match) => {
    findings.push({
      type: 'RUT_CHILENO',
      label: 'RUT / RUN chileno',
      matchPreview: `${match.slice(0, 3)}***`,
    });
    return '[RUT_REDACTADO]';
  });

  // 1b. Obfuscated / spaced / underscore-separated Chilean RUTs (e.g., "1 2 . 3 4 5 . 6 7 8 - 9" or "12_345_678-K")
  const obfuscatedRutRegex =
    /(?<!\d)(?:\d[\s._-]*){7,8}[\s_-]+[\dkK*](?![\w\d])/g;
  redacted = redacted.replace(obfuscatedRutRegex, (match) => {
    const compact = match.replace(/[\s._-]/g, '');
    if (compact.length < 8 || compact.length > 9) return match;
    findings.push({
      type: 'RUT_CHILENO',
      label: 'RUT / RUN chileno (formato espaciado u ofuscado)',
      matchPreview: `${compact.slice(0, 2)}*****`,
    });
    return '[RUT_REDACTADO]';
  });

  // 2. Unformatted 7-8 digit patient RUT body preceded by RUT/RUN/paciente keywords
  const rutBodyRegex = /\b(rut|run|paciente)\s*[:#-]?\s*(\d{7,8})\b/gi;
  redacted = redacted.replace(rutBodyRegex, (_full, kw: string, digits: string) => {
    findings.push({
      type: 'RUT_CHILENO',
      label: 'Identificador numérico RUT/RUN',
      matchPreview: `${digits.slice(0, 2)}*****`,
    });
    return `${kw} [RUT_REDACTADO]`;
  });

  // 3. Email addresses
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  redacted = redacted.replace(emailRegex, (match) => {
    findings.push({
      type: 'CORREO_ELECTRONICO',
      label: 'Correo electrónico',
      matchPreview: `${match.slice(0, 2)}***@***`,
    });
    return '[CORREO_REDACTADO]';
  });

  // 4. Chilean mobile / landline phone numbers (+56 9 1234 5678, 9-87654321, etc.)
  const phoneRegex = /(?:\+?56\s*9[\s-]?\d{4}[\s-]?\d{4}|\b9[\s-]?\d{4}[\s-]?\d{4}\b)/g;
  redacted = redacted.replace(phoneRegex, (match) => {
    findings.push({
      type: 'TELEFONO',
      label: 'Teléfono personal',
      matchPreview: `${match.slice(0, 4)}****`,
    });
    return '[TELEFONO_REDACTADO]';
  });

  // 5. Known patient full names or two-token surname/name pairs from the active cohort
  const accentMap: Record<string, string> = {
    a: '[aáàäâ]',
    e: '[eéèëê]',
    i: '[iíìïî]',
    o: '[oóòöô]',
    u: '[uúùüû]',
    n: '[nñ]',
  };
  const buildAccentPattern = (normTokens: string[]) =>
    new RegExp(
      `(?<![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])${normTokens
        .map((t) =>
          t
            .split('')
            .map((ch) => accentMap[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('')
        )
        .join('\\s+')}(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])`,
      'gi'
    );

  const DLP_NAME_STOPWORDS = new Set([
    'para',
    'como',
    'sobre',
    'entre',
    'sector',
    'salud',
    'rural',
    'urbano',
    'control',
    'paciente',
    'riesgo',
    'alto',
    'bajo',
    'medio',
    'maria',
    'jose',
    'juan',
    'luis',
    'rosa',
    'carmen',
    'carlos',
    'manuel',
    'santa',
    'hospital',
  ]);

  let normalizedInput = normalizeForMatch(redacted);
  for (const fullName of knownPatientNames) {
    const cleanName = fullName.trim();
    if (cleanName.length < 6) continue;
    const normName = normalizeForMatch(cleanName);
    const normTokens = normName.split(/\s+/).filter(Boolean);
    if (normTokens.length === 0) continue;

    let matchedThisPatient = false;
    if (normalizedInput.includes(normName)) {
      findings.push({
        type: 'NOMBRE_PACIENTE',
        label: 'Nombre de paciente registrado en cohorte',
        matchPreview: `${cleanName.slice(0, 2)}***`,
      });
      redacted = redacted.replace(buildAccentPattern(normTokens), '[PACIENTE_REDACTADO]');
      normalizedInput = normalizeForMatch(redacted);
      matchedThisPatient = true;
    }

    if (!matchedThisPatient && normTokens.length >= 2) {
      // Check consecutive 2-token pairs (e.g., paternal+maternal surnames in Tarjetero "SOTO REYES ...")
      // requiring both tokens >= 4 chars and at least one non-generic token to prevent false positives
      for (let i = 0; i < normTokens.length - 1; i++) {
        const t1 = normTokens[i];
        const t2 = normTokens[i + 1];
        if (t1.length < 4 || t2.length < 4) continue;
        if (DLP_NAME_STOPWORDS.has(t1) && DLP_NAME_STOPWORDS.has(t2)) continue;
        const pairCheck = new RegExp(`\\b${t1.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+${t2.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        if (pairCheck.test(normalizedInput)) {
          findings.push({
            type: 'NOMBRE_PACIENTE',
            label: 'Coincidencia parcial de nombre/apellidos de paciente en cohorte',
            matchPreview: `${t1.slice(0, 2)}*** ${t2.slice(0, 2)}***`,
          });
          redacted = redacted.replace(buildAccentPattern([t1, t2]), '[PACIENTE_REDACTADO]');
          normalizedInput = normalizeForMatch(redacted);
          break;
        }
      }
    }
  }

  return {
    hasFindings: findings.length > 0,
    findings,
    redactedText: redacted,
  };
}

/**
 * Columns classified as specially protected personal categories under Chile's Ley 21.719
 * (ethnic/indigenous origin, migrant status, personal contact data) that must be minimized
 * or excluded from raw Excel capture unless explicitly authorized.
 */
const SENSITIVE_EXCEL_COLUMN_TOKENS = [
  'pueblo indigena',
  'pueblo originario',
  'etnia',
  'poblacion migrante',
  'migrante',
  'nacionalidad',
  'telefono',
  'celular',
  'fono',
  'correo',
  'email',
  'direccion',
  'domicilio',
];

export function isSensitiveExcelColumn(header: string): boolean {
  const norm = normalizeForMatch(header);
  return SENSITIVE_EXCEL_COLUMN_TOKENS.some((token) => norm.includes(token));
}

export function filterMinimizedRawFields(
  rawFields: Record<string, string | number | null> | undefined,
  minimizeEnabled: boolean
): {
  keptFields: Record<string, string | number | null>;
  omittedSensitiveColumns: string[];
} {
  const keptFields: Record<string, string | number | null> = {};
  const omittedSensitiveColumns: string[] = [];
  if (!rawFields || typeof rawFields !== 'object') {
    return { keptFields, omittedSensitiveColumns };
  }
  for (const [col, val] of Object.entries(rawFields)) {
    if (val === null || val === undefined || String(val).trim() === '') continue;
    if (minimizeEnabled && isSensitiveExcelColumn(col)) {
      omittedSensitiveColumns.push(col);
      continue;
    }
    keptFields[col] = val;
  }
  return { keptFields, omittedSensitiveColumns };
}

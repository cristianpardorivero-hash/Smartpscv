import { DpiaAssessment, ProcessingActivityRecord } from './types';

/**
 * Feriados legales fijos de Chile (MM-DD) para cómputo de plazos en días hábiles
 * conforme a la Ley N° 21.719 (30 días hábiles para responder solicitudes ARCOP).
 */
const CHILEAN_FIXED_HOLIDAYS_MMDD = new Set([
  '01-01', // Año Nuevo
  '05-01', // Día del Trabajador
  '05-21', // Día de las Glorias Navales
  '07-16', // Día de la Virgen del Carmen
  '08-15', // Asunción de la Virgen
  '09-18', // Independencia Nacional
  '09-19', // Día de las Glorias del Ejército
  '10-31', // Día de las Iglesias Evangélicas y Protestantes
  '11-01', // Día de Todos los Santos
  '12-08', // Inmaculada Concepción
  '12-25', // Navidad
]);

export function isChileanBusinessDay(dateUtc: Date): boolean {
  const day = dateUtc.getUTCDay();
  if (day === 0 || day === 6) return false; // Domingo o Sábado
  const mm = String(dateUtc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dateUtc.getUTCDate()).padStart(2, '0');
  return !CHILEAN_FIXED_HOLIDAYS_MMDD.has(`${mm}-${dd}`);
}

/**
 * Suma días hábiles chilenos (lunes a viernes no feriados fijos) a una fecha ISO YYYY-MM-DD.
 */
export function addChileanBusinessDaysIso(startIsoDate: string, businessDays: number): string {
  const base = new Date(`${startIsoDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    return startIsoDate;
  }
  let remaining = Math.max(0, Math.floor(businessDays));
  while (remaining > 0) {
    base.setUTCDate(base.getUTCDate() + 1);
    if (isChileanBusinessDay(base)) {
      remaining--;
    }
  }
  return base.toISOString().slice(0, 10);
}

/**
 * Calcula los 3 plazos legales de notificación al CSIRT Nacional (Ley N° 21.663):
 * - Alerta temprana: 3 horas
 * - Informe de actualización: 72 horas
 * - Informe final: 15 días corridos
 */
export function computeCsirtDeadlines(detectedAtIso: string): {
  csirtEarlyAlertDeadline: string;
  csirtReportDeadline: string;
  csirtFinalReportDeadline: string;
} {
  const baseMs = new Date(detectedAtIso).getTime();
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  return {
    csirtEarlyAlertDeadline: new Date(safeBase + 3 * 3600_000).toISOString(),
    csirtReportDeadline: new Date(safeBase + 72 * 3600_000).toISOString(),
    csirtFinalReportDeadline: new Date(safeBase + 15 * 24 * 3600_000).toISOString(),
  };
}

export function buildDefaultRatRecords(cutDate = '2026-12-02'): ProcessingActivityRecord[] {
  return [
    {
      id: 'rat-pscv-01',
      institutionId: 'inst-curepto',
      activityName: 'Gestión Clínica Nominal Programa Salud Cardiovascular (PSCV / ECICEP)',
      purpose: 'Seguimiento longitudinal de pacientes con HTA, DM2, dislipidemia, ERC y pie diabético en APS.',
      legalBasis: 'Ley N° 20.584 Art. 12-13 · DS N° 41 MINSAL · Ley N° 21.719 Art. 16 ter (prestación de salud)',
      dataCategories: 'Identificación seudonimizada, diagnósticos CIE-10, signos vitales, exámenes de laboratorio, fármacos FOFAR',
      recipients: 'Equipo tratante autorizado del establecimiento y Servicio de Salud Maule (estadística agregada REM)',
      internationalTransfer: false,
      retentionPeriod: 'Mínimo 15 años desde la última atención (DS N° 41 MINSAL)',
      securityMeasures: 'RBAC en servidor, aislamiento territorial, cifrado AES-256-GCM en reposo, auditoría SHA-256, MFA TOTP',
      lastReviewedAt: cutDate,
      ownerRole: 'Referente PSCV / Dirección',
    },
    {
      id: 'rat-rem-02',
      institutionId: 'inst-curepto',
      activityName: 'Generación de Reportes Estadísticos Oficiales REM-P / DEIS',
      purpose: 'Consolidación estadística mensual y semestral de cobertura, compensación y prestaciones de salud.',
      legalBasis: 'Obligación legal sanitaria MINSAL / DEIS · Ley N° 21.719 Art. 13 letra c)',
      dataCategories: 'Cifras estadísticas agregadas por grupo etario, sexo y prestación (sin identificación nominal en salida REM)',
      recipients: 'Unidad de Estadística, Dirección y Servicio de Salud Maule / DEIS MINSAL',
      internationalTransfer: false,
      retentionPeriod: '15 años junto con trazabilidad de cortes y respaldos',
      securityMeasures: 'Generación controlada en servidor con marca de agua SHA-256 y bitácora previa obligatoria',
      lastReviewedAt: cutDate,
      ownerRole: 'Estadística / DEIS',
    },
    {
      id: 'rat-ai-03',
      institutionId: 'inst-curepto',
      activityName: 'Análisis Epidemiológico Asistido por IA (PSCV Copilot)',
      purpose: 'Síntesis ejecutiva de brechas poblacionales agregadas para apoyo a la gestión directiva.',
      legalBasis: 'Interés público sanitario sobre datos estrictamente anonimizados/agregados (Ley N° 21.719)',
      dataCategories: 'Exclusivamente indicadores agregados sin PII (porcentajes, totales por sector y reglas normativas)',
      recipients: 'Proveedor de modelo de lenguaje externo bajo interruptor institucional configurable',
      internationalTransfer: true,
      retentionPeriod: 'Solo registro de auditoría de consultas redactadas (15 años); sin persistencia nominal en proveedor',
      securityMeasures: 'Filtro DLP bidireccional (bloqueo/redacción de RUN, nombres parciales, teléfonos y correos) e interruptor institucional',
      lastReviewedAt: cutDate,
      ownerRole: 'Administrador Institucional / DPO',
    },
  ];
}

export function buildDefaultDpiaAssessments(cutDate = '2026-12-02'): DpiaAssessment[] {
  return [
    {
      id: 'eipd-2026-01',
      institutionId: 'inst-curepto',
      title: 'EIPD — Tratamiento a Gran Escala de Datos Sensibles de Salud Cardiovascular (PSCV)',
      scope: 'Cohorte nominal activa Hospital de Curepto, importaciones SISMAULE, FOFAR, interoperabilidad FHIR y PSCV Copilot.',
      riskLevel: 'Alto (mitigado a Residual Bajo-Medio)',
      status: 'Aprobada con seguimiento',
      mitigationSummary:
        'Aislamiento estricto del perfil administrativo SOME, seudonimización HMAC del RUN en identificador externo, MFA TOTP para cuentas privilegiadas, bloqueo visual automático por inactividad (15 min) y bitácora inmutable SHA-256.',
      residualRisk: 'Bajo-Medio',
      reviewedBy: 'Comité de Seguridad de la Información / DPO Hospital de Curepto',
      nextReviewDate: addChileanBusinessDaysIso(cutDate, 120),
      updatedAt: cutDate,
    },
  ];
}

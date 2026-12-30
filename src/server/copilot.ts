import { GoogleGenAI, Type } from '@google/genai';
import {
  buildDeterministicPatientCopilotResponse,
  evaluateCohortWithDeterministicEngine,
  PSCV_HEARTS_GES_MOTOR_V3,
} from '../shared/pscvDeterministicCopilot';
import { computeDashboardMetrics } from '../shared/rulesEngine';
import { scanAndSanitizeForDlp } from '../shared/security';
import {
  CopilotStructuredResponse,
  PatientCopilotClinicalOverrides,
  PatientCopilotStructuredResponse,
} from '../shared/types';
import { resolveDeploymentConfig } from './deploymentProfile';
import { DatabaseState } from './seedCurepto';

function getCurrentChileIsoDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? String(now.getUTCFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = parts.find((p) => p.type === 'day')?.value ?? String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeQuestion(q: string): string {
  return q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function ruleCodePrefix(ruleId: string): string {
  return ruleId.slice(0, 3);
}

/**
 * Responde consultas agregadas de cohorte 100% en memoria local (cero tokens, sin LLM, sin red externa, sin PII)
 * combinando el motor epidemiológico REM/PSCV y el motor determinístico clínico v3.0.0 (MINSAL / HEARTS 2.0 / CRM / GES 2026).
 */
export function buildDeterministicCohortCopilotResponse(params: {
  question: string;
  state: DatabaseState;
  institutionId: string;
  sectorId: string;
  cutDate: string;
}): CopilotStructuredResponse {
  const cutDate = params.cutDate || getCurrentChileIsoDate();
  const scopedPatients = params.state.patients.filter((p) => {
    if (params.institutionId !== 'ALL' && p.institutionId !== params.institutionId) return false;
    if (params.sectorId !== 'ALL' && p.sectorId !== params.sectorId) return false;
    return true;
  });

  const patientIds = new Set(scopedPatients.map((p) => p.id));
  const scopedNeeds = params.state.clinicalNeeds.filter((n) => patientIds.has(n.patientId));
  const scopedAppointments = params.state.appointments.filter((a) => patientIds.has(a.patientId));
  const scopedRescues = params.state.rescues.filter((r) => patientIds.has(r.patientId));
  const scopedDq = params.state.dataQualityIssues.filter(
    (d) => !d.patientId || patientIds.has(d.patientId)
  );

  const snapshot = computeDashboardMetrics(
    scopedPatients,
    scopedNeeds,
    scopedAppointments,
    scopedRescues,
    scopedDq,
    params.state.institutionalTargets,
    cutDate
  );

  const cohortEval = evaluateCohortWithDeterministicEngine(scopedPatients, cutDate);
  const qNorm = normalizeQuestion(params.question);

  const establecimiento =
    params.institutionId === 'ALL'
      ? 'Red Asistencial Completa'
      : params.state.institutions.find((i) => i.id === params.institutionId)?.name ?? 'Establecimiento';
  const sectorLabel =
    params.sectorId === 'ALL'
      ? 'Todos los sectores'
      : params.state.sectors.find((s) => s.id === params.sectorId)?.name ?? params.sectorId;

  const isPriorityOverview = /resumen prioritario|seguimiento integral|prioridades requieren/.test(qNorm);
  const isRedFlags =
    !isPriorityOverview &&
    /bandera.*roja|banderas|alerta.*critica|urgencia|emergencia|hiperkal|potasio.*6|180\/110|ulcera.*activa|\br01\b|\br02\b|\br03\b/.test(
      qNorm
    );
  const isRenal = !isPriorityOverview && /renal|erc|vfge|vfg|rac|creatin|dialisis|nefro|trasplant/.test(qNorm);
  const isSafety =
    !isPriorityOverview &&
    /glibenclam|vildaglipt|seguridad|doble bloqueo|hiperkal|potasio|inercia|farmac|medicam|sraa|isglt2/.test(qNorm);
  const isSector = !isPriorityOverview && /sector|territor|brecha.*sector|compara/.test(qNorm);
  const isTrend = !isPriorityOverview && /evolucion|tendencia|meses|historic|curva/.test(qNorm);
  const isRules = !isPriorityOverview && /regla|normativ|validaci|ges|guia|hearts|crm/.test(qNorm);
  const isScreening = !isPriorityOverview && /pie|fondo.*ojo|retin|tamizaj|podolog/.test(qNorm);
  const isTobacco = !isPriorityOverview && /tabac|fuma|ges 90|cesacion/.test(qNorm);
  const isHtaDmLdl =
    !isPriorityOverview && /hta|presion|hipertens|dm2|diabet|hba1c|ldl|colesterol|compensac/.test(qNorm);

  const topRules = cohortEval.ruleCounts.slice(0, 5);
  const gesSummaryEntries = Object.entries(cohortEval.gesCounts).sort((a, b) => b[1] - a[1]);

  let resumen = '';
  const datosUtilizados: string[] = [
    `Ámbito: ${establecimiento} · ${sectorLabel} · Cohorte activa evaluada: ${cohortEval.evaluatedPatients} usuarios (histórico: ${snapshot.totalHistorical}).`,
    `Alertas Motor v${cohortEval.versionMotor}: ${cohortEval.severityTotals.CRITICA} críticas, ${cohortEval.severityTotals.ALTA} altas, ${cohortEval.severityTotals.MEDIA} medias, ${cohortEval.severityTotals.BAJA} preventivas (${cohortEval.urgentRedFlagPatients} usuarios con bandera roja urgente).`,
  ];
  const accionesSugeridas: string[] = [];

  if (isRedFlags) {
    const redFlagIds = [
      'R01_HIPERKALEMIA_URGENCIA',
      'R02_EMERGENCIA_VS_HTA_SEVERA_ASINTOMATICA',
      'R03_ULCERA_ACTIVA_PIE',
    ];
    const redFlagMeta: Record<string, { label: string; action: string; guide: string }> = {
      R01_HIPERKALEMIA_URGENCIA: {
        label: 'Hiperkalemia severa (Potasio ≥6,0 mEq/L)',
        action: 'Derivación INMEDIATA a Unidad de Emergencia Hospitalaria (UEH); suspender ARA-II/IECA/Espironolactona.',
        guide: 'Oficio 23429 CRM / Vía DM2 2026',
      },
      R02_EMERGENCIA_VS_HTA_SEVERA_ASINTOMATICA: {
        label: 'HTA severa en rango ≥180/110 mmHg',
        action: 'Descartar daño agudo de órgano blanco: si es sintomática → UEH; si es asintomática → protocolo HEARTS 2.0 en APS.',
        guide: 'HEARTS 2.0 / Oficio 23429 CRM',
      },
      R03_ULCERA_ACTIVA_PIE: {
        label: 'Úlcera activa de pie diabético (Riesgo Máximo)',
        action: 'Activar curación avanzada; si infección grave, isquemia aguda o Charcot agudo → Urgencia / Cirugía Vascular.',
        guide: 'Vía DM2 2026 / GES 7',
      },
    };
    const criticalRules = cohortEval.ruleCounts.filter((r) => r.severidad === 'CRITICA');
    const otherCriticalRules = criticalRules.filter((r) => !redFlagIds.includes(r.id));

    resumen =
      `Banderas rojas y alertas críticas v${cohortEval.versionMotor} (${establecimiento} · ${sectorLabel}, corte ${cutDate}): ` +
      `se detectaron ${cohortEval.urgentRedFlagPatients} usuario(s) activo(s) con Bandera Roja urgente (R01–R03) y un total de ${cohortEval.severityTotals.CRITICA} activaciones de severidad CRÍTICA sobre ${cohortEval.evaluatedPatients} usuarios evaluados.` +
      (otherCriticalRules.length > 0
        ? ` Además hay ${otherCriticalRules.length} regla(s) crítica(s) adicional(es) de seguridad farmacológica o ERC avanzada (${otherCriticalRules
            .map((r) => `${ruleCodePrefix(r.id)}: ${r.count}`)
            .join(', ')}).`
        : '');

    for (const rfId of redFlagIds) {
      const hit = cohortEval.ruleCounts.find((r) => r.id === rfId);
      const count = hit?.count ?? 0;
      const meta = redFlagMeta[rfId];
      datosUtilizados.push(
        `[${ruleCodePrefix(rfId)} · Bandera Roja] ${meta.label}: ${count} usuario(s) (${meta.guide}).`
      );
      if (count > 0) {
        accionesSugeridas.push(`[${ruleCodePrefix(rfId)} · ${count} caso(s)] ${hit?.accion_sugerida ?? meta.action}`);
      }
    }

    for (const r of otherCriticalRules) {
      datosUtilizados.push(
        `[${r.id} · ${r.severidad}] ${r.categoria}: ${r.count} usuario(s) — ${r.referencia_guia}.`
      );
      accionesSugeridas.push(`[${r.id} · ${r.count} caso(s)] ${r.accion_sugerida}`);
    }

    if (accionesSugeridas.length === 0) {
      accionesSugeridas.push(
        'Sin banderas rojas críticas activas al corte. Mantener pesquisa de potasio sérico (R01), control de PA ≥180/110 mmHg (R02) y examen de pie diabético (R03).'
      );
    }
  } else if (isRenal) {
    const renalRules = cohortEval.ruleCounts.filter((r) =>
      ['R08', 'R09', 'R10', 'R11', 'R12', 'R13'].includes(ruleCodePrefix(r.id))
    );
    const totalRenalAlerts = renalRules.reduce((acc, r) => acc + r.count, 0);
    resumen =
      `Evaluación renal determinística v${cohortEval.versionMotor} (${establecimiento} · ${sectorLabel}): la cobertura renal completa vigente (VFGe + RAC) alcanza ${snapshot.renalCoverage.pct}% (${snapshot.renalCoverage.num}/${snapshot.renalCoverage.den}). ` +
      `El motor clínico detectó ${totalRenalAlerts} activación(es) en reglas nefrológicas (R08–R13): ${
        renalRules.length > 0
          ? renalRules.map((r) => `${r.id} (${r.count} usuarios)`).join(', ')
          : 'sin casos activos en ERC avanzada o brecha RAC/VFG'
      }.`;
    datosUtilizados.push(
      `Cobertura renal vigente (VFGe + RAC): ${snapshot.renalCoverage.pct}% (${snapshot.renalCoverage.num}/${snapshot.renalCoverage.den}).`
    );
    renalRules.forEach((r) => {
      datosUtilizados.push(`[${r.id} · ${r.severidad}] ${r.categoria}: ${r.count} usuario(s) — ${r.referencia_guia}.`);
      accionesSugeridas.push(`[${r.id} · ${r.count} casos] ${r.accion_sugerida}`);
    });
  } else if (isSafety) {
    const safetyRules = cohortEval.ruleCounts.filter((r) =>
      ['R01', 'R04', 'R05', 'R06', 'R07', 'R11', 'R19', 'R20'].includes(ruleCodePrefix(r.id))
    );
    resumen =
      `Auditoría de seguridad farmacológica e inercia terapéutica v${cohortEval.versionMotor} (${establecimiento} · ${sectorLabel}): ` +
      (safetyRules.length > 0
        ? `se identificaron ${safetyRules.length} regla(s) activa(s) prioritarias en ${cohortEval.evaluatedPatients} usuarios activos: ${safetyRules
            .map((r) => `${r.id} (${r.count})`)
            .join(', ')}.`
        : `no se detectaron alertas activas de Glibenclamida (R05), doble bloqueo SRAA (R06), Vildagliptina en VFG<50 (R11) ni hiperkalemia grave (R01) en los registros actuales.`);
    safetyRules.forEach((r) => {
      datosUtilizados.push(`[${r.id} · ${r.severidad}] ${r.categoria}: ${r.count} usuario(s) (${r.referencia_guia}).`);
      accionesSugeridas.push(`[${r.id} · ${r.count} casos] ${r.accion_sugerida}`);
    });
  } else if (isSector) {
    const sortedSectors = [...snapshot.sectorComparison].sort(
      (a, b) => b.missed - a.missed || a.htaPct - b.htaPct
    );
    const topSector = sortedSectors[0];
    resumen = topSector
      ? `Comparación territorial (${establecimiento}): el sector "${topSector.sector}" concentra la mayor brecha prioritaria con ${topSector.missed} inasistentes sobre ${topSector.total} usuarios activos (HTA ${topSector.htaPct}%, DM2 ${topSector.dm2Pct}%, cobertura renal ${topSector.renalPct}%).`
      : `No hay sectores con usuarios activos suficientes para comparar al corte ${cutDate}.`;
    sortedSectors.forEach((s) => {
      datosUtilizados.push(
        `${s.sector}: ${s.total} activos · HTA ${s.htaPct}% · DM2 ${s.dm2Pct}% · Renal ${s.renalPct}% · ${s.missed} inasistentes.`
      );
    });
    if (topSector) {
      accionesSugeridas.push(
        `Priorizar redistribución de horas de rescate y control médico/enfermería en ${topSector.sector} (${topSector.missed} inasistentes y compensación HTA ${topSector.htaPct}%).`
      );
    }
  } else if (isTrend) {
    const trend = snapshot.monthlyTrend;
    const first = trend[0];
    const last = trend[trend.length - 1];
    resumen =
      first && last
        ? `Evolución de compensación (${first.month} a ${last.month}): HTA varió de ${first.htaPct}% a ${last.htaPct}% y DM2 de ${first.dm2Pct}% a ${last.dm2Pct}% sobre ${last.activeCount} usuarios activos al último mes.`
        : `Sin serie histórica mensual suficiente al corte ${cutDate}.`;
    trend.forEach((m) => {
      datosUtilizados.push(`${m.month}: HTA ${m.htaPct}% · DM2 ${m.dm2Pct}% · Activos ${m.activeCount}.`);
    });
  } else if (isScreening) {
    const screenRules = cohortEval.ruleCounts.filter((r) =>
      ['R03', 'R22', 'R23', 'R24'].includes(ruleCodePrefix(r.id))
    );
    resumen =
      `Estado de tamizajes DM2 (${establecimiento} · ${sectorLabel}): Pie Diabético vigente ${snapshot.footCoverage.pct}% (${snapshot.footCoverage.num}/${snapshot.footCoverage.den}) y Fondo de Ojo vigente ${snapshot.retinalCoverage.pct}% (${snapshot.retinalCoverage.num}/${snapshot.retinalCoverage.den}). ` +
      `Reglas de complicaciones/prevención activadas: ${
        screenRules.length > 0 ? screenRules.map((r) => `${r.id} (${r.count})`).join(', ') : 'ninguna'
      }.`;
    datosUtilizados.push(
      `Evaluación de Pie Diabético vigente: ${snapshot.footCoverage.pct}% (${snapshot.footCoverage.num}/${snapshot.footCoverage.den}).`,
      `Fondo de Ojo vigente: ${snapshot.retinalCoverage.pct}% (${snapshot.retinalCoverage.num}/${snapshot.retinalCoverage.den}).`
    );
    screenRules.forEach((r) => {
      datosUtilizados.push(`[${r.id} · ${r.severidad}] ${r.categoria}: ${r.count} usuario(s).`);
      accionesSugeridas.push(`[${r.id} · ${r.count} casos] ${r.accion_sugerida}`);
    });
  } else if (isTobacco) {
    const r25 = cohortEval.ruleCounts.find((r) => ruleCodePrefix(r.id) === 'R25');
    resumen = r25
      ? `Tamizaje de Cesación Tabáquica GES N°90 (${r25.id}): se identificaron ${r25.count} usuario(s) activos de ≥25 años con registro de tabaquismo activo elegibles para consejería breve y derivación al programa GES 90 en APS.`
      : `No se detectaron usuarios activos de ≥25 años con tabaquismo registrado pendientes para Regla R25 (GES 90) al corte ${cutDate}.`;
    if (r25) {
      datosUtilizados.push(`[${r25.id} · ${r25.severidad}] ${r25.count} usuario(s) elegibles — ${r25.referencia_guia}.`);
      accionesSugeridas.push(r25.accion_sugerida);
    }
  } else if (isRules) {
    const validatedCount = params.state.clinicalRules.filter((r) => r.isNormativelyValidated).length;
    const pendingCount = params.state.clinicalRules.length - validatedCount;
    resumen =
      `El sistema opera con el Motor Determinístico Local v${cohortEval.versionMotor} (${PSCV_HEARTS_GES_MOTOR_V3.reglas_motor_decision.length} reglas clínicas R01–R26 basadas en MINSAL / HEARTS 2.0 / Oficio 23429 CRM / Vía DM2 Chile 2026 / GES 2026 / Memo 1079 Curepto), ` +
      `complementado por ${params.state.clinicalRules.length} reglas estadísticas/operativas institucionales (${validatedCount} validadas normativamente, ${pendingCount} en revisión).`;
    if (gesSummaryEntries.length > 0) {
      datosUtilizados.push(
        `Garantías GES 2026 activadas en cohorte: ${gesSummaryEntries.map(([g, c]) => `${g}: ${c}`).join(' · ')}.`
      );
    }
    topRules.forEach((r) => {
      datosUtilizados.push(`[${r.id} · ${r.severidad}] ${r.count} usuario(s) — ${r.referencia_guia}.`);
    });
  } else if (isHtaDmLdl) {
    resumen =
      `Compensación clínica PSCV al corte ${cutDate} (${establecimiento} · ${sectorLabel}): ` +
      `HTA compensada ${snapshot.hta.pct}% (${snapshot.hta.num}/${snapshot.hta.den}), ` +
      `DM2 compensada ${snapshot.dm2.pct}% (${snapshot.dm2.num}/${snapshot.dm2.den}), ` +
      `LDL en meta ${snapshot.ldl.pct}% (${snapshot.ldl.num}/${snapshot.ldl.den}) y ` +
      `control multifactorial ${snapshot.multifactorial.pct}% (${snapshot.multifactorial.num}/${snapshot.multifactorial.den}).`;
    datosUtilizados.push(
      `HTA compensada: ${snapshot.hta.pct}% (${snapshot.hta.num}/${snapshot.hta.den}).`,
      `DM2 compensada: ${snapshot.dm2.pct}% (${snapshot.dm2.num}/${snapshot.dm2.den}) · Vigencia HbA1c: ${snapshot.hba1cValidity.pct}%.`,
      `LDL en meta: ${snapshot.ldl.pct}% (${snapshot.ldl.num}/${snapshot.ldl.den}).`
    );
    cohortEval.ruleCounts
      .filter((r) => ['R02', 'R14', 'R15', 'R16', 'R17', 'R18', 'R20', 'R21'].includes(ruleCodePrefix(r.id)))
      .slice(0, 5)
      .forEach((r) => {
        datosUtilizados.push(`[${r.id} · ${r.severidad}] ${r.categoria}: ${r.count} usuario(s).`);
        accionesSugeridas.push(`[${r.id} · ${r.count} casos] ${r.accion_sugerida}`);
      });
  } else {
    // Resumen ejecutivo integral prioritario
    const missedPct =
      cohortEval.evaluatedPatients > 0
        ? Math.round((snapshot.continuity.missedPatients / cohortEval.evaluatedPatients) * 1000) / 10
        : 0;
    resumen =
      `Priorización clínica determinística v${cohortEval.versionMotor} (${establecimiento} · ${sectorLabel}, corte ${cutDate}): ` +
      `sobre ${cohortEval.evaluatedPatients} usuarios activos se detectaron ${cohortEval.urgentRedFlagPatients} caso(s) con bandera roja urgente, ` +
      `${cohortEval.severityTotals.CRITICA} alertas críticas y ${cohortEval.severityTotals.ALTA} alertas altas. ` +
      `Compensación global: HTA ${snapshot.hta.pct}%, DM2 ${snapshot.dm2.pct}%, LDL ${snapshot.ldl.pct}% y cobertura renal ${snapshot.renalCoverage.pct}%.`;
    datosUtilizados.push(
      `HTA ${snapshot.hta.pct}% (${snapshot.hta.num}/${snapshot.hta.den}) · DM2 ${snapshot.dm2.pct}% (${snapshot.dm2.num}/${snapshot.dm2.den}) · LDL ${snapshot.ldl.pct}% (${snapshot.ldl.num}/${snapshot.ldl.den}).`,
      `Cobertura renal ${snapshot.renalCoverage.pct}% · Pie Diabético ${snapshot.footCoverage.pct}% · Fondo de Ojo ${snapshot.retinalCoverage.pct}%.`,
      `Continuidad del cuidado: ${snapshot.continuity.missedPatients} inasistentes (${missedPct}%) · ${snapshot.continuity.inRescue} en rescate · ${snapshot.careDemand.totalOpenNeeds} necesidades abiertas.`
    );
    topRules.forEach((r) => {
      datosUtilizados.push(`[${r.id} · ${r.severidad}] ${r.categoria}: ${r.count} usuario(s) — ${r.referencia_guia}.`);
    });
  }

  if (accionesSugeridas.length === 0) {
    topRules.slice(0, 4).forEach((r) => {
      accionesSugeridas.push(`[${r.id} · ${r.severidad} · ${r.count} casos] ${r.accion_sugerida}`);
    });
  }
  if (gesSummaryEntries.length > 0) {
    accionesSugeridas.push(
      `Revisar activación y seguimiento de garantías GES 2026 detectadas en cohorte: ${gesSummaryEntries
        .slice(0, 6)
        .map(([g, c]) => `${g} (${c})`)
        .join(', ')}.`
    );
  }
  if (accionesSugeridas.length === 0) {
    accionesSugeridas.push(
      'Mantener monitoreo periódico de vigencia de exámenes (HbA1c, VFG, RAC, LDL, Fondo de Ojo, Pie Diabético) y continuidad de controles PSCV.'
    );
  }

  return {
    resumen,
    datosUtilizados,
    fechaCorte: cutDate,
    criterioAplicado: `Motor Determinístico Local v${cohortEval.versionMotor} (26 reglas R01–R26, 0 tokens, sin LLM) + Motor Epidemiológico REM/PSCV`,
    limitaciones:
      'Evaluación 100% determinística y agregada en memoria local (sin envío de datos a servicios externos ni PII). Las alertas de campos 2026 aún no capturados en el tarjetero (p. ej. potasio sérico, CFS o síntomas agudos) se activan al ingresarlos en la evaluación individual por paciente. No sustituye el juicio clínico profesional.',
    fuenteNormativa:
      'MINSAL Chile · HEARTS 2.0 (Ord. 30851) · Oficio 23429 CRM / Hospital Digital · Vía DM2 Chile 2026 · GES 2026 (Decreto 29) · Oficio 5620 SISMAULE · Memo 1079 Hospital de Curepto',
    accionesSugeridas,
    modoMotor: 'deterministico_local',
    versionMotor: cohortEval.versionMotor,
  };
}

export async function queryPscvCopilot(params: {
  question: string;
  state: DatabaseState;
  institutionId: string;
  sectorId: string;
  cutDate: string;
  allowExternalAi?: boolean;
  preferLocalDeterministic?: boolean;
}): Promise<CopilotStructuredResponse> {
  const useLocalDeterministic =
    params.preferLocalDeterministic !== false ||
    resolveDeploymentConfig().offlineIntranetMode ||
    params.allowExternalAi === false ||
    !process.env.GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY';

  if (useLocalDeterministic) {
    return buildDeterministicCohortCopilotResponse({
      question: params.question,
      state: params.state,
      institutionId: params.institutionId,
      sectorId: params.sectorId,
      cutDate: params.cutDate,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY!;

  // Defense-in-depth DLP redaction before sending any free text to external AI
  const knownPatientNames = params.state.patients.map((p) => p.fullName);
  const dlpCheck = scanAndSanitizeForDlp(params.question, knownPatientNames);
  const safeQuestion = dlpCheck.redactedText;

  // Strictly aggregate and anonymize — NEVER send patient names, RUTs, phones, or PII to Gemini
  const scopedPatients = params.state.patients.filter((p) => {
    if (params.institutionId !== 'ALL' && p.institutionId !== params.institutionId) return false;
    if (params.sectorId !== 'ALL' && p.sectorId !== params.sectorId) return false;
    return true;
  });

  const patientIds = new Set(scopedPatients.map((p) => p.id));
  const scopedNeeds = params.state.clinicalNeeds.filter((n) => patientIds.has(n.patientId));
  const scopedAppointments = params.state.appointments.filter((a) => patientIds.has(a.patientId));
  const scopedRescues = params.state.rescues.filter((r) => patientIds.has(r.patientId));
  const scopedDq = params.state.dataQualityIssues.filter(
    (d) => !d.patientId || patientIds.has(d.patientId)
  );

  const snapshot = computeDashboardMetrics(
    scopedPatients,
    scopedNeeds,
    scopedAppointments,
    scopedRescues,
    scopedDq,
    params.state.institutionalTargets,
    params.cutDate
  );

  const cohortEval = evaluateCohortWithDeterministicEngine(scopedPatients, params.cutDate);

  const needsByType: Record<string, number> = {};
  scopedNeeds
    .filter((n) => n.status === 'Abierta' || n.status === 'En gestión')
    .forEach((n) => {
      needsByType[n.needType] = (needsByType[n.needType] ?? 0) + 1;
    });

  const activeRulesSummary = params.state.clinicalRules.map((r) => ({
    code: r.code,
    name: r.name,
    status: r.status,
    isNormativelyValidated: r.isNormativelyValidated,
    documentTitle: r.documentTitle,
  }));

  const aggregatedContext = {
    establecimiento:
      params.state.institutions.find((i) => i.id === params.institutionId)?.name ?? 'Red Asistencial',
    sectorFiltro:
      params.sectorId === 'ALL'
        ? 'Todos los sectores'
        : params.state.sectors.find((s) => s.id === params.sectorId)?.name ?? params.sectorId,
    fechaCorte: params.cutDate,
    datosSinteticosDemostrativos: Boolean(params.state.demoMode),
    motorDeterministicoV3: {
      version: cohortEval.versionMotor,
      usuariosActivosEvaluados: cohortEval.evaluatedPatients,
      banderasRojasUrgentes: cohortEval.urgentRedFlagPatients,
      severidades: cohortEval.severityTotals,
      reglasActivadas: cohortEval.ruleCounts.map((r) => ({
        id: r.id,
        categoria: r.categoria,
        severidad: r.severidad,
        casos: r.count,
        ges: r.garantia_ges_asociada,
      })),
      garantiasGesSugeridas: cohortEval.gesCounts,
    },
    resumenAgregado: {
      poblacionHistorica: snapshot.totalHistorical,
      poblacionActivaBajoControl: snapshot.activeUnderControl,
      compensacionHTA: snapshot.hta,
      compensacionDM2: snapshot.dm2,
      compensacionLDL: snapshot.ldl,
      controlMultifactorial: snapshot.multifactorial,
      coberturaRenal: snapshot.renalCoverage,
      vigenciaHbA1c: snapshot.hba1cValidity,
      coberturaPieDiabetico: snapshot.footCoverage,
      coberturaRetinopatia: snapshot.retinalCoverage,
      distribucionRiesgoCV: snapshot.riskDistribution,
      comparacionSectores: snapshot.sectorComparison,
      continuidadDelCuidado: snapshot.continuity,
      demandaAsistencial: snapshot.careDemand,
      necesidadesAbiertasPorTipo: needsByType,
      tendenciaMensual: snapshot.monthlyTrend,
    },
    reglasMotorCentral: activeRulesSummary,
  };

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Consulta del equipo clínico/directivo: "${safeQuestion}"\n\nContexto estadístico agregado y anonimizado (sin PII):\n${JSON.stringify(
      aggregatedContext,
      null,
      2
    )}`,
    config: {
      systemInstruction:
        'Eres PSCV Copilot, asistente de inteligencia sanitaria para Atención Primaria en Chile (Hospital de Curepto, Servicio de Salud Maule). ' +
        'Respondes exclusivamente sobre datos estadísticos agregados y anonimizados proporcionados en el contexto JSON. ' +
        'Nunca inventes cifras que no estén en el contexto ni incluyas nombres personales, RUTs, teléfonos o correos. Separa claramente lo calculado por reglas determinísticas validadas de las reglas pendientes de validación normativa. ' +
        'No sustituyes la evaluación médica ni realizas prescripciones. Responde en español clínico formal y conciso.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resumen: { type: Type.STRING, description: 'Síntesis ejecutiva clara de la respuesta basada en los datos.' },
          datosUtilizados: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Lista de indicadores, numeradores/denominadores y agregaciones utilizadas.',
          },
          fechaCorte: { type: Type.STRING, description: 'Fecha de corte de los datos analizados.' },
          criterioAplicado: { type: Type.STRING, description: 'Reglas del motor determinístico aplicadas.' },
          limitaciones: {
            type: Type.STRING,
            description: 'Alcances, datos faltantes o reglas en estado pendiente de validación normativa.',
          },
          fuenteNormativa: { type: Type.STRING, description: 'Documentos MINSAL / DEIS de respaldo.' },
          accionesSugeridas: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Acciones sugeridas exclusivamente para evaluación profesional del equipo.',
          },
        },
        required: [
          'resumen',
          'datosUtilizados',
          'fechaCorte',
          'criterioAplicado',
          'limitaciones',
          'fuenteNormativa',
          'accionesSugeridas',
        ],
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as CopilotStructuredResponse;
  const redactOut = (val: string) => scanAndSanitizeForDlp(String(val ?? ''), knownPatientNames).redactedText;
  return {
    resumen: redactOut(parsed.resumen),
    datosUtilizados: Array.isArray(parsed.datosUtilizados) ? parsed.datosUtilizados.map(redactOut) : [],
    fechaCorte: redactOut(parsed.fechaCorte),
    criterioAplicado: redactOut(parsed.criterioAplicado),
    limitaciones: redactOut(parsed.limitaciones),
    fuenteNormativa: redactOut(parsed.fuenteNormativa),
    accionesSugeridas: Array.isArray(parsed.accionesSugeridas) ? parsed.accionesSugeridas.map(redactOut) : [],
    modoMotor: 'ia_externa',
    versionMotor: cohortEval.versionMotor,
  };
}

/**
 * Copilot Clínico por Paciente — 100% Determinístico Local (cero tokens / sin LLM / sin red externa).
 * Evalúa al usuario contra pscv_hearts_ges_motor_reglas.json v3.0.0 (26 reglas MINSAL / HEARTS 2.0 / CRM / GES 2026).
 */
export async function queryPatientCopilot(params: {
  patientId: string;
  state: DatabaseState;
  cutDate?: string;
  overrides?: PatientCopilotClinicalOverrides;
}): Promise<PatientCopilotStructuredResponse> {
  const patient = params.state.patients.find((p) => p.id === params.patientId);
  if (!patient) {
    throw new Error('Paciente no encontrado.');
  }

  const effectiveCutDate = params.cutDate || getCurrentChileIsoDate();
  return buildDeterministicPatientCopilotResponse(patient, effectiveCutDate, params.overrides);
}

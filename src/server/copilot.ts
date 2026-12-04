import { GoogleGenAI, Type } from '@google/genai';
import { computeDashboardMetrics } from '../shared/rulesEngine';
import { scanAndSanitizeForDlp } from '../shared/security';
import { CopilotStructuredResponse } from '../shared/types';
import { resolveDeploymentConfig } from './deploymentProfile';
import { DatabaseState } from './seedCurepto';

export async function queryPscvCopilot(params: {
  question: string;
  state: DatabaseState;
  institutionId: string;
  sectorId: string;
  cutDate: string;
}): Promise<CopilotStructuredResponse> {
  if (resolveDeploymentConfig().offlineIntranetMode) {
    throw new Error(
      'Modo Intranet Sin Conexión activo: las consultas externas a IA están bloqueadas por política de red.'
    );
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY no configurada en el servidor. Configúrela en el panel Settings > Secrets para consultar a PSCV Copilot.'
    );
  }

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
  };
}

import { describe, expect, it } from 'vitest';
import {
  buildDeterministicPatientCopilotResponse,
  evaluateCohortWithDeterministicEngine,
  evaluatePatientsRedFlags,
  evaluarPacientePSCV,
  mapPatientToDeterministicRow,
  normalizarFilaPaciente,
  PSCV_HEARTS_GES_MOTOR_V3,
} from '../src/shared/pscvDeterministicCopilot';
import { buildDeterministicCohortCopilotResponse, queryPscvCopilot } from '../src/server/copilot';
import { parseCopilotReport } from '../src/client/modules/copilotReportParser';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { Patient } from '../src/shared/types';

function makeBasePatient(overrides: Partial<Patient> = {}): Patient {
  const seedPatient = buildCureptoSeedState().patients[0];
  return {
    ...seedPatient,
    id: 'pat-test-1',
    fullName: 'Paciente Prueba Deterministica',
    age: 61,
    sex: 'Masculino',
    programStatus: 'Activo',
    diagnoses: [
      {
        id: 'd1',
        conditionCode: 'I10',
        conditionLabel: 'Hipertensión Arterial',
        category: 'HTA',
        diagnosedAt: '2020-01-10',
        isActive: true,
        source: 'Tarjetero',
      },
      {
        id: 'd2',
        conditionCode: 'E11',
        conditionLabel: 'Diabetes Mellitus Tipo 2',
        category: 'DM2',
        diagnosedAt: '2020-01-10',
        isActive: true,
        source: 'Tarjetero',
      },
    ],
    vitals: [
      {
        id: 'v1',
        measuredAt: '2026-10-01',
        pas: 126,
        pad: 78,
        method: 'Estándar consulta',
        weightKg: 76,
        heightCm: 170,
        bmi: 26.3,
        waistCm: 92,
        source: 'Consulta',
      },
    ],
    labs: [
      {
        id: 'l1',
        analyte: 'HbA1c',
        valueNumeric: 6.7,
        unit: '%',
        sampledAt: '2026-09-15',
        operationalStatus: 'Resultado disponible',
        validityStatus: 'Vigente',
        clinicalStatus: 'Dentro de meta',
        sourceLab: 'Lab Curepto',
      },
      {
        id: 'l2',
        analyte: 'LDL',
        valueNumeric: 68,
        unit: 'mg/dL',
        sampledAt: '2026-09-15',
        operationalStatus: 'Resultado disponible',
        validityStatus: 'Vigente',
        clinicalStatus: 'Dentro de meta',
        sourceLab: 'Lab Curepto',
      },
      {
        id: 'l3',
        analyte: 'VFGe',
        valueNumeric: 72,
        unit: 'mL/min/1.73m2',
        sampledAt: '2026-09-15',
        operationalStatus: 'Resultado disponible',
        validityStatus: 'Vigente',
        clinicalStatus: 'Dentro de meta',
        sourceLab: 'Lab Curepto',
      },
      {
        id: 'l4',
        analyte: 'RAC',
        valueNumeric: 12,
        unit: 'mg/g',
        sampledAt: '2026-09-15',
        operationalStatus: 'Resultado disponible',
        validityStatus: 'Vigente',
        clinicalStatus: 'Dentro de meta',
        sourceLab: 'Lab Curepto',
      },
    ],
    medications: [
      {
        id: 'm1',
        drugName: 'Losartán',
        activeIngredient: 'Losartán',
        dose: '50 mg',
        frequency: 'c/12h',
        route: 'Oral',
        startedAt: '2020-02-01',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Médico APS',
      },
      {
        id: 'm2',
        drugName: 'Metformina',
        activeIngredient: 'Metformina',
        dose: '850 mg',
        frequency: 'c/12h',
        route: 'Oral',
        startedAt: '2020-02-01',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Médico APS',
      },
      {
        id: 'm3',
        drugName: 'Atorvastatina',
        activeIngredient: 'Atorvastatina',
        dose: '20 mg',
        frequency: 'c/24h',
        route: 'Oral',
        startedAt: '2020-02-01',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Médico APS',
      },
    ],
    cvRisk: {
      ...seedPatient.cvRisk,
      recordedRisk: 'Alto',
      recalculatedRisk: 'Alto',
      assessedAt: '2026-10-01',
    },
    ecicep: { ...seedPatient.ecicep, stratum: 'G2', chronicConditionsCount: 2 },
    foot: seedPatient.foot
      ? { ...seedPatient.foot, riskCategory: 'Bajo', skinStatus: 'Íntegra', assessedAt: '2026-09-01' }
      : null,
    retinal: seedPatient.retinal
      ? { ...seedPatient.retinal, status: 'Resultado informado', examDate: '2026-08-01', nextDueAt: '2027-08-01' }
      : null,
    capturedColumns: {},
    smoking: false,
    ...overrides,
  };
}

describe('Motor Determinístico Local PSCV / HEARTS 2.0 / CRM / GES 2026 (v3.0.0)', () => {
  it('normaliza números chilenos, booleanos y fechas DD/MM/YYYY correctamente', () => {
    const fila = normalizarFilaPaciente(
      {
        'Edad Expresada en Años': '68',
        'Resultado-Hemoglobina-Glicosilada': '7,4',
        'Razón Albúmina Creatinina (RAC)': '1.234,5',
        Tabaquismo: 'Sí',
        Hipertensión: 'x',
        'Ulcera Activa Pie Diabético': 'No',
        'Vigencia Fondo de Ojo': '15/06/2025',
        'Riesgo Cardiovascular': 'Muy Alto',
      },
      PSCV_HEARTS_GES_MOTOR_V3
    );

    expect(fila.edad).toBe(68);
    expect(fila.hba1c).toBe(7.4);
    expect(fila.rac).toBe(1234.5);
    expect(fila.tabaquismo).toBe(true);
    expect(fila.hta).toBe(true);
    expect(fila.ulcera_activa_pie).toBe(false);
    expect(fila.vigencia_fondo_ojo).toBeInstanceOf(Date);
    expect(fila.riesgo_cv).toBe('MUY_ALTO');
  });

  it('dispara banderas rojas críticas R01, R02 y R03 marcando requiereEvaluacionUrgente', () => {
    const res = evaluarPacientePSCV(
      {
        potasio_meq_l: '6,2',
        pas: 185,
        pad: 112,
        sintomas_dano_organo_blanco: true,
        ulcera_activa_pie: 'Sí',
      },
      PSCV_HEARTS_GES_MOTOR_V3,
      { fechaReferencia: new Date(2026, 11, 1) }
    );

    const ids = res.alertas.map((a) => a.id);
    expect(ids).toContain('R01_HIPERKALEMIA_URGENCIA');
    expect(ids).toContain('R02_EMERGENCIA_VS_HTA_SEVERA_ASINTOMATICA');
    expect(ids).toContain('R03_ULCERA_ACTIVA_PIE');
    expect(res.requiereEvaluacionUrgente).toBe(true);
    expect(res.conteoPorSeveridad.CRITICA).toBeGreaterThanOrEqual(3);
    expect(res.garantiasGesSugeridas).toContain('GES 7');
  });

  it('detecta alertas farmacológicas críticas Curepto/MINSAL (R04, R05 Glibenclamida, R06 doble bloqueo, R11 Vildagliptina)', () => {
    const res = evaluarPacientePSCV(
      {
        deshidratacion_aguda: true,
        ieca_ara2: 'Enalapril + Losartán',
        isglt2: true,
        hipoglicemiantes_orales: 'Metformina + Glibenclamida + Vildagliptina',
        idpp4: true,
        vfg: '42,5',
      },
      PSCV_HEARTS_GES_MOTOR_V3,
      { fechaReferencia: new Date(2026, 11, 1) }
    );

    const ids = res.alertas.map((a) => a.id);
    expect(ids).toContain('R04_SUSPENDER_ARA2_ISGLT2_DESHIDRATACION');
    expect(ids).toContain('R05_ALERTA_RETIRO_GLIBENCLAMIDA');
    expect(ids).toContain('R06_DOBLE_BLOQUEO_IECA_ARA2');
    expect(ids).toContain('R11_VILDAGLIPTINA_AJUSTE_RENAL_Y_STOCK');
  });

  it('evalúa ERC etapas 3/4/5 (R08, R09 SISMAULE), ECV + LDL Muy Alto (R20, R21), GES 90 tabaco (R25) y abandono >12m (R26)', () => {
    const res = evaluarPacientePSCV(
      {
        edad: 58,
        dm: true,
        vfg: 14,
        rac: 120,
        en_dialisis: true,
        ecv_aterosclerotica: true,
        riesgo_cv: 'MUY_ALTO',
        ldl: 68,
        estatina: false,
        aas: false,
        tabaquismo: true,
        fecha_ultimo_control: '01/05/2025',
      },
      PSCV_HEARTS_GES_MOTOR_V3,
      { fechaReferencia: new Date(2026, 11, 1) }
    );

    const ids = res.alertas.map((a) => a.id);
    expect(ids).toContain('R08_DM2_VFGE_LT_20_HOSPITAL');
    expect(ids).toContain('R09_ERC_ETAPA_4_5_Y_TRASPLANTE');
    expect(ids).toContain('R20_PREVENCION_SECUNDARIA_ECV_HEARTS_2_0');
    expect(ids).toContain('R21_LDL_MUY_ALTO_FUERA_META');
    expect(ids).toContain('R25_GES_90_CESACION_TABACO');
    expect(ids).toContain('R26_ABANDONO_12_MESES');
    expect(res.garantiasGesSugeridas).toContain('GES 90');
  });

  it('evalúa HTA/DM2/Geriatría Hospital Digital (R04, R05, R10, R15, R17, R19) y mapea Patient con overrides agudos', () => {
    const base = makeBasePatient();
    const patient = makeBasePatient({
      age: 79,
      ecicep: { ...base.ecicep, chronicConditionsCount: 5 },
      vitals: [
        {
          ...base.vitals[0],
          measuredAt: '2026-10-01',
          pas: 152,
          pad: 94,
        },
      ],
      labs: [
        { ...base.labs[0], analyte: 'HbA1c', valueNumeric: 10.4, sampledAt: '2026-09-15' },
        { ...base.labs[1], analyte: 'LDL', valueNumeric: 112, sampledAt: '2026-09-15' },
        { ...base.labs[2], analyte: 'VFGe', valueNumeric: 42, sampledAt: '2026-09-15' },
        { ...base.labs[3], analyte: 'RAC', valueNumeric: 65, sampledAt: '2026-09-15' },
      ],
      medications: [
        base.medications[0],
        {
          ...base.medications[1],
          id: 'm-glib',
          drugName: 'Glibenclamida',
          activeIngredient: 'Glibenclamida',
          dose: '5 mg',
        },
      ],
    });

    const row = mapPatientToDeterministicRow(patient, '2026-12-01', {
      escala_fragilidad_cfs: 7,
      sintomas_catabolicos_dm: true,
      deshidratacion_aguda: true,
    });
    expect(String(row.hipoglicemiantes_orales)).toContain('Glibenclamida');
    expect(row.escala_fragilidad_cfs).toBe(7);

    const response = buildDeterministicPatientCopilotResponse(patient, '2026-12-01', {
      escala_fragilidad_cfs: 7,
      sintomas_catabolicos_dm: true,
      deshidratacion_aguda: true,
    });

    expect(response.modoMotor).toBe('deterministico_local');
    expect(response.evaluacionDeterministica?.versionMotor).toBe('3.0.0');
    const ruleIds = response.evaluacionDeterministica?.alertas.map((a) => a.id) ?? [];
    expect(ruleIds).toContain('R04_SUSPENDER_ARA2_ISGLT2_DESHIDRATACION');
    expect(ruleIds).toContain('R05_ALERTA_RETIRO_GLIBENCLAMIDA');
    expect(ruleIds).toContain('R10_ERC_ETAPA_3B_HD_NEFRO');
    expect(ruleIds).toContain('R14_HTA_HEARTS_2_0_ESCALAMIENTO');
    expect(ruleIds).toContain('R17_DM2_HBA1C_GT_10_O_SINTOMATICA');
    expect(ruleIds).toContain('R19_GERIATRIA_HD_FRAGILIDAD');
    expect(response.metasYBrechas.length).toBeGreaterThanOrEqual(5);
    expect(response.planCuidadosSugerido.length).toBeGreaterThan(0);
  });

  it('ejecuta evaluación de cohorte completa y Copilot agregado sin red externa ni PII', () => {
    const seed = buildCureptoSeedState();
    const cohortSummary = evaluateCohortWithDeterministicEngine(seed.patients, '2026-12-01');
    expect(cohortSummary.versionMotor).toBe('3.0.0');
    expect(cohortSummary.evaluatedPatients).toBeGreaterThan(0);

    const copilotResp = buildDeterministicCohortCopilotResponse({
      question: '¿Qué alertas de seguridad farmacológica y brechas renales existen?',
      state: seed,
      institutionId: 'ALL',
      sectorId: 'ALL',
      cutDate: '2026-12-01',
    });

    expect(copilotResp.modoMotor).toBe('deterministico_local');
    expect(copilotResp.versionMotor).toBe('3.0.0');
    expect(copilotResp.resumen.length).toBeGreaterThan(20);
    expect(copilotResp.datosUtilizados.length).toBeGreaterThan(0);
    expect(copilotResp.accionesSugeridas.length).toBeGreaterThan(0);
  });

  it('responde consultas de Banderas rojas, identifica pacientes críticos con R01–R03 y opera en Modo Intranet Sin Conexión', async () => {
    const seed = buildCureptoSeedState();
    const base = makeBasePatient({
      id: 'pat-rf-1',
      fullName: 'Paciente Bandera Roja HTA',
      vitals: [
        {
          id: 'v-rf-1',
          measuredAt: '2026-12-01',
          pas: 188,
          pad: 112,
          method: 'Estándar consulta',
          weightKg: 80,
          heightCm: 170,
          bmi: 27.7,
          waistCm: 95,
          source: 'Consulta',
        },
      ],
    });
    seed.patients = [base, ...seed.patients];

    const redFlagsSummary = evaluatePatientsRedFlags(seed.patients, '2026-12-31');
    const hit = redFlagsSummary.find((item) => item.patient.id === 'pat-rf-1');
    expect(hit).toBeDefined();
    expect(hit?.requiereEvaluacionUrgente).toBe(true);
    expect(hit?.redFlagAlerts.some((a) => a.id === 'R02_EMERGENCIA_VS_HTA_SEVERA_ASINTOMATICA')).toBe(true);

    const prevOffline = process.env.OFFLINE_INTRANET_MODE;
    process.env.OFFLINE_INTRANET_MODE = 'true';
    try {
      const resp = await queryPscvCopilot({
        question: '¿Qué pacientes presentan banderas rojas urgentes (R01–R03) y alertas críticas activas?',
        state: seed,
        institutionId: 'ALL',
        sectorId: 'ALL',
        cutDate: '2026-12-31',
        allowExternalAi: false,
        preferLocalDeterministic: true,
      });

      expect(resp.modoMotor).toBe('deterministico_local');
      expect(resp.resumen).toContain('Banderas rojas y alertas críticas');
      expect(resp.datosUtilizados.some((d) => d.includes('R01'))).toBe(true);
      expect(resp.datosUtilizados.some((d) => d.includes('R02'))).toBe(true);
      expect(resp.datosUtilizados.some((d) => d.includes('R03'))).toBe(true);
    } finally {
      if (prevOffline === undefined) {
        delete process.env.OFFLINE_INTRANET_MODE;
      } else {
        process.env.OFFLINE_INTRANET_MODE = prevOffline;
      }
    }
  });

  it('enruta Resumen prioritario al informe integral y estructura métricas, severidades y acciones en el parser visual', () => {
    const seed = buildCureptoSeedState();
    const resp = buildDeterministicCohortCopilotResponse({
      question: '¿Qué grupos, brechas de compensación y prioridades requieren seguimiento integral actualmente?',
      state: seed,
      institutionId: 'inst-curepto',
      sectorId: 'ALL',
      cutDate: '2026-12-29',
    });

    expect(resp.resumen).toContain('Priorización clínica determinística');
    const parsed = parseCopilotReport(resp);
    expect(parsed.scope?.establishment).toBe('Hospital de Curepto');
    expect(parsed.scope?.evaluatedUsers).toBeGreaterThan(0);
    expect(parsed.severity).not.toBeNull();
    expect(parsed.metrics.length).toBeGreaterThanOrEqual(4);
    expect(parsed.continuity).not.toBeNull();
    expect(parsed.ruleFindings.length).toBeGreaterThan(0);
    expect(parsed.actions.length).toBeGreaterThan(0);

    // Verifica que también parsee comparaciones sectoriales en tabla estructurada
    const sectorResp = buildDeterministicCohortCopilotResponse({
      question: '¿Qué sector concentra mayores necesidades asistenciales y brechas?',
      state: seed,
      institutionId: 'inst-curepto',
      sectorId: 'ALL',
      cutDate: '2026-12-29',
    });
    const parsedSector = parseCopilotReport(sectorResp);
    expect(parsedSector.sectorRows.length).toBeGreaterThan(0);
  });
});

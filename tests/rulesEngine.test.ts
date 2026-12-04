import { describe, expect, it } from 'vitest';
import {
  CLINICAL_RULES_SEED,
  computeCareProgramming,
  computeCkdEpi2021,
  computeDashboardMetrics,
  computeExamValidity,
  computeHistoricalCompensationSeries,
  computeKdigoMatrix,
  computePriorityResolutionMetrics,
  computeRemASummary,
  computeREMP4Breakdown,
  evaluateCohort,
  evaluateDM2Compensation,
  evaluateHTACompensation,
  evaluateLabClinicalStatus,
  evaluateNutritionalStatus,
  evaluateRenalStatus,
  evaluateTargetStatus,
  generatePatientNeeds,
  getIndividualClinicalTargets,
  normalizeClinicalRules,
  recalculateCVRisk,
  recomputePatientClinicalState,
  simulateRuleEvaluation,
  simulateTargetScenario,
} from '../src/shared/rulesEngine';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { ROLES_CATALOG } from '../src/shared/roles';

describe('PSCV Intelligence PRO — Motor Central de Reglas y Estadísticas', () => {
  const seed = buildCureptoSeedState();
  const cutDate = seed.defaultCutDate;

  it('separa establecimientos correctamente (Hospital de Curepto vs CESFAM Licantén)', () => {
    const curepto = seed.patients.filter((p) => p.institutionId === 'inst-curepto');
    const licanten = seed.patients.filter((p) => p.institutionId === 'inst-licanten');
    expect(curepto.length).toBe(60);
    expect(licanten.length).toBe(14);
  });

  it('calcula metas clínicas individualizadas y evalúa resultados de laboratorio por paciente', () => {
    const patYoung = structuredClone(seed.patients[0]);
    patYoung.age = 62;
    patYoung.cvRisk.recordedRisk = 'Alto';
    patYoung.cvRisk.preventionType = 'Primaria';
    const youngTargets = getIndividualClinicalTargets(patYoung);
    expect(youngTargets.pasTarget).toBe(140);
    expect(youngTargets.hba1cTarget).toBe(7.0);
    expect(youngTargets.ldlTarget).toBe(100);
    expect(evaluateLabClinicalStatus('HbA1c', 7.3, patYoung)).toBe('Fuera de meta');
    expect(evaluateLabClinicalStatus('LDL', 92, patYoung)).toBe('Dentro de meta');

    const patElder = structuredClone(patYoung);
    patElder.age = 82;
    patElder.cvRisk.recordedRisk = 'Muy Alto';
    const elderTargets = getIndividualClinicalTargets(patElder);
    expect(elderTargets.pasTarget).toBe(150);
    expect(elderTargets.hba1cTarget).toBe(8.0);
    expect(elderTargets.ldlTarget).toBe(70);
    expect(evaluateLabClinicalStatus('HbA1c', 7.6, patElder)).toBe('Dentro de meta');
    expect(evaluateLabClinicalStatus('LDL', 85, patElder)).toBe('Fuera de meta');
  });

  it('maneja condiciones límite por edad (>=80 años: PA <150/90 y HbA1c <8.0%)', () => {
    const base = structuredClone(seed.patients[0]);
    base.age = 82;
    base.diagnoses = [
      { id: 'd1', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2020-01-01', isActive: true, source: 'Test' },
      { id: 'd2', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2020-01-01', isActive: true, source: 'Test' },
    ];
    base.vitals = [
      { id: 'v1', measuredAt: `${cutDate}T10:00:00Z`, pas: 146, pad: 84, method: 'Estándar consulta', weightKg: 70, heightCm: 165, bmi: 25.7, waistCm: 90, source: 'Test' },
    ];
    base.labs = [
      { id: 'l1', analyte: 'HbA1c', valueNumeric: 7.6, unit: '%', sampledAt: cutDate, operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Test' },
    ];

    expect(evaluateHTACompensation(base, cutDate)).toBe('Compensado');
    expect(evaluateDM2Compensation(base, cutDate)).toBe('Compensado');
  });

  it('recalcula el estado temporal del paciente según fecha de corte histórica', () => {
    const pat = structuredClone(seed.patients[0]);
    const latest = recomputePatientClinicalState(pat, '2026-12-02');
    const older = recomputePatientClinicalState(pat, '2025-01-15');
    expect(latest.daysSinceLastControl).toBeLessThanOrEqual(older.daysSinceLastControl + 1000);
    expect(typeof older.isMissedFollowUp).toBe('boolean');
  });

  it('maneja datos faltantes devolviendo "No evaluable" sin inventar valores', () => {
    const pat = structuredClone(seed.patients[0]);
    pat.vitals = [];
    pat.labs = [];
    expect(evaluateHTACompensation(pat, cutDate)).toBe('No evaluable');
    expect(evaluateLabClinicalStatus('HbA1c', null, pat)).toBe('No evaluable');
  });

  it('no confirma Enfermedad Renal Crónica con un único examen alterado aislado', () => {
    const pat = structuredClone(seed.patients[0]);
    pat.diagnoses = pat.diagnoses.filter((d) => d.category !== 'ERC');
    pat.labs = [
      { id: 'l-v', analyte: 'VFGe', valueNumeric: 52, unit: 'mL/min/1.73m²', sampledAt: cutDate, operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Test' },
      { id: 'l-r', analyte: 'RAC', valueNumeric: 45, unit: 'mg/g', sampledAt: cutDate, operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Test' },
    ];
    const renal = evaluateRenalStatus(pat);
    expect(renal.gStage).toBe('G3a');
    expect(renal.aStage).toBe('A2');
    expect(renal.confirmationStatus).toBe('Sospecha de enfermedad renal');
  });

  it('impide que reglas no validadas normativamente generen alertas activas y previene duplicados', () => {
    const pat = structuredClone(seed.patients[3]); // severe BP patient
    const unvalidatedOnly = CLINICAL_RULES_SEED.map((r) => ({
      ...r,
      status: 'En revisión' as const,
      isNormativelyValidated: false,
    }));
    const needsNoValid = generatePatientNeeds(pat, unvalidatedOnly, cutDate);
    expect(needsNoValid.length).toBe(0);

    // Explicitly verify REM-P4-2026 & CONS-2026-LDL start inactive/unvalidated
    const remRule = CLINICAL_RULES_SEED.find((r) => r.code === 'REM-P4-2026');
    const consRule = CLINICAL_RULES_SEED.find((r) => r.code === 'CONS-2026-LDL');
    expect(remRule?.status).toBe('En revisión');
    expect(remRule?.isNormativelyValidated).toBe(false);
    expect(consRule?.status).toBe('En revisión');
    expect(consRule?.isNormativelyValidated).toBe(false);

    const activeNeeds = generatePatientNeeds(pat, CLINICAL_RULES_SEED, cutDate);
    const dedupKeys = activeNeeds.map((n) => n.dedupKey);
    expect(new Set(dedupKeys).size).toBe(dedupKeys.length);
  });

  it('ejecuta todos los casos de prueba embebidos en cada regla del motor central', () => {
    const normalized = normalizeClinicalRules(CLINICAL_RULES_SEED);
    for (const rule of normalized) {
      expect(rule.scope).toBeDefined();
      expect((rule.versionHistory ?? []).length).toBeGreaterThan(0);
      expect((rule.testCases ?? []).length).toBeGreaterThan(0);

      const sim = simulateRuleEvaluation(rule, rule.testCases![0].input);
      expect(sim.testResults.every((tc) => tc.passed)).toBe(true);
      if (!rule.isNormativelyValidated) {
        expect(sim.isNormativelyActive).toBe(false);
      }
    }
  });

  it('evalúa vigencia de exámenes respecto a fecha de corte', () => {
    expect(computeExamValidity('2026-10-01', '2026-12-02', 12)).toBe('Vigente');
    expect(computeExamValidity('2025-12-20', '2026-12-02', 12)).toBe('Próximo a vencer');
    expect(computeExamValidity('2025-01-01', '2026-12-02', 12)).toBe('Vencido');
    expect(computeExamValidity(undefined, '2026-12-02', 12)).toBe('Sin registro');
  });

  it('calcula matriz KDIGO, metas institucionales, programación asistencial, simulador y métricas de resolución', () => {
    const snap = computeDashboardMetrics(
      seed.patients,
      seed.clinicalNeeds,
      seed.appointments,
      seed.rescues,
      seed.dataQualityIssues,
      seed.institutionalTargets,
      cutDate
    );
    expect(snap.totalHistorical).toBe(74);
    expect(snap.activeUnderControl).toBeGreaterThan(60);

    const kdigo = computeKdigoMatrix(seed.patients);
    const kdigoSum = Object.values(kdigo).reduce((a, b) => a + b, 0);
    expect(kdigoSum).toBeLessThanOrEqual(snap.activeUnderControl);

    const htaTarget = evaluateTargetStatus(snap.hta.pct, 'COMP_HTA', seed.institutionalTargets);
    expect(htaTarget.targetPercent).toBeGreaterThan(0);
    const missingTarget = evaluateTargetStatus(snap.hta.pct, 'SIN_META', seed.institutionalTargets);
    expect(missingTarget.status).toBe('Sin meta definida');

    const prog = computeCareProgramming(seed.patients, {
      medYieldPerHour: 3,
      enfYieldPerHour: 2.5,
      nutYieldPerHour: 2,
      podYieldPerHour: 2,
      medHoursPerWeek: 44,
      enfHoursPerWeek: 66,
      nutHoursPerWeek: 22,
      podHoursPerWeek: 22,
      workingWeeksYear: 46,
    });
    expect(prog.rows.length).toBe(4);
    expect(prog.totalAnnualDemand).toBeGreaterThan(0);

    const scenario = simulateTargetScenario(seed.patients, 75);
    expect(scenario.hta.actual).toBe(snap.hta.pct);

    const resMetrics = computePriorityResolutionMetrics(seed.clinicalNeeds, seed.appointments);
    expect(resMetrics.totalNeeds).toBe(seed.clinicalNeeds.length);

    const coh = seed.cohorts[0];
    const matched = evaluateCohort(seed.patients, coh, cutDate);
    expect(matched.every((p) => p.htaCompensated === 'No compensado')).toBe(true);

    const rem = computeREMP4Breakdown(seed.patients);
    expect(rem.find((r) => r.code === 'REM-P4-A01')?.total.length).toBe(snap.activeUnderControl);
  });

  it('aplica mínimo privilegio y separación clínica en SOME y roles administrativos', () => {
    expect(ROLES_CATALOG.SOME.canEditClinical).toBe(false);
    expect(ROLES_CATALOG.SOME.canManageAppointments).toBe(true);
    expect(ROLES_CATALOG.SOME.canExportNominal).toBe(false);
    expect(ROLES_CATALOG.SOME.canViewClinicalDetail).toBe(false);
    expect(ROLES_CATALOG.CONSULTA_AUTORIZADA.canEditClinical).toBe(false);
    expect(ROLES_CATALOG.CONSULTA_AUTORIZADA.canViewClinicalDetail).toBe(true);
    expect(ROLES_CATALOG.AUDITOR.canViewAudit).toBe(true);
    expect(ROLES_CATALOG.REFERENTE_PSCV.canManageRules).toBe(true);
  });

  it('calcula series históricas mensuales de pacientes compensados en HTA y DM2 para 6, 12 y 24 meses', () => {
    const series12 = computeHistoricalCompensationSeries(seed.patients, cutDate, 12);
    expect(series12.length).toBe(12);
    const series24 = computeHistoricalCompensationSeries(seed.patients, cutDate, 24);
    expect(series24.length).toBe(24);
    const last = series12[series12.length - 1];
    const snap = computeDashboardMetrics(
      seed.patients,
      seed.clinicalNeeds,
      seed.appointments,
      seed.rescues,
      seed.dataQualityIssues,
      seed.institutionalTargets,
      cutDate
    );
    expect(last.htaDen).toBe(snap.hta.den);
    expect(last.dm2Den).toBe(snap.dm2.den);
    expect(last.htaCount).toBe(snap.hta.num);
    expect(last.dm2Count).toBe(snap.dm2.num);
    expect(last.htaPct).toBe(snap.hta.pct);
    expect(last.dm2Pct).toBe(snap.dm2.pct);
  });

  it('filtra cohortes por fármacos activos, familias terapéuticas y exclusión sin considerar suspendidos', () => {
    const p1 = structuredClone(seed.patients[0]);
    p1.id = 'med-p1';
    p1.medications = [
      {
        id: 'm1',
        drugName: 'Losartán 50 mg',
        activeIngredient: 'Losartán potásico',
        dose: '50 mg',
        frequency: 'Cada 24 h',
        route: 'Oral',
        startedAt: '2025-01-10',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Dr. Prueba',
      },
      {
        id: 'm2',
        drugName: 'Atorvastatina 20 mg',
        activeIngredient: 'Atorvastatina cálcica',
        dose: '20 mg',
        frequency: 'Noche',
        route: 'Oral',
        startedAt: '2025-02-01',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Dr. Prueba',
      },
    ];

    const p2 = structuredClone(seed.patients[1]);
    p2.id = 'med-p2';
    p2.medications = [
      {
        id: 'm3',
        drugName: 'Metformina 850 mg',
        activeIngredient: 'Metformina clorhidrato',
        dose: '850 mg',
        frequency: 'Cada 12 h',
        route: 'Oral',
        startedAt: '2025-01-10',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Dr. Prueba',
      },
      {
        id: 'm4',
        drugName: 'Atorvastatina 40 mg',
        activeIngredient: 'Atorvastatina cálcica',
        dose: '40 mg',
        frequency: 'Noche',
        route: 'Oral',
        startedAt: '2024-01-10',
        endedAt: '2025-06-01',
        adherence: 'Parcial',
        intolerances: 'Mialgias',
        contraindications: null,
        responsibleName: 'Dr. Prueba',
      },
    ];

    const sample = [p1, p2];

    const byLosartan = evaluateCohort(
      sample,
      {
        id: 'c-los',
        institutionId: 'inst-curepto',
        name: 'Con Losartán',
        description: '',
        mode: 'Dinámica',
        logicOperator: 'AND',
        criteria: [{ id: 'cr1', field: 'medication', operator: 'CONTAINS', value: 'losartan' }],
        createdBy: 'Test',
        createdAt: cutDate,
        sharedWithTeam: true,
      },
      cutDate
    );
    expect(byLosartan.map((p) => p.id)).toEqual(['med-p1']);

    const byEstatina = evaluateCohort(
      sample,
      {
        id: 'c-est',
        institutionId: 'inst-curepto',
        name: 'Con Estatina',
        description: '',
        mode: 'Dinámica',
        logicOperator: 'AND',
        criteria: [{ id: 'cr2', field: 'medication', operator: 'CONTAINS', value: 'Estatina' }],
        createdBy: 'Test',
        createdAt: cutDate,
        sharedWithTeam: true,
      },
      cutDate
    );
    expect(byEstatina.map((p) => p.id)).toEqual(['med-p1']);

    const withoutEstatina = evaluateCohort(
      sample,
      {
        id: 'c-no-est',
        institutionId: 'inst-curepto',
        name: 'Sin Estatina',
        description: '',
        mode: 'Dinámica',
        logicOperator: 'AND',
        criteria: [{ id: 'cr3', field: 'medication', operator: 'NOT_EQUALS', value: 'Estatina' }],
        createdBy: 'Test',
        createdAt: cutDate,
        sharedWithTeam: true,
      },
      cutDate
    );
    expect(withoutEstatina.map((p) => p.id)).toEqual(['med-p2']);

    const byIecaAra = evaluateCohort(
      sample,
      {
        id: 'c-ieca',
        institutionId: 'inst-curepto',
        name: 'IECA/ARA-II',
        description: '',
        mode: 'Dinámica',
        logicOperator: 'AND',
        criteria: [{ id: 'cr4', field: 'medication', operator: 'CONTAINS', value: 'IECA / ARA-II' }],
        createdBy: 'Test',
        createdAt: cutDate,
        sharedWithTeam: true,
      },
      cutDate
    );
    expect(byIecaAra.map((p) => p.id)).toEqual(['med-p1']);
  });

  it('calcula CKD-EPI 2021 sin raza, evalúa estado nutricional MINSAL por edad (<65 vs >=65) y todos los analitos de laboratorio', () => {
    const egfrFemale = computeCkdEpi2021(1.1, 68, 'Femenino');
    expect(egfrFemale).not.toBeNull();
    expect(egfrFemale!).toBeGreaterThan(45);
    expect(egfrFemale!).toBeLessThan(65);

    const patAm = structuredClone(seed.patients[0]);
    patAm.age = 78;
    patAm.sex = 'Femenino';
    patAm.vitals = [
      { id: 'v-am', measuredAt: `${cutDate}T10:00:00Z`, pas: 132, pad: 78, method: 'Estándar consulta', weightKg: 62, heightCm: 152, bmi: 26.84, waistCm: 92, source: 'Test' },
    ];
    patAm.capturedColumns = {
      'Estado Nutricional': { value: '3:Sobrepeso', sourceFile: 'tarjetero.xlsx', updatedAt: cutDate },
    };
    const nutAm = evaluateNutritionalStatus(patAm);
    expect(nutAm.category).toBe('Normal');
    expect(nutAm.waistRisk).toBe(true);
    expect(nutAm.discrepancyNote).toContain('Normal');

    expect(evaluateLabClinicalStatus('ColesterolTotal', 218, patAm)).toBe('Fuera de meta');
    expect(evaluateLabClinicalStatus('HDL', 44, patAm)).toBe('Hallazgo que requiere evaluación');
    expect(evaluateLabClinicalStatus('Trigliceridos', 540, patAm)).toBe('Hallazgo que requiere evaluación');
    expect(evaluateLabClinicalStatus('Creatinina', 1.4, patAm)).toBe('Hallazgo que requiere evaluación');
    expect(evaluateLabClinicalStatus('Albumina', 4.1, patAm)).toBe('Dentro de meta');
  });

  it('genera alertas MINSAL de ECG, hábitos, cardioprotección, nefrología G4/A3, pulsos ausentes y adapta en cuidados paliativos', () => {
    const pat = structuredClone(seed.patients[0]);
    pat.programStatus = 'Activo';
    pat.age = 66;
    pat.sex = 'Masculino';
    pat.ecgLastAt = null;
    pat.smoking = true;
    pat.palliativeCare = false;
    pat.diagnoses = [
      { id: 'dx-1', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2020-01-01', isActive: true, source: 'Test' },
      { id: 'dx-2', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2020-01-01', isActive: true, source: 'Test' },
      { id: 'dx-3', conditionCode: 'I50', conditionLabel: 'IC', category: 'IC', diagnosedAt: '2022-01-01', isActive: true, source: 'Test' },
    ];
    pat.medications = [];
    pat.labs = [
      { id: 'l-vfge', analyte: 'VFGe', valueNumeric: 26, unit: 'mL/min/1.73m²', sampledAt: cutDate, operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Hallazgo que requiere evaluación', sourceLab: 'Test' },
      { id: 'l-rac', analyte: 'RAC', valueNumeric: 350, unit: 'mg/g', sampledAt: cutDate, operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Hallazgo que requiere evaluación', sourceLab: 'Test' },
    ];
    pat.renal = evaluateRenalStatus(pat);
    pat.cvRisk = recalculateCVRisk(pat, 'Muy Alto');
    expect(pat.cvRisk.recalculatedRisk).toBe('Muy Alto');
    expect(pat.cvRisk.preventionType).toBe('Secundaria');

    if (pat.foot) {
      pat.foot.pulsesStatus = 'Ausentes';
      pat.foot.skinStatus = 'Íntegra';
      pat.foot.lesions = [];
    }

    const needs = generatePatientNeeds(pat, CLINICAL_RULES_SEED, cutDate);
    expect(needs.some((n) => n.ruleCode === 'PSCV-ECG-01')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-HAB-01')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-CARD-01')).toBe(true);
    expect(needs.find((n) => n.ruleCode === 'PSCV-ERC-01')?.needType).toContain('Nefrología');
    expect(needs.find((n) => n.ruleCode === 'PSCV-PIE-01')?.needType).toContain('pulsos ausentes');

    // Al activar Cuidados Paliativos, se suavizan alertas preventivas no esenciales (ECG, hábitos, cardioprotección)
    pat.palliativeCare = true;
    const palliativeNeeds = generatePatientNeeds(pat, CLINICAL_RULES_SEED, cutDate);
    expect(palliativeNeeds.some((n) => n.ruleCode === 'PSCV-ECG-01')).toBe(false);
    expect(palliativeNeeds.some((n) => n.ruleCode === 'PSCV-HAB-01')).toBe(false);
    expect(palliativeNeeds.some((n) => n.ruleCode === 'PSCV-CARD-01')).toBe(false);
    expect(palliativeNeeds.some((n) => n.ruleCode === 'PSCV-ERC-01')).toBe(true);
  });
});

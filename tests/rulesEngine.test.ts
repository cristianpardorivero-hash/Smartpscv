import { describe, expect, it } from 'vitest';
import {
  auditPatientDataQuality,
  classifyPatientCvStatus,
  CLINICAL_RULES_SEED,
  computeCareProgramming,
  computeCkdEpi2021,
  computeDashboardMetrics,
  computeExamValidity,
  computeHistoricalCompensationSeries,
  computeKdigoMatrix,
  computeNonHdlCholesterol,
  computePriorityResolutionMetrics,
  computeRemASummary,
  computeREMP4Breakdown,
  evaluateCohort,
  evaluateDM2Compensation,
  evaluateFootScreeningSummary,
  evaluateHTACompensation,
  evaluateLabClinicalStatus,
  evaluateNutritionalStatus,
  evaluateRenalStatus,
  evaluateRetinalScreeningSummary,
  evaluateTargetStatus,
  generatePatientNeeds,
  getExpectedControlIntervalDays,
  getIndividualClinicalTargets,
  getNonHdlTarget,
  isPatientType1Diabetes,
  normalizeClinicalRules,
  recalculateCVRisk,
  recomputePatientClinicalState,
  simulateRuleEvaluation,
  simulateTargetScenario,
} from '../src/shared/rulesEngine';
import { computeRempOfficialMatrix } from '../src/shared/rempEngine';
import { evaluatePatientsRedFlags } from '../src/shared/pscvDeterministicCopilot';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { ROLES_CATALOG } from '../src/shared/roles';
import {
  canManageInstitutionalTargets,
  resolveScopedTargets,
  STANDARD_TARGET_CODES,
} from '../src/shared/targets';
import { matchesRutSearch, stripRutDots } from '../src/shared/rut';

describe('PSCV Intelligence PRO — Motor Central de Reglas y Estadísticas', () => {
  const seed = buildCureptoSeedState();
  const cutDate = seed.defaultCutDate;

  it('separa establecimientos correctamente (Hospital de Curepto vs CESFAM Licantén)', () => {
    const curepto = seed.patients.filter((p) => p.institutionId === 'inst-curepto');
    const licanten = seed.patients.filter((p) => p.institutionId === 'inst-licanten');
    expect(curepto.length).toBe(60);
    expect(licanten.length).toBe(14);
  });

  it('calcula metas clínicas individualizadas (OT PSCV 2017: LDL Alto <70, Mod <100, Bajo <130) y evalúa laboratorio', () => {
    const patYoung = structuredClone(seed.patients[0]);
    patYoung.age = 62;
    patYoung.cvRisk.recordedRisk = 'Alto';
    patYoung.cvRisk.preventionType = 'Primaria';
    const youngTargets = getIndividualClinicalTargets(patYoung);
    expect(youngTargets.pasTarget).toBe(140);
    expect(youngTargets.hba1cTarget).toBe(7.0);
    expect(youngTargets.ldlTarget).toBe(70);
    expect(getNonHdlTarget(patYoung.cvRisk.recordedRisk, patYoung.cvRisk.preventionType)).toBe(100);
    expect(evaluateLabClinicalStatus('HbA1c', 7.3, patYoung)).toBe('Fuera de meta');
    expect(evaluateLabClinicalStatus('LDL', 92, patYoung)).toBe('Fuera de meta');
    expect(evaluateLabClinicalStatus('LDL', 64, patYoung)).toBe('Dentro de meta');

    const patMod = structuredClone(patYoung);
    patMod.cvRisk.recordedRisk = 'Moderado';
    expect(getIndividualClinicalTargets(patMod).ldlTarget).toBe(100);
    expect(evaluateLabClinicalStatus('LDL', 92, patMod)).toBe('Dentro de meta');

    const patLow = structuredClone(patYoung);
    patLow.cvRisk.recordedRisk = 'Bajo';
    expect(getIndividualClinicalTargets(patLow).ldlTarget).toBe(130);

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

  it('cubre Bloque 1 MINSAL: No-HDL, pie/fondo ausente, HTA >=160/100, DM2 >=9% sin insulina, >=80a sobretratamiento, hipoalbuminemia, Canasta Ingreso y Post-Holter', () => {
    const pat = structuredClone(seed.patients[0]);
    pat.programStatus = 'Activo';
    pat.age = 68;
    pat.sex = 'Masculino';
    pat.palliativeCare = false;
    pat.foot = null;
    pat.retinal = null;
    pat.ecgLastAt = null;
    pat.holterLastAt = '2026-11-28';
    pat.lastContactAt = '2026-11-01';
    pat.lastAttentionType = 'Ingreso';
    pat.diagnoses = [
      { id: 'b1-hta', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2026-11-01', isActive: true, source: 'Test' },
      { id: 'b1-dm2', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2026-11-01', isActive: true, source: 'Test' },
    ];
    pat.medications = [
      {
        id: 'b1-met',
        drugName: 'Metformina 850 mg',
        activeIngredient: 'Metformina',
        dose: '850 mg',
        frequency: 'c/12h',
        route: 'Oral',
        startedAt: '2026-11-01',
        endedAt: null,
        adherence: 'Alta',
        intolerances: null,
        contraindications: null,
        responsibleName: 'Med',
      },
    ];
    pat.vitals = [
      { id: 'b1-v', measuredAt: '2026-11-01', pas: 168, pad: 104, method: 'Estándar consulta', weightKg: 82, heightCm: 170, bmi: 28.4, waistCm: 98, source: 'Test' },
    ];
    pat.labs = [
      { id: 'b1-hba', analyte: 'HbA1c', valueNumeric: 9.6, unit: '%', sampledAt: '2026-11-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
      { id: 'b1-ct', analyte: 'ColesterolTotal', valueNumeric: 240, unit: 'mg/dL', sampledAt: '2026-11-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
      { id: 'b1-hdl', analyte: 'HDL', valueNumeric: 40, unit: 'mg/dL', sampledAt: '2026-11-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
      { id: 'b1-tg', analyte: 'Trigliceridos', valueNumeric: 540, unit: 'mg/dL', sampledAt: '2026-11-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Hallazgo que requiere evaluación', sourceLab: 'Lab' },
      { id: 'b1-alb', analyte: 'Albumina', valueNumeric: 3.1, unit: 'g/dL', sampledAt: '2026-11-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Hallazgo que requiere evaluación', sourceLab: 'Lab' },
    ];
    pat.cvRisk = recalculateCVRisk(pat, 'Alto');
    pat.capturedColumns = {
      'Tipo de Atención': { value: 'Ingreso', sourceFile: 'tarjetero.xlsx', updatedAt: '2026-11-01' },
    };

    const nonHdl = computeNonHdlCholesterol(pat);
    expect(nonHdl?.value).toBe(200);
    expect(evaluateLabClinicalStatus('NoHDL', nonHdl!.value, pat)).toBe('Fuera de meta');

    const needs = generatePatientNeeds(pat, CLINICAL_RULES_SEED, cutDate);
    expect(needs.some((n) => n.ruleCode === 'PSCV-HTA-01' && n.priority === 'Alta prioridad')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-DM2-01' && n.needType.includes('insulinoterapia'))).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-PIE-01')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-RET-01')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-LIP-01')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-NUT-01' && n.needType.includes('Hipertrigliceridemia'))).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-ING-01')).toBe(true);
    expect(needs.some((n) => n.ruleCode === 'PSCV-HOLT-01')).toBe(true);

    // Hipoalbuminemia (<3.5 g/dL) con úlcera activa (cuando TG no es >=500)
    const patAlb = structuredClone(pat);
    patAlb.venousUlcerActive = true;
    patAlb.labs = patAlb.labs.filter((l) => l.analyte !== 'Trigliceridos');
    const albNeeds = generatePatientNeeds(patAlb, CLINICAL_RULES_SEED, cutDate);
    expect(albNeeds.some((n) => n.ruleCode === 'PSCV-NUT-01' && n.needType.includes('Hipoalbuminemia'))).toBe(true);

    // >=80 años sobretratamiento (HbA1c <7.0% bajo terapia hipoglicemiante)
    const patElder = structuredClone(pat);
    patElder.age = 84;
    patElder.vitals = [
      { id: 'b1-ve', measuredAt: '2026-11-01', pas: 132, pad: 74, method: 'Estándar consulta', weightKg: 62, heightCm: 162, bmi: 23.6, waistCm: 84, source: 'Test' },
    ];
    patElder.labs = [
      { id: 'b1-hbae', analyte: 'HbA1c', valueNumeric: 6.3, unit: '%', sampledAt: '2026-11-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
    ];
    patElder.capturedColumns = {};
    const elderOvertreatNeeds = generatePatientNeeds(patElder, CLINICAL_RULES_SEED, cutDate);
    expect(elderOvertreatNeeds.some((n) => n.ruleCode === 'PSCV-DM2-01' && n.needType.includes('sobretratamiento'))).toBe(true);

    // Hipoglicemia recurrente (3+ episodios/año) toma máxima prioridad sobre control estándar
    patElder.capturedColumns = {
      'Hipoglicemia (3 Episodios en 1 año)': { value: 'Sí', sourceFile: 'tarjetero.xlsx', updatedAt: '2026-11-01' },
    };
    const elderHypoNeeds = generatePatientNeeds(patElder, CLINICAL_RULES_SEED, cutDate);
    expect(elderHypoNeeds.some((n) => n.ruleCode === 'PSCV-DM2-01' && n.needType.includes('Hipoglicemias recurrentes'))).toBe(true);

    // Periodicidad estratificada por RCV
    const pAlto = structuredClone(pat);
    pAlto.cvRisk.recordedRisk = 'Alto';
    pAlto.ecicep.stratum = 'G2';
    pAlto.htaCompensated = 'Compensado';
    pAlto.dm2Compensated = 'Compensado';
    expect(getExpectedControlIntervalDays(pAlto)).toBe(90);

    const pMod = structuredClone(pAlto);
    pMod.cvRisk.recordedRisk = 'Moderado';
    pMod.ecicep.stratum = 'G1';
    expect(getExpectedControlIntervalDays(pMod)).toBe(180);

    const pBajo = structuredClone(pMod);
    pBajo.cvRisk.recordedRisk = 'Bajo';
    expect(getExpectedControlIntervalDays(pBajo)).toBe(270);
  });

  it('cubre Bloques 2–5: auditoría DQ automática, indicadores MINSAL/equidad, vigencia renal <=12m, REM-A Holter/Test Visual y nuevos filtros de cohorte', () => {
    const pat = structuredClone(seed.patients[0]);
    pat.id = 'minsal-p1';
    pat.programStatus = 'Activo';
    pat.age = 64;
    pat.diagnoses = [
      { id: 'dx-e10', conditionCode: 'E10.9', conditionLabel: 'Diabetes Mellitus Tipo 1', category: 'DM2', diagnosedAt: '2018-01-01', isActive: true, source: 'Test' },
      { id: 'dx-hta', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2019-01-01', isActive: true, source: 'Test' },
      { id: 'dx-iam', conditionCode: 'I21', conditionLabel: 'IAM', category: 'IAM', diagnosedAt: '2021-01-01', isActive: true, source: 'Test' },
    ];
    pat.cvRisk.recordedRisk = 'Bajo'; // Subestimado intencionalmente
    pat.cvRisk = recalculateCVRisk(pat, 'Bajo');
    pat.ecicep.stratum = 'G1'; // Subestratificado frente a >=3 crónicas/IAM
    pat.holterLastAt = '2026-10-12';
    pat.diabeticEducationLastAt = '2026-09-10';
    pat.visualTestLastAt = '2026-09-10';
    pat.lastContactAt = '2026-01-15'; // >300 días al 2026-12-02
    pat.capturedColumns = {
      'Sin Complicaciones': { value: 'Sí', sourceFile: 'tarjetero.xlsx', updatedAt: cutDate },
      'Usando Protocolo Hearts.': { value: 'Sí', sourceFile: 'tarjetero.xlsx', updatedAt: cutDate },
      'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': { value: 'Mapuche', sourceFile: 'tarjetero.xlsx', updatedAt: cutDate },
      'Clasificación Beneficiario Fonasa': { value: 'Tramo B', sourceFile: 'tarjetero.xlsx', updatedAt: cutDate },
    };
    pat.labs = [
      // Exámenes renales vencidos (>12m) NO deben contar en renalCoverage
      { id: 'old-v', analyte: 'VFGe', valueNumeric: 65, unit: 'mL/min/1.73m²', sampledAt: '2024-06-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vencido', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
      { id: 'old-r', analyte: 'RAC', valueNumeric: 18, unit: 'mg/g', sampledAt: '2024-06-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vencido', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
    ];
    pat.encounters = [
      { id: 'enc-m', encounterDate: '2026-10-05', encounterType: 'Enfermería', professionalRole: 'Enfermería', professionalName: 'Enf.', modality: 'Presencial', summary: 'Enfermería (38320): Toma de Muestras', sourceSystem: 'Procedimientos de Enfermería' },
      { id: 'enc-h', encounterDate: '2026-10-12', encounterType: 'Enfermería', professionalRole: 'Enfermería', professionalName: 'Enf.', modality: 'Presencial', summary: 'Enfermería (38320): Toma de Holter', sourceSystem: 'Procedimientos de Enfermería' },
      { id: 'enc-v', encounterDate: '2026-09-10', encounterType: 'Enfermería', professionalRole: 'Enfermería', professionalName: 'Enf.', modality: 'Presencial', summary: 'Enfermería (38320): Test Visual', sourceSystem: 'Procedimientos de Enfermería' },
    ];

    const recomputed = recomputePatientClinicalState(pat, cutDate);
    expect(isPatientType1Diabetes(recomputed)).toBe(true);

    const dqAudits = auditPatientDataQuality(recomputed);
    expect(dqAudits.length).toBeGreaterThanOrEqual(3); // RCV subestimado + ECICEP subestratificado + Sin Complicaciones contradicción

    const dash = computeDashboardMetrics([recomputed], [], [], [], [], seed.institutionalTargets, cutDate);
    expect(dash.renalCoverage.num).toBe(0); // Exámenes renales de 2024 no cumplen <=12m
    expect(dash.renalCoverage.pct).toBe(0);
    expect(dash.minsalIndicators.heartsCoverage.num).toBe(1);
    expect(dash.minsalIndicators.diabeticEducationDm2.num).toBe(1);
    expect(dash.minsalIndicators.remValidityRisk300).toBe(1);
    expect(dash.minsalIndicators.dm1Count).toBe(1);
    expect(dash.minsalIndicators.equityBreakdown.some((r) => r.group === 'Pueblo Indígena' && r.activeCount === 1)).toBe(true);

    const remA = computeRemASummary([recomputed], cutDate);
    expect(remA.find((r) => r.remCode === 'A04-MUES')?.totalCount).toBe(1);
    expect(remA.find((r) => r.remCode === 'A04-HOLT')?.totalCount).toBe(1);
    expect(remA.find((r) => r.remCode === 'A04-VIS')?.totalCount).toBe(1);

    const cohortMatch = evaluateCohort(
      [recomputed],
      {
        id: 'c-minsal',
        institutionId: 'inst-curepto',
        name: 'Prueba MINSAL',
        description: '',
        mode: 'Dinámica',
        logicOperator: 'AND',
        criteria: [
          { id: 'c1', field: 'heartsProtocol', operator: 'EQUALS', value: 'true' },
          { id: 'c2', field: 'hasHolter', operator: 'EQUALS', value: 'true' },
          { id: 'c3', field: 'dm1Flag', operator: 'EQUALS', value: 'true' },
          { id: 'c4', field: 'indigenous', operator: 'EQUALS', value: 'true' },
          { id: 'c5', field: 'fonasaClass', operator: 'EQUALS', value: 'A-B' },
          { id: 'c6', field: 'remExpiryRisk', operator: 'EQUALS', value: 'true' },
        ],
        createdBy: 'Test',
        createdAt: cutDate,
        sharedWithTeam: true,
      },
      cutDate
    );
    expect(cohortMatch.map((p) => p.id)).toEqual(['minsal-p1']);
  });

  it('clasifica pacientes activos de forma mutuamente excluyente para el filtro rápido RCV del Dashboard', () => {
    // 1. Paciente con control multifactorial vigente y sin inasistencia -> COMPENSADO
    const pComp = structuredClone(seed.patients[0]);
    pComp.programStatus = 'Activo';
    pComp.cvRisk.recordedRisk = 'Moderado';
    pComp.htaCompensated = 'Compensado';
    pComp.dm2Compensated = 'Compensado';
    pComp.ldlCompensated = 'Compensado';
    pComp.multifactorialControlled = true;
    pComp.isMissedFollowUp = false;
    pComp.vitals = [
      { id: 'v-ok', measuredAt: cutDate, pas: 126, pad: 78, method: 'Estándar consulta', weightKg: 70, heightCm: 168, bmi: 24.8, waistCm: 84, source: 'Test' },
    ];
    pComp.labs = [
      { id: 'l-ok', analyte: 'HbA1c', valueNumeric: 6.4, unit: '%', sampledAt: cutDate, operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
    ];
    expect(classifyPatientCvStatus(pComp, [], cutDate)).toBe('COMPENSADO');

    // 2. Paciente con compensación parcial / no evaluable sin banderas rojas -> EN_SEGUIMIENTO
    const pSeg = structuredClone(pComp);
    pSeg.htaCompensated = 'No compensado';
    pSeg.multifactorialControlled = false;
    pSeg.vitals = [
      { id: 'v-mod', measuredAt: cutDate, pas: 146, pad: 86, method: 'Estándar consulta', weightKg: 74, heightCm: 168, bmi: 26.2, waistCm: 88, source: 'Test' },
    ];
    expect(classifyPatientCvStatus(pSeg, [], cutDate)).toBe('EN_SEGUIMIENTO');

    // 3. Paciente con descompensación severa (PA >= 160/100) o RCV Alto descompensado -> ALTA_SOSPECHA
    const pSevereBp = structuredClone(pSeg);
    pSevereBp.vitals = [
      { id: 'v-sev', measuredAt: cutDate, pas: 168, pad: 102, method: 'Estándar consulta', weightKg: 74, heightCm: 168, bmi: 26.2, waistCm: 88, source: 'Test' },
    ];
    expect(classifyPatientCvStatus(pSevereBp, [], cutDate)).toBe('ALTA_SOSPECHA');

    const pHighRiskUncomp = structuredClone(pSeg);
    pHighRiskUncomp.cvRisk.recordedRisk = 'Alto';
    expect(classifyPatientCvStatus(pHighRiskUncomp, [], cutDate)).toBe('ALTA_SOSPECHA');

    // 4. Partición completa de todos los pacientes activos del seed
    const activeSeed = seed.patients.filter((p) => p.programStatus === 'Activo');
    const openNeedsMap = new Map<string, typeof seed.clinicalNeeds>();
    for (const n of seed.clinicalNeeds) {
      if (n.status !== 'Abierta' && n.status !== 'En gestión') continue;
      const list = openNeedsMap.get(n.patientId) ?? [];
      list.push(n);
      openNeedsMap.set(n.patientId, list);
    }
    const counts = { COMPENSADO: 0, EN_SEGUIMIENTO: 0, ALTA_SOSPECHA: 0 };
    for (const p of activeSeed) {
      const bucket = classifyPatientCvStatus(p, openNeedsMap.get(p.id) ?? [], cutDate);
      counts[bucket] += 1;
    }
    expect(counts.COMPENSADO + counts.EN_SEGUIMIENTO + counts.ALTA_SOSPECHA).toBe(activeSeed.length);
  });

  it('evalúa correctamente vigencia y brecha nominal de Pie Diabético y Fondo de Ojo', () => {
    const pFootStub = structuredClone(seed.patients[0]);
    pFootStub.foot = {
      id: 'foot-pod-stub',
      assessedAt: '2026-10-01',
      ulcerHistory: false,
      amputationHistory: false,
      monofilamentLeft: 'No evaluado',
      monofilamentRight: 'No evaluado',
      pulsesStatus: 'No evaluado',
      deformities: 'Sin registro de pauta Pie Diabético',
      skinStatus: 'Íntegra',
      riskCategory: 'No evaluado',
      lesions: [],
      podologyDate: '2026-10-01',
      nextDueAt: null,
    };
    delete pFootStub.capturedColumns;
    const stubRes = evaluateFootScreeningSummary(pFootStub, cutDate);
    expect(stubRes.state).toBe('Sin registro');
    expect(stubRes.hasAnyAssessment).toBe(false);
    expect(stubRes.isMissing).toBe(true);

    const pFootExpired = structuredClone(pFootStub);
    pFootExpired.foot = {
      ...pFootStub.foot,
      assessedAt: '2025-01-10',
      riskCategory: 'Moderado',
      nextDueAt: '2025-07-10',
    };
    const expiredFootRes = evaluateFootScreeningSummary(pFootExpired, cutDate);
    expect(expiredFootRes.state).toBe('Vencida');
    expect(expiredFootRes.hasAnyAssessment).toBe(true);
    expect(expiredFootRes.isMissing).toBe(true);

    const pFootValid = structuredClone(pFootStub);
    pFootValid.foot = {
      ...pFootStub.foot,
      assessedAt: '2026-09-01',
      riskCategory: 'Bajo',
      nextDueAt: '2027-09-01',
    };
    const validFootRes = evaluateFootScreeningSummary(pFootValid, cutDate);
    expect(validFootRes.state).toBe('Vigente');
    expect(validFootRes.isMissing).toBe(false);

    const pRetPending = structuredClone(seed.patients[0]);
    delete pRetPending.capturedColumns;
    pRetPending.retinal = {
      id: 'ret-1',
      status: 'Pendiente de indicación',
      examType: 'Pendiente',
      examDate: null,
      result: '2. No vigente',
      retinopathyGrade: 'Sin clasificar',
      provider: 'Sin derivación',
      nextDueAt: null,
      gesStatus: 'Próxima a vencer',
    };
    const retPendingRes = evaluateRetinalScreeningSummary(pRetPending, cutDate);
    expect(retPendingRes.state).toBe('Vencida');
    expect(retPendingRes.hasPerformedExam).toBe(false);
    expect(retPendingRes.isMissing).toBe(true);

    const pRetDone = structuredClone(pRetPending);
    pRetDone.retinal = {
      id: 'ret-2',
      status: 'Resultado informado',
      examType: 'Retinografía digital',
      examDate: '2025-04-01',
      result: 'Sin retinopatía',
      retinopathyGrade: 'Normal',
      provider: 'UAPO',
      nextDueAt: null,
      gesStatus: 'Vigente',
    };
    const retDoneRes = evaluateRetinalScreeningSummary(pRetDone, cutDate);
    expect(retDoneRes.state).toBe('Vigente');
    expect(retDoneRes.hasPerformedExam).toBe(true);
    expect(retDoneRes.isMissing).toBe(false);
  });

  it('excluye automáticamente a pacientes marcados como Fallecido de metas activas, REM-P4, necesidades y banderas rojas', () => {
    const activePatient = structuredClone(seed.patients[0]);
    activePatient.programStatus = 'Activo';
    activePatient.vitals = [
      {
        id: 'v-crisis',
        measuredAt: `${cutDate}T10:00:00Z`,
        pas: 192,
        pad: 112,
        method: 'Estándar consulta',
        weightKg: 75,
        heightCm: 165,
        bmi: 27.5,
        waistCm: 95,
        source: 'Test',
      },
    ];
    expect(generatePatientNeeds(activePatient, seed.clinicalRules, cutDate).length).toBeGreaterThan(0);

    const deceasedPatient = structuredClone(activePatient);
    deceasedPatient.programStatus = 'Fallecido';
    deceasedPatient.deceasedAt = cutDate;

    expect(generatePatientNeeds(deceasedPatient, seed.clinicalRules, cutDate)).toEqual([]);
    const metrics = computeDashboardMetrics([deceasedPatient], [], [], [], [], [], cutDate);
    expect(metrics.activeUnderControl).toBe(0);
    const remp = computeRempOfficialMatrix([deceasedPatient], cutDate);
    expect(remp.activePatientsEvaluated).toBe(0);
    const redFlags = evaluatePatientsRedFlags([deceasedPatient], cutDate);
    expect(redFlags).toHaveLength(0);

    for (const status of [
      'Abandono',
      'Alta clínica',
      'Derivado nivel secundario',
      'Rechazo voluntario',
    ] as const) {
      const discharged = structuredClone(activePatient);
      discharged.programStatus = status;
      expect(generatePatientNeeds(discharged, seed.clinicalRules, cutDate)).toEqual([]);
      expect(computeRempOfficialMatrix([discharged], cutDate).activePatientsEvaluated).toBe(0);
      expect(evaluatePatientsRedFlags([discharged], cutDate)).toHaveLength(0);
    }
  });

  it('resuelve metas institucionales por establecimiento, completa indicadores faltantes y actualiza brechas al reprogramar', () => {
    const resolvedCurepto = resolveScopedTargets(seed.institutionalTargets, 'inst-curepto', 2026);
    expect(resolvedCurepto.map((t) => t.indicatorCode)).toEqual(
      expect.arrayContaining(STANDARD_TARGET_CODES)
    );

    // Simula un establecimiento con metas propias distintas a las de Curepto
    const customTargets = [
      ...seed.institutionalTargets,
      {
        id: 'tgt-licanten-hta',
        institutionId: 'inst-licanten',
        indicatorCode: 'COMP_HTA',
        indicatorName: 'Compensación Hipertensión Arterial',
        targetPercent: 80,
        periodYear: 2026,
        normativeSource: 'Compromiso Local Licantén 2026',
      },
      {
        id: 'tgt-licanten-retino',
        institutionId: 'inst-licanten',
        indicatorCode: 'TAM_RETINO',
        indicatorName: 'Tamizaje Retinopatía Diabética (Fondo de Ojo)',
        targetPercent: 70,
        periodYear: 2026,
        normativeSource: 'Compromiso Local Licantén 2026',
      },
    ];

    const resolvedLicanten = resolveScopedTargets(customTargets, 'inst-licanten', 2026);
    const htaLic = evaluateTargetStatus(75, 'COMP_HTA', resolvedLicanten);
    expect(htaLic.targetPercent).toBe(80);
    expect(htaLic.gapPercent).toBe(-5);
    expect(htaLic.status).toBe('Brecha moderada');

    const retinoLic = evaluateTargetStatus(72, 'TAM_RETINO', resolvedLicanten);
    expect(retinoLic.targetPercent).toBe(70);
    expect(retinoLic.gapPercent).toBe(2);
    expect(retinoLic.status).toBe('En meta');

    // Control de permisos para programar metas institucionales
    expect(canManageInstitutionalTargets(ROLES_CATALOG.ADMIN_INSTITUCIONAL)).toBe(true);
    expect(canManageInstitutionalTargets(ROLES_CATALOG.DIRECCION)).toBe(true);
    expect(canManageInstitutionalTargets(ROLES_CATALOG.REFERENTE_PSCV)).toBe(true);
    expect(canManageInstitutionalTargets(ROLES_CATALOG.MEDICO)).toBe(false);
    expect(canManageInstitutionalTargets(ROLES_CATALOG.SOME)).toBe(false);
    expect(canManageInstitutionalTargets(ROLES_CATALOG.CONSULTA_AUTORIZADA)).toBe(false);
  });

  it('soporta metas institucionales con decimales (ej. 52,9%) y búsqueda de RUT sin puntos ni guiones', () => {
    const decimalTargets = [
      {
        id: 'tgt-dec-dm2',
        institutionId: 'inst-curepto',
        indicatorCode: 'COMP_DM2',
        indicatorName: 'Compensación Diabetes Mellitus Tipo 2',
        targetPercent: 52.9,
        periodYear: 2026,
        normativeSource: 'Compromiso IAAPS 2026',
      },
    ];
    const eq = evaluateTargetStatus(52.9, 'COMP_DM2', decimalTargets);
    expect(eq.targetPercent).toBe(52.9);
    expect(eq.gapPercent).toBe(0);
    expect(eq.status).toBe('En meta');

    const below = evaluateTargetStatus(52.0, 'COMP_DM2', decimalTargets);
    expect(below.gapPercent).toBe(-0.9);
    expect(below.status).toBe('Brecha moderada');

    expect(stripRutDots('12.345.678-9')).toBe('12345678-9');
    expect(matchesRutSearch('7.867.396-*', '7867396')).toBe(true);
    expect(matchesRutSearch('7.867.396-*', '7867396-*')).toBe(true);
    expect(matchesRutSearch('7.867.396-*', '7.867.396')).toBe(true);
    expect(matchesRutSearch('12.345.678-9', '123456789')).toBe(true);
    expect(matchesRutSearch('12.345.678-9', '12345678-9')).toBe(true);
    expect(matchesRutSearch('12.345.678-9', '9999999')).toBe(false);
    expect(matchesRutSearch('12.345.678-9', '.')).toBe(false);
  });
});

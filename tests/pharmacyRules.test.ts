import { describe, expect, it } from 'vitest';
import {
  CLINICAL_RULES_SEED,
  computePharmacyCohortSummary,
  evaluatePatientPharmacy,
  evaluateRuleConditionInput,
  generatePatientNeeds,
} from '../src/shared/rulesEngine';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { Patient } from '../src/shared/types';

function makeBasePatient(overrides: Partial<Patient> = {}): Patient {
  const seed = buildCureptoSeedState();
  const base = JSON.parse(JSON.stringify(seed.patients[0])) as Patient;
  return {
    ...base,
    id: 'pat-test-pharm',
    fullName: 'Paciente Test FOFAR',
    programStatus: 'Activo',
    medications: [],
    labs: [
      {
        id: 'lab-vfge',
        analyte: 'VFGe',
        valueNumeric: 72,
        unit: 'mL/min/1.73m2',
        sampledAt: '2026-11-01',
        operationalStatus: 'Resultado disponible',
        validityStatus: 'Vigente',
        clinicalStatus: 'Dentro de meta',
        sourceLab: 'Test Lab',
      },
      {
        id: 'lab-creat',
        analyte: 'Creatinina',
        valueNumeric: 0.9,
        unit: 'mg/dL',
        sampledAt: '2026-11-01',
        operationalStatus: 'Resultado disponible',
        validityStatus: 'Vigente',
        clinicalStatus: 'Dentro de meta',
        sourceLab: 'Test Lab',
      },
    ],
    capturedColumns: {},
    ...overrides,
  };
}

describe('Motor de Farmacia / FOFAR, Adherencia y Seguridad (MINSAL)', () => {
  it('valida los casos de prueba normativos de PSCV-FOFAR-01 y PSCV-FARM-02', () => {
    const fofarRule = CLINICAL_RULES_SEED.find((r) => r.code === 'PSCV-FOFAR-01');
    const farmRule = CLINICAL_RULES_SEED.find((r) => r.code === 'PSCV-FARM-02');
    expect(fofarRule).toBeDefined();
    expect(farmRule).toBeDefined();

    for (const tc of fofarRule!.testCases || []) {
      expect(evaluateRuleConditionInput(fofarRule!, tc.input).triggered).toBe(tc.expectedTriggered);
    }
    for (const tc of farmRule!.testCases || []) {
      expect(evaluateRuleConditionInput(farmRule!, tc.input).triggered).toBe(tc.expectedTriggered);
    }
  });

  it('detecta atraso de retiro FOFAR > 10 días y clasifica descompensación por baja adherencia', () => {
    const pat = makeBasePatient({
      htaCompensated: 'No compensado',
      medications: [
        {
          id: 'med-1',
          drugName: 'Losartán 50 mg',
          activeIngredient: 'Losartán',
          dose: '50 mg',
          frequency: 'Cada 24h',
          route: 'Oral',
          startedAt: '2026-01-10',
          endedAt: null,
          adherence: 'Baja',
          intolerances: null,
          contraindications: null,
          responsibleName: 'QF Test',
          fofarProgram: true,
          lastDispensedAt: '2026-10-05',
          coverageDays: 30,
          nextPickupDueAt: '2026-11-04',
          prescriptionExpiresAt: '2027-03-01',
          moriskyScore: 'No adherente',
        },
      ],
    });

    const ev = evaluatePatientPharmacy(pat, '2026-12-02');
    expect(ev.pickupStatus).toBe('Atraso en retiro FOFAR');
    expect(ev.maxPickupOverdueDays).toBe(28);
    expect(ev.decompensationCause).toBe('Baja adherencia / Atraso retiro FOFAR');
    expect(ev.possibleTherapeuticInertia).toBe(false);

    const needs = generatePatientNeeds(pat, CLINICAL_RULES_SEED, '2026-12-02');
    expect(needs.some((n) => n.ruleCode === 'PSCV-FOFAR-01')).toBe(true);
  });

  it('detecta alerta crítica de seguridad renal (Metformina con VFGe < 30) e hipoglicemias reiteradas', () => {
    const pat = makeBasePatient({
      htaCompensated: 'Compensado',
      dm2Compensated: 'No compensado',
      ldlCompensated: 'Compensado',
      labs: [
        {
          id: 'lab-vfge-low',
          analyte: 'VFGe',
          valueNumeric: 26,
          unit: 'mL/min/1.73m2',
          sampledAt: '2026-11-15',
          operationalStatus: 'Resultado disponible',
          validityStatus: 'Vigente',
          clinicalStatus: 'Hallazgo que requiere evaluación',
          sourceLab: 'Test Lab',
        },
        {
          id: 'lab-creat-high',
          analyte: 'Creatinina',
          valueNumeric: 2.2,
          unit: 'mg/dL',
          sampledAt: '2026-11-15',
          operationalStatus: 'Resultado disponible',
          validityStatus: 'Vigente',
          clinicalStatus: 'Hallazgo que requiere evaluación',
          sourceLab: 'Test Lab',
        },
      ],
      capturedColumns: {
        'Hipoglicemia (3 Episodios en 1 año)': {
          value: 'Sí',
          sourceFile: 'Tarjetero.xlsx',
          updatedAt: '2026-11-20',
        },
      },
      medications: [
        {
          id: 'med-met',
          drugName: 'Metformina 850 mg',
          activeIngredient: 'Metformina',
          dose: '850 mg',
          frequency: 'Cada 12h',
          route: 'Oral',
          startedAt: '2025-05-01',
          endedAt: null,
          adherence: 'Alta',
          intolerances: null,
          contraindications: null,
          responsibleName: 'Dr. Test',
          fofarProgram: true,
          lastDispensedAt: '2026-11-20',
          coverageDays: 30,
          nextPickupDueAt: '2026-12-20',
          prescriptionExpiresAt: '2027-04-01',
        },
        {
          id: 'med-glib',
          drugName: 'Glibenclamida 5 mg',
          activeIngredient: 'Glibenclamida',
          dose: '5 mg',
          frequency: 'Cada 24h',
          route: 'Oral',
          startedAt: '2025-05-01',
          endedAt: null,
          adherence: 'Alta',
          intolerances: null,
          contraindications: null,
          responsibleName: 'Dr. Test',
          fofarProgram: true,
          lastDispensedAt: '2026-11-20',
          coverageDays: 30,
          nextPickupDueAt: '2026-12-20',
          prescriptionExpiresAt: '2027-04-01',
        },
      ],
    });

    const ev = evaluatePatientPharmacy(pat, '2026-12-02');
    expect(ev.safetyAlerts.length).toBe(2);
    expect(ev.safetyAlerts[0]).toContain('VFGe 26');
    expect(ev.safetyAlerts[1]).toContain('hipoglicemias reiteradas');

    const needs = generatePatientNeeds(pat, CLINICAL_RULES_SEED, '2026-12-02');
    expect(needs.some((n) => n.ruleCode === 'PSCV-FARM-02')).toBe(true);
  });

  it('distingue descompensación con retiro FOFAR al día como posible inercia terapéutica HEARTS', () => {
    const pat = makeBasePatient({
      htaCompensated: 'No compensado',
      dm2Compensated: 'Compensado',
      ldlCompensated: 'Compensado',
      medications: [
        {
          id: 'med-los',
          drugName: 'Losartán 50 mg',
          activeIngredient: 'Losartán',
          dose: '50 mg',
          frequency: 'Cada 24h',
          route: 'Oral',
          startedAt: '2026-01-10',
          endedAt: null,
          adherence: 'Alta',
          intolerances: null,
          contraindications: null,
          responsibleName: 'QF Test',
          fofarProgram: true,
          lastDispensedAt: '2026-11-22',
          coverageDays: 30,
          nextPickupDueAt: '2026-12-22',
          prescriptionExpiresAt: '2027-04-20',
          moriskyScore: 'Adherente',
        },
      ],
    });

    const ev = evaluatePatientPharmacy(pat, '2026-12-02');
    expect(ev.pickupStatus).toBe('Al día');
    expect(ev.possibleTherapeuticInertia).toBe(true);
    expect(ev.decompensationCause).toBe('Posible inercia terapéutica (Retiro al día)');

    const cohort = computePharmacyCohortSummary([pat], '2026-12-02');
    expect(cohort.totalWithMeds).toBe(1);
    expect(cohort.possibleInertiaCount).toBe(1);
    expect(cohort.uncompensatedUpToDateCount).toBe(1);
  });
});

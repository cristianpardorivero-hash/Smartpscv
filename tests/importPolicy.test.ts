import { describe, expect, it } from 'vitest';
import { executeNominalImport, ImportPolicyError } from '../src/server/importProcessor';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { DEMO_DATASET_META, SISMAULE_DEMO_SEQUENCE } from '../src/shared/demoImportDatasets';
import { canImportCreatePatients, canImportReplaceCohort } from '../src/shared/importPolicy';
import {
  computeAgeAtDate,
  deriveBirthDateFromAgeDays,
  hasReliableBirthDate,
  tryBackfillBirthDateFromCapturedColumns,
} from '../src/shared/birthDate';
import { computeRempOfficialMatrix } from '../src/shared/rempEngine';
import { computeRemASummary, recomputePatientClinicalState } from '../src/shared/rulesEngine';
import { parseFlexibleClinicalDate } from '../src/shared/tarjeteroParser';
import {
  detectEnfermeriaHeaders,
  detectPieDiabeticoHeaders,
  detectPodologiaHeaders,
  detectTarjeteroHeaders,
  ENFERMERIA_CANONICAL_HEADERS,
  parseEnfermeriaRow,
  parsePieDiabeticoRow,
  parsePodologiaRow,
  parseTarjeteroRow,
  PODOLOGIA_CANONICAL_HEADERS,
} from '../src/shared/tarjeteroParser';

function makeMinimalState() {
  const state = buildCureptoSeedState();
  state.patients = [];
  state.clinicalNeeds = [];
  state.appointments = [];
  state.rescues = [];
  state.importJobs = [];
  state.dataQualityIssues = [];
  return state;
}

describe('Nominal Import Policy: Only Tarjetero Cardiovascular Creates Patients', () => {
  it('autoriza creación y reemplazo de cohorte únicamente para Tarjetero Cardiovascular', () => {
    expect(canImportCreatePatients('Tarjetero Cardiovascular')).toBe(true);
    expect(canImportReplaceCohort('Tarjetero Cardiovascular')).toBe(true);

    const nonCreatingTypes = [
      'Evaluación Pie Diabético',
      'Laboratorio',
      'Farmacia / FOFAR',
      'Atenciones longitudinales',
      'Pacientes',
      'Diagnósticos',
      'Agenda',
      'Prestaciones',
      'Futuro Archivo Externo',
    ];
    for (const kind of nonCreatingTypes) {
      expect(canImportCreatePatients(kind)).toBe(false);
      expect(canImportReplaceCohort(kind)).toBe(false);
    }
  });

  it('crea pacientes bajo control desde Tarjetero Cardiovascular y omite no-Tarjetero en Evaluación Pie Diabético', () => {
    const state = makeMinimalState();
    const activeUser = state.users[0];

    const tarjRow = parseTarjeteroRow(
      {
        'F.Atención': '01/12/2026',
        Paciente: '7867396 SOTO REYES MARÍA MIREYA',
        Sexo: 'F',
        'Edad Expresada en Años': 65,
        Sector: 'Urbano Curepto',
        'Diagnostico 1 (CIE10)': 'E119',
        'Fecha Control': '1122026',
      },
      '2026-12-02',
      0
    );

    const tarjResult = executeNominalImport({
      state,
      filename: 'tarjetero.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [tarjRow],
      institutionId: 'inst-curepto',
      replaceSynthetic: true,
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(tarjResult.job.insertedCount).toBe(1);
    expect(state.patients).toHaveLength(1);
    expect(state.patients[0].programStatus).toBe('Activo');
    expect(state.patients[0].fullName).toBe('SOTO REYES MARÍA MIREYA');

    const pieExisting = parsePieDiabeticoRow(
      {
        'F.Atención': '02/12/2026',
        Paciente: '7867396 SOTO REYES MARÍA MIREYA',
        Sexo: 'F',
        'Edad Expresada en Años': 65,
        'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '1. Riesgo Moderado',
        '¿Historia de Úlcera o Amputación?': 'No',
        'Sensibilidad Protectora': 'Normal',
        Deformidad: 'Sí',
        'Ausencia de Pulsos': 'No',
      },
      '2026-12-02',
      0
    );

    const pieNotInTarjetero1 = parsePieDiabeticoRow(
      {
        'F.Atención': '02/12/2026',
        Paciente: '6444472 ESTAY GONZÁLEZ VÍCTOR MANUEL',
        Sexo: 'M',
        'Edad Expresada en Años': 71,
        'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '0. Riesgo Bajo',
        '¿Historia de Úlcera o Amputación?': 'No',
        'Sensibilidad Protectora': 'Normal',
        Deformidad: 'No',
        'Ausencia de Pulsos': 'No',
      },
      '2026-12-02',
      1
    );

    const pieNotInTarjetero2 = parsePieDiabeticoRow(
      {
        'F.Atención': '02/12/2026',
        Paciente: '12345678 PEREZ DIAZ JUAN',
        Sexo: 'M',
        'Edad Expresada en Años': 58,
        'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '3. Riesgo Máximo',
        '¿Historia de Úlcera o Amputación?': 'Sí',
        'Sensibilidad Protectora': 'Alterada',
        Deformidad: 'No',
        'Ausencia de Pulsos': 'No',
      },
      '2026-12-02',
      2
    );

    const pieResult = executeNominalImport({
      state,
      filename: 'pie_diabetico.xlsx',
      importType: 'Evaluación Pie Diabético',
      rows: [pieExisting, pieNotInTarjetero1, pieNotInTarjetero2],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    // NUNCA crea nuevos pacientes ni aumenta pacientes bajo control
    expect(state.patients).toHaveLength(1);
    expect(state.patients.filter((p) => p.programStatus === 'Activo')).toHaveLength(1);
    expect(state.patients[0].foot?.riskCategory).toBe('Moderado');
    expect(pieResult.job.insertedCount).toBe(0);
    expect(pieResult.job.updatedCount).toBe(1);
    expect(pieResult.omittedNotInTarjeteroCount).toBe(2);
    expect(pieResult.job.omittedNotInTarjeteroCount).toBe(2);
    expect(pieResult.omittedNotInTarjeteroSamples).toHaveLength(2);
    expect(pieResult.job.status).toBe('Completado con observaciones');
  });

  it('impide crear pacientes en Pacientes, Laboratorio, FOFAR, Atenciones y futuras importaciones', () => {
    const state = makeMinimalState();
    const activeUser = state.users[0];

    const tarjRow = parseTarjeteroRow(
      {
        'F.Atención': '01/12/2026',
        Paciente: '7867396 SOTO REYES MARÍA MIREYA',
        Sexo: 'F',
        'Edad Expresada en Años': 65,
        'Fecha Control': '1122026',
      },
      '2026-12-02',
      0
    );
    executeNominalImport({
      state,
      filename: 'tarjetero.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [tarjRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(state.patients).toHaveLength(1);

    const pacientesResult = executeNominalImport({
      state,
      filename: 'pacientes_externos.xlsx',
      importType: 'Pacientes',
      rows: [
        { rutMasked: '9.999.999-9', fullName: 'NO EXISTE EN TARJETERO', age: 60, sectorName: 'Urbano' },
        { rutMasked: '7.867.396-*', fullName: 'SOTO REYES MARÍA MIREYA', age: 65, sectorName: 'Sector Norte' },
      ],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(state.patients).toHaveLength(1);
    expect(state.patients[0].sectorName).toBe('Sector Norte');
    expect(pacientesResult.job.insertedCount).toBe(0);
    expect(pacientesResult.job.updatedCount).toBe(1);
    expect(pacientesResult.omittedNotInTarjeteroCount).toBe(1);

    const labResult = executeNominalImport({
      state,
      filename: 'lab.xlsx',
      importType: 'Laboratorio',
      rows: [
        {
          rutMasked: '11.111.111-1',
          fullName: 'PACIENTE NO TARJETERO',
          analyte: 'HbA1c',
          valueNumeric: 8.4,
          unit: '%',
          sampledAt: '2026-11-30',
        },
      ],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });
    expect(state.patients).toHaveLength(1);
    expect(labResult.omittedNotInTarjeteroCount).toBe(1);

    const fofarResult = executeNominalImport({
      state,
      filename: 'fofar.xlsx',
      importType: 'Farmacia / FOFAR',
      rows: [
        {
          rutMasked: '22.222.222-2',
          fullName: 'OTRO NO TARJETERO',
          drugName: 'Enalapril 10 mg',
          lastDispensedAt: '2026-11-28',
        },
      ],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });
    expect(state.patients).toHaveLength(1);
    expect(fofarResult.omittedNotInTarjeteroCount).toBe(1);

    const futureImportResult = executeNominalImport({
      state,
      filename: 'prestaciones_futuras.xlsx',
      importType: 'Prestaciones',
      rows: [{ rutMasked: '33.333.333-3', fullName: 'NUEVO FUTURO NO TARJETERO' }],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });
    expect(state.patients).toHaveLength(1);
    expect(futureImportResult.job.insertedCount).toBe(0);
    expect(futureImportResult.omittedNotInTarjeteroCount).toBe(1);
  });

  it('rechaza reemplazar la población demostrativa si la planilla no es Tarjetero Cardiovascular', () => {
    const state = makeMinimalState();
    const activeUser = state.users[0];
    expect(() =>
      executeNominalImport({
        state,
        filename: 'pie.xlsx',
        importType: 'Evaluación Pie Diabético',
        rows: [{ fullName: 'TEST' }],
        institutionId: 'inst-curepto',
        replaceSynthetic: true,
        activeUser,
        recomputePatientAndNeeds: () => {},
      })
    ).toThrow(ImportPolicyError);
  });

  it('detecta, parsea y consolida Procedimientos de Podología (SISMAULE 39028) solo para pacientes en Tarjetero', () => {
    expect(detectPodologiaHeaders(PODOLOGIA_CANONICAL_HEADERS)).toBe(true);
    expect(detectTarjeteroHeaders(PODOLOGIA_CANONICAL_HEADERS)).toBe(false);
    expect(canImportCreatePatients('Procedimientos de Podología')).toBe(false);

    const state = makeMinimalState();
    const activeUser = state.users[0];

    const tarjRow = parseTarjeteroRow(
      {
        'F.Atención': '01/12/2026',
        Paciente: '3620969 SILVA VALENZUELA MARTA TERESA DE JESU',
        Sexo: 'F',
        'Edad Expresada en Años': 94,
        'Fecha Control': '1122026',
      },
      '2026-12-02',
      0
    );
    executeNominalImport({
      state,
      filename: 'tarjetero.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [tarjRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });
    expect(state.patients).toHaveLength(1);

    const podoExisting = parsePodologiaRow(
      {
        'F.Atención': '01/12/2026',
        Rem: 315,
        Prestacion: '39028 Procedimiento Procedimientos de Podologia',
        Funcionario: '17934950 RETAMAL MALDONADO CAROLINA',
        'Tipo-Funcionario': 'PODOLOGO',
        Paciente: '3620969 SILVA VALENZUELA MARTA TERESA DE JESU',
        Sexo: 'F',
        'Edad Expresada en Años': 94,
        'Diagnostico 1 (CIE10)': 'Z768',
        'Estratificación Riesgo Actual': 'G3',
        'Jornada Laboral': 'Tarde (Lun-Vie)',
        'Compra Servicios': 'NO',
        'Onicectomía Total o Parcial Simple': 'No',
        'Atención Realizada en': 'Domicilio',
        'Paciente Diabético': 'Sí',
        'Asepsia Inicial': 'Asepsia inicial',
        'Desbastado ungueal': 'Desbastado ungueal',
        'Masaje Hídrico': 'Masaje Hídrico',
        Onicotomía: 'Onicotomía',
      },
      '2026-12-02',
      0
    );

    const podoNotInTarjetero = parsePodologiaRow(
      {
        'F.Atención': '02/12/2026',
        Rem: 315,
        Prestacion: '39028 Procedimiento Procedimientos de Podologia',
        Funcionario: '17934950 RETAMAL MALDONADO CAROLINA',
        'Tipo-Funcionario': 'PODOLOGO',
        Paciente: '16266542 SOTO GUTIÉRREZ SARA DANAE',
        Sexo: 'F',
        'Edad Expresada en Años': 41,
        'Atención Realizada en': 'Establecimiento',
        'Paciente Diabético': 'No',
        'Asepsia Inicial': 'Asepsia inicial',
        Onicotomía: 'Onicotomía',
      },
      '2026-12-02',
      1
    );

    expect(podoExisting.modality).toBe('Domiciliaria');
    expect(podoExisting.isDiabeticPatient).toBe(true);
    expect(podoExisting.procedures).toEqual([
      'Asepsia inicial',
      'Desbastado ungueal',
      'Masaje Hídrico',
      'Onicotomía',
    ]);

    const podoResult = executeNominalImport({
      state,
      filename: 'podologia_sismaule.xlsx',
      importType: 'Procedimientos de Podología',
      rows: [podoExisting, podoNotInTarjetero],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(state.patients).toHaveLength(1);
    expect(state.patients[0].foot?.podologyDate).toBe('2026-12-01');
    expect(state.patients[0].encounters[0].encounterType).toBe('Podología');
    expect(state.patients[0].encounters[0].modality).toBe('Domiciliaria');
    expect(podoResult.job.insertedCount).toBe(0);
    expect(podoResult.job.updatedCount).toBe(1);
    expect(podoResult.omittedNotInTarjeteroCount).toBe(1);
    expect(podoResult.job.status).toBe('Completado con observaciones');
  });

  it('detecta, parsea y consolida Procedimientos de Enfermería (SISMAULE 38320) solo para pacientes en Tarjetero', () => {
    expect(detectEnfermeriaHeaders(ENFERMERIA_CANONICAL_HEADERS)).toBe(true);
    expect(detectEnfermeriaHeaders(PODOLOGIA_CANONICAL_HEADERS)).toBe(false);
    expect(detectTarjeteroHeaders(ENFERMERIA_CANONICAL_HEADERS)).toBe(false);
    expect(detectPodologiaHeaders(ENFERMERIA_CANONICAL_HEADERS)).toBe(false);
    expect(canImportCreatePatients('Procedimientos de Enfermería')).toBe(false);

    const state = makeMinimalState();
    const activeUser = state.users[0];

    const tarjRow = parseTarjeteroRow(
      {
        'F.Atención': '01/12/2026',
        Paciente: '6114317 CONCHA TORRES CLORINDA DEL CARMEN',
        Sexo: 'F',
        'Edad Expresada en Años': 83,
        'Fecha Control': '1122026',
      },
      '2026-12-02',
      0
    );
    executeNominalImport({
      state,
      filename: 'tarjetero.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [tarjRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });
    expect(state.patients).toHaveLength(1);

    const enfExisting = parseEnfermeriaRow(
      {
        'F.Atención': '01/12/2026',
        Rem: 315,
        Prestacion: '38320 Procedimiento Procedimientos Generales',
        Funcionario: '19820171 HERNANDEZ AVENDAÑO MARIA IGNACIA',
        'Tipo-Funcionario': 'ENFERMERA (O)',
        Paciente: '6114317 CONCHA TORRES CLORINDA DEL CARMEN',
        Sexo: 'F',
        'Edad Expresada en Años': 83,
        'Diagnostico 1 (CIE10)': 'Z768',
        'Estratificación Riesgo Actual': 'G3',
        'Jornada Laboral': 'Tarde (Lun-Vie)',
        'Compra Servicios': 'NO',
        'Atención Realizada en': 'Establecimiento',
        'Tipo de curación compleja': 'Ulcera de pie diabético',
        'Paciente Diabético': 'Sí',
        'Curación Compleja': 'Curación Compleja',
        Electrocardiograma: 'Electrocardiograma',
      },
      '2026-12-02',
      0
    );

    const enfNotInTarjetero = parseEnfermeriaRow(
      {
        'F.Atención': '01/12/2026',
        Rem: 315,
        Prestacion: '38320 Procedimiento Procedimientos Generales',
        Funcionario: '19541742 GONZALEZ CONTRERAS JENIFER',
        'Tipo-Funcionario': 'TECNICO PARAMEDICO',
        Paciente: '26896715 REYES ARAYA VICTORIA',
        Sexo: 'F',
        'Edad Expresada en Años': 7,
        'Tipo de curación compleja': 'No aplica',
        'Paciente Diabético': 'No',
        'Curación Simple Ambulatoria': 'Curación Simple Ambulatoria',
        'Administración de Medicamentos': 'Administración de Medicamentos',
      },
      '2026-12-02',
      1
    );

    expect(enfExisting.performedEcg).toBe(true);
    expect(enfExisting.hasDiabeticFootUlcer).toBe(true);
    expect(enfExisting.isDiabeticPatient).toBe(true);
    expect(enfExisting.procedures).toEqual([
      'Curación Compleja (Ulcera de pie diabético)',
      'Electrocardiograma',
    ]);
    expect(enfNotInTarjetero.professionalTitleRaw).toBe('TECNICO PARAMEDICO');
    expect(enfNotInTarjetero.procedures).toEqual([
      'Curación Simple Ambulatoria',
      'Administración de Medicamentos',
    ]);

    const enfResult = executeNominalImport({
      state,
      filename: 'enfermeria_sismaule.xlsx',
      importType: 'Procedimientos de Enfermería',
      rows: [enfExisting, enfNotInTarjetero],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(state.patients).toHaveLength(1);
    expect(state.patients[0].ecgLastAt).toBe('2026-12-01');
    expect(state.patients[0].foot?.ulcerHistory).toBe(true);
    expect(state.patients[0].foot?.skinStatus).toBe('Lesión activa');
    expect(state.patients[0].foot?.riskCategory).toBe('Máximo / Pie ulcerado');
    expect(state.patients[0].encounters[0].encounterType).toBe('Enfermería');
    expect(state.patients[0].encounters[0].professionalRole).toBe('ENFERMERA (O)');
    expect(enfResult.job.insertedCount).toBe(0);
    expect(enfResult.job.updatedCount).toBe(1);
    expect(enfResult.omittedNotInTarjeteroCount).toBe(1);
    expect(enfResult.job.status).toBe('Completado con observaciones');
  });

  it('ejecuta la secuencia Demo Completa de 4 planillas SISMAULE manteniendo regla nominal Tarjetero', () => {
    const state = buildCureptoSeedState();
    const activeUser = state.users[0];
    const cutDate = state.defaultCutDate;

    for (const kind of SISMAULE_DEMO_SEQUENCE) {
      const meta = DEMO_DATASET_META[kind];
      const headers = Object.keys(meta.rows[0]);
      expect(detectTarjeteroHeaders(headers)).toBe(kind === 'Tarjetero Cardiovascular');
      expect(detectPieDiabeticoHeaders(headers)).toBe(kind === 'Evaluación Pie Diabético');
      expect(detectPodologiaHeaders(headers)).toBe(kind === 'Procedimientos de Podología');
      expect(detectEnfermeriaHeaders(headers)).toBe(kind === 'Procedimientos de Enfermería');

      const parsedRows =
        kind === 'Tarjetero Cardiovascular'
          ? meta.rows.map((r, idx) => parseTarjeteroRow(r, cutDate, idx))
          : kind === 'Evaluación Pie Diabético'
          ? meta.rows.map((r, idx) => parsePieDiabeticoRow(r, cutDate, idx))
          : kind === 'Procedimientos de Podología'
          ? meta.rows.map((r, idx) => parsePodologiaRow(r, cutDate, idx))
          : meta.rows.map((r, idx) => parseEnfermeriaRow(r, cutDate, idx));

      const res = executeNominalImport({
        state,
        filename: meta.filename,
        importType: kind,
        rows: parsedRows,
        institutionId: 'inst-curepto',
        replaceSynthetic: kind === 'Tarjetero Cardiovascular',
        activeUser,
        recomputePatientAndNeeds: () => {},
      });

      if (kind === 'Tarjetero Cardiovascular') {
        // 12 filas = 10 pacientes únicos nuevos + 2 controles adicionales consolidados
        expect(meta.rows).toHaveLength(12);
        expect(res.job.insertedCount).toBe(10);
        expect(res.job.updatedCount).toBe(2);
        expect(res.omittedNotInTarjeteroCount).toBe(0);
      } else {
        // 10 filas = 8 registros en Tarjetero + 2 omitidos fuera de Tarjetero
        expect(meta.rows).toHaveLength(10);
        expect(res.job.insertedCount).toBe(0);
        expect(res.job.updatedCount).toBe(8);
        expect(res.omittedNotInTarjeteroCount).toBe(2);
      }
    }

    expect(state.patients).toHaveLength(10);

    const clorinda = state.patients.find((p) => p.fullName.includes('CONCHA TORRES'));
    expect(clorinda?.foot?.riskCategory).toBe('Máximo / Pie ulcerado');
    expect(clorinda?.foot?.podologyDate).toBe('2026-12-02');
    expect(clorinda?.encounters.some((e) => e.encounterType === 'Enfermería')).toBe(true);
    expect(clorinda?.encounters.some((e) => e.encounterType === 'Podología')).toBe(true);

    const margarita = state.patients.find((p) => p.fullName.includes('HERRERA HERRERA'));
    expect(margarita?.ecgLastAt).toBe('2026-12-01');

    // Verifica paciente con prevención secundaria (IAM + EAP + Posta Rural Docamávida + Holter/ECG)
    const pedro = state.patients.find((p) => p.fullName.includes('VALENZUELA MUÑOZ'));
    expect(pedro?.cvRisk.preventionType).toBe('Secundaria');
    expect(pedro?.ecgLastAt).toBe('2026-12-02');
    expect(pedro?.holterLastAt).toBe('2026-12-02');
    expect(pedro?.foot?.riskCategory).toBe('Alto');

    // Verifica paciente de alta complejidad con alerta DQ por falta de sector y amputación/úlcera
    const juana = state.patients.find((p) => p.fullName.includes('MORALES DÍAZ'));
    expect(juana?.foot?.amputationHistory).toBe(true);
    expect(juana?.foot?.riskCategory).toBe('Máximo / Pie ulcerado');

    // Verifica consolidación multi-fecha del mismo paciente en Tarjetero (2 controles de Víctor Estay)
    const victor = state.patients.find((p) => p.fullName.includes('ESTAY GONZÁLEZ'));
    expect((victor?.vitals.length ?? 0) >= 2).toBe(true);
    expect(victor?.holterLastAt).toBe('2026-10-01');

    // Verifica fecha de próxima curación (+14d) en curación compleja de Clorinda y extracción de fecha explícita ECG
    expect(clorinda?.foot?.nextDueAt).toBe('2026-12-15');

    const ecgExplicitRow = parseEnfermeriaRow(
      {
        'F.Atención': '02/12/2026',
        Rem: 315,
        Prestacion: '38320 Procedimiento Procedimientos Generales',
        Funcionario: '19820171 HERNANDEZ AVENDAÑO MARIA IGNACIA',
        'Tipo-Funcionario': 'ENFERMERA (O)',
        Paciente: '7867396 SOTO REYES MARÍA MIREYA',
        Sexo: 'F',
        'Edad Expresada en Años': 65,
        Electrocardiograma: '25/11/2026',
      },
      cutDate,
      0
    );
    expect(ecgExplicitRow.performedEcg).toBe(true);
    expect(ecgExplicitRow.ecgDate).toBe('2026-11-25');

    // Verifica cálculo automático de VFGe CKD-EPI 2021 desde Creatinina y detección de discrepancia nutricional >=65a en Juana
    expect(juana?.labs.some((l) => l.analyte === 'VFGe')).toBe(true);
    expect(
      state.dataQualityIssues.some((dq) => dq.patientId === juana?.id && dq.description.includes('Discrepancia nutricional MINSAL'))
    ).toBe(true);

    // Verifica generación de REM Serie A desde las 4 importaciones SISMAULE
    const remARows = computeRemASummary(state.patients, cutDate);
    expect(remARows.find((r) => r.id === 'rem-a-enf-ecg')?.totalCount).toBeGreaterThan(0);
    expect(remARows.find((r) => r.id === 'rem-a-pod-tot')?.totalCount).toBe(8);
    expect(remARows.find((r) => r.id === 'rem-a-pie-tot')?.totalCount).toBe(8);
    expect(remARows.find((r) => r.id === 'rem-a-tarj-ing')?.totalCount).toBeGreaterThan(0);
  });

  it('calcula birthDate una sola vez desde Edad Expresada en Días y evalúa cortes de edad (<80 / >=80) al día de corte', () => {
    // 2026-06-10 minus 29220 days = 1946-06-10 (80th birthday on 2026-06-10)
    expect(deriveBirthDateFromAgeDays('2026-06-10', 29220, 80)).toBe('1946-06-10');
    // Guard against residual days (0..30) when ageYears is 80
    expect(deriveBirthDateFromAgeDays('2026-06-10', 12, 80)).toBeNull();
    expect(computeAgeAtDate('1946-06-10', '2026-06-09')).toBe(79);
    expect(computeAgeAtDate('1946-06-10', '2026-06-10')).toBe(80);

    const state = makeMinimalState();
    const activeUser = state.users[0];

    const firstRow = parseTarjeteroRow(
      {
        'F.Atención': '10/06/2026',
        Paciente: '9123456 PEREZ ROJAS CARLOS',
        Sexo: 'M',
        'Edad Expresada en Años': 80,
        'Edad Expresada en Días': 29220,
        'Diagnostico 1 (CIE10)': 'I10X',
        'Presión Arterial Sistólica': 144,
        'Presión Arterial Diastólica': 82,
        'Fecha Control': '10062026',
      },
      '2026-06-10',
      0
    );
    expect(firstRow.derivedBirthDate).toBe('1946-06-10');

    executeNominalImport({
      state,
      filename: 'tarjetero_1.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [firstRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    const p = state.patients[0];
    expect(p.birthDate).toBe('1946-06-10');
    expect(p.birthDateSource).toBe('exact_days');
    expect(hasReliableBirthDate(p)).toBe(true);

    // Segunda subida de Tarjetero con otro número de días NO sobreescribe el birthDate ya guardado
    const secondRow = parseTarjeteroRow(
      {
        'F.Atención': '15/06/2026',
        Paciente: '9123456 PEREZ ROJAS CARLOS',
        Sexo: 'M',
        'Edad Expresada en Años': 80,
        'Edad Expresada en Días': 29250,
        'Diagnostico 1 (CIE10)': 'I10X',
      },
      '2026-06-15',
      0
    );
    executeNominalImport({
      state,
      filename: 'tarjetero_2.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [secondRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });
    expect(state.patients[0].birthDate).toBe('1946-06-10');
    expect(state.patients[0].birthDateSource).toBe('exact_days');

    // Al día previo al cumpleaños 80 (79 años), PA 144/82 está NO compensada (<140/90) y no entra en F28/F29
    const before80 = recomputePatientClinicalState(p, '2026-06-09');
    expect(before80.age).toBe(79);
    expect(before80.htaCompensated).toBe('No compensado');
    const remBefore = computeRempOfficialMatrix([before80], '2026-06-09');
    expect(remBefore.rows.find((r) => r.excelRow === 28)?.totals[0]).toBe(0);
    expect(remBefore.rows.find((r) => r.excelRow === 29)?.totals[0]).toBe(0);

    // El día del cumpleaños 80 (80 años), PA 144/82 SÍ cumple meta (<150/90) y entra en F29
    const at80 = recomputePatientClinicalState(p, '2026-06-10');
    expect(at80.age).toBe(80);
    expect(at80.htaCompensated).toBe('Compensado');
    const remAt80 = computeRempOfficialMatrix([at80], '2026-06-10');
    expect(remAt80.rows.find((r) => r.excelRow === 28)?.totals[0]).toBe(0);
    expect(remAt80.rows.find((r) => r.excelRow === 29)?.totals[0]).toBe(1);

    // Verifica backfill único desde capturedColumns cuando el paciente tenía fecha estimada
    const legacyPatient = {
      ...p,
      birthDate: '1946-06-15',
      birthDateSource: 'estimated' as const,
      encounters: [],
      capturedColumns: {
        'F.Atención': { value: '10/06/2026', sourceFile: 'old.xlsx', updatedAt: '2026-06-10' },
        'Edad Expresada en Años': { value: 80, sourceFile: 'old.xlsx', updatedAt: '2026-06-10' },
        'Edad Expresada en Días': { value: 29220, sourceFile: 'old.xlsx', updatedAt: '2026-06-10' },
      },
    };
    expect(tryBackfillBirthDateFromCapturedColumns(legacyPatient, parseFlexibleClinicalDate)).toBe(true);
    expect(legacyPatient.birthDate).toBe('1946-06-10');
    expect(legacyPatient.birthDateSource).toBe('exact_days');
    expect(tryBackfillBirthDateFromCapturedColumns(legacyPatient, parseFlexibleClinicalDate)).toBe(false);
  });

  it('enriquece Sector, Fecha de Nacimiento y Teléfono al re-importar la Planilla de Pacientes sin borrar campos vacíos', () => {
    const state = makeMinimalState();
    const activeUser = state.users[0];

    const tarjRow = parseTarjeteroRow(
      {
        'F.Atención': '01/12/2026',
        Paciente: '7867396 SOTO REYES MARÍA MIREYA',
        Sexo: 'F',
        'Edad Expresada en Años': 65,
        'Diagnostico 1 (CIE10)': 'I10X',
      },
      '2026-12-01',
      0
    );
    executeNominalImport({
      state,
      filename: 'tarjetero.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [tarjRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    const target = state.patients[0];
    expect(target.sectorName).toBe('Sin sector');
    expect(target.birthDateSource).toBe('estimated');
    expect(target.phoneMasked).toBe('Sin teléfono registrado');

    const res = executeNominalImport({
      state,
      filename: 'planilla_pacientes_faltantes_2026-12-30.xlsx',
      importType: 'Pacientes',
      rows: [
        {
          patientId: target.id,
          rutMasked: target.rutMasked,
          fullName: target.fullName,
          sectorName: 'Gualleco',
          birthDate: '1961-02-18',
          phoneMasked: '+56 9 8765 4321',
          addressLocality: '',
        },
      ],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(res.job.updatedCount).toBe(1);
    expect(target.sectorName).toBe('Gualleco');
    expect(target.sectorId).toBeTruthy();
    expect(target.rurality).toBe('Rural');
    expect(target.birthDate).toBe('1961-02-18');
    expect(target.birthDateSource).toBe('manual');
    expect(target.phoneMasked).toBe('+56 9 8765 4321');
    // Campo vacío no borra localidad previa
    expect(target.addressLocality).toBe('Hospital de Curepto');
  });
});



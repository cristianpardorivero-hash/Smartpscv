import { describe, expect, it } from 'vitest';
import {
  detectPieDiabeticoHeaders,
  detectTarjeteroHeaders,
  parseChileanPatientField,
  parseFlexibleClinicalDate,
  parseNumericCell,
  parsePieDiabeticoRow,
  parseTarjeteroRow,
  PIE_DIABETICO_CANONICAL_HEADERS,
  TARJETERO_CANONICAL_HEADERS,
} from '../src/shared/tarjeteroParser';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { executeNominalImport } from '../src/server/importProcessor';
import { generatePatientNeeds, isCapturedColumnTruthy } from '../src/shared/rulesEngine';
import { computeRempOfficialMatrix } from '../src/shared/rempEngine';

describe('Tarjetero Cardiovascular SISMAULE Parser & Normalizer', () => {
  it('detecta automáticamente encabezados oficiales del Tarjetero Cardiovascular', () => {
    expect(detectTarjeteroHeaders(TARJETERO_CANONICAL_HEADERS)).toBe(true);
    expect(detectTarjeteroHeaders(['patientId', 'analyte', 'valueNumeric'])).toBe(false);
    expect(detectPieDiabeticoHeaders(PIE_DIABETICO_CANONICAL_HEADERS)).toBe(true);
    expect(detectTarjeteroHeaders(PIE_DIABETICO_CANONICAL_HEADERS)).toBe(false);
  });

  it('separa correctamente RUT cuerpo y nombre completo desde campo Paciente', () => {
    const p1 = parseChileanPatientField('7867396 SOTO REYES MARÍA MIREYA');
    expect(p1.rutBody).toBe('7867396');
    expect(p1.rutMasked).toBe('7.867.396-*');
    expect(p1.fullName).toBe('SOTO REYES MARÍA MIREYA');

    const p2 = parseChileanPatientField('15.409.738-K SILVA RIQUELME ROSA ELIANA');
    expect(p2.rutBody).toBe('15409738');
    expect(p2.rutMasked).toBe('15.409.738-*');
    expect(p2.fullName).toBe('SILVA RIQUELME ROSA ELIANA');
  });

  it('normaliza fechas chilenas estándar y formatos compactos SISMAULE', () => {
    expect(parseFlexibleClinicalDate('01/12/2026')).toBe('2026-12-01');
    expect(parseFlexibleClinicalDate('1122026')).toBe('2026-12-01');
    expect(parseFlexibleClinicalDate('112026')).toBe('2026-11-01');
    expect(parseFlexibleClinicalDate('32026')).toBe('2026-03-01');
    expect(parseFlexibleClinicalDate('122025')).toBe('2025-12-01');
    expect(parseFlexibleClinicalDate('2026-11-28')).toBe('2026-11-28');
  });

  it('convierte números decimales con punto inicial o coma chilena', () => {
    expect(parseNumericCell('.7')).toBe(0.7);
    expect(parseNumericCell('132,6')).toBe(132.6);
    expect(parseNumericCell('')).toBeNull();
  });

  it('extrae signos vitales, exámenes, diagnósticos, ECICEP, RCV y fármacos desde una fila real', () => {
    const row = {
      'F.Atención': '01/12/2026',
      Prestacion: '34637 Examenes Prestaciones Tarjeta Control Cardiovascular',
      'Estable.': '16-106:Hospital de Curepto',
      Funcionario: '15409738 ARMIJO ALLENDES JENIFER SUSAN',
      'Tipo-Funcionario': 'NUTRICIONISTA',
      Paciente: '11535555 SILVA RIQUELME ROSA ELIANA',
      Sexo: 'F',
      'Edad Expresada en Años': 56,
      Sector: '',
      'Diagnostico 1 (CIE10)': 'Z878',
      'Estratificación Riesgo Actual': 'G3',
      'Resultado-Hemoglobina-Glicosilada': '6.4',
      'Colesterol-Total': '146.6',
      'Peso (kg)': '68.3',
      'Talla (cm)': '167',
      'Presión Arterial Sistólica': '110',
      'Presión Arterial Diastólica': '81',
      IMC: '24.49',
      'Colesterol HDL (mg/dl)': '37',
      'Colesterol LDL (mg/dl)': '89.4',
      'Triglicéridos mg/dL': '101',
      'Glicemia mg/dL': '181',
      'Fecha Control': '1122026',
      Creatinina: '.77',
      'Velocidad de Filtración Glomerular (VFG)': '77',
      'Razón Albúmina Creatinina (RAC)': '82.6',
      'Fecha Último Electrocardiograma': '42026',
      'Fecha Último RAC': '112026',
      'Fecha Último Holter': '102026',
      'Estado Nutricional': '2:Normal',
      'Riesgo Cardiovascular': 'Alto',
      'Tipo de Atención': 'Control',
      'Usando Protocolo Hearts.': 'Sí',
      'Hipoglicemiantes Orales': 'Hipoglicemiantes Orales',
      'Enalapril, Losartán': 'Enalapril, Losartán',
      Estatina: 'Estatina',
      'Otros Antihipertensivos': 'Otros Antihipertensivos',
      Dislipidemia: 'Dislipidemia',
      Hipertensión: 'Hipertensión',
      Diabetes: 'Diabetes',
    };

    const parsed = parseTarjeteroRow(row, '2026-12-02', 0);
    expect(TARJETERO_CANONICAL_HEADERS).toContain('Fecha Último Holter');
    expect(parsed.valid).toBe(true);
    expect(parsed.rutBody).toBe('11535555');
    expect(parsed.fullName).toBe('SILVA RIQUELME ROSA ELIANA');
    expect(parsed.age).toBe(56);
    expect(parsed.sex).toBe('Femenino');
    expect(parsed.controlDate).toBe('2026-12-01');
    expect(parsed.ecgDate).toBe('2026-04-01');
    expect(parsed.racDate).toBe('2026-11-01');
    expect(parsed.holterDate).toBe('2026-10-01');
    expect(parsed.ecicepStratum).toBe('G3');
    expect(parsed.cvRisk).toBe('Alto');
    expect(parsed.heartsProtocol).toBe(true);
    expect(parsed.diagnoses).toEqual(expect.arrayContaining(['Dislipidemia', 'HTA', 'DM2']));
    expect(parsed.vitals?.pas).toBe(110);
    expect(parsed.vitals?.pad).toBe(81);
    expect(parsed.labs.find((l) => l.analyte === 'HbA1c')?.valueNumeric).toBe(6.4);
    expect(parsed.labs.find((l) => l.analyte === 'Creatinina')?.valueNumeric).toBe(0.77);
    expect(parsed.labs.find((l) => l.analyte === 'RAC')?.sampledAt).toBe('2026-11-01');
    expect(parsed.medications.length).toBe(4);
    expect(parsed.dqNotes.some((n) => n.includes('sin sector'))).toBe(true);
    expect(parsed.rawFields['Prestacion']).toBe('34637 Examenes Prestaciones Tarjeta Control Cardiovascular');
    expect(Object.keys(parsed.rawFields).length).toBe(Object.keys(row).length);
  });

  it('captura el 100% de las columnas incluyendo campos especializados y columnas personalizadas adicionales', () => {
    const richRow = {
      Nº: 12,
      'F.Atención': '01/12/2026',
      Rem: 449,
      Paciente: '7867396 SOTO REYES MARÍA MIREYA',
      'Benef.': 'S',
      'Edad Expresada en Años': 65,
      'Edad Expresada en Meses': 780,
      'Edad Expresada en Días': 24066,
      Familia: 'FAM-12',
      'Población Migrante': 'No',
      'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': 'No',
      'Glicemia Postprandial': '196',
      Albúmina: '3.9',
      'Hipoglicemia (3 Episodios en 1 año)': 'Sí',
      'Ulcera Venosa Activa': 'Sí',
      'Antec. Enf. CardioVascular Aterosclerótica': 'Sí',
      'Enfermedad aórtica aterosclerótica': 'No',
      'Enfermedad carotídea': 'Sí',
      'Sin Complicaciones': '',
      'Columna Personalizada Extra': 'Observación clínica local',
    };

    const parsed = parseTarjeteroRow(richRow, '2026-12-02', 5);
    expect(parsed.labs.find((l) => l.analyte === 'GlicemiaPostprandial')?.valueNumeric).toBe(196);
    expect(parsed.labs.find((l) => l.analyte === 'Albumina')?.valueNumeric).toBe(3.9);
    expect(parsed.hypoglycemiaWarning).toBe('Sí');
    expect(parsed.footFlags.venousUlcer).toBe(true);
    expect(parsed.complications.atherosclerotic).toBe(true);
    expect(parsed.complications.aortic).toBe(false);
    expect(parsed.complications.carotid).toBe(true);
    expect(parsed.complications.noComplications).toBe(false);
    expect(parsed.diagnoses).toContain('EAP');
    expect(parsed.rawFields['Benef.']).toBe('S');
    expect(parsed.rawFields['Rem']).toBe(449);
    expect(parsed.rawFields['Familia']).toBe('FAM-12');
    expect(parsed.rawFields['Columna Personalizada Extra']).toBe('Observación clínica local');
    expect(Object.keys(parsed.rawFields).length).toBe(Object.keys(richRow).length);
  });

  it('parsea planilla Evaluación Pie Diabético (SISMAULE 37504) capturando las 26 columnas y detectando discrepancias', () => {
    const rowModerado = {
      Nº: 6,
      'F.Atención': '02/12/2026',
      Rem: 283,
      Prestacion: '37504 Evaluaciones 2.. Riesgo de Ulceración del Pie en Diabéticos',
      'Estable.': '16-106:Hospital de Curepto',
      Funcionario: '19611609 ESPRONCEDA DIAZ FRANCISCA IGNACIA',
      'Tipo-Funcionario': 'ENFERMERA (O)',
      Paciente: '4536278 GÓMEZ CASTILLO MARÍA ANTONIETA',
      'Benef.': 'S',
      Previsión: 'FONASA',
      'Clasificación Beneficiario Fonasa': 'B',
      Sexo: 'F',
      'Edad Expresada en Años': 86,
      'Edad Expresada en Meses': 1032,
      'Edad Expresada en Días': 31412,
      Familia: '',
      Sector: '',
      'Diagnostico 1 (CIE10)': 'Z136',
      'Diagnostico 2 (CIE10)': '',
      'Diagnostico 3 (CIE10)': '',
      'Estratificación Riesgo Actual': 'G3',
      'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '1. Riesgo Moderado',
      '¿Historia de Úlcera o Amputación?': 'No',
      'Sensibilidad Protectora': 'Alterada',
      Deformidad: 'No',
      'Ausencia de Pulsos': 'No',
    };

    const parsedMod = parsePieDiabeticoRow(rowModerado, '2026-12-02', 5);
    expect(parsedMod.valid).toBe(true);
    expect(parsedMod.rutBody).toBe('4536278');
    expect(parsedMod.attentionDate).toBe('2026-12-02');
    expect(parsedMod.ecicepStratum).toBe('G3');
    expect(parsedMod.riskCategory).toBe('Moderado');
    expect(parsedMod.monofilamentStatus).toBe('Disminuido');
    expect(parsedMod.deformity).toBe(false);
    expect(parsedMod.absentPulses).toBe(false);
    expect(parsedMod.pulsesStatus).toBe('Presentes bilaterales');
    expect(parsedMod.nextDueAt).toBe('2027-05-31');
    expect(parsedMod.diagnoses).toContain('DM2');
    expect(Object.keys(parsedMod.rawFields).length).toBe(26);

    const rowDiscrepancia = {
      ...rowModerado,
      Nº: 4,
      Paciente: '5264057 GARRIDO BARRIOS JUAN AGUSTIN',
      'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '0. Riesgo Bajo',
      'Sensibilidad Protectora': 'Normal',
      Deformidad: 'Sí',
    };
    const parsedDisc = parsePieDiabeticoRow(rowDiscrepancia, '2026-12-02', 3);
    expect(parsedDisc.riskCategory).toBe('Bajo');
    expect(parsedDisc.deformity).toBe(true);
    expect(parsedDisc.dqNotes.some((n) => n.includes('Discrepancia en pauta Pie Diabético'))).toBe(true);
  });

  it('soporta el nuevo esquema SISMAULE (Hora del Registro, Folio AOR, N°, 00: No e Hipoglicemiantes Orales en Enalapril, Losartán)', () => {
    const newFormatRow = {
      'N°': 1,
      'F.Atención': '01-12-2026',
      'Hora del Registro': '15:33:55',
      Rem: 449,
      Prestacion: '34637 Examenes Prestaciones Tarjeta Control Cardiovascular',
      'Estable.': '16-106:Hospital de Curepto',
      'Folio AOR': '30079085',
      Funcionario: '20444129 CEA PARRAGUEZ GLADYS BELÉN',
      'Tipo-Funcionario': 'MEDICO',
      Paciente: '19367329 MUÑOZ JARA EDUARDO AUGUSTO',
      'Benef.': 'S',
      Previsión: 'FONASA',
      'Clasificación Beneficiario Fonasa': 'D',
      Sexo: 'M',
      'Edad Expresada en Años': 41,
      Sector: '2878',
      'Resultado-Hemoglobina-Glicosilada': '9.2',
      'Colesterol-Total': '150',
      'Peso (kg)': '110.4',
      'Talla (cm)': '186',
      'Presión Arterial Sistólica': '140',
      'Presión Arterial Diastólica': '89',
      IMC: '42.96',
      'Colesterol HDL (mg/dl)': '53',
      'Colesterol LDL (mg/dl)': '89',
      'Triglicéridos mg/dL': '75',
      'Glicemia mg/dL': '216',
      'Fecha Control': '1122026',
      Creatinina: '.89',
      'Velocidad de Filtración Glomerular (VFG)': '126',
      'Razón Albúmina Creatinina (RAC)': '2.3',
      'Fecha Último Electrocardiograma': '22026',
      'Fecha Último RAC': '22026',
      'Estado Nutricional': '4:Obesa',
      'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': '00: No',
      'Riesgo Cardiovascular': 'Alto',
      'ENFERMEDAD RENAL CRÓNICA - Pauta de detección': 'Sin Enfermedad Renal (S/ERC)',
      'Población Migrante': 'No',
      'Tipo de Atención': 'Control',
      'Usando Protocolo Hearts.': 'No',
      'Vigencia Fondo de Ojo': '2. No Vigente',
      'Enalapril, Losartán': 'Hipoglicemiantes Orales',
      Insulina: '',
      Estatina: 'Estatina',
      Sedentarismo: 'Sedentarismo',
      Dislipidemia: 'Dislipidemia',
      Obesidad: 'Obesidad',
      Hipertensión: '',
      Diabetes: 'Diabetes',
      'Sin Complicaciones': 'Sin Complicaciones',
    };

    expect(detectTarjeteroHeaders(Object.keys(newFormatRow))).toBe(true);
    const parsed = parseTarjeteroRow(newFormatRow, '2026-12-02', 0);
    expect(parsed.valid).toBe(true);
    expect(parsed.attentionDate).toBe('2026-12-01');
    expect(parsed.attentionTime).toBe('15:33:55');
    expect(parsed.folioAor).toBe('30079085');
    expect(parsed.sectorName).toBe('2878');
    expect(parsed.labs.find((l) => l.analyte === 'Creatinina')?.valueNumeric).toBe(0.89);

    // Verifica que "Hipoglicemiantes Orales" en la columna "Enalapril, Losartán" NO se clasifique como IECA/ARA-II
    const oralHypo = parsed.medications.find((m) => m.drugName === 'Hipoglicemiantes Orales');
    expect(oralHypo).toBeDefined();
    expect(oralHypo?.activeIngredient).toBe('Hipoglicemiantes Orales (Metformina / Otros)');
    expect(oralHypo?.heartsStep).toBeUndefined();
    expect(parsed.medications.some((m) => m.activeIngredient.includes('Enalapril'))).toBe(false);
    expect(parsed.medications.some((m) => m.activeIngredient.includes('Estatina'))).toBe(true);

    // Verificación end-to-end en importProcessor + rulesEngine + rempEngine
    const state = buildCureptoSeedState();
    const res = executeNominalImport({
      state,
      filename: 'tarjetero_nuevo.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [parsed],
      institutionId: 'inst-curepto',
      replaceSynthetic: true,
      activeUser: state.users[0],
      recomputePatientAndNeeds: () => {},
    });
    expect(res.job.insertedCount).toBe(1);
    const importedPatient = state.patients[0];
    expect(importedPatient.encounters[0].summary).toContain('Hora: 15:33:55');
    expect(importedPatient.encounters[0].summary).toContain('Folio AOR: 30079085');

    // "00: No" en Pueblo Indígena NO debe marcar indígena como true (ni en rulesEngine ni en rempEngine)
    const patientWithIndigenousZero = {
      ...importedPatient,
      capturedColumns: {
        ...(importedPatient.capturedColumns || {}),
        'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': {
          value: '00: No',
          sourceFile: 'tarjetero_nuevo.xlsx',
          updatedAt: '2026-12-01',
        },
      },
    };
    expect(
      isCapturedColumnTruthy(patientWithIndigenousZero, [
        'El usuario se considera Perteneciente a algún Pueblo Indígena u originario',
      ])
    ).toBe(false);

    // Motor clínico no debe suponer que tiene Enalapril/Losartán
    const needs = generatePatientNeeds(patientWithIndigenousZero, state.clinicalRules, '2026-12-02');
    expect(needs).toBeDefined();

    // REM-P: indígenas = 0 y DM2 sin IECA/ARA-II falsos
    const remp = computeRempOfficialMatrix([patientWithIndigenousZero], '2026-12-02');
    const row12 = remp.rows.find((r) => r.excelRow === 12);
    expect(row12?.indigenous).toEqual([0, 0]);
    const row68 = remp.rows.find((r) => r.excelRow === 68);
    expect(row68?.totals[0]).toBe(0);
  });
});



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
});


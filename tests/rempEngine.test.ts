import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  computeRempOfficialMatrix,
  REMP_AGE_RANGES,
  REMP_EQUITY_COLS,
  RempProcedureRecord,
} from '../src/shared/rempEngine';
import {
  buildRempCoordinateXlsxBuffer,
  extractProceduresFromXlsxBase64,
} from '../src/server/excelService';
import { Patient } from '../src/shared/types';

function makePatient(overrides: Partial<Patient>): Patient {
  return {
    id: 'p-1',
    institutionId: 'inst-curepto',
    sectorId: 'sec-1',
    sectorName: 'Sector Urbano',
    externalEhrId: '12345678-9',
    rutMasked: '12.345.678-*',
    fullName: 'Paciente Prueba',
    birthDate: '1960-05-01',
    age: 66,
    sex: 'Masculino',
    rurality: 'Urbano',
    addressLocality: 'Curepto',
    phoneMasked: '+56 9 ****',
    program: 'PSCV',
    programStatus: 'Activo',
    enrolledAt: '2022-01-01',
    responsibleUserId: 'usr-ref',
    responsibleName: 'Dra. Referente',
    lastContactAt: '2026-10-01',
    nextControlAt: '2027-01-01',
    isSynthetic: true,
    diagnoses: [],
    vitals: [],
    labs: [],
    encounters: [],
    cvRisk: {
      id: 'cv-1',
      assessedAt: '2026-10-01',
      recordedRisk: 'Bajo',
      recalculatedRisk: 'Bajo',
      preventionType: 'Primaria',
      ruleVersion: 'v1',
      normativeSource: 'MINSAL',
      factorsConsidered: [],
      missingData: [],
      validationStatus: 'Validado',
      validatedBy: 'Dra. Referente',
    },
    cvRiskHistory: [],
    renal: {
      id: 'ren-1',
      assessedAt: '2026-10-01',
      gStage: 'Sin dato',
      aStage: 'Sin dato',
      confirmationStatus: 'Evaluación incompleta',
      egfrMethod: 'CKD-EPI 2021',
      normativeSource: 'MINSAL',
      persistencyChecked: false,
    },
    foot: null,
    retinal: null,
    medications: [],
    ecicep: {
      id: 'ec-1',
      stratum: 'G1',
      chronicConditionsCount: 1,
      dependencyLevel: 'Autovalente',
      ruralAccessBarriers: 'Ninguna',
      supportNetwork: 'Familiar',
      caseManagerName: 'Enf. Caso',
      assessedAt: '2026-10-01',
      integratedCareActive: false,
      carePlan: null,
    },
    referrals: [],
    ges: [],
    htaCompensated: 'No aplica',
    dm2Compensated: 'No aplica',
    ldlCompensated: 'No aplica',
    multifactorialControlled: false,
    ecgLastAt: null,
    isMissedFollowUp: false,
    daysSinceLastControl: 60,
    ...overrides,
  };
}

describe('REM-P Official Coordinate Matrix Engine (actualizarREMPBatch23 parity)', () => {
  it('computes exact row totals, quinquennial age/sex columns, deduplication (rows 33/34/35), and composite row 96', () => {
    const p1 = makePatient({
      id: 'p-1',
      externalEhrId: '11111111-1',
      age: 67, // 65-69 band (index 10 -> M colIdx 20)
      sex: 'Masculino',
      capturedColumns: {
        'Diagnostico 3 (CIE10)': { value: 'I48 Fibrilación Auricular', sourceFile: 'Tarjetero Cardiovascular', updatedAt: '2026-10-01' },
      },
      diagnoses: [
        { id: 'd1', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2020-01-01', isActive: true, source: 'EHR' },
        { id: 'd2', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2020-01-01', isActive: true, source: 'EHR' },
        { id: 'd3', conditionCode: 'N18', conditionLabel: 'ERC', category: 'ERC', diagnosedAt: '2024-01-01', isActive: true, source: 'EHR' },
      ],
      cvRisk: {
        ...makePatient({}).cvRisk,
        recordedRisk: 'Alto',
        factorsConsidered: ['Tabaquismo'],
      },
      vitals: [
        { id: 'v1', measuredAt: '2026-10-01', pas: 132, pad: 80, method: 'Estándar consulta', weightKg: 82, heightCm: 170, bmi: 28.4, waistCm: 96, source: 'EHR' },
      ],
      labs: [
        { id: 'l1', analyte: 'HbA1c', valueNumeric: 6.5, unit: '%', sampledAt: '2026-09-15', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
        { id: 'l2', analyte: 'LDL', valueNumeric: 64, unit: 'mg/dL', sampledAt: '2026-09-15', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
        { id: 'l3', analyte: 'RAC', valueNumeric: 45, unit: 'mg/g', sampledAt: '2026-09-15', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
        { id: 'l4', analyte: 'VFGe', valueNumeric: 52, unit: 'mL/min', sampledAt: '2026-09-15', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
      ],
      renal: {
        id: 'ren-1',
        assessedAt: '2026-09-15',
        gStage: 'G3a',
        aStage: 'A2',
        confirmationStatus: 'Enfermedad renal confirmada',
        egfrMethod: 'CKD-EPI 2021',
        normativeSource: 'MINSAL',
        persistencyChecked: true,
      },
      medications: [
        { id: 'm1', drugName: 'Ácido Acetilsalicílico 100 mg', activeIngredient: 'Ácido Acetilsalicílico', dose: '100 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2024-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
        { id: 'm2', drugName: 'Atorvastatina 40 mg', activeIngredient: 'Atorvastatina', dose: '40 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2024-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
        { id: 'm3', drugName: 'Losartán 50 mg', activeIngredient: 'Losartán', dose: '50 mg', frequency: 'c/12h', route: 'Oral', startedAt: '2024-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med', heartsStep: 'Paso 1' },
      ],
      ecgLastAt: '2026-08-01',
    });

    // Duplicate record of p1 to verify unique deduplication on rows 33, 34, 35
    const p1Duplicate = { ...p1, id: 'p-1-dup' };

    const p2 = makePatient({
      id: 'p-2',
      externalEhrId: '22222222-2',
      age: 82, // 80+ band (index 13 -> F colIdx 27)
      sex: 'Femenino',
      diagnoses: [
        { id: 'd4', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2018-01-01', isActive: true, source: 'EHR' },
        { id: 'd5', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2018-01-01', isActive: true, source: 'EHR' },
      ],
      vitals: [
        { id: 'v2', measuredAt: '2026-10-15', pas: 168, pad: 92, method: 'Estándar consulta', weightKg: 78, heightCm: 152, bmi: 33.8, waistCm: 102, source: 'EHR' },
      ],
      labs: [
        { id: 'l5', analyte: 'HbA1c', valueNumeric: 7.6, unit: '%', sampledAt: '2026-09-20', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
      ],
    });

    const procedures: RempProcedureRecord[] = [
      {
        tipoCuracionCompleja: 'Ulcera de pie diabético',
        pacienteDiabetico: 'Sí',
        curacionSimpleAmbulatoria: 'Curación simple ambulatoria',
        curacionCompleja: '',
        sexo: 'M',
        edad: 67,
      },
      {
        tipoCuracionCompleja: 'Ulcera de pie diabético',
        pacienteDiabetico: 'Sí',
        curacionSimpleAmbulatoria: '',
        curacionCompleja: 'Curación compleja',
        sexo: 'F',
        edad: 82,
      },
    ];

    const res = computeRempOfficialMatrix([p1, p1Duplicate, p2], '2026-12-03', procedures);
    const byRow = new Map(res.rows.map((r) => [r.excelRow, r]));

    // Row 12: Total active (3 rows passed)
    expect(byRow.get(12)?.totals).toEqual([3, 2, 1]);
    // Row 19: Edad >= 55 + Tabaquismo
    expect(byRow.get(19)?.totals[0]).toBe(2);
    // Row 28: HTA <140/90 & <80a (p1 & dup)
    expect(byRow.get(28)?.totals[0]).toBe(2);
    // Row 31: DM HbA1c <8 & >=80a (p2)
    expect(byRow.get(31)?.totals).toEqual([1, 0, 1]);
    expect(byRow.get(31)?.matrix[27]).toBe(1); // 80+ F = index 13*2+1 = 27
    // Row 32: DM multifactorial (HbA1c<7, PA<140/90, LDL<70)
    expect(byRow.get(32)?.totals[0]).toBe(2);
    // Rows 33, 34, 35 MUST deduplicate p1 & p1Duplicate -> count = 1 unique person!
    expect(byRow.get(33)?.totals).toEqual([1, 1, 0]);
    expect(byRow.get(33)?.matrix[20]).toBe(1); // 65-69 M = index 10*2 = 20
    expect(byRow.get(34)?.totals).toEqual([1, 1, 0]);
    expect(byRow.get(35)?.totals).toEqual([1, 1, 0]);
    // Row 58: DM + ERC G1-G5 + IECA/ARAII
    expect(byRow.get(58)?.totals[0]).toBe(2);
    // Rows 65 & 66 from PROCEDIMIENTOS
    expect(byRow.get(65)?.totals).toEqual([1, 1, 0]);
    expect(byRow.get(66)?.totals).toEqual([1, 0, 1]);
    // Row 78: HTA PA >= 160/100 (p2 has 168/92)
    expect(byRow.get(78)?.totals).toEqual([1, 0, 1]);
    // Row 80: HTA Protocolo HEARTS
    expect(byRow.get(80)?.totals[0]).toBe(2);
    // Row 83: Sobrepeso >=65a (p1 IMC 28.4)
    expect(byRow.get(83)?.totals[0]).toBe(2);
    // Row 85: Obesidad >=65a (p2 IMC 33.8)
    expect(byRow.get(85)?.totals).toEqual([1, 0, 1]);
    // Row 46 ("VARIABLES" header) MUST NOT be overwritten as a data row
    expect(byRow.get(46)).toBeUndefined();
    // Row 67 ("Con ayuda técnica de descarga") is included in official REM P4 structure
    expect(byRow.get(67)?.label).toBe('Con ayuda técnica de descarga');
    // Row 91: ERC Etapa G3a (p1 & dup), Row 95: No evaluado (p2), Row 96: Total = 3
    expect(byRow.get(91)?.totals[0]).toBe(2);
    expect(byRow.get(95)?.totals[0]).toBe(1);
    expect(byRow.get(96)?.totals).toEqual([3, 2, 1]);
  });

  it('builds standalone REMP .xlsx at exact coordinates (rows 12..96, cols C..AG) and injects cleanly into an existing template preserving col B labels and Row 46 header', async () => {
    const p1 = makePatient({
      id: 'p-1',
      age: 62, // 60-64 band -> colM = 24 (X)
      sex: 'Masculino',
      diagnoses: [
        { id: 'd1', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2021-01-01', isActive: true, source: 'EHR' },
      ],
      vitals: [
        { id: 'v1', measuredAt: '2026-10-01', pas: 165, pad: 102, method: 'Estándar consulta', weightKg: 80, heightCm: 170, bmi: 27.7, waistCm: 95, source: 'EHR' },
      ],
    });

    const matrixResult = computeRempOfficialMatrix([p1], '2026-12-03');

    // 1) Standalone coordinate workbook
    const standalone = await buildRempCoordinateXlsxBuffer({
      matrixResult,
      exportedBy: 'Dra. Referente',
      userRole: 'Referente PSCV',
      institutionName: 'Hospital de Curepto',
      operationId: 'op-remp-1',
    });
    expect(standalone.mode).toBe('standalone');

    const wbCheck = new ExcelJS.Workbook();
    await wbCheck.xlsx.load(standalone.buffer as unknown as ArrayBuffer);
    const rempWs = wbCheck.getWorksheet('REMP');
    expect(rempWs).toBeDefined();
    expect(rempWs!.getRow(12).getCell(3).value).toBe(1); // C12 Total = 1
    expect(rempWs!.getRow(12).getCell(4).value).toBe(1); // D12 H = 1
    expect(rempWs!.getRow(12).getCell(5).value).toBe(0); // E12 M = 0
    const band60_64 = REMP_AGE_RANGES.find((b) => b.key === '60_64')!;
    expect(rempWs!.getRow(12).getCell(band60_64.colM).value).toBe(1); // Col 24 (X12) = 1
    expect(rempWs!.getRow(46).getCell(3).value).toBe('Ambos sexos'); // Row 46 header untouched!
    expect(rempWs!.getRow(78).getCell(3).value).toBe(1); // C78 HTA >=160/100 = 1
    expect(rempWs!.getRow(12).getCell(REMP_EQUITY_COLS.indigenousM).value).toBe(0);
    expect(rempWs!.getRow(12).getCell(REMP_EQUITY_COLS.migrantsM).value).toBe(0);
    expect(rempWs!.getRow(12).getCell(REMP_EQUITY_COLS.dmHtaPautaErc).value).toBe(0);
    expect(String(rempWs!.getRow(97).getCell(1).value)).toContain('12 meses');
    expect(wbCheck.getWorksheet('Metadatos_Seguridad')).toBeDefined();

    // 2) Template injection mode with existing REMP + PROCEDIMIENTOS sheets
    const tplWb = new ExcelJS.Workbook();
    const tplRemp = tplWb.addWorksheet('REMP');
    tplRemp.getRow(12).getCell(2).value = 'GLOSA_OFICIAL_DEIS_FILA_12';
    tplRemp.getRow(46).getCell(3).value = 'Ambos sexos';
    tplRemp.getRow(65).getCell(2).value = 'GLOSA_OFICIAL_DEIS_FILA_65';
    const tplProc = tplWb.addWorksheet('PROCEDIMIENTOS');
    tplProc.addRow([
      'Tipo de curación compleja',
      'Paciente Diabético',
      'Curación Simple Ambulatoria',
      'Curación Compleja',
      'Sexo',
      'Edad Expresada en Años',
    ]);
    tplProc.addRow([
      'Ulcera de pie diabético',
      'Sí',
      'Curación simple ambulatoria',
      '',
      'M',
      62,
    ]);
    const tplBuf = Buffer.from(await tplWb.xlsx.writeBuffer());
    const tplBase64 = tplBuf.toString('base64');

    const extractedProcs = await extractProceduresFromXlsxBase64(tplBase64);
    expect(extractedProcs).toHaveLength(1);

    const matrixWithProcs = computeRempOfficialMatrix([p1], '2026-12-03', extractedProcs);
    const injected = await buildRempCoordinateXlsxBuffer({
      matrixResult: matrixWithProcs,
      exportedBy: 'Dra. Referente',
      userRole: 'Referente PSCV',
      institutionName: 'Hospital de Curepto',
      operationId: 'op-remp-2',
      templateBase64: tplBase64,
      templateFilename: 'Mi_REMP_Oficial.xlsx',
    });
    expect(injected.mode).toBe('template_injected');

    const outWb = new ExcelJS.Workbook();
    await outWb.xlsx.load(injected.buffer as unknown as ArrayBuffer);
    const outRemp = outWb.getWorksheet('REMP')!;
    // Preserves official DEIS labels and Row 46 header untouched!
    expect(outRemp.getRow(12).getCell(2).value).toBe('GLOSA_OFICIAL_DEIS_FILA_12');
    expect(outRemp.getRow(46).getCell(3).value).toBe('Ambos sexos');
    expect(outRemp.getRow(65).getCell(2).value).toBe('GLOSA_OFICIAL_DEIS_FILA_65');
    // Injects exact numeric totals & age cells
    expect(outRemp.getRow(12).getCell(3).value).toBe(1);
    expect(outRemp.getRow(65).getCell(3).value).toBe(1);
    expect(outRemp.getRow(65).getCell(band60_64.colM).value).toBe(1);
  });

  it('exige vigencia estricta <=365 días en compensación REM P4 y alerta controles vencidos >365d', () => {
    const expiredPatient = makePatient({
      id: 'p-exp',
      age: 64,
      sex: 'Masculino',
      lastContactAt: '2025-05-01', // > 365 días antes de 2026-12-03
      diagnoses: [
        { id: 'd1', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2020-01-01', isActive: true, source: 'EHR' },
        { id: 'd2', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2020-01-01', isActive: true, source: 'EHR' },
      ],
      cvRisk: { ...makePatient({}).cvRisk, recordedRisk: 'Alto' },
      vitals: [
        { id: 'v-old', measuredAt: '2025-05-01', pas: 126, pad: 76, method: 'Estándar consulta', weightKg: 75, heightCm: 170, bmi: 26, waistCm: 92, source: 'EHR' },
      ],
      labs: [
        { id: 'l-hba-old', analyte: 'HbA1c', valueNumeric: 6.4, unit: '%', sampledAt: '2025-05-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vencido', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
        { id: 'l-ldl-old', analyte: 'LDL', valueNumeric: 62, unit: 'mg/dL', sampledAt: '2025-05-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vencido', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
      ],
    });

    const res = computeRempOfficialMatrix([expiredPatient], '2026-12-03');
    const byRow = new Map(res.rows.map((r) => [r.excelRow, r]));

    expect(byRow.get(12)?.totals[0]).toBe(1); // Sigue bajo control activo
    expect(byRow.get(28)?.totals[0]).toBe(0); // PA >365d no suma compensación HTA
    expect(byRow.get(30)?.totals[0]).toBe(0); // HbA1c >365d no suma compensación DM2
    expect(byRow.get(32)?.totals[0]).toBe(0); // Multifactorial requiere vigencia <=365d
    expect(byRow.get(33)?.totals[0]).toBe(0); // LDL <70 >365d no suma
    expect(res.auditHighlights.expiredControlOver365Count).toBe(1);
    expect(res.warnings.some((w) => w.includes('> 365 días'))).toBe(true);
  });

  it('alimenta automáticamente Filas 65–67 desde Procedimientos de Enfermería (<=365d) cuando no se sube hoja PROCEDIMIENTOS', () => {
    const pFoot = makePatient({
      id: 'p-enf-foot',
      age: 68,
      sex: 'Femenino',
      diagnoses: [
        { id: 'd-dm', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2019-01-01', isActive: true, source: 'EHR' },
      ],
      encounters: [
        {
          id: 'e-simple',
          encounterDate: '2026-10-10',
          encounterType: 'Enfermería',
          professionalRole: 'Enfermería',
          professionalName: 'Enf. APS',
          modality: 'Presencial',
          summary: 'Enfermería (38320): Curación simple ambulatoria en úlcera de pie diabético',
          sourceSystem: 'Procedimientos de Enfermería',
        },
        {
          id: 'e-avanzada',
          encounterDate: '2026-11-05',
          encounterType: 'Enfermería',
          professionalRole: 'Enfermería',
          professionalName: 'Enf. APS',
          modality: 'Presencial',
          summary: 'Enfermería (38320): Curación compleja en úlcera de pie diabético con bota de descarga',
          sourceSystem: 'Procedimientos de Enfermería',
        },
        {
          id: 'e-old',
          encounterDate: '2025-01-10', // >365d -> excluida
          encounterType: 'Enfermería',
          professionalRole: 'Enfermería',
          professionalName: 'Enf. APS',
          modality: 'Presencial',
          summary: 'Enfermería (38320): Curación simple en úlcera de pie diabético antigua',
          sourceSystem: 'Procedimientos de Enfermería',
        },
      ],
    });

    const res = computeRempOfficialMatrix([pFoot], '2026-12-03', []);
    const byRow = new Map(res.rows.map((r) => [r.excelRow, r]));

    expect(byRow.get(65)?.totals).toEqual([1, 0, 1]);
    expect(byRow.get(66)?.totals).toEqual([1, 0, 1]);
    expect(byRow.get(67)?.totals).toEqual([1, 0, 1]);
    expect(res.autoProceduresFromEnfermeriaCount).toBe(3);
    expect(byRow.get(65)?.totalPatients.map((p) => p.id)).toContain('p-enf-foot');
    expect(byRow.get(66)?.totalPatients.map((p) => p.id)).toContain('p-enf-foot');
    expect(byRow.get(67)?.totalPatients.map((p) => p.id)).toContain('p-enf-foot');
  });

  it('cumple reglas Manual REM-P 2026 v1.1 (F22/F34–42, RAC DM2>HTA, F51 24m, F65 dedup, F70/F73b, F82–86, abandono, DM1, equidad y R.1–R.4)', () => {
    // 1. DM2 + HTA + ERC G2 (sin ECV) + Fondo de ojo negativo hace 18 meses + Clopidogrel + Estatina + Tabaquismo
    // -> NO debe entrar en F22, F34, F35 ni F36 (Nefropatía no es Otras ECV)
    // -> RAC vigente entra en F48/F50 (DM2), NO se duplica en F75/F77 (HTA)
    // -> Fondo de ojo negativo <=24m entra en F51
    // -> ERC G2 entra en F70 (G1-G5)
    // -> IMC 29.95 (<65a) entra en F82 (sin brecha decimal 29.9–30.0)
    // -> Migrante + Pueblo Originario => prevalece Migrante (pág. 81)
    const pDmHtaErc = makePatient({
      id: 'p-2026-dm-hta',
      externalEhrId: '30000001-1',
      age: 60,
      sex: 'Masculino',
      capturedColumns: {
        'Población Migrante': { value: 'Sí', sourceFile: 'Tarjetero Cardiovascular', updatedAt: '2026-10-01' },
        'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': { value: 'Sí', sourceFile: 'Tarjetero Cardiovascular', updatedAt: '2026-10-01' },
        'ENFERMEDAD RENAL CRÓNICA - Pauta de detección': { value: 'Etapa G2', sourceFile: 'Tarjetero Cardiovascular', updatedAt: '2026-10-01' },
      },
      diagnoses: [
        { id: 'd1', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2020-01-01', isActive: true, source: 'EHR' },
        { id: 'd2', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2020-01-01', isActive: true, source: 'EHR' },
        { id: 'd3', conditionCode: 'N18', conditionLabel: 'ERC G2', category: 'ERC', diagnosedAt: '2024-01-01', isActive: true, source: 'EHR' },
      ],
      cvRisk: { ...makePatient({}).cvRisk, recordedRisk: 'Alto', factorsConsidered: ['Tabaquismo'] },
      vitals: [
        { id: 'v1', measuredAt: '2026-10-01', pas: 130, pad: 78, method: 'Estándar consulta', weightKg: 86.5, heightCm: 170, bmi: 29.95, waistCm: 98, source: 'EHR' },
      ],
      labs: [
        { id: 'l1', analyte: 'RAC', valueNumeric: 42, unit: 'mg/g', sampledAt: '2026-09-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
        { id: 'l2', analyte: 'VFGe', valueNumeric: 72, unit: 'mL/min', sampledAt: '2026-09-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
      ],
      renal: {
        ...makePatient({}).renal,
        gStage: 'G2',
        aStage: 'A2',
        confirmationStatus: 'Enfermedad renal confirmada',
      },
      retinal: {
        id: 'ret-1',
        status: 'Resultado informado',
        examType: 'Retinografía digital',
        examDate: '2025-06-01', // ~18 meses antes de 2026-12-03, negativo -> vigente <=24m
        result: 'Sin retinopatía diabética (normal)',
        retinopathyGrade: 'Sin retinopatía',
        provider: 'UAPO',
        nextDueAt: '2027-06-01',
        gesStatus: 'En plazo',
      },
      medications: [
        { id: 'm1', drugName: 'Clopidogrel 75 mg', activeIngredient: 'Clopidogrel', dose: '75 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2024-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
        { id: 'm2', drugName: 'Atorvastatina 40 mg', activeIngredient: 'Atorvastatina', dose: '40 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2024-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
      ],
      encounters: [
        // Dos curaciones simples distintas en el mismo paciente -> F65 debe contar 1 persona única
        { id: 'e1', encounterDate: '2026-08-01', encounterType: 'Enfermería', professionalRole: 'Enfermería', professionalName: 'Enf', modality: 'Presencial', summary: 'Curación simple ambulatoria úlcera pie diabético', sourceSystem: 'Procedimientos de Enfermería' },
        { id: 'e2', encounterDate: '2026-09-15', encounterType: 'Enfermería', professionalRole: 'Enfermería', professionalName: 'Enf', modality: 'Presencial', summary: 'Curación simple ambulatoria úlcera pie diabético control', sourceSystem: 'Procedimientos de Enfermería' },
      ],
    });

    // 2. Comorbilidad IAM + ACV + HTA sola (sin DM2) + RAC vigente + Taller actividad física + Pueblo Originario
    // -> Debe contar en AMBOS bloques: F20 y F21, F37/38/39 y F40/41/42
    // -> HTA sola con RAC vigente -> entra en F75 y F77
    // -> Taller actividad física <=12m -> entra en F86
    // -> IMC 31.95 (>=65a) -> entra en F83 (sin brecha decimal 31.9–32.0)
    const pIamAcvHta = makePatient({
      id: 'p-2026-iam-acv',
      externalEhrId: '30000002-2',
      age: 70,
      sex: 'Femenino',
      capturedColumns: {
        'Población Migrante': { value: 'No', sourceFile: 'Tarjetero Cardiovascular', updatedAt: '2026-10-01' },
        'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': { value: 'Sí', sourceFile: 'Tarjetero Cardiovascular', updatedAt: '2026-10-01' },
      },
      diagnoses: [
        { id: 'd4', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2018-01-01', isActive: true, source: 'EHR' },
        { id: 'd5', conditionCode: 'I25.2', conditionLabel: 'IAM antiguo', category: 'IAM', diagnosedAt: '2021-01-01', isActive: true, source: 'EHR' },
        { id: 'd6', conditionCode: 'I69.3', conditionLabel: 'Secuela ACV isquémico', category: 'ACV', diagnosedAt: '2022-01-01', isActive: true, source: 'EHR' },
      ],
      cvRisk: { ...makePatient({}).cvRisk, recordedRisk: 'Alto', factorsConsidered: ['Tabaquismo'] },
      vitals: [
        { id: 'v2', measuredAt: '2026-10-01', pas: 132, pad: 80, method: 'Estándar consulta', weightKg: 77, heightCm: 155, bmi: 31.95, waistCm: 92, source: 'EHR' },
      ],
      labs: [
        { id: 'l3', analyte: 'RAC', valueNumeric: 55, unit: 'mg/g', sampledAt: '2026-09-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Fuera de meta', sourceLab: 'Lab' },
        { id: 'l4', analyte: 'VFGe', valueNumeric: 65, unit: 'mL/min', sampledAt: '2026-09-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
      ],
      medications: [
        { id: 'm3', drugName: 'Aspirina 100 mg', activeIngredient: 'Ácido Acetilsalicílico', dose: '100 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2021-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
        { id: 'm4', drugName: 'Rosuvastatina 20 mg', activeIngredient: 'Rosuvastatina', dose: '20 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2021-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
      ],
      encounters: [
        { id: 'e3', encounterDate: '2026-07-10', encounterType: 'Integral', professionalRole: 'Kinesiología', professionalName: 'Klgo APS', modality: 'Presencial', summary: 'Taller de actividad física Salud Cardiovascular sesión 4', sourceSystem: 'EHR' },
      ],
    });

    // 3. DM2 + Insuficiencia Cardíaca (IC) con IMC vencido (>12m) -> F22, F34/35 (Clopidogrel+Estatina), F73b (row 98), NO F82–85
    const pDmIc = makePatient({
      id: 'p-2026-dm-ic',
      externalEhrId: '30000003-3',
      age: 62,
      sex: 'Masculino',
      diagnoses: [
        { id: 'd7', conditionCode: 'E11', conditionLabel: 'DM2', category: 'DM2', diagnosedAt: '2019-01-01', isActive: true, source: 'EHR' },
        { id: 'd8', conditionCode: 'I50', conditionLabel: 'Insuficiencia Cardíaca', category: 'IC', diagnosedAt: '2023-01-01', isActive: true, source: 'EHR' },
      ],
      cvRisk: { ...makePatient({}).cvRisk, recordedRisk: 'Alto', factorsConsidered: [] },
      vitals: [
        { id: 'v3', measuredAt: '2025-02-01', pas: 128, pad: 76, method: 'Estándar consulta', weightKg: 95, heightCm: 170, bmi: 32.9, waistCm: 105, source: 'EHR' }, // >12m -> IMC vencido
      ],
      medications: [
        { id: 'm5', drugName: 'Clopidogrel 75 mg', activeIngredient: 'Clopidogrel', dose: '75 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2023-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
        { id: 'm6', drugName: 'Atorvastatina 20 mg', activeIngredient: 'Atorvastatina', dose: '20 mg', frequency: 'c/24h', route: 'Oral', startedAt: '2023-01-01', endedAt: null, adherence: 'Alta', intolerances: null, contraindications: null, responsibleName: 'Med' },
      ],
    });

    // 4. DM1 pura (E10 sin E11) + HTA -> entra en F12 y F16, pero EXCLUIDA de F17 y sección DM2
    const pDm1 = makePatient({
      id: 'p-2026-dm1',
      externalEhrId: '30000004-4',
      age: 35,
      sex: 'Femenino',
      diagnoses: [
        { id: 'd9', conditionCode: 'E10', conditionLabel: 'Diabetes Mellitus tipo 1', category: 'DM2', diagnosedAt: '2010-01-01', isActive: true, source: 'EHR' },
        { id: 'd10', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2022-01-01', isActive: true, source: 'EHR' },
      ],
      cvRisk: { ...makePatient({}).cvRisk, recordedRisk: 'Moderado' },
      labs: [
        { id: 'l5', analyte: 'HbA1c', valueNumeric: 6.8, unit: '%', sampledAt: '2026-10-01', operationalStatus: 'Resultado disponible', validityStatus: 'Vigente', clinicalStatus: 'Dentro de meta', sourceLab: 'Lab' },
      ],
    });

    // 5. Paciente en abandono (>11 meses y 29 días desde citación nextControlAt) -> EXCLUIDO de F12
    const pAbandoned = makePatient({
      id: 'p-2026-abandoned',
      externalEhrId: '30000005-5',
      age: 58,
      sex: 'Masculino',
      lastContactAt: '2025-06-01',
      nextControlAt: '2025-11-01', // >364 días antes de 2026-12-03
      diagnoses: [
        { id: 'd11', conditionCode: 'I10', conditionLabel: 'HTA', category: 'HTA', diagnosedAt: '2019-01-01', isActive: true, source: 'EHR' },
      ],
    });

    const res = computeRempOfficialMatrix(
      [pDmHtaErc, pIamAcvHta, pDmIc, pDm1, pAbandoned],
      '2026-12-03',
      []
    );
    const byRow = new Map(res.rows.map((r) => [r.excelRow, r]));

    // Abandono excluido: solo 4 pacientes activos bajo control
    expect(byRow.get(12)?.totals[0]).toBe(4);
    expect(res.auditHighlights.abandonedOver11m29dCount).toBe(1);

    // DM1 excluida de DM2 (solo pDmHtaErc y pDmIc son DM2)
    expect(byRow.get(17)?.totals[0]).toBe(2);
    expect(res.auditHighlights.dm1ExcludedFromDm2Count).toBe(1);

    // F22 Otras ECV: solo pDmIc (IC); pDmHtaErc (solo ERC) NO entra
    expect(byRow.get(22)?.totals[0]).toBe(1);
    expect(byRow.get(34)?.totals[0]).toBe(1);
    expect(byRow.get(35)?.totals[0]).toBe(1);
    expect(byRow.get(36)?.totals[0]).toBe(0); // pDmHtaErc fuma pero no tiene otrasEcv; pDmIc no fuma

    // Comorbilidad IAM + ACV en ambos bloques (F20 & F21, F37-39 & F40-42)
    expect(byRow.get(20)?.totals[0]).toBe(1);
    expect(byRow.get(21)?.totals[0]).toBe(1);
    expect(byRow.get(37)?.totals[0]).toBe(1);
    expect(byRow.get(38)?.totals[0]).toBe(1);
    expect(byRow.get(39)?.totals[0]).toBe(1);
    expect(byRow.get(40)?.totals[0]).toBe(1);
    expect(byRow.get(41)?.totals[0]).toBe(1);
    expect(byRow.get(42)?.totals[0]).toBe(1);

    // RAC vigente: prevalencia DM2 sobre HTA (pág. 88)
    expect(byRow.get(48)?.totals[0]).toBe(1); // pDmHtaErc
    expect(byRow.get(50)?.totals[0]).toBe(1);
    expect(byRow.get(75)?.totals[0]).toBe(1); // solo pIamAcvHta (HTA sin DM2)
    expect(byRow.get(77)?.totals[0]).toBe(1);

    // Fondo de ojo negativo <=24m (pág. 82)
    expect(byRow.get(51)?.totals[0]).toBe(1);

    // Curaciones pie diabético deduplicadas por persona (pág. 84)
    expect(byRow.get(65)?.totals[0]).toBe(1);

    // F70 DM2 + ERC G1-G5 (pDmHtaErc tiene G2) y F73b DM2 + Insuficiencia Cardíaca (pDmIc)
    expect(byRow.get(70)?.totals[0]).toBe(1);
    expect(byRow.get(98)?.totals[0]).toBe(1);
    expect(byRow.get(98)?.isSupplemental2026Row).toBe(true);

    // F82–85: IMC vigente <=12m + límites decimales cerrados (pDmIc con IMC >12m excluido)
    expect(byRow.get(82)?.totals[0]).toBe(1); // pDmHtaErc IMC 29.95 (<65a)
    expect(byRow.get(83)?.totals[0]).toBe(1); // pIamAcvHta IMC 31.95 (>=65a)
    expect(byRow.get(84)?.totals[0]).toBe(0);
    expect(byRow.get(85)?.totals[0]).toBe(0);

    // F86: Actividad física Salud Cardiovascular (solo taller/actividad documentada <=12m)
    expect(byRow.get(86)?.totals[0]).toBe(1);

    // Equidad obligatoria 2026 + exclusividad Migrante > Pueblo Originario (pág. 81)
    expect(byRow.get(12)?.migrants).toEqual([1, 0]); // pDmHtaErc (H)
    expect(byRow.get(12)?.indigenous).toEqual([0, 1]); // pIamAcvHta (M); pDmHtaErc NO se duplica en indígena
    expect(byRow.get(12)?.dmHtaPautaErcCount).toBe(1); // pDmHtaErc

    // Validaciones DEIS R.1–R.4 todas aprobadas
    expect(res.consistencyChecks.length).toBeGreaterThanOrEqual(4);
    expect(res.consistencyChecks.every((c) => c.passed)).toBe(true);
  });
});


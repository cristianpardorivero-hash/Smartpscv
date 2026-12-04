import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  computeRempOfficialMatrix,
  REMP_AGE_RANGES,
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
});

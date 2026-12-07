import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { REMP_FOOTNOTE_ROW_97, RempMatrixResult, RempMatrixRow } from '../../shared/rempEngine';

interface RowSourceMapping {
  documentSource: string;
  fieldsUsed: string;
}

/**
 * Maps each official REM-P4 row (12..96 + 98/F73b) to the exact imported SISMAULE
 * document(s) and columns that feed the deterministic engine in rempEngine.ts.
 */
function getRowSourceMapping(row: RempMatrixRow): RowSourceMapping {
  const r = row.excelRow;

  if (r === 12) {
    return {
      documentSource: 'Tarjetero Cardiovascular (maestro)',
      fieldsUsed: 'Paciente, Sexo, Edad, Fecha Control / F.Atención (abandono ≤ 11m 29d)',
    };
  }
  if (r >= 13 && r <= 15) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'Riesgo Cardiovascular / Estratificación Riesgo Actual',
    };
  }
  if (r >= 16 && r <= 18) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'Diagnostico 1/2/3 (CIE10) + columnas HTA / DM2 / Dislipidemia',
    };
  }
  if (r === 19) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'Edad Expresada en Años (≥55) + Tabaquismo',
    };
  }
  if (r >= 20 && r <= 22) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'Diagnostico 1/2/3 (CIE10: I21/I25, I60-I69, I48/I50/I70-I74) + Antec. ECV',
    };
  }
  if (r === 23) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'ENFERMEDAD RENAL CRÓNICA - Pauta de detección (G1–G5) / VFG + RAC',
    };
  }
  if (r === 28 || r === 29) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'Presión Arterial Sistólica y Diastólica + Fecha Control (≤ 12m) + Edad',
    };
  }
  if (r === 30 || r === 31) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'Resultado-Hemoglobina-Glicosilada + fecha toma (≤ 12m) + Edad',
    };
  }
  if (r === 32) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'DM2 + HbA1c (<7%) + PAS/PAD (<140/90) + Colesterol LDL (<70), todos ≤ 12m',
    };
  }
  if (r === 33) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'Riesgo Cardiovascular (Alto/Muy Alto) + Colesterol LDL (<70, ≤ 12m)',
    };
  }
  if (r >= 34 && r <= 42) {
    return {
      documentSource: 'Tarjetero Cardiovascular + FOFAR',
      fieldsUsed:
        'Antec. IAM / ACV / Otras ECV + Ácido Acetilsalicílico (u otro antiagregante) / Estatina / Tabaquismo',
    };
  }
  if (r >= 48 && r <= 50) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed:
        'DM2 + Razón Albúmina Creatinina (RAC) / Fecha Último RAC + VFG (o Creatinina → CKD-EPI 2021) ≤ 12m',
    };
  }
  if (r === 51) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'DM2 + Vigencia Fondo de Ojo (≤ 12m o ≤ 24m si tamizaje previo negativo)',
    };
  }
  if (r === 52) {
    return {
      documentSource: 'Procedimientos de Podología + Tarjetero',
      fieldsUsed: 'DM2 + F.Atención Podología (Prest. 39028) / columna PODOLOGA ≤ 12m',
    };
  }
  if (r === 53) {
    return {
      documentSource: 'Procedimientos de Enfermería + Tarjetero',
      fieldsUsed: 'DM2 + Fecha Último Electrocardiograma / ECG en Enfermería (Prest. 38320) ≤ 12m',
    };
  }
  if (r === 54 || r === 55) {
    return {
      documentSource: 'Tarjetero Cardiovascular + FOFAR',
      fieldsUsed: 'DM2 + columna Insulina / FOFAR Insulina (+ HbA1c vigente según edad en F55)',
    };
  }
  if (r === 56) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'DM2 + Resultado-Hemoglobina-Glicosilada ≥ 9,0% vigente ≤ 12m',
    };
  }
  if (r === 57) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'DM2 + Tabaquismo activo',
    };
  }
  if (r === 58) {
    return {
      documentSource: 'Tarjetero Cardiovascular + FOFAR',
      fieldsUsed: 'DM2 + Pauta ERC (G1–G5) + Enalapril, Losartán (u otro IECA/ARA-II)',
    };
  }
  if (r === 59) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'DM2 + Colesterol LDL (mg/dL) numérico vigente ≤ 12m',
    };
  }
  if (r === 60) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'DM2 + Hipoglicemia (3 Episodios en 1 año) / hipoglicemia severa recurrente',
    };
  }
  if (r >= 61 && r <= 64) {
    return {
      documentSource: 'Evaluación Pie Diabético + Tarjetero',
      fieldsUsed:
        'DM2 + Estimación del Riesgo de Ulceración del Pie (Prest. 37504) con evaluación vigente ≤ 12m',
    };
  }
  if (r >= 65 && r <= 67) {
    return {
      documentSource: 'Procedimientos de Enfermería / Hoja PROCEDIMIENTOS',
      fieldsUsed:
        'DM2 + Tipo de curación compleja (úlcera pie diabético) + Curación Simple / Compleja / Ayuda técnica descarga ≤ 12m',
    };
  }
  if (r === 68) {
    return {
      documentSource: 'Tarjetero + Evaluación Pie Diabético',
      fieldsUsed: 'DM2 + Amputación no traumática por pie diabético',
    };
  }
  if (r >= 69 && r <= 73 || r === 98) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed:
        r === 98
          ? 'DM2 + Diagnóstico concomitante de Insuficiencia Cardíaca (CIE-10 I50 · Manual 2026 pág. 84)'
          : 'DM2 + comorbilidad asociada (HTA / ERC G1–G5 / ACV / IAM / Retinopatía)',
    };
  }
  if (r >= 75 && r <= 77) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed:
        r === 76
          ? 'HTA + VFG (o Creatinina → CKD-EPI 2021) vigente ≤ 12m'
          : 'HTA sin DM2 (prevalece Diabetes en RAC, pág. 88) + RAC / Fecha Último RAC (+ VFG) ≤ 12m',
    };
  }
  if (r === 78) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'HTA + Presión Arterial Sistólica ≥160 o Diastólica ≥100 vigente ≤ 12m',
    };
  }
  if (r === 79) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'HTA + Pauta ERC (Etapas G1 a G5)',
    };
  }
  if (r === 80) {
    return {
      documentSource: 'Tarjetero Cardiovascular + FOFAR',
      fieldsUsed: 'HTA + Usando Protocolo Hearts. = Sí (o esquema terapéutico HEARTS activo)',
    };
  }
  if (r >= 82 && r <= 85) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'IMC (o Peso/Talla) vigente ≤ 12m + Edad (<65 vs ≥65 años, sin brechas decimales)',
    };
  }
  if (r === 86) {
    return {
      documentSource: 'Procedimientos de Enfermería + Tarjetero',
      fieldsUsed: 'Asistencia documentada a taller de actividad física salud cardiovascular ≤ 12m',
    };
  }
  if (r === 87) {
    return {
      documentSource: 'Tarjetero Cardiovascular',
      fieldsUsed: 'Tabaquismo actual en cohorte activa PSCV',
    };
  }
  if (r >= 88 && r <= 95) {
    return {
      documentSource: 'Tarjetero Cardiovascular + Lab.',
      fieldsUsed: 'ENFERMEDAD RENAL CRÓNICA - Pauta de detección (S/ERC, G1–G5 o Desconoce)',
    };
  }
  return {
    documentSource: 'Cálculo compuesto automático',
    fieldsUsed: 'Suma exacta de Filas 88 a 95 (debe cuadrar con Fila 12 — Regla R.3)',
  };
}

export interface RempMethodologyPdfOptions {
  matrix: RempMatrixResult;
  cutDate: string;
  remYear: number;
  institutionName?: string;
}

/**
 * Generates an audit-ready PDF describing the exact calculation methodology of REM-P4
 * (Manual REM-P 2026 v1.1 DEIS/MINSAL) and how each imported SISMAULE document feeds every row.
 * Contains zero patient PII (aggregate counts and normative rules only).
 */
export function generateRempMethodologyPdf({
  matrix,
  cutDate,
  remYear,
  institutionName = 'Hospital de Curepto',
}: RempMethodologyPdfOptions): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const ROSE: [number, number, number] = [159, 18, 57];
  const SLATE_DARK: [number, number, number] = [15, 23, 42];
  const SLATE_MID: [number, number, number] = [71, 85, 105];
  const SLATE_LIGHT: [number, number, number] = [241, 245, 249];
  const INDIGO: [number, number, number] = [49, 46, 129];

  // --- COVER / HEADER BANNER ---
  doc.setFillColor(...ROSE);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Bases de Cálculo Metodológicas — REM-P4 (PSCV)', marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    'Manual REM-P 2026 Versión 1.1 (DEIS · MINSAL Chile) · Trazabilidad de Documentos SISMAULE Importados',
    marginX,
    20
  );

  doc.setFontSize(8.2);
  doc.text(
    `${institutionName} · PSCV Intelligence PRO · Año estadístico ${remYear} · Fecha de corte: ${cutDate}`,
    marginX,
    27
  );

  // Executive metadata box
  let cursorY = 40;
  doc.setFillColor(...SLATE_LIGHT);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, cursorY, contentWidth, 24, 2, 2, 'FD');

  doc.setTextColor(...SLATE_DARK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Resumen del Corte Evaluado (Sin datos nominales — Ley N° 21.719)', marginX + 3, cursorY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_MID);
  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  doc.text(
    `• Población activa bajo control (Fila 12): ${matrix.activePatientsEvaluated} personas   • Excluidos por abandono (>11m 29d): ${matrix.auditHighlights.abandonedOver11m29dCount}`,
    marginX + 3,
    cursorY + 11
  );
  doc.text(
    `• Filas oficiales calculadas: ${matrix.rows.length} (F12–F96 + F73b 2026)   • DM1 pura excluida de DM2: ${matrix.auditHighlights.dm1ExcludedFromDm2Count}   • RCV sin clasificar: ${matrix.auditHighlights.unclassifiedRcvCount}`,
    marginX + 3,
    cursorY + 16
  );
  doc.text(
    `• Cruce Enfermería automático F65–67: ${matrix.autoProceduresFromEnfermeriaCount} personas   • Hoja PROCEDIMIENTOS externa: ${matrix.proceduresRowsEvaluated} filas   • Emitido: ${generatedAt}`,
    marginX + 3,
    cursorY + 21
  );

  cursorY += 30;

  // --- SECTION 1: IMPORTED SOURCE DOCUMENTS ---
  const drawSectionTitle = (num: string, title: string, y: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...ROSE);
    doc.text(`${num}. ${title}`, marginX, y);
    doc.setDrawColor(...ROSE);
    doc.setLineWidth(0.35);
    doc.line(marginX, y + 1.5, pageWidth - marginX, y + 1.5);
    return y + 5;
  };

  cursorY = drawSectionTitle(
    '1',
    'Documentos Importados y Arquitectura de Integración Nominal',
    cursorY
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_MID);
  const introText = doc.splitTextToSize(
    'El motor determinístico REM-P4 consolida exclusivamente información verificada proveniente de los documentos oficiales importados desde SISMAULE y planillas complementarias. Bajo política nominal estricta, únicamente el Tarjetero Cardiovascular puede crear o dar de alta personas bajo control; los demás documentos enriquecen atenciones, procedimientos y evaluaciones de personas ya existentes en el Tarjetero sin inflar el denominador poblacional (Fila 12).',
    contentWidth
  );
  doc.text(introText, marginX, cursorY);
  cursorY += introText.length * 3.8 + 2;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['Documento Importado', 'Rol Nominal', 'Columnas Clave Capturadas', 'Filas REM-P4 Alimentadas']],
    body: [
      [
        '1. Tarjetero Cardiovascular\n(SISMAULE)',
        'Fuente Maestra\n(crea y actualiza\npacientes activos)',
        'Paciente, Sexo, Edad, Fecha Control, F.Atención, RCV, Diagnóstico 1-3 (CIE10), PAS/PAD, HbA1c, Colesterol LDL, IMC, Creatinina, VFG, RAC, Fecha Último RAC, Pauta ERC, Fecha Último ECG, Fondo de Ojo, Protocolo HEARTS, Hipoglicemia, Insulina, Estatina, AAS, Enalapril/Losartán, Tabaquismo, Pueblo Indígena, Migrante.',
        'F12–F42, F48–F60,\nF68–F80, F82–F96,\nF73b (2026) y\nCols. Equidad AH–AL',
      ],
      [
        '2. Evaluación Pie Diabético\n(SISMAULE · Prest. 37504)',
        'Complementario\n(solo actualiza\nexistentes)',
        'F.Atención, Estimación del Riesgo de Ulceración del Pie (Bajo / Moderado / Alto / Máximo), sensibilidad protectora (monofilamento), deformidad, pulsos ausentes, historia de úlcera y amputación.',
        'F61–F64 (vigencia\n12 meses) y F68',
      ],
      [
        '3. Procedimientos de Podología\n(SISMAULE · Prest. 39028 · REM 315)',
        'Complementario\n(solo actualiza\nexistentes)',
        'F.Atención podológica, modalidad (ambulatoria/domiciliaria), tipo de procedimiento y marca de paciente diabético.',
        'F52 (atención\npodológica ≤ 12m)',
      ],
      [
        '4. Procedimientos de Enfermería\n(SISMAULE · Prest. 38320 · REM 315)',
        'Complementario\n(solo actualiza\nexistentes)',
        'F.Atención, Tipo de curación compleja (úlcera pie diabético), Curación Simple Ambulatoria, Curación Compleja, Ayuda técnica de descarga, Electrocardiograma, Taller actividad física.',
        'F53 (ECG ≤ 12m),\nF65–F67 (deduplicado),\nF86 (talleres AF)',
      ],
      [
        '5. Laboratorio, FOFAR y\nHoja PROCEDIMIENTOS (Opcional)',
        'Complementario\n(enriquecimiento\nclínico)',
        'Resultados numéricos con fecha (HbA1c, LDL, Creatinina, VFG, RAC), retiros de fármacos activos (AAS/clopidogrel, estatinas, IECA/ARA-II, insulina) o hoja PROCEDIMIENTOS para F65–F67.',
        'Refuerza F28–F42,\nF48–F59, F65–F67,\nF75–F80 y F88–F96',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: INDIGO, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.2, textColor: SLATE_DARK, cellPadding: 2.2, valign: 'top' },
    columnStyles: {
      0: { cellWidth: 38, fontStyle: 'bold' },
      1: { cellWidth: 26 },
      2: { cellWidth: 85 },
      3: { cellWidth: 38 },
    },
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  // --- SECTION 2: TRANSVERSAL NORMATIVE RULES ---
  if (cursorY > pageHeight - 70) {
    doc.addPage();
    cursorY = 18;
  }
  cursorY = drawSectionTitle(
    '2',
    'Reglas Transversales de Cálculo (Manual REM-P 2026 v1.1 DEIS/MINSAL)',
    cursorY
  );

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['Criterio Normativo', 'Regla Exacta Aplicada por el Motor REM-P4', 'Ref. Manual 2026']],
    body: [
      [
        'Población bajo control\ny regla de abandono',
        'Se evalúan únicamente personas con estado "Activo". Si han transcurrido más de 11 meses y 29 días (> 364 días) desde la última citación o último contacto respecto a la fecha de corte, la persona pierde la condición de "población en control" y se excluye de Fila 12 y todas las filas derivadas.',
        'Pág. 77\n(Criterio ingreso /\nabandono)',
      ],
      [
        'Ventana de vigencia de\nexámenes y mediciones',
        'Toda meta o examen "vigente" (PA, HbA1c, LDL, IMC, RAC, VFG, ECG, Podología, Pie Diabético y curaciones) exige fecha ≤ 365 días desde la fecha de corte (≥ 0 días y ≤ 365 días). Excepción oficial: Fondo de Ojo mantiene vigencia de 24 meses (≤ 730 días) cuando el último tamizaje fue negativo (sin retinopatía).',
        'Págs. 79, 82, 85\n(Nota *)',
      ],
      [
        'Desagregación etaria,\nsexual y de equidad',
        'Columnas C (Ambos), D (Hombres) y E (Mujeres), seguidas de 14 tramos quinquenales desde 15–19 hasta 80 y más (Cols. F–AG). Columnas 2026: AH–AI Pueblos Originarios (excluye personas que además son migrantes para evitar doble conteo), AJ–AK Población Migrante y AL Subgrupo DM2 + HTA con Pauta ERC aplicada en Sección A.',
        'Págs. 78 y 81\n(Cols. C–AL)',
      ],
      [
        'Exclusión de Diabetes\nTipo 1 (E10) pura',
        'El REM-P4 reporta exclusivamente Diabetes Mellitus tipo 2 (DM2). Personas registradas solo con DM1 (CIE-10 E10) sin diagnóstico de DM2 no se contabilizan en Fila 17 ni en las filas de metas/seguimiento de Diabetes (F30–F32, F48–F73b).',
        'Pág. 78\n(Sección A)',
      ],
      [
        'Prevalencia de Diabetes\nen RAC vigente',
        'Cuando una persona presenta comorbilidad DM2 + HTA y tiene RAC vigente (≤ 12 meses), prevalece su registro en la sección Personas con Diabetes (Filas 48 y 50) y se excluye de Filas 75 y 77 (Hipertensión) para evitar duplicidad de prestación.',
        'Pág. 88\n(Validación RAC)',
      ],
      [
        'Deduplicación estricta\npor persona única',
        'Se garantiza conteo de personas únicas (mediante identificador normalizado RUN/Paciente) en: Fila 33 (RCV Alto LDL <70), Filas 34–36 (Otras ECV sin IAM ni ACV) y Filas 65–67 (úlceras activas de pie diabético tratadas con curación simple, avanzada o descarga).',
        'Págs. 80–83\n(Filas auditadas)',
      ],
      [
        'Otras ECV vs IAM / ACV\n(Filas 22 y 34–42)',
        'Fila 22 y Filas 34–36 incluyen EAP, Insuficiencia Cardíaca (I50), Fibrilación Auricular (I48) y enfermedad aórtica/carotídea/renovascular excluyendo IAM y ACV. En Filas 37–39 (IAM) y 40–42 (ACV) no se excluye la comorbilidad cruzada IAM+ACV, manteniendo coherencia con Filas 20 y 21.',
        'Págs. 78–80\n(Coherencia R.4)',
      ],
      [
        'IMC sin brechas y\ncálculo CKD-EPI 2021',
        'IMC vigente ≤ 12m sin huecos decimales: <65 años (Sobrepeso 25,0 a <30,0; Obesidad ≥30,0) y ≥65 años (Sobrepeso 28,0 a <32,0; Obesidad ≥32,0). Si el Tarjetero trae Creatinina sin VFG, el sistema deriva automáticamente VFGe con fórmula CKD-EPI 2021.',
        'Pág. 85 /\nVía Clínica ERC',
      ],
      [
        'Antiagregantes y\nclasificación ERC (R.3)',
        'El criterio "Antiagregantes plaquetarios" reconoce AAS/Aspirina, clopidogrel, ticagrelor y prasugrel. En Filas 88–95 cada persona activa queda en exactamente una categoría mutuamente excluyente (S/ERC, G1–G5 o Desconoce), de modo que Fila 96 (TOTAL) iguala a Fila 12.',
        'Págs. 80 y 86\n(Regla R.3)',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: INDIGO, textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.2, textColor: SLATE_DARK, cellPadding: 2.2, valign: 'top' },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold' },
      1: { cellWidth: 125 },
      2: { cellWidth: 28 },
    },
  });

  // --- SECTION 3: ROW-BY-ROW CALCULATION BASIS (FILAS 12–98) ---
  doc.addPage();
  cursorY = 18;
  cursorY = drawSectionTitle(
    '3',
    'Detalle de Bases de Cálculo Fila por Fila (Coordenadas Oficiales F12–F96 + F73b)',
    cursorY
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_MID);
  doc.text(
    'Cada fila indica su coordenada oficial en plantilla REMP.xlsx, el documento y columnas fuente, la condición exacta aplicada y el total actual al corte.',
    marginX,
    cursorY
  );
  cursorY += 4;

  const sectionsOrder: Array<{ id: RempMatrixRow['section']; label: string }> = [
    { id: 'SECCION_A', label: 'SECCIÓN A — PROGRAMA SALUD CARDIOVASCULAR (FILAS 12–23)' },
    { id: 'SECCION_B', label: 'SECCIÓN B — METAS DE COMPENSACIÓN Y PREVENCIÓN SECUNDARIA (FILAS 28–42)' },
    { id: 'DIABETES', label: 'SECCIÓN C — PERSONAS CON DIABETES EN PSCV (FILAS 48–73 + F73b 2026)' },
    { id: 'HIPERTENSION', label: 'SECCIÓN C — PERSONAS CON HIPERTENSIÓN EN PSCV (FILAS 75–80)' },
    { id: 'TODAS_PSCV', label: 'SECCIÓN C — TODAS LAS PERSONAS EN PSCV Y ETAPAS ERC (FILAS 82–96)' },
  ];

  for (const sec of sectionsOrder) {
    const secRows = matrix.rows.filter((r) => r.section === sec.id);
    if (secRows.length === 0) continue;

    if (cursorY > pageHeight - 42) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...INDIGO);
    doc.text(sec.label, marginX, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Fila', 'Glosa Oficial REM-P4', 'Documento y Columnas Origen', 'Base de Cálculo Exacta', 'Total']],
      body: secRows.map((row) => {
        const src = getRowSourceMapping(row);
        const dedupBadge = row.deduplicatedByPerson ? ' [Persona única]' : '';
        const groupPrefix = row.groupLabel ? `${row.groupLabel} › ` : '';
        return [
          row.isSupplemental2026Row ? 'F73b\n(2026)' : `F${row.excelRow}`,
          `${groupPrefix}${row.label}`,
          `${src.documentSource}\n${src.fieldsUsed}`,
          `${row.ruleSummary}${dedupBadge}`,
          String(row.totals[0]),
        ];
      }),
      theme: 'grid',
      headStyles: { fillColor: ROSE, textColor: 255, fontSize: 7.1, fontStyle: 'bold' },
      bodyStyles: { fontSize: 6.7, textColor: SLATE_DARK, cellPadding: 1.8, valign: 'top' },
      columnStyles: {
        0: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 46 },
        2: { cellWidth: 53 },
        3: { cellWidth: 62 },
        4: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const row = secRows[data.row.index];
          if (row?.isAuditHighlighted) {
            data.cell.styles.fillColor = [255, 241, 242];
          } else if (row?.sourceKind === 'COMPUESTA') {
            data.cell.styles.fillColor = [238, 242, 255];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });

    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }

  // --- SECTION 4: LIVE DEIS CONSISTENCY CHECKS ---
  if (cursorY > pageHeight - 62) {
    doc.addPage();
    cursorY = 18;
  }
  cursorY = drawSectionTitle(
    '4',
    'Reglas de Consistencia DEIS Verificadas en el Corte Actual',
    cursorY
  );

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['Regla', 'Control de Consistencia Normativa', 'Estado', 'Resultado en Corte Actual']],
    body: matrix.consistencyChecks.map((chk) => [
      chk.ruleCode,
      chk.label,
      chk.passed ? 'APROBADA' : 'REVISAR',
      chk.detail,
    ]),
    theme: 'grid',
    headStyles: { fillColor: INDIGO, textColor: 255, fontSize: 7.4, fontStyle: 'bold' },
    bodyStyles: { fontSize: 7.1, textColor: SLATE_DARK, cellPadding: 2.1, valign: 'top' },
    columnStyles: {
      0: { cellWidth: 18, fontStyle: 'bold', halign: 'center' },
      1: { cellWidth: 56, fontStyle: 'bold' },
      2: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 91 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        const chk = matrix.consistencyChecks[data.row.index];
        if (chk) {
          data.cell.styles.textColor = chk.passed ? [4, 120, 87] : [180, 83, 9];
          data.cell.styles.fillColor = chk.passed ? [236, 253, 245] : [255, 251, 235];
        }
      }
    },
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_MID);
  const footNoteLines = doc.splitTextToSize(REMP_FOOTNOTE_ROW_97, contentWidth);
  doc.text(footNoteLines, marginX, Math.min(cursorY, pageHeight - 16));

  // Page footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `PSCV Intelligence PRO · ${institutionName} · Bases de Cálculo REM-P4 (Manual REM-P 2026 v1.1 DEIS/MINSAL)`,
      marginX,
      pageHeight - 6.5
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 6.5, { align: 'right' });
  }

  doc.save(`Bases_de_Calculo_REMP4_2026_${cutDate}.pdf`);
}

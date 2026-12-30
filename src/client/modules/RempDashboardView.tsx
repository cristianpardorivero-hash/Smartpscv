import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  HeartPulse,
  ShieldAlert,
  Stethoscope,
  Table2,
  Users,
} from 'lucide-react';
import {
  REMP_AGE_RANGES,
  RempMatrixResult,
  RempMatrixRow,
  RempSectionId,
} from '../../shared/rempEngine';
import { evaluateTargetStatus } from '../../shared/rulesEngine';
import { resolveScopedTargets } from '../../shared/targets';
import { InstitutionalTarget, Patient } from '../../shared/types';
import {
  ChartTooltip,
  EmptyState,
  KpiCard,
  SemanticTone,
  StatusIndicator,
  Surface,
} from '../components/ui';

interface RempDashboardViewProps {
  matrix: RempMatrixResult;
  cutDate: string;
  remYear: number;
  targets?: InstitutionalTarget[];
  institutionId?: string;
  canExportXlsx: boolean;
  busy?: boolean;
  onOpenDrilldown: (title: string, list: Patient[]) => void;
  onOpenMatrixSection: (section: 'ALL' | RempSectionId, searchQuery?: string) => void;
  onExportXlsx?: () => void;
  onExportMethodologyPdf: () => void;
}

function pct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function mergeUniquePatients(...lists: Patient[][]): Patient[] {
  const seen = new Set<string>();
  const out: Patient[] = [];
  for (const list of lists) {
    for (const p of list) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        out.push(p);
      }
    }
  }
  return out;
}

function findGapPatients(
  denominatorRow: RempMatrixRow | undefined,
  coveredRows: Array<RempMatrixRow | undefined>
): Patient[] {
  if (!denominatorRow) return [];
  const coveredIds = new Set<string>();
  for (const row of coveredRows) {
    if (!row) continue;
    for (const p of row.totalPatients) {
      coveredIds.add(p.id);
    }
  }
  return denominatorRow.totalPatients.filter((p) => !coveredIds.has(p.id));
}

const PYRAMID_ROW_CHOICES = [
  { id: '12', label: 'F12 · Total Personas PSCV' },
  { id: '15', label: 'F15 · Riesgo Cardiovascular Alto' },
  { id: '16', label: 'F16 · Hipertensión Arterial (HTA)' },
  { id: '17', label: 'F17 · Diabetes Mellitus tipo 2 (DM2)' },
  { id: '23', label: 'F23 · Enfermedad Renal Crónica (G1–G5)' },
  { id: '33', label: 'F33 · RCV Alto con LDL < 70 mg/dL' },
  { id: '56', label: 'F56 · DM2 con HbA1c ≥ 9,0%' },
  { id: '78', label: 'F78 · HTA con PA ≥ 160/100 mmHg' },
  { id: '84_85', label: 'F84+F85 · Obesidad (IMC ≥ 30 / ≥ 32)' },
  { id: '95', label: 'F95 · Desconoce si tiene ERC' },
] as const;

type PyramidChoiceId = (typeof PYRAMID_ROW_CHOICES)[number]['id'];

export function RempDashboardView({
  matrix,
  cutDate,
  remYear,
  targets = [],
  institutionId,
  canExportXlsx,
  busy = false,
  onOpenDrilldown,
  onOpenMatrixSection,
  onExportXlsx,
  onExportMethodologyPdf,
}: RempDashboardViewProps) {
  const [pyramidChoice, setPyramidChoice] = useState<PyramidChoiceId>('12');
  const [gapFilter, setGapFilter] = useState<'ALL' | 'CRITICAS' | 'PREVENTIVAS'>('ALL');

  const rowByExcel = useMemo(() => {
    const map = new Map<number, RempMatrixRow>();
    for (const r of matrix.rows) {
      map.set(r.excelRow, r);
    }
    return map;
  }, [matrix.rows]);

  const row = (excelRow: number) => rowByExcel.get(excelRow);

  // Core denominators & numerators
  const r12 = row(12);
  const r13 = row(13);
  const r14 = row(14);
  const r15 = row(15);
  const r16 = row(16);
  const r17 = row(17);
  const r20 = row(20);
  const r21 = row(21);
  const r22 = row(22);
  const r23 = row(23);

  const r28 = row(28);
  const r29 = row(29);
  const r30 = row(30);
  const r31 = row(31);
  const r32 = row(32);
  const r33 = row(33);

  const r34 = row(34);
  const r35 = row(35);
  const r36 = row(36);
  const r37 = row(37);
  const r38 = row(38);
  const r39 = row(39);
  const r40 = row(40);
  const r41 = row(41);
  const r42 = row(42);

  const r48 = row(48);
  const r49 = row(49);
  const r50 = row(50);
  const r51 = row(51);
  const r52 = row(52);
  const r53 = row(53);
  const r54 = row(54);
  const r55 = row(55);
  const r56 = row(56);
  const r58 = row(58);
  const r59 = row(59);
  const r60 = row(60);
  const r61 = row(61);
  const r62 = row(62);
  const r63 = row(63);
  const r64 = row(64);
  const r65 = row(65);
  const r66 = row(66);
  const r67 = row(67);
  const r70 = row(70);
  const r73b = row(98); // Supplemental 2026 DM2 + IC row (code F73b)

  const r78 = row(78);
  const r80 = row(80);
  const r82 = row(82);
  const r83 = row(83);
  const r84 = row(84);
  const r85 = row(85);
  const r86 = row(86);
  const r87 = row(87);
  const r88 = row(88);
  const r89 = row(89);
  const r90 = row(90);
  const r91 = row(91);
  const r92 = row(92);
  const r93 = row(93);
  const r94 = row(94);
  const r95 = row(95);

  const totalPscv = r12?.totals[0] ?? 0;
  const totalHta = r16?.totals[0] ?? 0;
  const totalDm2 = r17?.totals[0] ?? 0;
  const totalRcvAlto = r15?.totals[0] ?? 0;

  const htaCompensatedPatients = useMemo(
    () => mergeUniquePatients(r28?.totalPatients ?? [], r29?.totalPatients ?? []),
    [r28, r29]
  );
  const dm2CompensatedPatients = useMemo(
    () => mergeUniquePatients(r30?.totalPatients ?? [], r31?.totalPatients ?? []),
    [r30, r31]
  );

  const htaCompPct = pct(htaCompensatedPatients.length, totalHta);
  const dm2CompPct = pct(dm2CompensatedPatients.length, totalDm2);
  const ldlHighRiskPct = pct(r33?.totals[0] ?? 0, totalRcvAlto);
  const tripleMetaPct = pct(r32?.totals[0] ?? 0, totalDm2);

  const scopedTargets = useMemo(
    () => resolveScopedTargets(targets, institutionId, remYear),
    [targets, institutionId, remYear]
  );
  const htaTargetEval = useMemo(
    () => evaluateTargetStatus(htaCompPct, 'COMP_HTA', scopedTargets),
    [htaCompPct, scopedTargets]
  );
  const dm2TargetEval = useMemo(
    () => evaluateTargetStatus(dm2CompPct, 'COMP_DM2', scopedTargets),
    [dm2CompPct, scopedTargets]
  );
  const targetTone = (status: ReturnType<typeof evaluateTargetStatus>['status']): SemanticTone =>
    status === 'En meta'
      ? 'success'
      : status === 'Brecha moderada'
      ? 'warning'
      : status === 'Brecha crítica'
      ? 'danger'
      : 'info';

  // Pyramid Data (14 age bands F–AG)
  const pyramidTarget = useMemo(() => {
    if (pyramidChoice === '84_85') {
      const counts = new Array(REMP_AGE_RANGES.length * 2).fill(0);
      const maleAll = mergeUniquePatients(r84?.malePatients ?? [], r85?.malePatients ?? []);
      const femaleAll = mergeUniquePatients(r84?.femalePatients ?? [], r85?.femalePatients ?? []);
      const indigM = mergeUniquePatients(r84?.indigenousPatients[0] ?? [], r85?.indigenousPatients[0] ?? []);
      const indigF = mergeUniquePatients(r84?.indigenousPatients[1] ?? [], r85?.indigenousPatients[1] ?? []);
      const migM = mergeUniquePatients(r84?.migrantsPatients[0] ?? [], r85?.migrantsPatients[0] ?? []);
      const migF = mergeUniquePatients(r84?.migrantsPatients[1] ?? [], r85?.migrantsPatients[1] ?? []);
      const data = REMP_AGE_RANGES.map((band, idx) => {
        const mCount = (r84?.matrix[idx * 2] ?? 0) + (r85?.matrix[idx * 2] ?? 0);
        const fCount = (r84?.matrix[idx * 2 + 1] ?? 0) + (r85?.matrix[idx * 2 + 1] ?? 0);
        counts[idx * 2] = mCount;
        counts[idx * 2 + 1] = fCount;
        return {
          band: band.label,
          bandIdx: idx,
          Hombres: -mCount,
          Mujeres: fCount,
          absH: mCount,
          absM: fCount,
        };
      });
      return {
        label: 'F84+F85 · Obesidad (IMC ≥ 30 <65a / ≥ 32 ≥65a)',
        total: maleAll.length + femaleAll.length,
        maleCount: maleAll.length,
        femaleCount: femaleAll.length,
        malePatients: maleAll,
        femalePatients: femaleAll,
        indigenousM: indigM,
        indigenousF: indigF,
        migrantsM: migM,
        migrantsF: migF,
        data,
        getBandPatients: (bandIdx: number) => ({
          m: mergeUniquePatients(r84?.matrixPatients[bandIdx * 2] ?? [], r85?.matrixPatients[bandIdx * 2] ?? []),
          f: mergeUniquePatients(r84?.matrixPatients[bandIdx * 2 + 1] ?? [], r85?.matrixPatients[bandIdx * 2 + 1] ?? []),
        }),
      };
    }

    const num = Number(pyramidChoice);
    const targetRow = row(num) ?? r12;
    const data = REMP_AGE_RANGES.map((band, idx) => {
      const mCount = targetRow?.matrix[idx * 2] ?? 0;
      const fCount = targetRow?.matrix[idx * 2 + 1] ?? 0;
      return {
        band: band.label,
        bandIdx: idx,
        Hombres: -mCount,
        Mujeres: fCount,
        absH: mCount,
        absM: fCount,
      };
    });
    return {
      label: targetRow ? `${targetRow.code} · ${targetRow.label}` : 'F12 · Total PSCV',
      total: targetRow?.totals[0] ?? 0,
      maleCount: targetRow?.totals[1] ?? 0,
      femaleCount: targetRow?.totals[2] ?? 0,
      malePatients: targetRow?.malePatients ?? [],
      femalePatients: targetRow?.femalePatients ?? [],
      indigenousM: targetRow?.indigenousPatients[0] ?? [],
      indigenousF: targetRow?.indigenousPatients[1] ?? [],
      migrantsM: targetRow?.migrantsPatients[0] ?? [],
      migrantsF: targetRow?.migrantsPatients[1] ?? [],
      data,
      getBandPatients: (bandIdx: number) => ({
        m: targetRow?.matrixPatients[bandIdx * 2] ?? [],
        f: targetRow?.matrixPatients[bandIdx * 2 + 1] ?? [],
      }),
    };
  }, [pyramidChoice, rowByExcel, r12, r84, r85]);

  const maxPyramidVal = useMemo(() => {
    let maxV = 5;
    for (const d of pyramidTarget.data) {
      maxV = Math.max(maxV, d.absH, d.absM);
    }
    return Math.ceil(maxV * 1.15);
  }, [pyramidTarget]);

  // Actionable Gaps Radar ("¿A quién rescatar hoy?")
  const clinicalGaps = useMemo(() => {
    const htaGap = findGapPatients(r16, [r28, r29]);
    const dm2Gap = findGapPatients(r17, [r30, r31]);
    const rcvLdlGap = findGapPatients(r15, [r33]);
    const iamNoStatin = findGapPatients(r20, [r38]);
    const iamNoAnti = findGapPatients(r20, [r37]);
    const acvNoStatin = findGapPatients(r21, [r41]);
    const acvNoAnti = findGapPatients(r21, [r40]);
    const otherEcvNoStatin = findGapPatients(r22, [r35]);
    const otherEcvNoAnti = findGapPatients(r22, [r34]);
    const dmErcNoIeca = findGapPatients(r70, [r58]);
    const dmNoFootEval = findGapPatients(r17, [r61, r62, r63, r64]);
    const dmFootHighRisk = mergeUniquePatients(r63?.totalPatients ?? [], r64?.totalPatients ?? []);
    const activeUlcers = mergeUniquePatients(
      r65?.totalPatients ?? [],
      r66?.totalPatients ?? [],
      r67?.totalPatients ?? []
    );

    const items: Array<{
      id: string;
      category: 'CRITICAS' | 'PREVENTIVAS';
      tone: SemanticTone;
      rowRef: string;
      section: RempSectionId;
      searchHint: string;
      title: string;
      subtitle: string;
      patients: Patient[];
      denominator: number;
    }> = [
      {
        id: 'f78',
        category: 'CRITICAS',
        tone: 'danger',
        rowRef: 'F78',
        section: 'HIPERTENSION',
        searchHint: '160/100',
        title: 'HTA con descompensación severa (PA ≥ 160/100 mmHg)',
        subtitle: `De ${totalHta} personas HTA bajo control`,
        patients: r78?.totalPatients ?? [],
        denominator: totalHta,
      },
      {
        id: 'f56',
        category: 'CRITICAS',
        tone: 'danger',
        rowRef: 'F56',
        section: 'DIABETES',
        searchHint: 'HBA1C >= 9',
        title: 'DM2 con descompensación severa (HbA1c ≥ 9,0%)',
        subtitle: `De ${totalDm2} personas DM2 bajo control`,
        patients: r56?.totalPatients ?? [],
        denominator: totalDm2,
      },
      {
        id: 'f60',
        category: 'CRITICAS',
        tone: 'danger',
        rowRef: 'F60',
        section: 'DIABETES',
        searchHint: 'hipoglicemias',
        title: 'DM2 con hipoglicemias recurrentes / severas',
        subtitle: 'Requiere ajuste de insulina / sulfonilureas',
        patients: r60?.totalPatients ?? [],
        denominator: totalDm2,
      },
      {
        id: 'ulcers',
        category: 'CRITICAS',
        tone: 'danger',
        rowRef: 'F65–F67',
        section: 'DIABETES',
        searchHint: 'Curación',
        title: 'Úlceras activas de pie diabético en curación',
        subtitle: 'Curación convencional/avanzada o ayuda técnica',
        patients: activeUlcers,
        denominator: totalDm2,
      },
      {
        id: 'f73b',
        category: 'CRITICAS',
        tone: 'warning',
        rowRef: 'F73b',
        section: 'DIABETES',
        searchHint: 'Insuficiencia Cardíaca',
        title: 'DM2 con Insuficiencia Cardíaca concomitante (2026)',
        subtitle: 'Nueva fila oficial Manual REM-P 2026 v1.1 pág. 84',
        patients: r73b?.totalPatients ?? [],
        denominator: totalDm2,
      },
      {
        id: 'f33_gap',
        category: 'PREVENTIVAS',
        tone: 'warning',
        rowRef: 'F15 − F33',
        section: 'SECCION_B',
        searchHint: 'LDL < 70',
        title: 'RCV Alto sin LDL < 70 mg/dL vigente (≤ 12m)',
        subtitle: `${r33?.totals[0] ?? 0} cumplen de ${totalRcvAlto} RCV Alto`,
        patients: rcvLdlGap,
        denominator: totalRcvAlto,
      },
      {
        id: 'hta_gap',
        category: 'PREVENTIVAS',
        tone: 'warning',
        rowRef: 'F16 − (F28+F29)',
        section: 'SECCION_B',
        searchHint: '140/90',
        title: 'HTA sin compensación vigente (<140/90 o <150/90)',
        subtitle: `${htaCompensatedPatients.length} compensados de ${totalHta} HTA`,
        patients: htaGap,
        denominator: totalHta,
      },
      {
        id: 'dm2_gap',
        category: 'PREVENTIVAS',
        tone: 'warning',
        rowRef: 'F17 − (F30+F31)',
        section: 'SECCION_B',
        searchHint: 'HbA1C',
        title: 'DM2 sin meta HbA1c vigente según edad',
        subtitle: `${dm2CompensatedPatients.length} en meta de ${totalDm2} DM2`,
        patients: dm2Gap,
        denominator: totalDm2,
      },
      {
        id: 'iam_statin_gap',
        category: 'CRITICAS',
        tone: 'danger',
        rowRef: 'F20 − F38',
        section: 'SECCION_B',
        searchHint: 'Infarto',
        title: 'Antecedente IAM sin Estatina registrada',
        subtitle: `${r38?.totals[0] ?? 0} con estatina de ${r20?.totals[0] ?? 0} IAM`,
        patients: iamNoStatin,
        denominator: r20?.totals[0] ?? 0,
      },
      {
        id: 'iam_anti_gap',
        category: 'CRITICAS',
        tone: 'warning',
        rowRef: 'F20 − F37',
        section: 'SECCION_B',
        searchHint: 'Infarto',
        title: 'Antecedente IAM sin Antiagregante plaquetario',
        subtitle: `${r37?.totals[0] ?? 0} con AAS/antiagregante de ${r20?.totals[0] ?? 0} IAM`,
        patients: iamNoAnti,
        denominator: r20?.totals[0] ?? 0,
      },
      {
        id: 'acv_statin_gap',
        category: 'CRITICAS',
        tone: 'danger',
        rowRef: 'F21 − F41',
        section: 'SECCION_B',
        searchHint: 'Cerebrovascular',
        title: 'Antecedente ACV sin Estatina registrada',
        subtitle: `${r41?.totals[0] ?? 0} con estatina de ${r21?.totals[0] ?? 0} ACV`,
        patients: acvNoStatin,
        denominator: r21?.totals[0] ?? 0,
      },
      {
        id: 'acv_anti_gap',
        category: 'CRITICAS',
        tone: 'warning',
        rowRef: 'F21 − F40',
        section: 'SECCION_B',
        searchHint: 'Cerebrovascular',
        title: 'Antecedente ACV sin Antiagregante plaquetario',
        subtitle: `${r40?.totals[0] ?? 0} con antiagregante de ${r21?.totals[0] ?? 0} ACV`,
        patients: acvNoAnti,
        denominator: r21?.totals[0] ?? 0,
      },
      {
        id: 'ecv_statin_gap',
        category: 'PREVENTIVAS',
        tone: 'warning',
        rowRef: 'F22 − F35',
        section: 'SECCION_B',
        searchHint: 'Estatina',
        title: 'Otras ECV sin Estatina registrada (sin IAM/ACV)',
        subtitle: `${r35?.totals[0] ?? 0} cubiertos sobre ${r22?.totals[0] ?? 0} con otras ECV`,
        patients: otherEcvNoStatin,
        denominator: r22?.totals[0] ?? 0,
      },
      {
        id: 'ecv_anti_gap',
        category: 'PREVENTIVAS',
        tone: 'info',
        rowRef: 'F22 − F34',
        section: 'SECCION_B',
        searchHint: 'Antiagregantes',
        title: 'Otras ECV sin Antiagregante plaquetario (sin IAM/ACV)',
        subtitle: `${r34?.totals[0] ?? 0} cubiertos sobre ${r22?.totals[0] ?? 0} con otras ECV`,
        patients: otherEcvNoAnti,
        denominator: r22?.totals[0] ?? 0,
      },
      {
        id: 'dm_erc_ieca_gap',
        category: 'CRITICAS',
        tone: 'warning',
        rowRef: 'F70 − F58',
        section: 'DIABETES',
        searchHint: 'IECA',
        title: 'DM2 + ERC (G1–G5) sin IECA ni ARA-II',
        subtitle: `${r58?.totals[0] ?? 0} tratados de ${r70?.totals[0] ?? 0} con DM2+ERC`,
        patients: dmErcNoIeca,
        denominator: r70?.totals[0] ?? 0,
      },
      {
        id: 'foot_high_risk',
        category: 'PREVENTIVAS',
        tone: 'warning',
        rowRef: 'F63+F64',
        section: 'DIABETES',
        searchHint: 'Riesgo',
        title: 'DM2 con Pie Diabético Riesgo Alto / Máximo',
        subtitle: 'Seguimiento podológico y educación prioritaria',
        patients: dmFootHighRisk,
        denominator: totalDm2,
      },
      {
        id: 'foot_no_eval',
        category: 'PREVENTIVAS',
        tone: 'info',
        rowRef: 'F17 − F61..64',
        section: 'DIABETES',
        searchHint: 'evaluación vigente del pie',
        title: 'DM2 sin Evaluación de Pie Diabético vigente (≤12m)',
        subtitle: `De ${totalDm2} personas con DM2 activa`,
        patients: dmNoFootEval,
        denominator: totalDm2,
      },
      {
        id: 'f95_unknown_erc',
        category: 'PREVENTIVAS',
        tone: 'info',
        rowRef: 'F95',
        section: 'TODAS_PSCV',
        searchHint: 'Desconoce',
        title: 'PSCV sin clasificación ERC vigente (Desconoce ERC)',
        subtitle: `De ${totalPscv} personas PSCV — requiere RAC y/o VFGe`,
        patients: r95?.totalPatients ?? [],
        denominator: totalPscv,
      },
    ];

    return items
      .filter((item) => item.patients.length > 0)
      .sort((a, b) => {
        if (a.category !== b.category) return a.category === 'CRITICAS' ? -1 : 1;
        return b.patients.length - a.patients.length;
      });
  }, [
    r15, r16, r17, r20, r21, r22, r28, r29, r30, r31, r33, r34, r35, r37, r38,
    r40, r41, r56, r58, r60, r61, r62, r63, r64, r65, r66, r67, r70, r73b, r78, r95,
    totalHta, totalDm2, totalRcvAlto, totalPscv, htaCompensatedPatients.length, dm2CompensatedPatients.length,
  ]);

  const visibleGaps = useMemo(() => {
    if (gapFilter === 'ALL') return clinicalGaps;
    return clinicalGaps.filter((g) => g.category === gapFilter);
  }, [clinicalGaps, gapFilter]);

  // Diabetes annual screening coverage data
  const dmScreeningData = useMemo(() => {
    const footEvaluated = mergeUniquePatients(
      r61?.totalPatients ?? [],
      r62?.totalPatients ?? [],
      r63?.totalPatients ?? [],
      r64?.totalPatients ?? []
    );
    const defs = [
      { key: 'F48', name: 'RAC vigente', covered: r48?.totalPatients ?? [], count: r48?.totals[0] ?? 0 },
      { key: 'F49', name: 'VFGe vigente', covered: r49?.totalPatients ?? [], count: r49?.totals[0] ?? 0 },
      { key: 'F50', name: 'RAC + VFGe', covered: r50?.totalPatients ?? [], count: r50?.totals[0] ?? 0 },
      { key: 'F59', name: 'LDL vigente', covered: r59?.totalPatients ?? [], count: r59?.totals[0] ?? 0 },
      { key: 'F51', name: 'Fondo de Ojo', covered: r51?.totalPatients ?? [], count: r51?.totals[0] ?? 0 },
      { key: 'F52', name: 'Podología', covered: r52?.totalPatients ?? [], count: r52?.totals[0] ?? 0 },
      { key: 'F53', name: 'ECG vigente', covered: r53?.totalPatients ?? [], count: r53?.totals[0] ?? 0 },
      { key: 'F61–64', name: 'Eval. Pie', covered: footEvaluated, count: footEvaluated.length },
    ];
    return defs.map((d) => ({
      ...d,
      coberturaPct: pct(d.count, totalDm2),
      missingCount: Math.max(0, totalDm2 - d.count),
    }));
  }, [r48, r49, r50, r51, r52, r53, r59, r61, r62, r63, r64, totalDm2]);

  // Secondary prevention comparison chart (IAM, ACV, Otras ECV)
  const secondaryPrevData = useMemo(() => {
    const iamTotal = r20?.totals[0] ?? 0;
    const acvTotal = r21?.totals[0] ?? 0;
    const ecvTotal = r22?.totals[0] ?? 0;
    return [
      {
        grupo: `IAM (n=${iamTotal})`,
        Antiagregante: pct(r37?.totals[0] ?? 0, iamTotal),
        Estatina: pct(r38?.totals[0] ?? 0, iamTotal),
        Tabaquismo: pct(r39?.totals[0] ?? 0, iamTotal),
      },
      {
        grupo: `ACV (n=${acvTotal})`,
        Antiagregante: pct(r40?.totals[0] ?? 0, acvTotal),
        Estatina: pct(r41?.totals[0] ?? 0, acvTotal),
        Tabaquismo: pct(r42?.totals[0] ?? 0, acvTotal),
      },
      {
        grupo: `Otras ECV (n=${ecvTotal})`,
        Antiagregante: pct(r34?.totals[0] ?? 0, ecvTotal),
        Estatina: pct(r35?.totals[0] ?? 0, ecvTotal),
        Tabaquismo: pct(r36?.totals[0] ?? 0, ecvTotal),
      },
    ];
  }, [r20, r21, r22, r34, r35, r36, r37, r38, r39, r40, r41, r42]);

  // ERC staging breakdown (F88..F95)
  const ercBreakdown = useMemo(() => {
    const defs = [
      { code: 'F88', label: 'S/ERC', row: r88, fill: '#10b981' },
      { code: 'F89', label: 'G1', row: r89, fill: '#0ea5e9' },
      { code: 'F90', label: 'G2', row: r90, fill: '#3b82f6' },
      { code: 'F91', label: 'G3a', row: r91, fill: '#6366f1' },
      { code: 'F92', label: 'G3b', row: r92, fill: '#f59e0b' },
      { code: 'F93', label: 'G4', row: r93, fill: '#f97316' },
      { code: 'F94', label: 'G5', row: r94, fill: '#e11d48' },
      { code: 'F95', label: 'Desconoce', row: r95, fill: '#94a3b8' },
    ];
    return defs.map((d) => ({
      code: d.code,
      etapa: d.label,
      count: d.row?.totals[0] ?? 0,
      pctTotal: pct(d.row?.totals[0] ?? 0, totalPscv),
      patients: d.row?.totalPatients ?? [],
      fill: d.fill,
    }));
  }, [r88, r89, r90, r91, r92, r93, r94, r95, totalPscv]);

  if (matrix.activePatientsEvaluated === 0) {
    return (
      <EmptyState
        title="Sin población activa evaluada en REM-P para este corte"
        description={`No se encontraron pacientes PSCV activos válidos al corte ${cutDate}. Importe el Tarjetero Cardiovascular en Carga SISMAULE o revise si todos los registros superaron los 11 meses 29 días de abandono.`}
        actionLabel="Abrir Matriz Oficial REM-P"
        onAction={() => onOpenMatrixSection('ALL')}
      />
    );
  }

  const allChecksPassed = matrix.consistencyChecks.every((c) => c.passed);
  const heartsPct = pct(r80?.totals[0] ?? 0, totalHta);
  const insulinGoalPct = pct(r55?.totals[0] ?? 0, r54?.totals[0] ?? 0);
  const overweightTotal = (r82?.totals[0] ?? 0) + (r83?.totals[0] ?? 0);
  const obesityTotal = (r84?.totals[0] ?? 0) + (r85?.totals[0] ?? 0);
  const dmHtaErcSubgroup = r12?.dmHtaPautaErcCount ?? 0;

  return (
    <div className="space-y-5">
      {/* Contextual summary strip without pill clutter */}
      <Surface className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tablero Ejecutivo REM-P4 {remYear} — Análisis de Cobertura, Brechas y Consistencia DEIS
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span>Corte {cutDate}</span>
            <span aria-hidden="true">·</span>
            <span>{totalPscv.toLocaleString('es-CL')} activos bajo control (F12)</span>
            <span aria-hidden="true">·</span>
            <span>{matrix.auditHighlights.abandonedOver11m29dCount} excluidos (&gt;11m 29d)</span>
            <span aria-hidden="true">·</span>
            <span>{matrix.auditHighlights.dm1ExcludedFromDm2Count} DM1 pura excluida</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusIndicator
            tone={allChecksPassed ? 'success' : 'warning'}
            label={
              allChecksPassed
                ? `Validación DEIS ${matrix.consistencyChecks.length}/${matrix.consistencyChecks.length}`
                : `Revisar reglas DEIS (${matrix.consistencyChecks.filter((c) => !c.passed).length})`
            }
          />
          <button
            type="button"
            onClick={() => onOpenMatrixSection('ALL')}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
          >
            <Table2 className="w-3.5 h-3.5" /> Matriz 12–96
          </button>
          <button
            type="button"
            onClick={onExportMethodologyPdf}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" /> Bases PDF
          </button>
          {canExportXlsx && onExportXlsx && (
            <button
              type="button"
              disabled={busy}
              onClick={onExportXlsx}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Exportar .xlsx
            </button>
          )}
        </div>
      </Surface>

      {/* SECTION 1: 4 National MINSAL Target & DEIS KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiCard
          title="Población Bajo Control (F12)"
          value={totalPscv.toLocaleString('es-CL')}
          subValue={`H ${r12?.totals[1] ?? 0} · M ${r12?.totals[2] ?? 0}`}
          tone="info"
          statusLabel={`RCV Alto: ${totalRcvAlto} (${pct(totalRcvAlto, totalPscv)}%)`}
          rightMeta={`ERC G1–5: ${r23?.totals[0] ?? 0}`}
          icon={<Users className="w-3.5 h-3.5" />}
          onClick={() =>
            r12 && onOpenDrilldown(`Fila 12 · Población Bajo Control PSCV (${r12.totals[0]})`, r12.totalPatients)
          }
        />

        <KpiCard
          title="Compensación HTA (<80 y ≥80a)"
          value={`${htaCompPct}%`}
          subValue={`${htaCompensatedPatients.length} / ${totalHta}`}
          tone={targetTone(htaTargetEval.status)}
          statusLabel={htaTargetEval.status}
          deltaLabel={
            htaTargetEval.gapPercent !== null
              ? `${htaTargetEval.gapPercent >= 0 ? '+' : ''}${htaTargetEval.gapPercent}% vs meta ${htaTargetEval.targetPercent}%`
              : undefined
          }
          positiveDelta={(htaTargetEval.gapPercent ?? 0) >= 0}
          rightMeta={`F28=${r28?.totals[0] ?? 0} · F29=${r29?.totals[0] ?? 0}`}
          progressPct={htaCompPct}
          icon={<HeartPulse className="w-3.5 h-3.5" />}
          onClick={() =>
            onOpenDrilldown(
              `Brecha HTA sin meta de PA vigente (${Math.max(0, totalHta - htaCompensatedPatients.length)})`,
              findGapPatients(r16, [r28, r29])
            )
          }
        />

        <KpiCard
          title="Compensación DM2 (<80 y ≥80a)"
          value={`${dm2CompPct}%`}
          subValue={`${dm2CompensatedPatients.length}/${totalDm2} · F32 ${tripleMetaPct}%`}
          tone={targetTone(dm2TargetEval.status)}
          statusLabel={`Triple Meta F32: ${tripleMetaPct}%`}
          deltaLabel={
            dm2TargetEval.gapPercent !== null
              ? `${dm2TargetEval.gapPercent >= 0 ? '+' : ''}${dm2TargetEval.gapPercent}% vs meta ${dm2TargetEval.targetPercent}%`
              : undefined
          }
          positiveDelta={(dm2TargetEval.gapPercent ?? 0) >= 0}
          rightMeta={`F30=${r30?.totals[0] ?? 0} · F31=${r31?.totals[0] ?? 0}`}
          progressPct={dm2CompPct}
          icon={<Activity className="w-3.5 h-3.5" />}
          onClick={() =>
            onOpenDrilldown(
              `Brecha DM2 sin meta HbA1c vigente (${Math.max(0, totalDm2 - dm2CompensatedPatients.length)})`,
              findGapPatients(r17, [r30, r31])
            )
          }
        />

        <KpiCard
          title="RCV Alto con LDL < 70 (F33)"
          value={`${ldlHighRiskPct}%`}
          subValue={`${r33?.totals[0] ?? 0} / ${totalRcvAlto}`}
          tone={ldlHighRiskPct >= 50 ? 'success' : ldlHighRiskPct >= 30 ? 'warning' : 'danger'}
          statusLabel="Fila auditada DEIS (únicos)"
          rightMeta={`Brecha: ${Math.max(0, totalRcvAlto - (r33?.totals[0] ?? 0))}`}
          progressPct={ldlHighRiskPct}
          icon={<Stethoscope className="w-3.5 h-3.5" />}
          onClick={() =>
            onOpenDrilldown(
              `Brecha F33 · RCV Alto sin LDL < 70 mg/dL vigente (${Math.max(0, totalRcvAlto - (r33?.totals[0] ?? 0))})`,
              findGapPatients(r15, [r33])
            )
          }
        />
      </div>

      {/* SECTION 2: Interactive 14-Band REM-P4 Demographic Pyramid + Equity Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Surface className="p-4 xl:col-span-2 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pirámide Demográfica REM-P4 (14 Tramos Quinquenales F–AG)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pyramidTarget.label} · {pyramidTarget.total.toLocaleString('es-CL')} personas (H{' '}
                {pyramidTarget.maleCount} · M {pyramidTarget.femaleCount})
              </p>
            </div>
            <select
              value={pyramidChoice}
              onChange={(e) => setPyramidChoice(e.target.value as PyramidChoiceId)}
              aria-label="Seleccionar indicador para pirámide REM-P4"
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              {PYRAMID_ROW_CHOICES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={pyramidTarget.data}
                layout="vertical"
                stackOffset="sign"
                margin={{ top: 4, right: 20, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} horizontal={false} />
                <XAxis
                  type="number"
                  domain={[-maxPyramidVal, maxPyramidVal]}
                  tickFormatter={(v) => String(Math.abs(Number(v)))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="band"
                  width={64}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine x={0} stroke="#64748b" strokeOpacity={0.45} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const normalized = payload.map((item) => ({
                      name: item.name !== undefined ? String(item.name) : undefined,
                      value: Math.abs(Number(item.value ?? 0)),
                      color: item.color,
                    }));
                    return <ChartTooltip active={active} payload={normalized} label={`Tramo ${label}`} unit=" pers." />;
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="Hombres"
                  stackId="sex"
                  fill="#0284c7"
                  radius={[4, 0, 0, 4]}
                  className="cursor-pointer"
                  onClick={(_bar, idx) => {
                    const rowItem = pyramidTarget.data[idx];
                    if (rowItem) {
                      const list = pyramidTarget.getBandPatients(rowItem.bandIdx).m;
                      if (list.length > 0) {
                        onOpenDrilldown(
                          `${pyramidTarget.label} · ${rowItem.band} Hombres (${list.length})`,
                          list
                        );
                      }
                    }
                  }}
                />
                <Bar
                  dataKey="Mujeres"
                  stackId="sex"
                  fill="#e11d48"
                  radius={[0, 4, 4, 0]}
                  className="cursor-pointer"
                  onClick={(_bar, idx) => {
                    const rowItem = pyramidTarget.data[idx];
                    if (rowItem) {
                      const list = pyramidTarget.getBandPatients(rowItem.bandIdx).f;
                      if (list.length > 0) {
                        onOpenDrilldown(
                          `${pyramidTarget.label} · ${rowItem.band} Mujeres (${list.length})`,
                          list
                        );
                      }
                    }
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            <span>Haga clic en cualquier barra por tramo etario para abrir su nómina nominal.</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pyramidTarget.malePatients.length === 0}
                onClick={() =>
                  onOpenDrilldown(
                    `${pyramidTarget.label} · Hombres (${pyramidTarget.malePatients.length})`,
                    pyramidTarget.malePatients
                  )
                }
                className="font-mono tabular-nums text-sky-700 dark:text-sky-400 hover:underline disabled:opacity-40 whitespace-nowrap"
              >
                Ver H ({pyramidTarget.maleCount})
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                disabled={pyramidTarget.femalePatients.length === 0}
                onClick={() =>
                  onOpenDrilldown(
                    `${pyramidTarget.label} · Mujeres (${pyramidTarget.femalePatients.length})`,
                    pyramidTarget.femalePatients
                  )
                }
                className="font-mono tabular-nums text-rose-700 dark:text-rose-400 hover:underline disabled:opacity-40 whitespace-nowrap"
              >
                Ver M ({pyramidTarget.femaleCount})
              </button>
            </div>
          </div>
        </Surface>

        {/* Equity & Priority Subgroups Column */}
        <Surface className="p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Equidad 2026 y Distribución RCV
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Columnas oficiales AH–AL del indicador seleccionado y composición RCV
              </p>
            </div>

            {/* RCV Composition Stacked Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Estratificación RCV (F13 + F14 + F15)
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {totalPscv} total
                </span>
              </div>
              <div className="h-3 w-full rounded-md overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                {totalPscv > 0 && (
                  <>
                    <button
                      type="button"
                      title={`F13 RCV Bajo: ${r13?.totals[0] ?? 0}`}
                      onClick={() =>
                        r13 && onOpenDrilldown(`Fila 13 · RCV Bajo (${r13.totals[0]})`, r13.totalPatients)
                      }
                      style={{ width: `${pct(r13?.totals[0] ?? 0, totalPscv)}%` }}
                      className="bg-emerald-500 hover:opacity-85 transition-opacity"
                    />
                    <button
                      type="button"
                      title={`F14 RCV Moderado: ${r14?.totals[0] ?? 0}`}
                      onClick={() =>
                        r14 && onOpenDrilldown(`Fila 14 · RCV Moderado (${r14.totals[0]})`, r14.totalPatients)
                      }
                      style={{ width: `${pct(r14?.totals[0] ?? 0, totalPscv)}%` }}
                      className="bg-amber-500 hover:opacity-85 transition-opacity"
                    />
                    <button
                      type="button"
                      title={`F15 RCV Alto: ${r15?.totals[0] ?? 0}`}
                      onClick={() =>
                        r15 && onOpenDrilldown(`Fila 15 · RCV Alto (${r15.totals[0]})`, r15.totalPatients)
                      }
                      style={{ width: `${pct(r15?.totals[0] ?? 0, totalPscv)}%` }}
                      className="bg-rose-600 hover:opacity-85 transition-opacity"
                    />
                  </>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono tabular-nums">
                <button
                  type="button"
                  onClick={() => r13 && onOpenDrilldown(`Fila 13 · RCV Bajo (${r13.totals[0]})`, r13.totalPatients)}
                  className="text-left text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  Bajo: {r13?.totals[0] ?? 0} ({pct(r13?.totals[0] ?? 0, totalPscv)}%)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    r14 && onOpenDrilldown(`Fila 14 · RCV Moderado (${r14.totals[0]})`, r14.totalPatients)
                  }
                  className="text-center text-amber-700 dark:text-amber-400 hover:underline"
                >
                  Mod: {r14?.totals[0] ?? 0} ({pct(r14?.totals[0] ?? 0, totalPscv)}%)
                </button>
                <button
                  type="button"
                  onClick={() => r15 && onOpenDrilldown(`Fila 15 · RCV Alto (${r15.totals[0]})`, r15.totalPatients)}
                  className="text-right text-rose-700 dark:text-rose-400 hover:underline"
                >
                  Alto: {r15?.totals[0] ?? 0} ({pct(r15?.totals[0] ?? 0, totalPscv)}%)
                </button>
              </div>
            </div>

            {/* Equity rows (AH..AL) */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-1 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">
                    Pueblos Originarios (Cols AH–AI)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Excluye migrantes según regla DEIS pág. 81
                  </div>
                </div>
                <button
                  type="button"
                  disabled={pyramidTarget.indigenousM.length + pyramidTarget.indigenousF.length === 0}
                  onClick={() => {
                    const list = mergeUniquePatients(pyramidTarget.indigenousM, pyramidTarget.indigenousF);
                    onOpenDrilldown(`${pyramidTarget.label} · Pueblos Originarios (${list.length})`, list);
                  }}
                  className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400 hover:underline disabled:opacity-40 whitespace-nowrap"
                >
                  {pyramidTarget.indigenousM.length + pyramidTarget.indigenousF.length} (H{' '}
                  {pyramidTarget.indigenousM.length} · M {pyramidTarget.indigenousF.length})
                </button>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">
                    Población Migrante (Cols AJ–AK)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sobre indicador activo ({pyramidChoice === '84_85' ? 'F84+85' : `F${pyramidChoice}`})
                  </div>
                </div>
                <button
                  type="button"
                  disabled={pyramidTarget.migrantsM.length + pyramidTarget.migrantsF.length === 0}
                  onClick={() => {
                    const list = mergeUniquePatients(pyramidTarget.migrantsM, pyramidTarget.migrantsF);
                    onOpenDrilldown(`${pyramidTarget.label} · Migrantes (${list.length})`, list);
                  }}
                  className="font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-400 hover:underline disabled:opacity-40 whitespace-nowrap"
                >
                  {pyramidTarget.migrantsM.length + pyramidTarget.migrantsF.length} (H{' '}
                  {pyramidTarget.migrantsM.length} · M {pyramidTarget.migrantsF.length})
                </button>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">
                    Subgrupo DM2 + HTA con Pauta ERC (Col AL)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Comorbilidad dual con tamizaje renal completo
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!r12?.dmHtaPautaErcPatients?.length}
                  onClick={() =>
                    r12?.dmHtaPautaErcPatients &&
                    onOpenDrilldown(
                      `Subgrupo Col AL · DM2 + HTA con Pauta ERC (${dmHtaErcSubgroup})`,
                      r12.dmHtaPautaErcPatients
                    )
                  }
                  className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 hover:underline disabled:opacity-40 whitespace-nowrap"
                >
                  {dmHtaErcSubgroup} ({pct(dmHtaErcSubgroup, totalPscv)}%)
                </button>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">
                    Protocolo HEARTS en HTA (F80 / F16)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Adherencia algoritmo estandarizado
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!r80?.totalPatients.length}
                  onClick={() =>
                    r80 &&
                    onOpenDrilldown(`Fila 80 · HTA en Protocolo HEARTS (${r80.totals[0]})`, r80.totalPatients)
                  }
                  className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-40 whitespace-nowrap"
                >
                  {r80?.totals[0] ?? 0} / {totalHta} ({heartsPct}%)
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Triple Meta DM2 (F32): <strong className="font-mono text-slate-900 dark:text-slate-100">{r32?.totals[0] ?? 0}</strong> ({tripleMetaPct}%)
            </span>
            <button
              type="button"
              onClick={() => onOpenMatrixSection('SECCION_B')}
              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium hover:underline whitespace-nowrap"
            >
              Ir a Sección B <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </Surface>
      </div>

      {/* SECTION 3: Radar de Brechas Clínicas Accionables ("¿A quién rescatar hoy?") */}
      <Surface className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Radar de Brechas Clínicas Accionables (Rescate Nominal REM-P)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Diferencias exactas entre denominador y numerador REM-P4 para gestión directa de agenda y seguimiento
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 text-xs">
            {(
              [
                { id: 'ALL', label: `Todas (${clinicalGaps.length})` },
                {
                  id: 'CRITICAS',
                  label: `Críticas (${clinicalGaps.filter((g) => g.category === 'CRITICAS').length})`,
                },
                {
                  id: 'PREVENTIVAS',
                  label: `Preventivas (${clinicalGaps.filter((g) => g.category === 'PREVENTIVAS').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGapFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
                  gapFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {visibleGaps.length === 0 ? (
          <div className="py-6 text-center text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            Sin brechas activas en esta categoría al corte {cutDate}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleGaps.map((gap) => {
              const gapRate = pct(gap.patients.length, gap.denominator);
              return (
                <div
                  key={gap.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <StatusIndicator
                        tone={gap.tone}
                        label={gap.category === 'CRITICAS' ? 'Prioridad alta' : 'Brecha metas'}
                      />
                      <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {gap.rowRef}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {gap.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {gap.subtitle}
                      {gap.denominator > 0 ? ` · Representa ${gapRate}% del subgrupo` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {gap.denominator > 0 && (
                      <div className="hidden md:flex items-center gap-2 w-28" title={`${gapRate}% del subgrupo`}>
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              gap.category === 'CRITICAS'
                                ? 'bg-rose-600 dark:bg-rose-500'
                                : 'bg-amber-500 dark:bg-amber-400'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(4, gapRate))}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 w-9 text-right">
                          {gapRate}%
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenMatrixSection(gap.section, gap.searchHint)}
                      className="h-7 px-2.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
                    >
                      Ver fila
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDrilldown(`${gap.rowRef} · ${gap.title} (${gap.patients.length})`, gap.patients)
                      }
                      className={`h-7 px-3 text-xs font-semibold font-mono tabular-nums rounded-lg whitespace-nowrap transition-colors ${
                        gap.category === 'CRITICAS'
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-slate-900 text-white dark:bg-indigo-600 hover:opacity-90'
                      }`}
                    >
                      Rescatar {gap.patients.length}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Surface>

      {/* SECTION 4: Diabetes Annual Screening + Secondary Prevention Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cobertura de Tamizajes Anuales DM2 (Filas 48–64)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Vigencia &le; 12 meses sobre {totalDm2} personas DM2 (clic en barra para ver faltantes)
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
              Insulina en meta: {insulinGoalPct}% ({r55?.totals[0] ?? 0}/{r54?.totals[0] ?? 0})
            </span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dmScreeningData} layout="vertical" margin={{ top: 4, right: 20, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={92}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const rowItem = payload[0]?.payload as (typeof dmScreeningData)[number] | undefined;
                    if (!rowItem) return null;
                    return (
                      <ChartTooltip
                        active={active}
                        label={`${rowItem.key} · ${rowItem.name}`}
                        payload={[
                          { name: 'Cobertura', value: `${rowItem.coberturaPct}% (${rowItem.count}/${totalDm2})`, color: '#4f46e5' },
                          { name: 'Sin examen vigente', value: rowItem.missingCount, color: '#e11d48' },
                        ]}
                      />
                    );
                  }}
                />
                <Bar
                  dataKey="coberturaPct"
                  name="Cobertura"
                  radius={[0, 6, 6, 0]}
                  className="cursor-pointer"
                  onClick={(_bar, idx) => {
                    const item = dmScreeningData[idx];
                    if (item && r17) {
                      const coveredIds = new Set(item.covered.map((p) => p.id));
                      const missing = r17.totalPatients.filter((p) => !coveredIds.has(p.id));
                      onOpenDrilldown(
                        `DM2 sin ${item.name} vigente (${missing.length})`,
                        missing.length > 0 ? missing : item.covered
                      );
                    }
                  }}
                >
                  {dmScreeningData.map((d) => (
                    <Cell
                      key={d.key}
                      fill={d.coberturaPct >= 75 ? '#10b981' : d.coberturaPct >= 50 ? '#4f46e5' : '#f59e0b'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Prevención Secundaria Cardiovascular (Filas 34–42)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cobertura de Antiagregante, Estatina y Tabaquismo activo en IAM, ACV y otras ECV
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenMatrixSection('SECCION_B')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
            >
              Ver filas 34–42
            </button>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={secondaryPrevData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} vertical={false} />
                <XAxis dataKey="grupo" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip unit="%" />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Antiagregante" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Estatina" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Tabaquismo" fill="#e11d48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>

      {/* SECTION 5: Renal Staging ERC (F88–95), Nutrition/Habits (F82–87) & DEIS Rules Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Surface className="p-4 lg:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Clasificación Renal ERC (Filas 88–95) y Estado Nutricional (Filas 82–87)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total clasificación ERC: {matrix.auditHighlights.row96TotalErcClassification} / {totalPscv} (Regla R.3) · Clic en etapa para ver nómina
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>Sobrepeso: {overweightTotal}</span>
              <span>·</span>
              <span>Obesidad: {obesityTotal}</span>
              <span>·</span>
              <span>Tabaco: {r87?.totals[0] ?? 0}</span>
              <span>·</span>
              <span>Act. Física: {r86?.totals[0] ?? 0}</span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ercBreakdown} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} vertical={false} />
                <XAxis dataKey="etapa" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const item = payload[0]?.payload as (typeof ercBreakdown)[number] | undefined;
                    if (!item) return null;
                    return (
                      <ChartTooltip
                        active={active}
                        label={`${item.code} · Etapa ${item.etapa}`}
                        payload={[
                          { name: 'Personas', value: `${item.count} (${item.pctTotal}%)`, color: item.fill },
                        ]}
                      />
                    );
                  }}
                />
                <Bar
                  dataKey="count"
                  name="Personas"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(_bar, idx) => {
                    const item = ercBreakdown[idx];
                    if (item && item.patients.length > 0) {
                      onOpenDrilldown(`${item.code} · ERC ${item.etapa} (${item.count})`, item.patients);
                    }
                  }}
                >
                  {ercBreakdown.map((item) => (
                    <Cell key={item.code} fill={item.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Semáforo Pre-Envío DEIS
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
              {matrix.consistencyChecks.filter((c) => c.passed).length}/{matrix.consistencyChecks.length}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {matrix.consistencyChecks.map((chk) => (
              <div key={chk.id} className="py-2 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {chk.ruleCode}
                  </span>
                  <StatusIndicator
                    tone={chk.passed ? 'success' : 'warning'}
                    label={chk.passed ? 'Cumple' : 'Revisar'}
                  />
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {chk.detail}
                </div>
              </div>
            ))}
          </div>

          {(matrix.auditHighlights.unclassifiedRcvCount > 0 ||
            matrix.auditHighlights.expiredControlOver365Count > 0) && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-amber-700 dark:text-amber-300 space-y-1">
              {matrix.auditHighlights.unclassifiedRcvCount > 0 && (
                <div className="flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{matrix.auditHighlights.unclassifiedRcvCount} activos sin RCV clasificado</span>
                </div>
              )}
              {matrix.auditHighlights.expiredControlOver365Count > 0 && (
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {matrix.auditHighlights.expiredControlOver365Count} controles vencidos (&gt;365 días)
                  </span>
                </div>
              )}
              {allChecksPassed && (
                <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Cuadratura matemática DEIS validada</span>
                </div>
              )}
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}

import { InstitutionalTarget, RoleDefinition } from './types';

export type StandardTargetIndicatorCode =
  | 'COMP_HTA'
  | 'COMP_DM2'
  | 'TAM_RENAL'
  | 'EVAL_PIE'
  | 'TAM_RETINO'
  | 'COMP_LDL';

export interface StandardTargetTemplate {
  indicatorCode: StandardTargetIndicatorCode;
  indicatorName: string;
  shortLabel: string;
  defaultTargetPercent: number;
  defaultNormativeSource: string;
  description: string;
}

export const STANDARD_INSTITUTIONAL_TARGETS: StandardTargetTemplate[] = [
  {
    indicatorCode: 'COMP_HTA',
    indicatorName: 'Compensación Hipertensión Arterial',
    shortLabel: 'Compensación HTA',
    defaultTargetPercent: 72,
    defaultNormativeSource: 'Metas Sanitarias APS / IAAPS Servicio de Salud Maule',
    description: 'PA < 140/90 mmHg (< 150/90 mmHg en ≥ 80 años) sobre población activa con HTA.',
  },
  {
    indicatorCode: 'COMP_DM2',
    indicatorName: 'Compensación Diabetes Mellitus Tipo 2',
    shortLabel: 'Compensación DM2 (HbA1c)',
    defaultTargetPercent: 65,
    defaultNormativeSource: 'Metas Sanitarias APS / IAAPS Servicio de Salud Maule',
    description: 'HbA1c < 7.0% (< 8.0% en ≥ 80 años) vigente ≤ 12 meses sobre población activa con DM2.',
  },
  {
    indicatorCode: 'TAM_RENAL',
    indicatorName: 'Evaluación Renal Anual Completa (VFGe + RAC)',
    shortLabel: 'Tamizaje Renal (VFGe+RAC)',
    defaultTargetPercent: 80,
    defaultNormativeSource: 'Vía Clínica ERC MINSAL / Compromiso Local',
    description: 'Tamizaje anual vigente con VFGe y razón albúmina/creatinina (RAC) en población bajo control.',
  },
  {
    indicatorCode: 'EVAL_PIE',
    indicatorName: 'Evaluación Vigente de Pie Diabético',
    shortLabel: 'Evaluación Pie Diabético',
    defaultTargetPercent: 85,
    defaultNormativeSource: 'Orientación Técnica PSCV MINSAL',
    description: 'Evaluación de riesgo de ulceración de pie diabético vigente en población activa con DM2.',
  },
  {
    indicatorCode: 'TAM_RETINO',
    indicatorName: 'Tamizaje Retinopatía Diabética (Fondo de Ojo)',
    shortLabel: 'Tamizaje Retinopatía',
    defaultTargetPercent: 80,
    defaultNormativeSource: 'Orientación Técnica PSCV / GES DM2 MINSAL',
    description: 'Fondo de ojo / retinografía vigente en población activa con DM2.',
  },
  {
    indicatorCode: 'COMP_LDL',
    indicatorName: 'Compensación Colesterol LDL según Riesgo CV',
    shortLabel: 'Compensación LDL',
    defaultTargetPercent: 60,
    defaultNormativeSource: 'Orientación Técnica PSCV / Protocolo HEARTS MINSAL',
    description: 'Colesterol LDL en meta terapéutica vigente según nivel de riesgo cardiovascular.',
  },
];

export const STANDARD_TARGET_CODES: StandardTargetIndicatorCode[] = STANDARD_INSTITUTIONAL_TARGETS.map(
  (t) => t.indicatorCode
);

export function canManageInstitutionalTargets(roleDef?: RoleDefinition | null): boolean {
  if (!roleDef) return false;
  return Boolean(roleDef.canManageRules || roleDef.code === 'DIRECCION');
}

/**
 * Resolves the effective list of institutional targets for a given establishment,
 * prioritizing institution-specific records, falling back to any existing target
 * for the same indicator code, and finally completing missing standard indicators
 * with MINSAL / IAAPS default targets.
 */
export function resolveScopedTargets(
  targets: InstitutionalTarget[],
  institutionId?: string,
  fallbackYear = 2026
): InstitutionalTarget[] {
  const effectiveInst = institutionId && institutionId !== 'ALL' ? institutionId : undefined;
  const resolved: InstitutionalTarget[] = [];

  for (const tpl of STANDARD_INSTITUTIONAL_TARGETS) {
    const exact = effectiveInst
      ? targets.find((t) => t.institutionId === effectiveInst && t.indicatorCode === tpl.indicatorCode)
      : undefined;
    const anyExisting = targets.find((t) => t.indicatorCode === tpl.indicatorCode);
    const chosen = exact ?? anyExisting;

    if (chosen) {
      resolved.push(chosen);
    } else {
      resolved.push({
        id: `tgt-default-${effectiveInst || 'global'}-${tpl.indicatorCode.toLowerCase()}`,
        institutionId: effectiveInst || 'inst-curepto',
        indicatorCode: tpl.indicatorCode,
        indicatorName: tpl.indicatorName,
        targetPercent: tpl.defaultTargetPercent,
        periodYear: fallbackYear,
        normativeSource: tpl.defaultNormativeSource,
      });
    }
  }

  // Preserve any custom/extra indicator codes already stored for this institution
  const standardSet = new Set<string>(STANDARD_TARGET_CODES);
  for (const t of targets) {
    if (standardSet.has(t.indicatorCode)) continue;
    if (!effectiveInst || t.institutionId === effectiveInst) {
      resolved.push(t);
    }
  }

  return resolved;
}

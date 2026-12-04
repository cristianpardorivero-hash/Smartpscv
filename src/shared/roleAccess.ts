import { RoleCode } from '../shared/types';

export type AllowedModuleKey =
  | 'dashboard'
  | 'prioridades'
  | 'pacientes'
  | 'agenda'
  | 'continuidad'
  | 'examenes'
  | 'farmacia'
  | 'derivaciones'
  | 'programacion'
  | 'ges'
  | 'poblacional'
  | 'cohortes'
  | 'copilot'
  | 'simulador'
  | 'rem'
  | 'importaciones'
  | 'calidad'
  | 'biblioteca'
  | 'reglas'
  | 'usuarios'
  | 'auditoria'
  | 'privacidad'
  | 'configuracion';

export const ROLE_ALLOWED_MODULES: Record<RoleCode, AllowedModuleKey[]> = {
  ADMIN_INSTITUCIONAL: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'farmacia', 'derivaciones', 'programacion', 'ges',
    'poblacional', 'cohortes', 'copilot', 'simulador', 'rem',
    'importaciones', 'calidad', 'biblioteca', 'reglas', 'usuarios',
    'auditoria', 'privacidad', 'configuracion'
  ],
  DIRECCION: [
    'dashboard', 'prioridades', 'pacientes', 'continuidad',
    'examenes', 'ges', 'poblacional', 'cohortes', 'copilot',
    'simulador', 'rem', 'biblioteca', 'auditoria', 'privacidad', 'configuracion'
  ],
  REFERENTE_PSCV: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'farmacia', 'derivaciones', 'programacion', 'ges',
    'poblacional', 'cohortes', 'copilot', 'simulador', 'rem',
    'importaciones', 'calidad', 'biblioteca', 'reglas', 'usuarios',
    'auditoria', 'privacidad', 'configuracion'
  ],
  MEDICO: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'farmacia', 'derivaciones', 'programacion', 'ges',
    'poblacional', 'cohortes', 'copilot', 'simulador', 'rem', 'biblioteca'
  ],
  ENFERMERIA: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'farmacia', 'derivaciones', 'programacion', 'ges',
    'poblacional', 'cohortes', 'copilot', 'simulador', 'rem', 'biblioteca'
  ],
  NUTRICIONISTA: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'farmacia', 'programacion', 'ges',
    'poblacional', 'cohortes', 'copilot', 'simulador', 'biblioteca'
  ],
  PODOLOGIA: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'ges', 'cohortes', 'biblioteca'
  ],
  QUIMICO_FARMACEUTICO: [
    'dashboard', 'prioridades', 'pacientes', 'farmacia', 'examenes',
    'poblacional', 'cohortes', 'simulador', 'rem', 'importaciones', 'biblioteca'
  ],
  PROFESIONAL_ECICEP: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad',
    'examenes', 'farmacia', 'derivaciones', 'ges',
    'poblacional', 'cohortes', 'copilot', 'simulador', 'biblioteca'
  ],
  SOME: [
    'dashboard', 'prioridades', 'pacientes', 'agenda', 'continuidad'
  ],
  ESTADISTICA: [
    'dashboard', 'prioridades', 'pacientes', 'examenes',
    'poblacional', 'cohortes', 'rem', 'importaciones', 'calidad', 'biblioteca'
  ],
  AUDITOR: [
    'dashboard', 'pacientes', 'examenes', 'poblacional', 'cohortes',
    'rem', 'biblioteca', 'auditoria', 'privacidad'
  ],
  CONSULTA_AUTORIZADA: [
    'dashboard', 'pacientes', 'poblacional', 'cohortes', 'biblioteca'
  ],
};

export function isModuleAllowedForRole(roleCode: RoleCode, moduleKey: string): boolean {
  const allowed = ROLE_ALLOWED_MODULES[roleCode];
  if (!allowed) return true;
  return allowed.includes(moduleKey as AllowedModuleKey);
}

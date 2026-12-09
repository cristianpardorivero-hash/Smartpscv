import { AllowedModuleKey, RoleCode, RoleDefinition } from './types';
import { ROLES_CATALOG } from './roles';

export type { AllowedModuleKey };

export interface ModuleCatalogItem {
  key: AllowedModuleKey;
  label: string;
  groupId: 'general' | 'asistencial' | 'inteligencia' | 'admin';
  groupLabel: string;
  description: string;
}

export const ALL_MODULES_CATALOG: ModuleCatalogItem[] = [
  { key: 'dashboard', label: 'Dashboard', groupId: 'general', groupLabel: 'Gestión General', description: 'Resumen poblacional y vigilancia cardiovascular' },
  { key: 'prioridades', label: 'Centro de prioridades', groupId: 'general', groupLabel: 'Gestión General', description: 'Alertas clínicas y gestión de necesidades abiertas' },
  { key: 'pacientes', label: 'Gestión de pacientes', groupId: 'general', groupLabel: 'Gestión General', description: 'Nómina nominal PSCV/ECICEP y ficha longitudinal' },
  { key: 'agenda', label: 'Citas y agenda', groupId: 'general', groupLabel: 'Gestión General', description: 'Flujo Kanban y programación de controles' },
  { key: 'continuidad', label: 'Continuidad del cuidado', groupId: 'general', groupLabel: 'Gestión General', description: 'Rescate de inasistentes y seguimiento telefónico' },

  { key: 'examenes', label: 'Exámenes y prestaciones', groupId: 'asistencial', groupLabel: 'Gestión Asistencial', description: 'Vigencia de laboratorio, fondo de ojo y pie diabético' },
  { key: 'farmacia', label: 'Farmacia y FOFAR', groupId: 'asistencial', groupLabel: 'Gestión Asistencial', description: 'Dispensación, adherencia, recetas y alertas PRM' },
  { key: 'derivaciones', label: 'Gestión de derivaciones', groupId: 'asistencial', groupLabel: 'Gestión Asistencial', description: 'Interconsultas y seguimiento de especialidad' },
  { key: 'programacion', label: 'Programación asistencial', groupId: 'asistencial', groupLabel: 'Gestión Asistencial', description: 'Brechas de oferta y demanda de controles' },
  { key: 'ges', label: 'Garantías GES', groupId: 'asistencial', groupLabel: 'Gestión Asistencial', description: 'Seguimiento de garantías explícitas HTA/DM2' },

  { key: 'poblacional', label: 'Análisis poblacional', groupId: 'inteligencia', groupLabel: 'Inteligencia Sanitaria', description: 'Estratificación de riesgo y comparativas territoriales' },
  { key: 'cohortes', label: 'Cohortes clínicas', groupId: 'inteligencia', groupLabel: 'Inteligencia Sanitaria', description: 'Segmentación y seguimiento de grupos prioritarios' },
  { key: 'copilot', label: 'Inteligencia artificial', groupId: 'inteligencia', groupLabel: 'Inteligencia Sanitaria', description: 'Asistente de consultas clínicas y analíticas' },
  { key: 'simulador', label: 'Simulador de metas', groupId: 'inteligencia', groupLabel: 'Inteligencia Sanitaria', description: 'Proyección de impacto en compensación y metas' },
  { key: 'rem', label: 'Reportes REM', groupId: 'inteligencia', groupLabel: 'Inteligencia Sanitaria', description: 'Matrices oficiales REM-P4 y cierres estadísticos' },

  { key: 'importaciones', label: 'Importaciones', groupId: 'admin', groupLabel: 'Administración', description: 'Carga masiva de tarjeteros y archivos Excel' },
  { key: 'calidad', label: 'Calidad de información', groupId: 'admin', groupLabel: 'Administración', description: 'Detección y resolución de inconsistencias de registro' },
  { key: 'biblioteca', label: 'Biblioteca normativa', groupId: 'admin', groupLabel: 'Administración', description: 'Documentos MINSAL/DEIS y marco legal vigente' },
  { key: 'reglas', label: 'Motor de reglas clínicas', groupId: 'admin', groupLabel: 'Administración', description: 'Criterios clínicos, metas REM y simulador de reglas' },
  { key: 'usuarios', label: 'Usuarios y permisos', groupId: 'admin', groupLabel: 'Administración', description: 'Cuentas, perfiles RBAC y acceso a módulos' },
  { key: 'auditoria', label: 'Auditoría', groupId: 'admin', groupLabel: 'Administración', description: 'Bitácora inmutable SHA-256 de accesos y acciones' },
  { key: 'privacidad', label: 'Privacidad, ARCOP y Brechas', groupId: 'admin', groupLabel: 'Administración', description: 'Gobernanza Ley 21.719, derechos ARCOP e incidentes' },
  { key: 'configuracion', label: 'Configuración institucional', groupId: 'admin', groupLabel: 'Administración', description: 'Parámetros de base de datos y establecimiento' },
];

export const ALL_MODULE_KEYS: AllowedModuleKey[] = ALL_MODULES_CATALOG.map((m) => m.key);

export type RolePermissionKey =
  | 'canViewClinicalDetail'
  | 'canEditClinical'
  | 'canManageAppointments'
  | 'canExportNominal'
  | 'canManageRules'
  | 'canImportData'
  | 'canViewAudit'
  | 'canManageUsers'
  | 'canCloseREM';

export const ROLE_PERMISSION_META: Array<{
  key: RolePermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'canViewClinicalDetail',
    label: 'Ver detalle clínico',
    description: 'Acceso a laboratorios, signos vitales, diagnósticos y fármacos de la ficha.',
  },
  {
    key: 'canEditClinical',
    label: 'Registrar / editar datos clínicos',
    description: 'Permite ingresar controles, exámenes, pie diabético, fondo de ojo y ECICEP.',
  },
  {
    key: 'canManageAppointments',
    label: 'Gestionar citas y rescates',
    description: 'Agendar, reprogramar controles y registrar intentos de rescate.',
  },
  {
    key: 'canExportNominal',
    label: 'Exportar nóminas nominales',
    description: 'Descargar planillas Excel nominales con marca de agua y trazabilidad.',
  },
  {
    key: 'canManageRules',
    label: 'Administrar reglas clínicas',
    description: 'Crear, validar, activar o suspender reglas del motor y documentos normativos.',
  },
  {
    key: 'canImportData',
    label: 'Importar archivos masivos',
    description: 'Cargar planillas Excel de tarjeteros y consolidar registros clínicos.',
  },
  {
    key: 'canViewAudit',
    label: 'Ver auditoría y gobernanza',
    description: 'Consultar bitácora SHA-256, solicitudes ARCOP e incidentes de seguridad.',
  },
  {
    key: 'canManageUsers',
    label: 'Administrar usuarios y roles',
    description: 'Crear cuentas, suspender usuarios, definir claves y editar perfiles RBAC.',
  },
  {
    key: 'canCloseREM',
    label: 'Cerrar cortes REM',
    description: 'Emitir y consolidar cierres oficiales de matrices REM-P4.',
  },
];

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

export type RoleOverrideRecord = Partial<
  Pick<
    RoleDefinition,
    | 'description'
    | 'canEditClinical'
    | 'canManageAppointments'
    | 'canExportNominal'
    | 'canManageRules'
    | 'canImportData'
    | 'canViewAudit'
    | 'canManageUsers'
    | 'canCloseREM'
    | 'canViewClinicalDetail'
    | 'allowedModules'
  >
>;

export function sanitizeAllowedModules(
  roleCode: RoleCode,
  modules: readonly string[] | undefined
): AllowedModuleKey[] {
  const validSet = new Set<string>(ALL_MODULE_KEYS);
  const base = Array.isArray(modules) ? modules : ROLE_ALLOWED_MODULES[roleCode] || ['dashboard'];
  const dedup = new Set<AllowedModuleKey>();
  for (const m of base) {
    if (validSet.has(m)) {
      dedup.add(m as AllowedModuleKey);
    }
  }
  // Every role always keeps access to Dashboard so users are never stranded on an empty shell
  dedup.add('dashboard');
  // Anti-lockout invariant: Institutional Admin always keeps Usuarios & Configuración access
  if (roleCode === 'ADMIN_INSTITUCIONAL') {
    dedup.add('usuarios');
    dedup.add('auditoria');
    dedup.add('configuracion');
  }
  return ALL_MODULE_KEYS.filter((k) => dedup.has(k));
}

export function buildEffectiveRoleDefinition(
  roleCode: RoleCode,
  override?: RoleOverrideRecord | null
): RoleDefinition {
  const base = ROLES_CATALOG[roleCode] || ROLES_CATALOG.CONSULTA_AUTORIZADA;
  const defaultModules = sanitizeAllowedModules(base.code, ROLE_ALLOWED_MODULES[base.code]);

  if (!override) {
    return {
      ...base,
      allowedModules: defaultModules,
      isCustomized: false,
    };
  }

  const merged: RoleDefinition = {
    ...base,
    description:
      typeof override.description === 'string' && override.description.trim().length > 0
        ? override.description.trim()
        : base.description,
    canEditClinical:
      typeof override.canEditClinical === 'boolean' ? override.canEditClinical : base.canEditClinical,
    canManageAppointments:
      typeof override.canManageAppointments === 'boolean'
        ? override.canManageAppointments
        : base.canManageAppointments,
    canExportNominal:
      typeof override.canExportNominal === 'boolean' ? override.canExportNominal : base.canExportNominal,
    canManageRules:
      typeof override.canManageRules === 'boolean' ? override.canManageRules : base.canManageRules,
    canImportData:
      typeof override.canImportData === 'boolean' ? override.canImportData : base.canImportData,
    canViewAudit:
      typeof override.canViewAudit === 'boolean' ? override.canViewAudit : base.canViewAudit,
    canManageUsers:
      typeof override.canManageUsers === 'boolean' ? override.canManageUsers : base.canManageUsers,
    canCloseREM:
      typeof override.canCloseREM === 'boolean' ? override.canCloseREM : base.canCloseREM,
    canViewClinicalDetail:
      typeof override.canViewClinicalDetail === 'boolean'
        ? override.canViewClinicalDetail
        : base.canViewClinicalDetail,
    allowedModules: sanitizeAllowedModules(base.code, override.allowedModules ?? defaultModules),
  };

  // Anti-lockout invariant for ADMIN_INSTITUCIONAL
  if (base.code === 'ADMIN_INSTITUCIONAL') {
    merged.canManageUsers = true;
    merged.canViewAudit = true;
  }

  const isCustomized =
    merged.description !== base.description ||
    merged.canEditClinical !== base.canEditClinical ||
    merged.canManageAppointments !== base.canManageAppointments ||
    merged.canExportNominal !== base.canExportNominal ||
    merged.canManageRules !== base.canManageRules ||
    merged.canImportData !== base.canImportData ||
    merged.canViewAudit !== base.canViewAudit ||
    merged.canManageUsers !== base.canManageUsers ||
    merged.canCloseREM !== base.canCloseREM ||
    merged.canViewClinicalDetail !== base.canViewClinicalDetail ||
    JSON.stringify(merged.allowedModules) !== JSON.stringify(defaultModules);

  merged.isCustomized = isCustomized;
  return merged;
}

export function mergeRolesCatalog(
  overrides?: Partial<Record<RoleCode, RoleOverrideRecord>> | null
): Record<RoleCode, RoleDefinition> {
  const result = {} as Record<RoleCode, RoleDefinition>;
  for (const code of Object.keys(ROLES_CATALOG) as RoleCode[]) {
    result[code] = buildEffectiveRoleDefinition(code, overrides?.[code] ?? null);
  }
  return result;
}

export function isModuleAllowedForRole(
  roleCode: RoleCode,
  moduleKey: string,
  roleDef?: RoleDefinition | null
): boolean {
  const allowed =
    Array.isArray(roleDef?.allowedModules) && roleDef.allowedModules.length > 0
      ? roleDef.allowedModules
      : ROLE_ALLOWED_MODULES[roleCode];
  if (!allowed) return true;
  return allowed.includes(moduleKey as AllowedModuleKey);
}

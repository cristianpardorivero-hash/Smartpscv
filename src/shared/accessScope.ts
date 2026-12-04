import { Patient, RoleCode, UserAccount } from './types';

/**
 * Roles with network-wide oversight across establishments (Servicio de Salud Maule hub),
 * provided they are not constrained to a specific territorial sectorId.
 */
export const NETWORK_SCOPED_ROLES: ReadonlySet<RoleCode> = new Set<RoleCode>([
  'ADMIN_INSTITUCIONAL',
  'DIRECCION',
  'REFERENTE_PSCV',
  'AUDITOR',
]);

export type ScopedUser = Pick<UserAccount, 'roleCode' | 'institutionId' | 'sectorId'>;
export type ScopedPatient = Pick<Patient, 'institutionId' | 'sectorId'>;

export function hasNetworkScope(user: Pick<UserAccount, 'roleCode' | 'sectorId'>): boolean {
  return !user.sectorId && NETWORK_SCOPED_ROLES.has(user.roleCode);
}

export function canAccessInstitution(user: ScopedUser, targetInstitutionId?: string | null): boolean {
  if (hasNetworkScope(user)) return true;
  if (!targetInstitutionId || targetInstitutionId === 'ALL') return false;
  return targetInstitutionId === user.institutionId;
}

export function canAccessSector(
  user: Pick<UserAccount, 'roleCode' | 'sectorId'>,
  targetSectorId?: string | null
): boolean {
  if (!user.sectorId) return true;
  if (!targetSectorId || targetSectorId === 'ALL') return false;
  return targetSectorId === user.sectorId;
}

export function canAccessPatient(user: ScopedUser, patient: ScopedPatient): boolean {
  if (hasNetworkScope(user)) return true;
  if (!patient.institutionId || patient.institutionId !== user.institutionId) return false;
  if (user.sectorId && patient.sectorId !== user.sectorId) return false;
  return true;
}

export function validateWorkspaceScope(
  user: ScopedUser,
  requestedInstitutionId?: string | null,
  requestedSectorId?: string | null
):
  | { ok: true; institutionId: string; sectorId: string }
  | { ok: false; error: string } {
  const institutionId =
    requestedInstitutionId && requestedInstitutionId.trim().length > 0
      ? requestedInstitutionId.trim()
      : user.institutionId;
  const sectorId =
    requestedSectorId && requestedSectorId.trim().length > 0
      ? requestedSectorId.trim()
      : user.sectorId || 'ALL';

  if (!canAccessInstitution(user, institutionId)) {
    return {
      ok: false,
      error: 'Acceso denegado: su perfil solo puede operar dentro de su establecimiento asignado.',
    };
  }

  if (!canAccessSector(user, sectorId)) {
    return {
      ok: false,
      error: 'Acceso denegado: su perfil está restringido a su sector territorial asignado.',
    };
  }

  return { ok: true, institutionId, sectorId };
}

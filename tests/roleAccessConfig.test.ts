import { describe, expect, it } from 'vitest';
import {
  ALL_MODULE_KEYS,
  buildEffectiveRoleDefinition,
  isModuleAllowedForRole,
  mergeRolesCatalog,
  sanitizeAllowedModules,
} from '../src/shared/roleAccess';

describe('RBAC Role Profiles & Module Access Configuration', () => {
  it('applies custom permissions and allowedModules overrides and flags isCustomized', () => {
    const customMedico = buildEffectiveRoleDefinition('MEDICO', {
      canManageRules: true,
      canExportNominal: false,
      allowedModules: ['dashboard', 'pacientes', 'farmacia', 'rem'],
    });

    expect(customMedico.isCustomized).toBe(true);
    expect(customMedico.canManageRules).toBe(true);
    expect(customMedico.canExportNominal).toBe(false);
    expect(customMedico.allowedModules).toEqual(['dashboard', 'pacientes', 'farmacia', 'rem']);
    expect(isModuleAllowedForRole('MEDICO', 'farmacia', customMedico)).toBe(true);
    expect(isModuleAllowedForRole('MEDICO', 'agenda', customMedico)).toBe(false);
  });

  it('enforces anti-lockout invariants on ADMIN_INSTITUCIONAL and always preserves dashboard', () => {
    const lockedAdmin = buildEffectiveRoleDefinition('ADMIN_INSTITUCIONAL', {
      canManageUsers: false,
      canViewAudit: false,
      allowedModules: ['pacientes'],
    });

    expect(lockedAdmin.canManageUsers).toBe(true);
    expect(lockedAdmin.canViewAudit).toBe(true);
    expect(lockedAdmin.allowedModules).toContain('dashboard');
    expect(lockedAdmin.allowedModules).toContain('usuarios');
    expect(lockedAdmin.allowedModules).toContain('auditoria');
    expect(lockedAdmin.allowedModules).toContain('configuracion');

    const someSanitized = sanitizeAllowedModules('SOME', ['agenda', 'modulo_inexistente' as never]);
    expect(someSanitized).toEqual(['dashboard', 'agenda']);
  });

  it('merges full roles catalog cleanly and reports unmodified roles as standard', () => {
    const catalog = mergeRolesCatalog({
      SOME: {
        allowedModules: ['dashboard', 'pacientes', 'agenda', 'continuidad', 'farmacia'],
      },
    });

    expect(Object.keys(catalog)).toHaveLength(13);
    expect(catalog.SOME.isCustomized).toBe(true);
    expect(isModuleAllowedForRole('SOME', 'farmacia', catalog.SOME)).toBe(true);
    expect(catalog.MEDICO.isCustomized).toBe(false);
    expect(catalog.ADMIN_INSTITUCIONAL.allowedModules?.length).toBe(ALL_MODULE_KEYS.length);
  });
});

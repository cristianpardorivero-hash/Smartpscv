import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  LayoutGrid,
  Lock,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  ALL_MODULES_CATALOG,
  ALL_MODULE_KEYS,
  ROLE_PERMISSION_META,
  RolePermissionKey,
  sanitizeAllowedModules,
} from '../../shared/roleAccess';
import { AllowedModuleKey, RoleCode, RoleDefinition, UserAccount } from '../../shared/types';
import { pscvApi } from '../api';
import { ConfirmDialog, StatusIndicator, Surface } from '../components/ui';

interface RoleProfilesConfigPanelProps {
  rolesCatalog: Record<RoleCode, RoleDefinition>;
  users: UserAccount[];
  activeRoleDef: RoleDefinition;
  onRolesUpdated: () => void;
}

const MODULE_GROUPS: Array<{
  id: 'general' | 'asistencial' | 'inteligencia' | 'admin';
  title: string;
}> = [
  { id: 'general', title: 'Gestión General' },
  { id: 'asistencial', title: 'Gestión Asistencial' },
  { id: 'inteligencia', title: 'Inteligencia Sanitaria' },
  { id: 'admin', title: 'Administración y Gobernanza' },
];

export function RoleProfilesConfigPanel({
  rolesCatalog,
  users,
  activeRoleDef,
  onRolesUpdated,
}: RoleProfilesConfigPanelProps) {
  const orderedRoles = useMemo(() => Object.values(rolesCatalog), [rolesCatalog]);
  const [selectedRoleCode, setSelectedRoleCode] = useState<RoleCode>(
    orderedRoles[0]?.code ?? 'ADMIN_INSTITUCIONAL'
  );

  const selectedRole = rolesCatalog[selectedRoleCode] ?? orderedRoles[0];
  const isAdminSelf = activeRoleDef.code === 'ADMIN_INSTITUCIONAL';
  const canEditSelected =
    activeRoleDef.canManageUsers && (selectedRole.code !== 'ADMIN_INSTITUCIONAL' || isAdminSelf);

  const [draftDescription, setDraftDescription] = useState(selectedRole.description);
  const [draftPerms, setDraftPerms] = useState<Record<RolePermissionKey, boolean>>({
    canViewClinicalDetail: selectedRole.canViewClinicalDetail,
    canEditClinical: selectedRole.canEditClinical,
    canManageAppointments: selectedRole.canManageAppointments,
    canExportNominal: selectedRole.canExportNominal,
    canManageRules: selectedRole.canManageRules,
    canImportData: selectedRole.canImportData,
    canViewAudit: selectedRole.canViewAudit,
    canManageUsers: selectedRole.canManageUsers,
    canCloseREM: selectedRole.canCloseREM,
  });
  const [draftModules, setDraftModules] = useState<AllowedModuleKey[]>(
    sanitizeAllowedModules(selectedRole.code, selectedRole.allowedModules)
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const r = rolesCatalog[selectedRoleCode];
    if (!r) return;
    setDraftDescription(r.description);
    setDraftPerms({
      canViewClinicalDetail: r.canViewClinicalDetail,
      canEditClinical: r.canEditClinical,
      canManageAppointments: r.canManageAppointments,
      canExportNominal: r.canExportNominal,
      canManageRules: r.canManageRules,
      canImportData: r.canImportData,
      canViewAudit: r.canViewAudit,
      canManageUsers: r.canManageUsers,
      canCloseREM: r.canCloseREM,
    });
    setDraftModules(sanitizeAllowedModules(r.code, r.allowedModules));
    setErrorMsg(null);
  }, [selectedRoleCode, rolesCatalog]);

  const userCountByRole = useMemo(() => {
    const counts: Partial<Record<RoleCode, number>> = {};
    for (const u of users) {
      counts[u.roleCode] = (counts[u.roleCode] ?? 0) + 1;
    }
    return counts;
  }, [users]);

  const isLockedModule = (modKey: AllowedModuleKey): boolean => {
    if (modKey === 'dashboard') return true;
    if (
      selectedRole.code === 'ADMIN_INSTITUCIONAL' &&
      (modKey === 'usuarios' || modKey === 'auditoria' || modKey === 'configuracion')
    ) {
      return true;
    }
    return false;
  };

  const isLockedPermission = (permKey: RolePermissionKey): boolean => {
    if (selectedRole.code === 'ADMIN_INSTITUCIONAL' && (permKey === 'canManageUsers' || permKey === 'canViewAudit')) {
      return true;
    }
    if (permKey === 'canManageUsers' && !isAdminSelf) {
      return true;
    }
    return false;
  };

  const hasUnsavedChanges = useMemo(() => {
    const baseModules = sanitizeAllowedModules(selectedRole.code, selectedRole.allowedModules);
    if (draftDescription.trim() !== selectedRole.description.trim()) return true;
    for (const meta of ROLE_PERMISSION_META) {
      if (draftPerms[meta.key] !== selectedRole[meta.key]) return true;
    }
    if (draftModules.length !== baseModules.length) return true;
    return draftModules.some((m, idx) => m !== baseModules[idx]);
  }, [draftDescription, draftPerms, draftModules, selectedRole]);

  const toggleModule = (modKey: AllowedModuleKey) => {
    if (!canEditSelected || isLockedModule(modKey)) return;
    setFeedback(null);
    setDraftModules((prev) => {
      const exists = prev.includes(modKey);
      const next = exists ? prev.filter((k) => k !== modKey) : [...prev, modKey];
      return sanitizeAllowedModules(selectedRole.code, next);
    });
  };

  const setGroupModules = (
    groupId: 'general' | 'asistencial' | 'inteligencia' | 'admin',
    enable: boolean
  ) => {
    if (!canEditSelected) return;
    setFeedback(null);
    const groupKeys = ALL_MODULES_CATALOG.filter((m) => m.groupId === groupId).map((m) => m.key);
    setDraftModules((prev) => {
      const nextSet = new Set<AllowedModuleKey>(prev);
      for (const k of groupKeys) {
        if (enable) {
          nextSet.add(k);
        } else if (!isLockedModule(k)) {
          nextSet.delete(k);
        }
      }
      return sanitizeAllowedModules(selectedRole.code, Array.from(nextSet));
    });
  };

  const togglePermission = (permKey: RolePermissionKey) => {
    if (!canEditSelected || isLockedPermission(permKey)) return;
    setFeedback(null);
    setDraftPerms((prev) => ({
      ...prev,
      [permKey]: !prev[permKey],
    }));
  };

  const handleSave = async () => {
    if (!canEditSelected) return;
    setErrorMsg(null);
    setFeedback(null);
    if (draftDescription.trim().length < 5) {
      setErrorMsg('La descripción del perfil debe tener al menos 5 caracteres.');
      return;
    }
    setSaving(true);
    try {
      await pscvApi.updateRoleProfile(selectedRole.code, {
        description: draftDescription.trim(),
        ...draftPerms,
        allowedModules: draftModules,
      });
      onRolesUpdated();
      setFeedback(
        `Perfil "${selectedRole.name}" actualizado (${draftModules.length}/${ALL_MODULE_KEYS.length} módulos habilitados) y registrado en auditoría.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible guardar la configuración del rol.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async () => {
    setConfirmResetOpen(false);
    if (!canEditSelected) return;
    setErrorMsg(null);
    setFeedback(null);
    setResetting(true);
    try {
      await pscvApi.resetRoleProfile(selectedRole.code);
      onRolesUpdated();
      setFeedback(`Perfil "${selectedRole.name}" restaurado a la matriz normativa predeterminada.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible restaurar el perfil predeterminado.');
    } finally {
      setResetting(false);
    }
  };

  const activePermsCount = ROLE_PERMISSION_META.filter((m) => draftPerms[m.key]).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Column: Role Directory */}
      <Surface className="lg:col-span-4 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
              Perfiles RBAC ({orderedRoles.length})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Selecciona un rol para configurar permisos y módulos
            </p>
          </div>
          <Shield className="w-4 h-4 text-indigo-500 shrink-0" />
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
          {orderedRoles.map((r) => {
            const isSelected = r.code === selectedRole.code;
            const modCount = sanitizeAllowedModules(r.code, r.allowedModules).length;
            const assignedCount = userCountByRole[r.code] ?? 0;
            return (
              <button
                key={r.code}
                type="button"
                onClick={() => {
                  setSelectedRoleCode(r.code);
                  setFeedback(null);
                }}
                className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-2 cursor-pointer border-l-4 ${
                  isSelected
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-l-indigo-600'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 border-l-transparent'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-xs font-semibold truncate ${
                        isSelected
                          ? 'text-indigo-900 dark:text-indigo-200'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {r.name}
                    </span>
                    {r.isCustomized && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                        Personalizado
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <LayoutGrid className="w-3 h-3" />
                      {modCount}/{ALL_MODULE_KEYS.length} módulos
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {assignedCount} {assignedCount === 1 ? 'cuenta' : 'cuentas'}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0 mt-0.5">
                  {r.canManageUsers ? 'ADMIN' : r.canEditClinical ? 'CLÍNICO' : 'LECTURA'}
                </span>
              </button>
            );
          })}
        </div>
      </Surface>

      {/* Right Column: Selected Role Permissions & Modules Configurator */}
      <div className="lg:col-span-8 space-y-4">
        <Surface className="p-4 sm:p-5 space-y-4">
          {/* Role Header & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
                  {selectedRole.name}
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {selectedRole.code}
                </span>
                <StatusIndicator
                  tone={selectedRole.isCustomized ? 'warning' : 'success'}
                  label={selectedRole.isCustomized ? 'Perfil personalizado' : 'Matriz estándar'}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activePermsCount} de {ROLE_PERMISSION_META.length} permisos activos · {draftModules.length} de{' '}
                {ALL_MODULE_KEYS.length} módulos habilitados
              </p>
            </div>

            {canEditSelected && (
              <div className="flex items-center gap-2 shrink-0">
                {selectedRole.isCustomized && (
                  <button
                    type="button"
                    disabled={resetting || saving}
                    onClick={() => setConfirmResetOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar
                  </button>
                )}
                <button
                  type="button"
                  disabled={!hasUnsavedChanges || saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            )}
          </div>

          {!canEditSelected && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                {activeRoleDef.canManageUsers
                  ? 'Solo el Administrador Institucional puede editar el perfil de Administrador Institucional.'
                  : 'Vista de solo lectura. Se requiere permiso de administración de usuarios y roles para modificar esta matriz.'}
              </span>
            </div>
          )}

          {selectedRole.code === 'ADMIN_INSTITUCIONAL' && canEditSelected && (
            <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Protección contra auto-bloqueo:</strong> el perfil Administrador Institucional mantiene siempre activos los permisos de gestión de usuarios/auditoría y los módulos Dashboard, Usuarios, Auditoría y Configuración.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Description */}
          <div className="space-y-1">
            <label
              htmlFor="role-description-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Descripción funcional del perfil
            </label>
            <input
              id="role-description-input"
              type="text"
              disabled={!canEditSelected}
              maxLength={300}
              value={draftDescription}
              onChange={(e) => {
                setDraftDescription(e.target.value);
                setFeedback(null);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          {/* Section 1: RBAC Operational & Clinical Permissions */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                1. Permisos Operativos y Clínicos (Verificados en Servidor)
              </h4>
              <span className="text-[11px] text-slate-500">
                {activePermsCount}/{ROLE_PERMISSION_META.length} activos
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ROLE_PERMISSION_META.map((perm) => {
                const checked = draftPerms[perm.key];
                const locked = isLockedPermission(perm.key);
                const disabled = !canEditSelected || locked;
                return (
                  <button
                    key={perm.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => togglePermission(perm.key)}
                    className={`text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 ${
                      checked
                        ? 'border-indigo-300 dark:border-indigo-700/80 bg-indigo-50/50 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:bg-slate-50 dark:hover:bg-slate-900'
                    } ${disabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                        checked
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <span className="truncate">{perm.label}</span>
                        {locked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {perm.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Navigation Module Access */}
          <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                  2. Acceso a Módulos de la Plataforma
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Controla qué secciones y módulos del menú lateral son visibles y accesibles para este rol.
                </p>
              </div>
              <span className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-1 rounded-lg">
                {draftModules.length} / {ALL_MODULE_KEYS.length} módulos habilitados
              </span>
            </div>

            <div className="space-y-3">
              {MODULE_GROUPS.map((group) => {
                const groupItems = ALL_MODULES_CATALOG.filter((m) => m.groupId === group.id);
                const enabledCount = groupItems.filter((m) => draftModules.includes(m.key)).length;
                return (
                  <div
                    key={group.id}
                    className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {group.title}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          ({enabledCount}/{groupItems.length})
                        </span>
                      </div>
                      {canEditSelected && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setGroupModules(group.id, true)}
                            className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                          >
                            Habilitar todos
                          </button>
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <button
                            type="button"
                            onClick={() => setGroupModules(group.id, false)}
                            className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:underline cursor-pointer"
                          >
                            Quitar
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {groupItems.map((mod) => {
                        const enabled = draftModules.includes(mod.key);
                        const locked = isLockedModule(mod.key);
                        const disabled = !canEditSelected || locked;
                        return (
                          <button
                            key={mod.key}
                            type="button"
                            disabled={disabled}
                            onClick={() => toggleModule(mod.key)}
                            className={`text-left px-3 py-2 rounded-lg border transition-all flex items-start gap-2 ${
                              enabled
                                ? 'border-emerald-300 dark:border-emerald-700/70 bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                                : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 opacity-75 hover:opacity-100'
                            } ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                enabled
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {enabled && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1 text-xs font-medium text-slate-900 dark:text-slate-100">
                                <span className="truncate">{mod.label}</span>
                                {locked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                              </span>
                              <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 line-clamp-2">
                                {mod.description}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {canEditSelected && hasUnsavedChanges && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                Tienes cambios sin guardar para el perfil {selectedRole.name}.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftDescription(selectedRole.description);
                    setDraftPerms({
                      canViewClinicalDetail: selectedRole.canViewClinicalDetail,
                      canEditClinical: selectedRole.canEditClinical,
                      canManageAppointments: selectedRole.canManageAppointments,
                      canExportNominal: selectedRole.canExportNominal,
                      canManageRules: selectedRole.canManageRules,
                      canImportData: selectedRole.canImportData,
                      canViewAudit: selectedRole.canViewAudit,
                      canManageUsers: selectedRole.canManageUsers,
                      canCloseREM: selectedRole.canCloseREM,
                    });
                    setDraftModules(sanitizeAllowedModules(selectedRole.code, selectedRole.allowedModules));
                    setErrorMsg(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Guardando...' : 'Guardar perfil'}
                </button>
              </div>
            </div>
          )}
        </Surface>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Restaurar perfil predeterminado"
        message={`Se restablecerán los permisos y módulos asignados al rol "${selectedRole.name}" según la matriz normativa MINSAL/Hospital de Curepto. Esta acción quedará registrada en la bitácora de auditoría.`}
        confirmLabel="Restaurar matriz estándar"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={handleResetToDefault}
      />
    </div>
  );
}

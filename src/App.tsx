import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  FolderKanban,
  HelpCircle,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  PhoneForwarded,
  Pill,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
  Waypoints,
  X,
} from 'lucide-react';
import { onAuthUnauthorized, pscvApi, setAuthToken, SsoUserProfile } from './client/api';
import { matchesRutSearch } from './shared/rut';
import { PatientQuickDrawer } from './client/components/PatientQuickDrawer';
import { ModalDialog, SideDrawer, SkeletonRows } from './client/components/ui';
import { AgendaKanbanView } from './client/modules/AgendaKanbanView';
import { CareProgrammingView } from './client/modules/CareProgrammingView';
import { ContinuityRescueView } from './client/modules/ContinuityRescueView';
import { CopilotView } from './client/modules/CopilotView';
import { DashboardView, PatientDrilldownFilter } from './client/modules/DashboardView';
import { ExamsReferralsGesView } from './client/modules/ExamsReferralsGesView';
import { GovernanceAdminView } from './client/modules/GovernanceAdminView';
import { ImportsQualityView } from './client/modules/ImportsQualityView';
import { IntelligenceModulesView } from './client/modules/IntelligenceModulesView';
import { PatientRecordView } from './client/modules/PatientRecordView';
import { PharmacyView } from './client/modules/PharmacyView';
import { PriorityCenterView } from './client/modules/PriorityCenterView';
import { PatientsView } from './client/modules/PatientsView';
import { ClinicalNeed, Patient } from './shared/types';
import { hasNetworkScope } from './shared/accessScope';
import { isModuleAllowedForRole } from './shared/roleAccess';
import { LoginView } from './client/modules/LoginView';

type ModuleKey =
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

interface NavGroup {
  id: string;
  title: string;
  icon: React.ReactNode;
  items: { id: ModuleKey; label: string; icon: React.ReactNode }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'general',
    title: 'Gestión General',
    icon: <LayoutDashboard className="w-[18px] h-[18px]" />,
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'prioridades', label: 'Centro de prioridades', icon: <ShieldAlert className="w-4 h-4" /> },
      { id: 'pacientes', label: 'Gestión de pacientes', icon: <Users className="w-4 h-4" /> },
      { id: 'agenda', label: 'Citas y agenda', icon: <Calendar className="w-4 h-4" /> },
      { id: 'continuidad', label: 'Continuidad del cuidado', icon: <PhoneForwarded className="w-4 h-4" /> },
    ],
  },
  {
    id: 'asistencial',
    title: 'Gestión Asistencial',
    icon: <HeartPulse className="w-[18px] h-[18px]" />,
    items: [
      { id: 'examenes', label: 'Exámenes y prestaciones', icon: <Activity className="w-4 h-4" /> },
      { id: 'farmacia', label: 'Farmacia y FOFAR', icon: <Pill className="w-4 h-4" /> },
      { id: 'derivaciones', label: 'Gestión de derivaciones', icon: <Waypoints className="w-4 h-4" /> },
      { id: 'programacion', label: 'Programación asistencial', icon: <SlidersHorizontal className="w-4 h-4" /> },
      { id: 'ges', label: 'Garantías GES', icon: <HeartPulse className="w-4 h-4" /> },
    ],
  },
  {
    id: 'inteligencia',
    title: 'Inteligencia Sanitaria',
    icon: <BarChart3 className="w-[18px] h-[18px]" />,
    items: [
      { id: 'poblacional', label: 'Análisis poblacional', icon: <BarChart3 className="w-4 h-4" /> },
      { id: 'cohortes', label: 'Cohortes clínicas', icon: <FolderKanban className="w-4 h-4" /> },
      { id: 'copilot', label: 'Inteligencia artificial', icon: <Sparkles className="w-4 h-4" /> },
      { id: 'simulador', label: 'Simulador de metas', icon: <TrendingUp className="w-4 h-4" /> },
      { id: 'rem', label: 'Reportes REM', icon: <FileSpreadsheet className="w-4 h-4" /> },
    ],
  },
  {
    id: 'admin',
    title: 'Administración',
    icon: <Settings className="w-[18px] h-[18px]" />,
    items: [
      { id: 'importaciones', label: 'Importaciones', icon: <Upload className="w-4 h-4" /> },
      { id: 'calidad', label: 'Calidad de información', icon: <Database className="w-4 h-4" /> },
      { id: 'biblioteca', label: 'Biblioteca normativa', icon: <BookOpen className="w-4 h-4" /> },
      { id: 'reglas', label: 'Motor de reglas clínicas', icon: <Cpu className="w-4 h-4" /> },
      { id: 'usuarios', label: 'Usuarios y permisos', icon: <UserCheck className="w-4 h-4" /> },
      { id: 'auditoria', label: 'Auditoría', icon: <Shield className="w-4 h-4" /> },
      { id: 'privacidad', label: 'Privacidad, ARCOP y Brechas', icon: <Lock className="w-4 h-4" /> },
      { id: 'configuracion', label: 'Configuración institucional', icon: <Settings className="w-4 h-4" /> },
    ],
  },
];

function getLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildCutDatePresets(
  baseDate: string,
  demoCutDate?: string
): Array<{ id: string; label: string; cutDate: string }> {
  const safeBase = /^\d{4}-\d{2}-\d{2}$/.test(baseDate) ? baseDate : getLocalIsoDate();
  const year = Number(safeBase.slice(0, 4));
  const month = Number(safeBase.slice(5, 7));
  const prevMonthEndDate = new Date(Date.UTC(year, month - 1, 0));
  const prevMonthEnd = prevMonthEndDate.toISOString().slice(0, 10);
  const prevMonthLabel = prevMonthEnd.slice(0, 7);
  const presets = [
    { id: 'current', label: `Hoy (${safeBase})`, cutDate: safeBase },
    { id: 'prev-month', label: `Cierre ${prevMonthLabel}`, cutDate: prevMonthEnd },
    { id: 'sem1', label: `Corte REM Jun ${year}`, cutDate: `${year}-06-30` },
    { id: 'sem2', label: `Corte REM Dic ${year}`, cutDate: `${year}-12-31` },
  ];
  if (demoCutDate && /^\d{4}-\d{2}-\d{2}$/.test(demoCutDate) && demoCutDate !== safeBase) {
    presets.push({ id: 'demo-cut', label: `Corte demo (${demoCutDate})`, cutDate: demoCutDate });
  }
  const seen = new Set<string>();
  return presets.filter((p) => {
    if (seen.has(p.cutDate)) return false;
    seen.add(p.cutDate);
    return true;
  });
}

const MODULE_DESCRIPTIONS: Partial<Record<ModuleKey, { title: string; subtitle: string }>> = {
  dashboard: {
    title: 'Resumen Poblacional y Cardiovascular',
    subtitle: 'Indicadores determinísticos PSCV, ECICEP y vigilancia territorial',
  },
  prioridades: {
    title: 'Centro de Prioridades Asistenciales',
    subtitle: 'Validación profesional, asignación de responsables y gestión de necesidades abiertas',
  },
  pacientes: {
    title: 'Gestión Nominal de Pacientes',
    subtitle: 'Nómina PSCV / ECICEP con filtros avanzados, cohortes y citación masiva',
  },
  agenda: {
    title: 'Citas, Solicitudes y Agenda Clínica',
    subtitle: 'Flujo operativo Kanban y calendario diferenciado de controles',
  },
  continuidad: {
    title: 'Continuidad del Cuidado y Rescate',
    subtitle: 'Seguimiento de inasistencias, intentos de contacto y recuperación efectiva',
  },
  farmacia: {
    title: 'Farmacia APS (FOFAR), Adherencia y Seguridad',
    subtitle: 'Retiros FOFAR, vigencia de recetas crónicas, alertas PRM y cruce con compensación HEARTS',
  },
};

function BrandEmblem() {
  return (
    <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-800 p-1 flex items-center justify-center border border-slate-200/80 dark:border-slate-700 shadow-xs shrink-0">
      <img
        src="/assets/aistudio/CAC-_Logotipo_Hospital_de_Curepto_Versiones_CMYK-17_81bff47b.png"
        alt="Hospital de Curepto"
        className="w-full h-full object-contain filter drop-shadow"
      />
    </div>
  );
}

function getInitials(name: string): string {
  const parts = name
    .replace(/^(Dr\.|Dra\.|EU\.|TENS|Adm\.)\s*/i, '')
    .trim()
    .split(/\s+/);
  if (parts.length === 0) return 'PS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function App() {
  const queryClient = useQueryClient();
  const [authToken, setAuthTokenState] = useState<string | null>(null);
  const [ssoAuthed, setSsoAuthed] = useState<boolean>(false);
  const [ssoChecked, setSsoChecked] = useState<boolean>(false);
  const [ssoPortalUrl, setSsoPortalUrl] = useState<string | null>(null);
  const [ssoProfile, setSsoProfile] = useState<SsoUserProfile | null>(null);
  const isAuthenticated = Boolean(authToken || ssoAuthed);
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [flyoutGroupId, setFlyoutGroupId] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    general: true,
    asistencial: true,
    inteligencia: true,
    admin: true,
  });

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [quickPatientId, setQuickPatientId] = useState<string | null>(null);
  const [drilldownFilter, setDrilldownFilter] = useState<PatientDrilldownFilter | null>(null);

  // Global Top Bar Filters
  const [todayIso] = useState(() => getLocalIsoDate());
  const [institutionId, setInstitutionId] = useState('inst-curepto');
  const [sectorId, setSectorId] = useState('ALL');
  const [cutDate, setCutDate] = useState(() => getLocalIsoDate());
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [pwdCurrent, setPwdCurrent] = useState('');
  const [pwdNew, setPwdNew] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [showMfaModal, setShowMfaModal] = useState(false);
  const [mfaStatus, setMfaStatus] = useState<{
    mfaEnabled: boolean;
    enrolled: boolean;
    verifiedAt: string | null;
    remainingRecoveryCodes: number;
    serverTimeUtc?: string;
  } | null>(null);
  const [mfaSetupData, setMfaSetupData] = useState<{
    secretBase32: string;
    otpAuthUri: string;
    issuer: string;
    accountName: string;
    serverTimeUtc?: string;
  } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[] | null>(null);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [idleWarningSeconds, setIdleWarningSeconds] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);



  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setShowNotifs(false);
        setShowUserMenu(false);
        setMobileNavOpen(false);
        setFlyoutGroupId(null);
        setGlobalSearch('');
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setGlobalSearch('');
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setShowNotifs(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowUserMenu(false);
      }
      if (sidebarRef.current && !sidebarRef.current.contains(target)) {
        setFlyoutGroupId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  useEffect(() => {
    let active = true;
    pscvApi
      .authMe()
      .then((me) => {
        if (!active) return;
        if (me?.user) {
          setSsoAuthed(true);
          setSsoProfile(me.sso ?? null);
          if (me.sso?.portalUrl) {
            setSsoPortalUrl(me.sso.portalUrl);
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setSsoAuthed(false);
        setSsoProfile(null);
      })
      .finally(() => {
        if (active) setSsoChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    onAuthUnauthorized(() => {
      setAuthToken(null);
      setAuthTokenState(null);
      setSsoAuthed(false);
      setSsoProfile(null);
      setActivePatientId(null);
      setQuickPatientId(null);
      queryClient.clear();
      if (ssoPortalUrl) {
        window.location.href = ssoPortalUrl;
      }
    });
  }, [queryClient, ssoPortalUrl]);

  const {
    data: authStatus,
    isLoading: loadingAuthStatus,
    refetch: refetchAuthStatus,
  } = useQuery({
    queryKey: ['authStatus'],
    queryFn: () => pscvApi.authStatus(),
  });

  const { data: boot, isLoading: loadingBoot } = useQuery({
    queryKey: ['bootstrap', authToken, ssoAuthed],
    queryFn: () => pscvApi.bootstrap(),
    enabled: isAuthenticated,
  });

  const isNetworkScoped = boot ? hasNetworkScope(boot.activeUser) : true;
  const isSectorRestricted = Boolean(boot?.activeUser.sectorId);
  const effectiveInstitutionId =
    boot && !isNetworkScoped ? boot.activeUser.institutionId : institutionId;
  const effectiveSectorId = boot?.activeUser.sectorId ? boot.activeUser.sectorId : sectorId;

  // Enforce role-based module & territory scope alignment on login/profile changes
  useEffect(() => {
    if (!boot) return;
    if (!isModuleAllowedForRole(boot.activeUser.roleCode, activeModule, boot.roleDef)) {
      setActiveModule('dashboard');
    }
    if (!hasNetworkScope(boot.activeUser) && institutionId !== boot.activeUser.institutionId) {
      setInstitutionId(boot.activeUser.institutionId);
    }
    if (boot.activeUser.sectorId && sectorId !== boot.activeUser.sectorId) {
      setSectorId(boot.activeUser.sectorId);
    }
  }, [
    boot?.activeUser?.id,
    boot?.activeUser?.roleCode,
    boot?.activeUser?.institutionId,
    boot?.activeUser?.sectorId,
    boot?.roleDef?.allowedModules,
    activeModule,
  ]);

  const { data: workspace, isLoading: loadingWs } = useQuery({
    queryKey: ['workspace', effectiveInstitutionId, effectiveSectorId, cutDate, authToken, ssoAuthed],
    queryFn: () => pscvApi.workspace(effectiveInstitutionId, effectiveSectorId, cutDate),
    enabled: Boolean(isAuthenticated && boot),
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const availableSectors = useMemo(() => {
    if (!boot) return [];
    return boot.sectors.filter((s) => {
      if (effectiveInstitutionId !== 'ALL' && s.institutionId !== effectiveInstitutionId) return false;
      if (boot.activeUser.sectorId && s.id !== boot.activeUser.sectorId) return false;
      return true;
    });
  }, [boot, effectiveInstitutionId]);

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !workspace) return [];
    return workspace.patients
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          matchesRutSearch(p.rutMasked, q) ||
          matchesRutSearch(p.externalEhrId, q)
      )
      .slice(0, 6);
  }, [globalSearch, workspace]);

  const quickPatient = useMemo(
    () => workspace?.patients.find((p) => p.id === quickPatientId) ?? null,
    [workspace, quickPatientId]
  );

  const { data: patientDetailData } = useQuery({
    queryKey: ['patient', activePatientId, boot?.activeUser.id, authToken, ssoAuthed],
    queryFn: () => pscvApi.getPatient(activePatientId!),
    enabled: isAuthenticated && Boolean(activePatientId),
  });

  const activeFullPatient = useMemo(
    () => patientDetailData?.patient ?? workspace?.patients.find((p) => p.id === activePatientId) ?? null,
    [patientDetailData, workspace, activePatientId]
  );

  const handleLogout = async (reasonMsg?: string) => {
    setShowUserMenu(false);
    setIdleWarningSeconds(null);
    let redirectUrl: string | undefined = ssoPortalUrl || authStatus?.portalUrl || undefined;
    const wasSso = ssoAuthed;
    try {
      const res = await pscvApi.logout();
      if (res?.redirectUrl) {
        redirectUrl = res.redirectUrl;
      }
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setAuthTokenState(null);
    setSsoAuthed(false);
    setSsoProfile(null);
    setActivePatientId(null);
    setQuickPatientId(null);
    queryClient.clear();
    if (wasSso && redirectUrl) {
      window.location.href = redirectUrl;
      return;
    }
    await refetchAuthStatus();
    showToast(reasonMsg || 'Sesión cerrada y token revocado en servidor.');
  };

  // P3-B: Visual inactivity auto-lock (warn at 13 min, auto-logout & wipe clinical cache at 15 min)
  useEffect(() => {
    if (!isAuthenticated) {
      setIdleWarningSeconds(null);
      return;
    }
    const IDLE_WARN_MS = 13 * 60_000;
    const IDLE_LOGOUT_MS = 15 * 60_000;
    lastActivityRef.current = Date.now();

    const recordActivity = () => {
      if (Date.now() - lastActivityRef.current < IDLE_WARN_MS) {
        lastActivityRef.current = Date.now();
      }
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= IDLE_LOGOUT_MS) {
        window.clearInterval(interval);
        void handleLogout('Sesión bloqueada automáticamente tras 15 minutos de inactividad (protección de ficha clínica).');
      } else if (elapsed >= IDLE_WARN_MS) {
        setIdleWarningSeconds(Math.max(1, Math.ceil((IDLE_LOGOUT_MS - elapsed) / 1000)));
      } else {
        setIdleWarningSeconds(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
    };
  }, [isAuthenticated]);

  const handleOpenMfaModal = async () => {
    setShowUserMenu(false);
    setShowMfaModal(true);
    setMfaError(null);
    setMfaSetupData(null);
    setMfaRecoveryCodes(null);
    setMfaVerifyCode('');
    setMfaDisablePassword('');
    setMfaDisableCode('');
    try {
      const st = await pscvApi.getMfaStatus();
      setMfaStatus(st);
    } catch (err: unknown) {
      setMfaError(err instanceof Error ? err.message : 'No fue posible consultar el estado MFA.');
    }
  };

  const navigateToModule = (mod: ModuleKey) => {
    setActivePatientId(null);
    setDrilldownFilter(null);
    setFlyoutGroupId(null);
    setMobileNavOpen(false);
    setActiveModule(mod);
  };

  const handleOpenFullRecord = (patientId: string) => {
    setQuickPatientId(null);
    setActivePatientId(patientId);
  };

  const handleRequestAppointment = async (patient: Patient, need?: ClinicalNeed) => {
    try {
      const res = await pscvApi.createAppointment({
        patientId: patient.id,
        linkedNeedId: need?.id,
        stage: 'Solicitud de citación',
        lifecycleState: 'Solicitud de citación',
        professionalName: need?.responsibleName || patient.responsibleName,
        appointmentType: need ? need.needType : 'Control PSCV',
        notes: need ? `Generada desde ${need.ruleCode}: ${need.needType}` : 'Solicitud generada desde ficha',
      });
      await queryClient.invalidateQueries({ queryKey: ['workspace'] });
      showToast(
        res.deduplicated
          ? `Ya existe una solicitud o cita abierta equivalente para ${patient.fullName}.`
          : `Solicitud de citación registrada para ${patient.fullName}.`
      );
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleQuickExport = async () => {
    if (!boot || !workspace) return;
    if (!boot.roleDef.canExportNominal || !boot.roleDef.canViewClinicalDetail) {
      showToast(`Tu rol (${boot.roleDef.name}) no tiene permiso para exportar nóminas clínicas.`);
      return;
    }
    try {
      await pscvApi.downloadServerPatientsXlsx({
        institutionId: effectiveInstitutionId,
        sectorId: effectiveSectorId,
        cutDate,
        filename: `PSCV_Reporte_${effectiveInstitutionId}_${cutDate}.xlsx`,
      });
      showToast(`Nómina XLSX autoritativa exportada desde servidor (corte ${cutDate}).`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No fue posible exportar el reporte XLSX.');
    }
  };

  const unreadNotifs = boot?.notifications.filter((n) => !n.isRead).length ?? 0;

  const visibleNavGroups = useMemo(() => {
    if (!boot) return [];
    const roleCode = boot.activeUser.roleCode;
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => isModuleAllowedForRole(roleCode, item.id, boot.roleDef)),
    })).filter((group) => group.items.length > 0);
  }, [boot?.activeUser?.roleCode, boot?.roleDef?.allowedModules]);

  const cutDatePresets = useMemo(
    () => buildCutDatePresets(todayIso, boot?.demoMode ? '2026-12-02' : undefined),
    [todayIso, boot?.demoMode]
  );

  const selectedPresetId = useMemo(
    () => cutDatePresets.find((p) => p.cutDate === cutDate)?.id ?? 'custom',
    [cutDatePresets, cutDate]
  );

  const { activeGroupId, headerTitle, headerSubtitle, breadcrumbLabel } = useMemo(() => {
    const instName =
      effectiveInstitutionId === 'ALL'
        ? 'Toda la Red'
        : boot?.institutions.find((i) => i.id === effectiveInstitutionId)?.name ?? 'Hospital de Curepto';

    for (const g of NAV_GROUPS) {
      const found = g.items.find((i) => i.id === activeModule);
      if (found) {
        const meta = MODULE_DESCRIPTIONS[activeModule];
        return {
          activeGroupId: g.id,
          headerTitle: activeFullPatient ? activeFullPatient.fullName : meta?.title ?? found.label,
          headerSubtitle: activeFullPatient
            ? `Ficha Clínica Longitudinal · ${activeFullPatient.rutMasked} · Sector ${activeFullPatient.sectorName}`
            : meta?.subtitle
            ? `${meta.subtitle} · ${instName} · Corte ${cutDate}`
            : `${g.title} · ${instName} · Corte ${cutDate}`,
          breadcrumbLabel: `${g.title} / ${found.label}`,
        };
      }
    }
    return {
      activeGroupId: 'general',
      headerTitle: 'Resumen Poblacional y Cardiovascular',
      headerSubtitle: `${instName} · Corte ${cutDate}`,
      breadcrumbLabel: 'Dashboard',
    };
  }, [activeModule, activeFullPatient, boot?.institutions, effectiveInstitutionId, cutDate]);

  if (!isAuthenticated) {
    if (!ssoChecked || loadingAuthStatus || !authStatus) {
      return (
        <div className="min-h-screen bg-[#EDF1F5] dark:bg-slate-950 p-8">
          <div className="max-w-6xl mx-auto">
            <div className="text-sm font-semibold text-rose-800 dark:text-rose-300 mb-3">
              Verificando estado de seguridad institucional — Hospital de Curepto...
            </div>
            <SkeletonRows rows={6} />
          </div>
        </div>
      );
    }
    return (
      <LoginView
        authStatus={authStatus}
        onAuthenticated={async (session) => {
          setAuthToken(session.token);
          setAuthTokenState(session.token);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['authStatus'] }),
            queryClient.invalidateQueries({ queryKey: ['bootstrap'] }),
            queryClient.invalidateQueries({ queryKey: ['workspace'] }),
          ]);
        }}
      />
    );
  }

  if (loadingBoot || !boot) {
    return (
      <div className="min-h-screen bg-[#EDF1F5] dark:bg-slate-950 p-8">
        <div className="max-w-6xl mx-auto">
          <div className="text-sm font-semibold text-rose-800 dark:text-rose-300 mb-3">
            Iniciando PSCV Intelligence PRO — Hospital de Curepto...
          </div>
          <SkeletonRows rows={8} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#EDF1F5] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 md:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sleek Rail / Expandable Sidebar */}
      <aside
        ref={sidebarRef}
        className={`${
          sidebarCollapsed ? 'md:w-[68px]' : 'md:w-64'
        } fixed inset-y-0 left-0 z-40 w-64 md:static shrink-0 bg-[#F7F9FC] dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 flex flex-col transition-all duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-3.5 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigateToModule('dashboard')}
            className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed && !mobileNavOpen ? 'mx-auto' : ''}`}
            title="PSCV Intelligence PRO"
          >
            <BrandEmblem />
            {(!sidebarCollapsed || mobileNavOpen) && (
              <div className="min-w-0 text-left">
                <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate font-display">
                  PSCV PRO
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Salud Cardiovascular
                </div>
              </div>
            )}
          </button>

          {(!sidebarCollapsed || mobileNavOpen) && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Cerrar menú lateral"
              className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation: Slim Rail with Group Flyouts when Collapsed OR Accordion Tree when Expanded */}
        {sidebarCollapsed && !mobileNavOpen ? (
          <nav className="flex-1 flex flex-col items-center py-4 px-2 gap-1.5 relative" aria-label="Navegación principal">
            {/* Direct Daily Core Icons (Gestión General — filtered by RBAC) */}
            {(visibleNavGroups[0]?.items ?? []).map((item) => {
              const isActive = activeModule === item.id && !activePatientId;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => navigateToModule(item.id)}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                    isActive
                      ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-xs border border-slate-200/80 dark:border-slate-700'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.icon}
                </button>
              );
            })}

            {visibleNavGroups.length > 1 && <div className="w-6 h-px bg-slate-200 dark:bg-slate-800 my-1.5" />}

            {/* Group Flyout Hubs for Asistencial, Inteligencia, Administración (filtered by RBAC) */}
            {visibleNavGroups.slice(1).map((group) => {
              const isGroupActive = activeGroupId === group.id;
              const isFlyoutOpen = flyoutGroupId === group.id;
              return (
                <div key={group.id} className="relative">
                  <button
                    type="button"
                    title={group.title}
                    aria-expanded={isFlyoutOpen}
                    onClick={() => setFlyoutGroupId((prev) => (prev === group.id ? null : group.id))}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                      isGroupActive || isFlyoutOpen
                        ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-xs border border-slate-200/80 dark:border-slate-700'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-white/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {group.icon}
                  </button>

                  {isFlyoutOpen && (
                    <div className="absolute left-full top-0 ml-2.5 w-60 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 rounded-2xl shadow-xl p-2 z-50">
                      <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
                        {group.title}
                      </div>
                      <div className="space-y-0.5">
                        {group.items.map((item) => {
                          const isActive = activeModule === item.id && !activePatientId;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => navigateToModule(item.id)}
                              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                                isActive
                                  ? 'bg-slate-900 text-white dark:bg-rose-600'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="shrink-0">{item.icon}</span>
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        ) : (
          <nav className="flex-1 overflow-y-auto p-3 space-y-3" aria-label="Navegación principal">
            {visibleNavGroups.map((group) => (
              <div key={group.id}>
                <button
                  type="button"
                  onClick={() => setOpenGroups((p) => ({ ...p, [group.id]: !p[group.id] }))}
                  className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      openGroups[group.id] ? '' : '-rotate-90'
                    }`}
                  />
                </button>
                {openGroups[group.id] && (
                  <div className="mt-1 space-y-0.5">
                    {group.items.map((item) => {
                      const isActive = activeModule === item.id && !activePatientId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigateToModule(item.id)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-white dark:bg-slate-800 text-rose-800 dark:text-rose-300 shadow-xs border border-slate-200/80 dark:border-slate-700'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="shrink-0">{item.icon}</span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </nav>
        )}

        {/* Bottom Collapse / Expand Control */}
        <div className="p-3 border-t border-slate-200/70 dark:border-slate-800 hidden md:flex justify-center">
          <button
            type="button"
            onClick={() => {
              setFlyoutGroupId(null);
              setSidebarCollapsed((v) => !v);
            }}
            aria-label={sidebarCollapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
            title={sidebarCollapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
            className="w-full h-9 rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4" />
                <span>Contraer menú</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Canvas Top Bar */}
        <header className="px-4 md:px-6 pt-4 pb-2 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Title + Subtitle + Mobile Menu Trigger */}
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Abrir menú lateral"
                className="md:hidden mt-0.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{breadcrumbLabel}</span>
                  <span>·</span>
                  <span>{boot.demoMode ? 'Datos sintéticos (Demo)' : 'Base clínica activa'}</span>
                </div>
                <h1 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 font-display truncate">
                  {headerTitle}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {headerSubtitle}
                </p>
              </div>
            </div>

            {/* Right Utility Controls: Search + Bell + Help + Theme + User Avatar */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative" ref={searchRef}>
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Buscar paciente..."
                  className="pl-8 pr-12 py-1.5 text-xs w-48 sm:w-60 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-md absolute right-2 top-1.5 pointer-events-none">
                  ⌘K
                </span>
                {searchResults.length > 0 && (
                  <div className="absolute right-0 mt-1.5 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-1.5 z-40">
                    {searchResults.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setGlobalSearch('');
                          handleOpenFullRecord(p.id);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-xs"
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.rutMasked} · {p.sectorName} · RCV {p.cvRisk.recordedRisk}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  aria-label="Centro de notificaciones"
                  onClick={() => {
                    setShowNotifs((v) => !v);
                    if (unreadNotifs > 0) {
                      pscvApi.markNotificationsRead().then(() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] }));
                    }
                  }}
                  className="relative p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  {unreadNotifs > 0 && (
                    <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-mono">
                      {unreadNotifs}
                    </span>
                  )}
                </button>
                {showNotifs && (
                  <div className="absolute right-0 mt-1.5 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-3 z-40 space-y-2 text-xs">
                    <div className="font-semibold pb-1.5 border-b border-slate-100 dark:border-slate-800">
                      Centro de Notificaciones
                    </div>
                    {boot.notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setShowNotifs(false);
                          if (
                            n.targetModule &&
                            isModuleAllowedForRole(boot.activeUser.roleCode, n.targetModule, boot.roleDef)
                          ) {
                            navigateToModule(n.targetModule as ModuleKey);
                          }
                        }}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800"
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{n.message}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Ayuda contextual"
                onClick={() => setShowHelp(true)}
                className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <HelpCircle className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              </button>

              <button
                type="button"
                aria-label="Cambiar tema claro u oscuro"
                onClick={() => setDarkMode((v) => !v)}
                className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {darkMode ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-600" />
                )}
              </button>

              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowUserMenu((v) => !v)}
                  className="inline-flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs text-left"
                >
                  <span className="w-7 h-7 rounded-lg bg-rose-600 text-white font-semibold text-[11px] flex items-center justify-center shrink-0">
                    {getInitials(boot.activeUser.fullName)}
                  </span>
                  <div className="hidden sm:block min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[135px]">
                      {boot.activeUser.fullName}
                    </div>
                    <div className="text-[10px] text-rose-600 dark:text-rose-400 truncate max-w-[135px]">
                      {boot.roleDef.name}
                    </div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                {showUserMenu && (
                  <div className="absolute right-0 mt-1.5 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-2 z-40 text-xs">
                    <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{boot.activeUser.fullName}</div>
                      <div className="text-[11px] text-rose-600 dark:text-rose-400">{boot.roleDef.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{boot.activeUser.email}</div>
                      {ssoProfile && (
                        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          <div className="font-semibold text-indigo-600 dark:text-indigo-400">
                            {ssoProfile.simulated ? 'SSO APLoginTotal (Simulado)' : 'SSO APLoginTotal'}
                          </div>
                          <div>
                            RUT: <span className="font-mono text-slate-700 dark:text-slate-200">{ssoProfile.rut}</span>
                          </div>
                          {ssoProfile.servicio_titular?.servicio_nombre && (
                            <div className="truncate">
                              Servicio: <span className="text-slate-700 dark:text-slate-200">{ssoProfile.servicio_titular.servicio_nombre}</span>
                            </div>
                          )}
                          {ssoProfile.datos_contractuales?.unidad && (
                            <div className="truncate">
                              Unidad: <span className="text-slate-700 dark:text-slate-200">{ssoProfile.datos_contractuales.unidad}</span>
                              {ssoProfile.datos_contractuales.calidad ? ` · ${ssoProfile.datos_contractuales.calidad}` : ''}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserMenu(false);
                        setPwdCurrent('');
                        setPwdNew('');
                        setPwdConfirm('');
                        setPwdError(null);
                        setShowChangePassword(true);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                      <span>Cambiar mi contraseña</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenMfaModal}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200"
                    >
                      <span className="flex items-center gap-2">
                        <Shield className="w-3.5 h-3.5 text-slate-500" />
                        <span>Seguridad 2FA (TOTP)</span>
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          boot.mfaEnrolled
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {boot.mfaEnrolled ? 'Activo' : 'Configurar'}
                      </span>
                    </button>
                    <div className="pt-1 mt-1 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="w-full text-left px-2.5 py-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-medium"
                      >
                        Cerrar sesión (Salir)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Scope Filters Bar + Export CTA */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Establecimiento"
                value={effectiveInstitutionId}
                disabled={!isNetworkScoped}
                onChange={(e) => {
                  setInstitutionId(e.target.value);
                  setSectorId('ALL');
                  setActivePatientId(null);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] font-medium text-slate-800 dark:text-slate-200 disabled:opacity-75 disabled:cursor-not-allowed"
              >
                {boot.institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                  </option>
                ))}
                {isNetworkScoped && (
                  <option value="ALL">Toda la Red (Multiestablecimiento)</option>
                )}
              </select>

              <select
                aria-label="Sector territorial"
                value={effectiveSectorId}
                disabled={isSectorRestricted}
                onChange={(e) => setSectorId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] text-slate-700 dark:text-slate-300 disabled:opacity-75 disabled:cursor-not-allowed"
              >
                {!isSectorRestricted && <option value="ALL">Todos los sectores</option>}
                {availableSectors.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name} ({sec.rurality})
                  </option>
                ))}
              </select>

              <select
                aria-label="Corte rápido"
                value={selectedPresetId}
                onChange={(e) => {
                  const found = cutDatePresets.find((p) => p.id === e.target.value);
                  if (found) setCutDate(found.cutDate);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] font-mono text-slate-700 dark:text-slate-300"
              >
                {cutDatePresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
                {selectedPresetId === 'custom' && (
                  <option value="custom">Corte personalizado ({cutDate})</option>
                )}
              </select>

              <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] text-[11px] text-slate-500">
                <span>Corte:</span>
                <input
                  type="date"
                  value={cutDate}
                  onChange={(e) => setCutDate(e.target.value || getLocalIsoDate())}
                  className="bg-transparent font-mono text-slate-800 dark:text-slate-200 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleQuickExport}
                disabled={!workspace}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-50 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Exportar XLSX</span>
              </button>
            </div>
          </div>
        </header>

        {toastMsg && (
          <div className="mx-4 md:mx-6 mt-1 px-4 py-2 rounded-xl bg-slate-900 dark:bg-rose-700 text-white text-xs font-medium shadow-md">
            {toastMsg}
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 md:px-6 py-4 overflow-y-auto">
          {loadingWs || !workspace ? (
            <SkeletonRows rows={8} />
          ) : activeFullPatient ? (
            <PatientRecordView
              patient={activeFullPatient}
              needs={workspace.clinicalNeeds}
              appointments={workspace.appointments}
              rescues={workspace.rescues}
              roleDef={boot.roleDef}
              cutDate={cutDate}
              onBack={() => setActivePatientId(null)}
              onPatientUpdated={() => {
                queryClient.invalidateQueries({ queryKey: ['workspace'] });
                if (activePatientId) {
                  queryClient.invalidateQueries({ queryKey: ['patient', activePatientId] });
                }
              }}
              onRequestAppointment={(p, n) => handleRequestAppointment(p, n)}
            />
          ) : (
            <>
              {activeModule === 'dashboard' && (
                <DashboardView
                  patients={workspace.patients}
                  needs={workspace.clinicalNeeds}
                  appointments={workspace.appointments}
                  rescues={workspace.rescues}
                  dqIssues={boot.dataQualityIssues}
                  targets={boot.institutionalTargets}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  institutions={boot.institutions}
                  institutionId={effectiveInstitutionId}
                  userInstitutionId={boot.activeUser.institutionId}
                  onTargetsUpdated={() => {
                    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    showToast('Metas institucionales actualizadas y aplicadas al tablero.');
                  }}
                  onDrilldownPatients={(filter) => {
                    setDrilldownFilter(filter);
                    setActiveModule('pacientes');
                  }}
                  onNavigateModule={(mod) => setActiveModule(mod as ModuleKey)}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                />
              )}

              {activeModule === 'prioridades' && (
                <PriorityCenterView
                  patients={workspace.patients}
                  needs={workspace.clinicalNeeds}
                  appointments={workspace.appointments}
                  users={boot.users}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  onNeedUpdated={() => queryClient.invalidateQueries({ queryKey: ['workspace'] })}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                  onRequestAppointment={(p, n) => handleRequestAppointment(p, n)}
                />
              )}

              {activeModule === 'pacientes' && (
                <PatientsView
                  patients={workspace.patients}
                  needs={workspace.clinicalNeeds}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  demoMode={boot.demoMode}
                  initialDrilldown={drilldownFilter}
                  onClearDrilldown={() => setDrilldownFilter(null)}
                  onOpenRecord={(id) => handleOpenFullRecord(id)}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                  onBulkCreateCohort={async (name, patientIds) => {
                    await pscvApi.createCohort({
                      institutionId: effectiveInstitutionId,
                      name,
                      mode: 'Histórica',
                      logicOperator: 'AND',
                      criteria: [],
                      snapshotPatientIds: patientIds,
                    });
                    await queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    showToast(`Cohorte "${name}" guardada con ${patientIds.length} pacientes.`);
                  }}
                  onBulkRequestAppointment={async (patientIds) => {
                    const res = await pscvApi.bulkCreateAppointments({
                      patientIds,
                      appointmentType: 'Control PSCV masivo',
                      notes: 'Solicitud masiva desde Gestión de Pacientes',
                    });
                    await queryClient.invalidateQueries({ queryKey: ['workspace'] });
                    showToast(
                      `${res.createdCount} solicitudes de citación creadas (${res.deduplicatedCount} ya tenían cita/solicitud abierta).`
                    );
                  }}
                />
              )}

              {activeModule === 'agenda' && (
                <AgendaKanbanView
                  appointments={workspace.appointments}
                  patients={workspace.patients}
                  needs={workspace.clinicalNeeds}
                  users={boot.users}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  onAppointmentUpdated={() => queryClient.invalidateQueries({ queryKey: ['workspace'] })}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                  onNavigateModule={(mod) => setActiveModule(mod as ModuleKey)}
                />
              )}

              {activeModule === 'continuidad' && (
                <ContinuityRescueView
                  rescues={workspace.rescues}
                  patients={workspace.patients}
                  roleDef={boot.roleDef}
                  onRescueUpdated={() => queryClient.invalidateQueries({ queryKey: ['workspace'] })}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                />
              )}

              {(activeModule === 'examenes' || activeModule === 'derivaciones' || activeModule === 'ges') && (
                <ExamsReferralsGesView
                  mode={activeModule}
                  patients={workspace.patients}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  onUpdated={() => queryClient.invalidateQueries({ queryKey: ['workspace'] })}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                />
              )}

              {activeModule === 'farmacia' && (
                <PharmacyView
                  patients={workspace.patients}
                  needs={workspace.clinicalNeeds}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  onPharmacyUpdated={() => queryClient.invalidateQueries({ queryKey: ['workspace'] })}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                  onOpenFullRecord={(id) => handleOpenFullRecord(id)}
                  onRequestAppointment={(p, n) => handleRequestAppointment(p, n)}
                  onNavigateImports={() => setActiveModule('importaciones')}
                />
              )}

              {activeModule === 'programacion' && (
                <CareProgrammingView patients={workspace.patients} />
              )}

              {(activeModule === 'poblacional' ||
                activeModule === 'cohortes' ||
                activeModule === 'simulador' ||
                activeModule === 'rem') && (
                <IntelligenceModulesView
                  mode={activeModule}
                  patients={workspace.patients}
                  cohorts={boot.cohorts}
                  targets={boot.institutionalTargets}
                  institutions={boot.institutions}
                  remSnapshots={boot.remSnapshots}
                  institutionId={effectiveInstitutionId}
                  userInstitutionId={boot.activeUser.institutionId}
                  cutDate={cutDate}
                  roleDef={boot.roleDef}
                  onCohortCreated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onCohortDeleted={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onRemSnapshotCreated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onTargetsUpdated={() => {
                    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    showToast('Metas institucionales actualizadas.');
                  }}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                />
              )}

              {activeModule === 'copilot' && (
                <CopilotView
                  institutionId={effectiveInstitutionId}
                  sectorId={effectiveSectorId}
                  cutDate={cutDate}
                  patients={workspace.patients}
                  roleDef={boot.roleDef}
                  privacyPolicy={boot.privacyPolicy}
                  offlineIntranetMode={boot.securityPosture?.offlineIntranetMode}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                />
              )}

              {(activeModule === 'importaciones' || activeModule === 'calidad') && (
                <ImportsQualityView
                  mode={activeModule}
                  institutionId={effectiveInstitutionId}
                  patients={workspace.patients}
                  importJobs={boot.importJobs}
                  dqIssues={boot.dataQualityIssues}
                  roleDef={boot.roleDef}
                  onImportExecuted={() => {
                    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    queryClient.invalidateQueries({ queryKey: ['workspace'] });
                  }}
                  onDqUpdated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onOpenQuickPatient={(id) => setQuickPatientId(id)}
                />
              )}

              {(activeModule === 'biblioteca' ||
                activeModule === 'reglas' ||
                activeModule === 'usuarios' ||
                activeModule === 'auditoria' ||
                activeModule === 'privacidad' ||
                activeModule === 'configuracion') && (
                <GovernanceAdminView
                  mode={activeModule}
                  normativeDocuments={boot.normativeDocuments}
                  clinicalRules={boot.clinicalRules}
                  users={boot.users}
                  rolesCatalog={boot.rolesCatalog}
                  institutions={boot.institutions}
                  sectors={boot.sectors}
                  institutionalTargets={boot.institutionalTargets}
                  selectedInstitutionId={effectiveInstitutionId}
                  userInstitutionId={boot.activeUser.institutionId}
                  patients={workspace.patients}
                  privacyPolicy={boot.privacyPolicy}
                  arcopRequests={boot.arcopRequests}
                  securityIncidents={boot.securityIncidents}
                  ratRecords={boot.ratRecords ?? []}
                  dpiaAssessments={boot.dpiaAssessments ?? []}
                  securityPosture={boot.securityPosture}
                  roleDef={boot.roleDef}
                  onRuleUpdated={() => {
                    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    queryClient.invalidateQueries({ queryKey: ['workspace'] });
                  }}
                  onRuleCreated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onDocCreated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onUserUpdated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onGovernanceUpdated={() => queryClient.invalidateQueries({ queryKey: ['bootstrap'] })}
                  onTargetsUpdated={() => {
                    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    showToast('Metas institucionales guardadas correctamente.');
                  }}
                  onDemoReset={async () => {
                    await pscvApi.resetDemo();
                    await queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                    await queryClient.invalidateQueries({ queryKey: ['workspace'] });
                    showToast('Ambiente demostrativo restaurado (bitácora inmutable preservada).');
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Persistent Quick Patient Drawer from any module */}
      <PatientQuickDrawer
        patient={quickPatient}
        needs={workspace?.clinicalNeeds ?? []}
        cutDate={cutDate}
        roleDef={boot.roleDef}
        onClose={() => setQuickPatientId(null)}
        onOpenFullRecord={handleOpenFullRecord}
        onRequestAppointment={(p) => handleRequestAppointment(p)}
        onPatientStatusUpdated={(res) => {
          queryClient.invalidateQueries({ queryKey: ['workspace'] });
          queryClient.invalidateQueries({ queryKey: ['patient', res.patient.id] });
          showToast(
            `${res.patient.fullName} actualizado a estado ${res.patient.programStatus}.`
          );
        }}
      />

      {/* Contextual Help Drawer */}
      <SideDrawer
        open={showHelp}
        onClose={() => setShowHelp(false)}
        title="Ayuda Contextual — PSCV Intelligence PRO"
        subtitle="Guía operativa y marco de seguridad clínica"
      >
        <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>
            <strong>Alcance institucional:</strong> Plataforma complementaria a la ficha clínica electrónica para gestión proactiva del PSCV, ECICEP, salud cardiorrenal, continuidad del cuidado y estadísticas REM. No sustituye el criterio profesional ni la prescripción médica.
          </p>
          <p>
            <strong>Reglas validadas vs pendientes:</strong> Solo las reglas normativas en estado <em>Activa</em> y <em>Validada</em> generan necesidades asistenciales. Las reglas en revisión (como el Consenso 2026 o celdas DEIS preliminares) permanecen señalizadas sin generar alertas automáticas.
          </p>
          <p>
            <strong>Privacidad e IA:</strong> PSCV Copilot recibe exclusivamente datos estadísticos agregados y anonimizados. Ningún identificador personal se envía a servicios externos.
          </p>
        </div>
      </SideDrawer>
      {/* Change Own Password Modal */}
      <ModalDialog
        open={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        title="Cambiar Contraseña Personal"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setPwdError(null);
            if (pwdNew.length < 8) {
              setPwdError('La nueva contraseña debe tener al menos 8 caracteres.');
              return;
            }
            if (pwdNew !== pwdConfirm) {
              setPwdError('Las contraseñas nuevas no coinciden.');
              return;
            }
            setPwdSaving(true);
            try {
              const res = await pscvApi.changeOwnPassword(pwdCurrent, pwdNew);
              setAuthToken(res.token);
              setAuthTokenState(res.token);
              setShowChangePassword(false);
              showToast('Contraseña actualizada y sesión rotada correctamente.');
            } catch (err: unknown) {
              setPwdError(err instanceof Error ? err.message : 'No fue posible actualizar la contraseña.');
            } finally {
              setPwdSaving(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          {pwdError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
              {pwdError}
            </div>
          )}
          <div>
            <label className="block font-medium mb-1">Contraseña actual</label>
            <input
              type="password"
              required
              value={pwdCurrent}
              onChange={(e) => setPwdCurrent(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">
              Nueva contraseña (mín. 8 caracteres, mayúscula, minúscula y número)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={pwdNew}
              onChange={(e) => setPwdNew(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Confirmar nueva contraseña</label>
            <input
              type="password"
              required
              minLength={8}
              value={pwdConfirm}
              onChange={(e) => setPwdConfirm(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowChangePassword(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pwdSaving}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-700 disabled:opacity-50"
            >
              {pwdSaving ? 'Guardando...' : 'Actualizar contraseña'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Real TOTP 2FA Security Modal */}
      <ModalDialog
        open={showMfaModal}
        onClose={() => setShowMfaModal(false)}
        title="Autenticación de Segundo Factor (2FA TOTP)"
        subtitle="Estándar RFC 6238 compatible con Google Authenticator, Microsoft Authenticator o FreeOTP"
      >
        <div className="space-y-3 text-xs">
          {mfaError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
              {mfaError}
            </div>
          )}

          {mfaRecoveryCodes && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
              <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                2FA TOTP activado correctamente. Guarda estos códigos de recuperación de un solo uso:
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                {mfaRecoveryCodes.map((code) => (
                  <div
                    key={code}
                    className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-center"
                  >
                    {code}
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                Estos códigos no volverán a mostrarse. Consérvalos en un lugar seguro.
              </div>
            </div>
          )}

          {mfaStatus && !mfaStatus.enrolled && !mfaSetupData && (
            <div className="space-y-3">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Activa el segundo factor TOTP para exigir un código dinámico de 6 dígitos en cada inicio de sesión institucional.
              </p>
              <button
                type="button"
                disabled={mfaBusy}
                onClick={async () => {
                  setMfaError(null);
                  setMfaBusy(true);
                  try {
                    const setup = await pscvApi.setupMfa();
                    setMfaSetupData(setup);
                  } catch (err: unknown) {
                    setMfaError(err instanceof Error ? err.message : 'No fue posible iniciar enrolamiento MFA.');
                  } finally {
                    setMfaBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-700 disabled:opacity-50"
              >
                {mfaBusy ? 'Generando clave TOTP...' : 'Generar Clave TOTP (RFC 6238)'}
              </button>
            </div>
          )}

          {mfaSetupData && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMfaError(null);
                setMfaBusy(true);
                try {
                  const res = await pscvApi.confirmMfa(mfaVerifyCode.trim());
                  setMfaRecoveryCodes(res.recoveryCodes);
                  setMfaSetupData(null);
                  setMfaStatus({
                    mfaEnabled: true,
                    enrolled: true,
                    verifiedAt: new Date().toISOString(),
                    remainingRecoveryCodes: res.recoveryCodes.length,
                  });
                  await queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                  showToast('Segundo factor TOTP activado en tu cuenta institucional.');
                } catch (err: unknown) {
                  setMfaError(err instanceof Error ? err.message : 'Código de confirmación inválido.');
                } finally {
                  setMfaBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="font-semibold">1. Ingresa esta clave secreta en tu app autenticadora:</div>
                <div className="font-mono text-sm font-bold tracking-wider text-rose-700 dark:text-rose-300 select-all">
                  {mfaSetupData.secretBase32}
                </div>
                <div className="text-[11px] text-slate-500 break-all">
                  URI otpauth: <span className="font-mono select-all">{mfaSetupData.otpAuthUri}</span>
                </div>
                {(mfaSetupData.serverTimeUtc || mfaStatus?.serverTimeUtc) && (
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300 pt-1">
                    Hora UTC del servidor:{' '}
                    <span className="font-mono font-semibold">
                      {(mfaSetupData.serverTimeUtc || mfaStatus?.serverTimeUtc)?.slice(0, 19).replace('T', ' ')} UTC
                    </span>{' '}
                    (verificar sincronización horaria en estaciones intranet).
                  </div>
                )}
              </div>
              <div>
                <label className="block font-medium mb-1">
                  2. Ingresa el código de 6 dígitos generado por tu app para confirmar:
                </label>
                <input
                  type="text"
                  required
                  value={mfaVerifyCode}
                  onChange={(e) => setMfaVerifyCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMfaSetupData(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-700 disabled:opacity-50"
                >
                  {mfaBusy ? 'Confirmando...' : 'Confirmar y Activar 2FA'}
                </button>
              </div>
            </form>
          )}

          {mfaStatus?.enrolled && !mfaSetupData && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMfaError(null);
                setMfaBusy(true);
                try {
                  await pscvApi.disableMfa(mfaDisablePassword, mfaDisableCode.trim());
                  setMfaStatus({
                    mfaEnabled: false,
                    enrolled: false,
                    verifiedAt: null,
                    remainingRecoveryCodes: 0,
                  });
                  setMfaRecoveryCodes(null);
                  setMfaDisablePassword('');
                  setMfaDisableCode('');
                  await queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
                  showToast('Segundo factor TOTP desactivado y registrado en auditoría.');
                } catch (err: unknown) {
                  setMfaError(err instanceof Error ? err.message : 'No fue posible desactivar 2FA.');
                } finally {
                  setMfaBusy(false);
                }
              }}
              className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800"
            >
              <div className="text-slate-600 dark:text-slate-300">
                Estado actual: <strong className="text-emerald-700 dark:text-emerald-400">2FA TOTP Activo</strong> · Códigos de recuperación disponibles:{' '}
                <strong className="font-mono">{mfaStatus.remainingRecoveryCodes}</strong>
              </div>
              <div>
                <label className="block font-medium mb-1">Contraseña actual (para desactivar 2FA)</label>
                <input
                  type="password"
                  required
                  value={mfaDisablePassword}
                  onChange={(e) => setMfaDisablePassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Código TOTP actual o código de recuperación</label>
                <input
                  type="text"
                  required
                  value={mfaDisableCode}
                  onChange={(e) => setMfaDisableCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                >
                  {mfaBusy ? 'Procesando...' : 'Desactivar 2FA'}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalDialog>

      {/* Visual Inactivity Auto-Lock Warning Modal */}
      <ModalDialog
        open={idleWarningSeconds !== null}
        onClose={() => {
          lastActivityRef.current = Date.now();
          setIdleWarningSeconds(null);
        }}
        title="Bloqueo Automático por Inactividad"
        subtitle="Protección de ficha clínica en estaciones compartidas (Ley N° 20.584 / Ley N° 21.719)"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Tu sesión ha permanecido inactiva y se cerrará automáticamente en{' '}
            <strong className="font-mono text-rose-700 dark:text-rose-400">{idleWarningSeconds ?? 0} segundos</strong>, limpiando la memoria local de fichas clínicas.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => void handleLogout('Sesión cerrada manualmente desde aviso de inactividad.')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Cerrar sesión ahora
            </button>
            <button
              type="button"
              onClick={() => {
                lastActivityRef.current = Date.now();
                setIdleWarningSeconds(null);
              }}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white font-medium hover:bg-rose-700"
            >
              Continuar trabajando
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}

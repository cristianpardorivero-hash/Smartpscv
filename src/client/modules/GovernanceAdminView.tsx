import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileCheck2,
  History,
  KeyRound,
  Lock,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Sliders,
  Target,
  Unplug,
  User,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { simulateRuleEvaluation } from '../../shared/rulesEngine';
import { isSafeHttpsUrl, sanitizeExternalUrl } from '../../shared/security';
import {
  ArcopRequest,
  ArcopRightType,
  ArcopStatus,
  AuditChainVerification,
  AuditLogEntry,
  ClinicalRule,
  DatabaseConnectionStatus,
  DatabaseSslMode,
  DatabaseTestResult,
  DlpPolicyMode,
  DpiaAssessment,
  IncidentSeverity,
  IncidentStatus,
  Institution,
  InstitutionalTarget,
  NormativeDocument,
  Patient,
  PrivacyGovernanceConfig,
  ProcessingActivityRecord,
  RoleCode,
  RoleDefinition,
  RuleScope,
  RuleTestCaseInput,
  Sector,
  SecurityIncident,
  SecurityPostureSummary,
  UserAccount,
} from '../../shared/types';
import { pscvApi } from '../api';
import { InstitutionalTargetsEditor } from '../components/TargetsConfigModal';
import { RoleProfilesConfigPanel } from './RoleProfilesConfigPanel';
import {
  ConfirmDialog,
  ModalDialog,
  ModuleHeader,
  PaginationBar,
  SegmentedTabs,
  StatusIndicator,
  SummaryStatCard,
  Surface,
} from '../components/ui';

export function GovernanceAdminView({
  mode,
  normativeDocuments,
  clinicalRules,
  users,
  rolesCatalog,
  institutions,
  sectors,
  institutionalTargets = [],
  selectedInstitutionId,
  userInstitutionId,
  patients = [],
  privacyPolicy,
  arcopRequests = [],
  securityIncidents = [],
  ratRecords = [],
  dpiaAssessments = [],
  securityPosture,
  roleDef,
  onRuleUpdated,
  onRuleCreated,
  onDocCreated,
  onUserUpdated,
  onGovernanceUpdated,
  onTargetsUpdated,
  onDemoReset,
}: {
  mode: 'biblioteca' | 'reglas' | 'usuarios' | 'auditoria' | 'privacidad' | 'configuracion';
  normativeDocuments: NormativeDocument[];
  clinicalRules: ClinicalRule[];
  users: UserAccount[];
  rolesCatalog: Record<RoleCode, RoleDefinition>;
  institutions: Institution[];
  sectors: Sector[];
  institutionalTargets?: InstitutionalTarget[];
  selectedInstitutionId?: string;
  userInstitutionId?: string;
  patients?: Patient[];
  privacyPolicy?: PrivacyGovernanceConfig;
  arcopRequests?: ArcopRequest[];
  securityIncidents?: SecurityIncident[];
  ratRecords?: ProcessingActivityRecord[];
  dpiaAssessments?: DpiaAssessment[];
  securityPosture?: SecurityPostureSummary;
  roleDef: RoleDefinition;
  onRuleUpdated: (rule: ClinicalRule) => void;
  onRuleCreated: (rule: ClinicalRule) => void;
  onDocCreated: (doc: NormativeDocument) => void;
  onUserUpdated?: (user: UserAccount) => void;
  onGovernanceUpdated?: () => void;
  onTargetsUpdated?: () => void;
  onDemoReset: () => Promise<void>;
}) {
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditTotalEntries, setAuditTotalEntries] = useState<number>(0);
  const [auditVerification, setAuditVerification] = useState<AuditChainVerification | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [govFeedback, setGovFeedback] = useState<string | null>(null);
  const [govError, setGovError] = useState<string | null>(null);
  const [pwdTargetUser, setPwdTargetUser] = useState<UserAccount | null>(null);
  const [pwdValue, setPwdValue] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);
  const [createUserSaving, setCreateUserSaving] = useState(false);
  const [createUserError, setCreateUserError] = useState<string | null>(null);
  const [newUserForm, setNewUserForm] = useState<{
    fullName: string;
    email: string;
    roleCode: RoleCode;
    institutionId: string;
    sectorId: string;
    password: string;
    confirmPassword: string;
    isActive: boolean;
  }>({
    fullName: '',
    email: '',
    roleCode: 'MEDICO',
    institutionId: institutions[0]?.id ?? '',
    sectorId: '',
    password: '',
    confirmPassword: '',
    isActive: true,
  });
  const [usersTab, setUsersTab] = useState<'cuentas' | 'perfiles'>('cuentas');
  const [privacyTab, setPrivacyTab] = useState<'politica' | 'arcop' | 'incidentes' | 'rat_eipd'>('politica');
  const [ruleSearch, setRuleSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(15);
  const [arcopPage, setArcopPage] = useState(1);
  const [arcopPageSize, setArcopPageSize] = useState(10);

  const [policyDraft, setPolicyDraft] = useState({
    allowExternalAi: privacyPolicy?.allowExternalAi ?? true,
    dlpMode: (privacyPolicy?.dlpMode ?? 'BLOQUEAR') as DlpPolicyMode,
    minimizeSensitiveExcelColumns: privacyPolicy?.minimizeSensitiveExcelColumns ?? true,
    retentionYears: privacyPolicy?.retentionYears ?? 15,
    legalBasisSummary: privacyPolicy?.legalBasisSummary ?? '',
    dpoContact: privacyPolicy?.dpoContact ?? '',
  });

  useEffect(() => {
    if (privacyPolicy) {
      setPolicyDraft({
        allowExternalAi: privacyPolicy.allowExternalAi,
        dlpMode: privacyPolicy.dlpMode,
        minimizeSensitiveExcelColumns: privacyPolicy.minimizeSensitiveExcelColumns,
        retentionYears: privacyPolicy.retentionYears,
        legalBasisSummary: privacyPolicy.legalBasisSummary,
        dpoContact: privacyPolicy.dpoContact,
      });
    }
  }, [privacyPolicy]);

  const [arcopForm, setArcopForm] = useState({
    patientId: '',
    requesterName: '',
    requesterRutMasked: '',
    rightType: 'Acceso' as ArcopRightType,
    description: '',
  });

  const [incidentForm, setIncidentForm] = useState({
    title: '',
    category: 'Acceso no autorizado' as SecurityIncident['category'],
    severity: 'Media' as IncidentSeverity,
    affectedRecordsEstimate: 0,
    containmentActions: '',
  });

  const [ratForm, setRatForm] = useState({
    activityName: '',
    purpose: '',
    legalBasis: 'Ley N° 20.584 y Ley N° 21.719 (interés público sanitario)',
    dataCategories: 'Identificadores seudonimizados y datos clínicos PSCV',
    recipients: 'Equipo clínico APS autorizado y DEIS/MINSAL (agregado)',
    internationalTransfer: false,
    retentionPeriod: '15 años (DS N° 41 MINSAL)',
    securityMeasures: 'RBAC en servidor, AES-256-GCM en reposo, auditoría SHA-256 inmutable',
  });

  const [ruleScopeFilter, setRuleScopeFilter] = useState<'ALL' | RuleScope>('ALL');
  const [simRule, setSimRule] = useState<ClinicalRule | null>(null);
  const [simInput, setSimInput] = useState<RuleTestCaseInput>({
    age: 65,
    pas: 146,
    pad: 88,
    hba1c: 7.4,
    ldl: 85,
    vfge: 68,
    rac: 22,
    daysOverdue: 35,
    daysSinceLastControl: 180,
    hasSecondaryEvent: true,
  });
  const [showNewRuleModal, setShowNewRuleModal] = useState(false);
  const [newRuleForm, setNewRuleForm] = useState({
    code: '',
    name: '',
    description: '',
    scope: 'Meta clínica individual' as RuleScope,
    documentTitle: 'Orientación Técnica PSCV MINSAL',
    sectionRef: 'Por validar',
    conditionExpression: '',
    actionSuggested: 'Evaluación profesional PSCV',
    validUntil: '',
  });
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [dbStatus, setDbStatus] = useState<DatabaseConnectionStatus | null>(null);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbTesting, setDbTesting] = useState(false);
  const [dbConnecting, setDbConnecting] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<DatabaseTestResult | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [dbSuccess, setDbSuccess] = useState<string | null>(null);
  const [dbForm, setDbForm] = useState<{
    connectBy: 'host' | 'url';
    url: string;
    host: string;
    port: number;
    database: string;
    username: string;
    password: string;
    sslMode: DatabaseSslMode;
    useSavedPassword: boolean;
    syncMode: 'load_or_seed' | 'push_local';
    createDatabaseIfMissing: boolean;
  }>({
    connectBy: 'host',
    url: 'postgresql://postgres@10.4.93.170:5432/postgres',
    host: '10.4.93.170',
    port: 5432,
    database: 'pscv',
    username: 'postgres',
    password: '',
    sslMode: 'disable',
    useSavedPassword: false,
    syncMode: 'load_or_seed',
    createDatabaseIfMissing: true,
  });

  const [docForm, setDocForm] = useState({
    title: '',
    issuer: 'MINSAL',
    year: 2026,
    version: 'v1.0',
    officialUrl: 'https://redcronicas.minsal.cl/',
    pdfFilename: '',
  });

  useEffect(() => {
    if (mode === 'auditoria' && roleDef.canViewAudit) {
      pscvApi
        .getAuditLogs(500)
        .then((res) => {
          setAuditLogs(res.auditLogs);
          setAuditTotalEntries(res.totalEntries);
          setAuditVerification(res.verification);
        })
        .catch((err) => setAuditError(err.message));
    }
  }, [mode, roleDef.canViewAudit]);

  useEffect(() => {
    if (
      mode === 'configuracion' &&
      (roleDef.code === 'ADMIN_INSTITUCIONAL' || roleDef.canManageUsers || roleDef.canManageRules)
    ) {
      setDbLoading(true);
      pscvApi
        .getDatabaseStatus()
        .then((res) => {
          setDbStatus(res.status);
          const cfg = res.status.config;
          setDbForm((prev) => ({
            ...prev,
            connectBy: cfg.connectBy,
            host: cfg.host,
            port: cfg.port,
            database: cfg.database,
            username: cfg.username,
            sslMode: cfg.sslMode,
            useSavedPassword: cfg.hasPasswordConfigured,
            url: `postgresql://${encodeURIComponent(cfg.username)}@${cfg.host}:${cfg.port}/${cfg.database}`,
          }));
        })
        .catch((err) => setDbError(err.message))
        .finally(() => setDbLoading(false));
    }
  }, [mode, roleDef.code, roleDef.canManageUsers, roleDef.canManageRules]);

  const simResult = useMemo(
    () => (simRule ? simulateRuleEvaluation(simRule, simInput) : null),
    [simRule, simInput]
  );

  if (mode === 'biblioteca') {
    const validatedDocs = normativeDocuments.filter((d) => d.reviewStatus === 'Vigente validado').length;
    const minsalDocs = normativeDocuments.filter((d) => d.issuer.includes('MINSAL') || d.issuer.includes('DEIS')).length;
    const pdfDocs = normativeDocuments.filter((d) => Boolean(d.pdfFilename)).length;

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<BookOpen className="w-5 h-5" />}
          title="Biblioteca Normativa MINSAL / DEIS / Marco Legal"
          description="Repositorio versionado de orientaciones técnicas, vías clínicas y leyes asociadas a las reglas del motor"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Total Documentos"
            value={normativeDocuments.length}
            tone="indigo"
            icon={<BookOpen className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Vigentes Validados"
            value={validatedDocs}
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Normas MINSAL / DEIS"
            value={minsalDocs}
            tone="sky"
            icon={<FileCheck2 className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Con Respaldo PDF"
            value={pdfDocs}
            tone="slate"
            icon={<Download className="w-4 h-4" />}
          />
        </div>

        {roleDef.canManageRules && (
          <Surface className="p-4 text-xs space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Registrar Documento Normativo / PDF Institucional
            </h3>
            {docError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                {docError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setDocError(null);
                if (!isSafeHttpsUrl(docForm.officialUrl)) {
                  setDocError('La URL oficial debe comenzar estrictamente con https:// (enlaces no seguros bloqueados).');
                  return;
                }
                try {
                  const res = await pscvApi.createNormativeDoc(docForm);
                  onDocCreated(res.document);
                  setDocForm({
                    title: '',
                    issuer: 'MINSAL',
                    year: 2026,
                    version: 'v1.0',
                    officialUrl: 'https://redcronicas.minsal.cl/',
                    pdfFilename: '',
                  });
                } catch (err: unknown) {
                  setDocError(err instanceof Error ? err.message : 'Error al registrar documento normativo.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-6 gap-2.5"
            >
              <input
                type="text"
                placeholder="Título del documento..."
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                className="sm:col-span-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                required
              />
              <input
                type="url"
                placeholder="https://..."
                value={docForm.officialUrl}
                onChange={(e) => setDocForm({ ...docForm, officialUrl: e.target.value })}
                className="sm:col-span-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                required
              />
              <input
                type="text"
                placeholder="Versión"
                value={docForm.version}
                onChange={(e) => setDocForm({ ...docForm, version: e.target.value })}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors"
              >
                Guardar (HTTPS)
              </button>
            </form>
          </Surface>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {normativeDocuments.map((d) => {
            const safeUrl = sanitizeExternalUrl(d.officialUrl);
            const isValid = d.reviewStatus === 'Vigente validado';
            return (
              <Surface
                key={d.id}
                className={`p-4 space-y-2 border-l-4 ${isValid ? 'border-l-emerald-500' : 'border-l-amber-500'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-start gap-2">
                    <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <span>{d.title}</span>
                  </div>
                  <StatusIndicator tone={isValid ? 'success' : 'warning'} label={d.reviewStatus} />
                </div>
                <div className="text-slate-500">
                  {d.issuer} · Año {d.year} · Versión {d.version}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Módulos: {d.relatedModules.join(', ')} · Validador: {d.validatorName}
                </div>
                <div className="pt-1 flex items-center justify-between">
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                    >
                      Fuente oficial HTTPS <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400">
                      Enlace bloqueado (esquema no HTTPS)
                    </span>
                  )}
                  {d.pdfFilename && <span className="font-mono text-[11px] text-slate-400">{d.pdfFilename}</span>}
                </div>
              </Surface>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === 'reglas') {
    const rq = ruleSearch.trim().toLowerCase();
    const filteredRules = clinicalRules.filter((r) => {
      if (ruleScopeFilter !== 'ALL' && r.scope !== ruleScopeFilter) return false;
      if (!rq) return true;
      return (
        r.code.toLowerCase().includes(rq) ||
        r.name.toLowerCase().includes(rq) ||
        r.description.toLowerCase().includes(rq)
      );
    });
    const activeValidCount = clinicalRules.filter((r) => r.status === 'Activa' && r.isNormativelyValidated).length;
    const pendingValidCount = clinicalRules.filter((r) => !r.isNormativelyValidated).length;
    const suspendedCount = clinicalRules.filter((r) => r.status === 'Suspendida').length;

    const handleCreateDraftRule = async (e: React.FormEvent) => {
      e.preventDefault();
      const ruleType =
        newRuleForm.scope === 'Criterio estadístico REM'
          ? 'Estadística'
          : newRuleForm.scope === 'Meta institucional'
          ? 'Institucional'
          : 'Clínica';
      const res = await pscvApi.createRule({
        ...newRuleForm,
        ruleType,
        validUntil: newRuleForm.validUntil || null,
      });
      onRuleCreated(res.rule);
      setShowNewRuleModal(false);
      setNewRuleForm({
        code: '',
        name: '',
        description: '',
        scope: 'Meta clínica individual',
        documentTitle: 'Orientación Técnica PSCV MINSAL',
        sectionRef: 'Por validar',
        conditionExpression: '',
        actionSuggested: 'Evaluación profesional PSCV',
        validUntil: '',
      });
    };

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<Sliders className="w-5 h-5" />}
          title="Motor Central de Reglas Clínicas y REM"
          description="Separación estricta entre metas individuales, criterios REM y metas institucionales · Solo las reglas validadas generan alertas activas"
          actions={
            roleDef.canManageRules && (
              <button
                type="button"
                onClick={() => setShowNewRuleModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Nueva Regla (Borrador)
              </button>
            )
          }
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Total Reglas"
            value={clinicalRules.length}
            tone="indigo"
            icon={<Sliders className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Activas y Validadas"
            value={activeValidCount}
            tone="emerald"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Pendientes Validación"
            value={pendingValidCount}
            tone="amber"
            icon={<AlertTriangle className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Suspendidas"
            value={suspendedCount}
            tone="slate"
            icon={<Shield className="w-4 h-4" />}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            value={ruleScopeFilter}
            onChange={(v) => setRuleScopeFilter(v as 'ALL' | RuleScope)}
            items={[
              { id: 'ALL', label: 'Todas', count: clinicalRules.length },
              { id: 'Meta clínica individual', label: 'Meta clínica' },
              { id: 'Criterio estadístico REM', label: 'Estadística REM' },
              { id: 'Meta institucional', label: 'Meta institucional' },
            ]}
          />
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ruleSearch}
              onChange={(e) => setRuleSearch(e.target.value)}
              placeholder="Buscar código o nombre de regla..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        <div className="space-y-3">
          {filteredRules.map((r) => {
            const isReady = r.status === 'Activa' && r.isNormativelyValidated;
            return (
              <Surface
                key={r.id}
                className={`p-4 text-xs space-y-2.5 border-l-4 ${
                  isReady ? 'border-l-emerald-500' : 'border-l-amber-500'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                      {r.code}
                    </span>
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{r.name}</span>
                    <span className="text-slate-500">
                      ({r.scope} · v{r.version})
                    </span>
                  </div>
                  <StatusIndicator
                    tone={isReady ? 'success' : 'warning'}
                    label={r.isNormativelyValidated ? `${r.status} · Validada` : `${r.status} · Inactiva (sin respaldo validado)`}
                  />
                </div>

                <p className="text-slate-600 dark:text-slate-400">{r.description}</p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono">
                    Condición: {r.conditionExpression}
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div><strong>Población objetivo:</strong> {r.targetPopulation}</div>
                    <div><strong>Excepciones:</strong> {r.exclusions}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                  <span>
                    Fuente: {r.documentTitle} ({r.sectionRef}) · Vigencia: {r.effectiveFrom}
                    {r.validUntil ? ` hasta ${r.validUntil}` : ' (abierta)'} · Validador: {r.validatorName}
                    {r.validationDate ? ` (${r.validationDate})` : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryId(expandedHistoryId === r.id ? null : r.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <History className="w-3 h-3" /> Historial ({r.versionHistory?.length ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimRule(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Sliders className="w-3 h-3" /> Simular y Probar
                    </button>
                    {roleDef.canManageRules && (
                      <>
                        {!r.isNormativelyValidated && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await pscvApi.updateRule(r.id, {
                                isNormativelyValidated: true,
                                status: 'Activa',
                                reason: 'Validación normativa y activación controlada',
                              });
                              onRuleUpdated(res.rule);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 font-medium"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Validar y Activar
                          </button>
                        )}
                        {r.status === 'Activa' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await pscvApi.updateRule(r.id, {
                                status: 'Suspendida',
                                reason: 'Suspensión temporal controlada',
                              });
                              onRuleUpdated(res.rule);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-amber-300 text-amber-700 dark:text-amber-400"
                          >
                            Suspender
                          </button>
                        )}
                        {r.status === 'Suspendida' && r.isNormativelyValidated && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await pscvApi.updateRule(r.id, {
                                status: 'Activa',
                                reason: 'Reactivación controlada de regla validada',
                              });
                              onRuleUpdated(res.rule);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-indigo-600 text-indigo-700 dark:text-indigo-300"
                          >
                            Reactivar
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

              {expandedHistoryId === r.id && r.versionHistory && r.versionHistory.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Historial de versiones:</div>
                  {r.versionHistory.map((vh, idx) => (
                    <div key={idx}>
                      <span className="font-mono">v{vh.version}</span> · {vh.updatedAt} · {vh.updatedBy}: {vh.changeNote}
                    </div>
                  ))}
                </div>
              )}
              </Surface>
            );
          })}
        </div>

        <ModalDialog
          open={Boolean(simRule && simResult)}
          onClose={() => setSimRule(null)}
          title={simRule ? `Simulador y Pruebas Automáticas: ${simRule.code}` : ''}
          subtitle={simRule?.conditionExpression}
          maxWidthClass="max-w-xl"
        >
          {simRule && simResult && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-500">Edad (años)</span>
                  <input
                    type="number"
                    value={simInput.age}
                    onChange={(e) => setSimInput({ ...simInput, age: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">PAS (mmHg)</span>
                  <input
                    type="number"
                    value={simInput.pas ?? 128}
                    onChange={(e) => setSimInput({ ...simInput, pas: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">PAD (mmHg)</span>
                  <input
                    type="number"
                    value={simInput.pad ?? 78}
                    onChange={(e) => setSimInput({ ...simInput, pad: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">HbA1c (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={simInput.hba1c ?? 6.5}
                    onChange={(e) => setSimInput({ ...simInput, hba1c: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">LDL (mg/dL)</span>
                  <input
                    type="number"
                    value={simInput.ldl ?? 85}
                    onChange={(e) => setSimInput({ ...simInput, ldl: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">VFGe</span>
                  <input
                    type="number"
                    value={simInput.vfge ?? 75}
                    onChange={(e) => setSimInput({ ...simInput, vfge: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">RAC (mg/g)</span>
                  <input
                    type="number"
                    value={simInput.rac ?? 15}
                    onChange={(e) => setSimInput({ ...simInput, rac: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Días atraso</span>
                  <input
                    type="number"
                    value={simInput.daysOverdue ?? 0}
                    onChange={(e) =>
                      setSimInput({
                        ...simInput,
                        daysOverdue: Number(e.target.value),
                        daysSinceLastControl: Number(e.target.value) + 180,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Evaluación del Motor Central:</span>
                  <StatusIndicator
                    tone={simResult.triggered ? 'warning' : 'success'}
                    label={simResult.triggered ? `Condición activada (${simRule.priority})` : 'Dentro de meta'}
                  />
                </div>
                <p className="text-slate-600 dark:text-slate-300">{simResult.evaluationNote}</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-400">
                  Acción configurada: {simResult.suggestedAction}
                </p>
              </div>

              {simResult.testResults.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold">Casos de prueba normativos ejecutados ({simResult.testResults.length}):</div>
                  {simResult.testResults.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-2 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <span>{tr.label}</span>
                      <StatusIndicator
                        tone={tr.passed ? 'success' : 'danger'}
                        label={tr.passed ? 'Aprobado' : 'Fallo'}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </ModalDialog>

        <ModalDialog
          open={showNewRuleModal}
          onClose={() => setShowNewRuleModal(false)}
          title="Registrar Nueva Regla (Estado Inicial: Borrador Inactivo)"
          subtitle="Toda regla nueva requiere validación normativa explícita antes de generar alertas"
        >
          <form onSubmit={handleCreateDraftRule} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span>Código</span>
                <input
                  type="text"
                  required
                  placeholder="Ej. PSCV-LOCAL-02"
                  value={newRuleForm.code}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, code: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span>Ámbito</span>
                <select
                  value={newRuleForm.scope}
                  onChange={(e) => setNewRuleForm({ ...newRuleForm, scope: e.target.value as RuleScope })}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Meta clínica individual">Meta clínica individual</option>
                  <option value="Criterio estadístico REM">Criterio estadístico REM</option>
                  <option value="Meta institucional">Meta institucional</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1">
              <span>Nombre de la regla</span>
              <input
                type="text"
                required
                value={newRuleForm.name}
                onChange={(e) => setNewRuleForm({ ...newRuleForm, name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block space-y-1">
              <span>Descripción y respaldo normativo</span>
              <textarea
                rows={2}
                required
                value={newRuleForm.description}
                onChange={(e) => setNewRuleForm({ ...newRuleForm, description: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="block space-y-1">
              <span>Expresión lógica / criterio</span>
              <input
                type="text"
                required
                value={newRuleForm.conditionExpression}
                onChange={(e) => setNewRuleForm({ ...newRuleForm, conditionExpression: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewRuleModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors">
                Crear en Borrador
              </button>
            </div>
          </form>
        </ModalDialog>
      </div>
    );
  }

  if (mode === 'usuarios') {
    const activeUsersCount = users.filter((u) => u.isActive).length;
    const mfaUsersCount = users.filter((u) => u.mfaEnabled).length;
    const suspendedUsersCount = users.filter((u) => !u.isActive).length;

    const availableRoles = Object.values(rolesCatalog);
    const selectedRolePreview = rolesCatalog[newUserForm.roleCode] ?? availableRoles[0];
    const sectorsForSelectedInstitution = sectors.filter(
      (s) => s.institutionId === (newUserForm.institutionId || institutions[0]?.id)
    );

    const openCreateUserModal = () => {
      setGovError(null);
      setGovFeedback(null);
      setCreateUserError(null);
      setNewUserForm({
        fullName: '',
        email: '',
        roleCode: 'MEDICO',
        institutionId: institutions[0]?.id ?? '',
        sectorId: '',
        password: '',
        confirmPassword: '',
        isActive: true,
      });
      setShowCreateUserModal(true);
    };

    const closeCreateUserModal = () => {
      setShowCreateUserModal(false);
      setCreateUserError(null);
      setNewUserForm((prev) => ({ ...prev, password: '', confirmPassword: '' }));
    };

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<Users className="w-5 h-5" />}
          title="Usuarios, Roles y Matriz de Permisos (RBAC)"
          description="Mínimo privilegio conforme a Leyes 19.628, 21.719 y 20.584 · Personal administrativo restringido a funciones operativas"
          actions={
            roleDef.canManageUsers && (
              <button
                type="button"
                onClick={openCreateUserModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Crear usuario
              </button>
            )
          }
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Total Cuentas"
            value={users.length}
            tone="indigo"
            icon={<Users className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Cuentas Activas"
            value={activeUsersCount}
            tone="emerald"
            icon={<UserCheck className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Con 2FA TOTP"
            value={mfaUsersCount}
            tone="sky"
            icon={<ShieldCheck className="w-4 h-4" />}
          />
          <SummaryStatCard
            label="Suspendidas"
            value={suspendedUsersCount}
            tone={suspendedUsersCount > 0 ? 'rose' : 'slate'}
            icon={<Lock className="w-4 h-4" />}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            value={usersTab}
            onChange={(v) => {
              setUsersTab(v as 'cuentas' | 'perfiles');
              setGovError(null);
              setGovFeedback(null);
            }}
            items={[
              { id: 'cuentas', label: 'Cuentas de usuarios', count: users.length },
              {
                id: 'perfiles',
                label: 'Perfiles de roles y módulos',
                count: availableRoles.length,
              },
            ]}
          />
          {usersTab === 'cuentas' && roleDef.canManageUsers && (
            <button
              type="button"
              onClick={() => setUsersTab('perfiles')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-100/70 dark:hover:bg-indigo-950/70 transition-colors cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              Configurar roles y acceso a módulos
            </button>
          )}
        </div>

        {usersTab === 'perfiles' ? (
          <RoleProfilesConfigPanel
            rolesCatalog={rolesCatalog}
            users={users}
            activeRoleDef={roleDef}
            onRolesUpdated={() => onGovernanceUpdated?.()}
          />
        ) : (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 font-semibold">Usuario</th>
                  <th className="py-2.5 px-3 font-semibold">Rol</th>
                  <th className="py-2.5 px-3 font-semibold">Detalle Clínico</th>
                  <th className="py-2.5 px-3 font-semibold">Editar Clínico</th>
                  <th className="py-2.5 px-3 font-semibold">Citas</th>
                  <th className="py-2.5 px-3 font-semibold">Exportar</th>
                  <th className="py-2.5 px-3 font-semibold">MFA</th>
                  <th className="py-2.5 px-3 font-semibold">Estado</th>
                  {roleDef.canManageUsers && <th className="py-2.5 px-4 font-semibold">Credencial</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => {
                  const r = rolesCatalog[u.roleCode];
                  return (
                    <tr
                      key={u.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors border-l-4 ${
                        u.isActive ? 'border-l-emerald-500' : 'border-l-rose-500'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                            <User className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{u.fullName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                        {roleDef.canManageUsers ? (
                          <select
                            aria-label={`Rol de ${u.fullName}`}
                            value={u.roleCode}
                            onChange={async (e) => {
                              const nextRole = e.target.value as RoleCode;
                              if (nextRole === u.roleCode) return;
                              setGovError(null);
                              setGovFeedback(null);
                              try {
                                const res = await pscvApi.updateUser(u.id, { roleCode: nextRole });
                                onUserUpdated?.(res.user);
                                setGovFeedback(
                                  `Rol actualizado para ${u.fullName}: ${rolesCatalog[nextRole]?.name ?? nextRole}.`
                                );
                              } catch (err: unknown) {
                                setGovError(
                                  err instanceof Error ? err.message : 'No fue posible actualizar el rol del usuario.'
                                );
                              }
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[190px]"
                          >
                            {availableRoles.map((roleOpt) => (
                              <option
                                key={roleOpt.code}
                                value={roleOpt.code}
                                disabled={
                                  roleOpt.code === 'ADMIN_INSTITUCIONAL' &&
                                  roleDef.code !== 'ADMIN_INSTITUCIONAL'
                                }
                              >
                                {roleOpt.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          r.name
                        )}
                      </td>
                      <td className="py-2.5 px-3">{r.canViewClinicalDetail ? 'Sí' : 'Restringido'}</td>
                      <td className="py-2.5 px-3">{r.canEditClinical ? 'Sí' : 'No'}</td>
                      <td className="py-2.5 px-3">{r.canManageAppointments ? 'Sí' : 'No'}</td>
                      <td className="py-2.5 px-3">{r.canExportNominal ? 'Sí' : 'No'}</td>
                    <td className="py-2.5 px-3">
                      {roleDef.canManageUsers ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] ${
                              u.mfaEnabled
                                ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500'
                            }`}
                          >
                            {u.mfaEnabled ? '2FA Activo' : '2FA Inactivo'}
                          </span>
                          {u.mfaEnabled && (
                            <button
                              type="button"
                              onClick={async () => {
                                setGovError(null);
                                try {
                                  const res = await pscvApi.updateUser(u.id, { resetMfa: true });
                                  onUserUpdated?.(res.user);
                                  setGovFeedback(`Segundo factor TOTP restablecido para ${u.fullName}.`);
                                } catch (err: unknown) {
                                  setGovError(err instanceof Error ? err.message : 'No fue posible restablecer MFA.');
                                }
                              }}
                              className="px-2 py-0.5 rounded border border-amber-300 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-[11px]"
                            >
                              Resetear MFA
                            </button>
                          )}
                        </div>
                      ) : u.mfaEnabled ? (
                        'Activo'
                      ) : (
                        'Inactivo'
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {roleDef.canManageUsers ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setGovError(null);
                            try {
                              const res = await pscvApi.updateUser(u.id, { isActive: !u.isActive });
                              onUserUpdated?.(res.user);
                            } catch (err: unknown) {
                              setGovError(
                                err instanceof Error ? err.message : 'No fue posible actualizar el estado del usuario.'
                              );
                            }
                          }}
                          className={`px-2 py-0.5 rounded border ${
                            u.isActive
                              ? 'border-indigo-300 text-indigo-700 dark:text-indigo-400'
                              : 'border-red-300 text-red-700 dark:text-red-400'
                          }`}
                        >
                          {u.isActive ? 'Activo' : 'Suspendido'}
                        </button>
                      ) : (
                        <StatusIndicator tone={u.isActive ? 'success' : 'danger'} label={u.isActive ? 'Activo' : 'Suspendido'} />
                      )}
                    </td>
                    {roleDef.canManageUsers && (
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            setGovError(null);
                            setGovFeedback(null);
                            setPwdValue('');
                            setPwdTargetUser(u);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                        >
                          <KeyRound className="w-3 h-3" />
                          Definir clave
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </Surface>
        )}

        {govError && !pwdTargetUser && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {govError}
          </div>
        )}
        {govFeedback && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
            {govFeedback}
          </div>
        )}

        <ModalDialog
          open={Boolean(pwdTargetUser)}
          onClose={() => setPwdTargetUser(null)}
          title="Asignar / Restablecer Contraseña Institucional"
        >
          {pwdTargetUser && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setGovError(null);
                if (pwdValue.length < 8) {
                  setGovError('La contraseña debe tener al menos 8 caracteres.');
                  return;
                }
                setPwdSaving(true);
                try {
                  const res = await pscvApi.setUserPassword(pwdTargetUser.id, pwdValue);
                  onUserUpdated?.(res.user);
                  setGovFeedback(`Contraseña actualizada y sesiones previas revocadas para ${pwdTargetUser.fullName}.`);
                  setPwdTargetUser(null);
                } catch (err: unknown) {
                  setGovError(err instanceof Error ? err.message : 'No fue posible asignar la contraseña.');
                } finally {
                  setPwdSaving(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="font-semibold">{pwdTargetUser.fullName}</div>
                <div className="text-slate-500">{pwdTargetUser.email}</div>
              </div>
              {govError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                  {govError}
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">
                  Nueva contraseña (mín. 8 caracteres, mayúscula, minúscula y número)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwdValue}
                  onChange={(e) => setPwdValue(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwdTargetUser(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pwdSaving}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {pwdSaving ? 'Guardando...' : 'Guardar clave'}
                </button>
              </div>
            </form>
          )}
        </ModalDialog>

        <ModalDialog
          open={showCreateUserModal}
          onClose={closeCreateUserModal}
          title="Crear Nuevo Usuario Institucional"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setCreateUserError(null);

              const trimmedName = newUserForm.fullName.trim();
              const trimmedEmail = newUserForm.email.trim().toLowerCase();
              const targetInstitutionId = newUserForm.institutionId || institutions[0]?.id || '';

              if (trimmedName.length < 3) {
                setCreateUserError('Ingrese el nombre completo (al menos 3 caracteres).');
                return;
              }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
                setCreateUserError('Ingrese un correo electrónico institucional válido.');
                return;
              }
              if (!targetInstitutionId) {
                setCreateUserError('Seleccione un establecimiento válido.');
                return;
              }
              if (newUserForm.password.length < 8) {
                setCreateUserError('La contraseña debe tener al menos 8 caracteres.');
                return;
              }
              if (
                !/[A-Z]/.test(newUserForm.password) ||
                !/[a-z]/.test(newUserForm.password) ||
                !/[0-9]/.test(newUserForm.password)
              ) {
                setCreateUserError(
                  'La contraseña debe incluir al menos una letra mayúscula, una minúscula y un número.'
                );
                return;
              }
              if (newUserForm.password !== newUserForm.confirmPassword) {
                setCreateUserError('Las contraseñas ingresadas no coinciden.');
                return;
              }

              setCreateUserSaving(true);
              try {
                const res = await pscvApi.createUser({
                  fullName: trimmedName,
                  email: trimmedEmail,
                  roleCode: newUserForm.roleCode,
                  institutionId: targetInstitutionId,
                  sectorId: newUserForm.sectorId || null,
                  password: newUserForm.password,
                  isActive: newUserForm.isActive,
                });
                onUserUpdated?.(res.user);
                setGovFeedback(
                  `Cuenta creada para ${res.user.fullName} (${rolesCatalog[res.user.roleCode]?.name ?? res.user.roleCode}).`
                );
                closeCreateUserModal();
              } catch (err: unknown) {
                setCreateUserError(
                  err instanceof Error ? err.message : 'No fue posible crear la cuenta de usuario.'
                );
              } finally {
                setCreateUserSaving(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            {createUserError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
                {createUserError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">Nombre completo *</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={newUserForm.fullName}
                  onChange={(e) => setNewUserForm((prev) => ({ ...prev, fullName: e.target.value }))}
                  placeholder="Ej. Dra. Marcela Rojas"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">Correo institucional *</span>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="usuario@establecimiento.cl"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-200">Rol / Perfil RBAC *</span>
              <select
                value={newUserForm.roleCode}
                onChange={(e) =>
                  setNewUserForm((prev) => ({ ...prev, roleCode: e.target.value as RoleCode }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {availableRoles.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>

            {selectedRolePreview && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  {selectedRolePreview.description}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">
                    Clínico:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedRolePreview.canViewClinicalDetail ? 'Sí' : 'Restringido'}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Editar:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedRolePreview.canEditClinical ? 'Sí' : 'No'}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Citas:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedRolePreview.canManageAppointments ? 'Sí' : 'No'}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Exportar:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedRolePreview.canExportNominal ? 'Sí' : 'No'}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">Establecimiento *</span>
                <select
                  value={newUserForm.institutionId || institutions[0]?.id || ''}
                  onChange={(e) =>
                    setNewUserForm((prev) => ({
                      ...prev,
                      institutionId: e.target.value,
                      sectorId: '',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {institutions.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Sector territorial (opcional)
                </span>
                <select
                  value={newUserForm.sectorId}
                  onChange={(e) => setNewUserForm((prev) => ({ ...prev, sectorId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Todos los sectores del establecimiento</option>
                  {sectorsForSelectedInstitution.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name} ({sec.rurality})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">Contraseña inicial *</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="••••••••••••"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-200">Confirmar contraseña *</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newUserForm.confirmPassword}
                  onChange={(e) =>
                    setNewUserForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                  }
                  placeholder="••••••••••••"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Política de contraseña: mínimo 8 caracteres con al menos una mayúscula, una minúscula y un número. El usuario podrá activar 2FA TOTP al iniciar sesión.
            </p>

            <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newUserForm.isActive}
                onChange={(e) => setNewUserForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                className="rounded border-slate-300 dark:border-slate-600"
              />
              <span className="text-slate-700 dark:text-slate-200 font-medium">
                Habilitar cuenta activa inmediatamente
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={closeCreateUserModal}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={createUserSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {createUserSaving ? 'Creando...' : 'Crear usuario'}
              </button>
            </div>
          </form>
        </ModalDialog>
      </div>
    );
  }

  if (mode === 'auditoria') {
    const handleVerifyChain = async () => {
      setVerifyingChain(true);
      try {
        const res = await pscvApi.verifyAuditChain();
        setAuditVerification(res.verification);
      } catch (err: unknown) {
        setAuditError(err instanceof Error ? err.message : 'No fue posible verificar la cadena de auditoría.');
      } finally {
        setVerifyingChain(false);
      }
    };

    const aq = auditSearch.trim().toLowerCase();
    const filteredAuditLogs = aq
      ? auditLogs.filter(
          (a) =>
            a.userName.toLowerCase().includes(aq) ||
            a.actionType.toLowerCase().includes(aq) ||
            a.entityType.toLowerCase().includes(aq) ||
            (a.reason ?? '').toLowerCase().includes(aq)
        )
      : auditLogs;
    const totalAuditPages = Math.max(1, Math.ceil(filteredAuditLogs.length / auditPageSize));
    const safeAuditPage = Math.min(auditPage, totalAuditPages);
    const pagedAuditLogs = filteredAuditLogs.slice(
      (safeAuditPage - 1) * auditPageSize,
      safeAuditPage * auditPageSize
    );

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<History className="w-5 h-5" />}
          title="Bitácora de Auditoría Inmutable (SHA-256)"
          description="Almacenamiento segregado sin truncamiento · Encadenamiento criptográfico y retención normativa de 15 años (DS N° 41 MINSAL / Ley 20.584)"
          actions={
            roleDef.canViewAudit && (
              <button
                type="button"
                disabled={verifyingChain}
                onClick={handleVerifyChain}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-xs transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {verifyingChain ? 'Verificando...' : 'Verificar Integridad SHA-256'}
              </button>
            )
          }
        />

        {!roleDef.canViewAudit || auditError ? (
          <Surface className="p-6 text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2">
            <Shield className="w-4 h-4" />
            <span>{auditError || 'Su rol actual no tiene acceso de lectura a la bitácora de auditoría.'}</span>
          </Surface>
        ) : (
          <>
            {auditVerification && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <Surface className="p-3.5">
                  <div className="text-slate-500">Integridad Criptográfica</div>
                  <div className="mt-1">
                    <StatusIndicator
                      tone={auditVerification.valid ? 'success' : 'danger'}
                      label={
                        auditVerification.valid
                          ? auditVerification.hmacProtected
                            ? 'Cadena SHA-256 + HMAC íntegra'
                            : 'Cadena SHA-256 íntegra'
                          : `Alteración detectada (#${auditVerification.brokenAtSequence})`
                      }
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {auditVerification.hmacProtected
                      ? 'Sello HMAC-SHA256 activo'
                      : 'Encadenamiento SHA-256'}
                  </div>
                </Surface>
                <Surface className="p-3.5">
                  <div className="text-slate-500">Registros Inmutables</div>
                  <div className="text-lg font-mono font-semibold mt-0.5 tabular-nums">
                    {auditTotalEntries}
                  </div>
                  <div className="text-[11px] text-slate-400">Sin truncamiento (NDJSON)</div>
                </Surface>
                <Surface className="p-3.5">
                  <div className="text-slate-500">Conservación Normativa</div>
                  <div className="text-lg font-mono font-semibold mt-0.5 tabular-nums">
                    {auditVerification.retentionYears} años
                  </div>
                  <div className="text-[11px] text-slate-400">DS N° 41 / Ley N° 20.584</div>
                </Surface>
                <Surface className="p-3.5">
                  <div className="text-slate-500">Último Hash de Cadena</div>
                  <div className="font-mono text-[11px] mt-1 truncate text-slate-700 dark:text-slate-300">
                    {auditVerification.latestHash || '—'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Verificado: {auditVerification.checkedAt.slice(0, 19).replace('T', ' ')}
                  </div>
                </Surface>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditPage(1);
                  }}
                  placeholder="Filtrar por usuario, acción, entidad o motivo..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-80 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {filteredAuditLogs.length} eventos mostrados
              </span>
            </div>

            <Surface className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-3 font-semibold">#</th>
                      <th className="py-2.5 px-3 font-semibold">Fecha / Hora</th>
                      <th className="py-2.5 px-3 font-semibold">Usuario / Rol</th>
                      <th className="py-2.5 px-3 font-semibold">Acción</th>
                      <th className="py-2.5 px-3 font-semibold">Entidad</th>
                      <th className="py-2.5 px-3 font-semibold">Origen (IP)</th>
                      <th className="py-2.5 px-3 font-semibold">Hash SHA-256</th>
                      <th className="py-2.5 px-3 font-semibold">Motivo / Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedAuditLogs.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2 px-3 font-mono text-slate-400">{a.sequenceNumber ?? '—'}</td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">
                          <div>{a.createdAt.slice(0, 19).replace('T', ' ')}</div>
                          {a.retentionUntil && (
                            <div className="text-[10px] text-slate-400">Retener hasta {a.retentionUntil}</div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-medium text-slate-900 dark:text-slate-100">{a.userName}</span>{' '}
                          <span className="text-slate-400">({a.userRole})</span>
                        </td>
                        <td className="py-2 px-3 font-mono font-medium text-indigo-700 dark:text-indigo-300">
                          {a.actionType}
                        </td>
                        <td className="py-2 px-3">{a.entityType} · {a.entityId}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{a.ipAddress || 'local'}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          {a.entryHash ? `${a.entryHash.slice(0, 12)}…` : '—'}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{a.reason}</td>
                      </tr>
                    ))}
                    {pagedAuditLogs.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400">
                          Sin eventos que coincidan con la búsqueda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {filteredAuditLogs.length > 0 && (
                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <PaginationBar
                    page={safeAuditPage}
                    totalPages={totalAuditPages}
                    pageSize={auditPageSize}
                    totalItems={filteredAuditLogs.length}
                    itemLabel="eventos"
                    pageSizeOptions={[15, 30, 50]}
                    onPageChange={setAuditPage}
                    onPageSizeChange={(n) => {
                      setAuditPageSize(n);
                      setAuditPage(1);
                    }}
                  />
                </div>
              )}
            </Surface>
          </>
        )}
      </div>
    );
  }

  if (mode === 'privacidad') {
    const canManagePrivacy =
      roleDef.code === 'ADMIN_INSTITUCIONAL' || roleDef.code === 'REFERENTE_PSCV' || roleDef.canManageUsers;
    const canOperateGovernance = roleDef.canViewAudit || roleDef.canManageUsers || roleDef.canManageRules;

    const handleSavePolicy = async (e: React.FormEvent) => {
      e.preventDefault();
      setGovError(null);
      setGovFeedback(null);
      try {
        await pscvApi.updatePrivacyPolicy(policyDraft);
        onGovernanceUpdated?.();
        setGovFeedback('Política institucional de privacidad, DLP y minimización actualizada y registrada en auditoría.');
      } catch (err: unknown) {
        setGovError(err instanceof Error ? err.message : 'No fue posible actualizar la política de privacidad.');
      }
    };

    const handleCreateArcop = async (e: React.FormEvent) => {
      e.preventDefault();
      setGovError(null);
      setGovFeedback(null);
      try {
        await pscvApi.createArcopRequest({
          patientId: arcopForm.patientId || null,
          requesterName: arcopForm.requesterName,
          requesterRutMasked: arcopForm.requesterRutMasked,
          rightType: arcopForm.rightType,
          description: arcopForm.description,
        });
        setArcopForm({
          patientId: '',
          requesterName: '',
          requesterRutMasked: '',
          rightType: 'Acceso',
          description: '',
        });
        onGovernanceUpdated?.();
        setGovFeedback('Solicitud ARCOP registrada con plazo legal automático de 30 días hábiles (Ley N° 21.719).');
      } catch (err: unknown) {
        setGovError(err instanceof Error ? err.message : 'Error al registrar solicitud ARCOP.');
      }
    };

    const handleDownloadReceipt = async (reqItem: ArcopRequest) => {
      setGovError(null);
      try {
        const res = await pscvApi.getArcopReceipt(reqItem.id);
        const blob = new Blob([JSON.stringify(res.receipt, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `acuse_recibo_arcop_${reqItem.id}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setGovFeedback(`Acuse de recibo oficial Ley N° 21.719 emitido y auditado para ${reqItem.id}.`);
      } catch (err: unknown) {
        setGovError(err instanceof Error ? err.message : 'Error al generar acuse de recibo ARCOP.');
      }
    };

    const handleDownloadPortability = async (reqItem: ArcopRequest) => {
      setGovError(null);
      try {
        const res = await pscvApi.getArcopPortability(reqItem.id);
        const blob = new Blob([JSON.stringify(res.portabilityPackage, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `portabilidad_arcop_${reqItem.id}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setGovFeedback(`Paquete portable JSON/FHIR emitido y trazado en auditoría para ${reqItem.id}.`);
      } catch (err: unknown) {
        setGovError(err instanceof Error ? err.message : 'Error al generar paquete de portabilidad ARCOP.');
      }
    };

    const handleCreateIncident = async (e: React.FormEvent) => {
      e.preventDefault();
      setGovError(null);
      setGovFeedback(null);
      try {
        await pscvApi.createSecurityIncident(incidentForm);
        setIncidentForm({
          title: '',
          category: 'Acceso no autorizado',
          severity: 'Media',
          affectedRecordsEstimate: 0,
          containmentActions: '',
        });
        onGovernanceUpdated?.();
        setGovFeedback('Incidente registrado con cálculo de plazos CSIRT Nacional (3h / 72h / 15 días — Ley N° 21.663).');
      } catch (err: unknown) {
        setGovError(err instanceof Error ? err.message : 'Error al registrar incidente.');
      }
    };

    const handleCreateRat = async (e: React.FormEvent) => {
      e.preventDefault();
      setGovError(null);
      setGovFeedback(null);
      try {
        await pscvApi.createRatRecord(ratForm);
        setRatForm({
          ...ratForm,
          activityName: '',
          purpose: '',
        });
        onGovernanceUpdated?.();
        setGovFeedback('Actividad de tratamiento registrada en el RAT institucional (Ley N° 21.719).');
      } catch (err: unknown) {
        setGovError(err instanceof Error ? err.message : 'No fue posible registrar la actividad en el RAT.');
      }
    };

    const totalArcopPages = Math.max(1, Math.ceil(arcopRequests.length / arcopPageSize));
    const safeArcopPage = Math.min(arcopPage, totalArcopPages);
    const pagedArcopRequests = arcopRequests.slice(
      (safeArcopPage - 1) * arcopPageSize,
      safeArcopPage * arcopPageSize
    );

    return (
      <div className="space-y-4">
        <ModuleHeader
          icon={<ShieldCheck className="w-5 h-5" />}
          title="Privacidad, Derechos ARCOP, RAT/EIPD y Brechas"
          description="Gobernanza operativa conforme a Ley N° 21.719 (Datos Personales), Ley N° 20.584 / DS 41 (Ficha Clínica) y Ley N° 21.663 (Marco de Ciberseguridad)"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SummaryStatCard
            label="Modo DLP / IA"
            value={policyDraft.dlpMode}
            subtext={securityPosture?.offlineIntranetMode ? 'Intranet Air-Gapped' : policyDraft.allowExternalAi ? 'IA Permitida' : 'IA Bloqueada'}
            tone="indigo"
            icon={<Lock className="w-4 h-4" />}
            active={privacyTab === 'politica'}
            onClick={() => setPrivacyTab('politica')}
          />
          <SummaryStatCard
            label="Solicitudes ARCOP"
            value={arcopRequests.length}
            subtext="Plazo 30 días hábiles"
            tone="sky"
            icon={<Users className="w-4 h-4" />}
            active={privacyTab === 'arcop'}
            onClick={() => setPrivacyTab('arcop')}
          />
          <SummaryStatCard
            label="Incidentes CSIRT"
            value={securityIncidents.length}
            subtext="Alerta 3h / 72h"
            tone={securityIncidents.some((i) => i.status !== 'Cerrado' && i.status !== 'Mitigado') ? 'rose' : 'emerald'}
            icon={<AlertTriangle className="w-4 h-4" />}
            active={privacyTab === 'incidentes'}
            onClick={() => setPrivacyTab('incidentes')}
          />
          <SummaryStatCard
            label="RAT y EIPD"
            value={`${ratRecords.length} / ${dpiaAssessments.length}`}
            subtext="Registros vigentes"
            tone="amber"
            icon={<FileCheck2 className="w-4 h-4" />}
            active={privacyTab === 'rat_eipd'}
            onClick={() => setPrivacyTab('rat_eipd')}
          />
        </div>

        <SegmentedTabs
          value={privacyTab}
          onChange={(v) => setPrivacyTab(v as 'politica' | 'arcop' | 'incidentes' | 'rat_eipd')}
          items={[
            { id: 'politica', label: 'Políticas DLP, IA y Minimización' },
            { id: 'arcop', label: 'Derechos ARCOP', count: arcopRequests.length },
            { id: 'incidentes', label: 'Brechas e Incidentes CSIRT', count: securityIncidents.length },
            { id: 'rat_eipd', label: 'RAT y EIPD', count: ratRecords.length + dpiaAssessments.length },
          ]}
        />

        {govFeedback && (
          <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
            {govFeedback}
          </div>
        )}
        {govError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {govError}
          </div>
        )}

        {privacyTab === 'politica' && (
          <Surface className="p-5 text-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <Lock className="w-4 h-4 text-rose-700" />
                <span>Controles Activos de Privacidad, Minimización y Transferencia Internacional</span>
              </div>
              {privacyPolicy && (
                <span className="text-[11px] text-slate-400">
                  Última actualización: {privacyPolicy.updatedAt.slice(0, 10)} por {privacyPolicy.updatedBy}
                </span>
              )}
            </div>

            {securityPosture && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-rose-700" />
                    <span>Postura Criptográfica y Perfil de Despliegue (P4)</span>
                  </div>
                  <StatusIndicator
                    tone={securityPosture.offlineIntranetMode ? 'info' : 'success'}
                    label={
                      securityPosture.offlineIntranetMode
                        ? 'Perfil Intranet Sin Conexión (Air-Gapped)'
                        : 'Perfil Red Institucional (Internet / VPS)'
                    }
                  />
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-slate-500">Enlace de red</div>
                    <div className="font-mono font-semibold mt-0.5">{securityPosture.bindHost}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-slate-500">Cifrado en reposo</div>
                    <div className="font-semibold mt-0.5">
                      {securityPosture.encryptionAtRestActive ? 'AES-256-GCM Activo' : 'Sin clave (dev)'}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-slate-500">HMAC Auditoría</div>
                    <div className="font-semibold mt-0.5">
                      {securityPosture.auditHmacActive ? 'HMAC-SHA256 Activo' : 'SHA-256 estándar'}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-slate-500">HSTS / Proxy</div>
                    <div className="font-semibold mt-0.5">
                      {securityPosture.hstsActive ? 'HSTS On' : 'HSTS Off'} ·{' '}
                      {securityPosture.trustProxyEnabled ? 'Proxy On' : 'Local'}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <div className="text-slate-500">Timeout inactividad</div>
                    <div className="font-mono font-semibold mt-0.5">{securityPosture.sessionIdleMinutes} min</div>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSavePolicy} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManagePrivacy}
                    checked={policyDraft.minimizeSensitiveExcelColumns}
                    onChange={(e) =>
                      setPolicyDraft({ ...policyDraft, minimizeSensitiveExcelColumns: e.target.checked })
                    }
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold">Minimización Excel SISMAULE (Ley 21.719)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Omitir captura cruda de categorías especialmente protegidas (pueblo originario, migrante, teléfono/domicilio) en importaciones.
                    </div>
                  </div>
                </label>

                <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManagePrivacy || Boolean(securityPosture?.offlineIntranetMode)}
                    checked={securityPosture?.offlineIntranetMode ? false : policyDraft.allowExternalAi}
                    onChange={(e) => setPolicyDraft({ ...policyDraft, allowExternalAi: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold">Habilitar PSCV Copilot (IA Externa)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {securityPosture?.offlineIntranetMode
                        ? 'Bloqueado en servidor por el perfil Intranet Sin Conexión (OFFLINE_INTRANET_MODE).'
                        : 'Permite consultar resúmenes estadísticos agregados anonimizados. Desactive para bloquear toda transferencia a IA externa.'}
                    </div>
                  </div>
                </label>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5">
                  <div className="font-semibold">Modo Filtro DLP en Copilot</div>
                  <select
                    disabled={!canManagePrivacy}
                    value={policyDraft.dlpMode}
                    onChange={(e) => setPolicyDraft({ ...policyDraft, dlpMode: e.target.value as DlpPolicyMode })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="BLOQUEAR">BLOQUEAR envío si detecta RUT, nombre o teléfono</option>
                    <option value="REDACTAR">REDACTAR automáticamente identificadores</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Retención mínima ficha y auditoría (años — DS 41)
                  </span>
                  <input
                    type="number"
                    min={15}
                    max={30}
                    disabled={!canManagePrivacy}
                    value={policyDraft.retentionYears}
                    onChange={(e) => setPolicyDraft({ ...policyDraft, retentionYears: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="md:col-span-2 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Contacto Encargado de Seguridad / DPO Institucional
                  </span>
                  <input
                    type="text"
                    disabled={!canManagePrivacy}
                    value={policyDraft.dpoContact}
                    onChange={(e) => setPolicyDraft({ ...policyDraft, dpoContact: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Base de Licitud y Finalidad del Tratamiento (Ley 21.719 / Ley 20.584)
                </span>
                <textarea
                  rows={2}
                  disabled={!canManagePrivacy}
                  value={policyDraft.legalBasisSummary}
                  onChange={(e) => setPolicyDraft({ ...policyDraft, legalBasisSummary: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </label>

              {canManagePrivacy && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors"
                  >
                    Guardar Política de Privacidad
                  </button>
                </div>
              )}
            </form>
          </Surface>
        )}

        {privacyTab === 'arcop' && (
          <div className="space-y-4 text-xs">
            <Surface className="p-4 space-y-3">
              <h3 className="text-sm font-semibold">
                Registrar Solicitud de Derechos ARCOP (Plazo legal: 30 días hábiles — Ley N° 21.719)
              </h3>
              <form onSubmit={handleCreateArcop} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <select
                  value={arcopForm.patientId}
                  onChange={(e) => {
                    const pat = patients.find((p) => p.id === e.target.value);
                    setArcopForm({
                      ...arcopForm,
                      patientId: e.target.value,
                      requesterName: pat ? pat.fullName : arcopForm.requesterName,
                      requesterRutMasked: pat ? pat.rutMasked : arcopForm.requesterRutMasked,
                    });
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Vincular paciente (opcional)...</option>
                  {patients.slice(0, 60).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.rutMasked})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder="Nombre del titular / solicitante"
                  value={arcopForm.requesterName}
                  onChange={(e) => setArcopForm({ ...arcopForm, requesterName: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  required
                  placeholder="RUT enmascarado (Ej. 12.345.XXX-0)"
                  value={arcopForm.requesterRutMasked}
                  onChange={(e) => setArcopForm({ ...arcopForm, requesterRutMasked: e.target.value })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <select
                  value={arcopForm.rightType}
                  onChange={(e) => setArcopForm({ ...arcopForm, rightType: e.target.value as ArcopRightType })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Acceso">Acceso</option>
                  <option value="Rectificación">Rectificación</option>
                  <option value="Cancelación / Supresión">Cancelación / Supresión</option>
                  <option value="Oposición">Oposición</option>
                  <option value="Portabilidad">Portabilidad</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Detalle de la solicitud ARCOP del titular..."
                  value={arcopForm.description}
                  onChange={(e) => setArcopForm({ ...arcopForm, description: e.target.value })}
                  className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs transition-colors">
                  Registrar Solicitud ARCOP
                </button>
              </form>
            </Surface>

            <Surface className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-4 font-semibold">Titular</th>
                      <th className="py-2.5 px-3 font-semibold">Derecho</th>
                      <th className="py-2.5 px-3 font-semibold">Ingreso / Plazo Hábil</th>
                      <th className="py-2.5 px-3 font-semibold">Estado</th>
                      <th className="py-2.5 px-4 font-semibold">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedArcopRequests.map((reqItem) => (
                      <tr key={reqItem.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{reqItem.requesterName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{reqItem.requesterRutMasked}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{reqItem.description}</div>
                        </td>
                      <td className="py-2.5 px-3 font-medium">
                        <div>{reqItem.rightType}</div>
                        {reqItem.technicalBlockApplied && (
                          <div className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px]">
                            Bloqueo temporal aplicado
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                        <div>{reqItem.submittedAt}</div>
                        <div className="text-[11px] text-amber-700 dark:text-amber-400">
                          30d hábiles: {reqItem.dueDate}
                        </div>
                        {reqItem.extendedDueDate && (
                          <div className="text-[10px] text-indigo-600 dark:text-indigo-400">
                            Prórroga: {reqItem.extendedDueDate}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator
                          tone={
                            reqItem.status === 'Resuelta'
                              ? 'success'
                              : reqItem.status.startsWith('Rechazada')
                              ? 'neutral'
                              : 'warning'
                          }
                          label={reqItem.status}
                        />
                        {reqItem.resolutionNotes && (
                          <div className="text-[11px] text-slate-500 mt-1 max-w-xs">{reqItem.resolutionNotes}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 space-y-1.5">
                        {canOperateGovernance && (
                          <select
                            aria-label={`Estado ARCOP ${reqItem.id}`}
                            value={reqItem.status}
                            onChange={async (e) => {
                              await pscvApi.updateArcopRequest(reqItem.id, {
                                status: e.target.value as ArcopStatus,
                              });
                              onGovernanceUpdated?.();
                            }}
                            className="block w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value="Recibida">Recibida</option>
                            <option value="En evaluación">En evaluación</option>
                            <option value="Resuelta">Resuelta</option>
                            <option value="Rechazada por obligación clínica (DS 41)">
                              Rechazada por obligación clínica (DS 41)
                            </option>
                          </select>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {canOperateGovernance && (
                            <button
                              type="button"
                              onClick={() => handleDownloadReceipt(reqItem)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <Download className="w-3 h-3" /> Acuse de Recibo
                            </button>
                          )}
                          {canOperateGovernance &&
                            !reqItem.extendedDueDate &&
                            reqItem.status !== 'Resuelta' &&
                            !reqItem.status.startsWith('Rechazada') && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await pscvApi.updateArcopRequest(reqItem.id, {
                                    extendBusinessDays: true,
                                    extensionReason: 'Prórroga fundada de 30 días hábiles (art. 11 Ley N° 21.719)',
                                  });
                                  onGovernanceUpdated?.();
                                  setGovFeedback(`Prórroga de 30 días hábiles aplicada a solicitud ${reqItem.id}.`);
                                }}
                                className="px-2 py-1 rounded border border-amber-300 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              >
                                +30d hábiles (Prórroga)
                              </button>
                            )}
                          {canOperateGovernance && roleDef.canViewClinicalDetail && (
                            <button
                              type="button"
                              onClick={() => handleDownloadPortability(reqItem)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                            >
                              <Download className="w-3 h-3" /> Portable JSON/FHIR
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {arcopRequests.length > 0 && (
                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <PaginationBar
                    page={safeArcopPage}
                    totalPages={totalArcopPages}
                    pageSize={arcopPageSize}
                    totalItems={arcopRequests.length}
                    itemLabel="solicitudes ARCOP"
                    onPageChange={setArcopPage}
                    onPageSizeChange={(n) => {
                      setArcopPageSize(n);
                      setArcopPage(1);
                    }}
                  />
                </div>
              )}
            </Surface>
          </div>
        )}

        {privacyTab === 'incidentes' && (
          <div className="space-y-4 text-xs">
            {canOperateGovernance && (
              <Surface className="p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Registrar Incidente de Ciberseguridad o Brecha de Datos (Ley N° 21.663 / Ley N° 21.719)</span>
                </div>
                <form onSubmit={handleCreateIncident} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Título del incidente o brecha..."
                    value={incidentForm.title}
                    onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })}
                    className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <select
                    value={incidentForm.category}
                    onChange={(e) =>
                      setIncidentForm({
                        ...incidentForm,
                        category: e.target.value as SecurityIncident['category'],
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Acceso no autorizado">Acceso no autorizado</option>
                    <option value="Fuga o exposición de datos sensibles">Fuga o exposición de datos sensibles</option>
                    <option value="Integridad de ficha clínica">Integridad de ficha clínica</option>
                    <option value="Disponibilidad / Servicio">Disponibilidad / Servicio</option>
                    <option value="Transferencia indebida a terceros / IA">Transferencia indebida a terceros / IA</option>
                  </select>
                  <select
                    value={incidentForm.severity}
                    onChange={(e) =>
                      setIncidentForm({ ...incidentForm, severity: e.target.value as IncidentSeverity })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="Baja">Severidad Baja</option>
                    <option value="Media">Severidad Media</option>
                    <option value="Alta">Severidad Alta</option>
                    <option value="Crítica">Severidad Crítica</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    placeholder="Registros estimados afectados"
                    value={incidentForm.affectedRecordsEstimate}
                    onChange={(e) =>
                      setIncidentForm({ ...incidentForm, affectedRecordsEstimate: Number(e.target.value) })
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Medidas iniciales de contención..."
                    value={incidentForm.containmentActions}
                    onChange={(e) => setIncidentForm({ ...incidentForm, containmentActions: e.target.value })}
                    className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-lg bg-amber-600 text-white hover:bg-amber-700">
                    Registrar Incidente
                  </button>
                </form>
              </Surface>
            )}

            <div className="space-y-3">
              {securityIncidents.map((inc) => (
                <Surface key={inc.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-slate-500">{inc.id}</span>
                      <span className="font-semibold text-sm">{inc.title}</span>
                      <StatusIndicator
                        tone={inc.severity === 'Crítica' || inc.severity === 'Alta' ? 'danger' : 'warning'}
                        label={`${inc.severity} · ${inc.category}`}
                      />
                    </div>
                    <StatusIndicator
                      tone={inc.status === 'Cerrado' || inc.status === 'Mitigado' ? 'success' : 'warning'}
                      label={inc.status}
                    />
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">{inc.containmentActions}</div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-[11px] bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div>
                      <strong>Alerta temprana CSIRT (3h):</strong>{' '}
                      <span className="font-mono">{inc.csirtEarlyAlertDeadline.slice(0, 16).replace('T', ' ')}</span>
                      <div className="text-rose-700 dark:text-rose-400">
                        {inc.notifiedCsirtAt ? `Notificado: ${inc.notifiedCsirtAt.slice(0, 16).replace('T', ' ')}` : 'Pendiente'}
                      </div>
                    </div>
                    <div>
                      <strong>Informe preliminar CSIRT (72h):</strong>{' '}
                      <span className="font-mono">{inc.csirtReportDeadline.slice(0, 16).replace('T', ' ')}</span>
                      <div className="text-slate-500">Registros estimados: {inc.affectedRecordsEstimate}</div>
                    </div>
                    <div>
                      <strong>Informe final CSIRT (15 días):</strong>{' '}
                      <span className="font-mono">
                        {inc.csirtFinalReportDeadline
                          ? inc.csirtFinalReportDeadline.slice(0, 16).replace('T', ' ')
                          : 'Por calcular'}
                      </span>
                      <div className="text-rose-700 dark:text-rose-400">
                        {inc.finalReportSubmittedAt
                          ? `Enviado: ${inc.finalReportSubmittedAt.slice(0, 16).replace('T', ' ')}`
                          : 'Pendiente'}
                      </div>
                    </div>
                    <div>
                      <strong>Agencia de Datos (Ley 21.719):</strong>
                      <div className="text-rose-700 dark:text-rose-400">
                        {inc.notifiedDataAgencyAt
                          ? `Notificada: ${inc.notifiedDataAgencyAt.slice(0, 16).replace('T', ' ')}`
                          : 'Sin notificación aún'}
                      </div>
                      <div className="text-slate-500">
                        Titulares: {inc.notifiedSubjectsAt ? inc.notifiedSubjectsAt.slice(0, 10) : 'No notificados'}
                      </div>
                    </div>
                  </div>
                  {canOperateGovernance && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {!inc.notifiedCsirtAt && (
                        <button
                          type="button"
                          onClick={async () => {
                            await pscvApi.updateSecurityIncident(inc.id, { markCsirtNotified: true });
                            onGovernanceUpdated?.();
                          }}
                          className="px-2.5 py-1 rounded border border-indigo-300 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30"
                        >
                          Registrar Notificación CSIRT Nacional
                        </button>
                      )}
                      {!inc.finalReportSubmittedAt && (
                        <button
                          type="button"
                          onClick={async () => {
                            await pscvApi.updateSecurityIncident(inc.id, { markFinalReportSubmitted: true });
                            onGovernanceUpdated?.();
                          }}
                          className="px-2.5 py-1 rounded border border-emerald-300 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        >
                          Registrar Informe Final (15d)
                        </button>
                      )}
                      {!inc.notifiedDataAgencyAt && (
                        <button
                          type="button"
                          onClick={async () => {
                            await pscvApi.updateSecurityIncident(inc.id, { markDataAgencyNotified: true });
                            onGovernanceUpdated?.();
                          }}
                          className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          Registrar Notificación Agencia de Datos
                        </button>
                      )}
                      {!inc.notifiedSubjectsAt && (
                        <button
                          type="button"
                          onClick={async () => {
                            await pscvApi.updateSecurityIncident(inc.id, { markSubjectsNotified: true });
                            onGovernanceUpdated?.();
                          }}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Registrar Aviso a Titulares
                        </button>
                      )}
                      <select
                        aria-label={`Estado incidente ${inc.id}`}
                        value={inc.status}
                        onChange={async (e) => {
                          await pscvApi.updateSecurityIncident(inc.id, {
                            status: e.target.value as IncidentStatus,
                          });
                          onGovernanceUpdated?.();
                        }}
                        className="ml-auto px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="Detectado">Detectado</option>
                        <option value="En contención">En contención</option>
                        <option value="Notificado CSIRT / Agencia">Notificado CSIRT / Agencia</option>
                        <option value="Mitigado">Mitigado</option>
                        <option value="Cerrado">Cerrado</option>
                      </select>
                    </div>
                  )}
                </Surface>
              ))}
            </div>
          </div>
        )}

        {privacyTab === 'rat_eipd' && (
          <div className="space-y-4 text-xs">
            {canOperateGovernance && (
              <Surface className="p-4 space-y-3">
                <h3 className="text-sm font-semibold">
                  Registro de Actividades de Tratamiento (RAT — Ley N° 21.719)
                </h3>
                <form onSubmit={handleCreateRat} className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Nombre de la actividad de tratamiento..."
                    value={ratForm.activityName}
                    onChange={(e) => setRatForm({ ...ratForm, activityName: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Finalidad sanitaria o estadística..."
                    value={ratForm.purpose}
                    onChange={(e) => setRatForm({ ...ratForm, purpose: e.target.value })}
                    className="md:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Base de licitud"
                    value={ratForm.legalBasis}
                    onChange={(e) => setRatForm({ ...ratForm, legalBasis: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Categorías de datos"
                    value={ratForm.dataCategories}
                    onChange={(e) => setRatForm({ ...ratForm, dataCategories: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                    <input
                      type="checkbox"
                      checked={ratForm.internationalTransfer}
                      onChange={(e) => setRatForm({ ...ratForm, internationalTransfer: e.target.checked })}
                    />
                    <span>Incluye transferencia internacional</span>
                  </label>
                  <div className="md:col-span-3 flex justify-end">
                    <button type="submit" className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-medium hover:bg-indigo-700 shadow-xs">
                      Agregar al RAT
                    </button>
                  </div>
                </form>
              </Surface>
            )}

            <Surface className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
                Actividades Registradas en el RAT ({ratRecords.length})
              </div>
              <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4 font-semibold">Actividad y Finalidad</th>
                    <th className="py-2.5 px-3 font-semibold">Base Legal y Categorías</th>
                    <th className="py-2.5 px-3 font-semibold">Transferencia / Retención</th>
                    <th className="py-2.5 px-4 font-semibold">Medidas Técnicas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ratRecords.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{r.activityName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{r.purpose}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div>{r.legalBasis}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{r.dataCategories}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator
                          tone={r.internationalTransfer ? 'warning' : 'success'}
                          label={r.internationalTransfer ? 'Con transferencia ext.' : 'Solo territorio nacional'}
                        />
                        <div className="text-[11px] text-slate-500 mt-1">{r.retentionPeriod}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-400">
                        {r.securityMeasures}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </Surface>

            <Surface className="p-4 space-y-3">
              <div className="font-semibold text-sm">
                Evaluaciones de Impacto en Protección de Datos (EIPD / DPIA — Datos Sensibles de Salud)
              </div>
              <div className="space-y-2.5">
                {dpiaAssessments.map((dpia) => (
                  <div
                    key={dpia.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-slate-500 mr-2">{dpia.id}</span>
                        <span className="font-semibold">{dpia.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusIndicator
                          tone={
                            dpia.residualRisk === 'Bajo'
                              ? 'success'
                              : dpia.residualRisk === 'Bajo-Medio' || dpia.residualRisk === 'Medio'
                              ? 'warning'
                              : 'danger'
                          }
                          label={`Riesgo residual: ${dpia.residualRisk}`}
                        />
                        <StatusIndicator
                          tone={
                            dpia.status === 'Aprobada con seguimiento'
                              ? 'success'
                              : dpia.status === 'Requiere remediación'
                              ? 'danger'
                              : 'warning'
                          }
                          label={dpia.status}
                        />
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      <strong>Alcance ({dpia.riskLevel}):</strong> {dpia.scope}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      <strong>Mitigación:</strong> {dpia.mitigationSummary}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                      <span>
                        Actualizada: {dpia.updatedAt} · Próxima revisión: {dpia.nextReviewDate} · Responsable: {dpia.reviewedBy}
                      </span>
                      {canOperateGovernance && (
                        <select
                          aria-label={`Estado EIPD ${dpia.id}`}
                          value={dpia.status}
                          onChange={async (e) => {
                            await pscvApi.updateDpiaAssessment(dpia.id, {
                              status: e.target.value as DpiaAssessment['status'],
                            });
                            onGovernanceUpdated?.();
                            setGovFeedback(`Estado de EIPD ${dpia.id} actualizado.`);
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="Aprobada con seguimiento">Aprobada con seguimiento</option>
                          <option value="En evaluación">En evaluación</option>
                          <option value="Requiere remediación">Requiere remediación</option>
                        </select>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Surface>
          </div>
        )}
      </div>
    );
  }

  // CONFIGURACIÓN INSTITUCIONAL
  const isAdminDb = roleDef.code === 'ADMIN_INSTITUCIONAL';

  const handleTestDb = async () => {
    setDbTesting(true);
    setDbError(null);
    setDbSuccess(null);
    setDbTestResult(null);
    try {
      const res = await pscvApi.testDatabaseConnection({
        connectBy: dbForm.connectBy,
        url: dbForm.connectBy === 'url' ? dbForm.url : undefined,
        host: dbForm.connectBy === 'host' ? dbForm.host : undefined,
        port: dbForm.connectBy === 'host' ? dbForm.port : undefined,
        database: dbForm.connectBy === 'host' ? dbForm.database : undefined,
        username: dbForm.connectBy === 'host' ? dbForm.username : undefined,
        password: dbForm.password || undefined,
        sslMode: dbForm.sslMode,
        useSavedPassword: dbForm.useSavedPassword,
      });
      setDbTestResult(res.result);
      setDbSuccess(`Conexión verificada con ${res.result.label} (${res.result.latencyMs} ms).`);
    } catch (err: unknown) {
      setDbError(err instanceof Error ? err.message : 'No se pudo probar la conexión.');
    } finally {
      setDbTesting(false);
    }
  };

  const handleConnectDb = async (e: React.FormEvent) => {
    e.preventDefault();
    setDbConnecting(true);
    setDbError(null);
    setDbSuccess(null);
    try {
      const res = await pscvApi.connectDatabase({
        connectBy: dbForm.connectBy,
        url: dbForm.connectBy === 'url' ? dbForm.url : undefined,
        host: dbForm.connectBy === 'host' ? dbForm.host : undefined,
        port: dbForm.connectBy === 'host' ? dbForm.port : undefined,
        database: dbForm.connectBy === 'host' ? dbForm.database : undefined,
        username: dbForm.connectBy === 'host' ? dbForm.username : undefined,
        password: dbForm.password || undefined,
        sslMode: dbForm.sslMode,
        useSavedPassword: dbForm.useSavedPassword,
        syncMode: dbForm.syncMode,
        createDatabaseIfMissing: dbForm.createDatabaseIfMissing,
      });
      setDbStatus(res.status);
      setDbForm((prev) => ({ ...prev, password: '', useSavedPassword: false }));
      const dbCreatedNote = res.createdDatabase ? ' Base de datos creada automáticamente.' : '';
      setDbSuccess(
        res.actionTaken === 'loaded_existing'
          ? `Conectado a PostgreSQL (${res.status.activeLabel}).${dbCreatedNote} Se cargaron ${res.loadedPatientsCount} pacientes existentes.`
          : `Conectado a PostgreSQL (${res.status.activeLabel}).${dbCreatedNote} Esquema y 6 tablas pscv_* creadas e inicializadas con ${res.loadedPatientsCount} pacientes.`
      );
      onGovernanceUpdated?.();
    } catch (err: unknown) {
      setDbError(err instanceof Error ? err.message : 'No se pudo conectar a PostgreSQL.');
    } finally {
      setDbConnecting(false);
    }
  };

  const handleDisconnectDb = async () => {
    setDbConnecting(true);
    setDbError(null);
    setDbSuccess(null);
    try {
      const res = await pscvApi.disconnectDatabase();
      setDbStatus(res.status);
      setDbTestResult(null);
      setDbSuccess('Base PostgreSQL desconectada. Operando con respaldo local JSON cifrado.');
      onGovernanceUpdated?.();
    } catch (err: unknown) {
      setDbError(err instanceof Error ? err.message : 'No se pudo desconectar PostgreSQL.');
    } finally {
      setDbConnecting(false);
    }
  };

  return (
    <div className="space-y-4">
      <ModuleHeader
        icon={<Building2 className="w-5 h-5" />}
        title="Configuración Institucional e Interoperabilidad"
        description="Arquitectura multiestablecimiento Servicio de Salud Maule · Conexión PostgreSQL institucional y HL7 FHIR"
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SummaryStatCard
          label="Base de Datos"
          value={dbStatus?.connected ? 'PostgreSQL' : securityPosture?.storageMode === 'postgres' ? 'PostgreSQL' : 'JSON Local'}
          subtext={dbStatus?.activeLabel || securityPosture?.databaseLabel || 'data/pscv_store.json'}
          tone={dbStatus?.connected || securityPosture?.storageMode === 'postgres' ? 'emerald' : 'amber'}
          icon={<Database className="w-4 h-4" />}
        />
        <SummaryStatCard
          label="Establecimientos"
          value={institutions.length}
          tone="indigo"
          icon={<Building2 className="w-4 h-4" />}
        />
        <SummaryStatCard
          label="Sectores Territoriales"
          value={sectors.length}
          tone="sky"
          icon={<Users className="w-4 h-4" />}
        />
        <SummaryStatCard
          label="Perfil Despliegue"
          value={securityPosture?.offlineIntranetMode ? 'Intranet' : 'Red'}
          subtext={`${sectors.length} sectores · FHIR listo`}
          tone={securityPosture?.offlineIntranetMode ? 'emerald' : 'slate'}
          icon={<ShieldCheck className="w-4 h-4" />}
        />
      </div>

      {/* Programación de Metas Institucionales (IAAPS / MINSAL / Local) */}
      <Surface className="p-5 text-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Programación de Metas Institucionales
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Configure los porcentajes objetivo por establecimiento para HTA, DM2, tamizaje renal, pie diabético, retinopatía y colesterol LDL.
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            6 indicadores principales
          </span>
        </div>

        <InstitutionalTargetsEditor
          targets={institutionalTargets}
          institutions={institutions}
          selectedInstitutionId={selectedInstitutionId}
          userInstitutionId={userInstitutionId}
          roleDef={roleDef}
          onSaved={() => {
            onTargetsUpdated?.();
          }}
        />
      </Surface>

      {/* Conexión a Base de Datos PostgreSQL (Intranet / Institucional) */}
      <Surface className="p-5 text-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Conexión a Base de Datos PostgreSQL
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Configure el servidor PostgreSQL institucional o de intranet hospitalaria (ej. 10.4.93.170:5432), pruebe la conectividad y sincronice las tablas PSCV.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusIndicator
              tone={dbStatus?.connected ? 'success' : 'warning'}
              label={
                dbLoading
                  ? 'Consultando...'
                  : dbStatus?.connected
                  ? `Conectado (${dbStatus.activeLabel})`
                  : 'Modo respaldo local JSON'
              }
            />
            {isAdminDb && dbStatus?.connected && (
              <button
                type="button"
                disabled={dbConnecting}
                onClick={handleDisconnectDb}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium disabled:opacity-50"
              >
                <Unplug className="w-3.5 h-3.5" />
                Desconectar
              </button>
            )}
          </div>
        </div>

        {dbStatus && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <div className="text-slate-500">Motor activo</div>
              <div className="font-semibold mt-0.5">
                {dbStatus.connected ? 'PostgreSQL (Pool activo)' : 'JSON cifrado local'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <div className="text-slate-500">Origen configuración</div>
              <div className="font-semibold mt-0.5">
                {dbStatus.source === 'env'
                  ? 'Variables servidor (.env)'
                  : dbStatus.source === 'runtime'
                  ? 'Conexión manual sesión'
                  : 'Sin enlace PostgreSQL'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <div className="text-slate-500">Pacientes en repositorio</div>
              <div className="font-mono font-semibold mt-0.5">{dbStatus.patientCount}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <div className="text-slate-500">Registros auditoría</div>
              <div className="font-mono font-semibold mt-0.5">{dbStatus.auditCount}</div>
            </div>
          </div>
        )}

        {dbStatus?.lastError && !dbStatus.connected && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px]">
            <strong>Último intento al iniciar:</strong> {dbStatus.lastError}
          </div>
        )}

        {dbError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300">
            {dbError}
          </div>
        )}
        {dbSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
            {dbSuccess}
          </div>
        )}

        {!isAdminDb ? (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Solo el perfil <strong>Administrador Institucional</strong> puede probar o modificar las credenciales de conexión a PostgreSQL.
            </span>
          </div>
        ) : (
          <form onSubmit={handleConnectDb} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDbForm((prev) => ({ ...prev, connectBy: 'host' }))}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    dbForm.connectBy === 'host'
                      ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Conectar por Host
                </button>
                <button
                  type="button"
                  onClick={() => setDbForm((prev) => ({ ...prev, connectBy: 'url' }))}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    dbForm.connectBy === 'url'
                      ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Conectar por URL / JDBC
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Motor compatible: PostgreSQL 12–17 (tablas <code className="font-mono">pscv_*</code> automáticas)
              </span>
            </div>

            {dbForm.connectBy === 'host' ? (
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <label className="sm:col-span-3 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Host / IP del servidor</span>
                  <input
                    type="text"
                    required
                    value={dbForm.host}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, host: e.target.value }))}
                    placeholder="10.4.93.170"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="sm:col-span-1 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Puerto</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    required
                    value={dbForm.port}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, port: Number(e.target.value) || 5432 }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Base de datos (Database)</span>
                  <input
                    type="text"
                    required
                    value={dbForm.database}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, database: e.target.value }))}
                    placeholder="postgres o pscv"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Nombre de usuario</span>
                  <input
                    type="text"
                    required
                    value={dbForm.username}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, username: e.target.value }))}
                    placeholder="postgres"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Contraseña</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={dbForm.password}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, password: e.target.value }))}
                    placeholder={
                      dbForm.useSavedPassword
                        ? '•••••••• (clave .env en servidor)'
                        : 'Ingrese contraseña PostgreSQL'
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Cifrado TLS / SSL</span>
                  <select
                    value={dbForm.sslMode}
                    onChange={(e) =>
                      setDbForm((prev) => ({ ...prev, sslMode: e.target.value as DatabaseSslMode }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="disable">Desactivado (LAN / Intranet)</option>
                    <option value="require-no-verify">TLS sin verificar CA (autofirmado)</option>
                    <option value="require-verify">TLS estricto (verify-full)</option>
                  </select>
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <label className="sm:col-span-4 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    URL de conexión (acepta formato PostgreSQL o JDBC)
                  </span>
                  <input
                    type="text"
                    required
                    value={dbForm.url}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, url: e.target.value }))}
                    placeholder="jdbc:postgresql://10.4.93.170:5432/postgres"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Contraseña (si no va en URL)</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={dbForm.password}
                    onChange={(e) => setDbForm((prev) => ({ ...prev, password: e.target.value }))}
                    placeholder={dbForm.useSavedPassword ? '•••••••• (clave .env)' : 'Opcional si va en URL'}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <label className="space-y-1">
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Comportamiento al conectar
                </span>
                <select
                  value={dbForm.syncMode}
                  onChange={(e) =>
                    setDbForm((prev) => ({
                      ...prev,
                      syncMode: e.target.value as 'load_or_seed' | 'push_local',
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="load_or_seed">
                    Cargar datos existentes de PostgreSQL (o inicializar si está vacía)
                  </option>
                  <option value="push_local">
                    Enviar y respaldar el estado actual de la aplicación hacia PostgreSQL
                  </option>
                </select>
              </label>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={dbTesting || dbConnecting}
                  onClick={handleTestDb}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium disabled:opacity-50"
                >
                  <Server className="w-3.5 h-3.5" />
                  {dbTesting ? 'Probando conexión...' : 'Probar conexión'}
                </button>
                <button
                  type="submit"
                  disabled={dbConnecting || dbTesting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-xs disabled:opacity-50"
                >
                  <Plug className="w-3.5 h-3.5" />
                  {dbConnecting ? 'Conectando...' : 'Conectar PostgreSQL'}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dbForm.createDatabaseIfMissing}
                onChange={(e) =>
                  setDbForm((prev) => ({ ...prev, createDatabaseIfMissing: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                Si la base de datos no existe (ej. <code className="font-mono">pscv</code>), crearla automáticamente y generar las 6 tablas operativas (<code className="font-mono">pscv_*</code>) · requiere usuario administrador (como <code className="font-mono">postgres</code>).
              </span>
            </label>

            {dbTestResult && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Servidor accesible: {dbTestResult.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    {dbTestResult.latencyMs} ms · usuario {dbTestResult.currentUser} · BD {dbTestResult.currentDatabase}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  {dbTestResult.serverVersion}
                </div>
                {dbTestResult.databases.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Bases de datos detectadas en el servidor (clic para seleccionar):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dbTestResult.databases.map((dbName) => (
                        <button
                          key={dbName}
                          type="button"
                          onClick={() =>
                            setDbForm((prev) => ({
                              ...prev,
                              connectBy: 'host',
                              database: dbName,
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border transition-colors ${
                            dbForm.database === dbName
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-semibold'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {dbName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  {dbTestResult.hasPscvSchema
                    ? `Esquema PSCV ya instalado (${dbTestResult.tables.length} tablas public).`
                    : `Base sin tablas PSCV aún (${dbTestResult.tables.length} tablas public); al conectar se crearán pscv_store_meta, pscv_patients, pscv_clinical_needs, pscv_appointments, pscv_rescues y pscv_audit_log.`}
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-500 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 rounded-xl p-3">
              <strong>Seguridad y persistencia:</strong> Las contraseñas no se almacenan en texto plano ni se envían de vuelta al navegador. Para reconexión automática tras reiniciar el servidor en intranet hospitalaria, defina <code className="font-mono">INSTITUTIONAL_MODE=institutional</code>, <code className="font-mono">DB_HOST</code>, <code className="font-mono">DB_PORT</code>, <code className="font-mono">DB_USER</code>, <code className="font-mono">DB_PASSWORD</code> y <code className="font-mono">DB_DATABASE</code> en las variables de entorno del servidor.
            </div>
          </form>
        )}
      </Surface>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <Surface className="p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Establecimientos y Sectores Activos
          </h3>
          {institutions.map((inst) => (
            <div key={inst.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="font-semibold">{inst.name} (DEIS {inst.deisCode})</div>
              <div className="text-slate-500">{inst.type} · {inst.healthService}</div>
              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                Sectores: {sectors.filter((s) => s.institutionId === inst.id).map((s) => s.name).join(', ')}
              </div>
            </div>
          ))}
        </Surface>

        <Surface className="p-4 space-y-3">
          <h3 className="text-sm font-semibold">Estado de Integraciones Externas</h3>
          {[
            'Ficha Clínica Electrónica Institucional (SIDRA)',
            'Sistema de Laboratorio Clínico',
            'Sistema Oficial SIGGES / Fonasa',
            'Repositorio Estadístico DEIS / REM',
          ].map((sys) => (
            <div key={sys} className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
              <span>{sys}</span>
              <StatusIndicator tone="neutral" label="Integración pendiente" />
            </div>
          ))}

          {(roleDef.code === 'ADMIN_INSTITUCIONAL' || roleDef.code === 'REFERENTE_PSCV') && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Restaurar Ambiente Demostrativo (Hospital de Curepto)
              </button>
            </div>
          )}
        </Surface>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Restaurar Ambiente Demostrativo"
        message="Esta acción restaurará todos los pacientes sintéticos, citas, rescates y reglas del Hospital de Curepto a su estado inicial demostrativo. La operación quedará registrada en auditoría."
        confirmLabel="Restaurar Ambiente"
        onConfirm={async () => {
          await onDemoReset();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}

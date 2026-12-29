import {
  AllowedModuleKey,
  Appointment,
  ArcopRequest,
  AuditChainVerification,
  AuditLogEntry,
  ClinicalNeed,
  ClinicalRule,
  Cohort,
  CopilotStructuredResponse,
  PatientCopilotClinicalOverrides,
  PatientCopilotStructuredResponse,
  DataQualityIssue,
  DatabaseConnectionStatus,
  DatabaseSslMode,
  DatabaseTestResult,
  DpiaAssessment,
  ImportJob,
  Institution,
  InstitutionalTarget,
  NormativeDocument,
  NotificationItem,
  Patient,
  PrivacyGovernanceConfig,
  ProcessingActivityRecord,
  REMSnapshot,
  Referral,
  RescueProcess,
  RoleCode,
  RoleDefinition,
  Sector,
  SecurityIncident,
  SecurityPostureSummary,
  UserAccount,
} from '../shared/types';

export interface BootstrapPayload {
  demoMode: boolean;
  lastUpdatedAt: string;
  defaultCutDate: string;
  activeUser: UserAccount;
  roleDef: RoleDefinition;
  rolesCatalog: Record<RoleCode, RoleDefinition>;
  institutions: Institution[];
  sectors: Sector[];
  users: UserAccount[];
  clinicalRules: ClinicalRule[];
  normativeDocuments: NormativeDocument[];
  institutionalTargets: InstitutionalTarget[];
  cohorts: Cohort[];
  remSnapshots: REMSnapshot[];
  notifications: NotificationItem[];
  dataQualityIssues: DataQualityIssue[];
  importJobs: ImportJob[];
  privacyPolicy: PrivacyGovernanceConfig;
  arcopRequests: ArcopRequest[];
  securityIncidents: SecurityIncident[];
  ratRecords?: ProcessingActivityRecord[];
  dpiaAssessments?: DpiaAssessment[];
  mfaEnrolled?: boolean;
  auditSummary?: {
    totalEntries: number;
    retentionYears: number;
  };
  securityPosture?: SecurityPostureSummary;
}

export interface WorkspacePayload {
  patients: Patient[];
  clinicalNeeds: ClinicalNeed[];
  appointments: Appointment[];
  rescues: RescueProcess[];
  cutDate?: string;
}

export interface SsoSimulatorProfile {
  id: string;
  label: string;
  fullName: string;
  rut: string;
  rol: string;
  servicio: string;
}

export interface AuthStatusPayload {
  setupRequired: boolean;
  demoMode: boolean;
  hasEnvAdminPasscode: boolean;
  institutionName: string;
  deploymentProfile?: 'internet' | 'intranet';
  offlineIntranetMode?: boolean;
  ssoEnabled?: boolean;
  ssoSimulatorEnabled?: boolean;
  ssoSystemCode?: string | null;
  ssoSimulatorProfiles?: SsoSimulatorProfile[];
  portalUrl?: string | null;
}

export interface SsoUserProfile {
  rut: string;
  nombres: string;
  apellidos: string;
  correo: string;
  rol: string;
  servicios: Array<{
    servicio_id: number;
    servicio_nombre: string;
    cargo_en_servicio?: string;
    es_titular?: boolean;
  }>;
  servicio_titular: {
    servicio_id: number;
    servicio_nombre: string;
    cargo_en_servicio?: string;
    es_titular?: boolean;
  } | null;
  datos_contractuales: {
    establecimiento?: string;
    unidad?: string;
    planta?: string;
    calidad?: string;
    grado?: string;
    ley?: string;
  } | null;
  portalUrl?: string | null;
  simulated?: boolean;
}

export interface AuthMeResponse {
  user: UserAccount;
  roleDef: RoleDefinition;
  expiresAt: string;
  mfaEnrolled: boolean;
  sso: SsoUserProfile | null;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: UserAccount;
  roleDef: RoleDefinition;
  usedRecoveryCode?: boolean;
  remainingRecoveryCodes?: number;
}

export interface AuthMfaChallengeResponse {
  mfaRequired: true;
  mfaChallengeToken: string;
  expiresAt: string;
  userEmail: string;
}

export type AuthLoginResponse = AuthSessionResponse | AuthMfaChallengeResponse;

let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken() {
  return authToken;
}

export function onAuthUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
}

function handleUnauthorizedIfNeeded(url: string, status: number) {
  if (status !== 401) return;
  if (
    url.startsWith('/api/auth/login') ||
    url.startsWith('/api/auth/mfa/verify') ||
    url.startsWith('/api/auth/claim-admin') ||
    url.startsWith('/api/auth/change-password') ||
    url.startsWith('/api/auth/me')
  ) {
    return;
  }
  authToken = null;
  unauthorizedHandler?.();
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { credentials: 'include', ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    handleUnauthorizedIfNeeded(url, res.status);
    throw new Error((data as { error?: string }).error || `Error HTTP ${res.status}`);
  }
  return data as T;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Downloads a watermarked, formula-sanitized XLSX file generated strictly on the server
 * (with server-side RBAC enforcement and mandatory pre-release audit logging).
 */
export async function downloadServerXlsx(params: {
  filename: string;
  sheetName: string;
  moduleName: string;
  exportType: string;
  rows: Record<string, unknown>[];
  isTemplate?: boolean;
}): Promise<{ operationId: string | null; contentSha256: string | null }> {
  const headers = new Headers({
    'Content-Type': 'application/json',
  });
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch('/api/exports/xlsx', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    handleUnauthorizedIfNeeded('/api/exports/xlsx', res.status);
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Error HTTP ${res.status} al exportar Excel`);
  }
  const blob = await res.blob();
  const safeName = params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`;
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

  return {
    operationId: res.headers.get('X-PSCV-Audit-Operation-Id'),
    contentSha256: res.headers.get('X-PSCV-Content-SHA256'),
  };
}

export async function downloadRempMatrixXlsx(params: {
  institutionId: string;
  sectorId?: string;
  cutDate: string;
  filename: string;
  targetSheetName?: string;
  templateBase64?: string;
  templateFilename?: string;
  proceduresRows?: Record<string, unknown>[];
}): Promise<{ operationId: string | null; contentSha256: string | null; mode: string | null }> {
  const headers = new Headers({
    'Content-Type': 'application/json',
  });
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch('/api/exports/remp-xlsx', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    handleUnauthorizedIfNeeded('/api/exports/remp-xlsx', res.status);
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Error HTTP ${res.status} al generar REMP`);
  }
  const blob = await res.blob();
  const safeName = params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`;
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

  return {
    operationId: res.headers.get('X-PSCV-Audit-Operation-Id'),
    contentSha256: res.headers.get('X-PSCV-Content-SHA256'),
    mode: res.headers.get('X-PSCV-REMP-Mode'),
  };
}

export async function downloadServerPatientsXlsx(params: {
  institutionId?: string;
  sectorId?: string;
  cutDate?: string;
  filename: string;
  patientIds?: string[];
}): Promise<{ operationId: string | null; contentSha256: string | null }> {
  const headers = new Headers({
    'Content-Type': 'application/json',
  });
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch('/api/exports/patients-xlsx', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    handleUnauthorizedIfNeeded('/api/exports/patients-xlsx', res.status);
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Error HTTP ${res.status} al exportar nómina`);
  }
  const blob = await res.blob();
  const safeName = params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`;
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

  return {
    operationId: res.headers.get('X-PSCV-Audit-Operation-Id'),
    contentSha256: res.headers.get('X-PSCV-Content-SHA256'),
  };
}

export const pscvApi = {
  authStatus: () => apiFetch<AuthStatusPayload>('/api/auth/status'),
  authMe: () => apiFetch<AuthMeResponse>('/api/auth/me'),
  simulateSsoLogin: (profileId: string) =>
    apiFetch<{
      ok: boolean;
      callbackUrl: string;
      systemCode: string;
      profile: { id: string; label: string; fullName: string; rol: string };
    }>('/api/auth/sso/simulate', {
      method: 'POST',
      body: JSON.stringify({ profileId }),
    }),
  claimAdmin: (password: string) =>
    apiFetch<AuthSessionResponse>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  login: (identifier: string, password: string) =>
    apiFetch<AuthLoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  verifyMfa: (mfaChallengeToken: string, code: string) =>
    apiFetch<AuthSessionResponse>('/api/auth/mfa/verify', {
      method: 'POST',
      body: JSON.stringify({ mfaChallengeToken, code }),
    }),
  getMfaStatus: () =>
    apiFetch<{
      mfaEnabled: boolean;
      enrolled: boolean;
      verifiedAt: string | null;
      remainingRecoveryCodes: number;
      serverTimeUtc?: string;
    }>('/api/auth/mfa/status'),
  setupMfa: () =>
    apiFetch<{
      secretBase32: string;
      otpAuthUri: string;
      issuer: string;
      accountName: string;
      serverTimeUtc?: string;
    }>('/api/auth/mfa/setup', { method: 'POST' }),
  confirmMfa: (code: string) =>
    apiFetch<{
      ok: boolean;
      mfaEnabled: boolean;
      recoveryCodes: string[];
    }>('/api/auth/mfa/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  disableMfa: (currentPassword: string, code: string) =>
    apiFetch<{ ok: boolean; mfaEnabled: boolean }>('/api/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, code }),
    }),
  logout: () => apiFetch<{ ok: boolean; redirectUrl?: string }>('/api/auth/logout', { method: 'POST' }),
  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean; token: string; expiresAt: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  bootstrap: () => apiFetch<BootstrapPayload>('/api/bootstrap'),
  workspace: (institutionId: string, sectorId: string, cutDate?: string) =>
    apiFetch<WorkspacePayload>(
      `/api/workspace?institutionId=${encodeURIComponent(institutionId)}&sectorId=${encodeURIComponent(sectorId)}${
        cutDate ? `&cutDate=${encodeURIComponent(cutDate)}` : ''
      }`
    ),
  getPatient: (id: string) =>
    apiFetch<{
      patient: Patient;
      clinicalDetailRestricted?: boolean;
      needs: ClinicalNeed[];
      appointments: Appointment[];
      rescues: RescueProcess[];
    }>(`/api/patients/${id}`),
  addVitals: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/vitals`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  addLab: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/labs`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveFoot: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/foot`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveRetinal: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/retinal`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  saveEcicep: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/ecicep`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  addMedication: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/medications`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recordPharmacyDispensation: (body: {
    patientId: string;
    medicationId?: string;
    drugName: string;
    dose?: string;
    dispensedAt: string;
    coverageDays: number;
    prescriptionExpiresAt?: string;
    adherence: 'Alta' | 'Parcial' | 'Baja' | 'No evaluada';
    pharmaceuticalNote?: string;
  }) =>
    apiFetch<{ patient: Patient }>('/api/pharmacy/dispensations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  recordPharmacyReview: (body: {
    patientId: string;
    reviewedAt?: string;
    reviewType:
      | 'Seguimiento Farmacoterapéutico (SFT)'
      | 'Conciliación / Revisión ECICEP'
      | 'Consejería FOFAR'
      | 'Alerta PRM / Seguridad';
    moriskyResult: 'Adherente' | 'No adherente' | 'No evaluado';
    prmDetected: string;
    interventionSummary: string;
    therapeuticInertiaFlag: boolean;
    pickupStatusAtReview: 'Al día' | 'Atraso en retiro' | 'Receta vencida';
  }) =>
    apiFetch<{ patient: Patient; review: Record<string, unknown> }>('/api/pharmacy/reviews', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  validateCvRisk: (patientId: string, body: Record<string, unknown>) =>
    apiFetch<{ patient: Patient }>(`/api/patients/${patientId}/cv-risk/validate`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateReferral: (patientId: string, refId: string, body: { status: Referral['status'] }) =>
    apiFetch<{ patient: Patient; referral: Referral }>(`/api/patients/${patientId}/referrals/${refId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updatePatientProgramStatus: (
    patientId: string,
    body: {
      programStatus: Patient['programStatus'];
      reason?: string;
      effectiveDate?: string;
    }
  ) =>
    apiFetch<{ patient: Patient; cancelledAppointments: number; closedRescues: number }>(
      `/api/patients/${patientId}/program-status`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),
  updateNeed: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ need: ClinicalNeed }>(`/api/needs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  validateNeed: (id: string) =>
    apiFetch<{ need: ClinicalNeed }>(`/api/needs/${id}/validate`, {
      method: 'POST',
    }),
  createAppointment: (body: Record<string, unknown>) =>
    apiFetch<{ appointment: Appointment; deduplicated?: boolean }>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  bulkCreateAppointments: (body: { patientIds: string[]; appointmentType?: string; notes?: string }) =>
    apiFetch<{ createdCount: number; deduplicatedCount: number }>('/api/appointments/bulk', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAppointment: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ appointment: Appointment; createdRescue?: RescueProcess | null }>(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  logRescueAttempt: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ rescue: RescueProcess }>(`/api/rescues/${id}/attempt`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createCohort: (body: Record<string, unknown>) =>
    apiFetch<{ cohort: Cohort }>('/api/cohorts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteCohort: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/cohorts/${id}`, {
      method: 'DELETE',
    }),
  updateRule: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ rule: ClinicalRule; clinicalNeeds: ClinicalNeed[] }>(`/api/rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createRule: (body: Record<string, unknown>) =>
    apiFetch<{ rule: ClinicalRule }>('/api/rules', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createNormativeDoc: (body: Record<string, unknown>) =>
    apiFetch<{ document: NormativeDocument }>('/api/normative-documents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  parseImportFile: async (file: File) => {
    const buffer = await file.arrayBuffer();
    const contentBase64 = arrayBufferToBase64(buffer);
    return apiFetch<{
      sheetNames: string[];
      sheetsData: Record<string, Record<string, string | number | boolean | null>[]>;
      truncated: boolean;
    }>('/api/imports/parse', {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, contentBase64 }),
    });
  },
  executeImport: (body: Record<string, unknown>) =>
    apiFetch<{
      job: ImportJob;
      minimizationSummary?: { active: boolean; omittedSensitiveColumns: string[] };
    }>('/api/imports/execute', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  downloadServerXlsx,
  downloadServerPatientsXlsx,
  updateDataQuality: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ issue: DataQualityIssue }>(`/api/data-quality/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createRemSnapshot: (body: Record<string, unknown>) =>
    apiFetch<{ snapshot: REMSnapshot }>('/api/rem/snapshots', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  downloadRempMatrixXlsx,
  getAuditLogs: (limit = 500) =>
    apiFetch<{
      auditLogs: AuditLogEntry[];
      totalEntries: number;
      verification: AuditChainVerification;
    }>(`/api/audit?limit=${limit}`),
  verifyAuditChain: () => apiFetch<{ verification: AuditChainVerification }>('/api/audit/verify'),
  logExport: (body: { exportType: string; recordCount: number; moduleName: string }) =>
    apiFetch<{ ok: boolean }>('/api/audit/export', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createUser: (body: {
    fullName: string;
    email: string;
    roleCode: UserAccount['roleCode'];
    institutionId: string;
    sectorId?: string | null;
    password: string;
    isActive?: boolean;
  }) =>
    apiFetch<{ user: UserAccount }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateUser: (
    id: string,
    body: {
      isActive?: boolean;
      mfaEnabled?: boolean;
      resetMfa?: boolean;
      sectorId?: string | null;
      roleCode?: RoleCode;
    }
  ) =>
    apiFetch<{ user: UserAccount }>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateRoleProfile: (
    code: RoleCode,
    body: {
      description?: string;
      canEditClinical?: boolean;
      canManageAppointments?: boolean;
      canExportNominal?: boolean;
      canManageRules?: boolean;
      canImportData?: boolean;
      canViewAudit?: boolean;
      canManageUsers?: boolean;
      canCloseREM?: boolean;
      canViewClinicalDetail?: boolean;
      allowedModules?: AllowedModuleKey[];
    }
  ) =>
    apiFetch<{ role: RoleDefinition; rolesCatalog: Record<RoleCode, RoleDefinition> }>(
      `/api/roles/${encodeURIComponent(code)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),
  resetRoleProfile: (code: RoleCode) =>
    apiFetch<{ role: RoleDefinition; rolesCatalog: Record<RoleCode, RoleDefinition> }>(
      `/api/roles/${encodeURIComponent(code)}/reset`,
      {
        method: 'POST',
      }
    ),
  setUserPassword: (id: string, newPassword: string) =>
    apiFetch<{ ok: boolean; user: UserAccount }>(`/api/users/${id}/password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),
  getFhirBundle: (patientId: string) => apiFetch<Record<string, unknown>>(`/api/fhir/Patient/${patientId}`),
  queryCopilot: (body: { question: string; institutionId: string; sectorId: string; cutDate: string }) =>
    apiFetch<{
      result: CopilotStructuredResponse;
      dlpNotice?: { mode: 'REDACTAR'; redactedCount: number; detectedTypes: string[] } | null;
    }>('/api/copilot/query', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  queryPatientCopilot: (
    patientId: string,
    body?: { cutDate?: string; overrides?: PatientCopilotClinicalOverrides }
  ) =>
    apiFetch<{ result: PatientCopilotStructuredResponse }>(`/api/patients/${patientId}/copilot`, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),
  updatePrivacyPolicy: (body: Partial<PrivacyGovernanceConfig>) =>
    apiFetch<{ privacyPolicy: PrivacyGovernanceConfig }>('/api/governance/privacy', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createArcopRequest: (body: {
    patientId?: string | null;
    requesterName: string;
    requesterRutMasked: string;
    rightType: ArcopRequest['rightType'];
    description: string;
  }) =>
    apiFetch<{ request: ArcopRequest }>('/api/governance/arcop', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateArcopRequest: (
    id: string,
    body: {
      status?: ArcopRequest['status'];
      resolutionNotes?: string;
      extendBusinessDays?: boolean;
      extensionReason?: string;
    }
  ) =>
    apiFetch<{ request: ArcopRequest }>(`/api/governance/arcop/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getArcopReceipt: (id: string) =>
    apiFetch<{ receipt: Record<string, unknown> }>(`/api/governance/arcop/${id}/receipt`),
  getArcopPortability: (id: string) =>
    apiFetch<{ portabilityPackage: Record<string, unknown> }>(`/api/governance/arcop/${id}/portability`),
  createSecurityIncident: (body: {
    title: string;
    category: SecurityIncident['category'];
    severity: SecurityIncident['severity'];
    affectedRecordsEstimate: number;
    containmentActions: string;
  }) =>
    apiFetch<{ incident: SecurityIncident }>('/api/governance/incidents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateSecurityIncident: (
    id: string,
    body: {
      status?: SecurityIncident['status'];
      containmentActions?: string;
      markCsirtNotified?: boolean;
      markDataAgencyNotified?: boolean;
      markSubjectsNotified?: boolean;
      markFinalReportSubmitted?: boolean;
    }
  ) =>
    apiFetch<{ incident: SecurityIncident }>(`/api/governance/incidents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createRatRecord: (body: {
    activityName: string;
    purpose: string;
    legalBasis: string;
    dataCategories: string;
    recipients: string;
    internationalTransfer: boolean;
    retentionPeriod: string;
    securityMeasures: string;
  }) =>
    apiFetch<{ record: ProcessingActivityRecord }>('/api/governance/rat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateDpiaAssessment: (
    id: string,
    body: {
      status?: DpiaAssessment['status'];
      residualRisk?: DpiaAssessment['residualRisk'];
      mitigationSummary?: string;
    }
  ) =>
    apiFetch<{ dpia: DpiaAssessment }>(`/api/governance/dpia/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  markNotificationsRead: () => apiFetch<{ ok: boolean }>('/api/notifications/read', { method: 'POST' }),
  resetDemo: () => apiFetch<{ ok: boolean }>('/api/demo/reset', { method: 'POST' }),
  getDatabaseStatus: () =>
    apiFetch<{ status: DatabaseConnectionStatus }>('/api/admin/database/status'),
  testDatabaseConnection: (body: {
    connectBy: 'host' | 'url';
    url?: string;
    host?: string;
    port?: number;
    database?: string;
    username?: string;
    password?: string;
    sslMode: DatabaseSslMode;
    useSavedPassword?: boolean;
  }) =>
    apiFetch<{ result: DatabaseTestResult }>('/api/admin/database/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  connectDatabase: (body: {
    connectBy: 'host' | 'url';
    url?: string;
    host?: string;
    port?: number;
    database?: string;
    username?: string;
    password?: string;
    sslMode: DatabaseSslMode;
    useSavedPassword?: boolean;
    syncMode?: 'load_or_seed' | 'push_local';
    createDatabaseIfMissing?: boolean;
  }) =>
    apiFetch<{
      ok: boolean;
      status: DatabaseConnectionStatus;
      actionTaken: 'loaded_existing' | 'initialized_from_local';
      loadedPatientsCount: number;
      createdDatabase: boolean;
    }>('/api/admin/database/connect', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  disconnectDatabase: () =>
    apiFetch<{ ok: boolean; status: DatabaseConnectionStatus }>('/api/admin/database/disconnect', {
      method: 'POST',
    }),
  saveInstitutionalTargets: (body: {
    institutionId?: string;
    periodYear: number;
    reason?: string;
    targets: {
      indicatorCode: 'COMP_HTA' | 'COMP_DM2' | 'TAM_RENAL' | 'EVAL_PIE' | 'TAM_RETINO' | 'COMP_LDL';
      indicatorName: string;
      targetPercent: number;
      normativeSource: string;
    }[];
  }) =>
    apiFetch<{ institutionId: string; institutionalTargets: InstitutionalTarget[] }>('/api/targets', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
};

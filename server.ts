import './src/server/env';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import zlib from 'zlib';
import { z } from 'zod';
import { PscvRepository } from './src/server/repository';
import {
  buildPostgresConfigFromInput,
  formatPostgresConnectionError,
  getEnvPostgresPasswordFallback,
  getSanitizedEnvPostgresSummary,
  inspectPostgresConnection,
} from './src/server/postgresStore';
import {
  AccountLockoutTracker,
  getEnvAdminPasscode,
  hashPassword,
  isSetupRequired,
  resolveSessionSecret,
  SessionManager,
  validatePasswordPolicy,
  verifyPassword,
} from './src/server/auth';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  MfaChallengeManager,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from './src/server/totp';
import {
  decryptFieldValue,
  encryptFieldValue,
  resolveDataEncryptionKey,
} from './src/server/cryptoStore';
import {
  resolveAuditHmacKey,
  resolveDeploymentConfig,
} from './src/server/deploymentProfile';
import {
  buildPortalErrorUrl,
  buildSsoUserAccount,
  clearSsoSessionCookie,
  computeSsoUserId,
  getSsoSessionCookie,
  mapSsoRoleToPscvRole,
  resolveRuntimeSsoConfig,
  setSsoSessionCookie,
  signIncomingSsoJwt,
  signLocalSessionJwt,
  SSO_SESSION_TTL_SECONDS,
  SsoJtiReplayGuard,
  SsoSessionClaims,
  SsoTokenPayload,
  verifyIncomingSsoJwt,
  verifyLocalSessionJwt,
} from './src/server/sso';
import { addChileanBusinessDaysIso, computeCsirtDeadlines } from './src/shared/chileanGovernance';
import { projectPatientForSome } from './src/shared/somePrivacy';
import { executeNominalImport, ImportPolicyError } from './src/server/importProcessor';
import { queryPatientCopilot, queryPscvCopilot } from './src/server/copilot';
import { mapPatientToFhirBundle } from './src/server/fhirAdapter';
import {
  buildRempCoordinateXlsxBuffer,
  buildWatermarkedXlsxBuffer,
  extractProceduresFromXlsxBase64,
  MAX_IMPORT_ROWS,
  parseUploadedSpreadsheet,
} from './src/server/excelService';
import { computeRempOfficialMatrix, RempProcedureRecord } from './src/shared/rempEngine';
import {
  canAccessInstitution,
  canAccessPatient,
  canAccessSector,
  hasNetworkScope,
  validateWorkspaceScope,
} from './src/shared/accessScope';
import { ROLES_CATALOG } from './src/shared/roles';
import {
  ALL_MODULE_KEYS,
  buildEffectiveRoleDefinition,
  mergeRolesCatalog,
  RoleOverrideRecord,
  sanitizeAllowedModules,
} from './src/shared/roleAccess';
import {
  addDaysIso,
  computeCkdEpi2021,
  computeExamValidity,
  evaluateFootScreeningSummary,
  evaluateLabClinicalStatus,
  evaluateRetinalScreeningSummary,
  recomputePatientClinicalState,
} from './src/shared/rulesEngine';
import {
  isSafeHttpsUrl,
  scanAndSanitizeForDlp,
} from './src/shared/security';
import {
  normalizeHeader,
} from './src/shared/tarjeteroParser';
import {
  ArcopRequest,
  ClinicalNeed,
  ClinicalRule,
  Cohort,
  DpiaAssessment,
  NeedStatus,
  NormativeDocument,
  Patient,
  ProcessingActivityRecord,
  REMSnapshot,
  RescueProcess,
  RoleCode,
  RoleDefinition,
  SecurityIncident,
  UserAccount,
} from './src/shared/types';

function getCurrentChileIsoDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const deploymentConfig = resolveDeploymentConfig();
const { config: ssoConfig, isSimulatedDev: ssoDevSimulator } = resolveRuntimeSsoConfig();
if (ssoDevSimulator) {
  console.info(
    `[PSCV SSO] Modo Simulador APLoginTotal activo (sistema=${ssoConfig?.systemCode}, entorno desarrollo).`
  );
} else if (!ssoConfig) {
  console.info(
    '[PSCV SSO] Integración APLoginTotal inactiva (JWT_SECRET / SSO_SYSTEM_CODE no configurados). Operando con autenticación local.'
  );
}
const ssoReplayGuard = new SsoJtiReplayGuard();

interface SimulatedSsoProfile {
  id: string;
  label: string;
  rut: string;
  nombres: string;
  apellidos: string;
  correo: string;
  rol: string;
  servicioNombre: string;
  cargoEnServicio: string;
  unidad: string;
  planta: string;
  calidad: string;
  grado: string;
  ley: string;
}

const SIMULATED_SSO_PROFILES: SimulatedSsoProfile[] = [
  {
    id: 'admin',
    label: 'Administrador Institucional (TI)',
    rut: '16.482.910-4',
    nombres: 'Cristian',
    apellidos: 'Pardo Rivero',
    correo: 'admin.tic@hospitalcurepto.demo',
    rol: 'Administrador',
    servicioNombre: 'Informática y Gestión Clínica',
    cargoEnServicio: 'Encargado TI / Sistemas Clínicos',
    unidad: 'Unidad de Informática',
    planta: 'Profesional',
    calidad: 'Contrata',
    grado: '12',
    ley: '18.834',
  },
  {
    id: 'referente',
    label: 'Referente PSCV',
    rut: '15.231.440-2',
    nombres: 'Carla Andrea',
    apellidos: 'Muñoz Valenzuela',
    correo: 'referente.pscv@hospitalcurepto.demo',
    rol: 'Referente PSCV',
    servicioNombre: 'Programa Salud Cardiovascular',
    cargoEnServicio: 'Coordinadora PSCV',
    unidad: 'Atención Abierta APS',
    planta: 'Médico / Profesional',
    calidad: 'Titular',
    grado: '11',
    ley: '19.664',
  },
  {
    id: 'medico',
    label: 'Médico PSCV',
    rut: '17.104.882-K',
    nombres: 'Rodrigo Ignacio',
    apellidos: 'Fuentes Morales',
    correo: 'medico.pscv@hospitalcurepto.demo',
    rol: 'Médico',
    servicioNombre: 'Policlínico Crónicos',
    cargoEnServicio: 'Médico de Familia / APS',
    unidad: 'Atención Abierta',
    planta: 'Médico',
    calidad: 'Contrata',
    grado: '14',
    ley: '19.664',
  },
  {
    id: 'enfermeria',
    label: 'Enfermería Territorial',
    rut: '18.392.115-7',
    nombres: 'Marcela Paz',
    apellidos: 'Herrera Díaz',
    correo: 'enfermera.urbano@hospitalcurepto.demo',
    rol: 'Enfermería',
    servicioNombre: 'Sector Urbano y Postas Rurales',
    cargoEnServicio: 'Enfermera Clínica PSCV',
    unidad: 'Enfermería APS',
    planta: 'Profesional',
    calidad: 'Planta',
    grado: '14',
    ley: '18.834',
  },
  {
    id: 'farmacia',
    label: 'Químico Farmacéutico (FOFAR)',
    rut: '17.855.301-9',
    nombres: 'Daniela Alejandra',
    apellidos: 'Rojas Contreras',
    correo: 'qf.fofar@hospitalcurepto.demo',
    rol: 'Químico Farmacéutico',
    servicioNombre: 'Farmacia y FOFAR',
    cargoEnServicio: 'Químico Farmacéutico Encargada FOFAR',
    unidad: 'Farmacia Asistencial',
    planta: 'Profesional',
    calidad: 'Contrata',
    grado: '13',
    ley: '18.834',
  },
  {
    id: 'some',
    label: 'SOME / Admisión y Agenda',
    rut: '14.912.608-3',
    nombres: 'Patricia Elena',
    apellidos: 'Valdés Sepúlveda',
    correo: 'some.agenda@hospitalcurepto.demo',
    rol: 'SOME',
    servicioNombre: 'SOME y Gestión de Citas',
    cargoEnServicio: 'Administrativo de Agenda',
    unidad: 'SOME',
    planta: 'Administrativo',
    calidad: 'Planta',
    grado: '16',
    ley: '18.834',
  },
  {
    id: 'estadistica',
    label: 'Estadística / REM DEIS',
    rut: '15.778.412-1',
    nombres: 'Lorena Beatriz',
    apellidos: 'Campos Araya',
    correo: 'estadistica.deis@hospitalcurepto.demo',
    rol: 'Estadística',
    servicioNombre: 'Unidad de Estadística e Información',
    cargoEnServicio: 'Encargada REM-P / DEIS',
    unidad: 'Estadística',
    planta: 'Técnico / Profesional',
    calidad: 'Planta',
    grado: '15',
    ley: '18.834',
  },
  {
    id: 'auditor',
    label: 'Auditor / Oficial de Privacidad',
    rut: '13.604.229-8',
    nombres: 'Mauricio Hernán',
    apellidos: 'Silva Paredes',
    correo: 'auditor.calidad@hospitalcurepto.demo',
    rol: 'Auditor',
    servicioNombre: 'Auditoría Interna y Seguridad',
    cargoEnServicio: 'Auditor Clínico y Ley 21.719',
    unidad: 'Calidad y Seguridad del Paciente',
    planta: 'Profesional',
    calidad: 'Contrata',
    grado: '11',
    ley: '18.834',
  },
];

function isCrossSiteIframeRequest(req: Request): boolean {
  if (!ssoDevSimulator) return false;
  const proto = (req.header('x-forwarded-proto') || req.protocol || '').toLowerCase();
  return proto === 'https' || req.secure;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', deploymentConfig.trustProxy);

const PORT = Number(process.env.PORT || 3000);
const repo = new PscvRepository();
const sessionManager = new SessionManager();
const accountLockout = new AccountLockoutTracker();
accountLockout.hydrate(repo.getState().authLockouts);
const mfaChallengeManager = new MfaChallengeManager(resolveSessionSecret);

const EXPLICIT_ALLOWED_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

function getSecurityPostureSummary() {
  const configuredSessionSecret = process.env.SESSION_SECRET?.trim() || '';
  const dbStatus = repo.getDatabaseStatus();
  return {
    deploymentProfile: deploymentConfig.profile,
    offlineIntranetMode: deploymentConfig.offlineIntranetMode,
    bindHost: deploymentConfig.bindHost,
    trustProxyEnabled: Boolean(deploymentConfig.trustProxy),
    hstsActive: deploymentConfig.enableHsts,
    encryptionAtRestActive: Boolean(resolveDataEncryptionKey()),
    sessionSecretConfigured:
      configuredSessionSecret.length >= 24 &&
      !configuredSessionSecret.includes('change_me') &&
      !configuredSessionSecret.includes('MY_'),
    auditHmacActive: Boolean(resolveAuditHmacKey()),
    strictProductionSecrets: deploymentConfig.strictProductionSecrets,
    sessionIdleMinutes: 15,
    storageMode: dbStatus.storageMode,
    databaseLabel: dbStatus.activeLabel,
  };
}

// P1/P2/P3/P4: Defensive HTTP security headers + zero external font/CDN CSP + strict CORS enforcement on all methods
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (deploymentConfig.enableHsts) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (process.env.NODE_ENV === 'production') {
    if (process.env.ALLOW_IFRAME_PREVIEW !== 'true') {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self';"
    );
  }

  const origin = req.header('origin');
  if (origin && req.path.startsWith('/api')) {
    const reqHost =
      (deploymentConfig.trustProxy ? req.header('x-forwarded-host') : undefined) || req.header('host') || '';
    let isAllowed = EXPLICIT_ALLOWED_ORIGINS.has(origin);
    if (!isAllowed && reqHost) {
      try {
        const parsedOrigin = new URL(origin);
        isAllowed = parsedOrigin.host === reqHost;
      } catch {
        isAllowed = false;
      }
    }
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    } else {
      res.status(403).json({ error: 'Origen no autorizado por la política CORS institucional.' });
      return;
    }
  }
  next();
});

// P2: Strictly disable HTTP/proxy caching on all clinical and authentication API responses
app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Scoped JSON body size limits: 2MB default, 20MB only on spreadsheet import/export routes
const standardJsonParser = express.json({ limit: '2mb' });
const largePayloadJsonParser = express.json({ limit: '20mb' });
const LARGE_JSON_PATHS = new Set([
  '/api/imports/parse',
  '/api/imports/execute',
  '/api/exports/xlsx',
  '/api/exports/patients-xlsx',
  '/api/exports/remp-xlsx',
]);
app.use((req: Request, res: Response, next: NextFunction) => {
  if (LARGE_JSON_PATHS.has(req.path)) {
    largePayloadJsonParser(req, res, next);
    return;
  }
  standardJsonParser(req, res, next);
});

interface AuthedRequest extends Request {
  activeUser: UserAccount;
  roleDef: RoleDefinition;
  sessionId: string;
  sessionExpiresAt: string;
  ssoSession?: SsoSessionClaims;
  reqMeta: {
    ipAddress: string;
    userAgent: string;
  };
}

function getRequestMeta(req: Request): { ipAddress: string; userAgent: string } {
  // Use Express trust-proxy resolved req.ip instead of raw X-Forwarded-For header to prevent IP spoofing
  const ipRaw = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
  const uaRaw = String(req.header('user-agent') || 'unknown').slice(0, 180);
  return { ipAddress: ipRaw, userAgent: uaRaw };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.header('authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function constantTimeMatchSecret(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

// P1: In-memory sliding-window rate limiter per key
function createRateLimiter(opts: { windowMs: number; maxRequests: number; message: string; keyPrefix: string }) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const authed = req as unknown as Partial<AuthedRequest>;
    const ip = authed.reqMeta?.ipAddress || getRequestMeta(req).ipAddress;
    const userId = authed.activeUser?.id || 'anon';
    const key = `${opts.keyPrefix}:${userId}:${ip}`;
    const now = Date.now();
    const cutoff = now - opts.windowMs;
    const timestamps = (buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= opts.maxRequests) {
      res.status(429).json({ error: opts.message });
      return;
    }
    timestamps.push(now);
    buckets.set(key, timestamps);
    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }
    next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  maxRequests: 15,
  keyPrefix: 'auth',
  message: 'Demasiados intentos de autenticación. Espere 5 minutos antes de volver a intentar.',
});

const generalApiLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 300,
  keyPrefix: 'api',
  message: 'Límite de solicitudes excedido temporalmente. Intente nuevamente en un minuto.',
});

const copilotLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
  keyPrefix: 'copilot',
  message: 'Límite de consultas a PSCV Copilot excedido (máx. 15 por minuto).',
});

const importLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  maxRequests: 20,
  keyPrefix: 'import',
  message: 'Límite de importaciones excedido temporalmente (máx. 20 cada 5 minutos).',
});

const exportLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  maxRequests: 30,
  keyPrefix: 'export',
  message: 'Límite de exportaciones excedido temporalmente (máx. 30 cada 5 minutos).',
});

// Public health & authentication routes (no patient PII or user lists exposed)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: repo.getState().demoMode ? 'demo' : 'institutional',
    storage: repo.getStorageMode(),
    deploymentProfile: deploymentConfig.profile,
    offlineIntranetMode: deploymentConfig.offlineIntranetMode,
    encryptionAtRestActive: Boolean(resolveDataEncryptionKey()),
  });
});

app.get('/api/auth/status', (_req, res) => {
  const state = repo.getState();
  res.json({
    setupRequired: isSetupRequired(state.authCredentials),
    demoMode: state.demoMode,
    hasEnvAdminPasscode: Boolean(getEnvAdminPasscode()),
    institutionName: state.institutions[0]?.name || 'Hospital de Curepto',
    deploymentProfile: deploymentConfig.profile,
    offlineIntranetMode: deploymentConfig.offlineIntranetMode,
    ssoEnabled: Boolean(ssoConfig),
    ssoSimulatorEnabled: ssoDevSimulator,
    ssoSystemCode: ssoConfig?.systemCode ?? null,
    ssoSimulatorProfiles: ssoDevSimulator
      ? SIMULATED_SSO_PROFILES.map((p) => ({
          id: p.id,
          label: p.label,
          fullName: `${p.nombres} ${p.apellidos}`,
          rut: p.rut,
          rol: p.rol,
          servicio: p.servicioNombre,
        }))
      : [],
    portalUrl: ssoDevSimulator ? null : (ssoConfig?.portalUrl ?? null),
  });
});

// Simulador de desarrollo del Portal APLoginTotal (deshabilitado completamente en producción)
app.post('/api/auth/sso/simulate', (req, res) => {
  if (!ssoDevSimulator || !ssoConfig || process.env.NODE_ENV === 'production') {
    res.status(404).json({ error: 'Simulador SSO no disponible en este entorno.' });
    return;
  }
  const profileId = typeof req.body?.profileId === 'string' ? req.body.profileId.trim() : 'admin';
  const profile = SIMULATED_SSO_PROFILES.find((p) => p.id === profileId) || SIMULATED_SSO_PROFILES[0];
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SsoTokenPayload = {
    jti: crypto.randomUUID(),
    rut: profile.rut,
    nombres: profile.nombres,
    apellidos: profile.apellidos,
    correo: profile.correo,
    sistema: ssoConfig.systemCode,
    rol: profile.rol,
    servicios: [
      {
        servicio_id: 1,
        servicio_nombre: profile.servicioNombre,
        cargo_en_servicio: profile.cargoEnServicio,
        es_titular: true,
      },
    ],
    servicio_titular: {
      servicio_id: 1,
      servicio_nombre: profile.servicioNombre,
      cargo_en_servicio: profile.cargoEnServicio,
      es_titular: true,
    },
    datos_contractuales: {
      establecimiento: 'Hospital de Curepto',
      unidad: profile.unidad,
      planta: profile.planta,
      calidad: profile.calidad,
      grado: profile.grado,
      ley: profile.ley,
    },
    iat: nowSec,
    exp: nowSec + 60,
  };
  const jwtToken = signIncomingSsoJwt(payload, ssoConfig);
  res.json({
    ok: true,
    callbackUrl: `/api/auth/sso?token=${encodeURIComponent(jwtToken)}`,
    systemCode: ssoConfig.systemCode,
    profile: {
      id: profile.id,
      label: profile.label,
      fullName: `${profile.nombres} ${profile.apellidos}`,
      rol: profile.rol,
    },
  });
});

const claimAdminSchema = z.object({
  password: z.string().min(8).max(128),
});

app.post('/api/auth/claim-admin', authLimiter, (req, res) => {
  const state = repo.getState();
  if (!isSetupRequired(state.authCredentials)) {
    res.status(409).json({
      error: 'La configuración inicial de seguridad ya fue completada. Inicie sesión con sus credenciales.',
    });
    return;
  }

  const parsed = claimAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'La contraseña de administrador debe tener entre 8 y 128 caracteres.' });
    return;
  }
  const policyCheck = validatePasswordPolicy(parsed.data.password);
  if (!policyCheck.ok) {
    res.status(400).json({ error: policyCheck.error });
    return;
  }

  const adminUser = state.users.find((u) => u.roleCode === 'ADMIN_INSTITUCIONAL' && u.isActive);
  if (!adminUser) {
    res.status(500).json({ error: 'No existe una cuenta de Administrador Institucional activa.' });
    return;
  }

  state.authCredentials = state.authCredentials || {};
  state.authCredentials[adminUser.id] = hashPassword(parsed.data.password);
  adminUser.sessionVersion = adminUser.sessionVersion ?? 1;
  adminUser.lastLoginAt = new Date().toISOString();
  repo.save();

  const meta = getRequestMeta(req);
  const { token, expiresAt } = sessionManager.issueSession(adminUser, Date.now(), {
    userAgent: meta.userAgent,
  });
  repo.appendAudit({
    user: adminUser,
    actionType: 'CLAIM_ADMIN_INICIAL',
    entityType: 'UserAccount',
    entityId: adminUser.id,
    reason: 'Configuración inicial segura de contraseña de Administrador Institucional (P0)',
    ...meta,
  });

  res.json({
    token,
    expiresAt,
    user: adminUser,
    roleDef: buildEffectiveRoleDefinition(adminUser.roleCode, state.roleOverrides?.[adminUser.roleCode]),
  });
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ingrese su correo institucional y contraseña.' });
    return;
  }

  const state = repo.getState();
  const meta = getRequestMeta(req);
  const normIdentifier = parsed.data.identifier.toLowerCase();
  const user = state.users.find(
    (u) => u.email.toLowerCase() === normIdentifier || u.id.toLowerCase() === normIdentifier
  );

  // P0/P2: Composite (account + source IP) brute-force lockout verification (prevents Targeted Account Lockout DoS from external IPs)
  const lockCheckIdentifier = accountLockout.isLocked(normIdentifier, Date.now(), meta.ipAddress);
  const lockCheckUser = user
    ? accountLockout.isLocked(user.id, Date.now(), meta.ipAddress)
    : { locked: false, retryAfterSeconds: 0 };
  const activeLock = lockCheckIdentifier.locked ? lockCheckIdentifier : lockCheckUser;
  if (activeLock.locked) {
    res.setHeader('Retry-After', String(activeLock.retryAfterSeconds));
    const waitMinutes = Math.max(1, Math.ceil(activeLock.retryAfterSeconds / 60));
    res.status(423).json({
      error: `Cuenta bloqueada temporalmente tras múltiples intentos fallidos desde esta dirección IP. Reintente en ${waitMinutes} min o solicite restablecimiento al Administrador TI.`,
    });
    return;
  }

  const envAdminPass = getEnvAdminPasscode();
  let authenticated = false;
  if (user && user.isActive) {
    if (user.roleCode === 'ADMIN_INSTITUCIONAL' && envAdminPass) {
      authenticated = constantTimeMatchSecret(parsed.data.password, envAdminPass);
    } else {
      const storedHash = state.authCredentials?.[user.id];
      authenticated = verifyPassword(parsed.data.password, storedHash);
    }
  }

  if (!user || !user.isActive || !authenticated) {
    const failureState = accountLockout.recordFailure(normIdentifier, Date.now(), meta.ipAddress);
    const userFailureState = user
      ? accountLockout.recordFailure(user.id, Date.now(), meta.ipAddress)
      : null;
    const lockedNow = failureState.lockedNow || Boolean(userFailureState?.lockedNow);
    const retryAfter = Math.max(failureState.retryAfterSeconds, userFailureState?.retryAfterSeconds ?? 0);

    const actor = user || state.users.find((u) => u.roleCode === 'ADMIN_INSTITUCIONAL') || state.users[0];
    if (actor) {
      repo.appendAudit({
        user: actor,
        actionType: lockedNow ? 'BLOQUEO_TEMPORAL_CUENTA' : 'LOGIN_FALLIDO',
        entityType: 'AuthSession',
        entityId: user ? user.id : 'identificador-desconocido',
        reason: lockedNow
          ? 'Bloqueo temporal automático por 5 intentos consecutivos fallidos en 15 minutos'
          : user && !user.isActive
          ? 'Intento de acceso sobre cuenta suspendida'
          : 'Credenciales inválidas',
        ...meta,
      });
    }
    if (lockedNow) {
      // P3: Proactive institutional security alert on progressive account lockout
      state.notifications.unshift({
        id: `sec-${crypto.randomUUID().slice(0, 8)}`,
        title: 'Alerta de Seguridad: Bloqueo temporal por fuerza bruta',
        message: `Se bloqueó temporalmente el acceso durante 15 min tras 5 intentos fallidos sobre ${
          user ? user.email : 'un identificador institucional'
        } (IP ${meta.ipAddress}).`,
        severity: 'critical',
        createdAt: new Date().toISOString(),
        isRead: false,
        targetModule: 'auditoria',
      });
      state.authLockouts = accountLockout.snapshot();
      repo.save();
      res.setHeader('Retry-After', String(retryAfter));
      res.status(423).json({
        error: 'Cuenta bloqueada temporalmente por 15 minutos tras 5 intentos fallidos consecutivos.',
      });
      return;
    }
    state.authLockouts = accountLockout.snapshot();
    repo.save();
    res.status(401).json({ error: 'Credenciales institucionales inválidas o cuenta no habilitada.' });
    return;
  }

  // P3: Enforce real TOTP MFA second factor when enrolled and active on the account
  const mfaRecord = state.mfaSecrets?.[user.id];
  if (user.mfaEnabled && mfaRecord?.verified) {
    const { challengeToken, expiresAt } = mfaChallengeManager.issue(user.id, normIdentifier);
    repo.appendAudit({
      user,
      actionType: 'DESAFIO_MFA_EMITIDO',
      entityType: 'AuthSession',
      entityId: user.id,
      reason: 'Contraseña verificada; pendiente segundo factor TOTP (Ley 21.663)',
      ...meta,
    });
    res.json({
      mfaRequired: true,
      mfaChallengeToken: challengeToken,
      expiresAt,
      userEmail: user.email,
    });
    return;
  }

  accountLockout.clear([normIdentifier, user.email, user.id], meta.ipAddress);
  state.authLockouts = accountLockout.snapshot();
  user.lastLoginAt = new Date().toISOString();
  user.sessionVersion = user.sessionVersion ?? 1;
  repo.save();

  const { token, expiresAt } = sessionManager.issueSession(user, Date.now(), {
    userAgent: meta.userAgent,
  });
  repo.appendAudit({
    user,
    actionType: 'LOGIN_EXITOSO',
    entityType: 'AuthSession',
    entityId: user.id,
    reason: 'Inicio de sesión verificado con token Bearer firmado',
    ...meta,
  });

  res.json({
    token,
    expiresAt,
    user,
    roleDef: buildEffectiveRoleDefinition(user.roleCode, state.roleOverrides?.[user.roleCode]),
  });
});

const mfaVerifySchema = z.object({
  mfaChallengeToken: z.string().min(10).max(600),
  code: z.string().trim().min(6).max(20),
});

app.post('/api/auth/mfa/verify', authLimiter, (req, res) => {
  const parsed = mfaVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ingrese el código de verificación de 6 dígitos o código de respaldo.' });
    return;
  }
  const meta = getRequestMeta(req);
  const challenge = mfaChallengeManager.inspect(parsed.data.mfaChallengeToken);
  if (!challenge) {
    res.status(401).json({ error: 'El desafío MFA expiró o es inválido. Inicie sesión nuevamente.' });
    return;
  }

  const state = repo.getState();
  const user = state.users.find((u) => u.id === challenge.userId && u.isActive);
  const mfaRec = user ? state.mfaSecrets?.[user.id] : undefined;
  if (!user || !mfaRec?.verified) {
    res.status(401).json({ error: 'Cuenta no habilitada para verificación MFA.' });
    return;
  }

  const lockState = accountLockout.isLocked(user.id, Date.now(), meta.ipAddress);
  if (lockState.locked) {
    res.setHeader('Retry-After', String(lockState.retryAfterSeconds));
    res.status(423).json({ error: 'Cuenta bloqueada temporalmente por intentos fallidos consecutivos.' });
    return;
  }

  let plainMfaSecret = '';
  try {
    plainMfaSecret = decryptFieldValue(mfaRec.secret, resolveDataEncryptionKey());
  } catch {
    res.status(500).json({ error: 'No es posible descifrar la semilla MFA en el servidor.' });
    return;
  }
  let verified = verifyTotpCode(plainMfaSecret, parsed.data.code);
  let usedRecoveryCode = false;
  if (!verified && Array.isArray(mfaRec.recoveryCodeHashes) && mfaRec.recoveryCodeHashes.length > 0) {
    const recCheck = verifyAndConsumeRecoveryCode(parsed.data.code, mfaRec.recoveryCodeHashes);
    if (recCheck.matched) {
      verified = true;
      usedRecoveryCode = true;
      mfaRec.recoveryCodeHashes = recCheck.remainingHashes;
    }
  }

  if (!verified) {
    const failure = accountLockout.recordFailure(user.id, Date.now(), meta.ipAddress);
    accountLockout.recordFailure(challenge.identifier, Date.now(), meta.ipAddress);
    state.authLockouts = accountLockout.snapshot();
    repo.save();
    repo.appendAudit({
      user,
      actionType: failure.lockedNow ? 'BLOQUEO_TEMPORAL_CUENTA' : 'LOGIN_MFA_FALLIDO',
      entityType: 'AuthSession',
      entityId: user.id,
      reason: failure.lockedNow
        ? 'Bloqueo temporal tras múltiples códigos MFA inválidos'
        : 'Código TOTP o de respaldo inválido',
      ...meta,
    });
    if (failure.lockedNow) {
      mfaChallengeManager.consume(challenge.challengeId);
      res.setHeader('Retry-After', String(failure.retryAfterSeconds));
      res.status(423).json({
        error: 'Cuenta bloqueada temporalmente por 15 minutos tras múltiples códigos MFA inválidos.',
      });
      return;
    }
    res.status(401).json({ error: 'Código de verificación MFA inválido. Revise su aplicación autenticadora.' });
    return;
  }

  mfaChallengeManager.consume(challenge.challengeId);
  accountLockout.clear([challenge.identifier, user.email, user.id], meta.ipAddress);
  state.authLockouts = accountLockout.snapshot();
  user.lastLoginAt = new Date().toISOString();
  user.sessionVersion = user.sessionVersion ?? 1;
  repo.save();

  const { token, expiresAt } = sessionManager.issueSession(user, Date.now(), {
    userAgent: meta.userAgent,
  });
  repo.appendAudit({
    user,
    actionType: 'LOGIN_MFA_EXITOSO',
    entityType: 'AuthSession',
    entityId: user.id,
    reason: usedRecoveryCode
      ? 'Inicio de sesión verificado mediante código de respaldo MFA de un solo uso'
      : 'Inicio de sesión verificado con segundo factor TOTP (RFC 6238)',
    ...meta,
  });

  res.json({
    token,
    expiresAt,
    user,
    roleDef: buildEffectiveRoleDefinition(user.roleCode, state.roleOverrides?.[user.roleCode]),
  });
});

function resolveUserFromSsoClaims(claims: SsoSessionClaims): UserAccount {
  const state = repo.getState();
  const defaultInstId = state.institutions[0]?.id || 'inst-curepto';
  const existing =
    repo.getUserById(claims.uid) ||
    (claims.correo
      ? state.users.find((u) => u.email.trim().toLowerCase() === claims.correo.trim().toLowerCase())
      : undefined);

  if (existing) {
    return {
      ...existing,
      fullName: `${claims.nombres} ${claims.apellidos}`.trim() || existing.fullName,
      roleCode: claims.roleCode,
      isActive: true,
    };
  }
  return buildSsoUserAccount(claims, defaultInstId);
}

// Endpoint receptor SSO (APLoginTotal -> /api/auth/sso?token=<JWT>)
app.get('/api/auth/sso', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  if (!ssoConfig) {
    res.status(503).json({
      error: 'La integración SSO (APLoginTotal) no está configurada en este entorno.',
      code: 'SSO_NOT_CONFIGURED',
    });
    return;
  }

  const rawToken = typeof req.query.token === 'string' ? req.query.token : '';
  const verification = verifyIncomingSsoJwt(rawToken, ssoConfig);
  if (!verification.ok) {
    console.warn(`[PSCV SSO] Token rechazado: ${verification.reason}`);
    res.redirect(302, buildPortalErrorUrl(ssoConfig.portalUrl, 'sso_invalido'));
    return;
  }

  const { payload } = verification;
  if (!ssoReplayGuard.consume(payload.jti, payload.exp)) {
    console.warn(`[PSCV SSO] Intento de reutilización (replay) de jti=${payload.jti}`);
    res.redirect(302, buildPortalErrorUrl(ssoConfig.portalUrl, 'sso_invalido'));
    return;
  }

  const state = repo.getState();
  const existingUser = payload.correo
    ? state.users.find((u) => u.email.trim().toLowerCase() === payload.correo.trim().toLowerCase())
    : undefined;
  const uid = existingUser?.id || computeSsoUserId(payload.rut);
  const roleCode = mapSsoRoleToPscvRole(payload.rol);
  const nowSec = Math.floor(Date.now() / 1000);

  const sessionClaims: SsoSessionClaims = {
    sid: crypto.randomUUID(),
    uid,
    rut: payload.rut,
    nombres: payload.nombres,
    apellidos: payload.apellidos,
    correo: payload.correo,
    rol: payload.rol,
    roleCode,
    servicios: payload.servicios,
    servicio_titular: payload.servicio_titular,
    datos_contractuales: payload.datos_contractuales,
    iat: nowSec,
    exp: nowSec + SSO_SESSION_TTL_SECONDS,
  };

  const sessionJwt = signLocalSessionJwt(sessionClaims, ssoConfig);
  setSsoSessionCookie(res, sessionJwt, ssoConfig, {
    crossSiteIframe: isCrossSiteIframeRequest(req),
  });

  const resolvedUser = resolveUserFromSsoClaims(sessionClaims);
  repo.appendAudit({
    user: resolvedUser,
    actionType: 'LOGIN_SESION',
    entityType: 'AuthSession',
    entityId: resolvedUser.id,
    reason: ssoDevSimulator
      ? `Inicio de sesión SSO simulado (APLoginTotal · rol=${payload.rol} -> ${roleCode}, jti=${payload.jti})`
      : `Inicio de sesión SSO vía APLoginTotal (rol=${payload.rol} -> ${roleCode}, jti=${payload.jti})`,
    ...getRequestMeta(req),
  });

  // Limpia el token de la URL redirigiendo a la raíz de la aplicación
  res.redirect(302, '/');
});

app.post('/api/auth/logout', (req, res) => {
  const ssoClaims = ssoConfig ? verifyLocalSessionJwt(getSsoSessionCookie(req), ssoConfig) : null;
  const bearerToken = extractBearerToken(req);
  const verifiedBearer = sessionManager.verifyToken(bearerToken, (uid) => repo.getUserById(uid));

  const auditUser = ssoClaims
    ? resolveUserFromSsoClaims(ssoClaims)
    : verifiedBearer?.user || null;

  if (auditUser) {
    repo.appendAudit({
      user: auditUser,
      actionType: 'LOGOUT_SESION',
      entityType: 'AuthSession',
      entityId: auditUser.id,
      reason: ssoClaims
        ? 'Cierre de sesión SSO explícito con limpieza de cookie HttpOnly'
        : 'Cierre de sesión explícito con revocación de token en servidor',
      ...getRequestMeta(req),
    });
  }

  sessionManager.revokeToken(bearerToken);
  if (ssoConfig) {
    clearSsoSessionCookie(res, ssoConfig, {
      crossSiteIframe: isCrossSiteIframeRequest(req),
    });
  }

  const effectiveRedirectUrl = ssoConfig && !ssoDevSimulator ? ssoConfig.portalUrl : null;
  const acceptsHtml = (req.header('accept') || '').includes('text/html');
  if (effectiveRedirectUrl && acceptsHtml && !req.is('application/json')) {
    res.redirect(302, effectiveRedirectUrl);
    return;
  }
  res.json({ ok: true, redirectUrl: effectiveRedirectUrl });
});

// Middleware: Enforce signed HttpOnly SSO session cookie OR cryptographic Bearer session on every remaining /api/* route
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const meta = getRequestMeta(req);
  const ssoCookie = ssoConfig ? getSsoSessionCookie(req) : null;
  const ssoClaims = ssoConfig ? verifyLocalSessionJwt(ssoCookie, ssoConfig) : null;

  if (ssoClaims) {
    const activeUser = resolveUserFromSsoClaims(ssoClaims);
    const effectiveRoles = mergeRolesCatalog(repo.getState().roleOverrides);
    const roleDef = effectiveRoles[activeUser.roleCode as RoleCode] || effectiveRoles.CONSULTA_AUTORIZADA;
    (req as unknown as AuthedRequest).activeUser = activeUser;
    (req as unknown as AuthedRequest).roleDef = roleDef;
    (req as unknown as AuthedRequest).sessionId = ssoClaims.sid;
    (req as unknown as AuthedRequest).sessionExpiresAt = new Date(ssoClaims.exp * 1000).toISOString();
    (req as unknown as AuthedRequest).ssoSession = ssoClaims;
    (req as unknown as AuthedRequest).reqMeta = meta;
    next();
    return;
  }

  const token = extractBearerToken(req);
  const verified = sessionManager.verifyToken(token, (uid) => repo.getUserById(uid), Date.now(), {
    userAgent: meta.userAgent,
  });
  if (!verified) {
    res.status(401).json({
      error: 'Autenticación requerida o sesión expirada. Inicie sesión nuevamente.',
      code: 'AUTH_REQUIRED',
      ...(ssoConfig && !ssoDevSimulator ? { portalUrl: ssoConfig.portalUrl } : {}),
    });
    return;
  }
  const effectiveRoles = mergeRolesCatalog(repo.getState().roleOverrides);
  const roleDef = effectiveRoles[verified.user.roleCode as RoleCode] || effectiveRoles.CONSULTA_AUTORIZADA;
  (req as unknown as AuthedRequest).activeUser = verified.user;
  (req as unknown as AuthedRequest).roleDef = roleDef;
  (req as unknown as AuthedRequest).sessionId = verified.sid;
  (req as unknown as AuthedRequest).sessionExpiresAt = verified.expiresAt;
  (req as unknown as AuthedRequest).reqMeta = meta;
  next();
}, generalApiLimiter);

app.get('/api/auth/me', (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const mfaRec = repo.getState().mfaSecrets?.[authed.activeUser.id];
  res.json({
    user: authed.activeUser,
    roleDef: authed.roleDef,
    expiresAt: authed.sessionExpiresAt,
    mfaEnrolled: Boolean(mfaRec?.verified),
    sso: authed.ssoSession
      ? {
          rut: authed.ssoSession.rut,
          nombres: authed.ssoSession.nombres,
          apellidos: authed.ssoSession.apellidos,
          correo: authed.ssoSession.correo,
          rol: authed.ssoSession.rol,
          servicios: authed.ssoSession.servicios,
          servicio_titular: authed.ssoSession.servicio_titular,
          datos_contractuales: authed.ssoSession.datos_contractuales,
          portalUrl: ssoDevSimulator ? undefined : ssoConfig?.portalUrl,
          simulated: ssoDevSimulator,
        }
      : null,
  });
});

app.get('/api/auth/mfa/status', (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const mfaRec = repo.getState().mfaSecrets?.[authed.activeUser.id];
  res.json({
    mfaEnabled: authed.activeUser.mfaEnabled,
    enrolled: Boolean(mfaRec?.verified),
    verifiedAt: mfaRec?.enabledAt ?? null,
    remainingRecoveryCodes: mfaRec?.recoveryCodeHashes?.length ?? 0,
    serverTimeUtc: new Date().toISOString(),
  });
});

app.post('/api/auth/mfa/setup', (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const state = repo.getState();
  state.mfaSecrets = state.mfaSecrets || {};
  const secret = generateTotpSecret();
  state.mfaSecrets[authed.activeUser.id] = {
    secret: encryptFieldValue(secret, resolveDataEncryptionKey()),
    verified: false,
    enabledAt: null,
    recoveryCodeHashes: [],
  };
  repo.save();
  const issuer = 'PSCV Hospital de Curepto';
  const otpAuthUri = buildOtpAuthUri({
    issuer,
    accountName: authed.activeUser.email,
    secret,
  });
  repo.appendAudit({
    user: authed.activeUser,
    actionType: 'INICIO_ENROLAMIENTO_MFA',
    entityType: 'UserAccount',
    entityId: authed.activeUser.id,
    reason: 'Generación de semilla TOTP para activación de segundo factor',
    ...authed.reqMeta,
  });
  res.json({
    secretBase32: secret,
    otpAuthUri,
    issuer,
    accountName: authed.activeUser.email,
    serverTimeUtc: new Date().toISOString(),
  });
});

const mfaConfirmSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/),
});

app.post('/api/auth/mfa/confirm', (req, res) => {
  const parsed = mfaConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ingrese un código numérico de 6 dígitos generado por su app autenticadora.' });
    return;
  }
  const authed = req as unknown as AuthedRequest;
  const state = repo.getState();
  const rec = state.mfaSecrets?.[authed.activeUser.id];
  if (!rec) {
    res.status(400).json({ error: 'No existe un enrolamiento MFA pendiente. Inicie la configuración primero.' });
    return;
  }
  let plainSecret = '';
  try {
    plainSecret = decryptFieldValue(rec.secret, resolveDataEncryptionKey());
  } catch {
    res.status(500).json({ error: 'Error al descifrar semilla MFA en el servidor.' });
    return;
  }
  if (!verifyTotpCode(plainSecret, parsed.data.code)) {
    res.status(401).json({ error: 'El código ingresado no coincide. Verifique la hora de su dispositivo e intente nuevamente.' });
    return;
  }
  const recoveryCodes = generateRecoveryCodes(6);
  rec.secret = encryptFieldValue(plainSecret, resolveDataEncryptionKey());
  rec.verified = true;
  rec.enabledAt = new Date().toISOString();
  rec.recoveryCodeHashes = recoveryCodes.map(hashRecoveryCode);
  authed.activeUser.mfaEnabled = true;
  repo.save();
  repo.appendAudit({
    user: authed.activeUser,
    actionType: 'ACTIVACION_MFA_TOTP',
    entityType: 'UserAccount',
    entityId: authed.activeUser.id,
    reason: 'Activación verificada de autenticación multifactor TOTP (RFC 6238)',
    ...authed.reqMeta,
  });
  res.json({ ok: true, mfaEnabled: true, recoveryCodes, enabledAt: rec.enabledAt });
});

const mfaDisableSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  code: z.string().trim().min(6).max(20).optional(),
});

app.post('/api/auth/mfa/disable', (req, res) => {
  const parsed = mfaDisableSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ingrese su contraseña actual y código MFA para desactivar el segundo factor.' });
    return;
  }
  const authed = req as unknown as AuthedRequest;
  const state = repo.getState();
  const envAdminPass = getEnvAdminPasscode();
  const pwdOk =
    authed.activeUser.roleCode === 'ADMIN_INSTITUCIONAL' && envAdminPass
      ? constantTimeMatchSecret(parsed.data.currentPassword, envAdminPass)
      : verifyPassword(parsed.data.currentPassword, state.authCredentials?.[authed.activeUser.id]);
  if (!pwdOk) {
    res.status(401).json({ error: 'La contraseña actual no es correcta.' });
    return;
  }
  const existingMfa = state.mfaSecrets?.[authed.activeUser.id];
  if (existingMfa?.verified) {
    let plainSecret = '';
    try {
      plainSecret = decryptFieldValue(existingMfa.secret, resolveDataEncryptionKey());
    } catch {
      res.status(500).json({ error: 'Error al validar semilla MFA cifrada en servidor.' });
      return;
    }
    const code = parsed.data.code?.trim() || '';
    const totpOk = code ? verifyTotpCode(plainSecret, code) : false;
    const recOk =
      !totpOk && code && Array.isArray(existingMfa.recoveryCodeHashes)
        ? verifyAndConsumeRecoveryCode(code, existingMfa.recoveryCodeHashes).matched
        : false;
    if (!totpOk && !recOk) {
      res.status(401).json({ error: 'Código TOTP o de respaldo inválido para desactivar el segundo factor.' });
      return;
    }
  }
  if (state.mfaSecrets) {
    delete state.mfaSecrets[authed.activeUser.id];
  }
  authed.activeUser.mfaEnabled = false;
  repo.save();
  repo.appendAudit({
    user: authed.activeUser,
    actionType: 'DESACTIVACION_MFA_TOTP',
    entityType: 'UserAccount',
    entityId: authed.activeUser.id,
    reason: 'Desactivación voluntaria de segundo factor TOTP verificada con contraseña y segundo factor',
    ...authed.reqMeta,
  });
  res.json({ ok: true, mfaEnabled: false });
});

const changeOwnPasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

app.post('/api/auth/change-password', (req, res) => {
  const parsed = changeOwnPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'La nueva contraseña debe tener entre 8 y 128 caracteres.' });
    return;
  }
  const policyCheck = validatePasswordPolicy(parsed.data.newPassword);
  if (!policyCheck.ok) {
    res.status(400).json({ error: policyCheck.error });
    return;
  }
  const authed = req as unknown as AuthedRequest;
  const envAdminPass = getEnvAdminPasscode();
  if (authed.activeUser.roleCode === 'ADMIN_INSTITUCIONAL' && envAdminPass) {
    res.status(400).json({
      error: 'La contraseña maestra de Administrador está gestionada por variable de entorno ADMIN_PASSCODE.',
    });
    return;
  }

  const state = repo.getState();
  const currentHash = state.authCredentials?.[authed.activeUser.id];
  if (!verifyPassword(parsed.data.currentPassword, currentHash)) {
    res.status(401).json({ error: 'La contraseña actual no es correcta.' });
    return;
  }

  state.authCredentials = state.authCredentials || {};
  state.authCredentials[authed.activeUser.id] = hashPassword(parsed.data.newPassword);
  authed.activeUser.sessionVersion = (authed.activeUser.sessionVersion ?? 1) + 1;
  sessionManager.revokeAllForUser(authed.activeUser.id);
  const { token, expiresAt } = sessionManager.issueSession(authed.activeUser, Date.now(), {
    userAgent: authed.reqMeta.userAgent,
  });
  repo.save();

  repo.appendAudit({
    user: authed.activeUser,
    actionType: 'CAMBIO_CLAVE_PROPIA',
    entityType: 'UserAccount',
    entityId: authed.activeUser.id,
    reason: 'Actualización de contraseña personal y rotación de sesiones activas',
    ...authed.reqMeta,
  });

  res.json({ ok: true, token, expiresAt });
});

function requirePerm(
  predicate: (r: RoleDefinition) => boolean,
  message = 'Su perfil no cuenta con permisos para realizar esta operación.'
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const authed = req as unknown as AuthedRequest;
    if (!predicate(authed.roleDef)) {
      res.status(403).json({ error: message, role: authed.activeUser.roleCode });
      return;
    }
    next();
  };
}

function assertPatientAccess(
  authed: AuthedRequest,
  patient: Patient | undefined,
  res: Response
): patient is Patient {
  if (!patient) {
    res.status(404).json({ error: 'Paciente no encontrado.' });
    return false;
  }
  if (!canAccessPatient(authed.activeUser, patient)) {
    res.status(403).json({
      error: 'Acceso denegado: el paciente pertenece a otro establecimiento o sector territorial.',
    });
    return false;
  }
  return true;
}

function assertPatientNotProcessingBlocked(
  patient: Patient,
  res: Response,
  operationLabel = 'modificación o exportación clínica'
): boolean {
  if (patient.processingBlocked) {
    res.status(423).json({
      error: `Registro bloqueado temporalmente por derecho ARCOP (Ley N° 21.719): no se permite ${operationLabel} mientras exista una solicitud de Oposición o Rectificación en trámite.`,
      code: 'ARCOP_PROCESSING_BLOCKED',
      arcopRequestId: patient.processingBlockArcopId ?? null,
    });
    return false;
  }
  return true;
}

const workspaceAuditCooldown = new Map<string, number>();

const WORKSPACE_REMP_CAPTURED_KEYS = new Set([
  'riesgo cardiovascular',
  'pauta de deteccion de enfermedad renal cronica',
  'enfermedad renal cronica - pauta de deteccion',
  'pauta de deteccion',
  'presion arterial sistolica',
  'presion arterial diastolica',
  'imc',
  'estado nutricional',
  'circunferencia de cintura (cms)',
  'resultado-hemoglobina-glicosilada',
  'hba1c',
  'colesterol ldl (mg/dl)',
  'ldl',
  'velocidad de filtracion glomerular (vfg)',
  'vfg',
  'fecha ultimo rac',
  'fecha control',
  'diabetes',
  'hipertension',
  'dislipidemia',
  'tabaquismo',
  'sedentarismo',
  'antecedentes de infarto (iam)',
  'accidente cerebro vascular isquemico',
  'accidente cerebro vascular hemorragico',
  'enfermedad arterial periferica (pulsos)',
  'insuficiencia cardiaca',
  'nefropatia',
  'retinopatia diabetica',
  'paciente amputado pie diabetico',
  'ayuda tecnica de descarga',
  'con ayuda tecnica de descarga',
  'descarga',
  'hipoglicemia (3 episodios en 1 ano)',
  'estatina',
  'insulina',
  'hipoglicemiantes orales',
  'otros antihipertensivos',
  'acido acetilsalicilico',
  'enalapril, losartan',
  'usando protocolo hearts.',
  'usando protocolo hearts',
  'vigencia fondo de ojo',
  'ecgestado',
  'fecha ultimo electrocardiograma',
  'fecha ultimo holter',
  'podologa',
  'estimacion del riesgo de ulceracion del pie en personas con diabetes',
  // Manual REM-P 2026 v1.1: Equidad, CIE-10, FONASA y Tipo de atención
  'poblacion migrante',
  'migrante',
  'el usuario se considera perteneciente a algun pueblo indigena u originario',
  'pueblo indigena',
  'pueblos originarios',
  'diagnostico 1 (cie10)',
  'diagnostico 2 (cie10)',
  'diagnostico 3 (cie10)',
  'clasificacion beneficiario fonasa',
  'prevision',
  'tipo de atencion',
]);

function normalizeCapturedKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const WORKSPACE_REMP_CAPTURED_SUBSTRINGS = [
  'pauta de deteccion',
  'hemoglobina',
  'colesterol ldl',
  'filtracion glomerular',
  'usando protocolo hearts',
  'riesgo de ulceracion del pie',
  'ayuda tecnica de descarga',
  'pueblo indigena',
  'pueblos originarios',
  'poblacion migrante',
  'diagnostico 1 (cie10)',
  'diagnostico 2 (cie10)',
  'diagnostico 3 (cie10)',
  'beneficiario fonasa',
  'ultimo holter',
];

function isRempCapturedKey(rawKey: string): boolean {
  const norm = normalizeCapturedKey(rawKey);
  if (WORKSPACE_REMP_CAPTURED_KEYS.has(norm)) return true;
  return WORKSPACE_REMP_CAPTURED_SUBSTRINGS.some((sub) => norm.includes(sub));
}

function projectPatientForWorkspace(p: Patient): Patient {
  let slimCaptured: Patient['capturedColumns'] = undefined;
  if (p.capturedColumns) {
    const kept: NonNullable<Patient['capturedColumns']> = {};
    let hasAny = false;
    for (const [k, meta] of Object.entries(p.capturedColumns)) {
      if (
        meta &&
        meta.value !== null &&
        meta.value !== undefined &&
        String(meta.value).trim() !== '' &&
        isRempCapturedKey(k)
      ) {
        kept[k] = { value: meta.value, sourceFile: '', updatedAt: '' };
        hasAny = true;
      }
    }
    if (hasAny) slimCaptured = kept;
  }
  // Preserve lightweight encounter summaries (strip bulky rawPayload) so client-side
  // REM-P4 (Filas 65–67, 86) and REM-A match server Excel exports 100%.
  const slimEncounters = (p.encounters || []).map(({ rawPayload: _omit, ...summary }) => summary);
  return {
    ...p,
    encounters: slimEncounters,
    capturedColumns: slimCaptured,
  };
}

function sendJson(req: Request, res: Response, payload: unknown): void {
  const jsonStr = JSON.stringify(payload);
  const acceptEncoding = String(req.header('accept-encoding') || '');
  if (jsonStr.length >= 4096 && acceptEncoding.includes('gzip')) {
    zlib.gzip(Buffer.from(jsonStr, 'utf-8'), (err, compressed) => {
      if (err) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.send(jsonStr);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.removeHeader('Content-Length');
      res.send(compressed);
    });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.send(jsonStr);
}

app.get('/api/bootstrap', (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const state = repo.getState();
  const isNetworkScoped = hasNetworkScope(authed.activeUser);
  const canSeeUsers =
    authed.roleDef.canManageUsers || authed.roleDef.canEditClinical || authed.roleDef.canManageAppointments;
  // P3: Restrict ARCOP requests, security incidents, RAT, and DPIA strictly to governance roles (not general clinicians)
  const canSeeGovernanceItems =
    authed.roleDef.canViewAudit || authed.roleDef.canManageUsers || authed.roleDef.canManageRules;

  const scopedInstitutions = isNetworkScoped
    ? state.institutions
    : state.institutions.filter((i) => i.id === authed.activeUser.institutionId);
  const scopedSectors = state.sectors.filter(
    (s) => canAccessInstitution(authed.activeUser, s.institutionId) && canAccessSector(authed.activeUser, s.id)
  );
  const scopedCohorts = isNetworkScoped
    ? state.cohorts
    : state.cohorts.filter((c) => canAccessInstitution(authed.activeUser, c.institutionId));
  const scopedRemSnapshots = isNetworkScoped
    ? state.remSnapshots
    : state.remSnapshots.filter((r) => canAccessInstitution(authed.activeUser, r.institutionId));
  const accessiblePatientIds =
    isNetworkScoped && !authed.activeUser.sectorId
      ? null
      : new Set(
          state.patients.filter((p) => canAccessPatient(authed.activeUser, p)).map((p) => p.id)
        );
  const canSeeDataQuality = authed.roleDef.canViewClinicalDetail;
  const scopedDataQualityIssues = !canSeeDataQuality
    ? []
    : accessiblePatientIds
    ? state.dataQualityIssues.filter((d) => !d.patientId || accessiblePatientIds.has(d.patientId))
    : state.dataQualityIssues;
  const scopedUsers = canSeeUsers
    ? state.users.filter((u) => canAccessInstitution(authed.activeUser, u.institutionId))
    : [authed.activeUser];
  const scopedArcop = canSeeGovernanceItems
    ? state.arcopRequests.filter((a) => canAccessInstitution(authed.activeUser, a.institutionId || 'inst-curepto'))
    : [];
  const scopedIncidents = canSeeGovernanceItems
    ? state.securityIncidents.filter((inc) =>
        canAccessInstitution(authed.activeUser, inc.institutionId || 'inst-curepto')
      )
    : [];
  const scopedRat = canSeeGovernanceItems
    ? (state.ratRecords || []).filter((r) => canAccessInstitution(authed.activeUser, r.institutionId))
    : [];
  const scopedDpia = canSeeGovernanceItems
    ? (state.dpiaAssessments || []).filter((d) => canAccessInstitution(authed.activeUser, d.institutionId))
    : [];
  const scopedNotifications = state.notifications.filter((n) => {
    if (canSeeGovernanceItems) return true;
    return !n.id.startsWith('sec-') && !n.id.startsWith('notif-audit-') && n.targetModule !== 'auditoria';
  });
  const canSeeImportJobs =
    authed.roleDef.canImportData || authed.roleDef.canViewAudit || authed.roleDef.canManageUsers;
  const scopedImportJobs = canSeeImportJobs
    ? state.importJobs.filter((j) =>
        isNetworkScoped ? true : canAccessInstitution(authed.activeUser, j.institutionId)
      )
    : [];
  const effectivePrivacyPolicy = deploymentConfig.offlineIntranetMode
    ? { ...state.privacyPolicy, allowExternalAi: false }
    : state.privacyPolicy;

  sendJson(req, res, {
    demoMode: state.demoMode,
    lastUpdatedAt: state.lastUpdatedAt,
    defaultCutDate: getCurrentChileIsoDate(),
    activeUser: authed.activeUser,
    roleDef: authed.roleDef,
    rolesCatalog: mergeRolesCatalog(state.roleOverrides),
    institutions: scopedInstitutions,
    sectors: scopedSectors,
    users: scopedUsers,
    clinicalRules: state.clinicalRules,
    normativeDocuments: state.normativeDocuments,
    institutionalTargets: state.institutionalTargets,
    cohorts: scopedCohorts,
    remSnapshots: scopedRemSnapshots,
    notifications: scopedNotifications,
    dataQualityIssues: scopedDataQualityIssues,
    importJobs: scopedImportJobs,
    privacyPolicy: effectivePrivacyPolicy,
    arcopRequests: scopedArcop,
    securityIncidents: scopedIncidents,
    ratRecords: scopedRat,
    dpiaAssessments: scopedDpia,
    mfaEnrolled: Boolean(state.mfaSecrets?.[authed.activeUser.id]?.verified),
    securityPosture: getSecurityPostureSummary(),
    auditSummary: {
      totalEntries: repo.getAuditTotalCount(),
      retentionYears: state.privacyPolicy.retentionYears,
    },
  });
});

app.get('/api/workspace', (req, res) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const scope = validateWorkspaceScope(
      authed.activeUser,
      typeof req.query.institutionId === 'string' ? req.query.institutionId : undefined,
      typeof req.query.sectorId === 'string' ? req.query.sectorId : undefined
    );
    if (!scope.ok) {
      res.status(403).json({ error: scope.error });
      return;
    }
    const { institutionId, sectorId } = scope;
    const cutDate = String(req.query.cutDate || getCurrentChileIsoDate());

    const snapshot = repo.getWorkspaceSnapshotAtCutDate(institutionId, sectorId, cutDate);
    const scopedPatients = snapshot.patients.filter((p) => canAccessPatient(authed.activeUser, p));
    const scopedPatientIdSet = new Set(scopedPatients.map((p) => p.id));

    // P2: Audit bulk nominal workspace access (deduplicated per 30s window to avoid React Query noise)
    const auditKey = `${authed.activeUser.id}:${institutionId}:${sectorId}:${cutDate}`;
    const now = Date.now();
    const lastLogged = workspaceAuditCooldown.get(auditKey) ?? 0;
    if (now - lastLogged > 30_000) {
      workspaceAuditCooldown.set(auditKey, now);
      try {
        repo.appendAudit({
          user: authed.activeUser,
          actionType: 'CONSULTA_NOMINA_WORKSPACE',
          entityType: 'Workspace',
          entityId: `${institutionId}/${sectorId}`,
          newState: { cutDate, patientCount: scopedPatients.length },
          reason: authed.roleDef.canViewClinicalDetail
            ? 'Consulta de nómina poblacional PSCV'
            : 'Consulta administrativa de agenda (detalle clínico restringido)',
          ...authed.reqMeta,
        });
      } catch (auditErr) {
        console.error('Audit append failed:', auditErr);
      }
    }

    // P3: Strict Ley 20.584 / DS 41 allowlist projection for SOME (strips diagnoses, CV risk, renal, GES, ECICEP, and clinical needs)
    const canView = authed.roleDef.canViewClinicalDetail;
    const patients = canView
      ? scopedPatients.map(projectPatientForWorkspace)
      : scopedPatients.map(projectPatientForSome);

    sendJson(req, res, {
      patients,
      clinicalNeeds: canView
        ? snapshot.clinicalNeeds.filter((n) => scopedPatientIdSet.has(n.patientId))
        : [],
      appointments: snapshot.appointments.filter((a) => scopedPatientIdSet.has(a.patientId)),
      rescues: snapshot.rescues.filter((r) => scopedPatientIdSet.has(r.patientId)),
      cutDate,
    });
  } catch (err: unknown) {
    console.error('CRITICAL ERROR in GET /api/workspace:', err);
    res.status(500).json({ error: 'Error interno al cargar espacio de trabajo clínico.' });
  }
});

app.get('/api/patients/:id', (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const state = repo.getState();
  const patient = state.patients.find((p) => p.id === req.params.id);
  if (!assertPatientAccess(authed, patient, res)) return;

  // Record access in immutable audit log with IP and User-Agent
  repo.appendAudit({
    user: authed.activeUser,
    actionType: 'ACCESO_FICHA',
    entityType: 'Patient',
    entityId: patient.id,
    reason: authed.roleDef.canViewClinicalDetail
      ? 'Consulta de ficha clínica complementaria'
      : 'Consulta administrativa de datos de citación (detalle clínico restringido)',
    ...authed.reqMeta,
  });

  const canView = authed.roleDef.canViewClinicalDetail;
  const responsePatient: Patient = canView ? patient : projectPatientForSome(patient);

  sendJson(req, res, {
    patient: responsePatient,
    clinicalDetailRestricted: !canView,
    needs: canView ? state.clinicalNeeds.filter((n) => n.patientId === patient.id) : [],
    appointments: state.appointments.filter((a) => a.patientId === patient.id),
    rescues: state.rescues.filter((r) => r.patientId === patient.id),
  });
});

const vitalSchema = z.object({
  pas: z.number().min(60).max(260).nullable(),
  pad: z.number().min(35).max(160).nullable(),
  method: z.enum(['Estándar consulta', 'Seriada', 'Domiciliaria', 'MAPA']),
  weightKg: z.number().min(25).max(250).nullable(),
  heightCm: z.number().min(100).max(220).nullable(),
  waistCm: z.number().min(45).max(180).nullable(),
  measuredAt: z.string().min(8),
});

app.post(
  '/api/patients/:id/vitals',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = vitalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de signos vitales inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'el registro de signos vitales')) return;

    const d = parsed.data;
    const bmi =
      d.weightKg && d.heightCm ? Math.round((d.weightKg / (d.heightCm / 100) ** 2) * 10) / 10 : null;

    patient.vitals.push({
      id: `vit-${crypto.randomUUID().slice(0, 8)}`,
      measuredAt: d.measuredAt.includes('T') ? d.measuredAt : `${d.measuredAt}T10:00:00Z`,
      pas: d.pas,
      pad: d.pad,
      method: d.method,
      weightKg: d.weightKg,
      heightCm: d.heightCm,
      bmi,
      waistCm: d.waistCm,
      source: `Registro profesional (${authed.activeUser.fullName})`,
    });
    patient.lastContactAt = new Date().toISOString();
    patient.daysSinceLastControl = 0;
    patient.isMissedFollowUp = false;

    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'REGISTRO_SIGNOS_VITALES',
      entityType: 'Patient',
      entityId: patient.id,
      newState: { pas: d.pas, pad: d.pad, method: d.method },
      reason: 'Registro clínico longitudinal en ficha del paciente',
      ...authed.reqMeta,
    });

    res.json({ patient });
  }
);

const labSchema = z.object({
  analyte: z.enum([
    'HbA1c',
    'Glicemia',
    'LDL',
    'ColesterolTotal',
    'HDL',
    'Trigliceridos',
    'Creatinina',
    'VFGe',
    'RAC',
    'Potasio',
    'Albumina',
    'GlicemiaPostprandial',
  ]),
  valueNumeric: z.number().min(0).max(5000),
  unit: z.string().min(1).max(30),
  sampledAt: z.string().min(8),
  sourceLab: z.string().min(2).max(100).default('Laboratorio Hospital de Curepto'),
});

app.post(
  '/api/patients/:id/labs',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = labSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de examen inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'el registro de exámenes')) return;

    const d = parsed.data;
    const validity = computeExamValidity(d.sampledAt, state.defaultCutDate, 12);
    const clinicalStatus = evaluateLabClinicalStatus(d.analyte, d.valueNumeric, patient);

    patient.labs.push({
      id: `lab-${crypto.randomUUID().slice(0, 8)}`,
      analyte: d.analyte,
      valueNumeric: d.valueNumeric,
      unit: d.unit,
      sampledAt: d.sampledAt,
      operationalStatus: 'Resultado disponible',
      validityStatus: validity,
      clinicalStatus,
      sourceLab: d.sourceLab,
    });

    if (
      d.analyte === 'Creatinina' &&
      !patient.labs.some((l) => l.analyte === 'VFGe' && l.sampledAt.slice(0, 10) === d.sampledAt.slice(0, 10))
    ) {
      const derivedVfge = computeCkdEpi2021(d.valueNumeric, patient.age, patient.sex);
      if (derivedVfge !== null) {
        patient.labs.push({
          id: `lab-${crypto.randomUUID().slice(0, 8)}`,
          analyte: 'VFGe',
          valueNumeric: derivedVfge,
          unit: 'mL/min/1.73m²',
          sampledAt: d.sampledAt,
          operationalStatus: 'Resultado disponible',
          validityStatus: validity,
          clinicalStatus: evaluateLabClinicalStatus('VFGe', derivedVfge, patient),
          sourceLab: 'Cálculo automático CKD-EPI 2021',
        });
      }
    }

    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'REGISTRO_EXAMEN',
      entityType: 'LaboratoryResult',
      entityId: patient.id,
      newState: d,
      reason: 'Ingreso longitudinal de resultado de laboratorio',
      ...authed.reqMeta,
    });

    res.json({ patient });
  }
);

const footLesionSchema = z.object({
  id: z.string().min(1),
  foot: z.enum(['left', 'right']),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  zone: z.string().min(1).max(80),
  findingType: z.enum(['Úlcera activa', 'Hiperqueratosis', 'Deformidad', 'Alteración sensibilidad', 'Cicatriz']),
  notes: z.string().max(300).default(''),
});

const footSchema = z.object({
  assessedAt: z.string().min(8).optional(),
  ulcerHistory: z.boolean().default(false),
  amputationHistory: z.boolean().default(false),
  monofilamentLeft: z.enum(['Normal', 'Disminuido', 'Ausente', 'No evaluado']).default('Normal'),
  monofilamentRight: z.enum(['Normal', 'Disminuido', 'Ausente', 'No evaluado']).default('Normal'),
  pulsesStatus: z.enum(['Presentes bilaterales', 'Disminuidos', 'Ausentes', 'No evaluado']).default('Presentes bilaterales'),
  deformities: z.string().max(200).default('Sin deformidades'),
  skinStatus: z.enum(['Íntegra', 'Xerosis/Fisuras', 'Micosis', 'Lesión activa']).default('Íntegra'),
  riskCategory: z.enum(['Bajo', 'Moderado', 'Alto', 'Máximo / Pie ulcerado', 'No evaluado']).default('Bajo'),
  lesions: z.array(footLesionSchema).default([]),
  podologyDate: z.string().nullable().optional(),
  nextDueAt: z.string().nullable().optional(),
});

app.post(
  '/api/patients/:id/foot',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = footSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de evaluación de pie inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la evaluación de pie diabético')) return;
    const d = parsed.data;
    patient.foot = {
      id: `foot-${patient.id}`,
      assessedAt: d.assessedAt || state.defaultCutDate,
      ulcerHistory: d.ulcerHistory,
      amputationHistory: d.amputationHistory,
      monofilamentLeft: d.monofilamentLeft,
      monofilamentRight: d.monofilamentRight,
      pulsesStatus: d.pulsesStatus,
      deformities: d.deformities,
      skinStatus: d.skinStatus,
      riskCategory: d.riskCategory,
      lesions: d.lesions,
      podologyDate: d.podologyDate ?? state.defaultCutDate,
      nextDueAt: d.nextDueAt ?? '2027-06-01',
    };

    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'EVALUACION_PIE_DIABETICO',
      entityType: 'FootAssessment',
      entityId: patient.id,
      newState: { riskCategory: patient.foot.riskCategory, lesionsCount: patient.foot.lesions.length },
      reason: 'Registro estructurado de evaluación de pie diabético',
      ...authed.reqMeta,
    });

    res.json({ patient });
  }
);

const retinalSchema = z.object({
  status: z.enum([
    'Pendiente de indicación',
    'Solicitado',
    'Programado',
    'Realizado',
    'Resultado pendiente',
    'Resultado informado',
    'No evaluable',
    'Derivado',
    'Seguimiento completado',
  ]),
  examType: z.enum(['Retinografía digital', 'Fondo de ojo oftalmológico', 'Pendiente']).default('Retinografía digital'),
  examDate: z.string().nullable().optional(),
  result: z.string().max(300).default('Pendiente'),
  retinopathyGrade: z.string().max(120).default('Pendiente'),
  provider: z.string().max(150).default('UAPO Servicio de Salud Maule'),
  nextDueAt: z.string().nullable().optional(),
  gesStatus: z.enum(['Vigente', 'En plazo', 'Próxima a vencer', 'Vencida', 'No aplica']).default('En plazo'),
});

app.post(
  '/api/patients/:id/retinal',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = retinalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de tamizaje retinal inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la actualización de tamizaje retinal')) return;
    const d = parsed.data;
    patient.retinal = {
      id: `ret-${patient.id}`,
      status: d.status,
      examType: d.examType,
      examDate: d.examDate ?? null,
      result: d.result,
      retinopathyGrade: d.retinopathyGrade,
      provider: d.provider,
      nextDueAt: d.nextDueAt ?? '2027-12-01',
      gesStatus: d.gesStatus,
    };

    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_TAMIZAJE_RETINAL',
      entityType: 'RetinalScreening',
      entityId: patient.id,
      newState: patient.retinal,
      reason: 'Seguimiento de tamizaje de retinopatía diabética',
      ...authed.reqMeta,
    });

    res.json({ patient });
  }
);

const ecicepSchema = z.object({
  stratum: z.enum(['G0', 'G1', 'G2', 'G3']).optional(),
  dependencyLevel: z
    .enum(['Autovalente', 'Riesgo de dependencia', 'Dependencia leve', 'Dependencia moderada/severa'])
    .optional(),
  ruralAccessBarriers: z.string().max(300).optional(),
  supportNetwork: z.string().max(300).optional(),
  caseManagerName: z.string().max(120).optional(),
  integratedCareActive: z.boolean().optional(),
  carePlan: z.any().optional(),
});

app.post(
  '/api/patients/:id/ecicep',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = ecicepSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos ECICEP inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la modificación del plan ECICEP')) return;

    const d = parsed.data;
    const prev = patient.ecicep;
    patient.ecicep = {
      ...prev,
      stratum: d.stratum || prev.stratum,
      dependencyLevel: d.dependencyLevel || prev.dependencyLevel,
      ruralAccessBarriers: d.ruralAccessBarriers ?? prev.ruralAccessBarriers,
      supportNetwork: d.supportNetwork ?? prev.supportNetwork,
      caseManagerName: d.caseManagerName || prev.caseManagerName,
      integratedCareActive: Boolean(d.integratedCareActive ?? prev.integratedCareActive),
      carePlan: d.carePlan !== undefined ? d.carePlan : prev.carePlan,
      assessedAt: state.defaultCutDate,
    };

    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_PLAN_ECICEP',
      entityType: 'ECICEP',
      entityId: patient.id,
      newState: { stratum: patient.ecicep.stratum, planStatus: patient.ecicep.carePlan?.status },
      reason: 'Actualización de estratificación / Plan de Cuidados Integrales ECICEP',
      ...authed.reqMeta,
    });

    res.json({ patient });
  }
);

const medSchema = z.object({
  drugName: z.string().min(2).max(120),
  activeIngredient: z.string().max(120).optional(),
  dose: z.string().min(1).max(60),
  frequency: z.string().max(80).default('Cada 24 horas'),
  route: z.enum(['Oral', 'Subcutánea', 'Tópica']).default('Oral'),
  startedAt: z.string().min(8).optional(),
  adherence: z.enum(['Alta', 'Parcial', 'Baja', 'No evaluada']).default('Alta'),
  intolerances: z.string().max(200).nullable().optional(),
  contraindications: z.string().max(200).nullable().optional(),
  heartsStep: z.string().max(120).optional(),
});

app.post(
  '/api/patients/:id/medications',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = medSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Debe indicar medicamento y dosis válidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la conciliación farmacológica')) return;
    const d = parsed.data;
    const med = {
      id: `med-${crypto.randomUUID().slice(0, 8)}`,
      drugName: d.drugName,
      activeIngredient: d.activeIngredient || d.drugName,
      dose: d.dose,
      frequency: d.frequency,
      route: d.route,
      startedAt: d.startedAt || state.defaultCutDate,
      endedAt: null,
      adherence: d.adherence,
      intolerances: d.intolerances ?? null,
      contraindications: d.contraindications ?? null,
      responsibleName: authed.activeUser.fullName,
      heartsStep: d.heartsStep,
    };
    patient.medications.push(med);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CONCILIACION_FARMACOLOGICA',
      entityType: 'Medication',
      entityId: patient.id,
      newState: med,
      reason: 'Conciliación / registro farmacológico profesional',
      ...authed.reqMeta,
    });
    res.json({ patient });
  }
);

const pharmacyDispensationSchema = z.object({
  patientId: z.string().min(3),
  medicationId: z.string().optional(),
  drugName: z.string().min(2).max(120),
  dose: z.string().min(1).max(60).default('Según receta'),
  dispensedAt: z.string().min(8),
  coverageDays: z.number().min(7).max(180).default(30),
  prescriptionExpiresAt: z.string().min(8).optional(),
  adherence: z.enum(['Alta', 'Parcial', 'Baja', 'No evaluada']).default('Alta'),
  pharmaceuticalNote: z.string().max(300).optional(),
});

app.post(
  '/api/pharmacy/dispensations',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = pharmacyDispensationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de dispensación FOFAR inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === parsed.data.patientId);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'el registro de dispensación FOFAR')) return;

    const d = parsed.data;
    const dispensedIso = d.dispensedAt.slice(0, 10);
    const nextPickupIso = addDaysIso(dispensedIso, d.coverageDays);
    const rxExpiryIso = d.prescriptionExpiresAt ? d.prescriptionExpiresAt.slice(0, 10) : addDaysIso(dispensedIso, 180);

    const targetMed =
      (d.medicationId && patient.medications.find((m) => m.id === d.medicationId)) ||
      patient.medications.find(
        (m) => !m.endedAt && normalizeHeader(m.drugName) === normalizeHeader(d.drugName)
      );

    if (targetMed) {
      targetMed.lastDispensedAt = dispensedIso;
      targetMed.coverageDays = d.coverageDays;
      targetMed.nextPickupDueAt = nextPickupIso;
      targetMed.prescriptionExpiresAt = rxExpiryIso;
      targetMed.adherence = d.adherence;
      targetMed.fofarProgram = true;
      targetMed.moriskyScore = d.adherence === 'Alta' ? 'Adherente' : 'No adherente';
      if (d.pharmaceuticalNote) targetMed.pharmaceuticalNote = d.pharmaceuticalNote;
    } else {
      patient.medications.push({
        id: `med-${crypto.randomUUID().slice(0, 8)}`,
        drugName: d.drugName,
        activeIngredient: d.drugName,
        dose: d.dose,
        frequency: 'Cada 24 horas',
        route: 'Oral',
        startedAt: dispensedIso,
        endedAt: null,
        adherence: d.adherence,
        intolerances: null,
        contraindications: null,
        responsibleName: authed.activeUser.fullName,
        fofarProgram: true,
        lastDispensedAt: dispensedIso,
        coverageDays: d.coverageDays,
        nextPickupDueAt: nextPickupIso,
        prescriptionExpiresAt: rxExpiryIso,
        moriskyScore: d.adherence === 'Alta' ? 'Adherente' : 'No adherente',
        pharmaceuticalNote: d.pharmaceuticalNote ?? null,
      });
    }

    patient.encounters.unshift({
      id: `enc-${crypto.randomUUID().slice(0, 8)}`,
      encounterDate: dispensedIso,
      encounterType: 'Químico Farmacéutico / FOFAR',
      professionalName: authed.activeUser.fullName,
      professionalRole: authed.roleDef.name,
      modality: 'Presencial',
      summary: `Dispensación FOFAR: ${d.drugName} (${d.coverageDays} días · próx. retiro ${nextPickupIso} · adherencia ${d.adherence})`,
      sourceSystem: 'Módulo Farmacia FOFAR',
    });

    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'DISPENSACION_FOFAR',
      entityType: 'Medication',
      entityId: patient.id,
      newState: { drugName: d.drugName, dispensedIso, nextPickupIso, rxExpiryIso, adherence: d.adherence },
      reason: d.pharmaceuticalNote || 'Registro de retiro y continuidad FOFAR',
      ...authed.reqMeta,
    });

    res.json({ patient });
  }
);

const pharmacyReviewSchema = z.object({
  patientId: z.string().min(3),
  reviewedAt: z.string().min(8).optional(),
  reviewType: z.enum([
    'Seguimiento Farmacoterapéutico (SFT)',
    'Conciliación / Revisión ECICEP',
    'Consejería FOFAR',
    'Alerta PRM / Seguridad',
  ]),
  moriskyResult: z.enum(['Adherente', 'No adherente', 'No evaluado']),
  prmDetected: z.string().min(2).max(300),
  interventionSummary: z.string().min(2).max(400),
  therapeuticInertiaFlag: z.boolean().default(false),
  pickupStatusAtReview: z.enum(['Al día', 'Atraso en retiro', 'Receta vencida']).default('Al día'),
});

app.post(
  '/api/pharmacy/reviews',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = pharmacyReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de seguimiento farmacéutico inválidos.', details: parsed.error.flatten() });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === parsed.data.patientId);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'el seguimiento farmacoterapéutico')) return;

    const d = parsed.data;
    const revDate = (d.reviewedAt || state.defaultCutDate).slice(0, 10);
    if (!patient.pharmacyReviews) patient.pharmacyReviews = [];

    const review = {
      id: `pharmrev-${crypto.randomUUID().slice(0, 8)}`,
      patientId: patient.id,
      reviewedAt: revDate,
      reviewerName: authed.activeUser.fullName,
      reviewType: d.reviewType,
      moriskyResult: d.moriskyResult,
      prmDetected: d.prmDetected,
      interventionSummary: d.interventionSummary,
      therapeuticInertiaFlag: d.therapeuticInertiaFlag,
      pickupStatusAtReview: d.pickupStatusAtReview,
    };
    patient.pharmacyReviews.unshift(review);

    if (d.moriskyResult !== 'No evaluado') {
      patient.medications.forEach((m) => {
        if (!m.endedAt) {
          m.moriskyScore = d.moriskyResult;
          m.adherence = d.moriskyResult === 'Adherente' ? 'Alta' : 'Baja';
        }
      });
    }

    patient.encounters.unshift({
      id: `enc-${crypto.randomUUID().slice(0, 8)}`,
      encounterDate: revDate,
      encounterType: 'Químico Farmacéutico / FOFAR',
      professionalName: authed.activeUser.fullName,
      professionalRole: authed.roleDef.name,
      modality: 'Presencial',
      summary: `${d.reviewType} · Morisky: ${d.moriskyResult} · PRM: ${d.prmDetected}`,
      sourceSystem: 'Módulo Farmacia FOFAR',
    });

    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'SEGUIMIENTO_FARMACOTERAPEUTICO',
      entityType: 'PharmaceuticalReview',
      entityId: patient.id,
      newState: review,
      reason: d.interventionSummary,
      ...authed.reqMeta,
    });

    res.json({ patient, review });
  }
);

const cvRiskValidateSchema = z.object({
  recordedRisk: z.enum(['Bajo', 'Moderado', 'Alto', 'Muy Alto', 'No evaluable']).optional(),
  reason: z.string().max(300).optional(),
});

app.post(
  '/api/patients/:id/cv-risk/validate',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const parsed = cvRiskValidateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de validación RCV inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la validación de riesgo cardiovascular')) return;
    const prevRisk = patient.cvRisk.recordedRisk;
    const nextRisk = parsed.data.recordedRisk || patient.cvRisk.recalculatedRisk;
    const assessment = {
      ...patient.cvRisk,
      id: `rcv-${crypto.randomUUID().slice(0, 8)}`,
      assessedAt: state.defaultCutDate,
      recordedRisk: nextRisk,
      validationStatus: 'Validado' as const,
      validatedBy: authed.activeUser.fullName,
    };
    patient.cvRisk = assessment;
    patient.cvRiskHistory.unshift(assessment);
    repo.recomputePatientAndNeeds(patient);
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'VALIDACION_RIESGO_CV',
      entityType: 'CardiovascularRisk',
      entityId: patient.id,
      previousState: prevRisk,
      newState: nextRisk,
      reason: parsed.data.reason || 'Validación clínica profesional de riesgo cardiovascular',
      ...authed.reqMeta,
    });
    res.json({ patient });
  }
);

const patientCopilotBodySchema = z
  .object({
    cutDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    overrides: z
      .object({
        deshidratacion_aguda: z.boolean().optional(),
        sintomas_dano_organo_blanco: z.boolean().optional(),
        sintomas_catabolicos_dm: z.boolean().optional(),
        escala_fragilidad_cfs: z.number().min(1).max(9).nullable().optional(),
        en_dialisis: z.boolean().optional(),
        embarazo_o_deseo: z.boolean().optional(),
        potasio_meq_l: z.number().min(1.5).max(10).nullable().optional(),
      })
      .optional(),
  })
  .optional();

app.post(
  '/api/patients/:id/copilot',
  requirePerm((r) => r.canViewClinicalDetail),
  async (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la consulta al Copilot clínico por paciente')) return;

    const parsedBody = patientCopilotBodySchema.safeParse(req.body && Object.keys(req.body).length > 0 ? req.body : undefined);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Parámetros clínicos de evaluación inválidos.' });
      return;
    }

    try {
      const cutDate = parsedBody.data?.cutDate || getCurrentChileIsoDate();
      const result = await queryPatientCopilot({
        patientId: patient.id,
        state,
        cutDate,
        overrides: parsedBody.data?.overrides,
      });
      repo.appendAudit({
        user: authed.activeUser,
        actionType: 'CONSULTA_COPILOT_PACIENTE',
        entityType: 'Patient',
        entityId: patient.id,
        newState: {
          modoMotor: result.modoMotor ?? 'deterministico_local',
          versionMotor: result.evaluacionDeterministica?.versionMotor ?? '3.0.0',
          alertCount: result.evaluacionDeterministica?.alertas.length ?? 0,
          criticas: result.evaluacionDeterministica?.conteoPorSeveridad.CRITICA ?? 0,
          cutDate,
        },
        reason: 'Evaluación determinística local (0 tokens) por paciente — Motor MINSAL / HEARTS 2.0 / CRM / GES 2026',
        ...authed.reqMeta,
      });
      res.json({ result });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error al consultar al Copilot clínico por paciente.',
      });
    }
  }
);

const referralPatchSchema = z.object({
  status: z.enum(['Solicitada', 'En lista de espera', 'Agendada', 'Atendida', 'Contrarreferida']),
});

app.patch(
  '/api/patients/:id/referrals/:refId',
  requirePerm((r) => r.canEditClinical || r.canManageAppointments),
  (req, res) => {
    const parsed = referralPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Estado de derivación inválido.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la actualización de derivaciones')) return;
    const ref = patient.referrals.find((r) => r.id === req.params.refId);
    if (!ref) {
      res.status(404).json({ error: 'Derivación no encontrada.' });
      return;
    }
    const prev = ref.status;
    ref.status = parsed.data.status;
    if (parsed.data.status === 'Atendida' || parsed.data.status === 'Contrarreferida') {
      ref.resolvedAt = state.defaultCutDate;
    }
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_DERIVACION',
      entityType: 'Referral',
      entityId: ref.id,
      previousState: prev,
      newState: ref.status,
      reason: `Gestión de interconsulta ${ref.specialty}`,
      ...authed.reqMeta,
    });
    res.json({ patient, referral: ref });
  }
);

const programStatusPatchSchema = z.object({
  programStatus: z.enum([
    'Activo',
    'Pasivo',
    'Egresado',
    'Trasladado',
    'Fallecido',
    'Abandono',
    'Alta clínica',
    'Derivado nivel secundario',
    'Rechazo voluntario',
  ]),
  reason: z.string().trim().max(300).optional(),
  effectiveDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

app.patch(
  '/api/patients/:id/program-status',
  requirePerm((r) => r.canEditClinical || r.canManageAppointments),
  (req, res) => {
    const parsed = programStatusPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para cambio de estado del paciente.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const patient = state.patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'el cambio de estado en el programa')) return;

    const d = parsed.data;
    const prevStatus = patient.programStatus;
    const effectiveDate = d.effectiveDate || getCurrentChileIsoDate();
    const cleanReason = d.reason?.trim() || null;

    patient.programStatus = d.programStatus;
    patient.programStatusUpdatedAt = new Date().toISOString();
    patient.programStatusReason = cleanReason;
    patient.deceasedAt = d.programStatus === 'Fallecido' ? effectiveDate : null;

    let cancelledAppointments = 0;
    let closedRescues = 0;

    if (d.programStatus !== 'Activo') {
      patient.nextControlAt = null;
      patient.isMissedFollowUp = false;

      for (const apt of state.appointments) {
        if (
          apt.patientId === patient.id &&
          apt.stage !== 'Atención realizada' &&
          apt.lifecycleState !== 'Cancelación' &&
          apt.lifecycleState !== 'Cierre de necesidad'
        ) {
          apt.lifecycleState = 'Cancelación';
          apt.notes = `${apt.notes ? `${apt.notes} · ` : ''}Cierre automático por estado ${d.programStatus} (${effectiveDate})`;
          cancelledAppointments++;
        }
      }

      for (const rescue of state.rescues) {
        if (
          rescue.patientId === patient.id &&
          (rescue.status === 'Pendiente de rescate' || rescue.status === 'En proceso de rescate')
        ) {
          rescue.status = 'Barrera de acceso identificada';
          rescue.accessBarriers = `Egreso del programa: ${d.programStatus}${cleanReason ? ` · ${cleanReason}` : ''}`;
          rescue.attempts.unshift({
            id: `att-${crypto.randomUUID().slice(0, 8)}`,
            attemptedAt: `${effectiveDate}T12:00:00Z`,
            modality: 'Contacto mediante red de apoyo autorizada',
            outcome: 'Rechaza atención temporalmente',
            notes: `Cierre automático de rescate por cambio de estado a ${d.programStatus}${cleanReason ? `: ${cleanReason}` : ''}`,
            performedBy: authed.activeUser.fullName,
          });
          closedRescues++;
        }
      }
    }

    repo.recomputePatientAndNeeds(patient);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CAMBIO_ESTADO_PROGRAMA_PACIENTE',
      entityType: 'Patient',
      entityId: patient.id,
      previousState: { programStatus: prevStatus },
      newState: {
        programStatus: patient.programStatus,
        deceasedAt: patient.deceasedAt,
        cancelledAppointments,
        closedRescues,
      },
      reason: cleanReason || `Cambio de estado de ${prevStatus} a ${patient.programStatus}`,
      ...authed.reqMeta,
    });

    const responsePatient = authed.roleDef.canViewClinicalDetail ? patient : projectPatientForSome(patient);
    res.json({ patient: responsePatient, cancelledAppointments, closedRescues });
  }
);

const needPatchSchema = z.object({
  status: z.enum(['Abierta', 'En gestión', 'Citada', 'Pospuesta', 'Derivada', 'Resuelta', 'Descartada']).optional(),
  responsibleName: z.string().min(2).max(120).optional(),
  outcome: z.string().max(300).nullable().optional(),
  justification: z.string().max(300).optional(),
  actionNote: z.string().max(300).optional(),
});

app.patch(
  '/api/needs/:id',
  requirePerm((r) => r.canEditClinical || r.canManageAppointments),
  (req, res) => {
    const parsed = needPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de necesidad clínica inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const need = state.clinicalNeeds.find((n) => n.id === req.params.id);
    if (!need) {
      res.status(404).json({ error: 'Necesidad clínica no encontrada.' });
      return;
    }
    const needPatient = state.patients.find((p) => p.id === need.patientId);
    if (needPatient && !canAccessPatient(authed.activeUser, needPatient)) {
      res.status(403).json({
        error: 'Acceso denegado: la necesidad clínica corresponde a otro establecimiento o sector territorial.',
      });
      return;
    }
    const d = parsed.data;
    const prevStatus = need.status;
    if (d.status) need.status = d.status as NeedStatus;
    if (d.responsibleName) need.responsibleName = d.responsibleName;
    if (d.outcome !== undefined) need.outcome = d.outcome;
    if (d.justification) need.justification = d.justification;
    if (d.actionNote) {
      need.actionsTaken.unshift({
        date: new Date().toISOString().slice(0, 16).replace('T', ' '),
        user: authed.activeUser.fullName,
        note: d.actionNote,
      });
    }
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'GESTION_NECESIDAD_CLINICA',
      entityType: 'ClinicalNeed',
      entityId: need.id,
      previousState: prevStatus,
      newState: need.status,
      reason: d.justification || d.actionNote || 'Actualización de gestión en Centro de Prioridades',
      ...authed.reqMeta,
    });
    res.json({ need });
  }
);

app.post(
  '/api/needs/:id/validate',
  requirePerm((r) => r.canEditClinical),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const need = state.clinicalNeeds.find((n) => n.id === req.params.id);
    if (!need) {
      res.status(404).json({ error: 'Necesidad clínica no encontrada.' });
      return;
    }
    const needPatient = state.patients.find((p) => p.id === need.patientId);
    if (needPatient && !canAccessPatient(authed.activeUser, needPatient)) {
      res.status(403).json({
        error: 'Acceso denegado: la necesidad clínica corresponde a otro establecimiento o sector territorial.',
      });
      return;
    }
    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    need.validatedBy = authed.activeUser.fullName;
    need.validatedAt = now;
    if (need.status === 'Abierta') {
      need.status = 'En gestión';
    }
    need.actionsTaken.unshift({
      date: now,
      user: authed.activeUser.fullName,
      note: 'Necesidad validada clínicamente para gestión operativa.',
    });
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'VALIDACION_NECESIDAD_CLINICA',
      entityType: 'ClinicalNeed',
      entityId: need.id,
      newState: { validatedBy: need.validatedBy, status: need.status },
      reason: 'Validación profesional en Centro de Prioridades / Ficha clínica',
      ...authed.reqMeta,
    });
    res.json({ need });
  }
);

const appointmentCreateSchema = z.object({
  patientId: z.string().min(1),
  stage: z
    .enum([
      'Necesidad detectada',
      'Pendiente de validación',
      'Solicitud de citación',
      'Programada',
      'Confirmada',
      'Atención realizada',
      'Seguimiento pendiente',
    ])
    .optional(),
  lifecycleState: z
    .enum([
      'Necesidad asistencial detectada',
      'Sugerencia de control',
      'Solicitud de citación',
      'Cita programada',
      'Cita confirmada',
      'Atención realizada',
      'Inasistencia',
      'Reagendamiento',
      'Cancelación',
      'Cierre de necesidad',
    ])
    .optional(),
  scheduledAt: z.string().nullable().optional(),
  suggestedAt: z.string().nullable().optional(),
  professionalName: z.string().max(120).optional(),
  appointmentType: z.string().min(2).max(120).default('Control PSCV'),
  notes: z.string().max(300).optional(),
  linkedNeedId: z.string().nullable().optional(),
});

app.post(
  '/api/appointments',
  requirePerm((r) => r.canManageAppointments),
  (req, res) => {
    const parsed = appointmentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de citación inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const d = parsed.data;
    const patient = state.patients.find((p) => p.id === d.patientId);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (patient.programStatus !== 'Activo') {
      res.status(400).json({
        error: `No se pueden solicitar citas porque el paciente se encuentra en estado ${patient.programStatus} (inactivo).`,
      });
      return;
    }

    // Deduplicate open appointments for same need or same patient + appointmentType
    const existingOpen = state.appointments.find(
      (a) =>
        a.patientId === patient.id &&
        a.stage !== 'Atención realizada' &&
        a.lifecycleState !== 'Cancelación' &&
        a.lifecycleState !== 'Cierre de necesidad' &&
        ((d.linkedNeedId && a.linkedNeedId === d.linkedNeedId) ||
          a.appointmentType.toLowerCase() === d.appointmentType.toLowerCase())
    );
    if (existingOpen) {
      if (d.linkedNeedId) {
        const need = state.clinicalNeeds.find((n) => n.id === d.linkedNeedId);
        if (need) {
          need.status = 'Citada';
          need.linkedAppointmentId = existingOpen.id;
          repo.save();
        }
      }
      res.json({ appointment: existingOpen, deduplicated: true });
      return;
    }

    const stage = d.stage || (d.scheduledAt ? 'Programada' : 'Solicitud de citación');
    const lifecycleState =
      d.lifecycleState || (d.scheduledAt ? 'Cita programada' : 'Solicitud de citación');

    const apt = {
      id: `apt-${crypto.randomUUID().slice(0, 8)}`,
      patientId: patient.id,
      institutionId: patient.institutionId,
      stage,
      lifecycleState,
      scheduledAt: d.scheduledAt ?? null,
      suggestedAt: d.suggestedAt || state.defaultCutDate,
      professionalName: d.professionalName || patient.responsibleName,
      appointmentType: d.appointmentType,
      sectorName: patient.sectorName,
      notes: d.notes || 'Solicitud generada desde plataforma',
      linkedNeedId: d.linkedNeedId ?? null,
      confirmedAt: stage === 'Confirmada' ? new Date().toISOString() : null,
      completedAt: null,
    };
    state.appointments.unshift(apt);

    if (d.linkedNeedId) {
      const need = state.clinicalNeeds.find((n) => n.id === d.linkedNeedId);
      if (need) {
        need.status = 'Citada';
        need.linkedAppointmentId = apt.id;
        need.actionsTaken.unshift({
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          user: authed.activeUser.fullName,
          note: `Solicitud de citación vinculada (${apt.appointmentType}).`,
        });
      }
    }

    if (apt.scheduledAt && (apt.stage === 'Programada' || apt.stage === 'Confirmada')) {
      patient.nextControlAt = apt.scheduledAt.slice(0, 10);
    }

    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CREACION_CITA_SOLICITUD',
      entityType: 'Appointment',
      entityId: apt.id,
      newState: { stage: apt.stage, patientId: apt.patientId, linkedNeedId: apt.linkedNeedId },
      reason: apt.notes,
      ...authed.reqMeta,
    });
    res.json({ appointment: apt, deduplicated: false });
  }
);

app.post(
  '/api/appointments/bulk',
  requirePerm((r) => r.canManageAppointments),
  (req, res) => {
    const schema = z.object({
      patientIds: z.array(z.string().min(1)).min(1),
      appointmentType: z.string().min(2).max(120).default('Control PSCV prioritario'),
      notes: z.string().max(300).default('Solicitud masiva desde plataforma'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Lista de pacientes inválida para citación masiva.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();

    const hasOutOfScope = parsed.data.patientIds.some((pid) => {
      const pat = state.patients.find((p) => p.id === pid);
      return Boolean(pat && !canAccessPatient(authed.activeUser, pat));
    });
    if (hasOutOfScope) {
      res.status(403).json({
        error: 'Acceso denegado: la citación masiva incluye pacientes de otro establecimiento o sector territorial.',
      });
      return;
    }

    let createdCount = 0;
    let deduplicatedCount = 0;

    for (const pid of parsed.data.patientIds) {
      const patient = state.patients.find((p) => p.id === pid);
      if (!patient || patient.programStatus !== 'Activo') continue;
      const existing = state.appointments.find(
        (a) =>
          a.patientId === pid &&
          a.stage !== 'Atención realizada' &&
          a.lifecycleState !== 'Cancelación' &&
          a.appointmentType.toLowerCase() === parsed.data.appointmentType.toLowerCase()
      );
      if (existing) {
        deduplicatedCount++;
        continue;
      }
      state.appointments.unshift({
        id: `apt-${crypto.randomUUID().slice(0, 8)}`,
        patientId: patient.id,
        institutionId: patient.institutionId,
        stage: 'Solicitud de citación',
        lifecycleState: 'Solicitud de citación',
        scheduledAt: null,
        suggestedAt: state.defaultCutDate,
        professionalName: patient.responsibleName,
        appointmentType: parsed.data.appointmentType,
        sectorName: patient.sectorName,
        notes: parsed.data.notes,
        linkedNeedId: null,
        confirmedAt: null,
        completedAt: null,
      });
      createdCount++;
    }

    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CITACION_MASIVA',
      entityType: 'Appointment',
      entityId: `bulk-${parsed.data.patientIds.length}`,
      newState: { createdCount, deduplicatedCount, appointmentType: parsed.data.appointmentType },
      reason: parsed.data.notes,
      ...authed.reqMeta,
    });
    res.json({ createdCount, deduplicatedCount });
  }
);

const appointmentPatchSchema = z.object({
  stage: z
    .enum([
      'Necesidad detectada',
      'Pendiente de validación',
      'Solicitud de citación',
      'Programada',
      'Confirmada',
      'Atención realizada',
      'Seguimiento pendiente',
    ])
    .optional(),
  lifecycleState: z
    .enum([
      'Necesidad asistencial detectada',
      'Sugerencia de control',
      'Solicitud de citación',
      'Cita programada',
      'Cita confirmada',
      'Atención realizada',
      'Inasistencia',
      'Reagendamiento',
      'Cancelación',
      'Cierre de necesidad',
    ])
    .optional(),
  scheduledAt: z.string().max(40).nullable().optional(),
  notes: z.string().max(600).optional(),
});

app.patch(
  '/api/appointments/:id',
  requirePerm((r) => r.canManageAppointments),
  (req, res) => {
    const parsed = appointmentPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de actualización de cita inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const apt = state.appointments.find((a) => a.id === req.params.id);
    if (!apt) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }
    const patient = state.patients.find((p) => p.id === apt.patientId);
    if (
      !canAccessInstitution(authed.activeUser, apt.institutionId) ||
      (patient && !canAccessPatient(authed.activeUser, patient))
    ) {
      res.status(403).json({
        error: 'Acceso denegado: la cita corresponde a otro establecimiento o sector territorial.',
      });
      return;
    }
    const prevStage = apt.stage;
    if (parsed.data.stage) apt.stage = parsed.data.stage;
    if (parsed.data.lifecycleState) apt.lifecycleState = parsed.data.lifecycleState;
    if (parsed.data.scheduledAt !== undefined) apt.scheduledAt = parsed.data.scheduledAt;
    if (parsed.data.notes !== undefined) apt.notes = parsed.data.notes;

    if (apt.stage === 'Confirmada' && !apt.confirmedAt) {
      apt.confirmedAt = new Date().toISOString();
    }
    if (patient && apt.scheduledAt && (apt.stage === 'Programada' || apt.stage === 'Confirmada')) {
      patient.nextControlAt = apt.scheduledAt.slice(0, 10);
    }

    // Auto-resolve linked clinical need when appointment reaches Atención realizada
    if (apt.stage === 'Atención realizada') {
      apt.completedAt = new Date().toISOString();
      if (apt.linkedNeedId) {
        const linkedNeed = state.clinicalNeeds.find((n) => n.id === apt.linkedNeedId);
        if (linkedNeed && linkedNeed.status !== 'Resuelta') {
          linkedNeed.status = 'Resuelta';
          linkedNeed.outcome = 'Atención completada desde módulo Agenda';
          linkedNeed.actionsTaken.unshift({
            date: new Date().toISOString().slice(0, 16).replace('T', ' '),
            user: authed.activeUser.fullName,
            note: 'Necesidad cerrada automáticamente al registrar atención realizada.',
          });
        }
      }
    }

    // Auto-create/update RescueProcess when marked as Inasistencia
    let createdRescue: RescueProcess | null = null;
    if (apt.lifecycleState === 'Inasistencia' && patient) {
      patient.isMissedFollowUp = true;
      const existingRescue = state.rescues.find(
        (r) => r.patientId === patient.id && r.status !== 'Rescate efectivo'
      );
      if (!existingRescue) {
        createdRescue = {
          id: `res-${crypto.randomUUID().slice(0, 8)}`,
          patientId: patient.id,
          missedDate: apt.scheduledAt?.slice(0, 10) || state.defaultCutDate,
          expectedDate: apt.suggestedAt || state.defaultCutDate,
          daysOverdue: Math.max(1, patient.daysSinceLastControl),
          status: 'Pendiente de rescate',
          reasonCategory: 'Inasistencia a citación agendada',
          accessBarriers: patient.ecicep.ruralAccessBarriers || 'Por evaluar en contacto de rescate',
          responsibleName: patient.responsibleName,
          recoveredAt: null,
          attempts: [],
        };
        state.rescues.unshift(createdRescue);
      }
    }

    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'MOVIMIENTO_AGENDA_KANBAN',
      entityType: 'Appointment',
      entityId: apt.id,
      previousState: prevStage,
      newState: { stage: apt.stage, lifecycleState: apt.lifecycleState },
      reason: `Transición de flujo asistencial (${prevStage} -> ${apt.stage})`,
      ...authed.reqMeta,
    });
    res.json({ appointment: apt, createdRescue });
  }
);

const rescueAttemptSchema = z.object({
  modality: z
    .enum([
      'Llamada telefónica',
      'Contacto autorizado por mensajería',
      'Visita domiciliaria',
      'Coordinación con posta rural',
      'Contacto mediante red de apoyo autorizada',
    ])
    .default('Llamada telefónica'),
  outcome: z
    .enum([
      'Contactado - Reagendado',
      'No contesta',
      'Teléfono erróneo',
      'Rechaza atención temporalmente',
      'Requiere visita domiciliaria',
    ])
    .default('Contactado - Reagendado'),
  notes: z.string().max(600).default(''),
  nextControlAt: z.string().max(30).optional(),
});

app.post(
  '/api/rescues/:id/attempt',
  requirePerm((r) => r.canEditClinical || r.canManageAppointments),
  (req, res) => {
    const parsed = rescueAttemptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de intento de rescate inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const rescue = state.rescues.find((r) => r.id === req.params.id);
    if (!rescue) {
      res.status(404).json({ error: 'Proceso de rescate no encontrado.' });
      return;
    }
    const rescuePatient = state.patients.find((p) => p.id === rescue.patientId);
    if (rescuePatient && !canAccessPatient(authed.activeUser, rescuePatient)) {
      res.status(403).json({
        error: 'Acceso denegado: el rescate pertenece a otro establecimiento o sector territorial.',
      });
      return;
    }
    const attempt = {
      id: `att-${crypto.randomUUID().slice(0, 8)}`,
      attemptedAt: new Date().toISOString(),
      modality: parsed.data.modality,
      outcome: parsed.data.outcome,
      notes: parsed.data.notes,
      performedBy: authed.activeUser.fullName,
    };
    rescue.attempts.unshift(attempt);
    if (attempt.outcome === 'Contactado - Reagendado') {
      rescue.status = 'Rescate efectivo';
      rescue.recoveredAt = state.defaultCutDate;
      const p = state.patients.find((pat) => pat.id === rescue.patientId);
      if (p) {
        p.isMissedFollowUp = false;
        p.nextControlAt = parsed.data.nextControlAt || '2026-12-18';
      }
    } else if (attempt.outcome === 'Requiere visita domiciliaria') {
      rescue.status = 'Barrera de acceso identificada';
    } else {
      rescue.status = 'En proceso de rescate';
    }
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'REGISTRO_INTENTO_RESCATE',
      entityType: 'RescueProcess',
      entityId: rescue.id,
      newState: { modality: attempt.modality, outcome: attempt.outcome, status: rescue.status },
      reason: attempt.notes || 'Gestión de continuidad del cuidado',
      ...authed.reqMeta,
    });
    res.json({ rescue });
  }
);

const cohortCreateSchema = z.object({
  institutionId: z.string().min(1).max(80).default('inst-curepto'),
  name: z.string().trim().min(2).max(160),
  description: z.string().max(500).default(''),
  mode: z.enum(['Dinámica', 'Histórica']).default('Dinámica'),
  logicOperator: z.enum(['AND', 'OR']).default('AND'),
  criteria: z
    .array(
      z.object({
        id: z.string().max(60),
        field: z.string().min(1).max(60),
        operator: z.enum(['EQUALS', 'NOT_EQUALS', 'GT', 'LT', 'BETWEEN', 'CONTAINS', 'MISSING', 'VALID', 'EXPIRED']),
        value: z.string().max(120),
        valueMax: z.string().max(120).optional(),
      })
    )
    .max(30)
    .default([]),
  sharedWithTeam: z.boolean().default(true),
  snapshotPatientIds: z.array(z.string().max(80)).max(10000).optional(),
});

app.post(
  '/api/cohorts',
  requirePerm((r) => r.canEditClinical || r.canExportNominal),
  (req, res) => {
    const parsed = cohortCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para crear cohorte clínica.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const targetInstId = parsed.data.institutionId;
    if (
      !canAccessInstitution(
        authed.activeUser,
        targetInstId === 'ALL' ? (hasNetworkScope(authed.activeUser) ? 'ALL' : 'ALL') : targetInstId
      )
    ) {
      res.status(403).json({ error: 'Su perfil no puede crear cohortes para otro establecimiento.' });
      return;
    }
    if (parsed.data.snapshotPatientIds?.length) {
      const hasOutOfScope = parsed.data.snapshotPatientIds.some((pid) => {
        const pat = state.patients.find((p) => p.id === pid);
        return Boolean(pat && !canAccessPatient(authed.activeUser, pat));
      });
      if (hasOutOfScope) {
        res.status(403).json({
          error: 'La cohorte incluye pacientes de otro establecimiento o sector territorial.',
        });
        return;
      }
    }
    const cohort: Cohort = {
      id: `coh-${crypto.randomUUID().slice(0, 8)}`,
      institutionId: parsed.data.institutionId,
      name: parsed.data.name,
      description: parsed.data.description,
      mode: parsed.data.mode,
      logicOperator: parsed.data.logicOperator,
      criteria: parsed.data.criteria as Cohort['criteria'],
      createdBy: authed.activeUser.fullName,
      createdAt: state.defaultCutDate,
      sharedWithTeam: parsed.data.sharedWithTeam,
      snapshotPatientIds: parsed.data.snapshotPatientIds,
    };
    state.cohorts.unshift(cohort);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CREACION_COHORTE',
      entityType: 'Cohort',
      entityId: cohort.id,
      newState: { name: cohort.name, mode: cohort.mode },
      reason: 'Constructor de cohortes clínicas',
      ...authed.reqMeta,
    });
    res.json({ cohort });
  }
);

app.delete(
  '/api/cohorts/:id',
  requirePerm((r) => r.canEditClinical || r.canExportNominal),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const idx = state.cohorts.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Cohorte no encontrada.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, state.cohorts[idx].institutionId)) {
      res.status(403).json({ error: 'Acceso denegado: la cohorte pertenece a otro establecimiento.' });
      return;
    }
    const [removed] = state.cohorts.splice(idx, 1);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ELIMINACION_COHORTE',
      entityType: 'Cohort',
      entityId: removed.id,
      previousState: { name: removed.name },
      reason: 'Eliminación de cohorte desde Constructor de Cohortes',
      ...authed.reqMeta,
    });
    res.json({ ok: true });
  }
);

const rulePatchSchema = z.object({
  status: z.enum(['Borrador', 'En revisión', 'Validada', 'Activa', 'Suspendida', 'Histórica']).optional(),
  isNormativelyValidated: z.boolean().optional(),
  priority: z
    .enum([
      'Evaluación inmediata conforme a protocolo',
      'Alta prioridad',
      'Preferente',
      'Programable',
      'Preventiva',
    ])
    .optional(),
  actionSuggested: z.string().max(300).optional(),
  scope: z.enum(['Meta clínica individual', 'Criterio estadístico REM', 'Meta institucional']).optional(),
  reason: z.string().max(400).optional(),
});

app.patch(
  '/api/rules/:id',
  requirePerm((r) => r.canManageRules),
  (req, res) => {
    const parsed = rulePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de actualización de regla inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const rule = state.clinicalRules.find((r) => r.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Regla no encontrada.' });
      return;
    }
    const prevStatus = rule.status;
    if (parsed.data.status === 'Activa' && !parsed.data.isNormativelyValidated && !rule.isNormativelyValidated) {
      res.status(400).json({
        error: 'No se puede activar una regla clínica o estadística sin validación normativa explícita.',
      });
      return;
    }
    if (parsed.data.status) rule.status = parsed.data.status;
    if (typeof parsed.data.isNormativelyValidated === 'boolean') {
      rule.isNormativelyValidated = parsed.data.isNormativelyValidated;
      if (rule.isNormativelyValidated) {
        rule.validatorName = authed.activeUser.fullName;
        rule.validationDate = new Date().toISOString().slice(0, 10);
      } else {
        rule.validationDate = null;
      }
    }
    if (parsed.data.priority) rule.priority = parsed.data.priority;
    if (parsed.data.actionSuggested) rule.actionSuggested = parsed.data.actionSuggested;
    if (parsed.data.scope) rule.scope = parsed.data.scope;

    rule.versionHistory = rule.versionHistory || [];
    rule.versionHistory.unshift({
      version: rule.version,
      updatedAt: new Date().toISOString().slice(0, 10),
      updatedBy: authed.activeUser.fullName,
      changeNote: parsed.data.reason || `Cambio de estado: ${prevStatus} -> ${rule.status}`,
    });

    repo.recomputeAllNeeds();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'MODIFICACION_REGLA_MOTOR',
      entityType: 'ClinicalRule',
      entityId: rule.code,
      previousState: prevStatus,
      newState: { status: rule.status, validated: rule.isNormativelyValidated },
      reason: parsed.data.reason || 'Gobernanza del motor central de reglas',
      ...authed.reqMeta,
    });
    res.json({ rule, clinicalNeeds: state.clinicalNeeds });
  }
);

const ruleCreateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(3).max(160),
  description: z.string().max(600).default(''),
  ruleType: z.enum(['Clínica', 'Estadística', 'Institucional']).default('Clínica'),
  scope: z.enum(['Meta clínica individual', 'Criterio estadístico REM', 'Meta institucional']).optional(),
  documentId: z.string().max(80).default('doc-pscv-ot'),
  documentTitle: z.string().max(200).default('Orientación Técnica PSCV'),
  sectionRef: z.string().max(120).default('Por definir'),
  version: z.string().max(40).default('1.0-borrador'),
  validUntil: z.string().max(30).nullable().optional(),
  targetPopulation: z.string().max(240).default('Población PSCV activa'),
  inputVariables: z.array(z.string().max(60)).max(20).default(['PAS', 'HbA1c']),
  conditionExpression: z.string().trim().min(2).max(300),
  exclusions: z.string().max(300).default('Ninguna'),
  expectedOutcome: z.string().max(300).default('Pendiente de validación normativa'),
  priority: z
    .enum([
      'Evaluación inmediata conforme a protocolo',
      'Alta prioridad',
      'Preferente',
      'Programable',
      'Preventiva',
    ])
    .default('Programable'),
  actionSuggested: z.string().max(300).default('Evaluación profesional'),
});

app.post(
  '/api/rules',
  requirePerm((r) => r.canManageRules),
  (req, res) => {
    const parsed = ruleCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para registrar nueva regla.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const version = parsed.data.version;
    const rule: ClinicalRule = {
      id: `rule-${crypto.randomUUID().slice(0, 8)}`,
      code: parsed.data.code,
      name: parsed.data.name,
      description: parsed.data.description,
      ruleType: parsed.data.ruleType,
      scope:
        parsed.data.scope ||
        (parsed.data.ruleType === 'Estadística'
          ? 'Criterio estadístico REM'
          : parsed.data.ruleType === 'Institucional'
          ? 'Meta institucional'
          : 'Meta clínica individual'),
      documentId: parsed.data.documentId,
      documentTitle: parsed.data.documentTitle,
      sectionRef: parsed.data.sectionRef,
      version,
      effectiveFrom: state.defaultCutDate,
      validUntil: parsed.data.validUntil ?? null,
      targetPopulation: parsed.data.targetPopulation,
      inputVariables: parsed.data.inputVariables,
      conditionExpression: parsed.data.conditionExpression,
      exclusions: parsed.data.exclusions,
      expectedOutcome: parsed.data.expectedOutcome,
      priority: parsed.data.priority,
      actionSuggested: parsed.data.actionSuggested,
      status: 'Borrador', // Always starts as Borrador, never active until validated
      validatorName: 'Pendiente de validación normativa',
      validationDate: null,
      isNormativelyValidated: false,
      testCases: [],
      versionHistory: [
        {
          version,
          updatedAt: new Date().toISOString().slice(0, 10),
          updatedBy: authed.activeUser.fullName,
          changeNote: 'Creación inicial en estado Borrador (inactiva).',
        },
      ],
    };
    state.clinicalRules.push(rule);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CREACION_REGLA_BORRADOR',
      entityType: 'ClinicalRule',
      entityId: rule.code,
      newState: rule,
      reason: 'Creación de regla en estado Borrador (pendiente validación)',
      ...authed.reqMeta,
    });
    res.json({ rule });
  }
);

const targetItemSchema = z.object({
  indicatorCode: z.enum([
    'COMP_HTA',
    'COMP_DM2',
    'TAM_RENAL',
    'EVAL_PIE',
    'TAM_RETINO',
    'COMP_LDL',
  ]),
  indicatorName: z.string().trim().min(3).max(160),
  targetPercent: z.number().finite().min(1).max(100),
  normativeSource: z.string().trim().min(2).max(220),
});

const targetsUpdateSchema = z.object({
  institutionId: z.string().trim().min(2).max(80).optional(),
  periodYear: z.number().int().min(2020).max(2035),
  reason: z.string().trim().max(300).optional(),
  targets: z.array(targetItemSchema).min(1).max(12),
});

app.put(
  '/api/targets',
  requirePerm((r) => r.canManageRules || r.code === 'DIRECCION'),
  (req, res) => {
    const parsed = targetsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de programación de metas inválidos (porcentajes entre 1% y 100%).' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();

    const requestedInstId =
      parsed.data.institutionId && parsed.data.institutionId !== 'ALL'
        ? parsed.data.institutionId
        : authed.activeUser.institutionId !== 'ALL'
        ? authed.activeUser.institutionId
        : state.institutions[0]?.id || 'inst-curepto';

    const institutionExists = state.institutions.some((inst) => inst.id === requestedInstId);
    if (!institutionExists) {
      res.status(404).json({ error: 'Establecimiento no encontrado.' });
      return;
    }

    if (
      authed.activeUser.institutionId !== 'ALL' &&
      requestedInstId !== authed.activeUser.institutionId
    ) {
      res.status(403).json({ error: 'Acceso denegado: solo puede programar metas de su establecimiento.' });
      return;
    }

    const previousSnapshot = state.institutionalTargets
      .filter((t) => t.institutionId === requestedInstId)
      .map((t) => ({
        indicatorCode: t.indicatorCode,
        targetPercent: t.targetPercent,
        periodYear: t.periodYear,
      }));

    const seenCodes = new Set<string>();
    for (const item of parsed.data.targets) {
      if (seenCodes.has(item.indicatorCode)) continue;
      seenCodes.add(item.indicatorCode);
      const roundedPct = Math.round(item.targetPercent * 10) / 10;
      const existing = state.institutionalTargets.find(
        (t) => t.institutionId === requestedInstId && t.indicatorCode === item.indicatorCode
      );
      if (existing) {
        existing.indicatorName = item.indicatorName;
        existing.targetPercent = roundedPct;
        existing.periodYear = parsed.data.periodYear;
        existing.normativeSource = item.normativeSource;
      } else {
        state.institutionalTargets.push({
          id: `tgt-${requestedInstId}-${item.indicatorCode.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`,
          institutionId: requestedInstId,
          indicatorCode: item.indicatorCode,
          indicatorName: item.indicatorName,
          targetPercent: roundedPct,
          periodYear: parsed.data.periodYear,
          normativeSource: item.normativeSource,
        });
      }
    }

    const updatedSnapshot = state.institutionalTargets
      .filter((t) => t.institutionId === requestedInstId)
      .map((t) => ({
        indicatorCode: t.indicatorCode,
        targetPercent: t.targetPercent,
        periodYear: t.periodYear,
      }));

    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_METAS_INSTITUCIONALES',
      entityType: 'InstitutionalTarget',
      entityId: requestedInstId,
      previousState: previousSnapshot,
      newState: updatedSnapshot,
      reason:
        parsed.data.reason?.trim() ||
        `Programación de metas institucionales ${parsed.data.periodYear} (${seenCodes.size} indicadores)`,
      ...authed.reqMeta,
    });

    res.json({
      institutionId: requestedInstId,
      institutionalTargets: state.institutionalTargets,
    });
  }
);

const normativeDocSchema = z.object({
  title: z.string().trim().min(3).max(240),
  issuer: z.string().trim().min(2).max(120).default('MINSAL'),
  docType: z
    .enum(['Orientación Técnica', 'Vía Clínica', 'Consenso', 'Manual REM', 'Marco Operativo', 'Ley'])
    .default('Orientación Técnica'),
  year: z.coerce.number().int().min(1990).max(2100).default(2026),
  version: z.string().trim().min(1).max(40).default('v1.0'),
  publishedAt: z.string().max(30).optional(),
  effectiveFrom: z.string().max(30).optional(),
  officialUrl: z
    .string()
    .trim()
    .default('https://redcronicas.minsal.cl/')
    .refine((val) => isSafeHttpsUrl(val), {
      message: 'La URL oficial debe utilizar exclusivamente protocolo seguro https://',
    }),
  relatedModules: z.array(z.string().max(40)).max(15).default(['PSCV']),
  pdfFilename: z.string().max(200).optional(),
});

app.post(
  '/api/normative-documents',
  requirePerm((r) => r.canManageRules),
  (req, res) => {
    const parsed = normativeDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ||
          'Datos del documento normativo inválidos. Verifique que la URL oficial utilice https://',
      });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const doc: NormativeDocument = {
      id: `doc-${crypto.randomUUID().slice(0, 8)}`,
      title: parsed.data.title,
      issuer: parsed.data.issuer,
      docType: parsed.data.docType,
      year: parsed.data.year,
      version: parsed.data.version,
      publishedAt: parsed.data.publishedAt || state.defaultCutDate,
      effectiveFrom: parsed.data.effectiveFrom || state.defaultCutDate,
      officialUrl: parsed.data.officialUrl,
      relatedModules: parsed.data.relatedModules,
      reviewStatus: 'Pendiente de validación',
      validatorName: 'Pendiente de validación',
      pdfFilename: parsed.data.pdfFilename ? path.basename(parsed.data.pdfFilename) : undefined,
    };
    state.normativeDocuments.unshift(doc);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CARGA_DOCUMENTO_NORMATIVO',
      entityType: 'NormativeDocument',
      entityId: doc.id,
      newState: { title: doc.title, version: doc.version, officialUrl: doc.officialUrl },
      reason: 'Registro documental validado con URL HTTPS en Biblioteca Normativa',
      ...authed.reqMeta,
    });
    res.json({ document: doc });
  }
);

// P1: Server-side ExcelJS / CSV parser replacing vulnerable client-side xlsx@0.18.5
const importParseSchema = z.object({
  filename: z.string().trim().min(1).max(260),
  contentBase64: z.string().min(4).max(15_000_000),
});

app.post(
  '/api/imports/parse',
  requirePerm((r) => r.canImportData),
  importLimiter,
  async (req, res) => {
    const parsed = importParseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Archivo de planilla inválido o vacío.' });
      return;
    }
    try {
      const result = await parseUploadedSpreadsheet(parsed.data.filename, parsed.data.contentBase64);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'No fue posible procesar la planilla Excel/CSV.';
      res.status(400).json({ error: message });
    }
  }
);

const importExecuteSchema = z.object({
  filename: z.string().trim().min(1).max(260).default('archivo_importado.xlsx'),
  importType: z.enum([
    'Tarjetero Cardiovascular',
    'Evaluación Pie Diabético',
    'Procedimientos de Podología',
    'Procedimientos de Enfermería',
    'Farmacia / FOFAR',
    'Pacientes',
    'Laboratorio',
    'Atenciones longitudinales',
    'Diagnósticos',
    'Agenda',
    'Prestaciones',
  ]),
  rows: z.array(z.record(z.string(), z.any())).min(1).max(MAX_IMPORT_ROWS),
  institutionId: z.string().min(1).max(80).default('inst-curepto'),
  templateName: z.string().max(160).optional(),
  replaceSynthetic: z.boolean().optional(),
});

app.post(
  '/api/imports/execute',
  requirePerm((r) => r.canImportData),
  importLimiter,
  (req, res) => {
    const parsedBody = importExecuteSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        error: `Carga inválida o excede el límite de ${MAX_IMPORT_ROWS} filas por importación.`,
      });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const { filename, importType, rows, institutionId, templateName, replaceSynthetic } = parsedBody.data;
    if (
      !canAccessInstitution(
        authed.activeUser,
        institutionId === 'ALL' ? (hasNetworkScope(authed.activeUser) ? 'inst-curepto' : 'ALL') : institutionId
      )
    ) {
      res.status(403).json({
        error: 'Acceso denegado: su perfil no está autorizado para importar registros en otro establecimiento.',
      });
      return;
    }

    try {
      const result = executeNominalImport({
        state,
        filename,
        importType,
        rows,
        institutionId,
        templateName,
        replaceSynthetic,
        activeUser: authed.activeUser,
        recomputePatientAndNeeds: (patient) => repo.recomputePatientAndNeeds(patient),
        recomputePatientsBatchAndNeeds: (patients) => repo.recomputePatientsBatchAndNeeds(patients),
      });

      repo.save();
      // H-07: Do not persist raw or sampled non-Tarjetero patient PII in 15-year immutable audit chain
      repo.appendAudit({
        user: authed.activeUser,
        actionType: 'IMPORTACION_MASIVA',
        entityType: 'ImportJob',
        entityId: result.job.id,
        newState: {
          filename: result.job.filename,
          importType,
          insertedCount: result.job.insertedCount,
          updatedCount: result.job.updatedCount,
          errorCount: result.job.errorCount,
          omittedNotInTarjeteroCount: result.omittedNotInTarjeteroCount,
          skippedBlockedCount: result.skippedBlockedCount,
          minimizationActive: result.minimizationSummary.active,
          omittedSensitiveColumns: result.minimizationSummary.omittedSensitiveColumns,
        },
        reason:
          result.omittedNotInTarjeteroCount > 0 || result.skippedBlockedCount > 0
            ? `Importación ${importType}: ${result.omittedNotInTarjeteroCount} omitido(s) fuera de Tarjetero · ${result.skippedBlockedCount} omitido(s) por bloqueo ARCOP`
            : result.minimizationSummary.omittedSensitiveColumns.length > 0
            ? `Importación masiva tipo ${importType} (minimización Ley 21.719 omitió ${result.minimizationSummary.omittedSensitiveColumns.length} columna(s) sensible(s))`
            : `Importación masiva tipo ${importType}`,
        ...authed.reqMeta,
      });

      res.json({
        job: result.job,
        minimizationSummary: result.minimizationSummary,
        skippedBlockedCount: result.skippedBlockedCount,
      });
    } catch (err: unknown) {
      if (err instanceof ImportPolicyError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  }
);

const dataQualityPatchSchema = z.object({
  status: z.enum(['Abierto', 'En revisión', 'Justificado', 'Resuelto']).optional(),
  observation: z.string().max(600).optional(),
});

app.patch(
  '/api/data-quality/:id',
  requirePerm((r) => r.canEditClinical || r.canImportData),
  (req, res) => {
    const parsed = dataQualityPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de actualización de calidad inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const issue = state.dataQualityIssues.find((d) => d.id === req.params.id);
    if (!issue) {
      res.status(404).json({ error: 'Incidencia de calidad no encontrada.' });
      return;
    }
    if (issue.patientId) {
      const dqPatient = state.patients.find((p) => p.id === issue.patientId);
      if (dqPatient && !canAccessPatient(authed.activeUser, dqPatient)) {
        res.status(403).json({
          error: 'Acceso denegado: la incidencia corresponde a otro establecimiento o sector territorial.',
        });
        return;
      }
    }
    const prev = issue.status;
    if (parsed.data.status) issue.status = parsed.data.status;
    if (parsed.data.observation !== undefined) issue.observation = parsed.data.observation;
    issue.resolvedBy = authed.activeUser.fullName;
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'GESTION_CALIDAD_DATOS',
      entityType: 'DataQualityIssue',
      entityId: issue.id,
      previousState: prev,
      newState: issue.status,
      reason: issue.observation,
      ...authed.reqMeta,
    });
    res.json({ issue });
  }
);

const remSnapshotSchema = z.object({
  institutionId: z.string().min(1).max(80).default('inst-curepto'),
  year: z.coerce.number().int().min(2020).max(2100).default(2026),
  cutDate: z.string().min(8).max(30).optional(),
  version: z.string().max(80).default('DEIS-2026-Preliminar'),
  series: z.enum(['REM-A', 'REM-P']).default('REM-P'),
  status: z.enum(['Preliminar', 'En revisión', 'Validado', 'Cerrado']).default('Validado'),
  notes: z.string().max(500).default(''),
});

app.post(
  '/api/rem/snapshots',
  requirePerm((r) => r.canCloseREM),
  (req, res) => {
    const parsed = remSnapshotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para generar corte REM.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    if (!canAccessInstitution(authed.activeUser, parsed.data.institutionId)) {
      res.status(403).json({ error: 'Su perfil no puede generar cortes REM de otro establecimiento.' });
      return;
    }
    const state = repo.getState();
    const snap: REMSnapshot = {
      id: `rem-${crypto.randomUUID().slice(0, 8)}`,
      institutionId: parsed.data.institutionId,
      year: parsed.data.year,
      cutDate: parsed.data.cutDate || state.defaultCutDate,
      version: parsed.data.version,
      series: parsed.data.series,
      status: parsed.data.status,
      validatedBy: authed.activeUser.fullName,
      createdAt: new Date().toISOString(),
      notes: parsed.data.notes,
    };
    state.remSnapshots.unshift(snap);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'GENERACION_CORTE_REM',
      entityType: 'REMSnapshot',
      entityId: snap.id,
      newState: { series: snap.series, cutDate: snap.cutDate, status: snap.status },
      reason: snap.notes || 'Corte estadístico REM',
      ...authed.reqMeta,
    });
    res.json({ snapshot: snap });
  }
);

// P2: Append-only immutable audit logs + SHA-256 verification
app.get(
  '/api/audit',
  requirePerm((r) => r.canViewAudit),
  (req, res) => {
    const limit = Math.min(2000, Math.max(50, Number(req.query.limit || 500)));
    sendJson(req, res, {
      auditLogs: repo.getAuditLogs(limit),
      totalEntries: repo.getAuditTotalCount(),
      verification: repo.verifyAuditChain(),
    });
  }
);

app.get(
  '/api/audit/verify',
  requirePerm((r) => r.canViewAudit),
  (_req, res) => {
    res.json({ verification: repo.verifyAuditChain() });
  }
);

// P1: Server-controlled watermarked & formula-sanitized XLSX export
const serverExportSchema = z.object({
  filename: z.string().trim().min(1).max(160),
  sheetName: z.string().trim().min(1).max(31).default('Datos_PSCV'),
  moduleName: z.string().trim().min(1).max(100),
  exportType: z.string().trim().min(1).max(80),
  rows: z.array(z.record(z.string(), z.any())).max(10000),
  isTemplate: z.boolean().default(false),
});

app.post('/api/exports/xlsx', exportLimiter, async (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const parsed = serverExportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Solicitud de exportación Excel inválida.' });
    return;
  }
  const { filename, sheetName, moduleName, exportType, rows, isTemplate } = parsed.data;

  // Enforce RBAC strictly on server before generating binary
  if (isTemplate) {
    if (!authed.roleDef.canImportData) {
      res.status(403).json({ error: 'Su perfil no está autorizado para descargar plantillas de importación.' });
      return;
    }
  } else if (!authed.roleDef.canExportNominal) {
    res.status(403).json({
      error: 'Su perfil no está autorizado para realizar exportaciones nominales (bloqueo en servidor).',
    });
    return;
  }

  const state = repo.getState();
  const institutionName =
    state.institutions.find((i) => i.id === authed.activeUser.institutionId)?.name ?? 'Hospital de Curepto';

  // Mandatory audit log BEFORE releasing file
  const auditEntry = repo.appendAudit({
    user: authed.activeUser,
    actionType: isTemplate ? 'DESCARGA_PLANTILLA_XLSX' : 'EXPORTACION_NOMINAL_SERVIDOR',
    entityType: moduleName,
    entityId: `${exportType}-${rows.length}`,
    newState: { filename, exportType, recordCount: rows.length, isTemplate },
    reason: isTemplate
      ? `Descarga de plantilla certificada (${filename})`
      : `Exportación nominal generada en servidor con marca de agua y sanitización de fórmulas (${rows.length} registros)`,
    ...authed.reqMeta,
  });

  try {
    const { buffer, contentSha256 } = await buildWatermarkedXlsxBuffer({
      sheetName,
      rows,
      exportedBy: authed.activeUser.fullName,
      userRole: authed.roleDef.name,
      institutionName,
      moduleName,
      exportType,
      operationId: auditEntry.operationId,
      isTemplate,
    });

    const safeFilename = path
      .basename(filename)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.xlsx$/i, '');

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.xlsx"`);
    res.setHeader('X-PSCV-Audit-Operation-Id', auditEntry.operationId);
    res.setHeader('X-PSCV-Content-SHA256', contentSha256);
    res.send(buffer);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al generar archivo Excel seguro.';
    res.status(500).json({ error: message });
  }
});

const rempProcedureRowSchema = z.object({
  tipoCuracionCompleja: z.string().max(200).optional(),
  pacienteDiabetico: z.string().max(60).optional(),
  curacionSimpleAmbulatoria: z.string().max(200).optional(),
  curacionCompleja: z.string().max(200).optional(),
  ayudaTecnicaDescarga: z.string().max(200).optional(),
  ulceraVenosa: z.string().max(200).optional(),
  sexo: z.string().max(20).optional(),
  edad: z.union([z.number(), z.string(), z.null()]).optional(),
});

const rempCoordinateExportSchema = z.object({
  institutionId: z.string().trim().min(1).max(80).optional(),
  sectorId: z.string().trim().max(80).optional(),
  cutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  filename: z.string().trim().min(1).max(160).default('REMP_PSCV_Oficial.xlsx'),
  targetSheetName: z.string().trim().min(1).max(31).default('REMP'),
  templateBase64: z.string().max(15_000_000).optional(),
  templateFilename: z.string().trim().max(160).optional(),
  proceduresRows: z.array(rempProcedureRowSchema).max(10000).optional(),
});

app.post('/api/exports/remp-xlsx', exportLimiter, async (req, res) => {
  const authed = req as unknown as AuthedRequest;
  if (!authed.roleDef.canExportNominal && !authed.roleDef.canCloseREM) {
    res.status(403).json({
      error: 'Su perfil no está autorizado para generar planillas REM-P (bloqueo en servidor).',
    });
    return;
  }

  const parsed = rempCoordinateExportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parámetros inválidos para generar matriz REM-P.' });
    return;
  }

  const {
    institutionId,
    sectorId,
    cutDate,
    filename,
    targetSheetName,
    templateBase64,
    templateFilename,
    proceduresRows,
  } = parsed.data;

  const state = repo.getState();
  const scope = validateWorkspaceScope(authed.activeUser, institutionId, sectorId);
  if (!scope.ok) {
    res.status(403).json({ error: scope.error });
    return;
  }
  const targetInstId = scope.institutionId;
  const scopedSectorId = scope.sectorId;
  const institutionName =
    targetInstId === 'ALL'
      ? 'Toda la Red Servicio de Salud Maule'
      : state.institutions.find((i) => i.id === targetInstId)?.name ?? 'Hospital de Curepto';

  const scopedPatients = state.patients.filter((p) => {
    if (!canAccessPatient(authed.activeUser, p)) return false;
    if (targetInstId !== 'ALL' && p.institutionId !== targetInstId) return false;
    if (scopedSectorId && scopedSectorId !== 'ALL' && p.sectorId !== scopedSectorId) return false;
    return true;
  });

  try {
    let effectiveProcedures: RempProcedureRecord[] = proceduresRows ?? [];
    if (effectiveProcedures.length === 0 && templateBase64) {
      effectiveProcedures = await extractProceduresFromXlsxBase64(templateBase64);
    }

    const matrixResult = computeRempOfficialMatrix(
      scopedPatients,
      cutDate || getCurrentChileIsoDate(),
      effectiveProcedures
    );

    const auditEntry = repo.appendAudit({
      user: authed.activeUser,
      actionType: templateBase64 ? 'INYECCION_PLANTILLA_REMP_XLSX' : 'EXPORTACION_MATRIZ_REMP_XLSX',
      entityType: 'Reportes REM',
      entityId: `REMP-${matrixResult.cutDate}-${matrixResult.activePatientsEvaluated}`,
      newState: {
        cutDate: matrixResult.cutDate,
        activePatientsEvaluated: matrixResult.activePatientsEvaluated,
        proceduresRowsEvaluated: matrixResult.proceduresRowsEvaluated,
        mode: templateBase64 ? 'template_injected' : 'standalone',
        highlights: matrixResult.auditHighlights,
      },
      reason: templateBase64
        ? `Inyección directa de matriz REM-P (filas 12–96, cols C–AG) sobre plantilla ${templateFilename || 'REMP.xlsx'}`
        : `Exportación de matriz REM-P oficial por coordenadas exactas (${matrixResult.activePatientsEvaluated} pacientes activos)`,
      ...authed.reqMeta,
    });

    const { buffer, contentSha256, mode, rowsWritten } = await buildRempCoordinateXlsxBuffer({
      matrixResult,
      exportedBy: authed.activeUser.fullName,
      userRole: authed.roleDef.name,
      institutionName,
      operationId: auditEntry.operationId,
      templateBase64,
      templateFilename,
      targetSheetName,
    });

    const safeFilename = path
      .basename(filename)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/\.xlsx$/i, '');

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.xlsx"`);
    res.setHeader('X-PSCV-Audit-Operation-Id', auditEntry.operationId);
    res.setHeader('X-PSCV-Content-SHA256', contentSha256);
    res.setHeader('X-PSCV-REMP-Mode', mode);
    res.setHeader('X-PSCV-REMP-Rows', String(rowsWritten));
    res.send(buffer);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al generar archivo REM-P.';
    res.status(400).json({ error: message });
  }
});

const serverPatientExportSchema = z.object({
  institutionId: z.string().trim().max(80).optional(),
  sectorId: z.string().trim().max(80).optional(),
  cutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  filename: z.string().trim().min(1).max(160).default('Nomina_PSCV_Oficial.xlsx'),
  patientIds: z.array(z.string().trim().min(1).max(80)).max(10000).optional(),
});

// P3-B: Server-authoritative nominal patient XLSX export (rows built directly from DB, never client-supplied cells)
app.post(
  '/api/exports/patients-xlsx',
  exportLimiter,
  requirePerm(
    (r) => r.canExportNominal && r.canViewClinicalDetail,
    'Su perfil no está autorizado para exportar nóminas clínicas nominales (bloqueo en servidor).'
  ),
  async (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const parsed = serverPatientExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros inválidos para exportación nominal en servidor.' });
      return;
    }

    const state = repo.getState();
    const scope = validateWorkspaceScope(authed.activeUser, parsed.data.institutionId, parsed.data.sectorId);
    if (!scope.ok) {
      res.status(403).json({ error: scope.error });
      return;
    }

    const filterIds = parsed.data.patientIds ? new Set(parsed.data.patientIds) : null;
    const sectorsById = new Map(state.sectors.map((s) => [s.id, s.name]));
    const instById = new Map(state.institutions.map((i) => [i.id, i.name]));

    const candidatePatients = state.patients.filter((p) => {
      if (!canAccessPatient(authed.activeUser, p)) return false;
      if (scope.institutionId !== 'ALL' && p.institutionId !== scope.institutionId) return false;
      if (scope.sectorId && scope.sectorId !== 'ALL' && p.sectorId !== scope.sectorId) return false;
      if (filterIds && !filterIds.has(p.id)) return false;
      return true;
    });
    const rawScopedPatients = candidatePatients.filter((p) => !p.processingBlocked);
    const excludedBlockedCount = candidatePatients.length - rawScopedPatients.length;
    const effectiveCutDate = parsed.data.cutDate;
    const scopedPatients =
      effectiveCutDate && effectiveCutDate !== state.defaultCutDate
        ? rawScopedPatients.map((p) => {
            try {
              return recomputePatientClinicalState(p, effectiveCutDate);
            } catch {
              return p;
            }
          })
        : rawScopedPatients;

    const exportCutDate = effectiveCutDate ?? state.defaultCutDate;
    const rows = scopedPatients.map((p) => {
      const hasDiag = (cat: string) => p.diagnoses.some((d) => d.isActive && d.category === cat);
      const footSummary = evaluateFootScreeningSummary(p, exportCutDate);
      const retinalSummary = evaluateRetinalScreeningSummary(p, exportCutDate);
      return {
        ID_Interno: p.id,
        ID_SISMAULE_Seudonimizado: p.externalEhrId,
        Nombre_Completo: p.fullName,
        RUT_Enmascarado: p.rutMasked,
        Edad: p.age,
        Sexo: p.sex,
        Establecimiento: instById.get(p.institutionId) || p.institutionId,
        Sector: sectorsById.get(p.sectorId) || p.sectorName,
        Ruralidad: p.rurality,
        Estado_PSCV: p.programStatus,
        Bloqueo_Tratamiento_ARCOP: p.processingBlocked ? 'Sí' : 'No',
        HTA: hasDiag('HTA') ? 'Sí' : 'No',
        DM2: hasDiag('DM2') ? 'Sí' : 'No',
        Dislipidemia: hasDiag('DLP') ? 'Sí' : 'No',
        ERC: hasDiag('ERC') ? 'Sí' : 'No',
        Riesgo_CV: p.cvRisk.recordedRisk,
        ECICEP: p.ecicep.stratum,
        Ultimo_Control: p.lastContactAt ? p.lastContactAt.slice(0, 10) : 'Sin control',
        Proximo_Control: p.nextControlAt ? p.nextControlAt.slice(0, 10) : 'Sin programar',
        Compensacion_HTA: p.htaCompensated,
        Compensacion_DM2: p.dm2Compensated,
        Compensacion_LDL: p.ldlCompensated,
        Etapa_Renal_KDIGO: `${p.renal.gStage}/${p.renal.aStage}`,
        Evaluacion_Pie_Diabetico:
          footSummary.state === 'Vigente'
            ? `Vigente (${footSummary.riskLabel})`
            : footSummary.state === 'Vencida'
            ? `Vencida (${footSummary.riskLabel})`
            : 'Sin registro',
        Fecha_Pie_Diabetico: footSummary.assessedAt ? footSummary.assessedAt.slice(0, 10) : 'Sin fecha',
        Fondo_de_Ojo: retinalSummary.statusLabel,
        Fecha_Fondo_de_Ojo: retinalSummary.examDate ? retinalSummary.examDate.slice(0, 10) : 'Sin fecha',
        Responsable: p.responsibleName,
      };
    });

    const institutionName =
      scope.institutionId === 'ALL'
        ? 'Red Servicio de Salud Maule'
        : instById.get(scope.institutionId) ?? 'Hospital de Curepto';

    const auditEntry = repo.appendAudit({
      user: authed.activeUser,
      actionType: 'EXPORTACION_NOMINAL_SERVIDOR_VERIFICADA',
      entityType: 'Pacientes',
      entityId: `PATIENTS-XLSX-${rows.length}`,
      newState: {
        filename: parsed.data.filename,
        institutionId: scope.institutionId,
        sectorId: scope.sectorId,
        cutDate: effectiveCutDate ?? state.defaultCutDate,
        recordCount: rows.length,
        serverAuthoritative: true,
      },
      reason: `Exportación nominal autoritativa desde servidor (${rows.length} pacientes autorizados en alcance territorial)`,
      ...authed.reqMeta,
    });

    try {
      const { buffer, contentSha256 } = await buildWatermarkedXlsxBuffer({
        sheetName: 'Nomina_PSCV',
        rows,
        exportedBy: authed.activeUser.fullName,
        userRole: authed.roleDef.name,
        institutionName,
        moduleName: 'Pacientes',
        exportType: 'NOMINA_PACIENTES_SERVIDOR',
        operationId: auditEntry.operationId,
        isTemplate: false,
      });

      const safeFilename = path
        .basename(parsed.data.filename)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/\.xlsx$/i, '');

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.xlsx"`);
      res.setHeader('X-PSCV-Audit-Operation-Id', auditEntry.operationId);
      res.setHeader('X-PSCV-Content-SHA256', contentSha256);
      res.setHeader('X-PSCV-Excluded-Blocked', String(excludedBlockedCount));
      res.send(buffer);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al generar nómina Excel segura.';
      res.status(500).json({ error: message });
    }
  }
);

const auditExportSchema = z.object({
  exportType: z.string().trim().min(1).max(80).default('EXPORT'),
  recordCount: z.coerce.number().int().min(0).max(100000).default(0),
  moduleName: z.string().trim().min(1).max(100).default('NominaPacientes'),
});

app.post(
  '/api/audit/export',
  requirePerm(
    (r) => r.canExportNominal || r.canCloseREM,
    'Su perfil no está autorizado para registrar o ejecutar exportaciones institucionales.'
  ),
  (req, res) => {
    const parsed = auditExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Metadatos de exportación inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const { exportType, recordCount, moduleName } = parsed.data;
    const isRemReport = exportType.toUpperCase().includes('REM');
    if (!isRemReport && !authed.roleDef.canExportNominal) {
      res.status(403).json({
        error: 'Su perfil solo está autorizado a auditar reportes estadísticos REM agregados, no exportaciones nominales.',
      });
      return;
    }
    const entry = repo.appendAudit({
      user: authed.activeUser,
      actionType: isRemReport ? 'EXPORTACION_REPORTE_REM' : 'EXPORTACION_NOMINAL',
      entityType: moduleName,
      entityId: `${exportType}-${recordCount}`,
      newState: { exportType, recordCount, moduleName },
      reason: `Exportación autorizada (${recordCount} registros desde ${moduleName})`,
      ...authed.reqMeta,
    });
    res.json({ ok: true, auditEntry: entry });
  }
);

const ROLE_CODE_VALUES = [
  'ADMIN_INSTITUCIONAL',
  'DIRECCION',
  'REFERENTE_PSCV',
  'MEDICO',
  'ENFERMERIA',
  'NUTRICIONISTA',
  'PODOLOGIA',
  'QUIMICO_FARMACEUTICO',
  'PROFESIONAL_ECICEP',
  'SOME',
  'ESTADISTICA',
  'AUDITOR',
  'CONSULTA_AUTORIZADA',
] as const;

const userCreateSchema = z.object({
  fullName: z.string().trim().min(3, 'Ingrese el nombre completo (mín. 3 caracteres).').max(120),
  email: z.string().trim().email('Ingrese un correo institucional válido.').max(160),
  roleCode: z.enum(ROLE_CODE_VALUES),
  institutionId: z.string().trim().min(1, 'Seleccione un establecimiento.').max(80),
  sectorId: z.string().trim().max(80).nullable().optional(),
  password: z.string().min(8, 'La contraseña debe tener entre 8 y 128 caracteres.').max(128),
  isActive: z.boolean().optional(),
});

app.post(
  '/api/users',
  requirePerm((r) => r.canManageUsers),
  (req, res) => {
    const parsed = userCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Datos de creación de usuario inválidos.';
      res.status(400).json({ error: firstIssue });
      return;
    }

    const policyCheck = validatePasswordPolicy(parsed.data.password);
    if (!policyCheck.ok) {
      res.status(400).json({ error: policyCheck.error });
      return;
    }

    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();

    const institution = state.institutions.find((inst) => inst.id === parsed.data.institutionId);
    if (!institution) {
      res.status(400).json({ error: 'El establecimiento seleccionado no existe.' });
      return;
    }

    if (!canAccessInstitution(authed.activeUser, institution.id)) {
      res.status(403).json({
        error: 'Acceso denegado: no puede crear usuarios en un establecimiento fuera de su alcance.',
      });
      return;
    }

    const normalizedSectorId =
      parsed.data.sectorId && parsed.data.sectorId.trim().length > 0
        ? parsed.data.sectorId.trim()
        : null;
    if (normalizedSectorId) {
      const sector = state.sectors.find(
        (s) => s.id === normalizedSectorId && s.institutionId === institution.id
      );
      if (!sector) {
        res.status(400).json({
          error: 'El sector territorial seleccionado no pertenece al establecimiento indicado.',
        });
        return;
      }
    }

    if (authed.activeUser.sectorId && normalizedSectorId !== authed.activeUser.sectorId) {
      res.status(403).json({
        error: 'Acceso denegado: su cuenta solo puede crear usuarios dentro de su sector territorial asignado.',
      });
      return;
    }

    // P0: Prevent horizontal/vertical privilege escalation into network-wide scope
    const wouldGrantNetworkScope = hasNetworkScope({
      roleCode: parsed.data.roleCode,
      sectorId: normalizedSectorId,
    });
    if (wouldGrantNetworkScope && !hasNetworkScope(authed.activeUser)) {
      res.status(403).json({
        error:
          'Acceso denegado: un administrador con alcance acotado no puede crear usuarios con visibilidad global de red sin sector asignado.',
      });
      return;
    }
    if (
      parsed.data.roleCode === 'ADMIN_INSTITUCIONAL' &&
      authed.activeUser.roleCode !== 'ADMIN_INSTITUCIONAL'
    ) {
      res.status(403).json({
        error: 'Solo un Administrador Institucional puede crear otras cuentas con rol Administrador Institucional.',
      });
      return;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const duplicate = state.users.find((u) => u.email.trim().toLowerCase() === normalizedEmail);
    if (duplicate) {
      res.status(409).json({
        error: 'Ya existe una cuenta registrada con ese correo institucional.',
      });
      return;
    }

    const newUser: UserAccount = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      institutionId: institution.id,
      roleCode: parsed.data.roleCode,
      sectorId: normalizedSectorId,
      fullName: parsed.data.fullName.trim(),
      email: normalizedEmail,
      isActive: parsed.data.isActive ?? true,
      mfaEnabled: false,
      lastLoginAt: '',
      sessionVersion: 1,
    };

    state.users.push(newUser);
    state.authCredentials = state.authCredentials || {};
    state.authCredentials[newUser.id] = hashPassword(parsed.data.password);
    repo.save();

    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CREACION_USUARIO',
      entityType: 'UserAccount',
      entityId: newUser.id,
      previousState: null,
      newState: {
        id: newUser.id,
        fullName: newUser.fullName,
        email: newUser.email,
        roleCode: newUser.roleCode,
        institutionId: newUser.institutionId,
        sectorId: newUser.sectorId,
        isActive: newUser.isActive,
      },
      reason: `Creación administrativa de cuenta institucional (${ROLES_CATALOG[newUser.roleCode].name})`,
      ...authed.reqMeta,
    });

    res.status(201).json({ user: newUser });
  }
);

const VALID_ROLE_CODES = Object.keys(ROLES_CATALOG) as [RoleCode, ...RoleCode[]];

const userPatchSchema = z.object({
  isActive: z.boolean().optional(),
  mfaEnabled: z.boolean().optional(),
  resetMfa: z.boolean().optional(),
  sectorId: z.string().max(80).nullable().optional(),
  roleCode: z.enum(VALID_ROLE_CODES).optional(),
});

app.patch(
  '/api/users/:id',
  requirePerm((r) => r.canManageUsers),
  (req, res) => {
    const parsed = userPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos de actualización de usuario inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const targetUser = state.users.find((u) => u.id === req.params.id);
    if (!targetUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, targetUser.institutionId)) {
      res.status(403).json({
        error: 'Acceso denegado: no puede administrar usuarios pertenecientes a otro establecimiento.',
      });
      return;
    }
    if (
      parsed.data.isActive === false &&
      targetUser.roleCode === 'ADMIN_INSTITUCIONAL' &&
      targetUser.isActive
    ) {
      const otherActiveAdmins = state.users.filter(
        (u) => u.id !== targetUser.id && u.roleCode === 'ADMIN_INSTITUCIONAL' && u.isActive
      );
      if (otherActiveAdmins.length === 0) {
        res.status(400).json({
          error: 'No se puede desactivar el último Administrador Institucional activo del sistema.',
        });
        return;
      }
    }

    if (parsed.data.roleCode && parsed.data.roleCode !== targetUser.roleCode) {
      if (
        (parsed.data.roleCode === 'ADMIN_INSTITUCIONAL' || targetUser.roleCode === 'ADMIN_INSTITUCIONAL') &&
        authed.activeUser.roleCode !== 'ADMIN_INSTITUCIONAL'
      ) {
        res.status(403).json({
          error: 'Solo un Administrador Institucional puede asignar o modificar cuentas de Administrador Institucional.',
        });
        return;
      }
      if (targetUser.roleCode === 'ADMIN_INSTITUCIONAL' && targetUser.isActive) {
        const otherActiveAdmins = state.users.filter(
          (u) => u.id !== targetUser.id && u.roleCode === 'ADMIN_INSTITUCIONAL' && u.isActive
        );
        if (otherActiveAdmins.length === 0) {
          res.status(400).json({
            error: 'No se puede cambiar el rol del último Administrador Institucional activo del sistema.',
          });
          return;
        }
      }
      const nextSector = parsed.data.sectorId !== undefined ? parsed.data.sectorId : targetUser.sectorId;
      if (
        hasNetworkScope({ roleCode: parsed.data.roleCode, sectorId: nextSector }) &&
        !hasNetworkScope(authed.activeUser)
      ) {
        res.status(403).json({
          error: 'Acceso denegado: no puede asignar un rol con alcance de red superior a su propio alcance.',
        });
        return;
      }
    }

    const prev = {
      isActive: targetUser.isActive,
      mfaEnabled: targetUser.mfaEnabled,
      sectorId: targetUser.sectorId,
      roleCode: targetUser.roleCode,
    };
    if (typeof parsed.data.isActive === 'boolean') {
      targetUser.isActive = parsed.data.isActive;
      if (!targetUser.isActive) {
        targetUser.sessionVersion = (targetUser.sessionVersion ?? 1) + 1;
        sessionManager.revokeAllForUser(targetUser.id);
      }
    }
    if (parsed.data.roleCode && parsed.data.roleCode !== targetUser.roleCode) {
      targetUser.roleCode = parsed.data.roleCode;
    }
    if (parsed.data.resetMfa) {
      state.mfaSecrets = state.mfaSecrets || {};
      delete state.mfaSecrets[targetUser.id];
      targetUser.mfaEnabled = false;
      targetUser.sessionVersion = (targetUser.sessionVersion ?? 1) + 1;
      sessionManager.revokeAllForUser(targetUser.id);
    } else if (typeof parsed.data.mfaEnabled === 'boolean') {
      targetUser.mfaEnabled = parsed.data.mfaEnabled;
    }
    if (parsed.data.sectorId !== undefined) {
      if (authed.activeUser.sectorId && parsed.data.sectorId !== authed.activeUser.sectorId) {
        res.status(403).json({
          error: 'Acceso denegado: no puede reasignar un usuario fuera de su propio sector territorial.',
        });
        return;
      }
      const wouldEscalateToNetwork = hasNetworkScope({
        roleCode: targetUser.roleCode,
        sectorId: parsed.data.sectorId,
      });
      if (wouldEscalateToNetwork && !hasNetworkScope(authed.activeUser)) {
        res.status(403).json({
          error:
            'Acceso denegado: no puede eliminar la restricción de sector para otorgar visibilidad de red superior a su propio alcance.',
        });
        return;
      }
      targetUser.sectorId = parsed.data.sectorId;
    }
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: parsed.data.resetMfa ? 'RESET_MFA_USUARIO' : 'ADMINISTRACION_USUARIO',
      entityType: 'UserAccount',
      entityId: targetUser.id,
      previousState: prev,
      newState: {
        isActive: targetUser.isActive,
        mfaEnabled: targetUser.mfaEnabled,
        sectorId: targetUser.sectorId,
        roleCode: targetUser.roleCode,
        mfaReset: Boolean(parsed.data.resetMfa),
      },
      reason: parsed.data.resetMfa
        ? 'Restablecimiento administrativo de segundo factor TOTP (MFA) y revocación de sesiones'
        : 'Actualización de rol, estado o MFA de usuario institucional',
      ...authed.reqMeta,
    });
    res.json({ user: targetUser });
  }
);

const ALLOWED_MODULE_ENUM = ALL_MODULE_KEYS as [string, ...string[]];

const roleUpdateSchema = z.object({
  description: z.string().trim().min(5).max(300).optional(),
  canEditClinical: z.boolean().optional(),
  canManageAppointments: z.boolean().optional(),
  canExportNominal: z.boolean().optional(),
  canManageRules: z.boolean().optional(),
  canImportData: z.boolean().optional(),
  canViewAudit: z.boolean().optional(),
  canManageUsers: z.boolean().optional(),
  canCloseREM: z.boolean().optional(),
  canViewClinicalDetail: z.boolean().optional(),
  allowedModules: z.array(z.enum(ALLOWED_MODULE_ENUM)).min(1).max(40).optional(),
});

app.patch(
  '/api/roles/:code',
  requirePerm((r) => r.canManageUsers),
  (req, res) => {
    const rawCode = String(req.params.code || '').trim();
    if (!Object.prototype.hasOwnProperty.call(ROLES_CATALOG, rawCode)) {
      res.status(404).json({ error: 'Perfil de rol no encontrado.' });
      return;
    }
    const roleCode = rawCode as RoleCode;
    const parsed = roleUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de configuración del perfil de rol inválidos.' });
      return;
    }

    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const prevEffective = buildEffectiveRoleDefinition(roleCode, state.roleOverrides?.[roleCode]);

    if (roleCode === 'ADMIN_INSTITUCIONAL' && authed.activeUser.roleCode !== 'ADMIN_INSTITUCIONAL') {
      res.status(403).json({
        error: 'Solo un Administrador Institucional puede modificar el perfil de Administrador Institucional.',
      });
      return;
    }
    if (
      typeof parsed.data.canManageUsers === 'boolean' &&
      parsed.data.canManageUsers !== prevEffective.canManageUsers &&
      authed.activeUser.roleCode !== 'ADMIN_INSTITUCIONAL'
    ) {
      res.status(403).json({
        error: 'Solo un Administrador Institucional puede otorgar o revocar el permiso de administración de usuarios y roles.',
      });
      return;
    }

    state.roleOverrides = state.roleOverrides || {};
    const currentOverride: RoleOverrideRecord = { ...(state.roleOverrides[roleCode] || {}) };
    if (typeof parsed.data.description === 'string') currentOverride.description = parsed.data.description;
    if (typeof parsed.data.canEditClinical === 'boolean') currentOverride.canEditClinical = parsed.data.canEditClinical;
    if (typeof parsed.data.canManageAppointments === 'boolean')
      currentOverride.canManageAppointments = parsed.data.canManageAppointments;
    if (typeof parsed.data.canExportNominal === 'boolean')
      currentOverride.canExportNominal = parsed.data.canExportNominal;
    if (typeof parsed.data.canManageRules === 'boolean') currentOverride.canManageRules = parsed.data.canManageRules;
    if (typeof parsed.data.canImportData === 'boolean') currentOverride.canImportData = parsed.data.canImportData;
    if (typeof parsed.data.canViewAudit === 'boolean') currentOverride.canViewAudit = parsed.data.canViewAudit;
    if (typeof parsed.data.canManageUsers === 'boolean') currentOverride.canManageUsers = parsed.data.canManageUsers;
    if (typeof parsed.data.canCloseREM === 'boolean') currentOverride.canCloseREM = parsed.data.canCloseREM;
    if (typeof parsed.data.canViewClinicalDetail === 'boolean')
      currentOverride.canViewClinicalDetail = parsed.data.canViewClinicalDetail;
    if (Array.isArray(parsed.data.allowedModules)) {
      currentOverride.allowedModules = sanitizeAllowedModules(roleCode, parsed.data.allowedModules);
    }

    const nextEffective = buildEffectiveRoleDefinition(roleCode, currentOverride);
    if (!nextEffective.isCustomized) {
      delete state.roleOverrides[roleCode];
    } else {
      state.roleOverrides[roleCode] = {
        description: nextEffective.description,
        canEditClinical: nextEffective.canEditClinical,
        canManageAppointments: nextEffective.canManageAppointments,
        canExportNominal: nextEffective.canExportNominal,
        canManageRules: nextEffective.canManageRules,
        canImportData: nextEffective.canImportData,
        canViewAudit: nextEffective.canViewAudit,
        canManageUsers: nextEffective.canManageUsers,
        canCloseREM: nextEffective.canCloseREM,
        canViewClinicalDetail: nextEffective.canViewClinicalDetail,
        allowedModules: nextEffective.allowedModules,
      };
    }

    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_PERFIL_ROL',
      entityType: 'RoleDefinition',
      entityId: roleCode,
      previousState: prevEffective,
      newState: nextEffective,
      reason: `Configuración de perfil RBAC y acceso a módulos para rol ${nextEffective.name}`,
      ...authed.reqMeta,
    });

    res.json({
      role: nextEffective,
      rolesCatalog: mergeRolesCatalog(state.roleOverrides),
    });
  }
);

app.post(
  '/api/roles/:code/reset',
  requirePerm((r) => r.canManageUsers),
  (req, res) => {
    const rawCode = String(req.params.code || '').trim();
    if (!Object.prototype.hasOwnProperty.call(ROLES_CATALOG, rawCode)) {
      res.status(404).json({ error: 'Perfil de rol no encontrado.' });
      return;
    }
    const roleCode = rawCode as RoleCode;
    const authed = req as unknown as AuthedRequest;
    if (roleCode === 'ADMIN_INSTITUCIONAL' && authed.activeUser.roleCode !== 'ADMIN_INSTITUCIONAL') {
      res.status(403).json({
        error: 'Solo un Administrador Institucional puede restaurar el perfil de Administrador Institucional.',
      });
      return;
    }
    const state = repo.getState();
    const prevEffective = buildEffectiveRoleDefinition(roleCode, state.roleOverrides?.[roleCode]);
    if (state.roleOverrides) {
      delete state.roleOverrides[roleCode];
    }
    const nextEffective = buildEffectiveRoleDefinition(roleCode, null);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'RESTAURACION_PERFIL_ROL',
      entityType: 'RoleDefinition',
      entityId: roleCode,
      previousState: prevEffective,
      newState: nextEffective,
      reason: `Restauración de perfil RBAC y módulos predeterminados para rol ${nextEffective.name}`,
      ...authed.reqMeta,
    });

    res.json({
      role: nextEffective,
      rolesCatalog: mergeRolesCatalog(state.roleOverrides),
    });
  }
);

const userPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

app.post(
  '/api/users/:id/password',
  requirePerm((r) => r.canManageUsers),
  (req, res) => {
    const parsed = userPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'La contraseña asignada debe tener entre 8 y 128 caracteres.' });
      return;
    }
    const policyCheck = validatePasswordPolicy(parsed.data.newPassword);
    if (!policyCheck.ok) {
      res.status(400).json({ error: policyCheck.error });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const targetUser = state.users.find((u) => u.id === req.params.id);
    if (!targetUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, targetUser.institutionId)) {
      res.status(403).json({
        error: 'Acceso denegado: no puede restablecer credenciales de usuarios de otro establecimiento.',
      });
      return;
    }
    if (targetUser.roleCode === 'ADMIN_INSTITUCIONAL' && getEnvAdminPasscode()) {
      res.status(400).json({
        error: 'El Administrador Institucional utiliza ADMIN_PASSCODE desde variables de entorno del servidor.',
      });
      return;
    }

    state.authCredentials = state.authCredentials || {};
    state.authCredentials[targetUser.id] = hashPassword(parsed.data.newPassword);
    targetUser.sessionVersion = (targetUser.sessionVersion ?? 1) + 1;
    sessionManager.revokeAllForUser(targetUser.id);
    accountLockout.clear([targetUser.email, targetUser.id]);
    state.authLockouts = accountLockout.snapshot();
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ASIGNACION_CLAVE_USUARIO',
      entityType: 'UserAccount',
      entityId: targetUser.id,
      reason: 'Asignación o restablecimiento de clave institucional y revocación de sesiones previas',
      ...authed.reqMeta,
    });
    res.json({ ok: true, user: targetUser });
  }
);

app.get(
  '/api/fhir/Patient/:id',
  requirePerm(
    (r) => r.canViewClinicalDetail,
    'El perfil SOME no está autorizado para consultar recursos clínicos detallados HL7 FHIR.'
  ),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const patient = repo.getState().patients.find((p) => p.id === req.params.id);
    if (!assertPatientAccess(authed, patient, res)) return;
    if (!assertPatientNotProcessingBlocked(patient, res, 'la interoperabilidad HL7 FHIR')) return;
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'CONSULTA_FHIR_PACIENTE',
      entityType: 'FHIRBundle',
      entityId: patient.id,
      reason: 'Consulta interoperable HL7 FHIR R4 de ficha clínica individual',
      ...authed.reqMeta,
    });
    res.json(mapPatientToFhirBundle(patient));
  }
);

const copilotQuerySchema = z.object({
  question: z.string().trim().min(3).max(1200),
  institutionId: z.string().max(80).default('inst-curepto'),
  sectorId: z.string().max(80).default('ALL'),
  cutDate: z.string().max(30).optional(),
});

app.post(
  '/api/copilot/query',
  requirePerm(
    (r) => r.canViewClinicalDetail,
    'Su perfil no cuenta con autorización para consultar PSCV Copilot (control de acceso a inteligencia sanitaria).'
  ),
  copilotLimiter,
  async (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const parsed = copilotQuerySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Ingrese una consulta válida de entre 3 y 1.200 caracteres para PSCV Copilot.' });
      return;
    }
    const state = repo.getState();
    const copilotScope = validateWorkspaceScope(
      authed.activeUser,
      parsed.data.institutionId,
      parsed.data.sectorId
    );
    if (!copilotScope.ok) {
      res.status(403).json({ error: copilotScope.error });
      return;
    }
    const policy = state.privacyPolicy;

    // P1: DLP check on free-text user question before storing in audit (always enforced)
    const dlpScan = scanAndSanitizeForDlp(
      parsed.data.question,
      state.patients.map((p) => p.fullName)
    );

    if (dlpScan.hasFindings && policy.dlpMode === 'BLOQUEAR') {
      const detectedTypes = Array.from(new Set(dlpScan.findings.map((f) => f.label)));
      repo.appendAudit({
        user: authed.activeUser,
        actionType: 'BLOQUEO_DLP_COPILOT',
        entityType: 'Copilot',
        entityId: 'dlp-shield',
        newState: { detectedTypes, findingsCount: dlpScan.findings.length },
        reason: `Filtro DLP bloqueó consulta por detección de: ${detectedTypes.join(', ')}`,
        ...authed.reqMeta,
      });
      res.status(422).json({
        error: `Consulta bloqueada por protección DLP (Ley 21.719 / Ley 20.584): se detectaron posibles datos identificatorios (${detectedTypes.join(
          ', '
        )}). Formule la pregunta solo en términos estadísticos agregados sin nombres, RUT ni teléfonos.`,
        dlpBlocked: true,
        detectedTypes,
      });
      return;
    }

    const sanitizedQuestion = dlpScan.redactedText;

    try {
      const result = await queryPscvCopilot({
        question: sanitizedQuestion,
        state,
        institutionId: copilotScope.institutionId,
        sectorId: copilotScope.sectorId,
        cutDate: parsed.data.cutDate || getCurrentChileIsoDate(),
        allowExternalAi: deploymentConfig.offlineIntranetMode ? false : policy.allowExternalAi,
        preferLocalDeterministic: true,
      });
      const detectedTypes = Array.from(new Set(dlpScan.findings.map((f) => f.label)));
      repo.appendAudit({
        user: authed.activeUser,
        actionType: 'CONSULTA_COPILOT_IA',
        entityType: 'Copilot',
        entityId:
          result.modoMotor === 'deterministico_local'
            ? `motor-deterministico-v${result.versionMotor ?? '3.0.0'}`
            : 'gemini-4-hydrogen',
        newState: dlpScan.hasFindings
          ? {
              modoMotor: result.modoMotor ?? 'deterministico_local',
              dlpMode: 'REDACTAR',
              redactedCount: dlpScan.findings.length,
              detectedTypes,
            }
          : {
              modoMotor: result.modoMotor ?? 'deterministico_local',
              dlpMode: policy.dlpMode,
              cleanPrompt: true,
            },
        reason: `Consulta agregada determinística local (${sanitizedQuestion.slice(0, 80)})`,
        ...authed.reqMeta,
      });
      res.json({
        result,
        dlpNotice: dlpScan.hasFindings
          ? {
              mode: 'REDACTAR',
              redactedCount: dlpScan.findings.length,
              detectedTypes,
            }
          : null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error al consultar PSCV Copilot.';
      res.status(502).json({ error: message });
    }
  }
);

// P2: Privacy Governance Policy, ARCOP Rights & Ley 21.663 / 21.719 Incident Management
const privacyPolicyPatchSchema = z.object({
  allowExternalAi: z.boolean().optional(),
  dlpMode: z.enum(['BLOQUEAR', 'REDACTAR']).optional(),
  minimizeSensitiveExcelColumns: z.boolean().optional(),
  retentionYears: z.coerce.number().int().min(15).max(30).optional(),
  legalBasisSummary: z.string().trim().min(10).max(600).optional(),
  dpoContact: z.string().trim().min(4).max(160).optional(),
  internationalTransferNotice: z.string().trim().min(10).max(500).optional(),
});

app.get(
  '/api/governance/privacy',
  requirePerm((r) => r.canViewAudit || r.canManageRules || r.canManageUsers),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const auditVerification = repo.verifyAuditChain();

    if (!auditVerification.valid) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const alertId = `notif-audit-tamper-${todayKey}`;
      if (!state.notifications.some((n) => n.id === alertId)) {
        state.notifications.unshift({
          id: alertId,
          title: 'Alerta crítica: ruptura detectada en cadena de auditoría SHA-256',
          message: `Verificación forense falló en la secuencia #${auditVerification.brokenAtSequence ?? 'desconocida'}. Revise inmediatamente la integridad del registro de auditoría.`,
          severity: 'critical',
          createdAt: new Date().toISOString(),
          isRead: false,
          targetModule: 'auditoria',
        });
        repo.save();
      }
    }

    res.json({
      privacyPolicy: deploymentConfig.offlineIntranetMode
        ? { ...state.privacyPolicy, allowExternalAi: false }
        : state.privacyPolicy,
      arcopRequests: state.arcopRequests.filter((a) =>
        canAccessInstitution(authed.activeUser, a.institutionId || 'inst-curepto')
      ),
      securityIncidents: state.securityIncidents.filter((inc) =>
        canAccessInstitution(authed.activeUser, inc.institutionId || 'inst-curepto')
      ),
      ratRecords: (state.ratRecords ?? []).filter((r) =>
        canAccessInstitution(authed.activeUser, r.institutionId || 'inst-curepto')
      ),
      dpiaAssessments: (state.dpiaAssessments ?? []).filter((d) =>
        canAccessInstitution(authed.activeUser, d.institutionId || 'inst-curepto')
      ),
      auditVerification,
      securityPosture: getSecurityPostureSummary(),
    });
  }
);

app.patch(
  '/api/governance/privacy',
  requirePerm(
    (r) => r.code === 'ADMIN_INSTITUCIONAL' || r.code === 'REFERENTE_PSCV' || r.canManageUsers,
    'Solo Administración Institucional o Referente PSCV pueden modificar políticas de privacidad.'
  ),
  (req, res) => {
    const parsed = privacyPolicyPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de política de privacidad inválidos (retención mínima legal: 15 años).' });
      return;
    }
    if (deploymentConfig.offlineIntranetMode && parsed.data.allowExternalAi === true) {
      res.status(400).json({
        error: 'No se puede habilitar IA Externa mientras el servidor opere en Modo Intranet Sin Conexión.',
      });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const prev = { ...state.privacyPolicy };
    state.privacyPolicy = {
      ...state.privacyPolicy,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
      updatedBy: authed.activeUser.fullName,
    };
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_POLITICA_PRIVACIDAD',
      entityType: 'PrivacyGovernanceConfig',
      entityId: 'ley-21719-policy',
      previousState: prev,
      newState: state.privacyPolicy,
      reason: 'Actualización de controles de privacidad, DLP y minimización (Leyes 21.719 / 20.584)',
      ...authed.reqMeta,
    });
    res.json({ privacyPolicy: state.privacyPolicy });
  }
);

const arcopCreateSchema = z.object({
  patientId: z.string().max(80).nullable().optional(),
  requesterName: z.string().trim().min(3).max(160),
  requesterRutMasked: z.string().trim().min(4).max(30),
  rightType: z.enum(['Acceso', 'Rectificación', 'Cancelación / Supresión', 'Oposición', 'Portabilidad']),
  description: z.string().trim().min(5).max(800),
});

app.post(
  '/api/governance/arcop',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const parsed = arcopCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Complete todos los campos requeridos para registrar la solicitud ARCOP.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const linkedPatient = parsed.data.patientId
      ? state.patients.find((p) => p.id === parsed.data.patientId)
      : null;

    if (parsed.data.patientId && !linkedPatient) {
      res.status(404).json({ error: 'Paciente vinculado no encontrado.' });
      return;
    }
    if (linkedPatient && !canAccessPatient(authed.activeUser, linkedPatient)) {
      res.status(403).json({
        error: 'Acceso denegado: no puede registrar una solicitud ARCOP sobre un paciente de otro establecimiento o sector.',
      });
      return;
    }

    const submittedAt = new Date().toISOString().slice(0, 10);
    // Ley 21.719 grants 30 Chilean business days (días hábiles) to respond to ARCOP requests
    const dueDate = addChileanBusinessDaysIso(submittedAt, 30);
    const requestId = `arcop-${crypto.randomUUID().slice(0, 8)}`;
    const shouldBlockProcessing =
      Boolean(linkedPatient) &&
      (parsed.data.rightType === 'Oposición' || parsed.data.rightType === 'Rectificación');

    if (linkedPatient && shouldBlockProcessing) {
      linkedPatient.processingBlocked = true;
      linkedPatient.processingBlockReason = `Bloqueo temporal Ley N° 21.719 por solicitud de ${parsed.data.rightType} (${requestId})`;
      linkedPatient.processingBlockArcopId = requestId;
    }

    const request: ArcopRequest = {
      id: requestId,
      institutionId: linkedPatient?.institutionId || authed.activeUser.institutionId,
      patientId: linkedPatient?.id ?? null,
      requesterName: parsed.data.requesterName,
      requesterRutMasked: parsed.data.requesterRutMasked,
      rightType: parsed.data.rightType,
      description: parsed.data.description,
      status: 'Recibida',
      submittedAt,
      dueDate,
      extendedDueDate: null,
      extensionReason: '',
      technicalBlockApplied: shouldBlockProcessing,
      resolvedAt: null,
      resolutionNotes:
        parsed.data.rightType === 'Cancelación / Supresión'
          ? 'Nota legal automática: evaluar conservación obligatoria de ficha clínica por 15 años (Ley 20.584 / DS 41 MINSAL).'
          : shouldBlockProcessing
          ? 'Bloqueo temporal de tratamiento activado automáticamente mientras se evalúa la solicitud (Ley N° 21.719).'
          : '',
      handledBy: authed.activeUser.fullName,
    };
    state.arcopRequests.unshift(request);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'REGISTRO_SOLICITUD_ARCOP',
      entityType: 'ArcopRequest',
      entityId: request.id,
      newState: {
        rightType: request.rightType,
        dueDate: request.dueDate,
        status: request.status,
        technicalBlockApplied: request.technicalBlockApplied,
      },
      reason: `Solicitud de derecho ${request.rightType} bajo Ley N° 21.719 (plazo 30 días hábiles: ${dueDate})`,
      ...authed.reqMeta,
    });
    res.json({ request });
  }
);

const arcopPatchSchema = z.object({
  status: z.enum(['Recibida', 'En evaluación', 'Resuelta', 'Rechazada por obligación clínica (DS 41)']).optional(),
  resolutionNotes: z.string().max(800).optional(),
  extendBusinessDays: z.boolean().optional(),
  extensionReason: z.string().trim().max(400).optional(),
});

app.patch(
  '/api/governance/arcop/:id',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const parsed = arcopPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para actualizar solicitud ARCOP.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const item = state.arcopRequests.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Solicitud ARCOP no encontrada.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, item.institutionId || 'inst-curepto')) {
      res.status(403).json({ error: 'Acceso denegado: la solicitud ARCOP pertenece a otro establecimiento.' });
      return;
    }
    const prev = { status: item.status, extendedDueDate: item.extendedDueDate ?? null };

    if (parsed.data.extendBusinessDays && !item.extendedDueDate) {
      item.extendedDueDate = addChileanBusinessDaysIso(item.dueDate, 30);
      item.extensionReason =
        parsed.data.extensionReason ||
        'Prórroga legal fundada por 30 días hábiles adicionales conforme art. 11 Ley N° 21.719.';
    }

    if (parsed.data.status) {
      item.status = parsed.data.status;
      if (item.status === 'Resuelta' || item.status === 'Rechazada por obligación clínica (DS 41)') {
        item.resolvedAt = new Date().toISOString().slice(0, 10);
        if (item.patientId) {
          const linkedPatient = state.patients.find((p) => p.id === item.patientId);
          if (linkedPatient && linkedPatient.processingBlockArcopId === item.id) {
            linkedPatient.processingBlocked = false;
            linkedPatient.processingBlockReason = undefined;
            linkedPatient.processingBlockArcopId = undefined;
          }
        }
      }
    }
    if (parsed.data.resolutionNotes !== undefined) item.resolutionNotes = parsed.data.resolutionNotes;
    item.handledBy = authed.activeUser.fullName;
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_SOLICITUD_ARCOP',
      entityType: 'ArcopRequest',
      entityId: item.id,
      previousState: prev,
      newState: {
        status: item.status,
        resolvedAt: item.resolvedAt,
        extendedDueDate: item.extendedDueDate ?? null,
      },
      reason: item.resolutionNotes || item.extensionReason || `Gestión de solicitud ARCOP (${item.rightType})`,
      ...authed.reqMeta,
    });
    res.json({ request: item });
  }
);

app.get(
  '/api/governance/arcop/:id/receipt',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const item = state.arcopRequests.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Solicitud ARCOP no encontrada.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, item.institutionId || 'inst-curepto')) {
      res.status(403).json({ error: 'Acceso denegado: la solicitud ARCOP pertenece a otro establecimiento.' });
      return;
    }
    const emittedAt = new Date().toISOString();
    const auditEntry = repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACUSE_RECIBO_ARCOP',
      entityType: 'ArcopRequest',
      entityId: item.id,
      newState: { dueDate: item.dueDate, extendedDueDate: item.extendedDueDate ?? null, emittedAt },
      reason: `Emisión de comprobante de acuse de recibo Ley N° 21.719 para solicitud ${item.id}`,
      ...authed.reqMeta,
    });
    const instName =
      state.institutions.find((i) => i.id === (item.institutionId || 'inst-curepto'))?.name ??
      'Hospital de Curepto';

    res.json({
      receipt: {
        schema: 'PSCV-CHILE-ARCOP-RECEIPT-V1',
        legalFramework: ['Ley N° 21.719 (30 días hábiles)', 'Ley N° 20.584', 'DS N° 41 MINSAL'],
        institutionName: instName,
        arcopRequestId: item.id,
        rightType: item.rightType,
        requesterName: item.requesterName,
        requesterRutMasked: item.requesterRutMasked,
        submittedAt: item.submittedAt,
        legalDueDate: item.dueDate,
        extendedDueDate: item.extendedDueDate ?? null,
        extensionReason: item.extensionReason || null,
        technicalBlockApplied: Boolean(item.technicalBlockApplied),
        status: item.status,
        dpoContact: state.privacyPolicy.dpoContact,
        emittedAt,
        emittedBy: authed.activeUser.fullName,
        auditOperationId: auditEntry.operationId,
      },
    });
  }
);

app.get(
  '/api/governance/arcop/:id/portability',
  requirePerm((r) => r.canViewClinicalDetail && (r.canViewAudit || r.canManageUsers || r.canManageRules)),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const item = state.arcopRequests.find((a) => a.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Solicitud ARCOP no encontrada.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, item.institutionId || 'inst-curepto')) {
      res.status(403).json({ error: 'Acceso denegado: la solicitud ARCOP pertenece a otro establecimiento.' });
      return;
    }
    const patient = item.patientId ? state.patients.find((p) => p.id === item.patientId) : null;
    if (patient && !canAccessPatient(authed.activeUser, patient)) {
      res.status(403).json({
        error: 'Acceso denegado: la ficha solicitada pertenece a otro establecimiento o sector territorial.',
      });
      return;
    }
    const emittedAt = new Date().toISOString();
    const auditEntry = repo.appendAudit({
      user: authed.activeUser,
      actionType: 'PORTABILIDAD_ARCOP',
      entityType: 'ArcopRequest',
      entityId: item.id,
      newState: { patientId: patient?.id ?? null, emittedAt },
      reason: `Emisión de paquete portable estructurado Ley N° 21.719 para solicitud ${item.id}`,
      ...authed.reqMeta,
    });

    res.json({
      portabilityPackage: {
        schema: 'PSCV-CHILE-ARCOP-PORTABILITY-V1',
        legalFramework: ['Ley N° 21.719', 'Ley N° 20.584', 'DS N° 41 MINSAL'],
        arcopRequestId: item.id,
        emittedAt,
        emittedBy: authed.activeUser.fullName,
        auditOperationId: auditEntry.operationId,
        legalBasis: state.privacyPolicy.legalBasisSummary,
        retentionYears: state.privacyPolicy.retentionYears,
        titular: {
          requesterName: item.requesterName,
          requesterRutMasked: item.requesterRutMasked,
        },
        fhirBundle: patient ? mapPatientToFhirBundle(patient) : null,
      },
    });
  }
);

const incidentCreateSchema = z.object({
  title: z.string().trim().min(4).max(200),
  category: z.enum([
    'Acceso no autorizado',
    'Fuga o exposición de datos sensibles',
    'Integridad de ficha clínica',
    'Disponibilidad / Servicio',
    'Transferencia indebida a terceros / IA',
  ]),
  severity: z.enum(['Baja', 'Media', 'Alta', 'Crítica']),
  affectedRecordsEstimate: z.coerce.number().int().min(0).max(1000000).default(0),
  containmentActions: z.string().trim().min(3).max(800),
});

app.post(
  '/api/governance/incidents',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const parsed = incidentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para registrar incidente de ciberseguridad o brecha.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const detectedAt = new Date().toISOString();
    // Ley 21.663 deadlines for essential health services: 3h early alert, 72h preliminary report, 15d final report
    const deadlines = computeCsirtDeadlines(detectedAt);

    const incident: SecurityIncident = {
      id: `inc-${crypto.randomUUID().slice(0, 8)}`,
      institutionId: authed.activeUser.institutionId,
      title: parsed.data.title,
      category: parsed.data.category,
      severity: parsed.data.severity,
      status: 'Detectado',
      detectedAt,
      csirtEarlyAlertDeadline: deadlines.csirtEarlyAlertDeadline,
      csirtReportDeadline: deadlines.csirtReportDeadline,
      csirtFinalReportDeadline: deadlines.csirtFinalReportDeadline,
      affectedRecordsEstimate: parsed.data.affectedRecordsEstimate,
      notifiedCsirtAt: null,
      notifiedDataAgencyAt: null,
      notifiedSubjectsAt: null,
      finalReportSubmittedAt: null,
      containmentActions: parsed.data.containmentActions,
      reportedBy: authed.activeUser.fullName,
    };
    state.securityIncidents.unshift(incident);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'REGISTRO_INCIDENTE_CIBERSEGURIDAD',
      entityType: 'SecurityIncident',
      entityId: incident.id,
      newState: {
        severity: incident.severity,
        category: incident.category,
        csirtEarlyAlertDeadline: deadlines.csirtEarlyAlertDeadline,
        csirtReportDeadline: deadlines.csirtReportDeadline,
        csirtFinalReportDeadline: deadlines.csirtFinalReportDeadline,
      },
      reason: `Registro de incidente bajo Ley 21.663 / Ley 21.719: ${incident.title}`,
      ...authed.reqMeta,
    });
    res.json({ incident });
  }
);

const incidentPatchSchema = z.object({
  status: z.enum(['Detectado', 'En contención', 'Notificado CSIRT / Agencia', 'Mitigado', 'Cerrado']).optional(),
  containmentActions: z.string().max(800).optional(),
  markCsirtNotified: z.boolean().optional(),
  markDataAgencyNotified: z.boolean().optional(),
  markSubjectsNotified: z.boolean().optional(),
  markFinalReportSubmitted: z.boolean().optional(),
});

app.patch(
  '/api/governance/incidents/:id',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const parsed = incidentPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para actualizar incidente de seguridad.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const incident = state.securityIncidents.find((i) => i.id === req.params.id);
    if (!incident) {
      res.status(404).json({ error: 'Incidente no encontrado.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, incident.institutionId || 'inst-curepto')) {
      res.status(403).json({ error: 'Acceso denegado: el incidente corresponde a otro establecimiento.' });
      return;
    }
    const prev = { status: incident.status };
    const nowIso = new Date().toISOString();
    if (parsed.data.status) incident.status = parsed.data.status;
    if (parsed.data.containmentActions !== undefined) incident.containmentActions = parsed.data.containmentActions;
    if (parsed.data.markCsirtNotified && !incident.notifiedCsirtAt) incident.notifiedCsirtAt = nowIso;
    if (parsed.data.markDataAgencyNotified && !incident.notifiedDataAgencyAt) incident.notifiedDataAgencyAt = nowIso;
    if (parsed.data.markSubjectsNotified && !incident.notifiedSubjectsAt) incident.notifiedSubjectsAt = nowIso;
    if (parsed.data.markFinalReportSubmitted && !incident.finalReportSubmittedAt) {
      incident.finalReportSubmittedAt = nowIso;
    }
    if (
      (parsed.data.markCsirtNotified || parsed.data.markDataAgencyNotified) &&
      (incident.status === 'Detectado' || incident.status === 'En contención')
    ) {
      incident.status = 'Notificado CSIRT / Agencia';
    }
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_INCIDENTE_CIBERSEGURIDAD',
      entityType: 'SecurityIncident',
      entityId: incident.id,
      previousState: prev,
      newState: {
        status: incident.status,
        notifiedCsirtAt: incident.notifiedCsirtAt,
        notifiedDataAgencyAt: incident.notifiedDataAgencyAt,
        finalReportSubmittedAt: incident.finalReportSubmittedAt ?? null,
      },
      reason: incident.containmentActions || 'Seguimiento de protocolo Ley 21.663 / Ley 21.719',
      ...authed.reqMeta,
    });
    res.json({ incident });
  }
);

// P3-C: RAT (Registro de Actividades de Tratamiento) & EIPD/DPIA management under Ley 21.719
const ratCreateSchema = z.object({
  activityName: z.string().trim().min(4).max(200),
  purpose: z.string().trim().min(5).max(500),
  legalBasis: z.string().trim().min(5).max(400),
  dataCategories: z.string().trim().min(4).max(400),
  recipients: z.string().trim().min(3).max(400),
  internationalTransfer: z.boolean().default(false),
  retentionPeriod: z.string().trim().min(3).max(240),
  securityMeasures: z.string().trim().min(5).max(500),
});

app.post(
  '/api/governance/rat',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const parsed = ratCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Complete todos los campos requeridos para registrar la actividad en el RAT.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const record: ProcessingActivityRecord = {
      id: `rat-${crypto.randomUUID().slice(0, 8)}`,
      institutionId: authed.activeUser.institutionId,
      ...parsed.data,
      lastReviewedAt: new Date().toISOString().slice(0, 10),
      ownerRole: authed.roleDef.name,
    };
    state.ratRecords = state.ratRecords ?? [];
    state.ratRecords.unshift(record);
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'REGISTRO_RAT_LEY_21719',
      entityType: 'ProcessingActivityRecord',
      entityId: record.id,
      newState: { activityName: record.activityName, internationalTransfer: record.internationalTransfer },
      reason: 'Registro de nueva actividad de tratamiento en el RAT institucional',
      ...authed.reqMeta,
    });
    res.json({ record });
  }
);

const dpiaPatchSchema = z.object({
  status: z.enum(['En evaluación', 'Aprobada con seguimiento', 'Requiere remediación']).optional(),
  residualRisk: z.enum(['Bajo', 'Bajo-Medio', 'Medio', 'Alto']).optional(),
  mitigationSummary: z.string().trim().min(5).max(800).optional(),
});

app.patch(
  '/api/governance/dpia/:id',
  requirePerm((r) => r.canViewAudit || r.canManageUsers || r.canManageRules),
  (req, res) => {
    const parsed = dpiaPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Datos inválidos para actualizar Evaluación de Impacto (EIPD).' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const state = repo.getState();
    const dpia: DpiaAssessment | undefined = (state.dpiaAssessments ?? []).find((d) => d.id === req.params.id);
    if (!dpia) {
      res.status(404).json({ error: 'Evaluación de impacto (EIPD) no encontrada.' });
      return;
    }
    if (!canAccessInstitution(authed.activeUser, dpia.institutionId || 'inst-curepto')) {
      res.status(403).json({ error: 'Acceso denegado: la EIPD pertenece a otro establecimiento.' });
      return;
    }
    const prev = { status: dpia.status, residualRisk: dpia.residualRisk };
    if (parsed.data.status) dpia.status = parsed.data.status;
    if (parsed.data.residualRisk) dpia.residualRisk = parsed.data.residualRisk;
    if (parsed.data.mitigationSummary) dpia.mitigationSummary = parsed.data.mitigationSummary;
    dpia.updatedAt = new Date().toISOString().slice(0, 10);
    dpia.reviewedBy = authed.activeUser.fullName;
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'ACTUALIZACION_EIPD_LEY_21719',
      entityType: 'DpiaAssessment',
      entityId: dpia.id,
      previousState: prev,
      newState: { status: dpia.status, residualRisk: dpia.residualRisk },
      reason: 'Revisión institucional de Evaluación de Impacto en Protección de Datos (EIPD)',
      ...authed.reqMeta,
    });
    res.json({ dpia });
  }
);

app.post('/api/notifications/read', (req, res) => {
  const authed = req as unknown as AuthedRequest;
  const state = repo.getState();
  const canClearSecurityAlerts =
    authed.roleDef.canViewAudit ||
    authed.roleDef.canManageUsers ||
    authed.activeUser.roleCode === 'ADMIN_INSTITUCIONAL' ||
    authed.activeUser.roleCode === 'AUDITOR';
  let updated = 0;
  state.notifications.forEach((n) => {
    const isSecurityAlert =
      n.id.startsWith('sec-') || n.id.startsWith('notif-audit-') || n.targetModule === 'auditoria';
    if (isSecurityAlert && !canClearSecurityAlerts) {
      return;
    }
    if (!n.isRead) {
      n.isRead = true;
      updated++;
    }
  });
  if (updated > 0) {
    repo.save();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'LECTURA_NOTIFICACIONES',
      entityType: 'Notification',
      entityId: 'inbox',
      newState: { markedReadCount: updated, includedSecurityAlerts: canClearSecurityAlerts },
      reason: 'Marcación de notificaciones institucionales como leídas',
      ...authed.reqMeta,
    });
  }
  res.json({ ok: true, updated });
});

app.post(
  '/api/demo/reset',
  requirePerm((r) => r.code === 'ADMIN_INSTITUCIONAL' || r.code === 'REFERENTE_PSCV'),
  (req, res) => {
    const authed = req as unknown as AuthedRequest;
    repo.resetDemo(authed.activeUser, authed.reqMeta);
    res.json({ ok: true });
  }
);

const dbConnectionInputSchema = z.object({
  connectBy: z.enum(['host', 'url']).default('host'),
  url: z.string().max(1000).optional(),
  host: z.string().max(255).optional(),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  database: z.string().max(120).optional(),
  username: z.string().max(120).optional(),
  password: z.string().max(512).optional(),
  sslMode: z.enum(['disable', 'require-verify', 'require-no-verify']).default('disable'),
  useSavedPassword: z.boolean().optional(),
  syncMode: z.enum(['load_or_seed', 'push_local']).optional(),
  createDatabaseIfMissing: z.boolean().optional(),
});

app.get(
  '/api/admin/database/status',
  requirePerm((r) => r.canManageUsers || r.canManageRules || r.code === 'ADMIN_INSTITUCIONAL'),
  (_req, res) => {
    res.json({ status: repo.getDatabaseStatus() });
  }
);

app.post(
  '/api/admin/database/test',
  requirePerm(
    (r) => r.code === 'ADMIN_INSTITUCIONAL',
    'Solo el Administrador Institucional puede probar conexiones a bases de datos.'
  ),
  async (req, res) => {
    const parsed = dbConnectionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de conexión PostgreSQL inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const envSummary = getSanitizedEnvPostgresSummary();
    const sameHostAndUser =
      parsed.data.connectBy === 'host' &&
      (parsed.data.host || '').trim() === envSummary.host &&
      (parsed.data.username || '').trim() === envSummary.username;
    let built;
    try {
      built = buildPostgresConfigFromInput(
        parsed.data,
        sameHostAndUser ? getEnvPostgresPasswordFallback() : null
      );
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Parámetros inválidos.' });
      return;
    }

    try {
      const result = await inspectPostgresConnection(built.info);
      repo.appendAudit({
        user: authed.activeUser,
        actionType: 'PRUEBA_CONEXION_BD',
        entityType: 'DatabaseConnection',
        entityId: built.info.label,
        newState: {
          label: built.info.label,
          connectBy: built.sanitized.connectBy,
          sslMode: built.sanitized.sslMode,
          latencyMs: result.latencyMs,
          hasPscvSchema: result.hasPscvSchema,
        },
        reason: 'Prueba administrativa de conectividad PostgreSQL',
        ...authed.reqMeta,
      });
      res.json({ result });
    } catch (err: unknown) {
      const friendlyMsg = formatPostgresConnectionError(err, built.info.label);
      res.status(502).json({ error: friendlyMsg });
    }
  }
);

app.post(
  '/api/admin/database/connect',
  requirePerm(
    (r) => r.code === 'ADMIN_INSTITUCIONAL',
    'Solo el Administrador Institucional puede conectar o cambiar la base de datos PostgreSQL.'
  ),
  async (req, res) => {
    const parsed = dbConnectionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parámetros de conexión PostgreSQL inválidos.' });
      return;
    }
    const authed = req as unknown as AuthedRequest;
    const envSummary = getSanitizedEnvPostgresSummary();
    const sameHostAndUser =
      parsed.data.connectBy === 'host' &&
      (parsed.data.host || '').trim() === envSummary.host &&
      (parsed.data.username || '').trim() === envSummary.username;
    let built;
    try {
      built = buildPostgresConfigFromInput(
        parsed.data,
        sameHostAndUser ? getEnvPostgresPasswordFallback() : null
      );
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Parámetros inválidos.' });
      return;
    }

    try {
      const outcome = await repo.connectPostgres(built.info, built.sanitized, {
        syncMode: parsed.data.syncMode ?? 'load_or_seed',
        createDatabaseIfMissing: parsed.data.createDatabaseIfMissing ?? true,
      });
      repo.appendAudit({
        user: authed.activeUser,
        actionType: 'CONEXION_BD_POSTGRES',
        entityType: 'DatabaseConnection',
        entityId: built.info.label,
        newState: {
          label: built.info.label,
          connectBy: built.sanitized.connectBy,
          sslMode: built.sanitized.sslMode,
          actionTaken: outcome.actionTaken,
          createdDatabase: outcome.createdDatabase,
          loadedPatientsCount: outcome.loadedPatientsCount,
        },
        reason: 'Conexión administrativa a motor PostgreSQL institucional',
        ...authed.reqMeta,
      });
      res.json({
        ok: true,
        status: repo.getDatabaseStatus(),
        ...outcome,
      });
    } catch (err: unknown) {
      const friendlyMsg = formatPostgresConnectionError(err, built.info.label);
      res.status(502).json({ error: friendlyMsg });
    }
  }
);

app.post(
  '/api/admin/database/disconnect',
  requirePerm(
    (r) => r.code === 'ADMIN_INSTITUCIONAL',
    'Solo el Administrador Institucional puede desconectar la base de datos PostgreSQL.'
  ),
  async (req, res) => {
    const authed = req as unknown as AuthedRequest;
    const prevLabel = repo.getDatabaseStatus().activeLabel;
    await repo.disconnectPostgres();
    repo.appendAudit({
      user: authed.activeUser,
      actionType: 'DESCONEXION_BD_POSTGRES',
      entityType: 'DatabaseConnection',
      entityId: prevLabel || 'postgres',
      previousState: { activeLabel: prevLabel },
      newState: { storageMode: 'json' },
      reason: 'Retorno administrativo a almacenamiento local JSON',
      ...authed.reqMeta,
    });
    res.json({ ok: true, status: repo.getDatabaseStatus() });
  }
);

// P2: Global JSON error handler for /api/* (prevents Express HTML stack traces on 400/413/500)
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const errObj = err as { type?: string; status?: number; statusCode?: number };
  if (errObj?.type === 'entity.too.large' || errObj?.status === 413 || errObj?.statusCode === 413) {
    res.status(413).json({
      error: 'La solicitud excede el tamaño máximo permitido por el servidor.',
      code: 'PAYLOAD_TOO_LARGE',
    });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      error: 'El cuerpo JSON enviado tiene un formato inválido.',
      code: 'INVALID_JSON',
    });
    return;
  }
  console.error('[PSCV API Error]', err instanceof Error ? err.message : 'Unexpected server error');
  res.status(500).json({
    error: 'Error interno al procesar la solicitud institucional.',
    code: 'INTERNAL_ERROR',
  });
});

async function startServer() {
  await repo.init();
  accountLockout.hydrate(repo.getState().authLockouts);

  if (process.env.NODE_ENV === 'production') {
    const missingCritical: string[] = [];
    if (!resolveDataEncryptionKey()) {
      missingCritical.push('DATA_ENCRYPTION_KEY');
      console.warn(
        '[PSCV Security] ADVERTENCIA: DATA_ENCRYPTION_KEY no está configurada en producción; el cifrado en reposo local permanece inactivo.'
      );
    }
    if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.trim().length < 24) {
      missingCritical.push('SESSION_SECRET (>= 24 chars)');
      console.warn(
        '[PSCV Security] ADVERTENCIA: SESSION_SECRET no está configurada con entropía suficiente (>= 24 caracteres) en producción.'
      );
    }
    if (deploymentConfig.strictProductionSecrets) {
      if (!getEnvAdminPasscode()) {
        missingCritical.push('ADMIN_PASSCODE');
      }
      if (missingCritical.length > 0) {
        throw new Error(
          `[PSCV Security] STRICT_PRODUCTION_SECRETS=true impide iniciar sin las variables obligatorias: ${missingCritical.join(
            ', '
          )}`
        );
      }
    }
  }

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist'));
  if (isProd) {
    // Sirve assets estáticos (JS/CSS/fuentes/imágenes); si SSO está habilitado exige sesión SSO en vistas HTML
    app.use(express.static(path.resolve('dist'), { index: false }));
    app.get('*', (req, res) => {
      if (ssoConfig) {
        const ssoClaims = verifyLocalSessionJwt(getSsoSessionCookie(req), ssoConfig);
        if (!ssoClaims) {
          res.setHeader('Cache-Control', 'no-store');
          res.redirect(302, ssoConfig.portalUrl);
          return;
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, deploymentConfig.bindHost, () => {
    console.log(
      `PSCV Intelligence PRO [${deploymentConfig.profile.toUpperCase()}${
        deploymentConfig.offlineIntranetMode ? '/OFFLINE' : ''
      }] running on http://${deploymentConfig.bindHost}:${PORT}`
    );
  });

  const shutdown = async () => {
    await repo.close().catch(() => {});
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

startServer();

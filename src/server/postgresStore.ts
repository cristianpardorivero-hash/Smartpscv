import fs from 'fs';
import { Pool, PoolConfig } from 'pg';
import {
  AuditLogEntry,
  ClinicalNeed,
  DatabaseSslMode,
  DatabaseTestResult,
  Patient,
  SanitizedDatabaseConfig,
} from '../shared/types';
import {
  decryptJsonEnvelope,
  encryptJsonEnvelope,
  isEncryptedEnvelope,
  resolveDataEncryptionKey,
} from './cryptoStore';
import { DatabaseState } from './seedCurepto';

export interface PostgresConnectionInfo {
  poolConfig: PoolConfig;
  label: string;
}

export interface PostgresManualInput {
  connectBy: 'host' | 'url';
  url?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  sslMode?: DatabaseSslMode;
  useSavedPassword?: boolean;
}

const BLOCKED_SSRF_HOSTS = new Set([
  '169.254.169.254',
  '169.254.170.2',
  'fd00:ec2::254',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::',
]);

/**
 * Validates that a dynamic PostgreSQL host requested at runtime does not target
 * cloud instance metadata services (AWS/GCP/Azure link-local 169.254.x.x) or
 * restricted internal addresses unless explicitly listed in ALLOWED_DB_HOSTS.
 */
export function validateSafeDatabaseHost(rawHost: string): void {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || /\s/.test(host)) {
    throw new Error('Debe especificar un Host o IP válido para PostgreSQL (ej: 10.4.93.170 o localhost).');
  }

  const allowedEnv = (process.env.ALLOWED_DB_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (allowedEnv.includes(host)) {
    return;
  }

  if (
    BLOCKED_SSRF_HOSTS.has(host) ||
    host.startsWith('169.254.') ||
    host.startsWith('fe80:') ||
    host.endsWith('.internal.cloudapp.net')
  ) {
    throw new Error(
      'Host PostgreSQL bloqueado por política anti-SSRF: no se permite conectar a direcciones de metadatos cloud o link-local (169.254.x.x).'
    );
  }
}

function serializePatientForPg(patient: Patient, key: Buffer | null): string {
  const plainJson = JSON.stringify(patient);
  if (!key) return plainJson;
  return JSON.stringify(encryptJsonEnvelope(plainJson, key));
}

function deserializePatientFromPg(rawData: unknown, key: Buffer | null): Patient {
  if (isEncryptedEnvelope(rawData)) {
    if (!key) {
      throw new Error(
        'Los registros de pacientes en PostgreSQL están cifrados con AES-256-GCM, pero falta DATA_ENCRYPTION_KEY en el servidor.'
      );
    }
    const decrypted = decryptJsonEnvelope(rawData, key);
    return JSON.parse(decrypted) as Patient;
  }
  return rawData as Patient;
}

function isPlaceholder(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return trimmed.includes('change_me') || trimmed.includes('MY_');
}

function resolveSslConfig(
  host: string | undefined,
  sslModeFromUrl?: string | null
): PoolConfig['ssl'] {
  const dbSslRaw = (process.env.DB_SSL || '').trim().toLowerCase();
  const explicitDisable = dbSslRaw === 'false' || dbSslRaw === '0' || dbSslRaw === 'disable';
  const modeLower = (sslModeFromUrl || '').trim().toLowerCase();
  const explicitEnable =
    dbSslRaw === 'true' ||
    dbSslRaw === '1' ||
    dbSslRaw === 'require' ||
    dbSslRaw === 'verify-full' ||
    modeLower === 'require' ||
    modeLower === 'verify-full' ||
    modeLower === 'verify-ca';

  const normalizedHost = (host || '').trim().toLowerCase();
  const isLoopback =
    normalizedHost === 'localhost' ||
    normalizedHost === '127.0.0.1' ||
    normalizedHost === '::1';
  const isProd = (process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

  if (explicitEnable || (isProd && !isLoopback && !explicitDisable)) {
    const rejectUnauthorized =
      (process.env.DB_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() !== 'false';
    const caRaw = process.env.DB_SSL_CA?.trim();
    let ca: string | undefined;
    if (caRaw) {
      ca = fs.existsSync(caRaw) ? fs.readFileSync(caRaw, 'utf-8') : caRaw.replace(/\\n/g, '\n');
    }
    return ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
  }

  return false;
}

function sslConfigFromMode(mode: DatabaseSslMode): PoolConfig['ssl'] {
  if (mode === 'require-verify') {
    const caRaw = process.env.DB_SSL_CA?.trim();
    let ca: string | undefined;
    if (caRaw) {
      ca = fs.existsSync(caRaw) ? fs.readFileSync(caRaw, 'utf-8') : caRaw.replace(/\\n/g, '\n');
    }
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }
  if (mode === 'require-no-verify') {
    return { rejectUnauthorized: false };
  }
  return false;
}

function detectSslModeFromPoolConfig(ssl: PoolConfig['ssl']): DatabaseSslMode {
  if (!ssl) return 'disable';
  if (typeof ssl === 'object' && ssl.rejectUnauthorized === false) {
    return 'require-no-verify';
  }
  return 'require-verify';
}

function sanitizeDatabaseUrl(rawUrl: string): {
  connectionString: string;
  label: string;
  hostname: string;
  port: number;
  database: string;
  username: string;
  hasPassword: boolean;
  sslMode: string | null;
} {
  const normalizedUrl = rawUrl.trim().replace(/^jdbc:(postgresql|postgres):\/\//i, '$1://');
  const parsed = new URL(normalizedUrl);
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('La URL debe comenzar con postgresql://, postgres:// o jdbc:postgresql://.');
  }
  if (!parsed.hostname) {
    throw new Error('La URL de conexión no incluye un host válido.');
  }
  validateSafeDatabaseHost(parsed.hostname);
  const sslMode = parsed.searchParams.get('sslmode');
  // Strip Prisma-specific ?schema=public query param so standard `pg` connects cleanly
  if (parsed.searchParams.has('schema')) {
    parsed.searchParams.delete('schema');
  }
  const dbName = parsed.pathname.replace(/^\//, '') || 'pscv';
  const portNum = parsed.port ? Number(parsed.port) : 5432;
  const portStr = String(Number.isFinite(portNum) && portNum > 0 ? portNum : 5432);
  const label = `${parsed.hostname}:${portStr}/${dbName}`;
  return {
    connectionString: parsed.toString(),
    label,
    hostname: parsed.hostname,
    port: Number(portStr),
    database: dbName,
    username: decodeURIComponent(parsed.username || 'postgres'),
    hasPassword: Boolean(parsed.password && !isPlaceholder(decodeURIComponent(parsed.password))),
    sslMode,
  };
}

export function getEnvPostgresPasswordFallback(): string | null {
  const explicitPwd = process.env.DB_PASSWORD;
  if (explicitPwd && !isPlaceholder(explicitPwd)) {
    return explicitPwd;
  }
  const rawUrl = process.env.DATABASE_URL?.trim();
  if (rawUrl && !isPlaceholder(rawUrl)) {
    try {
      const normalizedUrl = rawUrl.replace(/^jdbc:(postgresql|postgres):\/\//i, '$1://');
      const parsed = new URL(normalizedUrl);
      const pwd = decodeURIComponent(parsed.password || '');
      return pwd && !isPlaceholder(pwd) ? pwd : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function getSanitizedEnvPostgresSummary(): SanitizedDatabaseConfig {
  const dbHost = process.env.DB_HOST?.trim();
  const dbPort = Number(process.env.DB_PORT || '5432');
  const dbUser = process.env.DB_USER?.trim();
  const dbName = process.env.DB_DATABASE?.trim();
  const dbPwd = process.env.DB_PASSWORD;

  if (dbHost || dbUser || dbName) {
    const ssl = resolveSslConfig(dbHost || '10.4.93.170');
    return {
      connectBy: 'host',
      host: dbHost || '10.4.93.170',
      port: Number.isFinite(dbPort) && dbPort > 0 ? dbPort : 5432,
      database: dbName || 'pscv',
      username: dbUser || 'postgres',
      sslMode: detectSslModeFromPoolConfig(ssl),
      hasPasswordConfigured: !isPlaceholder(dbPwd),
    };
  }

  const rawUrl = process.env.DATABASE_URL?.trim();
  if (rawUrl) {
    try {
      const parsed = sanitizeDatabaseUrl(rawUrl);
      const ssl = resolveSslConfig(parsed.hostname, parsed.sslMode);
      return {
        connectBy: 'url',
        host: parsed.hostname,
        port: parsed.port,
        database: parsed.database,
        username: parsed.username,
        sslMode: detectSslModeFromPoolConfig(ssl),
        hasPasswordConfigured: parsed.hasPassword,
      };
    } catch {
      // fallback below
    }
  }

  return {
    connectBy: 'host',
    host: '10.4.93.170',
    port: 5432,
    database: 'pscv',
    username: 'postgres',
    sslMode: 'disable',
    hasPasswordConfigured: false,
  };
}

export function buildPostgresConfigFromInput(
  input: PostgresManualInput,
  savedPasswordFallback?: string | null
): { info: PostgresConnectionInfo; sanitized: SanitizedDatabaseConfig } {
  if (input.connectBy === 'url') {
    const rawUrl = (input.url || '').trim();
    if (!rawUrl) {
      throw new Error('Debe ingresar una URL PostgreSQL válida.');
    }
    const parsedMeta = sanitizeDatabaseUrl(rawUrl);
    const normalizedUrl = rawUrl.replace(/^jdbc:(postgresql|postgres):\/\//i, '$1://');
    const urlObj = new URL(normalizedUrl);
    if (urlObj.searchParams.has('schema')) {
      urlObj.searchParams.delete('schema');
    }
    if (!urlObj.password && input.password) {
      urlObj.password = input.password;
    } else if (!urlObj.password && input.useSavedPassword && savedPasswordFallback) {
      urlObj.password = savedPasswordFallback;
    }
    const sslMode: DatabaseSslMode =
      input.sslMode || detectSslModeFromPoolConfig(resolveSslConfig(parsedMeta.hostname, parsedMeta.sslMode));
    const ssl = sslConfigFromMode(sslMode);
    return {
      info: {
        poolConfig: {
          connectionString: urlObj.toString(),
          ssl,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 8_000,
        },
        label: parsedMeta.label,
      },
      sanitized: {
        connectBy: 'url',
        host: parsedMeta.hostname,
        port: parsedMeta.port,
        database: parsedMeta.database,
        username: parsedMeta.username,
        sslMode,
        hasPasswordConfigured: Boolean(urlObj.password),
      },
    };
  }

  const host = (input.host || '').trim();
  const port = Number(input.port || 5432);
  const database = (input.database || '').trim();
  const username = (input.username || '').trim();
  const sslMode: DatabaseSslMode = input.sslMode || 'disable';

  validateSafeDatabaseHost(host);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('El puerto PostgreSQL debe estar entre 1 y 65535 (por defecto 5432).');
  }
  if (!database || /\s/.test(database)) {
    throw new Error('Debe indicar el nombre de la base de datos (ej: pscv o postgres).');
  }
  if (!username || /\s/.test(username)) {
    throw new Error('Debe indicar el nombre de usuario de PostgreSQL.');
  }

  const effectivePassword =
    input.password && input.password.length > 0
      ? input.password
      : input.useSavedPassword && savedPasswordFallback
      ? savedPasswordFallback
      : '';

  if (!effectivePassword) {
    throw new Error('Debe ingresar la contraseña de PostgreSQL para autenticar la conexión.');
  }

  const ssl = sslConfigFromMode(sslMode);
  const label = `${host}:${port}/${database}`;
  return {
    info: {
      poolConfig: {
        host,
        port,
        user: username,
        password: effectivePassword,
        database,
        ssl,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 8_000,
      },
      label,
    },
    sanitized: {
      connectBy: 'host',
      host,
      port,
      database,
      username,
      sslMode,
      hasPasswordConfigured: true,
    },
  };
}

export function formatPostgresConnectionError(err: unknown, label: string): string {
  const errObj = err as { code?: string; message?: string };
  const code = String(errObj?.code || '');
  const rawMsg = String(errObj?.message || 'Error desconocido al conectar con PostgreSQL.');
  if (code === '28P01' || code === '28000') {
    return `Autenticación rechazada en ${label}: verifique usuario y contraseña de PostgreSQL.`;
  }
  if (code === '3D000') {
    return `La base de datos indicada en ${label} no existe en el servidor PostgreSQL.`;
  }
  if (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENETUNREACH' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENOTFOUND'
  ) {
    return `No fue posible establecer conexión de red con el servidor PostgreSQL (${label}). Verifique que el host sea accesible desde la red institucional y que el servicio PostgreSQL esté activo.`;
  }
  if (rawMsg.toLowerCase().includes('certificate') || rawMsg.toLowerCase().includes('ssl')) {
    return `Error TLS/SSL conectando a ${label}. Si usa certificado interno en intranet, seleccione "TLS sin verificar CA" o "Desactivado" según la política de pg_hba.conf.`;
  }
  return `No se pudo conectar al servidor PostgreSQL (${label}).`;
}

export async function inspectPostgresConnection(
  info: PostgresConnectionInfo
): Promise<DatabaseTestResult> {
  const start = Date.now();
  const testPool = new Pool({
    ...info.poolConfig,
    max: 2,
    idleTimeoutMillis: 1_000,
    connectionTimeoutMillis: 6_000,
  });
  testPool.on('error', () => {
    // handled per query
  });

  try {
    const infoRes = await testPool.query<{
      server_version: string;
      current_database: string;
      current_user: string;
    }>('SELECT version() AS server_version, current_database() AS current_database, current_user AS current_user');

    const [dbsRes, tablesRes] = await Promise.all([
      testPool
        .query<{ datname: string }>('SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname')
        .catch(() => ({ rows: [] as Array<{ datname: string }> })),
      testPool
        .query<{ tablename: string }>(
          "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename LIMIT 60"
        )
        .catch(() => ({ rows: [] as Array<{ tablename: string }> })),
    ]);

    const row = infoRes.rows[0];
    const tables = tablesRes.rows.map((r) => r.tablename);
    const hasPscvSchema = tables.includes('pscv_store_meta') && tables.includes('pscv_patients');

    return {
      ok: true,
      label: info.label,
      latencyMs: Date.now() - start,
      serverVersion: row?.server_version || 'PostgreSQL',
      currentDatabase: row?.current_database || '',
      currentUser: row?.current_user || '',
      databases: dbsRes.rows.map((r) => r.datname),
      tables,
      hasPscvSchema,
    };
  } finally {
    await testPool.end().catch(() => {});
  }
}

const SAFE_PG_DB_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

export function isValidPostgresDatabaseIdentifier(name: string): boolean {
  const trimmed = name.trim();
  if (!SAFE_PG_DB_NAME_RE.test(trimmed)) return false;
  const low = trimmed.toLowerCase();
  return low !== 'template0' && low !== 'template1' && low !== 'postgres';
}

export async function ensurePostgresDatabaseExists(
  info: PostgresConnectionInfo
): Promise<{ created: boolean; database: string }> {
  let targetDb = (info.poolConfig.database || '').trim();
  let maintenancePoolConfig: PoolConfig;

  if (info.poolConfig.connectionString) {
    const parsed = new URL(info.poolConfig.connectionString);
    targetDb = targetDb || parsed.pathname.replace(/^\//, '').trim() || 'pscv';
    parsed.pathname = '/postgres';
    maintenancePoolConfig = {
      ...info.poolConfig,
      connectionString: parsed.toString(),
      max: 1,
      idleTimeoutMillis: 1_000,
      connectionTimeoutMillis: 6_000,
    };
  } else {
    targetDb = targetDb || 'pscv';
    maintenancePoolConfig = {
      ...info.poolConfig,
      database: 'postgres',
      max: 1,
      idleTimeoutMillis: 1_000,
      connectionTimeoutMillis: 6_000,
    };
  }

  if (targetDb.toLowerCase() === 'postgres') {
    return { created: false, database: 'postgres' };
  }
  if (!isValidPostgresDatabaseIdentifier(targetDb)) {
    throw new Error(
      'Nombre de base de datos inválido para creación automática: use solo letras, números y guion bajo (ej. pscv).'
    );
  }

  const adminPool = new Pool(maintenancePoolConfig);
  adminPool.on('error', () => {
    // handled per query
  });

  try {
    const existing = await adminPool.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE datname = $1',
      [targetDb]
    );
    if (existing.rows.length > 0) {
      return { created: false, database: targetDb };
    }
    await adminPool.query(`CREATE DATABASE "${targetDb}"`);
    return { created: true, database: targetDb };
  } finally {
    await adminPool.end().catch(() => {});
  }
}

export function resolvePostgresConfig(): PostgresConnectionInfo | null {
  const mode = (process.env.INSTITUTIONAL_MODE || '').trim().toLowerCase();
  if (mode === 'demo') {
    return null;
  }

  const dbHost = process.env.DB_HOST?.trim();
  const dbPort = Number(process.env.DB_PORT || '5432');
  const dbUser = process.env.DB_USER?.trim();
  const dbPassword = process.env.DB_PASSWORD;
  const dbName = process.env.DB_DATABASE?.trim();

  if (dbHost && dbUser && dbName && !isPlaceholder(dbPassword)) {
    const sslConfig = resolveSslConfig(dbHost);
    return {
      poolConfig: {
        host: dbHost,
        port: Number.isFinite(dbPort) && dbPort > 0 ? dbPort : 5432,
        user: dbUser,
        password: dbPassword,
        database: dbName,
        ssl: sslConfig,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      },
      label: `${dbHost}:${Number.isFinite(dbPort) && dbPort > 0 ? dbPort : 5432}/${dbName}`,
    };
  }

  const rawUrl = process.env.DATABASE_URL?.trim();
  if (rawUrl && !isPlaceholder(rawUrl)) {
    try {
      const { connectionString, label, hostname, sslMode } = sanitizeDatabaseUrl(rawUrl);
      const sslConfig = resolveSslConfig(hostname, sslMode);
      return {
        poolConfig: {
          connectionString,
          ssl: sslConfig,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 10_000,
        },
        label,
      };
    } catch {
      return null;
    }
  }

  return null;
}

const META_KEYS = [
  'config',
  'institutions',
  'sectors',
  'users',
  'clinicalRules',
  'normativeDocuments',
  'institutionalTargets',
  'cohorts',
  'remSnapshots',
  'notifications',
  'dataQualityIssues',
  'importJobs',
  'privacyPolicy',
  'arcopRequests',
  'securityIncidents',
  'ratRecords',
  'dpiaAssessments',
  'authCredentials',
  'mfaSecrets',
  'authLockouts',
  'pseudonymSalt',
] as const;

export class PostgresStore {
  private readonly pool: Pool;
  public readonly label: string;
  private writeChain: Promise<void> = Promise.resolve();
  private hasCommittedSnapshot = false;
  private lastMetaJson = new Map<string, string>();
  private lastPatientJson = new Map<string, string>();
  private lastNeedJson = new Map<string, string>();
  private lastApptJson = new Map<string, string>();
  private lastRescueJson = new Map<string, string>();
  private pendingState: DatabaseState | null = null;
  private drainScheduled = false;

  constructor(info: PostgresConnectionInfo) {
    this.label = info.label;
    this.pool = new Pool(info.poolConfig);
    this.pool.on('error', (err) => {
      console.error('[PSCV PostgreSQL] Error en cliente inactivo del pool:', err.message);
    });
  }

  public async ensureSchema(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS pscv_store_meta (
        key TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS pscv_patients (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        sector_id TEXT,
        rut_masked TEXT NOT NULL,
        full_name TEXT NOT NULL,
        program_status TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_pscv_patients_inst_sector
        ON pscv_patients (institution_id, sector_id);
      CREATE INDEX IF NOT EXISTS idx_pscv_patients_rut_masked
        ON pscv_patients (rut_masked);

      CREATE TABLE IF NOT EXISTS pscv_clinical_needs (
        id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL,
        dedup_key TEXT NOT NULL,
        status TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_pscv_needs_patient
        ON pscv_clinical_needs (patient_id);

      CREATE TABLE IF NOT EXISTS pscv_appointments (
        id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL,
        stage TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_pscv_appointments_patient
        ON pscv_appointments (patient_id);

      CREATE TABLE IF NOT EXISTS pscv_rescues (
        id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL,
        status TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_pscv_rescues_patient
        ON pscv_rescues (patient_id);

      CREATE TABLE IF NOT EXISTS pscv_audit_log (
        sequence_number INTEGER PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        data JSONB NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pscv_audit_created_at
        ON pscv_audit_log (created_at DESC);
    `);
  }

  public async loadState(): Promise<DatabaseState | null> {
    const metaRes = await this.pool.query<{ key: string; data: unknown }>(
      'SELECT key, data FROM pscv_store_meta'
    );
    if (metaRes.rows.length === 0) {
      return null;
    }

    const metaMap = new Map<string, unknown>();
    for (const row of metaRes.rows) {
      metaMap.set(row.key, row.data);
    }

    const [patientsRes, needsRes, apptsRes, rescuesRes] = await Promise.all([
      this.pool.query<{ data: unknown }>('SELECT data FROM pscv_patients ORDER BY id ASC'),
      this.pool.query<{ data: ClinicalNeed }>('SELECT data FROM pscv_clinical_needs ORDER BY id ASC'),
      this.pool.query<{ data: DatabaseState['appointments'][number] }>(
        'SELECT data FROM pscv_appointments ORDER BY id ASC'
      ),
      this.pool.query<{ data: DatabaseState['rescues'][number] }>(
        'SELECT data FROM pscv_rescues ORDER BY id ASC'
      ),
    ]);

    const encKey = resolveDataEncryptionKey();
    const cfg = (metaMap.get('config') || {}) as {
      demoMode?: boolean;
      lastUpdatedAt?: string;
      defaultCutDate?: string;
    };

    const loadedState: DatabaseState = {
      demoMode: Boolean(cfg.demoMode ?? false),
      lastUpdatedAt: cfg.lastUpdatedAt || new Date().toISOString(),
      defaultCutDate: cfg.defaultCutDate || '2026-12-02',
      institutions: (metaMap.get('institutions') as DatabaseState['institutions']) || [],
      sectors: (metaMap.get('sectors') as DatabaseState['sectors']) || [],
      users: (metaMap.get('users') as DatabaseState['users']) || [],
      patients: patientsRes.rows.map((r) => deserializePatientFromPg(r.data, encKey)),
      clinicalNeeds: needsRes.rows.map((r) => r.data),
      appointments: apptsRes.rows.map((r) => r.data),
      rescues: rescuesRes.rows.map((r) => r.data),
      clinicalRules: (metaMap.get('clinicalRules') as DatabaseState['clinicalRules']) || [],
      normativeDocuments: (metaMap.get('normativeDocuments') as DatabaseState['normativeDocuments']) || [],
      institutionalTargets: (metaMap.get('institutionalTargets') as DatabaseState['institutionalTargets']) || [],
      cohorts: (metaMap.get('cohorts') as DatabaseState['cohorts']) || [],
      remSnapshots: (metaMap.get('remSnapshots') as DatabaseState['remSnapshots']) || [],
      auditLogs: [],
      notifications: (metaMap.get('notifications') as DatabaseState['notifications']) || [],
      dataQualityIssues: (metaMap.get('dataQualityIssues') as DatabaseState['dataQualityIssues']) || [],
      importJobs: (metaMap.get('importJobs') as DatabaseState['importJobs']) || [],
      privacyPolicy: metaMap.get('privacyPolicy') as DatabaseState['privacyPolicy'],
      arcopRequests: (metaMap.get('arcopRequests') as DatabaseState['arcopRequests']) || [],
      securityIncidents: (metaMap.get('securityIncidents') as DatabaseState['securityIncidents']) || [],
      ratRecords: (metaMap.get('ratRecords') as DatabaseState['ratRecords']) || [],
      dpiaAssessments: (metaMap.get('dpiaAssessments') as DatabaseState['dpiaAssessments']) || [],
      authCredentials: (metaMap.get('authCredentials') as Record<string, string>) || {},
      mfaSecrets: (metaMap.get('mfaSecrets') as DatabaseState['mfaSecrets']) || {},
      authLockouts: (metaMap.get('authLockouts') as DatabaseState['authLockouts']) || {},
      pseudonymSalt: (metaMap.get('pseudonymSalt') as string | undefined) || undefined,
    };

    // Prime incremental diff caches so subsequent single-record mutations only write dirty rows
    this.lastMetaJson = new Map();
    for (const [k, v] of metaMap.entries()) {
      this.lastMetaJson.set(k, JSON.stringify(v));
    }
    this.lastPatientJson = new Map(loadedState.patients.map((p) => [p.id, JSON.stringify(p)]));
    this.lastNeedJson = new Map(loadedState.clinicalNeeds.map((n) => [n.id, JSON.stringify(n)]));
    this.lastApptJson = new Map(loadedState.appointments.map((a) => [a.id, JSON.stringify(a)]));
    this.lastRescueJson = new Map(loadedState.rescues.map((r) => [r.id, JSON.stringify(r)]));
    this.hasCommittedSnapshot = true;

    return loadedState;
  }

  public async saveStateImmediate(state: DatabaseState): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const encKey = resolveDataEncryptionKey();

      const metaPayloads: Record<(typeof META_KEYS)[number], unknown> = {
        config: {
          demoMode: state.demoMode,
          lastUpdatedAt: state.lastUpdatedAt,
          defaultCutDate: state.defaultCutDate,
        },
        institutions: state.institutions || [],
        sectors: state.sectors || [],
        users: state.users || [],
        clinicalRules: state.clinicalRules || [],
        normativeDocuments: state.normativeDocuments || [],
        institutionalTargets: state.institutionalTargets || [],
        cohorts: state.cohorts || [],
        remSnapshots: state.remSnapshots || [],
        notifications: state.notifications || [],
        dataQualityIssues: state.dataQualityIssues || [],
        importJobs: state.importJobs || [],
        privacyPolicy: state.privacyPolicy || null,
        arcopRequests: state.arcopRequests || [],
        securityIncidents: state.securityIncidents || [],
        ratRecords: state.ratRecords || [],
        dpiaAssessments: state.dpiaAssessments || [],
        authCredentials: state.authCredentials || {},
        mfaSecrets: state.mfaSecrets || {},
        authLockouts: state.authLockouts || {},
        pseudonymSalt: state.pseudonymSalt || '',
      };

      const nextMetaJson = new Map<string, string>();
      const dirtyMetaKeys: string[] = [];
      const dirtyMetaJsons: string[] = [];
      for (const k of META_KEYS) {
        const json = JSON.stringify(metaPayloads[k]);
        nextMetaJson.set(k, json);
        if (!this.hasCommittedSnapshot || this.lastMetaJson.get(k) !== json) {
          dirtyMetaKeys.push(k);
          dirtyMetaJsons.push(json);
        }
      }
      if (dirtyMetaKeys.length > 0) {
        await client.query(
          `
          INSERT INTO pscv_store_meta (key, data, updated_at)
          SELECT t.key, t.data, NOW()
          FROM UNNEST($1::text[], $2::jsonb[]) AS t(key, data)
          ON CONFLICT (key) DO UPDATE SET
            data = EXCLUDED.data,
            updated_at = NOW()
          `,
          [dirtyMetaKeys, dirtyMetaJsons]
        );
      }

      // Patients (incremental dirty-row chunked UNNEST upserts, encrypted at rest when DATA_ENCRYPTION_KEY is configured)
      const patients = state.patients || [];
      const nextPatientJson = new Map<string, string>();
      const dirtyPatients: Array<{ row: Patient; payloadJson: string }> = [];
      for (const p of patients) {
        const plainJson = JSON.stringify(p);
        nextPatientJson.set(p.id, plainJson);
        if (!this.hasCommittedSnapshot || this.lastPatientJson.get(p.id) !== plainJson) {
          dirtyPatients.push({
            row: p,
            payloadJson: serializePatientForPg(p, encKey),
          });
        }
      }
      if (patients.length === 0) {
        if (!this.hasCommittedSnapshot || this.lastPatientJson.size > 0) {
          await client.query('DELETE FROM pscv_patients');
        }
      } else {
        if (!this.hasCommittedSnapshot) {
          await client.query('DELETE FROM pscv_patients WHERE NOT (id = ANY($1::text[]))', [
            Array.from(nextPatientJson.keys()),
          ]);
        } else {
          const removedPatientIds: string[] = [];
          for (const prevId of this.lastPatientJson.keys()) {
            if (!nextPatientJson.has(prevId)) removedPatientIds.push(prevId);
          }
          if (removedPatientIds.length > 0) {
            await client.query('DELETE FROM pscv_patients WHERE id = ANY($1::text[])', [removedPatientIds]);
          }
        }
        for (let i = 0; i < dirtyPatients.length; i += 250) {
          const chunk = dirtyPatients.slice(i, i + 250);
          await client.query(
            `
            INSERT INTO pscv_patients (id, institution_id, sector_id, rut_masked, full_name, program_status, data, updated_at)
            SELECT t.id, t.institution_id, t.sector_id, t.rut_masked, t.full_name, t.program_status, t.data, NOW()
            FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::jsonb[])
              AS t(id, institution_id, sector_id, rut_masked, full_name, program_status, data)
            ON CONFLICT (id) DO UPDATE SET
              institution_id = EXCLUDED.institution_id,
              sector_id = EXCLUDED.sector_id,
              rut_masked = EXCLUDED.rut_masked,
              full_name = EXCLUDED.full_name,
              program_status = EXCLUDED.program_status,
              data = EXCLUDED.data,
              updated_at = NOW()
            `,
            [
              chunk.map((c) => c.row.id),
              chunk.map((c) => c.row.institutionId || 'inst-curepto'),
              chunk.map((c) => c.row.sectorId || null),
              chunk.map((c) => c.row.rutMasked || ''),
              chunk.map((c) => (encKey ? '[CIFRADO_AES_256_GCM]' : c.row.fullName || '')),
              chunk.map((c) => c.row.programStatus || 'Activo'),
              chunk.map((c) => c.payloadJson),
            ]
          );
        }
      }

      // Clinical Needs (incremental dirty-row chunked UNNEST upserts)
      const needs = state.clinicalNeeds || [];
      const nextNeedJson = new Map<string, string>();
      const dirtyNeeds: Array<{ row: ClinicalNeed; json: string }> = [];
      for (const n of needs) {
        const json = JSON.stringify(n);
        nextNeedJson.set(n.id, json);
        if (!this.hasCommittedSnapshot || this.lastNeedJson.get(n.id) !== json) {
          dirtyNeeds.push({ row: n, json });
        }
      }
      if (needs.length === 0) {
        if (!this.hasCommittedSnapshot || this.lastNeedJson.size > 0) {
          await client.query('DELETE FROM pscv_clinical_needs');
        }
      } else {
        if (!this.hasCommittedSnapshot) {
          await client.query('DELETE FROM pscv_clinical_needs WHERE NOT (id = ANY($1::text[]))', [
            Array.from(nextNeedJson.keys()),
          ]);
        } else {
          const removedNeedIds: string[] = [];
          for (const prevId of this.lastNeedJson.keys()) {
            if (!nextNeedJson.has(prevId)) removedNeedIds.push(prevId);
          }
          if (removedNeedIds.length > 0) {
            await client.query('DELETE FROM pscv_clinical_needs WHERE id = ANY($1::text[])', [removedNeedIds]);
          }
        }
        for (let i = 0; i < dirtyNeeds.length; i += 500) {
          const chunk = dirtyNeeds.slice(i, i + 500);
          await client.query(
            `
            INSERT INTO pscv_clinical_needs (id, patient_id, dedup_key, status, data, updated_at)
            SELECT t.id, t.patient_id, t.dedup_key, t.status, t.data, NOW()
            FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::jsonb[])
              AS t(id, patient_id, dedup_key, status, data)
            ON CONFLICT (id) DO UPDATE SET
              patient_id = EXCLUDED.patient_id,
              dedup_key = EXCLUDED.dedup_key,
              status = EXCLUDED.status,
              data = EXCLUDED.data,
              updated_at = NOW()
            `,
            [
              chunk.map((c) => c.row.id),
              chunk.map((c) => c.row.patientId),
              chunk.map((c) => c.row.dedupKey || ''),
              chunk.map((c) => c.row.status || 'Abierta'),
              chunk.map((c) => c.json),
            ]
          );
        }
      }

      // Appointments (incremental dirty-row upserts)
      const appts = state.appointments || [];
      const nextApptJson = new Map<string, string>();
      const dirtyAppts: Array<{ row: DatabaseState['appointments'][number]; json: string }> = [];
      for (const a of appts) {
        const json = JSON.stringify(a);
        nextApptJson.set(a.id, json);
        if (!this.hasCommittedSnapshot || this.lastApptJson.get(a.id) !== json) {
          dirtyAppts.push({ row: a, json });
        }
      }
      if (appts.length === 0) {
        if (!this.hasCommittedSnapshot || this.lastApptJson.size > 0) {
          await client.query('DELETE FROM pscv_appointments');
        }
      } else {
        if (!this.hasCommittedSnapshot) {
          await client.query('DELETE FROM pscv_appointments WHERE NOT (id = ANY($1::text[]))', [
            Array.from(nextApptJson.keys()),
          ]);
        } else {
          const removedApptIds: string[] = [];
          for (const prevId of this.lastApptJson.keys()) {
            if (!nextApptJson.has(prevId)) removedApptIds.push(prevId);
          }
          if (removedApptIds.length > 0) {
            await client.query('DELETE FROM pscv_appointments WHERE id = ANY($1::text[])', [removedApptIds]);
          }
        }
        for (let i = 0; i < dirtyAppts.length; i += 500) {
          const chunk = dirtyAppts.slice(i, i + 500);
          await client.query(
            `
            INSERT INTO pscv_appointments (id, patient_id, stage, data, updated_at)
            SELECT t.id, t.patient_id, t.stage, t.data, NOW()
            FROM UNNEST($1::text[], $2::text[], $3::text[], $4::jsonb[])
              AS t(id, patient_id, stage, data)
            ON CONFLICT (id) DO UPDATE SET
              patient_id = EXCLUDED.patient_id,
              stage = EXCLUDED.stage,
              data = EXCLUDED.data,
              updated_at = NOW()
            `,
            [
              chunk.map((c) => c.row.id),
              chunk.map((c) => c.row.patientId),
              chunk.map((c) => c.row.stage || ''),
              chunk.map((c) => c.json),
            ]
          );
        }
      }

      // Rescues (incremental dirty-row upserts)
      const rescues = state.rescues || [];
      const nextRescueJson = new Map<string, string>();
      const dirtyRescues: Array<{ row: DatabaseState['rescues'][number]; json: string }> = [];
      for (const r of rescues) {
        const json = JSON.stringify(r);
        nextRescueJson.set(r.id, json);
        if (!this.hasCommittedSnapshot || this.lastRescueJson.get(r.id) !== json) {
          dirtyRescues.push({ row: r, json });
        }
      }
      if (rescues.length === 0) {
        if (!this.hasCommittedSnapshot || this.lastRescueJson.size > 0) {
          await client.query('DELETE FROM pscv_rescues');
        }
      } else {
        if (!this.hasCommittedSnapshot) {
          await client.query('DELETE FROM pscv_rescues WHERE NOT (id = ANY($1::text[]))', [
            Array.from(nextRescueJson.keys()),
          ]);
        } else {
          const removedRescueIds: string[] = [];
          for (const prevId of this.lastRescueJson.keys()) {
            if (!nextRescueJson.has(prevId)) removedRescueIds.push(prevId);
          }
          if (removedRescueIds.length > 0) {
            await client.query('DELETE FROM pscv_rescues WHERE id = ANY($1::text[])', [removedRescueIds]);
          }
        }
        for (let i = 0; i < dirtyRescues.length; i += 500) {
          const chunk = dirtyRescues.slice(i, i + 500);
          await client.query(
            `
            INSERT INTO pscv_rescues (id, patient_id, status, data, updated_at)
            SELECT t.id, t.patient_id, t.status, t.data, NOW()
            FROM UNNEST($1::text[], $2::text[], $3::text[], $4::jsonb[])
              AS t(id, patient_id, status, data)
            ON CONFLICT (id) DO UPDATE SET
              patient_id = EXCLUDED.patient_id,
              status = EXCLUDED.status,
              data = EXCLUDED.data,
              updated_at = NOW()
            `,
            [
              chunk.map((c) => c.row.id),
              chunk.map((c) => c.row.patientId),
              chunk.map((c) => c.row.status || ''),
              chunk.map((c) => c.json),
            ]
          );
        }
      }

      await client.query('COMMIT');
      this.lastMetaJson = nextMetaJson;
      this.lastPatientJson = nextPatientJson;
      this.lastNeedJson = nextNeedJson;
      this.lastApptJson = nextApptJson;
      this.lastRescueJson = nextRescueJson;
      this.hasCommittedSnapshot = true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public enqueueSave(stateSnapshot: DatabaseState): void {
    this.pendingState = stateSnapshot;
    if (this.drainScheduled) return;
    this.drainScheduled = true;
    this.writeChain = this.writeChain
      .then(async () => {
        while (this.pendingState) {
          const next = this.pendingState;
          this.pendingState = null;
          await this.saveStateImmediate(next);
        }
      })
      .catch((err) => {
        console.error('[PSCV PostgreSQL] Error persistiendo estado en PostgreSQL:', err?.message || err);
      })
      .finally(() => {
        this.drainScheduled = false;
        if (this.pendingState) {
          const again = this.pendingState;
          this.pendingState = null;
          this.enqueueSave(again);
        }
      });
  }

  public async loadAuditEntries(): Promise<AuditLogEntry[]> {
    const res = await this.pool.query<{ data: AuditLogEntry }>(
      'SELECT data FROM pscv_audit_log ORDER BY sequence_number ASC'
    );
    return res.rows.map((r) => r.data);
  }

  public async seedAuditEntries(entriesAsc: AuditLogEntry[]): Promise<void> {
    if (entriesAsc.length === 0) return;
    for (let i = 0; i < entriesAsc.length; i += 500) {
      const chunk = entriesAsc.slice(i, i + 500);
      await this.pool.query(
        `
        INSERT INTO pscv_audit_log (sequence_number, id, prev_hash, entry_hash, created_at, data)
        SELECT t.sequence_number, t.id, t.prev_hash, t.entry_hash, t.created_at, t.data
        FROM UNNEST($1::int[], $2::text[], $3::text[], $4::text[], $5::timestamptz[], $6::jsonb[])
          AS t(sequence_number, id, prev_hash, entry_hash, created_at, data)
        ON CONFLICT (sequence_number) DO NOTHING
        `,
        [
          chunk.map((e) => e.sequenceNumber ?? 0),
          chunk.map((e) => e.id),
          chunk.map((e) => e.prevHash || ''),
          chunk.map((e) => e.entryHash || ''),
          chunk.map((e) => e.createdAt),
          chunk.map((e) => JSON.stringify(e)),
        ]
      );
    }
  }

  public enqueueAuditEntry(entry: AuditLogEntry): void {
    this.writeChain = this.writeChain
      .then(async () => {
        await this.pool.query(
          `
          INSERT INTO pscv_audit_log (sequence_number, id, prev_hash, entry_hash, created_at, data)
          VALUES ($1, $2, $3, $4, $5, $6)
          ON CONFLICT (sequence_number) DO NOTHING
          `,
          [
            entry.sequenceNumber ?? 0,
            entry.id,
            entry.prevHash || '',
            entry.entryHash || '',
            entry.createdAt,
            JSON.stringify(entry),
          ]
        );
      })
      .catch((err) => {
        console.error('[PSCV PostgreSQL] Error escribiendo auditoría en PostgreSQL:', err?.message || err);
      });
  }

  public async flush(): Promise<void> {
    await this.writeChain;
  }

  public async close(): Promise<void> {
    await this.flush();
    await this.pool.end();
  }
}

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { buildCureptoSeedState, buildDefaultPrivacyPolicy, DatabaseState } from './seedCurepto';
import { ImmutableAuditStore } from './auditStore';
import {
  computePseudonymizedEhrId,
  decryptJsonEnvelope,
  encryptFieldValue,
  encryptJsonEnvelope,
  isEncryptedEnvelope,
  resolveDataEncryptionKey,
} from './cryptoStore';
import { resolveAuditHmacKey } from './deploymentProfile';
import {
  buildDefaultDpiaAssessments,
  buildDefaultRatRecords,
  computeCsirtDeadlines,
} from '../shared/chileanGovernance';
import {
  ensurePostgresDatabaseExists,
  getSanitizedEnvPostgresSummary,
  PostgresConnectionInfo,
  PostgresStore,
  resolvePostgresConfig,
} from './postgresStore';
import {
  AuditChainVerification,
  AuditLogEntry,
  ClinicalNeed,
  DatabaseConnectionStatus,
  Patient,
  RoleCode,
  SanitizedDatabaseConfig,
  UserAccount,
} from '../shared/types';
import {
  addDaysIso,
  generatePatientNeeds,
  normalizeClinicalRules,
  recomputePatientClinicalState,
} from '../shared/rulesEngine';
import { filterMinimizedRawFields } from '../shared/security';
import { tryBackfillBirthDateFromCapturedColumns } from '../shared/birthDate';
import {
  extractAllRawFields,
  hasDisplacedTarjeteroMarkers,
  normalizeHeader,
  parseFlexibleClinicalDate,
  parseTarjeteroRow,
  realignTarjeteroRow,
} from '../shared/tarjeteroParser';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'pscv_store.json');

function normalizeDatabaseState(parsed: DatabaseState): DatabaseState {
  parsed.clinicalRules = normalizeClinicalRules(parsed.clinicalRules || []);
  if (!parsed.privacyPolicy) {
    parsed.privacyPolicy = buildDefaultPrivacyPolicy(parsed.defaultCutDate || '2026-12-02');
  }
  if (!Array.isArray(parsed.arcopRequests)) {
    parsed.arcopRequests = [];
  } else {
    parsed.arcopRequests = parsed.arcopRequests.map((a) => ({
      ...a,
      institutionId: a.institutionId || 'inst-curepto',
    }));
  }
  if (!Array.isArray(parsed.securityIncidents)) {
    parsed.securityIncidents = [];
  } else {
    parsed.securityIncidents = parsed.securityIncidents.map((inc) => ({
      ...inc,
      institutionId: inc.institutionId || 'inst-curepto',
      csirtFinalReportDeadline:
        inc.csirtFinalReportDeadline || computeCsirtDeadlines(inc.detectedAt).csirtFinalReportDeadline,
    }));
  }
  if (!Array.isArray(parsed.ratRecords) || parsed.ratRecords.length === 0) {
    parsed.ratRecords = buildDefaultRatRecords(parsed.defaultCutDate || '2026-12-02');
  }
  if (!Array.isArray(parsed.dpiaAssessments) || parsed.dpiaAssessments.length === 0) {
    parsed.dpiaAssessments = buildDefaultDpiaAssessments(parsed.defaultCutDate || '2026-12-02');
  }
  if (!parsed.authCredentials || typeof parsed.authCredentials !== 'object') {
    parsed.authCredentials = {};
  }
  if (!parsed.mfaSecrets || typeof parsed.mfaSecrets !== 'object') {
    parsed.mfaSecrets = {};
  } else {
    const encKey = resolveDataEncryptionKey();
    if (encKey) {
      for (const rec of Object.values(parsed.mfaSecrets)) {
        if (rec && rec.secret && !rec.secret.startsWith('enc:v1:')) {
          rec.secret = encryptFieldValue(rec.secret, encKey);
        }
      }
    }
  }
  if (!parsed.authLockouts || typeof parsed.authLockouts !== 'object') {
    parsed.authLockouts = {};
  }
  if (!parsed.roleOverrides || typeof parsed.roleOverrides !== 'object') {
    parsed.roleOverrides = {};
  }
  if (!parsed.pseudonymSalt) {
    parsed.pseudonymSalt = crypto.randomBytes(32).toString('hex');
  }
  const pseudoSalt = parsed.pseudonymSalt;
  parsed.patients = (parsed.patients || []).map((p) => {
    const safeExternalEhrId =
      p.externalEhrId && /^\d{7,8}(?:-[\dkK])?$/.test(p.externalEhrId.trim())
        ? computePseudonymizedEhrId(p.externalEhrId, pseudoSalt)
        : p.externalEhrId;
    return {
    ...p,
    externalEhrId: safeExternalEhrId,
    diagnoses: Array.isArray(p.diagnoses) ? p.diagnoses : [],
    vitals: Array.isArray(p.vitals) ? p.vitals : [],
    labs: Array.isArray(p.labs) ? p.labs : [],
    encounters: Array.isArray(p.encounters) ? p.encounters : [],
    medications: Array.isArray(p.medications) ? p.medications : [],
    pharmacyReviews: Array.isArray(p.pharmacyReviews) ? p.pharmacyReviews : [],
    referrals: Array.isArray(p.referrals) ? p.referrals : [],
    ges: Array.isArray(p.ges) ? p.ges : [],
    cvRiskHistory: Array.isArray(p.cvRiskHistory) ? p.cvRiskHistory : [],
    foot: p.foot
      ? { ...p.foot, lesions: Array.isArray(p.foot.lesions) ? p.foot.lesions : [] }
      : null,
    cvRisk: p.cvRisk
      ? {
          ...p.cvRisk,
          factorsConsidered: Array.isArray(p.cvRisk.factorsConsidered) ? p.cvRisk.factorsConsidered : [],
          missingData: Array.isArray(p.cvRisk.missingData) ? p.cvRisk.missingData : [],
        }
      : {
          id: `rcv-${p.id || 'gen'}`,
          assessedAt: '2026-12-02',
          recordedRisk: 'No evaluable',
          recalculatedRisk: 'No evaluable',
          preventionType: 'Primaria',
          ruleVersion: 'v1.0',
          normativeSource: 'MINSAL',
          factorsConsidered: [],
          missingData: [],
          validationStatus: 'Pendiente de validación',
          validatedBy: null,
        },
    renal: p.renal || {
      id: `ren-${p.id || 'gen'}`,
      assessedAt: '2026-12-02',
      gStage: 'Sin dato',
      aStage: 'Sin dato',
      confirmationStatus: 'Evaluación incompleta',
      egfrMethod: 'CKD-EPI 2021',
      normativeSource: 'MINSAL',
      persistencyChecked: false,
    },
    ecicep: p.ecicep || {
      id: `eci-${p.id || 'gen'}`,
      stratum: 'G0',
      chronicConditionsCount: 0,
      dependencyLevel: 'Autovalente',
      ruralAccessBarriers: 'Ninguna',
      supportNetwork: 'Adecuada',
      caseManagerName: 'Sin asignar',
      assessedAt: '2026-12-02',
      integratedCareActive: false,
      carePlan: null,
    },
    };
  });
  const defaultCut = parsed.defaultCutDate || '2026-12-02';
  const minimizeSensitive = parsed.privacyPolicy?.minimizeSensitiveExcelColumns ?? true;
  parsed.patients = parsed.patients.map((patient) => {
    const repaired = repairPersistedShiftedTarjeteroPatient(patient, defaultCut, minimizeSensitive);
    tryBackfillBirthDateFromCapturedColumns(repaired, parseFlexibleClinicalDate);
    return repaired;
  });
  return parsed;
}

function repairPersistedShiftedTarjeteroPatient(
  patient: Patient,
  defaultCutDate: string,
  minimizeSensitive: boolean
): Patient {
  let repaired = false;
  const hasFootSpecialist = patient.encounters.some(
    (e) => e.sourceSystem?.startsWith('Pie Diabético') || e.sourceSystem?.startsWith('Podología')
  );

  for (const enc of patient.encounters) {
    if (!enc.sourceSystem?.startsWith('Tarjetero') || !enc.rawPayload) continue;
    if (!hasDisplacedTarjeteroMarkers(enc.rawPayload)) continue;

    const repairedRaw = realignTarjeteroRow(enc.rawPayload);
    const repairedParsed = parseTarjeteroRow(repairedRaw, enc.encounterDate || defaultCutDate);
    enc.rawPayload = extractAllRawFields(repairedRaw);

    // Replace boolean-column diagnoses previously derived from shifted Tarjetero columns (keep CIE-10 & other sources)
    patient.diagnoses = patient.diagnoses.filter(
      (d) => !(d.source === enc.sourceSystem && d.conditionCode === d.category)
    );
    for (const cat of repairedParsed.diagnoses) {
      if (!patient.diagnoses.some((d) => d.category === cat && d.isActive)) {
        patient.diagnoses.push({
          id: `dx-${crypto.randomUUID().slice(0, 8)}`,
          conditionCode: cat,
          conditionLabel: cat,
          category: cat,
          diagnosedAt: repairedParsed.controlDate || repairedParsed.attentionDate || defaultCutDate,
          isActive: true,
          source: enc.sourceSystem,
        });
      }
    }

    if (!hasFootSpecialist) {
      const hasFootSignal =
        repairedParsed.footFlags.activeUlcer ||
        repairedParsed.footFlags.amputation ||
        repairedParsed.footFlags.neuropathy ||
        repairedParsed.footFlags.padPulses;
      patient.foot = hasFootSignal
        ? {
            id: patient.foot?.id || `foot-${patient.id}`,
            assessedAt: repairedParsed.controlDate || defaultCutDate,
            ulcerHistory: repairedParsed.footFlags.activeUlcer,
            amputationHistory: repairedParsed.footFlags.amputation,
            monofilamentLeft: repairedParsed.footFlags.neuropathy ? 'Disminuido' : 'Normal',
            monofilamentRight: repairedParsed.footFlags.neuropathy ? 'Disminuido' : 'Normal',
            pulsesStatus: repairedParsed.footFlags.padPulses ? 'Disminuidos' : 'Presentes bilaterales',
            deformities: repairedParsed.footFlags.amputationType || 'Sin deformidades registradas',
            skinStatus: repairedParsed.footFlags.activeUlcer ? 'Lesión activa' : 'Íntegra',
            riskCategory:
              repairedParsed.footFlags.activeUlcer || repairedParsed.footFlags.amputation
                ? 'Máximo / Pie ulcerado'
                : repairedParsed.footFlags.neuropathy || repairedParsed.footFlags.padPulses
                ? 'Alto'
                : 'Bajo',
            lesions: patient.foot?.lesions || [],
            podologyDate: repairedParsed.controlDate || defaultCutDate,
            nextDueAt: patient.foot?.nextDueAt ?? null,
          }
        : null;
    }

    const baseDate = repairedParsed.controlDate || defaultCutDate;
    const repairedIngredientKeys = new Set(
      repairedParsed.medications.map((m) => normalizeHeader(m.activeIngredient))
    );
    patient.medications = patient.medications.filter((m) => {
      const isTarjeteroMed =
        !m.endedAt &&
        m.startedAt === baseDate &&
        (m.dose === 'Esquema vigente' || m.dose === '100 mg/día');
      if (!isTarjeteroMed) return true;
      return repairedIngredientKeys.has(normalizeHeader(m.activeIngredient));
    });
    for (const med of repairedParsed.medications) {
      const exists = patient.medications.some(
        (m) => normalizeHeader(m.drugName) === normalizeHeader(med.drugName) && !m.endedAt
      );
      if (!exists) {
        patient.medications.push({
          id: `med-${crypto.randomUUID().slice(0, 8)}`,
          drugName: med.drugName,
          activeIngredient: med.activeIngredient,
          dose: med.dose,
          frequency: 'Cada 24 horas',
          route: 'Oral',
          startedAt: baseDate,
          endedAt: null,
          adherence: 'Alta',
          intolerances: null,
          contraindications: null,
          responsibleName: repairedParsed.professionalName || patient.responsibleName,
          heartsStep: med.heartsStep,
          fofarProgram: true,
          lastDispensedAt: baseDate,
          coverageDays: 30,
          nextPickupDueAt: addDaysIso(baseDate, 30),
          prescriptionExpiresAt: addDaysIso(baseDate, 180),
          moriskyScore: 'Adherente',
        });
      }
    }

    const matchSource = enc.sourceSystem.match(/^Tarjetero \((.+)\)$/);
    const sourceFile = matchSource ? matchSource[1] : enc.sourceSystem;
    const { keptFields } = filterMinimizedRawFields(enc.rawPayload, minimizeSensitive);
    patient.capturedColumns = patient.capturedColumns || {};
    for (const [col, meta] of Object.entries(patient.capturedColumns)) {
      if (meta?.sourceFile === sourceFile && !(col in keptFields)) {
        delete patient.capturedColumns[col];
      }
    }
    for (const [col, val] of Object.entries(keptFields)) {
      patient.capturedColumns[col] = {
        value: val,
        sourceFile,
        updatedAt: repairedParsed.controlDate || repairedParsed.attentionDate || defaultCutDate,
      };
    }

    patient.smoking = repairedParsed.riskFactors.tabaquismo || undefined;
    patient.sedentary = repairedParsed.riskFactors.sedentarismo || undefined;
    patient.venousUlcerActive = repairedParsed.footFlags.venousUlcer || undefined;
    repaired = true;
  }

  if (patient.capturedColumns) {
    const flat: Record<string, unknown> = {};
    for (const [k, meta] of Object.entries(patient.capturedColumns)) {
      flat[k] = meta?.value ?? null;
    }
    if (hasDisplacedTarjeteroMarkers(flat)) {
      const alignedFlat = realignTarjeteroRow(flat);
      const oldCaptured = { ...patient.capturedColumns };
      const nextCaptured: NonNullable<Patient['capturedColumns']> = {};
      for (const [k, val] of Object.entries(alignedFlat)) {
        if (val === null || val === undefined || String(val).trim() === '') continue;
        const meta =
          oldCaptured[k] ||
          Object.values(oldCaptured).find((m) => String(m?.value ?? '').trim() === String(val).trim());
        nextCaptured[k] = {
          value: typeof val === 'number' || typeof val === 'string' ? val : String(val),
          sourceFile: meta?.sourceFile || 'Tarjetero',
          updatedAt: meta?.updatedAt || defaultCutDate,
        };
      }
      patient.capturedColumns = nextCaptured;
      repaired = true;
    }
  }

  if (!repaired) return patient;
  try {
    return recomputePatientClinicalState(patient, defaultCutDate);
  } catch {
    return patient;
  }
}

export class PscvRepository {
  private state: DatabaseState;
  private auditStore: ImmutableAuditStore;
  private pgStore: PostgresStore | null = null;
  private pgSource: 'env' | 'runtime' | 'none' = 'none';
  private pgMeta: SanitizedDatabaseConfig | null = null;
  private lastPgError: string | null = null;
  private initialized = false;

  constructor() {
    this.state = this.loadOrSeed();
    const retentionYears = this.state.privacyPolicy?.retentionYears ?? 15;
    this.auditStore = new ImmutableAuditStore(
      DATA_DIR,
      this.state.auditLogs || [],
      retentionYears,
      resolveAuditHmacKey()
    );
    this.state.auditLogs = this.auditStore.listDescending(200);
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    const pgConfig = resolvePostgresConfig();
    if (!pgConfig) {
      return;
    }

    const store = new PostgresStore(pgConfig);
    try {
      try {
        await store.ensureSchema();
      } catch (schemaErr: unknown) {
        const errCode = (schemaErr as { code?: string })?.code;
        if (errCode === '3D000') {
          const createdRes = await ensurePostgresDatabaseExists(pgConfig);
          if (createdRes.created) {
            console.log(`[PSCV PostgreSQL] Base de datos "${createdRes.database}" creada automáticamente.`);
          }
          await store.ensureSchema();
        } else {
          throw schemaErr;
        }
      }
      const loaded = await store.loadState();
      if (loaded && Array.isArray(loaded.patients)) {
        this.state = normalizeDatabaseState(loaded);
        const pgAudit = await store.loadAuditEntries();
        this.auditStore.hydrateFromExternal(pgAudit);
        this.state.auditLogs = this.auditStore.listDescending(200);
        console.log(
          `[PSCV PostgreSQL] Conectado a ${store.label} (${this.state.patients.length} pacientes cargados desde BD).`
        );
      } else {
        // Primera inicialización en PostgreSQL institucional: conserva catálogos/reglas pero sin pacientes ni movimientos sintéticos
        this.state = normalizeDatabaseState({
          ...this.state,
          demoMode: false,
          patients: [],
          clinicalNeeds: [],
          appointments: [],
          rescues: [],
          cohorts: [],
          remSnapshots: [],
          notifications: [],
          dataQualityIssues: [],
          importJobs: [],
          auditLogs: [],
        });
        this.auditStore.hydrateFromExternal([]);
        await store.saveStateImmediate(this.state);
        console.log(
          `[PSCV PostgreSQL] Base institucional inicializada limpia en ${store.label} (0 pacientes).`
        );
      }
      this.pgStore = store;
      this.pgSource = 'env';
      this.pgMeta = getSanitizedEnvPostgresSummary();
      this.lastPgError = null;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastPgError = msg;
      console.error(`[PSCV PostgreSQL] No se pudo conectar a ${pgConfig.label}: ${msg}`);
      console.error('[PSCV PostgreSQL] Usando almacenamiento local JSON de respaldo (data/pscv_store.json).');
      await store.close().catch(() => {});
    }
  }

  public getStorageMode(): 'postgres' | 'json' {
    return this.pgStore ? 'postgres' : 'json';
  }

  public getDatabaseStatus(): DatabaseConnectionStatus {
    return {
      storageMode: this.getStorageMode(),
      connected: Boolean(this.pgStore),
      source: this.pgStore ? this.pgSource : 'none',
      activeLabel: this.pgStore?.label || null,
      lastError: this.lastPgError,
      patientCount: this.state.patients.length,
      auditCount: this.auditStore.getTotalCount(),
      config: this.pgMeta || getSanitizedEnvPostgresSummary(),
    };
  }

  public async connectPostgres(
    info: PostgresConnectionInfo,
    meta: SanitizedDatabaseConfig,
    options?: { syncMode?: 'load_or_seed' | 'push_local'; createDatabaseIfMissing?: boolean }
  ): Promise<{
    actionTaken: 'loaded_existing' | 'initialized_from_local';
    loadedPatientsCount: number;
    createdDatabase: boolean;
  }> {
    const syncMode = options?.syncMode ?? 'load_or_seed';
    const createDatabaseIfMissing = options?.createDatabaseIfMissing ?? true;
    const nextStore = new PostgresStore(info);
    let createdDatabase = false;
    try {
      try {
        await nextStore.ensureSchema();
      } catch (schemaErr: unknown) {
        const errCode = (schemaErr as { code?: string })?.code;
        if (errCode === '3D000' && createDatabaseIfMissing) {
          const createdRes = await ensurePostgresDatabaseExists(info);
          createdDatabase = createdRes.created;
          await nextStore.ensureSchema();
        } else {
          throw schemaErr;
        }
      }
      let actionTaken: 'loaded_existing' | 'initialized_from_local' = 'initialized_from_local';

      if (syncMode === 'load_or_seed') {
        const loaded = await nextStore.loadState();
        if (loaded && Array.isArray(loaded.patients)) {
          this.state = normalizeDatabaseState(loaded);
          const pgAudit = await nextStore.loadAuditEntries();
          this.auditStore.hydrateFromExternal(pgAudit);
          this.state.auditLogs = this.auditStore.listDescending(200);
          actionTaken = 'loaded_existing';
        } else {
          this.state = normalizeDatabaseState({
            ...this.state,
            demoMode: false,
            patients: [],
            clinicalNeeds: [],
            appointments: [],
            rescues: [],
            cohorts: [],
            remSnapshots: [],
            notifications: [],
            dataQualityIssues: [],
            importJobs: [],
            auditLogs: [],
          });
          this.auditStore.hydrateFromExternal([]);
          await nextStore.saveStateImmediate(this.state);
          actionTaken = 'initialized_from_local';
        }
      } else {
        this.state.demoMode = false;
        await nextStore.saveStateImmediate(this.state);
        await nextStore.seedAuditEntries(this.auditStore.getAllAscending());
        actionTaken = 'initialized_from_local';
      }

      const previousStore = this.pgStore;
      this.pgStore = nextStore;
      this.pgSource = 'runtime';
      this.pgMeta = meta;
      this.lastPgError = null;
      if (previousStore) {
        await previousStore.close().catch(() => {});
      }
      this.persist();

      return {
        actionTaken,
        loadedPatientsCount: this.state.patients.length,
        createdDatabase,
      };
    } catch (err) {
      await nextStore.close().catch(() => {});
      throw err;
    }
  }

  public async disconnectPostgres(): Promise<void> {
    if (this.pgStore) {
      await this.pgStore.close();
      this.pgStore = null;
    }
    this.pgSource = 'none';
    this.lastPgError = null;
  }

  public async close(): Promise<void> {
    if (this.pgStore) {
      await this.pgStore.close();
      this.pgStore = null;
    }
    this.pgSource = 'none';
  }

  private loadOrSeed(): DatabaseState {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      } else {
        try {
          fs.chmodSync(DATA_DIR, 0o700);
        } catch {
          // Ignore chmod on non-POSIX filesystems
        }
      }
      if (fs.existsSync(STORE_PATH)) {
        try {
          fs.chmodSync(STORE_PATH, 0o600);
        } catch {
          // Ignore chmod on non-POSIX filesystems
        }
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        let parsedObj: unknown = JSON.parse(raw);
        if (isEncryptedEnvelope(parsedObj)) {
          const encKey = resolveDataEncryptionKey();
          if (!encKey) {
            throw new Error(
              'El almacén local está cifrado con AES-256-GCM, pero DATA_ENCRYPTION_KEY no está configurada.'
            );
          }
          const decryptedJson = decryptJsonEnvelope(parsedObj, encKey);
          parsedObj = JSON.parse(decryptedJson);
        }
        const parsed = parsedObj as DatabaseState;
        if (parsed && Array.isArray(parsed.patients) && parsed.patients.length > 0) {
          return normalizeDatabaseState(parsed);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('AES-256-GCM') || msg.includes('Unsupported state or unable to authenticate')) {
        throw new Error(
          'No fue posible descifrar data/pscv_store.json: verifique DATA_ENCRYPTION_KEY en el servidor.'
        );
      }
      // Fall back to fresh synthetic seed if store file is missing or unreadable
    }
    const seeded = buildCureptoSeedState();
    seeded.clinicalRules = normalizeClinicalRules(seeded.clinicalRules);
    this.persist(seeded);
    return seeded;
  }

  private persist(nextState?: DatabaseState): void {
    if (nextState) {
      this.state = nextState;
    }
    this.state.lastUpdatedAt = new Date().toISOString();

    if (this.pgStore) {
      this.pgStore.enqueueSave(this.state);
    }

    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      const plaintext = JSON.stringify(this.state);
      const encKey = resolveDataEncryptionKey();
      const serialized = encKey
        ? JSON.stringify(encryptJsonEnvelope(plaintext, encKey))
        : plaintext;
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf-8', mode: 0o600 });
      try {
        fs.chmodSync(tmpPath, 0o600);
      } catch {
        // Ignore chmod errors on non-POSIX filesystems
      }
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      if (!this.pgStore) {
        throw err;
      }
    }
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public getUserById(userId?: string): UserAccount | null {
    if (!userId) return null;
    const found = this.state.users.find((u) => u.id === userId && u.isActive);
    return found ?? null;
  }

  public appendAudit(params: {
    user: UserAccount;
    actionType: string;
    entityType: string;
    entityId: string;
    previousState?: unknown;
    newState?: unknown;
    reason?: string;
    ipAddress?: string;
    userAgent?: string;
  }): AuditLogEntry {
    const retentionYears = this.state.privacyPolicy?.retentionYears ?? 15;
    const signedEntry = this.auditStore.appendRaw(
      {
        id: `aud-${crypto.randomUUID().slice(0, 8)}`,
        userId: params.user.id,
        userName: params.user.fullName,
        userRole: params.user.roleCode as RoleCode,
        actionType: params.actionType,
        entityType: params.entityType,
        entityId: params.entityId,
        previousState: params.previousState !== undefined ? JSON.stringify(params.previousState) : undefined,
        newState: params.newState !== undefined ? JSON.stringify(params.newState) : undefined,
        reason: params.reason,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        operationId: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      },
      retentionYears
    );

    if (this.pgStore) {
      this.pgStore.enqueueAuditEntry(signedEntry);
    }

    // Keep recent view mirrored in memory without truncating the append-only NDJSON log on disk
    this.state.auditLogs = this.auditStore.listDescending(200);
    return signedEntry;
  }

  public getAuditLogs(limit = 500): AuditLogEntry[] {
    return this.auditStore.listDescending(limit);
  }

  public getAuditTotalCount(): number {
    return this.auditStore.getTotalCount();
  }

  public verifyAuditChain(): AuditChainVerification {
    const retentionYears = this.state.privacyPolicy?.retentionYears ?? 15;
    return this.auditStore.verify(retentionYears);
  }

  public recomputePatientAndNeeds(patient: Patient, cutDate = this.state.defaultCutDate): void {
    const updated = recomputePatientClinicalState(patient, cutDate);
    patient.renal = updated.renal;
    patient.cvRisk = updated.cvRisk;
    patient.htaCompensated = updated.htaCompensated;
    patient.dm2Compensated = updated.dm2Compensated;
    patient.ldlCompensated = updated.ldlCompensated;
    patient.multifactorialControlled = updated.multifactorialControlled;
    patient.daysSinceLastControl = updated.daysSinceLastControl;
    patient.isMissedFollowUp = updated.isMissedFollowUp;

    const existingByKey = new Map(
      this.state.clinicalNeeds
        .filter((n) => n.patientId === patient.id)
        .map((n) => [n.dedupKey, n])
    );
    const freshNeeds = generatePatientNeeds(patient, this.state.clinicalRules, cutDate).map((n) => {
      const prev = existingByKey.get(n.dedupKey);
      if (prev) {
        return {
          ...n,
          id: prev.id,
          status: prev.status,
          responsibleName: prev.responsibleName,
          actionsTaken: prev.actionsTaken,
          outcome: prev.outcome,
          justification: prev.justification,
          validatedBy: prev.validatedBy ?? null,
          validatedAt: prev.validatedAt ?? null,
          linkedAppointmentId: prev.linkedAppointmentId ?? null,
        };
      }
      return n;
    });

    const otherNeeds = this.state.clinicalNeeds.filter((n) => n.patientId !== patient.id);
    this.state.clinicalNeeds = [...freshNeeds, ...otherNeeds];
  }

  public getWorkspaceSnapshotAtCutDate(institutionId: string, sectorId: string, cutDate: string): {
    patients: Patient[];
    clinicalNeeds: ClinicalNeed[];
    appointments: DatabaseState['appointments'];
    rescues: DatabaseState['rescues'];
  } {
    const list = this.state.patients || [];
    const scoped = list.filter((p) => {
      if (!p) return false;
      if (institutionId !== 'ALL' && p.institutionId && p.institutionId !== institutionId) return false;
      if (sectorId !== 'ALL' && p.sectorId && p.sectorId !== sectorId) return false;
      return true;
    });

    const isDefaultCut = !cutDate || cutDate === this.state.defaultCutDate;
    const patients = isDefaultCut
      ? scoped
      : scoped.map((p) => {
          try {
            return recomputePatientClinicalState(p, cutDate);
          } catch {
            return p;
          }
        });

    const patientIdSet = new Set(patients.map((p) => p.id));
    let clinicalNeeds = (this.state.clinicalNeeds || []).filter((n) => n && patientIdSet.has(n.patientId));

    if (!isDefaultCut) {
      const existingByKey = new Map(clinicalNeeds.map((n) => [n.dedupKey, n]));
      clinicalNeeds = patients.flatMap((p) =>
        generatePatientNeeds(p, this.state.clinicalRules, cutDate).map((n) => {
          const prev = existingByKey.get(n.dedupKey);
          return prev
            ? {
                ...n,
                id: prev.id,
                status: prev.status,
                responsibleName: prev.responsibleName,
                actionsTaken: prev.actionsTaken,
                outcome: prev.outcome,
                justification: prev.justification,
                validatedBy: prev.validatedBy ?? null,
                validatedAt: prev.validatedAt ?? null,
                linkedAppointmentId: prev.linkedAppointmentId ?? null,
              }
            : n;
        })
      );
    }

    return {
      patients,
      clinicalNeeds,
      appointments: (this.state.appointments || []).filter((a) => a && patientIdSet.has(a.patientId)),
      rescues: (this.state.rescues || []).filter((r) => r && patientIdSet.has(r.patientId)),
    };
  }

  public recomputePatientsBatchAndNeeds(
    patients: Patient[],
    cutDate = this.state.defaultCutDate
  ): void {
    if (patients.length === 0) return;

    const uniquePatients: Patient[] = [];
    const touchedIds = new Set<string>();
    for (const p of patients) {
      if (p && !touchedIds.has(p.id)) {
        touchedIds.add(p.id);
        uniquePatients.push(p);
      }
    }

    const existingByPatientAndKey = new Map<string, ClinicalNeed>();
    const preservedOtherNeeds: ClinicalNeed[] = [];
    for (const n of this.state.clinicalNeeds) {
      if (touchedIds.has(n.patientId)) {
        existingByPatientAndKey.set(`${n.patientId}::${n.dedupKey}`, n);
      } else {
        preservedOtherNeeds.push(n);
      }
    }

    const freshBatchNeeds: ClinicalNeed[] = [];
    for (const patient of uniquePatients) {
      const updated = recomputePatientClinicalState(patient, cutDate);
      patient.renal = updated.renal;
      patient.cvRisk = updated.cvRisk;
      patient.htaCompensated = updated.htaCompensated;
      patient.dm2Compensated = updated.dm2Compensated;
      patient.ldlCompensated = updated.ldlCompensated;
      patient.multifactorialControlled = updated.multifactorialControlled;
      patient.daysSinceLastControl = updated.daysSinceLastControl;
      patient.isMissedFollowUp = updated.isMissedFollowUp;

      const generated = generatePatientNeeds(patient, this.state.clinicalRules, cutDate);
      for (const n of generated) {
        const prev = existingByPatientAndKey.get(`${patient.id}::${n.dedupKey}`);
        if (prev) {
          freshBatchNeeds.push({
            ...n,
            id: prev.id,
            status: prev.status,
            responsibleName: prev.responsibleName,
            actionsTaken: prev.actionsTaken,
            outcome: prev.outcome,
            justification: prev.justification,
            validatedBy: prev.validatedBy ?? null,
            validatedAt: prev.validatedAt ?? null,
            linkedAppointmentId: prev.linkedAppointmentId ?? null,
          });
        } else {
          freshBatchNeeds.push(n);
        }
      }
    }

    this.state.clinicalNeeds = [...freshBatchNeeds, ...preservedOtherNeeds];
  }

  public recomputeAllNeeds(cutDate = this.state.defaultCutDate): void {
    this.recomputePatientsBatchAndNeeds(this.state.patients, cutDate);
    this.persist();
  }

  public save(): void {
    this.persist();
  }

  public resetDemo(user: UserAccount, reqMeta?: { ipAddress?: string; userAgent?: string }): DatabaseState {
    const preservedCredentials = { ...(this.state.authCredentials || {}) };
    const preservedMfa = { ...(this.state.mfaSecrets || {}) };
    const preservedSalt = this.state.pseudonymSalt;
    const preservedVersions = new Map(
      this.state.users.map((u) => [u.id, u.sessionVersion ?? 1])
    );
    const fresh = buildCureptoSeedState();
    fresh.clinicalRules = normalizeClinicalRules(fresh.clinicalRules);
    fresh.authCredentials = preservedCredentials;
    fresh.mfaSecrets = preservedMfa;
    if (preservedSalt) fresh.pseudonymSalt = preservedSalt;
    fresh.users = fresh.users.map((u) => ({
      ...u,
      sessionVersion: preservedVersions.get(u.id) ?? u.sessionVersion ?? 1,
    }));
    // Preserve append-only immutable audit chain on disk across demo resets
    this.state = fresh;
    this.appendAudit({
      user,
      actionType: 'RESTAURAR_AMBIENTE_DEMO',
      entityType: 'System',
      entityId: 'demo-environment',
      reason: 'Restauración autorizada de datos sintéticos Hospital de Curepto (bitácora inmutable preservada)',
      ipAddress: reqMeta?.ipAddress,
      userAgent: reqMeta?.userAgent,
    });
    this.persist();
    return this.state;
  }
}

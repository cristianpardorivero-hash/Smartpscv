import { describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  filterMinimizedRawFields,
  isSafeHttpsUrl,
  sanitizeExcelCell,
  sanitizeExternalUrl,
  scanAndSanitizeForDlp,
} from '../src/shared/security';
import {
  GENESIS_AUDIT_HASH,
  ImmutableAuditStore,
  computeAuditEntryHash,
  computeRetentionUntil,
  verifyAuditEntries,
} from '../src/server/auditStore';
import {
  buildWatermarkedXlsxBuffer,
  parseUploadedSpreadsheet,
  validateZipArchiveLimits,
} from '../src/server/excelService';
import {
  canAccessInstitution,
  canAccessPatient,
  canAccessSector,
  hasNetworkScope,
  validateWorkspaceScope,
} from '../src/shared/accessScope';
import { executeNominalImport } from '../src/server/importProcessor';
import { buildCureptoSeedState } from '../src/server/seedCurepto';
import { parsePieDiabeticoRow, parseTarjeteroRow } from '../src/shared/tarjeteroParser';
import {
  ACCOUNT_LOCKOUT_DURATION_MS,
  ACCOUNT_LOCKOUT_MAX_ATTEMPTS,
  AccountLockoutTracker,
  SESSION_IDLE_TIMEOUT_MS,
  validatePasswordPolicy,
} from '../src/server/auth';
import {
  computePseudonymizedEhrId,
  decryptFieldValue,
  decryptJsonEnvelope,
  encryptFieldValue,
  encryptJsonEnvelope,
  isEncryptedEnvelope,
  resolveDataEncryptionKey,
} from '../src/server/cryptoStore';
import { resolveAuditHmacKey, resolveDeploymentConfig } from '../src/server/deploymentProfile';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashRecoveryCode,
  MfaChallengeManager,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from '../src/server/totp';
import { projectPatientForSome } from '../src/shared/somePrivacy';
import {
  addChileanBusinessDaysIso,
  computeCsirtDeadlines,
  isChileanBusinessDay,
} from '../src/shared/chileanGovernance';
import { mapPatientToFhirBundle } from '../src/server/fhirAdapter';
import { AuditLogEntry } from '../src/shared/types';

describe('P1 Security Controls — URL, Excel Injection & DLP', () => {
  it('allows only https:// URLs and rejects javascript:, data:, http:, and malformed URLs', () => {
    expect(isSafeHttpsUrl('https://www.minsal.cl/guia-pscv.pdf')).toBe(true);
    expect(sanitizeExternalUrl(' https://diprece.minsal.cl/norma ')).toBe('https://diprece.minsal.cl/norma');

    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpsUrl('http://minsal.cl/insecure')).toBe(false);
    expect(isSafeHttpsUrl('vbscript:msgbox(1)')).toBe(false);
    expect(sanitizeExternalUrl('javascript:alert(document.cookie)')).toBeNull();
  });

  it('neutralizes Excel/CSV formula injection while preserving numbers and safe clinical text', () => {
    expect(sanitizeExcelCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeExcelCell('+HYPERLINK("https://evil.test")')).toBe('\'+HYPERLINK("https://evil.test")');
    expect(sanitizeExcelCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(sanitizeExcelCell('-2+3+cmd|\' /C calc\'!A0')).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(sanitizeExcelCell('\t=1+1')).toBe("'\t=1+1");

    expect(sanitizeExcelCell(7.4)).toBe(7.4);
    expect(sanitizeExcelCell(-1.5)).toBe(-1.5);
    expect(sanitizeExcelCell('128/78 mmHg')).toBe('128/78 mmHg');
    expect(sanitizeExcelCell('Paciente compensado')).toBe('Paciente compensado');
  });

  it('detects and redacts Chilean RUT, phone numbers, emails, and cohort patient names (accent-insensitive)', () => {
    const result = scanAndSanitizeForDlp(
      'Revisar caso de maria soto riquelme RUT 12.345.678-K teléfono +56 9 8765 4321 correo maria@ejemplo.cl',
      ['María Soto Riquelme', 'Juan Pérez']
    );

    expect(result.hasFindings).toBe(true);
    const types = new Set(result.findings.map((f) => f.type));
    expect(types.has('RUT_CHILENO')).toBe(true);
    expect(types.has('TELEFONO')).toBe(true);
    expect(types.has('CORREO_ELECTRONICO')).toBe(true);
    expect(types.has('NOMBRE_PACIENTE')).toBe(true);

    expect(result.redactedText).toContain('[RUT_REDACTADO]');
    expect(result.redactedText).toContain('[TELEFONO_REDACTADO]');
    expect(result.redactedText).toContain('[CORREO_REDACTADO]');
    expect(result.redactedText).toContain('[PACIENTE_REDACTADO]');
    expect(result.redactedText).not.toContain('12.345.678-K');
    expect(result.redactedText).not.toContain('maria@ejemplo.cl');
  });

  it('allows clean aggregated clinical questions without false DLP positives', () => {
    const clean = scanAndSanitizeForDlp(
      '¿Qué porcentaje de la cohorte DM2 tiene HbA1c >= 8% y controles vencidos por sector?',
      ['María Soto Riquelme']
    );
    expect(clean.hasFindings).toBe(false);
    expect(clean.findings).toHaveLength(0);
  });
});

describe('P1 Server-Side ExcelJS Export & Import Security', () => {
  it('generates watermarked XLSX with Metadatos_Seguridad sheet, neutralizes formulas, and round-trips via parseUploadedSpreadsheet', async () => {
    const { buffer, contentSha256 } = await buildWatermarkedXlsxBuffer({
      sheetName: 'Nomina_PSCV',
      rows: [
        { Paciente: '=HYPERLINK("https://evil.example","Click")', HbA1c: 7.2, Sector: 'Urbano' },
        { Paciente: 'Paciente Seguro', HbA1c: 6.4, Sector: 'Rural' },
      ],
      exportedBy: 'Dra. Referente PSCV',
      userRole: 'REFERENTE_PSCV',
      institutionName: 'Hospital de Curepto',
      moduleName: 'Pacientes',
      exportType: 'NOMINA_PSCV',
      operationId: 'op-test-001',
    });

    expect(buffer.byteLength).toBeGreaterThan(1000);
    expect(contentSha256).toMatch(/^[a-f0-9]{64}$/);

    const parsed = await parseUploadedSpreadsheet('nomina.xlsx', buffer.toString('base64'));
    expect(parsed.sheetNames).toContain('Nomina_PSCV');
    expect(parsed.sheetNames).toContain('Metadatos_Seguridad');

    const dataRows = parsed.sheetsData['Nomina_PSCV'];
    expect(dataRows).toHaveLength(2);
    expect(String(dataRows[0].Paciente)).toMatch(/^'=HYPERLINK/);
    expect(dataRows[1].HbA1c).toBe(6.4);

    const metaRows = parsed.sheetsData['Metadatos_Seguridad'];
    const opRow = metaRows.find((r) => r['Campo de Trazabilidad'] === 'ID de Operación Auditoría');
    expect(opRow?.['Valor Certificado por Servidor']).toBe('op-test-001');
  });

  it('rejects legacy .xls files and non-ZIP spoofed .xlsx uploads, while parsing semicolon Chilean CSV', async () => {
    await expect(
      parseUploadedSpreadsheet('tarjetero.xls', Buffer.from('fake-xls-content').toString('base64'))
    ).rejects.toThrow(/legado \.xls/i);

    await expect(
      parseUploadedSpreadsheet('fake.xlsx', Buffer.from('NOT_A_ZIP_HEADER').toString('base64'))
    ).rejects.toThrow(/válido/i);

    const csv = 'RUT;Nombre;HbA1c\n12345678-9;Ana Prueba;6.8\n';
    const parsedCsv = await parseUploadedSpreadsheet('carga.csv', Buffer.from(csv, 'utf-8').toString('base64'));
    expect(parsedCsv.sheetNames).toEqual(['CSV']);
    expect(parsedCsv.sheetsData.CSV).toHaveLength(1);
    expect(parsedCsv.sheetsData.CSV[0].RUT).toBe('12345678-9');
  });
});

describe('P2 Chilean Governance — Data Minimization & Immutable SHA-256 Audit Chain', () => {
  it('omits Ley 21.719 sensitive Excel columns when minimization is enabled and preserves clinical columns', () => {
    const raw = {
      'El usuario se considera Perteneciente a algún Pueblo Indígena u originario': 'Mapuche',
      'Población Migrante': 'Sí',
      'Teléfono Personal': '+56 9 1111 2222',
      'Resultado Hemoglobina Glicosilada': 7.5,
      'Velocidad de Filtración Glomerular (VFG)': 68,
    };

    const minimized = filterMinimizedRawFields(raw, true);
    expect(minimized.omittedSensitiveColumns).toHaveLength(3);
    expect(Object.keys(minimized.keptFields)).toEqual([
      'Resultado Hemoglobina Glicosilada',
      'Velocidad de Filtración Glomerular (VFG)',
    ]);

    const full = filterMinimizedRawFields(raw, false);
    expect(full.omittedSensitiveColumns).toHaveLength(0);
    expect(Object.keys(full.keptFields)).toHaveLength(5);
  });

  it('computes 15-year DS 41 retention and detects tampering in SHA-256 chained audit log', () => {
    expect(computeRetentionUntil('2026-12-03T10:00:00.000Z', 15)).toBe('2041-12-03');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pscv-audit-test-'));
    try {
      const store = new ImmutableAuditStore(tmpDir, [], 15);
      const e1 = store.appendRaw({
        id: 'aud-1',
        userId: 'usr-ref',
        userName: 'Dra. Referente',
        userRole: 'REFERENTE_PSCV',
        actionType: 'EXPORTACION_XLSX_CONTROLADA',
        entityType: 'Export',
        entityId: 'nomina',
        reason: 'Prueba de cadena',
        ipAddress: '127.0.0.1',
        userAgent: 'Vitest',
        operationId: 'op-1',
        createdAt: '2026-12-03T10:00:00.000Z',
      });
      const e2 = store.appendRaw({
        id: 'aud-2',
        userId: 'usr-adm',
        userName: 'Admin TI',
        userRole: 'ADMIN_INSTITUCIONAL',
        actionType: 'SOLICITUD_ARCOP_CREADA',
        entityType: 'ArcopRequest',
        entityId: 'arcop-1',
        reason: 'Solicitud portabilidad',
        ipAddress: '127.0.0.1',
        userAgent: 'Vitest',
        operationId: 'op-2',
        createdAt: '2026-12-03T10:05:00.000Z',
      });

      expect(e1.sequenceNumber).toBe(1);
      expect(e1.prevHash).toBe(GENESIS_AUDIT_HASH);
      expect(e2.sequenceNumber).toBe(2);
      expect(e2.prevHash).toBe(e1.entryHash);
      expect(e1.retentionUntil).toBe('2041-12-03');

      const okCheck = store.verify(15);
      expect(okCheck.valid).toBe(true);
      expect(okCheck.verifiedEntries).toBe(2);

      // Simulate tampering with entry 1's reason
      const tampered: AuditLogEntry[] = [
        { ...e1, reason: 'Texto alterado maliciosamente' },
        e2,
      ];
      const badCheck = verifyAuditEntries(tampered, 15);
      expect(badCheck.valid).toBe(false);
      expect(badCheck.brokenAtSequence).toBe(1);

      // Verify hash determinism
      const { entryHash, ...unsigned1 } = e1;
      expect(computeAuditEntryHash(unsigned1, GENESIS_AUDIT_HASH)).toBe(entryHash);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

function buildSyntheticZipWithCentralDirectory(entries: { compressedSize: number; uncompressedSize: number }[], declaredEntryCount?: number): Buffer {
  const localHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0x61]);
  const cdChunks: Buffer[] = [];
  for (const entry of entries) {
    const cd = Buffer.alloc(47);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt32LE(entry.compressedSize >>> 0, 20);
    cd.writeUInt32LE(entry.uncompressedSize >>> 0, 24);
    cd.writeUInt16LE(1, 28); // filename len = 1 ('a')
    cd.writeUInt8(0x61, 46);
    cdChunks.push(cd);
  }
  const cdBuf = Buffer.concat(cdChunks);
  const cdOffset = localHeader.byteLength;
  const count = declaredEntryCount ?? entries.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(cdBuf.byteLength, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([localHeader, cdBuf, eocd]);
}

describe('P1 Hardening — Horizontal Access Scope, Masked Omissions & ZIP Bomb Guard', () => {
  it('enforces network vs institution vs sector horizontal access boundaries', () => {
    const refUser = { roleCode: 'REFERENTE_PSCV' as const, institutionId: 'inst-curepto', sectorId: null };
    const qfUser = { roleCode: 'QUIMICO_FARMACEUTICO' as const, institutionId: 'inst-curepto', sectorId: null };
    const enfSectorUser = { roleCode: 'ENFERMERIA' as const, institutionId: 'inst-curepto', sectorId: 'sec-cur-gua' };

    const cureptoGuallecoPatient = { institutionId: 'inst-curepto', sectorId: 'sec-cur-gua' };
    const cureptoUrbanoPatient = { institutionId: 'inst-curepto', sectorId: 'sec-cur-urb' };
    const licantenPatient = { institutionId: 'inst-licanten', sectorId: 'sec-lic-1' };

    expect(hasNetworkScope(refUser)).toBe(true);
    expect(canAccessInstitution(refUser, 'ALL')).toBe(true);
    expect(canAccessInstitution(refUser, 'inst-licanten')).toBe(true);
    expect(canAccessPatient(refUser, licantenPatient)).toBe(true);

    expect(hasNetworkScope(qfUser)).toBe(false);
    expect(canAccessInstitution(qfUser, 'inst-curepto')).toBe(true);
    expect(canAccessInstitution(qfUser, 'inst-licanten')).toBe(false);
    expect(canAccessInstitution(qfUser, 'ALL')).toBe(false);
    expect(canAccessPatient(qfUser, cureptoUrbanoPatient)).toBe(true);
    expect(canAccessPatient(qfUser, licantenPatient)).toBe(false);

    expect(canAccessSector(enfSectorUser, 'sec-cur-gua')).toBe(true);
    expect(canAccessSector(enfSectorUser, 'sec-cur-urb')).toBe(false);
    expect(canAccessSector(enfSectorUser, 'ALL')).toBe(false);
    expect(canAccessPatient(enfSectorUser, cureptoGuallecoPatient)).toBe(true);
    expect(canAccessPatient(enfSectorUser, cureptoUrbanoPatient)).toBe(false);
    expect(canAccessPatient(enfSectorUser, licantenPatient)).toBe(false);

    expect(validateWorkspaceScope(enfSectorUser, 'inst-curepto', 'sec-cur-gua').ok).toBe(true);
    expect(validateWorkspaceScope(enfSectorUser, 'inst-curepto', 'ALL').ok).toBe(false);
    expect(validateWorkspaceScope(qfUser, 'inst-licanten', 'ALL').ok).toBe(false);
  });

  it('rejects crafted PKZIP bombs (excessive entries, >50MB uncompressed, extreme compression ratio)', async () => {
    const tooManyEntries = buildSyntheticZipWithCentralDirectory(
      [{ compressedSize: 10, uncompressedSize: 20 }],
      205
    );
    expect(() => validateZipArchiveLimits(tooManyEntries)).toThrow(/entradas internas/i);

    const oversizeUncompressed = buildSyntheticZipWithCentralDirectory([
      { compressedSize: 500_000, uncompressedSize: 60 * 1024 * 1024 },
    ]);
    expect(() => validateZipArchiveLimits(oversizeUncompressed)).toThrow(/50 MB|ZIP bomb/i);

    const extremeRatio = buildSyntheticZipWithCentralDirectory([
      { compressedSize: 1000, uncompressedSize: 10 * 1024 * 1024 },
    ]);
    expect(() => validateZipArchiveLimits(extremeRatio)).toThrow(/compresión|ZIP bomb/i);

    await expect(
      parseUploadedSpreadsheet('bomb.xlsx', extremeRatio.toString('base64'))
    ).rejects.toThrow(/ZIP bomb/i);
  });

  it('pseudonymizes omitted non-Tarjetero patient samples so raw RUT/full names are not persisted', () => {
    const state = buildCureptoSeedState();
    state.patients = [];
    const activeUser = state.users[0];

    const pieRow = parsePieDiabeticoRow(
      {
        'F.Atención': '02/12/2026',
        Paciente: '6444472 ESTAY GONZÁLEZ VÍCTOR MANUEL',
        Sexo: 'M',
        'Edad Expresada en Años': 71,
        'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '0. Riesgo Bajo',
        '¿Historia de Úlcera o Amputación?': 'No',
        'Sensibilidad Protectora': 'Normal',
        Deformidad: 'No',
        'Ausencia de Pulsos': 'No',
      },
      '2026-12-02',
      0
    );

    const result = executeNominalImport({
      state,
      filename: 'pie_diabetico.xlsx',
      importType: 'Evaluación Pie Diabético',
      rows: [pieRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(result.omittedNotInTarjeteroCount).toBe(1);
    expect(result.omittedNotInTarjeteroSamples).toHaveLength(1);
    const sample = result.omittedNotInTarjeteroSamples[0];
    expect(sample).not.toContain('6444472');
    expect(sample).not.toContain('ESTAY');
    expect(sample).toMatch(/^\*\*\*.* · E\. G\. V\. M\.$/);
  });
});

describe('P2 Defense-in-Depth — Encryption at Rest, Lockout, Password Policy, Audit Corruption, DLP & FHIR', () => {
  it('enforces institutional password complexity policy and rejects weak/common passwords', () => {
    expect(validatePasswordPolicy('short').ok).toBe(false);
    expect(validatePasswordPolicy('12345678').ok).toBe(false);
    expect(validatePasswordPolicy('password123').ok).toBe(false);
    expect(validatePasswordPolicy('solominusculas1').ok).toBe(false);
    expect(validatePasswordPolicy('SOLOMAYUSCULAS1').ok).toBe(false);
    expect(validatePasswordPolicy('SinNumerosAqui').ok).toBe(false);
    expect(validatePasswordPolicy('ClaveInstitucional2026!').ok).toBe(true);
  });

  it('locks accounts progressively after 5 failed attempts in 15 min, expires cleanly, and resets on clear', () => {
    const tracker = new AccountLockoutTracker();
    const t0 = 1_750_000_000_000;
    const id = 'enfermera.urbano@hospitalcurepto.demo';

    for (let i = 1; i < ACCOUNT_LOCKOUT_MAX_ATTEMPTS; i++) {
      const res = tracker.recordFailure(id, t0 + i * 1000);
      expect(res.lockedNow).toBe(false);
      expect(tracker.isLocked(id, t0 + i * 1000).locked).toBe(false);
    }

    const fifth = tracker.recordFailure(id, t0 + 10_000);
    expect(fifth.lockedNow).toBe(true);
    expect(fifth.retryAfterSeconds).toBeGreaterThan(0);
    expect(tracker.isLocked(id, t0 + 20_000).locked).toBe(true);

    // Unlocks after lockout duration expires
    expect(tracker.isLocked(id, t0 + 10_000 + ACCOUNT_LOCKOUT_DURATION_MS + 1000).locked).toBe(false);

    // Explicit clear immediately unlocks active lockout
    tracker.recordFailure(id, t0 + 30_000);
    tracker.clear([id]);
    expect(tracker.isLocked(id, t0 + 31_000).locked).toBe(false);
  });

  it('encrypts and decrypts JSON state with AES-256-GCM and fails closed on tampering or wrong key', () => {
    const key1 = resolveDataEncryptionKey('clave-institucional-aes256-test-2026');
    const key2 = resolveDataEncryptionKey('otra-clave-distinta-aes256-test-2026');
    expect(key1).not.toBeNull();
    expect(key2).not.toBeNull();

    const payload = JSON.stringify({ secret: 'ficha-clinica-pscv', count: 42 });
    const env = encryptJsonEnvelope(payload, key1!);
    expect(isEncryptedEnvelope(env)).toBe(true);
    expect(decryptJsonEnvelope(env, key1!)).toBe(payload);

    // Wrong key must throw
    expect(() => decryptJsonEnvelope(env, key2!)).toThrow();

    // Tampered ciphertext must fail GCM authentication tag check
    const tampered = { ...env, ciphertext: Buffer.from('tampered-data').toString('base64') };
    expect(() => decryptJsonEnvelope(tampered, key1!)).toThrow();
  });

  it('detects corrupted or truncated trailing NDJSON lines during audit chain verification', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pscv-audit-corrupt-'));
    try {
      const store = new ImmutableAuditStore(tmpDir, [], 15);
      store.appendRaw({
        id: 'aud-ok-1',
        userId: 'usr-adm',
        userName: 'Admin TI',
        userRole: 'ADMIN_INSTITUCIONAL',
        actionType: 'LOGIN_EXITOSO',
        entityType: 'AuthSession',
        entityId: 'usr-adm',
        reason: 'Acceso válido',
        ipAddress: '127.0.0.1',
        userAgent: 'Vitest',
        operationId: 'op-ok-1',
        createdAt: '2026-12-04T10:00:00.000Z',
      });
      expect(store.verify(15).valid).toBe(true);

      // Append a corrupted/truncated NDJSON line directly to disk
      fs.appendFileSync(path.join(tmpDir, 'audit_log.ndjson'), '{"id":"truncated-line"\n', 'utf-8');
      const reloaded = new ImmutableAuditStore(tmpDir, [], 15);
      const check = reloaded.verify(15);
      expect(check.valid).toBe(false);
      expect(check.brokenAtSequence).toBe(2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('catches two-token surname/name patient references in DLP without false positives on clinical prompts', () => {
    const cohortNames = ['SOTO REYES MARÍA MIREYA', 'ESTAY GONZÁLEZ VÍCTOR MANUEL'];
    const partialLeak = scanAndSanitizeForDlp(
      'Necesito el historial de Soto Reyes y de Estay Gonzalez en el sector urbano',
      cohortNames
    );
    expect(partialLeak.hasFindings).toBe(true);
    expect(partialLeak.redactedText).toContain('[PACIENTE_REDACTADO]');
    expect(partialLeak.redactedText.toLowerCase()).not.toContain('soto reyes');
    expect(partialLeak.redactedText.toLowerCase()).not.toContain('estay gonzalez');

    const safePrompt = scanAndSanitizeForDlp(
      '¿Cuál es la tasa de compensación DM2 y pacientes con riesgo alto en el sector urbano?',
      cohortNames
    );
    expect(safePrompt.hasFindings).toBe(false);
  });

  it('masks raw numeric RUT bodies in FHIR urn:sidra:ehr-id and sets accurate provenance meta.tag', () => {
    const state = buildCureptoSeedState();
    const basePatient = state.patients[0];

    const realPatient = {
      ...basePatient,
      isSynthetic: false,
      externalEhrId: '6444472',
      rutMasked: '6.444.***-*',
    };
    const realBundle = mapPatientToFhirBundle(realPatient);
    const realRes = realBundle.entry[0].resource as {
      meta: { tag: { code: string }[] };
      identifier: { system: string; value: string }[];
    };
    expect(realRes.meta.tag[0].code).toBe('institutional-clinical');
    const sidraId = realRes.identifier.find((id) => id.system === 'urn:sidra:ehr-id');
    expect(sidraId?.value).toBe('6.444.***-*');
    expect(sidraId?.value).not.toContain('6444472');

    const synthBundle = mapPatientToFhirBundle({ ...basePatient, isSynthetic: true, externalEhrId: 'SIDRA-001' });
    const synthRes = synthBundle.entry[0].resource as {
      meta: { tag: { code: string }[] };
      identifier: { system: string; value: string }[];
    };
    expect(synthRes.meta.tag[0].code).toBe('synthetic-demo');
    expect(synthRes.identifier.find((id) => id.system === 'urn:sidra:ehr-id')?.value).toBe('SIDRA-001');
  });
});

describe('P3 Hardening — RFC 6238 TOTP MFA, SOME Allowlist, RUN Pseudonymization & Chilean Governance', () => {
  it('generates and verifies RFC 6238 TOTP codes with skew tolerance, single-use recovery codes, and one-time MFA challenges', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{24,}$/);

    const uri = buildOtpAuthUri({
      secret,
      issuer: 'PSCV Hospital de Curepto',
      accountName: 'admin.tic@hospitalcurepto.demo',
    });
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(`secret=${secret}`);

    const nowMs = 1_780_000_000_000;
    const codeNow = generateTotpCode(secret, nowMs);
    expect(codeNow).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, codeNow, nowMs)).toBe(true);
    // Tolerates +/- 30s clock skew
    expect(verifyTotpCode(secret, codeNow, nowMs + 28_000)).toBe(true);
    // Rejects code far outside window
    expect(verifyTotpCode(secret, codeNow, nowMs + 120_000)).toBe(false);
    expect(verifyTotpCode(secret, '000000', nowMs) && codeNow !== '000000').toBe(false);

    // Single-use recovery codes
    const recoveryCodes = generateRecoveryCodes(4);
    expect(recoveryCodes).toHaveLength(4);
    const hashes = recoveryCodes.map((c) => hashRecoveryCode(c));
    const check1 = verifyAndConsumeRecoveryCode(recoveryCodes[0], hashes);
    expect(check1.matched).toBe(true);
    expect(check1.remainingHashes).toHaveLength(3);
    // Replay of consumed recovery code must fail
    const checkReplay = verifyAndConsumeRecoveryCode(recoveryCodes[0], check1.remainingHashes);
    expect(checkReplay.matched).toBe(false);

    // MFA challenge manager: one-time use and expiry
    const manager = new MfaChallengeManager(() => 'test-mfa-secret-key-2026');
    const issued = manager.issue('usr-admin', 'admin.tic@hospitalcurepto.demo', nowMs);
    const inspected = manager.inspect(issued.challengeToken, nowMs + 1000);
    expect(inspected?.userId).toBe('usr-admin');
    manager.consume(inspected!.challengeId);
    // Second inspect after consume must fail (replay blocked)
    expect(manager.inspect(issued.challengeToken, nowMs + 2000)).toBeNull();
    // Expired token must fail
    const issued2 = manager.issue('usr-admin', 'admin.tic@hospitalcurepto.demo', nowMs);
    expect(manager.inspect(issued2.challengeToken, nowMs + 10 * 60_000)).toBeNull();
  });

  it('projects patients for SOME via strict allowlist stripping all sensitive clinical fields', () => {
    const state = buildCureptoSeedState();
    const clinicalPatient = state.patients[0];
    expect(clinicalPatient.diagnoses.length).toBeGreaterThan(0);

    const projected = projectPatientForSome(clinicalPatient);
    // Keeps operational scheduling metadata
    expect(projected.id).toBe(clinicalPatient.id);
    expect(projected.fullName).toBe(clinicalPatient.fullName);
    expect(projected.rutMasked).toBe(clinicalPatient.rutMasked);
    expect(projected.sectorId).toBe(clinicalPatient.sectorId);

    // Strips clinical details completely
    expect(projected.diagnoses).toEqual([]);
    expect(projected.vitals).toEqual([]);
    expect(projected.labs).toEqual([]);
    expect(projected.medications).toEqual([]);
    expect(projected.referrals).toEqual([]);
    expect(projected.ges).toEqual([]);
    expect(projected.cvRisk.recordedRisk).toBe('No evaluable');
    expect(projected.ecicep.stratum).toBe('G0');
    expect(projected.renal.gStage).toBe('Sin dato');
    expect(projected.htaCompensated).toBe('No aplica');
    expect(projected.dm2Compensated).toBe('No aplica');
    expect(projected.ldlCompensated).toBe('No aplica');
    expect(projected.foot).toBeNull();
    expect(projected.retinal).toBeNull();
  });

  it('pseudonymizes raw 7-8 digit RUN in externalEhrId during Tarjetero import while preserving complementary file matching', () => {
    const state = buildCureptoSeedState();
    state.patients = [];
    const activeUser = state.users[0];

    const hashA = computePseudonymizedEhrId('12345678', state.pseudonymSalt!);
    const hashB = computePseudonymizedEhrId('12345678', state.pseudonymSalt!);
    expect(hashA).toMatch(/^EHR-[A-F0-9]{10}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toContain('12345678');

    const tarjRow = parseTarjeteroRow(
      {
        'F.Atención': '01/12/2026',
        Paciente: '12345678 PEREZ SOTO CARLOS ANDRES',
        Sexo: 'M',
        'Edad Expresada en Años': 64,
        Sector: 'Urbano',
        'Hipertensión Arterial': 'Sí',
        'Diabetes Mellitus': 'Sí',
      },
      '2026-12-02',
      0
    );

    const tarjRes = executeNominalImport({
      state,
      filename: 'tarjetero_curepto.xlsx',
      importType: 'Tarjetero Cardiovascular',
      rows: [tarjRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(tarjRes.job.insertedCount).toBe(1);
    expect(state.patients).toHaveLength(1);
    expect(state.patients[0].externalEhrId).toBe(hashA);
    expect(state.patients[0].externalEhrId).not.toContain('12345678');

    // Complementary Pie Diabético file containing raw RUN must match the pseudonymized Tarjetero patient
    const pieRow = parsePieDiabeticoRow(
      {
        'F.Atención': '02/12/2026',
        Paciente: '12345678 PEREZ SOTO CARLOS ANDRES',
        Sexo: 'M',
        'Edad Expresada en Años': 64,
        'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '1. Riesgo Moderado',
        '¿Historia de Úlcera o Amputación?': 'No',
        'Sensibilidad Protectora': 'Alterada',
        Deformidad: 'No',
        'Ausencia de Pulsos': 'No',
      },
      '2026-12-02',
      0
    );

    const pieRes = executeNominalImport({
      state,
      filename: 'pie_diabetico.xlsx',
      importType: 'Evaluación Pie Diabético',
      rows: [pieRow],
      institutionId: 'inst-curepto',
      activeUser,
      recomputePatientAndNeeds: () => {},
    });

    expect(pieRes.omittedNotInTarjeteroCount).toBe(0);
    expect(pieRes.job.updatedCount).toBe(1);
    expect(state.patients[0].foot?.riskCategory).toBe('Moderado');
  });

  it('computes Ley 21.719 30 Chilean business days skipping weekends/holidays and Ley 21.663 CSIRT 3h/72h/15d deadlines', () => {
    // Sept 18, 2026 is Fiestas Patrias (holiday, not a business day); Sept 19 is Saturday & holiday
    expect(isChileanBusinessDay(new Date('2026-09-18T00:00:00.000Z'))).toBe(false);
    expect(isChileanBusinessDay(new Date('2026-09-19T00:00:00.000Z'))).toBe(false);
    expect(isChileanBusinessDay(new Date('2026-12-25T00:00:00.000Z'))).toBe(false);
    expect(isChileanBusinessDay(new Date('2026-09-17T00:00:00.000Z'))).toBe(true);

    // Adding 1 business day from Thursday 2026-09-17 skips Fri 09-18, Sat 09-19, Sun 09-20 -> Mon 2026-09-21
    expect(addChileanBusinessDaysIso('2026-09-17', 1)).toBe('2026-09-21');
    // 30 business days from 2026-12-02 must be strictly beyond 40 calendar days (includes weekends + Dec 8 + Dec 25 + Jan 1)
    const due30 = addChileanBusinessDaysIso('2026-12-02', 30);
    expect(due30 > '2027-01-12').toBe(true);
    expect(isChileanBusinessDay(new Date(`${due30}T00:00:00.000Z`))).toBe(true);

    const detected = '2026-12-04T10:00:00.000Z';
    const csirt = computeCsirtDeadlines(detected);
    expect(csirt.csirtEarlyAlertDeadline).toBe('2026-12-04T13:00:00.000Z');
    expect(csirt.csirtReportDeadline).toBe('2026-12-07T10:00:00.000Z');
    expect(csirt.csirtFinalReportDeadline).toBe('2026-12-19T10:00:00.000Z');
  });
});

describe('P4 Hardening — Dual Internet/Intranet Profile, Encrypted MFA, Audit HMAC, Lockout Persistence & ARCOP Block', () => {
  it('resolves internet vs offline intranet deployment profiles with safe network and proxy defaults', () => {
    const internetCfg = resolveDeploymentConfig({
      NODE_ENV: 'production',
      DEPLOYMENT_PROFILE: 'internet',
    } as NodeJS.ProcessEnv);
    expect(internetCfg.profile).toBe('internet');
    expect(internetCfg.offlineIntranetMode).toBe(false);
    expect(internetCfg.bindHost).toBe('0.0.0.0');
    expect(internetCfg.trustProxy).toBe(1);
    expect(internetCfg.enableHsts).toBe(true);

    const intranetCfg = resolveDeploymentConfig({
      NODE_ENV: 'production',
      DEPLOYMENT_PROFILE: 'intranet',
    } as NodeJS.ProcessEnv);
    expect(intranetCfg.profile).toBe('intranet');
    expect(intranetCfg.offlineIntranetMode).toBe(true);
    expect(intranetCfg.bindHost).toBe('127.0.0.1');
    expect(intranetCfg.trustProxy).toBe(false);
    expect(intranetCfg.enableHsts).toBe(false);

    const lanIntranetCfg = resolveDeploymentConfig({
      NODE_ENV: 'production',
      DEPLOYMENT_PROFILE: 'intranet',
      BIND_HOST: '192.168.10.25',
    } as NodeJS.ProcessEnv);
    expect(lanIntranetCfg.offlineIntranetMode).toBe(true);
    expect(lanIntranetCfg.bindHost).toBe('192.168.10.25');
  });

  it('encrypts MFA TOTP seeds at rest with enc:v1 AES-256-GCM and rejects tampering or missing keys', () => {
    const key = resolveDataEncryptionKey('clave-maestra-pscv-curepto-2026-prod');
    expect(key).not.toBeNull();

    const rawSeed = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const encrypted = encryptFieldValue(rawSeed, key);
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain(rawSeed);
    expect(decryptFieldValue(encrypted, key)).toBe(rawSeed);

    // Missing key must throw fail-closed
    expect(() => decryptFieldValue(encrypted, null)).toThrow(/DATA_ENCRYPTION_KEY/i);

    // Tampered tag/ciphertext must fail GCM authentication
    const parts = encrypted.split(':');
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:AAAA`;
    expect(() => decryptFieldValue(tampered, key)).toThrow();
  });

  it('signs and verifies HMAC-SHA256 on immutable audit entries, persists lockouts across restarts, and enforces 15m idle timeout', () => {
    expect(SESSION_IDLE_TIMEOUT_MS).toBe(15 * 60 * 1000);

    const hmacKey = resolveAuditHmacKey({
      AUDIT_HMAC_KEY: 'clave-hmac-institucional-curepto-2026',
    } as NodeJS.ProcessEnv);
    expect(hmacKey).not.toBeNull();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pscv-audit-hmac-'));
    try {
      const store = new ImmutableAuditStore(tmpDir, [], 15, hmacKey);
      const entry = store.appendRaw({
        id: 'aud-hmac-1',
        userId: 'usr-adm',
        userName: 'Admin TI',
        userRole: 'ADMIN_INSTITUCIONAL',
        actionType: 'LOGIN_MFA_EXITOSO',
        entityType: 'AuthSession',
        entityId: 'usr-adm',
        reason: 'Prueba de firma HMAC',
        ipAddress: '127.0.0.1',
        userAgent: 'Vitest',
        operationId: 'op-hmac-1',
        createdAt: '2026-12-04T12:00:00.000Z',
      });

      expect(entry.hmacSignature).toMatch(/^[a-f0-9]{64}$/);
      const okCheck = store.verify(15);
      expect(okCheck.valid).toBe(true);
      expect(okCheck.hmacProtected).toBe(true);

      const tamperedCheck = verifyAuditEntries(
        [{ ...entry, hmacSignature: '0'.repeat(64) }],
        15,
        hmacKey
      );
      expect(tamperedCheck.valid).toBe(false);
      expect(tamperedCheck.brokenAtSequence).toBe(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    // Lockout tracker snapshot/hydrate round-trip across simulated restart
    const t0 = 1_760_000_000_000;
    const trackerA = new AccountLockoutTracker();
    for (let i = 0; i < ACCOUNT_LOCKOUT_MAX_ATTEMPTS; i++) {
      trackerA.recordFailure('medico.pscv@hospitalcurepto.demo', t0 + i * 500);
    }
    const persistedSnapshot = trackerA.snapshot(t0 + 5_000);
    expect(Object.keys(persistedSnapshot)).toContain('medico.pscv@hospitalcurepto.demo');

    const trackerB = new AccountLockoutTracker();
    trackerB.hydrate(persistedSnapshot, t0 + 10_000);
    expect(trackerB.isLocked('medico.pscv@hospitalcurepto.demo', t0 + 10_000).locked).toBe(true);
  });

  it('skips batch import modifications for patients under active ARCOP processingBlocked lock', () => {
    const state = buildCureptoSeedState();
    const target = state.patients[0];
    const hashId = computePseudonymizedEhrId('12345678', state.pseudonymSalt!);
    target.externalEhrId = hashId;
    target.processingBlocked = true;
    target.processingBlockArcopId = 'arcop-test-lock';
    target.processingBlockReason = 'Oposición activa Ley N° 21.719';
    const originalFoot = target.foot;

    const pieRow = parsePieDiabeticoRow(
      {
        'F.Atención': '02/12/2026',
        Paciente: `12345678 ${target.fullName}`,
        Sexo: target.sex,
        'Edad Expresada en Años': target.age,
        'Estimación del Riesgo de Ulceración del Pie en personas con Diabetes': '2. Riesgo Alto',
        '¿Historia de Úlcera o Amputación?': 'Sí',
        'Sensibilidad Protectora': 'Alterada',
        Deformidad: 'Sí',
        'Ausencia de Pulsos': 'Sí',
      },
      '2026-12-02',
      0
    );

    const res = executeNominalImport({
      state,
      filename: 'pie_diabetico_bloqueado.xlsx',
      importType: 'Evaluación Pie Diabético',
      rows: [pieRow],
      institutionId: target.institutionId,
      activeUser: state.users[0],
      recomputePatientAndNeeds: () => {},
    });

    expect(res.skippedBlockedCount).toBe(1);
    expect(res.job.updatedCount).toBe(0);
    expect(target.foot).toBe(originalFoot);
    expect(res.job.ruleNote).toContain('Bloqueo técnico ARCOP');
  });

  it('isolates account lockouts by composite (identifier + IP) key to prevent targeted clinical lockout DoS, blocks prototype pollution headers in CSV, and detects obfuscated RUTs in DLP', async () => {
    const tracker = new AccountLockoutTracker();
    const t0 = 1_800_000_000_000;
    const clinicianEmail = 'medico.pscv@hospitalcurepto.demo';
    const attackerIp = '203.0.113.99';
    const hospitalIp = '10.4.93.25';

    for (let i = 0; i < ACCOUNT_LOCKOUT_MAX_ATTEMPTS; i++) {
      tracker.recordFailure(clinicianEmail, t0 + i * 500, attackerIp);
    }

    // Attacker IP is locked out for this account
    expect(tracker.isLocked(clinicianEmail, t0 + 5_000, attackerIp).locked).toBe(true);
    // Legitimate clinician logging in from hospital workstation IP is NOT locked out (DoS prevented)
    expect(tracker.isLocked(clinicianEmail, t0 + 5_000, hospitalIp).locked).toBe(false);

    // CSV parser neutralizes __proto__, constructor, and prototype column headers
    const maliciousCsv = '__proto__;constructor;prototype;RUT\npolluted;bad;evil;12345678-9\n';
    const parsedCsv = await parseUploadedSpreadsheet(
      'headers.csv',
      Buffer.from(maliciousCsv, 'utf-8').toString('base64')
    );
    const row = parsedCsv.sheetsData.CSV[0];
    expect(row.Col_1).toBe('polluted');
    expect(row.Col_2).toBe('bad');
    expect(row.Col_3).toBe('evil');
    expect(row.RUT).toBe('12345678-9');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // DLP catches spaced/underscore-obfuscated Chilean RUTs
    const dlpRes = scanAndSanitizeForDlp('Consultar ficha del paciente con RUN 1 2 . 3 4 5 . 6 7 8 - K urgente');
    expect(dlpRes.hasFindings).toBe(true);
    expect(dlpRes.findings[0].type).toBe('RUT_CHILENO');
    expect(dlpRes.redactedText).toContain('[RUT_REDACTADO]');
    expect(dlpRes.redactedText).not.toContain('3 4 5');
  });
});


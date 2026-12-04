import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { AuditChainVerification, AuditLogEntry } from '../shared/types';

export const GENESIS_AUDIT_HASH = 'GENESIS_PSCV_CHILE_AUDIT_CHAIN_V1';

export function computeRetentionUntil(createdAtIso: string, retentionYears = 15): string {
  const date = new Date(createdAtIso);
  if (Number.isNaN(date.getTime())) {
    const fallback = new Date();
    fallback.setUTCFullYear(fallback.getUTCFullYear() + retentionYears);
    return fallback.toISOString().slice(0, 10);
  }
  date.setUTCFullYear(date.getUTCFullYear() + retentionYears);
  return date.toISOString().slice(0, 10);
}

/**
 * Computes deterministic SHA-256 hash chaining each audit entry to the previous entry.
 */
export function computeAuditEntryHash(
  entry: Omit<AuditLogEntry, 'entryHash'>,
  prevHash: string
): string {
  const canonicalPayload = JSON.stringify({
    sequenceNumber: entry.sequenceNumber ?? 0,
    prevHash,
    id: entry.id,
    userId: entry.userId,
    userName: entry.userName,
    userRole: entry.userRole,
    actionType: entry.actionType,
    entityType: entry.entityType,
    entityId: entry.entityId,
    previousState: entry.previousState ?? null,
    newState: entry.newState ?? null,
    reason: entry.reason ?? null,
    ipAddress: entry.ipAddress ?? null,
    userAgent: entry.userAgent ?? null,
    retentionUntil: entry.retentionUntil ?? null,
    operationId: entry.operationId,
    createdAt: entry.createdAt,
  });
  return crypto.createHash('sha256').update(canonicalPayload).digest('hex');
}

export function computeAuditHmac(entryHash: string, hmacKey: Buffer): string {
  return crypto.createHmac('sha256', hmacKey).update(entryHash, 'utf-8').digest('hex');
}

/**
 * Verifies cryptographic continuity of an ordered (ascending sequence) list of audit entries.
 * When `hmacKey` is provided, any entry bearing `hmacSignature` is also checked via constant-time HMAC-SHA256.
 */
export function verifyAuditEntries(
  entriesAscending: AuditLogEntry[],
  retentionYears = 15,
  hmacKey: Buffer | null = null
): AuditChainVerification {
  let expectedPrev = GENESIS_AUDIT_HASH;
  let verifiedCount = 0;
  let allHmacSigned = entriesAscending.length > 0 && Boolean(hmacKey);

  for (let i = 0; i < entriesAscending.length; i++) {
    const entry = entriesAscending[i];
    const expectedSeq = i + 1;
    const { entryHash, hmacSignature, ...rest } = entry;
    const recomputed = computeAuditEntryHash(rest, expectedPrev);

    let hmacValid = true;
    if (hmacKey && hmacSignature) {
      const expectedHmac = computeAuditHmac(recomputed, hmacKey);
      const a = Buffer.from(hmacSignature, 'utf-8');
      const b = Buffer.from(expectedHmac, 'utf-8');
      hmacValid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (!hmacSignature) {
      allHmacSigned = false;
    }

    if (
      entry.sequenceNumber !== expectedSeq ||
      entry.prevHash !== expectedPrev ||
      !entryHash ||
      entryHash !== recomputed ||
      !hmacValid
    ) {
      return {
        valid: false,
        totalEntries: entriesAscending.length,
        verifiedEntries: verifiedCount,
        brokenAtSequence: entry.sequenceNumber ?? expectedSeq,
        latestHash: verifiedCount > 0 ? entriesAscending[verifiedCount - 1].entryHash ?? null : null,
        checkedAt: new Date().toISOString(),
        storageMode: 'append-only-ndjson',
        retentionYears,
        hmacProtected: Boolean(hmacKey) && allHmacSigned,
      };
    }
    verifiedCount++;
    expectedPrev = entryHash;
  }

  return {
    valid: true,
    totalEntries: entriesAscending.length,
    verifiedEntries: verifiedCount,
    brokenAtSequence: null,
    latestHash:
      entriesAscending.length > 0
        ? entriesAscending[entriesAscending.length - 1].entryHash ?? null
        : GENESIS_AUDIT_HASH,
    checkedAt: new Date().toISOString(),
    storageMode: 'append-only-ndjson',
    retentionYears,
    hmacProtected: Boolean(hmacKey) && allHmacSigned,
  };
}

/**
 * Append-only NDJSON immutable audit log store.
 * Survives demo resets and has no 500-record truncation cap.
 */
export class ImmutableAuditStore {
  private readonly filePath: string;
  private readonly hmacKey: Buffer | null;
  private entriesAsc: AuditLogEntry[] = [];
  private corruptedLineNumbers: number[] = [];

  constructor(
    dataDir: string,
    initialLegacyEntries: AuditLogEntry[] = [],
    retentionYears = 15,
    hmacKey: Buffer | null = null
  ) {
    this.filePath = path.join(dataDir, 'audit_log.ndjson');
    this.hmacKey = hmacKey;
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    } else {
      try {
        fs.chmodSync(dataDir, 0o700);
      } catch {
        // Ignore chmod on non-POSIX filesystems
      }
    }
    this.loadOrBootstrap(initialLegacyEntries, retentionYears);
  }

  private loadOrBootstrap(legacyEntries: AuditLogEntry[], retentionYears: number): void {
    if (fs.existsSync(this.filePath)) {
      try {
        fs.chmodSync(this.filePath, 0o600);
      } catch {
        // Ignore chmod on non-POSIX filesystems
      }
      const content = fs.readFileSync(this.filePath, 'utf-8');
      const lines = content
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const parsed: AuditLogEntry[] = [];
      const corrupted: number[] = [];
      for (let idx = 0; idx < lines.length; idx++) {
        try {
          parsed.push(JSON.parse(lines[idx]) as AuditLogEntry);
        } catch {
          // Record exact corrupted line so verify() detects trailing or mid-file NDJSON tampering
          corrupted.push(idx + 1);
        }
      }
      this.entriesAsc = parsed;
      this.corruptedLineNumbers = corrupted;
      return;
    }

    // Bootstrap NDJSON file from existing seed entries in chronological order
    const orderedLegacy = [...legacyEntries].reverse();
    for (const item of orderedLegacy) {
      this.appendRaw(item, retentionYears);
    }
  }

  public appendRaw(
    baseEntry: Omit<AuditLogEntry, 'sequenceNumber' | 'prevHash' | 'entryHash' | 'retentionUntil'>,
    retentionYears = 15
  ): AuditLogEntry {
    const prevHash =
      this.entriesAsc.length > 0
        ? this.entriesAsc[this.entriesAsc.length - 1].entryHash || GENESIS_AUDIT_HASH
        : GENESIS_AUDIT_HASH;
    const sequenceNumber = this.entriesAsc.length + 1;
    const retentionUntil = computeRetentionUntil(baseEntry.createdAt, retentionYears);

    const unsigned: Omit<AuditLogEntry, 'entryHash' | 'hmacSignature'> = {
      ...baseEntry,
      sequenceNumber,
      prevHash,
      retentionUntil,
    };
    const entryHash = computeAuditEntryHash(unsigned, prevHash);
    const hmacSignature = this.hmacKey ? computeAuditHmac(entryHash, this.hmacKey) : undefined;
    const signed: AuditLogEntry = {
      ...unsigned,
      entryHash,
      ...(hmacSignature ? { hmacSignature } : {}),
    };

    try {
      fs.appendFileSync(this.filePath, `${JSON.stringify(signed)}\n`, { encoding: 'utf-8', mode: 0o600 });
      try {
        fs.chmodSync(this.filePath, 0o600);
      } catch {
        // Ignore chmod errors on non-POSIX filesystems
      }
    } catch {
      // File append may be skipped in read-only container environments when PostgreSQL is primary
    }
    this.entriesAsc.push(signed);
    return signed;
  }

  public getAllAscending(): AuditLogEntry[] {
    return [...this.entriesAsc];
  }

  public hydrateFromExternal(entriesAsc: AuditLogEntry[]): void {
    this.entriesAsc = [...entriesAsc];
    this.corruptedLineNumbers = [];
  }

  public listDescending(limit = 500): AuditLogEntry[] {
    const slice = this.entriesAsc.slice(-Math.max(1, Math.min(limit, 5000)));
    return slice.reverse();
  }

  public getTotalCount(): number {
    return this.entriesAsc.length;
  }

  public verify(retentionYears = 15): AuditChainVerification {
    const chainResult = verifyAuditEntries(this.entriesAsc, retentionYears, this.hmacKey);
    if (this.corruptedLineNumbers.length > 0) {
      const firstCorrupted = this.corruptedLineNumbers[0];
      return {
        ...chainResult,
        valid: false,
        totalEntries: this.entriesAsc.length + this.corruptedLineNumbers.length,
        brokenAtSequence:
          chainResult.brokenAtSequence !== null
            ? Math.min(chainResult.brokenAtSequence, firstCorrupted)
            : firstCorrupted,
      };
    }
    return chainResult;
  }
}

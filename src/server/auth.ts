import crypto from 'crypto';
import { UserAccount } from '../shared/types';

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 horas máximo de sesión
export const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutos de inactividad (alineado con bloqueo automático UI)

const SCRYPT_KEYLEN = 64;

function isPlaceholderSecret(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length < 16) return true;
  return trimmed.includes('change_me') || trimmed.includes('MY_');
}

// Signing secret kept exclusively in server memory / process.env (never hardcoded, never sent to client)
const PROCESS_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function resolveSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (!isPlaceholderSecret(configured)) {
    return configured as string;
  }
  return PROCESS_EPHEMERAL_SECRET;
}

export function getEnvAdminPasscode(): string | null {
  const raw = process.env.ADMIN_PASSCODE?.trim();
  if (!raw || raw.includes('change_me') || raw.includes('MY_')) {
    return null;
  }
  return raw;
}

export const ACCOUNT_LOCKOUT_MAX_ATTEMPTS = 5;
export const ACCOUNT_LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
export const ACCOUNT_LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutos de bloqueo temporal

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'admin123',
  'admin1234',
  'hospital123',
  'curepto123',
  'pscv2026',
]);

export function validatePasswordPolicy(plainPassword: string): { ok: true } | { ok: false; error: string } {
  if (!plainPassword || plainPassword.length < 8) {
    return {
      ok: false,
      error: 'La contraseña debe tener al menos 8 caracteres (con mayúscula, minúscula y número).',
    };
  }
  if (plainPassword.length > 128) {
    return { ok: false, error: 'La contraseña no puede exceder 128 caracteres.' };
  }
  if (COMMON_WEAK_PASSWORDS.has(plainPassword.toLowerCase())) {
    return { ok: false, error: 'La contraseña elegida es demasiado común. Use una combinación robusta.' };
  }
  if (!/[A-ZÁÉÍÓÚÑ]/.test(plainPassword) || !/[a-záéíóúñ]/.test(plainPassword) || !/\d/.test(plainPassword)) {
    return {
      ok: false,
      error: 'La contraseña debe incluir al menos una letra mayúscula, una minúscula y un dígito.',
    };
  }
  return { ok: true };
}

export function hashPassword(plainPassword: string): string {
  const check = validatePasswordPolicy(plainPassword);
  if (!check.ok) {
    throw new Error(check.error);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plainPassword: string, storedHash: string | undefined | null): boolean {
  if (!plainPassword || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derivedBuf = crypto.scryptSync(plainPassword, salt, expectedBuf.length);
    if (derivedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function isSetupRequired(authCredentials: Record<string, string> | undefined): boolean {
  if (getEnvAdminPasscode()) return false;
  if (!authCredentials) return true;
  return Object.keys(authCredentials).length === 0;
}

interface TokenPayload {
  sid: string;
  uid: string;
  ver: number;
  iat: number;
  exp: number;
  uah?: string;
}

interface ActiveSessionRecord {
  sid: string;
  userId: string;
  expiresAt: number;
  lastActiveAt: number;
  userAgentHash?: string;
}

export function computeClientAgentHash(userAgent?: string | null): string | undefined {
  const clean = (userAgent || '').trim();
  if (!clean || clean === 'unknown') return undefined;
  return crypto.createHash('sha256').update(clean, 'utf-8').digest('base64url').slice(0, 16);
}

export class SessionManager {
  private readonly sessions = new Map<string, ActiveSessionRecord>();
  private readonly secretProvider: () => string;

  constructor(secretProvider: () => string = resolveSessionSecret) {
    this.secretProvider = secretProvider;
  }

  private sign(encodedPayload: string): string {
    return crypto
      .createHmac('sha256', this.secretProvider())
      .update(encodedPayload)
      .digest('base64url');
  }

  public issueSession(
    user: UserAccount,
    nowMs = Date.now(),
    clientContext?: { userAgent?: string | null }
  ): { token: string; sid: string; expiresAt: string } {
    const sid = crypto.randomUUID();
    const ver = user.sessionVersion ?? 1;
    const exp = nowMs + SESSION_TTL_MS;
    const uah = computeClientAgentHash(clientContext?.userAgent);
    const payload: TokenPayload = {
      sid,
      uid: user.id,
      ver,
      iat: nowMs,
      exp,
      ...(uah ? { uah } : {}),
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const signature = this.sign(encodedPayload);
    this.sessions.set(sid, {
      sid,
      userId: user.id,
      expiresAt: exp,
      lastActiveAt: nowMs,
      userAgentHash: uah,
    });
    this.pruneExpired(nowMs);
    return {
      token: `${encodedPayload}.${signature}`,
      sid,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  public verifyToken(
    token: string | undefined | null,
    lookupUser: (userId: string) => UserAccount | null,
    nowMs = Date.now(),
    clientContext?: { userAgent?: string | null }
  ): { user: UserAccount; sid: string; expiresAt: string } | null {
    if (!token || typeof token !== 'string') return null;
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return null;
    const encodedPayload = token.slice(0, dotIdx);
    const providedSig = token.slice(dotIdx + 1);
    if (!encodedPayload || !providedSig) return null;

    const expectedSig = this.sign(encodedPayload);
    const providedBuf = Buffer.from(providedSig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    let payload: TokenPayload;
    try {
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as TokenPayload;
    } catch {
      return null;
    }

    if (!payload.sid || !payload.uid || typeof payload.exp !== 'number') return null;
    if (nowMs >= payload.exp) {
      this.sessions.delete(payload.sid);
      return null;
    }

    const record = this.sessions.get(payload.sid);
    if (!record || record.userId !== payload.uid) return null;
    if (nowMs >= record.expiresAt || nowMs - record.lastActiveAt > SESSION_IDLE_TIMEOUT_MS) {
      this.sessions.delete(payload.sid);
      return null;
    }

    if (record.userAgentHash && clientContext?.userAgent !== undefined) {
      const incomingHash = computeClientAgentHash(clientContext.userAgent);
      if (incomingHash && incomingHash !== record.userAgentHash) {
        return null;
      }
    }

    const user = lookupUser(payload.uid);
    if (!user || !user.isActive) {
      this.sessions.delete(payload.sid);
      return null;
    }

    const currentVersion = user.sessionVersion ?? 1;
    if (payload.ver !== currentVersion) {
      this.sessions.delete(payload.sid);
      return null;
    }

    record.lastActiveAt = nowMs;
    return {
      user,
      sid: record.sid,
      expiresAt: new Date(record.expiresAt).toISOString(),
    };
  }

  public revokeToken(token: string | undefined | null): boolean {
    if (!token || typeof token !== 'string') return false;
    const dotIdx = token.indexOf('.');
    if (dotIdx <= 0) return false;
    const encodedPayload = token.slice(0, dotIdx);
    try {
      const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as TokenPayload;
      if (payload?.sid) {
        return this.sessions.delete(payload.sid);
      }
    } catch {
      return false;
    }
    return false;
  }

  public revokeAllForUser(userId: string): number {
    let removed = 0;
    for (const [sid, record] of this.sessions.entries()) {
      if (record.userId === userId) {
        this.sessions.delete(sid);
        removed++;
      }
    }
    return removed;
  }

  private pruneExpired(nowMs: number): void {
    if (this.sessions.size < 500) return;
    for (const [sid, record] of this.sessions.entries()) {
      if (nowMs >= record.expiresAt || nowMs - record.lastActiveAt > SESSION_IDLE_TIMEOUT_MS) {
        this.sessions.delete(sid);
      }
    }
  }
}

export interface LockoutRecord {
  failures: number[];
  lockedUntil: number;
}

/**
 * Tracks consecutive failed authentication attempts per account identifier and per
 * composite (identifier + source IP) key. Using a composite key prevents an external
 * attacker on rotating/untrusted IPs from causing an Account Lockout DoS against a
 * legitimate clinician logging in from their trusted hospital workstation IP.
 */
export class AccountLockoutTracker {
  private readonly records = new Map<string, LockoutRecord>();

  public hydrate(serialized?: Record<string, LockoutRecord> | null, nowMs = Date.now()): void {
    if (!serialized || typeof serialized !== 'object') return;
    const cutoff = nowMs - ACCOUNT_LOCKOUT_WINDOW_MS;
    for (const [key, rec] of Object.entries(serialized)) {
      if (!rec || !Array.isArray(rec.failures)) continue;
      const recent = rec.failures.filter((ts) => typeof ts === 'number' && ts > cutoff);
      const lockedUntil = typeof rec.lockedUntil === 'number' ? rec.lockedUntil : 0;
      if (recent.length > 0 || lockedUntil > nowMs) {
        this.records.set(this.normalizeKey(key), { failures: recent, lockedUntil });
      }
    }
  }

  public snapshot(nowMs = Date.now()): Record<string, LockoutRecord> {
    const out: Record<string, LockoutRecord> = {};
    const cutoff = nowMs - ACCOUNT_LOCKOUT_WINDOW_MS;
    for (const [key, rec] of this.records.entries()) {
      const recent = rec.failures.filter((ts) => ts > cutoff);
      if (recent.length > 0 || rec.lockedUntil > nowMs) {
        out[key] = { failures: recent, lockedUntil: rec.lockedUntil };
      }
    }
    return out;
  }

  private normalizeKey(identifier: string, ipAddress?: string | null): string {
    const base = identifier.trim().toLowerCase();
    const ip = (ipAddress || '').trim().toLowerCase();
    if (!ip || ip === 'unknown') return base;
    return `${base}@ip:${ip}`;
  }

  public isLocked(
    identifier: string,
    nowMs = Date.now(),
    ipAddress?: string | null
  ): { locked: boolean; retryAfterSeconds: number } {
    const key = this.normalizeKey(identifier, ipAddress);
    const rec = this.records.get(key);
    if (!rec) return { locked: false, retryAfterSeconds: 0 };
    if (rec.lockedUntil > nowMs) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((rec.lockedUntil - nowMs) / 1000)),
      };
    }
    return { locked: false, retryAfterSeconds: 0 };
  }

  public recordFailure(
    identifier: string,
    nowMs = Date.now(),
    ipAddress?: string | null
  ): { lockedNow: boolean; attemptsInWindow: number; retryAfterSeconds: number } {
    const key = this.normalizeKey(identifier, ipAddress);
    const cutoff = nowMs - ACCOUNT_LOCKOUT_WINDOW_MS;
    const prev = this.records.get(key) || { failures: [], lockedUntil: 0 };
    const failures = prev.failures.filter((ts) => ts > cutoff);
    failures.push(nowMs);

    let lockedUntil = prev.lockedUntil > nowMs ? prev.lockedUntil : 0;
    let lockedNow = false;
    if (failures.length >= ACCOUNT_LOCKOUT_MAX_ATTEMPTS) {
      lockedUntil = nowMs + ACCOUNT_LOCKOUT_DURATION_MS;
      lockedNow = true;
    }

    this.records.set(key, { failures, lockedUntil });
    this.prune(nowMs);
    return {
      lockedNow,
      attemptsInWindow: failures.length,
      retryAfterSeconds: lockedUntil > nowMs ? Math.ceil((lockedUntil - nowMs) / 1000) : 0,
    };
  }

  public clear(identifiers: string[], ipAddress?: string | null): void {
    for (const id of identifiers) {
      if (!id) continue;
      this.records.delete(this.normalizeKey(id));
      if (ipAddress) {
        this.records.delete(this.normalizeKey(id, ipAddress));
      }
    }
  }

  private prune(nowMs: number): void {
    if (this.records.size < 1000) return;
    const cutoff = nowMs - ACCOUNT_LOCKOUT_WINDOW_MS;
    for (const [key, rec] of this.records.entries()) {
      const recent = rec.failures.filter((ts) => ts > cutoff);
      if (recent.length === 0 && rec.lockedUntil <= nowMs) {
        this.records.delete(key);
      }
    }
  }
}

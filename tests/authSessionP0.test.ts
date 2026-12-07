import { afterEach, describe, expect, it } from 'vitest';
import {
  getEnvAdminPasscode,
  hashPassword,
  isSetupRequired,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_TTL_MS,
  SessionManager,
  verifyPassword,
} from '../src/server/auth';
import { UserAccount } from '../src/shared/types';

const SAMPLE_USER: UserAccount = {
  id: 'usr-adm',
  institutionId: 'inst-curepto',
  roleCode: 'ADMIN_INSTITUCIONAL',
  sectorId: null,
  fullName: 'Ing. Cristian Pardo',
  email: 'admin.tic@hospitalcurepto.demo',
  isActive: true,
  mfaEnabled: true,
  lastLoginAt: '2026-12-03T10:00:00Z',
  sessionVersion: 1,
};

const ORIG_ADMIN_PASSCODE = process.env.ADMIN_PASSCODE;

describe('P0 Authentication, Scrypt Password Hashing & Signed Bearer Sessions', () => {
  afterEach(() => {
    if (ORIG_ADMIN_PASSCODE === undefined) {
      delete process.env.ADMIN_PASSCODE;
    } else {
      process.env.ADMIN_PASSCODE = ORIG_ADMIN_PASSCODE;
    }
  });

  it('hashes passwords with unique per-user scrypt salt and verifies in constant time', () => {
    const h1 = hashPassword('ClaveSegura2026!');
    const h2 = hashPassword('ClaveSegura2026!');
    expect(h1).toMatch(/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
    expect(h1).not.toBe(h2);
    expect(verifyPassword('ClaveSegura2026!', h1)).toBe(true);
    expect(verifyPassword('ClaveIncorrecta!', h1)).toBe(false);
    expect(verifyPassword('ClaveSegura2026!', undefined)).toBe(false);
    expect(() => hashPassword('short')).toThrow(/8 caracteres/i);
  });

  it('requires initial admin claim only when ADMIN_PASSCODE and authCredentials are both empty', () => {
    delete process.env.ADMIN_PASSCODE;
    expect(getEnvAdminPasscode()).toBeNull();
    expect(isSetupRequired({})).toBe(true);
    expect(isSetupRequired({ 'usr-adm': 'scrypt:abc:def' })).toBe(false);

    process.env.ADMIN_PASSCODE = 'HospitalCurepto#2026';
    expect(getEnvAdminPasscode()).toBe('HospitalCurepto#2026');
    expect(isSetupRequired({})).toBe(false);
  });

  it('issues signed Bearer tokens, rejects tampered/forged tokens, enforces idle/max expiry and revocations', () => {
    const manager = new SessionManager(() => 'test-signing-key-with-sufficient-entropy-32bytes');
    let activeUser: UserAccount | null = { ...SAMPLE_USER };

    const t0 = 1_700_000_000_000;
    const { token } = manager.issueSession(activeUser, t0);

    // Valid verification within idle window
    const ok = manager.verifyToken(token, () => activeUser, t0 + 60_000);
    expect(ok).not.toBeNull();
    expect(ok?.user.id).toBe('usr-adm');

    // Tampered token signature must be rejected
    const [payloadB64, sigB64] = token.split('.');
    const tamperedSig = `${sigB64.slice(0, -2)}AA`;
    expect(manager.verifyToken(`${payloadB64}.${tamperedSig}`, () => activeUser, t0 + 61_000)).toBeNull();

    // Forged payload pointing to another user must fail signature check
    const forgedPayload = Buffer.from(
      JSON.stringify({ sid: 'forged', uid: 'usr-ref', ver: 1, iat: t0, exp: t0 + SESSION_TTL_MS }),
      'utf-8'
    ).toString('base64url');
    expect(manager.verifyToken(`${forgedPayload}.${sigB64}`, () => activeUser, t0 + 61_000)).toBeNull();

    // Idle timeout exceeded
    expect(
      manager.verifyToken(token, () => activeUser, t0 + 60_000 + SESSION_IDLE_TIMEOUT_MS + 1)
    ).toBeNull();

    // Re-issue and test sessionVersion bump + deactivation + explicit logout revocation
    const issued2 = manager.issueSession(activeUser, t0);
    activeUser = { ...SAMPLE_USER, sessionVersion: 2 };
    expect(manager.verifyToken(issued2.token, () => activeUser, t0 + 1000)).toBeNull();

    activeUser = { ...SAMPLE_USER, sessionVersion: 2, isActive: false };
    const issued3 = manager.issueSession(activeUser, t0);
    expect(manager.verifyToken(issued3.token, () => activeUser, t0 + 1000)).toBeNull();

    activeUser = { ...SAMPLE_USER, sessionVersion: 2, isActive: true };
    const issued4 = manager.issueSession(activeUser, t0);
    expect(manager.verifyToken(issued4.token, () => activeUser, t0 + 1000)).not.toBeNull();
    expect(manager.revokeToken(issued4.token)).toBe(true);
    expect(manager.verifyToken(issued4.token, () => activeUser, t0 + 2000)).toBeNull();

    // Client User-Agent fingerprint binding rejects stolen token replayed from different browser agent
    const bound = manager.issueSession(activeUser, t0, { userAgent: 'Mozilla/5.0 (Hospital-Workstation-1)' });
    expect(
      manager.verifyToken(bound.token, () => activeUser, t0 + 1000, {
        userAgent: 'Mozilla/5.0 (Hospital-Workstation-1)',
      })
    ).not.toBeNull();
    expect(
      manager.verifyToken(bound.token, () => activeUser, t0 + 1000, {
        userAgent: 'curl/8.4.0-attacker',
      })
    ).toBeNull();
  });
});

import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutos para completar el 2.° factor

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountName: string;
  secret: string;
}): string {
  const issuerEnc = encodeURIComponent(params.issuer);
  const labelEnc = encodeURIComponent(`${params.issuer}:${params.accountName}`);
  return `otpauth://totp/${labelEnc}?secret=${params.secret}&issuer=${issuerEnc}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
}

export function generateTotpCode(
  base32Secret: string,
  nowMs = Date.now(),
  stepSeconds = TOTP_STEP_SECONDS
): string {
  const key = base32Decode(base32Secret);
  const counter = Math.floor(nowMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = binary % 10 ** TOTP_DIGITS;
  return String(otp).padStart(TOTP_DIGITS, '0');
}

export function verifyTotpCode(
  base32Secret: string,
  candidateCode: string,
  nowMs = Date.now(),
  windowSteps = 1
): boolean {
  const normalized = candidateCode.replace(/\s|-/g, '').trim();
  if (!/^\d{6}$/.test(normalized)) return false;

  const candidateBuf = Buffer.from(normalized, 'utf-8');
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = generateTotpCode(base32Secret, nowMs + delta * TOTP_STEP_SECONDS * 1000);
    const expectedBuf = Buffer.from(expected, 'utf-8');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function generateRecoveryCodes(count = 6): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return `rec:${salt}:${derived}`;
}

export function verifyAndConsumeRecoveryCode(
  candidate: string,
  storedHashes: string[]
): { matched: boolean; remainingHashes: string[] } {
  const normalized = candidate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length < 8) {
    return { matched: false, remainingHashes: storedHashes };
  }
  for (let i = 0; i < storedHashes.length; i++) {
    const parts = storedHashes[i].split(':');
    if (parts.length !== 3 || parts[0] !== 'rec') continue;
    const [, salt, expectedHex] = parts;
    try {
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      const derivedBuf = crypto.scryptSync(normalized, salt, expectedBuf.length);
      if (derivedBuf.length === expectedBuf.length && crypto.timingSafeEqual(derivedBuf, expectedBuf)) {
        const remainingHashes = storedHashes.filter((_, idx) => idx !== i);
        return { matched: true, remainingHashes };
      }
    } catch {
      continue;
    }
  }
  return { matched: false, remainingHashes: storedHashes };
}

export interface UserMfaRecord {
  secret: string;
  verified: boolean;
  enabledAt: string | null;
  recoveryCodeHashes: string[];
}

interface PendingMfaChallenge {
  challengeId: string;
  userId: string;
  identifier: string;
  expiresAt: number;
}

export class MfaChallengeManager {
  private readonly challenges = new Map<string, PendingMfaChallenge>();
  private readonly secretProvider: () => string;

  constructor(secretProvider: () => string) {
    this.secretProvider = secretProvider;
  }

  private sign(encoded: string): string {
    return crypto.createHmac('sha256', this.secretProvider()).update(`mfa:${encoded}`).digest('base64url');
  }

  public issue(userId: string, identifier: string, nowMs = Date.now()): { challengeToken: string; expiresAt: string } {
    const challengeId = crypto.randomUUID();
    const expiresAt = nowMs + MFA_CHALLENGE_TTL_MS;
    this.challenges.set(challengeId, { challengeId, userId, identifier, expiresAt });
    this.prune(nowMs);
    const encoded = Buffer.from(JSON.stringify({ cid: challengeId, uid: userId, exp: expiresAt }), 'utf-8').toString(
      'base64url'
    );
    return {
      challengeToken: `${encoded}.${this.sign(encoded)}`,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  public inspect(
    challengeToken: string | undefined | null,
    nowMs = Date.now()
  ): PendingMfaChallenge | null {
    if (!challengeToken || typeof challengeToken !== 'string') return null;
    const dotIdx = challengeToken.indexOf('.');
    if (dotIdx <= 0) return null;
    const encoded = challengeToken.slice(0, dotIdx);
    const sig = challengeToken.slice(dotIdx + 1);
    const expectedSig = this.sign(encoded);
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    let parsed: { cid?: string; uid?: string; exp?: number };
    try {
      parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
        cid?: string;
        uid?: string;
        exp?: number;
      };
    } catch {
      return null;
    }
    if (!parsed.cid || !parsed.uid || typeof parsed.exp !== 'number' || nowMs >= parsed.exp) {
      if (parsed.cid) this.challenges.delete(parsed.cid);
      return null;
    }
    const record = this.challenges.get(parsed.cid);
    if (!record || record.userId !== parsed.uid || nowMs >= record.expiresAt) {
      if (parsed.cid) this.challenges.delete(parsed.cid);
      return null;
    }
    return record;
  }

  public consume(challengeId: string): void {
    this.challenges.delete(challengeId);
  }

  private prune(nowMs: number): void {
    if (this.challenges.size < 200) return;
    for (const [cid, rec] of this.challenges.entries()) {
      if (nowMs >= rec.expiresAt) this.challenges.delete(cid);
    }
  }
}

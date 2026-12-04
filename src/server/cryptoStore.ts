import crypto from 'crypto';

export interface EncryptedStoreEnvelope {
  enc: 'aes-256-gcm';
  v: 1;
  iv: string;
  tag: string;
  ciphertext: string;
}

function isPlaceholderKey(val: string | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (trimmed.length < 16) return true;
  return trimmed.includes('change_me') || trimmed.includes('MY_');
}

/**
 * Resolves a 32-byte AES-256 key from process.env.DATA_ENCRYPTION_KEY when configured.
 * Returns null if no encryption key is set (allowing local demo JSON mode to remain operable).
 */
export function resolveDataEncryptionKey(overrideSecret?: string): Buffer | null {
  const raw = (overrideSecret !== undefined ? overrideSecret : process.env.DATA_ENCRYPTION_KEY)?.trim();
  if (isPlaceholderKey(raw)) return null;
  return crypto.createHash('sha256').update(raw as string, 'utf-8').digest();
}

export function isEncryptedEnvelope(parsed: unknown): parsed is EncryptedStoreEnvelope {
  if (!parsed || typeof parsed !== 'object') return false;
  const obj = parsed as Record<string, unknown>;
  return (
    obj.enc === 'aes-256-gcm' &&
    obj.v === 1 &&
    typeof obj.iv === 'string' &&
    typeof obj.tag === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

export function encryptJsonEnvelope(plaintextJson: string, key: Buffer): EncryptedStoreEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextJson, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    enc: 'aes-256-gcm',
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptJsonEnvelope(envelope: EncryptedStoreEnvelope, key: Buffer): string {
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Sobre cifrado inválido (IV o etiqueta GCM malformados).');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf-8');
}

/**
 * Computes an irreversible, deterministic pseudonymized EHR identifier (`EHR-XXXXXXXXXX`)
 * from a Chilean RUT body using a server-side secret salt so cross-file imports match
 * reliably without storing or exposing the raw numeric RUN in externalEhrId.
 */
export function computePseudonymizedEhrId(rutBody: string, saltHex: string): string {
  const digits = rutBody.replace(/[^\d]/g, '').trim();
  if (!digits) return '';
  const key = resolveDataEncryptionKey() ?? Buffer.from(saltHex, 'utf-8');
  const digest = crypto.createHmac('sha256', key).update(`ehr-v1:${digits}`).digest('hex');
  return `EHR-${digest.slice(0, 10).toUpperCase()}`;
}

export function encryptFieldValue(plaintext: string, key: Buffer | null): string {
  if (!key || !plaintext) return plaintext;
  if (plaintext.startsWith('enc:v1:')) return plaintext;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptFieldValue(storedValue: string, key: Buffer | null): string {
  if (!storedValue || !storedValue.startsWith('enc:v1:')) return storedValue;
  if (!key) {
    throw new Error('La semilla MFA está cifrada en reposo, pero falta DATA_ENCRYPTION_KEY en el servidor.');
  }
  const parts = storedValue.split(':');
  if (parts.length !== 5) {
    throw new Error('Formato inválido de campo cifrado enc:v1.');
  }
  const [, , ivB64, tagB64, cipherB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(cipherB64, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Metadatos GCM inválidos en campo cifrado.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf-8');
}


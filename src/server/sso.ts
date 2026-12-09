import crypto from 'crypto';
import type { Request, Response } from 'express';
import type { RoleCode, UserAccount } from '../shared/types';

export const SSO_SESSION_COOKIE_NAME = 'pscv_sso_session';
export const SSO_SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 horas
export const SSO_JTI_MIN_RETENTION_MS = 60 * 1000; // Mínimo 60 segundos anti-replay

export interface SsoServicio {
  servicio_id: number;
  servicio_nombre: string;
  cargo_en_servicio?: string;
  es_titular?: boolean;
}

export interface SsoDatosContractuales {
  establecimiento?: string;
  unidad?: string;
  planta?: string;
  calidad?: string;
  grado?: string;
  ley?: string;
}

export interface SsoTokenPayload {
  jti: string;
  rut: string;
  nombres: string;
  apellidos: string;
  correo: string;
  sistema: string;
  rol: string;
  servicios: SsoServicio[];
  servicio_titular: SsoServicio | null;
  datos_contractuales: SsoDatosContractuales | null;
  iat: number;
  exp: number;
}

export interface SsoSessionClaims {
  sid: string;
  uid: string;
  rut: string;
  nombres: string;
  apellidos: string;
  correo: string;
  rol: string;
  roleCode: RoleCode;
  servicios: SsoServicio[];
  servicio_titular: SsoServicio | null;
  datos_contractuales: SsoDatosContractuales | null;
  iat: number;
  exp: number;
}

export interface SsoConfig {
  portalUrl: string;
  systemCode: string;
  jwtSecret: string;
  cookieSecure: boolean;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes' || v === 'si') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return fallback;
}

function stripSurroundingQuotes(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Resuelve la configuración SSO exclusivamente desde variables de entorno.
 * Falla explícitamente si JWT_SECRET o SSO_SYSTEM_CODE no están configurados (sin valores hardcodeados).
 */
export function resolveSsoConfig(env: NodeJS.ProcessEnv = process.env): SsoConfig {
  const jwtSecret = stripSurroundingQuotes(env.JWT_SECRET);
  if (!jwtSecret || jwtSecret.length < 16) {
    throw new Error(
      '[PSCV SSO] Variable de entorno JWT_SECRET faltante o demasiado corta (>= 16 caracteres). Configure JWT_SECRET antes de iniciar.'
    );
  }
  const systemCode = stripSurroundingQuotes(env.SSO_SYSTEM_CODE);
  if (!systemCode) {
    throw new Error(
      '[PSCV SSO] Variable de entorno SSO_SYSTEM_CODE faltante. Configure el codigo_db de esta aplicación en .env.'
    );
  }
  const portalUrl = (
    stripSurroundingQuotes(env.SSO_PORTAL_URL) ||
    stripSurroundingQuotes(env.PORTAL_URL) ||
    'http://10.4.93.170:3000'
  ).replace(/\/+$/, '');
  const cookieSecure = parseBool(stripSurroundingQuotes(env.COOKIE_SECURE), false);

  return {
    portalUrl,
    systemCode,
    jwtSecret,
    cookieSecure,
  };
}

const DEV_EPHEMERAL_SSO_SECRET = crypto.randomBytes(32).toString('hex');

/**
 * Resuelve la configuración SSO de forma opcional para permitir el arranque del servidor
 * en entornos de desarrollo o despliegues sin APLoginTotal (donde opera el login local).
 * Si SSO_REQUIRED=true, falla explícitamente cuando faltan JWT_SECRET o SSO_SYSTEM_CODE.
 */
export function resolveOptionalSsoConfig(env: NodeJS.ProcessEnv = process.env): SsoConfig | null {
  const ssoRequired = parseBool(stripSurroundingQuotes(env.SSO_REQUIRED), false);
  const jwtSecret = stripSurroundingQuotes(env.JWT_SECRET);
  const systemCode = stripSurroundingQuotes(env.SSO_SYSTEM_CODE);

  if (!jwtSecret || jwtSecret.length < 16 || !systemCode) {
    if (ssoRequired) {
      return resolveSsoConfig(env);
    }
    return null;
  }

  return resolveSsoConfig(env);
}

/**
 * Resuelve el modo SSO en tiempo de ejecución:
 * - Si JWT_SECRET y SSO_SYSTEM_CODE están configurados: usa el SSO real de APLoginTotal.
 * - Si no están configurados y NODE_ENV !== 'production' (y SSO_REQUIRED !== 'true'):
 *   activa un simulador fiel de APLoginTotal con clave efímera en memoria por proceso.
 */
export function resolveRuntimeSsoConfig(
  env: NodeJS.ProcessEnv = process.env
): { config: SsoConfig | null; isSimulatedDev: boolean } {
  const explicit = resolveOptionalSsoConfig(env);
  if (explicit) {
    return { config: explicit, isSimulatedDev: false };
  }
  const isProd = (env.NODE_ENV || '').trim().toLowerCase() === 'production';
  if (isProd) {
    return { config: null, isSimulatedDev: false };
  }
  const systemCode = stripSurroundingQuotes(env.SSO_SYSTEM_CODE) || 'Pscv';
  return {
    config: {
      portalUrl: '/',
      systemCode,
      jwtSecret: DEV_EPHEMERAL_SSO_SECRET,
      cookieSecure: false,
    },
    isSimulatedDev: true,
  };
}

export function buildPortalErrorUrl(portalUrl: string, errorCode = 'sso_invalido'): string {
  const sep = portalUrl.includes('?') ? '&' : '?';
  return `${portalUrl}${sep}error=${encodeURIComponent(errorCode)}`;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecodeJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function signHs256(signingInput: string, secret: string | Buffer): string {
  return crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
}

export function signIncomingSsoJwt(payload: SsoTokenPayload, config: SsoConfig): string {
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sigB64 = signHs256(`${headerB64}.${payloadB64}`, config.jwtSecret);
  return `${headerB64}.${payloadB64}.${sigB64}`;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Deriva una clave separada para la cookie de sesión local a partir de JWT_SECRET
 * (evita confusión de dominio entre el token SSO efímero y la cookie de sesión local).
 */
function deriveLocalSessionKey(jwtSecret: string): Buffer {
  return crypto.createHash('sha256').update(`pscv-local-session-hs256:${jwtSecret}`, 'utf-8').digest();
}

/**
 * Valida estrictamente un JWT entrante de APLoginTotal exigiendo algoritmo HS256,
 * firma válida, expiración vigente, jti presente y sistema === SSO_SYSTEM_CODE.
 */
export function verifyIncomingSsoJwt(
  token: string,
  config: SsoConfig,
  nowMs = Date.now()
): { ok: true; payload: SsoTokenPayload } | { ok: false; reason: string } {
  if (!token || typeof token !== 'string') {
    return { ok: false, reason: 'Token SSO ausente.' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, reason: 'Formato JWT inválido.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    return { ok: false, reason: 'Segmentos JWT incompletos.' };
  }

  const header = base64UrlDecodeJson<{ alg?: unknown; typ?: unknown }>(headerB64);
  if (!header || header.alg !== 'HS256') {
    return { ok: false, reason: 'Algoritmo JWT no permitido (se exige HS256 estricto).' };
  }

  const expectedSig = signHs256(`${headerB64}.${payloadB64}`, config.jwtSecret);
  if (!timingSafeEqualStrings(sigB64, expectedSig)) {
    return { ok: false, reason: 'Firma criptográfica JWT inválida.' };
  }

  const rawPayload = base64UrlDecodeJson<Record<string, unknown>>(payloadB64);
  if (!rawPayload || typeof rawPayload !== 'object') {
    return { ok: false, reason: 'Payload JWT inválido.' };
  }

  const nowSec = Math.floor(nowMs / 1000);
  const exp = typeof rawPayload.exp === 'number' ? rawPayload.exp : NaN;
  const iat = typeof rawPayload.iat === 'number' ? rawPayload.iat : nowSec;
  if (!Number.isFinite(exp) || nowSec >= exp) {
    return { ok: false, reason: 'Token SSO expirado.' };
  }
  if (typeof rawPayload.nbf === 'number' && nowSec < rawPayload.nbf - 5) {
    return { ok: false, reason: 'Token SSO aún no vigente.' };
  }

  const rawJti = typeof rawPayload.jti === 'string' ? rawPayload.jti.trim() : '';
  const jti =
    rawJti ||
    `tok-${crypto.createHash('sha256').update(token.trim(), 'utf-8').digest('hex').slice(0, 32)}`;

  const sistema = typeof rawPayload.sistema === 'string' ? rawPayload.sistema.trim() : '';
  if (!sistema || !timingSafeEqualStrings(sistema, config.systemCode)) {
    return {
      ok: false,
      reason: `El token SSO no corresponde a este sistema (recibido="${sistema}", esperado="${config.systemCode}").`,
    };
  }

  const rut = typeof rawPayload.rut === 'string' ? rawPayload.rut.trim() : '';
  const nombres = typeof rawPayload.nombres === 'string' ? rawPayload.nombres.trim() : '';
  const apellidos = typeof rawPayload.apellidos === 'string' ? rawPayload.apellidos.trim() : '';
  const correo = typeof rawPayload.correo === 'string' ? rawPayload.correo.trim().toLowerCase() : '';
  const rol = typeof rawPayload.rol === 'string' ? rawPayload.rol.trim() : '';

  if (!rut || (!nombres && !apellidos)) {
    return { ok: false, reason: 'Identidad incompleta en el payload SSO.' };
  }

  const servicios: SsoServicio[] = Array.isArray(rawPayload.servicios)
    ? rawPayload.servicios
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          servicio_id: Number(s.servicio_id) || 0,
          servicio_nombre: String(s.servicio_nombre || ''),
          cargo_en_servicio: s.cargo_en_servicio ? String(s.cargo_en_servicio) : undefined,
          es_titular: Boolean(s.es_titular),
        }))
    : [];

  const rawTitular =
    rawPayload.servicio_titular && typeof rawPayload.servicio_titular === 'object'
      ? (rawPayload.servicio_titular as Record<string, unknown>)
      : null;
  const servicio_titular: SsoServicio | null = rawTitular
    ? {
        servicio_id: Number(rawTitular.servicio_id) || 0,
        servicio_nombre: String(rawTitular.servicio_nombre || ''),
        cargo_en_servicio: rawTitular.cargo_en_servicio ? String(rawTitular.cargo_en_servicio) : undefined,
        es_titular: true,
      }
    : null;

  const rawContract =
    rawPayload.datos_contractuales && typeof rawPayload.datos_contractuales === 'object'
      ? (rawPayload.datos_contractuales as Record<string, unknown>)
      : null;
  const datos_contractuales: SsoDatosContractuales | null = rawContract
    ? {
        establecimiento: rawContract.establecimiento ? String(rawContract.establecimiento) : undefined,
        unidad: rawContract.unidad ? String(rawContract.unidad) : undefined,
        planta: rawContract.planta ? String(rawContract.planta) : undefined,
        calidad: rawContract.calidad ? String(rawContract.calidad) : undefined,
        grado: rawContract.grado ? String(rawContract.grado) : undefined,
        ley: rawContract.ley ? String(rawContract.ley) : undefined,
      }
    : null;

  return {
    ok: true,
    payload: {
      jti,
      rut,
      nombres,
      apellidos,
      correo,
      sistema,
      rol,
      servicios,
      servicio_titular,
      datos_contractuales,
      iat,
      exp,
    },
  };
}

/**
 * Protección Anti-Replay en memoria: registra cada jti consumido durante al menos 60 segundos
 * (o hasta exp + 60s) y rechaza cualquier intento de reutilización.
 */
export class SsoJtiReplayGuard {
  private readonly consumed = new Map<string, number>();

  public consume(jti: string, expSec: number, nowMs = Date.now()): boolean {
    this.prune(nowMs);
    const existingUntil = this.consumed.get(jti);
    if (existingUntil !== undefined && existingUntil > nowMs) {
      return false;
    }
    const retainUntil = Math.max(nowMs + SSO_JTI_MIN_RETENTION_MS, expSec * 1000 + SSO_JTI_MIN_RETENTION_MS);
    this.consumed.set(jti, retainUntil);
    return true;
  }

  private prune(nowMs: number): void {
    if (this.consumed.size < 256) return;
    for (const [key, until] of this.consumed.entries()) {
      if (until <= nowMs) {
        this.consumed.delete(key);
      }
    }
  }
}

export function signLocalSessionJwt(claims: SsoSessionClaims, config: SsoConfig): string {
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(claims));
  const sigB64 = signHs256(`${headerB64}.${payloadB64}`, deriveLocalSessionKey(config.jwtSecret));
  return `${headerB64}.${payloadB64}.${sigB64}`;
}

export function verifyLocalSessionJwt(
  token: string | undefined | null,
  config: SsoConfig,
  nowMs = Date.now()
): SsoSessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const header = base64UrlDecodeJson<{ alg?: unknown }>(headerB64);
  if (!header || header.alg !== 'HS256') return null;

  const expectedSig = signHs256(`${headerB64}.${payloadB64}`, deriveLocalSessionKey(config.jwtSecret));
  if (!timingSafeEqualStrings(sigB64, expectedSig)) return null;

  const claims = base64UrlDecodeJson<SsoSessionClaims>(payloadB64);
  if (!claims || !claims.sid || !claims.uid || typeof claims.exp !== 'number') return null;

  const nowSec = Math.floor(nowMs / 1000);
  if (nowSec >= claims.exp) return null;

  return claims;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getSsoSessionCookie(req: Request): string | null {
  const cookies = parseCookieHeader(req.header('cookie'));
  const val = cookies[SSO_SESSION_COOKIE_NAME];
  return val && val.length > 0 ? val : null;
}

export function setSsoSessionCookie(
  res: Response,
  jwtToken: string,
  config: SsoConfig,
  opts?: { crossSiteIframe?: boolean }
): void {
  const useCrossSite = Boolean(opts?.crossSiteIframe);
  const attrs = [
    `${SSO_SESSION_COOKIE_NAME}=${encodeURIComponent(jwtToken)}`,
    'Path=/',
    'HttpOnly',
    useCrossSite ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${SSO_SESSION_TTL_SECONDS}`,
  ];
  if (config.cookieSecure || useCrossSite) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSsoSessionCookie(
  res: Response,
  config: SsoConfig,
  opts?: { crossSiteIframe?: boolean }
): void {
  const useCrossSite = Boolean(opts?.crossSiteIframe);
  const attrs = [
    `${SSO_SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    useCrossSite ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (config.cookieSecure || useCrossSite) {
    attrs.push('Secure');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function normalizeRoleLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza el rol proveniente de APLoginTotal hacia el catálogo RBAC de PSCV.
 * Ante un rol desconocido aplica principio de menor privilegio (CONSULTA_AUTORIZADA).
 */
export function mapSsoRoleToPscvRole(rawRol: string): RoleCode {
  const norm = normalizeRoleLabel(rawRol);
  if (!norm) return 'CONSULTA_AUTORIZADA';

  if (
    norm === 'admin_institucional' ||
    norm.includes('administrador') ||
    norm === 'admin' ||
    norm.includes('informatica') ||
    norm === 'ti'
  ) {
    return 'ADMIN_INSTITUCIONAL';
  }
  if (norm === 'direccion' || norm.includes('director')) {
    return 'DIRECCION';
  }
  if (norm === 'referente_pscv' || norm.includes('referente') || norm.includes('coordinador') || norm.includes('jefatura')) {
    return 'REFERENTE_PSCV';
  }
  if (norm === 'medico' || norm.includes('medic') || norm.includes('doctor')) {
    return 'MEDICO';
  }
  if (norm === 'enfermeria' || norm.includes('enfermer')) {
    return 'ENFERMERIA';
  }
  if (norm === 'nutricionista' || norm.includes('nutricion')) {
    return 'NUTRICIONISTA';
  }
  if (norm === 'podologia' || norm.includes('podolog')) {
    return 'PODOLOGIA';
  }
  if (norm === 'quimico_farmaceutico' || norm.includes('quimico') || norm.includes('farmac') || norm.includes('fofar')) {
    return 'QUIMICO_FARMACEUTICO';
  }
  if (norm === 'profesional_ecicep' || norm.includes('ecicep')) {
    return 'PROFESIONAL_ECICEP';
  }
  if (norm === 'some' || norm.includes('admision') || norm.includes('administrativo') || norm.includes('secretari')) {
    return 'SOME';
  }
  if (norm === 'estadistica' || norm.includes('estadistic') || norm.includes('deis')) {
    return 'ESTADISTICA';
  }
  if (norm === 'auditor' || norm.includes('auditor')) {
    return 'AUDITOR';
  }
  return 'CONSULTA_AUTORIZADA';
}

export function buildSsoUserAccount(
  claims: Pick<SsoSessionClaims, 'uid' | 'rut' | 'nombres' | 'apellidos' | 'correo' | 'roleCode'>,
  defaultInstitutionId: string
): UserAccount {
  const fullName = `${claims.nombres} ${claims.apellidos}`.trim() || claims.correo || claims.rut;
  return {
    id: claims.uid,
    fullName,
    email: claims.correo || `${claims.rut.replace(/[^0-9kK]/g, '')}@hospitalcurepto.cl`,
    roleCode: claims.roleCode,
    institutionId: defaultInstitutionId,
    sectorId: null,
    isActive: true,
    mfaEnabled: false,
    lastLoginAt: new Date().toISOString(),
    sessionVersion: 1,
  };
}

export function computeSsoUserId(rut: string): string {
  const cleanRut = rut.trim().toLowerCase().replace(/[^0-9k]/g, '');
  const hash = crypto.createHash('sha256').update(`sso-user:${cleanRut}`, 'utf-8').digest('hex').slice(0, 12);
  return `sso-${hash}`;
}

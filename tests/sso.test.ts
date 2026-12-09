import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  mapSsoRoleToPscvRole,
  resolveOptionalSsoConfig,
  resolveRuntimeSsoConfig,
  resolveSsoConfig,
  signIncomingSsoJwt,
  signLocalSessionJwt,
  SsoConfig,
  SsoJtiReplayGuard,
  verifyIncomingSsoJwt,
  verifyLocalSessionJwt,
} from '../src/server/sso';

const TEST_CONFIG: SsoConfig = {
  portalUrl: 'http://10.4.93.170:3000',
  systemCode: 'Pscv',
  jwtSecret: 'HospitalCurepto_SecretSSOKey_2026!',
  cookieSecure: false,
};

function makeJwt(
  payload: Record<string, unknown>,
  secret = TEST_CONFIG.jwtSecret,
  header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' }
): string {
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

function validPayload(nowSec = Math.floor(Date.now() / 1000)) {
  return {
    jti: '550e8400-e29b-41d4-a716-446655440000',
    rut: '12.345.678-9',
    nombres: 'Juan Andrés',
    apellidos: 'Pérez González',
    correo: 'juan.perez@hospitalcurepto.cl',
    sistema: 'Pscv',
    rol: 'Administrador',
    servicios: [
      {
        servicio_id: 1,
        servicio_nombre: 'Urgencia',
        cargo_en_servicio: 'Jefatura de Servicio',
        es_titular: true,
      },
    ],
    servicio_titular: {
      servicio_id: 1,
      servicio_nombre: 'Urgencia',
      cargo_en_servicio: 'Jefatura de Servicio',
    },
    datos_contractuales: {
      establecimiento: 'Hospital de Curepto',
      unidad: 'Urgencia',
      planta: 'Profesional',
      calidad: 'Contrata',
      grado: '12',
      ley: '18.834',
    },
    iat: nowSec,
    exp: nowSec + 30,
  };
}

describe('SSO Validator (APLoginTotal HS256)', () => {
  it('falla al iniciar si falta JWT_SECRET o SSO_SYSTEM_CODE', () => {
    expect(() => resolveSsoConfig({ SSO_SYSTEM_CODE: 'Pscv' })).toThrow(/JWT_SECRET/);
    expect(() => resolveSsoConfig({ JWT_SECRET: 'HospitalCurepto_SecretSSOKey_2026!' })).toThrow(/SSO_SYSTEM_CODE/);
    expect(resolveOptionalSsoConfig({})).toBeNull();
    expect(() => resolveOptionalSsoConfig({ SSO_REQUIRED: 'true' })).toThrow(/JWT_SECRET/);
  });

  it('limpia comillas accidentales en variables de entorno', () => {
    const cfg = resolveSsoConfig({
      JWT_SECRET: '"HospitalCurepto_SecretSSOKey_2026!"',
      SSO_SYSTEM_CODE: '"Pscv"',
      SSO_PORTAL_URL: '"http://10.4.93.170:3000/"',
      COOKIE_SECURE: 'false',
    });
    expect(cfg.jwtSecret).toBe('HospitalCurepto_SecretSSOKey_2026!');
    expect(cfg.systemCode).toBe('Pscv');
    expect(cfg.portalUrl).toBe('http://10.4.93.170:3000');
    expect(cfg.cookieSecure).toBe(false);
  });

  it('acepta un JWT HS256 válido y extrae todos los campos del payload', () => {
    const nowMs = Date.now();
    const token = makeJwt(validPayload(Math.floor(nowMs / 1000)));
    const result = verifyIncomingSsoJwt(token, TEST_CONFIG, nowMs);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.rut).toBe('12.345.678-9');
      expect(result.payload.sistema).toBe('Pscv');
      expect(result.payload.servicios).toHaveLength(1);
      expect(result.payload.servicio_titular?.servicio_nombre).toBe('Urgencia');
      expect(result.payload.datos_contractuales?.establecimiento).toBe('Hospital de Curepto');
    }
  });

  it('rechaza alg: "none" y algoritmos distintos a HS256', () => {
    const nowMs = Date.now();
    const p = validPayload(Math.floor(nowMs / 1000));
    const noneToken = makeJwt(p, TEST_CONFIG.jwtSecret, { alg: 'none', typ: 'JWT' });
    const hs512Token = makeJwt(p, TEST_CONFIG.jwtSecret, { alg: 'HS512', typ: 'JWT' });
    expect(verifyIncomingSsoJwt(noneToken, TEST_CONFIG, nowMs).ok).toBe(false);
    expect(verifyIncomingSsoJwt(hs512Token, TEST_CONFIG, nowMs).ok).toBe(false);
  });

  it('rechaza firma inválida, token expirado y sistema incorrecto', () => {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);

    expect(verifyIncomingSsoJwt(makeJwt(validPayload(nowSec), 'otra-clave-secreta-distinta'), TEST_CONFIG, nowMs).ok).toBe(false);
    expect(verifyIncomingSsoJwt(makeJwt({ ...validPayload(nowSec), exp: nowSec - 1 }), TEST_CONFIG, nowMs).ok).toBe(false);
    expect(verifyIncomingSsoJwt(makeJwt({ ...validPayload(nowSec), sistema: 'db_finanzas' }), TEST_CONFIG, nowMs).ok).toBe(false);
  });

  it('deriva identificador anti-replay determinístico si APLoginTotal omite jti', () => {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const { jti: _omit, ...payloadSinJti } = validPayload(nowSec);
    const tokenSinJti = makeJwt(payloadSinJti);
    const res = verifyIncomingSsoJwt(tokenSinJti, TEST_CONFIG, nowMs);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.jti).toMatch(/^tok-[0-9a-f]{32}$/);
      const guard = new SsoJtiReplayGuard();
      expect(guard.consume(res.payload.jti, res.payload.exp, nowMs)).toBe(true);
      expect(guard.consume(res.payload.jti, res.payload.exp, nowMs + 5_000)).toBe(false);
    }
  });

  it('previene replay del mismo jti durante al menos 60 segundos', () => {
    const guard = new SsoJtiReplayGuard();
    const nowMs = 1_700_000_000_000;
    const expSec = Math.floor(nowMs / 1000) + 30;

    expect(guard.consume('jti-1', expSec, nowMs)).toBe(true);
    expect(guard.consume('jti-1', expSec, nowMs + 10_000)).toBe(false);
    expect(guard.consume('jti-1', expSec, nowMs + 59_000)).toBe(false);
    expect(guard.consume('jti-2', expSec, nowMs + 10_000)).toBe(true);
  });

  it('separa criptográficamente el token SSO de la cookie de sesión local', () => {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const incomingSso = makeJwt(validPayload(nowSec));
    // Un token SSO entrante NO puede usarse como cookie de sesión local
    expect(verifyLocalSessionJwt(incomingSso, TEST_CONFIG, nowMs)).toBeNull();

    const sessionJwt = signLocalSessionJwt(
      {
        sid: 'sid-1',
        uid: 'sso-123',
        rut: '12.345.678-9',
        nombres: 'Juan Andrés',
        apellidos: 'Pérez González',
        correo: 'juan.perez@hospitalcurepto.cl',
        rol: 'Administrador',
        roleCode: mapSsoRoleToPscvRole('Administrador'),
        servicios: [],
        servicio_titular: null,
        datos_contractuales: null,
        iat: nowSec,
        exp: nowSec + 3600,
      },
      TEST_CONFIG
    );
    const verified = verifyLocalSessionJwt(sessionJwt, TEST_CONFIG, nowMs);
    expect(verified?.uid).toBe('sso-123');
    expect(verified?.roleCode).toBe('ADMIN_INSTITUCIONAL');
  });

  it('activa simulador SSO solo en desarrollo cuando faltan variables de entorno y firma JWT válido', () => {
    const devRuntime = resolveRuntimeSsoConfig({ NODE_ENV: 'development' });
    expect(devRuntime.isSimulatedDev).toBe(true);
    expect(devRuntime.config).not.toBeNull();
    expect(devRuntime.config?.systemCode).toBe('Pscv');

    const prodRuntime = resolveRuntimeSsoConfig({ NODE_ENV: 'production' });
    expect(prodRuntime.isSimulatedDev).toBe(false);
    expect(prodRuntime.config).toBeNull();

    const realRuntime = resolveRuntimeSsoConfig({
      NODE_ENV: 'development',
      JWT_SECRET: TEST_CONFIG.jwtSecret,
      SSO_SYSTEM_CODE: 'Pscv',
    });
    expect(realRuntime.isSimulatedDev).toBe(false);
    expect(realRuntime.config?.jwtSecret).toBe(TEST_CONFIG.jwtSecret);

    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const simulatedJwt = signIncomingSsoJwt(validPayload(nowSec), devRuntime.config!);
    const verified = verifyIncomingSsoJwt(simulatedJwt, devRuntime.config!, nowMs);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.rut).toBe('12.345.678-9');
      expect(verified.payload.sistema).toBe('Pscv');
    }
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import {
  buildPostgresConfigFromInput,
  formatPostgresConnectionError,
  getSanitizedEnvPostgresSummary,
  isValidPostgresDatabaseIdentifier,
  resolvePostgresConfig,
} from '../src/server/postgresStore';

const ORIGINAL_ENV = { ...process.env };

function resetEnv() {
  for (const key of [
    'INSTITUTIONAL_MODE',
    'DATABASE_URL',
    'DB_HOST',
    'DB_PORT',
    'DB_USER',
    'DB_PASSWORD',
    'DB_DATABASE',
    'DB_SSL',
    'DB_SSL_REJECT_UNAUTHORIZED',
    'DB_SSL_CA',
    'NODE_ENV',
  ]) {
    if (ORIGINAL_ENV[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = ORIGINAL_ENV[key];
    }
  }
}

describe('PostgreSQL connection configuration resolver', () => {
  afterEach(() => {
    resetEnv();
  });

  it('resolves separate DB_* variables for local server pscv database', () => {
    delete process.env.INSTITUTIONAL_MODE;
    delete process.env.DATABASE_URL;
    process.env.DB_HOST = '10.4.93.170';
    process.env.DB_PORT = '5432';
    process.env.DB_USER = 'carlos';
    process.env.DB_PASSWORD = 'secure_local_password';
    process.env.DB_DATABASE = 'pscv';

    const cfg = resolvePostgresConfig();
    expect(cfg).not.toBeNull();
    expect(cfg?.label).toBe('10.4.93.170:5432/pscv');
    expect(cfg?.poolConfig.host).toBe('10.4.93.170');
    expect(cfg?.poolConfig.port).toBe(5432);
    expect(cfg?.poolConfig.user).toBe('carlos');
    expect(cfg?.poolConfig.database).toBe('pscv');
  });

  it('enforces strict certificate verification when DB_SSL=true or production non-loopback host', () => {
    delete process.env.INSTITUTIONAL_MODE;
    delete process.env.DATABASE_URL;
    process.env.DB_HOST = '10.4.93.170';
    process.env.DB_USER = 'carlos';
    process.env.DB_PASSWORD = 'secure_local_password';
    process.env.DB_DATABASE = 'pscv';
    process.env.DB_SSL = 'true';

    const sslCfg = resolvePostgresConfig();
    expect(sslCfg?.poolConfig.ssl).toEqual({ rejectUnauthorized: true });

    delete process.env.DB_SSL;
    process.env.NODE_ENV = 'production';
    const prodCfg = resolvePostgresConfig();
    expect(prodCfg?.poolConfig.ssl).toEqual({ rejectUnauthorized: true });

    process.env.DB_SSL = 'false';
    const optOutCfg = resolvePostgresConfig();
    expect(optOutCfg?.poolConfig.ssl).toBe(false);
  });

  it('resolves DATABASE_URL and strips Prisma ?schema=public query param', () => {
    delete process.env.DB_HOST;
    delete process.env.DB_USER;
    delete process.env.DB_PASSWORD;
    delete process.env.DB_DATABASE;
    process.env.DATABASE_URL = 'postgresql://carlos:secure_local_password@10.4.93.170:5432/pscv?schema=public';

    const cfg = resolvePostgresConfig();
    expect(cfg).not.toBeNull();
    expect(cfg?.label).toBe('10.4.93.170:5432/pscv');
    expect(cfg?.poolConfig.connectionString).toBe('postgresql://carlos:secure_local_password@10.4.93.170:5432/pscv');
  });

  it('returns null when INSTITUTIONAL_MODE is demo or placeholders are present', () => {
    process.env.INSTITUTIONAL_MODE = 'demo';
    process.env.DB_HOST = '10.4.93.170';
    process.env.DB_USER = 'carlos';
    process.env.DB_PASSWORD = 'secure_local_password';
    process.env.DB_DATABASE = 'pscv';
    expect(resolvePostgresConfig()).toBeNull();

    delete process.env.INSTITUTIONAL_MODE;
    process.env.DB_PASSWORD = 'change_me';
    process.env.DATABASE_URL = 'postgresql://carlos:change_me@10.4.93.170:5432/pscv';
    expect(resolvePostgresConfig()).toBeNull();
  });

  it('builds manual host & JDBC URL configs without exposing passwords in sanitized summary', () => {
    process.env.DB_HOST = '10.4.93.170';
    process.env.DB_PORT = '5432';
    process.env.DB_USER = 'postgres';
    process.env.DB_PASSWORD = 'hospital_secret_password';
    process.env.DB_DATABASE = 'postgres';

    const summary = getSanitizedEnvPostgresSummary();
    expect(summary.host).toBe('10.4.93.170');
    expect(summary.port).toBe(5432);
    expect(summary.database).toBe('postgres');
    expect(summary.username).toBe('postgres');
    expect(summary.hasPasswordConfigured).toBe(true);
    expect(JSON.stringify(summary)).not.toContain('hospital_secret_password');

    const hostBuilt = buildPostgresConfigFromInput({
      connectBy: 'host',
      host: '10.4.93.170',
      port: 5432,
      database: 'db_laboratorio',
      username: 'postgres',
      password: 'intranet_password',
      sslMode: 'disable',
    });
    expect(hostBuilt.info.label).toBe('10.4.93.170:5432/db_laboratorio');
    expect(hostBuilt.info.poolConfig.ssl).toBe(false);
    expect(hostBuilt.sanitized.database).toBe('db_laboratorio');

    const jdbcBuilt = buildPostgresConfigFromInput({
      connectBy: 'url',
      url: 'jdbc:postgresql://10.4.93.170:5432/postgres',
      username: 'postgres',
      password: 'intranet_password',
      sslMode: 'require-no-verify',
    });
    expect(jdbcBuilt.info.label).toBe('10.4.93.170:5432/postgres');
    expect(jdbcBuilt.info.poolConfig.connectionString).toContain('postgresql://');
    expect(jdbcBuilt.info.poolConfig.connectionString).not.toContain('jdbc:');
    expect(jdbcBuilt.info.poolConfig.ssl).toEqual({ rejectUnauthorized: false });

    const timeoutMsg = formatPostgresConnectionError({ code: 'ETIMEDOUT' }, '10.4.93.170:5432/postgres');
    const refusedMsg = formatPostgresConnectionError({ code: 'ECONNREFUSED' }, '10.4.93.170:5432/postgres');
    expect(timeoutMsg).toContain('red institucional');
    expect(timeoutMsg).toBe(refusedMsg);

    // Anti-SSRF: block cloud metadata and link-local hosts
    expect(() =>
      buildPostgresConfigFromInput({
        connectBy: 'host',
        host: '169.254.169.254',
        port: 80,
        database: 'pscv',
        username: 'postgres',
        password: 'pwd',
      })
    ).toThrow(/anti-SSRF/i);

    expect(() =>
      buildPostgresConfigFromInput({
        connectBy: 'url',
        url: 'postgresql://postgres:pwd@metadata.google.internal:5432/pscv',
      })
    ).toThrow(/anti-SSRF/i);
  });

  it('validates PostgreSQL database identifiers safely before CREATE DATABASE', () => {
    expect(isValidPostgresDatabaseIdentifier('pscv')).toBe(true);
    expect(isValidPostgresDatabaseIdentifier('db_pscv_2026')).toBe(true);
    expect(isValidPostgresDatabaseIdentifier('_pscv_local')).toBe(true);

    expect(isValidPostgresDatabaseIdentifier('postgres')).toBe(false);
    expect(isValidPostgresDatabaseIdentifier('template0')).toBe(false);
    expect(isValidPostgresDatabaseIdentifier('template1')).toBe(false);
    expect(isValidPostgresDatabaseIdentifier('')).toBe(false);
    expect(isValidPostgresDatabaseIdentifier('123pscv')).toBe(false);
    expect(isValidPostgresDatabaseIdentifier('pscv"; DROP TABLE pscv_patients; --')).toBe(false);
    expect(isValidPostgresDatabaseIdentifier('pscv-prod')).toBe(false);
  });
});

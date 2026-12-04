import crypto from 'crypto';

export type DeploymentProfile = 'internet' | 'intranet';

export interface DeploymentConfig {
  profile: DeploymentProfile;
  offlineIntranetMode: boolean;
  bindHost: string;
  trustProxy: boolean | number;
  enableHsts: boolean;
  strictProductionSecrets: boolean;
  localModeDescription: string;
}

function parseBoolEnv(raw: string | undefined): boolean | null {
  if (raw === undefined) return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'true' || norm === '1' || norm === 'yes' || norm === 'si') return true;
  if (norm === 'false' || norm === '0' || norm === 'no') return false;
  return null;
}

export function resolveDeploymentConfig(
  env: NodeJS.ProcessEnv = process.env
): DeploymentConfig {
  const rawProfile = (env.DEPLOYMENT_PROFILE || '').trim().toLowerCase();
  const explicitOffline = parseBoolEnv(env.OFFLINE_INTRANET_MODE);

  const profile: DeploymentProfile =
    rawProfile === 'intranet' || rawProfile === 'offline' || rawProfile === 'localhost'
      ? 'intranet'
      : rawProfile === 'internet' || rawProfile === 'cloud'
      ? 'internet'
      : explicitOffline === true
      ? 'intranet'
      : 'internet';

  const offlineIntranetMode = explicitOffline ?? profile === 'intranet';

  const explicitBindHost = env.BIND_HOST?.trim();
  const bindHost =
    explicitBindHost && explicitBindHost.length > 0
      ? explicitBindHost
      : profile === 'intranet'
      ? '127.0.0.1'
      : '0.0.0.0';

  const explicitTrustProxy = parseBoolEnv(env.TRUST_PROXY);
  const trustProxy: boolean | number =
    explicitTrustProxy !== null ? (explicitTrustProxy ? 1 : false) : profile === 'internet' ? 1 : false;

  const isProd = (env.NODE_ENV || '').trim().toLowerCase() === 'production';
  const explicitHsts = parseBoolEnv(env.ENABLE_HSTS);
  const enableHsts = explicitHsts !== null ? explicitHsts : isProd && profile === 'internet';

  const explicitStrictSecrets = parseBoolEnv(env.STRICT_PRODUCTION_SECRETS);
  const strictProductionSecrets = explicitStrictSecrets ?? false;

  const localModeDescription = offlineIntranetMode
    ? 'Intranet / Localhost Sin Conexión (Air-Gapped · Cero egreso a Internet)'
    : 'Internet / Nube Institucional (HTTPS Proxy · PSCV Copilot con DLP)';

  return {
    profile,
    offlineIntranetMode,
    bindHost,
    trustProxy,
    enableHsts,
    strictProductionSecrets,
    localModeDescription,
  };
}

export function resolveAuditHmacKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const candidates = [env.AUDIT_HMAC_KEY, env.DATA_ENCRYPTION_KEY, env.SESSION_SECRET];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed.length < 16 || trimmed.includes('change_me') || trimmed.includes('MY_')) {
      continue;
    }
    return crypto.createHash('sha256').update(`audit-hmac:${trimmed}`, 'utf-8').digest();
  }
  return null;
}

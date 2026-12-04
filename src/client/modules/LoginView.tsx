import React, { useState } from 'react';
import { Shield, UserCheck, Lock, ArrowRight, HeartPulse, KeyRound } from 'lucide-react';
import { AuthSessionResponse, AuthStatusPayload, pscvApi } from '../api';

interface LoginViewProps {
  authStatus: AuthStatusPayload;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function LoginView({ authStatus, onAuthenticated }: LoginViewProps) {
  const [identifier, setIdentifier] = useState(
    authStatus.setupRequired ? 'admin.tic@hospitalcurepto.demo' : ''
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaEmail, setMfaEmail] = useState<string>('');
  const [mfaCode, setMfaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 8) {
      setErrorMsg('La contraseña inicial debe tener al menos 8 caracteres (con mayúscula, minúscula y número).');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas ingresadas no coinciden.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await pscvApi.claimAdmin(password);
      onAuthenticated(session);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No fue posible configurar la contraseña inicial.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg('Ingresa tu correo institucional (o ID de cuenta) y tu contraseña.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await pscvApi.login(identifier.trim(), password);
      if ('mfaRequired' in result) {
        setMfaChallengeToken(result.mfaChallengeToken);
        setMfaEmail(result.userEmail);
        setMfaCode('');
        return;
      }
      onAuthenticated(result);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Credenciales institucionales inválidas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setErrorMsg(null);
    if (!mfaCode.trim()) {
      setErrorMsg('Ingrese el código TOTP de 6 dígitos o un código de recuperación.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await pscvApi.verifyMfa(mfaChallengeToken, mfaCode.trim());
      onAuthenticated(session);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Código de segundo factor inválido o expirado.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1E1B4B] via-[#312E81] to-[#0F172A] text-slate-100 flex flex-col justify-between p-4 md:p-8 relative overflow-hidden">
      {/* Decorative background gradients */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-rose-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header / Institutional Banner */}
      <header className="max-w-5xl mx-auto w-full flex items-center justify-between z-10 py-2">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md p-1.5 flex items-center justify-center border border-white/20 shadow-lg">
            <img
              src="/assets/aistudio/CAC-_Logotipo_Hospital_de_Curepto_Versiones_CMYK-17_81bff47b.png"
              alt="Hospital de Curepto Logo"
              className="w-full h-full object-contain filter drop-shadow"
            />
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider font-semibold text-rose-400">
              Servicio de Salud Maule · Ministerio de Salud
            </div>
            <div className="text-base md:text-lg font-bold tracking-tight text-white font-display">
              {authStatus.institutionName}
            </div>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300 bg-white/10 px-3 py-1.5 rounded-full border border-white/10 backdrop-blur-sm">
          <Shield className="w-3.5 h-3.5 text-rose-400" />
          <span>
            {authStatus.offlineIntranetMode || authStatus.deploymentProfile === 'intranet'
              ? 'Modo Intranet Sin Conexión · DS 41 · Ley 21.719'
              : 'Red Institucional · DS 41 · Ley 21.719 · Ley 21.663'}
          </span>
        </div>
      </header>

      {/* Main Login Card Container */}
      <main className="max-w-4xl mx-auto w-full z-10 my-auto py-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        {/* Left Intro / Value Proposition */}
        <div className="md:col-span-5 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-semibold">
            <HeartPulse className="w-3.5 h-3.5 animate-pulse" />
            <span>PSCV Intelligence PRO</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white leading-tight font-display">
            Sistema de Gestión y Vigilancia Sanitaria
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Plataforma clínica avanzada para el Programa de Salud Cardiovascular (PSCV), ECICEP, Pie Diabético, FOFAR y matrices oficiales REM P4 en la red APS.
          </p>

          <div className="pt-2 space-y-2.5 text-xs text-slate-300">
            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">✓</div>
              <span>Sesiones firmadas con bloqueo automático por inactividad y 2FA TOTP</span>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">✓</div>
              <span>Control de acceso clínico (RBAC) y minimización de datos verificados en servidor</span>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">✓</div>
              <span>Bitácora inmutable SHA-256 (15 años) y trazabilidad de ficha clínica</span>
            </div>
          </div>
        </div>

        {/* Right Authentication Card */}
        <div className="md:col-span-7 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-3xl p-6 md:p-8 text-slate-900 dark:text-slate-100 shadow-2xl border border-white/20">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                {authStatus.setupRequired
                  ? 'Configuración Inicial de Seguridad'
                  : mfaChallengeToken
                  ? 'Verificación de Segundo Factor (TOTP)'
                  : 'Ingreso Institucional Verificado'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authStatus.setupRequired
                  ? 'Define la contraseña inicial del Administrador Institucional para habilitar el acceso'
                  : mfaChallengeToken
                  ? `Ingresa el código de 6 dígitos de tu app autenticadora para ${mfaEmail}`
                  : 'Autenticación obligatoria contra credenciales verificadas en servidor'}
              </p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              {authStatus.setupRequired || mfaChallengeToken ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {authStatus.setupRequired ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
                <strong>Primer arranque detectado:</strong> establece la clave maestra inicial para la cuenta{' '}
                <code className="font-mono font-semibold">admin.tic@hospitalcurepto.demo</code>. Luego podrás asignar contraseñas a todo el equipo en{' '}
                <strong>Administración &gt; Usuarios y permisos</strong>.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Cuenta Administrador Institucional
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="text"
                    readOnly
                    value="admin.tic@hospitalcurepto.demo"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-xs text-slate-600 dark:text-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Nueva Contraseña de Administrador (mín. 8 caracteres, mayúscula, minúscula y número)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirmar Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-rose-600 to-indigo-600 hover:from-rose-700 hover:to-indigo-700 disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer mt-2"
              >
                <span>{submitting ? 'Configurando seguridad...' : 'Activar Administrador e Ingresar'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : mfaChallengeToken ? (
            <form onSubmit={handleMfaSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Código TOTP (6 dígitos) o Código de Recuperación
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456 o ABCD-EFGH"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  El código tiene validez temporal de 30 segundos (estándar RFC 6238).
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMfaChallengeToken(null);
                    setMfaCode('');
                    setErrorMsg(null);
                  }}
                  className="px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-rose-600 to-indigo-600 hover:from-rose-700 hover:to-indigo-700 disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span>{submitting ? 'Validando segundo factor...' : 'Verificar Código e Ingresar'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleCredentialSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Correo Institucional o ID de Cuenta
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ej. admin.tic@hospitalcurepto.demo"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Contraseña Institucional
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Las credenciales son verificadas exclusivamente en servidor con registro de auditoría.
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-rose-600 to-indigo-600 hover:from-rose-700 hover:to-indigo-700 disabled:opacity-60 text-white text-sm font-semibold shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer mt-2"
              >
                <span>{submitting ? 'Verificando credenciales...' : 'Validar Credenciales y Acceder'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="mt-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong className="text-slate-800 dark:text-slate-100">Aviso de Confidencialidad y Transparencia (Leyes N° 21.719 y 20.584):</strong>{' '}
            Uso exclusivo de funcionarios autorizados del {authStatus.institutionName} para gestión clínica y estadística del PSCV. Todo acceso, consulta y exportación queda registrado de forma inmutable por 15 años (DS N° 41 MINSAL). Prohibido compartir credenciales o extraer datos fuera de finalidad asistencial.
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-500">
            Hospital de Curepto · Red del Servicio de Salud Maule · Minsal Chile
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-5xl mx-auto w-full z-10 py-2 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2">
        <div>© 2026 Hospital de Curepto. Todos los derechos reservados.</div>
        <div className="flex items-center gap-4">
          <span>Norma Técnica MINSAL PSCV</span>
          <span>·</span>
          <span>Leyes N° 19.628 · 21.719 · 20.584 · 21.663</span>
        </div>
      </footer>
    </div>
  );
}

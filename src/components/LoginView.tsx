import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Moon,
  Sun,
  User,
  ShieldCheck,
  Building2,
  AlertCircle,
  X,
} from 'lucide-react';
import { getLoginBranding, DEPO_PROFILE_UPDATED_EVENT } from '../utils/depoProfile';
import { UserRole } from '../utils/rbac';

export interface AuthenticatedSession {
  userId: string;
  role: UserRole;
  token: string;
  targetDestination?: 'dashboard' | 'accounts-pin';
}

interface LoginViewProps {
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onLoginSuccess: (session: AuthenticatedSession) => void;
}

const PRIVILEGED_ROLES: ReadonlySet<UserRole> = new Set([
  'MANAGER',
  'OWNER',
  'SUPER_ADMIN',
  'DEVELOPER',
]);

export const LoginView: React.FC<LoginViewProps> = ({
  isDarkMode,
  onToggleTheme,
  onLoginSuccess,
}) => {
  const [branding, setBranding] = useState(() => getLoginBranding());
  const [logoError, setLogoError] = useState(false);

  const [userId, setUserId] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAccountLockedError, setIsAccountLockedError] = useState(false);
  const [isServerOnline, setIsServerOnline] = useState(true);
  const [needsSuperadminSetup, setNeedsSuperadminSetup] = useState(false);

  // Superadmin quick verification modal state
  const [isSuperadminModalOpen, setIsSuperadminModalOpen] = useState(false);
  const [saPin, setSaPin] = useState('');
  const [saConfirmPin, setSaConfirmPin] = useState('');
  const [showSaPin, setShowSaPin] = useState(false);
  const [isSaSubmitting, setIsSaSubmitting] = useState(false);
  const [saErrorMessage, setSaErrorMessage] = useState<string | null>(null);
  const [isSaLockedError, setIsSaLockedError] = useState(false);

  const userIdInputRef = useRef<HTMLInputElement | null>(null);
  const saPinInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncBranding = () => {
      setLogoError(false);
      setBranding(getLoginBranding());
    };
    window.addEventListener(DEPO_PROFILE_UPDATED_EVENT, syncBranding);
    window.addEventListener('storage', syncBranding);
    return () => {
      window.removeEventListener(DEPO_PROFILE_UPDATED_EVENT, syncBranding);
      window.removeEventListener('storage', syncBranding);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setIsServerOnline(false);
          return;
        }
        const data = await res.json().catch(() => null);
        if (!active) return;
        const online = Boolean(data && data.status === 'ok');
        setIsServerOnline(online);
        if (online) {
          setNeedsSuperadminSetup(Boolean(data.needsSuperadminSetup));
        }
      })
      .catch(() => {
        if (active) setIsServerOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isSuperadminModalOpen) return;
    const timer = setTimeout(() => saPinInputRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSuperadminModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSuperadminModalOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsAccountLockedError(false);

    const trimmedUserId = userId.trim();
    const trimmedPin = pin.trim();
    if (!trimmedUserId) {
      setErrorMessage('User ID wajib diisi.');
      userIdInputRef.current?.focus();
      return;
    }
    if (!trimmedPin) {
      setErrorMessage('PIN wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: trimmedUserId,
          pin: trimmedPin,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success || !data?.token || !data?.user) {
        setIsAccountLockedError(response.status === 423 || Boolean(data?.locked));
        setErrorMessage(data?.message || 'User ID atau PIN salah.');
        return;
      }

      onLoginSuccess({
        userId: String(data.user.userId),
        role: data.user.role as UserRole,
        token: String(data.token),
        targetDestination: 'dashboard',
      });
    } catch {
      setErrorMessage('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openSuperadminModal = () => {
    setSaPin('');
    setSaConfirmPin('');
    setShowSaPin(false);
    setSaErrorMessage(null);
    setIsSaLockedError(false);
    setIsSuperadminModalOpen(true);
  };

  const handleSuperadminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaErrorMessage(null);
    setIsSaLockedError(false);

    const trimmedPin = saPin.trim();
    if (!trimmedPin) {
      setSaErrorMessage('PIN Superadmin wajib diisi.');
      saPinInputRef.current?.focus();
      return;
    }

    if (needsSuperadminSetup) {
      if (trimmedPin.length < 4 || trimmedPin.length > 64) {
        setSaErrorMessage('PIN Superadmin minimal 4 karakter.');
        saPinInputRef.current?.focus();
        return;
      }
      if (trimmedPin !== saConfirmPin.trim()) {
        setSaErrorMessage('Konfirmasi PIN tidak cocok.');
        return;
      }
    }

    setIsSaSubmitting(true);
    try {
      const endpoint = needsSuperadminSetup ? '/api/auth/setup' : '/api/auth/superadmin-login';
      const payload = needsSuperadminSetup
        ? {
            userId: 'superadmin',
            fullName: 'Superadmin',
            role: 'SUPER_ADMIN',
            pin: trimmedPin,
          }
        : {
            pin: trimmedPin,
          };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success || !data?.token || !data?.user) {
        if (data?.needsSetup) {
          setNeedsSuperadminSetup(true);
          setSaConfirmPin('');
          setSaErrorMessage('Buat PIN Superadmin awal untuk mengaktifkan akses.');
          return;
        }
        setIsSaLockedError(response.status === 423 || Boolean(data?.locked));
        setSaErrorMessage(data?.message || 'PIN Superadmin salah.');
        return;
      }

      const resolvedRole = data.user.role as UserRole;
      if (!PRIVILEGED_ROLES.has(resolvedRole)) {
        setSaErrorMessage('Akun ini tidak memiliki hak akses Superadmin / Manager.');
        return;
      }

      setNeedsSuperadminSetup(false);
      setIsSuperadminModalOpen(false);
      onLoginSuccess({
        userId: String(data.user.userId),
        role: resolvedRole,
        token: String(data.token),
        targetDestination: 'accounts-pin',
      });
    } catch {
      setSaErrorMessage('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setIsSaSubmitting(false);
    }
  };

  const capsuleInputClass = isDarkMode
    ? 'bg-slate-900/90 border border-slate-800 text-white placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
    : 'bg-white border !border-slate-200 text-slate-900 placeholder:text-slate-400 shadow-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15';

  const iconColorClass = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const currentYear = new Date().getFullYear();

  return (
    <div
      className={`h-screen w-screen overflow-hidden flex flex-col items-center justify-center p-4 sm:p-6 pb-16 relative transition-colors duration-200 select-none ${
        isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Subtle ambient background accent */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          isDarkMode
            ? 'bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.12),transparent_55%)]'
            : 'bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.06),transparent_55%)]'
        }`}
      />

      {/* Top-Right Theme Toggle */}
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={isDarkMode ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
        title={isDarkMode ? 'Mode Terang' : 'Mode Gelap'}
        className={`absolute top-4 right-4 z-20 w-10 h-10 rounded-full flex items-center justify-center border shadow-xs transition-all cursor-pointer active:scale-95 ${
          isDarkMode
            ? 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-blue-500'
            : 'bg-white border-slate-200 text-slate-700 hover:text-slate-950 hover:border-blue-600'
        }`}
      >
        {isDarkMode ? (
          <Sun className="w-4 h-4 text-amber-400" />
        ) : (
          <Moon className="w-4 h-4 text-slate-700" />
        )}
      </button>

      {/* Cardless Centered Container */}
      <div className="relative z-10 max-w-2xl w-full px-2 sm:px-6 flex flex-col items-center animate-fadeIn">
        {/* Horizontal Company Logo & Name from Pengaturan */}
        <div className="flex items-center justify-center gap-3 mb-7 max-w-full">
          {branding.logoUrl && !logoError ? (
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center overflow-hidden p-1 shrink-0 shadow-xs ${
                isDarkMode
                  ? 'bg-slate-900 border-slate-800'
                  : 'bg-white border-slate-200'
              }`}
            >
              <img
                src={branding.logoUrl}
                alt={branding.title}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-xs ${
                isDarkMode
                  ? 'bg-blue-600/15 border-blue-500/30 text-blue-400'
                  : 'bg-blue-50 border-blue-200 text-blue-600'
              }`}
            >
              <Building2 className="w-5 h-5" />
            </div>
          )}

          <h1
            className={`text-lg sm:text-2xl font-extrabold tracking-tight truncate ${
              isDarkMode ? 'text-white' : 'text-slate-900'
            }`}
          >
            {branding.title}
          </h1>
        </div>

        {/* Clean 2-Row Capsule Bar (User ID & PIN + Submit Button) */}
        <form onSubmit={handleSubmit} className="w-full space-y-3">
          {/* Baris 1: User ID & PIN berdampingan */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* User ID Capsule */}
            <div className="relative">
              <User
                className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none ${iconColorClass}`}
              />
              <input
                ref={userIdInputRef}
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="User ID"
                autoComplete="username"
                autoFocus
                aria-label="User ID"
                className={`w-full h-11 rounded-full pl-11 pr-4 text-sm focus:outline-none transition-colors ${capsuleInputClass}`}
              />
            </div>

            {/* PIN Capsule with Show/Hide Toggle */}
            <div className="relative">
              <Lock
                className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none ${iconColorClass}`}
              />
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="PIN"
                autoComplete="current-password"
                aria-label="PIN"
                className={`w-full h-11 rounded-full pl-11 pr-11 text-sm focus:outline-none transition-colors ${capsuleInputClass}`}
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                className={`absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full cursor-pointer transition-colors ${
                  isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Baris 2: Satu Tombol Solid Kapsul "Masuk" */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-11 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white force-text-white font-semibold text-sm shadow-md shadow-blue-600/20 whitespace-nowrap transition-all active:scale-[0.98] cursor-pointer"
          >
            {isSubmitting ? 'Memproses...' : 'Masuk'}
          </button>
        </form>

        {/* Subtle Clear Error Banner */}
        {errorMessage && (
          <div
            role="alert"
            className={`mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium border text-center ${
              isAccountLockedError
                ? isDarkMode
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
                : isDarkMode
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Minimalist Fixed Footer */}
      <footer
        className={`fixed bottom-4 inset-x-0 z-20 px-5 flex items-center justify-between gap-3 text-[11px] ${
          isDarkMode ? 'text-slate-500' : 'text-slate-500'
        }`}
      >
        {/* Bottom-Left: Superadmin Access */}
        <button
          type="button"
          onClick={openSuperadminModal}
          className={`flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
            isDarkMode
              ? 'text-slate-400 hover:text-slate-200'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <span>Superadmin</span>
        </button>

        {/* Center (Desktop): System Status & Copyright */}
        <div className="hidden sm:flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isServerOnline ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <span className="truncate">
            {isServerOnline ? 'Sistem Aktif' : 'Koneksi Terbatas'}
            <span aria-hidden="true" className="mx-1.5">
              •
            </span>
            © {currentYear} {branding.title}
          </span>
        </div>

        {/* Bottom-Right: Compact Mobile Status + Version */}
        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <span className="sm:hidden inline-flex items-center gap-1.5 text-[10.5px]">
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${
                isServerOnline ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>{isServerOnline ? 'Aktif' : 'Terbatas'}</span>
            <span aria-hidden="true">·</span>
          </span>
          <span className="font-medium">v1.0</span>
        </div>
      </footer>

      {/* Superadmin Quick Verification Modal (PIN Only) */}
      {isSuperadminModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="superadmin-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsSuperadminModalOpen(false);
            }
          }}
        >
          <div
            className={`relative w-full max-w-sm rounded-2xl border shadow-2xl overflow-hidden my-auto ${
              isDarkMode
                ? 'bg-slate-900 border-slate-800 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`px-5 py-3.5 border-b flex items-center justify-between ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" />
                <h2 id="superadmin-modal-title" className="text-sm font-bold">
                  {needsSuperadminSetup ? 'Setup Awal Superadmin' : 'Akses Superadmin'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsSuperadminModalOpen(false)}
                aria-label="Tutup modal Superadmin"
                className={`p-1 rounded-lg cursor-pointer transition-colors ${
                  isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSuperadminSubmit} className="p-5 space-y-3">
              <div className="relative">
                <Lock
                  className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none ${iconColorClass}`}
                />
                <input
                  ref={saPinInputRef}
                  type={showSaPin ? 'text' : 'password'}
                  value={saPin}
                  onChange={(e) => setSaPin(e.target.value)}
                  placeholder={needsSuperadminSetup ? 'Buat PIN Superadmin' : 'PIN Superadmin'}
                  autoComplete={needsSuperadminSetup ? 'new-password' : 'current-password'}
                  aria-label={needsSuperadminSetup ? 'Buat PIN Superadmin' : 'PIN Superadmin'}
                  className={`w-full h-11 rounded-full pl-11 pr-11 text-sm focus:outline-none transition-colors ${capsuleInputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowSaPin((prev) => !prev)}
                  aria-label={showSaPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className={`absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full cursor-pointer transition-colors ${
                    isDarkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {showSaPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {needsSuperadminSetup && (
                <div className="relative">
                  <Lock
                    className={`w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none ${iconColorClass}`}
                  />
                  <input
                    type={showSaPin ? 'text' : 'password'}
                    value={saConfirmPin}
                    onChange={(e) => setSaConfirmPin(e.target.value)}
                    placeholder="Ulangi PIN Superadmin"
                    autoComplete="new-password"
                    aria-label="Ulangi PIN Superadmin"
                    className={`w-full h-11 rounded-full pl-11 pr-4 text-sm focus:outline-none transition-colors ${capsuleInputClass}`}
                  />
                </div>
              )}

              {saErrorMessage && (
                <div
                  role="alert"
                  className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium border ${
                    isSaLockedError
                      ? isDarkMode
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                      : isDarkMode
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{saErrorMessage}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSaSubmitting}
                className="w-full h-11 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white force-text-white text-sm font-semibold shadow-md shadow-blue-600/20 cursor-pointer transition-all active:scale-[0.98]"
              >
                {isSaSubmitting
                  ? 'Memverifikasi...'
                  : needsSuperadminSetup
                  ? 'Simpan & Masuk'
                  : 'Masuk'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginView;

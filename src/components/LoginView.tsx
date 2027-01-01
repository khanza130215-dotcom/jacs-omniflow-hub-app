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
  ArrowRight,
  Loader2,
  RefreshCw,
  Clock,
  BarChart3,
  Code2,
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

const FEATURE_BADGES = [
  {
    label: 'Real-Time Cloud Sync',
    Icon: RefreshCw,
  },
  {
    label: 'Pemantauan FEFO',
    Icon: Clock,
  },
  {
    label: 'Kontrol Aging AR',
    Icon: BarChart3,
  },
] as const;

export const LoginView: React.FC<LoginViewProps> = ({
  isDarkMode,
  onToggleTheme,
  onLoginSuccess,
}) => {
  const [branding, setBranding] = useState(() => getLoginBranding());
  const [logoError, setLogoError] = useState(false);
  const [devLogoError, setDevLogoError] = useState(false);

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

  const displayCompanyName = branding.title?.trim() || 'PT CAKRAWALA HALILINTAR';
  const currentYear = new Date().getFullYear();

  const inputClass = isDarkMode
    ? 'bg-slate-950/80 border border-slate-700/80 text-slate-100 placeholder:text-slate-500 hover:border-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25'
    : 'bg-slate-50/70 border border-slate-200 text-slate-900 placeholder:text-slate-400 hover:border-slate-300 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15';

  const iconColorClass = isDarkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div
      className={`h-[100dvh] w-screen overflow-hidden grid grid-cols-1 lg:grid-cols-12 transition-colors duration-200 select-none ${
        isDarkMode ? 'bg-[#090d16] text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Left Showcase Panel (7 columns on desktop, hidden on mobile/tablet) */}
      <aside
        className={`force-dark-bg hidden lg:flex lg:col-span-7 relative flex-col justify-between p-10 xl:p-14 overflow-hidden ${
          isDarkMode
            ? 'bg-gradient-to-br from-[#070b14] via-[#0b1224] to-[#0f172a] border-r border-slate-800/80'
            : 'bg-gradient-to-br from-[#1d4ed8] via-[#1e40af] to-[#312e81]'
        }`}
      >
        {/* Subtle radial ambient glow */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full animate-warp-glow ${
            isDarkMode
              ? 'bg-[radial-gradient(circle,rgba(37,99,235,0.24)_0%,transparent_70%)]'
              : 'bg-[radial-gradient(circle,rgba(96,165,250,0.34)_0%,transparent_70%)]'
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-28 -right-24 w-[480px] h-[480px] rounded-full ${
            isDarkMode
              ? 'bg-[radial-gradient(circle,rgba(79,70,229,0.2)_0%,transparent_70%)]'
              : 'bg-[radial-gradient(circle,rgba(129,140,248,0.32)_0%,transparent_70%)]'
          }`}
        />

        {/* Thin geometric grid pattern with soft radial mask */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.07)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_38%,transparent_90%)]"
        />

        {/* Top: Company Identity */}
        <div className="relative z-10 flex items-center gap-3.5 min-w-0">
          {branding.logoUrl && !logoError ? (
            <div className="force-dark-bg w-11 h-11 rounded-xl border border-white/20 bg-[rgba(255,255,255,0.12)] flex items-center justify-center overflow-hidden p-1.5 shrink-0">
              <img
                src={branding.logoUrl}
                alt={displayCompanyName}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="force-dark-bg w-11 h-11 rounded-xl border border-white/20 bg-[rgba(255,255,255,0.12)] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-white force-text-white" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-wide text-white force-text-white truncate">
              {displayCompanyName}
            </p>
            <p className="text-xs text-blue-100/80 tracking-wide truncate">
              OmniFlow Hub
            </p>
          </div>
        </div>

        {/* Center: Hero Headline & 3 Feature Badges */}
        <div className="relative z-10 max-w-xl my-auto py-8 animate-fadeIn">
          <h1 className="text-4xl xl:text-[2.75rem] font-bold tracking-tight leading-[1.14] [text-wrap:balance]">
            <span className="text-white force-text-white">Kendali </span>
            <span className="text-[#a5f3fc] dark:text-[#22D3EE]">
              Distribusi &amp;{' '}
            </span>
            <span className="text-[#ddd6fe] dark:text-[#B497FF]">
              Operasional Terpadu
            </span>
          </h1>
          <p className="mt-4 text-sm xl:text-base leading-relaxed text-[#dbeafe]/90 max-w-lg">
            Arsitektur operasional digital berbasis cloud dengan sinkronisasi data real-time lintas divisi.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-2.5">
            {FEATURE_BADGES.map(({ label, Icon }) => (
              <div
                key={label}
                className="force-dark-bg force-text-white inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/15 bg-[rgba(255,255,255,0.10)] text-xs font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-[rgba(255,255,255,0.16)]"
              >
                <Icon className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                <span className="whitespace-nowrap">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom: Compact Developer Credit */}
        <div className="relative z-10 pt-5 border-t border-white/15 flex items-center gap-2.5 text-xs text-blue-100/80">
          {!devLogoError ? (
            <img
              src="/assets/logo-jacs-enterprise.png"
              alt="JacS Enterprise"
              onError={() => setDevLogoError(true)}
              className="w-5 h-5 rounded-md object-contain shrink-0 opacity-90"
            />
          ) : (
            <span className="force-dark-bg w-5 h-5 rounded-md bg-[rgba(255,255,255,0.12)] border border-white/15 flex items-center justify-center shrink-0">
              <Code2 className="w-3 h-3 text-blue-100" />
            </span>
          )}
          <span className="font-medium tracking-wide whitespace-nowrap">
            JacS Enterprise - 2026
          </span>
        </div>
      </aside>

      {/* Right Auth Panel (5 columns on desktop, full width on mobile/tablet) */}
      <main
        className={`lg:col-span-5 relative flex flex-col justify-between h-[100dvh] min-h-0 px-5 sm:px-8 lg:px-10 py-4 sm:py-5 overflow-hidden ${
          isDarkMode ? 'bg-[#0b1120]' : 'bg-slate-50'
        }`}
      >
        {/* Subtle ambient accent for mobile/tablet where left panel is hidden */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 lg:hidden ${
            isDarkMode
              ? 'bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.16),transparent_55%)]'
              : 'bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.08),transparent_55%)]'
          }`}
        />

        {/* Top Row: Mobile Brand + Theme Toggle */}
        <div className="relative z-10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex lg:hidden items-center gap-2.5 min-w-0">
            {branding.logoUrl && !logoError ? (
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center overflow-hidden p-1 shrink-0 ${
                  isDarkMode
                    ? 'bg-slate-900 border-slate-800'
                    : 'bg-white border-slate-200'
                }`}
              >
                <img
                  src={branding.logoUrl}
                  alt={displayCompanyName}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  isDarkMode
                    ? 'bg-blue-600/15 border-blue-500/30 text-blue-400'
                    : 'bg-blue-50 border-blue-200 text-blue-600'
                }`}
              >
                <Building2 className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <p
                className={`text-xs font-bold truncate ${
                  isDarkMode ? 'text-white' : 'text-slate-900'
                }`}
              >
                {displayCompanyName}
              </p>
              <p className="text-[11px] text-slate-500 truncate">OmniFlow Hub</p>
            </div>
          </div>

          <div className="hidden lg:block" />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDarkMode ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
            title={isDarkMode ? 'Mode Terang' : 'Mode Gelap'}
            className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all duration-150 cursor-pointer active:scale-95 shrink-0 ${
              isDarkMode
                ? 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-blue-500/60'
                : 'bg-white border-slate-200 text-slate-700 hover:text-slate-950 hover:border-blue-500 shadow-xs'
            }`}
          >
            {isDarkMode ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>
        </div>

        {/* Center: Borderless Login Form with 3 Stacked Neon Capsule Bars */}
        <div className="relative z-10 w-full max-w-[380px] mx-auto my-auto animate-fadeIn">
          <div className="mb-7 text-center">
            <h2 className="text-2xl sm:text-[1.85rem] font-bold tracking-tight leading-[1.15]">
              <span className={`block ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                Masuk
              </span>
              <span className="block">
                <span className={isDarkMode ? 'text-[#22D3EE]' : 'text-[#0891b2]'}>OmniFlow </span>
                <span className={isDarkMode ? 'text-[#B497FF]' : 'text-[#7c3aed]'}>Hub</span>
              </span>
            </h2>
            <p
              className={`mt-1.5 text-xs sm:text-sm ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Gunakan User ID dan PIN operasional Anda.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Bar 1: User ID (Solid Neon Blue Capsule) */}
            <div>
              <label htmlFor="login-userid" className="sr-only">
                User ID
              </label>
              <div
                className={`group flex items-center h-[54px] rounded-full border-2 px-5 gap-3 transition-all duration-200 focus-within:shadow-[0_0_20px_rgba(37,99,235,0.45)] ${
                  isDarkMode
                    ? 'bg-[#0d1528] border-blue-500 hover:border-blue-400 focus-within:border-blue-400'
                    : 'bg-white border-blue-600 hover:border-blue-500 focus-within:border-blue-600 shadow-[0_6px_18px_-8px_rgba(37,99,235,0.28)]'
                }`}
              >
                <User
                  className={`w-5 h-5 shrink-0 transition-colors ${
                    isDarkMode
                      ? 'text-blue-400 group-focus-within:text-blue-300'
                      : 'text-blue-600 group-focus-within:text-blue-700'
                  }`}
                />
                <input
                  id="login-userid"
                  ref={userIdInputRef}
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="User ID"
                  autoComplete="username"
                  autoFocus
                  className={`w-full h-full bg-transparent text-sm font-medium focus:outline-none ${
                    isDarkMode
                      ? 'text-white placeholder:text-slate-400'
                      : 'text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>
            </div>

            {/* Bar 2: PIN (Solid Neon Cyan/Indigo Capsule) */}
            <div>
              <label htmlFor="login-pin" className="sr-only">
                PIN
              </label>
              <div
                className={`group flex items-center h-[54px] rounded-full border-2 pl-5 pr-2.5 gap-3 transition-all duration-200 focus-within:shadow-[0_0_20px_rgba(6,182,212,0.45)] ${
                  isDarkMode
                    ? 'bg-[#0d1528] border-cyan-400 hover:border-cyan-300 focus-within:border-cyan-300'
                    : 'bg-white border-cyan-600 hover:border-cyan-500 focus-within:border-indigo-500 shadow-[0_6px_18px_-8px_rgba(6,182,212,0.28)]'
                }`}
              >
                <Lock
                  className={`w-5 h-5 shrink-0 transition-colors ${
                    isDarkMode
                      ? 'text-cyan-400 group-focus-within:text-cyan-300'
                      : 'text-cyan-600 group-focus-within:text-indigo-600'
                  }`}
                />
                <input
                  id="login-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="PIN"
                  autoComplete="current-password"
                  className={`w-full h-full bg-transparent text-sm font-medium tabular-nums focus:outline-none ${
                    isDarkMode
                      ? 'text-white placeholder:text-slate-400'
                      : 'text-slate-900 placeholder:text-slate-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    isDarkMode
                      ? 'text-cyan-300/80 hover:text-white hover:bg-cyan-500/20'
                      : 'text-slate-500 hover:text-cyan-700 hover:bg-cyan-50'
                  }`}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium border ${
                  isAccountLockedError
                    ? isDarkMode
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                    : isDarkMode
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-400'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Bar 3: Submit Button (Solid Neon Royal-Blue Capsule) */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="group w-full h-[54px] rounded-full bg-blue-600 hover:bg-blue-500 active:bg-blue-700 disabled:opacity-65 disabled:cursor-not-allowed text-white force-text-white font-bold text-sm tracking-wide shadow-[0_0_24px_rgba(37,99,235,0.55)] hover:shadow-[0_0_32px_rgba(59,130,246,0.72)] flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Memproses...</span>
                </>
              ) : (
                <>
                  <span>Masuk</span>
                  <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          {/* Compact Superadmin Quick Access */}
          <div className="mt-6 flex items-center justify-center gap-2.5">
            <span
              className={`text-xs ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Akses administrator:
            </span>
            <button
              type="button"
              onClick={openSuperadminModal}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 active:scale-95 ${
                isDarkMode
                  ? 'border-slate-700/80 text-slate-300 hover:text-white hover:border-blue-500/70 hover:bg-blue-500/10'
                  : 'border-slate-300 text-slate-700 hover:text-blue-700 hover:border-blue-300 hover:bg-blue-50'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span>Superadmin</span>
            </button>
          </div>
        </div>

        {/* Clean Single-Row Footer Status */}
        <footer
          className={`relative z-10 shrink-0 flex items-center justify-center gap-1.5 text-[11px] tabular-nums text-center ${
            isDarkMode ? 'text-slate-500' : 'text-slate-500'
          }`}
        >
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
            © {currentYear} {displayCompanyName} v1.0
          </span>
        </footer>
      </main>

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
                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${iconColorClass}`}
                />
                <input
                  ref={saPinInputRef}
                  type={showSaPin ? 'text' : 'password'}
                  value={saPin}
                  onChange={(e) => setSaPin(e.target.value)}
                  placeholder={needsSuperadminSetup ? 'Buat PIN Superadmin' : 'PIN Superadmin'}
                  autoComplete={needsSuperadminSetup ? 'new-password' : 'current-password'}
                  aria-label={needsSuperadminSetup ? 'Buat PIN Superadmin' : 'PIN Superadmin'}
                  className={`w-full h-11 rounded-xl pl-10 pr-11 text-sm focus:outline-none transition-all duration-150 tabular-nums ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowSaPin((prev) => !prev)}
                  aria-label={showSaPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg cursor-pointer transition-colors ${
                    isDarkMode
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {showSaPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {needsSuperadminSetup && (
                <div className="relative">
                  <Lock
                    className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${iconColorClass}`}
                  />
                  <input
                    type={showSaPin ? 'text' : 'password'}
                    value={saConfirmPin}
                    onChange={(e) => setSaConfirmPin(e.target.value)}
                    placeholder="Ulangi PIN Superadmin"
                    autoComplete="new-password"
                    aria-label="Ulangi PIN Superadmin"
                    className={`w-full h-11 rounded-xl pl-10 pr-4 text-sm focus:outline-none transition-all duration-150 tabular-nums ${inputClass}`}
                  />
                </div>
              )}

              {saErrorMessage && (
                <div
                  role="alert"
                  className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium border ${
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
                className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-65 text-white force-text-white text-sm font-semibold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer transition-all duration-150 active:scale-[0.985]"
              >
                {isSaSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Memverifikasi...</span>
                  </>
                ) : needsSuperadminSetup ? (
                  'Simpan & Masuk'
                ) : (
                  'Masuk'
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginView;

import React, { useState, useEffect } from 'react';
import { ActiveMenu, ProductMasterItem } from '../types';
import { useLanguage } from '../utils/i18n';
import { UserRole, getRoleMeta } from '../utils/rbac';
import { getProfileInitials } from '../utils/profileAvatar';
import {
  Sun,
  Moon,
  Clock,
  PanelLeftClose,
  PanelLeft,
  Droplets,
  LogOut,
} from 'lucide-react';

interface HeaderProps {
  activeMenu: ActiveMenu;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onOpenOrderModal?: () => void;
  onOpenCodeModal?: () => void;
  onOpenAboutModal?: () => void;
  onRefresh?: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onSelectMenu?: (menu: ActiveMenu) => void;
  allowMultiDrop?: boolean;
  onToggleMultiDrop?: () => void;
  onOpenSettlement?: () => void;
  currentRole?: UserRole;
  loggedInUserId?: string;
  onLogout?: () => void;
  onOpenProfile?: () => void;
  profileName?: string;
  profileAvatarUrl?: string | null;
  onOpenRoleModal?: () => void;
  onExitToNormalMode?: () => void;
  products?: ProductMasterItem[];
}

export const Header: React.FC<HeaderProps> = ({
  isDarkMode,
  onToggleTheme,
  isSidebarCollapsed = false,
  onToggleSidebar,
  currentRole = 'CASHIER',
  loggedInUserId,
  onLogout,
  onOpenProfile,
  profileName,
  profileAvatarUrl = null,
  products = [],
}) => {
  const roleMeta = getRoleMeta(currentRole);
  const displayProfileName =
    (profileName && profileName.trim()) || loggedInUserId || roleMeta.shortLabel;
  const userInitials = getProfileInitials(displayProfileName);
  const { language, setLanguage, t } = useLanguage();
  const [currentTime, setCurrentTime] = useState<string>('');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Real-time network + server health status indicator
  useEffect(() => {
    let disposed = false;

    const checkHealth = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!disposed) setIsOnline(false);
        return;
      }
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!disposed) setIsOnline(res.ok);
      } catch {
        if (!disposed) setIsOnline(false);
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      void checkHealth();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void checkHealth();
    const interval = window.setInterval(() => {
      void checkHealth();
    }, 30000);

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      // Format jam sesuai zona waktu depo Makassar WITA (UTC+8 / Asia/Makassar) format HH:mm WITA
      const timeStr = now.toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Makassar',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      setCurrentTime(timeStr.replace('.', ':') + ' WITA');
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header
      id="jacs-header"
      className="h-14 px-3 sm:px-4 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl flex items-center justify-between gap-2 min-w-0 overflow-hidden sticky top-0 z-30 shrink-0 [body.light-theme_&]:bg-white/95 [body.light-theme_&]:border-slate-200 shadow-sm"
    >
      {/* KIRI: TOGGLE SIDEBAR + LOGO RAIL + JUDUL TUNGGAL PROPORSI / TIDAK BERTUMPUK */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {onToggleSidebar && (
          <button
            id="btn-toggle-sidebar"
            onClick={onToggleSidebar}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white bg-slate-900/90 border-[1.5px] border-slate-700/80 hover:border-cyan-400 hover:ring-1 hover:ring-cyan-400/50 hover:shadow-[0_0_15px_rgba(6,182,212,0.45)] [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:border-cyan-500 [body.light-theme_&]:hover:bg-slate-200 transition-all cursor-pointer shrink-0"
            title={
              isSidebarCollapsed
                ? t('sidebar_expand_title', 'Perluas Sidebar Navigasi')
                : t('sidebar_collapse_title', 'Ciutkan Sidebar ke Rail Mode')
            }
          >
            {isSidebarCollapsed ? (
              <PanelLeft className="w-4 h-4 text-cyan-400" />
            ) : (
              <PanelLeftClose className="w-4 h-4 text-slate-400 hover:text-white" />
            )}
          </button>
        )}

        {/* Brand Logo icon if collapsed */}
        {isSidebarCollapsed && (
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500/25 to-sky-600/30 border border-cyan-400 flex items-center justify-center text-cyan-400 shadow-[0_0_14px_rgba(6,182,212,0.45)]">
              <Droplets className="w-4 h-4" strokeWidth={2} />
            </div>
          </div>
        )}

        {/* Judul White-Label & Subjudul Pusat Operasional */}
        <div className="flex flex-col min-w-0">
          <h2 className="text-[11px] sm:text-xs md:text-sm font-black text-white [body.light-theme_&]:text-slate-900 tracking-tight leading-tight truncate">
            {(() => {
              try {
                const saved = localStorage.getItem('jacs_depo_profile');
                if (saved) {
                  const p = JSON.parse(saved);
                  if (p?.name) return p.name;
                }
              } catch {}
              return 'PT CAKRAWALA HALILINTAR';
            })()}
          </h2>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[9.5px] text-cyan-400 [body.light-theme_&]:text-cyan-700 font-bold uppercase tracking-wider truncate">
              {t('header_ops_subtitle', 'Pusat Operasional & Distribusi')}
            </span>
            <span
              className="text-[9.5px] text-slate-600 [body.light-theme_&]:text-slate-400 shrink-0 hidden sm:inline"
              aria-hidden="true"
            >
              •
            </span>
            <span
              id="header-connection-status"
              className={`inline-flex items-center gap-1 text-[9.5px] font-bold tracking-tight shrink-0 ${
                isOnline
                  ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700'
                  : 'text-rose-400 [body.light-theme_&]:text-rose-700'
              }`}
              title={isOnline ? 'Koneksi jaringan & server aktif' : 'Koneksi jaringan atau server terputus'}
            >
              <span className="relative flex h-1.5 w-1.5 shrink-0">
                {isOnline && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                    isOnline ? 'bg-emerald-500' : 'bg-rose-500'
                  }`}
                />
              </span>
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* KANAN: JAM WITA, SWITCH TEMA, TOGGLE BAHASA, CHIP PROFIL, DAN KELUAR */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Simulation Mode Active Status Banner if simulation active */}
        {(localStorage.getItem('omni_data_mode') === 'SIMULATION' || (products && products.length > 0)) && (
          <div
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-[10px] font-mono font-bold text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-800 shadow-[0_0_12px_rgba(245,158,11,0.35)] animate-pulse shrink-0"
            title={t(
              'header_sim_tooltip',
              'Aplikasi sedang dalam Mode Simulasi / Data Dummy. Kembalikan ke Mode Riil Kosong di Super Admin sebelum serah terima.'
            )}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>{t('header_sim_mode', 'MODE: SIMULASI / DUMMY')}</span>
          </div>
        )}

        {/* 1. Jam Ringkas Digital ("00:48 WITA") — sembunyi di mobile/tablet agar subjudul & status Online tidak terpotong */}
        <div
          id="header-clock"
          className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/90 border border-slate-700/80 text-[10.5px] font-mono font-semibold text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 shadow-xs shrink-0"
          title={t('header_clock_tooltip', 'Waktu Depo Makassar (WITA)')}
        >
          <Clock className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-blue-600" />
          <span>{currentTime || '08:00 WITA'}</span>
        </div>

        {/* 2. Toggle Tema (Dark/Light) */}
        <button
          id="btn-toggle-theme"
          onClick={onToggleTheme}
          className="p-1.5 rounded-lg [body.light-theme_&]:rounded-full text-slate-300 hover:text-white bg-slate-900 border border-slate-700/80 hover:border-amber-400 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-blue-400 [body.light-theme_&]:hover:bg-slate-50 [body.light-theme_&]:text-slate-800 transition-all cursor-pointer shrink-0 shadow-xs"
          title={isDarkMode ? t('header_toggle_light', 'Mode Terang') : t('header_toggle_dark', 'Mode Gelap')}
        >
          {isDarkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-600" />}
        </button>

        {/* 3. Toggle Bahasa [ID | EN] */}
        <div
          id="btn-header-language-toggle"
          className="flex items-center p-0.5 rounded-lg [body.light-theme_&]:rounded-full bg-slate-900 border border-slate-700/80 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 shadow-xs shrink-0 gap-0.5"
          title={t('header_lang_tooltip', 'Ganti Bahasa / Switch Language')}
        >
          <button
            type="button"
            onClick={() => setLanguage('id')}
            className={`px-2 py-0.5 rounded-md [body.light-theme_&]:rounded-full text-[10px] font-black transition-all cursor-pointer flex items-center gap-1 ${
              language === 'id'
                ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_rgba(6,182,212,0.45)] [body.light-theme_&]:bg-blue-600 [body.light-theme_&]:text-white [body.light-theme_&]:shadow-sm light-pill-blue'
                : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-slate-200/70'
            }`}
          >
            <span>🇮🇩</span>
            <span className="font-mono">ID</span>
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-2 py-0.5 rounded-md [body.light-theme_&]:rounded-full text-[10px] font-black transition-all cursor-pointer flex items-center gap-1 ${
              language === 'en'
                ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_rgba(6,182,212,0.45)] [body.light-theme_&]:bg-blue-600 [body.light-theme_&]:text-white [body.light-theme_&]:shadow-sm light-pill-blue'
                : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-slate-200/70'
            }`}
          >
            <span>🇬🇧</span>
            <span className="font-mono">EN</span>
          </button>
        </div>

        {/* 4. Chip Profil Pengguna Otomatis (sebelah kiri tombol Keluar — hanya Foto & Nama) */}
        {onOpenProfile && (
          <button
            id="btn-header-profile"
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-1.5 pl-1 pr-2 sm:pr-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/60 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:bg-slate-50 [body.light-theme_&]:hover:border-blue-500 shadow-xs transition-all cursor-pointer shrink-0 active:scale-[0.98]"
            title={`Profil Saya (${displayProfileName})`}
          >
            {profileAvatarUrl ? (
              <img
                src={profileAvatarUrl}
                alt={displayProfileName}
                className="w-6 h-6 rounded-full object-cover border border-cyan-400/70 [body.light-theme_&]:border-blue-500 shrink-0"
              />
            ) : (
              <span className="w-6 h-6 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 text-white force-text-white font-black text-[9.5px] font-mono tracking-wider flex items-center justify-center shrink-0">
                {userInitials}
              </span>
            )}
            <span className="hidden sm:inline text-[11px] font-bold text-white [body.light-theme_&]:text-slate-900 truncate max-w-[100px] md:max-w-[130px] lg:max-w-[160px]">
              {displayProfileName}
            </span>
          </button>
        )}

        {/* 5. Tombol Keluar (Logout) */}
        {onLogout && (
          <button
            id="btn-header-logout"
            type="button"
            onClick={onLogout}
            className="p-1.5 px-2.5 [body.light-theme_&]:px-3 rounded-lg [body.light-theme_&]:rounded-full text-slate-300 hover:text-rose-300 bg-slate-900 border border-slate-700/80 hover:border-rose-500/60 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-rose-50 [body.light-theme_&]:hover:text-rose-700 [body.light-theme_&]:hover:border-rose-300 transition-all cursor-pointer shrink-0 shadow-xs flex items-center gap-1.5 text-[11px] font-bold"
            title={loggedInUserId ? `Keluar (${loggedInUserId})` : 'Keluar ke Halaman Login'}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t('header_logout', 'Keluar')}</span>
          </button>
        )}
      </div>
    </header>
  );
};

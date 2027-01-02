import React, { useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Settings,
  Building2,
  Palette,
  Printer,
  Bell,
  Save,
  CheckCircle2,
  Globe,
  Volume2,
  Smartphone,
  Upload,
  Trash2,
  RefreshCw,
  QrCode,
  AlertTriangle,
  Image as ImageIcon,
  ShieldCheck,
  MonitorPlay,
  Play,
  Wrench,
  Sparkles,
} from 'lucide-react';
import {
  getDepoProfile,
  saveDepoProfile,
  getCompanyLogoUrl,
  DepoBusinessProfile,
  DEFAULT_DELIVERY_ZONES,
} from '../utils/depoProfile';
import { useLanguage, Language } from '../utils/i18n';
import { UserRole } from '../utils/rbac';
import { AccountPinManagementPanel } from './AccountPinManagementPanel';
import {
  SystemMaintenancePanel,
  AiMaintenancePanel,
} from './admin/SuperAdminMaintenancePanels';
import {
  SCREENSAVER_TIMEOUT_OPTIONS,
  ScreensaverTimeoutOption,
  readScreensaverTimeoutOption,
  saveScreensaverTimeoutOption,
} from '../hooks/useIdleTimer';

export interface SettingsViewProps {
  logoUrl?: string;
  onUpdateLogoUrl?: (url: string) => void;
  isDarkMode?: boolean;
  onChangeTheme?: (mode: 'dark' | 'light') => void;
  authToken?: string;
  currentRole?: UserRole;
  loggedInUserId?: string;
  initialTab?: 'general' | 'maintenance' | 'ai-maintenance' | 'accounts-pin';
  screensaverTimeout?: ScreensaverTimeoutOption;
  onChangeScreensaverTimeout?: (option: ScreensaverTimeoutOption) => void;
  onTestScreensaver?: () => void;
}

const PRIVILEGED_ACCOUNT_MANAGER_ROLES: ReadonlySet<UserRole> = new Set([
  'MANAGER',
  'OWNER',
  'SUPER_ADMIN',
  'DEVELOPER',
]);

const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function isValidImageFile(file: File): boolean {
  if (ALLOWED_IMAGE_MIME_TYPES.includes(file.type.toLowerCase())) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar QR.'));
    img.src = src;
  });
}

async function decodeQrFromImageDataUrl(dataUrl: string): Promise<string | null> {
  const img = await loadImageElement(dataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) return null;

  const tryDecodeAtMaxDim = (maxDim: number): string | null => {
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    // White backdrop ensures transparent QR PNGs remain high-contrast
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
    return decoded?.data ? decoded.data.trim() : null;
  };

  return tryDecodeAtMaxDim(900) || tryDecodeAtMaxDim(1600);
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  logoUrl,
  onUpdateLogoUrl,
  isDarkMode,
  onChangeTheme,
  authToken,
  currentRole,
  loggedInUserId,
  initialTab = 'general',
  screensaverTimeout,
  onChangeScreensaverTimeout,
  onTestScreensaver,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const isSuperAdmin = currentRole === 'SUPER_ADMIN' || currentRole === 'DEVELOPER';
  const canManageAccounts = Boolean(
    authToken && currentRole && PRIVILEGED_ACCOUNT_MANAGER_ROLES.has(currentRole)
  );
  const [activeTab, setActiveTab] = useState<
    'general' | 'maintenance' | 'ai-maintenance' | 'accounts-pin'
  >(() => {
    if (isSuperAdmin) {
      if (initialTab === 'accounts-pin' && canManageAccounts) return 'accounts-pin';
      if (initialTab === 'ai-maintenance') return 'ai-maintenance';
      return 'maintenance';
    }
    if (initialTab === 'accounts-pin' && canManageAccounts) return 'accounts-pin';
    return 'general';
  });
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'warning' } | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const qrisInputRef = useRef<HTMLInputElement | null>(null);
  const [logoImgError, setLogoImgError] = useState(false);
  const [isDecodingQris, setIsDecodingQris] = useState(false);

  React.useEffect(() => {
    if (!canManageAccounts && activeTab === 'accounts-pin') {
      setActiveTab(isSuperAdmin ? 'maintenance' : 'general');
      return;
    }
    if (isSuperAdmin && activeTab === 'general') {
      setActiveTab('maintenance');
      return;
    }
    if (!isSuperAdmin && (activeTab === 'maintenance' || activeTab === 'ai-maintenance')) {
      setActiveTab('general');
    }
  }, [canManageAccounts, isSuperAdmin, activeTab]);

  React.useEffect(() => {
    if (initialTab === 'accounts-pin' && canManageAccounts) {
      setActiveTab('accounts-pin');
    } else if (isSuperAdmin && (initialTab === 'maintenance' || initialTab === 'ai-maintenance')) {
      setActiveTab(initialTab);
    } else if (isSuperAdmin) {
      setActiveTab('maintenance');
    }
  }, [initialTab, canManageAccounts, isSuperAdmin]);

  const showToast = (message: string, type: 'success' | 'warning' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Company Profile state
  const [profile, setProfile] = useState<DepoBusinessProfile>(() => getDepoProfile());
  const [deliveryZonesText, setDeliveryZonesText] = useState<string>(() =>
    (getDepoProfile().deliveryZones || DEFAULT_DELIVERY_ZONES).join(', ')
  );

  const activeLogoUrl = logoUrl !== undefined ? logoUrl : (profile.logoUrl ?? getCompanyLogoUrl());

  // App preferences state
  const [settingsState, setSettingsState] = useState(() => {
    try {
      const savedTheme =
        isDarkMode !== undefined
          ? isDarkMode
            ? 'dark'
            : 'light'
          : localStorage.getItem('jacs_theme') === 'light'
          ? 'light'
          : 'dark';
      return {
        theme: savedTheme,
        language,
        timezone: localStorage.getItem('jacs_timezone') || 'WITA',
        thermalWidth: localStorage.getItem('jacs_thermal_width') || '58mm',
        printerType: localStorage.getItem('jacs_printer_type') || 'bluetooth',
        autoPrint: localStorage.getItem('jacs_auto_print') === 'true',
        waNotification: localStorage.getItem('jacs_wa_notif') !== 'false',
        scannerBeep: localStorage.getItem('jacs_scanner_beep') !== 'false',
        screensaverTimeout: screensaverTimeout ?? readScreensaverTimeoutOption(),
      };
    } catch {
      return {
        theme: isDarkMode === false ? 'light' : 'dark',
        language,
        timezone: 'WITA',
        thermalWidth: '58mm',
        printerType: 'bluetooth',
        autoPrint: false,
        waNotification: true,
        scannerBeep: true,
        screensaverTimeout: screensaverTimeout ?? ('120000' as ScreensaverTimeoutOption),
      };
    }
  });

  // Two-way sync when Header Sun/Moon or ID/EN buttons are clicked
  React.useEffect(() => {
    if (isDarkMode !== undefined) {
      const externalTheme = isDarkMode ? 'dark' : 'light';
      setSettingsState((prev) => (prev.theme === externalTheme ? prev : { ...prev, theme: externalTheme }));
    }
  }, [isDarkMode]);

  React.useEffect(() => {
    setSettingsState((prev) => (prev.language === language ? prev : { ...prev, language }));
  }, [language]);

  const applyThemeImmediate = (mode: 'dark' | 'light') => {
    setSettingsState((prev) => ({ ...prev, theme: mode }));
    if (onChangeTheme) {
      onChangeTheme(mode);
    } else {
      try {
        localStorage.setItem('jacs_theme', mode);
        if (mode === 'light') {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
          document.documentElement.setAttribute('data-theme', 'light');
          document.body.classList.add('light-theme');
        } else {
          document.documentElement.classList.add('dark');
          document.documentElement.classList.remove('light');
          document.documentElement.setAttribute('data-theme', 'dark');
          document.body.classList.remove('light-theme');
        }
      } catch {
        // ignore
      }
    }
  };

  const applyLanguageImmediate = (nextLang: Language) => {
    setSettingsState((prev) => ({ ...prev, language: nextLang }));
    setLanguage(nextLang);
  };

  React.useEffect(() => {
    if (screensaverTimeout !== undefined) {
      setSettingsState((prev) =>
        prev.screensaverTimeout === screensaverTimeout
          ? prev
          : { ...prev, screensaverTimeout }
      );
    }
  }, [screensaverTimeout]);

  const applyScreensaverTimeoutImmediate = (nextOption: ScreensaverTimeoutOption) => {
    setSettingsState((prev) => ({ ...prev, screensaverTimeout: nextOption }));
    saveScreensaverTimeoutOption(nextOption);
    onChangeScreensaverTimeout?.(nextOption);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isValidImageFile(file)) {
      showToast('Format logo harus PNG, JPG, atau WebP.', 'warning');
      return;
    }
    if (file.size > MAX_LOGO_SIZE_BYTES) {
      showToast('Ukuran file logo maksimal 2 MB.', 'warning');
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const updatedProfile: DepoBusinessProfile = {
        ...profile,
        logoUrl: dataUrl,
      };
      setLogoImgError(false);
      setProfile(updatedProfile);
      saveDepoProfile(updatedProfile);
      onUpdateLogoUrl?.(dataUrl);
      showToast(t('settings_toast_logo_saved', '✓ Logo perusahaan berhasil diunggah & diterapkan.'));
    } catch {
      showToast('Gagal memproses file logo perusahaan.', 'warning');
    }
  };

  const handleRemoveLogo = () => {
    const updatedProfile: DepoBusinessProfile = {
      ...profile,
      logoUrl: '',
    };
    setLogoImgError(false);
    setProfile(updatedProfile);
    saveDepoProfile(updatedProfile);
    onUpdateLogoUrl?.('');
    showToast(t('settings_toast_logo_removed', 'Logo perusahaan dihapus.'));
  };

  const handleQrisImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isValidImageFile(file)) {
      showToast('Format gambar QRIS harus PNG, JPG, atau WebP.', 'warning');
      return;
    }

    setIsDecodingQris(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const decoded = await decodeQrFromImageDataUrl(dataUrl);
      if (!decoded) {
        showToast('Gambar tidak terbaca sebagai QR Code yang valid. Pastikan gambar QRIS tajam & utuh.', 'warning');
        return;
      }

      const updatedProfile: DepoBusinessProfile = {
        ...profile,
        staticQrisString: decoded,
        staticQrisPreviewUrl: dataUrl,
      };
      setProfile(updatedProfile);
      saveDepoProfile(updatedProfile);

      if (decoded.startsWith('000201')) {
        showToast(t('settings_toast_qris_ok', '✓ Gambar QRIS berhasil didecode ke string EMVCo!'));
      } else {
        showToast('QR terbaca ke kolom payload, pastikan merupakan QRIS EMVCo yang valid.', 'warning');
      }
    } catch {
      showToast('Gambar tidak terbaca sebagai QR Code yang valid.', 'warning');
    } finally {
      setIsDecodingQris(false);
    }
  };

  const handleClearQrisPreview = () => {
    const updatedProfile: DepoBusinessProfile = {
      ...profile,
      staticQrisPreviewUrl: '',
    };
    setProfile(updatedProfile);
    saveDepoProfile(updatedProfile);
  };

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedZones = deliveryZonesText
      .split(',')
      .map((z) => z.trim())
      .filter(Boolean);
    const updatedProfile: DepoBusinessProfile = {
      ...profile,
      logoUrl: activeLogoUrl,
      staticQrisString: (profile.staticQrisString || '').trim(),
      deliveryZones: parsedZones.length > 0 ? parsedZones : DEFAULT_DELIVERY_ZONES,
    };
    setProfile(updatedProfile);
    saveDepoProfile(updatedProfile);
    try {
      localStorage.setItem('jacs_timezone', settingsState.timezone);
    } catch {
      // ignore
    }
    showToast(t('settings_toast_company_saved', '✓ Profil Perusahaan & Cabang Berhasil Disimpan!'));
  };

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    const themeMode: 'dark' | 'light' = settingsState.theme === 'light' ? 'light' : 'dark';
    const langMode: Language = settingsState.language === 'en' ? 'en' : 'id';
    try {
      localStorage.setItem('jacs_theme', themeMode);
      localStorage.setItem('jacs_language', langMode);
      localStorage.setItem('jacs_lang', langMode);
      localStorage.setItem('jacs_timezone', settingsState.timezone);
      localStorage.setItem('jacs_thermal_width', settingsState.thermalWidth);
      localStorage.setItem('jacs_printer_type', settingsState.printerType);
      localStorage.setItem('jacs_auto_print', settingsState.autoPrint ? 'true' : 'false');
      localStorage.setItem('jacs_wa_notif', settingsState.waNotification ? 'true' : 'false');
      localStorage.setItem('jacs_scanner_beep', settingsState.scannerBeep ? 'true' : 'false');
      saveScreensaverTimeoutOption(settingsState.screensaverTimeout);
    } catch {
      // ignore
    }
    applyThemeImmediate(themeMode);
    setLanguage(langMode);
    onChangeScreensaverTimeout?.(settingsState.screensaverTimeout);
    showToast(t('settings_toast_prefs_saved', '✓ Preferensi Aplikasi Berhasil Disimpan!'));
  };

  const blueCheckboxClass =
    'w-4 h-4 rounded accent-blue-600 text-blue-600 border-slate-600 focus:ring-2 focus:ring-blue-500 cursor-pointer shrink-0';

  const isZeroScrollTab =
    activeTab === 'maintenance' || activeTab === 'ai-maintenance';

  return (
    <div
      className={`h-full min-h-0 flex flex-col gap-2.5 select-none p-2 sm:p-2.5 ${
        isZeroScrollTab ? 'overflow-hidden max-w-7xl' : 'overflow-y-auto max-w-6xl custom-scrollbar'
      } mx-auto w-full text-slate-100 [body.light-theme_&]:text-slate-800`}
    >
      {/* Toast Alert */}
      {toast && (
        <div
          className={`fixed top-16 right-6 z-50 px-4 py-2.5 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 text-white force-text-white ${
            toast.type === 'warning'
              ? 'bg-amber-600 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.45)]'
              : 'bg-gradient-to-r from-cyan-600 to-blue-700 border-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.5)]'
          }`}
        >
          {toast.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-100 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-cyan-200 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="rounded-2xl bg-slate-900/90 border border-cyan-500/30 px-3.5 py-2.5 backdrop-blur-xl shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-600 to-blue-600 text-white force-text-white flex items-center justify-center font-black shadow-[0_0_12px_rgba(6,182,212,0.4)] shrink-0">
            {isSuperAdmin ? (
              <Wrench className="w-4 h-4" />
            ) : (
              <Settings className="w-4 h-4 animate-spin-slow" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900 tracking-wide truncate">
              {isSuperAdmin
                ? 'Panel Maintenance & Developer'
                : t('settings_page_title', 'Pengaturan Aplikasi Standar')}
            </h1>
            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
              {isSuperAdmin
                ? 'Diagnostik sistem, koneksi Supabase/API, AI Maintenance, utilitas data, dan manajemen akun & PIN.'
                : t(
                    'settings_page_subtitle',
                    'Konfigurasi profil perusahaan, logo & QRIS merchant, preferensi cetak thermal, tema, dan notifikasi.'
                  )}
            </p>
          </div>
        </div>

        {(isSuperAdmin || canManageAccounts) && (
          <div className="flex flex-wrap items-center gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-800 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200 shrink-0">
            {isSuperAdmin ? (
              <>
                <button
                  id="tab-settings-maintenance"
                  type="button"
                  onClick={() => setActiveTab('maintenance')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'maintenance'
                      ? 'pillow force-text-white shadow-sm'
                      : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Maintenance Sistem</span>
                </button>
                <button
                  id="tab-settings-ai-maintenance"
                  type="button"
                  onClick={() => setActiveTab('ai-maintenance')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'ai-maintenance'
                      ? 'pillow force-text-white shadow-sm'
                      : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Maintenance</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('general')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'general'
                    ? 'bg-blue-600 text-white force-text-white shadow-sm'
                    : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Pengaturan Umum</span>
              </button>
            )}

            {canManageAccounts && (
              <button
                id="tab-settings-accounts-pin"
                type="button"
                onClick={() => setActiveTab('accounts-pin')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'accounts-pin'
                    ? isSuperAdmin
                      ? 'pillow force-text-white shadow-sm'
                      : 'bg-blue-600 text-white force-text-white shadow-sm'
                    : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Manajemen Akun & PIN</span>
              </button>
            )}
          </div>
        )}
      </div>

      {activeTab === 'maintenance' && isSuperAdmin ? (
        <div key="maintenance" className="tab-content-enter flex-1 min-h-0 flex flex-col overflow-hidden">
          <SystemMaintenancePanel onShowToast={showToast} />
        </div>
      ) : activeTab === 'ai-maintenance' && isSuperAdmin ? (
        <div key="ai-maintenance" className="tab-content-enter flex-1 min-h-0 flex flex-col overflow-hidden">
          <AiMaintenancePanel onShowToast={showToast} />
        </div>
      ) : activeTab === 'accounts-pin' && canManageAccounts && authToken ? (
        <div key="accounts-pin" className="tab-content-enter">
          <AccountPinManagementPanel
            authToken={authToken}
            loggedInUserId={loggedInUserId}
            onShowToast={showToast}
          />
        </div>
      ) : !isSuperAdmin ? (
      /* 2x2 Compact Grid (hanya untuk Admin / Manager / Owner) */
      <div key="general" className="tab-content-enter grid grid-cols-1 lg:grid-cols-2 gap-3 pb-2 items-stretch">
        {/* Card 1: Profil Perusahaan & Cabang */}
        <div className="glass-panel p-3.5 rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-col gap-2.5 shadow-md">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200 shrink-0">
            <Building2 className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
              {t('settings_card_company', 'Profil Perusahaan & Cabang')}
            </h3>
          </div>

          <form onSubmit={handleSaveCompany} className="flex-1 flex flex-col justify-between gap-2 text-xs">
            <div className="space-y-2">
              {/* Upload Logo Perusahaan */}
              <div className="flex items-center justify-between gap-2.5 p-2 rounded-xl bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-lg border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 flex items-center justify-center overflow-hidden shrink-0">
                    {activeLogoUrl && !logoImgError ? (
                      <img
                        src={activeLogoUrl}
                        alt={t('settings_logo_title', 'Logo Perusahaan')}
                        onError={() => setLogoImgError(true)}
                        className="w-full h-full object-contain p-0.5"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-200 [body.light-theme_&]:text-slate-800 truncate">
                      {t('settings_logo_title', 'Logo Perusahaan')}
                    </div>
                    <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
                      {t('settings_logo_hint', 'PNG / JPG / WebP (maks 2 MB) • Tampil di sidebar & nota')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-300 [body.light-theme_&]:text-cyan-700 [body.light-theme_&]:bg-cyan-50 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{t('settings_btn_change', 'Ganti')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!activeLogoUrl}
                    onClick={handleRemoveLogo}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-40 disabled:cursor-not-allowed border border-rose-500/40 text-rose-300 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:bg-rose-50 font-bold text-[11px] flex items-center gap-1 cursor-pointer transition"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t('settings_btn_remove', 'Hapus')}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-0.5 sm:col-span-2">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_company_name', 'Nama PT / Badan Usaha:')}
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-0.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_company_phone', 'Nomor Kontak / WhatsApp:')}
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-cyan-300 font-mono [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-0.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_timezone', 'Zona Waktu Operasional:')}
                  </label>
                  <select
                    value={settingsState.timezone}
                    onChange={(e) => setSettingsState({ ...settingsState, timezone: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    <option value="WITA">WITA (Waktu Indonesia Tengah)</option>
                    <option value="WIB">WIB (Waktu Indonesia Barat)</option>
                    <option value="WIT">WIT (Waktu Indonesia Timur)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_company_address', 'Alamat Lengkap Kantor & Gudang:')}
                  </label>
                  <input
                    type="text"
                    required
                    value={profile.address}
                    onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-0.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_delivery_zones', 'Zona / Rayon Distribusi (koma):')}
                  </label>
                  <input
                    type="text"
                    value={deliveryZonesText}
                    onChange={(e) => setDeliveryZonesText(e.target.value)}
                    placeholder="Zona Pusat / Kota, Rayon Utara, Rayon Selatan"
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>
              </div>

              {/* String QRIS Statis + Upload Gambar QRIS */}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
                    <span>{t('settings_qris_label', 'String QRIS Statis Merchant (EMVCo):')}</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={qrisInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={handleQrisImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isDecodingQris}
                      onClick={() => qrisInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-50 border border-emerald-500/40 text-emerald-300 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:bg-emerald-50 font-bold text-[10.5px] flex items-center gap-1 cursor-pointer transition"
                    >
                      <Upload className="w-3 h-3" />
                      <span>
                        {isDecodingQris
                          ? t('settings_qris_reading', 'Membaca QR...')
                          : t('settings_qris_upload', 'Upload Gambar QRIS (PNG/JPG)')}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  {profile.staticQrisPreviewUrl && (
                    <div className="relative shrink-0 group">
                      <img
                        src={profile.staticQrisPreviewUrl}
                        alt="QRIS"
                        className="w-11 h-11 rounded-lg border border-emerald-500/40 bg-white p-0.5 object-contain"
                      />
                      <button
                        type="button"
                        onClick={handleClearQrisPreview}
                        title={t('settings_btn_remove', 'Hapus')}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white force-text-white text-[9px] font-black flex items-center justify-center shadow cursor-pointer opacity-90 hover:opacity-100"
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <textarea
                    rows={2}
                    value={profile.staticQrisString || ''}
                    onChange={(e) => setProfile({ ...profile, staticQrisString: e.target.value })}
                    placeholder={t(
                      'settings_qris_placeholder',
                      'Tempel raw payload QRIS statis merchant (000201010211...) atau unggah gambar QRIS di atas'
                    )}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-cyan-300 font-mono text-[10.5px] [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white force-text-white font-black text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('settings_btn_save_company', 'Simpan Profil')}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 2: Tema & Bahasa */}
        <div className="glass-panel p-3.5 rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-col gap-2.5 shadow-md">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200 shrink-0">
            <Palette className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
              {t('settings_card_theme_lang', 'Tema & Bahasa Tampilan')}
            </h3>
          </div>

          <form onSubmit={handleSavePreferences} className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
            <div className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                  {t('settings_theme_mode', 'Mode Tema Tampilan:')}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => applyThemeImmediate('dark')}
                    className={`py-2 px-2.5 rounded-xl border font-bold transition flex items-center justify-center gap-1.5 cursor-pointer text-[11px] ${
                      settingsState.theme === 'dark'
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300 [body.light-theme_&]:text-cyan-800 [body.light-theme_&]:bg-cyan-50'
                        : 'bg-slate-950 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-600'
                    }`}
                  >
                    {t('settings_theme_dark', '🌙 Dark Mode (Cyberpunk B2B)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyThemeImmediate('light')}
                    className={`py-2 px-2.5 rounded-xl border font-bold transition flex items-center justify-center gap-1.5 cursor-pointer text-[11px] ${
                      settingsState.theme === 'light'
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300 [body.light-theme_&]:text-cyan-800 [body.light-theme_&]:bg-cyan-50'
                        : 'bg-slate-950 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-600'
                    }`}
                  >
                    {t('settings_theme_light', '☀️ Light Mode (Clean Corporate)')}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
                  <span>{t('settings_app_language', 'Bahasa Aplikasi (Language):')}</span>
                </label>
                <select
                  value={settingsState.language}
                  onChange={(e) => applyLanguageImmediate(e.target.value === 'en' ? 'en' : 'id')}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                >
                  <option value="id">Bahasa Indonesia (ID)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>

              <div className="space-y-1 pt-1 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200">
                <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
                  <MonitorPlay className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
                  <span>Screensaver / Mode Idle (Warp Tunnel):</span>
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <select
                    value={settingsState.screensaverTimeout}
                    onChange={(e) =>
                      applyScreensaverTimeoutImmediate(e.target.value as ScreensaverTimeoutOption)
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    {SCREENSAVER_TIMEOUT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onTestScreensaver?.()}
                    className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 text-blue-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-300 [body.light-theme_&]:text-blue-700 font-bold text-[11px] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition active:scale-95"
                  >
                    <Play className="w-3 h-3" />
                    <span>Uji Screensaver</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white force-text-white font-black text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('settings_btn_save_theme_lang', 'Simpan Tema & Bahasa')}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 3: Preferensi Cetak */}
        <div className="glass-panel p-3.5 rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-col gap-2.5 shadow-md">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200 shrink-0">
            <Printer className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
              {t('settings_card_print', 'Preferensi Cetak Nota & Struk')}
            </h3>
          </div>

          <form onSubmit={handleSavePreferences} className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-0.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_thermal_width', 'Lebar Kertas Thermal:')}
                  </label>
                  <select
                    value={settingsState.thermalWidth}
                    onChange={(e) => setSettingsState({ ...settingsState, thermalWidth: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    <option value="58mm">{t('settings_thermal_58', '58 mm (Printer Kasir Portable)')}</option>
                    <option value="80mm">{t('settings_thermal_80', '80 mm (Printer Kasir Standar)')}</option>
                  </select>
                </div>

                <div className="space-y-0.5">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_printer_conn', 'Koneksi Printer:')}
                  </label>
                  <select
                    value={settingsState.printerType}
                    onChange={(e) => setSettingsState({ ...settingsState, printerType: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    <option value="bluetooth">{t('settings_printer_bt', 'Bluetooth Wireless')}</option>
                    <option value="usb">{t('settings_printer_usb', 'USB Direct Cable')}</option>
                    <option value="network">{t('settings_printer_net', 'Network / Wi-Fi IP')}</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 cursor-pointer [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 transition">
                <div className="flex items-center gap-2.5">
                  <Printer className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600 shrink-0" />
                  <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_auto_print', 'Auto-Print Nota setelah Checkout Kasir:')}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settingsState.autoPrint}
                  onChange={(e) => setSettingsState({ ...settingsState, autoPrint: e.target.checked })}
                  className={blueCheckboxClass}
                />
              </label>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white force-text-white font-black text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('settings_btn_save_print', 'Simpan Preferensi Cetak')}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 4: Keamanan & Notifikasi */}
        <div className="glass-panel p-3.5 rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-col gap-2.5 shadow-md">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200 shrink-0">
            <Bell className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
              {t('settings_card_notif', 'Notifikasi & Suara Perangkat')}
            </h3>
          </div>

          <form onSubmit={handleSavePreferences} className="flex-1 flex flex-col justify-between gap-2.5 text-xs">
            <div className="space-y-2">
              <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 cursor-pointer [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 transition">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-emerald-400 [body.light-theme_&]:text-emerald-600 shrink-0" />
                  <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_wa_notif', 'Notifikasi WhatsApp Otomatis (Tagihan & Nota):')}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settingsState.waNotification}
                  onChange={(e) => setSettingsState({ ...settingsState, waNotification: e.target.checked })}
                  className={blueCheckboxClass}
                />
              </label>

              <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 cursor-pointer [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 transition">
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-amber-400 [body.light-theme_&]:text-amber-600 shrink-0" />
                  <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {t('settings_scanner_beep', 'Suara Beep Scanner Barcode:')}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settingsState.scannerBeep}
                  onChange={(e) => setSettingsState({ ...settingsState, scannerBeep: e.target.checked })}
                  className={blueCheckboxClass}
                />
              </label>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white force-text-white font-black text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t('settings_btn_save_notif', 'Simpan Notifikasi')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
      ) : null}
    </div>
  );
};

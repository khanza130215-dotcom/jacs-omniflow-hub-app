import React, { useState, useEffect, useRef } from 'react';
import { ActiveMenu, ProductMasterItem } from '../types';
import { useLanguage } from '../utils/i18n';
import { UserRole } from '../utils/rbac';
import { OMNIFLOW_FEATURE_FLAGS } from '../config/featureFlags';
import {
  Sun,
  Moon,
  Clock,
  PanelLeftClose,
  PanelLeft,
  Droplets,
  Camera,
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
  onOpenRoleModal?: () => void;
  onExitToNormalMode?: () => void;
  products?: ProductMasterItem[];
}

interface FeatureProfileInfo {
  initials: string;
  name: string;
  gradient: string;
}

const getFeatureProfileInfo = (
  menu: ActiveMenu,
  t: (key: string, defaultText?: string) => string
): FeatureProfileInfo => {
  switch (menu) {
    case 'master-data':
      return {
        initials: 'KSI',
        name: t('feature_master_data', 'Katalog SKU & Inventarisasi'),
        gradient: 'from-violet-600 to-purple-600',
      };
    case 'finance-akuntansi':
      return {
        initials: 'FIN',
        name: t('feature_finance', 'Finance & Akuntansi'),
        gradient: 'from-emerald-600 to-cyan-600',
      };
    case 'kasir':
      return {
        initials: OMNIFLOW_FEATURE_FLAGS.enablePOS ? 'SOK' : 'AR',
        name: OMNIFLOW_FEATURE_FLAGS.enablePOS
          ? t('feature_kasir_pos', 'Sales Order & Kasir Hub B2B PRO')
          : t('feature_kasir_ar', 'Penagihan & Piutang B2B'),
        gradient: 'from-emerald-600 to-teal-600',
      };
    case 'sirkulasi-galon':
      return {
        initials: 'RBA',
        name: t('sirkulasi_title', 'Retur Barang & Aset Logistik'),
        gradient: 'from-cyan-600 to-teal-600',
      };
    case 'dashboard':
      return {
        initials: 'POD',
        name: t('feature_dashboard', 'Pusat Distribusi'),
        gradient: 'from-blue-600 to-indigo-600',
      };
    case 'order':
    case 'kepala-toko':
      return {
        initials: 'SO',
        name: t('nav_sales_order', 'Sales Order'),
        gradient: 'from-teal-600 to-emerald-600',
      };
    case 'maps-pelanggan':
      return {
        initials: 'PTP',
        name: t('feature_maps', 'Data Peta Toko'),
        gradient: 'from-sky-600 to-blue-600',
      };
    case 'armada':
    case 'kepala-gudang':
      return {
        initials: 'WH',
        name: t('feature_kepala_gudang', 'Kepala Gudang'),
        gradient: 'from-amber-600 to-orange-600',
      };
    case 'piutang':
      return {
        initials: 'BPT',
        name: t('piutang_title', 'Buku Piutang & Tempo'),
        gradient: 'from-rose-600 to-pink-600',
      };
    case 'whatsapp':
      return {
        initials: 'PNT',
        name: t('whatsapp_title', 'Pusat Notifikasi & Tagihan'),
        gradient: 'from-emerald-600 to-green-600',
      };
    case 'hr':
      return {
        initials: 'MSP',
        name: t('feature_hr', 'Manajemen SDM & Payroll'),
        gradient: 'from-blue-600 to-cyan-600',
      };
    case 'admin-dokumen':
      return {
        initials: 'EXM',
        name: t('feature_admin_dokumen', 'Executive Manager'),
        gradient: 'from-indigo-600 to-violet-600',
      };
    case 'settings':
      return {
        initials: 'SET',
        name: t('feature_settings', 'Pengaturan Aplikasi'),
        gradient: 'from-cyan-600 to-blue-600',
      };
    case 'super-admin':
      return {
        initials: 'SAR',
        name: t('feature_super_admin', 'Super Admin Root'),
        gradient: 'from-rose-600 to-red-600',
      };
    case 'driver-mobile':
    case 'kanvaser':
      return {
        initials: 'MKO',
        name: t('feature_driver_mobile', 'Monitoring Kanvaser & Order Toko'),
        gradient: 'from-orange-600 to-amber-600',
      };
    case 'water_fmcg':
      return {
        initials: 'PDB',
        name: t('water_fmcg_title', 'Pusat Distribusi B2B'),
        gradient: 'from-cyan-600 to-sky-600',
      };
    default:
      return {
        initials: 'OFH',
        name: 'OmniFlow Hub',
        gradient: 'from-cyan-600 to-blue-600',
      };
  }
};

export const Header: React.FC<HeaderProps> = ({
  activeMenu,
  isDarkMode,
  onToggleTheme,
  isSidebarCollapsed = false,
  onToggleSidebar,
  loggedInUserId,
  onLogout,
  products = [],
}) => {
  const { language, setLanguage, t } = useLanguage();
  const [currentTime, setCurrentTime] = useState<string>('');
  const [customProfilePhoto, setCustomProfilePhoto] = useState<string | null>(() => {
    try {
      return localStorage.getItem('jacs_custom_profile_photo');
    } catch {
      return null;
    }
  });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setCustomProfilePhoto(dataUrl);
      try {
        localStorage.setItem('jacs_custom_profile_photo', dataUrl);
      } catch (err) {
        console.error('[Header] Gagal menyimpan foto profil ke localStorage:', err);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCustomPhoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCustomProfilePhoto(null);
    try {
      localStorage.removeItem('jacs_custom_profile_photo');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      console.error('[Header] Gagal menghapus foto profil:', err);
    }
  };

  const getPageTitle = (menu: ActiveMenu) => {
    switch (menu) {
      case 'dashboard':
        return {
          title: t('cockpit_title', 'Pusat Operasional & Distribusi'),
          desc: t('cockpit_desc', 'Pantauan Langsung Stok Galon 19L, Sirkulasi & Penjualan Dus'),
        };
      case 'order':
        return {
          title: t('order_title', 'Pelayanan Pesanan & Surat Jalan'),
          desc: t('order_desc', 'Pencatatan Pesanan Pelanggan, Toko Kelontong, dan Pangkalan Air Mineral'),
        };
      case 'maps-pelanggan':
        return {
          title: t('maps_title', 'Data Peta Toko & Pelanggan'),
          desc: t('maps_desc', 'Radar Sebaran Toko, Status Pesanan Langsung & Navigasi Lokasi Supir'),
        };
      case 'master-data':
        return {
          title: t('master_title', 'Katalog SKU & Inventarisasi'),
          desc: t('master_desc', 'Katalog Galon 19L, Botol 600ml, Cup 220ml, dan Armada Motor Roda 3 Viar'),
        };
      case 'armada':
        return {
          title: t('armada_title', 'Logistik & Ekspedisi Armada'),
          desc: t('armada_desc', 'Pemantauan Truk Engkel, Pickup Carry, Motor Roda 3 Viar, dan Rute Kirim'),
        };
      case 'sirkulasi-galon':
        return {
          title: t('sirkulasi_title', 'Retur Barang & Aset Logistik'),
          desc: t('sirkulasi_desc', 'Audit Tabung Galon 19L, Krat Botol Kaca, Tabung Gas LPG, dan Palet Gudang & Truk'),
        };
      case 'kasir':
        return {
          title: t(
            'kasir_title',
            OMNIFLOW_FEATURE_FLAGS.enablePOS
              ? 'Sales Order & Kasir Hub B2B PRO'
              : 'Penagihan & Piutang B2B (AR & Settlement)'
          ),
          desc: t(
            'kasir_desc',
            OMNIFLOW_FEATURE_FLAGS.enablePOS
              ? 'Pencatatan Transaksi Tunai, Transfer Bank, QRIS, dan PPN Otomatis'
              : 'Pencatatan Penagihan Nota B2B, Settlement Rekening & Pelunasan Piutang'
          ),
        };
      case 'finance-akuntansi':
      return {
        title: t('finance_title', 'Finance & Akuntansi'),
        desc: t('finance_desc', 'Treasury, Jurnal Umum & COA, Hutang (AP) & Piutang (AR), Laporan Keuangan & Tutup Buku'),
      };
    case 'piutang':
        return {
          title: t('piutang_title', 'Buku Piutang & Tempo'),
          desc: t('piutang_desc', 'Buku Piutang Pangkalan / Toko Langganan & Monitoring Batas Kredit Galon'),
        };
      case 'whatsapp':
        return {
          title: t('whatsapp_title', 'Pusat Notifikasi & Tagihan'),
          desc: t('whatsapp_desc', 'Template Notifikasi Tagihan Tempo & Konfirmasi Surat Jalan Otomatis'),
        };
      case 'hr':
        return {
          title: t('hr_title', 'Manajemen SDM & Payroll'),
          desc: t('hr_desc', 'Presensi Staf Depo, Supir & Kernet, serta Skema Komisi Salesman 25% & Kurir 75%'),
        };
      case 'admin-dokumen':
        return {
          title: t('admin_title', 'Executive Manager (Pusat Manajemen)'),
          desc: t('admin_desc', 'Audit Laba Rugi, Susut Aset Tabung, Kinerja Armada & Pengadaan PO Pabrik'),
        };
      case 'super-admin':
        return {
          title: t('super_admin_title', 'Super Admin • Hak Akses Root'),
          desc: t('super_admin_desc', 'Profil Resmi Depo, Rekening Bank/QRIS, Logo Perusahaan & Manajemen Master PIN'),
        };
      case 'driver-mobile':
        return {
          title: t('driver_title', 'Monitoring Kanvaser & Order Toko'),
          desc: t('driver_desc', 'Navigasi Multi-Drop, Manajemen Toko Binaan, Log Kunjungan & KPI Distribusi'),
        };
      case 'water_fmcg':
        return {
          title: t('water_fmcg_title', 'Pusat Distribusi B2B (Multi-Drop Hub)'),
          desc: t('water_fmcg_desc', 'Depo Air RO & FMCG Multi-Drop • Konservasi Tabung Galon & Aging Piutang Tempo'),
        };
      case 'settings':
        return {
          title: t('settings_title', 'Pengaturan Aplikasi Standar'),
          desc: t('settings_desc', 'Konfigurasi profil perusahaan, logo & QRIS merchant, preferensi cetak thermal, tema, dan notifikasi.'),
        };
      default:
        return {
          title: t('app_management', 'OmniFlow Hub'),
          desc: t('app_desc', 'DISTRIBUTION & FLEET LOGISTICS • by JacS Enterprise'),
        };
    }
  };

  const pageInfo = getPageTitle(activeMenu);
  const featureProfile = getFeatureProfileInfo(activeMenu, t);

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
          <p className="text-[9.5px] text-cyan-400 [body.light-theme_&]:text-cyan-700 font-bold uppercase tracking-wider truncate">
            {t('header_ops_subtitle', 'Pusat Operasional & Distribusi')}
          </p>
        </div>
      </div>

      {/* KANAN: JAM WITA, SWITCH TEMA, TOGGLE BAHASA, DAN PROFIL DINAMIS DI SUDUT PALING KANAN */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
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

        {/* 1. Jam Ringkas Digital ("00:48 WITA") */}
        <div
          id="header-clock"
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/90 border border-slate-700/80 text-[10.5px] font-mono font-semibold text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 shadow-xs shrink-0"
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

        {/* 4. Komponen Profil Dinamis di Sudut Paling Kanan (Horizontal Flex-Row Pill Badge) */}
        <div
          id="header-profile-status"
          className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-slate-800/80 border border-slate-700/60 hover:border-cyan-500/50 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-blue-500 shadow-xs select-none shrink-0 transition-all"
          title={`Indikator Status: ${featureProfile.name} • Klik avatar untuk unggah foto profil kustom`}
        >
          {/* Avatar Bundar di Sisi KIRI */}
          <div
            className="relative cursor-pointer group/avatar shrink-0"
            onClick={() => fileInputRef.current?.click()}
          >
            {customProfilePhoto ? (
              <img
                src={customProfilePhoto}
                alt={featureProfile.name}
                className="w-8 h-8 rounded-full object-cover border-[1.5px] border-cyan-400/90 [body.light-theme_&]:border-blue-600 shadow-[0_0_10px_rgba(6,182,212,0.35)] [body.light-theme_&]:shadow-xs ring-1 ring-cyan-500/30 [body.light-theme_&]:ring-blue-500/20"
              />
            ) : (
              <div
                className={`w-8 h-8 rounded-full bg-gradient-to-tr ${featureProfile.gradient} text-white force-text-white font-black text-[10.5px] font-mono tracking-wider flex items-center justify-center border-[1.5px] border-cyan-400/90 [body.light-theme_&]:border-blue-600 shadow-[0_0_10px_rgba(6,182,212,0.35)] [body.light-theme_&]:shadow-xs ring-1 ring-cyan-500/30 [body.light-theme_&]:ring-blue-500/20`}
              >
                {featureProfile.initials}
              </div>
            )}

            {/* Hover Camera Overlay for Custom Photo Upload */}
            <div className="absolute inset-0 rounded-full bg-slate-950/65 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-cyan-300">
              <Camera className="w-3.5 h-3.5" />
            </div>

            {/* Reset custom photo button when photo is set and hovered */}
            {customProfilePhoto && (
              <button
                type="button"
                onClick={handleRemoveCustomPhoto}
                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white force-text-white flex items-center justify-center text-[9px] font-bold shadow-sm opacity-0 group-hover/avatar:opacity-100 transition-opacity z-10 cursor-pointer"
                title="Hapus foto kustom & kembali ke inisial"
              >
                ×
              </button>
            )}
          </div>

          {/* Nama Fitur Aktif & Indikator Sesi Aktif di Sisi KANAN */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[11px] sm:text-[11.5px] font-semibold tracking-tight text-slate-200 [body.light-theme_&]:text-slate-900 truncate max-w-[120px] sm:max-w-[185px] lg:max-w-[220px]">
              {featureProfile.name}
            </span>
          </div>

          {/* Hidden File Input for Custom Profile Photo */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handlePhotoUpload}
          />
        </div>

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

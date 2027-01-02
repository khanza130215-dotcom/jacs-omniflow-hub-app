import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ActiveMenu, OrderItem, ProductMasterItem } from '../types';
import { useLanguage } from '../utils/i18n';
import { UserRole, getRoleMeta, isMenuAllowed } from '../utils/rbac';
import { getProfileInitials } from '../utils/profileAvatar';
import {
  Search,
  X,
  Bell,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeft,
  LogOut,
  Settings,
  ChevronDown,
  AlertTriangle,
  Package,
  ShoppingBag,
  ArrowRight,
  User,
  Globe,
  CheckCircle2,
  Compass,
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
  orders?: OrderItem[];
}

interface SearchMenuEntry {
  id: ActiveMenu;
  labelKey: string;
  defaultLabel: string;
  keywords: string;
}

const SEARCHABLE_MENUS: SearchMenuEntry[] = [
  { id: 'dashboard', labelKey: 'nav_dashboard', defaultLabel: 'Dashboard', keywords: 'beranda ringkasan kpi home' },
  { id: 'admin-dokumen', labelKey: 'nav_manager', defaultLabel: 'Manager', keywords: 'eksekutif laporan armada aset monitoring' },
  { id: 'kepala-toko', labelKey: 'nav_sales_order', defaultLabel: 'Sales Order', keywords: 'pesanan order surat jalan b2b toko' },
  { id: 'kanvaser', labelKey: 'nav_sales_kanvas', defaultLabel: 'Sales & Kanvas', keywords: 'driver kanvaser rute lapangan' },
  { id: 'kepala-gudang', labelKey: 'nav_kepala_gudang', defaultLabel: 'Kepala Gudang', keywords: 'logistik gudang stok keluar masuk' },
  { id: 'master-data', labelKey: 'nav_master_sku', defaultLabel: 'Master SKU, Batch & Harga', keywords: 'produk barang harga batch fefo stok' },
  { id: 'finance-akuntansi', labelKey: 'nav_finance', defaultLabel: 'Finance & Akuntansi', keywords: 'keuangan jurnal kas bank laba rugi beban' },
  { id: 'kasir', labelKey: 'nav_ar_penagihan', defaultLabel: 'AR & Penagihan', keywords: 'piutang tagihan kasir setoran tempo lunas' },
  { id: 'hr', labelKey: 'nav_hrd', defaultLabel: 'HRD', keywords: 'karyawan sdm gaji absensi supir' },
  { id: 'settings', labelKey: 'nav_pengaturan', defaultLabel: 'Pengaturan', keywords: 'config tema bahasa akun pin screensaver' },
];

type SearchResultItem =
  | { kind: 'menu'; id: string; menu: ActiveMenu; title: string; subtitle: string }
  | { kind: 'product'; id: string; menu: ActiveMenu; title: string; subtitle: string }
  | { kind: 'order'; id: string; menu: ActiveMenu; title: string; subtitle: string };

export const Header: React.FC<HeaderProps> = ({
  isDarkMode,
  onToggleTheme,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onSelectMenu,
  currentRole = 'CASHIER',
  loggedInUserId,
  onLogout,
  onOpenProfile,
  profileName,
  profileAvatarUrl = null,
  products = [],
  orders = [],
}) => {
  const roleMeta = getRoleMeta(currentRole);
  const displayProfileName =
    (profileName && profileName.trim()) || loggedInUserId || roleMeta.shortLabel;
  const profileChipLabel = (loggedInUserId && loggedInUserId.trim()) || '001';
  const userInitials = getProfileInitials(displayProfileName);
  const { language, setLanguage, t } = useLanguage();

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const profileContainerRef = useRef<HTMLDivElement>(null);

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

  // Global keyboard shortcut "/" to focus search & Escape to close popovers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsNotifOpen(false);
        setIsProfileOpen(false);
        setIsLogoutConfirmOpen(false);
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isTypingField =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable;
        if (!isTypingField) {
          e.preventDefault();
          setIsNotifOpen(false);
          setIsProfileOpen(false);
          searchInputRef.current?.focus();
          setIsSearchOpen(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
      if (notifContainerRef.current && !notifContainerRef.current.contains(target)) {
        setIsNotifOpen(false);
      }
      if (profileContainerRef.current && !profileContainerRef.current.contains(target)) {
        setIsProfileOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  // Real derived global search results (menus, SKUs, orders)
  const searchResults = useMemo<SearchResultItem[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const results: SearchResultItem[] = [];

    for (const entry of SEARCHABLE_MENUS) {
      if (!isMenuAllowed(entry.id, currentRole)) continue;
      const label = t(entry.labelKey, entry.defaultLabel);
      if (
        label.toLowerCase().includes(q) ||
        entry.defaultLabel.toLowerCase().includes(q) ||
        entry.keywords.includes(q)
      ) {
        results.push({
          kind: 'menu',
          id: `menu-${entry.id}`,
          menu: entry.id,
          title: label,
          subtitle: t('header_search_menu_hint', 'Menu Navigasi'),
        });
      }
    }

    if (isMenuAllowed('master-data', currentRole) && products.length > 0) {
      let matchedProducts = 0;
      for (const p of products) {
        if (matchedProducts >= 4) break;
        const haystack = [p.name, p.sku, p.barcode, p.brand, p.category]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (haystack.includes(q)) {
          results.push({
            kind: 'product',
            id: `prod-${p.id}`,
            menu: 'master-data',
            title: p.name,
            subtitle: `${p.sku || p.brand || 'SKU'} • Stok ${p.stock} ${p.unit}`,
          });
          matchedProducts += 1;
        }
      }
    }

    if (isMenuAllowed('kepala-toko', currentRole) && orders.length > 0) {
      let matchedOrders = 0;
      for (const o of orders) {
        if (matchedOrders >= 4) break;
        const haystack = [o.id, o.customerName, o.items, o.driver]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (haystack.includes(q)) {
          results.push({
            kind: 'order',
            id: `ord-${o.id}`,
            menu: 'kepala-toko',
            title: o.customerName || o.id,
            subtitle: `${o.id} • ${o.deliveryStatus || o.paymentStatus}`,
          });
          matchedOrders += 1;
        }
      }
    }

    return results.slice(0, 10);
  }, [searchQuery, currentRole, products, orders, t]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery]);

  // Real derived operational notifications
  const notifications = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      description: string;
      count: number;
      menu: ActiveMenu;
      tone: 'amber' | 'rose' | 'cyan';
    }> = [];

    const unpaidCount = orders.filter(
      (o) =>
        o.paymentStatus === 'Tempo / Hutang' ||
        o.paymentStatus === 'Belum Lunas' ||
        o.paymentStatus === 'Sebagian'
    ).length;

    if (unpaidCount > 0 && isMenuAllowed('kasir', currentRole)) {
      items.push({
        id: 'notif-unpaid',
        title: t('header_notif_ar_title', 'Tagihan / Tempo Aktif'),
        description: `${unpaidCount} ${t('header_notif_ar_desc', 'pesanan menunggu pelunasan di AR & Penagihan')}`,
        count: unpaidCount,
        menu: 'kasir',
        tone: 'amber',
      });
    }

    const lowStockCount = products.filter(
      (p) => p.stock <= Math.max(p.minStock || 0, p.reorderPoint || 0)
    ).length;

    if (lowStockCount > 0 && isMenuAllowed('master-data', currentRole)) {
      items.push({
        id: 'notif-stock',
        title: t('header_notif_stock_title', 'Peringatan Stok Menipis'),
        description: `${lowStockCount} ${t('header_notif_stock_desc', 'SKU berada di batas minimum stok')}`,
        count: lowStockCount,
        menu: 'master-data',
        tone: 'rose',
      });
    }

    const activeOrderCount = orders.filter((o) => {
      const s = String(o.deliveryStatus || o.status || '').toLowerCase();
      return s !== 'selesai' && s !== 'batal' && s !== 'dibatalkan' && s !== '';
    }).length;

    if (activeOrderCount > 0 && isMenuAllowed('kepala-toko', currentRole)) {
      items.push({
        id: 'notif-orders',
        title: t('header_notif_orders_title', 'Pesanan Sedang Berjalan'),
        description: `${activeOrderCount} ${t('header_notif_orders_desc', 'order aktif dalam proses pengiriman')}`,
        count: activeOrderCount,
        menu: 'kepala-toko',
        tone: 'cyan',
      });
    }

    return items;
  }, [orders, products, currentRole, t]);

  const totalNotifAlerts = notifications.reduce((sum, n) => sum + n.count, 0);

  const navigateAndClose = useCallback(
    (menu: ActiveMenu) => {
      onSelectMenu?.(menu);
      setIsSearchOpen(false);
      setIsNotifOpen(false);
      setIsProfileOpen(false);
    },
    [onSelectMenu]
  );

  const handleClearSearch = () => {
    setSearchQuery('');
    setHighlightedIndex(0);
    searchInputRef.current?.focus();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isSearchOpen && searchQuery.trim()) {
      setIsSearchOpen(true);
    }
    if (e.key === 'ArrowDown' && searchResults.length > 0) {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter' && searchResults.length > 0) {
      e.preventDefault();
      const target = searchResults[highlightedIndex] || searchResults[0];
      if (target) {
        navigateAndClose(target.menu);
        setSearchQuery('');
      }
    }
  };

  const canOpenSettings = isMenuAllowed('settings', currentRole);

  return (
    <header
      id="jacs-header"
      className="px-2.5 sm:px-3 pt-2 pb-1.5 sticky top-0 z-40 shrink-0"
    >
      {/* Single Modern Capsule Topbar (Adaptive Light / Dark, Zero-Scroll) */}
      <div className="h-12 px-2 sm:px-2.5 rounded-full flex items-center justify-between gap-2 min-w-0 bg-slate-900/90 backdrop-blur-xl border border-slate-700/70 shadow-[0_10px_28px_-12px_rgba(2,6,23,0.75),inset_0_1px_0_rgba(255,255,255,0.07)] [body.light-theme_&]:bg-white/95 [body.light-theme_&]:border-slate-200/90 [body.light-theme_&]:shadow-[0_10px_26px_-14px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)]">
        {/* KIRI: Toggle Sidebar + Kolom Pencarian Global */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {onToggleSidebar && (
            <button
              id="btn-toggle-sidebar"
              type="button"
              onClick={onToggleSidebar}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-300 hover:text-white bg-[#1e293b]/80 border border-slate-700/80 hover:border-cyan-400/80 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-slate-200/80 [body.light-theme_&]:hover:border-blue-400 transition-all cursor-pointer shrink-0 active:scale-95"
              title={
                isSidebarCollapsed
                  ? t('sidebar_expand_title', 'Perluas Sidebar Navigasi')
                  : t('sidebar_collapse_title', 'Ciutkan Sidebar ke Rail Mode')
              }
            >
              {isSidebarCollapsed ? (
                <PanelLeft className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-blue-600" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}

          {/* Global Search Input Capsule */}
          <div ref={searchContainerRef} className="relative flex-1 min-w-0 max-w-md">
            <div
              className={`h-8.5 px-3 rounded-full flex items-center gap-2 border transition-all duration-150 ${
                isSearchOpen
                  ? 'bg-[#020617]/95 border-cyan-400/75 ring-2 ring-cyan-500/20 [body.light-theme_&]:bg-white [body.light-theme_&]:border-blue-500 [body.light-theme_&]:ring-blue-500/15'
                  : 'bg-[#020617]/60 border-slate-700/70 hover:border-slate-600 [body.light-theme_&]:bg-slate-100/90 [body.light-theme_&]:border-slate-200 [body.light-theme_&]:hover:border-slate-300'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-slate-400 [body.light-theme_&]:text-slate-500 shrink-0" />
              <input
                ref={searchInputRef}
                id="header-global-search"
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                  setIsNotifOpen(false);
                  setIsProfileOpen(false);
                }}
                onFocus={() => {
                  setIsSearchOpen(true);
                  setIsNotifOpen(false);
                  setIsProfileOpen(false);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={t('header_search_placeholder', 'Cari menu, SKU, pesanan...')}
                aria-label={t('header_search_placeholder', 'Cari menu, SKU, pesanan...')}
                className="w-full min-w-0 bg-transparent text-xs text-slate-100 [body.light-theme_&]:text-slate-900 placeholder:text-slate-500 [body.light-theme_&]:placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  id="btn-header-search-clear"
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Hapus pencarian"
                  title="Hapus pencarian"
                  className="w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#1e293b] [body.light-theme_&]:text-slate-500 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-slate-200 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              ) : (
                <kbd
                  className="hidden sm:inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-md text-[10px] font-mono font-bold text-slate-400 bg-[#1e293b]/90 border border-slate-700/80 [body.light-theme_&]:text-slate-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shrink-0 select-none"
                  title="Tekan / untuk mencari"
                >
                  /
                </kbd>
              )}
            </div>

            {/* Search Dropdown Results */}
            {isSearchOpen && searchQuery.trim().length > 0 && (
              <div
                id="header-search-results"
                className="absolute left-0 right-0 mt-2 rounded-2xl border border-slate-700/80 bg-slate-900/98 backdrop-blur-xl shadow-[0_20px_48px_-12px_rgba(2,6,23,0.85)] [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 [body.light-theme_&]:shadow-[0_20px_44px_-14px_rgba(15,23,42,0.2)] overflow-hidden z-50"
              >
                {searchResults.length === 0 ? (
                  <div className="px-4 py-5 text-center text-xs text-slate-400 [body.light-theme_&]:text-slate-500">
                    {t('header_search_empty', 'Tidak ada hasil untuk')} &ldquo;{searchQuery.trim()}&rdquo;
                  </div>
                ) : (
                  <ul className="max-h-72 overflow-y-auto py-1.5 divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-100">
                    {searchResults.map((result, idx) => {
                      const isSelected = idx === highlightedIndex;
                      const Icon =
                        result.kind === 'menu'
                          ? Compass
                          : result.kind === 'product'
                          ? Package
                          : ShoppingBag;
                      return (
                        <li key={result.id}>
                          <button
                            type="button"
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onClick={() => {
                              navigateAndClose(result.menu);
                              setSearchQuery('');
                            }}
                            className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#1e293b]/90 [body.light-theme_&]:bg-blue-50'
                                : 'hover:bg-[#1e293b]/60 [body.light-theme_&]:hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                                result.kind === 'menu'
                                  ? 'bg-blue-500/15 text-blue-400 [body.light-theme_&]:bg-blue-100 [body.light-theme_&]:text-blue-700'
                                  : result.kind === 'product'
                                  ? 'bg-cyan-500/15 text-cyan-400 [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-700'
                                  : 'bg-emerald-500/15 text-emerald-400 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-700'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
                                {result.title}
                              </p>
                              <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-500 truncate">
                                {result.subtitle}
                              </p>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        {/* KANAN: 1 Bar Kontrol (Badge Online / LIVE, Notifikasi, Profil Popover) */}
        <div className="flex items-center gap-1 p-1 rounded-full bg-[#020617]/65 border border-slate-700/70 [body.light-theme_&]:bg-slate-100/90 [body.light-theme_&]:border-slate-200/90 shrink-0">
          {/* 1. Badge Online / LIVE */}
          <span
            id="header-connection-status"
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[10.5px] font-bold tracking-tight shrink-0 select-none ${
              isOnline
                ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/25 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:border-emerald-200'
                : 'bg-rose-500/12 text-rose-300 border border-rose-500/25 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-200'
            }`}
            title={
              isOnline
                ? 'Koneksi jaringan & server aktif (LIVE)'
                : 'Koneksi jaringan atau server terputus'
            }
          >
            <span className="relative flex h-2 w-2 shrink-0">
              {isOnline && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  isOnline ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
            </span>
            {isOnline ? (
              <span className="flex items-center gap-1 whitespace-nowrap">
                <span className="hidden sm:inline">Online /</span>
                <span className="font-mono tracking-wider text-[10px]">LIVE</span>
              </span>
            ) : (
              <span className="whitespace-nowrap">Offline</span>
            )}
          </span>

          <span
            aria-hidden="true"
            className="w-px h-4 bg-slate-700/70 [body.light-theme_&]:bg-slate-300/90 shrink-0"
          />

          {/* 2. Ikon Notifikasi */}
          <div ref={notifContainerRef} className="relative shrink-0">
            <button
              id="btn-header-notifications"
              type="button"
              onClick={() => {
                setIsNotifOpen((prev) => !prev);
                setIsProfileOpen(false);
                setIsSearchOpen(false);
              }}
              aria-expanded={isNotifOpen}
              aria-label={t('header_notifications', 'Notifikasi')}
              title={t('header_notifications', 'Notifikasi')}
              className={`relative w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                isNotifOpen
                  ? 'bg-[#1e293b] text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-blue-600 [body.light-theme_&]:shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-[#1e293b]/80 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {totalNotifAlerts > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white force-text-white text-[9px] font-black font-mono flex items-center justify-center border border-slate-950 [body.light-theme_&]:border-white">
                  {totalNotifAlerts > 99 ? '99+' : totalNotifAlerts}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <div
                id="header-notifications-popover"
                className="absolute right-0 mt-2.5 w-72 sm:w-80 rounded-2xl border border-slate-700/80 bg-slate-900/98 backdrop-blur-xl shadow-[0_20px_48px_-12px_rgba(2,6,23,0.85)] [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 [body.light-theme_&]:shadow-[0_20px_44px_-14px_rgba(15,23,42,0.2)] overflow-hidden z-50"
              >
                <div className="px-3.5 py-2.5 border-b border-slate-800/80 [body.light-theme_&]:border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-100 [body.light-theme_&]:text-slate-900">
                    {t('header_notifications', 'Notifikasi')}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#1e293b] text-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-600">
                    {totalNotifAlerts}
                  </span>
                </div>

                {notifications.length === 0 ? (
                  <div className="px-4 py-6 flex flex-col items-center justify-center text-center gap-1.5">
                    <CheckCircle2 className="w-6 h-6 text-emerald-400 [body.light-theme_&]:text-emerald-600" />
                    <p className="text-xs font-semibold text-slate-200 [body.light-theme_&]:text-slate-800">
                      {t('header_notif_empty_title', 'Semua operasional aman')}
                    </p>
                    <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-500">
                      {t('header_notif_empty_desc', 'Tidak ada notifikasi aktif saat ini.')}
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-100 max-h-72 overflow-y-auto">
                    {notifications.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => navigateAndClose(n.menu)}
                          className="w-full px-3.5 py-2.5 flex items-start gap-2.5 text-left hover:bg-[#1e293b]/60 [body.light-theme_&]:hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              n.tone === 'amber'
                                ? 'bg-amber-500/15 text-amber-400 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-700'
                                : n.tone === 'rose'
                                ? 'bg-rose-500/15 text-rose-400 [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-700'
                                : 'bg-cyan-500/15 text-cyan-400 [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-700'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-slate-100 [body.light-theme_&]:text-slate-900">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-500 leading-snug">
                              {n.description}
                            </p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <span
            aria-hidden="true"
            className="w-px h-4 bg-slate-700/70 [body.light-theme_&]:bg-slate-300/90 shrink-0"
          />

          {/* 3. Tombol Profil (001) + Popover */}
          <div ref={profileContainerRef} className="relative shrink-0">
            <button
              id="btn-header-profile"
              type="button"
              onClick={() => {
                setIsProfileOpen((prev) => !prev);
                setIsNotifOpen(false);
                setIsSearchOpen(false);
              }}
              aria-expanded={isProfileOpen}
              aria-haspopup="menu"
              title={`${displayProfileName} (${profileChipLabel})`}
              className={`h-7 pl-1 pr-2 rounded-full flex items-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                isProfileOpen
                  ? 'bg-[#1e293b] [body.light-theme_&]:bg-white [body.light-theme_&]:shadow-xs'
                  : 'hover:bg-[#1e293b]/80 [body.light-theme_&]:hover:bg-white'
              }`}
            >
              {profileAvatarUrl ? (
                <img
                  src={profileAvatarUrl}
                  alt={displayProfileName}
                  className="w-5.5 h-5.5 rounded-full object-cover border border-cyan-400/70 [body.light-theme_&]:border-blue-500 shrink-0"
                />
              ) : (
                <span className="w-5.5 h-5.5 rounded-full pillow force-text-white font-black text-[9px] font-mono flex items-center justify-center shrink-0">
                  {userInitials}
                </span>
              )}
              <span className="text-[11px] font-bold font-mono text-slate-100 [body.light-theme_&]:text-slate-900 max-w-[72px] truncate">
                {profileChipLabel}
              </span>
              <ChevronDown
                className={`w-3 h-3 text-slate-400 [body.light-theme_&]:text-slate-500 transition-transform duration-150 shrink-0 ${
                  isProfileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isProfileOpen && (
              <div
                id="header-profile-popover"
                role="menu"
                className="absolute right-0 mt-2.5 w-64 rounded-2xl border border-slate-700/80 bg-slate-900/98 backdrop-blur-xl shadow-[0_20px_48px_-12px_rgba(2,6,23,0.85)] [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 [body.light-theme_&]:shadow-[0_20px_44px_-14px_rgba(15,23,42,0.2)] overflow-hidden z-50"
              >
                {/* Identitas Pengguna (klik untuk buka modal Profil Saya) */}
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileOpen(false);
                    onOpenProfile?.();
                  }}
                  className="w-full px-3.5 py-3 flex items-center gap-2.5 text-left border-b border-slate-800/80 [body.light-theme_&]:border-slate-100 hover:bg-[#1e293b]/50 [body.light-theme_&]:hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {profileAvatarUrl ? (
                    <img
                      src={profileAvatarUrl}
                      alt={displayProfileName}
                      className="w-9 h-9 rounded-full object-cover border border-cyan-400/70 [body.light-theme_&]:border-blue-500 shrink-0"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full pillow force-text-white font-black text-xs font-mono flex items-center justify-center shrink-0">
                      {userInitials}
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
                      {displayProfileName}
                    </p>
                    <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-500 truncate">
                      ID: {profileChipLabel} • {roleMeta.shortLabel}
                    </p>
                  </div>
                  <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>

                <div className="p-1.5 space-y-1">
                  {/* Switch Mode Gelap / Terang */}
                  <button
                    id="btn-toggle-theme"
                    type="button"
                    role="menuitem"
                    onClick={onToggleTheme}
                    className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-medium text-slate-200 hover:bg-[#1e293b]/80 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      {isDarkMode ? (
                        <Moon className="w-3.5 h-3.5 text-cyan-400" />
                      ) : (
                        <Sun className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      <span>
                        {isDarkMode
                          ? t('header_mode_dark', 'Mode Gelap')
                          : t('header_mode_light', 'Mode Terang')}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`w-9 h-5 p-0.5 rounded-full flex items-center transition-colors ${
                        isDarkMode ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>

                  {/* Bahasa (ID / EN) */}
                  <div
                    id="btn-header-language-toggle"
                    className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-xs font-medium text-slate-200 [body.light-theme_&]:text-slate-700"
                  >
                    <span className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 text-slate-400 [body.light-theme_&]:text-slate-500" />
                      <span>{t('header_lang_label', 'Bahasa')}</span>
                    </span>
                    <div className="flex items-center p-0.5 rounded-full bg-[#020617]/80 border border-slate-700/80 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200 gap-0.5">
                      <button
                        type="button"
                        onClick={() => setLanguage('id')}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono transition-all cursor-pointer ${
                          language === 'id'
                            ? 'pillow force-text-white'
                            : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
                        }`}
                      >
                        ID
                      </button>
                      <button
                        type="button"
                        onClick={() => setLanguage('en')}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono transition-all cursor-pointer ${
                          language === 'en'
                            ? 'pillow force-text-white'
                            : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
                        }`}
                      >
                        EN
                      </button>
                    </div>
                  </div>

                  {/* Pengaturan */}
                  {canOpenSettings && (
                    <button
                      id="btn-header-settings"
                      type="button"
                      role="menuitem"
                      onClick={() => navigateAndClose('settings')}
                      className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-medium text-slate-200 hover:bg-[#1e293b]/80 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100 cursor-pointer transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-400 [body.light-theme_&]:text-slate-500" />
                      <span>{t('nav_pengaturan', 'Pengaturan')}</span>
                    </button>
                  )}

                  {onLogout && (
                    <>
                      <div className="my-1 border-t border-slate-800/80 [body.light-theme_&]:border-slate-100" />
                      <button
                        id="btn-header-logout"
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsProfileOpen(false);
                          onLogout();
                        }}
                        className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2 text-xs font-bold text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 [body.light-theme_&]:text-rose-600 [body.light-theme_&]:hover:bg-rose-50 [body.light-theme_&]:hover:text-rose-700 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t('header_logout', 'Keluar')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {onLogout && (
            <div className="flex items-center pl-2 ml-1 border-l border-slate-700/80 [body.light-theme_&]:border-slate-200/90 shrink-0">
              <button
                id="btn-header-logout-icon"
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setIsNotifOpen(false);
                  setIsProfileOpen(false);
                  setIsLogoutConfirmOpen(true);
                }}
                aria-label={t('header_logout', 'Keluar')}
                title={t('header_logout', 'Keluar')}
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 [body.light-theme_&]:text-slate-500 [body.light-theme_&]:hover:text-rose-500 [body.light-theme_&]:hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0 active:scale-95"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {isLogoutConfirmOpen &&
        onLogout &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="modal-logout-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            onClick={() => setIsLogoutConfirmOpen(false)}
            className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-slate-700/90 bg-slate-900 shadow-[0_24px_60px_-12px_rgba(2,6,23,0.85)] [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 [body.light-theme_&]:shadow-[0_20px_48px_-12px_rgba(15,23,42,0.22)] overflow-hidden"
            >
              <div className="p-5 text-center space-y-2.5">
                <div className="w-11 h-11 rounded-full mx-auto flex items-center justify-center bg-rose-500/15 border border-rose-500/30 text-rose-400 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-600">
                  <LogOut className="w-5 h-5" />
                </div>
                <h3
                  id="logout-confirm-title"
                  className="text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900"
                >
                  {t('header_logout_confirm_title', 'Keluar dari Akun?')}
                </h3>
                <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 leading-relaxed">
                  {t(
                    'header_logout_confirm_desc',
                    `Sesi aktif "${profileChipLabel}" akan ditutup dan Anda perlu login kembali.`
                  )}
                </p>
              </div>
              <div className="px-4 pb-4 grid grid-cols-2 gap-2">
                <button
                  id="btn-logout-confirm-cancel"
                  type="button"
                  onClick={() => setIsLogoutConfirmOpen(false)}
                  className="py-2 rounded-xl border border-slate-700 bg-[#1e293b]/70 hover:bg-[#334155]/80 text-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  {t('common_cancel', 'Batal')}
                </button>
                <button
                  id="btn-logout-confirm-yes"
                  type="button"
                  onClick={() => {
                    setIsLogoutConfirmOpen(false);
                    onLogout();
                  }}
                  className="py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white force-text-white text-xs font-black transition-colors cursor-pointer active:scale-95"
                >
                  {t('header_logout', 'Keluar')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};

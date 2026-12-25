import React, { useState } from 'react';
import { ActiveMenu } from '../types';
import { UserRole, isMenuAllowed, getRoleMeta, setCurrentRole } from '../utils/rbac';
import { PanelLeftClose, Shield, ChevronDown } from 'lucide-react';
import { SyncStatus } from '../utils/cloudSync';
import { BYPASS_ALL_PIN } from '../config/featureFlags';

export interface SidebarProps {
  activeMenu: ActiveMenu;
  onSelectMenu: (menu: ActiveMenu) => void;
  onOpenCodeModal?: () => void;
  onOpenAboutModal?: () => void;
  logoUrl?: string;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  activeTempoCount?: number;
  activeOrdersCount?: number;
  activeArmadaCount?: number;
  syncStatus?: SyncStatus;
  isManagerUnlocked?: boolean;
  isKepalaTokoUnlocked?: boolean;
  isHrdUnlocked?: boolean;
  isKepalaGudangUnlocked?: boolean;
  isSuperAdminUnlocked?: boolean;
  isKasirUnlocked?: boolean;
  isKanvaserUnlocked?: boolean;
  isFinanceUnlocked?: boolean;
  isPiutangUnlocked?: boolean;
  currentRole?: UserRole;
  onOpenRoleModal?: () => void;
  onExitToNormalMode?: () => void;
}

interface ClusterMenuItem {
  id: ActiveMenu;
  label: string;
  icon: string;
  matchMenus: ActiveMenu[];
  isSubItem?: boolean;
}

interface MenuCluster {
  id: string;
  title: string;
  items: ClusterMenuItem[];
}

const MENU_CLUSTERS: MenuCluster[] = [
  {
    id: 'eksekutif',
    title: 'EKSEKUTIF',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: 'fa-solid fa-chart-pie',
        matchMenus: ['dashboard', 'water_fmcg'],
      },
      {
        id: 'admin-dokumen',
        label: 'Manager',
        icon: 'fa-solid fa-chart-line',
        matchMenus: ['admin-dokumen', 'piutang'],
      },
    ],
  },
  {
    id: 'penjualan',
    title: 'PENJUALAN B2B',
    items: [
      {
        id: 'kepala-toko',
        label: 'Sales Order',
        icon: 'fa-solid fa-store',
        matchMenus: ['kepala-toko', 'order', 'maps-pelanggan'],
      },
      {
        id: 'kanvaser',
        label: 'Sales & Kanvas',
        icon: 'fa-solid fa-person-walking-luggage',
        matchMenus: ['kanvaser', 'driver-mobile'],
      },
    ],
  },
  {
    id: 'logistik',
    title: 'LOGISTIK & GUDANG',
    items: [
      {
        id: 'kepala-gudang',
        label: 'Kepala Gudang',
        icon: 'fa-solid fa-boxes-stacked',
        matchMenus: ['kepala-gudang', 'armada', 'sirkulasi-galon'],
      },
      {
        id: 'master-data',
        label: 'Master SKU, Batch & Harga',
        icon: 'fa-solid fa-tags',
        matchMenus: ['master-data'],
        isSubItem: true,
      },
    ],
  },
  {
    id: 'keuangan',
    title: 'KEUANGAN & SDM',
    items: [
      {
        id: 'finance-akuntansi',
        label: 'Finance & Akuntansi',
        icon: 'fa-solid fa-scale-balanced',
        matchMenus: ['finance-akuntansi'],
      },
      {
        id: 'kasir',
        label: 'AR & Penagihan',
        icon: 'fa-solid fa-file-invoice-dollar',
        matchMenus: ['kasir', 'whatsapp'],
      },
      {
        id: 'hr',
        label: 'HRD',
        icon: 'fa-solid fa-users-gear',
        matchMenus: ['hr'],
      },
      {
        id: 'super-admin',
        label: 'Super Admin',
        icon: 'fa-solid fa-shield-halved',
        matchMenus: ['super-admin'],
      },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeMenu,
  onSelectMenu,
  logoUrl,
  isCollapsed = false,
  onToggleCollapse,
  currentRole = 'CASHIER',
  activeOrdersCount = 0,
}) => {
  const [imgError, setImgError] = useState(false);
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);

  // Compute effective logo URL (respects empty string for fallback badge)
  const effectiveLogo =
    logoUrl !== undefined
      ? logoUrl
      : typeof window !== 'undefined'
      ? (localStorage.getItem('jacs_logo_url') ?? '/assets/logo-jacs-enterprise.png')
      : '/assets/logo-jacs-enterprise.png';

  // Reset img error if logoUrl prop changes
  React.useEffect(() => {
    setImgError(false);
  }, [effectiveLogo]);

  const isItemUnlocked = (id: ActiveMenu): boolean => {
    if (BYPASS_ALL_PIN) return true;
    return isMenuAllowed(id, currentRole);
  };

  const getMenuBadge = (item: ClusterMenuItem): string => {
    return isItemUnlocked(item.id) ? '🔓 AKTIF' : '🔒 PIN';
  };

  const handleRoleSelect = (role: UserRole) => {
    setCurrentRole(role);
    setIsRoleDropdownOpen(false);
    window.location.reload();
  };

  const roleMeta = getRoleMeta(currentRole);

  return (
    <aside
      id="jacs-sidebar"
      className={`bg-slate-950/95 border-r border-slate-800/80 flex flex-col h-screen max-h-screen shrink-0 overflow-hidden backdrop-blur-xl z-30 select-none transition-all duration-300 ease-in-out [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 ${
        isCollapsed ? 'w-16' : 'w-60 lg:w-64'
      }`}
    >
      {/* Brand Header with JacS Logo & Fallback Badge */}
      <div className="px-3 py-2 border-b border-slate-800/70 [body.light-theme_&]:border-slate-200 flex items-center justify-between shrink-0 h-14">
        <div className={`flex items-center gap-2.5 min-w-0 ${isCollapsed ? 'mx-auto' : ''}`}>
          {effectiveLogo && !imgError ? (
            <img
              src={effectiveLogo}
              alt="JacS Enterprise Logo"
              onError={() => setImgError(true)}
              className="w-9 h-9 object-contain rounded-lg shrink-0 border border-slate-700/60 [body.light-theme_&]:border-slate-300 bg-slate-900/60 [body.light-theme_&]:bg-white p-0.5 shadow-sm"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-500 via-orange-500 to-blue-600 p-[1.5px] shadow-[0_0_12px_rgba(245,158,11,0.35)] shrink-0 flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 [body.light-theme_&]:bg-white rounded-[6px] flex flex-col items-center justify-center leading-none">
                <span className="text-[11px] font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-orange-400 to-cyan-400 font-mono tracking-tighter">
                  JacS
                </span>
                <span className="text-[6px] font-bold text-slate-400 [body.light-theme_&]:text-slate-500 tracking-widest uppercase">
                  PRO
                </span>
              </div>
            </div>
          )}
          {!isCollapsed && (
            <div className="truncate">
              <h1 className="text-xs font-black tracking-tight text-white [body.light-theme_&]:text-slate-900 leading-tight">
                JACS ENTERPRISE
              </h1>
              <p className="text-[8.5px] text-slate-400 [body.light-theme_&]:text-slate-500 font-mono tracking-wider uppercase">
                OmniFlow Hub
              </p>
            </div>
          )}
        </div>

        {!isCollapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            title="Ciutkan Sidebar ke Rail Mode"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Role Switcher Selector Bar */}
      {!isCollapsed && (
        <div className="px-2.5 py-2 border-b border-slate-800/80 bg-slate-900/60 relative">
          <button
            type="button"
            onClick={() => setIsRoleDropdownOpen(!isRoleDropdownOpen)}
            className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-sky-500 text-xs text-slate-200 transition cursor-pointer shadow-sm"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="font-mono font-bold text-[10px] truncate">{roleMeta.shortLabel}</span>
            </div>
            <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
          </button>

          {isRoleDropdownOpen && (
            <div className="absolute left-2.5 right-2.5 top-full mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-50 p-1.5 space-y-1 text-xs">
              <div className="text-[9px] font-mono font-bold text-slate-400 px-2 py-1 uppercase tracking-wider border-b border-slate-800">
                Pilih Peran Aktif (RBAC)
              </div>
              {(
                [
                  { role: 'MANAGER', label: 'Manager / Owner (Akses Penuh)' },
                  { role: 'KANVASER', label: 'Sales & Kanvaser' },
                  { role: 'GUDANG', label: 'Kepala Gudang' },
                  { role: 'FINANCE', label: 'Finance & AR' },
                  { role: 'HRD', label: 'Staf HRD' },
                  { role: 'CASHIER', label: 'Admin Kasir & Operasional' },
                ] as const
              ).map((r) => (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => handleRoleSelect(r.role)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-medium transition cursor-pointer flex items-center justify-between ${
                    currentRole === r.role ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{r.label}</span>
                  {currentRole === r.role && <span className="text-[9px] font-mono text-cyan-400">AKTIF</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4 Klaster Navigasi B2B */}
      <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-2.5 px-2 space-y-2.5">
        {MENU_CLUSTERS.map((cluster, clusterIdx) => (
          <div
            key={cluster.id}
            className={
              clusterIdx > 0
                ? 'pt-2 border-t border-slate-800/70 [body.light-theme_&]:border-slate-200/90'
                : ''
            }
          >
            {/* Label Grup Tipis */}
            {!isCollapsed ? (
              <div className="px-2 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-slate-500 [body.light-theme_&]:text-slate-400">
                {cluster.title}
              </div>
            ) : (
              clusterIdx > 0 && (
                <div className="pb-1 flex justify-center">
                  <span className="w-5 h-px bg-slate-800 [body.light-theme_&]:bg-slate-300" />
                </div>
              )
            )}

            <div className="space-y-1">
              {cluster.items.map((item) => {
                const isActive = item.matchMenus.includes(activeMenu);
                const unlocked = isItemUnlocked(item.id);
                const badge = getMenuBadge(item);
                const showOrderAlert =
                  item.id === 'kepala-toko' &&
                  typeof activeOrdersCount === 'number' &&
                  activeOrdersCount > 0;

                const handleItemClick = () => {
                  if (!unlocked) {
                    alert(
                      `⚠️ Akses ditolak: Role Anda (${roleMeta.name}) tidak memiliki izin untuk membuka menu "${item.label}". Hubungi Manager untuk otorisasi.`
                    );
                    return;
                  }
                  onSelectMenu(item.id);
                };

                if (item.isSubItem) {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      id={`nav-item-${item.id}`}
                      onClick={handleItemClick}
                      title={item.label}
                      className={`w-full flex items-center ${
                        isCollapsed
                          ? 'justify-center px-1 py-1.5'
                          : 'justify-between pl-4 pr-2 py-1.5 ml-1.5 max-w-[calc(100%-0.375rem)]'
                      } text-[11px] group cursor-pointer transition-all duration-150 rounded-lg border ${
                        !unlocked
                          ? 'opacity-60 border-slate-900 bg-slate-950/40 text-slate-500 hover:border-slate-800'
                          : isActive
                          ? 'border-cyan-400/60 border-l-[3px] border-l-cyan-400 bg-cyan-500/15 text-cyan-200 font-bold shadow-[0_0_12px_rgba(6,182,212,0.3)] [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-cyan-950 [body.light-theme_&]:border-cyan-400 [body.light-theme_&]:border-l-cyan-600'
                          : 'border-slate-800/50 border-l-2 border-l-slate-700/80 text-slate-400 hover:text-cyan-200 hover:bg-slate-900/80 hover:border-slate-700 hover:border-l-cyan-400 [body.light-theme_&]:border-slate-200/80 [body.light-theme_&]:border-l-slate-300 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-cyan-950 [body.light-theme_&]:hover:bg-sky-50/70'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-6 h-6 rounded-md flex items-center justify-center text-[10.5px] shrink-0 transition-all ${
                            isActive
                              ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/60 [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-800'
                              : 'bg-slate-900/70 text-slate-400 border border-slate-800 group-hover:text-cyan-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200'
                          }`}
                        >
                          <i className={item.icon}></i>
                        </div>
                        {!isCollapsed && (
                          <span className="truncate tracking-tight leading-tight">
                            {item.label}
                          </span>
                        )}
                      </div>
                      {!isCollapsed && (
                        <span
                          className={`text-[8px] font-mono font-bold px-1 py-0.5 rounded shrink-0 ${
                            isActive
                              ? 'text-cyan-200 bg-cyan-950/70 border border-cyan-500/40 [body.light-theme_&]:text-cyan-800 [body.light-theme_&]:bg-cyan-100'
                              : unlocked
                              ? 'text-emerald-400/90 [body.light-theme_&]:text-emerald-700'
                              : 'text-rose-400 bg-rose-950/40 border border-rose-500/30'
                          }`}
                          title={badge}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    id={`nav-item-${item.id}`}
                    onClick={handleItemClick}
                    title={isCollapsed ? item.label : undefined}
                    className={`w-full flex items-center ${
                      isCollapsed ? 'justify-center px-1' : 'justify-between px-2.5'
                    } py-1.5 text-xs group cursor-pointer transition-all duration-150 rounded-xl border ${
                      !unlocked
                        ? 'opacity-60 border-slate-900 bg-slate-950/40 text-slate-500 hover:border-slate-800'
                        : isActive
                        ? 'border-cyan-400/60 border-l-[3px] border-l-cyan-400 bg-cyan-500/15 text-cyan-200 font-bold shadow-[0_0_14px_rgba(6,182,212,0.32)] [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-cyan-950 [body.light-theme_&]:border-cyan-400 [body.light-theme_&]:border-l-cyan-600'
                        : 'border-slate-800/70 [body.light-theme_&]:border-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700 font-semibold hover:text-white [body.light-theme_&]:hover:text-cyan-950 hover:bg-slate-900/90 [body.light-theme_&]:hover:bg-sky-50 hover:border-cyan-500/40 hover:border-l-[3px] hover:border-l-cyan-400/80'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 transition-all duration-150 relative ${
                          isActive
                            ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/70 shadow-[0_0_10px_rgba(6,182,212,0.35)] [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-800'
                            : 'bg-slate-900/80 text-slate-400 border border-slate-800 group-hover:text-cyan-300 group-hover:border-cyan-400/40 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200'
                        }`}
                      >
                        <i className={item.icon}></i>
                        {isCollapsed && showOrderAlert && (
                          <>
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping opacity-75" />
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-600 border border-slate-950 rounded-full" />
                          </>
                        )}
                      </div>

                      {!isCollapsed && (
                        <span className="tracking-tight truncate text-[11.5px] leading-tight">
                          {item.label}
                        </span>
                      )}
                    </div>

                    {!isCollapsed && (
                      <span
                        className={`text-[8.5px] font-mono font-bold px-1.5 py-0.5 rounded-full shrink-0 tracking-wide border transition-all ${
                          isActive
                            ? 'bg-cyan-950/80 text-cyan-200 border-cyan-400/60 [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border-cyan-400'
                            : unlocked
                            ? 'bg-emerald-950/40 text-emerald-300/90 border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:border-emerald-300'
                            : 'bg-rose-950/40 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-300'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
};

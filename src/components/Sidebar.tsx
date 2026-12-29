import React, { useState } from 'react';
import { ActiveMenu } from '../types';
import { UserRole, isMenuAllowed, getRoleMeta, setCurrentRole } from '../utils/rbac';
import { PanelLeftClose, Shield, ChevronDown, Lock, ChevronRight } from 'lucide-react';
import { SyncStatus } from '../utils/cloudSync';
import { useLanguage } from '../utils/i18n';
import { getProfileInitials } from '../utils/profileAvatar';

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
  authSessionRole?: UserRole;
  loggedInUserId?: string;
  onChangeRole?: (role: UserRole) => void;
  onOpenRoleModal?: () => void;
  onExitToNormalMode?: () => void;
  onOpenProfile?: () => void;
  profileName?: string;
  profileAvatarUrl?: string | null;
}

interface ClusterMenuItem {
  id: ActiveMenu;
  labelKey: string;
  defaultLabel: string;
  icon: string;
  matchMenus: ActiveMenu[];
  isSubItem?: boolean;
}

interface MenuCluster {
  id: string;
  titleKey: string;
  defaultTitle: string;
  items: ClusterMenuItem[];
}

const MENU_CLUSTERS: MenuCluster[] = [
  {
    id: 'eksekutif',
    titleKey: 'cluster_eksekutif',
    defaultTitle: 'EKSEKUTIF',
    items: [
      {
        id: 'dashboard',
        labelKey: 'nav_dashboard',
        defaultLabel: 'Dashboard',
        icon: 'fa-solid fa-chart-pie',
        matchMenus: ['dashboard', 'water_fmcg'],
      },
      {
        id: 'admin-dokumen',
        labelKey: 'nav_manager',
        defaultLabel: 'Manager',
        icon: 'fa-solid fa-chart-line',
        matchMenus: ['admin-dokumen', 'piutang'],
      },
    ],
  },
  {
    id: 'penjualan',
    titleKey: 'cluster_penjualan',
    defaultTitle: 'PENJUALAN B2B',
    items: [
      {
        id: 'kepala-toko',
        labelKey: 'nav_sales_order',
        defaultLabel: 'Sales Order',
        icon: 'fa-solid fa-store',
        matchMenus: ['kepala-toko', 'order', 'maps-pelanggan'],
      },
      {
        id: 'kanvaser',
        labelKey: 'nav_sales_kanvas',
        defaultLabel: 'Sales & Kanvas',
        icon: 'fa-solid fa-person-walking-luggage',
        matchMenus: ['kanvaser', 'driver-mobile'],
      },
    ],
  },
  {
    id: 'logistik',
    titleKey: 'cluster_logistik',
    defaultTitle: 'LOGISTIK & GUDANG',
    items: [
      {
        id: 'kepala-gudang',
        labelKey: 'nav_kepala_gudang',
        defaultLabel: 'Kepala Gudang',
        icon: 'fa-solid fa-boxes-stacked',
        matchMenus: ['kepala-gudang', 'armada', 'sirkulasi-galon'],
      },
      {
        id: 'master-data',
        labelKey: 'nav_master_sku',
        defaultLabel: 'Master SKU, Batch & Harga',
        icon: 'fa-solid fa-tags',
        matchMenus: ['master-data'],
        isSubItem: true,
      },
    ],
  },
  {
    id: 'keuangan',
    titleKey: 'cluster_keuangan',
    defaultTitle: 'KEUANGAN & SDM',
    items: [
      {
        id: 'finance-akuntansi',
        labelKey: 'nav_finance',
        defaultLabel: 'Finance & Akuntansi',
        icon: 'fa-solid fa-scale-balanced',
        matchMenus: ['finance-akuntansi'],
      },
      {
        id: 'kasir',
        labelKey: 'nav_ar_penagihan',
        defaultLabel: 'AR & Penagihan',
        icon: 'fa-solid fa-file-invoice-dollar',
        matchMenus: ['kasir', 'whatsapp'],
      },
      {
        id: 'hr',
        labelKey: 'nav_hrd',
        defaultLabel: 'HRD',
        icon: 'fa-solid fa-users-gear',
        matchMenus: ['hr'],
      },
      {
        id: 'settings',
        labelKey: 'nav_pengaturan',
        defaultLabel: 'Pengaturan',
        icon: 'fa-solid fa-gear',
        matchMenus: ['settings'],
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
  authSessionRole,
  loggedInUserId,
  onChangeRole,
  onOpenProfile,
  profileName,
  profileAvatarUrl = null,
  activeOrdersCount = 0,
}) => {
  const { t } = useLanguage();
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

  const resolveEffectiveUserRole = (rawRole?: UserRole | string): UserRole => {
    const normalizedRoleStr = (rawRole || 'CASHIER').toString().toLowerCase().trim();
    if (normalizedRoleStr === 'kasir' || normalizedRoleStr === 'cashier') return 'CASHIER';
    if (normalizedRoleStr === 'kanvaser' || normalizedRoleStr === 'sales') return 'KANVASER';
    if (normalizedRoleStr === 'gudang' || normalizedRoleStr === 'warehouse') return 'GUDANG';
    if (normalizedRoleStr === 'finance' || normalizedRoleStr === 'ar') return 'FINANCE';
    if (normalizedRoleStr === 'hrd') return 'HRD';
    if (normalizedRoleStr === 'owner') return 'OWNER';
    if (normalizedRoleStr === 'manager') return 'MANAGER';
    if (normalizedRoleStr === 'super_admin' || normalizedRoleStr === 'developer') return 'SUPER_ADMIN';
    return (rawRole as UserRole) || 'CASHIER';
  };

  const isRootSuperAdmin =
    authSessionRole === 'SUPER_ADMIN' || authSessionRole === 'DEVELOPER';

  // Non-Superadmin sessions are strictly locked to authSessionRole from server login
  const effectiveRole = isRootSuperAdmin
    ? resolveEffectiveUserRole(currentRole)
    : resolveEffectiveUserRole(authSessionRole || currentRole);

  const isItemUnlocked = (id: ActiveMenu): boolean => {
    return isMenuAllowed(id, effectiveRole);
  };

  const handleRoleSelect = (role: UserRole) => {
    if (!isRootSuperAdmin) {
      setIsRoleDropdownOpen(false);
      return;
    }
    setCurrentRole(role);
    onChangeRole?.(role);
    setIsRoleDropdownOpen(false);
  };

  const roleMeta = getRoleMeta(effectiveRole);

  return (
    <aside
      id="jacs-sidebar"
      className={`bg-slate-950/95 border-r border-slate-800/80 flex flex-col h-screen max-h-screen shrink-0 overflow-hidden backdrop-blur-xl z-30 select-none transition-all duration-300 ease-in-out [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 ${
        isCollapsed ? 'w-16' : 'w-64 lg:w-72'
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
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-500 via-blue-500 to-emerald-500 p-[1.5px] shadow-[0_0_12px_rgba(6,182,212,0.35)] shrink-0 flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 [body.light-theme_&]:bg-white rounded-[6px] flex flex-col items-center justify-center leading-none">
                <span className="text-[11px] font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-emerald-400 font-mono tracking-tighter">
                  PTCH
                </span>
                <span className="text-[6px] font-bold text-cyan-400 tracking-widest uppercase">
                  HUB
                </span>
              </div>
            </div>
          )}
          {!isCollapsed && (
            <div className="truncate">
              <h1 className="text-xs font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-emerald-400 [body.light-theme_&]:from-cyan-700 [body.light-theme_&]:via-sky-700 [body.light-theme_&]:to-emerald-700 leading-tight">
                PT CAKRAWALA HALILINTAR
              </h1>
              <p className="text-[9px] text-cyan-300 [body.light-theme_&]:text-cyan-800 font-mono tracking-wider uppercase font-extrabold">
                OMNIFLOW HUB
              </p>
            </div>
          )}
        </div>

        {!isCollapsed && onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            title={t('sidebar_collapse_title', 'Ciutkan Sidebar ke Rail Mode')}
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Role Switcher (hanya tampil untuk Superadmin / Root) */}
      {!isCollapsed && isRootSuperAdmin && (
        <div className="px-2.5 py-2 border-b border-slate-800/80 bg-slate-900/60 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 relative">
          <button
            type="button"
            onClick={() => setIsRoleDropdownOpen(!isRoleDropdownOpen)}
            className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-sky-500 text-xs text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 transition-all duration-200 ease-out shadow-sm active:scale-[0.98] cursor-pointer"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Shield className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-600 shrink-0" />
              <span className="font-mono font-bold text-[10px] truncate">{roleMeta.shortLabel}</span>
            </div>
            <ChevronDown className="w-3 h-3 text-slate-400 [body.light-theme_&]:text-slate-500 shrink-0" />
          </button>

          {isRoleDropdownOpen && (
            <div className="absolute left-2.5 right-2.5 top-full mt-1 bg-slate-900 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 rounded-xl shadow-2xl z-50 p-1.5 space-y-1 text-xs">
              <div className="text-[9px] font-mono font-bold text-slate-400 [body.light-theme_&]:text-slate-500 px-2 py-1 uppercase tracking-wider border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                {t('sidebar_select_role', 'Pilih Peran Aktif (RBAC)')}
              </div>
              {(
                [
                  { role: 'SUPER_ADMIN', labelKey: 'sidebar_role_root', defaultLabel: 'Superadmin (Root)' },
                  { role: 'MANAGER', labelKey: 'sidebar_role_manager', defaultLabel: 'Manager / Owner (Akses Penuh)' },
                  { role: 'KANVASER', labelKey: 'sidebar_role_kanvaser', defaultLabel: 'Sales & Kanvaser' },
                  { role: 'GUDANG', labelKey: 'sidebar_role_gudang', defaultLabel: 'Kepala Gudang' },
                  { role: 'FINANCE', labelKey: 'sidebar_role_finance', defaultLabel: 'Finance & AR' },
                  { role: 'HRD', labelKey: 'sidebar_role_hrd', defaultLabel: 'Staf HRD' },
                  { role: 'CASHIER', labelKey: 'sidebar_role_cashier', defaultLabel: 'Admin Sales' },
                ] as const
              ).map((r) => (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => handleRoleSelect(r.role)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg font-medium transition cursor-pointer flex items-center justify-between ${
                    effectiveRole === r.role
                      ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border-cyan-400'
                      : 'text-slate-300 hover:bg-slate-800 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{t(r.labelKey, r.defaultLabel)}</span>
                  {effectiveRole === r.role && (
                    <span className="text-[9px] font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700">
                      {t('sidebar_active_badge', 'AKTIF')}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4 Klaster Navigasi B2B */}
      <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-3 px-3 space-y-4">
        {MENU_CLUSTERS.map((cluster, clusterIdx) => (
          <div
            key={cluster.id}
            className={
              clusterIdx > 0
                ? 'pt-3 border-t border-slate-800/50 [body.light-theme_&]:border-slate-200/80'
                : ''
            }
          >
            {/* Label Grup Tipis */}
            {!isCollapsed ? (
              <div className="px-2 pb-1.5 text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-500 [body.light-theme_&]:text-slate-500">
                {t(cluster.titleKey, cluster.defaultTitle)}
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
                const itemLabel = t(item.labelKey, item.defaultLabel);
                const showPinBadge = !unlocked;
                const showOrderAlert =
                  item.id === 'kepala-toko' &&
                  typeof activeOrdersCount === 'number' &&
                  activeOrdersCount > 0;

                const handleItemClick = () => {
                  if (!unlocked) return;
                  onSelectMenu(item.id);
                };

                return (
                  <button
                    key={item.id}
                    type="button"
                    id={`nav-item-${item.id}`}
                    disabled={!unlocked}
                    aria-disabled={!unlocked}
                    onClick={handleItemClick}
                    title={
                      !unlocked
                        ? `${itemLabel} (${t('sidebar_locked_role', 'Terkunci sesuai role')})`
                        : isCollapsed
                        ? itemLabel
                        : undefined
                    }
                    className={`relative w-full flex items-center ${
                      isCollapsed ? 'justify-center px-1' : 'justify-between px-3'
                    } py-2 text-xs group transition-all duration-200 ease-out rounded-lg [body.light-theme_&]:rounded-full overflow-hidden ${
                      !unlocked
                        ? 'opacity-40 text-slate-500 cursor-not-allowed bg-transparent pointer-events-auto'
                        : isActive
                        ? 'bg-cyan-500/15 text-cyan-200 font-bold cursor-pointer active:scale-[0.98] [body.light-theme_&]:bg-blue-600 [body.light-theme_&]:text-white [body.light-theme_&]:shadow-sm light-pill-blue'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 cursor-pointer active:scale-[0.98] [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-slate-100 font-medium'
                    }`}
                  >
                    {unlocked && (
                      <span
                        aria-hidden="true"
                        className={`[body.light-theme_&]:hidden absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r-full transition-all duration-200 ease-out origin-center ${
                          isActive
                            ? 'bg-cyan-400 opacity-100 scale-y-100'
                            : 'bg-cyan-400/70 opacity-0 scale-y-0 group-hover:opacity-45 group-hover:scale-y-75'
                        }`}
                      />
                    )}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-lg [body.light-theme_&]:rounded-full flex items-center justify-center text-xs shrink-0 transition-transform duration-200 ease-out ${
                          !unlocked
                            ? 'text-slate-600'
                            : isActive
                            ? 'text-cyan-300 [body.light-theme_&]:text-white group-hover:translate-x-0.5'
                            : 'text-slate-400 group-hover:text-cyan-300 group-hover:translate-x-0.5 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:group-hover:text-slate-900'
                        }`}
                      >
                        <i className={item.icon}></i>
                        {isCollapsed && showOrderAlert && unlocked && (
                          <>
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping opacity-75" />
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-600 border border-slate-950 rounded-full" />
                          </>
                        )}
                      </div>

                      {!isCollapsed && (
                        <span className="tracking-tight truncate text-[11.5px] leading-tight">
                          {itemLabel}
                        </span>
                      )}
                    </div>

                    {!isCollapsed && showPinBadge && (
                      <Lock className="w-3 h-3 text-slate-500 [body.light-theme_&]:text-slate-500 shrink-0" />
                    )}
                    {isCollapsed && showPinBadge && (
                      <Lock className="w-2.5 h-2.5 text-slate-500 absolute bottom-1 right-1" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Footer User Profile (Sinkron: Foto & Nama saja) */}
      {(() => {
        const displayName =
          (profileName && profileName.trim()) ||
          (isRootSuperAdmin ? t('sidebar_superadmin', 'Superadmin') : loggedInUserId || roleMeta.shortLabel);
        const initials = getProfileInitials(displayName);

        if (isCollapsed) {
          return (
            <div className="p-2 border-t border-slate-800/60 [body.light-theme_&]:border-slate-200 flex justify-center shrink-0">
              <button
                id="btn-sidebar-profile-collapsed"
                type="button"
                onClick={onOpenProfile}
                className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-tr from-blue-600 to-cyan-500 border border-slate-700 hover:border-cyan-400 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-blue-500 text-white force-text-white flex items-center justify-center text-xs font-black transition-all cursor-pointer uppercase active:scale-95 shadow-sm"
                title={`Profil Saya (${displayName})`}
              >
                {profileAvatarUrl ? (
                  <img
                    src={profileAvatarUrl}
                    alt={displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </button>
            </div>
          );
        }

        return (
          <button
            id="btn-sidebar-profile"
            type="button"
            onClick={onOpenProfile}
            className="w-full text-left p-3 border-t border-slate-800/60 [body.light-theme_&]:border-slate-200 bg-transparent hover:bg-slate-800/50 [body.light-theme_&]:hover:bg-slate-100 active:scale-[0.98] flex items-center justify-between gap-2 shrink-0 cursor-pointer transition-all duration-200 ease-out group"
            title={`Buka Profil Saya (${displayName})`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {profileAvatarUrl ? (
                <img
                  src={profileAvatarUrl}
                  alt={displayName}
                  className="w-8 h-8 rounded-full object-cover border border-cyan-400/70 [body.light-theme_&]:border-blue-500 shrink-0 group-hover:scale-105 transition-transform duration-200"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white force-text-white text-xs font-black shrink-0 uppercase shadow-sm group-hover:scale-105 transition-transform duration-200">
                  {initials}
                </div>
              )}
              <span className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900 group-hover:text-cyan-300 [body.light-theme_&]:group-hover:text-blue-700 truncate transition-colors">
                {displayName}
              </span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 [body.light-theme_&]:text-slate-400 [body.light-theme_&]:group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        );
      })()}
    </aside>
  );
};

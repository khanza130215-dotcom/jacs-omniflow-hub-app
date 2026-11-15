import React, { useState } from 'react';
import { ActiveMenu } from '../types';
import { UserRole } from '../utils/rbac';
import { PanelLeftClose } from 'lucide-react';
import { SyncStatus } from '../utils/cloudSync';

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
  isPiutangUnlocked?: boolean;
  currentRole?: UserRole;
  onOpenRoleModal?: () => void;
  onExitToNormalMode?: () => void;
}

interface MainMenuItemConfig {
  id: ActiveMenu;
  label: string;
  icon: string;
  color: string;
  isDividerBefore?: boolean;
  matchMenus: ActiveMenu[];
}

const MAIN_MENU_ITEMS: MainMenuItemConfig[] = [
  {
    id: 'dashboard',
    label: 'DASHBOARD',
    icon: 'fa-solid fa-chart-pie',
    color: '#00e5ff',
    matchMenus: ['dashboard', 'water_fmcg'],
  },
  {
    id: 'admin-dokumen',
    label: 'MANAGER',
    icon: 'fa-solid fa-chart-line',
    color: '#f43f5e',
    matchMenus: ['admin-dokumen', 'piutang'],
  },
  {
    id: 'kepala-toko',
    label: 'KEPALA TOKO',
    icon: 'fa-solid fa-store',
    color: '#06b6d4',
    matchMenus: ['kepala-toko', 'order', 'maps-pelanggan'],
  },
  {
    id: 'hr',
    label: 'HRD',
    icon: 'fa-solid fa-users-gear',
    color: '#a855f7',
    matchMenus: ['hr'],
  },
  {
    id: 'kepala-gudang',
    label: 'KEPALA GUDANG',
    icon: 'fa-solid fa-boxes-stacked',
    color: '#fb923c',
    matchMenus: ['kepala-gudang', 'armada', 'master-data', 'sirkulasi-galon'],
  },
  {
    id: 'kasir',
    label: 'KASIR',
    icon: 'fa-solid fa-cash-register',
    color: '#10b981',
    matchMenus: ['kasir', 'whatsapp'],
  },
  {
    id: 'kanvaser',
    label: 'KANVASER',
    icon: 'fa-solid fa-person-walking-luggage',
    color: '#0ea5e9',
    matchMenus: ['kanvaser', 'driver-mobile'],
  },
  {
    id: 'super-admin',
    label: 'SUPER ADMIN',
    icon: 'fa-solid fa-shield-halved',
    color: '#e11d48',
    isDividerBefore: true,
    matchMenus: ['super-admin'],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeMenu,
  onSelectMenu,
  logoUrl,
  isCollapsed = false,
  onToggleCollapse,
  isManagerUnlocked = false,
  isKepalaTokoUnlocked = false,
  isHrdUnlocked = false,
  isKepalaGudangUnlocked = false,
  isSuperAdminUnlocked = false,
  isKasirUnlocked = false,
  isKanvaserUnlocked = false,
  activeOrdersCount = 0,
  currentRole = 'CASHIER',
}) => {
  const [imgError, setImgError] = useState(false);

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

  const isRootBypassed =
    currentRole === 'DEVELOPER' || currentRole === 'SUPER_ADMIN' || isSuperAdminUnlocked;

  const getMenuBadge = (item: MainMenuItemConfig) => {
    if (item.id === 'dashboard') {
      return '🔓 AKTIF';
    }
    if (item.id === 'admin-dokumen') {
      return isRootBypassed || isManagerUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    if (item.id === 'kepala-toko') {
      return isRootBypassed || isKepalaTokoUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    if (item.id === 'hr') {
      return isRootBypassed || isHrdUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    if (item.id === 'kepala-gudang') {
      return isRootBypassed || isKepalaGudangUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    if (item.id === 'kasir') {
      return isRootBypassed || isKasirUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    if (item.id === 'kanvaser') {
      return isRootBypassed || isKanvaserUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    if (item.id === 'super-admin') {
      return isRootBypassed || isSuperAdminUnlocked ? '🔓 AKTIF' : '🔒 PIN';
    }
    return undefined;
  };

  return (
    <aside
      id="jacs-sidebar"
      className={`bg-slate-950/95 border-r border-slate-800/80 flex flex-col h-screen max-h-screen shrink-0 backdrop-blur-xl z-30 select-none transition-all duration-300 ease-in-out [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 ${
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
              className="w-10 h-10 object-contain rounded-lg shrink-0 border border-slate-700/60 [body.light-theme_&]:border-slate-300 bg-slate-900/60 [body.light-theme_&]:bg-white p-0.5 shadow-sm"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-500 via-orange-500 to-blue-600 p-[1.5px] shadow-[0_0_12px_rgba(245,158,11,0.35)] shrink-0 flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 [body.light-theme_&]:bg-white rounded-[6px] flex flex-col items-center justify-center leading-none">
                <span className="text-[12px] font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-orange-400 to-cyan-400 font-mono tracking-tighter">
                  JacS
                </span>
                <span className="text-[6.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-500 tracking-widest uppercase">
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
            onClick={onToggleCollapse}
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 transition-colors cursor-pointer"
            title="Ciutkan Sidebar ke Rail Mode"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 7 Menu Utama Saja - Bersih & Compact */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-2 space-y-1.5">
        {MAIN_MENU_ITEMS.map((item) => {
          const isActive = item.matchMenus.includes(activeMenu);
          const badge = getMenuBadge(item);
          const isAlert =
            badge &&
            badge.includes('Baru') &&
            typeof activeOrdersCount === 'number' &&
            activeOrdersCount > 0;

          return (
            <React.Fragment key={item.id}>
              {item.isDividerBefore && (
                <div className="pt-2 pb-1 px-1">
                  <div className="border-t border-slate-800/80 [body.light-theme_&]:border-slate-300" />
                </div>
              )}

              <button
                type="button"
                id={`nav-item-${item.id}`}
                onClick={() => onSelectMenu(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`w-full flex items-center ${
                  isCollapsed ? 'justify-center px-1' : 'justify-between px-2.5'
                } py-2 text-xs font-bold group cursor-pointer transition-all duration-150 rounded-xl border-[1.5px] ${
                  isActive
                    ? 'border-slate-700/80 border-l-4 border-l-cyan-500 bg-cyan-500/15 text-cyan-300 font-black shadow-[0_0_15px_rgba(6,182,212,0.45)] [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-cyan-950 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:border-l-cyan-500'
                    : 'border-slate-800/80 [body.light-theme_&]:border-slate-200 text-slate-400 [body.light-theme_&]:text-slate-700 hover:text-cyan-200 [body.light-theme_&]:hover:text-cyan-950 hover:bg-slate-900/90 [body.light-theme_&]:hover:bg-sky-50 hover:border-l-4 hover:border-l-cyan-500 hover:border-cyan-500/50 [body.light-theme_&]:hover:border-cyan-400'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Icon Container */}
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 transition-all duration-150 relative ${
                      isActive
                        ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/60 shadow-[0_0_10px_rgba(6,182,212,0.4)] [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-800'
                        : 'bg-slate-900/80 text-slate-400 border border-slate-800 group-hover:text-cyan-300 group-hover:border-cyan-400/40 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200'
                    }`}
                  >
                    <i className={item.icon}></i>
                    {isCollapsed && isAlert && (
                      <>
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping opacity-75" />
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-600 border border-slate-950 rounded-full" />
                      </>
                    )}
                  </div>

                  {!isCollapsed && (
                    <span className="tracking-wide truncate text-[11.5px] font-extrabold uppercase leading-tight">
                      {item.label}
                    </span>
                  )}
                </div>

                {!isCollapsed && badge && (
                  <span
                    className={`text-[9px] font-mono font-extrabold px-1.5 py-0.2 rounded-full shrink-0 tracking-wide border transition-all ${
                      isAlert
                        ? 'bg-rose-600 text-white border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.65)] animate-pulse'
                        : isActive
                        ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/60 shadow-[0_0_8px_rgba(6,182,212,0.4)]'
                        : 'bg-slate-900/80 text-slate-400 border-slate-700/80 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:border-slate-300'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </nav>
    </aside>
  );
};

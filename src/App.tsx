/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ActiveMenu,
  OrderItem,
  CustomerMasterItem,
  CommissionSchemeConfig,
  ArmadaItem,
  StoreMapItem,
  NewCustomerOnTheRoadInput,
  ReceivableItem,
  ProductMasterItem,
  DispatchAssignment,
  StoreRegistrationSubmission,
  OrderStatus,
  PriceTier,
  InboundDropItem,
  PurchaseOrderItem,
  PosCartItem,
} from './types';
import { BYPASS_ALL_PIN } from './config/featureFlags';
import {
  METRIC_CARDS,
} from './data/mockData';
import { useOmniFlow } from './context/OmniFlowContext';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { MyProfileModal } from './components/MyProfileModal';
import { WarpTunnelScreensaver } from './components/WarpTunnelScreensaver';
import {
  useIdleTimer,
  ScreensaverTimeoutOption,
  readScreensaverTimeoutOption,
  saveScreensaverTimeoutOption,
  parseScreensaverTimeoutMs,
} from './hooks/useIdleTimer';
import { DashboardView } from './components/DashboardView';
import { OrderView } from './components/OrderView';
import { MapsPelangganView } from './components/MapsPelangganView';
import { KepalaTokoModule } from './components/toko/KepalaTokoModule';
import { KepalaGudangModule } from './components/gudang/KepalaGudangModule';
import { KasirHubModule } from './components/kasir/KasirHubModule';
import { DriverMobileView } from './components/DriverMobileView';
import { KanvaserFieldModule } from './components/kanvaser/KanvaserFieldModule';
import { MasterDataView } from './components/MasterDataView';
import { ArmadaView } from './components/ArmadaView';
import { SirkulasiGalonView } from './components/SirkulasiGalonView';
import { KasirView } from './components/KasirView';
import { KeuanganView } from './components/KeuanganView';
import { FinanceAccountingView } from './components/FinanceAccountingView';
import { PiutangView } from './components/PiutangView';
import { WhatsAppView } from './components/WhatsAppView';
import { HrView } from './components/HrView';
import { HrdPayrollModule } from './components/hrd/HrdPayrollModule';
import { AdminDokumenView } from './components/AdminDokumenView';
import { ExecutiveManagerView } from './components/ExecutiveManagerView';
import { SuperAdminView } from './components/SuperAdminView';
import { SuperAdminDashboard } from './components/admin/SuperAdminDashboard';
import { SuperAdminModule } from './components/admin/SuperAdminModule';
import { InitialSetupWizardModal } from './components/admin/InitialSetupWizardModal';
import { ManagerPinModal } from './components/ManagerPinModal';
import { SuperAdminPinModal } from './components/SuperAdminPinModal';
import { hasMasterSuperAdmin, getMasterSuperAdmin } from './utils/rootAuthority';
import { AboutAppModal } from './components/AboutAppModal';
import { SettlementModal } from './components/SettlementModal';
import { OrderModal } from './components/OrderModal';
import { CodeExportModal } from './components/CodeExportModal';
import { PurchaseOrderModal } from './components/PurchaseOrderModal';
import { BongkarMuatModal } from './components/BongkarMuatModal';
import { getGasWebhookUrl, triggerGasWebhook, isValidGasUrl, SyncStatus } from './utils/cloudSync';
import { LanguageProvider } from './utils/i18n';
import { UserRole, getCurrentRole, setCurrentRole, isMenuAllowed, getAllowedMenus } from './utils/rbac';
import { RoleSwitcherModal } from './components/RoleSwitcherModal';
import { AccessRestrictedView } from './components/AccessRestrictedView';
import { WaterFmcgArchitectureView } from './components/WaterFmcgArchitectureView';
import { SettingsView } from './components/SettingsView';
import { BottomNavigation } from './components/BottomNavigation';
import { LoginView, AuthenticatedSession } from './components/LoginView';
import {
  isMaintenanceModeEnabled,
  MAINTENANCE_MODE_EVENT,
} from './utils/runtimeErrorLog';

const applyThemeToDom = (dark: boolean) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const body = document.body;
  if (dark) {
    root.classList.add('dark');
    root.classList.remove('light');
    root.setAttribute('data-theme', 'dark');
    body.classList.remove('light-theme');
  } else {
    root.classList.remove('dark');
    root.classList.add('light');
    root.setAttribute('data-theme', 'light');
    body.classList.add('light-theme');
  }
};

export default function App() {
  const [screensaverTimeoutOption, setScreensaverTimeoutOption] = useState<ScreensaverTimeoutOption>(
    () => readScreensaverTimeoutOption()
  );
  const { isIdle, resetIdle, triggerIdle } = useIdleTimer(
    parseScreensaverTimeoutMs(screensaverTimeoutOption)
  );
  const handleChangeScreensaverTimeout = (nextOption: ScreensaverTimeoutOption) => {
    setScreensaverTimeoutOption(nextOption);
    saveScreensaverTimeoutOption(nextOption);
  };
  useEffect(() => {
    const syncScreensaverPreference = (e: StorageEvent) => {
      if (e.key === null || e.key === 'jacs_screensaver_timeout') {
        setScreensaverTimeoutOption(readScreensaverTimeoutOption());
      }
    };
    window.addEventListener('storage', syncScreensaverPreference);
    return () => window.removeEventListener('storage', syncScreensaverPreference);
  }, []);
  const [authSession, setAuthSession] = useState<AuthenticatedSession | null>(null);
  const [settingsInitialTab, setSettingsInitialTab] = useState<
    'general' | 'maintenance' | 'ai-maintenance' | 'accounts-pin'
  >('general');
  const [isMaintenanceMode, setIsMaintenanceMode] = useState<boolean>(() =>
    isMaintenanceModeEnabled()
  );

  useEffect(() => {
    const syncMaint = () => setIsMaintenanceMode(isMaintenanceModeEnabled());
    window.addEventListener(MAINTENANCE_MODE_EVENT, syncMaint);
    window.addEventListener('storage', syncMaint);
    return () => {
      window.removeEventListener(MAINTENANCE_MODE_EVENT, syncMaint);
      window.removeEventListener('storage', syncMaint);
    };
  }, []);
  const [currentRole, setCurrentRoleState] = useState<UserRole>(() => getCurrentRole());
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [isMyProfileOpen, setIsMyProfileOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<{ fullName: string; avatarUrl: string | null }>({
    fullName: '',
    avatarUrl: null,
  });
  const [activeMenu, setActiveMenu] = useState<ActiveMenu>('dashboard');
  const [activeCardId, setActiveCardId] = useState<string>('galon');

  const isRootSession =
    authSession?.role === 'SUPER_ADMIN' || authSession?.role === 'DEVELOPER';
  const effectiveRole: UserRole = authSession
    ? isRootSession
      ? currentRole
      : authSession.role
    : currentRole;

  const effectiveRoleRef = useRef<UserRole>(effectiveRole);
  useEffect(() => {
    effectiveRoleRef.current = effectiveRole;
  }, [effectiveRole]);

  // Strict RBAC guard: otomatis arahkan akun non-root ke menu yang diizinkan jika berada di menu terlarang
  useEffect(() => {
    if (!authSession || isRootSession) return;
    if (!isMenuAllowed(activeMenu, effectiveRole)) {
      const allowed = getAllowedMenus(effectiveRole);
      const fallback: ActiveMenu = allowed.includes('dashboard')
        ? 'dashboard'
        : allowed[0] || 'kanvaser';
      if (fallback !== activeMenu) {
        setActiveMenu(fallback);
      }
    }
  }, [authSession, isRootSession, activeMenu, effectiveRole]);

  useEffect(() => {
    const handleRoleChange = () => {
      if (authSession && !isRootSession) {
        setCurrentRoleState(authSession.role);
        return;
      }
      const updatedRole = getCurrentRole();
      setCurrentRoleState(updatedRole);
    };
    window.addEventListener('user_role_changed', handleRoleChange);
    return () => window.removeEventListener('user_role_changed', handleRoleChange);
  }, [authSession, isRootSession]);

  // Sinkronisasi otomatis foto profil & nama/label pengguna dari backend (Supabase)
  useEffect(() => {
    if (!authSession?.token) {
      setUserProfile({ fullName: '', avatarUrl: null });
      return;
    }
    let cancelled = false;
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${authSession.token}` },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled || !ok || !data?.user) return;
        setUserProfile({
          fullName:
            typeof data.user.fullName === 'string' && data.user.fullName.trim()
              ? data.user.fullName.trim()
              : authSession.userId,
          avatarUrl:
            typeof data.user.avatarUrl === 'string' && data.user.avatarUrl.trim()
              ? data.user.avatarUrl.trim()
              : null,
        });
      })
      .catch(() => {
        // Keep current fallback identity
      });
    return () => {
      cancelled = true;
    };
  }, [authSession?.token, authSession?.userId]);

  // Auto-scroll ke bagian atas saat tab navigasi berubah
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  }, [activeMenu]);

  const { state, dispatch } = useOmniFlow();
  const {
    products,
    customers,
    purchaseOrders,
    deliveryNotes: orders,
    invoices: kasirTransactions,
    piutang: receivables,
    armada: armadaList,
    employees,
    gallonCirculation,
    storeMapLocations,
    storeSubmissions,
    inboundDrops,
    dispatchAssignments,
    commissionConfig,
    driverSetoran,
    allowMultiDrop,
    dailyReconciliationAddedCash,
  } = state;

  const handleToggleMultiDrop = () => {
    const next = !allowMultiDrop;
    dispatch({ type: 'TOGGLE_MULTI_DROP' });
    showToast(
      next
        ? '🔓 Saklar Darurat: Mode Multi-Drop DIAKTIFKAN. Supir diizinkan membawa >1 antaran sekaligus!'
        : '🔒 Regulasi Antaran Tunggal KEMBALI DIAKTIFKAN: 1 Supir = 1 Antaran Aktif'
    );
  };

  const [isSettlementModalOpen, setIsSettlementModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('jacs_logo_url') ?? '/assets/logo-jacs-enterprise.png';
    } catch {
      return '/assets/logo-jacs-enterprise.png';
    }
  });

  const handleUpdateLogoUrl = (newUrl: string) => {
    const trimmed = newUrl.trim();
    setLogoUrl(trimmed);
    try {
      localStorage.setItem('jacs_logo_url', trimmed);
    } catch {
      // ignore
    }
  };
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => {
    return isValidGasUrl(getGasWebhookUrl()) ? 'synced' : 'offline';
  });
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [orderModalMode, setOrderModalMode] = useState<'B2C' | 'B2B'>('B2C');
  const [prefillOrderForKasir, setPrefillOrderForKasir] = useState<OrderItem | null>(null);
  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [isBongkarModalOpen, setIsBongkarModalOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    let dark = true;
    try {
      const saved = localStorage.getItem('jacs_theme');
      if (saved === 'light') dark = false;
    } catch {
      // ignore
    }
    applyThemeToDom(dark);
    return dark;
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isManagerUnlocked, setIsManagerUnlocked] = useState(false);
  const [isKepalaTokoUnlocked, setIsKepalaTokoUnlocked] = useState(false);
  const [isHrdUnlocked, setIsHrdUnlocked] = useState(false);
  const [isKepalaGudangUnlocked, setIsKepalaGudangUnlocked] = useState(false);
  const [isManagerPinModalOpen, setIsManagerPinModalOpen] = useState(false);
  const [isKasirUnlocked, setIsKasirUnlocked] = useState(false);
  const [isPiutangUnlocked, setIsPiutangUnlocked] = useState(false);
  const [isFinanceUnlocked, setIsFinanceUnlocked] = useState(false);
  const [isKanvaserUnlocked, setIsKanvaserUnlocked] = useState(false);
  const [modulePinTarget, setModulePinTarget] = useState<'manager' | 'kepalatoko' | 'hrd' | 'gudang' | 'kasir' | 'piutang' | 'finance' | 'kanvaser' | 'superadmin' | null>(null);
  const [isSuperAdminUnlocked, setIsSuperAdminUnlocked] = useState<boolean>(false);
  const [isSuperAdminPinModalOpen, setIsSuperAdminPinModalOpen] = useState(false);
  const [isFirstRunWizardOpen, setIsFirstRunWizardOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleConfirmPO = (po: PurchaseOrderItem) => {
    dispatch({ type: 'ADD_PURCHASE_ORDER', payload: po });
    showToast(`📤 Purchase Order #${po.poNumber} berhasil diterbitkan & dikirim via WA ke ${po.supplier}`);
  };

  const handleConfirmBongkar = (dropData: {
    sjNumber: string;
    supplier: string;
    filledGallonsIn: number;
    emptyGallonsExchanged: number;
    dusKemasanIn: number;
    selectedSkuId?: string;
    driverName?: string;
    vehiclePlate?: string;
    itemsDescription: string;
    picWarehouse?: string;
    notes?: string;
  }) => {
    const newDrop: InboundDropItem = {
      id: `DROP-${Date.now().toString().slice(-4)}`,
      sjNumber: dropData.sjNumber,
      supplier: dropData.supplier,
      date: new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
      driverName: dropData.driverName || 'Supir Pabrik',
      vehiclePlate: dropData.vehiclePlate || 'Truk Logistik',
      filledGallonsIn: dropData.filledGallonsIn,
      emptyGallonsExchanged: dropData.emptyGallonsExchanged,
      dusKemasanIn: dropData.dusKemasanIn,
      itemsDescription: dropData.itemsDescription,
      status: 'SELESAI_BONGKAR',
      picWarehouse: dropData.picWarehouse || 'Ahmad Fauzi (Staf Tabung)',
    };

    dispatch({ type: 'CONFIRM_BONGKAR_MUAT', payload: { drop: newDrop, selectedSkuId: dropData.selectedSkuId } });

    if (getGasWebhookUrl()) {
      triggerGasWebhook('bongkar_muat', {
        drop: newDrop,
        updatedStock: products.map((item) => ({ id: item.id, name: item.name, stock: item.stock })),
      }).then((res) => {
        if (res.success) {
          setSyncStatus('synced');
        }
      });
    }

    showToast(
      `✅ Konfirmasi Bongkar #${newDrop.sjNumber}: +${dropData.filledGallonsIn} Tabung Terisi, Tukar ${dropData.emptyGallonsExchanged} Kosong. Stok bertambah & E-Warning dinormalkan!`
    );
  };

  const handlePayReceivable = (id: string, amountPaid: number, note?: string) => {
    const target = receivables.find((r) => r.id === id);
    if (!target) return;

    dispatch({ type: 'PAY_PIUTANG', payload: { id, amountPaid, note } });

    if (getGasWebhookUrl()) {
      triggerGasWebhook('pay_receivable', {
        receivable: {
          ...target,
          amount: Math.max(0, target.amount - amountPaid),
          status: target.amount - amountPaid <= 0 ? 'LUNAS' : target.status,
        },
        amountPaid,
        note,
      }).then((res) => {
        setSyncStatus(res.success ? 'synced' : 'offline');
      });
    }

    showToast(`✅ Pelunasan Rp ${amountPaid.toLocaleString('id-ID')} untuk ${target.customerName} berhasil dibukukan! Status diupdate LUNAS & masuk ke Kas Harian.`);
  };

  const handleAddReceivable = (newReceivable: ReceivableItem) => {
    dispatch({ type: 'ADD_PIUTANG', payload: newReceivable });
    showToast(
      `⏳ Piutang baru Rp ${newReceivable.amount.toLocaleString('id-ID')} (${newReceivable.customerName}) tercatat di modul Piutang Toko!`
    );
  };

  const handleCollectTempoFromDriver = (
    receivableId: string,
    amount: number,
    driverName: string,
    notes?: string
  ) => {
    const target = receivables.find((r) => r.id === receivableId);
    const targetName = target ? target.customerName : 'Toko Mitra';

    dispatch({
      type: 'COLLECT_TEMPO_FROM_DRIVER',
      payload: { receivableId, amount, driverName, notes },
    });

    showToast(
      `💰 Setoran Tempo Rp ${amount.toLocaleString('id-ID')} dari ${targetName} diterima supir ${driverName}! Piutang otomatis berkurang di Admin.`
    );
  };

  const handleAddArmada = (newArmada: ArmadaItem) => {
    dispatch({ type: 'ADD_ARMADA', payload: newArmada });
    showToast(`Armada baru [${newArmada.plateNumber}] ${newArmada.vehicleType} berhasil didaftarkan`);
  };

  const handleUpdateArmada = (updatedArmada: ArmadaItem) => {
    dispatch({ type: 'UPDATE_ARMADA', payload: updatedArmada });
    showToast(`Status/muatan armada ${updatedArmada.plateNumber} diperbarui`);
  };

  const handleUpdateDispatchAssignment = (updated: DispatchAssignment) => {
    dispatch({ type: 'UPDATE_DISPATCH_ASSIGNMENT', payload: updated });
    showToast(
      `Penugasan unit: ${updated.driverName} ditugaskan membawa [${updated.vehicleName} ${updated.vehiclePlate}]`
    );
  };

  const handleUpdateCommissionConfig = (newConfig: CommissionSchemeConfig) => {
    dispatch({ type: 'UPDATE_COMMISSION_CONFIG', payload: newConfig });
    showToast('Skema tarif dasar komisi produk & pembagian berjenjang diperbarui!');
  };

  // Idle Auto-Lock (5 minutes of inactivity locks all operational modules)
  useEffect(() => {
    let idleTimer: NodeJS.Timeout;
    const resetIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        setIsManagerUnlocked(false);
        setIsKepalaTokoUnlocked(false);
        setIsHrdUnlocked(false);
        setIsKepalaGudangUnlocked(false);
        setIsKasirUnlocked(false);
        setIsPiutangUnlocked(false);
        setIsFinanceUnlocked(false);
        setIsKanvaserUnlocked(false);
        setIsSuperAdminUnlocked(false);
        const allowed = getAllowedMenus(effectiveRoleRef.current);
        setActiveMenu(allowed.includes('dashboard') ? 'dashboard' : allowed[0] || 'dashboard');
        showToast('🔒 Sesi otomatis dikunci karena tidak ada aktivitas selama 5 menit (Idle Auto-Lock).');
      }, 5 * 60 * 1000);
    };

    const events = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetIdle));
    resetIdle();

    return () => {
      clearTimeout(idleTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetIdle));
    };
  }, []);

  // Anti-Data Extraction / Shortcut Interceptor
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;
      if (
        (isCtrlOrCmd && (e.key === 'p' || e.key === 's' || e.key === 'u' || e.key === 'P' || e.key === 'S' || e.key === 'U')) ||
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.key === 'J' || e.key === 'j' || e.key === 'C' || e.key === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        showToast('🔒 Pengambilan & ekspor data dinonaktifkan pada Mode Showcase Publik');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const pendingGudangMenuRef = useRef<ActiveMenu | null>(null);

  // Protect all operational menus with RBAC & PIN
  const handleSelectMenu = (menu: ActiveMenu) => {
    if (menu === activeMenu) return;
    if (menu !== 'settings') {
      setSettingsInitialTab('general');
    }

    // Selalu reset status unlock Superadmin saat pindah dari/ke menu Superadmin (no auto-unlock)
    if (menu === 'super-admin' || activeMenu === 'super-admin') {
      setIsSuperAdminUnlocked(false);
      try {
        sessionStorage.removeItem('jacs_superadmin_unlocked');
      } catch {}
    }

    if (menu === 'super-admin') {
      if (!isRootSession) {
        showToast('🔒 Menu Super Admin hanya tersedia untuk akun Superadmin (Root).');
        return;
      }
      setActiveMenu('super-admin');
      return;
    }

    if (!isMenuAllowed(menu, effectiveRole)) {
      showToast('🔒 Menu terkunci sesuai hak akses role Anda.');
      return;
    }

    if (BYPASS_ALL_PIN) {
      setActiveMenu(menu);
      if (menu === 'kasir') {
        window.dispatchEvent(new Event('kasir_hub_refreshed'));
      }
      return;
    }
    const isRootBypassed = effectiveRole === 'DEVELOPER' || effectiveRole === 'SUPER_ADMIN' || isSuperAdminUnlocked;

    if (menu === 'dashboard' || menu === 'water_fmcg') {
      setActiveMenu(menu);
      return;
    }
    if ((menu === 'admin-dokumen' || menu === 'piutang') && !isManagerUnlocked && !isRootBypassed) {
      setModulePinTarget('manager');
      return;
    }
    if ((menu === 'kepala-toko' || menu === 'order' || menu === 'maps-pelanggan') && !isKepalaTokoUnlocked && !isRootBypassed) {
      setModulePinTarget('kepalatoko');
      return;
    }
    if (menu === 'hr' && !isHrdUnlocked && !isRootBypassed) {
      setModulePinTarget('hrd');
      return;
    }
    if ((menu === 'kepala-gudang' || menu === 'armada' || menu === 'master-data' || menu === 'sirkulasi-galon') && !isKepalaGudangUnlocked && !isRootBypassed) {
      pendingGudangMenuRef.current = menu;
      setModulePinTarget('gudang');
      return;
    }
    if (menu === 'finance-akuntansi' && !isFinanceUnlocked && !isRootBypassed) {
      setModulePinTarget('finance');
      return;
    }
    if ((menu === 'kasir' || menu === 'whatsapp') && !isKasirUnlocked && !isRootBypassed) {
      setModulePinTarget('kasir');
      return;
    }
    if ((menu === 'kanvaser' || menu === 'driver-mobile') && !isKanvaserUnlocked && !isRootBypassed) {
      setModulePinTarget('kanvaser');
      return;
    }

    setActiveMenu(menu);
    if (menu === 'kasir') {
      setIsSidebarCollapsed(true);
    }
  };

  const handleUnlockModule = (target: string, rememberDevice?: boolean) => {
    if (target === 'manager') {
      setIsManagerUnlocked(true);
      if (rememberDevice) {
        try { localStorage.setItem('jacs_remember_manager_unlocked', 'true'); } catch {}
      }
      setIsManagerPinModalOpen(false);
      setActiveMenu('admin-dokumen');
      showToast('🔓 Otorisasi Manager Berhasil');
    } else if (target === 'kepalatoko') {
      setIsKepalaTokoUnlocked(true);
      if (rememberDevice) {
        try { localStorage.setItem('jacs_remember_kepalatoko_unlocked', 'true'); } catch {}
      }
      setActiveMenu('kepala-toko');
      showToast('🔓 Otorisasi Kepala Toko Berhasil (PIN: 2222)');
    } else if (target === 'hrd') {
      setIsHrdUnlocked(true);
      if (rememberDevice) {
        try { localStorage.setItem('jacs_remember_hrd_unlocked', 'true'); } catch {}
      }
      setActiveMenu('hr');
      showToast('🔓 Otorisasi HRD Berhasil (PIN: 3333)');
    } else if (target === 'gudang') {
      setIsKepalaGudangUnlocked(true);
      if (rememberDevice) {
        try { localStorage.setItem('jacs_remember_gudang_unlocked', 'true'); } catch {}
      }
      const nextGudangMenu = pendingGudangMenuRef.current || 'kepala-gudang';
      pendingGudangMenuRef.current = null;
      setActiveMenu(nextGudangMenu);
      showToast('🔓 Otorisasi Kepala Gudang Berhasil (PIN: 4444)');
    } else if (target === 'kasir') {
      setIsKasirUnlocked(true);
      try {
        sessionStorage.setItem('jacs_session_kasir_unlocked', 'true');
        if (rememberDevice) {
          localStorage.setItem('jacs_remember_kasir_unlocked', 'true');
        }
      } catch {}
      setActiveMenu('kasir');
      setIsSidebarCollapsed(true);
      showToast('🔓 Otorisasi AR / Finance Berhasil (PIN: 5555)');
    } else if (target === 'piutang') {
      setIsPiutangUnlocked(true);
      try {
        sessionStorage.setItem('jacs_session_piutang_unlocked', 'true');
        if (rememberDevice) {
          localStorage.setItem('jacs_remember_piutang_unlocked', 'true');
        }
      } catch {}
      setActiveMenu('piutang');
      showToast('🔓 Otorisasi Buku Piutang Berhasil (PIN: 1234)');
    } else if (target === 'finance') {
      setIsFinanceUnlocked(true);
      try {
        sessionStorage.setItem('jacs_session_finance_unlocked', 'true');
        if (rememberDevice) {
          localStorage.setItem('jacs_remember_finance_unlocked', 'true');
        }
      } catch {}
      setActiveMenu('finance-akuntansi');
      showToast('🔓 Otorisasi Finance & Akuntansi Berhasil (PIN: 7777)');
    } else if (target === 'kanvaser') {
      setIsKanvaserUnlocked(true);
      try {
        sessionStorage.setItem('jacs_session_kanvaser_unlocked', 'true');
        if (rememberDevice) {
          localStorage.setItem('jacs_remember_kanvaser_unlocked', 'true');
        }
      } catch {}
      setActiveMenu('kanvaser');
      showToast('🔓 Otorisasi Kanvaser Berhasil (PIN: 6666)');
    }
    setModulePinTarget(null);
  };

  const handleLockManagerSession = () => {
    setIsManagerUnlocked(false);
    try {
      localStorage.removeItem('jacs_remember_manager_unlocked');
    } catch {}
    setActiveMenu('dashboard');
    showToast('🔒 Sesi Executive Manager Berhasil Dikunci (Auto-Lock Aktif)');
  };

  const handleLockKasirSession = () => {
    setIsKasirUnlocked(false);
    try {
      sessionStorage.removeItem('jacs_session_kasir_unlocked');
      localStorage.removeItem('jacs_remember_kasir_unlocked');
    } catch {}
    setActiveMenu('dashboard');
    showToast('🔒 Sesi Kasir & Admin Berhasil Dikunci');
  };

  const handleLockPiutangSession = () => {
    setIsPiutangUnlocked(false);
    try {
      sessionStorage.removeItem('jacs_session_piutang_unlocked');
      localStorage.removeItem('jacs_remember_piutang_unlocked');
    } catch {}
    setActiveMenu('dashboard');
    showToast('🔒 Sesi Buku Piutang & Tempo Berhasil Dikunci');
  };

  const handleLockFinanceSession = () => {
    setIsFinanceUnlocked(false);
    try {
      sessionStorage.removeItem('jacs_session_finance_unlocked');
      localStorage.removeItem('jacs_remember_finance_unlocked');
    } catch {}
    setActiveMenu('dashboard');
    showToast('🔒 Sesi Finance & Akuntansi Berhasil Dikunci');
  };

  const handleSuperAdminPinSuccess = () => {
    try {
      sessionStorage.setItem('jacs_superadmin_unlocked', 'true');
    } catch {}
    setIsSuperAdminUnlocked(true);
    setIsSuperAdminPinModalOpen(false);
    setActiveMenu('super-admin');
    showToast('🔓 Otorisasi Superadmin Berhasil! Akses Terbuka');
  };

  const handleLockSuperAdminSession = () => {
    try {
      sessionStorage.removeItem('jacs_superadmin_unlocked');
    } catch {}
    setIsSuperAdminUnlocked(false);
    showToast('🔒 Sesi Superadmin Dikunci');
  };

  const handleExitToNormalMode = () => {
    try {
      sessionStorage.removeItem('jacs_superadmin_unlocked');
    } catch {}
    setIsSuperAdminUnlocked(false);
    setIsManagerUnlocked(false);
    setActiveMenu('dashboard');
    showToast('🚪 Sesi Superadmin ditutup. Kembali ke Dashboard Utama.');
  };

  const handleFirstRunWizardComplete = (ownerName: string) => {
    setIsFirstRunWizardOpen(false);
    showToast(`✓ Selamat Datang, ${ownerName}! Otoritas Pemilik Depo (Root Admin) Berhasil Diaktifkan.`);
  };

  const handleOpenOrderModal = (mode: 'B2C' | 'B2B' = 'B2C') => {
    setOrderModalMode(mode);
    setIsOrderModalOpen(true);
  };

  const handleTransferToKasir = (order: OrderItem) => {
    setPrefillOrderForKasir(order);
    handleSelectMenu('kasir');
    showToast(`Order #${order.id} (${order.customerName}) dimuat ke Kasir POS`);
  };

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => !prev);
  };

  useEffect(() => {
    applyThemeToDom(isDarkMode);
    try {
      localStorage.setItem('jacs_theme', isDarkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDarkMode]);

  const handleSetThemeMode = (mode: 'dark' | 'light', silent = false) => {
    const nextDark = mode === 'dark';
    setIsDarkMode(nextDark);
    applyThemeToDom(nextDark);
    try {
      localStorage.setItem('jacs_theme', mode);
    } catch {
      // ignore
    }
    if (!silent) {
      showToast(
        nextDark
          ? 'Beralih ke mode gelap (Dark Neon)'
          : 'Beralih ke mode terang (Light Clean)'
      );
    }
  };

  const toggleTheme = () => {
    handleSetThemeMode(isDarkMode ? 'light' : 'dark');
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Sinkronisasi Master SKU & Batch dengan backend server (/api/sku/* → Supabase)
  const skuHydratedTokenRef = useRef<string | null>(null);
  const skuSkipNextSyncRef = useRef(false);
  const skuLastSyncedJsonRef = useRef<string>('');
  const skuSyncTimerRef = useRef<number | null>(null);
  const skuLastErrorToastRef = useRef<string>('');
  const productsRef = useRef<ProductMasterItem[]>(products);
  productsRef.current = products;

  useEffect(() => {
    const token = authSession?.token;
    if (!token) {
      skuHydratedTokenRef.current = null;
      skuSkipNextSyncRef.current = false;
      skuLastSyncedJsonRef.current = '';
      skuLastErrorToastRef.current = '';
      if (skuSyncTimerRef.current !== null) {
        window.clearTimeout(skuSyncTimerRef.current);
        skuSyncTimerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    fetch('/api/sku', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, status: res.status, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || !data?.success || !Array.isArray(data.products)) return;

        if (data.products.length > 0) {
          skuSkipNextSyncRef.current = true;
          skuHydratedTokenRef.current = token;
          dispatch({ type: 'SET_PRODUCTS', payload: data.products as ProductMasterItem[] });
        } else {
          skuLastSyncedJsonRef.current = JSON.stringify(productsRef.current);
          skuHydratedTokenRef.current = token;
        }
      })
      .catch(() => {
        // Offline / server sementara tidak dapat dijangkau — tetap pakai cache lokal
      });

    return () => {
      cancelled = true;
    };
  }, [authSession?.token, dispatch]);

  useEffect(() => {
    const token = authSession?.token;
    const role = authSession?.role;
    if (!token || !role || skuHydratedTokenRef.current !== token) return;

    const currentJson = JSON.stringify(products);
    if (skuSkipNextSyncRef.current) {
      skuSkipNextSyncRef.current = false;
      skuLastSyncedJsonRef.current = currentJson;
      return;
    }

    const canWriteSku =
      role === 'DEVELOPER' ||
      role === 'SUPER_ADMIN' ||
      role === 'OWNER' ||
      role === 'MANAGER' ||
      role === 'GUDANG';
    if (!canWriteSku) return;

    if (currentJson === skuLastSyncedJsonRef.current) return;

    if (skuSyncTimerRef.current !== null) {
      window.clearTimeout(skuSyncTimerRef.current);
    }

    skuSyncTimerRef.current = window.setTimeout(() => {
      fetch('/api/sku/sync', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ products }),
      })
        .then((res) => res.json().then((data) => ({ ok: res.ok, status: res.status, data })))
        .then(({ ok, status, data }) => {
          if (ok && data?.success) {
            skuLastSyncedJsonRef.current = currentJson;
            skuLastErrorToastRef.current = '';
          } else if (status !== 403) {
            const msg =
              typeof data?.message === 'string' && data.message.trim()
                ? data.message.trim()
                : 'Gagal menyinkronkan data SKU ke server.';
            if (skuLastErrorToastRef.current !== msg) {
              skuLastErrorToastRef.current = msg;
              showToast(`⚠️ ${msg}`);
            }
          }
        })
        .catch(() => {
          const msg = 'Koneksi server SKU terputus. Perubahan tersimpan lokal sementara.';
          if (skuLastErrorToastRef.current !== msg) {
            skuLastErrorToastRef.current = msg;
            showToast(`⚠️ ${msg}`);
          }
        });
    }, 450);

    return () => {
      if (skuSyncTimerRef.current !== null) {
        window.clearTimeout(skuSyncTimerRef.current);
        skuSyncTimerRef.current = null;
      }
    };
  }, [products, authSession?.token, authSession?.role]);

  const handleAddOrder = (newOrder: OrderItem, andTransferToKasir = false) => {
    dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrder });

    if (getGasWebhookUrl()) {
      triggerGasWebhook('new_order', { order: newOrder }).then((res) => {
        setSyncStatus(res.success ? 'synced' : 'offline');
      });
    }

    if (andTransferToKasir) {
      setPrefillOrderForKasir(newOrder);
      handleSelectMenu('kasir');
      showToast(`Order #${newOrder.id} tersimpan & langsung dimuat ke Kasir POS`);
    } else {
      showToast(`Order #${newOrder.id} berhasil ditambahkan untuk ${newOrder.customerName}`);
    }
  };

  const handleAddProduct = (newProduct: ProductMasterItem) => {
    dispatch({ type: 'ADD_PRODUCT', payload: newProduct });
    showToast(`Produk baru [${newProduct.id}] ${newProduct.name} tersimpan di Master SKU & Kasir!`);
  };

  const handleUpdateProducts = (updatedProducts: ProductMasterItem[]) => {
    dispatch({ type: 'SET_PRODUCTS', payload: updatedProducts });
  };

  const handleAddCustomer = (newCustomer: CustomerMasterItem, andAddToMap = true) => {
    dispatch({ type: 'ADD_CUSTOMER', payload: { customer: newCustomer, andAddToMap } });
    showToast(`Pelanggan baru [${newCustomer.id}] ${newCustomer.name} berhasil didaftarkan ke Master Data & Maps!`);
  };

  const handleCreateOrderFromMap = (store: StoreMapItem) => {
    const qty = store.regularQuota || 20;
    const pricePerUnit = store.category === 'Pangkalan Agen' ? 18500 : store.category === 'Toko Grosir' ? 19500 : 21000;
    const newOrder: OrderItem = {
      id: `ORD-MAP-${Math.floor(1000 + Math.random() * 9000)}`,
      customerName: store.name,
      customerType: store.category === 'Rumah Tangga' ? 'Rumah Tangga' : store.category === 'Pangkalan Agen' ? 'Agen / Pangkalan' : 'Toko Kelontong',
      items: `${qty} Galon Aqua 19L (Refill)`,
      totalGalon: qty,
      totalAmount: qty * pricePerUnit,
      deliveryStatus: 'Diproses',
      paymentStatus: 'Tempo / Hutang',
      driver: 'Armada Siaga',
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      phone: store.phone,
      residentialDetail: `${store.address} (Patokan: ${store.landmark})`,
      gallonScheme: 'Tukar Galon',
      priceTier: store.category === 'Pangkalan Agen' ? 'Pangkalan' : store.category === 'Toko Grosir' ? 'Toko' : 'Eceran',
    };
    setPrefillOrderForKasir(newOrder);
    handleSelectMenu('kasir');
    showToast(`Order untuk ${store.name} siap ditransaksikan di Kasir & Admin`);
  };

  const handleUpdateDeliveryStatus = (
    orderId: string,
    status: OrderItem['deliveryStatus']
  ) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    const wasAlreadyDelivered =
      targetOrder?.deliveryStatus === 'Terkirim' || targetOrder?.deliveryStatus === 'SELESAI';
    dispatch({ type: 'UPDATE_DELIVERY_STATUS', payload: { orderId, status } });

    if ((status === 'Terkirim' || status === 'SELESAI') && !wasAlreadyDelivered) {
      const unitsDelivered = targetOrder ? (targetOrder.totalKoli || targetOrder.totalGalon || 1) : 1;
      const matchedEmp = employees.find(
        (e) =>
          (targetOrder?.assignedDriverId && e.id === targetOrder.assignedDriverId) ||
          (targetOrder?.driver &&
            e.name.toLowerCase().replace(/^pak\s+/i, '').includes(targetOrder.driver.toLowerCase().replace(/^pak\s+/i, '').split(' ')[0]))
      );
      const courierRate = Math.round(
        (commissionConfig?.gallonBaseRate || 1000) * ((commissionConfig?.courierSharePercent || 75) / 100)
      );
      const earnedCommission =
        matchedEmp?.incentivePerTrip && matchedEmp.incentivePerTrip > 0
          ? matchedEmp.incentivePerTrip
          : unitsDelivered * courierRate;
      showToast(
        `✓ Surat Jalan ${orderId} Selesai! +1 Rit & Komisi +Rp ${earnedCommission.toLocaleString('id-ID')} otomatis ditambahkan ke ${matchedEmp?.name || targetOrder?.driver || 'Supir'} di HRD.`
      );
    } else if (status === 'Dalam Pengiriman' || status === 'DIANTAR') {
      const units = targetOrder ? (targetOrder.totalKoli || targetOrder.totalGalon || 0) : 0;
      showToast(
        `🚚 Surat Jalan ${orderId} berangkat! Stok gudang berkurang -${units} Koli & muatan armada diperbarui.`
      );
    } else {
      showToast(`Status pengiriman ${orderId} diperbarui: ${status}`);
    }
  };

  const handleAcceptDriverOrder = (
    orderId: string,
    driverId: string,
    driverName?: string
  ) => {
    dispatch({ type: 'ACCEPT_DRIVER_ORDER', payload: { orderId, driverId, driverName } });
    showToast(`✋ Order #${orderId} berhasil diambil! Status sekarang: DIANTAR`);
  };

  const handleCompleteDriverDelivery = (
    orderId: string,
    podData: {
      emptyGallonsReturned: number;
      damagedNotes?: string;
      photoProof?: string;
      recipientName?: string;
      recipientRole?: string;
      recipientCombined?: string;
      recipientSignature?: string;
      physicalChecklistConfirmed?: boolean;
      paymentMode?: 'tunai' | 'transfer' | 'tempo';
      cashAmount?: number;
      cashDriverNotes?: string;
      bankTransferRef?: string;
      bankTransferProofUrl?: string;
      note?: string;
    }
  ) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;

    const unitsDelivered = targetOrder.totalKoli || targetOrder.totalGalon || 1;
    const matchedEmp = employees.find(
      (e) =>
        (targetOrder.assignedDriverId && e.id === targetOrder.assignedDriverId) ||
        (targetOrder.driver &&
          e.name.toLowerCase().replace(/^pak\s+/i, '').includes(targetOrder.driver.toLowerCase().replace(/^pak\s+/i, '').split(' ')[0]))
    );
    const courierRate = Math.round(
      commissionConfig.gallonBaseRate * (commissionConfig.courierSharePercent / 100)
    );
    const earnedCommission =
      matchedEmp?.incentivePerTrip && matchedEmp.incentivePerTrip > 0
        ? matchedEmp.incentivePerTrip
        : unitsDelivered * courierRate;

    dispatch({ type: 'COMPLETE_DRIVER_DELIVERY', payload: { orderId, podData } });

    showToast(
      `✔ POD Selesai! Order #${orderId} (${targetOrder.customerName}) terkirim. +1 Rit & Komisi +Rp ${earnedCommission.toLocaleString('id-ID')} masuk ke ${matchedEmp?.name || targetOrder.driver || 'Supir'} di HRD.`
    );
  };

  const handleRegisterCustomerFromRoad = (
    data: NewCustomerOnTheRoadInput,
    driverName: string
  ) => {
    dispatch({ type: 'REGISTER_CUSTOMER_FROM_ROAD', payload: { data, driverName } });
    showToast(
      `Pelanggan baru "${data.name}" terdaftar & tersinkronisasi ke Master Data, Peta, & Kasir!`
    );
  };

  const handleSubmitStoreRegistration = (
    submissionData: Omit<StoreRegistrationSubmission, 'id' | 'status' | 'submittedAt'>
  ) => {
    const newSubmission: StoreRegistrationSubmission = {
      ...submissionData,
      id: `REG-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`,
      status: 'MENUNGGU_KONFIRMASI_ADMIN',
      submittedAt: `${new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })} ${new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      })} WIB`,
    };

    dispatch({ type: 'SUBMIT_STORE_REGISTRATION', payload: newSubmission });
    showToast(
      `✔ Pengajuan toko "${submissionData.name}" berhasil dikirim ke Admin! Status: MENUNGGU_KONFIRMASI_ADMIN`
    );
  };

  const handleApproveStoreSubmission = (submissionOrId: string | StoreRegistrationSubmission) => {
    const submissionId = typeof submissionOrId === 'string' ? submissionOrId : submissionOrId.id;
    const target = storeSubmissions.find((s) => s.id === submissionId);
    if (!target) return;

    dispatch({ type: 'APPROVE_STORE_SUBMISSION', payload: submissionId });
    showToast(
      `✔ Toko "${target.name}" telah dikonfirmasi dan ditambahkan ke Master Pelanggan aktif (CUSTOMER_MASTER)!`
    );
  };

  const handleRejectStoreSubmission = (submissionId: string) => {
    const target = storeSubmissions.find((s) => s.id === submissionId);
    dispatch({ type: 'REJECT_STORE_SUBMISSION', payload: submissionId });
    showToast(`❌ Permohonan registrasi toko "${target?.name || ''}" ditolak.`);
  };

  const handleDirectSpotSale = (saleData: {
    customerName: string;
    phone: string;
    address: string;
    category: 'Pangkalan Agen' | 'Toko Kelontong' | 'Rumah Tangga';
    itemsDescription: string;
    totalGalon: number;
    totalBottles: number;
    totalCups: number;
    totalAmount: number;
    paymentMethod: 'Tunai' | 'QRIS Supir' | 'TEMPO' | 'TEMPO BON TOKO';
    emptyGallonsReturned: number;
    damagedNotes?: string;
    driverId: string;
    driverName: string;
    vehicleId: string;
    status?: OrderStatus;
    priceTier?: PriceTier;
  }) => {
    const isApprovalRequired = saleData.status === 'MENUNGGU_APPROVAL_ADMIN';
    const isTempoSale =
      saleData.paymentMethod === 'TEMPO' || saleData.paymentMethod === 'TEMPO BON TOKO';
    const spotOrderId = `ORD-SPOT-${Date.now().toString().slice(-4)}`;
    const debt = Math.max(0, saleData.totalGalon - saleData.emptyGallonsReturned);
    const newOrder: OrderItem = {
      id: spotOrderId,
      customerName: saleData.customerName,
      customerType:
        saleData.category === 'Pangkalan Agen'
          ? 'Agen / Pangkalan'
          : saleData.category === 'Toko Kelontong'
          ? 'Toko Kelontong'
          : 'Rumah Tangga',
      phone: saleData.phone,
      residentialDetail: saleData.address,
      items: saleData.itemsDescription,
      totalGalon: saleData.totalGalon,
      emptyGallonsReturned: saleData.emptyGallonsReturned,
      emptyGallonDebt: debt,
      totalAmount: saleData.totalAmount,
      paymentStatus: (isApprovalRequired || isTempoSale) ? 'Tempo / Hutang' : 'Lunas',
      paymentMethod: saleData.paymentMethod,
      deliveryStatus: isApprovalRequired ? 'MENUNGGU_APPROVAL_ADMIN' : 'Terkirim',
      driver: saleData.driverName,
      assignedDriverId: saleData.driverId,
      vehicleId: saleData.vehicleId,
      time: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      gallonScheme: 'Tukar Galon',
      priceTier:
        saleData.priceTier ||
        (saleData.category === 'Pangkalan Agen'
          ? 'Pangkalan'
          : saleData.category === 'Toko Kelontong'
          ? 'Toko'
          : 'Eceran'),
      damagedItemsNote: saleData.damagedNotes,
      isSpotSale: true,
      podRecipientName: saleData.customerName,
      podCompletedTime: isApprovalRequired
        ? undefined
        : new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
    };

    let newRec: ReceivableItem | undefined;
    if (!isApprovalRequired && isTempoSale) {
      const now = new Date();
      const transactionDate = now.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const due = new Date();
      due.setDate(due.getDate() + 7);
      const dueDate = `${due.getDate()} ${due.toLocaleDateString('id-ID', { month: 'short' })} ${due.getFullYear()}`;
      newRec = {
        id: `PIU-${spotOrderId.replace(/[^a-zA-Z0-9]/g, '')}`,
        orderId: spotOrderId,
        customerName: saleData.customerName,
        address: saleData.address || 'Alamat Toko Mitra',
        phone: saleData.phone || '0812-9876-5432',
        amount: saleData.totalAmount,
        gallonsLoaned: debt,
        dueDate: dueDate,
        transactionDate: transactionDate,
        status: 'BELUM LUNAS',
      };
    }

    dispatch({
      type: 'DIRECT_SPOT_SALE',
      payload: {
        order: newOrder,
        vehicleId: saleData.vehicleId,
        driverId: saleData.driverId,
        driverName: saleData.driverName,
        totalGalon: isApprovalRequired ? 0 : saleData.totalGalon,
        totalBottles: isApprovalRequired ? 0 : saleData.totalBottles,
        totalCups: isApprovalRequired ? 0 : saleData.totalCups,
        receivable: newRec,
      },
    });

    if (getGasWebhookUrl()) {
      triggerGasWebhook('spot_order', { order: newOrder }).then((res) => {
        setSyncStatus(res.success ? 'synced' : 'offline');
      });
    }

    if (isApprovalRequired) {
      showToast(
        `⏳ Pesanan #${spotOrderId} (${saleData.customerName}) diajukan ke Admin. Status: MENUNGGU_APPROVAL_ADMIN.`
      );
      return;
    }

    const gallonRate = Math.round(
      commissionConfig.gallonBaseRate * (commissionConfig.courierSharePercent / 100)
    );
    const bottleRate = Math.round(
      commissionConfig.bottleBaseRate * (commissionConfig.courierSharePercent / 100)
    );
    const cupRate = Math.round(
      commissionConfig.cupBaseRate * (commissionConfig.courierSharePercent / 100)
    );
    const earnedCommission =
      saleData.totalGalon * gallonRate +
      saleData.totalBottles * bottleRate +
      saleData.totalCups * cupRate;

    showToast(
      `⚡ Spot Kanvasing ${spotOrderId} selesai (Rp ${saleData.totalAmount.toLocaleString(
        'id-ID'
      )}). Komisi +Rp ${earnedCommission.toLocaleString('id-ID')} dicatat ke HR!`
    );
  };

  const handleApproveDriverOrder = (orderId: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;

    const driverArmada = armadaList.find(
      (a) =>
        (targetOrder.vehicleId && a.id === targetOrder.vehicleId) ||
        (targetOrder.assignedDriverId && a.id === targetOrder.assignedDriverId) ||
        a.driverName.toLowerCase().includes(targetOrder.driver.toLowerCase().split(' ')[0])
    );

    const currentLoad = driverArmada?.currentLoad ?? 0;
    dispatch({ type: 'APPROVE_DRIVER_ORDER', payload: { orderId } });

    if (currentLoad < targetOrder.totalGalon) {
      showToast(
        `⚠️ Stok armada supir (${currentLoad} Gln) tidak cukup untuk order (${targetOrder.totalGalon} Gln). Sistem otomatis mengalihkan kekurangan ke [📅 Drop Besok]!`
      );
      return;
    }

    const returnedGallons =
      targetOrder.emptyGallonsReturned !== undefined
        ? targetOrder.emptyGallonsReturned
        : targetOrder.totalGalon || 0;

    const isTempo =
      targetOrder.paymentMethod?.toLowerCase().includes('tempo') ||
      targetOrder.paymentStatus === 'Tempo / Hutang' ||
      targetOrder.paymentMethod === 'TEMPO' ||
      targetOrder.paymentMethod === 'TEMPO BON TOKO';

    if (getGasWebhookUrl()) {
      triggerGasWebhook('approve_order', {
        order: {
          ...targetOrder,
          deliveryStatus: 'SELESAI',
          paymentStatus: isTempo ? 'Tempo / Hutang' : 'Lunas',
          emptyGallonsReturned: returnedGallons,
        },
      }).then((res) => {
        setSyncStatus(res.success ? 'synced' : 'offline');
      });
    }

    showToast(
      `✅ Pesanan #${targetOrder.id} (${targetOrder.customerName}) disetujui! Muatan armada terpotong -${targetOrder.totalGalon} galon, Tabung retur +${returnedGallons} galon masuk sirkulasi armada untuk check-in sore. Status: SELESAI.`
    );
  };

  const handleScheduleNextDrop = (orderId: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;
    dispatch({ type: 'SCHEDULE_NEXT_DROP', payload: { orderId } });
    showToast(
      `📅 Pesanan #${targetOrder.id} (${targetOrder.customerName}) dialihkan ke status JADWAL_DROP_BERIKUTNYA (Drop Besok dari stok depo)!`
    );
  };

  const handleCompleteKasirTransaction = (data: {
    trxId: string;
    customerId?: string;
    customerName: string;
    customerType?: string;
    customerPhone?: string;
    deliveryAddress?: string;
    tempoDays?: number;
    cart: PosCartItem[];
    paymentMethod: string;
    grandTotal: number;
    subtotal?: number;
    discountAmount?: number;
    discountLabel?: string;
    ppnAmount?: number;
    cashReceived?: number;
    changeAmount?: number;
    deliveryType: 'pickup' | 'armada';
    loadedOrderId?: string;
    newOrder?: OrderItem;
    newReceivable?: ReceivableItem;
    notes?: string;
    orderNotes?: string;
    assetMutation?: {
      badStockQty?: number;
      assetKemasanQty?: number;
      selisihAsetQty?: number;
      notes?: string;
    };
    returnSummary?: string;
  }) => {
    const isTempo =
      /tempo|hutang/i.test(data.paymentMethod || '') ||
      data.newOrder?.paymentStatus === 'Tempo / Hutang';
    const targetOrderId = data.loadedOrderId || prefillOrderForKasir?.id;

    dispatch({
      type: 'COMPLETE_KASIR_TRANSACTION',
      payload: {
        ...data,
        loadedOrderId: targetOrderId,
      },
    });

    if (targetOrderId) {
      setPrefillOrderForKasir(null);
    }

    showToast(
      isTempo
        ? `Nota Tempo #${data.trxId} (Rp ${data.grandTotal.toLocaleString('id-ID')}) masuk ke Buku Piutang, mengurangi sisa limit kredit toko & stok resmi terpotong real-time!`
        : `Faktur #${data.trxId} (Rp ${data.grandTotal.toLocaleString('id-ID')}) berhasil lunas & stok fisik resmi terpotong real-time!`
    );
  };

  const handleRefresh = () => {
    showToast('Data inventaris & order depo telah diperbarui secara real-time.');
  };

  const activeTempoCount = receivables.filter(
    (r) => r.status !== 'LUNAS' && r.status !== 'Aman' && r.amount > 0
  ).length;

  const activeOrdersCount = orders.filter(
    (o) =>
      o.deliveryStatus === 'Diproses' ||
      o.deliveryStatus === 'MENUNGGU_DRIVER' ||
      o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' ||
      o.deliveryStatus === 'Dalam Pengiriman' ||
      o.deliveryStatus === 'DIANTAR'
  ).length;

  const activeArmadaCount = useMemo(() => {
    return armadaList.filter(
      (a) => (a.currentLoad || 0) > 0 && a.status !== 'Servis'
    ).length;
  }, [armadaList]);

  const handleLoginSuccess = (session: AuthenticatedSession) => {
    setAuthSession(session);
    setCurrentRole(session.role);
    setCurrentRoleState(session.role);
    setIsSuperAdminUnlocked(false);
    if (session.targetDestination === 'accounts-pin' && isMenuAllowed('settings', session.role)) {
      setSettingsInitialTab('accounts-pin');
      setActiveMenu('settings');
      showToast(`✓ Mode Superadmin aktif — Manajemen Akun & PIN (${session.userId})`);
    } else {
      setSettingsInitialTab('general');
      const allowed = getAllowedMenus(session.role);
      const landingMenu: ActiveMenu = allowed.includes('dashboard')
        ? 'dashboard'
        : allowed[0] || 'dashboard';
      setActiveMenu(landingMenu);
      showToast(`✓ Selamat datang, ${session.userId}`);
    }
  };

  const handleLogout = () => {
    const token = authSession?.token;
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }).catch(() => {});
    }
    setAuthSession(null);
    setIsSuperAdminUnlocked(false);
    setIsManagerUnlocked(false);
    setIsMyProfileOpen(false);
    setUserProfile({ fullName: '', avatarUrl: null });
    setSettingsInitialTab('general');
    setActiveMenu('dashboard');
  };

  return (
    <LanguageProvider>
      {!authSession ? (
        <LoginView
          isDarkMode={isDarkMode}
          onToggleTheme={toggleTheme}
          onLoginSuccess={handleLoginSuccess}
        />
      ) : isMaintenanceMode && !isRootSession ? (
        <div className="h-screen w-screen flex items-center justify-center p-4 bg-[#080e1a] text-slate-100 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:text-slate-900 font-['Plus_Jakarta_Sans',sans-serif]">
          <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-slate-900/95 [body.light-theme_&]:bg-white [body.light-theme_&]:border-amber-300 shadow-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-400 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-700 [body.light-theme_&]:border-amber-300 flex items-center justify-center">
              <i className="fa-solid fa-screwdriver-wrench text-2xl"></i>
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                Sistem Sedang Maintenance
              </h2>
              <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 leading-relaxed">
                Akses sementara dikunci oleh Developer / Superadmin untuk keperluan perawatan teknis. Silakan coba kembali beberapa saat lagi.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white force-text-white text-xs font-black transition active:scale-95 cursor-pointer"
            >
              Keluar ke Halaman Login
            </button>
          </div>
        </div>
      ) : (
      <div className="flex h-screen w-screen overflow-hidden bg-[#080e1a] text-slate-100 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:text-slate-900 font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 border border-cyan-400 text-xs font-semibold text-white shadow-[0_0_20px_rgba(0,229,255,0.3)] animate-bounce">
          <i className="fa-solid fa-circle-check text-cyan-400 text-sm"></i>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Modern Sidebar with Colored Badges per Function */}
      <Sidebar
        activeMenu={activeMenu}
        onSelectMenu={handleSelectMenu}
        onOpenCodeModal={() => setIsCodeModalOpen(true)}
        onOpenAboutModal={() => setIsAboutModalOpen(true)}
        logoUrl={logoUrl}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        activeTempoCount={activeTempoCount}
        activeOrdersCount={activeOrdersCount}
        activeArmadaCount={activeArmadaCount}
        syncStatus={syncStatus}
        isManagerUnlocked={isManagerUnlocked}
        isKepalaTokoUnlocked={isKepalaTokoUnlocked}
        isHrdUnlocked={isHrdUnlocked}
        isKepalaGudangUnlocked={isKepalaGudangUnlocked}
        isKasirUnlocked={isKasirUnlocked}
        isPiutangUnlocked={isPiutangUnlocked}
        isFinanceUnlocked={isFinanceUnlocked}
        isKanvaserUnlocked={isKanvaserUnlocked}
        isSuperAdminUnlocked={isSuperAdminUnlocked}
        currentRole={effectiveRole}
        authSessionRole={authSession.role}
        loggedInUserId={authSession.userId}
        onChangeRole={(nextRole) => {
          if (!isRootSession) return;
          setCurrentRoleState(nextRole);
          if (activeMenu !== 'super-admin' && !isMenuAllowed(activeMenu, nextRole)) {
            const allowed = getAllowedMenus(nextRole);
            setActiveMenu(allowed.includes('dashboard') ? 'dashboard' : allowed[0] || 'dashboard');
          }
        }}
        onOpenRoleModal={() => isRootSession && setIsRoleModalOpen(true)}
        onExitToNormalMode={handleExitToNormalMode}
        onOpenProfile={() => setIsMyProfileOpen(true)}
        profileName={userProfile.fullName || authSession.userId}
        profileAvatarUrl={userProfile.avatarUrl}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-screen max-h-screen overflow-hidden min-h-0 min-w-0 transition-all duration-300">
        {/* Top Header */}
        <Header
          activeMenu={activeMenu}
          isDarkMode={isDarkMode}
          onToggleTheme={toggleTheme}
          onOpenOrderModal={() => setIsOrderModalOpen(true)}
          onOpenCodeModal={() => setIsCodeModalOpen(true)}
          onOpenAboutModal={() => setIsAboutModalOpen(true)}
          onRefresh={handleRefresh}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          onSelectMenu={handleSelectMenu}
          allowMultiDrop={allowMultiDrop}
          onToggleMultiDrop={handleToggleMultiDrop}
          onOpenSettlement={() => setIsSettlementModalOpen(true)}
          currentRole={effectiveRole}
          loggedInUserId={authSession.userId}
          onLogout={handleLogout}
          onOpenProfile={() => setIsMyProfileOpen(true)}
          profileName={userProfile.fullName || authSession.userId}
          profileAvatarUrl={userProfile.avatarUrl}
          onOpenRoleModal={() => isRootSession && setIsRoleModalOpen(true)}
          onExitToNormalMode={handleExitToNormalMode}
          products={products}
          orders={orders}
        />

        {/* Dynamic Content Views - Zero Outer Scroll for ALL modules */}
        <main className={`flex-1 p-2.5 sm:p-3 flex flex-col min-h-0 bg-radial-gradient ${activeMenu === 'master-data' ? 'overflow-y-auto pb-24' : 'overflow-hidden'}`}>
          <div
            key={activeMenu}
            className={`${activeMenu === 'kasir' || activeMenu === 'maps-pelanggan' || activeMenu === 'driver-mobile' ? 'w-full' : 'max-w-7xl mx-auto w-full'} ${activeMenu === 'master-data' ? 'min-h-full flex flex-col' : 'h-full flex flex-col overflow-hidden min-h-0'} page-transition-fade`}
          >
            {!isMenuAllowed(activeMenu, effectiveRole) ? (
              <AccessRestrictedView
                currentRole={effectiveRole}
                attemptedMenu={activeMenu}
                onOpenRoleSwitcher={isRootSession ? () => setIsRoleModalOpen(true) : undefined}
                onFallbackToAllowedMenu={() => {
                  const allowed = getAllowedMenus(effectiveRole);
                  setActiveMenu(allowed.includes('dashboard') ? 'dashboard' : allowed[0] || 'dashboard');
                }}
              />
            ) : (
              <>
                {activeMenu === 'dashboard' && (
              <DashboardView
                metrics={METRIC_CARDS}
                activeCardId={activeCardId}
                onSelectCard={(id) => setActiveCardId(id)}
                orders={orders}
                gallonCirculation={gallonCirculation}
                onOpenOrderModal={() => handleOpenOrderModal('B2C')}
                onNavigateTab={(tab) => handleSelectMenu(tab)}
                onOpenSettlement={() => setIsSettlementModalOpen(true)}
                products={products}
                allowMultiDrop={allowMultiDrop}
                onToggleMultiDrop={handleToggleMultiDrop}
                pendingStoreSubmissionsCount={
                  storeSubmissions.filter((s) => s.status === 'MENUNGGU_KONFIRMASI_ADMIN').length
                }
                onOpenStoreSubmissions={() => handleSelectMenu('kasir')}
                onOpenPurchaseOrderModal={() => setIsPOModalOpen(true)}
                onOpenBongkarModal={() => setIsBongkarModalOpen(true)}
                inboundDropsCount={inboundDrops.length}
                receivables={receivables}
                kasirTransactions={kasirTransactions}
                currentRole={effectiveRole}
              />
            )}

            {activeMenu === 'water_fmcg' && (
              <WaterFmcgArchitectureView />
            )}

            {(activeMenu === 'kanvaser' || activeMenu === 'driver-mobile') && (
              <KanvaserFieldModule
                showToast={showToast}
                onLockSession={() => {
                  setIsKanvaserUnlocked(false);
                  try {
                    sessionStorage.removeItem('jacs_session_kanvaser_unlocked');
                    localStorage.removeItem('jacs_remember_kanvaser_unlocked');
                  } catch {}
                  if (effectiveRole === 'KANVASER') {
                    handleLogout();
                    showToast('🔒 Sesi Kanvaser ditutup. Silakan login kembali.');
                    return;
                  }
                  setActiveMenu('dashboard');
                  showToast('🔒 Sesi Kanvaser Berhasil Dikunci');
                }}
              />
            )}

            {(activeMenu === 'kepala-toko' || activeMenu === 'order' || activeMenu === 'maps-pelanggan') && (
              <KepalaTokoModule
                orders={orders}
                onAddOrder={handleAddOrder}
                onOpenOrderModal={handleOpenOrderModal}
                onUpdateDeliveryStatus={handleUpdateDeliveryStatus}
                onTransferToKasir={handleTransferToKasir}
                armadaList={armadaList}
                products={products}
                stores={storeMapLocations}
                onNavigateTab={(tab) => handleSelectMenu(tab)}
              />
            )}

            {(activeMenu === 'kepala-gudang' || activeMenu === 'armada' || activeMenu === 'master-data' || activeMenu === 'sirkulasi-galon') && (
              <KepalaGudangModule
                initialTab={
                  activeMenu === 'master-data'
                    ? 'master-data'
                    : activeMenu === 'sirkulasi-galon'
                    ? 'sirkulasi-galon'
                    : 'armada'
                }
                armadaList={armadaList}
                onAddArmada={handleAddArmada}
                onUpdateArmada={handleUpdateArmada}
                dispatchAssignments={dispatchAssignments}
                onUpdateDispatchAssignment={handleUpdateDispatchAssignment}
                orders={orders}
                onUpdateDeliveryStatus={handleUpdateDeliveryStatus}
                products={products}
                onAddProduct={handleAddProduct}
                onUpdateProducts={handleUpdateProducts}
                customers={customers}
                onAddCustomer={handleAddCustomer}
                commissionConfig={commissionConfig}
                onUpdateCommissionConfig={handleUpdateCommissionConfig}
                gallonCirculation={gallonCirculation}
                onUpdateGallonCirculation={(updated) =>
                  dispatch({ type: 'SET_GALLON_CIRCULATION', payload: updated })
                }
                purchaseOrders={purchaseOrders}
                onAddPurchaseOrder={handleConfirmPO}
                onUpdatePurchaseOrders={(newOrders) =>
                  dispatch({ type: 'SET_PURCHASE_ORDERS', payload: newOrders })
                }
                onNavigateTab={(tab) => handleSelectMenu(tab)}
              />
            )}

            {(activeMenu === 'kasir' || activeMenu === 'whatsapp') && (
              <KasirHubModule
                initialTab={activeMenu === 'whatsapp' ? 'whatsapp' : 'kasir'}
                isKasirUnlocked={isKasirUnlocked}
                isSuperAdminUnlocked={isSuperAdminUnlocked}
                currentRole={currentRole}
                onUnlockPin={() => setModulePinTarget('kasir')}
                onLockSession={handleLockKasirSession}
                prefillOrder={prefillOrderForKasir}
                onClearPrefill={() => setPrefillOrderForKasir(null)}
                orders={orders}
                customers={customers}
                products={products}
                onAddProduct={handleAddProduct}
                onAddCustomer={handleAddCustomer}
                onAddOrder={handleAddOrder}
                onAddReceivable={handleAddReceivable}
                armadaList={armadaList}
                allowMultiDrop={allowMultiDrop}
                onToggleMultiDrop={handleToggleMultiDrop}
                storeSubmissions={storeSubmissions}
                onApproveStoreSubmission={handleApproveStoreSubmission}
                onRejectStoreSubmission={handleRejectStoreSubmission}
                onApproveDriverOrder={handleApproveDriverOrder}
                onScheduleNextDrop={handleScheduleNextDrop}
                kasirTransactions={kasirTransactions}
                onCompleteKasirTransaction={handleCompleteKasirTransaction}
                onShowToast={showToast}
                employees={employees}
                commissionConfig={commissionConfig}
                receivables={receivables}
                dispatchAssignments={dispatchAssignments}
                onUpdateDispatchAssignment={handleUpdateDispatchAssignment}
                onCollectTempoPayment={handleCollectTempoFromDriver}
                onCompleteDelivery={handleCompleteDriverDelivery}
                onExitDriverMode={() => handleSelectMenu('dashboard')}
                onRegisterCustomerFromRoad={handleRegisterCustomerFromRoad}
                onDirectSpotSale={handleDirectSpotSale}
                onAcceptOrder={handleAcceptDriverOrder}
                onSubmitStoreRegistration={handleSubmitStoreRegistration}
                onNavigateTab={(tab) => handleSelectMenu(tab)}
              />
            )}

            {activeMenu === 'finance-akuntansi' && (
              (BYPASS_ALL_PIN || isFinanceUnlocked || isSuperAdminUnlocked || currentRole === 'DEVELOPER' || currentRole === 'SUPER_ADMIN') ? (
                <FinanceAccountingView
                  onLockSession={handleLockFinanceSession}
                  onShowToast={showToast}
                  onNavigateTab={(tab) => handleSelectMenu(tab)}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.4)] mb-4">
                    <i className="fa-solid fa-scale-balanced text-2xl"></i>
                  </div>
                  <h3 className="text-base font-black text-white [body.light-theme_&]:text-slate-900 mb-1">
                    Finance &amp; Akuntansi Terkunci
                  </h3>
                  <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 max-w-md mb-5 leading-relaxed">
                    Modul ini memuat Treasury (Kas &amp; Bank), Jurnal Umum &amp; COA, Hutang (AP) &amp; Piutang (AR), Laporan Keuangan, serta Tutup Buku &amp; Audit. Masukkan PIN otorisasi untuk membuka.
                  </p>
                  <button
                    onClick={() => setModulePinTarget('finance')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white force-text-white text-xs font-black shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer flex items-center gap-2 active:scale-95 transition-all"
                  >
                    <i className="fa-solid fa-key"></i>
                    <span>Buka Akses dengan PIN Finance</span>
                  </button>
                  <p className="text-[10px] text-slate-500 mt-3 font-mono">
                    Default PIN Finance: 7777
                  </p>
                </div>
              )
            )}

            {activeMenu === 'piutang' && (
              (BYPASS_ALL_PIN || isPiutangUnlocked || isSuperAdminUnlocked || currentRole === 'DEVELOPER' || currentRole === 'SUPER_ADMIN') ? (
                <PiutangView
                  receivables={receivables}
                  onPayReceivable={handlePayReceivable}
                  onNavigateWhatsApp={() => setActiveMenu('whatsapp')}
                  onLockSession={handleLockPiutangSession}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
                  <div className="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.4)] mb-4">
                    <i className="fa-solid fa-file-invoice-dollar text-2xl"></i>
                  </div>
                  <h3 className="text-base font-black text-white [body.light-theme_&]:text-slate-900 mb-1">
                    Buku Piutang &amp; Tagihan Tempo Terkunci
                  </h3>
                  <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 max-w-md mb-5 leading-relaxed">
                    Halaman ini memuat data tagihan tempo pangkalan dan toko kelontong binaan, saldo piutang, dan monitoring batas kredit galon. Masukkan PIN otorisasi untuk membuka.
                  </p>
                  <button
                    onClick={() => setModulePinTarget('piutang')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white text-xs font-black shadow-[0_0_15px_rgba(245,158,11,0.4)] cursor-pointer flex items-center gap-2 active:scale-95 transition-all"
                  >
                    <i className="fa-solid fa-key"></i>
                    <span>Buka Akses dengan PIN Piutang</span>
                  </button>
                  <p className="text-[10px] text-slate-500 mt-3 font-mono">
                    Default PIN Manajemen: 1234
                  </p>
                </div>
              )
            )}

            {activeMenu === 'hr' && (
              <HrdPayrollModule
                commissionConfig={commissionConfig}
                onUpdateCommissionConfig={handleUpdateCommissionConfig}
                onNavigateWhatsApp={() => setActiveMenu('whatsapp')}
                employees={employees}
                onUpdateEmployees={(updated) =>
                  dispatch({ type: 'SET_EMPLOYEES', payload: updated })
                }
              />
            )}

            {activeMenu === 'admin-dokumen' && (
              (BYPASS_ALL_PIN || isManagerUnlocked || isSuperAdminUnlocked || currentRole === 'DEVELOPER' || currentRole === 'SUPER_ADMIN') ? (
                <ExecutiveManagerView
                  orders={orders}
                  products={products}
                  gallonCirculation={gallonCirculation}
                  armadaList={armadaList}
                  employees={employees}
                  receivables={receivables}
                  kasirTransactions={kasirTransactions}
                  purchaseOrders={purchaseOrders}
                  inboundDrops={inboundDrops}
                  onUpdateGallonCirculation={(updated) =>
                    dispatch({ type: 'SET_GALLON_CIRCULATION', payload: updated })
                  }
                  onUpdatePurchaseOrders={(newOrders) =>
                    dispatch({ type: 'SET_PURCHASE_ORDERS', payload: newOrders })
                  }
                  onLockSession={handleLockManagerSession}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
                  <div className="w-16 h-16 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(244,63,94,0.4)] mb-4">
                    <i className="fa-solid fa-user-shield text-2xl"></i>
                  </div>
                  <h3 className="text-base font-black text-white [body.light-theme_&]:text-slate-900 mb-1">
                    Executive Manager (Pusat Kendali Pemilik) Terkunci
                  </h3>
                  <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 max-w-md mb-5 leading-relaxed">
                    Halaman ini memuat audit mikro laba rugi, susut aset galon, kinerja produktivitas supir, dan riwayat PO pabrik. Masukkan PIN otorisasi untuk membuka.
                  </p>
                  <button
                    onClick={() => setModulePinTarget('manager')}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-black shadow-[0_0_15px_rgba(244,63,94,0.4)] cursor-pointer flex items-center gap-2 active:scale-95 transition-all"
                  >
                    <i className="fa-solid fa-key"></i>
                    <span>Buka Akses dengan PIN Manajer</span>
                  </button>
                  <p className="text-[10px] text-slate-500 mt-3 font-mono">
                    Default PIN: 1234
                  </p>
                </div>
              )
            )}

            {activeMenu === 'settings' && (
              <SettingsView
                logoUrl={logoUrl}
                onUpdateLogoUrl={handleUpdateLogoUrl}
                isDarkMode={isDarkMode}
                onChangeTheme={(mode) => handleSetThemeMode(mode, true)}
                authToken={authSession.token}
                currentRole={effectiveRole}
                loggedInUserId={authSession.userId}
                initialTab={settingsInitialTab}
                screensaverTimeout={screensaverTimeoutOption}
                onChangeScreensaverTimeout={handleChangeScreensaverTimeout}
                onTestScreensaver={triggerIdle}
              />
            )}

            {activeMenu === 'super-admin' && (
              <SuperAdminModule
                isSuperAdminUnlocked={isSuperAdminUnlocked}
                onUnlockPin={handleSuperAdminPinSuccess}
                onLockSession={handleLockSuperAdminSession}
                onExitToNormalMode={handleExitToNormalMode}
                logoUrl={logoUrl}
                onUpdateLogoUrl={handleUpdateLogoUrl}
                onOpenFirstRunWizard={() => setIsFirstRunWizardOpen(true)}
                authToken={authSession.token}
              />
            )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Mobile Drawer & Bottom Navigation */}
      <BottomNavigation
        activeMenu={activeMenu}
        onSelectMenu={handleSelectMenu}
        allowedMenus={getAllowedMenus(effectiveRole)}
      />

      {/* Modal Tutup Buku Harian (Settlement 17:00 WIB) */}
      <SettlementModal
        isOpen={isSettlementModalOpen}
        onClose={() => setIsSettlementModalOpen(false)}
        orders={orders}
        armadaList={armadaList}
        employees={employees}
        gallonCirculation={gallonCirculation}
        driverSetoran={driverSetoran}
        receivables={receivables}
        dailyReconciliationAddedCash={dailyReconciliationAddedCash}
        onBookCommission={() => {
          showToast('🔒 Komisi supir berhasil dibukukan & status transaksi hari ini resmi terkunci!');
          if (getGasWebhookUrl()) {
            triggerGasWebhook('settlement', {
              settlement: {
                date: new Date().toLocaleDateString('id-ID'),
                time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
                isLocked: true,
                grandTotalOmzet: 31190000 + dailyReconciliationAddedCash,
                kasirCashDirect: 11200000,
                kasirQrisTransfer: 7250000,
                driverSetoran: 12740000,
                pelunasanTempo: dailyReconciliationAddedCash,
                expectedVaultCash: 23940000 + dailyReconciliationAddedCash,
                totalArmadaEmptyGallons: 300,
                selisihGalon: 0,
                lockedBy: 'Super Admin (Irfan Hakim)',
              },
            }).then((res) => {
              setSyncStatus(res.success ? 'synced' : 'offline');
            });
          }
        }}
      />

      {/* Modal Input Order Baru (Supports B2C & B2B) */}
      <OrderModal
        isOpen={isOrderModalOpen}
        onClose={() => setIsOrderModalOpen(false)}
        onAddOrder={handleAddOrder}
        initialMode={orderModalMode}
        commissionConfig={commissionConfig}
        armadaList={armadaList}
      />

      {/* Modal Purchase Order (PO) Pabrik */}
      <PurchaseOrderModal
        isOpen={isPOModalOpen}
        onClose={() => setIsPOModalOpen(false)}
        products={products}
        onConfirmPO={handleConfirmPO}
      />

      {/* Modal Bongkar Muat Barang (Inbound Supply Chain) */}
      <BongkarMuatModal
        isOpen={isBongkarModalOpen}
        onClose={() => setIsBongkarModalOpen(false)}
        inboundDrops={inboundDrops}
        products={products}
        onConfirmBongkar={handleConfirmBongkar}
        syncStatus={syncStatus}
      />

      {/* Modal Salin / Lihat Kode Google Apps Script & Cloud Sync */}
      <CodeExportModal
        isOpen={isCodeModalOpen}
        onClose={() => setIsCodeModalOpen(false)}
        orders={orders}
        receivables={receivables}
        armadaList={armadaList}
        employees={employees}
        inboundDrops={inboundDrops}
        purchaseOrders={purchaseOrders}
        products={products}
        gallonCirculation={gallonCirculation}
        syncStatus={syncStatus}
        onSyncSuccess={() => setSyncStatus('synced')}
      />

      {/* Modal Tentang Aplikasi & Panduan SOP (JacS Enterprise) */}
      <AboutAppModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
        logoUrl={logoUrl}
        onUpdateLogoUrl={handleUpdateLogoUrl}
      />

      {/* Modal PIN Otentikasi Dinamis (Executive Manager, Kasir & Admin, Buku Piutang & Tempo) */}
      <ManagerPinModal
        isOpen={Boolean(modulePinTarget) || isManagerPinModalOpen}
        onClose={() => {
          setModulePinTarget(null);
          setIsManagerPinModalOpen(false);
        }}
        onSuccess={(remember) => {
          const target = modulePinTarget || 'manager';
          handleUnlockModule(target, remember);
        }}
        pinTarget={modulePinTarget || 'manager'}
        title={
          modulePinTarget === 'finance'
            ? 'Otorisasi Finance & Akuntansi'
            : modulePinTarget === 'kasir'
            ? 'Otorisasi Kasir & Admin'
            : modulePinTarget === 'kepalatoko'
            ? 'Otorisasi Kepala Toko'
            : modulePinTarget === 'hrd'
            ? 'Otorisasi HRD'
            : modulePinTarget === 'gudang'
            ? 'Otorisasi Kepala Gudang'
            : modulePinTarget === 'piutang'
            ? 'Otorisasi Buku Piutang & Tempo'
            : 'Otorisasi Manajerial'
        }
        subtitle={
          modulePinTarget === 'finance'
            ? 'Akses Terproteksi Keuangan & Akuntansi (PIN: 7777)'
            : modulePinTarget === 'kasir'
            ? 'Akses Terproteksi AR & Penagihan Piutang B2B (PIN: 5555)'
            : modulePinTarget === 'kepalatoko'
            ? 'Akses Terproteksi Kontrol Barang Keluar (PIN: 2222)'
            : modulePinTarget === 'hrd'
            ? 'Akses Terproteksi Kepegawaian (PIN: 3333)'
            : modulePinTarget === 'gudang'
            ? 'Akses Terproteksi Antrean Muat Gudang (PIN: 4444)'
            : modulePinTarget === 'piutang'
            ? 'Akses Terproteksi Buku Piutang (PIN: 5555)'
            : 'Akses Terproteksi Khusus Manajer (PIN: 1234)'
        }
        description={
          modulePinTarget === 'finance'
            ? 'Modul Finance & Akuntansi memuat Kas & Bank, Jurnal Umum & COA, Hutang/Piutang, Laporan Keuangan, dan Tutup Buku. Masukkan PIN 7777 untuk membuka.'
            : modulePinTarget === 'kasir'
            ? 'Modul AR & Penagihan B2B memuat pelunasan faktur, piutang tempo, dan settlement giro/QRIS. Masukkan PIN 5555 untuk membuka.'
            : modulePinTarget === 'kepalatoko'
            ? 'Modul Kepala Toko memuat input pesanan & status Allocated SKU. Masukkan PIN 2222 untuk membuka.'
            : modulePinTarget === 'hrd'
            ? 'Modul HRD memuat data kehadiran karyawan & payroll. Masukkan PIN 3333 untuk membuka.'
            : modulePinTarget === 'gudang'
            ? 'Modul Kepala Gudang memuat antrean muat armada & Surat Jalan. Masukkan PIN 4444 untuk membuka.'
            : modulePinTarget === 'piutang'
            ? 'Modul Buku Piutang memuat tagihan tempo toko. Masukkan PIN 5555 untuk membuka.'
            : 'Halaman Executive Manager memuat data laba rugi & HPP. Masukkan PIN 1234 untuk membuka.'
        }
        badgeText={
          modulePinTarget === 'finance'
            ? 'FINANCE'
            : modulePinTarget === 'kasir'
            ? 'AR & PENAGIHAN'
            : modulePinTarget === 'kepalatoko'
            ? 'TOKO'
            : modulePinTarget === 'hrd'
            ? 'HRD'
            : modulePinTarget === 'gudang'
            ? 'GUDANG'
            : modulePinTarget === 'piutang'
            ? 'TEMPO'
            : 'VIP'
        }
        colorScheme={
          modulePinTarget === 'finance'
            ? 'emerald'
            : modulePinTarget === 'kasir'
            ? 'sky'
            : modulePinTarget === 'kepalatoko'
            ? 'sky'
            : modulePinTarget === 'hrd'
            ? 'emerald'
            : modulePinTarget === 'gudang'
            ? 'amber'
            : modulePinTarget === 'piutang'
            ? 'amber'
            : 'rose'
        }
      />

      {/* Modal PIN Otentikasi Super Admin (Root Access) */}
      <SuperAdminPinModal
        isOpen={isSuperAdminPinModalOpen}
        onClose={() => setIsSuperAdminPinModalOpen(false)}
        onSuccess={handleSuperAdminPinSuccess}
        onOpenFirstRunWizard={() => setIsFirstRunWizardOpen(true)}
      />

      {/* Modal First-Run Setup Otoritas Pemilik Depo (Root Admin) */}
      <InitialSetupWizardModal
        isOpen={isFirstRunWizardOpen}
        onClose={() => setIsFirstRunWizardOpen(false)}
        onCompleted={handleFirstRunWizardComplete}
      />

      {/* Modal Switch Role / Hak Akses RBAC (hanya aktif untuk Superadmin Root) */}
      <RoleSwitcherModal
        isOpen={isRoleModalOpen && isRootSession}
        onClose={() => setIsRoleModalOpen(false)}
        currentRole={effectiveRole}
        onRoleChanged={(newRole) => {
          if (!isRootSession) return;
          setCurrentRoleState(newRole);
          if (newRole === 'DEVELOPER') {
            setIsSuperAdminUnlocked(true);
            setIsManagerUnlocked(true);
            setIsKasirUnlocked(true);
            setIsPiutangUnlocked(true);
            setIsFinanceUnlocked(true);
          } else if (newRole === 'SUPER_ADMIN') {
            setIsSuperAdminUnlocked(true);
            setIsManagerUnlocked(true);
            setIsKasirUnlocked(true);
            setIsPiutangUnlocked(true);
            setIsFinanceUnlocked(true);
          } else if (newRole === 'OWNER') {
            setIsManagerUnlocked(true);
            setIsKasirUnlocked(true);
            setIsPiutangUnlocked(true);
            setIsFinanceUnlocked(true);
            setIsSuperAdminUnlocked(false);
            if (activeMenu === 'super-admin') {
              setActiveMenu('dashboard');
            }
          } else {
            setIsSuperAdminUnlocked(false);
            setIsManagerUnlocked(false);
            setIsFinanceUnlocked(false);
            if (!isMenuAllowed(activeMenu, newRole)) {
              setActiveMenu('dashboard');
            }
          }
        }}
        onShowToast={showToast}
      />

      {/* Modal Profil Saya (Dual-Entry: Sidebar & Header) */}
      <MyProfileModal
        isOpen={isMyProfileOpen}
        onClose={() => setIsMyProfileOpen(false)}
        authToken={authSession.token}
        userId={authSession.userId}
        role={effectiveRole}
        initialFullName={userProfile.fullName || authSession.userId}
        initialAvatarUrl={userProfile.avatarUrl}
        onProfileUpdated={(patch) =>
          setUserProfile((prev) => ({
            fullName: patch.fullName !== undefined ? patch.fullName : prev.fullName,
            avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : prev.avatarUrl,
          }))
        }
        onShowToast={showToast}
      />
    </div>
      )}

      {/* Global Idle Screensaver — active across Login & every authenticated dashboard/modal */}
      {isIdle && <WarpTunnelScreensaver logoUrl={logoUrl} onDismiss={resetIdle} />}
    </LanguageProvider>
  );
}

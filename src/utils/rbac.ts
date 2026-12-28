import { ActiveMenu } from '../types';
import { getManagerPin, getModulePin } from '../components/ManagerPinModal';
import { getMasterSuperAdmin } from './rootAuthority';
import { DEV_BYPASS_RBAC } from '../config/featureFlags';

export type UserRole = 'DEVELOPER' | 'SUPER_ADMIN' | 'OWNER' | 'MANAGER' | 'KANVASER' | 'GUDANG' | 'FINANCE' | 'HRD' | 'CASHIER';

export const STORAGE_KEY_USER_ROLE = 'jacs_current_user_role';

export const ROLE_DEFAULT_PINS = {
  DEVELOPER: '9999',
  SUPER_ADMIN: '9999',
  MANAGER: '1234',
  OWNER: '1234',
  CASHIER: '',
  KANVASER: '6666',
  GUDANG: '8888',
  FINANCE: '7777',
  HRD: '5555',
};

// Menu yang diizinkan untuk setiap Role sesuai spesifikasi RBAC
export const CASHIER_ALLOWED_MENUS: ActiveMenu[] = [
  'dashboard',
  'kepala-toko',
  'order',
  'maps-pelanggan',
  'kanvaser',
  'driver-mobile',
  'kasir',
  'whatsapp',
];

export const KANVASER_ALLOWED_MENUS: ActiveMenu[] = [
  'dashboard',
  'kepala-toko',
  'order',
  'maps-pelanggan',
  'kanvaser',
  'driver-mobile',
  'kasir',
  'whatsapp',
];

export const GUDANG_ALLOWED_MENUS: ActiveMenu[] = [
  'dashboard',
  'kepala-gudang',
  'master-data',
  'armada',
  'sirkulasi-galon',
];

export const FINANCE_ALLOWED_MENUS: ActiveMenu[] = [
  'dashboard',
  'finance-akuntansi',
  'kasir',
  'whatsapp',
];

export const HRD_ALLOWED_MENUS: ActiveMenu[] = [
  'dashboard',
  'hr',
];

export const MANAGER_ALLOWED_MENUS: ActiveMenu[] = [
  'dashboard',
  'kepala-toko',
  'kepala-gudang',
  'water_fmcg',
  'admin-dokumen',
  'order',
  'maps-pelanggan',
  'kasir',
  'piutang',
  'armada',
  'driver-mobile',
  'sirkulasi-galon',
  'master-data',
  'whatsapp',
  'hr',
  'super-admin',
  'finance-akuntansi',
  'kanvaser',
  'settings',
];

export const getCurrentRole = (): UserRole => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_USER_ROLE);
    if (
      saved === 'DEVELOPER' ||
      saved === 'SUPER_ADMIN' ||
      saved === 'OWNER' ||
      saved === 'MANAGER' ||
      saved === 'KANVASER' ||
      saved === 'GUDANG' ||
      saved === 'FINANCE' ||
      saved === 'HRD' ||
      saved === 'CASHIER'
    ) {
      return saved;
    }
  } catch {
    // fallback
  }
  return 'CASHIER';
};

export const setCurrentRole = (role: UserRole): void => {
  try {
    localStorage.setItem(STORAGE_KEY_USER_ROLE, role);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('user_role_changed'));
    }
  } catch {
    // ignore
  }
};

export const isMenuAllowed = (menu: ActiveMenu, role: UserRole): boolean => {
  if (DEV_BYPASS_RBAC) return true;
  if (menu === 'super-admin') {
    return role === 'DEVELOPER' || role === 'SUPER_ADMIN';
  }
  switch (role) {
    case 'DEVELOPER':
    case 'SUPER_ADMIN':
    case 'MANAGER':
    case 'OWNER':
      return MANAGER_ALLOWED_MENUS.includes(menu);
    case 'KANVASER':
      return KANVASER_ALLOWED_MENUS.includes(menu);
    case 'GUDANG':
      return GUDANG_ALLOWED_MENUS.includes(menu);
    case 'FINANCE':
      return FINANCE_ALLOWED_MENUS.includes(menu);
    case 'HRD':
      return HRD_ALLOWED_MENUS.includes(menu);
    case 'CASHIER':
      return CASHIER_ALLOWED_MENUS.includes(menu);
    default:
      return CASHIER_ALLOWED_MENUS.includes(menu);
  }
};

export const getAllowedMenus = (role: UserRole): ActiveMenu[] => {
  if (DEV_BYPASS_RBAC) return MANAGER_ALLOWED_MENUS;
  switch (role) {
    case 'DEVELOPER':
    case 'SUPER_ADMIN':
      return MANAGER_ALLOWED_MENUS;
    case 'MANAGER':
    case 'OWNER':
      return MANAGER_ALLOWED_MENUS.filter((m) => m !== 'super-admin');
    case 'KANVASER':
      return KANVASER_ALLOWED_MENUS;
    case 'GUDANG':
      return GUDANG_ALLOWED_MENUS;
    case 'FINANCE':
      return FINANCE_ALLOWED_MENUS;
    case 'HRD':
      return HRD_ALLOWED_MENUS;
    case 'CASHIER':
      return CASHIER_ALLOWED_MENUS;
    default:
      return CASHIER_ALLOWED_MENUS;
  }
};

export const validateRolePin = (targetRole: UserRole, inputPin: string): boolean => {
  const trimmedPin = inputPin.trim();

  if (targetRole === 'CASHIER' || targetRole === 'HRD' || targetRole === 'FINANCE' || targetRole === 'GUDANG') {
    return true; // Akses standar operasional
  }

  if (targetRole === 'KANVASER') {
    const customKanvaserPin = getModulePin('kanvaser');
    return trimmedPin === '6666' || trimmedPin === customKanvaserPin;
  }

  if (targetRole === 'OWNER' || targetRole === 'MANAGER') {
    const customManagerPin = getManagerPin ? getManagerPin() : '1234';
    return trimmedPin === '1234' || trimmedPin === customManagerPin;
  }

  if (targetRole === 'DEVELOPER' || targetRole === 'SUPER_ADMIN') {
    const masterAdmin = getMasterSuperAdmin();
    const customRootPin = masterAdmin?.pin;
    return trimmedPin === '9999' || trimmedPin === customRootPin;
  }

  return false;
};

export const getRoleMeta = (role: UserRole) => {
  switch (role) {
    case 'DEVELOPER':
    case 'SUPER_ADMIN':
      return {
        name: 'Developer ROOT',
        badgeText: '[Role: Developer ROOT]',
        shortLabel: 'Developer',
        bgClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-900 [body.light-theme_&]:border-rose-300',
        dotColor: 'bg-rose-400',
        desc: 'Akses tak terbatas ke SELURUH modul sistem dan Super Admin 🔒 ROOT.',
      };
    case 'OWNER':
    case 'MANAGER':
      return {
        name: 'Manager / Owner',
        badgeText: '[Role: Manager]',
        shortLabel: 'Manager',
        bgClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-900 [body.light-theme_&]:border-amber-300',
        dotColor: 'bg-amber-400',
        desc: 'Akses penuh seluruh modul eksekutif, operasional, logistik, dan keuangan.',
      };
    case 'KANVASER':
      return {
        name: 'Sales & Kanvaser',
        badgeText: '[Role: Sales & Kanvaser]',
        shortLabel: 'Kanvaser / Sales',
        bgClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40 [body.light-theme_&]:bg-sky-100 [body.light-theme_&]:text-sky-900 [body.light-theme_&]:border-sky-300',
        dotColor: 'bg-sky-400',
        desc: 'Akses khusus Sales & Kanvas dan Sales Order.',
      };
    case 'GUDANG':
      return {
        name: 'Kepala Gudang',
        badgeText: '[Role: Kepala Gudang]',
        shortLabel: 'Gudang',
        bgClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border-emerald-300',
        dotColor: 'bg-emerald-400',
        desc: 'Akses khusus Kepala Gudang dan Master SKU, Batch & Harga.',
      };
    case 'FINANCE':
      return {
        name: 'Finance & AR',
        badgeText: '[Role: Finance & AR]',
        shortLabel: 'Finance & AR',
        bgClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40 [body.light-theme_&]:bg-purple-100 [body.light-theme_&]:text-purple-900 [body.light-theme_&]:border-purple-300',
        dotColor: 'bg-purple-400',
        desc: 'Akses khusus Finance & Akuntansi dan AR & Penagihan.',
      };
    case 'HRD':
      return {
        name: 'Staf HRD',
        badgeText: '[Role: HRD]',
        shortLabel: 'HRD',
        bgClass: 'bg-pink-500/20 text-pink-300 border-pink-500/40 [body.light-theme_&]:bg-pink-100 [body.light-theme_&]:text-pink-900 [body.light-theme_&]:border-pink-300',
        dotColor: 'bg-pink-400',
        desc: 'Akses khusus modul HRD.',
      };
    case 'CASHIER':
    default:
      return {
        name: 'Admin Sales',
        badgeText: '[Role: Admin Sales]',
        shortLabel: 'Admin Sales',
        bgClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border-cyan-300',
        dotColor: 'bg-cyan-400',
        desc: 'Akses Dashboard (read-only) dan AR & Penagihan.',
      };
  }
};

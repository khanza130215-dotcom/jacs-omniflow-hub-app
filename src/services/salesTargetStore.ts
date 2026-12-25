import { distIndexedDB } from './omniFlowRepository';

export interface SalesTargetRecord {
  id: string;
  salesId: string;
  salesName: string;
  targetOmzet: number;
  targetEc: number; // Effective Call target (e.g. outlets visited / ordered)
  periodMonth: string; // e.g. "2026-12"
  commissionRate: number; // e.g. 0.02 (2%)
  updatedAt: string;
}

export const SALES_TARGETS_UPDATED_EVENT = 'dist_sales_targets_updated';

const STORAGE_KEY = 'jacs_dist_sales_targets_v2';

export const DEFAULT_INITIAL_SALES_TARGETS: SalesTargetRecord[] = [];

const LEGACY_SALES_TARGET_KEYS = [
  'jacs_dist_sales_targets',
  'jacs_dist_sales_targets_v1',
];

const purgeLegacySalesTargetKeys = (): void => {
  try {
    if (typeof window !== 'undefined') {
      LEGACY_SALES_TARGET_KEYS.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // ignore
  }
};

export const loadSalesTargets = async (): Promise<SalesTargetRecord[]> => {
  purgeLegacySalesTargetKeys();
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      return Array.isArray(parsed) ? parsed : [];
    }
    return [];
  } catch (e) {
    console.error('Error loading sales targets from localStorage:', e);
  }
  return [];
};

export const saveSalesTargetRecord = async (record: SalesTargetRecord): Promise<void> => {
  try {
    const existing = await loadSalesTargets();
    const idx = existing.findIndex((r) => r.id === record.id || (r.salesId === record.salesId && r.periodMonth === record.periodMonth));
    let next: SalesTargetRecord[];
    if (idx >= 0) {
      next = [...existing];
      next[idx] = { ...existing[idx], ...record, updatedAt: new Date().toISOString() };
    } else {
      next = [record, ...existing];
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SALES_TARGETS_UPDATED_EVENT));
  } catch (e) {
    console.error('Error saving sales target:', e);
  }
};

export const getCachedSalesTargetsSync = (): SalesTargetRecord[] => {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (e) {
    // fallback
  }
  return DEFAULT_INITIAL_SALES_TARGETS;
};

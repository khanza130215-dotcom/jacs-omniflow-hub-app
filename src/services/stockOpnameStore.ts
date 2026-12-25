import { distIndexedDB } from './omniFlowRepository';

export interface StockOpnameItem {
  productId: string;
  productName: string;
  sku: string;
  batchNumber?: string;
  systemQty: number;
  physicalQty: number;
  diffQty: number;
  hpp: number;
  diffHpp: number;
  unit: string;
}

export interface StockOpnameRecord {
  id: string;
  opnameNumber: string;
  items: StockOpnameItem[];
  status: 'MENUNGGU_REKONSILIASI' | 'DISETUJUI' | 'DIHITUNG_ULANG';
  submittedBy: string;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
  notes?: string;
}

export interface WarehouseMutationItem {
  productId: string;
  productName: string;
  sku: string;
  qty: number;
  unit: string;
  batchNumber?: string;
}

export interface WarehouseMutationRecord {
  id: string;
  mutationNumber: string;
  fromWarehouse: string;
  toWarehouse: string;
  items: WarehouseMutationItem[];
  transferDate: string;
  driverName: string;
  plateNumber: string;
  notes: string;
  status: 'TERKIRIM' | 'DITERIMA';
  createdBy: string;
  createdAt: string;
}

export const STOCK_OPNAMES_UPDATED_EVENT = 'omniflow_stock_opnames_updated';
export const WAREHOUSE_MUTATIONS_UPDATED_EVENT = 'omniflow_warehouse_mutations_updated';

export const loadStockOpnames = async (): Promise<StockOpnameRecord[]> => {
  try {
    const list = await distIndexedDB.getAllRecords('dist_stock_opnames');
    if (list && list.length > 0) return list as StockOpnameRecord[];
  } catch {}
  try {
    const raw = localStorage.getItem('omniflow_dist_stock_opnames');
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
};

export const saveStockOpnameRecord = async (record: StockOpnameRecord): Promise<StockOpnameRecord[]> => {
  try {
    await distIndexedDB.saveRecord('dist_stock_opnames', record);
  } catch {}
  try {
    const existing = await loadStockOpnames();
    const idx = existing.findIndex((r) => r.id === record.id);
    let next: StockOpnameRecord[];
    if (idx >= 0) {
      next = [...existing];
      next[idx] = record;
    } else {
      next = [record, ...existing];
    }
    localStorage.setItem('omniflow_dist_stock_opnames', JSON.stringify(next));
    window.dispatchEvent(new Event(STOCK_OPNAMES_UPDATED_EVENT));
    return next;
  } catch {
    return [];
  }
};

export const loadWarehouseMutations = async (): Promise<WarehouseMutationRecord[]> => {
  try {
    const list = await distIndexedDB.getAllRecords('dist_warehouse_mutations');
    if (list && list.length > 0) return list as WarehouseMutationRecord[];
  } catch {}
  try {
    const raw = localStorage.getItem('omniflow_dist_warehouse_mutations');
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
};

export const saveWarehouseMutationRecord = async (record: WarehouseMutationRecord): Promise<WarehouseMutationRecord[]> => {
  try {
    await distIndexedDB.saveRecord('dist_warehouse_mutations', record);
  } catch {}
  try {
    const existing = await loadWarehouseMutations();
    const next = [record, ...existing];
    localStorage.setItem('omniflow_dist_warehouse_mutations', JSON.stringify(next));
    window.dispatchEvent(new Event(WAREHOUSE_MUTATIONS_UPDATED_EVENT));
    return next;
  } catch {
    return [];
  }
};

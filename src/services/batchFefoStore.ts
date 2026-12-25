import { ArmadaItem, OrderItem, ProductMasterItem } from '../types';
import { distIndexedDB } from './omniFlowRepository';

export interface DistInventoryBatch {
  id: string;
  product_id: string;
  product_name: string;
  sku?: string;
  unit?: string;
  batch_number: string;
  initial_qty: number;
  qty: number; // Sisa qty fisik tersedia pada batch ini
  expired_date: string; // ISO YYYY-MM-DD
  po_number?: string;
  supplier?: string;
  received_at: string;
  warehouse_zone?: 'ACTIVE_WH' | 'QUARANTINE_WH';
  quarantine_reason?: string;
  quarantined_at?: string;
  return_id?: string;
  source_invoice_id?: string;
  version_number?: number;
  client_transaction_uuid?: string;
  created_at?: string;
  updated_at?: string;
}

export interface DistSalesOrderRecord {
  id: string; // sama dengan OrderItem.id (e.g. ORD-12345)
  customer_id: string;
  customer_name: string;
  items: Array<{
    productId: string;
    productName: string;
    qty: number;
    unit: string;
    price: number;
    subtotal: number;
  }>;
  total_amount: number;
  status: 'Open / Allocated' | 'Picked / DO Issued' | 'Invoiced' | 'Cancelled';
  picking_status: 'PENDING_PICK' | 'FEFO_LOCKED';
  stock_allocated_locked: boolean;
  locked_promo_codes: string[];
  locked_promo_discount_rp: number;
  locked_promo_bonus_rp: number;
  locked_principal_claim_rp: number;
  do_id?: string;
  created_by: string;
  version_number?: number;
  client_transaction_uuid?: string;
  created_at: string;
  updated_at?: string;
}

export interface FefoBatchAllocationLine {
  productId: string;
  productName: string;
  sku?: string;
  unit?: string;
  batchId: string;
  batchNumber: string;
  expiredDate: string;
  qty: number;
  daysUntilExpiry: number;
}

export interface DistDeliveryOrderRecord {
  id: string; // DO-xxx / SJ-xxx
  order_id: string;
  so_id: string;
  customer_name: string;
  driver_id?: string;
  driver_name: string;
  vehicle_id?: string;
  vehicle_plate?: string;
  status: 'FEFO_LOCKED' | 'Dispatched' | 'Short-Shipped' | 'Delivered';
  fefo_allocations: FefoBatchAllocationLine[];
  total_koli: number;
  picked_by: string;
  picked_at: string;
  version_number?: number;
  client_transaction_uuid?: string;
  created_at: string;
  updated_at?: string;
}

export interface FefoPickingPlanItem {
  productId: string;
  productName: string;
  requestedQty: number;
  allocatedQty: number;
  shortageQty: number;
  allocations: FefoBatchAllocationLine[];
}

export interface FefoPickingPlanResult {
  orderId: string;
  totalRequestedQty: number;
  totalAllocatedQty: number;
  totalShortageQty: number;
  isFullyCoveredByBatches: boolean;
  lines: FefoPickingPlanItem[];
  flatAllocations: FefoBatchAllocationLine[];
}

const BATCH_CACHE_KEY = 'omniflow_dist_inventory_batches_v1';
const SO_CACHE_KEY = 'omniflow_dist_sales_orders_v1';
const DO_CACHE_KEY = 'omniflow_dist_delivery_orders_v1';

export const DIST_BATCHES_UPDATED_EVENT = 'omniflow_dist_batches_updated';
export const DIST_SO_UPDATED_EVENT = 'omniflow_dist_so_updated';
export const DIST_DO_UPDATED_EVENT = 'omniflow_dist_do_updated';

const makeUuid = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `uuid-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
};

export const INITIAL_INVENTORY_BATCHES: DistInventoryBatch[] = [];

const emitEvent = (name: string) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name));
  }
};

export const getCachedBatchesSync = (): DistInventoryBatch[] => {
  try {
    const raw = localStorage.getItem(BATCH_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as DistInventoryBatch[]).filter(
          (x) => !x.client_transaction_uuid?.startsWith('seed-') && x.id !== 'BAT-QUAR-RET0002'
        );
      }
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedBatchesSync = (batches: DistInventoryBatch[]) => {
  try {
    localStorage.setItem(BATCH_CACHE_KEY, JSON.stringify(batches));
  } catch {
    // ignore
  }
};

export const getCachedSalesOrdersSync = (): DistSalesOrderRecord[] => {
  try {
    const raw = localStorage.getItem(SO_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedSalesOrdersSync = (list: DistSalesOrderRecord[]) => {
  try {
    localStorage.setItem(SO_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
};

export const getCachedDeliveryOrdersSync = (): DistDeliveryOrderRecord[] => {
  try {
    const raw = localStorage.getItem(DO_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedDeliveryOrdersSync = (list: DistDeliveryOrderRecord[]) => {
  try {
    localStorage.setItem(DO_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
};

const isLegacySeedBatch = (b: DistInventoryBatch): boolean =>
  Boolean(b.client_transaction_uuid?.startsWith('seed-')) ||
  b.id === 'BAT-QUAR-RET0002';

const normalizeBatchZone = (b: DistInventoryBatch): DistInventoryBatch => ({
  ...b,
  warehouse_zone: b.warehouse_zone || 'ACTIVE_WH',
});

export const loadInventoryBatches = async (): Promise<DistInventoryBatch[]> => {
  try {
    const records = (await distIndexedDB.getAllRecords('dist_inventory_batches')) as DistInventoryBatch[];
    if (records && records.length > 0) {
      for (const old of records.filter(isLegacySeedBatch)) {
        if (old.id) await distIndexedDB.deleteRecord('dist_inventory_batches', old.id);
      }
      const clean = records.filter((b) => !isLegacySeedBatch(b)).map(normalizeBatchZone);
      const sorted = sortBatchesFefo(clean);
      setCachedBatchesSync(sorted);
      return sorted;
    }
    setCachedBatchesSync([]);
    return [];
  } catch {
    return sortBatchesFefo(getCachedBatchesSync().map(normalizeBatchZone));
  }
};

export const loadSalesOrdersStore = async (): Promise<DistSalesOrderRecord[]> => {
  try {
    const records = (await distIndexedDB.getAllRecords('dist_sales_orders')) as DistSalesOrderRecord[];
    if (records && records.length > 0) {
      setCachedSalesOrdersSync(records);
      return records;
    }
  } catch {
    // ignore
  }
  return getCachedSalesOrdersSync();
};

export const loadDeliveryOrdersStore = async (): Promise<DistDeliveryOrderRecord[]> => {
  try {
    const records = (await distIndexedDB.getAllRecords('dist_delivery_orders')) as DistDeliveryOrderRecord[];
    if (records && records.length > 0) {
      setCachedDeliveryOrdersSync(records);
      return records;
    }
  } catch {
    // ignore
  }
  return getCachedDeliveryOrdersSync();
};

export const daysUntilExpiry = (expiredDate: string): number => {
  if (!expiredDate) return 9999;
  const expMs = new Date(`${expiredDate}T00:00:00`).getTime();
  if (Number.isNaN(expMs)) return 9999;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.ceil((expMs - todayMidnight) / (1000 * 60 * 60 * 24));
};

export const sortBatchesFefo = (batches: DistInventoryBatch[]): DistInventoryBatch[] => {
  return [...batches].sort((a, b) => {
    const dateA = a.expired_date || '9999-12-31';
    const dateB = b.expired_date || '9999-12-31';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.received_at || '').localeCompare(b.received_at || '');
  });
};

export const validateBatchAndExpiryInput = (
  batchNumber: string,
  expiredDate: string
): { valid: boolean; error?: string } => {
  const cleanBatch = (batchNumber || '').trim();
  const cleanDate = (expiredDate || '').trim();

  if (cleanBatch.length < 3) {
    return {
      valid: false,
      error: 'Nomor Batch wajib diisi (minimal 3 karakter, contoh: AQA-202612-01).',
    };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return {
      valid: false,
      error: 'Tanggal Kedaluwarsa (Expired Date) wajib diisi dengan format valid.',
    };
  }
  const parsedDate = new Date(`${cleanDate}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    return {
      valid: false,
      error: 'Tanggal Kedaluwarsa tidak valid.',
    };
  }
  if (daysUntilExpiry(cleanDate) < 0) {
    return {
      valid: false,
      error: `Tanggal Kedaluwarsa (${cleanDate}) sudah lewat hari ini. Barang kadaluarsa dilarang masuk stok aktif!`,
    };
  }
  return { valid: true };
};

export const receiveInventoryBatch = async (params: {
  productId: string;
  productName: string;
  sku?: string;
  unit?: string;
  batchNumber: string;
  expiredDate: string;
  qty: number;
  poNumber?: string;
  supplier?: string;
  actor?: string;
}): Promise<{ batches: DistInventoryBatch[]; savedBatch: DistInventoryBatch }> => {
  const {
    productId,
    productName,
    sku,
    unit = 'Unit',
    batchNumber,
    expiredDate,
    qty,
    poNumber,
    supplier,
    actor = 'Kepala Gudang',
  } = params;

  const cleanBatch = batchNumber.trim().toUpperCase();
  const cleanDate = expiredDate.trim();
  const existing = await loadInventoryBatches();

  const matchExisting = existing.find(
    (b) =>
      b.product_id === productId &&
      b.batch_number.trim().toUpperCase() === cleanBatch &&
      b.expired_date === cleanDate
  );

  const nowIso = new Date().toISOString();
  const savedBatch: DistInventoryBatch = matchExisting
    ? {
        ...matchExisting,
        initial_qty: matchExisting.initial_qty + qty,
        qty: matchExisting.qty + qty,
        po_number: poNumber || matchExisting.po_number,
        supplier: supplier || matchExisting.supplier,
        version_number: (matchExisting.version_number || 1) + 1,
        client_transaction_uuid: makeUuid(),
        updated_at: nowIso,
      }
    : {
        id: `BAT-${productId.replace(/[^A-Z0-9]/gi, '').slice(0, 6)}-${Date.now().toString().slice(-5)}`,
        product_id: productId,
        product_name: productName,
        sku,
        unit,
        batch_number: cleanBatch,
        initial_qty: qty,
        qty,
        expired_date: cleanDate,
        po_number: poNumber,
        supplier,
        received_at: nowIso,
        version_number: 1,
        client_transaction_uuid: makeUuid(),
        created_at: nowIso,
        updated_at: nowIso,
      };

  await distIndexedDB.saveRecord('dist_inventory_batches', savedBatch);
  const nextBatches = sortBatchesFefo(
    matchExisting
      ? existing.map((b) => (b.id === savedBatch.id ? savedBatch : b))
      : [savedBatch, ...existing]
  );
  setCachedBatchesSync(nextBatches);
  emitEvent(DIST_BATCHES_UPDATED_EVENT);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-BAT-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'RECEIVE_INVENTORY_BATCH',
    details: `Inbound batch ${savedBatch.batch_number} (ED: ${savedBatch.expired_date}) +${qty} ${unit} untuk ${productName}${poNumber ? ` • PO ${poNumber}` : ''}`,
    target_id: savedBatch.id,
    created_at: nowIso,
  });

  return { batches: nextBatches, savedBatch };
};

export const createAndPersistSalesOrderRecord = async (params: {
  order: OrderItem;
  customerId: string;
  lockedPromoCodes: string[];
  lockedDiscountRp: number;
  lockedBonusRp: number;
  lockedPrincipalClaimRp: number;
  createdBy: string;
}): Promise<DistSalesOrderRecord> => {
  const {
    order,
    customerId,
    lockedPromoCodes,
    lockedDiscountRp,
    lockedBonusRp,
    lockedPrincipalClaimRp,
    createdBy,
  } = params;

  const nowIso = new Date().toISOString();
  const record: DistSalesOrderRecord = {
    id: order.id,
    customer_id: customerId || order.customerName,
    customer_name: order.customerName,
    items:
      order.orderItems && order.orderItems.length > 0
        ? order.orderItems
        : [
            {
              productId: 'PRD-01',
              productName: order.items || 'Minyak Goreng Sunco 2L',
              qty: order.totalKoli || order.totalGalon || 1,
              unit: 'Unit',
              price: order.totalAmount || 0,
              subtotal: order.totalAmount || 0,
            },
          ],
    total_amount: order.totalAmount,
    status: 'Open / Allocated',
    picking_status: 'PENDING_PICK',
    stock_allocated_locked: true,
    locked_promo_codes: lockedPromoCodes,
    locked_promo_discount_rp: lockedDiscountRp,
    locked_promo_bonus_rp: lockedBonusRp,
    locked_principal_claim_rp: lockedPrincipalClaimRp,
    created_by: createdBy,
    version_number: 1,
    client_transaction_uuid: makeUuid(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_sales_orders', record);
  const existing = await loadSalesOrdersStore();
  const next = [record, ...existing.filter((r) => r.id !== record.id)];
  setCachedSalesOrdersSync(next);
  emitEvent(DIST_SO_UPDATED_EVENT);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-SO-${Date.now().toString().slice(-6)}`,
    actor: createdBy,
    action: 'CREATE_SALES_ORDER_ALLOCATION',
    details: `SO #${order.id} (${order.customerName}) mengunci alokasi stok tanpa memotong fisik${lockedPromoCodes.length > 0 ? ` • Kunci Kuota Promo: ${lockedPromoCodes.join(', ')}` : ''}`,
    target_id: order.id,
    created_at: nowIso,
  });

  return record;
};

const matchesBatchProduct = (
  batch: DistInventoryBatch,
  item: { productId?: string; productName?: string },
  products: ProductMasterItem[]
): boolean => {
  if (item.productId && batch.product_id === item.productId) return true;
  const matchedProd = products.find(
    (p) =>
      p.id === item.productId ||
      (item.productName && p.name.toLowerCase() === item.productName.toLowerCase()) ||
      (item.productName && item.productName.toLowerCase().includes(p.name.toLowerCase().slice(0, 14)))
  );
  if (matchedProd && batch.product_id === matchedProd.id) return true;
  if (
    item.productName &&
    batch.product_name.toLowerCase().includes(item.productName.toLowerCase().slice(0, 14))
  ) {
    return true;
  }
  return false;
};

export const computeFefoPickingPlan = (
  order: OrderItem,
  batches: DistInventoryBatch[],
  products: ProductMasterItem[]
): FefoPickingPlanResult => {
  const orderLines =
    order.orderItems && order.orderItems.length > 0
      ? order.orderItems
      : [
          {
            productId: 'PRD-01',
            productName: order.items || 'Minyak Goreng Sunco 2L',
            qty: order.totalKoli || order.totalGalon || 1,
            unit: 'Tabung',
            price: 0,
            subtotal: 0,
          },
        ];

  const sortedBatches = sortBatchesFefo(batches).map((b) => ({ ...b }));
  const lines: FefoPickingPlanItem[] = [];
  const flatAllocations: FefoBatchAllocationLine[] = [];

  for (const item of orderLines) {
    const requestedQty = Math.max(0, item.qty || 0);
    let remainingNeed = requestedQty;
    const lineAllocations: FefoBatchAllocationLine[] = [];

    // Strictly pick ONLY from ACTIVE_WH (exclude QUARANTINE_WH batches!)
    const candidateBatches = sortedBatches.filter(
      (b) =>
        b.qty > 0 &&
        (b.warehouse_zone || 'ACTIVE_WH') === 'ACTIVE_WH' &&
        matchesBatchProduct(b, item, products)
    );

    for (const batch of candidateBatches) {
      if (remainingNeed <= 0) break;
      const takeQty = Math.min(batch.qty, remainingNeed);
      if (takeQty <= 0) continue;

      batch.qty -= takeQty;
      remainingNeed -= takeQty;

      const allocLine: FefoBatchAllocationLine = {
        productId: batch.product_id,
        productName: item.productName || batch.product_name,
        sku: batch.sku,
        unit: item.unit || batch.unit || 'Unit',
        batchId: batch.id,
        batchNumber: batch.batch_number,
        expiredDate: batch.expired_date,
        qty: takeQty,
        daysUntilExpiry: daysUntilExpiry(batch.expired_date),
      };
      lineAllocations.push(allocLine);
      flatAllocations.push(allocLine);
    }

    const allocatedQty = requestedQty - remainingNeed;
    lines.push({
      productId: item.productId,
      productName: item.productName,
      requestedQty,
      allocatedQty,
      shortageQty: remainingNeed,
      allocations: lineAllocations,
    });
  }

  const totalRequestedQty = lines.reduce((s, l) => s + l.requestedQty, 0);
  const totalAllocatedQty = lines.reduce((s, l) => s + l.allocatedQty, 0);
  const totalShortageQty = Math.max(0, totalRequestedQty - totalAllocatedQty);

  return {
    orderId: order.id,
    totalRequestedQty,
    totalAllocatedQty,
    totalShortageQty,
    isFullyCoveredByBatches: totalShortageQty === 0,
    lines,
    flatAllocations,
  };
};

export const lockAndCommitFefoPickingForDO = async (params: {
  order: OrderItem;
  armada?: ArmadaItem;
  products: ProductMasterItem[];
  pickedBy?: string;
}): Promise<{
  doRecord: DistDeliveryOrderRecord;
  plan: FefoPickingPlanResult;
  updatedBatches: DistInventoryBatch[];
}> => {
  const { order, armada, products, pickedBy = 'Kepala Gudang' } = params;

  const existingDOs = await loadDeliveryOrdersStore();
  const alreadyLockedDO = existingDOs.find(
    (d) => d.order_id === order.id && d.fefo_allocations && d.fefo_allocations.length > 0
  );

  const currentBatches = await loadInventoryBatches();
  if (alreadyLockedDO) {
    return {
      doRecord: alreadyLockedDO,
      plan: {
        orderId: order.id,
        totalRequestedQty: alreadyLockedDO.total_koli,
        totalAllocatedQty: alreadyLockedDO.total_koli,
        totalShortageQty: 0,
        isFullyCoveredByBatches: true,
        lines: [],
        flatAllocations: alreadyLockedDO.fefo_allocations,
      },
      updatedBatches: currentBatches,
    };
  }

  const plan = computeFefoPickingPlan(order, currentBatches, products);
  const nowIso = new Date().toISOString();

  // Deduct allocated quantities from dist_inventory_batches
  const deductionByBatchId: Record<string, number> = {};
  for (const alloc of plan.flatAllocations) {
    deductionByBatchId[alloc.batchId] = (deductionByBatchId[alloc.batchId] || 0) + alloc.qty;
  }

  const nextBatches: DistInventoryBatch[] = [];
  for (const batch of currentBatches) {
    const deduct = deductionByBatchId[batch.id] || 0;
    if (deduct > 0) {
      const updatedBatch: DistInventoryBatch = {
        ...batch,
        qty: Math.max(0, batch.qty - deduct),
        version_number: (batch.version_number || 1) + 1,
        client_transaction_uuid: makeUuid(),
        updated_at: nowIso,
      };
      await distIndexedDB.saveRecord('dist_inventory_batches', updatedBatch);
      nextBatches.push(updatedBatch);
    } else {
      nextBatches.push(batch);
    }
  }
  const sortedNext = sortBatchesFefo(nextBatches);
  setCachedBatchesSync(sortedNext);
  emitEvent(DIST_BATCHES_UPDATED_EVENT);

  const doNumber = `DO-${order.id.replace('ORD-', '')}`;
  const doRecord: DistDeliveryOrderRecord = {
    id: doNumber,
    order_id: order.id,
    so_id: order.salesOrderId || order.id,
    customer_name: order.customerName,
    driver_id: order.assignedDriverId || undefined,
    driver_name: armada?.driverName || order.driver || 'Driver Gudang',
    vehicle_id: armada?.id || order.vehicleId,
    vehicle_plate: armada?.plateNumber || order.vehiclePlate,
    status: 'FEFO_LOCKED',
    fefo_allocations: plan.flatAllocations,
    total_koli: order.totalKoli || order.totalGalon || plan.totalRequestedQty,
    picked_by: pickedBy,
    picked_at: nowIso,
    version_number: 1,
    client_transaction_uuid: makeUuid(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_delivery_orders', doRecord);
  const nextDOs = [doRecord, ...existingDOs.filter((d) => d.id !== doRecord.id)];
  setCachedDeliveryOrdersSync(nextDOs);
  emitEvent(DIST_DO_UPDATED_EVENT);

  // Sync linked dist_sales_orders if present
  const existingSOs = await loadSalesOrdersStore();
  const linkedSO = existingSOs.find((s) => s.id === order.id);
  if (linkedSO) {
    const updatedSO: DistSalesOrderRecord = {
      ...linkedSO,
      status: 'Picked / DO Issued',
      picking_status: 'FEFO_LOCKED',
      do_id: doNumber,
      version_number: (linkedSO.version_number || 1) + 1,
      updated_at: nowIso,
    };
    await distIndexedDB.saveRecord('dist_sales_orders', updatedSO);
    setCachedSalesOrdersSync(existingSOs.map((s) => (s.id === updatedSO.id ? updatedSO : s)));
    emitEvent(DIST_SO_UPDATED_EVENT);
  }

  const batchAuditLabel =
    plan.flatAllocations.length > 0
      ? plan.flatAllocations
          .map((a) => `${a.batchNumber}(ED:${a.expiredDate}) x${a.qty}`)
          .join(', ')
      : 'Non-Batch / Manual Pick';

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-FEFO-${Date.now().toString().slice(-6)}`,
    actor: pickedBy,
    action: 'FEFO_PICKING_LOCK_DO',
    details: `${doNumber} terkunci FEFO otomatis untuk SO #${order.id} (${order.customerName}) -> Batch: ${batchAuditLabel}`,
    target_id: doNumber,
    created_at: nowIso,
  });

  return { doRecord, plan, updatedBatches: sortedNext };
};

/**
 * Adjusts FEFO batches & DO/SO records when unloading encounters a short-shipment (selisih bongkar).
 * Returns shortQty in reverse-FEFO order so the earliest-expiring units remain shipped.
 */
export const adjustFefoPickingForShortShipDO = async (params: {
  order: OrderItem;
  deliveredItems: Array<{
    productId: string;
    productName: string;
    orderedQty: number;
    deliveredQty: number;
    unit: string;
    price: number;
  }>;
  updatedTotalAmount: number;
  lockedPromoCodes: string[];
  lockedDiscountRp: number;
  lockedBonusRp: number;
  lockedPrincipalClaimRp: number;
  actor?: string;
}): Promise<{
  updatedBatches: DistInventoryBatch[];
  updatedAllocations: NonNullable<OrderItem['fefoBatchAllocations']>;
}> => {
  const {
    order,
    deliveredItems,
    updatedTotalAmount,
    lockedPromoCodes,
    lockedDiscountRp,
    lockedBonusRp,
    lockedPrincipalClaimRp,
    actor = 'Kepala Gudang',
  } = params;

  const nowIso = new Date().toISOString();
  const currentBatches = await loadInventoryBatches();
  const currentAllocations = [...(order.fefoBatchAllocations || [])];
  const restoreQtyByBatchId: Record<string, number> = {};
  const nextAllocations: NonNullable<OrderItem['fefoBatchAllocations']> = [];

  for (const line of deliveredItems) {
    const shortQty = Math.max(0, line.orderedQty - line.deliveredQty);
    const matchingAllocs = currentAllocations.filter(
      (a) =>
        a.productId === line.productId ||
        a.productName.toLowerCase().includes(line.productName.toLowerCase().slice(0, 12))
    );

    if (matchingAllocs.length === 0) continue;

    // Return shortQty from latest-expiry picked batch first (reverse FEFO)
    let remainingToReturn = shortQty;
    const sortedDesc = [...matchingAllocs].sort((a, b) =>
      (b.expiredDate || '').localeCompare(a.expiredDate || '')
    );

    for (const alloc of sortedDesc) {
      if (remainingToReturn > 0) {
        const returnFromAlloc = Math.min(alloc.qty, remainingToReturn);
        remainingToReturn -= returnFromAlloc;
        if (returnFromAlloc > 0) {
          restoreQtyByBatchId[alloc.batchId] =
            (restoreQtyByBatchId[alloc.batchId] || 0) + returnFromAlloc;
        }
        const keptQty = alloc.qty - returnFromAlloc;
        if (keptQty > 0) {
          nextAllocations.push({ ...alloc, qty: keptQty });
        }
      } else {
        nextAllocations.push(alloc);
      }
    }
  }

  // Keep allocations sorted chronologically by FEFO
  nextAllocations.sort((a, b) => a.expiredDate.localeCompare(b.expiredDate));

  // Restore physical batch qtys ONLY if DO stock was already deducted on dispatch
  let nextBatches = currentBatches;
  if (order.stockDeductedOnDispatch && Object.keys(restoreQtyByBatchId).length > 0) {
    nextBatches = currentBatches.map((batch) => {
      const addBack = restoreQtyByBatchId[batch.id] || 0;
      if (addBack <= 0) return batch;
      const updatedBatch: DistInventoryBatch = {
        ...batch,
        qty: batch.qty + addBack,
        warehouse_zone: 'ACTIVE_WH',
        version_number: (batch.version_number || 1) + 1,
        client_transaction_uuid: makeUuid(),
        updated_at: nowIso,
      };
      void distIndexedDB.saveRecord('dist_inventory_batches', updatedBatch);
      return updatedBatch;
    });
    nextBatches = sortBatchesFefo(nextBatches);
    setCachedBatchesSync(nextBatches);
    emitEvent(DIST_BATCHES_UPDATED_EVENT);
  }

  const totalDeliveredKoli = deliveredItems.reduce((s, i) => s + i.deliveredQty, 0);
  const existingDOs = await loadDeliveryOrdersStore();
  const targetDO = existingDOs.find((d) => d.order_id === order.id);
  if (targetDO) {
    const updatedDO: DistDeliveryOrderRecord = {
      ...targetDO,
      status: 'Short-Shipped',
      total_koli: totalDeliveredKoli,
      fefo_allocations: nextAllocations.map((a) => ({
        productId: a.productId,
        productName: a.productName,
        batchId: a.batchId,
        batchNumber: a.batchNumber,
        expiredDate: a.expiredDate,
        qty: a.qty,
        daysUntilExpiry: daysUntilExpiry(a.expiredDate),
      })),
      version_number: (targetDO.version_number || 1) + 1,
      updated_at: nowIso,
    };
    await distIndexedDB.saveRecord('dist_delivery_orders', updatedDO);
    setCachedDeliveryOrdersSync(existingDOs.map((d) => (d.id === updatedDO.id ? updatedDO : d)));
    emitEvent(DIST_DO_UPDATED_EVENT);
  }

  const existingSOs = await loadSalesOrdersStore();
  const targetSO = existingSOs.find((s) => s.id === order.id);
  if (targetSO) {
    const updatedSO: DistSalesOrderRecord = {
      ...targetSO,
      items: deliveredItems.map((i) => ({
        productId: i.productId,
        productName: i.productName,
        qty: i.deliveredQty,
        unit: i.unit,
        price: i.price,
        subtotal: i.deliveredQty * i.price,
      })),
      total_amount: updatedTotalAmount,
      locked_promo_codes: lockedPromoCodes,
      locked_promo_discount_rp: lockedDiscountRp,
      locked_promo_bonus_rp: lockedBonusRp,
      locked_principal_claim_rp: lockedPrincipalClaimRp,
      version_number: (targetSO.version_number || 1) + 1,
      updated_at: nowIso,
    };
    await distIndexedDB.saveRecord('dist_sales_orders', updatedSO);
    setCachedSalesOrdersSync(existingSOs.map((s) => (s.id === updatedSO.id ? updatedSO : s)));
    emitEvent(DIST_SO_UPDATED_EVENT);
  }

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-DOADJ-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'DO_SHORT_SHIP_ADJUSTMENT',
    details: `Selisih Bongkar DO #${order.doNumber || order.id} (${order.customerName}) -> Total dikirim: ${totalDeliveredKoli} Koli • Tagihan Net: Rp ${updatedTotalAmount.toLocaleString('id-ID')}`,
    target_id: order.id,
    created_at: nowIso,
  });

  return { updatedBatches: nextBatches, updatedAllocations: nextAllocations };
};

export const moveBatchToQuarantine = async (params: {
  batchId: string;
  qty: number;
  reason: string;
  actor?: string;
}): Promise<{
  batches: DistInventoryBatch[];
  movedBatch?: DistInventoryBatch;
  sourceBatch?: DistInventoryBatch;
}> => {
  const { batchId, qty, reason, actor = 'Kepala Gudang' } = params;
  const batches = await loadInventoryBatches();
  const source = batches.find((b) => b.id === batchId);
  if (!source || source.qty <= 0 || qty <= 0) {
    return { batches };
  }

  const moveQty = Math.min(source.qty, qty);
  const nowIso = new Date().toISOString();
  const updatedSource: DistInventoryBatch = {
    ...source,
    qty: Math.max(0, source.qty - moveQty),
    version_number: (source.version_number || 1) + 1,
    client_transaction_uuid: makeUuid(),
    updated_at: nowIso,
  };

  const quarantineBatch: DistInventoryBatch = {
    id: `BAT-QUAR-${Date.now().toString().slice(-6)}`,
    product_id: source.product_id,
    product_name: source.product_name,
    sku: source.sku,
    unit: source.unit,
    batch_number: `${source.batch_number}-Q`,
    initial_qty: moveQty,
    qty: moveQty,
    expired_date: source.expired_date,
    po_number: source.po_number,
    supplier: source.supplier,
    received_at: source.received_at,
    warehouse_zone: 'QUARANTINE_WH',
    quarantine_reason: reason.trim() || 'Isolasi QC / Risiko Kedaluwarsa',
    quarantined_at: nowIso,
    version_number: 1,
    client_transaction_uuid: makeUuid(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_inventory_batches', updatedSource);
  await distIndexedDB.saveRecord('dist_inventory_batches', quarantineBatch);

  const nextBatches = sortBatchesFefo([
    quarantineBatch,
    ...batches.map((b) => (b.id === updatedSource.id ? updatedSource : b)),
  ]);
  setCachedBatchesSync(nextBatches);
  emitEvent(DIST_BATCHES_UPDATED_EVENT);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-QUAR-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'MOVE_BATCH_TO_QUARANTINE',
    details: `${moveQty} ${source.unit || 'Unit'} batch ${source.batch_number} (${source.product_name}) dipindah ke QUARANTINE_WH. Alasan: ${quarantineBatch.quarantine_reason}`,
    target_id: quarantineBatch.id,
    created_at: nowIso,
  });

  return { batches: nextBatches, movedBatch: quarantineBatch, sourceBatch: updatedSource };
};

export const handleQuarantineAction = async (params: {
  batchId: string;
  action: 'RELEASE_TO_ACTIVE' | 'DISPOSE_AFKIR';
  qty?: number;
  actor?: string;
}): Promise<{
  batches: DistInventoryBatch[];
  processedQty: number;
  targetBatch?: DistInventoryBatch;
}> => {
  const { batchId, action, actor = 'Kepala Gudang' } = params;
  const batches = await loadInventoryBatches();
  const target = batches.find((b) => b.id === batchId);
  if (!target || target.qty <= 0) {
    return { batches, processedQty: 0 };
  }

  const processQty = Math.min(target.qty, params.qty && params.qty > 0 ? params.qty : target.qty);
  const nowIso = new Date().toISOString();

  const updatedQuarantine: DistInventoryBatch = {
    ...target,
    qty: Math.max(0, target.qty - processQty),
    version_number: (target.version_number || 1) + 1,
    client_transaction_uuid: makeUuid(),
    updated_at: nowIso,
  };
  await distIndexedDB.saveRecord('dist_inventory_batches', updatedQuarantine);

  let extraBatch: DistInventoryBatch | null = null;
  if (action === 'RELEASE_TO_ACTIVE') {
    const cleanBatchNo = target.batch_number.replace(/-Q$/, '');
    const matchingActive = batches.find(
      (b) =>
        (b.warehouse_zone || 'ACTIVE_WH') === 'ACTIVE_WH' &&
        b.product_id === target.product_id &&
        b.batch_number === cleanBatchNo &&
        b.expired_date === target.expired_date
    );
    if (matchingActive) {
      extraBatch = {
        ...matchingActive,
        qty: matchingActive.qty + processQty,
        version_number: (matchingActive.version_number || 1) + 1,
        updated_at: nowIso,
      };
    } else {
      extraBatch = {
        ...target,
        id: `BAT-REL-${Date.now().toString().slice(-6)}`,
        batch_number: cleanBatchNo,
        initial_qty: processQty,
        qty: processQty,
        warehouse_zone: 'ACTIVE_WH',
        quarantine_reason: undefined,
        quarantined_at: undefined,
        version_number: 1,
        client_transaction_uuid: makeUuid(),
        created_at: nowIso,
        updated_at: nowIso,
      };
    }
    await distIndexedDB.saveRecord('dist_inventory_batches', extraBatch);
  }

  const mapped = batches.map((b) => {
    if (b.id === updatedQuarantine.id) return updatedQuarantine;
    if (extraBatch && b.id === extraBatch.id) return extraBatch;
    return b;
  });
  if (extraBatch && !batches.some((b) => b.id === extraBatch!.id)) {
    mapped.push(extraBatch);
  }

  const nextBatches = sortBatchesFefo(mapped);
  setCachedBatchesSync(nextBatches);
  emitEvent(DIST_BATCHES_UPDATED_EVENT);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-QACT-${Date.now().toString().slice(-6)}`,
    actor,
    action: action === 'RELEASE_TO_ACTIVE' ? 'RELEASE_FROM_QUARANTINE' : 'DISPOSE_QUARANTINE_AFKIR',
    details:
      action === 'RELEASE_TO_ACTIVE'
        ? `${processQty} ${target.unit || 'Unit'} ${target.product_name} (${target.batch_number}) lolos QC & dikembalikan ke ACTIVE_WH`
        : `${processQty} ${target.unit || 'Unit'} ${target.product_name} (${target.batch_number}) diafkir/musnahkan dari QUARANTINE_WH`,
    target_id: target.id,
    created_at: nowIso,
  });

  return { batches: nextBatches, processedQty: processQty, targetBatch: target };
};

export const receiveSalesReturnToQuarantineBatch = async (params: {
  returnId: string;
  invoiceId: string;
  customerName: string;
  productId: string;
  productName: string;
  sku?: string;
  unit?: string;
  qty: number;
  batchNumber?: string;
  expiredDate?: string;
  reason: string;
  actor?: string;
}): Promise<{ batches: DistInventoryBatch[]; quarantineBatch: DistInventoryBatch }> => {
  const {
    returnId,
    invoiceId,
    customerName,
    productId,
    productName,
    sku,
    unit = 'Unit',
    qty,
    batchNumber,
    expiredDate,
    reason,
    actor = 'AR & Gudang',
  } = params;

  const existing = await loadInventoryBatches();
  const matchingActive = existing.find((b) => b.product_id === productId);
  const resolvedExp =
    expiredDate ||
    matchingActive?.expired_date ||
    new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const nowIso = new Date().toISOString();
  const safeBatchNo = (
    batchNumber ||
    `${sku || productId}-RET-${invoiceId.slice(-4)}`
  )
    .trim()
    .toUpperCase();

  const quarantineBatch: DistInventoryBatch = {
    id: `BAT-QUAR-${returnId}-${Date.now().toString().slice(-4)}`,
    product_id: productId,
    product_name: productName,
    sku: sku || matchingActive?.sku || productId,
    unit,
    batch_number: safeBatchNo.endsWith('-Q') ? safeBatchNo : `${safeBatchNo}-Q`,
    initial_qty: qty,
    qty,
    expired_date: resolvedExp,
    po_number: returnId,
    supplier: `Retur ${customerName}`,
    received_at: nowIso,
    warehouse_zone: 'QUARANTINE_WH',
    quarantine_reason: `Sales Return Faktur ${invoiceId} (${customerName}): ${reason}`,
    quarantined_at: nowIso,
    return_id: returnId,
    source_invoice_id: invoiceId,
    version_number: 1,
    client_transaction_uuid: makeUuid(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_inventory_batches', quarantineBatch);

  const nextBatches = sortBatchesFefo([quarantineBatch, ...existing]);
  setCachedBatchesSync(nextBatches);
  emitEvent(DIST_BATCHES_UPDATED_EVENT);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-SRET-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'SALES_RETURN_QUARANTINE_INTAKE',
    details: `Retur #${returnId} dari Faktur ${invoiceId} (${customerName}): ${qty} ${unit} ${productName} masuk ke QUARANTINE_WH (${quarantineBatch.batch_number}) untuk inspeksi QC Good vs Bad.`,
    target_id: quarantineBatch.id,
    created_at: nowIso,
  });

  return { batches: nextBatches, quarantineBatch };
};

export const inspectReturnQuarantineBatchSplit = async (params: {
  batchId: string;
  goodQty: number;
  badQty: number;
  returnId?: string;
  actor?: string;
}): Promise<{
  batches: DistInventoryBatch[];
  releasedGoodQty: number;
  disposedBadQty: number;
  targetBatch?: DistInventoryBatch;
}> => {
  const { batchId, goodQty, badQty, returnId, actor = 'Kepala Gudang (QC)' } = params;
  const batches = await loadInventoryBatches();
  const target = batches.find((b) => b.id === batchId);
  if (!target || target.qty <= 0) {
    return { batches, releasedGoodQty: 0, disposedBadQty: 0 };
  }

  const safeGood = Math.max(0, Math.min(target.qty, Math.round(goodQty)));
  const safeBad = Math.max(0, Math.min(target.qty - safeGood, Math.round(badQty)));
  const totalProcessed = safeGood + safeBad;
  if (totalProcessed <= 0) {
    return { batches, releasedGoodQty: 0, disposedBadQty: 0, targetBatch: target };
  }

  const nowIso = new Date().toISOString();
  const updatedQuarantine: DistInventoryBatch = {
    ...target,
    qty: Math.max(0, target.qty - totalProcessed),
    version_number: (target.version_number || 1) + 1,
    client_transaction_uuid: makeUuid(),
    updated_at: nowIso,
  };
  await distIndexedDB.saveRecord('dist_inventory_batches', updatedQuarantine);

  let releasedBatch: DistInventoryBatch | null = null;
  if (safeGood > 0) {
    const cleanBatchNo = target.batch_number.replace(/-Q$/, '');
    const matchingActive = batches.find(
      (b) =>
        (b.warehouse_zone || 'ACTIVE_WH') === 'ACTIVE_WH' &&
        b.product_id === target.product_id &&
        b.batch_number === cleanBatchNo &&
        b.expired_date === target.expired_date
    );
    if (matchingActive) {
      releasedBatch = {
        ...matchingActive,
        qty: matchingActive.qty + safeGood,
        version_number: (matchingActive.version_number || 1) + 1,
        updated_at: nowIso,
      };
    } else {
      releasedBatch = {
        ...target,
        id: `BAT-QCREL-${Date.now().toString().slice(-6)}`,
        batch_number: cleanBatchNo,
        initial_qty: safeGood,
        qty: safeGood,
        warehouse_zone: 'ACTIVE_WH',
        quarantine_reason: undefined,
        quarantined_at: undefined,
        version_number: 1,
        client_transaction_uuid: makeUuid(),
        created_at: nowIso,
        updated_at: nowIso,
      };
    }
    await distIndexedDB.saveRecord('dist_inventory_batches', releasedBatch);
  }

  const mapped = batches.map((b) => {
    if (b.id === updatedQuarantine.id) return updatedQuarantine;
    if (releasedBatch && b.id === releasedBatch.id) return releasedBatch;
    return b;
  });
  if (releasedBatch && !batches.some((b) => b.id === releasedBatch!.id)) {
    mapped.push(releasedBatch);
  }

  const nextBatches = sortBatchesFefo(mapped);
  setCachedBatchesSync(nextBatches);
  emitEvent(DIST_BATCHES_UPDATED_EVENT);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-QC-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'QUARANTINE_RETURN_QC_INSPECTED',
    details: `Inspeksi QC Retur ${returnId || target.return_id || target.batch_number} (${target.product_name}): Good Stock ${safeGood} ${target.unit || 'Unit'} → ACTIVE_WH | Bad Stock ${safeBad} ${target.unit || 'Unit'} → AFKIR`,
    target_id: target.id,
    created_at: nowIso,
  });

  return {
    batches: nextBatches,
    releasedGoodQty: safeGood,
    disposedBadQty: safeBad,
    targetBatch: target,
  };
};

export interface SkuExpiryRiskInfo {
  productId: string;
  productName: string;
  activeStock: number;
  quarantineQty: number;
  avgDailySales: number;
  stockCoverageDays: number;
  nearestActiveBatch: DistInventoryBatch | null;
  daysToNearestExpiry: number | null;
  isExpiryRisk: boolean;
  riskSeverity: 'SAFE' | 'WARNING' | 'HIGH_RISK';
  riskMessage?: string;
}

export const computeSkuExpiryRiskAnalysis = (
  products: ProductMasterItem[],
  batches: DistInventoryBatch[],
  orders: OrderItem[]
): SkuExpiryRiskInfo[] => {
  // Compute SKU sales velocity from recent orders (weekly window fallback to realistic SKU turnover)
  const orderedUnitsByProduct: Record<string, number> = {};
  for (const ord of orders) {
    if (ord.orderItems && ord.orderItems.length > 0) {
      for (const item of ord.orderItems) {
        orderedUnitsByProduct[item.productId] =
          (orderedUnitsByProduct[item.productId] || 0) + (item.qty || 0);
      }
    } else if (ord.totalGalon > 0) {
      orderedUnitsByProduct['PRD-01'] = (orderedUnitsByProduct['PRD-01'] || 0) + ord.totalGalon;
    }
  }

  return products.map((prod) => {
    const activeBatches = sortBatchesFefo(
      batches.filter(
        (b) =>
          b.product_id === prod.id &&
          b.qty > 0 &&
          (b.warehouse_zone || 'ACTIVE_WH') === 'ACTIVE_WH'
      )
    );
    const quarantineQty = batches
      .filter((b) => b.product_id === prod.id && b.qty > 0 && b.warehouse_zone === 'QUARANTINE_WH')
      .reduce((s, b) => s + b.qty, 0);

    const nearestActiveBatch = activeBatches[0] || null;
    const daysToNearestExpiry = nearestActiveBatch
      ? daysUntilExpiry(nearestActiveBatch.expired_date)
      : null;

    const observedQty = orderedUnitsByProduct[prod.id] || 0;
    // Estimate daily run-rate over a 14-day sales window, bounded by realistic warehouse baseline
    const baselineVelocity = Math.max(2, Math.round((prod.minStock || 20) / 10));
    const avgDailySales =
      observedQty > 0
        ? Math.max(baselineVelocity, Math.round(observedQty / 7))
        : baselineVelocity;

    const activeStock = Math.max(0, prod.stock);
    const stockCoverageDays =
      activeStock > 0 ? Math.max(1, Math.round(activeStock / avgDailySales)) : 0;

    const isExpiryRisk =
      nearestActiveBatch !== null &&
      daysToNearestExpiry !== null &&
      activeStock > 0 &&
      stockCoverageDays > daysToNearestExpiry;

    let riskSeverity: SkuExpiryRiskInfo['riskSeverity'] = 'SAFE';
    let riskMessage: string | undefined;

    if (isExpiryRisk && daysToNearestExpiry !== null && nearestActiveBatch) {
      riskSeverity = daysToNearestExpiry <= 14 ? 'HIGH_RISK' : 'WARNING';
      riskMessage = `Stock Coverage ${stockCoverageDays} hr > Sisa ED ${daysToNearestExpiry} hr (${nearestActiveBatch.batch_number})`;
    } else if (
      daysToNearestExpiry !== null &&
      daysToNearestExpiry <= 21 &&
      nearestActiveBatch
    ) {
      riskSeverity = 'WARNING';
      riskMessage = `Batch ${nearestActiveBatch.batch_number} mendekati ED (${daysToNearestExpiry} hr lagi)`;
    }

    return {
      productId: prod.id,
      productName: prod.name,
      activeStock,
      quarantineQty,
      avgDailySales,
      stockCoverageDays,
      nearestActiveBatch,
      daysToNearestExpiry,
      isExpiryRisk,
      riskSeverity,
      riskMessage,
    };
  });
};

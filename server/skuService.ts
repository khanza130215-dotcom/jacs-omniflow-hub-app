import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import {
  getSupabaseAdmin,
  verifySessionToken,
  extractBearerToken,
  sendJson,
  readJsonBody,
  type ServerUserRole,
} from './authService.ts';

export type SkuStorageMode = 'supabase' | 'local-file' | 'memory';

export interface SkuBatchRecord {
  id: string;
  skuId: string;
  batchNumber: string;
  expiredDate: string | null;
  qtyInitial: number;
  qtyAvailable: number;
  unitCost: number;
  receivedAt: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NormalizedSkuRecord {
  row: Record<string, any>;
  product: Record<string, any>;
}

const SKU_TABLES = {
  skus: 'app_skus',
  batches: 'app_sku_batches',
} as const;

const SKU_WRITE_ROLES: ReadonlySet<ServerUserRole> = new Set([
  'DEVELOPER',
  'SUPER_ADMIN',
  'OWNER',
  'MANAGER',
  'GUDANG',
]);

const DATA_DIR = path.resolve(process.cwd(), '.data');
const SKUS_FILE = path.join(DATA_DIR, 'skus.json');
const SKU_BATCHES_FILE = path.join(DATA_DIR, 'sku-batches.json');
const isVercelRuntime = Boolean(process.env.VERCEL);
const MAX_SYNC_ITEMS = 2000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

let memorySkus: Record<string, any>[] | null = null;
let memoryBatches: SkuBatchRecord[] | null = null;
let warnedMissingSkuTables = false;

// Explicit columns stored outside extra_data JSONB
const MAPPED_PRODUCT_KEYS = new Set([
  'id',
  'sku_code',
  'name',
  'category',
  'parentCategory',
  'mainUnit',
  'subUnit',
  'conversionRatio',
  'packaging',
  'packagingSize',
  'packaging_multiplier',
  'stock',
  'stock_warehouse',
  'minStock',
  'min_stock_alert',
  'maxCapacity',
  'hpp',
  'pricePangkalan',
  'priceToko',
  'priceRetail',
  'price_distributor',
  'supplier',
  'batchNumber',
  'expiredDate',
  'isConsumable',
]);

function isMissingTableError(error: any): boolean {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('does not exist') ||
    message.includes('could not find the table') ||
    message.includes('schema cache')
  );
}

function warnMissingTablesOnce(reason?: string): void {
  if (warnedMissingSkuTables) return;
  warnedMissingSkuTables = true;
  console.warn(
    `[SKU Service] Tabel Supabase (${SKU_TABLES.skus}, ${SKU_TABLES.batches}) belum tersedia (${reason || 'unknown'}). Menggunakan fallback ${isVercelRuntime ? 'memory' : 'local-file'}. Jalankan supabase/operations_tables.sql di Supabase SQL Editor.`
  );
}

function ensureLocalDir(): void {
  if (isVercelRuntime) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadMemorySkus(): Record<string, any>[] {
  if (memorySkus !== null) return memorySkus;
  let loaded: Record<string, any>[] = [];
  if (!isVercelRuntime) {
    try {
      if (fs.existsSync(SKUS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SKUS_FILE, 'utf8'));
        if (Array.isArray(parsed)) loaded = parsed;
      }
    } catch {
      loaded = [];
    }
  }
  memorySkus = loaded;
  return loaded;
}

function persistMemorySkus(rows: Record<string, any>[]): void {
  memorySkus = rows;
  if (isVercelRuntime) return;
  try {
    ensureLocalDir();
    fs.writeFileSync(SKUS_FILE, JSON.stringify(rows, null, 2), 'utf8');
  } catch (err) {
    console.warn('[SKU Service] Gagal menyimpan fallback skus.json:', err);
  }
}

function loadMemoryBatches(): SkuBatchRecord[] {
  if (memoryBatches !== null) return memoryBatches;
  let loaded: SkuBatchRecord[] = [];
  if (!isVercelRuntime) {
    try {
      if (fs.existsSync(SKU_BATCHES_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SKU_BATCHES_FILE, 'utf8'));
        if (Array.isArray(parsed)) loaded = parsed;
      }
    } catch {
      loaded = [];
    }
  }
  memoryBatches = loaded;
  return loaded;
}

function persistMemoryBatches(rows: SkuBatchRecord[]): void {
  memoryBatches = rows;
  if (isVercelRuntime) return;
  try {
    ensureLocalDir();
    fs.writeFileSync(SKU_BATCHES_FILE, JSON.stringify(rows, null, 2), 'utf8');
  } catch (err) {
    console.warn('[SKU Service] Gagal menyimpan fallback sku-batches.json:', err);
  }
}

function getFallbackMode(): SkuStorageMode {
  return isVercelRuntime ? 'memory' : 'local-file';
}

function isValidId(value: string): boolean {
  if (!value || value.length > 120) return false;
  if (/[\x00-\x1f\x7f/\\]/.test(value)) return false;
  return true;
}

function sanitizeText(value: unknown, maxLen = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function parseNonNegativeNumber(
  value: unknown,
  fieldLabel: string,
  fallback = 0
): { ok: true; value: number } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: fallback };
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return { ok: false, error: `Field "${fieldLabel}" harus berupa angka valid.` };
  }
  if (num < 0) {
    return { ok: false, error: `Field "${fieldLabel}" tidak boleh bernilai negatif.` };
  }
  return { ok: true, value: num };
}

function parseOptionalNonNegativeNumber(
  value: unknown,
  fieldLabel: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  const parsed = parseNonNegativeNumber(value, fieldLabel, 0);
  if (!parsed.ok) return parsed;
  return { ok: true, value: parsed.value };
}

function parseIsoDateOrNull(
  value: unknown,
  fieldLabel: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string') {
    return { ok: false, error: `Field "${fieldLabel}" harus berformat YYYY-MM-DD.` };
  }
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!ISO_DATE_RE.test(trimmed)) {
    return { ok: false, error: `Field "${fieldLabel}" harus berformat YYYY-MM-DD.` };
  }
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return { ok: false, error: `Tanggal pada field "${fieldLabel}" tidak valid.` };
  }
  return { ok: true, value: trimmed };
}

function normalizeExtraData(input: Record<string, any>): Record<string, any> {
  const extra: Record<string, any> = {};
  for (const [key, val] of Object.entries(input)) {
    if (MAPPED_PRODUCT_KEYS.has(key) || val === undefined) continue;
    extra[key] = val;
  }
  return extra;
}

function rowToProduct(row: Record<string, any>): Record<string, any> {
  const extra =
    row.extra_data && typeof row.extra_data === 'object' && !Array.isArray(row.extra_data)
      ? row.extra_data
      : {};

  const stockVal = Number(row.stock ?? 0);
  const stockWarehouseVal = Number(row.stock_warehouse ?? stockVal);
  const minStockVal = Number(row.min_stock ?? 0);
  const minStockAlertVal = Number(row.min_stock_alert ?? minStockVal);
  const conversionRatioVal = Number(row.conversion_ratio ?? 1);
  const packagingMultiplierVal = Number(row.packaging_multiplier ?? conversionRatioVal);

  const product: Record<string, any> = {
    ...extra,
    id: String(row.id),
    name: String(row.name || ''),
    category: row.category ?? extra.category ?? 'Umum',
    brand: extra.brand ?? '',
    stock: stockVal,
    stock_warehouse: stockWarehouseVal,
    minStock: minStockVal,
    min_stock_alert: minStockAlertVal,
    reorderPoint: Number(extra.reorderPoint ?? minStockVal),
    unit: extra.unit ?? row.main_unit ?? 'Unit',
    hpp: Number(row.hpp ?? 0),
    pricePangkalan: Number(row.price_pangkalan ?? 0),
    priceToko: Number(row.price_toko ?? 0),
    priceRetail: Number(row.price_retail ?? 0),
    price_distributor: Number(row.price_distributor ?? 0),
    supplier: row.supplier ?? extra.supplier ?? '',
    isConsumable: Boolean(row.is_consumable),
  };

  if (row.sku_code) product.sku_code = String(row.sku_code);
  if (row.parent_category) product.parentCategory = String(row.parent_category);
  if (row.main_unit) product.mainUnit = String(row.main_unit);
  if (row.sub_unit) product.subUnit = String(row.sub_unit);
  if (Number.isFinite(conversionRatioVal)) product.conversionRatio = conversionRatioVal;
  if (row.packaging) product.packaging = String(row.packaging);
  if (row.packaging_size) product.packagingSize = String(row.packaging_size);
  if (Number.isFinite(packagingMultiplierVal)) {
    product.packaging_multiplier = packagingMultiplierVal;
  }
  if (row.max_capacity !== null && row.max_capacity !== undefined) {
    product.maxCapacity = Number(row.max_capacity);
  }
  if (row.batch_number) product.batchNumber = String(row.batch_number);
  if (row.expired_date) product.expiredDate = String(row.expired_date).slice(0, 10);

  return product;
}

function rowToBatch(row: Record<string, any>): SkuBatchRecord {
  return {
    id: String(row.id),
    skuId: String(row.sku_id),
    batchNumber: String(row.batch_number),
    expiredDate: row.expired_date ? String(row.expired_date).slice(0, 10) : null,
    qtyInitial: Number(row.qty_initial ?? 0),
    qtyAvailable: Number(row.qty_available ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
    receivedAt: String(row.received_at || row.created_at || new Date().toISOString()),
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

function sortBatchesFefo(batches: SkuBatchRecord[]): SkuBatchRecord[] {
  return [...batches].sort((a, b) => {
    if (a.expiredDate && b.expiredDate) {
      const cmp = a.expiredDate.localeCompare(b.expiredDate);
      if (cmp !== 0) return cmp;
    } else if (a.expiredDate && !b.expiredDate) {
      return -1;
    } else if (!a.expiredDate && b.expiredDate) {
      return 1;
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
}

function normalizeSkuInput(
  raw: Record<string, any>,
  actorUserId: string,
  forcedId?: string
): { ok: true; value: NormalizedSkuRecord } | { ok: false; error: string } {
  const id = sanitizeText(forcedId ?? raw.id, 120);
  if (!id || !isValidId(id)) {
    return { ok: false, error: 'ID SKU wajib diisi dan tidak boleh mengandung karakter / atau kontrol.' };
  }

  const name = sanitizeText(raw.name, 200);
  if (!name) {
    return { ok: false, error: 'Nama produk/SKU wajib diisi.' };
  }

  const skuCode = sanitizeText(raw.sku_code ?? raw.sku, 100);
  const category = sanitizeText(raw.category, 100) ?? 'Umum';
  const parentCategory = sanitizeText(raw.parentCategory, 100);
  const mainUnit = sanitizeText(raw.mainUnit ?? raw.unit, 60);
  const subUnit = sanitizeText(raw.subUnit, 60);
  const packaging = sanitizeText(raw.packaging, 80);
  const packagingSize = sanitizeText(raw.packagingSize, 120);
  const supplier = sanitizeText(raw.supplier, 160);
  const batchNumber = sanitizeText(raw.batchNumber, 100);

  const expiredRes = parseIsoDateOrNull(raw.expiredDate, 'expiredDate');
  if (!expiredRes.ok) return expiredRes;

  const convRes = parseNonNegativeNumber(raw.conversionRatio, 'conversionRatio', 1);
  if (!convRes.ok) return convRes;

  const multRes = parseNonNegativeNumber(
    raw.packaging_multiplier,
    'packaging_multiplier',
    convRes.value || 1
  );
  if (!multRes.ok) return multRes;

  const stockRes = parseNonNegativeNumber(raw.stock, 'stock', 0);
  if (!stockRes.ok) return stockRes;

  const stockWhRes = parseNonNegativeNumber(
    raw.stock_warehouse,
    'stock_warehouse',
    stockRes.value
  );
  if (!stockWhRes.ok) return stockWhRes;

  const minStockRes = parseNonNegativeNumber(raw.minStock, 'minStock', 0);
  if (!minStockRes.ok) return minStockRes;

  const minAlertRes = parseNonNegativeNumber(
    raw.min_stock_alert,
    'min_stock_alert',
    minStockRes.value
  );
  if (!minAlertRes.ok) return minAlertRes;

  const maxCapRes = parseOptionalNonNegativeNumber(raw.maxCapacity, 'maxCapacity');
  if (!maxCapRes.ok) return maxCapRes;

  const hppRes = parseNonNegativeNumber(raw.hpp, 'hpp', 0);
  if (!hppRes.ok) return hppRes;

  const pPangkalanRes = parseNonNegativeNumber(raw.pricePangkalan, 'pricePangkalan', 0);
  if (!pPangkalanRes.ok) return pPangkalanRes;

  const pTokoRes = parseNonNegativeNumber(raw.priceToko, 'priceToko', 0);
  if (!pTokoRes.ok) return pTokoRes;

  const pRetailRes = parseNonNegativeNumber(raw.priceRetail, 'priceRetail', 0);
  if (!pRetailRes.ok) return pRetailRes;

  const pDistRes = parseNonNegativeNumber(
    raw.price_distributor,
    'price_distributor',
    pPangkalanRes.value || pTokoRes.value || 0
  );
  if (!pDistRes.ok) return pDistRes;

  const nowIso = new Date().toISOString();
  const extraData = normalizeExtraData(raw);

  const row: Record<string, any> = {
    id,
    sku_code: skuCode,
    name,
    category,
    parent_category: parentCategory,
    main_unit: mainUnit,
    sub_unit: subUnit,
    conversion_ratio: convRes.value || 1,
    packaging,
    packaging_size: packagingSize,
    packaging_multiplier: multRes.value || 1,
    stock: stockRes.value,
    stock_warehouse: stockWhRes.value,
    min_stock: minStockRes.value,
    min_stock_alert: minAlertRes.value,
    max_capacity: maxCapRes.value,
    hpp: hppRes.value,
    price_pangkalan: pPangkalanRes.value,
    price_toko: pTokoRes.value,
    price_retail: pRetailRes.value,
    price_distributor: pDistRes.value,
    supplier,
    batch_number: batchNumber,
    expired_date: expiredRes.value,
    is_consumable: Boolean(raw.isConsumable),
    extra_data: extraData,
    updated_at: nowIso,
    updated_by: actorUserId,
  };

  return {
    ok: true,
    value: {
      row,
      product: rowToProduct(row),
    },
  };
}

function buildPrimaryBatchId(skuId: string, batchNumber: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${skuId}::${batchNumber.toLowerCase()}`)
    .digest('hex')
    .slice(0, 12);
  return `BTC-${hash}`;
}

async function listAllSkusAndBatches(): Promise<{
  products: Record<string, any>[];
  batches: SkuBatchRecord[];
  storageMode: SkuStorageMode;
}> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const [skuRes, batchRes] = await Promise.all([
      supabase.from(SKU_TABLES.skus).select('*').order('updated_at', { ascending: false }),
      supabase.from(SKU_TABLES.batches).select('*').order('expired_date', { ascending: true }),
    ]);

    if (!skuRes.error && !batchRes.error) {
      return {
        products: (skuRes.data || []).map(rowToProduct),
        batches: sortBatchesFefo((batchRes.data || []).map(rowToBatch)),
        storageMode: 'supabase',
      };
    }

    if (isMissingTableError(skuRes.error) || isMissingTableError(batchRes.error)) {
      warnMissingTablesOnce(skuRes.error?.code || batchRes.error?.code);
    } else {
      throw skuRes.error || batchRes.error;
    }
  }

  const rows = loadMemorySkus();
  const batches = loadMemoryBatches();
  return {
    products: rows.map(rowToProduct),
    batches: sortBatchesFefo(batches),
    storageMode: getFallbackMode(),
  };
}

async function upsertPrimaryBatchIfNeeded(
  skuRow: Record<string, any>,
  storageModeHint?: SkuStorageMode
): Promise<void> {
  const batchNumber = sanitizeText(skuRow.batch_number, 100);
  if (!batchNumber) return;

  const nowIso = new Date().toISOString();
  const batchId = buildPrimaryBatchId(String(skuRow.id), batchNumber);
  const qty = Number(skuRow.stock ?? skuRow.stock_warehouse ?? 0);
  const unitCost = Number(skuRow.hpp ?? 0);
  const expiredDate = skuRow.expired_date ? String(skuRow.expired_date).slice(0, 10) : null;

  const supabase = storageModeHint === 'supabase' || storageModeHint === undefined ? getSupabaseAdmin() : null;
  if (supabase) {
    const { error } = await supabase.from(SKU_TABLES.batches).upsert(
      {
        id: batchId,
        sku_id: String(skuRow.id),
        batch_number: batchNumber,
        expired_date: expiredDate,
        qty_initial: qty,
        qty_available: qty,
        unit_cost: unitCost,
        updated_at: nowIso,
      },
      { onConflict: 'sku_id,batch_number' }
    );
    if (!error) return;
    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error.code);
    } else {
      throw error;
    }
  }

  const currentBatches = loadMemoryBatches();
  const idx = currentBatches.findIndex(
    (b) => b.skuId === String(skuRow.id) && b.batchNumber.toLowerCase() === batchNumber.toLowerCase()
  );
  if (idx >= 0) {
    currentBatches[idx] = {
      ...currentBatches[idx],
      expiredDate,
      qtyAvailable: qty,
      unitCost,
      updatedAt: nowIso,
    };
  } else {
    currentBatches.push({
      id: batchId,
      skuId: String(skuRow.id),
      batchNumber,
      expiredDate,
      qtyInitial: qty,
      qtyAvailable: qty,
      unitCost,
      receivedAt: nowIso,
      notes: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }
  persistMemoryBatches(currentBatches);
}

async function upsertSingleSku(row: Record<string, any>): Promise<{
  product: Record<string, any>;
  storageMode: SkuStorageMode;
  conflictError?: string;
}> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from(SKU_TABLES.skus)
      .upsert(row, { onConflict: 'id' })
      .select('*')
      .single();

    if (!error && data) {
      await upsertPrimaryBatchIfNeeded(data, 'supabase');
      return {
        product: rowToProduct(data),
        storageMode: 'supabase',
      };
    }

    if (error?.code === '23505') {
      return {
        product: rowToProduct(row),
        storageMode: 'supabase',
        conflictError: 'Kode SKU (sku_code) sudah digunakan oleh produk lain.',
      };
    }

    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error?.code);
    } else if (error) {
      throw error;
    }
  }

  const currentRows = loadMemorySkus();
  if (row.sku_code) {
    const dup = currentRows.find(
      (r) => r.sku_code && r.sku_code === row.sku_code && r.id !== row.id
    );
    if (dup) {
      return {
        product: rowToProduct(row),
        storageMode: getFallbackMode(),
        conflictError: 'Kode SKU (sku_code) sudah digunakan oleh produk lain.',
      };
    }
  }

  const existingIdx = currentRows.findIndex((r) => r.id === row.id);
  const nowIso = new Date().toISOString();
  const savedRow = {
    ...(existingIdx >= 0 ? currentRows[existingIdx] : { created_at: nowIso }),
    ...row,
    updated_at: nowIso,
  };
  if (existingIdx >= 0) {
    currentRows[existingIdx] = savedRow;
  } else {
    currentRows.unshift(savedRow);
  }
  persistMemorySkus(currentRows);
  await upsertPrimaryBatchIfNeeded(savedRow, getFallbackMode());

  return {
    product: rowToProduct(savedRow),
    storageMode: getFallbackMode(),
  };
}

async function skuExistsById(skuId: string): Promise<{ exists: boolean; storageMode: SkuStorageMode }> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from(SKU_TABLES.skus)
      .select('id')
      .eq('id', skuId)
      .maybeSingle();

    if (!error) {
      return { exists: Boolean(data), storageMode: 'supabase' };
    }
    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error.code);
    } else {
      throw error;
    }
  }

  const currentRows = loadMemorySkus();
  return {
    exists: currentRows.some((r) => r.id === skuId),
    storageMode: getFallbackMode(),
  };
}

async function deleteSkuById(skuId: string): Promise<{ deleted: boolean; storageMode: SkuStorageMode }> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from(SKU_TABLES.skus)
      .delete()
      .eq('id', skuId)
      .select('id');

    if (!error) {
      return {
        deleted: Array.isArray(data) && data.length > 0,
        storageMode: 'supabase',
      };
    }
    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error.code);
    } else {
      throw error;
    }
  }

  const currentRows = loadMemorySkus();
  const nextRows = currentRows.filter((r) => r.id !== skuId);
  const deleted = nextRows.length !== currentRows.length;
  if (deleted) {
    persistMemorySkus(nextRows);
    const currentBatches = loadMemoryBatches();
    persistMemoryBatches(currentBatches.filter((b) => b.skuId !== skuId));
  }
  return { deleted, storageMode: getFallbackMode() };
}

async function syncAllSkus(rows: Record<string, any>[]): Promise<{
  products: Record<string, any>[];
  batches: SkuBatchRecord[];
  storageMode: SkuStorageMode;
  conflictError?: string;
}> {
  const keepIds = new Set(rows.map((r) => String(r.id)));
  const seenSkuCodes = new Set<string>();
  for (const r of rows) {
    if (r.sku_code) {
      const code = String(r.sku_code);
      if (seenSkuCodes.has(code)) {
        return {
          products: [],
          batches: [],
          storageMode: getFallbackMode(),
          conflictError: `Terdapat duplikasi kode SKU "${code}" dalam data sinkronisasi.`,
        };
      }
      seenSkuCodes.add(code);
    }
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const existingRes = await supabase.from(SKU_TABLES.skus).select('id');
    if (!existingRes.error) {
      const existingIds = (existingRes.data || []).map((x: any) => String(x.id));
      const idsToDelete = existingIds.filter((id) => !keepIds.has(id));

      if (rows.length > 0) {
        const upsertRes = await supabase
          .from(SKU_TABLES.skus)
          .upsert(rows, { onConflict: 'id' });
        if (upsertRes.error) {
          if (upsertRes.error.code === '23505') {
            return {
              products: [],
              batches: [],
              storageMode: 'supabase',
              conflictError: 'Terdapat duplikasi kode SKU (sku_code) antar produk.',
            };
          }
          if (isMissingTableError(upsertRes.error)) {
            warnMissingTablesOnce(upsertRes.error.code);
          } else {
            throw upsertRes.error;
          }
        }
      }

      if (idsToDelete.length > 0) {
        const delRes = await supabase.from(SKU_TABLES.skus).delete().in('id', idsToDelete);
        if (delRes.error && !isMissingTableError(delRes.error)) {
          throw delRes.error;
        }
      }

      for (const r of rows) {
        if (r.batch_number) {
          await upsertPrimaryBatchIfNeeded(r, 'supabase');
        }
      }

      return listAllSkusAndBatches();
    }

    if (isMissingTableError(existingRes.error)) {
      warnMissingTablesOnce(existingRes.error.code);
    } else {
      throw existingRes.error;
    }
  }

  const currentRows = loadMemorySkus();
  const createdMap = new Map<string, string>();
  for (const r of currentRows) {
    if (r.id && r.created_at) createdMap.set(String(r.id), String(r.created_at));
  }

  const nowIso = new Date().toISOString();
  const nextRows: Record<string, any>[] = rows.map((r) => ({
    ...r,
    created_at: createdMap.get(String(r.id)) || nowIso,
    updated_at: nowIso,
  }));
  persistMemorySkus(nextRows);

  const currentBatches = loadMemoryBatches();
  persistMemoryBatches(currentBatches.filter((b) => keepIds.has(b.skuId)));

  for (const r of nextRows) {
    if (r.batch_number) {
      await upsertPrimaryBatchIfNeeded(r, getFallbackMode());
    }
  }

  return {
    products: nextRows.map(rowToProduct),
    batches: sortBatchesFefo(loadMemoryBatches()),
    storageMode: getFallbackMode(),
  };
}

async function listBatchesForSku(skuId: string): Promise<{
  batches: SkuBatchRecord[];
  storageMode: SkuStorageMode;
}> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from(SKU_TABLES.batches)
      .select('*')
      .eq('sku_id', skuId)
      .order('expired_date', { ascending: true });

    if (!error) {
      return {
        batches: sortBatchesFefo((data || []).map(rowToBatch)),
        storageMode: 'supabase',
      };
    }
    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error.code);
    } else {
      throw error;
    }
  }

  const currentBatches = loadMemoryBatches().filter((b) => b.skuId === skuId);
  return {
    batches: sortBatchesFefo(currentBatches),
    storageMode: getFallbackMode(),
  };
}

async function upsertBatchForSku(
  skuId: string,
  payload: {
    batchNumber: string;
    expiredDate: string | null;
    qtyInitial: number;
    qtyAvailable: number;
    unitCost: number;
    notes: string | null;
  }
): Promise<{
  batch: SkuBatchRecord;
  batches: SkuBatchRecord[];
  storageMode: SkuStorageMode;
}> {
  const nowIso = new Date().toISOString();
  const batchId = buildPrimaryBatchId(skuId, payload.batchNumber);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from(SKU_TABLES.batches)
      .upsert(
        {
          id: batchId,
          sku_id: skuId,
          batch_number: payload.batchNumber,
          expired_date: payload.expiredDate,
          qty_initial: payload.qtyInitial,
          qty_available: payload.qtyAvailable,
          unit_cost: payload.unitCost,
          notes: payload.notes,
          updated_at: nowIso,
        },
        { onConflict: 'sku_id,batch_number' }
      )
      .select('*')
      .single();

    if (!error && data) {
      const listRes = await listBatchesForSku(skuId);
      return {
        batch: rowToBatch(data),
        batches: listRes.batches,
        storageMode: 'supabase',
      };
    }
    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error?.code);
    } else if (error) {
      throw error;
    }
  }

  const currentBatches = loadMemoryBatches();
  const idx = currentBatches.findIndex(
    (b) => b.skuId === skuId && b.batchNumber.toLowerCase() === payload.batchNumber.toLowerCase()
  );
  let saved: SkuBatchRecord;
  if (idx >= 0) {
    saved = {
      ...currentBatches[idx],
      expiredDate: payload.expiredDate,
      qtyInitial: payload.qtyInitial,
      qtyAvailable: payload.qtyAvailable,
      unitCost: payload.unitCost,
      notes: payload.notes,
      updatedAt: nowIso,
    };
    currentBatches[idx] = saved;
  } else {
    saved = {
      id: batchId,
      skuId,
      batchNumber: payload.batchNumber,
      expiredDate: payload.expiredDate,
      qtyInitial: payload.qtyInitial,
      qtyAvailable: payload.qtyAvailable,
      unitCost: payload.unitCost,
      receivedAt: nowIso,
      notes: payload.notes,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    currentBatches.push(saved);
  }
  persistMemoryBatches(currentBatches);

  return {
    batch: saved,
    batches: sortBatchesFefo(currentBatches.filter((b) => b.skuId === skuId)),
    storageMode: getFallbackMode(),
  };
}

async function deleteBatchById(
  skuId: string,
  batchId: string
): Promise<{ deleted: boolean; storageMode: SkuStorageMode }> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from(SKU_TABLES.batches)
      .delete()
      .eq('id', batchId)
      .eq('sku_id', skuId)
      .select('id');

    if (!error) {
      return {
        deleted: Array.isArray(data) && data.length > 0,
        storageMode: 'supabase',
      };
    }
    if (isMissingTableError(error)) {
      warnMissingTablesOnce(error.code);
    } else {
      throw error;
    }
  }

  const currentBatches = loadMemoryBatches();
  const nextBatches = currentBatches.filter((b) => !(b.id === batchId && b.skuId === skuId));
  const deleted = nextBatches.length !== currentBatches.length;
  if (deleted) {
    persistMemoryBatches(nextBatches);
  }
  return { deleted, storageMode: getFallbackMode() };
}

function safeDecodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return null;
  }
}

export async function handleSkuRoute(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
  rawPathname: string
): Promise<boolean> {
  const pathname = rawPathname.replace(/\/+$/, '') || '/';
  if (pathname !== '/api/sku' && !pathname.startsWith('/api/sku/')) {
    return false;
  }

  const method = (req.method || 'GET').toUpperCase();

  // Enforce authentication for all /api/sku/* endpoints
  const token = extractBearerToken(req);
  if (!token) {
    sendJson(res, 401, {
      success: false,
      message: 'Token otentikasi diperlukan untuk mengakses data SKU.',
    });
    return true;
  }

  const session = await verifySessionToken(token);
  if (!session) {
    sendJson(res, 401, {
      success: false,
      message: 'Sesi login tidak valid atau telah berakhir.',
    });
    return true;
  }

  // Enforce RBAC write permissions
  const isWriteMethod = method !== 'GET' && method !== 'HEAD';
  if (isWriteMethod && !SKU_WRITE_ROLES.has(session.role)) {
    sendJson(res, 403, {
      success: false,
      message: 'Role Anda hanya memiliki akses baca (read-only) untuk Master SKU & Batch.',
    });
    return true;
  }

  // 1. GET /api/sku or GET /api/sku/list
  if ((pathname === '/api/sku' || pathname === '/api/sku/list') && method === 'GET') {
    const result = await listAllSkusAndBatches();
    sendJson(res, 200, {
      success: true,
      ...result,
    });
    return true;
  }

  // 2. POST /api/sku — upsert single SKU
  if (pathname === '/api/sku' && method === 'POST') {
    const body = await readJsonBody(req);
    const candidate =
      body.product && typeof body.product === 'object' && !Array.isArray(body.product)
        ? body.product
        : body;

    const normalized = normalizeSkuInput(candidate, session.userId);
    if (!normalized.ok) {
      sendJson(res, 400, { success: false, message: normalized.error });
      return true;
    }

    const saved = await upsertSingleSku(normalized.value.row);
    if (saved.conflictError) {
      sendJson(res, 409, { success: false, message: saved.conflictError });
      return true;
    }

    const batchList = await listBatchesForSku(String(normalized.value.row.id));
    sendJson(res, 200, {
      success: true,
      product: saved.product,
      batches: batchList.batches,
      storageMode: saved.storageMode,
    });
    return true;
  }

  // 3. PUT /api/sku/sync — full array sync
  if (pathname === '/api/sku/sync' && method === 'PUT') {
    const body = await readJsonBody(req);
    if (!Array.isArray(body.products)) {
      sendJson(res, 400, {
        success: false,
        message: 'Field "products" harus berupa array.',
      });
      return true;
    }

    if (body.products.length > MAX_SYNC_ITEMS) {
      sendJson(res, 400, {
        success: false,
        message: `Maksimal ${MAX_SYNC_ITEMS} SKU per sinkronisasi.`,
      });
      return true;
    }

    const normalizedRows: Record<string, any>[] = [];
    const seenIds = new Set<string>();
    for (let i = 0; i < body.products.length; i += 1) {
      const item = body.products[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        sendJson(res, 400, {
          success: false,
          message: `Item produk ke-${i + 1} tidak valid.`,
        });
        return true;
      }
      const norm = normalizeSkuInput(item as Record<string, any>, session.userId);
      if (!norm.ok) {
        sendJson(res, 400, {
          success: false,
          message: `Item ke-${i + 1}: ${norm.error}`,
        });
        return true;
      }
      const id = String(norm.value.row.id);
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      normalizedRows.push(norm.value.row);
    }

    const synced = await syncAllSkus(normalizedRows);
    if (synced.conflictError) {
      sendJson(res, 409, { success: false, message: synced.conflictError });
      return true;
    }

    sendJson(res, 200, {
      success: true,
      products: synced.products,
      batches: synced.batches,
      storageMode: synced.storageMode,
    });
    return true;
  }

  // Parse dynamic segments under /api/sku/...
  const subPath = pathname.slice('/api/sku/'.length);
  const parts = subPath.split('/').filter(Boolean);

  // 4. /api/sku/:id
  if (parts.length === 1) {
    const skuId = safeDecodeSegment(parts[0]);
    if (!skuId || !isValidId(skuId)) {
      sendJson(res, 400, { success: false, message: 'ID SKU tidak valid.' });
      return true;
    }

    if (method === 'PUT' || method === 'PATCH') {
      if (method === 'PATCH') {
        const existsRes = await skuExistsById(skuId);
        if (!existsRes.exists) {
          sendJson(res, 404, { success: false, message: 'SKU tidak ditemukan.' });
          return true;
        }
      }

      const body = await readJsonBody(req);
      const candidate =
        body.product && typeof body.product === 'object' && !Array.isArray(body.product)
          ? body.product
          : body;

      const normalized = normalizeSkuInput(candidate, session.userId, skuId);
      if (!normalized.ok) {
        sendJson(res, 400, { success: false, message: normalized.error });
        return true;
      }

      const saved = await upsertSingleSku(normalized.value.row);
      if (saved.conflictError) {
        sendJson(res, 409, { success: false, message: saved.conflictError });
        return true;
      }

      const batchList = await listBatchesForSku(skuId);
      sendJson(res, 200, {
        success: true,
        product: saved.product,
        batches: batchList.batches,
        storageMode: saved.storageMode,
      });
      return true;
    }

    if (method === 'DELETE') {
      const delRes = await deleteSkuById(skuId);
      if (!delRes.deleted) {
        sendJson(res, 404, { success: false, message: 'SKU tidak ditemukan.' });
        return true;
      }
      sendJson(res, 200, {
        success: true,
        deletedId: skuId,
        storageMode: delRes.storageMode,
      });
      return true;
    }
  }

  // 5. /api/sku/:id/batches
  if (parts.length === 2 && parts[1] === 'batches') {
    const skuId = safeDecodeSegment(parts[0]);
    if (!skuId || !isValidId(skuId)) {
      sendJson(res, 400, { success: false, message: 'ID SKU tidak valid.' });
      return true;
    }

    if (method === 'GET') {
      const result = await listBatchesForSku(skuId);
      sendJson(res, 200, {
        success: true,
        skuId,
        batches: result.batches,
        storageMode: result.storageMode,
      });
      return true;
    }

    if (method === 'POST') {
      const existsRes = await skuExistsById(skuId);
      if (!existsRes.exists) {
        sendJson(res, 404, { success: false, message: 'SKU tidak ditemukan.' });
        return true;
      }

      const body = await readJsonBody(req);
      const batchNumber = sanitizeText(body.batchNumber, 100);
      if (!batchNumber) {
        sendJson(res, 400, { success: false, message: 'Nomor batch (batchNumber) wajib diisi.' });
        return true;
      }

      const expiredRes = parseIsoDateOrNull(body.expiredDate, 'expiredDate');
      if (!expiredRes.ok) {
        sendJson(res, 400, { success: false, message: expiredRes.error });
        return true;
      }

      const qtyAvailRes = parseNonNegativeNumber(body.qtyAvailable, 'qtyAvailable', 0);
      if (!qtyAvailRes.ok) {
        sendJson(res, 400, { success: false, message: qtyAvailRes.error });
        return true;
      }

      const qtyInitRes = parseNonNegativeNumber(
        body.qtyInitial,
        'qtyInitial',
        qtyAvailRes.value
      );
      if (!qtyInitRes.ok) {
        sendJson(res, 400, { success: false, message: qtyInitRes.error });
        return true;
      }

      const unitCostRes = parseNonNegativeNumber(body.unitCost, 'unitCost', 0);
      if (!unitCostRes.ok) {
        sendJson(res, 400, { success: false, message: unitCostRes.error });
        return true;
      }

      const notes = sanitizeText(body.notes, 500);
      const saved = await upsertBatchForSku(skuId, {
        batchNumber,
        expiredDate: expiredRes.value,
        qtyInitial: qtyInitRes.value,
        qtyAvailable: qtyAvailRes.value,
        unitCost: unitCostRes.value,
        notes,
      });

      sendJson(res, 200, {
        success: true,
        skuId,
        batch: saved.batch,
        batches: saved.batches,
        storageMode: saved.storageMode,
      });
      return true;
    }
  }

  // 6. DELETE /api/sku/:id/batches/:batchId
  if (parts.length === 3 && parts[1] === 'batches' && method === 'DELETE') {
    const skuId = safeDecodeSegment(parts[0]);
    const batchId = safeDecodeSegment(parts[2]);
    if (!skuId || !isValidId(skuId) || !batchId || !isValidId(batchId)) {
      sendJson(res, 400, { success: false, message: 'ID SKU atau ID Batch tidak valid.' });
      return true;
    }

    const delRes = await deleteBatchById(skuId, batchId);
    if (!delRes.deleted) {
      sendJson(res, 404, { success: false, message: 'Data batch tidak ditemukan.' });
      return true;
    }

    sendJson(res, 200, {
      success: true,
      skuId,
      deletedBatchId: batchId,
      storageMode: delRes.storageMode,
    });
    return true;
  }

  sendJson(res, 404, {
    success: false,
    message: 'Endpoint SKU tidak ditemukan.',
  });
  return true;
}

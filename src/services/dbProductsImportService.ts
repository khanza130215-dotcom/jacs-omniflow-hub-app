import * as XLSX from 'xlsx';
import { InventoryMovementItem, ParentCategoryType, ProductMasterItem } from '../types';
import { receiveInventoryBatch } from './batchFefoStore';
import { logDistAuditToStore } from './distOutletStore';
import { distIndexedDB, normalizeProductStockFields } from './omniFlowRepository';

export type ImportFileFormat = 'XLSX' | 'CSV' | 'JSON';
export type DryRunRowAction = 'INSERT' | 'UPDATE' | 'ERROR';

export interface DbProductDryRunRow {
  rowNumber: number;
  sku: string;
  barcode?: string;
  name: string;
  brand: string;
  category: string;
  unit: string;
  hpp: number;
  pricePangkalan: number;
  priceToko: number;
  priceRetail: number;
  stock: number;
  previousStock: number;
  minStock: number;
  batchNumber?: string;
  expiredDate?: string;
  action: DryRunRowAction;
  errors: string[];
  warnings: string[];
  normalizedProduct?: ProductMasterItem;
}

export interface DbProductsDryRunResult {
  fileName: string;
  format: ImportFileFormat;
  totalRows: number;
  insertCount: number;
  updateCount: number;
  errorCount: number;
  warningCount: number;
  canCommit: boolean;
  rows: DbProductDryRunRow[];
  detectedColumns: string[];
}

const getRawField = (row: Record<string, any>, aliases: string[]): any => {
  const lowerMap = new Map<string, any>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase().replace(/[\s_-]+/g, ''), v);
  }
  for (const alias of aliases) {
    const val = lowerMap.get(alias.toLowerCase().replace(/[\s_-]+/g, ''));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
};

const getStringField = (row: Record<string, any>, aliases: string[]): string => {
  const val = getRawField(row, aliases);
  return val !== undefined ? String(val).trim() : '';
};

const getNumberField = (row: Record<string, any>, aliases: string[]): number | null => {
  const raw = getStringField(row, aliases);
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
};

const normalizeExpiredDate = (rawVal: any): string | undefined => {
  if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') return undefined;
  if (typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal > 20000) {
    // Excel serial date
    const utcDays = Math.floor(rawVal - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(rawVal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return str;
};

const inferParentCategory = (category: string): ParentCategoryType => {
  const lower = category.toLowerCase();
  if (lower.includes('galon') || lower.includes('air') || lower.includes('botol') || lower.includes('cup')) {
    return 'AIR_MINUM';
  }
  if (lower.includes('sabun') || lower.includes('deterjen') || lower.includes('non-food') || lower.includes('homecare')) {
    return 'FMCG_NON_FOOD';
  }
  if (lower.includes('dispenser') || lower.includes('rak') || lower.includes('logistik') || lower.includes('pompa')) {
    return 'NON_FMCG_LOGISTIK';
  }
  return 'FMCG_FOOD';
};

export const parseDbProductsFile = async (
  file: File
): Promise<{ format: ImportFileFormat; rows: Record<string, any>[] }> => {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'json') {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.products)
      ? parsed.products
      : Array.isArray(parsed?.data)
      ? parsed.data
      : [];
    return { format: 'JSON', rows: list };
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { format: ext === 'csv' ? 'CSV' : 'XLSX', rows: [] };
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' });
  return { format: ext === 'csv' ? 'CSV' : 'XLSX', rows };
};

export const runDbProductsDryRun = (params: {
  fileName: string;
  format: ImportFileFormat;
  rawRows: Record<string, any>[];
  existingProducts: ProductMasterItem[];
}): DbProductsDryRunResult => {
  const { fileName, format, rawRows, existingProducts } = params;
  const detectedColumns =
    rawRows.length > 0 ? Object.keys(rawRows[0]).map((k) => k.trim()) : [];

  const existingBySku = new Map<string, ProductMasterItem>();
  const existingByBarcode = new Map<string, ProductMasterItem>();
  for (const p of existingProducts) {
    if (p.sku) existingBySku.set(p.sku.trim().toLowerCase(), p);
    if (p.sku_code) existingBySku.set(p.sku_code.trim().toLowerCase(), p);
    existingBySku.set(p.id.trim().toLowerCase(), p);
    if (p.barcode && p.barcode.trim().toLowerCase() !== (p.sku_code || p.sku || p.id).trim().toLowerCase()) {
      existingByBarcode.set(p.barcode.trim().toLowerCase(), p);
    }
  }

  const seenSkusInBatch = new Set<string>();
  const seenBarcodesInBatch = new Set<string>();
  const rows: DbProductDryRunRow[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    let sku = getStringField(raw, ['kode_sku', 'sku', 'sku_code', 'id', 'product_id']);
    const barcode = getStringField(raw, ['barcode_id', 'barcode', 'ean13']) || undefined;
    const baseName = getStringField(raw, ['nama_produk_detail', 'name', 'nama_produk', 'product_name', 'nama']);
    const variant = getStringField(raw, ['variant', 'varian']);
    const name = variant && variant !== '-' && !baseName.toLowerCase().includes(variant.toLowerCase())
      ? `${baseName} ${variant}`.trim()
      : baseName;
    const brand = getStringField(raw, ['brand', 'merek', 'principal']) || 'Umum';
    const category = getStringField(raw, ['kategori', 'category']) || 'FMCG Umum';
    const unit = getStringField(raw, ['satuan', 'unit', 'mainUnit', 'packaging']) || 'Karton';
    const sizeKemasan = getStringField(raw, ['size_kemasan', 'packaging_size', 'ukuran']) || '';
    const supplier = getStringField(raw, ['supplier', 'principal', 'pabrik']) || 'Principal Terdaftar';
    const batchNumber = getStringField(raw, ['batchNumber', 'batch_number', 'no_batch']) || undefined;
    const expiredDate = normalizeExpiredDate(
      getRawField(raw, ['tgl_expired', 'expiredDate', 'expired_date', 'ed'])
    );

    // Single Product Identity Injection Logic:
    // If barcode is present but SKU is empty -> auto-generate unique SKU
    if (!sku && barcode) {
      const prefix = inferParentCategory(category) === 'AIR_MINUM' ? 'MNM' : 'PRD';
      sku = `${prefix}-BC-${rowNumber}-${Math.floor(100 + Math.random() * 900)}`;
    }
    // If both SKU and barcode are empty, assign default SKU
    if (!sku && !barcode) {
      sku = `SKU-IMP-${rowNumber}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const hpp = getNumberField(raw, ['harga_beli', 'hpp', 'modal', 'cost']);
    const priceRetailInput = getNumberField(raw, ['harga_jual', 'priceRetail', 'price_retail', 'harga_eceran']);
    const totalHarga = getNumberField(raw, ['total_harga', 'total']);
    const stock = getNumberField(raw, ['stok_masuk', 'stock', 'stok', 'stock_warehouse', 'qty']);
    const minStock = getNumberField(raw, ['minStock', 'min_stock', 'min_stock_alert']) ?? 20;
    const maxCapacity = getNumberField(raw, ['maxCapacity', 'max_capacity']) ?? 500;

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!baseName) errors.push('Nama produk / nama_produk_detail wajib diisi.');
    if (hpp === null || hpp < 0) errors.push('HPP / harga_beli harus angka >= 0.');
    if (stock === null || stock < 0) errors.push('Stok / stok_masuk harus angka >= 0.');

    const skuLower = sku.trim().toLowerCase();
    if (skuLower) {
      if (seenSkusInBatch.has(skuLower)) {
        errors.push(`Duplikasi Kode SKU "${sku}" dalam file impor.`);
      }
      seenSkusInBatch.add(skuLower);
    }

    if (barcode) {
      const barcodeLower = barcode.trim().toLowerCase();
      if (seenBarcodesInBatch.has(barcodeLower)) {
        errors.push(`Duplikasi Barcode "${barcode}" dalam file impor.`);
      }
      seenBarcodesInBatch.add(barcodeLower);
    }

    const resolvedHpp = Math.max(0, hpp ?? 0);
    const resolvedRetail = Math.max(
      0,
      priceRetailInput ?? (totalHarga && stock && stock > 0 ? Math.round(totalHarga / stock) : Math.round(resolvedHpp * 1.25))
    );
    const resolvedPangkalan = Math.max(0, Math.round(resolvedRetail * 0.85));
    const resolvedToko = Math.max(resolvedPangkalan, Math.round(resolvedRetail * 0.92));
    const resolvedStock = Math.max(0, Math.round(stock ?? 0));

    if (resolvedHpp > 0 && resolvedRetail > 0 && resolvedRetail < resolvedHpp) {
      warnings.push(
        `Margin negatif: Harga Jual (Rp ${resolvedRetail.toLocaleString('id-ID')}) < HPP (Rp ${resolvedHpp.toLocaleString('id-ID')}).`
      );
    }

    const existing =
      (skuLower ? existingBySku.get(skuLower) : undefined) ||
      (barcode ? existingByBarcode.get(barcode.trim().toLowerCase()) : undefined);
    const previousStock = existing?.stock ?? 0;
    const action: DryRunRowAction =
      errors.length > 0 ? 'ERROR' : existing ? 'UPDATE' : 'INSERT';

    let normalizedProduct: ProductMasterItem | undefined;
    if (errors.length === 0) {
      const cleanSkuUpper = sku.toUpperCase();
      const candidate: ProductMasterItem = {
        ...(existing || {}),
        id: existing?.id || `PRD-${cleanSkuUpper.replace(/[^A-Z0-9-]/g, '')}`,
        sku: cleanSkuUpper,
        sku_code: cleanSkuUpper,
        barcode: barcode || (existing?.barcode && existing.barcode !== (existing.sku_code || existing.sku || existing.id) ? existing.barcode : ''),
        name,
        category,
        parentCategory: existing?.parentCategory || inferParentCategory(category),
        brand,
        stock: resolvedStock,
        minStock: Math.max(0, Math.round(minStock)),
        reorderPoint: Math.max(10, Math.round(minStock * 1.5)),
        unit,
        mainUnit: unit,
        hpp: resolvedHpp,
        pricingScheme: 'tier',
        pricePangkalan: resolvedPangkalan,
        b2bPrice: resolvedPangkalan,
        price_distributor: resolvedPangkalan,
        priceToko: resolvedToko,
        priceRetail: resolvedRetail,
        supplier,
        packagingSize: sizeKemasan || existing?.packagingSize,
        maxCapacity: Math.max(resolvedStock, Math.round(maxCapacity)),
        batchNumber: batchNumber || existing?.batchNumber,
        expiredDate: expiredDate || existing?.expiredDate,
        allocatedStock: existing?.allocatedStock || 0,
        quarantineStock: existing?.quarantineStock || 0,
      };
      normalizedProduct = normalizeProductStockFields(candidate);
    }

    rows.push({
      rowNumber,
      sku: sku || `ROW-${rowNumber}`,
      barcode,
      name: name || '(Tanpa Nama)',
      brand,
      category,
      unit,
      hpp: resolvedHpp,
      pricePangkalan: resolvedPangkalan,
      priceToko: resolvedToko,
      priceRetail: resolvedRetail,
      stock: resolvedStock,
      previousStock,
      minStock: Math.round(minStock),
      batchNumber,
      expiredDate,
      action,
      errors,
      warnings,
      normalizedProduct,
    });
  });

  const insertCount = rows.filter((r) => r.action === 'INSERT').length;
  const updateCount = rows.filter((r) => r.action === 'UPDATE').length;
  const errorCount = rows.filter((r) => r.action === 'ERROR').length;
  const warningCount = rows.filter((r) => r.warnings.length > 0).length;

  return {
    fileName,
    format,
    totalRows: rows.length,
    insertCount,
    updateCount,
    errorCount,
    warningCount,
    canCommit: rows.length > 0 && insertCount + updateCount > 0 && errorCount === 0,
    rows,
    detectedColumns,
  };
};

export const commitDbProductsImport = async (params: {
  dryRun: DbProductsDryRunResult;
  existingProducts: ProductMasterItem[];
  actor?: string;
}): Promise<{
  ok: boolean;
  updatedProducts: ProductMasterItem[];
  importedCount: number;
  syncedBatchesCount: number;
  createdMovements: InventoryMovementItem[];
  message: string;
}> => {
  const { dryRun, existingProducts, actor = 'Master SKU & Gudang' } = params;
  const validRows = dryRun.rows.filter((r) => r.action !== 'ERROR' && r.normalizedProduct);
  if (validRows.length === 0) {
    return {
      ok: false,
      updatedProducts: existingProducts,
      importedCount: 0,
      syncedBatchesCount: 0,
      createdMovements: [],
      message: 'Tidak ada baris valid untuk diimpor.',
    };
  }

  const nextMap = new Map<string, ProductMasterItem>();
  for (const p of existingProducts) {
    nextMap.set(p.id, p);
  }

  const nowTs = Date.now();
  const dateTag = new Date(nowTs).toISOString().slice(2, 10).replace(/-/g, '');
  const defaultExpDate = new Date(nowTs + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const dateStr = new Date(nowTs).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const refId = `IMP-${dryRun.format}-${dateTag}`;

  let syncedBatchesCount = 0;
  const createdMovements: InventoryMovementItem[] = [];

  for (const r of validRows) {
    const np = r.normalizedProduct!;
    nextMap.set(np.id, np);

    try {
      await distIndexedDB.saveRecord('dist_product_tiers', {
        id: `TIER-${np.sku || np.id}`,
        product_id: np.id,
        sku: np.sku,
        name: np.name,
        price_grosir_besar: np.pricePangkalan,
        price_semi_grosir: np.priceToko,
        price_warung: np.priceRetail,
        hpp: np.hpp,
      });
    } catch {
      // ignore
    }

    const qtyDelta = np.stock - r.previousStock;
    const batchNo = (r.batchNumber || np.batchNumber || `BAT-IMP-${dateTag}-${String(r.rowNumber).padStart(2, '0')}`).toUpperCase();
    const expDate = r.expiredDate || np.expiredDate || defaultExpDate;

    // 1. Sync Batch FEFO if stock added (> 0)
    const batchQtyToReceive = r.action === 'INSERT' ? np.stock : Math.max(0, qtyDelta);
    if (batchQtyToReceive > 0) {
      try {
        await receiveInventoryBatch({
          productId: np.id,
          productName: np.name,
          sku: np.sku_code || np.sku || np.id,
          unit: np.unit,
          batchNumber: batchNo,
          expiredDate: expDate,
          qty: batchQtyToReceive,
          poNumber: refId,
          supplier: np.supplier,
          actor,
        });
        syncedBatchesCount += 1;
      } catch {
        // ignore batch sync failure
      }
    }

    // 2. Record Log Mutasi Stok (InventoryMovements)
    createdMovements.push({
      id: `MOV-IMP-${nowTs}-${r.rowNumber}`,
      timestamp: nowTs,
      dateStr,
      productId: np.id,
      productName: np.name,
      sku: np.sku_code || np.sku || np.id,
      unit: np.unit,
      type: r.action === 'INSERT' || qtyDelta > 0 ? 'INBOUND_BONGKAR' : 'ADJUSTMENT',
      referenceId: refId,
      customerOrSupplier: np.supplier || 'Import CSV / Excel',
      qtyChange: qtyDelta,
      allocatedChange: 0,
      previousPhysical: r.previousStock,
      newPhysical: np.stock,
      previousAllocated: np.allocatedStock || 0,
      newAllocated: np.allocatedStock || 0,
      availableAfter: np.availableStock ?? np.stock,
      actor,
      note: `${r.action === 'INSERT' ? 'Registrasi SKU Baru' : 'Update SKU'} via Import ${dryRun.format} (${dryRun.fileName})${batchQtyToReceive > 0 ? ` • Batch FEFO: ${batchNo} (ED: ${expDate})` : ''}`,
    });
  }

  await logDistAuditToStore(
    actor,
    'IMPORT_MASTER_DB_PRODUCTS',
    `Impor Master DB_Products (${dryRun.format}: ${dryRun.fileName}) -> ${dryRun.insertCount} Insert, ${dryRun.updateCount} Update, ${syncedBatchesCount} Batch FEFO.`,
    dryRun.fileName
  );

  const updatedProducts = Array.from(nextMap.values()).map(normalizeProductStockFields);
  return {
    ok: true,
    updatedProducts,
    importedCount: validRows.length,
    syncedBatchesCount,
    createdMovements,
    message: `Berhasil mengimpor ${validRows.length} SKU (${dryRun.insertCount} baru, ${dryRun.updateCount} diperbarui) • ${syncedBatchesCount} Batch FEFO & ${createdMovements.length} Log Mutasi tersinkron.`,
  };
};

const TEMPLATE_HEADERS = [
  'no',
  'kode_sku',
  'barcode_id',
  'nama_produk_detail',
  'brand',
  'variant',
  'size_kemasan',
  'satuan',
  'kategori',
  'stok_masuk',
  'harga_beli',
  'harga_jual',
  'total_harga',
  'tgl_expired',
];

export const downloadDbProductsTemplate = (
  format: 'xlsx' | 'csv' | 'json',
  sampleProducts: ProductMasterItem[]
): void => {
  const rows = (sampleProducts.length > 0 ? sampleProducts.slice(0, 5) : []).map((p, i) => ({
    no: i + 1,
    kode_sku: p.sku || p.sku_code || p.id,
    barcode_id: p.barcode && p.barcode !== (p.sku || p.sku_code || p.id) ? p.barcode : '',
    nama_produk_detail: p.name,
    brand: p.brand || 'Umum',
    variant: '-',
    size_kemasan: p.packagingSize || 'Standar',
    satuan: p.unit || 'Pcs',
    kategori: p.category || 'FMCG',
    stok_masuk: p.stock || 50,
    harga_beli: p.hpp || 10000,
    harga_jual: p.priceRetail || 15000,
    total_harga: (p.stock || 50) * (p.hpp || 10000),
    tgl_expired: p.expiredDate || '',
  }));

  if (format === 'json') {
    const jsonRows =
      rows.length > 0
        ? rows
        : [
            {
              no: 1,
              kode_sku: 'MNM-001',
              barcode_id: '8992761111114',
              nama_produk_detail: 'Contoh Produk B2B',
              brand: 'Principal',
              variant: '-',
              size_kemasan: 'Karton 24 Pcs',
              satuan: 'Karton',
              kategori: 'Food & Beverages',
              stok_masuk: 100,
              harga_beli: 45000,
              harga_jual: 55000,
              total_harga: 4500000,
              tgl_expired: '2027-12-31',
            },
          ];
    const blob = new Blob([JSON.stringify(jsonRows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'DB_Products_Template.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows, { header: TEMPLATE_HEADERS })
      : XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DB_Products');
  if (format === 'csv') {
    XLSX.writeFile(wb, 'DB_Products_Template.csv', { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, 'DB_Products_Template.xlsx');
  }
};

import * as XLSX from 'xlsx';
import { ParentCategoryType, ProductMasterItem } from '../types';
import { logDistAuditToStore } from './distOutletStore';
import { distIndexedDB, normalizeProductStockFields } from './omniFlowRepository';

export type ImportFileFormat = 'XLSX' | 'CSV' | 'JSON';
export type DryRunRowAction = 'INSERT' | 'UPDATE' | 'ERROR';

export interface DbProductDryRunRow {
  rowNumber: number;
  sku: string;
  name: string;
  brand: string;
  category: string;
  unit: string;
  hpp: number;
  pricePangkalan: number;
  priceToko: number;
  priceRetail: number;
  stock: number;
  minStock: number;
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

const getStringField = (row: Record<string, any>, aliases: string[]): string => {
  const lowerMap = new Map<string, any>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase().replace(/[\s_-]+/g, ''), v);
  }
  for (const alias of aliases) {
    const val = lowerMap.get(alias.toLowerCase().replace(/[\s_-]+/g, ''));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
};

const getNumberField = (row: Record<string, any>, aliases: string[]): number | null => {
  const raw = getStringField(row, aliases);
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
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
  for (const p of existingProducts) {
    if (p.sku) existingBySku.set(p.sku.trim().toLowerCase(), p);
    if (p.sku_code) existingBySku.set(p.sku_code.trim().toLowerCase(), p);
    existingBySku.set(p.id.trim().toLowerCase(), p);
  }

  const seenSkusInBatch = new Set<string>();
  const rows: DbProductDryRunRow[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    const sku = getStringField(raw, ['sku', 'sku_code', 'kode_sku', 'id', 'product_id']);
    const name = getStringField(raw, ['name', 'nama_produk', 'product_name', 'nama']);
    const brand = getStringField(raw, ['brand', 'merek', 'principal']) || 'Umum';
    const category = getStringField(raw, ['category', 'kategori']) || 'FMCG Umum';
    const unit = getStringField(raw, ['unit', 'satuan', 'mainUnit', 'packaging']) || 'Karton';
    const supplier = getStringField(raw, ['supplier', 'principal', 'pabrik']) || 'Principal Terdaftar';
    const barcode = getStringField(raw, ['barcode', 'ean13']) || undefined;
    const batchNumber = getStringField(raw, ['batchNumber', 'batch_number', 'no_batch']) || undefined;
    const expiredDate = getStringField(raw, ['expiredDate', 'expired_date', 'ed']) || undefined;

    const hpp = getNumberField(raw, ['hpp', 'modal', 'cost']);
    const pricePangkalan = getNumberField(raw, [
      'pricePangkalan',
      'price_pangkalan',
      'b2bPrice',
      'price_distributor',
      'harga_grosir',
    ]);
    const priceToko = getNumberField(raw, ['priceToko', 'price_toko', 'harga_toko']);
    const priceRetail = getNumberField(raw, ['priceRetail', 'price_retail', 'harga_eceran']);
    const stock = getNumberField(raw, ['stock', 'stok', 'stock_warehouse', 'qty']);
    const minStock = getNumberField(raw, ['minStock', 'min_stock', 'min_stock_alert']) ?? 20;
    const maxCapacity = getNumberField(raw, ['maxCapacity', 'max_capacity']) ?? 500;

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!sku) errors.push('SKU wajib diisi.');
    if (!name) errors.push('Nama produk wajib diisi.');
    if (hpp === null || hpp < 0) errors.push('HPP harus angka >= 0.');
    if (pricePangkalan === null || pricePangkalan <= 0) {
      errors.push('Harga Grosir/Pangkalan harus angka > 0.');
    }
    if (stock === null || stock < 0) {
      errors.push('Stok fisik harus angka >= 0.');
    }

    const skuLower = sku.trim().toLowerCase();
    if (skuLower) {
      if (seenSkusInBatch.has(skuLower)) {
        errors.push(`Duplikasi SKU "${sku}" dalam file impor.`);
      }
      seenSkusInBatch.add(skuLower);
    }

    const resolvedHpp = Math.max(0, hpp ?? 0);
    const resolvedPangkalan = Math.max(0, pricePangkalan ?? 0);
    const resolvedToko = Math.max(resolvedPangkalan, priceToko ?? Math.round(resolvedPangkalan * 1.06));
    const resolvedRetail = Math.max(resolvedToko, priceRetail ?? Math.round(resolvedToko * 1.08));
    const resolvedStock = Math.max(0, Math.round(stock ?? 0));

    if (resolvedHpp > 0 && resolvedPangkalan > 0 && resolvedPangkalan < resolvedHpp) {
      warnings.push(
        `Margin negatif: Harga Grosir (Rp ${resolvedPangkalan.toLocaleString('id-ID')}) < HPP (Rp ${resolvedHpp.toLocaleString('id-ID')}).`
      );
    }

    const existing = skuLower ? existingBySku.get(skuLower) : undefined;
    const action: DryRunRowAction =
      errors.length > 0 ? 'ERROR' : existing ? 'UPDATE' : 'INSERT';

    let normalizedProduct: ProductMasterItem | undefined;
    if (errors.length === 0) {
      const candidate: ProductMasterItem = {
        ...(existing || {}),
        id: existing?.id || `PRD-${sku.toUpperCase().replace(/[^A-Z0-9-]/g, '')}`,
        sku: sku.toUpperCase(),
        sku_code: sku.toUpperCase(),
        barcode: barcode || existing?.barcode,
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
      name: name || '(Tanpa Nama)',
      brand,
      category,
      unit,
      hpp: resolvedHpp,
      pricePangkalan: resolvedPangkalan,
      priceToko: resolvedToko,
      priceRetail: resolvedRetail,
      stock: resolvedStock,
      minStock: Math.round(minStock),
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
}): Promise<{ ok: boolean; updatedProducts: ProductMasterItem[]; importedCount: number; message: string }> => {
  const { dryRun, existingProducts, actor = 'Executive Manager / Super Admin' } = params;
  const validRows = dryRun.rows.filter((r) => r.action !== 'ERROR' && r.normalizedProduct);
  if (validRows.length === 0) {
    return {
      ok: false,
      updatedProducts: existingProducts,
      importedCount: 0,
      message: 'Tidak ada baris valid untuk diimpor.',
    };
  }

  const nextMap = new Map<string, ProductMasterItem>();
  for (const p of existingProducts) {
    nextMap.set(p.id, p);
  }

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
      // ignore IndexedDB non-fatal fallback
    }
  }

  await logDistAuditToStore(
    actor,
    'IMPORT_MASTER_DB_PRODUCTS',
    `Impor Master DB_Products (${dryRun.format}: ${dryRun.fileName}) -> ${dryRun.insertCount} Insert, ${dryRun.updateCount} Update (${dryRun.warningCount} warning margin).`,
    dryRun.fileName
  );

  const updatedProducts = Array.from(nextMap.values()).map(normalizeProductStockFields);
  return {
    ok: true,
    updatedProducts,
    importedCount: validRows.length,
    message: `Berhasil mengimpor ${validRows.length} SKU (${dryRun.insertCount} baru, ${dryRun.updateCount} diperbarui).`,
  };
};

export const downloadDbProductsTemplate = (
  format: 'xlsx' | 'csv' | 'json',
  sampleProducts: ProductMasterItem[]
): void => {
  const rows = (sampleProducts.length > 0 ? sampleProducts.slice(0, 4) : []).map((p) => ({
    sku: p.sku || p.id,
    name: p.name,
    brand: p.brand,
    category: p.category,
    unit: p.unit,
    hpp: p.hpp,
    pricePangkalan: p.pricePangkalan,
    priceToko: p.priceToko,
    priceRetail: p.priceRetail,
    stock: p.stock,
    minStock: p.minStock,
    supplier: p.supplier,
  }));

  if (format === 'json') {
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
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

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DB_Products');
  if (format === 'csv') {
    XLSX.writeFile(wb, 'DB_Products_Template.csv', { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, 'DB_Products_Template.xlsx');
  }
};

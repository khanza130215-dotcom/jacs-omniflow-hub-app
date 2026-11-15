import { ParentCategoryType, MultiUomType, ProductUomLevel } from '../types';

/**
 * Kemasan Utama Resmi Standar Inventarisasi Distributor B2B
 */
export type B2BPackagingType = 'Karton' | 'Dus' | 'Bal' | 'Krat' | 'Sak' | 'Tabung' | 'Unit' | 'Box' | 'Lusin' | 'Kodi' | 'Roll';

/**
 * Satuan Distribusi & Satuan Eceran Universal
 */
export type MainDistributionUnit = 'Karton' | 'Dus' | 'Bal' | 'Box' | 'Lusin' | 'Kodi' | 'Sak' | 'Roll' | string;
export type RetailSubUnit = 'Pcs' | 'Bungkus' | 'Lembar' | 'Botol' | 'Sachet' | string;

/**
 * Definisi Atribut Master SKU Distributor B2B
 */
export interface B2BProductSKU {
  id: string;
  barcode: string; // kode barcode EAN-13 resmi produk
  sku_code: string; // ID SKU unik distributor, contoh: "FMCG-MKN-001", "BEV-BTL-002"
  name: string; // nama detail barang lengkap varian dan netto, contoh: "Indomie Goreng Spesial 85g"
  packaging: B2BPackagingType | string; // kemasan utama: "Karton", "Dus", "Bal", "Krat", atau "Sak"
  packaging_multiplier: number; // rasio isi satuan kecil per kemasan utama, contoh: 40 untuk 1 Karton = 40 Pcs
  price_distributor: number; // harga jual tetap resmi B2B per kemasan utama
  stock_warehouse: number; // stok fisik karton aktual di gudang
  min_stock_alert: number; // batas minimum stok karton untuk alarm buffer

  // Atribut Pendukung Ekosistem OmniFlow & Kasir B2B
  sku?: string;
  category?: string;
  parentCategory?: ParentCategoryType;
  brand?: string;
  stock?: number;
  minStock?: number;
  reorderPoint?: number;
  unit?: string;
  hpp?: number;
  pricePangkalan?: number;
  priceToko?: number;
  priceRetail?: number;
  supplier?: string;
  packagingSize?: string;
  uomLevels?: ProductUomLevel[];
  selectedUom?: MultiUomType;
  batchNumber?: string;
  expiredDate?: string;
  isConsumable?: boolean;
}

export type ProductMasterSKU = B2BProductSKU;

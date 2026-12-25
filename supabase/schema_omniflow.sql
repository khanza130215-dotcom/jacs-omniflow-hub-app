-- ============================================================================
-- JACS ENTERPRISE — OMNIFLOW HUB B2B
-- Supabase PostgreSQL Schema & Initial Reconciled Seed Data
-- ============================================================================
-- Catatan:
--   1. Jalankan seluruh script ini di Supabase SQL Editor (idempotent / aman dijalankan ulang).
--   2. Seluruh angka awal (33 SKU Produk, 10 Pelanggan, 8 Order, 7 Faktur Rp 9.550.000,
--      3 Piutang Tempo Rp 3.595.000, 6 Unit Armada 165 Koli Aktif, 9 Staf HRD 4 Rit / Rp 130.000)
--      100% identik dengan src/data/mockData.ts.
-- ============================================================================

-- Trigger helper untuk memperbarui kolom updated_at otomatis
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 1. TABLE: products (Master SKU & Buffer Stok Gudang)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  barcode TEXT,
  sku TEXT NOT NULL,
  sku_code TEXT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  parent_category TEXT,
  brand TEXT,
  main_unit TEXT NOT NULL DEFAULT 'Karton',
  sub_unit TEXT NOT NULL DEFAULT 'Pcs',
  conversion_ratio INTEGER NOT NULL DEFAULT 1,
  b2b_price NUMERIC(14, 2) NOT NULL DEFAULT 0,
  hpp NUMERIC(14, 2) NOT NULL DEFAULT 0,
  price_pangkalan NUMERIC(14, 2) NOT NULL DEFAULT 0,
  price_toko NUMERIC(14, 2) NOT NULL DEFAULT 0,
  price_retail NUMERIC(14, 2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  allocated_stock INTEGER NOT NULL DEFAULT 0,
  available_stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0,
  moq INTEGER DEFAULT 1,
  reorder_point INTEGER DEFAULT 0,
  max_capacity INTEGER DEFAULT 500,
  warning_mode TEXT DEFAULT 'quantity',
  warning_threshold_value NUMERIC(10, 2) DEFAULT 20,
  packaging TEXT,
  packaging_size TEXT,
  supplier TEXT,
  is_consumable BOOLEAN NOT NULL DEFAULT TRUE,
  batch_number TEXT,
  expired_date TEXT,
  uom_levels JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products (sku);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_products_low_stock ON public.products (stock, min_stock);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. TABLE: customers (Master Pelanggan B2B & B2C + Saldo Piutang)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id TEXT PRIMARY KEY,
  customer_type TEXT NOT NULL CHECK (customer_type IN ('B2B', 'B2C')),
  name TEXT NOT NULL,
  owner_name TEXT,
  id_card_or_npwp TEXT,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  landmark_note TEXT,
  cluster_name TEXT,
  block_number TEXT,
  rt_rw TEXT,
  landmark TEXT,
  coordinates JSONB,
  maps_url TEXT,
  b2b_category TEXT,
  price_tier TEXT NOT NULL DEFAULT 'Toko',
  credit_limit NUMERIC(14, 2) NOT NULL DEFAULT 0,
  empty_gallon_debt INTEGER NOT NULL DEFAULT 0,
  current_receivable NUMERIC(14, 2) NOT NULL DEFAULT 0,
  last_transaction_date TEXT,
  last_transaction_amount NUMERIC(14, 2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_type ON public.customers (customer_type);
CREATE INDEX IF NOT EXISTS idx_customers_receivable ON public.customers (current_receivable);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. TABLE: fleet_shipments (Master Armada & Muatan Koli Aktif)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.fleet_shipments (
  id TEXT PRIMARY KEY,
  plate_number TEXT NOT NULL UNIQUE,
  driver_name TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  capacity_galon INTEGER NOT NULL DEFAULT 100,
  capacity_koli INTEGER NOT NULL DEFAULT 100,
  max_weight_kg INTEGER NOT NULL DEFAULT 1000,
  current_load INTEGER NOT NULL DEFAULT 0,
  current_load_koli INTEGER NOT NULL DEFAULT 0,
  empty_gallon_load INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Siap Muat',
  current_route TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fleet_shipments_status ON public.fleet_shipments (status);

DROP TRIGGER IF EXISTS trg_fleet_shipments_updated_at ON public.fleet_shipments;
CREATE TRIGGER trg_fleet_shipments_updated_at
  BEFORE UPDATE ON public.fleet_shipments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. TABLE: staff_attendance (Master HRD, Absensi Shift & Komisi Ritase)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  phone TEXT NOT NULL,
  nik TEXT,
  birth_place_date TEXT,
  address TEXT,
  emergency_contact TEXT,
  employment_status TEXT DEFAULT 'Tetap',
  assigned_armada TEXT,
  driver_license_number TEXT,
  driver_license_expiry TEXT,
  bank_account TEXT,
  attendance_status TEXT NOT NULL DEFAULT 'Hadir' CHECK (attendance_status IN ('Hadir', 'Izin', 'Sakit', 'Libur')),
  check_in_time TEXT,
  total_trips_today INTEGER NOT NULL DEFAULT 0,
  total_gallons_delivered_today INTEGER NOT NULL DEFAULT 0,
  delivered_gallons INTEGER NOT NULL DEFAULT 0,
  delivered_bottles INTEGER NOT NULL DEFAULT 0,
  delivered_cups INTEGER NOT NULL DEFAULT 0,
  rate_per_trip_or_gallon NUMERIC(12, 2) NOT NULL DEFAULT 0,
  incentive_per_trip NUMERIC(12, 2) NOT NULL DEFAULT 0,
  daily_commission NUMERIC(14, 2) NOT NULL DEFAULT 0,
  base_salary_daily NUMERIC(14, 2) NOT NULL DEFAULT 0,
  period_type TEXT,
  base_salary_period NUMERIC(14, 2),
  meal_allowance_daily NUMERIC(12, 2),
  bpjs_tk_enabled BOOLEAN DEFAULT FALSE,
  bpjs_tk_deduction NUMERIC(12, 2) DEFAULT 0,
  bpjs_kes_enabled BOOLEAN DEFAULT FALSE,
  bpjs_kes_deduction NUMERIC(12, 2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_status ON public.staff_attendance (attendance_status);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_role ON public.staff_attendance (role);

DROP TRIGGER IF EXISTS trg_staff_attendance_updated_at ON public.staff_attendance;
CREATE TRIGGER trg_staff_attendance_updated_at
  BEFORE UPDATE ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. TABLE: orders (Pesanan Toko, PO Terverifikasi & Surat Jalan)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL DEFAULT 'Toko Kelontong',
  delivery_address TEXT,
  residential_detail TEXT,
  gallon_scheme TEXT NOT NULL DEFAULT 'Tukar Galon',
  price_tier TEXT,
  phone TEXT,
  items_summary TEXT NOT NULL,
  order_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_galon INTEGER NOT NULL DEFAULT 0,
  total_koli INTEGER NOT NULL DEFAULT 0,
  empty_gallons_returned INTEGER DEFAULT 0,
  empty_gallon_debt INTEGER DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Belum Lunas',
  payment_method TEXT NOT NULL DEFAULT 'Tunai',
  delivery_status TEXT NOT NULL DEFAULT 'PO Toko Terverifikasi',
  driver_name TEXT,
  assigned_driver_id TEXT REFERENCES public.staff_attendance(id) ON DELETE SET NULL,
  vehicle_id TEXT REFERENCES public.fleet_shipments(id) ON DELETE SET NULL,
  vehicle_plate TEXT,
  order_time TEXT,
  pod_completed_time TEXT,
  order_notes TEXT,
  allocated_qty_applied BOOLEAN NOT NULL DEFAULT FALSE,
  is_kasir_settled BOOLEAN NOT NULL DEFAULT FALSE,
  settled_invoice_id TEXT,
  sj_issued BOOLEAN NOT NULL DEFAULT FALSE,
  stock_deducted_on_dispatch BOOLEAN NOT NULL DEFAULT FALSE,
  armada_load_applied BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_delivery_status ON public.orders (delivery_status);
CREATE INDEX IF NOT EXISTS idx_orders_vehicle_id ON public.orders (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_orders_driver_id ON public.orders (assigned_driver_id);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. TABLE: invoices (Faktur Penjualan Kasir POS & Sinkronisasi Piutang Tempo)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.invoices (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES public.orders(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_type TEXT,
  customer_phone TEXT,
  delivery_address TEXT,
  items_summary TEXT NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(14, 2) DEFAULT 0,
  discount_label TEXT,
  ppn_amount NUMERIC(14, 2) DEFAULT 0,
  cash_received NUMERIC(14, 2) DEFAULT 0,
  change_amount NUMERIC(14, 2) DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'Tunai',
  payment_status TEXT NOT NULL DEFAULT 'Lunas' CHECK (payment_status IN ('Lunas', 'Tempo / Hutang')),
  tx_time TEXT,
  tx_timestamp BIGINT NOT NULL DEFAULT 0,
  delivery_type TEXT DEFAULT 'armada',
  cart_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  order_notes TEXT,
  return_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON public.invoices (order_id);
CREATE INDEX IF NOT EXISTS idx_invoices_payment_status ON public.invoices (payment_status);
CREATE INDEX IF NOT EXISTS idx_invoices_timestamp ON public.invoices (tx_timestamp DESC);

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.invoices;
CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. TABLE: stock_mutations (Log Mutasi Stok Gudang: Inbound, Alokasi PO, SJ, Kasir)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.stock_mutations (
  id TEXT PRIMARY KEY,
  mutation_timestamp BIGINT NOT NULL,
  date_str TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  sku TEXT,
  unit TEXT NOT NULL DEFAULT 'Karton',
  movement_type TEXT NOT NULL CHECK (
    movement_type IN (
      'ALLOCATE_PO',
      'RELEASE_ALLOCATE',
      'OUTBOUND_SURAT_JALAN',
      'OUTBOUND_KASIR',
      'INBOUND_PO_PABRIK',
      'INBOUND_BONGKAR',
      'ADJUSTMENT'
    )
  ),
  reference_id TEXT NOT NULL,
  customer_or_supplier TEXT,
  qty_change INTEGER NOT NULL DEFAULT 0,
  allocated_change INTEGER NOT NULL DEFAULT 0,
  previous_physical INTEGER NOT NULL DEFAULT 0,
  new_physical INTEGER NOT NULL DEFAULT 0,
  previous_allocated INTEGER NOT NULL DEFAULT 0,
  new_allocated INTEGER NOT NULL DEFAULT 0,
  available_after INTEGER NOT NULL DEFAULT 0,
  actor TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_mutations_product_id ON public.stock_mutations (product_id);
CREATE INDEX IF NOT EXISTS idx_stock_mutations_type ON public.stock_mutations (movement_type);
CREATE INDEX IF NOT EXISTS idx_stock_mutations_ts ON public.stock_mutations (mutation_timestamp DESC);

-- ============================================================================
-- 8. TABLE: omniflow_state_snapshots (Penyimpanan Modul Pendukung: Piutang, PO, Kas Kecil, Galon)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.omniflow_state_snapshots (
  id TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL DEFAULT 2,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_snapshots_updated_at ON public.omniflow_state_snapshots;
CREATE TRIGGER trg_snapshots_updated_at
  BEFORE UPDATE ON public.omniflow_state_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (Aktifkan RLS dengan kebijakan siap pakai untuk anon/authenticated)
-- Catatan Produksi: Sesuaikan policy dengan role Supabase Auth saat go-live multi-user.
-- ============================================================================
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fleet_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_mutations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omniflow_state_snapshots ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'products',
    'customers',
    'fleet_shipments',
    'staff_attendance',
    'orders',
    'invoices',
    'stock_mutations',
    'omniflow_state_snapshots'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "omniflow_public_read_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "omniflow_public_write_%s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "omniflow_public_read_%s" ON public.%I FOR SELECT USING (true);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "omniflow_public_write_%s" ON public.%I FOR ALL USING (true) WITH CHECK (true);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- ============================================================================
-- SEED DATA 1: products (33 SKU — 100% SAMA DENGAN MASTER_PRODUCTS di mockData.ts)
--   * PRD-01 Aqua Galon 19L: stock 580, allocated 30, available 550 (PO ORD-2026-008)
--   * PRD-04 Cleo Smart Gallon 19L: stock 75 / min 100 (MENIPIS #1)
--   * PRD-05 Vit Botol 600ml: stock 145 / min 150 (MENIPIS #2)
-- ============================================================================
INSERT INTO public.products (
  id, barcode, sku, sku_code, name, category, parent_category, brand,
  main_unit, sub_unit, conversion_ratio, b2b_price, hpp,
  price_pangkalan, price_toko, price_retail,
  stock, allocated_stock, available_stock, min_stock, moq, reorder_point,
  max_capacity, warning_mode, warning_threshold_value,
  packaging, packaging_size, supplier, is_consumable, batch_number, expired_date, uom_levels
) VALUES
  (
    'PRD-AGN-001', '8991234560012', 'FNB-MYK-001', 'FNB-MYK-001',
    'Minyak Goreng Bimoli Klasik 2L (Dus 6 pouch)', 'Food & Beverages', 'FMCG_FOOD', 'Indofood Bimoli',
    'Karton', 'Pcs', 6, 214000, 195000, 214000, 222000, 230000,
    180, 0, 180, 30, 5, 50, 400, 'quantity', 30,
    'Karton', 'Karton Dus isi 6 Pouch @2L', 'PT Indomarco Adi Prima', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":6,"priceRetail":230000,"priceToko":222000,"pricePangkalan":214000,"isDefault":true,"barcode":"8991234560012"},{"unit":"Pcs","conversionRatio":1,"priceRetail":39000,"priceToko":37500,"pricePangkalan":36000}]'::jsonb
  ),
  (
    'PRD-F05', '899886620040', 'FMCG-MKN-001', 'FMCG-MKN-001',
    'Mie Instan Indomie Goreng Spesial (Karton 40 bks)', 'Food & Beverages', 'FMCG_FOOD', 'Indofood CBP',
    'Karton', 'Bungkus', 40, 116000, 108000, 116000, 120000, 125000,
    320, 0, 320, 50, 10, 80, 600, 'percentage', 20,
    'Karton', 'Karton isi 40 bks @85g', 'PT Indomarco Adi Prima', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":40,"priceRetail":125000,"priceToko":120000,"pricePangkalan":116000,"isDefault":true,"barcode":"899886620040"},{"unit":"Bungkus","conversionRatio":1,"priceRetail":3500,"priceToko":3200,"pricePangkalan":3000}]'::jsonb
  ),
  (
    'PRD-F03', '899100120160', 'FNB-BSK-001', 'FNB-BSK-001',
    'Biskuit Khong Guan Classic Kaleng Segi 1600g (Dus 6 kaleng)', 'Food & Beverages', 'FMCG_FOOD', 'Khong Guan',
    'Dus', 'Pcs', 6, 585000, 530000, 585000, 605000, 630000,
    90, 0, 90, 15, 2, 30, 200, 'quantity', 15,
    'Dus', 'Dus isi 6 Kaleng Segi Merah @1600g', 'PT Khong Guan Biscuit Factory', TRUE, NULL, NULL,
    '[{"unit":"Dus","conversionRatio":6,"priceRetail":630000,"priceToko":605000,"pricePangkalan":585000,"isDefault":true,"barcode":"899100120160"},{"unit":"Pcs","conversionRatio":1,"priceRetail":108000,"priceToko":103000,"pricePangkalan":98000}]'::jsonb
  ),
  (
    'PRD-01', '899990219001', 'GLN-AQUA-19L', 'BEV-GLN-001',
    'Aqua Galon 19L (Isi Refill Pabrik)', 'Food & Beverages', 'AIR_MINUM', 'Danone Aqua',
    'Tabung', 'Pcs', 1, 18500, 15200, 18500, 19500, 21000,
    580, 30, 550, 150, 10, 200, 1000, 'percentage', 30,
    'Tabung', '19L Galon Polycarbonate', 'Pabrik Danone Subang', TRUE, 'AQA-202610-01', '2027-10-01',
    '[{"unit":"Tabung","conversionRatio":1,"priceRetail":21000,"priceToko":19500,"pricePangkalan":18500,"isDefault":true}]'::jsonb
  ),
  (
    'PRD-02', '899990215002', 'GLN-LEMIN-19L', 'BEV-GLN-002',
    'Le Minerale 15L/19L Bebas BPA', 'Food & Beverages', 'AIR_MINUM', 'Mayora Le Minerale',
    'Tabung', 'Pcs', 1, 19500, 16000, 19500, 20500, 22000,
    240, 0, 240, 100, 10, 120, 600, 'percentage', 30,
    'Tabung', '15L Sekali Pakai / Tabung', 'Depo Mayora Distribusi', TRUE, 'LMN-202610-03', '2027-10-05',
    '[{"unit":"Tabung","conversionRatio":1,"priceRetail":22000,"priceToko":20500,"pricePangkalan":19500,"isDefault":true}]'::jsonb
  ),
  (
    'PRD-04', '899990219004', 'GLN-CLEO-19L', 'BEV-GLN-004',
    'Cleo Pure Water Smart Gallon 19L', 'Food & Beverages', 'AIR_MINUM', 'Sariguna Cleo',
    'Tabung', 'Pcs', 1, 17500, 14500, 17500, 18500, 20000,
    75, 0, 75, 100, 10, 120, 300, 'quantity', 100,
    'Tabung', '19L Smart Gallon BPA Free', 'PT Sariguna Primatirta', TRUE, NULL, NULL,
    '[]'::jsonb
  ),
  (
    'PRD-05', '899990260024', 'BTL-VIT-600', 'BEV-BTL-001',
    'Vit Botol 600ml (Karton 24 btl)', 'Food & Beverages', 'AIR_MINUM', 'Vit Water',
    'Karton', 'Botol', 24, 37000, 32000, 37000, 39000, 42000,
    145, 0, 145, 150, 5, 200, 500, 'percentage', 30,
    'Karton', 'Karton isi 24 botol', 'Danone Vit Depo', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":24,"priceRetail":42000,"priceToko":39000,"pricePangkalan":37000,"barcode":"899990260024","isDefault":true},{"unit":"Botol","conversionRatio":1,"priceRetail":2500,"priceToko":2000,"pricePangkalan":1800,"barcode":"899990260001"}]'::jsonb
  ),
  (
    'PRD-F01', '899275312001', 'FMCG-BRS-001', 'FMCG-BRS-001',
    'Beras Premium Sania 5kg (Bal isi 5 pack)', 'Food & Beverages', 'FMCG_FOOD', 'Wilmar Sania',
    'Bal', 'Pack', 5, 345000, 310000, 345000, 355000, 365000,
    120, 0, 120, 25, 3, 40, 250, 'percentage', 20,
    'Bal', 'Bal Karung isi 5 pack @5kg', 'Distributor Sembako Celebes Mandiri', TRUE, NULL, NULL,
    '[{"unit":"Bal","conversionRatio":5,"priceRetail":365000,"priceToko":355000,"pricePangkalan":345000,"barcode":"899275312005","isDefault":true},{"unit":"Pack","conversionRatio":1,"priceRetail":74000,"priceToko":72000,"pricePangkalan":70000,"barcode":"899275312001"}]'::jsonb
  ),
  (
    'PRD-F04', '899276100010', 'FMCG-GLA-001', 'FMCG-GLA-001',
    'Gula Pasir Gulaku Premium 1kg (Karton 24 bks)', 'Food & Beverages', 'FMCG_FOOD', 'Gulaku Sugar Group',
    'Karton', 'Pcs', 24, 398000, 365000, 398000, 415000, 435000,
    240, 0, 240, 40, 5, 60, 400, 'percentage', 25,
    'Karton', 'Karton isi 24 Pouch 1kg', 'Grosir Sembako & Mineral Somba Opu', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":24,"priceRetail":435000,"priceToko":415000,"pricePangkalan":398000,"barcode":"899276100024","isDefault":true},{"unit":"Pcs","conversionRatio":1,"priceRetail":18500,"priceToko":17500,"pricePangkalan":16800,"barcode":"899276100010"}]'::jsonb
  ),
  (
    'PRD-F06', '899100101010', 'FMCG-KOP-001', 'FMCG-KOP-001',
    'Kopi Kapal Api Spesial Mix (Bal 10 renceng)', 'Food & Beverages', 'FMCG_FOOD', 'Santos Jaya Abadi',
    'Bal', 'Renceng', 10, 122000, 105000, 122000, 130000, 140000,
    260, 0, 260, 40, 4, 60, 400, 'percentage', 20,
    'Bal', '1 Bal isi 10 renceng (100 sachet)', 'PT Santos Jaya Abadi Distributor', TRUE, NULL, NULL,
    '[{"unit":"Bal","conversionRatio":10,"priceRetail":140000,"priceToko":130000,"pricePangkalan":122000,"barcode":"899100101120","isDefault":true},{"unit":"Renceng","conversionRatio":1,"priceRetail":14000,"priceToko":13000,"pricePangkalan":12200,"barcode":"899100101010"}]'::jsonb
  ),
  (
    'PRD-AGN-002', '8991234560029', 'NFD-DET-002', 'NFD-DET-002',
    'Deterjen Daia Putih Bubuk 850g (Karton 12 bks)', 'Non-Food & Personal Care', 'FMCG_NON_FOOD', 'Wings Daia',
    'Karton', 'Pcs', 12, 198000, 178000, 198000, 210000, 225000,
    140, 0, 140, 25, 4, 40, 300, 'percentage', 20,
    'Karton', 'Karton isi 12 Bag @850g', 'PT Wings Surya Distribusi', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":12,"priceRetail":225000,"priceToko":210000,"pricePangkalan":198000,"isDefault":true,"barcode":"8991234560029"},{"unit":"Pcs","conversionRatio":1,"priceRetail":19500,"priceToko":18000,"pricePangkalan":17000}]'::jsonb
  ),
  (
    'PRD-NF04', '899999904072', 'NFD-SBN-004', 'NFD-SBN-004',
    'Sabun Mandi Lifebuoy Total 10 85g (Karton 72 pcs)', 'Non-Food & Personal Care', 'FMCG_NON_FOOD', 'Unilever Lifebuoy',
    'Karton', 'Pcs', 72, 288000, 260000, 288000, 305000, 324000,
    110, 0, 110, 20, 2, 35, 250, 'quantity', 20,
    'Karton', 'Karton isi 72 Bar @85g', 'PT Unilever Distribusi Indonesia', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":72,"priceRetail":324000,"priceToko":305000,"pricePangkalan":288000,"isDefault":true,"barcode":"899999904072"},{"unit":"Pcs","conversionRatio":1,"priceRetail":4500,"priceToko":4200,"pricePangkalan":4000}]'::jsonb
  ),
  (
    'PRD-NF05', '899999905012', 'NFD-SHP-005', 'NFD-SHP-005',
    'Shampo Pantene Anti Dandruff 160ml (Lusin 12 botol)', 'Non-Food & Personal Care', 'FMCG_NON_FOOD', 'Procter & Gamble (P&G)',
    'Lusin', 'Botol', 12, 295000, 265000, 295000, 315000, 336000,
    85, 0, 85, 15, 2, 25, 200, 'quantity', 15,
    'Lusin', 'Box Lusin isi 12 Botol @160ml', 'PT P&G Distribusi Indonesia', TRUE, NULL, NULL,
    '[{"unit":"Lusin","conversionRatio":12,"priceRetail":336000,"priceToko":315000,"pricePangkalan":295000,"isDefault":true,"barcode":"899999905012"},{"unit":"Botol","conversionRatio":1,"priceRetail":28000,"priceToko":26500,"pricePangkalan":25000}]'::jsonb
  ),
  (
    'PRD-NF01', '899999901650', 'FMCG-SBN-001', 'FMCG-SBN-001',
    'Sunlight Jeruk Nipis 650ml (Karton 12 pouch)', 'Non-Food & Personal Care', 'FMCG_NON_FOOD', 'Unilever Sunlight',
    'Karton', 'Pcs', 12, 160000, 144000, 160000, 168000, 180000,
    150, 0, 150, 30, 3, 50, 250, 'percentage', 20,
    'Karton', 'Karton isi 12 Pouch 650ml', 'PT Unilever Distribusi Indonesia', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":12,"priceRetail":180000,"priceToko":168000,"pricePangkalan":160000,"barcode":"899999901612","isDefault":true},{"unit":"Pcs","conversionRatio":1,"priceRetail":15500,"priceToko":14500,"pricePangkalan":13800,"barcode":"899999901650"}]'::jsonb
  ),
  (
    'PRD-NF02', '899999902770', 'FMCG-DET-001', 'FMCG-DET-001',
    'Deterjen Rinso Molto Antinoda Bubuk 770gr (Karton 12 bks)', 'Non-Food & Personal Care', 'FMCG_NON_FOOD', 'Unilever Rinso',
    'Karton', 'Pcs', 12, 230000, 210000, 230000, 240000, 255000,
    110, 0, 110, 25, 3, 40, 200, 'percentage', 20,
    'Karton', 'Karton isi 12 Bag 770g', 'PT Unilever Distribusi Indonesia', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":12,"priceRetail":255000,"priceToko":240000,"pricePangkalan":230000,"barcode":"899999902712","isDefault":true},{"unit":"Pcs","conversionRatio":1,"priceRetail":22000,"priceToko":20500,"pricePangkalan":19500,"barcode":"899999902770"}]'::jsonb
  ),
  (
    'PRD-NF03', '899999903750', 'FMCG-PBR-001', 'FMCG-PBR-001',
    'Wipol Karbol Wangi Cemara 750ml (Karton 12 pouch)', 'Non-Food & Personal Care', 'FMCG_NON_FOOD', 'Unilever Wipol',
    'Karton', 'Pcs', 12, 194000, 175000, 194000, 204000, 215000,
    95, 0, 95, 20, 3, 35, 180, 'percentage', 20,
    'Karton', 'Karton isi 12 Pouch 750ml', 'PT Unilever Distribusi Indonesia', TRUE, NULL, NULL,
    '[{"unit":"Karton","conversionRatio":12,"priceRetail":215000,"priceToko":204000,"pricePangkalan":194000,"barcode":"899999903712","isDefault":true},{"unit":"Pcs","conversionRatio":1,"priceRetail":18500,"priceToko":17500,"pricePangkalan":16500,"barcode":"899999903750"}]'::jsonb
  ),
  (
    'PRD-AGN-003', '8991234560036', 'ROK-DJR-003', 'ROK-DJR-003',
    'Rokok Djarum Super Filter 12 (Slop 10 bks)', 'Rokok / Tobacco', 'FMCG_FOOD', 'Djarum',
    'Slop', 'Bungkus', 10, 245000, 232000, 245000, 252000, 260000,
    95, 0, 95, 20, 2, 35, 300, 'quantity', 20,
    'Slop', 'Slop isi 10 Bungkus @12 batang', 'PT Djarum Distribusi Utama', TRUE, NULL, NULL,
    '[{"unit":"Slop","conversionRatio":10,"priceRetail":260000,"priceToko":252000,"pricePangkalan":245000,"isDefault":true,"barcode":"8991234560036"},{"unit":"Bungkus","conversionRatio":1,"priceRetail":26000,"priceToko":25200,"pricePangkalan":24500}]'::jsonb
  ),
  (
    'PRD-TB02', '899298800020', 'ROK-SMP-002', 'ROK-SMP-002',
    'Rokok Sampoerna A Mild 16 (Bal isi 10 slop)', 'Rokok / Tobacco', 'FMCG_FOOD', 'HM Sampoerna',
    'Bal', 'Slop', 10, 3250000, 3100000, 3250000, 3320000, 3400000,
    45, 0, 45, 10, 1, 20, 120, 'quantity', 10,
    'Bal', 'Bal Kardus isi 10 Slop (100 bks)', 'PT HM Sampoerna Tbk', TRUE, NULL, NULL,
    '[{"unit":"Bal","conversionRatio":10,"priceRetail":3400000,"priceToko":3320000,"pricePangkalan":3250000,"isDefault":true,"barcode":"899298800020"},{"unit":"Slop","conversionRatio":1,"priceRetail":340000,"priceToko":332000,"pricePangkalan":325000}]'::jsonb
  ),
  (
    'PRD-TB03', '899100100016', 'ROK-GGM-003', 'ROK-GGM-003',
    'Rokok Gudang Garam Surya 16 (Slop 10 bks)', 'Rokok / Tobacco', 'FMCG_FOOD', 'Gudang Garam',
    'Slop', 'Bungkus', 10, 310000, 295000, 310000, 318000, 325000,
    80, 0, 80, 15, 2, 30, 200, 'quantity', 15,
    'Slop', 'Slop isi 10 Bungkus @16 batang', 'PT Gudang Garam Tbk', TRUE, NULL, NULL,
    '[{"unit":"Slop","conversionRatio":10,"priceRetail":325000,"priceToko":318000,"pricePangkalan":310000,"isDefault":true,"barcode":"899100100016"},{"unit":"Bungkus","conversionRatio":1,"priceRetail":32500,"priceToko":31800,"pricePangkalan":31000}]'::jsonb
  ),
  (
    'PRD-TB04', '899298800234', 'ROK-DSS-004', 'ROK-DSS-004',
    'Rokok Kretek Dji Sam Soe 234 Kuning (Slop 10 bks)', 'Rokok / Tobacco', 'FMCG_FOOD', 'Dji Sam Soe',
    'Slop', 'Bungkus', 10, 215000, 202000, 215000, 222000, 230000,
    65, 0, 65, 12, 2, 25, 150, 'quantity', 12,
    'Slop', 'Slop isi 10 Bungkus @12 batang', 'PT HM Sampoerna Tbk', TRUE, NULL, NULL,
    '[{"unit":"Slop","conversionRatio":10,"priceRetail":230000,"priceToko":222000,"pricePangkalan":215000,"isDefault":true,"barcode":"899298800234"},{"unit":"Bungkus","conversionRatio":1,"priceRetail":23000,"priceToko":22200,"pricePangkalan":21500}]'::jsonb
  ),
  (
    'PRD-AGN-004', '8991234560043', 'ELK-LED-004', 'ELK-LED-004',
    'Lampu LED Philips MyCare 12W Cool Daylight (Box 12 pcs)', 'Elektronik & Gadget', 'NON_FMCG_LOGISTIK', 'Philips Lighting',
    'Box', 'Pcs', 12, 420000, 375000, 420000, 445000, 480000,
    75, 0, 75, 15, 1, 30, 200, 'quantity', 15,
    'Box', 'Box isi 12 Unit Lampu LED E27', 'PT Signify Commercial Indonesia', FALSE, NULL, NULL,
    '[{"unit":"Box","conversionRatio":12,"priceRetail":480000,"priceToko":445000,"pricePangkalan":420000,"isDefault":true,"barcode":"8991234560043"},{"unit":"Pcs","conversionRatio":1,"priceRetail":40000,"priceToko":37000,"pricePangkalan":35000}]'::jsonb
  ),
  (
    'PRD-EL02', '899721100406', 'ELK-STP-002', 'ELK-STP-002',
    'Stop Kontak Arde 4 Lubang Kabel 3M Uticon (Box 6 pcs)', 'Elektronik & Gadget', 'NON_FMCG_LOGISTIK', 'Uticon Electrical',
    'Box', 'Pcs', 6, 285000, 250000, 285000, 305000, 330000,
    60, 0, 60, 12, 2, 25, 150, 'quantity', 12,
    'Box', 'Box Dus isi 6 pcs Stop Kontak Arde', 'Sentra Elektrikal Grosir Glodok', FALSE, NULL, NULL,
    '[{"unit":"Box","conversionRatio":6,"priceRetail":330000,"priceToko":305000,"pricePangkalan":285000,"isDefault":true,"barcode":"899721100406"},{"unit":"Pcs","conversionRatio":1,"priceRetail":55000,"priceToko":51000,"pricePangkalan":47500}]'::jsonb
  ),
  (
    'PRD-EL03', '899721100812', 'ELK-KBL-003', 'ELK-KBL-003',
    'Kabel Data Fast Charging Type-C Braided 1M (Pack 12 pcs)', 'Elektronik & Gadget', 'NON_FMCG_LOGISTIK', 'Ankertech Pro',
    'Pack', 'Pcs', 12, 180000, 145000, 180000, 195000, 216000,
    90, 0, 90, 15, 2, 30, 250, 'quantity', 15,
    'Pack', 'Pack Display isi 12 pcs kabel', 'Supplier Aksesoris Gadget Jakarta', FALSE, NULL, NULL,
    '[{"unit":"Pack","conversionRatio":12,"priceRetail":216000,"priceToko":195000,"pricePangkalan":180000,"isDefault":true,"barcode":"899721100812"},{"unit":"Pcs","conversionRatio":1,"priceRetail":18000,"priceToko":16200,"pricePangkalan":15000}]'::jsonb
  ),
  (
    'PRD-LG01', '899721100300', 'LOG-DSP-001', 'LOG-DSP-001',
    'Dispenser Galon Bawah Miyako WDP-300 Hot & Cool', 'Elektronik & Gadget', 'NON_FMCG_LOGISTIK', 'Miyako Indonesia',
    'Box', 'Pcs', 1, 780000, 680000, 780000, 810000, 850000,
    18, 0, 18, 5, 1, 8, 30, 'quantity', 5,
    'Box', '1 Box Unit Garansi Resmi 1 Th', 'Sentra Elektronik & Depo Celebes', FALSE, NULL, NULL,
    '[{"unit":"Box","conversionRatio":1,"priceRetail":850000,"priceToko":810000,"pricePangkalan":780000,"isDefault":true,"barcode":"899721100300"}]'::jsonb
  ),
  (
    'PRD-LG02', '899721100020', 'LOG-PMP-001', 'LOG-PMP-001',
    'Pompa Galon Elektrik Portable USB Rechargeable (Box 20 unit)', 'Elektronik & Gadget', 'NON_FMCG_LOGISTIK', 'Goto Hardware / Depo Tool',
    'Box', 'Pcs', 20, 650000, 560000, 650000, 720000, 780000,
    65, 0, 65, 15, 1, 25, 120, 'percentage', 20,
    'Box', 'Master Box isi 20 Unit Pompa Elektrik', 'Sentra Grosir Aksesoris Galon', FALSE, NULL, NULL,
    '[{"unit":"Box","conversionRatio":20,"priceRetail":780000,"priceToko":720000,"pricePangkalan":650000,"barcode":"899721100200","isDefault":true},{"unit":"Pcs","conversionRatio":1,"priceRetail":42000,"priceToko":38000,"pricePangkalan":34000,"barcode":"899721100020"}]'::jsonb
  ),
  (
    'PRD-AGN-005', '8991234560050', 'ATK-KRT-005', 'ATK-KRT-005',
    'Kertas HVS A4 75gsm Sinar Dunia (Dus 5 rim)', 'Alat Tulis & Kantor (ATK)', 'NON_FMCG_LOGISTIK', 'Sinar Dunia (SiDu)',
    'Dus', 'Rim', 5, 225000, 198000, 225000, 238000, 250000,
    110, 0, 110, 20, 3, 35, 300, 'quantity', 20,
    'Dus', 'Dus Box isi 5 Rim @500 lembar', 'Sentra Distribusi Kertas & ATK', FALSE, NULL, NULL,
    '[{"unit":"Dus","conversionRatio":5,"priceRetail":250000,"priceToko":238000,"pricePangkalan":225000,"isDefault":true,"barcode":"8991234560050"},{"unit":"Rim","conversionRatio":1,"priceRetail":52000,"priceToko":49000,"pricePangkalan":46000}]'::jsonb
  ),
  (
    'PRD-ATK02', '899701100070', 'ATK-PPO-002', 'ATK-PPO-002',
    'Kertas HVS PaperOne F4/Folio 70gsm (Rim 500 lbr)', 'Alat Tulis & Kantor (ATK)', 'NON_FMCG_LOGISTIK', 'PaperOne',
    'Rim', 'Lembar', 500, 48000, 42000, 48000, 51000, 55000,
    160, 0, 160, 30, 5, 50, 400, 'percentage', 20,
    'Rim', '1 Rim isi 500 Lembar', 'Sentra Distribusi Kertas & ATK', FALSE, NULL, NULL,
    '[{"unit":"Rim","conversionRatio":1,"priceRetail":55000,"priceToko":51000,"pricePangkalan":48000,"isDefault":true,"barcode":"899701100070"}]'::jsonb
  ),
  (
    'PRD-ATK03', '899701100012', 'ATK-PEN-003', 'ATK-PEN-003',
    'Pulpen Standard AE7 0.5 Hitam (Box 12 pcs)', 'Alat Tulis & Kantor (ATK)', 'NON_FMCG_LOGISTIK', 'Standard AE7',
    'Box', 'Pcs', 12, 28000, 23500, 28000, 31000, 34000,
    220, 0, 220, 40, 4, 60, 500, 'quantity', 40,
    'Box', 'Kotak Box isi 12 Pulpen', 'PT Standardpen Industries', FALSE, NULL, NULL,
    '[{"unit":"Box","conversionRatio":12,"priceRetail":34000,"priceToko":31000,"pricePangkalan":28000,"isDefault":true,"barcode":"899701100012"},{"unit":"Pcs","conversionRatio":1,"priceRetail":3000,"priceToko":2800,"pricePangkalan":2500}]'::jsonb
  ),
  (
    'PRD-ATK04', '899701100038', 'ATK-BKU-004', 'ATK-BKU-004',
    'Buku Tulis Kiky 38 Lembar (Pack 10 buku)', 'Alat Tulis & Kantor (ATK)', 'NON_FMCG_LOGISTIK', 'Kiky',
    'Pack', 'Pcs', 10, 38000, 32000, 38000, 41000, 45000,
    140, 0, 140, 25, 3, 40, 300, 'quantity', 25,
    'Pack', 'Pack isi 10 Buku Tulis', 'Distributor Buku & Kertas Bandung', FALSE, NULL, NULL,
    '[{"unit":"Pack","conversionRatio":10,"priceRetail":45000,"priceToko":41000,"pricePangkalan":38000,"isDefault":true,"barcode":"899701100038"},{"unit":"Pcs","conversionRatio":1,"priceRetail":5000,"priceToko":4500,"pricePangkalan":4000}]'::jsonb
  ),
  (
    'PRD-AGN-006', '8991234560067', 'FSH-SWL-006', 'FSH-SWL-006',
    'Sandal Jepit Swallow Classic Multiwarna (Kodi 20 pasang)', 'Fashion & Tekstil', 'NON_FMCG_LOGISTIK', 'Swallow',
    'Kodi', 'Pasang', 20, 260000, 230000, 260000, 280000, 300000,
    80, 0, 80, 15, 2, 25, 200, 'quantity', 15,
    'Kodi', 'Ikatan Kodi isi 20 Pasang Sandal', 'Sentra Grosir Sandal & Karet Sidoarjo', FALSE, NULL, NULL,
    '[{"unit":"Kodi","conversionRatio":20,"priceRetail":300000,"priceToko":280000,"pricePangkalan":260000,"isDefault":true,"barcode":"8991234560067"},{"unit":"Pcs","conversionRatio":1,"priceRetail":16000,"priceToko":14500,"pricePangkalan":13500}]'::jsonb
  ),
  (
    'PRD-FSH01', '899810100012', 'FSH-KOS-001', 'FSH-KOS-001',
    'Kaos Polos Katun Combed 30s All Size (Lusin 12 pcs)', 'Fashion & Tekstil', 'NON_FMCG_LOGISTIK', 'Grosir Tekstil Nusantara',
    'Lusin', 'Pcs', 12, 385000, 335000, 385000, 410000, 440000,
    90, 0, 90, 20, 2, 35, 250, 'quantity', 20,
    'Lusin', 'Pack Lusin isi 12 Kaos Plastik Klip', 'Konveksi Tekstil Bandung Raya', FALSE, NULL, NULL,
    '[{"unit":"Lusin","conversionRatio":12,"priceRetail":440000,"priceToko":410000,"pricePangkalan":385000,"isDefault":true,"barcode":"899810100012"},{"unit":"Pcs","conversionRatio":1,"priceRetail":38000,"priceToko":35000,"pricePangkalan":33000}]'::jsonb
  ),
  (
    'PRD-FSH03', '899810100006', 'FSH-HDK-003', 'FSH-HDK-003',
    'Handuk Mandi Terry Palmer Premium Jumbo (Lusin 12 pcs)', 'Fashion & Tekstil', 'NON_FMCG_LOGISTIK', 'Terry Palmer',
    'Lusin', 'Pcs', 12, 480000, 420000, 480000, 515000, 550000,
    50, 0, 50, 10, 2, 20, 120, 'quantity', 10,
    'Lusin', 'Box Lusin isi 12 pcs Handuk 70x140cm', 'PT Indah Jaya Tekstil', FALSE, NULL, NULL,
    '[{"unit":"Lusin","conversionRatio":12,"priceRetail":550000,"priceToko":515000,"pricePangkalan":480000,"isDefault":true,"barcode":"899810100006"},{"unit":"Pcs","conversionRatio":1,"priceRetail":48000,"priceToko":44000,"pricePangkalan":41000}]'::jsonb
  ),
  (
    'PRD-FSH04', '899810100024', 'FSH-BXR-004', 'FSH-BXR-004',
    'Celana Boxer Santai Pria Katun Motif (Lusin 12 pcs)', 'Fashion & Tekstil', 'NON_FMCG_LOGISTIK', 'Indo Boxer Club',
    'Lusin', 'Pcs', 12, 195000, 165000, 195000, 210000, 228000,
    70, 0, 70, 15, 1, 25, 180, 'quantity', 15,
    'Lusin', 'Pack Lusin isi 12 Boxer Katun', 'Konveksi Tekstil Bandung Raya', FALSE, NULL, NULL,
    '[{"unit":"Lusin","conversionRatio":12,"priceRetail":228000,"priceToko":210000,"pricePangkalan":195000,"isDefault":true,"barcode":"899810100024"},{"unit":"Pcs","conversionRatio":1,"priceRetail":20000,"priceToko":18500,"pricePangkalan":17000}]'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  stock = EXCLUDED.stock,
  allocated_stock = EXCLUDED.allocated_stock,
  available_stock = EXCLUDED.available_stock,
  min_stock = EXCLUDED.min_stock,
  b2b_price = EXCLUDED.b2b_price,
  hpp = EXCLUDED.hpp,
  price_pangkalan = EXCLUDED.price_pangkalan,
  price_toko = EXCLUDED.price_toko,
  price_retail = EXCLUDED.price_retail,
  uom_levels = EXCLUDED.uom_levels;

-- ============================================================================
-- SEED DATA 2: customers (10 Pelanggan — Total Piutang Aktif: Rp 3.595.000)
-- ============================================================================
INSERT INTO public.customers (
  id, customer_type, name, owner_name, id_card_or_npwp, phone, address,
  landmark_note, cluster_name, block_number, rt_rw, landmark,
  coordinates, maps_url, b2b_category, price_tier,
  credit_limit, empty_gallon_debt, current_receivable,
  last_transaction_date, last_transaction_amount
) VALUES
  (
    'CUST-B2B-001', 'B2B', 'Pangkalan Berkah Sejahtera', 'H. Abdul Rauf', '3201081204750001',
    '0812-3456-7890', 'Jl. AP Pettarani No. 88, Makassar',
    'Dekat Flyover Pettarani - Urip Sumoharjo, Ruko Biru No. 88', NULL, NULL, NULL, NULL,
    '{"lat":-5.142,"lng":119.438}'::jsonb, 'https://maps.google.com/?q=-5.1420,119.4380',
    'Agen / Pangkalan', 'Pangkalan', 10000000, 25, 0, '22 Sep 2026', 1840000
  ),
  (
    'CUST-B2B-002', 'B2B', 'Toko Berkah Rezeki Bu Siti', 'Ibu Siti Khodijah', '3201085409820004',
    '0857-1122-3344', 'Jl. Pengayoman No. 12, Panakkukang, Makassar',
    'Samping Pasar Segar Panakkukang', NULL, NULL, NULL, NULL,
    '{"lat":-5.155,"lng":119.441}'::jsonb, 'https://maps.google.com/?q=-5.1550,119.4410',
    'Toko Kelontong', 'Toko', 3000000, 5, 975000, '22 Sep 2026', 975000
  ),
  (
    'CUST-B2B-003', 'B2B', 'Agen Galon Barokah Jaya', 'Bpk. Ahmad Fauzi', '3201082201800009',
    '0857-4433-2211', 'Jl. Veteran Utara No. 45, Makassar',
    'Dekat Masjid Raya Makassar samping Alfamidi', NULL, NULL, NULL, NULL,
    '{"lat":-5.138,"lng":119.426}'::jsonb, 'https://maps.google.com/?q=-5.1380,119.4260',
    'Agen / Pangkalan', 'Pangkalan', 8000000, 32, 2035000, '20 Sep 2026', 2035000
  ),
  (
    'CUST-B2B-004', 'B2B', 'Toko Kelontong Pak Haji Somad', 'H. Somad Santoso', '3201081010720005',
    '0812-8888-2911', 'Jl. Sultan Alauddin No. 72, Makassar',
    'Pertigaan Pettarani - Alauddin dekat Kampus Unismuh', NULL, NULL, NULL, NULL,
    '{"lat":-5.161,"lng":119.435}'::jsonb, 'https://maps.google.com/?q=-5.1610,119.4350',
    'Toko Kelontong', 'Toko', 2500000, 8, 585000, '19 Sep 2026', 585000
  ),
  (
    'CUST-B2B-005', 'B2B', 'Restoran Bebek Kaleyo Cab. 2', 'Bpk. Hendra Gunawan', '01.234.567.8-409.000',
    '0813-8899-0011', 'Jl. Boulevard Panakkukang No. 18, Makassar',
    'Ruko Boulevard deretan Bank Mandiri Panakkukang', NULL, NULL, NULL, NULL,
    '{"lat":-5.145,"lng":119.445}'::jsonb, 'https://maps.google.com/?q=-5.1450,119.4450',
    'Resto / Cafe', 'Toko', 5000000, 0, 0, '22 Sep 2026', 760000
  ),
  (
    'CUST-B2B-006', 'B2B', 'Agen Tirta Celebes Pak Mamat', 'H. Mamat Sudrajat', '3201082201800099',
    '0819-8877-6655', 'Jl. Dr. Ratulangi No. 56, Makassar',
    'Dekat RS Labuang Baji & Lapangan Karebosi', NULL, NULL, NULL, NULL,
    '{"lat":-5.15,"lng":119.421}'::jsonb, 'https://maps.google.com/?q=-5.1500,119.4210',
    'Agen / Pangkalan', 'Pangkalan', 7500000, 28, 0, '24 Sep 2026', 1450000
  ),
  (
    'CUST-B2B-007', 'B2B', 'Grosir Sembako & Mineral Somba Opu', 'Bpk. Bambang Sutrisno', '3201081010729988',
    '0821-5544-3322', 'Jl. Somba Opu No. 102, Makassar',
    'Kawasan Wisata Pantai Losari Makassar', NULL, NULL, NULL, NULL,
    '{"lat":-5.1465,"lng":119.406}'::jsonb, 'https://maps.google.com/?q=-5.1465,119.4060',
    'Toko Kelontong', 'Toko', 4000000, 0, 0, '23 Sep 2026', 980000
  ),
  (
    'CUST-B2C-001', 'B2C', 'Keluarga Bpk. Hendra Pratama', NULL, NULL,
    '0813-9988-7766', 'Cluster Pasadena Blok C3 No. 15, Makassar',
    'Dekat Taman & Pos Sekuriti Selatan, Rumah Cat Abu-Abu',
    'Cluster Pasadena', 'Blok C3 No. 15', 'RT 02 / RW 09', 'Dekat Taman & Pos Sekuriti Selatan',
    '{"lat":-5.1484,"lng":119.4363}'::jsonb, 'https://maps.google.com/?q=-5.1484,119.4363',
    NULL, 'Eceran', 0, 0, 0, '22 Sep 2026', 130000
  ),
  (
    'CUST-B2C-002', 'B2C', 'Ibu Ratna Dewi (Warga Baru)', NULL, NULL,
    '0812-7711-2233', 'Jl. Landak Baru No. 22, Makassar',
    'Pagar Hitam Depan Masjid Al-Ikhlas, Rumah No. 22',
    'Perumahan Melati Indah', 'No. 22', 'RT 05 / RW 03', 'Pagar Hitam Depan Masjid Al-Ikhlas',
    '{"lat":-5.1541,"lng":119.4292}'::jsonb, 'https://maps.google.com/?q=-5.1541,119.4292',
    NULL, 'Eceran', 0, 0, 0, '22 Sep 2026', 65000
  ),
  (
    'CUST-B2C-003', 'B2C', 'Bpk. Gunawan Wibisono', NULL, NULL,
    '0852-6677-8899', 'Graha Panakkukang Blok B1 No. 08, Makassar',
    'Dekat Lapangan Bulutangkis Warga Blok B1',
    'Graha Subang Kencana', 'Blok B1 No. 08', 'RT 01 / RW 04', 'Dekat Lapangan Bulutangkis Warga',
    '{"lat":-5.1399,"lng":119.4411}'::jsonb, 'https://maps.google.com/?q=-5.1399,119.4411',
    NULL, 'Eceran', 0, 1, 0, '21 Sep 2026', 42000
  )
ON CONFLICT (id) DO UPDATE SET
  current_receivable = EXCLUDED.current_receivable,
  empty_gallon_debt = EXCLUDED.empty_gallon_debt,
  credit_limit = EXCLUDED.credit_limit;

-- ============================================================================
-- SEED DATA 3: fleet_shipments (6 Unit Armada — 3 Aktif = 165 Koli, 3 Standby = 0 Koli)
-- ============================================================================
INSERT INTO public.fleet_shipments (
  id, plate_number, driver_name, vehicle_type,
  capacity_galon, capacity_koli, max_weight_kg,
  current_load, current_load_koli, empty_gallon_load, status, current_route
) VALUES
  (
    'ARM-01', 'B 9421 KDA', 'Pak Bambang Sukoco', 'Suzuki Carry Pickup (Boks Terbuka)',
    100, 100, 1000, 65, 65, 35, 'Dalam Pengantaran',
    'Pangkalan Berkah Sejahtera (Jl. AP Pettarani)'
  ),
  (
    'ARM-02', 'B 9104 UCN', 'Dedi Kurniawan', 'Daihatsu Gran Max Terpal (Muatan Multi-Koli)',
    150, 150, 1250, 80, 80, 40, 'Dalam Pengantaran',
    'Agen Galon Barokah Jaya (Jl. Veteran Utara)'
  ),
  (
    'ARM-03', 'B 9872 ZAF', 'Hendra Gunawan', 'Suzuki Mega Carry Pickup',
    100, 100, 1000, 0, 0, 0, 'Siap Muat',
    'Standby Depo Siap Muat (Antrean ORD-2026-008)'
  ),
  (
    'ARM-04', 'B 9033 TCA', 'Samsul Arifin', 'Truk Mitsubishi Canter Engkel',
    320, 320, 3500, 0, 0, 0, 'Siap Muat',
    'Standby Depo (Jalur Drop Grosir Besar)'
  ),
  (
    'ARM-05', 'B 6124 KRO', 'Rudi Hartono (Rider Viar)', 'Motor Roda Tiga / Viar Karya 200',
    25, 25, 500, 20, 20, 15, 'Dalam Pengantaran',
    'Toko Kelontong Pak Haji Somad (Jl. Sultan Alauddin)'
  ),
  (
    'ARM-06', 'B 6789 VTR', 'M. Yusuf', 'Motor Roda Tiga / Viar Karya 150',
    20, 20, 450, 0, 0, 0, 'Siap Muat',
    'Standby Depo (Jalur Gang & Residensial)'
  )
ON CONFLICT (id) DO UPDATE SET
  current_load = EXCLUDED.current_load,
  current_load_koli = EXCLUDED.current_load_koli,
  status = EXCLUDED.status,
  current_route = EXCLUDED.current_route;

-- ============================================================================
-- SEED DATA 4: staff_attendance (9 Karyawan — 8 Hadir / 4 Supir Aktif / 4 Rit = Rp 130.000)
-- ============================================================================
INSERT INTO public.staff_attendance (
  id, name, role, phone, nik, birth_place_date, address, emergency_contact,
  employment_status, assigned_armada, driver_license_number, driver_license_expiry,
  bank_account, attendance_status, check_in_time,
  total_trips_today, total_gallons_delivered_today,
  delivered_gallons, delivered_bottles, delivered_cups,
  rate_per_trip_or_gallon, incentive_per_trip, daily_commission, base_salary_daily,
  period_type, base_salary_period, meal_allowance_daily,
  bpjs_tk_enabled, bpjs_tk_deduction, bpjs_kes_enabled, bpjs_kes_deduction
) VALUES
  (
    'EMP-001', 'Pak Bambang Sukoco', 'Supir / Kurir Armada (Pengantar - 75%)', '0812-9988-7711',
    '3201081504820003', 'Subang, 15 April 1982', 'Jl. Ahmad Yani No. 14, RT 02/05, Subang',
    'Endang (Istri) - 0812-9988-7722', 'Tetap', 'Armada 01 (Suzuki Carry B 9421 KDA)',
    'SIM B1 Umum: 8204-1234-9981', '2028-04-15', 'BCA 8210-983-112 a/n Bambang Sukoco',
    'Hadir', '06:45 WIB', 2, 120, 120, 0, 0, 750, 35000, 70000, 120000,
    'Upah Bulanan', 3500000, 25000, TRUE, 150000, TRUE, 100000
  ),
  (
    'EMP-002', 'Rudi Hartono (Rider Viar)', 'Supir / Kurir Armada (Pengantar - 75%)', '0813-7766-5544',
    '3201081903960002', 'Subang, 19 Maret 1996', 'Kp. Sukaresmi RT 03/02, Cikaum',
    'Hartono (Ayah) - 0813-7766-1122', 'Tetap', 'Armada 05 (Motor Roda Tiga Viar B 6124 KRO)',
    'SIM C: 9603-4421-8890', '2029-03-19', 'BCA 6621-432-119 a/n Rudi Hartono',
    'Hadir', '06:50 WIB', 1, 35, 20, 15, 0, 750, 25000, 25000, 100000,
    'Upah Mingguan', 850000, 20000, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-003', 'Ferry Irawan (Salesman)', 'Salesman / Penghubung (25%)', '0812-4455-8899',
    '3201081407940008', 'Subang, 14 Juli 1994', 'Perumahan Subang Permai Blok C-10',
    'Irawan (Ayah) - 0812-4455-1100', 'Tetap', 'Wilayah Toko & Pangkalan Subang Kota',
    'SIM C: 9407-1234-7766', '2028-07-14', 'Mandiri 132-00-5544332 a/n Ferry Irawan',
    'Hadir', '07:00 WIB', 0, 0, 0, 0, 0, 0, 0, 0, 110000,
    NULL, NULL, NULL, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-004', 'Agus Santoso', 'Kernet Pengiriman', '0813-8822-1133',
    '3201082009950007', 'Purwakarta, 20 September 1995', 'Kp. Sukamaju RT 04/01, Cipeundeuy',
    'Santoso (Ayah) - 0813-8822-9900', 'Tetap', 'Armada 01 (Suzuki Carry B 9421 KDA)',
    NULL, NULL, 'Mandiri 132-00-1928374 a/n Agus Santoso',
    'Hadir', '06:50 WIB', 0, 0, 0, 0, 0, 0, 0, 0, 90000,
    NULL, NULL, NULL, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-005', 'Siti Rahmawati', 'Admin Kasir', '0877-2233-4455',
    '3201085203980004', 'Bandung, 12 Maret 1998', 'Perumahan Griya Asri Blok D-08, Subang',
    'Rahmat (Kakak) - 0877-2233-9988', 'Tetap', 'Standby Depo Kasir',
    NULL, NULL, 'BCA 7712-456-789 a/n Siti Rahmawati',
    'Hadir', '06:55 WIB', 0, 0, 0, 0, 0, 0, 0, 0, 110000,
    NULL, NULL, NULL, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-006', 'Dedi Kurniawan', 'Supir / Kurir Armada (Pengantar - 75%)', '0856-7788-9900',
    '3201081808880001', 'Subang, 18 Agustus 1988', 'Jl. Pejuang Kemerdekaan No. 89, Subang',
    'Maya (Istri) - 0856-7788-1122', 'Tetap', 'Armada 02 (Gran Max B 9104 UCN)',
    'SIM A / B1: 8808-5432-1190', '2027-08-18', 'BRI 0192-01-098273-50-1 a/n Dedi Kurniawan',
    'Hadir', '07:05 WIB', 1, 42, 40, 2, 0, 750, 35000, 35000, 120000,
    'Upah Bulanan', 3500000, 25000, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-007', 'Joko Prabowo', 'Staf Gudang & Checker Koli', '0821-4455-6677',
    '3201080506850002', 'Solo, 5 Juni 1985', 'Jl. Industri No. 03 RT 05/02, Subang',
    'Sri (Istri) - 0821-4455-8899', 'Tetap', 'Gudang Distribusi & Checker Koli',
    NULL, NULL, 'BNI 0982-123-456 a/n Joko Prabowo',
    'Hadir', '06:30 WIB', 0, 0, 0, 0, 0, 0, 0, 0, 105000,
    NULL, NULL, NULL, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-008', 'Hendra Gunawan', 'Supir / Kurir Armada (Pengantar - 75%)', '0813-5566-7788',
    '3201082201910006', 'Subang, 22 Januari 1991', 'Perum Subang Indah Blok B-12',
    'Dewi (Istri) - 0813-5566-1122', 'Tetap', 'Armada 03 (Mega Carry B 9872 ZAF)',
    'SIM A / B1: 9101-7788-2234', '2029-01-22', 'BCA 6621-098-771 a/n Hendra Gunawan',
    'Hadir', '06:55 WIB', 0, 0, 0, 0, 0, 750, 30000, 0, 115000,
    'Upah Bulanan', 3300000, 25000, FALSE, 0, FALSE, 0
  ),
  (
    'EMP-009', 'M. Yusuf', 'Supir / Kurir Armada (Pengantar - 75%)', '0812-6677-8811',
    '3201081103930005', 'Makassar, 11 Maret 1993', 'Jl. Perintis Kemerdekaan Km. 9, Makassar',
    'Rahma (Istri) - 0812-6677-1100', 'Tetap', 'Armada 06 (Viar Karya B 6789 VTR)',
    'SIM C: 9303-5544-1122', '2029-03-11', 'BCA 6621-445-882 a/n M Yusuf',
    'Izin', NULL, 0, 0, 0, 0, 0, 750, 25000, 0, 0,
    NULL, NULL, NULL, FALSE, 0, FALSE, 0
  )
ON CONFLICT (id) DO UPDATE SET
  attendance_status = EXCLUDED.attendance_status,
  total_trips_today = EXCLUDED.total_trips_today,
  daily_commission = EXCLUDED.daily_commission,
  incentive_per_trip = EXCLUDED.incentive_per_trip;

-- ============================================================================
-- SEED DATA 5: orders (8 Pesanan: 1 PO Antrean SJ, 3 Dalam Pengiriman, 4 Terkirim)
-- ============================================================================
INSERT INTO public.orders (
  id, customer_name, customer_type, delivery_address, residential_detail,
  gallon_scheme, price_tier, phone, items_summary, order_items,
  total_galon, total_koli, empty_gallons_returned, empty_gallon_debt, total_amount,
  payment_status, payment_method, delivery_status,
  driver_name, assigned_driver_id, vehicle_id, vehicle_plate,
  order_time, pod_completed_time, order_notes,
  allocated_qty_applied, is_kasir_settled, settled_invoice_id,
  sj_issued, stock_deducted_on_dispatch, armada_load_applied
) VALUES
  (
    'ORD-2026-008', 'Pangkalan Berkah Sejahtera', 'Agen / Pangkalan',
    'Jl. AP Pettarani No. 88, Makassar', 'Jl. AP Pettarani No. 88, Makassar',
    'Tukar Galon', 'Pangkalan', '0812-3456-7890',
    '30 Tabung Aqua Galon 19L (Isi Refill Pabrik)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":30,"unit":"Tabung","price":18500,"subtotal":555000}]'::jsonb,
    30, 30, 0, 0, 555000,
    'Belum Lunas', 'Transfer', 'PO Toko Terverifikasi',
    'Hendra Gunawan', 'EMP-008', 'ARM-03', 'B 9872 ZAF',
    '11:30 WIB', NULL, '[PO Toko Terverifikasi] Antrean muat Surat Jalan & Faktur Kasir',
    TRUE, FALSE, NULL, FALSE, FALSE, FALSE
  ),
  (
    'ORD-2026-001', 'Pangkalan Berkah Sejahtera', 'Agen / Pangkalan',
    'Jl. AP Pettarani No. 88, Makassar', 'Jl. AP Pettarani No. 88, Makassar',
    'Tukar Galon', 'Pangkalan', '0812-3456-7890',
    '40 Tabung Aqua Galon 19L (Isi Refill Pabrik), 25 Karton Vit Botol 600ml (Karton 24 btl)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":40,"unit":"Tabung","price":18500,"subtotal":740000},{"productId":"PRD-05","productName":"Vit Botol 600ml (Karton 24 btl)","qty":25,"unit":"Karton","price":37000,"subtotal":925000}]'::jsonb,
    40, 65, 0, 0, 1665000,
    'Lunas', 'Transfer', 'Dalam Pengiriman',
    'Pak Bambang Sukoco', 'EMP-001', 'ARM-01', 'B 9421 KDA',
    '09:15 WIB', NULL, NULL,
    FALSE, TRUE, 'TRX-2026-1001', TRUE, TRUE, TRUE
  ),
  (
    'ORD-2026-002', 'Agen Galon Barokah Jaya', 'Agen / Pangkalan',
    'Jl. Veteran Utara No. 45, Makassar', 'Jl. Veteran Utara No. 45, Makassar',
    'Tukar Galon', 'Pangkalan', '0857-4433-2211',
    '50 Tabung Aqua Galon 19L (Isi Refill Pabrik), 30 Karton Vit Botol 600ml (Karton 24 btl)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":50,"unit":"Tabung","price":18500,"subtotal":925000},{"productId":"PRD-05","productName":"Vit Botol 600ml (Karton 24 btl)","qty":30,"unit":"Karton","price":37000,"subtotal":1110000}]'::jsonb,
    50, 80, 0, 0, 2035000,
    'Tempo / Hutang', 'Tempo 14 Hari', 'Dalam Pengiriman',
    'Dedi Kurniawan', 'EMP-006', 'ARM-02', 'B 9104 UCN',
    '09:40 WIB', NULL, NULL,
    FALSE, TRUE, 'TRX-2026-1002', TRUE, TRUE, TRUE
  ),
  (
    'ORD-2026-003', 'Toko Kelontong Pak Haji Somad', 'Toko Kelontong',
    'Jl. Sultan Alauddin No. 72, Makassar', 'Jl. Sultan Alauddin No. 72, Makassar',
    'Tukar Galon', 'Toko', '0812-8888-2911',
    '10 Tabung Aqua Galon 19L (Isi Refill Pabrik), 10 Karton Vit Botol 600ml (Karton 24 btl)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":10,"unit":"Tabung","price":19500,"subtotal":195000},{"productId":"PRD-05","productName":"Vit Botol 600ml (Karton 24 btl)","qty":10,"unit":"Karton","price":39000,"subtotal":390000}]'::jsonb,
    10, 20, 0, 0, 585000,
    'Tempo / Hutang', 'Tempo 7 Hari', 'Dalam Pengiriman',
    'Rudi Hartono (Rider Viar)', 'EMP-002', 'ARM-05', 'B 6124 KRO',
    '10:05 WIB', NULL, NULL,
    FALSE, TRUE, 'TRX-2026-1003', TRUE, TRUE, TRUE
  ),
  (
    'ORD-2026-004', 'Restoran Bebek Kaleyo Cab. 2', 'Resto / Cafe',
    'Jl. Boulevard Panakkukang No. 18, Makassar', 'Jl. Boulevard Panakkukang No. 18, Makassar',
    'Tukar Galon', 'Toko', '0813-8899-0011',
    '40 Tabung Aqua Galon 19L (Isi Refill Pabrik)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":40,"unit":"Tabung","price":19500,"subtotal":780000}]'::jsonb,
    40, 40, 40, 0, 780000,
    'Lunas', 'QRIS', 'Terkirim',
    'Pak Bambang Sukoco', 'EMP-001', 'ARM-01', 'B 9421 KDA',
    '07:45 WIB', '08:20 WIB', NULL,
    FALSE, TRUE, 'TRX-2026-1004', TRUE, TRUE, FALSE
  ),
  (
    'ORD-2026-005', 'Agen Tirta Celebes Pak Mamat', 'Agen / Pangkalan',
    'Jl. Dr. Ratulangi No. 56, Makassar', 'Jl. Dr. Ratulangi No. 56, Makassar',
    'Tukar Galon', 'Pangkalan', '0819-8877-6655',
    '80 Tabung Aqua Galon 19L (Isi Refill Pabrik)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":80,"unit":"Tabung","price":18500,"subtotal":1480000}]'::jsonb,
    80, 80, 80, 0, 1480000,
    'Lunas', 'Tunai', 'Terkirim',
    'Pak Bambang Sukoco', 'EMP-001', 'ARM-01', 'B 9421 KDA',
    '08:05 WIB', '08:55 WIB', NULL,
    FALSE, TRUE, 'TRX-2026-1005', TRUE, TRUE, FALSE
  ),
  (
    'ORD-2026-006', 'Grosir Sembako & Mineral Somba Opu', 'Toko Kelontong',
    'Jl. Somba Opu No. 102, Makassar', 'Jl. Somba Opu No. 102, Makassar',
    'Tukar Galon', 'Toko', '0821-5544-3322',
    '40 Tabung Le Minerale 15L/19L Bebas BPA, 2 Dus Biskuit Khong Guan Classic Kaleng Segi 1600g (Dus 6 kaleng)',
    '[{"productId":"PRD-02","productName":"Le Minerale 15L/19L Bebas BPA","qty":40,"unit":"Tabung","price":20500,"subtotal":820000},{"productId":"PRD-F03","productName":"Biskuit Khong Guan Classic Kaleng Segi 1600g (Dus 6 kaleng)","qty":2,"unit":"Dus","price":605000,"subtotal":1210000}]'::jsonb,
    40, 42, 40, 0, 2030000,
    'Lunas', 'Transfer', 'Terkirim',
    'Dedi Kurniawan', 'EMP-006', 'ARM-02', 'B 9104 UCN',
    '07:30 WIB', '08:40 WIB', NULL,
    FALSE, TRUE, 'TRX-2026-1006', TRUE, TRUE, FALSE
  ),
  (
    'ORD-2026-007', 'Toko Berkah Rezeki Bu Siti', 'Toko Kelontong',
    'Jl. Pengayoman No. 12, Panakkukang, Makassar', 'Jl. Pengayoman No. 12, Panakkukang, Makassar',
    'Tukar Galon', 'Toko', '0857-1122-3344',
    '20 Tabung Aqua Galon 19L (Isi Refill Pabrik), 15 Karton Vit Botol 600ml (Karton 24 btl)',
    '[{"productId":"PRD-01","productName":"Aqua Galon 19L (Isi Refill Pabrik)","qty":20,"unit":"Tabung","price":19500,"subtotal":390000},{"productId":"PRD-05","productName":"Vit Botol 600ml (Karton 24 btl)","qty":15,"unit":"Karton","price":39000,"subtotal":585000}]'::jsonb,
    20, 35, 15, 5, 975000,
    'Tempo / Hutang', 'Tempo 7 Hari', 'Terkirim',
    'Rudi Hartono (Rider Viar)', 'EMP-002', 'ARM-05', 'B 6124 KRO',
    '08:15 WIB', '09:10 WIB', NULL,
    FALSE, TRUE, 'TRX-2026-1007', TRUE, TRUE, FALSE
  )
ON CONFLICT (id) DO UPDATE SET
  delivery_status = EXCLUDED.delivery_status,
  payment_status = EXCLUDED.payment_status,
  sj_issued = EXCLUDED.sj_issued,
  is_kasir_settled = EXCLUDED.is_kasir_settled;

-- ============================================================================
-- SEED DATA 6: invoices (7 Faktur = Rp 9.550.000 | 4 Lunas Rp 5.955.000 + 3 Tempo Rp 3.595.000)
-- ============================================================================
INSERT INTO public.invoices (
  id, order_id, customer_name, customer_type, customer_phone, delivery_address,
  items_summary, total_amount, subtotal, payment_method, payment_status,
  cash_received, change_amount, tx_time, tx_timestamp, delivery_type, cart_items
) VALUES
  (
    'TRX-2026-1001', 'ORD-2026-001', 'Pangkalan Berkah Sejahtera', 'Agen / Pangkalan',
    '0812-3456-7890', 'Jl. AP Pettarani No. 88, Makassar',
    '40 Tabung Aqua Galon 19L (Isi Refill Pabrik), 25 Karton Vit Botol 600ml (Karton 24 btl)',
    1665000, 1665000, 'Transfer', 'Lunas', 1665000, 0, '09:15 WIB', 1790846100000, 'armada',
    '[{"id":"ci-1001-1","productId":"PRD-01","name":"Aqua Galon 19L (Isi Refill Pabrik)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":18500,"qty":40,"subtotal":740000},{"id":"ci-1001-2","productId":"PRD-05","name":"Vit Botol 600ml (Karton 24 btl)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Karton","unitPrice":37000,"qty":25,"subtotal":925000}]'::jsonb
  ),
  (
    'TRX-2026-1002', 'ORD-2026-002', 'Agen Galon Barokah Jaya', 'Agen / Pangkalan',
    '0857-4433-2211', 'Jl. Veteran Utara No. 45, Makassar',
    '50 Tabung Aqua Galon 19L (Isi Refill Pabrik), 30 Karton Vit Botol 600ml (Karton 24 btl)',
    2035000, 2035000, 'Tempo 14 Hari', 'Tempo / Hutang', 0, 0, '09:40 WIB', 1790847600000, 'armada',
    '[{"id":"ci-1002-1","productId":"PRD-01","name":"Aqua Galon 19L (Isi Refill Pabrik)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":18500,"qty":50,"subtotal":925000},{"id":"ci-1002-2","productId":"PRD-05","name":"Vit Botol 600ml (Karton 24 btl)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Karton","unitPrice":37000,"qty":30,"subtotal":1110000}]'::jsonb
  ),
  (
    'TRX-2026-1003', 'ORD-2026-003', 'Toko Kelontong Pak Haji Somad', 'Toko Kelontong',
    '0812-8888-2911', 'Jl. Sultan Alauddin No. 72, Makassar',
    '10 Tabung Aqua Galon 19L (Isi Refill Pabrik), 10 Karton Vit Botol 600ml (Karton 24 btl)',
    585000, 585000, 'Tempo 7 Hari', 'Tempo / Hutang', 0, 0, '10:05 WIB', 1790849100000, 'armada',
    '[{"id":"ci-1003-1","productId":"PRD-01","name":"Aqua Galon 19L (Isi Refill Pabrik)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":19500,"qty":10,"subtotal":195000},{"id":"ci-1003-2","productId":"PRD-05","name":"Vit Botol 600ml (Karton 24 btl)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Karton","unitPrice":39000,"qty":10,"subtotal":390000}]'::jsonb
  ),
  (
    'TRX-2026-1004', 'ORD-2026-004', 'Restoran Bebek Kaleyo Cab. 2', 'Resto / Cafe',
    '0813-8899-0011', 'Jl. Boulevard Panakkukang No. 18, Makassar',
    '40 Tabung Aqua Galon 19L (Isi Refill Pabrik)',
    780000, 780000, 'QRIS', 'Lunas', 780000, 0, '07:45 WIB', 1790840700000, 'armada',
    '[{"id":"ci-1004-1","productId":"PRD-01","name":"Aqua Galon 19L (Isi Refill Pabrik)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":19500,"qty":40,"subtotal":780000}]'::jsonb
  ),
  (
    'TRX-2026-1005', 'ORD-2026-005', 'Agen Tirta Celebes Pak Mamat', 'Agen / Pangkalan',
    '0819-8877-6655', 'Jl. Dr. Ratulangi No. 56, Makassar',
    '80 Tabung Aqua Galon 19L (Isi Refill Pabrik)',
    1480000, 1480000, 'Tunai', 'Lunas', 1500000, 20000, '08:05 WIB', 1790841900000, 'armada',
    '[{"id":"ci-1005-1","productId":"PRD-01","name":"Aqua Galon 19L (Isi Refill Pabrik)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":18500,"qty":80,"subtotal":1480000}]'::jsonb
  ),
  (
    'TRX-2026-1006', 'ORD-2026-006', 'Grosir Sembako & Mineral Somba Opu', 'Toko Kelontong',
    '0821-5544-3322', 'Jl. Somba Opu No. 102, Makassar',
    '40 Tabung Le Minerale 15L/19L Bebas BPA, 2 Dus Biskuit Khong Guan Classic Kaleng Segi 1600g (Dus 6 kaleng)',
    2030000, 2030000, 'Transfer', 'Lunas', 2030000, 0, '07:30 WIB', 1790839800000, 'armada',
    '[{"id":"ci-1006-1","productId":"PRD-02","name":"Le Minerale 15L/19L Bebas BPA","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":20500,"qty":40,"subtotal":820000},{"id":"ci-1006-2","productId":"PRD-F03","name":"Biskuit Khong Guan Classic Kaleng Segi 1600g (Dus 6 kaleng)","category":"Food & Beverages","parentCategory":"FMCG_FOOD","unit":"Dus","unitPrice":605000,"qty":2,"subtotal":1210000}]'::jsonb
  ),
  (
    'TRX-2026-1007', 'ORD-2026-007', 'Toko Berkah Rezeki Bu Siti', 'Toko Kelontong',
    '0857-1122-3344', 'Jl. Pengayoman No. 12, Panakkukang, Makassar',
    '20 Tabung Aqua Galon 19L (Isi Refill Pabrik), 15 Karton Vit Botol 600ml (Karton 24 btl)',
    975000, 975000, 'Tempo 7 Hari', 'Tempo / Hutang', 0, 0, '08:15 WIB', 1790842500000, 'armada',
    '[{"id":"ci-1007-1","productId":"PRD-01","name":"Aqua Galon 19L (Isi Refill Pabrik)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Tabung","unitPrice":19500,"qty":20,"subtotal":390000},{"id":"ci-1007-2","productId":"PRD-05","name":"Vit Botol 600ml (Karton 24 btl)","category":"Food & Beverages","parentCategory":"AIR_MINUM","unit":"Karton","unitPrice":39000,"qty":15,"subtotal":585000}]'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  payment_status = EXCLUDED.payment_status,
  total_amount = EXCLUDED.total_amount;

-- ============================================================================
-- SEED DATA 7: stock_mutations (Audit Mutasi Gudang Awal yang Konsisten)
-- ============================================================================
INSERT INTO public.stock_mutations (
  id, mutation_timestamp, date_str, product_id, product_name, sku, unit,
  movement_type, reference_id, customer_or_supplier,
  qty_change, allocated_change, previous_physical, new_physical,
  previous_allocated, new_allocated, available_after, actor, note
) VALUES
  (
    'MOV-SEED-001', 1790838000000, '01 Okt 2026, 07:00 WIB',
    'PRD-01', 'Aqua Galon 19L (Isi Refill Pabrik)', 'GLN-AQUA-19L', 'Tabung',
    'INBOUND_BONGKAR', 'SJ-DAN-8812', 'Pabrik Danone Subang',
    350, 0, 330, 680, 0, 0, 680,
    'Joko Prabowo (Kepala Gudang)',
    'Bongkar muat DO Pabrik Danone Subang (350 tabung penuh masuk gudang)'
  ),
  (
    'MOV-SEED-002', 1790846100000, '01 Okt 2026, 09:15 WIB',
    'PRD-01', 'Aqua Galon 19L (Isi Refill Pabrik)', 'GLN-AQUA-19L', 'Tabung',
    'OUTBOUND_SURAT_JALAN', 'ORD-2026-001', 'Pangkalan Berkah Sejahtera',
    -40, 0, 680, 640, 0, 0, 640,
    'Kepala Gudang (Pak Bambang Sukoco / B 9421 KDA)',
    'Penerbitan Surat Jalan ke Pangkalan Berkah Sejahtera'
  ),
  (
    'MOV-SEED-003', 1790847600000, '01 Okt 2026, 09:40 WIB',
    'PRD-01', 'Aqua Galon 19L (Isi Refill Pabrik)', 'GLN-AQUA-19L', 'Tabung',
    'OUTBOUND_SURAT_JALAN', 'ORD-2026-002', 'Agen Galon Barokah Jaya',
    -50, 0, 640, 590, 0, 0, 590,
    'Kepala Gudang (Dedi Kurniawan / B 9104 UCN)',
    'Penerbitan Surat Jalan ke Agen Galon Barokah Jaya'
  ),
  (
    'MOV-SEED-004', 1790849100000, '01 Okt 2026, 10:05 WIB',
    'PRD-01', 'Aqua Galon 19L (Isi Refill Pabrik)', 'GLN-AQUA-19L', 'Tabung',
    'OUTBOUND_SURAT_JALAN', 'ORD-2026-003', 'Toko Kelontong Pak Haji Somad',
    -10, 0, 590, 580, 0, 0, 580,
    'Kepala Gudang (Rudi Hartono / B 6124 KRO)',
    'Penerbitan Surat Jalan ke Toko Kelontong Pak Haji Somad'
  ),
  (
    'MOV-SEED-005', 1790854200000, '01 Okt 2026, 11:30 WIB',
    'PRD-01', 'Aqua Galon 19L (Isi Refill Pabrik)', 'GLN-AQUA-19L', 'Tabung',
    'ALLOCATE_PO', 'ORD-2026-008', 'Pangkalan Berkah Sejahtera',
    0, 30, 580, 580, 0, 30, 550,
    'Kepala Toko',
    'Booking stok PO Toko Terverifikasi ORD-2026-008 (menunggu Surat Jalan Gudang)'
  )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 9. PURE B2B DISTRIBUTION TABLES (dist_* with idempotency key & version_number)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dist_product_tiers (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  tier_name TEXT NOT NULL,
  price NUMERIC(14,2) NOT NULL DEFAULT 0,
  min_qty INTEGER NOT NULL DEFAULT 1,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_price_revisions (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  old_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  new_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  effective_date TEXT,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_inventory_batches (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  expired_date TEXT,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_outlet_profiles (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  outlet_name TEXT NOT NULL,
  owner_name TEXT,
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'Toko',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_sales_orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pending',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_delivery_orders (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  driver_id TEXT,
  vehicle_id TEXT,
  status TEXT NOT NULL DEFAULT 'Scheduled',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_fleet_manifests (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  manifest_summary TEXT,
  status TEXT NOT NULL DEFAULT 'Prepared',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.dist_fleet_manifests
  ADD COLUMN IF NOT EXISTS plate_number TEXT,
  ADD COLUMN IF NOT EXISTS sales_route TEXT,
  ADD COLUMN IF NOT EXISTS delivery_zone TEXT,
  ADD COLUMN IF NOT EXISTS trip_status TEXT NOT NULL DEFAULT 'Loading',
  ADD COLUMN IF NOT EXISTS do_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS total_koli NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_weight_kg NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_volume_m3 NUMERIC(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trip_costs_json JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS total_trip_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cost_to_serve_per_do NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS otif_passed BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.dist_invoices (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  customer_name TEXT NOT NULL,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Unpaid',
  is_immutable BOOLEAN NOT NULL DEFAULT TRUE,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.dist_invoices
  ADD COLUMN IF NOT EXISTS is_immutable BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.dist_credit_notes (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  reason TEXT,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.dist_credit_notes
  ADD COLUMN IF NOT EXISTS cn_number TEXT,
  ADD COLUMN IF NOT EXISTS return_id TEXT,
  ADD COLUMN IF NOT EXISTS outlet_id TEXT,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS sales_return_status TEXT NOT NULL DEFAULT 'IN_QUARANTINE_QC',
  ADD COLUMN IF NOT EXISTS good_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bad_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_return_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS applied_ar_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unapplied_credit_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS applied_receivable_id TEXT,
  ADD COLUMN IF NOT EXISTS quarantine_batch_id TEXT,
  ADD COLUMN IF NOT EXISTS qc_inspected_by TEXT,
  ADD COLUMN IF NOT EXISTS qc_inspected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS items_json JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Menunggu Inspeksi QC (QUARANTINE_WH)';

CREATE TABLE IF NOT EXISTS public.dist_ar_collections (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  collected_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  collection_method TEXT NOT NULL DEFAULT 'Transfer',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_qris_transactions (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL,
  qris_ref TEXT,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Success',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_giro_register (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  giro_number TEXT NOT NULL,
  due_date TEXT NOT NULL,
  nominal NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Outstanding',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_promo_schemes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  min_purchase NUMERIC(14,2) NOT NULL DEFAULT 0,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_principal_claims (
  id TEXT PRIMARY KEY,
  principal_name TEXT NOT NULL,
  claim_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Submitted',
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_field_visits (
  id TEXT PRIMARY KEY,
  sales_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  visit_notes TEXT,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dist_audit_logs (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT,
  version_number INTEGER NOT NULL DEFAULT 1,
  client_transaction_uuid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS and policies for all 16 dist_* tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'dist_product_tiers', 'dist_price_revisions', 'dist_inventory_batches', 'dist_outlet_profiles',
    'dist_sales_orders', 'dist_delivery_orders', 'dist_fleet_manifests', 'dist_invoices',
    'dist_credit_notes', 'dist_ar_collections', 'dist_qris_transactions', 'dist_giro_register',
    'dist_promo_schemes', 'dist_principal_claims', 'dist_field_visits', 'dist_audit_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "omniflow_public_read_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "omniflow_public_write_%s" ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY "omniflow_public_read_%s" ON public.%I FOR SELECT USING (true);', tbl, tbl);
    EXECUTE format('CREATE POLICY "omniflow_public_write_%s" ON public.%I FOR ALL USING (true) WITH CHECK (true);', tbl, tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;


-- ============================================================================
-- OMNIFLOW HUB — OPERATIONAL CORE TABLES (SKU & BATCH, SALES ORDER, FAKTUR/PIUTANG)
-- ============================================================================
-- Script terpisah dari supabase/auth_tables.sql (tidak mengubah tabel autentikasi).
-- Aman dijalankan ulang (idempotent).
-- Seluruh tabel mengaktifkan Row Level Security (RLS) TANPA policy anon/public,
-- sehingga hanya backend server (/api/* di Vercel Serverless & server.ts) dengan
-- SUPABASE_SERVICE_ROLE_KEY yang dapat membaca atau menulis data operasional.
-- ============================================================================

-- 1. Master SKU, Harga & Informasi Batch Utama
CREATE TABLE IF NOT EXISTS public.app_skus (
  id TEXT PRIMARY KEY,
  sku_code TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT,
  parent_category TEXT,
  main_unit TEXT,
  sub_unit TEXT,
  conversion_ratio NUMERIC(14, 4) DEFAULT 1,
  packaging TEXT,
  packaging_size TEXT,
  packaging_multiplier NUMERIC(14, 4) DEFAULT 1,
  stock NUMERIC(14, 2) NOT NULL DEFAULT 0,
  stock_warehouse NUMERIC(14, 2) NOT NULL DEFAULT 0,
  min_stock NUMERIC(14, 2) NOT NULL DEFAULT 0,
  min_stock_alert NUMERIC(14, 2) NOT NULL DEFAULT 0,
  max_capacity NUMERIC(14, 2),
  hpp NUMERIC(16, 2) NOT NULL DEFAULT 0,
  price_pangkalan NUMERIC(16, 2) NOT NULL DEFAULT 0,
  price_toko NUMERIC(16, 2) NOT NULL DEFAULT 0,
  price_retail NUMERIC(16, 2) NOT NULL DEFAULT 0,
  price_distributor NUMERIC(16, 2) NOT NULL DEFAULT 0,
  supplier TEXT,
  batch_number TEXT,
  expired_date DATE,
  is_consumable BOOLEAN NOT NULL DEFAULT FALSE,
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_app_skus_category ON public.app_skus (category);
CREATE INDEX IF NOT EXISTS idx_app_skus_expired_date ON public.app_skus (expired_date);
CREATE INDEX IF NOT EXISTS idx_app_skus_updated_at ON public.app_skus (updated_at DESC);

-- 2. Detail Multi-Batch FEFO per SKU (termasuk tanggal expired)
CREATE TABLE IF NOT EXISTS public.app_sku_batches (
  id TEXT PRIMARY KEY,
  sku_id TEXT NOT NULL REFERENCES public.app_skus (id) ON DELETE CASCADE,
  batch_number TEXT NOT NULL,
  expired_date DATE,
  qty_initial NUMERIC(14, 2) NOT NULL DEFAULT 0,
  qty_available NUMERIC(14, 2) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(16, 2) NOT NULL DEFAULT 0,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sku_id, batch_number)
);

CREATE INDEX IF NOT EXISTS idx_app_sku_batches_sku_id ON public.app_sku_batches (sku_id);
CREATE INDEX IF NOT EXISTS idx_app_sku_batches_expired_date ON public.app_sku_batches (expired_date ASC);

-- 3. Sales Order & Surat Jalan
CREATE TABLE IF NOT EXISTS public.app_sales_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT,
  customer_name TEXT NOT NULL,
  customer_type TEXT,
  customer_phone TEXT,
  delivery_address TEXT,
  driver_name TEXT,
  armada_id TEXT,
  total_galon NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(16, 2) NOT NULL DEFAULT 0,
  delivery_status TEXT NOT NULL DEFAULT 'Diproses',
  payment_status TEXT NOT NULL DEFAULT 'Tempo / Hutang',
  payment_method TEXT,
  items_summary TEXT,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  order_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_sales_orders_status ON public.app_sales_orders (delivery_status);
CREATE INDEX IF NOT EXISTS idx_app_sales_orders_customer ON public.app_sales_orders (customer_name);
CREATE INDEX IF NOT EXISTS idx_app_sales_orders_date ON public.app_sales_orders (order_date DESC);

-- 4. Faktur Penjualan (Invoices)
CREATE TABLE IF NOT EXISTS public.app_invoices (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES public.app_sales_orders (id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_type TEXT,
  customer_phone TEXT,
  delivery_address TEXT,
  items_summary TEXT,
  cart_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_amount NUMERIC(16, 2) NOT NULL DEFAULT 0,
  payment_method TEXT,
  payment_status TEXT NOT NULL DEFAULT 'Lunas',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_invoices_order_id ON public.app_invoices (order_id);
CREATE INDEX IF NOT EXISTS idx_app_invoices_status ON public.app_invoices (payment_status);
CREATE INDEX IF NOT EXISTS idx_app_invoices_issued_at ON public.app_invoices (issued_at DESC);

-- 5. Piutang Usaha (Accounts Receivable / Aging AR)
CREATE TABLE IF NOT EXISTS public.app_receivables (
  id TEXT PRIMARY KEY,
  invoice_id TEXT REFERENCES public.app_invoices (id) ON DELETE SET NULL,
  order_id TEXT REFERENCES public.app_sales_orders (id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  amount NUMERIC(16, 2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(16, 2) NOT NULL DEFAULT 0,
  gallons_loaned NUMERIC(14, 2) NOT NULL DEFAULT 0,
  transaction_date DATE,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'BELUM LUNAS' CHECK (
    status IN ('Lewat Tempo', 'Mendekati Tempo', 'Aman', 'BELUM LUNAS', 'LUNAS')
  ),
  paid_at TIMESTAMPTZ,
  payment_method TEXT,
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_receivables_status_due ON public.app_receivables (status, due_date);
CREATE INDEX IF NOT EXISTS idx_app_receivables_tx_date ON public.app_receivables (transaction_date);
CREATE INDEX IF NOT EXISTS idx_app_receivables_customer ON public.app_receivables (customer_name);

-- ============================================================================
-- AKTIFKAN ROW LEVEL SECURITY (SERVER-ONLY VIA SERVICE ROLE KEY)
-- ============================================================================
ALTER TABLE public.app_skus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_sku_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_receivables ENABLE ROW LEVEL SECURITY;

-- Hapus policy publik jika ada sebelumnya agar data operasional tetap privat
DROP POLICY IF EXISTS "public_read_app_skus" ON public.app_skus;
DROP POLICY IF EXISTS "public_write_app_skus" ON public.app_skus;
DROP POLICY IF EXISTS "public_read_app_sku_batches" ON public.app_sku_batches;
DROP POLICY IF EXISTS "public_write_app_sku_batches" ON public.app_sku_batches;
DROP POLICY IF EXISTS "public_read_app_sales_orders" ON public.app_sales_orders;
DROP POLICY IF EXISTS "public_write_app_sales_orders" ON public.app_sales_orders;
DROP POLICY IF EXISTS "public_read_app_invoices" ON public.app_invoices;
DROP POLICY IF EXISTS "public_write_app_invoices" ON public.app_invoices;
DROP POLICY IF EXISTS "public_read_app_receivables" ON public.app_receivables;
DROP POLICY IF EXISTS "public_write_app_receivables" ON public.app_receivables;

-- =========================================================================
-- OMNIFLOW HUB B2B ERP - SUPABASE PRODUCTION DATABASE SCHEMA
-- Compatible with Supabase PostgreSQL & SQL Editor
-- =========================================================================

-- Enable UUID extension if not enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Company Profiles (Dynamic Company Info for Super Admin)
CREATE TABLE IF NOT EXISTS public.company_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_name VARCHAR(255) NOT NULL DEFAULT 'PT CAKRAWALA HALILINTAR',
    tagline VARCHAR(255) DEFAULT 'B2B Distribution & Fleet Logistics Hub',
    address TEXT DEFAULT 'Jl. Distribusi Raya No. 88, Makassar',
    phone VARCHAR(50) DEFAULT '+62 411 888999',
    email VARCHAR(100) DEFAULT 'ops@cakrawalahalilintar.co.id',
    tax_id VARCHAR(50) DEFAULT '01.234.567.8-901.000',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 2. Master Outlet / Mitra B2B Profiles
CREATE TABLE IF NOT EXISTS public.dist_outlet_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    outlet_code VARCHAR(50) UNIQUE NOT NULL,
    store_name VARCHAR(255) NOT NULL,
    owner_name VARCHAR(255),
    phone VARCHAR(50),
    tier VARCHAR(50) DEFAULT 'Warung', -- Grosir Besar, Semi-Grosir, Warung, Horeka
    top_days INTEGER DEFAULT 14,
    credit_limit NUMERIC(15, 2) DEFAULT 5000000.00,
    address TEXT,
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    is_credit_hold BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 3. Master SKUs (Catalog)
CREATE TABLE IF NOT EXISTS public.master_skus (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sku_code VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) DEFAULT 'Umum',
    main_unit VARCHAR(50) DEFAULT 'Karton',
    sub_unit VARCHAR(50) DEFAULT 'Pcs',
    conversion_ratio INTEGER DEFAULT 24,
    hpp NUMERIC(15, 2) DEFAULT 0.00,
    price_retail NUMERIC(15, 2) DEFAULT 0.00,
    price_distributor NUMERIC(15, 2) DEFAULT 0.00,
    stock_warehouse INTEGER DEFAULT 0,
    min_stock INTEGER DEFAULT 50,
    max_capacity INTEGER DEFAULT 1000,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 4. Inventory Batches (FEFO Support with Expiration Date)
CREATE TABLE IF NOT EXISTS public.inventory_batches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sku_id UUID REFERENCES public.master_skus(id) ON DELETE CASCADE,
    batch_number VARCHAR(100) NOT NULL,
    initial_qty INTEGER NOT NULL DEFAULT 0,
    remaining_qty INTEGER NOT NULL DEFAULT 0,
    expired_date DATE NOT NULL,
    supplier VARCHAR(255),
    received_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 5. Sales Orders (SO Header)
CREATE TABLE IF NOT EXISTS public.sales_orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_number VARCHAR(100) UNIQUE NOT NULL,
    outlet_id UUID REFERENCES public.dist_outlet_profiles(id) ON DELETE SET NULL,
    customer_name VARCHAR(255) NOT NULL,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    delivery_status VARCHAR(50) DEFAULT 'Pending', -- Pending, Disetujui, Dalam Pengantaran, Terkirim, Selesai
    payment_status VARCHAR(50) DEFAULT 'Belum Lunas', -- Lunas, Belum Lunas, Tempo
    payment_method VARCHAR(50) DEFAULT 'Tempo',
    sales_rep VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 6. Sales Order Items (SO Line Items with FEFO Batch Allocation)
CREATE TABLE IF NOT EXISTS public.sales_order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID REFERENCES public.sales_orders(id) ON DELETE CASCADE,
    sku_id UUID REFERENCES public.master_skus(id) ON DELETE SET NULL,
    product_name VARCHAR(255) NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    unit_price NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    subtotal NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    allocated_batch_id UUID REFERENCES public.inventory_batches(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 7. Invoices (Faktur Penjualan)
CREATE TABLE IF NOT EXISTS public.invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_number VARCHAR(100) UNIQUE NOT NULL,
    order_id UUID REFERENCES public.sales_orders(id) ON DELETE SET NULL,
    outlet_id UUID REFERENCES public.dist_outlet_profiles(id) ON DELETE SET NULL,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    paid_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    remaining_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    due_date DATE NOT NULL,
    status VARCHAR(50) DEFAULT 'BELUM_LUNAS', -- Lunas, Belum Lunas, Overdue
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 8. AR Collections (Piutang & Pembayaran / Setoran)
CREATE TABLE IF NOT EXISTS public.ar_collections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID REFERENCES public.invoices(id) ON DELETE CASCADE,
    collection_number VARCHAR(100) UNIQUE NOT NULL,
    amount_collected NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    payment_method VARCHAR(50) DEFAULT 'Tunai', -- Tunai, Transfer, QRIS, Giro
    reference_no VARCHAR(100),
    collected_by VARCHAR(255),
    status VARCHAR(50) DEFAULT 'SETTLED', -- SETTLED, PENDING_CLEARANCE, BOUNCED
    collected_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 9. Employees (Staf & Tim Operasional)
CREATE TABLE IF NOT EXISTS public.employees (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(100) DEFAULT 'Sales Kanvas',
    phone VARCHAR(50),
    attendance_status VARCHAR(50) DEFAULT 'Hadir',
    daily_commission NUMERIC(15, 2) DEFAULT 0.00,
    total_trips_today INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 10. User Roles (RBAC Linked to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.user_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL, -- References auth.users(id)
    email VARCHAR(255) UNIQUE NOT NULL,
    role VARCHAR(50) DEFAULT 'CASHIER', -- DEVELOPER, SUPER_ADMIN, OWNER, MANAGER, KANVASER, GUDANG, FINANCE, HRD, CASHIER
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- =========================================================================
-- PERFORMANCE INDEXES
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_dist_outlets_code ON public.dist_outlet_profiles(outlet_code);
CREATE INDEX IF NOT EXISTS idx_master_skus_code ON public.master_skus(sku_code);
CREATE INDEX IF NOT EXISTS idx_inventory_batches_fefo ON public.inventory_batches(sku_id, expired_date ASC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_outlet ON public.sales_orders(outlet_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_status ON public.sales_orders(delivery_status);
CREATE INDEX IF NOT EXISTS idx_invoices_due_date ON public.invoices(due_date ASC);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_user_roles_email ON public.user_roles(email);

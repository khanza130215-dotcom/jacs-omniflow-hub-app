import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'id' | 'en';

export interface Translations {
  [key: string]: string;
}

export const DICTIONARY: Record<Language, Translations> = {
  id: {
    // Brand
    brand_sub: 'DISTRIBUTOR & FLEET MANAGEMENT',

    // Sidebar Menus
    menu_dashboard: 'Beranda',
    menu_order: 'Pelayanan Pesanan',
    menu_order_badge: '1 Baru',
    menu_maps: 'Peta & Lokasi Toko',
    menu_maps_badge: 'Radar Aktif',
    menu_kasir: 'AR & PENAGIHAN',
    menu_piutang: 'Buku Piutang & Tempo',
    menu_piutang_badge: '1 Tempo',
    menu_armada: 'Logistik & Ekspedisi Armada',
    menu_armada_badge: '0 Jalan',
    menu_driver_mobile: 'Monitoring Kanvaser & Order Toko',
    menu_driver_badge: 'NexaField',
    menu_sirkulasi: 'Retur Barang & Aset Logistik',
    menu_master: 'Katalog SKU & Inventarisasi',
    menu_whatsapp: 'Pusat Notifikasi & Tagihan',
    menu_hr: 'Manajemen SDM & Payroll',
    menu_hr_badge: '12 Staf',
    menu_admin: 'Executive Manager',
    menu_super_admin: 'Super Admin',
    menu_water_fmcg: 'Pusat Distribusi B2B (Multi-Drop Hub)',

    // Menu Categories & Taglines
    cat_operational: 'OPERASIONAL',
    cat_finance: 'KEUANGAN & LOG',
    tagline_water_fmcg: 'Operasional Distribusi B2B',
    tagline_sirkulasi: 'Retur Barang & Aset Logistik',
    tagline_armada: 'Logistik & Ekspedisi Armada',
    tagline_piutang: 'Buku Piutang & Tempo',

    // Header Module Titles & Subtitles
    cockpit_title: 'Pusat Operasional & Distribusi',
    cockpit_desc: 'Pantauan Langsung Stok Galon 19L, Sirkulasi & Penjualan Dus',
    order_title: 'Pelayanan Pesanan & Surat Jalan',
    order_desc: 'Pencatatan Pesanan Pelanggan, Toko Kelontong, dan Pangkalan Air Mineral',
    maps_title: 'Data Peta Toko & Pelanggan',
    maps_desc: 'Radar Sebaran Toko, Status Pesanan Langsung & Navigasi Lokasi Supir',
    master_title: 'Katalog SKU & Inventarisasi',
    master_desc: 'Katalog Galon 19L, Botol 600ml, Cup 220ml, dan Armada Motor Roda 3 Viar',
    armada_title: 'Logistik & Ekspedisi Armada',
    armada_desc: 'Pemantauan Truk Engkel, Pickup Carry, Motor Roda 3 Viar, dan Rute Kirim',
    sirkulasi_title: 'Retur Barang & Aset Logistik',
    sirkulasi_desc: 'Audit Tabung Galon 19L, Krat Botol Kaca, Tabung Gas LPG, dan Palet Gudang & Truk',
    kasir_title: 'Penagihan & Piutang B2B (AR & Settlement)',
    kasir_desc: 'Pencatatan Penagihan Nota B2B, Settlement Rekening & Pelunasan Piutang',
    finance_title: 'Finance & Akuntansi',
    finance_desc: 'Treasury, Jurnal Umum & COA, Hutang (AP) & Piutang (AR), Laporan Keuangan & Tutup Buku',
    piutang_title: 'Buku Piutang & Tempo',
    piutang_desc: 'Buku Piutang Pangkalan / Toko Langganan & Monitoring Batas Kredit Galon',
    whatsapp_title: 'Pusat Notifikasi & Tagihan',
    whatsapp_desc: 'Template Notifikasi Tagihan Tempo & Konfirmasi Surat Jalan Otomatis',
    hr_title: 'Manajemen SDM & Payroll',
    hr_desc: 'Presensi Staf Depo, Supir & Kernet, serta Skema Komisi Salesman 25% & Kurir 75%',
    admin_title: 'Executive Manager (Pusat Manajemen)',
    admin_desc: 'Identitas Usaha, Kebijakan Harga, Otorisasi Limit Pelanggan & PO Pabrik',
    super_admin_title: 'Super Admin • Hak Akses Root',
    super_admin_desc: 'Profil Resmi Depo, Rekening Bank/QRIS, Logo Perusahaan & Manajemen Master PIN',
    driver_title: 'Monitoring Kanvaser & Order Toko',
    driver_desc: 'Navigasi Multi-Drop, Manajemen Toko Binaan, Log Kunjungan & KPI Distribusi',
    water_fmcg_title: 'Pusat Distribusi B2B (Multi-Drop Hub)',
    water_fmcg_desc: 'Depo Air Minum RO & FMCG Multi-Drop, Konservasi Tabung Galon & Aging Piutang Tempo',
    settings_title: 'Pengaturan Aplikasi Standar',
    settings_desc: 'Konfigurasi profil perusahaan, logo & QRIS merchant, preferensi cetak thermal, tema, dan notifikasi.',
    app_management: 'OmniFlow Hub',
    app_desc: 'DISTRIBUTION & FLEET LOGISTICS • by JacS Enterprise',

    // Sidebar Clusters & Items
    cluster_eksekutif: 'EKSEKUTIF',
    cluster_penjualan: 'PENJUALAN B2B',
    cluster_logistik: 'LOGISTIK & GUDANG',
    cluster_keuangan: 'KEUANGAN & SDM',
    nav_dashboard: 'Dashboard',
    nav_manager: 'Manager',
    nav_sales_order: 'Sales Order',
    nav_sales_kanvas: 'Sales & Kanvas',
    nav_kepala_gudang: 'Kepala Gudang',
    nav_master_sku: 'Master SKU, Batch & Harga',
    nav_finance: 'Finance & Akuntansi',
    nav_ar_penagihan: 'AR & Penagihan',
    nav_hrd: 'HRD',
    nav_pengaturan: 'Pengaturan',
    sidebar_select_role: 'Pilih Peran Aktif (RBAC)',
    sidebar_active_badge: 'AKTIF',
    sidebar_pin_badge: 'PIN',
    sidebar_superadmin: 'Superadmin',
    sidebar_root_access: 'Akses Penuh / Root',
    sidebar_status_active: '● AKTIF',
    sidebar_collapse_title: 'Ciutkan Sidebar ke Rail Mode',
    sidebar_expand_title: 'Perluas Sidebar Navigasi',
    sidebar_role_manager: 'Manager / Owner (Akses Penuh)',
    sidebar_role_kanvaser: 'Sales & Kanvaser',
    sidebar_role_gudang: 'Kepala Gudang',
    sidebar_role_finance: 'Finance & AR',
    sidebar_role_hrd: 'Staf HRD',
    sidebar_role_cashier: 'Admin Sales (Dashboard & AR)',
    sidebar_superadmin_tooltip: 'Buka Pusat Super Admin (Akses Penuh / Root)',
    sidebar_denied_prefix: 'Akses ditolak: Role Anda',
    sidebar_denied_mid: 'tidak memiliki izin untuk membuka menu',
    sidebar_denied_suffix: 'Hubungi Manager untuk otorisasi.',

    // Header Controls & Feature Badges
    header_ops_subtitle: 'Pusat Operasional & Distribusi',
    header_sim_mode: 'MODE: SIMULASI / DUMMY',
    header_sim_tooltip: 'Aplikasi sedang dalam Mode Simulasi / Data Dummy. Kembalikan ke Mode Riil Kosong di Super Admin sebelum serah terima.',
    header_toggle_light: 'Mode Terang',
    header_toggle_dark: 'Mode Gelap',
    header_lang_tooltip: 'Ganti Bahasa / Switch Language',
    header_clock_tooltip: 'Waktu Depo Makassar (WITA)',
    feature_dashboard: 'Pusat Distribusi',
    feature_admin_dokumen: 'Executive Manager',
    feature_order: 'Pelayanan Pesanan',
    feature_maps: 'Data Peta Toko',
    feature_driver_mobile: 'Monitoring Kanvaser & Order Toko',
    feature_kepala_gudang: 'Kepala Gudang',
    feature_master_data: 'Katalog SKU & Inventarisasi',
    feature_finance: 'Finance & Akuntansi',
    feature_kasir_ar: 'Penagihan & Piutang B2B',
    feature_kasir_pos: 'Sales Order & Kasir Hub B2B PRO',
    feature_hr: 'Manajemen SDM & Payroll',
    feature_settings: 'Pengaturan Aplikasi',
    feature_super_admin: 'Super Admin Root',
    mode_driver: 'Mode Supir',
    mode_depo: 'Mode Depo',
    kode_gas: 'Skrip GAS',
    search_placeholder: 'Cari pesanan, galon, toko, nota...',
    theme_light: 'Terang',
    theme_dark: 'Gelap',
    depo_badge: 'Depo #01',
    live_monitoring: 'PEMANTAUAN AKTIF OPERASIONAL',
    lang_toggle_title: 'Ganti ke Bahasa Inggris',
    depo_buka: 'OPERASIONAL',
    depo_hours: '07.00 - 17.00 WITA',
    buffer_aman: 'Cadangan Aman',
    stok_aktual: 'Stok Aktual',
    batas_buffer_min: 'Batas Cadangan Minimum',
    keluar_hari_ini: 'Keluar Hari Ini',

    // EOD / Settlement
    eod_settlement: 'Tutup Buku (17:00 WITA)',
    telemetry_tabung: 'Pantauan Perputaran Stok B2B',
    telemetry_tabung_sub: 'Status alokasi dan perputaran inventaris gudang',
    cockpit_banner_hint: 'Klik salah satu dari 6 kartu metrik di atas untuk menampilkan grafik visual interaktif',

    // Metric Cards
    card_selected: '● TERPILIH',
    card_galon_title: 'STATUS STOK GUDANG',
    card_galon_sub: '0 Siap Jual · 0 Cadangan',
    card_galon_trend: 'Total Aset 0',
    card_dus_title: 'TOTAL SKU AKTIF',
    card_dus_sub: '0 Kategori Aktif',
    card_dus_trend: 'Buffer Aman',
    card_karyawan_title: 'AKTIVITAS TIM & ARMADA',
    card_karyawan_sub: '0 Supir Tugas · 0 Standby Gudang',
    card_karyawan_trend: '0 Armada Bertugas',
    card_omzet_title: 'OMZET PENJUALAN HARI INI',
    card_omzet_sub: '0 Transaksi Selesai',
    card_omzet_trend: '100% Tunai Kasir Selesai',
    card_bongkar_title: 'PENERIMAAN BARANG (INBOUND)',
    card_bongkar_sub: '0 Drop Inbound Aktif',
    card_bongkar_trend: 'Penerimaan Supplier',
    card_pengiriman_title: 'PENGIRIMAN & ANTREAN',
    card_pengiriman_sub: '0 Antrean Baru · 0 Terkirim',
    card_pengiriman_trend: '0 Unit Dalam Antrean',

    // Settings View
    settings_page_title: 'Pengaturan Aplikasi Standar',
    settings_page_subtitle: 'Konfigurasi profil perusahaan, logo & QRIS merchant, preferensi cetak thermal, tema, dan notifikasi.',
    settings_card_company: 'Profil Perusahaan & Cabang',
    settings_logo_title: 'Logo Perusahaan',
    settings_logo_hint: 'PNG / JPG / WebP (maks 2 MB) • Tampil di sidebar & nota',
    settings_btn_change: 'Ganti',
    settings_btn_remove: 'Hapus',
    settings_company_name: 'Nama PT / Badan Usaha:',
    settings_company_phone: 'Nomor Kontak / WhatsApp:',
    settings_timezone: 'Zona Waktu Operasional:',
    settings_company_address: 'Alamat Lengkap Kantor & Gudang:',
    settings_delivery_zones: 'Zona / Rayon Distribusi (koma):',
    settings_qris_label: 'String QRIS Statis Merchant (EMVCo):',
    settings_qris_upload: 'Upload Gambar QRIS (PNG/JPG)',
    settings_qris_reading: 'Membaca QR...',
    settings_qris_placeholder: 'Tempel raw payload QRIS statis merchant (000201010211...) atau unggah gambar QRIS di atas',
    settings_btn_save_company: 'Simpan Profil',
    settings_card_theme_lang: 'Tema & Bahasa Tampilan',
    settings_theme_mode: 'Mode Tema Tampilan:',
    settings_theme_dark: '🌙 Dark Mode (Cyberpunk B2B)',
    settings_theme_light: '☀️ Light Mode (Clean Corporate)',
    settings_app_language: 'Bahasa Aplikasi (Language):',
    settings_btn_save_theme_lang: 'Simpan Tema & Bahasa',
    settings_card_print: 'Preferensi Cetak Nota & Struk',
    settings_thermal_width: 'Lebar Kertas Thermal:',
    settings_thermal_58: '58 mm (Printer Kasir Portable)',
    settings_thermal_80: '80 mm (Printer Kasir Standar)',
    settings_printer_conn: 'Koneksi Printer:',
    settings_printer_bt: 'Bluetooth Wireless',
    settings_printer_usb: 'USB Direct Cable',
    settings_printer_net: 'Network / Wi-Fi IP',
    settings_auto_print: 'Auto-Print Nota setelah Checkout Kasir:',
    settings_btn_save_print: 'Simpan Preferensi Cetak',
    settings_card_notif: 'Notifikasi & Suara Perangkat',
    settings_wa_notif: 'Notifikasi WhatsApp Otomatis (Tagihan & Nota):',
    settings_scanner_beep: 'Suara Beep Scanner Barcode:',
    settings_btn_save_notif: 'Simpan Notifikasi',
    settings_toast_company_saved: '✓ Profil Perusahaan & Cabang Berhasil Disimpan!',
    settings_toast_prefs_saved: '✓ Preferensi Aplikasi Berhasil Disimpan!',
    settings_toast_logo_saved: '✓ Logo perusahaan berhasil diunggah & diterapkan.',
    settings_toast_logo_removed: 'Logo perusahaan dihapus.',
    settings_toast_qris_ok: '✓ Gambar QRIS berhasil didecode ke string EMVCo!',

    // Bottom Navigation
    bottom_water_fmcg: 'Air & Sembako',
    bottom_ar: 'AR & Tagih',
    bottom_more: 'Lainnya',
    bottom_menu_title: 'Menu DepoHub Pro',
    bottom_menu_sub: 'Navigasi Cepat Seluruh Modul',

    // Nav Aliases
    'nav.cockpit': 'Beranda',
    'nav.order': 'Pelayanan Pesanan',
    'nav.maps': 'Peta & Lokasi Toko',
    'nav.kasir': 'AR & PENAGIHAN',
    'nav.piutang': 'Buku Piutang & Tempo',
    'nav.armada': 'Logistik & Ekspedisi Armada',
    'nav.driver': 'Monitoring Kanvaser & Order Toko',
    'nav.sirkulasi': 'Retur Barang & Aset Logistik',
    'nav.master': 'Katalog SKU & Inventarisasi',
    'nav.whatsapp': 'Pusat Notifikasi & Tagihan',
    'nav.hr': 'Manajemen SDM & Payroll',
    'nav.admin': 'Executive Manager',
    'nav.super_admin': 'Super Admin',
  },

  en: {
    // Brand
    brand_sub: 'DISTRIBUTOR & FLEET MANAGEMENT',

    // Sidebar Menus
    menu_dashboard: 'Dashboard',
    menu_order: 'Order Fulfillment',
    menu_order_badge: '1 New',
    menu_maps: 'Store Maps & GPS',
    menu_maps_badge: 'Live Radar',
    menu_kasir: 'AR & Billing',
    menu_piutang: 'Accounts Receivable',
    menu_piutang_badge: '1 Due',
    menu_armada: 'Logistics & Fleet Dispatch',
    menu_armada_badge: '0 En Route',
    menu_driver_mobile: 'Canvasser & Store Orders',
    menu_driver_badge: 'NexaField',
    menu_sirkulasi: 'Returns & Asset Logistics',
    menu_master: 'SKU Catalog & Inventory',
    menu_whatsapp: 'Notification & Billing Center',
    menu_hr: 'HR & Payroll Management',
    menu_hr_badge: '12 Staff',
    menu_admin: 'Executive Manager',
    menu_super_admin: 'Super Admin',
    menu_water_fmcg: 'B2B Distribution Center (Multi-Drop Hub)',

    // Menu Categories & Taglines
    cat_operational: 'OPERATIONS',
    cat_finance: 'FINANCE & AUDIT',
    tagline_water_fmcg: 'B2B Distribution Operations',
    tagline_sirkulasi: 'Returns & Asset Logistics',
    tagline_armada: 'Logistics & Fleet Dispatch',
    tagline_piutang: 'Accounts Receivable',

    // Header Module Titles & Subtitles
    cockpit_title: 'Operations & Distribution Center',
    cockpit_desc: 'Real-time Telemetry for 19L Gallons, Circulation & Case Sales',
    order_title: 'Order Fulfillment & Delivery Notes',
    order_desc: 'Customer Orders, Grocery Stores, and Water Hub Dispatch',
    maps_title: 'Store Maps & Customer Locations',
    maps_desc: 'Store Distribution, Live Order Status & Driver Navigation',
    master_title: 'SKU Catalog & Inventory',
    master_desc: 'Catalog of 19L Gallons, 600ml Bottles, 220ml Cups, and Viar Trikes',
    armada_title: 'Logistics & Fleet Dispatch',
    armada_desc: 'Monitoring Canter Trucks, Carry Pickups, Viar Trikes & Delivery Routes',
    sirkulasi_title: 'Returns & Asset Logistics',
    sirkulasi_desc: 'Audit of 19L Gallons, Bottle Crates, Gas Cylinders, and Warehouse Pallets',
    kasir_title: 'B2B Billing & Receivables (AR & Settlement)',
    kasir_desc: 'B2B Invoice Billing, Settlement Reconciliation & AR Collection',
    finance_title: 'Finance & Accounting',
    finance_desc: 'Treasury, General Ledger & COA, Payables (AP) & Receivables (AR), Reports & Period Closing',
    piutang_title: 'Accounts Receivable',
    piutang_desc: 'Store Ledger, Credit Limits & Due Date Monitoring',
    whatsapp_title: 'Notification & Billing Center',
    whatsapp_desc: 'Due Payment Templates & Automated Delivery Confirmations',
    hr_title: 'HR & Payroll Management',
    hr_desc: 'Depot Staff Attendance, Drivers & 25% Sales - 75% Courier Split',
    admin_title: 'Executive Manager (Control Center)',
    admin_desc: 'Business Profile, Pricing Policy, Customer Limit Authorization & Factory PO',
    super_admin_title: 'Super Admin • Root Authority',
    super_admin_desc: 'Official Depot Profile, Bank/QRIS Accounts, Brand Logo & Master PIN Management',
    driver_title: 'Canvasser & Store Orders',
    driver_desc: 'Multi-Drop Navigation, Managed Stores, Visit Logs & Distribution KPIs',
    water_fmcg_title: 'B2B Distribution Center (Multi-Drop Hub)',
    water_fmcg_desc: 'B2B Distribution Hub, Gallon Physical Conservation & Receivables Aging',
    settings_title: 'Application Settings',
    settings_desc: 'Configure company profile, brand logo & merchant QRIS, thermal print, theme, and notifications.',
    app_management: 'OmniFlow Hub',
    app_desc: 'DISTRIBUTION & FLEET LOGISTICS • by JacS Enterprise',

    // Sidebar Clusters & Items
    cluster_eksekutif: 'EXECUTIVE',
    cluster_penjualan: 'B2B SALES',
    cluster_logistik: 'LOGISTICS & WAREHOUSE',
    cluster_keuangan: 'FINANCE & HR',
    nav_dashboard: 'Dashboard',
    nav_manager: 'Manager',
    nav_sales_order: 'Sales Orders',
    nav_sales_kanvas: 'Sales & Canvas',
    nav_kepala_gudang: 'Warehouse Head',
    nav_master_sku: 'Master SKU, Batch & Pricing',
    nav_finance: 'Finance & Accounting',
    nav_ar_penagihan: 'AR & Billing',
    nav_hrd: 'HR & Payroll',
    nav_pengaturan: 'Settings',
    sidebar_select_role: 'Select Active Role (RBAC)',
    sidebar_active_badge: 'ACTIVE',
    sidebar_pin_badge: 'PIN',
    sidebar_superadmin: 'Superadmin',
    sidebar_root_access: 'Full Access / Root',
    sidebar_status_active: '● ACTIVE',
    sidebar_collapse_title: 'Collapse Sidebar to Rail Mode',
    sidebar_expand_title: 'Expand Navigation Sidebar',
    sidebar_role_manager: 'Manager / Owner (Full Access)',
    sidebar_role_kanvaser: 'Sales & Canvasser',
    sidebar_role_gudang: 'Warehouse Head',
    sidebar_role_finance: 'Finance & AR',
    sidebar_role_hrd: 'HR Staff',
    sidebar_role_cashier: 'Sales Admin (Dashboard & AR)',
    sidebar_superadmin_tooltip: 'Open Super Admin Center (Full Access / Root)',
    sidebar_denied_prefix: 'Access denied: Your role',
    sidebar_denied_mid: 'does not have permission to open menu',
    sidebar_denied_suffix: 'Contact Manager for authorization.',

    // Header Controls & Feature Badges
    header_ops_subtitle: 'Operations & Distribution Center',
    header_sim_mode: 'MODE: SIMULATION / DUMMY',
    header_sim_tooltip: 'Application is running in Simulation / Dummy Data mode. Switch to Clean Real Mode in Super Admin before handover.',
    header_toggle_light: 'Switch to Light Mode',
    header_toggle_dark: 'Switch to Dark Mode',
    header_lang_tooltip: 'Switch Language / Ganti Bahasa',
    header_clock_tooltip: 'Makassar Depot Time (WITA)',
    feature_dashboard: 'Distribution Hub',
    feature_admin_dokumen: 'Executive Manager',
    feature_order: 'Order Fulfillment',
    feature_maps: 'Store Maps',
    feature_driver_mobile: 'Canvasser & Store Orders',
    feature_kepala_gudang: 'Warehouse Head',
    feature_master_data: 'SKU Catalog & Inventory',
    feature_finance: 'Finance & Accounting',
    feature_kasir_ar: 'B2B Billing & AR',
    feature_kasir_pos: 'Sales Order & POS Hub B2B PRO',
    feature_hr: 'HR & Payroll Management',
    feature_settings: 'Application Settings',
    feature_super_admin: 'Super Admin Root',
    mode_driver: 'Driver Mode',
    mode_depo: 'Depo Mode',
    kode_gas: 'GAS Scripts',
    search_placeholder: 'Search orders, gallons, stores, invoices...',
    theme_light: 'Light',
    theme_dark: 'Dark',
    depo_badge: 'Depot #01',
    live_monitoring: 'LIVE OPERATIONS MONITORING',
    lang_toggle_title: 'Switch to Bahasa Indonesia',
    depo_buka: 'OPERATIONAL',
    depo_hours: '07:00 - 17:00 WITA',
    buffer_aman: 'Safety Buffer',
    stok_aktual: 'Current Stock',
    batas_buffer_min: 'Minimum Safety Buffer',
    keluar_hari_ini: 'Dispatched Today',

    // EOD / Settlement
    eod_settlement: 'EOD Settlement (17:00 WITA)',
    telemetry_tabung: 'Cylinder Asset Telemetry',
    telemetry_tabung_sub: 'Asset ownership audit status and turnover monitoring',
    cockpit_banner_hint: 'Click any of the 6 metric cards above to view interactive SVG charts',

    // Metric Cards
    card_selected: '● SELECTED',
    card_galon_title: 'Container & Asset Circulation',
    card_galon_sub: '820 Filled · 240 Empty Ready',
    card_galon_trend: 'Total Assets 1,105',
    card_dus_title: 'Packaged Case Stock',
    card_dus_sub: '890 Bottle Cases · 530 Cup Cases',
    card_dus_trend: '+8.5% Safety Buffer',
    card_karyawan_title: 'Staff & Fleet Activity',
    card_karyawan_sub: '1 Driver Active · 5 Standby Depot',
    card_karyawan_trend: '1 Active Fleet Duty',
    card_omzet_title: "Today's Cashier Revenue",
    card_omzet_sub: '1 Settled Transaction (Depot Cashier)',
    card_omzet_trend: '100% Direct Cash Settled',
    card_bongkar_title: 'Inbound Factory Unloading',
    card_bongkar_sub: '1 Factory Drop',
    card_bongkar_trend: 'Latest Drop Today',
    card_pengiriman_title: 'Dispatch & Outbound Queue',
    card_pengiriman_sub: '1 New Order · 0 Delivered',
    card_pengiriman_trend: '15 Gallons In Queue',

    // Settings View
    settings_page_title: 'Application Settings',
    settings_page_subtitle: 'Configure company profile, brand logo & merchant QRIS, thermal print, theme, and notifications.',
    settings_card_company: 'Company & Branch Profile',
    settings_logo_title: 'Company Logo',
    settings_logo_hint: 'PNG / JPG / WebP (max 2 MB) • Shown in sidebar & receipts',
    settings_btn_change: 'Change',
    settings_btn_remove: 'Remove',
    settings_company_name: 'Company / Business Name:',
    settings_company_phone: 'Contact / WhatsApp Number:',
    settings_timezone: 'Operational Timezone:',
    settings_company_address: 'Office & Warehouse Address:',
    settings_delivery_zones: 'Distribution Zones (comma-separated):',
    settings_qris_label: 'Static Merchant QRIS String (EMVCo):',
    settings_qris_upload: 'Upload QRIS Image (PNG/JPG)',
    settings_qris_reading: 'Reading QR...',
    settings_qris_placeholder: 'Paste raw merchant static QRIS payload (000201010211...) or upload QRIS image above',
    settings_btn_save_company: 'Save Profile',
    settings_card_theme_lang: 'Display Theme & Language',
    settings_theme_mode: 'Display Theme Mode:',
    settings_theme_dark: '🌙 Dark Mode (Cyberpunk B2B)',
    settings_theme_light: '☀️ Light Mode (Clean Corporate)',
    settings_app_language: 'Application Language:',
    settings_btn_save_theme_lang: 'Save Theme & Language',
    settings_card_print: 'Receipt & Invoice Print Preferences',
    settings_thermal_width: 'Thermal Paper Width:',
    settings_thermal_58: '58 mm (Portable Receipt Printer)',
    settings_thermal_80: '80 mm (Standard POS Printer)',
    settings_printer_conn: 'Printer Connection:',
    settings_printer_bt: 'Bluetooth Wireless',
    settings_printer_usb: 'USB Direct Cable',
    settings_printer_net: 'Network / Wi-Fi IP',
    settings_auto_print: 'Auto-Print Receipt after Cashier Checkout:',
    settings_btn_save_print: 'Save Print Preferences',
    settings_card_notif: 'Notifications & Device Audio',
    settings_wa_notif: 'Automated WhatsApp Notifications (Billing & Receipts):',
    settings_scanner_beep: 'Barcode Scanner Beep Sound:',
    settings_btn_save_notif: 'Save Notifications',
    settings_toast_company_saved: '✓ Company & Branch Profile Saved!',
    settings_toast_prefs_saved: '✓ Application Preferences Saved!',
    settings_toast_logo_saved: '✓ Company logo uploaded & applied.',
    settings_toast_logo_removed: 'Company logo removed.',
    settings_toast_qris_ok: '✓ QRIS image decoded to EMVCo string!',

    // Bottom Navigation
    bottom_water_fmcg: 'Water & FMCG',
    bottom_ar: 'AR & Billing',
    bottom_more: 'More',
    bottom_menu_title: 'DepoHub Pro Menu',
    bottom_menu_sub: 'Quick Module Navigation',

    // Nav Aliases
    'nav.cockpit': 'Dashboard',
    'nav.order': 'Order Fulfillment',
    'nav.maps': 'Store Maps & GPS',
    'nav.kasir': 'AR & Billing',
    'nav.piutang': 'Accounts Receivable',
    'nav.armada': 'Fleet Logistics',
    'nav.driver': 'Sales & Distribution',
    'nav.sirkulasi': 'Container & Asset Circulation',
    'nav.master': 'Master Product Data',
    'nav.whatsapp': 'WhatsApp Integration',
    'nav.hr': 'HR & Driver Commissions',
    'nav.admin': 'Executive Manager',
    'nav.super_admin': 'Super Admin',
  },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (key: string, defaultText?: string) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'id',
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key: string, defaultText?: string) => defaultText || key,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const savedPrimary = localStorage.getItem('jacs_language');
      if (savedPrimary === 'id' || savedPrimary === 'en') {
        return savedPrimary;
      }
      const savedLegacy = localStorage.getItem('jacs_lang');
      if (savedLegacy === 'id' || savedLegacy === 'en') {
        return savedLegacy;
      }
    } catch {
      // ignore
    }
    return 'id'; // Default Bahasa Indonesia
  });

  useEffect(() => {
    try {
      document.documentElement.lang = language;
      localStorage.setItem('jacs_language', language);
      localStorage.setItem('jacs_lang', language);
    } catch {
      // ignore
    }
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      document.documentElement.lang = lang;
      localStorage.setItem('jacs_language', lang);
      localStorage.setItem('jacs_lang', lang);
    } catch {
      // ignore
    }
  };

  const toggleLanguage = () => {
    setLanguage(language === 'id' ? 'en' : 'id');
  };

  const t = (key: string, defaultText?: string): string => {
    const dict = DICTIONARY[language];
    if (dict && dict[key] !== undefined) {
      return dict[key];
    }
    return defaultText || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);

import React, { useMemo } from 'react';
import {
  OrderItem,
  GallonStock,
  ProductMasterItem,
  ReceivableItem,
  KasirTransaction,
  ActiveMenu,
} from '../../types';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { isDriverRole } from '../../utils/hrdDrivers';
import {
  TrendingUp,
  ShoppingBag,
  Users,
  Warehouse,
  Receipt,
  Truck,
  Layers,
  Clock,
  BarChart3,
  ChevronRight,
} from 'lucide-react';

export interface ExecutiveDashboardViewProps {
  orders?: OrderItem[];
  gallonCirculation?: GallonStock[];
  products?: ProductMasterItem[];
  kasirTransactions?: KasirTransaction[];
  receivables?: ReceivableItem[];
  onNavigateTab?: (menu: ActiveMenu) => void;
  onOpenOrderModal?: () => void;
  onOpenSettlement?: () => void;
}

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = ({
  orders: propOrders,
  gallonCirculation: propGallonCirculation,
  products: propProducts,
  kasirTransactions: propKasirTransactions,
  receivables: propReceivables,
  onNavigateTab,
  onOpenOrderModal,
  onOpenSettlement,
}) => {
  const { state } = useOmniFlow();
  const orders = propOrders !== undefined ? propOrders : state.deliveryNotes;
  const gallonCirculation = propGallonCirculation !== undefined ? propGallonCirculation : state.gallonCirculation;
  const kasirTransactions = propKasirTransactions !== undefined ? propKasirTransactions : state.invoices;
  const receivables = propReceivables !== undefined ? propReceivables : state.piutang;
  const allProducts = propProducts !== undefined ? propProducts : state.products;

  // =========================================================================
  // 1. REAL-TIME DATA COMPUTATION FOR METRICS (100% FROM OMNIFLOW CONTEXT)
  // =========================================================================

  // A. Kasir & Omzet Data (Total Omzet Penjualan + Rincian Tunai / Non-Tunai / Tempo)
  const totalOmzetKasir = useMemo(() => {
    return kasirTransactions.reduce((sum, tx) => sum + (tx.totalAmount || 0), 0);
  }, [kasirTransactions]);

  const settledKasirTxs = useMemo(() => {
    return kasirTransactions.filter(
      (tx) =>
        !/tempo|hutang/i.test(tx.paymentMethod || '') &&
        tx.paymentStatus !== 'Tempo / Hutang'
    );
  }, [kasirTransactions]);

  const settledOmzetKasir = useMemo(() => {
    return settledKasirTxs.reduce((sum, tx) => sum + (tx.totalAmount || 0), 0);
  }, [settledKasirTxs]);

  const totalKasirFakturCount = kasirTransactions.length;

  const cashAmount = useMemo(() => {
    return settledKasirTxs
      .filter((tx) => /tunai/i.test(tx.paymentMethod || ''))
      .reduce((sum, tx) => sum + (tx.totalAmount || 0), 0);
  }, [settledKasirTxs]);

  const nonCashLunasAmount = Math.max(0, settledOmzetKasir - cashAmount);
  const tempoOmzetAmount = Math.max(0, totalOmzetKasir - settledOmzetKasir);

  const cashRatio = totalOmzetKasir > 0 ? Math.min(100, Math.round((cashAmount / totalOmzetKasir) * 100)) : 0;
  const nonCashRatio = totalOmzetKasir > 0 ? Math.min(100, Math.round((nonCashLunasAmount / totalOmzetKasir) * 100)) : 0;
  const lunasRatio = totalOmzetKasir > 0 ? Math.min(100, Math.round((settledOmzetKasir / totalOmzetKasir) * 100)) : 0;
  const tempoRatio = totalOmzetKasir > 0 ? Math.max(0, 100 - lunasRatio) : 0;

  // B. Margin & Manager Metrics (Dihitung dinamis dari item faktur / HPP master produk)
  const targetOmzetB2B = 60000000;
  const omzetProgressPct = totalOmzetKasir > 0 ? Math.min(100, Math.round((totalOmzetKasir / targetOmzetB2B) * 100)) : 0;
  const targetMarginPct = 22.0;

  const currentMarginPct = useMemo(() => {
    let totalRev = 0;
    let totalCost = 0;

    kasirTransactions.forEach((tx) => {
      if (tx.cartItems && tx.cartItems.length > 0) {
        tx.cartItems.forEach((ci) => {
          const prod = allProducts.find(
            (p) => p.id === ci.productId || p.name.toLowerCase() === ci.name.toLowerCase()
          );
          const rev = ci.subtotal || ci.qty * ci.unitPrice;
          const unitHpp = prod?.hpp || 0;
          totalRev += rev;
          totalCost += unitHpp * ci.qty;
        });
      }
    });

    if (totalRev > 0 && totalCost > 0) {
      return Number((((totalRev - totalCost) / totalRev) * 100).toFixed(1));
    }

    // Fallback to weighted catalog average margin from Master Products
    let catalogSell = 0;
    let catalogHpp = 0;
    allProducts.forEach((p) => {
      const sell = p.priceToko || p.price_distributor || p.priceRetail || 0;
      const hpp = p.hpp || 0;
      if (sell > 0 && hpp > 0) {
        const weight = Math.max(1, p.stock || 1);
        catalogSell += sell * weight;
        catalogHpp += hpp * weight;
      }
    });

    if (catalogSell > 0) {
      return Number((((catalogSell - catalogHpp) / catalogSell) * 100).toFixed(1));
    }
    return 0;
  }, [kasirTransactions, allProducts]);

  // C. Toko & Orders Metrics (Kepala Toko)
  const totalStoreOrders = orders.length;
  const deliveredStoreOrders = orders.filter(
    (o) => o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI'
  ).length;
  const pendingOrInRouteOrders = Math.max(0, totalStoreOrders - deliveredStoreOrders);
  const orderFulfillmentPct =
    totalStoreOrders > 0
      ? Math.min(100, Math.round((deliveredStoreOrders / totalStoreOrders) * 100))
      : 0;

  // D. HRD & Ritase Metrics (Supir & Karyawan On-Duty)
  const totalEmployees = state.employees.length;
  const activeDutyCount = state.employees.filter((e) => e.attendanceStatus === 'Hadir').length;
  const activeDriversCount = state.employees.filter(
    (e) => e.attendanceStatus === 'Hadir' && isDriverRole(e.role)
  ).length;
  const totalDriversCount = state.employees.filter((e) => isDriverRole(e.role)).length;
  const dutyRatioPct =
    totalEmployees > 0 ? Math.min(100, Math.round((activeDutyCount / totalEmployees) * 100)) : 0;
  const totalRitaseCommission = useMemo(() => {
    return state.employees.reduce((sum, e) => sum + (e.dailyCommission || 0), 0);
  }, [state.employees]);

  // E. Gudang & Kapasitas Metrics (Kepala Gudang)
  const totalPhysicalUnits = useMemo(() => {
    if (allProducts.length > 0) {
      return allProducts.reduce(
        (sum, p) => sum + Math.max(0, p.stock_warehouse ?? p.stock ?? 0),
        0
      );
    }
    return gallonCirculation.reduce((sum, g) => sum + g.filled + g.empty, 0);
  }, [allProducts, gallonCirculation]);

  const warehouseMaxCapacity = useMemo(() => {
    if (allProducts.length > 0) {
      return allProducts.reduce(
        (sum, p) => sum + Math.max(1, p.maxCapacity ?? (p.minStock ? p.minStock * 4 : 500)),
        0
      );
    }
    return Math.max(totalPhysicalUnits, gallonCirculation.length * 500);
  }, [allProducts, gallonCirculation, totalPhysicalUnits]);

  const warehouseUtilPct =
    warehouseMaxCapacity > 0
      ? Math.min(100, Math.round((totalPhysicalUnits / warehouseMaxCapacity) * 100))
      : 0;

  // Koli Muatan Armada yang sedang jalan
  const activeArmadaCount = state.armada.filter(
    (a) => a.status === 'Sedang Jalan' || a.status === 'Dalam Pengantaran'
  ).length;
  const totalKoliLoaded = state.armada.reduce(
    (sum, a) => sum + (a.currentLoadKoli ?? a.currentLoad ?? 0),
    0
  );
  const totalArmadaCapacity = state.armada.reduce(
    (sum, a) => sum + (a.capacityKoli ?? a.capacityGalon ?? 0),
    0
  );
  const fleetLoadCapPct =
    totalArmadaCapacity > 0
      ? Math.min(100, Math.round((totalKoliLoaded / totalArmadaCapacity) * 100))
      : 0;

  // F. Piutang Aktif (Belum Lunas)
  const activeReceivables = useMemo(() => {
    return receivables.filter((r) => r.status !== 'LUNAS' && (r.amount || 0) > 0);
  }, [receivables]);

  const totalPiutangAmount = useMemo(() => {
    return activeReceivables.reduce((sum, r) => sum + (r.amount || 0), 0);
  }, [activeReceivables]);

  // G. Stock Telemetry / Buffer Alerts
  const lowStockItems = useMemo(() => {
    return allProducts.filter((p) => {
      const stock = p.availableStock !== undefined ? p.availableStock : (p.stock_warehouse ?? p.stock ?? 0);
      const minStock = p.minStock !== undefined ? p.minStock : (p.min_stock_alert || 50);
      return stock <= minStock;
    });
  }, [allProducts]);

  // =========================================================================
  // 2. RUNNING TEXT MARQUEE ITEMS
  // =========================================================================
  const marqueeItems = useMemo(() => {
    return [
      {
        id: 'kasir',
        tag: '💰 ARUS KASIR & FAKTUR',
        text: `Omzet Terbukukan: Rp ${totalOmzetKasir.toLocaleString('id-ID')} (${totalKasirFakturCount} Faktur Terbit) • Lunas ${lunasRatio}% / Tempo ${tempoRatio}% (Rp ${tempoOmzetAmount.toLocaleString('id-ID')})`,
        color: 'text-amber-400',
        badgeBg: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
      },
      {
        id: 'armada',
        tag: '🚚 ARMADA & SUPIR HADIR',
        text: `${activeArmadaCount} Armada Aktif Mengangkut ${totalKoliLoaded} Koli • Supir On-Duty HRD: ${activeDriversCount}/${totalDriversCount} (${fleetLoadCapPct}% Kapasitas Angkut)`,
        color: 'text-emerald-400',
        badgeBg: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
      },
      {
        id: 'buffer',
        tag: lowStockItems.length > 0 ? '⚠️ PERINGATAN BUFFER STOK' : '🛡️ TELEMETRI BUFFER OPTIMAL',
        text: lowStockItems.length > 0
          ? `${lowStockItems.length} SKU mendekati batas buffer minimum: ${lowStockItems.slice(0, 3).map((p) => p.name).join(', ')} • Segera buat PO Restock Pabrik!`
          : '100% Buffer Stok Utama Aman di atas batas toleransi depo (Zero Out-of-Stock). Distribusi siap 100%.',
        color: lowStockItems.length > 0 ? 'text-rose-400' : 'text-emerald-400',
        badgeBg: lowStockItems.length > 0 ? 'bg-rose-500/20 border-rose-500/40 text-rose-300' : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
      },
      {
        id: 'order',
        tag: '📦 PESANAN TOKO & PIUTANG',
        text: `${totalStoreOrders} Pesanan Toko (${deliveredStoreOrders} Terkirim, ${orderFulfillmentPct}%) • Piutang Aktif: Rp ${totalPiutangAmount.toLocaleString('id-ID')} (${activeReceivables.length} Faktur)`,
        color: 'text-cyan-400',
        badgeBg: 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300',
      },
    ];
  }, [
    totalOmzetKasir,
    totalKasirFakturCount,
    lunasRatio,
    tempoRatio,
    tempoOmzetAmount,
    activeArmadaCount,
    totalKoliLoaded,
    activeDriversCount,
    totalDriversCount,
    fleetLoadCapPct,
    lowStockItems,
    totalStoreOrders,
    deliveredStoreOrders,
    orderFulfillmentPct,
    totalPiutangAmount,
    activeReceivables.length,
  ]);

  return (
    <div className="w-full space-y-6 pb-12 animate-fadeIn text-slate-100">
      {/* ===================================================================== */}
      {/* 1. RUNNING TEXT MARQUEE (HEADER ATAS) */}
      {/* ===================================================================== */}
      <div className="w-full relative overflow-hidden rounded-2xl bg-slate-900/90 border border-slate-700/80 shadow-[0_0_25px_rgba(15,23,42,0.9)] backdrop-blur-xl p-2.5 sm:p-3 flex items-center gap-3">
        {/* Static Left Indicator */}
        <div className="flex items-center gap-2 shrink-0 px-2.5 py-1 rounded-xl bg-cyan-950/80 [body.light-theme_&]:bg-cyan-50 border border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.3)]">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500"></span>
          </span>
          <span className="text-[10px] sm:text-xs font-mono font-extrabold tracking-wider text-cyan-300 [body.light-theme_&]:text-cyan-950 uppercase">
            LIVE HUB RADAR
          </span>
        </div>

        {/* Dynamic Running Marquee Track with CSS loop */}
        <div className="flex-1 overflow-hidden relative group">
          <div className="flex items-center gap-8 whitespace-nowrap animate-marquee group-hover:[animation-play-state:paused]">
            {marqueeItems.concat(marqueeItems).map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5 shrink-0 text-xs font-sans">
                <span
                  className={`text-[9.5px] font-mono font-extrabold uppercase px-2 py-0.5 rounded-md border ${item.badgeBg}`}
                >
                  {item.tag}
                </span>
                <span className={`font-medium ${item.color}`}>{item.text}</span>
                <span className="text-slate-600 font-bold mx-1">•</span>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Action Hint */}
        <div className="hidden lg:flex items-center gap-1.5 text-[10px] font-mono text-slate-400 shrink-0 px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/60">
          <Clock className="w-3 h-3 text-cyan-400" />
          <span>Real-time Sync</span>
        </div>
      </div>

      {/* Header Title Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-6 rounded-full bg-gradient-to-b from-amber-400 via-cyan-400 to-purple-500 shadow-[0_0_12px_rgba(6,182,212,0.6)]" />
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide">
              Executive Dashboard Hub B2B
            </h1>
            <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-400/30">
              5-Role Telemetry
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 pl-4.5">
            Komando terpadu multi-peran distribusi: Manager, Kepala Toko, HRD, Kepala Gudang, dan Kasir B2B.
          </p>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {onOpenOrderModal && (
            <button
              onClick={onOpenOrderModal}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-300 text-xs font-bold transition flex items-center gap-1.5 shadow-[0_0_12px_rgba(6,182,212,0.3)]"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Input Order Toko</span>
            </button>
          )}
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('kasir')}
              className="px-3.5 py-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/50 text-purple-300 text-xs font-bold transition flex items-center gap-1.5 shadow-[0_0_12px_rgba(139,92,246,0.3)]"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Buka Kasir Hub</span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. 5 BAR METRIK MODERN DENGAN EFEK NEON MENYALA BERBEDA TIAP FITUR */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* ----------------------------------------------------------------- */}
        {/* BAR 1: MANAGER (GLOW NEON EMAS / AMBER #f59e0b) */}
        {/* ----------------------------------------------------------------- */}
        <div
          onClick={() => onNavigateTab && onNavigateTab('admin-dokumen')}
          className="group relative rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-amber-500/40 hover:border-amber-400 p-4 transition-all duration-300 cursor-pointer shadow-[0_0_20px_rgba(245,158,11,0.18)] hover:shadow-[0_0_30px_rgba(245,158,11,0.35)] flex flex-col justify-between"
          style={{
            backgroundImage:
              'radial-gradient(circle at 100% 0%, rgba(245, 158, 11, 0.12) 0%, transparent 60%)',
          }}
        >
          {/* Top Label & Icon */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                [MANAGER]
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-400 flex items-center justify-center shadow-[0_0_10px_rgba(245,158,11,0.5)] group-hover:scale-110 transition-transform">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>

            <h3 className="text-xs font-bold text-slate-300">Total Omzet Penjualan B2B</h3>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-lg sm:text-xl font-black text-white tracking-tight drop-shadow-[0_0_8px_rgba(245,158,11,0.6)]">
                Rp {totalOmzetKasir.toLocaleString('id-ID')}
              </span>
            </div>

            <p className="text-[11px] text-amber-300/90 font-medium mt-1 flex items-center gap-1">
              <span>Target Margin:</span>
              <span className="font-bold font-mono text-amber-200">
                {currentMarginPct}% ({currentMarginPct >= targetMarginPct ? '+' : ''}{(currentMarginPct - targetMarginPct).toFixed(1)}%)
              </span>
            </p>
          </div>

          {/* Progress Bar Neon Emas Menyala */}
          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
              <span>Capaian Margin</span>
              <span className="text-amber-400 font-bold">{omzetProgressPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden relative border border-amber-950">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-300 shadow-[0_0_12px_#f59e0b] transition-all duration-700"
                style={{ width: `${omzetProgressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] text-slate-400 mt-2">
              <span>Ringkasan Laba Rugi</span>
              <ChevronRight className="w-3 h-3 text-amber-400 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 2: KEPALA TOKO (GLOW NEON CYAN / BIRU MUDA #06b6d4) */}
        {/* ----------------------------------------------------------------- */}
        <div
          onClick={() => onNavigateTab && onNavigateTab('kepala-toko')}
          className="group relative rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-cyan-500/40 hover:border-cyan-400 p-4 transition-all duration-300 cursor-pointer shadow-[0_0_20px_rgba(6,182,212,0.18)] hover:shadow-[0_0_30px_rgba(6,182,212,0.35)] flex flex-col justify-between"
          style={{
            backgroundImage:
              'radial-gradient(circle at 100% 0%, rgba(6, 182, 212, 0.12) 0%, transparent 60%)',
          }}
        >
          {/* Top Label & Icon */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/30">
                [KEPALA TOKO]
              </span>
              <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-500/50 text-cyan-400 flex items-center justify-center shadow-[0_0_10px_rgba(6,182,212,0.5)] group-hover:scale-110 transition-transform">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>

            <h3 className="text-xs font-bold text-slate-300">Pesanan Toko Grosir Masuk</h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-white tracking-tight drop-shadow-[0_0_8px_rgba(6,182,212,0.6)]">
                {totalStoreOrders} Order
              </span>
              <span className="text-[11px] text-cyan-300 font-mono font-bold">
                ({deliveredStoreOrders} Selesai)
              </span>
            </div>

            <p className="text-[11px] text-cyan-300/90 font-medium mt-1 flex items-center gap-1">
              <span>Status Rute:</span>
              <span className="font-bold text-cyan-200">{pendingOrInRouteOrders} Dalam Pengiriman</span>
            </p>
          </div>

          {/* Progress Bar Neon Cyan Menyala */}
          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
              <span>Fulfillment Rate</span>
              <span className="text-cyan-400 font-bold">{orderFulfillmentPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden relative border border-cyan-950">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 via-cyan-400 to-sky-300 shadow-[0_0_12px_#06b6d4] transition-all duration-700"
                style={{ width: `${orderFulfillmentPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] text-slate-400 mt-2">
              <span>Modul Kepala Toko</span>
              <ChevronRight className="w-3 h-3 text-cyan-400 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 3: HRD (GLOW NEON ROSE / PINK #f43f5e) */}
        {/* ----------------------------------------------------------------- */}
        <div
          onClick={() => onNavigateTab && onNavigateTab('hr')}
          className="group relative rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-rose-500/40 hover:border-rose-400 p-4 transition-all duration-300 cursor-pointer shadow-[0_0_20px_rgba(244,63,94,0.18)] hover:shadow-[0_0_30px_rgba(244,63,94,0.35)] flex flex-col justify-between"
          style={{
            backgroundImage:
              'radial-gradient(circle at 100% 0%, rgba(244, 63, 94, 0.12) 0%, transparent 60%)',
          }}
        >
          {/* Top Label & Icon */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/30">
                [HRD]
              </span>
              <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-500/50 text-rose-400 flex items-center justify-center shadow-[0_0_10px_rgba(244,63,94,0.5)] group-hover:scale-110 transition-transform">
                <Users className="w-4 h-4" />
              </div>
            </div>

            <h3 className="text-xs font-bold text-slate-300">Supir & Karyawan On-Duty</h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-white tracking-tight drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]">
                {activeDriversCount} Supir
              </span>
              <span className="text-[11px] text-rose-300 font-mono font-bold">
                ({activeDutyCount}/{totalEmployees} Staf Hadir)
              </span>
            </div>

            <p className="text-[11px] text-rose-300/90 font-medium mt-1 flex items-center gap-1">
              <span>Komisi Ritase:</span>
              <span className="font-bold font-mono text-rose-200">
                Rp {totalRitaseCommission.toLocaleString('id-ID')}
              </span>
            </p>
          </div>

          {/* Progress Bar Neon Rose Menyala */}
          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
              <span>Kehadiran Shift</span>
              <span className="text-rose-400 font-bold">{dutyRatioPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden relative border border-rose-950">
              <div
                className="h-full rounded-full bg-gradient-to-r from-red-600 via-rose-500 to-pink-300 shadow-[0_0_12px_#f43f5e] transition-all duration-700"
                style={{ width: `${dutyRatioPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] text-slate-400 mt-2">
              <span>Gaji & Komisi Ritase</span>
              <ChevronRight className="w-3 h-3 text-rose-400 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 4: KEPALA GUDANG (GLOW NEON HIJAU EMERALD #10b981) */}
        {/* ----------------------------------------------------------------- */}
        <div
          onClick={() => onNavigateTab && onNavigateTab('kepala-gudang')}
          className="group relative rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-emerald-500/40 hover:border-emerald-400 p-4 transition-all duration-300 cursor-pointer shadow-[0_0_20px_rgba(16,185,129,0.18)] hover:shadow-[0_0_30px_rgba(16,185,129,0.35)] flex flex-col justify-between"
          style={{
            backgroundImage:
              'radial-gradient(circle at 100% 0%, rgba(16, 185, 129, 0.12) 0%, transparent 60%)',
          }}
        >
          {/* Top Label & Icon */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                [KEPALA GUDANG]
              </span>
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-400 flex items-center justify-center shadow-[0_0_10px_rgba(16,185,129,0.5)] group-hover:scale-110 transition-transform">
                <Warehouse className="w-4 h-4" />
              </div>
            </div>

            <h3 className="text-xs font-bold text-slate-300">Utilisasi Kapasitas Gudang</h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-white tracking-tight drop-shadow-[0_0_8px_rgba(16,185,129,0.6)]">
                {warehouseUtilPct}%
              </span>
              <span className="text-[11px] text-emerald-300 font-mono font-bold">
                ({totalPhysicalUnits.toLocaleString('id-ID')} / {warehouseMaxCapacity})
              </span>
            </div>

            <p className="text-[11px] text-emerald-300/90 font-medium mt-1 flex items-center gap-1">
              <span>Muatan Armada:</span>
              <span className="font-bold text-emerald-200">{totalKoliLoaded} Koli ({fleetLoadCapPct}%)</span>
            </p>
          </div>

          {/* Progress Bar Neon Emerald Menyala */}
          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
              <span>Kapasitas Buffer Hub</span>
              <span className="text-emerald-400 font-bold">{warehouseUtilPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden relative border border-emerald-950">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-green-300 shadow-[0_0_12px_#10b981] transition-all duration-700"
                style={{ width: `${warehouseUtilPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] text-slate-400 mt-2">
              <span>Modul Kepala Gudang</span>
              <ChevronRight className="w-3 h-3 text-emerald-400 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 5: KASIR (GLOW NEON UNGU / VIOLET #8b5cf6) */}
        {/* ----------------------------------------------------------------- */}
        <div
          onClick={() => onNavigateTab && onNavigateTab('kasir')}
          className="group relative rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-purple-500/40 hover:border-purple-400 p-4 transition-all duration-300 cursor-pointer shadow-[0_0_20px_rgba(139,92,246,0.18)] hover:shadow-[0_0_30px_rgba(139,92,246,0.35)] flex flex-col justify-between"
          style={{
            backgroundImage:
              'radial-gradient(circle at 100% 0%, rgba(139, 92, 246, 0.12) 0%, transparent 60%)',
          }}
        >
          {/* Top Label & Icon */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/30">
                [KASIR]
              </span>
              <div className="w-8 h-8 rounded-xl bg-purple-500/20 border border-purple-500/50 text-purple-400 flex items-center justify-center shadow-[0_0_10px_rgba(139,92,246,0.5)] group-hover:scale-110 transition-transform">
                <Receipt className="w-4 h-4" />
              </div>
            </div>

            <h3 className="text-xs font-bold text-slate-300">Total Faktur Penjualan</h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-white tracking-tight drop-shadow-[0_0_8px_rgba(139,92,246,0.6)]">
                {totalKasirFakturCount} Faktur
              </span>
              <span className="text-[11px] text-purple-300 font-mono font-bold">
                ({settledKasirTxs.length} Lunas)
              </span>
            </div>

            <p className="text-[11px] text-purple-300/90 font-medium mt-1 flex items-center gap-1">
              <span>Rasio Bayar:</span>
              <span className="font-bold text-purple-200">
                Lunas {lunasRatio}% vs Tempo {tempoRatio}%
              </span>
            </p>
          </div>

          {/* Progress Bar Neon Violet Menyala */}
          <div className="mt-4 pt-3 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
              <span>Rasio Lunas : Tempo</span>
              <span className="text-purple-400 font-bold">{lunasRatio}% Lunas</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden relative border border-purple-950 flex">
              <div
                className="h-full bg-gradient-to-r from-violet-600 via-purple-500 to-fuchsia-400 shadow-[0_0_12px_#8b5cf6] transition-all duration-700"
                style={{ width: `${lunasRatio}%` }}
              />
              <div
                className="h-full bg-amber-500/70"
                style={{ width: `${tempoRatio}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] text-slate-400 mt-2">
              <span>Kasir & Faktur POS</span>
              <ChevronRight className="w-3 h-3 text-purple-400 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. MULTI-ROLE COMMAND STATUS MATRIX (DETAIL DRILL-DOWN WIDGET) */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card A: Status Operasional Armada & Multi-Drop */}
        <div className="rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-slate-700/80 p-4 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/40">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Distribusi & Surat Jalan</h4>
                  <p className="text-[10px] text-slate-400">Armada pengiriman aktif hari ini</p>
                </div>
              </div>
              <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                {activeArmadaCount} Unit Bergerak
              </span>
            </div>

            <div className="space-y-2 mt-3">
              {state.armada.slice(0, 3).map((armada, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-200 truncate">{armada.plateNumber || armada.vehicleType}</p>
                      <p className="text-[10px] text-slate-400 truncate">Supir: {armada.driverName || 'Tim Pengiriman'}</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-cyan-300 border border-slate-700 shrink-0">
                    {armada.currentLoadKoli ?? armada.currentLoad ?? 0} Koli
                  </span>
                </div>
              ))}
            </div>
          </div>

          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('armada')}
              className="mt-3 w-full py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-medium border border-slate-700/60 transition flex items-center justify-center gap-1"
            >
              <span>Pantau Status Pengiriman Armada</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Card B: Telemetri Buffer Stok & Peringatan SKU */}
        <div className="rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-slate-700/80 p-4 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center border border-cyan-500/40">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Inventarisasi Buffer Gudang</h4>
                  <p className="text-[10px] text-slate-400">Ambang batas keamanan stok B2B</p>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                  lowStockItems.length > 0
                    ? 'text-rose-400 bg-rose-500/10 border-rose-500/30'
                    : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                }`}
              >
                {lowStockItems.length > 0 ? `${lowStockItems.length} Menipis` : '100% Buffer Aman'}
              </span>
            </div>

            <div className="space-y-2 mt-3">
              {allProducts.slice(0, 3).map((prod, idx) => {
                const stock = prod.stock !== undefined ? prod.stock : (prod.stock_warehouse || 100);
                const min = prod.minStock !== undefined ? prod.minStock : (prod.min_stock_alert || 30);
                const isLow = stock <= min;
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-bold text-slate-200 truncate">{prod.name}</p>
                      <p className="text-[10px] text-slate-400 font-mono">
                        Kemasan: {prod.mainUnit || 'Dus/Karton'} ({prod.conversionRatio || 1} {prod.subUnit || 'Pcs'})
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-xs font-mono font-black ${
                          isLow ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {stock} {prod.mainUnit || 'Dus'}
                      </span>
                      <p className="text-[9px] text-slate-500">Min: {min}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('master-data')}
              className="mt-3 w-full py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-medium border border-slate-700/60 transition flex items-center justify-center gap-1"
            >
              <span>Buka Master SKU & Katalog Produk</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Card C: Ringkasan Piutang Toko & Settlement Kasir */}
        <div className="rounded-2xl bg-slate-900/80 backdrop-blur-xl border border-slate-700/80 p-4 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center border border-purple-500/40">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Status Piutang & Setoran</h4>
                  <p className="text-[10px] text-slate-400">Rekonsiliasi transaksi toko mitra</p>
                </div>
              </div>
              <span className="text-[10px] font-mono font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/30">
                {activeReceivables.length} Faktur Tempo
              </span>
            </div>

            <div className="mt-3 p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Piutang Aktif Terdata:</span>
                <span className="font-mono font-bold text-amber-300">
                  Rp {totalPiutangAmount.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Setoran Lunas Hari Ini:</span>
                <span className="font-mono font-bold text-emerald-400">
                  Rp {settledOmzetKasir.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">QRIS / Transfer &amp; Tunai:</span>
                <span className="font-mono font-bold text-cyan-300">
                  Non-Tunai {nonCashRatio}% • Tunai {cashRatio}%
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-3">
            {onOpenSettlement && (
              <button
                onClick={onOpenSettlement}
                className="flex-1 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold border border-cyan-500/40 transition flex items-center justify-center gap-1 shadow-[0_0_10px_rgba(6,182,212,0.2)]"
              >
                <span>Tutup Buku Kasir</span>
              </button>
            )}
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('whatsapp')}
                className="flex-1 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-medium border border-slate-700/60 transition flex items-center justify-center gap-1"
              >
                <span>Kirim WhatsApp</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

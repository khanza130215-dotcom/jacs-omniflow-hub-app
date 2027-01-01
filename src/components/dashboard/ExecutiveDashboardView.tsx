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
import { getDepoProfile } from '../../utils/depoProfile';
import { isDriverRole } from '../../utils/hrdDrivers';
import { OMNIFLOW_FEATURE_FLAGS } from '../../config/featureFlags';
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
  ShieldCheck,
  AlertTriangle,
  PackageOpen,
  Plus,
  ArrowRight,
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

type AccentTone = 'amber' | 'cyan' | 'rose' | 'emerald' | 'violet';

const CONCENTRIC_TONE_STYLES: Record<
  AccentTone,
  { outer: string; inner: string; icon: string }
> = {
  amber: {
    outer: 'bg-amber-500/12 border-amber-400/25 dark:bg-amber-500/15 dark:border-amber-400/30',
    inner: 'bg-amber-100 border-amber-300 dark:bg-amber-500/25 dark:border-amber-400/60',
    icon: 'text-amber-700 dark:text-amber-300',
  },
  cyan: {
    outer: 'bg-sky-500/12 border-sky-400/25 dark:bg-cyan-500/15 dark:border-cyan-400/30',
    inner: 'bg-sky-100 border-sky-300 dark:bg-cyan-500/25 dark:border-cyan-400/60',
    icon: 'text-sky-700 dark:text-cyan-300',
  },
  rose: {
    outer: 'bg-rose-500/12 border-rose-400/25 dark:bg-rose-500/15 dark:border-rose-400/30',
    inner: 'bg-rose-100 border-rose-300 dark:bg-rose-500/25 dark:border-rose-400/60',
    icon: 'text-rose-700 dark:text-rose-300',
  },
  emerald: {
    outer: 'bg-emerald-500/12 border-emerald-400/25 dark:bg-emerald-500/15 dark:border-emerald-400/30',
    inner: 'bg-emerald-100 border-emerald-300 dark:bg-emerald-500/25 dark:border-emerald-400/60',
    icon: 'text-emerald-700 dark:text-emerald-300',
  },
  violet: {
    outer: 'bg-violet-500/12 border-violet-400/25 dark:bg-violet-500/15 dark:border-violet-400/30',
    inner: 'bg-violet-100 border-violet-300 dark:bg-violet-500/25 dark:border-violet-400/60',
    icon: 'text-violet-700 dark:text-violet-300',
  },
};

const SEGMENT_FILL_STYLES: Record<AccentTone, string> = {
  amber: 'bg-gradient-to-b from-amber-300 to-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.45)]',
  cyan: 'bg-gradient-to-b from-cyan-300 to-sky-500 shadow-[0_0_6px_rgba(6,182,212,0.45)]',
  rose: 'bg-gradient-to-b from-rose-300 to-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.45)]',
  emerald: 'bg-gradient-to-b from-emerald-300 to-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.45)]',
  violet: 'bg-gradient-to-b from-violet-300 to-purple-500 shadow-[0_0_6px_rgba(139,92,246,0.45)]',
};

const ConcentricIconRing: React.FC<{
  tone: AccentTone;
  children: React.ReactNode;
}> = ({ tone, children }) => {
  const styles = CONCENTRIC_TONE_STYLES[tone];
  return (
    <div
      className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 ${styles.outer}`}
    >
      <div
        className={`w-7 h-7 rounded-full border flex items-center justify-center ${styles.inner} ${styles.icon}`}
      >
        {children}
      </div>
    </div>
  );
};

const SegmentedProgressBar: React.FC<{
  valuePct: number;
  tone: AccentTone;
  secondaryPct?: number;
  secondaryTone?: AccentTone;
}> = ({ valuePct, tone, secondaryPct = 0, secondaryTone = 'amber' }) => {
  const totalBlocks = 20;
  const clampedPrimary = Math.max(0, Math.min(100, valuePct));
  const clampedSecondary = Math.max(0, Math.min(100 - clampedPrimary, secondaryPct));
  const primaryBlocks =
    clampedPrimary > 0 ? Math.max(1, Math.round((clampedPrimary / 100) * totalBlocks)) : 0;
  const secondaryBlocks =
    clampedSecondary > 0
      ? Math.min(
          totalBlocks - primaryBlocks,
          Math.max(1, Math.round((clampedSecondary / 100) * totalBlocks))
        )
      : 0;

  return (
    <div className="flex items-center gap-[3px] w-full" aria-hidden="true">
      {Array.from({ length: totalBlocks }).map((_, idx) => {
        let blockClass =
          'bg-slate-200/90 dark:bg-[#1e293b]/90 border border-slate-300/60 dark:border-slate-700/50';
        if (idx < primaryBlocks) {
          blockClass = SEGMENT_FILL_STYLES[tone];
        } else if (idx < primaryBlocks + secondaryBlocks) {
          blockClass = SEGMENT_FILL_STYLES[secondaryTone];
        }
        return (
          <span
            key={idx}
            className={`flex-1 h-2.5 rounded-[3px] transition-all duration-300 ${blockClass}`}
          />
        );
      })}
    </div>
  );
};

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

  const depoProfile = getDepoProfile();
  const companyName = depoProfile.name || 'PT CAKRAWALA HALILINTAR';

  // =========================================================================
  // 1. REAL-TIME DATA COMPUTATION FOR METRICS (100% FROM OMNIFLOW CONTEXT)
  // =========================================================================

  // F. Piutang Aktif (Belum Lunas) - dihitung lebih dulu agar 100% sinkron dengan rasio Kasir
  const activeReceivables = useMemo(() => {
    return receivables.filter((r) => r.status !== 'LUNAS' && (r.amount || 0) > 0);
  }, [receivables]);

  const totalPiutangAmount = useMemo(() => {
    return activeReceivables.reduce((sum, r) => sum + (r.amount || 0), 0);
  }, [activeReceivables]);

  // A. Kasir & Omzet Data (Total Omzet Penjualan + Rincian Tunai / Non-Tunai / Tempo)
  const totalOmzetKasir = useMemo(() => {
    return kasirTransactions.reduce((sum, tx) => sum + (tx.totalAmount || 0), 0);
  }, [kasirTransactions]);

  const isInvoicePaid = (tx: KasirTransaction) =>
    tx.paymentStatus === 'Lunas' ||
    (!tx.paymentStatus && !/tempo|hutang/i.test(tx.paymentMethod || ''));

  const settledKasirTxs = useMemo(() => {
    return kasirTransactions.filter(isInvoicePaid);
  }, [kasirTransactions]);

  const paidInvoicesTotal = useMemo(() => {
    return settledKasirTxs.reduce((sum, tx) => sum + (tx.totalAmount || 0), 0);
  }, [settledKasirTxs]);

  // Hitung pelunasan cicilan parsial pada faktur tempo agar Setoran Lunas + Piutang Aktif = Total Omzet
  const unpaidTempoInvoicesTotal = Math.max(0, totalOmzetKasir - paidInvoicesTotal);
  const partialPiutangCollected = Math.max(0, unpaidTempoInvoicesTotal - totalPiutangAmount);
  const settledOmzetKasir = Math.min(totalOmzetKasir, paidInvoicesTotal + partialPiutangCollected);

  const totalKasirFakturCount = kasirTransactions.length;

  const cashAmount = useMemo(() => {
    const directCash = settledKasirTxs
      .filter((tx) => /tunai/i.test(tx.paymentMethod || ''))
      .reduce((sum, tx) => sum + (tx.totalAmount || 0), 0);
    return directCash + partialPiutangCollected;
  }, [settledKasirTxs, partialPiutangCollected]);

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
  const inRouteStoreOrders = orders.filter(
    (o) => o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR'
  ).length;
  const queuedPoOrders = Math.max(0, totalStoreOrders - deliveredStoreOrders - inRouteStoreOrders);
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
  const hasActiveShipping = orders.length > 0 && orders.some(o => o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR' || o.deliveryStatus === 'Terkirim');
  const totalRitaseCommission = useMemo(() => {
    if (orders.length === 0 || !hasActiveShipping) return 0;
    return state.employees.reduce((sum, e) => sum + (e.dailyCommission || 0), 0);
  }, [state.employees, orders.length, hasActiveShipping]);
  const totalRitaseTrips = useMemo(() => {
    if (orders.length === 0 || !hasActiveShipping) return 0;
    return state.employees.reduce((sum, e) => sum + (e.totalTripsToday || 0), 0);
  }, [state.employees, orders.length, hasActiveShipping]);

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

  // G. Stock Telemetry / Buffer Alerts (100% sinkron antara Ticker, Badge, dan Daftar Buffer Gudang)
  const lowStockItems = useMemo(() => {
    return allProducts.filter((p) => {
      const stock = p.stock ?? p.stock_warehouse ?? 0;
      const minStock = p.minStock ?? p.min_stock_alert ?? 50;
      return stock <= minStock;
    });
  }, [allProducts]);

  // G2. FEFO Batch Expiry Alerts (H-30 & H-60) dari Master SKU & Inbound Drops
  const fefoExpiryAlerts = useMemo(() => {
    const now = new Date();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const seenKeys = new Set<string>();
    let h30 = 0;
    let h60 = 0;

    const inspectDate = (key: string, expiredDate?: string) => {
      if (!expiredDate || seenKeys.has(key)) return;
      const clean = expiredDate.trim();
      const parsed = new Date(clean.includes('T') ? clean : `${clean}T00:00:00`);
      if (Number.isNaN(parsed.getTime())) return;
      seenKeys.add(key);
      const diffDays = Math.ceil((parsed.getTime() - todayMs) / DAY_MS);
      if (diffDays <= 30) {
        h30 += 1;
      } else if (diffDays <= 60) {
        h60 += 1;
      }
    };

    allProducts.forEach((p) => {
      const stock = p.stock ?? p.stock_warehouse ?? 0;
      if (stock <= 0 || !p.expiredDate) return;
      const batchKey = `${p.batchNumber || p.id}|${p.expiredDate.trim()}`;
      inspectDate(batchKey, p.expiredDate);
    });

    (state.purchaseOrders || []).forEach((po) => {
      (po.inboundLogs || []).forEach((log) => {
        if (!log.expiredDate) return;
        const batchKey = `${log.batchNumber || log.id}|${log.expiredDate.trim()}`;
        inspectDate(batchKey, log.expiredDate);
      });
    });

    return { h30, h60 };
  }, [allProducts, state.purchaseOrders]);

  // G3. Aging AR Summary (0-30 / 31-60 / >60 hari) dari Piutang Aktif
  const agingArBuckets = useMemo(() => {
    const now = new Date();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const buckets = {
      d0_30: { count: 0, amount: 0 },
      d31_60: { count: 0, amount: 0 },
      dOver60: { count: 0, amount: 0 },
    };

    activeReceivables.forEach((r) => {
      const amt = Math.max(0, Number(r.amount) || 0);
      const rawDate = (r.transactionDate || r.dueDate || '').trim();
      let ageDays = 0;
      if (rawDate) {
        const parsed = new Date(rawDate.includes('T') ? rawDate : `${rawDate}T00:00:00`);
        if (!Number.isNaN(parsed.getTime())) {
          ageDays = Math.max(0, Math.floor((todayMs - parsed.getTime()) / DAY_MS));
        }
      }
      if (ageDays > 60) {
        buckets.dOver60.count += 1;
        buckets.dOver60.amount += amt;
      } else if (ageDays > 30) {
        buckets.d31_60.count += 1;
        buckets.d31_60.amount += amt;
      } else {
        buckets.d0_30.count += 1;
        buckets.d0_30.amount += amt;
      }
    });

    return buckets;
  }, [activeReceivables]);

  const prioritizedBufferProducts = useMemo(() => {
    return [...allProducts].sort((a, b) => {
      const stockA = a.stock ?? a.stock_warehouse ?? 0;
      const minA = a.minStock ?? a.min_stock_alert ?? 50;
      const stockB = b.stock ?? b.stock_warehouse ?? 0;
      const minB = b.minStock ?? b.min_stock_alert ?? 50;
      const lowA = stockA <= minA ? 0 : 1;
      const lowB = stockB <= minB ? 0 : 1;
      if (lowA !== lowB) return lowA - lowB;
      return stockA / Math.max(1, minA) - stockB / Math.max(1, minB);
    });
  }, [allProducts]);

  // Prioritaskan armada yang sedang aktif memuat/mengirim agar total koli terlihat transparan
  const prioritizedArmada = useMemo(() => {
    return [...state.armada].sort((a, b) => {
      const activeA = a.status === 'Sedang Jalan' || a.status === 'Dalam Pengantaran' ? 0 : 1;
      const activeB = b.status === 'Sedang Jalan' || b.status === 'Dalam Pengantaran' ? 0 : 1;
      if (activeA !== activeB) return activeA - activeB;
      const loadA = a.currentLoadKoli ?? a.currentLoad ?? 0;
      const loadB = b.currentLoadKoli ?? b.currentLoad ?? 0;
      return loadB - loadA;
    });
  }, [state.armada]);

  // =========================================================================
  // 2. RUNNING TEXT MARQUEE ITEMS
  // =========================================================================
  const marqueeItems = useMemo(() => {
    return [
      {
        id: 'kasir',
        tag: OMNIFLOW_FEATURE_FLAGS.enablePOS ? '💰 ARUS KASIR & FAKTUR' : '💰 AR & FAKTUR B2B',
        text: `Omzet Terbukukan: Rp ${totalOmzetKasir.toLocaleString('id-ID')} (${totalKasirFakturCount} Faktur Terbit) • Lunas ${lunasRatio}% / Tempo ${tempoRatio}% (Rp ${tempoOmzetAmount.toLocaleString('id-ID')})`,
        color: 'text-slate-800 dark:text-amber-400',
        badgeBg: 'rounded-full bg-amber-600 border-amber-600 text-white shadow-xs light-pill-amber dark:rounded-md dark:bg-amber-500/20 dark:border-amber-500/40 dark:text-amber-300',
      },
      {
        id: 'armada',
        tag: '🚚 ARMADA & SUPIR HADIR',
        text: `${activeArmadaCount} Armada Aktif Mengangkut ${totalKoliLoaded} Koli • Supir On-Duty HRD: ${activeDriversCount}/${totalDriversCount} (${fleetLoadCapPct}% Kapasitas Angkut)`,
        color: 'text-slate-800 dark:text-emerald-400',
        badgeBg: 'rounded-full bg-blue-600 border-blue-600 text-white shadow-xs light-pill-blue dark:rounded-md dark:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-300',
      },
      {
        id: 'buffer',
        tag: lowStockItems.length > 0 ? '⚠️ PERINGATAN BUFFER STOK' : '🛡️ TELEMETRI BUFFER OPTIMAL',
        text: allProducts.length === 0
          ? 'Menunggu data SKU aktif di Master SKU'
          : lowStockItems.length > 0
          ? `${lowStockItems.length} SKU mendekati batas buffer minimum: ${lowStockItems.slice(0, 3).map((p) => p.name).join(', ')} • Segera buat PO Restock Pabrik!`
          : '100% Buffer Stok Utama Aman di atas batas toleransi depo (Zero Out-of-Stock). Distribusi siap 100%.',
        color: allProducts.length === 0 ? 'text-slate-700 dark:text-slate-300' : lowStockItems.length > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-800 dark:text-emerald-400',
        badgeBg: allProducts.length === 0
          ? 'rounded-full bg-slate-900 border-slate-900 text-white shadow-xs light-pill-slate dark:rounded-md dark:bg-slate-700/40 dark:border-slate-600/60 dark:text-slate-300'
          : lowStockItems.length > 0
          ? 'rounded-full bg-rose-600 border-rose-600 text-white shadow-xs light-pill-rose dark:rounded-md dark:bg-rose-500/20 dark:border-rose-500/40 dark:text-rose-300'
          : 'rounded-full bg-emerald-600 border-emerald-600 text-white shadow-xs light-pill-emerald dark:rounded-md dark:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-300',
      },
      {
        id: 'order',
        tag: '📦 SALES ORDER & PIUTANG',
        text: `${totalStoreOrders} Sales Order Outlet (${deliveredStoreOrders} Terkirim, ${orderFulfillmentPct}%) • Piutang Aktif: Rp ${totalPiutangAmount.toLocaleString('id-ID')} (${activeReceivables.length} Faktur)`,
        color: 'text-slate-800 dark:text-cyan-400',
        badgeBg: 'rounded-full bg-blue-600 border-blue-600 text-white shadow-xs light-pill-blue dark:rounded-md dark:bg-cyan-500/20 dark:border-cyan-500/40 dark:text-cyan-300',
      },
    ];
  }, [
    allProducts.length,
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

  const activeSoCount = Math.max(0, totalStoreOrders - deliveredStoreOrders);

  return (
    <div className="w-full space-y-3 pb-6 animate-fadeIn text-slate-900 dark:text-slate-100">
      {/* ===================================================================== */}
      {/* 0. HERO BANNER (.hero-pillow) + 3 KARTU STATISTIK PUTIH (DATA RIIL)   */}
      {/* ===================================================================== */}
      <section
        id="dashboard-hero-banner"
        className="hero-pillow px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
      >
        {/* Kiri: Identitas PT & OmniFlow Hub */}
        <div className="relative z-10 min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/18 border border-white/30 backdrop-blur-sm mb-2">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-white force-text-white">
              Live Monitoring Hub
            </span>
          </div>

          <h1 className="text-base sm:text-lg lg:text-xl font-black tracking-tight leading-snug text-white force-text-white">
            {companyName} <span className="opacity-75 font-semibold">•</span>{' '}
            <span className="text-[#cffafe]">OmniFlow Hub</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-white/90 force-text-white mt-0.5 max-w-xl leading-relaxed opacity-90">
            Ringkasan operasional &amp; performa distribusi real-time terhubung lintas divisi.
          </p>
        </div>

        {/* Kanan: 3 Kartu Statistik Putih (SO Aktif, Supir On-Duty, Rasio Lunas/Terkirim) */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0 lg:w-auto lg:min-w-[490px] xl:min-w-[540px]">
          {/* Kartu Putih 1: SO Aktif */}
          <div className="rounded-2xl bg-white px-3.5 py-2.5 border border-white/80 shadow-[0_10px_24px_-12px_rgba(15,23,42,0.38),inset_0_1px_0_rgba(255,255,255,1)] flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                SO Aktif
              </p>
              <p className="text-lg font-black text-slate-900 font-mono leading-tight tabular-nums mt-0.5">
                {activeSoCount}
              </p>
              <p className="text-[10px] font-medium text-slate-500 truncate mt-0.5">
                {inRouteStoreOrders} Kirim • {queuedPoOrders} Antre
              </p>
            </div>
            <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>

          {/* Kartu Putih 2: Supir On-Duty */}
          <div className="rounded-2xl bg-white px-3.5 py-2.5 border border-white/80 shadow-[0_10px_24px_-12px_rgba(15,23,42,0.38),inset_0_1px_0_rgba(255,255,255,1)] flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                Supir On-Duty
              </p>
              <p className="text-lg font-black text-slate-900 font-mono leading-tight tabular-nums mt-0.5">
                {activeDriversCount}
                <span className="text-xs font-bold text-slate-400">/{totalDriversCount}</span>
              </p>
              <p className="text-[10px] font-medium text-slate-500 truncate mt-0.5">
                {activeDutyCount}/{totalEmployees} Staf Hadir
              </p>
            </div>
            <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>

          {/* Kartu Putih 3: Rasio Lunas / Terkirim */}
          <div className="rounded-2xl bg-white px-3.5 py-2.5 border border-white/80 shadow-[0_10px_24px_-12px_rgba(15,23,42,0.38),inset_0_1px_0_rgba(255,255,255,1)] flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                Lunas / Terkirim
              </p>
              <p className="text-lg font-black text-slate-900 font-mono leading-tight tabular-nums mt-0.5">
                {lunasRatio}%
                <span className="text-xs font-bold text-slate-400"> / {orderFulfillmentPct}%</span>
              </p>
              <p className="text-[10px] font-medium text-slate-500 truncate mt-0.5">
                {settledKasirTxs.length} Lunas • {deliveredStoreOrders} Kirim
              </p>
            </div>
            <div className="w-9 h-9 rounded-full bg-violet-50 border border-violet-200 text-violet-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 1. BAR STATUS GABUNGAN RINGKAS (MAKS 36PX, SCROLL HORIZONTAL DI MOBILE) */}
      {/* ===================================================================== */}
      <div className="w-full h-9 max-h-9 shrink-0 rounded-full bg-white/95 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 shadow-sm backdrop-blur-xl px-1.5 flex items-center flex-nowrap gap-2 overflow-x-auto no-scrollbar">
        {/* Static Left Indicator: LIVE HUB RADAR */}
        <div className="flex items-center gap-1.5 shrink-0 h-6 px-2.5 rounded-full bg-slate-900 text-white border border-slate-900 shadow-xs light-pill-slate dark:bg-cyan-950/80 dark:border-cyan-500/70 whitespace-nowrap">
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
          </span>
          <span className="text-[9.5px] font-mono font-extrabold tracking-wider text-white dark:text-cyan-300 uppercase">
            LIVE HUB RADAR
          </span>
        </div>

        {/* Dynamic Running Marquee Track */}
        <div className="flex-1 min-w-[200px] overflow-hidden relative group">
          <div className="animate-cyber-marquee flex items-center whitespace-nowrap">
            {marqueeItems.concat(marqueeItems).map((item, idx) => (
              <div key={idx} className="flex items-center gap-2 shrink-0 text-[11px] font-sans px-3">
                <span
                  className={`text-[9px] font-mono font-extrabold uppercase px-2 py-0.5 rounded-full border leading-none ${item.badgeBg}`}
                >
                  {item.tag}
                </span>
                <span className={`font-semibold ${item.color}`}>{item.text}</span>
                <span className="text-slate-400 dark:text-slate-600 font-bold mx-1">•</span>
              </div>
            ))}
          </div>
        </div>

        {/* Merged Right Indicator: PEMANTAUAN AKTIF OPERASIONAL · 07:00 - 17:00 WITA */}
        <div className="flex items-center gap-1.5 shrink-0 h-6 px-2.5 rounded-full bg-emerald-600 border border-emerald-600 text-white shadow-xs light-pill-emerald dark:bg-slate-950/90 dark:border-emerald-500/40 whitespace-nowrap">
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white/80 dark:bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-white dark:bg-emerald-500"></span>
          </span>
          <span className="text-[9.5px] font-mono font-extrabold tracking-wider text-white dark:text-emerald-400 uppercase">
            PEMANTAUAN AKTIF OPERASIONAL
          </span>
          <span className="text-[9px] font-mono text-white/90 light-pill-sub dark:text-slate-300">
            · 07:00 - 17:00 WITA
          </span>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. 5 KARTU KPI (CONCENTRIC ICON RING + 20-BLOCK SEGMENTED BAR)        */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        {/* ----------------------------------------------------------------- */}
        {/* BAR 1: MANAGER                                                    */}
        {/* ----------------------------------------------------------------- */}
        <div
          className="card-lift relative rounded-2xl bg-white/95 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-amber-500 p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99]"
        >
          <div>
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/12 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/30">
                MANAGER
              </span>
              <ConcentricIconRing tone="amber">
                <TrendingUp className="w-3.5 h-3.5" />
              </ConcentricIconRing>
            </div>

            <h3 className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300">
              Total Omzet Penjualan B2B
            </h3>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                Rp {totalOmzetKasir.toLocaleString('id-ID')}
              </span>
            </div>

            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-1 flex items-center gap-1 truncate">
              <span>Target Margin:</span>
              <span className="font-bold font-mono text-slate-800 dark:text-amber-200">
                {currentMarginPct}% (
                {totalOmzetKasir === 0
                  ? '0.0%'
                  : `${currentMarginPct >= targetMarginPct ? '+' : ''}${(
                      currentMarginPct - targetMarginPct
                    ).toFixed(1)}%`}
                )
              </span>
            </p>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Capaian Target</span>
              <span className="text-amber-700 dark:text-amber-400 font-bold">{omzetProgressPct}%</span>
            </div>
            <SegmentedProgressBar valuePct={omzetProgressPct} tone="amber" />
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 2: SALES ORDER                                                */}
        {/* ----------------------------------------------------------------- */}
        <div
          className="card-lift relative rounded-2xl bg-white/95 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-sky-500 dark:border-t-cyan-400 p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99]"
        >
          <div>
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-sky-800 dark:text-cyan-300 bg-sky-50 dark:bg-cyan-500/12 px-2 py-0.5 rounded-full border border-sky-200 dark:border-cyan-500/30">
                SALES ORDER
              </span>
              <ConcentricIconRing tone="cyan">
                <ShoppingBag className="w-3.5 h-3.5" />
              </ConcentricIconRing>
            </div>

            <h3 className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300">
              Sales Order (SO) Masuk
            </h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                {totalStoreOrders} Order
              </span>
              <span className="text-[10.5px] text-sky-700 dark:text-cyan-300 font-mono font-bold">
                ({deliveredStoreOrders} Selesai)
              </span>
            </div>

            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-1 flex items-center gap-1 truncate">
              <span>Status Rute:</span>
              <span className="font-bold text-slate-800 dark:text-cyan-200">
                {inRouteStoreOrders} Kirim{queuedPoOrders > 0 ? ` • ${queuedPoOrders} Antre SJ` : ''}
              </span>
            </p>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Fulfillment Rate</span>
              <span className="text-sky-700 dark:text-cyan-400 font-bold">{orderFulfillmentPct}%</span>
            </div>
            <SegmentedProgressBar valuePct={orderFulfillmentPct} tone="cyan" />
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 3: HRD                                                        */}
        {/* ----------------------------------------------------------------- */}
        <div
          className="card-lift relative rounded-2xl bg-white/95 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-rose-500 p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99]"
        >
          <div>
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/12 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-500/30">
                HRD
              </span>
              <ConcentricIconRing tone="rose">
                <Users className="w-3.5 h-3.5" />
              </ConcentricIconRing>
            </div>

            <h3 className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300">
              Supir &amp; Karyawan On-Duty
            </h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                {activeDriversCount} Supir
              </span>
              <span className="text-[10.5px] text-rose-700 dark:text-rose-300 font-mono font-bold">
                ({activeDutyCount}/{totalEmployees} Hadir)
              </span>
            </div>

            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-1 flex items-center gap-1 truncate">
              <span>Komisi Ritase:</span>
              <span className="font-bold font-mono text-slate-800 dark:text-rose-200">
                Rp {totalRitaseCommission.toLocaleString('id-ID')} ({totalRitaseTrips} Rit)
              </span>
            </p>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Kehadiran Shift</span>
              <span className="text-rose-700 dark:text-rose-400 font-bold">{dutyRatioPct}%</span>
            </div>
            <SegmentedProgressBar valuePct={dutyRatioPct} tone="rose" />
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 4: KEPALA GUDANG                                              */}
        {/* ----------------------------------------------------------------- */}
        <div
          className="card-lift relative rounded-2xl bg-white/95 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-emerald-500 p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99]"
        >
          <div>
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/12 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                GUDANG
              </span>
              <ConcentricIconRing tone="emerald">
                <Warehouse className="w-3.5 h-3.5" />
              </ConcentricIconRing>
            </div>

            <h3 className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300">
              Utilisasi Kapasitas Gudang
            </h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                {warehouseUtilPct}%
              </span>
              <span className="text-[10.5px] text-emerald-700 dark:text-emerald-300 font-mono font-bold truncate">
                ({totalPhysicalUnits.toLocaleString('id-ID')} / {warehouseMaxCapacity})
              </span>
            </div>

            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-1 flex items-center gap-1 truncate">
              <span>Muatan Armada:</span>
              <span className="font-bold text-slate-800 dark:text-emerald-200">
                {totalKoliLoaded} Koli ({fleetLoadCapPct}%)
              </span>
            </p>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Kapasitas Buffer Hub</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">{warehouseUtilPct}%</span>
            </div>
            <SegmentedProgressBar valuePct={warehouseUtilPct} tone="emerald" />
          </div>
        </div>

        {/* ----------------------------------------------------------------- */}
        {/* BAR 5: AR & PENAGIHAN                                             */}
        {/* ----------------------------------------------------------------- */}
        <div
          className="card-lift relative rounded-2xl bg-white/95 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-violet-500 p-3.5 flex flex-col justify-between cursor-pointer active:scale-[0.99]"
        >
          <div>
            <div className="flex items-start justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-mono font-black uppercase tracking-wider text-violet-800 dark:text-violet-300 bg-violet-50 dark:bg-violet-500/12 px-2 py-0.5 rounded-full border border-violet-200 dark:border-violet-500/30">
                AR &amp; PENAGIHAN
              </span>
              <ConcentricIconRing tone="violet">
                <Receipt className="w-3.5 h-3.5" />
              </ConcentricIconRing>
            </div>

            <h3 className="text-[11.5px] font-bold text-slate-600 dark:text-slate-300">
              Total Faktur Penjualan
            </h3>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                {totalKasirFakturCount} Faktur
              </span>
              <span className="text-[10.5px] text-violet-700 dark:text-violet-300 font-mono font-bold">
                ({settledKasirTxs.length} Lunas)
              </span>
            </div>

            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-1 flex items-center gap-1 truncate">
              <span>Rasio Bayar:</span>
              <span className="font-bold text-slate-800 dark:text-violet-200">
                Lunas {lunasRatio}% vs Tempo {tempoRatio}%
              </span>
            </p>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Rasio Lunas : Tempo</span>
              <span className="text-violet-700 dark:text-violet-400 font-bold">{lunasRatio}% Lunas</span>
            </div>
            <SegmentedProgressBar
              valuePct={totalOmzetKasir === 0 ? 0 : lunasRatio}
              tone="violet"
              secondaryPct={totalOmzetKasir === 0 ? 0 : tempoRatio}
              secondaryTone="amber"
            />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. MULTI-ROLE COMMAND STATUS MATRIX (3 PANEL BAWAH) */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card A: Status Operasional Armada & Multi-Drop */}
        <div className="rounded-2xl bg-white/95 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-blue-500 p-4 shadow-sm dark:shadow-lg flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-300 dark:border-emerald-500/40">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Distribusi &amp; Surat Jalan</h4>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400">Armada pengiriman aktif hari ini</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-400 text-[10px] font-mono font-bold">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span>{activeArmadaCount} Unit Bergerak</span>
              </div>
            </div>

            <div className="space-y-2 mt-3">
              {prioritizedArmada.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 text-center">
                  <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
                    Belum ada armada pengiriman aktif hari ini.
                  </p>
                </div>
              ) : (
                prioritizedArmada.slice(0, 4).map((armada) => {
                  const loadKoli = armada.currentLoadKoli ?? armada.currentLoad ?? 0;
                  const isMoving = armada.status === 'Sedang Jalan' || armada.status === 'Dalam Pengantaran';
                  return (
                    <div
                      key={armada.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-xs transition-all duration-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            isMoving ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]' : 'bg-slate-400 dark:bg-slate-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-slate-200 truncate">
                            {armada.plateNumber || armada.vehicleType}
                          </p>
                          <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                            Supir: {armada.driverName || 'Tim Pengiriman'} • {isMoving ? 'Sedang Jalan' : armada.status}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-cyan-300 border border-slate-200 dark:border-slate-700 shrink-0 font-bold">
                        {loadKoli} Koli
                      </span>
                    </div>
                  );
                })
              )}
              <div className="flex items-center justify-between px-2 pt-1 text-[10px] font-mono text-slate-600 dark:text-slate-400">
                <span>Total Muatan Seluruh Armada ({state.armada.length} Unit):</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">{totalKoliLoaded} Koli</span>
              </div>
            </div>
          </div>

          {onNavigateTab && (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => onNavigateTab('kepala-toko')}
                className="w-full min-h-[36px] px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white force-text-white light-pill-slate dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:text-emerald-200 dark:border dark:border-emerald-500/35 text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                <span>Buka Sales Order</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          )}
        </div>

        {/* Card B: Telemetri Buffer Stok & Peringatan SKU */}
        <div className="rounded-2xl bg-white/95 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-amber-500 p-4 shadow-sm dark:shadow-lg flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-cyan-100 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-400 flex items-center justify-center border border-cyan-300 dark:border-cyan-500/40 shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">Inventarisasi Buffer Gudang</h4>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate">Ambang batas stok &amp; FEFO batch</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <div
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[9.5px] font-mono font-bold whitespace-nowrap ${
                    allProducts.length === 0
                      ? 'text-slate-700 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      : lowStockItems.length > 0
                      ? 'text-rose-800 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30'
                      : 'text-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
                  }`}
                >
                  <span className="relative flex h-1.5 w-1.5 shrink-0">
                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${lowStockItems.length > 0 ? 'bg-rose-400' : 'bg-emerald-400'} opacity-75`}></span>
                    <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${lowStockItems.length > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`}></span>
                  </span>
                  <span>{allProducts.length === 0 ? '0 Menipis' : lowStockItems.length > 0 ? `${lowStockItems.length} Menipis` : 'Aman'}</span>
                </div>
                <div
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[9.5px] font-mono font-bold whitespace-nowrap ${
                    fefoExpiryAlerts.h30 > 0
                      ? 'text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30'
                      : fefoExpiryAlerts.h60 > 0
                      ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
                      : 'text-slate-700 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                  title={`Peringatan Kedaluwarsa Batch (FEFO): ${fefoExpiryAlerts.h30} batch <= 30 hari, ${fefoExpiryAlerts.h60} batch 31-60 hari`}
                >
                  <span>H-30:{fefoExpiryAlerts.h30}</span>
                  <span className="opacity-40">/</span>
                  <span>H-60:{fefoExpiryAlerts.h60}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 mt-3">
              {prioritizedBufferProducts.length === 0 ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 text-center flex flex-col items-center justify-center space-y-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30 text-cyan-700 dark:text-cyan-400 flex items-center justify-center dark:shadow-[0_0_10px_rgba(6,182,212,0.2)]">
                    <PackageOpen className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold">Belum ada data SKU aktif di Master Produk.</p>
                    <p className="text-[10px] text-slate-600 dark:text-slate-500">Telemetri gudang akan otomatis aktif saat katalog SKU ditambahkan.</p>
                  </div>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('master-data')}
                      className="w-full sm:w-auto min-h-[36px] px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white force-text-white light-pill-blue text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Tambah SKU Pertama</span>
                    </button>
                  )}
                </div>
              ) : (
                prioritizedBufferProducts.slice(0, 4).map((prod) => {
                  const stock = prod.stock ?? prod.stock_warehouse ?? 0;
                  const min = prod.minStock ?? prod.min_stock_alert ?? 50;
                  const isLow = stock <= min;
                  const dynamicUnitLabel = prod.mainUnit
                    ? `${prod.mainUnit} (${prod.conversionRatio || 1} ${prod.subUnit || 'Pcs'})`
                    : prod.packagingSize || 'Karton (40 Pcs)';
                  return (
                    <div
                      key={prod.id}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all duration-200 ${
                        isLow
                          ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/40 hover:bg-rose-100/70 dark:hover:bg-rose-950/50'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-bold text-slate-900 dark:text-slate-200 truncate">{prod.name}</p>
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 font-mono">
                          Satuan: {dynamicUnitLabel}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-mono font-black ${
                            isLow ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {stock} {prod.mainUnit || 'Karton'}
                        </span>
                        <p className="text-[9px] text-slate-500 dark:text-slate-500">Min: {min}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Card C: Ringkasan Piutang Toko & Settlement Kasir */}
        <div className="rounded-2xl bg-white/95 dark:bg-slate-900/80 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 border-t-4 border-t-teal-500 p-4 shadow-sm dark:shadow-lg flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-400 flex items-center justify-center border border-purple-300 dark:border-purple-500/40">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">Status Piutang &amp; Setoran</h4>
                  <p className="text-[10px] text-slate-600 dark:text-slate-400">Rekonsiliasi faktur &amp; piutang outlet B2B</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 text-purple-800 dark:text-purple-400 text-[10px] font-mono font-bold">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-500"></span>
                </span>
                <span>{activeReceivables.length} Faktur Tempo</span>
              </div>
            </div>

            <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Piutang Aktif Terdata:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-amber-300">
                  Rp {totalPiutangAmount.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">Setoran Lunas Hari Ini:</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  Rp {settledOmzetKasir.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">QRIS / Transfer &amp; Tunai:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-cyan-300">
                  Non-Tunai {nonCashRatio}% • Tunai {cashRatio}%
                </span>
              </div>

              {/* Aging AR Ringkas (0-30 / 31-60 / >60 hari) */}
              <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-700/60">
                <div className="flex items-center justify-between text-[9.5px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  <span>Aging AR (Umur Piutang)</span>
                  <span>{activeReceivables.length} Nota</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div
                    className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-center"
                    title={`0-30 Hari: ${agingArBuckets.d0_30.count} nota (Rp ${agingArBuckets.d0_30.amount.toLocaleString('id-ID')})`}
                  >
                    <span className="block text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      0-30 hr
                    </span>
                    <span className="block text-[10.5px] font-mono font-black text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {agingArBuckets.d0_30.count}
                    </span>
                  </div>
                  <div
                    className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-center"
                    title={`31-60 Hari: ${agingArBuckets.d31_60.count} nota (Rp ${agingArBuckets.d31_60.amount.toLocaleString('id-ID')})`}
                  >
                    <span className="block text-[9px] font-mono font-bold text-amber-700 dark:text-amber-400">
                      31-60 hr
                    </span>
                    <span className="block text-[10.5px] font-mono font-black text-amber-800 dark:text-amber-300 tabular-nums">
                      {agingArBuckets.d31_60.count}
                    </span>
                  </div>
                  <div
                    className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-center"
                    title={`>60 Hari: ${agingArBuckets.dOver60.count} nota (Rp ${agingArBuckets.dOver60.amount.toLocaleString('id-ID')})`}
                  >
                    <span className="block text-[9px] font-mono font-bold text-rose-700 dark:text-rose-400">
                      &gt;60 hr
                    </span>
                    <span className="block text-[10.5px] font-mono font-black text-rose-800 dark:text-rose-300 tabular-nums">
                      {agingArBuckets.dOver60.count}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {onNavigateTab && (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80">
              <button
                type="button"
                onClick={() => onNavigateTab('kasir')}
                className="w-full min-h-[36px] px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white force-text-white light-pill-slate dark:bg-purple-500/15 dark:hover:bg-purple-500/25 dark:text-purple-200 dark:border dark:border-purple-500/35 text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
              >
                <span>Buka AR &amp; Penagihan</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

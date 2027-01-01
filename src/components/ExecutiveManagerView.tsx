import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  OrderItem,
  ProductMasterItem,
  GallonStock,
  ArmadaItem,
  EmployeeItem,
  ReceivableItem,
  KasirTransaction,
  PurchaseOrderItem,
  InboundDropItem,
  PettyCashItem,
} from '../types';
import { useOmniFlow } from '../context/OmniFlowContext';
import { GlowingChartsPanel } from './executive/GlowingChartsPanel';
import { ExecutiveAiAdvisor } from './executive/ExecutiveAiAdvisor';
import { TradePromoEnginePanel } from './executive/TradePromoEnginePanel';
import { ControlledPriceRevisionPanel } from './shared/ControlledPriceRevisionPanel';
import { AiCopilotSentinelPanel } from './executive/AiCopilotSentinelPanel';
import { DbProductsImportPanel } from './shared/DbProductsImportPanel';
import { NooApprovalPanel } from './shared/NooApprovalPanel';
import { FinanceApprovalPanel } from './executive/FinanceApprovalPanel';
import {
  FleetMaintenanceCostPanel,
  loadFleetFixedCosts,
  normalizePlate,
  FLEET_COSTS_UPDATED_EVENT,
} from './executive/FleetMaintenanceCostPanel';
import {
  FINANCE_STORAGE_KEYS,
  FINANCE_STORE_UPDATED_EVENT,
  ManualApBill,
  ClosedPeriodRecord,
  loadFinanceArray,
  countPendingFinanceApprovals,
} from '../services/financeApprovalStore';
import { loadDistOutletsFromStore, DIST_OUTLETS_UPDATED_EVENT } from '../services/distOutletStore';
import {
  StockOpnameRecord,
  loadStockOpnames,
  saveStockOpnameRecord,
  STOCK_OPNAMES_UPDATED_EVENT,
} from '../services/stockOpnameStore';
import {
  SalesTargetRecord,
  loadSalesTargets,
  saveSalesTargetRecord,
  SALES_TARGETS_UPDATED_EVENT,
} from '../services/salesTargetStore';
import { distIndexedDB } from '../services/omniFlowRepository';
import { calculateStockWarning, StockWarningDetail, generateMarqueeWarningText } from '../utils/stockWarning';
import { isDriverRole, namesMatchDriver } from '../utils/hrdDrivers';
import {
  ShieldAlert,
  TrendingUp,
  DollarSign,
  Package,
  Truck,
  Users,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ArrowUpRight,
  ArrowDownRight,
  RotateCcw,
  Clock,
  Send,
  Plus,
  Check,
  Search,
  Percent,
  CircleDollarSign,
  FileSpreadsheet,
  AlertOctagon,
  BarChart3,
  Boxes,
  Wallet,
  FileText,
  Sparkles,
  Phone,
  ChevronDown,
  Printer,
  Key,
  X,
  MessageSquare,
  Tags,
  Sliders,
  Scale,
  Store,
  Wrench,
  ArrowLeft,
} from 'lucide-react';

export interface ExecutiveManagerViewProps {
  orders?: OrderItem[];
  products?: ProductMasterItem[];
  gallonCirculation?: GallonStock[];
  armadaList?: ArmadaItem[];
  employees?: EmployeeItem[];
  receivables?: ReceivableItem[];
  kasirTransactions?: KasirTransaction[];
  purchaseOrders?: PurchaseOrderItem[];
  inboundDrops?: InboundDropItem[];
  onUpdateGallonCirculation?: (newStock: GallonStock[]) => void;
  onUpdatePurchaseOrders?: (newOrders: PurchaseOrderItem[]) => void;
  onLockSession: () => void;
}

export const ExecutiveManagerView: React.FC<ExecutiveManagerViewProps> = ({
  orders: propOrders,
  products: propProducts,
  gallonCirculation: propGallonCirculation,
  armadaList: propArmadaList,
  employees: propEmployees,
  receivables: propReceivables,
  kasirTransactions: propKasirTransactions,
  purchaseOrders: propPurchaseOrders,
  inboundDrops: propInboundDrops,
  onUpdateGallonCirculation,
  onUpdatePurchaseOrders,
  onLockSession,
}) => {
  const { state, dispatch } = useOmniFlow();
  const orders = propOrders ?? state.deliveryNotes;
  const products = propProducts ?? state.products;
  const gallonCirculation = propGallonCirculation ?? state.gallonCirculation;
  const armadaList = propArmadaList ?? state.armada;
  const employees = propEmployees ?? state.employees;
  const receivables = propReceivables ?? state.piutang;
  const kasirTransactions = propKasirTransactions ?? state.invoices;
  const purchaseOrders = propPurchaseOrders ?? state.purchaseOrders;
  const inboundDrops = propInboundDrops ?? state.inboundDrops;

  type ManagerTab =
    | 'charts'
    | 'sla'
    | 'asset'
    | 'performance'
    | 'procurement'
    | 'promo_engine'
    | 'price_revisions'
    | 'opname_reconciliation'
    | 'sales_targets'
    | 'noo_approval'
    | 'finance_approval';
  const [activeTab, setActiveTab] = useState<ManagerTab>('charts');
  const [performanceSubView, setPerformanceSubView] = useState<'matrix' | 'maintenance'>('maintenance');
  const [fleetFixedCosts, setFleetFixedCosts] = useState(() => loadFleetFixedCosts());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isAiAdvisorModalOpen, setIsAiAdvisorModalOpen] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncFleetCosts = () => setFleetFixedCosts(loadFleetFixedCosts());
    window.addEventListener(FLEET_COSTS_UPDATED_EVENT, syncFleetCosts);
    window.addEventListener('storage', syncFleetCosts);
    return () => {
      window.removeEventListener(FLEET_COSTS_UPDATED_EVENT, syncFleetCosts);
      window.removeEventListener('storage', syncFleetCosts);
    };
  }, []);

  const [stockOpnameRecords, setStockOpnameRecords] = useState<StockOpnameRecord[]>([]);
  const [salesTargets, setSalesTargets] = useState<SalesTargetRecord[]>([]);
  const [pendingNooCount, setPendingNooCount] = useState<number>(0);
  const [financeStoreRev, setFinanceStoreRev] = useState<number>(0);

  useEffect(() => {
    const bump = () => setFinanceStoreRev((n) => n + 1);
    window.addEventListener(FINANCE_STORE_UPDATED_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(FINANCE_STORE_UPDATED_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const pendingFinanceCount = useMemo(() => {
    const apBills = loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills);
    const closedPeriods = loadFinanceArray<ClosedPeriodRecord>(FINANCE_STORAGE_KEYS.closedPeriods);
    return countPendingFinanceApprovals({
      pettyCashList: state.pettyCashList || [],
      journalEntries: state.journalEntries || [],
      apBills,
      closedPeriods,
    }).total;
  }, [state.pettyCashList, state.journalEntries, financeStoreRev]);

  // Form target sales state
  const [targetPeriodMonth, setTargetPeriodMonth] = useState('2026-12');
  const [targetFormEmpId, setTargetFormEmpId] = useState('');
  const [targetOmzetInput, setTargetOmzetInput] = useState(50000000);
  const [targetEcInput, setTargetEcInput] = useState(40);
  const [targetCommRateInput, setTargetCommRateInput] = useState(2.0);

  useEffect(() => {
    void loadStockOpnames().then((res) => setStockOpnameRecords(res));
    void loadSalesTargets().then((res) => setSalesTargets(res));
    const checkNoo = async () => {
      const list = await loadDistOutletsFromStore();
      setPendingNooCount(list.filter((o) => o.noo_status === 'PENDING_APPROVAL').length);
    };
    void checkNoo();

    const onOpnameUpdate = () => {
      void loadStockOpnames().then((res) => setStockOpnameRecords(res));
    };
    const onTargetUpdate = () => {
      void loadSalesTargets().then((res) => setSalesTargets(res));
    };
    const onNooUpdate = () => {
      void checkNoo();
    };

    window.addEventListener(STOCK_OPNAMES_UPDATED_EVENT, onOpnameUpdate);
    window.addEventListener(SALES_TARGETS_UPDATED_EVENT, onTargetUpdate);
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onNooUpdate);
    return () => {
      window.removeEventListener(STOCK_OPNAMES_UPDATED_EVENT, onOpnameUpdate);
      window.removeEventListener(SALES_TARGETS_UPDATED_EVENT, onTargetUpdate);
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onNooUpdate);
    };
  }, []);

  const handleApproveOpname = async (rec: StockOpnameRecord) => {
    const nextProducts = products.map((p) => {
      const matchedItem = rec.items.find((it) => it.productId === p.id);
      if (matchedItem) {
        return {
          ...p,
          stock: matchedItem.physicalQty,
          stock_warehouse: matchedItem.physicalQty,
        };
      }
      return p;
    });
    dispatch({ type: 'SET_PRODUCTS', payload: nextProducts });

    const updatedRecord: StockOpnameRecord = {
      ...rec,
      status: 'DISETUJUI',
      approvedBy: 'Executive Manager',
      approvedAt: new Date().toISOString(),
    };
    await saveStockOpnameRecord(updatedRecord);

    try {
      await distIndexedDB.saveRecord('dist_audit_logs', {
        id: 'audit_so_' + Date.now(),
        action: 'STOCK_OPNAME_APPROVED',
        details: `Menyetujui Stock Opname Rekonsiliasi ${rec.opnameNumber} — Stok sistem disesuaikan dengan fisik gudang.`,
        timestamp: new Date().toISOString(),
      });
    } catch {}

    showToast(`✓ Rekonsiliasi Stock Opname ${rec.opnameNumber} disetujui & stok sistem berhasil di-adjust!`);
  };

  const handleRecountOpname = async (rec: StockOpnameRecord) => {
    const updatedRecord: StockOpnameRecord = {
      ...rec,
      status: 'DIHITUNG_ULANG',
      approvedBy: 'Executive Manager',
      approvedAt: new Date().toISOString(),
    };
    await saveStockOpnameRecord(updatedRecord);
    showToast(`⚠️ Stock Opname ${rec.opnameNumber} dikembalikan untuk Hitung Ulang (Blind Count ulang).`);
  };

  // Deteksi Realtime Produk Stok Kritis (Threshold <= 30%) untuk Ticker Khusus Executive Manager
  const marqueeInfo = useMemo(() => {
    return generateMarqueeWarningText(products);
  }, [products]);

  // Toggle Pemilah Omzet Eksekutif dinamis dari kategori produk di Master SKU
  const [execOmzetFilter, setExecOmzetFilter] = useState<string>('SEMUA');

  const formatSegmentLabel = (rawCat: string): string => {
    const clean = rawCat.trim();
    if (!clean) return 'Lainnya';
    return clean.replace(/_/g, ' ');
  };

  // Hanya hitung order yang belum memiliki faktur resmi di Kasir & bukan antrean PO awal (hindari double-counting)
  const unsettledDirectOrders = useMemo(() => {
    return orders.filter(
      (o) =>
        !o.isKasirSettled &&
        o.deliveryStatus !== 'PO Toko Terverifikasi' &&
        o.status !== 'PO Toko Terverifikasi'
    );
  }, [orders]);

  const dynamicSegmentCategories = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      const cat = (p.category || p.parentCategory || '').trim();
      if (cat && !map.has(cat)) {
        map.set(cat, formatSegmentLabel(cat));
      }
    });
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [products]);

  const segmentedExecRevenue = useMemo(() => {
    const buckets: Record<string, number> = { SEMUA: 0 };

    const addToBucket = (catKey: string, amount: number) => {
      if (!amount) return;
      const key = catKey.trim() || 'Lainnya';
      buckets[key] = (buckets[key] || 0) + amount;
      buckets.SEMUA += amount;
    };

    unsettledDirectOrders.forEach((o) => {
      if (o.orderItems && o.orderItems.length > 0) {
        o.orderItems.forEach((oi) => {
          const prod = products.find((p) => p.id === oi.productId);
          const cat = (prod?.category || prod?.parentCategory || 'Lainnya').trim();
          const sub = oi.subtotal || (oi.qty * (oi.price || 0));
          addToBucket(cat, sub);
        });
      } else {
        addToBucket('Lainnya', o.totalAmount || 0);
      }
    });

    kasirTransactions.forEach((k) => {
      if (k.cartItems && k.cartItems.length > 0) {
        k.cartItems.forEach((it) => {
          const prod = products.find((p) => p.id === it.productId);
          const cat = (prod?.category || it.parentCategory || prod?.parentCategory || 'Lainnya').trim();
          const sub = it.subtotal || (it.qty * it.unitPrice);
          addToBucket(cat, sub);
        });
      } else {
        addToBucket('Lainnya', k.totalAmount || 0);
      }
    });

    return buckets;
  }, [unsettledDirectOrders, kasirTransactions, products]);

  const currentExecOmzet = segmentedExecRevenue[execOmzetFilter] ?? 0;

  // Auto-Scroll ke bagian atas saat ExecutiveManagerView dibuka atau tab navigasi berganti
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }
  }, [activeTab]);

  // Petty Cash State from Centralized OmniFlow Store (read-only for Executive charts & AI Advisor)
  const pettyCashList = state.pettyCashList;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // -------------------------------------------------------------
  // TAB 1: AUDIT LABA RUGI & KEUANGAN DETAIL (CALCULATIONS)
  // -------------------------------------------------------------
  const pnlData = useMemo(() => {
    // 1. Gross Revenue (Omzet Kotor) - 100% sinkron dengan Faktur Kasir + Order langsung non-faktur
    const unsettledOrderOmzet = unsettledDirectOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const kasirOmzet = kasirTransactions.reduce((sum, k) => sum + (k.totalAmount || 0), 0);
    const grossRevenue = unsettledOrderOmzet + kasirOmzet;

    // Revenue Breakdown (Galon 19L vs Dus/Karton Kemasan)
    let revenueGallon = 0;
    let revenueDus = 0;
    unsettledDirectOrders.forEach((o) => {
      const itemsStr = (o.items || '').toLowerCase();
      if (itemsStr.includes('dus') || itemsStr.includes('botol') || itemsStr.includes('karton') || itemsStr.includes('vit 600') || itemsStr.includes('330ml')) {
        const estDus = Math.round((o.totalAmount || 0) * 0.35);
        revenueDus += estDus;
        revenueGallon += (o.totalAmount || 0) - estDus;
      } else {
        revenueGallon += o.totalAmount || 0;
      }
    });
    kasirTransactions.forEach((k) => {
      if (k.cartItems && k.cartItems.length > 0) {
        k.cartItems.forEach((it) => {
          const sub = it.subtotal || it.qty * it.unitPrice;
          const lowName = (it.name || '').toLowerCase();
          if (lowName.includes('galon') || lowName.includes('gallon') || lowName.includes('19l') || lowName.includes('15l')) {
            revenueGallon += sub;
          } else {
            revenueDus += sub;
          }
        });
      } else {
        revenueGallon += k.totalAmount || 0;
      }
    });

    if (revenueGallon === 0 && revenueDus === 0 && grossRevenue > 0) {
      revenueGallon = Math.round(grossRevenue * 0.85);
      revenueDus = Math.round(grossRevenue * 0.15);
    }

    // 2. Total HPP (Cost of Goods Sold) - tanpa double-counting
    let totalHpp = 0;
    let hppGallon = 0;
    let hppDus = 0;

    unsettledDirectOrders.forEach((ord) => {
      const matchedProd = products.find((p) => ord.items?.toLowerCase().includes(p.name.toLowerCase()));
      const hppPerUnit = matchedProd?.hpp || 15500;
      const qty = (ord.totalGalon || 0) + (ord.totalKoli || 0) || 1;
      const lineHpp = qty * hppPerUnit;
      totalHpp += lineHpp;
      if ((ord.totalKoli || 0) > (ord.totalGalon || 0)) hppDus += lineHpp;
      else hppGallon += lineHpp;
    });

    kasirTransactions.forEach((trx) => {
      if (trx.cartItems && Array.isArray(trx.cartItems) && trx.cartItems.length > 0) {
        trx.cartItems.forEach((it) => {
          const prod = products.find((p) => p.id === it.productId || p.name.toLowerCase() === it.name.toLowerCase());
          const unitHpp = prod?.hpp || Math.round((it.unitPrice || 15000) * 0.78);
          const lineHpp = it.qty * unitHpp;
          totalHpp += lineHpp;
          const lowName = (it.name || '').toLowerCase();
          if (lowName.includes('galon') || lowName.includes('gallon') || lowName.includes('19l') || lowName.includes('15l')) {
            hppGallon += lineHpp;
          } else {
            hppDus += lineHpp;
          }
        });
      } else {
        const est = Math.round((trx.totalAmount || 0) * 0.78);
        totalHpp += est;
        hppGallon += est;
      }
    });

    if (totalHpp === 0 && grossRevenue > 0) {
      totalHpp = Math.round(grossRevenue * 0.78);
      hppGallon = Math.round(totalHpp * 0.85);
      hppDus = totalHpp - hppGallon;
    }

    // 3. Gross Profit (Laba Kotor)
    const grossProfit = Math.max(0, grossRevenue - totalHpp);
    const grossMarginPct = grossRevenue > 0 ? Math.round((grossProfit / grossRevenue) * 100) : 0;

    // 4. Kas Kecil Breakdown (Real Data dari Petty Cash)
    const approvedPetty = pettyCashList.filter((it) => it.status === 'DISETUJUI');
    const fuelCost = approvedPetty.filter((it) => it.category === 'BBM Armada').reduce((s, it) => s + it.amount, 0);
    const driverMealCost = approvedPetty.filter((it) => it.category === 'Uang Makan / Jalan Supir').reduce((s, it) => s + it.amount, 0);
    const suppliesCost = approvedPetty.filter((it) => it.category === 'Pembelian Tisu / Segel Galon').reduce((s, it) => s + it.amount, 0);
    const repairCost = approvedPetty.filter((it) => it.category === 'Tambal Ban & Servis Ringan').reduce((s, it) => s + it.amount, 0);
    const maintenanceCost = approvedPetty.filter((it) => it.category === 'Maintenance Mesin Cuci / Filter').reduce((s, it) => s + it.amount, 0);
    const othersCost = approvedPetty.filter((it) => it.category === 'Operasional Depo Lainnya').reduce((s, it) => s + it.amount, 0);
    const totalPettyCash = approvedPetty.reduce((s, it) => s + it.amount, 0);

    // 5. Operating Expenses (Beban Operasional) - sinkron dengan real komisi ritase HRD
    const commissionCost = employees.reduce((sum, e) => sum + (e.dailyCommission || 0), 0);
    const utilityDepoCost = 0; // Listrik, air, depresiasi mesin cuci
    const totalOpex = commissionCost + totalPettyCash + utilityDepoCost;

    // 6. Net Profit (Estimasi Laba Bersih)
    const netProfit = grossProfit - totalOpex;
    const netMarginPct = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 100) : 0;

    // 7. Real Cashflow Harian (hanya faktur berstatus Lunas + pelunasan piutang real-time)
    const isPaidTx = (k: KasirTransaction) =>
      k.paymentStatus === 'Lunas' || (!k.paymentStatus && !/tempo|hutang/i.test(k.paymentMethod || ''));
    const paidTxs = kasirTransactions.filter(isPaidTx);

    const cashInflowCash = paidTxs.filter((k) => /tunai/i.test(k.paymentMethod || '')).reduce((s, k) => s + (k.totalAmount || 0), 0);
    const cashInflowTransfer = paidTxs.filter((k) => /transfer/i.test(k.paymentMethod || '')).reduce((s, k) => s + (k.totalAmount || 0), 0);
    const cashInflowQris = paidTxs.filter((k) => /qris/i.test(k.paymentMethod || '')).reduce((s, k) => s + (k.totalAmount || 0), 0);
    const cashInflowReceivables = state.dailyReconciliationAddedCash || 0;
    const totalCashInflow = cashInflowCash + cashInflowTransfer + cashInflowQris + cashInflowReceivables;

    const cashOutflowPettyCash = totalPettyCash;
    const cashOutflowCommission = commissionCost;
    const cashOutflowPoProcurement = purchaseOrders
      .filter((po) => po.status === 'SELESAI' || po.status === 'Disetujui (Menunggu Pengiriman Pabrik)')
      .reduce((s, po) => s + (po.totalAmount || 0), 0);
    const totalCashOutflow = cashOutflowPettyCash + cashOutflowCommission + cashOutflowPoProcurement;
    const netCashflow = totalCashInflow - (cashOutflowPettyCash + cashOutflowCommission);

    // 8. Neraca Piutang Ringkas (100% sinkron dengan piutang aktif)
    const activeReceivables = receivables.filter((r) => r.status !== 'LUNAS' && (r.amount || 0) > 0);
    const totalReceivables = activeReceivables.reduce((s, r) => s + (r.amount || 0), 0);
    const overdueReceivables = activeReceivables
      .filter((r) => r.status === 'Lewat Tempo')
      .reduce((s, r) => s + (r.amount || 0), 0);
    const currentReceivables = Math.max(0, totalReceivables - overdueReceivables);
    const collectibilityRatioPct = totalReceivables > 0 ? Math.round((currentReceivables / totalReceivables) * 100) : 0;

    return {
      grossRevenue,
      totalRevenue: grossRevenue,
      revenueGallon,
      revenueDus,
      totalHpp,
      hppGallon,
      hppDus,
      grossProfit,
      grossMarginPct,
      driverCommissionCost: commissionCost,
      pettyCashBreakdown: {
        fuelCost,
        driverMealCost,
        suppliesCost,
        repairCost,
        maintenanceCost,
        othersCost,
        totalPettyCash,
      },
      utilityCost: utilityDepoCost,
      totalOpex,
      netProfit,
      netMarginPct,
      // Cashflow
      cashInflowCash,
      cashInflowTransfer,
      cashInflowQris,
      cashInflowReceivables,
      totalCashInflow,
      cashOutflowPettyCash,
      cashOutflowCommission,
      cashOutflowPoProcurement,
      totalCashOutflow,
      netCashflow,
      // Piutang
      currentReceivables,
      overdueReceivables,
      totalReceivables,
      collectibilityRatioPct,
      receivablesList: activeReceivables,
    };
  }, [unsettledDirectOrders, kasirTransactions, products, pettyCashList, receivables, employees, purchaseOrders, state.dailyReconciliationAddedCash]);

  // -------------------------------------------------------------
  // TAB 2: AUDIT STOK & SUSUT ASET (DATA & CALCULATIONS)
  // -------------------------------------------------------------
  const assetData = useMemo(() => {
    const brandBreakdown: Array<{
      brand: string;
      totalAsset: number;
      filled: number;
      emptyInDepo: number;
      loanedToStores: number;
      damaged: number;
      turnoverDays: number;
      turnoverRate: string;
      color: string;
    }> = [];

    const totalPopulation = 0;
    const totalFilled = 0;
    const totalEmptyDepo = 0;
    const totalLoaned = 0;
    const totalDamaged = 0;
    const estimatedLossRp = 0;
    const overdueStores: Array<{
      id: string;
      storeName: string;
      phone: string;
      daysHeld: number;
      emptyGallonsHeld: number;
      brand: string;
      depositHeld: number;
      address: string;
    }> = [];

    return {
      brandBreakdown,
      totalPopulation,
      totalFilled,
      totalEmptyDepo,
      totalLoaned,
      totalDamaged,
      estimatedLossRp,
      overdueStores,
    };
  }, []);

  // -------------------------------------------------------------
  // TAB 3: KINERJA KARYAWAN & ARMADA (KPI & PRODUCTIVITY — REAL HRD & ARMADA SYNC)
  // -------------------------------------------------------------
  const employeePerformance = useMemo(() => {
    const driverEmployees = employees.filter((e) => isDriverRole(e.role));
    return driverEmployees.map((emp) => {
      const matchedArmada = armadaList.find(
        (a) =>
          (emp.assignedArmada && a.plateNumber && emp.assignedArmada.includes(a.plateNumber)) ||
          namesMatchDriver(a.driverName, emp.name)
      );
      const driverOrders = orders.filter(
        (o) =>
          o.assignedDriverId === emp.id ||
          (matchedArmada && o.vehicleId === matchedArmada.id) ||
          namesMatchDriver(o.driver || '', emp.name)
      );
      const deliveredOrders = driverOrders.filter(
        (o) => o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI'
      );
      const inRouteOrders = driverOrders.filter(
        (o) => o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR'
      );
      const queuedOrdersCount = Math.max(0, driverOrders.length - deliveredOrders.length - inRouteOrders.length);
      const gallonsDelivered = deliveredOrders.reduce((s, o) => s + (o.totalGalon || 0), 0);
      const casesDelivered = deliveredOrders.reduce((s, o) => s + (o.totalKoli || 0), 0);
      const ritase = emp.totalTripsToday || 0;
      const totalCommissionToday = emp.dailyCommission || 0;
      const vehicleLabel = matchedArmada
        ? `${matchedArmada.vehicleType} (${matchedArmada.plateNumber})`
        : emp.assignedArmada || 'Armada Depo';

      const matchedFixedCost = fleetFixedCosts.find(
        (f) =>
          (matchedArmada?.plateNumber &&
            normalizePlate(f.plateNumber) === normalizePlate(matchedArmada.plateNumber)) ||
          (emp.assignedArmada &&
            normalizePlate(emp.assignedArmada).includes(normalizePlate(f.plateNumber)))
      );
      const isWorkshopUnit =
        matchedArmada?.status === 'Servis' || matchedFixedCost?.operationalStatus === 'Servis';

      let liveStatus = 'Standby Depo';
      if (isWorkshopUnit) {
        liveStatus = 'Tidak Aktif / Bengkel';
      } else if (emp.attendanceStatus !== 'Hadir') {
        liveStatus = `Off / ${emp.attendanceStatus}`;
      } else if (inRouteOrders.length > 0) {
        liveStatus = `Sedang Mengantar (${inRouteOrders.length} SJ • ${matchedArmada?.currentLoadKoli ?? matchedArmada?.currentLoad ?? 0} Koli)`;
      } else if (ritase > 0) {
        liveStatus = `Siap Muat (${ritase} Rit Selesai)`;
      }

      const realSuccessRate =
        driverOrders.length > 0
          ? Math.round((deliveredOrders.length / driverOrders.length) * 100)
          : 0;

      return {
        driverId: emp.id,
        name: emp.name,
        role: emp.role,
        vehicle: vehicleLabel,
        ritase,
        totalOrders: driverOrders.length,
        deliveredCount: deliveredOrders.length,
        inRouteCount: inRouteOrders.length,
        queuedCount: queuedOrdersCount,
        gallonsDelivered,
        casesDelivered,
        avgDropSpeedMinutes: matchedArmada?.vehicleType?.toLowerCase().includes('viar') ? 14 : 20,
        successRatePct: realSuccessRate,
        totalCommissionToday,
        fuelCostToday: ritase > 0 ? ritase * 35000 : 0,
        fuelEfficiency: matchedArmada?.vehicleType?.toLowerCase().includes('viar') ? '3.1 Koli/Km' : '2.6 Koli/Km',
        status: liveStatus,
        isWorkshopUnit,
        rating: ritase >= 2 ? 4.9 : ritase === 1 ? 4.8 : 4.7,
      };
    });
  }, [employees, armadaList, orders, fleetFixedCosts]);

  const slaSummary = useMemo(() => {
    const totalOrders = orders.length;
    const deliveredOrders = orders.filter(
      (o) => o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI'
    ).length;
    const inRouteOrders = orders.filter(
      (o) => o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR'
    ).length;
    const queuedOrders = Math.max(0, totalOrders - deliveredOrders - inRouteOrders);
    const slaPct = totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0;
    const workshopUnits = armadaList.filter((a) => {
      const fixedMatch = fleetFixedCosts.find(
        (f) => normalizePlate(f.plateNumber) === normalizePlate(a.plateNumber)
      );
      return a.status === 'Servis' || fixedMatch?.operationalStatus === 'Servis';
    });
    return {
      totalOrders,
      deliveredOrders,
      inRouteOrders,
      queuedOrders,
      slaPct,
      workshopUnits,
    };
  }, [orders, armadaList, fleetFixedCosts]);

  const updatePOs = (updated: PurchaseOrderItem[]) => {
    if (onUpdatePurchaseOrders) {
      onUpdatePurchaseOrders(updated);
    } else {
      dispatch({ type: 'SET_PURCHASE_ORDERS', payload: updated });
    }
  };

  // State Otorisasi & Approval PO Pabrik
  const [pinModalPo, setPinModalPo] = useState<PurchaseOrderItem | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [rejectModalPo, setRejectModalPo] = useState<PurchaseOrderItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [printModalPo, setPrintModalPo] = useState<PurchaseOrderItem | null>(null);

  // Filter antrean PO yang menunggu approval manajer
  const pendingApprovalPOs = useMemo(() => {
    return purchaseOrders.filter((po) => po.status === 'Menunggu Approval Manager');
  }, [purchaseOrders]);

  const pendingApprovalCount = pendingApprovalPOs.length;

  const handleOpenPinModal = (po: PurchaseOrderItem) => {
    setPinModalPo(po);
    setPinInput('');
    setPinError(null);
  };

  const handleConfirmApproval = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalPo) return;
    if (pinInput.trim() !== '1234') {
      setPinError('PIN Salah! Masukkan PIN Otorisasi Manajer yang valid (Default: 1234).');
      return;
    }

    const nowFormatted = new Date().toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WITA';

    const updated = purchaseOrders.map((p) =>
      p.id === pinModalPo.id
        ? {
            ...p,
            status: 'Disetujui (Menunggu Pengiriman Pabrik)' as const,
            approvedBy: 'Executive Manager',
            approvedAt: nowFormatted,
          }
        : p
    );

    updatePOs(updated);
    showToast(`✓ PO #${pinModalPo.poNumber} Berhasil Disetujui! Status: Disetujui (Menunggu Pengiriman Pabrik)`);
    setPinModalPo(null);
    setPinInput('');
    setPinError(null);
  };

  const handleOpenRejectModal = (po: PurchaseOrderItem) => {
    setRejectModalPo(po);
    setRejectReason('');
  };

  const handleConfirmReject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalPo) return;

    const updated = purchaseOrders.map((p) =>
      p.id === rejectModalPo.id
        ? {
            ...p,
            status: 'Ditolak' as const,
            rejectionReason: rejectReason.trim() || 'Ditolak oleh Executive Manager',
          }
        : p
    );

    updatePOs(updated);
    showToast(`✕ PO #${rejectModalPo.poNumber} Ditolak.`);
    setRejectModalPo(null);
    setRejectReason('');
  };

  const handleSendPoWA = (po: PurchaseOrderItem) => {
    const supplierPhone = '6281122334455';
    const itemsText = po.items
      .map(
        (it, idx) =>
          `  ${idx + 1}. *${it.productName}*: ${it.orderQty} ${it.unit} @ Rp ${it.unitPrice.toLocaleString('id-ID')} (Sub: Rp ${it.subtotal.toLocaleString('id-ID')})`
      )
      .join('\n');

    const message =
      `*SURAT PESANAN RESTOCK RESMI (PURCHASE ORDER)*\n` +
      `-------------------------------------------------\n` +
      `*No. PO:* ${po.poNumber}\n` +
      `*Tanggal:* ${po.date}\n` +
      `*Kepada Yth. Supplier / Prinsipal:* *${po.supplier}*\n` +
      `*Gudang Pemesan:* Pusat Distribusi B2B\n\n` +
      `Dengan hormat, Manajemen Gudang menerbitkan Surat Pesanan Restock resmi:\n\n` +
      `${itemsText}\n\n` +
      `*Total Nilai PO:* Rp ${po.totalAmount.toLocaleString('id-ID')}\n` +
      `*Status:* DISETUJUI EXECUTIVE MANAGER (Valid & Siap Diterima di Gudang)\n` +
      `*Catatan Gudang:* ${po.notes || 'Mohon konfirmasi nomor plat armada truk & jadwal bongkar muat'}\n` +
      `-------------------------------------------------\n` +
      `Mohon segera diproses dan kirimkan konfirmasi jadwal kedatangan (ETA). Terima kasih! 🙏📦`;

    window.open(`https://wa.me/${supplierPhone}?text=${encodeURIComponent(message)}`, '_blank');
  };

  const generatePoNumber = () =>
    `PO/JACS/${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}/${Math.floor(1000 + Math.random() * 9000)}`;

  // State Form Terbitkan PO Cepat (Inline Form)
  const [poForm, setPoForm] = useState({
    poNumber: '',
    supplier: '',
    productId: '',
    productName: '',
    qty: 0,
    unitPrice: 0,
    etaNote: '',
  });

  // State Modal Otoritas PO Resmi Pabrik oleh Manager (Triggered via [Form PO ->])
  const [isDirectPoModalOpen, setIsDirectPoModalOpen] = useState(false);
  const [directPoForm, setDirectPoForm] = useState({
    poNumber: '',
    supplier: '',
    productId: '',
    productName: '',
    unit: 'Dus',
    qty: 0,
    unitPrice: 0,
    estimatedCost: 0,
    etaNote: '',
    notes: 'PO Resmi Diterbitkan oleh Executive Manager',
  });

  const handleOpenDirectPoModal = (d: StockWarningDetail) => {
    const generatedPoNum = generatePoNumber();
    const unitHpp = Number(d.product.hpp || 0);
    const qty = d.restockRecommendedQty || 0;
    const estCost = d.estimatedCostRp || (qty * unitHpp);

    setDirectPoForm({
      poNumber: generatedPoNum,
      supplier: d.product.supplier || '',
      productId: d.product.id,
      productName: d.product.name,
      unit: d.product.unit || 'Dus',
      qty: qty,
      unitPrice: unitHpp,
      estimatedCost: estCost,
      etaNote: `Prioritas Drop Truk Supplier / Prinsipal: Besok Pagi 08:00 WITA (Sisa Stok ${d.remainingPct}%)`,
      notes: `PO Resmi Diterbitkan oleh Manager (Buffer 100% - Stok Sisa ${d.remainingPct}%)`,
    });
    setIsDirectPoModalOpen(true);
  };

  const handleSelectDirectSku = (prodId: string) => {
    const prod = products?.find((p) => p.id === prodId);
    if (!prod) return;
    const unitHpp = Number(prod.hpp || 0);
    const newCost = directPoForm.qty * unitHpp;
    setDirectPoForm((prev) => ({
      ...prev,
      productId: prod.id,
      productName: prod.name,
      unit: prod.unit || 'Dus',
      supplier: prod.supplier || prev.supplier,
      unitPrice: unitHpp,
      estimatedCost: newCost,
    }));
  };

  const handleChangeDirectQty = (qty: number) => {
    const val = Math.max(1, qty);
    const newCost = val * directPoForm.unitPrice;
    setDirectPoForm((prev) => ({
      ...prev,
      qty: val,
      estimatedCost: newCost,
    }));
  };

  const handlePublishDirectPO = (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(directPoForm.estimatedCost) || (directPoForm.qty * directPoForm.unitPrice);
    const selectedProd = products?.find((p) => p.id === directPoForm.productId);

    const nowFormatted = new Date().toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WITA';

    const newPO: PurchaseOrderItem = {
      id: `PO-${Date.now().toString().slice(-4)}`,
      poNumber: directPoForm.poNumber.trim() || `PO/JACS/${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().slice(0, 10),
      supplier: directPoForm.supplier.trim() || 'Supplier / Prinsipal',
      items: [
        {
          productId: directPoForm.productId || 'SKU-PO',
          productName: directPoForm.productName,
          currentStock: selectedProd?.stock || 0,
          recommendedQty: directPoForm.qty,
          orderQty: directPoForm.qty,
          unit: directPoForm.unit || 'Dus',
          unitPrice: directPoForm.qty > 0 ? Math.round(total / directPoForm.qty) : directPoForm.unitPrice,
          subtotal: total,
        },
      ],
      totalAmount: total,
      status: 'PO Diterbitkan - Menunggu Kiriman Pabrik',
      etaNote: directPoForm.etaNote,
      notes: directPoForm.notes,
      approvedBy: 'Executive Manager',
      approvedAt: nowFormatted,
    };

    const updated = [newPO, ...purchaseOrders];
    updatePOs(updated);
    showToast(`✓ PO Resmi Supplier / Prinsipal #${newPO.poNumber} Berhasil Diterbitkan! Status: PO Diterbitkan - Menunggu Kiriman Supplier / Prinsipal`);
    setIsDirectPoModalOpen(false);
  };

  const handleCreatePO = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = poForm.supplier.trim();
    const productName = poForm.productName.trim();
    const qty = Number(poForm.qty) || 0;
    const unitPrice = Number(poForm.unitPrice) || 0;
    if (!supplier || !productName || qty <= 0 || unitPrice <= 0) {
      showToast('Lengkapi supplier, nama produk, jumlah, dan harga beli PO terlebih dahulu.');
      return;
    }
    const total = qty * unitPrice;
    const nowFormatted = new Date().toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WITA';

    const matchedProduct = products?.find(
      (p) => p.id === poForm.productId || p.name.toLowerCase() === productName.toLowerCase()
    );
    const newPoNumber = poForm.poNumber.trim() || generatePoNumber();

    const newPO: PurchaseOrderItem = {
      id: `PO-${Date.now().toString().slice(-6)}`,
      poNumber: newPoNumber,
      date: new Date().toISOString().slice(0, 10),
      supplier,
      items: [
        {
          productId: matchedProduct?.id || poForm.productId || 'SKU-PO',
          productName,
          currentStock: matchedProduct?.stock || 0,
          recommendedQty: qty,
          orderQty: qty,
          unit: matchedProduct?.unit || 'Dus',
          unitPrice,
          subtotal: total,
        },
      ],
      totalAmount: total,
      status: 'PO Diterbitkan - Menunggu Kiriman Pabrik',
      etaNote: poForm.etaNote.trim(),
      notes: 'Penerbitan Kontrak Pengadaan Eksekutif',
      approvedBy: 'Executive Manager',
      approvedAt: nowFormatted,
    };
    const updated = [newPO, ...purchaseOrders];
    updatePOs(updated);
    setPoForm({
      poNumber: '',
      supplier: '',
      productId: '',
      productName: '',
      qty: 0,
      unitPrice: 0,
      etaNote: '',
    });
    showToast(`✓ PO #${newPO.poNumber} Berhasil Diterbitkan ke ${supplier}!`);
  };

  const handleValidateArrival = (poId: string) => {
    const target = purchaseOrders.find((p) => p.id === poId);
    if (!target) return;

    const updated = purchaseOrders.map((p) =>
      p.id === poId ? { ...p, status: 'SELESAI' as const } : p
    );
    updatePOs(updated);

    // Update circulation in centralized store
    if (gallonCirculation.length > 0) {
      const addedQty = target.items.reduce((s, it) => s + it.orderQty, 0);
      const updatedCirc = gallonCirculation.map((g, idx) =>
        idx === 0 ? { ...g, filled: g.filled + addedQty, empty: Math.max(0, g.empty - addedQty) } : g
      );
      if (onUpdateGallonCirculation) {
        onUpdateGallonCirculation(updatedCirc);
      } else {
        dispatch({ type: 'SET_GALLON_CIRCULATION', payload: updatedCirc });
      }
    }

    showToast(`🎉 Validasi Bongkar Muat Selesai! Stok barang dari ${target.supplier} resmi masuk ke gudang.`);
  };

  const handleSendOverdueWarningWA = (store: any) => {
    const text = `Halo Yth. *${store.storeName}*,\n\nKami dari Manajemen Gudang ingin mengonfirmasi bahwa saat ini tercatat ada *${store.emptyGallonsHeld} Unit / Aset Kosong (${store.brand})* yang tertahan selama *${store.daysHeld} hari* di lokasi Anda.\n\nMohon bantuannya untuk menyiapkan penarikan unit / aset kosong tersebut agar tidak terkena denda selisih saldo deposit aset. Terima kasih! 🙏`;
    const cleanPhone = store.phone.replace(/\D/g, '').replace(/^0/, '62');
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Rekomendasi Restock PO Supplier / Prinsipal Realtime: Urutkan produk <= 30% di paling atas (critical <= 10% dahulu)
  const restockRecommendations = useMemo(() => {
    if (!products || products.length === 0) return [];
    const details = products.map(calculateStockWarning);
    return [...details].sort((a, b) => {
      const order = { critical: 0, warning: 1, safe: 2 };
      if (order[a.status] !== order[b.status]) {
        return order[a.status] - order[b.status];
      }
      return a.remainingPct - b.remainingPct;
    });
  }, [products]);

  const [isRestockAccordionOpen, setIsRestockAccordionOpen] = useState(true);

  const handleSendWhatsAppPOFromManager = (d: StockWarningDetail) => {
    const supplierPhone = d.product.supplierContact || '081122334455';
    const cleanPhone = supplierPhone.replace(/\D/g, '').replace(/^0/, '62');
    const poNumber = `PO-${Date.now().toString().slice(-6)}`;
    const text =
      `*SURAT PESANAN RESTOCK (PURCHASE ORDER)*\n` +
      `Nomor PO: #${poNumber}\n` +
      `Kepada: *${d.product.supplier || 'Supplier / Prinsipal Terdaftar'}* (Sales PIC Supplier)\n` +
      `Dari: OmniFlow Hub Logistik & Distribusi\n` +
      `----------------------------------------\n` +
      `Mohon konfirmasi dan proses pesanan restock gudang:\n` +
      `• *Produk:* ${d.product.name} [SKU: ${d.product.id}]\n` +
      `• *Sisa Stok Gudang:* ${d.currentStock} ${d.product.unit} (Sisa ${d.remainingPct}%, Status: ${d.status === 'critical' ? 'KRITIS' : 'MENIPIS'})\n` +
      `• *Kuantitas Order:* *${d.restockRecommendedQty} ${d.product.unit}* (Target Buffer 100%)\n` +
      `• *Harga Beli HPP:* Rp ${Number(d.product.hpp || 0).toLocaleString('id-ID')}/${d.product.unit}\n` +
      `• *Estimasi Nilai PO:* Rp ${d.estimatedCostRp.toLocaleString('id-ID')}\n` +
      `----------------------------------------\n` +
      `Mohon jadwal estimasi kedatangan armada pengiriman supplier / prinsipal masuk ke gudang. Terima kasih!`;

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleApplyToPoForm = (d: StockWarningDetail) => {
    setPoForm({
      poNumber: generatePoNumber(),
      supplier: d.product.supplier || '',
      productId: d.product.id,
      productName: d.product.name,
      qty: d.restockRecommendedQty,
      unitPrice: Number(d.product.hpp || 0),
      etaNote: `Restock Darurat Stok ${d.remainingPct}%`,
    });
    showToast(`✓ Data ${d.product.name} dimasukkan ke Form PO`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-3 overflow-hidden text-slate-100 [body.light-theme_&]:text-slate-800">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 border-2 border-rose-500 text-white font-bold text-xs shadow-2xl animate-bounce">
          <CheckCircle2 className="w-4 h-4 text-rose-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* AI Advisor Modal / Drawer */}
      {isAiAdvisorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-5xl max-h-[88vh] bg-slate-900 border-2 border-purple-500/50 rounded-xl shadow-2xl flex flex-col overflow-hidden my-auto text-slate-100">
            <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-purple-900/80 via-slate-900 to-slate-900 border-b border-purple-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-white shadow-lg border border-purple-400/40">
                  <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white tracking-wide">
                    AI Financial & Operational Advisor Sentinel
                  </h3>
                  <p className="text-[11px] text-purple-200/80">
                    Analisis prediktif, anomali kunjungan, rekomendasi bundling, dan Demand Forecasting ROP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAiAdvisorModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              <AiCopilotSentinelPanel
                onNotify={showToast}
                onNavigateTab={(tab) => {
                  setActiveTab(tab as ManagerTab);
                  setIsAiAdvisorModalOpen(false);
                }}
              />
              <ExecutiveAiAdvisor
                orders={orders}
                products={products}
                gallonCirculation={gallonCirculation}
                armadaList={armadaList}
                receivables={receivables}
                kasirTransactions={kasirTransactions}
                pettyCashList={pettyCashList}
                purchaseOrders={purchaseOrders}
                onNavigateTab={(tab) => {
                  setActiveTab(tab as ManagerTab);
                  setIsAiAdvisorModalOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Header Bar Executive Manager — LAJU Fleet Hero Pillow */}
      <div className="hero-pillow px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 relative z-10 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/30 shrink-0">
            <ShieldAlert className="w-5 h-5 text-white force-text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-white force-text-white tracking-tight truncate">
                Executive Manager • Deep Monitoring
              </h2>
              <span className="text-[9px] font-mono font-black px-2 py-0.5 rounded-full bg-white/20 border border-white/30 text-white force-text-white">
                LIVE
              </span>
            </div>
            <p className="text-[11px] text-white/85 force-text-white truncate mt-0.5">
              Ringkasan Bisnis, Armada &amp; Maintenance, SLA Pengiriman, dan Approval Biaya
            </p>
          </div>
        </div>

        {/* AI Advisor & Lock Session */}
        <div className="flex items-center gap-2 relative z-10 shrink-0">
          <button
            type="button"
            onClick={() => setIsAiAdvisorModalOpen(true)}
            className="px-3.5 py-2 rounded-full bg-white/20 hover:bg-white/30 border border-white/35 text-white force-text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 backdrop-blur-sm"
            title="Buka panel konsultasi AI Financial & Operational Advisor"
          >
            <Sparkles className="w-3.5 h-3.5 text-white force-text-white" />
            <span>AI Advisor</span>
          </button>

          <button
            type="button"
            onClick={onLockSession}
            className="px-3.5 py-2 rounded-full bg-slate-950/25 hover:bg-slate-950/40 border border-white/30 text-white force-text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 backdrop-blur-sm"
            title="Kunci sesi manajer dan kembali ke tampilan Beranda"
          >
            <Lock className="w-3.5 h-3.5 text-white force-text-white" />
            <span className="hidden sm:inline">Kunci Sesi</span>
          </button>
        </div>
      </div>

      {/* 1-Row Pillowy Capsule Sub-Navigation (4 Compact Tabs, Zero-Scroll) */}
      {(() => {
        const pendingOpnameCount = stockOpnameRecords.filter(
          (r) => r.status === 'MENUNGGU_REKONSILIASI'
        ).length;

        const secondaryTabIds: ManagerTab[] = [
          'asset',
          'procurement',
          'promo_engine',
          'price_revisions',
          'opname_reconciliation',
          'sales_targets',
          'noo_approval',
        ];
        const isSecondaryTab = secondaryTabIds.includes(activeTab);

        const primaryTabs: Array<{
          id: ManagerTab;
          label: string;
          shortLabel: string;
          icon: React.ComponentType<{ className?: string }>;
          isActive: boolean;
          badgeCount?: number;
        }> = [
          {
            id: 'charts',
            label: 'Ringkasan',
            shortLabel: 'Ringkasan',
            icon: BarChart3,
            isActive: activeTab === 'charts' || isSecondaryTab,
          },
          {
            id: 'performance',
            label: 'Armada & Maintenance',
            shortLabel: 'Armada',
            icon: Wrench,
            isActive: activeTab === 'performance',
            badgeCount: slaSummary.workshopUnits.length > 0 ? slaSummary.workshopUnits.length : 0,
          },
          {
            id: 'sla',
            label: 'SLA Pengiriman',
            shortLabel: 'SLA',
            icon: Truck,
            isActive: activeTab === 'sla',
          },
          {
            id: 'finance_approval',
            label: 'Approval Biaya',
            shortLabel: 'Approval',
            icon: Wallet,
            isActive: activeTab === 'finance_approval',
            badgeCount: pendingFinanceCount,
          },
        ];

        const secondaryTabMeta: Array<{
          id: ManagerTab;
          label: string;
          icon: React.ComponentType<{ className?: string }>;
          badgeCount?: number;
        }> = [
          { id: 'asset', label: 'Sirkulasi Aset', icon: Boxes },
          { id: 'procurement', label: 'Pengadaan PO', icon: Package, badgeCount: pendingApprovalCount },
          { id: 'promo_engine', label: 'Trade Promo', icon: Tags },
          { id: 'price_revisions', label: 'Revisi Harga', icon: Sliders },
          { id: 'opname_reconciliation', label: 'Stock Opname', icon: Scale, badgeCount: pendingOpnameCount },
          { id: 'sales_targets', label: 'Target Sales', icon: TrendingUp },
          { id: 'noo_approval', label: 'Approval NOO', icon: Store, badgeCount: pendingNooCount },
        ];

        const activeSecondaryMeta = secondaryTabMeta.find((item) => item.id === activeTab);

        return (
          <>
            <div
              role="tablist"
              aria-label="Navigasi Executive Manager"
              className="shrink-0 flex items-center gap-1 p-1 rounded-full bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto no-scrollbar"
            >
              {primaryTabs.map((tab) => {
                const TabIcon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={tab.isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 min-w-fit px-3 sm:px-4 py-2 rounded-full text-[11px] sm:text-xs font-bold transition-all duration-200 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      tab.isActive
                        ? 'pillow text-white force-text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1e293b]/80 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <TabIcon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        tab.isActive ? 'text-white force-text-white' : ''
                      }`}
                    />
                    <span className={tab.isActive ? 'text-white force-text-white' : ''}>
                      <span className="sm:hidden">{tab.shortLabel}</span>
                      <span className="hidden sm:inline">{tab.label}</span>
                    </span>
                    {Boolean(tab.badgeCount && tab.badgeCount > 0) && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono font-black leading-none shrink-0 ${
                          tab.id === 'performance'
                            ? tab.isActive
                              ? 'bg-rose-500 text-white force-text-white'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : tab.isActive
                            ? 'bg-white text-blue-700'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {tab.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Content Area */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto pr-1 min-h-0">
              <div key={activeTab} className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
                {/* Back pill when inside secondary module */}
                {isSecondaryTab && activeSecondaryMeta && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setActiveTab('charts')}
                      className="px-3 py-1 rounded-full bg-slate-100 dark:bg-[#1e293b]/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Kembali ke Ringkasan</span>
                    </button>
                    <span className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-1.5">
                      <activeSecondaryMeta.icon className="w-3.5 h-3.5 text-blue-500" />
                      <span>{activeSecondaryMeta.label}</span>
                    </span>
                  </div>
                )}

                {/* Pemilah Omzet compact bar — hanya saat di Ringkasan atau modul terkait omzet */}
                {!['sla', 'performance', 'sales_targets', 'noo_approval', 'finance_approval'].includes(activeTab) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <CircleDollarSign className="w-4 h-4 text-blue-500 shrink-0" />
                      <span className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wide truncate">
                        Omzet Segmen:
                      </span>
                      <span className="text-[11px] font-mono text-blue-700 dark:text-cyan-300 font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30">
                        Rp {currentExecOmzet.toLocaleString('id-ID')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-[#020617]/70 p-0.5 rounded-full border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setExecOmzetFilter('SEMUA')}
                        className={`px-3 py-1 rounded-full transition-all duration-200 active:scale-95 cursor-pointer ${
                          execOmzetFilter === 'SEMUA'
                            ? 'pillow text-white force-text-white font-black'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Semua
                      </button>
                      {dynamicSegmentCategories.map((cat) => (
                        <button
                          key={cat.key}
                          type="button"
                          onClick={() => setExecOmzetFilter(cat.key)}
                          className={`px-3 py-1 rounded-full transition-all duration-200 active:scale-95 cursor-pointer ${
                            execOmzetFilter === cat.key
                              ? 'pillow text-white force-text-white font-black'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* ========================================================
                    TAB 11: APPROVAL MITRA BARU (NOO)
                    ======================================================== */}
                {activeTab === 'noo_approval' && (
                  <NooApprovalPanel onNotify={showToast} />
                )}

                {/* ========================================================
                    TAB 10: APPROVAL KEUANGAN (MAKER-CHECKER)
                    ======================================================== */}
                {activeTab === 'finance_approval' && (
                  <FinanceApprovalPanel onNotify={showToast} />
                )}

                {/* ========================================================
                    TAB 1: RINGKASAN & MODUL LANJUTAN
                    ======================================================== */}
                {activeTab === 'charts' && (
                  <div className="space-y-3">
                    {/* Quick Access Secondary Modules Strip */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {secondaryTabMeta.map((item) => {
                        const ItemIcon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveTab(item.id)}
                            className="card-lift px-3 py-1.5 rounded-full bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/60 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shrink-0"
                          >
                            <ItemIcon className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                            <span>{item.label}</span>
                            {Boolean(item.badgeCount && item.badgeCount > 0) && (
                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-black bg-amber-400 text-slate-950 leading-none">
                                {item.badgeCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <GlowingChartsPanel
                      grossRevenue={pnlData.grossRevenue}
                      totalHpp={pnlData.totalHpp}
                      pettyCashCost={pnlData.pettyCashBreakdown.totalPettyCash}
                      netProfit={pnlData.netProfit}
                      assetStats={{
                        total: assetData.totalPopulation,
                        filled: assetData.totalFilled,
                        emptyInDepo: assetData.totalEmptyDepo,
                        loanedToStores: assetData.totalLoaned,
                        damaged: assetData.totalDamaged,
                        estimatedLossRp: assetData.estimatedLossRp,
                      }}
                    />
                  </div>
                )}

                {/* ========================================================
                    TAB SLA: SLA PENGIRIMAN REAL-DATA
                    ======================================================== */}
                {activeTab === 'sla' && (
                  <div className="space-y-3">
                    {/* 4 KPI Cards */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="card-lift p-3.5 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              Total Sales Order
                            </span>
                            <div className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white mt-0.5">
                              {slaSummary.totalOrders}
                            </div>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              {slaSummary.queuedOrders} menunggu muat
                            </span>
                          </div>
                          <div className="w-9 h-9 rounded-full bg-blue-500/10 ring-4 ring-blue-500/5 flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          </div>
                        </div>
                      </div>

                      <div className="card-lift p-3.5 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              Terkirim / Selesai
                            </span>
                            <div className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                              {slaSummary.deliveredOrders}
                            </div>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Terverifikasi tiba
                            </span>
                          </div>
                          <div className="w-9 h-9 rounded-full bg-emerald-500/10 ring-4 ring-emerald-500/5 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          </div>
                        </div>
                      </div>

                      <div className="card-lift p-3.5 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              Dalam Pengiriman
                            </span>
                            <div className="text-xl sm:text-2xl font-black font-mono text-blue-600 dark:text-cyan-400 mt-0.5">
                              {slaSummary.inRouteOrders}
                            </div>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Aktif di rute hari ini
                            </span>
                          </div>
                          <div className="w-9 h-9 rounded-full bg-cyan-500/10 ring-4 ring-cyan-500/5 flex items-center justify-center shrink-0">
                            <Truck className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                          </div>
                        </div>
                      </div>

                      <div className="card-lift p-3.5 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              Rasio SLA Pengiriman
                            </span>
                            <div className="text-xl sm:text-2xl font-black font-mono text-slate-900 dark:text-white mt-0.5">
                              {slaSummary.slaPct}%
                            </div>
                          </div>
                          <div className="w-9 h-9 rounded-full bg-indigo-500/10 ring-4 ring-indigo-500/5 flex items-center justify-center shrink-0">
                            <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          </div>
                        </div>
                        {/* 20-Block Segmented Progress Bar */}
                        <div className="flex items-center gap-0.5 mt-2.5" aria-label={`SLA ${slaSummary.slaPct}%`}>
                          {Array.from({ length: 20 }).map((_, idx) => {
                            const filled = idx < Math.round((slaSummary.slaPct / 100) * 20);
                            return (
                              <span
                                key={idx}
                                className={`flex-1 h-2 rounded-[2px] ${
                                  filled
                                    ? slaSummary.slaPct >= 80
                                      ? 'bg-emerald-500'
                                      : 'bg-blue-500'
                                    : 'bg-slate-200 dark:bg-[#1e293b]/90'
                                }`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Alert banner when any armada unit is in workshop */}
                    {slaSummary.workshopUnits.length > 0 && (
                      <div className="px-3.5 py-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold">
                          <Wrench className="w-4 h-4 shrink-0" />
                          <span>
                            {slaSummary.workshopUnits.length} unit berstatus Servis / Bengkel otomatis dinonaktifkan di dropdown penugasan SO &amp; Surat Jalan.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('performance');
                            setPerformanceSubView('maintenance');
                          }}
                          className="px-3 py-1 rounded-full bg-rose-600 text-white force-text-white text-[11px] font-bold cursor-pointer hover:bg-rose-500 transition-colors"
                        >
                          Lihat Armada
                        </button>
                      </div>
                    )}

                    {/* SLA per Supir & Armada Table */}
                    <div className="card-lift rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-black text-slate-900 dark:text-white">
                            Kepatuhan SLA per Supir &amp; Armada
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Sinkron real-time dengan Sales Order, Surat Jalan, dan status bengkel armada
                          </p>
                        </div>
                        <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#1e293b]/90 text-slate-700 dark:text-slate-300">
                          {employeePerformance.length} Personel
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 dark:bg-[#020617]/60 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <tr>
                              <th className="px-4 py-2.5">Supir &amp; Armada</th>
                              <th className="px-3 py-2.5 text-center">Total SO</th>
                              <th className="px-3 py-2.5 text-center">Terkirim</th>
                              <th className="px-3 py-2.5 text-center">Dalam Rute</th>
                              <th className="px-3 py-2.5 text-center">Antre</th>
                              <th className="px-3 py-2.5 text-center">SLA %</th>
                              <th className="px-4 py-2.5 text-right">Status Operasional</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {employeePerformance.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                                  Belum ada data supir / armada aktif terdaftar.
                                </td>
                              </tr>
                            ) : (
                              employeePerformance.map((emp) => (
                                <tr
                                  key={emp.driverId}
                                  className="hover:bg-slate-50/80 dark:hover:bg-[#1e293b]/50 transition-colors"
                                >
                                  <td className="px-4 py-2.5">
                                    <div className="font-bold text-slate-900 dark:text-white">{emp.name}</div>
                                    <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                                      {emp.vehicle}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                                    {emp.totalOrders}
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    {emp.deliveredCount}
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-mono font-bold text-blue-600 dark:text-cyan-400">
                                    {emp.inRouteCount}
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-mono font-bold text-amber-600 dark:text-amber-400">
                                    {emp.queuedCount}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[11px] font-black ${
                                        emp.totalOrders === 0
                                          ? 'bg-slate-100 dark:bg-[#1e293b]/90 text-slate-500 dark:text-slate-400'
                                          : emp.successRatePct >= 80
                                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      }`}
                                    >
                                      {emp.totalOrders === 0 ? '—' : `${emp.successRatePct}%`}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 text-right">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                                        emp.isWorkshopUnit
                                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                                          : emp.inRouteCount > 0
                                          ? 'bg-blue-500/15 text-blue-700 dark:text-cyan-300 border border-blue-500/30'
                                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                      }`}
                                    >
                                      {emp.isWorkshopUnit && <Wrench className="w-3 h-3" />}
                                      <span>{emp.status}</span>
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

        {/* Kas Kecil & Laporan Keuangan telah dipindahkan ke menu Finance & Akuntansi */}
        {/* ========================================================
            TAB 2: AUDIT STOK & SUSUT ASET
            ======================================================== */}
        {activeTab === 'asset' && (
          <div className="space-y-3">
            {/* Top 4 Asset Metric Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Populasi Unit / Aset Gudang</span>
                <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                  {assetData.totalPopulation} Unit / Aset
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Aset Modal Perusahaan</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Siaga Terisi di Gudang</span>
                <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                  {assetData.totalFilled} Unit / Aset ({assetData.totalPopulation > 0 ? Math.round((assetData.totalFilled / assetData.totalPopulation) * 100) : 0}%)
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Siap Dikirim Armada</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Beredar di Pelanggan</span>
                <span className="text-base sm:text-lg font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono">
                  {assetData.totalLoaned} Unit / Aset ({assetData.totalPopulation > 0 ? Math.round((assetData.totalLoaned / assetData.totalPopulation) * 100) : 0}%)
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Dipinjamkan ke Outlet / Pelanggan B2B</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-rose-500/50 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-400 shadow-md">
                <span className="text-[10px] text-rose-400 uppercase font-black tracking-wider block">Susut Aset (Rusak/Afkir)</span>
                <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-700 font-mono">
                  {assetData.totalDamaged} Unit / Aset
                </span>
                <span className="text-[10px] text-rose-500 font-bold block mt-0.5">Nilai Rugi: Rp {assetData.estimatedLossRp.toLocaleString('id-ID')}</span>
              </div>
            </div>

            {/* Brand Circulation & Turnover Breakdown */}
            <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3">
              <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center justify-between">
                <span>Rasio Perputaran Sirkulasi Unit / Aset per Merek (Turnover Analysis)</span>
                <span className="text-[10px] text-slate-400 font-mono">Audit Siklus Gudang</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assetData.brandBreakdown.map((item) => {
                  const filledPct = item.totalAsset > 0 ? Math.round((item.filled / item.totalAsset) * 100) : 0;
                  const emptyPct = item.totalAsset > 0 ? Math.round((item.emptyInDepo / item.totalAsset) * 100) : 0;
                  const storePct = item.totalAsset > 0 ? Math.round((item.loanedToStores / item.totalAsset) * 100) : 0;

                  return (
                    <div
                      key={item.brand}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 space-y-2.5"
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }}></span>
                          <strong className="text-white [body.light-theme_&]:text-slate-900 text-xs font-black">{item.brand}</strong>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 font-bold">
                          Perputaran: {item.turnoverDays} Hari ({item.turnoverRate})
                        </span>
                      </div>

                      {/* Segmented Progress Bar */}
                      <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden flex">
                        <div style={{ width: `${filledPct}%`, backgroundColor: '#10b981' }} title={`Terisi: ${item.filled}`}></div>
                        <div style={{ width: `${emptyPct}%`, backgroundColor: '#06b6d4' }} title={`Kosong Gudang: ${item.emptyInDepo}`}></div>
                        <div style={{ width: `${storePct}%`, backgroundColor: '#f59e0b' }} title={`Di Outlet / Pelanggan B2B: ${item.loanedToStores}`}></div>
                      </div>

                      <div className="grid grid-cols-3 gap-1 text-[10px] font-mono text-center pt-1 border-t border-slate-800">
                        <div>
                          <span className="text-emerald-400 block font-bold">{item.filled} Unit</span>
                          <span className="text-slate-500">Siap Pakai ({filledPct}%)</span>
                        </div>
                        <div>
                          <span className="text-cyan-400 block font-bold">{item.emptyInDepo} Unit</span>
                          <span className="text-slate-500">Kosong ({emptyPct}%)</span>
                        </div>
                        <div>
                          <span className="text-amber-400 block font-bold">{item.loanedToStores} Unit</span>
                          <span className="text-slate-500">Outlet / Pelanggan B2B ({storePct}%)</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Susut Aset: Outlet Macet > 14 Hari */}
            <div className="glass-panel p-4 rounded-xl border border-rose-900/60 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-300 space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>Peringatan Risiko Aset: Unit / Aset Tertahan di Outlet / Pelanggan B2B &gt; 14 Hari</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Outlet / Pelanggan B2B yang menahan unit / aset kosong gudang melewati batas wajar dan berpotensi menjadi kerugian aset.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold">
                  {assetData.overdueStores.length} Outlet Berisiko
                </span>
              </div>

              <div className="space-y-2">
                {assetData.overdueStores.map((store) => (
                  <div
                    key={store.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <strong className="text-white [body.light-theme_&]:text-slate-900 font-black">{store.storeName}</strong>
                        <span className="text-[9.5px] px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 font-mono font-bold">
                          Tertahan {store.daysHeld} Hari
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                        {store.address} • Kontak: <strong className="text-cyan-400 font-mono">{store.phone}</strong>
                      </p>
                      <p className="text-[11px] text-amber-300 font-mono">
                        Jumlah Unit / Aset: <strong>{store.emptyGallonsHeld} Unit / Aset ({store.brand})</strong> • Jaminan Deposit: Rp {store.depositHeld.toLocaleString('id-ID')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSendOverdueWarningWA(store)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-sm transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Kirim Teguran WA Tagih Aset</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 3: KINERJA KARYAWAN & ARMADA
            ======================================================== */}
        {activeTab === 'performance' && (
          <div className="space-y-3">
            {/* Compact Sub-Navigation Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white dark:bg-[#0f172a]/90 border border-slate-200 dark:border-slate-800 shadow-xs">
                <button
                  type="button"
                  onClick={() => setPerformanceSubView('maintenance')}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    performanceSubView === 'maintenance'
                      ? 'pillow text-white force-text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Wrench className={`w-3.5 h-3.5 shrink-0 ${performanceSubView === 'maintenance' ? 'text-white force-text-white' : ''}`} />
                  <span className={performanceSubView === 'maintenance' ? 'text-white force-text-white' : ''}>
                    Maintenance &amp; Biaya Armada
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPerformanceSubView('matrix')}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    performanceSubView === 'matrix'
                      ? 'pillow text-white force-text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Users className={`w-3.5 h-3.5 shrink-0 ${performanceSubView === 'matrix' ? 'text-white force-text-white' : ''}`} />
                  <span className={performanceSubView === 'matrix' ? 'text-white force-text-white' : ''}>
                    Matriks Produktivitas Supir
                  </span>
                </button>
              </div>
              <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 hidden sm:inline">
                Status Servis otomatis nonaktif di dropdown SO / Surat Jalan
              </span>
            </div>

            {performanceSubView === 'maintenance' ? (
              <FleetMaintenanceCostPanel
                armadaList={armadaList}
                employees={employees}
                onUpdateArmada={(updated) => dispatch({ type: 'UPDATE_ARMADA', payload: updated })}
                onShowToast={showToast}
              />
            ) : (
              <>
                {/* Top Employee Overview */}
                {(() => {
                  const totalVehicles = armadaList.length;
                  const totalTrips = employees.reduce((s, e) => s + (e.totalTripsToday || 0), 0);
                  const totalComm = employees.reduce((s, e) => s + (e.dailyCommission || 0), 0);
                  return (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                      <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                        <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Armada Operasional</span>
                        <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                          {totalVehicles} Kendaraan
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5">Armada Terdaftar</span>
                      </div>

                      <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                        <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Ritase Selesai</span>
                        <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                          {totalTrips} Trip
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5">Akumulasi Harian</span>
                      </div>

                      <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                        <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Rata-rata Durasi Drop</span>
                        <span className="text-base sm:text-lg font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono">
                          {totalTrips > 0 ? '15.0' : '0.0'} Menit
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5">Per Outlet / Pelanggan B2B</span>
                      </div>

                      <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                        <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Komisi Supir Dibukukan</span>
                        <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-700 font-mono">
                          Rp {totalComm.toLocaleString('id-ID')}
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5">Komisi Pengantaran &amp; Sales</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Driver Performance Table */}
                <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden shadow-sm">
                  <div className="p-3 bg-slate-950/80 [body.light-theme_&]:bg-slate-100 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex justify-between items-center">
                    <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                      <Users className="w-4 h-4 text-rose-400" />
                      <span>Matriks Produktivitas & Efisiensi Supir Pengiriman</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">Audit Kinerja Shift 07:00 - 17:00 WITA</span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 [body.light-theme_&]:bg-slate-200 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700 border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">Nama Supir & Armada</th>
                          <th className="py-2.5 px-3 text-center">Ritase Hari Ini</th>
                          <th className="py-2.5 px-3 text-right">Volume Diantar</th>
                          <th className="py-2.5 px-3 text-center">Kecepatan Drop</th>
                          <th className="py-2.5 px-3 text-center">Rasio Sukses</th>
                          <th className="py-2.5 px-3 text-right">Komisi Harian</th>
                          <th className="py-2.5 px-3 text-center">Status Operasional</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                        {employeePerformance.map((emp) => (
                          <tr key={emp.driverId} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-sans">
                              <strong className="text-white [body.light-theme_&]:text-slate-900 block leading-tight">{emp.name}</strong>
                              <span className="text-[10px] text-cyan-400 font-mono">{emp.vehicle}</span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-white font-bold text-xs">
                                {emp.ritase} Trip
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <strong className="text-emerald-400">{emp.gallonsDelivered} Unit</strong>
                              <span className="text-[10px] text-slate-400 block">{emp.casesDelivered} Dus</span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-amber-300">
                              {emp.avgDropSpeedMinutes} Menit
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="text-emerald-400 font-black">{emp.successRatePct}%</span>
                              <span className="text-[9.5px] text-slate-500 block">★ {emp.rating}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right text-rose-400 font-black">
                              Rp {emp.totalCommissionToday.toLocaleString('id-ID')}
                            </td>
                            <td className="py-2.5 px-3 text-center font-sans">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${
                                  emp.isWorkshopUnit
                                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-300'
                                    : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800 [body.light-theme_&]:border-cyan-200'
                                }`}
                              >
                                {emp.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 4: PENGADAAN & PO SUPPLIER / PRINSIPAL
            ======================================================== */}
        {activeTab === 'procurement' && (
          <div className="space-y-3">
            {/* Top 4 Procurement KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">PO Supplier / Prinsipal Aktif</span>
                <span className="text-base sm:text-lg font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono">
                  {purchaseOrders.filter((p) => p.status !== 'SELESAI').length} Dokumen
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Menunggu Bongkar Muat</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Komitmen Anggaran PO</span>
                <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-700 font-mono">
                  Rp {purchaseOrders.filter((p) => p.status !== 'SELESAI').reduce((s, p) => s + p.totalAmount, 0).toLocaleString('id-ID')}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Kewajiban Tebus Supplier / Prinsipal</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total PO Selesai Bulan Ini</span>
                <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                  {purchaseOrders.filter((p) => p.status === 'SELESAI').length} Batch
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Sudah Masuk Aset Gudang</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Supplier / Prinsipal Terhubung</span>
                {(() => {
                  const uniqueSupplierNames = new Set<string>();
                  (state.suppliers || []).forEach((s) => {
                    const name = s?.name?.trim();
                    if (name && name !== '-') {
                      uniqueSupplierNames.add(name.toLowerCase());
                    }
                  });
                  purchaseOrders.forEach((p) => {
                    const name = p?.supplier?.trim();
                    if (name && name !== '-' && name.toLowerCase() !== 'supplier / prinsipal') {
                      uniqueSupplierNames.add(name.toLowerCase());
                    }
                  });
                  const connectedCount = uniqueSupplierNames.size;
                  return (
                    <>
                      <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                        {connectedCount} Supplier
                      </span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {connectedCount > 0 ? 'Sesuai Master Supplier & PO' : 'Belum ada supplier terdaftar'}
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* ANTREAN APPROVAL PO SUPPLIER / PRINSIPAL (OTORISASI EXECUTIVE MANAGER) */}
            <div className="glass-panel p-4 rounded-xl border border-amber-500/50 [body.light-theme_&]:bg-white [body.light-theme_&]:border-amber-300 shadow-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 [body.light-theme_&]:border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center font-bold">
                    <Key className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                      <span>Antrean Approval PO Supplier / Prinsipal (Otorisasi Manager)</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        pendingApprovalCount > 0
                          ? 'bg-amber-500 text-slate-950 animate-pulse'
                          : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      }`}>
                        {pendingApprovalCount} Pengajuan Menunggu
                      </span>
                    </h3>
                    <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      Otorisasi pengajuan restock dari Kepala Gudang sebelum pesanan resmi diterbitkan ke Supplier / Prinsipal
                    </p>
                  </div>
                </div>
              </div>

              {pendingApprovalPOs.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-800/80 text-center [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto mb-1.5 opacity-80" />
                  <p className="text-xs font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Tidak ada antrean PO supplier / prinsipal yang menunggu approval saat ini.
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Semua pengajuan restock gudang telah diproses atau disetujui.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingApprovalPOs.map((po) => (
                    <div
                      key={po.id}
                      className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/50 shadow-[0_0_15px_rgba(245,158,11,0.15)] [body.light-theme_&]:bg-amber-50/50 [body.light-theme_&]:border-amber-300 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-amber-300 [body.light-theme_&]:text-amber-800 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">
                            {po.poNumber}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1 animate-pulse">
                            <Clock className="w-2.5 h-2.5" />
                            <span>Menunggu Approval Manager</span>
                          </span>
                          <span className="text-[10.5px] text-slate-400 font-mono">
                            📅 {po.date}
                          </span>
                        </div>

                        <div className="text-white [body.light-theme_&]:text-slate-900 font-bold">
                          Supplier / Prinsipal: <strong className="text-cyan-400 [body.light-theme_&]:text-cyan-700">{po.supplier}</strong>
                        </div>

                        <div className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700 font-mono space-y-0.5">
                          {po.items.map((it, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <span>• {it.productName}:</span>
                              <strong className="text-white [body.light-theme_&]:text-slate-900">
                                {it.orderQty} {it.unit}
                              </strong>
                              <span className="text-slate-500">
                                @ Rp {it.unitPrice.toLocaleString('id-ID')} = Rp {it.subtotal.toLocaleString('id-ID')}
                              </span>
                            </div>
                          ))}
                        </div>

                        {po.notes && (
                          <div className="text-[10.5px] text-slate-400 bg-slate-900/60 [body.light-theme_&]:bg-white p-2 rounded-lg border border-slate-800 [body.light-theme_&]:border-slate-200">
                            <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-600">Catatan Gudang: </span>
                            <span className="italic">{po.notes}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex md:flex-col items-end justify-between w-full md:w-auto gap-2.5 shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-slate-800">
                        <div className="text-left md:text-right">
                          <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                            Estimasi Total Biaya:
                          </span>
                          <span className="text-base sm:text-lg font-mono font-black text-rose-400">
                            Rp {po.totalAmount.toLocaleString('id-ID')}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenRejectModal(po)}
                            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-500/50 text-slate-300 border border-slate-700 text-xs font-bold transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                            title="Tolak pengajuan restock ini"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Tolak</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenPinModal(po)}
                            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                            title="Setujui PO Restock Supplier / Prinsipal dengan PIN Otorisasi (Default: 1234)"
                          >
                            <Key className="w-3.5 h-3.5 text-emerald-200" />
                            <span>Setujui PO (PIN)</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BILAH / TICKER PERINGATAN LOGISTIK STOK MENIPIS (<= 30%) KHUSUS EXECUTIVE MANAGER */}
            {marqueeInfo.totalLowStockCount > 0 && (
              <div
                id="exec-stock-warning-ticker"
                className="w-full py-2 px-3 rounded-xl border border-amber-500/30 dark:bg-amber-500/10 bg-amber-50 shadow-sm flex items-center gap-2.5 overflow-hidden select-none group shrink-0"
                title="Peringatan Stok Menipis (<= 30%) - Arahkan mouse untuk menjeda running text"
              >
                {/* Label Badge [E-WARNING STOK] */}
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black tracking-wider shrink-0 uppercase bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
                  <span>⚠️ E-WARNING STOK ({marqueeInfo.totalLowStockCount} SKU &le; 30%)</span>
                </div>

                {/* Running Ticker Content */}
                <div className="flex-1 overflow-hidden relative">
                  <div className="inline-flex whitespace-nowrap animate-cyber-marquee group-hover:[animation-play-state:paused] text-xs font-mono tracking-wide">
                    <span className="inline-flex items-center gap-4 pr-12">
                      {marqueeInfo.allLowStockItems.map((item, idx) => {
                        const isCritical = item.currentStock <= 0 || item.remainingPct <= 10 || item.status === 'critical';
                        const supName = item.product.supplier || 'Supplier / Prinsipal Terdaftar';
                        const pctTag = item.currentStock === 0 ? 'HABIS 0%' : isCritical ? `KRITIS ${item.remainingPct}%` : `MENIPIS ${item.remainingPct}%`;
                        return (
                          <span key={`${item.product.id}-${idx}`} className="inline-flex items-center gap-2">
                            <span className={`font-semibold tracking-wide ${isCritical ? 'text-rose-400 [body.light-theme_&]:text-rose-700' : 'text-amber-300 [body.light-theme_&]:text-amber-800'}`}>
                              <span>{isCritical ? '🚨' : '⚠️'} </span>
                              <span className="font-extrabold uppercase">PERINGATAN LOGISTIK:</span> Stok{' '}
                              <strong className="underline decoration-dotted font-black text-white [body.light-theme_&]:text-slate-900">{item.product.name}</strong>{' '}
                              sisa <span className="font-mono font-black">{item.currentStock} {item.product.unit}</span>{' '}
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${isCritical ? 'bg-rose-950/80 text-rose-300 border-rose-500/50 [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-800' : 'bg-amber-950/80 text-amber-300 border-amber-500/50 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-800'}`}>
                                {pctTag}
                              </span>
                              ! Segera buat PO Restock ke Supplier <span className="font-bold">{supName}</span>
                            </span>
                            <span className="font-black px-1.5 text-slate-500 [body.light-theme_&]:text-slate-400">✦</span>
                          </span>
                        );
                      })}
                    </span>
                    <span className="inline-flex items-center gap-4 pr-12">
                      {marqueeInfo.allLowStockItems.map((item, idx) => {
                        const isCritical = item.currentStock <= 0 || item.remainingPct <= 10 || item.status === 'critical';
                        const supName = item.product.supplier || 'Supplier / Prinsipal Terdaftar';
                        const pctTag = item.currentStock === 0 ? 'HABIS 0%' : isCritical ? `KRITIS ${item.remainingPct}%` : `MENIPIS ${item.remainingPct}%`;
                        return (
                          <span key={`dup-${item.product.id}-${idx}`} className="inline-flex items-center gap-2">
                            <span className={`font-semibold tracking-wide ${isCritical ? 'text-rose-400 [body.light-theme_&]:text-rose-700' : 'text-amber-300 [body.light-theme_&]:text-amber-800'}`}>
                              <span>{isCritical ? '🚨' : '⚠️'} </span>
                              <span className="font-extrabold uppercase">PERINGATAN LOGISTIK:</span> Stok{' '}
                              <strong className="underline decoration-dotted font-black text-white [body.light-theme_&]:text-slate-900">{item.product.name}</strong>{' '}
                              sisa <span className="font-mono font-black">{item.currentStock} {item.product.unit}</span>{' '}
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${isCritical ? 'bg-rose-950/80 text-rose-300 border-rose-500/50 [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-800' : 'bg-amber-950/80 text-amber-300 border-amber-500/50 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-800'}`}>
                                {pctTag}
                              </span>
                              ! Segera buat PO Restock ke Supplier <span className="font-bold">{supName}</span>
                            </span>
                            <span className="font-black px-1.5 text-slate-500 [body.light-theme_&]:text-slate-400">✦</span>
                          </span>
                        );
                      })}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Accordion: 3. Rekomendasi Restock PO Pabrik (Prioritas Stok <= 30%) */}
            <div className="glass-panel rounded-xl border border-rose-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 overflow-hidden shadow-md">
              <button
                type="button"
                onClick={() => setIsRestockAccordionOpen(!isRestockAccordionOpen)}
                className="w-full p-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50 transition-colors select-none"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center font-bold shrink-0">
                    <Package className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                      3. Rekomendasi Restock PO Supplier / Prinsipal
                    </h3>
                    <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      Prioritas otomatis SKU dengan stok menipis (&le; 30%) &amp; kritis (&le; 10%) beserta target buffer 100%
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                    restockRecommendations.some((r) => r.status === 'critical' || r.status === 'warning')
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}>
                    {restockRecommendations.filter((r) => r.status === 'critical' || r.status === 'warning').length} Butuh Restock (&le; 30%)
                  </span>
                  <div className={`p-1 rounded-md text-slate-400 transition-transform ${isRestockAccordionOpen ? 'rotate-180' : ''}`}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              </button>

              {isRestockAccordionOpen && (
                <div className="p-3.5 pt-1 border-t border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2.5 animate-in fade-in duration-200">
                  <div className="text-[11px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 flex items-center justify-between">
                    <span>Daftar SKU diurutkan dari sisa persentase stok terkecil (Stok &le; 30% di urutan teratas):</span>
                    <span className="text-[10px] font-mono text-cyan-400 font-bold">Kalkulasi Buffer 100% Otomatis</span>
                  </div>

                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1 scrollbar-thin">
                    {restockRecommendations.map((d, idx) => {
                      const isCritical = d.status === 'critical';
                      const isWarning = d.status === 'warning';
                      return (
                        <div
                          key={idx}
                          className={`p-3 rounded-xl border transition-all text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                            isCritical
                              ? 'bg-rose-500/15 border-rose-500/60 shadow-[0_0_12px_rgba(244,63,94,0.25)] [body.light-theme_&]:bg-rose-50'
                              : isWarning
                              ? 'bg-amber-500/10 border-amber-500/50 shadow-[0_0_10px_rgba(245,158,11,0.2)] [body.light-theme_&]:bg-amber-50'
                              : 'bg-slate-950/60 border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-white [body.light-theme_&]:text-slate-900 text-xs sm:text-[13px]">
                                {d.product.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-black font-mono tracking-wider ${
                                  isCritical
                                    ? 'bg-rose-600 text-white animate-pulse shadow-xs'
                                    : isWarning
                                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                }`}
                              >
                                {d.currentStock === 0 ? 'HABIS (0%)' : isCritical ? `KRITIS (${d.remainingPct}% <= 10%)` : isWarning ? `MENIPIS (${d.remainingPct}% <= 30%)` : `AMAN (${d.remainingPct}%)`}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-400 font-mono">
                              Sisa Stok: <strong className="text-white [body.light-theme_&]:text-slate-900">{d.currentStock} {d.product.unit}</strong> • Kapasitas Buffer Ideal: <strong className="text-white [body.light-theme_&]:text-slate-900">{d.maxCapacity} {d.product.unit}</strong> • Supplier: <strong className="text-cyan-400">{d.product.supplier || 'Supplier / Prinsipal'}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-1.5 shrink-0 w-full sm:w-auto justify-between">
                            <div className="text-left sm:text-right">
                              <div className="font-mono font-black text-cyan-400 text-xs sm:text-sm">
                                +{d.restockRecommendedQty} {d.product.unit} <span className="text-[10px] font-semibold text-slate-400">(Buffer 100%)</span>
                              </div>
                              <span className="text-[10px] text-rose-400 font-mono font-bold block">
                                ~Rp {d.estimatedCostRp.toLocaleString('id-ID')}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSendWhatsAppPOFromManager(d)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-black cursor-pointer shadow-sm transition-all flex items-center gap-1.5 active:scale-95"
                                title={`Kirim draf PO Restock resmi via WhatsApp ke ${d.product.supplier || 'Supplier'}`}
                              >
                                <Phone className="w-3 h-3 text-emerald-200" />
                                <span>📲 Buat PO WhatsApp ke Supplier</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDirectPoModal(d)}
                                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-[11px] font-black cursor-pointer shadow-md transition-all flex items-center gap-1.5 active:scale-95"
                                title="Buka Form PO untuk langsung menerbitkan PO Resmi Supplier / Prinsipal"
                              >
                                <FileText className="w-3.5 h-3.5 text-rose-200" />
                                <span>[Form PO -&gt;]</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Quick PO Form */}
            <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3">
              <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-rose-400" />
                  <span>Terbitkan Surat Pesanan Baru ke Supplier / Prinsipal (Purchase Order)</span>
                </span>
              </h3>

              <form onSubmit={handleCreatePO} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Supplier / Prinsipal:</label>
                  <input
                    type="text"
                    required
                    list="po-supplier-options"
                    value={poForm.supplier}
                    onChange={(e) => setPoForm({ ...poForm, supplier: e.target.value })}
                    placeholder="Nama supplier / prinsipal"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                  <datalist id="po-supplier-options">
                    {(state.suppliers || []).map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Nama Produk / SKU:</label>
                  <input
                    type="text"
                    required
                    value={poForm.productName}
                    onChange={(e) => setPoForm({ ...poForm, productName: e.target.value })}
                    placeholder="Masukkan nama produk / SKU"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Jumlah Pesanan (Unit/Dus):</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={poForm.qty || ''}
                    onChange={(e) => setPoForm({ ...poForm, qty: Number(e.target.value) })}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Harga Kontrak Tebus HPP (Rp):</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={poForm.unitPrice || ''}
                    onChange={(e) => setPoForm({ ...poForm, unitPrice: Number(e.target.value) })}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-rose-400 font-mono font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300"
                  />
                </div>

                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Estimasi Jadwal Truk Masuk Gudang:</label>
                  <input
                    type="text"
                    value={poForm.etaNote}
                    onChange={(e) => setPoForm({ ...poForm, etaNote: e.target.value })}
                    placeholder="Misal: Truk Pengiriman Supplier Masuk 08:30 WITA Besok"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 text-white force-text-white font-black text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Terbitkan PO</span>
                  </button>
                </div>
              </form>
            </div>

            {/* PO List Table */}
            <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3">
              <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center justify-between">
                <span>Daftar Purchase Order & Validasi Barang Tiba (Bongkar Muat)</span>
                <span className="text-[10px] text-slate-400 font-mono">{purchaseOrders.length} Dokumen PO</span>
              </h3>

              <div className="space-y-2.5">
                {purchaseOrders.map((po) => {
                  const isPendingApproval = po.status === 'Menunggu Approval Manager';
                  const isPoDiterbitkan = po.status === 'PO Diterbitkan - Menunggu Kiriman Pabrik';
                  const isApprovedWaitArrival = po.status === 'Disetujui (Menunggu Pengiriman Pabrik)' || isPoDiterbitkan;
                  const isPartial = po.status.startsWith('Diterima Sebagian');
                  const isCompleted = po.status === 'SELESAI' || po.status === 'Selesai Penuh (Closed)';
                  const isRejected = po.status === 'Ditolak';

                  return (
                    <div
                      key={po.id}
                      className={`p-3.5 rounded-xl border flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs transition-all ${
                        isPendingApproval
                          ? 'bg-amber-950/20 border-amber-500/50 [body.light-theme_&]:bg-amber-50/70 [body.light-theme_&]:border-amber-300'
                          : isApprovedWaitArrival
                          ? 'bg-teal-950/20 border-teal-500/50 [body.light-theme_&]:bg-teal-50/70 [body.light-theme_&]:border-teal-300'
                          : isPartial
                          ? 'bg-cyan-950/20 border-cyan-500/50 [body.light-theme_&]:bg-cyan-50/70 [body.light-theme_&]:border-cyan-300'
                          : isRejected
                          ? 'bg-rose-950/20 border-rose-500/40 opacity-75 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200'
                          : 'bg-slate-950/70 border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200'
                      }`}
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-white [body.light-theme_&]:text-slate-900 font-black font-mono">{po.poNumber}</strong>
                          
                          {/* Badge Status */}
                          {isPendingApproval && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1 animate-pulse">
                              <Clock className="w-2.5 h-2.5" />
                              <span>Menunggu Approval Manager</span>
                            </span>
                          )}
                          {isPoDiterbitkan && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center gap-1 shadow-xs">
                              <CheckCircle2 className="w-2.5 h-2.5 text-teal-400" />
                              <span>PO Diterbitkan - Menunggu Kiriman Supplier / Prinsipal</span>
                            </span>
                          )}
                          {isApprovedWaitArrival && !isPoDiterbitkan && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center gap-1">
                              <CheckCircle2 className="w-2.5 h-2.5 text-teal-400" />
                              <span>Disetujui (Menunggu Pengiriman Supplier / Prinsipal)</span>
                            </span>
                          )}
                          {isPartial && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1 animate-pulse">
                              <Truck className="w-2.5 h-2.5 text-cyan-400" />
                              <span>{po.status}</span>
                            </span>
                          )}
                          {isCompleted && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              <span>Selesai Penuh (Closed)</span>
                            </span>
                          )}
                          {isRejected && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1">
                              <X className="w-2.5 h-2.5 text-rose-400" />
                              <span>Ditolak</span>
                            </span>
                          )}
                          {!isPendingApproval && !isApprovedWaitArrival && !isPartial && !isCompleted && !isRejected && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                              {po.status}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                          Prinsipal: <strong>{po.supplier}</strong> • Tanggal: {po.date}
                          {po.approvedBy && (
                            <span className="text-emerald-400 font-mono ml-2">
                              (Disetujui: {po.approvedBy} - {po.approvedAt || 'Sah'})
                            </span>
                          )}
                        </p>

                        <p className="text-[10.5px] text-cyan-400 font-mono">
                          {po.items.map((it) => `${it.productName}: ${it.orderQty} ${it.unit} @ Rp ${it.unitPrice.toLocaleString('id-ID')}`).join(' | ')}
                        </p>

                        {po.notes && (
                          <p className="text-[10px] text-slate-400 italic">📝 Catatan: {po.notes}</p>
                        )}
                        {po.rejectionReason && (
                          <p className="text-[10px] text-rose-400 font-bold">✕ Alasan Tolak: {po.rejectionReason}</p>
                        )}
                        {po.etaNote && (
                          <p className="text-[10px] text-slate-400 italic">🚚 {po.etaNote}</p>
                        )}
                      </div>

                      <div className="flex flex-col items-start md:items-end gap-2 w-full md:w-auto shrink-0 border-t md:border-t-0 pt-2 md:pt-0 border-slate-800">
                        <div className="text-left md:text-right">
                          <span className="text-[10px] text-slate-400 block">Total Nilai Kontrak:</span>
                          <span className="text-sm font-mono font-black text-rose-400">
                            Rp {po.totalAmount.toLocaleString('id-ID')}
                          </span>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {/* JIKA MENUNGGU APPROVAL */}
                          {isPendingApproval && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenRejectModal(po)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/50 hover:text-rose-300 text-slate-300 border border-slate-700 text-[11px] font-bold cursor-pointer transition-colors"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenPinModal(po)}
                                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-[11px] shadow-sm cursor-pointer flex items-center gap-1.5 active:scale-95"
                              >
                                <Key className="w-3 h-3 text-emerald-200" />
                                <span>Setujui PO (PIN)</span>
                              </button>
                            </>
                          )}

                          {/* JIKA DISETUJUI ATAU SELESAI: Tombol Cetak Dokumen PO */}
                          {(isApprovedWaitArrival || isCompleted) && (
                            <button
                              type="button"
                              onClick={() => setPrintModalPo(po)}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] shadow-sm cursor-pointer flex items-center gap-1 active:scale-95 transition-all"
                              title="Buka & Cetak Surat Pesanan PO Resmi"
                            >
                              <Printer className="w-3 h-3" />
                              <span>🖨️ Cetak Surat Pesanan PO</span>
                            </button>
                          )}

                          {/* JIKA DISETUJUI: Tombol Kirim WA ke Supplier / Prinsipal */}
                          {isApprovedWaitArrival && (
                            <button
                              type="button"
                              onClick={() => handleSendPoWA(po)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-sm cursor-pointer flex items-center gap-1 active:scale-95 transition-all"
                              title="Kirim pesan rincian PO via WhatsApp ke Supplier / Prinsipal"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>💬 Kirim Pesan WA ke Supplier / Prinsipal</span>
                            </button>
                          )}

                          {/* Validasi Barang Tiba jika belum SELESAI dan bukan DITOLAK */}
                          {!isCompleted && !isRejected && (
                            <button
                              type="button"
                              onClick={() => handleValidateArrival(po.id)}
                              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-black text-[11px] shadow-sm transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                              title="Validasi kedatangan barang supplier / prinsipal dan tambah stok gudang"
                            >
                              <Check className="w-3 h-3" />
                              <span>Validasi Barang Tiba</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 7: TRADE PROMOTION ENGINE & KLAIM PRINSIPAL
            ======================================================== */}
        {activeTab === 'promo_engine' && (
          <TradePromoEnginePanel
            products={products}
            invoices={kasirTransactions}
            onNotify={showToast}
          />
        )}

        {/* ========================================================
            TAB 8: REVISI HARGA JUAL TERKONTROL (dist_price_revisions)
            ======================================================== */}
        {activeTab === 'price_revisions' && (
          <div className="space-y-4">
            <ControlledPriceRevisionPanel
              roleLabel="Executive Manager"
              products={products}
              onApplyProductsUpdate={(nextProducts) =>
                dispatch({ type: 'SET_PRODUCTS', payload: nextProducts })
              }
              onNotify={showToast}
            />
            <DbProductsImportPanel
              roleLabel="Executive Manager"
              products={products}
              onApplyProductsUpdate={(nextProducts) =>
                dispatch({ type: 'SET_PRODUCTS', payload: nextProducts })
              }
              onNotify={showToast}
            />
          </div>
        )}

        {/* ========================================================
            TAB 9: REKONSILIASI STOCK OPNAME (BLIND COUNT VS SISTEM)
            ======================================================== */}
        {activeTab === 'opname_reconciliation' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="glass-panel p-5 rounded-2xl border border-indigo-500/30 bg-slate-900/95 shadow-xl flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 flex items-center justify-center shadow-lg">
                  <Scale className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">
                    Rekonsiliasi Stock Opname (Blind Count vs Sistem)
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Verifikasi selisih fisik gudang dan setujui penyesuaian (adjustment) stok atau minta hitung ulang.
                  </p>
                </div>
              </div>
              <div className="px-3.5 py-1.5 rounded-xl bg-indigo-950/60 border border-indigo-500/40 text-indigo-300 font-mono text-xs font-bold">
                Menunggu Rekonsiliasi: {stockOpnameRecords.filter((r) => r.status === 'MENUNGGU_REKONSILIASI').length} Pengajuan
              </div>
            </div>

            {stockOpnameRecords.length === 0 ? (
              <div className="glass-panel p-8 rounded-2xl text-center text-slate-400 space-y-2 bg-slate-900/60">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <div className="font-bold text-white text-sm">Belum ada pengajuan Stock Opname Blind Count</div>
                <p className="text-xs text-slate-400">Kepala Gudang belum mengirimkan formulir opname fisik dari modul Gudang.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {stockOpnameRecords.map((rec) => (
                  <div key={rec.id} className="glass-panel p-5 rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-lg space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                            {rec.opnameNumber}
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            rec.status === 'MENUNGGU_REKONSILIASI' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                            rec.status === 'DISETUJUI' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' :
                            'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          }`}>
                            {rec.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          Dikirim oleh: <strong>{rec.submittedBy}</strong> pada {new Date(rec.createdAt).toLocaleString('id-ID')} • Catatan: {rec.notes || '-'}
                        </p>
                      </div>

                      {rec.status === 'MENUNGGU_REKONSILIASI' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleRecountOpname(rec)}
                            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 transition cursor-pointer"
                          >
                            Hitung Ulang
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleApproveOpname(rec)}
                            className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-slate-700 hover:from-indigo-500 hover:to-slate-600 text-white text-xs font-black shadow-[0_0_15px_rgba(99,102,241,0.4)] transition cursor-pointer flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Setujui Adjustment</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-mono">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400 text-[10.5px]">
                            <th className="py-2.5 px-3">SKU &amp; Produk</th>
                            <th className="py-2.5 px-3">Satuan</th>
                            <th className="py-2.5 px-3 text-right">Stok Sistem</th>
                            <th className="py-2.5 px-3 text-right">Fisik Gudang</th>
                            <th className="py-2.5 px-3 text-right">Selisih Qty</th>
                            <th className="py-2.5 px-3 text-right">Estimasi HPP</th>
                            <th className="py-2.5 px-3 text-right">Selisih Nilai (Rp)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 text-slate-200">
                          {rec.items.map((it, idx) => (
                            <tr key={idx} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-white">{it.productName}</div>
                                <div className="text-[10px] text-slate-400">{it.sku}</div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-400">{it.unit}</td>
                              <td className="py-2.5 px-3 text-right font-bold">{it.systemQty}</td>
                              <td className="py-2.5 px-3 text-right font-black text-indigo-300">{it.physicalQty}</td>
                              <td className={`py-2.5 px-3 text-right font-black ${
                                it.diffQty > 0 ? 'text-emerald-400' : it.diffQty < 0 ? 'text-rose-400' : 'text-slate-400'
                              }`}>
                                {it.diffQty > 0 ? `+${it.diffQty}` : it.diffQty}
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-400">Rp {it.hpp.toLocaleString('id-ID')}</td>
                              <td className={`py-2.5 px-3 text-right font-black ${
                                it.diffHpp > 0 ? 'text-emerald-400' : it.diffHpp < 0 ? 'text-rose-400' : 'text-slate-400'
                              }`}>
                                Rp {it.diffHpp.toLocaleString('id-ID')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 10: TARGET & INSENTIF SALES (MANAGER QUOTA & EC)
            ======================================================== */}
        {activeTab === 'sales_targets' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="glass-panel p-5 rounded-2xl border border-emerald-500/40 bg-slate-900/95 shadow-xl flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shadow-lg">
                  <TrendingUp className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">
                    Penetapan Target Kuota Omzet &amp; Effective Call (EC) Sales
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Atur target bulanan omzet B2B dan Effective Call (kunjungan outlet efektif) per sales atau kanvaser.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Periode:</span>
                <input
                  type="text"
                  value={targetPeriodMonth}
                  onChange={(e) => setTargetPeriodMonth(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs w-28 text-center font-bold"
                  placeholder="2026-12"
                />
              </div>
            </div>

            {/* Form Penetapan Target */}
            <div className="glass-panel p-5 rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-lg space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Form Penetapan Target Baru / Update Kuota</span>
              </h3>

              <form onSubmit={(e) => {
                e.preventDefault();
                const emp = employees.find(x => x.id === targetFormEmpId);
                if (!emp) {
                  showToast('⚠️ Pilih sales / kanvaser yang valid.');
                  return;
                }
                const record: SalesTargetRecord = {
                  id: `ST-${emp.id}-${targetPeriodMonth}`,
                  salesId: emp.id,
                  salesName: emp.name,
                  targetOmzet: Number(targetOmzetInput) || 0,
                  targetEc: Number(targetEcInput) || 0,
                  periodMonth: targetPeriodMonth.trim() || '2026-12',
                  commissionRate: Number(targetCommRateInput) / 100 || 0.02,
                  updatedAt: new Date().toISOString(),
                };
                void saveSalesTargetRecord(record);
                showToast(`✓ Target Sales & EC untuk ${emp.name} berhasil disimpan!`);
              }} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">Pilih Sales / Kanvaser</label>
                  <select
                    value={targetFormEmpId}
                    onChange={(e) => {
                      setTargetFormEmpId(e.target.value);
                      const found = salesTargets.find(t => t.salesId === e.target.value && t.periodMonth === targetPeriodMonth);
                      if (found) {
                        setTargetOmzetInput(found.targetOmzet);
                        setTargetEcInput(found.targetEc);
                        setTargetCommRateInput(found.commissionRate * 100);
                      }
                    }}
                    required
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <option value="">-- Pilih Staf --</option>
                    {employees.filter(e => e.role === 'Salesman' || e.role === 'Kurir Motor Roda 3 (Viar)' || e.role === 'Supir Armada' || e.role.toLowerCase().includes('sales')).map(e => (
                      <option key={e.id} value={e.id}>{e.name} ({e.role})</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">Target Omzet (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    required
                    value={targetOmzetInput}
                    onChange={(e) => setTargetOmzetInput(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-emerald-300 font-mono font-bold text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">Target Effective Call (EC)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={targetEcInput}
                    onChange={(e) => setTargetEcInput(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-cyan-300 font-mono font-bold text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">Tarif Komisi (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={0.1}
                    required
                    value={targetCommRateInput}
                    onChange={(e) => setTargetCommRateInput(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 font-mono font-bold text-xs"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Simpan Target</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Tabel Daftar Target */}
            <div className="glass-panel rounded-2xl border border-slate-700/80 bg-slate-900/95 overflow-hidden shadow-lg">
              <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-extrabold text-white">Rekap Target &amp; Kuota Sales Periode {targetPeriodMonth}</span>
                <span className="text-emerald-400 font-mono">{salesTargets.filter(t => t.periodMonth === targetPeriodMonth).length} Target Aktif</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-[10.5px]">
                      <th className="py-3 px-4">Nama Staf Sales / Kanvaser</th>
                      <th className="py-3 px-4 text-right">Target Omzet (Rp)</th>
                      <th className="py-3 px-4 text-center">Target Effective Call (EC)</th>
                      <th className="py-3 px-4 text-center">Tarif Komisi (%)</th>
                      <th className="py-3 px-4 text-center">Terakhir Diperbarui</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-200">
                    {salesTargets.filter(t => t.periodMonth === targetPeriodMonth).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500 text-xs">
                          Belum ada target sales yang ditetapkan untuk periode {targetPeriodMonth}. Gunakan form di atas untuk menetapkan target baru.
                        </td>
                      </tr>
                    ) : (
                      salesTargets.filter(t => t.periodMonth === targetPeriodMonth).map((t) => (
                        <tr key={t.id} className="hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-bold text-white font-sans">{t.salesName}</td>
                          <td className="py-3 px-4 text-right font-black text-emerald-300">Rp {t.targetOmzet.toLocaleString('id-ID')}</td>
                          <td className="py-3 px-4 text-center font-black text-cyan-300">{t.targetEc} Outlet</td>
                          <td className="py-3 px-4 text-center font-black text-amber-300">{(t.commissionRate * 100).toFixed(1)}%</td>
                          <td className="py-3 px-4 text-center text-slate-400 text-[10.5px]">{new Date(t.updatedAt).toLocaleString('id-ID')}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        </div>

      {/* ========================================================
          MODAL 1: OTORISASI SETUJUI PO DENGAN PIN (Default: 1234)
          ======================================================== */}
      {pinModalPo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <Key className="w-5 h-5" />
                <h3 className="text-sm font-black text-white">
                  Otorisasi Approval PO Restock Supplier / Prinsipal
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPinModalPo(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Ringkasan PO */}
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Nomor PO:</span>
                <span className="font-mono font-bold text-amber-400">{pinModalPo.poNumber}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-400">Prinsipal Tujuan:</span>
                <span className="font-bold text-white">{pinModalPo.supplier}</span>
              </div>
              <div className="flex justify-between items-start">
                <span className="text-slate-400">Rincian Barang:</span>
                <div className="text-right font-mono text-cyan-300">
                  {pinModalPo.items.map((it, idx) => (
                    <div key={idx}>
                      {it.productName} ({it.orderQty} {it.unit})
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-800/80">
                <span className="text-slate-300 font-bold">Total Nilai PO:</span>
                <span className="font-mono text-sm font-black text-rose-400">
                  Rp {pinModalPo.totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Form Input PIN */}
            <form onSubmit={handleConfirmApproval} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Masukkan PIN Otorisasi Manajer:
                </label>
                <div className="relative">
                  <input
                    type="password"
                    maxLength={6}
                    autoFocus
                    required
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      setPinError(null);
                    }}
                    placeholder="Ketik 4-digit PIN (1234)"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-center tracking-widest text-lg font-bold focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <div className="flex items-center justify-between mt-1.5 text-[10.5px]">
                  <span className="text-slate-400">Default PIN Otorisasi: <strong>1234</strong></span>
                  <button
                    type="button"
                    onClick={() => setPinInput('1234')}
                    className="text-emerald-400 hover:underline cursor-pointer font-bold"
                  >
                    Gunakan 1234
                  </button>
                </div>
                {pinError && (
                  <p className="text-xs text-rose-400 font-bold mt-1.5 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{pinError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPinModalPo(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Setujui PO Resmi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 2: TOLAK PENGAJUAN PO
          ======================================================== */}
      {rejectModalPo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-rose-500/50 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <X className="w-5 h-5" />
                <h3 className="text-sm font-black text-white">
                  Tolak Pengajuan PO Supplier / Prinsipal
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalPo(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300">
              Apakah Anda yakin ingin menolak pengajuan <strong>{rejectModalPo.poNumber}</strong> ({rejectModalPo.supplier}) sebesar <strong>Rp {rejectModalPo.totalAmount.toLocaleString('id-ID')}</strong>?
            </p>

            <form onSubmit={handleConfirmReject} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Alasan Penolakan (Opsional / Info ke Gudang):
                </label>
                <textarea
                  rows={2}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Contoh: Kapasitas gudang penuh / Anggaran dialihkan ke pemeliharaan armada..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-rose-400 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectModalPo(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs font-black shadow-[0_0_15px_rgba(244,63,94,0.4)] cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Konfirmasi Tolak</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL 3: CETAK SURAT PESANAN PO RESMI
          ======================================================== */}
      {printModalPo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-fadeIn overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl max-w-2xl w-full shadow-2xl p-6 sm:p-8 space-y-6 my-auto print:m-0 print:p-0 print:shadow-none">
            {/* Action Bar (Hidden on print) */}
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <span className="text-xs font-black uppercase text-indigo-700 tracking-wider flex items-center gap-1.5">
                <Printer className="w-4 h-4" />
                <span>Dokumen Resmi Surat Pesanan (PO Supplier / Prinsipal)</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendPoWA(printModalPo)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Kirim WA ke Supplier / Prinsipal</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / Simpan PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintModalPo(null)}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Document Body */}
            <div id="printable-po-document" className="space-y-5 text-xs text-slate-800">
              {/* Header Letterhead */}
              <div className="border-b-2 border-slate-900 pb-3 flex justify-between items-start">
                <div>
                  <h1 className="text-lg font-black tracking-wider text-slate-900 uppercase">
                    OMNIFLOW HUB DISTRIBUSI B2B
                  </h1>
                  <p className="text-[11px] text-slate-600">
                    Pusat Distribusi B2B Multi-Kategori
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Alamat Gudang Utama • Telp &amp; Email Operasional
                  </p>
                </div>
                <div className="text-right">
                  <div className="px-2.5 py-1 rounded bg-slate-900 text-white font-black text-xs uppercase tracking-widest inline-block">
                    PURCHASE ORDER
                  </div>
                  <p className="text-[11px] font-mono font-bold mt-1 text-slate-900">
                    No: {printModalPo.poNumber}
                  </p>
                </div>
              </div>

              {/* Order Info Grid */}
              <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Ditujukan Kepada Supplier / Prinsipal:</span>
                  <strong className="text-sm font-black text-slate-900 block">{printModalPo.supplier}</strong>
                  <span className="text-[11px] text-slate-600">Divisi Pengadaan &amp; Distribusi B2B</span>
                </div>
                <div className="text-right space-y-0.5">
                  <div>
                    <span className="text-slate-500">Tanggal Terbit: </span>
                    <strong className="font-mono text-slate-900">{printModalPo.date}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Status PO: </span>
                    <strong className="text-emerald-700 font-bold">
                      {printModalPo.status}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Lokasi Penerimaan: </span>
                    <strong className="text-slate-900">Gudang Utama Distribusi</strong>
                  </div>
                </div>
              </div>

              {/* Table Barang */}
              <div>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white text-[11px]">
                      <th className="p-2 text-center w-8">No</th>
                      <th className="p-2 text-left">Deskripsi Produk / SKU</th>
                      <th className="p-2 text-center w-24">Jumlah Order</th>
                      <th className="p-2 text-right w-28">Harga HPP (Rp)</th>
                      <th className="p-2 text-right w-32">Subtotal (Rp)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {printModalPo.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 text-center font-mono">{idx + 1}</td>
                        <td className="p-2">
                          <strong className="text-slate-900 block">{it.productName}</strong>
                          <span className="text-[10px] text-slate-500 font-mono">Kode SKU: {it.productId}</span>
                        </td>
                        <td className="p-2 text-center font-mono font-bold">
                          {it.orderQty} {it.unit}
                        </td>
                        <td className="p-2 text-right font-mono">
                          Rp {it.unitPrice.toLocaleString('id-ID')}
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900">
                          Rp {it.subtotal.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-900 font-bold bg-slate-50 text-xs">
                      <td colSpan={4} className="p-2 text-right uppercase">
                        Total Estimasi Nilai Kontrak PO:
                      </td>
                      <td className="p-2 text-right font-mono text-sm font-black text-slate-900">
                        Rp {printModalPo.totalAmount.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Catatan Khusus */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs space-y-1">
                <span className="font-bold text-amber-900 block">Catatan Logistik & Ketentuan Pengiriman:</span>
                <p className="text-[11px] text-amber-800">
                  {printModalPo.notes || 'Area penerimaan / loading dock gudang telah siap. Mohon sertakan Surat Jalan resmi dari supplier / prinsipal saat pengiriman.'}
                </p>
                {printModalPo.etaNote && (
                  <p className="text-[11px] text-amber-900 font-mono font-bold">
                    Target ETA: {printModalPo.etaNote}
                  </p>
                )}
              </div>

              {/* Tanda Tangan */}
              <div className="grid grid-cols-2 gap-8 pt-4 border-t border-slate-200 text-center text-xs">
                <div>
                  <span className="text-slate-500 block mb-12">Diajukan Oleh (Kepala Gudang):</span>
                  <div className="font-bold text-slate-900 border-t border-dashed border-slate-400 pt-1 w-44 mx-auto">
                    ( Bagian Gudang & Stok )
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 block mb-2">Disetujui Oleh (Executive Manager):</span>
                  <div className="p-2 bg-emerald-50 border border-emerald-300 rounded-lg inline-block text-[10px] text-emerald-800 font-mono mb-2">
                    ✓ TERVERIFIKASI PIN DIGITAL<br />
                    {printModalPo.approvedAt || 'Otorisasi Resmi'}
                  </div>
                  <div className="font-bold text-slate-900 border-t border-dashed border-slate-400 pt-1 w-44 mx-auto">
                    ( {printModalPo.approvedBy || 'Executive Manager'} )
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
        {/* Modal Penerbitan PO Resmi Supplier / Prinsipal (Otoritas Manager) */}
      {isDirectPoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <div className="relative w-full max-w-xl bg-slate-900 border-2 border-rose-500/80 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto text-slate-100">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/50 flex items-center justify-center shadow-[0_0_12px_rgba(244,63,94,0.35)]">
                  <FileText className="w-5 h-5 font-black" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight flex items-center gap-2">
                    <span>Penerbitan PO Resmi Supplier / Prinsipal</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400">
                    Otoritas langsung Executive Manager • Status: PO Diterbitkan
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/40">
                  ✓ Otoritas Sah Manager
                </span>
                <button
                  type="button"
                  onClick={() => setIsDirectPoModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handlePublishDirectPO} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              {/* Notice Banner */}
              <div className="p-3 rounded-xl bg-teal-950/30 border border-teal-500/40 text-[11px] text-teal-300 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold text-teal-200">Alur Satu Pintu PO Supplier / Prinsipal:</strong>
                  <p className="text-[10.5px] text-teal-300/90 mt-0.5">
                    PO ini akan langsung berstatus <strong className="text-white">"PO Diterbitkan - Menunggu Kiriman Supplier / Prinsipal"</strong> dan otomatis tersinkronisasi ke modul <strong>Kepala Gudang</strong> pada tab <em>Rencana Barang Masuk (Inbound Manifest)</em> untuk siap diterima saat truk tiba.
                  </p>
                </div>
              </div>

              {/* 1. No. Referensi PO & Supplier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 flex items-center justify-between">
                    <span>No. Referensi PO *</span>
                    <span className="text-[10px] text-rose-400 font-mono">Resmi</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={directPoForm.poNumber}
                    onChange={(e) => setDirectPoForm({ ...directPoForm, poNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs focus:outline-none focus:border-rose-400"
                    placeholder="PO/JACS/YYYYMM/XXXX"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 flex items-center justify-between">
                    <span>Supplier / Prinsipal *</span>
                    <span className="text-[10px] text-slate-400">Tujuan Order</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={directPoForm.supplier}
                    onChange={(e) => setDirectPoForm({ ...directPoForm, supplier: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-rose-400"
                    placeholder="Nama supplier / prinsipal"
                  />
                </div>
              </div>

              {/* 2. SKU Terpilih */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200 flex items-center justify-between">
                  <span>SKU Terpilih *</span>
                  <span className="text-[10px] text-slate-400">Pilih dari Master Katalog</span>
                </label>
                <select
                  value={directPoForm.productId}
                  onChange={(e) => handleSelectDirectSku(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-rose-400 cursor-pointer"
                >
                  {products?.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku || p.id}] {p.name} — Sisa Stok: {p.stock} {p.unit} (HPP: Rp {(p.hpp || 15000).toLocaleString('id-ID')})
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Qty Order & Estimasi Biaya */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 flex items-center justify-between">
                    <span>Qty Order *</span>
                    <span className="text-[10px] text-cyan-400 font-mono">
                      Satuan: {directPoForm.unit}
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      required
                      value={directPoForm.qty}
                      onChange={(e) => handleChangeDirectQty(parseInt(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-black text-sm focus:outline-none focus:border-rose-400"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">
                      {directPoForm.unit}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 flex items-center justify-between">
                    <span>Estimasi Biaya Total (Rp) *</span>
                    <span className="text-[10px] text-slate-400 font-normal">Kalkulasi Kontrak</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-xs text-slate-400 font-bold">Rp</span>
                    <input
                      type="number"
                      min={0}
                      required
                      value={directPoForm.estimatedCost}
                      onChange={(e) => setDirectPoForm({ ...directPoForm, estimatedCost: parseInt(e.target.value) || 0 })}
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-rose-300 font-mono font-black text-sm focus:outline-none focus:border-rose-400"
                    />
                  </div>
                </div>
              </div>

              {/* Live Info Kalkulasi HPP */}
              <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between text-[11px]">
                <span className="text-slate-400">
                  Estimasi HPP Satuan Supplier / Prinsipal:
                </span>
                <span className="font-mono font-bold text-cyan-300">
                  Rp {directPoForm.qty > 0 ? Math.round(directPoForm.estimatedCost / directPoForm.qty).toLocaleString('id-ID') : 0} / {directPoForm.unit}
                </span>
              </div>

              {/* 4. Estimasi Jadwal Truk & Catatan */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200">
                  Estimasi Jadwal Truk Supplier / Prinsipal (ETA) &amp; Instruksi Bongkar:
                </label>
                <input
                  type="text"
                  value={directPoForm.etaNote}
                  onChange={(e) => setDirectPoForm({ ...directPoForm, etaNote: e.target.value })}
                  placeholder="Contoh: Truk Pengiriman Supplier Masuk Pagi Jam 08:30 WITA"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-rose-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200">
                  Catatan Dokumen PO:
                </label>
                <textarea
                  rows={2}
                  value={directPoForm.notes}
                  onChange={(e) => setDirectPoForm({ ...directPoForm, notes: e.target.value })}
                  placeholder="Catatan resmi untuk supplier / prinsipal dan staf gudang..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-rose-400 resize-none"
                />
              </div>

              {/* Footer Summary & Action Buttons */}
              </div>
              <div className="shrink-0 border-t border-slate-800 bg-slate-950/90 px-5 py-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <div className="text-left">
                    <span className="text-slate-400 text-[10px] block">Status Penerbitan Langsung:</span>
                    <span className="text-teal-300 font-mono font-bold">PO Diterbitkan - Menunggu Kiriman Supplier / Prinsipal</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 text-[10px] block">Total Nilai PO:</span>
                    <span className="font-mono text-base font-black text-rose-300">
                      Rp {directPoForm.estimatedCost.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsDirectPoModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 via-pink-600 to-rose-500 hover:from-rose-500 hover:to-pink-500 text-white force-text-white font-black text-xs shadow-[0_0_15px_rgba(244,63,94,0.4)] transition-all cursor-pointer flex items-center gap-2 active:scale-95"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Terbitkan PO Resmi Supplier / Prinsipal</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
          </>
        );
      })()}
    </div>
  );
};

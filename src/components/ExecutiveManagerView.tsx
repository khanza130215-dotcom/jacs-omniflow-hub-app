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
import { PettyCashPanel } from './executive/PettyCashPanel';
import { FinancialReportPanel } from './executive/FinancialReportPanel';
import { ExecutiveAiAdvisor } from './executive/ExecutiveAiAdvisor';
import { calculateStockWarning, StockWarningDetail, generateMarqueeWarningText } from '../utils/stockWarning';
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

  type ManagerTab = 'ai_advisor' | 'charts' | 'petty_cash' | 'laporan' | 'asset' | 'performance' | 'procurement';
  const [activeTab, setActiveTab] = useState<ManagerTab>('ai_advisor');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Deteksi Realtime Produk Stok Kritis (Threshold <= 30%) untuk Ticker Khusus Executive Manager
  const marqueeInfo = useMemo(() => {
    return generateMarqueeWarningText(products);
  }, [products]);

  // Toggle Pemilah Omzet Eksekutif: [Semua] | [Air Minum] | [FMCG Sembako] | [Non-FMCG]
  const [execOmzetFilter, setExecOmzetFilter] = useState<'SEMUA' | 'AIR_MINUM' | 'FMCG_SEMBAKO' | 'NON_FMCG'>('SEMUA');

  const segmentedExecRevenue = useMemo(() => {
    let air = 0;
    let fmcg = 0;
    let nonFmcg = 0;

    orders.forEach((o) => {
      const low = (o.items || '').toLowerCase();
      if (low.includes('beras') || low.includes('minyak') || low.includes('telur') || low.includes('gula') || low.includes('indomie') || low.includes('kopi') || low.includes('sunlight') || low.includes('rinso')) {
        fmcg += o.totalAmount;
      } else if (low.includes('dispenser') || low.includes('pompa') || low.includes('rak') || low.includes('tisu')) {
        nonFmcg += o.totalAmount;
      } else {
        air += o.totalAmount;
      }
    });

    kasirTransactions.forEach((k) => {
      if (k.cartItems && k.cartItems.length > 0) {
        k.cartItems.forEach((it) => {
          const prod = products.find((p) => p.id === it.productId);
          const pCat = it.parentCategory || prod?.parentCategory;
          const sub = it.subtotal || (it.qty * it.unitPrice);
          if (pCat === 'AIR_MINUM') air += sub;
          else if (pCat === 'FMCG_FOOD' || pCat === 'FMCG_NON_FOOD') fmcg += sub;
          else if (pCat === 'NON_FMCG_LOGISTIK') nonFmcg += sub;
          else air += sub;
        });
      } else {
        air += Math.round((k.totalAmount || 0) * 0.70);
        fmcg += Math.round((k.totalAmount || 0) * 0.22);
        nonFmcg += Math.round((k.totalAmount || 0) * 0.08);
      }
    });

    const total = air + fmcg + nonFmcg || 1;
    return {
      SEMUA: total,
      AIR_MINUM: air,
      FMCG_SEMBAKO: fmcg,
      NON_FMCG: nonFmcg,
    };
  }, [orders, kasirTransactions, products]);

  const currentExecOmzet = segmentedExecRevenue[execOmzetFilter];

  // Auto-Scroll ke bagian atas saat ExecutiveManagerView dibuka atau tab navigasi berganti
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }
  }, [activeTab]);

  // Petty Cash State from Centralized OmniFlow Store
  const pettyCashList = state.pettyCashList;
  const pettyCashPlafon = state.pettyCashPlafon;

  const handleUpdatePettyCash = (items: PettyCashItem[]) => {
    dispatch({ type: 'SET_PETTY_CASH_LIST', payload: items });
    showToast('✓ Buku Kas Kecil Berhasil Disinkronkan');
  };

  const handleUpdatePlafon = (newPlafon: number) => {
    dispatch({ type: 'SET_PETTY_CASH_PLAFON', payload: newPlafon });
    showToast('✓ Plafon Kas Kecil Berhasil Diubah');
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // -------------------------------------------------------------
  // TAB 1: AUDIT LABA RUGI & KEUANGAN DETAIL (CALCULATIONS)
  // -------------------------------------------------------------
  const pnlData = useMemo(() => {
    // 1. Gross Revenue (Omzet Kotor)
    const orderOmzet = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const kasirOmzet = kasirTransactions.reduce((sum, k) => sum + (k.totalAmount || 0), 0);
    const grossRevenue = orderOmzet + kasirOmzet;

    // Revenue Breakdown (Galon 19L vs Dus Kemasan)
    let revenueGallon = 0;
    let revenueDus = 0;
    orders.forEach((o) => {
      const itemsStr = (o.items || '').toLowerCase();
      if (itemsStr.includes('dus') || itemsStr.includes('botol') || itemsStr.includes('vit 600') || itemsStr.includes('330ml')) {
        const estDus = Math.round(o.totalAmount * 0.35);
        revenueDus += estDus;
        revenueGallon += (o.totalAmount - estDus);
      } else {
        revenueGallon += o.totalAmount;
      }
    });
    kasirTransactions.forEach((k) => {
      revenueGallon += (k.totalAmount || 0);
    });

    if (revenueGallon === 0 && revenueDus === 0 && grossRevenue > 0) {
      revenueGallon = Math.round(grossRevenue * 0.85);
      revenueDus = Math.round(grossRevenue * 0.15);
    }

    // 2. Total HPP (Cost of Goods Sold)
    let totalHpp = 0;
    orders.forEach((ord) => {
      const matchedProd = products.find((p) => ord.items?.toLowerCase().includes(p.name.toLowerCase()));
      const hppPerUnit = matchedProd?.hpp || 15500;
      totalHpp += (ord.totalGalon || 1) * hppPerUnit;
    });
    kasirTransactions.forEach((trx) => {
      if (trx.cartItems && Array.isArray(trx.cartItems)) {
        trx.cartItems.forEach((it) => {
          const prod = products.find((p) => p.id === it.productId);
          const unitHpp = prod?.hpp || 15000;
          totalHpp += it.qty * unitHpp;
        });
      }
    });

    if (totalHpp === 0 && grossRevenue > 0) {
      totalHpp = Math.round(grossRevenue * 0.76);
    }

    const hppGallon = Math.round(totalHpp * 0.86);
    const hppDus = totalHpp - hppGallon;

    // 3. Gross Profit (Laba Kotor)
    const grossProfit = Math.max(0, grossRevenue - totalHpp);
    const grossMarginPct = grossRevenue > 0 ? Math.round((grossProfit / grossRevenue) * 100) : 24;

    // 4. Kas Kecil Breakdown (Real Data dari Petty Cash)
    const approvedPetty = pettyCashList.filter((it) => it.status === 'DISETUJUI');
    const fuelCost = approvedPetty.filter((it) => it.category === 'BBM Armada').reduce((s, it) => s + it.amount, 0);
    const driverMealCost = approvedPetty.filter((it) => it.category === 'Uang Makan / Jalan Supir').reduce((s, it) => s + it.amount, 0);
    const suppliesCost = approvedPetty.filter((it) => it.category === 'Pembelian Tisu / Segel Galon').reduce((s, it) => s + it.amount, 0);
    const repairCost = approvedPetty.filter((it) => it.category === 'Tambal Ban & Servis Ringan').reduce((s, it) => s + it.amount, 0);
    const maintenanceCost = approvedPetty.filter((it) => it.category === 'Maintenance Mesin Cuci / Filter').reduce((s, it) => s + it.amount, 0);
    const othersCost = approvedPetty.filter((it) => it.category === 'Operasional Depo Lainnya').reduce((s, it) => s + it.amount, 0);
    const totalPettyCash = approvedPetty.reduce((s, it) => s + it.amount, 0);

    // 5. Operating Expenses (Beban Operasional)
    const commissionCost = Math.round(orders.length * 15000 + kasirTransactions.length * 5000);
    const utilityDepoCost = 180000; // Listrik, air, depresiasi mesin cuci
    const totalOpex = commissionCost + totalPettyCash + utilityDepoCost;

    // 6. Net Profit (Estimasi Laba Bersih)
    const netProfit = grossProfit - totalOpex;
    const netMarginPct = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 100) : 15;

    // 7. Real Cashflow Harian
    const cashInflowCash = kasirTransactions.filter((k) => k.paymentMethod === 'Tunai').reduce((s, k) => s + (k.totalAmount || 0), 0);
    const cashInflowTransfer = kasirTransactions.filter((k) => k.paymentMethod === 'Transfer').reduce((s, k) => s + (k.totalAmount || 0), 0);
    const cashInflowQris = kasirTransactions.filter((k) => k.paymentMethod === 'QRIS').reduce((s, k) => s + (k.totalAmount || 0), 0);
    const cashInflowReceivables = 650000; // Pelunasan piutang toko hari ini
    const totalCashInflow = cashInflowCash + cashInflowTransfer + cashInflowQris + cashInflowReceivables;

    const cashOutflowPettyCash = totalPettyCash;
    const cashOutflowCommission = commissionCost;
    const cashOutflowPoProcurement = 4650000; // Pembayaran PO pabrik
    const totalCashOutflow = cashOutflowPettyCash + cashOutflowCommission + cashOutflowPoProcurement;
    const netCashflow = totalCashInflow - (cashOutflowPettyCash + cashOutflowCommission);

    // 8. Neraca Piutang Ringkas
    const totalReceivables = receivables.reduce((s, r) => s + (r.amount || 0), 0) || 4850000;
    const overdueReceivables = Math.round(totalReceivables * 0.28); // > 14 hari
    const currentReceivables = totalReceivables - overdueReceivables; // <= 14 hari
    const collectibilityRatioPct = Math.round((currentReceivables / (totalReceivables || 1)) * 100);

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
      receivablesList: receivables,
    };
  }, [orders, kasirTransactions, products, pettyCashList, receivables]);

  // -------------------------------------------------------------
  // TAB 2: AUDIT STOK & SUSUT ASET (DATA & CALCULATIONS)
  // -------------------------------------------------------------
  const assetData = useMemo(() => {
    const brandBreakdown = [
      {
        brand: 'Aqua 19L',
        totalAsset: 620,
        filled: 450,
        emptyInDepo: 90,
        loanedToStores: 80,
        damaged: 6,
        turnoverDays: 3.2,
        turnoverRate: 'Tinggi (Cepat)',
        color: '#06b6d4',
      },
      {
        brand: 'Le Minerale 15L',
        totalAsset: 280,
        filled: 190,
        emptyInDepo: 50,
        loanedToStores: 40,
        damaged: 4,
        turnoverDays: 4.1,
        turnoverRate: 'Stabil',
        color: '#10b981',
      },
      {
        brand: 'Cleo Smart Gallon',
        totalAsset: 160,
        filled: 110,
        emptyInDepo: 30,
        loanedToStores: 20,
        damaged: 2,
        turnoverDays: 4.8,
        turnoverRate: 'Sedang',
        color: '#f97316',
      },
      {
        brand: 'Vit 19L',
        totalAsset: 110,
        filled: 70,
        emptyInDepo: 25,
        loanedToStores: 15,
        damaged: 2,
        turnoverDays: 5.5,
        turnoverRate: 'Sedang',
        color: '#ec4899',
      },
    ];

    const totalPopulation = brandBreakdown.reduce((s, b) => s + b.totalAsset, 0);
    const totalFilled = brandBreakdown.reduce((s, b) => s + b.filled, 0);
    const totalEmptyDepo = brandBreakdown.reduce((s, b) => s + b.emptyInDepo, 0);
    const totalLoaned = brandBreakdown.reduce((s, b) => s + b.loanedToStores, 0);
    const totalDamaged = brandBreakdown.reduce((s, b) => s + b.damaged, 0);
    const estimatedLossRp = totalDamaged * 40000; // Rp 40.000 estimasi nilai per tabung rusak

    // Warung dengan galon tertahan > 14 hari
    const overdueStores = [
      {
        id: 'OV-01',
        storeName: 'Toko Sumber Rejeki (Pak Haris)',
        phone: '0812-3344-5566',
        daysHeld: 19,
        emptyGallonsHeld: 18,
        brand: 'Aqua 19L',
        depositHeld: 720000,
        address: 'Jl. Ahmad Yani No. 45, Subang',
      },
      {
        id: 'OV-02',
        storeName: 'Warung Bu Siti Cipeundeuy',
        phone: '0813-8877-9922',
        daysHeld: 16,
        emptyGallonsHeld: 12,
        brand: 'Aqua & Le Minerale',
        depositHeld: 480000,
        address: 'Pasar Baru Cipeundeuy Kios B-12',
      },
      {
        id: 'OV-03',
        storeName: 'Pangkalan Berkah Jaya (Kang Asep)',
        phone: '0857-1122-4499',
        daysHeld: 15,
        emptyGallonsHeld: 15,
        brand: 'Cleo 19L',
        depositHeld: 600000,
        address: 'Komplek Griya Asri Blok D No. 8',
      },
    ];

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
  // TAB 3: KINERJA KARYAWAN & ARMADA (KPI & PRODUCTIVITY)
  // -------------------------------------------------------------
  const employeePerformance = useMemo(() => {
    return [
      {
        driverId: 'DRV-01',
        name: 'Pak Bambang Sukoco',
        role: 'Supir Utama Carry Pickup',
        vehicle: 'Carry Pickup (B 9421 KDA)',
        ritase: 4,
        gallonsDelivered: 165,
        casesDelivered: 42,
        avgDropSpeedMinutes: 19,
        successRatePct: 100,
        totalCommissionToday: 135000,
        fuelCostToday: 85000,
        fuelEfficiency: '2.4 Gln/Km',
        status: 'Sedang Mengantar (Drop #4)',
        rating: 4.9,
      },
      {
        driverId: 'DRV-02',
        name: 'Pak Supriadi',
        role: 'Supir Truk Canter Engkel',
        vehicle: 'Truk Canter (B 9012 SUB)',
        ritase: 3,
        gallonsDelivered: 240,
        casesDelivered: 60,
        avgDropSpeedMinutes: 24,
        successRatePct: 98,
        totalCommissionToday: 185000,
        fuelCostToday: 140000,
        fuelEfficiency: '2.8 Gln/Km',
        status: 'Bongkar Muatan di Depo',
        rating: 4.8,
      },
      {
        driverId: 'DRV-03',
        name: 'Kang Dian Kurnia',
        role: 'Kurir Motor Roda 3 Viar',
        vehicle: 'Motor Viar (D 4819 ZK)',
        ritase: 6,
        gallonsDelivered: 95,
        casesDelivered: 20,
        avgDropSpeedMinutes: 14,
        successRatePct: 100,
        totalCommissionToday: 95000,
        fuelCostToday: 40000,
        fuelEfficiency: '3.1 Gln/Km',
        status: 'Standby Rayon Dalam Kota',
        rating: 5.0,
      },
      {
        driverId: 'DRV-04',
        name: 'Pak Hendra Wijaya',
        role: 'Supir Cadangan / Logistik',
        vehicle: 'Carry Pickup (B 9553 KDA)',
        ritase: 2,
        gallonsDelivered: 75,
        casesDelivered: 15,
        avgDropSpeedMinutes: 22,
        successRatePct: 100,
        totalCommissionToday: 65000,
        fuelCostToday: 55000,
        fuelEfficiency: '2.2 Gln/Km',
        status: 'Selesai Antar',
        rating: 4.7,
      },
    ];
  }, []);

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
    }) + ' WIB';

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
      `*Kepada Yth. Prinsipal / Pabrik:* *${po.supplier}*\n` +
      `*Depo Pemesan:* PT Argus Distribusi Logistik\n\n` +
      `Dengan hormat, Manajemen Depo Argus menerbitkan Surat Pesanan Restock resmi:\n\n` +
      `${itemsText}\n\n` +
      `*Total Nilai PO:* Rp ${po.totalAmount.toLocaleString('id-ID')}\n` +
      `*Status:* DISETUJUI EXECUTIVE MANAGER (Valid & Siap Diterima di Depo)\n` +
      `*Catatan Gudang:* ${po.notes || 'Mohon konfirmasi nomor plat armada truk & jadwal bongkar muat'}\n` +
      `-------------------------------------------------\n` +
      `Mohon segera diproses dan kirimkan konfirmasi jadwal kedatangan (ETA). Terima kasih! 🙏📦💧`;

    window.open(`https://wa.me/${supplierPhone}?text=${encodeURIComponent(message)}`, '_blank');
  };

  // State Form Terbitkan PO Cepat (Inline Form)
  const [poForm, setPoForm] = useState({
    poNumber: `PO/JACS/${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}/${Math.floor(1000 + Math.random() * 9000)}`,
    supplier: 'PT Tirta Investama (Aqua)',
    productId: 'SKU-NEW',
    productName: 'Aqua 19L Galon Asli',
    qty: 300,
    unitPrice: 15500,
    etaNote: 'Estimasi Kedatangan: Besok Pagi 08:00 WIB',
  });

  // State Modal Otoritas PO Resmi Pabrik oleh Manager (Triggered via [Form PO ->])
  const [isDirectPoModalOpen, setIsDirectPoModalOpen] = useState(false);
  const [directPoForm, setDirectPoForm] = useState({
    poNumber: '',
    supplier: 'PT Tirta Investama (Aqua)',
    productId: '',
    productName: '',
    unit: 'Dus',
    qty: 100,
    unitPrice: 15500,
    estimatedCost: 1550000,
    etaNote: 'Pengiriman armada truk pabrik: Besok Pagi 08:00 WIB',
    notes: 'PO Resmi Diterbitkan oleh Executive Manager (Otoritas Penuh)',
  });

  const handleOpenDirectPoModal = (d: StockWarningDetail) => {
    const year = new Date().getFullYear();
    const month = String(new Date().getMonth() + 1).padStart(2, '0');
    const randomCode = Math.floor(1000 + Math.random() * 9000);
    const generatedPoNum = `PO/JACS/${year}${month}/${randomCode}`;

    const unitHpp = Number(d.product.hpp || 15500);
    const qty = d.restockRecommendedQty || 100;
    const estCost = d.estimatedCostRp || (qty * unitHpp);

    setDirectPoForm({
      poNumber: generatedPoNum,
      supplier: d.product.supplier || 'PT Tirta Investama (Aqua)',
      productId: d.product.id,
      productName: d.product.name,
      unit: d.product.unit || 'Dus',
      qty: qty,
      unitPrice: unitHpp,
      estimatedCost: estCost,
      etaNote: `Prioritas Drop Truk Pabrik: Besok Pagi 08:00 WIB (Sisa Stok ${d.remainingPct}%)`,
      notes: `PO Resmi Diterbitkan oleh Manager (Buffer 100% - Stok Sisa ${d.remainingPct}%)`,
    });
    setIsDirectPoModalOpen(true);
  };

  const handleSelectDirectSku = (prodId: string) => {
    const prod = products?.find((p) => p.id === prodId);
    if (!prod) return;
    const unitHpp = Number(prod.hpp || 15500);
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
    }) + ' WIB';

    const newPO: PurchaseOrderItem = {
      id: `PO-${Date.now().toString().slice(-4)}`,
      poNumber: directPoForm.poNumber.trim() || `PO/JACS/${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().slice(0, 10),
      supplier: directPoForm.supplier.trim() || 'Principal Pabrik',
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
    showToast(`✓ PO Resmi Pabrik #${newPO.poNumber} Berhasil Diterbitkan! Status: PO Diterbitkan - Menunggu Kiriman Pabrik`);
    setIsDirectPoModalOpen(false);
  };

  const handleCreatePO = (e: React.FormEvent) => {
    e.preventDefault();
    const total = poForm.qty * poForm.unitPrice;
    const nowFormatted = new Date().toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB';

    const newPO: PurchaseOrderItem = {
      id: `PO-${Date.now().toString().slice(-4)}`,
      poNumber: poForm.poNumber || `PO/JACS/${Date.now().toString().slice(-6)}`,
      date: new Date().toISOString().slice(0, 10),
      supplier: poForm.supplier,
      items: [
        {
          productId: poForm.productId || 'SKU-NEW',
          productName: poForm.productName,
          currentStock: 250,
          recommendedQty: poForm.qty,
          orderQty: poForm.qty,
          unit: 'Dus',
          unitPrice: poForm.unitPrice,
          subtotal: total,
        },
      ],
      totalAmount: total,
      status: 'PO Diterbitkan - Menunggu Kiriman Pabrik',
      etaNote: poForm.etaNote,
      notes: 'Penerbitan Kontrak Pengadaan Eksekutif (Resmi Manager)',
      approvedBy: 'Executive Manager',
      approvedAt: nowFormatted,
    };
    const updated = [newPO, ...purchaseOrders];
    updatePOs(updated);
    showToast(`✓ PO Pabrik #${newPO.poNumber} Berhasil Diterbitkan ke ${poForm.supplier}!`);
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
    const text = `Halo Yth. *${store.storeName}*,\n\nKami dari Manajemen Depo ingin mengonfirmasi bahwa saat ini tercatat ada *${store.emptyGallonsHeld} Tabung Galon Kosong (${store.brand})* yang tertahan selama *${store.daysHeld} hari* di lokasi Anda.\n\nMohon bantuannya untuk menyiapkan penarikan tabung kosong tersebut agar tidak terkena denda selisih saldo deposit galon. Terima kasih! 🙏💧`;
    const cleanPhone = store.phone.replace(/\D/g, '').replace(/^0/, '62');
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Rekomendasi Restock PO Pabrik Realtime: Urutkan produk <= 30% di paling atas (critical <= 10% dahulu)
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
      `Kepada: *${d.product.supplier || 'Principal Pabrik Terdaftar'}* (Sales PIC Pabrik)\n` +
      `Dari: JacS DepoHub Logistik & Distribusi\n` +
      `----------------------------------------\n` +
      `Mohon konfirmasi dan proses pesanan restock darurat depo:\n` +
      `• *Produk:* ${d.product.name} [SKU: ${d.product.id}]\n` +
      `• *Sisa Stok Depo:* ${d.currentStock} ${d.product.unit} (Sisa ${d.remainingPct}%, Status: ${d.status === 'critical' ? 'KRITIS' : 'MENIPIS'})\n` +
      `• *Kuantitas Order:* *${d.restockRecommendedQty} ${d.product.unit}* (Target Buffer 100%)\n` +
      `• *Harga Tebus HPP:* Rp ${Number(d.product.hpp || 0).toLocaleString('id-ID')}/${d.product.unit}\n` +
      `• *Estimasi Nilai PO:* Rp ${d.estimatedCostRp.toLocaleString('id-ID')}\n` +
      `----------------------------------------\n` +
      `Mohon jadwal estimasi kedatangan armada pengiriman pabrik masuk ke depo. Terima kasih!`;

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleApplyToPoForm = (d: StockWarningDetail) => {
    setPoForm({
      poNumber: `PO/JACS/${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}/${Math.floor(1000 + Math.random() * 9000)}`,
      supplier: d.product.supplier || 'PT Tirta Investama (Aqua)',
      productId: d.product.id,
      productName: d.product.name,
      qty: d.restockRecommendedQty,
      unitPrice: Number(d.product.hpp || 15000),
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

      {/* Header Bar Executive Manager */}
      <div className="glass-panel p-3 sm:p-4 rounded-xl border border-rose-900/60 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-300 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600 to-pink-700 flex items-center justify-center text-white shadow-[0_0_16px_rgba(244,63,94,0.45)] border border-rose-400/50">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900 uppercase tracking-wider">
                Executive Manager • Deep Monitoring
              </h2>
              <span className="text-[9px] font-mono font-black px-2 py-0.5 rounded bg-rose-600 text-white shadow-xs">
                AUDIT DETAIL
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
              Audit Mikro Finansial Laba Rugi, Susut Aset Tabung, Produktivitas Armada & Pengadaan Pabrik
            </p>
          </div>
        </div>

        {/* Lock Session Button */}
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>SESI MONITORING AKTIF</span>
          </div>

          <button
            type="button"
            onClick={onLockSession}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-black shadow-[0_0_15px_rgba(244,63,94,0.4)] transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
            title="Kunci sesi manajer dan kembali ke tampilan Beranda"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Kunci Sesi Manajer</span>
          </button>
        </div>
      </div>

      {/* 7 Executive Monitoring Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-800 rounded-xl shrink-0">
        <button
          onClick={() => setActiveTab('ai_advisor')}
          className={`flex-1 min-w-[145px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 border ${
            activeTab === 'ai_advisor'
              ? 'bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 text-white border-purple-400 shadow-[0_0_16px_rgba(168,85,247,0.55)]'
              : 'text-purple-900 hover:text-purple-950 dark:text-purple-300 dark:hover:text-white border-purple-300 dark:border-purple-500/30 bg-purple-100 dark:bg-purple-950/20 font-bold'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300 animate-pulse" />
          <span>✨ AI Financial Advisor</span>
        </button>

        <button
          onClick={() => setActiveTab('charts')}
          className={`flex-1 min-w-[130px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'charts'
              ? 'bg-cyan-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.5)]'
              : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>1. Visual Chart & KPI Neon</span>
        </button>

        <button
          onClick={() => setActiveTab('petty_cash')}
          className={`flex-1 min-w-[130px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'petty_cash'
              ? 'bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.5)]'
              : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>2. Kontrol Kas Kecil</span>
        </button>

        <button
          onClick={() => setActiveTab('laporan')}
          className={`flex-1 min-w-[130px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'laporan'
              ? 'bg-rose-600 text-white shadow-[0_0_15px_rgba(244,63,94,0.5)]'
              : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>3. Laporan Keuangan & Bisnis</span>
        </button>

        <button
          onClick={() => setActiveTab('asset')}
          className={`flex-1 min-w-[120px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'asset'
              ? 'bg-rose-600 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)]'
              : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>4. Susut & Sirkulasi Aset</span>
        </button>

        <button
          onClick={() => setActiveTab('performance')}
          className={`flex-1 min-w-[120px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'performance'
              ? 'bg-rose-600 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)]'
              : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>5. Kinerja Armada</span>
        </button>

        <button
          onClick={() => setActiveTab('procurement')}
          className={`flex-1 min-w-[120px] py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'procurement'
              ? 'bg-rose-600 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)]'
              : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>6. Pengadaan & Approval PO</span>
          {pendingApprovalCount > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-amber-400 text-slate-950 font-black animate-pulse shadow-xs">
              {pendingApprovalCount}
            </span>
          )}
        </button>
      </div>

      {/* TOGGLE PEMILAH OMZET EKSEKUTIF */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 [body.light-theme_&]:bg-white border border-rose-900/60 [body.light-theme_&]:border-rose-200 shadow-sm">
        <div className="flex items-center gap-2">
          <CircleDollarSign className="w-4 h-4 text-rose-400" />
          <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 uppercase tracking-wide">
            Pemilah Omzet & Analisis Segmen:
          </span>
          <span className="text-[10px] font-mono text-rose-300 [body.light-theme_&]:text-rose-800 font-bold px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30">
            Rp {currentExecOmzet.toLocaleString('id-ID')}
          </span>
        </div>

        <div className="flex items-center gap-1 bg-slate-950/80 [body.light-theme_&]:bg-slate-100 p-0.5 rounded-lg border border-slate-800 [body.light-theme_&]:border-slate-300 text-xs font-bold">
          <button
            type="button"
            onClick={() => setExecOmzetFilter('SEMUA')}
            className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
              execOmzetFilter === 'SEMUA'
                ? 'bg-rose-600 text-white font-black shadow-sm'
                : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
            }`}
          >
            [Semua]
          </button>
          <button
            type="button"
            onClick={() => setExecOmzetFilter('AIR_MINUM')}
            className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
              execOmzetFilter === 'AIR_MINUM'
                ? 'bg-cyan-600 text-white font-black shadow-sm'
                : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
            }`}
          >
            [Air Minum]
          </button>
          <button
            type="button"
            onClick={() => setExecOmzetFilter('FMCG_SEMBAKO')}
            className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
              execOmzetFilter === 'FMCG_SEMBAKO'
                ? 'bg-emerald-600 text-white font-black shadow-sm'
                : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
            }`}
          >
            [FMCG Sembako]
          </button>
          <button
            type="button"
            onClick={() => setExecOmzetFilter('NON_FMCG')}
            className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
              execOmzetFilter === 'NON_FMCG'
                ? 'bg-purple-600 text-white font-black shadow-sm'
                : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
            }`}
          >
            [Non-FMCG]
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto pr-1 space-y-3 min-h-0">
        
        {/* ========================================================
            TAB 0: AI FINANCIAL & OPERATIONAL ADVISOR
            ======================================================== */}
        {activeTab === 'ai_advisor' && (
          <ExecutiveAiAdvisor
            orders={orders}
            products={products}
            gallonCirculation={gallonCirculation}
            armadaList={armadaList}
            receivables={receivables}
            kasirTransactions={kasirTransactions}
            pettyCashList={pettyCashList}
            purchaseOrders={purchaseOrders}
            onNavigateTab={(tab) => setActiveTab(tab as ManagerTab)}
          />
        )}

        {/* ========================================================
            TAB 1: VISUAL CHART & KPI NEON
            ======================================================== */}
        {activeTab === 'charts' && (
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
        )}

        {/* ========================================================
            TAB 2: KONTROL KAS KECIL & OTORISASI BIAYA
            ======================================================== */}
        {activeTab === 'petty_cash' && (
          <PettyCashPanel
            pettyCashList={pettyCashList}
            plafon={pettyCashPlafon}
            onUpdatePettyCash={handleUpdatePettyCash}
            onUpdatePlafon={handleUpdatePlafon}
          />
        )}

        {/* ========================================================
            TAB 3: LAPORAN KEUANGAN & BISNIS (STANDAR AKUNTANSI)
            ======================================================== */}
        {activeTab === 'laporan' && (
          <div className="space-y-4">
            <FinancialReportPanel reportData={pnlData} />

            {/* Audit Mikro Transaksi Table */}
            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden shadow-sm">
              <div className="p-3 bg-slate-950/80 [body.light-theme_&]:bg-slate-100 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex justify-between items-center">
                <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-rose-400" />
                  <span>Audit Detail Mikro Transaksi (Per Order Penjualan)</span>
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  Menampilkan {orders.length} Faktur
                </span>
              </div>

              <div className="overflow-x-auto max-h-60">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-200 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">No. Faktur / Toko</th>
                      <th className="py-2 px-3">Item Muatan</th>
                      <th className="py-2 px-3 text-right">Omzet Kotor</th>
                      <th className="py-2 px-3 text-right">Estimasi HPP</th>
                      <th className="py-2 px-3 text-right">Laba Kotor</th>
                      <th className="py-2 px-3 text-center">Metode / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                    {orders.map((ord) => {
                      const estHpp = Math.round(ord.totalAmount * 0.77);
                      const estMargin = ord.totalAmount - estHpp;
                      return (
                        <tr key={ord.id} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                          <td className="py-2 px-3 font-sans">
                            <strong className="text-white [body.light-theme_&]:text-slate-900 block leading-tight">{ord.customerName}</strong>
                            <span className="text-[10px] text-slate-400 font-mono">#{ord.id}</span>
                          </td>
                          <td className="py-2 px-3 text-slate-300 [body.light-theme_&]:text-slate-700 truncate max-w-xs font-sans">
                            {ord.items}
                          </td>
                          <td className="py-2 px-3 text-right text-cyan-400 font-bold">
                            Rp {ord.totalAmount.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 text-right text-rose-400">
                            Rp {estHpp.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 text-right text-emerald-400 font-bold">
                            +Rp {estMargin.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 text-center font-sans">
                            <span className={`px-2 py-0.5 rounded text-[9.5px] font-bold ${
                              ord.paymentStatus === 'Lunas'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-amber-500/20 text-amber-400'
                            }`}>
                              {ord.paymentStatus}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 2: AUDIT STOK & SUSUT ASET
            ======================================================== */}
        {activeTab === 'asset' && (
          <div className="space-y-3">
            {/* Top 4 Asset Metric Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Populasi Tabung Depo</span>
                <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                  {assetData.totalPopulation} Tabung
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Asset Modal Perusahaan</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Siaga Terisi di Gudang</span>
                <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                  {assetData.totalFilled} Tabung ({Math.round((assetData.totalFilled / assetData.totalPopulation) * 100)}%)
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Siap Dikirim Armada</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Beredar di Pelanggan</span>
                <span className="text-base sm:text-lg font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono">
                  {assetData.totalLoaned} Tabung ({Math.round((assetData.totalLoaned / assetData.totalPopulation) * 100)}%)
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Dipinjamkan ke Warung</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-rose-500/50 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-400 shadow-md">
                <span className="text-[10px] text-rose-400 uppercase font-black tracking-wider block">Susut Aset (Rusak/Afkir)</span>
                <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-700 font-mono">
                  {assetData.totalDamaged} Tabung
                </span>
                <span className="text-[10px] text-rose-500 font-bold block mt-0.5">Nilai Rugi: Rp {assetData.estimatedLossRp.toLocaleString('id-ID')}</span>
              </div>
            </div>

            {/* Brand Circulation & Turnover Breakdown */}
            <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3">
              <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center justify-between">
                <span>Rasio Perputaran Sirkulasi Tabung per Merek (Turnover Analysis)</span>
                <span className="text-[10px] text-slate-400 font-mono">Audit Siklus Depo</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assetData.brandBreakdown.map((item) => {
                  const filledPct = Math.round((item.filled / item.totalAsset) * 100);
                  const emptyPct = Math.round((item.emptyInDepo / item.totalAsset) * 100);
                  const storePct = Math.round((item.loanedToStores / item.totalAsset) * 100);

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
                        <div style={{ width: `${emptyPct}%`, backgroundColor: '#06b6d4' }} title={`Kosong Depo: ${item.emptyInDepo}`}></div>
                        <div style={{ width: `${storePct}%`, backgroundColor: '#f59e0b' }} title={`Di Toko: ${item.loanedToStores}`}></div>
                      </div>

                      <div className="grid grid-cols-3 gap-1 text-[10px] font-mono text-center pt-1 border-t border-slate-800">
                        <div>
                          <span className="text-emerald-400 block font-bold">{item.filled} Gln</span>
                          <span className="text-slate-500">Terisi ({filledPct}%)</span>
                        </div>
                        <div>
                          <span className="text-cyan-400 block font-bold">{item.emptyInDepo} Gln</span>
                          <span className="text-slate-500">Kosong ({emptyPct}%)</span>
                        </div>
                        <div>
                          <span className="text-amber-400 block font-bold">{item.loanedToStores} Gln</span>
                          <span className="text-slate-500">Di Warung ({storePct}%)</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Susut Aset: Toko Macet Tabung > 14 Hari */}
            <div className="glass-panel p-4 rounded-xl border border-rose-900/60 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-300 space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>Peringatan Risiko Aset: Galon Tertahan di Toko &gt; 14 Hari</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Toko yang menahan tabung kosong depo melewati batas wajar dan berpotensi menjadi kerugian aset.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30 text-[10px] font-mono font-bold">
                  {assetData.overdueStores.length} Toko Berisiko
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
                        Jumlah Tabung: <strong>{store.emptyGallonsHeld} Tabung ({store.brand})</strong> • Jaminan Deposit: Rp {store.depositHeld.toLocaleString('id-ID')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSendOverdueWarningWA(store)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-sm transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Kirim Teguran WA Tagih Galon</span>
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
            {/* Top Employee Overview */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Armada Operasional</span>
                <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                  4 Kendaraan
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Carry, Canter, Viar</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Ritase Selesai</span>
                <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                  15 Trip
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Rata-rata 3.75 Trip/Supir</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Rata-rata Durasi Drop</span>
                <span className="text-base sm:text-lg font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono">
                  19.7 Menit
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Per Toko / Warung</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total Komisi Supir Dibukukan</span>
                <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-700 font-mono">
                  Rp 480.000
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Komisi Pengantaran & Sales</span>
              </div>
            </div>

            {/* Driver Performance Table */}
            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden shadow-sm">
              <div className="p-3 bg-slate-950/80 [body.light-theme_&]:bg-slate-100 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex justify-between items-center">
                <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-rose-400" />
                  <span>Matriks Produktivitas & Efisiensi Supir Pengiriman</span>
                </span>
                <span className="text-[10px] text-slate-400 font-mono">Audit Kinerja Shift 07:00 - 17:00 WIB</span>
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
                          <strong className="text-emerald-400">{emp.gallonsDelivered} Galon</strong>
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
                          <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                            {emp.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 4: PENGADAAN & PO PABRIK
            ======================================================== */}
        {activeTab === 'procurement' && (
          <div className="space-y-3">
            {/* Top 4 Procurement KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">PO Pabrik Aktif</span>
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
                <span className="text-[10px] text-slate-500 block mt-0.5">Kewajiban Tebus Pabrik</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Total PO Selesai Bulan Ini</span>
                <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                  {purchaseOrders.filter((p) => p.status === 'SELESAI').length} Batch
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Sudah Masuk Aset Gudang</span>
              </div>

              <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">Prinsipal AMDK Terhubung</span>
                <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                  4 Pabrik
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Aqua, Le Minerale, Cleo, Vit</span>
              </div>
            </div>

            {/* ANTREAN APPROVAL PO PABRIK (OTORISASI EXECUTIVE MANAGER) */}
            <div className="glass-panel p-4 rounded-xl border border-amber-500/50 [body.light-theme_&]:bg-white [body.light-theme_&]:border-amber-300 shadow-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 [body.light-theme_&]:border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center font-bold">
                    <Key className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                      <span>Antrean Approval PO Pabrik (Otorisasi Manager)</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        pendingApprovalCount > 0
                          ? 'bg-amber-500 text-slate-950 animate-pulse'
                          : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      }`}>
                        {pendingApprovalCount} Pengajuan Menunggu
                      </span>
                    </h3>
                    <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      Otorisasi pengajuan restock dari Kepala Gudang sebelum pesanan resmi diterbitkan ke Prinsipal Pabrik
                    </p>
                  </div>
                </div>
              </div>

              {pendingApprovalPOs.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/40 border border-slate-800/80 text-center [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto mb-1.5 opacity-80" />
                  <p className="text-xs font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Tidak ada antrean PO pabrik yang menunggu approval saat ini.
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
                          Prinsipal/Pabrik: <strong className="text-cyan-400 [body.light-theme_&]:text-cyan-700">{po.supplier}</strong>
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
                            title="Setujui PO Restock Pabrik dengan PIN Otorisasi (Default: 1234)"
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
                className="w-full py-2 px-3 rounded-xl border border-rose-500/50 bg-gradient-to-r from-rose-950/60 via-slate-900 to-amber-950/60 [body.light-theme_&]:from-rose-50 [body.light-theme_&]:via-white [body.light-theme_&]:to-amber-50 shadow-md flex items-center gap-2.5 overflow-hidden select-none group shrink-0"
                title="Peringatan Stok Menipis (<= 30%) - Arahkan mouse untuk menjeda running text"
              >
                {/* Label Badge [E-WARNING STOK] */}
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black tracking-wider shrink-0 uppercase bg-rose-600 text-white shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
                  <span>🚨 E-WARNING STOK ({marqueeInfo.totalLowStockCount} SKU &le; 30%)</span>
                </div>

                {/* Running Ticker Content */}
                <div className="flex-1 overflow-hidden relative">
                  <div className="inline-flex whitespace-nowrap animate-cyber-marquee group-hover:[animation-play-state:paused] text-xs font-mono tracking-wide">
                    <span className="inline-flex items-center gap-4 pr-12">
                      {marqueeInfo.allLowStockItems.map((item, idx) => {
                        const isCritical = item.currentStock <= 0 || item.remainingPct <= 10 || item.status === 'critical';
                        const supName = item.product.supplier || 'Principal Pabrik Terdaftar';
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
                        const supName = item.product.supplier || 'Principal Pabrik Terdaftar';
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
                      3. Rekomendasi Restock PO Pabrik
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
                              Sisa Stok: <strong className="text-white [body.light-theme_&]:text-slate-900">{d.currentStock} {d.product.unit}</strong> • Kapasitas Buffer Ideal: <strong className="text-white [body.light-theme_&]:text-slate-900">{d.maxCapacity} {d.product.unit}</strong> • Supplier: <strong className="text-cyan-400">{d.product.supplier || 'Principal Pabrik'}</strong>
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
                                title="Buka Form PO untuk langsung menerbitkan PO Resmi Pabrik"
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
                  <span>Terbitkan Surat Pesanan Baru ke Pabrik (Purchase Order)</span>
                </span>
              </h3>

              <form onSubmit={handleCreatePO} className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Prinsipal Pabrik:</label>
                  <select
                    value={poForm.supplier}
                    onChange={(e) => setPoForm({ ...poForm, supplier: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    <option value="PT Tirta Investama (Aqua)">PT Tirta Investama (Aqua)</option>
                    <option value="PT Mayora Tirta (Le Minerale)">PT Mayora Tirta (Le Minerale)</option>
                    <option value="PT Sariguna Primatirta (Cleo)">PT Sariguna Primatirta (Cleo)</option>
                    <option value="PT Tirta Investama (Vit)">PT Tirta Investama (Vit)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Nama Produk / SKU:</label>
                  <input
                    type="text"
                    required
                    value={poForm.productName}
                    onChange={(e) => setPoForm({ ...poForm, productName: e.target.value })}
                    placeholder="Contoh: Aqua 19L Galon Asli"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Jumlah Pesanan (Tabung):</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={poForm.qty}
                    onChange={(e) => setPoForm({ ...poForm, qty: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Harga Kontrak Tebus HPP (Rp):</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={poForm.unitPrice}
                    onChange={(e) => setPoForm({ ...poForm, unitPrice: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-rose-400 font-mono font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300"
                  />
                </div>

                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Estimasi Jadwal Truk Masuk Gudang:</label>
                  <input
                    type="text"
                    value={poForm.etaNote}
                    onChange={(e) => setPoForm({ ...poForm, etaNote: e.target.value })}
                    placeholder="Misal: Truk Hino Danone Masuk 08:30 WIB Besok"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 text-white font-black text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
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
                              <span>PO Diterbitkan - Menunggu Kiriman Pabrik</span>
                            </span>
                          )}
                          {isApprovedWaitArrival && !isPoDiterbitkan && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center gap-1">
                              <CheckCircle2 className="w-2.5 h-2.5 text-teal-400" />
                              <span>Disetujui (Menunggu Pengiriman Pabrik)</span>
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

                          {/* JIKA DISETUJUI: Tombol Kirim WA ke Pabrik */}
                          {isApprovedWaitArrival && (
                            <button
                              type="button"
                              onClick={() => handleSendPoWA(po)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-sm cursor-pointer flex items-center gap-1 active:scale-95 transition-all"
                              title="Kirim pesan rincian PO via WhatsApp ke Pabrik"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>💬 Kirim Pesan WA ke Pabrik</span>
                            </button>
                          )}

                          {/* Validasi Barang Tiba jika belum SELESAI dan bukan DITOLAK */}
                          {!isCompleted && !isRejected && (
                            <button
                              type="button"
                              onClick={() => handleValidateArrival(po.id)}
                              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-black text-[11px] shadow-sm transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                              title="Validasi kedatangan barang pabrik dan tambah stok gudang"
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
          MODAL 1: OTORISASI SETUJUI PO DENGAN PIN (Default: 1234)
          ======================================================== */}
      {pinModalPo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <Key className="w-5 h-5" />
                <h3 className="text-sm font-black text-white">
                  Otorisasi Approval PO Restock Pabrik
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
                  Tolak Pengajuan PO Pabrik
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
                <span>Dokumen Resmi Surat Pesanan (PO Pabrik)</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendPoWA(printModalPo)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Kirim WA ke Pabrik</span>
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
                    PT ARGUS DISTRIBUSI LOGISTIK
                  </h1>
                  <p className="text-[11px] text-slate-600">
                    Depo Pusat Distribusi AMDK & Consumer Goods Subang Raya
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Jl. Raya Logistik Subang No. 88 • Telp: (0260) 412345 • Email: procurement@argusdistribusi.co.id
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
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Ditujukan Kepada Prinsipal:</span>
                  <strong className="text-sm font-black text-slate-900 block">{printModalPo.supplier}</strong>
                  <span className="text-[11px] text-slate-600">Divisi Penjualan & Distribusi AMDK</span>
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
                    <strong className="text-slate-900">Gudang Utama Depo Argus</strong>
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
                  {printModalPo.notes || 'Tabung galon kosong / koli tukar guling telah siap di loading dock depo. Mohon bawa Surat Jalan resmi dari pabrik saat pengiriman.'}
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
        {/* Modal Penerbitan PO Resmi Pabrik (Otoritas Manager) */}
      {isDirectPoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-xl bg-slate-900 border-2 border-rose-500/80 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-slate-100">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/50 flex items-center justify-center shadow-[0_0_12px_rgba(244,63,94,0.35)]">
                  <FileText className="w-5 h-5 font-black" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight flex items-center gap-2">
                    <span>Penerbitan PO Resmi Pabrik</span>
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
            <form onSubmit={handlePublishDirectPO} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Notice Banner */}
              <div className="p-3 rounded-xl bg-teal-950/30 border border-teal-500/40 text-[11px] text-teal-300 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold text-teal-200">Alur Satu Pintu PO Pabrik:</strong>
                  <p className="text-[10.5px] text-teal-300/90 mt-0.5">
                    PO ini akan langsung berstatus <strong className="text-white">"PO Diterbitkan - Menunggu Kiriman Pabrik"</strong> dan otomatis tersinkronisasi ke modul <strong>Kepala Gudang</strong> pada tab <em>Rencana Barang Masuk (Inbound Manifest)</em> untuk siap diterima saat truk tiba.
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
                    placeholder="PO/JACS/202610/XXXX"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 flex items-center justify-between">
                    <span>Supplier / Prinsipal Pabrik *</span>
                    <span className="text-[10px] text-slate-400">Tujuan Order</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={directPoForm.supplier}
                    onChange={(e) => setDirectPoForm({ ...directPoForm, supplier: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-rose-400"
                    placeholder="Contoh: PT Tirta Investama (Aqua)"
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
                  Estimasi HPP Satuan Tebus Pabrik:
                </span>
                <span className="font-mono font-bold text-cyan-300">
                  Rp {directPoForm.qty > 0 ? Math.round(directPoForm.estimatedCost / directPoForm.qty).toLocaleString('id-ID') : 0} / {directPoForm.unit}
                </span>
              </div>

              {/* 4. Estimasi Jadwal Truk & Catatan */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200">
                  Estimasi Jadwal Truk Pabrik (ETA) &amp; Instruksi Bongkar:
                </label>
                <input
                  type="text"
                  value={directPoForm.etaNote}
                  onChange={(e) => setDirectPoForm({ ...directPoForm, etaNote: e.target.value })}
                  placeholder="Contoh: Truk Wingbox Danone Masuk Pagi Jam 08:30 WIB"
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
                  placeholder="Catatan resmi untuk principal pabrik dan staf gudang..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-rose-400 resize-none"
                />
              </div>

              {/* Footer Summary & Action Buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-[11px]">
                <div className="text-left">
                  <span className="text-slate-400 text-[10px] block">Status Penerbitan Langsung:</span>
                  <span className="text-teal-300 font-mono font-bold">PO Diterbitkan - Menunggu Kiriman Pabrik</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 text-[10px] block">Total Nilai PO:</span>
                  <span className="font-mono text-base font-black text-rose-300">
                    Rp {directPoForm.estimatedCost.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsDirectPoModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 via-pink-600 to-rose-500 hover:from-rose-500 hover:to-pink-500 text-white font-black text-xs shadow-[0_0_15px_rgba(244,63,94,0.4)] transition-all cursor-pointer flex items-center gap-2 active:scale-95"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Terbitkan PO Resmi Pabrik</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
    </div>
  );
};

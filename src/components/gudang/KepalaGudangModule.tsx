import React, { useState, useEffect, useMemo } from 'react';
import {
  ArmadaItem,
  DispatchAssignment,
  OrderItem,
  ProductMasterItem,
  CustomerMasterItem,
  CommissionSchemeConfig,
  GallonStock,
  ActiveMenu,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  InboundReceiptLog,
} from '../../types';
import { SirkulasiGalonView } from '../SirkulasiGalonView';
import { ThermalReceiptModal } from '../ThermalReceiptModal';
import { PurchaseOrderModal } from '../PurchaseOrderModal';
import { ProductModal } from '../ProductModal';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { calculateStockWarning } from '../../utils/stockWarning';
import { getVehicleWeightInfo } from '../ArmadaView';
import { ProductCategoryBadge } from '../../utils/categoryBadge';
import {
  Truck,
  Boxes,
  RotateCcw,
  Warehouse,
  FileText,
  Search,
  Plus,
  Printer,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Clock,
  Phone,
  Layers,
  ChevronRight,
  ShieldCheck,
  Send,
  Navigation,
  Sparkles,
  PackageCheck,
  Eye,
  RefreshCw,
  X,
  Package,
  ChevronDown,
  History,
  Check,
} from 'lucide-react';

export type KepalaGudangTab = 'armada' | 'master-data' | 'sirkulasi-galon' | 'po-pabrik';

export interface KepalaGudangModuleProps {
  initialTab?: KepalaGudangTab;
  armadaList: ArmadaItem[];
  onAddArmada?: (item: ArmadaItem) => void;
  onUpdateArmada?: (item: ArmadaItem) => void;
  dispatchAssignments?: Record<string, DispatchAssignment>;
  onUpdateDispatchAssignment?: (updated: DispatchAssignment) => void;
  orders?: OrderItem[];
  onUpdateDeliveryStatus?: (orderId: string, status: OrderItem['deliveryStatus']) => void;
  products?: ProductMasterItem[];
  onAddProduct?: (product: ProductMasterItem) => void;
  onUpdateProducts?: (products: ProductMasterItem[]) => void;
  customers?: CustomerMasterItem[];
  onAddCustomer?: (customer: CustomerMasterItem, andAddToMap?: boolean) => void;
  commissionConfig?: CommissionSchemeConfig;
  onUpdateCommissionConfig?: (config: CommissionSchemeConfig) => void;
  gallonCirculation: GallonStock[];
  onUpdateGallonCirculation?: (updated: GallonStock[]) => void;
  onNavigateTab?: (menu: ActiveMenu) => void;
  purchaseOrders?: PurchaseOrderItem[];
  onAddPurchaseOrder?: (po: PurchaseOrderItem) => void;
  onUpdatePurchaseOrders?: (newOrders: PurchaseOrderItem[]) => void;
}

export const KepalaGudangModule: React.FC<KepalaGudangModuleProps> = ({
  initialTab = 'armada',
  armadaList: propArmadaList,
  onAddArmada,
  onUpdateArmada,
  dispatchAssignments: propDispatchAssignments,
  onUpdateDispatchAssignment,
  orders: propOrders,
  onUpdateDeliveryStatus,
  products: propProducts,
  onAddProduct,
  onUpdateProducts,
  customers: propCustomers,
  onAddCustomer,
  commissionConfig: propCommissionConfig,
  onUpdateCommissionConfig,
  gallonCirculation: propGallonCirculation,
  onUpdateGallonCirculation,
  onNavigateTab,
  purchaseOrders: propPurchaseOrders,
  onAddPurchaseOrder,
  onUpdatePurchaseOrders,
}) => {
  const { state, dispatch } = useOmniFlow();
  const armadaList = propArmadaList && propArmadaList.length > 0 ? propArmadaList : state.armada;
  const dispatchAssignments = propDispatchAssignments ?? state.dispatchAssignments;
  const orders = propOrders ?? state.deliveryNotes;
  const products = propProducts ?? state.products;
  const customers = propCustomers ?? state.customers;
  const commissionConfig = propCommissionConfig ?? state.commissionConfig;
  const gallonCirculation = propGallonCirculation ?? state.gallonCirculation;
  const purchaseOrders = propPurchaseOrders ?? state.purchaseOrders;

  const [activeTab, setActiveTab] = useState<KepalaGudangTab>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Notifications
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Modals
  const [selectedOrderForSJ, setSelectedOrderForSJ] = useState<OrderItem | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);

  // =========================================================================
  // STATE & HANDLERS: PENERIMAAN BERTAHAP (PARTIAL INBOUND) PO PABRIK
  // =========================================================================
  const [selectedPoForInbound, setSelectedPoForInbound] = useState<PurchaseOrderItem | null>(null);
  const [inboundQty, setInboundQty] = useState<number>(300);
  const [inboundTruckPlate, setInboundTruckPlate] = useState<string>('');
  const [inboundDriverName, setInboundDriverName] = useState<string>('');
  const [inboundNotes, setInboundNotes] = useState<string>('');
  const [inboundFilter, setInboundFilter] = useState<'Semua' | 'Siap Terima' | 'Menunggu Approval' | 'Selesai'>('Semua');
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  const togglePoLogs = (poId: string) => {
    setExpandedLogs((prev) => ({
      ...prev,
      [poId]: !prev[poId],
    }));
  };

  const approvedInboundCount = useMemo(() => {
    return purchaseOrders.filter(
      (p) =>
        p.status.includes('PO Diterbitkan') ||
        p.status.includes('Disetujui') ||
        p.status.startsWith('Diterima Sebagian')
    ).length;
  }, [purchaseOrders]);

  const filteredInboundPOs = useMemo(() => {
    return purchaseOrders.filter((po) => {
      const isApproved =
        po.status.includes('PO Diterbitkan') ||
        po.status.includes('Disetujui') ||
        po.status.startsWith('Diterima Sebagian');
      const isWaiting = po.status === 'Menunggu Approval Manager';
      const isClosed = po.status === 'Selesai Penuh (Closed)' || po.status === 'SELESAI';

      if (inboundFilter === 'Siap Terima') return isApproved;
      if (inboundFilter === 'Menunggu Approval') return isWaiting;
      if (inboundFilter === 'Selesai') return isClosed;
      return true;
    });
  }, [purchaseOrders, inboundFilter]);

  const handleOpenInboundModal = (po: PurchaseOrderItem) => {
    setSelectedPoForInbound(po);
    const targetItem = po.items[0];
    const targetQty = targetItem ? targetItem.orderQty : 0;
    const currentReceived = po.totalReceivedQty || (targetItem?.receivedQty || 0);
    const remaining = Math.max(0, targetQty - currentReceived);
    setInboundQty(remaining > 0 ? remaining : targetQty);
    setInboundTruckPlate('');
    setInboundDriverName('');
    setInboundNotes('');
  };

  const handleConfirmInboundReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPoForInbound) return;
    if (inboundQty <= 0) {
      showToast('⚠️ Qty fisik turun harus lebih dari 0');
      return;
    }

    const targetItem = selectedPoForInbound.items[0];
    const targetQty = targetItem ? targetItem.orderQty : 0;
    const prevReceived = selectedPoForInbound.totalReceivedQty || (targetItem?.receivedQty || 0);
    const newTotalReceived = prevReceived + inboundQty;
    const remaining = Math.max(0, targetQty - newTotalReceived);

    const isComplete = newTotalReceived >= targetQty;
    const newStatus: PurchaseOrderStatus = isComplete
      ? 'Selesai Penuh (Closed)'
      : `Diterima Sebagian (${newTotalReceived}/${targetQty}) - Sisa ${remaining}`;

    dispatch({
      type: 'CONFIRM_INBOUND_PO',
      payload: {
        poId: selectedPoForInbound.id,
        inboundQty,
        truckPlate: inboundTruckPlate,
        driverName: inboundDriverName,
        notes: inboundNotes,
      },
    });

    // Auto-expand logs for this PO so the user sees the newly added log entry
    setExpandedLogs((prev) => ({ ...prev, [selectedPoForInbound.id]: true }));

    showToast(
      `✓ Inbound Sukses! +${inboundQty} ${targetItem?.unit || 'Unit'} masuk stok. Status: ${newStatus}`
    );
    setSelectedPoForInbound(null);
  };

  // Quick Load / Armada Edit Mini Modal
  const [editingArmada, setEditingArmada] = useState<ArmadaItem | null>(null);
  const [tempKoliLoad, setTempKoliLoad] = useState<number>(0);

  // =========================================================================
  // STATE: TAB 1 (PENGIRIMAN & ARMADA)
  // =========================================================================
  // Split Kiri: Surat Jalan Search & Filter
  const [sjSearchQuery, setSjSearchQuery] = useState('');
  const [sjStatusFilter, setSjStatusFilter] = useState<'Semua' | 'PO Toko Terverifikasi' | 'Siap Muat' | 'Sedang Antar' | 'Terkirim'>('Semua');

  // Split Kanan: Armada Filter
  const [armadaTypeFilter, setArmadaTypeFilter] = useState<'Semua' | 'Mobil' | 'Viar'>('Semua');

  // Filtered Surat Jalan (Derived from Orders)
  const filteredSuratJalan = useMemo(() => {
    return orders.filter((o) => {
      const matchSearch =
        o.id.toLowerCase().includes(sjSearchQuery.toLowerCase()) ||
        o.customerName.toLowerCase().includes(sjSearchQuery.toLowerCase()) ||
        (o.driver && o.driver.toLowerCase().includes(sjSearchQuery.toLowerCase()));

      let statusCategory = 'Siap Muat';
      if (o.deliveryStatus === 'PO Toko Terverifikasi' || o.status === 'PO Toko Terverifikasi') {
        statusCategory = 'PO Toko Terverifikasi';
      } else if (o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR') {
        statusCategory = 'Sedang Antar';
      } else if (o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI') {
        statusCategory = 'Terkirim';
      }

      const isUnsettledPoToko =
        !o.isKasirSettled &&
        (o.deliveryStatus === 'PO Toko Terverifikasi' ||
          o.status === 'PO Toko Terverifikasi' ||
          Boolean(o.allocatedQtyApplied) ||
          Boolean(o.orderNotes?.includes('[PO Toko Terverifikasi]')));

      const matchStatus =
        sjStatusFilter === 'Semua' ||
        (sjStatusFilter === 'PO Toko Terverifikasi' ? isUnsettledPoToko : statusCategory === sjStatusFilter);
      return matchSearch && matchStatus;
    });
  }, [orders, sjSearchQuery, sjStatusFilter]);

  // Filtered Armada
  const filteredArmada = useMemo(() => {
    return armadaList.filter((a) => {
      if (armadaTypeFilter === 'Semua') return true;
      const isViar =
        a.vehicleType.toLowerCase().includes('viar') ||
        a.vehicleType.toLowerCase().includes('roda') ||
        a.vehicleType.toLowerCase().includes('motor');
      if (armadaTypeFilter === 'Viar') return isViar;
      return !isViar;
    });
  }, [armadaList, armadaTypeFilter]);

  const activeArmadaCount = armadaList.filter(
    (a) => a.status === 'Sedang Jalan' || a.status === 'Dalam Pengantaran'
  ).length;

  // =========================================================================
  // STATE: TAB 2 (STOK GUDANG & MASTER)
  // =========================================================================
  // Split Kiri: SKU Search & Category
  const [skuSearchQuery, setSkuSearchQuery] = useState('');
  const [selectedSkuCategory, setSelectedSkuCategory] = useState<string>('Semua');

  const filteredSkuProducts = useMemo(() => {
    return products.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(skuSearchQuery.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(skuSearchQuery.toLowerCase())) ||
        (p.barcode && p.barcode.toLowerCase().includes(skuSearchQuery.toLowerCase()));
      const matchCategory =
        selectedSkuCategory === 'Semua' ||
        p.category === selectedSkuCategory ||
        p.parentCategory === selectedSkuCategory;
      return matchSearch && matchCategory;
    });
  }, [products, skuSearchQuery, selectedSkuCategory]);

  // Split Kanan: Mode Panel (Buffer Alert vs Log Mutasi Stok InventoryMovements)
  const [masterRightPanelTab, setMasterRightPanelTab] = useState<'buffer' | 'movements'>('buffer');
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('ALL');

  const inventoryMovements = state.inventoryMovements || [];
  const filteredMovements = useMemo(() => {
    return inventoryMovements.filter((mv) => {
      const matchType = movementTypeFilter === 'ALL' || mv.type === movementTypeFilter;
      const q = skuSearchQuery.trim().toLowerCase();
      const matchQuery =
        !q ||
        mv.productName.toLowerCase().includes(q) ||
        (mv.sku || '').toLowerCase().includes(q) ||
        mv.referenceId.toLowerCase().includes(q) ||
        (mv.customerOrSupplier || '').toLowerCase().includes(q);
      return matchType && matchQuery;
    });
  }, [inventoryMovements, movementTypeFilter, skuSearchQuery]);

  // Split Kanan: Buffer Stock Calculations
  const bufferAnalysis = useMemo(() => {
    const list = products.map((p) => {
      const warning = calculateStockWarning(p);
      return {
        product: p,
        warning,
        stock: p.stock,
        minBuffer: p.minStock || 100,
        maxCapacity: p.maxCapacity || (p.minStock ? p.minStock * 4 : 1000),
        pct: warning.remainingPct,
        status: warning.status,
      };
    });

    const criticalItems = list.filter((item) => item.status === 'critical');
    const warningItems = list.filter((item) => item.status === 'warning');
    const safeItems = list.filter((item) => item.status === 'safe');

    return {
      all: list,
      criticalItems,
      warningItems,
      safeItems,
      criticalCount: criticalItems.length,
      warningCount: warningItems.length,
    };
  }, [products]);

  // Handlers
  const handleUpdateSjStatus = (orderId: string, newStatus: OrderItem['deliveryStatus']) => {
    if (onUpdateDeliveryStatus) {
      onUpdateDeliveryStatus(orderId, newStatus);
    } else {
      dispatch({ type: 'UPDATE_DELIVERY_STATUS', payload: { orderId, status: newStatus } });
      showToast(`✓ Surat Jalan ${orderId} diperbarui: ${newStatus}`);
    }
  };

  const handleSaveArmadaLoad = () => {
    if (!editingArmada) return;
    const updatedArmada: ArmadaItem = {
      ...editingArmada,
      currentLoadKoli: tempKoliLoad,
      currentLoad: tempKoliLoad,
      status: tempKoliLoad > 0 ? 'Sedang Jalan' : 'Siap Muat',
    };
    if (onUpdateArmada) {
      onUpdateArmada(updatedArmada);
    } else {
      dispatch({ type: 'UPDATE_ARMADA', payload: updatedArmada });
    }
    showToast(`✓ Muatan ${editingArmada.plateNumber} diperbarui: ${tempKoliLoad} Koli`);
    setEditingArmada(null);
  };

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden select-none [body.light-theme_&]:text-slate-800">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 animate-bounce bg-gradient-to-r from-emerald-600 to-teal-500 text-white px-4 py-2.5 rounded-xl shadow-[0_0_20px_rgba(16,185,129,0.5)] border border-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-200" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TOPBAR: KEPALA GUDANG HEADER & GLOWING EMERALD TAB SWITCHER */}
      {/* ===================================================================== */}
      <div className="shrink-0 rounded-2xl bg-slate-900/90 border border-emerald-500/30 p-2.5 sm:p-3 backdrop-blur-xl shadow-[0_0_20px_rgba(16,185,129,0.15)] flex flex-wrap items-center justify-between gap-3">
        {/* Module Title */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-slate-950 flex items-center justify-center font-black shadow-[0_0_15px_rgba(16,185,129,0.45)]">
            <Warehouse className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-white tracking-wide">
                Kepala Gudang - Logistik &amp; Master Inventarisasi
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shadow-[0_0_10px_rgba(16,185,129,0.25)]">
                Hub Logistics Command
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Pusat monitoring surat jalan pengiriman, radar armada drop point, master SKU universal, dan alert buffer kritis.
            </p>
          </div>
        </div>

        {/* =================================================================== */}
        {/* GLOWING EMERALD (#10b981) 3-TAB SWITCHER SUB-MENU */}
        {/* =================================================================== */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-emerald-500/30 shadow-inner">
          {/* Tab 1: Pengiriman & Armada */}
          <button
            type="button"
            onClick={() => setActiveTab('armada')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'armada'
                ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 text-emerald-300 border border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.45)] font-black'
                : 'text-slate-400 hover:text-emerald-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Truck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pengiriman &amp; Armada</span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                activeArmadaCount > 0
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 shadow-[0_0_8px_rgba(16,185,129,0.3)]'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {activeArmadaCount} Jalan
            </span>
          </button>

          {/* Tab 2: Stok Gudang & Master */}
          <button
            type="button"
            onClick={() => setActiveTab('master-data')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'master-data'
                ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 text-emerald-300 border border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.45)] font-black'
                : 'text-slate-400 hover:text-emerald-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Boxes className="w-3.5 h-3.5 text-emerald-400" />
            <span>Stok Gudang &amp; Master</span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                bufferAnalysis.criticalCount > 0
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 animate-pulse'
                  : 'bg-slate-800 text-emerald-300 border-slate-700'
              }`}
            >
              {products.length} SKU {bufferAnalysis.criticalCount > 0 ? `(${bufferAnalysis.criticalCount} Kritis)` : ''}
            </span>
          </button>

          {/* Tab 3: Klaim Retur & Aset */}
          <button
            type="button"
            onClick={() => setActiveTab('sirkulasi-galon')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'sirkulasi-galon'
                ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 text-emerald-300 border border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.45)] font-black'
                : 'text-slate-400 hover:text-emerald-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
            <span>Klaim Retur &amp; Aset</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-slate-800 text-emerald-300 border border-slate-700">
              Multi-Asset
            </span>
          </button>

          {/* Tab 4: Rencana Barang Masuk (Inbound Manifest) */}
          <button
            type="button"
            onClick={() => setActiveTab('po-pabrik')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'po-pabrik'
                ? 'bg-gradient-to-r from-amber-500/25 to-orange-500/25 text-amber-300 border border-amber-500/60 shadow-[0_0_16px_rgba(245,158,11,0.45)] font-black'
                : 'text-slate-400 hover:text-amber-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>Rencana Barang Masuk (Inbound Manifest)</span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                approvedInboundCount > 0
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 animate-pulse'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {approvedInboundCount > 0 ? `${approvedInboundCount} Siap Terima` : `${purchaseOrders.length} PO`}
            </span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB CONTENT: 2-PANEL SPLIT FOR TAB 1 & TAB 2, OR FULL VIEW TAB 3 */}
      {/* ===================================================================== */}
      <div className="flex-1 min-h-0 overflow-hidden rounded-2xl">
        {/* =================================================================== */}
        {/* TAB 1: PENGIRIMAN & ARMADA -> SPLIT PANEL (1/2 KIRI & 1/2 KANAN) */}
        {/* =================================================================== */}
        {activeTab === 'armada' && (
          <div className="h-full flex flex-col lg:flex-row gap-0 rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950/70 shadow-2xl">
            {/* ------------------------------------------------------------- */}
            {/* SPLIT KIRI: [📄 MONITORING SURAT JALAN & MANIFEST PENGIRIMAN] */}
            {/* ------------------------------------------------------------- */}
            <div className="w-full lg:w-1/2 flex flex-col h-full overflow-hidden bg-slate-900/60 backdrop-blur-xl">
              {/* Header Split Kiri */}
              <div className="p-3 border-b border-slate-800/80 shrink-0 bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/40 shadow-xs">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                      <span>Monitoring Surat Jalan (SJ)</span>
                      <span className="px-1.5 py-0.2 text-[9px] font-mono bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/40">
                        {filteredSuratJalan.length} Dokumen
                      </span>
                    </h2>
                    <p className="text-[10px] text-slate-400">
                      Manifest muatan drop, supir bertugas, dan bukti fisik pengiriman
                    </p>
                  </div>
                </div>

                {/* Filter Status Surat Jalan */}
                <div className="flex items-center gap-1 text-[10px] font-bold overflow-x-auto">
                  {(['Semua', 'PO Toko Terverifikasi', 'Siap Muat', 'Sedang Antar', 'Terkirim'] as const).map((st) => {
                    const count =
                      st === 'PO Toko Terverifikasi'
                        ? orders.filter(
                            (o) =>
                              !o.isKasirSettled &&
                              (o.deliveryStatus === 'PO Toko Terverifikasi' ||
                                o.status === 'PO Toko Terverifikasi' ||
                                Boolean(o.allocatedQtyApplied) ||
                                Boolean(o.orderNotes?.includes('[PO Toko Terverifikasi]')))
                          ).length
                        : 0;

                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setSjStatusFilter(st)}
                        className={`px-2 py-0.8 rounded cursor-pointer transition-all shrink-0 flex items-center gap-1 ${
                          sjStatusFilter === st
                            ? 'bg-emerald-500 text-slate-950 font-black shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                            : 'text-slate-400 hover:text-white bg-slate-800/60'
                        }`}
                      >
                        <span>{st === 'PO Toko Terverifikasi' ? 'PO Toko (Antrean Muat)' : st}</span>
                        {count > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-cyan-400 text-slate-950 font-mono text-[9px] font-extrabold animate-pulse">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Search SJ bar */}
              <div className="p-2.5 border-b border-slate-800/80 bg-slate-950/40 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari No. SJ, Pelanggan, atau Nama Supir..."
                    value={sjSearchQuery}
                    onChange={(e) => setSjSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-900 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              {/* List of Surat Jalan Cards (Independent Scroll) */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
                {filteredSuratJalan.length === 0 ? (
                  <div className="h-48 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                    <FileText className="w-8 h-8 text-slate-600 mb-2" />
                    <p className="text-xs font-semibold">Tidak ada Surat Jalan dalam status ini.</p>
                  </div>
                ) : (
                  filteredSuratJalan.map((order, idx) => {
                    const isPoTokoOrder =
                      order.deliveryStatus === 'PO Toko Terverifikasi' ||
                      order.status === 'PO Toko Terverifikasi' ||
                      Boolean(order.allocatedQtyApplied) ||
                      Boolean(order.orderNotes?.includes('[PO Toko Terverifikasi]'));
                    const isVerifiedPO =
                      order.deliveryStatus === 'PO Toko Terverifikasi' ||
                      order.status === 'PO Toko Terverifikasi';
                    const isDelivered = order.deliveryStatus === 'Terkirim' || order.deliveryStatus === 'SELESAI';
                    const isInTransit = order.deliveryStatus === 'Dalam Pengiriman' || order.deliveryStatus === 'DIANTAR';

                    return (
                      <div
                        key={order.id || idx}
                        className={`p-3 rounded-xl border transition-all duration-200 bg-slate-900/70 hover:bg-slate-900 ${
                          isVerifiedPO
                            ? 'border-cyan-500/80 shadow-[0_0_15px_rgba(6,182,212,0.25)] bg-slate-900/90'
                            : isInTransit
                            ? 'border-emerald-500/60 shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                            : isDelivered
                            ? 'border-slate-700/70 opacity-80'
                            : 'border-amber-500/50'
                        }`}
                      >
                        {/* SJ Card Header */}
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-black text-emerald-400">
                              SJ-{order.id.replace('ORD-', '')}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              (Order #{order.id})
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isPoTokoOrder && (
                              <span
                                className={`text-[9px] font-mono px-2 py-0.5 rounded-full font-bold border ${
                                  order.isKasirSettled
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                                }`}
                              >
                                {order.isKasirSettled
                                  ? `✓ Faktur Lunas (${order.settledInvoiceId || 'Kasir'})`
                                  : '🔒 Allocated • Menunggu Faktur Kasir'}
                              </span>
                            )}
                            {isVerifiedPO ? (
                              <span className="text-[9px] font-mono px-2 py-0.5 rounded-full font-bold border bg-cyan-500/20 text-cyan-300 border-cyan-400/60 shadow-[0_0_10px_rgba(6,182,212,0.3)] animate-pulse">
                                📦 PO Toko Terverifikasi (Siap Fisik &amp; Terbitkan SJ)
                              </span>
                            ) : (
                              <span
                                className={`text-[9px] font-mono px-2 py-0.5 rounded-full font-bold border ${
                                  isInTransit
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 animate-pulse'
                                    : isDelivered
                                    ? 'bg-slate-800 text-slate-300 border-slate-700'
                                    : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                                }`}
                              >
                                {isInTransit ? 'Sedang Antar' : isDelivered ? 'Terkirim' : 'Siap Muat'}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Customer & Destination */}
                        <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <div className="font-bold text-white truncate">{order.customerName}</div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                              <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span className="truncate">{order.deliveryAddress || order.residentialDetail || 'Toko Kelontong'}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                              <span>ETA: {order.time || '10:00 WIB'}</span>
                            </div>
                          </div>

                          <div className="sm:text-right flex flex-col justify-between">
                            <div>
                              <div className="text-[10px] text-slate-400">Driver &amp; Armada:</div>
                              <div className="font-bold text-emerald-300 truncate">
                                🚚 {order.driver || 'Pak Bambang Sukoco'}
                              </div>
                            </div>
                            <div className="text-[11px] font-mono font-black text-amber-300 mt-1">
                              Muatan: {order.totalKoli || order.totalGalon || 10} Koli / Dus
                            </div>
                          </div>
                        </div>

                        {/* Items description preview */}
                        <div className="mt-2 p-1.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[10.5px] text-slate-300 truncate">
                          📦 {order.items || 'Galon Aqua 19L, Dus Botol 600ml'}
                        </div>

                        {/* SJ Card Actions */}
                        <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForSJ(order)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition border cursor-pointer ${
                              isVerifiedPO
                                ? 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border-cyan-500/50 shadow-[0_0_10px_rgba(6,182,212,0.25)]'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            <Printer className="w-3 h-3 text-cyan-400" />
                            <span>{isVerifiedPO ? 'Terbitkan & Cetak SJ' : 'Cetak Surat Jalan'}</span>
                          </button>

                          <div className="flex items-center gap-1.5">
                            {!isInTransit && !isDelivered && (
                              <button
                                type="button"
                                onClick={() => handleUpdateSjStatus(order.id, 'Dalam Pengiriman')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1 border border-emerald-500/50 cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                <span>{isVerifiedPO ? 'Siapkan & Kirim Armada' : 'Kirim Armada'}</span>
                              </button>
                            )}

                            {isInTransit && (
                              <button
                                type="button"
                                onClick={() => handleUpdateSjStatus(order.id, 'Terkirim')}
                                className="px-2.5 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 text-[11px] font-bold flex items-center gap-1 border border-teal-500/50 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Tandai Terkirim</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Elegant Vertical Divider */}
            <div className="hidden lg:flex w-[1.5px] bg-gradient-to-b from-transparent via-emerald-500/50 to-transparent relative z-10 shrink-0" />

            {/* ------------------------------------------------------------- */}
            {/* SPLIT KANAN: [📡 RADAR DROP ARMADA & STATUS DRIVER] */}
            {/* ------------------------------------------------------------- */}
            <div className="w-full lg:w-1/2 flex flex-col h-full overflow-hidden bg-slate-900/60 backdrop-blur-xl">
              {/* Header Split Kanan */}
              <div className="p-3 border-b border-slate-800/80 shrink-0 bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/40 shadow-xs">
                    <Navigation className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                      <span>Radar Drop Armada &amp; Driver</span>
                      <span className="px-1.5 py-0.2 text-[9px] font-mono bg-emerald-500/20 text-emerald-300 rounded border border-emerald-400/40">
                        {activeArmadaCount} Aktif Jalan
                      </span>
                    </h2>
                    <p className="text-[10px] text-slate-400">
                      Live status muatan, tonase kendaraan, dan drop-point di lapangan
                    </p>
                  </div>
                </div>

                {/* Filter Tipe Armada */}
                <div className="flex items-center gap-1 text-[10px] font-bold">
                  {(['Semua', 'Mobil', 'Viar'] as const).map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setArmadaTypeFilter(tp)}
                      className={`px-2 py-0.8 rounded cursor-pointer transition-all ${
                        armadaTypeFilter === tp
                          ? 'bg-emerald-500 text-slate-950 font-black shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                          : 'text-slate-400 hover:text-white bg-slate-800/60'
                      }`}
                    >
                      {tp}
                    </button>
                  ))}
                </div>
              </div>

              {/* Telemetry Stat Bar */}
              <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-950/40 border-b border-slate-800/80 shrink-0 text-center">
                <div className="p-1.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-[9px] text-slate-400">Total Armada</div>
                  <div className="text-xs font-black text-white font-mono">{armadaList.length} Unit</div>
                </div>
                <div className="p-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40">
                  <div className="text-[9px] text-emerald-400">Dalam Pengantaran</div>
                  <div className="text-xs font-black text-emerald-300 font-mono">{activeArmadaCount} Unit</div>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-[9px] text-slate-400">Siap Muat Depo</div>
                  <div className="text-xs font-black text-amber-300 font-mono">
                    {armadaList.length - activeArmadaCount} Unit
                  </div>
                </div>
              </div>

              {/* List of Armada Cards (Independent Scroll) */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
                {filteredArmada.map((armada) => {
                  const isViar =
                    armada.vehicleType.toLowerCase().includes('viar') ||
                    armada.vehicleType.toLowerCase().includes('roda') ||
                    armada.vehicleType.toLowerCase().includes('motor');

                  const isMoving =
                    armada.status === 'Sedang Jalan' || armada.status === 'Dalam Pengantaran';

                  const maxKoli = armada.capacityKoli || armada.capacityGalon || (isViar ? 25 : 60);
                  const currentKoli = armada.currentLoadKoli || armada.currentLoad || 0;
                  const loadPct = Math.min(100, Math.round((currentKoli / maxKoli) * 100));
                  const weightInfo = getVehicleWeightInfo(armada);

                  return (
                    <div
                      key={armada.id}
                      className={`p-3 rounded-xl border transition-all duration-200 bg-slate-900/70 ${
                        isMoving
                          ? 'border-emerald-500/60 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
                          : 'border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {/* Top Bar: Plate, Vehicle, Status */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs border ${
                              isViar
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
                            }`}
                          >
                            <i className={isViar ? 'fa-solid fa-motorcycle' : 'fa-solid fa-truck-moving'}></i>
                          </div>
                          <div>
                            <div className="font-mono text-xs font-black text-white">
                              {armada.plateNumber}
                            </div>
                            <div className="text-[10px] text-slate-400">{armada.vehicleType}</div>
                          </div>
                        </div>

                        <span
                          className={`text-[9px] font-mono px-2 py-0.5 rounded-full font-bold border ${
                            isMoving
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 animate-pulse'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {armada.status || 'Siap Muat'}
                        </span>
                      </div>

                      {/* Driver & Route Info */}
                      <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div>
                          <div className="text-[10px] text-slate-400">Driver Pengemudi:</div>
                          <div className="font-bold text-white flex items-center gap-1">
                            <span>👤 {armada.driverName || 'Supir Standby'}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-slate-500" />
                            <span>0812-9876-5432</span>
                          </div>
                        </div>

                        <div>
                          <div className="text-[10px] text-slate-400">Rute Aktif / Drop Point:</div>
                          <div className="text-[11px] font-semibold text-emerald-300 truncate">
                            {armada.currentRoute || 'Rute Toko Kelontong & Pasar'}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Beban Maks: {weightInfo.tonText}
                          </div>
                        </div>
                      </div>

                      {/* Muatan Progress Bar (Glowing Neon Emerald) */}
                      <div className="mt-2.5 p-2 rounded-lg bg-slate-950/70 border border-slate-800">
                        <div className="flex items-center justify-between text-[10px] mb-1">
                          <span className="text-slate-400">Total Muatan (Mix Karton / Bal / Box):</span>
                          <span className="font-mono font-bold text-emerald-400">
                            {currentKoli} / {maxKoli} Unit ({loadPct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden p-0.5">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                            style={{ width: `${loadPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Quick Action Footer */}
                      <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-500 font-mono">
                          Drop Selesai: 2 / 5 Toko
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingArmada(armada);
                            setTempKoliLoad(currentKoli);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition border border-slate-700 cursor-pointer"
                        >
                          📦 Edit Muatan Armada
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: STOK GUDANG & MASTER -> SPLIT PANEL (1/2 KIRI & 1/2 KANAN) */}
        {/* =================================================================== */}
        {activeTab === 'master-data' && (
          <div className="h-full flex flex-col lg:flex-row gap-0 rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950/70 shadow-2xl">
            {/* ------------------------------------------------------------- */}
            {/* SPLIT KIRI: [📦 MASTER DATA SKU UNIVERSAL] */}
            {/* ------------------------------------------------------------- */}
            <div className="w-full lg:w-1/2 flex flex-col h-full overflow-hidden bg-slate-900/60 backdrop-blur-xl">
              {/* Header Split Kiri */}
              <div className="p-3 border-b border-slate-800/80 shrink-0 bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/40 shadow-xs">
                    <Boxes className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                      <span>Master Data SKU Universal</span>
                      <span className="px-1.5 py-0.2 text-[9px] font-mono bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/40">
                        {filteredSkuProducts.length} Produk
                      </span>
                    </h2>
                    <p className="text-[10px] text-slate-400">
                      Katalog SKU barang FMCG, kode barcode, satuan, &amp; harga B2B
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 transition shadow-[0_0_12px_rgba(16,185,129,0.35)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Tambah SKU</span>
                </button>
              </div>

              {/* Search & Category Tabs */}
              <div className="p-2.5 border-b border-slate-800/80 bg-slate-950/40 shrink-0 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari SKU, Barcode, atau Nama Produk..."
                    value={skuSearchQuery}
                    onChange={(e) => setSkuSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bg-slate-900 border border-slate-700/80 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>

                {/* Category Pills */}
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[10px] font-bold custom-scrollbar">
                  {[
                    'Semua',
                    'Food & Beverages',
                    'Non-Food & Personal Care',
                    'Rokok / Tobacco',
                    'Elektronik & Gadget',
                    'Alat Tulis & Kantor (ATK)',
                    'Fashion & Tekstil',
                  ].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedSkuCategory(cat)}
                      className={`px-2 py-0.8 rounded-lg shrink-0 cursor-pointer transition-all ${
                        selectedSkuCategory === cat
                          ? 'bg-emerald-500 text-slate-950 font-black shadow-[0_0_8px_rgba(16,185,129,0.35)]'
                          : 'text-slate-400 hover:text-white bg-slate-800/60'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* List of SKU Items (Independent Scroll) */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                {filteredSkuProducts.map((p) => {
                  const warning = calculateStockWarning(p);
                  const isCritical = warning.status === 'critical';
                  const isWarning = warning.status === 'warning';

                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-xl border transition-all duration-200 bg-slate-900/70 hover:bg-slate-900 ${
                        isCritical
                          ? 'border-rose-500/60 shadow-[0_0_12px_rgba(244,63,94,0.25)]'
                          : isWarning
                          ? 'border-amber-500/50'
                          : 'border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-emerald-400 border border-slate-700">
                              SKU: {p.sku || p.id}
                            </span>
                            {p.barcode && (
                              <span className="font-mono text-[10px] text-cyan-300 bg-cyan-950/40 px-1.5 py-0.2 rounded border border-cyan-800/40">
                                ║ Barcode Pabrik: {p.barcode}
                              </span>
                            )}
                            <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/30">
                              MOQ: {p.moq || 1} {p.mainUnit || p.packaging || p.unit}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <h3 className="font-bold text-white text-xs truncate">{p.name}</h3>
                            <ProductCategoryBadge category={p.category} />
                          </div>

                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Kemasan: <span className="text-slate-300 font-semibold">{p.unit}</span>
                            {p.conversionRatio && p.conversionRatio > 1
                              ? ` • Rasio: 1 ${p.mainUnit || p.unit} = ${p.conversionRatio} ${p.subUnit || 'Pcs'}`
                              : ''}
                            {p.brand && <span> • Merek: <span className="text-slate-300">{p.brand}</span></span>}
                          </div>
                        </div>

                        {/* Stok & Status (Fisik / Allocated / Siap Jual Real-time) */}
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-slate-400">Stok Fisik Depo:</div>
                          <div
                            className={`font-mono text-sm font-black ${
                              isCritical ? 'text-rose-400' : isWarning ? 'text-amber-400' : 'text-emerald-400'
                            }`}
                          >
                            {p.stock.toLocaleString('id-ID')} {p.unit}
                          </div>
                          <div className="flex items-center justify-end gap-1.5 mt-0.5 text-[9.5px] font-mono">
                            <span
                              className={`px-1.5 py-0.2 rounded border ${
                                (p.allocatedStock || 0) > 0
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40 font-bold'
                                  : 'bg-slate-800/70 text-slate-400 border-slate-700'
                              }`}
                            >
                              Alloc: {(p.allocatedStock || 0).toLocaleString('id-ID')}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 font-bold">
                              Siap Jual: {(p.availableStock ?? Math.max(0, p.stock - (p.allocatedStock || 0))).toLocaleString('id-ID')}
                            </span>
                          </div>
                          <span
                            className={`inline-block text-[8.5px] font-bold px-1.5 py-0.2 rounded-full border mt-1 ${
                              isCritical
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                                : isWarning
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                            }`}
                          >
                            {isCritical ? '🚨 Kritis' : isWarning ? '⚠️ Menipis' : '✓ Aman'}
                          </span>
                        </div>
                      </div>

                      {/* Bottom details: Price B2B & MOQ / Conversion */}
                      <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[10.5px]">
                        <div className="text-slate-400">
                          Harga Grosir B2B:{' '}
                          <span className="font-mono font-bold text-emerald-300">
                            Rp {(p.b2bPrice || p.price_distributor || p.priceToko || p.flatPrice || 0).toLocaleString('id-ID')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-400 text-[10px]">
                          <span className="font-mono text-amber-300 font-semibold">
                            MOQ: {p.moq || 1} {p.unit}
                          </span>
                          <span>•</span>
                          <span>Buffer: {p.minStock || 10} {p.unit}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Elegant Vertical Divider */}
            <div className="hidden lg:flex w-[1.5px] bg-gradient-to-b from-transparent via-emerald-500/50 to-transparent relative z-10 shrink-0" />

            {/* ------------------------------------------------------------- */}
            {/* SPLIT KANAN: [🚨 BUFFER & ALERT | 📊 LOG INVENTORY MOVEMENTS] */}
            {/* ------------------------------------------------------------- */}
            <div className="w-full lg:w-1/2 flex flex-col h-full overflow-hidden bg-slate-900/60 backdrop-blur-xl">
              {/* Header Split Kanan */}
              <div className="p-3 border-b border-slate-800/80 shrink-0 bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center border shadow-xs ${
                    masterRightPanelTab === 'movements'
                      ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
                      : 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                  }`}>
                    {masterRightPanelTab === 'movements' ? <History className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                      <span>
                        {masterRightPanelTab === 'movements'
                          ? 'Riwayat Mutasi Stok (InventoryMovements)'
                          : 'Status Buffer & Alert Stok Kritis'}
                      </span>
                      <span className={`px-1.5 py-0.2 text-[9px] font-mono rounded border ${
                        masterRightPanelTab === 'movements'
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      }`}>
                        {masterRightPanelTab === 'movements'
                          ? `${inventoryMovements.length} Log`
                          : `${bufferAnalysis.criticalCount} Emergency`}
                      </span>
                    </h2>
                    <p className="text-[10px] text-slate-400">
                      {masterRightPanelTab === 'movements'
                        ? 'Audit mutasi stok real-time: Allocate PO Toko, Outbound Kasir, & Inbound Pabrik'
                        : 'Sentinel ambang batas aman buffer depo (≤10% darurat, ≤30% menipis)'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setMasterRightPanelTab('buffer')}
                      className={`px-2 py-1 rounded cursor-pointer transition-all ${
                        masterRightPanelTab === 'buffer'
                          ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      🚨 Buffer Alert
                    </button>
                    <button
                      type="button"
                      onClick={() => setMasterRightPanelTab('movements')}
                      className={`px-2 py-1 rounded cursor-pointer transition-all flex items-center gap-1 ${
                        masterRightPanelTab === 'movements'
                          ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/50 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>📊 Log Mutasi</span>
                      <span className="px-1 rounded bg-slate-800 text-[9px] font-mono">{inventoryMovements.length}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('po-pabrik')}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold text-xs flex items-center gap-1 border border-emerald-500/30 cursor-pointer transition-colors"
                    title="Buka Halaman Penerimaan Inbound PO Pabrik"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>Inbound PO ({approvedInboundCount})</span>
                  </button>
                </div>
              </div>

              {masterRightPanelTab === 'buffer' ? (
                <>
                  {/* Alert Summary KPI Cards */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-950/40 border-b border-slate-800/80 shrink-0 text-center">
                    <div className="p-1.5 rounded-lg bg-rose-950/30 border border-rose-500/50">
                      <div className="text-[9px] text-rose-400">SKU Kritis (≤10%)</div>
                      <div className="text-xs font-black text-rose-300 font-mono">
                        {bufferAnalysis.criticalCount} SKU
                      </div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-amber-950/30 border border-amber-500/40">
                      <div className="text-[9px] text-amber-400">SKU Menipis (≤30%)</div>
                      <div className="text-xs font-black text-amber-300 font-mono">
                        {bufferAnalysis.warningCount} SKU
                      </div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40">
                      <div className="text-[9px] text-emerald-400">SKU Aman Buffer</div>
                      <div className="text-xs font-black text-emerald-300 font-mono">
                        {bufferAnalysis.safeItems.length} SKU
                      </div>
                    </div>
                  </div>

                  {/* Sentinel Buffer Progress Bars (Independent Scroll) */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                    {/* Critical Section First */}
                    {bufferAnalysis.criticalItems.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-extrabold uppercase text-rose-400 tracking-wider flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                          <span>PERINGATAN RESTOCK MENDESAK (≤10%)</span>
                        </div>

                        {bufferAnalysis.criticalItems.map((item) => (
                          <div
                            key={item.product.id}
                            className="p-3 rounded-xl border border-rose-500/60 bg-rose-950/20 shadow-[0_0_15px_rgba(244,63,94,0.2)]"
                          >
                            <div className="flex items-center justify-between text-xs gap-2">
                              <div className="flex items-center gap-1.5 truncate">
                                <span className="font-bold text-white truncate">{item.product.name}</span>
                                <ProductCategoryBadge category={item.product.category} short />
                              </div>
                              <span className="font-mono text-rose-400 font-bold shrink-0">
                                {item.stock} / {item.maxCapacity} {item.product.unit} ({item.pct}%)
                              </span>
                            </div>

                            {/* Progress meter */}
                            <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden mt-2 p-0.5 border border-rose-500/40">
                              <div
                                className="h-full rounded-full bg-rose-500 animate-pulse shadow-[0_0_10px_rgba(244,63,94,0.8)]"
                                style={{ width: `${Math.max(5, item.pct)}%` }}
                              />
                            </div>

                            <div className="mt-2 flex items-center justify-between text-[10px]">
                              <span className="text-rose-300 font-semibold">
                                ⚠️ Sisa runway estimasi: 1 - 2 hari distribusi
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveTab('po-pabrik')}
                                className="text-amber-300 hover:underline font-bold cursor-pointer"
                              >
                                Cek Rencana Inbound PO →
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* All Products Buffer Overview */}
                    <div className="space-y-2 pt-1">
                      <div className="text-[11px] font-extrabold uppercase text-emerald-400 tracking-wider flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>STATUS BUFFER SELURUH SKU FISIK DEPO</span>
                      </div>

                      {bufferAnalysis.all.map((item) => (
                        <div
                          key={item.product.id}
                          className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/60 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-semibold text-slate-200 truncate">{item.product.name}</span>
                              <ProductCategoryBadge category={item.product.category} short />
                            </div>
                            <span className="font-mono text-[11px] text-slate-300 shrink-0">
                              {item.stock} / {item.maxCapacity} {item.product.unit}
                            </span>
                          </div>

                          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-1.5 p-0.5">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                item.status === 'critical'
                                  ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]'
                                  : item.status === 'warning'
                                  ? 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.6)]'
                                  : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                              }`}
                              style={{ width: `${Math.max(3, item.pct)}%` }}
                            />
                          </div>

                          <div className="mt-1 flex items-center justify-between text-[9.5px] text-slate-400">
                            <span>
                              Buffer Min: {item.minBuffer} {item.product.unit} • Alloc: {item.product.allocatedStock || 0} • Siap Jual:{' '}
                              <strong className="text-cyan-300">
                                {item.product.availableStock ?? Math.max(0, item.stock - (item.product.allocatedStock || 0))}
                              </strong>
                            </span>
                            <span
                              className={
                                item.status === 'critical'
                                  ? 'text-rose-400 font-bold'
                                  : item.status === 'warning'
                                  ? 'text-amber-400 font-bold'
                                  : 'text-emerald-400 font-bold'
                              }
                            >
                              {item.pct}% Kapasitas
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Filter Tipe Mutasi */}
                  <div className="p-2.5 border-b border-slate-800/80 bg-slate-950/40 shrink-0 flex items-center gap-1 overflow-x-auto text-[10px] font-bold custom-scrollbar">
                    {[
                      { id: 'ALL', label: 'Semua Log' },
                      { id: 'ALLOCATE_PO', label: '🔒 Allocate PO Toko' },
                      { id: 'OUTBOUND_KASIR', label: '🧾 Potong Stok Kasir' },
                      { id: 'RELEASE_ALLOCATE', label: '🔓 Lepas Booking' },
                      { id: 'INBOUND_PO_PABRIK', label: '🏭 Inbound Pabrik' },
                      { id: 'INBOUND_BONGKAR', label: '📦 Bongkar Muat' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMovementTypeFilter(opt.id)}
                        className={`px-2 py-1 rounded-lg shrink-0 cursor-pointer transition-all ${
                          movementTypeFilter === opt.id
                            ? 'bg-cyan-500 text-slate-950 font-black'
                            : 'bg-slate-800/70 text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* InventoryMovements Audit Feed */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                    {filteredMovements.length === 0 ? (
                      <div className="h-48 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                        <History className="w-8 h-8 text-slate-600 mb-2" />
                        <p className="text-xs font-semibold text-slate-400">
                          Belum ada catatan mutasi stok pada filter ini.
                        </p>
                        <p className="text-[10px] text-slate-500 mt-1">
                          Terbitkan PO di Kepala Toko atau selesaikan faktur di Kasir untuk melihat log mutasi real-time.
                        </p>
                      </div>
                    ) : (
                      filteredMovements.map((mv) => {
                        const badgeStyle =
                          mv.type === 'ALLOCATE_PO'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : mv.type === 'OUTBOUND_KASIR'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : mv.type === 'RELEASE_ALLOCATE'
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';

                        return (
                          <div
                            key={mv.id}
                            className="p-2.5 rounded-xl border border-slate-800 bg-slate-900/75 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}>
                                  {mv.type}
                                </span>
                                <span className="font-mono text-[10px] font-bold text-cyan-300">
                                  #{mv.referenceId}
                                </span>
                                <span className="text-[10px] text-slate-400">• {mv.actor}</span>
                              </div>
                              <span className="text-[9.5px] font-mono text-slate-400">{mv.dateStr}</span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">{mv.productName}</div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {mv.sku} • {mv.customerOrSupplier}
                                </div>
                              </div>
                              <div className="text-right font-mono text-[10.5px] shrink-0 space-y-0.5">
                                {mv.qtyChange !== 0 && (
                                  <div className={mv.qtyChange < 0 ? 'text-rose-400 font-black' : 'text-emerald-400 font-black'}>
                                    Fisik: {mv.qtyChange > 0 ? `+${mv.qtyChange}` : mv.qtyChange} {mv.unit}
                                  </div>
                                )}
                                {mv.allocatedChange !== 0 && (
                                  <div className={mv.allocatedChange > 0 ? 'text-amber-300 font-bold' : 'text-cyan-300 font-bold'}>
                                    Allocated: {mv.allocatedChange > 0 ? `+${mv.allocatedChange}` : mv.allocatedChange} {mv.unit}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[9.5px] font-mono text-slate-400 flex-wrap gap-1">
                              <span>
                                Fisik: {mv.previousPhysical} → <strong className="text-white">{mv.newPhysical}</strong> | Alloc: {mv.previousAllocated} → <strong className="text-amber-300">{mv.newAllocated}</strong>
                              </span>
                              <span className="text-cyan-300 font-bold">
                                Siap Jual: {mv.availableAfter} {mv.unit}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 3: KLAIM RETUR & ASET (FULL INTEGRATION) */}
        {/* =================================================================== */}
        {activeTab === 'sirkulasi-galon' && (
          <SirkulasiGalonView
            gallonCirculation={gallonCirculation}
            onUpdateGallonCirculation={onUpdateGallonCirculation}
          />
        )}

        {/* =================================================================== */}
        {/* TAB 4: PO PABRIK & PENERIMAAN BERTAHAP (PARTIAL INBOUND) */}
        {/* =================================================================== */}
        {activeTab === 'po-pabrik' && (
          <div className="h-full flex flex-col min-h-0 overflow-hidden bg-slate-900/60 rounded-2xl border border-slate-800 backdrop-blur-xl">
            {/* Header Tab 4 */}
            <div className="p-3.5 border-b border-slate-800 bg-slate-950/70 shrink-0 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center font-black shadow-[0_0_12px_rgba(245,158,11,0.25)]">
                  <PackageCheck className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                    <span>Rencana Barang Masuk (Inbound Manifest)</span>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Auto-Update Stok Gudang
                    </span>
                  </h2>
                  <p className="text-[10.5px] text-slate-400">
                    Bongkar muat bertahap armada pabrik, catat nomor polisi &amp; supir, akumulasi progres fisik, serta update otomatis stok gudang.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="px-3 py-1.5 rounded-xl bg-blue-950/60 border border-blue-500/40 text-cyan-300 text-xs font-bold flex items-center gap-2 shadow-xs">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  <span>Alur Satu Pintu: Otoritas PO di Tangan Manager</span>
                </div>
              </div>
            </div>

            {/* Filter Pills Bar */}
            <div className="px-3.5 py-2 border-b border-slate-800/80 bg-slate-950/40 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-400 mr-1">Filter PO:</span>
                {(['Semua', 'Siap Terima', 'Menunggu Approval', 'Selesai'] as const).map((f) => {
                  const count =
                    f === 'Semua'
                      ? purchaseOrders.length
                      : f === 'Siap Terima'
                      ? purchaseOrders.filter(
                          (p) =>
                            p.status.includes('PO Diterbitkan') ||
                            p.status.includes('Disetujui') ||
                            p.status.startsWith('Diterima Sebagian')
                        ).length
                      : f === 'Menunggu Approval'
                      ? purchaseOrders.filter((p) => p.status === 'Menunggu Approval Manager').length
                      : purchaseOrders.filter(
                          (p) => p.status === 'Selesai Penuh (Closed)' || p.status === 'SELESAI'
                        ).length;

                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setInboundFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        inboundFilter === f
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-xs'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent'
                      }`}
                    >
                      {f} <span className="font-mono text-[10px] opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] font-mono text-slate-400">
                Total PO: <strong className="text-amber-400">{purchaseOrders.length} Dokumen</strong> • Komitmen: <strong className="text-white">Rp {purchaseOrders.reduce((s, p) => s + (p.totalAmount || 0), 0).toLocaleString('id-ID')}</strong>
              </div>
            </div>

            {/* Scrollable PO List */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 custom-scrollbar">
              {filteredInboundPOs.length === 0 ? (
                <div className="p-8 text-center bg-slate-950/40 border border-slate-800/80 rounded-2xl">
                  <Package className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-300">Tidak ada data Purchase Order pada filter ini.</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">Silakan ajukan PO baru atau pilih filter "Semua".</p>
                </div>
              ) : (
                filteredInboundPOs.map((po) => {
                  const isApproved =
                    po.status.includes('PO Diterbitkan') ||
                    po.status.includes('Disetujui') ||
                    po.status.startsWith('Diterima Sebagian');
                  const isWaitingApproval = po.status === 'Menunggu Approval Manager';
                  const isClosed = po.status === 'Selesai Penuh (Closed)' || po.status === 'SELESAI';
                  const isRejected = po.status === 'Ditolak';

                  const primaryItem = po.items[0];
                  const targetQty = primaryItem ? primaryItem.orderQty : 0;
                  const unitName = primaryItem ? primaryItem.unit : 'Unit';
                  const currentReceived = po.totalReceivedQty || (primaryItem?.receivedQty || 0);
                  const remaining = Math.max(0, targetQty - currentReceived);
                  const progressPct = targetQty > 0 ? Math.min(100, Math.round((currentReceived / targetQty) * 100)) : 0;
                  const logs = po.inboundLogs || [];
                  const isLogsExpanded = expandedLogs[po.id] ?? (logs.length > 0);

                  return (
                    <div
                      key={po.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        isApproved
                          ? 'bg-slate-950/80 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.1)]'
                          : isClosed
                          ? 'bg-slate-950/60 border-slate-800'
                          : isWaitingApproval
                          ? 'bg-slate-950/80 border-amber-500/40'
                          : 'bg-slate-950/50 border-rose-500/30'
                      }`}
                    >
                      {/* Top Bar of PO Card */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-lg border border-amber-500/30 text-xs">
                            {po.poNumber}
                          </span>
                          <span className="text-xs text-slate-300 font-bold">
                            Prinsipal: <strong className="text-white">{po.supplier}</strong>
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            📅 {po.date}
                          </span>
                        </div>

                        {/* Status Badge */}
                        <div className="flex items-center gap-2">
                          {po.status === 'PO Diterbitkan - Menunggu Kiriman Pabrik' ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center gap-1.5 shadow-[0_0_10px_rgba(20,184,166,0.3)]">
                              <Truck className="w-3 h-3 text-teal-400" />
                              <span>PO Diterbitkan - Menunggu Kiriman Pabrik</span>
                            </span>
                          ) : po.status.startsWith('Diterima Sebagian') ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1.5 animate-pulse">
                              <Truck className="w-3 h-3 text-cyan-300" />
                              <span>{po.status}</span>
                            </span>
                          ) : isClosed ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Selesai Penuh (Closed)</span>
                            </span>
                          ) : isWaitingApproval ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5 animate-pulse">
                              <Clock className="w-3 h-3" />
                              <span>Menunggu Approval Manager</span>
                            </span>
                          ) : isRejected ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center gap-1.5">
                              <X className="w-3 h-3" />
                              <span>Ditolak</span>
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{po.status}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Content Grid */}
                      <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3.5 items-center">
                        {/* Column 1: SKU & Item Target */}
                        <div className="space-y-1">
                          <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block">
                            SKU Barang Restock:
                          </span>
                          <div className="text-sm font-extrabold text-white flex items-center gap-2">
                            <span>{primaryItem?.productName || 'Produk Restock'}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            HPP: Rp {(primaryItem?.unitPrice || 0).toLocaleString('id-ID')} / {unitName} • Total PO: <strong className="text-amber-400">Rp {po.totalAmount.toLocaleString('id-ID')}</strong>
                          </div>
                          {po.notes && (
                            <p className="text-[10px] text-slate-400 italic mt-1 line-clamp-1">
                              📝 {po.notes}
                            </p>
                          )}
                        </div>

                        {/* Column 2: Accumulation Progress */}
                        <div className="space-y-1.5 bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-400 font-semibold">Progres Penerimaan:</span>
                            <span className="font-mono font-black text-emerald-400">
                              {currentReceived} / {targetQty} {unitName} ({progressPct}%)
                            </span>
                          </div>

                          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden p-0.5 border border-slate-700">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                isClosed
                                  ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]'
                                  : currentReceived > 0
                                  ? 'bg-gradient-to-r from-cyan-500 to-emerald-400 shadow-[0_0_10px_rgba(6,182,212,0.6)]'
                                  : 'bg-slate-700'
                              }`}
                              style={{ width: `${Math.max(2, progressPct)}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                            <span>Sudah Masuk: <strong className="text-white">{currentReceived} {unitName}</strong></span>
                            <span>Sisa Belum Turun: <strong className={remaining > 0 ? 'text-amber-400' : 'text-emerald-400'}>{remaining} {unitName}</strong></span>
                          </div>
                        </div>

                        {/* Column 3: Actions */}
                        <div className="flex flex-col sm:items-end justify-center gap-2">
                          {isApproved ? (
                            <button
                              type="button"
                              onClick={() => handleOpenInboundModal(po)}
                              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-500 hover:from-emerald-500 hover:to-teal-400 text-slate-950 font-black text-xs shadow-[0_0_16px_rgba(16,185,129,0.4)] flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
                            >
                              <PackageCheck className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                              <span>[📦 Terima Muatan]</span>
                            </button>
                          ) : isClosed ? (
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              <span>Stok PO Lengkap 100%</span>
                            </div>
                          ) : isWaitingApproval ? (
                            <div className="text-[11px] text-amber-300 italic bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                              Menunggu PIN Approval Manager
                            </div>
                          ) : null}

                          {logs.length > 0 && (
                            <button
                              type="button"
                              onClick={() => togglePoLogs(po.id)}
                              className="text-[10.5px] text-slate-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer font-semibold transition-colors"
                            >
                              <History className="w-3 h-3" />
                              <span>{isLogsExpanded ? 'Sembunyikan Log' : 'Lihat Riwayat Kloter'} ({logs.length})</span>
                              <ChevronDown className={`w-3 h-3 transition-transform ${isLogsExpanded ? 'rotate-180' : ''}`} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Riwayat Log Penerimaan Bertahap (Partial Inbound Log) */}
                      {logs.length > 0 && isLogsExpanded && (
                        <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-2 animate-in fade-in duration-150">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                            <span className="flex items-center gap-1.5 text-emerald-400">
                              <History className="w-3.5 h-3.5" />
                              <span>Riwayat Log Penerimaan Bertahap:</span>
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              Total {logs.length} Kloter Masuk
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {logs.map((log, lIdx) => (
                              <div
                                key={log.id || lIdx}
                                className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono font-bold text-amber-300">
                                    Kloter #{logs.length - lIdx}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {log.receivedAt}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-black text-sm text-emerald-400">
                                    +{log.qtyReceived} {unitName}
                                  </span>
                                  <span className="text-[10.5px] font-mono text-cyan-300 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/50">
                                    🚚 {log.truckPlate || 'No Pol -'}
                                  </span>
                                </div>

                                <div className="text-[10.5px] text-slate-400">
                                  Driver: <strong className="text-slate-200">{log.driverName || 'Pabrik'}</strong> • Penerima: <span className="text-slate-300">{log.receiverName || 'Gudang'}</span>
                                </div>

                                {log.notes && (
                                  <div className="text-[10px] text-slate-400 bg-slate-950/60 p-1.5 rounded-lg border border-slate-800/60 italic">
                                    "{log.notes}"
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* POPUP MODALS */}
      {/* ===================================================================== */}
      {/* 1. Modal Cetak Surat Jalan Thermal / A5 */}
      {selectedOrderForSJ && (
        <ThermalReceiptModal
          isOpen={!!selectedOrderForSJ}
          onClose={() => setSelectedOrderForSJ(null)}
          order={selectedOrderForSJ}
        />
      )}

      {/* Note: Alur PO satu pintu resmi diterbitkan oleh Manager */}

      {/* 3. Modal Tambah SKU Baru */}
      {isProductModalOpen && (
        <ProductModal
          isOpen={isProductModalOpen}
          onClose={() => setIsProductModalOpen(false)}
          onSaveProduct={(newProd) => {
            if (onAddProduct) onAddProduct(newProd);
            showToast(`✓ SKU ${newProd.name} berhasil ditambahkan ke Master Gudang!`);
            setIsProductModalOpen(false);
          }}
          existingCount={products.length}
        />
      )}

      {/* 4. Mini Modal Edit Muatan Armada Koli */}
      {editingArmada && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl p-5 max-w-sm w-full shadow-2xl">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-emerald-400" />
              <span>Update Muatan: {editingArmada.plateNumber}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Driver: {editingArmada.driverName} • {editingArmada.vehicleType}
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">
                  Total Muatan (Mix Karton / Bal / Box):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={tempKoliLoad}
                    onChange={(e) => setTempKoliLoad(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-base font-bold focus:outline-none focus:border-emerald-400"
                  />
                  <span className="text-xs font-bold text-slate-400 shrink-0">Unit</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingArmada(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold hover:bg-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveArmadaLoad}
                className="px-4 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black hover:bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.4)] cursor-pointer"
              >
                Simpan Muatan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Modal Terima Barang Masuk (Partial Inbound) */}
      {selectedPoForInbound && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-slate-900 border-2 border-emerald-500/80 rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-slate-100">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/50 flex items-center justify-center shadow-[0_0_12px_rgba(16,185,129,0.35)]">
                  <PackageCheck className="w-5 h-5 font-black stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight flex items-center gap-2">
                    <span>Terima Barang Masuk (Inbound Fisik)</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400">
                    Konfirmasi penerimaan muatan truk pabrik &amp; otomatis tambah stok SKU
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPoForInbound(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inbound Form Body */}
            <form onSubmit={handleConfirmInboundReceipt} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* PO Target Summary Card */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-amber-300">
                    {selectedPoForInbound.poNumber}
                  </span>
                  <span className="text-[11px] text-slate-400 font-bold">
                    Prinsipal: <strong className="text-white">{selectedPoForInbound.supplier}</strong>
                  </span>
                </div>

                <div className="border-t border-slate-800/80 pt-2 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Produk SKU:</span>
                    <strong className="text-white text-xs">
                      {selectedPoForInbound.items[0]?.productName}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">Target PO:</span>
                    <span className="font-mono font-black text-cyan-300">
                      {selectedPoForInbound.items[0]?.orderQty} {selectedPoForInbound.items[0]?.unit}
                    </span>
                  </div>
                </div>

                {/* Progress summary */}
                {(() => {
                  const tQty = selectedPoForInbound.items[0]?.orderQty || 0;
                  const cRec = selectedPoForInbound.totalReceivedQty || (selectedPoForInbound.items[0]?.receivedQty || 0);
                  const rem = Math.max(0, tQty - cRec);
                  return (
                    <div className="bg-slate-900 p-2 rounded-lg flex items-center justify-between text-[11px] font-mono">
                      <span>Sudah Masuk: <strong className="text-emerald-400">{cRec}</strong></span>
                      <span>Sisa Belum Diterima: <strong className="text-amber-400">{rem} {selectedPoForInbound.items[0]?.unit}</strong></span>
                    </div>
                  );
                })()}
              </div>

              {/* 1. Input Qty Fisik Turun */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-200">
                    Qty Fisik Turun (Barang Masuk) *
                  </label>
                  <span className="text-[10px] text-emerald-400 font-mono">
                    Satuan: {selectedPoForInbound.items[0]?.unit || 'Unit'}
                  </span>
                </div>

                <div className="relative">
                  <input
                    type="number"
                    min={1}
                    required
                    value={inboundQty}
                    onChange={(e) => setInboundQty(Math.max(1, parseInt(e.target.value) || 0))}
                    placeholder="Contoh: 300"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-emerald-300 font-mono font-black text-base focus:outline-none focus:border-emerald-400"
                  />
                  <span className="absolute right-3 top-3 text-xs text-slate-400 font-bold">
                    {selectedPoForInbound.items[0]?.unit || 'Unit'}
                  </span>
                </div>

                {/* Quick Preset Buttons */}
                {(() => {
                  const tQty = selectedPoForInbound.items[0]?.orderQty || 0;
                  const cRec = selectedPoForInbound.totalReceivedQty || (selectedPoForInbound.items[0]?.receivedQty || 0);
                  const rem = Math.max(0, tQty - cRec);
                  return (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] text-slate-400">Pilihan Cepat:</span>
                      {rem > 0 && (
                        <button
                          type="button"
                          onClick={() => setInboundQty(rem)}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 cursor-pointer"
                        >
                          Sisa Penuh ({rem})
                        </button>
                      )}
                      {rem > 300 && (
                        <button
                          type="button"
                          onClick={() => setInboundQty(300)}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
                        >
                          300 Dus
                        </button>
                      )}
                      {rem > 200 && (
                        <button
                          type="button"
                          onClick={() => setInboundQty(200)}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
                        >
                          200 Dus
                        </button>
                      )}
                      {rem > 100 && (
                        <button
                          type="button"
                          onClick={() => setInboundQty(100)}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
                        >
                          100 Dus
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* 2. No. Polisi Truk & Nama Driver Pabrik */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200">
                    No. Pol Truk Pabrik *
                  </label>
                  <input
                    type="text"
                    required
                    value={inboundTruckPlate}
                    onChange={(e) => setInboundTruckPlate(e.target.value.toUpperCase())}
                    placeholder="cth: B 9482 SUB / D 8102 KL"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs focus:outline-none focus:border-emerald-400 uppercase"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200">
                    Nama Driver / Ekspedisi Pabrik *
                  </label>
                  <input
                    type="text"
                    required
                    value={inboundDriverName}
                    onChange={(e) => setInboundDriverName(e.target.value)}
                    placeholder="cth: Pak Jajang (Danone Logistics)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              {/* 3. Catatan Penerimaan */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200">
                  Catatan Penerimaan (cth: nomor kloter / kendala muatan):
                </label>
                <textarea
                  rows={2}
                  value={inboundNotes}
                  onChange={(e) => setInboundNotes(e.target.value)}
                  placeholder="Contoh: Muatan tronton penuh 300, sisa 200 kloter susulan besok..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-emerald-400 resize-none"
                />
              </div>

              {/* Live Status Projection Box */}
              {(() => {
                const targetQty = selectedPoForInbound.items[0]?.orderQty || 0;
                const prevRec = selectedPoForInbound.totalReceivedQty || (selectedPoForInbound.items[0]?.receivedQty || 0);
                const projectedRec = prevRec + inboundQty;
                const projectedRem = Math.max(0, targetQty - projectedRec);
                const isWillComplete = projectedRec >= targetQty;
                const matchingProd = products.find(
                  (p) =>
                    p.id === selectedPoForInbound.items[0]?.productId ||
                    p.name.toLowerCase() === selectedPoForInbound.items[0]?.productName.toLowerCase()
                );
                const currentStock = matchingProd ? matchingProd.stock : 0;
                const nextStock = currentStock + inboundQty;

                return (
                  <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/40 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-slate-300">Status PO Pasca-Penerimaan:</span>
                      <span className={isWillComplete ? 'text-emerald-300 font-mono' : 'text-cyan-300 font-mono'}>
                        {isWillComplete
                          ? '✓ Selesai Penuh (Closed)'
                          : `Diterima Sebagian (${projectedRec}/${targetQty}) - Sisa ${projectedRem}`}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-400">
                      <span>Auto Tambah Stok Gudang ({matchingProd?.name || 'SKU'}):</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {currentStock} → {nextStock} {selectedPoForInbound.items[0]?.unit || 'Unit'} (+{inboundQty})
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Modal Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedPoForInbound(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-500 hover:from-emerald-500 hover:to-teal-400 text-slate-950 font-black text-xs shadow-[0_0_16px_rgba(16,185,129,0.4)] transition-all cursor-pointer flex items-center gap-2 active:scale-95"
                >
                  <PackageCheck className="w-4 h-4 text-slate-950 stroke-[2.5]" />
                  <span>Konfirmasi Terima (+{inboundQty})</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

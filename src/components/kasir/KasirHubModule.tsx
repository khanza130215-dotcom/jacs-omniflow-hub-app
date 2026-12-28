import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  OrderItem,
  CustomerMasterItem,
  ProductMasterItem,
  ReceivableItem,
  ArmadaItem,
  StoreRegistrationSubmission,
  KasirTransaction,
  EmployeeItem,
  CommissionSchemeConfig,
  DispatchAssignment,
  ActiveMenu,
  PosCartItem,
} from '../../types';
import { UserRole } from '../../utils/rbac';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { KasirView } from '../KasirView';
import { WhatsAppView } from '../WhatsAppView';
import { CustomerModal } from '../CustomerModal';
import { ThermalReceiptModal } from '../ThermalReceiptModal';
import { getNextReceiptNumber, getNextOrderNumber, getNextPiutangNumber } from '../../utils/receiptCounter';
import { getActiveHrdArmadaOptions, getCustomerCreditInfo } from '../../utils/hrdDrivers';
import { OMNIFLOW_FEATURE_FLAGS } from '../../config/featureFlags';
import {
  Receipt,
  Smartphone,
  MessageSquare,
  Lock,
  KeyRound,
  ShieldCheck,
  Store,
  ChevronRight,
  Sparkles,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Search,
  CheckCircle2,
  Printer,
  DollarSign,
  Truck,
  CreditCard,
  Clock,
  MapPin,
  Phone,
  Barcode,
  Layers,
  ArrowRight,
  RotateCcw,
  ShieldAlert,
  X,
  FileText,
} from 'lucide-react';
import {
  DIST_CREDIT_NOTES_UPDATED_EVENT,
  DistCreditNoteRecord,
  getCachedDistCreditNotesSync,
  loadDistCreditNotes,
  submitSalesReturnToQuarantine,
} from '../../services/salesReturnCreditNoteStore';
import { MultiInvoiceArSettlementPanel } from './MultiInvoiceArSettlementPanel';

export type KasirTab = 'kasir' | 'order_barang' | 'retur_cn' | 'whatsapp' | 'efaktur';

export interface KasirHubModuleProps {
  initialTab?: KasirTab;
  isKasirUnlocked?: boolean;
  isSuperAdminUnlocked?: boolean;
  currentRole?: UserRole;
  onUnlockPin?: () => void;
  onLockSession?: () => void;
  prefillOrder?: OrderItem | null;
  onClearPrefill?: () => void;
  orders: OrderItem[];
  customers: CustomerMasterItem[];
  products: ProductMasterItem[];
  onAddProduct?: (product: ProductMasterItem) => void;
  onAddCustomer?: (customer: CustomerMasterItem) => void;
  onAddOrder?: (order: OrderItem) => void;
  onAddReceivable?: (item: ReceivableItem) => void;
  armadaList?: ArmadaItem[];
  allowMultiDrop?: boolean;
  onToggleMultiDrop?: () => void;
  storeSubmissions?: StoreRegistrationSubmission[];
  onApproveStoreSubmission?: (submissionId: string) => void;
  onRejectStoreSubmission?: (submissionId: string) => void;
  onApproveDriverOrder?: (orderId: string) => void;
  onScheduleNextDrop?: (orderId: string) => void;
  kasirTransactions?: KasirTransaction[];
  onCompleteKasirTransaction?: (data: any) => void;
  onShowToast?: (msg: string) => void;
  employees?: EmployeeItem[];
  commissionConfig?: CommissionSchemeConfig;
  receivables?: ReceivableItem[];
  dispatchAssignments?: Record<string, DispatchAssignment>;
  onUpdateDispatchAssignment?: (updated: DispatchAssignment) => void;
  onCollectTempoPayment?: (receivableId: string, amount: number, driverName: string, notes?: string) => void;
  onCompleteDelivery?: (orderId: string, podData: any) => void;
  onExitDriverMode?: () => void;
  onRegisterCustomerFromRoad?: (data: any, driverName: string) => void;
  onDirectSpotSale?: (saleData: any) => void;
  onAcceptOrder?: (orderId: string, driverId: string, driverName?: string) => void;
  onSubmitStoreRegistration?: (sub: any) => void;
  onNavigateTab?: (menu: ActiveMenu) => void;
}

export const KasirHubModule: React.FC<KasirHubModuleProps> = ({
  initialTab = 'kasir',
  isKasirUnlocked = false,
  isSuperAdminUnlocked = false,
  currentRole = 'CASHIER',
  onUnlockPin,
  onLockSession,
  prefillOrder,
  onClearPrefill,
  orders = [],
  customers = [],
  products = [],
  onAddProduct,
  onAddCustomer,
  onAddOrder,
  onAddReceivable,
  armadaList = [],
  allowMultiDrop = false,
  onToggleMultiDrop,
  storeSubmissions = [],
  onApproveStoreSubmission,
  onRejectStoreSubmission,
  onApproveDriverOrder,
  onScheduleNextDrop,
  kasirTransactions = [],
  onCompleteKasirTransaction,
  onShowToast,
  employees = [],
  commissionConfig,
  receivables = [],
  dispatchAssignments = {},
  onUpdateDispatchAssignment,
  onCollectTempoPayment,
  onCompleteDelivery,
  onExitDriverMode,
  onRegisterCustomerFromRoad,
  onDirectSpotSale,
  onAcceptOrder,
  onSubmitStoreRegistration,
  onNavigateTab,
}) => {
  const { state, dispatch } = useOmniFlow();
  const [activeTab, setActiveTab] = useState<KasirTab>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const isUnlocked =
    isKasirUnlocked ||
    isSuperAdminUnlocked ||
    currentRole === 'DEVELOPER' ||
    currentRole === 'SUPER_ADMIN';

  const [useFullPosTable, setUseFullPosTable] = useState(Boolean(prefillOrder));

  useEffect(() => {
    if (prefillOrder) {
      setActiveTab('kasir');
      setUseFullPosTable(true);
    }
  }, [prefillOrder]);

  const effectiveOrders = orders.length > 0 ? orders : state.deliveryNotes;
  const poTokoVerifiedOrders = useMemo(() => {
    return effectiveOrders.filter(
      (o) =>
        !o.isKasirSettled &&
        (o.deliveryStatus === 'PO Toko Terverifikasi' ||
          o.status === 'PO Toko Terverifikasi' ||
          Boolean(o.allocatedQtyApplied) ||
          Boolean(o.orderNotes?.includes('[PO Toko Terverifikasi]')))
    );
  }, [effectiveOrders]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showLocalToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
    if (onShowToast) onShowToast(msg);
  };

  // Sales Return & Credit Note (dist_credit_notes) State
  const [creditNotes, setCreditNotes] = useState<DistCreditNoteRecord[]>(() =>
    getCachedDistCreditNotesSync()
  );
  const [cnSearch, setCnSearch] = useState('');
  const [showReturnIntakeModal, setShowReturnIntakeModal] = useState(false);
  const [retInvoiceId, setRetInvoiceId] = useState('');
  const [retProductId, setRetProductId] = useState('');
  const [retQty, setRetQty] = useState(1);
  const [retReason, setRetReason] = useState('Kemasan dus rusak / bocor saat diterima outlet');
  const [isSubmittingRet, setIsSubmittingRet] = useState(false);

  useEffect(() => {
    let mounted = true;
    const syncCn = async () => {
      const list = await loadDistCreditNotes();
      if (mounted) setCreditNotes(list);
    };
    void syncCn();
    const onUpdate = () => void syncCn();
    window.addEventListener(DIST_CREDIT_NOTES_UPDATED_EVENT, onUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_CREDIT_NOTES_UPDATED_EVENT, onUpdate);
    };
  }, []);

  const effectiveInvoices = useMemo(
    () => (kasirTransactions && kasirTransactions.length > 0 ? kasirTransactions : state.invoices),
    [kasirTransactions, state.invoices]
  );

  const pendingQcCount = useMemo(
    () => creditNotes.filter((c) => c.sales_return_status === 'IN_QUARANTINE_QC').length,
    [creditNotes]
  );

  const handleOpenReturnIntakeModal = () => {
    const firstInv = effectiveInvoices[0];
    setRetInvoiceId(firstInv?.id || '');
    const firstLine = firstInv?.cartItems?.[0];
    setRetProductId(firstLine?.productId || products[0]?.id || state.products[0]?.id || 'PRD-01');
    setRetQty(1);
    setRetReason('Barang retur outlet (rusak pengiriman / segel bocor)');
    setShowReturnIntakeModal(true);
  };

  const handleSubmitReturnToQuarantine = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = effectiveInvoices.find((i) => i.id === retInvoiceId);
    if (!inv) {
      showLocalToast('⚠️ Pilih faktur terbit terlebih dahulu.');
      return;
    }
    const activeProducts = products.length > 0 ? products : state.products;
    const lineItem = inv.cartItems?.find((ci) => ci.productId === retProductId);
    const prod = activeProducts.find((p) => p.id === retProductId);
    const unitPrice = lineItem?.unitPrice || prod?.priceToko || prod?.priceRetail || 19000;
    const unitName = lineItem?.unit || prod?.unit || 'Unit';
    const prodName = lineItem?.name || prod?.name || retProductId;

    setIsSubmittingRet(true);
    try {
      const res = await submitSalesReturnToQuarantine({
        invoice: inv,
        productId: retProductId,
        productName: prodName,
        sku: prod?.sku_code || prod?.sku || retProductId,
        unit: unitName,
        unitPrice,
        returnQty: retQty,
        reason: retReason,
        batchNumber: lineItem?.batchNumber || prod?.batchNumber,
        expiredDate: lineItem?.expiredDate || prod?.expiredDate,
        actor: 'AR & Penagihan',
      });
      if (!res.ok || !res.record) {
        showLocalToast(`⚠️ ${res.error || 'Gagal mengajukan retur.'}`);
        return;
      }
      setCreditNotes(res.allRecords);
      dispatch({
        type: 'RECORD_SALES_RETURN_QUARANTINE',
        payload: {
          returnId: res.record.return_id,
          invoiceId: inv.id,
          customerName: inv.customerName,
          productId: retProductId,
          qty: res.record.total_return_qty,
          batchNumber: res.record.items[0]?.batchNumber || 'RET-Q',
          reason: retReason,
          actor: 'AR & Penagihan',
        },
      });
      setShowReturnIntakeModal(false);
      showLocalToast(
        `🔒 Retur ${res.record.return_id} dikirim ke QUARANTINE_WH Gudang. Faktur ${inv.id} tetap Immutable (tidak diubah); Credit Note terbit pasca-QC!`
      );
    } finally {
      setIsSubmittingRet(false);
    }
  };

  // + Order Barang (PO / Direct) Tab State
  const [orderCustomer, setOrderCustomer] = useState<CustomerMasterItem | null>(null);
  const [orderCart, setOrderCart] = useState<Array<{ product: ProductMasterItem; qty: number; unit: string; price: number }>>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderCategory, setOrderCategory] = useState('Semua');
  const [orderPayment, setOrderPayment] = useState<'Tunai' | 'Transfer Bank' | 'Bilyet Giro Mundur' | 'QRIS / QR Code'>('Tunai');
  const [orderNote, setOrderNote] = useState('');
  const orderSearchInputRef = useRef<HTMLInputElement>(null);

  const handleAddOrderBarangProduct = (product: ProductMasterItem) => {
    const existing = orderCart.find((i) => i.product.id === product.id);
    const unitToUse = product.packaging || product.unit || 'Tabung';
    const priceToUse = product.pricePangkalan || 20000;
    if (existing) {
      setOrderCart(
        orderCart.map((i) => (i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i))
      );
    } else {
      setOrderCart([...orderCart, { product, qty: 1, unit: unitToUse, price: priceToUse }]);
    }
  };

  const handleUpdateOrderBarangQty = (productId: string, delta: number) => {
    setOrderCart(
      orderCart
        .map((i) => {
          if (i.product.id === productId) {
            const next = i.qty + delta;
            return next > 0 ? { ...i, qty: next } : null;
          }
          return i;
        })
        .filter(Boolean) as typeof orderCart
    );
  };

  const handleRemoveOrderBarangItem = (productId: string) => {
    setOrderCart(orderCart.filter((i) => i.product.id !== productId));
  };

  const handleExecuteOrderBarang = (executionMode: 'po_verified' | 'direct_checkout') => {
    if (!orderCustomer) {
      showLocalToast('⚠️ Pilih pelanggan mitra terlebih dahulu!');
      return;
    }
    if (orderCart.length === 0) {
      showLocalToast('⚠️ Keranjang order masih kosong!');
      return;
    }

    const totalQty = orderCart.reduce((s, i) => s + i.qty, 0);
    const totalAmount = orderCart.reduce((s, i) => s + i.qty * i.price, 0);
    const orderId = `ORD-KSR-${Date.now().toString().slice(-4)}`;
    const trxId = `TRX-KSR-${Date.now().toString().slice(-4)}`;

    if (executionMode === 'po_verified') {
      const standbyArmada =
        state.armada.find((a) => a.status === 'Siap Muat' || a.status === 'Tersedia') ||
        state.armada[0];

      const newOrder: OrderItem = {
        id: orderId,
        customerName: orderCustomer.name,
        customerType: orderCustomer.b2bCategory || 'Agen / Pangkalan',
        deliveryAddress: orderCustomer.address,
        residentialDetail: orderCustomer.address,
        gallonScheme: 'Tukar Galon',
        phone: orderCustomer.phone,
        items: orderCart.map((i) => `${i.qty} ${i.unit} ${i.product.name}`).join(', '),
        orderItems: orderCart.map((i) => ({
          productId: i.product.id,
          productName: i.product.name,
          qty: i.qty,
          unit: i.unit,
          price: i.price,
          subtotal: i.qty * i.price,
        })),
        totalGalon: totalQty,
        totalKoli: totalQty,
        totalAmount,
        paymentStatus: 'Belum Lunas',
        paymentMethod: orderPayment,
        deliveryStatus: 'PO Toko Terverifikasi',
        status: 'PO Toko Terverifikasi',
        allocatedQtyApplied: false,
        driver: standbyArmada?.driverName || 'Hendra Gunawan',
        vehicleId: standbyArmada?.id,
        vehiclePlate: standbyArmada?.plateNumber,
        time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
        orderNotes: orderNote || '[PO Toko Terverifikasi] Input dari AR & Penagihan B2B',
      };

      dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrder });

      showLocalToast(`🚀 PO Toko Terverifikasi #${orderId} (${orderCustomer.name}) berhasil diterbitkan! Stok 'Allocated' terkunci & masuk antrean Surat Jalan Gudang.`);
    } else {
      const cartPosItems: PosCartItem[] = orderCart.map((i, idx) => ({
        id: `cart-ksr-${idx}`,
        productId: i.product.id,
        name: i.product.name,
        category: i.product.category,
        parentCategory: i.product.parentCategory,
        unit: i.unit,
        unitPrice: i.price,
        qty: i.qty,
        subtotal: i.qty * i.price,
      }));

      if (onCompleteKasirTransaction) {
        onCompleteKasirTransaction({
          trxId,
          customerId: orderCustomer.id,
          customerName: orderCustomer.name,
          customerPhone: orderCustomer.phone,
          deliveryAddress: orderCustomer.address,
          cart: cartPosItems,
          paymentMethod: orderPayment,
          grandTotal: totalAmount,
          subtotal: totalAmount,
          deliveryType: 'pickup',
          notes: orderNote || 'Direct Checkout Kasir Order Barang',
        });
      }

      showLocalToast(`⚡ Direct Checkout Faktur #${trxId} selesai! Stok fisik terpotong permanen & omzet tersinkronisasi.`);
    }

    setOrderCustomer(null);
    setOrderCart([]);
    setOrderNote('');
    setActiveTab('kasir');
  };

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden select-none [body.light-theme_&]:text-slate-800">
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 animate-bounce bg-gradient-to-r from-violet-600 to-purple-600 text-white px-4 py-2.5 rounded-xl shadow-[0_0_20px_rgba(139,92,246,0.5)] border border-violet-400 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-violet-200" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* TOPBAR: KASIR & PENJUALAN HEADER & 4-TAB SWITCHER */}
      <div className="shrink-0 rounded-2xl bg-slate-900/90 border border-violet-500/30 p-2.5 sm:p-3 backdrop-blur-xl shadow-[0_0_20px_rgba(139,92,246,0.15)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 to-purple-400 text-white flex items-center justify-center font-black shadow-[0_0_15px_rgba(139,92,246,0.45)]">
            <Receipt className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-white tracking-wide">
                {OMNIFLOW_FEATURE_FLAGS.enablePOS
                  ? 'Kasir & Penjualan Hub B2B'
                  : 'Penagihan & Piutang B2B (AR & Settlement)'}
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-violet-500/20 text-violet-300 border border-violet-400/40 shadow-[0_0_10px_rgba(139,92,246,0.25)]">
                {OMNIFLOW_FEATURE_FLAGS.enablePOS ? 'POS & Channel Penjualan' : 'Pure B2B • AR & Settlement'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {OMNIFLOW_FEATURE_FLAGS.enablePOS
                ? 'Loket kasir faktur POS, order barang, pesanan kanvaser lapangan, dan automasi pengingat tagihan.'
                : 'Penagihan faktur B2B, pelunasan piutang & giro, order mitra grosir, dan pengingat tagihan WhatsApp.'}
            </p>
          </div>
        </div>

        {/* 4-TAB SWITCHER SUB-MENU */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-violet-500/30 shadow-inner overflow-x-auto">
          {/* Tab 1: AR & Faktur B2B */}
          <button
            type="button"
            onClick={() => setActiveTab('kasir')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'kasir'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 text-violet-400 transition-transform duration-200 group-hover:scale-110" />
            <span>{OMNIFLOW_FEATURE_FLAGS.enablePOS ? 'Kasir POS & Faktur' : 'AR & Pelunasan Faktur'}</span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                isUnlocked
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
              }`}
            >
              {isUnlocked ? 'Terbuka' : 'PIN'}
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-violet-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'kasir' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 2: + Order Barang (PO / Direct) */}
          <button
            type="button"
            onClick={() => setActiveTab('order_barang')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'order_barang'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5 text-violet-400 transition-transform duration-200 group-hover:scale-110" />
            <span>+ Buat SO / Direct Order</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              B2B
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-violet-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'order_barang' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 3: Retur & Credit Note */}
          <button
            type="button"
            onClick={() => setActiveTab('retur_cn')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'retur_cn'
                ? 'bg-gradient-to-r from-cyan-600/30 to-emerald-600/30 text-cyan-200 border border-cyan-500/60 shadow-[0_0_16px_rgba(6,182,212,0.45)] font-black'
                : 'text-slate-400 hover:text-cyan-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Retur &amp; Credit Note</span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                pendingQcCount > 0
                  ? 'bg-amber-500/25 text-amber-300 border-amber-400/50'
                  : 'bg-slate-800 text-cyan-300 border-slate-700'
              }`}
            >
              {creditNotes.length}
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-cyan-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'retur_cn' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 4: Pengingat WA & Tagihan */}
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'whatsapp'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-violet-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Pengingat WA &amp; Tagihan</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-slate-800 text-violet-300 border border-slate-700">
              Bot
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-violet-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'whatsapp' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 5: Faktur Pajak & e-Faktur */}
          <button
            type="button"
            onClick={() => setActiveTab('efaktur')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'efaktur'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-violet-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Faktur Pajak &amp; e-Faktur</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
              PPN 11%
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-violet-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'efaktur' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>
        </div>
      </div>

      {/* TAB CONTENT AREA */}
      <div className="flex-1 min-h-0 overflow-hidden rounded-2xl">
        <div key={activeTab} className="h-full animate-in fade-in slide-in-from-bottom-2 duration-200">
        {activeTab === 'kasir' && (
          !isUnlocked ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center animate-fadeIn bg-slate-900/60 backdrop-blur-xl rounded-2xl border border-violet-500/30 shadow-2xl">
              <div className="w-16 h-16 rounded-2xl bg-violet-600/20 text-violet-400 border border-violet-500/40 flex items-center justify-center shadow-[0_0_25px_rgba(139,92,246,0.4)] mb-4 animate-pulse">
                <Lock className="w-8 h-8" />
              </div>
              <h3 className="text-base font-black text-white mb-1">
                {OMNIFLOW_FEATURE_FLAGS.enablePOS
                  ? 'Kasir & Faktur Penjualan Terkunci'
                  : 'AR & Penagihan Piutang B2B Terkunci'}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mb-5 leading-relaxed">
                {OMNIFLOW_FEATURE_FLAGS.enablePOS
                  ? 'Halaman ini memuat penerbitan nota transaksi penjualan, pembayaran tunai/tempo, dan cetak faktur kasir resmi. Masukkan PIN otorisasi kasir untuk membuka.'
                  : 'Halaman ini memuat pelunasan multi-faktur (FIFO/Manual), register Bilyet Giro Mundur, QRIS Dinamis/Statis, dan rekonsiliasi piutang outlet B2B. Masukkan PIN otorisasi untuk membuka.'}
              </p>
              {onUnlockPin && (
                <button
                  type="button"
                  onClick={onUnlockPin}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs font-black shadow-[0_0_15px_rgba(139,92,246,0.4)] cursor-pointer flex items-center gap-2 active:scale-95 transition-all"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Buka Akses AR &amp; Penagihan</span>
                </button>
              )}
            </div>
          ) : !OMNIFLOW_FEATURE_FLAGS.enablePOS && !useFullPosTable ? (
            <div className="h-full">
              <MultiInvoiceArSettlementPanel
                receivables={receivables.length > 0 ? receivables : state.piutang}
                onShowToast={showLocalToast}
                onOpenLegacyRegister={() => setUseFullPosTable(true)}
                enablePosToggleVisible={true}
              />
            </div>
          ) : useFullPosTable ? (
            <div className="h-full flex flex-col">
              <div className="p-2 flex items-center justify-between bg-slate-900/80 border-b border-slate-800 shrink-0">
                <span className="text-xs text-violet-300 font-bold">
                  📋 Mode Register Faktur &amp; Setoran Armada
                </span>
                <button
                  type="button"
                  onClick={() => setUseFullPosTable(false)}
                  className="px-2.5 py-1 text-xs bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-lg cursor-pointer transition shadow-xs"
                >
                  {OMNIFLOW_FEATURE_FLAGS.enablePOS
                    ? '⇄ Kembali ke Split Kasir POS'
                    : '⇄ Kembali ke Pelunasan Multi-Faktur AR'}
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <KasirView
                  onNavigateWhatsApp={() => setActiveTab('whatsapp')}
                  prefillOrder={prefillOrder}
                  onClearPrefill={onClearPrefill}
                  orders={orders}
                  customers={customers}
                  products={products}
                  onAddProduct={onAddProduct}
                  onAddCustomer={onAddCustomer}
                  onAddOrder={onAddOrder}
                  onAddReceivable={onAddReceivable}
                  armadaList={armadaList}
                  allowMultiDrop={allowMultiDrop}
                  onToggleMultiDrop={onToggleMultiDrop}
                  storeSubmissions={storeSubmissions}
                  onApproveStoreSubmission={onApproveStoreSubmission}
                  onRejectStoreSubmission={onRejectStoreSubmission}
                  onApproveDriverOrder={onApproveDriverOrder}
                  onScheduleNextDrop={onScheduleNextDrop}
                  kasirTransactions={kasirTransactions}
                  onCompleteKasirTransaction={onCompleteKasirTransaction}
                  onShowToast={showLocalToast}
                  onLockSession={onLockSession}
                />
              </div>
            </div>
          ) : (
            <div className="h-full">
              <KasirView
                onNavigateWhatsApp={() => setActiveTab('whatsapp')}
                prefillOrder={prefillOrder}
                onClearPrefill={onClearPrefill}
                orders={orders}
                customers={customers}
                products={products}
                onAddProduct={onAddProduct}
                onAddCustomer={onAddCustomer}
                onAddOrder={onAddOrder}
                onAddReceivable={onAddReceivable}
                armadaList={armadaList}
                allowMultiDrop={allowMultiDrop}
                onToggleMultiDrop={onToggleMultiDrop}
                storeSubmissions={storeSubmissions}
                onApproveStoreSubmission={onApproveStoreSubmission}
                onRejectStoreSubmission={onRejectStoreSubmission}
                onApproveDriverOrder={onApproveDriverOrder}
                onScheduleNextDrop={onScheduleNextDrop}
                kasirTransactions={kasirTransactions}
                onCompleteKasirTransaction={onCompleteKasirTransaction}
                onShowToast={showLocalToast}
                onLockSession={onLockSession}
              />
            </div>
          )
        )}

        {activeTab === 'order_barang' && (
          <div className="h-full flex flex-col p-4 bg-slate-900/80 backdrop-blur-xl rounded-2xl border border-violet-500/30 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-violet-400" />
                  <span>+ Buat SO / Direct Order B2B</span>
                </h3>
                <p className="text-[11px] text-slate-400">Mekanisme pemesanan B2B dengan pilihan eksekusi SO Terverifikasi atau Direct Checkout</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-300 block">Pilih Toko / Mitra B2B:</label>
                    {customers.length === 0 && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('master-data')}
                        className="text-[10.5px] font-bold text-cyan-400 hover:text-cyan-300 hover:underline cursor-pointer"
                      >
                        + Daftar Mitra di Master Data →
                      </button>
                    )}
                  </div>
                  <select
                    value={orderCustomer ? orderCustomer.id : ''}
                    onChange={(e) => {
                      const found = customers.find((c) => c.id === e.target.value);
                      setOrderCustomer(found || null);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2 text-xs text-white font-medium focus:outline-none focus:border-violet-500"
                  >
                    <option value="">
                      {customers.length === 0
                        ? '-- Belum ada mitra terdaftar --'
                        : '-- Pilih Toko Mitra / Pelanggan B2B --'}
                    </option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type} - {c.phone})
                      </option>
                    ))}
                  </select>
                  {customers.length === 0 && (
                    <p className="text-[10.5px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                      Belum ada mitra terdaftar. Tambahkan mitra terlebih dahulu melalui menu Master Data / Pelanggan.
                    </p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      ref={orderSearchInputRef}
                      type="text"
                      placeholder="Cari SKU atau nama produk..."
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1">
                    {products
                      .filter((p) => p.name.toLowerCase().includes(orderSearch.toLowerCase()) || p.id.toLowerCase().includes(orderSearch.toLowerCase()))
                      .map((prod) => {
                        const cartItem = orderCart.find((i) => i.product.id === prod.id);
                        const qty = cartItem ? cartItem.qty : 0;
                        const available = prod.availableStock ?? prod.stock;

                        return (
                          <div key={prod.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-white truncate">{prod.name}</div>
                              <div className="flex items-center gap-2 text-[10px] mt-0.5">
                                <span className="text-emerald-400 font-mono font-bold">Stok Siap Jual: {available}</span>
                                <span className="text-violet-300 font-mono">Rp {(prod.pricePangkalan || 20000).toLocaleString('id-ID')}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {qty === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => handleAddOrderBarangProduct(prod)}
                                  className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-black text-xs cursor-pointer flex items-center gap-1"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Tambah</span>
                                </button>
                              ) : (
                                <div className="inline-flex items-center bg-slate-800 rounded-lg border border-slate-700">
                                  <button type="button" onClick={() => handleUpdateOrderBarangQty(prod.id, -1)} className="w-6 h-6 text-white font-bold text-xs flex items-center justify-center hover:bg-slate-700">-</button>
                                  <span className="w-6 text-center font-mono font-bold text-xs text-violet-300">{qty}</span>
                                  <button type="button" onClick={() => handleUpdateOrderBarangQty(prod.id, 1)} className="w-6 h-6 text-white font-bold text-xs flex items-center justify-center hover:bg-slate-700">+</button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <span className="text-xs font-bold text-slate-300 block">Keranjang Order Barang ({orderCart.length} Item):</span>
                  {orderCart.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs space-y-2.5">
                      <div>Keranjang kosong. Tambahkan produk dari daftar SKU di sebelah kiri.</div>
                      <button
                        type="button"
                        onClick={() => {
                          orderSearchInputRef.current?.focus();
                          orderSearchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah SKU</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {orderCart.map((item) => (
                        <div key={item.product.id} className="flex items-center justify-between p-2 rounded-xl bg-slate-900 border border-slate-800 text-xs">
                          <div className="min-w-0 pr-2">
                            <div className="font-bold text-white truncate">{item.product.name}</div>
                            <div className="text-[10px] text-violet-400 font-mono">Rp {item.price.toLocaleString('id-ID')} × {item.qty}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono font-bold text-violet-300">Rp {(item.price * item.qty).toLocaleString('id-ID')}</span>
                            <button type="button" onClick={() => handleRemoveOrderBarangItem(item.product.id)} className="text-rose-400 hover:text-rose-300">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <span className="text-[11px] font-bold text-slate-300 block">Metode Pembayaran B2B:</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(['Tunai', 'Transfer Bank', 'Bilyet Giro Mundur', 'QRIS / QR Code'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setOrderPayment(m)}
                          className={`py-1.5 px-2 rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer text-center ${
                            orderPayment === m
                              ? 'bg-violet-600 text-white border-violet-400 shadow-sm'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Catatan order B2B / pengiriman (opsional)..."
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-2 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <span className="text-[11px] font-bold text-slate-300 block">Pilih Opsi Eksekusi:</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleExecuteOrderBarang('po_verified')}
                      disabled={!orderCustomer || orderCart.length === 0}
                      className="p-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs shadow-md cursor-pointer disabled:opacity-50 transition-all flex flex-col items-center justify-center text-center"
                    >
                      <span>🚀 Terbitkan PO Terverifikasi</span>
                      <span className="text-[9px] font-normal text-cyan-200 mt-0.5">Kunci stok 'Allocated' &amp; antrean gudang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExecuteOrderBarang('direct_checkout')}
                      disabled={!orderCustomer || orderCart.length === 0}
                      className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md cursor-pointer disabled:opacity-50 transition-all flex flex-col items-center justify-center text-center"
                    >
                      <span>⚡ Direct Checkout / Bayar</span>
                      <span className="text-[9px] font-normal text-emerald-200 mt-0.5">Potong stok fisik permanen &amp; cetak</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'retur_cn' && (() => {
          const issuedCnList = creditNotes.filter((c) => c.sales_return_status === 'QC_INSPECTED_CN_ISSUED');
          const totalIssuedCnRp = issuedCnList.reduce((s, c) => s + (c.amount || 0), 0);
          const totalAppliedArRp = issuedCnList.reduce((s, c) => s + (c.applied_ar_amount || 0), 0);
          const totalUnappliedRp = issuedCnList.reduce((s, c) => s + (c.unapplied_credit_amount || 0), 0);

          const filteredCn = creditNotes.filter((c) => {
            const q = cnSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              c.return_id.toLowerCase().includes(q) ||
              (c.cn_number || '').toLowerCase().includes(q) ||
              c.invoice_id.toLowerCase().includes(q) ||
              c.customer_name.toLowerCase().includes(q)
            );
          });

          return (
            <div className="h-full flex flex-col p-4 bg-slate-900/80 backdrop-blur-xl rounded-2xl border border-cyan-500/30 overflow-hidden gap-3">
              {/* Header + Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3 shrink-0">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-cyan-400" />
                    <span>Sales Return &amp; Credit Note Ledger (dist_credit_notes)</span>
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      Faktur Terbit Immutable
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Barang retur wajib masuk <strong className="text-amber-300">QUARANTINE_WH</strong> untuk QC Good vs Bad sebelum Credit Note otomatis terbit &amp; memotong piutang AR outlet.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Cari CN, Retur, Faktur, Outlet..."
                      value={cnSearch}
                      onChange={(e) => setCnSearch(e.target.value)}
                      className="w-64 sm:w-72 pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenReturnIntakeModal}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5 shadow-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajukan Retur (→ QUARANTINE_WH)</span>
                  </button>
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-amber-500/40">
                  <div className="text-[10px] text-amber-300 font-bold uppercase">Menunggu QC Karantina</div>
                  <div className="text-lg font-black font-mono text-amber-200">{pendingQcCount} Retur</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-cyan-500/40">
                  <div className="text-[10px] text-cyan-300 font-bold uppercase">Total Credit Note Terbit</div>
                  <div className="text-lg font-black font-mono text-cyan-200">
                    Rp {totalIssuedCnRp.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-emerald-500/40">
                  <div className="text-[10px] text-emerald-300 font-bold uppercase">Potong Saldo Piutang AR</div>
                  <div className="text-lg font-black font-mono text-emerald-300">
                    Rp {totalAppliedArRp.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-violet-500/40">
                  <div className="text-[10px] text-violet-300 font-bold uppercase">Unapplied Credit Outlet</div>
                  <div className="text-lg font-black font-mono text-violet-200">
                    Rp {totalUnappliedRp.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              {/* Table / Cards Ledger */}
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
                {filteredCn.length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                    {creditNotes.length === 0
                      ? 'Belum ada catatan Sales Return / Credit Note.'
                      : 'Tidak ada catatan Sales Return / Credit Note yang cocok dengan pencarian.'}
                  </div>
                ) : (
                  filteredCn.map((cn) => {
                    const isPending = cn.sales_return_status === 'IN_QUARANTINE_QC';
                    const line = cn.items[0];
                    const matchingAr = state.piutang.find(
                      (r) =>
                        (cn.applied_receivable_id && r.id === cn.applied_receivable_id) ||
                        r.invoiceId === cn.invoice_id
                    );

                    return (
                      <div
                        key={cn.id}
                        className={`p-3.5 rounded-xl border space-y-2 ${
                          isPending
                            ? 'bg-amber-950/15 border-amber-500/45'
                            : 'bg-slate-950/70 border-emerald-500/35'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-slate-900 border border-cyan-500/40 text-cyan-300 font-mono text-[10.5px] font-black">
                              {cn.cn_number ? `${cn.cn_number} • ${cn.return_id}` : cn.return_id}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-mono text-[10px] flex items-center gap-1">
                              <Lock className="w-3 h-3 text-amber-400" />
                              Faktur Asal Immutable: {cn.invoice_id} (Rp {cn.invoice_original_total.toLocaleString('id-ID')})
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                              isPending
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                            }`}
                          >
                            {cn.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs pt-1">
                          <div>
                            <div className="font-bold text-white">{cn.customer_name}</div>
                            <div className="text-[10.5px] text-slate-300 mt-0.5">
                              {line ? `${cn.total_return_qty} ${line.unit} ${line.productName}` : `${cn.total_return_qty} Unit`}
                            </div>
                            <div className="text-[10px] text-slate-400 italic mt-0.5">
                              Alasan: {cn.reason}
                            </div>
                          </div>

                          <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 text-[10.5px]">
                            <div className="text-slate-400 font-semibold">Status QC Karantina (QUARANTINE_WH):</div>
                            {isPending ? (
                              <div className="text-amber-300 font-bold mt-0.5">
                                ⏳ {cn.total_return_qty} {line?.unit || 'Unit'} menunggu inspeksi Good vs Bad di Gudang Karantina
                              </div>
                            ) : (
                              <div className="font-mono mt-0.5 space-y-0.5">
                                <div className="text-emerald-300">
                                  ✓ Good Stock → ACTIVE_WH: <strong>{cn.good_qty}</strong>
                                </div>
                                <div className="text-rose-300">
                                  ✗ Bad Stock → AFKIR: <strong>{cn.bad_qty}</strong>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 text-right font-mono">
                            <div className="text-[10px] text-slate-400">Nilai Credit Note:</div>
                            <div className="text-sm font-black text-cyan-300">
                              Rp {cn.amount.toLocaleString('id-ID')}
                            </div>
                            {!isPending && (
                              <div className="text-[10px] mt-0.5">
                                {cn.applied_ar_amount > 0 ? (
                                  <span className="text-emerald-300">
                                    Potong AR ({cn.applied_receivable_id || 'Piutang'}): -Rp{' '}
                                    {cn.applied_ar_amount.toLocaleString('id-ID')}
                                    {matchingAr ? ` • Sisa AR: Rp ${matchingAr.amount.toLocaleString('id-ID')}` : ''}
                                  </span>
                                ) : (
                                  <span className="text-violet-300">
                                    Unapplied Credit Outlet: Rp {cn.unapplied_credit_amount.toLocaleString('id-ID')}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {isPending && onNavigateTab && (
                          <div className="flex items-center justify-between pt-2 border-t border-amber-500/25 text-[10.5px]">
                            <span className="text-amber-200 flex items-center gap-1.5">
                              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                              Selesaikan Inspeksi QC (Good vs Bad Stock) di Modul Kepala Gudang agar Credit Note terbit otomatis.
                            </span>
                            <button
                              type="button"
                              onClick={() => onNavigateTab('kepala-gudang')}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/50 font-bold cursor-pointer shrink-0"
                            >
                              Buka Kepala Gudang (Karantina) →
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })()}

        {activeTab === 'whatsapp' && (
          <div className="h-full">
            <WhatsAppView />
          </div>
        )}

        {activeTab === 'efaktur' && (
          <div className="h-full flex flex-col min-h-0 overflow-hidden bg-slate-900/80 rounded-2xl border border-violet-500/30 backdrop-blur-xl p-4 space-y-4 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/80 border border-violet-500/30 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-500/20 text-violet-400 border border-violet-500/40 flex items-center justify-center font-black">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-black text-white">
                    Rekapitulasi PPN Keluaran &amp; e-Faktur Pajak B2B
                  </h2>
                  <p className="text-xs text-slate-400">
                    Rekap PPN Keluaran (11%) dari faktur B2B terbit &amp; lunas beserta status kelengkapan NPWP outlet.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={effectiveInvoices.length === 0}
                onClick={() => {
                  try {
                    const headers = ['FK', 'KD_JENIS_TRANSAKSI', 'FG_PENGGANTI', 'NOMOR_FAKTUR', 'TANGGAL_FAKTUR', 'NPWP', 'NAMA_PEMBELI', 'ALAMAT', 'DPP', 'PPN', 'STATUS'];
                    const rows = effectiveInvoices.map((inv) => {
                      const dpp = Math.round((inv.totalAmount || 0) / 1.11);
                      const ppn = (inv.totalAmount || 0) - dpp;
                      const cust = customers.find((c) => c.name.toLowerCase() === inv.customerName.toLowerCase()) || customers[0];
                      const npwp = cust?.idCardOrNpwp || '01.000.000.0-409.000';
                      const addr = cust?.address || 'Makassar';
                      return [
                        'FK',
                        '01',
                        '0',
                        `EF-${inv.id}`,
                        new Date(inv.timestamp || Date.now()).toISOString().slice(0, 10),
                        `"${npwp}"`,
                        `"${inv.customerName}"`,
                        `"${addr}"`,
                        dpp,
                        ppn,
                        `"${inv.paymentStatus || 'TERBIT'}"`,
                      ].join(',');
                    });
                    const csvContent = [headers.join(','), ...rows].join('\n');
                    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `e-faktur-ppn-keluaran-${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    showLocalToast('✓ File CSV e-Faktur berhasil di-export!');
                  } catch {
                    showLocalToast('⚠️ Gagal mengekspor CSV e-Faktur.');
                  }
                }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-black text-xs shadow-[0_0_15px_rgba(139,92,246,0.4)] cursor-pointer transition flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <FileText className="w-4 h-4" />
                <span>Export CSV e-Faktur</span>
              </button>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 shadow-md">
                <span className="text-slate-400 font-semibold block">Total Faktur Pajak B2B</span>
                <b className="text-lg font-mono font-black text-white">{effectiveInvoices.length} Faktur</b>
              </div>
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 shadow-md">
                <span className="text-slate-400 font-semibold block">Total DPP (Dasar Pengenaan Pajak)</span>
                <b className="text-lg font-mono font-black text-violet-300">
                  Rp {effectiveInvoices.reduce((s, inv) => s + Math.round((inv.totalAmount || 0) / 1.11), 0).toLocaleString('id-ID')}
                </b>
              </div>
              <div className="p-4 rounded-2xl bg-violet-950/30 border border-violet-500/40 shadow-md">
                <span className="text-violet-300 font-semibold block">Total PPN Keluaran (11%)</span>
                <b className="text-lg font-mono font-black text-violet-400">
                  Rp {effectiveInvoices.reduce((s, inv) => s + ((inv.totalAmount || 0) - Math.round((inv.totalAmount || 0) / 1.11)), 0).toLocaleString('id-ID')}
                </b>
              </div>
            </div>

            {/* Table of Invoices with NPWP status */}
            <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden shadow-xl">
              <div className="p-3.5 border-b border-slate-800 bg-slate-950/80 font-bold text-white text-xs flex items-center justify-between">
                <span>Daftar PPN Keluaran &amp; Kelengkapan NPWP Outlet B2B</span>
                <span className="text-[10px] font-mono text-slate-400">Tarif PPN: 11% Undang-Undang HPP</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-[10.5px]">
                      <th className="py-3 px-4">No. Faktur / ID</th>
                      <th className="py-3 px-4">Pelanggan B2B</th>
                      <th className="py-3 px-4">Status NPWP Outlet</th>
                      <th className="py-3 px-4 text-right">DPP (Rp)</th>
                      <th className="py-3 px-4 text-right">PPN 11% (Rp)</th>
                      <th className="py-3 px-4 text-right">Total (Rp)</th>
                      <th className="py-3 px-4">Status Pajak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-200">
                    {effectiveInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Belum ada faktur B2B terbit atau lunas.
                        </td>
                      </tr>
                    ) : (
                      effectiveInvoices.map((inv) => {
                        const dpp = Math.round((inv.totalAmount || 0) / 1.11);
                        const ppn = (inv.totalAmount || 0) - dpp;
                        const cust = customers.find((c) => c.name.toLowerCase() === inv.customerName.toLowerCase()) || customers[0];
                        const hasNpwp = Boolean(cust?.idCardOrNpwp && cust.idCardOrNpwp.length >= 10);
                        return (
                          <tr key={inv.id} className="hover:bg-slate-800/30">
                            <td className="py-3 px-4 font-bold text-violet-300">{inv.id}</td>
                            <td className="py-3 px-4 font-black text-white">{inv.customerName}</td>
                            <td className="py-3 px-4">
                              {hasNpwp ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                  Lengkap ({cust?.idCardOrNpwp})
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                  Default / Belum Lengkap
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">Rp {dpp.toLocaleString('id-ID')}</td>
                            <td className="py-3 px-4 text-right font-bold text-violet-300">Rp {ppn.toLocaleString('id-ID')}</td>
                            <td className="py-3 px-4 text-right font-black text-white">Rp {(inv.totalAmount || 0).toLocaleString('id-ID')}</td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300 border border-violet-500/40">
                                {inv.paymentStatus || 'TERBIT / LUNAS'}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Modal Ajukan Retur Penjualan → Wajib Masuk QUARANTINE_WH */}
      {showReturnIntakeModal && (() => {
        const selectedInv = effectiveInvoices.find((i) => i.id === retInvoiceId);
        const activeProducts = products.length > 0 ? products : state.products;
        const invProducts =
          selectedInv?.cartItems && selectedInv.cartItems.length > 0
            ? selectedInv.cartItems.map((ci) => ({
                productId: ci.productId,
                name: ci.name,
                unit: ci.unit,
                price: ci.unitPrice,
                maxQty: ci.qty,
              }))
            : activeProducts.map((p) => ({
                productId: p.id,
                name: p.name,
                unit: p.unit,
                price: p.priceToko || p.priceRetail,
                maxQty: 100,
              }));
        const activeLine = invProducts.find((ip) => ip.productId === retProductId) || invProducts[0];
        const estCn = Math.min(
          selectedInv?.totalAmount || 0,
          (activeLine?.price || 0) * Math.max(1, retQty || 1)
        );

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <form
              onSubmit={(e) => void handleSubmitReturnToQuarantine(e)}
              className="relative w-full max-w-lg max-h-[88vh] flex flex-col bg-slate-900 border-2 border-cyan-500/70 rounded-xl shadow-2xl overflow-hidden my-auto text-slate-100"
            >
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-cyan-400" />
                    <span>Ajukan Retur Faktur → QUARANTINE_WH</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400">
                    Faktur terbit tetap Immutable; barang retur masuk Gudang Karantina untuk QC sebelum Credit Note terbit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReturnIntakeModal(false)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Pilih Faktur Asal (🔒 Immutable): *
                  </label>
                  <select
                    value={retInvoiceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setRetInvoiceId(nextId);
                      const invMatch = effectiveInvoices.find((i) => i.id === nextId);
                      const firstLine = invMatch?.cartItems?.[0];
                      if (firstLine) setRetProductId(firstLine.productId);
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white font-semibold"
                  >
                    {effectiveInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.id} — {inv.customerName} (Rp {inv.totalAmount.toLocaleString('id-ID')} • {inv.paymentStatus})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">
                      SKU Retur: *
                    </label>
                    <select
                      value={retProductId}
                      onChange={(e) => setRetProductId(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white"
                    >
                      {invProducts.map((ip) => (
                        <option key={ip.productId} value={ip.productId}>
                          {ip.name} ({ip.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 block mb-1">
                      Qty Retur: *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={activeLine?.maxQty || 999}
                      value={retQty}
                      onChange={(e) => setRetQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs font-mono font-bold text-cyan-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Alasan Pengembalian Barang: *
                  </label>
                  <input
                    type="text"
                    required
                    value={retReason}
                    onChange={(e) => setRetReason(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-950/90 border border-cyan-500/35 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-slate-400">Estimasi Nilai Credit Note:</div>
                    <div className="font-mono font-black text-cyan-300 text-sm">
                      Rp {estCn.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                    Masuk QUARANTINE_WH
                  </span>
                </div>
              </div>

              <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReturnIntakeModal(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingRet}
                  className="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer"
                >
                  {isSubmittingRet ? 'Menyimpan...' : 'Kirim Retur ke QUARANTINE_WH'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
};
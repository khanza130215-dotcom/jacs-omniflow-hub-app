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
} from 'lucide-react';

export type KasirTab = 'kasir' | 'order_barang' | 'whatsapp';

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

  // + Order Barang (PO / Direct) Tab State
  const [orderCustomer, setOrderCustomer] = useState<CustomerMasterItem | null>(null);
  const [orderCart, setOrderCart] = useState<Array<{ product: ProductMasterItem; qty: number; unit: string; price: number }>>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderCategory, setOrderCategory] = useState('Semua');
  const [orderPayment, setOrderPayment] = useState<'Tunai' | 'Transfer/QRIS' | 'Bayar Tempo'>('Tunai');
  const [orderNote, setOrderNote] = useState('');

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
      const newOrder: OrderItem = {
        id: orderId,
        customerName: orderCustomer.name,
        customerType: orderCustomer.b2bCategory || 'Agen / Pangkalan',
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
        paymentStatus: orderPayment === 'Bayar Tempo' ? 'Tempo / Hutang' : 'Lunas',
        paymentMethod: orderPayment,
        deliveryStatus: 'PO Toko Terverifikasi',
        status: 'PO Toko Terverifikasi',
        allocatedQtyApplied: true,
        driver: 'Armada Siaga Depo',
        time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
        orderNotes: orderNote || '[PO Toko Terverifikasi] Input dari Kasir Hub',
      };

      dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrder });

      if (orderPayment === 'Bayar Tempo' && onAddReceivable) {
        onAddReceivable({
          id: `AR-KSR-${Date.now().toString().slice(-4)}`,
          orderId,
          customerName: orderCustomer.name,
          address: orderCustomer.address,
          phone: orderCustomer.phone,
          amount: totalAmount,
          dueDate: new Date(Date.now() + 14 * 86400000).toLocaleDateString('id-ID'),
          status: 'BELUM LUNAS',
          gallonsLoaned: totalQty,
        });
      }

      showLocalToast(`🚀 PO Toko Terverifikasi #${orderId} (${orderCustomer.name}) berhasil diterbitkan & stok 'Allocated' terkunci!`);
    } else {
      const cartPosItems: PosCartItem[] = orderCart.map((i, idx) => ({
        id: `cart-ksr-${idx}`,
        productId: i.product.id,
        name: i.product.name,
        category: i.product.category,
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
          deliveryType: 'depo',
          notes: orderNote || 'Direct Checkout Kasir Order Barang',
        });
      }

      showLocalToast(`⚡ Direct Checkout Faktur #${trxId} selesai! Stok fisik terpotong permanen.`);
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
                Kasir &amp; Penjualan Hub B2B
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-violet-500/20 text-violet-300 border border-violet-400/40 shadow-[0_0_10px_rgba(139,92,246,0.25)]">
                POS &amp; Channel Penjualan
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Loket kasir faktur POS, order barang, pesanan kanvaser lapangan, dan automasi pengingat tagihan.
            </p>
          </div>
        </div>

        {/* 4-TAB SWITCHER SUB-MENU */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-violet-500/30 shadow-inner overflow-x-auto">
          {/* Tab 1: Kasir POS & Faktur */}
          <button
            type="button"
            onClick={() => setActiveTab('kasir')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'kasir'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 text-violet-400" />
            <span>Kasir POS &amp; Faktur</span>
            <span
              className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full border ${
                isUnlocked
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
              }`}
            >
              {isUnlocked ? 'Terbuka' : 'PIN'}
            </span>
          </button>

          {/* Tab 2: + Order Barang (PO / Direct) */}
          <button
            type="button"
            onClick={() => setActiveTab('order_barang')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'order_barang'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5 text-violet-400" />
            <span>+ Order Barang (PO / Direct)</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              B2B
            </span>
          </button>

          {/* Tab 3: Pengingat WA & Tagihan */}
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'whatsapp'
                ? 'bg-gradient-to-r from-violet-600/30 to-purple-600/30 text-violet-300 border border-violet-500/60 shadow-[0_0_16px_rgba(139,92,246,0.5)] font-black'
                : 'text-slate-400 hover:text-violet-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-violet-400" />
            <span>Pengingat WA &amp; Tagihan</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full bg-slate-800 text-violet-300 border border-slate-700">
              Bot
            </span>
          </button>
        </div>
      </div>

      {/* TAB CONTENT AREA */}
      <div className="flex-1 min-h-0 overflow-hidden rounded-2xl">
        {activeTab === 'kasir' && (
          !isUnlocked ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center animate-fadeIn bg-slate-900/60 backdrop-blur-xl rounded-2xl border border-violet-500/30 shadow-2xl">
              <div className="w-16 h-16 rounded-2xl bg-violet-600/20 text-violet-400 border border-violet-500/40 flex items-center justify-center shadow-[0_0_25px_rgba(139,92,246,0.4)] mb-4 animate-pulse">
                <Lock className="w-8 h-8" />
              </div>
              <h3 className="text-base font-black text-white mb-1">
                Kasir &amp; Faktur Penjualan Terkunci
              </h3>
              <p className="text-xs text-slate-400 max-w-md mb-5 leading-relaxed">
                Halaman ini memuat penerbitan nota transaksi penjualan, pembayaran tunai/tempo, dan cetak faktur kasir resmi. Masukkan PIN otorisasi kasir untuk membuka.
              </p>
              {onUnlockPin && (
                <button
                  type="button"
                  onClick={onUnlockPin}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white text-xs font-black shadow-[0_0_15px_rgba(139,92,246,0.4)] cursor-pointer flex items-center gap-2 active:scale-95 transition-all"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Buka Akses dengan PIN Kasir</span>
                </button>
              )}
              <p className="text-[10px] text-slate-500 mt-3 font-mono">
                Default PIN Otorisasi Kasir: 5555
              </p>
            </div>
          ) : useFullPosTable ? (
            <div className="h-full flex flex-col">
              <div className="p-2 flex items-center justify-between bg-slate-900/80 border-b border-slate-800 shrink-0">
                <span className="text-xs text-violet-300 font-bold">
                  📋 Mode Register Tabel Kasir Lengkap
                </span>
                <button
                  type="button"
                  onClick={() => setUseFullPosTable(false)}
                  className="px-2.5 py-1 text-xs bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-lg cursor-pointer transition shadow-xs"
                >
                  ⇄ Kembali ke Split Kasir POS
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
                  <span>+ Order Barang (PO Terverifikasi / Direct Checkout)</span>
                </h3>
                <p className="text-[11px] text-slate-400">Mekanisme pemesanan seragam dengan pilihan eksekusi PO Terverifikasi atau Direct Checkout</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <label className="text-xs font-bold text-slate-300 block">Pilih Toko / Pelanggan:</label>
                  <select
                    value={orderCustomer ? orderCustomer.id : ''}
                    onChange={(e) => {
                      const found = customers.find((c) => c.id === e.target.value);
                      setOrderCustomer(found || null);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2 text-xs text-white font-medium focus:outline-none focus:border-violet-500"
                  >
                    <option value="">-- Pilih Toko Mitra / Pelanggan --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type} - {c.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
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
                    <div className="text-center py-8 text-slate-500 text-xs">Keranjang kosong. Tambahkan produk di sebelah kiri.</div>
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
                    <span className="text-[11px] font-bold text-slate-300 block">Metode Pembayaran:</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Tunai', 'Transfer/QRIS', 'Bayar Tempo'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setOrderPayment(m)}
                          className={`py-1.5 px-2 rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer text-center ${
                            orderPayment === m
                              ? 'bg-violet-600 text-white border-violet-400 shadow-sm'
                              : 'bg-slate-900 text-slate-400 border-slate-800'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Catatan order kasir (opsional)..."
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

        {activeTab === 'whatsapp' && (
          <div className="h-full">
            <WhatsAppView />
          </div>
        )}
      </div>
    </div>
  );
};
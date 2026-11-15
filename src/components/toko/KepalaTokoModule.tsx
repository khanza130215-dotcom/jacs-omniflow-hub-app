import React, { useState, useMemo } from 'react';
import {
  OrderItem,
  ProductMasterItem,
  ArmadaItem,
  StoreMapItem,
  ActiveMenu,
  CustomerMasterItem,
  GallonOwnershipScheme,
  DEFAULT_PRODUCT_CATEGORIES,
} from '../../types';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { ProductCategoryBadge } from '../../utils/categoryBadge';
import { getActiveHrdArmadaOptions } from '../../utils/hrdDrivers';
import {
  Store,
  ShoppingBag,
  Truck,
  Plus,
  Minus,
  Trash2,
  Search,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  AlertTriangle,
  ChevronRight,
  Send,
  Navigation,
  FileText,
  Layers,
  ArrowRight,
  DollarSign,
  Package,
  RotateCcw,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

interface CartItem {
  product: ProductMasterItem;
  qty: number;
}

export interface KepalaTokoModuleProps {
  orders: OrderItem[];
  onAddOrder?: (newOrder: OrderItem, andTransferToKasir?: boolean) => void;
  onOpenOrderModal?: (mode?: 'B2C' | 'B2B') => void;
  onUpdateDeliveryStatus?: (orderId: string, status: OrderItem['deliveryStatus']) => void;
  onTransferToKasir?: (order: OrderItem) => void;
  armadaList?: ArmadaItem[];
  products?: ProductMasterItem[];
  stores?: StoreMapItem[];
  onNavigateTab?: (menu: ActiveMenu) => void;
}

export const KepalaTokoModule: React.FC<KepalaTokoModuleProps> = ({
  orders: propOrders,
  onAddOrder,
  onOpenOrderModal,
  onUpdateDeliveryStatus,
  onTransferToKasir,
  armadaList: propArmadaList,
  products: propProducts,
  stores: propStores,
  onNavigateTab,
}) => {
  const { state, dispatch } = useOmniFlow();
  const orders = propOrders && propOrders.length > 0 ? propOrders : state.deliveryNotes;
  const armadaList = propArmadaList && propArmadaList.length > 0 ? propArmadaList : state.armada;
  const allProducts = propProducts && propProducts.length > 0 ? propProducts : state.products;
  const stores = propStores && propStores.length > 0 ? propStores : state.storeMapLocations;
  const customers = state.customers;

  const activeDriverOptions = useMemo(
    () => getActiveHrdArmadaOptions(state.employees, armadaList),
    [state.employees, armadaList]
  );

  // Mini Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(customers[0]?.id || 'CUST-01');
  const [customCustomerName, setCustomCustomerName] = useState<string>(customers[0]?.name || '');
  const [customerAddress, setCustomerAddress] = useState<string>(customers[0]?.address || 'Jl. KH Agus Salim No. 12, Bekasi');
  const [customerPhone, setCustomerPhone] = useState<string>(customers[0]?.phone || '081298765432');
  const [paymentMode, setPaymentMode] = useState<'Tunai' | 'Tempo / Hutang' | 'Transfer'>('Tempo / Hutang');
  const [gallonScheme, setGallonScheme] = useState<GallonOwnershipScheme>('Tukar Wadah / Kemasan Kosong');
  const [selectedArmadaId, setSelectedArmadaId] = useState<string>(
    activeDriverOptions[0]?.armadaId || activeDriverOptions[0]?.id || 'ARM-01'
  );
  const [orderNotes, setOrderNotes] = useState<string>('');

  // Search & Filter Katalog
  const [productSearch, setProductSearch] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');

  // Shopping Cart State
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    // Default 1 item di keranjang agar langsung kelihatan interaktif
    const initialProd = allProducts[0];
    return initialProd ? [{ product: initialProd, qty: 10 }] : [];
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Sync selected customer details
  const handleSelectCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (custId === 'CUSTOM') {
      setCustomCustomerName('');
      setCustomerAddress('');
      setCustomerPhone('');
      return;
    }
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomCustomerName(found.name);
      setCustomerAddress(found.address);
      setCustomerPhone(found.phone);
    }
  };

  // Filtered Products Catalog
  const filteredProducts = useMemo(() => {
    return allProducts.filter((p) => {
      const matchSearch =
        p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase())) ||
        (p.barcode && p.barcode.toLowerCase().includes(productSearch.toLowerCase()));
      const matchCat =
        selectedCategory === 'Semua' ||
        p.category === selectedCategory ||
        p.parentCategory === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [allProducts, productSearch, selectedCategory]);

  // Helper hitung Siap Jual dari Master Products
  const getProductStockSummary = (product: ProductMasterItem) => {
    const physical = product.stock !== undefined ? product.stock : (product.stock_warehouse || 0);
    const allocated = product.allocatedStock || 0;
    const available =
      product.availableStock !== undefined
        ? product.availableStock
        : Math.max(0, physical - allocated);
    return { physical, allocated, available };
  };

  // Cart Handlers
  const handleAddToCart = (product: ProductMasterItem) => {
    const { available } = getProductStockSummary(product);
    if (available <= 0) {
      showNotification(`⚠️ Stok Siap Jual untuk ${product.name} sedang habis (0 tersisa / seluruhnya Allocated)!`);
    }
    setCartItems((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        const nextQty = existing.qty + 1;
        if (nextQty > available) {
          showNotification(`⚠️ Qty ${product.name} (${nextQty}) melebihi stok Siap Jual (${available})!`);
        }
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, qty: nextQty } : item
        );
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.product.id === productId) {
            const newQty = item.qty + delta;
            if (newQty <= 0) return null;
            const liveProd = allProducts.find((p) => p.id === productId) || item.product;
            const { available } = getProductStockSummary(liveProd);
            if (delta > 0 && newQty > available) {
              showNotification(`⚠️ Qty ${liveProd.name} (${newQty}) melebihi stok Siap Jual (${available})!`);
            }
            return { ...item, qty: newQty };
          }
          return item;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  // Cart Totals
  const cartTotals = useMemo(() => {
    let totalItems = 0;
    let totalGallons = 0;
    let totalKoli = 0;
    let grandTotalAmount = 0;

    cartItems.forEach((item) => {
      totalItems += item.qty;
      const isGalon =
        (item.product.name || '').toLowerCase().includes('galon') ||
        item.product.mainUnit === 'Tabung' ||
        item.product.category === 'Galon 19L';

      if (isGalon) {
        totalGallons += item.qty;
      } else {
        totalKoli += item.qty;
      }

      const price =
        item.product.b2bPrice ||
        item.product.priceToko ||
        item.product.pricePangkalan ||
        item.product.priceRetail ||
        19000;
      grandTotalAmount += price * item.qty;
    });

    return { totalItems, totalGallons, totalKoli, grandTotalAmount };
  }, [cartItems]);

  // Create Order Submission & Update Status Directly: PO Toko Terverifikasi
  const handleSubmitNewOrder = (targetAction: 'kirim-armada' | 'teruskan-kasir') => {
    if (cartItems.length === 0) {
      showNotification('⚠️ Keranjang belanja order masih kosong!');
      return;
    }

    const selectedOpt =
      activeDriverOptions.find((a) => a.id === selectedArmadaId || a.armadaId === selectedArmadaId) ||
      activeDriverOptions[0];
    const assignedDriverName = selectedOpt ? selectedOpt.driverName : 'Pak Bambang Sukoco';
    const customerDisplayName =
      selectedCustomerId === 'CUSTOM'
        ? customCustomerName || 'Mitra Toko Baru'
        : customers.find((c) => c.id === selectedCustomerId)?.name || 'Toko Mitra Grosir';

    const orderId = `ORD-${Date.now().toString().slice(-5)}`;
    const itemsDescription = cartItems
      .map((it) => `${it.qty} ${it.product.mainUnit || it.product.unit || 'Dus'} ${it.product.name}`)
      .join(', ');

    const orderItemsStructured = cartItems.map((it) => {
      const price =
        it.product.b2bPrice ||
        it.product.priceToko ||
        it.product.pricePangkalan ||
        it.product.priceRetail ||
        19000;
      return {
        productId: it.product.id,
        productName: it.product.name,
        qty: it.qty,
        unit: it.product.mainUnit || it.product.unit || 'Dus',
        price,
        subtotal: price * it.qty,
      };
    });

    // Kontrol Barang Keluar: Status Awal = 'PO Toko Terverifikasi'
    // Stok fisik belum dipotong (status SKU masuk Allocated/Ter-booking), antrean muat ke Gudang & Kasir
    const deliveryStatus: OrderItem['deliveryStatus'] = 'PO Toko Terverifikasi';

    const newOrder: OrderItem = {
      id: orderId,
      customerName: customerDisplayName,
      customerType: 'Toko Kelontong',
      residentialDetail: customerAddress,
      deliveryAddress: customerAddress,
      gallonScheme,
      phone: customerPhone,
      items: itemsDescription,
      orderItems: orderItemsStructured,
      totalGalon: cartTotals.totalGallons,
      totalKoli: cartTotals.totalKoli,
      totalAmount: cartTotals.grandTotalAmount,
      paymentStatus: paymentMode === 'Tunai' ? 'Lunas' : 'Tempo / Hutang',
      paymentMethod: paymentMode,
      deliveryStatus,
      status: deliveryStatus,
      driver: assignedDriverName,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      orderNotes: orderNotes ? `[PO Toko Terverifikasi] ${orderNotes}` : '[PO Toko Terverifikasi]',
    };

    if (onAddOrder) {
      onAddOrder(newOrder, false);
    } else {
      dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrder });
    }

    if (targetAction === 'teruskan-kasir' && onTransferToKasir) {
      onTransferToKasir(newOrder);
    }

    showNotification(
      `✓ PO Toko ${orderId} (${customerDisplayName}) diterbitkan [PO Toko Terverifikasi]! Allocated Master Produk bertambah & Siap Jual berkurang real-time; otomatis masuk antrean Kepala Gudang & Kasir.`
    );

    // Reset keranjang
    setCartItems([]);
    setOrderNotes('');
  };

  // =========================================================================
  // STATE: SPLIT KANAN - STATUS PENGIRIMAN & ARMADA MULTI-DROP
  // =========================================================================
  const [selectedRouteStatus, setSelectedRouteStatus] = useState<'Semua' | 'PO Toko Terverifikasi' | 'Dalam Pengiriman' | 'Terkirim' | 'Diproses'>('Semua');

  // Filtered Delivery Orders
  const deliveryOrders = useMemo(() => {
    return orders.filter((o) => {
      if (selectedRouteStatus === 'Semua') return true;
      if (selectedRouteStatus === 'PO Toko Terverifikasi') {
        return o.deliveryStatus === 'PO Toko Terverifikasi' || o.status === 'PO Toko Terverifikasi';
      }
      if (selectedRouteStatus === 'Dalam Pengiriman') {
        return o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR';
      }
      if (selectedRouteStatus === 'Terkirim') {
        return o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI';
      }
      if (selectedRouteStatus === 'Diproses') {
        return o.deliveryStatus === 'Diproses' || o.deliveryStatus === 'MENUNGGU_DRIVER';
      }
      return true;
    });
  }, [orders, selectedRouteStatus]);

  // Delivery Metrics
  const deliveryStats = useMemo(() => {
    const total = orders.length;
    const delivered = orders.filter(
      (o) => o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI'
    ).length;
    const inRoute = orders.filter(
      (o) => o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR'
    ).length;
    const pending = total - delivered - inRoute;
    const rate = total > 0 ? Math.round((delivered / total) * 100) : 100;
    return { total, delivered, inRoute, pending, rate };
  }, [orders]);

  const handleMarkDelivered = (orderId: string) => {
    if (onUpdateDeliveryStatus) {
      onUpdateDeliveryStatus(orderId, 'Terkirim');
    } else {
      dispatch({ type: 'UPDATE_DELIVERY_STATUS', payload: { orderId, status: 'Terkirim' } });
    }
    showNotification(`✓ Pesanan ${orderId} ditandai: Selesai Terkirim!`);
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

      {/* TOPBAR: KEPALA TOKO UNIFIED COMMAND BAR */}
      <div className="shrink-0 rounded-2xl bg-slate-900/90 border border-slate-700/80 p-2.5 sm:p-3 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 shadow-[0_0_20px_rgba(15,23,42,0.8)]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-emerald-400 text-slate-950 flex items-center justify-center font-black shadow-[0_0_15px_rgba(6,182,212,0.4)]">
            <Store className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-white tracking-wide">
                Kepala Toko - Pusat Operasional &amp; Distribusi
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                Dual-Panel Split Hub
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Integrasi sinkron: Pemesanan Grosir &amp; Katalog B2B (Kiri) bersandingan dengan Live Tracking Rute Multi-Drop (Kanan).
            </p>
          </div>
        </div>

        {/* Global Action Shortcuts */}
        <div className="flex items-center gap-2">
          {onOpenOrderModal && (
            <button
              onClick={() => onOpenOrderModal('B2B')}
              className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/50 text-xs font-bold transition flex items-center gap-1.5 shadow-[0_0_10px_rgba(6,182,212,0.25)]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Form Modal Lengkap</span>
            </button>
          )}
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('dashboard')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition flex items-center gap-1"
            >
              <span>Dashboard</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MAIN DUAL-PANEL SPLIT CONTAINER (1/2 KIRI & 1/2 KANAN) */}
      {/* ===================================================================== */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-0 rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950/70 shadow-2xl">
        {/* =================================================================== */}
        {/* SPLIT KIRI: [🛍️ ORDER TOKO GROSIR & KATALOG] */}
        {/* =================================================================== */}
        <div className="w-full lg:w-1/2 flex flex-col h-full overflow-hidden bg-slate-900/60 backdrop-blur-xl">
          {/* Header Split Kiri */}
          <div className="p-3 sm:px-4 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                  Order Toko Grosir &amp; Katalog
                </h2>
                <p className="text-[10px] text-slate-400">Mini Form Pesanan &amp; Katalog SKU B2B</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-bold">
                {cartItems.length} SKU di Keranjang
              </span>
              {cartItems.length > 0 && (
                <button
                  onClick={handleClearCart}
                  title="Kosongkan keranjang"
                  className="p-1 rounded text-slate-400 hover:text-rose-400 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Body Split Kiri dengan Scrollbar Internal Mandiri */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5 custom-scrollbar">
            {/* MINI FORM INPUT PESANAN GROSIR */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-3 shadow-md space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="text-[10.5px] font-mono font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  Mini Form Input Pesanan Toko
                </span>
                <span className="text-[9.5px] text-slate-400 font-mono">B2B Auto-Dispatch</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {/* Pilih Mitra Toko */}
                <div>
                  <label className="block text-[10px] font-medium text-slate-300 mb-1">
                    Mitra Toko Pemesan:
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => handleSelectCustomer(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type || 'Toko'})
                      </option>
                    ))}
                    <option value="CUSTOM">+ Toko Baru / Input Bebas</option>
                  </select>
                </div>

                {/* Pilih Armada / Supir */}
                <div>
                  <label className="block text-[10px] font-medium text-slate-300 mb-1">
                    Armada / Supir Penugasan:
                  </label>
                  <select
                    value={selectedArmadaId}
                    onChange={(e) => setSelectedArmadaId(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    {activeDriverOptions.length === 0 ? (
                      <option value="">Tidak ada supir aktif Hadir di HRD</option>
                    ) : (
                      activeDriverOptions.map((opt) => (
                        <option key={opt.id} value={opt.armadaId || opt.id}>
                          {opt.label} [Hadir]
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Skema Kemasan / Distribusi */}
                <div>
                  <label className="block text-[10px] font-medium text-slate-300 mb-1">
                    Skema Kemasan / Distribusi:
                  </label>
                  <select
                    value={gallonScheme}
                    onChange={(e) => setGallonScheme(e.target.value as GallonOwnershipScheme)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="Jual Lepas / Beli Putus">Jual Lepas / Beli Putus</option>
                    <option value="Tukar Wadah / Kemasan Kosong">Tukar Wadah / Kemasan Kosong</option>
                    <option value="Pinjam Palet / Krat Logistik (Deposit)">Pinjam Palet / Krat Logistik (Deposit)</option>
                  </select>
                </div>

                {/* Cara Pembayaran */}
                <div>
                  <label className="block text-[10px] font-medium text-slate-300 mb-1">
                    Ketentuan Pembayaran:
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="Tempo / Hutang">Tempo / Bon Toko 7 Hari</option>
                    <option value="Tunai">Tunai COD (Titip Supir)</option>
                    <option value="Transfer">Transfer Bank / QRIS Hub</option>
                  </select>
                </div>
              </div>

              {/* Alamat & Telepon ringkas */}
              <div className="flex items-center gap-2 text-[10px] text-slate-400 pt-1">
                <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="truncate">{customerAddress || 'Alamat toko terdaftar'}</span>
                <span className="text-slate-600">•</span>
                <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="font-mono">{customerPhone || '-'}</span>
              </div>
            </div>

            {/* PENCARIAN & FILTER KATALOG PRODUK */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Cari SKU, Barcode, atau nama barang..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  {productSearch && (
                    <button
                      onClick={() => setProductSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 hover:text-white"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              {/* Kategori Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[10px] no-scrollbar">
                {['Semua', ...DEFAULT_PRODUCT_CATEGORIES].map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg shrink-0 font-medium transition ${
                        selectedCategory === cat
                          ? 'bg-cyan-500 text-slate-950 font-bold shadow-[0_0_10px_rgba(6,182,212,0.5)]'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* DAFTAR PRODUK (COMPACT MODERN CARDS) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredProducts.slice(0, 6).map((product) => {
                const { physical: physicalStock, allocated, available: availableStock } =
                  getProductStockSummary(product);
                const price =
                  product.b2bPrice ||
                  product.priceToko ||
                  product.pricePangkalan ||
                  product.priceRetail ||
                  19000;
                const inCart = cartItems.find((it) => it.product.id === product.id);
                const exceedsAvailable = Boolean(inCart && inCart.qty > availableStock);

                return (
                  <div
                    key={product.id}
                    className={`p-2.5 rounded-xl bg-slate-900/80 border transition-all flex flex-col justify-between shadow-sm group ${
                      exceedsAvailable
                        ? 'border-amber-500/80 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                        : 'border-slate-700/70 hover:border-cyan-500/50'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1.5 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                            SKU: {product.sku || product.id}
                          </span>
                          {product.barcode && (
                            <span className="text-[9px] font-mono text-slate-300 bg-slate-800/80 px-1.5 py-0.2 rounded border border-slate-700">
                              ║ Barcode: {product.barcode}
                            </span>
                          )}
                          <span className="text-[9px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/30">
                            MOQ: {product.moq || 1} {product.mainUnit || 'Dus'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 flex-wrap">
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            Fisik: {physicalStock}
                          </span>
                          {allocated > 0 && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold animate-pulse">
                              Allocated: {allocated}
                            </span>
                          )}
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.2 rounded border font-bold ${
                              availableStock > 10
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            Siap Jual: {availableStock} {product.mainUnit || 'Dus'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <h4 className="text-xs font-bold text-white group-hover:text-cyan-300 transition">
                          {product.name}
                        </h4>
                        <ProductCategoryBadge category={product.category} />
                      </div>

                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                        Kemasan: <b className="text-slate-200">{product.mainUnit || 'Dus'}</b>
                        {product.conversionRatio && product.conversionRatio > 1
                          ? ` (1 ${product.mainUnit} = ${product.conversionRatio} ${product.subUnit || 'Pcs'})`
                          : ''}
                      </p>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between">
                      <div>
                        <span className="text-[9px] text-slate-400 block leading-tight">Harga Grosir B2B:</span>
                        <span className="text-xs font-mono font-black text-amber-300">
                          Rp {price.toLocaleString('id-ID')}
                        </span>
                      </div>

                      {inCart ? (
                        <div className="flex items-center gap-1 bg-slate-800 rounded-lg p-0.5 border border-cyan-500/40">
                          <button
                            onClick={() => handleUpdateQty(product.id, -1)}
                            className="w-5 h-5 rounded flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 text-xs"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-mono font-bold text-cyan-300 px-1.5">
                            {inCart.qty}
                          </span>
                          <button
                            onClick={() => handleUpdateQty(product.id, 1)}
                            className="w-5 h-5 rounded flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 text-xs"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleAddToCart(product)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold transition flex items-center gap-1 shadow-[0_0_8px_rgba(16,185,129,0.2)]"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Pilih</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* KERANJANG ORDER BELANJA (CART SUMMARY & CHECKOUT) */}
            <div className="rounded-xl bg-slate-900/90 border-2 border-cyan-500/40 p-3 shadow-[0_0_15px_rgba(6,182,212,0.15)] space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
                    <ShoppingBag className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-white">Keranjang Order Belanja Toko</h3>
                </div>
                <span className="text-[10px] font-mono text-cyan-300 font-bold">
                  {cartTotals.totalItems} Koli/Item
                </span>
              </div>

              {cartItems.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500">
                  Keranjang order kosong. Klik tombol &quot;Pilih&quot; pada katalog produk di atas.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                  {cartItems.map((item) => {
                    const price =
                      item.product.b2bPrice ||
                      item.product.priceToko ||
                      item.product.pricePangkalan ||
                      19000;
                    const subtotal = price * item.qty;

                    return (
                      <div
                        key={item.product.id}
                        className="flex items-center justify-between p-1.5 rounded-lg bg-slate-800/60 text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-bold text-slate-200 truncate">{item.product.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {item.qty} {item.product.mainUnit || 'Dus'} × Rp {price.toLocaleString('id-ID')}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono font-bold text-amber-300">
                            Rp {subtotal.toLocaleString('id-ID')}
                          </span>
                          <button
                            onClick={() => handleRemoveFromCart(item.product.id)}
                            className="text-slate-500 hover:text-rose-400 p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Total Tagihan & Action Buttons */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Total Nilai Pesanan:</span>
                  <span className="text-base font-black font-mono text-cyan-300 drop-shadow-[0_0_8px_rgba(6,182,212,0.5)]">
                    Rp {cartTotals.grandTotalAmount.toLocaleString('id-ID')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    disabled={cartItems.length === 0}
                    onClick={() => handleSubmitNewOrder('kirim-armada')}
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 hover:from-cyan-400 hover:to-teal-300 disabled:opacity-40 text-slate-950 text-xs font-black transition flex items-center justify-center gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.4)] cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>✓ Terbitkan PO Toko (Armada)</span>
                  </button>

                  <button
                    disabled={cartItems.length === 0}
                    onClick={() => handleSubmitNewOrder('teruskan-kasir')}
                    className="w-full py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 disabled:opacity-40 text-purple-300 border border-purple-500/40 text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-[0_0_12px_rgba(139,92,246,0.25)] cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>✓ Terbitkan PO Toko (Kasir)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* CYBERNETIC VERTICAL DIVIDER TIPIS DI TENGAH */}
        {/* =================================================================== */}
        <div className="w-[1.5px] bg-gradient-to-b from-cyan-500/40 via-slate-700/60 to-purple-500/40 shrink-0 hidden lg:block shadow-[0_0_10px_rgba(6,182,212,0.4)]" />

        {/* =================================================================== */}
        {/* SPLIT KANAN: [🚚 STATUS PENGIRIMAN & ARMADA MULTI-DROP] */}
        {/* =================================================================== */}
        <div className="w-full lg:w-1/2 flex flex-col h-full overflow-hidden bg-slate-900/40 backdrop-blur-xl">
          {/* Header Split Kanan */}
          <div className="p-3 sm:px-4 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 flex items-center justify-center">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                  Status Pengiriman &amp; Armada Multi-Drop
                </h2>
                <p className="text-[10px] text-slate-400">Live Tracking Driver, Drop Point &amp; SLA Rute</p>
              </div>
            </div>

            {/* Live Pulse Indicator */}
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-400 font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>RADAR AKTIF</span>
            </div>
          </div>

          {/* Body Split Kanan dengan Scrollbar Internal Mandiri */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5 custom-scrollbar">
            {/* LOGISTIK RUTE SUMMARY CARD */}
            <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-3 shadow-md space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                <span className="text-[10.5px] font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5" />
                  Ringkasan Rute Logistik Hari Ini
                </span>
                <span className="text-[10px] font-mono text-cyan-300 font-bold">
                  SLA On-Time: {deliveryStats.rate}%
                </span>
              </div>

              {/* 3 Metric Pills */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-lg bg-slate-800/80 border border-slate-700/70">
                  <span className="text-[9px] text-slate-400 block">Total Drop Toko</span>
                  <span className="text-sm font-mono font-black text-white">{deliveryStats.total}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-800/80 border border-slate-700/70">
                  <span className="text-[9px] text-slate-400 block">Dalam Pengiriman</span>
                  <span className="text-sm font-mono font-black text-cyan-400">{deliveryStats.inRoute}</span>
                </div>
                <div className="p-2 rounded-lg bg-slate-800/80 border border-slate-700/70">
                  <span className="text-[9px] text-slate-400 block">Selesai Terkirim</span>
                  <span className="text-sm font-mono font-black text-emerald-400">{deliveryStats.delivered}</span>
                </div>
              </div>

              {/* Progress Bar Logistik Rute */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>Progress Pengantaran Semua Toko:</span>
                  <span className="text-emerald-400 font-bold">{deliveryStats.rate}% Selesai</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden relative">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400 shadow-[0_0_10px_#10b981] transition-all duration-700"
                    style={{ width: `${deliveryStats.rate}%` }}
                  />
                </div>
              </div>
            </div>

            {/* TRACKING JALAN ARMADA MULTI-DROP */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-cyan-400" />
                  Status Armada &amp; Driver Pengirim
                </h3>
                <span className="text-[10px] text-slate-400 font-mono">
                  {armadaList.length} Armada Terdaftar
                </span>
              </div>

              <div className="space-y-2">
                {armadaList.map((armada, idx) => {
                  const isMoving = armada.status === 'Sedang Jalan' || armada.status === 'Dalam Pengantaran';
                  const load = armada.currentLoadKoli || armada.currentLoad || 80;
                  const capacity = armada.capacityKoli || armada.capacityGalon || 100;
                  const utilPct = Math.min(100, Math.round((load / capacity) * 100));

                  return (
                    <div
                      key={armada.id}
                      className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-700/70 hover:border-cyan-500/50 transition-all space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              isMoving ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
                            }`}
                          />
                          <div>
                            <span className="text-xs font-black text-white font-mono">
                              {armada.plateNumber || armada.vehicleType}
                            </span>
                            <p className="text-[10px] text-slate-400">
                              Driver: <b className="text-slate-200">{armada.driverName}</b>
                            </p>
                          </div>
                        </div>

                        <span
                          className={`text-[9.5px] font-mono px-2 py-0.5 rounded-full border font-bold ${
                            isMoving
                              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/40'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {armada.status}
                        </span>
                      </div>

                      {/* Mini Bar Muatan Armada */}
                      <div className="space-y-1 pt-1 border-t border-slate-800">
                        <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-400">
                          <span>
                            Total Muatan (Mix Karton / Bal / Box): <b className="text-cyan-300">{load} Unit</b> / {capacity} Max
                          </span>
                          <span className="text-amber-300 font-bold">{utilPct}% Terisi</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 shadow-[0_0_8px_#f59e0b]"
                            style={{ width: `${utilPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DRAFT PO KANVASER ANTREAN APPROVAL */}
            {orders.filter((o) => o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' || (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser'))).length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-500/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-amber-300 flex items-center gap-1.5 uppercase tracking-wide">
                    <i className="fa-solid fa-clock-rotate-left"></i>
                    Antrean Draft PO Kanvaser ({orders.filter((o) => o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' || (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser'))).length})
                  </h3>
                  <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/30">
                    Perlu Verifikasi Kepala Toko
                  </span>
                </div>

                <div className="space-y-2">
                  {orders
                    .filter((o) => o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' || (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser')))
                    .map((draftOrd) => (
                      <div key={draftOrd.id} className="p-3 rounded-xl bg-slate-900 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-amber-300">#{draftOrd.id}</span>
                            <span className="text-xs font-black text-white">{draftOrd.customerName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">({draftOrd.phone || '0812xxxx'})</span>
                          </div>
                          <p className="text-[11px] text-slate-300 font-mono">{draftOrd.items || `${draftOrd.totalGalon || 10} Galon`}</p>
                          <p className="text-[10px] text-amber-400/90 font-mono">Nilai: Rp {draftOrd.totalAmount.toLocaleString('id-ID')} • {draftOrd.orderNotes || 'Draft PO Lapangan'}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            dispatch({
                              type: 'UPDATE_DELIVERY_STATUS',
                              payload: { orderId: draftOrd.id, status: 'PO Toko Terverifikasi' },
                            });
                            showNotification(`✓ Draft PO Kanvaser #${draftOrd.id} (${draftOrd.customerName}) disetujui & diverifikasi!`);
                          }}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md cursor-pointer transition-all flex items-center gap-1.5 shrink-0"
                        >
                          <i className="fa-solid fa-circle-check"></i>
                          <span>Setujui &amp; Verifikasi PO</span>
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* DAFTAR DROP-POINT & ANTREAN PESANAN TOKO */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                  Daftar Drop-Point Toko (Multi-Drop)
                </h3>

                {/* Filter Tab */}
                <div className="flex items-center gap-1 text-[9.5px] overflow-x-auto">
                  {(['Semua', 'PO Toko Terverifikasi', 'Dalam Pengiriman', 'Terkirim'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setSelectedRouteStatus(tab)}
                      className={`px-2 py-0.5 rounded transition shrink-0 ${
                        selectedRouteStatus === tab
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {deliveryOrders.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-500">
                    Tidak ada pesanan toko dengan status &quot;{selectedRouteStatus}&quot;.
                  </div>
                ) : (
                  deliveryOrders.map((ord, idx) => {
                    const isDelivered = ord.deliveryStatus === 'Terkirim' || ord.deliveryStatus === 'SELESAI';
                    const isInRoute = ord.deliveryStatus === 'Dalam Pengiriman' || ord.deliveryStatus === 'DIANTAR';

                    return (
                      <div
                        key={ord.id}
                        className={`p-3 rounded-xl border transition-all ${
                          isDelivered
                            ? 'bg-slate-900/50 border-emerald-500/30'
                            : isInRoute
                            ? 'bg-slate-900/90 border-cyan-500/50 shadow-[0_0_12px_rgba(6,182,212,0.15)]'
                            : 'bg-slate-900/80 border-slate-700/70'
                        } space-y-2`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span className="w-5 h-5 rounded-full bg-slate-800 text-cyan-300 text-[10px] font-mono font-bold flex items-center justify-center shrink-0 border border-slate-700">
                              #{idx + 1}
                            </span>
                            <div>
                              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                                {ord.customerName}
                              </h4>
                              <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                                <span className="truncate">{ord.residentialDetail || ord.deliveryAddress || 'Area Rayon Distribusi'}</span>
                              </p>
                            </div>
                          </div>

                          <span
                            className={`text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                              isDelivered
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : isInRoute
                                ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 animate-pulse'
                                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            }`}
                          >
                            {ord.deliveryStatus}
                          </span>
                        </div>

                        {/* Items & Amount */}
                        <div className="p-2 rounded-lg bg-slate-800/60 border border-slate-700/50 text-[11px] space-y-1">
                          <div className="flex items-center justify-between text-slate-300">
                            <span>Muatan Drop:</span>
                            <span className="font-mono font-bold text-white truncate max-w-[200px]">
                              {ord.items || `${ord.totalKoli || ord.totalGalon || 0} Koli / Kemasan`}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Nilai Tagihan:</span>
                            <span className="font-mono font-bold text-amber-300">
                              Rp {ord.totalAmount.toLocaleString('id-ID')} ({ord.paymentStatus})
                            </span>
                          </div>
                        </div>

                        {/* Actions: Kirim Armada / Kasir / Mark Done + Contact */}
                        <div className="flex items-center justify-between pt-1 flex-wrap gap-1.5">
                          <span className="text-[10px] text-slate-400 font-mono">
                            Supir: <b className="text-slate-200">{ord.driver}</b>
                          </span>

                          <div className="flex items-center gap-1.5">
                            {ord.phone && (
                              <a
                                href={`https://wa.me/${ord.phone.replace(/[^0-9]/g, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs transition"
                                title="Hubungi Toko via WhatsApp"
                              >
                                <Phone className="w-3 h-3" />
                              </a>
                            )}

                            {!isDelivered && !isInRoute && onUpdateDeliveryStatus && (
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateDeliveryStatus(ord.id, 'Dalam Pengiriman');
                                  showNotification(`✓ Pesanan ${ord.id} di-update: [Dalam Pengiriman] armada!`);
                                }}
                                className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                                title="Kirim Armada Jalan"
                              >
                                <Truck className="w-3 h-3" />
                                <span>Kirim Armada</span>
                              </button>
                            )}

                            {onTransferToKasir && (
                              <button
                                type="button"
                                onClick={() => {
                                  onTransferToKasir(ord);
                                  showNotification(`✓ Pesanan ${ord.id} dimuat ke Kasir POS!`);
                                }}
                                className="px-2 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                                title="Teruskan ke Kasir"
                              >
                                <DollarSign className="w-3 h-3" />
                                <span>Kasir</span>
                              </button>
                            )}

                            {!isDelivered && onUpdateDeliveryStatus && (
                              <button
                                type="button"
                                onClick={() => handleMarkDelivered(ord.id)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-black transition flex items-center gap-1 shadow-[0_0_10px_rgba(16,185,129,0.4)] cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Selesai</span>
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
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { OrderItem, CustomerMasterItem, ProductMasterItem } from '../../types';
import {
  MapPin,
  Phone,
  Camera,
  CheckCircle2,
  Clock,
  Package,
  Truck,
  RotateCw,
  FileText,
  DollarSign,
  ShieldCheck,
  User,
  Store,
  Send,
  Plus,
  Trash2,
  X,
  Check,
  PenTool,
  QrCode,
  Wallet,
  Building2,
  Sparkles,
} from 'lucide-react';

interface KanvaserFieldModuleProps {
  onLockSession?: () => void;
  showToast: (msg: string) => void;
}

export const KanvaserFieldModule: React.FC<KanvaserFieldModuleProps> = ({
  onLockSession,
  showToast,
}) => {
  const { state, dispatch } = useOmniFlow();
  const { deliveryNotes: orders, customers, products } = state;

  const [activeTab, setActiveTab] = useState<'jadwal' | 'input_order'>('jadwal');
  const [selectedOrderForPod, setSelectedOrderForPod] = useState<OrderItem | null>(null);

  // e-POD Form State
  const [emptyGallonsReturned, setEmptyGallonsReturned] = useState<number>(0);
  const [recipientName, setRecipientName] = useState<string>('');
  const [recipientRole, setRecipientRole] = useState<string>('Pemilik Toko');
  const [paymentMode, setPaymentMode] = useState<'Tunai Diterima Kanvaser' | 'Transfer/QRIS' | 'Bayar Tempo'>('Tunai Diterima Kanvaser');
  const [cashAmountReceived, setCashAmountReceived] = useState<number>(0);
  const [photoProofBase64, setPhotoProofBase64] = useState<string>('');
  const [damagedNotes, setDamagedNotes] = useState<string>('');

  // Signature Pad State
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);

  // Tab 2: Direct Canvassing Form State
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerMasterItem | null>(null);
  const [canvassCart, setCanvassCart] = useState<Array<{ product: ProductMasterItem; qty: number; unit: string; price: number }>>([]);
  const [submissionWorkflow, setSubmissionWorkflow] = useState<'direct_po' | 'draft_approval'>('direct_po');
  const [canvassNote, setCanvassNote] = useState<string>('');
  const [canvassSearchQuery, setCanvassSearchQuery] = useState<string>('');
  const [canvassCategoryFilter, setCanvassCategoryFilter] = useState<string>('Semua');

  // Initialize signature pad
  useEffect(() => {
    if (selectedOrderForPod && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        setHasSignature(false);
      }
      setEmptyGallonsReturned(selectedOrderForPod.totalGalon || 5);
      setRecipientName(selectedOrderForPod.customerName || '');
      setCashAmountReceived(selectedOrderForPod.orderItems?.reduce((sum, i) => sum + i.subtotal, 0) || 250000);
      setPhotoProofBase64('');
      setDamagedNotes('');
    }
  }, [selectedOrderForPod]);

  // Signature drawing handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
    setHasSignature(true);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setHasSignature(false);
    }
  };

  const handlePhotoCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoProofBase64(reader.result as string);
        showToast('📸 Foto bukti serah terima berhasil di-capture!');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSavePod = () => {
    if (!selectedOrderForPod) return;
    const canvas = canvasRef.current;
    const signatureDataUrl = canvas && hasSignature ? canvas.toDataURL() : '';

    const orderTotal = selectedOrderForPod.orderItems?.reduce((s, i) => s + i.subtotal, 0) || 250000;
    const mappedPaymentMode: 'tunai' | 'transfer' | 'tempo' =
      paymentMode === 'Tunai Diterima Kanvaser' ? 'tunai' : paymentMode === 'Transfer/QRIS' ? 'transfer' : 'tempo';

    dispatch({
      type: 'COMPLETE_DRIVER_DELIVERY',
      payload: {
        orderId: selectedOrderForPod.id,
        podData: {
          emptyGallonsReturned,
          recipientName: recipientName || selectedOrderForPod.customerName,
          recipientRole,
          recipientSignature: signatureDataUrl,
          photoProof: photoProofBase64 || 'https://images.unsplash.com/photo-1584467735811-64860d5b5368?auto=format&fit=crop&w=600&q=80',
          paymentMode: mappedPaymentMode,
          cashAmount: mappedPaymentMode === 'tunai' ? cashAmountReceived : 0,
          bankTransferRef: mappedPaymentMode === 'transfer' ? `TRF-CANV-${Date.now().toString().slice(-4)}` : undefined,
          damagedNotes,
          physicalChecklistConfirmed: true,
        },
      },
    });

    if (paymentMode === 'Bayar Tempo') {
      dispatch({
        type: 'ADD_PIUTANG',
        payload: {
          id: `AR-CANV-${Date.now().toString().slice(-4)}`,
          customerName: selectedOrderForPod.customerName,
          address: selectedOrderForPod.customerName,
          phone: selectedOrderForPod.phone || '081200000000',
          amount: orderTotal,
          dueDate: new Date(Date.now() + 7 * 86400000).toLocaleDateString('id-ID'),
          status: 'BELUM LUNAS',
          gallonsLoaned: selectedOrderForPod.totalGalon || 5,
        },
      });
    }

    showToast(`✅ e-POD & Setoran untuk ${selectedOrderForPod.customerName} berhasil dikonfirmasi & disinkronkan!`);
    setSelectedOrderForPod(null);
  };

  const handleAddCanvassProduct = (product: ProductMasterItem) => {
    const existing = canvassCart.find((item) => item.product.id === product.id);
    const unitToUse = product.packaging || product.unit || 'Tabung';
    const priceToUse = product.pricePangkalan || 20000;
    if (existing) {
      setCanvassCart(
        canvassCart.map((item) =>
          item.product.id === product.id ? { ...item, qty: item.qty + 1 } : item
        )
      );
    } else {
      setCanvassCart([...canvassCart, { product, qty: 1, unit: unitToUse, price: priceToUse }]);
    }
    showToast(`+1 ${product.name} ditambahkan ke keranjang kanvasing`);
  };

  const handleUpdateCanvassQty = (productId: string, delta: number) => {
    setCanvassCart(
      canvassCart
        .map((item) => {
          if (item.product.id === productId) {
            const nextQty = item.qty + delta;
            return nextQty > 0 ? { ...item, qty: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean) as typeof canvassCart
    );
  };

  const handleRemoveCanvassItem = (productId: string) => {
    setCanvassCart(canvassCart.filter((item) => item.product.id !== productId));
  };

  const handleSubmitCanvassOrder = () => {
    if (!selectedCustomer) {
      showToast('⚠️ Silakan pilih toko pelanggan tujuan terlebih dahulu!');
      return;
    }
    if (canvassCart.length === 0) {
      showToast('⚠️ Keranjang order masih kosong. Tambahkan minimal 1 produk!');
      return;
    }

    const totalGalons = canvassCart.reduce((sum, i) => sum + i.qty, 0);
    const totalAmount = canvassCart.reduce((sum, i) => sum + i.qty * i.price, 0);
    const orderId = `ORD-CANV-${Date.now().toString().slice(-4)}`;

    const isDirect = submissionWorkflow === 'direct_po';

    const newOrderItem: OrderItem = {
      id: orderId,
      customerName: selectedCustomer.name,
      customerType: selectedCustomer.b2bCategory || 'Agen / Pangkalan',
      gallonScheme: 'Tukar Galon',
      phone: selectedCustomer.phone,
      items: canvassCart.map((i) => `${i.qty} ${i.unit} ${i.product.name}`).join(', '),
      orderItems: canvassCart.map((i) => ({
        productId: i.product.id,
        productName: i.product.name,
        qty: i.qty,
        unit: i.unit,
        price: i.price,
        subtotal: i.qty * i.price,
      })),
      totalGalon: totalGalons,
      totalKoli: totalGalons,
      totalAmount,
      paymentStatus: isDirect ? 'Lunas' : 'Tempo / Hutang',
      deliveryStatus: isDirect ? 'PO Toko Terverifikasi' : 'MENUNGGU_APPROVAL_ADMIN',
      status: isDirect ? 'PO Toko Terverifikasi' : 'MENUNGGU_APPROVAL_ADMIN',
      allocatedQtyApplied: isDirect,
      driver: 'Kanvaser Mandiri Lapangan',
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
      orderNotes: isDirect ? '[PO Toko Terverifikasi] Input Langsung Lapangan Kanvaser' : canvassNote || 'Draft PO Kanvaser - Menunggu Otorisasi Kepala Toko',
    };

    dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrderItem });

    showToast(
      isDirect
        ? `🚀 PO Toko Terverifikasi #${orderId} (${selectedCustomer.name}) berhasil diterbitkan! Stok 'Allocated' terkunci secara real-time.`
        : `⏳ Draft PO #${orderId} (${selectedCustomer.name}) diajukan ke antrean Kepala Toko untuk verifikasi limit.`
    );

    setSelectedCustomer(null);
    setCanvassCart([]);
    setCanvassNote('');
    setActiveTab('jadwal');
  };

  const todayOrders = orders.filter(
    (o) => o.deliveryStatus !== 'SELESAI' && o.deliveryStatus !== 'Terkirim'
  );

  return (
    <div className="h-full flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-none relative font-sans">
      {/* Top Mobile Bar Header */}
      <div className="p-3 px-4 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between shrink-0 shadow-md">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/40 flex items-center justify-center shadow-[0_0_12px_rgba(14,165,233,0.3)]">
            <i className="fa-solid fa-person-walking-luggage text-sm"></i>
          </div>
          <div>
            <h2 className="text-sm font-black text-white tracking-wide">Kanvaser Mobile Pro</h2>
            <p className="text-[10px] text-sky-400 font-medium">Thumb-Zone Ergonomic Field Ops</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40">
            PIN: 6666 🔓
          </span>
          {onLockSession && (
            <button
              type="button"
              onClick={onLockSession}
              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 text-xs cursor-pointer transition-all"
              title="Kunci Sesi Kanvaser"
            >
              <i className="fa-solid fa-lock"></i>
            </button>
          )}
        </div>
      </div>

      {/* Thumb-Zone Tab Switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-900/80 border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('jadwal')}
          className={`py-2 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
            activeTab === 'jadwal'
              ? 'bg-sky-600 text-white shadow-[0_0_15px_rgba(14,165,233,0.4)] border border-sky-400'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
          }`}
        >
          <i className="fa-solid fa-calendar-day text-xs"></i>
          <span>1. Jadwal &amp; e-POD ({todayOrders.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('input_order')}
          className={`py-2 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
            activeTab === 'input_order'
              ? 'bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.4)] border border-emerald-400'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
          }`}
        >
          <i className="fa-solid fa-cart-plus text-xs"></i>
          <span>2. + Order Barang</span>
        </button>
      </div>

      {/* Main Content Scroll Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 pb-24">
        {activeTab === 'jadwal' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-400">Daftar Kunjungan &amp; Pengantaran Hari Ini</span>
              <span className="text-[10px] font-mono text-sky-400 font-bold">{todayOrders.length} Toko Antrean</span>
            </div>

            {todayOrders.length === 0 ? (
              <div className="p-8 text-center glass-panel rounded-2xl border border-slate-800 space-y-2">
                <i className="fa-solid fa-circle-check text-3xl text-emerald-400"></i>
                <div className="text-sm font-bold text-white">Semua Tugas Hari Ini Selesai!</div>
                <p className="text-xs text-slate-400">Tidak ada antrean pengantaran tertunda di rute kanvasing.</p>
              </div>
            ) : (
              todayOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-sky-500/50 transition-all space-y-2.5 shadow-md border-l-[3px] border-l-sky-500"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-xs font-mono font-bold text-sky-400">{ord.id}</div>
                      <h3 className="text-sm font-black text-white flex items-center gap-1.5 mt-0.5">
                        <i className="fa-solid fa-store text-amber-400 text-xs"></i>
                        <span>{ord.customerName}</span>
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        📞 {ord.phone} • {ord.items}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      {ord.deliveryStatus || 'Pending'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                    <div className="text-[11px] text-slate-300">
                      Jumlah: <strong className="text-white font-mono">{ord.totalGalon || ord.totalKoli || 5} Unit</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOrderForPod(ord)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 text-white font-black text-xs shadow-md cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all"
                    >
                      <i className="fa-solid fa-clipboard-check"></i>
                      <span>[Konfirmasi e-POD]</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'input_order' && (
          <div className="space-y-2.5 pb-20">
            {/* 1. Customer Selector Card */}
            <div className="p-2.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1.5">
              <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                <i className="fa-solid fa-user-tag text-sky-400 text-xs"></i>
                <span>Pilih Toko / Pelanggan Canvassing:</span>
              </label>
              <select
                value={selectedCustomer ? selectedCustomer.id : ''}
                onChange={(e) => {
                  const found = customers.find((c) => c.id === e.target.value);
                  setSelectedCustomer(found || null);
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white font-medium focus:outline-none focus:border-sky-500"
              >
                <option value="">-- Pilih Toko Mitra / Pelanggan --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type} - {c.phone})
                  </option>
                ))}
              </select>
              {selectedCustomer && (
                <div className="text-[10px] text-sky-400 font-medium">
                  Alamat: {selectedCustomer.address} • Plafon: Rp {(selectedCustomer.creditLimit || 5000000).toLocaleString('id-ID')}
                </div>
              )}
            </div>

            {/* 2. Search-First Compact Catalog */}
            <div className="p-2.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300">Katalog Produk &amp; Stok Siap Jual</span>
                <span className="text-[10px] font-mono text-emerald-400">
                  {products.filter((prod) => {
                    const matchesSearch =
                      prod.name.toLowerCase().includes(canvassSearchQuery.toLowerCase()) ||
                      (prod.sku && prod.sku.toLowerCase().includes(canvassSearchQuery.toLowerCase()));
                    if (canvassCategoryFilter === 'Semua') return matchesSearch;
                    return matchesSearch && prod.name.toLowerCase().includes(canvassCategoryFilter.toLowerCase());
                  }).length} SKU
                </span>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <i className="fa-solid fa-search absolute left-3 top-2.5 text-xs text-slate-500"></i>
                <input
                  type="text"
                  placeholder="Cari nama produk atau SKU..."
                  value={canvassSearchQuery}
                  onChange={(e) => setCanvassSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-sky-500 font-mono"
                />
              </div>

              {/* Horizontal Category Filter */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[10px]">
                {['Semua', 'Galon', 'Botol', 'Cup', 'Aksesoris'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCanvassCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition shrink-0 cursor-pointer ${
                      canvassCategoryFilter === cat
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Compact Rows Catalog Container (max-h-56) */}
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {products
                  .filter((prod) => {
                    const matchesSearch =
                      prod.name.toLowerCase().includes(canvassSearchQuery.toLowerCase()) ||
                      (prod.sku && prod.sku.toLowerCase().includes(canvassSearchQuery.toLowerCase()));
                    if (canvassCategoryFilter === 'Semua') return matchesSearch;
                    return matchesSearch && prod.name.toLowerCase().includes(canvassCategoryFilter.toLowerCase());
                  })
                  .length === 0 ? (
                  <div className="text-center py-6 text-slate-500 text-xs">Produk tidak ditemukan.</div>
                ) : (
                  products
                    .filter((prod) => {
                      const matchesSearch =
                        prod.name.toLowerCase().includes(canvassSearchQuery.toLowerCase()) ||
                        (prod.sku && prod.sku.toLowerCase().includes(canvassSearchQuery.toLowerCase()));
                      if (canvassCategoryFilter === 'Semua') return matchesSearch;
                      return matchesSearch && prod.name.toLowerCase().includes(canvassCategoryFilter.toLowerCase());
                    })
                    .map((prod) => {
                      const cartItem = canvassCart.find((i) => i.product.id === prod.id);
                      const stockVal = prod.availableStock ?? prod.stock ?? 100;
                      const priceVal = prod.pricePangkalan || 20000;

                      return (
                        <div
                          key={prod.id}
                          className="flex items-center justify-between p-2 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-500/50 transition-all text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="font-bold text-white truncate">{prod.name}</div>
                            <div className="flex items-center gap-2 text-[10px] mt-0.5">
                              <span className="text-emerald-400 font-mono">Siap Jual: {stockVal}</span>
                              <span className="text-sky-300 font-mono">Rp {priceVal.toLocaleString('id-ID')}</span>
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center">
                            {cartItem ? (
                              <div className="inline-flex items-center bg-slate-800 rounded-lg border border-slate-700">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateCanvassQty(prod.id, -1)}
                                  className="w-6 h-6 text-white font-bold text-xs flex items-center justify-center hover:bg-slate-700"
                                >
                                  -
                                </button>
                                <span className="w-6 text-center font-mono font-bold text-xs text-sky-300">{cartItem.qty}</span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateCanvassQty(prod.id, 1)}
                                  className="w-6 h-6 text-white font-bold text-xs flex items-center justify-center hover:bg-slate-700"
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAddCanvassProduct(prod)}
                                className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-[11px] shadow-sm flex items-center gap-1 cursor-pointer"
                              >
                                <i className="fa-solid fa-plus text-[10px]"></i>
                               <span>Tambah</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </div>

            {/* 3. Sticky / Zero-Scroll Bottom Cart & Actions */}
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">Keranjang ({canvassCart.length} Item)</span>
                <span className="text-xs font-mono font-bold text-amber-300">
                  Total: Rp {canvassCart.reduce((s, i) => s + i.qty * i.price, 0).toLocaleString('id-ID')}
                </span>
              </div>

              {canvassCart.length > 0 && (
                <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                  {canvassCart.map((item) => (
                    <div key={item.product.id} className="flex items-center justify-between p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px]">
                      <div className="truncate pr-2">
                        <span className="font-bold text-white">{item.product.name}</span>
                        <span className="text-slate-400 font-mono ml-2">({item.qty}x Rp {item.price.toLocaleString('id-ID')})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCanvassItem(item.product.id)}
                        className="text-rose-400 hover:text-rose-300 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Workflow Path Selection */}
              <div className="space-y-1.5">
                <span className="text-[10.5px] font-bold text-slate-300 block">Jalur Proses Order:</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSubmissionWorkflow('direct_po')}
                    className={`p-2 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      submissionWorkflow === 'direct_po'
                        ? 'bg-cyan-600/20 border-cyan-400 text-cyan-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">🚀 Direct PO Terverifikasi</div>
                    <div className="text-[9px] text-slate-400">Kunci stok 'Allocated'</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmissionWorkflow('draft_approval')}
                    className={`p-2 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      submissionWorkflow === 'draft_approval'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="font-extrabold text-[11px]">⏳ Draft PO (Approval)</div>
                    <div className="text-[9px] text-slate-400">Kirim ke Kepala Toko</div>
                  </button>
                </div>
              </div>

              <input
                type="text"
                placeholder="Catatan order (opsional)..."
                value={canvassNote}
                onChange={(e) => setCanvassNote(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2 text-xs text-white focus:outline-none focus:border-sky-500"
              />

              <button
                type="button"
                onClick={handleSubmitCanvassOrder}
                disabled={!selectedCustomer || canvassCart.length === 0}
                className={`w-full py-2.5 rounded-xl font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2 ${
                  !selectedCustomer || canvassCart.length === 0
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white cursor-pointer active:scale-95'
                }`}
              >
                <i className="fa-solid fa-paper-plane"></i>
                <span>Terbitkan Order ({canvassCart.reduce((s, i) => s + i.qty, 0)} Item)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* e-POD Modal / Field Validation Drawer */}
      {selectedOrderForPod && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="w-full sm:max-w-lg max-h-[90vh] bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-2xl p-4 overflow-y-auto space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-1.5">
                  <i className="fa-solid fa-shield-check text-sky-400"></i>
                  <span>Validasi e-POD #{selectedOrderForPod.id}</span>
                </h3>
                <p className="text-[10px] text-slate-400">{selectedOrderForPod.customerName}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderForPod(null)}
                className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>

            {/* 1. Empty Gallons Returned */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300">Galon Kosong / Wadah Diterima Kembali:</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmptyGallonsReturned(Math.max(0, emptyGallonsReturned - 1))}
                  className="w-8 h-8 rounded-xl bg-slate-800 text-white font-bold text-sm flex items-center justify-center"
                >
                  -
                </button>
                <input
                  type="number"
                  value={emptyGallonsReturned}
                  onChange={(e) => setEmptyGallonsReturned(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-20 text-center bg-slate-950 border border-slate-700 rounded-xl py-1 text-xs font-mono font-bold text-sky-300"
                />
                <button
                  type="button"
                  onClick={() => setEmptyGallonsReturned(emptyGallonsReturned + 1)}
                  className="w-8 h-8 rounded-xl bg-sky-600 text-white font-bold text-sm flex items-center justify-center"
                >
                  +
                </button>
                <span className="text-xs text-slate-400 ml-1">Tabung</span>
              </div>
            </div>

            {/* 2. Receiver Name & Role */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">Nama Penerima:</label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Nama penerima di toko..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300">Jabatan / Peran:</label>
                <select
                  value={recipientRole}
                  onChange={(e) => setRecipientRole(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="Pemilik Toko">Pemilik Toko</option>
                  <option value="Penjaga Toko / Karyawan">Penjaga Toko / Karyawan</option>
                  <option value="Penanggung Jawab Gudang">Penanggung Jawab Gudang</option>
                </select>
              </div>
            </div>

            {/* 3. Photo Capture / Upload */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                <span>Foto Bukti Fisik Serah Terima Toko:</span>
              </label>
              <div className="flex items-center gap-2">
                <label className="flex-1 py-2 px-3 rounded-xl bg-slate-950 border border-dashed border-slate-700 hover:border-sky-500 text-center text-xs text-slate-400 cursor-pointer transition-all">
                  <input type="file" accept="image/*" onChange={handlePhotoCapture} className="hidden" />
                  <span>{photoProofBase64 ? '✓ Foto Terlampir (Klik Ganti)' : '📷 Ambil / Upload Foto Toko'}</span>
                </label>
                {photoProofBase64 && (
                  <img src={photoProofBase64} alt="Proof" className="w-12 h-12 rounded-lg object-cover border border-sky-500" />
                )}
              </div>
            </div>

            {/* 4. Digital Signature Pad */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-sky-400" />
                  <span>Tanda Tangan Digital Penerima:</span>
                </label>
                <button
                  type="button"
                  onClick={clearSignature}
                  className="text-[10px] text-rose-400 hover:underline font-bold"
                >
                  Reset TTD
                </button>
              </div>
              <div className="border-2 border-slate-700 rounded-xl bg-white overflow-hidden touch-none">
                <canvas
                  ref={canvasRef}
                  width={380}
                  height={130}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  className="w-full h-[120px] cursor-crosshair"
                />
              </div>
            </div>

            {/* 5. Payment Confirmation */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800">
              <label className="text-[11px] font-bold text-slate-300">Konfirmasi Pembayaran di Tempat:</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Tunai Diterima Kanvaser', 'Transfer/QRIS', 'Bayar Tempo'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={`py-1.5 px-2 rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer text-center ${
                      paymentMode === mode
                        ? 'bg-sky-600 text-white border-sky-400 shadow-sm'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {paymentMode === 'Tunai Diterima Kanvaser' && (
                <div className="flex items-center justify-between bg-slate-950 p-2 rounded-xl border border-slate-800 text-xs mt-1">
                  <span className="font-bold text-slate-400">Nominal Tunai Diterima:</span>
                  <input
                    type="number"
                    value={cashAmountReceived}
                    onChange={(e) => setCashAmountReceived(Number(e.target.value) || 0)}
                    className="w-32 text-right font-mono font-black text-emerald-400 bg-transparent focus:outline-none"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSavePod}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 text-white font-black text-xs shadow-lg cursor-pointer flex items-center justify-center gap-2 active:scale-95 transition-all mt-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Simpan e-POD &amp; Selesaikan Pengiriman</span>
            </button>
          </div>
        </div>
      )}

      {/* Sticky Bottom Thumb-Zone Action Bar */}
      <div className="absolute bottom-0 left-0 right-0 p-3 bg-slate-900/95 border-t border-slate-800 backdrop-blur-md flex items-center justify-between z-20 shadow-[0_-4px_20px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-2 text-xs">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="font-bold text-slate-300">Kanvaser On-Duty</span>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'jadwal' ? 'input_order' : 'jadwal')}
          className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs shadow-md cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all"
        >
          <span>{activeTab === 'jadwal' ? '➡️ Buka Form Order Toko' : '⬅️ Kembali ke Jadwal'}</span>
        </button>
      </div>
    </div>
  );
};

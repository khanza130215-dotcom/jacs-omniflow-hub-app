import React, { useState, useRef, useEffect, useMemo } from 'react';
import L from 'leaflet';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { OrderItem, CustomerMasterItem, ProductMasterItem } from '../../types';
import {
  DistOutletProfile,
  DistOutletTier,
  DIST_OUTLET_TIERS,
  INITIAL_DIST_OUTLETS,
  DIST_OUTLETS_UPDATED_EVENT,
  computeCreditExposure,
  getCreditExposureBreakdown,
  getCreditHoldEvaluation,
  isOutletOnCreditHold,
  syncOutletAutoCreditHold,
  getOutletRepeatStatus,
  getOutletPaymentPerformance,
  getEffectiveOutletSkuPurchases,
  loadDistOutletsFromStore,
  saveDistOutletToStore,
  logDistAuditToStore,
} from '../../services/distOutletStore';
import { Customer360HistoryPanel } from '../shared/Customer360HistoryPanel';
import { CreditHoldUnlockModal } from '../shared/CreditHoldUnlockModal';
import {
  getEffectiveOutletSkuPrice,
  getProductPriceForDistTier,
} from '../../services/priceRevisionStore';
import {
  DistPromoScheme,
  DIST_PROMOS_UPDATED_EVENT,
  evaluateTradePromosForBasket,
  getCachedPromosSync,
  loadDistPromosFromStore,
  reservePromoQuotaForSalesOrder,
} from '../../services/tradePromoStore';
import { createAndPersistSalesOrderRecord } from '../../services/batchFefoStore';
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
  Search,
  ShieldAlert,
  Edit3,
  History,
  RefreshCw,
  AlertCircle,
  KeyRound,
  Unlock,
  Wrench,
} from 'lucide-react';
import { FleetReportModal } from './FleetReportModal';

const compressImageFile = (file: File): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 800;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        let quality = 0.7;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 150 * 1024 && quality > 0.1) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
};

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

  const [activeTab, setActiveTab] = useState<'jadwal' | 'input_order' | 'master_outlet'>('jadwal');
  const [isFleetReportOpen, setIsFleetReportOpen] = useState(false);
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
  const [selectedDistOutlet, setSelectedDistOutlet] = useState<DistOutletProfile | null>(null);
  const [canvassCart, setCanvassCart] = useState<Array<{ product: ProductMasterItem; qty: number; unit: string; price: number }>>([]);
  const [submissionWorkflow, setSubmissionWorkflow] = useState<'direct_po' | 'draft_approval'>('direct_po');
  const [canvassNote, setCanvassNote] = useState<string>('');
  const [canvassSearchQuery, setCanvassSearchQuery] = useState<string>('');
  const [canvassCategoryFilter, setCanvassCategoryFilter] = useState<string>('Semua');

  // Tab 3: Master Outlet B2B
  const [distOutlets, setDistOutlets] = useState<DistOutletProfile[]>(INITIAL_DIST_OUTLETS);
  const [outletSearch, setOutletSearch] = useState<string>('');
  const [outletTierFilter, setOutletTierFilter] = useState<'Semua' | DistOutletTier>('Semua');
  const [onlyMissingRepeat, setOnlyMissingRepeat] = useState<boolean>(false);
  const [quick360Query, setQuick360Query] = useState<string>('');
  const [selectedOutlet360, setSelectedOutlet360] = useState<DistOutletProfile | null>(null);
  const [unlockPinModalOutlet, setUnlockPinModalOutlet] = useState<DistOutletProfile | null>(null);
  const [unlockPendingAmount, setUnlockPendingAmount] = useState<number>(0);
  const [isOutletModalOpen, setIsOutletModalOpen] = useState<boolean>(false);
  const [isFetchingGps, setIsFetchingGps] = useState<boolean>(false);

  const handleFetchRealGps = () => {
    if (!navigator.geolocation) {
      showToast('⚠️ Geolocation tidak didukung oleh browser Anda.');
      return;
    }
    setIsFetchingGps(true);
    showToast('📍 Mendapatkan lokasi GPS akurat...');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=id`);
          const data = await res.json();
          const addressText = data.display_name || `Lat: ${lat.toFixed(6)}, Lon: ${lon.toFixed(6)}`;
          setOutletForm(prev => ({
            ...prev,
            fullAddress: addressText,
            latitude: lat,
            longitude: lon,
          }));
          showToast(`✓ Lokasi GPS berhasil didapatkan (${lat.toFixed(4)}, ${lon.toFixed(4)})!`);
        } catch {
          const fallbackText = `Lat: ${lat.toFixed(6)}, Lon: ${lon.toFixed(6)}`;
          setOutletForm(prev => ({
            ...prev,
            fullAddress: fallbackText,
            latitude: lat,
            longitude: lon,
          }));
          showToast(`✓ Koordinat GPS tersimpan (gagal reverse geocode online)`);
        } finally {
          setIsFetchingGps(false);
        }
      },
      (error) => {
        setIsFetchingGps(false);
        let errMessage = 'Gagal mendeteksi lokasi GPS.';
        if (error.code === error.PERMISSION_DENIED) {
          errMessage = '⚠️ Izin akses lokasi GPS ditolak oleh browser/iframe.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          errMessage = '⚠️ Informasi posisi GPS tidak tersedia.';
        } else if (error.code === error.TIMEOUT) {
          errMessage = '⚠️ Waktu permintaan GPS habis (timeout).';
        }
        showToast(errMessage);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleSearchAddressOnMap = async () => {
    const q = outletForm.fullAddress.trim();
    if (!q) {
      showToast('⚠️ Ketik teks alamat terlebih dahulu untuk dicari di peta.');
      return;
    }
    showToast('🔍 Mencari lokasi alamat di peta...');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=1`);
      const data = await res.json();
      if (data && data.length > 0) {
        const item = data[0];
        const lat = parseFloat(item.lat);
        const lon = parseFloat(item.lon);
        setOutletForm(prev => ({
          ...prev,
          latitude: lat,
          longitude: lon,
          fullAddress: item.display_name || prev.fullAddress
        }));
        showToast(`✓ Lokasi ditemukan di peta (${lat.toFixed(4)}, ${lon.toFixed(4)})!`);
      } else {
        showToast('⚠️ Alamat tidak ditemukan di peta. Coba perjelas nama jalan/kota.');
      }
    } catch {
      showToast('⚠️ Gagal terhubung ke layanan geocoding peta.');
    }
  };

  const [editingOutletId, setEditingOutletId] = useState<string | null>(null);
  const [outletForm, setOutletForm] = useState<{
    outletCode: string;
    storeName: string;
    ownerName: string;
    phone: string;
    fullAddress: string;
    route: string;
    tier: DistOutletTier;
    topDays: number;
    creditLimit: number;
    latitude?: number;
    longitude?: number;
    nooPhotos: {
      frontStore: string;
      interior: string;
      ownerId: string;
    };
  }>({
    outletCode: '',
    storeName: '',
    ownerName: '',
    phone: '',
    fullAddress: '',
    route: '',
    tier: 'Warung',
    topDays: 0,
    creditLimit: 0,
    latitude: -5.1477,
    longitude: 119.4327,
    nooPhotos: { frontStore: '', interior: '', ownerId: '' },
  });

  const [distPromos, setDistPromos] = useState<DistPromoScheme[]>(() => getCachedPromosSync());

  useEffect(() => {
    let mounted = true;
    const syncOutlets = async () => {
      const loaded = await loadDistOutletsFromStore();
      if (mounted) setDistOutlets(loaded);
    };
    const syncPromos = async () => {
      const loadedPromos = await loadDistPromosFromStore();
      if (mounted) setDistPromos(loadedPromos);
    };
    void syncOutlets();
    void syncPromos();
    const onExternalUpdate = () => {
      void syncOutlets();
    };
    const onPromoUpdate = () => {
      void syncPromos();
    };
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onExternalUpdate);
    window.addEventListener(DIST_PROMOS_UPDATED_EVENT, onPromoUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onExternalUpdate);
      window.removeEventListener(DIST_PROMOS_UPDATED_EVENT, onPromoUpdate);
    };
  }, []);

  const missingRepeatOutletsCount = useMemo(
    () => distOutlets.filter((o) => getOutletRepeatStatus(o).isMissingRepeat).length,
    [distOutlets]
  );

  const filteredDistOutlets = useMemo(() => {
    const q = outletSearch.toLowerCase().trim();
    return distOutlets.filter((o) => {
      const matchTier = outletTierFilter === 'Semua' || o.tier === outletTierFilter;
      const matchRepeat = !onlyMissingRepeat || getOutletRepeatStatus(o).isMissingRepeat;
      const matchQ =
        !q ||
        o.storeName.toLowerCase().includes(q) ||
        o.outletCode.toLowerCase().includes(q) ||
        o.ownerName.toLowerCase().includes(q) ||
        o.route.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q);
      return matchTier && matchRepeat && matchQ;
    });
  }, [distOutlets, outletSearch, outletTierFilter, onlyMissingRepeat]);

  const quick360Matches = useMemo(() => {
    const q = quick360Query.toLowerCase().trim();
    if (!q) return [];
    return distOutlets
      .filter(
        (o) =>
          o.storeName.toLowerCase().includes(q) ||
          o.outletCode.toLowerCase().includes(q) ||
          o.ownerName.toLowerCase().includes(q) ||
          o.route.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [distOutlets, quick360Query]);

  const handleOneClickReorder = (outlet: DistOutletProfile) => {
    const prevPurchases = getEffectiveOutletSkuPurchases(outlet, orders);
    const rebuiltCart: Array<{ product: ProductMasterItem; qty: number; unit: string; price: number }> = [];

    prevPurchases.forEach((rec) => {
      const matchedProd =
        products.find(
          (p) =>
            p.id === rec.productId ||
            (p.sku && p.sku.toLowerCase() === rec.sku.toLowerCase()) ||
            p.name.toLowerCase().includes(rec.productName.toLowerCase().slice(0, 12))
        ) || null;
      if (matchedProd) {
        const tierFallback = getProductPriceForDistTier(matchedProd, outlet.tier) || rec.lastPrice || 20000;
        const { price } = getEffectiveOutletSkuPrice(outlet.id, matchedProd, tierFallback);
        rebuiltCart.push({
          product: matchedProd,
          qty: Math.max(1, rec.qty),
          unit: matchedProd.packaging || matchedProd.unit || rec.unit || 'Koli',
          price,
        });
      }
    });

    if (rebuiltCart.length === 0 && products[0]) {
      const sampleProd = products[0];
      const tierFallback = getProductPriceForDistTier(sampleProd, outlet.tier) || 20000;
      const { price } = getEffectiveOutletSkuPrice(outlet.id, sampleProd, tierFallback);
      rebuiltCart.push({
        product: sampleProd,
        qty: 10,
        unit: sampleProd.packaging || sampleProd.unit || 'Koli',
        price,
      });
    }

    setCanvassCart(rebuiltCart);
    setSelectedDistOutlet(outlet);
    setSelectedCustomer(null);
    if (isOutletOnCreditHold(outlet)) {
      setSubmissionWorkflow('draft_approval');
    }
    setSelectedOutlet360(null);
    setActiveTab('input_order');
    showToast(
      `✓ One-Click Reorder (${rebuiltCart.length} SKU riwayat sebelumnya) untuk ${outlet.storeName} dimuat ke keranjang!`
    );
  };

  const handleOpenCreateOutlet = () => {
    setEditingOutletId(null);
    setOutletForm({
      outletCode: '',
      storeName: '',
      ownerName: '',
      phone: '',
      fullAddress: '',
      route: '',
      tier: 'Warung',
      topDays: 0,
      creditLimit: 0,
      latitude: -5.1477,
      longitude: 119.4327,
      nooPhotos: { frontStore: '', interior: '', ownerId: '' },
    });
    setIsOutletModalOpen(true);
  };

  const handleOpenEditOutlet = (outlet: DistOutletProfile) => {
    setEditingOutletId(outlet.id);
    setOutletForm({
      outletCode: outlet.outletCode,
      storeName: outlet.storeName,
      ownerName: outlet.ownerName,
      phone: outlet.phone,
      fullAddress: outlet.fullAddress || '',
      route: outlet.route,
      tier: outlet.tier,
      topDays: outlet.topDays,
      creditLimit: outlet.creditLimit,
      latitude: outlet.latitude ?? -5.1477,
      longitude: outlet.longitude ?? 119.4327,
      nooPhotos: {
        frontStore: outlet.noo_photos?.frontStore || '',
        interior: outlet.noo_photos?.interior || '',
        ownerId: outlet.noo_photos?.ownerId || '',
      },
    });
    setIsOutletModalOpen(true);
  };

  const handleSaveOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outletForm.storeName.trim()) {
      showToast('⚠️ Nama Mitra / Pelanggan wajib diisi!');
      return;
    }
    if (!editingOutletId) {
      if (!outletForm.nooPhotos.frontStore || !outletForm.nooPhotos.interior || !outletForm.nooPhotos.ownerId) {
        showToast('⚠️ 3 foto wajib diisi: Foto 1 (Tampak Depan), Foto 2 (Area Dalam), dan Foto 3 (Pemilik/KTP)!');
        return;
      }
    }

    const existing = editingOutletId
      ? distOutlets.find((o) => o.id === editingOutletId)
      : undefined;

    const record: DistOutletProfile = existing
      ? {
          ...existing,
          outletCode: outletForm.outletCode.trim() || existing.outletCode,
          storeName: outletForm.storeName.trim(),
          ownerName: outletForm.ownerName.trim() || existing.ownerName,
          phone: outletForm.phone.trim() || existing.phone,
          fullAddress: outletForm.fullAddress.trim() || existing.fullAddress || '',
          latitude: outletForm.latitude,
          longitude: outletForm.longitude,
          route: outletForm.route.trim() || existing.route,
          tier: outletForm.tier,
          topDays: Math.max(0, Number(outletForm.topDays) || 0),
          creditLimit: Math.max(0, Number(outletForm.creditLimit) || 0),
          noo_photos: outletForm.nooPhotos,
        }
      : (() => {
          const now = new Date();
          const yr = now.getFullYear();
          const mo = String(now.getMonth() + 1).padStart(2, '0');
          const seq = Math.floor(100 + Math.random() * 900);
          const letterNumber = `NOO/${yr}/${mo}/${seq}`;

          return {
            id: `OUT-${Date.now().toString().slice(-5)}`,
            outletCode: outletForm.outletCode.trim() || `OTL-${Date.now().toString().slice(-4)}`,
            storeName: outletForm.storeName.trim(),
            ownerName: outletForm.ownerName.trim() || 'Pemilik Toko',
            phone: outletForm.phone.trim() || '-',
            fullAddress: outletForm.fullAddress.trim() || 'Alamat Toko B2B Baru',
            latitude: outletForm.latitude,
            longitude: outletForm.longitude,
            route: outletForm.route.trim() || 'Jalur Kanvaser',
            tier: outletForm.tier,
            topDays: 0,
            creditLimit: 0,
            openInvoiceBalance: 0,
            unbilledDoValue: 0,
            openSoValue: 0,
            pendingGiroValue: 0,
            pendingQrisSettlement: 0,
            unappliedCreditNotes: 0,
            bouncedGiroCount: 0,
            oldestOverdueDays: 0,
            isCreditHold: false,
            lastOrderDate: 'Pengajuan NOO Baru',
            lastOrderTimestamp: Date.now(),
            avgPaymentDays: 0,
            repeatCycleDays: 7,
            purchaseHistorySummary: 'Outlet B2B baru pengajuan NOO Kanvaser',
            previousSkuPurchases: [],
            returnHistorySummary: 'Tidak ada retur',
            returnHistoryItems: [],
            noo_status: 'PENDING_APPROVAL',
            proposed_tier: outletForm.tier,
            payment_terms: 'Tunai / COD',
            noo_letter_number: letterNumber,
            noo_photos: outletForm.nooPhotos,
            diajukan_oleh: 'Kanvaser Lapangan',
            waktu_pengajuan: new Date().toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB',
          };
        })();

    await saveDistOutletToStore(record);
    await logDistAuditToStore(
      'Kanvaser Lapangan',
      editingOutletId ? 'UPDATE_OUTLET_PROFILE' : 'CREATE_OUTLET_PROFILE',
      `${editingOutletId ? 'Memperbarui' : 'Mendaftarkan'} Outlet B2B ${record.storeName} (${record.tier}, TOP ${record.topDays} hari, Plafon Rp ${record.creditLimit.toLocaleString('id-ID')})`,
      record.id
    );
    const reloaded = await loadDistOutletsFromStore();
    setDistOutlets(reloaded);
    setIsOutletModalOpen(false);
    showToast(`✓ Mitra B2B "${record.storeName}" (${record.tier}) tersimpan ke Master Mitra B2B!`);
  };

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

    showToast(`✅ e-POD & Setoran untuk ${selectedOrderForPod.customerName} berhasil dikonfirmasi & disinkronkan!`);
    setSelectedOrderForPod(null);
  };

  const handleAddCanvassProduct = (product: ProductMasterItem) => {
    const existing = canvassCart.find((item) => item.product.id === product.id);
    const unitToUse = product.packaging || product.unit || 'Tabung';
    const basePrice = selectedDistOutlet
      ? getProductPriceForDistTier(product, selectedDistOutlet.tier)
      : product.pricePangkalan || 20000;
    const { price: priceToUse } = getEffectiveOutletSkuPrice(
      selectedDistOutlet?.id,
      product,
      basePrice || 20000
    );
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

  const canvassPromoEval = useMemo(() => {
    const evalBasket = canvassCart.map((it) => ({
      productId: it.product.id,
      name: it.product.name,
      qty: it.qty,
      unitPrice: it.price,
      subtotal: it.qty * it.price,
    }));
    return evaluateTradePromosForBasket(evalBasket, distPromos, products);
  }, [canvassCart, distPromos, products]);

  const handleSubmitCanvassOrder = async () => {
    const targetName = selectedDistOutlet?.storeName || selectedCustomer?.name;
    if (!targetName) {
      showToast('⚠️ Silakan pilih Outlet B2B atau Toko tujuan terlebih dahulu!');
      return;
    }
    if (canvassCart.length === 0) {
      showToast('⚠️ Keranjang order masih kosong. Tambahkan minimal 1 produk!');
      return;
    }

    for (const item of canvassCart) {
      const liveProd = products.find((p) => p.id === item.product.id) || item.product;
      const available = liveProd.availableStock ?? Math.max(0, liveProd.stock - (liveProd.allocatedStock || 0));
      if (item.qty > available) {
        showToast(
          `⚠️ Qty ${liveProd.name} (${item.qty}) melebihi stok Siap Jual gudang (${available})!`
        );
        return;
      }
    }

    const totalGalons = canvassCart.reduce((sum, i) => sum + i.qty, 0);
    const rawSubtotal = canvassCart.reduce((sum, i) => sum + i.qty * i.price, 0);
    const totalAmount =
      canvassPromoEval.totalDiscountRp > 0 ? canvassPromoEval.finalNetTotalRp : rawSubtotal;
    const orderId = `ORD-CANV-${Date.now().toString().slice(-4)}`;

    let isHoldOutlet = false;
    let holdReasonText = '';
    if (selectedDistOutlet) {
      const { outlet: syncedOutlet, evaluation } = await syncOutletAutoCreditHold(
        selectedDistOutlet,
        totalAmount,
        'Kanvaser Lapangan (Kontrol Kredit Anti-Double Counting)'
      );
      isHoldOutlet = evaluation.isHold;
      holdReasonText = evaluation.reasons[0] || '';
      if (isHoldOutlet) {
        setSelectedDistOutlet(syncedOutlet);
        const reloaded = await loadDistOutletsFromStore();
        setDistOutlets(reloaded);
      }
    }

    const isDirect = submissionWorkflow === 'direct_po' && !isHoldOutlet;

    const defaultArmada =
      state.armada.find((a) => a.status === 'Siap Muat' || a.status === 'Tersedia') ||
      state.armada[0];

    const mappedCustomerType: OrderItem['customerType'] = selectedDistOutlet
      ? selectedDistOutlet.tier === 'Grosir Besar'
        ? 'Agen / Pangkalan'
        : selectedDistOutlet.tier === 'Horeka'
        ? 'Resto / Cafe'
        : 'Toko Kelontong'
      : selectedCustomer?.b2bCategory || 'Agen / Pangkalan';

    const orderItemsStructured = canvassCart.map((i) => ({
      productId: i.product.id,
      productName: i.product.name,
      qty: i.qty,
      unit: i.unit,
      price: i.price,
      subtotal: i.qty * i.price,
    }));

    const promoLock = isDirect
      ? await reservePromoQuotaForSalesOrder({
          orderId,
          items: orderItemsStructured.map((it) => ({
            productId: it.productId,
            name: it.productName,
            qty: it.qty,
            unitPrice: it.price,
            subtotal: it.subtotal,
          })),
          products,
          actor: 'Kanvaser Lapangan (O2C SO Lock)',
        })
      : {
          lockedPromoCodes: [],
          lockedDiscountRp: 0,
          lockedBonusRp: 0,
          lockedPrincipalClaimRp: 0,
        };

    const newOrderItem: OrderItem = {
      id: orderId,
      salesOrderId: orderId,
      customerName: targetName,
      customerType: mappedCustomerType,
      deliveryAddress: selectedDistOutlet?.route || selectedCustomer?.address || 'Area Kanvaser',
      residentialDetail: selectedDistOutlet?.route || selectedCustomer?.address || 'Area Kanvaser',
      gallonScheme: 'Tukar Galon',
      phone: selectedDistOutlet?.phone || selectedCustomer?.phone || '-',
      items: canvassCart.map((i) => `${i.qty} ${i.unit} ${i.product.name}`).join(', '),
      orderItems: orderItemsStructured,
      totalGalon: totalGalons,
      totalKoli: totalGalons,
      totalAmount,
      paymentStatus: isDirect ? 'Belum Lunas' : 'Tempo / Hutang',
      deliveryStatus: isDirect ? 'PO Toko Terverifikasi' : 'MENUNGGU_APPROVAL_ADMIN',
      status: isDirect ? 'PO Toko Terverifikasi' : 'MENUNGGU_APPROVAL_ADMIN',
      allocatedQtyApplied: false,
      stockDeductedOnDispatch: false,
      armadaLoadApplied: false,
      lockedPromoCodes: promoLock.lockedPromoCodes,
      lockedPromoDiscountRp: promoLock.lockedDiscountRp,
      lockedPromoBonusRp: promoLock.lockedBonusRp,
      lockedPrincipalClaimRp: promoLock.lockedPrincipalClaimRp,
      driver: defaultArmada?.driverName || 'Hendra Gunawan',
      vehicleId: defaultArmada?.id,
      vehiclePlate: defaultArmada?.plateNumber,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
      orderNotes: isDirect
        ? `[PO Toko Terverifikasi] Input Lapangan Kanvaser${selectedDistOutlet ? ` • ${selectedDistOutlet.tier} (TOP ${selectedDistOutlet.topDays}h)` : ''}`
        : canvassNote || `Draft PO Kanvaser${isHoldOutlet ? ` (CREDIT HOLD: ${holdReasonText || 'Butuh Approval / PIN Owner/Super Admin'})` : ' - Menunggu Otorisasi Kepala Toko'}`,
    };

    dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrderItem });

    if (isDirect) {
      await createAndPersistSalesOrderRecord({
        order: newOrderItem,
        customerId: selectedDistOutlet?.id || selectedCustomer?.id || targetName,
        lockedPromoCodes: promoLock.lockedPromoCodes,
        lockedDiscountRp: promoLock.lockedDiscountRp,
        lockedBonusRp: promoLock.lockedBonusRp,
        lockedPrincipalClaimRp: promoLock.lockedPrincipalClaimRp,
        createdBy: 'Kanvaser Lapangan',
      });
    }

    if (selectedDistOutlet) {
      const updatedOutlet: DistOutletProfile = {
        ...selectedDistOutlet,
        isCreditHold: isHoldOutlet ? true : selectedDistOutlet.isCreditHold,
        openSoValue: (selectedDistOutlet.openSoValue || 0) + totalAmount,
        lastOrderDate: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }),
        lastOrderTimestamp: Date.now(),
      };
      await saveDistOutletToStore(updatedOutlet);
      await syncOutletAutoCreditHold(updatedOutlet, 0, 'Kanvaser Lapangan (Pasca Input SO)');
    }

    const promoSuffix =
      promoLock.lockedPromoCodes.length > 0
        ? ` & Kuota Promo [${promoLock.lockedPromoCodes.join(', ')}] terkunci!`
        : '!';

    showToast(
      isDirect
        ? `🚀 SO #${orderId} (${targetName}) terbit! Alokasi stok terkunci tanpa potong fisik ganda${promoSuffix}`
        : `🔒 Draft PO #${orderId} (${targetName}) masuk antrean Approval${isHoldOutlet ? ` — CREDIT HOLD OTOMATIS AKTIF (${holdReasonText})` : ''}.`
    );

    setSelectedCustomer(null);
    setSelectedDistOutlet(null);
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
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsFleetReportOpen(true)}
            className="px-2.5 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
            title="Buka Form Lapor Armada (Rusak, Servis, BBM)"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xs:inline sm:inline">Lapor Armada</span>
          </button>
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
      <div className="grid grid-cols-3 gap-1.5 p-2 bg-slate-900/80 border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('jadwal')}
          className={`py-2 px-2 rounded-xl font-extrabold text-[11px] sm:text-xs transition-all duration-200 ease-out active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
            activeTab === 'jadwal'
              ? 'bg-sky-600 text-white shadow-[0_0_15px_rgba(14,165,233,0.4)] border border-sky-400'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
          }`}
        >
          <i className="fa-solid fa-calendar-day text-xs"></i>
          <span>Jadwal ({todayOrders.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('input_order')}
          className={`py-2 px-2 rounded-xl font-extrabold text-[11px] sm:text-xs transition-all duration-200 ease-out active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
            activeTab === 'input_order'
              ? 'bg-emerald-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.4)] border border-emerald-400'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
          }`}
        >
          <i className="fa-solid fa-cart-plus text-xs"></i>
          <span>+ Order B2B</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('master_outlet')}
          className={`py-2 px-2 rounded-xl font-extrabold text-[11px] sm:text-xs transition-all duration-200 ease-out active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
            activeTab === 'master_outlet'
              ? 'bg-cyan-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.4)] border border-cyan-400'
              : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 shrink-0" />
          <span>Mitra B2B ({distOutlets.length})</span>
        </button>
      </div>

      {/* Main Content Scroll Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-24">
        <div key={activeTab} className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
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
            {/* 0. Quick Customer 360° Search Bar */}
            <div className="p-2.5 rounded-2xl bg-slate-900 border border-cyan-500/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-cyan-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Cari Customer 360° (Nama / Kode / Pemilik / Rute / HP):</span>
                </label>
                {missingRepeatOutletsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyMissingRepeat(true);
                      setActiveTab('master_outlet');
                    }}
                    className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <AlertCircle className="w-3 h-3" />
                    <span>{missingRepeatOutletsCount} Missing Repeat</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={quick360Query}
                  onChange={(e) => setQuick360Query(e.target.value)}
                  placeholder="Ketik mitra, kode OTL, pemilik, rute, atau nomor HP..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl py-2 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              {quick360Matches.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {quick360Matches.map((o) => {
                    const rep = getOutletRepeatStatus(o);
                    const perf = getOutletPaymentPerformance(o);
                    return (
                      <div
                        key={o.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-950 border border-slate-800 text-[10.5px]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate flex items-center gap-1.5">
                            <span className="font-mono text-cyan-300">{o.outletCode}</span>
                            <span>{o.storeName}</span>
                            {rep.isMissingRepeat && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-black">
                                Missing Repeat
                              </span>
                            )}
                          </div>
                          <div className="text-slate-400 truncate">
                            {o.ownerName} • {o.phone} • Bayar {perf.avgPaymentDays}h / TOP {perf.topDays}h
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedOutlet360(o)}
                            className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 font-bold cursor-pointer"
                          >
                            360°
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOneClickReorder(o)}
                            className="px-2 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer"
                          >
                            Reorder
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 1. Master Outlet B2B & Customer Selector Card */}
            <div className="p-2.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Pilih Master Mitra B2B:</span>
                </label>
                <button
                  type="button"
                  onClick={() => setActiveTab('master_outlet')}
                  className="text-[10px] font-bold text-cyan-400 hover:underline"
                >
                  Kelola Mitra →
                </button>
              </div>
              <select
                value={selectedDistOutlet ? selectedDistOutlet.id : ''}
                onChange={(e) => {
                  const outlet = distOutlets.find((o) => o.id === e.target.value) || null;
                  setSelectedDistOutlet(outlet);
                  if (outlet) {
                    setSelectedCustomer(null);
                    if (isOutletOnCreditHold(outlet)) {
                      setSubmissionWorkflow('draft_approval');
                    }
                  }
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white font-medium focus:outline-none focus:border-cyan-500"
              >
                <option value="">-- Pilih Master Mitra B2B --</option>
                {distOutlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    [{o.outletCode}] {o.storeName} • {o.tier} (TOP {o.topDays}h)
                  </option>
                ))}
              </select>

              {selectedDistOutlet && (() => {
                const cartAmount = canvassCart.reduce((s, i) => s + i.qty * i.price, 0);
                const rep = getOutletRepeatStatus(selectedDistOutlet);
                const perf = getOutletPaymentPerformance(selectedDistOutlet);
                const breakdown = getCreditExposureBreakdown(selectedDistOutlet);
                const holdEval = getCreditHoldEvaluation(selectedDistOutlet, cartAmount);
                return (
                  <div
                    className={`p-2.5 rounded-xl border text-[10px] space-y-1.5 ${
                      holdEval.isHold
                        ? 'bg-rose-950/30 border-rose-500/50 text-rose-300'
                        : 'bg-slate-950 border-cyan-500/30 text-cyan-300'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        Tier: {selectedDistOutlet.tier} • TOP: {selectedDistOutlet.topDays}h (Grace: {holdEval.gracePeriodDays}h • Avg Bayar: {perf.avgPaymentDays}h)
                      </span>
                      <span>
                        Plafon: Rp {selectedDistOutlet.creditLimit.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between flex-wrap gap-1 font-mono">
                      <span>
                        Exposure: <b>Rp {breakdown.totalExposure.toLocaleString('id-ID')}</b>
                        {cartAmount > 0 && ` (+Order: Rp ${holdEval.projectedExposure.toLocaleString('id-ID')})`}
                      </span>
                      {rep.isMissingRepeat && (
                        <span className="font-black text-amber-300">
                          ⚠️ Missing Repeat Order (+{rep.overdueRepeatDays}h)
                        </span>
                      )}
                    </div>
                    <div className="text-[9.5px] text-slate-400 font-mono">
                      Formula: Inv {breakdown.openInvoiceBalance.toLocaleString('id-ID')} + DO {breakdown.unbilledDoValue.toLocaleString('id-ID')} + SO {breakdown.openSoValue.toLocaleString('id-ID')} + Giro {breakdown.pendingGiroValue.toLocaleString('id-ID')} + QRIS {breakdown.pendingQrisSettlement.toLocaleString('id-ID')} - CN {breakdown.unappliedCreditNotes.toLocaleString('id-ID')}
                    </div>
                    {holdEval.isHold && (
                      <div className="text-[9.5px] font-black text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-1">
                        🔒 CREDIT HOLD: {holdEval.reasons.join(' • ')}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-1.5 flex-wrap pt-1 border-t border-slate-800/80">
                      {holdEval.isHold && (
                        <button
                          type="button"
                          onClick={() => {
                            setUnlockPendingAmount(cartAmount);
                            setUnlockPinModalOutlet(selectedDistOutlet);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-black flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Buka Hold (PIN)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedOutlet360(selectedDistOutlet)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        <span>Customer 360°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOneClickReorder(selectedDistOutlet)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>One-Click Reorder</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="pt-1 border-t border-slate-800/80">
                <label className="text-[10px] font-bold text-slate-400 block mb-1">
                  Atau Pilih Pelanggan Umum:
                </label>
                <select
                  value={selectedCustomer ? selectedCustomer.id : ''}
                  onChange={(e) => {
                    const found = customers.find((c) => c.id === e.target.value) || null;
                    setSelectedCustomer(found);
                    if (found) setSelectedDistOutlet(null);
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
                  <div className="text-[10px] text-sky-400 font-medium mt-1">
                    Alamat: {selectedCustomer.address} • Plafon: Rp {(selectedCustomer.creditLimit || 5000000).toLocaleString('id-ID')}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Search-First Compact Catalog */}
            <div className="p-2.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300">Katalog SKU &amp; Stok Tersedia</span>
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

              {/* Horizontal Category Filter (Dynamic) */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[10px]">
                {(() => {
                  const uniqueCats = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
                  const list = uniqueCats.length > 1 ? ['Semua', ...uniqueCats] : ['Semua', 'Makanan', 'Minuman', 'Sembako', 'Perawatan', 'Rumah Tangga'];
                  return list.map((cat) => (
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
                  ));
                })()}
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
                  <div className="text-center py-6 text-slate-500 text-xs">Belum ada SKU di katalog.</div>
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
                      const basePriceVal = selectedDistOutlet
                        ? getProductPriceForDistTier(prod, selectedDistOutlet.tier)
                        : prod.pricePangkalan || 20000;
                      const { price: priceVal } = getEffectiveOutletSkuPrice(
                        selectedDistOutlet?.id,
                        prod,
                        basePriceVal || 20000
                      );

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

              {/* Promo & Allocation Preview */}
              {canvassCart.length > 0 && (
                <div className="p-2 rounded-xl bg-slate-950/80 border border-emerald-500/30 text-[10px] space-y-0.5">
                  <div className="flex items-center justify-between text-emerald-300 font-bold">
                    <span>🔒 Alokasi Stok SO</span>
                    <span>Tanpa Potong Fisik Ganda</span>
                  </div>
                  {canvassPromoEval.appliedPromos.length > 0 && (
                    <div className="flex items-center justify-between text-amber-300 font-bold">
                      <span>🎟️ Promo Lock ({canvassPromoEval.appliedPromos.map((l) => l.promo.code).join('+')})</span>
                      <span className="font-mono">
                        {canvassPromoEval.totalDiscountRp > 0
                          ? `-Rp ${canvassPromoEval.totalDiscountRp.toLocaleString('id-ID')}`
                          : `Bonus Rp ${canvassPromoEval.totalBonusValueRp.toLocaleString('id-ID')}`}
                      </span>
                    </div>
                  )}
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
                    <div className="font-extrabold text-[11px]">🚀 Direct SO Terverifikasi</div>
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
                    <div className="font-extrabold text-[11px]">⏳ Draft SO (Approval)</div>
                    <div className="text-[9px] text-slate-400">Kirim ke Admin Sales</div>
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
                disabled={(!selectedCustomer && !selectedDistOutlet) || canvassCart.length === 0}
                className={`w-full py-2.5 rounded-xl font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2 ${
                  (!selectedCustomer && !selectedDistOutlet) || canvassCart.length === 0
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

        {activeTab === 'master_outlet' && (
          <div className="space-y-3 pb-20">
            {/* Search & Add Header */}
            <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-white flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-cyan-400" />
                    <span>Master Mitra B2B</span>
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Data tier pelanggan, TOP &amp; plafon kredit terhubung ke Sales Order &amp; AR
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCreateOutlet}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black transition flex items-center gap-1 cursor-pointer shrink-0 shadow-md"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Mitra Baru</span>
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={outletSearch}
                  onChange={(e) => setOutletSearch(e.target.value)}
                  placeholder="Cari nama mitra, kode, pemilik, rute, atau HP..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl py-2 pl-8 pr-3 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[10px]">
                {(['Semua', ...DIST_OUTLET_TIERS] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setOutletTierFilter(tier)}
                    className={`px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer transition ${
                      outletTierFilter === tier
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {tier}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setOnlyMissingRepeat((prev) => !prev)}
                  className={`px-2.5 py-1 rounded-lg font-bold shrink-0 cursor-pointer transition flex items-center gap-1 border ${
                    onlyMissingRepeat
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                  }`}
                >
                  <AlertCircle className="w-3 h-3" />
                  <span>Missing Repeat ({missingRepeatOutletsCount})</span>
                </button>
              </div>
            </div>

            {/* Outlet List */}
            {filteredDistOutlets.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400">
                Belum ada mitra B2B yang cocok dengan filter.
              </div>
            ) : (
              filteredDistOutlets.map((outlet) => {
                const breakdown = getCreditExposureBreakdown(outlet);
                const holdEval = getCreditHoldEvaluation(outlet);
                const exposure = breakdown.totalExposure;
                const isHold = holdEval.isHold;
                const repeatInfo = getOutletRepeatStatus(outlet);
                const payPerf = getOutletPaymentPerformance(outlet);
                const skuPurchases = getEffectiveOutletSkuPurchases(outlet, orders);
                return (
                  <div
                    key={outlet.id}
                    className={`p-3 rounded-2xl border space-y-2 shadow-md ${
                      isHold
                        ? 'bg-rose-950/20 border-rose-500/60'
                        : repeatInfo.isMissingRepeat
                        ? 'bg-slate-900 border-amber-500/50'
                        : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700">
                            {outlet.outletCode}
                          </span>
                          <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">
                            {outlet.tier}
                          </span>
                          {repeatInfo.isMissingRepeat && (
                            <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                              <AlertCircle className="w-3 h-3" />
                              Missing Repeat (+{repeatInfo.overdueRepeatDays}h)
                            </span>
                          )}
                          {isHold && (
                            <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1">
                              <ShieldAlert className="w-3 h-3" />
                              CREDIT HOLD
                            </span>
                          )}
                          {holdEval.hasActiveOverride && (
                            <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                              <Unlock className="w-3 h-3" />
                              OVERRIDE PIN
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-black text-white mt-1">{outlet.storeName}</h4>
                        <p className="text-[10.5px] text-slate-400">
                          {outlet.ownerName} • {outlet.phone} • {outlet.route}
                        </p>
                      </div>
                    </div>

                    {isHold && holdEval.reasons.length > 0 && (
                      <div className="text-[10px] font-semibold text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-1">
                        ⚠️ Pemicu Hold: {holdEval.reasons.join(' • ')}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-950 p-2 rounded-xl border border-slate-800 text-[10px]">
                      <div>
                        <span className="text-slate-400 block">Rata-rata Bayar vs TOP</span>
                        <b className={`font-mono ${payPerf.isLate ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {payPerf.avgPaymentDays}h / TOP {payPerf.topDays}h
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Plafon Kredit</span>
                        <b className="text-white font-mono">Rp {outlet.creditLimit.toLocaleString('id-ID')}</b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Exposure (Anti-Double)</span>
                        <b className={`font-mono ${exposure > outlet.creditLimit ? 'text-rose-400' : 'text-cyan-300'}`}>
                          Rp {exposure.toLocaleString('id-ID')}
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Histori SKU &amp; Retur</span>
                        <b className="text-cyan-300 font-mono">
                          {skuPurchases.length} SKU • {(outlet.returnHistoryItems || []).length} Retur
                        </b>
                      </div>
                    </div>

                    <div className="text-[9.5px] font-mono text-slate-400 bg-slate-950/70 px-2 py-1 rounded-lg border border-slate-800/80">
                      Inv {breakdown.openInvoiceBalance.toLocaleString('id-ID')} + DO {breakdown.unbilledDoValue.toLocaleString('id-ID')} + SO {breakdown.openSoValue.toLocaleString('id-ID')} + Giro {breakdown.pendingGiroValue.toLocaleString('id-ID')} + QRIS {breakdown.pendingQrisSettlement.toLocaleString('id-ID')} - CN {breakdown.unappliedCreditNotes.toLocaleString('id-ID')}
                    </div>

                    <div className="flex items-center justify-end gap-1.5 flex-wrap pt-1">
                      {isHold && (
                        <button
                          type="button"
                          onClick={() => {
                            setUnlockPendingAmount(0);
                            setUnlockPinModalOutlet(outlet);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Buka Hold (PIN)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedOutlet360(outlet)}
                        className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        <span>Customer 360°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOneClickReorder(outlet)}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>One-Click Reorder</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditOutlet(outlet)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDistOutlet(outlet);
                          setSelectedCustomer(null);
                          if (isHold) setSubmissionWorkflow('draft_approval');
                          setActiveTab('input_order');
                          showToast(`Outlet ${outlet.storeName} (${outlet.tier}) dipilih untuk order!`);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Order Outlet</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
        </div>
      </div>

      {/* Modal Tambah / Edit Master Outlet B2B Kanvaser (Adaptive Desktop/Tablet/Mobile) */}
      {isOutletModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <form
            onSubmit={handleSaveOutlet}
            className="relative w-full max-w-full md:max-w-3xl lg:max-w-5xl max-h-[88vh] bg-slate-900 border border-cyan-500/50 rounded-xl flex flex-col shadow-2xl overflow-hidden my-auto"
          >
            {/* Header */}
            <div className="p-3 sm:p-4 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-cyan-400" />
                  <span>{editingOutletId ? 'Edit Mitra B2B' : 'Daftar Mitra B2B Baru'}</span>
                </h3>
                <p className="text-[10px] sm:text-xs text-slate-400">
                  Data mitra baru (NOO) dikirim untuk verifikasi Manager &amp; Sales Order
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOutletModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Body / Adaptive Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 text-xs">
                
                {/* Kolom Kiri (~55% di lg, yaitu col-span-7) */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-300 block mb-1">Kode Mitra</label>
                      <input
                        type="text"
                        value={outletForm.outletCode}
                        onChange={(e) => setOutletForm({ ...outletForm, outletCode: e.target.value })}
                        placeholder="OTL-MKS-001"
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white font-mono focus:outline-none focus:border-cyan-400"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-300 block mb-1">Usulan Tier (NOO) *</label>
                      <select
                        value={outletForm.tier}
                        onChange={(e) => setOutletForm({ ...outletForm, tier: e.target.value as DistOutletTier })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white focus:outline-none focus:border-cyan-400"
                      >
                        {DIST_OUTLET_TIERS.map((tier) => (
                          <option key={tier} value={tier}>
                            {tier}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold text-slate-300 block mb-1">Nama Mitra / Pelanggan *</label>
                    <input
                      type="text"
                      value={outletForm.storeName}
                      onChange={(e) => setOutletForm({ ...outletForm, storeName: e.target.value })}
                      placeholder="Contoh: Warung Sembako Maju"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white focus:outline-none focus:border-cyan-400"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-300 block mb-1">Nama Pemilik</label>
                      <input
                        type="text"
                        value={outletForm.ownerName}
                        onChange={(e) => setOutletForm({ ...outletForm, ownerName: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-300 block mb-1">No. HP</label>
                      <input
                        type="text"
                        value={outletForm.phone}
                        onChange={(e) => setOutletForm({ ...outletForm, phone: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white font-mono focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold text-slate-300 block mb-1">Rute Kunjungan</label>
                    <input
                      type="text"
                      value={outletForm.route}
                      onChange={(e) => setOutletForm({ ...outletForm, route: e.target.value })}
                      placeholder="Jalur A - Kanvaser Area"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-300 block mb-1">TOP (Hari)</label>
                      <input
                        type="number"
                        min={0}
                        value={outletForm.topDays}
                        disabled={!editingOutletId}
                        onChange={(e) => setOutletForm({ ...outletForm, topDays: Number(e.target.value) })}
                        className="w-full bg-slate-950/70 border border-slate-800 rounded-xl p-2 text-amber-300 font-mono font-bold focus:outline-none disabled:opacity-60"
                      />
                      {!editingOutletId && <span className="text-[9px] text-slate-400">Default 0 (Pending Approval)</span>}
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-slate-300 block mb-1">Plafon Kredit (Rp)</label>
                      <input
                        type="number"
                        value={editingOutletId ? outletForm.creditLimit : 0}
                        disabled={!editingOutletId}
                        onChange={(e) => setOutletForm({ ...outletForm, creditLimit: Number(e.target.value) })}
                        className="w-full bg-slate-950/70 border border-slate-800 rounded-xl p-2 text-cyan-300 font-mono font-bold focus:outline-none disabled:opacity-60"
                      />
                      {!editingOutletId && <span className="text-[9px] text-cyan-400 font-semibold">Terkunci Rp 0 (Tunai/COD)</span>}
                    </div>
                  </div>
                </div>

                {/* Kolom Kanan (~45% di lg, yaitu col-span-5) */}
                <div className="lg:col-span-5 space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10.5px] font-bold text-slate-300">Alamat Lengkap *</label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleSearchAddressOnMap}
                          className="text-[9.5px] font-bold text-sky-400 hover:text-sky-300 flex items-center gap-1 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/30 cursor-pointer"
                        >
                          <i className="fa-solid fa-search-location"></i> Cari di Peta
                        </button>
                        <button
                          type="button"
                          onClick={handleFetchRealGps}
                          disabled={isFetchingGps}
                          className="text-[9.5px] font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/30 cursor-pointer disabled:opacity-50"
                        >
                          <i className={`fa-solid fa-location-dot ${isFetchingGps ? 'animate-bounce' : ''}`}></i>
                          <span>{isFetchingGps ? 'Mencari...' : 'Ambil GPS'}</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={outletForm.fullAddress}
                      onChange={(e) => setOutletForm({ ...outletForm, fullAddress: e.target.value })}
                      placeholder="Contoh: Jl. Perintis Kemerdekaan No. 45, Makassar"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-white focus:outline-none focus:border-cyan-400 text-xs"
                    />
                    <OutletMiniMap
                      lat={outletForm.latitude}
                      lng={outletForm.longitude}
                      onLocationChange={(lat, lon, addr) => {
                        setOutletForm(prev => ({
                          ...prev,
                          latitude: lat,
                          longitude: lon,
                          fullAddress: addr,
                        }));
                      }}
                      showToast={showToast}
                    />
                  </div>

                  {/* 3 Wajib Foto Slot NOO */}
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase text-amber-300 tracking-wider">
                        Dokumentasi Foto Toko NOO (Wajib 3 Slot) *
                      </span>
                      <span className="text-[9.5px] text-slate-400">&lt; 150KB</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {/* Foto 1 */}
                      <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                        <span className="text-[10px] font-bold text-slate-300 block truncate">1. Tampak Depan</span>
                        {outletForm.nooPhotos.frontStore ? (
                          <div className="relative w-full h-16 rounded-lg overflow-hidden bg-black">
                            <img src={outletForm.nooPhotos.frontStore} alt="Front Store" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setOutletForm(prev => ({ ...prev, nooPhotos: { ...prev.nooPhotos, frontStore: '' } }))}
                              className="absolute top-1 right-1 bg-red-600 text-white text-[9px] px-1 rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center h-16 border border-dashed border-slate-700 rounded-lg cursor-pointer hover:border-emerald-400 text-[10px] text-slate-400">
                            <i className="fa-solid fa-camera text-base mb-0.5 text-emerald-400"></i>
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  const compressed = await compressImageFile(file);
                                  setOutletForm(prev => ({ ...prev, nooPhotos: { ...prev.nooPhotos, frontStore: compressed } }));
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>

                      {/* Foto 2 */}
                      <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                        <span className="text-[10px] font-bold text-slate-300 block truncate">2. Area Dalam</span>
                        {outletForm.nooPhotos.interior ? (
                          <div className="relative w-full h-16 rounded-lg overflow-hidden bg-black">
                            <img src={outletForm.nooPhotos.interior} alt="Interior" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setOutletForm(prev => ({ ...prev, nooPhotos: { ...prev.nooPhotos, interior: '' } }))}
                              className="absolute top-1 right-1 bg-red-600 text-white text-[9px] px-1 rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center h-16 border border-dashed border-slate-700 rounded-lg cursor-pointer hover:border-emerald-400 text-[10px] text-slate-400">
                            <i className="fa-solid fa-camera text-base mb-0.5 text-emerald-400"></i>
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  const compressed = await compressImageFile(file);
                                  setOutletForm(prev => ({ ...prev, nooPhotos: { ...prev.nooPhotos, interior: compressed } }));
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>

                      {/* Foto 3 */}
                      <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                        <span className="text-[10px] font-bold text-slate-300 block truncate">3. Pemilik / KTP</span>
                        {outletForm.nooPhotos.ownerId ? (
                          <div className="relative w-full h-16 rounded-lg overflow-hidden bg-black">
                            <img src={outletForm.nooPhotos.ownerId} alt="Owner ID" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setOutletForm(prev => ({ ...prev, nooPhotos: { ...prev.nooPhotos, ownerId: '' } }))}
                              className="absolute top-1 right-1 bg-red-600 text-white text-[9px] px-1 rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center h-16 border border-dashed border-slate-700 rounded-lg cursor-pointer hover:border-emerald-400 text-[10px] text-slate-400">
                            <i className="fa-solid fa-camera text-base mb-0.5 text-emerald-400"></i>
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  const compressed = await compressImageFile(file);
                                  setOutletForm(prev => ({ ...prev, nooPhotos: { ...prev.nooPhotos, ownerId: compressed } }));
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* Sticky Footer */}
            <div className="p-3 sm:p-4 bg-slate-900/95 border-t border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsOutletModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer transition-all"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-6 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-bold force-text-white text-xs shadow-lg cursor-pointer transition-all"
              >
                Simpan Mitra B2B
              </button>
            </div>
          </form>
        </div>
      )}

      {/* e-POD Modal / Field Validation Drawer */}
      {selectedOrderForPod && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <div className="relative w-full sm:max-w-lg max-h-[88vh] bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto my-auto space-y-3 shadow-2xl">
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

      {/* Modal Customer 360° History Search */}
      {selectedOutlet360 && (
        <Customer360HistoryPanel
          outlet={selectedOutlet360}
          liveOrders={orders}
          onClose={() => setSelectedOutlet360(null)}
          onOneClickReorder={handleOneClickReorder}
          onRequestUnlockHold={(target) => {
            setSelectedOutlet360(null);
            setUnlockPendingAmount(0);
            setUnlockPinModalOutlet(target);
          }}
        />
      )}

      {/* PIN Override Modal for Credit Hold */}
      {unlockPinModalOutlet && (
        <CreditHoldUnlockModal
          outlet={unlockPinModalOutlet}
          pendingOrderAmount={unlockPendingAmount}
          onClose={() => {
            setUnlockPinModalOutlet(null);
            setUnlockPendingAmount(0);
          }}
          onUnlocked={(updatedOutlet, actorLabel) => {
            setDistOutlets((prev) =>
              prev.map((o) => (o.id === updatedOutlet.id ? updatedOutlet : o))
            );
            if (selectedDistOutlet?.id === updatedOutlet.id) {
              setSelectedDistOutlet(updatedOutlet);
              setSubmissionWorkflow('direct_po');
            }
            dispatch({
              type: 'ADD_SYSTEM_LOG',
              payload: {
                id: `LOG-CREDIT-${Date.now()}`,
                timestamp: new Date().toLocaleString('id-ID'),
                user: actorLabel,
                role: 'SUPER_ADMIN',
                action: 'CREDIT_HOLD_UNLOCKED',
                category: 'Keamanan',
                details: `Membuka Credit Hold outlet ${updatedOutlet.storeName} (${updatedOutlet.outletCode}) dari modul Kanvaser • Dicatat ke dist_audit_logs`,
                ipAddress: '127.0.0.1',
              },
            });
            showToast(
              `✓ Credit Hold ${updatedOutlet.storeName} dibuka oleh ${actorLabel} & tercatat ke dist_audit_logs!`
            );
            setUnlockPinModalOutlet(null);
            setUnlockPendingAmount(0);
          }}
        />
      )}

      {/* Sticky Bottom Thumb-Zone Action Bar */}
      <div className="absolute bottom-0 left-0 right-0 p-2.5 px-3 bg-slate-900/95 border-t border-slate-800 backdrop-blur-md flex items-center justify-between gap-2 z-20 shadow-[0_-4px_20px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsFleetReportOpen(true)}
            className="px-3 py-2 rounded-full bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white force-text-white font-black text-[11px] sm:text-xs shadow-[0_6px_14px_-4px_rgba(244,63,94,0.55),inset_0_1px_0_rgba(255,255,255,0.3)] cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 text-white force-text-white shrink-0" />
            <span className="text-white force-text-white">Lapor Armada</span>
          </button>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300 truncate">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
            <span>On-Duty</span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'jadwal' ? 'input_order' : 'jadwal')}
          className="px-3.5 py-2 rounded-full pillow text-white force-text-white font-black text-[11px] sm:text-xs cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all whitespace-nowrap shrink-0"
        >
          <span className="text-white force-text-white">
            {activeTab === 'jadwal' ? '+ Order Toko' : '← Ke Jadwal'}
          </span>
        </button>
      </div>

      {/* Modal: Lapor Armada (End-to-end sync -> Manager, SO/SJ & Finance) */}
      <FleetReportModal
        isOpen={isFleetReportOpen}
        onClose={() => setIsFleetReportOpen(false)}
        armadaList={state.armada}
        onUpdateArmada={(updated) => dispatch({ type: 'UPDATE_ARMADA', payload: updated })}
        compressImage={compressImageFile}
        showToast={showToast}
      />
    </div>
  );
};

interface OutletMiniMapProps {
  lat?: number;
  lng?: number;
  onLocationChange: (lat: number, lng: number, addressText: string) => void;
  showToast: (msg: string) => void;
}

const OutletMiniMap: React.FC<OutletMiniMapProps> = ({ lat, lng, onLocationChange, showToast }) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerInstanceRef = useRef<L.Marker | null>(null);

  const currentLat = lat ?? -5.1477;
  const currentLng = lng ?? 119.4327;

  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [currentLat, currentLng],
        zoom: 15,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      const marker = L.marker([currentLat, currentLng], { draggable: true }).addTo(map);

      marker.on('dragend', async () => {
        const pos = marker.getLatLng();
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pos.lat}&lon=${pos.lng}&accept-language=id`);
          const data = await res.json();
          const addr = data.display_name || `Lat: ${pos.lat.toFixed(6)}, Lon: ${pos.lng.toFixed(6)}`;
          onLocationChange(pos.lat, pos.lng, addr);
          showToast('✓ Pin peta dipindahkan & alamat diperbarui!');
        } catch {
          onLocationChange(pos.lat, pos.lng, `Lat: ${pos.lat.toFixed(6)}, Lon: ${pos.lng.toFixed(6)}`);
          showToast('✓ Koordinat pin diperbarui!');
        }
      });

      map.on('click', async (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${e.latlng.lat}&lon=${e.latlng.lng}&accept-language=id`);
          const data = await res.json();
          const addr = data.display_name || `Lat: ${e.latlng.lat.toFixed(6)}, Lon: ${e.latlng.lng.toFixed(6)}`;
          onLocationChange(e.latlng.lat, e.latlng.lng, addr);
          showToast('✓ Lokasi peta dipilih!');
        } catch {
          onLocationChange(e.latlng.lat, e.latlng.lng, `Lat: ${e.latlng.lat.toFixed(6)}, Lon: ${e.latlng.lng.toFixed(6)}`);
          showToast('✓ Koordinat dipilih!');
        }
      });

      mapInstanceRef.current = map;
      markerInstanceRef.current = marker;
    } else {
      const map = mapInstanceRef.current;
      const marker = markerInstanceRef.current;
      if (marker && (marker.getLatLng().lat !== currentLat || marker.getLatLng().lng !== currentLng)) {
        marker.setLatLng([currentLat, currentLng]);
        map.setView([currentLat, currentLng], map.getZoom());
      }
    }
  }, [currentLat, currentLng, onLocationChange, showToast]);

  return (
    <div className="space-y-1.5 mt-2">
      <div 
        ref={mapContainerRef} 
        className="w-full h-[160px] rounded-xl border border-slate-700 overflow-hidden shadow-inner z-10" 
      />
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-slate-400 font-mono">
          Koordinat: {currentLat.toFixed(5)}, {currentLng.toFixed(5)} (Geser pin / klik peta)
        </span>
        <a
          href={`https://www.google.com/maps?q=${currentLat},${currentLng}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-400 hover:underline font-bold flex items-center gap-1"
        >
          <i className="fa-solid fa-map-location-dot"></i> Buka di Google Maps ↗
        </a>
      </div>
    </div>
  );
};


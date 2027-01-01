import React, { useState, useMemo, useEffect } from 'react';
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
  exportCsv,
  printPdfReport,
  createPdfReportPayload,
  formatCurrencyId,
} from '../../utils/financeExport';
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
  Building2,
  KeyRound,
  ShieldAlert,
  History,
  UserCheck,
  RefreshCw,
  AlertCircle,
  Unlock,
  Lock,
  Edit3,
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
    () => getActiveHrdArmadaOptions(state.employees, armadaList, true),
    [state.employees, armadaList]
  );

  // Mini Form State
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(customers[0]?.id || '');
  const [customCustomerName, setCustomCustomerName] = useState<string>(customers[0]?.name || '');
  const [customerAddress, setCustomerAddress] = useState<string>(customers[0]?.address || '');
  const [customerPhone, setCustomerPhone] = useState<string>(customers[0]?.phone || '');
  const [paymentMode, setPaymentMode] = useState<'Tunai' | 'Tempo / Hutang' | 'Transfer'>('Tempo / Hutang');
  const firstAvailableDriverOption = activeDriverOptions.find((o) => !o.isDisabled);
  const [selectedArmadaId, setSelectedArmadaId] = useState<string>(
    firstAvailableDriverOption?.armadaId || firstAvailableDriverOption?.id || ''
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
  const [distPromos, setDistPromos] = useState<DistPromoScheme[]>(() => getCachedPromosSync());

  useEffect(() => {
    let mounted = true;
    const syncPromos = async () => {
      const loaded = await loadDistPromosFromStore();
      if (mounted) setDistPromos(loaded);
    };
    void syncPromos();
    const onPromoUpdate = () => void syncPromos();
    window.addEventListener(DIST_PROMOS_UPDATED_EVENT, onPromoUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_PROMOS_UPDATED_EVENT, onPromoUpdate);
    };
  }, []);

  // Phase 2 State: Master Outlet B2B & Customer 360° Analysis (backed by DistIndexedDBStore)
  const [kepalaTokoTab, setKepalaTokoTab] = useState<'buat_po' | 'antrean_po' | 'master_outlet_360'>('buat_po');
  const [distOutlets, setDistOutlets] = useState<DistOutletProfile[]>([]);
  const [outletSearchQuery, setOutletSearchQuery] = useState<string>('');
  const [outletTierFilter, setOutletTierFilter] = useState<'Semua' | DistOutletTier>('Semua');
  const [onlyMissingRepeat, setOnlyMissingRepeat] = useState<boolean>(false);
  const [quick360Query, setQuick360Query] = useState<string>('');
  const [selectedDistOutletIdForPo, setSelectedDistOutletIdForPo] = useState<string>('');
  const [unlockPinModalOutlet, setUnlockPinModalOutlet] = useState<DistOutletProfile | null>(null);
  const [unlockPendingAmount, setUnlockPendingAmount] = useState<number>(0);
  const [selectedOutlet360, setSelectedOutlet360] = useState<DistOutletProfile | null>(null);
  const [isOutletFormOpen, setIsOutletFormOpen] = useState<boolean>(false);
  const [editingOutletId, setEditingOutletId] = useState<string | null>(null);
  const [outletForm, setOutletForm] = useState<{
    outletCode: string;
    storeName: string;
    ownerName: string;
    phone: string;
    route: string;
    tier: DistOutletTier;
    topDays: number | '';
    creditLimit: number | '';
    fullAddress: string;
    npwpNik: string;
    taxStatus: 'PKP' | 'Non-PKP';
  }>({
    outletCode: '',
    storeName: '',
    ownerName: '',
    phone: '',
    route: '',
    tier: 'Grosir Besar',
    topDays: '',
    creditLimit: '',
    fullAddress: '',
    npwpNik: '',
    taxStatus: 'Non-PKP',
  });

  useEffect(() => {
    let mounted = true;
    const syncOutlets = async () => {
      const loaded = await loadDistOutletsFromStore();
      if (mounted) setDistOutlets(loaded);
    };
    void syncOutlets();
    const handleExternalUpdate = () => {
      void syncOutlets();
    };
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, handleExternalUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, handleExternalUpdate);
    };
  }, []);

  const missingRepeatOutletsCount = useMemo(
    () => distOutlets.filter((o) => getOutletRepeatStatus(o).isMissingRepeat).length,
    [distOutlets]
  );

  const filteredDistOutlets = useMemo(() => {
    const q = outletSearchQuery.toLowerCase().trim();
    return distOutlets.filter((o) => {
      const matchTier = outletTierFilter === 'Semua' || o.tier === outletTierFilter;
      const matchRepeat = !onlyMissingRepeat || getOutletRepeatStatus(o).isMissingRepeat;
      const matchQuery =
        !q ||
        o.storeName.toLowerCase().includes(q) ||
        o.outletCode.toLowerCase().includes(q) ||
        o.ownerName.toLowerCase().includes(q) ||
        o.route.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q);
      return matchTier && matchRepeat && matchQuery;
    });
  }, [distOutlets, outletSearchQuery, outletTierFilter, onlyMissingRepeat]);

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

  const matchedDistOutletForPo = useMemo(() => {
    if (selectedDistOutletIdForPo) {
      const byId = distOutlets.find((o) => o.id === selectedDistOutletIdForPo);
      if (byId) return byId;
    }
    const targetName =
      selectedCustomerId === 'CUSTOM'
        ? customCustomerName
        : customers.find((c) => c.id === selectedCustomerId)?.name || '';
    const norm = targetName.toLowerCase().trim();
    if (!norm) return null;
    return (
      distOutlets.find(
        (o) =>
          o.storeName.toLowerCase().trim() === norm ||
          (customerPhone && o.phone.replace(/\D/g, '') === customerPhone.replace(/\D/g, ''))
      ) || null
    );
  }, [selectedDistOutletIdForPo, distOutlets, selectedCustomerId, customCustomerName, customers, customerPhone]);

  useEffect(() => {
    if (matchedDistOutletForPo) {
      if (matchedDistOutletForPo.topDays === 0) {
        setPaymentMode('Tunai');
      } else {
        setPaymentMode('Tempo / Hutang');
      }
    }
  }, [matchedDistOutletForPo]);

  const handleOpenCreateOutlet = () => {
    const nextIdx = distOutlets.length + 1;
    setEditingOutletId(null);
    setOutletForm({
      outletCode: `OTL-MKS-${String(nextIdx).padStart(3, '0')}`,
      storeName: '',
      ownerName: '',
      phone: '',
      route: '',
      tier: 'Grosir Besar',
      topDays: '',
      creditLimit: '',
      fullAddress: '',
      npwpNik: '',
      taxStatus: 'Non-PKP',
    });
    setIsOutletFormOpen(true);
  };

  const handleOpenEditOutlet = (outlet: DistOutletProfile) => {
    setEditingOutletId(outlet.id);
    setOutletForm({
      outletCode: outlet.outletCode,
      storeName: outlet.storeName,
      ownerName: outlet.ownerName,
      phone: outlet.phone,
      route: outlet.route,
      tier: outlet.tier,
      topDays: outlet.topDays,
      creditLimit: outlet.creditLimit,
      fullAddress: outlet.fullAddress || '',
      npwpNik: outlet.npwpNik || '',
      taxStatus: outlet.taxStatus || 'Non-PKP',
    });
    setIsOutletFormOpen(true);
  };

  const handleSaveOutletProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outletForm.storeName.trim()) {
      showNotification('⚠️ Nama Toko / Outlet wajib diisi!');
      return;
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
          route: outletForm.route.trim() || existing.route,
          tier: outletForm.tier,
          topDays: outletForm.topDays === '' ? 14 : Math.max(0, Number(outletForm.topDays) || 0),
          creditLimit: outletForm.creditLimit === '' ? 10000000 : Math.max(0, Number(outletForm.creditLimit) || 0),
          fullAddress: outletForm.fullAddress.trim(),
          npwpNik: outletForm.npwpNik.trim(),
          taxStatus: outletForm.taxStatus,
        }
      : {
          id: `OUT-${Date.now().toString().slice(-5)}`,
          outletCode: outletForm.outletCode.trim() || `OTL-${Date.now().toString().slice(-4)}`,
          storeName: outletForm.storeName.trim(),
          ownerName: outletForm.ownerName.trim() || 'Pemilik Toko',
          phone: outletForm.phone.trim() || '-',
          route: outletForm.route.trim() || 'Jalur Umum',
          tier: outletForm.tier,
          topDays: outletForm.topDays === '' ? 14 : Math.max(0, Number(outletForm.topDays) || 0),
          creditLimit: outletForm.creditLimit === '' ? 10000000 : Math.max(0, Number(outletForm.creditLimit) || 0),
          fullAddress: outletForm.fullAddress.trim(),
          npwpNik: outletForm.npwpNik.trim(),
          taxStatus: outletForm.taxStatus,
          openInvoiceBalance: 0,
          unbilledDoValue: 0,
          openSoValue: 0,
          pendingGiroValue: 0,
          pendingQrisSettlement: 0,
          unappliedCreditNotes: 0,
          bouncedGiroCount: 0,
          oldestOverdueDays: 0,
          isCreditHold: false,
          lastOrderDate: 'Baru Terdaftar',
          lastOrderTimestamp: Date.now(),
          avgPaymentDays: 0,
          repeatCycleDays: 7,
          purchaseHistorySummary: 'Outlet B2B baru terdaftar (belum ada riwayat order)',
          previousSkuPurchases: [],
          returnHistorySummary: 'Tidak ada retur',
          returnHistoryItems: [],
        };

    await saveDistOutletToStore(record);
    await logDistAuditToStore(
      'Kepala Toko',
      editingOutletId ? 'UPDATE_OUTLET_PROFILE' : 'CREATE_OUTLET_PROFILE',
      `${editingOutletId ? 'Memperbarui' : 'Mendaftarkan'} Outlet B2B ${record.storeName} (${record.tier}, TOP ${record.topDays} hari, Plafon Rp ${record.creditLimit.toLocaleString('id-ID')})`,
      record.id
    );
    const reloaded = await loadDistOutletsFromStore();
    setDistOutlets(reloaded);
    setIsOutletFormOpen(false);
    showNotification(
      `✓ Outlet B2B "${record.storeName}" (${record.tier}) tersimpan ke DistIndexedDBStore!`
    );
  };

  const handleOneClickReorder = (outlet: DistOutletProfile) => {
    const prevPurchases = getEffectiveOutletSkuPurchases(outlet, orders);
    const rebuiltCart: CartItem[] = [];

    prevPurchases.forEach((rec) => {
      const matchedProd =
        allProducts.find(
          (p) =>
            p.id === rec.productId ||
            (p.sku && p.sku.toLowerCase() === rec.sku.toLowerCase()) ||
            p.name.toLowerCase().includes(rec.productName.toLowerCase().slice(0, 12))
        ) || null;
      if (matchedProd) {
        rebuiltCart.push({ product: matchedProd, qty: Math.max(1, rec.qty) });
      }
    });

    if (rebuiltCart.length === 0 && allProducts[0]) {
      const sampleProd = allProducts[0];
      const sampleProd2 = allProducts[1] || sampleProd;
      rebuiltCart.push({ product: sampleProd, qty: 25 });
      if (sampleProd2 && sampleProd2.id !== sampleProd.id) {
        rebuiltCart.push({ product: sampleProd2, qty: 15 });
      }
    }

    setCartItems(rebuiltCart);
    setSelectedDistOutletIdForPo(outlet.id);
    const matchedCustomer = customers.find(
      (c) => c.name.toLowerCase().trim() === outlet.storeName.toLowerCase().trim()
    );
    if (matchedCustomer) {
      setSelectedCustomerId(matchedCustomer.id);
      setCustomCustomerName(matchedCustomer.name);
      setCustomerAddress(matchedCustomer.address);
      setCustomerPhone(matchedCustomer.phone);
    } else {
      setSelectedCustomerId('CUSTOM');
      setCustomCustomerName(outlet.storeName);
      setCustomerAddress(outlet.route);
      setCustomerPhone(outlet.phone);
    }
    setKepalaTokoTab('buat_po');
    showNotification(
      `✓ One-Click Reorder (${rebuiltCart.length} SKU riwayat sebelumnya) untuk ${outlet.storeName} dimuat ke keranjang PO!`
    );
  };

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

      const matchedOut = distOutlets.find((o) => o.id === selectedDistOutletIdForPo);
      const baseTierPrice = matchedOut
        ? getProductPriceForDistTier(item.product, matchedOut.tier)
        : item.product.b2bPrice ||
          item.product.priceToko ||
          item.product.pricePangkalan ||
          item.product.priceRetail ||
          19000;
      const { price } = getEffectiveOutletSkuPrice(
        matchedOut?.id,
        item.product,
        baseTierPrice
      );
      grandTotalAmount += price * item.qty;
    });

    return { totalItems, totalGallons, totalKoli, grandTotalAmount };
  }, [cartItems, distOutlets, selectedDistOutletIdForPo]);

  const soPromoEvaluation = useMemo(() => {
    const matchedOut = distOutlets.find((o) => o.id === selectedDistOutletIdForPo);
    const evalBasket = cartItems.map((it) => {
      const baseTierPrice = matchedOut
        ? getProductPriceForDistTier(it.product, matchedOut.tier)
        : it.product.b2bPrice ||
          it.product.priceToko ||
          it.product.pricePangkalan ||
          it.product.priceRetail ||
          19000;
      const { price } = getEffectiveOutletSkuPrice(matchedOut?.id, it.product, baseTierPrice);
      return {
        productId: it.product.id,
        name: it.product.name,
        qty: it.qty,
        unitPrice: price,
        subtotal: price * it.qty,
      };
    });
    return evaluateTradePromosForBasket(evalBasket, distPromos, allProducts);
  }, [cartItems, distOutlets, selectedDistOutletIdForPo, distPromos, allProducts]);

  // Create Order Submission & Update Status Directly: PO Toko Terverifikasi
  const handleSubmitNewOrder = async (targetAction: 'kirim-armada' | 'teruskan-kasir') => {
    if (cartItems.length === 0) {
      showNotification('⚠️ Keranjang belanja order masih kosong!');
      return;
    }

    // Validasi ketersediaan stok Siap Jual (Available = Fisik - Allocated) tanpa memotong stok fisik
    for (const item of cartItems) {
      const liveProd = allProducts.find((p) => p.id === item.product.id) || item.product;
      const available = liveProd.availableStock ?? Math.max(0, liveProd.stock - (liveProd.allocatedStock || 0));
      if (item.qty > available) {
        showNotification(
          `⚠️ Qty ${liveProd.name} (${item.qty}) melebihi Stok Siap Jual (${available}). Kurangi qty atau tunggu inbound batch!`
        );
        return;
      }
    }

    const netOrderAmount =
      soPromoEvaluation.totalDiscountRp > 0
        ? soPromoEvaluation.finalNetTotalRp
        : cartTotals.grandTotalAmount;

    if (paymentMode !== 'Tunai' && matchedDistOutletForPo) {
      const { outlet: syncedOutlet, evaluation } = await syncOutletAutoCreditHold(
        matchedDistOutletForPo,
        netOrderAmount,
        'Kepala Toko (Kontrol Kredit Anti-Double Counting)'
      );
      if (evaluation.isHold) {
        const reloaded = await loadDistOutletsFromStore();
        setDistOutlets(reloaded);
        setUnlockPendingAmount(netOrderAmount);
        setUnlockPinModalOutlet(syncedOutlet);
        showNotification(
          `🔒 CREDIT HOLD AKTIF untuk ${syncedOutlet.storeName}! ${evaluation.reasons[0] || 'Butuh otorisasi PIN Owner / Super Admin.'}`
        );
        return;
      }
    }

    const availableDriverOptions = activeDriverOptions.filter((a) => !a.isDisabled);
    const selectedOpt =
      availableDriverOptions.find(
        (a) => a.id === selectedArmadaId || a.armadaId === selectedArmadaId
      ) || availableDriverOptions[0];
    const assignedDriverName = selectedOpt ? selectedOpt.driverName : 'Pak Bambang Sukoco';
    const customerDisplayName =
      matchedDistOutletForPo && selectedDistOutletIdForPo
        ? matchedDistOutletForPo.storeName
        : selectedCustomerId === 'CUSTOM'
        ? customCustomerName || 'Mitra Toko Baru'
        : customers.find((c) => c.id === selectedCustomerId)?.name || 'Toko Mitra Grosir';

    const orderId = `ORD-${Date.now().toString().slice(-5)}`;
    const itemsDescription = cartItems
      .map((it) => `${it.qty} ${it.product.mainUnit || it.product.unit || 'Dus'} ${it.product.name}`)
      .join(', ');

    const orderItemsStructured = cartItems.map((it) => {
      const baseTierPrice = matchedDistOutletForPo
        ? getProductPriceForDistTier(it.product, matchedDistOutletForPo.tier)
        : it.product.b2bPrice ||
          it.product.priceToko ||
          it.product.pricePangkalan ||
          it.product.priceRetail ||
          19000;
      const { price } = getEffectiveOutletSkuPrice(
        matchedDistOutletForPo?.id,
        it.product,
        baseTierPrice
      );
      return {
        productId: it.product.id,
        productName: it.product.name,
        qty: it.qty,
        unit: it.product.mainUnit || it.product.unit || 'Dus',
        price,
        subtotal: price * it.qty,
      };
    });

    // 1. Kunci Kuota Promo di Trade Promotion Engine (tanpa double-counting saat faktur terbit)
    const promoLock = await reservePromoQuotaForSalesOrder({
      orderId,
      items: orderItemsStructured.map((it) => ({
        productId: it.productId,
        name: it.productName,
        qty: it.qty,
        unitPrice: it.price,
        subtotal: it.subtotal,
      })),
      products: allProducts,
      actor: 'Kepala Toko (O2C SO Lock)',
    });

    // 2. Kontrol Barang Keluar: Status Awal = 'PO Toko Terverifikasi'
    // Stok fisik belum dipotong (status SKU masuk Allocated/Ter-booking), antrean muat ke Gudang & Kasir
    const deliveryStatus: OrderItem['deliveryStatus'] = 'PO Toko Terverifikasi';

    const newOrder: OrderItem = {
      id: orderId,
      salesOrderId: orderId,
      customerName: customerDisplayName,
      customerType: 'Toko Kelontong',
      residentialDetail: matchedDistOutletForPo?.route || customerAddress,
      deliveryAddress: matchedDistOutletForPo?.route || customerAddress,
      phone: matchedDistOutletForPo?.phone || customerPhone,
      items: itemsDescription,
      orderItems: orderItemsStructured,
      totalGalon: cartTotals.totalGallons,
      totalKoli: cartTotals.totalKoli,
      totalAmount: netOrderAmount,
      paymentStatus: paymentMode === 'Tunai' ? 'Lunas' : 'Tempo / Hutang',
      paymentMethod: paymentMode,
      deliveryStatus,
      status: deliveryStatus,
      driver: assignedDriverName,
      assignedDriverId: selectedOpt?.employeeId,
      vehicleId: selectedOpt?.armadaId,
      vehiclePlate: selectedOpt?.plateNumber,
      allocatedQtyApplied: false,
      stockDeductedOnDispatch: false,
      armadaLoadApplied: false,
      isKasirSettled: false,
      lockedPromoCodes: promoLock.lockedPromoCodes,
      lockedPromoDiscountRp: promoLock.lockedDiscountRp,
      lockedPromoBonusRp: promoLock.lockedBonusRp,
      lockedPrincipalClaimRp: promoLock.lockedPrincipalClaimRp,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      orderNotes: orderNotes ? `[PO Toko Terverifikasi] ${orderNotes}` : '[PO Toko Terverifikasi]',
    };

    if (onAddOrder) {
      onAddOrder(newOrder, false);
    } else {
      dispatch({ type: 'ADD_DELIVERY_NOTE', payload: newOrder });
    }

    // 3. Simpan Sales Order B2B ke dist_sales_orders
    await createAndPersistSalesOrderRecord({
      order: newOrder,
      customerId: matchedDistOutletForPo?.id || selectedCustomerId,
      lockedPromoCodes: promoLock.lockedPromoCodes,
      lockedDiscountRp: promoLock.lockedDiscountRp,
      lockedBonusRp: promoLock.lockedBonusRp,
      lockedPrincipalClaimRp: promoLock.lockedPrincipalClaimRp,
      createdBy: 'Kepala Toko',
    });

    if (matchedDistOutletForPo && paymentMode !== 'Tunai') {
      const updatedOutlet: DistOutletProfile = {
        ...matchedDistOutletForPo,
        openSoValue: (matchedDistOutletForPo.openSoValue || 0) + netOrderAmount,
        lastOrderDate: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }),
        lastOrderTimestamp: Date.now(),
      };
      await saveDistOutletToStore(updatedOutlet);
      await syncOutletAutoCreditHold(updatedOutlet, 0, 'Kepala Toko (Pasca Penerbitan SO)');
      const reloaded = await loadDistOutletsFromStore();
      setDistOutlets(reloaded);
    }

    if (targetAction === 'teruskan-kasir' && onTransferToKasir) {
      onTransferToKasir(newOrder);
    }

    const promoSuffix =
      promoLock.lockedPromoCodes.length > 0
        ? ` & Kuota Promo [${promoLock.lockedPromoCodes.join(', ')}] terkunci`
        : '';

    showNotification(
      `✓ SO #${orderId} (${customerDisplayName}) diterbitkan [PO Toko Terverifikasi]! Alokasi stok${promoSuffix} terkunci tanpa memotong stok fisik ganda; siap di-Picking FEFO oleh Kepala Gudang.`
    );

    // Reset keranjang
    setCartItems([]);
    setOrderNotes('');
  };

  // =========================================================================
  // STATE: SPLIT KANAN - STATUS PENGIRIMAN & ARMADA MULTI-DROP
  // =========================================================================
  const [selectedRouteStatus, setSelectedRouteStatus] = useState<'Semua' | 'PO Toko Terverifikasi' | 'Dalam Pengiriman' | 'Terkirim' | 'Diproses'>('Semua');

  const poTokoVerifiedOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' ||
          o.deliveryStatus === 'PO Toko Terverifikasi' ||
          o.status === 'PO Toko Terverifikasi' ||
          (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser'))
      ),
    [orders]
  );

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
    const rate = total > 0 ? Math.round((delivered / total) * 100) : 0;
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
                Sales Order &amp; Distribusi B2B
              </h1>
              {kepalaTokoTab === 'buat_po' && (
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                  Dual-Panel Split Hub
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              {kepalaTokoTab === 'buat_po'
                ? 'Integrasi sinkron: Pemesanan Grosir & Katalog B2B (Kiri) bersandingan dengan Live Tracking Rute Multi-Drop (Kanan).'
                : kepalaTokoTab === 'antrean_po'
                ? 'Manajemen verifikasi Sales Order & pemantauan pengiriman pesanan lapangan.'
                : 'Pengelolaan direktori pelanggan B2B, analisis perilaku repeat order, dan kontrol kredit.'}
            </p>
          </div>
        </div>

        {/* Global Action Shortcuts */}
        <div className="flex items-center gap-2">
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

      {/* PHASE 2 SUB-TAB NAVIGATION */}
      <div className="flex items-center gap-2 shrink-0 px-1">
        <button
          onClick={() => setKepalaTokoTab('buat_po')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
            kepalaTokoTab === 'buat_po'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 border border-slate-700/80'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Buat SO &amp; Keranjang</span>
        </button>
        <button
          onClick={() => setKepalaTokoTab('antrean_po')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
            kepalaTokoTab === 'antrean_po'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 border border-slate-700/80'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Antrean SO ({poTokoVerifiedOrders.length})</span>
        </button>
        <button
          onClick={() => setKepalaTokoTab('master_outlet_360')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
            kepalaTokoTab === 'master_outlet_360'
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 border border-slate-700/80'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Master Outlet &amp; Customer 360°</span>
          {missingRepeatOutletsCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[9.5px] font-mono font-black bg-amber-500 text-slate-950">
              {missingRepeatOutletsCount} Alert
            </span>
          )}
        </button>
      </div>

      {kepalaTokoTab === 'master_outlet_360' && (
        <div className="flex-1 min-h-0 flex flex-col rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950/90 p-4 gap-4 shadow-2xl">
          {/* Top Search & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 p-3 rounded-xl border border-slate-800">
            <div className="flex items-center gap-2 flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-cyan-400" />
              <input
                type="text"
                value={outletSearchQuery}
                onChange={(e) => setOutletSearchQuery(e.target.value)}
                placeholder="Cari berdasarkan Nama Toko, Kode Outlet, Pemilik, Rute, atau No. HP..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={outletTierFilter}
                onChange={(e) => setOutletTierFilter(e.target.value as 'Semua' | DistOutletTier)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="Semua">Semua Tier</option>
                {DIST_OUTLET_TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {tier}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setOnlyMissingRepeat((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                  onlyMissingRepeat
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/40 hover:bg-amber-500/20'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Missing Repeat ({missingRepeatOutletsCount})</span>
              </button>
              <span className="text-xs font-mono text-cyan-300 px-3 py-1.5 bg-cyan-500/10 border border-cyan-500/30 rounded-lg">
                Total: {filteredDistOutlets.length} Outlet
              </span>
              <button
                type="button"
                onClick={handleOpenCreateOutlet}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-[0_0_12px_rgba(16,185,129,0.35)]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Tambah Outlet B2B</span>
              </button>
            </div>
          </div>

          {/* Outlets Table / Cards */}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3">
            {filteredDistOutlets.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs">
                Tidak ada outlet B2B yang cocok dengan kriteria pencarian Anda.
              </div>
            ) : (
              filteredDistOutlets.map((outlet) => {
                const breakdown = getCreditExposureBreakdown(outlet);
                const holdEval = getCreditHoldEvaluation(outlet);
                const exposure = breakdown.totalExposure;
                const isHold = holdEval.isHold;
                const repeatInfo = getOutletRepeatStatus(outlet);
                const payPerf = getOutletPaymentPerformance(outlet);

                return (
                  <div
                    key={outlet.id}
                    className={`rounded-xl border p-3.5 transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                      isHold
                        ? 'bg-rose-950/20 border-rose-500/60 shadow-[0_0_15px_rgba(244,63,94,0.15)]'
                        : 'bg-slate-900/70 border-slate-800 hover:border-cyan-500/40'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700 font-bold">
                          {outlet.outletCode}
                        </span>
                        <h3 className="text-sm font-extrabold text-white">{outlet.storeName}</h3>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 font-semibold">
                          {outlet.tier}
                        </span>
                        {isHold && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold flex items-center gap-1 animate-pulse">
                            <ShieldAlert className="w-3 h-3" />
                            <span>CREDIT HOLD</span>
                          </span>
                        )}
                        {holdEval.hasActiveOverride && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold flex items-center gap-1">
                            <Unlock className="w-3 h-3" />
                            <span>OVERRIDE ({outlet.holdOverrideBy})</span>
                          </span>
                        )}
                        {repeatInfo.isMissingRepeat && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" />
                            <span>Missing Repeat Order ({repeatInfo.daysSinceLastOrder}h / siklus {repeatInfo.repeatCycleDays}h)</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                        <span>Pemilik: <b className="text-white">{outlet.ownerName}</b></span>
                        <span>Telp: <b className="text-cyan-300">{outlet.phone}</b></span>
                        <span>Rute: <b className="text-slate-200">{outlet.route}</b></span>
                        <span>TOP: <b className="text-amber-300">{outlet.topDays} Hari</b> (Grace: {holdEval.gracePeriodDays}h)</span>
                      </div>

                      {holdEval.reasons.length > 0 && isHold && (
                        <div className="text-[10.5px] text-rose-300 font-semibold">
                          ⚠️ Pemicu Hold: {holdEval.reasons.join(' • ')}
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1 bg-slate-950/60 p-2 rounded-lg border border-slate-800 text-[11px]">
                        <div>
                          <span className="text-slate-400 block text-[10px]">Plafon Kredit:</span>
                          <b className="text-white font-mono">Rp {outlet.creditLimit.toLocaleString('id-ID')}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Credit Exposure (Anti-Double):</span>
                          <b className={`font-mono ${exposure > outlet.creditLimit ? 'text-rose-400 font-black' : 'text-cyan-400'}`}>
                            Rp {exposure.toLocaleString('id-ID')}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Rata-rata Bayar vs TOP:</span>
                          <b className={`font-mono ${payPerf.isLate ? 'text-rose-400' : 'text-emerald-400'}`}>
                            {payPerf.avgPaymentDays}h vs {payPerf.topDays}h
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Komponen Exposure:</span>
                          <b className="text-slate-200 font-mono text-[9.5px]">
                            Inv {(breakdown.openInvoiceBalance / 1e6).toFixed(2)} + DO {(breakdown.unbilledDoValue / 1e6).toFixed(2)} + SO {(breakdown.openSoValue / 1e6).toFixed(2)} + Giro/Q {((breakdown.pendingGiroValue + breakdown.pendingQrisSettlement) / 1e6).toFixed(2)} - CN {(breakdown.unappliedCreditNotes / 1e6).toFixed(2)}jt
                          </b>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleOpenEditOutlet(outlet)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition flex items-center gap-1"
                        title="Edit Tier, TOP & Plafon Kredit"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        onClick={() => setSelectedOutlet360(outlet)}
                        className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>Customer 360°</span>
                      </button>

                      <button
                        onClick={() => handleOneClickReorder(outlet)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>One-Click Reorder</span>
                      </button>

                      {isHold && (
                        <button
                          onClick={() => {
                            setUnlockPendingAmount(0);
                            setUnlockPinModalOutlet(outlet);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-black transition flex items-center gap-1.5 shadow-[0_0_12px_rgba(244,63,94,0.4)]"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Buka Hold (PIN)</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {kepalaTokoTab === 'buat_po' && (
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

              {/* Quick Customer 360° Search Bar inside Buat PO */}
              <div className="relative">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-cyan-400" />
                  <input
                    type="text"
                    value={quick360Query}
                    onChange={(e) => setQuick360Query(e.target.value)}
                    placeholder="Cari Cepat 360° Outlet (Nama Toko, Kode, Pemilik, Rute, atau No. HP)..."
                    className="w-full bg-slate-950/90 border border-cyan-500/30 rounded-lg pl-8 pr-7 py-1.5 text-[11px] text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400"
                  />
                  {quick360Query && (
                    <button
                      type="button"
                      onClick={() => setQuick360Query('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 hover:text-white"
                    >
                      ✕
                    </button>
                  )}
                </div>
                {quick360Matches.length > 0 && (
                  <div className="mt-1.5 rounded-xl bg-slate-950 border border-cyan-500/40 divide-y divide-slate-800 shadow-xl overflow-hidden">
                    {quick360Matches.map((outlet) => {
                      const repeatInfo = getOutletRepeatStatus(outlet);
                      return (
                        <div
                          key={outlet.id}
                          className="p-2 flex items-center justify-between gap-2 text-[11px] hover:bg-slate-900/90"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[9.5px] text-cyan-300 font-bold">
                                {outlet.outletCode}
                              </span>
                              <span className="font-bold text-white truncate">{outlet.storeName}</span>
                              {repeatInfo.isMissingRepeat && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                                  Missing Repeat
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {outlet.ownerName} • {outlet.phone} • {outlet.route}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedOutlet360(outlet);
                                setQuick360Query('');
                              }}
                              className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold cursor-pointer"
                            >
                              360°
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                handleOneClickReorder(outlet);
                                setQuick360Query('');
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-black cursor-pointer"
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
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const picked = activeDriverOptions.find(
                        (opt) => (opt.armadaId || opt.id) === nextId
                      );
                      if (picked?.isDisabled) return;
                      setSelectedArmadaId(nextId);
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    {activeDriverOptions.length === 0 ? (
                      <option value="">Tidak ada supir aktif Hadir di HRD</option>
                    ) : (
                      activeDriverOptions.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.armadaId || opt.id}
                          disabled={Boolean(opt.isDisabled)}
                        >
                          {opt.label}{' '}
                          {opt.isDisabled
                            ? `[Nonaktif · ${opt.disabledReason || 'Servis / Bengkel'}]`
                            : '[Hadir]'}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Ketentuan Pembayaran (Read-Only Sesuai Manager) */}
                <div>
                  <label className="block text-[10px] font-medium text-slate-300 mb-1">
                    Ketentuan Pembayaran (Manager Credit Profile):
                  </label>
                  <div className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-cyan-300 font-bold flex items-center justify-between">
                    <span>
                      {matchedDistOutletForPo
                        ? matchedDistOutletForPo.topDays === 0
                          ? 'COD / Tunai (TOP 0 Hari)'
                          : `Net ${matchedDistOutletForPo.topDays} Hari (TOP Sesuai Manager)`
                        : 'COD / Tunai (Default)'}
                    </span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                      Manager Locked
                    </span>
                  </div>
                </div>
              </div>

              {/* Alamat & Telepon ringkas + Kontrol Kredit Outlet B2B */}
              <div className="flex items-center gap-2 text-[10px] text-slate-400 pt-1">
                <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="truncate">{matchedDistOutletForPo?.route || customerAddress || 'Alamat toko terdaftar'}</span>
                <span className="text-slate-600">•</span>
                <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="font-mono">{matchedDistOutletForPo?.phone || customerPhone || '-'}</span>
              </div>

              <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-bold text-cyan-300">
                    Profil Kontrol Kredit Outlet (Anti-Double Counting):
                  </label>
                  <select
                    value={matchedDistOutletForPo?.id || ''}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedDistOutletIdForPo(id);
                      const found = distOutlets.find((o) => o.id === id);
                      if (found) {
                        setSelectedCustomerId('CUSTOM');
                        setCustomCustomerName(found.storeName);
                        setCustomerAddress(found.route);
                        setCustomerPhone(found.phone);
                      }
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-white max-w-[230px] focus:outline-none focus:border-cyan-400"
                  >
                    <option value="">-- Otomatis / Pilih Outlet B2B --</option>
                    {distOutlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        [{o.outletCode}] {o.storeName} {isOutletOnCreditHold(o) ? '🔒 HOLD' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {matchedDistOutletForPo && (() => {
                  const pendingVal = paymentMode === 'Tunai' ? 0 : cartTotals.grandTotalAmount;
                  const ev = getCreditHoldEvaluation(matchedDistOutletForPo, pendingVal);
                  const br = getCreditExposureBreakdown(matchedDistOutletForPo);
                  return (
                    <div
                      className={`p-2 rounded-lg border text-[10px] space-y-1 ${
                        ev.isHold && paymentMode !== 'Tunai'
                          ? 'bg-rose-950/30 border-rose-500/60 text-rose-200'
                          : 'bg-slate-950/80 border-cyan-500/30 text-cyan-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap font-mono">
                        <span>
                          Exposure Saat Ini: <b>Rp {br.totalExposure.toLocaleString('id-ID')}</b> + Order Baru:{' '}
                          <b>Rp {pendingVal.toLocaleString('id-ID')}</b> ={' '}
                          <b className={ev.isOverLimit ? 'text-rose-400' : 'text-emerald-300'}>
                            Rp {ev.projectedExposure.toLocaleString('id-ID')}
                          </b>{' '}
                          / Plafon Rp {ev.creditLimit.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-slate-400 font-mono">
                        Formula: Inv {br.openInvoiceBalance.toLocaleString('id-ID')} + DO {br.unbilledDoValue.toLocaleString('id-ID')} + SO {br.openSoValue.toLocaleString('id-ID')} + Giro {br.pendingGiroValue.toLocaleString('id-ID')} + QRIS {br.pendingQrisSettlement.toLocaleString('id-ID')} - CN {br.unappliedCreditNotes.toLocaleString('id-ID')}
                      </div>
                      {ev.isHold && paymentMode !== 'Tunai' && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-rose-500/30">
                          <span className="font-bold text-rose-300">
                            🔒 CREDIT HOLD: {ev.reasons[0]}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUnlockPendingAmount(cartTotals.grandTotalAmount);
                              setUnlockPinModalOutlet(matchedDistOutletForPo);
                            }}
                            className="px-2 py-0.5 rounded bg-rose-500 hover:bg-rose-400 text-slate-950 font-black text-[9.5px] shrink-0 cursor-pointer"
                          >
                            Buka Hold (PIN)
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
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
                const selectedOutletObj = distOutlets.find((o) => o.id === selectedDistOutletIdForPo);
                const baseTierPrice = selectedOutletObj
                  ? getProductPriceForDistTier(product, selectedOutletObj.tier)
                  : product.b2bPrice ||
                    product.priceToko ||
                    product.pricePangkalan ||
                    product.priceRetail ||
                    19000;
                const { price } = getEffectiveOutletSkuPrice(
                  selectedOutletObj?.id,
                  product,
                  baseTierPrice
                );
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
                    const selectedOutletObj = distOutlets.find((o) => o.id === selectedDistOutletIdForPo);
                    const baseTierPrice = selectedOutletObj
                      ? getProductPriceForDistTier(item.product, selectedOutletObj.tier)
                      : item.product.b2bPrice ||
                        item.product.priceToko ||
                        item.product.pricePangkalan ||
                        19000;
                    const { price } = getEffectiveOutletSkuPrice(
                      selectedOutletObj?.id,
                      item.product,
                      baseTierPrice
                    );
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

              {/* Promo Quota & Stock Allocation Lock Preview */}
              {cartItems.length > 0 && (
                <div className="p-2 rounded-lg bg-slate-950/75 border border-emerald-500/30 text-[10.5px] space-y-1">
                  <div className="flex items-center justify-between text-emerald-300 font-bold">
                    <span>🔒 Lock Alokasi Stok SO (Tanpa Potong Fisik Ganda)</span>
                    <span className="font-mono text-cyan-300">{cartTotals.totalItems} Unit</span>
                  </div>
                  {soPromoEvaluation.appliedPromos.length > 0 ? (
                    <div className="space-y-0.5 border-t border-slate-800/80 pt-1">
                      <div className="flex items-center justify-between text-amber-300 font-bold">
                        <span>🎟️ Promo Terkunci ({soPromoEvaluation.appliedPromos.map((l) => l.promo.code).join(' + ')}):</span>
                        <span className="font-mono">
                          {soPromoEvaluation.totalDiscountRp > 0
                            ? `-Rp ${soPromoEvaluation.totalDiscountRp.toLocaleString('id-ID')}`
                            : `Bonus Rp ${soPromoEvaluation.totalBonusValueRp.toLocaleString('id-ID')}`}
                        </span>
                      </div>
                      <p className="text-[9.5px] text-slate-400">
                        Kuota budget promo otomatis di-reserve saat SO terbit &amp; dialihkan ke faktur tanpa klaim ganda.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[9.5px] text-slate-400">
                      Stok fisik gudang hanya akan terpotong sekali saat Kepala Gudang melakukan Picking FEFO &amp; terbit Surat Jalan.
                    </p>
                  )}
                </div>
              )}

              {/* Total Tagihan & Action Buttons */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">
                    {soPromoEvaluation.totalDiscountRp > 0 ? 'Total Nett Pasca-Promo:' : 'Total Nilai Pesanan:'}
                  </span>
                  <div className="text-right">
                    {soPromoEvaluation.totalDiscountRp > 0 && (
                      <div className="text-[10px] font-mono text-slate-500 line-through">
                        Rp {cartTotals.grandTotalAmount.toLocaleString('id-ID')}
                      </div>
                    )}
                    <span className="text-base font-black font-mono text-cyan-300 drop-shadow-[0_0_8px_rgba(6,182,212,0.5)]">
                      Rp {(soPromoEvaluation.totalDiscountRp > 0 ? soPromoEvaluation.finalNetTotalRp : cartTotals.grandTotalAmount).toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    disabled={cartItems.length === 0}
                    onClick={() => handleSubmitNewOrder('kirim-armada')}
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 hover:from-cyan-400 hover:to-teal-300 disabled:opacity-40 text-slate-950 text-xs font-black transition flex items-center justify-center gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.4)] cursor-pointer"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>✓ Terbitkan SO (Armada / Ekspedisi)</span>
                  </button>

                  <button
                    disabled={cartItems.length === 0}
                    onClick={() => handleSubmitNewOrder('teruskan-kasir')}
                    className="w-full py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 disabled:opacity-40 text-purple-300 border border-purple-500/40 text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-[0_0_12px_rgba(139,92,246,0.25)] cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>✓ Terbitkan SO (Tunai/COD)</span>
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
                      {tab === 'PO Toko Terverifikasi' ? 'SO Terverifikasi' : tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {deliveryOrders.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-500">
                    Tidak ada pesanan toko dengan status &quot;{selectedRouteStatus === 'PO Toko Terverifikasi' ? 'SO Terverifikasi' : selectedRouteStatus}&quot;.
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
      )}

      {kepalaTokoTab === 'antrean_po' && (
        <div className="flex-1 min-h-0 flex flex-col rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950/90 p-4 gap-4 shadow-2xl">
          <div className="flex items-center justify-between bg-slate-900/80 p-3 rounded-xl border border-slate-800">
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                Antrean Draft PO Kanvaser &amp; Verifikasi Pesanan ({orders.length})
              </h3>
              <p className="text-xs text-slate-400">Kelola persetujuan PO lapangan dan pantau progres pengiriman multi-drop.</p>
            </div>
            <span className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold rounded-lg">
              {orders.filter(o => o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' || (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser'))).length} Menunggu Persetujuan
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-3">
            {orders.filter(o => o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' || (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser'))).length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs">
                Tidak ada antrean draft PO Kanvaser yang memerlukan verifikasi saat ini.
              </div>
            ) : (
              orders
                .filter(o => o.deliveryStatus === 'MENUNGGU_APPROVAL_ADMIN' || (o.orderNotes && o.orderNotes.includes('Draft PO Kanvaser')))
                .map((draftOrd) => (
                  <div key={draftOrd.id} className="p-4 rounded-xl bg-slate-900 border border-amber-500/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-md">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-300">#{draftOrd.id}</span>
                        <span className="text-sm font-black text-white">{draftOrd.customerName}</span>
                        <span className="text-xs text-slate-400 font-mono">({draftOrd.phone || '0812xxxx'})</span>
                      </div>
                      <p className="text-xs text-slate-300 font-mono">{draftOrd.items || `${draftOrd.totalGalon || 10} Galon`}</p>
                      <p className="text-xs text-amber-400/90 font-mono">Nilai: Rp {draftOrd.totalAmount.toLocaleString('id-ID')} • Catatan: {draftOrd.orderNotes || 'Draft PO Lapangan'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const evalItems =
                          draftOrd.orderItems && draftOrd.orderItems.length > 0
                            ? draftOrd.orderItems.map((it) => ({
                                productId: it.productId,
                                name: it.productName,
                                qty: it.qty,
                                unitPrice: it.price,
                                subtotal: it.subtotal,
                              }))
                            : [];
                        const promoLock =
                          evalItems.length > 0
                            ? await reservePromoQuotaForSalesOrder({
                                orderId: draftOrd.id,
                                items: evalItems,
                                products: allProducts,
                                actor: 'Kepala Toko (Approval Draft SO)',
                              })
                            : {
                                lockedPromoCodes: [],
                                lockedDiscountRp: 0,
                                lockedBonusRp: 0,
                                lockedPrincipalClaimRp: 0,
                              };

                        await createAndPersistSalesOrderRecord({
                          order: draftOrd,
                          customerId: draftOrd.customerName,
                          lockedPromoCodes: promoLock.lockedPromoCodes,
                          lockedDiscountRp: promoLock.lockedDiscountRp,
                          lockedBonusRp: promoLock.lockedBonusRp,
                          lockedPrincipalClaimRp: promoLock.lockedPrincipalClaimRp,
                          createdBy: 'Kepala Toko (Verifikasi Draft PO)',
                        });

                        dispatch({
                          type: 'UPDATE_DELIVERY_STATUS',
                          payload: { orderId: draftOrd.id, status: 'PO Toko Terverifikasi' },
                        });
                        showNotification(`✓ Draft PO Kanvaser #${draftOrd.id} (${draftOrd.customerName}) disetujui, alokasi stok & promo terkunci!`);
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md cursor-pointer transition-all flex items-center gap-1.5 shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui &amp; Verifikasi PO</span>
                    </button>
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {/* PIN OVERRIDE MODAL FOR CREDIT HOLD */}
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
            dispatch({
              type: 'ADD_SYSTEM_LOG',
              payload: {
                id: `LOG-CREDIT-${Date.now()}`,
                timestamp: new Date().toLocaleString('id-ID'),
                user: actorLabel,
                role: 'SUPER_ADMIN',
                action: 'CREDIT_HOLD_UNLOCKED',
                category: 'Keamanan',
                details: `Membuka Credit Hold untuk outlet ${updatedOutlet.storeName} (${updatedOutlet.outletCode}) • Dicatat ke dist_audit_logs`,
                ipAddress: '127.0.0.1',
              },
            });
            showNotification(
              `✓ Credit Hold ${updatedOutlet.storeName} dibuka oleh ${actorLabel} & tercatat permanen ke dist_audit_logs!`
            );
            setUnlockPinModalOutlet(null);
            setUnlockPendingAmount(0);
          }}
        />
      )}

      {/* CUSTOMER 360° HISTORY & ANALYSIS PANEL */}
      {selectedOutlet360 && (
        <Customer360HistoryPanel
          outlet={selectedOutlet360}
          liveOrders={orders}
          onClose={() => setSelectedOutlet360(null)}
          onOneClickReorder={(target) => {
            setSelectedOutlet360(null);
            handleOneClickReorder(target);
          }}
          onRequestUnlockHold={(target) => {
            setSelectedOutlet360(null);
            setUnlockPendingAmount(0);
            setUnlockPinModalOutlet(target);
          }}
        />
      )}

      {/* MODAL TAMBAH / EDIT MASTER OUTLET B2B */}
      {isOutletFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveOutletProfile}
            className="w-full max-w-lg bg-slate-900 border border-cyan-500/60 rounded-2xl p-6 shadow-[0_0_35px_rgba(6,182,212,0.3)] space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">
                    {editingOutletId ? 'Edit Master Outlet B2B' : 'Tambah Master Outlet B2B'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Data pelanggan B2B terhubung otomatis ke Sales Order &amp; AR
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOutletFormOpen(false)}
                className="text-slate-400 hover:text-white text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Kode Outlet</label>
                <input
                  type="text"
                  value={outletForm.outletCode}
                  onChange={(e) => setOutletForm({ ...outletForm, outletCode: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-cyan-400"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Tier Pelanggan B2B</label>
                <select
                  value={outletForm.tier}
                  onChange={(e) => setOutletForm({ ...outletForm, tier: e.target.value as DistOutletTier })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                >
                  {DIST_OUTLET_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {tier}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Nama Toko / Outlet B2B</label>
                <input
                  type="text"
                  value={outletForm.storeName}
                  onChange={(e) => setOutletForm({ ...outletForm, storeName: e.target.value })}
                  placeholder="Contoh: Agen Berkah Jaya Sentosa"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Nama Pemilik / PIC</label>
                <input
                  type="text"
                  value={outletForm.ownerName}
                  onChange={(e) => setOutletForm({ ...outletForm, ownerName: e.target.value })}
                  placeholder="H. Rahmat / Ibu Dewi"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">No. HP / Telepon</label>
                <input
                  type="text"
                  value={outletForm.phone}
                  onChange={(e) => setOutletForm({ ...outletForm, phone: e.target.value })}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Alamat Lengkap</label>
                <textarea
                  rows={2}
                  value={outletForm.fullAddress}
                  onChange={(e) => setOutletForm({ ...outletForm, fullAddress: e.target.value })}
                  placeholder="Jalan, Nomor, RT/RW, Kelurahan, Kecamatan, Kota"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                ></textarea>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Rute / Rayon Distribusi</label>
                <input
                  type="text"
                  value={outletForm.route}
                  onChange={(e) => setOutletForm({ ...outletForm, route: e.target.value })}
                  placeholder="Jalur A - Pettarani / Flyover"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Status Pajak</label>
                <select
                  value={outletForm.taxStatus}
                  onChange={(e) => setOutletForm({ ...outletForm, taxStatus: e.target.value as 'PKP' | 'Non-PKP' })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="Non-PKP">Non-PKP</option>
                  <option value="PKP">PKP (Pengusaha Kena Pajak)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">NPWP / NIK (Opsional)</label>
                <input
                  type="text"
                  value={outletForm.npwpNik}
                  onChange={(e) => setOutletForm({ ...outletForm, npwpNik: e.target.value })}
                  placeholder="Nomor NPWP atau NIK"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">TOP (Hari)</label>
                <input
                  type="number"
                  min={0}
                  value={outletForm.topDays}
                  onChange={(e) => setOutletForm({ ...outletForm, topDays: e.target.value === '' ? '' : Number(e.target.value) })}
                  placeholder="14"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-amber-300 font-mono font-bold focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">Plafon Kredit (Rp)</label>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={outletForm.creditLimit}
                  onChange={(e) => setOutletForm({ ...outletForm, creditLimit: e.target.value === '' ? '' : Number(e.target.value) })}
                  placeholder="10.000.000"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-cyan-300 font-mono font-bold focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsOutletFormOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold force-text-white text-xs shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer"
              >
                Simpan Outlet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};


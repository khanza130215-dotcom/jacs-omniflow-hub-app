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
import {
  StockOpnameRecord,
  WarehouseMutationRecord,
  loadStockOpnames,
  saveStockOpnameRecord,
  loadWarehouseMutations,
  saveWarehouseMutationRecord,
} from '../../services/stockOpnameStore';
import { ThermalReceiptModal } from '../ThermalReceiptModal';
import { PurchaseOrderModal } from '../PurchaseOrderModal';
import { ProductModal } from '../ProductModal';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { calculateStockWarning } from '../../utils/stockWarning';
import { getVehicleWeightInfo } from '../ArmadaView';
import { ProductCategoryBadge } from '../../utils/categoryBadge';
import {
  DistInventoryBatch,
  DIST_BATCHES_UPDATED_EVENT,
  SkuExpiryRiskInfo,
  adjustFefoPickingForShortShipDO,
  computeFefoPickingPlan,
  computeSkuExpiryRiskAnalysis,
  daysUntilExpiry,
  getCachedBatchesSync,
  handleQuarantineAction,
  loadInventoryBatches,
  lockAndCommitFefoPickingForDO,
  moveBatchToQuarantine,
  receiveInventoryBatch,
  validateBatchAndExpiryInput,
} from '../../services/batchFefoStore';
import {
  evaluateTradePromosForBasket,
  getCachedPromosSync,
  recalculatePromoForShortShippedDO,
} from '../../services/tradePromoStore';
import {
  DistFleetManifest,
  DIST_FLEET_MANIFESTS_UPDATED_EVENT,
  TRIP_LIFECYCLE_STEPS,
  SALES_ROUTES_MASTER,
  FLEET_DELIVERY_ZONES,
  loadFleetManifests,
  getCachedFleetManifestsSync,
  checkFleetDocumentCompliance,
  evaluateDispatchCapacityAndWindow,
  inferSalesRouteFromOrder,
  inferDeliveryZoneFromOrder,
  inferStoreOpeningHours,
  upsertManifestFromDispatch,
  advanceManifestTripStatus,
  updateManifestTripCosts,
  markManifestShortShipInFullStatus,
  computeFleetCostToServeAndOtif,
  mapTripStatusToArmadaStatus,
  getVehicleMaxVolumeM3,
  getVehicleDeliveryZone,
  recordFleetAuditLog,
} from '../../services/fleetManifestStore';
import {
  DIST_OUTLETS_UPDATED_EVENT,
  DistOutletProfile,
  INITIAL_DIST_OUTLETS,
  loadDistOutletsFromStore,
} from '../../services/distOutletStore';
import {
  DIST_CREDIT_NOTES_UPDATED_EVENT,
  DistCreditNoteRecord,
  getCachedDistCreditNotesSync,
  inspectSalesReturnAndIssueCreditNote,
  loadDistCreditNotes,
  submitSalesReturnToQuarantine,
} from '../../services/salesReturnCreditNoteStore';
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
  Lock,
  Scale,
  Trash2,
  Upload,
} from 'lucide-react';
import { DbProductsImportPanel } from '../shared/DbProductsImportPanel';

export type KepalaGudangTab = 'armada' | 'master-data' | 'sirkulasi-galon' | 'po-pabrik' | 'blind-count' | 'multi-warehouse';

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
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // =========================================================================
  // STATE & HANDLERS: BATCH FEFO & PENERIMAAN BERTAHAP PO PABRIK
  // =========================================================================
  const [inventoryBatches, setInventoryBatches] = useState<DistInventoryBatch[]>(() =>
    getCachedBatchesSync()
  );

  useEffect(() => {
    let mounted = true;
    const syncBatches = async () => {
      const loaded = await loadInventoryBatches();
      if (mounted) setInventoryBatches(loaded);
    };
    void syncBatches();
    const onBatchUpdate = () => void syncBatches();
    window.addEventListener(DIST_BATCHES_UPDATED_EVENT, onBatchUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_BATCHES_UPDATED_EVENT, onBatchUpdate);
    };
  }, []);

  const [selectedPoForInbound, setSelectedPoForInbound] = useState<PurchaseOrderItem | null>(null);
  const [inboundQty, setInboundQty] = useState<number>(300);
  const [inboundTruckPlate, setInboundTruckPlate] = useState<string>('');
  const [inboundDriverName, setInboundDriverName] = useState<string>('');
  const [inboundBatchNumber, setInboundBatchNumber] = useState<string>('');
  const [inboundExpiredDate, setInboundExpiredDate] = useState<string>('');
  const [inboundBatchError, setInboundBatchError] = useState<string | null>(null);
  const [inboundNotes, setInboundNotes] = useState<string>('');
  const [inboundFilter, setInboundFilter] = useState<'Semua' | 'Siap Terima' | 'Menunggu Approval' | 'Selesai'>('Semua');
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [rmaFilter, setRmaFilter] = useState<'Semua' | 'Layak Jual' | 'Rusak/Expired' | 'Klaim Prinsipal' | 'Selesai'>('Semua');

  // FEFO Picking Confirmation Modal for Issuing DO / Surat Jalan
  const [pickingModalOrder, setPickingModalOrder] = useState<OrderItem | null>(null);
  const [isConfirmingFefo, setIsConfirmingFefo] = useState<boolean>(false);

  // Short-Ship DO (Selisih Bongkar) & Proportional Promo Recalculation Modal
  const [shortShipModalOrder, setShortShipModalOrder] = useState<OrderItem | null>(null);
  const [shortShipDeliveredQtys, setShortShipDeliveredQtys] = useState<Record<string, number>>({});
  const [shortShipReason, setShortShipReason] = useState<string>('Selisih bongkar lapangan / muatan sebagian ditolak toko');
  const [isConfirmingShortShip, setIsConfirmingShortShip] = useState<boolean>(false);

  // Move to Quarantine Modal
  const [quarantineTargetBatch, setQuarantineTargetBatch] = useState<DistInventoryBatch | null>(null);
  const [quarantineMoveQty, setQuarantineMoveQty] = useState<number>(1);
  const [quarantineMoveReason, setQuarantineMoveReason] = useState<string>('Kemasan rusak / mendekati kedaluwarsa');
  const [isProcessingQuarantine, setIsProcessingQuarantine] = useState<boolean>(false);

  // Blind Count State
  const [blindCountQtys, setBlindCountQtys] = useState<Record<string, number>>({});
  const [blindCountNotes, setBlindCountNotes] = useState<string>('Stock Opname Fisik Berkala Gudang Pusat');

  // Multi-Warehouse Mutation State
  const [mutToWarehouse, setMutToWarehouse] = useState<string>('Gudang Transit Makassar');
  const [mutProductId, setMutProductId] = useState<string>('');
  const [mutQty, setMutQty] = useState<string>('');
  const [mutPlate, setMutPlate] = useState<string>('');
  const [mutDriver, setMutDriver] = useState<string>('');
  const [mutNotes, setMutNotes] = useState<string>('');
  const [warehouseMutations, setWarehouseMutations] = useState<WarehouseMutationRecord[]>([]);

  useEffect(() => {
    void loadWarehouseMutations().then((res) => setWarehouseMutations(res));
  }, []);

  const handleSendStockOpname = async () => {
    const opnameId = `OPNAME-${new Date().getFullYear()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    const opnameNumber = `SO/OMN/${new Date().toISOString().slice(0, 10)}/${Math.floor(Math.random() * 900 + 100)}`;
    
    const items = products.map((p) => {
      const physical = blindCountQtys[p.id] ?? 0;
      const system = p.stock ?? p.stock_warehouse ?? 0;
      const diff = physical - system;
      const hpp = p.b2bPrice ? Math.round(p.b2bPrice * 0.75) : 14000;
      return {
        productId: p.id,
        productName: p.name,
        sku: p.sku_code || p.sku || p.id,
        systemQty: system,
        physicalQty: physical,
        diffQty: diff,
        hpp,
        diffHpp: diff * hpp,
        unit: p.unit || 'Unit',
      };
    });

    const record: StockOpnameRecord = {
      id: opnameId,
      opnameNumber,
      items,
      status: 'MENUNGGU_REKONSILIASI',
      submittedBy: 'Kepala Gudang',
      createdAt: new Date().toISOString(),
      notes: blindCountNotes.trim() || 'Blind count stock opname gudang',
    };

    await saveStockOpnameRecord(record);
    showToast(`✓ Stock Opname Blind Count (${opnameNumber}) berhasil dikirim ke Manager untuk rekonsiliasi!`);
    setBlindCountQtys({});
  };

  const handleSendWarehouseMutation = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = mutProductId ? products.find((p) => p.id === mutProductId) : undefined;
    if (!prod) {
      showToast('⚠️ Pilih SKU produk terlebih dahulu sebelum mengirim mutasi!');
      return;
    }
    const qtyNum = Number(mutQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      showToast('⚠️ Jumlah mutasi (Qty) harus lebih besar dari 0!');
      return;
    }

    const mutId = `MUT-${new Date().getFullYear()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    const mutNumber = `SJ-INT/OMN/${new Date().getFullYear()}/${Math.floor(Math.random() * 9000 + 1000)}`;

    const mutationRecord: WarehouseMutationRecord = {
      id: mutId,
      mutationNumber: mutNumber,
      fromWarehouse: 'Gudang Pusat Utama (Depo Hub)',
      toWarehouse: mutToWarehouse,
      items: [
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku_code || prod.sku || prod.id,
          qty: qtyNum,
          unit: prod.unit || 'Unit',
        },
      ],
      transferDate: new Date().toISOString().slice(0, 10),
      driverName: mutDriver.trim(),
      plateNumber: mutPlate.trim(),
      notes: mutNotes.trim(),
      status: 'TERKIRIM',
      createdBy: 'Kepala Gudang',
      createdAt: new Date().toISOString(),
    };

    const updatedMutations = await saveWarehouseMutationRecord(mutationRecord);
    setWarehouseMutations(updatedMutations);
    setMutProductId('');
    setMutQty('');
    setMutPlate('');
    setMutDriver('');
    setMutNotes('');
    showToast(`✓ Mutasi Multi-Gudang (${mutNumber}) berhasil dikirim ke ${mutToWarehouse}!`);
  };

  // =========================================================================
  // STATE & HANDLERS: SALES RETURN → QUARANTINE_WH & INSPEKSI QC → CREDIT NOTE
  // =========================================================================
  const [creditNoteRecords, setCreditNoteRecords] = useState<DistCreditNoteRecord[]>(() =>
    getCachedDistCreditNotesSync()
  );
  const [inspectingReturnRecord, setInspectingReturnRecord] = useState<DistCreditNoteRecord | null>(null);
  const [qcGoodQtyInput, setQcGoodQtyInput] = useState<number>(0);
  const [qcBadQtyInput, setQcBadQtyInput] = useState<number>(0);
  const [isConfirmingQcReturn, setIsConfirmingQcReturn] = useState<boolean>(false);

  // Modal Terima Retur Penjualan baru ke QUARANTINE_WH
  const [showCreateReturnModal, setShowCreateReturnModal] = useState<boolean>(false);
  const [returnInvoiceId, setReturnInvoiceId] = useState<string>('');
  const [returnProductId, setReturnProductId] = useState<string>('');
  const [returnQtyInput, setReturnQtyInput] = useState<number>(1);
  const [returnReasonInput, setReturnReasonInput] = useState<string>('Kemasan penyok / segel tutup bocor saat bongkar toko');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    const syncCreditNotes = async () => {
      const list = await loadDistCreditNotes();
      if (mounted) setCreditNoteRecords(list);
    };
    void syncCreditNotes();
    const onCnUpdated = () => void syncCreditNotes();
    window.addEventListener(DIST_CREDIT_NOTES_UPDATED_EVENT, onCnUpdated);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_CREDIT_NOTES_UPDATED_EVENT, onCnUpdated);
    };
  }, []);

  // =========================================================================
  // STATE & HANDLERS: MANIFEST ARMADA (RUTE vs ZONA, COMPLIANCE LOCK, TRIP LIFECYCLE & COST-TO-SERVE)
  // =========================================================================
  const [fleetManifests, setFleetManifests] = useState<DistFleetManifest[]>(() =>
    getCachedFleetManifestsSync()
  );
  const [outlets, setOutlets] = useState<DistOutletProfile[]>([]);
  const [fleetRightView, setFleetRightView] = useState<'armada' | 'manifest'>('armada');

  // Modal Edit Biaya Trip & OTIF per Manifest
  const [editingManifestCost, setEditingManifestCost] = useState<DistFleetManifest | null>(null);
  const [costBbm, setCostBbm] = useState<number>(0);
  const [costTol, setCostTol] = useState<number>(0);
  const [costParkir, setCostParkir] = useState<number>(0);
  const [costMeal, setCostMeal] = useState<number>(0);
  const [costOnTime, setCostOnTime] = useState<boolean>(true);
  const [costInFull, setCostInFull] = useState<boolean>(true);
  const [costSalesRoute, setCostSalesRoute] = useState<string>('');
  const [costDeliveryZone, setCostDeliveryZone] = useState<string>('');
  const [isSavingManifestCost, setIsSavingManifestCost] = useState<boolean>(false);

  // Modal Update Dokumen STNK / KIR & Zona Armada
  const [editingComplianceArmada, setEditingComplianceArmada] = useState<ArmadaItem | null>(null);
  const [compStnkExpiry, setCompStnkExpiry] = useState<string>('');
  const [compKirExpiry, setCompKirExpiry] = useState<string>('');
  const [compDeliveryZone, setCompDeliveryZone] = useState<string>('');
  const [compMaxVolM3, setCompMaxVolM3] = useState<number>(4.5);

  useEffect(() => {
    let mounted = true;
    const syncManifestsAndOutlets = async () => {
      const [mList, oList] = await Promise.all([
        loadFleetManifests(),
        loadDistOutletsFromStore(),
      ]);
      if (mounted) {
        setFleetManifests(mList);
        setOutlets(oList);
      }
    };
    void syncManifestsAndOutlets();
    const onManifestUpdate = () => {
      void loadFleetManifests().then((mList) => {
        if (mounted) setFleetManifests(mList);
      });
    };
    const onOutletUpdate = () => {
      void loadDistOutletsFromStore().then((oList) => {
        if (mounted) setOutlets(oList);
      });
    };
    window.addEventListener(DIST_FLEET_MANIFESTS_UPDATED_EVENT, onManifestUpdate);
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutletUpdate);
    return () => {
      mounted = false;
      window.removeEventListener(DIST_FLEET_MANIFESTS_UPDATED_EVENT, onManifestUpdate);
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutletUpdate);
    };
  }, []);

  const fleetKpi = useMemo(
    () => computeFleetCostToServeAndOtif(fleetManifests),
    [fleetManifests]
  );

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
    setInboundBatchNumber('');
    setInboundExpiredDate('');
    setInboundBatchError(null);
    setInboundNotes('');
  };

  const handleConfirmInboundReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPoForInbound) return;
    if (inboundQty <= 0) {
      showToast('⚠️ Qty fisik turun harus lebih dari 0');
      return;
    }

    const batchValidation = validateBatchAndExpiryInput(inboundBatchNumber, inboundExpiredDate);
    if (!batchValidation.valid) {
      setInboundBatchError(batchValidation.error || 'Nomor Batch & Expired Date wajib diisi.');
      showToast(`⚠️ ${batchValidation.error}`);
      return;
    }
    setInboundBatchError(null);

    const targetItem = selectedPoForInbound.items[0];
    const matchedProd = products.find(
      (p) =>
        p.id === targetItem?.productId ||
        p.name.toLowerCase() === (targetItem?.productName || '').toLowerCase()
    );

    const { batches, savedBatch } = await receiveInventoryBatch({
      productId: matchedProd?.id || targetItem?.productId || 'PRD-01',
      productName: matchedProd?.name || targetItem?.productName || 'Produk Inbound',
      sku: matchedProd?.sku_code || matchedProd?.sku,
      unit: targetItem?.unit || matchedProd?.unit || 'Unit',
      batchNumber: inboundBatchNumber,
      expiredDate: inboundExpiredDate,
      qty: inboundQty,
      poNumber: selectedPoForInbound.poNumber,
      supplier: selectedPoForInbound.supplier,
      actor: 'Kepala Gudang',
    });
    setInventoryBatches(batches);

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
        batchNumber: savedBatch.batch_number,
        expiredDate: savedBatch.expired_date,
      },
    });

    // Auto-expand logs for this PO so the user sees the newly added log entry
    setExpandedLogs((prev) => ({ ...prev, [selectedPoForInbound.id]: true }));

    showToast(
      `✓ Inbound Sukses! +${inboundQty} ${targetItem?.unit || 'Unit'} masuk Batch ${savedBatch.batch_number} (ED: ${savedBatch.expired_date}). Status: ${newStatus}`
    );
    setSelectedPoForInbound(null);
  };

  // Quick Load / Armada Edit Mini Modal
  const [editingArmada, setEditingArmada] = useState<ArmadaItem | null>(null);
  const [tempKoliLoad, setTempKoliLoad] = useState<number>(0);

  // Selected Armada per pending Surat Jalan card
  const [selectedArmadaByOrder, setSelectedArmadaByOrder] = useState<Record<string, string>>({});

  // =========================================================================
  // STATE: TAB 1 (PENGIRIMAN & ARMADA)
  // =========================================================================
  // Split Kiri: Surat Jalan Search & Filter
  const [sjSearchQuery, setSjSearchQuery] = useState('');
  const [sjStatusFilter, setSjStatusFilter] = useState<'Semua' | 'PO Toko Terverifikasi' | 'Siap Muat' | 'Sedang Antar' | 'Terkirim'>('Semua');

  // Split Kanan: Armada Filter
  const [armadaTypeFilter, setArmadaTypeFilter] = useState<'Semua' | 'Mobil' | 'Roda 3 / Motor'>('Semua');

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
      if (armadaTypeFilter === 'Roda 3 / Motor') return isViar;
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
  const [isMainScannerOpen, setIsMainScannerOpen] = useState(false);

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

  // Split Kanan: Mode Panel (Buffer Alert vs Batch FEFO vs Karantina WH vs Log Mutasi Stok)
  const [masterRightPanelTab, setMasterRightPanelTab] = useState<
    'buffer' | 'batches' | 'quarantine' | 'movements'
  >('buffer');
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('ALL');

  const activeWhBatches = useMemo(
    () => inventoryBatches.filter((b) => (b.warehouse_zone || 'ACTIVE_WH') === 'ACTIVE_WH'),
    [inventoryBatches]
  );

  const quarantineBatches = useMemo(
    () => inventoryBatches.filter((b) => b.warehouse_zone === 'QUARANTINE_WH' && b.qty > 0),
    [inventoryBatches]
  );

  const skuExpiryRisks = useMemo(
    () => computeSkuExpiryRiskAnalysis(products, inventoryBatches, orders),
    [products, inventoryBatches, orders]
  );

  const expiryRiskByProductId = useMemo(() => {
    const map: Record<string, SkuExpiryRiskInfo> = {};
    for (const r of skuExpiryRisks) {
      map[r.productId] = r;
    }
    return map;
  }, [skuExpiryRisks]);

  const highExpiryRiskItems = useMemo(
    () => skuExpiryRisks.filter((r) => r.isExpiryRisk),
    [skuExpiryRisks]
  );

  const totalQuarantineUnits = useMemo(
    () => quarantineBatches.reduce((s, b) => s + b.qty, 0),
    [quarantineBatches]
  );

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

  // Helper to get structured line items for any DO/Order
  const getOrderEditableLines = (order: OrderItem) => {
    if (order.orderItems && order.orderItems.length > 0) {
      return order.orderItems.map((oi) => ({
        productId: oi.productId,
        productName: oi.productName,
        orderedQty: oi.qty,
        unit: oi.unit || 'Unit',
        price: oi.price,
      }));
    }
    const fallbackProd = products[0];
    const fallbackQty = order.totalKoli || order.totalGalon || 1;
    const fallbackPrice =
      fallbackQty > 0 ? Math.round((order.totalAmount || 0) / fallbackQty) : fallbackProd?.b2bPrice || 19000;
    return [
      {
        productId: fallbackProd?.id || 'PRD-01',
        productName: order.items || fallbackProd?.name || 'Minyak Goreng Sunco 2L',
        orderedQty: fallbackQty,
        unit: fallbackProd?.unit || 'Dus',
        price: fallbackPrice,
      },
    ];
  };

  const handleOpenShortShipModal = (order: OrderItem) => {
    const lines = getOrderEditableLines(order);
    const initialQtys: Record<string, number> = {};
    lines.forEach((l, idx) => {
      initialQtys[`${l.productId}-${idx}`] = l.orderedQty;
    });
    setShortShipDeliveredQtys(initialQtys);
    setShortShipReason('Selisih bongkar lapangan / muatan sebagian ditolak toko');
    setShortShipModalOrder(order);
  };

  const handleConfirmShortShipDO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortShipModalOrder) return;
    const lines = getOrderEditableLines(shortShipModalOrder);
    const deliveredItems = lines.map((l, idx) => {
      const key = `${l.productId}-${idx}`;
      const rawQty = shortShipDeliveredQtys[key] ?? l.orderedQty;
      const deliveredQty = Math.min(l.orderedQty, Math.max(0, Math.round(rawQty)));
      return {
        ...l,
        deliveredQty,
      };
    });

    const totalShort = deliveredItems.reduce((s, l) => s + (l.orderedQty - l.deliveredQty), 0);
    if (totalShort <= 0) {
      showToast('ℹ️ Tidak ada selisih qty bongkar (semua qty terkirim 100%).');
      return;
    }

    setIsConfirmingShortShip(true);
    try {
      const actualEvalItems = deliveredItems
        .filter((i) => i.deliveredQty > 0)
        .map((i) => ({
          productId: i.productId,
          name: i.productName,
          qty: i.deliveredQty,
          unitPrice: i.price,
          subtotal: i.deliveredQty * i.price,
        }));

      const recalc = await recalculatePromoForShortShippedDO({
        orderId: shortShipModalOrder.id,
        actualItems: actualEvalItems,
        products,
        previousLockedCodes: shortShipModalOrder.lockedPromoCodes || [],
        previousDiscountRp: shortShipModalOrder.lockedPromoDiscountRp || 0,
        actor: 'Kepala Gudang',
      });

      const { updatedBatches, updatedAllocations } = await adjustFefoPickingForShortShipDO({
        order: shortShipModalOrder,
        deliveredItems,
        updatedTotalAmount: recalc.finalNetTotalRp,
        lockedPromoCodes: recalc.lockedPromoCodes,
        lockedDiscountRp: recalc.lockedDiscountRp,
        lockedBonusRp: recalc.lockedBonusRp,
        lockedPrincipalClaimRp: recalc.lockedPrincipalClaimRp,
        actor: 'Kepala Gudang',
      });
      setInventoryBatches(updatedBatches);

      const noteText = `Selisih bongkar -${totalShort} Koli (${shortShipReason.trim() || 'Adj DO'})`;
      dispatch({
        type: 'ADJUST_DO_SHORT_SHIP',
        payload: {
          orderId: shortShipModalOrder.id,
          deliveredItems,
          updatedTotalAmount: recalc.finalNetTotalRp,
          lockedPromoCodes: recalc.lockedPromoCodes,
          lockedPromoDiscountRp: recalc.lockedDiscountRp,
          lockedPromoBonusRp: recalc.lockedBonusRp,
          lockedPrincipalClaimRp: recalc.lockedPrincipalClaimRp,
          promoRecalculationNote: recalc.summaryNote,
          updatedFefoAllocations: updatedAllocations,
          shortShippedNote: noteText,
          actor: 'Kepala Gudang',
        },
      });

      await markManifestShortShipInFullStatus(shortShipModalOrder.id, true);
      showToast(
        `✓ Selisih Bongkar DO tersinkron (-${totalShort} Koli kembali ke stok/armada) & strata promo dihitung ulang sebelum faktur terbit!`
      );
      setShortShipModalOrder(null);
    } finally {
      setIsConfirmingShortShip(false);
    }
  };

  const handleOpenMoveToQuarantineModal = (batch: DistInventoryBatch) => {
    setQuarantineTargetBatch(batch);
    setQuarantineMoveQty(Math.min(batch.qty, 10));
    const dExp = daysUntilExpiry(batch.expired_date);
    setQuarantineMoveReason(
      dExp <= 14
        ? `Risiko expired tinggi (Sisa ED ${dExp} hari)`
        : 'Isolasi QC / Segel kemasan rusak'
    );
  };

  const handleConfirmMoveToQuarantine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quarantineTargetBatch || quarantineMoveQty <= 0) return;
    setIsProcessingQuarantine(true);
    try {
      const moveQty = Math.min(quarantineTargetBatch.qty, Math.round(quarantineMoveQty));
      const { batches, movedBatch } = await moveBatchToQuarantine({
        batchId: quarantineTargetBatch.id,
        qty: moveQty,
        reason: quarantineMoveReason,
        actor: 'Kepala Gudang',
      });
      setInventoryBatches(batches);
      dispatch({
        type: 'QUARANTINE_STOCK_MUTATION',
        payload: {
          mode: 'MOVE_TO_QUARANTINE',
          productId: quarantineTargetBatch.product_id,
          qty: moveQty,
          batchNumber: quarantineTargetBatch.batch_number,
          reason: quarantineMoveReason,
          actor: 'Kepala Gudang',
        },
      });
      showToast(
        `🔒 ${moveQty} ${quarantineTargetBatch.unit || 'Unit'} (${quarantineTargetBatch.batch_number}) dipindahkan ke QUARANTINE_WH${movedBatch ? ` (${movedBatch.batch_number})` : ''}. Terisolasi dari FEFO Picking!`
      );
      setQuarantineTargetBatch(null);
    } finally {
      setIsProcessingQuarantine(false);
    }
  };

  const handleProcessQuarantineBatch = async (
    batch: DistInventoryBatch,
    action: 'RELEASE_TO_ACTIVE' | 'DISPOSE_AFKIR'
  ) => {
    setIsProcessingQuarantine(true);
    try {
      const { batches, processedQty } = await handleQuarantineAction({
        batchId: batch.id,
        action,
        qty: batch.qty,
        actor: 'Kepala Gudang',
      });
      setInventoryBatches(batches);
      if (processedQty > 0) {
        dispatch({
          type: 'QUARANTINE_STOCK_MUTATION',
          payload: {
            mode: action === 'RELEASE_TO_ACTIVE' ? 'RELEASE_FROM_QUARANTINE' : 'DISPOSE_QUARANTINE',
            productId: batch.product_id,
            qty: processedQty,
            batchNumber: batch.batch_number,
            actor: 'Kepala Gudang',
          },
        });
      }
      showToast(
        action === 'RELEASE_TO_ACTIVE'
          ? `✓ ${processedQty} ${batch.unit || 'Unit'} ${batch.product_name} lolos QC & dikembalikan ke ACTIVE_WH!`
          : `🗑️ ${processedQty} ${batch.unit || 'Unit'} ${batch.product_name} diafkir dari QUARANTINE_WH!`
      );
    } finally {
      setIsProcessingQuarantine(false);
    }
  };

  const pendingQcReturns = useMemo(
    () => creditNoteRecords.filter((r) => r.sales_return_status === 'IN_QUARANTINE_QC'),
    [creditNoteRecords]
  );

  const handleOpenCreateReturnModal = () => {
    const firstInv = state.invoices[0];
    setReturnInvoiceId(firstInv?.id || '');
    const firstLine = firstInv?.cartItems?.[0];
    setReturnProductId(firstLine?.productId || products[0]?.id || 'PRD-01');
    setReturnQtyInput(1);
    setReturnReasonInput('Kemasan rusak / bocor saat pengiriman toko');
    setShowCreateReturnModal(true);
  };

  const handleConfirmSubmitReturnToQuarantine = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = state.invoices.find((i) => i.id === returnInvoiceId);
    if (!inv) {
      showToast('⚠️ Pilih faktur penjualan terlebih dahulu.');
      return;
    }
    const lineItem = inv.cartItems?.find((ci) => ci.productId === returnProductId);
    const prod = products.find((p) => p.id === returnProductId);
    const unitPrice = lineItem?.unitPrice || prod?.priceToko || prod?.priceRetail || 19000;
    const unitName = lineItem?.unit || prod?.unit || 'Unit';
    const prodName = lineItem?.name || prod?.name || returnProductId;

    setIsSubmittingReturn(true);
    try {
      const res = await submitSalesReturnToQuarantine({
        invoice: inv,
        productId: returnProductId,
        productName: prodName,
        sku: prod?.sku_code || prod?.sku || returnProductId,
        unit: unitName,
        unitPrice,
        returnQty: returnQtyInput,
        reason: returnReasonInput,
        batchNumber: lineItem?.batchNumber || prod?.batchNumber,
        expiredDate: lineItem?.expiredDate || prod?.expiredDate,
        actor: 'Kepala Gudang (Intake Karantina)',
      });
      if (!res.ok || !res.record) {
        showToast(`⚠️ ${res.error || 'Gagal mencatat retur ke QUARANTINE_WH.'}`);
        return;
      }
      setCreditNoteRecords(res.allRecords);
      dispatch({
        type: 'RECORD_SALES_RETURN_QUARANTINE',
        payload: {
          returnId: res.record.return_id,
          invoiceId: inv.id,
          customerName: inv.customerName,
          productId: returnProductId,
          qty: res.record.total_return_qty,
          batchNumber: res.record.items[0]?.batchNumber || 'RET-Q',
          reason: returnReasonInput,
          actor: 'Kepala Gudang',
        },
      });
      const updatedBatches = await loadInventoryBatches();
      setInventoryBatches(updatedBatches);
      setMasterRightPanelTab('quarantine');
      setShowCreateReturnModal(false);
      showToast(
        `🔒 Retur ${res.record.return_id} (${res.record.total_return_qty} ${unitName} ${prodName}) masuk QUARANTINE_WH. Faktur ${inv.id} tetap Immutable!`
      );
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  const handleOpenQcReturnModal = (rec: DistCreditNoteRecord) => {
    setInspectingReturnRecord(rec);
    const defaultGood = rec.total_return_qty > 1 ? Math.floor(rec.total_return_qty / 2) : 0;
    const defaultBad = rec.total_return_qty - defaultGood;
    setQcGoodQtyInput(defaultGood);
    setQcBadQtyInput(defaultBad);
  };

  const handleConfirmQcInspectionAndCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingReturnRecord) return;
    setIsConfirmingQcReturn(true);
    try {
      const res = await inspectSalesReturnAndIssueCreditNote({
        returnRecordId: inspectingReturnRecord.id,
        goodQty: qcGoodQtyInput,
        badQty: qcBadQtyInput,
        receivables: state.piutang,
        actor: 'Kepala Gudang (QC Karantina)',
      });
      if (!res.ok || !res.updatedRecord) {
        showToast(`⚠️ ${res.error || 'Gagal menyelesaikan inspeksi QC retur.'}`);
        return;
      }

      setCreditNoteRecords(res.allRecords);
      const updatedBatches = await loadInventoryBatches();
      setInventoryBatches(updatedBatches);

      const item = res.updatedRecord.items[0];
      dispatch({
        type: 'INSPECT_RETURN_AND_APPLY_CN',
        payload: {
          returnId: res.updatedRecord.return_id,
          cnNumber: res.updatedRecord.cn_number || res.updatedRecord.id,
          invoiceId: res.updatedRecord.invoice_id,
          customerName: res.updatedRecord.customer_name,
          productId: item?.productId || 'PRD-01',
          goodQty: res.goodReleasedQty,
          badQty: res.badDisposedQty,
          batchNumber: item?.batchNumber || 'RET-QC',
          matchedReceivableId: res.matchedReceivableId,
          appliedArAmount: res.appliedArAmount,
          actor: 'Kepala Gudang (QC)',
        },
      });

      showToast(
        `✅ QC Selesai! Good=${res.goodReleasedQty} → ACTIVE_WH, Bad=${res.badDisposedQty} → AFKIR. Terbit ${res.updatedRecord.cn_number} (Rp ${res.updatedRecord.amount.toLocaleString('id-ID')})${res.appliedArAmount > 0 ? ` — AR ${res.matchedReceivableId} dipotong otomatis!` : ' — tercatat sbg Unapplied Credit!'}`
      );
      setInspectingReturnRecord(null);
    } finally {
      setIsConfirmingQcReturn(false);
    }
  };

  const resolveArmadaForOrder = (order: OrderItem): ArmadaItem | undefined => {
    const pickedArmadaId = selectedArmadaByOrder[order.id] || order.vehicleId;
    return (
      armadaList.find((a) => a.id === pickedArmadaId) ||
      armadaList.find(
        (a) =>
          order.driver &&
          a.driverName.toLowerCase().includes(order.driver.toLowerCase().replace(/^pak\s+/i, '').trim())
      ) ||
      armadaList.find((a) => a.status === 'Siap Muat' || a.status === 'Tersedia') ||
      armadaList[0]
    );
  };

  const handleOpenFefoPickingModal = (order: OrderItem) => {
    setPickingModalOrder(order);
  };

  const handleDispatchSuratJalan = async (order: OrderItem) => {
    const pickedArmada = resolveArmadaForOrder(order);
    if (pickedArmada) {
      const compliance = checkFleetDocumentCompliance(pickedArmada, state.employees);
      if (compliance.isLocked) {
        await recordFleetAuditLog({
          actor: 'Kepala Gudang',
          action: 'DISPATCH_BLOCKED_DOC_EXPIRED',
          targetId: pickedArmada.id,
          details: `Penerbitan DO ${order.id} diblokir pada ${pickedArmada.plateNumber}: ${compliance.lockReasons.join(', ')}`,
        });
        showToast(
          `⛔ Penugasan & DO diblokir! ${pickedArmada.plateNumber} (${pickedArmada.driverName}) terkunci: ${compliance.lockReasons.join(' | ')}`
        );
        return;
      }
    }

    setIsConfirmingFefo(true);
    try {
      const { doRecord, plan, updatedBatches } = await lockAndCommitFefoPickingForDO({
        order,
        armada: pickedArmada,
        products,
        pickedBy: 'Kepala Gudang',
      });
      setInventoryBatches(updatedBatches);

      const units = order.totalKoli || order.totalGalon || 0;
      dispatch({
        type: 'ISSUE_SURAT_JALAN',
        payload: {
          orderId: order.id,
          vehicleId: pickedArmada?.id,
          vehiclePlate: pickedArmada?.plateNumber,
          driverName: pickedArmada?.driverName || order.driver,
          doNumber: doRecord.id,
          fefoBatchAllocations: plan.flatAllocations.map((a) => ({
            productId: a.productId,
            productName: a.productName,
            batchId: a.batchId,
            batchNumber: a.batchNumber,
            expiredDate: a.expiredDate,
            qty: a.qty,
          })),
        },
      });

      if (pickedArmada) {
        const compliance = checkFleetDocumentCompliance(pickedArmada, state.employees);
        const { manifests, manifest } = await upsertManifestFromDispatch({
          order: { ...order, doNumber: doRecord.id },
          armada: pickedArmada,
          driverEmployee: compliance.matchedDriver,
          outlets,
          products,
          actor: 'Kepala Gudang',
        });
        setFleetManifests(manifests);
        const updatedArmada: ArmadaItem = {
          ...pickedArmada,
          tripStatus: manifest.trip_status,
          deliveryZone: manifest.delivery_zone,
        };
        if (onUpdateArmada) {
          onUpdateArmada(updatedArmada);
        } else {
          dispatch({ type: 'UPDATE_ARMADA', payload: updatedArmada });
        }
      }

      const batchSummaryText =
        plan.flatAllocations.length > 0
          ? ` FEFO Batch Lock: ${plan.flatAllocations.map((a) => `${a.batchNumber}(ED:${a.expiredDate})`).join(', ')}.`
          : '';
      showToast(
        `✓ ${doRecord.id} / SJ-${order.id.replace('ORD-', '')} terbit!${batchSummaryText} Stok gudang berkurang ${units} Koli & muatan ${pickedArmada?.plateNumber || 'Armada'} bertambah +${units} Koli.`
      );
      setPickingModalOrder(null);
    } finally {
      setIsConfirmingFefo(false);
    }
  };

  const handleAdvanceArmadaTrip = async (
    manifest: DistFleetManifest,
    nextStatus: DistFleetManifest['trip_status'],
    armada?: ArmadaItem
  ) => {
    const { manifests, updated } = await advanceManifestTripStatus({
      manifestId: manifest.id,
      nextStatus,
      actor: 'Kepala Gudang',
    });
    setFleetManifests(manifests);
    if (updated && armada) {
      const nextArmStatus = mapTripStatusToArmadaStatus(nextStatus);
      const updatedArm: ArmadaItem = {
        ...armada,
        tripStatus: nextStatus,
        status: nextArmStatus,
        currentLoad: nextStatus === 'Completed' ? 0 : armada.currentLoad,
        currentLoadKoli: nextStatus === 'Completed' ? 0 : armada.currentLoadKoli,
      };
      if (onUpdateArmada) {
        onUpdateArmada(updatedArm);
      } else {
        dispatch({ type: 'UPDATE_ARMADA', payload: updatedArm });
      }
    }
    showToast(
      `✓ Status perjalanan ${manifest.plate_number} (${manifest.id}) diperbarui: ${nextStatus}`
    );
  };

  const handleOpenManifestCostModal = (manifest: DistFleetManifest) => {
    setEditingManifestCost(manifest);
    setCostBbm(manifest.trip_costs?.bbm || 0);
    setCostTol(manifest.trip_costs?.tol || 0);
    setCostParkir(manifest.trip_costs?.parkir || 0);
    setCostMeal(manifest.trip_costs?.uang_makan_kru || 0);
    setCostOnTime(manifest.on_time_flag);
    setCostInFull(manifest.in_full_flag);
    setCostSalesRoute(manifest.sales_route);
    setCostDeliveryZone(manifest.delivery_zone);
  };

  const handleSaveManifestCost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingManifestCost) return;
    setIsSavingManifestCost(true);
    try {
      const { manifests, updated } = await updateManifestTripCosts({
        manifestId: editingManifestCost.id,
        tripCosts: {
          bbm: costBbm,
          tol: costTol,
          parkir: costParkir,
          uang_makan_kru: costMeal,
        },
        onTimeFlag: costOnTime,
        inFullFlag: costInFull,
        salesRoute: costSalesRoute,
        deliveryZone: costDeliveryZone,
        actor: 'Kepala Gudang',
      });
      setFleetManifests(manifests);
      if (updated) {
        showToast(
          `✓ Biaya Trip ${updated.id} tersimpan: Cost-to-Serve Rp ${updated.cost_to_serve_per_do.toLocaleString('id-ID')}/DO • OTIF ${updated.otif_passed ? 'PASS' : 'MISS'}`
        );
      }
      setEditingManifestCost(null);
    } finally {
      setIsSavingManifestCost(false);
    }
  };

  const handleOpenComplianceModal = (armada: ArmadaItem) => {
    setEditingComplianceArmada(armada);
    setCompStnkExpiry(armada.stnkExpiry || '2027-08-20');
    setCompKirExpiry(armada.kirExpiry || '2027-06-30');
    setCompDeliveryZone(getVehicleDeliveryZone(armada));
    setCompMaxVolM3(getVehicleMaxVolumeM3(armada));
  };

  const handleSaveComplianceModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingComplianceArmada) return;
    const updatedArm: ArmadaItem = {
      ...editingComplianceArmada,
      stnkExpiry: compStnkExpiry,
      kirExpiry: compKirExpiry,
      deliveryZone: compDeliveryZone,
      maxVolumeM3: compMaxVolM3,
    };
    if (onUpdateArmada) {
      onUpdateArmada(updatedArm);
    } else {
      dispatch({ type: 'UPDATE_ARMADA', payload: updatedArm });
    }
    await recordFleetAuditLog({
      actor: 'Kepala Gudang',
      action: 'VEHICLE_COMPLIANCE_UPDATED',
      targetId: updatedArm.id,
      details: `Dokumen & Zona ${updatedArm.plateNumber} diperbarui: STNK s/d ${compStnkExpiry}, KIR s/d ${compKirExpiry}, Zona: ${compDeliveryZone}, Vol Maks: ${compMaxVolM3} m³.`,
    });
    showToast(`✓ Dokumen STNK/KIR & Zona ${updatedArm.plateNumber} diperbarui!`);
    setEditingComplianceArmada(null);
  };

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
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-emerald-500/30 shadow-inner overflow-x-auto whitespace-nowrap">
          {/* Tab 1: Pengiriman & Armada */}
          <button
            type="button"
            onClick={() => setActiveTab('armada')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer ${
              activeTab === 'armada'
                ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 text-emerald-300 border border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.45)] font-black'
                : 'text-slate-400 hover:text-emerald-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Truck className="w-3.5 h-3.5 text-emerald-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Pengiriman &amp; Armada</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full border bg-slate-800 text-slate-300 border-slate-700">
              ({filteredSuratJalan.length})
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-emerald-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'armada' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 2: Stok Gudang & Master */}
          <button
            type="button"
            onClick={() => setActiveTab('master-data')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer ${
              activeTab === 'master-data'
                ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 text-emerald-300 border border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.45)] font-black'
                : 'text-slate-400 hover:text-emerald-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Boxes className="w-3.5 h-3.5 text-emerald-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Stok &amp; Master</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full border bg-slate-800 text-slate-300 border-slate-700">
              ({products.length})
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-emerald-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'master-data' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 3: Retur (RMA) */}
          <button
            type="button"
            onClick={() => setActiveTab('sirkulasi-galon')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer ${
              activeTab === 'sirkulasi-galon'
                ? 'bg-gradient-to-r from-emerald-500/25 to-teal-500/25 text-emerald-300 border border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.45)] font-black'
                : 'text-slate-400 hover:text-emerald-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-emerald-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Retur (RMA)</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full border bg-slate-800 text-slate-300 border-slate-700">
              ({creditNoteRecords.length})
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-emerald-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'sirkulasi-galon' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 4: Inbound PO / GRN */}
          <button
            type="button"
            onClick={() => setActiveTab('po-pabrik')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer ${
              activeTab === 'po-pabrik'
                ? 'bg-gradient-to-r from-amber-500/25 to-orange-500/25 text-amber-300 border border-amber-500/60 shadow-[0_0_16px_rgba(245,158,11,0.45)] font-black'
                : 'text-slate-400 hover:text-amber-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5 text-amber-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Inbound PO / GRN</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full border bg-slate-800 text-slate-300 border-slate-700">
              ({purchaseOrders.length})
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-amber-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'po-pabrik' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 5: Stock Opname */}
          <button
            type="button"
            onClick={() => setActiveTab('blind-count')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer ${
              activeTab === 'blind-count'
                ? 'bg-gradient-to-r from-indigo-500/25 to-slate-500/25 text-indigo-300 border border-indigo-500/60 shadow-[0_0_16px_rgba(99,102,241,0.45)] font-black'
                : 'text-slate-400 hover:text-indigo-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Scale className="w-3.5 h-3.5 text-indigo-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Stock Opname</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full border bg-slate-800 text-slate-300 border-slate-700">
              (0)
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-indigo-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'blind-count' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>

          {/* Tab 6: Mutasi Gudang */}
          <button
            type="button"
            onClick={() => setActiveTab('multi-warehouse')}
            className={`group relative px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out active:scale-95 flex items-center gap-2 cursor-pointer ${
              activeTab === 'multi-warehouse'
                ? 'bg-gradient-to-r from-indigo-500/25 to-slate-500/25 text-indigo-300 border border-indigo-500/60 shadow-[0_0_16px_rgba(99,102,241,0.45)] font-black'
                : 'text-slate-400 hover:text-indigo-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            <Warehouse className="w-3.5 h-3.5 text-indigo-400 transition-transform duration-200 group-hover:scale-110" />
            <span>Mutasi Gudang</span>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded-full border bg-slate-800 text-slate-300 border-slate-700">
              ({warehouseMutations.length})
            </span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 left-2.5 right-2.5 h-0.5 rounded-full bg-indigo-400 transition-all duration-200 ease-out origin-center ${
                activeTab === 'multi-warehouse' ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-40 group-hover:scale-x-75'
              }`}
            />
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB CONTENT: 2-PANEL SPLIT FOR TAB 1 & TAB 2, OR FULL VIEW TAB 3 */}
      {/* ===================================================================== */}
      <div className="flex-1 min-h-0 overflow-hidden rounded-2xl">
        <div key={activeTab} className="h-full animate-in fade-in slide-in-from-bottom-2 duration-200">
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
                        <span>{st === 'PO Toko Terverifikasi' ? 'SO / DO Siap Muat' : st}</span>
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
                    const assignedArmada = resolveArmadaForOrder(order);
                    const armadaCompliance = assignedArmada
                      ? checkFleetDocumentCompliance(assignedArmada, state.employees)
                      : null;
                    const capCheck = assignedArmada
                      ? evaluateDispatchCapacityAndWindow(assignedArmada, order, outlets, products)
                      : null;
                    const salesRouteLabel =
                      capCheck?.orderMetrics.salesRoute || inferSalesRouteFromOrder(order, outlets);
                    const deliveryZoneLabel =
                      capCheck?.orderMetrics.deliveryZone || inferDeliveryZoneFromOrder(order, assignedArmada);
                    const storeOpeningLabel =
                      capCheck?.storeWindow || inferStoreOpeningHours(order, outlets);

                    return (
                      <div
                        key={order.id || idx}
                        className={`p-3 rounded-xl border transition-all duration-200 bg-slate-900/70 hover:bg-slate-900 ${
                          armadaCompliance?.isLocked && !isDelivered && !isInTransit
                            ? 'border-rose-500/80 shadow-[0_0_15px_rgba(244,63,94,0.2)]'
                            : isVerifiedPO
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
                                📦 SO Terverifikasi (Siap Fisik &amp; Terbitkan SJ)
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
                            <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5 flex-wrap">
                              <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                              <span>ETA: {order.time || '10:00 WIB'}</span>
                              <span className="text-cyan-300 font-mono">• Buka: {storeOpeningLabel}</span>
                            </div>
                          </div>

                          <div className="sm:text-right flex flex-col justify-between">
                            <div>
                              <div className="text-[10px] text-slate-400">Driver &amp; Armada:</div>
                              <div className="font-bold text-emerald-300 truncate">
                                🚚 {order.driver || assignedArmada?.driverName || 'Pak Bambang Sukoco'}
                              </div>
                            </div>
                            <div className="text-[10.5px] font-mono font-black text-amber-300 mt-1">
                              {capCheck
                                ? `${capCheck.orderMetrics.totalKoli} Koli • ~${capCheck.orderMetrics.estimatedWeightKg} Kg • ${capCheck.orderMetrics.estimatedVolumeM3} m³`
                                : `Muatan: ${order.totalKoli || order.totalGalon || 10} Koli / Dus`}
                            </div>
                          </div>
                        </div>

                        {/* Pemisahan Rute Sales vs Zona Pengiriman Armada + Kapasitas Fisik */}
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[9.5px]">
                          <div className="px-2 py-1 rounded-lg bg-indigo-950/35 border border-indigo-500/35 text-indigo-200 truncate" title={salesRouteLabel}>
                            <span className="font-bold text-indigo-300">💼 Rute Sales:</span> {salesRouteLabel}
                          </div>
                          <div className="px-2 py-1 rounded-lg bg-cyan-950/35 border border-cyan-500/35 text-cyan-200 truncate" title={deliveryZoneLabel}>
                            <span className="font-bold text-cyan-300">🚚 Zona Armada:</span> {deliveryZoneLabel}
                          </div>
                        </div>

                        {capCheck && capCheck.warnings.length > 0 && !isDelivered && (
                          <div className="mt-1.5 px-2 py-1 rounded-lg bg-amber-950/40 border border-amber-500/45 text-[9.5px] text-amber-200 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>
                              Kapasitas/Jam Buka: <strong>{capCheck.warnings.join(' • ')}</strong>
                            </span>
                          </div>
                        )}

                        {armadaCompliance?.isLocked && !isDelivered && !isInTransit && (
                          <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-rose-950/55 border border-rose-500/60 text-[10px] text-rose-200 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                              <span>
                                <strong>Penugasan Terkunci:</strong> {armadaCompliance.lockReasons.join(' | ')}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Items description preview + Promo, Short-Ship Recalc & FEFO Batch Lock Summary */}
                        <div className="mt-2 p-1.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[10.5px] text-slate-300 space-y-1">
                          <div className="truncate">📦 {order.items || 'Galon Aqua 19L, Dus Botol 600ml'}</div>
                          {order.isShortShipped && (
                            <div className="px-2 py-1 rounded bg-amber-950/40 border border-amber-500/45 text-[9.5px] text-amber-200 space-y-0.5">
                              <div className="font-bold text-amber-300">
                                ⚖️ DO Short-Shipped • {order.shortShippedNote || 'Penyesuaian Qty Bongkar'}
                              </div>
                              {order.promoRecalculationNote && (
                                <div className="font-mono text-[9px] text-cyan-300">
                                  {order.promoRecalculationNote}
                                </div>
                              )}
                            </div>
                          )}
                          {order.lockedPromoCodes && order.lockedPromoCodes.length > 0 && (
                            <div className="text-[9.5px] font-mono text-amber-300">
                              🎟️ Kuota Promo Terkunci di SO: {order.lockedPromoCodes.join(' + ')}
                              {typeof order.lockedPromoDiscountRp === 'number' && order.lockedPromoDiscountRp > 0
                                ? ` (-Rp ${order.lockedPromoDiscountRp.toLocaleString('id-ID')})`
                                : ''}
                            </div>
                          )}
                          {order.fefoBatchAllocations && order.fefoBatchAllocations.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <span className="text-[9px] font-bold text-emerald-300">🔒 FEFO Locked ({order.doNumber || `DO-${order.id.replace('ORD-', '')}`}):</span>
                              {order.fefoBatchAllocations.map((b, bIdx) => (
                                <span
                                  key={`${b.batchId}-${bIdx}`}
                                  className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-mono text-[9px]"
                                >
                                  {b.batchNumber} • ED {b.expiredDate} ({b.qty})
                                </span>
                              ))}
                            </div>
                          ) : !isDelivered && !isInTransit ? (
                            (() => {
                              const fefoPreview = computeFefoPickingPlan(order, inventoryBatches, products);
                              if (fefoPreview.flatAllocations.length === 0) return null;
                              return (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  <span className="text-[9px] font-bold text-cyan-300">⚡ Auto-FEFO Target:</span>
                                  {fefoPreview.flatAllocations.slice(0, 3).map((b, bIdx) => (
                                    <span
                                      key={`${b.batchId}-${bIdx}`}
                                      className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-mono text-[9px]"
                                    >
                                      {b.batchNumber} (ED {b.expiredDate}) ×{b.qty}
                                    </span>
                                  ))}
                                </div>
                              );
                            })()
                          ) : null}
                        </div>

                        {/* Inline Armada & Supir Picker for pending SJ with Compliance Lock */}
                        {!isInTransit && !isDelivered && armadaList.length > 0 && (
                          <div className="mt-2 flex items-center gap-2">
                            <label className="text-[10px] font-bold text-slate-400 shrink-0">
                              Tugaskan Armada:
                            </label>
                            <select
                              value={
                                selectedArmadaByOrder[order.id] ||
                                order.vehicleId ||
                                armadaList.find((a) =>
                                  order.driver &&
                                  a.driverName
                                    .toLowerCase()
                                    .includes(order.driver.toLowerCase().replace(/^pak\s+/i, '').trim())
                                )?.id ||
                                armadaList.find(
                                  (a) =>
                                    (a.status === 'Siap Muat' || a.status === 'Tersedia') &&
                                    !checkFleetDocumentCompliance(a, state.employees).isLocked
                                )?.id ||
                                armadaList[0]?.id ||
                                ''
                              }
                              onChange={(e) => {
                                const nextArmId = e.target.value;
                                const arm = armadaList.find((a) => a.id === nextArmId);
                                if (!arm) return;
                                const armComp = checkFleetDocumentCompliance(arm, state.employees);
                                if (armComp.isLocked) {
                                  void recordFleetAuditLog({
                                    actor: 'Kepala Gudang',
                                    action: 'ARMADA_ASSIGN_BLOCKED',
                                    targetId: arm.id,
                                    details: `Penugasan ${arm.plateNumber} ditolak pada ${order.id}: ${armComp.lockReasons.join(', ')}`,
                                  });
                                  showToast(
                                    `⛔ Tidak dapat menugaskan ${arm.plateNumber}: ${armComp.lockReasons.join(' | ')}`
                                  );
                                  return;
                                }
                                setSelectedArmadaByOrder((prev) => ({ ...prev, [order.id]: nextArmId }));
                                dispatch({
                                  type: 'ASSIGN_ORDER_DRIVER',
                                  payload: {
                                    orderId: order.id,
                                    driverName: arm.driverName,
                                    vehicleId: arm.id,
                                  },
                                });
                              }}
                              className={`flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-950 border text-[10.5px] font-bold focus:outline-none cursor-pointer ${
                                armadaCompliance?.isLocked
                                  ? 'border-rose-500/70 text-rose-300'
                                  : 'border-slate-700 text-emerald-300 focus:border-emerald-400'
                              }`}
                            >
                              {armadaList.map((arm) => {
                                const comp = checkFleetDocumentCompliance(arm, state.employees);
                                const volMax = getVehicleMaxVolumeM3(arm);
                                return (
                                  <option key={arm.id} value={arm.id} disabled={comp.isLocked}>
                                    {comp.isLocked ? '⛔ NONAKTIF · ' : ''}
                                    {arm.plateNumber} · {arm.driverName} ({arm.currentLoadKoli ?? arm.currentLoad ?? 0}/{arm.capacityKoli || arm.capacityGalon} Koli • {volMax}m³)
                                    {comp.isLocked ? ` [${comp.lockReasons[0]}]` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                        )}

                        {/* SJ Card Actions */}
                        <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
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
                            <span>{isVerifiedPO ? 'Pratinjau & Cetak SJ' : 'Cetak Surat Jalan'}</span>
                          </button>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!order.isKasirSettled && !isDelivered && (
                              <button
                                type="button"
                                onClick={() => handleOpenShortShipModal(order)}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[11px] font-bold flex items-center gap-1 border border-amber-500/45 cursor-pointer"
                                title="Catat selisih bongkar DO & hitung ulang strata promo sebelum faktur terbit"
                              >
                                <Scale className="w-3 h-3" />
                                <span>Selisih Bongkar</span>
                              </button>
                            )}

                            {!isInTransit && !isDelivered && (
                              <button
                                type="button"
                                disabled={Boolean(armadaCompliance?.isLocked)}
                                onClick={() => handleOpenFefoPickingModal(order)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition ${
                                  armadaCompliance?.isLocked
                                    ? 'bg-rose-950/50 text-rose-300 border-rose-500/40 cursor-not-allowed opacity-80'
                                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/50 cursor-pointer'
                                }`}
                                title={
                                  armadaCompliance?.isLocked
                                    ? `Terkunci: ${armadaCompliance.lockReasons.join(' | ')}`
                                    : 'Picking batch FEFO & terbitkan Surat Jalan'
                                }
                              >
                                {armadaCompliance?.isLocked ? (
                                  <>
                                    <Lock className="w-3 h-3" />
                                    <span>Terkunci (Dok. Expired)</span>
                                  </>
                                ) : (
                                  <>
                                    <Send className="w-3 h-3" />
                                    <span>{isVerifiedPO ? 'Picking FEFO & Terbitkan DO/SJ' : 'Picking FEFO & Kirim'}</span>
                                  </>
                                )}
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
            {/* SPLIT KANAN: [📡 RADAR DROP ARMADA, COMPLIANCE & MANIFEST BIAYA] */}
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
                      <span>Radar Armada &amp; Manifest Trip</span>
                      <span className="px-1.5 py-0.2 text-[9px] font-mono bg-emerald-500/20 text-emerald-300 rounded border border-emerald-400/40">
                        {activeArmadaCount} Aktif Jalan
                      </span>
                    </h2>
                    <p className="text-[10px] text-slate-400">
                      Kapasitas Kg/m³/Koli, Lock STNK/KIR/SIM, Trip Lifecycle &amp; Cost-to-Serve
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* View Switch: Armada Cards vs Manifest Perjalanan */}
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setFleetRightView('armada')}
                      className={`px-2 py-0.8 rounded cursor-pointer transition-all ${
                        fleetRightView === 'armada'
                          ? 'bg-cyan-500 text-slate-950 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      🚛 Armada ({armadaList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFleetRightView('manifest')}
                      className={`px-2 py-0.8 rounded cursor-pointer transition-all ${
                        fleetRightView === 'manifest'
                          ? 'bg-amber-400 text-slate-950 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      🧾 Manifest &amp; Biaya ({fleetManifests.length})
                    </button>
                  </div>

                  {fleetRightView === 'armada' && (
                    <div className="flex items-center gap-1 text-[10px] font-bold">
                      {(['Semua', 'Mobil', 'Roda 3 / Motor'] as const).map((tp) => (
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
                  )}
                </div>
              </div>

              {/* Telemetry Stat Bar (incl. OTIF % & Cost-to-Serve per DO) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 bg-slate-950/40 border-b border-slate-800/80 shrink-0 text-center">
                <div className="p-1.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="text-[9px] text-slate-400">Armada Aktif / Locked</div>
                  <div className="text-xs font-black text-white font-mono">
                    {activeArmadaCount} Jln{' '}
                    <span className="text-rose-400">
                      ({armadaList.filter((a) => checkFleetDocumentCompliance(a, state.employees).isLocked).length} Lck)
                    </span>
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40">
                  <div className="text-[9px] text-emerald-400">Metrik OTIF</div>
                  <div className="text-xs font-black text-emerald-300 font-mono">
                    {fleetKpi.otifPercent}% ({fleetKpi.otifPassedCount}/{fleetKpi.totalManifests})
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-amber-950/30 border border-amber-500/40">
                  <div className="text-[9px] text-amber-300">Cost-to-Serve / DO</div>
                  <div className="text-xs font-black text-amber-300 font-mono">
                    Rp {fleetKpi.avgCostToServePerDo.toLocaleString('id-ID')}
                  </div>
                </div>
                <div className="p-1.5 rounded-lg bg-cyan-950/30 border border-cyan-500/40">
                  <div className="text-[9px] text-cyan-300">Total Biaya Trip</div>
                  <div className="text-xs font-black text-cyan-300 font-mono">
                    Rp {fleetKpi.totalTripCost.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              {/* Right Content: Armada Cards OR Manifest & Biaya List */}
              {fleetRightView === 'armada' ? (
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
                    const maxVolM3 = getVehicleMaxVolumeM3(armada);
                    const currentWeightKg = Math.round(currentKoli * 17.5);
                    const currentVolM3 = Number((currentKoli * 0.042).toFixed(2));
                    const weightPct = Math.min(100, Math.round((currentWeightKg / weightInfo.kg) * 100));
                    const volPct = Math.min(100, Math.round((currentVolM3 / maxVolM3) * 100));
                    const deliveryZone = getVehicleDeliveryZone(armada);
                    const compliance = checkFleetDocumentCompliance(armada, state.employees);
                    const activeManifest =
                      fleetManifests.find(
                        (m) => m.vehicle_id === armada.id && m.trip_status !== 'Completed'
                      ) || fleetManifests.find((m) => m.vehicle_id === armada.id);

                    return (
                      <div
                        key={armada.id}
                        className={`p-3 rounded-xl border transition-all duration-200 bg-slate-900/70 ${
                          compliance.isLocked
                            ? 'border-rose-500/70 shadow-[0_0_15px_rgba(244,63,94,0.2)]'
                            : isMoving
                            ? 'border-emerald-500/60 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
                            : 'border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {/* Top Bar: Plate, Vehicle, Status */}
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs border ${
                                compliance.isLocked
                                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/50'
                                  : isViar
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                  : 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
                              }`}
                            >
                              <i className={isViar ? 'fa-solid fa-motorcycle' : 'fa-solid fa-truck-moving'}></i>
                            </div>
                            <div>
                              <div className="font-mono text-xs font-black text-white flex items-center gap-1.5">
                                <span>{armada.plateNumber}</span>
                                {compliance.isLocked && (
                                  <span className="px-1.5 py-0.2 rounded bg-rose-500/25 border border-rose-500/50 text-rose-300 text-[9px] font-bold">
                                    ⛔ LOCKED
                                  </span>
                                )}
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
                            {activeManifest?.trip_status || armada.tripStatus || armada.status || 'Siap Muat'}
                          </span>
                        </div>

                        {/* Compliance Status Strip: STNK / KIR / SIM */}
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[9.5px]">
                          <div className="flex flex-wrap items-center gap-1">
                            {[compliance.stnk, compliance.kir, compliance.sim].map((doc) => (
                              <span
                                key={doc.docName}
                                className={`px-1.5 py-0.5 rounded font-mono font-bold border ${
                                  doc.status === 'EXPIRED'
                                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                                    : doc.status === 'WARNING_SOON'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                                    : doc.status === 'VALID'
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    : 'bg-slate-800 text-slate-400 border-slate-700'
                                }`}
                                title={doc.label}
                              >
                                {doc.status === 'EXPIRED' ? '⛔' : doc.status === 'VALID' ? '✓' : '⚠️'} {doc.docName}:{' '}
                                {doc.expiryDate || 'N/A'}
                              </span>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenComplianceModal(armada)}
                            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[9.5px] font-bold cursor-pointer"
                          >
                            Perbarui STNK/KIR
                          </button>
                        </div>

                        {/* Driver & Zona Pengiriman Armada */}
                        <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <div className="text-[10px] text-slate-400">Driver Pengemudi:</div>
                            <div className="font-bold text-white flex items-center gap-1">
                              <span>👤 {armada.driverName || 'Supir Standby'}</span>
                            </div>
                            <div className="text-[9.5px] text-slate-400 mt-0.5">
                              Jam Kerja: {armada.operatingWindow || '07:00 - 17:00 WIB'}
                            </div>
                          </div>

                          <div>
                            <div className="text-[10px] text-slate-400">Zona Pengiriman Armada:</div>
                            <div className="text-[10.5px] font-semibold text-cyan-300 truncate" title={deliveryZone}>
                              {deliveryZone}
                            </div>
                            <div className="text-[9.5px] text-emerald-300 truncate mt-0.5" title={armada.currentRoute}>
                              {armada.currentRoute || 'Standby Depo'}
                            </div>
                          </div>
                        </div>

                        {/* 3-Dimensi Kapasitas: Koli, Berat (Kg), Volume (m³) */}
                        <div className="mt-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5 text-[9.5px]">
                          <div className="grid grid-cols-3 gap-2 font-mono">
                            <div>
                              <span className="text-slate-400 block">Koli/Unit</span>
                              <strong className="text-emerald-300">
                                {currentKoli}/{maxKoli} ({loadPct}%)
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Berat (Kg)</span>
                              <strong className={weightPct > 100 ? 'text-rose-400' : 'text-amber-300'}>
                                {currentWeightKg}/{weightInfo.kg} Kg
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Volume (m³)</span>
                              <strong className={volPct > 100 ? 'text-rose-400' : 'text-cyan-300'}>
                                {currentVolM3}/{maxVolM3} m³
                              </strong>
                            </div>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                loadPct >= 95
                                  ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                                  : 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                              }`}
                              style={{ width: `${Math.min(100, loadPct)}%` }}
                            />
                          </div>
                        </div>

                        {/* Trip Lifecycle Stepper (Loading -> Departed -> Arrived -> Unloading -> Completed) */}
                        {activeManifest && (
                          <div className="mt-2 p-2 rounded-lg bg-slate-950/55 border border-slate-800/90 space-y-1.5">
                            <div className="flex items-center justify-between text-[9.5px]">
                              <span className="font-bold text-slate-300">
                                Status Trip ({activeManifest.id} • {activeManifest.do_count} DO):
                              </span>
                              <span className="font-mono text-amber-300 font-bold">
                                Cost/DO: Rp {activeManifest.cost_to_serve_per_do.toLocaleString('id-ID')} •{' '}
                                {activeManifest.otif_passed ? 'OTIF ✓' : 'OTIF ⚠️'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                              {TRIP_LIFECYCLE_STEPS.map((step) => {
                                const currentIdx = TRIP_LIFECYCLE_STEPS.indexOf(activeManifest.trip_status);
                                const stepIdx = TRIP_LIFECYCLE_STEPS.indexOf(step);
                                const isCurrent = step === activeManifest.trip_status;
                                const isPassed = stepIdx < currentIdx;
                                return (
                                  <button
                                    key={step}
                                    type="button"
                                    disabled={compliance.isLocked && step !== 'Loading'}
                                    onClick={() => void handleAdvanceArmadaTrip(activeManifest, step, armada)}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition cursor-pointer shrink-0 ${
                                      isCurrent
                                        ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-black'
                                        : isPassed
                                        ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/40'
                                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                                    } disabled:opacity-40 disabled:cursor-not-allowed`}
                                    title={`Ubah tahap perjalanan ke ${step}`}
                                  >
                                    {step}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Quick Action Footer */}
                        <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                          {activeManifest ? (
                            <button
                              type="button"
                              onClick={() => handleOpenManifestCostModal(activeManifest)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[10.5px] font-bold transition border border-amber-500/40 cursor-pointer"
                            >
                              💰 Biaya Trip &amp; OTIF (Rp {activeManifest.total_trip_cost.toLocaleString('id-ID')})
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-500 font-mono">
                              Siap di-assign DO baru
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingArmada(armada);
                              setTempKoliLoad(currentKoli);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10.5px] font-bold transition border border-slate-700 cursor-pointer"
                          >
                            📦 Edit Muatan Armada
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
                  {fleetManifests.map((manifest) => (
                    <div
                      key={manifest.id}
                      className="p-3 rounded-xl border border-slate-800 bg-slate-900/75 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800 flex-wrap">
                        <div>
                          <div className="font-mono text-xs font-black text-amber-300 flex items-center gap-2">
                            <span>{manifest.id}</span>
                            <span className="text-white">• {manifest.plate_number}</span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Driver: <strong className="text-slate-200">{manifest.driver_name}</strong> • {manifest.do_count} DO ({manifest.do_ids.join(', ')})
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${
                            manifest.otif_passed
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                          }`}
                        >
                          {manifest.otif_passed ? '✓ OTIF PASS' : '⚠️ OTIF MISS'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[9.5px]">
                        <div className="px-2 py-1 rounded bg-indigo-950/35 border border-indigo-500/35 text-indigo-200 truncate">
                          <strong>Rute Sales:</strong> {manifest.sales_route}
                        </div>
                        <div className="px-2 py-1 rounded bg-cyan-950/35 border border-cyan-500/35 text-cyan-200 truncate">
                          <strong>Zona Armada:</strong> {manifest.delivery_zone}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 p-2 rounded-lg bg-slate-950/60 border border-slate-800 text-[10px] font-mono">
                        <div>
                          <span className="text-slate-400 block">Berat / Vol / Koli</span>
                          <strong className="text-white">
                            {manifest.total_weight_kg}Kg · {manifest.total_volume_m3}m³ · {manifest.total_koli}Kl
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">BBM/Tol/Prk/Mkn</span>
                          <strong className="text-cyan-300">
                            Rp {manifest.total_trip_cost.toLocaleString('id-ID')}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Cost-to-Serve / DO</span>
                          <strong className="text-amber-300">
                            Rp {manifest.cost_to_serve_per_do.toLocaleString('id-ID')}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1 overflow-x-auto">
                          {TRIP_LIFECYCLE_STEPS.map((step) => {
                            const isCurrent = step === manifest.trip_status;
                            const armMatch = armadaList.find((a) => a.id === manifest.vehicle_id);
                            return (
                              <button
                                key={step}
                                type="button"
                                onClick={() => void handleAdvanceArmadaTrip(manifest, step, armMatch)}
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                  isCurrent
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-black'
                                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                                }`}
                              >
                                {step}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenManifestCostModal(manifest)}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[10px] font-black border border-amber-500/45 cursor-pointer"
                        >
                          Input Biaya &amp; OTIF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsImportModalOpen(true)}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 font-bold text-xs flex items-center gap-1.5 transition border border-cyan-500/40 cursor-pointer shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import CSV / Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsProductModalOpen(true)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 transition shadow-[0_0_12px_rgba(16,185,129,0.35)] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah SKU</span>
                  </button>
                </div>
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
                              SKU: {p.sku_code || p.sku || p.id}
                            </span>
                            {p.barcode && p.barcode !== (p.sku_code || p.sku || p.id) ? (
                              <span className="font-mono text-[10px] text-cyan-300 bg-cyan-950/40 px-1.5 py-0.2 rounded border border-cyan-800/40">
                                ║ Barcode: {p.barcode}
                              </span>
                            ) : (
                              <span className="text-[9.5px] text-slate-400 italic bg-slate-900/90 px-1.5 py-0.2 rounded border border-slate-700">
                                Non-Barcode • Pakai SKU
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

                      {/* Bottom details: Price B2B, MOQ, Nearest FEFO Batch, Quarantine WH & Expiry Coverage Risk */}
                      {(() => {
                        const riskInfo = expiryRiskByProductId[p.id];
                        const nearestBatch = riskInfo?.nearestActiveBatch || activeWhBatches.find((b) => b.product_id === p.id && b.qty > 0);
                        const qQty = riskInfo?.quarantineQty ?? (p.quarantineStock || 0);
                        return (
                          <div className="mt-2 pt-1.5 border-t border-slate-800/80 space-y-1.5 text-[10.5px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-slate-400">
                                Harga Grosir B2B:{' '}
                                <span className="font-mono font-bold text-emerald-300">
                                  Rp {(p.b2bPrice || p.price_distributor || p.priceToko || p.flatPrice || 0).toLocaleString('id-ID')}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-slate-400 text-[10px]">
                                {nearestBatch && (
                                  <span className="px-1.5 py-0.2 rounded bg-cyan-950/60 border border-cyan-500/35 text-cyan-300 font-mono text-[9.5px]">
                                    FEFO: {nearestBatch.batch_number} (ED {nearestBatch.expired_date} • {nearestBatch.qty})
                                  </span>
                                )}
                                {qQty > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setMasterRightPanelTab('quarantine')}
                                    className="px-1.5 py-0.2 rounded bg-rose-950/50 border border-rose-500/45 text-rose-300 font-mono text-[9.5px] font-bold cursor-pointer hover:bg-rose-900/50"
                                  >
                                    🔒 Karantina WH: {qQty}
                                  </button>
                                )}
                                <span className="font-mono text-amber-300 font-semibold">
                                  MOQ: {p.moq || 1} {p.unit}
                                </span>
                                <span>•</span>
                                <span>Buffer: {p.minStock || 10} {p.unit}</span>
                              </div>
                            </div>

                            {riskInfo?.isExpiryRisk && (
                              <div className="px-2 py-1 rounded-lg bg-rose-950/40 border border-rose-500/50 text-[10px] text-rose-200 flex items-center justify-between gap-2">
                                <span className="font-bold">
                                  ⚠️ Risiko Expired: {riskInfo.riskMessage} (Laku ~{riskInfo.avgDailySales}/hr)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setMasterRightPanelTab('quarantine')}
                                  className="px-1.5 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 font-bold text-[9px] shrink-0 cursor-pointer"
                                >
                                  Cek Karantina →
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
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
                      : masterRightPanelTab === 'quarantine'
                      ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                      : 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                  }`}>
                    {masterRightPanelTab === 'movements' ? (
                      <History className="w-4 h-4" />
                    ) : masterRightPanelTab === 'quarantine' ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
                      <span>
                        {masterRightPanelTab === 'movements'
                          ? 'Riwayat Mutasi Stok (InventoryMovements)'
                          : masterRightPanelTab === 'batches'
                          ? 'Monitor Batch Active WH & FEFO Lock'
                          : masterRightPanelTab === 'quarantine'
                          ? 'Gudang Karantina (QUARANTINE_WH) & Risiko ED'
                          : 'Status Buffer & Alert Stok Kritis'}
                      </span>
                      <span className={`px-1.5 py-0.2 text-[9px] font-mono rounded border ${
                        masterRightPanelTab === 'movements'
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : masterRightPanelTab === 'batches'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : masterRightPanelTab === 'quarantine'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      }`}>
                        {masterRightPanelTab === 'movements'
                          ? `${inventoryMovements.length} Log`
                          : masterRightPanelTab === 'batches'
                          ? `${activeWhBatches.filter((b) => b.qty > 0).length} Batch Aktif`
                          : masterRightPanelTab === 'quarantine'
                          ? `${totalQuarantineUnits} Unit Karantina`
                          : `${bufferAnalysis.criticalCount} Emergency`}
                      </span>
                    </h2>
                    <p className="text-[10px] text-slate-400">
                      {masterRightPanelTab === 'movements'
                        ? 'Audit mutasi stok real-time: Allocate PO Toko, Outbound DO, & Inbound Pabrik'
                        : masterRightPanelTab === 'batches'
                        ? 'Urutan prioritas keluar FEFO (First-Expired, First-Out) Active WH'
                        : masterRightPanelTab === 'quarantine'
                        ? 'Isolasi stok karantina (terpisah dari FEFO) & deteksi Stock Coverage > Sisa ED'
                        : 'Sentinel ambang batas aman buffer depo (≤10% darurat, ≤30% menipis)'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-bold flex-wrap">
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
                      onClick={() => setMasterRightPanelTab('batches')}
                      className={`px-2 py-1 rounded cursor-pointer transition-all flex items-center gap-1 ${
                        masterRightPanelTab === 'batches'
                          ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>⏳ Batch FEFO</span>
                      <span className="px-1 rounded bg-slate-800 text-[9px] font-mono">
                        {products.length === 0 ? 0 : activeWhBatches.filter((b) => b.qty > 0).length}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMasterRightPanelTab('quarantine')}
                      className={`px-2 py-1 rounded cursor-pointer transition-all flex items-center gap-1 ${
                        masterRightPanelTab === 'quarantine'
                          ? 'bg-amber-500/25 text-amber-300 border border-amber-500/50 font-black'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>🔒 Karantina WH</span>
                      <span
                        className={`px-1 rounded text-[9px] font-mono ${
                          products.length > 0 && (highExpiryRiskItems.length > 0 || quarantineBatches.length > 0 || pendingQcReturns.length > 0)
                            ? 'bg-rose-500/30 text-rose-200'
                            : 'bg-slate-800'
                        }`}
                      >
                        {products.length === 0 ? 0 : (quarantineBatches.length + highExpiryRiskItems.length + pendingQcReturns.length)}
                      </span>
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

              {masterRightPanelTab === 'batches' ? (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                  {activeWhBatches
                    .filter((b) =>
                      !skuSearchQuery.trim() ||
                      b.batch_number.toLowerCase().includes(skuSearchQuery.toLowerCase()) ||
                      b.product_name.toLowerCase().includes(skuSearchQuery.toLowerCase())
                    )
                    .map((batch, idx) => {
                      const dExp = daysUntilExpiry(batch.expired_date);
                      const isNearExp = dExp <= 45;
                      return (
                        <div
                          key={batch.id}
                          className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
                            batch.qty <= 0
                              ? 'border-slate-800/70 bg-slate-900/40 opacity-50'
                              : isNearExp
                              ? 'border-amber-500/50 bg-amber-950/15'
                              : 'border-slate-800 bg-slate-900/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono text-[9.5px] font-black">
                                #{idx + 1} FEFO
                              </span>
                              <span className="font-mono font-black text-emerald-300">
                                {batch.batch_number}
                              </span>
                              {batch.po_number && (
                                <span className="text-[9.5px] font-mono text-slate-400">
                                  ({batch.po_number})
                                </span>
                              )}
                            </div>
                            <span
                              className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                isNearExp
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              }`}
                            >
                              ED: {batch.expired_date} ({dExp} hr)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white truncate">{batch.product_name}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-black text-cyan-300">
                                Sisa: {batch.qty} / {batch.initial_qty} {batch.unit || 'Unit'}
                              </span>
                              {batch.qty > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenMoveToQuarantineModal(batch)}
                                  className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[10px] font-bold cursor-pointer"
                                >
                                  🔒 Karantina
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              ) : masterRightPanelTab === 'quarantine' ? (
                <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                  {/* KPI Karantina & Risiko ED */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-amber-950/30 border border-amber-500/45">
                      <div className="text-[9px] text-amber-300 uppercase font-bold">Batch Karantina</div>
                      <div className="text-sm font-black text-amber-200 font-mono">
                        {quarantineBatches.length} Batch
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-rose-950/30 border border-rose-500/45">
                      <div className="text-[9px] text-rose-300 uppercase font-bold">Stok QUARANTINE_WH</div>
                      <div className="text-sm font-black text-rose-200 font-mono">
                        {totalQuarantineUnits} Unit
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-orange-950/30 border border-orange-500/45">
                      <div className="text-[9px] text-orange-300 uppercase font-bold">Risiko Expired</div>
                      <div className="text-sm font-black text-orange-200 font-mono">
                        {highExpiryRiskItems.length} SKU
                      </div>
                    </div>
                  </div>

                  {/* Peringatan Risiko Expired (Stock Coverage Days > Remaining Expiry Days) */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                        <span>Peringatan Risiko Expired (Coverage &gt; Sisa ED)</span>
                      </span>
                      <span className="text-[9.5px] font-mono text-slate-400">
                        Rumus: Stock / Avg Sales &gt; Sisa ED
                      </span>
                    </div>

                    {highExpiryRiskItems.length === 0 ? (
                      <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/35 text-xs text-emerald-300 font-semibold">
                        ✓ Seluruh SKU aktif memiliki Stock Coverage Days di bawah sisa hari kedaluwarsa batch terdekat.
                      </div>
                    ) : (
                      highExpiryRiskItems.map((risk) => (
                        <div
                          key={risk.productId}
                          className="p-3 rounded-xl border border-rose-500/60 bg-rose-950/25 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{risk.productName}</div>
                              <div className="text-[10px] text-rose-200 mt-0.5">
                                {risk.riskMessage}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-200 font-mono text-[9.5px] font-black shrink-0">
                              Coverage {risk.stockCoverageDays} hr &gt; ED {risk.daysToNearestExpiry} hr
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-rose-500/30 text-[10px]">
                            <span className="font-mono text-slate-300">
                              Stok Aktif: <strong>{risk.activeStock}</strong> • Avg Laku: <strong>{risk.avgDailySales}/hr</strong> • Batch FEFO:{' '}
                              <strong className="text-amber-300">{risk.nearestActiveBatch?.batch_number}</strong>
                            </span>
                            {risk.nearestActiveBatch && risk.nearestActiveBatch.qty > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenMoveToQuarantineModal(risk.nearestActiveBatch!)}
                                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-500/50 font-bold text-[10px] cursor-pointer"
                              >
                                🔒 Isolasi ke QUARANTINE_WH
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Panel Retur Penjualan (Sales Return) & Inspeksi QC Good vs Bad Stock */}
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Sales Return (QUARANTINE_WH) &amp; Credit Note ({creditNoteRecords.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenCreateReturnModal}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-500/50 font-bold text-[10px] cursor-pointer flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Terima Retur ke QUARANTINE_WH</span>
                      </button>
                    </div>

                    {creditNoteRecords.map((cn) => {
                      const isPendingQc = cn.sales_return_status === 'IN_QUARANTINE_QC';
                      const primaryLine = cn.items[0];
                      return (
                        <div
                          key={cn.id}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            isPendingQc
                              ? 'border-cyan-500/60 bg-cyan-950/25'
                              : 'border-emerald-500/40 bg-emerald-950/15'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.2 rounded bg-slate-950 text-cyan-300 border border-cyan-500/40 font-mono text-[9.5px] font-black">
                                {cn.cn_number ? `${cn.cn_number} (${cn.return_id})` : cn.return_id}
                              </span>
                              <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-300 border border-slate-700 font-mono text-[9px] flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5 text-amber-400" />
                                Faktur Immutable: {cn.invoice_id}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[9.5px] border ${
                                isPendingQc
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/50'
                                  : 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                              }`}
                            >
                              {isPendingQc ? '⏳ Menunggu QC Good vs Bad' : '✓ Credit Note Terbit'}
                            </span>
                          </div>

                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{cn.customer_name}</div>
                              <div className="text-[10.5px] text-slate-300 mt-0.5">
                                {primaryLine
                                  ? `${cn.total_return_qty} ${primaryLine.unit} ${primaryLine.productName}`
                                  : `${cn.total_return_qty} Unit Retur`}
                              </div>
                              <div className="text-[9.5px] text-amber-200/90 mt-0.5">
                                Alasan: {cn.reason}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono font-black text-cyan-300">
                                Rp {cn.amount.toLocaleString('id-ID')}
                              </div>
                              {!isPendingQc ? (
                                <div className="text-[9px] font-mono text-emerald-300 mt-0.5">
                                  Good: {cn.good_qty} → ACTIVE_WH • Bad: {cn.bad_qty} → AFKIR
                                </div>
                              ) : (
                                <div className="text-[9px] font-mono text-amber-300 mt-0.5">
                                  Tertahan di QUARANTINE_WH
                                </div>
                              )}
                            </div>
                          </div>

                          {isPendingQc ? (
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-cyan-500/25">
                              <span className="text-[9.5px] text-slate-400">
                                Credit Note otomatis terbit &amp; memotong piutang AR setelah QC selesai.
                              </span>
                              <button
                                type="button"
                                onClick={() => handleOpenQcReturnModal(cn)}
                                className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-black text-[10px] cursor-pointer shrink-0"
                              >
                                🔍 Inspeksi QC Good vs Bad → Terbit CN
                              </button>
                            </div>
                          ) : (
                            <div className="pt-1.5 border-t border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono">
                              <span className="text-emerald-300">
                                {cn.applied_ar_amount > 0
                                  ? `Potong AR (${cn.applied_receivable_id || 'Piutang'}): Rp ${cn.applied_ar_amount.toLocaleString('id-ID')}`
                                  : `Unapplied Credit Outlet: Rp ${cn.unapplied_credit_amount.toLocaleString('id-ID')}`}
                              </span>
                              <span className="text-slate-400">
                                QC: {cn.qc_inspected_by || 'Kepala Gudang'}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Daftar Stok Gudang Karantina (QUARANTINE_WH) */}
                  <div className="space-y-2 pt-1">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Daftar Batch Gudang Karantina (QUARANTINE_WH)</span>
                      </span>
                      <span className="text-[9.5px] font-mono text-slate-400">
                        Dikecualikan dari FEFO Picking
                      </span>
                    </div>

                    {quarantineBatches.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                        Tidak ada stok tertahan di Gudang Karantina (QUARANTINE_WH).
                      </div>
                    ) : (
                      quarantineBatches.map((qb) => {
                        const dExp = daysUntilExpiry(qb.expired_date);
                        const linkedReturn = creditNoteRecords.find(
                          (r) =>
                            r.sales_return_status === 'IN_QUARANTINE_QC' &&
                            (r.quarantine_batch_id === qb.id ||
                              (qb.return_id && r.return_id === qb.return_id))
                        );
                        return (
                          <div
                            key={qb.id}
                            className="p-3 rounded-xl border border-amber-500/50 bg-amber-950/20 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-200 border border-amber-500/50 font-mono text-[9.5px] font-black">
                                  QUARANTINE_WH
                                </span>
                                <span className="font-mono font-black text-white">{qb.batch_number}</span>
                              </div>
                              <span className="font-mono text-[10px] font-bold text-rose-300">
                                ED: {qb.expired_date} ({dExp} hr)
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white truncate">{qb.product_name}</span>
                              <span className="font-mono font-black text-amber-300 shrink-0">
                                {qb.qty} {qb.unit || 'Unit'}
                              </span>
                            </div>

                            {qb.quarantine_reason && (
                              <div className="text-[10px] text-amber-200/90 bg-slate-950/60 px-2 py-1 rounded border border-amber-500/30">
                                Alasan Isolasi: {qb.quarantine_reason}
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                              {linkedReturn ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenQcReturnModal(linkedReturn)}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-500/50 font-bold text-[10px] cursor-pointer"
                                >
                                  🔍 Inspeksi QC Retur ({linkedReturn.return_id}) → Credit Note
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={isProcessingQuarantine}
                                    onClick={() => void handleProcessQuarantineBatch(qb, 'RELEASE_TO_ACTIVE')}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/45 font-bold text-[10px] cursor-pointer disabled:opacity-50"
                                  >
                                    ✓ Lolos QC → Active WH
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isProcessingQuarantine}
                                    onClick={() => void handleProcessQuarantineBatch(qb, 'DISPOSE_AFKIR')}
                                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/45 font-bold text-[10px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Afkir / Musnahkan</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : masterRightPanelTab === 'buffer' ? (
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
                      { id: 'OUTBOUND_SURAT_JALAN', label: '🚚 Muat Surat Jalan' },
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
                          Terbitkan PO di Kepala Toko, muat Surat Jalan, atau selesaikan faktur di Kasir untuk melihat log mutasi real-time.
                        </p>
                      </div>
                    ) : (
                      filteredMovements.map((mv) => {
                        const badgeStyle =
                          mv.type === 'ALLOCATE_PO'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : mv.type === 'OUTBOUND_KASIR' || mv.type === 'OUTBOUND_SURAT_JALAN'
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
        {/* TAB 3: RETUR BARANG & KLAIM (RMA) B2B */}
        {/* =================================================================== */}
        {activeTab === 'sirkulasi-galon' && (() => {
          const totalRma = creditNoteRecords.length;
          const waitingVerif = creditNoteRecords.filter(r => r.sales_return_status === 'IN_QUARANTINE_QC').length;
          const goodStock = creditNoteRecords.filter(r => r.sales_return_status === 'QC_INSPECTED_CN_ISSUED').length;
          const quarantineOrPrincipal = creditNoteRecords.filter(r => r.sales_return_status === 'IN_QUARANTINE_QC').length;

          const filteredRma = creditNoteRecords.filter((r) => {
            if (rmaFilter === 'Semua') return true;
            if (rmaFilter === 'Layak Jual') return r.sales_return_status === 'QC_INSPECTED_CN_ISSUED' && r.good_qty > 0;
            if (rmaFilter === 'Rusak/Expired') return r.sales_return_status === 'QC_INSPECTED_CN_ISSUED' && r.bad_qty > 0;
            if (rmaFilter === 'Klaim Prinsipal') return Boolean(r.cn_number);
            if (rmaFilter === 'Selesai') return r.sales_return_status === 'QC_INSPECTED_CN_ISSUED';
            return true;
          });

          return (
            <div className="h-full flex flex-col min-h-0 overflow-hidden bg-slate-900/60 rounded-2xl border border-slate-800 backdrop-blur-xl p-4 space-y-4 overflow-y-auto">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/80 border border-emerald-500/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center font-black">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-black text-white">
                      Retur Barang &amp; Klaim (RMA) B2B
                    </h2>
                    <p className="text-xs text-slate-400">
                      Pengelolaan retur toko, inspeksi QC karantina, dan klaim nota kredit (CN) ke prinsipal / AR.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCreateReturnModal}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer transition flex items-center gap-2"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>+ Buat Pengajuan Retur (RMA)</span>
                </button>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold uppercase">Total Pengajuan RMA</div>
                  <div className="text-lg font-black text-white font-mono mt-1">{totalRma}</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40">
                  <div className="text-[10px] text-amber-300 font-bold uppercase">Menunggu Verifikasi QC</div>
                  <div className="text-lg font-black text-amber-200 font-mono mt-1">{waitingVerif}</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/40">
                  <div className="text-[10px] text-emerald-300 font-bold uppercase">Stok Layak Jual (Good)</div>
                  <div className="text-lg font-black text-emerald-200 font-mono mt-1">{goodStock}</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40">
                  <div className="text-[10px] text-rose-300 font-bold uppercase">Karantina / Klaim Prinsipal</div>
                  <div className="text-lg font-black text-rose-200 font-mono mt-1">{quarantineOrPrincipal}</div>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-bold">
                {(['Semua', 'Layak Jual', 'Rusak/Expired', 'Klaim Prinsipal', 'Selesai'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRmaFilter(f)}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                      rmaFilter === f
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 shadow-xs'
                        : 'bg-slate-950/60 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {/* Table */}
              <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 text-[10.5px]">
                        <th className="py-3 px-4">No. RMA</th>
                        <th className="py-3 px-4">Tanggal</th>
                        <th className="py-3 px-4">Mitra B2B</th>
                        <th className="py-3 px-4">Ref. SJ / Faktur</th>
                        <th className="py-3 px-4">SKU &amp; Qty</th>
                        <th className="py-3 px-4">Kondisi (Good/Bad)</th>
                        <th className="py-3 px-4">Tindak Lanjut</th>
                        <th className="py-3 px-4 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-200">
                      {filteredRma.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-500">
                            Belum ada pengajuan Retur Barang &amp; Klaim (RMA) B2B.
                          </td>
                        </tr>
                      ) : (
                        filteredRma.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-800/30">
                            <td className="py-3 px-4 font-bold text-emerald-300">{r.return_id}</td>
                            <td className="py-3 px-4 text-slate-400">{r.created_at?.slice(0, 10) || '2026-12-26'}</td>
                            <td className="py-3 px-4 font-bold text-white">{r.customer_name}</td>
                            <td className="py-3 px-4 text-cyan-300">{r.invoice_id}</td>
                            <td className="py-3 px-4">
                              {r.items.map((it, idx) => (
                                <div key={idx}>
                                  {it.productName} — <strong className="text-white">{it.returnQty} {it.unit}</strong>
                                </div>
                              ))}
                            </td>
                            <td className="py-3 px-4">
                              <span className="text-amber-300">{r.reason}</span>
                            </td>
                            <td className="py-3 px-4 text-slate-300">
                              {r.cn_number ? `Terbit ${r.cn_number}` : 'Menunggu QC'}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {r.sales_return_status === 'IN_QUARANTINE_QC' ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenQcReturnModal(r)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold hover:bg-amber-500/30 cursor-pointer"
                                >
                                  Inspeksi QC
                                </button>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                  {r.sales_return_status}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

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
                    <span>Penerimaan Barang (Inbound PO / GRN)</span>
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
                  <p className="text-[10px] text-slate-500 mt-0.5">Tunggu PO yang disetujui Manager atau pilih filter "Semua".</p>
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

                                {(log.batchNumber || log.expiredDate) && (
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                                    {log.batchNumber && (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">
                                        Batch: {log.batchNumber}
                                      </span>
                                    )}
                                    {log.expiredDate && (
                                      <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold">
                                        ED: {log.expiredDate}
                                      </span>
                                    )}
                                  </div>
                                )}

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

        {/* =================================================================== */}
        {/* TAB 5: STOCK OPNAME (BLIND COUNT) */}
        {/* =================================================================== */}
        {activeTab === 'blind-count' && (
          <div className="h-full flex flex-col min-h-0 overflow-hidden bg-slate-900/60 rounded-2xl border border-slate-800 backdrop-blur-xl p-4 space-y-4 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/80 border border-indigo-500/30">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 flex items-center justify-center font-black">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-black text-white">
                    Stock Opname (Blind Count) Gudang
                  </h2>
                  <p className="text-xs text-slate-400">
                    Masukkan jumlah fisik riil di gudang TANPA menampilkan angka stok sistem. Kirim hasil opname ke Manager untuk rekonsiliasi.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={products.length === 0}
                onClick={() => void handleSendStockOpname()}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-slate-700 hover:from-indigo-500 hover:to-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs shadow-[0_0_15px_rgba(99,102,241,0.4)] cursor-pointer transition flex items-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Kirim ke Manager</span>
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300 block">Catatan / Keterangan Opname Fisik:</label>
              <input
                type="text"
                value={blindCountNotes}
                onChange={(e) => setBlindCountNotes(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-bold"
                placeholder="Contoh: Opname fisik akhir bulan Gudang Pusat"
              />
            </div>

            <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 text-[10.5px]">
                      <th className="py-3 px-4">SKU / Kode</th>
                      <th className="py-3 px-4">Nama Produk Master</th>
                      <th className="py-3 px-4">Kategori</th>
                      <th className="py-3 px-4">Satuan</th>
                      <th className="py-3 px-4 text-right w-44">Jumlah Fisik Riil (Blind)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-200">
                    {products.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-bold text-indigo-300">{p.sku_code || p.sku || p.id}</td>
                        <td className="py-3 px-4 font-black text-white">{p.name}</td>
                        <td className="py-3 px-4 text-slate-400">{p.category || 'Umum'}</td>
                        <td className="py-3 px-4 text-slate-400">{p.unit || 'Unit'}</td>
                        <td className="py-3 px-4 text-right">
                          <input
                            type="number"
                            min={0}
                            value={blindCountQtys[p.id] ?? ''}
                            onChange={(e) =>
                              setBlindCountQtys({
                                ...blindCountQtys,
                                [p.id]: Math.max(0, parseInt(e.target.value) || 0),
                              })
                            }
                            placeholder="0 (Ketik fisik)"
                            className="w-36 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono font-black text-right text-sm focus:border-indigo-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 6: MUTASI MULTI-GUDANG */}
        {/* =================================================================== */}
        {activeTab === 'multi-warehouse' && (
          <div className="h-full flex flex-col min-h-0 overflow-hidden bg-slate-900/60 rounded-2xl border border-slate-800 backdrop-blur-xl p-4 space-y-4 overflow-y-auto">
            <div className="glass-panel p-5 rounded-2xl border border-indigo-500/30 bg-slate-900/90 shadow-xl flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 flex items-center justify-center font-black">
                  <Warehouse className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-black text-white">
                    Formulir Mutasi Multi-Gudang &amp; Transfer Antar Depo
                  </h2>
                  <p className="text-xs text-slate-400">
                    Transfer stok antar gudang/depo (Pusat &lt;-&gt; Transit) dengan Surat Jalan Internal otomatis.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSendWarehouseMutation} className="glass-panel p-5 rounded-2xl border border-slate-800 bg-slate-900/90 space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block">Gudang Asal:</label>
                  <input
                    type="text"
                    disabled
                    value="Gudang Pusat Utama (Depo Hub)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 font-bold"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block">Gudang / Depo Tujuan:</label>
                  <select
                    value={mutToWarehouse}
                    onChange={(e) => setMutToWarehouse(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  >
                    <option value="Gudang Transit Makassar">Gudang Transit Makassar</option>
                    <option value="Depo Cabang Timur">Depo Cabang Timur</option>
                    <option value="Depo Cabang Utara">Depo Cabang Utara</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block">Pilih SKU Produk:</label>
                  <select
                    value={mutProductId}
                    onChange={(e) => setMutProductId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  >
                    {products.length === 0 ? (
                      <option value="">Belum ada SKU — isi di Master SKU terlebih dahulu</option>
                    ) : (
                      <>
                        <option value="">-- Pilih SKU Produk --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku_code || p.sku || p.id})
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block">Jumlah Mutasi (Qty):</label>
                  <input
                    type="number"
                    min={0}
                    value={mutQty}
                    onChange={(e) => setMutQty(e.target.value)}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block">Nomor Plat Angkutan:</label>
                  <input
                    type="text"
                    value={mutPlate}
                    onChange={(e) => setMutPlate(e.target.value)}
                    placeholder="Cth: B 1234 ABC"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 block">Nama Supir / Kurir:</label>
                  <input
                    type="text"
                    value={mutDriver}
                    onChange={(e) => setMutDriver(e.target.value)}
                    placeholder="Nama Supir"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-300 block">Catatan Mutasi Internal:</label>
                <input
                  type="text"
                  value={mutNotes}
                  onChange={(e) => setMutNotes(e.target.value)}
                  placeholder="Transfer stok rutin buffer cabang"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={!mutProductId || !products.some((p) => p.id === mutProductId) || !(Number(mutQty) > 0)}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-slate-700 hover:from-indigo-500 hover:to-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black shadow-[0_0_15px_rgba(99,102,241,0.4)] cursor-pointer transition flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  <span>Kirim Mutasi Antar Gudang</span>
                </button>
              </div>
            </form>

            <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
              <div className="p-3.5 border-b border-slate-800 bg-slate-950/80 font-bold text-white text-xs">
                Riwayat Surat Jalan Mutasi Internal Multi-Gudang
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-[10.5px]">
                      <th className="py-3 px-4">No. SJ Internal</th>
                      <th className="py-3 px-4">Tanggal</th>
                      <th className="py-3 px-4">Asal -&gt; Tujuan</th>
                      <th className="py-3 px-4">Detail Produk &amp; Qty</th>
                      <th className="py-3 px-4">Kurir / Armada</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-200">
                    {warehouseMutations.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          Belum ada catatan mutasi multi-gudang.
                        </td>
                      </tr>
                    ) : (
                      warehouseMutations.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-4 font-bold text-indigo-300">{m.mutationNumber}</td>
                          <td className="py-3 px-4 text-slate-400">{m.transferDate}</td>
                          <td className="py-3 px-4">
                            <div>{m.fromWarehouse}</div>
                            <div className="text-[10px] text-indigo-400 font-bold">↳ {m.toWarehouse}</div>
                          </td>
                          <td className="py-3 px-4">
                            {m.items.map((it, idx) => (
                              <div key={idx}>
                                {it.productName} — <strong className="text-white">{it.qty} {it.unit}</strong>
                              </div>
                            ))}
                          </td>
                          <td className="py-3 px-4">
                            <div>{m.driverName}</div>
                            <div className="text-[10px] text-slate-400">{m.plateNumber}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                              {m.status}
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
        </div>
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

      {/* 3b. Modal Import CSV / Excel (Dry-Run & Inject Master SKU) */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-5xl max-h-[88vh] flex flex-col rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-slate-300 shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between bg-slate-950/70 [body.light-theme_&]:bg-slate-50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center">
                  <Upload className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                    Import Master SKU, Batch FEFO &amp; Stok (.xlsx / .csv / .json)
                  </h3>
                  <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Validasi Dry-Run sebelum inject data dengan dukungan kode_sku &amp; barcode_id berdampingan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-200 transition cursor-pointer"
                title="Tutup Modal Import"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 p-5 overflow-y-auto custom-scrollbar">
              <DbProductsImportPanel
                roleLabel="Master SKU & Kepala Gudang"
                products={products}
                onApplyProductsUpdate={(nextProducts) => {
                  if (onUpdateProducts) {
                    onUpdateProducts(nextProducts);
                  } else {
                    dispatch({ type: 'SET_PRODUCTS', payload: nextProducts });
                  }
                }}
                onApplyMovements={(newMovements) => {
                  dispatch({
                    type: 'SET_INVENTORY_MOVEMENTS',
                    payload: [...newMovements, ...state.inventoryMovements],
                  });
                }}
                onNotify={(msg) => showToast(msg)}
              />
            </div>
          </div>
        </div>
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
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg bg-slate-900 border-2 border-emerald-500/80 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto text-slate-100">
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
            <form onSubmit={handleConfirmInboundReceipt} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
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

              {/* 2. Wajib Input Nomor Batch & Tanggal Kedaluwarsa (dist_inventory_batches) */}
              <div className="p-3 rounded-xl bg-cyan-950/25 border border-cyan-500/45 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-cyan-300 uppercase tracking-wide">
                    🔒 Identitas Batch &amp; Expired Date (Wajib FEFO)
                  </span>
                  <span className="text-[9.5px] font-mono text-amber-300">Mandatory Field *</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-200">
                      Nomor Batch Pabrik *
                    </label>
                    <input
                      type="text"
                      required
                      value={inboundBatchNumber}
                      onChange={(e) => {
                        setInboundBatchNumber(e.target.value.toUpperCase());
                        if (inboundBatchError) setInboundBatchError(null);
                      }}
                      placeholder="cth: AQA-202612-09"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/50 text-emerald-300 font-mono font-bold text-xs focus:outline-none focus:border-cyan-300 uppercase"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-200">
                      Tanggal Kedaluwarsa (ED) *
                    </label>
                    <input
                      type="date"
                      required
                      value={inboundExpiredDate}
                      onChange={(e) => {
                        setInboundExpiredDate(e.target.value);
                        if (inboundBatchError) setInboundBatchError(null);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/50 text-amber-300 font-mono font-bold text-xs focus:outline-none focus:border-cyan-300"
                    />
                  </div>
                </div>

                {inboundBatchError && (
                  <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/60 text-rose-300 text-[10.5px] font-bold">
                    ⚠️ {inboundBatchError}
                  </div>
                )}
              </div>

              {/* 3. No. Polisi Truk & Nama Driver Pabrik */}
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

              </div>
              {/* Modal Buttons */}
              <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2.5">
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

      {/* 6. Modal Picking FEFO Otomatis & Penerbitan DO / Surat Jalan */}
      {pickingModalOrder && (() => {
        const pickedArmada = resolveArmadaForOrder(pickingModalOrder);
        const modalCompliance = pickedArmada
          ? checkFleetDocumentCompliance(pickedArmada, state.employees)
          : null;
        const modalCapCheck = pickedArmada
          ? evaluateDispatchCapacityAndWindow(pickedArmada, pickingModalOrder, outlets, products)
          : null;
        const fefoPlan = computeFefoPickingPlan(pickingModalOrder, inventoryBatches, products);
        const doCode = `DO-${pickingModalOrder.id.replace('ORD-', '')}`;

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
            <div className="relative w-full max-w-xl bg-slate-900 border-2 border-cyan-500/70 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto text-slate-100">
              <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 flex items-center justify-center">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <span>FEFO Auto-Lock Picking &amp; Terbit DO</span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono text-[10px]">
                        {doCode}
                      </span>
                    </h3>
                    <p className="text-[10.5px] text-slate-400">
                      Mengunci batch tanggal kedaluwarsa terdekat + validasi kapasitas &amp; dokumen armada
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPickingModalOrder(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs custom-scrollbar">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] text-slate-400">Outlet / Tujuan SO #{pickingModalOrder.id}:</div>
                    <div className="font-black text-white text-sm">{pickingModalOrder.customerName}</div>
                    <div className="text-[10px] text-slate-400">{pickingModalOrder.deliveryAddress || '-'}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400">Armada &amp; Supir Ditugaskan:</div>
                    <div className="font-bold text-emerald-300">
                      🚚 {pickedArmada?.plateNumber || 'Armada'} • {pickedArmada?.driverName || pickingModalOrder.driver}
                    </div>
                    <div className="text-[10px] font-mono text-amber-300">
                      {modalCapCheck
                        ? `${modalCapCheck.orderMetrics.totalKoli} Koli • ${modalCapCheck.orderMetrics.estimatedWeightKg} Kg • ${modalCapCheck.orderMetrics.estimatedVolumeM3} m³`
                        : `Total Muatan: ${pickingModalOrder.totalKoli || pickingModalOrder.totalGalon || fefoPlan.totalRequestedQty} Koli/Unit`}
                    </div>
                  </div>
                </div>

                {modalCompliance?.isLocked && (
                  <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/70 text-[11px] text-rose-200 font-bold">
                    ⛔ PENUGASAN TERKUNCI: {modalCompliance.lockReasons.join(' | ')} — Ganti armada atau perbarui dokumen STNK/KIR/SIM sebelum menerbitkan DO!
                  </div>
                )}

                {modalCapCheck && (
                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1 text-[10.5px]">
                    <div className="flex items-center justify-between flex-wrap gap-1">
                      <span className="text-indigo-300 font-bold">
                        💼 Rute Sales: {modalCapCheck.orderMetrics.salesRoute}
                      </span>
                      <span className="text-cyan-300 font-bold">
                        🚚 Zona Armada: {modalCapCheck.orderMetrics.deliveryZone}
                      </span>
                    </div>
                    <div className="text-slate-300 font-mono">
                      Kapasitas Pasca-Muat: {modalCapCheck.projectedKoli}/{modalCapCheck.maxKoli} Koli •{' '}
                      {modalCapCheck.projectedWeightKg}/{modalCapCheck.maxWeightKg} Kg •{' '}
                      {modalCapCheck.projectedVolumeM3}/{modalCapCheck.maxVolumeM3} m³ • Jam Buka: {modalCapCheck.storeWindow}
                    </div>
                    {modalCapCheck.warnings.length > 0 && (
                      <div className="text-amber-300 font-bold">
                        ⚠️ Peringatan Kapasitas / Jam Buka: {modalCapCheck.warnings.join(' | ')}
                      </div>
                    )}
                  </div>
                )}

                {pickingModalOrder.lockedPromoCodes && pickingModalOrder.lockedPromoCodes.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/40 text-[11px] text-amber-200 font-semibold">
                    🎟️ Kuota Promo SO Terkunci: <strong className="font-mono">{pickingModalOrder.lockedPromoCodes.join(' + ')}</strong>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-cyan-300 flex items-center justify-between">
                    <span>🔒 Alokasi Batch FEFO (Expired Terdekat Pertama)</span>
                    <span className="font-mono text-[10px] text-emerald-300">
                      Terpenuhi: {fefoPlan.totalAllocatedQty} / {fefoPlan.totalRequestedQty} Unit
                    </span>
                  </div>

                  {fefoPlan.lines.map((line, idx) => (
                    <div key={`${line.productId}-${idx}`} className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">{line.productName}</span>
                        <span className="font-mono font-bold text-cyan-300">
                          Pick: {line.allocatedQty} / {line.requestedQty}
                        </span>
                      </div>
                      {line.allocations.length > 0 ? (
                        <div className="space-y-1">
                          {line.allocations.map((alloc) => (
                            <div
                              key={alloc.batchId}
                              className="flex items-center justify-between px-2 py-1 rounded-lg bg-emerald-950/30 border border-emerald-500/35 font-mono text-[10.5px]"
                            >
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-black">
                                  FEFO LOCK
                                </span>
                                <span className="text-white font-bold">{alloc.batchNumber}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={alloc.daysUntilExpiry <= 45 ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                                  ED: {alloc.expiredDate} ({alloc.daysUntilExpiry} hr)
                                </span>
                                <span className="text-cyan-300 font-black">×{alloc.qty}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[10px] text-amber-300 bg-amber-950/30 px-2 py-1 rounded border border-amber-500/30">
                          ⚠️ Belum ada batch tercatat di dist_inventory_batches untuk SKU ini (stok fisik tetap dipotong sesuai DO).
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {!fefoPlan.isFullyCoveredByBatches && (
                  <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/50 text-[10.5px] text-amber-200">
                    ℹ️ Sebagian qty ({fefoPlan.totalShortageQty} unit) berasal dari stok awal non-batch; batch yang tersedia tetap terkunci otomatis secara FEFO.
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPickingModalOrder(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isConfirmingFefo || Boolean(modalCompliance?.isLocked)}
                  onClick={() => void handleDispatchSuratJalan(pickingModalOrder)}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-black text-xs shadow-[0_0_16px_rgba(16,185,129,0.4)] cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {modalCompliance?.isLocked
                      ? 'Terkunci (Dokumen Armada Expired)'
                      : isConfirmingFefo
                      ? 'Mengunci FEFO...'
                      : `Konfirmasi FEFO Lock & Terbitkan ${doCode}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 7. Modal Selisih Bongkar DO (Short-Ship) & Hitung Ulang Strata Promo Otomatis */}
      {shortShipModalOrder && (() => {
        const lines = getOrderEditableLines(shortShipModalOrder);
        const deliveredPreviewBasket = lines.map((l, idx) => {
          const key = `${l.productId}-${idx}`;
          const qty = Math.min(l.orderedQty, Math.max(0, Math.round(shortShipDeliveredQtys[key] ?? l.orderedQty)));
          return {
            productId: l.productId,
            name: l.productName,
            qty,
            unitPrice: l.price,
            subtotal: qty * l.price,
          };
        });
        const totalOrderedUnits = lines.reduce((s, l) => s + l.orderedQty, 0);
        const totalDeliveredUnits = deliveredPreviewBasket.reduce((s, i) => s + i.qty, 0);
        const totalReturnedUnits = Math.max(0, totalOrderedUnits - totalDeliveredUnits);

        const cachedPromosWithoutOrder = getCachedPromosSync().map((p) => {
          const prevMatch = (p.reservedOrders || []).find((r) => r.orderId === shortShipModalOrder.id);
          if (!prevMatch) return p;
          return {
            ...p,
            budgetReserved: Math.max(0, (p.budgetReserved || 0) - prevMatch.reservedAmount),
          };
        });
        const liveEval = evaluateTradePromosForBasket(
          deliveredPreviewBasket.filter((i) => i.qty > 0),
          cachedPromosWithoutOrder,
          products
        );

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
            <form
              onSubmit={(e) => void handleConfirmShortShipDO(e)}
              className="relative w-full max-w-2xl bg-slate-900 border-2 border-amber-500/70 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto text-slate-100"
            >
              <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/50 flex items-center justify-center">
                    <Scale className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white">
                      Selisih Bongkar DO &amp; Recalc Promo Proporsional
                    </h3>
                    <p className="text-[10.5px] text-slate-400">
                      {shortShipModalOrder.doNumber || `SJ-${shortShipModalOrder.id.replace('ORD-', '')}`} • {shortShipModalOrder.customerName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShortShipModalOrder(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs custom-scrollbar">
                <div className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                    Input Qty Terkirim Aktual per SKU:
                  </div>
                  {lines.map((l, idx) => {
                    const key = `${l.productId}-${idx}`;
                    const deliveredQty = shortShipDeliveredQtys[key] ?? l.orderedQty;
                    const shortQty = Math.max(0, l.orderedQty - deliveredQty);
                    return (
                      <div
                        key={key}
                        className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-white truncate">{l.productName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            DO Awal: {l.orderedQty} {l.unit} • @ Rp {l.price.toLocaleString('id-ID')}
                            {shortQty > 0 && (
                              <span className="ml-2 text-amber-300 font-bold">
                                (Selisih - {shortQty} {l.unit})
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <label className="text-[10px] font-bold text-slate-400">Aktual:</label>
                          <input
                            type="number"
                            min={0}
                            max={l.orderedQty}
                            value={deliveredQty}
                            onChange={(e) => {
                              const next = Math.min(
                                l.orderedQty,
                                Math.max(0, Number(e.target.value) || 0)
                              );
                              setShortShipDeliveredQtys((prev) => ({ ...prev, [key]: next }));
                            }}
                            className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-amber-500/50 text-amber-300 font-mono font-black text-center focus:outline-none focus:border-amber-300"
                          />
                          <span className="text-[10px] text-slate-400">{l.unit}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-300">
                    Catatan Selisih Bongkar / Berita Acara:
                  </label>
                  <input
                    type="text"
                    value={shortShipReason}
                    onChange={(e) => setShortShipReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-amber-400"
                  />
                </div>

                {/* Live Recalculation Preview */}
                <div className="p-3 rounded-xl bg-cyan-950/25 border border-cyan-500/45 space-y-1.5">
                  <div className="text-[11px] font-black text-cyan-300 uppercase">
                    ⚡ Simulasi Otomatis Sebelum Faktur Terbit
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Subtotal Bruto Aktual ({totalDeliveredUnits} Unit):</span>
                    <span className="font-mono font-bold text-white">
                      Rp {liveEval.subtotalRp.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Strata Promo Sebelum Selisih:</span>
                    <span className="font-mono text-slate-300">
                      {shortShipModalOrder.lockedPromoCodes?.length
                        ? `${shortShipModalOrder.lockedPromoCodes.join('+')} (-Rp ${(shortShipModalOrder.lockedPromoDiscountRp || 0).toLocaleString('id-ID')})`
                        : `Rp ${(shortShipModalOrder.lockedPromoDiscountRp || 0).toLocaleString('id-ID')}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-amber-300 font-bold">Strata Promo Pasca-Selisih (Proporsional):</span>
                    <span className="font-mono font-black text-amber-300">
                      {liveEval.appliedPromos.length > 0
                        ? `${liveEval.appliedPromos.map((a) => a.promo.code).join('+')} (-Rp ${liveEval.totalDiscountRp.toLocaleString('id-ID')})`
                        : 'Tidak memenuhi strata (Rp 0)'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1.5 border-t border-cyan-500/30">
                    <span className="font-black text-emerald-300">Net Tagihan Invoice Baru:</span>
                    <span className="font-mono font-black text-sm text-emerald-300">
                      Rp {liveEval.finalNetTotalRp.toLocaleString('id-ID')}
                    </span>
                  </div>
                  {totalReturnedUnits > 0 && (
                    <div className="text-[10px] text-cyan-200 pt-1">
                      🔄 {totalReturnedUnits} Unit / Koli dikembalikan ke stok aktif &amp; kapasitas muat armada otomatis tersinkron.
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShortShipModalOrder(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isConfirmingShortShip || totalReturnedUnits <= 0}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isConfirmingShortShip
                      ? 'Menyinkronkan...'
                      : `Simpan Selisih (-${totalReturnedUnits} Unit) & Hitung Ulang Promo`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* 8. Modal Pindah Batch ke Gudang Karantina (QUARANTINE_WH) */}
      {quarantineTargetBatch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <form
            onSubmit={(e) => void handleConfirmMoveToQuarantine(e)}
            className="relative w-full max-w-md max-h-[88vh] flex flex-col bg-slate-900 border-2 border-amber-500/70 rounded-xl shadow-2xl overflow-hidden my-auto text-slate-100"
          >
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-black text-white">
                  Isolasi ke Gudang Karantina (QUARANTINE_WH)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuarantineTargetBatch(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="font-bold text-white">{quarantineTargetBatch.product_name}</div>
                <div className="text-[10.5px] font-mono text-cyan-300 mt-0.5">
                  Batch: {quarantineTargetBatch.batch_number} • ED: {quarantineTargetBatch.expired_date} • Tersedia: {quarantineTargetBatch.qty} {quarantineTargetBatch.unit || 'Unit'}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200">
                  Qty Dipindah ke QUARANTINE_WH (Maks {quarantineTargetBatch.qty}):
                </label>
                <input
                  type="number"
                  min={1}
                  max={quarantineTargetBatch.qty}
                  required
                  value={quarantineMoveQty}
                  onChange={(e) =>
                    setQuarantineMoveQty(
                      Math.min(quarantineTargetBatch.qty, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/50 text-amber-300 font-mono font-black focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-200">Alasan Karantina:</label>
                <input
                  type="text"
                  required
                  value={quarantineMoveReason}
                  onChange={(e) => setQuarantineMoveReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 focus:outline-none"
                />
              </div>
            </div>

            <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuarantineTargetBatch(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isProcessingQuarantine}
                className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                {isProcessingQuarantine ? 'Memindah...' : 'Pindah ke QUARANTINE_WH'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 8B. Modal Terima Retur Penjualan → Wajib Masuk QUARANTINE_WH */}
      {showCreateReturnModal && (() => {
        const selectedInv = state.invoices.find((i) => i.id === returnInvoiceId);
        const invProducts =
          selectedInv?.cartItems && selectedInv.cartItems.length > 0
            ? selectedInv.cartItems.map((ci) => ({
                productId: ci.productId,
                name: ci.name,
                unit: ci.unit,
                price: ci.unitPrice,
                maxQty: ci.qty,
              }))
            : products.map((p) => ({
                productId: p.id,
                name: p.name,
                unit: p.unit,
                price: p.priceToko || p.priceRetail,
                maxQty: 100,
              }));
        const activeLine = invProducts.find((ip) => ip.productId === returnProductId) || invProducts[0];
        const estCn = Math.min(
          selectedInv?.totalAmount || 0,
          (activeLine?.price || 0) * Math.max(1, returnQtyInput || 1)
        );

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
            <form
              onSubmit={(e) => void handleConfirmSubmitReturnToQuarantine(e)}
              className="relative w-full max-w-lg max-h-[88vh] flex flex-col bg-slate-900 border-2 border-cyan-500/70 rounded-xl shadow-2xl overflow-hidden my-auto text-slate-100"
            >
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-cyan-400" />
                    <span>Terima Retur Penjualan → QUARANTINE_WH</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400">
                    Faktur asal tetap Immutable; barang retur masuk Karantina untuk QC sebelum Credit Note terbit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateReturnModal(false)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Pilih Faktur Terbit (Immutable): *
                  </label>
                  <select
                    value={returnInvoiceId}
                    onChange={(e) => {
                      const nextInvId = e.target.value;
                      setReturnInvoiceId(nextInvId);
                      const foundInv = state.invoices.find((i) => i.id === nextInvId);
                      const firstLine = foundInv?.cartItems?.[0];
                      if (firstLine) setReturnProductId(firstLine.productId);
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white font-semibold"
                  >
                    {state.invoices.map((inv) => (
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
                      value={returnProductId}
                      onChange={(e) => setReturnProductId(e.target.value)}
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
                      value={returnQtyInput}
                      onChange={(e) => setReturnQtyInput(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs font-mono font-bold text-cyan-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Alasan Retur Outlet: *
                  </label>
                  <input
                    type="text"
                    required
                    value={returnReasonInput}
                    onChange={(e) => setReturnReasonInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2 text-xs text-white"
                    placeholder="Contoh: Kemasan dus penyok / botol bocor"
                  />
                </div>

                <div className="p-3 rounded-xl bg-slate-950/90 border border-cyan-500/35 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-slate-400">Estimasi Nilai Credit Note (Pasca-QC):</div>
                    <div className="font-mono font-black text-cyan-300 text-sm">
                      Rp {estCn.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                    Tujuan: QUARANTINE_WH
                  </span>
                </div>
              </div>

              <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateReturnModal(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReturn}
                  className="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer"
                >
                  {isSubmittingReturn ? 'Menyimpan...' : 'Masukkan ke QUARANTINE_WH'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* 8C. Modal Inspeksi QC Good Stock vs Bad Stock & Penerbitan Credit Note Otomatis */}
      {inspectingReturnRecord && (() => {
        const primaryItem = inspectingReturnRecord.items[0];
        const totalRet = inspectingReturnRecord.total_return_qty;
        const matchedAr = state.piutang.find(
          (r) =>
            r.status !== 'LUNAS' &&
            r.amount > 0 &&
            (r.invoiceId === inspectingReturnRecord.invoice_id ||
              (inspectingReturnRecord.order_id && r.orderId === inspectingReturnRecord.order_id) ||
              r.customerName.trim().toLowerCase() ===
                inspectingReturnRecord.customer_name.trim().toLowerCase())
        );
        const estArCut = matchedAr ? Math.min(matchedAr.amount, inspectingReturnRecord.amount) : 0;
        const estUnapplied = Math.max(0, inspectingReturnRecord.amount - estArCut);

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
            <form
              onSubmit={(e) => void handleConfirmQcInspectionAndCreditNote(e)}
              className="relative w-full max-w-lg max-h-[88vh] flex flex-col bg-slate-900 border-2 border-emerald-500/70 rounded-xl shadow-2xl overflow-hidden my-auto text-slate-100"
            >
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Inspeksi QC Karantina &amp; Terbit Credit Note</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400">
                    {inspectingReturnRecord.return_id} • Faktur Asal Immutable:{' '}
                    <strong className="text-cyan-300">{inspectingReturnRecord.invoice_id}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectingReturnRecord(null)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{inspectingReturnRecord.customer_name}</span>
                    <span className="font-mono font-black text-amber-300">
                      Total Retur: {totalRet} {primaryItem?.unit || 'Unit'}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-300">{primaryItem?.productName}</div>
                  <div className="text-[10px] text-amber-200/90">
                    Alasan Retur: {inspectingReturnRecord.reason}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/45 space-y-1.5">
                    <label className="text-[11px] font-black text-emerald-300 block">
                      Good Stock (→ ACTIVE_WH):
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalRet}
                      value={qcGoodQtyInput}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(totalRet, Number(e.target.value) || 0));
                        setQcGoodQtyInput(val);
                        setQcBadQtyInput(totalRet - val);
                      }}
                      className="w-full bg-slate-950 border border-emerald-500/60 rounded-lg p-2 text-sm font-mono font-black text-emerald-300"
                    />
                    <div className="text-[9.5px] text-emerald-200/80">
                      Dikembalikan ke stok layak jual gudang aktif.
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-rose-950/25 border border-rose-500/45 space-y-1.5">
                    <label className="text-[11px] font-black text-rose-300 block">
                      Bad Stock (→ AFKIR):
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalRet}
                      value={qcBadQtyInput}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(totalRet, Number(e.target.value) || 0));
                        setQcBadQtyInput(val);
                        setQcGoodQtyInput(totalRet - val);
                      }}
                      className="w-full bg-slate-950 border border-rose-500/60 rounded-lg p-2 text-sm font-mono font-black text-rose-300"
                    />
                    <div className="text-[9.5px] text-rose-200/80">
                      Dimusnahkan / di-afkir (tidak mencemari stok jual).
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/45 space-y-1.5">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-cyan-200">Otomatis Terbitkan Credit Note:</span>
                    <span className="font-mono font-black text-cyan-300 text-sm">
                      Rp {inspectingReturnRecord.amount.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-300 space-y-0.5">
                    <div>
                      • Faktur Asal{' '}
                      <strong className="text-white">{inspectingReturnRecord.invoice_id}</strong> tetap{' '}
                      <strong className="text-amber-300">IMMUTABLE</strong> (Rp{' '}
                      {inspectingReturnRecord.invoice_original_total.toLocaleString('id-ID')})
                    </div>
                    {matchedAr ? (
                      <div className="text-emerald-300">
                        • Potong Saldo Piutang {matchedAr.id}: -Rp {estArCut.toLocaleString('id-ID')} (Sisa AR
                        jadi Rp {Math.max(0, matchedAr.amount - estArCut).toLocaleString('id-ID')})
                      </div>
                    ) : (
                      <div className="text-cyan-300">
                        • Faktur sudah lunas → masuk Unapplied Credit Note Rp{' '}
                        {estUnapplied.toLocaleString('id-ID')}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInspectingReturnRecord(null)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isConfirmingQcReturn || qcGoodQtyInput + qcBadQtyInput !== totalRet}
                  className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                >
                  {isConfirmingQcReturn
                    ? 'Memproses QC & Credit Note...'
                    : 'Sahkan QC & Terbitkan Credit Note'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* 9. Modal Input Biaya Perjalanan (BBM, Tol, Parkir, Uang Makan Kru) & OTIF */}
      {editingManifestCost && (() => {
        const previewTotalCost =
          (Number(costBbm) || 0) +
          (Number(costTol) || 0) +
          (Number(costParkir) || 0) +
          (Number(costMeal) || 0);
        const previewCostPerDo = Math.round(
          previewTotalCost / Math.max(1, editingManifestCost.do_count || 1)
        );
        const previewOtif = costOnTime && costInFull;

        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
            <form
              onSubmit={(e) => void handleSaveManifestCost(e)}
              className="relative w-full max-w-lg max-h-[88vh] flex flex-col bg-slate-900 border-2 border-amber-500/70 rounded-xl shadow-2xl overflow-hidden my-auto text-slate-100"
            >
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-white">
                    Biaya Perjalanan Armada &amp; OTIF ({editingManifestCost.id})
                  </h3>
                  <p className="text-[10.5px] text-slate-400">
                    {editingManifestCost.plate_number} • {editingManifestCost.driver_name} ({editingManifestCost.do_count} DO)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingManifestCost(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs custom-scrollbar">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-indigo-300">Rute Sales</label>
                    <select
                      value={costSalesRoute}
                      onChange={(e) => setCostSalesRoute(e.target.value)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
                    >
                      {!SALES_ROUTES_MASTER.includes(costSalesRoute) && costSalesRoute && (
                        <option value={costSalesRoute}>{costSalesRoute}</option>
                      )}
                      {SALES_ROUTES_MASTER.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-cyan-300">Zona Pengiriman Armada</label>
                    <select
                      value={costDeliveryZone}
                      onChange={(e) => setCostDeliveryZone(e.target.value)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
                    >
                      {!FLEET_DELIVERY_ZONES.includes(costDeliveryZone) && costDeliveryZone && (
                        <option value={costDeliveryZone}>{costDeliveryZone}</option>
                      )}
                      {FLEET_DELIVERY_ZONES.map((z) => (
                        <option key={z} value={z}>{z}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-300">Biaya BBM (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={costBbm}
                      onChange={(e) => setCostBbm(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full mt-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-300">Biaya Tol (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={costTol}
                      onChange={(e) => setCostTol(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full mt-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-cyan-300 font-mono font-bold focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-300">Biaya Parkir / Retribusi (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={costParkir}
                      onChange={(e) => setCostParkir(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full mt-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 font-mono font-bold focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-300">Uang Makan Kru (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={costMeal}
                      onChange={(e) => setCostMeal(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full mt-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-emerald-300 font-mono font-bold focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-200">
                    <input
                      type="checkbox"
                      checked={costOnTime}
                      onChange={(e) => setCostOnTime(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>On-Time (Sesuai Jam Buka Toko)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-200">
                    <input
                      type="checkbox"
                      checked={costInFull}
                      onChange={(e) => setCostInFull(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>In-Full (Tanpa Short-Ship)</span>
                  </label>
                </div>

                <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/45 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Total Biaya Perjalanan:</span>
                    <span className="font-mono font-black text-white">
                      Rp {previewTotalCost.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-amber-300 font-bold">
                      Cost-to-Serve per DO ({editingManifestCost.do_count} DO):
                    </span>
                    <span className="font-mono font-black text-sm text-amber-300">
                      Rp {previewCostPerDo.toLocaleString('id-ID')} / DO
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Status OTIF Manifest:</span>
                    <span className={`font-black ${previewOtif ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {previewOtif ? '✓ OTIF PASS (100%)' : '⚠️ OTIF MISS'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingManifestCost(null)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingManifestCost}
                  className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
                >
                  {isSavingManifestCost ? 'Menyimpan...' : 'Simpan Biaya & OTIF'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* 10. Modal Perbarui Dokumen STNK / KIR, Volume m³ & Zona Pengiriman Armada */}
      {editingComplianceArmada && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <form
            onSubmit={(e) => void handleSaveComplianceModal(e)}
            className="relative w-full max-w-md max-h-[88vh] flex flex-col bg-slate-900 border-2 border-cyan-500/70 rounded-xl shadow-2xl overflow-hidden my-auto text-slate-100"
          >
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-white">
                  Compliance STNK/KIR &amp; Zona ({editingComplianceArmada.plateNumber})
                </h3>
                <p className="text-[10.5px] text-slate-400">
                  Driver: {editingComplianceArmada.driverName} • {editingComplianceArmada.vehicleType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingComplianceArmada(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10.5px] font-bold text-slate-300">Masa Berlaku STNK *</label>
                  <input
                    type="date"
                    required
                    value={compStnkExpiry}
                    onChange={(e) => setCompStnkExpiry(e.target.value)}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-cyan-300 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-bold text-slate-300">Masa Berlaku KIR *</label>
                  <input
                    type="date"
                    required
                    value={compKirExpiry}
                    onChange={(e) => setCompKirExpiry(e.target.value)}
                    className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10.5px] font-bold text-slate-300">Zona Pengiriman Armada</label>
                <select
                  value={compDeliveryZone}
                  onChange={(e) => setCompDeliveryZone(e.target.value)}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                >
                  {!FLEET_DELIVERY_ZONES.includes(compDeliveryZone) && compDeliveryZone && (
                    <option value={compDeliveryZone}>{compDeliveryZone}</option>
                  )}
                  {FLEET_DELIVERY_ZONES.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10.5px] font-bold text-slate-300">Kapasitas Volume Bak (m³)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0.5}
                  value={compMaxVolM3}
                  onChange={(e) => setCompMaxVolM3(Math.max(0.5, Number(e.target.value) || 1.5))}
                  className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-emerald-300 font-mono font-bold"
                />
              </div>
            </div>

            <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingComplianceArmada(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                Simpan &amp; Buka Kunci Armada
              </button>
            </div>
          </form>
        </div>
      )}
      <BarcodeScannerModal
        isOpen={isMainScannerOpen}
        onClose={() => setIsMainScannerOpen(false)}
        onScan={(code) => setSkuSearchQuery(code)}
        title="Scan Barcode / SKU untuk Pencarian"
      />
    </div>
  );
};

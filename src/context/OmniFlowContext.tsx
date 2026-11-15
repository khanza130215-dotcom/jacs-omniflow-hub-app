import React, { createContext, useContext, useReducer, useEffect } from 'react';
import {
  ProductMasterItem,
  CustomerMasterItem,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  OrderItem,
  KasirTransaction,
  ReceivableItem,
  ArmadaItem,
  EmployeeItem,
  GallonStock,
  StoreMapItem,
  StoreRegistrationSubmission,
  InboundDropItem,
  DispatchAssignment,
  DriverCargoInventory,
  CommissionSchemeConfig,
  DriverSetoranItem,
  PettyCashItem,
  SupplierMasterItem,
  FactoryDeliveryReceipt,
  ReturnClaimItem,
  SystemLogItem,
  UserAccessItem,
  PosCartItem,
  InboundReceiptLog,
  NewCustomerOnTheRoadInput,
  InventoryMovementItem,
  InventoryMovementType,
} from '../types';
import {
  MASTER_PRODUCTS,
  CUSTOMER_MASTER,
  INITIAL_PURCHASE_ORDERS,
  RECENT_ORDERS,
  INITIAL_KASIR_TRANSACTIONS,
  RECEIVABLES,
  ARMADA_LIST,
  EMPLOYEES,
  GALLON_CIRCULATION,
  STORE_MAP_LOCATIONS,
  INITIAL_STORE_SUBMISSIONS,
  INITIAL_INBOUND_DROPS,
  DEFAULT_DISPATCH_ASSIGNMENTS,
  DEFAULT_DRIVER_CARGO_MAP,
  DEFAULT_COMMISSION_CONFIG,
  DRIVER_SETORAN,
  INITIAL_PETTY_CASH,
  SAMPLE_FACTORY_RECEIPTS,
  SAMPLE_RETURN_CLAIMS,
  SYSTEM_LOGS,
  USER_ACCESS_LIST,
} from '../data/mockData';
import { findMatchingCustomer } from '../utils/hrdDrivers';

export const OMNIFLOW_STORAGE_KEY = 'omniflow_central_store_v1';

export const DEFAULT_SUPPLIERS: SupplierMasterItem[] = [
  {
    id: 'SUP-01',
    name: 'Pabrik Danone Subang',
    phone: '081122334455',
    address: 'PT Tirta Investama, Kawasan Industri Subang, Jawa Barat',
    picName: 'Pak Hendra (Sales Area Subang)',
  },
  {
    id: 'SUP-02',
    name: 'Depo Mayora Distribusi',
    phone: '081399887766',
    address: 'PT Tirta Fresindo Jaya, Pasuruan & Ciawi',
    picName: 'Ibu Rina (Key Account Mayora)',
  },
  {
    id: 'SUP-03',
    name: 'PT Sariguna Primatirta',
    phone: '081255443322',
    address: 'Kawasan Industri Surya Cipta, Karawang',
    picName: 'Bpk. Aris (Cleo Logistics)',
  },
  {
    id: 'SUP-04',
    name: 'Danone Vit Depo',
    phone: '081288776655',
    address: 'Depo Distribusi Vit Jawa Barat',
    picName: 'Pak Agus (Vit Spv)',
  },
  {
    id: 'SUP-05',
    name: 'Distributor Perlengkapan & Sanitasi',
    phone: '081233445566',
    address: 'Sentra Grosir Aksesoris Galon & Tisu Higienis, Bandung',
    picName: 'Ko David',
  },
];

export interface OmniFlowState {
  // Core 8 Single Source of Truth Domains
  products: ProductMasterItem[];
  customers: CustomerMasterItem[];
  purchaseOrders: PurchaseOrderItem[];
  deliveryNotes: OrderItem[];
  invoices: KasirTransaction[];
  piutang: ReceivableItem[];
  armada: ArmadaItem[];
  employees: EmployeeItem[];

  // Supporting Shared Operational State
  gallonCirculation: GallonStock[];
  storeMapLocations: StoreMapItem[];
  storeSubmissions: StoreRegistrationSubmission[];
  inboundDrops: InboundDropItem[];
  dispatchAssignments: Record<string, DispatchAssignment>;
  driverCargoMap: Record<string, DriverCargoInventory>;
  commissionConfig: CommissionSchemeConfig;
  driverSetoran: DriverSetoranItem[];
  pettyCashList: PettyCashItem[];
  pettyCashPlafon: number;
  suppliers: SupplierMasterItem[];
  factoryReceipts: FactoryDeliveryReceipt[];
  returnClaims: ReturnClaimItem[];
  systemLogs: SystemLogItem[];
  userAccessList: UserAccessItem[];
  inventoryMovements: InventoryMovementItem[];
  allowMultiDrop: boolean;
  dailyReconciliationAddedCash: number;
}

const normalizeProductStockFields = (prod: ProductMasterItem): ProductMasterItem => {
  const physical = typeof prod.stock === 'number' ? prod.stock : (prod.stock_warehouse ?? 0);
  const allocated = Math.max(0, prod.allocatedStock ?? 0);
  const available = Math.max(0, physical - allocated);
  return {
    ...prod,
    stock: physical,
    stock_warehouse: prod.stock_warehouse ?? physical,
    allocatedStock: allocated,
    availableStock: available,
  };
};

const formatMovementDateStr = (ts: number): string => {
  const d = new Date(ts);
  return `${d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}, ${d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  })} WIB`;
};

const matchesProductRef = (
  prod: ProductMasterItem,
  ref: { productId?: string; name?: string; barcode?: string }
): boolean => {
  const refId = (ref.productId || '').trim().toLowerCase();
  if (refId) {
    if (prod.id.toLowerCase() === refId) return true;
    if (prod.sku && prod.sku.toLowerCase() === refId) return true;
    if (prod.sku_code && prod.sku_code.toLowerCase() === refId) return true;
    if (prod.barcode && prod.barcode.toLowerCase() === refId) return true;
  }
  const refBarcode = (ref.barcode || '').trim().toLowerCase();
  if (refBarcode && prod.barcode && prod.barcode.toLowerCase() === refBarcode) {
    return true;
  }
  const refName = (ref.name || '').trim().toLowerCase();
  const prodName = prod.name.trim().toLowerCase();
  if (refName && prodName) {
    if (refName === prodName) return true;
    if (refName.replace(/\s*\(refill\)\s*$/i, '') === prodName.replace(/\s*\(refill\)\s*$/i, '')) {
      return true;
    }
    if (prod.sku && refName.includes(prod.sku.toLowerCase())) return true;
  }
  return false;
};

export interface CompleteKasirPayload {
  trxId: string;
  customerId?: string;
  customerName: string;
  customerType?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  tempoDays?: number;
  cart: PosCartItem[];
  paymentMethod: string;
  grandTotal: number;
  subtotal?: number;
  discountAmount?: number;
  discountLabel?: string;
  ppnAmount?: number;
  cashReceived?: number;
  changeAmount?: number;
  deliveryType: 'pickup' | 'armada';
  loadedOrderId?: string;
  newOrder?: OrderItem;
  newReceivable?: ReceivableItem;
  notes?: string;
  orderNotes?: string;
  assetMutation?: {
    badStockQty?: number;
    assetKemasanQty?: number;
    selisihAsetQty?: number;
    notes?: string;
  };
  returnSummary?: string;
}

export interface BongkarMuatPayload {
  sjNumber: string;
  supplier: string;
  filledGallonsIn: number;
  emptyGallonsExchanged: number;
  dusKemasanIn: number;
  selectedSkuId?: string;
  driverName?: string;
  vehiclePlate?: string;
  itemsDescription: string;
  picWarehouse?: string;
  notes?: string;
}

export type OmniFlowAction =
  | { type: 'SET_PRODUCTS'; payload: ProductMasterItem[] }
  | { type: 'ADD_PRODUCT'; payload: ProductMasterItem }
  | { type: 'UPDATE_PRODUCT'; payload: ProductMasterItem }
  | { type: 'SET_CUSTOMERS'; payload: CustomerMasterItem[] }
  | { type: 'ADD_CUSTOMER'; payload: { customer: CustomerMasterItem; andAddToMap?: boolean } }
  | { type: 'UPDATE_CUSTOMER'; payload: CustomerMasterItem }
  | { type: 'SET_PURCHASE_ORDERS'; payload: PurchaseOrderItem[] }
  | { type: 'ADD_PURCHASE_ORDER'; payload: PurchaseOrderItem }
  | {
      type: 'CONFIRM_INBOUND_PO';
      payload: {
        poId: string;
        inboundQty: number;
        truckPlate: string;
        driverName: string;
        notes: string;
      };
    }
  | { type: 'SET_DELIVERY_NOTES'; payload: OrderItem[] }
  | { type: 'ADD_DELIVERY_NOTE'; payload: OrderItem }
  | {
      type: 'UPDATE_DELIVERY_STATUS';
      payload: { orderId: string; status: OrderItem['deliveryStatus'] };
    }
  | {
      type: 'ASSIGN_ORDER_DRIVER';
      payload: { orderId: string; driverName: string; vehicleId?: string };
    }
  | {
      type: 'ACCEPT_DRIVER_ORDER';
      payload: { orderId: string; driverId: string; driverName?: string };
    }
  | {
      type: 'COMPLETE_DRIVER_DELIVERY';
      payload: {
        orderId: string;
        podData: {
          emptyGallonsReturned: number;
          damagedNotes?: string;
          photoProof?: string;
          recipientName?: string;
          recipientRole?: string;
          recipientCombined?: string;
          recipientSignature?: string;
          physicalChecklistConfirmed?: boolean;
          paymentMode?: 'tunai' | 'transfer' | 'tempo';
          cashAmount?: number;
          cashDriverNotes?: string;
          bankTransferRef?: string;
          bankTransferProofUrl?: string;
          note?: string;
        };
      };
    }
  | { type: 'APPROVE_DRIVER_ORDER'; payload: { orderId: string } }
  | { type: 'SCHEDULE_NEXT_DROP'; payload: { orderId: string } }
  | { type: 'SET_INVOICES'; payload: KasirTransaction[] }
  | { type: 'COMPLETE_KASIR_TRANSACTION'; payload: CompleteKasirPayload }
  | { type: 'SET_PIUTANG'; payload: ReceivableItem[] }
  | { type: 'ADD_PIUTANG'; payload: ReceivableItem }
  | { type: 'PAY_PIUTANG'; payload: { id: string; amountPaid: number; note?: string } }
  | {
      type: 'COLLECT_TEMPO_FROM_DRIVER';
      payload: { receivableId: string; amount: number; driverName: string; notes?: string };
    }
  | { type: 'SET_ARMADA'; payload: ArmadaItem[] }
  | { type: 'ADD_ARMADA'; payload: ArmadaItem }
  | { type: 'UPDATE_ARMADA'; payload: ArmadaItem }
  | { type: 'UPDATE_DISPATCH_ASSIGNMENT'; payload: DispatchAssignment }
  | { type: 'SET_EMPLOYEES'; payload: EmployeeItem[] }
  | { type: 'UPDATE_COMMISSION_CONFIG'; payload: CommissionSchemeConfig }
  | { type: 'SET_GALLON_CIRCULATION'; payload: GallonStock[] }
  | { type: 'SET_STORE_MAP_LOCATIONS'; payload: StoreMapItem[] }
  | { type: 'SUBMIT_STORE_REGISTRATION'; payload: StoreRegistrationSubmission }
  | { type: 'APPROVE_STORE_SUBMISSION'; payload: string }
  | { type: 'REJECT_STORE_SUBMISSION'; payload: string }
  | {
      type: 'REGISTER_CUSTOMER_FROM_ROAD';
      payload: { data: NewCustomerOnTheRoadInput; driverName: string };
    }
  | {
      type: 'DIRECT_SPOT_SALE';
      payload: {
        order: OrderItem;
        vehicleId: string;
        driverId: string;
        driverName: string;
        totalGalon: number;
        totalBottles: number;
        totalCups: number;
        receivable?: ReceivableItem;
      };
    }
  | { type: 'CONFIRM_BONGKAR_MUAT'; payload: { drop: InboundDropItem; selectedSkuId?: string } }
  | { type: 'SET_DRIVER_SETORAN'; payload: DriverSetoranItem[] }
  | { type: 'VALIDATE_DRIVER_SETORAN'; payload: { driverId: string } }
  | { type: 'SET_PETTY_CASH_LIST'; payload: PettyCashItem[] }
  | { type: 'SET_PETTY_CASH_PLAFON'; payload: number }
  | { type: 'SET_SUPPLIERS'; payload: SupplierMasterItem[] }
  | { type: 'ADD_SUPPLIER'; payload: SupplierMasterItem }
  | { type: 'SET_FACTORY_RECEIPTS'; payload: FactoryDeliveryReceipt[] }
  | { type: 'ADD_FACTORY_RECEIPT'; payload: FactoryDeliveryReceipt }
  | { type: 'SET_RETURN_CLAIMS'; payload: ReturnClaimItem[] }
  | { type: 'ADD_RETURN_CLAIM'; payload: ReturnClaimItem }
  | { type: 'SET_SYSTEM_LOGS'; payload: SystemLogItem[] }
  | { type: 'ADD_SYSTEM_LOG'; payload: SystemLogItem }
  | { type: 'SET_USER_ACCESS_LIST'; payload: UserAccessItem[] }
  | { type: 'SET_DRIVER_CARGO_MAP'; payload: Record<string, DriverCargoInventory> }
  | { type: 'SET_INVENTORY_MOVEMENTS'; payload: InventoryMovementItem[] }
  | { type: 'TOGGLE_MULTI_DROP' }
  | { type: 'RESET_OPERATIONAL_DATA'; payload?: { preserveMasterSku?: boolean } }
  | { type: 'HYDRATE_STATE'; payload: OmniFlowState };

export const createSeedState = (): OmniFlowState => ({
  products: MASTER_PRODUCTS.map(normalizeProductStockFields),
  customers: [...CUSTOMER_MASTER],
  purchaseOrders: [...INITIAL_PURCHASE_ORDERS],
  deliveryNotes: [...RECENT_ORDERS],
  invoices: [...INITIAL_KASIR_TRANSACTIONS],
  piutang: [...RECEIVABLES],
  armada: [...ARMADA_LIST],
  employees: [...EMPLOYEES],
  gallonCirculation: [...GALLON_CIRCULATION],
  storeMapLocations: [...STORE_MAP_LOCATIONS],
  storeSubmissions: [...INITIAL_STORE_SUBMISSIONS],
  inboundDrops: [...INITIAL_INBOUND_DROPS],
  dispatchAssignments: { ...DEFAULT_DISPATCH_ASSIGNMENTS },
  driverCargoMap: { ...DEFAULT_DRIVER_CARGO_MAP },
  commissionConfig: { ...DEFAULT_COMMISSION_CONFIG },
  driverSetoran: [...DRIVER_SETORAN],
  pettyCashList: [...INITIAL_PETTY_CASH],
  pettyCashPlafon: 2500000,
  suppliers: [...DEFAULT_SUPPLIERS],
  factoryReceipts: [...SAMPLE_FACTORY_RECEIPTS],
  returnClaims: [...SAMPLE_RETURN_CLAIMS],
  systemLogs: [...SYSTEM_LOGS],
  userAccessList: [...USER_ACCESS_LIST],
  inventoryMovements: [],
  allowMultiDrop: false,
  dailyReconciliationAddedCash: 0,
});

function loadLegacyKey<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const loadInitialOmniFlowState = (): OmniFlowState => {
  const seed = createSeedState();
  if (typeof window === 'undefined') return seed;

  try {
    const rawCentral = localStorage.getItem(OMNIFLOW_STORAGE_KEY);
    if (rawCentral) {
      const parsed = JSON.parse(rawCentral) as Partial<OmniFlowState>;
      return {
        ...seed,
        ...parsed,
        products: Array.isArray(parsed.products)
          ? parsed.products.map(normalizeProductStockFields)
          : seed.products,
        customers: Array.isArray(parsed.customers) ? parsed.customers : seed.customers,
        purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : seed.purchaseOrders,
        deliveryNotes: Array.isArray(parsed.deliveryNotes) ? parsed.deliveryNotes : seed.deliveryNotes,
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : seed.invoices,
        piutang: Array.isArray(parsed.piutang) ? parsed.piutang : seed.piutang,
        armada: Array.isArray(parsed.armada) ? parsed.armada : seed.armada,
        employees: Array.isArray(parsed.employees) ? parsed.employees : seed.employees,
        gallonCirculation: Array.isArray(parsed.gallonCirculation) ? parsed.gallonCirculation : seed.gallonCirculation,
        storeMapLocations: Array.isArray(parsed.storeMapLocations) ? parsed.storeMapLocations : seed.storeMapLocations,
        storeSubmissions: Array.isArray(parsed.storeSubmissions) ? parsed.storeSubmissions : seed.storeSubmissions,
        inboundDrops: Array.isArray(parsed.inboundDrops) ? parsed.inboundDrops : seed.inboundDrops,
        dispatchAssignments: parsed.dispatchAssignments || seed.dispatchAssignments,
        driverCargoMap: parsed.driverCargoMap || seed.driverCargoMap,
        commissionConfig: parsed.commissionConfig || seed.commissionConfig,
        driverSetoran: Array.isArray(parsed.driverSetoran) ? parsed.driverSetoran : seed.driverSetoran,
        pettyCashList: Array.isArray(parsed.pettyCashList) ? parsed.pettyCashList : seed.pettyCashList,
        pettyCashPlafon: typeof parsed.pettyCashPlafon === 'number' ? parsed.pettyCashPlafon : seed.pettyCashPlafon,
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : seed.suppliers,
        factoryReceipts: Array.isArray(parsed.factoryReceipts) ? parsed.factoryReceipts : seed.factoryReceipts,
        returnClaims: Array.isArray(parsed.returnClaims) ? parsed.returnClaims : seed.returnClaims,
        systemLogs: Array.isArray(parsed.systemLogs) ? parsed.systemLogs : seed.systemLogs,
        userAccessList: Array.isArray(parsed.userAccessList) ? parsed.userAccessList : seed.userAccessList,
        inventoryMovements: Array.isArray(parsed.inventoryMovements) ? parsed.inventoryMovements : [],
        allowMultiDrop: typeof parsed.allowMultiDrop === 'boolean' ? parsed.allowMultiDrop : seed.allowMultiDrop,
        dailyReconciliationAddedCash:
          typeof parsed.dailyReconciliationAddedCash === 'number'
            ? parsed.dailyReconciliationAddedCash
            : seed.dailyReconciliationAddedCash,
      };
    }

    // One-time migration from legacy individual localStorage keys if central store does not exist yet
    const savedProducts = loadLegacyKey<ProductMasterItem[]>('argus_products');
    const savedCustomers = loadLegacyKey<CustomerMasterItem[]>('argus_customers');
    const savedPOs = loadLegacyKey<PurchaseOrderItem[]>('argus_purchase_orders');
    const savedOrders = loadLegacyKey<OrderItem[]>('argus_orders');
    const savedInvoices = loadLegacyKey<KasirTransaction[]>('argus_kasir_transactions');
    const savedPiutang = loadLegacyKey<ReceivableItem[]>('argus_receivables');
    const savedArmada = loadLegacyKey<ArmadaItem[]>('argus_armada_list');
    const savedGallons = loadLegacyKey<GallonStock[]>('argus_gallon_circulation');
    const savedSubmissions = loadLegacyKey<StoreRegistrationSubmission[]>('argus_store_submissions');
    const savedInbound = loadLegacyKey<InboundDropItem[]>('argus_inbound_drops');
    const savedDispatch = loadLegacyKey<Record<string, DispatchAssignment>>('argus_dispatch_assignments');
    const savedComm = loadLegacyKey<CommissionSchemeConfig>('argus_commission_config');
    const savedPetty = loadLegacyKey<PettyCashItem[]>('argus_petty_cash');
    const savedSuppliers = loadLegacyKey<SupplierMasterItem[]>('jacs_master_suppliers');

    return {
      ...seed,
      products:
        Array.isArray(savedProducts) &&
        savedProducts.some(
          (p) =>
            p.category === 'Food & Beverages' ||
            p.category === 'Rokok / Tobacco' ||
            p.category === 'Elektronik & Gadget'
        )
          ? savedProducts
          : seed.products,
      customers: Array.isArray(savedCustomers) ? savedCustomers : seed.customers,
      purchaseOrders: Array.isArray(savedPOs) ? savedPOs : seed.purchaseOrders,
      deliveryNotes: Array.isArray(savedOrders) ? savedOrders : seed.deliveryNotes,
      invoices: Array.isArray(savedInvoices) ? savedInvoices : seed.invoices,
      piutang: Array.isArray(savedPiutang) ? savedPiutang : seed.piutang,
      armada: Array.isArray(savedArmada) ? savedArmada : seed.armada,
      gallonCirculation: Array.isArray(savedGallons) ? savedGallons : seed.gallonCirculation,
      storeSubmissions: Array.isArray(savedSubmissions) ? savedSubmissions : seed.storeSubmissions,
      inboundDrops: Array.isArray(savedInbound) ? savedInbound : seed.inboundDrops,
      dispatchAssignments: savedDispatch || seed.dispatchAssignments,
      commissionConfig: savedComm || seed.commissionConfig,
      pettyCashList: Array.isArray(savedPetty) ? savedPetty : seed.pettyCashList,
      pettyCashPlafon: Number(localStorage.getItem('argus_petty_cash_plafon')) || seed.pettyCashPlafon,
      suppliers: Array.isArray(savedSuppliers) && savedSuppliers.length > 0 ? savedSuppliers : seed.suppliers,
      allowMultiDrop: localStorage.getItem('argus_allow_multi_drop') === 'true',
      dailyReconciliationAddedCash: Number(localStorage.getItem('argus_daily_recon_cash')) || 0,
    };
  } catch {
    return seed;
  }
};

export function omniFlowReducer(state: OmniFlowState, action: OmniFlowAction): OmniFlowState {
  switch (action.type) {
    // -----------------------------------------------------------------------
    // 1. PRODUCTS
    // -----------------------------------------------------------------------
    case 'SET_PRODUCTS':
      return { ...state, products: action.payload.map(normalizeProductStockFields) };

    case 'ADD_PRODUCT': {
      const normalized = normalizeProductStockFields(action.payload);
      const existsIdx = state.products.findIndex(
        (p) => p.id.toLowerCase() === normalized.id.toLowerCase()
      );
      if (existsIdx >= 0) {
        const updated = [...state.products];
        updated[existsIdx] = normalized;
        return { ...state, products: updated };
      }
      return { ...state, products: [normalized, ...state.products] };
    }

    case 'UPDATE_PRODUCT': {
      const normalized = normalizeProductStockFields(action.payload);
      return {
        ...state,
        products: state.products.map((p) => (p.id === normalized.id ? normalized : p)),
      };
    }

    // -----------------------------------------------------------------------
    // 2. CUSTOMERS & MAP LOCATIONS
    // -----------------------------------------------------------------------
    case 'SET_CUSTOMERS':
      return { ...state, customers: action.payload };

    case 'ADD_CUSTOMER': {
      const { customer, andAddToMap = true } = action.payload;
      const nextCustomers = [customer, ...state.customers];
      if (!andAddToMap) {
        return { ...state, customers: nextCustomers };
      }
      const newStoreMap: StoreMapItem = {
        id: `MAP-${Date.now().toString().slice(-4)}`,
        name: customer.name,
        ownerName: customer.ownerName || customer.name,
        category:
          customer.b2bCategory === 'Agen / Pangkalan'
            ? 'Pangkalan Agen'
            : customer.type === 'B2B'
            ? 'Toko Grosir'
            : 'Rumah Tangga',
        phone: customer.phone,
        address: customer.address,
        landmark: customer.landmark || 'Terdaftar dari Master Pelanggan',
        zone: customer.zone || 'Rayon Utara',
        x: Math.round(20 + Math.random() * 60),
        y: Math.round(20 + Math.random() * 60),
        status: 'delivered-safe',
        statusLabel: 'Pelanggan Baru Terdaftar',
        regularQuota: customer.type === 'B2B' ? 20 : 5,
        emptyGallonDebt: customer.emptyGallonDebt || 0,
        currentReceivable: customer.currentReceivable || 0,
        lastOrderDate: 'Baru Terdaftar',
        lat: -6.56 + (Math.random() - 0.5) * 0.04,
        lng: 107.65 + (Math.random() - 0.5) * 0.04,
      };
      return {
        ...state,
        customers: nextCustomers,
        storeMapLocations: [newStoreMap, ...state.storeMapLocations],
      };
    }

    case 'UPDATE_CUSTOMER':
      return {
        ...state,
        customers: state.customers.map((c) => (c.id === action.payload.id ? action.payload : c)),
      };

    // -----------------------------------------------------------------------
    // 3. PURCHASE ORDERS (PO PABRIK)
    // -----------------------------------------------------------------------
    case 'SET_PURCHASE_ORDERS':
      return { ...state, purchaseOrders: action.payload };

    case 'ADD_PURCHASE_ORDER':
      return { ...state, purchaseOrders: [action.payload, ...state.purchaseOrders] };

    case 'CONFIRM_INBOUND_PO': {
      const { poId, inboundQty, truckPlate, driverName, notes } = action.payload;
      const targetPo = state.purchaseOrders.find((p) => p.id === poId);
      if (!targetPo || inboundQty <= 0) return state;

      const targetItem = targetPo.items[0];
      const targetQty = targetItem ? targetItem.orderQty : 0;
      const prevReceived = targetPo.totalReceivedQty || targetItem?.receivedQty || 0;
      const newTotalReceived = prevReceived + inboundQty;
      const remaining = Math.max(0, targetQty - newTotalReceived);
      const isComplete = newTotalReceived >= targetQty;

      const newStatus: PurchaseOrderStatus = isComplete
        ? 'Selesai Penuh (Closed)'
        : `Diterima Sebagian (${newTotalReceived}/${targetQty}) - Sisa ${remaining}`;

      const newLog: InboundReceiptLog = {
        id: `LOG-INB-${Date.now().toString().slice(-4)}`,
        receivedAt:
          new Date().toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }) + ' WIB',
        qtyReceived: inboundQty,
        truckPlate: truckPlate.trim() || 'Plat Tidak Tercatat',
        driverName: driverName.trim() || 'Driver Pabrik',
        notes: notes.trim() || 'Penerimaan bertahap reguler',
        receiverName: 'Kepala Gudang',
      };

      const updatedPOs = state.purchaseOrders.map((p) => {
        if (p.id !== poId) return p;
        const prevLogs = p.inboundLogs || [];
        const updatedItems = p.items.map((it) => ({
          ...it,
          receivedQty: (it.receivedQty || 0) + inboundQty,
        }));
        return {
          ...p,
          status: newStatus,
          totalReceivedQty: newTotalReceived,
          items: updatedItems,
          inboundLogs: [newLog, ...prevLogs],
        };
      });

      const inboundMovements: InventoryMovementItem[] = [];
      const nowTs = Date.now();
      const dateStr = formatMovementDateStr(nowTs);

      const updatedProducts = state.products.map((prod) => {
        const isMatch =
          prod.id === targetItem?.productId ||
          prod.name.toLowerCase() === targetItem?.productName?.toLowerCase() ||
          (prod.sku && targetItem?.productId && prod.sku === targetItem.productId);
        if (isMatch) {
          const prevPhys = prod.stock;
          const prevAlloc = prod.allocatedStock ?? 0;
          const newPhys = prevPhys + inboundQty;
          const newAvail = Math.max(0, newPhys - prevAlloc);
          inboundMovements.push({
            id: `MOV-${nowTs}-${prod.id}`,
            timestamp: nowTs,
            dateStr,
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku_code || prod.sku || prod.id,
            unit: prod.mainUnit || prod.packaging || prod.unit,
            type: 'INBOUND_PO_PABRIK',
            referenceId: targetPo.poNumber || poId,
            customerOrSupplier: targetPo.supplier,
            qtyChange: inboundQty,
            allocatedChange: 0,
            previousPhysical: prevPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor: 'Kepala Gudang',
            note: `Penerimaan fisik PO Pabrik (${newStatus}) • Truk: ${truckPlate || '-'}`,
          });
          return {
            ...prod,
            stock: newPhys,
            stock_warehouse: (prod.stock_warehouse ?? prevPhys) + inboundQty,
            allocatedStock: prevAlloc,
            availableStock: newAvail,
          };
        }
        return prod;
      });

      const isGallon =
        (targetItem?.productName || '').toLowerCase().includes('galon') ||
        (targetItem?.unit || '').toLowerCase().includes('tabung');
      const updatedCirc = isGallon
        ? state.gallonCirculation.map((g, idx) =>
            idx === 0
              ? { ...g, filled: g.filled + inboundQty, empty: Math.max(0, g.empty - inboundQty) }
              : g
          )
        : state.gallonCirculation;

      return {
        ...state,
        purchaseOrders: updatedPOs,
        products: updatedProducts,
        gallonCirculation: updatedCirc,
        inventoryMovements: [...inboundMovements, ...state.inventoryMovements],
      };
    }

    // -----------------------------------------------------------------------
    // 4. DELIVERY NOTES (ORDERS / SURAT JALAN / PO TOKO TERVERIFIKASI)
    // -----------------------------------------------------------------------
    case 'SET_DELIVERY_NOTES':
      return { ...state, deliveryNotes: action.payload };

    case 'ADD_DELIVERY_NOTE': {
      const newOrder = action.payload;
      const isPoToko =
        newOrder.deliveryStatus === 'PO Toko Terverifikasi' ||
        newOrder.status === 'PO Toko Terverifikasi' ||
        Boolean(newOrder.orderNotes?.includes('[PO Toko Terverifikasi]'));

      if (!isPoToko || newOrder.allocatedQtyApplied) {
        return { ...state, deliveryNotes: [newOrder, ...state.deliveryNotes] };
      }

      const nowTs = Date.now();
      const dateStr = formatMovementDateStr(nowTs);
      const allocItems =
        newOrder.orderItems && newOrder.orderItems.length > 0
          ? newOrder.orderItems
          : newOrder.totalGalon > 0 || (newOrder.totalKoli && newOrder.totalKoli > 0)
          ? [
              {
                productId: 'PRD-01',
                productName: newOrder.items || 'Aqua Galon 19L',
                qty: newOrder.totalGalon || newOrder.totalKoli || 1,
              },
            ]
          : [];

      const newMovements: InventoryMovementItem[] = [];
      const updatedProducts = state.products.map((prod) => {
        const matchedQty = allocItems
          .filter((item) => matchesProductRef(prod, { productId: item.productId, name: item.productName }))
          .reduce((sum, item) => sum + (item.qty || 0), 0);

        if (matchedQty <= 0) return prod;

        const prevPhysical = prod.stock;
        const prevAllocated = prod.allocatedStock ?? 0;
        const newAllocated = prevAllocated + matchedQty;
        const availableAfter = Math.max(0, prevPhysical - newAllocated);

        newMovements.push({
          id: `MOV-${nowTs}-${prod.id}`,
          timestamp: nowTs,
          dateStr,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku_code || prod.sku || prod.id,
          unit: prod.mainUnit || prod.packaging || prod.unit,
          type: 'ALLOCATE_PO',
          referenceId: newOrder.id,
          customerOrSupplier: newOrder.customerName,
          qtyChange: 0,
          allocatedChange: matchedQty,
          previousPhysical: prevPhysical,
          newPhysical: prevPhysical,
          previousAllocated: prevAllocated,
          newAllocated,
          availableAfter,
          actor: 'Kepala Toko',
          note: `PO Toko Terverifikasi #${newOrder.id} (${newOrder.customerName}) • Stok Ter-booking / Allocated`,
        });

        return {
          ...prod,
          allocatedStock: newAllocated,
          availableStock: availableAfter,
        };
      });

      const storedOrder: OrderItem = {
        ...newOrder,
        allocatedQtyApplied: true,
        isKasirSettled: false,
      };

      return {
        ...state,
        products: updatedProducts,
        deliveryNotes: [storedOrder, ...state.deliveryNotes],
        inventoryMovements: [...newMovements, ...state.inventoryMovements],
      };
    }

    case 'UPDATE_DELIVERY_STATUS': {
      const { orderId, status } = action.payload;
      const targetOrder = state.deliveryNotes.find((o) => o.id === orderId);

      const updatedNotes = state.deliveryNotes.map((ord) => {
        if (ord.id !== orderId) return ord;
        const isDelivered = status === 'Terkirim' || status === 'SELESAI';
        const isSjDispatched =
          isDelivered || status === 'Dalam Pengiriman' || status === 'DIANTAR';
        return {
          ...ord,
          deliveryStatus: status,
          status: isDelivered ? ('Terkirim' as const) : status,
          sjIssued: ord.sjIssued || isSjDispatched,
          podCompletedTime: isDelivered
            ? ord.podCompletedTime ||
              new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
            : ord.podCompletedTime,
        };
      });

      if (status !== 'Terkirim' && status !== 'SELESAI') {
        return { ...state, deliveryNotes: updatedNotes };
      }

      const unitsDelivered = targetOrder
        ? targetOrder.totalKoli || targetOrder.totalGalon || 10
        : 10;
      const courierRate = Math.round(
        (state.commissionConfig?.gallonBaseRate || 2500) *
          ((state.commissionConfig?.courierSharePercent || 75) / 100)
      );
      const earnedCommission = unitsDelivered * courierRate;

      const orderDriverStr = (targetOrder?.driver || '').toLowerCase();

      const updatedEmployees = state.employees.map((emp) => {
        const isDriver =
          orderDriverStr &&
          (emp.name.toLowerCase().includes(orderDriverStr) ||
            orderDriverStr.includes(emp.name.toLowerCase().split(' ')[0]) ||
            emp.assignedArmada?.toLowerCase().includes('carry') ||
            emp.assignedArmada?.toLowerCase().includes('viar'));

        if (isDriver) {
          const updatedDelivered =
            (emp.deliveredGallons || emp.totalGallonsDeliveredToday || 0) + unitsDelivered;
          const updatedCommission = (emp.dailyCommission || 0) + earnedCommission;
          return {
            ...emp,
            deliveredGallons: updatedDelivered,
            totalGallonsDeliveredToday: updatedDelivered,
            totalTripsToday: (emp.totalTripsToday || 0) + 1,
            dailyCommission: updatedCommission,
          };
        }
        return emp;
      });

      const updatedArmada = state.armada.map((arm) => {
        const isMatchDriver =
          orderDriverStr &&
          (arm.driverName.toLowerCase().includes(orderDriverStr) ||
            orderDriverStr.includes(arm.driverName.toLowerCase().split(' ')[0]));
        if (isMatchDriver) {
          const newLoad = Math.max(0, (arm.currentLoad || 0) - unitsDelivered);
          return {
            ...arm,
            currentLoad: newLoad,
            currentLoadKoli: newLoad,
            status: newLoad === 0 ? ('Siap Muat' as const) : arm.status,
          };
        }
        return arm;
      });

      return {
        ...state,
        deliveryNotes: updatedNotes,
        employees: updatedEmployees,
        armada: updatedArmada,
      };
    }

    case 'ASSIGN_ORDER_DRIVER': {
      const { orderId, driverName, vehicleId } = action.payload;
      return {
        ...state,
        deliveryNotes: state.deliveryNotes.map((ord) =>
          ord.id === orderId
            ? {
                ...ord,
                driver: driverName,
                vehicleId: vehicleId || ord.vehicleId,
              }
            : ord
        ),
      };
    }

    case 'ACCEPT_DRIVER_ORDER':
      return {
        ...state,
        deliveryNotes: state.deliveryNotes.map((ord) =>
          ord.id === action.payload.orderId
            ? {
                ...ord,
                deliveryStatus: 'DIANTAR',
                assignedDriverId: action.payload.driverId,
                driver: action.payload.driverName || ord.driver || action.payload.driverId,
              }
            : ord
        ),
      };

    case 'COMPLETE_DRIVER_DELIVERY': {
      const { orderId, podData } = action.payload;
      const targetOrder = state.deliveryNotes.find((o) => o.id === orderId);
      if (!targetOrder) return state;

      const gallonsDelivered = targetOrder.totalGalon || 0;
      const orderTotal = targetOrder.totalAmount || targetOrder.orderItems?.reduce((s, i) => s + i.subtotal, 0) || 250000;
      const courierRate = Math.round(
        state.commissionConfig.gallonBaseRate *
          (state.commissionConfig.courierSharePercent / 100)
      );
      const earnedCommission = gallonsDelivered * courierRate;
      const orderDriverStr = (targetOrder.driver || '').toLowerCase();

      const updatedNotes = state.deliveryNotes.map((ord) => {
        if (ord.id !== orderId) return ord;
        const debt = Math.max(0, (ord.totalGalon || 0) - podData.emptyGallonsReturned);
        const hasProof = Boolean(
          podData.photoProof || ord.photoProof || podData.bankTransferProofUrl
        );
        const combinedRecipient =
          podData.recipientCombined ||
          (podData.recipientRole
            ? `${podData.recipientName || ord.podRecipientName || ord.customerName} - ${podData.recipientRole}`
            : podData.recipientName || ord.podRecipientCombined || ord.podRecipientName);

        return {
          ...ord,
          deliveryStatus: 'SELESAI' as const,
          status: 'Terkirim' as const,
          emptyGallonsReturned: podData.emptyGallonsReturned,
          emptyGallonDebt: debt,
          damagedItemsNote: podData.damagedNotes || ord.damagedItemsNote,
          photoProof: podData.photoProof || ord.photoProof,
          podRecipientName: podData.recipientName || ord.podRecipientName,
          podRecipientRole: podData.recipientRole || ord.podRecipientRole,
          podRecipientCombined: combinedRecipient,
          podRecipientSignature: podData.recipientSignature || ord.podRecipientSignature,
          podPhysicalChecklistConfirmed: podData.physicalChecklistConfirmed ?? true,
          podPaymentMode: podData.paymentMode || ord.podPaymentMode,
          podCashAmount: podData.cashAmount ?? ord.podCashAmount,
          podCashDriverNotes: podData.cashDriverNotes || ord.podCashDriverNotes,
          podBankTransferRef: podData.bankTransferRef || ord.podBankTransferRef,
          podBankTransferProofUrl:
            podData.bankTransferProofUrl || ord.podBankTransferProofUrl,
          hasPodProof: hasProof,
          podCompletedTime: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
      });

      const updatedArmada = state.armada.map((arm) => {
        const isMatchDriver =
          orderDriverStr &&
          (arm.driverName.toLowerCase().includes(orderDriverStr) ||
            orderDriverStr.includes(arm.driverName.toLowerCase().split(' ')[0]));
        if (isMatchDriver) {
          const newLoad = Math.max(0, arm.currentLoad - gallonsDelivered);
          return {
            ...arm,
            currentLoad: newLoad,
            status: newLoad === 0 ? ('Tersedia' as const) : arm.status,
          };
        }
        return arm;
      });

      const updatedEmployees = state.employees.map((emp) => {
        const isDriver =
          orderDriverStr &&
          (emp.name.toLowerCase().includes(orderDriverStr) ||
            orderDriverStr.includes(emp.name.toLowerCase().split(' ')[0]) ||
            emp.assignedArmada?.toLowerCase().includes('carry') ||
            emp.assignedArmada?.toLowerCase().includes('viar'));
        if (isDriver) {
          const updatedDelivered =
            (emp.deliveredGallons || emp.totalGallonsDeliveredToday || 0) + gallonsDelivered;
          const updatedCommission = (emp.dailyCommission || 0) + earnedCommission;
          return {
            ...emp,
            deliveredGallons: updatedDelivered,
            totalGallonsDeliveredToday: updatedDelivered,
            totalTripsToday: (emp.totalTripsToday || 0) + 1,
            dailyCommission: updatedCommission,
          };
        }
        return emp;
      });

      let updatedInvoices = state.invoices;
      let updatedPiutang = state.piutang;

      if (podData.paymentMode === 'tunai' || podData.paymentMode === 'transfer') {
        const newTx: KasirTransaction = {
          id: `TRX-EPOD-${Date.now().toString().slice(-4)}`,
          customerName: targetOrder.customerName,
          customerType: targetOrder.customerType || 'Agen / Pangkalan',
          customerPhone: targetOrder.phone || '081200000000',
          deliveryAddress: targetOrder.residentialDetail || targetOrder.deliveryAddress || 'Area Rayon Distribusi',
          items: targetOrder.items || `${targetOrder.totalGalon || 10} Galon`,
          totalAmount: orderTotal,
          paymentMethod: podData.paymentMode === 'tunai' ? 'Tunai' : 'Transfer/QRIS',
          paymentStatus: 'Lunas',
          cashReceived: podData.cashAmount || orderTotal,
          changeAmount: 0,
          time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB',
          timestamp: Date.now(),
          cartItems: (targetOrder.orderItems || []).map((oi) => ({
            id: oi.productId || `PROD-${Date.now()}`,
            productId: oi.productId || `PROD-${Date.now()}`,
            name: oi.productName,
            category: 'Galon & Kemasan',
            unit: oi.unit || 'Galon',
            unitPrice: oi.price,
            qty: oi.qty,
            subtotal: oi.subtotal,
          })),
          notes: `e-POD Kanvaser Sukses - ${podData.recipientName || targetOrder.customerName}`,
        };
        updatedInvoices = [newTx, ...state.invoices];
      } else if (podData.paymentMode === 'tempo') {
        const newAr: ReceivableItem = {
          id: `AR-EPOD-${Date.now().toString().slice(-4)}`,
          customerName: targetOrder.customerName,
          address: targetOrder.residentialDetail || targetOrder.customerName,
          phone: targetOrder.phone || '081200000000',
          amount: orderTotal,
          dueDate: new Date(Date.now() + 7 * 86400000).toLocaleDateString('id-ID'),
          status: 'BELUM LUNAS',
          gallonsLoaned: gallonsDelivered,
        };
        updatedPiutang = [newAr, ...state.piutang];
      }

      return {
        ...state,
        deliveryNotes: updatedNotes,
        armada: updatedArmada,
        employees: updatedEmployees,
        invoices: updatedInvoices,
        piutang: updatedPiutang,
      };
    }

    case 'SCHEDULE_NEXT_DROP':
      return {
        ...state,
        deliveryNotes: state.deliveryNotes.map((o) =>
          o.id === action.payload.orderId
            ? {
                ...o,
                deliveryStatus: 'JADWAL_DROP_BERIKUTNYA',
                residentialDetail: `${o.residentialDetail || ''} [📅 Drop Besok dari Stok Depo - Alihan Kekurangan Armada]`.trim(),
              }
            : o
        ),
      };

    case 'APPROVE_DRIVER_ORDER': {
      const targetOrder = state.deliveryNotes.find((o) => o.id === action.payload.orderId);
      if (!targetOrder) return state;

      const driverArmada = state.armada.find(
        (a) =>
          (targetOrder.vehicleId && a.id === targetOrder.vehicleId) ||
          (targetOrder.assignedDriverId && a.id === targetOrder.assignedDriverId) ||
          a.driverName.toLowerCase().includes(targetOrder.driver.toLowerCase().split(' ')[0])
      );

      const currentLoad = driverArmada?.currentLoad ?? 0;
      if (currentLoad < targetOrder.totalGalon) {
        return {
          ...state,
          deliveryNotes: state.deliveryNotes.map((o) =>
            o.id === targetOrder.id
              ? {
                  ...o,
                  deliveryStatus: 'JADWAL_DROP_BERIKUTNYA',
                  residentialDetail: `${o.residentialDetail || ''} [📅 Drop Besok dari Stok Depo - Alihan Kekurangan Armada]`.trim(),
                }
              : o
          ),
        };
      }

      const returnedGallons =
        targetOrder.emptyGallonsReturned !== undefined
          ? targetOrder.emptyGallonsReturned
          : targetOrder.totalGalon || 0;

      const updatedArmada = driverArmada
        ? state.armada.map((a) => {
            if (a.id === driverArmada.id) {
              const newLoad = Math.max(0, a.currentLoad - targetOrder.totalGalon);
              const newEmptyLoad = (a.emptyGallonLoad || 0) + returnedGallons;
              return {
                ...a,
                currentLoad: newLoad,
                emptyGallonLoad: newEmptyLoad,
                status: newLoad === 0 ? ('Tersedia' as const) : a.status,
              };
            }
            return a;
          })
        : state.armada;

      const isTempo =
        targetOrder.paymentMethod?.toLowerCase().includes('tempo') ||
        targetOrder.paymentStatus === 'Tempo / Hutang' ||
        targetOrder.paymentMethod === 'TEMPO' ||
        targetOrder.paymentMethod === 'TEMPO BON TOKO';

      const updatedNotes = state.deliveryNotes.map((o) =>
        o.id === targetOrder.id
          ? {
              ...o,
              deliveryStatus: 'SELESAI' as const,
              paymentStatus: isTempo ? ('Tempo / Hutang' as const) : ('Lunas' as const),
              podCompletedTime: new Date().toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            }
          : o
      );

      let updatedPiutang = state.piutang;
      let updatedCustomers = state.customers;
      if (isTempo) {
        const existing = state.piutang.find(
          (r) => r.orderId === targetOrder.id || r.id === `PIU-${targetOrder.id}`
        );
        if (!existing) {
          const now = new Date();
          const transactionDate = now.toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
          const due = new Date();
          due.setDate(due.getDate() + 7);
          const dueDate = `${due.getDate()} ${due.toLocaleDateString('id-ID', { month: 'short' })} ${due.getFullYear()}`;
          const newRec: ReceivableItem = {
            id: `PIU-${targetOrder.id.replace(/[^a-zA-Z0-9]/g, '')}`,
            orderId: targetOrder.id,
            customerName: targetOrder.customerName,
            address: targetOrder.deliveryAddress || targetOrder.residentialDetail || 'Outlet Binaan',
            phone: targetOrder.phone || '-',
            amount: targetOrder.totalAmount,
            gallonsLoaned: Math.max(0, targetOrder.totalGalon - returnedGallons),
            dueDate,
            transactionDate,
            status: 'BELUM LUNAS',
          };
          updatedPiutang = [newRec, ...state.piutang];

          const matchedCust = findMatchingCustomer(state.customers, {
            customerName: newRec.customerName,
            phone: newRec.phone,
          });
          if (matchedCust) {
            updatedCustomers = state.customers.map((c) =>
              c.id === matchedCust.id
                ? {
                    ...c,
                    currentReceivable: (c.currentReceivable || 0) + newRec.amount,
                    emptyGallonDebt: (c.emptyGallonDebt || 0) + (newRec.gallonsLoaned || 0),
                    lastTransactionDate: transactionDate,
                    lastTransactionAmount: newRec.amount,
                  }
                : c
            );
          }
        }
      }

      const courierRate = Math.round(
        state.commissionConfig.gallonBaseRate *
          (state.commissionConfig.courierSharePercent / 100)
      );
      const earnedCommission = (targetOrder.totalGalon || 0) * courierRate;
      const orderDriverStr = (targetOrder.driver || '').toLowerCase();

      const updatedEmployees = state.employees.map((emp) => {
        const isDriver =
          orderDriverStr &&
          (emp.name.toLowerCase().includes(orderDriverStr) ||
            orderDriverStr.includes(emp.name.toLowerCase().split(' ')[0]));
        if (isDriver) {
          return {
            ...emp,
            deliveredGallons: (emp.deliveredGallons || 0) + (targetOrder.totalGalon || 0),
            totalGallonsDeliveredToday:
              (emp.totalGallonsDeliveredToday || 0) + (targetOrder.totalGalon || 0),
            totalTripsToday: (emp.totalTripsToday || 0) + 1,
            dailyCommission: (emp.dailyCommission || 0) + earnedCommission,
          };
        }
        return emp;
      });

      return {
        ...state,
        armada: updatedArmada,
        deliveryNotes: updatedNotes,
        piutang: updatedPiutang,
        customers: updatedCustomers,
        employees: updatedEmployees,
      };
    }

    // -----------------------------------------------------------------------
    // 5. INVOICES (KASIR POS TRANSACTIONS)
    // -----------------------------------------------------------------------
    case 'SET_INVOICES':
      return { ...state, invoices: action.payload };

    case 'COMPLETE_KASIR_TRANSACTION': {
      const data = action.payload;
      const isTempo =
        /tempo|hutang/i.test(data.paymentMethod || '') ||
        data.newOrder?.paymentStatus === 'Tempo / Hutang';
      const nowTimeStr = `${new Date().getHours().toString().padStart(2, '0')}:${new Date().getMinutes().toString().padStart(2, '0')} WIB`;

      const newTx: KasirTransaction = {
        id: data.trxId,
        customerName: data.customerName,
        customerType: data.customerType || 'Pelanggan POS',
        customerPhone: data.customerPhone,
        deliveryAddress: data.deliveryAddress,
        items: data.cart.map((i) => `${i.qty} ${i.name}`).join(', '),
        totalAmount: data.grandTotal,
        subtotal: data.subtotal,
        discountAmount: data.discountAmount,
        discountLabel: data.discountLabel,
        ppnAmount: data.ppnAmount,
        cashReceived: data.cashReceived,
        changeAmount: data.changeAmount,
        paymentMethod: data.paymentMethod,
        paymentStatus: isTempo ? 'Tempo / Hutang' : 'Lunas',
        time: nowTimeStr,
        timestamp: Date.now(),
        deliveryType: data.deliveryType,
        cartItems: data.cart,
        notes: data.notes || data.orderNotes,
        orderNotes: data.orderNotes || data.notes,
        assetMutation: data.assetMutation,
        returnSummary: data.returnSummary,
      };

      // Update gallonCirculation
      let isAnyMatched = false;
      const updatedGallons = state.gallonCirculation.map((stock) => {
        let deduction = 0;
        let emptyReturn = 0;
        const catLower = stock.category.toLowerCase();

        data.cart.forEach((item) => {
          const nameLower = item.name.toLowerCase();
          const isAqua = catLower.includes('aqua') && nameLower.includes('aqua');
          const isLeMin =
            (catLower.includes('le minerale') || catLower.includes('minerale')) &&
            (nameLower.includes('minerale') || nameLower.includes('le min'));
          const isVit = catLower.includes('vit') && nameLower.includes('vit');
          const isCleo = catLower.includes('cleo') && nameLower.includes('cleo');

          if (isAqua || isLeMin || isVit || isCleo) {
            isAnyMatched = true;
            deduction += item.qty;
            if (item.emptyGallonsReturned !== undefined && item.emptyGallonsReturned > 0) {
              emptyReturn += item.emptyGallonsReturned;
            }
          }
        });

        if (deduction > 0 || emptyReturn > 0) {
          return {
            ...stock,
            filled: Math.max(0, stock.filled - deduction),
            empty: stock.empty + emptyReturn,
          };
        }
        return stock;
      });

      const unmatchedGallonQty = data.cart
        .filter((item) => item.isGalonRefill || item.category === 'Galon 19L')
        .reduce((sum, item) => sum + item.qty, 0);

      if (!isAnyMatched && unmatchedGallonQty > 0 && updatedGallons.length > 0) {
        updatedGallons[0] = {
          ...updatedGallons[0],
          filled: Math.max(0, updatedGallons[0].filled - unmatchedGallonQty),
        };
      }

      // Deduct physical product stock real-time, release Allocated lock if settling PO Toko, and record InventoryMovements
      const loadedOrder = data.loadedOrderId
        ? state.deliveryNotes.find((o) => o.id === data.loadedOrderId)
        : undefined;
      const shouldReleaseAllocation = Boolean(
        loadedOrder &&
          !loadedOrder.isKasirSettled &&
          (loadedOrder.allocatedQtyApplied ||
            loadedOrder.deliveryStatus === 'PO Toko Terverifikasi' ||
            loadedOrder.status === 'PO Toko Terverifikasi' ||
            loadedOrder.orderNotes?.includes('[PO Toko Terverifikasi]'))
      );

      const movementTs = Date.now();
      const movementDateStr = formatMovementDateStr(movementTs);
      const kasirMovements: InventoryMovementItem[] = [];

      const updatedProducts = state.products.map((prod) => {
        const matchingCartItems = data.cart.filter((c) =>
          matchesProductRef(prod, { productId: c.productId, name: c.name, barcode: c.id })
        );
        const qtySold = matchingCartItems.reduce((sum, item) => sum + (item.qty || 1), 0);

        let allocatedInOrder = 0;
        if (shouldReleaseAllocation && loadedOrder) {
          if (loadedOrder.orderItems && loadedOrder.orderItems.length > 0) {
            allocatedInOrder = loadedOrder.orderItems
              .filter((oi) => matchesProductRef(prod, { productId: oi.productId, name: oi.productName }))
              .reduce((sum, oi) => sum + (oi.qty || 0), 0);
          } else if (qtySold > 0) {
            allocatedInOrder = qtySold;
          }
        }

        if (qtySold === 0 && allocatedInOrder === 0) {
          return prod;
        }

        const prevPhysical = prod.stock;
        const prevWarehouse = prod.stock_warehouse ?? prod.stock;
        const prevAllocated = prod.allocatedStock ?? 0;

        const releaseQty = shouldReleaseAllocation
          ? Math.min(prevAllocated, allocatedInOrder > 0 ? allocatedInOrder : qtySold)
          : 0;

        const newPhysical = Math.max(0, prevPhysical - qtySold);
        const newWarehouse = Math.max(0, prevWarehouse - qtySold);
        const newAllocated = Math.max(0, prevAllocated - releaseQty);
        const availableAfter = Math.max(0, newPhysical - newAllocated);

        const moveType: InventoryMovementType =
          qtySold > 0 ? 'OUTBOUND_KASIR' : 'RELEASE_ALLOCATE';

        kasirMovements.push({
          id: `MOV-${movementTs}-${prod.id}`,
          timestamp: movementTs,
          dateStr: movementDateStr,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku_code || prod.sku || prod.id,
          unit: prod.mainUnit || prod.packaging || prod.unit,
          type: moveType,
          referenceId: data.trxId,
          customerOrSupplier: data.customerName,
          qtyChange: -qtySold,
          allocatedChange: -releaseQty,
          previousPhysical: prevPhysical,
          newPhysical,
          previousAllocated: prevAllocated,
          newAllocated,
          availableAfter,
          actor: 'Kasir POS',
          note: loadedOrder
            ? `Faktur #${data.trxId} • Pelunasan PO #${loadedOrder.id} (${data.paymentMethod})${releaseQty > 0 ? ` • Lepas Allocated -${releaseQty}` : ''}`
            : `Faktur Kasir #${data.trxId} (${data.paymentMethod})`,
        });

        return {
          ...prod,
          stock: newPhysical,
          stock_warehouse: newWarehouse,
          allocatedStock: newAllocated,
          availableStock: availableAfter,
        };
      });

      let updatedNotes = state.deliveryNotes;
      if (data.loadedOrderId) {
        updatedNotes = updatedNotes.map((o) => {
          if (o.id !== data.loadedOrderId) return o;
          const alreadyDelivered = o.deliveryStatus === 'Terkirim' || o.deliveryStatus === 'SELESAI';
          const nextDeliveryStatus = alreadyDelivered
            ? o.deliveryStatus
            : data.deliveryType === 'armada'
            ? ('Dalam Pengiriman' as const)
            : ('SELESAI' as const);
          return {
            ...o,
            paymentStatus: isTempo ? ('Tempo / Hutang' as const) : ('Lunas' as const),
            paymentMethod: data.paymentMethod,
            deliveryStatus: nextDeliveryStatus,
            status: nextDeliveryStatus,
            allocatedQtyApplied: false,
            isKasirSettled: true,
            settledInvoiceId: data.trxId,
          };
        });
      }
      if (
        data.deliveryType === 'armada' &&
        data.newOrder &&
        !data.loadedOrderId
      ) {
        if (!updatedNotes.some((o) => o.id === data.newOrder!.id)) {
          updatedNotes = [
            { ...data.newOrder, isKasirSettled: true, settledInvoiceId: data.trxId },
            ...updatedNotes,
          ];
        }
      }

      let updatedPiutang = state.piutang;
      let updatedCustomers = state.customers;

      const todayLabel = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

      const matchedCust = findMatchingCustomer(state.customers, {
        customerId: data.customerId,
        customerName: data.customerName,
        phone: data.customerPhone,
      });

      if (isTempo) {
        const dueDateObj = new Date();
        dueDateObj.setDate(dueDateObj.getDate() + (data.tempoDays || 7));
        const fallbackDueDateStr = `${dueDateObj.getDate()} ${dueDateObj.toLocaleDateString('id-ID', { month: 'short' })} ${dueDateObj.getFullYear()}`;
        const totalGallonsShortage = data.cart.reduce((sum, item) => {
          if (
            item.isGalonRefill &&
            item.emptyGallonsReturned !== undefined &&
            item.qty > item.emptyGallonsReturned &&
            item.shortageResolution !== 'beli'
          ) {
            return sum + (item.qty - item.emptyGallonsReturned);
          }
          return sum;
        }, 0);

        const receivableToAdd: ReceivableItem = data.newReceivable || {
          id: `PIU-${data.trxId.replace(/[^a-zA-Z0-9]/g, '')}`,
          orderId: data.loadedOrderId || data.newOrder?.id || data.trxId,
          customerName: data.customerName,
          address: data.deliveryAddress || matchedCust?.address || 'Alamat Toko Mitra',
          phone: data.customerPhone || matchedCust?.phone || '-',
          amount: data.grandTotal,
          gallonsLoaned: totalGallonsShortage,
          dueDate: fallbackDueDateStr,
          transactionDate: todayLabel,
          status: 'BELUM LUNAS',
        };

        const alreadyExists = updatedPiutang.some(
          (r) =>
            r.id === receivableToAdd.id ||
            (receivableToAdd.orderId && r.orderId === receivableToAdd.orderId && r.orderId === data.trxId)
        );

        if (!alreadyExists) {
          updatedPiutang = [receivableToAdd, ...updatedPiutang];
          if (matchedCust) {
            updatedCustomers = updatedCustomers.map((c) =>
              c.id === matchedCust.id
                ? {
                    ...c,
                    currentReceivable: (c.currentReceivable || 0) + receivableToAdd.amount,
                    emptyGallonDebt: (c.emptyGallonDebt || 0) + (receivableToAdd.gallonsLoaned || 0),
                    lastTransactionDate: todayLabel,
                    lastTransactionAmount: data.grandTotal,
                  }
                : c
            );
          }
        }
      } else if (matchedCust) {
        updatedCustomers = updatedCustomers.map((c) =>
          c.id === matchedCust.id
            ? {
                ...c,
                lastTransactionDate: todayLabel,
                lastTransactionAmount: data.grandTotal,
              }
            : c
        );
      }

      return {
        ...state,
        invoices: [newTx, ...state.invoices],
        gallonCirculation: updatedGallons,
        products: updatedProducts,
        deliveryNotes: updatedNotes,
        piutang: updatedPiutang,
        customers: updatedCustomers,
        inventoryMovements: [...kasirMovements, ...state.inventoryMovements],
      };
    }

    // -----------------------------------------------------------------------
    // 6. PIUTANG (RECEIVABLES)
    // -----------------------------------------------------------------------
    case 'SET_PIUTANG':
      return { ...state, piutang: action.payload };

    case 'ADD_PIUTANG': {
      const newReceivable = action.payload;
      if (state.piutang.some((r) => r.id === newReceivable.id)) {
        return state;
      }
      const matchedCust = findMatchingCustomer(state.customers, {
        customerName: newReceivable.customerName,
        phone: newReceivable.phone,
      });
      const updatedCustomers = matchedCust
        ? state.customers.map((c) =>
            c.id === matchedCust.id
              ? {
                  ...c,
                  currentReceivable: (c.currentReceivable || 0) + newReceivable.amount,
                  emptyGallonDebt: (c.emptyGallonDebt || 0) + (newReceivable.gallonsLoaned || 0),
                  lastTransactionDate: new Date().toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }),
                  lastTransactionAmount: newReceivable.amount,
                }
              : c
          )
        : state.customers;
      return {
        ...state,
        piutang: [newReceivable, ...state.piutang],
        customers: updatedCustomers,
      };
    }

    case 'PAY_PIUTANG': {
      const { id, amountPaid } = action.payload;
      const target = state.piutang.find((r) => r.id === id);
      if (!target) return state;

      const effectivePaid = Math.min(target.amount, Math.max(0, amountPaid));

      const updatedPiutang = state.piutang.map((r) => {
        if (r.id !== id) return r;
        const remaining = Math.max(0, r.amount - amountPaid);
        return {
          ...r,
          amount: remaining,
          paidAmount: (r.paidAmount || 0) + effectivePaid,
          status: (remaining === 0 ? 'LUNAS' : r.status) as ReceivableItem['status'],
        };
      });

      const matchedCust = findMatchingCustomer(state.customers, {
        customerName: target.customerName,
        phone: target.phone,
      });

      const updatedCustomers = matchedCust
        ? state.customers.map((c) =>
            c.id === matchedCust.id
              ? {
                  ...c,
                  currentReceivable: Math.max(0, (c.currentReceivable || 0) - effectivePaid),
                }
              : c
          )
        : state.customers;

      return {
        ...state,
        piutang: updatedPiutang,
        customers: updatedCustomers,
        dailyReconciliationAddedCash: state.dailyReconciliationAddedCash + effectivePaid,
      };
    }

    case 'COLLECT_TEMPO_FROM_DRIVER': {
      const { receivableId, amount } = action.payload;
      const target = state.piutang.find((r) => r.id === receivableId);
      const effectivePaid = target ? Math.min(target.amount, Math.max(0, amount)) : Math.max(0, amount);

      const updatedPiutang = state.piutang.map((r) => {
        if (r.id !== receivableId) return r;
        const remaining = Math.max(0, r.amount - amount);
        return {
          ...r,
          amount: remaining,
          paidAmount: (r.paidAmount || 0) + effectivePaid,
          status: remaining === 0 ? ('LUNAS' as const) : r.status,
        };
      });

      const matchedCust = target
        ? findMatchingCustomer(state.customers, {
            customerName: target.customerName,
            phone: target.phone,
          })
        : undefined;

      const updatedCustomers = matchedCust
        ? state.customers.map((c) =>
            c.id === matchedCust.id
              ? {
                  ...c,
                  currentReceivable: Math.max(0, (c.currentReceivable || 0) - effectivePaid),
                }
              : c
          )
        : state.customers;

      return {
        ...state,
        piutang: updatedPiutang,
        customers: updatedCustomers,
        dailyReconciliationAddedCash: state.dailyReconciliationAddedCash + effectivePaid,
      };
    }

    // -----------------------------------------------------------------------
    // 7. ARMADA & DISPATCH
    // -----------------------------------------------------------------------
    case 'SET_ARMADA':
      return { ...state, armada: action.payload };

    case 'ADD_ARMADA':
      return { ...state, armada: [action.payload, ...state.armada] };

    case 'UPDATE_ARMADA':
      return {
        ...state,
        armada: state.armada.map((a) => (a.id === action.payload.id ? action.payload : a)),
      };

    case 'UPDATE_DISPATCH_ASSIGNMENT': {
      const updated = action.payload;
      const nextAssignments = { ...state.dispatchAssignments, [updated.driverId]: updated };
      const updatedArmada = state.armada.map((arm) => {
        if (arm.id === updated.armadaId || arm.plateNumber === updated.vehiclePlate) {
          return {
            ...arm,
            driverName: updated.driverName,
            currentLoad: updated.currentLoadGallons,
            currentRoute: updated.priorityNote,
          };
        }
        return arm;
      });
      return {
        ...state,
        dispatchAssignments: nextAssignments,
        armada: updatedArmada,
      };
    }

    // -----------------------------------------------------------------------
    // 8. EMPLOYEES & COMMISSION CONFIG
    // -----------------------------------------------------------------------
    case 'SET_EMPLOYEES':
      return { ...state, employees: action.payload };

    case 'UPDATE_COMMISSION_CONFIG':
      return { ...state, commissionConfig: action.payload };

    // -----------------------------------------------------------------------
    // SUPPORTING SHARED OPERATIONS
    // -----------------------------------------------------------------------
    case 'SET_GALLON_CIRCULATION':
      return { ...state, gallonCirculation: action.payload };

    case 'SET_STORE_MAP_LOCATIONS':
      return { ...state, storeMapLocations: action.payload };

    case 'SUBMIT_STORE_REGISTRATION':
      return {
        ...state,
        storeSubmissions: [action.payload, ...state.storeSubmissions],
      };

    case 'APPROVE_STORE_SUBMISSION': {
      const submissionId = action.payload;
      const target = state.storeSubmissions.find((s) => s.id === submissionId);
      if (!target) return state;

      const isB2B = target.category === 'Toko Mitra';
      const newCustomerId = isB2B
        ? `CUST-B2B-${Date.now().toString().slice(-4)}`
        : `CUST-B2C-${Date.now().toString().slice(-4)}`;

      const newCustomer: CustomerMasterItem = {
        id: newCustomerId,
        type: isB2B ? 'B2B' : 'B2C',
        name: target.name,
        ownerName: target.ownerName || target.name,
        phone: target.phone,
        address: target.address,
        landmark: target.landmark,
        landmarkNote: target.landmark,
        coordinates: target.coordinates,
        mapsUrl:
          target.mapsUrl ||
          (target.coordinates
            ? `https://maps.google.com/?q=${target.coordinates.lat},${target.coordinates.lng}`
            : undefined),
        b2bCategory: isB2B
          ? target.priceTier === 'Pangkalan'
            ? 'Agen / Pangkalan'
            : 'Toko Kelontong'
          : undefined,
        priceTier: target.priceTier,
        creditLimit: isB2B ? (target.priceTier === 'Pangkalan' ? 5000000 : 3000000) : 0,
        emptyGallonDebt: 0,
        currentReceivable: 0,
        lastTransactionDate: new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
      };

      const newStoreMap: StoreMapItem = {
        id: `MAP-${Date.now().toString().slice(-4)}`,
        name: target.name,
        ownerName: target.ownerName || target.name,
        category: isB2B
          ? target.priceTier === 'Pangkalan'
            ? 'Pangkalan Agen'
            : 'Toko Grosir'
          : 'Rumah Tangga',
        phone: target.phone,
        address: target.address,
        landmark: target.landmark,
        zone: 'Rayon Utara',
        x: Math.round(25 + Math.random() * 50),
        y: Math.round(25 + Math.random() * 50),
        status: 'delivered-safe',
        statusLabel: 'Mitra Baru Disetujui',
        regularQuota: isB2B ? 20 : 5,
        emptyGallonDebt: 0,
        currentReceivable: 0,
        lastOrderDate: 'Baru Disetujui',
        lat: target.coordinates?.lat || -6.56,
        lng: target.coordinates?.lng || 107.65,
      };

      return {
        ...state,
        customers: [newCustomer, ...state.customers],
        storeMapLocations: [newStoreMap, ...state.storeMapLocations],
        storeSubmissions: state.storeSubmissions.map((s) =>
          s.id === submissionId ? { ...s, status: 'DISETUJUI' } : s
        ),
      };
    }

    case 'REJECT_STORE_SUBMISSION':
      return {
        ...state,
        storeSubmissions: state.storeSubmissions.map((s) =>
          s.id === action.payload ? { ...s, status: 'DITOLAK' } : s
        ),
      };

    case 'REGISTER_CUSTOMER_FROM_ROAD': {
      const { data, driverName } = action.payload;
      const newCustId = `CUST-ROAD-${Date.now().toString().slice(-4)}`;
      const newCustomerMaster: CustomerMasterItem = {
        id: newCustId,
        type: data.category === 'Rumah Tangga' ? 'B2C' : 'B2B',
        name: data.name,
        ownerName: data.ownerName || data.name,
        phone: data.phone,
        address: data.address,
        landmark: data.landmark,
        b2bCategory:
          data.category === 'Rumah Tangga'
            ? undefined
            : data.category === 'Pangkalan Agen'
            ? 'Agen / Pangkalan'
            : 'Toko Kelontong',
        priceTier:
          data.category === 'Pangkalan Agen'
            ? 'Pangkalan'
            : data.category === 'Toko Kelontong'
            ? 'Toko'
            : 'Eceran',
        creditLimit: data.category === 'Rumah Tangga' ? 0 : 3000000,
        emptyGallonDebt: 0,
        currentReceivable: 0,
        lastTransactionDate: new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
      };

      const newStoreMap: StoreMapItem = {
        id: `MAP-${Date.now().toString().slice(-4)}`,
        name: data.name,
        ownerName: data.ownerName || data.name,
        category:
          data.category === 'Pangkalan Agen'
            ? 'Pangkalan Agen'
            : data.category === 'Toko Kelontong'
            ? 'Toko Grosir'
            : 'Rumah Tangga',
        phone: data.phone,
        address: data.address,
        landmark: data.landmark,
        zone: data.zone,
        x: Math.round(25 + Math.random() * 50),
        y: Math.round(25 + Math.random() * 50),
        status: data.addToTodayRoute ? 'active-order' : 'delivered-safe',
        statusLabel: data.addToTodayRoute ? 'Order Baru di Jalan' : 'Pelanggan Baru Terdaftar',
        todayOrderQty: data.addToTodayRoute ? data.initialOrderQty || 5 : 0,
        regularQuota: data.initialOrderQty || 10,
        emptyGallonDebt: 0,
        currentReceivable: 0,
        lastOrderDate: `${new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })} ${new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        })} WIB`,
        lat: data.lat,
        lng: data.lng,
      };

      let nextNotes = state.deliveryNotes;
      if (data.addToTodayRoute) {
        const qty = data.initialOrderQty || 5;
        const unitPrice =
          data.category === 'Pangkalan Agen'
            ? 18500
            : data.category === 'Toko Kelontong'
            ? 19500
            : 21000;
        const newOrder: OrderItem = {
          id: `ORD-ROAD-${Date.now().toString().slice(-4)}`,
          customerName: data.name,
          customerType:
            data.category === 'Pangkalan Agen'
              ? 'Agen / Pangkalan'
              : data.category === 'Toko Kelontong'
              ? 'Toko Kelontong'
              : 'Rumah Tangga',
          phone: data.phone,
          residentialDetail: `${data.address} (Patokan: ${data.landmark})`,
          items: `${qty}x ${data.initialProductType || 'Galon Aqua 19L (Refill)'}`,
          totalGalon: qty,
          emptyGallonsReturned: 0,
          emptyGallonDebt: 0,
          totalAmount: qty * unitPrice,
          paymentStatus: 'Lunas',
          deliveryStatus: 'Dalam Pengiriman',
          driver: driverName,
          time: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          gallonScheme: data.gallonScheme || 'Tukar Galon',
          priceTier:
            data.category === 'Pangkalan Agen'
              ? 'Pangkalan'
              : data.category === 'Toko Kelontong'
              ? 'Toko'
              : 'Eceran',
        };
        nextNotes = [newOrder, ...nextNotes];
      }

      return {
        ...state,
        customers: [newCustomerMaster, ...state.customers],
        storeMapLocations: [newStoreMap, ...state.storeMapLocations],
        deliveryNotes: nextNotes,
      };
    }

    case 'DIRECT_SPOT_SALE': {
      const {
        order,
        vehicleId,
        driverId,
        driverName,
        totalGalon,
        totalBottles,
        totalCups,
        receivable,
      } = action.payload;

      const updatedArmada = state.armada.map((arm) => {
        if (
          arm.id === vehicleId ||
          arm.driverName.toLowerCase().includes(driverName.toLowerCase().split(' ')[0])
        ) {
          const newLoad = Math.max(0, arm.currentLoad - totalGalon);
          return {
            ...arm,
            currentLoad: newLoad,
            status: newLoad === 0 ? ('Tersedia' as const) : arm.status,
          };
        }
        return arm;
      });

      const gallonRate = Math.round(
        state.commissionConfig.gallonBaseRate *
          (state.commissionConfig.courierSharePercent / 100)
      );
      const bottleRate = Math.round(
        state.commissionConfig.bottleBaseRate *
          (state.commissionConfig.courierSharePercent / 100)
      );
      const cupRate = Math.round(
        state.commissionConfig.cupBaseRate *
          (state.commissionConfig.courierSharePercent / 100)
      );
      const earnedCommission =
        totalGalon * gallonRate + totalBottles * bottleRate + totalCups * cupRate;

      const updatedEmployees = state.employees.map((emp) => {
        const matchDriver =
          emp.id === driverId ||
          emp.name.toLowerCase().includes(driverName.toLowerCase().split(' ')[0]);
        if (matchDriver) {
          return {
            ...emp,
            deliveredGallons: (emp.deliveredGallons || 0) + totalGalon,
            deliveredBottles: (emp.deliveredBottles || 0) + totalBottles,
            deliveredCups: (emp.deliveredCups || 0) + totalCups,
            totalGallonsDeliveredToday:
              (emp.totalGallonsDeliveredToday || 0) + totalGalon,
            totalTripsToday: (emp.totalTripsToday || 0) + 1,
            dailyCommission: (emp.dailyCommission || 0) + earnedCommission,
          };
        }
        return emp;
      });

      return {
        ...state,
        deliveryNotes: [order, ...state.deliveryNotes],
        piutang: receivable ? [receivable, ...state.piutang] : state.piutang,
        armada: updatedArmada,
        employees: updatedEmployees,
      };
    }

    case 'CONFIRM_BONGKAR_MUAT': {
      const { drop, selectedSkuId } = action.payload;
      const bongkarTs = Date.now();
      const bongkarDateStr = formatMovementDateStr(bongkarTs);
      const bongkarMovements: InventoryMovementItem[] = [];

      const updatedProducts = state.products.map((p) => {
        let addQty = 0;
        if (selectedSkuId && p.id === selectedSkuId) {
          addQty = p.unit.toLowerCase().includes('dus')
            ? drop.dusKemasanIn || 200
            : drop.filledGallonsIn || 200;
        } else if (
          p.id === 'PRD-04' &&
          drop.filledGallonsIn > 0 &&
          (!selectedSkuId || selectedSkuId === 'PRD-04')
        ) {
          const targetStock = Math.max(p.stock + drop.filledGallonsIn, 220);
          addQty = targetStock - p.stock;
        } else if (
          p.id === 'PRD-05' &&
          drop.dusKemasanIn > 0 &&
          (!selectedSkuId || selectedSkuId === 'PRD-05')
        ) {
          const targetStock = Math.max(p.stock + drop.dusKemasanIn, 350);
          addQty = targetStock - p.stock;
        }

        if (addQty > 0) {
          const prevPhys = p.stock;
          const prevAlloc = p.allocatedStock ?? 0;
          const newPhys = prevPhys + addQty;
          const newAvail = Math.max(0, newPhys - prevAlloc);
          bongkarMovements.push({
            id: `MOV-${bongkarTs}-${p.id}`,
            timestamp: bongkarTs,
            dateStr: bongkarDateStr,
            productId: p.id,
            productName: p.name,
            sku: p.sku_code || p.sku || p.id,
            unit: p.mainUnit || p.packaging || p.unit,
            type: 'INBOUND_BONGKAR',
            referenceId: drop.sjNumber,
            customerOrSupplier: drop.supplier,
            qtyChange: addQty,
            allocatedChange: 0,
            previousPhysical: prevPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor: 'Kepala Gudang',
            note: `Bongkar Muat Pabrik (${drop.sjNumber})`,
          });
          return {
            ...p,
            stock: newPhys,
            stock_warehouse: (p.stock_warehouse ?? prevPhys) + addQty,
            allocatedStock: prevAlloc,
            availableStock: newAvail,
          };
        }
        return p;
      });

      const updatedGallons =
        drop.filledGallonsIn > 0 || drop.emptyGallonsExchanged > 0
          ? state.gallonCirculation.map((g, idx) =>
              idx === 0
                ? {
                    ...g,
                    filled: g.filled + drop.filledGallonsIn,
                    empty: Math.max(0, g.empty - drop.emptyGallonsExchanged),
                  }
                : g
            )
          : state.gallonCirculation;

      return {
        ...state,
        inboundDrops: [drop, ...state.inboundDrops],
        products: updatedProducts,
        gallonCirculation: updatedGallons,
        inventoryMovements: [...bongkarMovements, ...state.inventoryMovements],
      };
    }

    case 'SET_DRIVER_SETORAN':
      return { ...state, driverSetoran: action.payload };

    case 'VALIDATE_DRIVER_SETORAN':
      return {
        ...state,
        driverSetoran: state.driverSetoran.map((d) =>
          d.driverId === action.payload.driverId
            ? {
                ...d,
                status: 'Lengkap' as const,
                receivedCash: d.targetCash,
                handoverTime: `${new Date().getHours().toString().padStart(2, '0')}:${new Date()
                  .getMinutes()
                  .toString()
                  .padStart(2, '0')} WIB`,
              }
            : d
        ),
      };

    case 'SET_PETTY_CASH_LIST':
      return { ...state, pettyCashList: action.payload };

    case 'SET_PETTY_CASH_PLAFON':
      return { ...state, pettyCashPlafon: action.payload };

    case 'SET_SUPPLIERS':
      return { ...state, suppliers: action.payload };

    case 'ADD_SUPPLIER':
      return { ...state, suppliers: [...state.suppliers, action.payload] };

    case 'SET_FACTORY_RECEIPTS':
      return { ...state, factoryReceipts: action.payload };

    case 'ADD_FACTORY_RECEIPT':
      return { ...state, factoryReceipts: [action.payload, ...state.factoryReceipts] };

    case 'SET_RETURN_CLAIMS':
      return { ...state, returnClaims: action.payload };

    case 'ADD_RETURN_CLAIM':
      return { ...state, returnClaims: [action.payload, ...state.returnClaims] };

    case 'SET_SYSTEM_LOGS':
      return { ...state, systemLogs: action.payload };

    case 'ADD_SYSTEM_LOG':
      return { ...state, systemLogs: [action.payload, ...state.systemLogs] };

    case 'SET_USER_ACCESS_LIST':
      return { ...state, userAccessList: action.payload };

    case 'SET_DRIVER_CARGO_MAP':
      return { ...state, driverCargoMap: action.payload };

    case 'SET_INVENTORY_MOVEMENTS':
      return { ...state, inventoryMovements: action.payload };

    case 'TOGGLE_MULTI_DROP':
      return { ...state, allowMultiDrop: !state.allowMultiDrop };

    case 'RESET_OPERATIONAL_DATA': {
      const preserveMasterSku = action.payload?.preserveMasterSku ?? true;
      return {
        ...state,
        deliveryNotes: [],
        invoices: [],
        piutang: [],
        inboundDrops: [],
        purchaseOrders: [],
        inventoryMovements: [],
        dailyReconciliationAddedCash: 0,
        storeSubmissions: state.storeSubmissions.map((s) =>
          s.status === 'MENUNGGU_KONFIRMASI_ADMIN' ? { ...s, status: 'DISETUJUI' } : s
        ),
        armada: state.armada.map((a) => ({
          ...a,
          status: 'Tersedia',
          currentLoad: 0,
          emptyGallonLoad: 0,
          currentRoute: 'Standby Depo',
        })),
        employees: state.employees.map((emp) => ({
          ...emp,
          attendanceStatus: 'Libur',
          checkInTime: undefined,
          totalTripsToday: 0,
          totalGallonsDeliveredToday: 0,
          deliveredGallons: 0,
          deliveredBottles: 0,
          deliveredCups: 0,
          dailyCommission: 0,
        })),
        gallonCirculation: state.gallonCirculation.map((g) => ({
          ...g,
          filled: 0,
          empty: 0,
          atStores: 0,
          loanedHousehold: 0,
          soldOutright: 0,
          damaged: 0,
        })),
        products: preserveMasterSku
          ? state.products.map((p) => ({
              ...p,
              stock: 0,
              stock_warehouse: 0,
              allocatedStock: 0,
              availableStock: 0,
            }))
          : [],
      };
    }

    case 'HYDRATE_STATE':
      return action.payload;

    default:
      return state;
  }
}

export interface OmniFlowContextValue {
  state: OmniFlowState;
  dispatch: React.Dispatch<OmniFlowAction>;
}

const OmniFlowContext = createContext<OmniFlowContextValue | null>(null);

export const OmniFlowProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(omniFlowReducer, undefined, loadInitialOmniFlowState);

  // Persist centralized state to localStorage as Single Source of Truth
  useEffect(() => {
    try {
      localStorage.setItem(OMNIFLOW_STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('[OmniFlowContext] Failed to persist store to localStorage:', err);
    }
  }, [state]);

  // Listen to global depo_data_reset event from SuperAdmin reset controls
  useEffect(() => {
    const handleDataReset = (event?: Event) => {
      const customDetail = (event as CustomEvent)?.detail;
      const preserveMasterSku = customDetail?.preserveMasterSku ?? true;
      dispatch({ type: 'RESET_OPERATIONAL_DATA', payload: { preserveMasterSku } });
    };
    window.addEventListener('depo_data_reset', handleDataReset);
    return () => window.removeEventListener('depo_data_reset', handleDataReset);
  }, []);

  // Cross-tab synchronization via storage event
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === OMNIFLOW_STORAGE_KEY && event.newValue) {
        try {
          const nextState = JSON.parse(event.newValue) as OmniFlowState;
          dispatch({ type: 'HYDRATE_STATE', payload: nextState });
        } catch {
          // ignore malformed payload
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  return (
    <OmniFlowContext.Provider value={{ state, dispatch }}>
      {children}
    </OmniFlowContext.Provider>
  );
};

export const useOmniFlow = (): OmniFlowContextValue => {
  const ctx = useContext(OmniFlowContext);
  if (!ctx) {
    throw new Error('useOmniFlow must be used within an OmniFlowProvider');
  }
  return ctx;
};

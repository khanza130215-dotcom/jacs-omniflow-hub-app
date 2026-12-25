import React, { createContext, useContext, useReducer, useEffect, useRef } from 'react';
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
  CoaAccountItem,
  JournalEntryItem,
  FinanceApprovalStatus,
  createDefaultB2bCoa,
  createJournalVoucher,
  getTodayIsoDate,
  mapPettyCashCategoryToExpenseAccount,
  prependJournalIdempotent,
  resolveAccountName,
} from '../utils/accounting';
import { issuePrincipalClaimsForInvoice } from '../services/tradePromoStore';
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
import { findMatchingCustomer, namesMatchDriver } from '../utils/hrdDrivers';
import {
  omniFlowRepository,
  OMNIFLOW_STORAGE_KEY,
  normalizeProductStockFields,
} from '../services/omniFlowRepository';

export { OMNIFLOW_STORAGE_KEY };

export const DEFAULT_SUPPLIERS: SupplierMasterItem[] = [];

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
  coaAccounts: CoaAccountItem[];
  journalEntries: JournalEntryItem[];
}

// normalizeProductStockFields is imported from ../services/omniFlowRepository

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
        batchNumber?: string;
        expiredDate?: string;
      };
    }
  | { type: 'SET_DELIVERY_NOTES'; payload: OrderItem[] }
  | { type: 'ADD_DELIVERY_NOTE'; payload: OrderItem }
  | {
      type: 'UPDATE_DELIVERY_STATUS';
      payload: { orderId: string; status: OrderItem['deliveryStatus'] };
    }
  | {
      type: 'ISSUE_SURAT_JALAN';
      payload: {
        orderId: string;
        driverName?: string;
        vehicleId?: string;
        vehiclePlate?: string;
        doNumber?: string;
        fefoBatchAllocations?: OrderItem['fefoBatchAllocations'];
      };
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
  | { type: 'SET_DISPATCH_ASSIGNMENTS'; payload: Record<string, DispatchAssignment> }
  | { type: 'SET_INVENTORY_MOVEMENTS'; payload: InventoryMovementItem[] }
  | {
      type: 'ADJUST_DO_SHORT_SHIP';
      payload: {
        orderId: string;
        deliveredItems: Array<{
          productId: string;
          productName: string;
          orderedQty: number;
          deliveredQty: number;
          unit: string;
          price: number;
        }>;
        updatedTotalAmount: number;
        lockedPromoCodes: string[];
        lockedPromoDiscountRp: number;
        lockedPromoBonusRp: number;
        lockedPrincipalClaimRp: number;
        promoRecalculationNote: string;
        updatedFefoAllocations?: OrderItem['fefoBatchAllocations'];
        shortShippedNote: string;
        actor?: string;
      };
    }
  | {
      type: 'QUARANTINE_STOCK_MUTATION';
      payload: {
        mode: 'MOVE_TO_QUARANTINE' | 'RELEASE_FROM_QUARANTINE' | 'DISPOSE_QUARANTINE';
        productId: string;
        qty: number;
        batchNumber: string;
        reason?: string;
        actor?: string;
      };
    }
  | {
      type: 'RECORD_SALES_RETURN_QUARANTINE';
      payload: {
        returnId: string;
        invoiceId: string;
        customerName: string;
        productId: string;
        qty: number;
        batchNumber: string;
        reason: string;
        actor?: string;
      };
    }
  | {
      type: 'INSPECT_RETURN_AND_APPLY_CN';
      payload: {
        returnId: string;
        cnNumber: string;
        invoiceId: string;
        customerName: string;
        productId: string;
        goodQty: number;
        badQty: number;
        batchNumber: string;
        matchedReceivableId?: string;
        appliedArAmount: number;
        actor?: string;
      };
    }
  | {
      type: 'APPLY_MULTI_INVOICE_SETTLEMENT';
      payload: {
        collectionNumber: string;
        customerName: string;
        paymentMethod: 'TUNAI' | 'TRANSFER_BANK' | 'BILYET_GIRO' | 'QRIS';
        isPending: boolean;
        referenceId: string;
        allocations: Array<{ receivableId: string; amountApplied: number }>;
        totalAmount: number;
        actor?: string;
      };
    }
  | {
      type: 'FINALIZE_PENDING_SETTLEMENT';
      payload: {
        referenceId: string;
        customerName: string;
        paymentMethod: 'BILYET_GIRO' | 'QRIS';
        allocations: Array<{ receivableId: string; amountApplied: number }>;
        totalAmount: number;
        actor?: string;
      };
    }
  | {
      type: 'REACTIVATE_BOUNCED_OR_EXPIRED_SETTLEMENT';
      payload: {
        referenceId: string;
        customerName: string;
        outcome: 'BOUNCED' | 'EXPIRED';
        allocations: Array<{ receivableId: string; amountApplied: number }>;
        totalAmount: number;
        reason?: string;
        actor?: string;
      };
    }
  | { type: 'TOGGLE_MULTI_DROP' }
  | { type: 'RESET_OPERATIONAL_DATA'; payload?: { preserveMasterSku?: boolean } }
  | { type: 'ADD_COA_ACCOUNT'; payload: CoaAccountItem }
  | { type: 'UPDATE_COA_ACCOUNT'; payload: CoaAccountItem }
  | { type: 'DELETE_COA_ACCOUNT'; payload: string }
  | { type: 'RESET_DEFAULT_COA' }
  | { type: 'ADD_JOURNAL_ENTRY'; payload: JournalEntryItem }
  | {
      type: 'UPDATE_JOURNAL_APPROVAL';
      payload: {
        id: string;
        approvalStatus: FinanceApprovalStatus;
        approvedBy?: string;
        approvedAt?: string;
        rejectionReason?: string;
      };
    }
  | { type: 'DELETE_JOURNAL_ENTRY'; payload: string }
  | { type: 'HYDRATE_STATE'; payload: OmniFlowState };

export const createCleanSeedState = (): OmniFlowState => ({
  products: [],
  customers: [],
  purchaseOrders: [],
  deliveryNotes: [],
  invoices: [],
  piutang: [],
  armada: [],
  employees: [],
  gallonCirculation: [],
  storeMapLocations: [],
  storeSubmissions: [],
  inboundDrops: [],
  dispatchAssignments: {},
  driverCargoMap: {},
  commissionConfig: { ...DEFAULT_COMMISSION_CONFIG },
  driverSetoran: [],
  pettyCashList: [],
  pettyCashPlafon: 0,
  suppliers: [],
  factoryReceipts: [],
  returnClaims: [],
  systemLogs: [],
  userAccessList: [...USER_ACCESS_LIST],
  inventoryMovements: [],
  allowMultiDrop: false,
  dailyReconciliationAddedCash: 0,
  coaAccounts: createDefaultB2bCoa(),
  journalEntries: [],
});

export const createSimulationSeedState = (): OmniFlowState => ({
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
  pettyCashPlafon: 0,
  suppliers: [...DEFAULT_SUPPLIERS],
  factoryReceipts: [...SAMPLE_FACTORY_RECEIPTS],
  returnClaims: [...SAMPLE_RETURN_CLAIMS],
  systemLogs: [...SYSTEM_LOGS],
  userAccessList: [...USER_ACCESS_LIST],
  inventoryMovements: [],
  allowMultiDrop: false,
  dailyReconciliationAddedCash: 0,
  coaAccounts: createDefaultB2bCoa(),
  journalEntries: [],
});

export const createSeedState = createCleanSeedState;

export const loadInitialOmniFlowState = (): OmniFlowState => {
  return omniFlowRepository.loadSync(createCleanSeedState);
};

const getOrderTotalUnits = (order?: OrderItem | null): number => {
  if (!order) return 0;
  if (order.totalKoli && order.totalKoli > 0) return order.totalKoli;
  if (order.orderItems && order.orderItems.length > 0) {
    return order.orderItems.reduce((sum, item) => sum + (item.qty || 0), 0);
  }
  return order.totalGalon || 0;
};

const matchArmadaForOrder = (
  arm: ArmadaItem,
  ref: { vehicleId?: string; vehiclePlate?: string; driverName?: string }
): boolean => {
  if (ref.vehicleId && arm.id === ref.vehicleId) return true;
  if (
    ref.vehiclePlate &&
    arm.plateNumber.trim().toLowerCase() === ref.vehiclePlate.trim().toLowerCase()
  ) {
    return true;
  }
  if (ref.driverName && namesMatchDriver(arm.driverName, ref.driverName)) return true;
  return false;
};

const matchEmployeeDriverForOrder = (
  emp: EmployeeItem,
  ref: { assignedDriverId?: string | null; driverName?: string; vehiclePlate?: string }
): boolean => {
  if (ref.assignedDriverId && emp.id === ref.assignedDriverId) return true;
  if (ref.driverName && namesMatchDriver(emp.name, ref.driverName)) return true;
  if (
    ref.vehiclePlate &&
    emp.assignedArmada &&
    emp.assignedArmada.toLowerCase().includes(ref.vehiclePlate.trim().toLowerCase())
  ) {
    return true;
  }
  return false;
};

const computeDriverTripCommission = (
  emp: EmployeeItem,
  unitsDelivered: number,
  config: CommissionSchemeConfig
): number => {
  if (typeof emp.incentivePerTrip === 'number' && emp.incentivePerTrip > 0) {
    return emp.incentivePerTrip;
  }
  const courierRate = Math.round(
    (config?.gallonBaseRate || 1000) * ((config?.courierSharePercent || 75) / 100)
  );
  return Math.max(0, unitsDelivered * courierRate);
};

const deductOrderStockFromWarehouse = (
  products: ProductMasterItem[],
  order: OrderItem,
  actor: string,
  moveType: InventoryMovementType
): { updatedProducts: ProductMasterItem[]; movements: InventoryMovementItem[] } => {
  const nowTs = Date.now();
  const dateStr = formatMovementDateStr(nowTs);
  const itemsToDeduct =
    order.orderItems && order.orderItems.length > 0
      ? order.orderItems
      : getOrderTotalUnits(order) > 0
      ? [
          {
            productId: 'PRD-01',
            productName: order.items || 'Minyak Goreng Sunco 2L',
            qty: getOrderTotalUnits(order),
          },
        ]
      : [];

  const movements: InventoryMovementItem[] = [];
  const shouldReleaseAllocation = Boolean(order.allocatedQtyApplied);

  const updatedProducts = products.map((prod) => {
    const qtyToDeduct = itemsToDeduct
      .filter((item) =>
        matchesProductRef(prod, { productId: item.productId, name: item.productName })
      )
      .reduce((sum, item) => sum + (item.qty || 0), 0);

    if (qtyToDeduct <= 0) return prod;

    const prevPhysical = prod.stock;
    const prevWarehouse = prod.stock_warehouse ?? prevPhysical;
    const prevAllocated = prod.allocatedStock ?? 0;
    const releaseQty = shouldReleaseAllocation ? Math.min(prevAllocated, qtyToDeduct) : 0;

    const newPhysical = Math.max(0, prevPhysical - qtyToDeduct);
    const newWarehouse = Math.max(0, prevWarehouse - qtyToDeduct);
    const newAllocated = Math.max(0, prevAllocated - releaseQty);
    const availableAfter = Math.max(0, newPhysical - newAllocated);

    movements.push({
      id: `MOV-${nowTs}-${prod.id}`,
      timestamp: nowTs,
      dateStr,
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku_code || prod.sku || prod.id,
      unit: prod.mainUnit || prod.packaging || prod.unit,
      type: moveType,
      referenceId: `SJ-${order.id.replace('ORD-', '')}`,
      customerOrSupplier: order.customerName,
      qtyChange: -qtyToDeduct,
      allocatedChange: -releaseQty,
      previousPhysical: prevPhysical,
      newPhysical,
      previousAllocated: prevAllocated,
      newAllocated,
      availableAfter,
      actor,
      note: `Surat Jalan #${order.id} (${order.customerName}) • Stok gudang berkurang -${qtyToDeduct}${releaseQty > 0 ? ` • Lepas Allocated -${releaseQty}` : ''}`,
    });

    return {
      ...prod,
      stock: newPhysical,
      stock_warehouse: newWarehouse,
      allocatedStock: newAllocated,
      availableStock: availableAfter,
    };
  });

  return { updatedProducts, movements };
};

const applySuratJalanDispatch = (
  state: OmniFlowState,
  payload: {
    orderId: string;
    driverName?: string;
    vehicleId?: string;
    vehiclePlate?: string;
    doNumber?: string;
    fefoBatchAllocations?: OrderItem['fefoBatchAllocations'];
  }
): OmniFlowState => {
  const targetOrder = state.deliveryNotes.find((o) => o.id === payload.orderId);
  if (!targetOrder) return state;

  const matchedArmada =
    state.armada.find((arm) =>
      matchArmadaForOrder(arm, {
        vehicleId: payload.vehicleId || targetOrder.vehicleId,
        vehiclePlate: payload.vehiclePlate || targetOrder.vehiclePlate,
        driverName: payload.driverName || targetOrder.driver,
      })
    ) ||
    state.armada.find((arm) => arm.status === 'Siap Muat' || arm.status === 'Tersedia') ||
    state.armada[0];

  const effectiveDriver =
    payload.driverName || matchedArmada?.driverName || targetOrder.driver || 'Pak Bambang Sukoco';
  const effectiveVehicleId = payload.vehicleId || matchedArmada?.id || targetOrder.vehicleId;
  const effectiveVehiclePlate =
    payload.vehiclePlate || matchedArmada?.plateNumber || targetOrder.vehiclePlate;

  const matchedEmp = state.employees.find((emp) =>
    matchEmployeeDriverForOrder(emp, {
      assignedDriverId: targetOrder.assignedDriverId,
      driverName: effectiveDriver,
      vehiclePlate: effectiveVehiclePlate,
    })
  );

  // 1. Deduct physical warehouse stock ONCE (skip if already deducted at Gudang or Kasir)
  let nextProducts = state.products;
  let nextMovements = state.inventoryMovements;
  const shouldDeductStock = !targetOrder.stockDeductedOnDispatch && !targetOrder.isKasirSettled;

  const effectiveFefo = payload.fefoBatchAllocations || targetOrder.fefoBatchAllocations;
  const effectiveDoNumber = payload.doNumber || targetOrder.doNumber || `DO-${targetOrder.id.replace('ORD-', '')}`;

  if (shouldDeductStock) {
    const { updatedProducts, movements } = deductOrderStockFromWarehouse(
      state.products,
      targetOrder,
      'Kepala Gudang',
      'OUTBOUND_SURAT_JALAN'
    );
    nextProducts = updatedProducts;
    if (movements.length > 0) {
      const fefoSuffix =
        effectiveFefo && effectiveFefo.length > 0
          ? ` • FEFO: ${effectiveFefo.map((b) => `${b.batchNumber}(ED:${b.expiredDate})x${b.qty}`).join(', ')}`
          : '';
      const enrichedMovements = movements.map((mv) => ({
        ...mv,
        referenceId: effectiveDoNumber,
        note: `${mv.note || ''}${fefoSuffix}`,
      }));
      nextMovements = [...enrichedMovements, ...state.inventoryMovements];
    }
  }

  // 2. Increment assigned Armada Koli load ONCE
  const unitsToLoad = getOrderTotalUnits(targetOrder);
  const shouldApplyArmadaLoad = !targetOrder.armadaLoadApplied && unitsToLoad > 0;

  const nextArmada =
    shouldApplyArmadaLoad && matchedArmada
      ? state.armada.map((arm) => {
          if (arm.id !== matchedArmada.id) return arm;
          const prevLoad = arm.currentLoadKoli ?? arm.currentLoad ?? 0;
          const nextLoad = prevLoad + unitsToLoad;
          return {
            ...arm,
            currentLoad: nextLoad,
            currentLoadKoli: nextLoad,
            status: 'Dalam Pengantaran' as const,
            currentRoute: `${targetOrder.customerName}${targetOrder.deliveryAddress ? ` (${targetOrder.deliveryAddress})` : ''}`,
          };
        })
      : state.armada;

  // 3. Update Delivery Note status to Dalam Pengiriman & lock dispatch + FEFO flags
  const nextNotes = state.deliveryNotes.map((ord) => {
    if (ord.id !== targetOrder.id) return ord;
    return {
      ...ord,
      driver: effectiveDriver,
      assignedDriverId: matchedEmp?.id || ord.assignedDriverId,
      vehicleId: effectiveVehicleId,
      vehiclePlate: effectiveVehiclePlate,
      deliveryStatus: 'Dalam Pengiriman' as const,
      status: 'Dalam Pengiriman' as const,
      doNumber: effectiveDoNumber,
      fefoBatchAllocations: effectiveFefo,
      sjIssued: true,
      stockDeductedOnDispatch: true,
      armadaLoadApplied: true,
      allocatedQtyApplied: false,
    };
  });

  return {
    ...state,
    products: nextProducts,
    armada: nextArmada,
    deliveryNotes: nextNotes,
    inventoryMovements: nextMovements,
  };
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
      const { poId, inboundQty, truckPlate, driverName, notes, batchNumber, expiredDate } =
        action.payload;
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

      const cleanBatch = (batchNumber || '').trim().toUpperCase();
      const cleanExp = (expiredDate || '').trim();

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
        batchNumber: cleanBatch || undefined,
        expiredDate: cleanExp || undefined,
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
            note: `Penerimaan fisik PO Pabrik (${newStatus}) • Truk: ${truckPlate || '-'}${cleanBatch ? ` • Batch: ${cleanBatch}` : ''}${cleanExp ? ` (ED: ${cleanExp})` : ''}`,
          });
          return {
            ...prod,
            stock: newPhys,
            stock_warehouse: (prod.stock_warehouse ?? prevPhys) + inboundQty,
            allocatedStock: prevAlloc,
            availableStock: newAvail,
            batchNumber: cleanBatch || prod.batchNumber,
            expiredDate: cleanExp || prod.expiredDate,
          };
        }
        return prod;
      });

      const updatedCirc = state.gallonCirculation;

      // Auto-journal GRN / Penerimaan Fisik PO Gudang (Dr 1301 Persediaan, Cr 2101 Hutang AP)
      const grnUnitPrice = targetItem ? Number(targetItem.unitPrice || 0) : 0;
      const grnAmount = Math.round(inboundQty * grnUnitPrice);
      const grnEntry =
        grnAmount > 0
          ? createJournalVoucher({
              id: `AUTO-GRN-${targetPo.id}-${newTotalReceived}`,
              voucherNumber: `JV-GRN-${targetPo.poNumber || targetPo.id}`,
              date: getTodayIsoDate(),
              source: 'PO_GRN',
              reference: targetPo.poNumber || targetPo.id,
              description: `Penerimaan Barang GRN ${targetPo.poNumber || targetPo.id} (${inboundQty} ${targetItem?.unit || 'Unit'}) - ${targetPo.supplier || 'Supplier'}`,
              isAuto: true,
              lines: [
                {
                  accountCode: '1301',
                  accountName: resolveAccountName('1301', state.coaAccounts),
                  debit: grnAmount,
                  credit: 0,
                },
                {
                  accountCode: '2101',
                  accountName: resolveAccountName('2101', state.coaAccounts),
                  debit: 0,
                  credit: grnAmount,
                },
              ],
            })
          : null;

      return {
        ...state,
        purchaseOrders: updatedPOs,
        products: updatedProducts,
        gallonCirculation: updatedCirc,
        inventoryMovements: [...inboundMovements, ...state.inventoryMovements],
        journalEntries: prependJournalIdempotent(state.journalEntries, grnEntry),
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
                productName: newOrder.items || 'Minyak Goreng Sunco 2L',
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

    case 'ISSUE_SURAT_JALAN': {
      return applySuratJalanDispatch(state, action.payload);
    }

    case 'UPDATE_DELIVERY_STATUS': {
      const { orderId, status } = action.payload;
      const targetOrder = state.deliveryNotes.find((o) => o.id === orderId);
      if (!targetOrder) return state;

      // Transitioning to Dalam Pengiriman / DIANTAR triggers Surat Jalan dispatch (deduct stock + load armada)
      if (status === 'Dalam Pengiriman' || status === 'DIANTAR') {
        const dispatchedState = applySuratJalanDispatch(state, {
          orderId,
          driverName: targetOrder.driver,
          vehicleId: targetOrder.vehicleId,
          vehiclePlate: targetOrder.vehiclePlate,
        });
        return {
          ...dispatchedState,
          deliveryNotes: dispatchedState.deliveryNotes.map((ord) =>
            ord.id === orderId ? { ...ord, deliveryStatus: status, status } : ord
          ),
        };
      }

      const wasAlreadyDelivered =
        targetOrder.deliveryStatus === 'Terkirim' || targetOrder.deliveryStatus === 'SELESAI';
      const isDelivered = status === 'Terkirim' || status === 'SELESAI';

      if (!isDelivered) {
        // When approving a Draft PO into 'PO Toko Terverifikasi', lock allocatedStock without deducting physical stock
        const isBecomingVerifiedPo =
          status === 'PO Toko Terverifikasi' && !targetOrder.allocatedQtyApplied && !targetOrder.stockDeductedOnDispatch;

        if (isBecomingVerifiedPo) {
          const nowTs = Date.now();
          const dateStr = formatMovementDateStr(nowTs);
          const allocItems =
            targetOrder.orderItems && targetOrder.orderItems.length > 0
              ? targetOrder.orderItems
              : getOrderTotalUnits(targetOrder) > 0
              ? [
                  {
                    productId: 'PRD-01',
                    productName: targetOrder.items || 'Minyak Goreng Sunco 2L',
                    qty: getOrderTotalUnits(targetOrder),
                  },
                ]
              : [];

          const allocMovements: InventoryMovementItem[] = [];
          const nextProductsAlloc = state.products.map((prod) => {
            const matchedQty = allocItems
              .filter((item) => matchesProductRef(prod, { productId: item.productId, name: item.productName }))
              .reduce((sum, item) => sum + (item.qty || 0), 0);

            if (matchedQty <= 0) return prod;
            const prevPhysical = prod.stock;
            const prevAllocated = prod.allocatedStock ?? 0;
            const newAllocated = prevAllocated + matchedQty;
            const availableAfter = Math.max(0, prevPhysical - newAllocated);
            allocMovements.push({
              id: `MOV-${nowTs}-${prod.id}`,
              timestamp: nowTs,
              dateStr,
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku_code || prod.sku || prod.id,
              unit: prod.mainUnit || prod.packaging || prod.unit,
              type: 'ALLOCATE_PO',
              referenceId: targetOrder.id,
              customerOrSupplier: targetOrder.customerName,
              qtyChange: 0,
              allocatedChange: matchedQty,
              previousPhysical: prevPhysical,
              newPhysical: prevPhysical,
              previousAllocated: prevAllocated,
              newAllocated,
              availableAfter,
              actor: 'Kepala Toko',
              note: `Verifikasi Draft PO #${targetOrder.id} (${targetOrder.customerName}) • Stok Ter-booking / Allocated`,
            });
            return {
              ...prod,
              allocatedStock: newAllocated,
              availableStock: availableAfter,
            };
          });

          return {
            ...state,
            products: nextProductsAlloc,
            inventoryMovements: [...allocMovements, ...state.inventoryMovements],
            deliveryNotes: state.deliveryNotes.map((ord) =>
              ord.id === orderId
                ? {
                    ...ord,
                    deliveryStatus: status,
                    status,
                    allocatedQtyApplied: true,
                    orderNotes: ord.orderNotes?.includes('[PO Toko Terverifikasi]')
                      ? ord.orderNotes
                      : `[PO Toko Terverifikasi] ${ord.orderNotes || ''}`.trim(),
                  }
                : ord
            ),
          };
        }

        return {
          ...state,
          deliveryNotes: state.deliveryNotes.map((ord) =>
            ord.id === orderId ? { ...ord, deliveryStatus: status, status } : ord
          ),
        };
      }

      // Guard: if already marked delivered earlier, avoid double-crediting commission or double-unloading
      if (wasAlreadyDelivered) {
        return state;
      }

      // Deduct warehouse stock if order bypassed Surat Jalan dispatch & Kasir settlement
      let nextProducts = state.products;
      let nextMovements = state.inventoryMovements;
      if (!targetOrder.stockDeductedOnDispatch && !targetOrder.isKasirSettled) {
        const { updatedProducts, movements } = deductOrderStockFromWarehouse(
          state.products,
          targetOrder,
          'Kepala Gudang',
          'OUTBOUND_SURAT_JALAN'
        );
        nextProducts = updatedProducts;
        if (movements.length > 0) {
          nextMovements = [...movements, ...state.inventoryMovements];
        }
      }

      const unitsDelivered = getOrderTotalUnits(targetOrder) || 1;
      const updatedNotes = state.deliveryNotes.map((ord) => {
        if (ord.id !== orderId) return ord;
        return {
          ...ord,
          deliveryStatus: status,
          status: 'Terkirim' as const,
          sjIssued: true,
          stockDeductedOnDispatch: true,
          armadaLoadApplied: false,
          allocatedQtyApplied: false,
          podCompletedTime:
            ord.podCompletedTime ||
            new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        };
      });

      // Credit ONLY the specifically assigned driver in HRD
      let driverCredited = false;
      const updatedEmployees = state.employees.map((emp) => {
        if (driverCredited) return emp;
        const isDriver = matchEmployeeDriverForOrder(emp, {
          assignedDriverId: targetOrder.assignedDriverId,
          driverName: targetOrder.driver,
          vehiclePlate: targetOrder.vehiclePlate,
        });
        if (isDriver) {
          driverCredited = true;
          const earnedCommission = computeDriverTripCommission(
            emp,
            unitsDelivered,
            state.commissionConfig
          );
          const updatedDelivered =
            (emp.deliveredGallons || emp.totalGallonsDeliveredToday || 0) + unitsDelivered;
          return {
            ...emp,
            deliveredGallons: updatedDelivered,
            totalGallonsDeliveredToday: updatedDelivered,
            totalTripsToday: (emp.totalTripsToday || 0) + 1,
            dailyCommission: (emp.dailyCommission || 0) + earnedCommission,
          };
        }
        return emp;
      });

      // Unload ONLY the assigned Armada if load was applied
      const updatedArmada = state.armada.map((arm) => {
        const isMatchArmada = matchArmadaForOrder(arm, {
          vehicleId: targetOrder.vehicleId,
          vehiclePlate: targetOrder.vehiclePlate,
          driverName: targetOrder.driver,
        });
        if (isMatchArmada && targetOrder.armadaLoadApplied !== false) {
          const prevLoad = arm.currentLoadKoli ?? arm.currentLoad ?? 0;
          const newLoad = Math.max(0, prevLoad - unitsDelivered);
          return {
            ...arm,
            currentLoad: newLoad,
            currentLoadKoli: newLoad,
            status: newLoad === 0 ? ('Siap Muat' as const) : arm.status,
            currentRoute: newLoad === 0 ? 'Standby Depo Siap Muat' : arm.currentRoute,
          };
        }
        return arm;
      });

      return {
        ...state,
        products: nextProducts,
        inventoryMovements: nextMovements,
        deliveryNotes: updatedNotes,
        employees: updatedEmployees,
        armada: updatedArmada,
      };
    }

    case 'ASSIGN_ORDER_DRIVER': {
      const { orderId, driverName, vehicleId } = action.payload;
      const matchedArmada = state.armada.find((a) =>
        matchArmadaForOrder(a, { vehicleId, driverName })
      );
      const matchedEmp = state.employees.find((emp) =>
        matchEmployeeDriverForOrder(emp, {
          driverName: driverName || matchedArmada?.driverName,
          vehiclePlate: matchedArmada?.plateNumber,
        })
      );
      return {
        ...state,
        deliveryNotes: state.deliveryNotes.map((ord) =>
          ord.id === orderId
            ? {
                ...ord,
                driver: driverName || matchedArmada?.driverName || ord.driver,
                assignedDriverId: matchedEmp?.id || ord.assignedDriverId,
                vehicleId: vehicleId || matchedArmada?.id || ord.vehicleId,
                vehiclePlate: matchedArmada?.plateNumber || ord.vehiclePlate,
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

      const wasAlreadyDelivered =
        targetOrder.deliveryStatus === 'Terkirim' || targetOrder.deliveryStatus === 'SELESAI';
      if (wasAlreadyDelivered) return state;

      const unitsDelivered = getOrderTotalUnits(targetOrder) || targetOrder.totalGalon || 1;
      const gallonsDelivered = targetOrder.totalGalon || unitsDelivered;
      const orderTotal =
        targetOrder.totalAmount ||
        targetOrder.orderItems?.reduce((s, i) => s + i.subtotal, 0) ||
        250000;

      // Deduct physical warehouse stock if order was never dispatched via Gudang nor settled via Kasir
      let nextProducts = state.products;
      let nextMovements = state.inventoryMovements;
      if (!targetOrder.stockDeductedOnDispatch && !targetOrder.isKasirSettled) {
        const { updatedProducts, movements } = deductOrderStockFromWarehouse(
          state.products,
          targetOrder,
          'Kanvaser e-POD',
          'OUTBOUND_SURAT_JALAN'
        );
        nextProducts = updatedProducts;
        if (movements.length > 0) {
          nextMovements = [...movements, ...state.inventoryMovements];
        }
      }

      const trxId = `TRX-EPOD-${Date.now().toString().slice(-4)}`;
      const isTempoPod = podData.paymentMode === 'tempo';
      const nowTimeStr =
        new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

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
          sjIssued: true,
          stockDeductedOnDispatch: true,
          armadaLoadApplied: false,
          allocatedQtyApplied: false,
          paymentStatus: isTempoPod ? ('Tempo / Hutang' as const) : ('Lunas' as const),
          isKasirSettled: true,
          settledInvoiceId: ord.settledInvoiceId || trxId,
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
        const isMatchArmada = matchArmadaForOrder(arm, {
          vehicleId: targetOrder.vehicleId,
          vehiclePlate: targetOrder.vehiclePlate,
          driverName: targetOrder.driver,
        });
        if (isMatchArmada && targetOrder.armadaLoadApplied !== false) {
          const prevLoad = arm.currentLoadKoli ?? arm.currentLoad ?? 0;
          const newLoad = Math.max(0, prevLoad - unitsDelivered);
          return {
            ...arm,
            currentLoad: newLoad,
            currentLoadKoli: newLoad,
            emptyGallonLoad: (arm.emptyGallonLoad || 0) + (podData.emptyGallonsReturned || 0),
            status: newLoad === 0 ? ('Siap Muat' as const) : arm.status,
            currentRoute: newLoad === 0 ? 'Standby Depo Siap Muat' : arm.currentRoute,
          };
        }
        return arm;
      });

      let driverCredited = false;
      const updatedEmployees = state.employees.map((emp) => {
        if (driverCredited) return emp;
        const isDriver = matchEmployeeDriverForOrder(emp, {
          assignedDriverId: targetOrder.assignedDriverId,
          driverName: targetOrder.driver,
          vehiclePlate: targetOrder.vehiclePlate,
        });
        if (isDriver) {
          driverCredited = true;
          const earnedCommission = computeDriverTripCommission(
            emp,
            unitsDelivered,
            state.commissionConfig
          );
          const updatedDelivered =
            (emp.deliveredGallons || emp.totalGallonsDeliveredToday || 0) + unitsDelivered;
          return {
            ...emp,
            deliveredGallons: updatedDelivered,
            totalGallonsDeliveredToday: updatedDelivered,
            totalTripsToday: (emp.totalTripsToday || 0) + 1,
            dailyCommission: (emp.dailyCommission || 0) + earnedCommission,
          };
        }
        return emp;
      });

      let updatedInvoices = state.invoices;
      let updatedPiutang = state.piutang;
      let updatedCustomers = state.customers;

      // Only issue a new invoice/receivable if the order wasn't already settled by Kasir
      if (!targetOrder.isKasirSettled && podData.paymentMode) {
        const newTx: KasirTransaction = {
          id: trxId,
          orderId: targetOrder.id,
          customerName: targetOrder.customerName,
          customerType: targetOrder.customerType || 'Agen / Pangkalan',
          customerPhone: targetOrder.phone || '081200000000',
          deliveryAddress:
            targetOrder.residentialDetail || targetOrder.deliveryAddress || 'Area Rayon Distribusi',
          items: targetOrder.items || `${unitsDelivered} Koli`,
          totalAmount: orderTotal,
          subtotal: orderTotal,
          paymentMethod:
            podData.paymentMode === 'tunai'
              ? 'Tunai'
              : podData.paymentMode === 'transfer'
              ? 'Transfer/QRIS'
              : 'Tempo 7 Hari',
          paymentStatus: isTempoPod ? 'Tempo / Hutang' : 'Lunas',
          cashReceived: isTempoPod ? 0 : podData.cashAmount || orderTotal,
          changeAmount: 0,
          time: nowTimeStr,
          timestamp: Date.now(),
          deliveryType: 'armada',
          cartItems: (targetOrder.orderItems || []).map((oi) => ({
            id: oi.productId || `PROD-${Date.now()}`,
            productId: oi.productId || `PROD-${Date.now()}`,
            name: oi.productName,
            category: 'Food & Beverages',
            unit: oi.unit || 'Tabung',
            unitPrice: oi.price,
            qty: oi.qty,
            subtotal: oi.subtotal,
          })),
          notes: `e-POD Kanvaser Sukses - ${podData.recipientName || targetOrder.customerName}`,
        };
        updatedInvoices = [newTx, ...state.invoices];

        if (isTempoPod) {
          const alreadyHasAr = state.piutang.some((r) => r.orderId === targetOrder.id);
          if (!alreadyHasAr) {
            const newAr: ReceivableItem = {
              id: `AR-EPOD-${Date.now().toString().slice(-4)}`,
              orderId: targetOrder.id,
              invoiceId: trxId,
              customerName: targetOrder.customerName,
              address: targetOrder.deliveryAddress || targetOrder.residentialDetail || targetOrder.customerName,
              phone: targetOrder.phone || '081200000000',
              amount: orderTotal,
              dueDate: new Date(Date.now() + 7 * 86400000).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              transactionDate: new Date().toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
              status: 'BELUM LUNAS',
              gallonsLoaned: Math.max(0, gallonsDelivered - (podData.emptyGallonsReturned || 0)),
            };
            updatedPiutang = [newAr, ...state.piutang];

            const matchedCust = findMatchingCustomer(state.customers, {
              customerName: targetOrder.customerName,
              phone: targetOrder.phone,
            });
            if (matchedCust) {
              updatedCustomers = state.customers.map((c) =>
                c.id === matchedCust.id
                  ? {
                      ...c,
                      currentReceivable: (c.currentReceivable || 0) + orderTotal,
                      emptyGallonDebt: (c.emptyGallonDebt || 0) + (newAr.gallonsLoaned || 0),
                    }
                  : c
              );
            }
          }
        }
      }

      return {
        ...state,
        products: nextProducts,
        inventoryMovements: nextMovements,
        deliveryNotes: updatedNotes,
        armada: updatedArmada,
        employees: updatedEmployees,
        invoices: updatedInvoices,
        piutang: updatedPiutang,
        customers: updatedCustomers,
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

      const unitsDelivered = getOrderTotalUnits(targetOrder) || targetOrder.totalGalon || 1;
      let driverCredited = false;
      const updatedEmployees = state.employees.map((emp) => {
        if (driverCredited) return emp;
        const isDriver = matchEmployeeDriverForOrder(emp, {
          assignedDriverId: targetOrder.assignedDriverId,
          driverName: targetOrder.driver,
          vehiclePlate: targetOrder.vehiclePlate,
        });
        if (isDriver) {
          driverCredited = true;
          const earnedCommission = computeDriverTripCommission(
            emp,
            unitsDelivered,
            state.commissionConfig
          );
          return {
            ...emp,
            deliveredGallons: (emp.deliveredGallons || 0) + unitsDelivered,
            totalGallonsDeliveredToday:
              (emp.totalGallonsDeliveredToday || 0) + unitsDelivered,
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
        orderId: data.loadedOrderId || data.newOrder?.id,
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

      // Check loadedOrder first so we NEVER double-deduct physical stock or gallon stock if already deducted at Gudang dispatch
      const loadedOrder = data.loadedOrderId
        ? state.deliveryNotes.find((o) => o.id === data.loadedOrderId)
        : undefined;
      const alreadyDeductedAtGudang = Boolean(loadedOrder?.stockDeductedOnDispatch);

      const updatedGallons = state.gallonCirculation;

      // Deduct physical product stock real-time ONLY if not already deducted at Gudang dispatch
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

      const updatedProducts = alreadyDeductedAtGudang
        ? state.products
        : state.products.map((prod) => {
            const matchingCartItems = data.cart.filter((c) =>
              matchesProductRef(prod, { productId: c.productId, name: c.name, barcode: c.id })
            );
            const qtySold = matchingCartItems.reduce((sum, item) => sum + (item.qty || 1), 0);

            let allocatedInOrder = 0;
            if (shouldReleaseAllocation && loadedOrder) {
              if (loadedOrder.orderItems && loadedOrder.orderItems.length > 0) {
                allocatedInOrder = loadedOrder.orderItems
                  .filter((oi) =>
                    matchesProductRef(prod, { productId: oi.productId, name: oi.productName })
                  )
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
          const alreadyInTransit =
            o.deliveryStatus === 'Dalam Pengiriman' || o.deliveryStatus === 'DIANTAR';
          const nextDeliveryStatus =
            alreadyDelivered || alreadyInTransit
              ? o.deliveryStatus
              : data.deliveryType === 'armada'
              ? ('Diproses' as const)
              : ('SELESAI' as const);
          return {
            ...o,
            paymentStatus: isTempo ? ('Tempo / Hutang' as const) : ('Lunas' as const),
            paymentMethod: data.paymentMethod,
            deliveryStatus: nextDeliveryStatus,
            status: nextDeliveryStatus,
            allocatedQtyApplied: false,
            stockDeductedOnDispatch: true,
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
            {
              ...data.newOrder,
              isKasirSettled: true,
              stockDeductedOnDispatch: true,
              settledInvoiceId: data.trxId,
            },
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

        const receivableToAdd: ReceivableItem = data.newReceivable
          ? { ...data.newReceivable, invoiceId: data.newReceivable.invoiceId || data.trxId }
          : {
              id: `PIU-${data.trxId.replace(/[^a-zA-Z0-9]/g, '')}`,
              orderId: data.loadedOrderId || data.newOrder?.id || data.trxId,
              invoiceId: data.trxId,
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
        journalEntries: (() => {
          let nextJournals = state.journalEntries;
          const totalAmt = Math.round(Number(data.grandTotal) || 0);
          if (totalAmt > 0) {
            const ppnAmt = Math.max(0, Math.round(Number(data.ppnAmount) || 0));
            const netSalesAmt = Math.max(0, totalAmt - ppnAmt);
            const isBankMethod = /transfer|qris|giro|edc/i.test(data.paymentMethod || '');
            const debitCode = isTempo ? '1201' : /qris/i.test(data.paymentMethod || '') ? '1103' : isBankMethod ? '1102' : '1101';
            const saleLines = [
              {
                accountCode: debitCode,
                accountName: resolveAccountName(debitCode, state.coaAccounts),
                debit: totalAmt,
                credit: 0,
              },
              {
                accountCode: '4101',
                accountName: resolveAccountName('4101', state.coaAccounts),
                debit: 0,
                credit: ppnAmt > 0 && netSalesAmt > 0 ? netSalesAmt : totalAmt,
              },
            ];
            if (ppnAmt > 0 && netSalesAmt > 0) {
              saleLines.push({
                accountCode: '2201',
                accountName: resolveAccountName('2201', state.coaAccounts),
                debit: 0,
                credit: ppnAmt,
              });
            }
            const saleEntry = createJournalVoucher({
              id: `AUTO-SALE-${data.trxId}`,
              voucherNumber: `JV-INV-${data.trxId}`,
              date: getTodayIsoDate(),
              source: 'SALES_ORDER',
              reference: data.trxId,
              description: `Penjualan ${isTempo ? 'Tempo' : data.paymentMethod} - ${data.customerName}`,
              isAuto: true,
              lines: saleLines,
            });
            nextJournals = prependJournalIdempotent(nextJournals, saleEntry);

            // Auto-journal HPP & Persediaan jika modal SKU tersedia
            const hppTotal = Math.round(
              data.cart.reduce((sum, ci) => {
                const matchedProd = state.products.find(
                  (p) => p.id === ci.productId || p.name.toLowerCase() === (ci.name || '').toLowerCase()
                );
                const cost = Number(matchedProd?.hpp ?? 0);
                return sum + Math.max(0, ci.qty) * Math.max(0, cost);
              }, 0)
            );
            if (hppTotal > 0) {
              const hppEntry = createJournalVoucher({
                id: `AUTO-HPP-${data.trxId}`,
                voucherNumber: `JV-HPP-${data.trxId}`,
                date: getTodayIsoDate(),
                source: 'SALES_ORDER',
                reference: data.trxId,
                description: `HPP & Pengurangan Persediaan - ${data.customerName}`,
                isAuto: true,
                lines: [
                  {
                    accountCode: '5101',
                    accountName: resolveAccountName('5101', state.coaAccounts),
                    debit: hppTotal,
                    credit: 0,
                  },
                  {
                    accountCode: '1301',
                    accountName: resolveAccountName('1301', state.coaAccounts),
                    debit: 0,
                    credit: hppTotal,
                  },
                ],
              });
              nextJournals = prependJournalIdempotent(nextJournals, hppEntry);
            }
          }
          return nextJournals;
        })(),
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
      const remainingAfter = Math.max(0, target.amount - amountPaid);
      const isNowLunas = remainingAfter === 0;

      const updatedPiutang = state.piutang.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          amount: remainingAfter,
          paidAmount: (r.paidAmount || 0) + effectivePaid,
          status: (isNowLunas ? 'LUNAS' : r.status) as ReceivableItem['status'],
        };
      });

      // Synchronize matching Tempo invoice & order to Lunas when fully paid
      let invoiceMatched = false;
      const updatedInvoices = isNowLunas
        ? state.invoices.map((inv) => {
            if (invoiceMatched) return inv;
            const isMatch =
              (target.invoiceId && inv.id === target.invoiceId) ||
              (target.orderId && inv.orderId === target.orderId) ||
              (inv.paymentStatus === 'Tempo / Hutang' &&
                inv.customerName.trim().toLowerCase() === target.customerName.trim().toLowerCase() &&
                inv.totalAmount === target.amount + (target.paidAmount || 0));
            if (isMatch) {
              invoiceMatched = true;
              return {
                ...inv,
                paymentStatus: 'Lunas' as const,
                paymentMethod: 'Pelunasan Tempo',
                cashReceived: inv.totalAmount,
              };
            }
            return inv;
          })
        : state.invoices;

      const updatedNotes =
        isNowLunas && target.orderId
          ? state.deliveryNotes.map((ord) =>
              ord.id === target.orderId
                ? { ...ord, paymentStatus: 'Lunas' as const }
                : ord
            )
          : state.deliveryNotes;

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
        invoices: updatedInvoices,
        deliveryNotes: updatedNotes,
        customers: updatedCustomers,
        dailyReconciliationAddedCash: state.dailyReconciliationAddedCash + effectivePaid,
        journalEntries: (() => {
          const amt = Math.round(effectivePaid);
          if (amt <= 0) return state.journalEntries;
          const isBank = /transfer|bank/i.test(action.payload.note || '');
          const isQris = /qris/i.test(action.payload.note || '');
          const debitCode = isQris ? '1103' : isBank ? '1102' : '1101';
          const entry = createJournalVoucher({
            id: `AUTO-AR-${id}-${amt}-${Date.now()}`,
            voucherNumber: `JV-AR-${id}`,
            date: getTodayIsoDate(),
            source: 'AR_PAYMENT',
            reference: target?.invoiceId || target?.orderId || id,
            description: `Pelunasan Piutang AR - ${target?.customerName || 'Pelanggan'}`,
            isAuto: true,
            lines: [
              {
                accountCode: debitCode,
                accountName: resolveAccountName(debitCode, state.coaAccounts),
                debit: amt,
                credit: 0,
              },
              {
                accountCode: '1201',
                accountName: resolveAccountName('1201', state.coaAccounts),
                debit: 0,
                credit: amt,
              },
            ],
          });
          return prependJournalIdempotent(state.journalEntries, entry);
        })(),
      };
    }

    case 'COLLECT_TEMPO_FROM_DRIVER': {
      const { receivableId, amount } = action.payload;
      const target = state.piutang.find((r) => r.id === receivableId);
      const effectivePaid = target ? Math.min(target.amount, Math.max(0, amount)) : Math.max(0, amount);
      const remainingAfter = target ? Math.max(0, target.amount - amount) : 0;
      const isNowLunas = Boolean(target && remainingAfter === 0);

      const updatedPiutang = state.piutang.map((r) => {
        if (r.id !== receivableId) return r;
        return {
          ...r,
          amount: remainingAfter,
          paidAmount: (r.paidAmount || 0) + effectivePaid,
          status: isNowLunas ? ('LUNAS' as const) : r.status,
        };
      });

      let invoiceMatched = false;
      const updatedInvoices =
        isNowLunas && target
          ? state.invoices.map((inv) => {
              if (invoiceMatched) return inv;
              const isMatch =
                (target.invoiceId && inv.id === target.invoiceId) ||
                (target.orderId && inv.orderId === target.orderId) ||
                (inv.paymentStatus === 'Tempo / Hutang' &&
                  inv.customerName.trim().toLowerCase() === target.customerName.trim().toLowerCase());
              if (isMatch) {
                invoiceMatched = true;
                return {
                  ...inv,
                  paymentStatus: 'Lunas' as const,
                  paymentMethod: 'Pelunasan Tempo (Driver)',
                  cashReceived: inv.totalAmount,
                };
              }
              return inv;
            })
          : state.invoices;

      const updatedNotes =
        isNowLunas && target?.orderId
          ? state.deliveryNotes.map((ord) =>
              ord.id === target.orderId
                ? { ...ord, paymentStatus: 'Lunas' as const }
                : ord
            )
          : state.deliveryNotes;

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
        invoices: updatedInvoices,
        deliveryNotes: updatedNotes,
        customers: updatedCustomers,
        dailyReconciliationAddedCash: state.dailyReconciliationAddedCash + effectivePaid,
        journalEntries: (() => {
          const amt = Math.round(effectivePaid);
          if (amt <= 0) return state.journalEntries;
          const entry = createJournalVoucher({
            id: `AUTO-ARDRV-${receivableId}-${amt}-${Date.now()}`,
            voucherNumber: `JV-AR-${receivableId}`,
            date: getTodayIsoDate(),
            source: 'AR_PAYMENT',
            reference: target?.invoiceId || target?.orderId || receivableId,
            description: `Setoran Piutang Tempo via Supir (${action.payload.driverName}) - ${target?.customerName || 'Pelanggan'}`,
            isAuto: true,
            lines: [
              {
                accountCode: '1101',
                accountName: resolveAccountName('1101', state.coaAccounts),
                debit: amt,
                credit: 0,
              },
              {
                accountCode: '1201',
                accountName: resolveAccountName('1201', state.coaAccounts),
                debit: 0,
                credit: amt,
              },
            ],
          });
          return prependJournalIdempotent(state.journalEntries, entry);
        })(),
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
            currentLoad: updated.currentLoadKoli ?? updated.currentLoadGallons ?? 0,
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
        if (matchArmadaForOrder(arm, { vehicleId, driverName })) {
          const prevLoad = arm.currentLoadKoli ?? arm.currentLoad ?? 0;
          const newLoad = Math.max(0, prevLoad - totalGalon);
          return {
            ...arm,
            currentLoad: newLoad,
            currentLoadKoli: newLoad,
            status: newLoad === 0 ? ('Siap Muat' as const) : arm.status,
          };
        }
        return arm;
      });

      let driverCredited = false;
      const updatedEmployees = state.employees.map((emp) => {
        if (driverCredited) return emp;
        const matchDriver = matchEmployeeDriverForOrder(emp, {
          assignedDriverId: driverId,
          driverName,
        });
        if (matchDriver) {
          driverCredited = true;
          const earnedCommission = computeDriverTripCommission(
            emp,
            totalGalon + totalBottles + totalCups,
            state.commissionConfig
          );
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

    case 'SET_PETTY_CASH_LIST': {
      let nextJournals = state.journalEntries;
      action.payload.forEach((pc) => {
        if (pc.status === 'DISETUJUI' && Number(pc.amount) > 0) {
          const expCode = mapPettyCashCategoryToExpenseAccount(pc.category);
          const amt = Math.round(Number(pc.amount));
          const entry = createJournalVoucher({
            id: `AUTO-PC-${pc.id}`,
            voucherNumber: `JV-PC-${pc.id}`,
            date: getTodayIsoDate(),
            source: 'PETTY_CASH',
            reference: pc.id,
            description: `Kas Kecil (${pc.category}): ${pc.description || '-'}`,
            isAuto: true,
            lines: [
              {
                accountCode: expCode,
                accountName: resolveAccountName(expCode, state.coaAccounts),
                debit: amt,
                credit: 0,
              },
              {
                accountCode: '1101',
                accountName: resolveAccountName('1101', state.coaAccounts),
                debit: 0,
                credit: amt,
              },
            ],
          });
          nextJournals = prependJournalIdempotent(nextJournals, entry);
        }
      });
      return { ...state, pettyCashList: action.payload, journalEntries: nextJournals };
    }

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

    case 'SET_DISPATCH_ASSIGNMENTS':
      return { ...state, dispatchAssignments: action.payload };

    case 'SET_INVENTORY_MOVEMENTS':
      return { ...state, inventoryMovements: action.payload };

    case 'ADJUST_DO_SHORT_SHIP': {
      const {
        orderId,
        deliveredItems,
        updatedTotalAmount,
        lockedPromoCodes,
        lockedPromoDiscountRp,
        lockedPromoBonusRp,
        lockedPrincipalClaimRp,
        promoRecalculationNote,
        updatedFefoAllocations,
        shortShippedNote,
        actor = 'Kepala Gudang',
      } = action.payload;

      const targetOrder = state.deliveryNotes.find((o) => o.id === orderId);
      if (!targetOrder || targetOrder.isKasirSettled) return state;

      const adjTs = Date.now();
      const adjDateStr = formatMovementDateStr(adjTs);
      const adjMovements: InventoryMovementItem[] = [];

      const totalOrderedUnits = deliveredItems.reduce((s, i) => s + Math.max(0, i.orderedQty), 0);
      const totalDeliveredUnits = deliveredItems.reduce((s, i) => s + Math.max(0, i.deliveredQty), 0);
      const totalShortUnits = Math.max(0, totalOrderedUnits - totalDeliveredUnits);

      const updatedProducts = state.products.map((prod) => {
        const line = deliveredItems.find((d) =>
          matchesProductRef(prod, { productId: d.productId, name: d.productName })
        );
        if (!line) return prod;
        const shortQty = Math.max(0, line.orderedQty - line.deliveredQty);
        if (shortQty <= 0) return prod;

        const prevPhys = prod.stock;
        const prevWh = prod.stock_warehouse ?? prevPhys;
        const prevAlloc = prod.allocatedStock ?? 0;

        if (targetOrder.stockDeductedOnDispatch) {
          // Physical stock was already deducted when SJ dispatched: return shortQty back to Active WH
          const newPhys = prevPhys + shortQty;
          const newWh = prevWh + shortQty;
          const newAvail = Math.max(0, newPhys - prevAlloc);

          adjMovements.push({
            id: `MOV-SHRT-${adjTs}-${prod.id}`,
            timestamp: adjTs,
            dateStr: adjDateStr,
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku_code || prod.sku || prod.id,
            unit: prod.mainUnit || prod.packaging || prod.unit,
            type: 'ADJUSTMENT',
            referenceId: targetOrder.doNumber || `SJ-${targetOrder.id.replace('ORD-', '')}`,
            customerOrSupplier: targetOrder.customerName,
            qtyChange: shortQty,
            allocatedChange: 0,
            previousPhysical: prevPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor,
            note: `Selisih Bongkar DO (+${shortQty} retur ke Gudang Aktif) • ${promoRecalculationNote}`,
          });

          return {
            ...prod,
            stock: newPhys,
            stock_warehouse: newWh,
            availableStock: newAvail,
          };
        } else if (targetOrder.allocatedQtyApplied) {
          // Order not dispatched yet, only allocatedStock was locked: release unused shortQty allocation
          const releaseAlloc = Math.min(prevAlloc, shortQty);
          const newAlloc = Math.max(0, prevAlloc - releaseAlloc);
          const newAvail = Math.max(0, prevPhys - newAlloc);

          if (releaseAlloc > 0) {
            adjMovements.push({
              id: `MOV-SHRT-REL-${adjTs}-${prod.id}`,
              timestamp: adjTs,
              dateStr: adjDateStr,
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku_code || prod.sku || prod.id,
              unit: prod.mainUnit || prod.packaging || prod.unit,
              type: 'RELEASE_ALLOCATE',
              referenceId: targetOrder.id,
              customerOrSupplier: targetOrder.customerName,
              qtyChange: 0,
              allocatedChange: -releaseAlloc,
              previousPhysical: prevPhys,
              newPhysical: prevPhys,
              previousAllocated: prevAlloc,
              newAllocated: newAlloc,
              availableAfter: newAvail,
              actor,
              note: `Selisih Bongkar Pre-Dispatch (Lepas Alokasi -${releaseAlloc}) • ${promoRecalculationNote}`,
            });
          }

          return {
            ...prod,
            allocatedStock: newAlloc,
            availableStock: newAvail,
          };
        }
        return prod;
      });

      const updatedArmada =
        targetOrder.armadaLoadApplied && totalShortUnits > 0
          ? state.armada.map((arm) => {
              const isMatchArm = matchArmadaForOrder(arm, {
                vehicleId: targetOrder.vehicleId,
                vehiclePlate: targetOrder.vehiclePlate,
                driverName: targetOrder.driver,
              });
              if (!isMatchArm) return arm;
              const prevLoad = arm.currentLoadKoli ?? arm.currentLoad ?? 0;
              const nextLoad = Math.max(0, prevLoad - totalShortUnits);
              return {
                ...arm,
                currentLoad: nextLoad,
                currentLoadKoli: nextLoad,
              };
            })
          : state.armada;

      const updatedDeliveryNotes = state.deliveryNotes.map((ord) => {
        if (ord.id !== orderId) return ord;
        const nextOrderItems = deliveredItems
          .filter((i) => i.deliveredQty > 0)
          .map((i) => ({
            productId: i.productId,
            productName: i.productName,
            qty: i.deliveredQty,
            unit: i.unit,
            price: i.price,
            subtotal: i.deliveredQty * i.price,
          }));
        const nextItemsSummary =
          nextOrderItems.length > 0
            ? nextOrderItems.map((i) => `${i.qty}x ${i.productName}`).join(', ')
            : '0 Unit (Retur Penuh)';

        return {
          ...ord,
          originalOrderItems: ord.originalOrderItems || ord.orderItems,
          orderItems: nextOrderItems,
          items: nextItemsSummary,
          totalGalon: totalDeliveredUnits,
          totalKoli: totalDeliveredUnits,
          totalAmount: updatedTotalAmount,
          lockedPromoCodes,
          lockedPromoDiscountRp,
          lockedPromoBonusRp,
          lockedPrincipalClaimRp,
          promoRecalculationNote,
          fefoBatchAllocations: updatedFefoAllocations ?? ord.fefoBatchAllocations,
          isShortShipped: true,
          shortShippedNote,
        };
      });

      return {
        ...state,
        products: updatedProducts,
        armada: updatedArmada,
        deliveryNotes: updatedDeliveryNotes,
        inventoryMovements: [...adjMovements, ...state.inventoryMovements],
      };
    }

    case 'QUARANTINE_STOCK_MUTATION': {
      const { mode, productId, qty, batchNumber, reason, actor = 'Kepala Gudang' } = action.payload;
      if (qty <= 0) return state;

      const qTs = Date.now();
      const qDateStr = formatMovementDateStr(qTs);
      const qMovements: InventoryMovementItem[] = [];

      const updatedProducts = state.products.map((prod) => {
        if (prod.id !== productId) return prod;
        const prevPhys = prod.stock;
        const prevWh = prod.stock_warehouse ?? prevPhys;
        const prevAlloc = prod.allocatedStock ?? 0;
        const prevQuar = prod.quarantineStock ?? 0;

        if (mode === 'MOVE_TO_QUARANTINE') {
          const moveQty = Math.min(prevPhys, qty);
          const newPhys = Math.max(0, prevPhys - moveQty);
          const newWh = Math.max(0, prevWh - moveQty);
          const newAvail = Math.max(0, newPhys - prevAlloc);
          const newQuar = prevQuar + moveQty;

          qMovements.push({
            id: `MOV-QIN-${qTs}-${prod.id}`,
            timestamp: qTs,
            dateStr: qDateStr,
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku_code || prod.sku || prod.id,
            unit: prod.mainUnit || prod.packaging || prod.unit,
            type: 'ADJUSTMENT',
            referenceId: `QUAR-${batchNumber}`,
            customerOrSupplier: 'QUARANTINE_WH (Gudang Karantina)',
            qtyChange: -moveQty,
            allocatedChange: 0,
            previousPhysical: prevPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor,
            note: `Pindah ke QUARANTINE_WH (-${moveQty} dari Active WH) • Batch ${batchNumber} • ${reason || 'Isolasi QC'}`,
          });

          return {
            ...prod,
            stock: newPhys,
            stock_warehouse: newWh,
            availableStock: newAvail,
            quarantineStock: newQuar,
          };
        }

        if (mode === 'RELEASE_FROM_QUARANTINE') {
          const newPhys = prevPhys + qty;
          const newWh = prevWh + qty;
          const newAvail = Math.max(0, newPhys - prevAlloc);
          const newQuar = Math.max(0, prevQuar - qty);

          qMovements.push({
            id: `MOV-QREL-${qTs}-${prod.id}`,
            timestamp: qTs,
            dateStr: qDateStr,
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku_code || prod.sku || prod.id,
            unit: prod.mainUnit || prod.packaging || prod.unit,
            type: 'ADJUSTMENT',
            referenceId: `REL-${batchNumber}`,
            customerOrSupplier: 'ACTIVE_WH (Lolos QC Karantina)',
            qtyChange: qty,
            allocatedChange: 0,
            previousPhysical: prevPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor,
            note: `Lolos QC dari QUARANTINE_WH (+${qty} kembali ke Active WH) • Batch ${batchNumber}`,
          });

          return {
            ...prod,
            stock: newPhys,
            stock_warehouse: newWh,
            availableStock: newAvail,
            quarantineStock: newQuar,
          };
        }

        // DISPOSE_QUARANTINE: physical active stock already excluded, only update quarantine counter & audit
        const newQuar = Math.max(0, prevQuar - qty);
        qMovements.push({
          id: `MOV-QDSP-${qTs}-${prod.id}`,
          timestamp: qTs,
          dateStr: qDateStr,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku_code || prod.sku || prod.id,
          unit: prod.mainUnit || prod.packaging || prod.unit,
          type: 'ADJUSTMENT',
          referenceId: `AFKIR-${batchNumber}`,
          customerOrSupplier: 'Pemusnahan / Afkir Karantina',
          qtyChange: 0,
          allocatedChange: 0,
          previousPhysical: prevPhys,
          newPhysical: prevPhys,
          previousAllocated: prevAlloc,
          newAllocated: prevAlloc,
          availableAfter: Math.max(0, prevPhys - prevAlloc),
          actor,
          note: `Afkir / Musnahkan ${qty} unit dari QUARANTINE_WH • Batch ${batchNumber} (Stok aktif tetap aman)`,
        });

        return {
          ...prod,
          quarantineStock: newQuar,
        };
      });

      return {
        ...state,
        products: updatedProducts,
        inventoryMovements: [...qMovements, ...state.inventoryMovements],
      };
    }

    case 'RECORD_SALES_RETURN_QUARANTINE': {
      const {
        returnId,
        invoiceId,
        customerName,
        productId,
        qty,
        batchNumber,
        reason,
        actor = 'AR & Penagihan',
      } = action.payload;
      if (qty <= 0) return state;

      const ts = Date.now();
      const dateStr = formatMovementDateStr(ts);
      const movements: InventoryMovementItem[] = [];

      const updatedProducts = state.products.map((prod) => {
        if (prod.id !== productId) return prod;
        const prevPhys = prod.stock;
        const prevAlloc = prod.allocatedStock ?? 0;
        const prevQuar = prod.quarantineStock ?? 0;
        const newQuar = prevQuar + qty;

        movements.push({
          id: `MOV-SRET-${ts}-${prod.id}`,
          timestamp: ts,
          dateStr,
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku_code || prod.sku || prod.id,
          unit: prod.mainUnit || prod.packaging || prod.unit,
          type: 'ADJUSTMENT',
          referenceId: returnId,
          customerOrSupplier: `${customerName} → QUARANTINE_WH`,
          qtyChange: 0,
          allocatedChange: 0,
          previousPhysical: prevPhys,
          newPhysical: prevPhys,
          previousAllocated: prevAlloc,
          newAllocated: prevAlloc,
          availableAfter: Math.max(0, prevPhys - prevAlloc),
          actor,
          note: `Retur Penjualan Faktur ${invoiceId} (+${qty} masuk QUARANTINE_WH untuk QC) • Batch ${batchNumber} • ${reason}`,
        });

        return {
          ...prod,
          quarantineStock: newQuar,
        };
      });

      // Invoice state.invoices MUST remain strictly immutable
      return {
        ...state,
        products: updatedProducts,
        inventoryMovements: [...movements, ...state.inventoryMovements],
      };
    }

    case 'INSPECT_RETURN_AND_APPLY_CN': {
      const {
        returnId,
        cnNumber,
        invoiceId,
        customerName,
        productId,
        goodQty,
        badQty,
        batchNumber,
        matchedReceivableId,
        appliedArAmount,
        actor = 'Kepala Gudang (QC)',
      } = action.payload;

      const ts = Date.now();
      const dateStr = formatMovementDateStr(ts);
      const movements: InventoryMovementItem[] = [];
      const totalProcessed = Math.max(0, goodQty) + Math.max(0, badQty);

      const updatedProducts = state.products.map((prod) => {
        if (prod.id !== productId) return prod;
        const prevPhys = prod.stock;
        const prevWh = prod.stock_warehouse ?? prevPhys;
        const prevAlloc = prod.allocatedStock ?? 0;
        const prevQuar = prod.quarantineStock ?? 0;
        const safeGood = Math.max(0, goodQty);
        const safeBad = Math.max(0, badQty);

        const newPhys = prevPhys + safeGood;
        const newWh = prevWh + safeGood;
        const newAvail = Math.max(0, newPhys - prevAlloc);
        const newQuar = Math.max(0, prevQuar - totalProcessed);

        if (safeGood > 0) {
          movements.push({
            id: `MOV-QCGOOD-${ts}-${prod.id}`,
            timestamp: ts,
            dateStr,
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku_code || prod.sku || prod.id,
            unit: prod.mainUnit || prod.packaging || prod.unit,
            type: 'INBOUND_BONGKAR',
            referenceId: cnNumber,
            customerOrSupplier: `QC Lolos Good Stock (${returnId} / ${invoiceId})`,
            qtyChange: safeGood,
            allocatedChange: 0,
            previousPhysical: prevPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor,
            note: `Inspeksi QC ${returnId}: ${safeGood} Good Stock kembali ke ACTIVE_WH (Batch ${batchNumber}) • Terbit ${cnNumber}`,
          });
        }

        if (safeBad > 0) {
          movements.push({
            id: `MOV-QCBAD-${ts + 1}-${prod.id}`,
            timestamp: ts + 1,
            dateStr,
            productId: prod.id,
            productName: prod.name,
            sku: prod.sku_code || prod.sku || prod.id,
            unit: prod.mainUnit || prod.packaging || prod.unit,
            type: 'ADJUSTMENT',
            referenceId: cnNumber,
            customerOrSupplier: `QC Bad Stock / Afkir (${returnId} / ${invoiceId})`,
            qtyChange: 0,
            allocatedChange: 0,
            previousPhysical: newPhys,
            newPhysical: newPhys,
            previousAllocated: prevAlloc,
            newAllocated: prevAlloc,
            availableAfter: newAvail,
            actor,
            note: `Inspeksi QC ${returnId}: ${safeBad} Bad Stock diafkir/musnahkan dari QUARANTINE_WH (Stok Aktif aman) • Terbit ${cnNumber}`,
          });
        }

        return {
          ...prod,
          stock: newPhys,
          stock_warehouse: newWh,
          availableStock: newAvail,
          quarantineStock: newQuar,
        };
      });

      const effectiveArCut = Math.max(0, appliedArAmount || 0);
      const updatedPiutang =
        effectiveArCut > 0
          ? state.piutang.map((r) => {
              const isMatch =
                (matchedReceivableId && r.id === matchedReceivableId) ||
                (!matchedReceivableId &&
                  r.status !== 'LUNAS' &&
                  r.amount > 0 &&
                  (r.invoiceId === invoiceId ||
                    r.customerName.trim().toLowerCase() === customerName.trim().toLowerCase()));
              if (!isMatch) return r;
              const remainingAfter = Math.max(0, r.amount - effectiveArCut);
              const existingCnNums = r.creditNoteNumbers || [];
              return {
                ...r,
                amount: remainingAfter,
                creditNoteOffset: (r.creditNoteOffset || 0) + effectiveArCut,
                creditNoteNumbers: existingCnNums.includes(cnNumber)
                  ? existingCnNums
                  : [...existingCnNums, cnNumber],
                status: (remainingAfter === 0 ? 'LUNAS' : r.status) as ReceivableItem['status'],
              };
            })
          : state.piutang;

      const matchedCust = findMatchingCustomer(state.customers, {
        customerName,
      });

      const updatedCustomers =
        matchedCust && effectiveArCut > 0
          ? state.customers.map((c) =>
              c.id === matchedCust.id
                ? {
                    ...c,
                    currentReceivable: Math.max(0, (c.currentReceivable || 0) - effectiveArCut),
                  }
                : c
            )
          : state.customers;

      // Critical Immutability Rule: state.invoices is NEVER altered or deleted on Credit Note issuance!
      const cnAmount = Math.round(Math.max(0, effectiveArCut));
      const cnEntry =
        cnAmount > 0
          ? createJournalVoucher({
              id: `AUTO-CN-${cnNumber || returnId}`,
              voucherNumber: `JV-CN-${cnNumber || returnId}`,
              date: getTodayIsoDate(),
              source: 'CREDIT_NOTE',
              reference: cnNumber || returnId,
              description: `Retur / Credit Note ${cnNumber || returnId} atas Faktur ${invoiceId} - ${customerName}`,
              isAuto: true,
              lines: [
                {
                  accountCode: '4201',
                  accountName: resolveAccountName('4201', state.coaAccounts),
                  debit: cnAmount,
                  credit: 0,
                },
                {
                  accountCode: '1201',
                  accountName: resolveAccountName('1201', state.coaAccounts),
                  debit: 0,
                  credit: cnAmount,
                },
              ],
            })
          : null;

      return {
        ...state,
        products: updatedProducts,
        inventoryMovements: [...movements, ...state.inventoryMovements],
        piutang: updatedPiutang,
        customers: updatedCustomers,
        journalEntries: prependJournalIdempotent(state.journalEntries, cnEntry),
      };
    }

    case 'APPLY_MULTI_INVOICE_SETTLEMENT': {
      const {
        collectionNumber,
        customerName,
        paymentMethod,
        isPending,
        referenceId,
        allocations,
        totalAmount,
        actor = 'AR & Penagihan',
      } = action.payload;

      const allocMap = new Map<string, number>();
      allocations.forEach((a) => {
        if (a.amountApplied > 0) {
          allocMap.set(a.receivableId, (allocMap.get(a.receivableId) || 0) + Math.round(a.amountApplied));
        }
      });

      const settledInvoiceIds = new Set<string>();
      const settledOrderIds = new Set<string>();
      const nowLabel = new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      const updatedPiutang = state.piutang.map((r) => {
        const applied = allocMap.get(r.id) || 0;
        if (applied <= 0) return r;

        const effectiveApplied = Math.min(r.amount, applied);
        const remainingAfter = Math.max(0, r.amount - effectiveApplied);

        if (isPending) {
          return {
            ...r,
            amount: remainingAfter,
            pendingSettlementAmount: (r.pendingSettlementAmount || 0) + effectiveApplied,
            settlementPendingMethod: (paymentMethod === 'BILYET_GIRO' ? 'BILYET_GIRO' : 'QRIS') as
              | 'BILYET_GIRO'
              | 'QRIS',
            pendingSettlementRef: referenceId,
            lastPaymentMethod: paymentMethod,
          };
        }

        const isNowLunas = remainingAfter === 0 && (r.pendingSettlementAmount || 0) === 0;
        if (isNowLunas) {
          if (r.invoiceId) settledInvoiceIds.add(r.invoiceId);
          if (r.orderId) settledOrderIds.add(r.orderId);
        }

        return {
          ...r,
          amount: remainingAfter,
          paidAmount: (r.paidAmount || 0) + effectiveApplied,
          paidAt: isNowLunas ? nowLabel : r.paidAt,
          paymentMethod,
          lastPaymentMethod: paymentMethod,
          status: (isNowLunas ? 'LUNAS' : r.status) as ReceivableItem['status'],
        };
      });

      const updatedInvoices =
        !isPending && (settledInvoiceIds.size > 0 || settledOrderIds.size > 0)
          ? state.invoices.map((inv) => {
              if (settledInvoiceIds.has(inv.id) || (inv.orderId && settledOrderIds.has(inv.orderId))) {
                return {
                  ...inv,
                  paymentStatus: 'Lunas' as const,
                  paymentMethod: `AR ${paymentMethod} (${collectionNumber})`,
                  cashReceived: inv.totalAmount,
                };
              }
              return inv;
            })
          : state.invoices;

      const updatedNotes =
        !isPending && settledOrderIds.size > 0
          ? state.deliveryNotes.map((ord) =>
              settledOrderIds.has(ord.id) ? { ...ord, paymentStatus: 'Lunas' as const } : ord
            )
          : state.deliveryNotes;

      const matchedCust = findMatchingCustomer(state.customers, { customerName });
      const updatedCustomers =
        !isPending && matchedCust
          ? state.customers.map((c) =>
              c.id === matchedCust.id
                ? {
                    ...c,
                    currentReceivable: Math.max(0, (c.currentReceivable || 0) - totalAmount),
                  }
                : c
            )
          : state.customers;

      const logEntry: SystemLogItem = {
        id: `LOG-AR-${Date.now()}`,
        timestamp: new Date().toLocaleString('id-ID'),
        user: actor,
        role: 'AR_BILLING',
        action: isPending ? `AR_PENDING_${paymentMethod}` : `AR_SETTLED_${paymentMethod}`,
        category: 'Piutang',
        details: `${collectionNumber} • ${customerName} • ${paymentMethod} (${referenceId}) Rp ${totalAmount.toLocaleString('id-ID')} (${allocations.length} faktur)`,
        ipAddress: '127.0.0.1',
      };

      const settleAmt = Math.round(Number(totalAmount) || 0);
      const settleDebitCode =
        paymentMethod === 'BILYET_GIRO'
          ? '1202'
          : paymentMethod === 'QRIS'
          ? '1103'
          : paymentMethod === 'TRANSFER_BANK'
          ? '1102'
          : '1101';
      const arSettleEntry =
        settleAmt > 0
          ? createJournalVoucher({
              id: `AUTO-ARSET-${collectionNumber}-${referenceId}`,
              voucherNumber: `JV-AR-${collectionNumber}`,
              date: getTodayIsoDate(),
              source: 'AR_PAYMENT',
              reference: `${collectionNumber} (${referenceId})`,
              description: `Settlement AR ${paymentMethod}${isPending ? ' (Pending)' : ''} - ${customerName}`,
              isAuto: true,
              lines: [
                {
                  accountCode: settleDebitCode,
                  accountName: resolveAccountName(settleDebitCode, state.coaAccounts),
                  debit: settleAmt,
                  credit: 0,
                },
                {
                  accountCode: '1201',
                  accountName: resolveAccountName('1201', state.coaAccounts),
                  debit: 0,
                  credit: settleAmt,
                },
              ],
            })
          : null;

      return {
        ...state,
        piutang: updatedPiutang,
        invoices: updatedInvoices,
        deliveryNotes: updatedNotes,
        customers: updatedCustomers,
        dailyReconciliationAddedCash: isPending
          ? state.dailyReconciliationAddedCash
          : state.dailyReconciliationAddedCash + totalAmount,
        systemLogs: [logEntry, ...state.systemLogs],
        journalEntries: prependJournalIdempotent(state.journalEntries, arSettleEntry),
      };
    }

    case 'FINALIZE_PENDING_SETTLEMENT': {
      const {
        referenceId,
        customerName,
        paymentMethod,
        allocations,
        totalAmount,
        actor = 'AR & Penagihan',
      } = action.payload;

      const allocMap = new Map<string, number>();
      allocations.forEach((a) => {
        if (a.amountApplied > 0) {
          allocMap.set(a.receivableId, (allocMap.get(a.receivableId) || 0) + Math.round(a.amountApplied));
        }
      });

      const settledInvoiceIds = new Set<string>();
      const settledOrderIds = new Set<string>();
      const nowLabel = new Date().toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      const updatedPiutang = state.piutang.map((r) => {
        const applied = allocMap.get(r.id) || 0;
        if (applied <= 0) return r;

        const nextPending = Math.max(0, (r.pendingSettlementAmount || 0) - applied);
        const isNowLunas = r.amount === 0 && nextPending === 0;
        if (isNowLunas) {
          if (r.invoiceId) settledInvoiceIds.add(r.invoiceId);
          if (r.orderId) settledOrderIds.add(r.orderId);
        }

        return {
          ...r,
          pendingSettlementAmount: nextPending,
          settlementPendingMethod: nextPending > 0 ? r.settlementPendingMethod : undefined,
          pendingSettlementRef: nextPending > 0 ? r.pendingSettlementRef : undefined,
          paidAmount: (r.paidAmount || 0) + applied,
          paidAt: isNowLunas ? nowLabel : r.paidAt,
          paymentMethod: `${paymentMethod} (${referenceId})`,
          lastPaymentMethod: paymentMethod,
          status: (isNowLunas ? 'LUNAS' : r.status) as ReceivableItem['status'],
        };
      });

      const updatedInvoices =
        settledInvoiceIds.size > 0 || settledOrderIds.size > 0
          ? state.invoices.map((inv) => {
              if (settledInvoiceIds.has(inv.id) || (inv.orderId && settledOrderIds.has(inv.orderId))) {
                return {
                  ...inv,
                  paymentStatus: 'Lunas' as const,
                  paymentMethod: `${paymentMethod} (${referenceId})`,
                  cashReceived: inv.totalAmount,
                };
              }
              return inv;
            })
          : state.invoices;

      const updatedNotes =
        settledOrderIds.size > 0
          ? state.deliveryNotes.map((ord) =>
              settledOrderIds.has(ord.id) ? { ...ord, paymentStatus: 'Lunas' as const } : ord
            )
          : state.deliveryNotes;

      const matchedCust = findMatchingCustomer(state.customers, { customerName });
      const updatedCustomers = matchedCust
        ? state.customers.map((c) =>
            c.id === matchedCust.id
              ? {
                  ...c,
                  currentReceivable: Math.max(0, (c.currentReceivable || 0) - totalAmount),
                }
              : c
          )
        : state.customers;

      const logEntry: SystemLogItem = {
        id: `LOG-ARFIN-${Date.now()}`,
        timestamp: new Date().toLocaleString('id-ID'),
        user: actor,
        role: 'AR_BILLING',
        action: `${paymentMethod}_SETTLED`,
        category: 'Piutang',
        details: `${paymentMethod} ${referenceId} (${customerName}) CAIR/SETTLED Rp ${totalAmount.toLocaleString('id-ID')}`,
        ipAddress: '127.0.0.1',
      };

      const finAmt = Math.round(Number(totalAmount) || 0);
      const pendingCreditCode = paymentMethod === 'BILYET_GIRO' ? '1202' : '1103';
      const finEntry =
        finAmt > 0
          ? createJournalVoucher({
              id: `AUTO-ARFIN-${referenceId}`,
              voucherNumber: `JV-CLR-${referenceId}`,
              date: getTodayIsoDate(),
              source: 'AR_PAYMENT',
              reference: referenceId,
              description: `Pencairan / Kliring ${paymentMethod} ${referenceId} - ${customerName}`,
              isAuto: true,
              lines: [
                {
                  accountCode: '1102',
                  accountName: resolveAccountName('1102', state.coaAccounts),
                  debit: finAmt,
                  credit: 0,
                },
                {
                  accountCode: pendingCreditCode,
                  accountName: resolveAccountName(pendingCreditCode, state.coaAccounts),
                  debit: 0,
                  credit: finAmt,
                },
              ],
            })
          : null;

      return {
        ...state,
        piutang: updatedPiutang,
        invoices: updatedInvoices,
        deliveryNotes: updatedNotes,
        customers: updatedCustomers,
        dailyReconciliationAddedCash: state.dailyReconciliationAddedCash + totalAmount,
        systemLogs: [logEntry, ...state.systemLogs],
        journalEntries: prependJournalIdempotent(state.journalEntries, finEntry),
      };
    }

    case 'REACTIVATE_BOUNCED_OR_EXPIRED_SETTLEMENT': {
      const {
        referenceId,
        customerName,
        outcome,
        allocations,
        totalAmount,
        reason,
        actor = 'AR & Penagihan',
      } = action.payload;

      const allocMap = new Map<string, number>();
      allocations.forEach((a) => {
        if (a.amountApplied > 0) {
          allocMap.set(a.receivableId, (allocMap.get(a.receivableId) || 0) + Math.round(a.amountApplied));
        }
      });

      const reactivatedInvoiceIds = new Set<string>();
      const reactivatedOrderIds = new Set<string>();

      const updatedPiutang = state.piutang.map((r) => {
        const applied = allocMap.get(r.id) || 0;
        if (applied <= 0) return r;

        if (r.invoiceId) reactivatedInvoiceIds.add(r.invoiceId);
        if (r.orderId) reactivatedOrderIds.add(r.orderId);

        const nextPending = Math.max(0, (r.pendingSettlementAmount || 0) - applied);
        const restoredAmount = r.amount + applied;

        return {
          ...r,
          amount: restoredAmount,
          pendingSettlementAmount: nextPending,
          settlementPendingMethod: nextPending > 0 ? r.settlementPendingMethod : undefined,
          pendingSettlementRef: nextPending > 0 ? r.pendingSettlementRef : undefined,
          status: (outcome === 'BOUNCED' ? 'Lewat Tempo' : 'BELUM LUNAS') as ReceivableItem['status'],
        };
      });

      const updatedInvoices =
        reactivatedInvoiceIds.size > 0 || reactivatedOrderIds.size > 0
          ? state.invoices.map((inv) => {
              if (
                reactivatedInvoiceIds.has(inv.id) ||
                (inv.orderId && reactivatedOrderIds.has(inv.orderId))
              ) {
                return {
                  ...inv,
                  paymentStatus: 'Tempo / Hutang' as const,
                };
              }
              return inv;
            })
          : state.invoices;

      const updatedNotes =
        reactivatedOrderIds.size > 0
          ? state.deliveryNotes.map((ord) =>
              reactivatedOrderIds.has(ord.id) ? { ...ord, paymentStatus: 'Tempo / Hutang' as const } : ord
            )
          : state.deliveryNotes;

      const logEntry: SystemLogItem = {
        id: `LOG-ARREV-${Date.now()}`,
        timestamp: new Date().toLocaleString('id-ID'),
        user: actor,
        role: 'AR_BILLING',
        action: outcome === 'BOUNCED' ? 'GIRO_BOUNCED_INVOICE_REACTIVATED' : 'QRIS_EXPIRED_INVOICE_REACTIVATED',
        category: 'Piutang',
        details: `${referenceId} (${customerName}) ${outcome}: Rp ${totalAmount.toLocaleString('id-ID')} diaktifkan kembali ke faktur piutang.${reason ? ` Alasan: ${reason}` : ''}`,
        ipAddress: '127.0.0.1',
      };

      const revAmt = Math.round(Number(totalAmount) || 0);
      const revCreditCode = outcome === 'BOUNCED' ? '1202' : '1103';
      const revEntry =
        revAmt > 0
          ? createJournalVoucher({
              id: `AUTO-ARREV-${referenceId}-${outcome}`,
              voucherNumber: `JV-REV-${referenceId}`,
              date: getTodayIsoDate(),
              source: 'AR_PAYMENT',
              reference: referenceId,
              description: `Reversal ${outcome} ${referenceId} - ${customerName}`,
              isAuto: true,
              lines: [
                {
                  accountCode: '1201',
                  accountName: resolveAccountName('1201', state.coaAccounts),
                  debit: revAmt,
                  credit: 0,
                },
                {
                  accountCode: revCreditCode,
                  accountName: resolveAccountName(revCreditCode, state.coaAccounts),
                  debit: 0,
                  credit: revAmt,
                },
              ],
            })
          : null;

      return {
        ...state,
        piutang: updatedPiutang,
        invoices: updatedInvoices,
        deliveryNotes: updatedNotes,
        systemLogs: [logEntry, ...state.systemLogs],
        journalEntries: prependJournalIdempotent(state.journalEntries, revEntry),
      };
    }

    case 'TOGGLE_MULTI_DROP':
      return { ...state, allowMultiDrop: !state.allowMultiDrop };

    case 'RESET_OPERATIONAL_DATA': {
      return {
        ...state,
        deliveryNotes: [],
        invoices: [],
        piutang: [],
        inboundDrops: [],
        purchaseOrders: [],
        inventoryMovements: [],
        dailyReconciliationAddedCash: 0,
        storeSubmissions: [],
        armada: [],
        employees: [],
        dispatchAssignments: {},
        driverCargoMap: {},
        gallonCirculation: [],
        products: [],
        customers: [],
        coaAccounts: createDefaultB2bCoa(),
        journalEntries: [],
      };
    }

    case 'ADD_COA_ACCOUNT': {
      if (state.coaAccounts.some((a) => a.code === action.payload.code)) return state;
      return {
        ...state,
        coaAccounts: [...state.coaAccounts, action.payload].sort((a, b) => a.code.localeCompare(b.code)),
      };
    }

    case 'UPDATE_COA_ACCOUNT':
      return {
        ...state,
        coaAccounts: state.coaAccounts
          .map((a) => (a.id === action.payload.id ? action.payload : a))
          .sort((a, b) => a.code.localeCompare(b.code)),
      };

    case 'DELETE_COA_ACCOUNT':
      return {
        ...state,
        coaAccounts: state.coaAccounts.filter((a) => a.id !== action.payload || a.isSystem),
      };

    case 'RESET_DEFAULT_COA':
      return {
        ...state,
        coaAccounts: createDefaultB2bCoa(),
      };

    case 'ADD_JOURNAL_ENTRY':
      return {
        ...state,
        journalEntries: prependJournalIdempotent(state.journalEntries, action.payload),
      };

    case 'UPDATE_JOURNAL_APPROVAL':
      return {
        ...state,
        journalEntries: state.journalEntries.map((j) =>
          j.id === action.payload.id
            ? {
                ...j,
                approvalStatus: action.payload.approvalStatus,
                approvedBy: action.payload.approvedBy,
                approvedAt: action.payload.approvedAt,
                rejectionReason: action.payload.rejectionReason,
              }
            : j
        ),
      };

    case 'DELETE_JOURNAL_ENTRY':
      return {
        ...state,
        journalEntries: state.journalEntries.filter((j) => j.id !== action.payload || j.isAuto),
      };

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
  const skipNextRemoteSaveRef = useRef<boolean>(false);

  // Async hydration from Supabase when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured
  useEffect(() => {
    if (omniFlowRepository.driver !== 'supabase') return;
    let cancelled = false;
    void omniFlowRepository.load(createSeedState).then((remoteState) => {
      if (cancelled) return;
      skipNextRemoteSaveRef.current = true;
      dispatch({ type: 'HYDRATE_STATE', payload: remoteState });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist centralized state via Data Repository Layer (auto-routes to Supabase or localStorage)
  useEffect(() => {
    if (skipNextRemoteSaveRef.current) {
      skipNextRemoteSaveRef.current = false;
      return;
    }
    omniFlowRepository.saveSync(state);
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

  // Cross-tab localStorage & Supabase Realtime synchronization
  useEffect(() => {
    return omniFlowRepository.subscribe((nextState) => {
      skipNextRemoteSaveRef.current = true;
      dispatch({ type: 'HYDRATE_STATE', payload: nextState });
    });
  }, []);

  // Auto-generate Principal Claim Receivables (dist_principal_claims) when any new invoice is issued
  const seenInvoiceIdsRef = useRef<Set<string>>(new Set(state.invoices.map((inv) => inv.id)));
  useEffect(() => {
    const newInvoices = state.invoices.filter((inv) => !seenInvoiceIdsRef.current.has(inv.id));
    if (newInvoices.length === 0) return;

    newInvoices.forEach((inv) => {
      seenInvoiceIdsRef.current.add(inv.id);
      void issuePrincipalClaimsForInvoice({
        invoice: inv,
        products: state.products,
        actor: 'OmniFlow Auto-Billing',
      });
    });
  }, [state.invoices, state.products]);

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

import type { SupabaseClient } from '@supabase/supabase-js';
import type { OmniFlowState } from '../context/OmniFlowContext';
import type {
  ArmadaItem,
  CustomerMasterItem,
  EmployeeItem,
  InventoryMovementItem,
  InventoryMovementType,
  KasirTransaction,
  OrderItem,
  ProductMasterItem,
} from '../types';
import {
  isSupabaseConfigured,
  OMNIFLOW_SUPABASE_TABLES,
  supabase,
} from '../lib/supabaseClient';

export type OmniFlowStorageDriver = 'localStorage' | 'supabase';

export const OMNIFLOW_SCHEMA_VERSION = 2;
export const OMNIFLOW_STORAGE_KEY = 'omniflow_central_store_v2';

const LEGACY_PO_STORAGE_KEYS = ['argus_purchase_orders'];
const LEGACY_DUMMY_PO_NUMBERS = new Set([
  'PO/JACS/202612/2591',
  'PO/JACS/DANONE/2026/10/001',
  'PO/JACS/CLEO/2026/10/002',
]);

const isLegacyDummyPo = (po: any): boolean =>
  Boolean(po && typeof po === 'object' && LEGACY_DUMMY_PO_NUMBERS.has(String(po.poNumber || '').trim()));

const purgeLegacyPoStorageKeys = (): void => {
  try {
    if (typeof window !== 'undefined') {
      LEGACY_PO_STORAGE_KEYS.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // ignore
  }
};

export interface OmniFlowPersistedEnvelope {
  schemaVersion: number;
  updatedAt: string;
  driver: OmniFlowStorageDriver;
  data: OmniFlowState;
}

/**
 * Clean Data Repository Abstraction (Single Source of Truth).
 * Automatically selects SupabaseOmniFlowRepository when VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY are configured, and seamlessly falls back to
 * LocalStorageOmniFlowRepository when env vars are empty or unavailable.
 */
export interface IOmniFlowRepository {
  readonly driver: OmniFlowStorageDriver;
  readonly schemaVersion: number;
  readonly storageKey: string;

  /** Synchronous hydration for React useReducer lazy initializer */
  loadSync(seedFactory: () => OmniFlowState): OmniFlowState;

  /** Async load contract for remote Supabase hydration */
  load(seedFactory: () => OmniFlowState): Promise<OmniFlowState>;

  /** Synchronous persistence write (local cache + debounced remote sync when Supabase active) */
  saveSync(state: OmniFlowState): void;

  /** Async persistence write contract */
  save(state: OmniFlowState): Promise<void>;

  /** Clear persisted store and re-seed clean operational state */
  reset(seedFactory: () => OmniFlowState): Promise<OmniFlowState>;

  /** Subscribe to external state updates (cross-tab localStorage & Supabase Realtime) */
  subscribe(onExternalUpdate: (nextState: OmniFlowState) => void): () => void;
}

export const normalizeProductStockFields = (prod: ProductMasterItem): ProductMasterItem => {
  const physical = typeof prod.stock === 'number' ? prod.stock : (prod.stock_warehouse ?? 0);
  const allocated = Math.max(0, prod.allocatedStock ?? 0);
  const available = Math.max(0, physical - allocated);
  const minThreshold = typeof prod.minStock === 'number' ? prod.minStock : (prod.min_stock_alert ?? 0);
  return {
    ...prod,
    stock: physical,
    stock_warehouse: physical,
    minStock: minThreshold,
    min_stock_alert: minThreshold,
    allocatedStock: allocated,
    availableStock: available,
  };
};

const mergeWithSeedDefaults = (
  parsed: Partial<OmniFlowState>,
  seed: OmniFlowState
): OmniFlowState => ({
  ...seed,
  ...parsed,
  products: Array.isArray(parsed.products)
    ? parsed.products.map(normalizeProductStockFields)
    : seed.products,
  customers: Array.isArray(parsed.customers) ? parsed.customers : seed.customers,
  purchaseOrders: Array.isArray(parsed.purchaseOrders)
    ? parsed.purchaseOrders.filter((po) => !isLegacyDummyPo(po))
    : seed.purchaseOrders,
  deliveryNotes: Array.isArray(parsed.deliveryNotes) ? parsed.deliveryNotes : seed.deliveryNotes,
  invoices: Array.isArray(parsed.invoices) ? parsed.invoices : seed.invoices,
  piutang: Array.isArray(parsed.piutang) ? parsed.piutang : seed.piutang,
  armada: Array.isArray(parsed.armada)
    ? parsed.armada.map((a) => {
        const seedMatch = seed.armada.find((s) => s.id === a.id);
        return {
          ...seedMatch,
          ...a,
          maxVolumeM3: a.maxVolumeM3 ?? seedMatch?.maxVolumeM3,
          deliveryZone: a.deliveryZone ?? seedMatch?.deliveryZone,
          stnkExpiry: a.stnkExpiry ?? seedMatch?.stnkExpiry,
          kirExpiry: a.kirExpiry ?? seedMatch?.kirExpiry,
          operatingWindow: a.operatingWindow ?? seedMatch?.operatingWindow,
          tripStatus: a.tripStatus ?? seedMatch?.tripStatus,
        };
      })
    : seed.armada,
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
  pettyCashPlafon:
    typeof parsed.pettyCashPlafon === 'number' ? parsed.pettyCashPlafon : seed.pettyCashPlafon,
  suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : seed.suppliers,
  factoryReceipts: Array.isArray(parsed.factoryReceipts) ? parsed.factoryReceipts : seed.factoryReceipts,
  returnClaims: Array.isArray(parsed.returnClaims) ? parsed.returnClaims : seed.returnClaims,
  systemLogs: Array.isArray(parsed.systemLogs) ? parsed.systemLogs : seed.systemLogs,
  userAccessList: Array.isArray(parsed.userAccessList) ? parsed.userAccessList : seed.userAccessList,
  inventoryMovements: Array.isArray(parsed.inventoryMovements)
    ? parsed.inventoryMovements
    : seed.inventoryMovements,
  allowMultiDrop:
    typeof parsed.allowMultiDrop === 'boolean' ? parsed.allowMultiDrop : seed.allowMultiDrop,
  dailyReconciliationAddedCash:
    typeof parsed.dailyReconciliationAddedCash === 'number'
      ? parsed.dailyReconciliationAddedCash
      : seed.dailyReconciliationAddedCash,
  coaAccounts:
    Array.isArray(parsed.coaAccounts) && parsed.coaAccounts.length > 0
      ? parsed.coaAccounts
      : seed.coaAccounts,
  journalEntries: Array.isArray(parsed.journalEntries)
    ? parsed.journalEntries
    : seed.journalEntries,
});

const parseEnvelopeOrRaw = (
  raw: string,
  seed: OmniFlowState,
  expectedSchemaVersion: number
): OmniFlowState | null => {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    if (
      'schemaVersion' in parsed &&
      'data' in parsed &&
      typeof parsed.schemaVersion === 'number' &&
      parsed.data &&
      typeof parsed.data === 'object'
    ) {
      if (parsed.schemaVersion !== expectedSchemaVersion) {
        return null;
      }
      return mergeWithSeedDefaults(parsed.data as Partial<OmniFlowState>, seed);
    }

    return null;
  } catch {
    return null;
  }
};

// ============================================================================
// LOCALSTORAGE REPOSITORY (DEFAULT FALLBACK & INSTANT LOCAL CACHE)
// ============================================================================
export class LocalStorageOmniFlowRepository implements IOmniFlowRepository {
  readonly driver: OmniFlowStorageDriver = 'localStorage';
  readonly schemaVersion = OMNIFLOW_SCHEMA_VERSION;
  readonly storageKey: string;

  constructor(storageKey: string = OMNIFLOW_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  loadSync(seedFactory: () => OmniFlowState): OmniFlowState {
    purgeLegacyPoStorageKeys();
    const seed = seedFactory();
    if (typeof window === 'undefined') return seed;

    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (raw) {
        const rawParsed = JSON.parse(raw);
        const rawPoCount = Array.isArray(rawParsed?.data?.purchaseOrders)
          ? rawParsed.data.purchaseOrders.length
          : 0;
        const hydrated = parseEnvelopeOrRaw(raw, seed, this.schemaVersion);
        if (hydrated) {
          let needsResave = rawPoCount !== hydrated.purchaseOrders.length;
          const legacyPlafonPurgeKey = 'omniflow_purged_petty_cash_plafon_v1';
          if (
            !window.localStorage.getItem(legacyPlafonPurgeKey) &&
            hydrated.pettyCashPlafon === 2500000 &&
            hydrated.pettyCashList.length === 0
          ) {
            hydrated.pettyCashPlafon = 0;
            needsResave = true;
          }
          try {
            window.localStorage.setItem(legacyPlafonPurgeKey, '1');
          } catch {
            // ignore
          }
          if (needsResave) {
            this.saveSync(hydrated);
          }
          return hydrated;
        }
      }
    } catch (err) {
      console.warn('[OmniFlowRepository] Failed to read localStorage, falling back to aligned seed:', err);
    }

    this.saveSync(seed);
    return seed;
  }

  async load(seedFactory: () => OmniFlowState): Promise<OmniFlowState> {
    return this.loadSync(seedFactory);
  }

  saveSync(state: OmniFlowState): void {
    if (typeof window === 'undefined') return;
    try {
      const envelope: OmniFlowPersistedEnvelope = {
        schemaVersion: this.schemaVersion,
        updatedAt: new Date().toISOString(),
        driver: this.driver,
        data: state,
      };
      window.localStorage.setItem(this.storageKey, JSON.stringify(envelope));
    } catch (err) {
      console.error('[OmniFlowRepository] Failed to persist state to localStorage:', err);
    }
  }

  async save(state: OmniFlowState): Promise<void> {
    this.saveSync(state);
  }

  async reset(seedFactory: () => OmniFlowState): Promise<OmniFlowState> {
    const freshSeed = seedFactory();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(this.storageKey);
      } catch {
        // ignore storage removal errors
      }
    }
    this.saveSync(freshSeed);
    return freshSeed;
  }

  subscribe(onExternalUpdate: (nextState: OmniFlowState) => void): () => void {
    if (typeof window === 'undefined') return () => {};

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== this.storageKey || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as Partial<OmniFlowPersistedEnvelope>;
        if (parsed.schemaVersion === this.schemaVersion && parsed.data) {
          onExternalUpdate(parsed.data);
        }
      } catch {
        // ignore malformed external event
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }
}

// ============================================================================
// SUPABASE RELATIONAL ROW MAPPERS (snake_case DB <-> camelCase App Domain)
// ============================================================================
const toNum = (value: unknown, fallback = 0): number => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const mapProductRowToDomain = (row: Record<string, unknown>): ProductMasterItem =>
  normalizeProductStockFields({
    id: String(row.id),
    barcode: row.barcode ? String(row.barcode) : undefined,
    sku: String(row.sku || row.sku_code || row.id),
    sku_code: String(row.sku_code || row.sku || row.id),
    name: String(row.name || ''),
    category: String(row.category || 'Food & Beverages'),
    parentCategory: row.parent_category as ProductMasterItem['parentCategory'],
    brand: String(row.brand || ''),
    mainUnit: String(row.main_unit || 'Karton'),
    subUnit: String(row.sub_unit || 'Pcs'),
    conversionRatio: toNum(row.conversion_ratio, 1),
    packaging: String(row.packaging || row.main_unit || 'Karton'),
    packaging_multiplier: toNum(row.conversion_ratio, 1),
    unit: String(row.main_unit || row.packaging || 'Karton'),
    b2bPrice: toNum(row.b2b_price, 0),
    price_distributor: toNum(row.b2b_price, 0),
    hpp: toNum(row.hpp, 0),
    pricePangkalan: toNum(row.price_pangkalan, 0),
    priceToko: toNum(row.price_toko, 0),
    priceRetail: toNum(row.price_retail, 0),
    stock: toNum(row.stock, 0),
    stock_warehouse: toNum(row.stock, 0),
    allocatedStock: toNum(row.allocated_stock, 0),
    availableStock: toNum(row.available_stock, 0),
    minStock: toNum(row.min_stock, 0),
    min_stock_alert: toNum(row.min_stock, 0),
    moq: toNum(row.moq, 1),
    reorderPoint: toNum(row.reorder_point, 0),
    maxCapacity: toNum(row.max_capacity, 500),
    warningMode: (row.warning_mode === 'percentage' ? 'percentage' : 'quantity'),
    warningThresholdValue: toNum(row.warning_threshold_value, 20),
    packagingSize: row.packaging_size ? String(row.packaging_size) : undefined,
    supplier: String(row.supplier || ''),
    isConsumable: row.is_consumable !== false,
    batchNumber: row.batch_number ? String(row.batch_number) : undefined,
    expiredDate: row.expired_date ? String(row.expired_date) : undefined,
    uomLevels: Array.isArray(row.uom_levels) ? (row.uom_levels as ProductMasterItem['uomLevels']) : [],
  });

const mapProductDomainToRow = (p: ProductMasterItem) => ({
  id: p.id,
  barcode: p.barcode || null,
  sku: p.sku || p.sku_code || p.id,
  sku_code: p.sku_code || p.sku || p.id,
  name: p.name,
  category: p.category,
  parent_category: p.parentCategory || null,
  brand: p.brand || null,
  main_unit: p.mainUnit || p.unit || 'Karton',
  sub_unit: p.subUnit || 'Pcs',
  conversion_ratio: p.conversionRatio ?? p.packaging_multiplier ?? 1,
  b2b_price: p.b2bPrice ?? p.price_distributor ?? p.pricePangkalan ?? 0,
  hpp: p.hpp ?? 0,
  price_pangkalan: p.pricePangkalan ?? 0,
  price_toko: p.priceToko ?? 0,
  price_retail: p.priceRetail ?? 0,
  stock: p.stock ?? p.stock_warehouse ?? 0,
  allocated_stock: p.allocatedStock ?? 0,
  available_stock: p.availableStock ?? Math.max(0, (p.stock ?? 0) - (p.allocatedStock ?? 0)),
  min_stock: p.minStock ?? p.min_stock_alert ?? 0,
  moq: p.moq ?? 1,
  reorder_point: p.reorderPoint ?? 0,
  max_capacity: p.maxCapacity ?? 500,
  warning_mode: p.warningMode || 'quantity',
  warning_threshold_value: p.warningThresholdValue ?? 20,
  packaging: p.packaging || p.mainUnit || p.unit || 'Karton',
  packaging_size: p.packagingSize || null,
  supplier: p.supplier || null,
  is_consumable: p.isConsumable !== false,
  batch_number: p.batchNumber || null,
  expired_date: p.expiredDate || null,
  uom_levels: p.uomLevels || [],
});

const mapCustomerRowToDomain = (row: Record<string, unknown>): CustomerMasterItem => ({
  id: String(row.id),
  type: row.customer_type === 'B2C' ? 'B2C' : 'B2B',
  name: String(row.name || ''),
  ownerName: row.owner_name ? String(row.owner_name) : undefined,
  idCardOrNpwp: row.id_card_or_npwp ? String(row.id_card_or_npwp) : undefined,
  phone: String(row.phone || ''),
  address: String(row.address || ''),
  landmarkNote: row.landmark_note ? String(row.landmark_note) : undefined,
  clusterName: row.cluster_name ? String(row.cluster_name) : undefined,
  blockNumber: row.block_number ? String(row.block_number) : undefined,
  rtRw: row.rt_rw ? String(row.rt_rw) : undefined,
  landmark: row.landmark ? String(row.landmark) : undefined,
  coordinates: (row.coordinates as CustomerMasterItem['coordinates']) || undefined,
  mapsUrl: row.maps_url ? String(row.maps_url) : undefined,
  b2bCategory: (row.b2b_category as CustomerMasterItem['b2bCategory']) || undefined,
  priceTier: (row.price_tier as CustomerMasterItem['priceTier']) || 'Toko',
  creditLimit: toNum(row.credit_limit, 0),
  emptyGallonDebt: toNum(row.empty_gallon_debt, 0),
  currentReceivable: toNum(row.current_receivable, 0),
  lastTransactionDate: row.last_transaction_date ? String(row.last_transaction_date) : undefined,
  lastTransactionAmount: toNum(row.last_transaction_amount, 0),
});

const mapCustomerDomainToRow = (c: CustomerMasterItem) => ({
  id: c.id,
  customer_type: c.type,
  name: c.name,
  owner_name: c.ownerName || null,
  id_card_or_npwp: c.idCardOrNpwp || null,
  phone: c.phone,
  address: c.address,
  landmark_note: c.landmarkNote || null,
  cluster_name: c.clusterName || null,
  block_number: c.blockNumber || null,
  rt_rw: c.rtRw || null,
  landmark: c.landmark || null,
  coordinates: c.coordinates || null,
  maps_url: c.mapsUrl || null,
  b2b_category: c.b2bCategory || null,
  price_tier: c.priceTier || 'Toko',
  credit_limit: c.creditLimit ?? 0,
  empty_gallon_debt: c.emptyGallonDebt ?? 0,
  current_receivable: c.currentReceivable ?? 0,
  last_transaction_date: c.lastTransactionDate || null,
  last_transaction_amount: c.lastTransactionAmount ?? 0,
});

const mapArmadaRowToDomain = (row: Record<string, unknown>): ArmadaItem => ({
  id: String(row.id),
  plateNumber: String(row.plate_number || ''),
  driverName: String(row.driver_name || ''),
  vehicleType: String(row.vehicle_type || ''),
  capacityGalon: toNum(row.capacity_galon, 100),
  capacityKoli: toNum(row.capacity_koli, 100),
  maxWeightKg: toNum(row.max_weight_kg, 1000),
  currentLoad: toNum(row.current_load, 0),
  currentLoadKoli: toNum(row.current_load_koli, 0),
  emptyGallonLoad: toNum(row.empty_gallon_load, 0),
  status: (row.status as ArmadaItem['status']) || 'Siap Muat',
  currentRoute: String(row.current_route || 'Standby Depo'),
});

const mapArmadaDomainToRow = (a: ArmadaItem) => ({
  id: a.id,
  plate_number: a.plateNumber,
  driver_name: a.driverName,
  vehicle_type: a.vehicleType,
  capacity_galon: a.capacityGalon ?? 100,
  capacity_koli: a.capacityKoli ?? a.capacityGalon ?? 100,
  max_weight_kg: a.maxWeightKg ?? 1000,
  current_load: a.currentLoad ?? 0,
  current_load_koli: a.currentLoadKoli ?? a.currentLoad ?? 0,
  empty_gallon_load: a.emptyGallonLoad ?? 0,
  status: a.status,
  current_route: a.currentRoute || 'Standby Depo',
});

const mapEmployeeRowToDomain = (row: Record<string, unknown>): EmployeeItem => ({
  id: String(row.id),
  name: String(row.name || ''),
  role: (row.role as EmployeeItem['role']) || 'Supir / Kurir Armada (Pengantar - 75%)',
  phone: String(row.phone || ''),
  nik: row.nik ? String(row.nik) : undefined,
  birthPlaceDate: row.birth_place_date ? String(row.birth_place_date) : undefined,
  address: row.address ? String(row.address) : undefined,
  emergencyContact: row.emergency_contact ? String(row.emergency_contact) : undefined,
  employmentStatus: (row.employment_status as EmployeeItem['employmentStatus']) || 'Tetap',
  assignedArmada: row.assigned_armada ? String(row.assigned_armada) : undefined,
  driverLicenseNumber: row.driver_license_number ? String(row.driver_license_number) : undefined,
  driverLicenseExpiry: row.driver_license_expiry ? String(row.driver_license_expiry) : undefined,
  bankAccount: row.bank_account ? String(row.bank_account) : undefined,
  attendanceStatus: (row.attendance_status as EmployeeItem['attendanceStatus']) || 'Hadir',
  checkInTime: row.check_in_time ? String(row.check_in_time) : undefined,
  totalTripsToday: toNum(row.total_trips_today, 0),
  totalGallonsDeliveredToday: toNum(row.total_gallons_delivered_today, 0),
  deliveredGallons: toNum(row.delivered_gallons, 0),
  deliveredBottles: toNum(row.delivered_bottles, 0),
  deliveredCups: toNum(row.delivered_cups, 0),
  ratePerTripOrGallon: toNum(row.rate_per_trip_or_gallon, 0),
  incentivePerTrip: toNum(row.incentive_per_trip, 0),
  dailyCommission: toNum(row.daily_commission, 0),
  baseSalaryDaily: toNum(row.base_salary_daily, 0),
  periodType: (row.period_type as EmployeeItem['periodType']) || undefined,
  baseSalaryPeriod: row.base_salary_period != null ? toNum(row.base_salary_period, 0) : undefined,
  mealAllowanceDaily: row.meal_allowance_daily != null ? toNum(row.meal_allowance_daily, 0) : undefined,
  bpjsTkEnabled: Boolean(row.bpjs_tk_enabled),
  bpjsTkDeduction: toNum(row.bpjs_tk_deduction, 0),
  bpjsKesEnabled: Boolean(row.bpjs_kes_enabled),
  bpjsKesDeduction: toNum(row.bpjs_kes_deduction, 0),
});

const mapEmployeeDomainToRow = (e: EmployeeItem) => ({
  id: e.id,
  name: e.name,
  role: e.role,
  phone: e.phone,
  nik: e.nik || null,
  birth_place_date: e.birthPlaceDate || null,
  address: e.address || null,
  emergency_contact: e.emergencyContact || null,
  employment_status: e.employmentStatus || 'Tetap',
  assigned_armada: e.assignedArmada || null,
  driver_license_number: e.driverLicenseNumber || null,
  driver_license_expiry: e.driverLicenseExpiry || null,
  bank_account: e.bankAccount || null,
  attendance_status: e.attendanceStatus,
  check_in_time: e.checkInTime || null,
  total_trips_today: e.totalTripsToday ?? 0,
  total_gallons_delivered_today: e.totalGallonsDeliveredToday ?? 0,
  delivered_gallons: e.deliveredGallons ?? 0,
  delivered_bottles: e.deliveredBottles ?? 0,
  delivered_cups: e.deliveredCups ?? 0,
  rate_per_trip_or_gallon: e.ratePerTripOrGallon ?? 0,
  incentive_per_trip: e.incentivePerTrip ?? 0,
  daily_commission: e.dailyCommission ?? 0,
  base_salary_daily: e.baseSalaryDaily ?? 0,
  period_type: e.periodType || null,
  base_salary_period: e.baseSalaryPeriod ?? null,
  meal_allowance_daily: e.mealAllowanceDaily ?? null,
  bpjs_tk_enabled: Boolean(e.bpjsTkEnabled),
  bpjs_tk_deduction: e.bpjsTkDeduction ?? 0,
  bpjs_kes_enabled: Boolean(e.bpjsKesEnabled),
  bpjs_kes_deduction: e.bpjsKesDeduction ?? 0,
});

const mapOrderRowToDomain = (row: Record<string, unknown>): OrderItem => {
  const deliveryStatus = (row.delivery_status as OrderItem['deliveryStatus']) || 'PO Toko Terverifikasi';
  return {
    id: String(row.id),
    customerName: String(row.customer_name || ''),
    customerType: (row.customer_type as OrderItem['customerType']) || 'Toko Kelontong',
    deliveryAddress: row.delivery_address ? String(row.delivery_address) : undefined,
    residentialDetail: row.residential_detail ? String(row.residential_detail) : undefined,
    gallonScheme: (row.gallon_scheme as OrderItem['gallonScheme']) || 'Tukar Galon',
    priceTier: (row.price_tier as OrderItem['priceTier']) || undefined,
    phone: String(row.phone || ''),
    items: String(row.items_summary || ''),
    orderItems: Array.isArray(row.order_items) ? (row.order_items as OrderItem['orderItems']) : [],
    totalGalon: toNum(row.total_galon, 0),
    totalKoli: toNum(row.total_koli, 0),
    emptyGallonsReturned: toNum(row.empty_gallons_returned, 0),
    emptyGallonDebt: toNum(row.empty_gallon_debt, 0),
    totalAmount: toNum(row.total_amount, 0),
    paymentStatus: (row.payment_status as OrderItem['paymentStatus']) || 'Belum Lunas',
    paymentMethod: row.payment_method ? String(row.payment_method) : 'Tunai',
    deliveryStatus,
    status: deliveryStatus,
    driver: String(row.driver_name || ''),
    assignedDriverId: row.assigned_driver_id ? String(row.assigned_driver_id) : undefined,
    vehicleId: row.vehicle_id ? String(row.vehicle_id) : undefined,
    vehiclePlate: row.vehicle_plate ? String(row.vehicle_plate) : undefined,
    time: String(row.order_time || ''),
    podCompletedTime: row.pod_completed_time ? String(row.pod_completed_time) : undefined,
    orderNotes: row.order_notes ? String(row.order_notes) : undefined,
    allocatedQtyApplied: Boolean(row.allocated_qty_applied),
    isKasirSettled: Boolean(row.is_kasir_settled),
    settledInvoiceId: row.settled_invoice_id ? String(row.settled_invoice_id) : undefined,
    sjIssued: Boolean(row.sj_issued),
    stockDeductedOnDispatch: Boolean(row.stock_deducted_on_dispatch),
    armadaLoadApplied: Boolean(row.armada_load_applied),
  };
};

const mapOrderDomainToRow = (o: OrderItem) => ({
  id: o.id,
  customer_name: o.customerName,
  customer_type: o.customerType || 'Toko Kelontong',
  delivery_address: o.deliveryAddress || o.residentialDetail || null,
  residential_detail: o.residentialDetail || o.deliveryAddress || null,
  gallon_scheme: o.gallonScheme || 'Tukar Galon',
  price_tier: o.priceTier || null,
  phone: o.phone || null,
  items_summary: o.items,
  order_items: o.orderItems || [],
  total_galon: o.totalGalon ?? 0,
  total_koli: o.totalKoli ?? o.totalGalon ?? 0,
  empty_gallons_returned: o.emptyGallonsReturned ?? 0,
  empty_gallon_debt: o.emptyGallonDebt ?? 0,
  total_amount: o.totalAmount ?? 0,
  payment_status: o.paymentStatus || 'Belum Lunas',
  payment_method: o.paymentMethod || 'Tunai',
  delivery_status: o.deliveryStatus || o.status || 'PO Toko Terverifikasi',
  driver_name: o.driver || null,
  assigned_driver_id: o.assignedDriverId || null,
  vehicle_id: o.vehicleId || null,
  vehicle_plate: o.vehiclePlate || null,
  order_time: o.time || null,
  pod_completed_time: o.podCompletedTime || null,
  order_notes: o.orderNotes || null,
  allocated_qty_applied: Boolean(o.allocatedQtyApplied),
  is_kasir_settled: Boolean(o.isKasirSettled),
  settled_invoice_id: o.settledInvoiceId || null,
  sj_issued: Boolean(o.sjIssued),
  stock_deducted_on_dispatch: Boolean(o.stockDeductedOnDispatch),
  armada_load_applied: Boolean(o.armadaLoadApplied),
});

const mapInvoiceRowToDomain = (row: Record<string, unknown>): KasirTransaction => ({
  id: String(row.id),
  orderId: row.order_id ? String(row.order_id) : undefined,
  customerName: String(row.customer_name || ''),
  customerType: row.customer_type ? String(row.customer_type) : undefined,
  customerPhone: row.customer_phone ? String(row.customer_phone) : undefined,
  deliveryAddress: row.delivery_address ? String(row.delivery_address) : undefined,
  items: String(row.items_summary || ''),
  totalAmount: toNum(row.total_amount, 0),
  subtotal: toNum(row.subtotal, toNum(row.total_amount, 0)),
  discountAmount: toNum(row.discount_amount, 0),
  discountLabel: row.discount_label ? String(row.discount_label) : undefined,
  ppnAmount: toNum(row.ppn_amount, 0),
  cashReceived: toNum(row.cash_received, 0),
  changeAmount: toNum(row.change_amount, 0),
  paymentMethod: String(row.payment_method || 'Tunai'),
  paymentStatus: row.payment_status === 'Tempo / Hutang' ? 'Tempo / Hutang' : 'Lunas',
  time: String(row.tx_time || ''),
  timestamp: toNum(row.tx_timestamp, Date.now()),
  deliveryType: row.delivery_type === 'pickup' ? 'pickup' : 'armada',
  cartItems: Array.isArray(row.cart_items) ? (row.cart_items as KasirTransaction['cartItems']) : [],
  notes: row.notes ? String(row.notes) : undefined,
  orderNotes: row.order_notes ? String(row.order_notes) : undefined,
  returnSummary: row.return_summary ? String(row.return_summary) : undefined,
});

const mapInvoiceDomainToRow = (inv: KasirTransaction) => ({
  id: inv.id,
  order_id: inv.orderId || null,
  customer_name: inv.customerName,
  customer_type: inv.customerType || null,
  customer_phone: inv.customerPhone || null,
  delivery_address: inv.deliveryAddress || null,
  items_summary: inv.items,
  total_amount: inv.totalAmount ?? 0,
  subtotal: inv.subtotal ?? inv.totalAmount ?? 0,
  discount_amount: inv.discountAmount ?? 0,
  discount_label: inv.discountLabel || null,
  ppn_amount: inv.ppnAmount ?? 0,
  cash_received: inv.cashReceived ?? 0,
  change_amount: inv.changeAmount ?? 0,
  payment_method: inv.paymentMethod || 'Tunai',
  payment_status: inv.paymentStatus || 'Lunas',
  tx_time: inv.time || null,
  tx_timestamp: inv.timestamp ?? Date.now(),
  delivery_type: inv.deliveryType || 'armada',
  cart_items: inv.cartItems || [],
  notes: inv.notes || null,
  order_notes: inv.orderNotes || null,
  return_summary: inv.returnSummary || null,
});

const mapStockMutationRowToDomain = (row: Record<string, unknown>): InventoryMovementItem => ({
  id: String(row.id),
  timestamp: toNum(row.mutation_timestamp, Date.now()),
  dateStr: String(row.date_str || ''),
  productId: String(row.product_id || ''),
  productName: String(row.product_name || ''),
  sku: row.sku ? String(row.sku) : undefined,
  unit: row.unit ? String(row.unit) : 'Karton',
  type: (row.movement_type as InventoryMovementType) || 'ADJUSTMENT',
  referenceId: String(row.reference_id || ''),
  customerOrSupplier: row.customer_or_supplier ? String(row.customer_or_supplier) : undefined,
  qtyChange: toNum(row.qty_change, 0),
  allocatedChange: toNum(row.allocated_change, 0),
  previousPhysical: toNum(row.previous_physical, 0),
  newPhysical: toNum(row.new_physical, 0),
  previousAllocated: toNum(row.previous_allocated, 0),
  newAllocated: toNum(row.new_allocated, 0),
  availableAfter: toNum(row.available_after, 0),
  actor: String(row.actor || 'Sistem'),
  note: row.note ? String(row.note) : undefined,
});

const mapStockMutationDomainToRow = (m: InventoryMovementItem) => ({
  id: m.id,
  mutation_timestamp: m.timestamp ?? Date.now(),
  date_str: m.dateStr,
  product_id: m.productId,
  product_name: m.productName,
  sku: m.sku || null,
  unit: m.unit || 'Karton',
  movement_type: m.type,
  reference_id: m.referenceId,
  customer_or_supplier: m.customerOrSupplier || null,
  qty_change: m.qtyChange ?? 0,
  allocated_change: m.allocatedChange ?? 0,
  previous_physical: m.previousPhysical ?? 0,
  new_physical: m.newPhysical ?? 0,
  previous_allocated: m.previousAllocated ?? 0,
  new_allocated: m.newAllocated ?? 0,
  available_after: m.availableAfter ?? 0,
  actor: m.actor,
  note: m.note || null,
});

// ============================================================================
// SUPABASE REPOSITORY (AUTO-ENABLED WHEN VITE_SUPABASE_URL & ANON KEY EXIST)
// ============================================================================
export class SupabaseOmniFlowRepository implements IOmniFlowRepository {
  readonly driver: OmniFlowStorageDriver = 'supabase';
  readonly schemaVersion = OMNIFLOW_SCHEMA_VERSION;
  readonly storageKey: string;

  private readonly client: SupabaseClient;
  private readonly localCache: LocalStorageOmniFlowRepository;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSeedFactory: (() => OmniFlowState) | null = null;

  constructor(client: SupabaseClient, storageKey: string = OMNIFLOW_STORAGE_KEY) {
    this.client = client;
    this.storageKey = storageKey;
    this.localCache = new LocalStorageOmniFlowRepository(storageKey);
  }

  loadSync(seedFactory: () => OmniFlowState): OmniFlowState {
    this.lastSeedFactory = seedFactory;
    return this.localCache.loadSync(seedFactory);
  }

  async load(seedFactory: () => OmniFlowState): Promise<OmniFlowState> {
    this.lastSeedFactory = seedFactory;
    const seed = seedFactory();
    const cached = this.localCache.loadSync(seedFactory);

    try {
      const [
        productsRes,
        customersRes,
        fleetRes,
        staffRes,
        ordersRes,
        invoicesRes,
        mutationsRes,
        snapshotRes,
      ] = await Promise.all([
        this.client.from(OMNIFLOW_SUPABASE_TABLES.products).select('*'),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.customers).select('*'),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.fleetShipments).select('*'),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.staffAttendance).select('*'),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.orders).select('*'),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.invoices).select('*').order('tx_timestamp', { ascending: false }),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.stockMutations).select('*').order('mutation_timestamp', { ascending: false }),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.stateSnapshots).select('payload').eq('id', 'primary').maybeSingle(),
      ]);

      const snapshotData =
        snapshotRes.data && snapshotRes.data.payload && typeof snapshotRes.data.payload === 'object'
          ? (snapshotRes.data.payload as Partial<OmniFlowState>)
          : {};

      const partial: Partial<OmniFlowState> = {
        ...snapshotData,
      };

      if (!productsRes.error && Array.isArray(productsRes.data) && productsRes.data.length > 0) {
        partial.products = productsRes.data.map((r) =>
          mapProductRowToDomain(r as Record<string, unknown>)
        );
      }
      if (!customersRes.error && Array.isArray(customersRes.data) && customersRes.data.length > 0) {
        partial.customers = customersRes.data.map((r) =>
          mapCustomerRowToDomain(r as Record<string, unknown>)
        );
      }
      if (!fleetRes.error && Array.isArray(fleetRes.data) && fleetRes.data.length > 0) {
        partial.armada = fleetRes.data.map((r) =>
          mapArmadaRowToDomain(r as Record<string, unknown>)
        );
      }
      if (!staffRes.error && Array.isArray(staffRes.data) && staffRes.data.length > 0) {
        partial.employees = staffRes.data.map((r) =>
          mapEmployeeRowToDomain(r as Record<string, unknown>)
        );
      }
      if (!ordersRes.error && Array.isArray(ordersRes.data) && ordersRes.data.length > 0) {
        partial.deliveryNotes = ordersRes.data.map((r) =>
          mapOrderRowToDomain(r as Record<string, unknown>)
        );
      }
      if (!invoicesRes.error && Array.isArray(invoicesRes.data) && invoicesRes.data.length > 0) {
        partial.invoices = invoicesRes.data.map((r) =>
          mapInvoiceRowToDomain(r as Record<string, unknown>)
        );
      }
      if (!mutationsRes.error && Array.isArray(mutationsRes.data) && mutationsRes.data.length > 0) {
        partial.inventoryMovements = mutationsRes.data.map((r) =>
          mapStockMutationRowToDomain(r as Record<string, unknown>)
        );
      }

      const hydrated = mergeWithSeedDefaults(partial, seed);
      this.localCache.saveSync(hydrated);
      return hydrated;
    } catch (err) {
      console.warn('[SupabaseOmniFlowRepository] Remote load failed, keeping local cache:', err);
      return cached;
    }
  }

  saveSync(state: OmniFlowState): void {
    // Immediate local cache write for 0ms UI latency
    this.localCache.saveSync(state);

    // Debounced async Supabase relational upsert
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
    }
    this.syncTimer = setTimeout(() => {
      void this.save(state);
    }, 450);
  }

  async save(state: OmniFlowState): Promise<void> {
    this.localCache.saveSync(state);

    try {
      const productIds = new Set(state.products.map((p) => p.id));
      const validStaffIds = new Set(state.employees.map((e) => e.id));
      const validFleetIds = new Set(state.armada.map((a) => a.id));
      const validOrderIds = new Set(state.deliveryNotes.map((o) => o.id));

      // Upsert master tables first to satisfy foreign key constraints
      await Promise.all([
        state.products.length > 0
          ? this.client
              .from(OMNIFLOW_SUPABASE_TABLES.products)
              .upsert(state.products.map(mapProductDomainToRow), { onConflict: 'id' })
          : Promise.resolve(),
        state.customers.length > 0
          ? this.client
              .from(OMNIFLOW_SUPABASE_TABLES.customers)
              .upsert(state.customers.map(mapCustomerDomainToRow), { onConflict: 'id' })
          : Promise.resolve(),
        state.armada.length > 0
          ? this.client
              .from(OMNIFLOW_SUPABASE_TABLES.fleetShipments)
              .upsert(state.armada.map(mapArmadaDomainToRow), { onConflict: 'id' })
          : Promise.resolve(),
        state.employees.length > 0
          ? this.client
              .from(OMNIFLOW_SUPABASE_TABLES.staffAttendance)
              .upsert(state.employees.map(mapEmployeeDomainToRow), { onConflict: 'id' })
          : Promise.resolve(),
      ]);

      // Upsert operational orders referencing fleet_shipments & staff_attendance
      if (state.deliveryNotes.length > 0) {
        const orderRows = state.deliveryNotes.map((o) => {
          const row = mapOrderDomainToRow(o);
          if (row.assigned_driver_id && !validStaffIds.has(row.assigned_driver_id)) {
            row.assigned_driver_id = null;
          }
          if (row.vehicle_id && !validFleetIds.has(row.vehicle_id)) {
            row.vehicle_id = null;
          }
          return row;
        });
        await this.client
          .from(OMNIFLOW_SUPABASE_TABLES.orders)
          .upsert(orderRows, { onConflict: 'id' });
      }

      // Upsert invoices, stock_mutations, and supporting state snapshot
      const mutationRows = state.inventoryMovements
        .filter((m) => productIds.has(m.productId))
        .slice(0, 200)
        .map(mapStockMutationDomainToRow);

      const invoiceRows = state.invoices.map((inv) => {
        const row = mapInvoiceDomainToRow(inv);
        if (row.order_id && !validOrderIds.has(row.order_id)) {
          row.order_id = null;
        }
        return row;
      });

      const supportingSnapshot: Partial<OmniFlowState> = {
        piutang: state.piutang,
        purchaseOrders: state.purchaseOrders,
        gallonCirculation: state.gallonCirculation,
        storeMapLocations: state.storeMapLocations,
        storeSubmissions: state.storeSubmissions,
        inboundDrops: state.inboundDrops,
        dispatchAssignments: state.dispatchAssignments,
        driverCargoMap: state.driverCargoMap,
        commissionConfig: state.commissionConfig,
        driverSetoran: state.driverSetoran,
        pettyCashList: state.pettyCashList,
        pettyCashPlafon: state.pettyCashPlafon,
        suppliers: state.suppliers,
        factoryReceipts: state.factoryReceipts,
        returnClaims: state.returnClaims,
        systemLogs: state.systemLogs,
        userAccessList: state.userAccessList,
        allowMultiDrop: state.allowMultiDrop,
        dailyReconciliationAddedCash: state.dailyReconciliationAddedCash,
      };

      await Promise.all([
        invoiceRows.length > 0
          ? this.client
              .from(OMNIFLOW_SUPABASE_TABLES.invoices)
              .upsert(invoiceRows, { onConflict: 'id' })
          : Promise.resolve(),
        mutationRows.length > 0
          ? this.client
              .from(OMNIFLOW_SUPABASE_TABLES.stockMutations)
              .upsert(mutationRows, { onConflict: 'id' })
          : Promise.resolve(),
        this.client.from(OMNIFLOW_SUPABASE_TABLES.stateSnapshots).upsert(
          {
            id: 'primary',
            schema_version: this.schemaVersion,
            payload: supportingSnapshot,
          },
          { onConflict: 'id' }
        ),
      ]);
    } catch (err) {
      console.warn('[SupabaseOmniFlowRepository] Remote save failed (localStorage cache preserved):', err);
    }
  }

  async reset(seedFactory: () => OmniFlowState): Promise<OmniFlowState> {
    const freshSeed = await this.localCache.reset(seedFactory);
    await this.save(freshSeed);
    return freshSeed;
  }

  subscribe(onExternalUpdate: (nextState: OmniFlowState) => void): () => void {
    const unsubscribeLocal = this.localCache.subscribe(onExternalUpdate);

    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (!this.lastSeedFactory) return;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        if (!this.lastSeedFactory) return;
        void this.load(this.lastSeedFactory).then(onExternalUpdate);
      }, 600);
    };

    const channel = this.client
      .channel('omniflow-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: OMNIFLOW_SUPABASE_TABLES.products }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: OMNIFLOW_SUPABASE_TABLES.orders }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: OMNIFLOW_SUPABASE_TABLES.invoices }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: OMNIFLOW_SUPABASE_TABLES.fleetShipments }, scheduleReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: OMNIFLOW_SUPABASE_TABLES.staffAttendance }, scheduleReload)
      .subscribe();

    return () => {
      unsubscribeLocal();
      if (reloadTimer) clearTimeout(reloadTimer);
      void this.client.removeChannel(channel);
    };
  }
}

// ============================================================================
// INDEXEDDB MANAGER FOR dist_* ENTITIES (with idempotency uuid & version_number)
// ============================================================================
export const DIST_TABLES = [
  'dist_product_tiers',
  'dist_price_revisions',
  'dist_inventory_batches',
  'dist_outlet_profiles',
  'dist_sales_orders',
  'dist_delivery_orders',
  'dist_fleet_manifests',
  'dist_invoices',
  'dist_credit_notes',
  'dist_ar_collections',
  'dist_qris_transactions',
  'dist_giro_register',
  'dist_promo_schemes',
  'dist_principal_claims',
  'dist_field_visits',
  'dist_audit_logs',
  'dist_stock_opnames',
  'dist_warehouse_mutations',
] as const;

export class DistIndexedDBStore {
  private dbName = 'omniflow_dist_indexeddb';
  private dbVersion = 1;

  async openDB(): Promise<IDBDatabase | null> {
    if (typeof window === 'undefined' || !window.indexedDB) return null;
    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(this.dbName, this.dbVersion);
        request.onerror = () => resolve(null);
        request.onsuccess = () => resolve(request.result);
        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;
          for (const tbl of DIST_TABLES) {
            if (!db.objectStoreNames.contains(tbl)) {
              db.createObjectStore(tbl, { keyPath: 'id' });
            }
          }
        };
      } catch {
        resolve(null);
      }
    });
  }

  async saveRecord(tableName: typeof DIST_TABLES[number], record: Record<string, any>): Promise<void> {
    const db = await this.openDB();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(tableName, 'readwrite');
        const store = tx.objectStore(tableName);
        const enhanced = {
          ...record,
          client_transaction_uuid: record.client_transaction_uuid || 'uuid-' + Math.random().toString(36).substring(2) + '-' + Date.now(),
          version_number: (record.version_number || 0) + 1,
          updated_at: new Date().toISOString(),
        };
        store.put(enhanced);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async getAllRecords(tableName: typeof DIST_TABLES[number]): Promise<any[]> {
    const db = await this.openDB();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(tableName, 'readonly');
        const store = tx.objectStore(tableName);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async deleteRecord(tableName: typeof DIST_TABLES[number], id: string): Promise<void> {
    const db = await this.openDB();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(tableName, 'readwrite');
        tx.objectStore(tableName).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async deleteDB(): Promise<void> {
    if (typeof window === 'undefined' || !window.indexedDB) return;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.deleteDatabase(this.dbName);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const distIndexedDB = new DistIndexedDBStore();

/**
 * Factory automatically choosing Supabase when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
 * are set, or falling back seamlessly to browser localStorage otherwise.
 */
export const createOmniFlowRepository = (): IOmniFlowRepository => {
  if (isSupabaseConfigured() && supabase) {
    return new SupabaseOmniFlowRepository(supabase);
  }
  return new LocalStorageOmniFlowRepository();
};

export const omniFlowRepository: IOmniFlowRepository = createOmniFlowRepository();

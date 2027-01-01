import {
  ArmadaItem,
  EmployeeItem,
  OrderItem,
  ProductMasterItem,
  TripLifecycleStatus,
} from '../types';
import { DistOutletProfile } from './distOutletStore';
import { distIndexedDB } from './omniFlowRepository';
import { namesMatchDriver } from '../utils/hrdDrivers';
import { isFleetPlateInService } from './financeApprovalStore';

export const DIST_FLEET_MANIFESTS_UPDATED_EVENT =
  'omniflow:dist_fleet_manifests_updated';

const FLEET_MANIFESTS_LS_KEY = 'omniflow_dist_fleet_manifests_v2';
const LEGACY_FLEET_MANIFESTS_LS_KEY = 'omniflow_dist_fleet_manifests_v1';
const LEGACY_DUMMY_MANIFEST_IDS = new Set([
  'MNF-2026-001',
  'MNF-2026-002',
  'MNF-2026-003',
  'MNF-2026-004',
]);

const purgeLegacyFleetCache = (): void => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(LEGACY_FLEET_MANIFESTS_LS_KEY);
    }
  } catch {
    // ignore
  }
};

export const TRIP_LIFECYCLE_STEPS: TripLifecycleStatus[] = [
  'Loading',
  'Departed',
  'Arrived',
  'Unloading',
  'Completed',
];

export const SALES_ROUTES_MASTER: string[] = [
  'Rute Sales Rayon Barat (Pettarani - Boulevard)',
  'Rute Sales Rayon Timur (Veteran - Pasar Induk)',
  'Rute Sales Rayon Utara (Panakkukang - Flyover)',
  'Rute Sales Rayon Selatan (Alauddin - Perumahan)',
  'Rute Sales Key Account Horeka & Grosir',
];

export const FLEET_DELIVERY_ZONES: string[] = [
  'Zona Pengiriman Barat & Ruko Boulevard',
  'Zona Pengiriman Timur & Pasar Induk',
  'Zona Pengiriman Selatan & Perumahan',
  'Zona Pengiriman Drop Pangkalan & Industri',
  'Zona Pengiriman Gang & Residensial Selatan',
  'Zona Pengiriman Gang & Pemukiman Utara',
];

export interface TripExpenseBreakdown {
  bbm: number;
  tol: number;
  parkir: number;
  uang_makan_kru: number;
}

export interface DistFleetManifest {
  id: string;
  vehicle_id: string;
  plate_number: string;
  vehicle_type: string;
  driver_id?: string;
  driver_name: string;
  manifest_summary: string;
  sales_route: string;
  delivery_zone: string;
  do_ids: string[];
  do_count: number;
  total_koli: number;
  total_weight_kg: number;
  total_volume_m3: number;
  max_koli: number;
  max_weight_kg: number;
  max_volume_m3: number;
  store_opening_windows: string[];
  store_window_warnings: string[];
  trip_status: TripLifecycleStatus;
  status: string;
  trip_costs: TripExpenseBreakdown;
  total_trip_cost: number;
  cost_to_serve_per_do: number;
  scheduled_arrival_window: string;
  departed_at?: string;
  arrived_at?: string;
  unloading_at?: string;
  actual_completed_at?: string;
  on_time_flag: boolean;
  in_full_flag: boolean;
  otif_passed: boolean;
  notes?: string;
  client_transaction_uuid?: string;
  version_number?: number;
  created_at: string;
  updated_at?: string;
}

export type DocumentComplianceLevel = 'VALID' | 'WARNING_SOON' | 'EXPIRED' | 'MISSING';

export interface DocumentExpiryCheck {
  docName: 'STNK' | 'KIR' | 'SIM';
  expiryDate?: string;
  status: DocumentComplianceLevel;
  daysLeft: number | null;
  label: string;
}

export interface FleetDocumentComplianceResult {
  isLocked: boolean;
  hasWarning: boolean;
  matchedDriver?: EmployeeItem;
  stnk: DocumentExpiryCheck;
  kir: DocumentExpiryCheck;
  sim: DocumentExpiryCheck;
  lockReasons: string[];
  summaryText: string;
}

export interface OrderLogisticsMetrics {
  totalKoli: number;
  estimatedWeightKg: number;
  estimatedVolumeM3: number;
  salesRoute: string;
  deliveryZone: string;
  storeOpeningHours: string;
}

export interface DispatchCapacityAndWindowCheck {
  weightOk: boolean;
  volumeOk: boolean;
  koliOk: boolean;
  openingHoursOk: boolean;
  canLoadWithoutWarning: boolean;
  orderMetrics: OrderLogisticsMetrics;
  projectedKoli: number;
  maxKoli: number;
  projectedWeightKg: number;
  maxWeightKg: number;
  projectedVolumeM3: number;
  maxVolumeM3: number;
  storeWindow: string;
  fleetWindow: string;
  warnings: string[];
}

export interface DriverFleetCostOtifStat {
  driverName: string;
  manifestCount: number;
  completedCount: number;
  totalDoCount: number;
  totalTripCost: number;
  totalCrewMealCost: number;
  avgCostToServePerDo: number;
  otifPassedCount: number;
  otifPercent: number;
}

export interface FleetAggregateKpiSummary {
  totalManifests: number;
  activeManifests: number;
  completedManifests: number;
  totalDoCount: number;
  totalTripCost: number;
  totalCrewMealCost: number;
  avgCostToServePerDo: number;
  otifPassedCount: number;
  otifPercent: number;
  byDriver: Record<string, DriverFleetCostOtifStat>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const emitManifestsUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_FLEET_MANIFESTS_UPDATED_EVENT));
  }
};

export const getVehicleMaxWeightKg = (armada: ArmadaItem): number => {
  if (armada.maxWeightKg && armada.maxWeightKg > 0) return armada.maxWeightKg;
  const v = (armada.vehicleType || '').toLowerCase();
  if (v.includes('canter') || v.includes('truk')) return 3500;
  if (v.includes('gran max') || v.includes('granmax')) return 1250;
  if (v.includes('carry') || v.includes('pickup')) return 1000;
  if (v.includes('viar') || v.includes('motor') || v.includes('roda')) return 500;
  return Math.round((armada.capacityKoli || armada.capacityGalon || 25) * 19);
};

export const getVehicleMaxVolumeM3 = (armada: ArmadaItem): number => {
  if (armada.maxVolumeM3 && armada.maxVolumeM3 > 0) return armada.maxVolumeM3;
  const v = (armada.vehicleType || '').toLowerCase();
  if (v.includes('canter') || v.includes('truk')) return 14.0;
  if (v.includes('gran max') || v.includes('granmax')) return 6.2;
  if (v.includes('carry') || v.includes('pickup')) return 4.5;
  if (v.includes('viar') || v.includes('motor') || v.includes('roda')) return 1.8;
  return Number((((armada.capacityKoli || armada.capacityGalon || 25) * 0.045)).toFixed(2));
};

export const getVehicleDeliveryZone = (armada: ArmadaItem): string => {
  if (armada.deliveryZone && armada.deliveryZone.trim()) return armada.deliveryZone;
  const route = (armada.currentRoute || '').toLowerCase();
  if (route.includes('pettarani') || route.includes('barat') || route.includes('boulevard')) {
    return 'Zona Pengiriman Barat & Ruko Boulevard';
  }
  if (route.includes('veteran') || route.includes('timur') || route.includes('pasar')) {
    return 'Zona Pengiriman Timur & Pasar Induk';
  }
  if (route.includes('alauddin') || route.includes('gang') || route.includes('residensial')) {
    return 'Zona Pengiriman Gang & Residensial Selatan';
  }
  if (route.includes('grosir') || route.includes('pangkalan')) {
    return 'Zona Pengiriman Drop Pangkalan & Industri';
  }
  return 'Zona Pengiriman Selatan & Perumahan';
};

export const checkDocumentExpiryStatus = (
  docName: 'STNK' | 'KIR' | 'SIM',
  expiryDate?: string,
  referenceDate: Date = new Date()
): DocumentExpiryCheck => {
  if (!expiryDate || !expiryDate.trim()) {
    return {
      docName,
      expiryDate: undefined,
      status: 'MISSING',
      daysLeft: null,
      label: `${docName} belum diisi`,
    };
  }

  const parsed = new Date(`${expiryDate.trim()}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) {
    return {
      docName,
      expiryDate,
      status: 'MISSING',
      daysLeft: null,
      label: `${docName} format invalid (${expiryDate})`,
    };
  }

  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  ).getTime();
  const targetMidnight = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();

  const daysLeft = Math.round((targetMidnight - todayMidnight) / DAY_MS);

  if (daysLeft < 0) {
    return {
      docName,
      expiryDate,
      status: 'EXPIRED',
      daysLeft,
      label: `${docName} kedaluwarsa (${expiryDate}, lewat ${Math.abs(daysLeft)} hr)`,
    };
  }
  if (daysLeft <= 30) {
    return {
      docName,
      expiryDate,
      status: 'WARNING_SOON',
      daysLeft,
      label: `${docName} segera habis (${daysLeft} hr lagi · ${expiryDate})`,
    };
  }
  return {
    docName,
    expiryDate,
    status: 'VALID',
    daysLeft,
    label: `${docName} aktif s/d ${expiryDate}`,
  };
};

export const findMatchedDriverEmployee = (
  armada: ArmadaItem,
  employees: EmployeeItem[]
): EmployeeItem | undefined => {
  return employees.find((emp) => {
    if (namesMatchDriver(armada.driverName, emp.name)) return true;
    if (
      emp.assignedArmada &&
      armada.plateNumber &&
      emp.assignedArmada.toLowerCase().includes(armada.plateNumber.toLowerCase())
    ) {
      return true;
    }
    return false;
  });
};

export const checkFleetDocumentCompliance = (
  armada: ArmadaItem,
  employees: EmployeeItem[],
  referenceDate: Date = new Date()
): FleetDocumentComplianceResult => {
  const matchedDriver = findMatchedDriverEmployee(armada, employees);
  const stnk = checkDocumentExpiryStatus('STNK', armada.stnkExpiry, referenceDate);
  const kir = checkDocumentExpiryStatus('KIR', armada.kirExpiry, referenceDate);
  const sim = checkDocumentExpiryStatus(
    'SIM',
    matchedDriver?.driverLicenseExpiry,
    referenceDate
  );

  const lockReasons: string[] = [];
  if (armada.status === 'Servis' || isFleetPlateInService(armada.plateNumber)) {
    lockReasons.push('Servis / Bengkel');
  }
  if (stnk.status === 'EXPIRED') lockReasons.push(stnk.label);
  if (kir.status === 'EXPIRED') lockReasons.push(kir.label);
  if (sim.status === 'EXPIRED') lockReasons.push(sim.label);

  const isLocked = lockReasons.length > 0;
  const hasWarning =
    stnk.status === 'WARNING_SOON' ||
    kir.status === 'WARNING_SOON' ||
    sim.status === 'WARNING_SOON';

  const summaryText = isLocked
    ? `⛔ Penugasan Terkunci: ${lockReasons.join(' • ')}`
    : hasWarning
    ? '⚠️ Dokumen mendekati jatuh tempo'
    : '✓ STNK, KIR & SIM Aktif';

  return {
    isLocked,
    hasWarning,
    matchedDriver,
    stnk,
    kir,
    sim,
    lockReasons,
    summaryText,
  };
};

export const inferSalesRouteFromOrder = (
  order: OrderItem,
  outlets: DistOutletProfile[] = []
): string => {
  if (order.salesRoute && order.salesRoute.trim()) return order.salesRoute;
  const matchedOutlet = outlets.find(
    (o) => o.storeName.toLowerCase() === order.customerName.toLowerCase()
  );
  if (matchedOutlet?.route) {
    return `Rute Sales (${matchedOutlet.route})`;
  }
  const addr = `${order.deliveryAddress || ''} ${order.residentialDetail || ''} ${order.customerName || ''}`.toLowerCase();
  if (addr.includes('pettarani') || addr.includes('boulevard')) {
    return SALES_ROUTES_MASTER[0];
  }
  if (addr.includes('veteran') || addr.includes('pasar')) {
    return SALES_ROUTES_MASTER[1];
  }
  if (addr.includes('panakkukang') || addr.includes('pengayoman')) {
    return SALES_ROUTES_MASTER[2];
  }
  if (addr.includes('alauddin') || addr.includes('unismuh') || addr.includes('perumahan')) {
    return SALES_ROUTES_MASTER[3];
  }
  return SALES_ROUTES_MASTER[4];
};

export const inferDeliveryZoneFromOrder = (
  order: OrderItem,
  armada?: ArmadaItem
): string => {
  if (order.deliveryZone && order.deliveryZone.trim()) return order.deliveryZone;
  if (armada) return getVehicleDeliveryZone(armada);
  const addr = `${order.deliveryAddress || ''} ${order.residentialDetail || ''}`.toLowerCase();
  if (addr.includes('pettarani') || addr.includes('boulevard')) return FLEET_DELIVERY_ZONES[0];
  if (addr.includes('veteran') || addr.includes('pasar')) return FLEET_DELIVERY_ZONES[1];
  if (addr.includes('alauddin') || addr.includes('gang')) return FLEET_DELIVERY_ZONES[4];
  return FLEET_DELIVERY_ZONES[2];
};

export const inferStoreOpeningHours = (
  order: OrderItem,
  outlets: DistOutletProfile[] = []
): string => {
  if (order.storeOpeningHours && order.storeOpeningHours.trim()) return order.storeOpeningHours;
  const matchedOutlet = outlets.find(
    (o) => o.storeName.toLowerCase() === order.customerName.toLowerCase()
  );
  const custText = `${order.customerName} ${order.customerType} ${matchedOutlet?.tier || ''}`.toLowerCase();
  if (custText.includes('horeka') || custText.includes('resto') || custText.includes('cafe') || custText.includes('hotel')) {
    return '10:00 - 21:00 WIB';
  }
  if (custText.includes('pasar') || custText.includes('warung')) {
    return '06:00 - 15:00 WIB';
  }
  if (custText.includes('grosir') || custText.includes('pangkalan') || custText.includes('agen')) {
    return '07:00 - 17:00 WIB';
  }
  return '08:00 - 18:00 WIB';
};

const parseWindowToMinutes = (windowStr: string): { start: number; end: number } | null => {
  const matches = windowStr.match(/(\d{1,2})[:.](\d{2})/g);
  if (!matches || matches.length === 0) return null;
  const toMin = (hhmm: string) => {
    const [hStr, mStr] = hhmm.replace('.', ':').split(':');
    return (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
  };
  const start = toMin(matches[0]);
  const end = matches.length > 1 ? toMin(matches[1]) : start + 60;
  return { start, end };
};

export const checkStoreOpeningHourFit = (
  storeWindow: string,
  fleetWindow: string = '07:00 - 17:00 WIB',
  orderEtaTime?: string
): { fits: boolean; warningMessage?: string } => {
  const storeParsed = parseWindowToMinutes(storeWindow);
  const fleetParsed = parseWindowToMinutes(fleetWindow);
  if (!storeParsed || !fleetParsed) return { fits: true };

  // If order specifies an explicit ETA like "19:30 WIB"
  if (orderEtaTime) {
    const etaParsed = parseWindowToMinutes(orderEtaTime);
    if (etaParsed && (etaParsed.start < storeParsed.start || etaParsed.start > storeParsed.end)) {
      return {
        fits: false,
        warningMessage: `ETA ${orderEtaTime} di luar jam buka toko (${storeWindow})`,
      };
    }
  }

  // Check overlap between fleet shift and store window
  const overlapStart = Math.max(storeParsed.start, fleetParsed.start);
  const overlapEnd = Math.min(storeParsed.end, fleetParsed.end);
  if (overlapEnd - overlapStart < 60) {
    return {
      fits: false,
      warningMessage: `Jam operasional armada (${fleetWindow}) kurang sinkron dengan jam buka toko (${storeWindow})`,
    };
  }
  return { fits: true };
};

export const estimateOrderLogisticsMetrics = (
  order: OrderItem,
  products: ProductMasterItem[] = [],
  outlets: DistOutletProfile[] = [],
  armada?: ArmadaItem
): OrderLogisticsMetrics => {
  const lineUnits = (order.orderItems || []).reduce((sum, l) => sum + (l.qty || 0), 0);
  const totalKoli = Math.max(1, order.totalKoli || order.totalGalon || lineUnits || 1);

  let estimatedWeightKg = 0;
  let estimatedVolumeM3 = 0;

  if (order.orderItems && order.orderItems.length > 0) {
    order.orderItems.forEach((line) => {
      const qty = Math.max(0, line.qty || 0);
      const matched = products.find((p) => p.id === line.productId);
      const nameLower = `${line.productName} ${matched?.category || ''}`.toLowerCase();
      if (nameLower.includes('galon') || nameLower.includes('19l')) {
        estimatedWeightKg += qty * 19.5;
        estimatedVolumeM3 += qty * 0.044;
      } else if (nameLower.includes('minyak') || nameLower.includes('beras') || nameLower.includes('gula')) {
        estimatedWeightKg += qty * 14.0;
        estimatedVolumeM3 += qty * 0.032;
      } else if (nameLower.includes('cup') || nameLower.includes('gelas') || nameLower.includes('botol')) {
        estimatedWeightKg += qty * 12.5;
        estimatedVolumeM3 += qty * 0.038;
      } else {
        estimatedWeightKg += qty * 15.0;
        estimatedVolumeM3 += qty * 0.04;
      }
    });
  }

  if (estimatedWeightKg <= 0) {
    estimatedWeightKg = Math.round(totalKoli * 17.5);
  } else {
    estimatedWeightKg = Math.round(estimatedWeightKg);
  }

  if (estimatedVolumeM3 <= 0) {
    estimatedVolumeM3 = Number((totalKoli * 0.042).toFixed(2));
  } else {
    estimatedVolumeM3 = Number(estimatedVolumeM3.toFixed(2));
  }

  return {
    totalKoli,
    estimatedWeightKg,
    estimatedVolumeM3,
    salesRoute: inferSalesRouteFromOrder(order, outlets),
    deliveryZone: inferDeliveryZoneFromOrder(order, armada),
    storeOpeningHours: inferStoreOpeningHours(order, outlets),
  };
};

export const evaluateDispatchCapacityAndWindow = (
  armada: ArmadaItem,
  order: OrderItem,
  outlets: DistOutletProfile[] = [],
  products: ProductMasterItem[] = []
): DispatchCapacityAndWindowCheck => {
  const orderMetrics = estimateOrderLogisticsMetrics(order, products, outlets, armada);
  const currentKoli = armada.currentLoadKoli ?? armada.currentLoad ?? 0;
  const currentWeightKg = Math.round(currentKoli * 17.5);
  const currentVolumeM3 = Number((currentKoli * 0.042).toFixed(2));

  const maxKoli = armada.capacityKoli || armada.capacityGalon || 25;
  const maxWeightKg = getVehicleMaxWeightKg(armada);
  const maxVolumeM3 = getVehicleMaxVolumeM3(armada);

  const projectedKoli = currentKoli + orderMetrics.totalKoli;
  const projectedWeightKg = currentWeightKg + orderMetrics.estimatedWeightKg;
  const projectedVolumeM3 = Number((currentVolumeM3 + orderMetrics.estimatedVolumeM3).toFixed(2));

  const koliOk = projectedKoli <= maxKoli;
  const weightOk = projectedWeightKg <= maxWeightKg;
  const volumeOk = projectedVolumeM3 <= maxVolumeM3;

  const fleetWindow = armada.operatingWindow || '07:00 - 17:00 WIB';
  const windowFit = checkStoreOpeningHourFit(
    orderMetrics.storeOpeningHours,
    fleetWindow,
    order.time
  );

  const warnings: string[] = [];
  if (!koliOk) {
    warnings.push(`Over Koli (${projectedKoli}/${maxKoli} Koli)`);
  }
  if (!weightOk) {
    warnings.push(`Over Berat (${projectedWeightKg.toLocaleString('id-ID')}/${maxWeightKg.toLocaleString('id-ID')} Kg)`);
  }
  if (!volumeOk) {
    warnings.push(`Over Volume (${projectedVolumeM3}/${maxVolumeM3} m³)`);
  }
  if (!windowFit.fits && windowFit.warningMessage) {
    warnings.push(windowFit.warningMessage);
  }

  return {
    weightOk,
    volumeOk,
    koliOk,
    openingHoursOk: windowFit.fits,
    canLoadWithoutWarning: warnings.length === 0,
    orderMetrics,
    projectedKoli,
    maxKoli,
    projectedWeightKg,
    maxWeightKg,
    projectedVolumeM3,
    maxVolumeM3,
    storeWindow: orderMetrics.storeOpeningHours,
    fleetWindow,
    warnings,
  };
};

export const mapTripStatusToArmadaStatus = (
  tripStatus: TripLifecycleStatus
): ArmadaItem['status'] => {
  if (tripStatus === 'Loading') return 'Siap Muat';
  if (tripStatus === 'Departed' || tripStatus === 'Arrived' || tripStatus === 'Unloading') {
    return 'Dalam Pengantaran';
  }
  return 'Selesai Rute';
};

export const INITIAL_DIST_FLEET_MANIFESTS: DistFleetManifest[] = [];

let cachedManifestsMem: DistFleetManifest[] | null = null;

const isLegacyDummyManifest = (item: DistFleetManifest): boolean =>
  LEGACY_DUMMY_MANIFEST_IDS.has(item.id) ||
  Boolean(item.client_transaction_uuid?.startsWith('seed-'));

const readLocalManifests = (): DistFleetManifest[] => {
  purgeLegacyFleetCache();
  try {
    const raw = localStorage.getItem(FLEET_MANIFESTS_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as DistFleetManifest[]).filter((m) => !isLegacyDummyManifest(m));
  } catch {
    return [];
  }
};

const writeLocalManifests = (items: DistFleetManifest[]): void => {
  cachedManifestsMem = items;
  try {
    localStorage.setItem(FLEET_MANIFESTS_LS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota
  }
};

export const getCachedFleetManifestsSync = (): DistFleetManifest[] => {
  purgeLegacyFleetCache();
  if (cachedManifestsMem) {
    return cachedManifestsMem.filter((m) => !isLegacyDummyManifest(m));
  }
  const fromLs = readLocalManifests();
  cachedManifestsMem = fromLs;
  return fromLs;
};

export const clearFleetManifestsStore = (): void => {
  cachedManifestsMem = [];
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(FLEET_MANIFESTS_LS_KEY);
      localStorage.removeItem(LEGACY_FLEET_MANIFESTS_LS_KEY);
    }
  } catch {}
  emitManifestsUpdated();
};

export const seedFleetManifestsSimulation = async (): Promise<void> => {
  writeLocalManifests([]);
  emitManifestsUpdated();
};

export const loadFleetManifests = async (): Promise<DistFleetManifest[]> => {
  purgeLegacyFleetCache();
  try {
    const idbRows = (await distIndexedDB.getAllRecords('dist_fleet_manifests')) as DistFleetManifest[];
    if (Array.isArray(idbRows) && idbRows.length > 0) {
      const legacyRows = idbRows.filter(isLegacyDummyManifest);
      for (const old of legacyRows) {
        if (old.id) {
          await distIndexedDB.deleteRecord('dist_fleet_manifests', old.id);
        }
      }
      const cleanRows = idbRows
        .filter((m) => !isLegacyDummyManifest(m))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      writeLocalManifests(cleanRows);
      return cleanRows;
    }
  } catch {
    // fallback to clean local cache
  }

  const fromLs = readLocalManifests();
  writeLocalManifests(fromLs);
  return fromLs;
};

const persistAllManifests = async (
  manifests: DistFleetManifest[],
  updatedIds?: string[]
): Promise<DistFleetManifest[]> => {
  writeLocalManifests(manifests);
  const targets = updatedIds
    ? manifests.filter((m) => updatedIds.includes(m.id))
    : manifests;
  for (const m of targets) {
    await distIndexedDB.saveRecord('dist_fleet_manifests', m);
  }
  emitManifestsUpdated();
  return manifests;
};

export const recordFleetAuditLog = async (params: {
  actor: string;
  action: string;
  targetId: string;
  details: string;
}): Promise<void> => {
  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-FLT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actor: params.actor,
    action: params.action,
    target_id: params.targetId,
    details: params.details,
    created_at: new Date().toISOString(),
  });
};

export const upsertManifestFromDispatch = async (params: {
  order: OrderItem;
  armada: ArmadaItem;
  driverEmployee?: EmployeeItem;
  outlets?: DistOutletProfile[];
  products?: ProductMasterItem[];
  actor?: string;
}): Promise<{ manifests: DistFleetManifest[]; manifest: DistFleetManifest }> => {
  const { order, armada, driverEmployee, outlets = [], products = [], actor = 'Kepala Gudang' } = params;
  const currentList = await loadFleetManifests();
  const check = evaluateDispatchCapacityAndWindow(armada, order, outlets, products);

  const existingActiveIdx = currentList.findIndex(
    (m) => m.vehicle_id === armada.id && m.trip_status !== 'Completed'
  );

  const doCode = order.doNumber || `DO-${order.id.replace('ORD-', '')}`;
  const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  let savedManifest: DistFleetManifest;
  let nextList: DistFleetManifest[];

  if (existingActiveIdx >= 0) {
    const prev = currentList[existingActiveIdx];
    const nextDoIds = prev.do_ids.includes(doCode) ? prev.do_ids : [...prev.do_ids, doCode];
    const doAdded = !prev.do_ids.includes(doCode);
    const nextKoli = prev.total_koli + (doAdded ? check.orderMetrics.totalKoli : 0);
    const nextWeight = prev.total_weight_kg + (doAdded ? check.orderMetrics.estimatedWeightKg : 0);
    const nextVol = Number((prev.total_volume_m3 + (doAdded ? check.orderMetrics.estimatedVolumeM3 : 0)).toFixed(2));
    const nextDoCount = Math.max(1, nextDoIds.length);
    const nextCostPerDo = Math.round(prev.total_trip_cost / nextDoCount);
    const nextWarnings = Array.from(new Set([...prev.store_window_warnings, ...check.warnings]));

    savedManifest = {
      ...prev,
      do_ids: nextDoIds,
      do_count: nextDoCount,
      total_koli: nextKoli,
      total_weight_kg: nextWeight,
      total_volume_m3: nextVol,
      store_opening_windows: Array.from(
        new Set([...prev.store_opening_windows, check.storeWindow])
      ),
      store_window_warnings: nextWarnings,
      cost_to_serve_per_do: nextCostPerDo,
      manifest_summary: `${nextDoCount} DO • ${check.orderMetrics.deliveryZone}`,
      trip_status: prev.trip_status === 'Loading' ? 'Departed' : prev.trip_status,
      status: prev.trip_status === 'Loading' ? 'Departed' : prev.status,
      departed_at: prev.departed_at || nowStr,
      version_number: (prev.version_number || 1) + 1,
      updated_at: new Date().toISOString(),
    };
    nextList = currentList.map((m, idx) => (idx === existingActiveIdx ? savedManifest : m));
  } else {
    const mealBase = driverEmployee?.mealAllowanceDaily ?? 25000;
    const isViar = armada.vehicleType.toLowerCase().includes('viar') || armada.vehicleType.toLowerCase().includes('motor');
    const tripCosts: TripExpenseBreakdown = {
      bbm: isViar ? 25000 : 75000,
      tol: isViar ? 0 : 12000,
      parkir: 5000,
      uang_makan_kru: mealBase + (isViar ? 0 : 20000),
    };
    const totalTripCost =
      tripCosts.bbm + tripCosts.tol + tripCosts.parkir + tripCosts.uang_makan_kru;

    savedManifest = {
      id: `MNF-${new Date().getFullYear()}-${String(currentList.length + 1).padStart(3, '0')}`,
      vehicle_id: armada.id,
      plate_number: armada.plateNumber,
      vehicle_type: armada.vehicleType,
      driver_id: driverEmployee?.id,
      driver_name: driverEmployee?.name || armada.driverName,
      manifest_summary: `1 DO • ${check.orderMetrics.deliveryZone} (${order.customerName})`,
      sales_route: check.orderMetrics.salesRoute,
      delivery_zone: check.orderMetrics.deliveryZone,
      do_ids: [doCode],
      do_count: 1,
      total_koli: check.orderMetrics.totalKoli,
      total_weight_kg: check.orderMetrics.estimatedWeightKg,
      total_volume_m3: check.orderMetrics.estimatedVolumeM3,
      max_koli: check.maxKoli,
      max_weight_kg: check.maxWeightKg,
      max_volume_m3: check.maxVolumeM3,
      store_opening_windows: [check.storeWindow],
      store_window_warnings: check.warnings,
      trip_status: 'Departed',
      status: 'Departed',
      trip_costs: tripCosts,
      total_trip_cost: totalTripCost,
      cost_to_serve_per_do: totalTripCost,
      scheduled_arrival_window: check.storeWindow,
      departed_at: nowStr,
      on_time_flag: check.openingHoursOk,
      in_full_flag: !order.isShortShipped,
      otif_passed: check.openingHoursOk && !order.isShortShipped,
      created_at: new Date().toISOString(),
    };
    nextList = [savedManifest, ...currentList];
  }

  await persistAllManifests(nextList, [savedManifest.id]);
  await recordFleetAuditLog({
    actor,
    action: 'DISPATCH_FLEET_MANIFEST',
    targetId: savedManifest.id,
    details: `Manifest ${savedManifest.id} (${armada.plateNumber}) disiapkan untuk ${doCode}. Rute Sales: ${savedManifest.sales_route} -> Zona Armada: ${savedManifest.delivery_zone}.`,
  });

  return { manifests: nextList, manifest: savedManifest };
};

export const advanceManifestTripStatus = async (params: {
  manifestId: string;
  nextStatus: TripLifecycleStatus;
  onTimeFlag?: boolean;
  inFullFlag?: boolean;
  actor?: string;
}): Promise<{ manifests: DistFleetManifest[]; updated: DistFleetManifest | null }> => {
  const { manifestId, nextStatus, onTimeFlag, inFullFlag, actor = 'Kepala Gudang' } = params;
  const list = await loadFleetManifests();
  const target = list.find((m) => m.id === manifestId);
  if (!target) return { manifests: list, updated: null };

  const nowTime =
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  const nextOnTime = onTimeFlag ?? target.on_time_flag;
  const nextInFull = inFullFlag ?? target.in_full_flag;

  const updated: DistFleetManifest = {
    ...target,
    trip_status: nextStatus,
    status: nextStatus,
    departed_at:
      nextStatus === 'Departed' && !target.departed_at ? nowTime : target.departed_at,
    arrived_at:
      nextStatus === 'Arrived' && !target.arrived_at ? nowTime : target.arrived_at,
    unloading_at:
      nextStatus === 'Unloading' && !target.unloading_at ? nowTime : target.unloading_at,
    actual_completed_at:
      nextStatus === 'Completed' ? nowTime : target.actual_completed_at,
    on_time_flag: nextOnTime,
    in_full_flag: nextInFull,
    otif_passed: nextOnTime && nextInFull,
    version_number: (target.version_number || 1) + 1,
    updated_at: new Date().toISOString(),
  };

  const nextList = list.map((m) => (m.id === manifestId ? updated : m));
  await persistAllManifests(nextList, [manifestId]);
  await recordFleetAuditLog({
    actor,
    action: 'TRIP_STATUS_CHANGED',
    targetId: manifestId,
    details: `Manifest ${manifestId} (${updated.plate_number}) berstatus ${nextStatus} • OTIF: ${updated.otif_passed ? 'PASS' : 'MISS'}`,
  });
  return { manifests: nextList, updated };
};

export const updateManifestTripCosts = async (params: {
  manifestId: string;
  tripCosts: TripExpenseBreakdown;
  doCount?: number;
  onTimeFlag?: boolean;
  inFullFlag?: boolean;
  salesRoute?: string;
  deliveryZone?: string;
  actor?: string;
}): Promise<{ manifests: DistFleetManifest[]; updated: DistFleetManifest | null }> => {
  const {
    manifestId,
    tripCosts,
    doCount,
    onTimeFlag,
    inFullFlag,
    salesRoute,
    deliveryZone,
    actor = 'Kepala Gudang / HRD',
  } = params;
  const list = await loadFleetManifests();
  const target = list.find((m) => m.id === manifestId);
  if (!target) return { manifests: list, updated: null };

  const cleanCosts: TripExpenseBreakdown = {
    bbm: Math.max(0, Math.round(tripCosts.bbm || 0)),
    tol: Math.max(0, Math.round(tripCosts.tol || 0)),
    parkir: Math.max(0, Math.round(tripCosts.parkir || 0)),
    uang_makan_kru: Math.max(0, Math.round(tripCosts.uang_makan_kru || 0)),
  };
  const totalTripCost =
    cleanCosts.bbm + cleanCosts.tol + cleanCosts.parkir + cleanCosts.uang_makan_kru;
  const effDoCount = Math.max(1, Math.round(doCount ?? target.do_count ?? 1));
  const costToServePerDo = Math.round(totalTripCost / effDoCount);
  const nextOnTime = onTimeFlag ?? target.on_time_flag;
  const nextInFull = inFullFlag ?? target.in_full_flag;

  const updated: DistFleetManifest = {
    ...target,
    do_count: effDoCount,
    sales_route: salesRoute ?? target.sales_route,
    delivery_zone: deliveryZone ?? target.delivery_zone,
    trip_costs: cleanCosts,
    total_trip_cost: totalTripCost,
    cost_to_serve_per_do: costToServePerDo,
    on_time_flag: nextOnTime,
    in_full_flag: nextInFull,
    otif_passed: nextOnTime && nextInFull,
    version_number: (target.version_number || 1) + 1,
    updated_at: new Date().toISOString(),
  };

  const nextList = list.map((m) => (m.id === manifestId ? updated : m));
  await persistAllManifests(nextList, [manifestId]);
  await recordFleetAuditLog({
    actor,
    action: 'TRIP_COST_UPDATED',
    targetId: manifestId,
    details: `Biaya trip ${manifestId}: Total Rp ${totalTripCost.toLocaleString('id-ID')} (${effDoCount} DO) = Cost-to-Serve Rp ${costToServePerDo.toLocaleString('id-ID')}/DO • OTIF ${updated.otif_passed ? 'PASS' : 'MISS'}`,
  });

  return { manifests: nextList, updated };
};

export const markManifestShortShipInFullStatus = async (
  orderId: string,
  isShortShipped: boolean
): Promise<DistFleetManifest[]> => {
  const list = await loadFleetManifests();
  const doCode = `DO-${orderId.replace('ORD-', '')}`;
  let changed = false;
  const updatedIds: string[] = [];

  const nextList = list.map((m) => {
    if (!m.do_ids.includes(orderId) && !m.do_ids.includes(doCode)) return m;
    changed = true;
    updatedIds.push(m.id);
    const nextInFull = !isShortShipped;
    return {
      ...m,
      in_full_flag: nextInFull,
      otif_passed: m.on_time_flag && nextInFull,
      updated_at: new Date().toISOString(),
    };
  });

  if (!changed) return list;
  return persistAllManifests(nextList, updatedIds);
};

export const computeFleetCostToServeAndOtif = (
  manifests: DistFleetManifest[]
): FleetAggregateKpiSummary => {
  let totalTripCost = 0;
  let totalCrewMealCost = 0;
  let totalDoCount = 0;
  let completedManifests = 0;
  let otifPassedCount = 0;
  let activeManifests = 0;
  const byDriver: Record<string, DriverFleetCostOtifStat> = {};

  manifests.forEach((m) => {
    const cost = m.total_trip_cost || 0;
    const meal = m.trip_costs?.uang_makan_kru || 0;
    const dos = Math.max(1, m.do_count || 1);
    totalTripCost += cost;
    totalCrewMealCost += meal;
    totalDoCount += dos;

    const isDone = m.trip_status === 'Completed';
    if (isDone) completedManifests += 1;
    else activeManifests += 1;

    if (m.otif_passed) otifPassedCount += 1;

    const key = m.driver_name || 'Driver';
    if (!byDriver[key]) {
      byDriver[key] = {
        driverName: key,
        manifestCount: 0,
        completedCount: 0,
        totalDoCount: 0,
        totalTripCost: 0,
        totalCrewMealCost: 0,
        avgCostToServePerDo: 0,
        otifPassedCount: 0,
        otifPercent: 100,
      };
    }
    const stat = byDriver[key];
    stat.manifestCount += 1;
    if (isDone) stat.completedCount += 1;
    stat.totalDoCount += dos;
    stat.totalTripCost += cost;
    stat.totalCrewMealCost += meal;
    if (m.otif_passed) stat.otifPassedCount += 1;
    stat.avgCostToServePerDo = Math.round(stat.totalTripCost / Math.max(1, stat.totalDoCount));
    stat.otifPercent = Math.round((stat.otifPassedCount / Math.max(1, stat.manifestCount)) * 100);
  });

  const avgCostToServePerDo =
    totalDoCount > 0 ? Math.round(totalTripCost / totalDoCount) : 0;
  const otifPercent =
    manifests.length > 0
      ? Math.round((otifPassedCount / manifests.length) * 100)
      : 0;

  return {
    totalManifests: manifests.length,
    activeManifests,
    completedManifests,
    totalDoCount,
    totalTripCost,
    totalCrewMealCost,
    avgCostToServePerDo,
    otifPassedCount,
    otifPercent,
    byDriver,
  };
};

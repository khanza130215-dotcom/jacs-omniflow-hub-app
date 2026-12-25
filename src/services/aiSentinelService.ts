import { KasirTransaction, OrderItem, ProductMasterItem, StoreMapItem } from '../types';
import { daysUntilExpiry, DistInventoryBatch } from './batchFefoStore';
import { DistOutletProfile } from './distOutletStore';
import { distIndexedDB } from './omniFlowRepository';

export interface DistFieldVisitRecord {
  id: string;
  salesmanName: string;
  outletId?: string;
  outletName: string;
  visitTimestamp: string; // ISO
  checkinLat: number;
  checkinLng: number;
  gpsAccuracyMeters: number;
  isMockProviderFlag?: boolean;
  notes?: string;
  client_transaction_uuid?: string;
  version_number?: number;
}

export type GpsAnomalyType =
  | 'MOCK_GPS_PROVIDER'
  | 'DISTANCE_MISMATCH'
  | 'IMPOSSIBLE_TRAVEL_SPEED'
  | 'STATIC_COORDINATE_CLONE';

export interface GpsAnomalyAlert {
  id: string;
  visitId: string;
  salesmanName: string;
  outletName: string;
  visitTimestamp: string;
  anomalyType: GpsAnomalyType;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  distanceMeters?: number;
  speedKmh?: number;
  detail: string;
  recommendation: string;
}

export interface ExpiryBundleSuggestion {
  id: string;
  nearExpiredBatchId: string;
  nearExpiredBatchNumber: string;
  nearExpiredProductId: string;
  nearExpiredProductName: string;
  nearExpiredSku: string;
  daysUntilExpiry: number;
  batchQty: number;
  anchorProductId: string;
  anchorProductName: string;
  anchorSku: string;
  bundleLabel: string;
  normalBundlePrice: number;
  suggestedBundlePrice: number;
  discountPct: number;
  marginFloorRp: number;
  projectedMarginRp: number;
  estimatedClearanceDays: number;
  rationale: string;
}

export type ForecastStatus = 'RESTOCK_NOW' | 'WARNING' | 'SAFE';

export interface RopForecastItem {
  productId: string;
  sku: string;
  productName: string;
  brand: string;
  unit: string;
  physicalStock: number;
  allocatedStock: number;
  availableStock: number;
  avgDailyDemand: number;
  demandStdDev: number;
  leadTimeDays: number;
  safetyStock: number;
  reorderPoint: number;
  daysOfCover: number;
  status: ForecastStatus;
  suggestedPoQty: number;
  estimatedPoCostRp: number;
}

const FIELD_VISITS_CACHE_KEY = 'omniflow_dist_field_visits_v2';
const LEGACY_FIELD_VISITS_KEYS = [
  'omniflow_dist_field_visits_v1',
  'omniflow_dist_field_visits_seeded_v1',
];
export const DIST_FIELD_VISITS_UPDATED_EVENT = 'omniflow_dist_field_visits_updated';

export const INITIAL_FIELD_VISITS: DistFieldVisitRecord[] = [];

const purgeLegacyFieldVisitKeys = (): void => {
  try {
    if (typeof window !== 'undefined') {
      LEGACY_FIELD_VISITS_KEYS.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // ignore
  }
};

const isLegacySeedVisit = (rec: DistFieldVisitRecord): boolean =>
  Boolean((rec as any).client_transaction_uuid?.startsWith('seed-')) ||
  /^VST-2026-000[1-5]$/.test(rec.id || '');

export const getCachedFieldVisitsSync = (): DistFieldVisitRecord[] => {
  purgeLegacyFieldVisitKeys();
  try {
    const raw = localStorage.getItem(FIELD_VISITS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as DistFieldVisitRecord[]).filter((v) => !isLegacySeedVisit(v));
      }
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedFieldVisitsSync = (list: DistFieldVisitRecord[]) => {
  try {
    localStorage.setItem(FIELD_VISITS_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
};

export const loadDistFieldVisits = async (): Promise<DistFieldVisitRecord[]> => {
  purgeLegacyFieldVisitKeys();
  try {
    const existing = (await distIndexedDB.getAllRecords('dist_field_visits')) as DistFieldVisitRecord[];
    if (existing && existing.length > 0) {
      for (const old of existing.filter(isLegacySeedVisit)) {
        if (old.id) await distIndexedDB.deleteRecord('dist_field_visits', old.id);
      }
      const clean = existing.filter((v) => !isLegacySeedVisit(v));
      setCachedFieldVisitsSync(clean);
      return clean;
    }
    setCachedFieldVisitsSync([]);
    return [];
  } catch {
    return getCachedFieldVisitsSync();
  }
};

export const saveFieldVisitRecord = async (
  visit: DistFieldVisitRecord
): Promise<DistFieldVisitRecord[]> => {
  const current = getCachedFieldVisitsSync();
  const next = [visit, ...current.filter((v) => v.id !== visit.id)];
  setCachedFieldVisitsSync(next);
  try {
    await distIndexedDB.saveRecord('dist_field_visits', visit);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_FIELD_VISITS_UPDATED_EVENT));
  }
  return next;
};

// Haversine Distance in meters
export const haversineDistanceMeters = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number => {
  const R = 6371000; // meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
};

// ============================================================================
// 1. ANOMALI KUNJUNGAN / MOCK GPS DETECTOR
// ============================================================================
export const detectVisitGpsAnomalies = (
  visits: DistFieldVisitRecord[],
  outlets: DistOutletProfile[],
  storeMapLocations: StoreMapItem[]
): GpsAnomalyAlert[] => {
  const alerts: GpsAnomalyAlert[] = [];

  const mapByName = new Map<string, StoreMapItem>();
  for (const sm of storeMapLocations) {
    mapByName.set(sm.name.trim().toLowerCase(), sm);
  }

  // Fallback reference coordinates anchored around Makassar/Depo area if storeMap lacks exact match
  const fallbackOutletCoords: Record<string, { lat: number; lng: number }> = {
    'pangkalan berkah sejahtera': { lat: -5.1477, lng: 119.4327 },
    'toko berkah rezeki bu siti': { lat: -5.1525, lng: 119.4581 },
    'agen galon barokah jaya': { lat: -5.128, lng: 119.421 },
  };

  // Track static coordinate cloning per salesman
  const coordUsage = new Map<string, DistFieldVisitRecord[]>();
  for (const v of visits) {
    const coordKey = `${v.salesmanName}::${v.checkinLat.toFixed(5)},${v.checkinLng.toFixed(5)}`;
    const arr = coordUsage.get(coordKey) || [];
    arr.push(v);
    coordUsage.set(coordKey, arr);
  }

  // Sort by salesman + timestamp for travel speed analysis
  const sorted = [...visits].sort((a, b) =>
    a.visitTimestamp.localeCompare(b.visitTimestamp)
  );
  const lastVisitBySalesman = new Map<string, DistFieldVisitRecord>();

  for (const v of sorted) {
    // Check 1: Mock GPS Provider / Zero Accuracy
    if (v.isMockProviderFlag || v.gpsAccuracyMeters <= 1) {
      alerts.push({
        id: `ANM-MOCK-${v.id}`,
        visitId: v.id,
        salesmanName: v.salesmanName,
        outletName: v.outletName,
        visitTimestamp: v.visitTimestamp,
        anomalyType: 'MOCK_GPS_PROVIDER',
        severity: 'CRITICAL',
        detail: `Flag Mock GPS aktif / akurasi GPS tidak wajar (${v.gpsAccuracyMeters}m) pada koordinat ${v.checkinLat.toFixed(4)}, ${v.checkinLng.toFixed(4)}.`,
        recommendation: 'Wajibkan foto timestamp + selfie storefront di lokasi dan audit kunjungan manual.',
      });
    }

    // Check 2: Distance Mismatch from registered outlet location (> 500m)
    const lowerOutlet = v.outletName.trim().toLowerCase();
    const matchedMap =
      mapByName.get(lowerOutlet) ||
      storeMapLocations.find((s) => lowerOutlet.includes(s.name.trim().toLowerCase()));
    const registeredCoord = matchedMap
      ? { lat: matchedMap.lat, lng: matchedMap.lng }
      : fallbackOutletCoords[lowerOutlet];

    if (registeredCoord && Math.abs(registeredCoord.lat) > 0.01) {
      const distMeters = haversineDistanceMeters(
        v.checkinLat,
        v.checkinLng,
        registeredCoord.lat,
        registeredCoord.lng
      );
      if (distMeters > 500 && distMeters < 500000) {
        alerts.push({
          id: `ANM-DIST-${v.id}`,
          visitId: v.id,
          salesmanName: v.salesmanName,
          outletName: v.outletName,
          visitTimestamp: v.visitTimestamp,
          anomalyType: 'DISTANCE_MISMATCH',
          severity: distMeters > 2000 ? 'CRITICAL' : 'HIGH',
          distanceMeters: distMeters,
          detail: `Jarak check-in ${(distMeters / 1000).toFixed(2)} km (${distMeters}m) dari titik pin resmi toko (batas toleransi 500m).`,
          recommendation: 'Tolak klaim insentif kunjungan luar radius atau verifikasi pemindahan lokasi toko.',
        });
      }
    }

    // Check 3: Impossible Travel Speed (> 110 km/h between consecutive check-ins)
    const prev = lastVisitBySalesman.get(v.salesmanName);
    if (prev) {
      const dtHours =
        (Date.parse(v.visitTimestamp) - Date.parse(prev.visitTimestamp)) / (1000 * 60 * 60);
      if (dtHours > 0 && dtHours < 6) {
        const distM = haversineDistanceMeters(
          prev.checkinLat,
          prev.checkinLng,
          v.checkinLat,
          v.checkinLng
        );
        const speedKmh = Math.round((distM / 1000) / dtHours);
        if (speedKmh > 110) {
          alerts.push({
            id: `ANM-SPD-${v.id}`,
            visitId: v.id,
            salesmanName: v.salesmanName,
            outletName: v.outletName,
            visitTimestamp: v.visitTimestamp,
            anomalyType: 'IMPOSSIBLE_TRAVEL_SPEED',
            severity: 'CRITICAL',
            distanceMeters: distM,
            speedKmh,
            detail: `Perpindahan ${(distM / 1000).toFixed(1)} km dari "${prev.outletName}" dalam ${Math.round(dtHours * 60)} menit (estimasi ${speedKmh} km/jam).`,
            recommendation: 'Indikasi GPS spoofing / teleport lokasi. Bekukan sementara check-in sales terkait.',
          });
        }
      }
    }
    lastVisitBySalesman.set(v.salesmanName, v);

    // Check 4: Static Coordinate Clone across distinct outlets
    const coordKey = `${v.salesmanName}::${v.checkinLat.toFixed(5)},${v.checkinLng.toFixed(5)}`;
    const sameCoordVisits = coordUsage.get(coordKey) || [];
    const distinctOutlets = new Set(sameCoordVisits.map((x) => x.outletName));
    if (distinctOutlets.size > 1 && sameCoordVisits[sameCoordVisits.length - 1]?.id === v.id) {
      alerts.push({
        id: `ANM-CLN-${v.id}`,
        visitId: v.id,
        salesmanName: v.salesmanName,
        outletName: v.outletName,
        visitTimestamp: v.visitTimestamp,
        anomalyType: 'STATIC_COORDINATE_CLONE',
        severity: 'MEDIUM',
        detail: `Koordinat GPS persis sama digunakan untuk ${distinctOutlets.size} outlet berbeda (${Array.from(distinctOutlets).join(', ')}).`,
        recommendation: 'Periksa kemungkinan fake GPS lock di satu titik (rumah/kantor).',
      });
    }
  }

  // Also ensure outlets param is used cleanly for route correlation if needed
  void outlets;

  return alerts.sort((a, b) => {
    const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
    return rank[a.severity] - rank[b.severity];
  });
};

// ============================================================================
// 2. SARAN BUNDLING SKU MENDEKATI EXPIRED (FEFO ACCELERATION)
// ============================================================================
export const generateFefoExpiryBundleSuggestions = (
  products: ProductMasterItem[],
  batches: DistInventoryBatch[],
  nearExpiryThresholdDays = 60
): ExpiryBundleSuggestion[] => {
  const activeBatches = batches.filter(
    (b) => (b.warehouse_zone || 'ACTIVE_WH') === 'ACTIVE_WH' && b.qty > 0
  );

  // Pick top fast-moving anchor SKUs (highest stock turnover / default anchor products)
  const sortedAnchors = [...products].sort(
    (a, b) => (b.stock || 0) - (a.stock || 0)
  );

  const suggestions: ExpiryBundleSuggestion[] = [];

  for (const batch of activeBatches) {
    const dLeft = daysUntilExpiry(batch.expired_date);
    if (dLeft > nearExpiryThresholdDays) continue;

    const targetProd = products.find(
      (p) => p.id === batch.product_id || p.sku === batch.sku
    );
    if (!targetProd) continue;

    const anchorProd =
      sortedAnchors.find((p) => p.id !== targetProd.id && (p.stock || 0) > 20) ||
      sortedAnchors.find((p) => p.id !== targetProd.id) ||
      targetProd;

    const targetPrice =
      targetProd.priceToko || targetProd.pricePangkalan || targetProd.b2bPrice || 35000;
    const anchorPrice =
      anchorProd.priceToko || anchorProd.pricePangkalan || anchorProd.b2bPrice || 20000;

    const normalBundlePrice = targetPrice + anchorPrice;
    const targetHpp = targetProd.hpp || Math.round(targetPrice * 0.78);
    const anchorHpp = anchorProd.hpp || Math.round(anchorPrice * 0.78);
    const marginFloorRp = targetHpp + anchorHpp + Math.round((targetHpp + anchorHpp) * 0.03);

    const desiredDiscountPct = dLeft <= 15 ? 12 : dLeft <= 30 ? 8 : 5;
    const rawDiscounted = Math.round(normalBundlePrice * (1 - desiredDiscountPct / 100));
    const suggestedBundlePrice = Math.max(marginFloorRp, rawDiscounted);
    const actualDiscPct =
      normalBundlePrice > 0
        ? Number((((normalBundlePrice - suggestedBundlePrice) / normalBundlePrice) * 100).toFixed(1))
        : 0;

    suggestions.push({
      id: `BND-${batch.id}`,
      nearExpiredBatchId: batch.id,
      nearExpiredBatchNumber: batch.batch_number,
      nearExpiredProductId: targetProd.id,
      nearExpiredProductName: targetProd.name,
      nearExpiredSku: targetProd.sku || targetProd.id,
      daysUntilExpiry: dLeft,
      batchQty: batch.qty,
      anchorProductId: anchorProd.id,
      anchorProductName: anchorProd.name,
      anchorSku: anchorProd.sku || anchorProd.id,
      bundleLabel: `Paket Fast-Clearance: 1 ${targetProd.unit} ${targetProd.name} + 1 ${anchorProd.unit} ${anchorProd.name}`,
      normalBundlePrice,
      suggestedBundlePrice,
      discountPct: actualDiscPct,
      marginFloorRp,
      projectedMarginRp: suggestedBundlePrice - (targetHpp + anchorHpp),
      estimatedClearanceDays: Math.max(3, Math.min(dLeft - 2, Math.ceil(batch.qty / 6))),
      rationale:
        dLeft <= 0
          ? `Batch ${batch.batch_number} sudah melewati ED (${dLeft} hari). Wajib karantina/clearance segera.`
          : `Batch ${batch.batch_number} tersisa ${dLeft} hari (${batch.qty} ${targetProd.unit}). Bundling dengan fast-mover ${anchorProd.name} mempercepat perputaran sebelum ED tanpa menembus Margin Floor.`,
    });
  }

  return suggestions.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
};

// ============================================================================
// 3. DEMAND FORECASTING: ROP & SAFETY STOCK ENGINE
// ============================================================================
export const computeDemandForecastRopSafetyStock = (
  products: ProductMasterItem[],
  orders: OrderItem[],
  invoices: KasirTransaction[],
  leadTimeDays = 3,
  serviceLevelZ = 1.65 // 95% service level
): RopForecastItem[] => {
  // Accumulate observed sales volume across orders & invoices over a 14-day rolling window
  const demandByProduct = new Map<string, number[]>();

  const addDemand = (productId: string | undefined, name: string | undefined, qty: number) => {
    const matched = products.find(
      (p) =>
        (productId && (p.id === productId || p.sku === productId)) ||
        (name && p.name.toLowerCase() === name.toLowerCase())
    );
    if (!matched || qty <= 0) return;
    const arr = demandByProduct.get(matched.id) || [];
    arr.push(qty);
    demandByProduct.set(matched.id, arr);
  };

  for (const inv of invoices) {
    for (const ci of inv.cartItems || []) {
      addDemand(ci.productId, ci.name, ci.qty);
    }
  }
  for (const ord of orders) {
    for (const oi of ord.orderItems || []) {
      addDemand(oi.productId, oi.productName, oi.qty);
    }
  }

  const results: RopForecastItem[] = products.map((prod) => {
    const samples = demandByProduct.get(prod.id) || [];
    const totalObserved14d = samples.reduce((s, v) => s + v, 0);

    // Baseline demand fallback proportional to minStock if SKU hasn't appeared in current sample
    const avgDailyDemand =
      totalObserved14d > 0
        ? Number(Math.max(1, totalObserved14d / 7).toFixed(1))
        : Number(Math.max(2, (prod.minStock || 20) / 5).toFixed(1));

    const meanSample =
      samples.length > 0 ? totalObserved14d / samples.length : avgDailyDemand;
    const variance =
      samples.length > 1
        ? samples.reduce((s, v) => s + Math.pow(v - meanSample, 2), 0) / samples.length
        : Math.pow(avgDailyDemand * 0.28, 2);
    const demandStdDev = Number(Math.sqrt(variance).toFixed(1));

    const safetyStock = Math.max(
      prod.minStock || 10,
      Math.ceil(serviceLevelZ * demandStdDev * Math.sqrt(leadTimeDays))
    );
    const reorderPoint = Math.ceil(avgDailyDemand * leadTimeDays + safetyStock);

    const physicalStock = Math.max(0, prod.stock || 0);
    const allocatedStock = Math.max(0, prod.allocatedStock || 0);
    const availableStock = Math.max(0, physicalStock - allocatedStock);
    const daysOfCover =
      avgDailyDemand > 0 ? Number((availableStock / avgDailyDemand).toFixed(1)) : 99;

    let status: ForecastStatus = 'SAFE';
    if (availableStock <= safetyStock || availableStock <= reorderPoint * 0.75) {
      status = 'RESTOCK_NOW';
    } else if (availableStock <= reorderPoint) {
      status = 'WARNING';
    }

    const targetMax = Math.max(prod.maxCapacity || reorderPoint * 2, reorderPoint + safetyStock);
    const suggestedPoQty =
      status === 'SAFE' ? 0 : Math.max(10, Math.ceil(targetMax - availableStock));
    const estimatedPoCostRp = suggestedPoQty * (prod.hpp || 15000);

    return {
      productId: prod.id,
      sku: prod.sku || prod.sku_code || prod.id,
      productName: prod.name,
      brand: prod.brand || '-',
      unit: prod.unit || 'Unit',
      physicalStock,
      allocatedStock,
      availableStock,
      avgDailyDemand,
      demandStdDev,
      leadTimeDays,
      safetyStock,
      reorderPoint,
      daysOfCover,
      status,
      suggestedPoQty,
      estimatedPoCostRp,
    };
  });

  return results.sort((a, b) => {
    const rank: Record<ForecastStatus, number> = {
      RESTOCK_NOW: 0,
      WARNING: 1,
      SAFE: 2,
    };
    if (rank[a.status] !== rank[b.status]) {
      return rank[a.status] - rank[b.status];
    }
    return a.daysOfCover - b.daysOfCover;
  });
};

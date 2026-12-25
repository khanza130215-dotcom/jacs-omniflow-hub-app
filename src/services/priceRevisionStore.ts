import { ProductMasterItem } from '../types';
import {
  DistOutletProfile,
  DistOutletTier,
  logDistAuditToStore,
  verifyCreditHoldOverridePin,
} from './distOutletStore';
import { distIndexedDB } from './omniFlowRepository';

export type PriceRevisionType = 'BULK_TIER' | 'OUTLET_OVERRIDE';
export type PriceAdjustmentMode = 'PERCENT' | 'FIXED_RP' | 'SET_EXACT';
export type PriceRevisionStatus = 'Applied' | 'Scheduled' | 'Blocked';
export type PriceTierTarget = DistOutletTier | 'ALL_TIERS';
export type DistributionCostMode = 'PERCENT_HPP' | 'FLAT_RP';

export interface DistPriceRevision {
  id: string;
  batchId: string;
  product_id: string;
  productName: string;
  sku: string;
  revisionType: PriceRevisionType;
  targetTier: PriceTierTarget;
  outletId?: string;
  outletCode?: string;
  outletName?: string;
  old_price: number;
  new_price: number;
  hpp: number;
  distributionCost: number;
  marginFloor: number;
  marginAfterRp: number;
  marginAfterPct: number;
  isBelowMarginFloor: boolean;
  overrideAuthorized: boolean;
  overrideActor?: string;
  overrideReason?: string;
  effective_date: string;
  status: PriceRevisionStatus;
  createdBy: string;
  notes?: string;
  client_transaction_uuid?: string;
  version_number?: number;
  created_at: string;
  updated_at?: string;
}

export interface DryRunPreviewRow {
  product: ProductMasterItem;
  oldPrice: number;
  newPrice: number;
  deltaRp: number;
  deltaPct: number;
  hpp: number;
  distributionCost: number;
  marginFloor: number;
  marginBeforeRp: number;
  marginAfterRp: number;
  marginAfterPct: number;
  violatesFloor: boolean;
  shortfallRp: number;
  estimatedVolumeUnits: number;
  estimatedMonthlyImpactRp: number;
}

export interface DryRunImpactSummary {
  rows: DryRunPreviewRow[];
  targetTier: PriceTierTarget;
  effectiveDate: string;
  totalSkus: number;
  changedSkus: number;
  violatingSkusCount: number;
  safeSkusCount: number;
  avgDeltaPct: number;
  estimatedMonthlyImpactRp: number;
  hasFloorViolation: boolean;
}

const PRICE_REVISION_CACHE_KEY = 'omniflow_dist_price_revisions_v2';
const LEGACY_PRICE_REVISION_CACHE_KEY = 'omniflow_dist_price_revisions_v1';
const LEGACY_DUMMY_REVISION_IDS = new Set(['PRC-REV-1001', 'PRC-REV-1002']);
export const DIST_PRICE_REVISIONS_UPDATED_EVENT = 'omniflow_dist_price_revisions_updated';

const todayIso = () => new Date().toISOString().slice(0, 10);

export const INITIAL_PRICE_REVISIONS: DistPriceRevision[] = [];

const purgeLegacyPriceRevCache = (): void => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(LEGACY_PRICE_REVISION_CACHE_KEY);
    }
  } catch {
    // ignore
  }
};

const isLegacyDummyRevision = (rev: DistPriceRevision): boolean =>
  LEGACY_DUMMY_REVISION_IDS.has(rev.id) ||
  Boolean((rev as any).client_transaction_uuid?.startsWith('seed-'));

const emitPriceRevisionsUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_PRICE_REVISIONS_UPDATED_EVENT));
  }
};

export const getCachedPriceRevisionsSync = (): DistPriceRevision[] => {
  purgeLegacyPriceRevCache();
  try {
    const raw = localStorage.getItem(PRICE_REVISION_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as DistPriceRevision[]).filter((r) => !isLegacyDummyRevision(r));
      }
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedPriceRevisionsSync = (items: DistPriceRevision[]) => {
  try {
    localStorage.setItem(PRICE_REVISION_CACHE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
};

export const loadPriceRevisionsFromStore = async (): Promise<DistPriceRevision[]> => {
  purgeLegacyPriceRevCache();
  try {
    const records = (await distIndexedDB.getAllRecords('dist_price_revisions')) as DistPriceRevision[];
    if (records && records.length > 0) {
      for (const old of records.filter(isLegacyDummyRevision)) {
        if (old.id) await distIndexedDB.deleteRecord('dist_price_revisions', old.id);
      }
      const sorted = records
        .filter((r) => !isLegacyDummyRevision(r))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setCachedPriceRevisionsSync(sorted);
      return sorted;
    }
    setCachedPriceRevisionsSync([]);
    return [];
  } catch {
    return getCachedPriceRevisionsSync();
  }
};

export const getProductPriceForDistTier = (
  product: ProductMasterItem,
  tier: PriceTierTarget
): number => {
  if (tier === 'Grosir Besar') {
    return product.pricePangkalan || product.b2bPrice || product.price_distributor || product.priceToko || 0;
  }
  if (tier === 'Semi-Grosir' || tier === 'Horeka') {
    return product.priceToko || product.b2bPrice || product.pricePangkalan || product.priceRetail || 0;
  }
  if (tier === 'Warung') {
    return product.priceRetail || product.priceToko || product.pricePangkalan || 0;
  }
  return product.priceToko || product.pricePangkalan || product.b2bPrice || product.priceRetail || 0;
};

export const computeDistributionCost = (
  product: ProductMasterItem,
  mode: DistributionCostMode,
  value: number
): number => {
  const hpp = Math.max(0, product.hpp || 0);
  if (mode === 'PERCENT_HPP') {
    return Math.round((hpp * Math.max(0, value)) / 100);
  }
  return Math.max(0, Math.round(value));
};

export const applyTierPriceToProduct = (
  product: ProductMasterItem,
  tier: PriceTierTarget,
  newPrice: number
): ProductMasterItem => {
  const rounded = Math.max(0, Math.round(newPrice));
  if (tier === 'Grosir Besar') {
    return {
      ...product,
      pricePangkalan: rounded,
      b2bPrice: rounded,
      price_distributor: rounded,
    };
  }
  if (tier === 'Semi-Grosir' || tier === 'Horeka') {
    return {
      ...product,
      priceToko: rounded,
    };
  }
  if (tier === 'Warung') {
    return {
      ...product,
      priceRetail: rounded,
    };
  }
  // ALL_TIERS: maintain proportional spread if shifting or direct assign
  const baseOld = getProductPriceForDistTier(product, 'Semi-Grosir') || 1;
  const ratio = rounded / baseOld;
  return {
    ...product,
    pricePangkalan: Math.round((product.pricePangkalan || rounded) * ratio),
    b2bPrice: Math.round((product.b2bPrice || product.pricePangkalan || rounded) * ratio),
    price_distributor: Math.round((product.price_distributor || product.pricePangkalan || rounded) * ratio),
    priceToko: rounded,
    priceRetail: Math.round((product.priceRetail || rounded) * ratio),
  };
};

export const buildBulkTierDryRunPreview = (params: {
  products: ProductMasterItem[];
  selectedProductIds: string[];
  targetTier: PriceTierTarget;
  adjustmentMode: PriceAdjustmentMode;
  adjustmentValue: number;
  distCostMode: DistributionCostMode;
  distCostValue: number;
  effectiveDate: string;
}): DryRunImpactSummary => {
  const {
    products,
    selectedProductIds,
    targetTier,
    adjustmentMode,
    adjustmentValue,
    distCostMode,
    distCostValue,
    effectiveDate,
  } = params;

  const targetProducts =
    selectedProductIds.length > 0
      ? products.filter((p) => selectedProductIds.includes(p.id))
      : products;

  const rows: DryRunPreviewRow[] = targetProducts.map((product) => {
    const oldPrice = getProductPriceForDistTier(product, targetTier);
    let newPrice = oldPrice;
    if (adjustmentMode === 'PERCENT') {
      newPrice = Math.max(0, Math.round(oldPrice * (1 + adjustmentValue / 100)));
    } else if (adjustmentMode === 'FIXED_RP') {
      newPrice = Math.max(0, Math.round(oldPrice + adjustmentValue));
    } else {
      newPrice = Math.max(0, Math.round(adjustmentValue));
    }

    const deltaRp = newPrice - oldPrice;
    const deltaPct = oldPrice > 0 ? Number(((deltaRp / oldPrice) * 100).toFixed(2)) : 0;
    const hpp = Math.max(0, product.hpp || 0);
    const distributionCost = computeDistributionCost(product, distCostMode, distCostValue);
    const marginFloor = hpp + distributionCost;
    const marginBeforeRp = oldPrice - marginFloor;
    const marginAfterRp = newPrice - marginFloor;
    const marginAfterPct = newPrice > 0 ? Number(((marginAfterRp / newPrice) * 100).toFixed(1)) : 0;
    const violatesFloor = newPrice < marginFloor;
    const shortfallRp = Math.max(0, marginFloor - newPrice);
    // Estimate monthly volume from stock turnover / MOQ for dry-run impact calculation
    const estimatedVolumeUnits = Math.max(20, Math.round((product.stock || 50) * 1.4));
    const estimatedMonthlyImpactRp = deltaRp * estimatedVolumeUnits;

    return {
      product,
      oldPrice,
      newPrice,
      deltaRp,
      deltaPct,
      hpp,
      distributionCost,
      marginFloor,
      marginBeforeRp,
      marginAfterRp,
      marginAfterPct,
      violatesFloor,
      shortfallRp,
      estimatedVolumeUnits,
      estimatedMonthlyImpactRp,
    };
  });

  const changedRows = rows.filter((r) => r.deltaRp !== 0);
  const violatingSkusCount = rows.filter((r) => r.violatesFloor).length;
  const safeSkusCount = rows.length - violatingSkusCount;
  const avgDeltaPct =
    rows.length > 0
      ? Number((rows.reduce((s, r) => s + r.deltaPct, 0) / rows.length).toFixed(2))
      : 0;
  const estimatedMonthlyImpactRp = rows.reduce((s, r) => s + r.estimatedMonthlyImpactRp, 0);

  return {
    rows,
    targetTier,
    effectiveDate,
    totalSkus: rows.length,
    changedSkus: changedRows.length,
    violatingSkusCount,
    safeSkusCount,
    avgDeltaPct,
    estimatedMonthlyImpactRp,
    hasFloorViolation: violatingSkusCount > 0,
  };
};

export interface RevisionCommitResult {
  ok: boolean;
  blockedByFloor?: boolean;
  error?: string;
  revisionsCreated: DistPriceRevision[];
  updatedProducts?: ProductMasterItem[];
  overrideActor?: string;
}

export const commitBulkTierPriceRevision = async (params: {
  dryRun: DryRunImpactSummary;
  allProducts: ProductMasterItem[];
  createdBy: string;
  notes?: string;
  pin?: string;
  overrideReason?: string;
}): Promise<RevisionCommitResult> => {
  const { dryRun, allProducts, createdBy, notes, pin, overrideReason } = params;
  const changedRows = dryRun.rows.filter((r) => r.deltaRp !== 0);
  if (changedRows.length === 0) {
    return {
      ok: false,
      error: 'Tidak ada perubahan harga dari harga saat ini.',
      revisionsCreated: [],
    };
  }

  let overrideAuthorized = false;
  let overrideActor: string | undefined;

  if (dryRun.hasFloorViolation) {
    if (!pin || !pin.trim()) {
      await logDistAuditToStore(
        createdBy,
        'PRICE_REVISION_BLOCKED',
        `Margin Floor Guardrail memblokir revisi massal tier ${dryRun.targetTier} (${dryRun.violatingSkusCount} SKU di bawah HPP + Biaya Distribusi).`,
        dryRun.targetTier
      );
      return {
        ok: false,
        blockedByFloor: true,
        error: `DIBLOKIR Margin Floor Guardrail: ${dryRun.violatingSkusCount} SKU berada di bawah batas aman (HPP + Biaya Distribusi). Masukkan PIN OWNER / SUPER ADMIN untuk otorisasi khusus.`,
        revisionsCreated: [],
      };
    }

    const verification = verifyCreditHoldOverridePin(pin);
    if (!verification.valid) {
      await logDistAuditToStore(
        createdBy,
        'PRICE_REVISION_OVERRIDE_DENIED',
        `Percobaan PIN otorisasi Margin Floor gagal untuk revisi massal tier ${dryRun.targetTier}.`,
        dryRun.targetTier
      );
      return {
        ok: false,
        blockedByFloor: true,
        error: '❌ PIN OWNER / SUPER ADMIN tidak valid! Revisi di bawah Margin Floor tetap diblokir.',
        revisionsCreated: [],
      };
    }

    overrideAuthorized = true;
    overrideActor = verification.actorLabel;
  }

  const today = todayIso();
  const isImmediate = !dryRun.effectiveDate || dryRun.effectiveDate <= today;
  const status: PriceRevisionStatus = isImmediate ? 'Applied' : 'Scheduled';
  const batchId = `BATCH-${Date.now().toString().slice(-6)}`;
  const existing = await loadPriceRevisionsFromStore();
  const createdList: DistPriceRevision[] = [];

  for (const row of changedRows) {
    const rev: DistPriceRevision = {
      id: `PRC-${Date.now().toString().slice(-5)}-${row.product.id}`,
      batchId,
      product_id: row.product.id,
      productName: row.product.name,
      sku: row.product.sku || row.product.id,
      revisionType: 'BULK_TIER',
      targetTier: dryRun.targetTier,
      old_price: row.oldPrice,
      new_price: row.newPrice,
      hpp: row.hpp,
      distributionCost: row.distributionCost,
      marginFloor: row.marginFloor,
      marginAfterRp: row.marginAfterRp,
      marginAfterPct: row.marginAfterPct,
      isBelowMarginFloor: row.violatesFloor,
      overrideAuthorized: row.violatesFloor ? overrideAuthorized : false,
      overrideActor: row.violatesFloor ? overrideActor : undefined,
      overrideReason: row.violatesFloor ? (overrideReason?.trim() || 'Otorisasi Margin Floor PIN Root') : undefined,
      effective_date: dryRun.effectiveDate || today,
      status,
      createdBy,
      notes: notes?.trim() || `Revisi massal tier ${dryRun.targetTier} (${changedRows.length} SKU)`,
      created_at: new Date().toISOString(),
    };
    await distIndexedDB.saveRecord('dist_price_revisions', rev);
    createdList.push(rev);
  }

  const nextRevisions = [...createdList, ...existing];
  setCachedPriceRevisionsSync(nextRevisions);
  emitPriceRevisionsUpdated();

  let updatedProducts: ProductMasterItem[] | undefined;
  if (isImmediate) {
    const rowMap = new Map(changedRows.map((r) => [r.product.id, r.newPrice]));
    updatedProducts = allProducts.map((p) => {
      const nextPrice = rowMap.get(p.id);
      if (nextPrice === undefined) return p;
      return applyTierPriceToProduct(p, dryRun.targetTier, nextPrice);
    });
  }

  await logDistAuditToStore(
    overrideActor || createdBy,
    overrideAuthorized ? 'PRICE_REVISION_FLOOR_OVERRIDE' : 'BULK_TIER_PRICE_REVISION',
    `Revisi harga massal tier ${dryRun.targetTier} (${createdList.length} SKU, status: ${status}, effective: ${dryRun.effectiveDate}, dampak estimasi/bln: Rp ${dryRun.estimatedMonthlyImpactRp.toLocaleString('id-ID')})${
      overrideAuthorized
        ? ` • OTORISASI KHUSUS DI BAWAH MARGIN FLOOR (${dryRun.violatingSkusCount} SKU). Alasan: ${overrideReason || 'Keputusan strategis'}`
        : ''
    }`,
    batchId
  );

  return {
    ok: true,
    revisionsCreated: createdList,
    updatedProducts,
    overrideActor,
  };
};

export const commitOutletPriceOverride = async (params: {
  outlet: DistOutletProfile;
  product: ProductMasterItem;
  newPrice: number;
  effectiveDate: string;
  distCostMode: DistributionCostMode;
  distCostValue: number;
  createdBy: string;
  notes?: string;
  pin?: string;
  overrideReason?: string;
}): Promise<RevisionCommitResult> => {
  const {
    outlet,
    product,
    newPrice,
    effectiveDate,
    distCostMode,
    distCostValue,
    createdBy,
    notes,
    pin,
    overrideReason,
  } = params;

  const oldPrice = getProductPriceForDistTier(product, outlet.tier);
  const hpp = Math.max(0, product.hpp || 0);
  const distributionCost = computeDistributionCost(product, distCostMode, distCostValue);
  const marginFloor = hpp + distributionCost;
  const violatesFloor = newPrice < marginFloor;

  let overrideAuthorized = false;
  let overrideActor: string | undefined;

  if (violatesFloor) {
    if (!pin || !pin.trim()) {
      await logDistAuditToStore(
        createdBy,
        'OUTLET_PRICE_OVERRIDE_BLOCKED',
        `Margin Floor Guardrail memblokir kontrak harga outlet ${outlet.storeName} (${outlet.outletCode}) untuk ${product.name}: Rp ${newPrice.toLocaleString('id-ID')} < Margin Floor Rp ${marginFloor.toLocaleString('id-ID')}.`,
        outlet.id
      );
      return {
        ok: false,
        blockedByFloor: true,
        error: `DIBLOKIR Margin Floor Guardrail: Harga Rp ${newPrice.toLocaleString('id-ID')} di bawah batas aman Rp ${marginFloor.toLocaleString('id-ID')} (HPP Rp ${hpp.toLocaleString('id-ID')} + Distribusi Rp ${distributionCost.toLocaleString('id-ID')}). Butuh PIN OWNER / SUPER ADMIN.`,
        revisionsCreated: [],
      };
    }

    const verification = verifyCreditHoldOverridePin(pin);
    if (!verification.valid) {
      await logDistAuditToStore(
        createdBy,
        'OUTLET_PRICE_OVERRIDE_DENIED',
        `Percobaan PIN otorisasi Margin Floor gagal untuk outlet ${outlet.storeName} (${product.name}).`,
        outlet.id
      );
      return {
        ok: false,
        blockedByFloor: true,
        error: '❌ PIN OWNER / SUPER ADMIN tidak valid! Kontrak harga khusus tetap diblokir.',
        revisionsCreated: [],
      };
    }

    overrideAuthorized = true;
    overrideActor = verification.actorLabel;
  }

  const today = todayIso();
  const isImmediate = !effectiveDate || effectiveDate <= today;
  const status: PriceRevisionStatus = isImmediate ? 'Applied' : 'Scheduled';
  const marginAfterRp = newPrice - marginFloor;
  const marginAfterPct = newPrice > 0 ? Number(((marginAfterRp / newPrice) * 100).toFixed(1)) : 0;

  const rev: DistPriceRevision = {
    id: `PRC-OUT-${Date.now().toString().slice(-6)}`,
    batchId: `OUTLET-${outlet.outletCode}`,
    product_id: product.id,
    productName: product.name,
    sku: product.sku || product.id,
    revisionType: 'OUTLET_OVERRIDE',
    targetTier: outlet.tier,
    outletId: outlet.id,
    outletCode: outlet.outletCode,
    outletName: outlet.storeName,
    old_price: oldPrice,
    new_price: Math.round(newPrice),
    hpp,
    distributionCost,
    marginFloor,
    marginAfterRp,
    marginAfterPct,
    isBelowMarginFloor: violatesFloor,
    overrideAuthorized: violatesFloor ? overrideAuthorized : false,
    overrideActor: violatesFloor ? overrideActor : undefined,
    overrideReason: violatesFloor ? (overrideReason?.trim() || 'Otorisasi PIN Kontrak Outlet') : undefined,
    effective_date: effectiveDate || today,
    status,
    createdBy,
    notes: notes?.trim() || `Harga kontrak khusus ${outlet.storeName}`,
    created_at: new Date().toISOString(),
  };

  const existing = await loadPriceRevisionsFromStore();
  await distIndexedDB.saveRecord('dist_price_revisions', rev);
  const next = [rev, ...existing];
  setCachedPriceRevisionsSync(next);
  emitPriceRevisionsUpdated();

  await logDistAuditToStore(
    overrideActor || createdBy,
    overrideAuthorized ? 'OUTLET_PRICE_FLOOR_OVERRIDE' : 'OUTLET_PRICE_OVERRIDE_SAVED',
    `Kontrak harga khusus outlet ${outlet.storeName} (${outlet.outletCode}) untuk ${product.name}: Rp ${oldPrice.toLocaleString('id-ID')} -> Rp ${rev.new_price.toLocaleString('id-ID')} (Effective: ${rev.effective_date}, Status: ${status})${
      overrideAuthorized
        ? ` • OTORISASI DI BAWAH MARGIN FLOOR (Floor Rp ${marginFloor.toLocaleString('id-ID')}). Alasan: ${overrideReason || 'Kontrak strategis'}`
        : ''
    }`,
    outlet.id
  );

  return {
    ok: true,
    revisionsCreated: [rev],
    overrideActor,
  };
};

export const activateScheduledPriceRevision = async (
  revisionId: string,
  allProducts: ProductMasterItem[],
  actor: string
): Promise<{ updatedProducts: ProductMasterItem[]; revisions: DistPriceRevision[] }> => {
  const existing = await loadPriceRevisionsFromStore();
  const target = existing.find((r) => r.id === revisionId);
  if (!target) {
    return { updatedProducts: allProducts, revisions: existing };
  }

  const updatedRev: DistPriceRevision = {
    ...target,
    status: 'Applied',
    effective_date: todayIso(),
    updated_at: new Date().toISOString(),
  };
  await distIndexedDB.saveRecord('dist_price_revisions', updatedRev);
  const nextRevisions = existing.map((r) => (r.id === revisionId ? updatedRev : r));
  setCachedPriceRevisionsSync(nextRevisions);
  emitPriceRevisionsUpdated();

  let updatedProducts = allProducts;
  if (target.revisionType === 'BULK_TIER') {
    updatedProducts = allProducts.map((p) =>
      p.id === target.product_id ? applyTierPriceToProduct(p, target.targetTier, target.new_price) : p
    );
  }

  await logDistAuditToStore(
    actor,
    'SCHEDULED_PRICE_REVISION_APPLIED',
    `Mengaktifkan revisi harga terjadwal ${target.id} (${target.productName} -> Rp ${target.new_price.toLocaleString('id-ID')}).`,
    target.id
  );

  return { updatedProducts, revisions: nextRevisions };
};

export const getEffectiveOutletSkuPrice = (
  outletId: string | undefined,
  product: ProductMasterItem,
  fallbackPrice: number
): { price: number; isOutletOverride: boolean; revision?: DistPriceRevision } => {
  if (!outletId) return { price: fallbackPrice, isOutletOverride: false };
  const today = todayIso();
  const revisions = getCachedPriceRevisionsSync();
  const matched = revisions.find(
    (r) =>
      r.revisionType === 'OUTLET_OVERRIDE' &&
      r.status === 'Applied' &&
      r.outletId === outletId &&
      r.product_id === product.id &&
      (!r.effective_date || r.effective_date <= today)
  );
  if (matched) {
    return { price: matched.new_price, isOutletOverride: true, revision: matched };
  }
  return { price: fallbackPrice, isOutletOverride: false };
};

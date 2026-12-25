import { KasirTransaction, PosCartItem, ProductMasterItem } from '../types';
import { distIndexedDB } from './omniFlowRepository';

export type PromoRuleType = 'DIRECT_SKU' | 'QTY_TIERED' | 'BUY_X_GET_Y' | 'BASKET_VALUE';
export type PromoDiscountUnit = 'PERCENT' | 'FIXED_RP';
export type PromoStackingMode = 'EXCLUSIVE' | 'STACKABLE';
export type PromoFundedBy = 'PRINCIPAL' | 'DISTRIBUTOR' | 'SHARED';
export type PrincipalClaimStatus = 'Submitted' | 'Verified' | 'Settled';

export interface PromoQtyTier {
  id: string;
  minQty: number;
  discountUnit: PromoDiscountUnit;
  discountValue: number;
}

export interface DistPromoScheme {
  id: string;
  code: string;
  name: string;
  description?: string;
  ruleType: PromoRuleType;
  discountUnit: PromoDiscountUnit;
  discountValue: number;
  // SQL-compatible columns from supabase/schema_omniflow.sql
  discount_percent: number;
  min_purchase: number;

  // Target SKU (for DIRECT_SKU, QTY_TIERED, BUY_X_GET_Y)
  targetProductId?: string;
  targetProductName?: string;

  // Quantity Tiered brackets
  qtyTiers?: PromoQtyTier[];

  // Buy X Get Y
  buyQty?: number;
  getQty?: number;
  bonusSameSku?: boolean;
  bonusProductId?: string;
  bonusProductName?: string;

  // Basket Value
  minBasketValue?: number;

  // Validity Window (ISO YYYY-MM-DD)
  startDate: string;
  endDate: string;

  // Budget Cap & SO Quota Lock
  budgetCap: number;
  budgetUsed: number;
  budgetReserved?: number;
  reservedOrders?: Array<{
    orderId: string;
    reservedAmount: number;
    principalClaimRp: number;
    reservedAt: string;
  }>;

  // Stacking & Priority
  stackingMode: PromoStackingMode;
  priority: number;

  // Principal Funding
  funded_by: PromoFundedBy;
  principalName?: string;
  principalSharePct?: number; // 100 for PRINCIPAL, 0 for DISTRIBUTOR, 1-99 for SHARED

  isActive: boolean;
  client_transaction_uuid?: string;
  version_number?: number;
  created_at?: string;
  updated_at?: string;
}

export interface DistPrincipalClaim {
  id: string;
  invoiceId: string;
  orderId?: string;
  customerName: string;
  promoId: string;
  promoCode: string;
  promoName: string;
  promoRuleType: PromoRuleType;
  funded_by: PromoFundedBy;
  principal_name: string;
  claim_amount: number;
  status: PrincipalClaimStatus;
  notes?: string;
  settledAt?: string;
  client_transaction_uuid?: string;
  version_number?: number;
  created_at: string;
  updated_at?: string;
}

export interface AppliedPromoLine {
  promo: DistPromoScheme;
  ruleSummary: string;
  rawBenefitRp: number;
  cappedBenefitRp: number;
  principalClaimRp: number;
  distributorCostRp: number;
  bonusItems: Array<{
    productId: string;
    productName: string;
    qty: number;
    estimatedValueRp: number;
  }>;
}

export interface PromoBasketEvaluationResult {
  subtotalRp: number;
  totalDiscountRp: number;
  totalBonusValueRp: number;
  finalNetTotalRp: number;
  totalPrincipalClaimRp: number;
  totalDistributorCostRp: number;
  appliedPromos: AppliedPromoLine[];
  skippedPromos: Array<{
    promo: DistPromoScheme;
    reason: string;
  }>;
  resolutionNote: string;
}

export interface BasketEvalItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
}

const PROMO_CACHE_KEY = 'omniflow_dist_promo_schemes_v2';
const CLAIM_CACHE_KEY = 'omniflow_dist_principal_claims_v2';
const LEGACY_PROMO_CACHE_KEYS = ['omniflow_dist_promo_schemes_v1', 'omniflow_dist_principal_claims_v1'];
const LEGACY_DUMMY_PROMO_CODES = new Set([
  'AQUA-GROSIR-TIER',
  'LEMIN-SHARED-50',
  'INDOMIE-BONUS-VIT',
  'BIMOLI-REBATE-3PCT',
  'BASKET-BIGORDER-250K',
]);

const cleanupLegacyPromoCacheKeys = () => {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_PROMO_CACHE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
};

export const DIST_PROMOS_UPDATED_EVENT = 'omniflow_dist_promos_updated';
export const DIST_CLAIMS_UPDATED_EVENT = 'omniflow_dist_claims_updated';

const todayIso = () => new Date().toISOString().slice(0, 10);
const addDaysIso = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export const INITIAL_DIST_PROMOS: DistPromoScheme[] = [];

export const INITIAL_PRINCIPAL_CLAIMS: DistPrincipalClaim[] = [];

const emitPromosUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_PROMOS_UPDATED_EVENT));
  }
};

const emitClaimsUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_CLAIMS_UPDATED_EVENT));
  }
};

const isLegacyDummyPromoCode = (code?: string): boolean =>
  Boolean(code && LEGACY_DUMMY_PROMO_CODES.has(code.trim().toUpperCase()));

export const getCachedPromosSync = (): DistPromoScheme[] => {
  cleanupLegacyPromoCacheKeys();
  try {
    const raw = localStorage.getItem(PROMO_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((p: DistPromoScheme) => !isLegacyDummyPromoCode(p?.code));
      }
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedPromosSync = (promos: DistPromoScheme[]) => {
  try {
    localStorage.setItem(PROMO_CACHE_KEY, JSON.stringify(promos));
  } catch {
    // ignore
  }
};

export const getCachedClaimsSync = (): DistPrincipalClaim[] => {
  cleanupLegacyPromoCacheKeys();
  try {
    const raw = localStorage.getItem(CLAIM_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((c: DistPrincipalClaim) => !isLegacyDummyPromoCode(c?.promoCode));
      }
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedClaimsSync = (claims: DistPrincipalClaim[]) => {
  try {
    localStorage.setItem(CLAIM_CACHE_KEY, JSON.stringify(claims));
  } catch {
    // ignore
  }
};

export const loadDistPromosFromStore = async (): Promise<DistPromoScheme[]> => {
  cleanupLegacyPromoCacheKeys();
  try {
    const records = (await distIndexedDB.getAllRecords('dist_promo_schemes')) as DistPromoScheme[];
    if (records && records.length > 0) {
      const legacyRows = records.filter((p) => isLegacyDummyPromoCode(p?.code));
      if (legacyRows.length > 0) {
        await Promise.all(legacyRows.map((p) => distIndexedDB.deleteRecord('dist_promo_schemes', p.id)));
      }
      const cleanRecords = records.filter((p) => !isLegacyDummyPromoCode(p?.code));
      setCachedPromosSync(cleanRecords);
      return cleanRecords;
    }
    setCachedPromosSync([]);
    return [];
  } catch {
    return getCachedPromosSync();
  }
};

export const saveDistPromoToStore = async (promo: DistPromoScheme): Promise<DistPromoScheme[]> => {
  const existing = await loadDistPromosFromStore();
  const normalized: DistPromoScheme = {
    ...promo,
    discount_percent:
      promo.discountUnit === 'PERCENT' ? promo.discountValue : promo.discount_percent || 0,
    min_purchase:
      promo.ruleType === 'BASKET_VALUE'
        ? promo.minBasketValue || promo.min_purchase || 0
        : promo.ruleType === 'BUY_X_GET_Y'
        ? promo.buyQty || promo.min_purchase || 1
        : promo.ruleType === 'QTY_TIERED'
        ? Math.min(...(promo.qtyTiers?.map((t) => t.minQty) || [1]))
        : promo.min_purchase || 1,
    principalSharePct:
      promo.funded_by === 'PRINCIPAL'
        ? 100
        : promo.funded_by === 'DISTRIBUTOR'
        ? 0
        : Math.min(99, Math.max(1, promo.principalSharePct ?? 50)),
    updated_at: new Date().toISOString(),
  };

  await distIndexedDB.saveRecord('dist_promo_schemes', normalized);

  const idx = existing.findIndex((p) => p.id === normalized.id);
  const next = idx >= 0 ? existing.map((p) => (p.id === normalized.id ? normalized : p)) : [normalized, ...existing];
  setCachedPromosSync(next);
  emitPromosUpdated();
  return next;
};

export const toggleDistPromoStatus = async (promoId: string): Promise<DistPromoScheme[]> => {
  const existing = await loadDistPromosFromStore();
  const target = existing.find((p) => p.id === promoId);
  if (!target) return existing;
  return saveDistPromoToStore({ ...target, isActive: !target.isActive });
};

export const loadPrincipalClaimsFromStore = async (): Promise<DistPrincipalClaim[]> => {
  cleanupLegacyPromoCacheKeys();
  try {
    const records = (await distIndexedDB.getAllRecords('dist_principal_claims')) as DistPrincipalClaim[];
    if (records && records.length > 0) {
      const legacyRows = records.filter((c) => isLegacyDummyPromoCode(c?.promoCode));
      if (legacyRows.length > 0) {
        await Promise.all(legacyRows.map((c) => distIndexedDB.deleteRecord('dist_principal_claims', c.id)));
      }
      const cleanRecords = records
        .filter((c) => !isLegacyDummyPromoCode(c?.promoCode))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setCachedClaimsSync(cleanRecords);
      return cleanRecords;
    }
    setCachedClaimsSync([]);
    return [];
  } catch {
    return getCachedClaimsSync();
  }
};

export const savePrincipalClaimToStore = async (claim: DistPrincipalClaim): Promise<DistPrincipalClaim[]> => {
  const existing = await loadPrincipalClaimsFromStore();
  const updatedRecord: DistPrincipalClaim = {
    ...claim,
    updated_at: new Date().toISOString(),
  };
  await distIndexedDB.saveRecord('dist_principal_claims', updatedRecord);
  const idx = existing.findIndex((c) => c.id === updatedRecord.id);
  const next = idx >= 0
    ? existing.map((c) => (c.id === updatedRecord.id ? updatedRecord : c))
    : [updatedRecord, ...existing];
  setCachedClaimsSync(next);
  emitClaimsUpdated();
  return next;
};

export const updatePrincipalClaimStatus = async (
  claimId: string,
  status: PrincipalClaimStatus,
  actor = 'Executive Manager'
): Promise<DistPrincipalClaim[]> => {
  const existing = await loadPrincipalClaimsFromStore();
  const target = existing.find((c) => c.id === claimId);
  if (!target) return existing;

  const updated: DistPrincipalClaim = {
    ...target,
    status,
    settledAt: status === 'Settled' ? new Date().toISOString() : target.settledAt,
    updated_at: new Date().toISOString(),
  };
  const next = await savePrincipalClaimToStore(updated);

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-CLM-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'UPDATE_PRINCIPAL_CLAIM_STATUS',
    details: `Status klaim ${target.id} (${target.principal_name}, Rp ${target.claim_amount.toLocaleString('id-ID')}) diubah menjadi ${status}`,
    target_id: target.id,
    created_at: new Date().toISOString(),
  });

  return next;
};

const matchesPromoSku = (item: BasketEvalItem, promo: DistPromoScheme): boolean => {
  if (!promo.targetProductId) return false;
  if (item.productId === promo.targetProductId) return true;
  if (promo.targetProductName) {
    const tName = promo.targetProductName.toLowerCase();
    const iName = item.name.toLowerCase();
    if (iName === tName || iName.includes(tName.slice(0, 12))) return true;
  }
  return false;
};

const computeSinglePromoCandidate = (
  promo: DistPromoScheme,
  items: BasketEvalItem[],
  products: ProductMasterItem[],
  subtotalRp: number,
  evalDate: string
): { eligible: boolean; reason?: string; line?: AppliedPromoLine } => {
  if (!promo.isActive) {
    return { eligible: false, reason: 'Promo nonaktif' };
  }
  if (promo.startDate && evalDate < promo.startDate) {
    return { eligible: false, reason: `Belum mulai (${promo.startDate})` };
  }
  if (promo.endDate && evalDate > promo.endDate) {
    return { eligible: false, reason: `Masa berlaku berakhir (${promo.endDate})` };
  }
  const remainingBudget = Math.max(
    0,
    (promo.budgetCap || 0) - (promo.budgetUsed || 0) - (promo.budgetReserved || 0)
  );
  if (promo.budgetCap > 0 && remainingBudget <= 0) {
    return { eligible: false, reason: 'Kuota budget promo habis / terkunci pada SO lain (0 tersisa)' };
  }

  let rawBenefitRp = 0;
  let ruleSummary = '';
  const bonusItems: AppliedPromoLine['bonusItems'] = [];

  if (promo.ruleType === 'DIRECT_SKU') {
    const matched = items.filter((it) => matchesPromoSku(it, promo));
    const matchedQty = matched.reduce((s, it) => s + it.qty, 0);
    const matchedSub = matched.reduce((s, it) => s + it.subtotal, 0);
    if (matchedQty <= 0) {
      return { eligible: false, reason: `SKU ${promo.targetProductName || promo.targetProductId} belum ada di keranjang` };
    }
    rawBenefitRp =
      promo.discountUnit === 'PERCENT'
        ? Math.round((matchedSub * promo.discountValue) / 100)
        : Math.round(matchedQty * promo.discountValue);
    ruleSummary =
      promo.discountUnit === 'PERCENT'
        ? `Direct SKU ${promo.discountValue}% (${matchedQty} unit)`
        : `Direct SKU Rp ${promo.discountValue.toLocaleString('id-ID')}/unit x ${matchedQty}`;
  } else if (promo.ruleType === 'QTY_TIERED') {
    const matched = items.filter((it) => matchesPromoSku(it, promo));
    const matchedQty = matched.reduce((s, it) => s + it.qty, 0);
    const matchedSub = matched.reduce((s, it) => s + it.subtotal, 0);
    const tiers = [...(promo.qtyTiers || [])].sort((a, b) => b.minQty - a.minQty);
    const qualifyingTier = tiers.find((t) => matchedQty >= t.minQty);
    if (!qualifyingTier) {
      const minNeeded = tiers.length > 0 ? Math.min(...tiers.map((t) => t.minQty)) : 1;
      return { eligible: false, reason: `Qty ${promo.targetProductName || 'SKU'} baru ${matchedQty} (min ${minNeeded})` };
    }
    rawBenefitRp =
      qualifyingTier.discountUnit === 'PERCENT'
        ? Math.round((matchedSub * qualifyingTier.discountValue) / 100)
        : Math.round(matchedQty * qualifyingTier.discountValue);
    ruleSummary =
      qualifyingTier.discountUnit === 'PERCENT'
        ? `Tier >=${qualifyingTier.minQty} • Diskon ${qualifyingTier.discountValue}% (${matchedQty} unit)`
        : `Tier >=${qualifyingTier.minQty} • Potongan Rp ${qualifyingTier.discountValue.toLocaleString('id-ID')}/unit x ${matchedQty}`;
  } else if (promo.ruleType === 'BUY_X_GET_Y') {
    const buyQty = Math.max(1, promo.buyQty || 1);
    const getQty = Math.max(1, promo.getQty || 1);
    const matched = items.filter((it) => matchesPromoSku(it, promo));
    const matchedQty = matched.reduce((s, it) => s + it.qty, 0);
    const bundleCount = Math.floor(matchedQty / buyQty);
    if (bundleCount <= 0) {
      return { eligible: false, reason: `Beli min ${buyQty} ${promo.targetProductName || 'SKU'} (saat ini ${matchedQty})` };
    }
    const freeQty = bundleCount * getQty;
    const bonusProdId = promo.bonusSameSku ? promo.targetProductId || '' : promo.bonusProductId || promo.targetProductId || '';
    const bonusProd = products.find((p) => p.id === bonusProdId);
    const bonusUnitPrice =
      bonusProd?.pricePangkalan ||
      bonusProd?.b2bPrice ||
      bonusProd?.priceToko ||
      matched[0]?.unitPrice ||
      promo.discountValue ||
      0;
    const bonusName = bonusProd?.name || promo.bonusProductName || promo.targetProductName || 'Bonus SKU';
    rawBenefitRp = Math.round(freeQty * bonusUnitPrice);
    bonusItems.push({
      productId: bonusProdId,
      productName: bonusName,
      qty: freeQty,
      estimatedValueRp: rawBenefitRp,
    });
    ruleSummary = `Buy ${buyQty} Get ${getQty} (${promo.bonusSameSku ? 'Same SKU' : 'Cross SKU'}) -> Gratis ${freeQty} ${bonusName}`;
  } else if (promo.ruleType === 'BASKET_VALUE') {
    const minBasket = promo.minBasketValue || promo.min_purchase || 0;
    if (subtotalRp < minBasket) {
      return {
        eligible: false,
        reason: `Nilai keranjang Rp ${subtotalRp.toLocaleString('id-ID')} < min Rp ${minBasket.toLocaleString('id-ID')}`,
      };
    }
    rawBenefitRp =
      promo.discountUnit === 'PERCENT'
        ? Math.round((subtotalRp * promo.discountValue) / 100)
        : Math.round(promo.discountValue);
    ruleSummary =
      promo.discountUnit === 'PERCENT'
        ? `Basket >= Rp ${minBasket.toLocaleString('id-ID')} • Diskon ${promo.discountValue}%`
        : `Basket >= Rp ${minBasket.toLocaleString('id-ID')} • Potongan Rp ${promo.discountValue.toLocaleString('id-ID')}`;
  }

  if (rawBenefitRp <= 0) {
    return { eligible: false, reason: 'Nilai manfaat Rp 0' };
  }

  const cappedBenefitRp = promo.budgetCap > 0 ? Math.min(rawBenefitRp, remainingBudget) : rawBenefitRp;
  const sharePct =
    promo.funded_by === 'PRINCIPAL'
      ? 100
      : promo.funded_by === 'DISTRIBUTOR'
      ? 0
      : Math.min(99, Math.max(1, promo.principalSharePct ?? 50));

  const principalClaimRp = Math.round((cappedBenefitRp * sharePct) / 100);
  const distributorCostRp = Math.max(0, cappedBenefitRp - principalClaimRp);

  return {
    eligible: true,
    line: {
      promo,
      ruleSummary:
        cappedBenefitRp < rawBenefitRp
          ? `${ruleSummary} [Dibatasi Sisa Budget Rp ${remainingBudget.toLocaleString('id-ID')}]`
          : ruleSummary,
      rawBenefitRp,
      cappedBenefitRp,
      principalClaimRp,
      distributorCostRp,
      bonusItems,
    },
  };
};

export const evaluateTradePromosForBasket = (
  items: BasketEvalItem[],
  promos: DistPromoScheme[],
  products: ProductMasterItem[] = [],
  evalDate: string = todayIso()
): PromoBasketEvaluationResult => {
  const subtotalRp = items.reduce((s, it) => s + (it.subtotal || it.qty * it.unitPrice), 0);
  const eligibleLines: AppliedPromoLine[] = [];
  const skippedPromos: PromoBasketEvaluationResult['skippedPromos'] = [];

  for (const promo of promos) {
    const res = computeSinglePromoCandidate(promo, items, products, subtotalRp, evalDate);
    if (res.eligible && res.line) {
      eligibleLines.push(res.line);
    } else if (res.reason) {
      skippedPromos.push({ promo, reason: res.reason });
    }
  }

  const exclusiveCandidates = eligibleLines
    .filter((l) => l.promo.stackingMode === 'EXCLUSIVE')
    .sort((a, b) => {
      if (b.cappedBenefitRp !== a.cappedBenefitRp) return b.cappedBenefitRp - a.cappedBenefitRp;
      return a.promo.priority - b.promo.priority;
    });

  const stackableCandidates = eligibleLines
    .filter((l) => l.promo.stackingMode === 'STACKABLE')
    .sort((a, b) => a.promo.priority - b.promo.priority);

  const bestExclusive = exclusiveCandidates[0];
  const stackableTotalRp = stackableCandidates.reduce((s, l) => s + l.cappedBenefitRp, 0);

  let appliedPromos: AppliedPromoLine[] = [];
  let resolutionNote = 'Tidak ada skema promo yang memenuhi syarat.';

  if (bestExclusive && (stackableCandidates.length === 0 || bestExclusive.cappedBenefitRp > stackableTotalRp)) {
    appliedPromos = [bestExclusive];
    for (const loser of exclusiveCandidates.slice(1)) {
      skippedPromos.push({
        promo: loser.promo,
        reason: `Kalah prioritas Exclusive oleh ${bestExclusive.promo.code}`,
      });
    }
    for (const stk of stackableCandidates) {
      skippedPromos.push({
        promo: stk.promo,
        reason: `Tidak dapat digabung: promo Exclusive ${bestExclusive.promo.code} lebih menguntungkan (Rp ${bestExclusive.cappedBenefitRp.toLocaleString('id-ID')} > Rp ${stackableTotalRp.toLocaleString('id-ID')})`,
      });
    }
    resolutionNote = `Mode EXCLUSIVE terpilih: ${bestExclusive.promo.code} (Rp ${bestExclusive.cappedBenefitRp.toLocaleString('id-ID')}).`;
  } else if (stackableCandidates.length > 0) {
    appliedPromos = stackableCandidates;
    for (const exc of exclusiveCandidates) {
      skippedPromos.push({
        promo: exc.promo,
        reason: `Kalah oleh kombinasi ${stackableCandidates.length} promo Stackable (Rp ${stackableTotalRp.toLocaleString('id-ID')})`,
      });
    }
    resolutionNote = `Mode STACKABLE (${stackableCandidates.length} promo digabung: ${stackableCandidates.map((s) => s.promo.code).join(' + ')}).`;
  }

  // Discount Rp excludes bonus-item free goods value from monetary invoice subtraction,
  // unless we report bonus value separately so invoice total doesn't subtract free goods price twice.
  let totalDiscountRp = 0;
  let totalBonusValueRp = 0;
  for (const line of appliedPromos) {
    if (line.promo.ruleType === 'BUY_X_GET_Y') {
      totalBonusValueRp += line.cappedBenefitRp;
    } else {
      totalDiscountRp += line.cappedBenefitRp;
    }
  }
  totalDiscountRp = Math.min(subtotalRp, totalDiscountRp);

  const finalNetTotalRp = Math.max(0, subtotalRp - totalDiscountRp);
  const totalPrincipalClaimRp = appliedPromos.reduce((s, l) => s + l.principalClaimRp, 0);
  const totalDistributorCostRp = appliedPromos.reduce((s, l) => s + l.distributorCostRp, 0);

  return {
    subtotalRp,
    totalDiscountRp,
    totalBonusValueRp,
    finalNetTotalRp,
    totalPrincipalClaimRp,
    totalDistributorCostRp,
    appliedPromos,
    skippedPromos,
    resolutionNote,
  };
};

export const parseItemsTextToEvalBasket = (
  itemsText: string,
  products: ProductMasterItem[]
): BasketEvalItem[] => {
  if (!itemsText) return [];
  const parts = itemsText.split(',').map((s) => s.trim()).filter(Boolean);
  const result: BasketEvalItem[] = [];
  for (const part of parts) {
    const match = part.match(/^(\d+)\s*(?:x\s*)?(.+)$/i);
    if (!match) continue;
    const qty = parseInt(match[1], 10) || 1;
    const rawName = match[2].trim().toLowerCase();
    const matchedProd = products.find(
      (p) =>
        p.name.toLowerCase() === rawName ||
        p.name.toLowerCase().includes(rawName.slice(0, 12)) ||
        rawName.includes(p.name.toLowerCase().slice(0, 12))
    );
    if (matchedProd) {
      const price = matchedProd.pricePangkalan || matchedProd.b2bPrice || matchedProd.priceToko || 0;
      result.push({
        productId: matchedProd.id,
        name: matchedProd.name,
        qty,
        unitPrice: price,
        subtotal: qty * price,
      });
    }
  }
  return result;
};

export const cartItemsToEvalBasket = (cart: PosCartItem[]): BasketEvalItem[] =>
  cart.map((c) => ({
    productId: c.productId,
    name: c.name,
    qty: c.qty,
    unitPrice: c.unitPrice,
    subtotal: c.subtotal || c.qty * c.unitPrice,
  }));

export const reservePromoQuotaForSalesOrder = async (params: {
  orderId: string;
  items: BasketEvalItem[];
  products: ProductMasterItem[];
  actor?: string;
}): Promise<{
  evaluation: PromoBasketEvaluationResult;
  lockedPromoCodes: string[];
  lockedDiscountRp: number;
  lockedBonusRp: number;
  lockedPrincipalClaimRp: number;
  totalReservedBudgetRp: number;
}> => {
  const { orderId, items, products, actor = 'Sales Order O2C' } = params;
  const promos = await loadDistPromosFromStore();
  const evaluation = evaluateTradePromosForBasket(items, promos, products);

  if (evaluation.appliedPromos.length === 0) {
    return {
      evaluation,
      lockedPromoCodes: [],
      lockedDiscountRp: 0,
      lockedBonusRp: 0,
      lockedPrincipalClaimRp: 0,
      totalReservedBudgetRp: 0,
    };
  }

  let totalReservedBudgetRp = 0;
  const lockedPromoCodes: string[] = [];

  for (const line of evaluation.appliedPromos) {
    const latestPromo = promos.find((p) => p.id === line.promo.id);
    if (!latestPromo) continue;
    const existingReserved = latestPromo.reservedOrders || [];
    if (existingReserved.some((r) => r.orderId === orderId)) {
      lockedPromoCodes.push(latestPromo.code);
      continue;
    }

    const nextReservedList = [
      ...existingReserved,
      {
        orderId,
        reservedAmount: line.cappedBenefitRp,
        principalClaimRp: line.principalClaimRp,
        reservedAt: new Date().toISOString(),
      },
    ];
    await saveDistPromoToStore({
      ...latestPromo,
      budgetReserved: (latestPromo.budgetReserved || 0) + line.cappedBenefitRp,
      reservedOrders: nextReservedList,
    });
    totalReservedBudgetRp += line.cappedBenefitRp;
    lockedPromoCodes.push(latestPromo.code);
  }

  if (totalReservedBudgetRp > 0) {
    await distIndexedDB.saveRecord('dist_audit_logs', {
      id: `AUD-SOPRM-${Date.now().toString().slice(-6)}`,
      actor,
      action: 'SO_PROMO_QUOTA_LOCK',
      details: `SO #${orderId} mengunci kuota promo [${lockedPromoCodes.join(', ')}] sebesar Rp ${totalReservedBudgetRp.toLocaleString('id-ID')}`,
      target_id: orderId,
      created_at: new Date().toISOString(),
    });
  }

  return {
    evaluation,
    lockedPromoCodes,
    lockedDiscountRp: evaluation.totalDiscountRp,
    lockedBonusRp: evaluation.totalBonusValueRp,
    lockedPrincipalClaimRp: evaluation.totalPrincipalClaimRp,
    totalReservedBudgetRp,
  };
};

export const recalculatePromoForShortShippedDO = async (params: {
  orderId: string;
  actualItems: BasketEvalItem[];
  products: ProductMasterItem[];
  previousLockedCodes?: string[];
  previousDiscountRp?: number;
  actor?: string;
}): Promise<{
  evaluation: PromoBasketEvaluationResult;
  lockedPromoCodes: string[];
  lockedDiscountRp: number;
  lockedBonusRp: number;
  lockedPrincipalClaimRp: number;
  finalNetTotalRp: number;
  summaryNote: string;
}> => {
  const {
    orderId,
    actualItems,
    products,
    previousLockedCodes = [],
    previousDiscountRp = 0,
    actor = 'Kepala Gudang (Selisih Bongkar DO)',
  } = params;

  const promos = await loadDistPromosFromStore();

  // Temporarily release this order's previous SO reservation when evaluating actual shipped basket
  // so budget headroom reflects true capacity for this order's recalculated strata.
  const promosWithoutCurrentReservation = promos.map((p) => {
    const prevMatch = (p.reservedOrders || []).find((r) => r.orderId === orderId);
    if (!prevMatch) return p;
    return {
      ...p,
      budgetReserved: Math.max(0, (p.budgetReserved || 0) - prevMatch.reservedAmount),
      reservedOrders: (p.reservedOrders || []).filter((r) => r.orderId !== orderId),
    };
  });

  const evaluation = evaluateTradePromosForBasket(
    actualItems,
    promosWithoutCurrentReservation,
    products
  );

  const newReservedByPromoId: Record<
    string,
    { amount: number; principalClaimRp: number }
  > = {};
  const lockedPromoCodes: string[] = [];

  for (const line of evaluation.appliedPromos) {
    newReservedByPromoId[line.promo.id] = {
      amount: line.cappedBenefitRp,
      principalClaimRp: line.principalClaimRp,
    };
    lockedPromoCodes.push(line.promo.code);
  }

  for (const promo of promos) {
    const hadReservation = (promo.reservedOrders || []).some((r) => r.orderId === orderId);
    const nextMatch = newReservedByPromoId[promo.id];
    if (!hadReservation && !nextMatch) continue;

    const existingReservedList = promo.reservedOrders || [];
    const prevMatch = existingReservedList.find((r) => r.orderId === orderId);
    const prevAmount = prevMatch ? prevMatch.reservedAmount : 0;
    const nextAmount = nextMatch ? nextMatch.amount : 0;

    const filteredReserved = existingReservedList.filter((r) => r.orderId !== orderId);
    const updatedReservedList = nextMatch
      ? [
          ...filteredReserved,
          {
            orderId,
            reservedAmount: nextAmount,
            principalClaimRp: nextMatch.principalClaimRp,
            reservedAt: new Date().toISOString(),
          },
        ]
      : filteredReserved;

    await saveDistPromoToStore({
      ...promo,
      budgetReserved: Math.max(0, (promo.budgetReserved || 0) - prevAmount + nextAmount),
      reservedOrders: updatedReservedList,
    });
  }

  const prevLabel =
    previousLockedCodes.length > 0
      ? `${previousLockedCodes.join('+')} (Rp ${previousDiscountRp.toLocaleString('id-ID')})`
      : `Rp ${previousDiscountRp.toLocaleString('id-ID')}`;
  const nextLabel =
    lockedPromoCodes.length > 0
      ? `${lockedPromoCodes.join('+')} (Diskon Rp ${evaluation.totalDiscountRp.toLocaleString('id-ID')}${
          evaluation.totalBonusValueRp > 0
            ? `, Bonus Rp ${evaluation.totalBonusValueRp.toLocaleString('id-ID')}`
            : ''
        })`
      : 'Tidak ada strata promo terpenuhi (Rp 0)';

  const summaryNote = `Recalc Strata Promo Selisih Bongkar: ${prevLabel} -> ${nextLabel}`;

  await distIndexedDB.saveRecord('dist_audit_logs', {
    id: `AUD-SHRT-${Date.now().toString().slice(-6)}`,
    actor,
    action: 'DO_SHORT_SHIP_PROMO_RECALC',
    details: `DO #${orderId} selisih bongkar: ${summaryNote} • Net Tagihan Baru: Rp ${evaluation.finalNetTotalRp.toLocaleString('id-ID')}`,
    target_id: orderId,
    created_at: new Date().toISOString(),
  });

  return {
    evaluation,
    lockedPromoCodes,
    lockedDiscountRp: evaluation.totalDiscountRp,
    lockedBonusRp: evaluation.totalBonusValueRp,
    lockedPrincipalClaimRp: evaluation.totalPrincipalClaimRp,
    finalNetTotalRp: evaluation.finalNetTotalRp,
    summaryNote,
  };
};

export const issuePrincipalClaimsForInvoice = async (params: {
  invoice: KasirTransaction;
  products: ProductMasterItem[];
  preEvaluated?: PromoBasketEvaluationResult;
  actor?: string;
}): Promise<{
  createdClaims: DistPrincipalClaim[];
  evaluation: PromoBasketEvaluationResult;
}> => {
  const { invoice, products, preEvaluated, actor = 'Trade Promotion Engine' } = params;
  const promos = await loadDistPromosFromStore();
  const basketItems =
    invoice.cartItems && invoice.cartItems.length > 0
      ? cartItemsToEvalBasket(invoice.cartItems)
      : parseItemsTextToEvalBasket(invoice.items, products);

  if (basketItems.length === 0 && !preEvaluated) {
    return {
      createdClaims: [],
      evaluation: {
        subtotalRp: invoice.totalAmount || 0,
        totalDiscountRp: 0,
        totalBonusValueRp: 0,
        finalNetTotalRp: invoice.totalAmount || 0,
        totalPrincipalClaimRp: 0,
        totalDistributorCostRp: 0,
        appliedPromos: [],
        skippedPromos: [],
        resolutionNote: 'Tidak ada item SKU terpetakan.',
      },
    };
  }

  const evaluation = preEvaluated || evaluateTradePromosForBasket(basketItems, promos, products);
  if (evaluation.appliedPromos.length === 0) {
    return { createdClaims: [], evaluation };
  }

  const existingClaims = await loadPrincipalClaimsFromStore();
  const createdClaims: DistPrincipalClaim[] = [];

  for (const line of evaluation.appliedPromos) {
    // Convert reserved SO promo quota -> budgetUsed without double-counting
    const latestPromo = promos.find((p) => p.id === line.promo.id);
    if (latestPromo) {
      const claimId = `CLM-${invoice.id}-${line.promo.id}`;
      const alreadyClaimed = existingClaims.some((c) => c.id === claimId);
      if (!alreadyClaimed) {
        const reservedMatch = invoice.orderId
          ? (latestPromo.reservedOrders || []).find((r) => r.orderId === invoice.orderId)
          : undefined;
        const releaseReserved = reservedMatch ? reservedMatch.reservedAmount : 0;
        const nextReservedOrders = invoice.orderId
          ? (latestPromo.reservedOrders || []).filter((r) => r.orderId !== invoice.orderId)
          : latestPromo.reservedOrders;

        await saveDistPromoToStore({
          ...latestPromo,
          budgetUsed: (latestPromo.budgetUsed || 0) + line.cappedBenefitRp,
          budgetReserved: Math.max(0, (latestPromo.budgetReserved || 0) - releaseReserved),
          reservedOrders: nextReservedOrders,
        });
      }
    }

    if ((line.promo.funded_by === 'PRINCIPAL' || line.promo.funded_by === 'SHARED') && line.principalClaimRp > 0) {
      const claimId = `CLM-${invoice.id}-${line.promo.id}`;
      if (existingClaims.some((c) => c.id === claimId)) {
        continue;
      }
      const newClaim: DistPrincipalClaim = {
        id: claimId,
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        customerName: invoice.customerName,
        promoId: line.promo.id,
        promoCode: line.promo.code,
        promoName: line.promo.name,
        promoRuleType: line.promo.ruleType,
        funded_by: line.promo.funded_by,
        principal_name: line.promo.principalName || 'Principal Pabrik Terdaftar',
        claim_amount: line.principalClaimRp,
        status: 'Submitted',
        notes: `Faktur #${invoice.id} • ${line.ruleSummary}`,
        created_at: new Date().toISOString(),
      };
      await savePrincipalClaimToStore(newClaim);
      createdClaims.push(newClaim);

      await distIndexedDB.saveRecord('dist_audit_logs', {
        id: `AUD-PRM-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
        actor,
        action: 'AUTO_CREATE_PRINCIPAL_CLAIM',
        details: `Piutang Klaim Prinsipal ${newClaim.id} (Rp ${newClaim.claim_amount.toLocaleString('id-ID')}) otomatis terbentuk untuk ${newClaim.principal_name} saat penerbitan faktur #${invoice.id}`,
        target_id: invoice.id,
        created_at: new Date().toISOString(),
      });
    }
  }

  return { createdClaims, evaluation };
};

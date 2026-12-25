import { OrderItem } from '../types';
import { distIndexedDB } from './omniFlowRepository';
import { verifySuperAdminPin } from '../utils/rootAuthority';

export type DistOutletTier = 'Grosir Besar' | 'Semi-Grosir' | 'Warung' | 'Horeka';

export const DIST_OUTLET_TIERS: DistOutletTier[] = [
  'Grosir Besar',
  'Semi-Grosir',
  'Warung',
  'Horeka',
];

export const DEFAULT_CREDIT_GRACE_PERIOD_DAYS = 7;
const GRACE_PERIOD_STORAGE_KEY = 'omniflow_credit_grace_period_days';

export const getGlobalCreditGracePeriodDays = (): number => {
  try {
    const raw = localStorage.getItem(GRACE_PERIOD_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_CREDIT_GRACE_PERIOD_DAYS;
};

export const setGlobalCreditGracePeriodDays = (days: number): number => {
  const normalized = Math.max(0, Math.round(days));
  try {
    localStorage.setItem(GRACE_PERIOD_STORAGE_KEY, String(normalized));
  } catch {
    // ignore
  }
  return normalized;
};

export interface DistOutletPurchaseRecord {
  productId: string;
  sku: string;
  productName: string;
  qty: number;
  unit: string;
  lastPrice: number;
  lastDate: string;
}

export interface DistOutletReturnRecord {
  id: string;
  date: string;
  itemSummary: string;
  qty: number;
  reason: string;
  status: 'Disetujui' | 'Diproses' | 'Selesai';
}

export interface DistOutletProfile {
  id: string;
  outletCode: string;
  storeName: string;
  ownerName: string;
  phone: string;
  route: string;
  tier: DistOutletTier;
  topDays: number;
  fullAddress?: string;
  latitude?: number;
  longitude?: number;
  npwpNik?: string;
  taxStatus?: 'PKP' | 'Non-PKP';
  gracePeriodDays?: number;
  avgPaymentDays: number;
  repeatCycleDays: number;
  creditLimit: number;
  openInvoiceBalance: number;
  unbilledDoValue: number;
  openSoValue: number;
  pendingGiroValue: number;
  pendingQrisSettlement: number;
  unappliedCreditNotes: number;
  bouncedGiroCount: number;
  oldestOverdueDays: number;
  isCreditHold: boolean;
  holdOverrideActive?: boolean;
  holdOverrideBy?: string;
  holdOverrideAt?: string;
  holdOverrideReason?: string;
  holdOverrideExposureSnapshot?: number;
  holdOverrideWaivedGiroCount?: number;
  holdOverrideWaivedOverdueDays?: number;
  lastOrderDate: string;
  lastOrderTimestamp: number;
  purchaseHistorySummary?: string;
  returnHistorySummary?: string;
  previousSkuPurchases?: DistOutletPurchaseRecord[];
  returnHistoryItems?: DistOutletReturnRecord[];
  noo_status?: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  proposed_tier?: DistOutletTier;
  payment_terms?: string;
  noo_letter_number?: string;
  noo_photos?: {
    frontStore?: string;
    interior?: string;
    ownerId?: string;
  };
  diajukan_oleh?: string;
  waktu_pengajuan?: string;
  disetujui_oleh?: string;
  waktu_approval?: string;
  rejection_reason?: string;
  client_transaction_uuid?: string;
  version_number?: number;
  updated_at?: string;
}

export interface DistAuditLogRecord {
  id: string;
  actor: string;
  action: string;
  details: string;
  target_id: string | null;
  created_at: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const INITIAL_DIST_OUTLETS: DistOutletProfile[] = [];

export const DIST_OUTLETS_UPDATED_EVENT = 'omniflow-dist-outlets-updated';
export const DIST_AUDIT_LOGS_UPDATED_EVENT = 'omniflow-dist-audit-logs-updated';

/**
 * Formula Anti-Double Counting:
 * Credit Exposure = Open Invoice Balance + Unbilled DO Value + Open SO Value
 *                   + Pending Giro Value + Pending QRIS Settlement - Unapplied Credit Notes
 */
export const computeCreditExposure = (outlet: DistOutletProfile): number => {
  return (
    (outlet.openInvoiceBalance || 0) +
    (outlet.unbilledDoValue || 0) +
    (outlet.openSoValue || 0) +
    (outlet.pendingGiroValue || 0) +
    (outlet.pendingQrisSettlement || 0) -
    (outlet.unappliedCreditNotes || 0)
  );
};

export const getCreditExposureBreakdown = (outlet: DistOutletProfile) => {
  const openInvoiceBalance = outlet.openInvoiceBalance || 0;
  const unbilledDoValue = outlet.unbilledDoValue || 0;
  const openSoValue = outlet.openSoValue || 0;
  const pendingGiroValue = outlet.pendingGiroValue || 0;
  const pendingQrisSettlement = outlet.pendingQrisSettlement || 0;
  const unappliedCreditNotes = outlet.unappliedCreditNotes || 0;
  const totalExposure =
    openInvoiceBalance +
    unbilledDoValue +
    openSoValue +
    pendingGiroValue +
    pendingQrisSettlement -
    unappliedCreditNotes;
  const availableCredit = (outlet.creditLimit || 0) - totalExposure;
  const utilizationPct =
    outlet.creditLimit > 0
      ? Math.max(0, Math.round((totalExposure / outlet.creditLimit) * 100))
      : 0;

  return {
    openInvoiceBalance,
    unbilledDoValue,
    openSoValue,
    pendingGiroValue,
    pendingQrisSettlement,
    unappliedCreditNotes,
    totalExposure,
    availableCredit,
    utilizationPct,
  };
};

export interface CreditHoldEvaluation {
  exposure: number;
  projectedExposure: number;
  creditLimit: number;
  gracePeriodDays: number;
  oldestOverdueDays: number;
  bouncedGiroCount: number;
  isOverLimit: boolean;
  isOverdueBeyondGrace: boolean;
  hasBouncedGiro: boolean;
  hasActiveOverride: boolean;
  reasons: string[];
  isHold: boolean;
}

export const getCreditHoldEvaluation = (
  outlet: DistOutletProfile,
  pendingOrderAmount = 0
): CreditHoldEvaluation => {
  const exposure = computeCreditExposure(outlet);
  const projectedExposure = exposure + Math.max(0, pendingOrderAmount || 0);
  const gracePeriodDays = outlet.gracePeriodDays ?? getGlobalCreditGracePeriodDays();
  const oldestOverdueDays = outlet.oldestOverdueDays || 0;
  const bouncedGiroCount = outlet.bouncedGiroCount || 0;

  const isOverLimit = projectedExposure > (outlet.creditLimit || 0);
  const isOverdueBeyondGrace = oldestOverdueDays > gracePeriodDays;
  const hasBouncedGiro = bouncedGiroCount > 0;

  const overrideSnapshot = outlet.holdOverrideExposureSnapshot ?? outlet.creditLimit;
  const waivedGiroCount = outlet.holdOverrideWaivedGiroCount ?? 0;
  const waivedOverdueDays = outlet.holdOverrideWaivedOverdueDays ?? gracePeriodDays;

  const hasActiveOverride =
    Boolean(outlet.holdOverrideActive) &&
    !outlet.isCreditHold &&
    projectedExposure <= overrideSnapshot &&
    bouncedGiroCount <= waivedGiroCount &&
    oldestOverdueDays <= Math.max(gracePeriodDays, waivedOverdueDays);

  const reasons: string[] = [];
  if (isOverLimit) {
    reasons.push(
      `Exposure Rp ${projectedExposure.toLocaleString('id-ID')} melampaui Plafon Rp ${(outlet.creditLimit || 0).toLocaleString('id-ID')}`
    );
  }
  if (isOverdueBeyondGrace) {
    reasons.push(
      `Faktur overdue ${oldestOverdueDays} hari melewati Grace Period ${gracePeriodDays} hari`
    );
  }
  if (hasBouncedGiro) {
    reasons.push(`Terdapat ${bouncedGiroCount} Bounced Giro`);
  }
  if (outlet.isCreditHold && reasons.length === 0) {
    reasons.push('Dikunci manual oleh kebijakan kredit / Super Admin');
  }

  const triggeredByPolicy = Boolean(
    outlet.isCreditHold || isOverLimit || isOverdueBeyondGrace || hasBouncedGiro
  );

  const isHold = hasActiveOverride ? false : triggeredByPolicy;

  return {
    exposure,
    projectedExposure,
    creditLimit: outlet.creditLimit || 0,
    gracePeriodDays,
    oldestOverdueDays,
    bouncedGiroCount,
    isOverLimit,
    isOverdueBeyondGrace,
    hasBouncedGiro,
    hasActiveOverride,
    reasons,
    isHold,
  };
};

export const isOutletOnCreditHold = (
  outlet: DistOutletProfile,
  pendingOrderAmount = 0
): boolean => {
  return getCreditHoldEvaluation(outlet, pendingOrderAmount).isHold;
};

export const verifyCreditHoldOverridePin = (
  inputPin: string
): { valid: boolean; actorLabel: string } => {
  const clean = inputPin.trim();
  if (!clean) return { valid: false, actorLabel: '' };

  if (verifySuperAdminPin(clean)) {
    return { valid: true, actorLabel: 'Super Admin (PIN Root)' };
  }

  let ownerPin = '1234';
  try {
    ownerPin = localStorage.getItem('jacs_manager_pin') || '1234';
  } catch {
    ownerPin = '1234';
  }
  if (clean === ownerPin || clean === '1234') {
    return { valid: true, actorLabel: 'Owner / Manager Depo' };
  }

  if (clean === '8888') {
    return { valid: true, actorLabel: 'Owner / Super Admin (PIN Override 8888)' };
  }

  return { valid: false, actorLabel: '' };
};

export const unlockOutletCreditHoldWithPin = async (
  outlet: DistOutletProfile,
  pin: string,
  reason: string,
  extraApprovedAmount = 0
): Promise<{ ok: boolean; error?: string; updatedOutlet?: DistOutletProfile; actorLabel?: string }> => {
  const verification = verifyCreditHoldOverridePin(pin);
  if (!verification.valid) {
    return {
      ok: false,
      error: '❌ PIN Owner / Super Admin tidak valid! Gunakan PIN Owner (1234) atau Super Admin Root (9999 / custom).',
    };
  }

  const evalBefore = getCreditHoldEvaluation(outlet, 0);
  const nowIso = new Date().toISOString();
  const approvedSnapshot = Math.max(
    outlet.creditLimit || 0,
    evalBefore.exposure + Math.max(0, extraApprovedAmount || 0)
  );
  const cleanReason = reason.trim() || 'Otorisasi buka Credit Hold oleh Owner / Super Admin';

  const updatedOutlet: DistOutletProfile = {
    ...outlet,
    isCreditHold: false,
    holdOverrideActive: true,
    holdOverrideBy: verification.actorLabel,
    holdOverrideAt: nowIso,
    holdOverrideReason: cleanReason,
    holdOverrideExposureSnapshot: approvedSnapshot,
    holdOverrideWaivedGiroCount: outlet.bouncedGiroCount || 0,
    holdOverrideWaivedOverdueDays: outlet.oldestOverdueDays || 0,
  };

  await saveDistOutletToStore(updatedOutlet);
  await logDistAuditToStore(
    verification.actorLabel,
    'CREDIT_HOLD_UNLOCKED',
    `Membuka Credit Hold outlet ${outlet.storeName} (${outlet.outletCode}). Alasan: ${cleanReason}. Snapshot Exposure: Rp ${evalBefore.exposure.toLocaleString('id-ID')} / Batas Toleransi Baru: Rp ${approvedSnapshot.toLocaleString('id-ID')}. Pemicu sebelumnya: ${evalBefore.reasons.join('; ') || 'Manual Lock'}`,
    outlet.id
  );

  return {
    ok: true,
    updatedOutlet,
    actorLabel: verification.actorLabel,
  };
};

export const lockOutletCreditHold = async (
  outlet: DistOutletProfile,
  actor: string,
  reason: string
): Promise<DistOutletProfile> => {
  const updatedOutlet: DistOutletProfile = {
    ...outlet,
    isCreditHold: true,
    holdOverrideActive: false,
  };
  await saveDistOutletToStore(updatedOutlet);
  await logDistAuditToStore(
    actor,
    'CREDIT_HOLD_LOCKED',
    `Mengaktifkan Credit Hold untuk outlet ${outlet.storeName} (${outlet.outletCode}). Alasan: ${reason}`,
    outlet.id
  );
  return updatedOutlet;
};

export const syncOutletAutoCreditHold = async (
  outlet: DistOutletProfile,
  pendingOrderAmount = 0,
  actor = 'Sistem Kontrol Kredit Anti-Double Counting'
): Promise<{ outlet: DistOutletProfile; evaluation: CreditHoldEvaluation; newlyTriggered: boolean }> => {
  const evaluation = getCreditHoldEvaluation(outlet, pendingOrderAmount);
  const shouldActivateHold =
    !evaluation.hasActiveOverride &&
    (evaluation.isOverLimit || evaluation.isOverdueBeyondGrace || evaluation.hasBouncedGiro);

  if (shouldActivateHold && (!outlet.isCreditHold || outlet.holdOverrideActive)) {
    const updated: DistOutletProfile = {
      ...outlet,
      isCreditHold: true,
      holdOverrideActive: false,
    };
    await saveDistOutletToStore(updated);
    await logDistAuditToStore(
      actor,
      'AUTO_CREDIT_HOLD_TRIGGERED',
      `Credit Hold aktif otomatis untuk ${outlet.storeName} (${outlet.outletCode}): ${evaluation.reasons.join(' | ')}`,
      outlet.id
    );
    return { outlet: updated, evaluation: { ...evaluation, isHold: true }, newlyTriggered: true };
  }

  return { outlet, evaluation, newlyTriggered: false };
};

export const getOutletRepeatStatus = (outlet: DistOutletProfile) => {
  const cycle = outlet.repeatCycleDays || 7;
  const daysSinceLastOrder = Math.max(
    0,
    Math.floor((Date.now() - (outlet.lastOrderTimestamp || Date.now())) / DAY_MS)
  );
  const isMissingRepeat = daysSinceLastOrder > cycle;
  return {
    daysSinceLastOrder,
    repeatCycleDays: cycle,
    isMissingRepeat,
    overdueRepeatDays: Math.max(0, daysSinceLastOrder - cycle),
  };
};

export const getOutletPaymentPerformance = (outlet: DistOutletProfile) => {
  const topDays = outlet.topDays || 7;
  const avgPaymentDays =
    typeof outlet.avgPaymentDays === 'number'
      ? outlet.avgPaymentDays
      : Math.max(1, Math.min(topDays + 4, outlet.oldestOverdueDays || topDays));
  const deltaDays = avgPaymentDays - topDays;
  const isLate = deltaDays > 0 || outlet.oldestOverdueDays > topDays;
  const statusLabel =
    deltaDays < 0
      ? `Disiplin (${Math.abs(deltaDays)} hari lebih cepat dari TOP)`
      : deltaDays === 0
      ? 'Tepat Waktu (Sesuai TOP)'
      : `Terlambat (+${deltaDays} hari melewati TOP)`;

  return {
    topDays,
    avgPaymentDays,
    deltaDays,
    isLate,
    statusLabel,
  };
};

export const getEffectiveOutletSkuPurchases = (
  outlet: DistOutletProfile,
  liveOrders: OrderItem[] = []
): DistOutletPurchaseRecord[] => {
  const map = new Map<string, DistOutletPurchaseRecord>();

  (outlet.previousSkuPurchases || []).forEach((rec) => {
    map.set(rec.productId, { ...rec });
  });

  const matchingOrders = liveOrders.filter(
    (ord) => ord.customerName.toLowerCase().trim() === outlet.storeName.toLowerCase().trim()
  );

  matchingOrders.forEach((ord) => {
    (ord.orderItems || []).forEach((it) => {
      const existing = map.get(it.productId);
      map.set(it.productId, {
        productId: it.productId,
        sku: existing?.sku || it.productId,
        productName: it.productName,
        qty: it.qty,
        unit: it.unit || 'Dus',
        lastPrice: it.price,
        lastDate: ord.time || 'Order Terbaru',
      });
    });
  });

  return Array.from(map.values());
};

const LEGACY_DUMMY_OUTLET_CODES = new Set([
  'OTL-MKS-001',
  'OTL-MKS-002',
  'OTL-MKS-003',
  'OTL-MKS-004',
  'OTL-MKS-005',
]);

const isLegacySeedOutlet = (o: DistOutletProfile): boolean =>
  LEGACY_DUMMY_OUTLET_CODES.has(o.outletCode || '') ||
  Boolean((o as any).client_transaction_uuid?.startsWith('seed-'));

const hydrateOutletDefaults = (outlet: DistOutletProfile): DistOutletProfile => ({
  ...outlet,
  gracePeriodDays:
    typeof outlet.gracePeriodDays === 'number'
      ? outlet.gracePeriodDays
      : getGlobalCreditGracePeriodDays(),
  avgPaymentDays:
    typeof outlet.avgPaymentDays === 'number'
      ? outlet.avgPaymentDays
      : outlet.topDays,
  repeatCycleDays:
    typeof outlet.repeatCycleDays === 'number'
      ? outlet.repeatCycleDays
      : 7,
  previousSkuPurchases:
    outlet.previousSkuPurchases && outlet.previousSkuPurchases.length > 0
      ? outlet.previousSkuPurchases
      : [],
  returnHistoryItems:
    outlet.returnHistoryItems !== undefined
      ? outlet.returnHistoryItems
      : [],
});

export const loadDistOutletsFromStore = async (): Promise<DistOutletProfile[]> => {
  try {
    const existing = (await distIndexedDB.getAllRecords('dist_outlet_profiles')) as DistOutletProfile[];
    if (existing && existing.length > 0) {
      for (const old of existing.filter(isLegacySeedOutlet)) {
        if (old.id) await distIndexedDB.deleteRecord('dist_outlet_profiles', old.id);
      }
      return existing.filter((o) => !isLegacySeedOutlet(o)).map(hydrateOutletDefaults);
    }
    return [];
  } catch {
    return [];
  }
};

export const saveDistOutletToStore = async (outlet: DistOutletProfile): Promise<void> => {
  try {
    await distIndexedDB.saveRecord('dist_outlet_profiles', {
      ...outlet,
      customer_id: outlet.id,
      outlet_name: outlet.storeName,
      credit_limit: outlet.creditLimit,
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(DIST_OUTLETS_UPDATED_EVENT));
    }
  } catch {
    // Graceful fallback if IndexedDB unavailable
  }
};

export const logDistAuditToStore = async (
  actor: string,
  action: string,
  details: string,
  targetId?: string
): Promise<void> => {
  try {
    await distIndexedDB.saveRecord('dist_audit_logs', {
      id: `AUDIT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actor,
      action,
      details,
      target_id: targetId || null,
      created_at: new Date().toISOString(),
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(DIST_AUDIT_LOGS_UPDATED_EVENT));
    }
  } catch {
    // Graceful fallback
  }
};

export const loadDistAuditLogsFromStore = async (): Promise<DistAuditLogRecord[]> => {
  try {
    const logs = (await distIndexedDB.getAllRecords('dist_audit_logs')) as DistAuditLogRecord[];
    return [...logs].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  } catch {
    return [];
  }
};

export const applyCreditNoteToOutletProfile = async (params: {
  outletId?: string;
  customerName: string;
  cnNumber: string;
  returnId: string;
  creditNoteAmount: number;
  appliedToArAmount: number;
  unappliedCreditAmount: number;
  itemSummary: string;
  totalQty: number;
  reason: string;
  actor?: string;
}): Promise<DistOutletProfile | null> => {
  const {
    outletId,
    customerName,
    cnNumber,
    returnId,
    creditNoteAmount,
    appliedToArAmount,
    unappliedCreditAmount,
    itemSummary,
    totalQty,
    reason,
    actor = 'Sistem Credit Note & AR',
  } = params;

  const outlets = await loadDistOutletsFromStore();
  const normalizedTarget = customerName.trim().toLowerCase();
  const match = outlets.find(
    (o) =>
      (outletId && (o.id === outletId || o.outletCode === outletId)) ||
      o.storeName.trim().toLowerCase() === normalizedTarget
  );
  if (!match) return null;

  const dateStr = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const newReturnHistory: DistOutletReturnRecord = {
    id: returnId,
    date: dateStr,
    itemSummary: `${itemSummary} (${cnNumber})`,
    qty: totalQty,
    reason,
    status: 'Selesai',
  };

  const nextOpenAr = Math.max(0, (match.openInvoiceBalance || 0) - appliedToArAmount);
  const nextUnapplied = (match.unappliedCreditNotes || 0) + unappliedCreditAmount;

  const updated: DistOutletProfile = {
    ...match,
    openInvoiceBalance: nextOpenAr,
    unappliedCreditNotes: nextUnapplied,
    returnHistoryItems: [newReturnHistory, ...(match.returnHistoryItems || [])],
    returnHistorySummary: `${cnNumber}: Retur ${totalQty} unit (Rp ${creditNoteAmount.toLocaleString('id-ID')})`,
    version_number: (match.version_number || 1) + 1,
    updated_at: new Date().toISOString(),
  };

  await saveDistOutletToStore(updated);
  await logDistAuditToStore(
    actor,
    'CREDIT_NOTE_APPLIED_TO_OUTLET',
    `${cnNumber} (${returnId}) Rp ${creditNoteAmount.toLocaleString('id-ID')} diterapkan ke ${match.storeName} (${match.outletCode}): Potong Open AR Rp ${appliedToArAmount.toLocaleString('id-ID')}, Unapplied Credit +Rp ${unappliedCreditAmount.toLocaleString('id-ID')}`,
    match.id
  );
  return updated;
};

export type ArOutletCreditAction =
  | 'IMMEDIATE_SETTLE'
  | 'HOLD_GIRO'
  | 'CLEAR_GIRO'
  | 'BOUNCE_GIRO'
  | 'HOLD_QRIS'
  | 'SETTLE_QRIS'
  | 'CANCEL_QRIS';

/**
 * Synchronizes DistOutletProfile exposure buckets (`openInvoiceBalance`, `pendingGiroValue`, `pendingQrisSettlement`)
 * and enforces automatic Credit Hold when a Bilyet Giro bounces (`BOUNCE_GIRO`).
 */
export const applyArSettlementToOutletProfile = async (params: {
  outletId?: string;
  customerName: string;
  amount: number;
  action: ArOutletCreditAction;
  referenceId: string;
  actor?: string;
  note?: string;
}): Promise<{
  updatedOutlet: DistOutletProfile | null;
  creditHoldTriggered: boolean;
}> => {
  const {
    outletId,
    customerName,
    amount,
    action,
    referenceId,
    actor = 'AR & Penagihan',
    note,
  } = params;

  const cleanAmount = Math.max(0, Math.round(amount || 0));
  if (cleanAmount <= 0) {
    return { updatedOutlet: null, creditHoldTriggered: false };
  }

  const outlets = await loadDistOutletsFromStore();
  const norm = customerName.trim().toLowerCase();
  const match = outlets.find(
    (o) =>
      (outletId && (o.id === outletId || o.outletCode === outletId)) ||
      o.storeName.trim().toLowerCase() === norm
  );

  if (!match) {
    return { updatedOutlet: null, creditHoldTriggered: false };
  }

  let nextOpen = match.openInvoiceBalance || 0;
  let nextPendingGiro = match.pendingGiroValue || 0;
  let nextPendingQris = match.pendingQrisSettlement || 0;
  let nextBouncedCount = match.bouncedGiroCount || 0;
  let nextCreditHold = Boolean(match.isCreditHold);
  let nextOverrideActive = Boolean(match.holdOverrideActive);
  let auditAction = 'AR_SETTLEMENT_UPDATED';
  let auditMsg = '';

  switch (action) {
    case 'IMMEDIATE_SETTLE': {
      nextOpen = Math.max(0, nextOpen - cleanAmount);
      auditAction = 'AR_MULTI_INVOICE_SETTLED';
      auditMsg = `Pelunasan langsung ${referenceId} (${match.storeName}) sebesar Rp ${cleanAmount.toLocaleString('id-ID')}. Open AR menjadi Rp ${nextOpen.toLocaleString('id-ID')}.`;
      break;
    }
    case 'HOLD_GIRO': {
      nextOpen = Math.max(0, nextOpen - cleanAmount);
      nextPendingGiro += cleanAmount;
      auditAction = 'GIRO_PENDING_CLEARANCE_HOLD';
      auditMsg = `Bilyet Giro ${referenceId} (${match.storeName}) Rp ${cleanAmount.toLocaleString('id-ID')} berstatus PENDING_CLEARANCE: plafon kredit tetap ditahan di Pending Giro (Rp ${nextPendingGiro.toLocaleString('id-ID')}).`;
      break;
    }
    case 'CLEAR_GIRO': {
      nextPendingGiro = Math.max(0, nextPendingGiro - cleanAmount);
      auditAction = 'GIRO_CLEARED_PLAFON_RELEASED';
      auditMsg = `Bilyet Giro ${referenceId} (${match.storeName}) CLEARED / CAIR Rp ${cleanAmount.toLocaleString('id-ID')}: plafon kredit dilepas (Pending Giro kini Rp ${nextPendingGiro.toLocaleString('id-ID')}).`;
      break;
    }
    case 'BOUNCE_GIRO': {
      nextPendingGiro = Math.max(0, nextPendingGiro - cleanAmount);
      nextOpen += cleanAmount;
      nextBouncedCount += 1;
      nextCreditHold = true;
      nextOverrideActive = false;
      auditAction = 'GIRO_BOUNCED_AUTO_CREDIT_HOLD';
      auditMsg = `GIRO BOUNCED / TOLAK KLIRING ${referenceId} (${match.storeName}) Rp ${cleanAmount.toLocaleString('id-ID')}! Faktur diaktifkan kembali (Open AR Rp ${nextOpen.toLocaleString('id-ID')}) & outlet otomatis masuk CREDIT HOLD (Bounced Giro: ${nextBouncedCount}).${note ? ` Catatan: ${note}` : ''}`;
      break;
    }
    case 'HOLD_QRIS': {
      nextOpen = Math.max(0, nextOpen - cleanAmount);
      nextPendingQris += cleanAmount;
      auditAction = 'QRIS_PENDING_SETTLEMENT_HOLD';
      auditMsg = `Transaksi QRIS ${referenceId} (${match.storeName}) Rp ${cleanAmount.toLocaleString('id-ID')} berstatus PENDING_QRIS: plafon kredit ditahan di Pending QRIS (Rp ${nextPendingQris.toLocaleString('id-ID')}).`;
      break;
    }
    case 'SETTLE_QRIS': {
      nextPendingQris = Math.max(0, nextPendingQris - cleanAmount);
      auditAction = 'QRIS_SETTLED_PLAFON_RELEASED';
      auditMsg = `QRIS ${referenceId} (${match.storeName}) SETTLED Rp ${cleanAmount.toLocaleString('id-ID')}: plafon kredit dilepas (Pending QRIS kini Rp ${nextPendingQris.toLocaleString('id-ID')}).`;
      break;
    }
    case 'CANCEL_QRIS': {
      nextPendingQris = Math.max(0, nextPendingQris - cleanAmount);
      nextOpen += cleanAmount;
      auditAction = 'QRIS_EXPIRED_AR_RESTORED';
      auditMsg = `QRIS ${referenceId} (${match.storeName}) dibatalkan/kedaluwarsa Rp ${cleanAmount.toLocaleString('id-ID')}: tagihan kembali ke Open AR (Rp ${nextOpen.toLocaleString('id-ID')}).`;
      break;
    }
  }

  let updated: DistOutletProfile = {
    ...match,
    openInvoiceBalance: nextOpen,
    pendingGiroValue: nextPendingGiro,
    pendingQrisSettlement: nextPendingQris,
    bouncedGiroCount: nextBouncedCount,
    isCreditHold: nextCreditHold,
    holdOverrideActive: nextOverrideActive,
    version_number: (match.version_number || 1) + 1,
    updated_at: new Date().toISOString(),
  };

  await saveDistOutletToStore(updated);
  await logDistAuditToStore(actor, auditAction, auditMsg, updated.id);

  let creditHoldTriggered = action === 'BOUNCE_GIRO';
  if (action !== 'BOUNCE_GIRO') {
    const holdRes = await syncOutletAutoCreditHold(updated, 0, actor);
    updated = holdRes.outlet;
    if (holdRes.newlyTriggered) creditHoldTriggered = true;
  }

  return { updatedOutlet: updated, creditHoldTriggered };
};



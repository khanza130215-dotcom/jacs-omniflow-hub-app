import { KasirTransaction, ReceivableItem } from '../types';
import { distIndexedDB } from './omniFlowRepository';
import {
  inspectReturnQuarantineBatchSplit,
  receiveSalesReturnToQuarantineBatch,
} from './batchFefoStore';
import { applyCreditNoteToOutletProfile, logDistAuditToStore } from './distOutletStore';

export type SalesReturnQcStatus = 'IN_QUARANTINE_QC' | 'QC_INSPECTED_CN_ISSUED';

export interface SalesReturnLineItem {
  productId: string;
  productName: string;
  sku?: string;
  unit: string;
  unitPrice: number;
  returnQty: number;
  goodQty: number;
  badQty: number;
  subtotal: number;
  batchNumber?: string;
  expiredDate?: string;
  quarantineBatchId?: string;
}

export interface DistCreditNoteRecord {
  id: string; // RET-2026-XXXX or CN-2026-XXXX
  cn_number?: string; // Assigned only after QC inspection passes
  return_id: string;
  invoice_id: string; // Immutable invoice reference
  order_id?: string;
  outlet_id?: string;
  customer_name: string;
  customer_phone?: string;
  invoice_original_total: number;
  amount: number; // Credit Note value (Rp)
  applied_ar_amount: number; // Automatically deducted from outlet AR
  unapplied_credit_amount: number; // Excess if invoice already Lunas or CN > AR
  applied_receivable_id?: string;
  reason: string;
  sales_return_status: SalesReturnQcStatus;
  status:
    | 'Menunggu Inspeksi QC (QUARANTINE_WH)'
    | 'Credit Note Terbit • Potong AR'
    | 'Credit Note Terbit • Unapplied Credit';
  total_return_qty: number;
  good_qty: number;
  bad_qty: number;
  quarantine_batch_id?: string;
  items: SalesReturnLineItem[];
  submitted_by: string;
  submitted_at: string;
  qc_inspected_by?: string;
  qc_inspected_at?: string;
  version_number: number;
  client_transaction_uuid: string;
  created_at: string;
  updated_at: string;
}

const CREDIT_NOTES_CACHE_KEY = 'omniflow_dist_credit_notes_v2';
const LEGACY_CREDIT_NOTES_KEYS = [
  'omniflow_dist_credit_notes_v1',
  'omniflow_dist_credit_notes_seeded_v1',
];
export const DIST_CREDIT_NOTES_UPDATED_EVENT = 'omniflow_dist_credit_notes_updated';

const purgeLegacyCreditNoteKeys = (): void => {
  try {
    if (typeof window !== 'undefined') {
      LEGACY_CREDIT_NOTES_KEYS.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // ignore
  }
};

const makeUuid = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `uuid-cn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

const emitUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_CREDIT_NOTES_UPDATED_EVENT));
  }
};

export const INITIAL_DIST_CREDIT_NOTES: DistCreditNoteRecord[] = [];

const isSeedCreditNote = (rec: DistCreditNoteRecord): boolean =>
  Boolean(rec.client_transaction_uuid?.startsWith('seed-')) ||
  ['RET-2026-0002', 'CN-2026-0001'].includes(rec.id || '');

export const getCachedDistCreditNotesSync = (): DistCreditNoteRecord[] => {
  purgeLegacyCreditNoteKeys();
  try {
    const raw = localStorage.getItem(CREDIT_NOTES_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as DistCreditNoteRecord[]).filter((x) => !isSeedCreditNote(x));
      }
    }
  } catch {
    // ignore
  }
  return [];
};

const setCachedDistCreditNotesSync = (list: DistCreditNoteRecord[]) => {
  try {
    localStorage.setItem(CREDIT_NOTES_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
};

export const clearDistCreditNotesStore = (): void => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(CREDIT_NOTES_CACHE_KEY);
      LEGACY_CREDIT_NOTES_KEYS.forEach((k) => localStorage.removeItem(k));
    }
  } catch {}
  emitUpdated();
};

export const seedDistCreditNotesSimulation = async (): Promise<void> => {
  setCachedDistCreditNotesSync([]);
  emitUpdated();
};

export const loadDistCreditNotes = async (): Promise<DistCreditNoteRecord[]> => {
  purgeLegacyCreditNoteKeys();
  try {
    const existing = (await distIndexedDB.getAllRecords('dist_credit_notes')) as DistCreditNoteRecord[];
    for (const old of (existing || []).filter(isSeedCreditNote)) {
      if (old.id) await distIndexedDB.deleteRecord('dist_credit_notes', old.id);
    }
    const filtered = (existing || []).filter((x) => !isSeedCreditNote(x));
    if (filtered.length > 0) {
      const sorted = [...filtered].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      setCachedDistCreditNotesSync(sorted);
      return sorted;
    }
    setCachedDistCreditNotesSync([]);
    return [];
  } catch {
    return getCachedDistCreditNotesSync();
  }
};

const generateReturnId = (existing: DistCreditNoteRecord[]) => {
  const num = existing.length + 1;
  return `RET-2026-${String(num).padStart(4, '0')}`;
};

const generateCnNumber = (existing: DistCreditNoteRecord[]) => {
  const issuedCount = existing.filter((r) => Boolean(r.cn_number)).length + 1;
  return `CN-2026-${String(issuedCount).padStart(4, '0')}`;
};

/**
 * Step 1 of Sales Return:
 * - Never alters the immutable invoice (`KasirTransaction`).
 * - Forces returned goods directly into `QUARANTINE_WH` for QC Good Stock vs Bad Stock inspection.
 */
export const submitSalesReturnToQuarantine = async (params: {
  invoice: KasirTransaction;
  productId: string;
  productName: string;
  sku?: string;
  unit: string;
  unitPrice: number;
  returnQty: number;
  reason: string;
  batchNumber?: string;
  expiredDate?: string;
  actor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  record?: DistCreditNoteRecord;
  allRecords: DistCreditNoteRecord[];
}> => {
  const {
    invoice,
    productId,
    productName,
    sku,
    unit,
    unitPrice,
    returnQty,
    reason,
    batchNumber,
    expiredDate,
    actor = 'AR & Penagihan',
  } = params;

  const existing = await loadDistCreditNotes();

  if (!invoice || !invoice.id) {
    return { ok: false, error: 'Faktur asal wajib dipilih.', allRecords: existing };
  }
  const cleanQty = Math.max(0, Math.round(returnQty));
  if (cleanQty <= 0) {
    return { ok: false, error: 'Jumlah retur harus lebih besar dari 0.', allRecords: existing };
  }
  const cleanReason = (reason || '').trim();
  if (cleanReason.length < 3) {
    return { ok: false, error: 'Alasan retur wajib diisi.', allRecords: existing };
  }

  const returnValue = Math.min(invoice.totalAmount, cleanQty * Math.max(0, unitPrice));
  const returnId = generateReturnId(existing);
  const nowIso = new Date().toISOString();

  // Wajib masuk QUARANTINE_WH terlebih dahulu (tidak menambah stok Active WH sebelum lolos QC)
  const { quarantineBatch } = await receiveSalesReturnToQuarantineBatch({
    returnId,
    invoiceId: invoice.id,
    customerName: invoice.customerName,
    productId,
    productName,
    sku,
    unit,
    qty: cleanQty,
    batchNumber,
    expiredDate,
    reason: cleanReason,
    actor,
  });

  const newRecord: DistCreditNoteRecord = {
    id: returnId,
    return_id: returnId,
    invoice_id: invoice.id,
    order_id: invoice.orderId,
    customer_name: invoice.customerName,
    customer_phone: invoice.customerPhone,
    invoice_original_total: invoice.totalAmount,
    amount: returnValue,
    applied_ar_amount: 0,
    unapplied_credit_amount: 0,
    reason: cleanReason,
    sales_return_status: 'IN_QUARANTINE_QC',
    status: 'Menunggu Inspeksi QC (QUARANTINE_WH)',
    total_return_qty: cleanQty,
    good_qty: 0,
    bad_qty: 0,
    quarantine_batch_id: quarantineBatch.id,
    items: [
      {
        productId,
        productName,
        sku: sku || productId,
        unit,
        unitPrice,
        returnQty: cleanQty,
        goodQty: 0,
        badQty: 0,
        subtotal: returnValue,
        batchNumber: quarantineBatch.batch_number,
        expiredDate: quarantineBatch.expired_date,
        quarantineBatchId: quarantineBatch.id,
      },
    ],
    submitted_by: actor,
    submitted_at: nowIso,
    version_number: 1,
    client_transaction_uuid: makeUuid(),
    created_at: nowIso,
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_credit_notes', newRecord);

  const nextList = [newRecord, ...existing];
  setCachedDistCreditNotesSync(nextList);
  emitUpdated();

  await logDistAuditToStore(
    actor,
    'SALES_RETURN_SUBMITTED',
    `Pengajuan Retur #${returnId} atas Faktur Immutable ${invoice.id} (${invoice.customerName}): ${cleanQty} ${unit} ${productName} (Nilai Rp ${returnValue.toLocaleString('id-ID')}) masuk QUARANTINE_WH (${quarantineBatch.batch_number}).`,
    newRecord.id
  );

  return { ok: true, record: newRecord, allRecords: nextList };
};

/**
 * Step 2 of Sales Return (KEPALA GUDANG QC):
 * - Inspects `QUARANTINE_WH` batch: splits into Good Stock (returned to `ACTIVE_WH`) & Bad Stock (Afkir).
 * - Preserves source Invoice immutability (never edits or deletes `invoice`).
 * - Automatically issues formal Credit Note (`CN-2026-XXXX`) and deducts outlet AR balance (`ReceivableItem` + `DistOutletProfile`).
 */
export const inspectSalesReturnAndIssueCreditNote = async (params: {
  returnRecordId: string;
  goodQty: number;
  badQty: number;
  receivables: ReceivableItem[];
  actor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  updatedRecord?: DistCreditNoteRecord;
  allRecords: DistCreditNoteRecord[];
  matchedReceivableId?: string;
  appliedArAmount: number;
  unappliedCreditAmount: number;
  goodReleasedQty: number;
  badDisposedQty: number;
}> => {
  const { returnRecordId, goodQty, badQty, receivables, actor = 'Kepala Gudang (QC)' } = params;
  const existing = await loadDistCreditNotes();
  const target = existing.find((r) => r.id === returnRecordId || r.return_id === returnRecordId);

  if (!target) {
    return {
      ok: false,
      error: 'Dokumen retur tidak ditemukan.',
      allRecords: existing,
      appliedArAmount: 0,
      unappliedCreditAmount: 0,
      goodReleasedQty: 0,
      badDisposedQty: 0,
    };
  }

  // Idempotency guard against double Credit Note issuance
  if (target.sales_return_status === 'QC_INSPECTED_CN_ISSUED' && target.cn_number) {
    return {
      ok: false,
      error: `Credit Note ${target.cn_number} sudah diterbitkan sebelumnya untuk retur ${target.return_id}.`,
      allRecords: existing,
      appliedArAmount: target.applied_ar_amount,
      unappliedCreditAmount: target.unapplied_credit_amount,
      goodReleasedQty: target.good_qty,
      badDisposedQty: target.bad_qty,
    };
  }

  const safeGood = Math.max(0, Math.round(goodQty));
  const safeBad = Math.max(0, Math.round(badQty));
  if (safeGood + safeBad !== target.total_return_qty) {
    return {
      ok: false,
      error: `Total Good Stock (${safeGood}) + Bad Stock (${safeBad}) wajib sama dengan Qty Retur (${target.total_return_qty}).`,
      allRecords: existing,
      appliedArAmount: 0,
      unappliedCreditAmount: 0,
      goodReleasedQty: 0,
      badDisposedQty: 0,
    };
  }

  // 1. Proses fisik di QUARANTINE_WH (Good -> ACTIVE_WH, Bad -> AFKIR)
  let releasedGoodQty = safeGood;
  let disposedBadQty = safeBad;
  if (target.quarantine_batch_id) {
    const splitRes = await inspectReturnQuarantineBatchSplit({
      batchId: target.quarantine_batch_id,
      goodQty: safeGood,
      badQty: safeBad,
      returnId: target.return_id,
      actor,
    });
    releasedGoodQty = splitRes.releasedGoodQty;
    disposedBadQty = splitRes.disposedBadQty;
  }

  // 2. Hitung alokasi pemotongan Piutang AR vs Unapplied Credit
  const matchedAr = receivables.find(
    (r) =>
      r.status !== 'LUNAS' &&
      r.amount > 0 &&
      (r.invoiceId === target.invoice_id ||
        (target.order_id && r.orderId === target.order_id) ||
        r.customerName.trim().toLowerCase() === target.customer_name.trim().toLowerCase())
  );

  const cnAmount = target.amount;
  const appliedArAmount = matchedAr ? Math.min(matchedAr.amount, cnAmount) : 0;
  const unappliedCreditAmount = Math.max(0, cnAmount - appliedArAmount);

  const cnNumber = generateCnNumber(existing);
  const nowIso = new Date().toISOString();

  const updatedItems = target.items.map((it, idx) =>
    idx === 0
      ? {
          ...it,
          goodQty: safeGood,
          badQty: safeBad,
        }
      : it
  );

  const updatedRecord: DistCreditNoteRecord = {
    ...target,
    cn_number: cnNumber,
    amount: cnAmount,
    applied_ar_amount: appliedArAmount,
    unapplied_credit_amount: unappliedCreditAmount,
    applied_receivable_id: matchedAr?.id,
    sales_return_status: 'QC_INSPECTED_CN_ISSUED',
    status:
      appliedArAmount > 0
        ? 'Credit Note Terbit • Potong AR'
        : 'Credit Note Terbit • Unapplied Credit',
    good_qty: safeGood,
    bad_qty: safeBad,
    items: updatedItems,
    qc_inspected_by: actor,
    qc_inspected_at: nowIso,
    version_number: (target.version_number || 1) + 1,
    client_transaction_uuid: makeUuid(),
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_credit_notes', updatedRecord);
  const nextList = existing.map((r) => (r.id === target.id ? updatedRecord : r));
  setCachedDistCreditNotesSync(nextList);
  emitUpdated();

  const primaryItem = target.items[0];
  await applyCreditNoteToOutletProfile({
    outletId: target.outlet_id,
    customerName: target.customer_name,
    cnNumber,
    returnId: target.return_id,
    creditNoteAmount: cnAmount,
    appliedToArAmount: appliedArAmount,
    unappliedCreditAmount,
    itemSummary: primaryItem ? primaryItem.productName : `Retur Faktur ${target.invoice_id}`,
    totalQty: target.total_return_qty,
    reason: target.reason,
    actor,
  });

  await logDistAuditToStore(
    actor,
    'CREDIT_NOTE_ISSUED_FROM_QC',
    `Terbit Credit Note ${cnNumber} dari Retur ${target.return_id} (Faktur Immutable ${target.invoice_id}): Good=${safeGood} → ACTIVE_WH, Bad=${safeBad} → AFKIR. Nilai CN: Rp ${cnAmount.toLocaleString('id-ID')} (Potong AR ${matchedAr?.id || '-'}: Rp ${appliedArAmount.toLocaleString('id-ID')}, Unapplied Credit: Rp ${unappliedCreditAmount.toLocaleString('id-ID')}).`,
    updatedRecord.id
  );

  return {
    ok: true,
    updatedRecord,
    allRecords: nextList,
    matchedReceivableId: matchedAr?.id,
    appliedArAmount,
    unappliedCreditAmount,
    goodReleasedQty: releasedGoodQty,
    badDisposedQty: disposedBadQty,
  };
};

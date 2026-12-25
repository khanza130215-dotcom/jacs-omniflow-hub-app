import QRCode from 'qrcode';
import { ReceivableItem } from '../types';
import { distIndexedDB } from './omniFlowRepository';
import { applyArSettlementToOutletProfile, logDistAuditToStore } from './distOutletStore';

export type ArPaymentMethod = 'TUNAI' | 'TRANSFER_BANK' | 'BILYET_GIRO' | 'QRIS';
export type ArAllocationMode = 'FIFO' | 'MANUAL';

export type GiroClearanceStatus = 'PENDING_CLEARANCE' | 'CLEARED' | 'BOUNCED';
export type QrisTxStatus = 'PENDING_QRIS' | 'SETTLED' | 'EXPIRED';
export type QrisMode = 'DYNAMIC' | 'STATIC';

export interface AllocatedInvoiceEntry {
  receivableId: string;
  invoiceId?: string;
  orderId?: string;
  customerName: string;
  dueDate: string;
  amountBefore: number;
  amountApplied: number;
  amountRemainingAfter: number;
}

export interface DistArCollectionRecord {
  id: string;
  collection_number: string;
  outlet_id?: string;
  customer_name: string;
  allocation_mode: ArAllocationMode;
  payment_method: ArPaymentMethod;
  total_amount: number;
  status: 'SETTLED' | 'PENDING_CLEARANCE' | 'PENDING_QRIS' | 'BOUNCED' | 'EXPIRED';
  reference_id: string; // Bank ref, Giro ID, or QRIS ID
  bank_name?: string;
  notes?: string;
  allocated_invoices: AllocatedInvoiceEntry[];
  created_by: string;
  created_at: string;
  updated_at: string;
  version_number: number;
  client_transaction_uuid: string;
}

export interface DistGiroRecord {
  id: string;
  giro_number: string;
  bank_name: string;
  outlet_id?: string;
  customer_name: string;
  received_date: string; // YYYY-MM-DD
  due_date: string; // YYYY-MM-DD
  amount: number;
  status: GiroClearanceStatus;
  linked_collection_id: string;
  allocated_invoices: AllocatedInvoiceEntry[];
  bounced_reason?: string;
  cleared_at?: string;
  bounced_at?: string;
  proof_image_url?: string;
  notes?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  version_number: number;
  client_transaction_uuid: string;
}

export interface DistQrisTransactionRecord {
  id: string;
  qris_tx_number: string;
  qris_mode: QrisMode;
  outlet_id?: string;
  customer_name: string;
  amount: number;
  locked_nominal: boolean; // True for QRIS Dinamis (auto-locked to exact multi-invoice total)
  qr_payload: string;
  rrn?: string; // Retrieval Reference Number (mandatory for QRIS Statis)
  proof_image_url?: string; // Receipt / screenshot proof (for QRIS Statis)
  status: QrisTxStatus;
  linked_collection_id: string;
  allocated_invoices: AllocatedInvoiceEntry[];
  expires_at?: string;
  settled_at?: string;
  notes?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  version_number: number;
  client_transaction_uuid: string;
}

const AR_COLLECTIONS_CACHE_KEY = 'omniflow_dist_ar_collections_v2';
const GIRO_CACHE_KEY = 'omniflow_dist_giro_register_v2';
const QRIS_CACHE_KEY = 'omniflow_dist_qris_tx_v2';
const AR_SEEDED_KEY = 'omniflow_dist_ar_settlement_seeded_v2';

const LEGACY_AR_CACHE_KEYS = [
  'omniflow_dist_ar_collections_v1',
  'omniflow_dist_giro_register_v1',
  'omniflow_dist_qris_tx_v1',
  'omniflow_dist_ar_settlement_seeded_v1',
];

const purgeLegacyArCaches = (): void => {
  try {
    if (typeof window !== 'undefined') {
      LEGACY_AR_CACHE_KEYS.forEach((k) => localStorage.removeItem(k));
    }
  } catch {
    // ignore
  }
};

export const DIST_AR_SETTLEMENT_UPDATED_EVENT = 'omniflow_dist_ar_settlement_updated';

const makeUuid = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `uuid-ar-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

const emitUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DIST_AR_SETTLEMENT_UPDATED_EVENT));
  }
};

// ============================================================================
// EMVCo QRIS DYNAMIC PAYLOAD GENERATOR (LOCKED NOMINAL) + CRC16-CCITT
// ============================================================================
const tlv = (tag: string, value: string): string => {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
};

const crc16Ccitt = (input: string): string => {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
};

export const buildDynamicQrisPayload = (params: {
  merchantName?: string;
  merchantCity?: string;
  amount: number;
  referenceId: string;
}): string => {
  const merchantName = (params.merchantName || 'JACS DEPOHUB B2B').slice(0, 25).toUpperCase();
  const merchantCity = (params.merchantCity || 'MAKASSAR').slice(0, 15).toUpperCase();
  const lockedAmount = Math.max(0, Math.round(params.amount)).toString();
  const ref = params.referenceId.replace(/[^A-Za-z0-9-]/g, '').slice(0, 25);

  const merchantAccount =
    tlv('00', 'ID.CO.QRIS.WWW') +
    tlv('01', '936005030000088192') +
    tlv('02', 'ID10268819001') +
    tlv('03', 'UBE');

  const additionalData = tlv('05', ref);

  const rawWithoutCrc =
    tlv('00', '01') +
    tlv('01', '12') + // 12 = Dynamic QRIS (nominal locked)
    tlv('26', merchantAccount) +
    tlv('52', '5411') +
    tlv('53', '360') + // IDR
    tlv('54', lockedAmount) +
    tlv('58', 'ID') +
    tlv('59', merchantName) +
    tlv('60', merchantCity) +
    tlv('62', additionalData) +
    '6304';

  return rawWithoutCrc + crc16Ccitt(rawWithoutCrc);
};

export const renderQrDataUrl = async (payload: string): Promise<string> => {
  try {
    return await QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
  } catch {
    return '';
  }
};

// ============================================================================
// DATE PARSING & FIFO MULTI-INVOICE ALLOCATION
// ============================================================================
const INDONESIAN_MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  mei: 4,
  may: 4,
  jun: 5,
  jul: 6,
  agu: 7,
  aug: 7,
  sep: 8,
  okt: 9,
  oct: 9,
  nov: 10,
  des: 11,
  dec: 11,
};

export const parseIndoDueDateTs = (dateStr?: string): number => {
  if (!dateStr) return Number.MAX_SAFE_INTEGER;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])).getTime();
  }
  const parts = dateStr.trim().toLowerCase().split(/\s+/);
  if (parts.length >= 3) {
    const day = parseInt(parts[0], 10);
    const mon = INDONESIAN_MONTHS[parts[1].slice(0, 3)];
    const year = parseInt(parts[2], 10);
    if (!Number.isNaN(day) && mon !== undefined && !Number.isNaN(year)) {
      return new Date(year, mon, day).getTime();
    }
  }
  const parsed = Date.parse(dateStr);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
};

export const sortReceivablesFifo = (items: ReceivableItem[]): ReceivableItem[] => {
  return [...items].sort((a, b) => {
    const dueA = parseIndoDueDateTs(a.dueDate);
    const dueB = parseIndoDueDateTs(b.dueDate);
    if (dueA !== dueB) return dueA - dueB;
    const txA = parseIndoDueDateTs(a.transactionDate);
    const txB = parseIndoDueDateTs(b.transactionDate);
    if (txA !== txB) return txA - txB;
    return a.id.localeCompare(b.id);
  });
};

export const computeFifoAllocations = (
  openInvoices: ReceivableItem[],
  paymentBudget: number
): Record<string, number> => {
  const sorted = sortReceivablesFifo(openInvoices);
  let remaining = Math.max(0, Math.round(paymentBudget || 0));
  const allocationMap: Record<string, number> = {};

  for (const inv of sorted) {
    if (remaining <= 0) {
      allocationMap[inv.id] = 0;
      continue;
    }
    const alloc = Math.min(Math.max(0, inv.amount), remaining);
    allocationMap[inv.id] = alloc;
    remaining -= alloc;
  }
  return allocationMap;
};

// ============================================================================
// INITIAL SEED RECORDS (CLEAN EMPTY STATE)
// ============================================================================
export const INITIAL_DIST_GIRO_REGISTER: DistGiroRecord[] = [];
export const INITIAL_DIST_QRIS_TRANSACTIONS: DistQrisTransactionRecord[] = [];
export const INITIAL_DIST_AR_COLLECTIONS: DistArCollectionRecord[] = [];

// ============================================================================
// SYNC CACHE + INDEXEDDB LOADERS
// ============================================================================
const readJsonCache = <T,>(key: string): T[] => {
  purgeLegacyArCaches();
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
};

const writeJsonCache = <T,>(key: string, data: T[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
};

const isSeedRecord = (item: { id?: string; client_transaction_uuid?: string }): boolean =>
  Boolean(item.client_transaction_uuid?.startsWith('seed-')) ||
  ['GIRO-2026-0000', 'GIRO-2026-0001', 'GIRO-2026-0002', 'QRIS-2026-0001', 'AR-COL-2026-0001', 'AR-COL-2026-0003'].includes(
    item.id || ''
  );

export const getCachedArCollectionsSync = () =>
  readJsonCache<DistArCollectionRecord>(AR_COLLECTIONS_CACHE_KEY).filter((x) => !isSeedRecord(x));

export const getCachedGiroRegisterSync = () =>
  readJsonCache<DistGiroRecord>(GIRO_CACHE_KEY).filter((x) => !isSeedRecord(x));

export const getCachedQrisTransactionsSync = () =>
  readJsonCache<DistQrisTransactionRecord>(QRIS_CACHE_KEY).filter((x) => !isSeedRecord(x));

export const clearArSettlementStores = (): void => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(AR_COLLECTIONS_CACHE_KEY);
      localStorage.removeItem(GIRO_CACHE_KEY);
      localStorage.removeItem(QRIS_CACHE_KEY);
      localStorage.removeItem(AR_SEEDED_KEY);
      LEGACY_AR_CACHE_KEYS.forEach((k) => localStorage.removeItem(k));
    }
  } catch {}
  emitUpdated();
};

export const seedArSettlementSimulation = async (): Promise<void> => {
  writeJsonCache(GIRO_CACHE_KEY, []);
  writeJsonCache(QRIS_CACHE_KEY, []);
  writeJsonCache(AR_COLLECTIONS_CACHE_KEY, []);
  emitUpdated();
};

export const loadAllArSettlementStores = async (): Promise<{
  collections: DistArCollectionRecord[];
  giros: DistGiroRecord[];
  qrisList: DistQrisTransactionRecord[];
}> => {
  purgeLegacyArCaches();
  try {
    const [cols, giros, qrisList] = await Promise.all([
      distIndexedDB.getAllRecords('dist_ar_collections') as Promise<DistArCollectionRecord[]>,
      distIndexedDB.getAllRecords('dist_giro_register') as Promise<DistGiroRecord[]>,
      distIndexedDB.getAllRecords('dist_qris_transactions') as Promise<DistQrisTransactionRecord[]>,
    ]);

    for (const old of cols.filter(isSeedRecord)) {
      if (old.id) await distIndexedDB.deleteRecord('dist_ar_collections', old.id);
    }
    for (const old of giros.filter(isSeedRecord)) {
      if (old.id) await distIndexedDB.deleteRecord('dist_giro_register', old.id);
    }
    for (const old of qrisList.filter(isSeedRecord)) {
      if (old.id) await distIndexedDB.deleteRecord('dist_qris_transactions', old.id);
    }

    const sortedCols = cols
      .filter((x) => !isSeedRecord(x))
      .slice()
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    const sortedGiros = giros
      .filter((x) => !isSeedRecord(x))
      .slice()
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    const sortedQris = qrisList
      .filter((x) => !isSeedRecord(x))
      .slice()
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    writeJsonCache(AR_COLLECTIONS_CACHE_KEY, sortedCols);
    writeJsonCache(GIRO_CACHE_KEY, sortedGiros);
    writeJsonCache(QRIS_CACHE_KEY, sortedQris);

    return { collections: sortedCols, giros: sortedGiros, qrisList: sortedQris };
  } catch {
    return {
      collections: getCachedArCollectionsSync(),
      giros: getCachedGiroRegisterSync(),
      qrisList: getCachedQrisTransactionsSync(),
    };
  }
};

// ============================================================================
// MUTATION COMMANDS
// ============================================================================
export const submitMultiInvoiceArSettlement = async (params: {
  outletId?: string;
  customerName: string;
  allocationMode: ArAllocationMode;
  paymentMethod: ArPaymentMethod;
  allocations: AllocatedInvoiceEntry[];
  bankName?: string;
  transferRef?: string;
  giroNumber?: string;
  giroDueDate?: string;
  giroProofUrl?: string;
  qrisMode?: QrisMode;
  qrisRrn?: string;
  qrisProofUrl?: string;
  qrisPayload?: string;
  qrisSettleImmediately?: boolean;
  notes?: string;
  actor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  collection?: DistArCollectionRecord;
  giro?: DistGiroRecord;
  qrisTx?: DistQrisTransactionRecord;
}> => {
  const {
    outletId,
    customerName,
    allocationMode,
    paymentMethod,
    allocations,
    bankName,
    transferRef,
    giroNumber,
    giroDueDate,
    giroProofUrl,
    qrisMode = 'DYNAMIC',
    qrisRrn,
    qrisProofUrl,
    qrisPayload,
    qrisSettleImmediately = false,
    notes,
    actor = 'AR & Penagihan',
  } = params;

  const validAllocations = allocations.filter((a) => a.amountApplied > 0);
  if (validAllocations.length === 0) {
    return { ok: false, error: 'Pilih minimal 1 faktur dengan nominal pembayaran > Rp 0.' };
  }

  const totalAmount = validAllocations.reduce((s, a) => s + Math.round(a.amountApplied), 0);
  if (totalAmount <= 0) {
    return { ok: false, error: 'Total pelunasan harus lebih besar dari Rp 0.' };
  }

  if (paymentMethod === 'BILYET_GIRO') {
    if (!giroNumber?.trim()) {
      return { ok: false, error: 'Nomor Bilyet Giro wajib diisi.' };
    }
    if (!bankName?.trim()) {
      return { ok: false, error: 'Nama Bank penerbit Bilyet Giro wajib diisi.' };
    }
    if (!giroDueDate?.trim()) {
      return { ok: false, error: 'Tanggal Jatuh Tempo Kliring Giro wajib diisi.' };
    }
  }

  if (paymentMethod === 'QRIS' && qrisMode === 'STATIC') {
    if (!qrisRrn?.trim()) {
      return { ok: false, error: 'RRN (Retrieval Reference Number) wajib diisi untuk QRIS Statis.' };
    }
    if (!qrisProofUrl?.trim()) {
      return { ok: false, error: 'Unggah foto/bukti struk QRIS Statis wajib dilampirkan.' };
    }
  }

  const { collections, giros, qrisList } = await loadAllArSettlementStores();
  const nowIso = new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);
  const colNumber = `AR-COL-2026-${String(collections.length + 1).padStart(4, '0')}`;

  let status: DistArCollectionRecord['status'] = 'SETTLED';
  let referenceId = transferRef?.trim() || `CASH-${Date.now().toString().slice(-6)}`;
  let createdGiro: DistGiroRecord | undefined;
  let createdQris: DistQrisTransactionRecord | undefined;

  if (paymentMethod === 'BILYET_GIRO') {
    status = 'PENDING_CLEARANCE';
    const giroId = `GIRO-2026-${String(giros.length + 1).padStart(4, '0')}`;
    referenceId = giroNumber!.trim().toUpperCase();

    createdGiro = {
      id: giroId,
      giro_number: giroNumber!.trim().toUpperCase(),
      bank_name: bankName!.trim(),
      outlet_id: outletId,
      customer_name: customerName,
      received_date: todayDate,
      due_date: giroDueDate!,
      amount: totalAmount,
      status: 'PENDING_CLEARANCE',
      linked_collection_id: colNumber,
      allocated_invoices: validAllocations,
      proof_image_url: giroProofUrl,
      notes: notes || `Giro Mundur ${validAllocations.length} faktur (${allocationMode})`,
      created_by: actor,
      created_at: nowIso,
      updated_at: nowIso,
      version_number: 1,
      client_transaction_uuid: makeUuid(),
    };

    await distIndexedDB.saveRecord('dist_giro_register', createdGiro);
    writeJsonCache(GIRO_CACHE_KEY, [createdGiro, ...giros]);

    await applyArSettlementToOutletProfile({
      outletId,
      customerName,
      amount: totalAmount,
      action: 'HOLD_GIRO',
      referenceId: createdGiro.giro_number,
      actor,
    });
  } else if (paymentMethod === 'QRIS') {
    const qrisId = `QRIS-2026-${String(qrisList.length + 1).padStart(4, '0')}`;
    referenceId = qrisRrn?.trim() || qrisId;
    const isSettledNow = Boolean(qrisSettleImmediately);
    status = isSettledNow ? 'SETTLED' : 'PENDING_QRIS';

    const payloadToSave =
      qrisMode === 'DYNAMIC'
        ? qrisPayload ||
          buildDynamicQrisPayload({
            amount: totalAmount,
            referenceId: qrisId,
          })
        : `QRIS-STATIC|RRN:${qrisRrn?.trim() || '-'}|AMT:${totalAmount}`;

    createdQris = {
      id: qrisId,
      qris_tx_number: qrisId,
      qris_mode: qrisMode,
      outlet_id: outletId,
      customer_name: customerName,
      amount: totalAmount,
      locked_nominal: qrisMode === 'DYNAMIC',
      qr_payload: payloadToSave,
      rrn: qrisRrn?.trim() || (isSettledNow ? `RRN-${Date.now().toString().slice(-8)}` : undefined),
      proof_image_url: qrisProofUrl,
      status: isSettledNow ? 'SETTLED' : 'PENDING_QRIS',
      linked_collection_id: colNumber,
      allocated_invoices: validAllocations,
      expires_at:
        qrisMode === 'DYNAMIC' && !isSettledNow
          ? new Date(Date.now() + 15 * 60 * 1000).toISOString()
          : undefined,
      settled_at: isSettledNow ? nowIso : undefined,
      notes: notes || `QRIS ${qrisMode} untuk ${validAllocations.length} faktur (${allocationMode})`,
      created_by: actor,
      created_at: nowIso,
      updated_at: nowIso,
      version_number: 1,
      client_transaction_uuid: makeUuid(),
    };

    await distIndexedDB.saveRecord('dist_qris_transactions', createdQris);
    writeJsonCache(QRIS_CACHE_KEY, [createdQris, ...qrisList]);

    await applyArSettlementToOutletProfile({
      outletId,
      customerName,
      amount: totalAmount,
      action: isSettledNow ? 'IMMEDIATE_SETTLE' : 'HOLD_QRIS',
      referenceId: createdQris.qris_tx_number,
      actor,
    });
  } else {
    // TUNAI or TRANSFER_BANK -> immediate settlement
    await applyArSettlementToOutletProfile({
      outletId,
      customerName,
      amount: totalAmount,
      action: 'IMMEDIATE_SETTLE',
      referenceId: colNumber,
      actor,
    });
  }

  const newCollection: DistArCollectionRecord = {
    id: colNumber,
    collection_number: colNumber,
    outlet_id: outletId,
    customer_name: customerName,
    allocation_mode: allocationMode,
    payment_method: paymentMethod,
    total_amount: totalAmount,
    status,
    reference_id: referenceId,
    bank_name: bankName?.trim(),
    notes,
    allocated_invoices: validAllocations,
    created_by: actor,
    created_at: nowIso,
    updated_at: nowIso,
    version_number: 1,
    client_transaction_uuid: makeUuid(),
  };

  await distIndexedDB.saveRecord('dist_ar_collections', newCollection);
  writeJsonCache(AR_COLLECTIONS_CACHE_KEY, [newCollection, ...collections]);

  await logDistAuditToStore(
    actor,
    `AR_COLLECTION_${paymentMethod}_${status}`,
    `Pelunasan multi-faktur ${colNumber} (${customerName}, metode ${paymentMethod}, mode ${allocationMode}): ${validAllocations.map((a) => `${a.receivableId}: Rp ${a.amountApplied.toLocaleString('id-ID')}`).join(' | ')} (Total Rp ${totalAmount.toLocaleString('id-ID')}). Status: ${status}.`,
    newCollection.id
  );

  emitUpdated();
  return {
    ok: true,
    collection: newCollection,
    giro: createdGiro,
    qrisTx: createdQris,
  };
};

export const updateGiroClearanceStatus = async (params: {
  giroId: string;
  outcome: 'CLEARED' | 'BOUNCED';
  bouncedReason?: string;
  actor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  giro?: DistGiroRecord;
  creditHoldTriggered: boolean;
}> => {
  const { giroId, outcome, bouncedReason, actor = 'AR & Penagihan' } = params;
  const { collections, giros } = await loadAllArSettlementStores();
  const target = giros.find((g) => g.id === giroId || g.giro_number === giroId);
  if (!target) {
    return { ok: false, error: 'Data Bilyet Giro tidak ditemukan.', creditHoldTriggered: false };
  }
  if (target.status !== 'PENDING_CLEARANCE') {
    return {
      ok: false,
      error: `Giro ${target.giro_number} sudah berstatus ${target.status}.`,
      creditHoldTriggered: false,
    };
  }

  const nowIso = new Date().toISOString();
  const updatedGiro: DistGiroRecord = {
    ...target,
    status: outcome,
    bounced_reason:
      outcome === 'BOUNCED'
        ? bouncedReason?.trim() || 'Tolak Kliring Bank (Giro Kosong / Bounced)'
        : undefined,
    cleared_at: outcome === 'CLEARED' ? nowIso : undefined,
    bounced_at: outcome === 'BOUNCED' ? nowIso : undefined,
    version_number: (target.version_number || 1) + 1,
    client_transaction_uuid: makeUuid(),
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_giro_register', updatedGiro);
  writeJsonCache(
    GIRO_CACHE_KEY,
    giros.map((g) => (g.id === target.id ? updatedGiro : g))
  );

  // Sync linked collection status
  const linkedCol = collections.find((c) => c.id === target.linked_collection_id);
  if (linkedCol) {
    const updatedCol: DistArCollectionRecord = {
      ...linkedCol,
      status: outcome === 'CLEARED' ? 'SETTLED' : 'BOUNCED',
      version_number: (linkedCol.version_number || 1) + 1,
      client_transaction_uuid: makeUuid(),
      updated_at: nowIso,
    };
    await distIndexedDB.saveRecord('dist_ar_collections', updatedCol);
    writeJsonCache(
      AR_COLLECTIONS_CACHE_KEY,
      collections.map((c) => (c.id === linkedCol.id ? updatedCol : c))
    );
  }

  const outletRes = await applyArSettlementToOutletProfile({
    outletId: target.outlet_id,
    customerName: target.customer_name,
    amount: target.amount,
    action: outcome === 'CLEARED' ? 'CLEAR_GIRO' : 'BOUNCE_GIRO',
    referenceId: target.giro_number,
    actor,
    note: updatedGiro.bounced_reason,
  });

  emitUpdated();
  return {
    ok: true,
    giro: updatedGiro,
    creditHoldTriggered: outletRes.creditHoldTriggered,
  };
};

export const updateQrisSettlementStatus = async (params: {
  qrisId: string;
  outcome: 'SETTLED' | 'EXPIRED';
  rrn?: string;
  actor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  qrisTx?: DistQrisTransactionRecord;
}> => {
  const { qrisId, outcome, rrn, actor = 'AR & Penagihan' } = params;
  const { collections, qrisList } = await loadAllArSettlementStores();
  const target = qrisList.find((q) => q.id === qrisId || q.qris_tx_number === qrisId);
  if (!target) {
    return { ok: false, error: 'Transaksi QRIS tidak ditemukan.' };
  }
  if (target.status !== 'PENDING_QRIS') {
    return { ok: false, error: `Transaksi QRIS ${target.qris_tx_number} sudah berstatus ${target.status}.` };
  }

  const nowIso = new Date().toISOString();
  const updatedQris: DistQrisTransactionRecord = {
    ...target,
    status: outcome,
    rrn: rrn?.trim() || target.rrn || (outcome === 'SETTLED' ? `RRN-${Date.now().toString().slice(-8)}` : undefined),
    settled_at: outcome === 'SETTLED' ? nowIso : undefined,
    version_number: (target.version_number || 1) + 1,
    client_transaction_uuid: makeUuid(),
    updated_at: nowIso,
  };

  await distIndexedDB.saveRecord('dist_qris_transactions', updatedQris);
  writeJsonCache(
    QRIS_CACHE_KEY,
    qrisList.map((q) => (q.id === target.id ? updatedQris : q))
  );

  const linkedCol = collections.find((c) => c.id === target.linked_collection_id);
  if (linkedCol) {
    const updatedCol: DistArCollectionRecord = {
      ...linkedCol,
      status: outcome === 'SETTLED' ? 'SETTLED' : 'EXPIRED',
      version_number: (linkedCol.version_number || 1) + 1,
      client_transaction_uuid: makeUuid(),
      updated_at: nowIso,
    };
    await distIndexedDB.saveRecord('dist_ar_collections', updatedCol);
    writeJsonCache(
      AR_COLLECTIONS_CACHE_KEY,
      collections.map((c) => (c.id === linkedCol.id ? updatedCol : c))
    );
  }

  await applyArSettlementToOutletProfile({
    outletId: target.outlet_id,
    customerName: target.customer_name,
    amount: target.amount,
    action: outcome === 'SETTLED' ? 'SETTLE_QRIS' : 'CANCEL_QRIS',
    referenceId: target.qris_tx_number,
    actor,
  });

  emitUpdated();
  return { ok: true, qrisTx: updatedQris };
};

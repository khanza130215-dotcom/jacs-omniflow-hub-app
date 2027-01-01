import { FinanceApprovalStatus } from '../utils/accounting';

export interface TreasuryAccount {
  id: string;
  name: string;
  type: 'KAS_TUNAI' | 'BANK' | 'EWALLET';
  accountNumber: string;
  holderName: string;
  openingBalance: number;
}

export interface TreasuryMutation {
  id: string;
  date: string;
  accountId: string;
  targetAccountId?: string;
  type: 'MASUK' | 'KELUAR' | 'TRANSFER';
  category: string;
  reference: string;
  description: string;
  amount: number;
}

export type FleetExpenseCategory =
  | 'BEBAN_PAJAK_PERAWATAN_ARMADA'
  | 'BEBAN_BBM_DISTRIBUSI';

export type FleetExpenseDocType =
  | 'STNK'
  | 'PAJAK'
  | 'KIR'
  | 'ASURANSI'
  | 'SERVIS'
  | 'FIXED_COST'
  | 'BBM_DISTRIBUSI';

export type FleetFinanceStatus = 'BELUM_DIAJUKAN' | 'DRAFT_FINANCE' | 'LUNAS';

export interface FleetBillLinkMeta {
  sourceType: 'FIXED_COST' | 'DOC_EXPIRY' | 'VARIABLE_COST';
  sourceId: string;
  plateNumber: string;
  driverName?: string;
  docType: FleetExpenseDocType;
  docDueDate?: string; // YYYY-MM-DD
  expenseCategory: FleetExpenseCategory;
  coaCode: '6102' | '6106';
  coaLabel: 'Beban Pajak & Perawatan Armada' | 'Beban BBM & Distribusi';
  paidAccountId?: string;
  paidAccountName?: string;
  paidAt?: string;
  damagePhotoUrl?: string;
  receiptPhotoUrl?: string;
}

export const FLEET_EXPENSE_POS: Record<
  FleetExpenseCategory,
  { code: '6102' | '6106'; label: 'Beban Pajak & Perawatan Armada' | 'Beban BBM & Distribusi' }
> = {
  BEBAN_PAJAK_PERAWATAN_ARMADA: {
    code: '6106',
    label: 'Beban Pajak & Perawatan Armada',
  },
  BEBAN_BBM_DISTRIBUSI: {
    code: '6102',
    label: 'Beban BBM & Distribusi',
  },
};

export interface ManualApBill {
  id: string;
  billNumber: string;
  supplierName: string;
  description: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: 'BELUM_LUNAS' | 'SEBAGIAN' | 'LUNAS';
  isDraft?: boolean;
  coaCode?: string;
  evidencePhotoUrl?: string;
  receiptPhotoUrl?: string;
  fleetLink?: FleetBillLinkMeta;
  approvalStatus?: FinanceApprovalStatus;
  paymentRequestStatus?: FinanceApprovalStatus;
  requestedPayAmount?: number;
  requestedPayAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
}

export interface ClosedPeriodReconciliationSnapshot {
  cashBankMatched: boolean;
  cashBankBalance: number;
  arApMatched: boolean;
  arOutstanding: number;
  arCount: number;
  apOutstanding: number;
  apCount: number;
  journalBalanced: boolean;
  journalDiff: number;
  voucherCount: number;
  totalRevenue: number;
  netProfit: number;
}

export interface ClosedPeriodRecord {
  id: string;
  period: string; // YYYY-MM
  label: string;
  closedAt: string;
  closedBy: string;
  notes: string;
  snapshotRevenue: number;
  snapshotExpense: number;
  snapshotNetProfit: number;
  status: 'MENUNGGU_PERSETUJUAN' | 'TERKUNCI' | 'DIBUKA_KEMBALI' | 'DITOLAK';
  approvalStatus?: FinanceApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  managerNotes?: string;
  clauseAccepted?: boolean;
  reconciliationSnapshot?: ClosedPeriodReconciliationSnapshot;
}

export interface FinanceAuditLog {
  id: string;
  timestamp: string;
  action: string;
  module: string;
  detail: string;
  actor: string;
}

export const FINANCE_STORAGE_KEYS = {
  treasuryAccounts: 'omniflow_finance_treasury_accounts_v1',
  treasuryMutations: 'omniflow_finance_treasury_mutations_v1',
  apBills: 'omniflow_finance_ap_bills_v1',
  closedPeriods: 'omniflow_finance_closed_periods_v1',
  auditLogs: 'omniflow_finance_audit_logs_v1',
} as const;

export const FLEET_SYNC_STORAGE_KEYS = {
  fixedCosts: 'omniflow_fleet_fixed_costs_v1',
  variableCosts: 'omniflow_fleet_variable_costs_v1',
  updatedEvent: 'omniflow_fleet_costs_updated',
} as const;

export const FINANCE_STORE_UPDATED_EVENT = 'omniflow_finance_store_updated';

export function emitFinanceStoreUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(FINANCE_STORE_UPDATED_EVENT));
    }
  } catch {
    // ignore
  }
}

export function loadFinanceArray<T>(key: string): T[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFinanceArray<T>(key: string, data: T[], broadcast = false): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(data));
    if (broadcast) emitFinanceStoreUpdated();
  } catch {
    // ignore quota errors
  }
}

export function appendFinanceAuditLog(
  action: string,
  module: string,
  detail: string,
  actor = 'Finance / Maker'
): FinanceAuditLog {
  const entry: FinanceAuditLog = {
    id: `AUD-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    timestamp: new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    action,
    module,
    detail,
    actor,
  };
  const prev = loadFinanceArray<FinanceAuditLog>(FINANCE_STORAGE_KEYS.auditLogs);
  saveFinanceArray(FINANCE_STORAGE_KEYS.auditLogs, [entry, ...prev].slice(0, 200), true);
  return entry;
}

export function computeTreasuryTotalBalance(
  accounts: TreasuryAccount[],
  mutations: TreasuryMutation[]
): { balanceMap: Record<string, number>; totalCash: number; totalBank: number; totalBalance: number; totalInflow: number; totalOutflow: number } {
  const balanceMap: Record<string, number> = {};
  accounts.forEach((acc) => {
    balanceMap[acc.id] = Number(acc.openingBalance) || 0;
  });

  let totalInflow = 0;
  let totalOutflow = 0;

  mutations.forEach((m) => {
    const amt = Number(m.amount) || 0;
    if (m.type === 'MASUK') {
      totalInflow += amt;
      balanceMap[m.accountId] = (balanceMap[m.accountId] ?? 0) + amt;
    } else if (m.type === 'KELUAR') {
      totalOutflow += amt;
      balanceMap[m.accountId] = (balanceMap[m.accountId] ?? 0) - amt;
    } else if (m.type === 'TRANSFER') {
      balanceMap[m.accountId] = (balanceMap[m.accountId] ?? 0) - amt;
      if (m.targetAccountId) {
        balanceMap[m.targetAccountId] = (balanceMap[m.targetAccountId] ?? 0) + amt;
      }
    }
  });

  const totalCash = accounts
    .filter((a) => a.type === 'KAS_TUNAI')
    .reduce((sum, a) => sum + (balanceMap[a.id] ?? 0), 0);

  const totalBank = accounts
    .filter((a) => a.type === 'BANK' || a.type === 'EWALLET')
    .reduce((sum, a) => sum + (balanceMap[a.id] ?? 0), 0);

  return {
    balanceMap,
    totalCash,
    totalBank,
    totalBalance: totalCash + totalBank,
    totalInflow,
    totalOutflow,
  };
}

export function isApBillEffective(bill: ManualApBill): boolean {
  if (!bill.approvalStatus) return true;
  return bill.approvalStatus === 'DISETUJUI_MANAGER';
}

export function isClosedPeriodLocked(period: ClosedPeriodRecord): boolean {
  return (
    period.status === 'TERKUNCI' &&
    (!period.approvalStatus || period.approvalStatus === 'DISETUJUI_MANAGER')
  );
}

export function countPendingFinanceApprovals(params: {
  pettyCashList: Array<{ status?: string }>;
  journalEntries: Array<{ isAuto?: boolean; approvalStatus?: FinanceApprovalStatus }>;
  apBills: ManualApBill[];
  closedPeriods: ClosedPeriodRecord[];
}): {
  pettyCashPending: number;
  journalPending: number;
  apPending: number;
  periodPending: number;
  total: number;
} {
  const pettyCashPending = params.pettyCashList.filter(
    (p) => p.status === 'MENUNGGU_PERSETUJUAN'
  ).length;
  const journalPending = params.journalEntries.filter(
    (j) => !j.isAuto && j.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
  ).length;
  const apPending = params.apBills.filter(
    (b) =>
      b.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER' ||
      b.paymentRequestStatus === 'MENUNGGU_APPROVAL_MANAGER'
  ).length;
  const periodPending = params.closedPeriods.filter(
    (c) =>
      c.status === 'MENUNGGU_PERSETUJUAN' ||
      c.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
  ).length;
  return {
    pettyCashPending,
    journalPending,
    apPending,
    periodPending,
    total: pettyCashPending + journalPending + apPending + periodPending,
  };
}

function emitFleetCostsUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(FLEET_SYNC_STORAGE_KEYS.updatedEvent));
    }
  } catch {
    // ignore
  }
}

export function normalizeFleetPlateKey(raw: string): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Checks whether a vehicle plate is currently marked "Servis" (Bengkel)
 * inside the Fleet Fixed Costs store, ensuring instant cross-module locking
 * in Sales Order and Surat Jalan dropdowns.
 */
export function isFleetPlateInService(plateNumber?: string): boolean {
  const key = normalizeFleetPlateKey(plateNumber || '');
  if (!key) return false;
  const fixed = loadFinanceArray<{ plateNumber?: string; operationalStatus?: string }>(
    FLEET_SYNC_STORAGE_KEYS.fixedCosts
  );
  return fixed.some(
    (f) =>
      normalizeFleetPlateKey(f.plateNumber || '') === key &&
      f.operationalStatus === 'Servis'
  );
}

/**
 * Create (or return existing active draft) AP expense bill in Finance & Akuntansi
 * directly from Maintenance & Biaya Armada (Single Source of Truth, zero duplicate input).
 */
export function submitFleetExpenseDraftToFinance(params: {
  sourceType: 'FIXED_COST' | 'DOC_EXPIRY' | 'VARIABLE_COST';
  sourceId: string;
  plateNumber: string;
  driverName?: string;
  docType: FleetExpenseDocType;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  notes?: string;
  damagePhotoUrl?: string;
  receiptPhotoUrl?: string;
}): { bill: ManualApBill; alreadyExists: boolean } {
  const bills = loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills);
  const cleanPlate = (params.plateNumber || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const safeDueDate = params.dueDate || new Date().toISOString().slice(0, 10);
  const safeAmount = Math.max(0, Math.round(Number(params.amount) || 0));

  // Deduplicate active (unpaid) draft for the same source item & docType & dueDate
  const existing = bills.find((b) => {
    const fl = b.fleetLink;
    if (!fl || b.status === 'LUNAS') return false;
    if (fl.sourceType === 'VARIABLE_COST' && params.sourceType === 'VARIABLE_COST') {
      return fl.sourceId === params.sourceId;
    }
    return (
      fl.sourceId === params.sourceId &&
      fl.docType === params.docType &&
      (fl.docDueDate || b.dueDate) === safeDueDate
    );
  });

  if (existing) {
    return { bill: existing, alreadyExists: true };
  }

  const expenseCategory: FleetExpenseCategory =
    params.docType === 'BBM_DISTRIBUSI'
      ? 'BEBAN_BBM_DISTRIBUSI'
      : 'BEBAN_PAJAK_PERAWATAN_ARMADA';
  const posMeta = FLEET_EXPENSE_POS[expenseCategory];
  const plateCode = normalizeFleetPlateKey(cleanPlate).slice(0, 8) || 'UNIT';
  const dateCompact = safeDueDate.replace(/-/g, '').slice(0, 8);
  const suffix = String(Date.now()).slice(-4);

  const prefix = expenseCategory === 'BEBAN_BBM_DISTRIBUSI' ? 'BBM' : 'ARM';
  const billNumber =
    params.sourceType === 'VARIABLE_COST'
      ? `${prefix}-${plateCode}-${dateCompact}-${suffix}`
      : `${prefix}-${plateCode}-${params.docType}-${dateCompact}`;

  const docLabels: Record<FleetExpenseDocType, string> = {
    STNK: 'Perpanjangan STNK',
    PAJAK: 'Pajak Tahunan Kendaraan',
    KIR: 'Uji KIR Kendaraan',
    ASURANSI: 'Premi Asuransi Armada',
    SERVIS: 'Servis / Perbaikan Armada',
    FIXED_COST: 'Fixed Cost Bulanan Armada',
    BBM_DISTRIBUSI: 'Klaim BBM, Tol, Parkir & Uang Jalan',
  };

  const supplierName =
    params.sourceType === 'VARIABLE_COST'
      ? `${cleanPlate} · ${params.driverName || 'Kanvaser / Supir'}`
      : `${cleanPlate} · ${docLabels[params.docType]}`;

  const descParts = [
    `[${posMeta.label}]`,
    `Plat: ${cleanPlate}`,
    params.driverName && params.driverName !== '-' ? `Sales/Supir: ${params.driverName}` : '',
    `Jatuh Tempo: ${safeDueDate}`,
    params.notes ? params.notes.trim() : '',
  ].filter(Boolean);

  const newBill: ManualApBill = {
    id: `AP-FLT-${Date.now()}-${suffix}`,
    billNumber,
    supplierName,
    description: descParts.join(' • '),
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: safeDueDate,
    amount: safeAmount,
    paidAmount: 0,
    status: 'BELUM_LUNAS',
    isDraft: true,
    coaCode: posMeta.code,
    evidencePhotoUrl: params.damagePhotoUrl,
    receiptPhotoUrl: params.receiptPhotoUrl,
    approvalStatus: 'MENUNGGU_VERIFIKASI_FINANCE',
    fleetLink: {
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      plateNumber: cleanPlate,
      driverName: params.driverName,
      docType: params.docType,
      docDueDate: safeDueDate,
      expenseCategory,
      coaCode: posMeta.code,
      coaLabel: posMeta.label,
      damagePhotoUrl: params.damagePhotoUrl,
      receiptPhotoUrl: params.receiptPhotoUrl,
    },
  };

  saveFinanceArray(FINANCE_STORAGE_KEYS.apBills, [newBill, ...bills], true);
  appendFinanceAuditLog(
    'DRAFT_BEBAN_ARMADA',
    'Armada → Finance (Checker)',
    `Draft ${billNumber} (${posMeta.code} ${posMeta.label}) • Plat ${cleanPlate} • Jatuh Tempo ${safeDueDate} • Rp ${safeAmount.toLocaleString('id-ID')} — MENUNGGU VERIFIKASI FINANCE`,
    params.driverName && params.driverName !== '-' ? params.driverName : 'Operasional Armada'
  );

  return { bill: newBill, alreadyExists: false };
}

/**
 * Sync paid ("Lunas") status from Finance back to the source Fleet record
 * so Maintenance & Biaya Armada reflects "Lunas" immediately (and prompts next due-date update).
 */
export function syncFleetStatusFromPaidBill(bill: ManualApBill, paidAtIso?: string): void {
  const fl = bill.fleetLink;
  if (!fl || typeof window === 'undefined') return;

  const paidStamp = paidAtIso || new Date().toISOString();

  if (fl.sourceType === 'VARIABLE_COST') {
    const vars = loadFinanceArray<Record<string, any>>(FLEET_SYNC_STORAGE_KEYS.variableCosts);
    const updated = vars.map((v) =>
      v.id === fl.sourceId
        ? {
            ...v,
            financeStatus: 'LUNAS' as FleetFinanceStatus,
            financeBillId: bill.id,
            financeBillNumber: bill.billNumber,
            financePaidAt: paidStamp,
          }
        : v
    );
    try {
      window.localStorage.setItem(FLEET_SYNC_STORAGE_KEYS.variableCosts, JSON.stringify(updated));
      emitFleetCostsUpdated();
    } catch {
      // ignore
    }
    return;
  }

  const fixed = loadFinanceArray<Record<string, any>>(FLEET_SYNC_STORAGE_KEYS.fixedCosts);
  const updated = fixed.map((f) =>
    f.id === fl.sourceId
      ? {
          ...f,
          financeStatus: 'LUNAS' as FleetFinanceStatus,
          financeBillId: bill.id,
          financeBillNumber: bill.billNumber,
          financePaidAt: paidStamp,
          financeLastDocType: fl.docType,
          financeLastDueDate: fl.docDueDate || bill.dueDate,
          awaitingNextDueDate: true,
          updatedAt: paidStamp,
        }
      : f
  );
  try {
    window.localStorage.setItem(FLEET_SYNC_STORAGE_KEYS.fixedCosts, JSON.stringify(updated));
    emitFleetCostsUpdated();
  } catch {
    // ignore
  }
}

export function getEffectiveFleetBillStatus(
  sourceId: string,
  apBills: ManualApBill[],
  fallback?: FleetFinanceStatus
): {
  status: FleetFinanceStatus;
  approvalStatus?: FinanceApprovalStatus;
  stageLabel: string;
  bill?: ManualApBill;
} {
  const linked = apBills.filter((b) => b.fleetLink?.sourceId === sourceId);
  if (linked.length === 0) {
    return {
      status: fallback || 'BELUM_DIAJUKAN',
      stageLabel:
        fallback === 'LUNAS'
          ? 'Disetujui / Lunas'
          : fallback === 'DRAFT_FINANCE'
          ? 'Menunggu Verifikasi Finance'
          : 'Belum Diajukan',
    };
  }
  const activeDraft = linked.find((b) => b.status !== 'LUNAS');
  if (activeDraft) {
    if (activeDraft.approvalStatus === 'DITOLAK_MANAGER') {
      return {
        status: 'BELUM_DIAJUKAN',
        approvalStatus: 'DITOLAK_MANAGER',
        stageLabel: 'Ditolak Manager',
        bill: activeDraft,
      };
    }
    const isAtManager =
      activeDraft.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER' ||
      activeDraft.paymentRequestStatus === 'MENUNGGU_APPROVAL_MANAGER';
    return {
      status: 'DRAFT_FINANCE',
      approvalStatus: isAtManager
        ? 'MENUNGGU_APPROVAL_MANAGER'
        : 'MENUNGGU_VERIFIKASI_FINANCE',
      stageLabel: isAtManager ? 'Menunggu Approval Manager' : 'Menunggu Verifikasi Finance',
      bill: activeDraft,
    };
  }
  const latestPaid = linked[0];
  return {
    status: 'LUNAS',
    approvalStatus: 'DISETUJUI_MANAGER',
    stageLabel: 'Disetujui / Lunas',
    bill: latestPaid,
  };
}


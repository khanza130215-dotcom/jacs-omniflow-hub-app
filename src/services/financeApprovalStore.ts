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
  approvalStatus?: FinanceApprovalStatus;
  paymentRequestStatus?: FinanceApprovalStatus;
  requestedPayAmount?: number;
  requestedPayAt?: string;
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

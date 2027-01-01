import React, { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  Landmark,
  BookOpen,
  ArrowLeftRight,
  FileBarChart2,
  ShieldCheck,
  Lock,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Search,
  Download,
  Printer,
  Save,
  RotateCcw,
  Wallet,
  TrendingUp,
  Scale,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
  X,
  Layers,
  Clock,
  Camera,
  Send,
  ZoomIn,
} from 'lucide-react';
import {
  exportCsv,
  createPdfReportPayload,
  PdfReportPayload,
  MONTH_NAMES_ID,
  formatMonthId,
  buildYearOptionsId,
} from '../utils/financeExport';
import { FinancePrintPreview } from './finance/FinancePrintPreview';
import { useOmniFlow } from '../context/OmniFlowContext';
import { ActiveMenu, PettyCashItem } from '../types';
import {
  CoaAccountClass,
  CoaAccountItem,
  JournalSourceModule,
  JournalEntryLine,
  JournalEntryItem,
  FinanceApprovalStatus,
  COA_CLASS_META,
  JOURNAL_SOURCE_LABELS,
  createJournalVoucher,
  resolveAccountName,
  mapPettyCashCategoryToExpenseAccount,
  isJournalEffective,
} from '../utils/accounting';
import {
  TreasuryAccount,
  TreasuryMutation,
  ManualApBill,
  ClosedPeriodRecord,
  ClosedPeriodReconciliationSnapshot,
  FinanceAuditLog,
  FINANCE_STORAGE_KEYS,
  FINANCE_STORE_UPDATED_EVENT,
  loadFinanceArray,
  saveFinanceArray,
  computeTreasuryTotalBalance,
  isApBillEffective,
  isClosedPeriodLocked,
  countPendingFinanceApprovals,
  syncFleetStatusFromPaidBill,
} from '../services/financeApprovalStore';
import { PettyCashPanel } from './executive/PettyCashPanel';
import { FinancialReportPanel, FinancialReportData } from './executive/FinancialReportPanel';
import {
  loadAllArSettlementStores,
  DIST_AR_SETTLEMENT_UPDATED_EVENT,
  DistArCollectionRecord,
  DistGiroRecord,
  DistQrisTransactionRecord,
} from '../services/arSettlementStore';

export interface FinanceAccountingViewProps {
  onLockSession: () => void;
  onShowToast?: (msg: string) => void;
  onNavigateTab?: (tab: ActiveMenu) => void;
}

type FinanceSubTab =
  | 'ringkasan'
  | 'treasury'
  | 'jurnal'
  | 'coa'
  | 'ap-ar'
  | 'laporan'
  | 'tutup-buku';

const STORAGE_KEYS = FINANCE_STORAGE_KEYS;

const COA_CLASSES: CoaAccountClass[] = [
  'ASET',
  'KEWAJIBAN',
  'EKUITAS',
  'PENDAPATAN',
  'HPP',
  'BEBAN_OPEX',
];

const JOURNAL_SOURCES: JournalSourceModule[] = [
  'MANUAL',
  'SALES_ORDER',
  'AR_PAYMENT',
  'PO_GRN',
  'PETTY_CASH',
  'FLEET_COST',
  'CREDIT_NOTE',
];

const loadStoredArray = loadFinanceArray;
const saveStoredArray = saveFinanceArray;

const FINANCE_EXPENSE_COA_OPTIONS = [
  { code: '6102', label: '6102 · Beban BBM & Distribusi' },
  { code: '6106', label: '6106 · Beban Pajak & Perawatan Armada' },
  { code: '6101', label: '6101 · Beban Operasional Lainnya' },
  { code: '6103', label: '6103 · Beban Gaji & Komisi Penjualan' },
  { code: '6104', label: '6104 · Beban Utilitas & Operasional Gudang' },
  { code: '6105', label: '6105 · Beban Pemasaran & Promosi' },
  { code: '2101', label: '2101 · Hutang Usaha / Supplier (AP)' },
  { code: '5101', label: '5101 · Harga Pokok Penjualan (HPP)' },
];

async function compressApEvidenceImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(String(reader.result));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

const renderMakerBadge = (status?: FinanceApprovalStatus) => {
  if (status === 'MENUNGGU_VERIFIKASI_FINANCE') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-sky-500/20 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800 border border-sky-500/40 whitespace-nowrap">
        <Clock className="w-2.5 h-2.5 shrink-0" />
        <span>MENUNGGU VERIFIKASI FINANCE</span>
      </span>
    );
  }
  if (status === 'MENUNGGU_APPROVAL_MANAGER') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 border border-amber-500/40 whitespace-nowrap">
        <Lock className="w-2.5 h-2.5 shrink-0" />
        <span>MENUNGGU APPROVAL MANAGER</span>
      </span>
    );
  }
  if (status === 'DITOLAK_MANAGER') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-rose-500/20 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800 border border-rose-500/40 whitespace-nowrap">
        <X className="w-2.5 h-2.5 shrink-0" />
        <span>DITOLAK MANAGER</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 border border-emerald-500/40 whitespace-nowrap">
      <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
      <span>DISETUJUI / LUNAS</span>
    </span>
  );
};

const formatRp = (val: number): string => {
  const safe = Number.isFinite(val) ? Math.round(val) : 0;
  const prefix = safe < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${Math.abs(safe).toLocaleString('id-ID')}`;
};

const todayIso = (): string => new Date().toISOString().slice(0, 10);
const currentMonthIso = (): string => new Date().toISOString().slice(0, 7);

const formatMonthLabel = (ym: string): string => {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIdx)) return ym;
  const d = new Date(year, monthIdx, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
};

const safeParseDateDaysAgo = (dateStr?: string): number => {
  if (!dateStr) return 0;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return 0;
  const diffMs = Date.now() - parsed;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
};

const SUB_TABS: Array<{
  id: FinanceSubTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'ringkasan', label: 'Ringkasan Keuangan', shortLabel: 'Ringkasan', icon: LayoutDashboard },
  { id: 'treasury', label: 'Kas & Bank (Treasury)', shortLabel: 'Kas & Bank', icon: Landmark },
  { id: 'jurnal', label: 'Jurnal Umum', shortLabel: 'Jurnal', icon: BookOpen },
  { id: 'coa', label: 'Bagan Akun (COA)', shortLabel: 'COA', icon: Layers },
  { id: 'ap-ar', label: 'Hutang (AP) & Piutang (AR)', shortLabel: 'AP & AR', icon: ArrowLeftRight },
  { id: 'laporan', label: 'Laporan Keuangan', shortLabel: 'Laporan', icon: FileBarChart2 },
  { id: 'tutup-buku', label: 'Tutup Buku & Audit', shortLabel: 'Tutup Buku', icon: ShieldCheck },
];

export const FinanceAccountingView: React.FC<FinanceAccountingViewProps> = ({
  onLockSession,
  onShowToast,
  onNavigateTab,
}) => {
  const { state, dispatch } = useOmniFlow();
  const {
    invoices = [],
    piutang = [],
    purchaseOrders = [],
    pettyCashList = [],
    pettyCashPlafon = 0,
    products = [],
    employees = [],
    coaAccounts = [],
    journalEntries = [],
  } = state;

  const [arCollections, setArCollections] = useState<DistArCollectionRecord[]>([]);
  const [giroRegister, setGiroRegister] = useState<DistGiroRecord[]>([]);
  const [qrisTxList, setQrisTxList] = useState<DistQrisTransactionRecord[]>([]);

  useEffect(() => {
    const syncArStores = async () => {
      try {
        const res = await loadAllArSettlementStores();
        setArCollections(res.collections);
        setGiroRegister(res.giros);
        setQrisTxList(res.qrisList);
      } catch {
        // ignore read errors
      }
    };
    void syncArStores();
    const handler = () => {
      void syncArStores();
    };
    window.addEventListener(DIST_AR_SETTLEMENT_UPDATED_EVENT, handler);
    return () => window.removeEventListener(DIST_AR_SETTLEMENT_UPDATED_EVENT, handler);
  }, []);

  const [activeTab, setActiveTab] = useState<FinanceSubTab>('ringkasan');

  // Persisted Finance local state (strictly empty [] on fresh load)
  const [treasuryAccounts, setTreasuryAccounts] = useState<TreasuryAccount[]>(() =>
    loadStoredArray<TreasuryAccount>(STORAGE_KEYS.treasuryAccounts)
  );
  const [treasuryMutations, setTreasuryMutations] = useState<TreasuryMutation[]>(() =>
    loadStoredArray<TreasuryMutation>(STORAGE_KEYS.treasuryMutations)
  );
  const [manualApBills, setManualApBills] = useState<ManualApBill[]>(() =>
    loadStoredArray<ManualApBill>(STORAGE_KEYS.apBills)
  );
  const [closedPeriods, setClosedPeriods] = useState<ClosedPeriodRecord[]>(() =>
    loadStoredArray<ClosedPeriodRecord>(STORAGE_KEYS.closedPeriods)
  );
  const [auditLogs, setAuditLogs] = useState<FinanceAuditLog[]>(() =>
    loadStoredArray<FinanceAuditLog>(STORAGE_KEYS.auditLogs)
  );

  useEffect(() => saveStoredArray(STORAGE_KEYS.treasuryAccounts, treasuryAccounts, true), [treasuryAccounts]);
  useEffect(() => saveStoredArray(STORAGE_KEYS.treasuryMutations, treasuryMutations, true), [treasuryMutations]);
  useEffect(() => saveStoredArray(STORAGE_KEYS.apBills, manualApBills, true), [manualApBills]);
  useEffect(() => saveStoredArray(STORAGE_KEYS.closedPeriods, closedPeriods, true), [closedPeriods]);
  useEffect(() => saveStoredArray(STORAGE_KEYS.auditLogs, auditLogs, false), [auditLogs]);

  // Listen to approvals & fleet draft submissions triggered from other modules (loop-safe)
  useEffect(() => {
    const syncIfChanged = <T,>(key: string, setter: React.Dispatch<React.SetStateAction<T[]>>) => {
      const incoming = loadStoredArray<T>(key);
      setter((prev) => (JSON.stringify(prev) === JSON.stringify(incoming) ? prev : incoming));
    };
    const syncFromStore = () => {
      syncIfChanged<ManualApBill>(STORAGE_KEYS.apBills, setManualApBills);
      syncIfChanged<ClosedPeriodRecord>(STORAGE_KEYS.closedPeriods, setClosedPeriods);
      syncIfChanged<FinanceAuditLog>(STORAGE_KEYS.auditLogs, setAuditLogs);
      syncIfChanged<TreasuryAccount>(STORAGE_KEYS.treasuryAccounts, setTreasuryAccounts);
      syncIfChanged<TreasuryMutation>(STORAGE_KEYS.treasuryMutations, setTreasuryMutations);
    };
    window.addEventListener(FINANCE_STORE_UPDATED_EVENT, syncFromStore);
    return () => window.removeEventListener(FINANCE_STORE_UPDATED_EVENT, syncFromStore);
  }, []);

  const notify = (msg: string) => {
    if (onShowToast) onShowToast(msg);
  };

  const appendAudit = (action: string, module: string, detail: string) => {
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
      actor: 'Finance / Maker',
    };
    setAuditLogs((prev) => [entry, ...prev].slice(0, 200));
  };

  // Sub-view UI states
  const [journalSearch, setJournalSearch] = useState('');
  const [journalSourceFilter, setJournalSourceFilter] = useState<'ALL' | JournalSourceModule>('ALL');
  const [journalSubView, setJournalSubView] = useState<'jurnal' | 'buku-besar'>('jurnal');
  const [journalDateFrom, setJournalDateFrom] = useState('');
  const [journalDateTo, setJournalDateTo] = useState('');
  const [selectedLedgerCode, setSelectedLedgerCode] = useState('');
  const [coaSearch, setCoaSearch] = useState('');
  const [coaCategoryFilter, setCoaCategoryFilter] = useState<'ALL' | CoaAccountClass>('ALL');

  const [apArFilter, setApArFilter] = useState<'ALL' | 'AR' | 'AP' | 'FLEET'>('ALL');
  const [reportPeriod, setReportPeriod] = useState<'month' | 'year' | 'all'>('all');
  const [treasuryViewMode, setTreasuryViewMode] = useState<'all' | 'petty' | 'bank'>('all');
  const [treasurySearch, setTreasurySearch] = useState('');
  const [treasuryTypeFilter, setTreasuryTypeFilter] = useState<'ALL' | 'MASUK' | 'KELUAR' | 'TRANSFER'>('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPeriodFilter, setAuditPeriodFilter] = useState<string>('');

  // Forms / Modal Toggles
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [accForm, setAccForm] = useState({
    name: '',
    type: 'BANK' as TreasuryAccount['type'],
    accountNumber: '',
    holderName: '',
    openingBalance: '',
  });

  const [isAddMutationOpen, setIsAddMutationOpen] = useState(false);
  const [mutForm, setMutForm] = useState({
    date: todayIso(),
    accountId: '',
    targetAccountId: '',
    type: 'MASUK' as TreasuryMutation['type'],
    category: 'Penerimaan Operasional',
    reference: '',
    description: '',
    amount: '',
  });

  const [isAddCoaOpen, setIsAddCoaOpen] = useState(false);
  const [coaForm, setCoaForm] = useState({
    code: '',
    name: '',
    category: 'ASET' as CoaAccountClass,
    description: '',
    openingBalance: '',
  });

  const [printReport, setPrintReport] = useState<PdfReportPayload | null>(null);
  const JOURNAL_DRAFT_STORAGE_KEY = 'omniflow_finance_journal_draft_v1';

  const defaultJournalForm = () => ({
    date: todayIso(),
    reference: '',
    description: '',
    lines: [
      { accountCode: '1101', accountName: 'Kas Tunai & Kas Kecil', debit: '', credit: '' },
      { accountCode: '4101', accountName: 'Pendapatan Penjualan B2B', debit: '', credit: '' },
    ],
  });

  const [isAddJournalOpen, setIsAddJournalOpen] = useState(false);
  const [journalDraftSavedAt, setJournalDraftSavedAt] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem(JOURNAL_DRAFT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { savedAt?: string };
      return parsed?.savedAt || null;
    } catch {
      return null;
    }
  });
  const [journalForm, setJournalForm] = useState<{
    date: string;
    reference: string;
    description: string;
    lines: Array<{ accountCode: string; accountName: string; debit: string; credit: string }>;
  }>(() => {
    try {
      const raw = localStorage.getItem(JOURNAL_DRAFT_STORAGE_KEY);
      if (!raw) return defaultJournalForm();
      const parsed = JSON.parse(raw) as {
        form?: {
          date?: string;
          reference?: string;
          description?: string;
          lines?: Array<{ accountCode: string; accountName: string; debit: string; credit: string }>;
        };
      };
      if (parsed?.form && Array.isArray(parsed.form.lines) && parsed.form.lines.length >= 2) {
        return {
          date: parsed.form.date || todayIso(),
          reference: parsed.form.reference || '',
          description: parsed.form.description || '',
          lines: parsed.form.lines,
        };
      }
      return defaultJournalForm();
    } catch {
      return defaultJournalForm();
    }
  });

  const [isAddApOpen, setIsAddApOpen] = useState(false);
  const [apForm, setApForm] = useState({
    billNumber: '',
    supplierName: '',
    description: '',
    issueDate: todayIso(),
    dueDate: todayIso(),
    amount: '',
    coaCode: '2101',
    evidencePhotoUrl: '',
  });
  const [isCompressingApEvidence, setIsCompressingApEvidence] = useState(false);
  const [verifyBill, setVerifyBill] = useState<ManualApBill | null>(null);
  const [verifyCoaCode, setVerifyCoaCode] = useState<string>('6106');
  const [verifyNotes, setVerifyNotes] = useState<string>('');
  const [financeLightbox, setFinanceLightbox] = useState<{ url: string; title: string } | null>(null);
  const [hrdAdjPending, setHrdAdjPending] = useState<Array<{
    id: string;
    employeeName: string;
    role: string;
    currentSalary: number;
    proposedSalary: number;
    differenceAmount: number;
    effectiveDate: string;
    reason: string;
    status: FinanceApprovalStatus;
  }>>(() => loadStoredArray('omniflow_hrd_salary_adjustments_v1'));
  const [hrdPayrollPending, setHrdPayrollPending] = useState<Array<{
    id: string;
    period: string;
    employeeName: string;
    role: string;
    takeHomePay: number;
    status: string;
  }>>(() => loadStoredArray('omniflow_hrd_payrolls_v1'));
  const [settleFleetBill, setSettleFleetBill] = useState<ManualApBill | null>(null);
  const [settleAccountId, setSettleAccountId] = useState<string>('');
  const [settleDate, setSettleDate] = useState<string>(todayIso());

  useEffect(() => {
    const syncHrd = () => {
      setHrdAdjPending(loadStoredArray('omniflow_hrd_salary_adjustments_v1'));
      setHrdPayrollPending(loadStoredArray('omniflow_hrd_payrolls_v1'));
    };
    window.addEventListener(FINANCE_STORE_UPDATED_EVENT, syncHrd);
    window.addEventListener('storage', syncHrd);
    return () => {
      window.removeEventListener(FINANCE_STORE_UPDATED_EVENT, syncHrd);
      window.removeEventListener('storage', syncHrd);
    };
  }, []);

  const [closePeriodForm, setClosePeriodForm] = useState({
    period: currentMonthIso(),
    notes: '',
  });
  const [closePeriodModalState, setClosePeriodModalState] = useState<{
    mode: 'create' | 'resubmit';
    periodId?: string;
    period: string;
    label: string;
    reason: string;
    error: string;
  } | null>(null);

  // ---------------------------------------------------------------------------
  // LIVE AGGREGATED CALCULATIONS (strictly 0 when empty)
  // ---------------------------------------------------------------------------
  const treasuryBalances = useMemo(
    () => computeTreasuryTotalBalance(treasuryAccounts, treasuryMutations),
    [treasuryAccounts, treasuryMutations]
  );

  const pendingCounts = useMemo(
    () =>
      countPendingFinanceApprovals({
        pettyCashList,
        journalEntries,
        apBills: manualApBills,
        closedPeriods,
      }),
    [pettyCashList, journalEntries, manualApBills, closedPeriods]
  );

  // Period filter helper for financial report
  const matchesReportPeriod = (dateStr?: string): boolean => {
    if (reportPeriod === 'all' || !dateStr) return true;
    const now = new Date();
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return true;
    if (reportPeriod === 'year') return d.getFullYear() === now.getFullYear();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  };

  // Real revenue & COGS from invoices (0 when empty)
  const coreMetrics = useMemo(() => {
    const activeInvoices = invoices.filter((inv) => {
      const dateStr = inv.timestamp ? new Date(inv.timestamp).toISOString().slice(0, 10) : todayIso();
      return matchesReportPeriod(dateStr);
    });
    const totalSalesRevenue = activeInvoices.reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0);

    // Estimate HPP from matched SKU costPrice (0 if no SKU / no sales)
    const skuCostMap = new Map<string, number>();
    products.forEach((p) => {
      const c = Number((p as { costPrice?: number }).costPrice ?? (p as { hpp?: number }).hpp ?? 0);
      skuCostMap.set(p.id.toLowerCase(), c);
      if (p.sku) skuCostMap.set(p.sku.toLowerCase(), c);
      if (p.name) skuCostMap.set(p.name.toLowerCase(), c);
    });

    let totalHpp = 0;
    activeInvoices.forEach((inv) => {
      const items = inv.cartItems || [];
      items.forEach((it) => {
        const qty = Number(it.qty ?? 0);
        const unitCost =
          skuCostMap.get((it.productId || '').toLowerCase()) ||
          skuCostMap.get((it.name || '').toLowerCase()) ||
          0;
        totalHpp += qty * unitCost;
      });
    });

    // Petty cash operating expense (approved)
    const approvedPettyCash = pettyCashList
      .filter((pc) => pc.status === 'DISETUJUI' && matchesReportPeriod(pc.date))
      .reduce((sum, pc) => sum + (Number(pc.amount) || 0), 0);

    // Payroll / commission expense from employees (only if paid/configured)
    const salaryExpense = employees.reduce((sum, emp) => {
      const base = Number((emp as { baseSalary?: number }).baseSalary ?? 0);
      const comm = Number((emp as { totalCommission?: number }).totalCommission ?? 0);
      return sum + (reportPeriod === 'all' ? base + comm : base + comm);
    }, 0);

    // Manual journal adjustments (ONLY approved by Manager) for pendapatan (4xxx) / HPP (5xxx) / beban OPEX (6xxx)
    let journalRevenueAdj = 0;
    let journalExpenseAdj = 0;
    journalEntries
      .filter((j) => j.source === 'MANUAL' && isJournalEffective(j))
      .forEach((j) => {
        if (!matchesReportPeriod(j.date)) return;
        j.lines.forEach((l) => {
          const cleanCode = l.accountCode.trim();
          if (cleanCode.startsWith('4')) {
            journalRevenueAdj += (Number(l.credit) || 0) - (Number(l.debit) || 0);
          } else if (cleanCode.startsWith('5') || cleanCode.startsWith('6')) {
            journalExpenseAdj += (Number(l.debit) || 0) - (Number(l.credit) || 0);
          }
        });
      });

    const totalRevenue = totalSalesRevenue + journalRevenueAdj;
    const totalOpex = approvedPettyCash + salaryExpense + journalExpenseAdj;
    const grossProfit = totalRevenue - totalHpp;
    const netProfit = grossProfit - totalOpex;
    const grossMarginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
    const netMarginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    // AR (Piutang) from OmniFlowContext
    const activeArList = piutang.filter((r) => r.status !== 'LUNAS' && (Number(r.amount) || 0) > 0);
    const totalArOutstanding = activeArList.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const totalArSettled = piutang
      .filter((r) => r.status === 'LUNAS')
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const totalArAll = totalArOutstanding + totalArSettled;
    const collectibilityPct = totalArAll > 0 ? (totalArSettled / totalArAll) * 100 : 0;
    const overdueAr = activeArList
      .filter((r) => safeParseDateDaysAgo(r.dueDate) > 0 || safeParseDateDaysAgo(r.transactionDate) > 14)
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    // AP (Hutang) from real Purchase Orders + manual AP bills
    const poPayables = purchaseOrders
      .filter((po) => po.status !== 'DITOLAK' && po.status !== 'SELESAI_DITERIMA' && po.status !== 'LUNAS')
      .map((po) => {
        const amt = Number(po.totalAmount ?? (po as { totalCost?: number }).totalCost ?? 0);
        return {
          id: `PO-${po.id}`,
          source: 'PO' as const,
          billNumber: po.poNumber || po.id,
          supplierName: po.supplier || 'Supplier / Prinsipal',
          description: `Pengadaan PO (${po.status})`,
          issueDate: po.date || todayIso(),
          dueDate: po.date || todayIso(),
          amount: amt,
          paidAmount: 0,
          remaining: amt,
          status: 'BELUM_LUNAS' as const,
        };
      });

    const manualPayables = manualApBills.map((b) => {
      const rem = Math.max(0, (Number(b.amount) || 0) - (Number(b.paidAmount) || 0));
      return {
        id: b.id,
        source: 'MANUAL' as const,
        billNumber: b.billNumber,
        supplierName: b.supplierName,
        description: b.description,
        issueDate: b.issueDate,
        dueDate: b.dueDate,
        amount: Number(b.amount) || 0,
        paidAmount: Number(b.paidAmount) || 0,
        remaining: rem,
        status: rem <= 0 ? ('LUNAS' as const) : b.paidAmount > 0 ? ('SEBAGIAN' as const) : ('BELUM_LUNAS' as const),
        isDraft: b.isDraft,
        fleetLink: b.fleetLink,
        coaCode: b.coaCode || b.fleetLink?.coaCode,
        evidencePhotoUrl: b.evidencePhotoUrl || b.fleetLink?.damagePhotoUrl,
        receiptPhotoUrl: b.receiptPhotoUrl || b.fleetLink?.receiptPhotoUrl,
        verifiedBy: b.verifiedBy,
        verifiedAt: b.verifiedAt,
        approvalStatus: b.approvalStatus,
        paymentRequestStatus: b.paymentRequestStatus,
        isEffective: isApBillEffective(b),
      };
    });

    const fleetExpenseSummary = {
      taxMaintDraft: manualApBills
        .filter((b) => b.fleetLink?.expenseCategory === 'BEBAN_PAJAK_PERAWATAN_ARMADA' && b.status !== 'LUNAS')
        .reduce((s, b) => s + Math.max(0, (Number(b.amount) || 0) - (Number(b.paidAmount) || 0)), 0),
      taxMaintDraftCount: manualApBills.filter(
        (b) => b.fleetLink?.expenseCategory === 'BEBAN_PAJAK_PERAWATAN_ARMADA' && b.status !== 'LUNAS'
      ).length,
      taxMaintPaid: manualApBills
        .filter((b) => b.fleetLink?.expenseCategory === 'BEBAN_PAJAK_PERAWATAN_ARMADA' && b.status === 'LUNAS')
        .reduce((s, b) => s + (Number(b.paidAmount) || Number(b.amount) || 0), 0),
      fuelDistDraft: manualApBills
        .filter((b) => b.fleetLink?.expenseCategory === 'BEBAN_BBM_DISTRIBUSI' && b.status !== 'LUNAS')
        .reduce((s, b) => s + Math.max(0, (Number(b.amount) || 0) - (Number(b.paidAmount) || 0)), 0),
      fuelDistDraftCount: manualApBills.filter(
        (b) => b.fleetLink?.expenseCategory === 'BEBAN_BBM_DISTRIBUSI' && b.status !== 'LUNAS'
      ).length,
      fuelDistPaid: manualApBills
        .filter((b) => b.fleetLink?.expenseCategory === 'BEBAN_BBM_DISTRIBUSI' && b.status === 'LUNAS')
        .reduce((s, b) => s + (Number(b.paidAmount) || Number(b.amount) || 0), 0),
    };

    const allPayables = [...manualPayables, ...poPayables];
    const totalApOutstanding =
      poPayables.reduce((sum, b) => sum + b.remaining, 0) +
      manualPayables.filter((b) => b.isEffective).reduce((sum, b) => sum + b.remaining, 0);

    // Aging Buckets for AR
    const agingBuckets = {
      d0_14: { count: 0, amount: 0 },
      d15_30: { count: 0, amount: 0 },
      d31_60: { count: 0, amount: 0 },
      d60_plus: { count: 0, amount: 0 },
    };
    activeArList.forEach((r) => {
      const days = safeParseDateDaysAgo(r.transactionDate || r.dueDate);
      const amt = Number(r.amount) || 0;
      if (days <= 14) {
        agingBuckets.d0_14.count += 1;
        agingBuckets.d0_14.amount += amt;
      } else if (days <= 30) {
        agingBuckets.d15_30.count += 1;
        agingBuckets.d15_30.amount += amt;
      } else if (days <= 60) {
        agingBuckets.d31_60.count += 1;
        agingBuckets.d31_60.amount += amt;
      } else {
        agingBuckets.d60_plus.count += 1;
        agingBuckets.d60_plus.amount += amt;
      }
    });

    // Inventory asset value from products
    const inventoryValue = products.reduce((sum, p) => {
      const stock = Number(p.stock ?? 0);
      const cost = Number((p as { costPrice?: number }).costPrice ?? (p as { hpp?: number }).hpp ?? 0);
      return sum + Math.max(0, stock) * Math.max(0, cost);
    }, 0);

    // Cashflow summary
    const cashSalesInflow = activeInvoices
      .filter((inv) => !/tempo|hutang/i.test(inv.paymentMethod || ''))
      .reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0);
    const totalCashInflowCombined = treasuryBalances.totalInflow + cashSalesInflow;
    const totalCashOutflowCombined =
      treasuryBalances.totalOutflow +
      approvedPettyCash +
      manualApBills.reduce((s, b) => s + (Number(b.paidAmount) || 0), 0);
    const netCashflow = totalCashInflowCombined - totalCashOutflowCombined;

    // Balance Sheet snapshot
    const totalAssets = treasuryBalances.totalBalance + totalArOutstanding + inventoryValue;
    const totalLiabilities = totalApOutstanding;
    const totalEquity = totalAssets - totalLiabilities;

    return {
      totalSalesRevenue,
      totalRevenue,
      totalHpp,
      grossProfit,
      grossMarginPct,
      approvedPettyCash,
      salaryExpense,
      journalRevenueAdj,
      journalExpenseAdj,
      totalOpex,
      netProfit,
      netMarginPct,
      activeArList,
      totalArOutstanding,
      totalArSettled,
      collectibilityPct,
      overdueAr,
      allPayables,
      fleetExpenseSummary,
      totalApOutstanding,
      agingBuckets,
      inventoryValue,
      cashSalesInflow,
      totalCashInflowCombined,
      totalCashOutflowCombined,
      netCashflow,
      totalAssets,
      totalLiabilities,
      totalEquity,
    };
  }, [
    invoices,
    piutang,
    purchaseOrders,
    pettyCashList,
    products,
    employees,
    journalEntries,
    manualApBills,
    treasuryBalances,
    reportPeriod,
  ]);

  // Combined Double-Entry Journals (OmniFlowContext auto + manual ledger, plus idempotent fallback for legacy invoices/pettyCash)
  const allJournals = useMemo(() => {
    const existingIds = new Set(journalEntries.map((j) => j.id));
    const legacyAutoVouchers: JournalEntryItem[] = [];

    invoices.forEach((inv) => {
      const total = Number(inv.totalAmount) || 0;
      if (total <= 0) return;
      if (existingIds.has(`AUTO-SALE-${inv.id}`) || existingIds.has(`AUTO-INV-${inv.id}`)) return;
      const pm = (inv.paymentMethod || '').toLowerCase();
      const isTempo = /tempo|hutang/.test(pm);
      const isQris = /qris/.test(pm);
      const isBank = /transfer|bank|giro|edc/.test(pm);
      const debitCode = isTempo ? '1201' : isQris ? '1103' : isBank ? '1102' : '1101';
      const invDate = inv.timestamp ? new Date(inv.timestamp).toISOString().slice(0, 10) : todayIso();
      const v = createJournalVoucher({
        id: `AUTO-SALE-${inv.id}`,
        voucherNumber: `JV-INV-${inv.id}`,
        date: invDate,
        source: 'SALES_ORDER',
        reference: inv.id,
        description: `Penjualan ${isTempo ? 'Tempo' : isQris ? 'QRIS' : isBank ? 'Transfer/Bank' : 'Tunai'} - ${inv.customerName || 'Pelanggan'}`,
        isAuto: true,
        lines: [
          {
            accountCode: debitCode,
            accountName: resolveAccountName(debitCode, coaAccounts),
            debit: total,
            credit: 0,
          },
          {
            accountCode: '4101',
            accountName: resolveAccountName('4101', coaAccounts),
            debit: 0,
            credit: total,
          },
        ],
      });
      if (v) legacyAutoVouchers.push(v);
    });

    pettyCashList
      .filter((pc) => pc.status === 'DISETUJUI' && (Number(pc.amount) || 0) > 0)
      .forEach((pc) => {
        if (existingIds.has(`AUTO-PC-${pc.id}`)) return;
        const amt = Number(pc.amount) || 0;
        const expCode = pc.coaCode || mapPettyCashCategoryToExpenseAccount(pc.category || '');
        const v = createJournalVoucher({
          id: `AUTO-PC-${pc.id}`,
          voucherNumber: `JV-PC-${pc.id}`,
          date: pc.date || todayIso(),
          source: 'PETTY_CASH',
          reference: pc.id,
          description: `Beban Kas Kecil: ${pc.description || pc.category || 'Operasional'}`,
          isAuto: true,
          lines: [
            {
              accountCode: expCode,
              accountName: resolveAccountName(expCode, coaAccounts),
              debit: amt,
              credit: 0,
            },
            {
              accountCode: '1101',
              accountName: resolveAccountName('1101', coaAccounts),
              debit: 0,
              credit: amt,
            },
          ],
        });
        if (v) legacyAutoVouchers.push(v);
      });

    return [...journalEntries, ...legacyAutoVouchers].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [journalEntries, invoices, pettyCashList, coaAccounts]);

  // Effective journals (auto + approved by Manager) — pending/rejected manual entries do NOT affect balances
  const effectiveJournals = useMemo(
    () => allJournals.filter(isJournalEffective),
    [allJournals]
  );

  const journalSummary = useMemo(() => {
    const totalDebit = effectiveJournals.reduce((s, j) => s + j.totalDebit, 0);
    const totalCredit = effectiveJournals.reduce((s, j) => s + j.totalCredit, 0);
    const diff = totalDebit - totalCredit;
    return {
      totalDebit,
      totalCredit,
      diff,
      isBalanced: Math.abs(diff) < 0.01,
      voucherCount: effectiveJournals.length,
      pendingCount: allJournals.filter(
        (j) => !j.isAuto && j.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
      ).length,
    };
  }, [effectiveJournals, allJournals]);

  // Live COA ledger movement totals (strictly from effective approved/auto journals)
  const coaLedgerMap = useMemo(() => {
    const map: Record<string, { debit: number; credit: number }> = {};
    effectiveJournals.forEach((j) => {
      j.lines.forEach((l) => {
        if (!map[l.accountCode]) map[l.accountCode] = { debit: 0, credit: 0 };
        map[l.accountCode].debit += Number(l.debit) || 0;
        map[l.accountCode].credit += Number(l.credit) || 0;
      });
    });
    return map;
  }, [effectiveJournals]);

  // ---------------------------------------------------------------------------
  // HANDLERS
  // ---------------------------------------------------------------------------
  const handleAddTreasuryAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accForm.name.trim()) return;
    const newAcc: TreasuryAccount = {
      id: `ACC-${Date.now()}`,
      name: accForm.name.trim(),
      type: accForm.type,
      accountNumber: accForm.accountNumber.trim() || '-',
      holderName: accForm.holderName.trim() || '-',
      openingBalance: Number(accForm.openingBalance) || 0,
    };
    setTreasuryAccounts((prev) => [...prev, newAcc]);
    appendAudit('TAMBAH_REKENING', 'Kas & Bank', `Rekening/Kas "${newAcc.name}" ditambahkan (Saldo awal: ${formatRp(newAcc.openingBalance)})`);
    setAccForm({ name: '', type: 'BANK', accountNumber: '', holderName: '', openingBalance: '' });
    setIsAddAccountOpen(false);
    notify(`Rekening "${newAcc.name}" berhasil ditambahkan.`);
  };

  const handleDeleteTreasuryAccount = (acc: TreasuryAccount) => {
    setTreasuryAccounts((prev) => prev.filter((a) => a.id !== acc.id));
    appendAudit('HAPUS_REKENING', 'Kas & Bank', `Rekening/Kas "${acc.name}" dihapus.`);
    notify(`Rekening "${acc.name}" dihapus.`);
  };

  const handleAddMutation = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(mutForm.amount) || 0;
    if (!mutForm.accountId || amount <= 0) {
      notify('Pilih rekening asal dan masukkan nominal lebih dari Rp 0.');
      return;
    }
    if (mutForm.type === 'TRANSFER' && (!mutForm.targetAccountId || mutForm.targetAccountId === mutForm.accountId)) {
      notify('Pilih rekening tujuan yang berbeda untuk transfer internal.');
      return;
    }
    const newMut: TreasuryMutation = {
      id: `MUT-${Date.now()}`,
      date: mutForm.date || todayIso(),
      accountId: mutForm.accountId,
      targetAccountId: mutForm.type === 'TRANSFER' ? mutForm.targetAccountId : undefined,
      type: mutForm.type,
      category: mutForm.category.trim() || 'Operasional',
      reference: mutForm.reference.trim() || `TRX-${Date.now().toString().slice(-5)}`,
      description: mutForm.description.trim() || '-',
      amount,
    };
    setTreasuryMutations((prev) => [newMut, ...prev]);
    appendAudit('MUTASI_KAS', 'Kas & Bank', `${newMut.type} ${formatRp(amount)} (${newMut.reference}) - ${newMut.description}`);
    setMutForm({
      date: todayIso(),
      accountId: mutForm.accountId,
      targetAccountId: '',
      type: 'MASUK',
      category: 'Penerimaan Operasional',
      reference: '',
      description: '',
      amount: '',
    });
    setIsAddMutationOpen(false);
    notify(`Mutasi ${newMut.type} sebesar ${formatRp(amount)} berhasil dicatat.`);
  };

  const handleResetDefaultCoa = () => {
    dispatch({ type: 'RESET_DEFAULT_COA' });
    appendAudit('RESET_COA_B2B', 'Jurnal & COA', 'Mereset bagan akun (COA) ke template standar B2B 1xxx–6xxx dengan saldo awal Rp 0.');
    notify('COA standar B2B (1xxx–6xxx) berhasil dimuat dengan saldo awal Rp 0.');
  };

  const handleAddCoaAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = coaForm.code.trim();
    const cleanName = coaForm.name.trim();
    if (!cleanCode || !cleanName) return;
    if (coaAccounts.some((a) => a.code.trim() === cleanCode)) {
      notify(`Kode akun "${cleanCode}" sudah terdaftar.`);
      return;
    }
    const normalBalance = COA_CLASS_META[coaForm.category].normalBalance;
    const newCoa: CoaAccountItem = {
      id: `COA-${Date.now()}`,
      code: cleanCode,
      name: cleanName,
      category: coaForm.category,
      normalBalance,
      openingBalance: Number(coaForm.openingBalance) || 0,
      description: coaForm.description.trim() || undefined,
      isSystem: false,
    };
    dispatch({ type: 'ADD_COA_ACCOUNT', payload: newCoa });
    appendAudit('TAMBAH_COA', 'Jurnal & COA', `Akun baru ${newCoa.code} - ${newCoa.name} (${COA_CLASS_META[newCoa.category].label})`);
    setCoaForm({ code: '', name: '', category: 'ASET', description: '', openingBalance: '' });
    setIsAddCoaOpen(false);
    notify(`Akun COA ${newCoa.code} berhasil ditambahkan.`);
  };

  const handleDeleteCoaAccount = (acc: CoaAccountItem) => {
    if (acc.isSystem) {
      notify('Akun sistem standar B2B tidak dapat dihapus.');
      return;
    }
    dispatch({ type: 'DELETE_COA_ACCOUNT', payload: acc.id });
    appendAudit('HAPUS_COA', 'Jurnal & COA', `Menghapus akun kustom ${acc.code} - ${acc.name}`);
    notify(`Akun COA ${acc.code} dihapus.`);
  };

  const handleAddJournalLine = () => {
    setJournalForm((prev) => ({
      ...prev,
      lines: [...prev.lines, { accountCode: '', accountName: '', debit: '', credit: '' }],
    }));
  };

  const handleRemoveJournalLine = (idx: number) => {
    setJournalForm((prev) => {
      if (prev.lines.length <= 2) return prev;
      return { ...prev, lines: prev.lines.filter((_, i) => i !== idx) };
    });
  };

  const journalFormTotals = useMemo(() => {
    const debit = journalForm.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const credit = journalForm.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    const diff = debit - credit;
    return {
      debit,
      credit,
      diff,
      absDiff: Math.abs(diff),
      balanced: debit > 0 && Math.abs(diff) < 0.01,
    };
  }, [journalForm.lines]);

  const handleAutoBalanceJournal = () => {
    setJournalForm((prev) => {
      if (prev.lines.length === 0) return prev;
      const totalDebit = prev.lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const totalCredit = prev.lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
      const diff = totalDebit - totalCredit;
      if (Math.abs(diff) < 0.01) return prev;

      const lastIdx = prev.lines.length - 1;
      const last = prev.lines[lastIdx];
      // Adjust the last line so (totalDebit - totalCredit) becomes 0 cleanly
      const net = (Number(last.debit) || 0) - (Number(last.credit) || 0) - diff;
      const nextDebit = net > 0.005 ? String(Math.round(net * 100) / 100) : '';
      const nextCredit = net < -0.005 ? String(Math.round(Math.abs(net) * 100) / 100) : '';

      return {
        ...prev,
        lines: prev.lines.map((l, idx) =>
          idx === lastIdx ? { ...l, debit: nextDebit, credit: nextCredit } : l
        ),
      };
    });
  };

  const handleSubmitJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!journalFormTotals.balanced) {
      notify('Jurnal belum seimbang: total Debit harus sama dengan total Kredit (> Rp 0).');
      return;
    }
    const cleanLines: JournalEntryLine[] = journalForm.lines
      .filter((l) => l.accountCode.trim() && ((Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0))
      .map((l) => {
        const code = l.accountCode.trim();
        return {
          accountCode: code,
          accountName: l.accountName.trim() || resolveAccountName(code, coaAccounts),
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
        };
      });
    const manualCount = journalEntries.filter((j) => j.source === 'MANUAL').length;
    const entry = createJournalVoucher({
      id: `MAN-${Date.now()}`,
      voucherNumber: `JV-MAN-${String(manualCount + 1).padStart(4, '0')}`,
      date: journalForm.date || todayIso(),
      source: 'MANUAL',
      reference: journalForm.reference.trim() || '-',
      description: journalForm.description.trim() || 'Jurnal Penyesuaian Manual',
      lines: cleanLines,
      isAuto: false,
      approvalStatus: 'MENUNGGU_APPROVAL_MANAGER',
    });
    if (!entry) {
      notify('Minimal 2 baris akun valid dan seimbang (Debit = Kredit > Rp 0) diperlukan.');
      return;
    }
    dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: entry });
    appendAudit(
      'AJUKAN_JURNAL_MANUAL',
      'Jurnal Umum',
      `${entry.voucherNumber} sebesar ${formatRp(entry.totalDebit)} (${entry.description}) — MENUNGGU APPROVAL MANAGER`
    );
    setJournalForm(defaultJournalForm());
    try {
      localStorage.removeItem(JOURNAL_DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setJournalDraftSavedAt(null);
    setIsAddJournalOpen(false);
    notify(`Jurnal ${entry.voucherNumber} diajukan — MENUNGGU APPROVAL MANAGER sebelum efektif di Neraca Saldo.`);
  };

  const handleSaveJournalDraft = () => {
    try {
      const savedAt = new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      localStorage.setItem(
        JOURNAL_DRAFT_STORAGE_KEY,
        JSON.stringify({ form: journalForm, savedAt })
      );
      setJournalDraftSavedAt(savedAt);
      notify(`Draf jurnal manual tersimpan lokal (${savedAt}).`);
    } catch {
      notify('Gagal menyimpan draf jurnal ke penyimpanan lokal browser.');
    }
  };

  const handleClearJournalDraft = () => {
    try {
      localStorage.removeItem(JOURNAL_DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setJournalDraftSavedAt(null);
    setJournalForm(defaultJournalForm());
    notify('Draf jurnal manual dibersihkan.');
  };

  const handleDeleteJournal = (entry: JournalEntryItem) => {
    if (entry.isAuto || isJournalEffective(entry)) {
      notify('Jurnal efektif / otomatis tidak dapat dihapus permanen. Gunakan aksi Jurnal Pembalik.');
      return;
    }
    dispatch({ type: 'DELETE_JOURNAL_ENTRY', payload: entry.id });
    appendAudit('HAPUS_JURNAL', 'Jurnal & COA', `Menghapus draf jurnal manual ${entry.voucherNumber} (${entry.description})`);
    notify(`Draf jurnal ${entry.voucherNumber} dihapus.`);
  };

  const handleReverseJournal = (entry: JournalEntryItem) => {
    const existingReversal = journalEntries.find(
      (j) =>
        j.reference === entry.voucherNumber &&
        j.voucherNumber.startsWith('JV-REV-') &&
        j.approvalStatus !== 'DITOLAK_MANAGER'
    );
    if (existingReversal) {
      notify(`Jurnal pembalik untuk ${entry.voucherNumber} sudah ada (${existingReversal.voucherNumber}).`);
      return;
    }
    const revCount = journalEntries.filter((j) => j.voucherNumber.startsWith('JV-REV-')).length;
    const reversedLines: JournalEntryLine[] = entry.lines.map((l) => ({
      accountCode: l.accountCode,
      accountName: l.accountName,
      debit: Number(l.credit) || 0,
      credit: Number(l.debit) || 0,
    }));
    const revEntry = createJournalVoucher({
      id: `REV-${Date.now()}`,
      voucherNumber: `JV-REV-${String(revCount + 1).padStart(4, '0')}`,
      date: todayIso(),
      source: 'MANUAL',
      reference: entry.voucherNumber,
      description: `Jurnal Pembalik: ${entry.description} (${entry.voucherNumber})`,
      lines: reversedLines,
      isAuto: false,
      approvalStatus: 'MENUNGGU_APPROVAL_MANAGER',
    });
    if (!revEntry) {
      notify('Gagal membuat jurnal pembalik: baris jurnal asal tidak valid.');
      return;
    }
    dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: revEntry });
    appendAudit(
      'AJUKAN_JURNAL_PEMBALIK',
      'Jurnal Umum',
      `${revEntry.voucherNumber} membalik ${entry.voucherNumber} sebesar ${formatRp(revEntry.totalDebit)} — MENUNGGU APPROVAL MANAGER`
    );
    notify(
      `Draf Jurnal Pembalik ${revEntry.voucherNumber} dibuat untuk ${entry.voucherNumber} — MENUNGGU APPROVAL MANAGER.`
    );
  };

  const handleUploadApEvidence = async (file: File | undefined) => {
    if (!file) return;
    setIsCompressingApEvidence(true);
    try {
      const url = await compressApEvidenceImage(file);
      setApForm((prev) => ({ ...prev, evidencePhotoUrl: url }));
    } catch {
      notify('Gagal memproses foto bukti invoice/nota.');
    } finally {
      setIsCompressingApEvidence(false);
    }
  };

  const handleAddApBill = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(apForm.amount) || 0;
    if (!apForm.supplierName.trim() || amount <= 0) {
      notify('Nama supplier dan nominal tagihan (> Rp 0) wajib diisi.');
      return;
    }
    if (!apForm.description.trim()) {
      notify('Alasan / keterangan tagihan wajib diisi dengan jelas.');
      return;
    }
    if (!apForm.evidencePhotoUrl) {
      notify('Bukti foto / scan nota tagihan wajib dilampirkan untuk nominal > Rp 0.');
      return;
    }
    const bill: ManualApBill = {
      id: `AP-${Date.now()}`,
      billNumber: apForm.billNumber.trim() || `INV-SUP-${Date.now().toString().slice(-5)}`,
      supplierName: apForm.supplierName.trim(),
      description: apForm.description.trim(),
      issueDate: apForm.issueDate || todayIso(),
      dueDate: apForm.dueDate || todayIso(),
      amount,
      paidAmount: 0,
      status: 'BELUM_LUNAS',
      coaCode: apForm.coaCode || '2101',
      evidencePhotoUrl: apForm.evidencePhotoUrl,
      approvalStatus: 'MENUNGGU_VERIFIKASI_FINANCE',
    };
    setManualApBills((prev) => [bill, ...prev]);
    appendAudit(
      'AJUKAN_TAGIHAN_AP',
      'AP & AR',
      `Tagihan AP ${bill.billNumber} - ${bill.supplierName} (${formatRp(amount)}) [COA ${bill.coaCode}] — MENUNGGU VERIFIKASI FINANCE`
    );
    setApForm({
      billNumber: '',
      supplierName: '',
      description: '',
      issueDate: todayIso(),
      dueDate: todayIso(),
      amount: '',
      coaCode: '2101',
      evidencePhotoUrl: '',
    });
    setIsAddApOpen(false);
    notify(`Tagihan AP ${bill.billNumber} tersimpan — MENUNGGU VERIFIKASI FINANCE.`);
  };

  const openVerifyBillModal = (billId: string) => {
    const target = manualApBills.find((b) => b.id === billId);
    if (!target) return;
    setVerifyBill(target);
    setVerifyCoaCode(target.coaCode || target.fleetLink?.coaCode || '2101');
    setVerifyNotes(target.description || '');
  };

  const handleConfirmVerifyBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyBill) return;
    const stamp = new Date().toLocaleString('id-ID');
    const selectedOpt = FINANCE_EXPENSE_COA_OPTIONS.find((o) => o.code === verifyCoaCode);
    const updatedCoaLabel =
      verifyCoaCode === '6102'
        ? 'Beban BBM & Distribusi'
        : verifyCoaCode === '6106'
        ? 'Beban Pajak & Perawatan Armada'
        : selectedOpt?.label.split(' · ')[1] || resolveAccountName(verifyCoaCode, coaAccounts);

    setManualApBills((prev) =>
      prev.map((b) => {
        if (b.id !== verifyBill.id) return b;
        const nextFleetLink = b.fleetLink
          ? {
              ...b.fleetLink,
              coaCode: (verifyCoaCode === '6102' ? '6102' : '6106') as '6102' | '6106',
              coaLabel: (verifyCoaCode === '6102'
                ? 'Beban BBM & Distribusi'
                : 'Beban Pajak & Perawatan Armada') as
                | 'Beban BBM & Distribusi'
                | 'Beban Pajak & Perawatan Armada',
              expenseCategory: (verifyCoaCode === '6102'
                ? 'BEBAN_BBM_DISTRIBUSI'
                : 'BEBAN_PAJAK_PERAWATAN_ARMADA') as
                | 'BEBAN_BBM_DISTRIBUSI'
                | 'BEBAN_PAJAK_PERAWATAN_ARMADA',
            }
          : undefined;
        return {
          ...b,
          description: verifyNotes.trim() || b.description,
          coaCode: verifyCoaCode,
          fleetLink: nextFleetLink,
          verifiedBy: 'Finance & Akuntansi (Checker)',
          verifiedAt: stamp,
          approvalStatus: 'MENUNGGU_APPROVAL_MANAGER',
        };
      })
    );
    appendAudit(
      'VERIFIKASI_FINANCE',
      'AP & AR',
      `Verifikasi Checker ${verifyBill.billNumber} (${formatRp(verifyBill.amount)}) → COA ${verifyCoaCode} (${updatedCoaLabel}) — diajukan ke Approval Manager`
    );
    const bn = verifyBill.billNumber;
    setVerifyBill(null);
    notify(`✓ ${bn} terverifikasi (COA ${verifyCoaCode}) & diajukan ke tab Approval Biaya Manager.`);
  };

  const handleVerifyHrdAdjustment = (adjId: string) => {
    const stamp = new Date().toLocaleString('id-ID');
    const updated = hrdAdjPending.map((a) =>
      a.id === adjId
        ? {
            ...a,
            status: 'MENUNGGU_APPROVAL_MANAGER' as FinanceApprovalStatus,
            verifiedBy: 'Finance & Akuntansi (Checker)',
            verifiedAt: stamp,
          }
        : a
    );
    setHrdAdjPending(updated);
    saveStoredArray('omniflow_hrd_salary_adjustments_v1', updated, true);
    appendAudit('VERIFIKASI_FINANCE_HRD', 'SDM & Gaji', `Verifikasi penyesuaian gaji ${adjId} (COA 6103) → diajukan ke Approval Manager`);
    notify('✓ Pengajuan penyesuaian gaji diverifikasi & diteruskan ke Approval Manager.');
  };

  const handleVerifyHrdPayrollPeriod = (period: string) => {
    const stamp = new Date().toLocaleString('id-ID');
    const updated = hrdPayrollPending.map((p) =>
      p.period === period && p.status === 'MENUNGGU_VERIFIKASI_FINANCE'
        ? {
            ...p,
            status: 'MENUNGGU_APPROVAL_MANAGER',
            verifiedBy: 'Finance & Akuntansi (Checker)',
            verifiedAt: stamp,
          }
        : p
    );
    setHrdPayrollPending(updated);
    saveStoredArray('omniflow_hrd_payrolls_v1', updated, true);
    appendAudit('VERIFIKASI_FINANCE_PAYROLL', 'SDM & Gaji', `Verifikasi Payroll periode ${period} (COA 6103) → diajukan ke Approval Manager`);
    notify(`✓ Payroll periode ${period} diverifikasi (COA 6103) & diteruskan ke Approval Manager.`);
  };

  const handlePayApBill = (billId: string) => {
    const target = manualApBills.find((b) => b.id === billId);
    if (!target) return;
    if (
      target.approvalStatus === 'MENUNGGU_VERIFIKASI_FINANCE' ||
      target.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
    ) {
      notify(`Tagihan ${target.billNumber} belum disetujui Manager.`);
      return;
    }
    if (target.paymentRequestStatus === 'MENUNGGU_APPROVAL_MANAGER') {
      notify(`Permintaan pelunasan ${target.billNumber} sudah dikirim ke Manager.`);
      return;
    }
    const rem = Math.max(0, (Number(target.amount) || 0) - (Number(target.paidAmount) || 0));
    setManualApBills((prev) =>
      prev.map((b) =>
        b.id === billId
          ? {
              ...b,
              paymentRequestStatus: 'MENUNGGU_APPROVAL_MANAGER',
              requestedPayAmount: rem,
              requestedPayAt: new Date().toLocaleString('id-ID'),
            }
          : b
      )
    );
    appendAudit(
      'AJUKAN_PELUNASAN_AP',
      'AP & AR',
      `Permintaan pelunasan AP ${target.billNumber} (${target.supplierName}) sebesar ${formatRp(rem)} — MENUNGGU APPROVAL MANAGER`
    );
    notify(`Pengajuan pelunasan ${target.billNumber} dikirim — MENUNGGU APPROVAL MANAGER.`);
  };

  const openSettleFleetBillModal = (billId: string) => {
    const target = manualApBills.find((b) => b.id === billId);
    if (!target || !target.fleetLink) return;
    setSettleFleetBill(target);
    setSettleAccountId(treasuryAccounts[0]?.id || 'COA-1102');
    setSettleDate(todayIso());
  };

  const handleConfirmSettleFleetBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleFleetBill || !settleFleetBill.fleetLink) return;
    const fl = settleFleetBill.fleetLink;
    const rem = Math.max(0, (Number(settleFleetBill.amount) || 0) - (Number(settleFleetBill.paidAmount) || 0));
    if (rem <= 0) {
      setSettleFleetBill(null);
      return;
    }

    const paidAtIso = new Date().toISOString();
    const payDate = settleDate || todayIso();
    const matchedAcc = treasuryAccounts.find((a) => a.id === settleAccountId);
    const creditAccountCode = matchedAcc
      ? matchedAcc.type === 'KAS_TUNAI'
        ? '1101'
        : '1102'
      : settleAccountId === 'COA-1101'
      ? '1101'
      : '1102';
    const paidAccountName = matchedAcc
      ? matchedAcc.name
      : creditAccountCode === '1101'
      ? 'Kas Tunai & Kas Kecil (1101)'
      : 'Bank Operasional Utama (1102)';

    // 1. Cut Treasury Kas/Bank balance when a TreasuryAccount is selected
    if (matchedAcc) {
      const newMut: TreasuryMutation = {
        id: `MUT-FLT-${Date.now()}`,
        date: payDate,
        accountId: matchedAcc.id,
        type: 'KELUAR',
        category: fl.coaLabel,
        reference: settleFleetBill.billNumber,
        description: `${fl.coaLabel} • Plat ${fl.plateNumber}${fl.driverName && fl.driverName !== '-' ? ` (${fl.driverName})` : ''}`,
        amount: rem,
      };
      setTreasuryMutations((prev) => [newMut, ...prev]);
    }

    // 2. Post balanced Double-Entry Journal -> automatically cuts Kas/Bank & flows into OPEX / Laba Bersih Operasional
    const journalEntry = createJournalVoucher({
      id: `AUTO-FLT-${settleFleetBill.id}`,
      voucherNumber: `JV-FLT-${settleFleetBill.billNumber}`,
      date: payDate,
      source: 'FLEET_COST',
      reference: settleFleetBill.billNumber,
      description: `${fl.coaLabel} • Plat ${fl.plateNumber}${fl.driverName && fl.driverName !== '-' ? ` • ${fl.driverName}` : ''} (${settleFleetBill.billNumber})`,
      isAuto: true,
      approvalStatus: 'DISETUJUI_MANAGER',
      lines: [
        {
          accountCode: fl.coaCode,
          accountName: resolveAccountName(fl.coaCode, coaAccounts),
          debit: rem,
          credit: 0,
        },
        {
          accountCode: creditAccountCode,
          accountName: resolveAccountName(creditAccountCode, coaAccounts),
          debit: 0,
          credit: rem,
        },
      ],
    });
    if (journalEntry) {
      dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: journalEntry });
    }

    // 3. Mark AP Bill as Lunas (Single Source of Truth)
    const updatedBill: ManualApBill = {
      ...settleFleetBill,
      paidAmount: settleFleetBill.amount,
      status: 'LUNAS',
      isDraft: false,
      approvalStatus: 'DISETUJUI_MANAGER',
      paymentRequestStatus: 'DISETUJUI_MANAGER',
      approvedBy: 'Finance & Akuntansi',
      approvedAt: new Date().toLocaleString('id-ID'),
      fleetLink: {
        ...fl,
        paidAccountId: matchedAcc?.id || creditAccountCode,
        paidAccountName,
        paidAt: paidAtIso,
      },
    };
    const nextBills = manualApBills.map((b) => (b.id === updatedBill.id ? updatedBill : b));
    setManualApBills(nextBills);
    saveStoredArray(STORAGE_KEYS.apBills, nextBills, true);

    // 4. Immediately sync "Lunas" status back to Maintenance & Biaya Armada
    syncFleetStatusFromPaidBill(updatedBill, paidAtIso);

    appendAudit(
      'LUNASI_BEBAN_ARMADA',
      'Armada & Finance',
      `${updatedBill.billNumber} (${fl.coaLabel}) • Plat ${fl.plateNumber} • ${formatRp(rem)} dibayar via ${paidAccountName} → Laba Bersih & Modul Armada tersinkron.`
    );
    setSettleFleetBill(null);
    notify(
      `✓ ${updatedBill.billNumber} ditandai Lunas — ${paidAccountName} terpotong, masuk Laba Bersih & status Armada berubah ke Lunas.`
    );
  };

  const handlePayArQuick = (recId: string, amount: number, customerName: string) => {
    dispatch({
      type: 'PAY_PIUTANG',
      payload: { id: recId, amountPaid: amount, note: 'Pelunasan via Modul Finance & Akuntansi' },
    });
    appendAudit('LUNASI_AR', 'AP & AR', `Pelunasan AR ${recId} (${customerName}) sebesar ${formatRp(amount)}`);
    notify(`Piutang ${customerName} sebesar ${formatRp(amount)} berhasil dilunasi.`);
  };

  const buildReconciliationSnapshot = (): ClosedPeriodReconciliationSnapshot => {
    const cashBankBalance =
      treasuryBalances.totalBalance !== 0 ? treasuryBalances.totalBalance : journalMetrics.cashBalance;
    const arCount = coreMetrics.activeArList.length;
    const apCount = coreMetrics.allPayables.filter((x) => x.remaining > 0).length;
    return {
      cashBankMatched: true,
      cashBankBalance,
      arApMatched: true,
      arOutstanding: coreMetrics.totalArOutstanding,
      arCount,
      apOutstanding: coreMetrics.totalApOutstanding,
      apCount,
      journalBalanced: journalSummary.isBalanced,
      journalDiff: journalSummary.diff,
      voucherCount: journalSummary.voucherCount,
      totalRevenue: journalMetrics.revenue || coreMetrics.totalRevenue,
      netProfit: journalMetrics.netProfit || coreMetrics.netProfit,
    };
  };

  const handleClosePeriod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!closePeriodForm.period) return;
    const existsPendingOrLocked = closedPeriods.some(
      (p) =>
        p.period === closePeriodForm.period &&
        (isClosedPeriodLocked(p) || p.status === 'MENUNGGU_PERSETUJUAN')
    );
    if (existsPendingOrLocked) {
      notify(`Periode ${formatMonthLabel(closePeriodForm.period)} sudah terkunci atau sedang menunggu approval Manager.`);
      return;
    }
    setClosePeriodModalState({
      mode: 'create',
      period: closePeriodForm.period,
      label: formatMonthLabel(closePeriodForm.period),
      reason: closePeriodForm.notes.trim(),
      error: '',
    });
  };

  const handleTogglePeriodStatus = (id: string) => {
    const target = closedPeriods.find((p) => p.id === id);
    if (!target) return;
    if (target.status === 'MENUNGGU_PERSETUJUAN') {
      notify(`Periode ${target.label} sedang menunggu approval Manager.`);
      return;
    }
    setClosePeriodModalState({
      mode: 'resubmit',
      periodId: target.id,
      period: target.period,
      label: target.label,
      reason: target.notes || '',
      error: '',
    });
  };

  const handleConfirmSubmitClosePeriod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!closePeriodModalState) return;
    const trimmedReason = closePeriodModalState.reason.trim();
    if (!trimmedReason) {
      setClosePeriodModalState((prev) =>
        prev ? { ...prev, error: 'Alasan / Keterangan Tutup Buku wajib diisi sebelum dikirim ke Manager.' } : prev
      );
      return;
    }

    const reconSnapshot = buildReconciliationSnapshot();
    const submittedStamp = new Date().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const revenueVal = journalMetrics.revenue || coreMetrics.totalRevenue;
    const expenseVal = (journalMetrics.hpp + journalMetrics.opex) || (coreMetrics.totalHpp + coreMetrics.totalOpex);
    const netProfitVal = journalMetrics.netProfit || coreMetrics.netProfit;

    if (closePeriodModalState.mode === 'resubmit' && closePeriodModalState.periodId) {
      setClosedPeriods((prev) =>
        prev.map((p) =>
          p.id === closePeriodModalState.periodId
            ? {
                ...p,
                closedAt: submittedStamp,
                closedBy: 'Finance / Maker',
                notes: trimmedReason,
                snapshotRevenue: revenueVal,
                snapshotExpense: expenseVal,
                snapshotNetProfit: netProfitVal,
                status: 'MENUNGGU_PERSETUJUAN',
                approvalStatus: 'MENUNGGU_APPROVAL_MANAGER',
                approvedBy: undefined,
                approvedAt: undefined,
                rejectionReason: undefined,
                managerNotes: undefined,
                clauseAccepted: false,
                reconciliationSnapshot: reconSnapshot,
              }
            : p
        )
      );
      appendAudit(
        'AJUKAN_TUTUP_BUKU_ULANG',
        'Tutup Buku & Audit',
        `Mengajukan ulang persetujuan tutup buku periode ${closePeriodModalState.label} (Alasan: ${trimmedReason}) — MENUNGGU APPROVAL MANAGER`
      );
      setClosePeriodModalState(null);
      notify(`Pengajuan ulang tutup buku ${closePeriodModalState.label} dikirim — MENUNGGU APPROVAL MANAGER.`);
      return;
    }

    const record: ClosedPeriodRecord = {
      id: `CLS-${Date.now()}`,
      period: closePeriodModalState.period,
      label: closePeriodModalState.label,
      closedAt: submittedStamp,
      closedBy: 'Finance / Maker',
      notes: trimmedReason,
      snapshotRevenue: revenueVal,
      snapshotExpense: expenseVal,
      snapshotNetProfit: netProfitVal,
      status: 'MENUNGGU_PERSETUJUAN',
      approvalStatus: 'MENUNGGU_APPROVAL_MANAGER',
      clauseAccepted: false,
      reconciliationSnapshot: reconSnapshot,
    };
    setClosedPeriods((prev) => [record, ...prev]);
    appendAudit(
      'AJUKAN_TUTUP_BUKU',
      'Tutup Buku & Audit',
      `Mengajukan tutup buku periode ${record.label} (Alasan: ${trimmedReason} | Pendapatan: ${formatRp(record.snapshotRevenue)}, Laba Bersih: ${formatRp(record.snapshotNetProfit)}) — MENUNGGU APPROVAL MANAGER`
    );
    setClosePeriodForm({ ...closePeriodForm, notes: '' });
    setClosePeriodModalState(null);
    notify(`Permintaan tutup buku ${record.label} & Berita Acara dikirim — MENUNGGU APPROVAL MANAGER.`);
  };

  const activeReportPeriodLabel =
    reportPeriod === 'all'
      ? 'Semua Periode'
      : reportPeriod === 'month'
      ? formatMonthId(currentMonthIso())
      : `Tahun ${new Date().getFullYear()}`;

  const handleExportReportCsv = () => {
    const bs = financialReportData.balanceSheet;
    const rows: Array<Array<string | number>> = [
      ['I. LABA RUGI', 'Pendapatan Penjualan Utama', Math.round(financialReportData.revenuePrimary)],
      ['I. LABA RUGI', 'Penyesuaian Jurnal Pendapatan / Retur', Math.round(financialReportData.revenueAdjustment ?? 0)],
      ['I. LABA RUGI', 'Total Pendapatan Penjualan', Math.round(financialReportData.totalRevenue)],
      ['I. LABA RUGI', 'Harga Pokok Penjualan (HPP)', Math.round(financialReportData.totalHpp)],
      ['I. LABA RUGI', 'Laba Kotor', Math.round(financialReportData.grossProfit)],
      ['I. LABA RUGI', 'Beban Gaji & Komisi Penjualan', Math.round(financialReportData.salesCommissionCost)],
      ['I. LABA RUGI', 'Beban Pajak & Perawatan Armada (6106)', Math.round(financialReportData.fleetTaxMaintenanceCost ?? 0)],
      ['I. LABA RUGI', 'Beban BBM & Distribusi (6102)', Math.round(financialReportData.fleetFuelDistributionCost ?? 0)],
      ['I. LABA RUGI', 'Kas Kecil Operasional Gudang', Math.round(financialReportData.pettyCashBreakdown.totalPettyCash)],
      ['I. LABA RUGI', 'Utilitas & Overhead Gudang', Math.round(financialReportData.overheadCost)],
      ['I. LABA RUGI', 'Total Beban Operasional (OPEX)', Math.round(financialReportData.totalOpex)],
      ['I. LABA RUGI', 'Laba Bersih Operasional', Math.round(financialReportData.netProfit)],
      ['II. NERACA', 'Kas & Bank', Math.round(bs.cashAndBank)],
      ['II. NERACA', 'Piutang Usaha (AR)', Math.round(bs.receivables)],
      ['II. NERACA', 'Persediaan Barang Dagang', Math.round(bs.inventory)],
      ['II. NERACA', 'Total Aset', Math.round(bs.totalAssets)],
      ['II. NERACA', 'Hutang Usaha (AP)', Math.round(bs.payables)],
      ['II. NERACA', 'Kewajiban Lain / PPN', Math.round(bs.otherLiabilities)],
      ['II. NERACA', 'Total Kewajiban', Math.round(bs.totalLiabilities)],
      ['II. NERACA', 'Total Ekuitas', Math.round(bs.totalEquity)],
      ['III. ARUS KAS', 'Total Arus Kas Masuk', Math.round(financialReportData.totalCashInflow)],
      ['III. ARUS KAS', 'Total Arus Kas Keluar', Math.round(financialReportData.totalCashOutflow)],
      ['III. ARUS KAS', 'Arus Kas Bersih', Math.round(financialReportData.netCashflow)],
      ['IV. PIUTANG (AR)', 'Piutang Berjalan (<= 14 Hari)', Math.round(financialReportData.currentReceivables)],
      ['IV. PIUTANG (AR)', 'Piutang Jatuh Tempo (> 14 Hari)', Math.round(financialReportData.overdueReceivables)],
      ['IV. PIUTANG (AR)', 'Total Piutang Aktif', Math.round(financialReportData.totalReceivables)],
    ];
    const periodTag = reportPeriod === 'month' ? currentMonthIso() : reportPeriod === 'year' ? String(new Date().getFullYear()) : todayIso().slice(0, 7);
    exportCsv(
      `OmniFlow_LaporanKeuangan_${reportPeriod}_${periodTag}.csv`,
      ['Bagian', 'Komponen', 'Nilai (Rp)'],
      rows
    );
    appendAudit('EXPORT_LAPORAN', 'Laporan Keuangan', `Unduh CSV laporan keuangan (${activeReportPeriodLabel})`);
    notify('Laporan keuangan berhasil diunduh (CSV).');
  };

  const handlePrintReportPdf = () => {
    const bs = financialReportData.balanceSheet;
    setPrintReport(
      createPdfReportPayload({
        orientation: 'portrait',
        title: 'LAPORAN KEUANGAN DISTRIBUSI B2B',
        subtitle: 'Laporan Laba Rugi, Neraca Ringkas, Arus Kas & Kolektibilitas Piutang',
        periodLabel: activeReportPeriodLabel,
        summaryItems: [
          { label: 'Total Pendapatan', value: formatRp(financialReportData.totalRevenue) },
          { label: 'Laba Bersih', value: formatRp(financialReportData.netProfit) },
          { label: 'Total Aset', value: formatRp(bs.totalAssets) },
          { label: 'Arus Kas Bersih', value: formatRp(financialReportData.netCashflow) },
        ],
        sections: [
          {
            title: 'I. Laporan Laba Rugi (Income Statement)',
            columns: [
              { label: 'Komponen Akun', align: 'left' },
              { label: 'Keterangan', align: 'left' },
              { label: 'Nominal (Rp)', align: 'right', width: '160px' },
            ],
            rows: [
              ['Pendapatan Produk Utama', 'Penjualan B2B', formatRp(financialReportData.revenuePrimary)],
              ['Penyesuaian Pendapatan / Retur', 'Dari Jurnal Efektif', formatRp(financialReportData.revenueAdjustment ?? 0)],
              ['Total Pendapatan Penjualan', 'I. Pendapatan', formatRp(financialReportData.totalRevenue)],
              ['(-) Harga Pokok Penjualan (HPP)', 'Beban Pokok', formatRp(-financialReportData.totalHpp)],
              ['(=) Laba Kotor', `Margin ${financialReportData.grossMarginPct.toFixed(1)}%`, formatRp(financialReportData.grossProfit)],
              ['(-) Gaji & Komisi Penjualan', 'OPEX', formatRp(-financialReportData.salesCommissionCost)],
              ['(-) Beban Pajak & Perawatan Armada', '6106', formatRp(-(financialReportData.fleetTaxMaintenanceCost ?? 0))],
              ['(-) Beban BBM & Distribusi', '6102', formatRp(-(financialReportData.fleetFuelDistributionCost ?? 0))],
              ['(-) Kas Kecil Operasional', 'OPEX Disetujui', formatRp(-financialReportData.pettyCashBreakdown.totalPettyCash)],
              ['(-) Utilitas & Overhead Gudang', 'OPEX', formatRp(-financialReportData.overheadCost)],
              ['(-) Total Beban Operasional', 'III. OPEX', formatRp(-financialReportData.totalOpex)],
            ],
            footerRow: [
              '(=) LABA BERSIH OPERASIONAL',
              `Margin ${financialReportData.netMarginPct.toFixed(1)}%`,
              formatRp(financialReportData.netProfit),
            ],
          },
          {
            title: 'II. Neraca Ringkas (Balance Sheet)',
            columns: [
              { label: 'Pos Neraca', align: 'left' },
              { label: 'Klasifikasi', align: 'center', width: '110px' },
              { label: 'Saldo (Rp)', align: 'right', width: '160px' },
            ],
            rows: [
              ['Kas & Bank', 'Aset Lancar', formatRp(bs.cashAndBank)],
              ['Piutang Usaha (AR)', 'Aset Lancar', formatRp(bs.receivables)],
              ['Persediaan Barang Dagang', 'Aset Lancar', formatRp(bs.inventory)],
              ['TOTAL ASET (AKTIVA)', 'Total Aset', formatRp(bs.totalAssets)],
              ['Hutang Usaha (AP)', 'Kewajiban', formatRp(bs.payables)],
              ['Kewajiban Lain / PPN', 'Kewajiban', formatRp(bs.otherLiabilities)],
              ['Modal & Laba Ditahan', 'Ekuitas', formatRp(bs.paidInCapital + bs.retainedEarnings)],
              ['Laba Periode Berjalan', 'Ekuitas', formatRp(bs.currentNetProfit)],
            ],
            footerRow: [
              'TOTAL KEWAJIBAN & EKUITAS',
              bs.isBalanced ? 'SEIMBANG' : 'PROYEKSI',
              formatRp(bs.totalLiabilities + bs.totalEquity),
            ],
          },
          {
            title: 'III. Laporan Arus Kas Ringkas (Cashflow)',
            columns: [
              { label: 'Aktivitas Arus Kas', align: 'left' },
              { label: 'Arah', align: 'center', width: '90px' },
              { label: 'Nominal (Rp)', align: 'right', width: '160px' },
            ],
            rows: [
              ['Penerimaan Tunai', 'MASUK', formatRp(financialReportData.cashInflowCash)],
              ['Penerimaan Transfer Bank', 'MASUK', formatRp(financialReportData.cashInflowTransfer)],
              ['Penerimaan QRIS / Settlement', 'MASUK', formatRp(financialReportData.cashInflowQris)],
              ['Pelunasan Piutang (AR)', 'MASUK', formatRp(financialReportData.cashInflowReceivables)],
              ['Realisasi Kas Kecil', 'KELUAR', formatRp(-financialReportData.cashOutflowPettyCash)],
              ['Pembayaran Komisi / Gaji', 'KELUAR', formatRp(-financialReportData.cashOutflowCommission)],
              ['Pembelian PO / Supplier', 'KELUAR', formatRp(-financialReportData.cashOutflowPoProcurement)],
              ['Mutasi Kas Keluar Lainnya', 'KELUAR', formatRp(-(financialReportData.cashOutflowOther ?? 0))],
            ],
            footerRow: ['ARUS KAS BERSIH', 'NETO', formatRp(financialReportData.netCashflow)],
          },
          {
            title: 'IV. Ringkasan Kolektibilitas Piutang (AR)',
            columns: [
              { label: 'Kategori Umur Piutang', align: 'left' },
              { label: 'Nominal (Rp)', align: 'right', width: '160px' },
            ],
            rows: [
              ['Piutang Berjalan (≤ 14 Hari)', formatRp(financialReportData.currentReceivables)],
              ['Piutang Jatuh Tempo (> 14 Hari)', formatRp(financialReportData.overdueReceivables)],
              ['Rasio Kolektibilitas', `${financialReportData.collectibilityRatioPct.toFixed(1)}%`],
            ],
            footerRow: ['TOTAL PIUTANG AKTIF', formatRp(financialReportData.totalReceivables)],
          },
        ],
      })
    );
  };

  const handleExportSummaryCsv = () => {
    const periodTag = reportPeriod === 'month' ? currentMonthIso() : reportPeriod === 'year' ? String(new Date().getFullYear()) : todayIso().slice(0, 7);
    exportCsv(
      `OmniFlow_RingkasanKeuangan_${reportPeriod}_${periodTag}.csv`,
      ['Kode / Pos', 'Indikator Keuangan', 'Nilai (Rp)', 'Keterangan'],
      [
        ['11xx', 'Saldo Kas & Bank', Math.round(journalMetrics.cashBalance), `Arus bersih: ${formatRp(journalMetrics.netCashflow)}`],
        ['4xxx', 'Pendapatan', Math.round(journalMetrics.revenue), `Margin Kotor: ${journalMetrics.grossMarginPct.toFixed(1)}%`],
        ['5xxx', 'Harga Pokok Penjualan (HPP)', Math.round(journalMetrics.hpp), 'Efektif dari jurnal'],
        ['6xxx', 'Beban Operasional (OPEX)', Math.round(journalMetrics.opex), 'Efektif dari jurnal'],
        ['LR', 'Laba Bersih', Math.round(journalMetrics.netProfit), `Margin Bersih: ${journalMetrics.netMarginPct.toFixed(1)}%`],
        ['112x', 'Piutang Usaha (AR)', Math.round(coreMetrics.totalArOutstanding), `AR jatuh tempo: ${formatRp(coreMetrics.overdueAr)}`],
        ['21xx', 'Hutang Usaha (AP)', Math.round(coreMetrics.totalApOutstanding), 'Tagihan supplier belum lunas'],
        ['AR-AP', 'Posisi Bersih (AR - AP)', Math.round(coreMetrics.totalArOutstanding - coreMetrics.totalApOutstanding), 'Selisih piutang & hutang'],
        ['AK-IN', 'Arus Kas Masuk (Jurnal)', Math.round(journalMetrics.cashInflow), 'Efektif dari jurnal'],
        ['AK-OUT', 'Arus Kas Keluar (Jurnal)', Math.round(journalMetrics.cashOutflow), 'Efektif dari jurnal'],
        ['AK-NET', 'Arus Kas Bersih (Jurnal)', Math.round(journalMetrics.netCashflow), `${journalSummary.voucherCount} voucher efektif`],
      ]
    );
    appendAudit('EXPORT_RINGKASAN_CSV', 'Ringkasan Keuangan', `Export CSV Ringkasan Keuangan (${activeReportPeriodLabel})`);
    notify('Ringkasan keuangan berhasil diunduh (CSV).');
  };

  const handlePrintSummaryPdf = () => {
    setPrintReport(
      createPdfReportPayload({
        orientation: 'portrait',
        title: 'RINGKASAN KEUANGAN & ARUS KAS',
        subtitle: 'Read-Only dari Buku Jurnal Umum Double-Entry (Efektif)',
        periodLabel: activeReportPeriodLabel,
        summaryItems: [
          { label: 'Saldo Kas & Bank (11xx)', value: formatRp(journalMetrics.cashBalance) },
          { label: 'Pendapatan (4xxx)', value: formatRp(journalMetrics.revenue) },
          { label: 'HPP & OPEX (5xxx–6xxx)', value: formatRp(journalMetrics.hpp + journalMetrics.opex) },
          { label: 'Laba Bersih', value: formatRp(journalMetrics.netProfit) },
        ],
        sections: [
          {
            title: 'Ikhtisar Kinerja Keuangan (Dari Jurnal Efektif)',
            columns: [
              { label: 'Kode', align: 'center', width: '80px' },
              { label: 'Indikator Keuangan', align: 'left' },
              { label: 'Keterangan', align: 'left' },
              { label: 'Nilai (Rp)', align: 'right', width: '160px' },
            ],
            rows: [
              ['11xx', 'Saldo Kas & Bank', `Arus kas bersih: ${formatRp(journalMetrics.netCashflow)}`, formatRp(journalMetrics.cashBalance)],
              ['4xxx', 'Pendapatan Usaha', `Margin Kotor: ${journalMetrics.grossMarginPct.toFixed(1)}%`, formatRp(journalMetrics.revenue)],
              ['5xxx', 'Harga Pokok Penjualan (HPP)', 'Dari jurnal efektif', formatRp(journalMetrics.hpp)],
              ['6xxx', 'Beban Operasional (OPEX)', 'Dari jurnal efektif', formatRp(journalMetrics.opex)],
              ['LR', 'Laba Bersih', `Margin Bersih: ${journalMetrics.netMarginPct.toFixed(1)}%`, formatRp(journalMetrics.netProfit)],
              ['112x', 'Total Piutang Usaha (AR)', `Jatuh tempo: ${formatRp(coreMetrics.overdueAr)}`, formatRp(coreMetrics.totalArOutstanding)],
              ['21xx', 'Total Hutang Usaha (AP)', 'PO & tagihan supplier', formatRp(coreMetrics.totalApOutstanding)],
            ],
          },
          {
            title: 'Ringkasan Arus Kas & Neraca Saldo',
            columns: [
              { label: 'Komponen', align: 'left' },
              { label: 'Status / Info', align: 'left' },
              { label: 'Nilai (Rp)', align: 'right', width: '160px' },
            ],
            rows: [
              ['Arus Kas Masuk', 'Jurnal efektif', formatRp(journalMetrics.cashInflow)],
              ['Arus Kas Keluar', 'Jurnal efektif', formatRp(journalMetrics.cashOutflow)],
              ['Arus Kas Bersih', `${journalSummary.voucherCount} voucher efektif`, formatRp(journalMetrics.netCashflow)],
              ['Total Debit Neraca Saldo', journalSummary.isBalanced ? 'SEIMBANG' : 'SELISIH', formatRp(journalSummary.totalDebit)],
              ['Total Kredit Neraca Saldo', journalSummary.isBalanced ? 'SEIMBANG' : 'SELISIH', formatRp(journalSummary.totalCredit)],
            ],
          },
        ],
      })
    );
  };

  // Filtered lists
  const filteredMutations = useMemo(() => {
    const q = treasurySearch.trim().toLowerCase();
    return treasuryMutations.filter((m) => {
      if (treasuryTypeFilter !== 'ALL' && m.type !== treasuryTypeFilter) return false;
      if (!q) return true;
      return (
        m.description.toLowerCase().includes(q) ||
        m.reference.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [treasuryMutations, treasurySearch, treasuryTypeFilter]);

  const sortedCoaAccounts = useMemo(
    () => [...coaAccounts].sort((a, b) => a.code.localeCompare(b.code)),
    [coaAccounts]
  );

  const filteredJournals = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    return allJournals.filter((j) => {
      if (journalSourceFilter !== 'ALL' && j.source !== journalSourceFilter) return false;
      if (journalDateFrom && j.date < journalDateFrom) return false;
      if (journalDateTo && j.date > journalDateTo) return false;
      if (!q) return true;
      return (
        j.voucherNumber.toLowerCase().includes(q) ||
        j.description.toLowerCase().includes(q) ||
        j.reference.toLowerCase().includes(q) ||
        JOURNAL_SOURCE_LABELS[j.source].toLowerCase().includes(q) ||
        j.lines.some((l) => l.accountCode.toLowerCase().includes(q) || l.accountName.toLowerCase().includes(q))
      );
    });
  }, [allJournals, journalSearch, journalSourceFilter, journalDateFrom, journalDateTo]);

  const handleExportTreasuryCsv = () => {
    const rows = filteredMutations.map((m) => {
      const acc = treasuryAccounts.find((a) => a.id === m.accountId);
      const target = treasuryAccounts.find((a) => a.id === m.targetAccountId);
      return [
        m.date,
        m.reference,
        m.type,
        m.category,
        `${acc?.name || '-'}${target ? ` -> ${target.name}` : ''}`,
        m.description,
        m.type === 'KELUAR' ? -Math.round(m.amount) : Math.round(m.amount),
      ];
    });
    exportCsv(
      `OmniFlow_MutasiKasBank_${treasuryTypeFilter}_${currentMonthIso()}.csv`,
      ['Tanggal', 'Referensi', 'Jenis', 'Kategori', 'Rekening', 'Keterangan', 'Nominal (Rp)'],
      rows
    );
    appendAudit('EXPORT_TREASURY_CSV', 'Kas & Bank', `Export ${filteredMutations.length} mutasi Kas & Bank ke CSV`);
    notify(`Export CSV mutasi Kas & Bank selesai (${filteredMutations.length} baris).`);
  };

  const handlePrintTreasuryPdf = () => {
    setPrintReport(
      createPdfReportPayload({
        orientation: 'landscape',
        title: 'LAPORAN KAS & BANK (TREASURY)',
        subtitle: `Filter Jenis: ${treasuryTypeFilter === 'ALL' ? 'Semua Jenis' : treasuryTypeFilter}`,
        periodLabel: activeReportPeriodLabel,
        summaryItems: [
          { label: 'Total Saldo Kas & Bank', value: formatRp(treasuryBalances.totalBalance) },
          { label: 'Total Mutasi Masuk', value: formatRp(treasuryBalances.totalInflow) },
          { label: 'Total Mutasi Keluar', value: formatRp(treasuryBalances.totalOutflow) },
          { label: 'Jumlah Rekening', value: `${treasuryAccounts.length} Akun` },
        ],
        sections: [
          {
            title: 'Daftar Rekening Kas & Bank Terdaftar',
            columns: [
              { label: 'Nama Rekening', align: 'left' },
              { label: 'Tipe', align: 'center', width: '90px' },
              { label: 'No. Rekening', align: 'left' },
              { label: 'Saldo Akhir (Rp)', align: 'right', width: '150px' },
            ],
            rows: treasuryAccounts.map((acc) => [
              acc.name,
              acc.type.replace('_', ' '),
              `${acc.accountNumber} (${acc.holderName})`,
              formatRp(treasuryBalances.balanceMap[acc.id] ?? 0),
            ]),
            emptyText: 'Belum ada rekening kas atau bank terdaftar (Rp 0).',
          },
          {
            title: 'Riwayat Mutasi Kas & Bank',
            columns: [
              { label: 'Tanggal', align: 'center', width: '80px' },
              { label: 'Referensi', align: 'left', width: '100px' },
              { label: 'Jenis', align: 'center', width: '70px' },
              { label: 'Rekening', align: 'left' },
              { label: 'Keterangan', align: 'left' },
              { label: 'Nominal (Rp)', align: 'right', width: '120px' },
            ],
            rows: filteredMutations.map((m) => {
              const acc = treasuryAccounts.find((a) => a.id === m.accountId);
              const target = treasuryAccounts.find((a) => a.id === m.targetAccountId);
              return [
                m.date,
                m.reference,
                m.type,
                `${acc?.name || '-'}${target ? ` → ${target.name}` : ''}`,
                m.description,
                `${m.type === 'KELUAR' ? '-' : '+'}${formatRp(m.amount)}`,
              ];
            }),
            emptyText: 'Belum ada mutasi kas/bank sesuai filter (Rp 0).',
          },
        ],
      })
    );
  };

  const handleExportJournalsCsv = () => {
    const rows: Array<Array<string | number>> = [];
    filteredJournals.forEach((j) => {
      const statusLabel = j.isAuto
        ? 'OTOMATIS (EFEKTIF)'
        : j.approvalStatus === 'DISETUJUI_MANAGER'
        ? 'DISETUJUI MANAGER'
        : j.approvalStatus === 'DITOLAK_MANAGER'
        ? 'DITOLAK MANAGER'
        : 'MENUNGGU APPROVAL MANAGER';
      j.lines.forEach((l) => {
        rows.push([
          j.voucherNumber,
          j.date,
          j.isAuto ? 'AUTO' : 'MANUAL',
          JOURNAL_SOURCE_LABELS[j.source],
          statusLabel,
          j.reference,
          j.description,
          l.accountCode,
          l.accountName,
          Number(l.debit) || 0,
          Number(l.credit) || 0,
        ]);
      });
    });
    const rangeTag = journalDateFrom || journalDateTo ? `${journalDateFrom || 'Awal'}_${journalDateTo || todayIso()}` : currentMonthIso();
    exportCsv(
      `OmniFlow_JurnalUmum_${rangeTag}.csv`,
      [
        'Voucher',
        'Tanggal',
        'Jenis',
        'Sumber',
        'Status Approval',
        'Referensi',
        'Uraian',
        'Kode Akun',
        'Nama Akun',
        'Debit',
        'Kredit',
      ],
      rows
    );
    appendAudit(
      'EXPORT_JURNAL_CSV',
      'Jurnal Umum',
      `Export ${filteredJournals.length} voucher jurnal ke CSV (Filter: ${journalDateFrom || 'Semua'} s/d ${journalDateTo || 'Semua'})`
    );
    notify(`Export CSV selesai (${filteredJournals.length} voucher jurnal).`);
  };

  const handlePrintJournalsPdf = () => {
    const periodText =
      journalDateFrom || journalDateTo
        ? `${journalDateFrom || 'Awal'} s/d ${journalDateTo || 'Sekarang'}`
        : 'Semua Periode';
    const totalD = filteredJournals.reduce((s, j) => s + j.totalDebit, 0);
    const totalC = filteredJournals.reduce((s, j) => s + j.totalCredit, 0);
    setPrintReport(
      createPdfReportPayload({
        orientation: 'landscape',
        title: 'LAPORAN BUKU JURNAL UMUM (DOUBLE-ENTRY)',
        subtitle: `Filter Sumber: ${journalSourceFilter === 'ALL' ? 'Semua Sumber' : JOURNAL_SOURCE_LABELS[journalSourceFilter]}`,
        periodLabel: periodText,
        summaryItems: [
          { label: 'Jumlah Voucher', value: `${filteredJournals.length} Voucher` },
          { label: 'Total Debit', value: formatRp(totalD) },
          { label: 'Total Kredit', value: formatRp(totalC) },
          { label: 'Status Balance', value: Math.abs(totalD - totalC) < 0.01 ? 'SEIMBANG' : `Selisih ${formatRp(totalD - totalC)}` },
        ],
        sections: [
          {
            title: 'Daftar Transaksi Jurnal Umum',
            columns: [
              { label: 'Tanggal & Voucher', align: 'left', width: '105px' },
              { label: 'Sumber / Status', align: 'left', width: '95px' },
              { label: 'Uraian & Referensi', align: 'left' },
              { label: 'Rincian Akun', align: 'left' },
              { label: 'Debit (Rp)', align: 'right', width: '95px' },
              { label: 'Kredit (Rp)', align: 'right', width: '95px' },
            ],
            rows: filteredJournals.map((j) => {
              const statusText = j.isAuto
                ? 'AUTO (EFEKTIF)'
                : j.approvalStatus === 'DISETUJUI_MANAGER'
                ? 'DISETUJUI'
                : j.approvalStatus === 'DITOLAK_MANAGER'
                ? 'DITOLAK'
                : 'PENDING MANAGER';
              return [
                `${j.date}\n${j.voucherNumber}`,
                `${JOURNAL_SOURCE_LABELS[j.source]}\n(${statusText})`,
                `${j.description} [Ref: ${j.reference}]`,
                j.lines
                  .map((l) => `${l.accountCode} ${l.accountName} (${l.debit > 0 ? `D ${formatRp(l.debit)}` : `K ${formatRp(l.credit)}`})`)
                  .join('; '),
                formatRp(j.totalDebit),
                formatRp(j.totalCredit),
              ];
            }),
            emptyText: 'Belum ada jurnal tercatat sesuai filter (Total Debit Rp 0 / Total Kredit Rp 0).',
            footerRow: ['TOTAL', '', `${filteredJournals.length} Voucher`, '', formatRp(totalD), formatRp(totalC)],
          },
        ],
      })
    );
  };

  const activeLedgerCode = selectedLedgerCode || sortedCoaAccounts[0]?.code || '';

  const generalLedgerData = useMemo(() => {
    const account = sortedCoaAccounts.find((a) => a.code === activeLedgerCode) || null;
    if (!account) {
      return {
        account: null,
        openingBalance: 0,
        rows: [] as Array<{
          key: string;
          date: string;
          voucherNumber: string;
          source: JournalSourceModule;
          isAuto: boolean;
          reference: string;
          description: string;
          debit: number;
          credit: number;
          runningBalance: number;
        }>,
        totalDebit: 0,
        totalCredit: 0,
        closingBalance: 0,
      };
    }

    const chronological = [...effectiveJournals].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

    const isDebitNormal = account.normalBalance === 'DEBIT';
    let openingBalance = Number(account.openingBalance) || 0;
    const rows: Array<{
      key: string;
      date: string;
      voucherNumber: string;
      source: JournalSourceModule;
      isAuto: boolean;
      reference: string;
      description: string;
      debit: number;
      credit: number;
      runningBalance: number;
    }> = [];
    let runningBalance = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;

    chronological.forEach((j) => {
      j.lines.forEach((l, idx) => {
        if (l.accountCode !== account.code) return;
        const dr = Number(l.debit) || 0;
        const cr = Number(l.credit) || 0;
        if (dr === 0 && cr === 0) return;

        // Roll earlier entries into Saldo Awal when Dari Tanggal filter is set
        if (journalDateFrom && j.date < journalDateFrom) {
          openingBalance += isDebitNormal ? dr - cr : cr - dr;
          runningBalance = openingBalance;
          return;
        }
        if (journalDateTo && j.date > journalDateTo) return;

        totalDebit += dr;
        totalCredit += cr;
        runningBalance += isDebitNormal ? dr - cr : cr - dr;
        rows.push({
          key: `${j.id}-${idx}`,
          date: j.date,
          voucherNumber: j.voucherNumber,
          source: j.source,
          isAuto: Boolean(j.isAuto),
          reference: j.reference,
          description: j.description,
          debit: dr,
          credit: cr,
          runningBalance,
        });
      });
    });

    return {
      account,
      openingBalance,
      rows,
      totalDebit,
      totalCredit,
      closingBalance: runningBalance,
    };
  }, [sortedCoaAccounts, activeLedgerCode, effectiveJournals, journalDateFrom, journalDateTo]);

  const filteredCoa = useMemo(() => {
    const q = coaSearch.trim().toLowerCase();
    return coaAccounts.filter((a) => {
      if (coaCategoryFilter !== 'ALL' && a.category !== coaCategoryFilter) return false;
      if (!q) return true;
      return (
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q)
      );
    });
  }, [coaAccounts, coaSearch, coaCategoryFilter]);

  // Handlers for PettyCashPanel wired to OmniFlowContext
  const handleUpdatePettyCash = (items: PettyCashItem[]) => {
    dispatch({ type: 'SET_PETTY_CASH_LIST', payload: items });
    appendAudit('AJUKAN_KAS_KECIL', 'Kas & Bank', `Memperbarui pengajuan kas kecil (${items.length} catatan) — menunggu approval Manager.`);
    notify('Pengajuan Kas Kecil disimpan — MENUNGGU APPROVAL MANAGER.');
  };

  const handleUpdatePettyCashPlafon = (newPlafon: number) => {
    dispatch({ type: 'SET_PETTY_CASH_PLAFON', payload: newPlafon });
    appendAudit('UBAH_PLAFON_KAS', 'Kas & Bank', `Plafon kas kecil diubah menjadi ${formatRp(newPlafon)}.`);
    notify(`Plafon Kas Kecil diperbarui ke ${formatRp(newPlafon)}.`);
  };

  // Read-only KPI & Cashflow strictly derived from Double-Entry Journal (allJournals)
  const journalMetrics = useMemo(() => {
    let revenue = 0;
    let revenueAdj = 0;
    let hpp = 0;
    let opex = 0;
    let fleetTaxMaintOpex = 0;
    let fleetFuelDistOpex = 0;
    let cashInflow = 0;
    let cashOutflow = 0;
    let cashBalance = 0;
    let arBalance = 0;
    let inventoryBalance = 0;
    let apBalance = 0;
    let otherLiabilities = 0;
    let paidInCapital = 0;
    let retainedEarnings = 0;
    let prive = 0;

    let inflowTunai = 0;
    let inflowBank = 0;
    let inflowQris = 0;
    let inflowAr = 0;
    let outflowPetty = 0;
    let outflowOther = 0;

    effectiveJournals.forEach((j) => {
      if (!matchesReportPeriod(j.date)) return;
      j.lines.forEach((l) => {
        const code = l.accountCode.trim();
        const dr = Number(l.debit) || 0;
        const cr = Number(l.credit) || 0;

        if (code.startsWith('4')) {
          revenue += cr - dr;
          if (j.source === 'MANUAL' || j.source === 'CREDIT_NOTE') {
            revenueAdj += cr - dr;
          }
        } else if (code.startsWith('5')) {
          hpp += dr - cr;
        } else if (code.startsWith('6')) {
          opex += dr - cr;
          if (code === '6106') {
            fleetTaxMaintOpex += dr - cr;
          } else if (code === '6102' && j.source !== 'PETTY_CASH') {
            fleetFuelDistOpex += dr - cr;
          }
        }

        if (code === '1101' || code === '1102' || code === '1103') {
          cashBalance += dr - cr;
          cashInflow += dr;
          cashOutflow += cr;
          if (dr > 0) {
            if (j.source === 'AR_PAYMENT') inflowAr += dr;
            else if (code === '1101') inflowTunai += dr;
            else if (code === '1103') inflowQris += dr;
            else inflowBank += dr;
          }
          if (cr > 0) {
            if (j.source === 'PETTY_CASH') outflowPetty += cr;
            else outflowOther += cr;
          }
        } else if (code === '1201' || code === '1202') {
          arBalance += dr - cr;
        } else if (code === '1301') {
          inventoryBalance += dr - cr;
        } else if (code === '2101') {
          apBalance += cr - dr;
        } else if (code.startsWith('2')) {
          otherLiabilities += cr - dr;
        } else if (code === '3101') {
          paidInCapital += cr - dr;
        } else if (code === '3201') {
          retainedEarnings += cr - dr;
        } else if (code === '3301') {
          prive += dr - cr;
        }
      });
    });

    const grossProfit = revenue - hpp;
    const netProfit = grossProfit - opex;
    const grossMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
    const netMarginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;
    const netCashflow = cashInflow - cashOutflow;
    const totalAssets = cashBalance + arBalance + inventoryBalance;
    const totalLiabilities = apBalance + otherLiabilities;
    const totalEquity = paidInCapital + retainedEarnings - prive + netProfit;

    return {
      revenue,
      revenueAdj,
      hpp,
      opex,
      fleetTaxMaintOpex,
      fleetFuelDistOpex,
      grossProfit,
      netProfit,
      grossMarginPct,
      netMarginPct,
      cashInflow,
      cashOutflow,
      netCashflow,
      inflowTunai,
      inflowBank,
      inflowQris,
      inflowAr,
      outflowPetty,
      outflowOther,
      cashBalance,
      arBalance,
      inventoryBalance,
      apBalance,
      otherLiabilities,
      paidInCapital,
      retainedEarnings,
      prive,
      totalAssets,
      totalLiabilities,
      totalEquity,
      isBalanceSheetBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 1,
    };
  }, [effectiveJournals, reportPeriod]);

  // Generic B2B report payload for FinancialReportPanel (Tab 5)
  const financialReportData = useMemo<FinancialReportData>(() => {
    const approvedPetty = pettyCashList.filter(
      (pc) => pc.status === 'DISETUJUI' && matchesReportPeriod(pc.date)
    );
    const pettyBreakdown = {
      fuelCost: 0,
      driverMealCost: 0,
      suppliesCost: 0,
      repairCost: 0,
      maintenanceCost: 0,
      othersCost: 0,
      totalPettyCash: 0,
    };
    approvedPetty.forEach((pc) => {
      const amt = Number(pc.amount) || 0;
      pettyBreakdown.totalPettyCash += amt;
      const cat = (pc.category || '').toLowerCase();
      if (cat.includes('bbm')) pettyBreakdown.fuelCost += amt;
      else if (cat.includes('makan') || cat.includes('jalan')) pettyBreakdown.driverMealCost += amt;
      else if (cat.includes('perlengkapan')) pettyBreakdown.suppliesCost += amt;
      else if (cat.includes('ban') || cat.includes('servis')) pettyBreakdown.repairCost += amt;
      else if (cat.includes('maintenance') || cat.includes('pemeliharaan')) pettyBreakdown.maintenanceCost += amt;
      else pettyBreakdown.othersCost += amt;
    });

    const totalRevenue =
      journalMetrics.revenue !== 0 || effectiveJournals.length > 0
        ? journalMetrics.revenue
        : coreMetrics.totalRevenue;
    const totalHpp =
      journalMetrics.hpp !== 0 || effectiveJournals.length > 0
        ? journalMetrics.hpp
        : coreMetrics.totalHpp;
    const revenuePrimary = Math.max(0, totalRevenue - journalMetrics.revenueAdj);
    const grossProfit = totalRevenue - totalHpp;
    const fleetTaxMaintenanceCost = journalMetrics.fleetTaxMaintOpex;
    const fleetFuelDistributionCost = journalMetrics.fleetFuelDistOpex;
    const overheadCost = Math.max(
      0,
      journalMetrics.opex - pettyBreakdown.totalPettyCash - fleetTaxMaintenanceCost - fleetFuelDistributionCost
    );
    const totalOpex =
      coreMetrics.salaryExpense +
      pettyBreakdown.totalPettyCash +
      fleetTaxMaintenanceCost +
      fleetFuelDistributionCost +
      overheadCost;
    const netProfit = grossProfit - totalOpex;

    const currentReceivables = coreMetrics.activeArList
      .filter((r) => safeParseDateDaysAgo(r.transactionDate || r.dueDate) <= 14)
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

    const cashAndBank =
      treasuryBalances.totalBalance !== 0 ? treasuryBalances.totalBalance : journalMetrics.cashBalance;
    const receivables =
      coreMetrics.totalArOutstanding !== 0 ? coreMetrics.totalArOutstanding : journalMetrics.arBalance;
    const inventory =
      coreMetrics.inventoryValue !== 0 ? coreMetrics.inventoryValue : journalMetrics.inventoryBalance;
    const totalAssets = cashAndBank + receivables + inventory;
    const payables =
      coreMetrics.totalApOutstanding !== 0 ? coreMetrics.totalApOutstanding : journalMetrics.apBalance;
    const otherLiabilities = journalMetrics.otherLiabilities;
    const totalLiabilities = payables + otherLiabilities;
    const totalEquity = totalAssets - totalLiabilities;

    const paidPoApBills = manualApBills
      .filter((b) => !b.fleetLink)
      .reduce((s, b) => s + (Number(b.paidAmount) || 0), 0);
    const totalCashInflow = journalMetrics.cashInflow + treasuryBalances.totalInflow;
    const totalCashOutflow =
      journalMetrics.cashOutflow +
      treasuryBalances.totalOutflow +
      paidPoApBills;

    return {
      revenuePrimary,
      revenueSecondary: 0,
      revenueAdjustment: journalMetrics.revenueAdj,
      totalRevenue,
      hppPrimary: totalHpp,
      hppSecondary: 0,
      totalHpp,
      grossProfit,
      grossMarginPct: totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0,
      salesCommissionCost: coreMetrics.salaryExpense,
      fleetTaxMaintenanceCost,
      fleetFuelDistributionCost,
      pettyCashBreakdown: pettyBreakdown,
      overheadCost,
      journalExpenseAdj: 0,
      totalOpex,
      netProfit,
      netMarginPct: totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0,
      cashInflowCash: journalMetrics.inflowTunai,
      cashInflowTransfer: journalMetrics.inflowBank + treasuryBalances.totalInflow,
      cashInflowQris: journalMetrics.inflowQris,
      cashInflowReceivables: journalMetrics.inflowAr,
      totalCashInflow,
      cashOutflowPettyCash: journalMetrics.outflowPetty || pettyBreakdown.totalPettyCash,
      cashOutflowCommission: coreMetrics.salaryExpense,
      cashOutflowPoProcurement: paidPoApBills,
      cashOutflowOther: journalMetrics.outflowOther + treasuryBalances.totalOutflow,
      totalCashOutflow,
      netCashflow: totalCashInflow - totalCashOutflow,
      balanceSheet: {
        cashAndBank,
        receivables,
        inventory,
        totalAssets,
        payables,
        otherLiabilities,
        totalLiabilities,
        paidInCapital: journalMetrics.paidInCapital,
        retainedEarnings: journalMetrics.retainedEarnings,
        currentNetProfit: netProfit,
        totalEquity,
        isBalanced: Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 1,
      },
      currentReceivables,
      overdueReceivables: coreMetrics.overdueAr,
      totalReceivables: coreMetrics.totalArOutstanding,
      collectibilityRatioPct: coreMetrics.collectibilityPct,
      receivablesList: coreMetrics.activeArList,
    };
  }, [journalMetrics, effectiveJournals.length, coreMetrics, pettyCashList, treasuryBalances, manualApBills]);

  // Combined Micro Audit Log (manual finance logs + double-entry journal entries)
  const microAuditLogs = useMemo(() => {
    const manualItems = auditLogs.map((l) => {
      const isoMatch = l.id.match(/AUD-(\d+)/);
      const isoDate = isoMatch ? new Date(Number(isoMatch[1])).toISOString().slice(0, 10) : todayIso();
      return {
        id: l.id,
        date: isoDate,
        period: isoDate.slice(0, 7),
        timestamp: l.timestamp,
        action: l.action,
        module: l.module,
        detail: l.detail,
        sourceType: 'AUDIT' as const,
      };
    });

    const journalItems = allJournals.map((j) => ({
      id: `JLOG-${j.id}`,
      date: j.date,
      period: j.date.slice(0, 7),
      timestamp: j.date,
      action: j.isAuto ? `AUTO_${j.source}` : 'MANUAL_JURNAL',
      module: JOURNAL_SOURCE_LABELS[j.source],
      detail: `${j.voucherNumber} • ${j.description} (D=K ${formatRp(j.totalDebit)})`,
      sourceType: j.isAuto ? ('AUTO' as const) : ('MANUAL' as const),
    }));

    const combined = [...manualItems, ...journalItems];
    const q = auditSearch.trim().toLowerCase();
    return combined.filter((item) => {
      if (auditPeriodFilter && item.period !== auditPeriodFilter) return false;
      if (!q) return true;
      return (
        item.action.toLowerCase().includes(q) ||
        item.module.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, allJournals, auditPeriodFilter, auditSearch]);

  const filteredClosedPeriods = useMemo(() => {
    if (!auditPeriodFilter) return closedPeriods;
    return closedPeriods.filter((p) => p.period === auditPeriodFilter);
  }, [closedPeriods, auditPeriodFilter]);

  const handleExportLedgerCsv = () => {
    const acc = generalLedgerData.account;
    const rows: Array<Array<string | number>> = [
      [
        journalDateFrom || '-',
        'SALDO AWAL',
        '-',
        '-',
        `Saldo awal akun ${acc?.code || ''} ${acc?.name || ''}`,
        0,
        0,
        Math.round(generalLedgerData.openingBalance),
      ],
      ...generalLedgerData.rows.map((r) => [
        r.date,
        r.voucherNumber,
        JOURNAL_SOURCE_LABELS[r.source],
        r.reference,
        r.description,
        Math.round(r.debit),
        Math.round(r.credit),
        Math.round(r.runningBalance),
      ]),
    ];
    const rangeTag = journalDateFrom || journalDateTo ? `${journalDateFrom || 'Awal'}_${journalDateTo || todayIso()}` : currentMonthIso();
    exportCsv(
      `OmniFlow_BukuBesar_${acc?.code || 'Akun'}_${rangeTag}.csv`,
      ['Tanggal', 'Voucher', 'Sumber', 'Referensi', 'Uraian', 'Debit (Rp)', 'Kredit (Rp)', 'Saldo Berjalan (Rp)'],
      rows
    );
    appendAudit('EXPORT_BUKU_BESAR_CSV', 'Buku Besar', `Export Buku Besar akun ${acc?.code || '-'} ke CSV`);
    notify(`Export CSV Buku Besar ${acc?.code || ''} selesai.`);
  };

  const handlePrintLedgerPdf = () => {
    const acc = generalLedgerData.account;
    const periodText =
      journalDateFrom || journalDateTo
        ? `${journalDateFrom || 'Awal'} s/d ${journalDateTo || 'Sekarang'}`
        : 'Semua Periode';
    setPrintReport(
      createPdfReportPayload({
        orientation: 'landscape',
        title: 'LAPORAN BUKU BESAR (GENERAL LEDGER)',
        subtitle: acc
          ? `Akun: ${acc.code} — ${acc.name} (Saldo Normal: ${acc.normalBalance})`
          : 'Pilih Akun COA',
        periodLabel: periodText,
        summaryItems: [
          { label: 'Saldo Awal', value: formatRp(generalLedgerData.openingBalance) },
          { label: 'Total Mutasi Debit', value: formatRp(generalLedgerData.totalDebit) },
          { label: 'Total Mutasi Kredit', value: formatRp(generalLedgerData.totalCredit) },
          { label: 'Saldo Akhir', value: formatRp(generalLedgerData.closingBalance) },
        ],
        sections: [
          {
            title: acc ? `Mutasi Akun ${acc.code} — ${acc.name}` : 'Mutasi Akun',
            columns: [
              { label: 'Tanggal', align: 'center', width: '78px' },
              { label: 'Voucher & Sumber', align: 'left', width: '115px' },
              { label: 'Uraian', align: 'left' },
              { label: 'Debit (Rp)', align: 'right', width: '95px' },
              { label: 'Kredit (Rp)', align: 'right', width: '95px' },
              { label: 'Saldo Berjalan', align: 'right', width: '105px' },
            ],
            rows: [
              [
                journalDateFrom || '-',
                'SALDO AWAL',
                `Saldo pembuka akun ${acc?.code || ''}`,
                '-',
                '-',
                formatRp(generalLedgerData.openingBalance),
              ],
              ...generalLedgerData.rows.map((r) => [
                r.date,
                `${r.voucherNumber} (${r.isAuto ? 'AUTO' : 'MANUAL'})`,
                `${r.description} [Ref: ${r.reference}]`,
                r.debit > 0 ? formatRp(r.debit) : '-',
                r.credit > 0 ? formatRp(r.credit) : '-',
                formatRp(r.runningBalance),
              ]),
            ],
            footerRow: [
              'TOTAL',
              `${generalLedgerData.rows.length} Mutasi`,
              'Saldo Akhir Berjalan',
              formatRp(generalLedgerData.totalDebit),
              formatRp(generalLedgerData.totalCredit),
              formatRp(generalLedgerData.closingBalance),
            ],
          },
        ],
      })
    );
  };

  const handleExportCoaCsv = () => {
    const rows = filteredCoa.map((a) => {
      const mov = coaLedgerMap[a.code] || { debit: 0, credit: 0 };
      const endingBalance =
        a.normalBalance === 'DEBIT'
          ? a.openingBalance + mov.debit - mov.credit
          : a.openingBalance + mov.credit - mov.debit;
      return [
        a.code,
        a.name,
        COA_CLASS_META[a.category].label,
        a.normalBalance,
        Math.round(a.openingBalance),
        Math.round(mov.debit),
        Math.round(mov.credit),
        Math.round(endingBalance),
        a.description || '',
      ];
    });
    exportCsv(
      `OmniFlow_BaganAkunCOA_${currentMonthIso()}.csv`,
      ['Kode Akun', 'Nama Akun', 'Kategori', 'Saldo Normal', 'Saldo Awal (Rp)', 'Mutasi Debit (Rp)', 'Mutasi Kredit (Rp)', 'Saldo Akhir (Rp)', 'Keterangan'],
      rows
    );
    appendAudit('EXPORT_COA_CSV', 'Bagan Akun (COA)', `Export ${filteredCoa.length} akun COA ke CSV`);
    notify(`Export CSV Bagan Akun (COA) selesai (${filteredCoa.length} akun).`);
  };

  const handlePrintCoaPdf = () => {
    setPrintReport(
      createPdfReportPayload({
        orientation: 'portrait',
        title: 'BAGAN AKUN (CHART OF ACCOUNTS)',
        subtitle: `Filter Kategori: ${coaCategoryFilter === 'ALL' ? 'Semua Kategori' : COA_CLASS_META[coaCategoryFilter].label}`,
        periodLabel: activeReportPeriodLabel,
        summaryItems: [
          { label: 'Total Akun Ditampilkan', value: `${filteredCoa.length} Akun` },
          { label: 'Aset (1xxx)', value: `${coaAccounts.filter((a) => a.category === 'ASET').length} Akun` },
          { label: 'Kewajiban & Ekuitas', value: `${coaAccounts.filter((a) => a.category === 'KEWAJIBAN' || a.category === 'EKUITAS').length} Akun` },
          { label: 'Pendapatan / HPP / OPEX', value: `${coaAccounts.filter((a) => a.category === 'PENDAPATAN' || a.category === 'HPP' || a.category === 'BEBAN_OPEX').length} Akun` },
        ],
        sections: [
          {
            title: 'Daftar Akun & Saldo Efektif (Dari Jurnal Disetujui / AUTO)',
            columns: [
              { label: 'Kode', align: 'center', width: '62px' },
              { label: 'Nama Akun', align: 'left' },
              { label: 'Kategori', align: 'center', width: '85px' },
              { label: 'Normal', align: 'center', width: '58px' },
              { label: 'Saldo Awal', align: 'right', width: '95px' },
              { label: 'Mutasi Debit', align: 'right', width: '95px' },
              { label: 'Mutasi Kredit', align: 'right', width: '95px' },
              { label: 'Saldo Akhir', align: 'right', width: '100px' },
            ],
            rows: filteredCoa.map((a) => {
              const mov = coaLedgerMap[a.code] || { debit: 0, credit: 0 };
              const endingBalance =
                a.normalBalance === 'DEBIT'
                  ? a.openingBalance + mov.debit - mov.credit
                  : a.openingBalance + mov.credit - mov.debit;
              return [
                a.code,
                a.name,
                COA_CLASS_META[a.category].label,
                a.normalBalance,
                formatRp(a.openingBalance),
                formatRp(mov.debit),
                formatRp(mov.credit),
                formatRp(endingBalance),
              ];
            }),
            emptyText: 'Belum ada akun COA sesuai filter.',
          },
        ],
      })
    );
  };

  const handleExportApArCsv = () => {
    const rows: Array<Array<string | number>> = [];
    if (apArFilter === 'ALL' || apArFilter === 'AR') {
      coreMetrics.activeArList.forEach((r) => {
        rows.push([
          'PIUTANG (AR)',
          r.orderId || r.id,
          r.customerName,
          r.dueDate || '-',
          'TERBUKA',
          Math.round(Number(r.amount) || 0),
        ]);
      });
    }
    if (apArFilter === 'ALL' || apArFilter === 'AP' || apArFilter === 'FLEET') {
      const targetPayables =
        apArFilter === 'FLEET'
          ? coreMetrics.allPayables.filter((b) => 'fleetLink' in b && Boolean(b.fleetLink))
          : coreMetrics.allPayables;
      targetPayables.forEach((b) => {
        const fl = 'fleetLink' in b ? b.fleetLink : undefined;
        rows.push([
          fl ? fl.coaLabel : 'HUTANG (AP)',
          b.billNumber,
          b.supplierName,
          b.dueDate || '-',
          b.remaining <= 0 ? 'LUNAS' : 'isDraft' in b && b.isDraft ? 'DRAFT BEBAN' : 'TERBUKA',
          Math.round(Number(b.remaining <= 0 ? b.amount : b.remaining) || 0),
        ]);
      });
    }
    exportCsv(
      `OmniFlow_APAR_${apArFilter}_${currentMonthIso()}.csv`,
      ['Jenis', 'Nomor Referensi', 'Pelanggan / Supplier', 'Jatuh Tempo', 'Status', 'Sisa Saldo (Rp)'],
      rows
    );
    appendAudit('EXPORT_AP_AR_CSV', 'Hutang & Piutang', `Export CSV rekap ${apArFilter} (${rows.length} baris)`);
    notify(`Export CSV AP/AR selesai (${rows.length} baris).`);
  };

  const handlePrintApArPdf = () => {
    const sections: PdfReportPayload['sections'] = [];
    if (apArFilter === 'ALL' || apArFilter === 'AR') {
      sections.push({
        title: `Daftar Piutang Usaha / AR (${coreMetrics.activeArList.length})`,
        columns: [
          { label: 'ID / Order', align: 'left', width: '115px' },
          { label: 'Pelanggan', align: 'left' },
          { label: 'Jatuh Tempo', align: 'center', width: '95px' },
          { label: 'Saldo Piutang (Rp)', align: 'right', width: '140px' },
        ],
        rows: coreMetrics.activeArList.map((r) => [
          r.orderId || r.id,
          r.customerName,
          r.dueDate || '-',
          formatRp(r.amount),
        ]),
        emptyText: 'Tidak ada piutang usaha terbuka (Rp 0).',
        footerRow: ['TOTAL PIUTANG (AR)', '', `${coreMetrics.activeArList.length} Nota`, formatRp(coreMetrics.totalArOutstanding)],
      });
    }
    if (apArFilter === 'ALL' || apArFilter === 'AP' || apArFilter === 'FLEET') {
      const targetPayables =
        apArFilter === 'FLEET'
          ? coreMetrics.allPayables.filter((b) => 'fleetLink' in b && Boolean(b.fleetLink))
          : coreMetrics.allPayables;
      const totalAmt =
        apArFilter === 'FLEET'
          ? targetPayables.reduce((s, b) => s + (b.remaining <= 0 ? b.amount : b.remaining), 0)
          : coreMetrics.totalApOutstanding;
      sections.push({
        title:
          apArFilter === 'FLEET'
            ? `Draft & Realisasi Beban Armada (${targetPayables.length})`
            : `Daftar Hutang Supplier & Beban Armada / AP (${targetPayables.length})`,
        columns: [
          { label: 'No. Tagihan', align: 'left', width: '115px' },
          { label: 'Supplier / Armada & Pos', align: 'left' },
          { label: 'Jatuh Tempo', align: 'center', width: '95px' },
          { label: 'Nominal / Sisa (Rp)', align: 'right', width: '140px' },
        ],
        rows: targetPayables.map((b) => [
          b.billNumber,
          `${b.supplierName} — ${b.description}`,
          b.dueDate || '-',
          formatRp(b.remaining <= 0 ? b.amount : b.remaining),
        ]),
        emptyText:
          apArFilter === 'FLEET'
            ? 'Belum ada draft atau beban armada.'
            : 'Tidak ada hutang supplier terbuka (Rp 0).',
        footerRow: [
          apArFilter === 'FLEET' ? 'TOTAL BEBAN ARMADA' : 'TOTAL HUTANG (AP)',
          '',
          `${targetPayables.length} Tagihan`,
          formatRp(totalAmt),
        ],
      });
    }
    setPrintReport(
      createPdfReportPayload({
        orientation: 'landscape',
        title: 'LAPORAN HUTANG (AP) & PIUTANG (AR)',
        subtitle: `Filter Tampilan: ${
          apArFilter === 'ALL'
            ? 'Semua (AR, AP & Armada)'
            : apArFilter === 'AR'
            ? 'Piutang Usaha (AR)'
            : apArFilter === 'AP'
            ? 'Hutang Supplier (AP)'
            : 'Beban Armada & BBM'
        }`,
        periodLabel: activeReportPeriodLabel,
        summaryItems: [
          { label: 'Total AR Belum Lunas', value: formatRp(coreMetrics.totalArOutstanding) },
          { label: 'AR Lewat Jatuh Tempo', value: formatRp(coreMetrics.overdueAr) },
          { label: 'Total AP Belum Lunas', value: formatRp(coreMetrics.totalApOutstanding) },
          { label: 'Posisi Bersih (AR - AP)', value: formatRp(coreMetrics.totalArOutstanding - coreMetrics.totalApOutstanding) },
        ],
        sections,
      })
    );
  };

  const handlePrintClosedPeriodPdf = (p: ClosedPeriodRecord) => {
    setPrintReport(
      createPdfReportPayload({
        orientation: 'portrait',
        title: 'BERITA ACARA TUTUP BUKU PERIODE',
        subtitle: `Status Periode: ${p.status}`,
        periodLabel: p.label,
        summaryItems: [
          { label: 'Status Kunci Buku', value: p.status },
          { label: 'Pendapatan Snapshot', value: formatRp(p.snapshotRevenue) },
          { label: 'Laba Bersih Snapshot', value: formatRp(p.snapshotNetProfit) },
          { label: 'Tanggal Pengajuan', value: p.closedAt || '-' },
        ],
        sections: [
          {
            title: 'Rincian Penutupan Buku Bulanan',
            columns: [
              { label: 'Parameter Pemeriksaan', align: 'left', width: '210px' },
              { label: 'Nilai / Keterangan', align: 'left' },
            ],
            rows: [
              ['Periode Tutup Buku', `${p.label} (${p.period})`],
              ['Status Persetujuan Manager', p.approvalStatus || p.status],
              ['Snapshot Total Pendapatan', formatRp(p.snapshotRevenue)],
              ['Snapshot Laba Bersih', formatRp(p.snapshotNetProfit)],
              ['Neraca Saldo Jurnal Seimbang', journalSummary.isBalanced ? 'YA — Debit = Kredit' : `TIDAK — Selisih ${formatRp(journalSummary.diff)}`],
              ['Piutang Terbuka (AR)', `${coreMetrics.activeArList.length} nota (${formatRp(coreMetrics.totalArOutstanding)})`],
              ['Hutang Terbuka (AP)', `${coreMetrics.allPayables.filter((x) => x.remaining > 0).length} tagihan (${formatRp(coreMetrics.totalApOutstanding)})`],
              ['Alasan Pengajuan (Finance)', p.notes || '-'],
              ['Disposisi / Catatan Manager', p.managerNotes || p.rejectionReason || '-'],
            ],
          },
        ],
        notes:
          'Dengan diterbitkannya Berita Acara Tutup Buku ini, seluruh saldo jurnal pada periode terkait telah diverifikasi oleh bagian Finance & Akuntansi dan diajukan/disahkan oleh Executive Manager untuk penguncian buku periode.',
      })
    );
  };

  const handleExportAuditLogsCsv = () => {
    exportCsv(
      `OmniFlow_LogAuditMikro_${auditPeriodFilter || currentMonthIso()}.csv`,
      ['Waktu', 'Aksi', 'Modul', 'Sumber', 'Rincian'],
      microAuditLogs.map((log) => [log.timestamp, log.action, log.module, log.sourceType, log.detail])
    );
    appendAudit('EXPORT_AUDIT_CSV', 'Tutup Buku & Audit', `Export ${microAuditLogs.length} log audit mikro ke CSV`);
    notify(`Export CSV Log Audit Mikro selesai (${microAuditLogs.length} log).`);
  };

  const renderIndonesianMonthPicker = (
    value: string,
    onChange: (nextYm: string) => void,
    options?: { allowEmpty?: boolean; emptyLabel?: string; className?: string }
  ) => {
    const years = buildYearOptionsId();
    const parts = value && /^\d{4}-\d{2}$/.test(value) ? value.split('-') : ['', ''];
    const currentYear = parts[0] || String(new Date().getFullYear());
    const currentMonth = parts[1] || '';

    const handleMonthChange = (m: string) => {
      if (!m) {
        onChange('');
        return;
      }
      onChange(`${currentYear}-${m}`);
    };

    const handleYearChange = (y: string) => {
      if (!y) {
        onChange('');
        return;
      }
      const m = currentMonth || String(new Date().getMonth() + 1).padStart(2, '0');
      onChange(`${y}-${m}`);
    };

    const selectCls =
      options?.className ||
      'px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900';

    return (
      <div className="flex items-center gap-1.5">
        <select
          value={currentMonth}
          onChange={(e) => handleMonthChange(e.target.value)}
          aria-label="Pilih Bulan"
          className={selectCls}
        >
          {options?.allowEmpty && <option value="">{options.emptyLabel || 'Semua Bulan'}</option>}
          {MONTH_NAMES_ID.map((name, idx) => {
            const mm = String(idx + 1).padStart(2, '0');
            return (
              <option key={mm} value={mm}>
                {name}
              </option>
            );
          })}
        </select>
        <select
          value={value ? currentYear : ''}
          onChange={(e) => handleYearChange(e.target.value)}
          aria-label="Pilih Tahun"
          className={selectCls}
        >
          {options?.allowEmpty && <option value="">Tahun</option>}
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const selectedPeriodTarget = auditPeriodFilter || currentMonthIso();
  const currentPeriodLocked = closedPeriods.some(
    (p) => p.period === selectedPeriodTarget && isClosedPeriodLocked(p)
  );

  // ---------------------------------------------------------------------------
  // RENDER
  // ---------------------------------------------------------------------------
  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-hidden [body.light-theme_&]:text-slate-900">
      {/* Compact Top Header Bar (Zero-scroll anchor) */}
      <div className="glass-panel px-3 py-2 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500/25 to-cyan-500/25 border border-emerald-400/50 text-emerald-300 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:bg-emerald-50 flex items-center justify-center shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 tracking-tight truncate">
                Finance &amp; Akuntansi
              </h2>
              <span
                className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                  currentPeriodLocked
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800'
                }`}
              >
                {currentPeriodLocked ? '🔒 PERIODE TERKUNCI' : 'BUKU TERBUKA'}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate hidden sm:block">
              Treasury, Jurnal Umum &amp; COA, Hutang/Piutang, Laporan Keuangan, serta Tutup Buku &amp; Audit
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLockSession}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-600 hover:border-rose-400 text-white font-bold force-text-white text-[11px] flex items-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-sm"
          title="Kunci sesi Finance & Akuntansi"
        >
          <Lock className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Kunci Sesi</span>
        </button>
      </div>

      {/* Horizontal Thumb-Zone Scrollable 6 Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Navigasi Finance dan Akuntansi"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 px-0.5 shrink-0 snap-x snap-mandatory touch-pan-x"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const badgeCount =
            tab.id === 'treasury'
              ? pendingCounts.pettyCashPending
              : tab.id === 'jurnal'
              ? pendingCounts.journalPending
              : tab.id === 'ap-ar'
              ? pendingCounts.apPending
              : tab.id === 'tutup-buku'
              ? pendingCounts.periodPending
              : 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`group relative min-h-[40px] px-3 py-1.5 rounded-xl border text-[11.5px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 snap-start cursor-pointer transition-all duration-200 ease-out active:scale-95 ${
                isActive
                  ? 'bg-gradient-to-r from-emerald-600 to-cyan-600 border-emerald-400/70 text-white force-text-white shadow-[0_0_14px_rgba(16,185,129,0.3)]'
                  : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:border-emerald-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-emerald-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
              {badgeCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-amber-400 text-slate-950 font-black">
                  {badgeCount}
                </span>
              )}
              <span
                aria-hidden="true"
                className={`absolute bottom-0.5 left-3 right-3 h-0.5 rounded-full bg-white/90 transition-all duration-200 ease-out origin-center ${
                  isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-35 group-hover:scale-x-75'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Scrollable Inner Content Area (Zero Outer Page Scroll) */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 pb-20 sm:pb-2">
        <div key={activeTab} className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
        {/* ==================== 1. RINGKASAN KEUANGAN (READ-ONLY DARI JURNAL) ==================== */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-3">
            {/* Read-only banner + Filter Periode + Export CSV / Cetak PDF */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Filter Periode:</span>
                </span>
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value as 'month' | 'year' | 'all')}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                >
                  <option value="all">Semua Periode</option>
                  <option value="month">Bulan Ini</option>
                  <option value="year">Tahun Ini</option>
                </select>
                <span className="font-mono text-[10px] text-emerald-400 [body.light-theme_&]:text-emerald-700 font-bold">
                  {journalSummary.voucherCount} Voucher • {journalSummary.isBalanced ? 'Debit = Kredit ✓' : `Selisih ${formatRp(journalSummary.diff)}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportSummaryCsv}
                  className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintSummaryPdf}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak PDF</span>
                </button>
              </div>
            </div>

            {/* Primary 4 Journal KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.28)] hover:shadow-[0_0_22px_rgba(16,185,129,0.45)] transition-all [body.light-theme_&]:bg-white">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Saldo Kas &amp; Bank (11xx)</span>
                  <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <div className="text-base sm:text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-1 truncate">
                  {formatRp(journalMetrics.cashBalance)}
                </div>
                <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                  Arus bersih: {formatRp(journalMetrics.netCashflow)}
                </div>
              </div>

              <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.28)] hover:shadow-[0_0_22px_rgba(6,182,212,0.45)] transition-all [body.light-theme_&]:bg-white">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Pendapatan (4xxx)</span>
                  <ArrowDownRight className="w-3.5 h-3.5 text-cyan-400" />
                </div>
                <div className="text-base sm:text-lg font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-1 truncate">
                  {formatRp(journalMetrics.revenue)}
                </div>
                <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                  Laba Kotor: {journalMetrics.grossMarginPct.toFixed(1)}%
                </div>
              </div>

              <div className="glass-panel petty-card-amber p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.28)] hover:shadow-[0_0_22px_rgba(245,158,11,0.45)] transition-all [body.light-theme_&]:bg-white">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>HPP &amp; OPEX (5xxx–6xxx)</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <div className="text-base sm:text-lg font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-1 truncate">
                  {formatRp(journalMetrics.hpp + journalMetrics.opex)}
                </div>
                <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                  HPP: {formatRp(journalMetrics.hpp)}
                </div>
              </div>

              <div className="glass-panel petty-card-rose p-3 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.28)] hover:shadow-[0_0_22px_rgba(244,63,94,0.45)] transition-all [body.light-theme_&]:bg-white">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Laba Bersih (Jurnal)</span>
                  <TrendingUp className="w-3.5 h-3.5 text-rose-400" />
                </div>
                <div
                  className={`text-base sm:text-lg font-black font-mono mt-1 truncate ${
                    journalMetrics.netProfit >= 0
                      ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700'
                      : 'text-rose-400 [body.light-theme_&]:text-rose-700'
                  }`}
                >
                  {formatRp(journalMetrics.netProfit)}
                </div>
                <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                  Margin: {journalMetrics.netMarginPct.toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Cashflow Read-Only Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.25)] hover:shadow-[0_0_20px_rgba(16,185,129,0.4)] transition-all [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-bold uppercase text-emerald-400 [body.light-theme_&]:text-emerald-700">
                  Arus Kas Masuk (Debit 11xx)
                </span>
                <div className="text-base font-black font-mono text-white [body.light-theme_&]:text-slate-900 mt-0.5">
                  {formatRp(journalMetrics.cashInflow)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-1">
                  Tunai {formatRp(journalMetrics.inflowTunai)} • Bank/QRIS {formatRp(journalMetrics.inflowBank + journalMetrics.inflowQris)} • AR {formatRp(journalMetrics.inflowAr)}
                </div>
              </div>
              <div className="glass-panel petty-card-rose p-3 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.25)] hover:shadow-[0_0_20px_rgba(244,63,94,0.4)] transition-all [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-bold uppercase text-rose-400 [body.light-theme_&]:text-rose-700">
                  Arus Kas Keluar (Kredit 11xx)
                </span>
                <div className="text-base font-black font-mono text-white [body.light-theme_&]:text-slate-900 mt-0.5">
                  {formatRp(journalMetrics.cashOutflow)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-1">
                  Kas Kecil {formatRp(journalMetrics.outflowPetty)} • Lainnya {formatRp(journalMetrics.outflowOther)}
                </div>
              </div>
              <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.25)] hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-bold uppercase text-cyan-400 [body.light-theme_&]:text-cyan-700">
                  Posisi AR / AP / Persediaan (Jurnal)
                </span>
                <div className="text-xs font-black font-mono text-white [body.light-theme_&]:text-slate-900 mt-1 space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">AR (12xx):</span>
                    <span>{formatRp(journalMetrics.arBalance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">AP (2101):</span>
                    <span className="text-amber-400 [body.light-theme_&]:text-amber-700">{formatRp(journalMetrics.apBalance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 font-sans">Persediaan (1301):</span>
                    <span>{formatRp(journalMetrics.inventoryBalance)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Latest Journal Activity & Quick Access */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-7 glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                    <FileBarChart2 className="w-4 h-4 text-emerald-400" />
                    <span>Aktivitas Jurnal Terbaru (Read-Only)</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('jurnal')}
                    className="text-[10.5px] font-bold text-cyan-400 hover:underline cursor-pointer"
                  >
                    Lihat Semua &rarr;
                  </button>
                </div>

                {allJournals.length === 0 ? (
                  <div className="p-3 rounded-lg bg-slate-950/50 [body.light-theme_&]:bg-slate-50 border border-dashed border-slate-700 [body.light-theme_&]:border-slate-300 text-xs text-slate-400 [body.light-theme_&]:text-slate-600">
                    Belum ada voucher jurnal tercatat. Semua saldo KPI bernilai <strong>Rp 0</strong>. Transaksi dari Sales Order, AR/QRIS/Giro, PO/GRN Gudang, Kas Kecil, dan Retur otomatis membentuk jurnal double-entry di sini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 text-xs">
                    {allJournals.slice(0, 5).map((j) => (
                      <div key={j.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-cyan-400 [body.light-theme_&]:text-cyan-700 text-[11px]">
                              {j.voucherNumber}
                            </span>
                            <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700 font-bold">
                              {JOURNAL_SOURCE_LABELS[j.source]}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700 truncate">
                            {j.description}
                          </div>
                        </div>
                        <span className="font-mono font-bold whitespace-nowrap text-emerald-400 [body.light-theme_&]:text-emerald-700">
                          {formatRp(j.totalDebit)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-white [body.light-theme_&]:text-slate-900">
                  Akses Cepat Modul Finance
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('treasury')}
                    className="p-2.5 rounded-lg border border-slate-800 hover:border-emerald-500/60 bg-slate-950/60 hover:bg-emerald-500/10 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 text-left text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800 cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
                  >
                    <Landmark className="w-4 h-4 text-emerald-400 mb-1" />
                    <div>Kas Kecil &amp; Bank</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('jurnal')}
                    className="p-2.5 rounded-lg border border-slate-800 hover:border-cyan-500/60 bg-slate-950/60 hover:bg-cyan-500/10 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 text-left text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800 cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
                  >
                    <BookOpen className="w-4 h-4 text-cyan-400 mb-1" />
                    <div>Jurnal Umum</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('coa')}
                    className="p-2.5 rounded-lg border border-slate-800 hover:border-indigo-500/60 bg-slate-950/60 hover:bg-indigo-500/10 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 text-left text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800 cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
                  >
                    <Layers className="w-4 h-4 text-indigo-400 mb-1" />
                    <div>Bagan Akun (COA)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ap-ar')}
                    className="p-2.5 rounded-lg border border-slate-800 hover:border-amber-500/60 bg-slate-950/60 hover:bg-amber-500/10 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 text-left text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800 cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
                  >
                    <ArrowLeftRight className="w-4 h-4 text-amber-400 mb-1" />
                    <div>Rekap AP &amp; AR</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('laporan')}
                    className="p-2.5 rounded-lg border border-slate-800 hover:border-rose-500/60 bg-slate-950/60 hover:bg-rose-500/10 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 text-left text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800 cursor-pointer transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
                  >
                    <FileText className="w-4 h-4 text-rose-400 mb-1" />
                    <div>Laporan Keuangan</div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. KAS & BANK (TREASURY) + KAS KECIL ==================== */}
        {activeTab === 'treasury' && (
          <div className="space-y-3">
            {/* Switcher Treasury & Kas Kecil */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300">
                {([
                  { id: 'all', label: 'Semua (Kas Kecil + Bank)' },
                  { id: 'petty', label: 'Kontrol Kas Kecil' },
                  { id: 'bank', label: 'Rekening & Mutasi Bank' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTreasuryViewMode(m.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      treasuryViewMode === m.id
                        ? 'bg-emerald-600 text-white force-text-white'
                        : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Kas Kecil Panel (dipindahkan dari Executive Manager) */}
            {(treasuryViewMode === 'all' || treasuryViewMode === 'petty') && (
              <PettyCashPanel
                pettyCashList={pettyCashList}
                plafon={pettyCashPlafon}
                onUpdatePettyCash={handleUpdatePettyCash}
                onUpdatePlafon={handleUpdatePettyCashPlafon}
                approverLabel="Executive Manager"
                readOnlyApproval={true}
              />
            )}

            {/* Rekening Kas & Bank (Treasury) */}
            {(treasuryViewMode === 'all' || treasuryViewMode === 'bank') && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.28)] hover:shadow-[0_0_22px_rgba(16,185,129,0.45)] transition-all [body.light-theme_&]:bg-white">
                    <span className="text-[10px] font-black uppercase text-slate-400">Total Saldo Kas Tunai</span>
                    <div className="text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                      {formatRp(treasuryBalances.totalCash)}
                    </div>
                  </div>
                  <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.28)] hover:shadow-[0_0_22px_rgba(6,182,212,0.45)] transition-all [body.light-theme_&]:bg-white">
                    <span className="text-[10px] font-black uppercase text-slate-400">Total Saldo Bank &amp; E-Wallet</span>
                    <div className="text-lg font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                      {formatRp(treasuryBalances.totalBank)}
                    </div>
                  </div>
                  <div className="glass-panel petty-card-amber p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.28)] hover:shadow-[0_0_22px_rgba(245,158,11,0.45)] transition-all [body.light-theme_&]:bg-white">
                    <span className="text-[10px] font-black uppercase text-slate-400">Mutasi Masuk / Keluar</span>
                    <div className="text-xs sm:text-sm font-black font-mono mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-emerald-400 [body.light-theme_&]:text-emerald-700">
                        +{formatRp(treasuryBalances.totalInflow)}
                      </span>
                      <span className="text-rose-400 [body.light-theme_&]:text-rose-700">
                        -{formatRp(treasuryBalances.totalOutflow)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAddAccountOpen(true)}
                      className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white force-text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Rekening / Kas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (treasuryAccounts.length > 0 && !mutForm.accountId) {
                          setMutForm((prev) => ({ ...prev, accountId: treasuryAccounts[0].id }));
                        }
                        setIsAddMutationOpen(true);
                      }}
                      disabled={treasuryAccounts.length === 0}
                      className="px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 disabled:opacity-50 text-white force-text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Catat Mutasi Kas/Bank</span>
                    </button>
                  </div>
                </div>

                {/* Add Account Form */}
                {isAddAccountOpen && (
                  <form
                    onSubmit={handleAddTreasuryAccount}
                    className="glass-panel p-3.5 rounded-xl border border-emerald-500/50 [body.light-theme_&]:bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                        Tambah Rekening Bank / Kas Tunai
                      </h4>
                      <button type="button" onClick={() => setIsAddAccountOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                      <input
                        required
                        placeholder="Nama Rekening / Kas"
                        value={accForm.name}
                        onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <select
                        value={accForm.type}
                        onChange={(e) => setAccForm({ ...accForm, type: e.target.value as TreasuryAccount['type'] })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="KAS_TUNAI">Kas Tunai</option>
                        <option value="BANK">Bank</option>
                        <option value="EWALLET">E-Wallet / QRIS</option>
                      </select>
                      <input
                        placeholder="Nomor Rekening"
                        value={accForm.accountNumber}
                        onChange={(e) => setAccForm({ ...accForm, accountNumber: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                      <input
                        placeholder="Atas Nama"
                        value={accForm.holderName}
                        onChange={(e) => setAccForm({ ...accForm, holderName: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        placeholder="Saldo Awal (Rp 0)"
                        value={accForm.openingBalance}
                        onChange={(e) => setAccForm({ ...accForm, openingBalance: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setIsAddAccountOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold force-text-white text-xs cursor-pointer">
                        Batal
                      </button>
                      <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white force-text-white text-xs font-bold cursor-pointer">
                        Simpan Rekening
                      </button>
                    </div>
                  </form>
                )}

                {/* Add Mutation Form */}
                {isAddMutationOpen && (
                  <form
                    onSubmit={handleAddMutation}
                    className="glass-panel p-3.5 rounded-xl border border-cyan-500/50 [body.light-theme_&]:bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                        Catat Mutasi Kas / Bank
                      </h4>
                      <button type="button" onClick={() => setIsAddMutationOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      <input
                        type="date"
                        value={mutForm.date}
                        onChange={(e) => setMutForm({ ...mutForm, date: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <select
                        value={mutForm.type}
                        onChange={(e) => setMutForm({ ...mutForm, type: e.target.value as TreasuryMutation['type'] })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="MASUK">Kas Masuk</option>
                        <option value="KELUAR">Kas Keluar</option>
                        <option value="TRANSFER">Transfer Antar Rekening</option>
                      </select>
                      <select
                        required
                        value={mutForm.accountId}
                        onChange={(e) => setMutForm({ ...mutForm, accountId: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="">Pilih Rekening Asal</option>
                        {treasuryAccounts.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </select>
                      {mutForm.type === 'TRANSFER' ? (
                        <select
                          required
                          value={mutForm.targetAccountId}
                          onChange={(e) => setMutForm({ ...mutForm, targetAccountId: e.target.value })}
                          className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        >
                          <option value="">Pilih Rekening Tujuan</option>
                          {treasuryAccounts.filter((a) => a.id !== mutForm.accountId).map((a) => (
                            <option key={a.id} value={a.id}>{a.name}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          placeholder="Kategori (mis. Operasional)"
                          value={mutForm.category}
                          onChange={(e) => setMutForm({ ...mutForm, category: e.target.value })}
                          className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        />
                      )}
                      <input
                        required
                        type="number"
                        min="1"
                        placeholder="Nominal (Rp)"
                        value={mutForm.amount}
                        onChange={(e) => setMutForm({ ...mutForm, amount: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                      <input
                        placeholder="No. Referensi (opsional)"
                        value={mutForm.reference}
                        onChange={(e) => setMutForm({ ...mutForm, reference: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                      <input
                        placeholder="Keterangan mutasi"
                        value={mutForm.description}
                        onChange={(e) => setMutForm({ ...mutForm, description: e.target.value })}
                        className="sm:col-span-2 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setIsAddMutationOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold force-text-white text-xs cursor-pointer">
                        Batal
                      </button>
                      <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white force-text-white text-xs font-bold cursor-pointer">
                        Simpan Mutasi
                      </button>
                    </div>
                  </form>
                )}

                {/* Accounts Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {treasuryAccounts.length === 0 ? (
                    <div className="sm:col-span-2 lg:col-span-3 glass-panel p-6 rounded-xl border border-dashed border-slate-700 [body.light-theme_&]:bg-white text-center text-xs text-slate-400">
                      Belum ada rekening kas atau bank terdaftar (Saldo: <strong>Rp 0</strong>). Klik <strong>+ Tambah Rekening / Kas</strong> untuk memulai.
                    </div>
                  ) : (
                    treasuryAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="glass-panel p-3.5 rounded-xl border-2 border-cyan-500/60 border-l-4 border-l-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.18)] hover:shadow-[0_0_18px_rgba(6,182,212,0.32)] transition-all [body.light-theme_&]:bg-white flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800">
                              {acc.type.replace('_', ' ')}
                            </span>
                            <h4 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 mt-1 truncate">
                              {acc.name}
                            </h4>
                            <p className="text-[10.5px] font-mono text-slate-400 truncate">
                              {acc.accountNumber} • {acc.holderName}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteTreasuryAccount(acc)}
                            className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Hapus rekening"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700">
                          {formatRp(treasuryBalances.balanceMap[acc.id] ?? 0)}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Mutations Table */}
                <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                  <div className="p-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-white [body.light-theme_&]:text-slate-900">
                      Riwayat Mutasi Kas &amp; Bank ({filteredMutations.length})
                    </h4>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          value={treasurySearch}
                          onChange={(e) => setTreasurySearch(e.target.value)}
                          placeholder="Cari mutasi..."
                          className="pl-8 pr-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        />
                      </div>
                      <select
                        value={treasuryTypeFilter}
                        onChange={(e) => setTreasuryTypeFilter(e.target.value as 'ALL' | 'MASUK' | 'KELUAR' | 'TRANSFER')}
                        className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="ALL">Semua Jenis</option>
                        <option value="MASUK">Masuk</option>
                        <option value="KELUAR">Keluar</option>
                        <option value="TRANSFER">Transfer</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleExportTreasuryCsv}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePrintTreasuryPdf}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak PDF</span>
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2">Tanggal</th>
                          <th className="px-3 py-2">Referensi</th>
                          <th className="px-3 py-2">Jenis</th>
                          <th className="px-3 py-2">Rekening</th>
                          <th className="px-3 py-2">Keterangan</th>
                          <th className="px-3 py-2 text-right">Nominal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredMutations.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                              Belum ada mutasi kas/bank tercatat (Rp 0).
                            </td>
                          </tr>
                        ) : (
                          filteredMutations.map((m) => {
                            const acc = treasuryAccounts.find((a) => a.id === m.accountId);
                            const target = treasuryAccounts.find((a) => a.id === m.targetAccountId);
                            return (
                              <tr key={m.id}>
                                <td className="px-3 py-2 font-mono whitespace-nowrap">{m.date}</td>
                                <td className="px-3 py-2 font-mono whitespace-nowrap">{m.reference}</td>
                                <td className="px-3 py-2">
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      m.type === 'MASUK'
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : m.type === 'KELUAR'
                                        ? 'bg-rose-500/20 text-rose-300'
                                        : 'bg-cyan-500/20 text-cyan-300'
                                    }`}
                                  >
                                    {m.type}
                                  </span>
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  {acc?.name || '-'}
                                  {target ? ` → ${target.name}` : ''}
                                </td>
                                <td className="px-3 py-2">{m.description}</td>
                                <td className={`px-3 py-2 text-right font-mono font-bold whitespace-nowrap ${m.type === 'KELUAR' ? 'text-rose-400' : 'text-emerald-400'}`}>
                                  {m.type === 'KELUAR' ? '-' : '+'}{formatRp(m.amount)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 3. JURNAL UMUM (TAB TERSENDIRI) ==================== */}
        {activeTab === 'jurnal' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Debit (Efektif)</span>
                <div className="text-base font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                  {formatRp(journalSummary.totalDebit)}
                </div>
              </div>
              <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Kredit (Efektif)</span>
                <div className="text-base font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                  {formatRp(journalSummary.totalCredit)}
                </div>
              </div>
              <div className="glass-panel petty-card-amber p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Selisih Neraca Saldo</span>
                <div className={`text-base font-black font-mono mt-0.5 ${journalSummary.isBalanced ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700' : 'text-rose-400'}`}>
                  {formatRp(journalSummary.diff)}
                </div>
              </div>
              <div className="glass-panel petty-card-rose p-3 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Efektif / Pending Approval</span>
                <div className="text-base font-black font-mono text-white [body.light-theme_&]:text-slate-900 mt-0.5">
                  {journalSummary.voucherCount} /{' '}
                  <span className="text-amber-400 [body.light-theme_&]:text-amber-700">{journalSummary.pendingCount}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-900/90 border border-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300">
                  <button
                    type="button"
                    onClick={() => setJournalSubView('jurnal')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      journalSubView === 'jurnal'
                        ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white font-bold force-text-white shadow-sm'
                        : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:text-slate-900'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Jurnal Umum</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalSubView('buku-besar')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      journalSubView === 'buku-besar'
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-bold force-text-white shadow-sm'
                        : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Buku Besar per Akun</span>
                  </button>
                </div>
                <div className="text-[11px] font-semibold text-amber-300 [body.light-theme_&]:text-amber-800 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Jurnal manual baru berstatus MENUNGGU APPROVAL MANAGER.</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddJournalOpen(true)}
                className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajukan Jurnal Manual</span>
              </button>
            </div>

            <>
                {isAddJournalOpen && (
                  <form
                    onSubmit={handleSubmitJournal}
                    className="glass-panel p-3.5 rounded-xl border border-emerald-500/50 [body.light-theme_&]:bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                        Input Jurnal Umum Manual (Double-Entry)
                      </h4>
                      <button type="button" onClick={() => setIsAddJournalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="date"
                        value={journalForm.date}
                        onChange={(e) => setJournalForm({ ...journalForm, date: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <input
                        placeholder="No. Referensi"
                        value={journalForm.reference}
                        onChange={(e) => setJournalForm({ ...journalForm, reference: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                      <input
                        required
                        placeholder="Keterangan / Uraian Jurnal"
                        value={journalForm.description}
                        onChange={(e) => setJournalForm({ ...journalForm, description: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="hidden sm:grid grid-cols-12 gap-1.5 px-1 text-[10px] font-bold uppercase text-slate-400">
                        <span className="col-span-7">Pilih Akun Bagan Akun (COA)</span>
                        <span className="col-span-2 text-right">Debit (Rp)</span>
                        <span className="col-span-2 text-right">Kredit (Rp)</span>
                        <span className="col-span-1 text-center">Hapus</span>
                      </div>
                      {journalForm.lines.map((line, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                          <select
                            required
                            value={line.accountCode}
                            onChange={(e) => {
                              const code = e.target.value;
                              const match = sortedCoaAccounts.find((a) => a.code === code);
                              setJournalForm((prev) => ({
                                ...prev,
                                lines: prev.lines.map((l, i) =>
                                  i === idx
                                    ? {
                                        ...l,
                                        accountCode: code,
                                        accountName: match?.name || '',
                                      }
                                    : l
                                ),
                              }));
                            }}
                            className="col-span-12 sm:col-span-7 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                          >
                            <option value="">-- Pilih Akun COA --</option>
                            {sortedCoaAccounts.map((a) => (
                              <option key={a.id} value={a.code}>
                                {a.code} — {a.name} ({COA_CLASS_META[a.category].label})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Debit"
                            value={line.debit}
                            onChange={(e) =>
                              setJournalForm((prev) => ({
                                ...prev,
                                lines: prev.lines.map((l, i) => (i === idx ? { ...l, debit: e.target.value } : l)),
                              }))
                            }
                            className="col-span-5 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono text-right"
                          />
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Kredit"
                            value={line.credit}
                            onChange={(e) =>
                              setJournalForm((prev) => ({
                                ...prev,
                                lines: prev.lines.map((l, i) => (i === idx ? { ...l, credit: e.target.value } : l)),
                              }))
                            }
                            className="col-span-5 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono text-right"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveJournalLine(idx)}
                            className="col-span-2 sm:col-span-1 flex justify-center text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Hapus baris akun"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button type="button" onClick={handleAddJournalLine} className="text-xs font-bold text-cyan-400 hover:underline cursor-pointer">
                          + Tambah Baris Akun
                        </button>
                        {journalDraftSavedAt && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 [body.light-theme_&]:text-amber-800 text-[10px] font-mono">
                            <span>Draf: {journalDraftSavedAt}</span>
                            <button
                              type="button"
                              onClick={handleClearJournalDraft}
                              title="Hapus draf tersimpan"
                              className="hover:text-rose-400 cursor-pointer ml-0.5"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
                        <span>Debit: <strong>{formatRp(journalFormTotals.debit)}</strong></span>
                        <span>Kredit: <strong>{formatRp(journalFormTotals.credit)}</strong></span>
                        {journalFormTotals.balanced ? (
                          <span className="text-emerald-400 font-bold">✓ Seimbang</span>
                        ) : journalFormTotals.debit > 0 || journalFormTotals.credit > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 font-bold">
                              Selisih: {formatRp(journalFormTotals.absDiff)}
                            </span>
                            <button
                              type="button"
                              onClick={handleAutoBalanceJournal}
                              title="Otomatis isi selisih ke kolom Debit/Kredit pada baris akun terakhir"
                              className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold force-text-white text-[11px] font-sans cursor-pointer"
                            >
                              Auto-Balance
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-bold">Belum diisi</span>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveJournalDraft}
                          title="Simpan draf jurnal manual di localStorage agar tidak hilang saat refresh"
                          className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold force-text-white font-sans flex items-center gap-1 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Simpan Draf</span>
                        </button>
                        <button
                          type="submit"
                          disabled={!journalFormTotals.balanced}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold force-text-white font-sans cursor-pointer"
                        >
                          Posting Jurnal
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {journalSubView === 'jurnal' ? (
                  <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                    <div className="p-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                            Buku Jurnal Umum (Double-Entry)
                          </h4>
                          <p className="text-[10px] text-slate-400">
                            Auto-journaling aktif untuk Sales Order/Faktur, AR/QRIS/Giro, PO/GRN Gudang, Kas Kecil, dan Retur/Credit Note.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleExportJournalsCsv}
                            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export CSV</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePrintJournalsPdf}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak PDF</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="font-bold uppercase">Dari</span>
                          <input
                            type="date"
                            value={journalDateFrom}
                            onChange={(e) => setJournalDateFrom(e.target.value)}
                            className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="font-bold uppercase">Sampai</span>
                          <input
                            type="date"
                            value={journalDateTo}
                            onChange={(e) => setJournalDateTo(e.target.value)}
                            className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                          />
                        </div>
                        {(journalDateFrom || journalDateTo) && (
                          <button
                            type="button"
                            onClick={() => {
                              setJournalDateFrom('');
                              setJournalDateTo('');
                            }}
                            title="Reset filter tanggal"
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Reset Tgl</span>
                          </button>
                        )}
                        <select
                          value={journalSourceFilter}
                          onChange={(e) => setJournalSourceFilter(e.target.value as 'ALL' | JournalSourceModule)}
                          className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        >
                          <option value="ALL">Semua Sumber</option>
                          {JOURNAL_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {JOURNAL_SOURCE_LABELS[src]}
                            </option>
                          ))}
                        </select>
                        <div className="relative flex-1 min-w-[160px] max-w-xs">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            value={journalSearch}
                            onChange={(e) => setJournalSearch(e.target.value)}
                            placeholder="Cari voucher / akun..."
                            className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                          <tr>
                            <th className="px-3 py-2">Voucher &amp; Tgl</th>
                            <th className="px-3 py-2">Sumber &amp; Status</th>
                            <th className="px-3 py-2">Uraian</th>
                            <th className="px-3 py-2">Rincian Akun</th>
                            <th className="px-3 py-2 text-right">Debit</th>
                            <th className="px-3 py-2 text-right">Kredit</th>
                            <th className="px-3 py-2 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredJournals.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                                Belum ada jurnal tercatat sesuai filter (Total Debit Rp 0 / Total Kredit Rp 0). Transaksi baru otomatis menjurnal di sini.
                              </td>
                            </tr>
                          ) : (
                            filteredJournals.map((j) => {
                              const effective = isJournalEffective(j);
                              return (
                                <tr key={j.id} className="align-top">
                                  <td className="px-3 py-2 whitespace-nowrap font-mono">
                                    <div className="font-bold text-cyan-400 [body.light-theme_&]:text-cyan-700">{j.voucherNumber}</div>
                                    <div className="text-[10px] text-slate-400">{j.date}</div>
                                  </td>
                                  <td className="px-3 py-2 whitespace-nowrap space-y-1">
                                    <div className="flex items-center gap-1">
                                      <span
                                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                                          j.isAuto
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800'
                                            : 'bg-sky-500/15 text-sky-300 border-sky-500/40 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800'
                                        }`}
                                      >
                                        {j.isAuto ? 'AUTO' : 'MANUAL'}
                                      </span>
                                      <span className="text-[10px] text-slate-400">
                                        {JOURNAL_SOURCE_LABELS[j.source]}
                                      </span>
                                    </div>
                                    {!j.isAuto && renderMakerBadge(j.approvalStatus)}
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="font-semibold">{j.description}</div>
                                    <div className="text-[10px] font-mono text-slate-400">Ref: {j.reference}</div>
                                  </td>
                                  <td className="px-3 py-2 space-y-0.5">
                                    {j.lines.map((l, idx) => (
                                      <div key={idx} className="text-[11px] font-mono">
                                        <span className={l.debit > 0 ? 'text-cyan-300 [body.light-theme_&]:text-cyan-800' : 'text-emerald-300 [body.light-theme_&]:text-emerald-800'}>
                                          {l.accountCode}
                                        </span>{' '}
                                        {l.accountName}{' '}
                                        <span className="text-slate-400">
                                          ({l.debit > 0 ? `D ${formatRp(l.debit)}` : `K ${formatRp(l.credit)}`})
                                        </span>
                                      </div>
                                    ))}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono font-bold whitespace-nowrap">{formatRp(j.totalDebit)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-bold whitespace-nowrap">{formatRp(j.totalCredit)}</td>
                                  <td className="px-3 py-2 text-center whitespace-nowrap">
                                    {effective ? (
                                      <button
                                        type="button"
                                        onClick={() => handleReverseJournal(j)}
                                        title="Buat draf Jurnal Pembalik (menunggu approval Manager) — jurnal efektif tidak dihapus permanen"
                                        className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold force-text-white text-[10px] inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Jurnal Pembalik</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteJournal(j)}
                                        title="Hapus draf jurnal manual"
                                        className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="glass-panel p-3 rounded-xl border border-indigo-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-indigo-200 flex flex-wrap items-end justify-between gap-2.5">
                      <div className="flex-1 min-w-[220px]">
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                          Pilih Akun Buku Besar (COA)
                        </label>
                        <select
                          value={activeLedgerCode}
                          onChange={(e) => setSelectedLedgerCode(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                        >
                          {sortedCoaAccounts.map((a) => (
                            <option key={a.id} value={a.code}>
                              {a.code} — {a.name} ({COA_CLASS_META[a.category].label} · Normal {a.normalBalance})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="font-bold uppercase">Dari</span>
                          <input
                            type="date"
                            value={journalDateFrom}
                            onChange={(e) => setJournalDateFrom(e.target.value)}
                            className="px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span className="font-bold uppercase">Sampai</span>
                          <input
                            type="date"
                            value={journalDateTo}
                            onChange={(e) => setJournalDateTo(e.target.value)}
                            className="px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                          />
                        </div>
                        {(journalDateFrom || journalDateTo) && (
                          <button
                            type="button"
                            onClick={() => {
                              setJournalDateFrom('');
                              setJournalDateTo('');
                            }}
                            className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Reset Tgl</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.2)] [body.light-theme_&]:bg-white">
                        <span className="text-[10px] font-black uppercase text-slate-400">Saldo Awal</span>
                        <div className="text-sm font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                          {formatRp(generalLedgerData.openingBalance)}
                        </div>
                      </div>
                      <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.2)] [body.light-theme_&]:bg-white">
                        <span className="text-[10px] font-black uppercase text-slate-400">Total Mutasi Debit</span>
                        <div className="text-sm font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                          {formatRp(generalLedgerData.totalDebit)}
                        </div>
                      </div>
                      <div className="glass-panel petty-card-amber p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.2)] [body.light-theme_&]:bg-white">
                        <span className="text-[10px] font-black uppercase text-slate-400">Total Mutasi Kredit</span>
                        <div className="text-sm font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-0.5">
                          {formatRp(generalLedgerData.totalCredit)}
                        </div>
                      </div>
                      <div className="glass-panel petty-card-rose p-3 rounded-xl border-2 border-indigo-500 border-l-4 border-l-indigo-400 shadow-[0_0_12px_rgba(99,102,241,0.2)] [body.light-theme_&]:bg-white">
                        <span className="text-[10px] font-black uppercase text-slate-400">Saldo Akhir (Berjalan)</span>
                        <div className="text-sm font-black font-mono text-indigo-300 [body.light-theme_&]:text-indigo-700 mt-0.5">
                          {formatRp(generalLedgerData.closingBalance)}
                        </div>
                      </div>
                    </div>

                    <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                      <div className="p-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                            Mutasi Buku Besar:{' '}
                            {generalLedgerData.account
                              ? `${generalLedgerData.account.code} — ${generalLedgerData.account.name}`
                              : '-'}
                          </h4>
                          <p className="text-[10px] text-slate-400">
                            Hanya menampilkan jurnal efektif (otomatis &amp; yang telah disetujui Manager) dengan saldo berjalan kronologis.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {generalLedgerData.account && (
                            <span className="px-2 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 [body.light-theme_&]:text-indigo-700 text-[10px] font-bold font-mono">
                              Saldo Normal: {generalLedgerData.account.normalBalance}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={handleExportLedgerCsv}
                            className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export CSV</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePrintLedgerPdf}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak PDF</span>
                          </button>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                            <tr>
                              <th className="px-3 py-2">Tanggal</th>
                              <th className="px-3 py-2">Voucher &amp; Sumber</th>
                              <th className="px-3 py-2">Uraian</th>
                              <th className="px-3 py-2 text-right">Debit</th>
                              <th className="px-3 py-2 text-right">Kredit</th>
                              <th className="px-3 py-2 text-right">Saldo Berjalan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            <tr className="bg-slate-900/40 [body.light-theme_&]:bg-slate-50 font-semibold">
                              <td className="px-3 py-2 font-mono text-slate-400">{journalDateFrom || '-'}</td>
                              <td className="px-3 py-2 text-[10px] uppercase text-slate-400">Saldo Awal</td>
                              <td className="px-3 py-2 text-slate-300 [body.light-theme_&]:text-slate-700">
                                Saldo pembuka akun {generalLedgerData.account?.code || ''}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-slate-400">-</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-400">-</td>
                              <td className="px-3 py-2 text-right font-mono font-black text-cyan-400 [body.light-theme_&]:text-cyan-700">
                                {formatRp(generalLedgerData.openingBalance)}
                              </td>
                            </tr>
                            {generalLedgerData.rows.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                                  Belum ada mutasi efektif untuk akun ini pada periode yang dipilih (Rp 0).
                                </td>
                              </tr>
                            ) : (
                              generalLedgerData.rows.map((r) => (
                                <tr key={r.key} className="align-top">
                                  <td className="px-3 py-2 whitespace-nowrap font-mono text-[11px]">{r.date}</td>
                                  <td className="px-3 py-2 whitespace-nowrap">
                                    <div className="font-mono font-bold text-cyan-400 [body.light-theme_&]:text-cyan-700">
                                      {r.voucherNumber}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {r.isAuto ? 'AUTO' : 'MANUAL'} · {JOURNAL_SOURCE_LABELS[r.source]}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="font-semibold">{r.description}</div>
                                    <div className="text-[10px] font-mono text-slate-400">Ref: {r.reference}</div>
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                                    {r.debit > 0 ? formatRp(r.debit) : '-'}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                                    {r.credit > 0 ? formatRp(r.credit) : '-'}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono font-bold whitespace-nowrap text-indigo-300 [body.light-theme_&]:text-indigo-700">
                                    {formatRp(r.runningBalance)}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
            </>
          </div>
        )}

        {/* ==================== 4. BAGAN AKUN / COA (TAB TERSENDIRI) ==================== */}
        {activeTab === 'coa' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Akun COA</span>
                <div className="text-base font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                  {coaAccounts.length} Akun
                </div>
              </div>
              <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Akun Aset (1xxx)</span>
                <div className="text-base font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                  {coaAccounts.filter((a) => a.category === 'ASET').length} Akun
                </div>
              </div>
              <div className="glass-panel petty-card-amber p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Kewajiban &amp; Ekuitas</span>
                <div className="text-base font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-0.5">
                  {coaAccounts.filter((a) => a.category === 'KEWAJIBAN' || a.category === 'EKUITAS').length} Akun
                </div>
              </div>
              <div className="glass-panel petty-card-rose p-3 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.25)] [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Pendapatan / HPP / OPEX</span>
                <div className="text-base font-black font-mono text-white [body.light-theme_&]:text-slate-900 mt-0.5">
                  {coaAccounts.filter((a) => a.category === 'PENDAPATAN' || a.category === 'HPP' || a.category === 'BEBAN_OPEX').length} Akun
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Mutasi &amp; saldo akhir per akun dihitung otomatis hanya dari jurnal yang telah <strong>DISETUJUI MANAGER</strong> / AUTO.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleResetDefaultCoa}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 dark:bg-[#1e293b] dark:hover:bg-[#334155] dark:border-cyan-500/50 dark:text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset COA Standar B2B</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCoaCsv}
                  className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintCoaPdf}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddCoaOpen(true)}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Akun COA</span>
                </button>
              </div>
            </div>

            <>
                {isAddCoaOpen && (
                  <form
                    onSubmit={handleAddCoaAccount}
                    className="glass-panel p-3.5 rounded-xl border border-cyan-500/50 [body.light-theme_&]:bg-white space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                        Tambah Akun COA Baru
                      </h4>
                      <button type="button" onClick={() => setIsAddCoaOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                      <input
                        required
                        placeholder="Kode (mis. 1104)"
                        value={coaForm.code}
                        onChange={(e) => setCoaForm({ ...coaForm, code: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                      <input
                        required
                        placeholder="Nama Akun"
                        value={coaForm.name}
                        onChange={(e) => setCoaForm({ ...coaForm, name: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <select
                        value={coaForm.category}
                        onChange={(e) => setCoaForm({ ...coaForm, category: e.target.value as CoaAccountClass })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        {COA_CLASSES.map((cls) => (
                          <option key={cls} value={cls}>
                            {COA_CLASS_META[cls].label}
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="Keterangan singkat (opsional)"
                        value={coaForm.description}
                        onChange={(e) => setCoaForm({ ...coaForm, description: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        placeholder="Saldo Awal (Rp 0)"
                        value={coaForm.openingBalance}
                        onChange={(e) => setCoaForm({ ...coaForm, openingBalance: e.target.value })}
                        className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setIsAddCoaOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold force-text-white text-xs cursor-pointer">
                        Batal
                      </button>
                      <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-cyan-600 text-white force-text-white text-xs font-bold cursor-pointer">
                        Simpan Akun
                      </button>
                    </div>
                  </form>
                )}

                <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                  <div className="p-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                      Bagan Akun Generik B2B (1xxx–6xxx)
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={coaSearch}
                        onChange={(e) => setCoaSearch(e.target.value)}
                        placeholder="Cari kode/nama akun..."
                        className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                      <select
                        value={coaCategoryFilter}
                        onChange={(e) => setCoaCategoryFilter(e.target.value as 'ALL' | CoaAccountClass)}
                        className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="ALL">Semua Kelas (1xxx–6xxx)</option>
                        {COA_CLASSES.map((cls) => (
                          <option key={cls} value={cls}>
                            {COA_CLASS_META[cls].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2">Kode</th>
                          <th className="px-3 py-2">Nama Akun &amp; Deskripsi</th>
                          <th className="px-3 py-2">Kelas</th>
                          <th className="px-3 py-2">Normal</th>
                          <th className="px-3 py-2 text-right">Mutasi Debit</th>
                          <th className="px-3 py-2 text-right">Mutasi Kredit</th>
                          <th className="px-3 py-2 text-right">Saldo Akhir</th>
                          <th className="px-3 py-2 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredCoa.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                              Belum ada akun COA yang sesuai filter. Klik <strong>Reset COA Standar B2B</strong> atau <strong>+ Tambah Akun COA</strong>.
                            </td>
                          </tr>
                        ) : (
                          filteredCoa.map((a) => {
                            const mov = coaLedgerMap[a.code] || { debit: 0, credit: 0 };
                            const endBal =
                              a.normalBalance === 'DEBIT'
                                ? a.openingBalance + mov.debit - mov.credit
                                : a.openingBalance + mov.credit - mov.debit;
                            return (
                              <tr key={a.id}>
                                <td className="px-3 py-2 font-mono font-bold text-cyan-400 [body.light-theme_&]:text-cyan-700 whitespace-nowrap">{a.code}</td>
                                <td className="px-3 py-2">
                                  <div className="font-semibold">{a.name}</div>
                                  {a.description && (
                                    <div className="text-[10px] text-slate-400">{a.description}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-[10.5px] font-bold whitespace-nowrap">{COA_CLASS_META[a.category].label}</td>
                                <td className="px-3 py-2 text-[10px] font-mono whitespace-nowrap">
                                  <span
                                    className={`px-1.5 py-0.5 rounded border ${
                                      a.normalBalance === 'DEBIT'
                                        ? 'border-cyan-500/40 text-cyan-300 [body.light-theme_&]:text-cyan-800'
                                        : 'border-emerald-500/40 text-emerald-300 [body.light-theme_&]:text-emerald-800'
                                    }`}
                                  >
                                    {a.normalBalance}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{formatRp(mov.debit)}</td>
                                <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{formatRp(mov.credit)}</td>
                                <td className="px-3 py-2 text-right font-mono font-bold whitespace-nowrap">{formatRp(endBal)}</td>
                                <td className="px-3 py-2 text-center whitespace-nowrap">
                                  {!a.isSystem ? (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteCoaAccount(a)}
                                      title="Hapus akun kustom"
                                      className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-mono text-slate-500">Baku</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
            </>
          </div>
        )}

        {/* ==================== 4. HUTANG (AP) & PIUTANG (AR) ==================== */}
        {activeTab === 'ap-ar' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="glass-panel petty-card-cyan p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">Total AR Belum Lunas</span>
                <div className="text-base sm:text-lg font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                  {formatRp(coreMetrics.totalArOutstanding)}
                </div>
              </div>
              <div className="glass-panel petty-card-rose p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">AR Lewat Jatuh Tempo</span>
                <div className="text-base sm:text-lg font-black font-mono text-rose-400 [body.light-theme_&]:text-rose-700 mt-0.5">
                  {formatRp(coreMetrics.overdueAr)}
                </div>
              </div>
              <div className="glass-panel petty-card-amber p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">Total AP Belum Lunas</span>
                <div className="text-base sm:text-lg font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-0.5">
                  {formatRp(coreMetrics.totalApOutstanding)}
                </div>
              </div>
              <div className="glass-panel petty-card-emerald p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">Posisi Bersih (AR - AP)</span>
                <div className="text-base sm:text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                  {formatRp(coreMetrics.totalArOutstanding - coreMetrics.totalApOutstanding)}
                </div>
              </div>
            </div>

            {/* Live Settlement Strip from AR & Penagihan Store */}
            <div className="grid grid-cols-3 gap-2">
              <div className="glass-panel p-2.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 block">Koleksi AR (AR &amp; Penagihan)</span>
                <div className="text-sm font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700">
                  {arCollections.length} Transaksi
                </div>
              </div>
              <div className="glass-panel p-2.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 block">Register Bilyet Giro</span>
                <div className="text-sm font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700">
                  {giroRegister.length} Giro ({giroRegister.filter((g) => g.status === 'PENDING_CLEARANCE').length} pending)
                </div>
              </div>
              <div className="glass-panel p-2.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] font-bold text-slate-400 block">Transaksi QRIS AR</span>
                <div className="text-sm font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700">
                  {qrisTxList.length} QRIS ({qrisTxList.filter((q) => q.status === 'PENDING_QRIS').length} pending)
                </div>
              </div>
            </div>

            {/* Aging Buckets */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {[
                { label: 'Aging 0–14 Hari', data: coreMetrics.agingBuckets.d0_14 },
                { label: 'Aging 15–30 Hari', data: coreMetrics.agingBuckets.d15_30 },
                { label: 'Aging 31–60 Hari', data: coreMetrics.agingBuckets.d31_60 },
                { label: 'Aging > 60 Hari', data: coreMetrics.agingBuckets.d60_plus },
              ].map((b) => (
                <div key={b.label} className="glass-panel p-2.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 block">{b.label}</span>
                  <div className="text-sm font-black font-mono text-white [body.light-theme_&]:text-slate-900">
                    {formatRp(b.data.amount)}
                  </div>
                  <span className="text-[10px] text-slate-500">{b.data.count} nota</span>
                </div>
              ))}
            </div>

            {/* Two Separated Fleet Expense Pos Cards (Single Source of Truth) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="glass-panel p-2.5 rounded-xl border border-indigo-500/35 [body.light-theme_&]:bg-indigo-50/60 [body.light-theme_&]:border-indigo-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300 [body.light-theme_&]:text-indigo-800 block truncate">
                    Beban Pajak &amp; Perawatan Armada (6106)
                  </span>
                  <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 block truncate">
                    Fixed Cost, STNK/Pajak/KIR/Asuransi, Oli &amp; Servis
                  </span>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-black text-amber-400 [body.light-theme_&]:text-amber-700">
                    Draft: {formatRp(coreMetrics.fleetExpenseSummary.taxMaintDraft)} ({coreMetrics.fleetExpenseSummary.taxMaintDraftCount})
                  </div>
                  <div className="text-[10px] font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700">
                    Lunas: {formatRp(coreMetrics.fleetExpenseSummary.taxMaintPaid)}
                  </div>
                </div>
              </div>

              <div className="glass-panel p-2.5 rounded-xl border border-cyan-500/35 [body.light-theme_&]:bg-cyan-50/60 [body.light-theme_&]:border-cyan-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 [body.light-theme_&]:text-cyan-800 block truncate">
                    Beban BBM &amp; Distribusi (6102)
                  </span>
                  <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 block truncate">
                    BBM, Tol, Parkir &amp; Uang Jalan · Terpisah dari Komisi Sales
                  </span>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-black text-amber-400 [body.light-theme_&]:text-amber-700">
                    Draft: {formatRp(coreMetrics.fleetExpenseSummary.fuelDistDraft)} ({coreMetrics.fleetExpenseSummary.fuelDistDraftCount})
                  </div>
                  <div className="text-[10px] font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700">
                    Lunas: {formatRp(coreMetrics.fleetExpenseSummary.fuelDistPaid)}
                  </div>
                </div>
              </div>
            </div>

            {/* Filter & Action */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300">
                {(['ALL', 'AR', 'AP', 'FLEET'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setApArFilter(mode)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      apArFilter === mode
                        ? 'bg-cyan-600 text-white force-text-white'
                        : 'text-slate-400 [body.light-theme_&]:text-slate-700'
                    }`}
                  >
                    {mode === 'ALL'
                      ? 'Semua'
                      : mode === 'AR'
                      ? 'Piutang (AR)'
                      : mode === 'AP'
                      ? 'Hutang (AP)'
                      : 'Armada'}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleExportApArCsv}
                  className="px-2.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintApArPdf}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak PDF</span>
                </button>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('kasir')}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/50 text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Buka AR &amp; Penagihan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsAddApOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white force-text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Tagihan AP</span>
                </button>
              </div>
            </div>

            {isAddApOpen && (
              <form
                onSubmit={handleAddApBill}
                className="glass-panel p-3.5 rounded-xl border border-amber-500/50 [body.light-theme_&]:bg-white space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                    Catat Tagihan Hutang Supplier / Beban AP (Masuk Verifikasi Finance)
                  </h4>
                  <button type="button" onClick={() => setIsAddApOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  <input
                    placeholder="No. Tagihan / Invoice Supplier"
                    value={apForm.billNumber}
                    onChange={(e) => setApForm({ ...apForm, billNumber: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                  <input
                    required
                    placeholder="Nama Supplier / Prinsipal *"
                    value={apForm.supplierName}
                    onChange={(e) => setApForm({ ...apForm, supplierName: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                  <input
                    required
                    type="number"
                    min="1"
                    placeholder="Nominal Tagihan (Rp) *"
                    value={apForm.amount}
                    onChange={(e) => setApForm({ ...apForm, amount: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                  <input
                    type="date"
                    value={apForm.issueDate}
                    onChange={(e) => setApForm({ ...apForm, issueDate: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                  <input
                    type="date"
                    value={apForm.dueDate}
                    onChange={(e) => setApForm({ ...apForm, dueDate: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                  <select
                    value={apForm.coaCode}
                    onChange={(e) => setApForm({ ...apForm, coaCode: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  >
                    {FINANCE_EXPENSE_COA_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Alasan / keterangan tagihan yang jelas *"
                    value={apForm.description}
                    onChange={(e) => setApForm({ ...apForm, description: e.target.value })}
                    className="sm:col-span-2 lg:col-span-3 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    {apForm.evidencePhotoUrl ? (
                      <div className="relative w-11 h-11 rounded-lg overflow-hidden border border-cyan-500/50">
                        <img
                          src={apForm.evidencePhotoUrl}
                          alt="Bukti invoice"
                          className="w-full h-full object-cover cursor-pointer"
                          onClick={() =>
                            setFinanceLightbox({
                              url: apForm.evidencePhotoUrl,
                              title: 'Preview Bukti Tagihan / Invoice AP',
                            })
                          }
                        />
                        <button
                          type="button"
                          onClick={() => setApForm((prev) => ({ ...prev, evidencePhotoUrl: '' }))}
                          className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white force-text-white cursor-pointer"
                          aria-label="Hapus bukti"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ) : (
                      <label className="px-3 py-1.5 rounded-lg border border-dashed border-cyan-500/50 bg-cyan-500/10 text-cyan-300 [body.light-theme_&]:text-cyan-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer">
                        <Camera className="w-3.5 h-3.5" />
                        <span>{isCompressingApEvidence ? 'Memproses...' : 'Upload Foto / Nota *'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => void handleUploadApEvidence(e.target.files?.[0])}
                        />
                      </label>
                    )}
                    <span className="text-[10px] text-slate-400">
                      Wajib bukti foto/nota untuk pengajuan biaya &gt; Rp 0
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setIsAddApOpen(false)} className="px-3 py-1.5 rounded-full bg-slate-700 hover:bg-slate-600 text-white font-bold force-text-white text-xs cursor-pointer">
                      Batal
                    </button>
                    <button type="submit" className="px-4 py-1.5 rounded-full pillow text-white force-text-white text-xs font-bold cursor-pointer">
                      <span className="text-white force-text-white">Simpan &amp; Verifikasi Finance</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Antrean Verifikasi Finance (Checker) untuk HRD */}
            {(() => {
              const adjVerify = hrdAdjPending.filter((a) => a.status === 'MENUNGGU_VERIFIKASI_FINANCE');
              const payrollPeriodsVerify = Array.from(
                new Set(
                  hrdPayrollPending
                    .filter((p) => p.status === 'MENUNGGU_VERIFIKASI_FINANCE')
                    .map((p) => p.period)
                )
              );
              if (adjVerify.length === 0 && payrollPeriodsVerify.length === 0) return null;
              return (
                <div className="glass-panel rounded-xl border border-sky-500/40 [body.light-theme_&]:bg-sky-50/60 overflow-hidden">
                  <div className="px-3 py-2 border-b border-sky-500/30 flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase text-sky-300 [body.light-theme_&]:text-sky-900 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Verifikasi Pengajuan HRD (Checker) — Pos 6103 Beban Gaji &amp; Komisi</span>
                    </h4>
                    <span className="text-[10px] font-mono font-bold text-sky-300 [body.light-theme_&]:text-sky-800">
                      {adjVerify.length + payrollPeriodsVerify.length} Menunggu Verifikasi Finance
                    </span>
                  </div>
                  <div className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-sky-200/70 text-xs">
                    {adjVerify.map((adj) => (
                      <div key={adj.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-white [body.light-theme_&]:text-slate-900">
                            Penyesuaian Gaji • {adj.employeeName} ({adj.role})
                          </div>
                          <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                            {adj.reason} · Efektif {adj.effectiveDate} · Selisih {formatRp(adj.differenceAmount)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleVerifyHrdAdjustment(adj.id)}
                          className="px-3 py-1 rounded-full pillow text-white force-text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95"
                        >
                          <Send className="w-3 h-3 text-white force-text-white" />
                          <span className="text-white force-text-white">Ajukan Approval ke Manager</span>
                        </button>
                      </div>
                    ))}
                    {payrollPeriodsVerify.map((period) => {
                      const batch = hrdPayrollPending.filter(
                        (p) => p.period === period && p.status === 'MENUNGGU_VERIFIKASI_FINANCE'
                      );
                      const batchTotal = batch.reduce((s, p) => s + (Number(p.takeHomePay) || 0), 0);
                      return (
                        <div key={period} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-white [body.light-theme_&]:text-slate-900">
                              Batch Payroll HRD • Periode {period} ({batch.length} staf)
                            </div>
                            <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 font-mono">
                              Total Take Home Pay: {formatRp(batchTotal)} · Pos 6103 Beban Gaji &amp; Komisi Penjualan
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleVerifyHrdPayrollPeriod(period)}
                            className="px-3 py-1 rounded-full pillow text-white force-text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95"
                          >
                            <Send className="w-3 h-3 text-white force-text-white" />
                            <span className="text-white force-text-white">Ajukan Approval ke Manager</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* AR Table */}
            {(apArFilter === 'ALL' || apArFilter === 'AR') && (
              <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                    Daftar Piutang Usaha / AR ({coreMetrics.activeArList.length})
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2">ID / Order</th>
                        <th className="px-3 py-2">Pelanggan</th>
                        <th className="px-3 py-2">Jatuh Tempo</th>
                        <th className="px-3 py-2 text-right">Saldo Piutang</th>
                        <th className="px-3 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {coreMetrics.activeArList.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-5 text-center text-slate-400">
                            Tidak ada piutang usaha terbuka (Rp 0).
                          </td>
                        </tr>
                      ) : (
                        coreMetrics.activeArList.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 font-mono">{r.orderId || r.id}</td>
                            <td className="px-3 py-2 font-semibold">{r.customerName}</td>
                            <td className="px-3 py-2 whitespace-nowrap">{r.dueDate || '-'}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-cyan-400">{formatRp(r.amount)}</td>
                            <td className="px-3 py-2 text-right">
                              <span className="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 border border-cyan-500/30 px-2 py-0.5 rounded font-bold">
                                Kelola di AR &amp; Settlement
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* AP & Fleet Expense Drafts Table */}
            {(apArFilter === 'ALL' || apArFilter === 'AP' || apArFilter === 'FLEET') && (() => {
              const displayedPayables =
                apArFilter === 'FLEET'
                  ? coreMetrics.allPayables.filter((b) => 'fleetLink' in b && Boolean(b.fleetLink))
                  : coreMetrics.allPayables;
              return (
              <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                    {apArFilter === 'FLEET'
                      ? `Draft & Realisasi Beban Armada (${displayedPayables.length})`
                      : `Daftar Hutang Supplier & Draft Beban Armada / AP (${displayedPayables.length})`}
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2">No. Tagihan</th>
                        <th className="px-3 py-2">Supplier / Armada &amp; Pos Finance</th>
                        <th className="px-3 py-2">Jatuh Tempo</th>
                        <th className="px-3 py-2 text-right">Sisa / Nominal</th>
                        <th className="px-3 py-2 text-right">Status / Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {displayedPayables.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-5 text-center text-slate-400">
                            {apArFilter === 'FLEET'
                              ? 'Belum ada draft atau beban armada dari modul Maintenance & Biaya Armada.'
                              : 'Tidak ada hutang supplier terbuka (Rp 0).'}
                          </td>
                        </tr>
                      ) : (
                        displayedPayables.map((b) => {
                          const fl = 'fleetLink' in b ? b.fleetLink : undefined;
                          const apprStatus = 'approvalStatus' in b ? b.approvalStatus : undefined;
                          const evidenceUrl =
                            'evidencePhotoUrl' in b ? b.evidencePhotoUrl : fl?.damagePhotoUrl;
                          const receiptUrl =
                            'receiptPhotoUrl' in b ? b.receiptPhotoUrl : fl?.receiptPhotoUrl;
                          const mappedCoa = 'coaCode' in b ? b.coaCode : fl?.coaCode;
                          const isAwaitingFinanceCheck =
                            b.source === 'MANUAL' &&
                            b.remaining > 0 &&
                            apprStatus === 'MENUNGGU_VERIFIKASI_FINANCE';
                          const isAwaitingManager =
                            b.source === 'MANUAL' &&
                            b.remaining > 0 &&
                            apprStatus === 'MENUNGGU_APPROVAL_MANAGER';
                          return (
                          <tr key={b.id}>
                            <td className="px-3 py-2 font-mono">{b.billNumber}</td>
                            <td className="px-3 py-2 space-y-1">
                              <div className="flex items-start gap-2">
                                {(evidenceUrl || receiptUrl) && (
                                  <div className="flex items-center gap-1 shrink-0 pt-0.5">
                                    {evidenceUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setFinanceLightbox({
                                            url: evidenceUrl,
                                            title: `Bukti Foto · ${b.billNumber}`,
                                          })
                                        }
                                        className="relative w-8 h-8 rounded-md overflow-hidden border border-rose-500/50 cursor-pointer hover:scale-105 transition-transform"
                                        title="Perbesar Bukti Foto"
                                      >
                                        <img src={evidenceUrl} alt="Bukti" className="w-full h-full object-cover" />
                                        <ZoomIn className="w-2.5 h-2.5 text-white force-text-white absolute bottom-0 right-0" />
                                      </button>
                                    )}
                                    {receiptUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setFinanceLightbox({
                                            url: receiptUrl,
                                            title: `Foto Nota / Struk · ${b.billNumber}`,
                                          })
                                        }
                                        className="relative w-8 h-8 rounded-md overflow-hidden border border-cyan-500/50 cursor-pointer hover:scale-105 transition-transform"
                                        title="Perbesar Nota / Struk"
                                      >
                                        <img src={receiptUrl} alt="Nota" className="w-full h-full object-cover" />
                                        <ZoomIn className="w-2.5 h-2.5 text-white force-text-white absolute bottom-0 right-0" />
                                      </button>
                                    )}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold">{b.supplierName}</div>
                                  <div className="text-[10px] text-slate-400">{b.description}</div>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {fl ? (
                                  <>
                                    <span
                                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold border whitespace-nowrap ${
                                        fl.expenseCategory === 'BEBAN_PAJAK_PERAWATAN_ARMADA'
                                          ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:text-indigo-800'
                                          : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800'
                                      }`}
                                    >
                                      {fl.coaLabel} ({fl.coaCode})
                                    </span>
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-slate-800 text-slate-200 border border-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-800">
                                      Plat: {fl.plateNumber}
                                    </span>
                                  </>
                                ) : mappedCoa ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/35 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:text-indigo-800">
                                    COA {mappedCoa}
                                  </span>
                                ) : null}
                                {b.source === 'MANUAL' && renderMakerBadge(b.remaining <= 0 ? 'DISETUJUI_MANAGER' : apprStatus)}
                              </div>
                              {!fl && b.source === 'MANUAL' &&
                                'paymentRequestStatus' in b &&
                                b.paymentRequestStatus === 'MENUNGGU_APPROVAL_MANAGER' && (
                                  <div className="text-[9.5px] font-bold text-amber-400">
                                    Pengajuan pelunasan sedang menunggu Manager
                                  </div>
                                )}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap font-mono">{b.dueDate}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-amber-400">
                              {b.remaining <= 0 ? formatRp(b.amount) : formatRp(b.remaining)}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {b.remaining <= 0 ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 border border-emerald-500/40">
                                  {fl ? `DISETUJUI / LUNAS • ${fl.paidAccountName || 'KAS/BANK'}` : 'DISETUJUI / LUNAS'}
                                </span>
                              ) : isAwaitingFinanceCheck ? (
                                <button
                                  type="button"
                                  onClick={() => openVerifyBillModal(b.id)}
                                  className="px-2.5 py-1 rounded-full pillow text-white force-text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer active:scale-95"
                                >
                                  <Send className="w-3 h-3 text-white force-text-white" />
                                  <span className="text-white force-text-white">Verifikasi &amp; Ajukan</span>
                                </button>
                              ) : isAwaitingManager ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 [body.light-theme_&]:text-amber-700">
                                  <Lock className="w-3 h-3 shrink-0" />
                                  <span>Read-only · Tunggu Manager</span>
                                </span>
                              ) : fl ? (
                                apprStatus === 'DITOLAK_MANAGER' ? (
                                  <span className="text-[10px] font-bold text-rose-400">Ditolak Manager</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openSettleFleetBillModal(b.id)}
                                    className="px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold force-text-white text-[10px] cursor-pointer active:scale-95"
                                  >
                                    Tandai Lunas
                                  </button>
                                )
                              ) : b.source === 'MANUAL' ? (
                                'paymentRequestStatus' in b && b.paymentRequestStatus === 'MENUNGGU_APPROVAL_MANAGER' ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400">
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span>Bayar Menunggu Manager</span>
                                  </span>
                                ) : apprStatus === 'DITOLAK_MANAGER' ? (
                                  <span className="text-[10px] font-bold text-rose-400">Ditolak</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handlePayApBill(b.id)}
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold force-text-white text-[10.5px] cursor-pointer"
                                  >
                                    Ajukan Pelunasan
                                  </button>
                                )
                              ) : (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                  Dari PO
                                </span>
                              )}
                            </td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })()}
          </div>
        )}

        {/* ==================== 5. LAPORAN KEUANGAN (FinancialReportPanel B2B) ==================== */}
        {activeTab === 'laporan' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Filter Periode:</span>
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value as 'month' | 'year' | 'all')}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                >
                  <option value="all">Semua Periode</option>
                  <option value="month">Bulan Ini</option>
                  <option value="year">Tahun Ini</option>
                </select>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Periode Aktif: <strong className="text-emerald-400 [body.light-theme_&]:text-emerald-700">{activeReportPeriodLabel}</strong>
              </span>
            </div>

            <FinancialReportPanel
              reportData={financialReportData}
              periodLabel={activeReportPeriodLabel}
              onExportCsv={handleExportReportCsv}
              onPrintPdf={handlePrintReportPdf}
            />
          </div>
        )}

        {/* ==================== 6. TUTUP BUKU & AUDIT ==================== */}
        {activeTab === 'tutup-buku' && (
          <div className="space-y-3">
            {/* Filter Periode Bulanan (Bahasa Indonesia konsisten) */}
            <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-black text-white [body.light-theme_&]:text-slate-900">Filter Periode:</span>
                {renderIndonesianMonthPicker(
                  auditPeriodFilter,
                  (nextYm) => {
                    setAuditPeriodFilter(nextYm);
                    if (nextYm) setClosePeriodForm((prev) => ({ ...prev, period: nextYm }));
                  },
                  { allowEmpty: true, emptyLabel: 'Semua Bulan' }
                )}
                {auditPeriodFilter && (
                  <button
                    type="button"
                    onClick={() => setAuditPeriodFilter('')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold force-text-white text-[11px] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                Menampilkan: <strong className="text-cyan-400 [body.light-theme_&]:text-cyan-700">{auditPeriodFilter ? formatMonthId(auditPeriodFilter) : 'Semua Periode'}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="glass-panel petty-card-emerald p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">
                  Status Kunci Buku ({formatMonthLabel(selectedPeriodTarget)})
                </span>
                <div className={`text-base font-black mt-0.5 ${currentPeriodLocked ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {currentPeriodLocked ? 'TERKUNCI' : 'TERBUKA'}
                </div>
              </div>
              <div className="glass-panel petty-card-cyan p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">Periode Ditutup</span>
                <div className="text-base font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                  {filteredClosedPeriods.length} Periode
                </div>
              </div>
              <div className="glass-panel petty-card-amber p-3 rounded-xl">
                <span className="text-[10px] font-black uppercase text-slate-400">Log Audit Mikro</span>
                <div className="text-base font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-0.5">
                  {microAuditLogs.length} Log
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              {/* Pre-Closing Checklist & Close Period Form */}
              <div className="lg:col-span-5 glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3">
                <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                  Daftar Periksa Sebelum Tutup Buku
                </h4>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60 [body.light-theme_&]:bg-slate-50">
                    <span>Neraca Saldo Jurnal Seimbang</span>
                    {journalSummary.isBalanced ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-400" />
                    )}
                  </div>
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60 [body.light-theme_&]:bg-slate-50">
                    <span>Piutang Terbuka (AR)</span>
                    <span className="font-mono font-bold">{coreMetrics.activeArList.length} nota</span>
                  </div>
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60 [body.light-theme_&]:bg-slate-50">
                    <span>Hutang Terbuka (AP)</span>
                    <span className="font-mono font-bold">{coreMetrics.allPayables.filter((p) => p.remaining > 0).length} tagihan</span>
                  </div>
                </div>

                <form onSubmit={handleClosePeriod} className="space-y-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                  <label className="text-[11px] font-bold block">Pilih Periode Tutup Buku</label>
                  {renderIndonesianMonthPicker(
                    closePeriodForm.period,
                    (nextYm) => {
                      if (nextYm) setClosePeriodForm({ ...closePeriodForm, period: nextYm });
                    },
                    {
                      className:
                        'flex-1 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900',
                    }
                  )}
                  <div>
                    <label className="text-[11px] font-bold block mb-1">
                      Alasan / Keterangan Tutup Buku <span className="text-rose-400">*</span>
                    </label>
                    <input
                      placeholder="Contoh: Rekonsiliasi kas/bank, AR/AP, dan jurnal periode selesai..."
                      value={closePeriodForm.notes}
                      onChange={(e) => setClosePeriodForm({ ...closePeriodForm, notes: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white force-text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.99]"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Ajukan Tutup Buku Periode</span>
                  </button>
                </form>
              </div>

              {/* Closed Periods History */}
              <div className="lg:col-span-7 glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
                <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                    Riwayat Periode Tutup Buku
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2">Periode</th>
                        <th className="px-3 py-2 text-right">Pendapatan</th>
                        <th className="px-3 py-2 text-right">Laba Bersih</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredClosedPeriods.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-5 text-center text-slate-400">
                            Belum ada periode yang ditutup pada filter ini.
                          </td>
                        </tr>
                      ) : (
                        filteredClosedPeriods.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2">
                              <div className="font-bold">{p.label}</div>
                              <div className="text-[10px] text-slate-400">{p.closedAt}</div>
                              {p.notes && (
                                <div className="text-[10px] text-slate-300 [body.light-theme_&]:text-slate-600 mt-0.5 line-clamp-1">
                                  Alasan: {p.notes}
                                </div>
                              )}
                              {(p.managerNotes || p.rejectionReason) && (
                                <div className="text-[10px] text-amber-300 [body.light-theme_&]:text-amber-700 mt-0.5 line-clamp-1">
                                  Disposisi Manager: {p.managerNotes || p.rejectionReason}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{formatRp(p.snapshotRevenue)}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold">{formatRp(p.snapshotNetProfit)}</td>
                            <td className="px-3 py-2 space-y-1">
                              <div>
                                <span
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    p.status === 'TERKUNCI'
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                      : p.status === 'MENUNGGU_PERSETUJUAN'
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                      : p.status === 'DITOLAK'
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                      : 'bg-slate-700/60 text-slate-200 border border-slate-600'
                                  }`}
                                >
                                  {p.status}
                                </span>
                              </div>
                              {renderMakerBadge(
                                p.approvalStatus ??
                                  (p.status === 'MENUNGGU_PERSETUJUAN'
                                    ? 'MENUNGGU_APPROVAL_MANAGER'
                                    : p.status === 'DITOLAK'
                                    ? 'DITOLAK_MANAGER'
                                    : 'DISETUJUI_MANAGER')
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="flex flex-col items-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handlePrintClosedPeriodPdf(p)}
                                  title="Cetak Berita Acara Tutup Buku (A4 PDF)"
                                  className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-[10px] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>Cetak PDF</span>
                                </button>
                                {p.status === 'TERKUNCI' ? (
                                  <span className="text-[9.5px] font-mono text-emerald-400">
                                    Disetujui Manager
                                  </span>
                                ) : p.status === 'MENUNGGU_PERSETUJUAN' ? (
                                  <span className="text-[9.5px] font-mono text-amber-400">
                                    Menunggu Approval
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePeriodStatus(p.id)}
                                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold force-text-white text-[10px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Ajukan Ulang</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Audit Trail Mikro */}
            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
              <div className="p-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                    Log Audit Mikro Keuangan &amp; Jurnal ({microAuditLogs.length})
                  </h4>
                  <p className="text-[10px] text-slate-400">
                    Gabungan jejak aksi manual Finance serta entri otomatis jurnal double-entry sesuai filter periode.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Cari log audit mikro..."
                      className="pl-8 pr-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleExportAuditLogsCsv}
                    className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Waktu</th>
                      <th className="px-3 py-2">Aksi</th>
                      <th className="px-3 py-2">Modul</th>
                      <th className="px-3 py-2">Rincian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {microAuditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-5 text-center text-slate-400">
                          Belum ada log audit mikro pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      microAuditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-3 py-2 font-mono text-[10.5px] whitespace-nowrap">{log.timestamp}</td>
                          <td className="px-3 py-2 font-mono font-bold text-cyan-400 [body.light-theme_&]:text-cyan-700 whitespace-nowrap">
                            {log.action}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">{log.module}</td>
                          <td className="px-3 py-2">{log.detail}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Modal Singkat: Alasan / Keterangan Pengajuan Tutup Buku Periode */}
      {closePeriodModalState && createPortal(
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg max-h-[88vh] flex flex-col rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-rose-500/40 [body.light-theme_&]:border-rose-300 shadow-2xl overflow-hidden my-auto text-slate-100 [body.light-theme_&]:text-slate-900">
            <div className="shrink-0 px-4 py-3 bg-slate-950/80 [body.light-theme_&]:bg-rose-50 border-b border-slate-800 [body.light-theme_&]:border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 [body.light-theme_&]:text-rose-600 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black">
                    {closePeriodModalState.mode === 'resubmit'
                      ? `Ajukan Ulang Tutup Buku • ${closePeriodModalState.label}`
                      : `Ajukan Tutup Buku • ${closePeriodModalState.label}`}
                  </h3>
                  <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Alasan &amp; ringkasan rekonsiliasi akan diteruskan ke Berita Acara Manager
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClosePeriodModalState(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSubmitClosePeriod} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Kas &amp; Bank:</span>
                    <span className="font-mono font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700">
                      {formatRp(treasuryBalances.totalBalance !== 0 ? treasuryBalances.totalBalance : journalMetrics.cashBalance)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Jurnal (Debit = Kredit):</span>
                    <span className={`font-bold ${journalSummary.isBalanced ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700' : 'text-rose-400'}`}>
                      {journalSummary.isBalanced ? 'Seimbang ✓' : `Selisih ${formatRp(journalSummary.diff)}`}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Pendapatan Periode:</span>
                    <span className="font-mono font-bold text-cyan-400 [body.light-theme_&]:text-cyan-700">
                      {formatRp(journalMetrics.revenue || coreMetrics.totalRevenue)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Laba Bersih:</span>
                    <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">
                      {formatRp(journalMetrics.netProfit || coreMetrics.netProfit)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-black flex items-center justify-between">
                    <span>
                      Alasan / Keterangan Tutup Buku <span className="text-rose-400">*</span>
                    </span>
                    <span className="text-[10px] font-normal text-slate-400">Wajib diisi Finance</span>
                  </label>
                  <textarea
                    rows={3}
                    autoFocus
                    value={closePeriodModalState.reason}
                    onChange={(e) =>
                      setClosePeriodModalState((prev) =>
                        prev ? { ...prev, reason: e.target.value, error: '' } : prev
                      )
                    }
                    placeholder="Jelaskan dasar penutupan buku (contoh: Rekonsiliasi mutasi bank, verifikasi AR/AP, dan posting seluruh jurnal periode telah selesai)..."
                    className={`w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border text-xs text-white [body.light-theme_&]:text-slate-900 focus:outline-none resize-none ${
                      closePeriodModalState.error
                        ? 'border-rose-500 ring-1 ring-rose-500/40'
                        : 'border-slate-700 [body.light-theme_&]:border-slate-300 focus:border-rose-400'
                    }`}
                  />
                  {closePeriodModalState.error && (
                    <p className="text-[11px] font-bold text-rose-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{closePeriodModalState.error}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0 px-4 py-3 bg-slate-950/80 [body.light-theme_&]:bg-slate-50 border-t border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClosePeriodModalState(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white force-text-white text-xs font-black shadow-md cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Kirim ke Berita Acara Manager</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Tandai Lunas Beban Armada (potong Kas/Bank, masuk Laba Bersih, sync Armada) */}
      {settleFleetBill && settleFleetBill.fleetLink && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettleFleetBill(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 [body.light-theme_&]:text-emerald-700" />
                <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                  Pelunasan Beban Armada
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSettleFleetBill(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmSettleFleetBill} className="p-4 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950/90 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {settleFleetBill.billNumber}
                  </span>
                  <span className="font-mono font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
                    {formatRp(settleFleetBill.amount)}
                  </span>
                </div>
                <div className="text-[11px] font-bold text-white [body.light-theme_&]:text-slate-900">
                  {settleFleetBill.fleetLink.coaLabel} ({settleFleetBill.fleetLink.coaCode})
                </div>
                <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Plat: <strong>{settleFleetBill.fleetLink.plateNumber}</strong>
                  {settleFleetBill.fleetLink.driverName && settleFleetBill.fleetLink.driverName !== '-'
                    ? ` • Sales/Supir: ${settleFleetBill.fleetLink.driverName}`
                    : ''}
                  {` • Jatuh Tempo: ${settleFleetBill.dueDate}`}
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Potong dari Akun Kas / Bank *
                </label>
                <select
                  value={settleAccountId}
                  onChange={(e) => setSettleAccountId(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                >
                  {treasuryAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.type}) — Saldo: {formatRp(treasuryBalances.balanceMap[acc.id] ?? 0)}
                    </option>
                  ))}
                  <option value="COA-1102">Bank Operasional Utama (1102)</option>
                  <option value="COA-1101">Kas Tunai &amp; Kas Kecil (1101)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Tanggal Pelunasan
                </label>
                <input
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                />
              </div>

              <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-relaxed">
                Otomatis memotong saldo Kas/Bank, memposting jurnal ke <strong>{settleFleetBill.fleetLink.coaLabel}</strong> (mengurangi <strong>Laba Bersih Operasional</strong>), dan mengubah status di modul Armada menjadi <strong>Lunas</strong>.
              </p>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSettleFleetBill(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white force-text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Konfirmasi Lunas</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Verifikasi Finance (Checker) sebelum diajukan ke Approval Manager */}
      {verifyBill && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVerifyBill(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-sky-500/40 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-200 shadow-2xl overflow-hidden">
            <div className="hero-pillow px-4 py-3 flex items-center justify-between gap-2">
              <div className="relative z-10 flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-white force-text-white shrink-0" />
                <h3 className="text-sm font-black text-white force-text-white truncate">
                  Verifikasi Finance (Checker)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyBill(null)}
                className="relative z-10 p-1 rounded-full bg-white/20 text-white force-text-white cursor-pointer"
              >
                <X className="w-4 h-4 text-white force-text-white" />
              </button>
            </div>
            <form onSubmit={handleConfirmVerifyBill} className="p-4 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950/90 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {verifyBill.billNumber}
                  </span>
                  <span className="font-mono font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
                    {formatRp(verifyBill.amount)}
                  </span>
                </div>
                <div className="text-[11px] font-bold text-white [body.light-theme_&]:text-slate-900">
                  {verifyBill.supplierName}
                </div>
                <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Terbit: {verifyBill.issueDate} · Jatuh Tempo: {verifyBill.dueDate}
                </div>
              </div>

              {(verifyBill.evidencePhotoUrl ||
                verifyBill.receiptPhotoUrl ||
                verifyBill.fleetLink?.damagePhotoUrl ||
                verifyBill.fleetLink?.receiptPhotoUrl) && (
                <div className="flex items-center gap-2">
                  {(verifyBill.evidencePhotoUrl || verifyBill.fleetLink?.damagePhotoUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setFinanceLightbox({
                          url: (verifyBill.evidencePhotoUrl || verifyBill.fleetLink?.damagePhotoUrl)!,
                          title: `Foto Kondisi / Bukti · ${verifyBill.billNumber}`,
                        })
                      }
                      className="relative w-20 h-16 rounded-xl overflow-hidden border border-rose-500/50 cursor-pointer"
                    >
                      <img
                        src={(verifyBill.evidencePhotoUrl || verifyBill.fleetLink?.damagePhotoUrl)!}
                        alt="Bukti kondisi"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0 inset-x-0 bg-black/60 text-[9px] text-white force-text-white font-bold">
                        Bukti Foto
                      </span>
                    </button>
                  )}
                  {(verifyBill.receiptPhotoUrl || verifyBill.fleetLink?.receiptPhotoUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setFinanceLightbox({
                          url: (verifyBill.receiptPhotoUrl || verifyBill.fleetLink?.receiptPhotoUrl)!,
                          title: `Foto Nota / Struk · ${verifyBill.billNumber}`,
                        })
                      }
                      className="relative w-20 h-16 rounded-xl overflow-hidden border border-cyan-500/50 cursor-pointer"
                    >
                      <img
                        src={(verifyBill.receiptPhotoUrl || verifyBill.fleetLink?.receiptPhotoUrl)!}
                        alt="Foto nota"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0 inset-x-0 bg-black/60 text-[9px] text-white force-text-white font-bold">
                        Nota / Struk
                      </span>
                    </button>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Konfirmasi Pemetaan Pos Akun COA *
                </label>
                <select
                  value={verifyCoaCode}
                  onChange={(e) => setVerifyCoaCode(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                >
                  {FINANCE_EXPENSE_COA_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Alasan / Catatan Pemeriksaan Checker
                </label>
                <textarea
                  rows={2}
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                />
              </div>

              <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-relaxed">
                Setelah diajukan, pengajuan akan masuk ke tab <strong>Approval Biaya</strong> Manager dengan status terkunci <em>read-only</em> (<strong>Menunggu Approval Manager</strong>). Jurnal &amp; status Lunas diposting otomatis setelah Manager menyetujui.
              </p>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setVerifyBill(null)}
                  className="px-3.5 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-full pillow text-white force-text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Send className="w-3.5 h-3.5 text-white force-text-white" />
                  <span className="text-white force-text-white">Ajukan Approval ke Manager</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Lightbox Preview Bukti Finance */}
      {financeLightbox && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setFinanceLightbox(null)}
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white force-text-white truncate">
                {financeLightbox.title}
              </span>
              <button
                type="button"
                onClick={() => setFinanceLightbox(null)}
                className="p-1 rounded-full bg-slate-800 text-slate-200 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 flex items-center justify-center bg-black/50 max-h-[75vh] overflow-auto">
              <img
                src={financeLightbox.url}
                alt={financeLightbox.title}
                className="max-h-[68vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Shared A4 Print Preview Modal / Portal */}
      <FinancePrintPreview report={printReport} onClose={() => setPrintReport(null)} />
    </div>
  );
};

export default FinanceAccountingView;

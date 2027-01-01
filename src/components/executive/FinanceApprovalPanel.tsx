import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Wallet,
  ArrowLeftRight,
  Lock,
  BookOpen,
  FileText,
  FileCheck2,
  ShieldCheck,
  AlertTriangle,
  User,
  Landmark,
  Check,
  X,
  Printer,
  ZoomIn,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  FinanceApprovalStatus,
  JOURNAL_SOURCE_LABELS,
  createJournalVoucher,
  getTodayIsoDate,
  isJournalEffective,
  mapPettyCashCategoryToExpenseAccount,
  resolveAccountName,
} from '../../utils/accounting';
import {
  FINANCE_STORAGE_KEYS,
  FINANCE_STORE_UPDATED_EVENT,
  TreasuryAccount,
  TreasuryMutation,
  ManualApBill,
  ClosedPeriodRecord,
  loadFinanceArray,
  saveFinanceArray,
  appendFinanceAuditLog,
  computeTreasuryTotalBalance,
  isApBillEffective,
  isClosedPeriodLocked,
  syncFleetStatusFromPaidBill,
} from '../../services/financeApprovalStore';

import { createPdfReportPayload, PdfReportPayload } from '../../utils/financeExport';
import { FinancePrintPreview } from '../finance/FinancePrintPreview';

export interface SalaryAdjustmentRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  role: string;
  currentSalary: number;
  proposedSalary: number;
  differenceAmount: number;
  differencePercent: number;
  adjustmentType: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'AUTO_KPI_TENURE';
  effectiveDate: string;
  reason: string;
  supportingNotes?: string;
  status: FinanceApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface FinanceApprovalPanelProps {
  onNotify?: (msg: string) => void;
}

type QueueFilter = 'MENUNGGU' | 'SEMUA' | 'DISETUJUI' | 'DITOLAK';
type ModuleFilter = 'ALL' | 'KAS_KECIL' | 'JURNAL' | 'AP' | 'TUTUP_BUKU' | 'GAJI_HRD';

const formatRp = (val: number): string => {
  const safe = Number.isFinite(val) ? Math.round(val) : 0;
  const prefix = safe < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${Math.abs(safe).toLocaleString('id-ID')}`;
};

const nowLabel = (): string =>
  new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const renderStatusBadge = (status: FinanceApprovalStatus) => {
  if (status === 'MENUNGGU_VERIFIKASI_FINANCE') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-sky-500/20 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800 border border-sky-500/40 whitespace-nowrap">
        <Clock className="w-3 h-3 shrink-0" />
        <span>MENUNGGU VERIFIKASI FINANCE</span>
      </span>
    );
  }
  if (status === 'MENUNGGU_APPROVAL_MANAGER') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 border border-amber-500/40 whitespace-nowrap">
        <Clock className="w-3 h-3 shrink-0" />
        <span>MENUNGGU APPROVAL MANAGER</span>
      </span>
    );
  }
  if (status === 'DITOLAK_MANAGER') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-rose-500/20 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800 border border-rose-500/40 whitespace-nowrap">
        <XCircle className="w-3 h-3 shrink-0" />
        <span>DITOLAK MANAGER</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 border border-emerald-500/40 whitespace-nowrap">
      <CheckCircle2 className="w-3 h-3 shrink-0" />
      <span>DISETUJUI / LUNAS</span>
    </span>
  );
};

export const FinanceApprovalPanel: React.FC<FinanceApprovalPanelProps> = ({ onNotify }) => {
  const { state, dispatch } = useOmniFlow();
  const {
    pettyCashList = [],
    pettyCashPlafon = 0,
    journalEntries = [],
    coaAccounts = [],
    piutang = [],
    purchaseOrders = [],
  } = state;

  const [treasuryAccounts, setTreasuryAccounts] = useState<TreasuryAccount[]>(() =>
    loadFinanceArray<TreasuryAccount>(FINANCE_STORAGE_KEYS.treasuryAccounts)
  );
  const [treasuryMutations, setTreasuryMutations] = useState<TreasuryMutation[]>(() =>
    loadFinanceArray<TreasuryMutation>(FINANCE_STORAGE_KEYS.treasuryMutations)
  );
  const [apBills, setApBills] = useState<ManualApBill[]>(() =>
    loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills)
  );
  const [closedPeriods, setClosedPeriods] = useState<ClosedPeriodRecord[]>(() =>
    loadFinanceArray<ClosedPeriodRecord>(FINANCE_STORAGE_KEYS.closedPeriods)
  );

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('MENUNGGU');
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('ALL');
  const [printReport, setPrintReport] = useState<PdfReportPayload | null>(null);
  const [salaryAdjustments, setSalaryAdjustments] = useState<SalaryAdjustmentRecord[]>(() =>
    loadFinanceArray<SalaryAdjustmentRecord>('omniflow_hrd_salary_adjustments_v1')
  );
  const [hrdPayrolls, setHrdPayrolls] = useState<Array<{
    id: string;
    period: string;
    employeeId: string;
    employeeName: string;
    role: string;
    takeHomePay: number;
    status: FinanceApprovalStatus | 'DICAIRKAN';
    verifiedBy?: string;
    verifiedAt?: string;
    approvedBy?: string;
    approvedAt?: string;
  }>>(() => loadFinanceArray('omniflow_hrd_payrolls_v1'));
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);
  const [reviewingClosePeriodId, setReviewingClosePeriodId] = useState<string | null>(null);
  const [clauseChecked, setClauseChecked] = useState(false);
  const [managerDispositionNotes, setManagerDispositionNotes] = useState('');
  const [modalValidationError, setModalValidationError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setTreasuryAccounts(loadFinanceArray<TreasuryAccount>(FINANCE_STORAGE_KEYS.treasuryAccounts));
      setTreasuryMutations(loadFinanceArray<TreasuryMutation>(FINANCE_STORAGE_KEYS.treasuryMutations));
      setApBills(loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills));
      setClosedPeriods(loadFinanceArray<ClosedPeriodRecord>(FINANCE_STORAGE_KEYS.closedPeriods));
      setSalaryAdjustments(loadFinanceArray<SalaryAdjustmentRecord>('omniflow_hrd_salary_adjustments_v1'));
      setHrdPayrolls(loadFinanceArray('omniflow_hrd_payrolls_v1'));
    };
    window.addEventListener(FINANCE_STORE_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FINANCE_STORE_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const notify = (msg: string) => {
    if (onNotify) onNotify(msg);
  };

  // ==================== READ-ONLY MONITORING METRICS (Rp 0 when empty) ====================
  const monitoring = useMemo(() => {
    const treasury = computeTreasuryTotalBalance(treasuryAccounts, treasuryMutations);

    // Journal 11xx cash balance (ONLY effective approved/auto journals)
    let journalCash = 0;
    journalEntries.filter(isJournalEffective).forEach((j) => {
      j.lines.forEach((l) => {
        const c = l.accountCode.trim();
        if (c === '1101' || c === '1102' || c === '1103') {
          journalCash += (Number(l.debit) || 0) - (Number(l.credit) || 0);
        }
      });
    });

    const approvedPettyOut = pettyCashList
      .filter((p) => p.status === 'DISETUJUI')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const pettyRemaining = Math.max(0, (Number(pettyCashPlafon) || 0) - approvedPettyOut);
    const cashPosition =
      treasury.totalBalance !== 0 ? treasury.totalBalance : journalCash;

    const arOutstanding = piutang
      .filter((r) => r.status !== 'LUNAS' && (Number(r.amount) || 0) > 0)
      .reduce((s, r) => s + (Number(r.amount) || 0), 0);

    const poApOutstanding = purchaseOrders
      .filter((po) => po.status !== 'DITOLAK' && po.status !== 'SELESAI_DITERIMA' && po.status !== 'LUNAS')
      .reduce((s, po) => s + Number(po.totalAmount ?? (po as { totalCost?: number }).totalCost ?? 0), 0);
    const manualApOutstanding = apBills
      .filter(isApBillEffective)
      .reduce((s, b) => s + Math.max(0, (Number(b.amount) || 0) - (Number(b.paidAmount) || 0)), 0);
    const apOutstanding = poApOutstanding + manualApOutstanding;

    const lockedPeriods = closedPeriods.filter(isClosedPeriodLocked).length;
    const pendingPeriods = closedPeriods.filter(
      (p) => p.status === 'MENUNGGU_PERSETUJUAN' || p.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
    ).length;

    let totalJournalDebit = 0;
    let totalJournalCredit = 0;
    const effectiveJournals = journalEntries.filter(isJournalEffective);
    effectiveJournals.forEach((j) => {
      totalJournalDebit += Number(j.totalDebit) || 0;
      totalJournalCredit += Number(j.totalCredit) || 0;
    });
    const journalDiff = Math.abs(totalJournalDebit - totalJournalCredit);
    const journalBalanced = journalDiff < 1;

    const arCount = piutang.filter((r) => r.status !== 'LUNAS' && (Number(r.amount) || 0) > 0).length;
    const apCount =
      purchaseOrders.filter(
        (po) => po.status !== 'DITOLAK' && po.status !== 'SELESAI_DITERIMA' && po.status !== 'LUNAS'
      ).length +
      apBills
        .filter(isApBillEffective)
        .filter((b) => Math.max(0, (Number(b.amount) || 0) - (Number(b.paidAmount) || 0)) > 0).length;

    return {
      cashPosition,
      pettyRemaining,
      arOutstanding,
      arCount,
      apOutstanding,
      apCount,
      lockedPeriods,
      pendingPeriods,
      journalBalanced,
      journalDiff,
      voucherCount: effectiveJournals.length,
    };
  }, [
    treasuryAccounts,
    treasuryMutations,
    journalEntries,
    pettyCashList,
    pettyCashPlafon,
    piutang,
    purchaseOrders,
    apBills,
    closedPeriods,
  ]);

  // ==================== UNIFIED APPROVAL QUEUE ====================
  type QueueItem = {
    uid: string;
    kind: 'KAS_KECIL' | 'JURNAL' | 'AP_NEW' | 'AP_PAY' | 'TUTUP_BUKU' | 'GAJI_HRD' | 'PAYROLL_BATCH';
    moduleGroup: Exclude<ModuleFilter, 'ALL'>;
    refId: string;
    title: string;
    subtitle: string;
    meta: string;
    amount: number;
    status: FinanceApprovalStatus;
    coaCode?: string;
    evidencePhotoUrl?: string;
    receiptPhotoUrl?: string;
    approvedInfo?: string;
  };

  const queueItems = useMemo<QueueItem[]>(() => {
    const items: QueueItem[] = [];

    // Only include items that have passed Finance (Checker) — exclude MENUNGGU_VERIFIKASI_FINANCE
    pettyCashList
      .filter((pc) => pc.status !== 'MENUNGGU_VERIFIKASI_FINANCE')
      .forEach((pc) => {
        const st: FinanceApprovalStatus =
          pc.status === 'DISETUJUI'
            ? 'DISETUJUI_MANAGER'
            : pc.status === 'DITOLAK'
            ? 'DITOLAK_MANAGER'
            : 'MENUNGGU_APPROVAL_MANAGER';
        const coaCode = pc.coaCode || mapPettyCashCategoryToExpenseAccount(pc.category || '');
        items.push({
          uid: `PC-${pc.id}`,
          kind: 'KAS_KECIL',
          moduleGroup: 'KAS_KECIL',
          refId: pc.id,
          title: `Pengajuan Kas Kecil • ${pc.category}`,
          subtitle: pc.description || '-',
          meta: `${pc.date} • Penerima: ${pc.recipientName || '-'}${pc.verifiedBy ? ` • Diverifikasi Finance` : ''}`,
          amount: Number(pc.amount) || 0,
          status: st,
          coaCode,
          evidencePhotoUrl: pc.evidencePhotoUrl,
          approvedInfo: pc.approvedAt ? `${pc.approvedBy || 'Manager'} (${pc.approvedAt})` : undefined,
        });
      });

    journalEntries
      .filter((j) => !j.isAuto)
      .forEach((j) => {
        const st: FinanceApprovalStatus = j.approvalStatus || 'DISETUJUI_MANAGER';
        items.push({
          uid: `JV-${j.id}`,
          kind: 'JURNAL',
          moduleGroup: 'JURNAL',
          refId: j.id,
          title: `Jurnal Umum Manual • ${j.voucherNumber}`,
          subtitle: j.description,
          meta: `${j.date} • ${JOURNAL_SOURCE_LABELS[j.source]} • Ref: ${j.reference} (${j.lines.length} baris)`,
          amount: Number(j.totalDebit) || 0,
          status: st,
          approvedInfo: j.approvedAt ? `${j.approvedBy || 'Manager'} (${j.approvedAt})` : undefined,
        });
      });

    apBills
      .filter((b) => b.approvalStatus !== 'MENUNGGU_VERIFIKASI_FINANCE')
      .forEach((b) => {
        const createStatus: FinanceApprovalStatus = b.approvalStatus || 'DISETUJUI_MANAGER';
        const mappedCoa = b.coaCode || b.fleetLink?.coaCode;
        const fleetPosMeta = b.fleetLink
          ? ` • Pos ${b.fleetLink.coaCode}: ${b.fleetLink.coaLabel}`
          : mappedCoa
          ? ` • Pos COA ${mappedCoa}`
          : '';
        items.push({
          uid: `APNEW-${b.id}`,
          kind: 'AP_NEW',
          moduleGroup: 'AP',
          refId: b.id,
          title: b.fleetLink
            ? `Beban Armada • ${b.billNumber}`
            : `Tagihan AP / Biaya • ${b.billNumber}`,
          subtitle: `${b.supplierName} — ${b.description}`,
          meta: `Terbit: ${b.issueDate} • Jatuh Tempo: ${b.dueDate}${fleetPosMeta}${b.verifiedAt ? ` • Terverifikasi Checker` : ''}`,
          amount: Number(b.amount) || 0,
          status: b.status === 'LUNAS' ? 'DISETUJUI_MANAGER' : createStatus,
          coaCode: mappedCoa,
          evidencePhotoUrl: b.evidencePhotoUrl || b.fleetLink?.damagePhotoUrl,
          receiptPhotoUrl: b.receiptPhotoUrl || b.fleetLink?.receiptPhotoUrl,
          approvedInfo: b.approvedAt ? `${b.approvedBy || 'Manager'} (${b.approvedAt})` : undefined,
        });

        if (b.paymentRequestStatus && !b.fleetLink) {
          items.push({
            uid: `APPAY-${b.id}`,
            kind: 'AP_PAY',
            moduleGroup: 'AP',
            refId: b.id,
            title: `Pelunasan AP • ${b.billNumber}`,
            subtitle: `Pengajuan bayar ke ${b.supplierName}`,
            meta: `Diajukan: ${b.requestedPayAt || b.issueDate}${fleetPosMeta}`,
            amount: Number(b.requestedPayAmount ?? (b.amount - b.paidAmount)) || 0,
            status: b.paymentRequestStatus,
            coaCode: mappedCoa,
            approvedInfo:
              b.paymentRequestStatus === 'DISETUJUI_MANAGER' && b.approvedAt
                ? `${b.approvedBy || 'Manager'} (${b.approvedAt})`
                : undefined,
          });
        }
      });

    closedPeriods.forEach((p) => {
      const st: FinanceApprovalStatus =
        p.approvalStatus ??
        (p.status === 'MENUNGGU_PERSETUJUAN'
          ? 'MENUNGGU_APPROVAL_MANAGER'
          : p.status === 'DITOLAK'
          ? 'DITOLAK_MANAGER'
          : 'DISETUJUI_MANAGER');
      items.push({
        uid: `CLS-${p.id}`,
        kind: 'TUTUP_BUKU',
        moduleGroup: 'TUTUP_BUKU',
        refId: p.id,
        title: `Permintaan Tutup Buku • ${p.label}`,
        subtitle: p.notes || 'Penutupan periode akuntansi bulanan',
        meta: `Pendapatan: ${formatRp(p.snapshotRevenue)} • Laba Bersih: ${formatRp(p.snapshotNetProfit)}`,
        amount: Number(p.snapshotNetProfit) || 0,
        status: st,
        approvedInfo: p.approvedAt ? `${p.approvedBy || 'Manager'} (${p.approvedAt})` : undefined,
      });
    });

    salaryAdjustments
      .filter((adj) => adj.status !== 'MENUNGGU_VERIFIKASI_FINANCE')
      .forEach((adj) => {
        items.push({
          uid: `ADJ-${adj.id}`,
          kind: 'GAJI_HRD',
          moduleGroup: 'GAJI_HRD',
          refId: adj.id,
          title: `Penyesuaian Gaji Karyawan • ${adj.employeeName}`,
          subtitle: `${adj.role} — Alasan: ${adj.reason}`,
          meta: `Efektif: ${adj.effectiveDate} • Lama: ${formatRp(adj.currentSalary)} → Baru: ${formatRp(adj.proposedSalary)} (${adj.differencePercent > 0 ? '+' : ''}${adj.differencePercent}%)`,
          amount: Math.abs(adj.differenceAmount),
          status: adj.status,
          coaCode: '6103',
          approvedInfo: adj.approvedAt ? `${adj.approvedBy || 'Manager'} (${adj.approvedAt})` : undefined,
        });
      });

    // HRD Payroll batches verified by Finance
    const payrollPeriods = Array.from(
      new Set(
        hrdPayrolls
          .filter((p) => p.status !== 'MENUNGGU_VERIFIKASI_FINANCE')
          .map((p) => p.period)
      )
    );
    payrollPeriods.forEach((period) => {
      const batch = hrdPayrolls.filter(
        (p) => p.period === period && p.status !== 'MENUNGGU_VERIFIKASI_FINANCE'
      );
      if (batch.length === 0) return;
      const totalThp = batch.reduce((s, p) => s + (Number(p.takeHomePay) || 0), 0);
      const anyPending = batch.some((p) => p.status === 'MENUNGGU_APPROVAL_MANAGER');
      const allRejected = batch.every((p) => p.status === 'DITOLAK_MANAGER');
      const st: FinanceApprovalStatus = anyPending
        ? 'MENUNGGU_APPROVAL_MANAGER'
        : allRejected
        ? 'DITOLAK_MANAGER'
        : 'DISETUJUI_MANAGER';
      items.push({
        uid: `PAYBATCH-${period}`,
        kind: 'PAYROLL_BATCH',
        moduleGroup: 'GAJI_HRD',
        refId: period,
        title: `Batch Payroll HRD • Periode ${period}`,
        subtitle: `Penggajian ${batch.length} staf aktif (Pos 6103 Beban Gaji & Komisi Penjualan)`,
        meta: `Diverifikasi Finance (Checker) • Siap posting jurnal otomatis saat disetujui`,
        amount: totalThp,
        status: st,
        coaCode: '6103',
        approvedInfo: batch[0]?.approvedAt ? `${batch[0].approvedBy || 'Manager'} (${batch[0].approvedAt})` : undefined,
      });
    });

    // Put pending items at the top
    return items.sort((a, b) => {
      const aP = a.status === 'MENUNGGU_APPROVAL_MANAGER' ? 0 : 1;
      const bP = b.status === 'MENUNGGU_APPROVAL_MANAGER' ? 0 : 1;
      return aP - bP;
    });
  }, [pettyCashList, journalEntries, apBills, closedPeriods, salaryAdjustments, hrdPayrolls]);

  const pendingTotal = queueItems.filter((i) => i.status === 'MENUNGGU_APPROVAL_MANAGER').length;
  const approvedTotal = queueItems.filter((i) => i.status === 'DISETUJUI_MANAGER').length;
  const rejectedTotal = queueItems.filter((i) => i.status === 'DITOLAK_MANAGER').length;

  const filteredQueue = useMemo(() => {
    return queueItems.filter((item) => {
      if (moduleFilter !== 'ALL' && item.moduleGroup !== moduleFilter) return false;
      if (queueFilter === 'MENUNGGU' && item.status !== 'MENUNGGU_APPROVAL_MANAGER') return false;
      if (queueFilter === 'DISETUJUI' && item.status !== 'DISETUJUI_MANAGER') return false;
      if (queueFilter === 'DITOLAK' && item.status !== 'DITOLAK_MANAGER') return false;
      return true;
    });
  }, [queueItems, moduleFilter, queueFilter]);

  // ==================== APPROVER ACTIONS ====================
  const openClosePeriodReviewModal = (periodId: string) => {
    setReviewingClosePeriodId(periodId);
    setClauseChecked(false);
    setManagerDispositionNotes('');
    setModalValidationError(null);
  };

  const handleClosePeriodDecision = (
    periodId: string,
    approve: boolean,
    dispositionNotes?: string
  ) => {
    const targetPeriod = closedPeriods.find((p) => p.id === periodId);
    if (!targetPeriod) return;
    const trimmedNotes = (dispositionNotes || '').trim();
    if (approve && !clauseChecked) {
      setModalValidationError('Centang klausul Berita Acara sebelum menyetujui & mengunci buku.');
      return;
    }
    if (!approve && !trimmedNotes) {
      setModalValidationError('Catatan / Disposisi Manager wajib diisi jika menolak permintaan tutup buku.');
      return;
    }

    const nextStatus: FinanceApprovalStatus = approve ? 'DISETUJUI_MANAGER' : 'DITOLAK_MANAGER';
    const stamp = nowLabel();
    const approver = 'Executive Manager';

    const nextPeriods = closedPeriods.map((p) =>
      p.id === periodId
        ? {
            ...p,
            status: approve ? ('TERKUNCI' as const) : ('DITOLAK' as const),
            approvalStatus: nextStatus,
            approvedBy: approver,
            approvedAt: stamp,
            clauseAccepted: approve ? true : false,
            managerNotes: trimmedNotes || undefined,
            rejectionReason: !approve ? trimmedNotes : undefined,
          }
        : p
    );
    setClosedPeriods(nextPeriods);
    saveFinanceArray(FINANCE_STORAGE_KEYS.closedPeriods, nextPeriods, true);
    appendFinanceAuditLog(
      approve ? 'APPROVE_TUTUP_BUKU' : 'TOLAK_TUTUP_BUKU',
      'Tutup Buku & Audit',
      `Permintaan Tutup Buku • ${targetPeriod.label} (Alasan Finance: ${targetPeriod.notes || '-'}) → ${
        approve ? 'TERKUNCI (DISETUJUI MANAGER)' : 'DITOLAK MANAGER'
      }${trimmedNotes ? ` | Disposisi: ${trimmedNotes}` : ''}`,
      approver
    );
    setReviewingClosePeriodId(null);
    setClauseChecked(false);
    setManagerDispositionNotes('');
    setModalValidationError(null);
    notify(
      approve
        ? `✓ Permintaan Tutup Buku • ${targetPeriod.label} DISETUJUI MANAGER — buku periode resmi TERKUNCI permanen.`
        : `Permintaan Tutup Buku • ${targetPeriod.label} DITOLAK MANAGER.`
    );
  };

  const handleDecision = (item: QueueItem, approve: boolean, customReason?: string) => {
    if (item.kind === 'TUTUP_BUKU') {
      openClosePeriodReviewModal(item.refId);
      return;
    }
    let reason = customReason;
    if (!approve && !reason) {
      const promptVal = window.prompt('Wajibkan Alasan Penolakan Pengajuan:', 'Dokumen belum lengkap / perlu revisi');
      if (!promptVal || !promptVal.trim()) return;
      reason = promptVal.trim();
    }
    const nextStatus: FinanceApprovalStatus = approve ? 'DISETUJUI_MANAGER' : 'DITOLAK_MANAGER';
    const stamp = nowLabel();
    const approver = 'Executive Manager';

    if (item.kind === 'KAS_KECIL') {
      const targetPc = pettyCashList.find((pc) => pc.id === item.refId);
      const updated = pettyCashList.map((pc) =>
        pc.id === item.refId
          ? {
              ...pc,
              status: approve ? ('DISETUJUI' as const) : ('DITOLAK' as const),
              approvedBy: approver,
              approvedAt: stamp,
            }
          : pc
      );
      dispatch({ type: 'SET_PETTY_CASH_LIST', payload: updated });

      if (approve && targetPc && item.amount > 0) {
        const expCode = targetPc.coaCode || mapPettyCashCategoryToExpenseAccount(targetPc.category || '');
        const pcEntry = createJournalVoucher({
          id: `AUTO-PC-${targetPc.id}`,
          voucherNumber: `JV-PC-${targetPc.id}`,
          date: getTodayIsoDate(),
          source: 'PETTY_CASH',
          reference: targetPc.id,
          description: `Beban Kas Kecil: ${targetPc.description || targetPc.category}`,
          isAuto: true,
          approvalStatus: 'DISETUJUI_MANAGER',
          lines: [
            {
              accountCode: expCode,
              accountName: resolveAccountName(expCode, coaAccounts),
              debit: item.amount,
              credit: 0,
            },
            {
              accountCode: '1101',
              accountName: resolveAccountName('1101', coaAccounts),
              debit: 0,
              credit: item.amount,
            },
          ],
        });
        if (pcEntry) {
          dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: pcEntry });
        }
      }

      appendFinanceAuditLog(
        approve ? 'APPROVE_KAS_KECIL' : 'TOLAK_KAS_KECIL',
        'Kas Kecil',
        `${item.refId} (${formatRp(item.amount)}) → ${approve ? 'DISETUJUI / LUNAS' : nextStatus}`,
        approver
      );
      notify(
        approve
          ? `✓ Pengajuan Kas Kecil ${item.refId} DISETUJUI / LUNAS & jurnal otomatis diposting.`
          : `Pengajuan Kas Kecil ${item.refId} DITOLAK MANAGER.`
      );
      return;
    }

    if (item.kind === 'JURNAL') {
      dispatch({
        type: 'UPDATE_JOURNAL_APPROVAL',
        payload: {
          id: item.refId,
          approvalStatus: nextStatus,
          approvedBy: approver,
          approvedAt: stamp,
        },
      });
      appendFinanceAuditLog(
        approve ? 'APPROVE_JURNAL' : 'TOLAK_JURNAL',
        'Jurnal Umum',
        `${item.title} (${formatRp(item.amount)}) → ${nextStatus}`,
        approver
      );
      notify(
        approve
          ? `✓ ${item.title} DISETUJUI MANAGER — Neraca Saldo & Laporan Keuangan ter-update.`
          : `${item.title} DITOLAK MANAGER.`
      );
      return;
    }

    if (item.kind === 'AP_NEW') {
      const target = apBills.find((b) => b.id === item.refId);
      const isDirectSettleExpense =
        Boolean(target?.fleetLink) ||
        Boolean(target?.coaCode && target.coaCode.startsWith('61'));
      const paidAtIso = new Date().toISOString();

      const nextBills = apBills.map((b) =>
        b.id === item.refId
          ? {
              ...b,
              approvalStatus: nextStatus,
              approvedBy: approver,
              approvedAt: stamp,
              ...(approve && isDirectSettleExpense
                ? {
                    paidAmount: b.amount,
                    status: 'LUNAS' as const,
                    isDraft: false,
                    paymentRequestStatus: 'DISETUJUI_MANAGER' as const,
                  }
                : {}),
            }
          : b
      );
      setApBills(nextBills);
      saveFinanceArray(FINANCE_STORAGE_KEYS.apBills, nextBills, true);

      if (approve && target && isDirectSettleExpense && item.amount > 0) {
        const fl = target.fleetLink;
        const debitCode = target.coaCode || fl?.coaCode || '6106';
        const voucher = createJournalVoucher({
          id: `AUTO-FLT-${target.id}`,
          voucherNumber: `JV-EXP-${target.billNumber}`,
          date: getTodayIsoDate(),
          source: fl ? 'FLEET_COST' : 'MANUAL',
          reference: target.billNumber,
          description: fl
            ? `${fl.coaLabel} • ${fl.plateNumber} (${target.billNumber})`
            : `${resolveAccountName(debitCode, coaAccounts)} • ${target.supplierName} (${target.billNumber})`,
          isAuto: true,
          approvalStatus: 'DISETUJUI_MANAGER',
          lines: [
            {
              accountCode: debitCode,
              accountName: resolveAccountName(debitCode, coaAccounts),
              debit: item.amount,
              credit: 0,
            },
            {
              accountCode: '1102',
              accountName: resolveAccountName('1102', coaAccounts),
              debit: 0,
              credit: item.amount,
            },
          ],
        });
        if (voucher) {
          dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: voucher });
        }
        if (fl) {
          syncFleetStatusFromPaidBill(
            { ...target, paidAmount: target.amount, status: 'LUNAS', isDraft: false },
            paidAtIso
          );
        }
      }

      appendFinanceAuditLog(
        approve ? 'APPROVE_TAGIHAN_AP' : 'TOLAK_TAGIHAN_AP',
        'AP & AR',
        `${item.title} (${formatRp(item.amount)}) → ${approve && isDirectSettleExpense ? 'DISETUJUI / LUNAS' : nextStatus}`,
        approver
      );
      notify(
        approve
          ? isDirectSettleExpense
            ? `✓ ${item.title} DISETUJUI / LUNAS — jurnal otomatis diposting & status disinkronkan.`
            : `✓ ${item.title} DISETUJUI MANAGER — masuk ke posisi Hutang (AP).`
          : `${item.title} DITOLAK MANAGER.`
      );
      return;
    }

    if (item.kind === 'AP_PAY') {
      const target = apBills.find((b) => b.id === item.refId);
      const nextBills = apBills.map((b) => {
        if (b.id !== item.refId) return b;
        if (approve) {
          return {
            ...b,
            paidAmount: b.amount,
            status: 'LUNAS' as const,
            paymentRequestStatus: 'DISETUJUI_MANAGER' as const,
            approvedBy: approver,
            approvedAt: stamp,
          };
        }
        return {
          ...b,
          paymentRequestStatus: 'DITOLAK_MANAGER' as const,
          approvedBy: approver,
          approvedAt: stamp,
        };
      });
      setApBills(nextBills);
      saveFinanceArray(FINANCE_STORAGE_KEYS.apBills, nextBills, true);

      // Auto-post balanced double-entry journal upon Manager approval of AP payment
      if (approve && target && item.amount > 0) {
        const fl = target.fleetLink;
        const debitCode = fl ? fl.coaCode : '2101';
        const payEntry = createJournalVoucher({
          id: `AUTO-APPAY-${target.id}`,
          voucherNumber: `JV-AP-${target.billNumber}`,
          date: getTodayIsoDate(),
          source: fl ? 'FLEET_COST' : 'PO_GRN',
          reference: target.billNumber,
          description: fl
            ? `${fl.coaLabel} • ${fl.plateNumber} (${target.billNumber})`
            : `Pelunasan AP ${target.supplierName} (${target.billNumber})`,
          isAuto: true,
          approvalStatus: 'DISETUJUI_MANAGER',
          lines: [
            {
              accountCode: debitCode,
              accountName: resolveAccountName(debitCode, coaAccounts),
              debit: item.amount,
              credit: 0,
            },
            {
              accountCode: '1102',
              accountName: resolveAccountName('1102', coaAccounts),
              debit: 0,
              credit: item.amount,
            },
          ],
        });
        if (payEntry) {
          dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: payEntry });
        }
        if (fl) {
          syncFleetStatusFromPaidBill(target, new Date().toISOString());
        }
      }

      appendFinanceAuditLog(
        approve ? 'APPROVE_PELUNASAN_AP' : 'TOLAK_PELUNASAN_AP',
        'AP & AR',
        `${item.title} (${formatRp(item.amount)}) → ${nextStatus}`,
        approver
      );
      notify(
        approve
          ? `✓ ${item.title} DISETUJUI MANAGER — status LUNAS & jurnal pelunasan diposting.`
          : `${item.title} DITOLAK MANAGER.`
      );
      return;
    }

    if (item.kind === 'GAJI_HRD') {
      const adjustments = loadFinanceArray<SalaryAdjustmentRecord>('omniflow_hrd_salary_adjustments_v1');
      const target = adjustments.find((a) => a.id === item.refId);
      const updated = adjustments.map((a) =>
        a.id === item.refId
          ? {
              ...a,
              status: nextStatus,
              approvedBy: approver,
              approvedAt: stamp,
            }
          : a
      );
      saveFinanceArray('omniflow_hrd_salary_adjustments_v1', updated);
      setSalaryAdjustments(updated);

      if (approve && target) {
        const currentEmployees = state.employees || [];
        const updatedEmployees = currentEmployees.map((emp) =>
          emp.id === target.employeeId
            ? { ...emp, baseSalaryPeriod: target.proposedSalary, baseSalaryDaily: Math.round(target.proposedSalary / 26) }
            : emp
        );
        dispatch({ type: 'SET_EMPLOYEES', payload: updatedEmployees });

        setPrintReport(
          createPdfReportPayload({
            title: 'SURAT KEPUTUSAN PENYESUAIAN GAJI',
            companyName: 'PT CAKRAWALA HALILINTAR — PUSAT OPERASIONAL & DISTRIBUSI',
            periodLabel: target.effectiveDate,
            sections: [
              {
                title: 'DETAIL PENYESUAIAN GAJI',
                columns: [
                  { label: 'Parameter', width: '40%' },
                  { label: 'Keterangan / Nilai', width: '60%' },
                ],
                rows: [
                  ['Nomor SK', `SK-GAJI/${target.id}`],
                  ['Nama Karyawan', target.employeeName],
                  ['Jabatan / Peran', target.role],
                  ['Gaji Pokok Lama', formatRp(target.currentSalary)],
                  ['Gaji Pokok Baru', formatRp(target.proposedSalary)],
                  ['Selisih Kenaikan', `${formatRp(target.differenceAmount)} (${target.differencePercent}%)`],
                  ['Tanggal Efektif', target.effectiveDate],
                  ['Alasan / Dasar', target.reason],
                  ['Disetujui Oleh', `${approver} pada ${stamp}`],
                ],
              },
            ],
            notes: 'Dokumen Keputusan Internal Kepegawaian. Sah dan berlaku efektif sejak tanggal yang ditetapkan.',
          })
        );
      }

      appendFinanceAuditLog(
        approve ? 'APPROVE_GAJI_HRD' : 'TOLAK_GAJI_HRD',
        'SDM & Gaji',
        `Karyawan: ${target?.employeeName || item.refId} → ${nextStatus}`,
        approver
      );

      notify(
        approve
          ? `✓ Penyesuaian Gaji ${target?.employeeName || item.refId} DISETUJUI / LUNAS & Gaji Pokok diperbarui.`
          : `Penyesuaian Gaji ${item.refId} DITOLAK MANAGER.`
      );
      return;
    }

    if (item.kind === 'PAYROLL_BATCH') {
      const updatedPayrolls = hrdPayrolls.map((p) =>
        p.period === item.refId && p.status === 'MENUNGGU_APPROVAL_MANAGER'
          ? {
              ...p,
              status: nextStatus,
              approvedBy: approver,
              approvedAt: stamp,
            }
          : p
      );
      setHrdPayrolls(updatedPayrolls);
      saveFinanceArray('omniflow_hrd_payrolls_v1', updatedPayrolls, true);

      if (approve && item.amount > 0) {
        const payJournal = createJournalVoucher({
          id: `AUTO-PAYROLL-${item.refId}`,
          voucherNumber: `JV-PAY-${item.refId}`,
          date: getTodayIsoDate(),
          source: 'MANUAL',
          reference: `PAYROLL-${item.refId}`,
          description: `Beban Gaji & Payroll Periode ${item.refId} (${item.subtitle})`,
          isAuto: true,
          approvalStatus: 'DISETUJUI_MANAGER',
          lines: [
            {
              accountCode: '6103',
              accountName: resolveAccountName('6103', coaAccounts),
              debit: item.amount,
              credit: 0,
            },
            {
              accountCode: '1102',
              accountName: resolveAccountName('1102', coaAccounts),
              debit: 0,
              credit: item.amount,
            },
          ],
        });
        if (payJournal) {
          dispatch({ type: 'ADD_JOURNAL_ENTRY', payload: payJournal });
        }
      }

      appendFinanceAuditLog(
        approve ? 'APPROVE_PAYROLL_HRD' : 'TOLAK_PAYROLL_HRD',
        'SDM & Gaji',
        `Batch Payroll ${item.refId} (${formatRp(item.amount)}) → ${approve ? 'DISETUJUI / LUNAS' : nextStatus}`,
        approver
      );
      notify(
        approve
          ? `✓ Batch Payroll ${item.refId} DISETUJUI / LUNAS & jurnal 6103 otomatis diposting.`
          : `Batch Payroll ${item.refId} DITOLAK MANAGER.`
      );
    }
  };

  return (
    <div className="space-y-3">
      {/* Header Banner */}
      <div className="glass-panel p-3.5 rounded-xl border border-amber-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-amber-300 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 [body.light-theme_&]:text-amber-700 flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 uppercase tracking-wide">
              Pusat Approval • Maker-Checker Monitor
            </h3>
            <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
              Monitoring read-only posisi keuangan &amp; otorisasi pengajuan lintas modul ERP B2B
            </p>
          </div>
        </div>
        <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 border border-amber-500/40">
          {pendingTotal} Menunggu Approval
        </span>
      </div>

      {/* 4 Glowing Read-Only Financial Monitoring KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="glass-panel petty-card-emerald p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.25)] [body.light-theme_&]:bg-white">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-400">
            <span>Posisi Kas &amp; Bank</span>
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-base sm:text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-1 truncate">
            {formatRp(monitoring.cashPosition)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            Sisa Kas Kecil: {formatRp(monitoring.pettyRemaining)}
          </div>
        </div>

        <div className="glass-panel petty-card-cyan p-3 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.25)] [body.light-theme_&]:bg-white">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-400">
            <span>Posisi Piutang (AR)</span>
            <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-base sm:text-lg font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-1 truncate">
            {formatRp(monitoring.arOutstanding)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            Read-only dari AR &amp; Penagihan
          </div>
        </div>

        <div className="glass-panel petty-card-amber p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] [body.light-theme_&]:bg-white">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-400">
            <span>Posisi Hutang (AP)</span>
            <FileText className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-base sm:text-lg font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-1 truncate">
            {formatRp(monitoring.apOutstanding)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            PO aktif + AP Disetujui Manager
          </div>
        </div>

        <div className="glass-panel petty-card-rose p-3 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.25)] [body.light-theme_&]:bg-white">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-400">
            <span>Status Tutup Buku</span>
            <Lock className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="text-base sm:text-lg font-black font-mono text-white [body.light-theme_&]:text-slate-900 mt-1">
            {monitoring.lockedPeriods} Terkunci
          </div>
          <div className="text-[10px] text-amber-400 [body.light-theme_&]:text-amber-700 font-bold mt-0.5">
            {monitoring.pendingPeriods} menunggu approval
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap p-1 gap-1 rounded-xl bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300">
          {([
            { id: 'MENUNGGU', label: `Menunggu (${pendingTotal})` },
            { id: 'SEMUA', label: `Semua (${queueItems.length})` },
            { id: 'DISETUJUI', label: `Disetujui (${approvedTotal})` },
            { id: 'DITOLAK', label: `Ditolak (${rejectedTotal})` },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setQueueFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                queueFilter === f.id
                  ? 'bg-emerald-600 text-white force-text-white'
                  : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value as ModuleFilter)}
          className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
        >
          <option value="ALL">Semua Jenis Pengajuan</option>
          <option value="KAS_KECIL">Kas Kecil</option>
          <option value="JURNAL">Jurnal Umum Manual</option>
          <option value="AP">Tagihan / Pelunasan AP</option>
          <option value="TUTUP_BUKU">Permintaan Tutup Buku</option>
          <option value="GAJI_HRD">Penyesuaian Gaji & Bonus (HRD)</option>
        </select>
      </div>

      {/* Approval Queue Table */}
      <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
          <h4 className="text-xs font-black uppercase tracking-wider text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-cyan-400" />
            <span>Antrean Otorisasi Finance &amp; Akuntansi ({filteredQueue.length})</span>
          </h4>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-3 py-2">Pengajuan &amp; Rincian</th>
                <th className="px-3 py-2 text-right">Nominal</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-right">Keputusan Manager</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200">
              {filteredQueue.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                    {queueFilter === 'MENUNGGU'
                      ? 'Tidak ada pengajuan keuangan yang menunggu approval Manager saat ini.'
                      : 'Belum ada data pengajuan dari modul Finance & Akuntansi.'}
                  </td>
                </tr>
              ) : (
                filteredQueue.map((item) => {
                  const isClosePeriodRow = item.kind === 'TUTUP_BUKU';
                  return (
                  <tr
                    key={item.uid}
                    onClick={isClosePeriodRow ? () => openClosePeriodReviewModal(item.refId) : undefined}
                    className={`hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50 transition-colors ${
                      isClosePeriodRow ? 'cursor-pointer' : ''
                    }`}
                  >
                    <td className="px-3 py-2.5 space-y-1">
                      <div className="flex items-start gap-2">
                        {(item.evidencePhotoUrl || item.receiptPhotoUrl) && (
                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            {item.evidencePhotoUrl && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxImage({
                                    url: item.evidencePhotoUrl!,
                                    title: `Bukti Foto · ${item.title}`,
                                  });
                                }}
                                className="relative w-9 h-9 rounded-lg overflow-hidden border border-rose-500/50 cursor-pointer hover:scale-105 transition-transform"
                                title="Perbesar Bukti Foto"
                              >
                                <img src={item.evidencePhotoUrl} alt="Bukti" className="w-full h-full object-cover" />
                                <ZoomIn className="w-2.5 h-2.5 text-white force-text-white absolute bottom-0.5 right-0.5 drop-shadow" />
                              </button>
                            )}
                            {item.receiptPhotoUrl && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxImage({
                                    url: item.receiptPhotoUrl!,
                                    title: `Foto Nota / Struk · ${item.title}`,
                                  });
                                }}
                                className="relative w-9 h-9 rounded-lg overflow-hidden border border-cyan-500/50 cursor-pointer hover:scale-105 transition-transform"
                                title="Perbesar Foto Nota / Struk"
                              >
                                <img src={item.receiptPhotoUrl} alt="Nota" className="w-full h-full object-cover" />
                                <ZoomIn className="w-2.5 h-2.5 text-white force-text-white absolute bottom-0.5 right-0.5 drop-shadow" />
                              </button>
                            )}
                          </div>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-bold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span>{item.title}</span>
                            {item.coaCode && (
                              <span className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:text-indigo-700 border border-indigo-500/35">
                                COA {item.coaCode}
                              </span>
                            )}
                            {isClosePeriodRow && (
                              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:text-indigo-700 border border-indigo-500/30">
                                Berita Acara
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                            {item.subtitle}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">{item.meta}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 whitespace-nowrap">
                      {formatRp(item.amount)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {renderStatusBadge(item.status)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {item.status === 'MENUNGGU_APPROVAL_MANAGER' ? (
                        isClosePeriodRow ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openClosePeriodReviewModal(item.refId);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white font-bold force-text-white text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-sm"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>Tinjau Berita Acara</span>
                          </button>
                        ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecision(item, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Setujui</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(item, false)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white font-bold force-text-white text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Tolak</span>
                          </button>
                        </div>
                        )
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[10px] font-mono text-slate-400">
                            {item.approvedInfo || (item.status === 'DISETUJUI_MANAGER' ? 'Disetujui Manager' : 'Ditolak Manager')}
                          </span>
                          {isClosePeriodRow && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openClosePeriodReviewModal(item.refId);
                              }}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 text-slate-200 [body.light-theme_&]:text-slate-700 border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Lihat Berita Acara</span>
                            </button>
                          )}
                          {item.kind === 'GAJI_HRD' && item.status === 'DISETUJUI_MANAGER' && (
                            <button
                              type="button"
                              onClick={() => {
                                const target = salaryAdjustments.find(a => a.id === item.refId);
                                if (target) {
                                  setPrintReport(
                                    createPdfReportPayload({
                                      title: 'SURAT KEPUTUSAN PENYESUAIAN GAJI',
                                      companyName: 'PT CAKRAWALA HALILINTAR — PUSAT OPERASIONAL & DISTRIBUSI',
                                      periodLabel: target.effectiveDate,
                                      sections: [
                                        {
                                          title: 'DETAIL PENYESUAIAN GAJI',
                                          columns: [
                                            { label: 'Parameter', width: '40%' },
                                            { label: 'Keterangan / Nilai', width: '60%' },
                                          ],
                                          rows: [
                                            ['Nomor SK', `SK-GAJI/${target.id}`],
                                            ['Nama Karyawan', target.employeeName],
                                            ['Jabatan / Peran', target.role],
                                            ['Gaji Pokok Lama', formatRp(target.currentSalary)],
                                            ['Gaji Pokok Baru', formatRp(target.proposedSalary)],
                                            ['Selisih Kenaikan', `${formatRp(target.differenceAmount)} (${target.differencePercent}%)`],
                                            ['Tanggal Efektif', target.effectiveDate],
                                            ['Alasan / Dasar', target.reason],
                                            ['Disetujui Oleh', target.approvedBy || 'Executive Manager'],
                                          ],
                                        },
                                      ],
                                      notes: 'Dokumen Keputusan Internal Kepegawaian. Sah dan berlaku efektif sejak tanggal yang ditetapkan.',
                                    })
                                  );
                                }
                              }}
                              className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold force-text-white text-[10px] flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Cetak SK PDF</span>
                            </button>
                          )}
                        </div>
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

      {/* Modal: Berita Acara & Klausul Persetujuan Tutup Buku */}
      {reviewingClosePeriodId && (() => {
        const reviewingPeriod = closedPeriods.find((p) => p.id === reviewingClosePeriodId);
        if (!reviewingPeriod) return null;

        const isPendingReview =
          reviewingPeriod.status === 'MENUNGGU_PERSETUJUAN' ||
          reviewingPeriod.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER';

        const snap = reviewingPeriod.reconciliationSnapshot;
        const recon = {
          cashBankMatched: snap?.cashBankMatched ?? true,
          cashBankBalance: snap?.cashBankBalance ?? monitoring.cashPosition,
          arApMatched: snap?.arApMatched ?? true,
          arOutstanding: snap?.arOutstanding ?? monitoring.arOutstanding,
          arCount: snap?.arCount ?? monitoring.arCount,
          apOutstanding: snap?.apOutstanding ?? monitoring.apOutstanding,
          apCount: snap?.apCount ?? monitoring.apCount,
          journalBalanced: snap?.journalBalanced ?? monitoring.journalBalanced,
          journalDiff: snap?.journalDiff ?? monitoring.journalDiff,
          voucherCount: snap?.voucherCount ?? monitoring.voucherCount,
          totalRevenue: snap?.totalRevenue ?? reviewingPeriod.snapshotRevenue,
          netProfit: snap?.netProfit ?? reviewingPeriod.snapshotNetProfit,
        };

        return createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
            <div className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl overflow-hidden my-auto bg-slate-900 [body.light-theme_&]:bg-white border-2 border-indigo-500/50 [body.light-theme_&]:border-indigo-300 shadow-2xl text-slate-100 [body.light-theme_&]:text-slate-900">
              {/* Modal Header */}
              <div className="shrink-0 px-4 py-3.5 bg-slate-950/90 [body.light-theme_&]:bg-indigo-50 border-b border-slate-800 [body.light-theme_&]:border-indigo-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/50 text-indigo-300 [body.light-theme_&]:text-indigo-700 flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black uppercase tracking-wide truncate">
                      Berita Acara Permintaan Tutup Buku
                    </h3>
                    <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
                      Periode {reviewingPeriod.label} ({reviewingPeriod.period}) • Verifikasi &amp; Otorisasi Manager
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewingClosePeriodId(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-200 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 text-xs">
                {/* 1. Ringkasan Pengajuan */}
                <div className="rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-cyan-400 [body.light-theme_&]:text-cyan-700 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>1. Ringkasan Pengajuan Finance</span>
                    </span>
                    {renderStatusBadge(
                      reviewingPeriod.approvalStatus ??
                        (reviewingPeriod.status === 'MENUNGGU_PERSETUJUAN'
                          ? 'MENUNGGU_APPROVAL_MANAGER'
                          : reviewingPeriod.status === 'DITOLAK'
                          ? 'DITOLAK_MANAGER'
                          : 'DISETUJUI_MANAGER')
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <span className="text-[10px] text-slate-400 block">Periode Akuntansi</span>
                      <span className="font-bold text-white [body.light-theme_&]:text-slate-900">
                        {reviewingPeriod.label} ({reviewingPeriod.period})
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <span className="text-[10px] text-slate-400 block">Nama Pengaju (Finance)</span>
                      <span className="font-bold text-white [body.light-theme_&]:text-slate-900">
                        {reviewingPeriod.closedBy || 'Finance / Maker'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <span className="text-[10px] text-slate-400 block">Tanggal &amp; Jam Pengajuan</span>
                      <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">
                        {reviewingPeriod.closedAt || '-'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-indigo-950/30 [body.light-theme_&]:bg-indigo-50/70 border border-indigo-500/35 [body.light-theme_&]:border-indigo-200">
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300 [body.light-theme_&]:text-indigo-700 block mb-1">
                      Alasan Tutup Buku (Diisi oleh Finance)
                    </span>
                    <p className="text-xs font-semibold text-white [body.light-theme_&]:text-slate-900 leading-relaxed">
                      {reviewingPeriod.notes || '-'}
                    </p>
                  </div>
                </div>

                {/* 2. Checklist Rekonsiliasi (Read-Only dari Finance) */}
                <div className="rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 space-y-2.5">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-400 [body.light-theme_&]:text-emerald-700 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>2. Checklist Rekonsiliasi (Read-Only dari Finance)</span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-bold">Kas / Bank sesuai mutasi</span>
                      </div>
                      <span className="font-mono font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700">
                        {formatRp(recon.cashBankBalance)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-bold">Piutang AR &amp; Hutang AP cocok</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                        AR: <strong className="text-cyan-400 [body.light-theme_&]:text-cyan-700">{formatRp(recon.arOutstanding)}</strong> ({recon.arCount} nota) • AP:{' '}
                        <strong className="text-amber-400 [body.light-theme_&]:text-amber-700">{formatRp(recon.apOutstanding)}</strong> ({recon.apCount} tagihan)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <div className="flex items-center gap-2">
                        {recon.journalBalanced ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        <span className="font-bold">Jurnal Balance (Debit = Kredit)</span>
                      </div>
                      <span
                        className={`font-mono font-bold ${
                          recon.journalBalanced
                            ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700'
                            : 'text-rose-400'
                        }`}
                      >
                        {recon.journalBalanced
                          ? `Seimbang ✓ (${recon.voucherCount} voucher)`
                          : `Selisih ${formatRp(recon.journalDiff)}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span className="font-bold">Total Pendapatan &amp; Laba Bersih</span>
                      </div>
                      <span className="font-mono text-[11px]">
                        Pendapatan: <strong className="text-cyan-400 [body.light-theme_&]:text-cyan-700">{formatRp(recon.totalRevenue)}</strong> • Laba Bersih:{' '}
                        <strong className={recon.netProfit >= 0 ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700' : 'text-rose-400'}>
                          {formatRp(recon.netProfit)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Klausul Berita Acara & Disposisi Manager */}
                {isPendingReview ? (
                  <div className="space-y-3">
                    <label className="flex items-start gap-2.5 p-3 rounded-xl border-2 border-amber-500/40 bg-amber-500/10 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={clauseChecked}
                        onChange={(e) => {
                          setClauseChecked(e.target.checked);
                          if (e.target.checked) setModalValidationError(null);
                        }}
                        className="mt-0.5 w-4 h-4 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500 shrink-0 cursor-pointer"
                      />
                      <span className="text-[11.5px] font-semibold text-amber-100 [body.light-theme_&]:text-amber-950 leading-relaxed">
                        Saya telah memeriksa alasan pengajuan dan ringkasan posisi keuangan periode ini. Dengan menyetujui, buku periode akan dikunci secara permanen dan transaksi baru tidak dapat dibukukan pada periode tersebut.
                      </span>
                    </label>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold flex items-center justify-between">
                        <span>Catatan / Disposisi Manager</span>
                        <span className="text-[10px] font-normal text-slate-400">
                          Opsional untuk Setujui • <strong className="text-rose-400">Wajib diisi jika Tolak</strong>
                        </span>
                      </label>
                      <textarea
                        rows={2}
                        value={managerDispositionNotes}
                        onChange={(e) => {
                          setManagerDispositionNotes(e.target.value);
                          if (e.target.value.trim()) setModalValidationError(null);
                        }}
                        placeholder="Tuliskan catatan disposisi Manager atau alasan penolakan apabila dikembalikan ke Finance..."
                        className={`w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border text-xs text-white [body.light-theme_&]:text-slate-900 focus:outline-none resize-none ${
                          modalValidationError
                            ? 'border-rose-500 ring-1 ring-rose-500/40'
                            : 'border-slate-700 [body.light-theme_&]:border-slate-300 focus:border-indigo-400'
                        }`}
                      />
                      {modalValidationError && (
                        <p className="text-[11px] font-bold text-rose-400 flex items-center gap-1 pt-0.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{modalValidationError}</span>
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 space-y-1.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-slate-300 [body.light-theme_&]:text-slate-700">
                      3. Arsip Keputusan &amp; Disposisi Manager
                    </div>
                    <div className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                      Diputuskan oleh: <strong>{reviewingPeriod.approvedBy || 'Executive Manager'}</strong> ({reviewingPeriod.approvedAt || '-'})
                    </div>
                    {(reviewingPeriod.managerNotes || reviewingPeriod.rejectionReason) && (
                      <div className="p-2.5 rounded-lg bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200 text-xs">
                        <span className="text-[10px] text-slate-400 block">Catatan / Disposisi Manager:</span>
                        <span className="font-semibold">{reviewingPeriod.managerNotes || reviewingPeriod.rejectionReason}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="shrink-0 border-t px-4 py-3 bg-slate-950/90 [body.light-theme_&]:bg-slate-50 border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewingClosePeriodId(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 [body.light-theme_&]:bg-slate-200 [body.light-theme_&]:hover:bg-slate-300 text-slate-300 [body.light-theme_&]:text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {isPendingReview ? 'Batal' : 'Tutup'}
                </button>
                {isPendingReview && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        handleClosePeriodDecision(reviewingPeriod.id, false, managerDispositionNotes)
                      }
                      className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white force-text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Tolak</span>
                    </button>
                    <button
                      type="button"
                      disabled={!clauseChecked}
                      onClick={() =>
                        handleClosePeriodDecision(reviewingPeriod.id, true, managerDispositionNotes)
                      }
                      className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                        clauseChecked
                          ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white force-text-white cursor-pointer shadow-md active:scale-95'
                          : 'bg-slate-800 [body.light-theme_&]:bg-slate-200 text-slate-500 [body.light-theme_&]:text-slate-400 cursor-not-allowed opacity-70'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Setujui &amp; Kunci Buku</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {lightboxImage && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white force-text-white truncate">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded-full bg-slate-800 text-slate-200 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 flex items-center justify-center bg-black/50 max-h-[75vh] overflow-auto">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[68vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>,
        document.body
      )}

      {printReport && (
        <FinancePrintPreview report={printReport} onClose={() => setPrintReport(null)} />
      )}
    </div>
  );
};

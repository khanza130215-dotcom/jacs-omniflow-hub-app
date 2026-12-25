import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Wallet,
  ArrowLeftRight,
  Lock,
  BookOpen,
  FileText,
  Landmark,
  Check,
  X,
  Printer,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  FinanceApprovalStatus,
  JOURNAL_SOURCE_LABELS,
  createJournalVoucher,
  getTodayIsoDate,
  isJournalEffective,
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
      <span>DISETUJUI MANAGER</span>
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

  useEffect(() => {
    const sync = () => {
      setTreasuryAccounts(loadFinanceArray<TreasuryAccount>(FINANCE_STORAGE_KEYS.treasuryAccounts));
      setTreasuryMutations(loadFinanceArray<TreasuryMutation>(FINANCE_STORAGE_KEYS.treasuryMutations));
      setApBills(loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills));
      setClosedPeriods(loadFinanceArray<ClosedPeriodRecord>(FINANCE_STORAGE_KEYS.closedPeriods));
      setSalaryAdjustments(loadFinanceArray<SalaryAdjustmentRecord>('omniflow_hrd_salary_adjustments_v1'));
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

    return {
      cashPosition,
      pettyRemaining,
      arOutstanding,
      apOutstanding,
      lockedPeriods,
      pendingPeriods,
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
    kind: 'KAS_KECIL' | 'JURNAL' | 'AP_NEW' | 'AP_PAY' | 'TUTUP_BUKU' | 'GAJI_HRD';
    moduleGroup: Exclude<ModuleFilter, 'ALL'>;
    refId: string;
    title: string;
    subtitle: string;
    meta: string;
    amount: number;
    status: FinanceApprovalStatus;
    approvedInfo?: string;
  };

  const queueItems = useMemo<QueueItem[]>(() => {
    const items: QueueItem[] = [];

    pettyCashList.forEach((pc) => {
      const st: FinanceApprovalStatus =
        pc.status === 'DISETUJUI'
          ? 'DISETUJUI_MANAGER'
          : pc.status === 'DITOLAK'
          ? 'DITOLAK_MANAGER'
          : 'MENUNGGU_APPROVAL_MANAGER';
      items.push({
        uid: `PC-${pc.id}`,
        kind: 'KAS_KECIL',
        moduleGroup: 'KAS_KECIL',
        refId: pc.id,
        title: `Pengajuan Kas Kecil • ${pc.category}`,
        subtitle: pc.description || '-',
        meta: `${pc.date} • Penerima: ${pc.recipientName || '-'}`,
        amount: Number(pc.amount) || 0,
        status: st,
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

    apBills.forEach((b) => {
      const createStatus: FinanceApprovalStatus = b.approvalStatus || 'DISETUJUI_MANAGER';
      items.push({
        uid: `APNEW-${b.id}`,
        kind: 'AP_NEW',
        moduleGroup: 'AP',
        refId: b.id,
        title: `Tagihan AP Baru • ${b.billNumber}`,
        subtitle: `${b.supplierName} — ${b.description}`,
        meta: `Terbit: ${b.issueDate} • Jatuh Tempo: ${b.dueDate}`,
        amount: Number(b.amount) || 0,
        status: createStatus,
        approvedInfo: b.approvedAt ? `${b.approvedBy || 'Manager'} (${b.approvedAt})` : undefined,
      });

      if (b.paymentRequestStatus) {
        items.push({
          uid: `APPAY-${b.id}`,
          kind: 'AP_PAY',
          moduleGroup: 'AP',
          refId: b.id,
          title: `Pelunasan AP • ${b.billNumber}`,
          subtitle: `Pengajuan bayar ke ${b.supplierName}`,
          meta: `Diajukan: ${b.requestedPayAt || b.issueDate}`,
          amount: Number(b.requestedPayAmount ?? (b.amount - b.paidAmount)) || 0,
          status: b.paymentRequestStatus,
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

    salaryAdjustments.forEach((adj) => {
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
        approvedInfo: adj.approvedAt ? `${adj.approvedBy || 'Manager'} (${adj.approvedAt})` : undefined,
      });
    });

    // Put pending items at the top
    return items.sort((a, b) => {
      const aP = a.status === 'MENUNGGU_APPROVAL_MANAGER' ? 0 : 1;
      const bP = b.status === 'MENUNGGU_APPROVAL_MANAGER' ? 0 : 1;
      return aP - bP;
    });
  }, [pettyCashList, journalEntries, apBills, closedPeriods, salaryAdjustments]);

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
  const handleDecision = (item: QueueItem, approve: boolean, customReason?: string) => {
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
      appendFinanceAuditLog(
        approve ? 'APPROVE_KAS_KECIL' : 'TOLAK_KAS_KECIL',
        'Kas Kecil',
        `${item.refId} (${formatRp(item.amount)}) → ${nextStatus}`,
        approver
      );
      notify(
        approve
          ? `✓ Pengajuan Kas Kecil ${item.refId} DISETUJUI MANAGER & otomatis terjurnal.`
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
      const nextBills = apBills.map((b) =>
        b.id === item.refId
          ? { ...b, approvalStatus: nextStatus, approvedBy: approver, approvedAt: stamp }
          : b
      );
      setApBills(nextBills);
      saveFinanceArray(FINANCE_STORAGE_KEYS.apBills, nextBills, true);
      appendFinanceAuditLog(
        approve ? 'APPROVE_TAGIHAN_AP' : 'TOLAK_TAGIHAN_AP',
        'AP & AR',
        `${item.title} (${formatRp(item.amount)}) → ${nextStatus}`,
        approver
      );
      notify(
        approve
          ? `✓ ${item.title} DISETUJUI MANAGER — masuk ke posisi Hutang (AP).`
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
        const payEntry = createJournalVoucher({
          id: `AUTO-APPAY-${target.id}`,
          voucherNumber: `JV-AP-${target.billNumber}`,
          date: getTodayIsoDate(),
          source: 'PO_GRN',
          reference: target.billNumber,
          description: `Pelunasan AP ${target.supplierName} (${target.billNumber})`,
          isAuto: true,
          approvalStatus: 'DISETUJUI_MANAGER',
          lines: [
            {
              accountCode: '2101',
              accountName: resolveAccountName('2101', coaAccounts),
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

    if (item.kind === 'TUTUP_BUKU') {
      const nextPeriods = closedPeriods.map((p) =>
        p.id === item.refId
          ? {
              ...p,
              status: approve ? ('TERKUNCI' as const) : ('DITOLAK' as const),
              approvalStatus: nextStatus,
              approvedBy: approver,
              approvedAt: stamp,
            }
          : p
      );
      setClosedPeriods(nextPeriods);
      saveFinanceArray(FINANCE_STORAGE_KEYS.closedPeriods, nextPeriods, true);
      appendFinanceAuditLog(
        approve ? 'APPROVE_TUTUP_BUKU' : 'TOLAK_TUTUP_BUKU',
        'Tutup Buku & Audit',
        `${item.title} → ${approve ? 'TERKUNCI (DISETUJUI MANAGER)' : 'DITOLAK MANAGER'}`,
        approver
      );
      notify(
        approve
          ? `✓ ${item.title} DISETUJUI MANAGER — periode resmi TERKUNCI.`
          : `${item.title} DITOLAK MANAGER.`
      );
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
          ? `✓ Penyesuaian Gaji ${target?.employeeName || item.refId} DISETUJUI MANAGER & Gaji Pokok diperbarui.`
          : `Penyesuaian Gaji ${item.refId} DITOLAK MANAGER.`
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
                filteredQueue.map((item) => (
                  <tr key={item.uid} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                    <td className="px-3 py-2.5 space-y-0.5">
                      <div className="font-bold text-white [body.light-theme_&]:text-slate-900">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                        {item.subtitle}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">{item.meta}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 whitespace-nowrap">
                      {formatRp(item.amount)}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {renderStatusBadge(item.status)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {item.status === 'MENUNGGU_APPROVAL_MANAGER' ? (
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
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[10px] font-mono text-slate-400">
                            {item.approvedInfo || (item.status === 'DISETUJUI_MANAGER' ? 'Disetujui Manager' : 'Ditolak Manager')}
                          </span>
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {printReport && (
        <FinancePrintPreview report={printReport} onClose={() => setPrintReport(null)} />
      )}
    </div>
  );
};

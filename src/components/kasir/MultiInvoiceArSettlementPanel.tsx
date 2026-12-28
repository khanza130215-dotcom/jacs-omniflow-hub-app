import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileCheck2,
  FileWarning,
  History,
  Landmark,
  Layers,
  Lock,
  QrCode,
  Receipt,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { ReceivableItem } from '../../types';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { getDepoProfile } from '../../utils/depoProfile';
import { buildDynamicQrisPayload as buildDynamicQrisFromStatic } from '../../utils/qris';
import {
  AllocatedInvoiceEntry,
  ArAllocationMode,
  ArPaymentMethod,
  computeFifoAllocations,
  DIST_AR_SETTLEMENT_UPDATED_EVENT,
  DistArCollectionRecord,
  DistGiroRecord,
  DistQrisTransactionRecord,
  getCachedArCollectionsSync,
  getCachedGiroRegisterSync,
  getCachedQrisTransactionsSync,
  loadAllArSettlementStores,
  QrisMode,
  sortReceivablesFifo,
  submitMultiInvoiceArSettlement,
  updateGiroClearanceStatus,
  updateQrisSettlementStatus,
} from '../../services/arSettlementStore';
import {
  DIST_OUTLETS_UPDATED_EVENT,
  DistOutletProfile,
  getCreditExposureBreakdown,
  getCreditHoldEvaluation,
  loadDistOutletsFromStore,
} from '../../services/distOutletStore';

export type ArPanelSubView = 'settle' | 'giro' | 'qris' | 'history';

export interface MultiInvoiceArSettlementPanelProps {
  receivables: ReceivableItem[];
  onShowToast?: (msg: string) => void;
  onOpenLegacyRegister?: () => void;
  enablePosToggleVisible?: boolean;
}

const BANK_OPTIONS = [
  'BCA KCU Makassar',
  'Mandiri Pettarani',
  'BRI Ahmad Yani',
  'BNI Slamet Riyadi',
  'Bank Sulselbar',
];

export const MultiInvoiceArSettlementPanel: React.FC<MultiInvoiceArSettlementPanelProps> = ({
  receivables,
  onShowToast,
  onOpenLegacyRegister,
  enablePosToggleVisible = false,
}) => {
  const { dispatch } = useOmniFlow();

  const [subView, setSubView] = useState<ArPanelSubView>('settle');
  const [outlets, setOutlets] = useState<DistOutletProfile[]>([]);
  const [collections, setCollections] = useState<DistArCollectionRecord[]>(() =>
    getCachedArCollectionsSync()
  );
  const [giros, setGiros] = useState<DistGiroRecord[]>(() => getCachedGiroRegisterSync());
  const [qrisList, setQrisList] = useState<DistQrisTransactionRecord[]>(() =>
    getCachedQrisTransactionsSync()
  );

  // Selected customer & allocation state
  const [selectedCustomerName, setSelectedCustomerName] = useState<string>('');
  const [allocationMode, setAllocationMode] = useState<ArAllocationMode>('FIFO');
  const [fifoBudgetInput, setFifoBudgetInput] = useState<number>(0);
  const [manualAmounts, setManualAmounts] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<ArPaymentMethod>('TUNAI');

  // Bank / Giro fields
  const [bankName, setBankName] = useState<string>(BANK_OPTIONS[0]);
  const [transferRef, setTransferRef] = useState<string>('');
  const [giroNumber, setGiroNumber] = useState<string>('');
  const [giroDueDate, setGiroDueDate] = useState<string>(() => {
    const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [giroProofUrl, setGiroProofUrl] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');

  // QRIS Dinamis / Statis state
  const [qrisMode, setQrisMode] = useState<QrisMode>('DYNAMIC');
  const [qrisRrn, setQrisRrn] = useState<string>('');
  const [qrisProofUrl, setQrisProofUrl] = useState<string>('');
  const [dynamicQrPayload, setDynamicQrPayload] = useState<string>('');
  const [dynamicQrRef, setDynamicQrRef] = useState<string>('');
  const [isLiveMerchantQris, setIsLiveMerchantQris] = useState<boolean>(false);
  const dynamicQrContainerRef = useRef<HTMLDivElement>(null);

  // Register filters & bounce modal
  const [giroFilter, setGiroFilter] = useState<'ALL' | 'PENDING_CLEARANCE' | 'CLEARED' | 'BOUNCED'>('ALL');
  const [qrisFilter, setQrisFilter] = useState<'ALL' | 'PENDING_QRIS' | 'SETTLED' | 'EXPIRED'>('ALL');
  const [bounceTargetGiro, setBounceTargetGiro] = useState<DistGiroRecord | null>(null);
  const [bounceReasonInput, setBounceReasonInput] = useState<string>(
    'Saldo rekening tidak cukup / Tolak kliring bank'
  );
  const [settleQrisTarget, setSettleQrisTarget] = useState<DistQrisTransactionRecord | null>(null);
  const [settleQrisRrnInput, setSettleQrisRrnInput] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const notify = (msg: string) => {
    if (onShowToast) onShowToast(msg);
  };

  const refreshStores = async () => {
    const [loadedOutlets, arStores] = await Promise.all([
      loadDistOutletsFromStore(),
      loadAllArSettlementStores(),
    ]);
    setOutlets(loadedOutlets);
    setCollections(arStores.collections);
    setGiros(arStores.giros);
    setQrisList(arStores.qrisList);
  };

  useEffect(() => {
    void refreshStores();
    const handleSync = () => void refreshStores();
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, handleSync);
    window.addEventListener(DIST_AR_SETTLEMENT_UPDATED_EVENT, handleSync);
    return () => {
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, handleSync);
      window.removeEventListener(DIST_AR_SETTLEMENT_UPDATED_EVENT, handleSync);
    };
  }, []);

  // Open receivables across all customers (including pending-settlement rows so status is transparent)
  const customerGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        customerName: string;
        openInvoices: ReceivableItem[];
        pendingInvoices: ReceivableItem[];
        totalOpenAmount: number;
      }
    >();

    receivables.forEach((r) => {
      const hasOpen = r.amount > 0 && r.status !== 'LUNAS';
      const hasPending = (r.pendingSettlementAmount || 0) > 0;
      if (!hasOpen && !hasPending) return;

      const key = r.customerName.trim();
      const existing = map.get(key) || {
        customerName: key,
        openInvoices: [],
        pendingInvoices: [],
        totalOpenAmount: 0,
      };
      if (hasOpen) {
        existing.openInvoices.push(r);
        existing.totalOpenAmount += r.amount;
      } else if (hasPending) {
        existing.pendingInvoices.push(r);
      }
      map.set(key, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.totalOpenAmount - a.totalOpenAmount);
  }, [receivables]);

  // Default selected customer to first group with open invoices
  useEffect(() => {
    if (customerGroups.length === 0) return;
    const stillExists = customerGroups.some(
      (g) => g.customerName.toLowerCase() === selectedCustomerName.toLowerCase()
    );
    if (!selectedCustomerName || !stillExists) {
      const firstOpen = customerGroups.find((g) => g.openInvoices.length > 0) || customerGroups[0];
      setSelectedCustomerName(firstOpen.customerName);
    }
  }, [customerGroups, selectedCustomerName]);

  const activeGroup = useMemo(
    () =>
      customerGroups.find(
        (g) => g.customerName.toLowerCase() === selectedCustomerName.toLowerCase()
      ) || null,
    [customerGroups, selectedCustomerName]
  );

  const sortedOpenInvoices = useMemo(
    () => sortReceivablesFifo(activeGroup?.openInvoices || []),
    [activeGroup]
  );

  const matchedOutlet = useMemo(() => {
    if (!selectedCustomerName) return null;
    const norm = selectedCustomerName.trim().toLowerCase();
    return outlets.find((o) => o.storeName.trim().toLowerCase() === norm) || null;
  }, [outlets, selectedCustomerName]);

  const outletExposure = useMemo(
    () => (matchedOutlet ? getCreditExposureBreakdown(matchedOutlet) : null),
    [matchedOutlet]
  );
  const outletHoldEval = useMemo(
    () => (matchedOutlet ? getCreditHoldEvaluation(matchedOutlet) : null),
    [matchedOutlet]
  );

  // When customer changes, initialize FIFO budget & manual map cleanly
  useEffect(() => {
    const total = sortedOpenInvoices.reduce((s, r) => s + r.amount, 0);
    setFifoBudgetInput(total);
    const nextManual: Record<string, number> = {};
    sortedOpenInvoices.forEach((r) => {
      nextManual[r.id] = r.amount;
    });
    setManualAmounts(nextManual);
  }, [selectedCustomerName]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute FIFO allocation map
  const fifoAllocationMap = useMemo(
    () => computeFifoAllocations(sortedOpenInvoices, fifoBudgetInput),
    [sortedOpenInvoices, fifoBudgetInput]
  );

  // Effective allocation entries
  const allocatedEntries: AllocatedInvoiceEntry[] = useMemo(() => {
    return sortedOpenInvoices.map((inv) => {
      const rawApplied =
        allocationMode === 'FIFO' ? fifoAllocationMap[inv.id] || 0 : manualAmounts[inv.id] || 0;
      const cappedApplied = Math.min(inv.amount, Math.max(0, Math.round(rawApplied)));
      return {
        receivableId: inv.id,
        invoiceId: inv.invoiceId,
        orderId: inv.orderId,
        customerName: inv.customerName,
        dueDate: inv.dueDate,
        amountBefore: inv.amount,
        amountApplied: cappedApplied,
        amountRemainingAfter: Math.max(0, inv.amount - cappedApplied),
      };
    });
  }, [sortedOpenInvoices, allocationMode, fifoAllocationMap, manualAmounts]);

  const activeAllocations = useMemo(
    () => allocatedEntries.filter((e) => e.amountApplied > 0),
    [allocatedEntries]
  );

  const totalAllocatedAmount = useMemo(
    () => activeAllocations.reduce((s, e) => s + e.amountApplied, 0),
    [activeAllocations]
  );

  // Generate Dynamic QRIS QR Code locked to exact `totalAllocatedAmount`
  useEffect(() => {
    if (paymentMethod !== 'QRIS' || qrisMode !== 'DYNAMIC' || totalAllocatedAmount <= 0) {
      setDynamicQrPayload('');
      setIsLiveMerchantQris(false);
      return;
    }
    const ref = `QR-DYN-${Date.now().toString().slice(-6)}`;
    const profile = getDepoProfile();
    const res = buildDynamicQrisFromStatic({
      baseStaticQris: profile.staticQrisString,
      amount: totalAllocatedAmount,
      invoiceRef: ref,
    });
    setDynamicQrRef(ref);
    setDynamicQrPayload(res.payload);
    setIsLiveMerchantQris(res.isLiveMerchantQris);
  }, [paymentMethod, qrisMode, totalAllocatedAmount, selectedCustomerName]);

  const handleDownloadDynamicQrPng = () => {
    const canvas = dynamicQrContainerRef.current?.querySelector('canvas');
    if (!canvas) {
      notify('QR Code belum tersedia untuk diunduh.');
      return;
    }
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `QRIS-DINAMIS-${dynamicQrRef || 'AR'}-Rp${totalAllocatedAmount}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Global KPI stats
  const kpi = useMemo(() => {
    const totalOpenAr = receivables
      .filter((r) => r.status !== 'LUNAS' && r.amount > 0)
      .reduce((s, r) => s + r.amount, 0);
    const pendingGiros = giros.filter((g) => g.status === 'PENDING_CLEARANCE');
    const pendingGiroRp = pendingGiros.reduce((s, g) => s + g.amount, 0);
    const pendingQrisList = qrisList.filter((q) => q.status === 'PENDING_QRIS');
    const pendingQrisRp = pendingQrisList.reduce((s, q) => s + q.amount, 0);
    const bouncedCount = giros.filter((g) => g.status === 'BOUNCED').length;
    return {
      totalOpenAr,
      pendingGiroCount: pendingGiros.length,
      pendingGiroRp,
      pendingQrisCount: pendingQrisList.length,
      pendingQrisRp,
      bouncedCount,
    };
  }, [receivables, giros, qrisList]);

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setter(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExecuteSettlement = async (options?: { qrisSettleImmediately?: boolean }) => {
    if (!activeGroup || activeAllocations.length === 0) {
      notify('⚠️ Pilih minimal 1 faktur dengan nominal pelunasan > Rp 0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const qrisImmediate = Boolean(options?.qrisSettleImmediately);
      const res = await submitMultiInvoiceArSettlement({
        outletId: matchedOutlet?.id,
        customerName: activeGroup.customerName,
        allocationMode,
        paymentMethod,
        allocations: activeAllocations,
        bankName:
          paymentMethod === 'TRANSFER_BANK' || paymentMethod === 'BILYET_GIRO'
            ? bankName
            : undefined,
        transferRef: paymentMethod === 'TRANSFER_BANK' ? transferRef : undefined,
        giroNumber: paymentMethod === 'BILYET_GIRO' ? giroNumber : undefined,
        giroDueDate: paymentMethod === 'BILYET_GIRO' ? giroDueDate : undefined,
        giroProofUrl: paymentMethod === 'BILYET_GIRO' ? giroProofUrl : undefined,
        qrisMode: paymentMethod === 'QRIS' ? qrisMode : undefined,
        qrisRrn: paymentMethod === 'QRIS' ? qrisRrn : undefined,
        qrisProofUrl: paymentMethod === 'QRIS' ? qrisProofUrl : undefined,
        qrisPayload: paymentMethod === 'QRIS' && qrisMode === 'DYNAMIC' ? dynamicQrPayload : undefined,
        qrisSettleImmediately: qrisImmediate,
        notes: paymentNotes,
      });

      if (!res.ok || !res.collection) {
        notify(`⚠️ ${res.error || 'Gagal memproses pelunasan multi-faktur.'}`);
        return;
      }

      const isPending =
        res.collection.status === 'PENDING_CLEARANCE' || res.collection.status === 'PENDING_QRIS';

      dispatch({
        type: 'APPLY_MULTI_INVOICE_SETTLEMENT',
        payload: {
          collectionNumber: res.collection.collection_number,
          customerName: activeGroup.customerName,
          paymentMethod,
          isPending,
          referenceId: res.collection.reference_id,
          allocations: activeAllocations.map((a) => ({
            receivableId: a.receivableId,
            amountApplied: a.amountApplied,
          })),
          totalAmount: res.collection.total_amount,
          actor: 'AR & Penagihan',
        },
      });

      await refreshStores();

      // Clear per-method inputs cleanly
      setTransferRef('');
      setGiroNumber('');
      setGiroProofUrl('');
      setQrisRrn('');
      setQrisProofUrl('');
      setPaymentNotes('');
      setManualAmounts({});
      setFifoBudgetInput(0);

      if (paymentMethod === 'BILYET_GIRO') {
        notify(
          `🏦 Bilyet Giro ${res.giro?.giro_number} (${activeAllocations.length} faktur, Rp ${res.collection.total_amount.toLocaleString('id-ID')}) tercatat PENDING_CLEARANCE. Plafon kredit tetap tertahan hingga Giro cair!`
        );
        setSubView('giro');
      } else if (paymentMethod === 'QRIS' && isPending) {
        notify(
          `📱 QRIS ${res.qrisTx?.qris_tx_number} (Rp ${res.collection.total_amount.toLocaleString('id-ID')}) berstatus PENDING_QRIS. Plafon kredit tetap ditahan sampai SETTLED!`
        );
        setSubView('qris');
      } else {
        notify(
          `✅ Pelunasan ${res.collection.collection_number} (${activeAllocations.length} faktur, Rp ${res.collection.total_amount.toLocaleString('id-ID')}) SETTLED via ${paymentMethod}!`
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClearGiro = async (giro: DistGiroRecord) => {
    const res = await updateGiroClearanceStatus({
      giroId: giro.id,
      outcome: 'CLEARED',
      actor: 'AR & Penagihan (Kliring Giro)',
    });
    if (!res.ok) {
      notify(`⚠️ ${res.error}`);
      return;
    }
    dispatch({
      type: 'FINALIZE_PENDING_SETTLEMENT',
      payload: {
        referenceId: giro.giro_number,
        customerName: giro.customer_name,
        paymentMethod: 'BILYET_GIRO',
        allocations: giro.allocated_invoices.map((a) => ({
          receivableId: a.receivableId,
          amountApplied: a.amountApplied,
        })),
        totalAmount: giro.amount,
        actor: 'AR & Penagihan (Giro Cair)',
      },
    });
    await refreshStores();
    notify(
      `✅ Giro ${giro.giro_number} CLEARED! Rp ${giro.amount.toLocaleString('id-ID')} resmi lunas & plafon kredit ${giro.customer_name} terbuka kembali.`
    );
  };

  const handleConfirmBounceGiro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bounceTargetGiro) return;

    const res = await updateGiroClearanceStatus({
      giroId: bounceTargetGiro.id,
      outcome: 'BOUNCED',
      bouncedReason: bounceReasonInput,
      actor: 'AR & Penagihan (Tolak Kliring Giro)',
    });

    if (!res.ok) {
      notify(`⚠️ ${res.error}`);
      return;
    }

    dispatch({
      type: 'REACTIVATE_BOUNCED_OR_EXPIRED_SETTLEMENT',
      payload: {
        referenceId: bounceTargetGiro.giro_number,
        customerName: bounceTargetGiro.customer_name,
        outcome: 'BOUNCED',
        allocations: bounceTargetGiro.allocated_invoices.map((a) => ({
          receivableId: a.receivableId,
          amountApplied: a.amountApplied,
        })),
        totalAmount: bounceTargetGiro.amount,
        reason: bounceReasonInput,
        actor: 'AR & Penagihan (Giro Bounced)',
      },
    });

    await refreshStores();
    const targetName = bounceTargetGiro.customer_name;
    const giroNo = bounceTargetGiro.giro_number;
    setBounceTargetGiro(null);
    notify(
      `🚨 GIRO ${giroNo} BOUNCED! Faktur piutang ${targetName} aktif kembali & outlet otomatis masuk CREDIT HOLD!`
    );
  };

  const handleConfirmQrisSettle = async (qris: DistQrisTransactionRecord, rrnValue?: string) => {
    const res = await updateQrisSettlementStatus({
      qrisId: qris.id,
      outcome: 'SETTLED',
      rrn: rrnValue,
      actor: 'AR & Penagihan (Settlement QRIS)',
    });
    if (!res.ok) {
      notify(`⚠️ ${res.error}`);
      return;
    }
    dispatch({
      type: 'FINALIZE_PENDING_SETTLEMENT',
      payload: {
        referenceId: qris.qris_tx_number,
        customerName: qris.customer_name,
        paymentMethod: 'QRIS',
        allocations: qris.allocated_invoices.map((a) => ({
          receivableId: a.receivableId,
          amountApplied: a.amountApplied,
        })),
        totalAmount: qris.amount,
        actor: 'AR & Penagihan (QRIS Settled)',
      },
    });
    await refreshStores();
    setSettleQrisTarget(null);
    setSettleQrisRrnInput('');
    notify(
      `✅ QRIS ${qris.qris_tx_number} berstatus SETTLED! Plafon kredit ${qris.customer_name} sebesar Rp ${qris.amount.toLocaleString('id-ID')} resmi dilepas.`
    );
  };

  const handleExpireQris = async (qris: DistQrisTransactionRecord) => {
    const res = await updateQrisSettlementStatus({
      qrisId: qris.id,
      outcome: 'EXPIRED',
      actor: 'AR & Penagihan (QRIS Expired)',
    });
    if (!res.ok) {
      notify(`⚠️ ${res.error}`);
      return;
    }
    dispatch({
      type: 'REACTIVATE_BOUNCED_OR_EXPIRED_SETTLEMENT',
      payload: {
        referenceId: qris.qris_tx_number,
        customerName: qris.customer_name,
        outcome: 'EXPIRED',
        allocations: qris.allocated_invoices.map((a) => ({
          receivableId: a.receivableId,
          amountApplied: a.amountApplied,
        })),
        totalAmount: qris.amount,
        reason: 'QRIS kedaluwarsa / dibatalkan sebelum settlement',
        actor: 'AR & Penagihan',
      },
    });
    await refreshStores();
    notify(
      `↩️ QRIS ${qris.qris_tx_number} dibatalkan/EXPIRED. Tagihan Rp ${qris.amount.toLocaleString('id-ID')} kembali aktif di faktur piutang.`
    );
  };

  const staticQrisImageUrl = useMemo(() => {
    try {
      return localStorage.getItem('jacs_qris_image_url') || '';
    } catch {
      return '';
    }
  }, []);

  const filteredGiros = useMemo(
    () => giros.filter((g) => giroFilter === 'ALL' || g.status === giroFilter),
    [giros, giroFilter]
  );

  const filteredQris = useMemo(
    () => qrisList.filter((q) => qrisFilter === 'ALL' || q.status === qrisFilter),
    [qrisList, qrisFilter]
  );

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden bg-slate-900/75 [body.light-theme_&]:bg-white rounded-2xl border border-violet-500/30 [body.light-theme_&]:border-slate-300 p-3 backdrop-blur-xl">
      {/* KPI & Sub-Navigation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('settle')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
              subView === 'settle'
                ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                : 'bg-slate-950/70 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 border-slate-700/70 [body.light-theme_&]:border-slate-300 hover:border-emerald-500/50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Pelunasan Multi-Faktur (FIFO / Manual)</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('giro')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
              subView === 'giro'
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                : 'bg-slate-950/70 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 border-slate-700/70 [body.light-theme_&]:border-slate-300 hover:border-amber-500/50'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>Register Bilyet Giro</span>
            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-slate-900 text-amber-300 border border-amber-400/40">
              {kpi.pendingGiroCount} Pending
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('qris')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
              subView === 'qris'
                ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black shadow-[0_0_12px_rgba(6,182,212,0.4)]'
                : 'bg-slate-950/70 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 border-slate-700/70 [body.light-theme_&]:border-slate-300 hover:border-cyan-500/50'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QRIS Dinamis &amp; Statis</span>
            <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono bg-slate-900 text-cyan-300 border border-cyan-400/40">
              {kpi.pendingQrisCount} Pending
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
              subView === 'history'
                ? 'bg-violet-500 text-white border-violet-400 font-black shadow-[0_0_12px_rgba(139,92,246,0.4)]'
                : 'bg-slate-950/70 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 border-slate-700/70 [body.light-theme_&]:border-slate-300 hover:border-violet-500/50'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat AR ({collections.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10.5px] font-mono">
          <div className="px-2.5 py-1 rounded-lg bg-slate-950/80 [body.light-theme_&]:bg-slate-100 border border-slate-800 [body.light-theme_&]:border-slate-300">
            <span className="text-slate-400 [body.light-theme_&]:text-slate-600">Open AR: </span>
            <b className="text-emerald-400 [body.light-theme_&]:text-emerald-700">
              Rp {kpi.totalOpenAr.toLocaleString('id-ID')}
            </b>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-amber-950/30 [body.light-theme_&]:bg-amber-50 border border-amber-500/40">
            <span className="text-amber-300 [body.light-theme_&]:text-amber-800">Hold Giro: </span>
            <b className="text-amber-200 [body.light-theme_&]:text-amber-950">
              Rp {kpi.pendingGiroRp.toLocaleString('id-ID')}
            </b>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-cyan-950/30 [body.light-theme_&]:bg-cyan-50 border border-cyan-500/40">
            <span className="text-cyan-300 [body.light-theme_&]:text-cyan-800">Hold QRIS: </span>
            <b className="text-cyan-200 [body.light-theme_&]:text-cyan-950">
              Rp {kpi.pendingQrisRp.toLocaleString('id-ID')}
            </b>
          </div>
          {enablePosToggleVisible && onOpenLegacyRegister && (
            <button
              type="button"
              onClick={onOpenLegacyRegister}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-sans font-bold cursor-pointer"
            >
              Setor Tagihan
            </button>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* SUB-VIEW 1: PELUNASAN MULTI-FAKTUR (FIFO / MANUAL)                */}
      {/* ================================================================= */}
      {subView === 'settle' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
          {/* LEFT: OUTLET SELECTOR + FIFO / MANUAL INVOICE ALLOCATION TABLE */}
          <div className="lg:col-span-7 flex flex-col min-h-0 rounded-xl bg-slate-950/75 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 overflow-hidden">
            {/* Outlet & Mode Controls */}
            <div className="p-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex-1 min-w-[230px]">
                  <label className="text-[10.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block mb-1">
                    Pilih Mitra / Pelanggan B2B:
                  </label>
                  <select
                    value={selectedCustomerName}
                    onChange={(e) => setSelectedCustomerName(e.target.value)}
                    className="w-full bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-emerald-400"
                  >
                    {customerGroups.length === 0 ? (
                      <option value="">Tidak ada faktur piutang aktif</option>
                    ) : (
                      customerGroups.map((g) => (
                        <option key={g.customerName} value={g.customerName}>
                          {g.customerName} ({g.openInvoices.length} Faktur Open • Rp{' '}
                          {g.totalOpenAmount.toLocaleString('id-ID')})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Allocation Mode Toggle */}
                <div>
                  <span className="text-[10.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block mb-1">
                    Metode Alokasi Multi-Faktur:
                  </span>
                  <div className="inline-flex rounded-xl bg-slate-900 [body.light-theme_&]:bg-white p-0.5 border border-slate-700 [body.light-theme_&]:border-slate-300">
                    <button
                      type="button"
                      onClick={() => setAllocationMode('FIFO')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                        allocationMode === 'FIFO'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 [body.light-theme_&]:text-slate-700'
                      }`}
                    >
                      FIFO (Tertua Dulu)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocationMode('MANUAL')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                        allocationMode === 'MANUAL'
                          ? 'bg-cyan-500 text-slate-950'
                          : 'text-slate-400 [body.light-theme_&]:text-slate-700'
                      }`}
                    >
                      Alokasi Manual
                    </button>
                  </div>
                </div>
              </div>

              {/* Outlet Credit Telemetry Banner */}
              {matchedOutlet && outletExposure && outletHoldEval && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                    outletHoldEval.isHold
                      ? 'bg-rose-950/30 [body.light-theme_&]:bg-rose-50 border-rose-500/50 text-rose-200 [body.light-theme_&]:text-rose-900'
                      : 'bg-slate-900/90 [body.light-theme_&]:bg-white border-slate-800 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-700 shrink-0" />
                    <div>
                      <span className="font-black text-white [body.light-theme_&]:text-slate-900">
                        {matchedOutlet.outletCode} • {matchedOutlet.tier}
                      </span>
                      <span className="ml-2 font-mono text-[10px]">
                        Exposure: <b>Rp {outletExposure.totalExposure.toLocaleString('id-ID')}</b> / Plafon{' '}
                        <b>Rp {matchedOutlet.creditLimit.toLocaleString('id-ID')}</b>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap font-mono text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 [body.light-theme_&]:text-amber-800 border border-amber-500/30">
                      Pending Giro: Rp {outletExposure.pendingGiroValue.toLocaleString('id-ID')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 [body.light-theme_&]:text-cyan-800 border border-cyan-500/30">
                      Pending QRIS: Rp {outletExposure.pendingQrisSettlement.toLocaleString('id-ID')}
                    </span>
                    {outletHoldEval.isHold && (
                      <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-black flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" />
                        CREDIT HOLD
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* FIFO Budget Input */}
              {allocationMode === 'FIFO' && sortedOpenInvoices.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 [body.light-theme_&]:bg-white p-2.5 rounded-xl border border-emerald-500/40">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-300 [body.light-theme_&]:text-emerald-800">
                      Total Dana Diterima (Auto-Alokasi FIFO):
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={activeGroup?.totalOpenAmount || 999999999}
                      value={fifoBudgetInput}
                      onChange={(e) => setFifoBudgetInput(Math.max(0, Number(e.target.value) || 0))}
                      className="w-36 bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-emerald-500/50 rounded-lg px-2.5 py-1 text-xs font-mono font-black text-emerald-300 [body.light-theme_&]:text-emerald-800"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setFifoBudgetInput(sortedOpenInvoices[0]?.amount || 0)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 [body.light-theme_&]:bg-slate-200 hover:bg-slate-700 text-slate-200 [body.light-theme_&]:text-slate-900 font-bold cursor-pointer"
                    >
                      1 Faktur Tertua
                    </button>
                    <button
                      type="button"
                      onClick={() => setFifoBudgetInput(activeGroup?.totalOpenAmount || 0)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 [body.light-theme_&]:text-emerald-800 border border-emerald-500/40 font-black cursor-pointer"
                    >
                      Lunasi Semua ({sortedOpenInvoices.length} Faktur)
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Invoices List */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {sortedOpenInvoices.length === 0 && (activeGroup?.pendingInvoices.length || 0) === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">
                  Tidak ada faktur piutang aktif untuk mitra B2B ini.
                </div>
              ) : (
                <>
                  {sortedOpenInvoices.map((inv, idx) => {
                    const allocated =
                      allocatedEntries.find((a) => a.receivableId === inv.id)?.amountApplied || 0;
                    const isSelected = allocated > 0;
                    const isFull = allocated >= inv.amount;

                    return (
                      <div
                        key={inv.id}
                        className={`p-3 rounded-xl border transition-all flex flex-wrap items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-emerald-950/20 [body.light-theme_&]:bg-emerald-50 border-emerald-500/55'
                            : 'bg-slate-900/80 [body.light-theme_&]:bg-white border-slate-800 [body.light-theme_&]:border-slate-300'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 [body.light-theme_&]:bg-slate-200 text-[10px] font-mono font-black text-cyan-300 [body.light-theme_&]:text-cyan-800">
                              FIFO #{idx + 1}
                            </span>
                            <span className="font-mono font-black text-xs text-white [body.light-theme_&]:text-slate-900">
                              {inv.id}
                            </span>
                            {inv.invoiceId && (
                              <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
                                ({inv.invoiceId})
                              </span>
                            )}
                            <span
                              className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full ${
                                inv.status === 'Lewat Tempo'
                                  ? 'bg-rose-500/20 text-rose-300 [body.light-theme_&]:text-rose-800'
                                  : inv.status === 'Mendekati Tempo'
                                  ? 'bg-amber-500/20 text-amber-300 [body.light-theme_&]:text-amber-800'
                                  : 'bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:text-emerald-800'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                            Jatuh Tempo: <b className="text-amber-300 [body.light-theme_&]:text-amber-800">{inv.dueDate}</b> • Terbit:{' '}
                            {inv.transactionDate || '-'}
                            {inv.creditNoteOffset && inv.creditNoteOffset > 0 && (
                              <span className="ml-2 text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                                (CN Offset: -Rp {inv.creditNoteOffset.toLocaleString('id-ID')})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                              Sisa Open AR:
                            </div>
                            <div className="font-mono font-black text-xs text-white [body.light-theme_&]:text-slate-900">
                              Rp {inv.amount.toLocaleString('id-ID')}
                            </div>
                          </div>

                          {allocationMode === 'FIFO' ? (
                            <div className="w-32 text-right px-2.5 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-slate-100 border border-slate-700 [body.light-theme_&]:border-slate-300">
                              <div className="text-[9px] text-slate-400">Alokasi FIFO:</div>
                              <div
                                className={`font-mono font-black text-xs ${
                                  isSelected
                                    ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700'
                                    : 'text-slate-500'
                                }`}
                              >
                                Rp {allocated.toLocaleString('id-ID')}
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={inv.amount}
                                value={manualAmounts[inv.id] ?? 0}
                                onChange={(e) => {
                                  const val = Math.min(
                                    inv.amount,
                                    Math.max(0, Number(e.target.value) || 0)
                                  );
                                  setManualAmounts((prev) => ({ ...prev, [inv.id]: val }));
                                }}
                                className="w-28 bg-slate-950 [body.light-theme_&]:bg-white border border-cyan-500/50 rounded-lg px-2 py-1 text-right text-xs font-mono font-bold text-cyan-300 [body.light-theme_&]:text-cyan-800"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setManualAmounts((prev) => ({
                                    ...prev,
                                    [inv.id]: isFull ? 0 : inv.amount,
                                  }))
                                }
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                  isFull
                                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                    : 'bg-cyan-500/20 text-cyan-300 [body.light-theme_&]:text-cyan-800 border border-cyan-500/40'
                                }`}
                              >
                                {isFull ? 'Reset' : 'Penuh'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Pending Giro / QRIS Invoices (Plafon Held) */}
                  {(activeGroup?.pendingInvoices || []).map((inv) => (
                    <div
                      key={`${inv.id}-pending`}
                      className="p-2.5 rounded-xl border border-amber-500/40 bg-amber-950/15 [body.light-theme_&]:bg-amber-50 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          <span className="font-mono font-bold text-amber-200 [body.light-theme_&]:text-amber-950">
                            {inv.id}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-amber-500/20 text-amber-300 [body.light-theme_&]:text-amber-900 border border-amber-500/40">
                            {inv.settlementPendingMethod === 'BILYET_GIRO'
                              ? 'PENDING_CLEARANCE (Giro)'
                              : 'PENDING_QRIS'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                          Ref: {inv.pendingSettlementRef || '-'} • Plafon kredit masih ditahan hingga cair/settled
                        </div>
                      </div>
                      <div className="font-mono font-black text-amber-300 [body.light-theme_&]:text-amber-900">
                        Rp {(inv.pendingSettlementAmount || 0).toLocaleString('id-ID')}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* RIGHT: 4 PAYMENT METHODS + DYNAMIC/STATIC QRIS GENERATOR */}
          <div className="lg:col-span-5 flex flex-col min-h-0 rounded-xl bg-slate-950/75 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 overflow-y-auto p-3.5 space-y-3">
            {/* Locked Nominal Summary */}
            <div className="p-3 rounded-xl bg-gradient-to-r from-emerald-950/50 to-cyan-950/40 [body.light-theme_&]:from-emerald-50 [body.light-theme_&]:to-cyan-50 border border-emerald-500/40 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-emerald-300 [body.light-theme_&]:text-emerald-800 block">
                  Total Pelunasan ({activeAllocations.length} Faktur Dipilih)
                </span>
                <div className="text-xl font-black font-mono text-white [body.light-theme_&]:text-slate-900">
                  Rp {totalAllocatedAmount.toLocaleString('id-ID')}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900/90 [body.light-theme_&]:bg-white border border-emerald-500/40 text-[10px] font-mono font-bold text-emerald-300 [body.light-theme_&]:text-emerald-800">
                Mode: {allocationMode}
              </span>
            </div>

            {/* 4 Metode Pembayaran */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block">
                Pilih Metode Pelunasan (4 Channel):
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'TUNAI', label: 'Tunai', sub: 'Lunas Seketika', icon: Banknote },
                    { id: 'TRANSFER_BANK', label: 'Transfer Bank', sub: 'Lunas Seketika', icon: CreditCard },
                    { id: 'BILYET_GIRO', label: 'Bilyet Giro Mundur', sub: 'PENDING_CLEARANCE', icon: Landmark },
                    { id: 'QRIS', label: 'QRIS / QR Code', sub: 'Dinamis & Statis', icon: QrCode },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  const active = paymentMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                        active
                          ? 'bg-violet-600/25 [body.light-theme_&]:bg-violet-50 border-violet-400 text-white [body.light-theme_&]:text-violet-950 shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                          : 'bg-slate-900/80 [body.light-theme_&]:bg-white border-slate-800 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-700 hover:border-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-violet-400 [body.light-theme_&]:text-violet-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-black truncate">{m.label}</div>
                        <div className="text-[9.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
                          {m.sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Method-Specific Forms */}
            {paymentMethod === 'TUNAI' && (
              <div className="p-3 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-emerald-500/30 text-xs space-y-2">
                <div className="text-emerald-300 [body.light-theme_&]:text-emerald-800 font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Pelunasan Tunai (Langsung Lunas &amp; Bebaskan Plafon)</span>
                </div>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Catatan serah terima kas tunai (opsional)..."
                  className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-3 py-2 text-xs text-white [body.light-theme_&]:text-slate-900"
                />
                <button
                  type="button"
                  disabled={isSubmitting || totalAllocatedAmount <= 0}
                  onClick={() => void handleExecuteSettlement()}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer shadow-lg"
                >
                  {isSubmitting
                    ? 'Memproses...'
                    : `✓ Lunasi ${activeAllocations.length} Faktur Tunai (Rp ${totalAllocatedAmount.toLocaleString('id-ID')})`}
                </button>
              </div>
            )}

            {paymentMethod === 'TRANSFER_BANK' && (
              <div className="p-3 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-cyan-500/30 text-xs space-y-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                    Bank Tujuan / Pengirim:
                  </label>
                  <select
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-3 py-2 text-xs text-white [body.light-theme_&]:text-slate-900"
                  >
                    {BANK_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                    No. Referensi Mutasi Bank:
                  </label>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="Contoh: TRF-BCA-992104"
                    className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={isSubmitting || totalAllocatedAmount <= 0}
                  onClick={() => void handleExecuteSettlement()}
                  className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer shadow-lg"
                >
                  {isSubmitting
                    ? 'Memproses...'
                    : `✓ Verifikasi Transfer & Lunasi (Rp ${totalAllocatedAmount.toLocaleString('id-ID')})`}
                </button>
              </div>
            )}

            {paymentMethod === 'BILYET_GIRO' && (
              <div className="p-3 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-amber-500/40 text-xs space-y-2.5">
                <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[10.5px] text-amber-200 [body.light-theme_&]:text-amber-900 flex items-start gap-2">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Giro masuk ke <b>dist_giro_register</b> dengan status <b>PENDING_CLEARANCE</b> dan tetap{' '}
                    <b>menahan plafon kredit outlet</b> sampai kliring dinyatakan <b>CLEARED</b>.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                      Nomor Bilyet Giro: *
                    </label>
                    <input
                      type="text"
                      value={giroNumber}
                      onChange={(e) => setGiroNumber(e.target.value)}
                      placeholder="BG-BCA-889120"
                      className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white [body.light-theme_&]:text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                      Bank Penerbit: *
                    </label>
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-white [body.light-theme_&]:text-slate-900"
                    >
                      {BANK_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                      Tanggal Jatuh Tempo Kliring: *
                    </label>
                    <input
                      type="date"
                      value={giroDueDate}
                      onChange={(e) => setGiroDueDate(e.target.value)}
                      className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-amber-300 [body.light-theme_&]:text-amber-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                      Foto Bilyet Giro (Opsional):
                    </label>
                    <label className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-slate-100 border border-dashed border-slate-600 text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{giroProofUrl ? '✓ Foto Giro Terlampir' : 'Unggah Foto'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, setGiroProofUrl)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSubmitting || totalAllocatedAmount <= 0}
                  onClick={() => void handleExecuteSettlement()}
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer shadow-lg"
                >
                  {isSubmitting
                    ? 'Menyimpan...'
                    : `🏦 Catat Giro PENDING_CLEARANCE (Rp ${totalAllocatedAmount.toLocaleString('id-ID')})`}
                </button>
              </div>
            )}

            {paymentMethod === 'QRIS' && (
              <div className="p-3 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-cyan-500/40 text-xs space-y-2.5">
                {/* Toggle QRIS Dinamis vs QRIS Statis */}
                <div className="grid grid-cols-2 gap-1.5 bg-slate-950 [body.light-theme_&]:bg-slate-100 p-1 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300">
                  <button
                    type="button"
                    onClick={() => setQrisMode('DYNAMIC')}
                    className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                      qrisMode === 'DYNAMIC'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-400 [body.light-theme_&]:text-slate-700'
                    }`}
                  >
                    QRIS Dinamis (Terkunci)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrisMode('STATIC')}
                    className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                      qrisMode === 'STATIC'
                        ? 'bg-violet-500 text-white'
                        : 'text-slate-400 [body.light-theme_&]:text-slate-700'
                    }`}
                  >
                    QRIS Statis (RRN + Bukti)
                  </button>
                </div>

                {qrisMode === 'DYNAMIC' ? (
                  <div className="space-y-2.5">
                    <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-[10.5px] text-cyan-200 [body.light-theme_&]:text-cyan-900 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold">
                        <Lock className="w-3.5 h-3.5 text-cyan-400" />
                        Nominal Faktur Terkunci Otomatis:
                      </span>
                      <span className="font-mono font-black text-xs">
                        Rp {totalAllocatedAmount.toLocaleString('id-ID')}
                      </span>
                    </div>

                    {totalAllocatedAmount > 0 && dynamicQrPayload ? (
                      <div className="flex flex-col items-center p-3 rounded-xl bg-white border border-cyan-300 text-slate-900 space-y-2">
                        <div ref={dynamicQrContainerRef} className="rounded-lg overflow-hidden border border-slate-200 bg-white">
                          <QRCodeCanvas
                            value={dynamicQrPayload}
                            size={220}
                            level="M"
                            bgColor="#FFFFFF"
                            fgColor="#000000"
                            marginSize={4}
                          />
                        </div>
                        {!isLiveMerchantQris && (
                          <div className="px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold text-center">
                            Mode Simulasi QR — Masukkan String QRIS Statis di Pengaturan untuk pembayaran bank riil
                          </div>
                        )}
                        <div className="text-[10px] font-mono font-bold text-slate-700">
                          REF: {dynamicQrRef} • LOCKED IDR {totalAllocatedAmount.toLocaleString('id-ID')}
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadDynamicQrPng}
                          className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh QR</span>
                        </button>
                      </div>
                    ) : (
                      <div className="p-4 text-center text-[11px] text-amber-300 bg-slate-950 rounded-xl border border-amber-500/40 font-semibold">
                        Tambahkan item/nominal terlebih dahulu untuk membuat QRIS Dinamis
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isSubmitting || totalAllocatedAmount <= 0}
                        onClick={() => void handleExecuteSettlement({ qrisSettleImmediately: false })}
                        className="py-2 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 [body.light-theme_&]:text-amber-900 font-black text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        ⏳ Simpan PENDING_QRIS (Tahan Plafon)
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting || totalAllocatedAmount <= 0}
                        onClick={() => void handleExecuteSettlement({ qrisSettleImmediately: true })}
                        className="py-2 px-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        ✓ Konfirmasi SETTLED Sekarang
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {staticQrisImageUrl && (
                      <div className="flex justify-center p-2 bg-white rounded-xl border border-slate-300">
                        <img
                          src={staticQrisImageUrl}
                          alt="QRIS Statis Depo"
                          className="w-28 h-28 object-contain"
                        />
                      </div>
                    )}
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                        RRN (Retrieval Reference Number): *
                      </label>
                      <input
                        type="text"
                        value={qrisRrn}
                        onChange={(e) => setQrisRrn(e.target.value)}
                        placeholder="Contoh: 635190821442 (12 digit RRN struk EDC/e-Wallet)"
                        className="w-full bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-white [body.light-theme_&]:text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                        Unggah Bukti Struk / Screenshot QRIS Statis: *
                      </label>
                      <div className="flex items-center gap-2">
                        <label className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-950 [body.light-theme_&]:bg-slate-100 border border-dashed border-violet-500/50 text-xs text-violet-300 [body.light-theme_&]:text-violet-800 cursor-pointer">
                          <Upload className="w-4 h-4" />
                          <span>
                            {qrisProofUrl ? '✓ Bukti QRIS Statis Terlampir (Ganti)' : 'Pilih Foto Bukti QRIS'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleImageUpload(e, setQrisProofUrl)}
                            className="hidden"
                          />
                        </label>
                        {qrisProofUrl && (
                          <img
                            src={qrisProofUrl}
                            alt="Bukti QRIS"
                            className="w-11 h-11 rounded-lg object-cover border border-violet-400"
                          />
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isSubmitting || totalAllocatedAmount <= 0}
                        onClick={() => void handleExecuteSettlement({ qrisSettleImmediately: false })}
                        className="py-2 px-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 [body.light-theme_&]:text-amber-900 font-black text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        ⏳ Catat PENDING_QRIS
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting || totalAllocatedAmount <= 0}
                        onClick={() => void handleExecuteSettlement({ qrisSettleImmediately: true })}
                        className="py-2 px-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        ✓ Verifikasi &amp; SETTLED
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 2: REGISTER BILYET GIRO MUNDUR (dist_giro_register)      */}
      {/* ================================================================= */}
      {subView === 'giro' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-amber-400" />
                <span>Register Bilyet Giro Mundur (dist_giro_register)</span>
              </h3>
              <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Giro berstatus <b className="text-amber-300 [body.light-theme_&]:text-amber-800">PENDING_CLEARANCE</b>{' '}
                menahan plafon kredit. Jika <b>BOUNCED</b>, seluruh faktur aktif kembali &amp; outlet otomatis masuk{' '}
                <b className="text-rose-400 [body.light-theme_&]:text-rose-700">Credit Hold</b>.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {(['ALL', 'PENDING_CLEARANCE', 'CLEARED', 'BOUNCED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setGiroFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer border ${
                    giroFilter === st
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                      : 'bg-slate-950 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 border-slate-700 [body.light-theme_&]:border-slate-300'
                  }`}
                >
                  {st === 'ALL' ? 'Semua' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {filteredGiros.map((g) => (
              <div
                key={g.id}
                className={`p-3.5 rounded-xl border space-y-2 ${
                  g.status === 'PENDING_CLEARANCE'
                    ? 'bg-amber-950/15 [body.light-theme_&]:bg-amber-50 border-amber-500/45'
                    : g.status === 'BOUNCED'
                    ? 'bg-rose-950/20 [body.light-theme_&]:bg-rose-50 border-rose-500/55'
                    : 'bg-slate-950/70 [body.light-theme_&]:bg-white border-emerald-500/35'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300 font-mono font-black text-xs border border-amber-500/40">
                      {g.giro_number}
                    </span>
                    <span className="font-black text-sm text-white [body.light-theme_&]:text-slate-900">
                      {g.customer_name}
                    </span>
                    <span className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600">
                      • {g.bank_name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-sm text-white [body.light-theme_&]:text-slate-900">
                      Rp {g.amount.toLocaleString('id-ID')}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                        g.status === 'PENDING_CLEARANCE'
                          ? 'bg-amber-500/20 text-amber-300 [body.light-theme_&]:text-amber-900 border-amber-500/50'
                          : g.status === 'CLEARED'
                          ? 'bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:text-emerald-800 border-emerald-500/50'
                          : 'bg-rose-500/20 text-rose-300 [body.light-theme_&]:text-rose-800 border-rose-500/50'
                      }`}
                    >
                      {g.status}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                  <div className="space-y-0.5">
                    <div>
                      Diterima: <b className="font-mono">{g.received_date}</b> • Jatuh Tempo Kliring:{' '}
                      <b className="font-mono text-amber-300 [body.light-theme_&]:text-amber-800">{g.due_date}</b> •
                      Batch: <b className="font-mono">{g.linked_collection_id}</b>
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
                      Alokasi Faktur:{' '}
                      {g.allocated_invoices
                        .map((a) => `${a.receivableId} (Rp ${a.amountApplied.toLocaleString('id-ID')})`)
                        .join(', ')}
                    </div>
                    {g.status === 'BOUNCED' && g.bounced_reason && (
                      <div className="text-rose-300 [body.light-theme_&]:text-rose-800 font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Tolak Kliring: {g.bounced_reason} (Faktur Aktif Kembali + Auto Credit Hold)</span>
                      </div>
                    )}
                  </div>

                  {g.status === 'PENDING_CLEARANCE' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleClearGiro(g)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Tandai CLEARED (Cair)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBounceTargetGiro(g);
                          setBounceReasonInput('Saldo tidak cukup / Tolak kliring BI');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 [body.light-theme_&]:text-rose-800 border border-rose-500/50 font-black text-xs cursor-pointer flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Tandai BOUNCED</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 3: TRANSAKSI QRIS (dist_qris_transactions)               */}
      {/* ================================================================= */}
      {subView === 'qris' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-cyan-400" />
                <span>Register Transaksi QRIS Dinamis &amp; Statis (dist_qris_transactions)</span>
              </h3>
              <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Status <b className="text-cyan-300 [body.light-theme_&]:text-cyan-800">PENDING_QRIS</b> tetap menahan plafon kredit hingga settlement bank berstatus <b>SETTLED</b>.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {(['ALL', 'PENDING_QRIS', 'SETTLED', 'EXPIRED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setQrisFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer border ${
                    qrisFilter === st
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                      : 'bg-slate-950 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-700 border-slate-700 [body.light-theme_&]:border-slate-300'
                  }`}
                >
                  {st === 'ALL' ? 'Semua' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
            {filteredQris.map((q) => (
              <div
                key={q.id}
                className={`p-3.5 rounded-xl border space-y-2 ${
                  q.status === 'PENDING_QRIS'
                    ? 'bg-cyan-950/15 [body.light-theme_&]:bg-cyan-50 border-cyan-500/45'
                    : q.status === 'SETTLED'
                    ? 'bg-slate-950/70 [body.light-theme_&]:bg-white border-emerald-500/35'
                    : 'bg-slate-950/60 border-slate-700 opacity-75'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-cyan-300 font-mono font-black text-xs border border-cyan-500/40">
                      {q.qris_tx_number}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-violet-500/20 text-violet-300 [body.light-theme_&]:text-violet-800 border border-violet-500/40">
                      {q.qris_mode === 'DYNAMIC' ? '🔒 QRIS Dinamis (Nominal Terkunci)' : '📷 QRIS Statis'}
                    </span>
                    <span className="font-black text-sm text-white [body.light-theme_&]:text-slate-900">
                      {q.customer_name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-sm text-white [body.light-theme_&]:text-slate-900">
                      Rp {q.amount.toLocaleString('id-ID')}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                        q.status === 'PENDING_QRIS'
                          ? 'bg-amber-500/20 text-amber-300 [body.light-theme_&]:text-amber-900 border-amber-500/50'
                          : q.status === 'SETTLED'
                          ? 'bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:text-emerald-800 border-emerald-500/50'
                          : 'bg-slate-700 text-slate-300 border-slate-600'
                      }`}
                    >
                      {q.status}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                  <div className="flex items-center gap-3">
                    {q.proof_image_url && (
                      <img
                        src={q.proof_image_url}
                        alt="Bukti QRIS"
                        className="w-12 h-12 rounded-lg object-cover border border-cyan-500/50 shrink-0"
                      />
                    )}
                    <div className="space-y-0.5">
                      <div>
                        RRN: <b className="font-mono text-cyan-300 [body.light-theme_&]:text-cyan-800">{q.rrn || 'Menunggu RRN Callback'}</b> • Batch:{' '}
                        <b className="font-mono">{q.linked_collection_id}</b>
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
                        Faktur: {q.allocated_invoices.map((a) => `${a.receivableId} (Rp ${a.amountApplied.toLocaleString('id-ID')})`).join(', ')}
                      </div>
                    </div>
                  </div>

                  {q.status === 'PENDING_QRIS' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSettleQrisTarget(q);
                          setSettleQrisRrnInput(q.rrn || `RRN-${Date.now().toString().slice(-8)}`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>Konfirmasi SETTLED</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExpireQris(q)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 font-bold text-xs cursor-pointer"
                      >
                        Expired / Batal
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 4: RIWAYAT PELUNASAN BATCH (dist_ar_collections)         */}
      {/* ================================================================= */}
      {subView === 'history' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="shrink-0">
            <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-violet-400" />
              <span>Riwayat Pelunasan Multi-Faktur (dist_ar_collections)</span>
            </h3>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {collections.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-violet-300 [body.light-theme_&]:text-violet-800">
                      {c.collection_number}
                    </span>
                    <span className="font-bold text-white [body.light-theme_&]:text-slate-900">
                      {c.customer_name}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-cyan-300 font-mono text-[10px] border border-slate-700">
                      {c.payment_method} • {c.allocation_mode}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
                    Ref: {c.reference_id} • Faktur:{' '}
                    {c.allocated_invoices
                      .map((a) => `${a.receivableId} (-Rp ${a.amountApplied.toLocaleString('id-ID')})`)
                      .join(' | ')}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-black text-sm text-emerald-400 [body.light-theme_&]:text-emerald-700">
                    Rp {c.total_amount.toLocaleString('id-ID')}
                  </div>
                  <span className="text-[10px] font-mono font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    {c.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: KONFIRMASI GIRO BOUNCED */}
      {bounceTargetGiro && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleConfirmBounceGiro(e)}
            className="w-full max-w-md bg-slate-900 border-2 border-rose-500/70 rounded-2xl p-5 space-y-3 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2 text-rose-400 font-black text-sm">
                <FileWarning className="w-5 h-5" />
                <span>Tolak Kliring Giro (BOUNCED)</span>
              </div>
              <button
                type="button"
                onClick={() => setBounceTargetGiro(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-300 space-y-1">
              <p>
                Giro <b className="font-mono text-amber-300">{bounceTargetGiro.giro_number}</b> senilai{' '}
                <b className="font-mono text-white">Rp {bounceTargetGiro.amount.toLocaleString('id-ID')}</b> untuk{' '}
                <b>{bounceTargetGiro.customer_name}</b> akan ditandai <b>BOUNCED</b>.
              </p>
              <p className="text-rose-300 font-semibold">
                Efek otomatis: seluruh faktur terkait aktif kembali menjadi piutang terbuka &amp; outlet otomatis masuk status{' '}
                <b>CREDIT HOLD</b>.
              </p>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">Alasan Tolak Kliring Bank:</label>
              <input
                type="text"
                required
                value={bounceReasonInput}
                onChange={(e) => setBounceReasonInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBounceTargetGiro(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Konfirmasi BOUNCED &amp; Aktifkan Credit Hold
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: SETTLEMENT QRIS */}
      {settleQrisTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border-2 border-emerald-500/70 rounded-2xl p-5 space-y-3 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2 text-emerald-400 font-black text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>Konfirmasi Settlement QRIS</span>
              </div>
              <button
                type="button"
                onClick={() => setSettleQrisTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-300">
              Transaksi <b className="font-mono text-cyan-300">{settleQrisTarget.qris_tx_number}</b> (
              <b>{settleQrisTarget.customer_name}</b>) sebesar{' '}
              <b className="font-mono text-white">Rp {settleQrisTarget.amount.toLocaleString('id-ID')}</b> akan diubah menjadi{' '}
              <b className="text-emerald-300">SETTLED</b> dan plafon kredit outlet dilepas.
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">Nomor RRN Settlement Bank:</label>
              <input
                type="text"
                value={settleQrisRrnInput}
                onChange={(e) => setSettleQrisRrnInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-cyan-300"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSettleQrisTarget(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmQrisSettle(settleQrisTarget, settleQrisRrnInput)}
                className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
              >
                Tandai SETTLED &amp; Lepas Plafon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

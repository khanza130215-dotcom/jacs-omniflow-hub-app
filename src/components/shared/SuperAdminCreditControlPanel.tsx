import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Lock,
  Unlock,
  FileText,
  RefreshCw,
  AlertTriangle,
  Sliders,
  CheckCircle2,
} from 'lucide-react';
import {
  DistOutletProfile,
  DistAuditLogRecord,
  INITIAL_DIST_OUTLETS,
  DIST_OUTLETS_UPDATED_EVENT,
  DIST_AUDIT_LOGS_UPDATED_EVENT,
  getGlobalCreditGracePeriodDays,
  setGlobalCreditGracePeriodDays,
  getCreditExposureBreakdown,
  getCreditHoldEvaluation,
  syncOutletAutoCreditHold,
  lockOutletCreditHold,
  loadDistOutletsFromStore,
  saveDistOutletToStore,
  logDistAuditToStore,
  loadDistAuditLogsFromStore,
} from '../../services/distOutletStore';
import { CreditHoldUnlockModal } from './CreditHoldUnlockModal';

interface SuperAdminCreditControlPanelProps {
  onNotify?: (message: string) => void;
}

export const SuperAdminCreditControlPanel: React.FC<SuperAdminCreditControlPanelProps> = ({
  onNotify,
}) => {
  const [outlets, setOutlets] = useState<DistOutletProfile[]>(INITIAL_DIST_OUTLETS);
  const [auditLogs, setAuditLogs] = useState<DistAuditLogRecord[]>([]);
  const [graceDaysInput, setGraceDaysInput] = useState<number>(() =>
    getGlobalCreditGracePeriodDays()
  );
  const [unlockTarget, setUnlockTarget] = useState<DistOutletProfile | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'hold' | 'override'>('all');

  const notify = (msg: string) => {
    if (onNotify) onNotify(msg);
  };

  const refreshData = async () => {
    const [loadedOutlets, loadedLogs] = await Promise.all([
      loadDistOutletsFromStore(),
      loadDistAuditLogsFromStore(),
    ]);
    setOutlets(loadedOutlets);
    setAuditLogs(loadedLogs);
  };

  useEffect(() => {
    void refreshData();
    const onOutletChange = () => void refreshData();
    const onLogChange = () => void refreshData();
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutletChange);
    window.addEventListener(DIST_AUDIT_LOGS_UPDATED_EVENT, onLogChange);
    return () => {
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutletChange);
      window.removeEventListener(DIST_AUDIT_LOGS_UPDATED_EVENT, onLogChange);
    };
  }, []);

  const summary = useMemo(() => {
    let totalExposure = 0;
    let totalLimit = 0;
    let holdCount = 0;
    let overrideCount = 0;
    outlets.forEach((o) => {
      const ev = getCreditHoldEvaluation(o);
      totalExposure += ev.exposure;
      totalLimit += o.creditLimit || 0;
      if (ev.isHold) holdCount += 1;
      if (ev.hasActiveOverride) overrideCount += 1;
    });
    return { totalExposure, totalLimit, holdCount, overrideCount };
  }, [outlets]);

  const filteredOutlets = useMemo(() => {
    return outlets.filter((o) => {
      const ev = getCreditHoldEvaluation(o);
      if (filterMode === 'hold') return ev.isHold;
      if (filterMode === 'override') return ev.hasActiveOverride;
      return true;
    });
  }, [outlets, filterMode]);

  const handleSaveGracePeriod = async () => {
    const savedDays = setGlobalCreditGracePeriodDays(graceDaysInput);
    let triggeredCount = 0;
    for (const outlet of outlets) {
      const updatedTarget: DistOutletProfile = {
        ...outlet,
        gracePeriodDays: savedDays,
      };
      await saveDistOutletToStore(updatedTarget);
      const res = await syncOutletAutoCreditHold(
        updatedTarget,
        0,
        'Super Admin (Kebijakan Grace Period)'
      );
      if (res.newlyTriggered) triggeredCount += 1;
    }
    await logDistAuditToStore(
      'Super Admin Root',
      'CREDIT_POLICY_UPDATED',
      `Mengubah Grace Period faktur overdue menjadi ${savedDays} hari (${triggeredCount} outlet otomatis masuk Credit Hold).`
    );
    await refreshData();
    notify(
      `✓ Grace Period diperbarui ke ${savedDays} hari (${triggeredCount} outlet baru terpicu Credit Hold).`
    );
  };

  const handleAdjustBouncedGiro = async (outlet: DistOutletProfile, delta: number) => {
    const nextGiroCount = Math.max(0, (outlet.bouncedGiroCount || 0) + delta);
    const updated: DistOutletProfile = {
      ...outlet,
      bouncedGiroCount: nextGiroCount,
      holdOverrideActive: delta > 0 ? false : outlet.holdOverrideActive,
    };
    await saveDistOutletToStore(updated);
    if (nextGiroCount > 0) {
      await syncOutletAutoCreditHold(updated, 0, 'Super Admin (Deteksi Bounced Giro)');
    } else {
      await logDistAuditToStore(
        'Super Admin Root',
        'BOUNCED_GIRO_CLEARED',
        `Membersihkan catatan Bounced Giro untuk ${outlet.storeName} (${outlet.outletCode})`,
        outlet.id
      );
    }
    await refreshData();
    notify(
      nextGiroCount > 0
        ? `⚠️ Bounced Giro ${outlet.storeName} = ${nextGiroCount} → Credit Hold aktif otomatis!`
        : `✓ Catatan Bounced Giro ${outlet.storeName} dibersihkan.`
    );
  };

  const handleAdjustOverdueDays = async (outlet: DistOutletProfile, delta: number) => {
    const nextOverdue = Math.max(0, (outlet.oldestOverdueDays || 0) + delta);
    const updated: DistOutletProfile = {
      ...outlet,
      oldestOverdueDays: nextOverdue,
      holdOverrideActive: delta > 0 ? false : outlet.holdOverrideActive,
    };
    await saveDistOutletToStore(updated);
    const res = await syncOutletAutoCreditHold(updated, 0, 'Super Admin (Audit Aging Faktur)');
    await refreshData();
    if (res.newlyTriggered) {
      notify(`⚠️ Overdue ${outlet.storeName} = ${nextOverdue} hari → Credit Hold aktif otomatis!`);
    } else {
      notify(`✓ Aging overdue ${outlet.storeName} diperbarui menjadi ${nextOverdue} hari.`);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900/90 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-cyan-400/75 shadow-[0_0_14px_rgba(6,182,212,0.18)] p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 [body.light-theme_&]:bg-cyan-50 border border-cyan-500/40 text-cyan-400 [body.light-theme_&]:text-cyan-800 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900">
              Kontrol Kredit Anti-Double Counting &amp; Otorisasi Credit Hold
            </h2>
            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-700 font-medium">
              Formula: Open Invoice + Unbilled DO + Open SO + Pending Giro + Pending QRIS - Unapplied Credit Notes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-cyan-400/75 rounded-xl px-2.5 py-1.5 text-xs">
            <Sliders className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-800" />
            <span className="text-slate-300 [body.light-theme_&]:text-slate-800 font-bold">Grace Period:</span>
            <input
              type="number"
              min={0}
              max={60}
              value={graceDaysInput}
              onChange={(e) => setGraceDaysInput(Math.max(0, Number(e.target.value) || 0))}
              className="w-12 bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-lg px-1.5 py-0.5 text-center font-mono font-bold text-cyan-300 [body.light-theme_&]:text-cyan-900"
            />
            <span className="text-slate-400 [body.light-theme_&]:text-slate-700">Hari</span>
            <button
              type="button"
              onClick={handleSaveGracePeriod}
              className="ml-1 px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-[11px] cursor-pointer"
            >
              Terapkan
            </button>
          </div>

          <button
            type="button"
            onClick={() => void refreshData()}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 [body.light-theme_&]:bg-slate-100 hover:bg-slate-700 text-slate-200 [body.light-theme_&]:text-slate-900 border border-slate-700 [body.light-theme_&]:border-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-cyan-400/75">
          <span className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-700 font-semibold block">
            Total Credit Exposure
          </span>
          <b className="text-sm sm:text-base font-mono font-black text-cyan-300 [body.light-theme_&]:text-cyan-900">
            Rp {summary.totalExposure.toLocaleString('id-ID')}
          </b>
        </div>
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-cyan-400/75">
          <span className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-700 font-semibold block">
            Total Plafon Kredit B2B
          </span>
          <b className="text-sm sm:text-base font-mono font-black text-white [body.light-theme_&]:text-slate-900">
            Rp {summary.totalLimit.toLocaleString('id-ID')}
          </b>
        </div>
        <div className="p-3 rounded-xl bg-rose-950/20 [body.light-theme_&]:bg-rose-50 border border-rose-500/40">
          <span className="text-[10.5px] text-rose-300 [body.light-theme_&]:text-rose-800 font-semibold block">
            Outlet Status Credit Hold
          </span>
          <b className="text-sm sm:text-base font-mono font-black text-rose-400 [body.light-theme_&]:text-rose-900">
            {summary.holdCount} Outlet Terkunci
          </b>
        </div>
        <div className="p-3 rounded-xl bg-emerald-950/20 [body.light-theme_&]:bg-emerald-50 border border-emerald-500/40">
          <span className="text-[10.5px] text-emerald-300 [body.light-theme_&]:text-emerald-800 font-semibold block">
            Log Audit Permanen (dist_audit_logs)
          </span>
          <b className="text-sm sm:text-base font-mono font-black text-emerald-400 [body.light-theme_&]:text-emerald-900">
            {auditLogs.length} Catatan
          </b>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2 flex-wrap text-xs">
        {(
          [
            { id: 'all', label: `Semua Outlet (${outlets.length})` },
            { id: 'hold', label: `Credit Hold (${summary.holdCount})` },
            { id: 'override', label: `Override Aktif (${summary.overrideCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterMode(tab.id)}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterMode === tab.id
                ? 'bg-cyan-500 text-slate-950 shadow-sm'
                : 'bg-slate-800 [body.light-theme_&]:bg-slate-100 text-slate-300 [body.light-theme_&]:text-slate-800 border border-slate-700 [body.light-theme_&]:border-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Outlet Credit Matrix */}
      <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1 custom-scrollbar">
        {filteredOutlets.map((outlet) => {
          const breakdown = getCreditExposureBreakdown(outlet);
          const ev = getCreditHoldEvaluation(outlet);
          return (
            <div
              key={outlet.id}
              className={`p-3 rounded-xl border space-y-2.5 ${
                ev.isHold
                  ? 'bg-rose-950/20 [body.light-theme_&]:bg-rose-50 border-rose-500/60'
                  : ev.hasActiveOverride
                  ? 'bg-amber-950/20 [body.light-theme_&]:bg-amber-50 border-amber-500/50'
                  : 'bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border-slate-800 [body.light-theme_&]:border-cyan-400/60'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 [body.light-theme_&]:bg-white text-cyan-300 [body.light-theme_&]:text-cyan-900 border border-slate-700 [body.light-theme_&]:border-cyan-400">
                      {outlet.outletCode}
                    </span>
                    <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                      {outlet.storeName}
                    </h3>
                    {ev.isHold ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 [body.light-theme_&]:bg-rose-100 text-rose-300 [body.light-theme_&]:text-rose-900 border border-rose-500/40 font-black flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        CREDIT HOLD AKTIF
                      </span>
                    ) : ev.hasActiveOverride ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 [body.light-theme_&]:bg-amber-100 text-amber-300 [body.light-theme_&]:text-amber-900 border border-amber-500/40 font-black flex items-center gap-1">
                        <Unlock className="w-3 h-3" />
                        OVERRIDE PIN ({outlet.holdOverrideBy})
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 [body.light-theme_&]:bg-emerald-100 text-emerald-300 [body.light-theme_&]:text-emerald-900 border border-emerald-500/40 font-bold flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        KREDIT AMAN
                      </span>
                    )}
                  </div>
                  {ev.reasons.length > 0 && (
                    <p className="text-[10.5px] text-rose-300 [body.light-theme_&]:text-rose-900 font-semibold mt-1">
                      Pemicu: {ev.reasons.join(' • ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void handleAdjustOverdueDays(outlet, 3)}
                    className="px-2 py-1 rounded-lg bg-slate-800 [body.light-theme_&]:bg-white hover:bg-slate-700 text-slate-200 [body.light-theme_&]:text-slate-900 border border-slate-700 [body.light-theme_&]:border-slate-300 text-[10px] font-bold cursor-pointer"
                    title="Tambah simulasi aging faktur +3 hari"
                  >
                    +3h Overdue ({outlet.oldestOverdueDays}h)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAdjustBouncedGiro(outlet, outlet.bouncedGiroCount > 0 ? -outlet.bouncedGiroCount : 1)}
                    className="px-2 py-1 rounded-lg bg-amber-500/20 [body.light-theme_&]:bg-amber-100 hover:bg-amber-500/30 text-amber-300 [body.light-theme_&]:text-amber-900 border border-amber-500/40 text-[10px] font-bold cursor-pointer"
                  >
                    {outlet.bouncedGiroCount > 0 ? `Reset Giro (${outlet.bouncedGiroCount})` : '+1 Bounced Giro'}
                  </button>
                  {ev.isHold ? (
                    <button
                      type="button"
                      onClick={() => setUnlockTarget(outlet)}
                      className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-black text-[10.5px] flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Buka Hold (PIN)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void lockOutletCreditHold(
                          outlet,
                          'Super Admin Root',
                          'Penguncian manual kebijakan kredit oleh Super Admin'
                        ).then(() => {
                          void refreshData();
                          notify(`🔒 Credit Hold diaktifkan untuk ${outlet.storeName}`);
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-800 [body.light-theme_&]:bg-slate-200 hover:bg-rose-500/30 text-slate-200 [body.light-theme_&]:text-slate-900 border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-[10.5px] flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Kunci Hold</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 6-Component Anti-Double Counting Exposure Grid */}
              <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5 font-mono text-[10px]">
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">Open Inv</span>
                  <b className="text-white [body.light-theme_&]:text-slate-900">Rp {breakdown.openInvoiceBalance.toLocaleString('id-ID')}</b>
                </div>
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Unbilled DO</span>
                  <b className="text-white [body.light-theme_&]:text-slate-900">Rp {breakdown.unbilledDoValue.toLocaleString('id-ID')}</b>
                </div>
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Open SO</span>
                  <b className="text-white [body.light-theme_&]:text-slate-900">Rp {breakdown.openSoValue.toLocaleString('id-ID')}</b>
                </div>
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Giro</span>
                  <b className="text-amber-300 [body.light-theme_&]:text-amber-800">Rp {breakdown.pendingGiroValue.toLocaleString('id-ID')}</b>
                </div>
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ QRIS</span>
                  <b className="text-amber-300 [body.light-theme_&]:text-amber-800">Rp {breakdown.pendingQrisSettlement.toLocaleString('id-ID')}</b>
                </div>
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">- Unapp CN</span>
                  <b className="text-emerald-400 [body.light-theme_&]:text-emerald-800">-Rp {breakdown.unappliedCreditNotes.toLocaleString('id-ID')}</b>
                </div>
                <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-cyan-50 border border-cyan-500/40">
                  <span className="text-cyan-300 [body.light-theme_&]:text-cyan-900 block font-bold">Exposure / Limit</span>
                  <b className={ev.isOverLimit ? 'text-rose-400 [body.light-theme_&]:text-rose-800' : 'text-cyan-300 [body.light-theme_&]:text-cyan-950'}>
                    {(breakdown.totalExposure / 1000000).toFixed(2)}jt / {(outlet.creditLimit / 1000000).toFixed(1)}jt
                  </b>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Permanent dist_audit_logs Ledger */}
      <div className="rounded-xl bg-slate-950/80 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-cyan-400/75 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black text-cyan-300 [body.light-theme_&]:text-cyan-900 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            <span>Jejak Audit Permanen Kontrol Kredit (dist_audit_logs)</span>
          </h3>
          <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-700">
            Menampilkan {Math.min(auditLogs.length, 8)} log terbaru
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-3 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200 text-[11px] text-slate-400 [body.light-theme_&]:text-slate-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 [body.light-theme_&]:text-emerald-700 shrink-0" />
            <span>Belum ada log perubahan Credit Hold di dist_audit_logs. Buka/kunci hold atau ubah kebijakan untuk mencatat audit log permanen.</span>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {auditLogs.slice(0, 8).map((log) => (
              <div
                key={log.id}
                className="p-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200 text-[11px] flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-black ${
                        log.action.includes('UNLOCK')
                          ? 'bg-emerald-500/20 [body.light-theme_&]:bg-emerald-100 text-emerald-300 [body.light-theme_&]:text-emerald-900'
                          : log.action.includes('HOLD')
                          ? 'bg-rose-500/20 [body.light-theme_&]:bg-rose-100 text-rose-300 [body.light-theme_&]:text-rose-900'
                          : 'bg-cyan-500/20 [body.light-theme_&]:bg-cyan-100 text-cyan-300 [body.light-theme_&]:text-cyan-900'
                      }`}
                    >
                      {log.action}
                    </span>
                    <b className="text-white [body.light-theme_&]:text-slate-900">{log.actor}</b>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
                    {new Date(log.created_at).toLocaleString('id-ID')}
                  </span>
                </div>
                <p className="text-slate-300 [body.light-theme_&]:text-slate-800">{log.details}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {unlockTarget && (
        <CreditHoldUnlockModal
          outlet={unlockTarget}
          onClose={() => setUnlockTarget(null)}
          onUnlocked={(updated, actorLabel) => {
            setUnlockTarget(null);
            void refreshData();
            notify(`✓ Credit Hold ${updated.storeName} dibuka oleh ${actorLabel} & tercatat ke dist_audit_logs!`);
          }}
        />
      )}
    </div>
  );
};

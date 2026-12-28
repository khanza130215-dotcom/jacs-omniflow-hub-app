import React, { useState } from 'react';
import { ShieldAlert, KeyRound, Lock, X, CheckCircle2 } from 'lucide-react';
import {
  DistOutletProfile,
  getCreditExposureBreakdown,
  getCreditHoldEvaluation,
  unlockOutletCreditHoldWithPin,
} from '../../services/distOutletStore';

interface CreditHoldUnlockModalProps {
  outlet: DistOutletProfile;
  pendingOrderAmount?: number;
  onClose: () => void;
  onUnlocked: (updatedOutlet: DistOutletProfile, actorLabel: string) => void;
  onError?: (message: string) => void;
}

export const CreditHoldUnlockModal: React.FC<CreditHoldUnlockModalProps> = ({
  outlet,
  pendingOrderAmount = 0,
  onClose,
  onUnlocked,
  onError,
}) => {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [extraTolerance, setExtraTolerance] = useState<number>(Math.max(0, pendingOrderAmount));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const breakdown = getCreditExposureBreakdown(outlet);
  const evalInfo = getCreditHoldEvaluation(outlet, pendingOrderAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await unlockOutletCreditHoldWithPin(
        outlet,
        pin,
        reason,
        extraTolerance
      );
      if (!result.ok || !result.updatedOutlet) {
        const msg = result.error || 'PIN Owner / Super Admin salah.';
        setErrorMsg(msg);
        if (onError) onError(msg);
        setSubmitting(false);
        return;
      }
      onUnlocked(result.updatedOutlet, result.actorLabel || 'Owner / Super Admin');
    } catch {
      setErrorMsg('Gagal memproses otorisasi Credit Hold.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-lg bg-slate-900 [body.light-theme_&]:bg-white border border-rose-500/60 [body.light-theme_&]:border-rose-500 rounded-xl p-4 sm:p-6 shadow-[0_0_35px_rgba(244,63,94,0.3)] space-y-4 max-h-[88vh] overflow-y-auto my-auto text-slate-100 [body.light-theme_&]:text-slate-900"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 [body.light-theme_&]:bg-rose-100 border border-rose-500/40 text-rose-400 [body.light-theme_&]:text-rose-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900">
                Buka Kunci Credit Hold (PIN Owner / Super Admin)
              </h3>
              <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-700">
                Outlet: <b className="text-white [body.light-theme_&]:text-slate-900">{outlet.storeName}</b> ({outlet.outletCode})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800 [body.light-theme_&]:bg-slate-100 hover:bg-slate-700 [body.light-theme_&]:hover:bg-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Formula Anti-Double Counting Breakdown */}
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-cyan-500/30 [body.light-theme_&]:border-cyan-400 space-y-2 text-[11px]">
          <div className="flex items-center justify-between font-bold text-cyan-300 [body.light-theme_&]:text-cyan-900">
            <span>Rincian Credit Exposure (Anti-Double Counting)</span>
            <span className="font-mono">
              Total: Rp {breakdown.totalExposure.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono text-[10px]">
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Open Invoice</span>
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
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Pending Giro</span>
              <b className="text-amber-300 [body.light-theme_&]:text-amber-800">Rp {breakdown.pendingGiroValue.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Pending QRIS</span>
              <b className="text-amber-300 [body.light-theme_&]:text-amber-800">Rp {breakdown.pendingQrisSettlement.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">- Unapplied CN</span>
              <b className="text-emerald-400 [body.light-theme_&]:text-emerald-700">-Rp {breakdown.unappliedCreditNotes.toLocaleString('id-ID')}</b>
            </div>
          </div>

          {evalInfo.reasons.length > 0 && (
            <div className="pt-1.5 border-t border-slate-800 [body.light-theme_&]:border-slate-200 space-y-1">
              <span className="text-[10px] font-black text-rose-400 [body.light-theme_&]:text-rose-800 uppercase block">
                Pemicu Credit Hold Aktif:
              </span>
              {evalInfo.reasons.map((r, i) => (
                <div key={i} className="text-[10.5px] text-rose-300 [body.light-theme_&]:text-rose-800 font-semibold">
                  • {r}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
              Alasan Pembukaan Kunci Credit Hold (Dicatat Permanen ke dist_audit_logs):
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Pelanggan sudah transfer parsial / persetujuan Owner"
              className="w-full bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-xl px-3 py-2 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                Toleransi Order Tambahan (Rp):
              </label>
              <input
                type="number"
                min={0}
                step={100000}
                value={extraTolerance}
                onChange={(e) => setExtraTolerance(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 rounded-xl px-3 py-2 font-mono font-bold text-cyan-300 [body.light-theme_&]:text-cyan-900 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                PIN Owner / Super Admin:
              </label>
              <input
                type="password"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="1234 / 9999"
                required
                className="w-full bg-slate-950 [body.light-theme_&]:bg-white border border-rose-500/50 rounded-xl px-3 py-2 text-center text-base font-mono font-black text-white [body.light-theme_&]:text-slate-900 tracking-widest focus:outline-none focus:border-rose-400"
              />
            </div>
          </div>

          <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-700 shrink-0" />
            <span>
              Validasi PIN: Owner (<b className="font-mono">1234</b>), Super Admin Root (<b className="font-mono">9999</b> / PIN Root kustom), atau Override (<b className="font-mono">8888</b>).
            </span>
          </p>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 [body.light-theme_&]:bg-rose-50 border border-rose-500/50 text-rose-300 [body.light-theme_&]:text-rose-800 font-bold text-[11px]">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 [body.light-theme_&]:bg-slate-200 hover:bg-slate-700 text-slate-300 [body.light-theme_&]:text-slate-800 text-xs font-bold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting || pin.length < 4}
            className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-[0_0_15px_rgba(244,63,94,0.4)] cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{submitting ? 'Memverifikasi...' : 'Buka Hold & Catat Audit'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

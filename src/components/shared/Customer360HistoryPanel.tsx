import React from 'react';
import {
  Building2,
  History,
  UserCheck,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  ShieldAlert,
  MapPin,
  Phone,
  Package,
  Clock,
  CheckCircle2,
  X,
} from 'lucide-react';
import { OrderItem } from '../../types';
import {
  DistOutletProfile,
  computeCreditExposure,
  getCreditExposureBreakdown,
  getCreditHoldEvaluation,
  isOutletOnCreditHold,
  getOutletRepeatStatus,
  getOutletPaymentPerformance,
  getEffectiveOutletSkuPurchases,
} from '../../services/distOutletStore';

interface Customer360HistoryPanelProps {
  outlet: DistOutletProfile;
  liveOrders?: OrderItem[];
  onClose: () => void;
  onOneClickReorder: (outlet: DistOutletProfile) => void;
  onRequestUnlockHold?: (outlet: DistOutletProfile) => void;
}

export const Customer360HistoryPanel: React.FC<Customer360HistoryPanelProps> = ({
  outlet,
  liveOrders = [],
  onClose,
  onOneClickReorder,
  onRequestUnlockHold,
}) => {
  const exposure = computeCreditExposure(outlet);
  const exposureBreakdown = getCreditExposureBreakdown(outlet);
  const holdEval = getCreditHoldEvaluation(outlet);
  const isHold = isOutletOnCreditHold(outlet);
  const repeatInfo = getOutletRepeatStatus(outlet);
  const payPerf = getOutletPaymentPerformance(outlet);
  const skuPurchases = getEffectiveOutletSkuPurchases(outlet, liveOrders);
  const returnItems = outlet.returnHistoryItems || [];

  const payRatioPct = Math.min(
    100,
    Math.round((payPerf.avgPaymentDays / Math.max(1, payPerf.topDays)) * 100)
  );

  return (
    <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/60 [body.light-theme_&]:border-cyan-500 rounded-t-3xl sm:rounded-2xl p-4 sm:p-6 shadow-[0_0_40px_rgba(6,182,212,0.3)] space-y-4 max-h-[92vh] overflow-y-auto text-slate-100 [body.light-theme_&]:text-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 [body.light-theme_&]:bg-cyan-100 border border-cyan-500/40 text-cyan-300 [body.light-theme_&]:text-cyan-800 flex items-center justify-center font-bold shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900">
                  Customer 360° • {outlet.storeName}
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 [body.light-theme_&]:bg-purple-100 text-purple-300 [body.light-theme_&]:text-purple-900 border border-purple-500/40 font-bold">
                  {outlet.tier}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 [body.light-theme_&]:text-slate-700 mt-1">
                <span className="font-mono text-cyan-300 [body.light-theme_&]:text-cyan-800 font-bold">
                  {outlet.outletCode}
                </span>
                <span>Pemilik: <b className="text-slate-200 [body.light-theme_&]:text-slate-900">{outlet.ownerName}</b></span>
                <span className="flex items-center gap-1">
                  <Phone className="w-3 h-3 text-emerald-400 [body.light-theme_&]:text-emerald-700" />
                  {outlet.phone}
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-cyan-400 [body.light-theme_&]:text-cyan-700" />
                  {outlet.route}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800 [body.light-theme_&]:bg-slate-100 hover:bg-slate-700 [body.light-theme_&]:hover:bg-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* MISSING REPEAT ORDER ALERT & CREDIT HOLD ALERTS */}
        {repeatInfo.isMissingRepeat && (
          <div className="p-3 rounded-xl bg-amber-500/15 [body.light-theme_&]:bg-amber-50 border border-amber-500/50 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 [body.light-theme_&]:text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-black text-amber-300 [body.light-theme_&]:text-amber-900">
                  ⚠️ Missing Repeat Order Alert (+{repeatInfo.overdueRepeatDays} Hari Terlambat Pesan Ulang)
                </p>
                <p className="text-[11px] text-amber-200/90 [body.light-theme_&]:text-amber-800 mt-0.5">
                  Order terakhir tercatat <b>{outlet.lastOrderDate}</b> ({repeatInfo.daysSinceLastOrder} hari lalu), melewati siklus repeat order rutin setiap <b>{repeatInfo.repeatCycleDays} hari</b>. Segera follow-up atau klik One-Click Reorder.
                </p>
              </div>
            </div>
          </div>
        )}

        {isHold && (
          <div className="p-3 rounded-xl bg-rose-500/15 [body.light-theme_&]:bg-rose-50 border border-rose-500/50 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-rose-400 [body.light-theme_&]:text-rose-700 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-black text-rose-300 [body.light-theme_&]:text-rose-900">
                  🔒 Status Outlet: CREDIT HOLD AKTIF
                </p>
                <p className="text-[11px] text-rose-200/90 [body.light-theme_&]:text-rose-800">
                  {holdEval.reasons.length > 0
                    ? holdEval.reasons.join(' • ')
                    : `Exposure Rp ${exposure.toLocaleString('id-ID')} / Plafon Rp ${outlet.creditLimit.toLocaleString('id-ID')}`}
                </p>
              </div>
            </div>
            {onRequestUnlockHold && (
              <button
                type="button"
                onClick={() => onRequestUnlockHold(outlet)}
                className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-black text-[11px] cursor-pointer shrink-0"
              >
                Buka Hold (PIN)
              </button>
            )}
          </div>
        )}

        {/* RINCIAN FORMULA CREDIT EXPOSURE ANTI-DOUBLE COUNTING */}
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-cyan-500/30 [body.light-theme_&]:border-cyan-400/75 space-y-2 text-[10.5px]">
          <div className="flex items-center justify-between font-bold text-cyan-300 [body.light-theme_&]:text-cyan-900">
            <span>Credit Exposure Anti-Double Counting (Grace Period: {holdEval.gracePeriodDays}h)</span>
            <span className="font-mono">
              Total: Rp {exposureBreakdown.totalExposure.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 font-mono text-[9.5px]">
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">Open Inv</span>
              <b>Rp {exposureBreakdown.openInvoiceBalance.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Unbilled DO</span>
              <b>Rp {exposureBreakdown.unbilledDoValue.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Open SO</span>
              <b>Rp {exposureBreakdown.openSoValue.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ Giro</span>
              <b>Rp {exposureBreakdown.pendingGiroValue.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">+ QRIS</span>
              <b>Rp {exposureBreakdown.pendingQrisSettlement.toLocaleString('id-ID')}</b>
            </div>
            <div className="p-1.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-slate-400 [body.light-theme_&]:text-slate-600 block">- Credit Note</span>
              <b className="text-emerald-400 [body.light-theme_&]:text-emerald-700">-Rp {exposureBreakdown.unappliedCreditNotes.toLocaleString('id-ID')}</b>
            </div>
          </div>
        </div>

        {/* KPI RINGKASAN: RATA-RATA PELUNASAN VS TOP + PLAFON + SIKLUS */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="bg-slate-950/70 [body.light-theme_&]:bg-slate-50 p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200">
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 block">
              Plafon &amp; Exposure Kredit
            </span>
            <b className="text-cyan-300 [body.light-theme_&]:text-cyan-900 text-sm font-mono block mt-0.5">
              Rp {outlet.creditLimit.toLocaleString('id-ID')}
            </b>
            <span className={`text-[10px] font-mono font-bold ${exposure > outlet.creditLimit ? 'text-rose-400 [body.light-theme_&]:text-rose-700' : 'text-slate-300 [body.light-theme_&]:text-slate-700'}`}>
              Terpakai: Rp {exposure.toLocaleString('id-ID')}
            </span>
          </div>

          <div className="bg-slate-950/70 [body.light-theme_&]:bg-slate-50 p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200">
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 block">
              Rata-rata Pelunasan vs TOP
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <b className={`text-sm font-mono font-black ${payPerf.isLate ? 'text-rose-400 [body.light-theme_&]:text-rose-700' : 'text-emerald-400 [body.light-theme_&]:text-emerald-700'}`}>
                {payPerf.avgPaymentDays} Hari
              </b>
              <span className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 font-mono">
                / TOP {payPerf.topDays} Hari
              </span>
            </div>
            <span className={`text-[10px] font-semibold block mt-0.5 ${payPerf.isLate ? 'text-amber-300 [body.light-theme_&]:text-amber-800' : 'text-emerald-300 [body.light-theme_&]:text-emerald-800'}`}>
              {payPerf.statusLabel}
            </span>
          </div>

          <div className="bg-slate-950/70 [body.light-theme_&]:bg-slate-50 p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200">
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 block">
              Siklus Repeat Order
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <b className={`text-sm font-mono font-black ${repeatInfo.isMissingRepeat ? 'text-amber-400 [body.light-theme_&]:text-amber-700' : 'text-white [body.light-theme_&]:text-slate-900'}`}>
                {repeatInfo.daysSinceLastOrder} Hari Lalu
              </b>
              <span className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 font-mono">
                (Siklus {repeatInfo.repeatCycleDays}h)
              </span>
            </div>
            <span className="text-[10px] text-slate-300 [body.light-theme_&]:text-slate-700 block mt-0.5">
              Order Terakhir: {outlet.lastOrderDate}
            </span>
          </div>
        </div>

        {/* BAR KETEPATAN BAYAR VS TOP */}
        <div className="bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <h4 className="font-bold text-emerald-400 [body.light-theme_&]:text-emerald-800 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" />
              <span>Performa Rata-rata Hari Pelunasan vs TOP ({payPerf.topDays} Hari)</span>
            </h4>
            <span className={`text-[11px] font-mono font-bold ${payPerf.isLate ? 'text-rose-400 [body.light-theme_&]:text-rose-700' : 'text-emerald-400 [body.light-theme_&]:text-emerald-700'}`}>
              {payPerf.avgPaymentDays} / {payPerf.topDays} Hari ({payRatioPct}%)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 [body.light-theme_&]:bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                payPerf.isLate
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                  : 'bg-gradient-to-r from-emerald-500 to-cyan-400'
              }`}
              style={{ width: `${payRatioPct}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
            {payPerf.isLate
              ? `⚠️ Rata-rata pelunasan nota ${payPerf.avgPaymentDays} hari (melewati batas TOP ${payPerf.topDays} hari, overdue terlama ${outlet.oldestOverdueDays} hari).`
              : `✓ Disiplin pembayaran baik: rata-rata lunas dalam ${payPerf.avgPaymentDays} hari dari plafon TOP ${payPerf.topDays} hari.`}
          </p>
        </div>

        {/* DAFTAR PEMBELIAN SKU SEBELUMNYA */}
        <div className="bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-cyan-400 [body.light-theme_&]:text-cyan-800 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Daftar Pembelian SKU Sebelumnya ({skuPurchases.length} SKU)</span>
            </h4>
            <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
              Siap untuk One-Click Reorder
            </span>
          </div>

          {skuPurchases.length === 0 ? (
            <p className="text-slate-300 [body.light-theme_&]:text-slate-700 bg-slate-900 [body.light-theme_&]:bg-white p-2.5 rounded-lg border border-slate-800 [body.light-theme_&]:border-slate-200 font-mono text-[11px]">
              {outlet.purchaseHistorySummary || 'Belum ada catatan pembelian SKU tercatat.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {skuPurchases.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 [body.light-theme_&]:bg-slate-100 text-cyan-300 [body.light-theme_&]:text-cyan-800">
                        {item.sku}
                      </span>
                      <span className="font-bold text-white [body.light-theme_&]:text-slate-900 truncate">
                        {item.productName}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3" />
                      Order terakhir: {item.lastDate}
                    </span>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <div className="font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
                      {item.qty} {item.unit}
                    </div>
                    <div className="text-[10px] text-amber-300 [body.light-theme_&]:text-amber-800">
                      @ Rp {item.lastPrice.toLocaleString('id-ID')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIWAYAT RETUR & SIRKULASI WADAH */}
        <div className="bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2">
          <h4 className="text-xs font-bold text-amber-400 [body.light-theme_&]:text-amber-800 flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Riwayat Retur &amp; Sirkulasi Wadah ({returnItems.length} Catatan)</span>
          </h4>

          {returnItems.length === 0 ? (
            <div className="flex items-center gap-2 text-slate-300 [body.light-theme_&]:text-slate-700 bg-slate-900 [body.light-theme_&]:bg-white p-2.5 rounded-lg border border-slate-800 [body.light-theme_&]:border-slate-200 text-[11px]">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 [body.light-theme_&]:text-emerald-700 shrink-0" />
              <span>{outlet.returnHistorySummary || 'Tidak ada catatan retur barang atau selisih wadah.'}</span>
            </div>
          ) : (
            <div className="space-y-1.5">
              {returnItems.map((ret) => (
                <div
                  key={ret.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200 text-[11px]"
                >
                  <div>
                    <div className="font-bold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                      <Package className="w-3 h-3 text-amber-400 [body.light-theme_&]:text-amber-700" />
                      <span>{ret.itemSummary} ({ret.qty} Unit)</span>
                    </div>
                    <p className="text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                      {ret.date} • Alasan: {ret.reason}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/20 [body.light-theme_&]:bg-emerald-100 text-emerald-300 [body.light-theme_&]:text-emerald-900 border border-emerald-500/40 shrink-0">
                    {ret.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 [body.light-theme_&]:bg-slate-200 hover:bg-slate-700 [body.light-theme_&]:hover:bg-slate-300 text-slate-300 [body.light-theme_&]:text-slate-800 text-xs font-bold transition cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => onOneClickReorder(outlet)}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>One-Click Reorder Sekarang</span>
          </button>
        </div>
      </div>
    </div>
  );
};

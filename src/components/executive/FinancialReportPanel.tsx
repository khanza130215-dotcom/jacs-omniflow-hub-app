import React, { useState } from 'react';
import {
  FileText,
  Printer,
  Download,
  Copy,
  Check,
  X,
  TrendingUp,
  DollarSign,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Scale,
  CheckCircle2,
} from 'lucide-react';
import { getDepoProfile } from '../../utils/depoProfile';
import { ReceivableItem } from '../../types';

export interface FinancialReportData {
  // 1. Laba Rugi (Income Statement)
  revenuePrimary: number;
  revenueSecondary: number;
  revenueAdjustment?: number;
  totalRevenue: number;
  hppPrimary: number;
  hppSecondary: number;
  totalHpp: number;
  grossProfit: number;
  grossMarginPct: number;
  // Beban Operasional (OPEX)
  salesCommissionCost: number;
  fleetTaxMaintenanceCost?: number;
  fleetFuelDistributionCost?: number;
  pettyCashBreakdown: {
    fuelCost: number;
    driverMealCost: number;
    suppliesCost: number;
    repairCost: number;
    maintenanceCost: number;
    othersCost: number;
    totalPettyCash: number;
  };
  overheadCost: number;
  journalExpenseAdj?: number;
  totalOpex: number;
  netProfit: number;
  netMarginPct: number;

  // 2. Arus Kas (Cashflow Statement)
  cashInflowCash: number;
  cashInflowTransfer: number;
  cashInflowQris: number;
  cashInflowReceivables: number;
  totalCashInflow: number;
  cashOutflowPettyCash: number;
  cashOutflowCommission: number;
  cashOutflowPoProcurement: number;
  cashOutflowOther?: number;
  totalCashOutflow: number;
  netCashflow: number;

  // 3. Neraca Ringkas (Balance Sheet)
  balanceSheet: {
    cashAndBank: number;
    receivables: number;
    inventory: number;
    totalAssets: number;
    payables: number;
    otherLiabilities: number;
    totalLiabilities: number;
    paidInCapital: number;
    retainedEarnings: number;
    currentNetProfit: number;
    totalEquity: number;
    isBalanced: boolean;
  };

  // 4. Ringkasan Aging Piutang (AR)
  currentReceivables: number; // <= 14 hari
  overdueReceivables: number; // > 14 hari
  totalReceivables: number;
  collectibilityRatioPct: number;
  receivablesList: ReceivableItem[];
}

interface FinancialReportPanelProps {
  reportData: FinancialReportData;
  periodLabel?: string;
  onExportCsv?: () => void;
  onPrintPdf?: () => void;
}

const fmtRp = (value: number): string => {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${safe < 0 ? '-Rp ' : 'Rp '}${Math.abs(safe).toLocaleString('id-ID')}`;
};

const fmtParen = (value: number): string => {
  const safe = Number.isFinite(value) ? Math.round(Math.abs(value)) : 0;
  return `(Rp ${safe.toLocaleString('id-ID')})`;
};

export const FinancialReportPanel: React.FC<FinancialReportPanelProps> = ({
  reportData,
  periodLabel = 'Semua Periode',
  onExportCsv,
  onPrintPdf,
}) => {
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const depoProfile = getDepoProfile();

  const bs = reportData.balanceSheet;

  const handlePrint = () => {
    window.print();
  };

  const handleCopySummary = () => {
    const text = `*LAPORAN KEUANGAN B2B - ${depoProfile.name}*
Periode: ${periodLabel}
Tanggal Cetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}
==================================
1. LAPORAN LABA RUGI (INCOME STATEMENT)
- Total Pendapatan Penjualan: ${fmtRp(reportData.totalRevenue)}
  * Pendapatan Produk Utama: ${fmtRp(reportData.revenuePrimary)}
  * Pendapatan Kemasan / Penyesuaian: ${fmtRp(reportData.revenueSecondary + (reportData.revenueAdjustment ?? 0))}
- (-) Harga Pokok Penjualan (HPP): ${fmtParen(reportData.totalHpp)}
- (=) LABA KOTOR: ${fmtRp(reportData.grossProfit)} (${reportData.grossMarginPct.toFixed(1)}%)
- (-) Beban Operasional (OPEX): ${fmtParen(reportData.totalOpex)}
  * Komisi & Gaji Penjualan: ${fmtRp(reportData.salesCommissionCost)}
  * Beban Pajak & Perawatan Armada: ${fmtRp(reportData.fleetTaxMaintenanceCost ?? 0)}
  * Beban BBM & Distribusi: ${fmtRp(reportData.fleetFuelDistributionCost ?? 0)}
  * Kas Kecil Operasional: ${fmtRp(reportData.pettyCashBreakdown.totalPettyCash)}
  * Utilitas & Overhead Gudang: ${fmtRp(reportData.overheadCost)}
- (=) LABA BERSIH: ${fmtRp(reportData.netProfit)} (${reportData.netMarginPct.toFixed(1)}%)

2. NERACA RINGKAS (BALANCE SHEET)
- Total Aset: ${fmtRp(bs.totalAssets)}
  * Kas & Bank: ${fmtRp(bs.cashAndBank)}
  * Piutang Usaha (AR): ${fmtRp(bs.receivables)}
  * Persediaan Barang Dagang: ${fmtRp(bs.inventory)}
- Total Kewajiban: ${fmtRp(bs.totalLiabilities)}
- Total Ekuitas: ${fmtRp(bs.totalEquity)}

3. LAPORAN ARUS KAS (CASHFLOW)
- Total Kas Masuk: ${fmtRp(reportData.totalCashInflow)}
- Total Kas Keluar: ${fmtParen(reportData.totalCashOutflow)}
- Arus Kas Bersih: ${fmtRp(reportData.netCashflow)}

4. RINGKASAN PIUTANG USAHA (AR)
- Piutang Berjalan (<=14 Hari): ${fmtRp(reportData.currentReceivables)}
- Piutang Jatuh Tempo (>14 Hari): ${fmtRp(reportData.overdueReceivables)}
- Total Tagihan Aktif: ${fmtRp(reportData.totalReceivables)}
- Kolektibilitas: ${reportData.collectibilityRatioPct.toFixed(1)}%
==================================
Finance & Akuntansi • OmniFlow Hub B2B`;

    navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2500);
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Cetak Button */}
      <div className="glass-panel p-3.5 sm:p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex flex-wrap items-center gap-2">
              <span>Laporan Keuangan Distribusi B2B</span>
              <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 font-bold border border-emerald-500/30">
                {periodLabel.toUpperCase()}
              </span>
            </h3>
            <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
              Laba Rugi, Neraca Ringkas (Aset = Kewajiban + Ekuitas), dan Arus Kas generik lintas kategori
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
          >
            {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedText ? 'Tersalin!' : 'Salin Ringkasan'}</span>
          </button>

          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold force-text-white text-xs transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => (onPrintPdf ? onPrintPdf() : setIsPrintModalOpen(true))}
            className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white font-bold force-text-white text-xs shadow-[0_0_15px_rgba(244,63,94,0.35)] transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak PDF</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Laba Rugi | Neraca Ringkas + Arus Kas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. LAPORAN LABA RUGI */}
        <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3 shadow-sm">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
            <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>1. Laporan Laba Rugi (Income Statement)</span>
            </span>
            <span className="text-[10px] font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 font-bold">
              {periodLabel}
            </span>
          </div>

          <div className="space-y-2 text-xs font-mono">
            {/* I. Pendapatan */}
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800">
                I. PENDAPATAN USAHA B2B
              </div>
              <div className="pl-3 space-y-0.5 text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                <div className="flex justify-between gap-2">
                  <span>• Penjualan Produk Utama:</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(reportData.revenuePrimary)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>• Penjualan Kemasan / Satuan / Lainnya:</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(reportData.revenueSecondary)}</span>
                </div>
                {(reportData.revenueAdjustment ?? 0) !== 0 && (
                  <div className="flex justify-between gap-2">
                    <span>• Penyesuaian Jurnal Pendapatan / Retur:</span>
                    <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(reportData.revenueAdjustment ?? 0)}</span>
                  </div>
                )}
              </div>
              <div className="flex justify-between font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 text-xs pt-1 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <span>Total Pendapatan Penjualan:</span>
                <span>{fmtRp(reportData.totalRevenue)}</span>
              </div>
            </div>

            {/* II. HPP */}
            <div className="space-y-1 pt-2 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200">
              <div className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800">
                II. HARGA POKOK PENJUALAN (HPP)
              </div>
              <div className="pl-3 space-y-0.5 text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                <div className="flex justify-between gap-2">
                  <span>• HPP Barang Dagang Utama:</span>
                  <span className="text-rose-400 [body.light-theme_&]:text-rose-700">{fmtParen(reportData.hppPrimary)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>• HPP Kemasan / Selisih Persediaan:</span>
                  <span className="text-rose-400 [body.light-theme_&]:text-rose-700">{fmtParen(reportData.hppSecondary)}</span>
                </div>
              </div>
              <div className="flex justify-between font-black text-rose-400 [body.light-theme_&]:text-rose-700 text-xs pt-1 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <span>(-) Total Beban Pokok (HPP):</span>
                <span>{fmtParen(reportData.totalHpp)}</span>
              </div>
            </div>

            {/* Laba Kotor */}
            <div className="p-2.5 rounded-lg bg-slate-950/80 border border-emerald-500/40 flex justify-between font-black text-xs text-emerald-400 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800">
              <span>(=) LABA KOTOR:</span>
              <span>
                {fmtRp(reportData.grossProfit)} ({reportData.grossMarginPct.toFixed(1)}%)
              </span>
            </div>

            {/* III. OPEX */}
            <div className="space-y-1 pt-2 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200">
              <div className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800">
                III. BEBAN OPERASIONAL (OPEX)
              </div>
              <div className="pl-3 space-y-0.5 text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                <div className="flex justify-between gap-2">
                  <span>• Beban Gaji &amp; Komisi Penjualan:</span>
                  <span>{fmtParen(reportData.salesCommissionCost)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>• Beban Pajak &amp; Perawatan Armada (6106):</span>
                  <span className="text-indigo-300 [body.light-theme_&]:text-indigo-700">
                    {fmtParen(reportData.fleetTaxMaintenanceCost ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>• Beban BBM &amp; Distribusi (6102):</span>
                  <span className="text-cyan-300 [body.light-theme_&]:text-cyan-700">
                    {fmtParen(reportData.fleetFuelDistributionCost ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-slate-300 [body.light-theme_&]:text-slate-800 gap-2">
                  <span>• Kas Kecil Operasional Gudang:</span>
                  <span className="text-amber-400 [body.light-theme_&]:text-amber-700">
                    {fmtParen(reportData.pettyCashBreakdown.totalPettyCash)}
                  </span>
                </div>
                <div className="pl-2 space-y-0.5 text-[10px] text-slate-500">
                  <div className="flex justify-between">
                    <span>- BBM &amp; Distribusi Armada:</span>
                    <span>{fmtRp(reportData.pettyCashBreakdown.fuelCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Uang Makan / Jalan Kurir:</span>
                    <span>{fmtRp(reportData.pettyCashBreakdown.driverMealCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Perlengkapan &amp; Pengemasan:</span>
                    <span>{fmtRp(reportData.pettyCashBreakdown.suppliesCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Servis Ringan Armada:</span>
                    <span>{fmtRp(reportData.pettyCashBreakdown.repairCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Pemeliharaan Gudang / Aset:</span>
                    <span>{fmtRp(reportData.pettyCashBreakdown.maintenanceCost)}</span>
                  </div>
                </div>
                <div className="flex justify-between gap-2">
                  <span>• Utilitas, Administrasi &amp; Overhead:</span>
                  <span>{fmtParen(reportData.overheadCost)}</span>
                </div>
                {(reportData.journalExpenseAdj ?? 0) !== 0 && (
                  <div className="flex justify-between gap-2">
                    <span>• Penyesuaian Jurnal Beban:</span>
                    <span>{fmtParen(reportData.journalExpenseAdj ?? 0)}</span>
                  </div>
                )}
              </div>
              <div className="flex justify-between font-black text-amber-400 [body.light-theme_&]:text-amber-700 text-xs pt-1 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <span>(-) Total Beban Operasional:</span>
                <span>{fmtParen(reportData.totalOpex)}</span>
              </div>
            </div>

            {/* Laba Bersih */}
            <div className="p-3 rounded-xl bg-gradient-to-r from-emerald-950/80 to-teal-950/80 border-2 border-emerald-500 flex justify-between items-center font-black text-sm text-emerald-400 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:from-emerald-50 [body.light-theme_&]:to-teal-50 [body.light-theme_&]:text-emerald-800">
              <span className="font-sans">(=) LABA BERSIH OPERASIONAL:</span>
              <span className="text-base sm:text-lg">{fmtRp(reportData.netProfit)}</span>
            </div>
          </div>
        </div>

        {/* Right column: Neraca Ringkas + Arus Kas */}
        <div className="space-y-4">
          {/* 2. NERACA RINGKAS (BALANCE SHEET) */}
          <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3 shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-indigo-400" />
                <span>2. Neraca Ringkas (Balance Sheet)</span>
              </span>
              <span
                className={`text-[10px] font-mono font-bold inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                  bs.isBalanced
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800'
                    : 'bg-amber-500/15 text-amber-400 border-amber-500/40 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                {bs.isBalanced ? 'SEIMBANG' : 'PROYEKSI'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
              {/* ASET */}
              <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                <div className="text-[10.5px] font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 uppercase">
                  Aset (Aktiva)
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Kas &amp; Bank:</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(bs.cashAndBank)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Piutang Usaha (AR):</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(bs.receivables)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Persediaan Barang:</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(bs.inventory)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-800 [body.light-theme_&]:border-slate-300 font-black text-cyan-400 [body.light-theme_&]:text-cyan-700">
                  <span>TOTAL ASET</span>
                  <span>{fmtRp(bs.totalAssets)}</span>
                </div>
              </div>

              {/* KEWAJIBAN & EKUITAS */}
              <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                <div className="text-[10.5px] font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 uppercase">
                  Kewajiban &amp; Ekuitas
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Hutang Usaha (AP):</span>
                  <span className="text-amber-400 [body.light-theme_&]:text-amber-700">{fmtRp(bs.payables)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Kewajiban Lain / PPN:</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(bs.otherLiabilities)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Modal &amp; Laba Ditahan:</span>
                  <span className="text-white [body.light-theme_&]:text-slate-900">{fmtRp(bs.paidInCapital + bs.retainedEarnings)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <span>Laba Berjalan:</span>
                  <span className="text-emerald-400 [body.light-theme_&]:text-emerald-700">{fmtRp(bs.currentNetProfit)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-800 [body.light-theme_&]:border-slate-300 font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
                  <span>TOTAL PASIVA</span>
                  <span>{fmtRp(bs.totalLiabilities + bs.totalEquity)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 3. LAPORAN ARUS KAS (CASHFLOW) */}
          <div className="glass-panel p-4 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-3 shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-cyan-400" />
                <span>3. Laporan Arus Kas Ringkas (Cashflow)</span>
              </span>
              <span className="text-[10px] font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 font-bold">
                Likuiditas Riil
              </span>
            </div>

            <div className="space-y-2 text-xs font-mono">
              <div className="space-y-1">
                <div className="flex justify-between font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700 text-[11px]">
                  <span className="flex items-center gap-1">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    <span>ARUS KAS MASUK (INFLOW)</span>
                  </span>
                  <span>{fmtRp(reportData.totalCashInflow)}</span>
                </div>
                <div className="pl-3 space-y-0.5 text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <div className="flex justify-between">
                    <span>• Penerimaan Tunai:</span>
                    <span className="text-slate-200 [body.light-theme_&]:text-slate-800">{fmtRp(reportData.cashInflowCash)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>• Penerimaan Transfer Bank:</span>
                    <span className="text-slate-200 [body.light-theme_&]:text-slate-800">{fmtRp(reportData.cashInflowTransfer)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>• Penerimaan QRIS / Settlement:</span>
                    <span className="text-slate-200 [body.light-theme_&]:text-slate-800">{fmtRp(reportData.cashInflowQris)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>• Pelunasan Piutang (AR):</span>
                    <span className="text-emerald-400 [body.light-theme_&]:text-emerald-700">{fmtRp(reportData.cashInflowReceivables)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200">
                <div className="flex justify-between font-bold text-rose-400 [body.light-theme_&]:text-rose-700 text-[11px]">
                  <span className="flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>ARUS KAS KELUAR (OUTFLOW)</span>
                  </span>
                  <span>{fmtParen(reportData.totalCashOutflow)}</span>
                </div>
                <div className="pl-3 space-y-0.5 text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  <div className="flex justify-between">
                    <span>• Realisasi Kas Kecil:</span>
                    <span>{fmtParen(reportData.cashOutflowPettyCash)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>• Pembayaran Komisi / Gaji:</span>
                    <span>{fmtParen(reportData.cashOutflowCommission)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>• Pembelian PO / Supplier:</span>
                    <span>{fmtParen(reportData.cashOutflowPoProcurement)}</span>
                  </div>
                  {(reportData.cashOutflowOther ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span>• Mutasi Kas Keluar Lainnya:</span>
                      <span>{fmtParen(reportData.cashOutflowOther ?? 0)}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-950/80 border border-cyan-500/40 flex justify-between font-black text-xs text-cyan-400 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800">
                <span>POSISI KAS BERSIH:</span>
                <span>{fmtRp(reportData.netCashflow)}</span>
              </div>
            </div>
          </div>

          {/* 4. Ringkasan Aging Piutang */}
          <div className="glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
              <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>4. Ringkasan Kolektibilitas Piutang (AR)</span>
              </span>
              <span className="text-[10px] font-mono text-amber-400 [body.light-theme_&]:text-amber-700 font-bold">
                Kolektibilitas: {reportData.collectibilityRatioPct.toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                <span className="text-[10px] text-slate-400 block font-sans">Berjalan (&le;14 Hari):</span>
                <strong className="text-white [body.light-theme_&]:text-slate-900 text-sm block mt-0.5">
                  {fmtRp(reportData.currentReceivables)}
                </strong>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-950/60 border border-rose-900/60 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200">
                <span className="text-[10px] text-rose-400 [body.light-theme_&]:text-rose-700 block font-sans">Jatuh Tempo (&gt;14 Hari):</span>
                <strong className="text-rose-400 [body.light-theme_&]:text-rose-700 text-sm block mt-0.5">
                  {fmtRp(reportData.overdueReceivables)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL CETAK LAPORAN RESMI */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-3xl bg-white text-slate-900 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5 my-auto print:m-0 print:p-4 print:shadow-none">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 print:hidden">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded bg-rose-100 text-rose-700 text-xs font-black">
                  PRATINJAU DOKUMEN RESMI
                </span>
                <span className="text-xs text-slate-500">Standar Akuntansi Distribusi B2B</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white force-text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Sekarang</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(false)}
                  className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
              <h2 className="text-xl font-black uppercase tracking-wider text-slate-900">
                {depoProfile.name}
              </h2>
              <p className="text-xs text-slate-600 max-w-xl mx-auto">{depoProfile.address}</p>
              <div className="flex flex-wrap items-center justify-center gap-3 text-[10.5px] font-mono text-slate-500 pt-1">
                <span>NIB: {depoProfile.nib}</span>
                <span>•</span>
                <span>NPWP: {depoProfile.npwp}</span>
                <span>•</span>
                <span>Hotline: {depoProfile.phone}</span>
              </div>
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">
                LAPORAN LABA RUGI, NERACA RINGKAS &amp; ARUS KAS
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                Periode: {periodLabel} • Dicetak: {new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}
              </p>
            </div>

            <div className="space-y-1.5 text-xs font-mono">
              <div className="bg-slate-100 p-2 font-black text-slate-800 uppercase">
                I. LABA RUGI (INCOME STATEMENT)
              </div>
              <table className="w-full text-left border-collapse">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="py-1.5 font-bold">Total Pendapatan Penjualan B2B</td>
                    <td className="py-1.5 text-right font-black text-cyan-800">{fmtRp(reportData.totalRevenue)}</td>
                  </tr>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <td className="py-1.5 pl-4">(-) Harga Pokok Penjualan (HPP)</td>
                    <td className="py-1.5 text-right text-rose-700">{fmtParen(reportData.totalHpp)}</td>
                  </tr>
                  <tr className="border-b-2 border-slate-400 bg-emerald-50/60 font-black">
                    <td className="py-2 pl-2">(=) LABA KOTOR</td>
                    <td className="py-2 text-right text-emerald-800">
                      {fmtRp(reportData.grossProfit)} ({reportData.grossMarginPct.toFixed(1)}%)
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <td className="py-1.5 pl-4">(-) Total Beban Operasional (OPEX)</td>
                    <td className="py-1.5 text-right text-amber-700">{fmtParen(reportData.totalOpex)}</td>
                  </tr>
                  <tr className="border-b-2 border-slate-900 bg-emerald-100 font-black text-sm">
                    <td className="py-2 pl-2">(=) LABA BERSIH OPERASIONAL</td>
                    <td className="py-2 text-right text-emerald-900">
                      {fmtRp(reportData.netProfit)} ({reportData.netMarginPct.toFixed(1)}%)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs font-mono">
              <div className="border border-slate-300 rounded-lg p-3 space-y-1">
                <span className="font-bold block text-slate-800 text-[11px]">II. NERACA RINGKAS</span>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span>Total Aset:</span>
                  <span className="font-bold text-cyan-800">{fmtRp(bs.totalAssets)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Kewajiban:</span>
                  <span className="font-bold text-amber-700">{fmtRp(bs.totalLiabilities)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-300 font-black">
                  <span>Total Ekuitas:</span>
                  <span className="text-emerald-800">{fmtRp(bs.totalEquity)}</span>
                </div>
              </div>

              <div className="border border-slate-300 rounded-lg p-3 space-y-1">
                <span className="font-bold block text-slate-800 text-[11px]">III. ARUS KAS RINGKAS</span>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span>Kas Masuk:</span>
                  <span className="font-bold text-emerald-700">{fmtRp(reportData.totalCashInflow)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kas Keluar:</span>
                  <span className="font-bold text-rose-700">{fmtParen(reportData.totalCashOutflow)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-300 font-black">
                  <span>Kas Bersih:</span>
                  <span>{fmtRp(reportData.netCashflow)}</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-6 pt-6 text-center text-xs">
              <div>
                <span className="text-slate-500 block mb-12">Disiapkan Oleh,</span>
                <strong className="block font-black text-slate-900 underline">Finance &amp; Akuntansi</strong>
                <span className="text-[10px] text-slate-500">Bagian Keuangan</span>
              </div>
              <div>
                <span className="text-slate-500 block mb-12">Diverifikasi Oleh,</span>
                <strong className="block font-black text-slate-900 underline">Manajer Keuangan</strong>
                <span className="text-[10px] text-slate-500">Kontroler &amp; Audit</span>
              </div>
              <div>
                <span className="text-slate-500 block mb-12">Mengetahui,</span>
                <strong className="block font-black text-slate-900 underline">Direktur Operasional</strong>
                <span className="text-[10px] text-slate-500">Pimpinan / Pemilik</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

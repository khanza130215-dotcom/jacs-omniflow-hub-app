import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  Layers,
  TrendingUp,
  Download,
  ShieldCheck,
  Filter,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  DIST_AR_SETTLEMENT_UPDATED_EVENT,
  getCachedArCollectionsSync,
  getCachedGiroRegisterSync,
  getCachedQrisTransactionsSync,
  loadAllArSettlementStores,
} from '../../services/arSettlementStore';
import {
  DIST_OUTLETS_UPDATED_EVENT,
  loadDistOutletsFromStore,
  DistOutletProfile,
  INITIAL_DIST_OUTLETS,
} from '../../services/distOutletStore';
import {
  DIST_FLEET_MANIFESTS_UPDATED_EVENT,
  getCachedFleetManifestsSync,
  loadFleetManifests,
} from '../../services/fleetManifestStore';
import {
  DIST_CREDIT_NOTES_UPDATED_EVENT,
  getCachedDistCreditNotesSync,
  loadDistCreditNotes,
} from '../../services/salesReturnCreditNoteStore';
import {
  DIST_CLAIMS_UPDATED_EVENT,
  getCachedClaimsSync,
  loadPrincipalClaimsFromStore,
} from '../../services/tradePromoStore';
import {
  computeMultiDimensionalProfit,
  generateDoubleEntryLedger,
  JournalEventCategory,
  persistDoubleEntrySnapshot,
  ProfitDimension,
} from '../../services/doubleEntryJournalStore';

interface DoubleEntryProfitPanelProps {
  onNotify?: (msg: string) => void;
}

const DIMENSION_LABELS: Record<ProfitDimension, string> = {
  SKU: 'Per SKU',
  BRAND: 'Per Brand / Prinsipal',
  OUTLET: 'Per Outlet B2B',
  SALESMAN: 'Per Salesman',
  RUTE: 'Per Rute Sales',
};

const CATEGORY_BADGE_COLORS: Record<JournalEventCategory, string> = {
  TEMPO_INVOICE: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  AR_SETTLEMENT: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  QRIS_MDR: 'bg-purple-500/15 text-purple-300 border-purple-500/40',
  CREDIT_NOTE: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  PRINCIPAL_CLAIM: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40',
  FLEET_COST: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
};

export const DoubleEntryProfitPanel: React.FC<DoubleEntryProfitPanelProps> = ({
  onNotify,
}) => {
  const { state } = useOmniFlow();
  const [subView, setSubView] = useState<'JOURNAL' | 'TRIAL_BALANCE' | 'PROFIT'>('JOURNAL');
  const [categoryFilter, setCategoryFilter] = useState<JournalEventCategory | 'ALL'>('ALL');
  const [activeDimension, setActiveDimension] = useState<ProfitDimension>('SKU');

  const [collections, setCollections] = useState(() => getCachedArCollectionsSync());
  const [giros, setGiros] = useState(() => getCachedGiroRegisterSync());
  const [qrisList, setQrisList] = useState(() => getCachedQrisTransactionsSync());
  const [creditNotes, setCreditNotes] = useState(() => getCachedDistCreditNotesSync());
  const [claims, setClaims] = useState(() => getCachedClaimsSync());
  const [manifests, setManifests] = useState(() => getCachedFleetManifestsSync());
  const [outlets, setOutlets] = useState<DistOutletProfile[]>(INITIAL_DIST_OUTLETS);

  useEffect(() => {
    const syncAll = async () => {
      try {
        const [arRes, cnRes, clmRes, fltRes, outRes] = await Promise.all([
          loadAllArSettlementStores(),
          loadDistCreditNotes(),
          loadPrincipalClaimsFromStore(),
          loadFleetManifests(),
          loadDistOutletsFromStore(),
        ]);
        setCollections(arRes.collections);
        setGiros(arRes.giros);
        setQrisList(arRes.qrisList);
        setCreditNotes(cnRes);
        setClaims(clmRes);
        setManifests(fltRes);
        if (outRes.length > 0) setOutlets(outRes);
      } catch {
        // fallback caches already loaded
      }
    };
    void syncAll();

    const onAr = () => {
      setCollections(getCachedArCollectionsSync());
      setGiros(getCachedGiroRegisterSync());
      setQrisList(getCachedQrisTransactionsSync());
    };
    const onCn = () => setCreditNotes(getCachedDistCreditNotesSync());
    const onClaims = () => setClaims(getCachedClaimsSync());
    const onFleet = () => setManifests(getCachedFleetManifestsSync());
    const onOutlets = () => {
      void loadDistOutletsFromStore().then((list) => {
        if (list.length > 0) setOutlets(list);
      });
    };

    window.addEventListener(DIST_AR_SETTLEMENT_UPDATED_EVENT, onAr);
    window.addEventListener(DIST_CREDIT_NOTES_UPDATED_EVENT, onCn);
    window.addEventListener(DIST_CLAIMS_UPDATED_EVENT, onClaims);
    window.addEventListener(DIST_FLEET_MANIFESTS_UPDATED_EVENT, onFleet);
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutlets);
    return () => {
      window.removeEventListener(DIST_AR_SETTLEMENT_UPDATED_EVENT, onAr);
      window.removeEventListener(DIST_CREDIT_NOTES_UPDATED_EVENT, onCn);
      window.removeEventListener(DIST_CLAIMS_UPDATED_EVENT, onClaims);
      window.removeEventListener(DIST_FLEET_MANIFESTS_UPDATED_EVENT, onFleet);
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutlets);
    };
  }, []);

  const ledger = useMemo(
    () =>
      generateDoubleEntryLedger({
        invoices: state.invoices,
        orders: state.deliveryNotes,
        receivables: state.piutang,
        collections,
        giros,
        qrisList,
        creditNotes,
        principalClaims: claims,
        fleetManifests: manifests,
        products: state.products,
      }),
    [
      state.invoices,
      state.deliveryNotes,
      state.piutang,
      collections,
      giros,
      qrisList,
      creditNotes,
      claims,
      manifests,
      state.products,
    ]
  );

  const profitReport = useMemo(
    () =>
      computeMultiDimensionalProfit({
        invoices: state.invoices,
        orders: state.deliveryNotes,
        products: state.products,
        outlets,
        customers: state.customers,
        employees: state.employees,
        creditNotes,
        qrisList,
        principalClaims: claims,
        fleetManifests: manifests,
      }),
    [
      state.invoices,
      state.deliveryNotes,
      state.products,
      outlets,
      state.customers,
      state.employees,
      creditNotes,
      qrisList,
      claims,
      manifests,
    ]
  );

  const filteredVouchers = useMemo(() => {
    if (categoryFilter === 'ALL') return ledger.vouchers;
    return ledger.vouchers.filter((v) => v.category === categoryFilter);
  }, [ledger.vouchers, categoryFilter]);

  const activeProfitRows = profitReport.byDimension[activeDimension] || [];

  const handleVerifyAndLogAudit = async () => {
    await persistDoubleEntrySnapshot(ledger, 'Executive Manager');
    onNotify?.(
      ledger.isTrialBalanceValid
        ? `✓ Neraca Percobaan Terverifikasi: Debit === Kredit (Rp ${ledger.totalDebit.toLocaleString('id-ID')})`
        : '⚠️ Ditemukan selisih Debit vs Kredit pada jurnal.'
    );
  };

  const handleExportProfitXlsx = () => {
    const rows = activeProfitRows.map((r, idx) => ({
      No: idx + 1,
      Dimensi: DIMENSION_LABELS[activeDimension],
      Entitas: r.label,
      Detail: r.subLabel || '-',
      Qty_Unit: r.unitsSold,
      Transaksi: r.transactionCount,
      Omzet_Kotor: r.grossSales,
      Diskon_dan_CN: r.discountAndCn,
      Omzet_Bersih: r.netRevenue,
      HPP: r.hpp,
      Laba_Kotor: r.grossProfit,
      Margin_Kotor_Pct: r.grossMarginPct,
      Pemulihan_Klaim_Prinsipal: r.principalRecovery,
      Beban_Armada_MDR: r.allocatedOpex,
      Laba_Bersih: r.netProfit,
      Margin_Bersih_Pct: r.netMarginPct,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Profit_${activeDimension}`);
    XLSX.writeFile(wb, `OmniFlow_Profit_${activeDimension}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onNotify?.(`✓ Laporan Profit dimensi ${DIMENSION_LABELS[activeDimension]} diekspor ke Excel.`);
  };

  return (
    <div className="glass-panel p-4 rounded-xl border border-indigo-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-indigo-200 space-y-4 shadow-md">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                Jurnal Otomatis Double-Entry &amp; Profitabilitas Multi-Dimensi B2B
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black border flex items-center gap-1 ${
                  ledger.isTrialBalanceValid
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                }`}
              >
                {ledger.isTrialBalanceValid ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>DEBIT === KREDIT (BALANCE)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3" />
                    <span>UNBALANCED ({ledger.unbalancedCount})</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
              6 Aliran Jurnal Otomatis + Laba Kotor &amp; Laba Bersih per SKU, Brand, Outlet, Salesman, dan Rute
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('JOURNAL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              subView === 'JOURNAL'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700 hover:text-white [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
            }`}
          >
            Jurnal Voucher ({ledger.vouchers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('TRIAL_BALANCE')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              subView === 'TRIAL_BALANCE'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700 hover:text-white [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
            }`}
          >
            Neraca Saldo ({ledger.trialBalanceAccounts.length} Akun)
          </button>
          <button
            type="button"
            onClick={() => setSubView('PROFIT')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              subView === 'PROFIT'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700 hover:text-white [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
            }`}
          >
            Gross &amp; Net Profit (5 Dimensi)
          </button>
        </div>
      </div>

      {/* KPI Strip Balance Verification */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">Total Debit Jurnal</span>
          <span className="text-sm sm:text-base font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700">
            Rp {ledger.totalDebit.toLocaleString('id-ID')}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">Total Kredit Jurnal</span>
          <span className="text-sm sm:text-base font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700">
            Rp {ledger.totalCredit.toLocaleString('id-ID')}
          </span>
        </div>
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200">
          <span className="text-[10px] text-slate-400 font-bold uppercase block">Gross Profit Konsolidasi</span>
          <span className="text-sm sm:text-base font-black font-mono text-amber-300 [body.light-theme_&]:text-amber-700">
            Rp {profitReport.totals.grossProfit.toLocaleString('id-ID')} ({profitReport.totals.grossMarginPct}%)
          </span>
        </div>
        <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Net Profit B2B</span>
            <span className="text-sm sm:text-base font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700">
              Rp {profitReport.totals.netProfit.toLocaleString('id-ID')} ({profitReport.totals.netMarginPct}%)
            </span>
          </div>
          <button
            type="button"
            onClick={handleVerifyAndLogAudit}
            title="Verifikasi saldo Debit === Kredit dan simpan snapshot audit"
            className="p-2 rounded-lg bg-indigo-600/30 hover:bg-indigo-600 text-indigo-200 hover:text-white border border-indigo-500/40 cursor-pointer transition shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* VIEW 1: DOUBLE ENTRY JOURNAL VOUCHERS */}
      {subView === 'JOURNAL' && (
        <div className="space-y-3">
          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400 font-bold flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" /> Filter Aliran:
            </span>
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border ${
                categoryFilter === 'ALL'
                  ? 'bg-slate-100 text-slate-900 border-white'
                  : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
            >
              Semua ({ledger.vouchers.length})
            </button>
            {(
              [
                ['TEMPO_INVOICE', 'Faktur Tempo'],
                ['AR_SETTLEMENT', 'Pelunasan AR'],
                ['QRIS_MDR', 'MDR QRIS'],
                ['CREDIT_NOTE', 'Credit Note'],
                ['PRINCIPAL_CLAIM', 'Klaim Prinsipal'],
                ['FLEET_COST', 'Biaya Armada'],
              ] as Array<[JournalEventCategory, string]>
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border transition ${
                  categoryFilter === cat
                    ? 'bg-indigo-600 text-white border-indigo-400'
                    : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:border-slate-600 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
                }`}
              >
                {label} ({ledger.countsByCategory[cat]})
              </button>
            ))}
          </div>

          {/* Vouchers List */}
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {filteredVouchers.slice(0, 40).map((v) => (
              <div
                key={v.id}
                className="p-3 rounded-xl bg-slate-950/80 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-white [body.light-theme_&]:text-slate-900">
                      {v.voucherNumber}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${CATEGORY_BADGE_COLORS[v.category]}`}
                    >
                      {v.categoryLabel}
                    </span>
                    <span className="text-[10.5px] text-slate-400 font-mono">{v.date}</span>
                    <span className="text-[11px] font-bold text-cyan-300 [body.light-theme_&]:text-cyan-700">
                      {v.entityName}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-black ${
                      v.isBalanced
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {v.isBalanced
                      ? `✓ D=K Rp ${v.totalDebit.toLocaleString('id-ID')}`
                      : `✕ SELISIH D:${v.totalDebit} K:${v.totalCredit}`}
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  {v.description}
                </p>

                <div className="overflow-x-auto rounded-lg border border-slate-800/80 [body.light-theme_&]:border-slate-200">
                  <table className="w-full text-[11px] font-mono">
                    <thead className="bg-slate-900 [body.light-theme_&]:bg-slate-200 text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700">
                      <tr>
                        <th className="py-1.5 px-2.5 text-left">Kode Akun</th>
                        <th className="py-1.5 px-2.5 text-left font-sans">Nama Akun</th>
                        <th className="py-1.5 px-2.5 text-right">Debit (Rp)</th>
                        <th className="py-1.5 px-2.5 text-right">Kredit (Rp)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-200">
                      {v.lines.map((line, i) => (
                        <tr key={i}>
                          <td className="py-1.5 px-2.5 text-indigo-300 [body.light-theme_&]:text-indigo-700 font-bold">
                            {line.accountCode}
                          </td>
                          <td className="py-1.5 px-2.5 font-sans text-slate-200 [body.light-theme_&]:text-slate-800">
                            <span className={line.credit > 0 ? 'pl-4' : ''}>{line.accountName}</span>
                            {line.memo && (
                              <span className="text-[10px] text-slate-500 ml-2">({line.memo})</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-right text-cyan-300 [body.light-theme_&]:text-cyan-700 font-bold">
                            {line.debit > 0 ? line.debit.toLocaleString('id-ID') : '-'}
                          </td>
                          <td className="py-1.5 px-2.5 text-right text-emerald-300 [body.light-theme_&]:text-emerald-700 font-bold">
                            {line.credit > 0 ? line.credit.toLocaleString('id-ID') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 2: TRIAL BALANCE */}
      {subView === 'TRIAL_BALANCE' && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700">
              <tr>
                <th className="py-2.5 px-3">Kode</th>
                <th className="py-2.5 px-3">Nama Akun Buku Besar (COA)</th>
                <th className="py-2.5 px-3 text-right">Total Debit (Rp)</th>
                <th className="py-2.5 px-3 text-right">Total Kredit (Rp)</th>
                <th className="py-2.5 px-3 text-right">Saldo Bersih (Rp)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
              {ledger.trialBalanceAccounts.map((acc) => (
                <tr key={acc.accountCode} className="hover:bg-slate-900/40">
                  <td className="py-2 px-3 font-bold text-indigo-400">{acc.accountCode}</td>
                  <td className="py-2 px-3 font-sans font-bold text-white [body.light-theme_&]:text-slate-900">
                    {acc.accountName}
                  </td>
                  <td className="py-2 px-3 text-right text-cyan-400">
                    {acc.totalDebit.toLocaleString('id-ID')}
                  </td>
                  <td className="py-2 px-3 text-right text-emerald-400">
                    {acc.totalCredit.toLocaleString('id-ID')}
                  </td>
                  <td className="py-2 px-3 text-right font-black text-white [body.light-theme_&]:text-slate-900">
                    {acc.netBalance >= 0
                      ? `Dr ${acc.netBalance.toLocaleString('id-ID')}`
                      : `Cr ${Math.abs(acc.netBalance).toLocaleString('id-ID')}`}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-950 [body.light-theme_&]:bg-slate-100 border-t-2 border-indigo-500/40 font-mono text-xs font-black">
              <tr>
                <td colSpan={2} className="py-2.5 px-3 text-right uppercase text-slate-300 [body.light-theme_&]:text-slate-800">
                  TOTAL NERACA PERCOBAAN (TRIAL BALANCE):
                </td>
                <td className="py-2.5 px-3 text-right text-cyan-400">
                  Rp {ledger.totalDebit.toLocaleString('id-ID')}
                </td>
                <td className="py-2.5 px-3 text-right text-emerald-400">
                  Rp {ledger.totalCredit.toLocaleString('id-ID')}
                </td>
                <td className="py-2.5 px-3 text-right text-emerald-300">
                  {ledger.isTrialBalanceValid ? 'SELISIH Rp 0 ✓' : 'SELISIH!'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* VIEW 3: 5-DIMENSIONAL GROSS & NET PROFIT */}
      {subView === 'PROFIT' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-1">
                <Layers className="w-3.5 h-3.5 text-emerald-400" /> Dimensi:
              </span>
              {(['SKU', 'BRAND', 'OUTLET', 'SALESMAN', 'RUTE'] as ProfitDimension[]).map((dim) => (
                <button
                  key={dim}
                  type="button"
                  onClick={() => setActiveDimension(dim)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    activeDimension === dim
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-900 text-slate-300 border border-slate-700 hover:text-white [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
                  }`}
                >
                  {DIMENSION_LABELS[dim]}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportProfitXlsx}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor Excel (.xlsx)</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 max-h-[380px]">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">{DIMENSION_LABELS[activeDimension]}</th>
                  <th className="py-2.5 px-3 text-right">Omzet Bersih</th>
                  <th className="py-2.5 px-3 text-right">HPP</th>
                  <th className="py-2.5 px-3 text-right">Gross Profit</th>
                  <th className="py-2.5 px-3 text-right">Klaim Prinsipal (+)</th>
                  <th className="py-2.5 px-3 text-right">Armada &amp; MDR (-)</th>
                  <th className="py-2.5 px-3 text-right">Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                {activeProfitRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400 font-sans">
                      Belum ada transaksi untuk dimensi {DIMENSION_LABELS[activeDimension]}.
                    </td>
                  </tr>
                ) : (
                  activeProfitRows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-sans">
                        <strong className="text-white [body.light-theme_&]:text-slate-900 block">
                          {row.label}
                        </strong>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {row.subLabel ? `${row.subLabel} • ` : ''}
                          {row.unitsSold} unit • {row.transactionCount} trx
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-cyan-400 font-bold">
                        Rp {row.netRevenue.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-400">
                        Rp {row.hpp.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <strong className="text-amber-300 [body.light-theme_&]:text-amber-700 block">
                          Rp {row.grossProfit.toLocaleString('id-ID')}
                        </strong>
                        <span className="text-[10px] text-slate-400">{row.grossMarginPct}%</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-indigo-300 [body.light-theme_&]:text-indigo-700">
                        +Rp {row.principalRecovery.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-300">
                        -Rp {row.allocatedOpex.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <strong
                          className={`block font-black ${
                            row.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {row.netProfit >= 0 ? '+' : ''}Rp {row.netProfit.toLocaleString('id-ID')}
                        </strong>
                        <span className="text-[10px] text-slate-400 flex items-center justify-end gap-0.5">
                          <TrendingUp className="w-2.5 h-2.5" />
                          {row.netMarginPct}%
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
    </div>
  );
};

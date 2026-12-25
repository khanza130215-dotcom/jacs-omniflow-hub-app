import React, { useEffect, useMemo, useState } from 'react';
import {
  Radar,
  MapPin,
  AlertOctagon,
  PackageCheck,
  TrendingUp,
  Tags,
  RefreshCw,
  PlusCircle,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  computeDemandForecastRopSafetyStock,
  detectVisitGpsAnomalies,
  DIST_FIELD_VISITS_UPDATED_EVENT,
  DistFieldVisitRecord,
  ExpiryBundleSuggestion,
  generateFefoExpiryBundleSuggestions,
  getCachedFieldVisitsSync,
  loadDistFieldVisits,
  saveFieldVisitRecord,
} from '../../services/aiSentinelService';
import {
  DIST_BATCHES_UPDATED_EVENT,
  getCachedBatchesSync,
  loadInventoryBatches,
} from '../../services/batchFefoStore';
import {
  DIST_OUTLETS_UPDATED_EVENT,
  DistOutletProfile,
  INITIAL_DIST_OUTLETS,
  loadDistOutletsFromStore,
  logDistAuditToStore,
} from '../../services/distOutletStore';
import { saveDistPromoToStore } from '../../services/tradePromoStore';

interface AiCopilotSentinelPanelProps {
  onNotify?: (msg: string) => void;
  onNavigateTab?: (tab: string) => void;
}

export const AiCopilotSentinelPanel: React.FC<AiCopilotSentinelPanelProps> = ({
  onNotify,
  onNavigateTab,
}) => {
  const { state } = useOmniFlow();
  const [sentinelTab, setSentinelTab] = useState<'GPS' | 'BUNDLING' | 'FORECAST'>('GPS');
  const [leadTimeDays, setLeadTimeDays] = useState<number>(3);
  const [visits, setVisits] = useState<DistFieldVisitRecord[]>(() => getCachedFieldVisitsSync());
  const [batches, setBatches] = useState(() => getCachedBatchesSync());
  const [outlets, setOutlets] = useState<DistOutletProfile[]>(INITIAL_DIST_OUTLETS);
  const [flaggedVisitIds, setFlaggedVisitIds] = useState<Record<string, boolean>>({});
  const [publishedBundleIds, setPublishedBundleIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const syncAll = async () => {
      try {
        const [vList, bList, oList] = await Promise.all([
          loadDistFieldVisits(),
          loadInventoryBatches(),
          loadDistOutletsFromStore(),
        ]);
        setVisits(vList);
        setBatches(bList);
        if (oList.length > 0) setOutlets(oList);
      } catch {
        // fallback caches
      }
    };
    void syncAll();

    const onVisits = () => setVisits(getCachedFieldVisitsSync());
    const onBatches = () => setBatches(getCachedBatchesSync());
    const onOutlets = () => {
      void loadDistOutletsFromStore().then((list) => {
        if (list.length > 0) setOutlets(list);
      });
    };

    window.addEventListener(DIST_FIELD_VISITS_UPDATED_EVENT, onVisits);
    window.addEventListener(DIST_BATCHES_UPDATED_EVENT, onBatches);
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutlets);
    return () => {
      window.removeEventListener(DIST_FIELD_VISITS_UPDATED_EVENT, onVisits);
      window.removeEventListener(DIST_BATCHES_UPDATED_EVENT, onBatches);
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onOutlets);
    };
  }, []);

  const gpsAnomalies = useMemo(
    () => detectVisitGpsAnomalies(visits, outlets, state.storeMapLocations),
    [visits, outlets, state.storeMapLocations]
  );

  const expiryBundles = useMemo(
    () => generateFefoExpiryBundleSuggestions(state.products, batches, 90),
    [state.products, batches]
  );

  const ropForecasts = useMemo(
    () =>
      computeDemandForecastRopSafetyStock(
        state.products,
        state.deliveryNotes,
        state.invoices,
        leadTimeDays
      ),
    [state.products, state.deliveryNotes, state.invoices, leadTimeDays]
  );

  const restockAlertCount = ropForecasts.filter((f) => f.status !== 'SAFE').length;

  const handleFlagGpsAnomaly = async (visitId: string, salesmanName: string, detail: string) => {
    setFlaggedVisitIds((prev) => ({ ...prev, [visitId]: true }));
    await logDistAuditToStore(
      'AI Co-Pilot Sentinel (Manager)',
      'FLAG_MOCK_GPS_VISIT',
      `Anomali Kunjungan ${salesmanName} (${visitId}): ${detail}`,
      visitId
    );
    onNotify?.(`✓ Anomali kunjungan ${salesmanName} dicatat ke log audit.`);
  };

  const handleSimulateMockVisit = async () => {
    const newVisit: DistFieldVisitRecord = {
      id: `VST-${Date.now().toString().slice(-6)}`,
      salesmanName: 'Andi Kanvaser (Uji Sentinel)',
      outletId: 'OUT-001',
      outletName: 'Pangkalan Berkah Sejahtera',
      visitTimestamp: new Date().toISOString(),
      checkinLat: -5.2145,
      checkinLng: 119.4912,
      gpsAccuracyMeters: 0,
      isMockProviderFlag: true,
      notes: 'Simulasi deteksi Fake GPS / Mock Location',
    };
    const next = await saveFieldVisitRecord(newVisit);
    setVisits(next);
    onNotify?.('⚠️ Telemetry uji Mock GPS ditambahkan — Sentinel langsung mendeteksi anomali!');
  };

  const handlePublishBundlePromo = async (bundle: ExpiryBundleSuggestion) => {
    const today = new Date().toISOString().slice(0, 10);
    const endD = new Date();
    endD.setDate(endD.getDate() + Math.max(7, bundle.daysUntilExpiry));
    const endDate = endD.toISOString().slice(0, 10);

    await saveDistPromoToStore({
      id: `PRM-BND-${bundle.nearExpiredBatchId}`,
      code: `FEFO-BND-${bundle.nearExpiredBatchNumber.slice(0, 10)}`,
      name: `Bundling Near-ED: ${bundle.nearExpiredProductName}`,
      description: bundle.bundleLabel,
      ruleType: 'DIRECT_SKU',
      discountUnit: 'PERCENT',
      discountValue: Math.max(3, Math.round(bundle.discountPct)),
      discount_percent: Math.max(3, Math.round(bundle.discountPct)),
      min_purchase: 2,
      targetProductId: bundle.nearExpiredProductId,
      targetProductName: bundle.nearExpiredProductName,
      startDate: today,
      endDate,
      budgetCap: 5000000,
      budgetUsed: 0,
      stackingMode: 'STACKABLE',
      priority: 1,
      funded_by: 'DISTRIBUTOR',
      principalName: 'Internal FEFO Clearance',
      principalSharePct: 0,
      isActive: true,
    });
    setPublishedBundleIds((prev) => ({ ...prev, [bundle.id]: true }));
    onNotify?.(`✓ Promo bundling FEFO untuk ${bundle.nearExpiredBatchNumber} diterbitkan ke Trade Promo Engine!`);
  };

  return (
    <div className="glass-panel p-4 rounded-xl border border-purple-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-purple-200 space-y-4 shadow-md">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white flex items-center justify-center shadow-[0_0_14px_rgba(168,85,247,0.45)]">
            <Radar className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                AI Co-Pilot Sentinel • Fraud, Expiry Bundling &amp; ROP Forecasting
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black bg-purple-500/20 text-purple-300 border border-purple-500/40">
                LIVE TELEMETRY
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
              Deteksi Mock GPS/Anomali Kunjungan, Saran Bundling SKU Near-Expired, &amp; Kalkulator ROP/Safety Stock
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSentinelTab('GPS')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              sentinelTab === 'GPS'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Anomali Kunjungan / GPS ({gpsAnomalies.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSentinelTab('BUNDLING')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              sentinelTab === 'BUNDLING'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
            }`}
          >
            <Tags className="w-3.5 h-3.5" />
            <span>Bundling Near-Expired ({expiryBundles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSentinelTab('FORECAST')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              sentinelTab === 'FORECAST'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>ROP &amp; Safety Stock ({restockAlertCount} Alert)</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ANOMALI KUNJUNGAN & MOCK GPS */}
      {sentinelTab === 'GPS' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 [body.light-theme_&]:text-slate-600">
              Memindai {visits.length} log check-in lapangan terhadap koordinat toko, akurasi satelit, dan kecepatan perpindahan.
            </span>
            <button
              type="button"
              onClick={handleSimulateMockVisit}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-purple-500/40 text-purple-300 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Simulasi Log Check-In Mock GPS</span>
            </button>
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {gpsAnomalies.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-emerald-400 text-xs font-bold">
                ✓ Seluruh log kunjungan sales berada di dalam radius toko yang valid.
              </div>
            ) : (
              gpsAnomalies.map((alert) => {
                const isFlagged = Boolean(flaggedVisitIds[alert.visitId]);
                return (
                  <div
                    key={alert.id}
                    className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      alert.severity === 'CRITICAL'
                        ? 'bg-rose-950/25 border-rose-500/50 [body.light-theme_&]:bg-rose-50'
                        : alert.severity === 'HIGH'
                        ? 'bg-amber-950/25 border-amber-500/50 [body.light-theme_&]:bg-amber-50'
                        : 'bg-slate-950/70 border-slate-700 [body.light-theme_&]:bg-slate-50'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black ${
                            alert.severity === 'CRITICAL'
                              ? 'bg-rose-600 text-white'
                              : alert.severity === 'HIGH'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {alert.severity} • {alert.anomalyType}
                        </span>
                        <strong className="text-white [body.light-theme_&]:text-slate-900">
                          {alert.salesmanName}
                        </strong>
                        <span className="text-cyan-400 font-semibold">→ {alert.outletName}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                        {alert.detail}
                      </p>
                      <p className="text-[10.5px] text-slate-400 italic">
                        Rekomendasi: {alert.recommendation}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isFlagged}
                      onClick={() =>
                        handleFlagGpsAnomaly(alert.visitId, alert.salesmanName, alert.detail)
                      }
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black shrink-0 flex items-center gap-1.5 cursor-pointer ${
                        isFlagged
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                          : 'bg-rose-600 hover:bg-rose-500 text-white'
                      }`}
                    >
                      {isFlagged ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tercatat Audit</span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Flag Audit GPS</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SARAN BUNDLING NEAR-EXPIRED (FEFO) */}
      {sentinelTab === 'BUNDLING' && (
        <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
          {expiryBundles.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-emerald-400 text-xs font-bold">
              ✓ Tidak ada batch stok aktif dengan masa kedaluwarsa di bawah 90 hari.
            </div>
          ) : (
            expiryBundles.map((bnd) => {
              const isPublished = Boolean(publishedBundleIds[bnd.id]);
              return (
                <div
                  key={bnd.id}
                  className="p-3.5 rounded-xl bg-slate-950/80 [body.light-theme_&]:bg-amber-50/60 border border-amber-500/40 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black bg-amber-500 text-slate-950">
                        Sisa ED: {bnd.daysUntilExpiry} Hari • {bnd.batchQty} Unit
                      </span>
                      <span className="font-mono text-[11px] font-bold text-cyan-400">
                        Batch {bnd.nearExpiredBatchNumber}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        Margin Aman (+Rp {bnd.projectedMarginRp.toLocaleString('id-ID')})
                      </span>
                    </div>
                    <strong className="text-white [body.light-theme_&]:text-slate-900 block">
                      {bnd.bundleLabel}
                    </strong>
                    <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      {bnd.rationale}
                    </p>
                  </div>

                  <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                    <div className="text-left md:text-right font-mono">
                      <span className="text-[10px] text-slate-400 line-through block">
                        Normal: Rp {bnd.normalBundlePrice.toLocaleString('id-ID')}
                      </span>
                      <strong className="text-sm font-black text-amber-300 [body.light-theme_&]:text-amber-700">
                        Bundle: Rp {bnd.suggestedBundlePrice.toLocaleString('id-ID')} (-{bnd.discountPct}%)
                      </strong>
                    </div>

                    <button
                      type="button"
                      disabled={isPublished}
                      onClick={() => handlePublishBundlePromo(bnd)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 cursor-pointer ${
                        isPublished
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950'
                      }`}
                    >
                      {isPublished ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Aktif di Trade Promo</span>
                        </>
                      ) : (
                        <>
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>Terbitkan Promo Bundling</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: DEMAND FORECASTING (ROP & SAFETY STOCK) */}
      {sentinelTab === 'FORECAST' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-bold">Lead Time Supplier (Hari):</span>
              <select
                value={leadTimeDays}
                onChange={(e) => setLeadTimeDays(Number(e.target.value))}
                className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono font-bold [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900"
              >
                {[1, 2, 3, 4, 5, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} Hari (SL 95%)
                  </option>
                ))}
              </select>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('procurement')}
                className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Buka Tab Pengadaan PO →</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 max-h-[340px]">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700 border-b border-slate-800">
                <tr>
                  <th className="py-2 px-3">SKU / Produk</th>
                  <th className="py-2 px-3 text-right">Demand/Hari</th>
                  <th className="py-2 px-3 text-right">Safety Stock</th>
                  <th className="py-2 px-3 text-right">ROP</th>
                  <th className="py-2 px-3 text-right">Stok Siap Jual</th>
                  <th className="py-2 px-3 text-center">Cover (Hari)</th>
                  <th className="py-2 px-3 text-right">Saran PO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                {ropForecasts.map((item) => (
                  <tr key={item.productId} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                    <td className="py-2 px-3 font-sans">
                      <strong className="text-white [body.light-theme_&]:text-slate-900 block">
                        {item.productName}
                      </strong>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {item.sku} • {item.brand}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right text-slate-300 [body.light-theme_&]:text-slate-700">
                      {item.avgDailyDemand} {item.unit}
                    </td>
                    <td className="py-2 px-3 text-right text-amber-300 [body.light-theme_&]:text-amber-700 font-bold">
                      {item.safetyStock}
                    </td>
                    <td className="py-2 px-3 text-right text-cyan-300 [body.light-theme_&]:text-cyan-700 font-bold">
                      {item.reorderPoint}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-white [body.light-theme_&]:text-slate-900">
                      {item.availableStock} {item.unit}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-black ${
                          item.status === 'RESTOCK_NOW'
                            ? 'bg-rose-600 text-white'
                            : item.status === 'WARNING'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-emerald-500/20 text-emerald-400'
                        }`}
                      >
                        {item.daysOfCover} hr ({item.status})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-black text-cyan-400">
                      {item.suggestedPoQty > 0 ? `+${item.suggestedPoQty} ${item.unit}` : 'Cukup'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

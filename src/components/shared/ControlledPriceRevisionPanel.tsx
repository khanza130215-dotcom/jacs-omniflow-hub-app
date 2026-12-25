import React, { useState, useEffect, useMemo } from 'react';
import { ProductMasterItem } from '../../types';
import {
  DistOutletProfile,
  DistAuditLogRecord,
  DIST_OUTLET_TIERS,
  INITIAL_DIST_OUTLETS,
  loadDistOutletsFromStore,
  loadDistAuditLogsFromStore,
  DIST_OUTLETS_UPDATED_EVENT,
  DIST_AUDIT_LOGS_UPDATED_EVENT,
} from '../../services/distOutletStore';
import {
  DistPriceRevision,
  PriceTierTarget,
  PriceAdjustmentMode,
  DistributionCostMode,
  DIST_PRICE_REVISIONS_UPDATED_EVENT,
  loadPriceRevisionsFromStore,
  buildBulkTierDryRunPreview,
  commitBulkTierPriceRevision,
  commitOutletPriceOverride,
  activateScheduledPriceRevision,
  getProductPriceForDistTier,
  computeDistributionCost,
} from '../../services/priceRevisionStore';
import {
  Sliders,
  ShieldAlert,
  ShieldCheck,
  Calendar,
  TrendingUp,
  Store,
  KeyRound,
  Play,
  CheckCircle2,
  AlertTriangle,
  Lock,
  History,
  FileText,
  X,
  Check,
} from 'lucide-react';

interface ControlledPriceRevisionPanelProps {
  roleLabel: 'Executive Manager' | 'Super Admin';
  products: ProductMasterItem[];
  onApplyProductsUpdate: (updatedProducts: ProductMasterItem[]) => void;
  onNotify?: (msg: string) => void;
}

type RevisionSubTab = 'bulk_tier' | 'outlet_override' | 'history_audit';

const todayIso = () => new Date().toISOString().slice(0, 10);

export const ControlledPriceRevisionPanel: React.FC<ControlledPriceRevisionPanelProps> = ({
  roleLabel,
  products,
  onApplyProductsUpdate,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<RevisionSubTab>('bulk_tier');
  const [revisions, setRevisions] = useState<DistPriceRevision[]>([]);
  const [outlets, setOutlets] = useState<DistOutletProfile[]>(INITIAL_DIST_OUTLETS);
  const [auditLogs, setAuditLogs] = useState<DistAuditLogRecord[]>([]);

  // Bulk Tier Form State
  const [targetTier, setTargetTier] = useState<PriceTierTarget>('Grosir Besar');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [selectedSkuIds, setSelectedSkuIds] = useState<string[]>(() =>
    products.slice(0, 5).map((p) => p.id)
  );
  const [adjustmentMode, setAdjustmentMode] = useState<PriceAdjustmentMode>('PERCENT');
  const [adjustmentValue, setAdjustmentValue] = useState<number>(3);
  const [distCostMode, setDistCostMode] = useState<DistributionCostMode>('PERCENT_HPP');
  const [distCostValue, setDistCostValue] = useState<number>(5);
  const [effectiveDate, setEffectiveDate] = useState<string>(todayIso());
  const [bulkNotes, setBulkNotes] = useState<string>('');
  const [dryRunTriggered, setDryRunTriggered] = useState<boolean>(true);
  const [guardrailError, setGuardrailError] = useState<string | null>(null);

  // Outlet-Specific Override Form State
  const [selectedOutletId, setSelectedOutletId] = useState<string>(INITIAL_DIST_OUTLETS[0]?.id || 'OUT-001');
  const [overrideProductId, setOverrideProductId] = useState<string>(products[0]?.id || 'PRD-01');
  const [overrideNewPrice, setOverrideNewPrice] = useState<number>(() =>
    products[0] ? getProductPriceForDistTier(products[0], 'Grosir Besar') : 18500
  );
  const [overrideEffectiveDate, setOverrideEffectiveDate] = useState<string>(todayIso());
  const [overrideNotes, setOverrideNotes] = useState<string>('');
  const [outletGuardrailError, setOutletGuardrailError] = useState<string | null>(null);

  // PIN Authorization Modal State (when Margin Floor Guardrail blocks revision)
  const [pinModalContext, setPinModalContext] = useState<{
    mode: 'BULK_TIER' | 'OUTLET_OVERRIDE';
    summaryText: string;
    violationCount: number;
  } | null>(null);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinReason, setPinReason] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const refreshData = async () => {
    const [revList, outletList, logList] = await Promise.all([
      loadPriceRevisionsFromStore(),
      loadDistOutletsFromStore(),
      loadDistAuditLogsFromStore(),
    ]);
    setRevisions(revList);
    setOutlets(outletList);
    setAuditLogs(
      logList.filter(
        (l) =>
          l.action.includes('PRICE') ||
          l.action.includes('OUTLET_PRICE') ||
          l.action.includes('SCHEDULED_PRICE')
      )
    );
  };

  useEffect(() => {
    void refreshData();
    const onRev = () => void refreshData();
    const onOut = () => void loadDistOutletsFromStore().then(setOutlets);
    const onLog = () => void refreshData();
    window.addEventListener(DIST_PRICE_REVISIONS_UPDATED_EVENT, onRev);
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, onOut);
    window.addEventListener(DIST_AUDIT_LOGS_UPDATED_EVENT, onLog);
    return () => {
      window.removeEventListener(DIST_PRICE_REVISIONS_UPDATED_EVENT, onRev);
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, onOut);
      window.removeEventListener(DIST_AUDIT_LOGS_UPDATED_EVENT, onLog);
    };
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [products]);

  const filteredProductsForBulk = useMemo(() => {
    return products.filter((p) => categoryFilter === 'ALL' || p.category === categoryFilter);
  }, [products, categoryFilter]);

  const dryRunSummary = useMemo(() => {
    const effectiveIds =
      selectedSkuIds.length > 0
        ? selectedSkuIds.filter((id) => filteredProductsForBulk.some((p) => p.id === id))
        : filteredProductsForBulk.map((p) => p.id);
    return buildBulkTierDryRunPreview({
      products: filteredProductsForBulk,
      selectedProductIds: effectiveIds,
      targetTier,
      adjustmentMode,
      adjustmentValue,
      distCostMode,
      distCostValue,
      effectiveDate,
    });
  }, [
    filteredProductsForBulk,
    selectedSkuIds,
    targetTier,
    adjustmentMode,
    adjustmentValue,
    distCostMode,
    distCostValue,
    effectiveDate,
  ]);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) || outlets[0],
    [outlets, selectedOutletId]
  );

  const selectedOverrideProduct = useMemo(
    () => products.find((p) => p.id === overrideProductId) || products[0],
    [products, overrideProductId]
  );

  const overrideFloorInfo = useMemo(() => {
    if (!selectedOverrideProduct || !selectedOutlet) {
      return { oldPrice: 0, hpp: 0, distCost: 0, marginFloor: 0, violates: false, marginAfterRp: 0, marginAfterPct: 0 };
    }
    const oldPrice = getProductPriceForDistTier(selectedOverrideProduct, selectedOutlet.tier);
    const hpp = Math.max(0, selectedOverrideProduct.hpp || 0);
    const distCost = computeDistributionCost(selectedOverrideProduct, distCostMode, distCostValue);
    const marginFloor = hpp + distCost;
    const violates = overrideNewPrice < marginFloor;
    const marginAfterRp = overrideNewPrice - marginFloor;
    const marginAfterPct =
      overrideNewPrice > 0 ? Number(((marginAfterRp / overrideNewPrice) * 100).toFixed(1)) : 0;
    return { oldPrice, hpp, distCost, marginFloor, violates, marginAfterRp, marginAfterPct };
  }, [selectedOverrideProduct, selectedOutlet, overrideNewPrice, distCostMode, distCostValue]);

  const toggleSkuSelection = (id: string) => {
    setSelectedSkuIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    const allIds = filteredProductsForBulk.map((p) => p.id);
    const allSelected = allIds.every((id) => selectedSkuIds.includes(id));
    if (allSelected) {
      setSelectedSkuIds([]);
    } else {
      setSelectedSkuIds(allIds);
    }
  };

  const handleCommitBulkTier = async (pinOverride?: string, reasonOverride?: string) => {
    setGuardrailError(null);
    setPinError(null);
    setIsSubmitting(true);
    try {
      const res = await commitBulkTierPriceRevision({
        dryRun: dryRunSummary,
        allProducts: products,
        createdBy: roleLabel,
        notes: bulkNotes,
        pin: pinOverride,
        overrideReason: reasonOverride,
      });

      if (!res.ok) {
        if (res.blockedByFloor) {
          setGuardrailError(res.error || 'Diblokir oleh Margin Floor Guardrail.');
          if (!pinOverride) {
            setPinInput('');
            setPinReason('');
            setPinModalContext({
              mode: 'BULK_TIER',
              summaryText: `Revisi massal Tier ${targetTier}: ${dryRunSummary.violatingSkusCount} SKU melanggar Margin Floor (HPP + Biaya Distribusi).`,
              violationCount: dryRunSummary.violatingSkusCount,
            });
          } else {
            setPinError(res.error || 'PIN tidak valid.');
          }
          await refreshData();
          return;
        }
        setGuardrailError(res.error || 'Gagal menyimpan revisi harga.');
        return;
      }

      if (res.updatedProducts) {
        onApplyProductsUpdate(res.updatedProducts);
      }
      setPinModalContext(null);
      setPinInput('');
      setPinReason('');
      await refreshData();
      const msg =
        res.overrideActor
          ? `✓ Revisi harga massal (${res.revisionsCreated.length} SKU) DISETUJUI via Otorisasi PIN ${res.overrideActor} & tercatat di dist_audit_logs!`
          : `✓ Revisi harga massal Tier ${targetTier} (${res.revisionsCreated.length} SKU) tersimpan ke dist_price_revisions!`;
      onNotify?.(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCommitOutletOverride = async (pinOverride?: string, reasonOverride?: string) => {
    if (!selectedOutlet || !selectedOverrideProduct) return;
    setOutletGuardrailError(null);
    setPinError(null);
    setIsSubmitting(true);
    try {
      const res = await commitOutletPriceOverride({
        outlet: selectedOutlet,
        product: selectedOverrideProduct,
        newPrice: overrideNewPrice,
        effectiveDate: overrideEffectiveDate,
        distCostMode,
        distCostValue,
        createdBy: roleLabel,
        notes: overrideNotes,
        pin: pinOverride,
        overrideReason: reasonOverride,
      });

      if (!res.ok) {
        if (res.blockedByFloor) {
          setOutletGuardrailError(res.error || 'Diblokir oleh Margin Floor Guardrail.');
          if (!pinOverride) {
            setPinInput('');
            setPinReason('');
            setPinModalContext({
              mode: 'OUTLET_OVERRIDE',
              summaryText: `Kontrak harga ${selectedOutlet.storeName} (${selectedOverrideProduct.name}): Rp ${overrideNewPrice.toLocaleString('id-ID')} < Margin Floor Rp ${overrideFloorInfo.marginFloor.toLocaleString('id-ID')}.`,
              violationCount: 1,
            });
          } else {
            setPinError(res.error || 'PIN tidak valid.');
          }
          await refreshData();
          return;
        }
        setOutletGuardrailError(res.error || 'Gagal menyimpan kontrak harga.');
        return;
      }

      setPinModalContext(null);
      setPinInput('');
      setPinReason('');
      await refreshData();
      onNotify?.(
        res.overrideActor
          ? `✓ Kontrak harga ${selectedOutlet.storeName} disimpan via PIN ${res.overrideActor} & diaudit ke dist_audit_logs!`
          : `✓ Kontrak harga khusus ${selectedOutlet.storeName} (Rp ${overrideNewPrice.toLocaleString('id-ID')}) aktif!`
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleActivateScheduled = async (revId: string) => {
    const res = await activateScheduledPriceRevision(revId, products, roleLabel);
    onApplyProductsUpdate(res.updatedProducts);
    setRevisions(res.revisions);
    await refreshData();
    onNotify?.(`✓ Revisi terjadwal ${revId} resmi diaktifkan sekarang!`);
  };

  const stats = useMemo(() => {
    const applied = revisions.filter((r) => r.status === 'Applied').length;
    const scheduled = revisions.filter((r) => r.status === 'Scheduled').length;
    const outletOverrides = revisions.filter((r) => r.revisionType === 'OUTLET_OVERRIDE' && r.status === 'Applied').length;
    const pinOverrides = revisions.filter((r) => r.overrideAuthorized).length;
    return { applied, scheduled, outletOverrides, pinOverrides };
  }, [revisions]);

  return (
    <div className="rounded-2xl bg-slate-900/90 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-cyan-500 p-4 shadow-lg space-y-3.5">
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 [body.light-theme_&]:bg-cyan-50 border border-cyan-400/50 [body.light-theme_&]:border-cyan-500 flex items-center justify-center text-cyan-300 [body.light-theme_&]:text-cyan-700 shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900 uppercase tracking-wide">
                Revisi Harga Jual Terkontrol &amp; Margin Floor Guardrail
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-black bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border-cyan-500">
                dist_price_revisions
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-black bg-rose-500/20 text-rose-200 border border-rose-400/50 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-900 [body.light-theme_&]:border-rose-500">
                {roleLabel}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-800 [body.light-theme_&]:font-semibold mt-0.5">
              Bulk Tier Update + Effective Date + Dry-Run Impact Preview, Outlet-Specific Price Override, dan Blokir Margin Floor (HPP + Biaya Distribusi) kecuali PIN Owner/Super Admin.
            </p>
          </div>
        </div>

        {/* KPI Pills */}
        <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono font-bold">
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border-emerald-500">
            Applied: {stats.applied}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900 [body.light-theme_&]:border-amber-500">
            Scheduled: {stats.scheduled}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-200 border border-purple-500/40 [body.light-theme_&]:bg-purple-50 [body.light-theme_&]:text-purple-900 [body.light-theme_&]:border-purple-500">
            Kontrak Outlet: {stats.outletOverrides}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-200 border border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-900 [body.light-theme_&]:border-rose-500">
            PIN Floor Override: {stats.pinOverrides}
          </span>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1 rounded-xl bg-slate-950/75 [body.light-theme_&]:bg-slate-100 border border-slate-800 [body.light-theme_&]:border-slate-300">
        <button
          type="button"
          onClick={() => setSubTab('bulk_tier')}
          className={`flex-1 min-w-[170px] py-2 px-3 rounded-lg text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 transition ${
            subTab === 'bulk_tier'
              ? 'bg-cyan-600 text-white shadow-md'
              : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-900'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>1. Bulk Tier + Dry-Run Preview</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('outlet_override')}
          className={`flex-1 min-w-[170px] py-2 px-3 rounded-lg text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 transition ${
            subTab === 'outlet_override'
              ? 'bg-purple-600 text-white shadow-md'
              : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-900'
          }`}
        >
          <Store className="w-3.5 h-3.5" />
          <span>2. Outlet-Specific Price Override</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('history_audit')}
          className={`flex-1 min-w-[170px] py-2 px-3 rounded-lg text-xs font-black cursor-pointer flex items-center justify-center gap-1.5 transition ${
            subTab === 'history_audit'
              ? 'bg-rose-600 text-white shadow-md'
              : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>3. Riwayat Revisi &amp; Log Audit ({revisions.length})</span>
        </button>
      </div>

      {/* ==================================================================
          TAB 1: BULK TIER REVISION + EFFECTIVE DATE + DRY-RUN PREVIEW
          ================================================================== */}
      {subTab === 'bulk_tier' && (
        <div className="space-y-3">
          {/* Configuration Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3 rounded-xl bg-slate-950/80 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 text-xs">
            <div>
              <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                Target Tier Pelanggan *
              </label>
              <select
                value={targetTier}
                onChange={(e) => setTargetTier(e.target.value as PriceTierTarget)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
              >
                {DIST_OUTLET_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value="ALL_TIERS">Semua Tier (Proporsional)</option>
              </select>
            </div>

            <div>
              <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                Mode Perubahan *
              </label>
              <select
                value={adjustmentMode}
                onChange={(e) => setAdjustmentMode(e.target.value as PriceAdjustmentMode)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
              >
                <option value="PERCENT">Persentase (+/- %)</option>
                <option value="FIXED_RP">Nominal (+/- Rp)</option>
                <option value="SET_EXACT">Set Harga Eksak (Rp)</option>
              </select>
            </div>

            <div>
              <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                Nilai ({adjustmentMode === 'PERCENT' ? '%' : 'Rp'}) *
              </label>
              <input
                type="number"
                value={adjustmentValue}
                onChange={(e) => setAdjustmentValue(Number(e.target.value) || 0)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-black text-white [body.light-theme_&]:text-slate-900"
              />
            </div>

            <div>
              <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                Biaya Distribusi (Guardrail)
              </label>
              <div className="flex gap-1">
                <select
                  value={distCostMode}
                  onChange={(e) => setDistCostMode(e.target.value as DistributionCostMode)}
                  className="w-20 px-1.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-[10.5px] text-white [body.light-theme_&]:text-slate-900"
                >
                  <option value="PERCENT_HPP">% HPP</option>
                  <option value="FLAT_RP">Rp/Unit</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={distCostValue}
                  onChange={(e) => setDistCostValue(Math.max(0, Number(e.target.value) || 0))}
                  className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                Effective Date *
              </label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
              />
            </div>

            <div>
              <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                Filter Kategori SKU
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'ALL' ? 'Semua Kategori' : cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SKU Multi-Picker & Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-300 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                  Pilih SKU Terdampak ({selectedSkuIds.length} dipilih)
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white force-text-white text-[10px] font-black cursor-pointer transition-colors"
                >
                  Pilih / Batal Semua
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-800 [body.light-theme_&]:divide-slate-200 pr-1">
                {filteredProductsForBulk.map((prod) => {
                  const checked = selectedSkuIds.includes(prod.id);
                  const currentTierPrice = getProductPriceForDistTier(prod, targetTier);
                  return (
                    <label
                      key={prod.id}
                      className="py-1.5 flex items-center justify-between gap-2 text-[11px] cursor-pointer hover:bg-slate-900/50 [body.light-theme_&]:hover:bg-slate-50 px-1 rounded"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSkuSelection(prod.id)}
                          className="w-3.5 h-3.5 accent-cyan-600 shrink-0"
                        />
                        <span className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 truncate">
                          {prod.name}
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] font-bold text-cyan-300 [body.light-theme_&]:text-slate-800 shrink-0">
                        Rp {currentTierPrice.toLocaleString('id-ID')}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Dry-Run Impact Summary Cards & Actions */}
            <div className="lg:col-span-7 p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-cyan-400/75 space-y-2.5 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Play className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-700" />
                  <span className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                    Dry-Run Impact Preview ({dryRunSummary.effectiveDate})
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                    dryRunSummary.hasFloorViolation
                      ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border-emerald-500'
                  }`}
                >
                  {dryRunSummary.hasFloorViolation
                    ? `⚠️ ${dryRunSummary.violatingSkusCount} SKU MELANGGAR MARGIN FLOOR`
                    : '✓ SEMUA SKU DI ATAS MARGIN FLOOR'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300">
                  <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block">
                    SKU Berubah
                  </span>
                  <span className="text-sm font-black font-mono text-white [body.light-theme_&]:text-slate-900">
                    {dryRunSummary.changedSkus} / {dryRunSummary.totalSkus}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300">
                  <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block">
                    Rata-rata Delta
                  </span>
                  <span
                    className={`text-sm font-black font-mono ${
                      dryRunSummary.avgDeltaPct >= 0
                        ? 'text-emerald-400 [body.light-theme_&]:text-emerald-900'
                        : 'text-rose-400 [body.light-theme_&]:text-rose-900'
                    }`}
                  >
                    {dryRunSummary.avgDeltaPct > 0 ? '+' : ''}
                    {dryRunSummary.avgDeltaPct}%
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300">
                  <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block">
                    Est. Dampak Omzet/Bln
                  </span>
                  <span
                    className={`text-xs sm:text-sm font-black font-mono ${
                      dryRunSummary.estimatedMonthlyImpactRp >= 0
                        ? 'text-cyan-300 [body.light-theme_&]:text-cyan-900'
                        : 'text-amber-300 [body.light-theme_&]:text-amber-900'
                    }`}
                  >
                    {dryRunSummary.estimatedMonthlyImpactRp >= 0 ? '+' : ''}Rp{' '}
                    {dryRunSummary.estimatedMonthlyImpactRp.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300">
                  <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block">
                    Pelanggaran Floor
                  </span>
                  <span
                    className={`text-sm font-black font-mono ${
                      dryRunSummary.violatingSkusCount > 0
                        ? 'text-rose-400 [body.light-theme_&]:text-rose-900'
                        : 'text-emerald-400 [body.light-theme_&]:text-emerald-900'
                    }`}
                  >
                    {dryRunSummary.violatingSkusCount} SKU
                  </span>
                </div>
              </div>

              {guardrailError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 [body.light-theme_&]:bg-rose-50 border border-rose-500 text-[11px] font-bold text-rose-200 [body.light-theme_&]:text-rose-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-400 [body.light-theme_&]:text-rose-700" />
                  <span>{guardrailError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={bulkNotes}
                  onChange={(e) => setBulkNotes(e.target.value)}
                  placeholder="Catatan revisi harga (opsional, mis. penyesuaian tarif BBM / kontrak principal)..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-xs text-white [body.light-theme_&]:text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setDryRunTriggered(true)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border [body.light-theme_&]:border-cyan-400 text-xs font-black cursor-pointer"
                >
                  Refresh Dry-Run
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || dryRunSummary.changedSkus === 0}
                  onClick={() => handleCommitBulkTier()}
                  className={`px-4 py-2 rounded-xl text-white force-text-white text-xs font-black shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${
                    dryRunSummary.hasFloorViolation
                      ? 'bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500'
                      : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500'
                  }`}
                >
                  {dryRunSummary.hasFloorViolation ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Butuh PIN Owner/Super Admin</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {effectiveDate > todayIso() ? 'Jadwalkan Revisi Harga' : 'Terapkan Revisi Harga'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Dry-Run Preview Matrix Table */}
          {dryRunTriggered && (
            <div className="rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300 overflow-hidden">
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-300 [body.light-theme_&]:text-slate-900 border-b border-slate-800 [body.light-theme_&]:border-slate-300">
                    <tr>
                      <th className="py-2 px-3">SKU / Produk</th>
                      <th className="py-2 px-3 text-right">Harga Lama</th>
                      <th className="py-2 px-3 text-right">Harga Baru</th>
                      <th className="py-2 px-3 text-right">Margin Floor (HPP+Dist)</th>
                      <th className="py-2 px-3 text-right">Margin Bersih Baru</th>
                      <th className="py-2 px-3 text-right">Dampak/Bln</th>
                      <th className="py-2 px-3 text-center">Guardrail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                    {dryRunSummary.rows.map((row) => (
                      <tr
                        key={row.product.id}
                        className={
                          row.violatesFloor
                            ? 'bg-rose-950/25 [body.light-theme_&]:bg-rose-50'
                            : 'hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50'
                        }
                      >
                        <td className="py-2 px-3 font-sans">
                          <div className="font-bold text-white [body.light-theme_&]:text-slate-900">
                            {row.product.name}
                          </div>
                          <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700 font-mono">
                            HPP Rp {row.hpp.toLocaleString('id-ID')} + Dist Rp {row.distributionCost.toLocaleString('id-ID')}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right text-slate-300 [body.light-theme_&]:text-slate-800">
                          Rp {row.oldPrice.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-right font-black text-cyan-300 [body.light-theme_&]:text-slate-900">
                          Rp {row.newPrice.toLocaleString('id-ID')}
                          <span
                            className={`block text-[9.5px] ${
                              row.deltaRp >= 0
                                ? 'text-emerald-400 [body.light-theme_&]:text-emerald-900'
                                : 'text-rose-400 [body.light-theme_&]:text-rose-900'
                            }`}
                          >
                            ({row.deltaRp >= 0 ? '+' : ''}
                            {row.deltaPct}%)
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-amber-300 [body.light-theme_&]:text-amber-900">
                          Rp {row.marginFloor.toLocaleString('id-ID')}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-bold ${
                            row.violatesFloor
                              ? 'text-rose-400 [body.light-theme_&]:text-rose-900'
                              : 'text-emerald-400 [body.light-theme_&]:text-emerald-900'
                          }`}
                        >
                          Rp {row.marginAfterRp.toLocaleString('id-ID')} ({row.marginAfterPct}%)
                        </td>
                        <td className="py-2 px-3 text-right text-slate-300 [body.light-theme_&]:text-slate-900">
                          {row.estimatedMonthlyImpactRp >= 0 ? '+' : ''}Rp{' '}
                          {row.estimatedMonthlyImpactRp.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          {row.violatesFloor ? (
                            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[9.5px] font-black">
                              BLOKIR (-Rp {row.shortfallRp.toLocaleString('id-ID')})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border-emerald-500 text-[9.5px] font-black">
                              AMAN
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================
          TAB 2: OUTLET-SPECIFIC PRICE OVERRIDE
          ================================================================== */}
      {subTab === 'outlet_override' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 p-3.5 rounded-xl bg-slate-950/75 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 space-y-3 text-xs">
            <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
              <Store className="w-4 h-4 text-purple-400 [body.light-theme_&]:text-purple-700" />
              <span>Buat Kontrak Harga Khusus Outlet (Outlet Override)</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                  Pilih Outlet B2B *
                </label>
                <select
                  value={selectedOutletId}
                  onChange={(e) => {
                    const outId = e.target.value;
                    setSelectedOutletId(outId);
                    const out = outlets.find((o) => o.id === outId);
                    if (out && selectedOverrideProduct) {
                      setOverrideNewPrice(getProductPriceForDistTier(selectedOverrideProduct, out.tier));
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                >
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.storeName} [{o.tier}] ({o.outletCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                  Pilih SKU Produk *
                </label>
                <select
                  value={overrideProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setOverrideProductId(pid);
                    const prod = products.find((p) => p.id === pid);
                    if (prod && selectedOutlet) {
                      setOverrideNewPrice(getProductPriceForDistTier(prod, selectedOutlet.tier));
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku || p.id}] {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                  Harga Kontrak Khusus (Rp) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={overrideNewPrice}
                  onChange={(e) => setOverrideNewPrice(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-black text-sm text-white [body.light-theme_&]:text-slate-900"
                />
              </div>

              <div>
                <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-900 block mb-1">
                  Effective Date *
                </label>
                <input
                  type="date"
                  value={overrideEffectiveDate}
                  onChange={(e) => setOverrideEffectiveDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                />
              </div>
            </div>

            {/* Guardrail Live Inspection */}
            <div
              className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                overrideFloorInfo.violates
                  ? 'bg-rose-500/15 [body.light-theme_&]:bg-rose-50 border-rose-500'
                  : 'bg-emerald-500/10 [body.light-theme_&]:bg-emerald-50 border-emerald-500/50'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-white [body.light-theme_&]:text-slate-900">
                <span>Harga Standar Tier ({selectedOutlet?.tier}):</span>
                <span className="font-mono">Rp {overrideFloorInfo.oldPrice.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex items-center justify-between font-bold text-amber-300 [body.light-theme_&]:text-amber-900">
                <span>Margin Floor (HPP Rp {overrideFloorInfo.hpp.toLocaleString('id-ID')} + Dist Rp {overrideFloorInfo.distCost.toLocaleString('id-ID')}):</span>
                <span className="font-mono">Rp {overrideFloorInfo.marginFloor.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex items-center justify-between font-black pt-1 border-t border-slate-700/60 [body.light-theme_&]:border-slate-300">
                <span className="text-slate-200 [body.light-theme_&]:text-slate-900">Status Guardrail:</span>
                <span
                  className={
                    overrideFloorInfo.violates
                      ? 'text-rose-300 [body.light-theme_&]:text-rose-900'
                      : 'text-emerald-300 [body.light-theme_&]:text-emerald-900'
                  }
                >
                  {overrideFloorInfo.violates
                    ? `⚠️ DI BAWAH MARGIN FLOOR (-Rp ${(overrideFloorInfo.marginFloor - overrideNewPrice).toLocaleString('id-ID')})`
                    : `✓ AMAN (+Rp ${overrideFloorInfo.marginAfterRp.toLocaleString('id-ID')} / ${overrideFloorInfo.marginAfterPct}%)`}
                </span>
              </div>
            </div>

            {outletGuardrailError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 [body.light-theme_&]:bg-rose-50 border border-rose-500 text-[11px] font-bold text-rose-200 [body.light-theme_&]:text-rose-900">
                {outletGuardrailError}
              </div>
            )}

            <input
              type="text"
              value={overrideNotes}
              onChange={(e) => setOverrideNotes(e.target.value)}
              placeholder="Nomor kontrak / syarat komitmen volume bulanan..."
              className="w-full px-3 py-2 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900"
            />

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleCommitOutletOverride()}
              className={`w-full py-2.5 px-4 rounded-xl text-white font-black text-xs shadow-md cursor-pointer flex items-center justify-center gap-2 ${
                overrideFloorInfo.violates
                  ? 'bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500'
                  : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500'
              }`}
            >
              {overrideFloorInfo.violates ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Otorisasi Kontrak di Bawah Floor (PIN Owner/Super Admin)</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Simpan Kontrak Harga Khusus Outlet</span>
                </>
              )}
            </button>
          </div>

          {/* Active Outlet Contracts List */}
          <div className="lg:col-span-6 p-3.5 rounded-xl bg-slate-950/75 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-purple-400/75 space-y-2.5">
            <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
              Daftar Kontrak Harga Khusus Outlet Aktif
            </h4>
            <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {revisions.filter((r) => r.revisionType === 'OUTLET_OVERRIDE').length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 [body.light-theme_&]:text-slate-700">
                  Belum ada kontrak harga khusus outlet.
                </div>
              ) : (
                revisions
                  .filter((r) => r.revisionType === 'OUTLET_OVERRIDE')
                  .map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 rounded-xl bg-slate-900/90 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-purple-300 [body.light-theme_&]:text-purple-900">
                          {r.outletName} ({r.outletCode})
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[9.5px] font-black ${
                            r.status === 'Applied'
                              ? 'bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border [body.light-theme_&]:border-emerald-500'
                              : 'bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900 [body.light-theme_&]:border [body.light-theme_&]:border-amber-500'
                          }`}
                        >
                          {r.status} • {r.effective_date}
                        </span>
                      </div>
                      <div className="font-bold text-white [body.light-theme_&]:text-slate-900">
                        {r.productName}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                        <span className="text-slate-400 [body.light-theme_&]:text-slate-700">
                          Standar: Rp {r.old_price.toLocaleString('id-ID')} &rarr;{' '}
                          <strong className="text-cyan-300 [body.light-theme_&]:text-slate-900">
                            Kontrak: Rp {r.new_price.toLocaleString('id-ID')}
                          </strong>
                        </span>
                        {r.overrideAuthorized && (
                          <span className="text-rose-300 [body.light-theme_&]:text-rose-900 font-black">
                            PIN Override: {r.overrideActor}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================
          TAB 3: RIWAYAT REVISI HARGA & LOG AUDIT GUARDRAIL
          ================================================================== */}
      {subTab === 'history_audit' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300 overflow-hidden">
            <div className="px-3 py-2 bg-slate-950 [body.light-theme_&]:bg-slate-100 border-b border-slate-800 [body.light-theme_&]:border-slate-300 flex items-center justify-between">
              <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                Buku Riwayat Revisi Harga (dist_price_revisions)
              </span>
              <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-700">
                {revisions.length} Catatan
              </span>
            </div>
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-300 [body.light-theme_&]:text-slate-900 border-b border-slate-800 [body.light-theme_&]:border-slate-300">
                  <tr>
                    <th className="py-2 px-3">Tipe / Target</th>
                    <th className="py-2 px-3">Produk</th>
                    <th className="py-2 px-3 text-right">Lama &rarr; Baru</th>
                    <th className="py-2 px-3 text-right">Margin Floor</th>
                    <th className="py-2 px-3 text-center">Effective / Status</th>
                    <th className="py-2 px-3 text-right">Otorisasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 text-[11px]">
                  {revisions.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                      <td className="py-2 px-3">
                        <span className="font-black text-cyan-300 [body.light-theme_&]:text-slate-900 block">
                          {r.revisionType === 'OUTLET_OVERRIDE' ? `OUTLET: ${r.outletName}` : `TIER: ${r.targetTier}`}
                        </span>
                        <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700 font-mono">
                          {r.createdBy}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-bold text-white [body.light-theme_&]:text-slate-900">
                        {r.productName}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        <span className="text-slate-400 [body.light-theme_&]:text-slate-700">
                          Rp {r.old_price.toLocaleString('id-ID')}
                        </span>{' '}
                        &rarr;{' '}
                        <strong className="text-cyan-300 [body.light-theme_&]:text-slate-900">
                          Rp {r.new_price.toLocaleString('id-ID')}
                        </strong>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-amber-300 [body.light-theme_&]:text-amber-900 font-bold">
                        Rp {r.marginFloor.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <div className="font-mono text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800">
                          {r.effective_date}
                        </div>
                        <span
                          className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[9.5px] font-black ${
                            r.status === 'Applied'
                              ? 'bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900'
                              : 'bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900'
                          }`}
                        >
                          {r.status}
                        </span>
                        {r.status === 'Scheduled' && (
                          <button
                            type="button"
                            onClick={() => handleActivateScheduled(r.id)}
                            className="block mx-auto mt-1 px-2 py-0.5 rounded bg-cyan-600 text-white text-[9.5px] font-black cursor-pointer"
                          >
                            Aktifkan Sekarang
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {r.overrideAuthorized ? (
                          <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-900 [body.light-theme_&]:border-rose-400 text-[9.5px] font-black">
                            PIN: {r.overrideActor}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-400 [body.light-theme_&]:text-emerald-900">
                            Normal (&ge; Floor)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Immutable Audit Log for Price Guardrail */}
          <div className="rounded-xl border border-rose-500/40 [body.light-theme_&]:border-rose-300 overflow-hidden">
            <div className="px-3 py-2 bg-slate-950 [body.light-theme_&]:bg-rose-50 border-b border-slate-800 [body.light-theme_&]:border-rose-200 flex items-center justify-between">
              <span className="text-xs font-black text-rose-300 [body.light-theme_&]:text-rose-900 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>Log Audit Margin Floor &amp; PIN Otorisasi (dist_audit_logs)</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-700">
                {auditLogs.length} Log
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 bg-slate-950/60 [body.light-theme_&]:bg-white text-[11px]">
              {auditLogs.length === 0 ? (
                <div className="p-3 text-center text-slate-400 [body.light-theme_&]:text-slate-700">
                  Belum ada aktivitas audit revisi harga.
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="p-2.5 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-black text-rose-300 [body.light-theme_&]:text-rose-900">
                        [{log.action}] &bull; {log.actor}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700">
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-slate-200 [body.light-theme_&]:text-slate-900 font-semibold">
                      {log.details}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================
          MODAL OTORISASI PIN OWNER / SUPER ADMIN UNTUK MARGIN FLOOR OVERRIDE
          ================================================================== */}
      {pinModalContext && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 [body.light-theme_&]:bg-white border-2 border-rose-500 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-rose-950/70 [body.light-theme_&]:bg-rose-50 border-b border-rose-500/40 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-300 [body.light-theme_&]:text-rose-900">
                <KeyRound className="w-4 h-4" />
                <h4 className="text-xs sm:text-sm font-black uppercase">
                  Otorisasi PIN Margin Floor Guardrail
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPinModalContext(null)}
                className="p-1 text-slate-400 hover:text-white [body.light-theme_&]:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (pinModalContext.mode === 'BULK_TIER') {
                  void handleCommitBulkTier(pinInput, pinReason);
                } else {
                  void handleCommitOutletOverride(pinInput, pinReason);
                }
              }}
              className="p-4 space-y-3 text-xs"
            >
              <div className="p-3 rounded-xl bg-rose-500/15 [body.light-theme_&]:bg-rose-50 border border-rose-500/50 text-rose-200 [body.light-theme_&]:text-rose-900 font-bold">
                {pinModalContext.summaryText}
              </div>

              <div>
                <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                  Alasan Bisnis Otorisasi di Bawah HPP + Biaya Distribusi *
                </label>
                <input
                  type="text"
                  required
                  value={pinReason}
                  onChange={(e) => setPinReason(e.target.value)}
                  placeholder="Contoh: Program cuci gudang / kontrak strategis principal"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-semibold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                  PIN OWNER / SUPER ADMIN *
                </label>
                <input
                  type="password"
                  required
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="Masukkan PIN Owner (1234) atau Super Admin Root"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono text-center tracking-widest text-base font-black text-white [body.light-theme_&]:text-slate-900"
                />
                <div className="flex items-center justify-between mt-1 text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-700">
                  <span>PIN Owner Default: 1234</span>
                  <button
                    type="button"
                    onClick={() => setPinInput('1234')}
                    className="text-cyan-400 [body.light-theme_&]:text-cyan-800 font-black hover:underline cursor-pointer"
                  >
                    Isi PIN Owner
                  </button>
                </div>
              </div>

              {pinError && (
                <div className="p-2 rounded-lg bg-rose-600 text-white font-bold text-[11px]">
                  {pinError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPinModalContext(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 [body.light-theme_&]:bg-slate-200 [body.light-theme_&]:text-slate-900 font-bold cursor-pointer"
                >
                  Batalkan
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Otorisasi &amp; Audit Log</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

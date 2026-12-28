import React, { useState, useEffect, useMemo } from 'react';
import {
  ProductMasterItem,
  KasirTransaction,
  PosCartItem,
} from '../../types';
import {
  DistPromoScheme,
  DistPrincipalClaim,
  PromoRuleType,
  PromoDiscountUnit,
  PromoStackingMode,
  PromoFundedBy,
  PromoQtyTier,
  PrincipalClaimStatus,
  BasketEvalItem,
  loadDistPromosFromStore,
  saveDistPromoToStore,
  toggleDistPromoStatus,
  loadPrincipalClaimsFromStore,
  updatePrincipalClaimStatus,
  evaluateTradePromosForBasket,
  issuePrincipalClaimsForInvoice,
  DIST_PROMOS_UPDATED_EVENT,
  DIST_CLAIMS_UPDATED_EVENT,
} from '../../services/tradePromoStore';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  Tags,
  Plus,
  CheckCircle2,
  Gift,
  Layers,
  ShieldCheck,
  Calendar,
  Coins,
  Building2,
  Sparkles,
  Play,
  Receipt,
  Check,
  X,
  Edit3,
  Power,
  Trash2,
  AlertCircle,
  TrendingUp,
} from 'lucide-react';

interface TradePromoEnginePanelProps {
  products: ProductMasterItem[];
  invoices: KasirTransaction[];
  onNotify?: (msg: string) => void;
}

type PromoSubTab = 'schemes' | 'claims' | 'simulator';

const RULE_LABELS: Record<PromoRuleType, string> = {
  DIRECT_SKU: 'Direct SKU Discount',
  QTY_TIERED: 'Quantity Tiered',
  BUY_X_GET_Y: 'Buy X Get Y',
  BASKET_VALUE: 'Basket Value Discount',
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const addDaysIso = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export const TradePromoEnginePanel: React.FC<TradePromoEnginePanelProps> = ({
  products,
  invoices,
  onNotify,
}) => {
  const { dispatch, state } = useOmniFlow();

  const [subTab, setSubTab] = useState<PromoSubTab>('schemes');
  const [promos, setPromos] = useState<DistPromoScheme[]>([]);
  const [claims, setClaims] = useState<DistPrincipalClaim[]>([]);
  const [ruleFilter, setRuleFilter] = useState<'ALL' | PromoRuleType>('ALL');
  const [fundingFilter, setFundingFilter] = useState<'ALL' | PromoFundedBy>('ALL');
  const [claimStatusFilter, setClaimStatusFilter] = useState<'ALL' | PrincipalClaimStatus>('ALL');

  // Create / Edit Form Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formRuleType, setFormRuleType] = useState<PromoRuleType>('DIRECT_SKU');
  const [formDiscountUnit, setFormDiscountUnit] = useState<PromoDiscountUnit>('PERCENT');
  const [formDiscountValue, setFormDiscountValue] = useState<number>(5);
  const [formTargetProductId, setFormTargetProductId] = useState<string>(products[0]?.id || '');
  const [formQtyTiers, setFormQtyTiers] = useState<PromoQtyTier[]>([
    { id: 'T1', minQty: 10, discountUnit: 'FIXED_RP', discountValue: 500 },
    { id: 'T2', minQty: 25, discountUnit: 'PERCENT', discountValue: 5 },
  ]);
  const [formBuyQty, setFormBuyQty] = useState<number>(10);
  const [formGetQty, setFormGetQty] = useState<number>(1);
  const [formBonusSameSku, setFormBonusSameSku] = useState<boolean>(true);
  const [formBonusProductId, setFormBonusProductId] = useState<string>(products[1]?.id || products[0]?.id || '');
  const [formMinBasketValue, setFormMinBasketValue] = useState<number>(2500000);
  const [formStartDate, setFormStartDate] = useState<string>(todayIso());
  const [formEndDate, setFormEndDate] = useState<string>(addDaysIso(30));
  const [formBudgetCap, setFormBudgetCap] = useState<number>(10000000);
  const [formStackingMode, setFormStackingMode] = useState<PromoStackingMode>('STACKABLE');
  const [formPriority, setFormPriority] = useState<number>(1);
  const [formFundedBy, setFormFundedBy] = useState<PromoFundedBy>('PRINCIPAL');
  const [formPrincipalName, setFormPrincipalName] = useState<string>('');
  const [formPrincipalSharePct, setFormPrincipalSharePct] = useState<number>(50);

  // Simulator State
  const [simCustomerName, setSimCustomerName] = useState<string>(
    state.customers.find((c) => c.type === 'B2B')?.name || ''
  );
  const [simBasket, setSimBasket] = useState<BasketEvalItem[]>(() => {
    const aqua = products.find((p) => p.id === 'PRD-01') || products[0];
    const bimoli = products.find((p) => p.id === 'PRD-AGN-001');
    const indomie = products.find((p) => p.id === 'PRD-F05');
    const seed: BasketEvalItem[] = [];
    if (aqua) {
      const price = aqua.pricePangkalan || aqua.b2bPrice || 18500;
      seed.push({ productId: aqua.id, name: aqua.name, qty: 30, unitPrice: price, subtotal: 30 * price });
    }
    if (bimoli) {
      const price = bimoli.pricePangkalan || bimoli.b2bPrice || 214000;
      seed.push({ productId: bimoli.id, name: bimoli.name, qty: 5, unitPrice: price, subtotal: 5 * price });
    }
    if (indomie) {
      const price = indomie.pricePangkalan || indomie.b2bPrice || 116000;
      seed.push({ productId: indomie.id, name: indomie.name, qty: 10, unitPrice: price, subtotal: 10 * price });
    }
    return seed;
  });
  const [simSelectedSkuId, setSimSelectedSkuId] = useState<string>(products[0]?.id || '');
  const [simAddQty, setSimAddQty] = useState<number>(10);
  const [simEvalDate, setSimEvalDate] = useState<string>(todayIso());
  const [isIssuingSimInvoice, setIsIssuingSimInvoice] = useState<boolean>(false);

  const refreshAll = async () => {
    const [loadedPromos, loadedClaims] = await Promise.all([
      loadDistPromosFromStore(),
      loadPrincipalClaimsFromStore(),
    ]);
    setPromos(loadedPromos);
    setClaims(loadedClaims);
  };

  useEffect(() => {
    void refreshAll();
    const handleRefreshPromos = () => void loadDistPromosFromStore().then(setPromos);
    const handleRefreshClaims = () => void loadPrincipalClaimsFromStore().then(setClaims);
    window.addEventListener(DIST_PROMOS_UPDATED_EVENT, handleRefreshPromos);
    window.addEventListener(DIST_CLAIMS_UPDATED_EVENT, handleRefreshClaims);
    return () => {
      window.removeEventListener(DIST_PROMOS_UPDATED_EVENT, handleRefreshPromos);
      window.removeEventListener(DIST_CLAIMS_UPDATED_EVENT, handleRefreshClaims);
    };
  }, []);

  // KPI Metrics
  const kpis = useMemo(() => {
    const today = todayIso();
    const activeCount = promos.filter(
      (p) => p.isActive && (!p.startDate || today >= p.startDate) && (!p.endDate || today <= p.endDate)
    ).length;
    const principalPromoCount = promos.filter((p) => p.funded_by === 'PRINCIPAL' && p.isActive).length;
    const totalBudgetCap = promos.reduce((s, p) => s + (p.budgetCap || 0), 0);
    const totalBudgetUsed = promos.reduce((s, p) => s + (p.budgetUsed || 0), 0);
    const totalRemainingCap = Math.max(0, totalBudgetCap - totalBudgetUsed);
    const totalClaimRp = claims.reduce((s, c) => s + (c.claim_amount || 0), 0);
    const outstandingClaimRp = claims
      .filter((c) => c.status !== 'Settled')
      .reduce((s, c) => s + (c.claim_amount || 0), 0);
    const settledClaimRp = claims
      .filter((c) => c.status === 'Settled')
      .reduce((s, c) => s + (c.claim_amount || 0), 0);

    return {
      activeCount,
      principalPromoCount,
      totalBudgetCap,
      totalBudgetUsed,
      totalRemainingCap,
      totalClaimRp,
      outstandingClaimRp,
      settledClaimRp,
    };
  }, [promos, claims]);

  const filteredPromos = useMemo(() => {
    return promos.filter((p) => {
      if (ruleFilter !== 'ALL' && p.ruleType !== ruleFilter) return false;
      if (fundingFilter !== 'ALL' && p.funded_by !== fundingFilter) return false;
      return true;
    });
  }, [promos, ruleFilter, fundingFilter]);

  const filteredClaims = useMemo(() => {
    return claims.filter((c) => claimStatusFilter === 'ALL' || c.status === claimStatusFilter);
  }, [claims, claimStatusFilter]);

  const principalBalances = useMemo(() => {
    const map = new Map<string, { total: number; outstanding: number; settled: number; count: number }>();
    claims.forEach((c) => {
      const curr = map.get(c.principal_name) || { total: 0, outstanding: 0, settled: 0, count: 0 };
      curr.total += c.claim_amount;
      curr.count += 1;
      if (c.status === 'Settled') curr.settled += c.claim_amount;
      else curr.outstanding += c.claim_amount;
      map.set(c.principal_name, curr);
    });
    return Array.from(map.entries()).map(([principal, stat]) => ({ principal, ...stat }));
  }, [claims]);

  const simEvaluation = useMemo(() => {
    return evaluateTradePromosForBasket(simBasket, promos, products, simEvalDate);
  }, [simBasket, promos, products, simEvalDate]);

  const openCreateModal = () => {
    const defaultProd = products[0];
    setEditingId(null);
    setFormCode(`PROMO-${Date.now().toString().slice(-4)}`);
    setFormName('');
    setFormDesc('');
    setFormRuleType('DIRECT_SKU');
    setFormDiscountUnit('PERCENT');
    setFormDiscountValue(5);
    setFormTargetProductId(defaultProd?.id || '');
    setFormQtyTiers([
      { id: 'T1', minQty: 10, discountUnit: 'FIXED_RP', discountValue: 500 },
      { id: 'T2', minQty: 25, discountUnit: 'PERCENT', discountValue: 5 },
    ]);
    setFormBuyQty(10);
    setFormGetQty(1);
    setFormBonusSameSku(true);
    setFormBonusProductId(products[1]?.id || defaultProd?.id || '');
    setFormMinBasketValue(2500000);
    setFormStartDate(todayIso());
    setFormEndDate(addDaysIso(30));
    setFormBudgetCap(10000000);
    setFormStackingMode('STACKABLE');
    setFormPriority(1);
    setFormFundedBy('PRINCIPAL');
    setFormPrincipalName(defaultProd?.supplier || '');
    setFormPrincipalSharePct(50);
    setIsFormOpen(true);
  };

  const openEditModal = (p: DistPromoScheme) => {
    setEditingId(p.id);
    setFormCode(p.code);
    setFormName(p.name);
    setFormDesc(p.description || '');
    setFormRuleType(p.ruleType);
    setFormDiscountUnit(p.discountUnit);
    setFormDiscountValue(p.discountValue);
    setFormTargetProductId(p.targetProductId || products[0]?.id || '');
    setFormQtyTiers(
      p.qtyTiers && p.qtyTiers.length > 0
        ? p.qtyTiers
        : [{ id: 'T1', minQty: 10, discountUnit: 'FIXED_RP', discountValue: 500 }]
    );
    setFormBuyQty(p.buyQty || 10);
    setFormGetQty(p.getQty || 1);
    setFormBonusSameSku(p.bonusSameSku ?? true);
    setFormBonusProductId(p.bonusProductId || products[0]?.id || '');
    setFormMinBasketValue(p.minBasketValue || 2500000);
    setFormStartDate(p.startDate || todayIso());
    setFormEndDate(p.endDate || addDaysIso(30));
    setFormBudgetCap(p.budgetCap || 10000000);
    setFormStackingMode(p.stackingMode);
    setFormPriority(p.priority || 1);
    setFormFundedBy(p.funded_by);
    setFormPrincipalName(p.principalName || '');
    setFormPrincipalSharePct(p.principalSharePct ?? 50);
    setIsFormOpen(true);
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCode.trim() || !formName.trim()) return;
    const targetProd = products.find((p) => p.id === formTargetProductId);
    const bonusProd = formBonusSameSku
      ? targetProd
      : products.find((p) => p.id === formBonusProductId);

    const existing = editingId ? promos.find((p) => p.id === editingId) : undefined;
    const payload: DistPromoScheme = {
      id: editingId || `PRM-${Date.now().toString().slice(-6)}`,
      code: formCode.trim().toUpperCase(),
      name: formName.trim(),
      description: formDesc.trim(),
      ruleType: formRuleType,
      discountUnit: formDiscountUnit,
      discountValue: Number(formDiscountValue) || 0,
      discount_percent: formDiscountUnit === 'PERCENT' ? Number(formDiscountValue) || 0 : 0,
      min_purchase:
        formRuleType === 'BASKET_VALUE'
          ? Number(formMinBasketValue) || 0
          : formRuleType === 'BUY_X_GET_Y'
          ? Number(formBuyQty) || 1
          : 1,
      targetProductId: formRuleType !== 'BASKET_VALUE' ? formTargetProductId : undefined,
      targetProductName: formRuleType !== 'BASKET_VALUE' ? targetProd?.name : undefined,
      qtyTiers: formRuleType === 'QTY_TIERED' ? formQtyTiers : undefined,
      buyQty: formRuleType === 'BUY_X_GET_Y' ? Number(formBuyQty) || 1 : undefined,
      getQty: formRuleType === 'BUY_X_GET_Y' ? Number(formGetQty) || 1 : undefined,
      bonusSameSku: formRuleType === 'BUY_X_GET_Y' ? formBonusSameSku : undefined,
      bonusProductId: formRuleType === 'BUY_X_GET_Y' ? bonusProd?.id : undefined,
      bonusProductName: formRuleType === 'BUY_X_GET_Y' ? bonusProd?.name : undefined,
      minBasketValue: formRuleType === 'BASKET_VALUE' ? Number(formMinBasketValue) || 0 : undefined,
      startDate: formStartDate,
      endDate: formEndDate,
      budgetCap: Number(formBudgetCap) || 0,
      budgetUsed: existing?.budgetUsed || 0,
      stackingMode: formStackingMode,
      priority: Number(formPriority) || 1,
      funded_by: formFundedBy,
      principalName:
        formFundedBy === 'DISTRIBUTOR'
          ? 'Internal Distributor'
          : formPrincipalName.trim() || targetProd?.supplier || 'Principal Pabrik Terdaftar',
      principalSharePct:
        formFundedBy === 'PRINCIPAL' ? 100 : formFundedBy === 'DISTRIBUTOR' ? 0 : formPrincipalSharePct,
      isActive: existing ? existing.isActive : true,
      created_at: existing?.created_at || new Date().toISOString(),
    };

    const updated = await saveDistPromoToStore(payload);
    setPromos(updated);
    setIsFormOpen(false);
    onNotify?.(`✓ Skema Promo "${payload.code}" tersimpan ke dist_promo_schemes!`);
  };

  const handleTogglePromo = async (promoId: string) => {
    const updated = await toggleDistPromoStatus(promoId);
    setPromos(updated);
    onNotify?.('✓ Status aktif skema promo diperbarui.');
  };

  const handleAddSimSku = () => {
    const prod = products.find((p) => p.id === simSelectedSkuId);
    if (!prod || simAddQty <= 0) return;
    const price = prod.pricePangkalan || prod.b2bPrice || prod.priceToko || 20000;
    setSimBasket((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        return prev.map((i, k) =>
          k === idx
            ? { ...i, qty: i.qty + simAddQty, subtotal: (i.qty + simAddQty) * i.unitPrice }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          qty: simAddQty,
          unitPrice: price,
          subtotal: simAddQty * price,
        },
      ];
    });
  };

  const handleUpdateSimQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setSimBasket((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setSimBasket((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, qty, subtotal: qty * i.unitPrice } : i))
    );
  };

  const handleIssueSimulatedInvoice = async () => {
    if (simBasket.length === 0 || isIssuingSimInvoice) return;
    setIsIssuingSimInvoice(true);
    try {
      const trxId = `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      const cartItems: PosCartItem[] = simBasket.map((it) => {
        const prod = products.find((p) => p.id === it.productId);
        return {
          id: `sim-${it.productId}`,
          productId: it.productId,
          name: it.name,
          category: prod?.category || 'Distribusi B2B',
          parentCategory: prod?.parentCategory,
          unit: prod?.unit || 'Karton',
          unitPrice: it.unitPrice,
          qty: it.qty,
          subtotal: it.subtotal,
        };
      });

      const appliedCodes = simEvaluation.appliedPromos.map((a) => a.promo.code).join(' + ');
      const newTx: KasirTransaction = {
        id: trxId,
        customerName: simCustomerName,
        customerType: 'Outlet B2B Mitra',
        items: simBasket.map((i) => `${i.qty} ${i.name}`).join(', '),
        totalAmount: simEvaluation.finalNetTotalRp,
        subtotal: simEvaluation.subtotalRp,
        discountAmount: simEvaluation.totalDiscountRp,
        discountLabel: appliedCodes || undefined,
        paymentMethod: 'Transfer / Tempo B2B',
        paymentStatus: 'Tempo / Hutang',
        time: `${new Date().getHours().toString().padStart(2, '0')}:${new Date().getMinutes().toString().padStart(2, '0')} WITA`,
        timestamp: Date.now(),
        deliveryType: 'armada',
        cartItems,
        notes: appliedCodes ? `Trade Promo Applied: ${appliedCodes}` : undefined,
      };

      // Persist claims & update promo budget before dispatching so idempotent watcher won't duplicate
      const { createdClaims } = await issuePrincipalClaimsForInvoice({
        invoice: newTx,
        products,
        preEvaluated: simEvaluation,
        actor: 'Manager Trade Promo Engine',
      });

      dispatch({
        type: 'COMPLETE_KASIR_TRANSACTION',
        payload: {
          trxId,
          customerName: simCustomerName,
          customerType: 'Outlet B2B Mitra',
          cart: cartItems,
          paymentMethod: 'Transfer B2B',
          grandTotal: simEvaluation.finalNetTotalRp,
          subtotal: simEvaluation.subtotalRp,
          discountAmount: simEvaluation.totalDiscountRp,
          discountLabel: appliedCodes || undefined,
          deliveryType: 'pickup',
          notes: newTx.notes,
        },
      });

      await refreshAll();
      setSubTab('claims');
      onNotify?.(
        createdClaims.length > 0
          ? `✓ Faktur #${trxId} terbit! ${createdClaims.length} Piutang Klaim Prinsipal (Rp ${simEvaluation.totalPrincipalClaimRp.toLocaleString('id-ID')}) otomatis tercatat di dist_principal_claims.`
          : `✓ Faktur #${trxId} terbit dengan diskon Rp ${simEvaluation.totalDiscountRp.toLocaleString('id-ID')}.`
      );
    } finally {
      setIsIssuingSimInvoice(false);
    }
  };

  const handleUpdateClaimStatus = async (claimId: string, status: PrincipalClaimStatus) => {
    const updated = await updatePrincipalClaimStatus(claimId, status, 'Executive Manager');
    setClaims(updated);
    onNotify?.(`✓ Klaim ${claimId} diperbarui ke status ${status}.`);
  };

  return (
    <div className="space-y-3">
      {/* Header Banner */}
      <div className="glass-panel p-3.5 rounded-xl border border-cyan-500/40 bg-slate-900/95 [body.light-theme_&]:bg-white [body.light-theme_&]:border-cyan-500 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 [body.light-theme_&]:bg-cyan-50 border border-cyan-400/50 [body.light-theme_&]:border-cyan-500 flex items-center justify-center text-cyan-400 [body.light-theme_&]:text-cyan-700">
            <Tags className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 uppercase tracking-wide">
                Trade Promotion Engine &amp; Klaim Prinsipal
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-extrabold bg-purple-500/20 text-purple-200 border border-purple-400/50 [body.light-theme_&]:bg-purple-50 [body.light-theme_&]:text-purple-900 [body.light-theme_&]:border-purple-500">
                dist_promo_schemes
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-extrabold bg-amber-500/20 text-amber-200 border border-amber-400/50 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900 [body.light-theme_&]:border-amber-500">
                dist_principal_claims
              </span>
            </div>
            <p className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-800 [body.light-theme_&]:font-semibold mt-0.5">
              Direct SKU, Qty Tiered, Buy X Get Y (Same/Cross SKU), Basket Value, Budget Cap, Exclusive/Stackable &amp; Auto-Claim Prinsipal saat faktur terbit.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Skema Promo Baru</span>
        </button>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-cyan-400/75 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-800 block">
            Skema Promo Aktif
          </span>
          <div className="text-lg font-black font-mono text-cyan-400 [body.light-theme_&]:text-slate-900 mt-0.5">
            {kpis.activeCount} / {promos.length} Skema
          </div>
          <span className="text-[10px] text-purple-300 [body.light-theme_&]:text-purple-900 [body.light-theme_&]:font-bold block mt-0.5">
            {kpis.principalPromoCount} Promo Didanai Prinsipal
          </span>
        </div>

        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-emerald-400/75 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-800 block">
            Sisa Budget Cap Promo
          </span>
          <div className="text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-slate-900 mt-0.5">
            Rp {kpis.totalRemainingCap.toLocaleString('id-ID')}
          </div>
          <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-800 [body.light-theme_&]:font-semibold block mt-0.5">
            Terpakai: Rp {kpis.totalBudgetUsed.toLocaleString('id-ID')}
          </span>
        </div>

        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-amber-400/75 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-800 block">
            Piutang Klaim Prinsipal (Outstanding)
          </span>
          <div className="text-lg font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-900 mt-0.5">
            Rp {kpis.outstandingClaimRp.toLocaleString('id-ID')}
          </div>
          <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-800 [body.light-theme_&]:font-semibold block mt-0.5">
            {claims.filter((c) => c.status !== 'Settled').length} Dokumen Klaim Terbuka
          </span>
        </div>

        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-purple-400/75 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-800 block">
            Total Klaim Prinsipal Tercatat
          </span>
          <div className="text-lg font-black font-mono text-purple-300 [body.light-theme_&]:text-purple-900 mt-0.5">
            Rp {kpis.totalClaimRp.toLocaleString('id-ID')}
          </div>
          <span className="text-[10px] text-emerald-400 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:font-bold block mt-0.5">
            Settled: Rp {kpis.settledClaimRp.toLocaleString('id-ID')}
          </span>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-100 border border-slate-800 [body.light-theme_&]:border-slate-300">
        <button
          type="button"
          onClick={() => setSubTab('schemes')}
          className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            subTab === 'schemes'
              ? 'bg-cyan-600 text-white shadow-md'
              : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-800 [body.light-theme_&]:hover:text-slate-950'
          }`}
        >
          <Tags className="w-3.5 h-3.5" />
          <span>1. Daftar Aturan Promo ({promos.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('simulator')}
          className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            subTab === 'simulator'
              ? 'bg-purple-600 text-white shadow-md'
              : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-800 [body.light-theme_&]:hover:text-slate-950'
          }`}
        >
          <Play className="w-3.5 h-3.5" />
          <span>2. Simulasi Rule &amp; Terbit Faktur</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('claims')}
          className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            subTab === 'claims'
              ? 'bg-amber-600 text-white shadow-md'
              : 'text-slate-300 hover:text-white [body.light-theme_&]:text-slate-800 [body.light-theme_&]:hover:text-slate-950'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>3. Piutang Klaim Prinsipal ({claims.length})</span>
        </button>
      </div>

      {/* ====================================================================
          SUB-TAB 1: DAFTAR SKEMA PROMO (dist_promo_schemes)
          ==================================================================== */}
      {subTab === 'schemes' && (
        <div className="space-y-3">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-300">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'DIRECT_SKU', 'QTY_TIERED', 'BUY_X_GET_Y', 'BASKET_VALUE'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRuleFilter(r)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                    ruleFilter === r
                      ? 'bg-cyan-600 text-white border-cyan-500 shadow-xs'
                      : 'bg-slate-950 text-slate-300 border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300'
                  }`}
                >
                  {r === 'ALL' ? 'Semua Tipe Rule' : RULE_LABELS[r]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {(['ALL', 'PRINCIPAL', 'DISTRIBUTOR', 'SHARED'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFundingFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                    fundingFilter === f
                      ? 'bg-purple-600 text-white border-purple-500 shadow-xs'
                      : 'bg-slate-950 text-slate-300 border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300'
                  }`}
                >
                  {f === 'ALL' ? 'Semua Sumber Dana' : f}
                </button>
              ))}
            </div>
          </div>

          {/* Promo Cards Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {filteredPromos.map((promo) => {
              const usedAndReserved = (promo.budgetUsed || 0) + (promo.budgetReserved || 0);
              const budgetPct = promo.budgetCap > 0 ? Math.min(100, Math.round((usedAndReserved / promo.budgetCap) * 100)) : 0;
              const remainingBudget = Math.max(0, promo.budgetCap - usedAndReserved);
              const today = todayIso();
              const isWithinWindow =
                (!promo.startDate || today >= promo.startDate) &&
                (!promo.endDate || today <= promo.endDate);

              return (
                <div
                  key={promo.id}
                  className={`glass-panel p-3.5 rounded-xl border transition-all [body.light-theme_&]:bg-white shadow-sm ${
                    promo.isActive
                      ? 'border-cyan-500/40 [body.light-theme_&]:border-cyan-400/75'
                      : 'border-slate-800 [body.light-theme_&]:border-slate-300 opacity-75'
                  }`}
                >
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-950 text-cyan-300 border border-cyan-500/40 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border-cyan-500 font-mono text-[10px] font-black">
                          {promo.code}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-blue-500/20 text-blue-200 border border-blue-400/40 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:text-blue-900 [body.light-theme_&]:border-blue-400">
                          {RULE_LABELS[promo.ruleType]}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                            promo.funded_by === 'PRINCIPAL'
                              ? 'bg-purple-500/20 text-purple-200 border-purple-400/50 [body.light-theme_&]:bg-purple-50 [body.light-theme_&]:text-purple-900 [body.light-theme_&]:border-purple-500'
                              : promo.funded_by === 'SHARED'
                              ? 'bg-amber-500/20 text-amber-200 border-amber-400/50 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900 [body.light-theme_&]:border-amber-500'
                              : 'bg-slate-800 text-slate-200 border-slate-600 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-400'
                          }`}
                        >
                          funded_by: {promo.funded_by}
                          {promo.funded_by === 'SHARED' ? ` (${promo.principalSharePct}%)` : ''}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                        {promo.name}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(promo)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800 [body.light-theme_&]:border [body.light-theme_&]:border-cyan-300 cursor-pointer"
                        title="Edit skema promo"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePromo(promo.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer flex items-center gap-1 border ${
                          promo.isActive
                            ? 'bg-emerald-600 text-white border-emerald-500'
                            : 'bg-slate-800 text-slate-300 border-slate-700 [body.light-theme_&]:bg-slate-200 [body.light-theme_&]:text-slate-900'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{promo.isActive ? 'AKTIF' : 'PAUSED'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Rule Mechanics Box */}
                  <div className="mt-2.5 p-2.5 rounded-lg bg-slate-950/80 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 text-[11px] space-y-1">
                    {promo.ruleType === 'DIRECT_SKU' && (
                      <div className="text-slate-200 [body.light-theme_&]:text-slate-900 font-semibold">
                        SKU Target: <strong className="text-cyan-300 [body.light-theme_&]:text-cyan-900">{promo.targetProductName}</strong> — Potongan{' '}
                        <strong className="text-emerald-300 [body.light-theme_&]:text-emerald-900">
                          {promo.discountUnit === 'PERCENT' ? `${promo.discountValue}%` : `Rp ${promo.discountValue.toLocaleString('id-ID')}/unit`}
                        </strong>
                      </div>
                    )}

                    {promo.ruleType === 'QTY_TIERED' && (
                      <div className="space-y-1">
                        <div className="text-slate-200 [body.light-theme_&]:text-slate-900 font-semibold">
                          SKU Target: <strong className="text-cyan-300 [body.light-theme_&]:text-cyan-900">{promo.targetProductName}</strong>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {promo.qtyTiers?.map((t) => (
                            <span
                              key={t.id}
                              className="px-2 py-0.5 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono text-[10px] font-bold text-emerald-300 [body.light-theme_&]:text-emerald-900"
                            >
                              Min {t.minQty} {'->'} {t.discountUnit === 'PERCENT' ? `${t.discountValue}%` : `Rp ${t.discountValue.toLocaleString('id-ID')}/unit`}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {promo.ruleType === 'BUY_X_GET_Y' && (
                      <div className="text-slate-200 [body.light-theme_&]:text-slate-900 font-semibold">
                        Beli <strong className="text-cyan-300 [body.light-theme_&]:text-cyan-900">{promo.buyQty}x {promo.targetProductName}</strong>{' '}
                        {'->'} Gratis{' '}
                        <strong className="text-emerald-300 [body.light-theme_&]:text-emerald-900">
                          {promo.getQty}x {promo.bonusProductName}
                        </strong>{' '}
                        <span className="text-[10px] font-mono text-amber-300 [body.light-theme_&]:text-amber-900">
                          ({promo.bonusSameSku ? 'Same SKU' : 'Cross SKU'})
                        </span>
                      </div>
                    )}

                    {promo.ruleType === 'BASKET_VALUE' && (
                      <div className="text-slate-200 [body.light-theme_&]:text-slate-900 font-semibold">
                        Min Belanja Faktur: <strong className="text-cyan-300 [body.light-theme_&]:text-cyan-900">Rp {(promo.minBasketValue || 0).toLocaleString('id-ID')}</strong> — Potongan{' '}
                        <strong className="text-emerald-300 [body.light-theme_&]:text-emerald-900">
                          {promo.discountUnit === 'PERCENT' ? `${promo.discountValue}%` : `Rp ${promo.discountValue.toLocaleString('id-ID')}`}
                        </strong>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200 text-[10.5px]">
                      <span className="flex items-center gap-1 text-slate-300 [body.light-theme_&]:text-slate-800 font-semibold">
                        <Building2 className="w-3 h-3 text-purple-400 [body.light-theme_&]:text-purple-700" />
                        Principal: <strong>{promo.principalName || '-'}</strong>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono font-black ${
                          promo.stackingMode === 'EXCLUSIVE'
                            ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-900 [body.light-theme_&]:border-rose-400'
                            : 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border-emerald-400'
                        }`}
                      >
                        {promo.stackingMode} (Prioritas #{promo.priority})
                      </span>
                    </div>
                  </div>

                  {/* Validity Window & Budget Cap Bar */}
                  <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10.5px]">
                    <div className="flex items-center gap-1.5 text-slate-300 [body.light-theme_&]:text-slate-800 font-semibold">
                      <Calendar className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-700 shrink-0" />
                      <span>
                        {promo.startDate} s/d {promo.endDate}
                      </span>
                      {!isWithinWindow && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px] font-black">
                          EXPIRED
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-slate-300 [body.light-theme_&]:text-slate-800 font-bold">
                          Budget: {budgetPct}%
                          {(promo.budgetReserved || 0) > 0 && (
                            <span className="ml-1 text-amber-300 [body.light-theme_&]:text-amber-800">
                              (🔒 SO Rp {(promo.budgetReserved || 0).toLocaleString('id-ID')})
                            </span>
                          )}
                        </span>
                        <span className="text-emerald-300 [body.light-theme_&]:text-emerald-900 font-black">
                          Sisa Rp {remainingBudget.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 [body.light-theme_&]:bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            budgetPct >= 90 ? 'bg-rose-500' : budgetPct >= 65 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${budgetPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 2: SIMULASI EVALUASI RULE & TERBIT FAKTUR UJI
          ==================================================================== */}
      {subTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Left: Keranjang Simulasi */}
          <div className="lg:col-span-6 glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-cyan-400/75 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-purple-400 [body.light-theme_&]:text-purple-700" />
                <span>Simulasi Keranjang Order B2B</span>
              </h4>
              <input
                type="date"
                value={simEvalDate}
                onChange={(e) => setSimEvalDate(e.target.value)}
                className="px-2 py-1 rounded-lg bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-700 [body.light-theme_&]:border-slate-300 text-[11px] font-mono text-white [body.light-theme_&]:text-slate-900 font-bold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-7">
                <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                  Tambah SKU ke Simulasi
                </label>
                <select
                  value={simSelectedSkuId}
                  onChange={(e) => setSimSelectedSkuId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-xs font-bold text-white [body.light-theme_&]:text-slate-900"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Rp {(p.pricePangkalan || p.b2bPrice || 0).toLocaleString('id-ID')})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                  Qty
                </label>
                <input
                  type="number"
                  min={1}
                  value={simAddQty}
                  onChange={(e) => setSimAddQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-xs font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                />
              </div>
              <div className="sm:col-span-3 flex items-end">
                <button
                  type="button"
                  onClick={handleAddSimSku}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black cursor-pointer"
                >
                  + Tambah
                </button>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-800 block mb-1">
                Outlet Pelanggan Faktur Uji
              </label>
              <input
                type="text"
                value={simCustomerName}
                onChange={(e) => setSimCustomerName(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-xs font-bold text-white [body.light-theme_&]:text-slate-900"
              />
            </div>

            {/* Basket List */}
            <div className="divide-y divide-slate-800 [body.light-theme_&]:divide-slate-200 border border-slate-800 [body.light-theme_&]:border-slate-300 rounded-xl overflow-hidden bg-slate-950/60 [body.light-theme_&]:bg-slate-50">
              {simBasket.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400 [body.light-theme_&]:text-slate-700">
                  Keranjang simulasi kosong. Tambahkan SKU di atas untuk menguji aturan promo.
                </div>
              ) : (
                simBasket.map((it) => (
                  <div key={it.productId} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white [body.light-theme_&]:text-slate-900 truncate">
                        {it.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-700">
                        Rp {it.unitPrice.toLocaleString('id-ID')} / unit
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={0}
                        value={it.qty}
                        onChange={(e) => handleUpdateSimQty(it.productId, parseInt(e.target.value, 10) || 0)}
                        className="w-16 px-2 py-1 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono text-xs font-black text-right text-white [body.light-theme_&]:text-slate-900"
                      />
                      <span className="font-mono font-bold text-cyan-300 [body.light-theme_&]:text-slate-900 w-24 text-right">
                        Rp {it.subtotal.toLocaleString('id-ID')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateSimQty(it.productId, 0)}
                        className="p-1 text-rose-400 hover:text-rose-300 [body.light-theme_&]:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              disabled={simBasket.length === 0 || isIssuingSimInvoice}
              onClick={handleIssueSimulatedInvoice}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-black text-xs shadow-md cursor-pointer flex items-center justify-center gap-2 active:scale-95"
            >
              <Receipt className="w-4 h-4" />
              <span>
                {isIssuingSimInvoice
                  ? 'Menerbitkan Faktur & Klaim...'
                  : 'Terbitkan Faktur Resmi & Auto-Klaim Prinsipal'}
              </span>
            </button>
          </div>

          {/* Right: Live Evaluation Result */}
          <div className="lg:col-span-6 glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-purple-400/75 space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-400 [body.light-theme_&]:text-emerald-700" />
              <span>Hasil Kalkulasi Engine (Exclusive vs Stackable &amp; Budget Cap)</span>
            </h4>

            <div className="p-2.5 rounded-lg bg-purple-500/15 [body.light-theme_&]:bg-purple-50 border border-purple-400/40 [body.light-theme_&]:border-purple-400 text-[11px] font-bold text-purple-200 [body.light-theme_&]:text-purple-900">
              {simEvaluation.resolutionNote}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2 rounded-lg bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300">
                <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-700 block">
                  Subtotal Bruto
                </span>
                <span className="text-xs font-black font-mono text-white [body.light-theme_&]:text-slate-900">
                  Rp {simEvaluation.subtotalRp.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 [body.light-theme_&]:bg-emerald-50 border border-emerald-500/40 [body.light-theme_&]:border-emerald-400">
                <span className="text-[9.5px] font-bold text-emerald-300 [body.light-theme_&]:text-emerald-900 block">
                  Diskon Faktur
                </span>
                <span className="text-xs font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-900">
                  -Rp {simEvaluation.totalDiscountRp.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 [body.light-theme_&]:bg-amber-50 border border-amber-500/40 [body.light-theme_&]:border-amber-400">
                <span className="text-[9.5px] font-bold text-amber-300 [body.light-theme_&]:text-amber-900 block">
                  Auto-Klaim Prinsipal
                </span>
                <span className="text-xs font-black font-mono text-amber-300 [body.light-theme_&]:text-amber-900">
                  Rp {simEvaluation.totalPrincipalClaimRp.toLocaleString('id-ID')}
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-950 [body.light-theme_&]:bg-cyan-50 border border-cyan-500/40 [body.light-theme_&]:border-cyan-400">
                <span className="text-[9.5px] font-bold text-cyan-300 [body.light-theme_&]:text-cyan-900 block">
                  Net Faktur Tagih
                </span>
                <span className="text-xs font-black font-mono text-cyan-300 [body.light-theme_&]:text-slate-900">
                  Rp {simEvaluation.finalNetTotalRp.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Applied Promos */}
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-black uppercase text-emerald-300 [body.light-theme_&]:text-emerald-900">
                Promo Terpakai ({simEvaluation.appliedPromos.length})
              </div>
              {simEvaluation.appliedPromos.map((line) => (
                <div
                  key={line.promo.id}
                  className="p-2.5 rounded-lg bg-emerald-500/10 [body.light-theme_&]:bg-emerald-50 border border-emerald-500/40 [body.light-theme_&]:border-emerald-400 text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-white [body.light-theme_&]:text-slate-900">
                      {line.promo.code} • {line.promo.name}
                    </span>
                    <span className="font-mono font-black text-emerald-300 [body.light-theme_&]:text-emerald-900 shrink-0">
                      Rp {line.cappedBenefitRp.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="text-slate-300 [body.light-theme_&]:text-slate-800 font-semibold">
                    {line.ruleSummary}
                  </div>
                  {line.principalClaimRp > 0 && (
                    <div className="text-[10px] font-mono font-black text-amber-300 [body.light-theme_&]:text-amber-900">
                      &rarr; Otomatis membentuk dist_principal_claims Rp {line.principalClaimRp.toLocaleString('id-ID')} ke {line.promo.principalName}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Skipped Promos */}
            {simEvaluation.skippedPromos.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10.5px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-800">
                  Promo Tidak Terpakai / Terkalahkan ({simEvaluation.skippedPromos.length})
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {simEvaluation.skippedPromos.map((s) => (
                    <div
                      key={s.promo.id}
                      className="p-2 rounded-lg bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 text-[10.5px] flex items-center justify-between gap-2"
                    >
                      <span className="font-mono font-bold text-slate-300 [body.light-theme_&]:text-slate-900">
                        {s.promo.code}
                      </span>
                      <span className="text-slate-400 [body.light-theme_&]:text-slate-700 text-right">
                        {s.reason}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUB-TAB 3: PIUTANG KLAIM PRINSIPAL (dist_principal_claims)
          ==================================================================== */}
      {subTab === 'claims' && (
        <div className="space-y-3">
          {/* Summary per Principal */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {principalBalances.map((pb) => (
              <div
                key={pb.principal}
                className="glass-panel p-3 rounded-xl border border-purple-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-purple-400 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 truncate">
                    {pb.principal}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-200 [body.light-theme_&]:bg-purple-50 [body.light-theme_&]:text-purple-900 font-mono text-[10px] font-bold">
                    {pb.count} Klaim
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between font-mono">
                  <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700 font-bold">
                    Outstanding:
                  </span>
                  <span className="text-sm font-black text-amber-300 [body.light-theme_&]:text-amber-900">
                    Rp {pb.outstanding.toLocaleString('id-ID')}
                  </span>
                </div>
                <div className="flex items-baseline justify-between font-mono text-[10px] mt-0.5">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-700">Settled:</span>
                  <span className="text-emerald-400 [body.light-theme_&]:text-emerald-900 font-bold">
                    Rp {pb.settled.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Filter Claims */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-300">
            <div className="flex items-center gap-1.5">
              {(['ALL', 'Submitted', 'Verified', 'Settled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setClaimStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${
                    claimStatusFilter === st
                      ? 'bg-amber-600 text-white border-amber-500'
                      : 'bg-slate-950 text-slate-300 border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300'
                  }`}
                >
                  {st === 'ALL' ? 'Semua Status' : st}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono font-bold text-slate-300 [body.light-theme_&]:text-slate-800">
              Faktur Terdeteksi di Sesi: {invoices.length} Dokumen
            </span>
          </div>

          {/* Claims Ledger Table */}
          <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 overflow-hidden shadow-sm">
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-300 [body.light-theme_&]:text-slate-900 border-b border-slate-800 [body.light-theme_&]:border-slate-300">
                  <tr>
                    <th className="py-2.5 px-3">ID Klaim / Faktur</th>
                    <th className="py-2.5 px-3">Principal Pabrik</th>
                    <th className="py-2.5 px-3">Promo &amp; Outlet</th>
                    <th className="py-2.5 px-3 text-right">Nilai Klaim</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200">
                  {filteredClaims.map((clm) => (
                    <tr key={clm.id} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono">
                        <div className="font-black text-cyan-300 [body.light-theme_&]:text-slate-900 text-[11px]">
                          #{clm.invoiceId}
                        </div>
                        <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700">
                          {clm.id}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-white [body.light-theme_&]:text-slate-900">
                          {clm.principal_name}
                        </div>
                        <span className="text-[10px] font-mono text-purple-300 [body.light-theme_&]:text-purple-900 font-bold">
                          {clm.funded_by} • {RULE_LABELS[clm.promoRuleType]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900">
                          {clm.promoCode} — {clm.customerName}
                        </div>
                        <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-700 truncate max-w-xs">
                          {clm.notes || clm.promoName}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-amber-300 [body.light-theme_&]:text-slate-900">
                        Rp {clm.claim_amount.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                            clm.status === 'Settled'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 [body.light-theme_&]:border-emerald-500'
                              : clm.status === 'Verified'
                              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-900 [body.light-theme_&]:border-cyan-500'
                              : 'bg-amber-500/20 text-amber-200 border-amber-500/40 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900 [body.light-theme_&]:border-amber-500'
                          }`}
                        >
                          {clm.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {clm.status === 'Submitted' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateClaimStatus(clm.id, 'Verified')}
                              className="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-black cursor-pointer"
                            >
                              Verifikasi
                            </button>
                          )}
                          {clm.status !== 'Settled' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateClaimStatus(clm.id, 'Settled')}
                              className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span>Settle</span>
                            </button>
                          )}
                          {clm.status === 'Settled' && (
                            <span className="text-[10px] font-bold text-emerald-400 [body.light-theme_&]:text-emerald-900">
                              ✓ Lunas / Dipotong Nota
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL BUAT / EDIT SKEMA PROMO
          ==================================================================== */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border-2 border-cyan-500/60 shadow-2xl overflow-hidden my-auto">
            <div className="shrink-0 px-5 py-3.5 bg-slate-950 [body.light-theme_&]:bg-cyan-50 border-b border-slate-800 [body.light-theme_&]:border-cyan-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tags className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-700" />
                <h4 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 uppercase">
                  {editingId ? 'Edit Skema Trade Promo' : 'Buat Skema Trade Promo Baru'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePromo} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Kode Promo *
                  </label>
                  <input
                    type="text"
                    required
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="AQUA-Q4-PROMO"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Nama Program Promo *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Contoh: Subsidi Minyak Goreng Q4 Principal"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
              </div>

              {/* Rule Type & Stacking & Funding */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Tipe Aturan Promo *
                  </label>
                  <select
                    value={formRuleType}
                    onChange={(e) => setFormRuleType(e.target.value as PromoRuleType)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                  >
                    <option value="DIRECT_SKU">Direct SKU Discount (Rp / %)</option>
                    <option value="QTY_TIERED">Quantity Tiered Discount</option>
                    <option value="BUY_X_GET_Y">Buy X Get Y (Same / Cross SKU)</option>
                    <option value="BASKET_VALUE">Basket Value Discount</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Exclusive vs Stackable *
                  </label>
                  <select
                    value={formStackingMode}
                    onChange={(e) => setFormStackingMode(e.target.value as PromoStackingMode)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                  >
                    <option value="STACKABLE">STACKABLE (Bisa Digabung)</option>
                    <option value="EXCLUSIVE">EXCLUSIVE (Tidak Bisa Digabung)</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Didanai Oleh (funded_by) *
                  </label>
                  <select
                    value={formFundedBy}
                    onChange={(e) => setFormFundedBy(e.target.value as PromoFundedBy)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                  >
                    <option value="PRINCIPAL">PRINCIPAL (Auto-Claim Pabrik 100%)</option>
                    <option value="DISTRIBUTOR">DISTRIBUTOR (Internal Depo)</option>
                    <option value="SHARED">SHARED (Co-Funding % Prinsipal)</option>
                  </select>
                </div>
              </div>

              {/* Principal Details when PRINCIPAL or SHARED */}
              {formFundedBy !== 'DISTRIBUTOR' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-purple-500/10 [body.light-theme_&]:bg-purple-50 border border-purple-500/40">
                  <div className={formFundedBy === 'SHARED' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <label className="font-bold text-purple-200 [body.light-theme_&]:text-purple-900 block mb-1">
                      Nama Prinsipal Penanggung Klaim (dist_principal_claims) *
                    </label>
                    <input
                      type="text"
                      required
                      value={formPrincipalName}
                      onChange={(e) => setFormPrincipalName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-purple-400/50 font-bold text-white [body.light-theme_&]:text-slate-900"
                    />
                  </div>
                  {formFundedBy === 'SHARED' && (
                    <div>
                      <label className="font-bold text-purple-200 [body.light-theme_&]:text-purple-900 block mb-1">
                        Porsi Klaim Prinsipal (%)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={formPrincipalSharePct}
                        onChange={(e) => setFormPrincipalSharePct(Number(e.target.value) || 50)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-purple-400/50 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Target SKU for non-Basket rules */}
              {formRuleType !== 'BASKET_VALUE' && (
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Pilih SKU Produk Target *
                  </label>
                  <select
                    value={formTargetProductId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setFormTargetProductId(id);
                      const prod = products.find((p) => p.id === id);
                      if (prod?.supplier && formFundedBy !== 'DISTRIBUTOR') {
                        setFormPrincipalName(prod.supplier);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        [{p.sku || p.id}] {p.name} — Principal: {p.supplier}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Rule Specific Inputs */}
              {(formRuleType === 'DIRECT_SKU' || formRuleType === 'BASKET_VALUE') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300">
                  {formRuleType === 'BASKET_VALUE' && (
                    <div>
                      <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                        Minimal Nilai Basket (Rp)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={formMinBasketValue}
                        onChange={(e) => setFormMinBasketValue(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                      />
                    </div>
                  )}
                  <div>
                    <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                      Satuan Diskon
                    </label>
                    <select
                      value={formDiscountUnit}
                      onChange={(e) => setFormDiscountUnit(e.target.value as PromoDiscountUnit)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                    >
                      <option value="PERCENT">Persentase (%)</option>
                      <option value="FIXED_RP">Nominal Tetap (Rp)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                      Nilai Diskon ({formDiscountUnit === 'PERCENT' ? '%' : 'Rp'})
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={formDiscountValue}
                      onChange={(e) => setFormDiscountValue(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                    />
                  </div>
                </div>
              )}

              {formRuleType === 'QTY_TIERED' && (
                <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-white [body.light-theme_&]:text-slate-900">
                      Tingkatan Diskon Kuantitas (Quantity Tiers)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormQtyTiers((prev) => [
                          ...prev,
                          {
                            id: `T-${Date.now()}`,
                            minQty: (prev[prev.length - 1]?.minQty || 10) + 15,
                            discountUnit: 'PERCENT',
                            discountValue: 5,
                          },
                        ])
                      }
                      className="px-2 py-1 rounded bg-cyan-600 text-white text-[10px] font-black cursor-pointer"
                    >
                      + Tambah Tier
                    </button>
                  </div>
                  {formQtyTiers.map((tier, idx) => (
                    <div key={tier.id} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-4">
                        <input
                          type="number"
                          min={1}
                          value={tier.minQty}
                          onChange={(e) =>
                            setFormQtyTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, minQty: Number(e.target.value) || 1 } : t))
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                          placeholder="Min Qty"
                        />
                      </div>
                      <div className="col-span-4">
                        <select
                          value={tier.discountUnit}
                          onChange={(e) =>
                            setFormQtyTiers((prev) =>
                              prev.map((t, i) =>
                                i === idx ? { ...t, discountUnit: e.target.value as PromoDiscountUnit } : t
                              )
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                        >
                          <option value="FIXED_RP">Rp / Unit</option>
                          <option value="PERCENT">% Diskon</option>
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min={1}
                          value={tier.discountValue}
                          onChange={(e) =>
                            setFormQtyTiers((prev) =>
                              prev.map((t, i) =>
                                i === idx ? { ...t, discountValue: Number(e.target.value) || 0 } : t
                              )
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        {formQtyTiers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setFormQtyTiers((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {formRuleType === 'BUY_X_GET_Y' && (
                <div className="p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                        Beli (Qty X)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={formBuyQty}
                        onChange={(e) => setFormBuyQty(Number(e.target.value) || 1)}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                        Gratis (Qty Y)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={formGetQty}
                        onChange={(e) => setFormGetQty(Number(e.target.value) || 1)}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                        Jenis Bonus SKU
                      </label>
                      <select
                        value={formBonusSameSku ? 'SAME' : 'CROSS'}
                        onChange={(e) => setFormBonusSameSku(e.target.value === 'SAME')}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                      >
                        <option value="SAME">Same SKU (Barang Sama)</option>
                        <option value="CROSS">Cross SKU (Barang Lain)</option>
                      </select>
                    </div>
                  </div>
                  {!formBonusSameSku && (
                    <div>
                      <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                        SKU Hadiah (Cross SKU)
                      </label>
                      <select
                        value={formBonusProductId}
                        onChange={(e) => setFormBonusProductId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-bold text-white [body.light-theme_&]:text-slate-900"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            [{p.sku || p.id}] {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Validity Window, Budget Cap, Priority */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Mulai Berlaku
                  </label>
                  <input
                    type="date"
                    required
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Berakhir Pada
                  </label>
                  <input
                    type="date"
                    required
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Budget Cap (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={formBudgetCap}
                    onChange={(e) => setFormBudgetCap(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-200 [body.light-theme_&]:text-slate-900 block mb-1">
                    Prioritas Rule
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={formPriority}
                    onChange={(e) => setFormPriority(Number(e.target.value) || 1)}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 font-mono font-bold text-white [body.light-theme_&]:text-slate-900"
                  />
                </div>
              </div>

              </div>

              <div className="shrink-0 px-5 py-3 bg-slate-950 [body.light-theme_&]:bg-slate-50 flex items-center justify-end gap-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 [body.light-theme_&]:bg-slate-200 [body.light-theme_&]:text-slate-900 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Simpan ke dist_promo_schemes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

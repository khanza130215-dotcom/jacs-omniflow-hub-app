import {
  CustomerMasterItem,
  EmployeeItem,
  KasirTransaction,
  OrderItem,
  ProductMasterItem,
  ReceivableItem,
} from '../types';
import {
  DistArCollectionRecord,
  DistGiroRecord,
  DistQrisTransactionRecord,
} from './arSettlementStore';
import { DistOutletProfile } from './distOutletStore';
import { DistFleetManifest } from './fleetManifestStore';
import { distIndexedDB } from './omniFlowRepository';
import { DistCreditNoteRecord } from './salesReturnCreditNoteStore';
import { DistPrincipalClaim } from './tradePromoStore';

export type JournalEventCategory =
  | 'TEMPO_INVOICE'
  | 'AR_SETTLEMENT'
  | 'QRIS_MDR'
  | 'CREDIT_NOTE'
  | 'PRINCIPAL_CLAIM'
  | 'FLEET_COST';

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface JournalVoucher {
  id: string;
  voucherNumber: string;
  date: string;
  category: JournalEventCategory;
  categoryLabel: string;
  referenceId: string;
  entityName: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
}

export interface DoubleEntryLedgerSummary {
  vouchers: JournalVoucher[];
  totalDebit: number;
  totalCredit: number;
  isTrialBalanceValid: boolean;
  unbalancedCount: number;
  countsByCategory: Record<JournalEventCategory, number>;
  totalsByCategory: Record<JournalEventCategory, number>;
  trialBalanceAccounts: Array<{
    accountCode: string;
    accountName: string;
    totalDebit: number;
    totalCredit: number;
    netBalance: number;
  }>;
}

export type ProfitDimension = 'SKU' | 'BRAND' | 'OUTLET' | 'SALESMAN' | 'RUTE';

export interface MultiDimProfitRow {
  dimension: ProfitDimension;
  key: string;
  label: string;
  subLabel?: string;
  grossSales: number;
  discountAndCn: number;
  netRevenue: number;
  hpp: number;
  grossProfit: number;
  grossMarginPct: number;
  principalRecovery: number;
  allocatedOpex: number;
  netProfit: number;
  netMarginPct: number;
  transactionCount: number;
  unitsSold: number;
}

export interface MultiDimProfitReport {
  byDimension: Record<ProfitDimension, MultiDimProfitRow[]>;
  totals: {
    grossSales: number;
    discountAndCn: number;
    netRevenue: number;
    hpp: number;
    grossProfit: number;
    grossMarginPct: number;
    principalRecovery: number;
    allocatedOpex: number;
    netProfit: number;
    netMarginPct: number;
  };
}

const QRIS_MDR_RATE = 0.007; // 0.7% standard QRIS MDR

const CATEGORY_LABELS: Record<JournalEventCategory, string> = {
  TEMPO_INVOICE: 'Faktur Tempo B2B',
  AR_SETTLEMENT: 'Pelunasan Piutang AR',
  QRIS_MDR: 'Biaya MDR QRIS (0.7%)',
  CREDIT_NOTE: 'Credit Note & Retur',
  PRINCIPAL_CLAIM: 'Klaim Prinsipal Promo',
  FLEET_COST: 'Biaya Operasional Armada',
};

const safeRound = (n: number): number => Math.max(0, Math.round(Number(n) || 0));

const buildVoucher = (params: {
  id: string;
  voucherNumber: string;
  date: string;
  category: JournalEventCategory;
  referenceId: string;
  entityName: string;
  description: string;
  lines: JournalLine[];
}): JournalVoucher => {
  const cleanLines = params.lines.filter((l) => l.debit > 0 || l.credit > 0);
  const totalDebit = cleanLines.reduce((sum, l) => sum + safeRound(l.debit), 0);
  const totalCredit = cleanLines.reduce((sum, l) => sum + safeRound(l.credit), 0);
  return {
    id: params.id,
    voucherNumber: params.voucherNumber,
    date: params.date,
    category: params.category,
    categoryLabel: CATEGORY_LABELS[params.category],
    referenceId: params.referenceId,
    entityName: params.entityName,
    description: params.description,
    lines: cleanLines,
    totalDebit,
    totalCredit,
    isBalanced: totalDebit === totalCredit && totalDebit > 0,
  };
};

const findProductByItemRef = (
  products: ProductMasterItem[],
  productId?: string,
  name?: string
): ProductMasterItem | undefined => {
  const idLower = (productId || '').trim().toLowerCase();
  if (idLower) {
    const byId = products.find(
      (p) =>
        p.id.toLowerCase() === idLower ||
        (p.sku || '').toLowerCase() === idLower ||
        (p.sku_code || '').toLowerCase() === idLower
    );
    if (byId) return byId;
  }
  const nameLower = (name || '').trim().toLowerCase();
  if (nameLower) {
    return products.find((p) => p.name.trim().toLowerCase() === nameLower);
  }
  return undefined;
};

const estimateInvoiceHpp = (
  inv: KasirTransaction,
  products: ProductMasterItem[]
): number => {
  if (inv.cartItems && inv.cartItems.length > 0) {
    return inv.cartItems.reduce((sum, ci) => {
      const prod = findProductByItemRef(products, ci.productId, ci.name);
      const unitHpp = prod?.hpp ? prod.hpp : Math.round((ci.unitPrice || 0) * 0.78);
      return sum + safeRound(unitHpp * (ci.qty || 0));
    }, 0);
  }
  return safeRound((inv.totalAmount || 0) * 0.78);
};

const estimateOrderHpp = (
  ord: OrderItem,
  products: ProductMasterItem[]
): number => {
  if (ord.orderItems && ord.orderItems.length > 0) {
    return ord.orderItems.reduce((sum, oi) => {
      const prod = findProductByItemRef(products, oi.productId, oi.productName);
      const unitHpp = prod?.hpp ? prod.hpp : Math.round((oi.price || 0) * 0.78);
      return sum + safeRound(unitHpp * (oi.qty || 0));
    }, 0);
  }
  return safeRound((ord.totalAmount || 0) * 0.78);
};

export interface GenerateLedgerInput {
  invoices: KasirTransaction[];
  orders?: OrderItem[];
  receivables: ReceivableItem[];
  collections: DistArCollectionRecord[];
  giros: DistGiroRecord[];
  qrisList: DistQrisTransactionRecord[];
  creditNotes: DistCreditNoteRecord[];
  principalClaims: DistPrincipalClaim[];
  fleetManifests: DistFleetManifest[];
  products: ProductMasterItem[];
}

export const generateDoubleEntryLedger = (
  input: GenerateLedgerInput
): DoubleEntryLedgerSummary => {
  const vouchers: JournalVoucher[] = [];
  let seq = 1;
  const nextVoucherNo = (prefix: string) =>
    `JRN-${prefix}-${String(seq++).padStart(4, '0')}`;

  // 1. FAKTUR TEMPO B2B
  const recordedInvoiceRefs = new Set<string>();
  for (const inv of input.invoices) {
    const amount = safeRound(inv.totalAmount);
    if (amount <= 0) continue;
    recordedInvoiceRefs.add(inv.id);
    if (inv.orderId) recordedInvoiceRefs.add(inv.orderId);

    const isTempo =
      inv.paymentStatus === 'Tempo / Hutang' ||
      (inv.paymentMethod || '').toLowerCase().includes('tempo');
    const hpp = estimateInvoiceHpp(inv, input.products);
    const debitAccountCode = isTempo ? '1120' : '1110';
    const debitAccountName = isTempo ? 'Piutang Usaha (AR B2B)' : 'Kas / Bank Depo';

    vouchers.push(
      buildVoucher({
        id: `JV-INV-${inv.id}`,
        voucherNumber: nextVoucherNo('INV'),
        date: inv.time || new Date(inv.timestamp || Date.now()).toISOString().slice(0, 10),
        category: 'TEMPO_INVOICE',
        referenceId: inv.id,
        entityName: inv.customerName,
        description: `Pengakuan ${isTempo ? 'Faktur Tempo' : 'Penjualan B2B'} ${inv.id} (${inv.items})`,
        lines: [
          {
            accountCode: debitAccountCode,
            accountName: debitAccountName,
            debit: amount,
            credit: 0,
            memo: `Tagihan faktur ${inv.id}`,
          },
          {
            accountCode: '4100',
            accountName: 'Penjualan B2B',
            debit: 0,
            credit: amount,
            memo: 'Omzet neto penjualan',
          },
          {
            accountCode: '5100',
            accountName: 'Harga Pokok Penjualan (HPP)',
            debit: hpp,
            credit: 0,
            memo: 'Beban pokok persediaan keluar',
          },
          {
            accountCode: '1130',
            accountName: 'Persediaan Barang Dagang',
            debit: 0,
            credit: hpp,
            memo: 'Pengurangan nilai persediaan gudang',
          },
        ],
      })
    );
  }

  // Include active receivables not yet present in invoices array (e.g. direct tempo DO/piutang)
  for (const rec of input.receivables) {
    const refKey = rec.invoiceId || rec.orderId || rec.id;
    if (recordedInvoiceRefs.has(refKey) || (rec.orderId && recordedInvoiceRefs.has(rec.orderId))) {
      continue;
    }
    const originalAmt = safeRound(rec.amount + (rec.paidAmount || 0) + (rec.creditNoteOffset || 0));
    if (originalAmt <= 0) continue;
    const estHpp = safeRound(originalAmt * 0.78);

    vouchers.push(
      buildVoucher({
        id: `JV-ARREC-${rec.id}`,
        voucherNumber: nextVoucherNo('INV'),
        date: rec.transactionDate || rec.dueDate || '2026-12-17',
        category: 'TEMPO_INVOICE',
        referenceId: refKey,
        entityName: rec.customerName,
        description: `Pengakuan Faktur Piutang Tempo ${refKey}`,
        lines: [
          {
            accountCode: '1120',
            accountName: 'Piutang Usaha (AR B2B)',
            debit: originalAmt,
            credit: 0,
          },
          {
            accountCode: '4100',
            accountName: 'Penjualan B2B',
            debit: 0,
            credit: originalAmt,
          },
          {
            accountCode: '5100',
            accountName: 'Harga Pokok Penjualan (HPP)',
            debit: estHpp,
            credit: 0,
          },
          {
            accountCode: '1130',
            accountName: 'Persediaan Barang Dagang',
            debit: 0,
            credit: estHpp,
          },
        ],
      })
    );
  }

  // 2. PELUNASAN AR (Settled AR Collections + Cleared Giros + Settled QRIS without duplication)
  const settledCollectionRefs = new Set<string>();
  for (const col of input.collections) {
    if (col.status !== 'SETTLED') continue;
    const amt = safeRound(col.total_amount);
    if (amt <= 0) continue;
    settledCollectionRefs.add(col.id);
    if (col.reference_id) settledCollectionRefs.add(col.reference_id);

    const isCash = col.payment_method === 'TUNAI';
    vouchers.push(
      buildVoucher({
        id: `JV-AR-${col.id}`,
        voucherNumber: nextVoucherNo('AR'),
        date: col.created_at.slice(0, 10),
        category: 'AR_SETTLEMENT',
        referenceId: col.collection_number,
        entityName: col.customer_name,
        description: `Pelunasan AR via ${col.payment_method} (${col.allocated_invoices.length} faktur)`,
        lines: [
          {
            accountCode: '1110',
            accountName: isCash ? 'Kas / Bank Depo' : 'Bank Operasional B2B',
            debit: amt,
            credit: 0,
            memo: `Ref: ${col.reference_id}`,
          },
          {
            accountCode: '1120',
            accountName: 'Piutang Usaha (AR B2B)',
            debit: 0,
            credit: amt,
            memo: `Pelunasan ${col.collection_number}`,
          },
        ],
      })
    );
  }

  for (const giro of input.giros) {
    if (giro.status !== 'CLEARED') continue;
    if (
      settledCollectionRefs.has(giro.linked_collection_id) ||
      settledCollectionRefs.has(giro.id) ||
      settledCollectionRefs.has(giro.giro_number)
    ) {
      continue;
    }
    const amt = safeRound(giro.amount);
    if (amt <= 0) continue;
    vouchers.push(
      buildVoucher({
        id: `JV-GIRO-${giro.id}`,
        voucherNumber: nextVoucherNo('GR'),
        date: (giro.cleared_at || giro.updated_at || giro.received_date).slice(0, 10),
        category: 'AR_SETTLEMENT',
        referenceId: giro.giro_number,
        entityName: giro.customer_name,
        description: `Kliring Bilyet Giro ${giro.giro_number} (${giro.bank_name})`,
        lines: [
          {
            accountCode: '1110',
            accountName: 'Bank Operasional B2B',
            debit: amt,
            credit: 0,
          },
          {
            accountCode: '1120',
            accountName: 'Piutang Usaha (AR B2B)',
            debit: 0,
            credit: amt,
          },
        ],
      })
    );
  }

  // 3. BIAYA MDR QRIS (for all SETTLED QRIS transactions)
  for (const qris of input.qrisList) {
    if (qris.status !== 'SETTLED') continue;
    const grossAmt = safeRound(qris.amount);
    if (grossAmt <= 0) continue;

    // Ensure AR settlement entry exists if collection wasn't marked SETTLED
    if (
      !settledCollectionRefs.has(qris.linked_collection_id) &&
      !settledCollectionRefs.has(qris.id) &&
      !settledCollectionRefs.has(qris.qris_tx_number)
    ) {
      vouchers.push(
        buildVoucher({
          id: `JV-QRIS-AR-${qris.id}`,
          voucherNumber: nextVoucherNo('QR'),
          date: (qris.settled_at || qris.updated_at || qris.created_at).slice(0, 10),
          category: 'AR_SETTLEMENT',
          referenceId: qris.qris_tx_number,
          entityName: qris.customer_name,
          description: `Settlement QRIS ${qris.qris_mode} ${qris.qris_tx_number}`,
          lines: [
            {
              accountCode: '1110',
              accountName: 'Bank Operasional B2B',
              debit: grossAmt,
              credit: 0,
            },
            {
              accountCode: '1120',
              accountName: 'Piutang Usaha (AR B2B)',
              debit: 0,
              credit: grossAmt,
            },
          ],
        })
      );
    }

    const mdrFee = Math.max(1, Math.round(grossAmt * QRIS_MDR_RATE));
    vouchers.push(
      buildVoucher({
        id: `JV-MDR-${qris.id}`,
        voucherNumber: nextVoucherNo('MDR'),
        date: (qris.settled_at || qris.updated_at || qris.created_at).slice(0, 10),
        category: 'QRIS_MDR',
        referenceId: qris.qris_tx_number,
        entityName: qris.customer_name,
        description: `Beban MDR QRIS 0.7% atas settlement Rp ${grossAmt.toLocaleString('id-ID')}`,
        lines: [
          {
            accountCode: '5210',
            accountName: 'Beban MDR QRIS (0.7%)',
            debit: mdrFee,
            credit: 0,
            memo: `RRN: ${qris.rrn || qris.qris_tx_number}`,
          },
          {
            accountCode: '1110',
            accountName: 'Bank Operasional B2B',
            debit: 0,
            credit: mdrFee,
            memo: 'Potongan langsung aggregator QRIS',
          },
        ],
      })
    );
  }

  // 4. CREDIT NOTE & SALES RETURN
  for (const cn of input.creditNotes) {
    if (cn.sales_return_status !== 'QC_INSPECTED_CN_ISSUED') continue;
    const totalCn = safeRound(cn.amount);
    if (totalCn <= 0) continue;

    const appliedAr = Math.min(totalCn, safeRound(cn.applied_ar_amount));
    const unapplied = Math.max(0, totalCn - appliedAr);
    const creditLines: JournalLine[] = [];
    if (appliedAr > 0) {
      creditLines.push({
        accountCode: '1120',
        accountName: 'Piutang Usaha (AR B2B)',
        debit: 0,
        credit: appliedAr,
        memo: `Potong saldo AR faktur ${cn.invoice_id}`,
      });
    }
    if (unapplied > 0) {
      creditLines.push({
        accountCode: '2120',
        accountName: 'Titipan Unapplied Credit Outlet',
        debit: 0,
        credit: unapplied,
        memo: 'Saldo kredit cadangan outlet',
      });
    }

    vouchers.push(
      buildVoucher({
        id: `JV-CN-${cn.id}`,
        voucherNumber: nextVoucherNo('CN'),
        date: (cn.qc_inspected_at || cn.updated_at || cn.created_at).slice(0, 10),
        category: 'CREDIT_NOTE',
        referenceId: cn.cn_number || cn.id,
        entityName: cn.customer_name,
        description: `Penerbitan Credit Note ${cn.cn_number || cn.id} (Good: ${cn.good_qty}, Bad: ${cn.bad_qty})`,
        lines: [
          {
            accountCode: '4110',
            accountName: 'Retur Penjualan & Credit Note',
            debit: totalCn,
            credit: 0,
            memo: cn.reason,
          },
          ...creditLines,
        ],
      })
    );
  }

  // 5. KLAIM PRINSIPAL PROMO
  for (const claim of input.principalClaims) {
    const amt = safeRound(claim.claim_amount);
    if (amt <= 0) continue;

    vouchers.push(
      buildVoucher({
        id: `JV-CLM-${claim.id}`,
        voucherNumber: nextVoucherNo('CLM'),
        date: (claim.created_at || new Date().toISOString()).slice(0, 10),
        category: 'PRINCIPAL_CLAIM',
        referenceId: claim.id,
        entityName: claim.principal_name,
        description: `Pengakuan Piutang Klaim Promo ${claim.promoCode} (${claim.invoiceId})`,
        lines: [
          {
            accountCode: '1140',
            accountName: 'Piutang Klaim Prinsipal',
            debit: amt,
            credit: 0,
            memo: `Subsidi promo ${claim.promoName}`,
          },
          {
            accountCode: '5220',
            accountName: 'Pemulihan Beban Trade Promo',
            debit: 0,
            credit: amt,
            memo: `Faktur ${claim.invoiceId}`,
          },
        ],
      })
    );

    if (claim.status === 'Settled') {
      vouchers.push(
        buildVoucher({
          id: `JV-CLMSET-${claim.id}`,
          voucherNumber: nextVoucherNo('CLMS'),
          date: (claim.settledAt || claim.updated_at || claim.created_at).slice(0, 10),
          category: 'PRINCIPAL_CLAIM',
          referenceId: claim.id,
          entityName: claim.principal_name,
          description: `Pencairan Reimburse Prinsipal ${claim.promoCode}`,
          lines: [
            {
              accountCode: '1110',
              accountName: 'Bank Operasional B2B',
              debit: amt,
              credit: 0,
            },
            {
              accountCode: '1140',
              accountName: 'Piutang Klaim Prinsipal',
              debit: 0,
              credit: amt,
            },
          ],
        })
      );
    }
  }

  // 6. BIAYA OPERASIONAL ARMADA
  for (const mf of input.fleetManifests) {
    const tripCost = safeRound(mf.total_trip_cost);
    if (tripCost <= 0) continue;

    vouchers.push(
      buildVoucher({
        id: `JV-FLT-${mf.id}`,
        voucherNumber: nextVoucherNo('FLT'),
        date: (mf.actual_completed_at || mf.updated_at || mf.created_at).slice(0, 10),
        category: 'FLEET_COST',
        referenceId: mf.id,
        entityName: `${mf.plate_number} (${mf.driver_name})`,
        description: `Biaya Trip Armada ${mf.delivery_zone} (BBM Rp ${mf.trip_costs.bbm.toLocaleString('id-ID')}, Tol Rp ${mf.trip_costs.tol.toLocaleString('id-ID')}, Parkir Rp ${mf.trip_costs.parkir.toLocaleString('id-ID')}, Makan Kru Rp ${mf.trip_costs.uang_makan_kru.toLocaleString('id-ID')})`,
        lines: [
          {
            accountCode: '5230',
            accountName: 'Beban Operasional Armada',
            debit: tripCost,
            credit: 0,
            memo: `${mf.do_count} DO • Cost-to-Serve Rp ${mf.cost_to_serve_per_do.toLocaleString('id-ID')}/DO`,
          },
          {
            accountCode: '1110',
            accountName: 'Kas / Bank Depo',
            debit: 0,
            credit: tripCost,
            memo: `Manifest ${mf.id}`,
          },
        ],
      })
    );
  }

  const countsByCategory: Record<JournalEventCategory, number> = {
    TEMPO_INVOICE: 0,
    AR_SETTLEMENT: 0,
    QRIS_MDR: 0,
    CREDIT_NOTE: 0,
    PRINCIPAL_CLAIM: 0,
    FLEET_COST: 0,
  };
  const totalsByCategory: Record<JournalEventCategory, number> = {
    TEMPO_INVOICE: 0,
    AR_SETTLEMENT: 0,
    QRIS_MDR: 0,
    CREDIT_NOTE: 0,
    PRINCIPAL_CLAIM: 0,
    FLEET_COST: 0,
  };

  const accountMap = new Map<
    string,
    { accountCode: string; accountName: string; totalDebit: number; totalCredit: number }
  >();

  let totalDebit = 0;
  let totalCredit = 0;
  let unbalancedCount = 0;

  for (const v of vouchers) {
    countsByCategory[v.category] += 1;
    totalsByCategory[v.category] += v.totalDebit;
    totalDebit += v.totalDebit;
    totalCredit += v.totalCredit;
    if (!v.isBalanced) unbalancedCount += 1;

    for (const line of v.lines) {
      const prev = accountMap.get(line.accountCode) || {
        accountCode: line.accountCode,
        accountName: line.accountName,
        totalDebit: 0,
        totalCredit: 0,
      };
      prev.totalDebit += safeRound(line.debit);
      prev.totalCredit += safeRound(line.credit);
      accountMap.set(line.accountCode, prev);
    }
  }

  const trialBalanceAccounts = Array.from(accountMap.values())
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
    .map((acc) => ({
      ...acc,
      netBalance: acc.totalDebit - acc.totalCredit,
    }));

  return {
    vouchers,
    totalDebit,
    totalCredit,
    isTrialBalanceValid: totalDebit === totalCredit && unbalancedCount === 0,
    unbalancedCount,
    countsByCategory,
    totalsByCategory,
    trialBalanceAccounts,
  };
};

export const persistDoubleEntrySnapshot = async (
  ledger: DoubleEntryLedgerSummary,
  actor = 'Executive Manager'
): Promise<void> => {
  try {
    await distIndexedDB.saveRecord('dist_audit_logs', {
      id: `AUD-JRN-${Date.now()}`,
      actor,
      action: 'DOUBLE_ENTRY_TRIAL_BALANCE_VERIFIED',
      details: `Verifikasi Neraca Percobaan: ${ledger.vouchers.length} voucher, Total Debit Rp ${ledger.totalDebit.toLocaleString('id-ID')}, Total Kredit Rp ${ledger.totalCredit.toLocaleString('id-ID')}, Balanced=${ledger.isTrialBalanceValid}`,
      target_id: 'DOUBLE_ENTRY_LEDGER',
      created_at: new Date().toISOString(),
    });
  } catch {
    // ignore storage errors
  }
};

// ============================================================================
// MULTI-DIMENSIONAL GROSS & NET PROFIT ENGINE (SKU, BRAND, OUTLET, SALESMAN, RUTE)
// ============================================================================
export interface ComputeMultiDimProfitInput {
  invoices: KasirTransaction[];
  orders: OrderItem[];
  products: ProductMasterItem[];
  outlets: DistOutletProfile[];
  customers?: CustomerMasterItem[];
  employees?: EmployeeItem[];
  creditNotes: DistCreditNoteRecord[];
  qrisList: DistQrisTransactionRecord[];
  principalClaims: DistPrincipalClaim[];
  fleetManifests: DistFleetManifest[];
}

interface InternalProfitLine {
  skuKey: string;
  skuLabel: string;
  skuSub?: string;
  brandKey: string;
  outletKey: string;
  salesmanKey: string;
  routeKey: string;
  grossSales: number;
  discount: number;
  hpp: number;
  qty: number;
  txId: string;
}

export const computeMultiDimensionalProfit = (
  input: ComputeMultiDimProfitInput
): MultiDimProfitReport => {
  const outletByName = new Map<string, DistOutletProfile>();
  for (const out of input.outlets) {
    outletByName.set(out.storeName.trim().toLowerCase(), out);
  }

  const customerByName = new Map<string, CustomerMasterItem>();
  for (const c of input.customers || []) {
    customerByName.set(c.name.trim().toLowerCase(), c);
  }

  const empById = new Map<string, EmployeeItem>();
  for (const e of input.employees || []) {
    empById.set(e.id, e);
  }

  // Order lookup by id and customerName for route / salesman attribution
  const orderById = new Map<string, OrderItem>();
  for (const ord of input.orders) {
    orderById.set(ord.id, ord);
  }

  const rawLines: InternalProfitLine[] = [];
  const coveredOrderIds = new Set<string>();

  const resolveContextMeta = (customerName: string, orderRef?: OrderItem) => {
    const cleanCust = (customerName || 'Outlet Umum').trim();
    const outlet = outletByName.get(cleanCust.toLowerCase());
    const customer = customerByName.get(cleanCust.toLowerCase());

    const salesId = customer?.assignedSalesId || orderRef?.assignedDriverId;
    const emp = salesId ? empById.get(salesId) : undefined;
    const salesman =
      (emp && (emp.role.toLowerCase().includes('sales') ? emp.name : undefined)) ||
      orderRef?.driver ||
      emp?.name ||
      'Sales Reguler / Direct';

    const route =
      orderRef?.salesRoute ||
      outlet?.route ||
      (customer?.zone ? `Zone ${customer.zone}` : 'Rute Umum Depo');

    return { cleanCust, salesman, route };
  };

  // 1. From Official Invoices
  for (const inv of input.invoices) {
    if (inv.orderId) coveredOrderIds.add(inv.orderId);
    const linkedOrder = inv.orderId ? orderById.get(inv.orderId) : undefined;
    const { cleanCust, salesman, route } = resolveContextMeta(inv.customerName, linkedOrder);

    const invDiscount = safeRound(inv.discountAmount || 0);

    if (inv.cartItems && inv.cartItems.length > 0) {
      const sumSub =
        inv.cartItems.reduce((s, ci) => s + safeRound(ci.subtotal), 0) ||
        safeRound(inv.totalAmount) ||
        1;
      for (const ci of inv.cartItems) {
        const prod = findProductByItemRef(input.products, ci.productId, ci.name);
        const gross = safeRound(ci.subtotal);
        const shareDisc = Math.round((invDiscount * gross) / sumSub);
        const unitHpp = prod?.hpp ? prod.hpp : Math.round((ci.unitPrice || 0) * 0.78);
        rawLines.push({
          skuKey: prod?.sku || prod?.id || ci.productId || ci.name,
          skuLabel: prod?.name || ci.name,
          skuSub: prod?.sku || ci.productId,
          brandKey: prod?.brand || 'Generic / Lainnya',
          outletKey: cleanCust,
          salesmanKey: salesman,
          routeKey: route,
          grossSales: gross + shareDisc,
          discount: shareDisc,
          hpp: safeRound(unitHpp * (ci.qty || 1)),
          qty: safeRound(ci.qty || 1),
          txId: inv.id,
        });
      }
    } else {
      const amount = safeRound(inv.totalAmount);
      rawLines.push({
        skuKey: 'MIXED-SKU',
        skuLabel: inv.items || 'Paket B2B Campuran',
        skuSub: inv.id,
        brandKey: 'Multi-Brand B2B',
        outletKey: cleanCust,
        salesmanKey: salesman,
        routeKey: route,
        grossSales: amount + invDiscount,
        discount: invDiscount,
        hpp: safeRound(amount * 0.78),
        qty: 1,
        txId: inv.id,
      });
    }
  }

  // 2. From B2B Orders not yet duplicated in Invoices
  for (const ord of input.orders) {
    if (coveredOrderIds.has(ord.id) || ord.isKasirSettled) continue;
    const { cleanCust, salesman, route } = resolveContextMeta(ord.customerName, ord);
    const ordDiscount = safeRound(ord.lockedPromoDiscountRp || 0);

    if (ord.orderItems && ord.orderItems.length > 0) {
      const sumSub =
        ord.orderItems.reduce((s, oi) => s + safeRound(oi.subtotal), 0) ||
        safeRound(ord.totalAmount) ||
        1;
      for (const oi of ord.orderItems) {
        const prod = findProductByItemRef(input.products, oi.productId, oi.productName);
        const gross = safeRound(oi.subtotal);
        const shareDisc = Math.round((ordDiscount * gross) / sumSub);
        const unitHpp = prod?.hpp ? prod.hpp : Math.round((oi.price || 0) * 0.78);
        rawLines.push({
          skuKey: prod?.sku || prod?.id || oi.productId || oi.productName,
          skuLabel: prod?.name || oi.productName,
          skuSub: prod?.sku || oi.productId,
          brandKey: prod?.brand || 'Generic / Lainnya',
          outletKey: cleanCust,
          salesmanKey: salesman,
          routeKey: route,
          grossSales: gross + shareDisc,
          discount: shareDisc,
          hpp: safeRound(unitHpp * (oi.qty || 1)),
          qty: safeRound(oi.qty || 1),
          txId: ord.id,
        });
      }
    } else {
      const amount = safeRound(ord.totalAmount);
      rawLines.push({
        skuKey: 'ORDER-MIXED',
        skuLabel: ord.items || 'Order Pengiriman B2B',
        skuSub: ord.id,
        brandKey: 'Multi-Brand B2B',
        outletKey: cleanCust,
        salesmanKey: salesman,
        routeKey: route,
        grossSales: amount + ordDiscount,
        discount: ordDiscount,
        hpp: estimateOrderHpp(ord, input.products),
        qty: safeRound(ord.totalGalon || ord.totalKoli || 1),
        txId: ord.id,
      });
    }
  }

  // Global additional adjustments: Credit Notes, Principal Claim Recovery, QRIS MDR, Fleet Trip Costs
  const totalCreditNotesRp = input.creditNotes
    .filter((cn) => cn.sales_return_status === 'QC_INSPECTED_CN_ISSUED')
    .reduce((s, cn) => s + safeRound(cn.amount), 0);

  const totalPrincipalRecoveryRp = input.principalClaims.reduce(
    (s, c) => s + safeRound(c.claim_amount),
    0
  );

  const totalQrisMdrRp = input.qrisList
    .filter((q) => q.status === 'SETTLED')
    .reduce((s, q) => s + Math.max(1, Math.round(safeRound(q.amount) * QRIS_MDR_RATE)), 0);

  const totalFleetCostRp = input.fleetManifests.reduce(
    (s, mf) => s + safeRound(mf.total_trip_cost),
    0
  );

  const totalOpexPool = totalQrisMdrRp + totalFleetCostRp;
  const totalRawNetSales =
    rawLines.reduce((s, l) => s + Math.max(0, l.grossSales - l.discount), 0) || 1;

  const aggregateBy = (
    dimension: ProfitDimension,
    getKeyAndLabel: (line: InternalProfitLine) => { key: string; label: string; subLabel?: string }
  ): MultiDimProfitRow[] => {
    const groups = new Map<
      string,
      {
        key: string;
        label: string;
        subLabel?: string;
        grossSales: number;
        discount: number;
        hpp: number;
        unitsSold: number;
        txIds: Set<string>;
      }
    >();

    for (const line of rawLines) {
      const { key, label, subLabel } = getKeyAndLabel(line);
      const cur = groups.get(key) || {
        key,
        label,
        subLabel,
        grossSales: 0,
        discount: 0,
        hpp: 0,
        unitsSold: 0,
        txIds: new Set<string>(),
      };
      cur.grossSales += line.grossSales;
      cur.discount += line.discount;
      cur.hpp += line.hpp;
      cur.unitsSold += line.qty;
      cur.txIds.add(line.txId);
      groups.set(key, cur);
    }

    const rows: MultiDimProfitRow[] = Array.from(groups.values()).map((g) => {
      const baseNet = Math.max(0, g.grossSales - g.discount);
      const revenueShare = baseNet / totalRawNetSales;

      const cnShare = Math.round(totalCreditNotesRp * revenueShare);
      const discountAndCn = g.discount + cnShare;
      const netRevenue = Math.max(0, g.grossSales - discountAndCn);
      const grossProfit = netRevenue - g.hpp;
      const grossMarginPct =
        netRevenue > 0 ? Number(((grossProfit / netRevenue) * 100).toFixed(1)) : 0;

      const principalRecovery = Math.round(totalPrincipalRecoveryRp * revenueShare);
      const allocatedOpex = Math.round(totalOpexPool * revenueShare);
      const netProfit = grossProfit + principalRecovery - allocatedOpex;
      const netMarginPct =
        netRevenue > 0 ? Number(((netProfit / netRevenue) * 100).toFixed(1)) : 0;

      return {
        dimension,
        key: g.key,
        label: g.label,
        subLabel: g.subLabel,
        grossSales: g.grossSales,
        discountAndCn,
        netRevenue,
        hpp: g.hpp,
        grossProfit,
        grossMarginPct,
        principalRecovery,
        allocatedOpex,
        netProfit,
        netMarginPct,
        transactionCount: g.txIds.size,
        unitsSold: g.unitsSold,
      };
    });

    return rows.sort((a, b) => b.netProfit - a.netProfit);
  };

  const skuRows = aggregateBy('SKU', (l) => ({
    key: l.skuKey,
    label: l.skuLabel,
    subLabel: l.skuSub,
  }));
  const brandRows = aggregateBy('BRAND', (l) => ({
    key: l.brandKey,
    label: l.brandKey,
  }));
  const outletRows = aggregateBy('OUTLET', (l) => ({
    key: l.outletKey,
    label: l.outletKey,
    subLabel: l.routeKey,
  }));
  const salesmanRows = aggregateBy('SALESMAN', (l) => ({
    key: l.salesmanKey,
    label: l.salesmanKey,
  }));
  const routeRows = aggregateBy('RUTE', (l) => ({
    key: l.routeKey,
    label: l.routeKey,
  }));

  const grossSales = rawLines.reduce((s, l) => s + l.grossSales, 0);
  const baseDiscount = rawLines.reduce((s, l) => s + l.discount, 0);
  const discountAndCn = baseDiscount + totalCreditNotesRp;
  const netRevenue = Math.max(0, grossSales - discountAndCn);
  const hpp = rawLines.reduce((s, l) => s + l.hpp, 0);
  const grossProfit = netRevenue - hpp;
  const grossMarginPct =
    netRevenue > 0 ? Number(((grossProfit / netRevenue) * 100).toFixed(1)) : 0;
  const netProfit = grossProfit + totalPrincipalRecoveryRp - totalOpexPool;
  const netMarginPct =
    netRevenue > 0 ? Number(((netProfit / netRevenue) * 100).toFixed(1)) : 0;

  return {
    byDimension: {
      SKU: skuRows,
      BRAND: brandRows,
      OUTLET: outletRows,
      SALESMAN: salesmanRows,
      RUTE: routeRows,
    },
    totals: {
      grossSales,
      discountAndCn,
      netRevenue,
      hpp,
      grossProfit,
      grossMarginPct,
      principalRecovery: totalPrincipalRecoveryRp,
      allocatedOpex: totalOpexPool,
      netProfit,
      netMarginPct,
    },
  };
};

export const todayIso = (): string => new Date().toISOString().slice(0, 10);

export type CoaAccountClass =
  | 'ASET'
  | 'KEWAJIBAN'
  | 'EKUITAS'
  | 'PENDAPATAN'
  | 'HPP'
  | 'BEBAN_OPEX';

export type CoaNormalBalance = 'DEBIT' | 'KREDIT';

export interface CoaAccountItem {
  id: string;
  code: string;
  name: string;
  category: CoaAccountClass;
  normalBalance: CoaNormalBalance;
  openingBalance: number;
  description?: string;
  isSystem?: boolean;
}

export type JournalSourceModule =
  | 'MANUAL'
  | 'SALES_ORDER'
  | 'AR_PAYMENT'
  | 'PO_GRN'
  | 'PETTY_CASH'
  | 'FLEET_COST'
  | 'CREDIT_NOTE';

export interface JournalEntryLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo?: string;
}

export type FinanceApprovalStatus =
  | 'MENUNGGU_VERIFIKASI_FINANCE'
  | 'MENUNGGU_APPROVAL_MANAGER'
  | 'DISETUJUI_MANAGER'
  | 'DITOLAK_MANAGER';

export interface JournalEntryItem {
  id: string;
  voucherNumber: string;
  date: string; // YYYY-MM-DD
  source: JournalSourceModule;
  reference: string;
  description: string;
  lines: JournalEntryLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  isAuto?: boolean;
  createdAt: string;
  approvalStatus?: FinanceApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
}

export const isJournalEffective = (entry: JournalEntryItem): boolean => {
  if (entry.isAuto) return true;
  if (!entry.approvalStatus) return true;
  return entry.approvalStatus === 'DISETUJUI_MANAGER';
};

export const COA_CLASS_META: Record<
  CoaAccountClass,
  { prefix: string; label: string; normalBalance: CoaNormalBalance }
> = {
  ASET: { prefix: '1', label: '1xxx Aset', normalBalance: 'DEBIT' },
  KEWAJIBAN: { prefix: '2', label: '2xxx Kewajiban', normalBalance: 'KREDIT' },
  EKUITAS: { prefix: '3', label: '3xxx Ekuitas', normalBalance: 'KREDIT' },
  PENDAPATAN: { prefix: '4', label: '4xxx Pendapatan', normalBalance: 'KREDIT' },
  HPP: { prefix: '5', label: '5xxx HPP', normalBalance: 'DEBIT' },
  BEBAN_OPEX: { prefix: '6', label: '6xxx Beban OPEX', normalBalance: 'DEBIT' },
};

export const JOURNAL_SOURCE_LABELS: Record<JournalSourceModule, string> = {
  MANUAL: 'Manual',
  SALES_ORDER: 'Sales / Faktur',
  AR_PAYMENT: 'AR / QRIS / Giro',
  PO_GRN: 'PO / GRN Gudang',
  PETTY_CASH: 'Kas Kecil',
  FLEET_COST: 'Armada & BBM',
  CREDIT_NOTE: 'Retur / Credit Note',
};

const DEFAULT_B2B_COA_SEED: Omit<CoaAccountItem, 'id'>[] = [
  // 1xxx - Aset
  { code: '1101', name: 'Kas Tunai & Kas Kecil', category: 'ASET', normalBalance: 'DEBIT', openingBalance: 0, description: 'Uang tunai di brankas kasir & kas kecil gudang', isSystem: true },
  { code: '1102', name: 'Bank Operasional Utama', category: 'ASET', normalBalance: 'DEBIT', openingBalance: 0, description: 'Rekening bank penerimaan & pembayaran B2B', isSystem: true },
  { code: '1103', name: 'Piutang QRIS / Kliring Bank', category: 'ASET', normalBalance: 'DEBIT', openingBalance: 0, description: 'Dana QRIS / settlement menunggu masuk rekening', isSystem: true },
  { code: '1201', name: 'Piutang Usaha (AR)', category: 'ASET', normalBalance: 'DEBIT', openingBalance: 0, description: 'Tagihan tempo kepada outlet / pelanggan B2B', isSystem: true },
  { code: '1202', name: 'Giro Mundur Masuk', category: 'ASET', normalBalance: 'DEBIT', openingBalance: 0, description: 'Bilyet giro diterima menunggu kliring bank', isSystem: true },
  { code: '1301', name: 'Persediaan Barang Dagang', category: 'ASET', normalBalance: 'DEBIT', openingBalance: 0, description: 'Nilai stok produk aktif di gudang', isSystem: true },

  // 2xxx - Kewajiban
  { code: '2101', name: 'Hutang Usaha Supplier (AP)', category: 'KEWAJIBAN', normalBalance: 'KREDIT', openingBalance: 0, description: 'Kewajiban pembayaran PO / GRN ke prinsipal', isSystem: true },
  { code: '2102', name: 'Uang Muka / Kredit Pelanggan', category: 'KEWAJIBAN', normalBalance: 'KREDIT', openingBalance: 0, description: 'Saldo lebih bayar / unapplied credit note', isSystem: true },
  { code: '2201', name: 'Hutang Pajak / PPN Keluaran', category: 'KEWAJIBAN', normalBalance: 'KREDIT', openingBalance: 0, description: 'PPN terutang dari transaksi penjualan', isSystem: true },
  { code: '2202', name: 'Beban Yang Masih Harus Dibayar', category: 'KEWAJIBAN', normalBalance: 'KREDIT', openingBalance: 0, description: 'Akrual biaya operasional & komisi belum dibayar', isSystem: true },

  // 3xxx - Ekuitas
  { code: '3101', name: 'Modal Disetor Pemilik', category: 'EKUITAS', normalBalance: 'KREDIT', openingBalance: 0, description: 'Modal awal & tambahan setoran pemilik', isSystem: true },
  { code: '3201', name: 'Laba Ditahan', category: 'EKUITAS', normalBalance: 'KREDIT', openingBalance: 0, description: 'Akumulasi laba bersih periode sebelumnya', isSystem: true },
  { code: '3301', name: 'Prive / Penarikan Pemilik', category: 'EKUITAS', normalBalance: 'DEBIT', openingBalance: 0, description: 'Penarikan dana pemilik untuk keperluan pribadi', isSystem: true },

  // 4xxx - Pendapatan
  { code: '4101', name: 'Pendapatan Penjualan B2B', category: 'PENDAPATAN', normalBalance: 'KREDIT', openingBalance: 0, description: 'Omzet penjualan faktur tunai, transfer, dan tempo', isSystem: true },
  { code: '4102', name: 'Pendapatan Lain-Lain', category: 'PENDAPATAN', normalBalance: 'KREDIT', openingBalance: 0, description: 'Pendapatan non-operasional & potongan supplier', isSystem: true },
  { code: '4201', name: 'Retur & Potongan Penjualan', category: 'PENDAPATAN', normalBalance: 'DEBIT', openingBalance: 0, description: 'Pengurang omzet dari retur & credit note', isSystem: true },

  // 5xxx - HPP
  { code: '5101', name: 'Harga Pokok Penjualan (HPP)', category: 'HPP', normalBalance: 'DEBIT', openingBalance: 0, description: 'Beban pokok barang terjual berdasarkan harga modal', isSystem: true },
  { code: '5102', name: 'Beban Pengadaan & Selisih Stok', category: 'HPP', normalBalance: 'DEBIT', openingBalance: 0, description: 'Penyesuaian susut / selisih opname gudang', isSystem: true },

  // 6xxx - Beban OPEX
  { code: '6101', name: 'Beban Operasional & Kas Kecil', category: 'BEBAN_OPEX', normalBalance: 'DEBIT', openingBalance: 0, description: 'Biaya harian operasional gudang & kantor', isSystem: true },
  { code: '6102', name: 'Beban BBM & Distribusi', category: 'BEBAN_OPEX', normalBalance: 'DEBIT', openingBalance: 0, description: 'BBM, tol, parkir, dan uang jalan per plat & sales (terpisah dari komisi sales)', isSystem: true },
  { code: '6103', name: 'Beban Gaji & Komisi Penjualan', category: 'BEBAN_OPEX', normalBalance: 'DEBIT', openingBalance: 0, description: 'Gaji staf, tunjangan, dan insentif armada/sales', isSystem: true },
  { code: '6104', name: 'Beban Pemeliharaan Gudang & Aset', category: 'BEBAN_OPEX', normalBalance: 'DEBIT', openingBalance: 0, description: 'Perbaikan ringan gudang, fasilitas & aset non-armada', isSystem: true },
  { code: '6105', name: 'Beban Administrasi & Bank / MDR', category: 'BEBAN_OPEX', normalBalance: 'DEBIT', openingBalance: 0, description: 'Biaya administrasi bank dan potongan MDR QRIS', isSystem: true },
  { code: '6106', name: 'Beban Pajak & Perawatan Armada', category: 'BEBAN_OPEX', normalBalance: 'DEBIT', openingBalance: 0, description: 'Ganti oli, servis berkala, pajak/STNK/KIR, dan perbaikan darurat armada', isSystem: true },
];

export const createDefaultB2bCoa = (): CoaAccountItem[] =>
  DEFAULT_B2B_COA_SEED.map((item) => ({
    ...item,
    id: `COA-${item.code}`,
    openingBalance: 0,
  }));

export const getTodayIsoDate = (): string => new Date().toISOString().slice(0, 10);

export const resolveAccountName = (
  code: string,
  coaAccounts: CoaAccountItem[]
): string => {
  const found = coaAccounts.find((a) => a.code === code);
  if (found) return found.name;
  const fallback = DEFAULT_B2B_COA_SEED.find((a) => a.code === code);
  return fallback?.name || `Akun ${code}`;
};

export const mapPettyCashCategoryToExpenseAccount = (category: string): string => {
  const lower = (category || '').toLowerCase();
  if (lower.includes('bbm') || lower.includes('makan') || lower.includes('jalan') || lower.includes('tol')) {
    return '6102';
  }
  if (
    lower.includes('ban') ||
    lower.includes('servis') ||
    lower.includes('oli') ||
    lower.includes('stnk') ||
    lower.includes('pajak') ||
    lower.includes('kir') ||
    lower.includes('armada')
  ) {
    return '6106';
  }
  if (lower.includes('maintenance') || lower.includes('filter') || lower.includes('kantor') || lower.includes('gudang')) {
    return '6104';
  }
  return '6101';
};

export const createJournalVoucher = (params: {
  id: string;
  voucherNumber: string;
  date?: string;
  source: JournalSourceModule;
  reference: string;
  description: string;
  lines: JournalEntryLine[];
  isAuto?: boolean;
  approvalStatus?: FinanceApprovalStatus;
}): JournalEntryItem | null => {
  const normalizedLines = params.lines
    .map((l) => ({
      ...l,
      debit: Math.max(0, Math.round(Number(l.debit) || 0)),
      credit: Math.max(0, Math.round(Number(l.credit) || 0)),
    }))
    .filter((l) => l.debit > 0 || l.credit > 0);

  if (normalizedLines.length < 2) return null;

  const totalDebit = normalizedLines.reduce((sum, l) => sum + l.debit, 0);
  const totalCredit = normalizedLines.reduce((sum, l) => sum + l.credit, 0);
  if (totalDebit <= 0 || totalDebit !== totalCredit) return null;

  return {
    id: params.id,
    voucherNumber: params.voucherNumber,
    date: params.date || getTodayIsoDate(),
    source: params.source,
    reference: params.reference,
    description: params.description,
    lines: normalizedLines,
    totalDebit,
    totalCredit,
    isBalanced: true,
    isAuto: Boolean(params.isAuto),
    createdAt: new Date().toISOString(),
    approvalStatus: params.approvalStatus ?? (params.isAuto ? 'DISETUJUI_MANAGER' : undefined),
  };
};

export const prependJournalIdempotent = (
  existing: JournalEntryItem[],
  entry: JournalEntryItem | null
): JournalEntryItem[] => {
  if (!entry) return existing;
  if (existing.some((e) => e.id === entry.id)) return existing;
  return [entry, ...existing];
};

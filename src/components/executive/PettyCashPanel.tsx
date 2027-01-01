import React, { useState, useEffect } from 'react';
import { PettyCashItem, PettyCashCategory } from '../../types';
import { mapPettyCashCategoryToExpenseAccount } from '../../utils/accounting';
import {
  Wallet,
  Plus,
  Check,
  X,
  Fuel,
  Utensils,
  Sparkles,
  Wrench,
  Boxes,
  HelpCircle,
  AlertCircle,
  Clock,
  CheckCircle2,
  Camera,
  Lock,
  Send,
  Trash2,
  ZoomIn,
} from 'lucide-react';

const PETTY_CASH_COA_OPTIONS = [
  { code: '6102', label: '6102 · Beban BBM & Distribusi' },
  { code: '6106', label: '6106 · Beban Pajak & Perawatan Armada' },
  { code: '6104', label: '6104 · Beban Utilitas & Operasional Gudang' },
  { code: '6101', label: '6101 · Beban Operasional Lainnya' },
  { code: '6105', label: '6105 · Beban Pemasaran & Promosi' },
];

async function compressEvidenceImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 800;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(String(reader.result));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => reject(new Error('Gagal membaca gambar'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

interface PettyCashPanelProps {
  pettyCashList: PettyCashItem[];
  plafon: number;
  onUpdatePettyCash: (items: PettyCashItem[]) => void;
  onUpdatePlafon: (newPlafon: number) => void;
  approverLabel?: string;
  readOnlyApproval?: boolean;
}

export const PettyCashPanel: React.FC<PettyCashPanelProps> = ({
  pettyCashList,
  plafon,
  onUpdatePettyCash,
  onUpdatePlafon,
  approverLabel = 'Finance & Akuntansi',
  readOnlyApproval = false,
}) => {
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [isEditingPlafon, setIsEditingPlafon] = useState(false);
  const [plafonInput, setPlafonInput] = useState(plafon.toString());

  useEffect(() => {
    if (!isEditingPlafon) {
      setPlafonInput(plafon.toString());
    }
  }, [plafon, isEditingPlafon]);

  // Form state
  const [formCategory, setFormCategory] = useState<PettyCashCategory>('BBM Armada');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formDesc, setFormDesc] = useState<string>('');
  const [formRecipient, setFormRecipient] = useState<string>('');
  const [formEvidenceUrl, setFormEvidenceUrl] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [draftCoaMap, setDraftCoaMap] = useState<Record<string, string>>({});
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const approvedTotal = pettyCashList
    .filter((it) => it.status === 'DISETUJUI')
    .reduce((s, it) => s + (it.amount || 0), 0);

  const verifyFinanceCount = pettyCashList.filter(
    (it) => it.status === 'MENUNGGU_VERIFIKASI_FINANCE'
  ).length;
  const pendingManagerItems = pettyCashList.filter(
    (it) => it.status === 'MENUNGGU_PERSETUJUAN'
  );
  const pendingTotal = pettyCashList
    .filter(
      (it) =>
        it.status === 'MENUNGGU_VERIFIKASI_FINANCE' ||
        it.status === 'MENUNGGU_PERSETUJUAN'
    )
    .reduce((s, it) => s + (it.amount || 0), 0);

  const remainingBalance = Math.max(0, plafon - approvedTotal);

  const handleSavePlafon = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(plafonInput.replace(/\D/g, ''));
    if (val > 0) {
      onUpdatePlafon(val);
      setIsEditingPlafon(false);
    }
  };

  const handleUploadEvidence = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setIsCompressing(true);
    try {
      const url = await compressEvidenceImage(file);
      setFormEvidenceUrl(url);
    } catch {
      setFormError('Gagal memproses foto bukti. Silakan coba unggah ulang.');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const nominal = Number(formAmount.replace(/\D/g, ''));
    if (!nominal || nominal <= 0) {
      setFormError('Nominal biaya wajib lebih dari Rp 0.');
      return;
    }
    if (!formRecipient.trim()) {
      setFormError('Nama penerima dana wajib diisi.');
      return;
    }
    if (!formDesc.trim()) {
      setFormError('Alasan / keterangan pengeluaran wajib diisi dengan jelas.');
      return;
    }
    if (!formEvidenceUrl) {
      setFormError('Bukti foto / nota wajib dilampirkan untuk pengajuan biaya > Rp 0.');
      return;
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = `${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WITA`;
    const defaultCoa = mapPettyCashCategoryToExpenseAccount(formCategory);

    const newItem: PettyCashItem = {
      id: `KAS-${Date.now().toString().slice(-4)}`,
      date: dateStr,
      time: timeStr,
      category: formCategory,
      amount: nominal,
      description: formDesc.trim(),
      recipientName: formRecipient.trim(),
      coaCode: defaultCoa,
      evidencePhotoUrl: formEvidenceUrl,
      status: 'MENUNGGU_VERIFIKASI_FINANCE',
    };

    onUpdatePettyCash([newItem, ...pettyCashList]);
    setFormAmount('');
    setFormDesc('');
    setFormRecipient('');
    setFormEvidenceUrl('');
    setFormError(null);
  };

  // Finance (Checker): Verify evidence + COA mapping, then forward to Manager
  const handleForwardToManager = (id: string, fallbackCoa: string) => {
    const selectedCoa = draftCoaMap[id] || fallbackCoa;
    const now = new Date();
    const timeStr = `${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WITA`;
    const updated = pettyCashList.map((item) =>
      item.id === id
        ? {
            ...item,
            coaCode: selectedCoa,
            verifiedBy: approverLabel,
            verifiedAt: timeStr,
            status: 'MENUNGGU_PERSETUJUAN' as const,
          }
        : item
    );
    onUpdatePettyCash(updated);
  };

  const handleReject = (id: string) => {
    const updated = pettyCashList.map((item) =>
      item.id === id
        ? {
            ...item,
            status: 'DITOLAK' as const,
            rejectionReason: 'Ditolak saat verifikasi Finance (Checker)',
          }
        : item
    );
    onUpdatePettyCash(updated);
  };

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case 'BBM Armada':
        return <Fuel className="w-3.5 h-3.5 text-cyan-400" />;
      case 'Uang Makan / Jalan Supir':
        return <Utensils className="w-3.5 h-3.5 text-amber-400" />;
      case 'Pembelian Perlengkapan Gudang':
        return <Sparkles className="w-3.5 h-3.5 text-emerald-400" />;
      case 'Tambal Ban & Servis Ringan':
        return <Wrench className="w-3.5 h-3.5 text-rose-400" />;
      case 'Maintenance Peralatan Kantor':
        return <Boxes className="w-3.5 h-3.5 text-indigo-400" />;
      default:
        return <HelpCircle className="w-3.5 h-3.5 text-slate-400" />;
    }
  };

  const filteredItems = pettyCashList.filter((item) => {
    if (filterCategory !== 'ALL' && item.category !== filterCategory) return false;
    if (filterStatus !== 'ALL' && item.status !== filterStatus) return false;
    return true;
  });

  return (
    <div className="space-y-3.5">
      {/* 4 Glowing Metric Cards Kas Kecil */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Plafon Kas Kecil */}
        <div className="glass-panel petty-card-cyan p-3.5 rounded-xl border-2 border-cyan-500 border-l-4 border-l-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.25)] hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] transition-all [body.light-theme_&]:bg-white">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Plafon Kas Kecil</span>
            <button
              onClick={() => {
                setPlafonInput(plafon.toString());
                setIsEditingPlafon(!isEditingPlafon);
              }}
              className="text-[10px] text-cyan-400 hover:underline cursor-pointer font-mono font-bold"
            >
              {isEditingPlafon ? 'Batal' : 'Ubah Plafon'}
            </button>
          </div>
          {isEditingPlafon ? (
            <form onSubmit={handleSavePlafon} className="mt-1 flex items-center gap-1.5">
              <input
                type="number"
                value={plafonInput}
                onChange={(e) => setPlafonInput(e.target.value)}
                className="w-full text-xs font-mono px-2 py-1 rounded bg-slate-900 border border-cyan-500 text-white"
                autoFocus
              />
              <button
                type="submit"
                className="px-2 py-1 bg-cyan-600 hover:bg-cyan-500 text-white force-text-white text-[10px] rounded font-bold cursor-pointer"
              >
                Simpan
              </button>
            </form>
          ) : (
            <span className="text-base sm:text-lg font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono block mt-0.5">
              Rp {plafon.toLocaleString('id-ID')}
            </span>
          )}
          <span className="text-[10px] text-slate-500 block mt-0.5">Alokasi Kas Fisik Harian</span>
        </div>

        {/* Realisasi Pengeluaran */}
        <div className="glass-panel petty-card-rose p-3.5 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.25)] hover:shadow-[0_0_20px_rgba(244,63,94,0.4)] transition-all [body.light-theme_&]:bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Total Realisasi Terpotong</span>
          <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-700 font-mono block mt-0.5">
            Rp {approvedTotal.toLocaleString('id-ID')}
          </span>
          <span className="text-[10px] text-rose-500/90 font-bold block mt-0.5">
            {pettyCashList.filter((it) => it.status === 'DISETUJUI').length} Pengeluaran Disetujui
          </span>
        </div>

        {/* Sisa Kas Kecil Otomatis */}
        <div className="glass-panel petty-card-emerald p-3.5 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.3)] hover:shadow-[0_0_25px_rgba(16,185,129,0.5)] transition-all [body.light-theme_&]:bg-white">
          <span className="text-[10px] text-emerald-400 uppercase font-black tracking-wider block">Sisa Kas Fisik Gudang</span>
          <span className="text-base sm:text-lg font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono block mt-0.5">
            Rp {remainingBalance.toLocaleString('id-ID')}
          </span>
          <span className="text-[10px] text-emerald-500 font-bold block mt-0.5">
            Tersedia di Brankas Kasir
          </span>
        </div>

        {/* Dalam Antrean Verifikasi & Approval */}
        <div className="glass-panel petty-card-amber p-3.5 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] hover:shadow-[0_0_20px_rgba(245,158,11,0.4)] transition-all [body.light-theme_&]:bg-white">
          <span className="text-[10px] text-slate-400 uppercase font-black tracking-wider block">Dalam Proses Verifikasi</span>
          <span className="text-base sm:text-lg font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono block mt-0.5">
            Rp {pendingTotal.toLocaleString('id-ID')}
          </span>
          <span className="text-[10px] text-amber-500 font-bold block mt-0.5">
            {verifyFinanceCount} Verif. Finance · {pendingManagerItems.length} Approval Manager
          </span>
        </div>
      </div>

      {/* Form Input Cepat Beban Kas Kecil */}
      <div className="glass-panel p-4 rounded-xl border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)] hover:shadow-[0_0_20px_rgba(16,185,129,0.35)] transition-all [body.light-theme_&]:bg-white [body.light-theme_&]:border-emerald-300">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                Pencatatan Cepat Pengeluaran Kas Kecil Operasional
              </h3>
              <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Input pengeluaran BBM, makan supir, perlengkapan & pengemasan, serta pemeliharaan gudang/aset
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800 font-bold">
            PENGAJU → FINANCE (CHECKER) → MANAGER
          </span>
        </div>

        <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
              Kategori Beban:
            </label>
            <select
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value as PettyCashCategory)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 font-sans"
            >
              <option value="BBM Armada">BBM Armada</option>
              <option value="Uang Makan / Jalan Supir">Uang Makan / Jalan Supir</option>
              <option value="Pembelian Perlengkapan Gudang">Pembelian Perlengkapan Gudang</option>
              <option value="Tambal Ban & Servis Ringan">Tambal Ban & Servis Ringan</option>
              <option value="Maintenance Peralatan Kantor">Maintenance Peralatan Kantor</option>
              <option value="Operasional Distributor Lainnya">Operasional Distributor Lainnya</option>
            </select>
          </div>

          <div>
            <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
              Nominal Beban (Rp):
            </label>
            <div className="relative">
              <span className="absolute left-2.5 top-2 text-slate-400 font-mono text-[11px]">Rp</span>
              <input
                type="number"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="100.000"
                required
                min={1000}
                className="w-full pl-8 pr-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-emerald-400 font-mono font-bold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-emerald-700"
              />
            </div>
          </div>

          <div>
            <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
              Penerima Dana (Supir/Staf):
            </label>
            <input
              type="text"
              value={formRecipient}
              onChange={(e) => setFormRecipient(e.target.value)}
              placeholder="Contoh: Pak Bambang (Supir Pickup)"
              required
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
            />
          </div>

          <div>
            <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
              Keterangan Pengeluaran:
            </label>
            <input
              type="text"
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="Isi rincian pengeluaran..."
              required
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
            />
          </div>

          {formError && (
            <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2 p-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800 text-[11px] font-bold">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5">
              {formEvidenceUrl ? (
                <div className="relative w-12 h-12 rounded-lg overflow-hidden border border-cyan-500/50 shrink-0">
                  <img
                    src={formEvidenceUrl}
                    alt="Bukti Nota"
                    className="w-full h-full object-cover cursor-pointer"
                    onClick={() =>
                      setLightboxImage({ url: formEvidenceUrl, title: 'Preview Bukti Foto / Nota Kas Kecil' })
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setFormEvidenceUrl('')}
                    aria-label="Hapus bukti foto"
                    className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white force-text-white cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              ) : (
                <label className="px-3 py-2 rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 [body.light-theme_&]:text-cyan-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors">
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>{isCompressing ? 'Memproses...' : 'Unggah Foto / Nota *'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => void handleUploadEvidence(e.target.files?.[0])}
                  />
                </label>
              )}
              <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Wajib foto nota/struk untuk biaya &gt; Rp 0. Pos awal:{' '}
                <strong className="font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700">
                  {mapPettyCashCategoryToExpenseAccount(formCategory)}
                </strong>
              </span>
            </div>

            <button
              type="submit"
              className="px-5 py-2 rounded-full pillow text-white force-text-white font-black text-xs transition-all cursor-pointer flex items-center gap-2 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 text-white force-text-white" />
              <span className="text-white force-text-white">Kirim ke Verifikasi Finance</span>
            </button>
          </div>
        </form>
      </div>

      {/* Tabel Log Kas Kecil & Otorisasi Manager */}
      <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden shadow-sm">
        <div className="p-3 bg-slate-950/80 [body.light-theme_&]:bg-slate-100 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-cyan-400" />
              <span>Buku Kas Kecil & Otorisasi Pengeluaran Hari Ini</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              ({filteredItems.length} Catatan)
            </span>
          </div>

          <div className="flex items-center gap-2 text-[10.5px]">
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10.5px]"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="BBM Armada">BBM Armada</option>
              <option value="Uang Makan / Jalan Supir">Uang Makan Supir</option>
              <option value="Pembelian Perlengkapan Gudang">Perlengkapan Gudang</option>
              <option value="Tambal Ban & Servis Ringan">Tambal Ban & Servis</option>
              <option value="Maintenance Peralatan Kantor">Maintenance Peralatan</option>
              <option value="Operasional Distributor Lainnya">Operasional Lainnya</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10.5px]"
            >
              <option value="ALL">Semua Status</option>
              <option value="MENUNGGU_VERIFIKASI_FINANCE">Menunggu Verifikasi Finance</option>
              <option value="MENUNGGU_PERSETUJUAN">Menunggu Approval Manager</option>
              <option value="DISETUJUI">Disetujui / Lunas</option>
              <option value="DITOLAK">Ditolak</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-200 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">ID & Waktu</th>
                <th className="py-2.5 px-3">Kategori Beban</th>
                <th className="py-2.5 px-3">Keterangan & Penerima</th>
                <th className="py-2.5 px-3 text-right">Nominal (Rp)</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-center">Otorisasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-200 text-[11px]">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Belum ada pengeluaran kas kecil pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono">
                      <strong className="text-white [body.light-theme_&]:text-slate-900 block leading-tight">
                        {item.id}
                      </strong>
                      <span className="text-[10px] text-slate-400">
                        {item.date} • {item.time}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        {getCategoryIcon(item.category)}
                        <span className="font-semibold text-slate-200 [body.light-theme_&]:text-slate-800">
                          {item.category}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-start gap-2">
                        {item.evidencePhotoUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: item.evidencePhotoUrl!,
                                title: `Bukti Kas Kecil · ${item.id} (${item.category})`,
                              })
                            }
                            className="relative w-9 h-9 rounded-lg overflow-hidden border border-cyan-500/50 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                            title="Klik untuk memperbesar bukti foto/nota"
                          >
                            <img src={item.evidencePhotoUrl} alt="Bukti" className="w-full h-full object-cover" />
                            <ZoomIn className="w-2.5 h-2.5 text-white force-text-white absolute bottom-0.5 right-0.5 drop-shadow" />
                          </button>
                        )}
                        <div className="min-w-0">
                          <p className="text-slate-300 [body.light-theme_&]:text-slate-700 leading-snug">
                            {item.description}
                          </p>
                          <span className="text-[10px] text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono block mt-0.5">
                            Penerima: {item.recipientName} · COA {item.coaCode || mapPettyCashCategoryToExpenseAccount(item.category)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-400 [body.light-theme_&]:text-rose-600">
                      Rp {item.amount.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {item.status === 'DISETUJUI' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 border border-emerald-500/40 whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>DISETUJUI / LUNAS</span>
                        </span>
                      )}
                      {item.status === 'MENUNGGU_VERIFIKASI_FINANCE' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-sky-500/20 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800 border border-sky-500/40 whitespace-nowrap">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>MENUNGGU VERIFIKASI FINANCE</span>
                        </span>
                      )}
                      {item.status === 'MENUNGGU_PERSETUJUAN' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 border border-amber-500/40 whitespace-nowrap">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>MENUNGGU APPROVAL MANAGER</span>
                        </span>
                      )}
                      {item.status === 'DITOLAK' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-rose-500/20 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800 border border-rose-500/40 whitespace-nowrap">
                          <X className="w-3 h-3 shrink-0" />
                          <span>DITOLAK</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {item.status === 'MENUNGGU_VERIFIKASI_FINANCE' ? (
                        <div className="flex flex-col items-center gap-1.5">
                          <select
                            value={draftCoaMap[item.id] || item.coaCode || mapPettyCashCategoryToExpenseAccount(item.category)}
                            onChange={(e) =>
                              setDraftCoaMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            aria-label={`Pilih COA untuk ${item.id}`}
                            className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[9.5px] font-mono text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 max-w-[175px]"
                          >
                            {PETTY_CASH_COA_OPTIONS.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleForwardToManager(
                                  item.id,
                                  item.coaCode || mapPettyCashCategoryToExpenseAccount(item.category)
                                )
                              }
                              className="px-2.5 py-1 rounded-full pillow text-white force-text-white font-bold text-[9.5px] flex items-center gap-1 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                              title="Verifikasi bukti & pos COA lalu ajukan approval ke Manager"
                            >
                              <Send className="w-2.5 h-2.5 text-white force-text-white" />
                              <span className="text-white force-text-white">Ajukan Approval ke Manager</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReject(item.id)}
                              className="px-2 py-1 rounded-full bg-rose-700 hover:bg-rose-600 text-white font-bold force-text-white text-[9.5px] cursor-pointer transition-colors"
                              title="Tolak pengajuan"
                            >
                              Tolak
                            </button>
                          </div>
                        </div>
                      ) : item.status === 'MENUNGGU_PERSETUJUAN' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-400 [body.light-theme_&]:text-amber-700 font-bold">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>Read-only · Tunggu Manager</span>
                        </span>
                      ) : item.status === 'DISETUJUI' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400/90 [body.light-theme_&]:text-emerald-700">
                          <Check className="w-3 h-3 shrink-0" />
                          <span>Disahkan {item.approvedAt || approverLabel}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-rose-400/90 [body.light-theme_&]:text-rose-700">
                          {item.rejectionReason || 'Ditolak'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-xl w-full rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white force-text-white truncate">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Tutup preview"
                className="p-1 rounded-full bg-slate-800 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 flex items-center justify-center bg-black/50 max-h-[75vh] overflow-auto">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[68vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

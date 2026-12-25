import React, { useState, useEffect } from 'react';
import {
  DistOutletProfile,
  DistOutletTier,
  loadDistOutletsFromStore,
  saveDistOutletToStore,
  logDistAuditToStore,
  DIST_OUTLETS_UPDATED_EVENT,
} from '../../services/distOutletStore';
import {
  Store,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  UserCheck,
  Calendar,
  DollarSign,
  Image as ImageIcon,
  X,
  AlertTriangle,
  Building2,
  FileText,
  Eye,
  Printer,
  MessageSquare,
  Share2,
} from 'lucide-react';

interface NooApprovalPanelProps {
  onNotify?: (msg: string) => void;
}

export const NooApprovalPanel: React.FC<NooApprovalPanelProps> = ({ onNotify }) => {
  const [outlets, setOutlets] = useState<DistOutletProfile[]>([]);
  const [selectedImage, setSelectedImage] = useState<{ url: string; title: string } | null>(null);
  const [printableLetterOutlet, setPrintableLetterOutlet] = useState<DistOutletProfile | null>(null);

  // Decision state map per outlet ID
  const [decisionState, setDecisionState] = useState<Record<string, {
    finalTier: DistOutletTier;
    paymentTerms: string;
    creditLimit: number;
    rejectionReason: string;
  }>>({});

  const [rejectingId, setRejectingId] = useState<string | null>(null);

  const loadData = async () => {
    const list = await loadDistOutletsFromStore();
    setOutlets(list);

    // Initialize decision states for pending outlets
    const pending = list.filter((o) => o.noo_status === 'PENDING_APPROVAL');
    const newMap: Record<string, any> = {};
    pending.forEach((o) => {
      newMap[o.id] = {
        finalTier: o.proposed_tier || o.tier || 'Warung',
        paymentTerms: o.payment_terms || 'Tunai / COD',
        creditLimit: o.creditLimit || 0,
        rejectionReason: '',
      };
    });
    setDecisionState(newMap);
  };

  useEffect(() => {
    void loadData();
    const handleUpdate = () => {
      void loadData();
    };
    window.addEventListener(DIST_OUTLETS_UPDATED_EVENT, handleUpdate);
    return () => {
      window.removeEventListener(DIST_OUTLETS_UPDATED_EVENT, handleUpdate);
    };
  }, []);

  const pendingNooOutlets = outlets.filter((o) => o.noo_status === 'PENDING_APPROVAL');
  const approvedOrRejectedOutlets = outlets.filter((o) => o.noo_status === 'APPROVED' || o.noo_status === 'REJECTED');

  const handleUpdateField = (outletId: string, field: string, value: any) => {
    setDecisionState((prev) => ({
      ...prev,
      [outletId]: {
        ...(prev[outletId] || {
          finalTier: 'Warung',
          paymentTerms: 'Tunai / COD',
          creditLimit: 0,
          rejectionReason: '',
        }),
        [field]: value,
      },
    }));
  };

  const handleApprove = async (outlet: DistOutletProfile) => {
    const config = decisionState[outlet.id] || {
      finalTier: outlet.proposed_tier || 'Warung',
      paymentTerms: 'Tunai / COD',
      creditLimit: 0,
    };

    const nowIso = new Date().toISOString();
    const nowFormatted = new Date().toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB';

    let topDays = 7;
    if (config.paymentTerms.toLowerCase().includes('14')) topDays = 14;
    else if (config.paymentTerms.toLowerCase().includes('30')) topDays = 30;
    else if (config.paymentTerms.toLowerCase().includes('cod') || config.paymentTerms.toLowerCase().includes('tunai')) topDays = 0;

    const updated: DistOutletProfile = {
      ...outlet,
      tier: config.finalTier,
      payment_terms: config.paymentTerms,
      creditLimit: Number(config.creditLimit) || 0,
      topDays,
      noo_status: 'APPROVED',
      disetujui_oleh: 'Executive Manager / AR Kantor',
      waktu_approval: nowFormatted,
      updated_at: nowIso,
      version_number: (outlet.version_number || 1) + 1,
    };

    await saveDistOutletToStore(updated);
    await logDistAuditToStore(
      'Executive Manager / AR',
      'NOO_MITRA_APPROVED',
      `Menyetujui Pengajuan New Open Outlet (NOO) ${outlet.storeName} (${outlet.outletCode}). Tier Final: ${config.finalTier}, Ketentuan Bayar: ${config.paymentTerms}, Plafon: Rp ${(Number(config.creditLimit) || 0).toLocaleString('id-ID')}. Disetujui oleh Executive Manager.`,
      outlet.id
    );

    if (onNotify) {
      onNotify(`✓ Mitra Baru ${outlet.storeName} berhasil disetujui (Status: ACTIVE, Tier: ${config.finalTier})!`);
    }
    setPrintableLetterOutlet(updated);
    void loadData();
  };

  const handleReject = async (outlet: DistOutletProfile) => {
    const config = decisionState[outlet.id] || {};
    const reason = (config.rejectionReason || '').trim();
    if (!reason) {
      if (onNotify) onNotify('⚠️ Harap masukkan alasan penolakan pengajuan mitra.');
      return;
    }

    const nowFormatted = new Date().toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB';

    const updated: DistOutletProfile = {
      ...outlet,
      noo_status: 'REJECTED',
      rejection_reason: reason,
      disetujui_oleh: 'Executive Manager / AR Kantor',
      waktu_approval: nowFormatted,
      updated_at: new Date().toISOString(),
      version_number: (outlet.version_number || 1) + 1,
    };

    await saveDistOutletToStore(updated);
    await logDistAuditToStore(
      'Executive Manager / AR',
      'NOO_MITRA_REJECTED',
      `Menolak Pengajuan NOO ${outlet.storeName} (${outlet.outletCode}). Alasan: ${reason}`,
      outlet.id
    );

    if (onNotify) {
      onNotify(`✕ Pengajuan NOO ${outlet.storeName} ditolak.`);
    }
    setRejectingId(null);
    void loadData();
  };

  const handleSendWhatsAppActivation = (outlet: DistOutletProfile) => {
    const phone = (outlet.phone || '08123456789').replace(/\D/g, '');
    const cleanPhone = phone.startsWith('0') ? '62' + phone.slice(1) : phone;

    const text =
      `*SURAT PERSETUJUAN KEMITRAAN & AKTIVASI OUTLET (NOO)*\n` +
      `-------------------------------------------------\n` +
      `No. Surat: *${outlet.noo_letter_number || 'NOO/2026/12/001'}*\n` +
      `Nama Toko: *${outlet.storeName}*\n` +
      `Pemilik: ${outlet.ownerName} (${outlet.phone})\n` +
      `Alamat / Rute: ${outlet.route}\n\n` +
      `*KETENTUAN KEMITRAAN RESMI KANTOR:*\n` +
      `• Tier Harga Final: *${outlet.tier}*\n` +
      `• Ketentuan Pembayaran: *${outlet.payment_terms || 'Tunai / COD'}*\n` +
      `• Plafon Kredit B2B: *Rp ${(outlet.creditLimit || 0).toLocaleString('id-ID')}*\n` +
      `• Status: *DISETUJUI & AKTIF (ACTIVE)*\n` +
      `-------------------------------------------------\n` +
      `Mitra telah resmi terdaftar dalam sistem distribusi pusat. Selamat bergabung dalam jaringan distribusi kami! 🙏📦💧`;

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="space-y-4">
      {/* Lightbox Modal for Photo Preview */}
      {selectedImage && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 animate-fadeIn">
          <div className="relative max-w-3xl w-full bg-slate-900 border border-slate-700 rounded-2xl p-4 shadow-2xl flex flex-col items-center">
            <div className="w-full flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-cyan-400" />
                <span>{selectedImage.title}</span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-xl border border-slate-800 bg-slate-950 flex items-center justify-center p-2">
              <img
                src={selectedImage.url}
                alt={selectedImage.title}
                className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE DIGITAL SURAT PERSETUJUAN MITRA (MODAL) */}
      {printableLetterOutlet && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-fadeIn overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl max-w-3xl w-full shadow-2xl p-6 sm:p-8 space-y-6 my-auto print:m-0 print:p-0 print:shadow-none">
            {/* Action Bar (Hidden on print) */}
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <span className="text-xs font-black uppercase text-indigo-700 tracking-wider flex items-center gap-1.5">
                <Printer className="w-4 h-4" />
                <span>Surat Persetujuan &amp; Aktivasi Mitra Baru (NOO)</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendWhatsAppActivation(printableLetterOutlet)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Kirim WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak / Simpan PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintableLetterOutlet(null)}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Document Body */}
            <div id="printable-noo-document" className="space-y-5 text-xs text-slate-800">
              {/* Header Letterhead */}
              <div className="border-b-2 border-slate-900 pb-3 flex justify-between items-start">
                <div>
                  <h1 className="text-lg font-black tracking-wider text-slate-900 uppercase">
                    PT ARGUS DISTRIBUSI LOGISTIK
                  </h1>
                  <p className="text-[11px] text-slate-600">
                    Depo Pusat Distribusi FMCG, AMDK &amp; Multi-Distributor Subang Raya
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Jl. Raya Logistik Distribusi No. 88 • Telp: (0260) 412345 • Email: partnership@argusdistribusi.co.id
                  </p>
                </div>
                <div className="text-right">
                  <div className="px-2.5 py-1 rounded bg-slate-900 text-white font-black text-xs uppercase tracking-widest inline-block">
                    SURAT PERSETUJUAN NOO
                  </div>
                  <p className="text-[11px] font-mono font-bold mt-1 text-slate-900">
                    No: {printableLetterOutlet.noo_letter_number || 'NOO/2026/12/001'}
                  </p>
                </div>
              </div>

              {/* Outlet Identity & Location Info */}
              <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Identitas Pangkalan / Toko:</span>
                  <strong className="text-sm font-black text-slate-900 block">{printableLetterOutlet.storeName}</strong>
                  <span className="text-[11px] text-slate-700 block">Pemilik: <b>{printableLetterOutlet.ownerName}</b> ({printableLetterOutlet.phone})</span>
                  <span className="text-[10.5px] text-slate-600 block">Alamat / Rute: {printableLetterOutlet.route}</span>
                  <span className="text-[10px] font-mono text-cyan-800 block">Kode Outlet: {printableLetterOutlet.outletCode}</span>
                </div>
                <div className="text-right space-y-1">
                  <div>
                    <span className="text-slate-500">Tanggal Pengajuan: </span>
                    <strong className="font-mono text-slate-900">{printableLetterOutlet.waktu_pengajuan || 'Hari Ini'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Tanggal Approval: </span>
                    <strong className="font-mono text-emerald-800">{printableLetterOutlet.waktu_approval || 'Hari Ini'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Status Kemitraan: </span>
                    <strong className="text-emerald-700 font-bold uppercase">DISETUJUI (ACTIVE)</strong>
                  </div>
                </div>
              </div>

              {/* Approved Commercial Terms */}
              <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl space-y-2 text-xs">
                <span className="font-black text-emerald-900 uppercase block tracking-wide">
                  Ketentuan Komersial &amp; Plafon Kredit Yang Ditetapkan Kantor:
                </span>
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-200 text-center">
                    <span className="text-[10px] text-slate-500 block uppercase font-sans">Tier Harga Final</span>
                    <strong className="text-sm font-black text-emerald-800">{printableLetterOutlet.tier}</strong>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-200 text-center">
                    <span className="text-[10px] text-slate-500 block uppercase font-sans">Ketentuan Bayar</span>
                    <strong className="text-sm font-black text-emerald-800">{printableLetterOutlet.payment_terms || 'Tunai / COD'}</strong>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-200 text-center">
                    <span className="text-[10px] text-slate-500 block uppercase font-sans">Plafon Kredit B2B</span>
                    <strong className="text-sm font-black text-emerald-800">Rp {(printableLetterOutlet.creditLimit || 0).toLocaleString('id-ID')}</strong>
                  </div>
                </div>
              </div>

              {/* 3 Photo Proofs Preview in Document */}
              <div className="space-y-1.5">
                <span className="font-bold text-slate-700 block text-[11px]">Dokumentasi Survei Lapangan (3 Foto Bukti):</span>
                <div className="grid grid-cols-3 gap-3">
                  <div className="aspect-video rounded-lg overflow-hidden bg-slate-100 border border-slate-300 flex items-center justify-center">
                    {printableLetterOutlet.noo_photos?.frontStore ? (
                      <img src={printableLetterOutlet.noo_photos.frontStore} alt="Tampak Depan" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[10px] text-slate-400">Plang Toko</span>
                    )}
                  </div>
                  <div className="aspect-video rounded-lg overflow-hidden bg-slate-100 border border-slate-300 flex items-center justify-center">
                    {printableLetterOutlet.noo_photos?.interior ? (
                      <img src={printableLetterOutlet.noo_photos.interior} alt="Area Dalam" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[10px] text-slate-400">Area Dalam</span>
                    )}
                  </div>
                  <div className="aspect-video rounded-lg overflow-hidden bg-slate-100 border border-slate-300 flex items-center justify-center">
                    {printableLetterOutlet.noo_photos?.ownerId ? (
                      <img src={printableLetterOutlet.noo_photos.ownerId} alt="Pemilik" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[10px] text-slate-400">Pemilik/KTP</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Tanda Tangan & Blok Pengesahan */}
              <div className="grid grid-cols-2 gap-8 pt-6 border-t border-slate-200 text-center text-xs">
                <div>
                  <span className="text-slate-500 block mb-12">Diajukan Oleh (Kanvaser Lapangan):</span>
                  <div className="font-bold text-slate-900 border-t border-dashed border-slate-400 pt-1 w-44 mx-auto">
                    ( {printableLetterOutlet.diajukan_oleh || 'Kanvaser Lapangan'} )
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 block mb-2">Disetujui Oleh (Executive Manager / AR):</span>
                  <div className="p-2 bg-emerald-50 border border-emerald-300 rounded-lg inline-block text-[10px] text-emerald-800 font-mono mb-2">
                    ✓ TERVERIFIKASI &amp; AKTIF<br />
                    {printableLetterOutlet.waktu_approval || 'Selesai'}
                  </div>
                  <div className="font-bold text-slate-900 border-t border-dashed border-slate-400 pt-1 w-44 mx-auto">
                    ( {printableLetterOutlet.disetujui_oleh || 'Executive Manager'} )
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Header Banner */}
      <div className="glass-panel p-3.5 sm:p-4 rounded-xl border border-cyan-900/60 [body.light-theme_&]:bg-white [body.light-theme_&]:border-cyan-300 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-600 to-blue-700 flex items-center justify-center text-white shadow-[0_0_15px_rgba(6,182,212,0.4)] border border-cyan-400/50">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900 tracking-wide uppercase">
                Approval Mitra Baru (New Open Outlet - NOO)
              </h2>
              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                {pendingNooOutlets.length} Antrean Pending
              </span>
            </div>
            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
              Verifikasi survei lapangan kanvaser, tinjau 3 foto bukti toko, tetapkan tier harga final, dan tentukan plafon kredit.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/80 [body.light-theme_&]:bg-slate-100 border border-slate-800 [body.light-theme_&]:border-slate-300 text-xs font-mono">
          <span className="text-slate-400">Total Approved:</span>
          <strong className="text-emerald-400 font-black">{outlets.filter((o) => o.noo_status === 'APPROVED').length} Toko</strong>
        </div>
      </div>

      {/* Antrean PENDING_APPROVAL List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-black uppercase text-slate-300 [body.light-theme_&]:text-slate-700 tracking-wider flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <span>Antrean Pengajuan Mitra Baru Menunggu Persetujuan ({pendingNooOutlets.length})</span>
          </h3>
        </div>

        {pendingNooOutlets.length === 0 ? (
          <div className="glass-panel p-8 text-center rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 text-slate-400 space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <p className="text-sm font-bold text-white [body.light-theme_&]:text-slate-900">
              Tidak ada antrean pengajuan NOO yang tertunda.
            </p>
            <p className="text-xs text-slate-500">
              Semua pengajuan mitra baru dari modul Kanvaser telah diproses.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {pendingNooOutlets.map((outlet) => {
              const config = decisionState[outlet.id] || {
                finalTier: outlet.proposed_tier || 'Warung',
                paymentTerms: 'Tunai / COD',
                creditLimit: 0,
                rejectionReason: '',
              };
              const photos = outlet.noo_photos || {};

              return (
                <div
                  key={outlet.id}
                  className="glass-panel rounded-2xl border-2 border-cyan-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-cyan-300 overflow-hidden shadow-xl p-4 sm:p-5 space-y-4"
                >
                  {/* Top Bar: Store Name & Status Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          PENDING APPROVAL
                        </span>
                        <span className="text-[11px] font-mono text-cyan-400">{outlet.outletCode}</span>
                        {outlet.noo_letter_number && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                            {outlet.noo_letter_number}
                          </span>
                        )}
                      </div>
                      <h4 className="text-base font-black text-white [body.light-theme_&]:text-slate-900 mt-1">
                        {outlet.storeName}
                      </h4>
                      <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600">
                        Pemilik: <strong className="text-slate-200 [body.light-theme_&]:text-slate-900">{outlet.ownerName}</strong> • {outlet.phone} • {outlet.route}
                      </p>
                    </div>

                    <div className="text-right space-y-1">
                      <div className="text-[11px] text-slate-400">
                        Diajukan oleh: <strong className="text-slate-200">{outlet.diajukan_oleh || 'Kanvaser Lapangan'}</strong>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 flex items-center justify-end gap-1">
                        <Calendar className="w-3 h-3 text-cyan-400" />
                        <span>{outlet.waktu_pengajuan || 'Hari Ini'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Middle Grid: Proposed Tier vs 3 Photos */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {/* Left: Survey Info & Proposed Tier */}
                    <div className="space-y-3 bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 text-xs">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Usulan Tier (Dari Kanvaser):</span>
                        <span className="inline-block mt-1 px-2.5 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 font-black text-xs">
                          {outlet.proposed_tier || outlet.tier || 'Warung'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Status Awal Sistem Kanvas:</span>
                        <p className="text-slate-300 font-medium mt-0.5">
                          Pembayaran terkunci: <strong className="text-emerald-400">Tunai / COD</strong><br />
                          Plafon Kredit: <strong className="text-amber-400">Rp 0</strong> (Menunggu Persetujuan Kantor)
                        </p>
                      </div>
                    </div>

                    {/* Right: 3 Photo Proofs */}
                    <div className="lg:col-span-2 space-y-2 bg-slate-950/60 [body.light-theme_&]:bg-slate-50 p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200">
                      <span className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Bukti Foto Survei Toko (3 Slot Wajib) — Klik untuk Memperbesar</span>
                      </span>

                      <div className="grid grid-cols-3 gap-2.5 pt-1">
                        {/* Foto 1: Tampak Depan */}
                        <div
                          onClick={() => photos.frontStore && setSelectedImage({ url: photos.frontStore, title: `Foto Tampak Depan - ${outlet.storeName}` })}
                          className="group relative aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-700 cursor-pointer flex flex-col items-center justify-center hover:border-cyan-400 transition-all shadow-sm"
                        >
                          {photos.frontStore ? (
                            <>
                              <img src={photos.frontStore} alt="Tampak Depan" className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Eye className="w-5 h-5 text-white" />
                              </div>
                            </>
                          ) : (
                            <span className="text-[10px] text-slate-500 font-mono">Tidak ada foto</span>
                          )}
                          <span className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-white text-center truncate">
                            1. Plang Toko
                          </span>
                        </div>

                        {/* Foto 2: Area Dalam / Rak */}
                        <div
                          onClick={() => photos.interior && setSelectedImage({ url: photos.interior, title: `Foto Area Dalam / Rak - ${outlet.storeName}` })}
                          className="group relative aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-700 cursor-pointer flex flex-col items-center justify-center hover:border-cyan-400 transition-all shadow-sm"
                        >
                          {photos.interior ? (
                            <>
                              <img src={photos.interior} alt="Area Dalam" className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Eye className="w-5 h-5 text-white" />
                              </div>
                            </>
                          ) : (
                            <span className="text-[10px] text-slate-500 font-mono">Tidak ada foto</span>
                          )}
                          <span className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-white text-center truncate">
                            2. Area Dalam / Rak
                          </span>
                        </div>

                        {/* Foto 3: Pemilik / KTP */}
                        <div
                          onClick={() => photos.ownerId && setSelectedImage({ url: photos.ownerId, title: `Foto Pemilik / KTP - ${outlet.storeName}` })}
                          className="group relative aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-700 cursor-pointer flex flex-col items-center justify-center hover:border-cyan-400 transition-all shadow-sm"
                        >
                          {photos.ownerId ? (
                            <>
                              <img src={photos.ownerId} alt="Pemilik / KTP" className="w-full h-full object-cover" />
                              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Eye className="w-5 h-5 text-white" />
                              </div>
                            </>
                          ) : (
                            <span className="text-[10px] text-slate-500 font-mono">Tidak ada foto</span>
                          )}
                          <span className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] font-bold text-white text-center truncate">
                            3. Pemilik / KTP
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Decision Controls: Final Tier, Payment Terms, Credit Limit, Approve/Reject */}
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <span className="text-xs font-black uppercase text-cyan-400 tracking-wide flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Kontrol Keputusan Manajer &amp; AR Kantor</span>
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* 1. Final Price Tier */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300">Tier Harga Final *</label>
                        <select
                          value={config.finalTier}
                          onChange={(e) => handleUpdateField(outlet.id, 'finalTier', e.target.value as DistOutletTier)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-cyan-400 cursor-pointer"
                        >
                          <option value="Grosir Besar">Grosir Besar (Tier 1)</option>
                          <option value="Semi-Grosir">Semi-Grosir (Tier 2)</option>
                          <option value="Warung">Warung / Toko (Tier 3)</option>
                          <option value="Horeka">Horeka (Hotel/Resto/Kafe)</option>
                        </select>
                      </div>

                      {/* 2. Payment Terms */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300">Ketentuan Pembayaran *</label>
                        <select
                          value={config.paymentTerms}
                          onChange={(e) => handleUpdateField(outlet.id, 'paymentTerms', e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-xs focus:outline-none focus:border-cyan-400 cursor-pointer"
                        >
                          <option value="Tunai / COD">Tunai / COD (Cash on Delivery)</option>
                          <option value="TOP 7 Hari">TOP 7 Hari (Tempo Normal)</option>
                          <option value="TOP 14 Hari">TOP 14 Hari (Grosir Besar)</option>
                          <option value="TOP 30 Hari">TOP 30 Hari (Horeka Khusus)</option>
                        </select>
                      </div>

                      {/* 3. Credit Limit */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300">Plafon Kredit (Rp) *</label>
                        <input
                          type="number"
                          min={0}
                          step={500000}
                          value={config.creditLimit}
                          onChange={(e) => handleUpdateField(outlet.id, 'creditLimit', Number(e.target.value) || 0)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 font-mono font-black text-xs focus:outline-none focus:border-cyan-400"
                          placeholder="3000000"
                        />
                      </div>
                    </div>

                    {/* Rejection input if rejecting */}
                    {rejectingId === outlet.id ? (
                      <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/50 space-y-2">
                        <label className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                          <span>Alasan Penolakan Pengajuan Mitra Baru *</span>
                        </label>
                        <input
                          type="text"
                          value={config.rejectionReason}
                          onChange={(e) => handleUpdateField(outlet.id, 'rejectionReason', e.target.value)}
                          placeholder="Contoh: Lokasi toko fiktif / tidak memenuhi syarat kelayakan kredit..."
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-rose-600 text-white text-xs focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setRejectingId(null)}
                            className="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold hover:bg-slate-700 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReject(outlet)}
                            className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shadow-md cursor-pointer flex items-center gap-1.5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Konfirmasi Tolak</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => setRejectingId(outlet.id)}
                          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-rose-600/30 text-rose-400 hover:text-rose-300 font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5 border border-rose-500/30"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak Pengajuan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprove(outlet)}
                          className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Setujui (Approve &amp; Aktifkan Mitra)</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* History Approved / Rejected */}
      {approvedOrRejectedOutlets.length > 0 && (
        <div className="space-y-3 pt-4">
          <h3 className="text-xs font-black uppercase text-slate-400 tracking-wider">
            Riwayat Keputusan Approval Mitra Baru ({approvedOrRejectedOutlets.length})
          </h3>
          <div className="glass-panel rounded-xl border border-slate-800 overflow-hidden shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-[10px] font-black uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-2.5">No. Surat &amp; Toko</th>
                  <th className="p-2.5">Kanvaser Pengaju</th>
                  <th className="p-2.5">Tier Final / Plafon</th>
                  <th className="p-2.5">Status Keputusan</th>
                  <th className="p-2.5 text-center">Cetak Surat &amp; WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 font-mono text-[11px]">
                {approvedOrRejectedOutlets.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-900/40">
                    <td className="p-2.5 font-sans">
                      <strong className="text-white block">{o.storeName}</strong>
                      <span className="text-[10px] text-cyan-400 font-mono">{o.outletCode}</span>
                      {o.noo_letter_number && (
                        <span className="block text-[9.5px] text-indigo-300 font-mono font-bold mt-0.5">
                          {o.noo_letter_number}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-sans text-slate-300">
                      {o.diajukan_oleh || 'Kanvaser Lapangan'}
                    </td>
                    <td className="p-2.5">
                      <span className="text-indigo-300 font-bold">{o.tier}</span><br />
                      <span className="text-[10px] text-emerald-400">Rp {(o.creditLimit || 0).toLocaleString('id-ID')}</span>
                    </td>
                    <td className="p-2.5 font-sans">
                      {o.noo_status === 'APPROVED' ? (
                        <span className="px-2 py-0.5 rounded text-[9.5px] font-bold bg-emerald-500/20 text-emerald-400">
                          DISETUJUI (ACTIVE)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[9.5px] font-bold bg-rose-500/20 text-rose-400" title={o.rejection_reason}>
                          DITOLAK: {o.rejection_reason || 'Tanpa alasan'}
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-center font-sans">
                      {o.noo_status === 'APPROVED' ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintableLetterOutlet(o)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10.5px] flex items-center gap-1 cursor-pointer shadow-sm"
                            title="Cetak / PDF Surat Persetujuan Mitra"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak Surat</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendWhatsAppActivation(o)}
                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10.5px] flex items-center gap-1 cursor-pointer shadow-sm"
                            title="Kirim Ringkasan via WhatsApp"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Kirim WA</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-500">-</span>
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
  );
};

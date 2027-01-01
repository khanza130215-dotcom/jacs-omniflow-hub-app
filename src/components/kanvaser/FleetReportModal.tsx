import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  Receipt,
  Send,
  Trash2,
  Truck,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import { ArmadaItem } from '../../types';
import {
  FINANCE_STORAGE_KEYS,
  FINANCE_STORE_UPDATED_EVENT,
  FleetFinanceStatus,
  ManualApBill,
  getEffectiveFleetBillStatus,
  loadFinanceArray,
  submitFleetExpenseDraftToFinance,
} from '../../services/financeApprovalStore';
import {
  FLEET_COSTS_UPDATED_EVENT,
  FLEET_REPORT_CATEGORIES,
  FleetFixedCostRecord,
  FleetOperationalStatus,
  FleetReportCategory,
  FleetReportType,
  FleetVariableCostRecord,
  calcVariableTotal,
  loadFleetFixedCosts,
  loadFleetVariableCosts,
  normalizePlate,
  resolveFinancePosForCategory,
  saveFleetFixedCosts,
  saveFleetVariableCosts,
} from '../executive/FleetMaintenanceCostPanel';

export interface FleetReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  armadaList: ArmadaItem[];
  onUpdateArmada?: (updated: ArmadaItem) => void;
  compressImage: (file: File) => Promise<string>;
  showToast: (msg: string) => void;
  defaultReporterName?: string;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount || 0).toLocaleString('id-ID')}`;
}

export const FleetReportModal: React.FC<FleetReportModalProps> = ({
  isOpen,
  onClose,
  armadaList,
  onUpdateArmada,
  compressImage,
  showToast,
  defaultReporterName,
}) => {
  const [modalTab, setModalTab] = useState<'create' | 'history'>('create');
  const [fixedCosts, setFixedCosts] = useState<FleetFixedCostRecord[]>(() => loadFleetFixedCosts());
  const [variableCosts, setVariableCosts] = useState<FleetVariableCostRecord[]>(() =>
    loadFleetVariableCosts()
  );
  const [apBills, setApBills] = useState<ManualApBill[]>(() =>
    loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills)
  );

  // Form states
  const [plateNumber, setPlateNumber] = useState<string>('');
  const [reportType, setReportType] = useState<FleetReportType>('INSIDENTAL');
  const [category, setCategory] = useState<FleetReportCategory>('Rusak / Mogok');
  const [amountInput, setAmountInput] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [markInService, setMarkInService] = useState<boolean>(true);
  const [autoSubmitFinance, setAutoSubmitFinance] = useState<boolean>(true);
  const [damagePhotoUrl, setDamagePhotoUrl] = useState<string>('');
  const [receiptPhotoUrl, setReceiptPhotoUrl] = useState<string>('');
  const [isUploadingDamage, setIsUploadingDamage] = useState<boolean>(false);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // Live sync across tabs & Finance approvals
  useEffect(() => {
    const sync = () => {
      setFixedCosts(loadFleetFixedCosts());
      setVariableCosts(loadFleetVariableCosts());
      setApBills(loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills));
    };
    window.addEventListener(FLEET_COSTS_UPDATED_EVENT, sync);
    window.addEventListener(FINANCE_STORE_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FLEET_COSTS_UPDATED_EVENT, sync);
      window.removeEventListener(FINANCE_STORE_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const unitOptions = useMemo(() => {
    const map = new Map<
      string,
      { plate: string; vehicleLabel: string; driverName: string; isWorkshop: boolean }
    >();
    armadaList.forEach((a) => {
      const p = normalizePlate(a.plateNumber);
      if (!p) return;
      const fixedMatch = fixedCosts.find((f) => normalizePlate(f.plateNumber) === p);
      map.set(p, {
        plate: p,
        vehicleLabel: a.vehicleType || 'Armada',
        driverName: a.driverName || '',
        isWorkshop: a.status === 'Servis' || fixedMatch?.operationalStatus === 'Servis',
      });
    });
    fixedCosts.forEach((f) => {
      const p = normalizePlate(f.plateNumber);
      if (!p || map.has(p)) return;
      map.set(p, {
        plate: p,
        vehicleLabel: f.vehicleLabel || 'Armada',
        driverName: f.driverName || '',
        isWorkshop: f.operationalStatus === 'Servis',
      });
    });
    return Array.from(map.values());
  }, [armadaList, fixedCosts]);

  useEffect(() => {
    if (isOpen && !plateNumber && unitOptions.length > 0) {
      setPlateNumber(unitOptions[0].plate);
    }
    if (isOpen) {
      setErrorText(null);
    }
  }, [isOpen, plateNumber, unitOptions]);

  const numericAmount = Math.max(0, Math.round(Number(amountInput) || 0));
  const posMeta = useMemo(() => resolveFinancePosForCategory(category), [category]);
  const requiresDamagePhoto = category === 'Rusak / Mogok';
  const requiresReceiptPhoto = numericAmount > 0;

  const recentReports = useMemo(() => {
    return [...variableCosts].sort((a, b) =>
      (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || '')
    );
  }, [variableCosts]);

  if (!isOpen) return null;

  const handlePhotoUpload = async (
    file: File | undefined,
    kind: 'damage' | 'receipt'
  ) => {
    if (!file) return;
    setErrorText(null);
    if (kind === 'damage') setIsUploadingDamage(true);
    else setIsUploadingReceipt(true);
    try {
      const dataUrl = await compressImage(file);
      if (kind === 'damage') setDamagePhotoUrl(dataUrl);
      else setReceiptPhotoUrl(dataUrl);
    } catch {
      setErrorText('Gagal memproses foto. Coba ambil ulang gambar.');
    } finally {
      if (kind === 'damage') setIsUploadingDamage(false);
      else setIsUploadingReceipt(false);
    }
  };

  const resetForm = () => {
    setReportType('INSIDENTAL');
    setCategory('Rusak / Mogok');
    setAmountInput('');
    setNotes('');
    setMarkInService(true);
    setAutoSubmitFinance(true);
    setDamagePhotoUrl('');
    setReceiptPhotoUrl('');
    setErrorText(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);

    const cleanPlate = normalizePlate(plateNumber);
    if (!cleanPlate) {
      setErrorText('Pilih unit armada terlebih dahulu.');
      return;
    }

    if (requiresDamagePhoto && !damagePhotoUrl) {
      setErrorText('Foto Kondisi / Kerusakan wajib dilampirkan untuk kategori "Rusak / Mogok".');
      return;
    }

    if (requiresReceiptPhoto && !receiptPhotoUrl) {
      setErrorText('Foto Nota / Struk Pembayaran wajib dilampirkan jika Nominal Biaya > Rp 0.');
      return;
    }

    if (numericAmount > 0 && !notes.trim()) {
      setErrorText('Alasan / catatan singkat wajib diisi jika Nominal Biaya > Rp 0.');
      return;
    }

    const matchedUnit = unitOptions.find((u) => normalizePlate(u.plate) === cleanPlate);
    const reporterName =
      defaultReporterName?.trim() || matchedUnit?.driverName?.trim() || 'Kanvaser / Supir';
    const nowIso = new Date().toISOString();
    const todayIso = getTodayIso();
    const shouldLockUnit = reportType === 'INSIDENTAL' && markInService;

    const recordId = `VC-${Date.now()}`;
    const newRecord: FleetVariableCostRecord = {
      id: recordId,
      date: todayIso,
      plateNumber: cleanPlate,
      driverName: reporterName,
      reportType,
      reportCategory: category,
      reporterRole: 'Kanvaser / Supir',
      damagePhotoUrl: damagePhotoUrl || undefined,
      receiptPhotoUrl: receiptPhotoUrl || undefined,
      triggeredServiceLock: shouldLockUnit,
      fuelCost: category === 'BBM / Tol' ? numericAmount : 0,
      tollCost: 0,
      parkingCost: 0,
      tripAllowance: 0,
      repairServiceCost: category === 'BBM / Tol' ? 0 : numericAmount,
      tripCount: category === 'BBM / Tol' ? 1 : 0,
      distanceKm: 0,
      notes: notes.trim(),
      createdAt: nowIso,
    };

    // 1. Optional instant forward to Finance (locked read-only "Menunggu Finance" until paid)
    let submittedBillNumber = '';
    if (numericAmount > 0 && autoSubmitFinance) {
      const breakdownNote = [
        reportType === 'INSIDENTAL' ? '[Insidental / Darurat]' : '[Rutin / Bulanan]',
        `Kategori: ${category}`,
        'Pelapor: Kanvaser / Supir',
        notes.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const finRes = submitFleetExpenseDraftToFinance({
        sourceType: 'VARIABLE_COST',
        sourceId: recordId,
        plateNumber: cleanPlate,
        driverName: reporterName,
        docType: posMeta.docType,
        dueDate: todayIso,
        amount: numericAmount,
        notes: breakdownNote,
        damagePhotoUrl: damagePhotoUrl || undefined,
        receiptPhotoUrl: receiptPhotoUrl || undefined,
      });

      newRecord.financeStatus = 'DRAFT_FINANCE' as FleetFinanceStatus;
      newRecord.financeBillId = finRes.bill.id;
      newRecord.financeBillNumber = finRes.bill.billNumber;
      newRecord.financeSubmittedAt = nowIso;
      submittedBillNumber = finRes.bill.billNumber;
    }

    // 2. Save report into shared Fleet Variable/Field Reports store (visible immediately in Manager)
    const nextVarList = [newRecord, ...variableCosts];
    setVariableCosts(nextVarList);
    saveFleetVariableCosts(nextVarList);

    // 3. If Insidental / Darurat + Servis / Bengkel checked, immediately lock unit in SO & SJ
    if (shouldLockUnit) {
      const existingFixed = fixedCosts.find((f) => normalizePlate(f.plateNumber) === cleanPlate);
      const nextFixedList: FleetFixedCostRecord[] = existingFixed
        ? fixedCosts.map((f) =>
            normalizePlate(f.plateNumber) === cleanPlate
              ? {
                  ...f,
                  operationalStatus: 'Servis' as FleetOperationalStatus,
                  reportType: 'INSIDENTAL' as FleetReportType,
                  reportCategory: category,
                  reporterRole: 'Kanvaser / Supir',
                  damagePhotoUrl: damagePhotoUrl || f.damagePhotoUrl,
                  receiptPhotoUrl: receiptPhotoUrl || f.receiptPhotoUrl,
                  notes: notes.trim() || f.notes,
                  needsService: true,
                  updatedAt: nowIso,
                }
              : f
          )
        : [
            {
              id: `FC-${Date.now()}`,
              plateNumber: cleanPlate,
              vehicleLabel: matchedUnit?.vehicleLabel || 'Armada Distribusi',
              driverName: reporterName,
              operationalStatus: 'Servis' as FleetOperationalStatus,
              reportType: 'INSIDENTAL',
              reportCategory: category,
              reporterRole: 'Kanvaser / Supir',
              damagePhotoUrl: damagePhotoUrl || undefined,
              receiptPhotoUrl: receiptPhotoUrl || undefined,
              notes: notes.trim() || undefined,
              fixedDriverSalary: 0,
              annualTaxInsuranceKir: 0,
              monthlyInstallmentDeprec: 0,
              monthlyRoutineService: 0,
              needsService: true,
              nextServiceDate: todayIso,
              stnkExpiry: '',
              taxExpiry: '',
              kirExpiry: '',
              insuranceExpiry: '',
              updatedAt: nowIso,
            },
            ...fixedCosts,
          ];
      setFixedCosts(nextFixedList);
      saveFleetFixedCosts(nextFixedList);

      if (onUpdateArmada) {
        const matchedArmada = armadaList.find((a) => normalizePlate(a.plateNumber) === cleanPlate);
        if (matchedArmada && matchedArmada.status !== 'Servis') {
          onUpdateArmada({ ...matchedArmada, status: 'Servis' });
        }
      }
    }

    setApBills(loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills));

    const summaryParts = [
      `Laporan ${category} ${cleanPlate} terkirim ke Manager`,
      shouldLockUnit ? 'unit dikunci Servis / Bengkel di SO & SJ' : '',
      submittedBillNumber ? `diteruskan ke Finance (${posMeta.code} • ${submittedBillNumber})` : '',
    ].filter(Boolean);

    showToast(`✅ ${summaryParts.join(' · ')}.`);
    resetForm();
    setModalTab('history');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lapor Armada"
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-200 shadow-2xl overflow-hidden">
        {/* Hero Pillowy Header */}
        <div className="hero-pillow px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 relative z-10">
            <div className="w-9 h-9 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4 text-white force-text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white force-text-white leading-tight truncate">
                Lapor Armada
              </h3>
              <p className="text-[10.5px] text-white/85 force-text-white truncate">
                Pelapor: <strong>Kanvaser / Supir</strong> · Sinkron ke Manager, SO/SJ &amp; Finance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Lapor Armada"
            className="relative z-10 p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white force-text-white cursor-pointer transition-all"
          >
            <X className="w-4 h-4 text-white force-text-white" />
          </button>
        </div>

        {/* 2-Tab Pill Switcher */}
        <div className="px-4 py-2.5 bg-slate-950/60 [body.light-theme_&]:bg-slate-50 border-b border-slate-800 [body.light-theme_&]:border-slate-200 shrink-0">
          <div className="flex items-center gap-1 p-0.5 rounded-full bg-slate-200/80 dark:bg-[#0f172a] border border-slate-300/70 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalTab('create')}
              className={`flex-1 py-1.5 px-3 rounded-full text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                modalTab === 'create'
                  ? 'pillow text-white force-text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Send className={`w-3.5 h-3.5 ${modalTab === 'create' ? 'text-white force-text-white' : ''}`} />
              <span className={modalTab === 'create' ? 'text-white force-text-white' : ''}>Buat Laporan</span>
            </button>
            <button
              type="button"
              onClick={() => setModalTab('history')}
              className={`flex-1 py-1.5 px-3 rounded-full text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                modalTab === 'history'
                  ? 'pillow text-white force-text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Clock className={`w-3.5 h-3.5 ${modalTab === 'history' ? 'text-white force-text-white' : ''}`} />
              <span className={modalTab === 'history' ? 'text-white force-text-white' : ''}>
                Riwayat ({recentReports.length})
              </span>
            </button>
          </div>
        </div>

        {/* Body */}
        {modalTab === 'create' ? (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3 text-xs custom-scrollbar">
            {errorText && (
              <div className="flex items-start gap-2 p-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800 text-[11px] font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorText}</span>
              </div>
            )}

            {/* Unit Armada */}
            <div>
              <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                Pilih Unit Armada *
              </label>
              <div className="relative">
                <Truck className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  required
                  className="w-full h-10 pl-9 pr-3 rounded-full bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-blue-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                >
                  {unitOptions.length === 0 && (
                    <option value="">Belum ada armada terdaftar</option>
                  )}
                  {unitOptions.map((u) => (
                    <option key={u.plate} value={u.plate}>
                      {u.plate} · {u.vehicleLabel}
                      {u.isWorkshop ? ' [Servis / Bengkel]' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Jenis Laporan Toggle */}
            <div>
              <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                Jenis Laporan
              </label>
              <div className="flex items-center gap-1 p-1 rounded-full bg-slate-200/80 dark:bg-[#020617]/70 border border-slate-300/70 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setReportType('RUTIN');
                    setMarkInService(false);
                  }}
                  className={`flex-1 py-2 px-3 rounded-full text-[11px] font-bold cursor-pointer transition-all ${
                    reportType === 'RUTIN'
                      ? 'pillow text-white force-text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className={reportType === 'RUTIN' ? 'text-white force-text-white' : ''}>
                    Rutin / Bulanan
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportType('INSIDENTAL')}
                  className={`flex-1 py-2 px-3 rounded-full text-[11px] font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                    reportType === 'INSIDENTAL'
                      ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white force-text-white shadow-[0_6px_14px_-4px_rgba(244,63,94,0.55),inset_0_1px_0_rgba(255,255,255,0.35)]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300'
                  }`}
                >
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      reportType === 'INSIDENTAL' ? 'text-white force-text-white' : ''
                    }`}
                  />
                  <span className={reportType === 'INSIDENTAL' ? 'text-white force-text-white' : ''}>
                    Insidental / Darurat
                  </span>
                </button>
              </div>
            </div>

            {/* Kategori 4 Pill */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600">
                  Kategori Laporan
                </label>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black border ${
                    posMeta.code === '6106'
                      ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-300 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:text-indigo-700'
                      : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-700'
                  }`}
                >
                  Pos {posMeta.code}: {posMeta.label}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {FLEET_REPORT_CATEGORIES.map((cat) => {
                  const isActive = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategory(cat);
                        setErrorText(null);
                      }}
                      className={`py-2 px-3 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                        isActive
                          ? cat === 'Rusak / Mogok'
                            ? 'bg-rose-600 border-rose-500 text-white force-text-white shadow-sm'
                            : 'pillow border-transparent text-white force-text-white'
                          : 'bg-slate-800/70 [body.light-theme_&]:bg-slate-100 border-slate-700 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-700 hover:border-blue-400'
                      }`}
                    >
                      <span className={isActive ? 'text-white force-text-white' : ''}>{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nominal Biaya & Catatan */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                  Biaya Estimasi / Realisasi (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setErrorText(null);
                  }}
                  placeholder="0"
                  className="w-full h-10 px-3 rounded-full bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-white focus:outline-none focus:border-blue-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                  Catatan Singkat
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ban bocor, isi pertalite, dll."
                  className="w-full h-10 px-3 rounded-full bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                />
              </div>
            </div>

            {/* Lampiran Bukti Wajib (Kamera / Upload + Preview Thumbnail) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Foto Kondisi / Kerusakan */}
              <div
                className={`p-2.5 rounded-2xl border ${
                  requiresDamagePhoto && !damagePhotoUrl
                    ? 'bg-rose-500/10 border-rose-500/45'
                    : 'bg-slate-950/60 [body.light-theme_&]:bg-slate-50 border-slate-800 [body.light-theme_&]:border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-[10.5px] font-bold text-slate-200 [body.light-theme_&]:text-slate-800 flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5 text-rose-400" />
                    <span>Foto Kondisi</span>
                  </span>
                  {requiresDamagePhoto && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white force-text-white text-[8.5px] font-black">
                      WAJIB
                    </span>
                  )}
                </div>

                {damagePhotoUrl ? (
                  <div className="relative w-full h-24 rounded-xl overflow-hidden border border-rose-500/40 group">
                    <img
                      src={damagePhotoUrl}
                      alt="Preview Foto Kondisi"
                      className="w-full h-full object-cover cursor-pointer"
                      onClick={() =>
                        setLightboxImage({ url: damagePhotoUrl, title: 'Preview Foto Kondisi / Kerusakan' })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setDamagePhotoUrl('')}
                      aria-label="Hapus foto kondisi"
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white force-text-white cursor-pointer hover:bg-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <label className="h-24 rounded-xl border-2 border-dashed border-slate-700 [body.light-theme_&]:border-slate-300 hover:border-rose-400 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors">
                    <Camera className="w-5 h-5 text-slate-400" />
                    <span className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      {isUploadingDamage ? 'Memproses...' : 'Ambil Foto / Upload'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handlePhotoUpload(e.target.files?.[0], 'damage')}
                    />
                  </label>
                )}
              </div>

              {/* Foto Nota / Struk Pembayaran */}
              <div
                className={`p-2.5 rounded-2xl border ${
                  requiresReceiptPhoto && !receiptPhotoUrl
                    ? 'bg-amber-500/10 border-amber-500/45'
                    : 'bg-slate-950/60 [body.light-theme_&]:bg-slate-50 border-slate-800 [body.light-theme_&]:border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-[10.5px] font-bold text-slate-200 [body.light-theme_&]:text-slate-800 flex items-center gap-1">
                    <Receipt className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Foto Nota / Struk</span>
                  </span>
                  {requiresReceiptPhoto && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[8.5px] font-black">
                      WAJIB
                    </span>
                  )}
                </div>

                {receiptPhotoUrl ? (
                  <div className="relative w-full h-24 rounded-xl overflow-hidden border border-cyan-500/40 group">
                    <img
                      src={receiptPhotoUrl}
                      alt="Preview Foto Nota"
                      className="w-full h-full object-cover cursor-pointer"
                      onClick={() =>
                        setLightboxImage({ url: receiptPhotoUrl, title: 'Preview Foto Nota / Struk' })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setReceiptPhotoUrl('')}
                      aria-label="Hapus foto nota"
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white force-text-white cursor-pointer hover:bg-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <label className="h-24 rounded-xl border-2 border-dashed border-slate-700 [body.light-theme_&]:border-slate-300 hover:border-cyan-400 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors">
                    <Receipt className="w-5 h-5 text-slate-400" />
                    <span className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      {isUploadingReceipt ? 'Memproses...' : 'Foto Nota / Upload'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handlePhotoUpload(e.target.files?.[0], 'receipt')}
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Sinkronisasi Toggles */}
            <div className="space-y-2">
              {reportType === 'INSIDENTAL' && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-[11px] font-semibold text-rose-200 [body.light-theme_&]:text-rose-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markInService}
                    onChange={(e) => setMarkInService(e.target.checked)}
                    className="mt-0.5 rounded accent-rose-600"
                  />
                  <span>
                    Ubah status unit menjadi <strong>Servis / Bengkel</strong> (otomatis menonaktifkan unit di dropdown penugasan Sales Order &amp; Surat Jalan).
                  </span>
                </label>
              )}

              {numericAmount > 0 && (
                <label className="flex items-start gap-2.5 p-2.5 rounded-2xl bg-blue-500/10 border border-blue-500/35 text-[11px] font-semibold text-cyan-200 [body.light-theme_&]:text-blue-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSubmitFinance}
                    onChange={(e) => setAutoSubmitFinance(e.target.checked)}
                    className="mt-0.5 rounded accent-blue-600"
                  />
                  <span>
                    Teruskan ke antrean <strong>Finance (Checker)</strong> pos <strong>{posMeta.code} {posMeta.label}</strong> (<em>Menunggu Verifikasi Finance → Approval Manager → Disetujui / Lunas</em>).
                  </span>
                </label>
              )}
            </div>

            {/* Sticky Submit Action */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-full border border-slate-700 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 px-4 rounded-full pillow text-white force-text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
              >
                <Send className="w-3.5 h-3.5 text-white force-text-white" />
                <span className="text-white force-text-white">Kirim Laporan Armada</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
            {recentReports.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Belum ada laporan armada tersimpan.
              </div>
            ) : (
              recentReports.map((rec) => {
                const total = calcVariableTotal(rec);
                const isInc = rec.reportType === 'INSIDENTAL';
                const pos = resolveFinancePosForCategory(rec.reportCategory);
                const effFin = getEffectiveFleetBillStatus(rec.id, apBills, rec.financeStatus);
                return (
                  <div
                    key={rec.id}
                    className="p-3 rounded-2xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900">
                            {rec.plateNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                              isInc
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700'
                                : 'bg-blue-500/15 border-blue-500/35 text-cyan-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:text-blue-700'
                            }`}
                          >
                            {isInc ? 'Insidental / Darurat' : 'Rutin / Bulanan'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-full bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-slate-300 text-[9px] font-semibold text-slate-300 [body.light-theme_&]:text-slate-700">
                            {rec.reportCategory || 'BBM / Tol'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                          {rec.date} · {rec.reporterRole || 'Supir'} · Pos {pos.code}
                        </div>
                      </div>

                      {effFin.status === 'LUNAS' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700 text-[9.5px] font-bold shrink-0">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>Disetujui / Lunas</span>
                        </span>
                      ) : effFin.status === 'DRAFT_FINANCE' ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-bold shrink-0 ${
                            effFin.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800'
                              : effFin.approvalStatus === 'DITOLAK_MANAGER'
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800'
                              : 'bg-sky-500/15 border-sky-500/40 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800'
                          }`}
                        >
                          <Lock className="w-2.5 h-2.5 shrink-0" />
                          <span>{effFin.stageLabel}</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 [body.light-theme_&]:bg-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700 text-[9.5px] font-bold shrink-0">
                          Tercatat
                        </span>
                      )}
                    </div>

                    {rec.notes && (
                      <p className="text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                        {rec.notes}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        {rec.damagePhotoUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: rec.damagePhotoUrl!,
                                title: `Foto Kondisi · ${rec.plateNumber} (${rec.date})`,
                              })
                            }
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-rose-500/50 cursor-pointer hover:scale-105 transition-transform"
                            title="Perbesar Foto Kondisi"
                          >
                            <img src={rec.damagePhotoUrl} alt="Foto kondisi" className="w-full h-full object-cover" />
                            <ZoomIn className="w-3 h-3 text-white force-text-white absolute bottom-0.5 right-0.5 drop-shadow" />
                          </button>
                        )}
                        {rec.receiptPhotoUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: rec.receiptPhotoUrl!,
                                title: `Foto Nota / Struk · ${rec.plateNumber} (${rec.date})`,
                              })
                            }
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-cyan-500/50 cursor-pointer hover:scale-105 transition-transform"
                            title="Perbesar Foto Nota"
                          >
                            <img src={rec.receiptPhotoUrl} alt="Foto nota" className="w-full h-full object-cover" />
                            <ZoomIn className="w-3 h-3 text-white force-text-white absolute bottom-0.5 right-0.5 drop-shadow" />
                          </button>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-xs font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
                          {formatRp(total)}
                        </span>
                        {rec.triggeredServiceLock && (
                          <span className="block text-[9px] font-bold text-rose-400 [body.light-theme_&]:text-rose-700">
                            Unit dikunci Servis / Bengkel
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Lightbox Preview */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white force-text-white truncate">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded-full bg-slate-800 text-slate-200 cursor-pointer"
                aria-label="Tutup preview"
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
